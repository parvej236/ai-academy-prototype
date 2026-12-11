"""drive trash and modified time

Revision ID: d4f6a8c2e1b7
Revises: b8e2f4a6c1d3
Create Date: 2026-12-11 18:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd4f6a8c2e1b7'
down_revision: Union[str, None] = 'b8e2f4a6c1d3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ('drive_folders', 'drive_files')


def upgrade() -> None:
    for t in TABLES:
        op.add_column(t, sa.Column('trashed_at', sa.DateTime(timezone=True), nullable=True))
        op.add_column(t, sa.Column('trash_batch', sa.UUID(), nullable=True))
        op.add_column(t, sa.Column('trash_root', sa.Boolean(), server_default='false', nullable=False))
        op.add_column(t, sa.Column('trashed_by', sa.UUID(), nullable=True))
        op.add_column(t, sa.Column('modified_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False))
        op.create_foreign_key(op.f(f'fk_{t}_trashed_by_users'), t, 'users', ['trashed_by'], ['id'], ondelete='SET NULL')
        op.create_index(op.f(f'ix_{t}_trashed_at'), t, ['trashed_at'], unique=False)
        op.create_index(op.f(f'ix_{t}_trash_batch'), t, ['trash_batch'], unique=False)
        op.execute(f'UPDATE {t} SET modified_at = updated_at')


def downgrade() -> None:
    for t in TABLES:
        op.drop_index(op.f(f'ix_{t}_trash_batch'), table_name=t)
        op.drop_index(op.f(f'ix_{t}_trashed_at'), table_name=t)
        op.drop_constraint(op.f(f'fk_{t}_trashed_by_users'), t, type_='foreignkey')
        for c in ('modified_at', 'trashed_by', 'trash_root', 'trash_batch', 'trashed_at'):
            op.drop_column(t, c)
