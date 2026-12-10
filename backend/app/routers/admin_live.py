"""Admin → Live classes: the timetable of expert-led live classes.

List them (for the calendar and the list), schedule, edit, go live, end and
delete. Every save is checked for clashes: the same expert teaching two
classes at once is refused; another class at the same time is allowed but
reported. A chat with the Live class scheduler agent can fill in the form.
Learners who registered hear about a new time or a cancellation."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, or_, select

from app.core.errors import ApiError, not_found
from app.deps import DB, Perm
from app.models import Course, LiveClass, LiveRegistration, User, UserStatus
from app.schemas import InstructorOption, Message, Page
from app.services.agents import agent_config, run_logged
from app.services.ai_settings import AiError
from app.services.auth import audit
from app.services.courses import TEACH
from app.services.live import ACTIVE, BD, end_of, find_clashes, free_slots, label, new_id
from app.services.live_chat import ClashOut, LiveChatIn, LiveChatOut, SlotOut, chat as live_chat, clash_out
from app.services.notify import notify
from app.services.roles import role_labels, staff_filter

AdminUser = Perm("live")
router = APIRouter(prefix="/admin/live", tags=["live classes"])

Status = Literal["scheduled", "live", "recorded"]


# ---------- schemas ----------
class LiveIn(BaseModel):
    title: str = Field(min_length=5, max_length=200)
    description: str = Field(default="", max_length=2000)
    course_slug: str | None = Field(default=None, max_length=80)
    starts_at: datetime
    minutes: int = Field(ge=15, le=240)
    instructor_id: uuid.UUID | None = None
    expert: str = Field(default="", max_length=120)  # a guest's name when no account is picked
    expert_title: str = Field(default="", max_length=200)
    meeting_url: str = Field(default="", max_length=500)
    record: bool = True

    @field_validator("title", "expert", "expert_title", "meeting_url", "description")
    @classmethod
    def strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("starts_at")
    @classmethod
    def aware(cls, v: datetime) -> datetime:
        return v.replace(tzinfo=BD) if v.tzinfo is None else v  # a bare time is Bangladesh time

    @field_validator("meeting_url")
    @classmethod
    def url(cls, v: str) -> str:
        if v and not v.startswith(("https://", "http://")):
            raise ValueError("Paste the full link, starting with https://")
        return v


class LiveAdminOut(BaseModel):
    id: str
    title: str
    description: str
    course_slug: str | None
    course_title: str | None = None
    starts_at: datetime
    ends_at: datetime
    minutes: int
    instructor_id: uuid.UUID | None
    expert: str
    expert_title: str
    meeting_url: str
    record: bool
    status: str
    registered: int
    clash: bool = False  # this class's expert is double-booked


class LiveStats(BaseModel):
    live: int
    upcoming: int
    this_week: int
    recorded: int
    registrations: int
    clashes: int  # upcoming classes whose expert is double-booked


class CheckIn(BaseModel):
    starts_at: datetime
    minutes: int = Field(ge=15, le=240)
    instructor_id: uuid.UUID | None = None
    expert: str = Field(default="", max_length=120)
    exclude_id: str | None = Field(default=None, max_length=60)

    @field_validator("starts_at")
    @classmethod
    def aware(cls, v: datetime) -> datetime:
        return v.replace(tzinfo=BD) if v.tzinfo is None else v


class CheckOut(BaseModel):
    clashes: list[ClashOut]
    slots: list[SlotOut]
    past: bool


# ---------- helpers ----------
def _out(c: LiveClass, titles: dict[str, str], clash_ids: set[str] | None = None) -> LiveAdminOut:
    return LiveAdminOut(
        id=c.id,
        title=c.title,
        description=c.description,
        course_slug=c.course_slug,
        course_title=titles.get(c.course_slug or ""),
        starts_at=c.starts_at,
        ends_at=end_of(c),
        minutes=c.minutes,
        instructor_id=c.instructor_id,
        expert=c.expert,
        expert_title=c.expert_title,
        meeting_url=c.meeting_url,
        record=c.record,
        status=c.status,
        registered=c.registered,
        clash=c.id in (clash_ids or set()),
    )


async def _titles(db: DB, rows: list[LiveClass]) -> dict[str, str]:
    slugs = {c.course_slug for c in rows if c.course_slug}
    if not slugs:
        return {}
    return dict((await db.execute(select(Course.slug, Course.title).where(Course.slug.in_(slugs)))).all())


def _double_booked(rows: list[LiveClass]) -> set[str]:
    """Ids of active classes whose expert teaches another overlapping class."""
    active = sorted((c for c in rows if c.status in ACTIVE), key=lambda c: c.starts_at)
    out: set[str] = set()
    for i, a in enumerate(active):
        for b in active[i + 1 :]:
            if b.starts_at >= end_of(a):
                break
            same = (a.instructor_id and a.instructor_id == b.instructor_id) or (not (a.instructor_id and b.instructor_id) and a.expert.strip() and a.expert.lower().split() == b.expert.lower().split())
            if same:
                out |= {a.id, b.id}
    return out


async def _load(db: DB, live_id: str) -> LiveClass:
    c = await db.get(LiveClass, live_id)
    if not c:
        raise not_found("Live class not found.")
    return c


async def _expert(db: DB, body: LiveIn) -> tuple[str, uuid.UUID | None]:
    """The display name, and the staff account when one was picked."""
    if body.instructor_id:
        u = await db.scalar(select(User).where(User.id == body.instructor_id, staff_filter(*TEACH, "live"), User.status == UserStatus.active))
        if not u:
            raise ApiError(422, "validation_error", "Pick the expert from the list.", fields={"instructor_id": "Pick an active staff account, or type a guest's name."})
        return u.name, u.id
    if len(body.expert) < 3:
        raise ApiError(422, "validation_error", "Pick an expert, or type a guest expert's name.", fields={"expert": "Pick an expert, or type a guest's name."})
    return body.expert, None


async def _course(db: DB, slug: str | None) -> str | None:
    if not slug:
        return None
    if not await db.scalar(select(Course.id).where(Course.slug == slug)):
        raise ApiError(422, "validation_error", "That course doesn't exist.", fields={"course_slug": "Pick a course from the list."})
    return slug


async def _refuse_clash(db: DB, start: datetime, minutes: int, instructor_id: uuid.UUID | None, expert: str, exclude: str | None) -> None:
    clashes = [c for c in await find_clashes(db, start, minutes, instructor_id, expert, exclude) if c.kind == "expert"]
    if clashes:
        other = clashes[0].cls
        slots = await free_slots(db, start, minutes, instructor_id, expert, exclude)
        hint = f" Free nearby: {', '.join(label(s) for s in slots)}." if slots else ""
        raise ApiError(
            409,
            "time_conflict",
            f"{expert} already teaches “{other.title}” on {label(other.starts_at)} ({other.minutes} min). Pick another time.{hint}",
            fields={"starts_at": "The expert is busy at this time."},
        )


async def _tell_registered(db: DB, c: LiveClass, title: str, body: str) -> None:
    users = (await db.scalars(select(User).join(LiveRegistration, LiveRegistration.user_id == User.id).where(LiveRegistration.live_id == c.id))).all()
    for u in users:
        await notify(db, u, "live_changed", title, body, "/app/live")


# ---------- endpoints (fixed paths before /{live_id}) ----------
@router.get("", response_model=Page[LiveAdminOut])
async def list_live(
    db: DB,
    _: AdminUser,
    start: datetime | None = Query(default=None, alias="from"),
    end: datetime | None = Query(default=None, alias="to"),
    q: str | None = Query(default=None, max_length=100),
    status: Status | None = None,
    when: Literal["upcoming", "past"] | None = None,
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=500),
) -> Page[LiveAdminOut]:
    stmt = select(LiveClass)
    now = datetime.now(UTC)
    if start:
        stmt = stmt.where(LiveClass.starts_at >= start - timedelta(hours=4))
    if end:
        stmt = stmt.where(LiveClass.starts_at < end)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(LiveClass.title).like(like), func.lower(LiveClass.expert).like(like)))
    if status:
        stmt = stmt.where(LiveClass.status == status)
    if when == "upcoming":
        stmt = stmt.where(or_(LiveClass.status == "live", (LiveClass.status == "scheduled") & (LiveClass.starts_at >= now - timedelta(hours=4))))
    elif when == "past":
        stmt = stmt.where(or_(LiveClass.status == "recorded", (LiveClass.status == "scheduled") & (LiveClass.starts_at < now - timedelta(hours=4))))
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    order = LiveClass.starts_at.desc() if when == "past" else LiveClass.starts_at
    rows = list((await db.scalars(stmt.order_by(order).offset((page - 1) * size).limit(size))).all())
    if start:  # drop classes that ended before the window (fetched for a 4-hour margin)
        rows = [c for c in rows if end_of(c) > start]
    # clash flags need the neighbours, not just this page
    if rows:
        lo, hi = min(c.starts_at for c in rows), max(end_of(c) for c in rows)
        near = list((await db.scalars(select(LiveClass).where(LiveClass.status.in_(ACTIVE), LiveClass.starts_at < hi, LiveClass.starts_at > lo - timedelta(hours=4)))).all())
    else:
        near = []
    titles, clash_ids = await _titles(db, rows), _double_booked(near)
    return Page(items=[_out(c, titles, clash_ids) for c in rows], total=total, page=page, size=size)


@router.get("/stats", response_model=LiveStats)
async def live_stats(db: DB, _: AdminUser) -> LiveStats:
    now = datetime.now(UTC)
    upcoming = list((await db.scalars(select(LiveClass).where(LiveClass.status.in_(ACTIVE), LiveClass.starts_at >= now - timedelta(hours=4)))).all())
    week_end = now + timedelta(days=7)
    recorded = await db.scalar(select(func.count()).select_from(LiveClass).where(LiveClass.status == "recorded")) or 0
    regs = await db.scalar(select(func.coalesce(func.sum(LiveClass.registered), 0))) or 0
    return LiveStats(
        live=sum(c.status == "live" for c in upcoming),
        upcoming=sum(c.status == "scheduled" and c.starts_at >= now for c in upcoming),
        this_week=sum(now <= c.starts_at < week_end for c in upcoming),
        recorded=recorded,
        registrations=int(regs),
        clashes=len(_double_booked(upcoming)),
    )


class CourseOption(BaseModel):
    slug: str
    title: str


class LiveOptions(BaseModel):
    experts: list[InstructorOption]  # `courses` here counts their upcoming live classes
    courses: list[CourseOption]


@router.get("/options", response_model=LiveOptions)
async def options(db: DB, _: AdminUser) -> LiveOptions:
    """What the form offers: staff who can lead a class (with how many upcoming
    classes each has) and the courses a class can be linked to."""
    now = datetime.now(UTC)
    counts = select(LiveClass.instructor_id, func.count().label("n")).where(LiveClass.status.in_(ACTIVE), LiveClass.starts_at >= now).group_by(LiveClass.instructor_id).subquery()
    rows = (
        await db.execute(
            select(User, func.coalesce(counts.c.n, 0)).outerjoin(counts, counts.c.instructor_id == User.id).where(staff_filter(*TEACH, "live"), User.status == UserStatus.active).order_by(User.name)
        )
    ).all()
    courses = (await db.execute(select(Course.slug, Course.title).where(Course.status != "archived").order_by(Course.title))).all()
    return LiveOptions(
        experts=[InstructorOption(id=u.id, name=u.name, email=u.email, role=role_labels(u), org=u.org or "", courses=n) for u, n in rows],
        courses=[CourseOption(slug=a, title=b) for a, b in courses],
    )


@router.post("/check", response_model=CheckOut)
async def check(body: CheckIn, db: DB, _: AdminUser) -> CheckOut:
    """Clashes for a proposed time, and free slots nearby when it clashes."""
    expert = body.expert.strip()
    if body.instructor_id and not expert:
        expert = await db.scalar(select(User.name).where(User.id == body.instructor_id)) or ""
    clashes = await find_clashes(db, body.starts_at, body.minutes, body.instructor_id, expert, body.exclude_id)
    past = body.starts_at <= datetime.now(UTC)
    slots = []
    if past or any(c.kind in ("expert", "overlap") for c in clashes):
        slots = [SlotOut(date=s.astimezone(BD).date().isoformat(), time=s.astimezone(BD).strftime("%H:%M"), label=label(s)) for s in await free_slots(db, body.starts_at, body.minutes, body.instructor_id, expert, body.exclude_id)]
    return CheckOut(clashes=[clash_out(c) for c in clashes], slots=slots, past=past)


@router.post("/assistant", response_model=LiveChatOut)
async def assistant(body: LiveChatIn, db: DB, admin: AdminUser) -> LiveChatOut:
    """The scheduling chat: a reply, checked form values, clashes and free slots."""
    if body.messages[-1].role != "user":
        raise ApiError(422, "validation_error", "The last message has to be yours.")
    if body.form.instructor_id and not body.form.expert:
        body.form.expert = await db.scalar(select(User.name).where(User.id == body.form.instructor_id)) or ""
    ag = await agent_config(db, "live_scheduler", admin)
    topic = body.form.title.strip() or body.messages[0].text.strip()
    try:
        async with run_logged(db, "live_scheduler", ag.ai.model, admin.id, f"Scheduling chat: {topic}"[:200]):
            out = await live_chat(db, ag.ai, body, min(ag.temperature, 0.5))
    except AiError as e:
        raise ApiError(502, "ai_failed", str(e)) from e
    await db.commit()
    return out


@router.post("", response_model=LiveAdminOut, status_code=201)
async def create(body: LiveIn, request: Request, db: DB, admin: AdminUser) -> LiveAdminOut:
    if body.starts_at <= datetime.now(UTC) + timedelta(minutes=5):
        raise ApiError(422, "validation_error", "Pick a time in the future.", fields={"starts_at": "Pick a time in the future."})
    name, instructor_id = await _expert(db, body)
    slug = await _course(db, body.course_slug)
    await _refuse_clash(db, body.starts_at, body.minutes, instructor_id, name, None)
    c = LiveClass(
        id=new_id(body.title),
        title=body.title,
        description=body.description,
        course_slug=slug,
        starts_at=body.starts_at,
        minutes=body.minutes,
        instructor_id=instructor_id,
        expert=name,
        expert_title=body.expert_title,
        meeting_url=body.meeting_url,
        record=body.record,
        status="scheduled",
        registered=0,
        created_by=admin.id,
    )
    db.add(c)
    await audit(db, "admin.live_scheduled", admin, "live_class", c.id, {"title": c.title, "starts_at": c.starts_at.isoformat()}, request)
    await db.commit()
    return _out(c, await _titles(db, [c]))


@router.get("/{live_id}", response_model=LiveAdminOut)
async def get_one(live_id: str, db: DB, _: AdminUser) -> LiveAdminOut:
    c = await _load(db, live_id)
    return _out(c, await _titles(db, [c]))


@router.put("/{live_id}", response_model=LiveAdminOut)
async def update(live_id: str, body: LiveIn, request: Request, db: DB, admin: AdminUser) -> LiveAdminOut:
    c = await _load(db, live_id)
    if c.status == "recorded":
        raise ApiError(409, "conflict", "This class has ended; it can't be changed.")
    moved = c.starts_at != body.starts_at or c.minutes != body.minutes
    if moved and c.status == "scheduled" and body.starts_at <= datetime.now(UTC) + timedelta(minutes=5):
        raise ApiError(422, "validation_error", "Pick a time in the future.", fields={"starts_at": "Pick a time in the future."})
    name, instructor_id = await _expert(db, body)
    slug = await _course(db, body.course_slug)
    await _refuse_clash(db, body.starts_at, body.minutes, instructor_id, name, c.id)
    old = c.starts_at
    for k, v in {"title": body.title, "description": body.description, "course_slug": slug, "starts_at": body.starts_at, "minutes": body.minutes,
                 "instructor_id": instructor_id, "expert": name, "expert_title": body.expert_title, "meeting_url": body.meeting_url, "record": body.record}.items():
        setattr(c, k, v)
    if moved and old != c.starts_at:
        await _tell_registered(db, c, f"New time: {c.title}", f"The live class moved from {label(old)} to {label(c.starts_at)} (Bangladesh time).")
    await audit(db, "admin.live_updated", admin, "live_class", c.id, {"title": c.title, "moved": moved}, request)
    await db.commit()
    return _out(c, await _titles(db, [c]))


@router.post("/{live_id}/start", response_model=LiveAdminOut)
async def go_live(live_id: str, request: Request, db: DB, admin: AdminUser) -> LiveAdminOut:
    c = await _load(db, live_id)
    if c.status != "scheduled":
        raise ApiError(409, "conflict", "Only a scheduled class can go live.")
    c.status = "live"
    await audit(db, "admin.live_started", admin, "live_class", c.id, {"title": c.title}, request)
    await db.commit()
    return _out(c, await _titles(db, [c]))


@router.post("/{live_id}/end", response_model=LiveAdminOut)
async def end_class(live_id: str, request: Request, db: DB, admin: AdminUser) -> LiveAdminOut:
    c = await _load(db, live_id)
    if c.status != "live":
        raise ApiError(409, "conflict", "Only a class that's live can be ended.")
    c.status = "recorded"
    await audit(db, "admin.live_ended", admin, "live_class", c.id, {"title": c.title}, request)
    await db.commit()
    return _out(c, await _titles(db, [c]))


@router.delete("/{live_id}", response_model=Message)
async def delete(live_id: str, request: Request, db: DB, admin: AdminUser) -> Message:
    c = await _load(db, live_id)
    if c.status == "live":
        raise ApiError(409, "conflict", "End the class before deleting it.")
    if c.status == "scheduled" and c.starts_at > datetime.now(UTC):
        await _tell_registered(db, c, f"Cancelled: {c.title}", f"The live class on {label(c.starts_at)} (Bangladesh time) has been cancelled.")
    await audit(db, "admin.live_deleted", admin, "live_class", c.id, {"title": c.title, "starts_at": c.starts_at.isoformat()}, request)
    await db.delete(c)
    await db.commit()
    return Message(message="Live class deleted.")
