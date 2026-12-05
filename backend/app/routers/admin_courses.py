"""Course management.

Admins manage every course: details, instructors, curriculum, publishing,
deleting, and writing whole drafts with AI. Instructors (mentor accounts
linked to a course) can open the courses they teach, edit the curriculum
and send a draft for review; they can't change details, instructors or
publish."""

import uuid
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.core.errors import ApiError, forbidden, not_found
from app.deps import DB, AdminUser, StaffUser
from app.models import Course, CourseGeneration, CourseInstructor, CourseModule, Department, Enrolment, Role, User, UserStatus
from app.schemas import (
    AdminCourseDetail,
    AdminCourseIn,
    AdminCourseOut,
    CourseStats,
    CourseStatusIn,
    CurriculumIn,
    GenerateCourseIn,
    GenerationOut,
    InstructorOption,
    Message,
    ModuleIn,
    Page,
)
from app.services.auth import audit
from app.services.media import delete_unused, upload_urls
from app.services.ai_settings import get_ai_config
from app.services.course_ai import is_stale, run_generation
from app.services.courses import STAFF, admin_detail, admin_out, course_code, is_instructor, load_course, save_curriculum, set_instructors, unique_slug

router = APIRouter(prefix="/admin", tags=["course management"])


def _can_open(course: Course, user: User) -> bool:
    return user.role == Role.admin or is_instructor(course, user)


async def _open(db: DB, slug: str, user: User) -> Course:
    c = await load_course(db, slug)
    if not _can_open(c, user):
        raise forbidden("You don't teach this course.")
    return c


async def _department(db: DB, dept_id: str) -> Department:
    d = await db.get(Department, dept_id)
    if not d:
        raise ApiError(422, "bad_department", "Pick one of the departments.", fields={"department_id": "Pick a department."})
    return d


# ---------- lists ----------
@router.get("/courses", response_model=Page[AdminCourseOut])
async def list_courses(
    db: DB,
    user: StaffUser,
    q: str | None = Query(default=None, max_length=100),
    status: str | None = None,
    department: str | None = None,
    instructor: uuid.UUID | None = None,
    ai: bool | None = None,
    sort: Literal["updated", "title", "learners", "newest"] = "updated",
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
) -> Page[AdminCourseOut]:
    stmt = select(Course)
    if user.role != Role.admin:  # instructors only see what they teach
        stmt = stmt.where(Course.id.in_(select(CourseInstructor.course_id).where(CourseInstructor.user_id == user.id)))
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(Course.title).like(like), func.lower(Course.category).like(like), func.lower(Course.instructor).like(like)))
    if status:
        stmt = stmt.where(Course.status == status)
    if department:
        stmt = stmt.where(Course.department_id == department)
    if instructor:
        stmt = stmt.where(Course.id.in_(select(CourseInstructor.course_id).where(CourseInstructor.user_id == instructor)))
    if ai is not None:
        stmt = stmt.where(Course.ai_generated.is_(ai))
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    order = {"title": Course.title.asc(), "learners": Course.learners.desc(), "newest": Course.created_at.desc()}.get(sort, Course.updated_at.desc())
    rows = (
        await db.scalars(
            stmt.options(selectinload(Course.modules).selectinload(CourseModule.lessons), selectinload(Course.instructor_links).selectinload(CourseInstructor.user))
            .order_by(order, Course.title)
            .offset((page - 1) * size)
            .limit(size)
        )
    ).all()
    return Page(items=[admin_out(c) for c in rows], total=total, page=page, size=size)


@router.get("/courses/stats", response_model=CourseStats)
async def course_stats(db: DB, _: AdminUser) -> CourseStats:
    by_status = dict((await db.execute(select(Course.status, func.count()).group_by(Course.status))).all())
    ai = await db.scalar(select(func.count()).select_from(Course).where(Course.ai_generated.is_(True))) or 0
    without = await db.scalar(select(func.count()).select_from(Course).where(~Course.id.in_(select(CourseInstructor.course_id)))) or 0
    return CourseStats(total=sum(by_status.values()), by_status=by_status, ai_generated=ai, without_instructor=without)


@router.get("/instructors", response_model=list[InstructorOption])
async def instructor_options(db: DB, _: AdminUser, q: str | None = Query(default=None, max_length=100)) -> list[InstructorOption]:
    """Staff accounts that can teach, with how many courses each has."""
    counts = select(CourseInstructor.user_id, func.count().label("n")).group_by(CourseInstructor.user_id).subquery()
    stmt = (
        select(User, func.coalesce(counts.c.n, 0))
        .outerjoin(counts, counts.c.user_id == User.id)
        .where(User.role.in_(STAFF), User.status == UserStatus.active)
    )
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(User.name).like(like), func.lower(User.email).like(like)))
    rows = (await db.execute(stmt.order_by(User.name))).all()
    return [InstructorOption(id=u.id, name=u.name, email=u.email, role=u.role.value, org=u.org or "", courses=n) for u, n in rows]


# ---------- AI drafts (declared before /courses/{slug}) ----------
def _gen_out(job: CourseGeneration, slug: str | None) -> GenerationOut:
    return GenerationOut(
        id=job.id, status=job.status, model=job.model, error=job.error, course_slug=slug, request=job.request, created_at=job.created_at, finished_at=job.finished_at
    )


async def _gen_slug(db: DB, job: CourseGeneration) -> str | None:
    return await db.scalar(select(Course.slug).where(Course.id == job.course_id)) if job.course_id else None


@router.post("/courses/generate", response_model=GenerationOut, status_code=202)
async def generate_course(body: GenerateCourseIn, request: Request, tasks: BackgroundTasks, db: DB, admin: AdminUser) -> GenerationOut:
    if not (await get_ai_config(db)).ready:
        raise ApiError(503, "ai_unavailable", "AI course writing isn't set up. An admin can add a Gemini API key in AI agents → Connection.")
    await _department(db, body.department_id)
    if body.instructor_ids:
        ok = await db.scalar(select(func.count()).select_from(User).where(User.id.in_(body.instructor_ids), User.role.in_(STAFF), User.status == UserStatus.active))
        if ok != len(set(body.instructor_ids)):
            raise ApiError(422, "bad_instructor", "Pick instructors from the list.", fields={"instructor_ids": "Pick active mentors or admins."})
    busy = await db.scalar(select(func.count()).select_from(CourseGeneration).where(CourseGeneration.created_by == admin.id, CourseGeneration.status.in_(("queued", "running"))))
    if busy and busy >= 2:
        raise ApiError(429, "too_many", "Two courses are already being written. Wait for one to finish.")
    req = body.model_dump(mode="json")
    job = CourseGeneration(created_by=admin.id, request=req)
    db.add(job)
    await db.flush()
    await audit(db, "admin.course_ai_requested", admin, "course_generation", str(job.id), {"topic": body.topic}, request)
    await db.commit()
    await db.refresh(job)
    tasks.add_task(run_generation, job.id)
    return _gen_out(job, None)


@router.get("/courses/generate/{job_id}", response_model=GenerationOut)
async def generation_status(job_id: uuid.UUID, db: DB, _: AdminUser) -> GenerationOut:
    job = await db.get(CourseGeneration, job_id)
    if not job:
        raise not_found("No such request.")
    if is_stale(job):
        job.status, job.error = "failed", "The request was interrupted. Try again."
        await db.commit()
    return _gen_out(job, await _gen_slug(db, job))


@router.get("/course-generations", response_model=list[GenerationOut])
async def recent_generations(db: DB, _: AdminUser) -> list[GenerationOut]:
    jobs = (await db.scalars(select(CourseGeneration).order_by(CourseGeneration.created_at.desc()).limit(20))).all()
    return [_gen_out(j, await _gen_slug(db, j)) for j in jobs]


# ---------- one course ----------
@router.post("/courses", response_model=AdminCourseDetail, status_code=201)
async def create_course(body: AdminCourseIn, request: Request, db: DB, admin: AdminUser) -> AdminCourseDetail:
    dept = await _department(db, body.department_id)
    data = body.model_dump(exclude={"instructor_ids"})
    c = Course(slug=await unique_slug(db, body.title), code=course_code(body.title), hue=dept.hue, instructor="Unassigned", status="draft", **data)
    db.add(c)
    await db.flush()
    c = await load_course(db, c.slug)
    await save_curriculum(db, c, [ModuleIn(title="Module 1", lessons=[])])
    await set_instructors(db, c, body.instructor_ids)
    await audit(db, "admin.course_created", admin, "course", c.slug, {"instructors": len(body.instructor_ids)}, request)
    await db.commit()
    return admin_detail(await load_course(db, c.slug))


@router.get("/courses/{slug}", response_model=AdminCourseDetail)
async def get_course(slug: str, db: DB, user: StaffUser) -> AdminCourseDetail:
    c = await _open(db, slug, user)
    return admin_detail(c, can_manage=user.role == Role.admin)


@router.put("/courses/{slug}", response_model=AdminCourseDetail)
async def update_course(slug: str, body: AdminCourseIn, request: Request, db: DB, admin: AdminUser) -> AdminCourseDetail:
    c = await load_course(db, slug)
    await _department(db, body.department_id)
    for k, v in body.model_dump(exclude={"instructor_ids"}).items():
        setattr(c, k, v)
    before = [str(link.user_id) for link in c.instructor_links]
    await set_instructors(db, c, body.instructor_ids)
    after = [str(i) for i in body.instructor_ids]
    await audit(db, "admin.course_updated", admin, "course", slug, {"instructors": after} if before != after else {}, request)
    await db.commit()
    return admin_detail(await load_course(db, slug))


@router.put("/courses/{slug}/curriculum", response_model=AdminCourseDetail)
async def update_curriculum(slug: str, body: CurriculumIn, request: Request, db: DB, user: StaffUser) -> AdminCourseDetail:
    c = await _open(db, slug, user)
    if user.role != Role.admin and c.status == "published":
        raise ApiError(409, "published", "This course is live. Ask an admin to move it back to draft before changing lessons.")
    dropped = await save_curriculum(db, c, body.modules)
    await audit(db, "course.curriculum_saved", user, "course", slug, {"modules": len(body.modules), "lessons": sum(len(m.lessons) for m in body.modules)}, request)
    await db.commit()
    await delete_unused(db, dropped)
    return admin_detail(await load_course(db, slug), can_manage=user.role == Role.admin)


@router.patch("/courses/{slug}/status", response_model=AdminCourseOut)
async def set_status(slug: str, body: CourseStatusIn, request: Request, db: DB, user: StaffUser) -> AdminCourseOut:
    c = await _open(db, slug, user)
    # instructors can only send a draft for review, or take it back
    if user.role != Role.admin and (c.status, body.status) not in (("draft", "review"), ("review", "draft")):
        raise forbidden("Only an admin can publish, schedule or archive a course.")
    if body.status in ("review", "scheduled", "published"):
        lessons = sum(len(m.lessons) for m in c.modules)
        if lessons == 0:
            raise ApiError(422, "empty_course", "Add at least one lesson first.")
        if body.status == "published" and not c.instructor_links:
            raise ApiError(422, "no_instructor", "Add an instructor before publishing.")
    before = c.status
    c.status = body.status
    await audit(db, "admin.course_status", user, "course", slug, {"from": before, "to": body.status}, request)
    await db.commit()
    return admin_out(await load_course(db, slug))


@router.delete("/courses/{slug}", response_model=Message)
async def delete_course(slug: str, request: Request, db: DB, admin: AdminUser) -> Message:
    c = await load_course(db, slug)
    enrolled = await db.scalar(select(func.count()).select_from(Enrolment).where(Enrolment.course_id == c.id)) or 0
    if enrolled:
        raise ApiError(409, "has_learners", f"{enrolled} learners are enrolled. Archive the course instead so they keep their records.")
    videos = upload_urls(lesson for m in c.modules for lesson in m.lessons)
    await db.delete(c)
    await audit(db, "admin.course_deleted", admin, "course", slug, {"title": c.title}, request)
    await db.commit()
    await delete_unused(db, videos)
    return Message(message="Course deleted.")
