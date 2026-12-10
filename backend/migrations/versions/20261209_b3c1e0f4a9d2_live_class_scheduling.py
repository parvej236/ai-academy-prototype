"""live class scheduling; master schedule removed

Revision ID: b3c1e0f4a9d2
Revises: a4e42b6610c4
Create Date: 2026-12-09 22:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'b3c1e0f4a9d2'
down_revision: Union[str, None] = 'a4e42b6610c4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('live_classes', sa.Column('instructor_id', sa.UUID(), nullable=True))
    op.add_column('live_classes', sa.Column('description', sa.Text(), server_default='', nullable=False))
    op.add_column('live_classes', sa.Column('meeting_url', sa.String(length=500), server_default='', nullable=False))
    op.add_column('live_classes', sa.Column('record', sa.Boolean(), server_default='true', nullable=False))
    op.add_column('live_classes', sa.Column('created_by', sa.UUID(), nullable=True))
    op.add_column('live_classes', sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False))
    op.add_column('live_classes', sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False))
    op.create_index(op.f('ix_live_classes_instructor_id'), 'live_classes', ['instructor_id'], unique=False)
    op.create_foreign_key(op.f('fk_live_classes_instructor_id_users'), 'live_classes', 'users', ['instructor_id'], ['id'], ondelete='SET NULL')
    op.create_foreign_key(op.f('fk_live_classes_created_by_users'), 'live_classes', 'users', ['created_by'], ['id'], ondelete='SET NULL')
    # the Master schedule menu is gone: drop its permission from roles
    op.execute("UPDATE access_roles SET permissions = permissions - 'schedule' WHERE permissions ? 'schedule'")


def downgrade() -> None:
    op.drop_constraint(op.f('fk_live_classes_created_by_users'), 'live_classes', type_='foreignkey')
    op.drop_constraint(op.f('fk_live_classes_instructor_id_users'), 'live_classes', type_='foreignkey')
    op.drop_index(op.f('ix_live_classes_instructor_id'), table_name='live_classes')
    for c in ('updated_at', 'created_at', 'created_by', 'record', 'meeting_url', 'description', 'instructor_id'):
        op.drop_column('live_classes', c)
