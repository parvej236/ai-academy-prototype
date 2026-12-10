"""Write a whole draft course with Google Gemini.

The admin fills in a short brief (topic, department, level, how many
modules and lessons). Gemini answers with JSON in a fixed schema: title,
summary, audience, outcomes, and every module with its lessons, each with
a body (lesson notes, a video script outline or a short quiz). The result
is checked, trimmed to the requested size and saved as a *draft* course
marked `ai_generated`, so a subject expert reviews it before it goes live.

Only the brief is sent to Gemini: no learner or staff personal data.
Runs as a background task; progress is kept in `course_generations`."""

import json
import logging
import random
import time
import uuid
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import httpx
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db import SessionLocal
from app.services.ai_settings import AiConfig, get_ai_config, post_gemini
from app.models import AiRun, Course, CourseGeneration, CourseModule, Department
from app.services.agents import get_agent_settings
from app.schemas import LessonIn, ModuleIn, Quiz
from app.services.ai_assist import QUESTION_SCHEMA, to_questions
from app.services.courses import course_code, load_course, save_curriculum, set_instructors, unique_slug

log = logging.getLogger("ai_academy.course_ai")

KINDS = {"video", "reading", "quiz"}


# ---------- what Gemini must return ----------
_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "title": {"type": "STRING"},
        "summary": {"type": "STRING"},
        "audience": {"type": "ARRAY", "items": {"type": "STRING"}},
        "outcomes": {"type": "ARRAY", "items": {"type": "STRING"}},
        "modules": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "title": {"type": "STRING"},
                    "lessons": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "title": {"type": "STRING"},
                                "kind": {"type": "STRING", "enum": sorted(KINDS)},
                                "minutes": {"type": "INTEGER"},
                                "body": {"type": "STRING"},
                                "questions": QUESTION_SCHEMA["properties"]["questions"],
                            },
                            "required": ["title", "kind", "minutes", "body"],
                        },
                    },
                },
                "required": ["title", "lessons"],
            },
        },
    },
    "required": ["title", "summary", "audience", "outcomes", "modules"],
}


class _GenLesson(BaseModel):
    title: str = Field(min_length=1)
    kind: str = "reading"
    minutes: int = 10
    body: str = ""
    questions: list[dict] = []


class _GenModule(BaseModel):
    title: str = Field(min_length=1)
    lessons: list[_GenLesson] = Field(min_length=1)


class _GenCourse(BaseModel):
    title: str = Field(min_length=3)
    summary: str = ""
    audience: list[str] = []
    outcomes: list[str] = []
    modules: list[_GenModule] = Field(min_length=1)


_SYSTEM = """You are the course writer for AI Academy, a professional training academy in Bangladesh \
for importers, exporters, C&F agents, freight forwarders and tax practitioners. It teaches customs, \
VAT, income tax and tax judgement (appeals and tribunal practice).

Write a complete, practical course from the brief. Rules:
- Ground the content in Bangladesh law and practice: the Customs Act 2023, the VAT and Supplementary \
Duty Act 2012, the Income Tax Act 2023, NBR rules and SROs, ASYCUDA World procedures, and the WCO \
Harmonized System and WTO Valuation Agreement where relevant.
- Never invent section numbers, rates, SRO numbers or deadlines. When a figure must be checked \
against the current law, write it as [Verify: what to check] so the reviewing expert can confirm it.
- Every lesson body is in Markdown, 150 to 300 words:
  - video: a short script outline with the key teaching points and one worked example;
  - reading: clear notes with headings and a worked example from Bangladeshi practice;
  - quiz: a two-sentence introduction in `body`, and in `questions` 4 single-choice questions (4 options, \
`correct` holds the 0-based index of the right one, with a one-line explanation) plus 1 written question \
(type "text") with a model answer;
- Mix lesson kinds sensibly: start modules with video or reading, and end most modules with a quiz. \
Where a practical case helps, put a realistic scenario (a consignment, an assessment or a notice) and \
the tasks the learner does inside a reading lesson.
- Minutes are realistic study time for that lesson (5 to 45).
- Audience: 3 to 5 short phrases. Outcomes: 4 to 6 measurable statements starting with a verb.
- Write in plain, professional English. If the language is Bangla, write titles and bodies in \
standard Bangla (Unicode), keeping legal terms such as HS code or Bill of Entry in English. If \
Bilingual, write in English and add the Bangla term in brackets for key terms."""


def _prompt(req: dict, dept_name: str) -> str:
    lines = [
        f"Course topic: {req['topic']}",
        f"Department: {dept_name}",
        f"Category: {req['category']}",
        f"Level: {req['level']}",
        f"Language: {req['language']}",
        f"Exactly {req['modules']} modules, each with exactly {req['lessons_per_module']} lessons.",
    ]
    if req.get("audience"):
        lines.append(f"Who it is for: {req['audience']}")
    if req.get("notes"):
        lines.append(f"Notes from the academy: {req['notes']}")
    return "\n".join(lines)


async def _ask_gemini(req: dict, dept_name: str, cfg: AiConfig, temperature: float = 0.5) -> tuple[_GenCourse, str]:
    payload = {
        "systemInstruction": {"parts": [{"text": _SYSTEM}]},
        "contents": [{"role": "user", "parts": [{"text": _prompt(req, dept_name)}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": _SCHEMA,
            "temperature": temperature,
            "maxOutputTokens": 60000,
        },
    }
    try:
        async with httpx.AsyncClient(timeout=settings.GEMINI_TIMEOUT_SECONDS) as client:
            r, model = await post_gemini(client, cfg, payload)
    except httpx.TimeoutException as e:
        raise RuntimeError("Gemini took too long to write the course. Try again, or ask for fewer modules or lessons.") from e
    except httpx.HTTPError as e:
        raise RuntimeError("Couldn't reach Google. Check the server's internet connection.") from e
    # don't echo the response body: it can include request details
    if r.status_code in (500, 503):
        raise RuntimeError("Gemini is busy right now (Google's side). Your brief is kept: try Write with AI again in a minute.")
    if r.status_code == 429:
        raise RuntimeError("Gemini is limiting requests right now. Wait a minute and try again.")
    if r.status_code != 200:
        raise RuntimeError(f"Gemini answered HTTP {r.status_code}. Check the key and model in Admin → AI agents.")
    data = r.json()
    cand = (data.get("candidates") or [{}])[0]
    text = "".join(p.get("text", "") for p in cand.get("content", {}).get("parts", []))
    if not text:
        reason = cand.get("finishReason") or data.get("promptFeedback", {}).get("blockReason") or "no text"
        raise RuntimeError(f"Gemini returned no course ({reason}).")
    try:
        return _GenCourse.model_validate(json.loads(text)), model
    except (json.JSONDecodeError, ValidationError) as e:
        finish = cand.get("finishReason", "")
        hint = " The answer was cut off; try fewer modules or lessons." if finish == "MAX_TOKENS" else ""
        raise RuntimeError(f"Gemini's answer wasn't a usable course.{hint}") from e


def _shape(gen: _GenCourse, req: dict) -> list[ModuleIn]:
    """Trim to the requested size and clamp every field to what the API allows."""
    out: list[ModuleIn] = []
    for m in gen.modules[: req["modules"]]:
        lessons = [
            LessonIn(
                title=l.title.strip()[:200] or "Lesson",
                kind=l.kind if l.kind in KINDS else "reading",  # type: ignore[arg-type]
                minutes=max(5, min(45, l.minutes)),
                preview=False,
                body=l.body.strip()[:20000],
                quiz=Quiz(questions=to_questions(l.questions, limit=20)) if l.kind == "quiz" else None,
            )
            for l in m.lessons[: req["lessons_per_module"]]
        ]
        out.append(ModuleIn(title=m.title.strip()[:200] or f"Module {len(out) + 1}", lessons=lessons))
    # the first lesson is a free preview
    if out and out[0].lessons:
        out[0].lessons[0].preview = True
    return out


async def _build(db: AsyncSession, job: CourseGeneration, gen: _GenCourse, dept: Department) -> Course:
    req = job.request
    title = gen.title.strip()[:200]
    c = Course(
        slug=await unique_slug(db, title),
        code=course_code(title),
        title=title,
        summary=gen.summary.strip()[:2000],
        department_id=dept.id,
        category=req["category"],
        type=req["type"],
        language=req["language"],
        level=req["level"],
        instructor="Unassigned",
        audience=[a.strip()[:200] for a in gen.audience if a.strip()][:8],
        outcomes=[o.strip()[:300] for o in gen.outcomes if o.strip()][:8],
        hue=(dept.hue + random.randint(-25, 25)) % 360,
        status="draft",
        ai_generated=True,
    )
    db.add(c)
    await db.flush()
    c = await load_course(db, c.slug)
    await save_curriculum(db, c, _shape(gen, req))
    ids = [uuid.UUID(i) for i in req.get("instructor_ids", [])]
    if ids:
        try:
            await set_instructors(db, c, ids)
        except Exception:  # an instructor was removed meanwhile: keep the course, leave it unassigned
            log.warning("course_ai: instructors skipped for %s", c.slug)
    return c


async def run_generation(job_id: uuid.UUID) -> None:
    """Background task: ask Gemini, save the draft, record the outcome."""
    async with SessionLocal() as db:
        job = await db.get(CourseGeneration, job_id)
        if not job or job.status != "queued":
            return
        cfg = await get_ai_config(db)
        agent = (await get_agent_settings(db))["agents"]["course_writer"]
        cfg = replace(cfg, model=agent["model"] or cfg.model)
        job.status = "running"
        job.model = cfg.model
        await db.commit()
        started = time.monotonic()
        try:
            if not agent["enabled"]:
                raise RuntimeError("The Course writer is switched off in Admin → AI agents.")
            if not cfg.ready:
                raise RuntimeError("No Gemini API key is set. Add one in Admin → AI agents → Connection.")
            dept = await db.get(Department, job.request["department_id"])
            if not dept:
                raise RuntimeError("The department no longer exists.")
            gen, model = await _ask_gemini(job.request, dept.name, cfg, float(agent["temperature"]))
            course = await _build(db, job, gen, dept)
            job.course_id = course.id
            job.model = model
            job.status = "done"
        except Exception as e:  # noqa: BLE001 - every failure is reported on the job
            await db.rollback()
            job = await db.get(CourseGeneration, job_id)
            assert job is not None
            job.status = "failed"
            job.error = str(e) if isinstance(e, RuntimeError) else "Something went wrong while writing the course."
            if not isinstance(e, RuntimeError):
                log.exception("course_ai: job %s failed", job_id)
        job.finished_at = datetime.now(UTC)
        db.add(
            AiRun(
                agent="course_writer",
                user_id=job.created_by,
                model=job.model or cfg.model,
                ok=job.status == "done",
                ms=int((time.monotonic() - started) * 1000),
                task=f"Draft course: {job.request.get('topic', '')}"[:200],
                error=(job.error or "")[:300] or None,
            )
        )
        await db.commit()


def is_stale(job: CourseGeneration) -> bool:
    """A job still 'running' long after the timeout was lost (e.g. a restart)."""
    limit = timedelta(seconds=settings.GEMINI_TIMEOUT_SECONDS + 120)
    return job.status in ("queued", "running") and datetime.now(UTC) - job.created_at > limit
