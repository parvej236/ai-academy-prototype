"""Scheduling live classes: clash checks and free-slot suggestions.

Times are stored in UTC. People in the academy think in Bangladesh time
(UTC+6, no daylight saving), so dates, times and the "working hours" for
slot suggestions are worked out in that zone.

Clashes, for a proposed start and length:
- expert: the same expert (same staff account, or the same guest name)
  teaches another class that overlaps. This blocks saving.
- tight: the same expert has another class less than 15 minutes before
  or after. A warning.
- overlap: another class runs at the same time. A warning: learners
  can't attend both.
Only scheduled and live classes count; recorded ones are in the past.
"""

import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta, timezone
from typing import Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LiveClass

BD = timezone(timedelta(hours=6), "Asia/Dhaka")
ACTIVE = ("scheduled", "live")
GAP = timedelta(minutes=15)  # less than this between one expert's classes is "tight"
DAY_START, DAY_END = time(9, 0), time(22, 0)  # when suggested slots may start / must end
MAX_MINUTES = 240

Kind = Literal["expert", "tight", "overlap"]


@dataclass
class Clash:
    kind: Kind
    cls: LiveClass


def norm(name: str) -> str:
    return " ".join(name.lower().split())


def same_expert(c: LiveClass, instructor_id: uuid.UUID | None, expert: str) -> bool:
    if instructor_id and c.instructor_id:
        return c.instructor_id == instructor_id
    return bool(expert.strip()) and norm(c.expert) == norm(expert)


def end_of(c: LiveClass) -> datetime:
    return c.starts_at + timedelta(minutes=c.minutes)


def clashes_in(rows: list[LiveClass], start: datetime, minutes: int, instructor_id: uuid.UUID | None, expert: str, exclude: str | None = None) -> list[Clash]:
    end = start + timedelta(minutes=minutes)
    out: list[Clash] = []
    for c in rows:
        if c.id == exclude or c.status not in ACTIVE:
            continue
        overlaps = c.starts_at < end and end_of(c) > start
        mine = same_expert(c, instructor_id, expert)
        if overlaps:
            out.append(Clash("expert" if mine else "overlap", c))
        elif mine and c.starts_at < end + GAP and end_of(c) > start - GAP:
            out.append(Clash("tight", c))
    order = {"expert": 0, "tight": 1, "overlap": 2}
    return sorted(out, key=lambda x: (order[x.kind], x.cls.starts_at))


async def _around(db: AsyncSession, start: datetime, end: datetime) -> list[LiveClass]:
    """Active classes that could touch [start, end] (a class lasts at most 4 hours)."""
    stmt = select(LiveClass).where(
        LiveClass.status.in_(ACTIVE),
        LiveClass.starts_at < end + GAP,
        LiveClass.starts_at > start - timedelta(minutes=MAX_MINUTES) - GAP,
    )
    return list((await db.scalars(stmt)).all())


async def find_clashes(db: AsyncSession, start: datetime, minutes: int, instructor_id: uuid.UUID | None, expert: str, exclude: str | None = None) -> list[Clash]:
    rows = await _around(db, start, start + timedelta(minutes=minutes))
    return clashes_in(rows, start, minutes, instructor_id, expert, exclude)


async def free_slots(
    db: AsyncSession, start: datetime, minutes: int, instructor_id: uuid.UUID | None, expert: str, exclude: str | None = None, n: int = 3, now: datetime | None = None
) -> list[datetime]:
    """Up to `n` nearby starts with no clash at all: first later or earlier the
    same day (in 30-minute steps, within working hours), then the same time
    on the following days."""
    now = now or datetime.now(UTC)
    local = start.astimezone(BD)
    rows = await _around(db, start - timedelta(days=1), start + timedelta(days=15))
    cands: list[datetime] = []
    for step in range(1, 27):  # up to 13 hours either way
        for sign in (1, -1):
            cands.append(local + timedelta(minutes=30 * step * sign))
    cands = [c for c in cands if c.date() == local.date()]
    cands += [local + timedelta(days=d) for d in range(1, 15)]
    out: list[datetime] = []
    for c in cands:
        end = c + timedelta(minutes=minutes)
        if c.time() < DAY_START or end.time() > DAY_END or end.date() != c.date() or c <= now + timedelta(minutes=30):
            continue
        if not clashes_in(rows, c, minutes, instructor_id, expert, exclude):
            out.append(c.astimezone(UTC))
            if len(out) == n:
                break
    return sorted(out)



def bd_parts(dt: datetime) -> tuple[str, str]:
    local = dt.astimezone(BD)
    return local.date().isoformat(), local.strftime("%H:%M")


def from_bd(day: str, hhmm: str) -> datetime | None:
    try:
        d = date.fromisoformat(day)
        h, m = (int(x) for x in hhmm.split(":"))
        return datetime.combine(d, time(h, m), BD)
    except (ValueError, TypeError):
        return None


def label(dt: datetime) -> str:
    """"Thu 10 Dec, 7:00 PM" in Bangladesh time."""
    local = dt.astimezone(BD)
    return f"{local:%a} {local.day} {local:%b}, {local.strftime('%I:%M %p').lstrip('0')}"


def new_id(title: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40].strip("-") or "class"
    return f"{base}-{secrets.token_hex(3)}"
