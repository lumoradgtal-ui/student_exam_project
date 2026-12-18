from datetime import datetime, timezone

from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

# Use JSONB on PostgreSQL and standard JSON on other backends (e.g., SQLite for tests)
JSONType = JSON().with_variant(JSONB, "postgresql")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_code: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, index=True)  # "admin" | "teacher" | "student" | "ceo"
    class_level: Mapped[str | None] = mapped_column(String(50), nullable=True, index=True)  # e.g. "Class 1", "JEE"
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    created_examinations: Mapped[list["Examination"]] = relationship(
        "Examination", back_populates="creator"
    )
    submissions: Mapped[list["Submission"]] = relationship(
        "Submission", back_populates="student"
    )


class Examination(Base):
    __tablename__ = "examinations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    original_file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    original_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    file_type: Mapped[str | None] = mapped_column(String(50), nullable=True)  # "pdf" | "image"
    total_questions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_marks: Mapped[float | None] = mapped_column(Float, nullable=True)
    # Status: draft | processing | ready_for_review | approved | published | failed
    status: Mapped[str] = mapped_column(String(30), default="draft", nullable=False, index=True)
    processing_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    creator: Mapped["User"] = relationship("User", back_populates="created_examinations")
    questions: Mapped[list["Question"]] = relationship(
        "Question",
        back_populates="examination",
        cascade="all, delete-orphan",
        order_by="Question.question_number",
    )
    submissions: Mapped[list["Submission"]] = relationship(
        "Submission",
        back_populates="examination",
        cascade="all, delete-orphan",
    )


class Question(Base):
    __tablename__ = "questions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    examination_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("examinations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    question_number: Mapped[int] = mapped_column(Integer, nullable=False)
    # mcq | fill_in_the_blanks | match_the_following | true_false | short_answer | long_answer
    question_type: Mapped[str] = mapped_column(String(50), nullable=False)
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    options: Mapped[object | None] = mapped_column(JSONType, nullable=True)
    correct_answer: Mapped[object | None] = mapped_column(JSONType, nullable=True)
    # high | medium | low | manual | missing
    answer_confidence: Mapped[str] = mapped_column(String(20), default="missing", nullable=False)
    extraction_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    marks: Mapped[float | None] = mapped_column(Float, default=1.0, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    examination: Mapped["Examination"] = relationship("Examination", back_populates="questions")
    submission_answers: Mapped[list["SubmissionAnswer"]] = relationship(
        "SubmissionAnswer", back_populates="question", cascade="all, delete-orphan"
    )


class Submission(Base):
    __tablename__ = "submissions"
    __table_args__ = (
        UniqueConstraint("examination_id", "student_id", name="uq_submission_exam_student"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    examination_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("examinations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # in_progress | submitted
    status: Mapped[str] = mapped_column(String(30), default="in_progress", nullable=False, index=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    examination: Mapped["Examination"] = relationship("Examination", back_populates="submissions")
    student: Mapped["User"] = relationship("User", back_populates="submissions")
    answers: Mapped[list["SubmissionAnswer"]] = relationship(
        "SubmissionAnswer",
        back_populates="submission",
        cascade="all, delete-orphan",
    )


class SubmissionAnswer(Base):
    __tablename__ = "submission_answers"
    __table_args__ = (
        UniqueConstraint("submission_id", "question_id", name="uq_submission_answer_question"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    submission_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("submissions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    question_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    selected_answer: Mapped[object | None] = mapped_column(JSONType, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

    submission: Mapped["Submission"] = relationship("Submission", back_populates="answers")
    question: Mapped["Question"] = relationship("Question", back_populates="submission_answers")


# --- Smart School 360: Digitised Syllabus, Aurax Library, Homework & Notifications ---


class SyllabusBook(Base):
    __tablename__ = "syllabus_books"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    class_level: Mapped[str] = mapped_column(String(50), nullable=False, index=True)  # e.g. "Class 1", "JEE"
    subject: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    source_type: Mapped[str] = mapped_column(String(30), default="ncert", nullable=False)  # "ncert" | "dynamic"
    original_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    original_file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_by: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    chapters: Mapped[list["SyllabusChapter"]] = relationship(
        "SyllabusChapter",
        back_populates="book",
        cascade="all, delete-orphan",
        order_by="SyllabusChapter.chapter_number",
    )


class SyllabusChapter(Base):
    __tablename__ = "syllabus_chapters"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    book_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("syllabus_books.id", ondelete="CASCADE"), nullable=False, index=True
    )
    chapter_number: Mapped[int] = mapped_column(Integer, nullable=False)
    chapter_title: Mapped[str] = mapped_column(String(255), nullable=False)
    content_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    book: Mapped["SyllabusBook"] = relationship("SyllabusBook", back_populates="chapters")
    questions: Mapped[list["SyllabusQuestion"]] = relationship(
        "SyllabusQuestion",
        back_populates="chapter",
        cascade="all, delete-orphan",
        order_by="SyllabusQuestion.question_number",
    )


class SyllabusQuestion(Base):
    __tablename__ = "syllabus_questions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    chapter_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("syllabus_chapters.id", ondelete="CASCADE"), nullable=False, index=True
    )
    question_number: Mapped[int] = mapped_column(Integer, nullable=False)
    question_type: Mapped[str] = mapped_column(String(50), default="short_answer", nullable=False)
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    options: Mapped[object | None] = mapped_column(JSONType, nullable=True)
    marks: Mapped[float | None] = mapped_column(Float, default=1.0, nullable=True)
    page_reference: Mapped[str | None] = mapped_column(String(50), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    chapter: Mapped["SyllabusChapter"] = relationship("SyllabusChapter", back_populates="questions")


class MediaFolder(Base):
    __tablename__ = "media_folders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    created_by: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    assets: Mapped[list["MediaAsset"]] = relationship(
        "MediaAsset", back_populates="folder", cascade="all, delete-orphan"
    )


class MediaAsset(Base):
    __tablename__ = "media_assets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    folder_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("media_folders.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    uploaded_by: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    folder: Mapped["MediaFolder | None"] = relationship("MediaFolder", back_populates="assets")


class Homework(Base):
    __tablename__ = "homeworks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    class_level: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    subject: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    chapter_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("syllabus_chapters.id", ondelete="SET NULL"), nullable=True
    )
    teacher_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    selected_questions: Mapped[object | None] = mapped_column(JSONType, nullable=True)
    attachments: Mapped[object | None] = mapped_column(JSONType, nullable=True)
    deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="assigned", nullable=False, index=True)  # "draft" | "assigned"
    answer_key_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    answer_key_file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    teacher: Mapped["User"] = relationship("User")
    chapter: Mapped["SyllabusChapter | None"] = relationship("SyllabusChapter")
    submissions: Mapped[list["HomeworkSubmission"]] = relationship(
        "HomeworkSubmission", back_populates="homework", cascade="all, delete-orphan"
    )


class HomeworkSubmission(Base):
    __tablename__ = "homework_submissions"
    __table_args__ = (
        UniqueConstraint("homework_id", "student_id", name="uq_hw_submission_student"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    homework_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("homeworks.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    answer_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    uploaded_files: Mapped[object | None] = mapped_column(JSONType, nullable=True)
    # pending | submitted | correction_required | completed
    status: Mapped[str] = mapped_column(String(30), default="pending", nullable=False, index=True)
    teacher_feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    pending_highlights: Mapped[str | None] = mapped_column(Text, nullable=True)
    resubmission_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    submission_history: Mapped[object | None] = mapped_column(JSONType, nullable=True)
    ai_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    ai_max_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    ai_verdict: Mapped[str | None] = mapped_column(String(30), nullable=True)
    ai_evaluation: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_approved: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

    homework: Mapped["Homework"] = relationship("Homework", back_populates="submissions")
    student: Mapped["User"] = relationship("User")


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    link_type: Mapped[str] = mapped_column(String(50), default="homework_assigned", nullable=False)
    reference_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_read: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class AiTutorMessage(Base):
    __tablename__ = "ai_tutor_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    homework_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("homeworks.id", ondelete="SET NULL"), nullable=True
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # "user" | "assistant"
    content: Mapped[str] = mapped_column(Text, nullable=False)
    image_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    mode: Mapped[str] = mapped_column(String(30), default="step_by_step", nullable=False)
    language: Mapped[str] = mapped_column(String(30), default="English", nullable=False)
    model_used: Mapped[str | None] = mapped_column(String(100), nullable=True)
    referenced_chapters: Mapped[object | None] = mapped_column(JSONType, nullable=True)
    is_reported_wrong: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    report_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    escalated_to_teacher: Mapped[int] = mapped_column(Integer, default=0, nullable=False, index=True)
    teacher_resolution: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolved_by: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id"), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    student: Mapped["User"] = relationship("User", foreign_keys=[student_id])


class StudyPlanItem(Base):
    __tablename__ = "study_plan_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    subject: Mapped[str] = mapped_column(String(120), nullable=False)
    task_type: Mapped[str] = mapped_column(String(30), default="study", nullable=False)  # "study" | "revision" | "break"
    duration_minutes: Mapped[int] = mapped_column(Integer, default=20, nullable=False)
    scheduled_date: Mapped[str] = mapped_column(String(30), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    # suggested | accepted | completed | skipped
    status: Mapped[str] = mapped_column(String(30), default="suggested", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
