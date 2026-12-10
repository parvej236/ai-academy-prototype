"""drop the enrolments permission (enrolments live in each course now)

Revision ID: e1b7c9d3a5f2
Revises: d8a4f1c2e6b7
Create Date: 2026-12-10 22:40:00

"""
from typing import Sequence, Union

from alembic import op

revision: str = 'e1b7c9d3a5f2'
down_revision: Union[str, None] = 'd8a4f1c2e6b7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("UPDATE access_roles SET permissions = permissions - 'enrolments' WHERE permissions ? 'enrolments'")


def downgrade() -> None:
    pass
