"""Add users and owner scoping

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-05-16 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c3d4e5f6a7b8"
down_revision: Union[str, Sequence[str], None] = "b2c3d4e5f6a7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("password_hash", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email"),
    )
    op.create_index(op.f("ix_users_email"), "users", ["email"], unique=True)

    op.add_column("templates", sa.Column("user_id", sa.UUID(), nullable=True))
    op.create_index(op.f("ix_templates_user_id"), "templates", ["user_id"], unique=False)
    op.create_foreign_key("fk_templates_user_id_users", "templates", "users", ["user_id"], ["id"])

    op.add_column("content_entries", sa.Column("user_id", sa.UUID(), nullable=True))
    op.create_index(op.f("ix_content_entries_user_id"), "content_entries", ["user_id"], unique=False)
    op.create_foreign_key("fk_content_entries_user_id_users", "content_entries", "users", ["user_id"], ["id"])

    op.add_column("user_settings", sa.Column("user_id", sa.UUID(), nullable=True))
    op.create_index(op.f("ix_user_settings_user_id"), "user_settings", ["user_id"], unique=True)
    op.create_foreign_key("fk_user_settings_user_id_users", "user_settings", "users", ["user_id"], ["id"])


def downgrade() -> None:
    op.drop_constraint("fk_user_settings_user_id_users", "user_settings", type_="foreignkey")
    op.drop_index(op.f("ix_user_settings_user_id"), table_name="user_settings")
    op.drop_column("user_settings", "user_id")

    op.drop_constraint("fk_content_entries_user_id_users", "content_entries", type_="foreignkey")
    op.drop_index(op.f("ix_content_entries_user_id"), table_name="content_entries")
    op.drop_column("content_entries", "user_id")

    op.drop_constraint("fk_templates_user_id_users", "templates", type_="foreignkey")
    op.drop_index(op.f("ix_templates_user_id"), table_name="templates")
    op.drop_column("templates", "user_id")

    op.drop_index(op.f("ix_users_email"), table_name="users")
    op.drop_table("users")
