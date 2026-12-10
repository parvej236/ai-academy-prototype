"""Request dependencies: the signed-in user, permissions and plan checks."""

from collections.abc import Callable, Coroutine
from typing import Annotated, Any

import jwt
from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.core.security import decode_access_token, now
from app.db import get_db
from app.core.permissions import MENTOR_PANEL
from app.models import AuthSession, User, UserStatus
from app.services.auth import ACCESS_COOKIE, client_ip, has_full_access, plan_of
from app.services.platform import ip_allowed, security_policy

DB = Annotated[AsyncSession, Depends(get_db)]


def _token(request: Request) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return request.cookies.get(ACCESS_COOKIE)


async def optional_user(request: Request, db: DB) -> User | None:
    token = _token(request)
    if not token:
        return None
    try:
        data = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        # public routes treat this as signed out; routes that need a user
        # answer token_expired so the client refreshes and retries
        request.state.token_expired = True
        return None
    except jwt.InvalidTokenError:
        return None
    # the session must still be live: logging out or an admin revoking it ends access at once
    row = (
        await db.execute(
            select(User, AuthSession)
            .join(AuthSession, AuthSession.user_id == User.id)
            .where(User.id == data["sub"], AuthSession.id == data["sid"])
        )
    ).first()
    if not row:
        return None
    user, session = row
    if session.revoked_at or session.expires_at < now():
        return None
    if user.status != UserStatus.active:
        raise ApiError(403, "account_inactive", "This account is not active.")
    request.state.session_id = session.id
    return user


async def current_user(request: Request, user: Annotated[User | None, Depends(optional_user)]) -> User:
    if not user:
        if getattr(request.state, "token_expired", False):
            raise ApiError(401, "token_expired", "Your session expired.")
        raise ApiError(401, "not_authenticated", "Please log in.")
    return user


CurrentUser = Annotated[User, Depends(current_user)]
OptionalUser = Annotated[User | None, Depends(optional_user)]


def require(*perms: str) -> Callable[..., Coroutine[Any, Any, User]]:
    """The user needs at least one of these permissions."""

    async def dep(request: Request, user: CurrentUser, db: DB) -> User:
        if not user.can(*perms):
            raise ApiError(403, "forbidden", "You don't have access to this.")
        # the admin IP allow-list (Admin → Security); mentors teaching through
        # their own panel aren't admin access and aren't limited
        if not (MENTOR_PANEL in perms and user.can(MENTOR_PANEL)):
            ranges = (await security_policy(db))["admin_ip_allowlist"]
            if ranges and not ip_allowed(client_ip(request), ranges):
                raise ApiError(403, "ip_blocked", "The admin panel can't be used from this network. Ask a super admin to add it in Security.")
        return user

    return dep


def Perm(*perms: str) -> Any:  # noqa: N802 - reads like a type in signatures
    """`admin: Perm("books")` in a route signature."""
    return Annotated[User, Depends(require(*perms))]


async def super_admin(user: CurrentUser) -> User:
    if not user.is_super_admin:
        raise ApiError(403, "forbidden", "Only a super admin can do this.")
    return user


SuperAdmin = Annotated[User, Depends(super_admin)]
# people who work on course content: course managers, and mentors teaching a course
CourseStaff = Annotated[User, Depends(require("courses", MENTOR_PANEL))]


async def paid_user(user: CurrentUser, db: DB) -> User:
    """Courses, live classes and the community come with a plan. Books don't."""
    if not has_full_access(user, await plan_of(db, user)):
        raise ApiError(402, "plan_required", "Choose a plan to use this feature.")
    return user


PaidUser = Annotated[User, Depends(paid_user)]
