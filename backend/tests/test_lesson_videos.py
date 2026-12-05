"""Lesson videos: upload, link, stream with seeking, and clean-up."""

from pathlib import Path

import pytest
from httpx import AsyncClient

from app.core.config import settings
from tests.conftest import signup_and_verify
from tests.test_admin_and_store import ADMIN, admin_client

MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 5000


@pytest.fixture(autouse=True)
def media_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(settings, "MEDIA_DIR", str(tmp_path))
    return tmp_path


async def test_upload_link_stream_and_cleanup(client: AsyncClient, media_dir: Path) -> None:
    async with admin_client() as a:
        # only real video files are accepted
        r = await a.post(f"{ADMIN}/uploads/video", files={"file": ("notes.mp4", b"hello world, not a video", "video/mp4")})
        assert r.status_code == 415

        r = await a.post(f"{ADMIN}/uploads/video", files={"file": ("Intro to HS.mp4", MP4, "video/mp4")})
        assert r.status_code == 201, r.text
        up = r.json()
        assert up["name"] == "Intro to HS.mp4" and up["size"] == len(MP4)
        assert len(list((media_dir / "videos").iterdir())) == 1

        # range requests work, so the player can seek
        r = await a.get(up["url"], headers={"Range": "bytes=0-99"})
        assert r.status_code == 206 and len(r.content) == 100

        slug = (await a.post(f"{ADMIN}/courses", json={"title": "Videos in lessons", "department_id": "customs", "category": "Origin"})).json()["slug"]
        lessons = [
            {"title": "Uploaded", "kind": "video", "minutes": 5, "video_source": "upload", "video_url": up["url"], "video_name": up["name"]},
            {"title": "YouTube", "kind": "video", "minutes": 5, "video_url": "https://youtu.be/dQw4w9WgXcQ"},
            {"title": "Reading", "kind": "reading", "minutes": 5},
        ]
        r = await a.put(f"{ADMIN}/courses/{slug}/curriculum", json={"modules": [{"title": "M", "lessons": lessons}]})
        assert r.status_code == 200, r.text
        got = r.json()["modules"][0]["lessons"]
        assert (got[0]["video_source"], got[0]["video_name"]) == ("upload", "Intro to HS.mp4")
        assert got[1]["video_source"] == "youtube"  # detected from the link
        assert got[2]["video_url"] == ""

        bad = [{"title": "x", "video_url": "http://example.com/v.mp4"}]
        assert (await a.put(f"{ADMIN}/courses/{slug}/curriculum", json={"modules": [{"title": "M", "lessons": bad}]})).status_code == 422
        bad = [{"title": "x", "video_source": "upload", "video_url": "/etc/passwd"}]
        assert (await a.put(f"{ADMIN}/courses/{slug}/curriculum", json={"modules": [{"title": "M", "lessons": bad}]})).status_code == 422

        # removing the video from the lesson deletes the file
        lessons[0] = {**got[0], "video_source": "", "video_url": "", "video_name": ""}
        r = await a.put(f"{ADMIN}/courses/{slug}/curriculum", json={"modules": [{"title": "M", "lessons": lessons}]})
        assert r.status_code == 200, r.text
        assert list((media_dir / "videos").iterdir()) == []
        assert (await a.get(up["url"])).status_code == 404


async def test_videos_need_sign_in_and_staff_to_upload(client: AsyncClient) -> None:
    async with admin_client() as a:
        url = (await a.post(f"{ADMIN}/uploads/video", files={"file": ("a.mp4", MP4, "video/mp4")})).json()["url"]
    assert (await client.get(url)).status_code == 401  # not part of any free preview
    await signup_and_verify(client, "video.student@example.com")
    r = await client.post(f"{ADMIN}/uploads/video", files={"file": ("a.mp4", MP4, "video/mp4")})
    assert r.status_code == 403
