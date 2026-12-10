"""The signed-in user's own account."""

from fastapi import APIRouter, Request
from sqlalchemy import select

from app.core.errors import ApiError
from app.core.security import hash_password, verify_password
from app.deps import DB, CurrentUser
from app.models import User
from app.schemas import Message, PasswordChangeIn, UserOut, UserUpdateIn
from app.services.notify import notify
from app.services.platform import check_password
from app.services.auth import audit, revoke_user_sessions
from app.services.users import user_out

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser, db: DB) -> UserOut:
    return await user_out(db, user)


@router.patch("/me", response_model=UserOut)
async def update_me(body: UserUpdateIn, request: Request, user: CurrentUser, db: DB) -> UserOut:
    changes = body.model_dump(exclude_unset=True)
    if "phone" in changes and changes["phone"]:
        owner = await db.scalar(select(User).where(User.phone == changes["phone"], User.id != user.id))
        if owner:
            raise ApiError(409, "phone_taken", "This mobile number is already used by another account.")
    for k, v in changes.items():
        if k == "name" and v:
            v = " ".join(v.split())
        setattr(user, k, v)
    await audit(db, "user.profile_updated", user, "user", user.id, {"fields": sorted(changes)}, request)
    await db.commit()
    return await user_out(db, user)


@router.post("/me/password", response_model=Message)
async def change_password(body: PasswordChangeIn, request: Request, user: CurrentUser, db: DB) -> Message:
    # accounts made with Google or Apple have no password yet; they set one through reset
    if not verify_password(body.current_password, user.password_hash):
        raise ApiError(400, "wrong_password", "Your current password isn't right.")
    await check_password(db, body.new_password, "new_password")
    user.password_hash = hash_password(body.new_password)
    # other devices are signed out; this one stays
    ended = await revoke_user_sessions(db, user.id, except_id=getattr(request.state, "session_id", None))
    await audit(db, "user.password_changed", user, "user", user.id, {"other_sessions_ended": ended}, request)
    await notify(db, user, "password_changed", "Your password was changed", "Your AI Academy password was just changed and your other devices were signed out. If this wasn't you, reset your password now.", "/app/settings")
    await db.commit()
    return Message(message="Password changed. Other devices were signed out.")
