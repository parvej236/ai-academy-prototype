"""Sessions, cookies, one-time codes, plans and the audit log."""

import uuid
from datetime import timedelta

from fastapi import Request, Response
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import ApiError
from app.core.security import create_access_token, new_otp, new_refresh_token, now, otp_hash, same, sha256
from app.models import AuditLog, AuthSession, OtpCode, Role, Subscription, User

ACCESS_COOKIE = "aia_access"
REFRESH_COOKIE = "aia_refresh"
# Not a credential: a readable flag so the frontend knows a session may exist
# and skips the session check (and its 401s) for visitors who never signed in.
HINT_COOKIE = "aia_hint"
REFRESH_PATH = "/api/v1/auth"


def client_ip(request: Request) -> str | None:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else None


async def issue_session(db: AsyncSession, user: User, request: Request, family_id: uuid.UUID | None = None) -> tuple[str, str, AuthSession]:
    refresh = new_refresh_token()
    session = AuthSession(
        user_id=user.id,
        family_id=family_id or uuid.uuid4(),
        token_hash=sha256(refresh),
        user_agent=(request.headers.get("user-agent") or "")[:300] or None,
        ip=client_ip(request),
        expires_at=now() + timedelta(days=settings.REFRESH_TOKEN_DAYS),
        last_used_at=now(),
    )
    db.add(session)
    await db.flush()
    access = create_access_token(user.id, user.role.value, session.id)
    return access, refresh, session


def set_auth_cookies(response: Response, access: str, refresh: str) -> None:
    common = {"httponly": True, "secure": settings.COOKIE_SECURE, "samesite": "lax"}
    response.set_cookie(ACCESS_COOKIE, access, max_age=settings.ACCESS_TOKEN_MINUTES * 60, path="/", **common)
    response.set_cookie(REFRESH_COOKIE, refresh, max_age=settings.REFRESH_TOKEN_DAYS * 86400, path=REFRESH_PATH, **common)
    response.set_cookie(HINT_COOKIE, "1", max_age=settings.REFRESH_TOKEN_DAYS * 86400, path="/", httponly=False, secure=settings.COOKIE_SECURE, samesite="lax")


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path=REFRESH_PATH)
    response.delete_cookie(HINT_COOKIE, path="/")


async def revoke_user_sessions(db: AsyncSession, user_id: uuid.UUID, except_id: uuid.UUID | None = None) -> int:
    q = update(AuthSession).where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
    if except_id:
        q = q.where(AuthSession.id != except_id)
    res = await db.execute(q.values(revoked_at=now()))
    return res.rowcount or 0


async def create_otp(db: AsyncSession, user: User, purpose: str) -> str:
    """New code for the user; older unused codes for the same purpose stop working."""
    last = await db.scalar(
        select(OtpCode).where(OtpCode.user_id == user.id, OtpCode.purpose == purpose).order_by(OtpCode.created_at.desc()).limit(1)
    )
    if last and (now() - last.created_at).total_seconds() < settings.OTP_RESEND_SECONDS:
        wait = settings.OTP_RESEND_SECONDS - int((now() - last.created_at).total_seconds())
        raise ApiError(429, "code_cooldown", f"Wait {wait} seconds before asking for a new code.", retry_after=wait)
    await db.execute(
        update(OtpCode).where(OtpCode.user_id == user.id, OtpCode.purpose == purpose, OtpCode.consumed_at.is_(None)).values(consumed_at=now())
    )
    code = new_otp()
    db.add(OtpCode(user_id=user.id, purpose=purpose, code_hash=otp_hash(code, purpose, user.id), expires_at=now() + timedelta(minutes=settings.OTP_MINUTES)))
    await db.flush()
    return code


async def check_otp(db: AsyncSession, user: User, purpose: str, code: str) -> None:
    otp = await db.scalar(
        select(OtpCode)
        .where(OtpCode.user_id == user.id, OtpCode.purpose == purpose, OtpCode.consumed_at.is_(None))
        .order_by(OtpCode.created_at.desc())
        .limit(1)
        .with_for_update()
    )
    if not otp or otp.expires_at < now():
        raise ApiError(400, "code_expired", "This code has expired. Ask for a new one.")
    if otp.attempts >= settings.OTP_MAX_ATTEMPTS:
        raise ApiError(429, "code_locked", "Too many wrong attempts. Ask for a new code.")
    if not same(otp.code_hash, otp_hash(code, purpose, user.id)):
        otp.attempts += 1
        await db.commit()
        left = settings.OTP_MAX_ATTEMPTS - otp.attempts
        raise ApiError(400, "code_invalid", f"That code isn't right. {left} attempts left." if left else "Too many wrong attempts. Ask for a new code.")
    otp.consumed_at = now()


async def active_subscription(db: AsyncSession, user_id: uuid.UUID) -> Subscription | None:
    return await db.scalar(
        select(Subscription)
        .where(Subscription.user_id == user_id, Subscription.status.in_(("active", "cancelled")), Subscription.current_period_end > now())
        .order_by(Subscription.current_period_end.desc())
        .limit(1)
    )


async def plan_of(db: AsyncSession, user: User) -> str:
    sub = await active_subscription(db, user.id)
    return sub.plan_id if sub else "none"


def has_full_access(user: User, plan: str) -> bool:
    """Staff can open everything; students need a plan."""
    return user.role in (Role.admin, Role.mentor) or plan != "none"


async def audit(
    db: AsyncSession,
    action: str,
    actor: User | None = None,
    target_type: str | None = None,
    target_id: object = None,
    detail: dict | None = None,
    request: Request | None = None,
) -> None:
    db.add(
        AuditLog(
            actor_id=actor.id if actor else None,
            action=action,
            target_type=target_type,
            target_id=str(target_id) if target_id is not None else None,
            detail=detail or {},
            ip=client_ip(request) if request else None,
        )
    )
