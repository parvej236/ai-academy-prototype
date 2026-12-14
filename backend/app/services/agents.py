"""The AI agents that really run in the academy, their settings and the run
log behind Admin → AI agents.

Every agent uses the Gemini connection (key and default model) from the
Connection tab. Per agent an admin can switch it off, pick another model,
and set how creative it is. A daily limit per person stops one account from
using up the key. Each call is logged in `ai_runs` without prompt or answer.
"""

import time
import uuid
from contextlib import asynccontextmanager
from collections.abc import AsyncIterator
from dataclasses import dataclass, replace
from datetime import timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.core.security import now
from app.models import AiRun, User
from app.services.ai_settings import AiConfig, AiError, get_ai_config
from app.services.platform import get_group, put_group

KEY = "ai_agents"

# id: (name, what it does, where it's used, default temperature, counts toward the daily limit)
AGENTS: dict[str, tuple[str, str, str, float, bool]] = {
    "course_writer": (
        "Course writer",
        "Plans a new course with the admin in the chat beside the form, drafts every module, lesson and quiz for an expert to review, and helps edit a course from the chat beside the course editor.",
        "Admin → Courses → New course and the course editor (AI chat, Write with AI)",
        0.5,
        False,
    ),
    "question_writer": (
        "Question writer",
        "Drafts MCQ and written questions for the question bank from a department's published lessons. Its questions stay drafts until an examiner approves them.",
        "Admin → Question bank → Generate with AI",
        0.6,
        False,
    ),
    "live_scheduler": (
        "Live class scheduler",
        "Schedules live classes with the admin in a chat: works out the date and time (English, Bangla or Banglish), checks the timetable and the expert's other classes for clashes, and suggests free slots.",
        "Admin → Live classes → Schedule class (chat)",
        0.3,
        False,
    ),
    "lesson_assistant": (
        "Lesson assistant",
        "Writes, rewrites, shortens or translates lesson text and builds quiz questions inside the lesson editor.",
        "Lesson editor → AI help",
        0.4,
        True,
    ),
    "lesson_tutor": (
        "Lesson tutor",
        "Answers learners' questions about the lesson they're studying, from that lesson's notes, in English, Bangla or Banglish.",
        "Student → Learning page → Ask AI",
        0.3,
        True,
    ),
}
# only these agents' calls count toward (and are stopped by) the daily limit
LIMITED = [k for k, v in AGENTS.items() if v[4]]
DEFAULT_LIMIT = 50  # AI requests per person per day (lesson assistant and lesson tutor)
# agents that were removed, so their old runs still read well
RETIRED = {"site_assistant": "Website assistant (removed)"}


def _defaults() -> dict[str, Any]:
    return {"daily_limit": DEFAULT_LIMIT, "agents": {k: {"enabled": True, "model": "", "temperature": v[3]} for k, v in AGENTS.items()}}


async def get_agent_settings(db: AsyncSession) -> dict[str, Any]:
    saved = await get_group(db, KEY, {})
    out = _defaults()
    if isinstance(saved.get("daily_limit"), int):
        out["daily_limit"] = saved["daily_limit"]
    for k, v in (saved.get("agents") or {}).items():
        if k in out["agents"] and isinstance(v, dict):
            out["agents"][k].update({x: v[x] for x in ("enabled", "model", "temperature") if x in v})
    return out


async def save_agent(db: AsyncSession, agent: str, enabled: bool, model: str, temperature: float, admin: User) -> None:
    s = await get_agent_settings(db)
    s["agents"][agent] = {"enabled": enabled, "model": model, "temperature": round(temperature, 2)}
    await put_group(db, KEY, s, admin)


async def save_limit(db: AsyncSession, daily_limit: int, admin: User) -> None:
    s = await get_agent_settings(db)
    s["daily_limit"] = daily_limit
    await put_group(db, KEY, s, admin)


@dataclass
class AgentConfig:
    ai: AiConfig  # key and the model this agent uses
    temperature: float


async def agent_config(db: AsyncSession, agent: str, user: User | None = None) -> AgentConfig:
    """Everything needed to call the model as `agent`, or a clear 503/429."""
    s = await get_agent_settings(db)
    a = s["agents"][agent]
    name = AGENTS[agent][0]
    if not a["enabled"]:
        raise ApiError(503, "agent_off", f"The {name} is switched off. An admin can turn it on in AI agents.")
    cfg = await get_ai_config(db)
    if not cfg.ready:
        raise ApiError(503, "ai_unavailable", "AI isn't set up yet. An admin can add a Gemini API key in AI agents → Connection.")
    if user and AGENTS[agent][4] and s["daily_limit"] > 0 and not user.is_super_admin:
        used = await db.scalar(select(func.count()).select_from(AiRun).where(AiRun.user_id == user.id, AiRun.agent.in_(LIMITED), AiRun.created_at >= now() - timedelta(days=1)))
        if (used or 0) >= s["daily_limit"]:
            raise ApiError(429, "ai_limit", f"You've used today's {s['daily_limit']} AI requests. Try again tomorrow.")
    return AgentConfig(replace(cfg, model=a["model"] or cfg.model), float(a["temperature"]))


@asynccontextmanager
async def run_logged(db: AsyncSession, agent: str, model: str, user_id: uuid.UUID | None, task: str) -> AsyncIterator[None]:
    """Log one model call, whether it works or raises AiError."""
    start = time.monotonic()
    try:
        yield
    except AiError as e:
        db.add(AiRun(agent=agent, user_id=user_id, model=model, ok=False, ms=int((time.monotonic() - start) * 1000), task=task[:200], error=str(e)[:300]))
        await db.commit()
        raise
    db.add(AiRun(agent=agent, user_id=user_id, model=model, ok=True, ms=int((time.monotonic() - start) * 1000), task=task[:200]))
