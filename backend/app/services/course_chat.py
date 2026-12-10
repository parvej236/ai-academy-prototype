"""The course-planning chat beside Admin → Courses → New course.

The admin talks to the AI; it asks short questions about whatever is still
missing (topic, department, audience, level…) and proposes values for the
form. Every proposed value is checked here before it reaches the browser:
departments and categories must exist, choices must be on the list and
numbers stay in range. Only the course brief is sent to Gemini, never
anyone's personal details.
"""

import json
from typing import Any, Literal

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Department
from app.services.ai_settings import AiConfig, gemini_json

LANGUAGES = ["Bangla", "English", "Bilingual"]
LEVELS = ["Foundation", "Intermediate", "Advanced"]
TEXT_LIMITS = {"title": 200, "summary": 600, "audience": 500, "notes": 1500}


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(min_length=1, max_length=4000)


class CourseForm(BaseModel):
    """What the form holds right now, so the AI doesn't ask twice."""

    title: str = Field(default="", max_length=300)
    summary: str = Field(default="", max_length=1000)
    department_id: str = Field(default="", max_length=20)
    category: str = Field(default="", max_length=80)
    type: str = Field(default="", max_length=40)
    level: str = Field(default="", max_length=20)
    language: str = Field(default="", max_length=20)
    modules: int = Field(default=5, ge=0, le=20)
    lessons_per_module: int = Field(default=4, ge=0, le=20)
    audience: str = Field(default="", max_length=600)
    notes: str = Field(default="", max_length=2000)


class CourseChatIn(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)
    form: CourseForm = CourseForm()
    lang: Literal["en", "bn"] = "en"


class CourseChatOut(BaseModel):
    reply: str
    updates: dict[str, Any]  # only fields that changed and passed the checks
    suggestions: list[str]  # quick replies the admin can tap
    ready: bool  # enough to write the course
    action: Literal["none", "write", "blank"]  # the admin asked to write it, or to start a blank draft
    reply_lang: Literal["en", "bn", "banglish"]  # how the admin wrote, so the browser can match it
    model: str


SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "reply": {"type": "STRING", "description": "Your message to the admin: short, friendly, at most two questions."},
        "form": {
            "type": "OBJECT",
            "description": "The COMPLETE form after this turn: copy every current value, and change only what the admin told you or what you propose. Use \"\" for text nobody has given yet.",
            "properties": {
                "title": {"type": "STRING"},
                "summary": {"type": "STRING"},
                "department_id": {"type": "STRING"},
                "category": {"type": "STRING"},
                "level": {"type": "STRING", "enum": LEVELS},
                "language": {"type": "STRING", "enum": LANGUAGES},
                "modules": {"type": "INTEGER"},
                "lessons_per_module": {"type": "INTEGER"},
                "audience": {"type": "STRING"},
                "notes": {"type": "STRING"},
            },
            "required": ["title", "summary", "department_id", "category", "level", "language", "modules", "lessons_per_module", "audience", "notes"],
        },
        "suggestions": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "2 to 4 short replies the admin might tap, answering your question."},
        "ready": {"type": "BOOLEAN", "description": "True once title, department and category are set and the admin has answered the basics."},
        "action": {"type": "STRING", "enum": ["none", "write", "blank"], "description": "write: the admin asked you to write/generate the course now. blank: they asked for an empty draft. Otherwise none."},
        "reply_lang": {"type": "STRING", "enum": ["en", "bn", "banglish"], "description": "How the admin's latest message was written: English, Bangla script, or Banglish (Bangla in English letters)."},
    },
    "required": ["reply", "form", "suggestions", "ready", "action", "reply_lang"],
}


def _system(depts: list[Department], lang: str) -> str:
    catalogue = "\n".join(f"- {d.id}: {d.name}. Categories: {', '.join(d.categories)}" for d in depts)
    fallback = "Bangla" if lang == "bn" else "English"
    return f"""You help an admin plan a new course for AI Academy, a Bangladesh training academy for customs, VAT, income tax and trade law.

Your job is a short, friendly conversation that fills in the course form. Then the admin presses "Write with AI" (AI drafts every module and lesson) or "Save and continue to Lessons" (an empty draft they fill in themselves), or simply asks you to.

Language (important):
- The admin may write in English, in Bangla script, or in Banglish: Bangla written with English letters, often mixed with English words, e.g. "ami VAT er upor ekta course banate chai", "4 ta module, protita te 3 ta lesson", "intermediate level e, bangla te".
- Understand all three, including typos, short forms and casual spelling ("ki", "kmn", "lagbe", "na", "hm", "ok", "thik ase", "dao", "koro").
- Reply in the SAME style as the admin's latest message: Bangla script gets Bangla script; Banglish gets simple Banglish in English letters; English gets plain English. If they mix, mirror the mix. Write "suggestions" in that same style. If unclear, use {fallback}.
- Set "reply_lang" to how they wrote.
- Form values: write "title" and "summary" in Bangla script when the course language is Bangla, otherwise in English. Write "audience" and "notes" in English (translate if needed) so the writing step understands them.

How to talk:
- Be brief and warm: one or two short sentences, then at most two questions. No long lists.
- Ask only about what's still missing or unclear in the current form, roughly in this order: what the course teaches, who it's for, department and category, level, language, how many modules and lessons, anything to include or avoid (laws, SROs, forms, cases).
- Always return the whole form in "form". Every time the admin gives a fact, write it into the matching field in the same turn; never say you've set something without setting it. You may propose a clear title and a one-sentence summary yourself.
- Pick the department and the closest category from the list below as soon as the topic is clear.
- The admin can change anything at any time ("module 6 ta koro", "make it advanced", "title ta change koro"): update the form and confirm in a few words.
- Offer 2 to 4 tappable "suggestions" that answer your own question (level names, module counts, audiences…). Once ready, one suggestion should be "Write with AI" in the admin's style (e.g. "লিখে দাও", "Likhe dao").
- When the basics are covered, set "ready" true and say they can write it now or keep refining.
- If the admin asks you to write/generate/start the course ("write it", "generate", "লিখে দাও", "likhe dao", "shuru koro", "banai dao") set "action" to "write"; if they ask for an empty/blank draft set "blank". Otherwise "none".
- Never ask for anyone's personal details. Don't invent laws; say "[Verify]" if unsure.
- If asked about something unrelated, answer in one line and steer back to the course.

Departments (use the id in department_id, and a category from that department exactly as written):
{catalogue}

Levels: {", ".join(LEVELS)}. Languages: {", ".join(LANGUAGES)}.
Modules: 2 to 12. Lessons per module: 2 to 8."""


def clean_updates(raw: dict[str, Any], form: CourseForm, depts: dict[str, Department]) -> dict[str, Any]:
    """Keep only valid values that differ from the form."""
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
        out["category"] = current.categories[0]  # keep the pair valid
    for key, allowed in (("level", LEVELS), ("language", LANGUAGES)):
        if raw.get(key) in allowed and raw[key] != getattr(form, key):
            out[key] = raw[key]
    for key, lo, hi in (("modules", 2, 12), ("lessons_per_module", 2, 8)):
        v = raw.get(key)
        if isinstance(v, int) and not isinstance(v, bool):
            v = max(lo, min(hi, v))
            if v != getattr(form, key):
                out[key] = v
    for key, limit in TEXT_LIMITS.items():
        v = raw.get(key)
        if isinstance(v, str) and v.strip() and v.strip() != getattr(form, key).strip():
            out[key] = v.strip()[:limit]
    return out


async def chat(db: AsyncSession, cfg: AiConfig, body: CourseChatIn, temperature: float) -> CourseChatOut:
    depts = list((await db.scalars(select(Department).order_by(Department.position))).all())
    by_id = {d.id: d for d in depts}
    msgs = body.messages[-20:]
    # Gemini wants the conversation to start with the user and alternate
    while msgs and msgs[0].role != "user":
        msgs = msgs[1:]
    history = [{"role": "model" if m.role == "assistant" else "user", "parts": [{"text": m.text}]} for m in msgs[:-1]]
    last = msgs[-1].text if msgs else body.messages[-1].text
    prompt = f"Current form (JSON):\n{json.dumps(body.form.model_dump(), ensure_ascii=False)}\n\nAdmin: {last}"
    data = await gemini_json(cfg, _system(depts, body.lang), prompt, SCHEMA, max_tokens=2000, temperature=temperature, timeout=45, history=history)
    updates = clean_updates(data.get("form") or data.get("updates") or {}, body.form, by_id)
    merged = body.form.model_copy(update=updates)
    ready = bool(data.get("ready")) and len(merged.title.strip()) >= 5 and merged.department_id in by_id and bool(merged.category)
    suggestions = [s.strip()[:80] for s in (data.get("suggestions") or []) if isinstance(s, str) and s.strip()][:4]
    reply = str(data.get("reply") or "").strip() or ("Done." if updates else "Tell me a little more about the course.")
    action = data.get("action") if data.get("action") in ("write", "blank") and ready else "none"
    reply_lang = data.get("reply_lang") if data.get("reply_lang") in ("en", "bn", "banglish") else body.lang
    return CourseChatOut(reply=reply, updates=updates, suggestions=suggestions, ready=ready, action=action, reply_lang=reply_lang, model=cfg.model)
