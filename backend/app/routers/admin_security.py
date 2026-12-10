"""Security policies (Admin → Security) and the audit log export.

Every policy here is enforced by the server: password rules at sign-up,
reset and change; lockouts and the device limit at login; the sign-in
lifetime for new sessions; the emailed login code for staff; and the IP
allow-list on every admin request.
"""

import csv
import io
import uuid
from datetime import datetime

from fastapi import APIRouter, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select, update

from app.core.errors import ApiError
from app.deps import DB, Perm
from app.models import AppSetting, AuditLog, AuthSession, User
from app.routers.admin_users import audit_query
from app.core.security import now
from app.services.auth import audit, client_ip
from app.services.platform import SECURITY, ip_allowed, parse_networks, put_group, security_policy

router = APIRouter(prefix="/admin/security", tags=["admin: security"])
Admin = Perm("security")


class PolicyIn(BaseModel):
    min_password_length: int = Field(ge=8, le=64)
    require_letters_and_numbers: bool
    max_failed_logins: int = Field(ge=3, le=20)
    lockout_minutes: int = Field(ge=1, le=1440)
    session_days: int = Field(ge=1, le=90)
    max_devices: int = Field(ge=0, le=10)
    staff_login_code: bool
    admin_ip_allowlist: list[str] = Field(default=[], max_length=50)

    @field_validator("admin_ip_allowlist")
    @classmethod
    def _clean(cls, v: list[str]) -> list[str]:
        return [x.strip() for x in v if x.strip()]


class PolicyOut(PolicyIn):
    your_ip: str | None
    active_sessions: int
    updated_at: datetime | None
    updated_by: str | None


async def _out(db: DB, request: Request) -> PolicyOut:
    pol = await security_policy(db)
    row = await db.get(AppSetting, SECURITY)
    by = await db.get(User, row.updated_by) if row and row.updated_by else None
    active = await db.scalar(select(func.count()).select_from(AuthSession).where(AuthSession.revoked_at.is_(None), AuthSession.expires_at > now())) or 0
    return PolicyOut(**pol, your_ip=client_ip(request), active_sessions=active, updated_at=row.updated_at if row else None, updated_by=by.name if by else None)


@router.get("/policy", response_model=PolicyOut)
async def get_policy(request: Request, db: DB, _: Admin) -> PolicyOut:
    return await _out(db, request)


@router.put("/policy", response_model=PolicyOut)
async def put_policy(body: PolicyIn, request: Request, db: DB, admin: Admin) -> PolicyOut:
    parse_networks(body.admin_ip_allowlist)  # 422 on a bad entry
    ip = client_ip(request)
    if body.admin_ip_allowlist and not ip_allowed(ip, body.admin_ip_allowlist):
        raise ApiError(
            400,
            "would_lock_out",
            f"Your own address ({ip or 'unknown'}) isn't in the list, so saving would lock you out of the admin panel. Add it first.",
            fields={"admin_ip_allowlist": f"Add your address {ip} or its range."},
        )
    before = await security_policy(db)
    await put_group(db, SECURITY, body.model_dump(), admin)
    changed = {k: v for k, v in body.model_dump().items() if before.get(k) != v}
    await audit(db, "admin.security_saved", admin, "setting", "security", {"changed": changed}, request)
    await db.commit()
    return await _out(db, request)


@router.post("/sign-out-everyone", response_model=dict)
async def sign_out_everyone(request: Request, db: DB, admin: Admin) -> dict:
    """End every session except the admin's own: after a breach, or a policy change."""
    mine = getattr(request.state, "session_id", None)
    q = update(AuthSession).where(AuthSession.revoked_at.is_(None))
    if mine:
        q = q.where(AuthSession.id != mine)
    n = (await db.execute(q.values(revoked_at=now()))).rowcount or 0
    await audit(db, "admin.sessions_revoked_all", admin, "setting", "security", {"sessions": n}, request)
    await db.commit()
    return {"message": f"Signed out {n} {'device' if n == 1 else 'devices'}. Everyone has to log in again.", "count": n}


@router.get("/audit-log.csv")
async def export_audit(db: DB, _: Admin, action: str | None = Query(default=None, max_length=60), q: str = Query(default="", max_length=100), user_id: uuid.UUID | None = None) -> StreamingResponse:
    rows = (await db.execute(audit_query(action, user_id, q).order_by(AuditLog.created_at.desc()).limit(10000))).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["time", "who", "action", "target_type", "target_id", "ip", "detail"])
    for a, name in rows:
        w.writerow([a.created_at.isoformat(), name or "System", a.action, a.target_type or "", a.target_id or "", a.ip or "", a.detail or {}])
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="audit-log.csv"'})
