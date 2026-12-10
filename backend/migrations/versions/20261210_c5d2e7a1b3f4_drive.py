"""drive folders and files; mentors permission removed

Revision ID: c5d2e7a1b3f4
Revises: b3c1e0f4a9d2
Create Date: 2026-12-10 21:40:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'c5d2e7a1b3f4'
down_revision: Union[str, None] = 'b3c1e0f4a9d2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'drive_folders',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('parent_id', sa.UUID(), nullable=True),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('starred', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('created_by', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['parent_id'], ['drive_folders.id'], name=op.f('fk_drive_folders_parent_id_drive_folders'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['created_by'], ['users.id'], name=op.f('fk_drive_folders_created_by_users'), ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_drive_folders')),
    )
    op.create_index(op.f('ix_drive_folders_parent_id'), 'drive_folders', ['parent_id'], unique=False)
    op.create_table(
        'drive_files',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('folder_id', sa.UUID(), nullable=True),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('stored', sa.String(length=60), nullable=False),
        sa.Column('ext', sa.String(length=10), nullable=False),
        sa.Column('size', sa.BigInteger(), nullable=False),
        sa.Column('starred', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('uploaded_by', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['folder_id'], ['drive_folders.id'], name=op.f('fk_drive_files_folder_id_drive_folders'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['uploaded_by'], ['users.id'], name=op.f('fk_drive_files_uploaded_by_users'), ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_drive_files')),
        sa.UniqueConstraint('stored', name=op.f('uq_drive_files_stored')),
    )
    op.create_index(op.f('ix_drive_files_folder_id'), 'drive_files', ['folder_id'], unique=False)
    # the Mentors and tutors menu is gone: drop its permission from roles
    op.execute("UPDATE access_roles SET permissions = permissions - 'mentors' WHERE permissions ? 'mentors'")


def downgrade() -> None:
    op.drop_index(op.f('ix_drive_files_folder_id'), table_name='drive_files')
    op.drop_table('drive_files')
    op.drop_index(op.f('ix_drive_folders_parent_id'), table_name='drive_folders')
    op.drop_table('drive_folders')
