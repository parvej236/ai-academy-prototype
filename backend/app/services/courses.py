"""Course management helpers shared by the admin router and the AI writer:
instructor links, curriculum saves and the admin response shape."""

import re
import uuid
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import ApiError, not_found
from app.core.permissions import MENTOR_PANEL
from app.models import Course, CourseInstructor, CourseModule, Lesson, User, UserStatus
from app.services.media import lesson_uploads, upload_urls
from app.schemas import AdminCourseDetail, AdminCourseOut, InstructorOut, ModuleIn

# who can teach: mentors and course managers
TEACH = ("courses", MENTOR_PANEL)


def slugify(title: str) -> str:
    return re.sub(r"(^-|-$)", "", re.sub(r"[^a-z0-9]+", "-", title.lower()))[:70] or "course"


async def unique_slug(db: AsyncSession, title: str) -> str:
    base = slugify(title)
    slug, n = base, 2
    while await db.scalar(select(Course.id).where(Course.slug == slug)):
        slug, n = f"{base[:64]}-{n}", n + 1
    return slug


def course_code(title: str) -> str:
    words = [w for w in re.findall(r"[A-Za-z0-9]+", title) if w.lower() not in {"and", "of", "the", "for", "in", "a", "an", "to"}]
    return ("".join(w[0] for w in words[:3]) or title[:2]).upper()[:8]


async def load_course(db: AsyncSession, slug: str) -> Course:
    c = await db.scalar(
        select(Course)
        .where(Course.slug == slug)
        .options(selectinload(Course.modules).selectinload(CourseModule.lessons), selectinload(Course.instructor_links).selectinload(CourseInstructor.user))
        .execution_options(populate_existing=True)
    )
    if not c:
        raise not_found("Course not found.")
    return c


def is_instructor(course: Course, user: User) -> bool:
    return any(link.user_id == user.id for link in course.instructor_links)


async def set_instructors(db: AsyncSession, course: Course, ids: Sequence[uuid.UUID]) -> None:
    """Replace who teaches the course. The first id is the lead. Only active
    accounts with the Mentor role (or course management) can teach."""
    users: dict[uuid.UUID, User] = {}
    if ids:
        rows = (await db.scalars(select(User).where(User.id.in_(ids)))).all()
        users = {u.id: u for u in rows}
    for i in ids:
        u = users.get(i)
        if not u or u.status == UserStatus.deleted:
            raise ApiError(422, "bad_instructor", "One of the instructors no longer exists.", fields={"instructor_ids": "Pick instructors from the list."})
        if not u.can(*TEACH):
            raise ApiError(422, "bad_instructor", f"{u.name} can't teach yet. Give them the Mentor role first.", fields={"instructor_ids": f"{u.name} isn't a mentor."})
        if u.status != UserStatus.active:
            raise ApiError(422, "bad_instructor", f"{u.name}'s account isn't active.", fields={"instructor_ids": f"{u.name} can't log in right now."})

    course.instructor_links.clear()
    await db.flush()
    for pos, i in enumerate(ids):
        course.instructor_links.append(CourseInstructor(user_id=i, role="lead" if pos == 0 else "co", position=pos, user=users[i]))
    # the public pages show one name: the lead's
    course.instructor = users[ids[0]].name if ids else "Unassigned"


def _new_lesson_id() -> str:
    return f"l-{uuid.uuid4().hex[:14]}"


async def save_curriculum(db: AsyncSession, course: Course, modules: Sequence[ModuleIn]) -> set[str]:
    """Make the course's modules and lessons match `modules`, in place.

    Lessons that come back with their id are updated rather than recreated,
    so learners keep their progress on them. Lessons left out are deleted."""
    # which module each existing lesson sits in (tracked here, not through
    # lesson.module, which would lazy-load)
    owner: dict[str, CourseModule] = {l.id: m for m in course.modules for l in m.lessons}
    existing: dict[str, Lesson] = {l.id: l for m in course.modules for l in m.lessons}
    kept: set[str] = set()
    before = upload_urls(existing.values())

    # modules are matched by position
    while len(course.modules) < len(modules):
        course.modules.append(CourseModule(title="", position=len(course.modules), lessons=[]))
    await db.flush()

    for mpos, (mod, data) in enumerate(zip(course.modules, modules, strict=False)):
        mod.title = data.title.strip()
        mod.position = mpos
        for lpos, ld in enumerate(data.lessons):
            lesson = existing.get(ld.id) if ld.id and ld.id not in kept else None
            if lesson is None:
                lesson = Lesson(id=_new_lesson_id())
            else:
                kept.add(lesson.id)
            lesson.title = ld.title.strip()
            lesson.kind = ld.kind
            lesson.minutes = ld.minutes
            lesson.preview = ld.preview
            lesson.body = ld.body
            lesson.video_source = ld.video_source
            lesson.video_url = ld.video_url
            lesson.video_name = ld.video_name
            lesson.quiz = ld.quiz.model_dump() if ld.quiz else {}
            lesson.attachments = [a.model_dump() for a in ld.attachments]
            lesson.position = lpos
            current = owner.get(lesson.id)
            if current is not mod:
                if current is not None:
                    current.lessons.remove(lesson)
                mod.lessons.append(lesson)
                owner[lesson.id] = mod

    # lessons that were left out, then modules past the end
    for lid, lesson in existing.items():
        if lid not in kept:
            owner[lid].lessons.remove(lesson)
            await db.delete(lesson)
    for extra in list(course.modules[len(modules) :]):
        course.modules.remove(extra)

    total = sum(ld.minutes for m in modules for ld in m.lessons)
    course.hours = round(total / 60, 1)
    # uploaded videos no longer used by this course (deleted after commit)
    after: set[str] = set()
    for m in modules:
        for ld in m.lessons:
            after |= lesson_uploads(ld.video_source, ld.video_url, [a.model_dump() for a in ld.attachments])
    return before - after


def admin_out(c: Course) -> AdminCourseOut:
    return AdminCourseOut(**_base(c))


def admin_detail(c: Course, can_manage: bool = True) -> AdminCourseDetail:
    return AdminCourseDetail(**_base(c), audience=c.audience, outcomes=c.outcomes, modules=c.modules, can_manage=can_manage)  # type: ignore[arg-type]


def _base(c: Course) -> dict:
    return {
        "slug": c.slug,
        "code": c.code,
        "title": c.title,
        "summary": c.summary,
        "department_id": c.department_id,
        "category": c.category,
        "type": c.type,
        "language": c.language,
        "level": c.level,
        "hours": c.hours,
        "rating": c.rating,
        "learners": c.learners,
        "hue": c.hue,
        "banner_url": c.banner_url,
        "status": c.status,
        "ai_generated": c.ai_generated,
        "instructor": c.instructor,
        "instructor_title": c.instructor_title,
        "instructors": [InstructorOut(user_id=link.user_id, name=link.user.name, email=link.user.email, role=link.role, org=link.user.org or "") for link in c.instructor_links],  # type: ignore[arg-type]
        "module_count": len(c.modules),
        "lesson_count": sum(len(m.lessons) for m in c.modules),
        "created_at": c.created_at,
        "updated_at": c.updated_at,
    }
