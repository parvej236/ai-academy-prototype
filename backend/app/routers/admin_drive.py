"""The Drive: shared folders and files for staff, like a small Google Drive.

Everything needs the "documents" (Drive) permission. Files are checked by
their first bytes on upload, stored under random names in MEDIA_DIR/drive and
only served through this router, never through the public media routes.

Deleting moves things to the trash (see app/models/drive.py); they can be
restored for 30 days, then they're deleted for good. Names are unique per
folder among the items that aren't in the trash."""

import shutil
import tempfile
import uuid
import zipfile
from datetime import timedelta
from pathlib import Path
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, File, Form, Query, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import false, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.background import BackgroundTask

from app.core.config import settings
from app.core.errors import ApiError, not_found
from app.core.security import now
from app.deps import DB, Perm
from app.models import DriveFile, DriveFolder, User
from app.schemas import (
    DriveBulkIn,
    DriveBulkOut,
    DriveCrumb,
    DriveFileDetail,
    DriveFileOut,
    DriveFolderIn,
    DriveFolderOut,
    DriveItemPatch,
    DriveListing,
    DrivePathIn,
    DriveUsage,
    Message,
)
from app.services.auth import audit
from app.services.media import FILE_TYPES, INLINE, drive_path_for, save_drive_file

Staff = Perm("documents")
router = APIRouter(prefix="/admin/drive", tags=["drive"])

TRASH_DAYS = 30
ZIP_LIMIT = 2 * 1024**3  # biggest download as one zip
Model = type[DriveFolder] | type[DriveFile]
KINDS = {"pdf": "pdf", "doc": "doc", "docx": "doc", "xls": "sheet", "xlsx": "sheet", "csv": "sheet", "ppt": "slides", "pptx": "slides", "png": "image", "jpg": "image", "jpeg": "image", "txt": "text"}


# ---------- helpers ----------
def _live(model: Model):  # noqa: ANN202 - a SQL condition
    return model.trashed_at.is_(None)


def _in(col, parent: uuid.UUID | None):  # noqa: ANN001, ANN202
    return col.is_(None) if parent is None else col == parent


async def _folder(db: AsyncSession, fid: uuid.UUID | None, trashed_ok: bool = False) -> DriveFolder | None:
    if fid is None:
        return None
    f = await db.get(DriveFolder, fid)
    if not f:
        raise not_found("Folder not found.")
    if f.trashed_at and not trashed_ok:
        raise ApiError(409, "in_trash", "That folder is in the trash. Restore it first.")
    return f


async def _file(db: AsyncSession, fid: uuid.UUID, trashed_ok: bool = False) -> DriveFile:
    f = await db.get(DriveFile, fid)
    if not f:
        raise not_found("File not found.")
    if f.trashed_at and not trashed_ok:
        raise ApiError(409, "in_trash", "That file is in the trash. Restore it first.")
    return f


async def _path(db: AsyncSession, parent: uuid.UUID | None) -> list[DriveCrumb]:
    """The folders from the top level down to `parent`, inclusive."""
    out: list[DriveCrumb] = []
    pid = parent
    while pid:
        p = await db.get(DriveFolder, pid)
        if not p:
            break
        out.append(DriveCrumb(id=p.id, name=p.name))
        pid = p.parent_id
    return out[::-1]


async def _subtree(db: AsyncSession, roots: list[uuid.UUID], live_only: bool = False) -> list[uuid.UUID]:
    """`roots` and every folder inside them."""
    ids, frontier = list(roots), list(roots)
    while frontier:
        stmt = select(DriveFolder.id).where(DriveFolder.parent_id.in_(frontier))
        if live_only:
            stmt = stmt.where(_live(DriveFolder))
        frontier = list((await db.scalars(stmt)).all())
        ids += frontier
    return ids


async def _name_taken(db: AsyncSession, model: Model, parent: uuid.UUID | None, name: str, skip: uuid.UUID | None = None) -> bool:
    col = DriveFolder.parent_id if model is DriveFolder else DriveFile.folder_id
    stmt = select(func.count()).select_from(model).where(_in(col, parent), func.lower(model.name) == name.lower(), _live(model))
    if skip:
        stmt = stmt.where(model.id != skip)
    return bool(await db.scalar(stmt))


async def _free_name(db: AsyncSession, model: Model, parent: uuid.UUID | None, name: str, skip: uuid.UUID | None = None) -> str:
    """"Report.pdf" → "Report (2).pdf" when the name is taken in that folder."""
    if not await _name_taken(db, model, parent, name, skip):
        return name
    stem, dot, ext = name.rpartition(".") if model is DriveFile else ("", "", "")
    if not dot:
        stem, ext = name, ""
    n = 2
    while await _name_taken(db, model, parent, f"{stem} ({n}){'.' + ext if ext else ''}", skip):
        n += 1
    return f"{stem} ({n}){'.' + ext if ext else ''}"


async def _names(db: AsyncSession, ids: set) -> dict:
    ids = {i for i in ids if i}
    return dict((await db.execute(select(User.id, User.name).where(User.id.in_(ids)))).all()) if ids else {}


async def _folders_out(db: AsyncSession, rows: list[DriveFolder]) -> list[DriveFolderOut]:
    ids = [f.id for f in rows]
    counts: dict = {}
    if ids:
        for col, model in ((DriveFolder.parent_id, DriveFolder), (DriveFile.folder_id, DriveFile)):
            q = select(col, func.count()).select_from(model).where(col.in_(ids), _live(model)).group_by(col)
            for pid, n in (await db.execute(q)).all():
                counts[pid] = counts.get(pid, 0) + n
    names = await _names(db, {f.created_by for f in rows})
    return [
        DriveFolderOut(
            id=f.id,
            parent_id=f.parent_id,
            name=f.name,
            starred=f.starred,
            items=counts.get(f.id, 0),
            created_by=names.get(f.created_by),
            created_at=f.created_at,
            updated_at=f.updated_at,
            modified_at=f.modified_at,
            trashed_at=f.trashed_at,
        )
        for f in rows
    ]


async def _files_out(db: AsyncSession, rows: list[DriveFile]) -> list[DriveFileOut]:
    names = await _names(db, {f.uploaded_by for f in rows})
    return [
        DriveFileOut(
            id=f.id,
            folder_id=f.folder_id,
            name=f.name,
            ext=f.ext,
            size=f.size,
            starred=f.starred,
            uploaded_by=names.get(f.uploaded_by),
            created_at=f.created_at,
            updated_at=f.updated_at,
            modified_at=f.modified_at,
            trashed_at=f.trashed_at,
        )
        for f in rows
    ]


def _unlink(stored: list[str]) -> None:
    for name in stored:
        p = drive_path_for(name)
        if p:
            p.unlink(missing_ok=True)


# ---------- trash ----------
async def _trash(db: AsyncSession, user: User, folders: list[DriveFolder], files: list[DriveFile]) -> int:
    """Move items (and everything inside the folders) to the trash."""
    at, n = now(), 0
    for f in folders:
        if f.trashed_at:
            continue
        batch = uuid.uuid4()
        ids = await _subtree(db, [f.id], live_only=True)
        vals = {"trashed_at": at, "trash_batch": batch, "trashed_by": user.id}
        await db.execute(update(DriveFolder).where(DriveFolder.id.in_(ids), _live(DriveFolder)).values(**vals, trash_root=False))
        await db.execute(update(DriveFile).where(DriveFile.folder_id.in_(ids), _live(DriveFile)).values(**vals, trash_root=False))
        await db.execute(update(DriveFolder).where(DriveFolder.id == f.id).values(trash_root=True))
        n += 1
    for f in files:
        if f.trashed_at:
            continue
        f.trashed_at, f.trash_batch, f.trashed_by, f.trash_root = at, uuid.uuid4(), user.id, True
        n += 1
    return n


async def _restore(db: AsyncSession, folders: list[DriveFolder], files: list[DriveFile]) -> int:
    """Bring trashed items back where they were (the top level if that folder
    is gone or still in the trash), renaming them if the name is taken."""
    n = 0
    clear = {"trashed_at": None, "trash_batch": None, "trashed_by": None, "trash_root": False}
    for f in [*folders, *files]:
        if not f.trashed_at or not f.trash_root:
            continue  # only what the Trash lists; the rest comes back with it
        model: Model = type(f)
        parent_attr = "parent_id" if model is DriveFolder else "folder_id"
        parent = getattr(f, parent_attr)
        if parent:
            p = await db.get(DriveFolder, parent)
            if not p or (p.trashed_at and p.trash_batch != f.trash_batch):
                parent = None
        batch = f.trash_batch
        name = await _free_name(db, model, parent, f.name, skip=f.id)
        if batch and model is DriveFolder:
            await db.execute(update(DriveFolder).where(DriveFolder.trash_batch == batch).values(**clear))
            await db.execute(update(DriveFile).where(DriveFile.trash_batch == batch).values(**clear))
            await db.refresh(f)
        else:
            for k, v in clear.items():
                setattr(f, k, v)
        setattr(f, parent_attr, parent)
        f.name = name
        n += 1
    return n


async def _delete_forever(db: AsyncSession, folders: list[DriveFolder], files: list[DriveFile]) -> tuple[int, list[str]]:
    """Delete trashed items for good; returns how many and the stored files to unlink."""
    stored: list[str] = []
    folders = [f for f in folders if f.trashed_at]
    files = [f for f in files if f.trashed_at]
    if folders:
        ids = await _subtree(db, [f.id for f in folders])
        stored += list((await db.scalars(select(DriveFile.stored).where(DriveFile.folder_id.in_(ids)))).all())
    stored += [f.stored for f in files]
    for f in [*folders, *files]:
        await db.delete(f)  # the database removes what's inside folders
    return len(folders) + len(files), stored


async def _purge(db: AsyncSession) -> None:
    """Empty what's been in the trash for more than 30 days."""
    cutoff = now() - timedelta(days=TRASH_DAYS)
    folders = list((await db.scalars(select(DriveFolder).where(DriveFolder.trash_root.is_(True), DriveFolder.trashed_at < cutoff))).all())
    files = list((await db.scalars(select(DriveFile).where(DriveFile.trash_root.is_(True), DriveFile.trashed_at < cutoff))).all())
    if folders or files:
        _, stored = await _delete_forever(db, folders, files)
        await db.commit()
        _unlink(stored)


# ---------- reading ----------
@router.get("", response_model=DriveListing)
async def listing(
    db: DB,
    _: Staff,
    folder: uuid.UUID | None = None,
    q: str | None = Query(default=None, max_length=100),
    starred: bool = False,
    view: Literal["drive", "recent", "starred", "trash"] = "drive",
) -> DriveListing:
    """One folder's contents (the top level when `folder` is left out), every
    match for `q`, the recent files, everything starred, or the trash."""
    if starred:
        view = "starred"
    here, path = None, []
    fs, ff = select(DriveFolder), select(DriveFile)
    if view == "trash":
        await _purge(db)
        fs = fs.where(DriveFolder.trash_root.is_(True)).order_by(DriveFolder.trashed_at.desc())
        ff = ff.where(DriveFile.trash_root.is_(True)).order_by(DriveFile.trashed_at.desc())
    elif q:
        like = f"%{q.strip().lower()}%"
        fs = fs.where(func.lower(DriveFolder.name).like(like), _live(DriveFolder)).order_by(func.lower(DriveFolder.name))
        ff = ff.where(func.lower(DriveFile.name).like(like), _live(DriveFile)).order_by(DriveFile.modified_at.desc())
    elif view == "recent":
        fs = fs.where(false())
        ff = ff.where(_live(DriveFile)).order_by(DriveFile.modified_at.desc())
    elif view == "starred":
        fs = fs.where(DriveFolder.starred.is_(True), _live(DriveFolder)).order_by(func.lower(DriveFolder.name))
        ff = ff.where(DriveFile.starred.is_(True), _live(DriveFile)).order_by(func.lower(DriveFile.name))
    else:
        here = await _folder(db, folder)
        fs = fs.where(_in(DriveFolder.parent_id, folder), _live(DriveFolder)).order_by(func.lower(DriveFolder.name))
        ff = ff.where(_in(DriveFile.folder_id, folder), _live(DriveFile)).order_by(func.lower(DriveFile.name))
        path = await _path(db, here.parent_id) if here else []
    folders = list((await db.scalars(fs.limit(500))).all())
    files = list((await db.scalars(ff.limit(100 if view == "recent" else 2000))).all())
    return DriveListing(
        folder=(await _folders_out(db, [here]))[0] if here else None,
        path=path,
        folders=await _folders_out(db, folders),
        files=await _files_out(db, files),
    )


@router.get("/tree", response_model=list[DriveFolderOut])
async def tree(db: DB, _: Staff) -> list[DriveFolderOut]:
    """Every folder not in the trash, for the "Move to" picker and the details."""
    rows = list((await db.scalars(select(DriveFolder).where(_live(DriveFolder)).order_by(func.lower(DriveFolder.name)))).all())
    return await _folders_out(db, rows)


@router.get("/usage", response_model=DriveUsage)
async def usage(db: DB, _: Staff) -> DriveUsage:
    await _purge(db)
    total = await db.scalar(select(func.coalesce(func.sum(DriveFile.size), 0))) or 0
    files = await db.scalar(select(func.count()).select_from(DriveFile).where(_live(DriveFile))) or 0
    folders = await db.scalar(select(func.count()).select_from(DriveFolder).where(_live(DriveFolder))) or 0
    trash_bytes = await db.scalar(select(func.coalesce(func.sum(DriveFile.size), 0)).where(DriveFile.trashed_at.is_not(None))) or 0
    trash_items = (await db.scalar(select(func.count()).select_from(DriveFolder).where(DriveFolder.trash_root.is_(True))) or 0) + (
        await db.scalar(select(func.count()).select_from(DriveFile).where(DriveFile.trash_root.is_(True))) or 0
    )
    by_type: dict[str, int] = {}
    for ext, size in (await db.execute(select(DriveFile.ext, func.sum(DriveFile.size)).where(_live(DriveFile)).group_by(DriveFile.ext))).all():
        k = KINDS.get(ext, "other")
        by_type[k] = by_type.get(k, 0) + int(size or 0)
    return DriveUsage(
        files=files,
        folders=folders,
        bytes=int(total),
        limit_mb=settings.MAX_FILE_MB,
        quota_bytes=settings.DRIVE_QUOTA_GB * 1024**3,
        trash_bytes=int(trash_bytes),
        trash_items=trash_items,
        by_type=by_type,
    )


@router.get("/files/{fid}", response_model=DriveFileDetail)
async def file_detail(fid: uuid.UUID, db: DB, _: Staff) -> DriveFileDetail:
    """One file and where it is, for a shared link to it."""
    f = await _file(db, fid, trashed_ok=True)
    return DriveFileDetail(file=(await _files_out(db, [f]))[0], path=await _path(db, f.folder_id))


@router.get("/files/{fid}/content")
async def content(fid: uuid.UUID, db: DB, _: Staff, download: bool = False) -> FileResponse:
    """Open the file in the browser (PDFs, images, text) or download it."""
    f = await _file(db, fid, trashed_ok=True)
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


@router.get("/zip")
async def download_zip(
    db: DB,
    user: Staff,
    folder: list[uuid.UUID] = Query(default=[], max_length=500),
    file: list[uuid.UUID] = Query(default=[], max_length=2000),
) -> FileResponse:
    """Folders (with everything inside) and files as one zip."""
    entries: list[tuple[str, Path]] = []
    for fid in folder:
        root = await _folder(db, fid)
        assert root
        ids = await _subtree(db, [root.id], live_only=True)
        rows = list((await db.scalars(select(DriveFolder).where(DriveFolder.id.in_(ids)))).all())
        by_id = {r.id: r for r in rows}

        def rel(x: DriveFolder, top: uuid.UUID = root.id, by_id: dict = by_id) -> str:
            parts = [x.name]
            while x.id != top and x.parent_id in by_id:
                x = by_id[x.parent_id]
                parts.append(x.name)
            return "/".join(parts[::-1])

        for d in rows:
            if d.id != root.id:
                entries.append((rel(d) + "/", Path()))
        for f in (await db.scalars(select(DriveFile).where(DriveFile.folder_id.in_(ids), _live(DriveFile)))).all():
            p = drive_path_for(f.stored)
            if p:
                entries.append((f"{rel(by_id[f.folder_id])}/{f.name}", p))
        if not rows or not any(e[0].startswith(root.name + "/") for e in entries):
            entries.append((root.name + "/", Path()))
    for fid in file:
        f = await _file(db, fid)
        p = drive_path_for(f.stored)
        if p:
            entries.append((f.name, p))
    if not entries:
        raise ApiError(422, "nothing", "Pick something to download.")
    if sum(p.stat().st_size for _, p in entries if p.name) > ZIP_LIMIT:
        raise ApiError(413, "too_big", "That's more than 2 GB. Download fewer items at a time.")
    tmp = tempfile.NamedTemporaryFile(suffix=".zip", delete=False)
    seen: set[str] = set()
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        for name, p in entries:
            arc, n = name, 2
            while arc in seen:  # two picked files with the same name
                stem, dot, ext = name.rpartition(".")
                arc = f"{stem} ({n}).{ext}" if dot else f"{name} ({n})"
                n += 1
            seen.add(arc)
            if p.name:
                z.write(p, arc)
            else:
                z.writestr(arc, "")
    tmp.close()
    label = (await db.get(DriveFolder, folder[0])).name if len(folder) == 1 and not file else "Drive download"  # type: ignore[union-attr]
    return FileResponse(
        tmp.name,
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(label + '.zip')}", "Cache-Control": "no-store"},
        background=BackgroundTask(Path(tmp.name).unlink, missing_ok=True),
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


@router.post("/folders/path", response_model=DriveFolderOut)
async def ensure_path(body: DrivePathIn, db: DB, user: Staff) -> DriveFolderOut:
    """The folder at `path` under `parent_id`, made if it doesn't exist (folder uploads)."""
    parent = await _folder(db, body.parent_id)
    pid = parent.id if parent else None
    here = parent
    parts = [p.strip()[:120] for p in body.path.replace("\\", "/").split("/") if p.strip() and p.strip() not in (".", "..")]
    if not parts:
        raise ApiError(422, "bad_path", "That folder path is empty.")
    for name in parts[:20]:
        found = await db.scalar(select(DriveFolder).where(_in(DriveFolder.parent_id, pid), func.lower(DriveFolder.name) == name.lower(), _live(DriveFolder)))
        if not found:
            found = DriveFolder(parent_id=pid, name=name, created_by=user.id)
            db.add(found)
            await db.flush()
        here, pid = found, found.id
    await db.commit()
    assert here
    await db.refresh(here)
    return (await _folders_out(db, [here]))[0]


@router.patch("/folders/{fid}", response_model=DriveFolderOut)
async def update_folder(fid: uuid.UUID, body: DriveItemPatch, request: Request, db: DB, user: Staff) -> DriveFolderOut:
    f = await _folder(db, fid)
    assert f
    parent = body.parent_id if "parent_id" in body.model_fields_set else f.parent_id
    name = body.name or f.name
    if parent != f.parent_id:
        await _folder(db, parent)
        if parent and parent in await _subtree(db, [f.id]):
            raise ApiError(422, "bad_move", "A folder can't go inside itself.")
    if (parent != f.parent_id or name != f.name) and await _name_taken(db, DriveFolder, parent, name, skip=f.id):
        raise ApiError(409, "name_taken", "A folder with that name is already there.", fields={"name": "Pick another name."})
    before = {"name": f.name, "parent_id": str(f.parent_id) if f.parent_id else None}
    if name != f.name:
        f.modified_at = now()
    f.parent_id, f.name = parent, name
    if body.starred is not None:
        f.starred = body.starred
    await audit(db, "drive.folder_updated", user, "drive_folder", f.id, {"from": before, "name": name}, request)
    await db.commit()
    await db.refresh(f)
    return (await _folders_out(db, [f]))[0]


@router.delete("/folders/{fid}", response_model=Message)
async def delete_folder(fid: uuid.UUID, request: Request, db: DB, user: Staff) -> Message:
    """Move to the trash; a folder already in the trash is deleted for good."""
    f = await _folder(db, fid, trashed_ok=True)
    assert f
    if f.trashed_at:
        _, stored = await _delete_forever(db, [f], [])
        await audit(db, "drive.folder_deleted", user, "drive_folder", f.id, {"name": f.name, "files": len(stored)}, request)
        await db.commit()
        _unlink(stored)
        return Message(message="Folder deleted forever.")
    await _trash(db, user, [f], [])
    await audit(db, "drive.folder_trashed", user, "drive_folder", f.id, {"name": f.name}, request)
    await db.commit()
    return Message(message="Folder moved to the trash.")


# ---------- files ----------
@router.post("/files", response_model=DriveFileOut, status_code=201)
async def upload(request: Request, db: DB, user: Staff, file: UploadFile = File(...), folder_id: uuid.UUID | None = Form(default=None)) -> DriveFileOut:
    await _folder(db, folder_id)
    stored, ext, size = await save_drive_file(file)
    try:
        used = await db.scalar(select(func.coalesce(func.sum(DriveFile.size), 0))) or 0
        if used + size > settings.DRIVE_QUOTA_GB * 1024**3:
            raise ApiError(413, "drive_full", "The Drive is full. Empty the trash or delete files you no longer need.")
        name = await _free_name(db, DriveFile, folder_id, (file.filename or f"file.{ext}").replace("/", "_").strip()[:200] or f"file.{ext}")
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


@router.post("/files/{fid}/copy", response_model=DriveFileOut, status_code=201)
async def copy_file(fid: uuid.UUID, request: Request, db: DB, user: Staff) -> DriveFileOut:
    """"Make a copy": a new file next to the original."""
    src = await _file(db, fid)
    path = drive_path_for(src.stored)
    if not path:
        raise not_found("The file is missing from storage.")
    used = await db.scalar(select(func.coalesce(func.sum(DriveFile.size), 0))) or 0
    if used + src.size > settings.DRIVE_QUOTA_GB * 1024**3:
        raise ApiError(413, "drive_full", "The Drive is full. Empty the trash or delete files you no longer need.")
    stored = f"{uuid.uuid4().hex}.{src.ext}"
    shutil.copyfile(path, path.with_name(stored))
    try:
        name = await _free_name(db, DriveFile, src.folder_id, f"Copy of {src.name}"[:200])
        f = DriveFile(folder_id=src.folder_id, name=name, stored=stored, ext=src.ext, size=src.size, uploaded_by=user.id)
        db.add(f)
        await db.flush()
        await audit(db, "drive.file_copied", user, "drive_file", f.id, {"from": str(src.id), "name": name}, request)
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
    if name != f.name:
        f.modified_at = now()
    f.folder_id, f.name = folder, name
    if body.starred is not None:
        f.starred = body.starred
    await audit(db, "drive.file_updated", user, "drive_file", f.id, {"from": before, "name": name}, request)
    await db.commit()
    await db.refresh(f)
    return (await _files_out(db, [f]))[0]


@router.delete("/files/{fid}", response_model=Message)
async def delete_file(fid: uuid.UUID, request: Request, db: DB, user: Staff) -> Message:
    """Move to the trash; a file already in the trash is deleted for good."""
    f = await _file(db, fid, trashed_ok=True)
    if f.trashed_at:
        _, stored = await _delete_forever(db, [], [f])
        await audit(db, "drive.file_deleted", user, "drive_file", f.id, {"name": f.name}, request)
        await db.commit()
        _unlink(stored)
        return Message(message="File deleted forever.")
    await _trash(db, user, [], [f])
    await audit(db, "drive.file_trashed", user, "drive_file", f.id, {"name": f.name}, request)
    await db.commit()
    return Message(message="File moved to the trash.")


# ---------- several at once ----------
@router.post("/bulk", response_model=DriveBulkOut)
async def bulk(body: DriveBulkIn, request: Request, db: DB, user: Staff) -> DriveBulkOut:
    trashed_ok = body.action in ("restore", "delete")
    folders = [f for f in [await _folder(db, i, trashed_ok=trashed_ok) for i in dict.fromkeys(body.folders)] if f]
    files = [await _file(db, i, trashed_ok=trashed_ok) for i in dict.fromkeys(body.files)]
    if not folders and not files:
        raise ApiError(422, "nothing", "Pick something first.")
    stored: list[str] = []
    if body.action == "trash":
        done, msg = await _trash(db, user, folders, files), "Moved to the trash."
    elif body.action == "restore":
        done, msg = await _restore(db, folders, files), "Restored."
    elif body.action == "delete":
        done, stored = await _delete_forever(db, folders, files)
        msg = "Deleted forever."
    elif body.action in ("star", "unstar"):
        for f in [*folders, *files]:
            f.starred = body.action == "star"
        done, msg = len(folders) + len(files), "Added to starred." if body.action == "star" else "Removed from starred."
    else:  # move
        target = await _folder(db, body.target)
        tid = target.id if target else None
        if folders and tid:
            inside = set(await _subtree(db, [f.id for f in folders]))
            if tid in inside:
                raise ApiError(422, "bad_move", "A folder can't go inside itself.")
        done = 0
        for f in folders:
            if f.parent_id != tid:
                f.name = await _free_name(db, DriveFolder, tid, f.name, skip=f.id)
                f.parent_id = tid
                done += 1
        for x in files:
            if x.folder_id != tid:
                x.name = await _free_name(db, DriveFile, tid, x.name, skip=x.id)
                x.folder_id = tid
                done += 1
        msg = "Moved."
    await audit(db, f"drive.bulk_{body.action}", user, "drive", None, {"folders": len(folders), "files": len(files), "done": done}, request)
    await db.commit()
    _unlink(stored)
    return DriveBulkOut(done=done, message=msg)


@router.post("/trash/empty", response_model=DriveBulkOut)
async def empty_trash(request: Request, db: DB, user: Staff) -> DriveBulkOut:
    folders = list((await db.scalars(select(DriveFolder).where(DriveFolder.trash_root.is_(True)))).all())
    files = list((await db.scalars(select(DriveFile).where(DriveFile.trash_root.is_(True)))).all())
    done, stored = await _delete_forever(db, folders, files)
    await audit(db, "drive.trash_emptied", user, "drive", None, {"items": done}, request)
    await db.commit()
    _unlink(stored)
    return DriveBulkOut(done=done, message="The trash is empty.")
