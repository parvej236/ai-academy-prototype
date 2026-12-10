"""Account commands for whoever runs the server.

    python -m app.cli create-admin --email you@company.com --name "Your Name"
        Creates a super admin, or gives an existing account the Super admin
        role. Asks for the password twice without echoing it (or reads it
        from --password-stdin).

    python -m app.cli grant-role --email someone@company.com --role mentor
    python -m app.cli revoke-role --email someone@company.com --role mentor
        --role is a role key: super_admin, mentor, or one made in the admin panel.
    python -m app.cli set-password --email someone@company.com
    python -m app.cli list-staff

Roles are normally given from Admin → Users, and made in Admin → Roles and permissions.
"""

import argparse
import asyncio
import getpass
import sys

from sqlalchemy import func, select

from app.core.security import hash_password, now
from app.db import SessionLocal
from app.core.permissions import SUPER_ADMIN_KEY
from app.models import AccessRole, User, UserAccessRole, UserStatus
from app.services.auth import audit, revoke_user_sessions
from app.services.roles import ensure_system_roles, grant


def ask_password(from_stdin: bool) -> str:
    if from_stdin:
        pw = sys.stdin.readline().rstrip("\n")
    else:
        pw = getpass.getpass("Password (8+ characters): ")
        if getpass.getpass("Repeat password: ") != pw:
            sys.exit("Passwords don't match.")
    if len(pw) < 8:
        sys.exit("Use at least 8 characters.")
    return pw


async def find(db, email: str) -> User | None:  # type: ignore[no-untyped-def]
    return await db.scalar(select(User).where(func.lower(User.email) == email.lower(), User.status != UserStatus.deleted))


async def create_admin(email: str, name: str | None, from_stdin: bool) -> None:
    async with SessionLocal() as db:
        user = await find(db, email)
        pw = ask_password(from_stdin)
        await ensure_system_roles(db)
        if user:
            user.status = UserStatus.active
            user.email_verified_at = user.email_verified_at or now()
            user.password_hash = hash_password(pw)
            await revoke_user_sessions(db, user.id)
            action = "made a super admin"
        else:
            if not name:
                sys.exit("--name is required for a new account.")
            user = User(email=email.lower(), name=" ".join(name.split()), status=UserStatus.active, email_verified_at=now(), org="AI Academy", password_hash=hash_password(pw))
            db.add(user)
            action = "created"
        await db.flush()
        await grant(db, user, SUPER_ADMIN_KEY)
        await audit(db, "cli.admin", None, "user", user.id, {"email": user.email, "action": action})
        await db.commit()
        print(f"Super admin {user.email} {action}. Log in at /login; the admin panel is in the menu.")


async def change_role(email: str, key: str, give: bool) -> None:
    async with SessionLocal() as db:
        await ensure_system_roles(db)
        user = await find(db, email)
        if not user:
            sys.exit("No account with that email.")
        role = await db.scalar(select(AccessRole).where(AccessRole.key == key))
        if not role:
            keys = ", ".join((await db.scalars(select(AccessRole.key).order_by(AccessRole.key))).all())
            sys.exit(f"No role with key {key!r}. Roles: {keys}")
        if give:
            await grant(db, user, key)
        else:
            await db.execute(UserAccessRole.__table__.delete().where(UserAccessRole.user_id == user.id, UserAccessRole.role_id == role.id))
        await audit(db, "cli.grant_role" if give else "cli.revoke_role", None, "user", user.id, {"role": key})
        await db.commit()
        print(f"{user.email} {'now has' if give else 'no longer has'} the {role.name} role. It applies on their next page load.")


async def set_password(email: str, from_stdin: bool) -> None:
    async with SessionLocal() as db:
        user = await find(db, email)
        if not user:
            sys.exit("No account with that email.")
        user.password_hash = hash_password(ask_password(from_stdin))
        user.failed_logins = 0
        user.locked_until = None
        await revoke_user_sessions(db, user.id)
        await audit(db, "cli.set_password", None, "user", user.id)
        await db.commit()
        print(f"Password changed for {user.email}; their sessions were ended.")


async def list_staff() -> None:
    async with SessionLocal() as db:
        has_role = select(UserAccessRole.user_id)
        rows = (await db.scalars(select(User).where(User.id.in_(has_role), User.status != UserStatus.deleted).order_by(User.email))).all()
        for u in rows:
            print(f"{u.status.value:9}  {u.email}  ({u.name})  {', '.join(r.name for r in u.roles)}")
        if not rows:
            print("No staff accounts yet. Create the first admin with: python -m app.cli create-admin")


def main() -> None:
    p = argparse.ArgumentParser(prog="python -m app.cli")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("create-admin")
    a.add_argument("--email", required=True)
    a.add_argument("--name")
    a.add_argument("--password-stdin", action="store_true")
    for name in ("grant-role", "revoke-role"):
        r = sub.add_parser(name)
        r.add_argument("--email", required=True)
        r.add_argument("--role", required=True, help="role key, e.g. mentor or super_admin")
    s = sub.add_parser("set-password")
    s.add_argument("--email", required=True)
    s.add_argument("--password-stdin", action="store_true")
    sub.add_parser("list-staff")
    args = p.parse_args()
    if args.cmd == "create-admin":
        asyncio.run(create_admin(args.email, args.name, args.password_stdin))
    elif args.cmd in ("grant-role", "revoke-role"):
        asyncio.run(change_role(args.email, args.role, args.cmd == "grant-role"))
    elif args.cmd == "set-password":
        asyncio.run(set_password(args.email, args.password_stdin))
    else:
        asyncio.run(list_staff())


if __name__ == "__main__":
    main()
