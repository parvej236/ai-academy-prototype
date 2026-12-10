"""departments: a cover photo instead of a head of department

Revision ID: f3c8a2d6b9e1
Revises: e1b7c9d3a5f2
Create Date: 2026-12-10 23:30:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'f3c8a2d6b9e1'
down_revision: Union[str, None] = 'e1b7c9d3a5f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('departments', sa.Column('cover_url', sa.String(length=200), server_default='', nullable=False))
    op.drop_column('departments', 'head_title')
    op.drop_column('departments', 'head')


def downgrade() -> None:
    op.add_column('departments', sa.Column('head', sa.String(length=120), server_default='', nullable=False))
    op.add_column('departments', sa.Column('head_title', sa.String(length=200), server_default='', nullable=False))
    op.drop_column('departments', 'cover_url')
