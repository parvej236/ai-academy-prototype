"""Request dependencies: the signed-in user, roles and plan checks."""

from collections.abc import Callable, Coroutine
from typing import Annotated, Any

import jwt
from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.core.security import decode_access_token, now
from app.db import get_db
from app.models import AuthSession, Role, User, UserStatus
from app.services.auth import ACCESS_COOKIE, has_full_access, plan_of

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


def require_roles(*roles: Role) -> Callable[..., Coroutine[Any, Any, User]]:
    async def dep(user: CurrentUser) -> User:
        if user.role not in roles:
            raise ApiError(403, "forbidden", "You don't have access to this.")
        return user

    return dep


AdminUser = Annotated[User, Depends(require_roles(Role.admin))]
StaffUser = Annotated[User, Depends(require_roles(Role.admin, Role.mentor))]


async def paid_user(user: CurrentUser, db: DB) -> User:
    """Courses, live classes and the community come with a plan. Books don't."""
    if not has_full_access(user, await plan_of(db, user)):
        raise ApiError(402, "plan_required", "Choose a plan to use this feature.")
    return user


PaidUser = Annotated[User, Depends(paid_user)]
