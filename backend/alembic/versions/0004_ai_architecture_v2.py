"""AI Architecture v2: Tutor audit/escalation, Study Plan, and AI grade approval

Revision ID: 0004_ai_architecture_v2
Revises: 0003_homework_ai_grading
Create Date: 2026-12-18
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0004_ai_architecture_v2"
down_revision: Union[str, None] = "0003_homework_ai_grading"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSONType = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.add_column(
        "homework_submissions",
        sa.Column("ai_approved", sa.Integer(), nullable=False, server_default="0"),
    )

    op.create_table(
        "ai_tutor_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "student_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "homework_id",
            sa.Integer(),
            sa.ForeignKey("homeworks.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("image_path", sa.String(length=500), nullable=True),
        sa.Column("mode", sa.String(length=30), nullable=False, server_default="step_by_step"),
        sa.Column("language", sa.String(length=30), nullable=False, server_default="English"),
        sa.Column("model_used", sa.String(length=100), nullable=True),
        sa.Column("referenced_chapters", JSONType, nullable=True),
        sa.Column("is_reported_wrong", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("report_reason", sa.Text(), nullable=True),
        sa.Column("escalated_to_teacher", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("teacher_resolution", sa.Text(), nullable=True),
        sa.Column("resolved_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_ai_tutor_messages_id", "ai_tutor_messages", ["id"])
    op.create_index("ix_ai_tutor_messages_student_id", "ai_tutor_messages", ["student_id"])
    op.create_index("ix_ai_tutor_messages_escalated", "ai_tutor_messages", ["escalated_to_teacher"])

    op.create_table(
        "study_plan_items",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "student_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("subject", sa.String(length=120), nullable=False),
        sa.Column("task_type", sa.String(length=30), nullable=False, server_default="study"),
        sa.Column("duration_minutes", sa.Integer(), nullable=False, server_default="20"),
        sa.Column("scheduled_date", sa.String(length=30), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="suggested"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_study_plan_items_id", "study_plan_items", ["id"])
    op.create_index("ix_study_plan_items_student_id", "study_plan_items", ["student_id"])


def downgrade() -> None:
    op.drop_table("study_plan_items")
    op.drop_table("ai_tutor_messages")
    op.drop_column("homework_submissions", "ai_approved")
