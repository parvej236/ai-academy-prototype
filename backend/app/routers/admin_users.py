"""User management: search, add accounts, give roles, suspend, reset
passwords, end sessions, close accounts, and the audit log. Needs the
"users" permission (the audit log: "users" or "security")."""

import secrets
import uuid
from typing import Literal

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import Select, and_, exists, func, or_, select

from app.core.config import settings
from app.core.errors import ApiError, not_found
from app.core.mail import send_code
from app.core.security import hash_password, now
from app.deps import DB, Perm
from app.models import AccessRole, AuditLog, Subscription, User, UserAccessRole, UserStatus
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
from app.services.platform import check_password
from app.services.notify import notify
from app.services.auth import audit, create_otp, revoke_user_sessions
from app.services.roles import active_super_admins, set_user_roles
from app.services.users import admin_user_detail, admin_user_out

router = APIRouter(prefix="/admin", tags=["admin: users"])
AdminUser = Perm("users")
AuditReader = Perm("users", "security")

_live_sub = and_(Subscription.user_id == User.id, Subscription.status.in_(("active", "cancelled")), Subscription.current_period_end > func.now())


def _filtered(q: str | None, role: str | None, status: str | None, plan: str | None) -> Select:
    """`role`: a role id, "staff" (any role) or "student" (no role)."""
    stmt = select(User).where(User.status != UserStatus.deleted)
    if q:
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(or_(func.lower(User.name).like(like), func.lower(User.email).like(like), User.phone.like(like), func.lower(User.org).like(like)))
    has_role = exists().where(UserAccessRole.user_id == User.id)
    if role == "student":
        stmt = stmt.where(~has_role)
    elif role == "staff":
        stmt = stmt.where(has_role)
    elif role:
        try:
            rid = uuid.UUID(role)
        except ValueError:
            raise ApiError(422, "validation_error", "Unknown role filter.") from None
        stmt = stmt.where(exists().where(UserAccessRole.user_id == User.id, UserAccessRole.role_id == rid))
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
    role: str | None = Query(default=None, max_length=40),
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
    by_status = {st.value: n for st, n in (await db.execute(select(User.status, func.count()).where(User.status != UserStatus.deleted).group_by(User.status))).all()}
    role_rows = (
        await db.execute(
            select(AccessRole.id, AccessRole.name, func.count(User.id))
            .join(UserAccessRole, UserAccessRole.role_id == AccessRole.id)
            .join(User, (User.id == UserAccessRole.user_id) & (User.status != UserStatus.deleted))
            .group_by(AccessRole.id, AccessRole.name)
        )
    ).all()
    staff = await db.scalar(select(func.count()).select_from(User).where(User.status != UserStatus.deleted, exists().where(UserAccessRole.user_id == User.id)))
    total = sum(by_status.values())
    subscribed = await db.scalar(select(func.count(func.distinct(Subscription.user_id))).where(Subscription.status.in_(("active", "cancelled")), Subscription.current_period_end > now()))
    week = await db.scalar(select(func.count()).select_from(User).where(User.status != UserStatus.deleted, User.created_at > func.now() - func.make_interval(0, 0, 0, 7)))
    return {
        "total": total,
        "staff": staff or 0,
        "students_only": total - (staff or 0),
        "by_role": [{"id": str(i), "name": n, "users": c} for i, n, c in role_rows],
        "by_status": by_status,
        "subscribed": subscribed or 0,
        "new_this_week": week or 0,
    }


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
        temp = secrets.token_urlsafe(12)
        password = temp
    else:
        await check_password(db, password)
    user = User(
        email=body.email.lower(),
        name=" ".join(body.name.split()),
        phone=body.phone,
        org=body.org or "Independent",
        occupation=body.occupation,
        status=UserStatus.active,
        email_verified_at=now(),
        password_hash=hash_password(password),
    )
    db.add(user)
    await db.flush()
    added, _ = await set_user_roles(db, admin, user, body.role_ids) if body.role_ids else ([], [])
    await audit(db, "admin.user_created", admin, "user", user.id, {"roles": added, "email": user.email}, request)
    await db.commit()
    return AdminUserCreated(user=await admin_user_out(db, user, "none"), temporary_password=temp)


@router.patch("/users/{user_id}", response_model=AdminUserDetail)
async def update_user(user_id: uuid.UUID, body: AdminUserUpdateIn, request: Request, db: DB, admin: AdminUser) -> AdminUserDetail:
    user = await _get(db, user_id)
    changes = body.model_dump(exclude_unset=True)
    role_ids = changes.pop("role_ids", None)
    if user.id == admin.id and changes.get("status") == "suspended":
        raise ApiError(400, "self_lockout", "You can't suspend yourself.")
    if user.id == admin.id and role_ids is not None and set(role_ids) != {r.id for r in user.roles}:
        raise ApiError(400, "self_roles", "You can't change your own roles. Ask another admin.")
    if user.is_super_admin and not admin.is_super_admin and (changes or role_ids is not None):
        raise ApiError(403, "forbidden", "Only a super admin can change a super admin's account.")
    if changes.get("status") == "suspended" and user.is_super_admin and await active_super_admins(db) <= 1:
        raise ApiError(400, "last_super_admin", "This is the last super admin. Make someone else a super admin first.")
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
    before = {"roles": [r.name for r in user.roles], "status": user.status.value}
    added: list[str] = []
    removed: list[str] = []
    if role_ids is not None:
        added, removed = await set_user_roles(db, admin, user, role_ids)
        if added:
            await notify(db, user, "roles_changed", "Your access changed", f"You've been given: {', '.join(added)}. Open your dashboard to see the new panel.", "/app")
    for k, v in changes.items():
        if k == "status":
            if user.status == UserStatus.pending and v == "active":
                user.email_verified_at = user.email_verified_at or now()
            user.status = UserStatus(v)
        else:
            setattr(user, k, v)
    # a new sign-in email or a suspension takes effect now; role changes apply on the next request anyway
    if "email" in changes or changes.get("status") == "suspended":
        await revoke_user_sessions(db, user.id)
    detail = {"changes": changes, "before": before}
    if added or removed:
        detail["roles_added"], detail["roles_removed"] = added, removed
    await audit(db, "admin.user_updated", admin, "user", user.id, detail, request)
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


class SetPasswordIn(BaseModel):
    password: str | None = Field(default=None, max_length=128)  # empty: generate a temporary one


@router.post("/users/{user_id}/password", response_model=AdminUserCreated)
async def set_password(user_id: uuid.UUID, body: SetPasswordIn, request: Request, db: DB, admin: AdminUser) -> AdminUserCreated:
    """Give someone a new password (typed, or a temporary one shown once).
    They're signed out everywhere so only the new password works."""
    user = await _get(db, user_id)
    if user.is_super_admin and not admin.is_super_admin:
        raise ApiError(403, "forbidden", "Only a super admin can change a super admin's password.")
    temp = None
    if body.password:
        await check_password(db, body.password)
        password = body.password
    else:
        password = temp = secrets.token_urlsafe(12)
    user.password_hash = hash_password(password)
    user.failed_logins = 0
    user.locked_until = None
    n = 0 if user.id == admin.id else await revoke_user_sessions(db, user.id)
    await audit(db, "admin.password_set", admin, "user", user.id, {"generated": temp is not None, "signed_out": n}, request)
    await db.commit()
    return AdminUserCreated(user=await admin_user_out(db, user), temporary_password=temp)


@router.delete("/users/{user_id}", response_model=Message)
async def close_account(user_id: uuid.UUID, request: Request, db: DB, admin: AdminUser) -> Message:
    user = await _get(db, user_id)
    if user.id == admin.id:
        raise ApiError(400, "self_lockout", "You can't close your own account here.")
    if user.is_super_admin:
        if not admin.is_super_admin:
            raise ApiError(403, "forbidden", "Only a super admin can close a super admin's account.")
        if await active_super_admins(db) <= 1:
            raise ApiError(400, "last_super_admin", "This is the last super admin.")
    await revoke_user_sessions(db, user.id)
    # keep the row for orders, payments and the audit trail; clear personal data
    tag = user.id.hex[:12]
    old_email = user.email
    user.status = UserStatus.deleted
    user.name = "Closed account"
    user.email = f"closed-{tag}@deleted.invalid"
    user.phone = None
    user.password_hash = None
    await db.execute(UserAccessRole.__table__.delete().where(UserAccessRole.user_id == user.id))
    await audit(db, "admin.user_closed", admin, "user", user.id, {"email": old_email}, request)
    await db.commit()
    return Message(message="Account closed and personal details removed.")


def audit_query(action: str | None, user_id: uuid.UUID | None, q: str = ""):  # noqa: ANN201
    """Audit entries with the actor's name; shared by the page and the CSV export."""
    stmt = select(AuditLog, User.name).outerjoin(User, User.id == AuditLog.actor_id)
    if action:
        stmt = stmt.where(AuditLog.action.like(f"{action}%"))
    if user_id:
        stmt = stmt.where(or_(AuditLog.actor_id == user_id, AuditLog.target_id == str(user_id)))
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(like), User.email.ilike(like), AuditLog.action.ilike(like), AuditLog.target_id.ilike(like), func.host(AuditLog.ip).like(like)))
    return stmt


@router.get("/audit-log", response_model=Page[AuditOut])
async def audit_log(
    db: DB,
    _: AuditReader,
    action: str | None = Query(default=None, max_length=60),
    user_id: uuid.UUID | None = None,
    q: str = Query(default="", max_length=100),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=50, ge=1, le=200),
) -> Page[AuditOut]:
    stmt = audit_query(action, user_id, q)
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = (await db.execute(stmt.order_by(AuditLog.created_at.desc()).offset((page - 1) * size).limit(size))).all()
    items = [AuditOut.model_validate(a).model_copy(update={"actor_name": name}) for a, name in rows]
    return Page(items=items, total=total, page=page, size=size)
