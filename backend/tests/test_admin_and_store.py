from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from httpx import ASGITransport, AsyncClient

from app.main import app
from tests.conftest import PASSWORD, login, role_id, signup_and_verify

ADMIN = "/api/v1/admin"


@asynccontextmanager
async def admin_client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        await login(c, "root@example.com")
        yield c


async def test_students_cannot_use_admin(client: AsyncClient) -> None:
    await signup_and_verify(client, "student1@example.com")
    r = await client.get(f"{ADMIN}/users")
    assert r.status_code == 403


async def test_admin_lists_filters_and_creates(client: AsyncClient) -> None:
    async with admin_client() as a:
        mentor = await role_id(a, "mentor")
        r = await a.post(f"{ADMIN}/users", json={"name": "New Mentor", "email": "mentor1@example.com", "phone": "01700000101", "role_ids": [mentor]})
        assert r.status_code == 201, r.text
        temp = r.json()["temporary_password"]
        assert temp and [x["key"] for x in r.json()["user"]["roles"]] == ["mentor"]
        r = await a.get(f"{ADMIN}/users", params={"role": mentor, "q": "mentor1"})
        assert r.json()["total"] == 1
        r = await a.get(f"{ADMIN}/users", params={"role": "student", "q": "mentor1"})
        assert r.json()["total"] == 0
        r = await a.get(f"{ADMIN}/users/stats")
        assert next(x for x in r.json()["by_role"] if x["id"] == mentor)["users"] >= 1
    await login(client, "mentor1@example.com", temp)


async def test_suspend_ends_sessions_and_blocks_login(client: AsyncClient) -> None:
    user = await signup_and_verify(client, "victim@example.com")
    async with admin_client() as a:
        r = await a.patch(f"{ADMIN}/users/{user['id']}", json={"status": "suspended"})
        assert r.status_code == 200 and r.json()["status"] == "suspended"
    assert (await client.get("/api/v1/users/me")).status_code in (401, 403)
    r = await client.post("/api/v1/auth/login", json={"identifier": "victim@example.com", "password": PASSWORD})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "account_suspended"


async def test_role_change_takes_effect_now(client: AsyncClient) -> None:
    user = await signup_and_verify(client, "promoted@example.com")
    assert (await client.get(f"{ADMIN}/users")).status_code == 403
    async with admin_client() as a:
        r = await a.patch(f"{ADMIN}/users/{user['id']}", json={"role_ids": [await role_id(a, "super_admin")]})
        assert r.status_code == 200, r.text
    # same session, next request: the new access is there
    assert (await client.get(f"{ADMIN}/users")).status_code == 200


async def test_admin_cannot_lock_themselves_out(client: AsyncClient) -> None:
    async with admin_client() as a:
        me = (await a.get("/api/v1/users/me")).json()
        r = await a.patch(f"{ADMIN}/users/{me['id']}", json={"role_ids": []})
        assert r.status_code == 400 and r.json()["detail"]["code"] in ("self_lockout", "self_roles", "last_super_admin")


async def test_close_account_removes_personal_data(client: AsyncClient) -> None:
    user = await signup_and_verify(client, "leaver@example.com", "01799999999")
    async with admin_client() as a:
        r = await a.delete(f"{ADMIN}/users/{user['id']}")
        assert r.status_code == 200
        r = await a.get(f"{ADMIN}/users/{user['id']}")
        assert r.status_code == 404
        log = (await a.get(f"{ADMIN}/audit-log", params={"action": "admin.user_closed"})).json()
        assert log["total"] >= 1
    # the email can be used again
    await signup_and_verify(client, "leaver@example.com")


async def test_plan_gate_and_subscription(client: AsyncClient) -> None:
    await signup_and_verify(client, "learner@example.com")
    r = await client.post("/api/v1/me/enrolments", json={"course_slug": "hs-classification"})
    assert r.status_code == 402 and r.json()["detail"]["code"] == "plan_required"
    r = await client.post("/api/v1/me/subscription", json={"plan_id": "monthly", "method": "bKash"})
    assert r.status_code == 201 and r.json()["plan"] == "monthly"
    r = await client.post("/api/v1/me/enrolments", json={"course_slug": "hs-classification"})
    assert r.status_code == 201 and r.json()["total_lessons"] == 2
    r = await client.put("/api/v1/me/progress/hs-1", json={"done": True})
    assert r.status_code == 200
    r = await client.get("/api/v1/me/enrolments")
    assert r.json()[0]["progress"] == 50


async def test_guest_order_stock_and_cancel(client: AsyncClient) -> None:
    order = {"customer": "Guest Buyer", "phone": "01711-000000", "delivery": "pickup", "payment": "Cash at the stall", "items": [{"book_id": "paper-book", "qty": 2}]}
    r = await client.post("/api/v1/orders", json=order)
    assert r.status_code == 201, r.text
    o = r.json()
    assert o["total"] == 1000 and o["status"] == "pending" and o["id"].startswith("BK-")
    # stock is now 0: the next order is refused
    r = await client.post("/api/v1/orders", json={**order, "items": [{"book_id": "paper-book", "qty": 1}]})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "out_of_stock"
    # anyone with the code can open the order (pickup QR)
    assert (await client.get(f"/api/v1/orders/{o['id']}")).status_code == 200
    async with admin_client() as a:
        r = await a.patch(f"{ADMIN}/orders/{o['id']}", json={"status": "cancelled"})
        assert r.status_code == 200
    book = (await client.get("/api/v1/books/paper-book")).json()
    assert book["stock"] == 2  # cancelled copies went back on the shelf


async def test_ebooks_and_courier_rules(client: AsyncClient) -> None:
    r = await client.post("/api/v1/orders", json={"customer": "Reader", "phone": "01700000009", "delivery": "courier", "payment": "Cash at the stall", "items": [{"book_id": "ebook", "qty": 1}]})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "bad_payment"
    r = await client.post("/api/v1/orders", json={"customer": "Reader", "phone": "01700000009", "delivery": "courier", "payment": "bKash", "items": [{"book_id": "ebook", "qty": 1}]})
    assert r.status_code == 201 and r.json()["delivery"] == "pickup" and r.json()["delivery_fee"] == 0
    r = await client.post("/api/v1/orders", json={"customer": "Reader", "phone": "01700000009", "delivery": "courier", "payment": "bKash", "items": [{"book_id": "paper-book", "qty": 1}]})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "address_required"


async def test_admin_edits_email_and_details(client: AsyncClient) -> None:
    user = await signup_and_verify(client, "editme@example.com")
    await signup_and_verify(client, "taken@example.com")
    async with admin_client() as a:
        r = await a.patch(f"{ADMIN}/users/{user['id']}", json={"email": "Taken@example.com"})
        assert r.status_code == 409 and r.json()["detail"]["code"] == "email_taken"
        r = await a.patch(f"{ADMIN}/users/{user['id']}", json={"email": "Edited@Example.com", "name": "Edited Name", "org": "New Co"})
        assert r.status_code == 200
        d = r.json()
        assert d["email"] == "edited@example.com" and d["name"] == "Edited Name" and d["org"] == "New Co"
    await login(client, "edited@example.com")


async def test_admin_user_needs_mobile(client: AsyncClient) -> None:
    async with admin_client() as a:
        r = await a.post(f"{ADMIN}/users", json={"name": "No Mobile", "email": "nomobile@example.com"})
        assert r.status_code == 422 and "phone" in r.json()["detail"]["fields"]
        r = await a.post(f"{ADMIN}/users", json={"name": "Has Mobile", "email": "hasmobile@example.com", "phone": "01700000202"})
        assert r.status_code == 201
        uid = r.json()["user"]["id"]
        r = await a.patch(f"{ADMIN}/users/{uid}", json={"phone": None})
        assert r.status_code == 422 and r.json()["detail"]["fields"]["phone"] == "Enter a mobile number."


async def test_admin_account_actions(client: AsyncClient) -> None:
    """Set a new password (typed or generated), send a reset code, unlock and sign out."""
    user = await signup_and_verify(client, "actions@example.com")
    uid = user["id"]
    async with admin_client() as a:
        # typed password: old one stops working, they're signed out
        r = await a.post(f"{ADMIN}/users/{uid}/password", json={"password": "Brand-new-pass-9"})
        assert r.status_code == 200 and r.json()["temporary_password"] is None
        assert (await client.get("/api/v1/users/me")).status_code == 401
        bad = await client.post("/api/v1/auth/login", json={"identifier": "actions@example.com", "password": PASSWORD})
        assert bad.status_code == 401
        await login(client, "actions@example.com", "Brand-new-pass-9")
        # too short is refused by the password policy
        assert (await a.post(f"{ADMIN}/users/{uid}/password", json={"password": "short"})).status_code == 422
        # generated password
        r = await a.post(f"{ADMIN}/users/{uid}/password", json={})
        temp = r.json()["temporary_password"]
        assert r.status_code == 200 and temp
        await login(client, "actions@example.com", temp)

        assert (await a.post(f"{ADMIN}/users/{uid}/send-reset")).status_code == 200
        assert (await a.post(f"{ADMIN}/users/{uid}/unlock")).status_code == 200
        r = await a.post(f"{ADMIN}/users/{uid}/revoke-sessions")
        assert r.status_code == 200
        assert (await client.get("/api/v1/users/me")).status_code == 401
        detail = (await a.get(f"{ADMIN}/users/{uid}")).json()
        assert detail["active_sessions"] == 0
