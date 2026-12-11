"""The admin Drive: folders and the files in them.

Deleting moves things to the trash: `trashed_at` is set on the item and on
everything inside it, all sharing one `trash_batch`, and only the item that
was deleted is a `trash_root` (what the Trash shows). Restoring a root brings
back its whole batch. Items stay in the trash for 30 days."""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, Timestamps


class _Trash:
    trashed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    trash_batch: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True)
    trash_root: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    trashed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    # renamed or uploaded; starring, moving and trashing don't count
    modified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DriveFolder(_Trash, Timestamps, Base):
    __tablename__ = "drive_folders"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # None = the Drive's top level. Deleting a folder forever deletes everything in it.
    parent_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("drive_folders.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    starred: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class DriveFile(_Trash, Timestamps, Base):
    __tablename__ = "drive_files"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    folder_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("drive_folders.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))  # shown and downloaded as
    stored: Mapped[str] = mapped_column(String(60), unique=True)  # random name on disk, MEDIA_DIR/drive
    ext: Mapped[str] = mapped_column(String(10))
    size: Mapped[int] = mapped_column(BigInteger)
    starred: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
