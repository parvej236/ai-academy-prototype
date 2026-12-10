"""Notifications: everyone's bell menu, and Admin → Notifications (automatic
rules and announcements)."""

import uuid
from datetime import datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import Select, String, delete, exists, func, insert, literal, select, update
from sqlalchemy.dialects.postgresql import UUID as PgUUID

from app.core.errors import ApiError, not_found
from app.core.security import now
from app.deps import DB, CurrentUser, Perm
from app.models import AccessRole, Announcement, Notification, Subscription, User, UserAccessRole, UserStatus
from app.schemas import Message, Page
from app.services.auth import audit
from app.services.notify import CHANNELS, EVENTS, get_rules, queue_bulk, save_rules

router = APIRouter(tags=["notifications"])
Admin = Perm("notifications")


# ---------- my notifications ----------
class NotificationOut(BaseModel):
    id: uuid.UUID
    kind: str
    title: str
    body: str
    href: str | None
    read: bool
    created_at: datetime


class MyNotifications(BaseModel):
    items: list[NotificationOut]
    unread: int


def _n(x: Notification) -> NotificationOut:
    return NotificationOut(id=x.id, kind=x.kind, title=x.title, body=x.body, href=x.href, read=x.read_at is not None, created_at=x.created_at)


@router.get("/me/notifications", response_model=MyNotifications)
async def my_notifications(user: CurrentUser, db: DB, limit: int = Query(default=20, ge=1, le=100)) -> MyNotifications:
    rows = (await db.scalars(select(Notification).where(Notification.user_id == user.id).order_by(Notification.created_at.desc()).limit(limit))).all()
    unread = await db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))) or 0
    return MyNotifications(items=[_n(x) for x in rows], unread=unread)


@router.post("/me/notifications/read-all", response_model=Message)
async def read_all(user: CurrentUser, db: DB) -> Message:
    await db.execute(update(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None)).values(read_at=now()))
    await db.commit()
    return Message(message="All read.")


@router.post("/me/notifications/{nid}/read", response_model=Message)
async def read_one(nid: uuid.UUID, user: CurrentUser, db: DB) -> Message:
    await db.execute(update(Notification).where(Notification.id == nid, Notification.user_id == user.id, Notification.read_at.is_(None)).values(read_at=now()))
    await db.commit()
    return Message(message="Read.")


# ---------- automatic notifications ----------
class RuleOut(BaseModel):
    event: str
    label: str
    audience: str
    about: str
    in_app: bool
    email: bool
    email_locked: bool  # security alerts always go by email
    sent_30d: int


class RuleIn(BaseModel):
    in_app: bool
    email: bool


async def _rules_out(db: DB) -> list[RuleOut]:
    rules = await get_rules(db)
    counts = dict(
        (await db.execute(select(Notification.kind, func.count()).where(Notification.created_at >= now() - timedelta(days=30), Notification.kind != "announcement").group_by(Notification.kind))).all()
    )
    return [
        RuleOut(event=k, label=label, audience=aud, about=about, in_app=rules[k]["in_app"], email=rules[k]["email"], email_locked=not can_off, sent_30d=counts.get(k, 0))
        for k, (label, aud, about, _a, _e, can_off) in EVENTS.items()
    ]


@router.get("/admin/notifications/rules", response_model=list[RuleOut])
async def list_rules(db: DB, _: Admin) -> list[RuleOut]:
    return await _rules_out(db)


@router.put("/admin/notifications/rules", response_model=list[RuleOut])
async def put_rules(body: dict[str, RuleIn], request: Request, db: DB, admin: Admin) -> list[RuleOut]:
    unknown = [k for k in body if k not in EVENTS]
    if unknown:
        raise ApiError(422, "validation_error", f"Unknown event: {unknown[0]}")
    current = await get_rules(db)
    merged = {k: (body[k].model_dump() if k in body else current[k]) for k in EVENTS}
    await save_rules(db, merged, admin)
    await audit(db, "admin.notification_rules_saved", admin, "setting", "notification_rules", {k: v.model_dump() for k, v in body.items()}, request)
    await db.commit()
    return await _rules_out(db)


# ---------- announcements ----------
Audience = Literal["all", "subscribers", "no_plan", "students", "staff", "role"]
AUDIENCE_LABELS = {
    "all": "Everyone with an account",
    "subscribers": "People with an active plan",
    "no_plan": "People without a plan",
    "students": "Students only (no role)",
    "staff": "Staff (anyone with a role)",
}


class AudienceIn(BaseModel):
    audience: Audience
    role_id: uuid.UUID | None = None


class AnnouncementIn(AudienceIn):
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=5, max_length=4000)
    href: str | None = Field(default=None, max_length=300)
    channels: list[Literal["in_app", "email"]] = Field(min_length=1, max_length=2)

    @field_validator("href")
    @classmethod
    def _href(cls, v: str | None) -> str | None:
        v = (v or "").strip()
        if not v:
            return None
        if not v.startswith("/") or v.startswith("//"):
            raise ValueError("Use a page on this site, starting with /, e.g. /pricing.")
        return v


class AnnouncementOut(BaseModel):
    id: uuid.UUID
    title: str
    body: str
    href: str | None
    audience: str
    audience_label: str
    channels: list[str]
    recipients: int
    emails_queued: int
    read: int
    sent_by: str | None
    created_at: datetime


class PreviewOut(BaseModel):
    recipients: int
    with_email: int
    label: str


def _recipients(a: AudienceIn) -> Select:
    stmt = select(User.id, User.email).where(User.status == UserStatus.active)
    has_role = exists().where(UserAccessRole.user_id == User.id)
    has_plan = exists().where(Subscription.user_id == User.id, Subscription.status.in_(("active", "cancelled")), Subscription.current_period_end > now())
    if a.audience == "subscribers":
        stmt = stmt.where(has_plan)
    elif a.audience == "no_plan":
        stmt = stmt.where(~has_plan)
    elif a.audience == "students":
        stmt = stmt.where(~has_role)
    elif a.audience == "staff":
        stmt = stmt.where(has_role)
    elif a.audience == "role":
        stmt = stmt.where(exists().where(UserAccessRole.user_id == User.id, UserAccessRole.role_id == a.role_id))
    return stmt


async def _label(db: DB, a: AudienceIn) -> str:
    if a.audience == "role":
        role = await db.get(AccessRole, a.role_id) if a.role_id else None
        if not role:
            raise ApiError(422, "validation_error", "Pick a role.", fields={"role_id": "Pick a role."})
        return f"People with the role “{role.name}”"
    return AUDIENCE_LABELS[a.audience]


@router.post("/admin/announcements/preview", response_model=PreviewOut)
async def preview(body: AudienceIn, db: DB, _: Admin) -> PreviewOut:
    label = await _label(db, body)
    sub = _recipients(body).subquery()
    n, e = (await db.execute(select(func.count(), func.count(sub.c.email)).select_from(sub))).one()
    return PreviewOut(recipients=n, with_email=e, label=label)


async def _out(db: DB, rows: list[tuple[Announcement, str | None]]) -> list[AnnouncementOut]:
    ids = [a.id for a, _ in rows]
    reads = dict(
        (await db.execute(select(Notification.announcement_id, func.count()).where(Notification.announcement_id.in_(ids), Notification.read_at.is_not(None)).group_by(Notification.announcement_id))).all()
    ) if ids else {}
    return [
        AnnouncementOut(
            id=a.id, title=a.title, body=a.body, href=a.href, audience=a.audience, audience_label=a.audience_label, channels=a.channels,
            recipients=a.recipients, emails_queued=a.emails_queued, read=reads.get(a.id, 0), sent_by=name, created_at=a.created_at,
        )
        for a, name in rows
    ]


@router.get("/admin/announcements", response_model=Page[AnnouncementOut])
async def list_announcements(db: DB, _: Admin, page: int = Query(default=1, ge=1), size: int = Query(default=20, ge=1, le=100)) -> Page[AnnouncementOut]:
    total = await db.scalar(select(func.count()).select_from(Announcement)) or 0
    rows = (await db.execute(select(Announcement, User.name).outerjoin(User, User.id == Announcement.sent_by).order_by(Announcement.created_at.desc()).offset((page - 1) * size).limit(size))).all()
    return Page(items=await _out(db, [(a, n) for a, n in rows]), total=total, page=page, size=size)


@router.post("/admin/announcements", response_model=AnnouncementOut, status_code=201)
async def send_announcement(body: AnnouncementIn, request: Request, db: DB, admin: Admin) -> AnnouncementOut:
    label = await _label(db, body)
    people = (await db.execute(_recipients(body))).all()
    if not people:
        raise ApiError(422, "no_recipients", "Nobody is in this audience yet.")
    channels = sorted(set(body.channels), key=CHANNELS.index)
    a = Announcement(
        title=body.title.strip(), body=body.body.strip(), href=body.href, audience=body.audience, role_id=body.role_id if body.audience == "role" else None,
        audience_label=label, channels=channels, recipients=len(people), emails_queued=0, sent_by=admin.id,
    )
    db.add(a)
    await db.flush()
    if "in_app" in channels:
        # one INSERT … SELECT for everyone, however many there are
        sub = _recipients(body).subquery()
        await db.execute(
            insert(Notification).from_select(
                ["id", "user_id", "kind", "title", "body", "href", "announcement_id"],
                select(func.gen_random_uuid(), sub.c.id, literal("announcement"), literal(a.title), literal(a.body), literal(a.href, type_=String), literal(a.id, type_=PgUUID(as_uuid=True))),
            )
        )
    emails = [e for _, e in people if e] if "email" in channels else []
    a.emails_queued = len(emails)
    await audit(db, "admin.announcement_sent", admin, "announcement", a.id, {"audience": label, "recipients": len(people), "channels": channels}, request)
    await db.commit()
    queue_bulk(emails, a.title, a.body, a.href)
    return (await _out(db, [(a, admin.name)]))[0]


@router.delete("/admin/announcements/{aid}", response_model=Message)
async def delete_announcement(aid: uuid.UUID, request: Request, db: DB, admin: Admin) -> Message:
    a = await db.get(Announcement, aid)
    if not a:
        raise not_found("Announcement not found.")
    await db.execute(delete(Notification).where(Notification.announcement_id == aid))
    await db.delete(a)
    await audit(db, "admin.announcement_deleted", admin, "announcement", aid, {"title": a.title}, request)
    await db.commit()
    return Message(message="Deleted. It's gone from everyone's bell menu; emails already sent can't be recalled.")
