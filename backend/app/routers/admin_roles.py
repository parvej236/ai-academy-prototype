"""Roles and permissions: the admin panel's list of roles, and which
features each one opens. Needs the "roles" permission."""

import re
import uuid

from fastapi import APIRouter, Request
from sqlalchemy import func, select

from app.core.errors import ApiError, not_found
from app.core.permissions import ALL, CATALOG, KEYS, SUPER_ADMIN_KEY
from app.deps import DB, Perm
from app.models import AccessRole, User, UserAccessRole, UserStatus
from app.schemas import Message, PermissionGroup, PermissionItem, RoleIn, RoleOut
from app.services.auth import audit
from app.services.roles import check_can_set_permissions, is_super_role

router = APIRouter(prefix="/admin", tags=["admin: roles"])
RoleAdmin = Perm("roles")
UsersOrRoles = Perm("roles", "users")  # the users page needs the list to give roles


async def _out(db: DB, role: AccessRole) -> RoleOut:
    n = await db.scalar(
        select(func.count()).select_from(UserAccessRole).join(User, User.id == UserAccessRole.user_id).where(UserAccessRole.role_id == role.id, User.status != UserStatus.deleted)
    )
    return RoleOut.model_validate(role).model_copy(update={"users": n or 0})


async def _get(db: DB, role_id: uuid.UUID) -> AccessRole:
    role = await db.get(AccessRole, role_id)
    if not role:
        raise not_found("Role not found.")
    return role


def _clean(perms: list[str]) -> list[str]:
    unknown = [p for p in perms if p not in KEYS]
    if unknown:
        raise ApiError(422, "validation_error", f"Unknown permission: {unknown[0]}", fields={"permissions": "Pick permissions from the list."})
    return sorted(set(perms))


def _key(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")[:40] or "role"


async def _name_free(db: DB, name: str, not_id: uuid.UUID | None = None) -> None:
    stmt = select(AccessRole.id).where(func.lower(AccessRole.name) == name.lower())
    if not_id:
        stmt = stmt.where(AccessRole.id != not_id)
    if await db.scalar(stmt):
        raise ApiError(409, "role_exists", "A role with this name already exists.", fields={"name": "Choose another name."})


@router.get("/permissions", response_model=list[PermissionGroup])
async def permission_catalog(_: UsersOrRoles) -> list[PermissionGroup]:
    return [PermissionGroup(title=g, items=[PermissionItem(key=k, label=lbl, about=a) for k, lbl, a in items]) for g, items in CATALOG]


@router.get("/roles", response_model=list[RoleOut])
async def list_roles(db: DB, _: UsersOrRoles) -> list[RoleOut]:
    rows = (await db.scalars(select(AccessRole).order_by(AccessRole.system.desc(), AccessRole.name))).all()
    return [await _out(db, r) for r in rows]


@router.post("/roles", response_model=RoleOut, status_code=201)
async def create_role(body: RoleIn, request: Request, db: DB, admin: RoleAdmin) -> RoleOut:
    perms = _clean(body.permissions)
    check_can_set_permissions(admin, set(perms))
    await _name_free(db, body.name)
    key = _key(body.name)
    base, i = key, 2
    while await db.scalar(select(AccessRole.id).where(AccessRole.key == key)):
        key = f"{base[:36]}_{i}"
        i += 1
    role = AccessRole(key=key, name=body.name, description=body.description.strip(), permissions=perms, system=False)
    db.add(role)
    await db.flush()
    await audit(db, "admin.role_created", admin, "role", role.id, {"name": role.name, "permissions": perms}, request)
    await db.commit()
    return await _out(db, role)


@router.patch("/roles/{role_id}", response_model=RoleOut)
async def update_role(role_id: uuid.UUID, body: RoleIn, request: Request, db: DB, admin: RoleAdmin) -> RoleOut:
    role = await _get(db, role_id)
    if role.key == SUPER_ADMIN_KEY:
        raise ApiError(400, "system_role", "The Super admin role always has full access and can't be changed.")
    if is_super_role(role) and not admin.is_super_admin:
        raise ApiError(403, "forbidden", "Only a super admin can change a role with full access.")
    perms = _clean(body.permissions)
    before = sorted(role.permissions or [])
    # a non-super admin may keep permissions they lack that were already there, but not add any
    check_can_set_permissions(admin, set(perms) - set(before))
    if not admin.is_super_admin and set(before) - set(perms) - admin.permissions:
        raise ApiError(403, "forbidden", "You can't remove permissions you don't have yourself.")
    if role.system and body.name != role.name:
        raise ApiError(400, "system_role", "Built-in roles keep their name.", fields={"name": "Built-in roles keep their name."})
    await _name_free(db, body.name, role.id)
    role.name = body.name
    role.description = body.description.strip()
    role.permissions = perms
    await audit(db, "admin.role_updated", admin, "role", role.id, {"name": role.name, "before": before, "after": perms}, request)
    await db.commit()
    await db.refresh(role)
    return await _out(db, role)


@router.delete("/roles/{role_id}", response_model=Message)
async def delete_role(role_id: uuid.UUID, request: Request, db: DB, admin: RoleAdmin) -> Message:
    role = await _get(db, role_id)
    if role.system:
        raise ApiError(400, "system_role", "Built-in roles can't be deleted.")
    if ALL in (role.permissions or []) and not admin.is_super_admin:
        raise ApiError(403, "forbidden", "Only a super admin can delete a role with full access.")
    if not admin.is_super_admin and set(role.permissions or []) - admin.permissions:
        raise ApiError(403, "forbidden", "You can't delete a role that has access you don't have.")
    n = (await _out(db, role)).users
    await db.delete(role)
    await audit(db, "admin.role_deleted", admin, "role", role.id, {"name": role.name, "users": n}, request)
    await db.commit()
    return Message(message=f"Role “{role.name}” deleted." + (f" {n} {'person' if n == 1 else 'people'} lost it." if n else ""))
