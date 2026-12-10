"""The Drive: shared folders and files for staff, like a small Google Drive.

Everything needs the "documents" (Drive) permission. Files are checked by
their first bytes on upload, stored under random names in MEDIA_DIR/drive and
only served through this router, never through the public media routes."""

import uuid
from urllib.parse import quote

from fastapi import APIRouter, File, Form, Query, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import ApiError, not_found
from app.deps import DB, Perm
from app.models import DriveFile, DriveFolder, User
from app.schemas import DriveCrumb, DriveFileOut, DriveFolderIn, DriveFolderOut, DriveItemPatch, DriveListing, DriveUsage, Message
from app.services.auth import audit
from app.services.media import FILE_TYPES, INLINE, drive_path_for, save_drive_file

Staff = Perm("documents")
router = APIRouter(prefix="/admin/drive", tags=["drive"])


# ---------- helpers ----------
async def _folder(db: AsyncSession, fid: uuid.UUID | None) -> DriveFolder | None:
    if fid is None:
        return None
    f = await db.get(DriveFolder, fid)
    if not f:
        raise not_found("Folder not found.")
    return f


async def _file(db: AsyncSession, fid: uuid.UUID) -> DriveFile:
    f = await db.get(DriveFile, fid)
    if not f:
        raise not_found("File not found.")
    return f


async def _path(db: AsyncSession, folder: DriveFolder | None) -> list[DriveCrumb]:
    """The folders above `folder`, top level first."""
    out: list[DriveCrumb] = []
    pid = folder.parent_id if folder else None
    while pid:
        p = await db.get(DriveFolder, pid)
        if not p:
            break
        out.append(DriveCrumb(id=p.id, name=p.name))
        pid = p.parent_id
    return out[::-1]


async def _subtree(db: AsyncSession, root: uuid.UUID) -> list[uuid.UUID]:
    """`root` and every folder inside it."""
    ids, frontier = [root], [root]
    while frontier:
        frontier = list((await db.scalars(select(DriveFolder.id).where(DriveFolder.parent_id.in_(frontier)))).all())
        ids += frontier
    return ids


async def _name_taken(db: AsyncSession, model: type[DriveFolder] | type[DriveFile], parent: uuid.UUID | None, name: str, skip: uuid.UUID | None = None) -> bool:
    col = DriveFolder.parent_id if model is DriveFolder else DriveFile.folder_id
    stmt = select(func.count()).select_from(model).where(col.is_(None) if parent is None else col == parent, func.lower(model.name) == name.lower())
    if skip:
        stmt = stmt.where(model.id != skip)
    return bool(await db.scalar(stmt))


async def _free_name(db: AsyncSession, folder: uuid.UUID | None, name: str) -> str:
    """"Report.pdf" → "Report (2).pdf" when the name is taken in that folder."""
    if not await _name_taken(db, DriveFile, folder, name):
        return name
    stem, dot, ext = name.rpartition(".")
    if not dot:
        stem, ext = name, ""
    n = 2
    while await _name_taken(db, DriveFile, folder, f"{stem} ({n}){'.' + ext if ext else ''}"):
        n += 1
    return f"{stem} ({n}){'.' + ext if ext else ''}"


async def _folders_out(db: AsyncSession, rows: list[DriveFolder]) -> list[DriveFolderOut]:
    ids = [f.id for f in rows]
    counts: dict = {}
    if ids:
        for col, model in ((DriveFolder.parent_id, DriveFolder), (DriveFile.folder_id, DriveFile)):
            for pid, n in (await db.execute(select(col, func.count()).select_from(model).where(col.in_(ids)).group_by(col))).all():
                counts[pid] = counts.get(pid, 0) + n
    return [DriveFolderOut(id=f.id, parent_id=f.parent_id, name=f.name, starred=f.starred, items=counts.get(f.id, 0), updated_at=f.updated_at) for f in rows]


async def _files_out(db: AsyncSession, rows: list[DriveFile]) -> list[DriveFileOut]:
    uids = {f.uploaded_by for f in rows if f.uploaded_by}
    names = dict((await db.execute(select(User.id, User.name).where(User.id.in_(uids)))).all()) if uids else {}
    return [
        DriveFileOut(id=f.id, folder_id=f.folder_id, name=f.name, ext=f.ext, size=f.size, starred=f.starred, uploaded_by=names.get(f.uploaded_by), updated_at=f.updated_at)
        for f in rows
    ]


def _unlink(stored: list[str]) -> None:
    for name in stored:
        p = drive_path_for(name)
        if p:
            p.unlink(missing_ok=True)


# ---------- reading ----------
@router.get("", response_model=DriveListing)
async def listing(
    db: DB,
    _: Staff,
    folder: uuid.UUID | None = None,
    q: str | None = Query(default=None, max_length=100),
    starred: bool = False,
) -> DriveListing:
    """One folder's contents (top level when `folder` is left out), or every
    match for `q`, or everything starred."""
    if q or starred:
        fs, ff = select(DriveFolder), select(DriveFile)
        if q:
            like = f"%{q.strip().lower()}%"
            fs, ff = fs.where(func.lower(DriveFolder.name).like(like)), ff.where(func.lower(DriveFile.name).like(like))
        if starred:
            fs, ff = fs.where(DriveFolder.starred.is_(True)), ff.where(DriveFile.starred.is_(True))
        here, path = None, []
    else:
        here = await _folder(db, folder)
        fs = select(DriveFolder).where(DriveFolder.parent_id.is_(None) if folder is None else DriveFolder.parent_id == folder)
        ff = select(DriveFile).where(DriveFile.folder_id.is_(None) if folder is None else DriveFile.folder_id == folder)
        path = await _path(db, here)
    folders = list((await db.scalars(fs.order_by(func.lower(DriveFolder.name)).limit(500))).all())
    files = list((await db.scalars(ff.order_by(func.lower(DriveFile.name)).limit(1000))).all())
    return DriveListing(
        folder=(await _folders_out(db, [here]))[0] if here else None,
        path=path,
        folders=await _folders_out(db, folders),
        files=await _files_out(db, files),
    )


@router.get("/tree", response_model=list[DriveFolderOut])
async def tree(db: DB, _: Staff) -> list[DriveFolderOut]:
    """Every folder, for the "Move to" picker."""
    rows = list((await db.scalars(select(DriveFolder).order_by(func.lower(DriveFolder.name)))).all())
    return await _folders_out(db, rows)


@router.get("/usage", response_model=DriveUsage)
async def usage(db: DB, _: Staff) -> DriveUsage:
    files, size = (await db.execute(select(func.count(), func.coalesce(func.sum(DriveFile.size), 0)))).one()
    folders = await db.scalar(select(func.count()).select_from(DriveFolder)) or 0
    return DriveUsage(files=files, folders=folders, bytes=size, limit_mb=settings.MAX_FILE_MB)


@router.get("/files/{fid}/content")
async def content(fid: uuid.UUID, db: DB, _: Staff, download: bool = False) -> FileResponse:
    """Open the file in the browser (PDFs, images, text) or download it."""
    f = await _file(db, fid)
    p = drive_path_for(f.stored)
    if not p:
        raise not_found("The file is missing from storage.")
    mode = "inline" if f.ext in INLINE and not download else "attachment"
    return FileResponse(
        p,
        media_type=FILE_TYPES[f.ext],
        headers={
            "Content-Disposition": f"{mode}; filename*=UTF-8''{quote(f.name)}",
            "Cache-Control": "private, max-age=300",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'",
        },
    )


# ---------- folders ----------
@router.post("/folders", response_model=DriveFolderOut, status_code=201)
async def create_folder(body: DriveFolderIn, request: Request, db: DB, user: Staff) -> DriveFolderOut:
    await _folder(db, body.parent_id)
    if await _name_taken(db, DriveFolder, body.parent_id, body.name):
        raise ApiError(409, "name_taken", "A folder with that name is already here.", fields={"name": "Pick another name."})
    f = DriveFolder(parent_id=body.parent_id, name=body.name, created_by=user.id)
    db.add(f)
    await db.flush()
    await audit(db, "drive.folder_created", user, "drive_folder", f.id, {"name": f.name}, request)
    await db.commit()
    await db.refresh(f)
    return (await _folders_out(db, [f]))[0]


@router.patch("/folders/{fid}", response_model=DriveFolderOut)
async def update_folder(fid: uuid.UUID, body: DriveItemPatch, request: Request, db: DB, user: Staff) -> DriveFolderOut:
    f = await _folder(db, fid)
    assert f
    parent = body.parent_id if "parent_id" in body.model_fields_set else f.parent_id
    name = body.name or f.name
    if parent != f.parent_id:
        await _folder(db, parent)
        if parent and parent in await _subtree(db, f.id):
            raise ApiError(422, "bad_move", "A folder can't go inside itself.")
    if (parent != f.parent_id or name != f.name) and await _name_taken(db, DriveFolder, parent, name, skip=f.id):
        raise ApiError(409, "name_taken", "A folder with that name is already there.", fields={"name": "Pick another name."})
    before = {"name": f.name, "parent_id": str(f.parent_id) if f.parent_id else None}
    f.parent_id, f.name = parent, name
    if body.starred is not None:
        f.starred = body.starred
    await audit(db, "drive.folder_updated", user, "drive_folder", f.id, {"from": before, "name": name}, request)
    await db.commit()
    await db.refresh(f)
    return (await _folders_out(db, [f]))[0]


@router.delete("/folders/{fid}", response_model=Message)
async def delete_folder(fid: uuid.UUID, request: Request, db: DB, user: Staff) -> Message:
    f = await _folder(db, fid)
    assert f
    ids = await _subtree(db, f.id)
    stored = list((await db.scalars(select(DriveFile.stored).where(DriveFile.folder_id.in_(ids)))).all())
    await db.delete(f)  # the database removes what's inside
    await audit(db, "drive.folder_deleted", user, "drive_folder", f.id, {"name": f.name, "files": len(stored), "folders": len(ids) - 1}, request)
    await db.commit()
    _unlink(stored)
    return Message(message="Folder deleted.")


# ---------- files ----------
@router.post("/files", response_model=DriveFileOut, status_code=201)
async def upload(request: Request, db: DB, user: Staff, file: UploadFile = File(...), folder_id: uuid.UUID | None = Form(default=None)) -> DriveFileOut:
    await _folder(db, folder_id)
    stored, ext, size = await save_drive_file(file)
    try:
        name = await _free_name(db, folder_id, (file.filename or f"file.{ext}").replace("/", "_").strip()[:200] or f"file.{ext}")
        f = DriveFile(folder_id=folder_id, name=name, stored=stored, ext=ext, size=size, uploaded_by=user.id)
        db.add(f)
        await db.flush()
        await audit(db, "drive.file_uploaded", user, "drive_file", f.id, {"name": name, "size": size}, request)
        await db.commit()
    except BaseException:
        _unlink([stored])
        raise
    await db.refresh(f)
    return (await _files_out(db, [f]))[0]


@router.patch("/files/{fid}", response_model=DriveFileOut)
async def update_file(fid: uuid.UUID, body: DriveItemPatch, request: Request, db: DB, user: Staff) -> DriveFileOut:
    f = await _file(db, fid)
    folder = body.folder_id if "folder_id" in body.model_fields_set else f.folder_id
    name = body.name or f.name
    if folder != f.folder_id:
        await _folder(db, folder)
    if (folder != f.folder_id or name != f.name) and await _name_taken(db, DriveFile, folder, name, skip=f.id):
        raise ApiError(409, "name_taken", "A file with that name is already there.", fields={"name": "Pick another name."})
    before = {"name": f.name, "folder_id": str(f.folder_id) if f.folder_id else None}
    f.folder_id, f.name = folder, name
    if body.starred is not None:
        f.starred = body.starred
    await audit(db, "drive.file_updated", user, "drive_file", f.id, {"from": before, "name": name}, request)
    await db.commit()
    await db.refresh(f)
    return (await _files_out(db, [f]))[0]


@router.delete("/files/{fid}", response_model=Message)
async def delete_file(fid: uuid.UUID, request: Request, db: DB, user: Staff) -> Message:
    f = await _file(db, fid)
    stored = f.stored
    await db.delete(f)
    await audit(db, "drive.file_deleted", user, "drive_file", f.id, {"name": f.name}, request)
    await db.commit()
    _unlink([stored])
    return Message(message="File deleted.")
