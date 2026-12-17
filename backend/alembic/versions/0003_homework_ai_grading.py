"""Add AI answer key and auto-grading fields to homework tables

Revision ID: 0003_homework_ai_grading
Revises: 0002_smart_school_homework
Create Date: 2026-12-17
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_homework_ai_grading"
down_revision: Union[str, None] = "0002_smart_school_homework"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("homeworks", sa.Column("answer_key_text", sa.Text(), nullable=True))
    op.add_column("homeworks", sa.Column("answer_key_file_path", sa.String(length=500), nullable=True))

    op.add_column("homework_submissions", sa.Column("ai_score", sa.Float(), nullable=True))
    op.add_column("homework_submissions", sa.Column("ai_max_score", sa.Float(), nullable=True))
    op.add_column("homework_submissions", sa.Column("ai_verdict", sa.String(length=30), nullable=True))
    op.add_column("homework_submissions", sa.Column("ai_evaluation", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("homework_submissions", "ai_evaluation")
    op.drop_column("homework_submissions", "ai_verdict")
    op.drop_column("homework_submissions", "ai_max_score")
    op.drop_column("homework_submissions", "ai_score")
    op.drop_column("homeworks", "answer_key_file_path")
    op.drop_column("homeworks", "answer_key_text")
