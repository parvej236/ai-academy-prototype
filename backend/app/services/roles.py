"""Roles: the built-in ones, who may grant what, and staff lookups.

Rules that stop anyone from giving themselves (or others) more than they have:
- Only a super admin can grant or remove the Super admin role, or edit a role
  that grants everything.
- Otherwise you can only grant a role, or put a permission in a role, that
  you hold yourself.
- There is always at least one active super admin.
"""

import uuid

from sqlalchemy import exists, func, select
from sqlalchemy.dialects.postgresql import array
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.core.permissions import ALL, MENTOR_KEY, MENTOR_PANEL, SUPER_ADMIN_KEY, expand
from app.models import AccessRole, User, UserAccessRole, UserStatus

SYSTEM_ROLES = [
    (SUPER_ADMIN_KEY, "Super admin", "Full access to everything, including roles and other super admins.", [ALL]),
    (MENTOR_KEY, "Mentor", "Opens the mentor panel. Mentors can teach the courses they're assigned to.", [MENTOR_PANEL]),
]


async def ensure_system_roles(db: AsyncSession) -> None:
    for key, name, about, perms in SYSTEM_ROLES:
        if not await db.scalar(select(AccessRole.id).where(AccessRole.key == key)):
            db.add(AccessRole(key=key, name=name, description=about, permissions=perms, system=True))
    await db.flush()


async def role_by_key(db: AsyncSession, key: str) -> AccessRole:
    role = await db.scalar(select(AccessRole).where(AccessRole.key == key))
    if not role:
        await ensure_system_roles(db)
        role = await db.scalar(select(AccessRole).where(AccessRole.key == key))
    assert role
    return role


def is_super_role(role: AccessRole) -> bool:
    return role.key == SUPER_ADMIN_KEY or ALL in (role.permissions or [])


def check_can_grant(actor: User, roles: list[AccessRole]) -> None:
    if actor.is_super_admin:
        return
    mine = actor.permissions
    for r in roles:
        if is_super_role(r):
            raise ApiError(403, "forbidden", "Only a super admin can give someone the Super admin role.")
        missing = expand(set(r.permissions or [])) - mine
        if missing:
            raise ApiError(403, "forbidden", f"You can't give the “{r.name}” role: it includes access you don't have yourself.")


def check_can_set_permissions(actor: User, perms: set[str]) -> None:
    if actor.is_super_admin:
        return
    if ALL in perms:
        raise ApiError(403, "forbidden", "Only a super admin can make a role with full access.")
    if perms - actor.permissions:
        raise ApiError(403, "forbidden", "You can only include permissions you have yourself.")


async def active_super_admins(db: AsyncSession) -> int:
    stmt = (
        select(func.count(func.distinct(User.id)))
        .join(UserAccessRole, UserAccessRole.user_id == User.id)
        .join(AccessRole, AccessRole.id == UserAccessRole.role_id)
        .where(User.status == UserStatus.active, (AccessRole.key == SUPER_ADMIN_KEY) | AccessRole.permissions.contains([ALL]))
    )
    return await db.scalar(stmt) or 0


async def set_user_roles(db: AsyncSession, actor: User, user: User, role_ids: list[uuid.UUID]) -> tuple[list[str], list[str]]:
    """Replace a user's roles. Returns (added, removed) role names."""
    wanted = list((await db.scalars(select(AccessRole).where(AccessRole.id.in_(role_ids)))).all()) if role_ids else []
    if len(wanted) != len(set(role_ids)):
        raise ApiError(422, "validation_error", "One of those roles doesn't exist.", fields={"role_ids": "Pick roles from the list."})
    current = {r.id: r for r in user.roles}
    wanted_ids = {r.id for r in wanted}
    added = [r for r in wanted if r.id not in current]
    removed = [r for rid, r in current.items() if rid not in wanted_ids]
    check_can_grant(actor, added + removed)
    if any(is_super_role(r) for r in removed) and user.status == UserStatus.active:
        still_super = any(is_super_role(r) for r in wanted)
        if not still_super and await active_super_admins(db) <= 1:
            raise ApiError(400, "last_super_admin", "This is the last super admin. Make someone else a super admin first.")
    if user.id == actor.id and any(is_super_role(r) for r in removed):
        raise ApiError(400, "self_lockout", "You can't remove your own Super admin role.")
    for r in removed:
        await db.execute(UserAccessRole.__table__.delete().where(UserAccessRole.user_id == user.id, UserAccessRole.role_id == r.id))
    for r in added:
        db.add(UserAccessRole(user_id=user.id, role_id=r.id, granted_by=actor.id))
    await db.flush()
    await db.refresh(user, ["roles"])
    return [r.name for r in added], [r.name for r in removed]


async def grant(db: AsyncSession, user: User, key: str, by: User | None = None) -> None:
    """Give a role without permission checks (bootstrap, CLI, seed)."""
    role = await role_by_key(db, key)
    if not await db.scalar(select(exists().where(UserAccessRole.user_id == user.id, UserAccessRole.role_id == role.id))):
        db.add(UserAccessRole(user_id=user.id, role_id=role.id, granted_by=by.id if by else None))
        await db.flush()
    await db.refresh(user, ["roles"])


def staff_filter(*perms: str):  # noqa: ANN201 - a SQL expression
    """Users holding any of these permissions (or full access), for queries."""
    return exists().where(
        UserAccessRole.user_id == User.id,
        AccessRole.id == UserAccessRole.role_id,
        AccessRole.permissions.has_any(array([ALL, *perms])),
    )


def role_labels(user: User) -> str:
    return ", ".join(r.name for r in user.roles) or "Student"
