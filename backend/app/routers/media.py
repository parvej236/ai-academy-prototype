"""Uploading and serving lesson videos and documents."""

from urllib.parse import quote

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import FileResponse

from app.core.errors import ApiError, not_found
from app.deps import DB, CourseStaff, OptionalUser
from app.schemas import FileUploadOut, VideoUploadOut
from app.services.media import FILE_PREFIX, FILE_TYPES, IMAGE_TYPES, INLINE, TYPES, VIDEO_PREFIX, file_path_for, image_path_for, is_public, path_for, save_file, save_video

router = APIRouter(tags=["media"])


@router.post("/admin/uploads/video", response_model=VideoUploadOut, status_code=201)
async def upload_video(_: CourseStaff, file: UploadFile = File(...)) -> VideoUploadOut:
    url, size = await save_video(file)
    return VideoUploadOut(url=url, name=(file.filename or "video")[:200], size=size)


@router.post("/admin/uploads/file", response_model=FileUploadOut, status_code=201)
async def upload_file(_: CourseStaff, file: UploadFile = File(...)) -> FileUploadOut:
    url, size = await save_file(file)
    return FileUploadOut(url=url, name=(file.filename or "file")[:200], size=size)


async def _allowed(db: DB, user: OptionalUser, url: str) -> None:
    """Signed-in users, or anyone for a free-preview lesson of a published course."""
    if user is None and not await is_public(db, url):
        raise ApiError(401, "not_authenticated", "Sign in to open this file.")


@router.get("/media/images/{name}")
async def get_image(name: str) -> FileResponse:
    """Public pictures, such as department covers. Names are random and never reused."""
    p = image_path_for(name)
    if not p:
        raise not_found("Picture not found.")
    return FileResponse(p, media_type=IMAGE_TYPES[p.suffix[1:]], headers={"Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"})


@router.get("/media/videos/{name}")
async def stream_video(name: str, db: DB, user: OptionalUser) -> FileResponse:
    p = path_for(name)
    if not p:
        raise not_found("Video not found.")
    await _allowed(db, user, VIDEO_PREFIX + name)
    return FileResponse(p, media_type=TYPES[p.suffix[1:]], headers={"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"})


@router.get("/media/files/{name}")
async def get_file(name: str, db: DB, user: OptionalUser, download: str = "") -> FileResponse:
    """`download` is the name to save it as (the original file name)."""
    p = file_path_for(name)
    if not p:
        raise not_found("File not found.")
    await _allowed(db, user, FILE_PREFIX + name)
    ext = p.suffix[1:]
    label = (download or name).replace("\n", " ")[:200]
    mode = "inline" if ext in INLINE else "attachment"
    return FileResponse(
        p,
        media_type=FILE_TYPES[ext],
        headers={
            "Content-Disposition": f"{mode}; filename*=UTF-8''{quote(label)}",
            "Cache-Control": "private, max-age=3600",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'",
        },
    )
