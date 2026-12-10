"""The admin Drive: folders and the files in them."""

import uuid

from sqlalchemy import BigInteger, Boolean, ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, Timestamps


class DriveFolder(Timestamps, Base):
    __tablename__ = "drive_folders"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # None = the Drive's top level. Deleting a folder deletes everything in it.
    parent_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("drive_folders.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    starred: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class DriveFile(Timestamps, Base):
    __tablename__ = "drive_files"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    folder_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("drive_folders.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))  # shown and downloaded as
    stored: Mapped[str] = mapped_column(String(60), unique=True)  # random name on disk, MEDIA_DIR/drive
    ext: Mapped[str] = mapped_column(String(10))
    size: Mapped[int] = mapped_column(BigInteger)
    starred: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
