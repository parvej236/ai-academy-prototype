"""The AI chat docked beside the course editor (Admin → Courses → a course).

It sees the step that's open (Details, Lessons or Enrolments), the details
form, the outline and the lesson being edited, and it can change only what's
on that step: the details on Details; the open lesson (title, minutes, notes,
free preview, quiz questions) and the outline on Lessons. It can add, rename
and reorder modules and lessons, but never delete them: a lesson it leaves out
is put back. Every value is checked here before it reaches the browser, and
the browser lists each change so it can be undone. Nothing is saved until
the admin presses Save. Only the course content goes to Gemini, never
learner or staff details.
"""

import json
from typing import Any, Literal

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Course, Department
from app.schemas import QuizQuestion
from app.services.ai_assist import QUESTION_SCHEMA, to_questions
from app.services.ai_settings import AiConfig, gemini_json
from app.services.course_chat import LANGUAGES, LEVELS, ChatMessage

Step = Literal["details", "content", "enrolments"]
DETAIL_LIMITS = {"title": 200, "summary": 600, "instructor_title": 200, "audience": 2000, "outcomes": 2000}
LESSON_KEYS = ("lesson_title", "lesson_minutes", "lesson_preview", "lesson_body", "lesson_quiz")


class OutlineLesson(BaseModel):
    ref: str = Field(default="", max_length=40)  # the editor's key for a lesson that exists; "" for a new one
    title: str = Field(default="", max_length=300)
    minutes: int = Field(default=10, ge=0, le=1000)
    kind: str = Field(default="", max_length=20)
    has_video: bool = False
    has_notes: bool = False
    questions: int = Field(default=0, ge=0, le=200)


class OutlineModule(BaseModel):
    title: str = Field(default="", max_length=300)
    lessons: list[OutlineLesson] = Field(default=[], max_length=60)


class EditorForm(BaseModel):
    """What the editor holds right now, unsaved changes included."""

    step: Step = "details"
    title: str = Field(default="", max_length=300)
    summary: str = Field(default="", max_length=1000)
    department_id: str = Field(default="", max_length=20)
    category: str = Field(default="", max_length=80)
    level: str = Field(default="", max_length=20)
    language: str = Field(default="", max_length=20)
    instructor_title: str = Field(default="", max_length=300)
    audience: str = Field(default="", max_length=3000)
    outcomes: str = Field(default="", max_length=3000)
    instructors: list[str] = Field(default=[], max_length=20)  # names only, for context
    learners: int = Field(default=0, ge=0)
    status: str = Field(default="", max_length=20)
    outline: list[OutlineModule] = Field(default=[], max_length=30)
    lesson_ref: str = Field(default="", max_length=40)
    lesson_title: str = Field(default="", max_length=300)
    lesson_minutes: int = Field(default=0, ge=0, le=1000)
    lesson_preview: bool = False
    lesson_body: str = Field(default="", max_length=30000)
    lesson_quiz: list[QuizQuestion] = Field(default=[], max_length=100)


class EditorChatIn(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)
    form: EditorForm = EditorForm()
    lang: Literal["en", "bn"] = "en"


class EditorChatOut(BaseModel):
    reply: str
    updates: dict[str, Any]  # only values that changed and passed the checks
    suggestions: list[str]
    go_to: Literal["", "details", "content", "enrolments"]  # open another step
    open_lesson: str  # open this lesson (an outline ref)
    reply_lang: Literal["en", "bn", "banglish"]
    ready: bool = False  # the shared chat panel expects it
    action: str = "none"
    model: str


_Q = QUESTION_SCHEMA["properties"]["questions"]
SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "reply": {"type": "STRING", "description": "Your message: short and friendly. Say what you changed, or answer the question."},
        "details": {
            "type": "OBJECT",
            "description": "Only on the Details step: the details fields you change this turn. Leave out fields you don't change.",
            "properties": {
                "title": {"type": "STRING"},
                "summary": {"type": "STRING"},
                "department_id": {"type": "STRING"},
                "category": {"type": "STRING"},
                "level": {"type": "STRING", "enum": LEVELS},
                "language": {"type": "STRING", "enum": LANGUAGES},
                "instructor_title": {"type": "STRING"},
                "audience": {"type": "STRING", "description": "One per line."},
                "outcomes": {"type": "STRING", "description": "One per line."},
            },
        },
        "lesson": {
            "type": "OBJECT",
            "description": "Only on the Lessons step, for the OPEN lesson: the fields you change. `body` is the full new notes in Markdown, replacing the old ones.",
            "properties": {
                "title": {"type": "STRING"},
                "minutes": {"type": "INTEGER"},
                "preview": {"type": "BOOLEAN"},
                "body": {"type": "STRING"},
            },
        },
        "new_questions": {**_Q, "description": "Only on the Lessons step: quiz questions to ADD to the open lesson's quiz. Empty unless asked for questions."},
        "outline": {
            "type": "ARRAY",
            "description": "Only on the Lessons step and only when adding, renaming or reordering modules or lessons: the COMPLETE new outline. Keep each existing lesson's `ref`; new lessons get ref \"\". Empty array when the outline doesn't change.",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "title": {"type": "STRING"},
                    "lessons": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {"ref": {"type": "STRING"}, "title": {"type": "STRING"}, "minutes": {"type": "INTEGER"}},
                            "required": ["ref", "title", "minutes"],
                        },
                    },
                },
                "required": ["title", "lessons"],
            },
        },
        "open_lesson": {"type": "STRING", "description": "A lesson ref to open in the editor, when the admin asks to go to a lesson. Otherwise \"\"."},
        "go_to": {"type": "STRING", "enum": ["none", "details", "content", "enrolments"], "description": "A step to open when the admin asks for something on another step. Otherwise none."},
        "suggestions": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "2 to 4 short next requests the admin might tap."},
        "reply_lang": {"type": "STRING", "enum": ["en", "bn", "banglish"], "description": "How the admin's latest message was written."},
    },
    "required": ["reply", "suggestions", "reply_lang", "go_to", "open_lesson"],
}


def _system(course: Course, depts: list[Department], lang: str) -> str:
    catalogue = "\n".join(f"- {d.id}: {d.name}. Categories: {', '.join(d.categories)}" for d in depts)
    fallback = "Bangla" if lang == "bn" else "English"
    return f"""You are the AI co-author docked beside the course editor at AI Academy, a Bangladesh training academy for importers, exporters, C&F agents, freight forwarders and tax practitioners (customs, VAT, income tax, trade law). You help an admin or instructor finish the course "{course.title}".

The editor has three steps:
- Details: title, summary, department, category, level, language, lead instructor's title, who it's for, what learners will be able to do. (Instructors are picked by hand; you can't change them.)
- Lessons: the outline (modules and lessons) on the left, and the open lesson on the right: title, minutes, free preview, video, notes (Markdown), resources (files and links) and a quiz.
- Enrolments: who is enrolled. You can't change enrolments; answer questions only.

What you can change (only on the step that's open; the form tells you which):
- Details step: fields in `details`.
- Lessons step: the open lesson in `lesson` (title, minutes, preview, body = the full notes), quiz questions to add in `new_questions`, and the outline in `outline` (add, rename and reorder modules and lessons). You can't delete lessons, upload videos or add files: say the admin does that in the editor.
- If the admin asks for something on another step, set `go_to` to that step, say you've opened it, and put their request (short) as the first suggestion so they can tap it.
- To work on a different lesson, set `open_lesson` to its ref and say you've opened it; change it on the next turn.
- Nothing is saved until the admin presses Save; every change you make can be undone. Never claim you changed something you didn't put in the fields.

Writing lesson notes:
- Ground everything in Bangladesh law and practice (Customs Act 2023, VAT and Supplementary Duty Act 2012, Income Tax Act 2023, NBR rules and SROs, ASYCUDA World). Never invent section numbers, rates, SRO numbers or deadlines: write [Verify: what to check] where a figure must be confirmed.
- Notes for a video lesson: a short summary, key points, one worked example, 3 takeaways (250 to 450 words). A reading lesson: headings, explanations, a worked example from Bangladeshi practice, a checklist and key terms (500 to 900 words). Keep the existing notes' facts when improving them.
- Write notes in the course language (Bangla script for Bangla courses; English for English and bilingual courses unless asked), with legal terms like HS code or Bill of Entry in English.
- Quiz questions test understanding and application. Choice questions: `correct` lists 0-based indexes of the right options, `model_answer` empty, a one or two sentence explanation. Written questions: `options` and `correct` empty, `model_answer` lists the marking points.

Language of your reply (important):
- The admin may write in English, Bangla script, or Banglish (Bangla in English letters, e.g. "ei lesson er notes likhe dao", "3 ta MCQ banao"). Understand all three, typos and short forms included.
- Reply in the same style as their latest message, and write `suggestions` in that style. If unclear, use {fallback}. Set `reply_lang` to how they wrote.

How to talk: brief and warm, one to three sentences. Don't paste the notes or questions into your reply; they go in the fields and appear in the editor. Ask one short question only when the request is unclear. If asked something unrelated, answer in one line and steer back to the course. Never ask for anyone's personal details.

Departments (use the id, and a category from that department exactly as written):
{catalogue}
Levels: {", ".join(LEVELS)}. Languages: {", ".join(LANGUAGES)}."""


def _clean_details(raw: Any, form: EditorForm, depts: dict[str, Department]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    out: dict[str, Any] = {}
    dept_id = raw.get("department_id") if raw.get("department_id") in depts else None
    if dept_id and dept_id != form.department_id:
        out["department_id"] = dept_id
    current = depts.get(dept_id or form.department_id)
    cat = raw.get("category")
    if current and isinstance(cat, str):
        match = next((c for c in current.categories if c.lower() == cat.strip().lower()), None)
        if match and (match != form.category or "department_id" in out):
            out["category"] = match
    if "department_id" in out and "category" not in out and current:
        out["category"] = current.categories[0]
    for key, allowed in (("level", LEVELS), ("language", LANGUAGES)):
        if raw.get(key) in allowed and raw[key] != getattr(form, key):
            out[key] = raw[key]
    for key, limit in DETAIL_LIMITS.items():
        v = raw.get(key)
        if isinstance(v, str) and v.strip() and v.strip() != getattr(form, key).strip():
            out[key] = v.strip()[:limit]
    if "title" in out and len(out["title"]) < 5:
        del out["title"]
    return out


def _clean_lesson(raw: Any, form: EditorForm) -> dict[str, Any]:
    if not isinstance(raw, dict) or not form.lesson_ref:
        return {}
    out: dict[str, Any] = {}
    t = raw.get("title")
    if isinstance(t, str) and t.strip() and t.strip() != form.lesson_title.strip():
        out["lesson_title"] = t.strip()[:200]
    m = raw.get("minutes")
    if isinstance(m, int) and not isinstance(m, bool) and 1 <= m <= 600 and m != form.lesson_minutes:
        out["lesson_minutes"] = m
    p = raw.get("preview")
    if isinstance(p, bool) and p != form.lesson_preview:
        out["lesson_preview"] = p
    b = raw.get("body")
    if isinstance(b, str) and b.strip() and b.strip() != form.lesson_body.strip():
        out["lesson_body"] = b.strip()[:20000]
    return out


def clean_outline(raw: Any, form: EditorForm) -> list[dict[str, Any]] | None:
    """The new outline, or None when it's missing, invalid or unchanged.
    Existing lessons keep their ref; any the AI left out go back where they were."""
    if not isinstance(raw, list) or not raw:
        return None
    known = {ls.ref: (mi, ls) for mi, m in enumerate(form.outline) for ls in m.lessons if ls.ref}
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for m in raw[:30]:
        if not isinstance(m, dict):
            continue
        title = str(m.get("title") or "").strip()[:200] or f"Module {len(out) + 1}"
        lessons = []
        for ls in (m.get("lessons") or [])[:60]:
            if not isinstance(ls, dict):
                continue
            ref = str(ls.get("ref") or "").strip()
            lt = str(ls.get("title") or "").strip()[:200]
            mins = ls.get("minutes")
            mins = mins if isinstance(mins, int) and not isinstance(mins, bool) and 0 <= mins <= 600 else None
            if ref in known and ref not in seen:
                seen.add(ref)
                old = known[ref][1]
                lessons.append({"ref": ref, "title": lt or old.title, "minutes": old.minutes if mins is None else mins})
            elif lt:
                lessons.append({"ref": "", "title": lt, "minutes": mins or 10})
        out.append({"title": title, "lessons": lessons})
    if not out:
        return None
    # never drop a lesson: put back any the AI left out, in its old module
    for ref, (mi, old) in known.items():
        if ref not in seen:
            out[min(mi, len(out) - 1)]["lessons"].append({"ref": ref, "title": old.title, "minutes": old.minutes})
    before = [{"title": m.title, "lessons": [{"ref": ls.ref, "title": ls.title, "minutes": ls.minutes} for ls in m.lessons]} for m in form.outline]
    return None if out == before else out


async def chat(db: AsyncSession, cfg: AiConfig, course: Course, body: EditorChatIn, temperature: float) -> EditorChatOut:
    depts = list((await db.scalars(select(Department).order_by(Department.position))).all())
    by_id = {d.id: d for d in depts}
    f = body.form
    msgs = body.messages[-20:]
    while msgs and msgs[0].role != "user":
        msgs = msgs[1:]
    history = [{"role": "model" if m.role == "assistant" else "user", "parts": [{"text": m.text}]} for m in msgs[:-1]]
    last = msgs[-1].text if msgs else body.messages[-1].text

    ctx = f.model_dump(exclude={"lesson_quiz", "lesson_body"})
    if f.step == "content" and f.lesson_ref:
        ctx["lesson_body"] = f.lesson_body[:12000]
        ctx["lesson_quiz"] = [q.prompt[:200] for q in f.lesson_quiz]
    else:
        for k in ("lesson_ref", "lesson_title", "lesson_minutes", "lesson_preview"):
            ctx.pop(k, None)
    step_name = {"details": "Details", "content": "Lessons", "enrolments": "Enrolments"}[f.step]
    open_note = f"The open lesson is ref {f.lesson_ref}." if f.step == "content" and f.lesson_ref else ("No lesson is open." if f.step == "content" else "")
    prompt = f"Open step: {step_name}. {open_note}\nEditor (JSON):\n{json.dumps(ctx, ensure_ascii=False)}\n\nAdmin: {last}"

    data = await gemini_json(cfg, _system(course, depts, body.lang), prompt, SCHEMA, max_tokens=8000, temperature=temperature, timeout=90, history=history)

    updates: dict[str, Any] = {}
    if f.step == "details":
        updates.update(_clean_details(data.get("details"), f, by_id))
    if f.step == "content":
        outline = clean_outline(data.get("outline"), f)
        if outline is not None:
            updates["outline"] = outline
        lesson = _clean_lesson(data.get("lesson"), f)
        new_q = to_questions(data.get("new_questions") or [], limit=20) if f.lesson_ref else []
        if new_q:
            lesson["lesson_quiz"] = [q.model_dump() for q in [*f.lesson_quiz, *new_q]][:100]
        if lesson:
            updates.update(lesson)
            updates["lesson_ref"] = f.lesson_ref  # which lesson these belong to (undo puts it back there)

    refs = {ls.ref for m in f.outline for ls in m.lessons if ls.ref}
    open_lesson = data.get("open_lesson") if data.get("open_lesson") in refs and data.get("open_lesson") != f.lesson_ref else ""
    go_to = data.get("go_to") if data.get("go_to") in ("details", "content", "enrolments") and data.get("go_to") != f.step else ""
    if open_lesson and f.step != "content":
        go_to = "content"
    suggestions = [s.strip()[:80] for s in (data.get("suggestions") or []) if isinstance(s, str) and s.strip()][:4]
    reply = str(data.get("reply") or "").strip() or ("Done." if updates else "What would you like to change?")
    reply_lang = data.get("reply_lang") if data.get("reply_lang") in ("en", "bn", "banglish") else body.lang
    return EditorChatOut(reply=reply, updates=updates, suggestions=suggestions, go_to=go_to, open_lesson=open_lesson, reply_lang=reply_lang, model=cfg.model)
