"""Departments and courses (public), and enrolments with lesson progress
(signed-in learners with a plan). Course management is in admin_courses.py."""

from typing import Literal

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.core.errors import ApiError, not_found
from app.deps import DB, CurrentUser, OptionalUser, PaidUser
from app.core.permissions import MENTOR_PANEL
from app.models import Course, CourseModule, Department, Enrolment, Lesson, LessonProgress, User
from app.schemas import (
    CheckIn,
    CheckOut,
    CourseDetail,
    CourseOut,
    DepartmentOut,
    EnrolIn,
    EnrolmentOut,
    LessonContent,
    Message,
    ProgressIn,
    PublicQuestion,
    QuestionResult,
    Quiz,
)
from app.services import lesson_tutor
from app.services.agents import agent_config, run_logged
from app.services.ai_settings import AiError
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
    rows = (await db.scalars(stmt.options(selectinload(Course.modules).selectinload(CourseModule.lessons)).order_by(Course.learners.desc()))).all()
    return [CourseOut.model_validate(c) for c in rows]


async def _course(db: DB, slug: str, any_status: bool = False) -> Course:
    c = await db.scalar(select(Course).where(Course.slug == slug).options(selectinload(Course.modules).selectinload(CourseModule.lessons)))
    if not c or (not any_status and c.status not in VISIBLE):
        raise not_found("Course not found.")
    return c


def _staff(user: User | None) -> bool:
    return bool(user and user.can("courses", MENTOR_PANEL))


@router.get("/courses/{slug}", response_model=CourseDetail)
async def course(slug: str, db: DB, user: OptionalUser) -> CourseDetail:
    """Staff can open drafts too, to preview them as learners will see them."""
    return CourseDetail.model_validate(await _course(db, slug, any_status=_staff(user)))


async def _lesson(db: DB, slug: str, lesson_id: str, user: User | None) -> tuple[Course, Lesson]:
    """Free-preview lessons of published courses are open to everyone; staff
    see every lesson; enrolled learners see the lessons of their course."""
    c = await _course(db, slug, any_status=_staff(user))
    lesson = next((l for m in c.modules for l in m.lessons if l.id == lesson_id), None)
    if not lesson:
        raise not_found("Lesson not found.")
    if _staff(user) or (lesson.preview and c.status == "published"):
        return c, lesson
    if user and await db.scalar(select(Enrolment.id).where(Enrolment.user_id == user.id, Enrolment.course_id == c.id)):
        return c, lesson
    raise ApiError(403, "locked", "Enrol in the course to open this lesson." if user else "Sign in and enrol to open this lesson.")


@router.get("/courses/{slug}/lessons/{lesson_id}", response_model=LessonContent)
async def lesson_content(slug: str, lesson_id: str, db: DB, user: OptionalUser) -> LessonContent:
    _, l = await _lesson(db, slug, lesson_id, user)
    quiz = Quiz.model_validate(l.quiz or {})
    return LessonContent(
        id=l.id,
        title=l.title,
        kind=l.kind,
        minutes=l.minutes,
        preview=l.preview,
        body=l.body,
        video_source=l.video_source,
        video_url=l.video_url,
        attachments=l.attachments or [],
        # answers stay on the server until the learner checks
        questions=[PublicQuestion(id=q.id, type=q.type, prompt=q.prompt, options=q.options, points=q.points, word_limit=q.word_limit) for q in quiz.questions],
        pass_mark=quiz.pass_mark,
    )


@router.post("/courses/{slug}/lessons/{lesson_id}/check", response_model=CheckOut)
async def check_quiz(slug: str, lesson_id: str, body: CheckIn, db: DB, user: OptionalUser) -> CheckOut:
    """Mark a quiz. Choice questions are marked here; written answers get the
    model answer to compare against (a person marks them for real)."""
    _, l = await _lesson(db, slug, lesson_id, user)
    quiz = Quiz.model_validate(l.quiz or {})
    score = total = 0
    results: list[QuestionResult] = []
    for q in quiz.questions:
        given = body.answers.get(q.id)
        if q.type == "text":
            results.append(QuestionResult(id=q.id, correct=None, correct_options=[], explanation=q.explanation, model_answer=q.model_answer))
            continue
        total += q.points
        picked = set(given) if isinstance(given, list) else {given} if isinstance(given, str) and given else set()
        ok = picked == set(q.correct)
        score += q.points if ok else 0
        results.append(QuestionResult(id=q.id, correct=ok, correct_options=q.correct, explanation=q.explanation, model_answer=""))
    percent = round(score * 100 / total) if total else 0
    return CheckOut(score=score, total=total, percent=percent, passed=percent >= quiz.pass_mark, results=results)


# ---------- every resource in a course ----------
class LessonResources(BaseModel):
    lesson_id: str
    lesson_title: str
    module_title: str
    attachments: list[dict]


@router.get("/courses/{slug}/resources", response_model=list[LessonResources])
async def course_resources(slug: str, db: DB, user: CurrentUser) -> list[LessonResources]:
    """Files and links from every lesson, for learners enrolled in the course (and staff)."""
    c = await _course(db, slug, any_status=_staff(user))
    if not _staff(user) and not await db.scalar(select(Enrolment.id).where(Enrolment.user_id == user.id, Enrolment.course_id == c.id)):
        raise ApiError(403, "locked", "Enrol in the course to see its resources.")
    return [
        LessonResources(lesson_id=l.id, lesson_title=l.title, module_title=m.title, attachments=l.attachments)
        for m in c.modules
        for l in m.lessons
        if l.attachments
    ]


# ---------- Ask AI about a lesson ----------
class AskTurn(BaseModel):
    role: Literal["user", "tutor"]
    text: str = Field(max_length=4000)


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    history: list[AskTurn] = Field(default_factory=list, max_length=20)


class AskOut(BaseModel):
    answer: str
    model: str


@router.post("/courses/{slug}/lessons/{lesson_id}/ask", response_model=AskOut)
async def ask_lesson(slug: str, lesson_id: str, body: AskIn, db: DB, user: CurrentUser) -> AskOut:
    """The lesson tutor: for learners enrolled in the course (and staff)."""
    course, lesson = await _lesson(db, slug, lesson_id, user)
    question = body.question.strip()
    if not question:
        raise ApiError(422, "validation_error", "Type a question first.", fields={"question": "Type a question first."})
    ag = await agent_config(db, "lesson_tutor", user)
    try:
        async with run_logged(db, "lesson_tutor", ag.ai.model, user.id, f"{course.title}: {lesson.title}"[:200]):
            answer = await lesson_tutor.ask(ag.ai, course, lesson, question, [(t.role, t.text) for t in body.history], ag.temperature)
    except AiError as e:
        raise ApiError(502, "ai_failed", str(e)) from e
    await db.commit()
    return AskOut(answer=answer, model=ag.ai.model)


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
