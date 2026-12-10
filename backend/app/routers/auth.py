"""Sign-up, email verification, login, refresh, logout, password reset,
Google / Apple sign-in and session management.

Everyone signs in the same way (email or mobile number, and password) and
lands on the student dashboard. Roles given in the admin panel add the
mentor and/or admin panels; the first super admin comes from
`python -m app.cli create-admin` or INIT_ADMIN_* in backend/.env.

Tokens travel in httpOnly cookies (see services/auth.py). Every response that
signs someone in returns the user, so the client doesn't need a second call.
"""

import uuid
from datetime import timedelta
from typing import Literal

import jwt
from fastapi import APIRouter, Request, Response, status
from sqlalchemy import func, select

from app.core.config import settings
from app.core.errors import ApiError, not_found
from app.core.mail import send_code
from app.core.security import burn_time, hash_password, needs_rehash, now, sha256, verify_password
from app.deps import DB, CurrentUser
from app.models import AuthSession, SocialAccount, User, UserStatus
from app.schemas import (
    ForgotIn,
    LoginIn,
    Message,
    OAuthIn,
    ResendIn,
    ResetIn,
    SessionOut,
    SignupIn,
    SignupOut,
    UserOut,
    VerifyIn,
    clean_phone,
)
from app.services.auth import (
    REFRESH_COOKIE,
    audit,
    check_otp,
    clear_auth_cookies,
    create_otp,
    enforce_device_limit,
    issue_session,
    revoke_user_sessions,
    set_auth_cookies,
)
from app.services.integrations import get_google_config
from app.services.notify import notify
from app.services.platform import check_password, security_policy
from app.services.users import user_out

router = APIRouter(prefix="/auth", tags=["auth"])


async def by_email(db: DB, email: str) -> User | None:
    return await db.scalar(select(User).where(func.lower(User.email) == email.lower()))


async def by_identifier(db: DB, identifier: str) -> User | None:
    ident = identifier.strip()
    if "@" in ident:
        return await by_email(db, ident)
    try:
        phone = clean_phone(ident)
    except ValueError:
        return None
    return await db.scalar(select(User).where(User.phone == phone))


async def sign_in(db: DB, user: User, request: Request, response: Response, action: str, remember: bool = True) -> UserOut:
    user.failed_logins = 0
    user.locked_until = None
    user.last_login_at = now()
    access, refresh, session = await issue_session(db, user, request, remember=remember)
    await enforce_device_limit(db, user, session.id)
    await audit(db, action, user, "user", user.id, {"remember": remember}, request)
    await db.commit()
    set_auth_cookies(response, access, refresh, remember)
    return await user_out(db, user)


def mask_email(email: str) -> str:
    name, _, domain = email.partition("@")
    return f"{name[:2]}{'•' * max(1, len(name) - 2)}@{domain}"


def dev(code: str | None) -> str | None:
    """Codes are only echoed back in development, where there's no SMTP."""
    return code if settings.is_dev else None


# ---------- sign-up and verification ----------
@router.post("/signup", response_model=SignupOut, status_code=status.HTTP_201_CREATED)
async def signup(body: SignupIn, request: Request, db: DB) -> SignupOut:
    existing = await by_email(db, body.email)
    if existing and existing.status != UserStatus.pending:
        raise ApiError(409, "email_taken", "An account with this email already exists. Log in instead.")
    if body.phone:
        owner = await db.scalar(select(User).where(User.phone == body.phone))
        if owner and (not existing or owner.id != existing.id):
            raise ApiError(409, "phone_taken", "This mobile number is already used by another account.")

    await check_password(db, body.password)
    # an unverified sign-up can be repeated: the newest details win
    user = existing or User(email=body.email.lower(), status=UserStatus.pending, org="Independent")
    user.name = body.name
    user.phone = body.phone
    user.occupation = body.occupation
    user.lang = body.lang
    user.password_hash = hash_password(body.password)
    if not existing:
        db.add(user)
    await db.flush()
    try:
        code: str | None = await create_otp(db, user, "verify")
    except ApiError:
        code = None  # a code was sent moments ago; it still works
    await audit(db, "auth.signup", user, "user", user.id, request=request)
    await db.commit()
    if code:
        await send_code(user.email, code, "verify")
    return SignupOut(email=user.email, dev_code=dev(code))


@router.post("/verify-email", response_model=UserOut)
async def verify_email(body: VerifyIn, request: Request, response: Response, db: DB) -> UserOut:
    user = await by_email(db, body.email)
    if not user or user.status == UserStatus.deleted:
        raise ApiError(400, "code_invalid", "That code isn't right.")
    if user.status == UserStatus.suspended:
        raise ApiError(403, "account_suspended", "This account is suspended. Contact the academy.")
    await check_otp(db, user, "verify", body.code)
    if user.email_verified_at is None:
        user.email_verified_at = now()
    first = user.status == UserStatus.pending
    if first:
        user.status = UserStatus.active
        await notify(db, user, "welcome", "Welcome to AI Academy", f"Hi {user.name.split()[0]}, your account is ready. Pick a plan to start learning, or browse the book stall any time.", "/app")
    return await sign_in(db, user, request, response, "auth.verified")


@router.post("/resend-code", response_model=Message)
async def resend_code(body: ResendIn, db: DB) -> Message:
    user = await by_email(db, body.email)
    ok = Message(message="If the account exists, a new code is on its way.")
    if not user or user.status in (UserStatus.deleted, UserStatus.suspended):
        return ok
    if body.purpose == "verify" and user.status != UserStatus.pending:
        return ok
    code = await create_otp(db, user, body.purpose)
    await db.commit()
    await send_code(user.email, code, body.purpose)
    return Message(message=ok.message, dev_code=dev(code))


# ---------- login, refresh, logout ----------
@router.post("/login", response_model=UserOut)
async def login(body: LoginIn, request: Request, response: Response, db: DB) -> UserOut:
    user = await by_identifier(db, body.identifier)
    invalid = ApiError(401, "invalid_credentials", "That email, mobile number or password isn't right.")
    if not user or user.status == UserStatus.deleted:
        burn_time()
        raise invalid
    if user.locked_until and user.locked_until > now():
        mins = max(1, int((user.locked_until - now()).total_seconds() // 60) + 1)
        raise ApiError(423, "account_locked", f"Too many wrong passwords. Try again in {mins} minutes, or reset your password.")
    pol = await security_policy(db)
    if not verify_password(body.password, user.password_hash):
        user.failed_logins += 1
        if user.failed_logins >= int(pol["max_failed_logins"]):
            user.locked_until = now() + timedelta(minutes=int(pol["lockout_minutes"]))
            user.failed_logins = 0
            await audit(db, "auth.locked", user, "user", user.id, request=request)
        await db.commit()
        raise invalid
    if user.status == UserStatus.suspended:
        raise ApiError(403, "account_suspended", "This account is suspended. Contact the academy.")
    if user.status == UserStatus.pending:
        try:
            code: str | None = await create_otp(db, user, "verify")
            await db.commit()
            await send_code(user.email, code, "verify")
        except ApiError:
            code = None
        raise ApiError(403, "email_unverified", "Verify your email first. We've sent you a code.", email=user.email, dev_code=dev(code))
    if pol["staff_login_code"] and (user.has_admin_panel or user.has_mentor_panel):
        # two-step for staff: the password was right, now the emailed code
        if not body.code:
            try:
                code: str | None = await create_otp(db, user, "login")
                await db.commit()
                await send_code(user.email, code, "login")
            except ApiError as e:
                if e.detail.get("code") != "code_cooldown":  # type: ignore[union-attr]
                    raise
                code = None  # one was sent moments ago; it still works
            raise ApiError(401, "code_required", "We've emailed you a 6-digit code. Enter it to finish logging in.", email=mask_email(user.email), dev_code=dev(code))
        await check_otp(db, user, "login", body.code)
    if user.password_hash and needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)
    return await sign_in(db, user, request, response, "auth.login", remember=body.remember)


@router.post("/refresh", response_model=UserOut)
async def refresh(request: Request, response: Response, db: DB) -> UserOut:
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise ApiError(401, "not_authenticated", "Please log in.")
    session = await db.scalar(select(AuthSession).where(AuthSession.token_hash == sha256(token)).with_for_update())
    if not session:
        clear_auth_cookies(response)
        raise ApiError(401, "not_authenticated", "Please log in.")
    if session.revoked_at:
        # Two tabs refreshing at once: the other one won moments ago, and its
        # new cookies are already in the browser. Just retry the request.
        if session.replaced_by and (now() - session.revoked_at).total_seconds() < 20:
            raise ApiError(409, "refresh_race", "Session was just refreshed. Retry.")
        # An old token came back: it was probably stolen. End the whole family.
        await db.execute(
            AuthSession.__table__.update().where(AuthSession.family_id == session.family_id, AuthSession.revoked_at.is_(None)).values(revoked_at=now())
        )
        await audit(db, "auth.refresh_reuse", None, "user", session.user_id, request=request)
        await db.commit()
        clear_auth_cookies(response)
        raise ApiError(401, "session_revoked", "Your session ended. Please log in again.")
    user = await db.get(User, session.user_id)
    if session.expires_at < now() or not user or user.status != UserStatus.active:
        clear_auth_cookies(response)
        raise ApiError(401, "not_authenticated", "Please log in.")
    access, new_refresh, new_session = await issue_session(db, user, request, family_id=session.family_id, remember=session.remember)
    if not session.remember:  # a short sign-in doesn't stretch as it refreshes
        new_session.expires_at = session.expires_at
    session.revoked_at = now()
    session.replaced_by = new_session.id
    await db.commit()
    set_auth_cookies(response, access, new_refresh, session.remember)
    return await user_out(db, user)


@router.post("/logout", response_model=Message)
async def logout(request: Request, response: Response, db: DB) -> Message:
    token = request.cookies.get(REFRESH_COOKIE)
    if token:
        session = await db.scalar(select(AuthSession).where(AuthSession.token_hash == sha256(token)))
        if session and not session.revoked_at:
            session.revoked_at = now()
            await audit(db, "auth.logout", None, "user", session.user_id, request=request)
            await db.commit()
    clear_auth_cookies(response)
    return Message(message="Logged out.")


# ---------- password reset ----------
@router.post("/forgot-password", response_model=Message, status_code=status.HTTP_202_ACCEPTED)
async def forgot_password(body: ForgotIn, db: DB) -> Message:
    # the same answer either way, so this can't be used to find accounts
    ok = Message(message="If an account uses this email, we've sent a reset code.")
    user = await by_email(db, body.email)
    if not user or user.status in (UserStatus.deleted, UserStatus.suspended):
        return ok
    try:
        code = await create_otp(db, user, "reset")
    except ApiError:
        return ok
    await db.commit()
    await send_code(user.email, code, "reset")
    return Message(message=ok.message, dev_code=dev(code))


@router.post("/reset-password", response_model=Message)
async def reset_password(body: ResetIn, request: Request, db: DB) -> Message:
    user = await by_email(db, body.email)
    if not user or user.status in (UserStatus.deleted, UserStatus.suspended):
        raise ApiError(400, "code_invalid", "That code isn't right.")
    await check_password(db, body.password)
    await check_otp(db, user, "reset", body.code)
    user.password_hash = hash_password(body.password)
    user.failed_logins = 0
    user.locked_until = None
    # the code proved they own the email
    if user.email_verified_at is None:
        user.email_verified_at = now()
    if user.status == UserStatus.pending:
        user.status = UserStatus.active
    await revoke_user_sessions(db, user.id)
    await audit(db, "auth.password_reset", user, "user", user.id, request=request)
    await notify(db, user, "password_changed", "Your password was reset", "Your AI Academy password was just reset and every device was signed out. If this wasn't you, reset it again and contact the academy.", "/app/settings")
    await db.commit()
    return Message(message="Password changed. Log in with your new password.")


# ---------- Google and Apple ----------
@router.get("/providers")
async def providers(db: DB) -> dict:
    """Which one-tap sign-ins are configured. The login page shows only these."""
    google = await get_google_config(db)
    return {
        "google": {"client_id": google.client_id} if google.enabled else None,
        "apple": {"client_id": settings.APPLE_CLIENT_ID, "redirect_uri": settings.APPLE_REDIRECT_URI}
        if settings.APPLE_CLIENT_ID and settings.APPLE_REDIRECT_URI
        else None,
    }


PROVIDERS = {
    "google": {"jwks": "https://www.googleapis.com/oauth2/v3/certs", "issuers": ["https://accounts.google.com", "accounts.google.com"]},
    "apple": {"jwks": "https://appleid.apple.com/auth/keys", "issuers": ["https://appleid.apple.com"]},
}
_jwks: dict[str, jwt.PyJWKClient] = {}


async def verify_id_token(db: DB, provider: str, token: str) -> dict:
    if provider == "google":
        google = await get_google_config(db)
        audience = google.client_id if google.enabled else ""
    else:
        audience = settings.APPLE_CLIENT_ID
    if not audience:
        raise ApiError(503, "provider_not_configured", f"{provider.title()} sign-in isn't set up on this server yet.")
    cfg = PROVIDERS[provider]
    client = _jwks.setdefault(provider, jwt.PyJWKClient(cfg["jwks"], cache_keys=True))
    try:
        key = client.get_signing_key_from_jwt(token)
        claims = jwt.decode(token, key.key, algorithms=["RS256", "ES256"], audience=audience, issuer=cfg["issuers"])
    except jwt.PyJWTError:
        raise ApiError(401, "invalid_token", f"{provider.title()} sign-in failed. Try again.") from None
    if not claims.get("email") or str(claims.get("email_verified", "false")).lower() not in ("true", "1"):
        raise ApiError(400, "email_unverified", f"Your {provider.title()} account has no verified email.")
    return claims


async def social_sign_in(db: DB, provider: str, subject: str, email: str, name: str, request: Request, response: Response) -> UserOut:
    link = await db.scalar(select(SocialAccount).where(SocialAccount.provider == provider, SocialAccount.subject == subject))
    user = await db.get(User, link.user_id) if link else await by_email(db, email)
    if user and user.status == UserStatus.suspended:
        raise ApiError(403, "account_suspended", "This account is suspended. Contact the academy.")
    if user and user.status == UserStatus.deleted:
        raise ApiError(403, "account_closed", "This account was closed.")
    if not user:
        user = User(email=email.lower(), name=name or email.split("@")[0], status=UserStatus.active, email_verified_at=now())
        db.add(user)
        await db.flush()
        await audit(db, "auth.signup", user, "user", user.id, {"provider": provider}, request)
    elif user.status == UserStatus.pending:
        # the provider vouches for the email
        user.status = UserStatus.active
        user.email_verified_at = user.email_verified_at or now()
    if not link:
        db.add(SocialAccount(user_id=user.id, provider=provider, subject=subject, email=email.lower()))
    return await sign_in(db, user, request, response, f"auth.login_{provider}")


@router.post("/oauth/{provider}", response_model=UserOut)
async def oauth(provider: Literal["google", "apple"], body: OAuthIn, request: Request, response: Response, db: DB) -> UserOut:
    claims = await verify_id_token(db, provider, body.id_token)
    name = claims.get("name") or body.name or ""
    return await social_sign_in(db, provider, str(claims["sub"]), str(claims["email"]), name, request, response)


# ---------- my sessions ----------
@router.get("/sessions", response_model=list[SessionOut])
async def my_sessions(request: Request, user: CurrentUser, db: DB) -> list[SessionOut]:
    rows = (
        await db.scalars(
            select(AuthSession)
            .where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None), AuthSession.expires_at > now())
            .order_by(AuthSession.last_used_at.desc().nullslast())
        )
    ).all()
    current = getattr(request.state, "session_id", None)
    return [SessionOut.model_validate(s).model_copy(update={"current": s.id == current}) for s in rows]


@router.delete("/sessions/{session_id}", response_model=Message)
async def end_session(session_id: uuid.UUID, request: Request, user: CurrentUser, db: DB) -> Message:
    session = await db.get(AuthSession, session_id)
    if not session or session.user_id != user.id:
        raise not_found("Session not found.")
    if not session.revoked_at:
        session.revoked_at = now()
        await audit(db, "auth.session_ended", user, "session", session.id, request=request)
        await db.commit()
    return Message(message="Signed out on that device.")
