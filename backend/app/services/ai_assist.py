"""AI help inside the lesson editor: draft or rework lesson text, write quiz
questions, write a lab case. Only the course and lesson context goes to
Gemini (titles, level, the lesson's own text), never learner or staff data."""

import uuid

from app.models import Course, Department
from app.schemas import AssistIn, QuizOption, QuizQuestion
from app.services.ai_settings import AiConfig, gemini_json

SYSTEM = """You help subject experts at AI Academy, a professional training academy in Bangladesh for \
importers, exporters, C&F agents, freight forwarders and tax practitioners (customs, VAT, income tax, \
tax appeals). Ground everything in Bangladesh law and practice (Customs Act 2023, VAT and Supplementary \
Duty Act 2012, Income Tax Act 2023, NBR rules and SROs, ASYCUDA World). Never invent section numbers, \
rates, SRO numbers or deadlines: write [Verify: what to check] where a figure must be confirmed. Write \
plain, professional English in Markdown unless asked for Bangla. Keep legal terms such as HS code or \
Bill of Entry in English."""

TEXT_SCHEMA = {"type": "OBJECT", "properties": {"text": {"type": "STRING"}}, "required": ["text"]}

QUESTION_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "questions": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "type": {"type": "STRING", "enum": ["single", "multiple", "text"]},
                    "prompt": {"type": "STRING"},
                    "options": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "correct": {"type": "ARRAY", "items": {"type": "INTEGER"}},
                    "explanation": {"type": "STRING"},
                    "model_answer": {"type": "STRING"},
                },
                # all required, or Gemini drops `correct` and the question is lost
                "required": ["type", "prompt", "options", "correct", "explanation", "model_answer"],
                "propertyOrdering": ["type", "prompt", "options", "correct", "explanation", "model_answer"],
            },
        }
    },
    "required": ["questions"],
}

LETTERS = "abcdefgh"


def to_questions(raw: list, limit: int = 100) -> list[QuizQuestion]:
    """Turn Gemini's questions (options as strings, answers as indexes) into
    valid quiz questions; anything malformed is dropped."""
    out: list[QuizQuestion] = []
    for q in raw[:limit]:
        if not isinstance(q, dict):
            continue
        kind = q.get("type") if q.get("type") in ("single", "multiple", "text") else "single"
        opts = [str(o).strip()[:500] for o in (q.get("options") or []) if str(o).strip()][:8]
        idx = [i for i in (q.get("correct") or []) if isinstance(i, int) and 0 <= i < len(opts)]
        if kind == "single" and len(idx) > 1:
            kind = "multiple"
        try:
            out.append(
                QuizQuestion(
                    id=f"q-{uuid.uuid4().hex[:10]}",
                    type=kind,
                    prompt=str(q.get("prompt", ""))[:3000],
                    options=[QuizOption(id=LETTERS[i], text=t) for i, t in enumerate(opts)] if kind != "text" else [],
                    correct=[LETTERS[i] for i in idx] if kind != "text" else [],
                    explanation=str(q.get("explanation") or "")[:3000],
                    model_answer=str(q.get("model_answer") or "")[:6000],
                    points=1 if kind != "text" else 5,
                )
            )
        except ValueError:
            continue
    return out


def _context(body: AssistIn, course: Course, dept: Department | None) -> str:
    lines = [
        f"Course: {course.title} ({dept.name if dept else course.department_id}, {course.category}, {course.level}, taught in {course.language})",
        f"Lesson: {body.lesson_title} (a {body.kind} lesson)",
    ]
    if course.outcomes:
        lines.append("Course outcomes: " + "; ".join(course.outcomes[:6]))
    if body.instructions.strip():
        lines.append(f"Instructions from the author: {body.instructions.strip()}")
    return "\n".join(lines)


def _task(body: AssistIn) -> str:
    text = body.text.strip()
    if body.action == "write":
        what = {
            "video": "Write the notes learners read under this lesson's video: a short summary, the key points as a list, one worked example, and 3 takeaways. 250 to 450 words.",
            "reading": "Write the full reading for this lesson: headings, clear explanations, a worked example from Bangladeshi practice, a short checklist, and key terms. 500 to 900 words.",
            "lab": "Write a realistic practice case for this lesson.",
            "quiz": "Write a two-sentence introduction for this quiz.",
        }[body.kind]
        return what + (f"\n\nBuild on this existing draft:\n{text}" if text else "")
    if body.action == "lab":
        return (
            "Write a realistic lab case for this lesson in Markdown: ## Scenario (a consignment, assessment, "
            "audit or notice with concrete facts and figures), ## Documents provided (a list), ## Your tasks "
            "(4 to 6 numbered tasks the learner must do), and ## What a good answer covers (for the marker)."
            + (f"\n\nUse or improve this draft:\n{text}" if text else "")
        )
    rework = {
        "improve": "Improve this text: clearer, better structured, correct, same meaning and length.",
        "simplify": "Rewrite this text in simpler words for a learner new to the topic. Keep every fact.",
        "expand": "Expand this text with more explanation and one more worked example. Keep the structure.",
        "bangla": "Translate this text into standard Bangla (Unicode). Keep Markdown, numbers, and legal terms like HS code or Bill of Entry in English.",
    }[body.action]
    return f"{rework}\n\nText:\n{text}"


async def assist(cfg: AiConfig, body: AssistIn, course: Course, dept: Department | None) -> tuple[str, list[QuizQuestion]]:
    ctx = _context(body, course, dept)
    if body.action == "quiz":
        ask = []
        if body.single:
            ask.append(f"{body.single} single-choice questions (4 options, exactly one right)")
        if body.multiple:
            ask.append(f"{body.multiple} multiple-choice questions (4 to 5 options, two or more right)")
        if body.written:
            ask.append(f"{body.written} written (descriptive) questions with a model answer a marker can use")
        total = (body.single + body.multiple + body.written) or 5
        prompt = (
            f"{ctx}\n\nWrite exactly {total} questions: {', '.join(ask) or '5 single-choice questions'}, at {body.difficulty} difficulty. "
            f"The `questions` array must hold all {total}. "
            "Test understanding and application, not trivia. Each choice question gets a one or two sentence explanation. "
            "For choice questions, `correct` lists the 0-based indexes of the right options and `model_answer` is empty. "
            "For written questions, `options` and `correct` are empty arrays and `model_answer` lists the marking points."
            + (f"\n\nBase the questions on this lesson material:\n{body.text.strip()[:12000]}" if body.text.strip() else "")
        )
        data = await gemini_json(cfg, SYSTEM, prompt, QUESTION_SCHEMA, temperature=0.4)
        return "", to_questions(data.get("questions") or [], limit=40)
    if body.action not in ("write", "lab") and not body.text.strip():
        from app.core.errors import ApiError

        raise ApiError(422, "no_text", "Write or paste some text first.")
    data = await gemini_json(cfg, SYSTEM, f"{ctx}\n\n{_task(body)}\n\nAnswer with the finished Markdown in `text`.", TEXT_SCHEMA)
    return str(data.get("text") or "").strip()[:20000], []
