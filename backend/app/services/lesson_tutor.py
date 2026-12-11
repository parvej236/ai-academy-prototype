"""Ask AI on the learning page: answers a learner's question about the lesson
they are studying. Only the course and the lesson's own text go to the model,
never the learner's personal details."""

from app.models import Course, Lesson
from app.services.ai_settings import AiConfig, gemini_json

NOTES_LIMIT = 12000  # characters of lesson notes sent as context

SYSTEM = """You are the lesson tutor in AI Academy, a training academy for Bangladesh's trade professionals (customs, VAT, income tax and appeals).
A learner is studying one lesson and asks you about it.
- Answer from the lesson notes first. When the notes don't cover the question, say so in one short line, then give general guidance and name the law, rule or SRO to check.
- Be practical and short: a direct answer, then at most a few bullet points or steps. Use plain words a working C&F agent or accountant would use.
- Reply in the learner's language: English, Bangla, or Banglish (Bangla in Latin letters), matching how they wrote.
- Don't invent section numbers, rates or dates. If you aren't sure, say what to verify and where.
- This is study help, not legal advice for a live case; say so only when the learner asks what to do in a real dispute."""

SCHEMA = {"type": "object", "properties": {"answer": {"type": "string"}}, "required": ["answer"]}


def _context(course: Course, lesson: Lesson) -> str:
    notes = (lesson.body or "").strip()
    if len(notes) > NOTES_LIMIT:
        notes = notes[:NOTES_LIMIT] + "\n…"
    files = ", ".join(a.get("name", "") for a in (lesson.attachments or []) if a.get("name"))
    return (
        f"Course: {course.title} ({course.level}, {course.category})\n"
        f"Lesson: {lesson.title}\n"
        + (f"Resources attached: {files}\n" if files else "")
        + f"Lesson notes:\n{notes or '(this lesson has no written notes; it is mainly a video)'}"
    )


async def ask(cfg: AiConfig, course: Course, lesson: Lesson, question: str, history: list[tuple[str, str]], temperature: float = 0.3) -> str:
    """One answer. `history` is the earlier turns of this chat as (role, text),
    role being "user" or "tutor"."""
    turns = [{"role": "user" if role == "user" else "model", "parts": [{"text": text}]} for role, text in history[-8:]]
    prompt = f"{_context(course, lesson)}\n\nLearner's question: {question}"
    out = await gemini_json(cfg, SYSTEM, prompt, SCHEMA, max_tokens=2000, temperature=temperature, timeout=60, history=turns)
    answer = str(out.get("answer", "")).strip()
    return answer or "I couldn't put an answer together for that. Try asking it another way."
