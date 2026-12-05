"""Account commands for whoever runs the server.

    python -m app.cli create-admin --email you@company.com --name "Your Name"
        Creates an admin, or makes an existing account an admin. Asks for the
        password twice without echoing it (or reads it from --password-stdin).

    python -m app.cli set-role --email someone@company.com --role mentor
    python -m app.cli set-password --email someone@company.com
    python -m app.cli list-staff

Mentors and further admins are normally created from Admin → Users.
"""

import argparse
import asyncio
import getpass
import sys

from sqlalchemy import func, select

from app.core.security import hash_password, now
from app.db import SessionLocal
from app.models import Role, User, UserStatus
from app.services.auth import audit, revoke_user_sessions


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
        if user:
            user.role = Role.admin
            user.status = UserStatus.active
            user.email_verified_at = user.email_verified_at or now()
            user.password_hash = hash_password(pw)
            await revoke_user_sessions(db, user.id)
            action = "made an admin"
        else:
            if not name:
                sys.exit("--name is required for a new account.")
            user = User(email=email.lower(), name=" ".join(name.split()), role=Role.admin, status=UserStatus.active, email_verified_at=now(), org="AI Academy", password_hash=hash_password(pw))
            db.add(user)
            action = "created"
        await db.flush()
        await audit(db, "cli.admin", None, "user", user.id, {"email": user.email, "action": action})
        await db.commit()
        print(f"Admin {user.email} {action}. Log in at /login and choose “Admin”.")


async def set_role(email: str, role: str) -> None:
    async with SessionLocal() as db:
        user = await find(db, email)
        if not user:
            sys.exit("No account with that email.")
        user.role = Role(role)
        await revoke_user_sessions(db, user.id)
        await audit(db, "cli.set_role", None, "user", user.id, {"role": role})
        await db.commit()
        print(f"{user.email} is now {role}. They were signed out so the change applies at once.")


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
        rows = (await db.scalars(select(User).where(User.role.in_((Role.admin, Role.mentor)), User.status != UserStatus.deleted).order_by(User.role, User.email))).all()
        for u in rows:
            print(f"{u.role.value:7}  {u.status.value:9}  {u.email}  ({u.name})")
        if not rows:
            print("No staff accounts yet. Create the first admin with: python -m app.cli create-admin")


def main() -> None:
    p = argparse.ArgumentParser(prog="python -m app.cli")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("create-admin")
    a.add_argument("--email", required=True)
    a.add_argument("--name")
    a.add_argument("--password-stdin", action="store_true")
    r = sub.add_parser("set-role")
    r.add_argument("--email", required=True)
    r.add_argument("--role", required=True, choices=["student", "mentor", "admin"])
    s = sub.add_parser("set-password")
    s.add_argument("--email", required=True)
    s.add_argument("--password-stdin", action="store_true")
    sub.add_parser("list-staff")
    args = p.parse_args()
    if args.cmd == "create-admin":
        asyncio.run(create_admin(args.email, args.name, args.password_stdin))
    elif args.cmd == "set-role":
        asyncio.run(set_role(args.email, args.role))
    elif args.cmd == "set-password":
        asyncio.run(set_password(args.email, args.password_stdin))
    else:
        asyncio.run(list_staff())


if __name__ == "__main__":
    main()
