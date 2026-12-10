"""API keys (Admin → Email and sign-in → API keys) and the read-only API
they open for other systems, such as Tradevics core or a BI tool.

    curl -H "Authorization: Bearer aia_…" https://<site>/api/v1/ext/users

A key is shown once when it's created or rotated; only its SHA-256 hash is
stored. Each scope maps to an admin permission, and nobody can create a key
for data they can't see themselves.
"""

import secrets
import uuid
from datetime import datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select, update

from app.core.errors import ApiError, not_found
from app.core.security import now, sha256
from app.deps import DB, Perm
from app.models import ApiKey, Course, Department, Payment, Plan, Subscription, User, UserStatus
from app.schemas import Message, Page
from app.services.auth import audit, client_ip

router = APIRouter(tags=["api keys"])
Admin = Perm("integrations")

# scope: (label, what it allows, the admin permission needed to create it)
SCOPES: dict[str, tuple[str, str, str]] = {
    "users:read": ("Users", "Names, emails, mobiles, occupation, status, plan and roles of every account.", "users"),
    "subscriptions:read": ("Subscriptions", "Who is on which plan, and until when.", "billing"),
    "payments:read": ("Payments", "Payments and refunds.", "billing"),
    "courses:read": ("Courses", "Published courses and their details.", "courses"),
    "reports:read": ("Summary report", "Totals: accounts, active plans, revenue this month, courses.", "analytics"),
}


class ScopeOut(BaseModel):
    key: str
    label: str
    about: str
    allowed: bool  # can the signed-in admin create a key with it


class ApiKeyOut(BaseModel):
    id: uuid.UUID
    name: str
    prefix: str
    scopes: list[str]
    created_by: str | None
    created_at: datetime
    expires_at: datetime | None
    last_used_at: datetime | None
    last_used_ip: str | None
    uses: int
    status: str  # active | expired | revoked

    @field_validator("last_used_ip", mode="before")
    @classmethod
    def _ip(cls, v: object) -> str | None:
        return None if v is None else str(v)


class ApiKeyCreated(BaseModel):
    key: ApiKeyOut
    secret: str  # shown once


class ApiKeyIn(BaseModel):
    name: str = Field(min_length=3, max_length=80)
    scopes: list[str] = Field(min_length=1, max_length=len(SCOPES))
    expires_in_days: int | None = Field(default=None, ge=1, le=730)  # empty = never


def _status(k: ApiKey) -> str:
    if k.revoked_at:
        return "revoked"
    if k.expires_at and k.expires_at < now():
        return "expired"
    return "active"


async def _out(db: DB, k: ApiKey) -> ApiKeyOut:
    by = await db.get(User, k.created_by) if k.created_by else None
    return ApiKeyOut(
        id=k.id, name=k.name, prefix=k.prefix, scopes=k.scopes, created_by=by.name if by else None, created_at=k.created_at, expires_at=k.expires_at,
        last_used_at=k.last_used_at, last_used_ip=k.last_used_ip, uses=k.uses, status=_status(k),
    )


def _new_secret() -> tuple[str, str, str]:
    secret = "aia_" + secrets.token_urlsafe(32)
    return secret, secret[:12], sha256(secret)


@router.get("/admin/api-keys/scopes", response_model=list[ScopeOut])
async def scopes(admin: Admin) -> list[ScopeOut]:
    return [ScopeOut(key=k, label=l, about=a, allowed=admin.can(p)) for k, (l, a, p) in SCOPES.items()]


@router.get("/admin/api-keys", response_model=list[ApiKeyOut])
async def list_keys(db: DB, _: Admin) -> list[ApiKeyOut]:
    rows = (await db.scalars(select(ApiKey).order_by(ApiKey.revoked_at.is_not(None), ApiKey.created_at.desc()))).all()
    return [await _out(db, k) for k in rows]


@router.post("/admin/api-keys", response_model=ApiKeyCreated, status_code=201)
async def create_key(body: ApiKeyIn, request: Request, db: DB, admin: Admin) -> ApiKeyCreated:
    unknown = [s for s in body.scopes if s not in SCOPES]
    if unknown:
        raise ApiError(422, "validation_error", f"Unknown scope: {unknown[0]}", fields={"scopes": "Pick scopes from the list."})
    lacking = [SCOPES[s][0] for s in body.scopes if not admin.can(SCOPES[s][2])]
    if lacking:
        raise ApiError(403, "forbidden", f"You can't create a key for data you can't see yourself: {', '.join(lacking)}.")
    secret, prefix, h = _new_secret()
    k = ApiKey(name=body.name.strip(), prefix=prefix, key_hash=h, scopes=sorted(set(body.scopes)), created_by=admin.id, expires_at=now() + timedelta(days=body.expires_in_days) if body.expires_in_days else None)
    db.add(k)
    await db.flush()
    await audit(db, "admin.api_key_created", admin, "api_key", k.id, {"name": k.name, "scopes": k.scopes, "prefix": prefix}, request)
    await db.commit()
    await db.refresh(k)
    return ApiKeyCreated(key=await _out(db, k), secret=secret)


@router.post("/admin/api-keys/{kid}/rotate", response_model=ApiKeyCreated)
async def rotate_key(kid: uuid.UUID, request: Request, db: DB, admin: Admin) -> ApiKeyCreated:
    k = await db.get(ApiKey, kid)
    if not k:
        raise not_found("Key not found.")
    if k.revoked_at:
        raise ApiError(400, "revoked", "This key is revoked. Create a new one.")
    secret, prefix, h = _new_secret()
    k.key_hash, k.prefix = h, prefix
    await audit(db, "admin.api_key_rotated", admin, "api_key", k.id, {"name": k.name, "prefix": prefix}, request)
    await db.commit()
    await db.refresh(k)
    return ApiKeyCreated(key=await _out(db, k), secret=secret)


@router.delete("/admin/api-keys/{kid}", response_model=Message)
async def revoke_key(kid: uuid.UUID, request: Request, db: DB, admin: Admin) -> Message:
    k = await db.get(ApiKey, kid)
    if not k:
        raise not_found("Key not found.")
    if not k.revoked_at:
        k.revoked_at = now()
        await audit(db, "admin.api_key_revoked", admin, "api_key", k.id, {"name": k.name}, request)
        await db.commit()
    return Message(message=f"“{k.name}” is revoked. Anything using it stops working now.")


# ---------- the external API ----------
def key_with(scope: str):  # noqa: ANN201
    async def dep(request: Request, db: DB) -> ApiKey:
        raw = request.headers.get("x-api-key") or ""
        auth = request.headers.get("authorization", "")
        if not raw and auth.lower().startswith("bearer "):
            raw = auth[7:].strip()
        if not raw.startswith("aia_"):
            raise ApiError(401, "api_key_required", "Send an API key: Authorization: Bearer aia_…")
        k = await db.scalar(select(ApiKey).where(ApiKey.key_hash == sha256(raw)))
        if not k or _status(k) != "active":
            raise ApiError(401, "api_key_invalid", "This API key isn't valid, has expired or was revoked.")
        if scope not in k.scopes:
            raise ApiError(403, "scope_missing", f"This key doesn't have the {scope} scope.")
        await db.execute(update(ApiKey).where(ApiKey.id == k.id).values(uses=ApiKey.uses + 1, last_used_at=now(), last_used_ip=client_ip(request)))
        await db.commit()
        return k

    return Annotated[ApiKey, Depends(dep)]


class ExtUser(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    phone: str | None
    occupation: str | None
    org: str
    status: str
    roles: list[str]
    created_at: datetime


@router.get("/ext/users", response_model=Page[ExtUser])
async def ext_users(db: DB, _: key_with("users:read"), page: int = Query(default=1, ge=1), size: int = Query(default=100, ge=1, le=500), since: datetime | None = None) -> Page[ExtUser]:
    stmt = select(User).where(User.status != UserStatus.deleted)
    if since:
        stmt = stmt.where(User.created_at >= since)
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = (await db.scalars(stmt.order_by(User.created_at).offset((page - 1) * size).limit(size))).all()
    items = [ExtUser(id=u.id, name=u.name, email=u.email, phone=u.phone, occupation=u.occupation, org=u.org, status=u.status.value, roles=[r.name for r in u.roles], created_at=u.created_at) for u in rows]
    return Page(items=items, total=total, page=page, size=size)


class ExtSubscription(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    email: str
    plan: str
    status: str
    seats: int
    started_at: datetime
    current_period_end: datetime


@router.get("/ext/subscriptions", response_model=Page[ExtSubscription])
async def ext_subscriptions(db: DB, _: key_with("subscriptions:read"), page: int = Query(default=1, ge=1), size: int = Query(default=100, ge=1, le=500)) -> Page[ExtSubscription]:
    stmt = select(Subscription, User.email).join(User, User.id == Subscription.user_id)
    total = await db.scalar(select(func.count()).select_from(Subscription)) or 0
    rows = (await db.execute(stmt.order_by(Subscription.created_at.desc()).offset((page - 1) * size).limit(size))).all()
    items = [ExtSubscription(id=s.id, user_id=s.user_id, email=e, plan=s.plan_id, status=s.status, seats=s.seats, started_at=s.started_at, current_period_end=s.current_period_end) for s, e in rows]
    return Page(items=items, total=total, page=page, size=size)


class ExtPayment(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID | None
    amount: int
    method: str
    status: str
    reference: str
    created_at: datetime


@router.get("/ext/payments", response_model=Page[ExtPayment])
async def ext_payments(db: DB, _: key_with("payments:read"), page: int = Query(default=1, ge=1), size: int = Query(default=100, ge=1, le=500), since: datetime | None = None) -> Page[ExtPayment]:
    stmt = select(Payment)
    if since:
        stmt = stmt.where(Payment.created_at >= since)
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = (await db.scalars(stmt.order_by(Payment.created_at.desc()).offset((page - 1) * size).limit(size))).all()
    return Page(items=[ExtPayment.model_validate(p, from_attributes=True) for p in rows], total=total, page=page, size=size)


class ExtCourse(BaseModel):
    slug: str
    title: str
    department: str
    category: str
    type: str
    level: str
    language: str
    hours: float
    summary: str


@router.get("/ext/courses", response_model=list[ExtCourse])
async def ext_courses(db: DB, _: key_with("courses:read")) -> list[ExtCourse]:
    rows = (await db.execute(select(Course, Department.name).join(Department, Department.id == Course.department_id).where(Course.status == "published").order_by(Course.title))).all()
    return [ExtCourse(slug=c.slug, title=c.title, department=d, category=c.category, type=c.type, level=c.level, language=c.language, hours=c.hours, summary=c.summary) for c, d in rows]


class ExtSummary(BaseModel):
    accounts: int
    active_plans: int
    revenue_this_month: int
    published_courses: int
    by_plan: dict[str, int]


@router.get("/ext/reports/summary", response_model=ExtSummary)
async def ext_summary(db: DB, _: key_with("reports:read")) -> ExtSummary:
    t = now()
    live = Subscription.status.in_(("active", "cancelled")) & (Subscription.current_period_end > t)
    month = t.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    by_plan = dict((await db.execute(select(Plan.id, func.count(Subscription.id)).outerjoin(Subscription, (Subscription.plan_id == Plan.id) & live).group_by(Plan.id))).all())
    return ExtSummary(
        accounts=await db.scalar(select(func.count()).select_from(User).where(User.status == UserStatus.active)) or 0,
        active_plans=await db.scalar(select(func.count()).select_from(Subscription).where(live)) or 0,
        revenue_this_month=await db.scalar(select(func.coalesce(func.sum(Payment.amount), 0)).where(Payment.status == "paid", Payment.created_at >= month)) or 0,
        published_courses=await db.scalar(select(func.count()).select_from(Course).where(Course.status == "published")) or 0,
        by_plan=by_plan,
    )
