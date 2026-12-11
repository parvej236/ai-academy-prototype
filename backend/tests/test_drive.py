"""The Drive: folders, uploads, moving, renaming, starring, search, the trash,
several items at once, copies, folder uploads and zip downloads."""

import io
import zipfile
from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy import update

from app.core.security import now
from app.db import SessionLocal
from app.models import DriveFile
from app.services.media import drive_path_for
from tests.conftest import signup_and_verify
from tests.test_admin_and_store import ADMIN, admin_client

D = f"{ADMIN}/drive"
PDF = b"%PDF-1.4\n% test file\n"


async def _pdf(a: AsyncClient, name: str, folder: str | None = None) -> dict:
    r = await a.post(f"{D}/files", files={"file": (name, PDF, "application/pdf")}, data={"folder_id": folder} if folder else {})
    assert r.status_code == 201, r.text
    return r.json()


async def test_drive_round_trip(client: AsyncClient) -> None:
    async with admin_client() as a:
        top = (await a.post(f"{D}/folders", json={"name": "Case papers"})).json()
        assert (await a.post(f"{D}/folders", json={"name": "case papers"})).status_code == 409
        sub = (await a.post(f"{D}/folders", json={"name": "2026", "parent_id": top["id"]})).json()

        f = await _pdf(a, "Notice.pdf", sub["id"])
        assert f["name"] == "Notice.pdf" and f["size"] == len(PDF) and f["modified_at"]
        # the same name again gets a number
        again = await _pdf(a, "Notice.pdf", sub["id"])
        assert again["name"] == "Notice (2).pdf"
        # a fake PDF is refused
        assert (await a.post(f"{D}/files", files={"file": ("x.pdf", b"nope", "application/pdf")})).status_code == 415

        listing = (await a.get(D, params={"folder": sub["id"]})).json()
        assert [c["name"] for c in listing["path"]] == ["Case papers"] and len(listing["files"]) == 2
        assert (await a.get(D)).json()["folders"][0]["items"] >= 1
        detail = (await a.get(f"{D}/files/{f['id']}")).json()
        assert [c["name"] for c in detail["path"]] == ["Case papers", "2026"]

        body = await a.get(f"{D}/files/{f['id']}/content")
        assert body.status_code == 200 and body.content == PDF

        # rename, star, move to the top level
        r = await a.patch(f"{D}/files/{f['id']}", json={"name": "Show-cause.pdf", "starred": True, "folder_id": None})
        assert r.status_code == 200 and r.json()["folder_id"] is None
        assert any(x["id"] == f["id"] for x in (await a.get(D, params={"view": "starred"})).json()["files"])
        assert any(x["id"] == f["id"] for x in (await a.get(D, params={"q": "show-cause"})).json()["files"])
        assert (await a.get(D, params={"view": "recent"})).json()["files"][0]["id"] in (f["id"], again["id"])

        # a folder can't go inside itself
        assert (await a.patch(f"{D}/folders/{top['id']}", json={"parent_id": sub["id"]})).status_code == 422

        # make a copy
        copy = (await a.post(f"{D}/files/{f['id']}/copy")).json()
        assert copy["name"] == "Copy of Show-cause.pdf"
        assert (await a.get(f"{D}/files/{copy['id']}/content")).content == PDF

        # deleting a folder moves it, and what's inside, to the trash
        assert (await a.delete(f"{D}/folders/{top['id']}")).status_code == 200
        assert all(x["id"] != top["id"] for x in (await a.get(D)).json()["folders"])
        assert (await a.get(D, params={"q": "notice"})).json()["files"] == []
        trash = (await a.get(D, params={"view": "trash"})).json()
        assert [x["id"] for x in trash["folders"]] == [top["id"]] and trash["files"] == []  # only what was deleted
        assert (await a.get(D, params={"folder": sub["id"]})).status_code == 409
        # the name is free again while it's in the trash
        clash = (await a.post(f"{D}/folders", json={"name": "Case papers"})).json()

        # restoring brings everything back, renamed because the name was taken
        r = await a.post(f"{D}/bulk", json={"action": "restore", "folders": [top["id"]]})
        assert r.status_code == 200 and r.json()["done"] == 1
        names = {x["name"] for x in (await a.get(D)).json()["folders"]}
        assert {"Case papers", "Case papers (2)"} <= names
        assert [x["id"] for x in (await a.get(D, params={"folder": sub["id"]})).json()["files"]] == [again["id"]]

        # trash then delete forever: gone from disk too
        await a.post(f"{D}/bulk", json={"action": "trash", "folders": [top["id"], clash["id"]], "files": [f["id"]]})
        r = await a.post(f"{D}/bulk", json={"action": "delete", "folders": [top["id"]], "files": [f["id"]]})
        assert r.json()["done"] == 2
        assert (await a.get(f"{D}/files/{again['id']}/content")).status_code == 404
        assert (await a.get(f"{D}/files/{f['id']}/content")).status_code == 404
        # empty the trash
        assert (await a.post(f"{D}/trash/empty")).json()["done"] == 1
        assert (await a.get(D, params={"view": "trash"})).json() == {"folder": None, "path": [], "folders": [], "files": []}
        await a.delete(f"{D}/files/{copy['id']}")
        await a.delete(f"{D}/files/{copy['id']}")  # a second delete, from the trash, is forever
        assert (await a.get(f"{D}/files/{copy['id']}")).status_code == 404
    assert drive_path_for("0" * 32 + ".pdf") is None


async def test_drive_bulk_zip_and_folder_upload(client: AsyncClient) -> None:
    async with admin_client() as a:
        # a folder upload makes the path once and reuses it
        deep = (await a.post(f"{D}/folders/path", json={"path": "Zip test/forms/2026"})).json()
        same = (await a.post(f"{D}/folders/path", json={"path": "zip test/forms/2026/"})).json()
        assert deep["id"] == same["id"] and deep["name"] == "2026"
        root = next(x for x in (await a.get(D)).json()["folders"] if x["name"] == "Zip test")
        await _pdf(a, "Form A.pdf", deep["id"])
        loose = await _pdf(a, "Loose.pdf")

        r = await a.get(f"{D}/zip", params={"folder": root["id"], "file": loose["id"]})
        assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
        names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
        assert "Zip test/forms/2026/Form A.pdf" in names and "Loose.pdf" in names

        # star and move several at once
        other = (await a.post(f"{D}/folders", json={"name": "Inbox"})).json()
        r = await a.post(f"{D}/bulk", json={"action": "star", "files": [loose["id"]], "folders": [root["id"]]})
        assert r.json()["done"] == 2
        r = await a.post(f"{D}/bulk", json={"action": "move", "files": [loose["id"]], "folders": [root["id"]], "target": other["id"]})
        assert r.json()["done"] == 2
        inside = (await a.get(D, params={"folder": other["id"]})).json()
        assert {x["name"] for x in inside["folders"]} == {"Zip test"} and inside["files"][0]["starred"]
        assert (await a.post(f"{D}/bulk", json={"action": "move", "folders": [other["id"]], "target": deep["id"]})).status_code == 422

        usage = (await a.get(f"{D}/usage")).json()
        assert usage["by_type"]["pdf"] >= 2 * len(PDF) and usage["quota_bytes"] > 0

        # anything in the trash for over 30 days is deleted for good
        await a.delete(f"{D}/files/{loose['id']}")
        async with SessionLocal() as db:
            await db.execute(update(DriveFile).where(DriveFile.name == "Loose.pdf").values(trashed_at=now() - timedelta(days=31)))
            await db.commit()
        assert all(x["id"] != loose["id"] for x in (await a.get(D, params={"view": "trash"})).json()["files"])
        assert (await a.get(f"{D}/files/{loose['id']}")).status_code == 404
        await a.post(f"{D}/bulk", json={"action": "trash", "folders": [other["id"]]})
        await a.post(f"{D}/trash/empty")


async def test_drive_needs_permission(client: AsyncClient) -> None:
    await signup_and_verify(client, "learner.drive@example.com")
    assert (await client.get(D)).status_code == 403
