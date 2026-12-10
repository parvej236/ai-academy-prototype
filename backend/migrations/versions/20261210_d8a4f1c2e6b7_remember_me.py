"""remember me on sign-in sessions

Revision ID: d8a4f1c2e6b7
Revises: c5d2e7a1b3f4
Create Date: 2026-12-10 22:10:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd8a4f1c2e6b7'
down_revision: Union[str, None] = 'c5d2e7a1b3f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('auth_sessions', sa.Column('remember', sa.Boolean(), server_default='true', nullable=False))


def downgrade() -> None:
    op.drop_column('auth_sessions', 'remember')
