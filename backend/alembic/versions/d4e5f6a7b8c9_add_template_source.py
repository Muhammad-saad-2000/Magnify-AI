"""Add template source

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-05-16 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d4e5f6a7b8c9"
down_revision: Union[str, Sequence[str], None] = "c3d4e5f6a7b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("templates", sa.Column("source_template_id", sa.UUID(), nullable=True))
    op.create_index(op.f("ix_templates_source_template_id"), "templates", ["source_template_id"], unique=False)
    op.create_foreign_key(
        "fk_templates_source_template_id_templates",
        "templates",
        "templates",
        ["source_template_id"],
        ["id"],
    )


def downgrade() -> None:
    op.drop_constraint("fk_templates_source_template_id_templates", "templates", type_="foreignkey")
    op.drop_index(op.f("ix_templates_source_template_id"), table_name="templates")
    op.drop_column("templates", "source_template_id")
