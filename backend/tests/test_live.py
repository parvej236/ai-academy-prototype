"""Admin → Live classes: scheduling, clash checks, free slots and the chat."""

from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.services import live_chat
from app.services.live import BD
from tests.conftest import login, signup_and_verify
from tests.test_admin_and_store import ADMIN, admin_client

LIVE = f"{ADMIN}/live"


def at(days: int, hhmm: str) -> str:
    """A Bangladesh-time start `days` from today, as ISO."""
    h, m = (int(x) for x in hhmm.split(":"))
    d = (datetime.now(BD) + timedelta(days=days)).replace(hour=h, minute=m, second=0, microsecond=0)
    return d.isoformat()


def body(title: str, start: str, expert: str, minutes: int = 60, **kw: object) -> dict:
    return {"title": title, "starts_at": start, "minutes": minutes, "expert": expert, **kw}


async def test_schedule_list_and_clashes(client: AsyncClient) -> None:
    async with admin_client() as a:
        r = await a.post(LIVE, json=body("Valuation clinic", at(20, "19:00"), "Guest Expert One", course_slug="hs-classification"))
        assert r.status_code == 201, r.text
        first = r.json()
        assert first["course_title"] == "HS classification in practice" and first["status"] == "scheduled"

        # the same expert at an overlapping time is refused, with free times offered
        r = await a.post(LIVE, json=body("Another class", at(20, "19:30"), "guest expert one"))
        assert r.status_code == 409 and r.json()["detail"]["code"] == "time_conflict"
        assert "Valuation clinic" in r.json()["detail"]["message"] and "Free nearby" in r.json()["detail"]["message"]

        # another expert at the same time is allowed, but reported by the check
        r = await a.post(f"{LIVE}/check", json={"starts_at": at(20, "19:30"), "minutes": 60, "expert": "Someone Else"})
        assert [c["kind"] for c in r.json()["clashes"]] == ["overlap"] and r.json()["slots"]
        # the same expert right after: a "tight" warning, not a block
        r = await a.post(f"{LIVE}/check", json={"starts_at": at(20, "20:05"), "minutes": 30, "expert": "Guest Expert One"})
        assert [c["kind"] for c in r.json()["clashes"]] == ["tight"]
        r = await a.post(LIVE, json=body("Right after", at(20, "20:05"), "Guest Expert One", minutes=30))
        assert r.status_code == 201

        # the past is refused
        r = await a.post(LIVE, json=body("Yesterday's class", at(-1, "19:00"), "Guest Expert One"))
        assert r.status_code == 422

        # the calendar window and the list
        r = await a.get(LIVE, params={"from": at(19, "00:00"), "to": at(22, "00:00"), "size": 500})
        titles = [x["title"] for x in r.json()["items"]]
        assert titles == ["Valuation clinic", "Right after"]
        r = await a.get(LIVE, params={"q": "valuation", "when": "upcoming"})
        assert r.json()["total"] == 1

        # editing into a clash is refused; editing elsewhere works
        r = await a.put(f"{LIVE}/{first['id']}", json=body("Valuation clinic", at(20, "20:00"), "Guest Expert One"))
        assert r.status_code == 409
        r = await a.put(f"{LIVE}/{first['id']}", json=body("Valuation clinic", at(21, "19:00"), "Guest Expert One"))
        assert r.status_code == 200, r.text


async def test_run_and_delete_and_tell_learners(client: AsyncClient) -> None:
    async with admin_client() as a:
        c = (await a.post(LIVE, json=body("Bond audit survival", at(25, "18:00"), "Guest Expert Two"))).json()

        # a learner registers, then the class moves: they're told
        from app.db import SessionLocal
        from app.models import LiveRegistration, Notification, User
        from sqlalchemy import select

        await signup_and_verify(client, "live-learner@example.com")
        async with SessionLocal() as db:
            u = await db.scalar(select(User).where(User.email == "live-learner@example.com"))
            db.add(LiveRegistration(user_id=u.id, live_id=c["id"]))
            await db.commit()
        r = await a.put(f"{LIVE}/{c['id']}", json=body("Bond audit survival", at(26, "18:00"), "Guest Expert Two"))
        assert r.status_code == 200
        async with SessionLocal() as db:
            notes = (await db.scalars(select(Notification.title).where(Notification.user_id == u.id, Notification.kind == "live_changed"))).all()
        assert notes == ["New time: Bond audit survival"]

        assert (await a.post(f"{LIVE}/{c['id']}/end")).status_code == 409  # not live yet
        assert (await a.post(f"{LIVE}/{c['id']}/start")).json()["status"] == "live"
        assert (await a.delete(f"{LIVE}/{c['id']}")).status_code == 409  # end it first
        assert (await a.post(f"{LIVE}/{c['id']}/end")).json()["status"] == "recorded"
        assert (await a.put(f"{LIVE}/{c['id']}", json=body("Bond audit survival", at(27, "18:00"), "Guest Expert Two"))).status_code == 409
        assert (await a.delete(f"{LIVE}/{c['id']}")).status_code == 200
        assert (await a.get(f"{LIVE}/{c['id']}")).status_code == 404

        stats = (await a.get(f"{LIVE}/stats")).json()
        assert set(stats) == {"live", "upcoming", "this_week", "recorded", "registrations", "clashes"}


async def test_staff_expert_by_account(client: AsyncClient) -> None:
    async with admin_client() as a:
        opts = (await a.get(f"{LIVE}/options")).json()
        assert {"slug": "hs-classification", "title": "HS classification in practice"} in opts["courses"]
        experts = opts["experts"]
        root = next(x for x in experts if x["email"] == "root@example.com")
        r = await a.post(LIVE, json={"title": "GIR 3 deep dive", "starts_at": at(30, "19:00"), "minutes": 60, "instructor_id": root["id"]})
        assert r.status_code == 201 and r.json()["expert"] == "Root Admin"
        # same account, overlapping: refused even with a different typed name
        r = await a.post(LIVE, json={"title": "Second class", "starts_at": at(30, "19:30"), "minutes": 30, "instructor_id": root["id"], "expert": "Other"})
        assert r.status_code == 409
        # no expert at all
        r = await a.post(LIVE, json={"title": "Nobody teaches", "starts_at": at(31, "19:00"), "minutes": 60})
        assert r.status_code == 422 and "expert" in r.json()["detail"]["fields"]


async def test_students_cannot_schedule(client: AsyncClient) -> None:
    await signup_and_verify(client, "live-student@example.com")
    await login(client, "live-student@example.com")
    assert (await client.get(LIVE)).status_code == 403


async def test_chat_fills_time_and_reports_clashes(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    day = (datetime.now(BD) + timedelta(days=40)).date().isoformat()
    sent: list[str] = []

    async def fake(cfg: object, system: str, prompt: str, schema: dict, **kw: object) -> dict:
        sent.append(system + prompt)
        return {
            "reply": "Thik ase, 40 din pore shondha 7 tay rakhlam.",
            "form": {"title": "Customs valuation Q&A", "description": "Bring your questions.", "course_slug": "no-such-course", "date": day, "time": "19:0", "minutes": 92},
            "suggestions": ["Schedule koro", "1 ghonta"],
            "action": "schedule",
            "reply_lang": "banglish",
        }

    monkeypatch.setattr(live_chat, "gemini_json", fake)
    async with admin_client() as a:
        # the expert already teaches at that time
        r = await a.post(LIVE, json=body("Existing class", f"{day}T19:30:00+06:00", "Guest Expert Three"))
        assert r.status_code == 201
        msgs = [{"role": "user", "text": "valuation niye ekta Q&A, 40 din pore shondha 7 tay"}]
        r = await a.post(f"{LIVE}/assistant", json={"messages": msgs, "form": {"expert": "Guest Expert Three"}})
        assert r.status_code == 200, r.text
        out = r.json()
        assert out["updates"] == {"title": "Customs valuation Q&A", "description": "Bring your questions.", "date": day, "time": "19:00", "minutes": 90}
        assert out["reply_lang"] == "banglish"
        assert [c["kind"] for c in out["clashes"]] == ["expert"] and out["slots"]
        assert out["ready"] is False and out["action"] == "none"  # a clash blocks "schedule it"
        assert "Guest Expert Three" not in sent[0]  # names never go to the AI
        # the next turn, with the date set, shows the AI the classes around it
        r = await a.post(f"{LIVE}/assistant", json={"messages": msgs, "form": {"expert": "Guest Expert Three", "date": day, "time": "19:00"}})
        assert "Existing class" in sent[-1] and "19:30–20:30" in sent[-1]

        # a free expert: ready, and "schedule koro" goes through
        r = await a.post(f"{LIVE}/assistant", json={"messages": msgs, "form": {"expert": "Free Guest"}})
        out = r.json()
        assert out["ready"] is True and out["action"] == "schedule" and [c["kind"] for c in out["clashes"]] == ["overlap"]


async def test_free_slots_skip_busy_times(client: AsyncClient) -> None:
    from app.db import SessionLocal
    from app.services.live import free_slots, from_bd

    day = (datetime.now(BD) + timedelta(days=50)).date().isoformat()
    async with admin_client() as a:
        for hhmm in ("19:00", "19:30", "18:30"):
            await a.post(LIVE, json=body(f"Busy {hhmm}", f"{day}T{hhmm}:00+06:00", f"Busy Guest {hhmm}", minutes=30))
    async with SessionLocal() as db:
        start = from_bd(day, "19:00")
        slots = await free_slots(db, start, 30, None, "Someone", now=datetime.now(UTC))
    local = [s.astimezone(BD).strftime("%H:%M") for s in slots]
    assert local and not {"18:30", "19:00", "19:30"} & set(local)
    assert all("09:00" <= t <= "21:30" for t in local)
