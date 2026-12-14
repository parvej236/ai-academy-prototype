"""Admin → Platform: security policies, billing, notifications, API keys and AI agents."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from httpx import ASGITransport, AsyncClient

from app.main import app
from tests.conftest import PASSWORD, login, signup_and_verify

ADMIN = "/api/v1/admin"
POLICY = {
    "min_password_length": 8,
    "require_letters_and_numbers": False,
    "max_failed_logins": 5,
    "lockout_minutes": 15,
    "session_days": 30,
    "max_devices": 0,
    "staff_login_code": False,
    "admin_ip_allowlist": [],
}


@asynccontextmanager
async def fresh() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@asynccontextmanager
async def as_root() -> AsyncIterator[AsyncClient]:
    async with fresh() as c:
        await login(c, "root@example.com")
        yield c


# ---------- security ----------
async def test_password_policy_applies_everywhere(client: AsyncClient) -> None:
    async with as_root() as a:
        r = await a.put(f"{ADMIN}/security/policy", json={**POLICY, "min_password_length": 12, "require_letters_and_numbers": True})
        assert r.status_code == 200, r.text
    r = await client.post("/api/v1/auth/signup", json={"name": "Short Pw", "email": "shortpw@example.com", "phone": "01911112222", "password": "abcdefghij"})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "weak_password"
    r = await client.post("/api/v1/auth/signup", json={"name": "Letters Only", "email": "letters@example.com", "phone": "01911112223", "password": "abcdefghijklmn"})
    assert r.status_code == 422 and "letters and numbers" in r.json()["detail"]["message"]
    await signup_and_verify(client, "goodpw@example.com", password="abcdefghij12")


async def test_device_limit_signs_out_the_oldest(client: AsyncClient) -> None:
    await signup_and_verify(client, "devices@example.com")
    async with as_root() as a:
        assert (await a.put(f"{ADMIN}/security/policy", json={**POLICY, "max_devices": 1})).status_code == 200
    async with fresh() as first, fresh() as second:
        await login(first, "devices@example.com")
        assert (await first.get("/api/v1/users/me")).status_code == 200
        await login(second, "devices@example.com")
        assert (await second.get("/api/v1/users/me")).status_code == 200
        assert (await first.get("/api/v1/users/me")).status_code == 401


async def test_staff_need_an_emailed_code(client: AsyncClient) -> None:
    async with as_root() as a:
        assert (await a.put(f"{ADMIN}/security/policy", json={**POLICY, "staff_login_code": True})).status_code == 200
    r = await client.post("/api/v1/auth/login", json={"identifier": "root@example.com", "password": PASSWORD})
    assert r.status_code == 401 and r.json()["detail"]["code"] == "code_required"
    code = r.json()["detail"]["dev_code"]
    assert (await client.post("/api/v1/auth/login", json={"identifier": "root@example.com", "password": PASSWORD, "code": "000000" if code != "000000" else "111111"})).status_code == 400
    r = await client.post("/api/v1/auth/login", json={"identifier": "root@example.com", "password": PASSWORD, "code": code})
    assert r.status_code == 200, r.text
    # students aren't asked
    await signup_and_verify(client, "nocode@example.com")
    async with fresh() as s:
        await login(s, "nocode@example.com")


async def test_ip_allowlist_blocks_admin_but_not_learning(client: AsyncClient) -> None:
    async with as_root() as a:
        # can't save a list that locks yourself out (the test client has no IP)
        r = await a.put(f"{ADMIN}/security/policy", json={**POLICY, "admin_ip_allowlist": ["10.0.0.0/8"]})
        assert r.status_code == 400 and r.json()["detail"]["code"] == "would_lock_out"
        r = await a.put(f"{ADMIN}/security/policy", json={**POLICY, "admin_ip_allowlist": ["not an ip"]})
        assert r.status_code == 422
        h = {"x-forwarded-for": "10.1.2.3"}
        assert (await a.put(f"{ADMIN}/security/policy", json={**POLICY, "admin_ip_allowlist": ["10.0.0.0/8"]}, headers=h)).status_code == 200
        assert (await a.get(f"{ADMIN}/users", headers=h)).status_code == 200
        r = await a.get(f"{ADMIN}/users", headers={"x-forwarded-for": "192.168.1.9"})
        assert r.status_code == 403 and r.json()["detail"]["code"] == "ip_blocked"
        assert (await a.get("/api/v1/users/me", headers={"x-forwarded-for": "192.168.1.9"})).status_code == 200
        csv = await a.get(f"{ADMIN}/security/audit-log.csv", headers=h)
        assert csv.status_code == 200 and csv.text.startswith("time,who,action")


# ---------- billing ----------
async def test_give_refund_and_plans(client: AsyncClient) -> None:
    user = await signup_and_verify(client, "payer@example.com")
    async with as_root() as a:
        r = await a.post(f"{ADMIN}/subscriptions", json={"email": "payer@example.com", "plan_id": "monthly", "months": 2, "payment": "cash", "amount": 3000})
        assert r.status_code == 201, r.text
        sub = r.json()
        assert sub["live"] and sub["plan_name"] == "Monthly"
        assert (await client.get("/api/v1/users/me")).json()["plan"] == "monthly"
        # extend, cancel, resume
        assert (await a.post(f"{ADMIN}/subscriptions/{sub['id']}", json={"action": "extend", "days": 10})).status_code == 200
        assert (await a.post(f"{ADMIN}/subscriptions/{sub['id']}", json={"action": "cancel"})).json()["status"] == "cancelled"
        assert (await a.post(f"{ADMIN}/subscriptions/{sub['id']}", json={"action": "resume"})).json()["status"] == "active"
        pays = (await a.get(f"{ADMIN}/payments", params={"q": "payer@example.com"})).json()
        assert pays["total"] == 1 and pays["items"][0]["method"] == "Cash" and pays["items"][0]["what"] == "Monthly"
        r = await a.post(f"{ADMIN}/payments/{pays['items'][0]['id']}/refund", json={"reason": "test"})
        assert r.status_code == 200 and r.json()["status"] == "refunded"
        assert (await a.post(f"{ADMIN}/payments/{pays['items'][0]['id']}/refund", json={})).status_code == 400
        assert (await client.get("/api/v1/users/me")).json()["plan"] == "none"
        stats = (await a.get(f"{ADMIN}/billing/stats")).json()
        assert stats["refunded_month"] >= 3000 and len(stats["revenue_by_month"]) == 6
        # plans: change a price; the last plan on sale stays on sale
        plans = (await a.get(f"{ADMIN}/plans")).json()
        m = next(p for p in plans if p["id"] == "monthly")
        r = await a.put(f"{ADMIN}/plans/monthly", json={**m, "price": 1700, "features": ["All courses"]})
        assert r.status_code == 200 and next(p for p in r.json() if p["id"] == "monthly")["price"] == 1700
        assert next(p for p in (await client.get("/api/v1/plans")).json() if p["id"] == "monthly")["price"] == 1700
        await a.put(f"{ADMIN}/plans/firm", json={**next(p for p in plans if p["id"] == "firm"), "active": False})
        r = await a.put(f"{ADMIN}/plans/monthly", json={**m, "active": False})
        assert r.status_code == 400
        await a.put(f"{ADMIN}/plans/firm", json={**next(p for p in plans if p["id"] == "firm"), "active": True})
    # notifications for the plan and the refund reached the bell
    kinds = {n["kind"] for n in (await client.get("/api/v1/me/notifications")).json()["items"]}
    assert {"welcome", "subscription_started", "payment_refunded"} <= kinds
    assert user


# ---------- notifications ----------
async def test_rules_and_announcements(client: AsyncClient) -> None:
    await signup_and_verify(client, "listener@example.com")
    async with as_root() as a:
        rules = (await a.get(f"{ADMIN}/notifications/rules")).json()
        assert any(r["event"] == "password_changed" and r["email_locked"] for r in rules)
        # switch the welcome off: the next new account gets none
        assert (await a.put(f"{ADMIN}/notifications/rules", json={"welcome": {"in_app": False, "email": False}})).status_code == 200
        prev = (await a.post(f"{ADMIN}/announcements/preview", json={"audience": "students"})).json()
        assert prev["recipients"] >= 1
        r = await a.post(f"{ADMIN}/announcements", json={"audience": "all", "title": "Eid holiday", "body": "The office is closed on Thursday.", "href": "/about", "channels": ["in_app", "email"]})
        assert r.status_code == 201, r.text
        ann = r.json()
        assert ann["recipients"] >= 2 and ann["emails_queued"] == ann["recipients"]
        assert (await a.post(f"{ADMIN}/announcements", json={"audience": "all", "title": "Bad", "body": "Link elsewhere", "href": "https://evil.example", "channels": ["in_app"]})).status_code == 422
    async with fresh() as quiet:
        await signup_and_verify(quiet, "quiet@example.com")
        assert not any(n["kind"] == "welcome" for n in (await quiet.get("/api/v1/me/notifications")).json()["items"])
    mine = (await client.get("/api/v1/me/notifications")).json()
    assert mine["unread"] >= 1 and any(n["title"] == "Eid holiday" for n in mine["items"])
    assert (await client.post("/api/v1/me/notifications/read-all")).status_code == 200
    assert (await client.get("/api/v1/me/notifications")).json()["unread"] == 0
    async with as_root() as a:
        listed = (await a.get(f"{ADMIN}/announcements")).json()
        assert listed["items"][0]["read"] >= 1
        assert (await a.delete(f"{ADMIN}/announcements/{ann['id']}")).status_code == 200
    assert not any(n["title"] == "Eid holiday" for n in (await client.get("/api/v1/me/notifications")).json()["items"])


# ---------- API keys ----------
async def test_api_keys_open_only_their_scopes(client: AsyncClient) -> None:
    async with as_root() as a:
        r = await a.post(f"{ADMIN}/api-keys", json={"name": "BI export", "scopes": ["reports:read", "courses:read"], "expires_in_days": 30})
        assert r.status_code == 201, r.text
        secret, key = r.json()["secret"], r.json()["key"]
        assert secret.startswith("aia_") and key["prefix"] == secret[:12]
        assert all("secret" not in k for k in (await a.get(f"{ADMIN}/api-keys")).json())
    h = {"Authorization": f"Bearer {secret}"}
    r = await client.get("/api/v1/ext/reports/summary", headers=h)
    assert r.status_code == 200 and "accounts" in r.json()
    assert (await client.get("/api/v1/ext/courses", headers={"X-API-Key": secret})).status_code == 200
    assert (await client.get("/api/v1/ext/users", headers=h)).status_code == 403
    assert (await client.get("/api/v1/ext/users")).status_code == 401
    async with as_root() as a:
        used = next(k for k in (await a.get(f"{ADMIN}/api-keys")).json() if k["id"] == key["id"])
        assert used["uses"] == 2 and used["last_used_at"]
        rot = (await a.post(f"{ADMIN}/api-keys/{key['id']}/rotate")).json()
        assert (await client.get("/api/v1/ext/courses", headers=h)).status_code == 401
        h2 = {"Authorization": f"Bearer {rot['secret']}"}
        assert (await client.get("/api/v1/ext/courses", headers=h2)).status_code == 200
        assert (await a.delete(f"{ADMIN}/api-keys/{key['id']}")).status_code == 200
        assert (await client.get("/api/v1/ext/courses", headers=h2)).status_code == 401
    # someone with only "integrations" can't make a key for user data
    helper = await signup_and_verify(client, "keymaker@example.com")
    async with as_root() as a:
        rid = (await a.post(f"{ADMIN}/roles", json={"name": "Integrations only", "permissions": ["integrations"]})).json()["id"]
        await a.patch(f"{ADMIN}/users/{helper['id']}", json={"role_ids": [rid]})
    r = await client.post(f"{ADMIN}/api-keys", json={"name": "Sneaky", "scopes": ["users:read"]})
    assert r.status_code == 403
    assert {s["key"]: s["allowed"] for s in (await client.get(f"{ADMIN}/api-keys/scopes")).json()}["users:read"] is False
    status = {s["id"]: s["state"] for s in (await client.get(f"{ADMIN}/settings/status")).json()}
    assert status["payments"] == "demo" and status["smtp"] in ("connected", "not_set_up")


# ---------- AI agents ----------
async def test_agents_can_be_switched_off_and_limited(client: AsyncClient) -> None:
    async with as_root() as a:
        data = (await a.get(f"{ADMIN}/ai/agents")).json()
        assert {x["id"] for x in data["agents"]} == {"course_writer", "question_writer", "live_scheduler", "lesson_assistant", "lesson_tutor"}
        r = await a.put(f"{ADMIN}/ai/agents/course_writer", json={"enabled": False, "model": "", "temperature": 0.2})
        assert r.status_code == 200
        assert next(x for x in r.json()["agents"] if x["id"] == "course_writer")["enabled"] is False
        r = await a.post(f"{ADMIN}/courses/assistant", json={"messages": [{"role": "user", "text": "A course on VAT"}]})
        assert r.status_code == 503 and r.json()["detail"]["code"] == "agent_off"
        assert (await a.put(f"{ADMIN}/ai/limits", json={"daily_limit": 5})).json()["daily_limit"] == 5
        assert (await a.put(f"{ADMIN}/ai/agents/nope", json={"enabled": True, "temperature": 0.2})).status_code == 404
        assert (await a.put(f"{ADMIN}/ai/agents/site_assistant", json={"enabled": True, "temperature": 0.2})).status_code == 404
        usage = (await a.get(f"{ADMIN}/ai/usage")).json()
        assert len(usage["by_day"]) == 14
        assert (await a.get(f"{ADMIN}/ai/runs")).status_code == 200
    # the "Ask AI Academy" assistant was removed from the whole application
    await signup_and_verify(client, "asker@example.com")
    r = await client.post("/api/v1/assistant/ask", json={"question": "Where are the books?"})
    assert r.status_code == 404


async def test_daily_limit_counts_only_the_lesson_assistant(client: AsyncClient, monkeypatch) -> None:
    """Planning and scheduling chats don't use up anyone's lesson-assistant quota."""
    import uuid

    from app.core.errors import ApiError
    from app.db import SessionLocal
    from app.models import AiRun, User
    from app.services import agents
    from app.services.ai_settings import AiConfig

    async def ready(_db):  # pretend a key is saved, so the limit is what decides
        return AiConfig(api_key="test-key", model="gemini-test", source="admin")

    monkeypatch.setattr(agents, "get_ai_config", ready)
    me = await signup_and_verify(client, "quota@example.com")
    async with as_root() as a:
        await a.put(f"{ADMIN}/ai/limits", json={"daily_limit": 2})
    async with SessionLocal() as db:
        user = await db.get(User, uuid.UUID(me["id"]))
        db.add_all([AiRun(agent="course_writer", user_id=user.id, model="m", ok=True, ms=1, task="t") for _ in range(3)])
        await db.commit()
        await agents.agent_config(db, "lesson_assistant", user)  # course writer runs don't count
        db.add_all([AiRun(agent="lesson_assistant", user_id=user.id, model="m", ok=True, ms=1, task="t") for _ in range(2)])
        await db.commit()
        try:
            await agents.agent_config(db, "lesson_assistant", user)
            raise AssertionError("the limit should stop a third lesson-assistant call")
        except ApiError as e:
            assert e.status_code == 429
        await agents.agent_config(db, "course_writer", user)  # the course writer isn't limited
    async with as_root() as a:
        await a.put(f"{ADMIN}/ai/limits", json={"daily_limit": 50})
