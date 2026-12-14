"""Course management.

Admins manage every course: details, instructors, curriculum, publishing,
deleting, and writing whole drafts with AI. Instructors (mentor accounts
linked to a course) can open the courses they teach, edit the curriculum
and send a draft for review; they can't change details, instructors or
publish."""

import uuid
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, File, Query, Request, UploadFile
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import selectinload

from app.core.errors import ApiError, forbidden, not_found
from app.deps import DB, CourseStaff, Perm
from app.models import BankQuestion, Book, Course, CourseGeneration, CourseInstructor, CourseModule, Department, Enrolment, LessonProgress, User, UserStatus
from app.schemas import (
    AdminCourseDetail,
    AdminCourseIn,
    AdminCourseOut,
    AdminDepartmentOut,
    CategoryCount,
    CategoryIn,
    CategoryRenameIn,
    CourseEnrolmentRow,
    CourseStats,
    CourseStatusIn,
    CurriculumIn,
    EnrolCandidate,
    EnrolLearnersIn,
    DepartmentIn,
    GenerateCourseIn,
    GenerationOut,
    InstructorOption,
    Message,
    ModuleIn,
    Page,
)
from app.services.auth import audit
from app.services.media import delete_image, delete_unused, save_image, upload_urls
from app.services.agents import agent_config, run_logged
from app.services.ai_settings import AiError
from app.services.course_chat import CourseChatIn, CourseChatOut, chat as course_chat
from app.services.course_editor_chat import EditorChatIn, EditorChatOut, chat as editor_chat
from app.services.course_ai import is_stale, run_generation
from app.services.courses import TEACH, admin_detail, admin_out, course_code, is_instructor, load_course, save_curriculum, set_instructors, slugify, unique_slug

from app.services.roles import role_labels, staff_filter

AdminUser = Perm("courses")
router = APIRouter(prefix="/admin", tags=["course management"])


def _can_open(course: Course, user: User) -> bool:
    return user.can("courses") or is_instructor(course, user)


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
    user: CourseStaff,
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
    if not user.can("courses"):  # instructors only see what they teach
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


async def _department_out(db: DB, d: Department) -> AdminDepartmentOut:
    """A department with its categories and how many courses and books use
    each (every status). Categories in use that the department doesn't list
    are included too (listed=false), so nothing is hidden."""
    counts: dict[str, list[int]] = {}
    for category, status, n in (await db.execute(select(Course.category, Course.status, func.count()).where(Course.department_id == d.id).group_by(Course.category, Course.status))).all():
        c = counts.setdefault(category, [0, 0])
        c[0] += n
        if status == "published":
            c[1] += n
    books = dict((await db.execute(select(Book.category, func.count()).where(Book.department_id == d.id).group_by(Book.category))).all())
    extra = sorted((set(counts) | set(books)) - set(d.categories))
    cats = [
        CategoryCount(name=x, courses=counts.get(x, [0, 0])[0], published=counts.get(x, [0, 0])[1], books=books.get(x, 0), listed=x in d.categories)
        for x in [*d.categories, *extra]
    ]
    return AdminDepartmentOut(
        id=d.id,
        name=d.name,
        name_bn=d.name_bn,
        tagline=d.tagline,
        description=d.description,
        cover_url=d.cover_url,
        hue=d.hue,
        learners=d.learners,
        for_who=list(d.for_who),
        position=d.position,
        courses=sum(c.courses for c in cats),
        published=sum(c.published for c in cats),
        books=sum(c.books for c in cats),
        categories=cats,
    )


async def _dept_or_404(db: DB, dept_id: str) -> Department:
    d = await db.get(Department, dept_id)
    if not d:
        raise not_found("Department not found.")
    return d


def _clean(names: list[str]) -> list[str]:
    """Trim, drop blanks and case-insensitive repeats, keep the order."""
    out: list[str] = []
    for x in (" ".join(n.split()) for n in names):
        if x and x.lower() not in {o.lower() for o in out}:
            out.append(x)
    return out


@router.get("/departments", response_model=list[AdminDepartmentOut])
async def list_departments(db: DB, _: AdminUser) -> list[AdminDepartmentOut]:
    return [await _department_out(db, d) for d in (await db.scalars(select(Department).order_by(Department.position, Department.name))).all()]


@router.post("/departments", response_model=AdminDepartmentOut, status_code=201)
async def create_department(body: DepartmentIn, db: DB, admin: AdminUser, request: Request) -> AdminDepartmentOut:
    if not body.name:
        raise ApiError(422, "validation", "Give the department a name.", fields={"name": "Give the department a name."})
    name = " ".join(body.name.split())
    if await db.scalar(select(Department.id).where(func.lower(Department.name) == name.lower())):
        raise ApiError(409, "department_exists", "A department with that name already exists.", fields={"name": "That name is taken."})
    base = slugify(name)[:20].strip("-") or "dept"
    dept_id, n = base, 2
    while await db.get(Department, dept_id):
        dept_id, n = f"{base[:17]}-{n}", n + 1
    last = await db.scalar(select(func.max(Department.position))) or 0
    d = Department(
        id=dept_id,
        name=name,
        name_bn=(body.name_bn or "").strip(),
        tagline=(body.tagline or "").strip(),
        description=(body.description or "").strip(),
        hue=body.hue if body.hue is not None else 210,
        learners=0,
        categories=_clean(body.categories or []),
        for_who=_clean(body.for_who or []),
        position=body.position if body.position is not None else last + 1,
    )
    db.add(d)
    await audit(db, "department.created", admin, "department", d.id, {"name": d.name}, request)
    await db.commit()
    return await _department_out(db, d)


@router.patch("/departments/{dept_id}", response_model=AdminDepartmentOut)
async def update_department(dept_id: str, body: DepartmentIn, db: DB, admin: AdminUser, request: Request) -> AdminDepartmentOut:
    d = await _dept_or_404(db, dept_id)
    data = body.model_dump(exclude_unset=True)
    if "name" in data:
        if not data["name"]:
            raise ApiError(422, "validation", "Give the department a name.", fields={"name": "Give the department a name."})
        name = " ".join(data["name"].split())
        if await db.scalar(select(Department.id).where(func.lower(Department.name) == name.lower(), Department.id != d.id)):
            raise ApiError(409, "department_exists", "A department with that name already exists.", fields={"name": "That name is taken."})
        d.name = name
    for k in ("name_bn", "tagline", "description"):
        if k in data and data[k] is not None:
            setattr(d, k, data[k].strip())
    if data.get("hue") is not None:
        d.hue = data["hue"]
    if data.get("position") is not None:
        d.position = data["position"]
    if data.get("for_who") is not None:
        d.for_who = _clean(data["for_who"])
    if data.get("categories") is not None:
        # a reorder or edit of the list: a category still in use can't be dropped
        cats = _clean(data["categories"])
        gone = [c for c in d.categories if c.lower() not in {x.lower() for x in cats}]
        await _refuse_in_use(db, d.id, gone)
        d.categories = cats
    await audit(db, "department.updated", admin, "department", d.id, {"fields": sorted(data)}, request)
    await db.commit()
    return await _department_out(db, d)


@router.delete("/departments/{dept_id}", response_model=Message)
async def delete_department(dept_id: str, db: DB, admin: AdminUser, request: Request) -> Message:
    d = await _dept_or_404(db, dept_id)
    courses = await db.scalar(select(func.count()).select_from(Course).where(Course.department_id == d.id)) or 0
    books = await db.scalar(select(func.count()).select_from(Book).where(Book.department_id == d.id)) or 0
    questions = await db.scalar(select(func.count()).select_from(BankQuestion).where(BankQuestion.department_id == d.id)) or 0
    if courses or books or questions:
        parts = [_count(courses, "course"), _count(books, "book"), _count(questions, "question")]
        raise ApiError(409, "department_in_use", f"{d.name} still has {_join(parts)}. Move or delete them first.")
    cover = d.cover_url
    await db.delete(d)
    await audit(db, "department.deleted", admin, "department", dept_id, {"name": d.name}, request)
    await db.commit()
    delete_image(cover)
    return Message(message=f"{d.name} deleted.")


@router.post("/departments/{dept_id}/cover", response_model=AdminDepartmentOut)
async def upload_cover(dept_id: str, db: DB, admin: AdminUser, request: Request, file: UploadFile = File(...)) -> AdminDepartmentOut:
    """Set the department's cover photo (JPG, PNG or WebP, up to 5 MB); the old one is deleted."""
    d = await _dept_or_404(db, dept_id)
    url = await save_image(file)
    old, d.cover_url = d.cover_url, url
    await audit(db, "department.cover_set", admin, "department", d.id, {}, request)
    await db.commit()
    delete_image(old)
    return await _department_out(db, d)


@router.delete("/departments/{dept_id}/cover", response_model=AdminDepartmentOut)
async def remove_cover(dept_id: str, db: DB, admin: AdminUser, request: Request) -> AdminDepartmentOut:
    d = await _dept_or_404(db, dept_id)
    old, d.cover_url = d.cover_url, ""
    await audit(db, "department.cover_removed", admin, "department", d.id, {}, request)
    await db.commit()
    delete_image(old)
    return await _department_out(db, d)


def _count(n: int, what: str) -> str:
    return f"{n} {what}{'s' if n != 1 else ''}" if n else ""


def _join(parts: list[str]) -> str:
    """["2 courses", "", "5 questions"] → "2 courses and 5 questions"."""
    p = [x for x in parts if x]
    return p[0] if len(p) == 1 else f"{', '.join(p[:-1])} and {p[-1]}"


async def _refuse_in_use(db: DB, dept_id: str, names: list[str]) -> None:
    for name in names:
        courses = await db.scalar(select(func.count()).select_from(Course).where(Course.department_id == dept_id, Course.category == name)) or 0
        books = await db.scalar(select(func.count()).select_from(Book).where(Book.department_id == dept_id, Book.category == name)) or 0
        questions = await db.scalar(select(func.count()).select_from(BankQuestion).where(BankQuestion.department_id == dept_id, BankQuestion.category == name)) or 0
        if courses or books or questions:
            parts = [_count(courses, "course"), _count(books, "book"), _count(questions, "question")]
            raise ApiError(409, "category_in_use", f"{name} is used by {_join(parts)}. Move them to another category, or rename this one instead.")


@router.post("/departments/{dept_id}/categories", response_model=AdminDepartmentOut, status_code=201)
async def add_category(dept_id: str, body: CategoryIn, db: DB, admin: AdminUser, request: Request) -> AdminDepartmentOut:
    d = await _dept_or_404(db, dept_id)
    name = " ".join(body.name.split())
    if name.lower() in {c.lower() for c in d.categories}:
        raise ApiError(409, "category_exists", f"{d.name} already has a category called {name}.", fields={"name": "That category already exists."})
    d.categories = [*d.categories, name]
    await audit(db, "category.created", admin, "department", d.id, {"name": name}, request)
    await db.commit()
    return await _department_out(db, d)


@router.patch("/departments/{dept_id}/categories", response_model=AdminDepartmentOut)
async def rename_category(dept_id: str, body: CategoryRenameIn, db: DB, admin: AdminUser, request: Request) -> AdminDepartmentOut:
    """Rename a category, move it to another department, or both. Every
    course and book filed under it follows. Answers with the department it
    now belongs to."""
    d = await _dept_or_404(db, dept_id)
    to = await _dept_or_404(db, body.department_id) if body.department_id and body.department_id != d.id else d
    new = " ".join(body.new.split())
    in_use = (await db.scalar(select(func.count()).select_from(Course).where(Course.department_id == d.id, Course.category == body.old)) or 0) + (
        await db.scalar(select(func.count()).select_from(Book).where(Book.department_id == d.id, Book.category == body.old)) or 0
    )
    if body.old not in d.categories and not in_use:
        raise not_found("Category not found.")
    taken = {c.lower() for c in to.categories if not (to is d and c == body.old)}
    if new.lower() in taken:
        raise ApiError(409, "category_exists", f"{to.name} already has a category called {new}.", fields={"name": "That category already exists."})
    if to is d:
        d.categories = [new if c == body.old else c for c in d.categories] if body.old in d.categories else [*d.categories, new]
    else:
        d.categories = [c for c in d.categories if c != body.old]
        to.categories = [*to.categories, new]
    await db.execute(update(Course).where(Course.department_id == d.id, Course.category == body.old).values(department_id=to.id, category=new))
    await db.execute(update(Book).where(Book.department_id == d.id, Book.category == body.old).values(department_id=to.id, category=new))
    await db.execute(update(BankQuestion).where(BankQuestion.department_id == d.id, BankQuestion.category == body.old).values(department_id=to.id, category=new))
    if to is d:
        await audit(db, "category.renamed", admin, "department", d.id, {"old": body.old, "new": new}, request)
    else:
        await audit(db, "category.moved", admin, "department", to.id, {"old": body.old, "new": new, "from": d.id, "to": to.id}, request)
    await db.commit()
    return await _department_out(db, to)


@router.delete("/departments/{dept_id}/categories", response_model=AdminDepartmentOut)
async def delete_category(dept_id: str, db: DB, admin: AdminUser, request: Request, name: str = Query(min_length=1, max_length=80)) -> AdminDepartmentOut:
    d = await _dept_or_404(db, dept_id)
    if name not in d.categories:
        raise not_found("Category not found.")
    await _refuse_in_use(db, d.id, [name])
    d.categories = [c for c in d.categories if c != name]
    await audit(db, "category.deleted", admin, "department", d.id, {"name": name}, request)
    await db.commit()
    return await _department_out(db, d)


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
        .where(staff_filter(*TEACH), User.status == UserStatus.active)
    )
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(User.name).like(like), func.lower(User.email).like(like)))
    rows = (await db.execute(stmt.order_by(User.name))).all()
    return [InstructorOption(id=u.id, name=u.name, email=u.email, role=role_labels(u), org=u.org or "", courses=n) for u, n in rows]


# ---------- AI drafts (declared before /courses/{slug}) ----------
def _gen_out(job: CourseGeneration, slug: str | None) -> GenerationOut:
    return GenerationOut(
        id=job.id, status=job.status, model=job.model, error=job.error, course_slug=slug, request=job.request, created_at=job.created_at, finished_at=job.finished_at
    )


async def _gen_slug(db: DB, job: CourseGeneration) -> str | None:
    return await db.scalar(select(Course.slug).where(Course.id == job.course_id)) if job.course_id else None


@router.post("/courses/assistant", response_model=CourseChatOut)
async def course_assistant(body: CourseChatIn, db: DB, admin: AdminUser) -> CourseChatOut:
    """The planning chat beside New course: a reply, plus checked values for the form."""
    if body.messages[-1].role != "user":
        raise ApiError(422, "validation_error", "The last message has to be yours.")
    ag = await agent_config(db, "course_writer", admin)
    topic = body.form.title.strip() or body.messages[0].text.strip()
    try:
        async with run_logged(db, "course_writer", ag.ai.model, admin.id, f"Planning chat: {topic}"[:200]):
            out = await course_chat(db, ag.ai, body, min(ag.temperature, 0.6))
    except AiError as e:
        raise ApiError(502, "ai_failed", str(e)) from e
    await db.commit()
    return out


@router.post("/courses/generate", response_model=GenerationOut, status_code=202)
async def generate_course(body: GenerateCourseIn, request: Request, tasks: BackgroundTasks, db: DB, admin: AdminUser) -> GenerationOut:
    await agent_config(db, "course_writer")  # 503 when off or no key
    await _department(db, body.department_id)
    if body.instructor_ids:
        ok = await db.scalar(select(func.count()).select_from(User).where(User.id.in_(body.instructor_ids), staff_filter(*TEACH), User.status == UserStatus.active))
        if ok != len(set(body.instructor_ids)):
            raise ApiError(422, "bad_instructor", "Pick instructors from the list.", fields={"instructor_ids": "Pick active mentors."})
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
async def get_course(slug: str, db: DB, user: CourseStaff) -> AdminCourseDetail:
    c = await _open(db, slug, user)
    return admin_detail(c, can_manage=user.can("courses"))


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


@router.post("/courses/{slug}/assistant", response_model=EditorChatOut)
async def editor_assistant(slug: str, body: EditorChatIn, db: DB, user: CourseStaff) -> EditorChatOut:
    """The AI chat docked beside the course editor. It proposes changes to
    the step that's open; the browser applies them and nothing is saved here."""
    c = await _open(db, slug, user)
    if body.messages[-1].role != "user":
        raise ApiError(422, "validation_error", "The last message has to be yours.")
    if body.form.step == "details" and not user.can("courses"):
        body.form.step = "enrolments"  # instructors can't change the details: answer only
    if body.form.step == "content" and not user.can("courses") and c.status == "published":
        body.form.step = "enrolments"  # the lessons are locked while live
    ag = await agent_config(db, "course_writer", user)
    try:
        async with run_logged(db, "course_writer", ag.ai.model, user.id, f"Editor chat: {c.title}"[:200]):
            out = await editor_chat(db, ag.ai, c, body, min(ag.temperature, 0.6))
    except AiError as e:
        raise ApiError(502, "ai_failed", str(e)) from e
    await db.commit()
    return out


@router.put("/courses/{slug}/curriculum", response_model=AdminCourseDetail)
async def update_curriculum(slug: str, body: CurriculumIn, request: Request, db: DB, user: CourseStaff) -> AdminCourseDetail:
    c = await _open(db, slug, user)
    if not user.can("courses") and c.status == "published":
        raise ApiError(409, "published", "This course is live. Ask an admin to move it back to draft before changing lessons.")
    dropped = await save_curriculum(db, c, body.modules)
    await audit(db, "course.curriculum_saved", user, "course", slug, {"modules": len(body.modules), "lessons": sum(len(m.lessons) for m in body.modules)}, request)
    await db.commit()
    await delete_unused(db, dropped)
    return admin_detail(await load_course(db, slug), can_manage=user.can("courses"))


@router.patch("/courses/{slug}/status", response_model=AdminCourseOut)
async def set_status(slug: str, body: CourseStatusIn, request: Request, db: DB, user: CourseStaff) -> AdminCourseOut:
    c = await _open(db, slug, user)
    # instructors can only send a draft for review, or take it back
    if not user.can("courses") and (c.status, body.status) not in (("draft", "review"), ("review", "draft")):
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
    banner = c.banner_url
    await db.delete(c)
    await audit(db, "admin.course_deleted", admin, "course", slug, {"title": c.title}, request)
    await db.commit()
    await delete_unused(db, videos)
    delete_image(banner)
    return Message(message="Course deleted.")


@router.get("/courses/{slug}/enrolments", response_model=list[CourseEnrolmentRow])
async def course_enrolments(slug: str, db: DB, user: CourseStaff) -> list[CourseEnrolmentRow]:
    """Learners enrolled in the course, newest first, with lesson progress."""
    c = await _open(db, slug, user)
    lesson_ids = [lesson.id for m in c.modules for lesson in m.lessons]
    rows = (await db.execute(select(Enrolment, User).join(User, User.id == Enrolment.user_id).where(Enrolment.course_id == c.id).order_by(Enrolment.enrolled_at.desc()))).all()
    done: dict = {}
    if lesson_ids and rows:
        done = dict(
            (
                await db.execute(
                    select(LessonProgress.user_id, func.count())
                    .where(LessonProgress.lesson_id.in_(lesson_ids), LessonProgress.user_id.in_([u.id for _, u in rows]))
                    .group_by(LessonProgress.user_id)
                )
            ).all()
        )
    total = len(lesson_ids)
    return [
        CourseEnrolmentRow(
            user_id=u.id,
            name=u.name,
            email=u.email,
            enrolled_at=e.enrolled_at,
            completed_at=e.completed_at,
            completed_lessons=done.get(u.id, 0),
            progress=round(done.get(u.id, 0) / total * 100) if total else 0,
        )
        for e, u in rows
    ]


@router.get("/courses/{slug}/enrol-candidates", response_model=list[EnrolCandidate])
async def enrol_candidates(slug: str, db: DB, _: AdminUser, q: str = Query(default="", max_length=100)) -> list[EnrolCandidate]:
    """Active accounts not yet enrolled in the course, matching a name, email or phone."""
    c = await load_course(db, slug)
    stmt = select(User).where(User.status == UserStatus.active, ~User.id.in_(select(Enrolment.user_id).where(Enrolment.course_id == c.id)))
    if q.strip():
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(or_(func.lower(User.name).like(like), func.lower(User.email).like(like), User.phone.like(f"%{q.strip()}%")))
    rows = (await db.scalars(stmt.order_by(User.name).limit(20))).all()
    return [EnrolCandidate(user_id=u.id, name=u.name, email=u.email, phone=u.phone) for u in rows]


@router.post("/courses/{slug}/enrolments", response_model=list[CourseEnrolmentRow], status_code=201)
async def enrol_learners(slug: str, body: EnrolLearnersIn, db: DB, admin: AdminUser, request: Request) -> list[CourseEnrolmentRow]:
    """Enrol learners by hand (no subscription needed): for staff training,
    sponsored seats or a learner who paid offline. Already enrolled is skipped."""
    c = await load_course(db, slug)
    users = (await db.scalars(select(User).where(User.id.in_(body.user_ids)))).all()
    if len(users) != len(set(body.user_ids)):
        raise not_found("One of those accounts doesn't exist.")
    if bad := [u.name for u in users if u.status != UserStatus.active]:
        raise ApiError(422, "not_active", f"{', '.join(bad)} can't be enrolled: the account isn't active.")
    have = set((await db.scalars(select(Enrolment.user_id).where(Enrolment.course_id == c.id, Enrolment.user_id.in_(body.user_ids)))).all())
    new = [u for u in users if u.id not in have]
    for u in new:
        db.add(Enrolment(user_id=u.id, course_id=c.id))
    c.learners += len(new)
    if new:
        await audit(db, "admin.enrolled", admin, "course", c.slug, {"users": [str(u.id) for u in new]}, request)
    await db.commit()
    return await course_enrolments(slug, db, admin)


@router.delete("/courses/{slug}/enrolments/{user_id}", response_model=Message)
async def remove_enrolment(slug: str, user_id: uuid.UUID, db: DB, admin: AdminUser, request: Request) -> Message:
    """Take a learner off the course. Their lesson progress is kept, so it
    comes back if they enrol again."""
    c = await load_course(db, slug)
    e = await db.scalar(select(Enrolment).where(Enrolment.course_id == c.id, Enrolment.user_id == user_id))
    if not e:
        raise not_found("That learner isn't enrolled in this course.")
    await db.delete(e)
    c.learners = max(0, c.learners - 1)
    await audit(db, "admin.unenrolled", admin, "course", c.slug, {"user": str(user_id)}, request)
    await db.commit()
    return Message(message="Removed from the course.")


@router.post("/courses/{slug}/banner", response_model=AdminCourseDetail)
async def upload_banner(slug: str, db: DB, admin: AdminUser, request: Request, file: UploadFile = File(...)) -> AdminCourseDetail:
    """Set the course banner (JPG, PNG or WebP, up to 5 MB); the old one is deleted."""
    c = await load_course(db, slug)
    url = await save_image(file)
    old, c.banner_url = c.banner_url, url
    await audit(db, "admin.course_banner_set", admin, "course", c.slug, {}, request)
    await db.commit()
    delete_image(old)
    return admin_detail(await load_course(db, slug))


@router.delete("/courses/{slug}/banner", response_model=AdminCourseDetail)
async def remove_banner(slug: str, db: DB, admin: AdminUser, request: Request) -> AdminCourseDetail:
    c = await load_course(db, slug)
    old, c.banner_url = c.banner_url, ""
    await audit(db, "admin.course_banner_removed", admin, "course", c.slug, {}, request)
    await db.commit()
    delete_image(old)
    return admin_detail(await load_course(db, slug))
