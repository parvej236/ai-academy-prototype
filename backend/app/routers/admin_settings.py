"""Admin → Email and sign-in: the SMTP account verification and reset
emails are sent from, and Google sign-in. Needs the "integrations" permission."""

from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.core.errors import ApiError
from app.deps import DB, Perm
from app.models import AppSetting, User
from app.schemas import GoogleSettingsIn, GoogleSettingsOut, MailSettingsIn, MailSettingsOut, MailTestIn, MailTestOut
from app.services.auth import audit
from app.services.integrations import (
    GOOGLE_KEY,
    MailConfig,
    clear_mail,
    explain_mail_error,
    get_google_config,
    get_mail_config,
    mail_row,
    save_google,
    save_mail,
    send_email,
)

router = APIRouter(prefix="/admin/settings", tags=["admin: email and sign-in"])
Admin = Perm("integrations")


async def _by(db: DB, row: AppSetting | None) -> str | None:
    by = await db.get(User, row.updated_by) if row and row.updated_by else None
    return by.name if by else None


async def _mail_out(db: DB) -> MailSettingsOut:
    cfg = await get_mail_config(db)
    row = await mail_row(db)
    return MailSettingsOut(
        configured=cfg.ready,
        source=cfg.source,
        host=cfg.host,
        port=cfg.port,
        security=cfg.security,
        username=cfg.username,
        from_email=cfg.from_email,
        from_name=cfg.from_name,
        password_set=bool(cfg.password),
        unreadable=cfg.unreadable,
        updated_at=row.updated_at if row else None,
        updated_by=await _by(db, row),
    )


def _data(body: MailSettingsIn) -> dict:
    return {"host": body.host.strip().lower(), "port": body.port, "security": body.security, "username": body.username.strip(), "from_email": str(body.from_email), "from_name": body.from_name.strip()}


@router.get("/mail", response_model=MailSettingsOut)
async def get_mail(db: DB, _: Admin) -> MailSettingsOut:
    return await _mail_out(db)


@router.put("/mail", response_model=MailSettingsOut)
async def put_mail(body: MailSettingsIn, request: Request, db: DB, admin: Admin) -> MailSettingsOut:
    current = await get_mail_config(db)
    if body.username and not body.password and not (current.source == "admin" and current.password):
        raise ApiError(422, "password_required", "Enter the password (for Gmail, an App Password).", fields={"password": "Enter the password."})
    await save_mail(db, admin, _data(body), body.password)
    await audit(db, "admin.mail_saved", admin, "setting", "mail", {**_data(body), "new_password": bool(body.password)}, request)
    await db.commit()
    return await _mail_out(db)


@router.delete("/mail", response_model=MailSettingsOut)
async def delete_mail(request: Request, db: DB, admin: Admin) -> MailSettingsOut:
    await clear_mail(db)
    await audit(db, "admin.mail_cleared", admin, "setting", "mail", {}, request)
    await db.commit()
    return await _mail_out(db)


@router.post("/mail/test", response_model=MailTestOut)
async def test_mail(body: MailTestIn, request: Request, db: DB, admin: Admin) -> MailTestOut:
    """Send a test email with the settings in the form (the saved password
    is used when the form leaves it empty). Nothing is saved."""
    current = await get_mail_config(db)
    password = body.password or (current.password if current.source == "admin" else "")
    d = _data(body)
    cfg = MailConfig(d["host"], d["port"], d["security"], d["username"], password, d["from_email"], d["from_name"], "admin")
    try:
        await send_email(
            cfg,
            str(body.to),
            "AI Academy test email",
            "This is a test from AI Academy's admin panel.\n\nIf you can read it, verification and password reset emails will be delivered.",
        )
        ok, msg = True, f"Sent. Check the inbox of {body.to} (and the spam folder)."
    except Exception as e:  # noqa: BLE001 - every failure becomes a message
        ok, msg = False, explain_mail_error(e, cfg)
    await audit(db, "admin.mail_tested", admin, "setting", "mail", {"host": cfg.host, "ok": ok}, request)
    await db.commit()
    return MailTestOut(ok=ok, message=msg)


async def _google_out(db: DB) -> GoogleSettingsOut:
    cfg = await get_google_config(db)
    row = await db.get(AppSetting, GOOGLE_KEY)
    return GoogleSettingsOut(enabled=cfg.enabled, client_id=cfg.client_id, source=cfg.source, updated_at=row.updated_at if row else None, updated_by=await _by(db, row))


@router.get("/google", response_model=GoogleSettingsOut)
async def get_google(db: DB, _: Admin) -> GoogleSettingsOut:
    return await _google_out(db)


@router.put("/google", response_model=GoogleSettingsOut)
async def put_google(body: GoogleSettingsIn, request: Request, db: DB, admin: Admin) -> GoogleSettingsOut:
    if body.enabled and not body.client_id:
        raise ApiError(422, "validation_error", "Paste the Client ID to turn Google sign-in on.", fields={"client_id": "Paste the Client ID."})
    await save_google(db, admin, body.client_id, body.enabled)
    await audit(db, "admin.google_saved", admin, "setting", "google", {"enabled": body.enabled, "client_id": body.client_id}, request)
    await db.commit()
    return await _google_out(db)


# ---------- status of every outside service ----------
class ServiceStatus(BaseModel):
    id: str
    name: str
    group: str
    state: Literal["connected", "not_set_up", "demo", "not_available"]
    detail: str
    href: str | None  # where in the admin panel to set it up


@router.get("/status", response_model=list[ServiceStatus])
async def status(db: DB, _: Admin) -> list[ServiceStatus]:
    from pathlib import Path

    from app.core.config import settings as cfg
    from app.models import ApiKey
    from app.services.ai_settings import get_ai_config
    from sqlalchemy import func, select

    mail = await get_mail_config(db)
    google = await get_google_config(db)
    ai = await get_ai_config(db)
    keys = await db.scalar(select(func.count()).select_from(ApiKey).where(ApiKey.revoked_at.is_(None))) or 0
    media = Path(cfg.MEDIA_DIR)
    return [
        ServiceStatus(id="smtp", name="Email (SMTP)", group="Messages", state="connected" if mail.ready else "not_set_up",
                      detail=f"Sends from {mail.from_email} via {mail.host}" if mail.ready else "Codes and notices are only written to the server log.", href="/admin/integrations?tab=email"),
        ServiceStatus(id="sms", name="SMS gateway", group="Messages", state="not_available", detail="Not built yet. Notifications go in-app and by email.", href=None),
        ServiceStatus(id="google", name="Google sign-in", group="Sign-in", state="connected" if google.enabled and google.client_id else "not_set_up",
                      detail="“Continue with Google” is on the login and sign-up pages." if google.enabled and google.client_id else "The Google button is hidden.", href="/admin/integrations?tab=google"),
        ServiceStatus(id="apple", name="Sign in with Apple", group="Sign-in", state="connected" if cfg.APPLE_CLIENT_ID else "not_set_up",
                      detail="Set with APPLE_CLIENT_ID in the server's .env." if not cfg.APPLE_CLIENT_ID else "The Apple button is on the login page.", href=None),
        ServiceStatus(id="gemini", name="Google Gemini", group="AI", state="connected" if ai.ready else "not_set_up",
                      detail=f"Model {ai.model}" if ai.ready else "AI features answer “not set up”.", href="/admin/ai"),
        ServiceStatus(id="payments", name="Payment gateway (bKash, Nagad, SSLCommerz)", group="Payments", state="demo",
                      detail="Checkout records payments without charging. Admins can record office payments in Subscriptions and billing.", href="/admin/billing"),
        ServiceStatus(id="storage", name="File storage", group="Files", state="connected" if media.exists() else "not_set_up",
                      detail=f"Uploads are saved on the server in {cfg.MEDIA_DIR}/.", href=None),
        ServiceStatus(id="api", name="API keys", group="Other systems", state="connected" if keys else "not_set_up",
                      detail=f"{keys} active {'key' if keys == 1 else 'keys'} for other systems." if keys else "No other system can read from the academy yet.", href="/admin/integrations?tab=keys"),
    ]
