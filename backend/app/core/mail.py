"""Outgoing email. The SMTP account comes from Admin → Email and sign-in
(falling back to SMTP_* in backend/.env). With neither, messages go to the
server log, so local development works without a mail server."""

import logging

from app.core.config import settings

log = logging.getLogger("ai_academy.mail")

SUBJECTS = {
    "verify": "Your AI Academy verification code",
    "reset": "Reset your AI Academy password",
    "login": "Your AI Academy login code",
}


async def send_code(to: str, code: str, purpose: str) -> None:
    # imported here: services import this module
    from app.db import SessionLocal
    from app.services.integrations import get_mail_config, send_email

    subject = SUBJECTS.get(purpose, "Your AI Academy code")
    body = (
        f"Your code is {code}\n\n"
        f"It expires in {settings.OTP_MINUTES} minutes. If you didn't ask for it, you can ignore this email.\n\n"
        "AI Academy, a Tradevics AI company"
    )
    async with SessionLocal() as db:
        cfg = await get_mail_config(db)
    if not cfg.ready:
        log.warning("Email not set up; %s code for %s is %s", purpose, to, code)
        return
    try:
        await send_email(cfg, to, subject, body)
    except Exception:  # noqa: BLE001 - a mail outage must not break sign-up
        log.exception("could not send %s email to %s", purpose, to)
