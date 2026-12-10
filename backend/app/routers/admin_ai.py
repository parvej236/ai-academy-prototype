"""The Gemini connection, managed by admins from the admin panel.

The API key is write-only: it can be saved, replaced, removed and tested,
but it is never sent back; responses show only its last four characters."""

from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.core.errors import ApiError, forbidden
from app.deps import DB, CourseStaff, Perm
from app.core.security import now
from app.models import AiRun, Department, User
from app.schemas import Page, AiConnectionIn, AiConnectionOut, AiTestIn, AiTestOut, AssistIn, AssistOut
from app.services import ai_assist
from app.services.ai_settings import MODELS, AiError, get_ai_config, get_row, hint, remove_key, save_ai, test_gemini
from app.services.courses import is_instructor, load_course
from app.services.agents import AGENTS, RETIRED, agent_config, get_agent_settings, run_logged, save_agent, save_limit
from app.services.auth import audit

AdminUser = Perm("ai")
router = APIRouter(prefix="/admin/ai", tags=["ai connection"])


async def _out(db: DB) -> AiConnectionOut:
    cfg = await get_ai_config(db)
    row = await get_row(db)
    by = await db.get(User, row.updated_by) if row and row.updated_by else None
    return AiConnectionOut(
        configured=cfg.ready,
        source=cfg.source,
        key_hint=hint(cfg.api_key) if cfg.ready else "",
        model=cfg.model,
        models=[*MODELS, *([] if cfg.model in MODELS else [cfg.model])],
        unreadable=cfg.unreadable,
        updated_at=row.updated_at if row else None,
        updated_by=by.name if by else None,
    )


@router.get("/connection", response_model=AiConnectionOut)
async def get_connection(db: DB, _: AdminUser) -> AiConnectionOut:
    return await _out(db)


@router.put("/connection", response_model=AiConnectionOut)
async def save_connection(body: AiConnectionIn, request: Request, db: DB, admin: AdminUser) -> AiConnectionOut:
    if not body.api_key and not (await get_ai_config(db)).ready:
        raise ApiError(422, "key_required", "Paste a Gemini API key.", fields={"api_key": "Paste a Gemini API key."})
    await save_ai(db, admin, body.api_key, body.model)
    detail = {"model": body.model, **({"key": hint(body.api_key)} if body.api_key else {})}
    await audit(db, "admin.ai_key_saved" if body.api_key else "admin.ai_settings_saved", admin, "setting", "ai", detail, request)
    await db.commit()
    return await _out(db)


@router.delete("/connection/key", response_model=AiConnectionOut)
async def delete_key(request: Request, db: DB, admin: AdminUser) -> AiConnectionOut:
    await remove_key(db, admin)
    await audit(db, "admin.ai_key_removed", admin, "setting", "ai", {}, request)
    await db.commit()
    return await _out(db)


@router.post("/connection/test", response_model=AiTestOut)
async def test_connection(body: AiTestIn, request: Request, db: DB, admin: AdminUser) -> AiTestOut:
    cfg = await get_ai_config(db)
    key = body.api_key or cfg.api_key
    model = body.model or cfg.model
    if not key:
        raise ApiError(422, "key_required", "Paste a Gemini API key to test.", fields={"api_key": "Paste a Gemini API key."})
    r = await test_gemini(key, model)
    await audit(db, "admin.ai_tested", admin, "setting", "ai", {"model": model, "ok": r.ok, "new_key": bool(body.api_key)}, request)
    await db.commit()
    return AiTestOut(ok=r.ok, message=r.message, ms=r.ms, model=model)


@router.post("/assist", response_model=AssistOut)
async def assist(body: AssistIn, request: Request, db: DB, user: CourseStaff) -> AssistOut:
    """AI help while editing a lesson. Admins, and instructors of the course."""
    course = await load_course(db, body.course_slug)
    if not user.can("courses") and not is_instructor(course, user):
        raise forbidden("You don't teach this course.")
    ag = await agent_config(db, "lesson_assistant", user)
    try:
        async with run_logged(db, "lesson_assistant", ag.ai.model, user.id, f"{body.action}: {course.title}"):
            text, questions = await ai_assist.assist(ag.ai, body, course, await db.get(Department, course.department_id), ag.temperature)
    except AiError as e:
        raise ApiError(502, "ai_failed", str(e)) from e
    cfg = ag.ai
    await audit(db, "course.ai_assist", user, "course", course.slug, {"action": body.action, "kind": body.kind, "questions": len(questions)}, request)
    await db.commit()
    return AssistOut(text=text, questions=questions, model=cfg.model)


# ---------- agents, limits and usage ----------
class AgentOut(BaseModel):
    id: str
    name: str
    about: str
    where: str
    enabled: bool
    model: str  # "" = the connection's default model
    temperature: float
    counts_toward_limit: bool
    calls_30d: int
    failed_30d: int
    median_ms: int | None
    last_run_at: datetime | None


class AgentsOut(BaseModel):
    agents: list[AgentOut]
    daily_limit: int
    default_model: str
    models: list[str]


class AgentIn(BaseModel):
    enabled: bool
    model: str = Field(default="", max_length=60, pattern=r"^$|^[a-z0-9][a-z0-9.\-]*$")
    temperature: float = Field(ge=0, le=1)


class LimitIn(BaseModel):
    daily_limit: int = Field(ge=0, le=10000)


class RunOut(BaseModel):
    id: int
    agent: str
    agent_name: str
    user_name: str | None
    model: str
    ok: bool
    ms: int
    task: str
    error: str | None
    created_at: datetime


class UsageDay(BaseModel):
    day: date
    calls: int
    failed: int


class UsageOut(BaseModel):
    calls_month: int
    failed_month: int
    median_ms: int | None
    people_month: int
    by_day: list[UsageDay]


async def _agent_stats(db: DB) -> dict[str, tuple[int, int, int | None, datetime | None]]:
    since = now() - timedelta(days=30)
    rows = (
        await db.execute(
            select(
                AiRun.agent,
                func.count(),
                func.count().filter(AiRun.ok.is_(False)),
                func.percentile_cont(0.5).within_group(AiRun.ms),
                func.max(AiRun.created_at),
            )
            .where(AiRun.created_at >= since)
            .group_by(AiRun.agent)
        )
    ).all()
    return {a: (c, f, int(m) if m is not None else None, last) for a, c, f, m, last in rows}


async def _agents_out(db: DB) -> AgentsOut:
    s = await get_agent_settings(db)
    cfg = await get_ai_config(db)
    stats = await _agent_stats(db)
    agents = []
    for k, (name, about, where, _t, limited) in AGENTS.items():
        a = s["agents"][k]
        c, f, m, last = stats.get(k, (0, 0, None, None))
        agents.append(AgentOut(id=k, name=name, about=about, where=where, enabled=a["enabled"], model=a["model"], temperature=a["temperature"], counts_toward_limit=limited, calls_30d=c, failed_30d=f, median_ms=m, last_run_at=last))
    return AgentsOut(agents=agents, daily_limit=s["daily_limit"], default_model=cfg.model, models=[*MODELS, *([] if cfg.model in MODELS else [cfg.model])])


@router.get("/agents", response_model=AgentsOut)
async def list_agents(db: DB, _: AdminUser) -> AgentsOut:
    return await _agents_out(db)


@router.put("/agents/{agent_id}", response_model=AgentsOut)
async def update_agent(agent_id: str, body: AgentIn, request: Request, db: DB, admin: AdminUser) -> AgentsOut:
    if agent_id not in AGENTS:
        raise ApiError(404, "not_found", "No such agent.")
    await save_agent(db, agent_id, body.enabled, body.model, body.temperature, admin)
    await audit(db, "admin.ai_agent_saved", admin, "setting", agent_id, body.model_dump(), request)
    await db.commit()
    return await _agents_out(db)


@router.put("/limits", response_model=AgentsOut)
async def update_limits(body: LimitIn, request: Request, db: DB, admin: AdminUser) -> AgentsOut:
    await save_limit(db, body.daily_limit, admin)
    await audit(db, "admin.ai_limit_saved", admin, "setting", "ai_agents", body.model_dump(), request)
    await db.commit()
    return await _agents_out(db)


@router.get("/runs", response_model=Page[RunOut])
async def list_runs(
    db: DB,
    _: AdminUser,
    agent: str = "",
    status: Literal["", "ok", "failed"] = "",
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
) -> Page[RunOut]:
    stmt = select(AiRun, User.name).outerjoin(User, User.id == AiRun.user_id)
    if agent:
        stmt = stmt.where(AiRun.agent == agent)
    if status:
        stmt = stmt.where(AiRun.ok.is_(status == "ok"))
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = (await db.execute(stmt.order_by(AiRun.created_at.desc()).offset((page - 1) * size).limit(size))).all()
    items = [
        RunOut(id=r.id, agent=r.agent, agent_name=AGENTS[r.agent][0] if r.agent in AGENTS else RETIRED.get(r.agent, r.agent), user_name=name, model=r.model, ok=r.ok, ms=r.ms, task=r.task, error=r.error, created_at=r.created_at)
        for r, name in rows
    ]
    return Page(items=items, total=total, page=page, size=size)


@router.get("/usage", response_model=UsageOut)
async def usage(db: DB, _: AdminUser) -> UsageOut:
    start = now().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    c, f, m, p = (
        await db.execute(
            select(func.count(), func.count().filter(AiRun.ok.is_(False)), func.percentile_cont(0.5).within_group(AiRun.ms), func.count(func.distinct(AiRun.user_id))).where(AiRun.created_at >= start)
        )
    ).one()
    since = (now() - timedelta(days=13)).date()
    day = func.date(func.timezone("Asia/Dhaka", AiRun.created_at))
    rows = dict(
        ((d, (n, fl)) for d, n, fl in (await db.execute(select(day, func.count(), func.count().filter(AiRun.ok.is_(False))).where(day >= since).group_by(day))).all())
    )
    by_day = [UsageDay(day=since + timedelta(days=i), calls=rows.get(since + timedelta(days=i), (0, 0))[0], failed=rows.get(since + timedelta(days=i), (0, 0))[1]) for i in range(14)]
    return UsageOut(calls_month=c, failed_month=f, median_ms=int(m) if m is not None else None, people_month=p, by_day=by_day)
