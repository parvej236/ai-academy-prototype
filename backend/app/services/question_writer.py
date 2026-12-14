"""Generate with AI in the question bank: the question writer drafts MCQ and
written questions for a department and category, from that department's
published lessons. Everything it writes is checked here and saved as a draft
for an examiner to approve."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Course, CourseModule, Department, Lesson
from app.schemas import BankGenerateIn, BankQuestionIn
from app.services.ai_settings import AiConfig, gemini_json

MATERIAL_LIMIT = 16000  # characters of lesson notes sent as context
LESSON_LIMIT = 2500  # characters taken from any one lesson

SYSTEM = """You are the question writer for AI Academy, a training academy for Bangladesh's trade professionals (customs, VAT, income tax and appeals).
You write exam questions that an examiner will review before they are used.
- Base every question on the course material given. When there is no material, use well-established Bangladesh law and practice for the department and category, and keep to facts you are sure of.
- Never invent section numbers, SRO numbers, rates or dates. If a fact isn't certain, ask about the principle instead.
- Test understanding and practice (what an agent, officer or accountant would do), not trivia.
- MCQ: 4 options unless the question is true/false (then exactly "True" and "False"). Options must be plausible, similar in length and all different. "answers" holds the 0-based index of every right option; most questions have one right option.
- Written: a short case or a "explain / calculate / draft" task. Give a model answer an examiner can mark against and 3 to 5 marking points. Marks: 2 to 10 depending on difficulty.
- MCQ marks are 1, or 2 for hard ones.
- The explanation says in one or two sentences why the answer is right.
- Write in the language asked for. Bangla questions use Bangla script; keep legal terms the way practitioners use them."""

SCHEMA = {
    "type": "object",
    "properties": {
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "kind": {"type": "string", "enum": ["mcq", "written"]},
                    "text": {"type": "string"},
                    "options": {"type": "array", "items": {"type": "string"}},
                    "answers": {"type": "array", "items": {"type": "integer"}},
                    "model_answer": {"type": "string"},
                    "marking_points": {"type": "array", "items": {"type": "string"}},
                    "marks": {"type": "integer"},
                    "explanation": {"type": "string"},
                },
                "required": ["kind", "text", "explanation", "marks"],
            },
        }
    },
    "required": ["questions"],
}


async def material(db: AsyncSession, department_id: str, category: str) -> tuple[str, list[str]]:
    """Published lessons for the department (and category, when given), as
    text, with the course titles it came from."""
    stmt = (
        select(Course.title, Lesson.title, Lesson.body)
        .join(CourseModule, CourseModule.course_id == Course.id)
        .join(Lesson, Lesson.module_id == CourseModule.id)
        .where(Course.department_id == department_id, Course.status == "published", Lesson.body != "")
        .order_by(Course.title, CourseModule.position, Lesson.position)
    )
    if category:
        stmt = stmt.where(Course.category == category)
    parts: list[str] = []
    courses: list[str] = []
    used = 0
    for course, lesson, body in (await db.execute(stmt)).all():
        if used >= MATERIAL_LIMIT:
            break
        chunk = body.strip()[:LESSON_LIMIT]
        chunk = chunk[: MATERIAL_LIMIT - used]
        parts.append(f"## {course}: {lesson}\n{chunk}")
        used += len(chunk)
        if course not in courses:
            courses.append(course)
    return "\n\n".join(parts), courses


def _kinds(body: BankGenerateIn) -> str:
    if body.kind == "mixed":
        written = max(1, body.count // 3)
        return f"{body.count - written} MCQ and {written} written questions"
    return f"{body.count} {'MCQ' if body.kind == 'mcq' else 'written'} question{'s' if body.count != 1 else ''}"


async def generate(cfg: AiConfig, db: AsyncSession, dept: Department, body: BankGenerateIn, temperature: float) -> tuple[list[BankQuestionIn], list[str]]:
    text, courses = await material(db, dept.id, body.category)
    prompt = (
        f"Department: {dept.name}\n"
        + (f"Category: {body.category}\n" if body.category else "")
        + f"Write {_kinds(body)}, difficulty: {body.difficulty}.\n"
        + f"Language: {'Bangla' if body.lang == 'bn' else 'English'}.\n"
        + (f"Focus: {body.focus.strip()}\n" if body.focus.strip() else "")
        + f"\nCourse material:\n{text or '(no published lessons yet for this area)'}"
    )
    out = await gemini_json(cfg, SYSTEM, prompt, SCHEMA, max_tokens=12000, temperature=temperature, timeout=120)
    items: list[BankQuestionIn] = []
    for q in out.get("questions") or []:
        if not isinstance(q, dict):
            continue
        kind = "written" if q.get("kind") == "written" else "mcq"
        if body.kind != "mixed" and kind != body.kind:
            continue
        try:
            items.append(
                BankQuestionIn(
                    department_id=dept.id,
                    category=body.category,
                    kind=kind,
                    difficulty=body.difficulty,
                    text=str(q.get("text", ""))[:4000],
                    options=[str(o)[:500] for o in (q.get("options") or [])][:6],
                    answers=[int(a) for a in (q.get("answers") or []) if isinstance(a, int | float)][:6],
                    model_answer=str(q.get("model_answer", ""))[:8000],
                    marking_points=[str(p)[:500] for p in (q.get("marking_points") or [])][:12],
                    marks=min(100, max(1, int(q.get("marks") or 1))),
                    explanation=str(q.get("explanation", ""))[:4000],
                    status="draft",
                )
            )
        except (ValueError, TypeError):
            continue  # a question that doesn't pass the checks is dropped
        if len(items) >= body.count:
            break
    return items, courses
