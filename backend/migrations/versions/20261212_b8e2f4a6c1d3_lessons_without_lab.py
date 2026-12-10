"""lessons: no lab type any more; lab lessons become readings

Revision ID: b8e2f4a6c1d3
Revises: a7d4c1e9f2b3
Create Date: 2026-12-12 00:10:00

"""
from typing import Sequence, Union

from alembic import op

revision: str = 'b8e2f4a6c1d3'
down_revision: Union[str, None] = 'a7d4c1e9f2b3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("UPDATE lessons SET kind = 'reading' WHERE kind = 'lab'")


def downgrade() -> None:
    pass  # which readings were labs isn't recorded
