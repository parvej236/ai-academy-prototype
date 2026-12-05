"""User management for admins: search, create staff, change roles, suspend,
reset passwords, end sessions, close accounts, and the audit log."""

import secrets
import uuid
from typing import Literal

from fastapi import APIRouter, Query, Request
from sqlalchemy import Select, and_, exists, func, or_, select

from app.core.config import settings
from app.core.errors import ApiError, not_found
from app.core.mail import send_code
from app.core.security import hash_password, now
from app.deps import DB, AdminUser
from app.models import AuditLog, Role, Subscription, User, UserStatus
from app.schemas import (
    AdminUserCreated,
    AdminUserCreateIn,
    AdminUserDetail,
    AdminUserOut,
    AdminUserUpdateIn,
    AuditOut,
    Message,
    Page,
)
from app.services.auth import audit, create_otp, revoke_user_sessions
from app.services.users import admin_user_detail, admin_user_out

router = APIRouter(prefix="/admin", tags=["admin: users"])

_live_sub = and_(Subscription.user_id == User.id, Subscription.status.in_(("active", "cancelled")), Subscription.current_period_end > func.now())


def _filtered(q: str | None, role: str | None, status: str | None, plan: str | None) -> Select:
    stmt = select(User).where(User.status != UserStatus.deleted)
    if q:
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(or_(func.lower(User.name).like(like), func.lower(User.email).like(like), User.phone.like(like), func.lower(User.org).like(like)))
    if role:
        stmt = stmt.where(User.role == Role(role))
    if status:
        stmt = stmt.where(User.status == UserStatus(status))
    if plan == "none":
        stmt = stmt.where(~exists().where(_live_sub))
    elif plan:
        stmt = stmt.where(exists().where(_live_sub, Subscription.plan_id == plan))
    return stmt


async def _get(db: DB, user_id: uuid.UUID) -> User:
    user = await db.get(User, user_id)
    if not user or user.status == UserStatus.deleted:
        raise not_found("User not found.")
    return user


@router.get("/users", response_model=Page[AdminUserOut])
async def list_users(
    db: DB,
    _: AdminUser,
    q: str | None = Query(default=None, max_length=100),
    role: Literal["student", "mentor", "admin"] | None = None,
    status: Literal["pending", "active", "suspended"] | None = None,
    plan: Literal["none", "monthly", "professional", "firm"] | None = None,
    sort: Literal["newest", "oldest", "name", "last_login"] = "newest",
    page: int = Query(default=1, ge=1),
    size: int = Query(default=25, ge=1, le=100),
) -> Page[AdminUserOut]:
    stmt = _filtered(q, role, status, plan)
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    order = {
        "newest": User.created_at.desc(),
        "oldest": User.created_at.asc(),
        "name": func.lower(User.name).asc(),
        "last_login": User.last_login_at.desc().nullslast(),
    }[sort]
    users = (await db.scalars(stmt.order_by(order).offset((page - 1) * size).limit(size))).all()
    return Page(items=[await admin_user_out(db, u) for u in users], total=total, page=page, size=size)


@router.get("/users/stats")
async def user_stats(db: DB, _: AdminUser) -> dict:
    rows = (await db.execute(select(User.role, User.status, func.count()).where(User.status != UserStatus.deleted).group_by(User.role, User.status))).all()
    by_role: dict[str, int] = {}
    by_status: dict[str, int] = {}
    for role, st, n in rows:
        by_role[role.value] = by_role.get(role.value, 0) + n
        by_status[st.value] = by_status.get(st.value, 0) + n
    subscribed = await db.scalar(select(func.count(func.distinct(Subscription.user_id))).where(Subscription.status.in_(("active", "cancelled")), Subscription.current_period_end > now()))
    week = await db.scalar(select(func.count()).select_from(User).where(User.status != UserStatus.deleted, User.created_at > func.now() - func.make_interval(0, 0, 0, 7)))
    return {"total": sum(by_role.values()), "by_role": by_role, "by_status": by_status, "subscribed": subscribed or 0, "new_this_week": week or 0}


@router.get("/users/{user_id}", response_model=AdminUserDetail)
async def get_user(user_id: uuid.UUID, db: DB, _: AdminUser) -> AdminUserDetail:
    return await admin_user_detail(db, await _get(db, user_id))


@router.post("/users", response_model=AdminUserCreated, status_code=201)
async def create_user(body: AdminUserCreateIn, request: Request, db: DB, admin: AdminUser) -> AdminUserCreated:
    if await db.scalar(select(User).where(func.lower(User.email) == body.email.lower())):
        raise ApiError(409, "email_taken", "An account with this email already exists.")
    if body.phone and await db.scalar(select(User).where(User.phone == body.phone)):
        raise ApiError(409, "phone_taken", "This mobile number is already used by another account.")
    temp = None
    password = body.password
    if not password:
        temp = secrets.token_urlsafe(9)
        password = temp
    elif len(password) < 8:
        raise ApiError(422, "weak_password", "Use at least 8 characters.")
    user = User(
        email=body.email.lower(),
        name=" ".join(body.name.split()),
        phone=body.phone,
        org=body.org or "AI Academy",
        role=Role(body.role),
        status=UserStatus.active,
        email_verified_at=now(),
        password_hash=hash_password(password),
    )
    db.add(user)
    await db.flush()
    await audit(db, "admin.user_created", admin, "user", user.id, {"role": body.role, "email": user.email}, request)
    await db.commit()
    return AdminUserCreated(user=await admin_user_out(db, user, "none"), temporary_password=temp)


@router.patch("/users/{user_id}", response_model=AdminUserDetail)
async def update_user(user_id: uuid.UUID, body: AdminUserUpdateIn, request: Request, db: DB, admin: AdminUser) -> AdminUserDetail:
    user = await _get(db, user_id)
    changes = body.model_dump(exclude_unset=True)
    if user.id == admin.id and ("role" in changes and changes["role"] != "admin" or changes.get("status") == "suspended"):
        raise ApiError(400, "self_lockout", "You can't remove your own admin access or suspend yourself.")
    if changes.get("role") and changes["role"] != "admin" and user.role == Role.admin:
        admins = await db.scalar(select(func.count()).select_from(User).where(User.role == Role.admin, User.status == UserStatus.active))
        if (admins or 0) <= 1:
            raise ApiError(400, "last_admin", "This is the last admin. Make someone else an admin first.")
    if changes.get("phone") and await db.scalar(select(User).where(User.phone == changes["phone"], User.id != user.id)):
        raise ApiError(409, "phone_taken", "This mobile number is already used by another account.")
    if "phone" in changes and not changes["phone"]:
        raise ApiError(422, "validation_error", "Enter a mobile number.", fields={"phone": "Enter a mobile number."})
    if "email" in changes:
        if not changes["email"]:
            changes.pop("email")
        else:
            changes["email"] = changes["email"].lower()
            if changes["email"] == user.email.lower():
                changes.pop("email")
            elif await db.scalar(select(User).where(func.lower(User.email) == changes["email"], User.id != user.id)):
                raise ApiError(409, "email_taken", "Another account already uses this email.")
    before = {"role": user.role.value, "status": user.status.value}
    for k, v in changes.items():
        if k == "role":
            user.role = Role(v)
        elif k == "status":
            if user.status == UserStatus.pending and v == "active":
                user.email_verified_at = user.email_verified_at or now()
            user.status = UserStatus(v)
        else:
            setattr(user, k, v)
    # a role change, suspension or new sign-in email takes effect now, not when tokens expire
    if "role" in changes or "email" in changes or changes.get("status") == "suspended":
        await revoke_user_sessions(db, user.id)
    await audit(db, "admin.user_updated", admin, "user", user.id, {"changes": changes, "before": before}, request)
    await db.commit()
    return await admin_user_detail(db, user)


@router.post("/users/{user_id}/unlock", response_model=Message)
async def unlock_user(user_id: uuid.UUID, request: Request, db: DB, admin: AdminUser) -> Message:
    user = await _get(db, user_id)
    user.failed_logins = 0
    user.locked_until = None
    await audit(db, "admin.user_unlocked", admin, "user", user.id, request=request)
    await db.commit()
    return Message(message=f"{user.name} can log in again.")


@router.post("/users/{user_id}/revoke-sessions", response_model=Message)
async def revoke_sessions(user_id: uuid.UUID, request: Request, db: DB, admin: AdminUser) -> Message:
    user = await _get(db, user_id)
    n = await revoke_user_sessions(db, user.id)
    await audit(db, "admin.sessions_revoked", admin, "user", user.id, {"count": n}, request)
    await db.commit()
    return Message(message=f"Signed {user.name} out of {n} device{'s' if n != 1 else ''}.")


@router.post("/users/{user_id}/send-reset", response_model=Message)
async def send_reset(user_id: uuid.UUID, request: Request, db: DB, admin: AdminUser) -> Message:
    user = await _get(db, user_id)
    code = await create_otp(db, user, "reset")
    await audit(db, "admin.reset_sent", admin, "user", user.id, request=request)
    await db.commit()
    await send_code(user.email, code, "reset")
    return Message(message=f"Reset code sent to {user.email}.", dev_code=code if settings.is_dev else None)


@router.delete("/users/{user_id}", response_model=Message)
async def close_account(user_id: uuid.UUID, request: Request, db: DB, admin: AdminUser) -> Message:
    user = await _get(db, user_id)
    if user.id == admin.id:
        raise ApiError(400, "self_lockout", "You can't close your own account here.")
    if user.role == Role.admin:
        admins = await db.scalar(select(func.count()).select_from(User).where(User.role == Role.admin, User.status == UserStatus.active))
        if (admins or 0) <= 1:
            raise ApiError(400, "last_admin", "This is the last admin.")
    await revoke_user_sessions(db, user.id)
    # keep the row for orders, payments and the audit trail; clear personal data
    tag = user.id.hex[:12]
    old_email = user.email
    user.status = UserStatus.deleted
    user.name = "Closed account"
    user.email = f"closed-{tag}@deleted.invalid"
    user.phone = None
    user.password_hash = None
    await audit(db, "admin.user_closed", admin, "user", user.id, {"email": old_email}, request)
    await db.commit()
    return Message(message="Account closed and personal details removed.")


@router.get("/audit-log", response_model=Page[AuditOut])
async def audit_log(
    db: DB,
    _: AdminUser,
    action: str | None = Query(default=None, max_length=60),
    user_id: uuid.UUID | None = None,
    page: int = Query(default=1, ge=1),
    size: int = Query(default=50, ge=1, le=200),
) -> Page[AuditOut]:
    stmt = select(AuditLog, User.name).outerjoin(User, User.id == AuditLog.actor_id)
    if action:
        stmt = stmt.where(AuditLog.action.like(f"{action}%"))
    if user_id:
        stmt = stmt.where(or_(AuditLog.actor_id == user_id, AuditLog.target_id == str(user_id)))
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = (await db.execute(stmt.order_by(AuditLog.created_at.desc()).offset((page - 1) * size).limit(size))).all()
    items = [AuditOut.model_validate(a).model_copy(update={"actor_name": name}) for a, name in rows]
    return Page(items=items, total=total, page=page, size=size)
