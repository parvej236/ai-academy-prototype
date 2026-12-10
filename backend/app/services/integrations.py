"""Outgoing email (SMTP) and Google sign-in, set from the admin panel.

Both live in `app_settings`. The SMTP password is encrypted the same way as
the Gemini key and never sent back to the browser. Without a saved setting,
the SMTP_* and GOOGLE_CLIENT_ID values in backend/.env are used.
"""

import asyncio
import re
import smtplib
import socket
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr, parseaddr
from typing import Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import AppSetting, User
from app.services.ai_settings import decrypt, encrypt

MAIL_KEY = "mail"
GOOGLE_KEY = "google_oauth"
GMAIL = {"host": "smtp.gmail.com", "port": 587, "security": "starttls"}
GOOGLE_CLIENT_RE = re.compile(r"^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$")


# ---------- email ----------
@dataclass
class MailConfig:
    host: str
    port: int
    security: Literal["starttls", "ssl", "none"]
    username: str
    password: str
    from_email: str
    from_name: str
    source: Literal["admin", "env", "none"]
    unreadable: bool = False  # a saved password that can't be decrypted any more

    @property
    def ready(self) -> bool:
        return bool(self.host and self.from_email)


def _env_mail() -> MailConfig:
    name, addr = parseaddr(settings.SMTP_FROM)
    if not settings.SMTP_HOST:
        return MailConfig("", 587, "starttls", "", "", "", "AI Academy", "none")
    return MailConfig(settings.SMTP_HOST, settings.SMTP_PORT, "ssl" if settings.SMTP_PORT == 465 else "starttls", settings.SMTP_USER, settings.SMTP_PASSWORD, addr or settings.SMTP_USER, name or "AI Academy", "env")


async def mail_row(db: AsyncSession) -> AppSetting | None:
    return await db.get(AppSetting, MAIL_KEY)


async def get_mail_config(db: AsyncSession) -> MailConfig:
    row = await mail_row(db)
    if not row or not (row.value or {}).get("host"):
        return _env_mail()
    v = row.value
    password = decrypt(row.secret) if row.secret else ""
    return MailConfig(
        host=v["host"],
        port=int(v.get("port") or 587),
        security=v.get("security") or "starttls",
        username=v.get("username") or "",
        password=password or "",
        from_email=v.get("from_email") or v.get("username") or "",
        from_name=v.get("from_name") or "AI Academy",
        source="admin",
        unreadable=bool(row.secret) and password is None,
    )


async def save_mail(db: AsyncSession, admin: User, data: dict, password: str | None) -> None:
    row = await mail_row(db)
    if not row:
        row = AppSetting(key=MAIL_KEY, value={})
        db.add(row)
    row.value = data
    if password:
        row.secret = encrypt(password)
    row.updated_by = admin.id
    await db.flush()


async def clear_mail(db: AsyncSession) -> None:
    row = await mail_row(db)
    if row:
        await db.delete(row)
        await db.flush()


def _send_sync(cfg: MailConfig, to: str, subject: str, body: str) -> None:
    msg = EmailMessage()
    msg["From"] = formataddr((cfg.from_name, cfg.from_email))
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    ctx = ssl.create_default_context()
    if cfg.security == "ssl":
        server: smtplib.SMTP = smtplib.SMTP_SSL(cfg.host, cfg.port, timeout=20, context=ctx)
    else:
        server = smtplib.SMTP(cfg.host, cfg.port, timeout=20)
    with server as s:
        if cfg.security == "starttls":
            s.starttls(context=ctx)
        if cfg.username:
            s.login(cfg.username, cfg.password)
        s.send_message(msg)


async def send_email(cfg: MailConfig, to: str, subject: str, body: str) -> None:
    await asyncio.to_thread(_send_sync, cfg, to, subject, body)


def explain_mail_error(e: Exception, cfg: MailConfig) -> str:
    gmail = "gmail" in cfg.host.lower()
    if isinstance(e, smtplib.SMTPAuthenticationError):
        if gmail:
            return (
                "Gmail refused the login. Use a 16-character App Password, not your normal Gmail password: "
                "turn on 2-Step Verification, then create one at myaccount.google.com/apppasswords."
            )
        return "The mail server refused the username or password."
    if isinstance(e, smtplib.SMTPSenderRefused):
        return "The server won't send from this address. With Gmail, the From email must be the Gmail account or an alias added to it."
    if isinstance(e, smtplib.SMTPRecipientsRefused):
        return "The server refused the test recipient address."
    if isinstance(e, (socket.timeout, TimeoutError)):
        return f"No answer from {cfg.host}:{cfg.port}. Check the host and port, and that the server can make outgoing connections."
    if isinstance(e, socket.gaierror):
        return f"Couldn't find the server {cfg.host}. Check the host name."
    if isinstance(e, (ConnectionRefusedError, smtplib.SMTPConnectError)):
        return f"{cfg.host} refused the connection on port {cfg.port}. For Gmail use port 587 with STARTTLS, or 465 with SSL."
    if isinstance(e, (ssl.SSLError, smtplib.SMTPNotSupportedError)):
        return "The secure connection failed. Use STARTTLS with port 587, or SSL with port 465."
    return f"Sending failed: {type(e).__name__}."


# ---------- Google sign-in ----------
@dataclass
class GoogleConfig:
    client_id: str
    enabled: bool
    source: Literal["admin", "env", "none"]


async def get_google_config(db: AsyncSession) -> GoogleConfig:
    row = await db.get(AppSetting, GOOGLE_KEY)
    if row:
        v = row.value or {}
        cid = v.get("client_id") or ""
        return GoogleConfig(cid, bool(v.get("enabled")) and bool(cid), "admin")
    if settings.GOOGLE_CLIENT_ID:
        return GoogleConfig(settings.GOOGLE_CLIENT_ID, True, "env")
    return GoogleConfig("", False, "none")


async def save_google(db: AsyncSession, admin: User, client_id: str, enabled: bool) -> None:
    row = await db.get(AppSetting, GOOGLE_KEY)
    if not row:
        row = AppSetting(key=GOOGLE_KEY, value={})
        db.add(row)
    row.value = {"client_id": client_id, "enabled": enabled}
    row.updated_by = admin.id
    await db.flush()
