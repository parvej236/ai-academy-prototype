"""Dynamic roles: permissions decide what each part of the admin panel
allows, people can hold several roles, and nobody can hand out more access
than they have. Also the email (SMTP) and Google sign-in settings."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from httpx import ASGITransport, AsyncClient

from app.main import app
from tests.conftest import login, role_id, signup_and_verify

ADMIN = "/api/v1/admin"


@asynccontextmanager
async def as_root() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        await login(c, "root@example.com")
        yield c


async def make_role(a: AsyncClient, name: str, perms: list[str]) -> str:
    r = await a.post(f"{ADMIN}/roles", json={"name": name, "description": "test", "permissions": perms})
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def test_catalog_and_builtin_roles(client: AsyncClient) -> None:
    async with as_root() as a:
        groups = (await a.get(f"{ADMIN}/permissions")).json()
        keys = {i["key"] for g in groups for i in g["items"]}
        assert {"mentor.panel", "courses", "users", "roles", "books", "integrations"} <= keys
        roles = {r["key"]: r for r in (await a.get(f"{ADMIN}/roles")).json()}
        assert roles["super_admin"]["system"] and roles["super_admin"]["permissions"] == ["*"]
        assert roles["mentor"]["permissions"] == ["mentor.panel"]
        # built-ins can't be deleted, and Super admin can't be changed
        assert (await a.delete(f"{ADMIN}/roles/{roles['mentor']['id']}")).status_code == 400
        r = await a.patch(f"{ADMIN}/roles/{roles['super_admin']['id']}", json={"name": "Super admin", "permissions": ["books"]})
        assert r.status_code == 400
    # a student can't see roles
    await signup_and_verify(client, "nosy@example.com")
    assert (await client.get(f"{ADMIN}/roles")).status_code == 403


async def test_custom_role_opens_only_its_features(client: AsyncClient) -> None:
    user = await signup_and_verify(client, "bookkeeper@example.com")
    async with as_root() as a:
        rid = await make_role(a, "Book keeper", ["books"])
        r = await a.patch(f"{ADMIN}/users/{user['id']}", json={"role_ids": [rid]})
        assert r.status_code == 200 and r.json()["permissions"] == ["books"]
    me = (await client.get("/api/v1/users/me")).json()
    assert me["panels"] == ["student", "admin"]
    assert (await client.get(f"{ADMIN}/books")).status_code == 200
    assert (await client.get(f"{ADMIN}/users")).status_code == 403
    assert (await client.get(f"{ADMIN}/courses")).status_code == 403
    assert (await client.get(f"{ADMIN}/settings/mail")).status_code == 403


async def test_mentor_and_admin_role_together(client: AsyncClient) -> None:
    user = await signup_and_verify(client, "both@example.com")
    async with as_root() as a:
        mentor = await role_id(a, "mentor")
        support = await make_role(a, "Support desk", ["users"])
        r = await a.patch(f"{ADMIN}/users/{user['id']}", json={"role_ids": [mentor, support]})
        assert r.status_code == 200
        assert sorted(x["name"] for x in r.json()["roles"]) == ["Mentor", "Support desk"]
    me = (await client.get("/api/v1/users/me")).json()
    assert me["panels"] == ["student", "mentor", "admin"]
    assert set(me["permissions"]) == {"mentor.panel", "users"}


async def test_no_privilege_escalation(client: AsyncClient) -> None:
    user = await signup_and_verify(client, "helpdesk@example.com")
    other = await signup_and_verify(AsyncClient(transport=ASGITransport(app=app), base_url="http://test"), "junior@example.com")
    async with as_root() as a:
        helpdesk = await make_role(a, "Helpdesk", ["users", "roles"])
        books = await make_role(a, "Books only", ["books"])
        await a.patch(f"{ADMIN}/users/{user['id']}", json={"role_ids": [helpdesk]})
        root_me = (await a.get("/api/v1/users/me")).json()
        super_id = await role_id(a, "super_admin")
    # can't change their own roles at all
    r = await client.patch(f"{ADMIN}/users/{user['id']}", json={"role_ids": [helpdesk, super_id]})
    assert r.status_code == 400
    # can't make anyone super admin
    r = await client.patch(f"{ADMIN}/users/{other['id']}", json={"role_ids": [super_id]})
    assert r.status_code == 403
    # can't give a role holding access they lack
    r = await client.patch(f"{ADMIN}/users/{other['id']}", json={"role_ids": [books]})
    assert r.status_code == 403
    # can't add a permission they lack to a role, or make a role with one
    r = await client.patch(f"{ADMIN}/roles/{helpdesk}", json={"name": "Helpdesk", "permissions": ["users", "roles", "billing"]})
    assert r.status_code == 403
    assert (await client.post(f"{ADMIN}/roles", json={"name": "Sneaky", "permissions": ["ai"]})).status_code == 403
    # full access can't be put in a custom role at all
    assert (await client.post(f"{ADMIN}/roles", json={"name": "Sneaky 2", "permissions": ["*"]})).status_code == 422
    # can't touch the super admin's account
    assert (await client.patch(f"{ADMIN}/users/{root_me['id']}", json={"status": "suspended"})).status_code == 403
    # but can make a role within their own access, and give it
    r = await client.post(f"{ADMIN}/roles", json={"name": "Junior helpdesk", "permissions": ["users"]})
    assert r.status_code == 201
    r = await client.patch(f"{ADMIN}/users/{other['id']}", json={"role_ids": [r.json()["id"]]})
    assert r.status_code == 200


async def test_last_super_admin_is_kept(client: AsyncClient) -> None:
    async with as_root() as a:
        me = (await a.get("/api/v1/users/me")).json()
        r = await a.patch(f"{ADMIN}/users/{me['id']}", json={"role_ids": []})
        assert r.status_code == 400
        assert (await a.patch(f"{ADMIN}/users/{me['id']}", json={"status": "suspended"})).status_code == 400


async def test_deleting_a_role_removes_access(client: AsyncClient) -> None:
    user = await signup_and_verify(client, "temp.staff@example.com")
    async with as_root() as a:
        rid = await make_role(a, "Temporary", ["analytics"])
        await a.patch(f"{ADMIN}/users/{user['id']}", json={"role_ids": [rid]})
        assert (await a.get(f"{ADMIN}/roles")).json()[-1]["users"] >= 0
        r = await a.delete(f"{ADMIN}/roles/{rid}")
        assert r.status_code == 200 and "1 person" in r.json()["message"]
    me = (await client.get("/api/v1/users/me")).json()
    assert me["panels"] == ["student"] and me["roles"] == []


async def test_mail_settings_hide_password_and_test_send(client: AsyncClient, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    import smtplib

    from app.routers import admin_settings

    sent: list[tuple[str, str]] = []

    async def fake_send(cfg, to, subject, body):  # type: ignore[no-untyped-def]
        if cfg.password != "abcdefghijklmnop":
            raise smtplib.SMTPAuthenticationError(535, b"bad")
        sent.append((cfg.from_email, to))

    monkeypatch.setattr(admin_settings, "send_email", fake_send)
    form = {"host": "smtp.gmail.com", "port": 587, "security": "starttls", "username": "academy@gmail.com", "from_email": "academy@gmail.com", "from_name": "AI Academy"}
    async with as_root() as a:
        assert (await a.get(f"{ADMIN}/settings/mail")).json()["configured"] is False
        # a username needs a password
        r = await a.put(f"{ADMIN}/settings/mail", json=form)
        assert r.status_code == 422
        # Gmail App Passwords come with spaces; they're dropped
        r = await a.put(f"{ADMIN}/settings/mail", json={**form, "password": "abcd efgh ijkl mnop"})
        assert r.status_code == 200, r.text
        out = r.json()
        assert out["configured"] and out["password_set"] and out["source"] == "admin" and "password" not in out
        # the test uses the saved password when the form leaves it empty
        r = await a.post(f"{ADMIN}/settings/mail/test", json={**form, "to": "me@example.com"})
        assert r.json()["ok"] and sent == [("academy@gmail.com", "me@example.com")]
        # a wrong password gets Gmail-specific advice
        r = await a.post(f"{ADMIN}/settings/mail/test", json={**form, "password": "wrong-one", "to": "me@example.com"})
        assert not r.json()["ok"] and "App Password" in r.json()["message"]
        # the stored password is encrypted
        from sqlalchemy import select

        from app.db import SessionLocal
        from app.models import AppSetting

        async with SessionLocal() as db:
            row = await db.scalar(select(AppSetting).where(AppSetting.key == "mail"))
            assert row and row.secret and "abcdefghijklmnop" not in row.secret
        assert (await a.delete(f"{ADMIN}/settings/mail")).json()["configured"] is False


async def test_google_settings_drive_the_login_page(client: AsyncClient) -> None:
    cid = "1234567890-abcdefghijklmnop.apps.googleusercontent.com"
    async with as_root() as a:
        r = await a.put(f"{ADMIN}/settings/google", json={"enabled": True, "client_id": "not-a-client-id"})
        assert r.status_code == 422
        r = await a.put(f"{ADMIN}/settings/google", json={"enabled": True, "client_id": cid})
        assert r.status_code == 200 and r.json()["enabled"]
        assert (await client.get("/api/v1/auth/providers")).json()["google"] == {"client_id": cid}
        await a.put(f"{ADMIN}/settings/google", json={"enabled": False, "client_id": cid})
        assert (await client.get("/api/v1/auth/providers")).json()["google"] is None


async def test_nobody_changes_their_own_roles(client: AsyncClient) -> None:
    async with as_root() as a:
        me = (await a.get("/api/v1/users/me")).json()
        mentor = await role_id(a, "mentor")
        r = await a.patch(f"{ADMIN}/users/{me['id']}", json={"role_ids": [r["id"] for r in me["roles"]] + [mentor]})
        assert r.status_code == 400 and r.json()["detail"]["code"] == "self_roles"
        # sending the same roles back (an unchanged form) is fine
        r = await a.patch(f"{ADMIN}/users/{me['id']}", json={"role_ids": [r["id"] for r in me["roles"]], "occupation": "Owner"})
        assert r.status_code == 200 and r.json()["occupation"] == "Owner"


async def test_role_changes_apply_at_once(client: AsyncClient) -> None:
    """Editing a role's permissions changes what its holders can open, with no re-login."""
    user = await signup_and_verify(client, "editor.live@example.com")
    async with as_root() as a:
        rid = await make_role(a, "Drive keeper", ["documents"])
        await a.patch(f"{ADMIN}/users/{user['id']}", json={"role_ids": [rid]})
        assert (await client.get(f"{ADMIN}/drive")).status_code == 200
        assert (await client.get(f"{ADMIN}/departments")).status_code == 403
        r = await a.patch(f"{ADMIN}/roles/{rid}", json={"name": "Drive keeper", "description": "", "permissions": ["courses"]})
        assert r.status_code == 200 and r.json()["permissions"] == ["courses"]
        assert (await client.get(f"{ADMIN}/drive")).status_code == 403
        assert (await client.get(f"{ADMIN}/departments")).status_code == 200
        # an unknown permission is refused
        r = await a.patch(f"{ADMIN}/roles/{rid}", json={"name": "Drive keeper", "permissions": ["enrolments"]})
        assert r.status_code == 422
        # names stay unique
        assert (await a.post(f"{ADMIN}/roles", json={"name": "drive KEEPER", "permissions": []})).status_code == 409
