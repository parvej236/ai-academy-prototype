"""Lesson files: videos (MEDIA_DIR/videos) and downloadable documents
(MEDIA_DIR/files: reading material, case papers). Stored under random names,
checked by their first bytes, and streamed back with range support."""

import logging
import re
import uuid
from collections.abc import Iterable
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import ApiError
from app.models import Course, CourseModule, Lesson

log = logging.getLogger("ai_academy.media")

BACKEND_DIR = Path(__file__).resolve().parents[2]
VIDEO_PREFIX = "/api/v1/media/videos/"
FILE_PREFIX = "/api/v1/media/files/"
URL_PREFIX = VIDEO_PREFIX  # kept for older imports
VIDEO_NAME = re.compile(r"^[0-9a-f]{32}\.(mp4|webm|mov)$")
FILE_NAME = re.compile(r"^[0-9a-f]{32}\.(pdf|docx?|pptx?|xlsx?|txt|csv|png|jpe?g)$")
NAME = VIDEO_NAME
TYPES = {"mp4": "video/mp4", "webm": "video/webm", "mov": "video/quicktime"}
FILE_TYPES = {
    "pdf": "application/pdf",
    "doc": "application/msword",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "ppt": "application/vnd.ms-powerpoint",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "xls": "application/vnd.ms-excel",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "txt": "text/plain; charset=utf-8",
    "csv": "text/csv; charset=utf-8",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
}
INLINE = {"pdf", "png", "jpg", "jpeg", "txt"}  # opened in the browser; the rest download
CHUNK = 1024 * 1024


def _dir(kind: str) -> Path:
    base = Path(settings.MEDIA_DIR)
    d = (base if base.is_absolute() else BACKEND_DIR / base) / kind
    d.mkdir(parents=True, exist_ok=True)
    return d


def video_dir() -> Path:
    return _dir("videos")


def _video_kind(head: bytes) -> str | None:
    if head[4:8] == b"ftyp":
        return "mov" if head[8:10] == b"qt" else "mp4"
    if head[:4] == b"\x1a\x45\xdf\xa3":
        return "webm"
    return None


def _file_ok(ext: str, head: bytes) -> bool:
    """The first bytes must match the file's extension."""
    if ext == "pdf":
        return head.startswith(b"%PDF")
    if ext in ("docx", "pptx", "xlsx"):
        return head.startswith(b"PK\x03\x04")
    if ext in ("doc", "ppt", "xls"):
        return head.startswith(b"\xd0\xcf\x11\xe0")
    if ext == "png":
        return head.startswith(b"\x89PNG")
    if ext in ("jpg", "jpeg"):
        return head.startswith(b"\xff\xd8\xff")
    if ext in ("txt", "csv"):
        try:
            head[:4000].decode("utf-8")
        except UnicodeDecodeError as e:
            return e.start > 3990  # a character cut at the edge is fine
        return b"\x00" not in head
    return False


async def _store(file: UploadFile, folder: str, ext: str, head: bytes, limit_mb: int) -> tuple[str, int]:
    name = f"{uuid.uuid4().hex}.{ext}"
    path = _dir(folder) / name
    limit, size = limit_mb * 1024 * 1024, 0
    try:
        with path.open("wb") as out:
            chunk = head
            while chunk:
                size += len(chunk)
                if size > limit:
                    raise ApiError(413, "too_large", f"Files can be up to {limit_mb // 1024} GB." if limit_mb >= 1024 else f"Files can be up to {limit_mb} MB.")
                out.write(chunk)
                chunk = await file.read(CHUNK)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return name, size


async def save_video(file: UploadFile) -> tuple[str, int]:
    head = await file.read(CHUNK)
    ext = _video_kind(head)
    if not ext:
        raise ApiError(415, "not_video", "Upload an MP4, WebM or MOV video file.")
    name, size = await _store(file, "videos", ext, head, settings.MAX_VIDEO_MB)
    return VIDEO_PREFIX + name, size


async def save_file(file: UploadFile) -> tuple[str, int]:
    ext = Path(file.filename or "").suffix.lower().lstrip(".")
    if ext not in FILE_TYPES:
        raise ApiError(415, "bad_type", "Upload a PDF, Word, PowerPoint, Excel, text or image file.")
    head = await file.read(CHUNK)
    if not _file_ok(ext, head):
        raise ApiError(415, "bad_type", f"That file isn't a real .{ext} file.")
    name, size = await _store(file, "files", ext, head, settings.MAX_FILE_MB)
    return FILE_PREFIX + name, size


async def save_drive_file(file: UploadFile) -> tuple[str, str, int]:
    """A Drive upload: same file types and checks as lesson documents, kept in
    MEDIA_DIR/drive and served only through the Drive's own endpoint."""
    ext = Path(file.filename or "").suffix.lower().lstrip(".")
    if ext not in FILE_TYPES:
        raise ApiError(415, "bad_type", "Upload a PDF, Word, PowerPoint, Excel, text or image file.")
    head = await file.read(CHUNK)
    if not _file_ok(ext, head):
        raise ApiError(415, "bad_type", f"That file isn't a real .{ext} file.")
    name, size = await _store(file, "drive", ext, head, settings.MAX_FILE_MB)
    return name, ext, size


IMAGE_PREFIX = "/api/v1/media/images/"
IMAGE_NAME = re.compile(r"^[0-9a-f]{32}\.(png|jpg|webp)$")
IMAGE_TYPES = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}
MAX_IMAGE_MB = 5


def _image_kind(head: bytes) -> str | None:
    if head.startswith(b"\x89PNG"):
        return "png"
    if head.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    return None


async def save_image(file: UploadFile) -> str:
    """A public picture (department covers): PNG, JPEG or WebP up to 5 MB,
    checked by its first bytes, kept in MEDIA_DIR/images."""
    head = await file.read(CHUNK)
    ext = _image_kind(head)
    if not ext:
        raise ApiError(415, "not_image", "Upload a JPG, PNG or WebP picture.")
    name, _ = await _store(file, "images", ext, head, MAX_IMAGE_MB)
    return IMAGE_PREFIX + name


def image_path_for(name: str) -> Path | None:
    if not IMAGE_NAME.match(name):
        return None
    p = _dir("images") / name
    return p if p.is_file() else None


def delete_image(url: str) -> None:
    if url.startswith(IMAGE_PREFIX) and (p := image_path_for(url.removeprefix(IMAGE_PREFIX))):
        p.unlink(missing_ok=True)


def drive_path_for(name: str) -> Path | None:
    if not FILE_NAME.match(name):
        return None
    p = _dir("drive") / name
    return p if p.is_file() else None


def path_for(name: str) -> Path | None:
    if not VIDEO_NAME.match(name):
        return None
    p = _dir("videos") / name
    return p if p.is_file() else None


def file_path_for(name: str) -> Path | None:
    if not FILE_NAME.match(name):
        return None
    p = _dir("files") / name
    return p if p.is_file() else None


def lesson_uploads(video_source: str, video_url: str, attachments: Iterable[dict]) -> set[str]:
    out = {video_url} if video_source == "upload" and video_url else set()
    return out | {a["url"] for a in attachments if isinstance(a, dict) and a.get("url")}


def upload_urls(lessons: Iterable[Lesson]) -> set[str]:
    urls: set[str] = set()
    for l in lessons:
        urls |= lesson_uploads(l.video_source, l.video_url, l.attachments or [])
    return urls


def _used(url: str):  # noqa: ANN202 - a SQL condition
    return or_(Lesson.video_url == url, Lesson.attachments.contains([{"url": url}]))


async def delete_unused(db: AsyncSession, urls: Iterable[str]) -> None:
    """Delete uploaded files that no lesson uses any more."""
    for url in set(urls):
        if await db.scalar(select(func.count()).select_from(Lesson).where(_used(url))):
            continue
        if url.startswith(VIDEO_PREFIX):
            p = path_for(url.removeprefix(VIDEO_PREFIX))
        elif url.startswith(FILE_PREFIX):
            p = file_path_for(url.removeprefix(FILE_PREFIX))
        else:
            continue
        if p:
            p.unlink(missing_ok=True)
            log.info("media: removed %s", p.name)


async def is_public(db: AsyncSession, url: str) -> bool:
    """Files of free-preview lessons in published courses are open to everyone."""
    stmt = (
        select(func.count())
        .select_from(Lesson)
        .join(CourseModule, CourseModule.id == Lesson.module_id)
        .join(Course, Course.id == CourseModule.course_id)
        .where(_used(url), Lesson.preview.is_(True), Course.status == "published")
    )
    return bool(await db.scalar(stmt))
