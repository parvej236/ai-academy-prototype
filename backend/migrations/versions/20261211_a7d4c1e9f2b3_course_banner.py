"""courses: an uploaded banner picture

Revision ID: a7d4c1e9f2b3
Revises: f3c8a2d6b9e1
Create Date: 2026-12-11 00:10:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'a7d4c1e9f2b3'
down_revision: Union[str, None] = 'f3c8a2d6b9e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('courses', sa.Column('banner_url', sa.String(length=200), server_default='', nullable=False))


def downgrade() -> None:
    op.drop_column('courses', 'banner_url')
