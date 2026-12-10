"""The Drive: folders, uploads, moving, renaming, starring, search and deleting."""

from httpx import AsyncClient

from app.services.media import drive_path_for
from tests.conftest import signup_and_verify
from tests.test_admin_and_store import ADMIN, admin_client

D = f"{ADMIN}/drive"
PDF = b"%PDF-1.4\n% test file\n"


async def test_drive_round_trip(client: AsyncClient) -> None:
    async with admin_client() as a:
        top = (await a.post(f"{D}/folders", json={"name": "Case papers"})).json()
        assert (await a.post(f"{D}/folders", json={"name": "case papers"})).status_code == 409
        sub = (await a.post(f"{D}/folders", json={"name": "2026", "parent_id": top["id"]})).json()

        r = await a.post(f"{D}/files", files={"file": ("Notice.pdf", PDF, "application/pdf")}, data={"folder_id": sub["id"]})
        assert r.status_code == 201, r.text
        f = r.json()
        assert f["name"] == "Notice.pdf" and f["size"] == len(PDF)
        # the same name again gets a number
        again = (await a.post(f"{D}/files", files={"file": ("Notice.pdf", PDF, "application/pdf")}, data={"folder_id": sub["id"]})).json()
        assert again["name"] == "Notice (2).pdf"
        # a fake PDF is refused
        assert (await a.post(f"{D}/files", files={"file": ("x.pdf", b"nope", "application/pdf")})).status_code == 415

        listing = (await a.get(D, params={"folder": sub["id"]})).json()
        assert [c["name"] for c in listing["path"]] == ["Case papers"] and len(listing["files"]) == 2
        assert (await a.get(D)).json()["folders"][0]["items"] >= 1

        body = await a.get(f"{D}/files/{f['id']}/content")
        assert body.status_code == 200 and body.content == PDF

        # rename, star, move to the top level
        r = await a.patch(f"{D}/files/{f['id']}", json={"name": "Show-cause.pdf", "starred": True, "folder_id": None})
        assert r.status_code == 200 and r.json()["folder_id"] is None
        assert any(x["id"] == f["id"] for x in (await a.get(D, params={"starred": True})).json()["files"])
        assert any(x["id"] == f["id"] for x in (await a.get(D, params={"q": "show-cause"})).json()["files"])

        # a folder can't go inside itself
        assert (await a.patch(f"{D}/folders/{top['id']}", json={"parent_id": sub["id"]})).status_code == 422

        # deleting a folder deletes what's inside, from disk too
        stored_again = again["id"]
        assert (await a.delete(f"{D}/folders/{top['id']}")).status_code == 200
        assert (await a.get(f"{D}/files/{stored_again}/content")).status_code == 404
        assert (await a.delete(f"{D}/files/{f['id']}")).status_code == 200
        assert (await a.get(f"{D}/files/{f['id']}/content")).status_code == 404
    assert drive_path_for("0" * 32 + ".pdf") is None


async def test_drive_needs_permission(client: AsyncClient) -> None:
    await signup_and_verify(client, "learner.drive@example.com")
    assert (await client.get(D)).status_code == 403
