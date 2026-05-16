"""Add instructions column, change evaluation_rubrics to JSON

Revision ID: a1b2c3d4e5f6
Revises: 32518e36a0f9
Create Date: 2026-05-15 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = '8a4a53d2a68f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add the new instructions column
    op.add_column('templates', sa.Column('instructions', sa.Text(), nullable=True))

    # Change evaluation_rubrics from Text to JSON.
    # PostgreSQL doesn't support ALTER COLUMN type for Text→JSON directly,
    # so we rename, add new, copy (casting through text), then drop old.
    op.add_column('templates', sa.Column('evaluation_rubrics_new', sa.JSON(), nullable=True))
    op.execute(
        "UPDATE templates SET evaluation_rubrics_new = "
        "CASE "
        "  WHEN evaluation_rubrics IS NULL THEN NULL "
        "  ELSE to_json(evaluation_rubrics) "
        "END"
    )
    op.drop_column('templates', 'evaluation_rubrics')
    op.alter_column('templates', 'evaluation_rubrics_new', new_column_name='evaluation_rubrics')


def downgrade() -> None:
    # Revert evaluation_rubrics back to Text
    op.add_column('templates', sa.Column('evaluation_rubrics_old', sa.Text(), nullable=True))
    op.execute(
        "UPDATE templates SET evaluation_rubrics_old = "
        "CASE "
        "  WHEN evaluation_rubrics IS NULL THEN NULL "
        "  ELSE evaluation_rubrics::text "
        "END"
    )
    op.drop_column('templates', 'evaluation_rubrics')
    op.alter_column('templates', 'evaluation_rubrics_old', new_column_name='evaluation_rubrics')

    # Drop the instructions column
    op.drop_column('templates', 'instructions')
