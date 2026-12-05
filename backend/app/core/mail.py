"""Outgoing email. Without SMTP settings, messages go to the server log."""

import asyncio
import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings

log = logging.getLogger("ai_academy.mail")

SUBJECTS = {
    "verify": "Your AI Academy verification code",
    "reset": "Reset your AI Academy password",
}


def _send(to: str, subject: str, body: str) -> None:
    msg = EmailMessage()
    msg["From"] = settings.SMTP_FROM
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as s:
        s.starttls()
        if settings.SMTP_USER:
            s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        s.send_message(msg)


async def send_code(to: str, code: str, purpose: str) -> None:
    subject = SUBJECTS.get(purpose, "Your AI Academy code")
    body = (
        f"Your code is {code}\n\n"
        f"It expires in {settings.OTP_MINUTES} minutes. If you didn't ask for it, you can ignore this email.\n\n"
        "AI Academy, a Tradevics AI company"
    )
    if not settings.SMTP_HOST:
        log.warning("SMTP not configured; %s code for %s is %s", purpose, to, code)
        return
    try:
        await asyncio.to_thread(_send, to, subject, body)
    except Exception:  # noqa: BLE001 - a mail outage must not break sign-up
        log.exception("could not send %s email to %s", purpose, to)
