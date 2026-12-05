"""Departments and courses (public), course management (admin), and
enrolments with lesson progress (signed-in learners with a plan)."""

import re
from typing import Literal

from fastapi import APIRouter, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.core.errors import ApiError, not_found
from app.deps import DB, AdminUser, CurrentUser, PaidUser
from app.models import Course, CourseModule, Department, Enrolment, Lesson, LessonProgress
from app.schemas import CourseDetail, CourseOut, CourseStatusIn, CourseWriteIn, DepartmentOut, EnrolIn, EnrolmentOut, Message, ProgressIn
from app.services.auth import audit

router = APIRouter(tags=["catalog"])
VISIBLE = ("published", "review")  # "review" shows as coming soon


@router.get("/departments", response_model=list[DepartmentOut])
async def departments(db: DB) -> list[DepartmentOut]:
    counts = dict((await db.execute(select(Course.department_id, func.count()).where(Course.status == "published").group_by(Course.department_id))).all())
    rows = (await db.scalars(select(Department).order_by(Department.position))).all()
    return [DepartmentOut.model_validate(d).model_copy(update={"courses": counts.get(d.id, 0)}) for d in rows]


@router.get("/departments/{dept_id}", response_model=DepartmentOut)
async def department(dept_id: str, db: DB) -> DepartmentOut:
    d = await db.get(Department, dept_id)
    if not d:
        raise not_found("Department not found.")
    n = await db.scalar(select(func.count()).select_from(Course).where(Course.department_id == d.id, Course.status == "published"))
    return DepartmentOut.model_validate(d).model_copy(update={"courses": n or 0})


@router.get("/courses", response_model=list[CourseOut])
async def courses(
    db: DB,
    department: str | None = None,
    category: str | None = None,
    type: str | None = None,
    level: Literal["Foundation", "Intermediate", "Advanced"] | None = None,
    q: str | None = Query(default=None, max_length=100),
) -> list[CourseOut]:
    stmt = select(Course).where(Course.status.in_(VISIBLE))
    if department:
        stmt = stmt.where(Course.department_id == department)
    if category:
        stmt = stmt.where(Course.category == category)
    if type:
        stmt = stmt.where(Course.type == type)
    if level:
        stmt = stmt.where(Course.level == level)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(Course.title).like(like), func.lower(Course.summary).like(like), func.lower(Course.category).like(like)))
    return [CourseOut.model_validate(c) for c in (await db.scalars(stmt.order_by(Course.learners.desc()))).all()]


async def _course(db: DB, slug: str, any_status: bool = False) -> Course:
    c = await db.scalar(select(Course).where(Course.slug == slug).options(selectinload(Course.modules).selectinload(CourseModule.lessons)))
    if not c or (not any_status and c.status not in VISIBLE):
        raise not_found("Course not found.")
    return c


@router.get("/courses/{slug}", response_model=CourseDetail)
async def course(slug: str, db: DB) -> CourseDetail:
    return CourseDetail.model_validate(await _course(db, slug))


# ---------- admin ----------
@router.get("/admin/courses", response_model=list[CourseOut])
async def admin_courses(db: DB, _: AdminUser, status: str | None = None, department: str | None = None) -> list[CourseOut]:
    stmt = select(Course)
    if status:
        stmt = stmt.where(Course.status == status)
    if department:
        stmt = stmt.where(Course.department_id == department)
    return [CourseOut.model_validate(c) for c in (await db.scalars(stmt.order_by(Course.updated_at.desc()))).all()]


def _slugify(title: str) -> str:
    return re.sub(r"(^-|-$)", "", re.sub(r"[^a-z0-9]+", "-", title.lower()))[:70] or "course"


@router.post("/admin/courses", response_model=CourseDetail, status_code=201)
async def create_course(body: CourseWriteIn, request: Request, db: DB, admin: AdminUser) -> CourseDetail:
    if not await db.get(Department, body.department_id):
        raise ApiError(422, "bad_department", "Pick one of the four departments.")
    base = _slugify(body.title)
    slug, n = base, 2
    while await db.scalar(select(Course.id).where(Course.slug == slug)):
        slug, n = f"{base}-{n}", n + 1
    c = Course(slug=slug, code=body.title[:2].upper(), **body.model_dump())
    c.modules = [CourseModule(title="Module 1", position=0)]
    db.add(c)
    await audit(db, "admin.course_created", admin, "course", slug, request=request)
    await db.commit()
    return CourseDetail.model_validate(await _course(db, slug, any_status=True))


@router.put("/admin/courses/{slug}", response_model=CourseDetail)
async def update_course(slug: str, body: CourseWriteIn, request: Request, db: DB, admin: AdminUser) -> CourseDetail:
    c = await _course(db, slug, any_status=True)
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    await audit(db, "admin.course_updated", admin, "course", slug, request=request)
    await db.commit()
    return CourseDetail.model_validate(await _course(db, slug, any_status=True))


@router.patch("/admin/courses/{slug}/status", response_model=CourseOut)
async def course_status(slug: str, body: CourseStatusIn, request: Request, db: DB, admin: AdminUser) -> CourseOut:
    c = await _course(db, slug, any_status=True)
    before = c.status
    c.status = body.status
    await audit(db, "admin.course_status", admin, "course", slug, {"from": before, "to": body.status}, request)
    await db.commit()
    return CourseOut.model_validate(c)


# ---------- enrolments and progress ----------
async def _enrolment_out(db: DB, user_id, e: Enrolment) -> EnrolmentOut:
    lesson_ids = (await db.scalars(select(Lesson.id).join(CourseModule).where(CourseModule.course_id == e.course_id))).all()
    done = (await db.scalars(select(LessonProgress.lesson_id).where(LessonProgress.user_id == user_id, LessonProgress.lesson_id.in_(lesson_ids)))).all() if lesson_ids else []
    total = len(lesson_ids)
    return EnrolmentOut(
        course=CourseOut.model_validate(e.course),
        enrolled_at=e.enrolled_at,
        completed_lessons=list(done),
        total_lessons=total,
        progress=round(len(done) / total * 100) if total else 0,
    )


@router.get("/me/enrolments", response_model=list[EnrolmentOut])
async def my_enrolments(user: CurrentUser, db: DB) -> list[EnrolmentOut]:
    rows = (await db.scalars(select(Enrolment).where(Enrolment.user_id == user.id).options(selectinload(Enrolment.course)).order_by(Enrolment.enrolled_at.desc()))).all()
    return [await _enrolment_out(db, user.id, e) for e in rows]


@router.post("/me/enrolments", response_model=EnrolmentOut, status_code=201)
async def enrol(body: EnrolIn, request: Request, user: PaidUser, db: DB) -> EnrolmentOut:
    c = await db.scalar(select(Course).where(Course.slug == body.course_slug))
    if not c or c.status != "published":
        raise ApiError(400, "not_open", "This course isn't open for enrolment yet.")
    e = await db.scalar(select(Enrolment).where(Enrolment.user_id == user.id, Enrolment.course_id == c.id).options(selectinload(Enrolment.course)))
    if not e:
        e = Enrolment(user_id=user.id, course_id=c.id)
        db.add(e)
        c.learners += 1
        await audit(db, "learn.enrolled", user, "course", c.slug, request=request)
        await db.commit()
        e = await db.scalar(select(Enrolment).where(Enrolment.id == e.id).options(selectinload(Enrolment.course)))
    return await _enrolment_out(db, user.id, e)  # type: ignore[arg-type]


@router.put("/me/progress/{lesson_id}", response_model=Message)
async def set_progress(lesson_id: str, body: ProgressIn, user: PaidUser, db: DB) -> Message:
    lesson = await db.get(Lesson, lesson_id)
    if not lesson:
        raise not_found("Lesson not found.")
    module = await db.get(CourseModule, lesson.module_id)
    enrolled = await db.scalar(select(Enrolment.id).where(Enrolment.user_id == user.id, Enrolment.course_id == module.course_id))  # type: ignore[union-attr]
    if not enrolled:
        raise ApiError(400, "not_enrolled", "Enrol in the course first.")
    existing = await db.get(LessonProgress, (user.id, lesson_id))
    if body.done and not existing:
        db.add(LessonProgress(user_id=user.id, lesson_id=lesson_id))
    elif not body.done and existing:
        await db.delete(existing)
    await db.commit()
    return Message(message="Saved.")
