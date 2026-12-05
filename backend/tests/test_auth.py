from httpx import AsyncClient

from tests.conftest import PASSWORD, login, signup_and_verify

A = "/api/v1/auth"


async def test_signup_verify_and_me(client: AsyncClient) -> None:
    user = await signup_and_verify(client, "Alice@Example.com", "01711111111")
    assert user["email"] == "alice@example.com"  # stored lower-case
    assert user["status"] == "active" and user["email_verified"] and user["plan"] == "none"
    r = await client.get("/api/v1/users/me")
    assert r.status_code == 200 and r.json()["id"] == user["id"]


async def test_duplicate_email_and_phone(client: AsyncClient) -> None:
    await signup_and_verify(client, "bob@example.com", "01722222222")
    r = await client.post(f"{A}/signup", json={"name": "Bob Again", "email": "BOB@example.com", "password": PASSWORD})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "email_taken"
    r = await client.post(f"{A}/signup", json={"name": "Someone", "email": "other@example.com", "phone": "01722222222", "password": PASSWORD})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "phone_taken"


async def test_validation_messages(client: AsyncClient) -> None:
    r = await client.post(f"{A}/signup", json={"name": "Al", "email": "not-an-email", "phone": "123", "password": "short"})
    assert r.status_code == 422
    fields = r.json()["detail"]["fields"]
    assert {"name", "email", "phone", "password"} <= set(fields)
    assert "11-digit" in fields["phone"]


async def test_unverified_cannot_log_in(client: AsyncClient) -> None:
    r = await client.post(f"{A}/signup", json={"name": "Pending Pat", "email": "pat@example.com", "password": PASSWORD})
    assert r.status_code == 201
    r = await client.post(f"{A}/login", json={"identifier": "pat@example.com", "password": PASSWORD})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "email_unverified"


async def test_wrong_code_counts_attempts(client: AsyncClient) -> None:
    r = await client.post(f"{A}/signup", json={"name": "Code Tester", "email": "codes@example.com", "password": PASSWORD})
    real = r.json()["dev_code"]
    wrong = "000000" if real != "000000" else "111111"
    for _ in range(5):
        r = await client.post(f"{A}/verify-email", json={"email": "codes@example.com", "code": wrong})
        assert r.status_code == 400
    # the real code no longer works after too many attempts
    r = await client.post(f"{A}/verify-email", json={"email": "codes@example.com", "code": real})
    assert r.status_code == 429 and r.json()["detail"]["code"] == "code_locked"


async def test_login_by_phone_and_wrong_password_lockout(client: AsyncClient) -> None:
    await signup_and_verify(client, "carol@example.com", "01733333333")
    await client.post(f"{A}/logout")
    await login(client, "01733333333")  # mobile number works as the identifier
    await client.post(f"{A}/logout")
    for _ in range(5):
        r = await client.post(f"{A}/login", json={"identifier": "carol@example.com", "password": "wrong-password"})
        assert r.status_code == 401
    r = await client.post(f"{A}/login", json={"identifier": "carol@example.com", "password": PASSWORD})
    assert r.status_code == 423 and r.json()["detail"]["code"] == "account_locked"


async def test_unknown_account_same_error(client: AsyncClient) -> None:
    r = await client.post(f"{A}/login", json={"identifier": "nobody@example.com", "password": PASSWORD})
    assert r.status_code == 401 and r.json()["detail"]["code"] == "invalid_credentials"


async def test_refresh_rotates_and_reuse_ends_family(client: AsyncClient) -> None:
    await signup_and_verify(client, "dave@example.com")
    old = client.cookies.get("aia_refresh")
    r = await client.post(f"{A}/refresh")
    assert r.status_code == 200
    new = client.cookies.get("aia_refresh")
    assert new and new != old
    # replaying the old token after the grace window looks like theft
    from datetime import timedelta

    from sqlalchemy import update

    from app.core.security import now, sha256
    from app.db import SessionLocal
    from app.models import AuthSession

    async with SessionLocal() as db:
        await db.execute(update(AuthSession).where(AuthSession.token_hash == sha256(old)).values(revoked_at=now() - timedelta(minutes=5)))
        await db.commit()
    client.cookies.set("aia_refresh", old, path="/api/v1/auth")
    r = await client.post(f"{A}/refresh")
    assert r.status_code == 401 and r.json()["detail"]["code"] == "session_revoked"
    # the newer token of the same family is dead too
    client.cookies.set("aia_refresh", new, path="/api/v1/auth")
    r = await client.post(f"{A}/refresh")
    assert r.status_code == 401


async def test_logout_ends_access_immediately(client: AsyncClient) -> None:
    await signup_and_verify(client, "erin@example.com")
    access = client.cookies.get("aia_access")
    await client.post(f"{A}/logout")
    r = await client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {access}"})
    assert r.status_code == 401


async def test_password_reset_signs_out_everywhere(client: AsyncClient) -> None:
    await signup_and_verify(client, "frank@example.com")
    access = client.cookies.get("aia_access")
    r = await client.post(f"{A}/forgot-password", json={"email": "frank@example.com"})
    assert r.status_code == 202
    code = r.json()["dev_code"]
    r = await client.post(f"{A}/reset-password", json={"email": "frank@example.com", "code": code, "password": "Brand-new-pass-2"})
    assert r.status_code == 200
    assert (await client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {access}"})).status_code == 401
    await login(client, "frank@example.com", "Brand-new-pass-2")


async def test_forgot_password_does_not_reveal_accounts(client: AsyncClient) -> None:
    r = await client.post(f"{A}/forgot-password", json={"email": "ghost@example.com"})
    assert r.status_code == 202 and r.json()["dev_code"] is None


async def test_change_password_keeps_this_session(client: AsyncClient) -> None:
    await signup_and_verify(client, "gina@example.com")
    r = await client.post("/api/v1/users/me/password", json={"current_password": "nope", "new_password": "Another-pass-3"})
    assert r.status_code == 400
    r = await client.post("/api/v1/users/me/password", json={"current_password": PASSWORD, "new_password": "Another-pass-3"})
    assert r.status_code == 200
    assert (await client.get("/api/v1/users/me")).status_code == 200


async def test_no_demo_or_fake_social_endpoints(client: AsyncClient) -> None:
    for path in ("/dev/demo/admin", "/dev/social/google"):
        r = await client.post(f"{A}{path}")
        assert r.status_code in (404, 405)


async def test_providers_hidden_until_configured(client: AsyncClient) -> None:
    r = await client.get(f"{A}/providers")
    assert r.status_code == 200 and r.json() == {"google": None, "apple": None}


async def test_login_by_role(client: AsyncClient) -> None:
    await signup_and_verify(client, "role.student@example.com")
    await client.post(f"{A}/logout")
    # right role: in
    r = await client.post(f"{A}/login", json={"identifier": "role.student@example.com", "password": PASSWORD, "role": "student"})
    assert r.status_code == 200 and r.json()["role"] == "student"
    await client.post(f"{A}/logout")
    # wrong role: refused, told which portal to use, no session
    r = await client.post(f"{A}/login", json={"identifier": "role.student@example.com", "password": PASSWORD, "role": "admin"})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "role_mismatch" and r.json()["detail"]["actual_role"] == "student"
    assert client.cookies.get("aia_access") is None
    # wrong role with a wrong password says nothing about the role
    r = await client.post(f"{A}/login", json={"identifier": "role.student@example.com", "password": "nope-nope", "role": "admin"})
    assert r.status_code == 401
    # the admin logs in through the Admin tab
    r = await client.post(f"{A}/login", json={"identifier": "root@example.com", "password": PASSWORD, "role": "admin"})
    assert r.status_code == 200 and r.json()["role"] == "admin"


async def test_cli_create_admin_and_set_role(client: AsyncClient, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    import io

    from app import cli

    monkeypatch.setattr("sys.stdin", io.StringIO("Admin-pass-99\n"))
    await cli.create_admin("boss@example.com", "The Boss", from_stdin=True)
    r = await client.post(f"{A}/login", json={"identifier": "boss@example.com", "password": "Admin-pass-99", "role": "admin"})
    assert r.status_code == 200
    await cli.set_role("boss@example.com", "mentor")
    assert (await client.get("/api/v1/users/me")).status_code == 401  # signed out by the change
    r = await client.post(f"{A}/login", json={"identifier": "boss@example.com", "password": "Admin-pass-99", "role": "mentor"})
    assert r.status_code == 200 and r.json()["role"] == "mentor"


async def test_real_oauth_needs_configuration(client: AsyncClient) -> None:
    r = await client.post(f"{A}/oauth/google", json={"id_token": "x" * 40})
    assert r.status_code == 503 and r.json()["detail"]["code"] == "provider_not_configured"


async def test_foreign_origin_refused(client: AsyncClient) -> None:
    r = await client.post(f"{A}/logout", headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
