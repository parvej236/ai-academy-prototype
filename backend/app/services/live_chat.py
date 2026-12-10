"""The scheduling chat beside Admin → Live classes → Schedule class.

The admin says what the class is and when ("kal shondha 7 tay", "next
Friday 8pm", "শুক্রবার রাত ৮টা"), in English, Bangla or Banglish. The AI
fills in the title, course, date, time and length. The server checks every
value, then checks the proposed time against the timetable: a clash with
the expert's other classes blocks scheduling, and nearby free slots are
offered instead.

What goes to Gemini: today's date, the form, course titles, and the titles
and times of other classes. Never anyone's name or contact details: the
expert is picked in the form, and the AI only hears whether one is picked
and when that expert is busy.
"""

import json
import re
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Course, LiveClass
from app.services.ai_settings import AiConfig, gemini_json
from app.services.course_chat import ChatMessage
from app.services.live import ACTIVE, BD, clashes_in, end_of, find_clashes, free_slots, from_bd, label, same_expert

TEXT_LIMITS = {"title": 200, "description": 1500}


class LiveForm(BaseModel):
    title: str = Field(default="", max_length=300)
    description: str = Field(default="", max_length=2000)
    course_slug: str = Field(default="", max_length=80)
    date: str = Field(default="", max_length=10)  # YYYY-MM-DD, Bangladesh time
    time: str = Field(default="", max_length=5)  # HH:MM, 24-hour
    minutes: int = Field(default=60, ge=0, le=600)
    # picked in the form, never sent to the AI
    instructor_id: uuid.UUID | None = None
    expert: str = Field(default="", max_length=120)


class LiveChatIn(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)
    form: LiveForm = LiveForm()
    exclude_id: str | None = Field(default=None, max_length=60)  # the class being edited
    lang: Literal["en", "bn"] = "en"


class ClashOut(BaseModel):
    kind: Literal["expert", "tight", "overlap"]
    id: str
    title: str
    expert: str
    starts_at: datetime
    minutes: int


class SlotOut(BaseModel):
    date: str
    time: str
    label: str


class LiveChatOut(BaseModel):
    reply: str
    updates: dict[str, Any]
    suggestions: list[str]
    ready: bool
    action: Literal["none", "schedule"]
    reply_lang: Literal["en", "bn", "banglish"]
    clashes: list[ClashOut]
    slots: list[SlotOut]  # free times nearby, when the chosen one clashes
    model: str


SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "reply": {"type": "STRING", "description": "Your message to the admin: short and friendly, at most two questions."},
        "form": {
            "type": "OBJECT",
            "description": "The COMPLETE form after this turn: copy every current value and change only what the admin told you or what you propose. \"\" for text nobody has given.",
            "properties": {
                "title": {"type": "STRING"},
                "description": {"type": "STRING"},
                "course_slug": {"type": "STRING"},
                "date": {"type": "STRING", "description": "YYYY-MM-DD in Bangladesh time, or \"\""},
                "time": {"type": "STRING", "description": "HH:MM, 24-hour, Bangladesh time, or \"\""},
                "minutes": {"type": "INTEGER"},
            },
            "required": ["title", "description", "course_slug", "date", "time", "minutes"],
        },
        "suggestions": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "2 to 4 short replies the admin might tap."},
        "action": {"type": "STRING", "enum": ["none", "schedule"], "description": "schedule: the admin asked to save/schedule/confirm the class now. Otherwise none."},
        "reply_lang": {"type": "STRING", "enum": ["en", "bn", "banglish"], "description": "How the admin's latest message was written."},
    },
    "required": ["reply", "form", "suggestions", "action", "reply_lang"],
}


def _fmt(c: LiveClass) -> str:
    s, e = c.starts_at.astimezone(BD), end_of(c).astimezone(BD)
    return f"{s:%a %Y-%m-%d %H:%M}–{e:%H:%M} · {c.title}"


def _system(now: datetime, courses: list[Course], lang: str) -> str:
    local = now.astimezone(BD)
    catalogue = "\n".join(f"- {c.slug}: {c.title}" for c in courses) or "(no courses yet)"
    fallback = "Bangla" if lang == "bn" else "English"
    return f"""You help an admin of AI Academy (a Bangladesh training academy for customs, VAT, income tax and trade law) schedule a live class.

Right now it is {local:%A %d %B %Y, %H:%M} in Bangladesh (Asia/Dhaka, UTC+6). All dates and times you write are Bangladesh time.

Your job is a short, friendly chat that fills in the form: title, a one-line description, the linked course (optional), date, start time and length. The admin picks the expert in the form themselves; never ask for names or contact details.

Language (important):
- The admin may write English, Bangla script, or Banglish (Bangla in English letters, mixed with English), e.g. "kal shondha 7 tay ekta live class rakho", "porshu rat 8 ta", "agami shukrobar bikal 4 tay, 1 ghonta".
- Reply in the SAME style as their latest message (Bangla script / simple Banglish / plain English). Write "suggestions" in that style too. If unclear, use {fallback}. Set "reply_lang".
- Write the title in the language the admin uses for it; English if unsure.

Understanding dates and times:
- aj/আজ = today, kal/কাল = tomorrow (when talking about the future), porshu/পরশু = the day after tomorrow, agami/next = the coming one.
- Days: robibar/রবিবার Sun, shombar/সোমবার Mon, mongolbar/মঙ্গলবার Tue, budhbar/বুধবার Wed, brihoshpotibar/বৃহস্পতিবার Thu, shukrobar/শুক্রবার Fri, shonibar/শনিবার Sat. A bare day name means its next date after today.
- Parts of the day: shokal/সকাল morning (a bare number means AM), dupur/দুপুর midday (12–2 PM), bikal/বিকাল afternoon (3–5 PM), shondha/সন্ধ্যা evening (6–7 PM), rat/রাত night (8–11 PM). "7 ta"/"৭টা" in the evening is 19:00. Without a part of day, numbers 1–8 usually mean PM for classes.
- Bangla digits ০১২৩৪৫৬৭৮৯ are 0–9. "dedh ghonta"/"দেড় ঘণ্টা" = 90 minutes, "aadhghonta"/"আধা ঘণ্টা" = 30, "1 ghonta" = 60.
- Never pick a time in the past. Classes are 15 to 240 minutes (default 60).

How to talk:
- One or two short sentences, then at most two questions. Ask only for what's missing: what the class is about, then date and time, then length, then the course.
- Always return the whole form. When the admin gives a fact, write it into the form in the same turn. You may propose a clear title and description.
- Pick the matching course from the list when the topic fits one; leave course_slug "" if none fits.
- Use the timetable below. Avoid times that overlap other classes, and the expert's busy times. If the admin asks for a free time ("kobe free?", "when is free?"), propose one that fits.
- The server checks clashes after you answer and shows them to the admin; if the current form already clashes (see "Clashes now"), say so plainly and propose another time.
- When title, date, time and length are set, say it's ready and that they can say "schedule it" ("schedule koro", "শিডিউল করো", "fix koro"). If they ask to save/schedule/confirm, set "action" to "schedule". Otherwise "none".
- If no expert is picked yet, remind them in a few words to choose one in the Expert field.
- If asked something unrelated, answer in one line and steer back.

Courses (use the slug in course_slug):
{catalogue}"""


def clean_updates(raw: dict[str, Any], form: LiveForm, slugs: set[str], now: datetime) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, limit in TEXT_LIMITS.items():
        v = raw.get(key)
        if isinstance(v, str) and v.strip() and v.strip() != getattr(form, key).strip():
            out[key] = v.strip()[:limit]
    slug = raw.get("course_slug")
    if isinstance(slug, str) and slug in slugs and slug != form.course_slug:
        out["course_slug"] = slug
    d = raw.get("date")
    if isinstance(d, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", d):
        try:
            day = date.fromisoformat(d)
            if now.astimezone(BD).date() <= day <= now.astimezone(BD).date() + timedelta(days=366) and d != form.date:
                out["date"] = d
        except ValueError:
            pass
    t = raw.get("time")
    if isinstance(t, str) and re.fullmatch(r"\d{1,2}:\d{1,2}", t):
        h, m = (int(x) for x in t.split(":"))
        if h < 24 and m < 60:
            t = f"{h:02d}:{m:02d}"
            if t != form.time:
                out["time"] = t
    mins = raw.get("minutes")
    if isinstance(mins, int) and not isinstance(mins, bool) and mins > 0:
        mins = max(15, min(240, round(mins / 5) * 5))
        if mins != form.minutes:
            out["minutes"] = mins
    return out


def clash_out(c) -> ClashOut:  # noqa: ANN001 - live.Clash
    return ClashOut(kind=c.kind, id=c.cls.id, title=c.cls.title, expert=c.cls.expert, starts_at=c.cls.starts_at, minutes=c.cls.minutes)


async def chat(db: AsyncSession, cfg: AiConfig, body: LiveChatIn, temperature: float, now: datetime | None = None) -> LiveChatOut:
    now = now or datetime.now(UTC)
    courses = list((await db.scalars(select(Course).where(Course.status != "archived").order_by(Course.updated_at.desc()).limit(120))).all())
    slugs = {c.slug for c in courses}
    form = body.form

    # the timetable for the next three weeks and around the chosen date, and when the chosen expert is busy (times only)
    start = from_bd(form.date, form.time) or from_bd(form.date, "12:00")
    near = (LiveClass.starts_at >= now - timedelta(hours=4)) & (LiveClass.starts_at < now + timedelta(days=21))
    if start:
        near = near | ((LiveClass.starts_at >= start - timedelta(days=3)) & (LiveClass.starts_at < start + timedelta(days=4)))
    upcoming = list((await db.scalars(select(LiveClass).where(LiveClass.status.in_(ACTIVE), near).order_by(LiveClass.starts_at).limit(120))).all())
    others = [c for c in upcoming if c.id != body.exclude_id]
    has_expert = bool(form.instructor_id or form.expert.strip())
    busy = [c for c in others if has_expert and same_expert(c, form.instructor_id, form.expert)]
    start = from_bd(form.date, form.time)
    now_clashes = clashes_in(others, start, form.minutes or 60, form.instructor_id, form.expert) if start else []

    context = {
        "form": form.model_dump(include={"title", "description", "course_slug", "date", "time", "minutes"}),
        "expert_picked": has_expert,
    }
    timetable = "\n".join(_fmt(c) for c in others) or "(nothing scheduled)"
    busy_txt = "\n".join(f"{c.starts_at.astimezone(BD):%a %Y-%m-%d %H:%M}–{end_of(c).astimezone(BD):%H:%M}" for c in busy) or "(none)"
    clash_txt = "\n".join(f"{x.kind}: {_fmt(x.cls)}" for x in now_clashes) or "(none)"
    prompt = (
        f"Current form (JSON):\n{json.dumps(context, ensure_ascii=False)}\n\n"
        f"Other classes (next 3 weeks, and around the chosen date):\n{timetable}\n\n"
        f"The picked expert is busy at:\n{busy_txt}\n\n"
        f"Clashes now (expert = the expert is double-booked, overlap = another class at the same time):\n{clash_txt}\n\n"
        f"Admin: {body.messages[-1].text}"
    )
    msgs = body.messages[-20:]
    while msgs and msgs[0].role != "user":
        msgs = msgs[1:]
    history = [{"role": "model" if m.role == "assistant" else "user", "parts": [{"text": m.text}]} for m in msgs[:-1]]

    data = await gemini_json(cfg, _system(now, courses, body.lang), prompt, SCHEMA, max_tokens=1500, temperature=temperature, timeout=45, history=history)
    updates = clean_updates(data.get("form") or {}, form, slugs, now)
    merged = form.model_copy(update=updates)

    start = from_bd(merged.date, merged.time)
    clashes = await find_clashes(db, start, merged.minutes, merged.instructor_id, merged.expert, body.exclude_id) if start else []
    blocked = any(c.kind == "expert" for c in clashes)
    slots = []
    if start and (blocked or any(c.kind == "overlap" for c in clashes) or start <= now):
        slots = [SlotOut(date=d.astimezone(BD).date().isoformat(), time=d.astimezone(BD).strftime("%H:%M"), label=label(d)) for d in await free_slots(db, start, merged.minutes, merged.instructor_id, merged.expert, body.exclude_id, now=now)]
    ready = len(merged.title.strip()) >= 5 and start is not None and start > now and 15 <= merged.minutes <= 240 and has_expert and not blocked

    suggestions = [s.strip()[:80] for s in (data.get("suggestions") or []) if isinstance(s, str) and s.strip()][:4]
    reply = str(data.get("reply") or "").strip() or ("Done." if updates else "When should the class be?")
    action = "schedule" if data.get("action") == "schedule" and ready else "none"
    reply_lang = data.get("reply_lang") if data.get("reply_lang") in ("en", "bn", "banglish") else body.lang
    return LiveChatOut(
        reply=reply, updates=updates, suggestions=suggestions, ready=ready, action=action, reply_lang=reply_lang, clashes=[clash_out(c) for c in clashes], slots=slots, model=cfg.model
    )
