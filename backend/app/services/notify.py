"""Automatic notifications: in the bell menu and/or by email.

Each event below can be switched on or off per channel from Admin →
Notifications (stored in app_settings "notification_rules"). Code that does
something worth telling someone about calls `notify(...)`.

Emails go out in the background after the request, through the SMTP
settings from Admin → Email and sign-in. Without SMTP they're only logged.
"""

import asyncio
import logging
import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Notification, User
from app.services.platform import get_group, put_group

log = logging.getLogger(__name__)

RULES = "notification_rules"

# key: (label, who gets it, what it's for, default in-app, default email, can be switched off)
EVENTS: dict[str, tuple[str, str, str, bool, bool, bool]] = {
    "welcome": ("Welcome after sign-up", "The new student", "Sent once their email is verified.", True, True, True),
    "subscription_started": ("Plan started", "The subscriber", "When a plan starts, or an admin gives one.", True, True, True),
    "subscription_cancelled": ("Plan cancelled", "The subscriber", "When a plan is cancelled, by them or an admin.", True, True, True),
    "payment_refunded": ("Payment refunded", "The payer", "When an admin refunds a payment.", True, True, True),
    "order_placed": ("Book order placed", "The buyer (with an account)", "Order number and what happens next.", True, True, True),
    "order_status": ("Book order updated", "The buyer (with an account)", "When an order is paid, ready, shipped or cancelled.", True, True, True),
    "live_changed": ("Live class moved or cancelled", "Learners registered for it", "When a class they registered for gets a new time or is cancelled.", True, True, True),
    "certificate_issued": ("Certificate issued", "The student", "With a link to verify it.", True, True, True),
    "roles_changed": ("Access changed", "The person", "When they're given a role, e.g. the mentor or admin panel.", True, True, True),
    "password_changed": ("Password changed", "The account owner", "A security alert. Email can't be turned off.", True, True, False),
}
CHANNELS = ("in_app", "email")


def _defaults() -> dict[str, dict[str, bool]]:
    return {k: {"in_app": v[3], "email": v[4]} for k, v in EVENTS.items()}


async def get_rules(db: AsyncSession) -> dict[str, dict[str, bool]]:
    saved = await get_group(db, RULES, {})
    out = _defaults()
    for k, v in saved.items():
        if k in out and isinstance(v, dict):
            out[k] = {c: bool(v.get(c, out[k][c])) for c in CHANNELS}
    for k, (*_, can_off) in EVENTS.items():
        if not can_off:
            out[k]["email"] = True
    return out


async def save_rules(db: AsyncSession, rules: dict[str, dict[str, bool]], admin: User) -> None:
    clean = {k: {c: bool(rules[k].get(c, False)) for c in CHANNELS} for k in EVENTS if k in rules}
    await put_group(db, RULES, clean, admin)


async def notify(db: AsyncSession, user: User | None, event: str, title: str, body: str = "", href: str | None = None) -> None:
    """Tell `user` about `event` on the channels switched on for it. Adds the
    in-app row to the current transaction; the email is sent after a short
    delay in the background."""
    if not user or not user.email or event not in EVENTS:
        return
    rules = (await get_rules(db))[event]
    if rules["in_app"]:
        db.add(Notification(user_id=user.id, kind=event, title=title[:200], body=body, href=href))
    if rules["email"]:
        queue_email(user.email, title, body, href)


def email_text(body: str, href: str | None) -> str:
    link = f"\n\nOpen it: {(settings.allowed_origins[0] if settings.allowed_origins else '').rstrip('/')}{href}" if href and href.startswith("/") else ""
    return f"{body}{link}\n\nAI Academy, a Tradevics AI company"


_tasks: set[asyncio.Task[Any]] = set()


def queue_email(to: str, subject: str, body: str, href: str | None = None) -> None:
    if settings.APP_ENV == "test":
        log.info("test: email to %s: %s", to, subject)
        return
    try:
        task = asyncio.get_running_loop().create_task(_send(to, subject, email_text(body, href)))
    except RuntimeError:
        return
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def _send(to: str, subject: str, text: str) -> None:
    from app.db import SessionLocal
    from app.services.integrations import get_mail_config, send_email

    await asyncio.sleep(1)  # let the request's transaction commit first
    async with SessionLocal() as db:
        cfg = await get_mail_config(db)
    if not cfg.ready:
        log.info("Email not set up; would send %r to %s", subject, to)
        return
    try:
        await send_email(cfg, to, subject, text)
    except Exception:  # noqa: BLE001 - one failed email mustn't break anything
        log.exception("could not send %r to %s", subject, to)


async def send_bulk(addresses: list[str], subject: str, body: str, href: str | None) -> None:
    """Announcement emails, one after another so the mail server isn't flooded."""
    from app.db import SessionLocal
    from app.services.integrations import get_mail_config, send_email

    async with SessionLocal() as db:
        cfg = await get_mail_config(db)
    if not cfg.ready:
        log.info("Email not set up; announcement %r not emailed to %d people", subject, len(addresses))
        return
    text = email_text(body, href)
    sent = 0
    for to in addresses:
        try:
            await send_email(cfg, to, subject, text)
            sent += 1
        except Exception:  # noqa: BLE001
            log.exception("announcement email to %s failed", to)
        await asyncio.sleep(0.2)
    log.info("announcement %r emailed to %d of %d", subject, sent, len(addresses))


def queue_bulk(addresses: list[str], subject: str, body: str, href: str | None) -> None:
    if settings.APP_ENV == "test" or not addresses:
        return
    task = asyncio.get_running_loop().create_task(send_bulk(addresses, subject, body, href))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


def uid(v: Any) -> uuid.UUID:
    return v if isinstance(v, uuid.UUID) else uuid.UUID(str(v))
