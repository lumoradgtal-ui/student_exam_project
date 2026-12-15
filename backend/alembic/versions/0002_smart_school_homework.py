"""Smart School 360: Syllabus, Aurax Media Library, Homework & Notifications

Revision ID: 0002_smart_school_homework
Revises: 0001_initial_schema
Create Date: 2026-12-15
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0002_smart_school_homework"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSONType = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.add_column("users", sa.Column("class_level", sa.String(length=50), nullable=True))
    op.create_index("ix_users_class_level", "users", ["class_level"])

    op.create_table(
        "syllabus_books",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("class_level", sa.String(length=50), nullable=False),
        sa.Column("subject", sa.String(length=120), nullable=False),
        sa.Column("source_type", sa.String(length=30), nullable=False, server_default="ncert"),
        sa.Column("original_filename", sa.String(length=255), nullable=True),
        sa.Column("original_file_path", sa.String(length=500), nullable=True),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_syllabus_books_id", "syllabus_books", ["id"])
    op.create_index("ix_syllabus_books_class_level", "syllabus_books", ["class_level"])
    op.create_index("ix_syllabus_books_subject", "syllabus_books", ["subject"])

    op.create_table(
        "syllabus_chapters",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "book_id",
            sa.Integer(),
            sa.ForeignKey("syllabus_books.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("chapter_title", sa.String(length=255), nullable=False),
        sa.Column("content_summary", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_syllabus_chapters_id", "syllabus_chapters", ["id"])
    op.create_index("ix_syllabus_chapters_book_id", "syllabus_chapters", ["book_id"])

    op.create_table(
        "syllabus_questions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "chapter_id",
            sa.Integer(),
            sa.ForeignKey("syllabus_chapters.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("question_number", sa.Integer(), nullable=False),
        sa.Column("question_type", sa.String(length=50), nullable=False, server_default="short_answer"),
        sa.Column("question_text", sa.Text(), nullable=False),
        sa.Column("options", JSONType, nullable=True),
        sa.Column("marks", sa.Float(), nullable=True),
        sa.Column("page_reference", sa.String(length=50), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_syllabus_questions_id", "syllabus_questions", ["id"])
    op.create_index("ix_syllabus_questions_chapter_id", "syllabus_questions", ["chapter_id"])

    op.create_table(
        "media_folders",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_media_folders_id", "media_folders", ["id"])

    op.create_table(
        "media_assets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "folder_id",
            sa.Integer(),
            sa.ForeignKey("media_folders.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("file_path", sa.String(length=500), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=100), nullable=True),
        sa.Column("uploaded_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_media_assets_id", "media_assets", ["id"])
    op.create_index("ix_media_assets_folder_id", "media_assets", ["folder_id"])

    op.create_table(
        "homeworks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("class_level", sa.String(length=50), nullable=False),
        sa.Column("subject", sa.String(length=120), nullable=False),
        sa.Column(
            "chapter_id",
            sa.Integer(),
            sa.ForeignKey("syllabus_chapters.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("teacher_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("instructions", sa.Text(), nullable=True),
        sa.Column("selected_questions", JSONType, nullable=True),
        sa.Column("attachments", JSONType, nullable=True),
        sa.Column("deadline", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="assigned"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_homeworks_id", "homeworks", ["id"])
    op.create_index("ix_homeworks_class_level", "homeworks", ["class_level"])
    op.create_index("ix_homeworks_subject", "homeworks", ["subject"])
    op.create_index("ix_homeworks_teacher_id", "homeworks", ["teacher_id"])
    op.create_index("ix_homeworks_status", "homeworks", ["status"])

    op.create_table(
        "homework_submissions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "homework_id",
            sa.Integer(),
            sa.ForeignKey("homeworks.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "student_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("answer_text", sa.Text(), nullable=True),
        sa.Column("uploaded_files", JSONType, nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="pending"),
        sa.Column("teacher_feedback", sa.Text(), nullable=True),
        sa.Column("pending_highlights", sa.Text(), nullable=True),
        sa.Column("resubmission_deadline", sa.DateTime(timezone=True), nullable=True),
        sa.Column("submission_history", JSONType, nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("homework_id", "student_id", name="uq_hw_submission_student"),
    )
    op.create_index("ix_homework_submissions_id", "homework_submissions", ["id"])
    op.create_index("ix_homework_submissions_homework_id", "homework_submissions", ["homework_id"])
    op.create_index("ix_homework_submissions_student_id", "homework_submissions", ["student_id"])
    op.create_index("ix_homework_submissions_status", "homework_submissions", ["status"])

    op.create_table(
        "notifications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("link_type", sa.String(length=50), nullable=False, server_default="homework_assigned"),
        sa.Column("reference_id", sa.Integer(), nullable=True),
        sa.Column("is_read", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_notifications_id", "notifications", ["id"])
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])


def downgrade() -> None:
    op.drop_table("notifications")
    op.drop_table("homework_submissions")
    op.drop_table("homeworks")
    op.drop_table("media_assets")
    op.drop_table("media_folders")
    op.drop_table("syllabus_questions")
    op.drop_table("syllabus_chapters")
    op.drop_table("syllabus_books")
    op.drop_index("ix_users_class_level", table_name="users")
    op.drop_column("users", "class_level")
