"""Turning user rows into API shapes."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuthSession, BookOrder, Enrolment, SocialAccount, User
from app.schemas import AdminUserDetail, AdminUserOut, RoleBrief, UserOut
from app.services.auth import active_subscription, plan_of
from app.core.security import now


def _base(user: User, plan: str) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "phone": user.phone,
        "org": user.org,
        "work_group": user.work_group,
        "occupation": user.occupation,
        "lang": user.lang,
        "status": user.status.value,
        "email_verified": user.email_verified_at is not None,
        "plan": plan,
        "created_at": user.created_at,
        "roles": [RoleBrief.model_validate(r) for r in user.roles],
        "permissions": sorted(user.permissions),
        "is_super_admin": user.is_super_admin,
        "panels": ["student"] + (["mentor"] if user.has_mentor_panel else []) + (["admin"] if user.has_admin_panel else []),
    }


async def user_out(db: AsyncSession, user: User) -> UserOut:
    return UserOut(**_base(user, await plan_of(db, user)))


async def admin_user_out(db: AsyncSession, user: User, plan: str | None = None) -> AdminUserOut:
    providers = (await db.scalars(select(SocialAccount.provider).where(SocialAccount.user_id == user.id))).all()
    return AdminUserOut(
        **_base(user, plan if plan is not None else await plan_of(db, user)),
        last_login_at=user.last_login_at,
        locked_until=user.locked_until if user.locked_until and user.locked_until > now() else None,
        failed_logins=user.failed_logins,
        providers=list(providers),
    )


async def admin_user_detail(db: AsyncSession, user: User) -> AdminUserDetail:
    base = await admin_user_out(db, user)
    sessions = await db.scalar(
        select(func.count()).select_from(AuthSession).where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None), AuthSession.expires_at > now())
    )
    enrol = await db.scalar(select(func.count()).select_from(Enrolment).where(Enrolment.user_id == user.id))
    orders = await db.scalar(select(func.count()).select_from(BookOrder).where(BookOrder.user_id == user.id))
    sub = await active_subscription(db, user.id)
    return AdminUserDetail(
        **base.model_dump(),
        active_sessions=sessions or 0,
        enrolments=enrol or 0,
        orders=orders or 0,
        subscription_end=sub.current_period_end if sub else None,
    )
