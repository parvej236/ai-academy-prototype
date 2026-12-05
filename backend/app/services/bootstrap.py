"""Data initializer: makes sure the initial admin, mentor and student
accounts exist.

Runs when the API starts (see app/main.py) and at the end of
`python -m app.seed`. Accounts come from INIT_* settings in backend/.env:

    INIT_ADMIN_EMAIL / INIT_ADMIN_NAME / INIT_ADMIN_PASSWORD
    INIT_MENTOR_EMAIL / ...           INIT_STUDENT_EMAIL / ... / INIT_STUDENT_PLAN

Rules:
- An account is created only when no account uses that email. Existing
  accounts are never changed, so a password changed in the app (or reset)
  stays changed, and restarting the server is always safe.
- An entry with an empty email is skipped. One with a missing or short
  password is skipped with a warning, so a weak default can't slip into a
  live system.
- Never runs under APP_ENV=test.
"""

import logging
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import hash_password, now
from app.models import Plan, Role, Subscription, User, UserStatus
from app.services.auth import audit

log = logging.getLogger("ai_academy.bootstrap")


def _wanted() -> list[tuple[Role, str, str, str]]:
    s = settings
    return [
        (Role.admin, s.INIT_ADMIN_EMAIL, s.INIT_ADMIN_NAME, s.INIT_ADMIN_PASSWORD),
        (Role.mentor, s.INIT_MENTOR_EMAIL, s.INIT_MENTOR_NAME, s.INIT_MENTOR_PASSWORD),
        (Role.student, s.INIT_STUDENT_EMAIL, s.INIT_STUDENT_NAME, s.INIT_STUDENT_PASSWORD),
    ]


async def ensure_initial_accounts(db: AsyncSession) -> list[str]:
    """Create any missing initial accounts. Returns what was created."""
    created: list[str] = []
    for role, email, name, password in _wanted():
        email = email.strip().lower()
        if not email:
            continue
        if await db.scalar(select(User.id).where(func.lower(User.email) == email)):
            continue
        if len(password) < 8:
            log.warning("INIT_%s_PASSWORD is missing or shorter than 8 characters; %s was not created", role.value.upper(), email)
            continue
        user = User(
            email=email,
            name=" ".join(name.split()) or role.value.title(),
            role=role,
            status=UserStatus.active,
            email_verified_at=now(),
            org="AI Academy",
            password_hash=hash_password(password),
        )
        db.add(user)
        await db.flush()

        plan_id = settings.INIT_STUDENT_PLAN.strip()
        if role == Role.student and plan_id and plan_id != "none":
            plan = await db.get(Plan, plan_id)
            if plan:
                db.add(Subscription(user_id=user.id, plan_id=plan.id, status="active", seats=plan.min_seats, current_period_end=now() + timedelta(days=30 * plan.months)))
            else:
                log.warning("INIT_STUDENT_PLAN=%s isn't a plan (run python -m app.seed first); the student has no plan", plan_id)

        await audit(db, "bootstrap.account_created", None, "user", user.id, {"email": email, "role": role.value})
        created.append(f"{role.value} {email}")
    if created:
        await db.commit()
        for c in created:
            log.info("Initial account created: %s", c)
    return created
