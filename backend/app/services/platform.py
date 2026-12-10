"""Settings admins change from the admin panel, kept in `app_settings`.

Each group has defaults in code; the saved JSON only overrides them. Reads
are cached for a few seconds per process because some (security) are read
on every admin request; saving clears the cache.
"""

import ipaddress
import time
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import ApiError
from app.models import AppSetting, User

_cache: dict[str, tuple[float, dict]] = {}
TTL = 10.0

SECURITY = "security"
SECURITY_DEFAULTS: dict[str, Any] = {
    "min_password_length": 8,  # 8 to 64
    "require_letters_and_numbers": False,
    "max_failed_logins": settings.MAX_FAILED_LOGINS,  # wrong passwords before a lockout
    "lockout_minutes": settings.LOCKOUT_MINUTES,
    "session_days": settings.REFRESH_TOKEN_DAYS,  # stay signed in this long without logging in again
    "max_devices": 0,  # 0 = no limit; otherwise the oldest device is signed out
    "staff_login_code": False,  # admins and mentors also enter an emailed code at login
    "admin_ip_allowlist": [],  # CIDR ranges; empty = anywhere
}


async def get_group(db: AsyncSession, key: str, defaults: dict[str, Any]) -> dict[str, Any]:
    hit = _cache.get(key)
    if hit and time.monotonic() - hit[0] < TTL:
        return {**defaults, **hit[1]}
    row = await db.get(AppSetting, key)
    value = dict(row.value or {}) if row else {}
    _cache[key] = (time.monotonic(), value)
    return {**defaults, **value}


async def put_group(db: AsyncSession, key: str, value: dict[str, Any], admin: User) -> None:
    row = await db.get(AppSetting, key)
    if not row:
        row = AppSetting(key=key, value={})
        db.add(row)
    row.value = value
    row.updated_by = admin.id
    await db.flush()
    _cache.pop(key, None)


def clear_cache() -> None:
    _cache.clear()


async def security_policy(db: AsyncSession) -> dict[str, Any]:
    return await get_group(db, SECURITY, SECURITY_DEFAULTS)


async def check_password(db: AsyncSession, password: str, field: str = "password") -> None:
    """The admin-set password rules, on top of the 8-character floor in the schemas."""
    pol = await security_policy(db)
    n = int(pol["min_password_length"])
    if len(password) < n:
        raise ApiError(422, "weak_password", f"Use at least {n} characters.", fields={field: f"Use at least {n} characters."})
    if pol["require_letters_and_numbers"] and not (any(c.isalpha() for c in password) and any(c.isdigit() for c in password)):
        msg = "Use both letters and numbers."
        raise ApiError(422, "weak_password", msg, fields={field: msg})


def parse_networks(ranges: list[str]) -> list[ipaddress.IPv4Network | ipaddress.IPv6Network]:
    out = []
    for r in ranges:
        try:
            out.append(ipaddress.ip_network(r.strip(), strict=False))
        except ValueError as e:
            raise ApiError(422, "validation_error", f"“{r}” isn't an IP address or range.", fields={"admin_ip_allowlist": f"“{r}” isn't an IP address or range, e.g. 103.48.16.0/24."}) from e
    return out


def ip_allowed(ip: str | None, ranges: list[str]) -> bool:
    if not ranges:
        return True
    if not ip:
        return False
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(addr in net for net in parse_networks(ranges))
