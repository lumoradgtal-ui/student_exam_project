from datetime import datetime
from typing import Any, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


QuestionType = Literal[
    "mcq",
    "fill_in_the_blanks",
    "match_the_following",
    "true_false",
    "short_answer",
    "long_answer",
]

ConfidenceLevel = Literal["high", "medium", "low", "manual", "missing"]


# --- Auth Schemas ---

class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=1, description="Email or user code (e.g. STU-001)")
    password: str = Field(..., min_length=1)


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: Literal["admin", "teacher", "student", "ceo"] = "student"
    user_code: Optional[str] = Field(None, max_length=50)
    class_level: Optional[str] = Field(None, max_length=50)


class UserOut(BaseModel):
    id: int
    user_code: str
    name: str
    email: str
    role: str
    class_level: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- AI Extraction Validation Schemas ---

class ExtractedQuestionSchema(BaseModel):
    question_number: int = Field(..., ge=1)
    question_type: QuestionType
    question: str = Field(..., min_length=1)
    options: Optional[Any] = None
    correct_answer: Optional[Any] = None
    answer_confidence: ConfidenceLevel = "missing"
    extraction_notes: Optional[str] = None
    marks: Optional[float] = Field(default=1.0, ge=0)

    @field_validator("question_type", mode="before")
    @classmethod
    def normalize_question_type(cls, v: Any) -> str:
        if not isinstance(v, str):
            return "short_answer"
        normalized = v.strip().lower().replace("-", "_").replace(" ", "_")
        aliases = {
            "multiple_choice": "mcq",
            "multiple_choice_question": "mcq",
            "fill_in_the_blank": "fill_in_the_blanks",
            "fill_blanks": "fill_in_the_blanks",
            "fill_in_blanks": "fill_in_the_blanks",
            "match": "match_the_following",
            "matching": "match_the_following",
            "true_or_false": "true_false",
            "boolean": "true_false",
            "short": "short_answer",
            "long": "long_answer",
            "essay": "long_answer",
        }
        normalized = aliases.get(normalized, normalized)
        allowed = {
            "mcq",
            "fill_in_the_blanks",
            "match_the_following",
            "true_false",
            "short_answer",
            "long_answer",
        }
        return normalized if normalized in allowed else "short_answer"


class ExtractedExamPayload(BaseModel):
    title: Optional[str] = None
    instructions: Optional[str] = None
    questions: List[ExtractedQuestionSchema] = Field(default_factory=list)


class ExtractedTextbookChapterSchema(BaseModel):
    chapter_number: int = Field(..., ge=1)
    chapter_title: str = Field(..., min_length=1)
    content_summary: Optional[str] = None
    questions: List[ExtractedQuestionSchema] = Field(default_factory=list)


class ExtractedTextbookPayload(BaseModel):
    title: Optional[str] = None
    chapters: List[ExtractedTextbookChapterSchema] = Field(default_factory=list)


# --- Question CRUD Schemas ---

class QuestionCreate(BaseModel):
    question_number: int = Field(..., ge=1)
    question_type: QuestionType
    question_text: str = Field(..., min_length=1)
    options: Optional[Any] = None
    correct_answer: Optional[Any] = None
    answer_confidence: ConfidenceLevel = "manual"
    extraction_notes: Optional[str] = None
    marks: Optional[float] = Field(default=1.0, ge=0)


class QuestionUpdate(BaseModel):
    question_number: Optional[int] = Field(None, ge=1)
    question_type: Optional[QuestionType] = None
    question_text: Optional[str] = Field(None, min_length=1)
    options: Optional[Any] = None
    correct_answer: Optional[Any] = None
    answer_confidence: Optional[ConfidenceLevel] = None
    extraction_notes: Optional[str] = None
    marks: Optional[float] = Field(None, ge=0)


class QuestionAdminOut(BaseModel):
    id: int
    examination_id: int
    question_number: int
    question_type: str
    question_text: str
    options: Optional[Any] = None
    correct_answer: Optional[Any] = None
    answer_confidence: str
    extraction_notes: Optional[str] = None
    marks: Optional[float] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class QuestionStudentOut(BaseModel):
    """Student-facing question schema. Never exposes correct_answer or confidence."""
    id: int
    examination_id: int
    question_number: int
    question_type: str
    question_text: str
    options: Optional[Any] = None
    marks: Optional[float] = None

    model_config = {"from_attributes": True}


# --- Examination Schemas ---

class ExaminationUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    instructions: Optional[str] = None


class ExaminationAdminOut(BaseModel):
    id: int
    title: str
    instructions: Optional[str] = None
    original_filename: Optional[str] = None
    file_type: Optional[str] = None
    total_questions: int
    total_marks: Optional[float] = None
    status: str
    processing_error: Optional[str] = None
    created_by: int
    created_at: datetime
    published_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class ExaminationAdminDetailOut(ExaminationAdminOut):
    questions: List[QuestionAdminOut] = Field(default_factory=list)


class ExaminationStudentOut(BaseModel):
    id: int
    title: str
    instructions: Optional[str] = None
    total_questions: int
    total_marks: Optional[float] = None
    published_at: Optional[datetime] = None
    submission_status: Optional[str] = None

    model_config = {"from_attributes": True}


# --- Submission Schemas ---

class SaveAnswerRequest(BaseModel):
    question_id: int
    selected_answer: Any = None


class SubmissionAnswerOut(BaseModel):
    id: int
    question_id: int
    selected_answer: Any = None
    updated_at: datetime

    model_config = {"from_attributes": True}


class SubmissionOut(BaseModel):
    id: int
    examination_id: int
    student_id: int
    status: str
    submitted_at: Optional[datetime] = None
    created_at: datetime
    answers: List[SubmissionAnswerOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class StudentExamStartOut(BaseModel):
    examination: ExaminationStudentOut
    questions: List[QuestionStudentOut]
    submission: SubmissionOut


class SubmissionAdminSummary(BaseModel):
    id: int
    examination_id: int
    examination_title: str
    student_id: int
    student_name: str
    student_code: str
    status: str
    submitted_at: Optional[datetime] = None
    created_at: datetime


class SubmissionQuestionReview(BaseModel):
    question_id: int
    question_number: int
    question_type: str
    question_text: str
    options: Optional[Any] = None
    correct_answer: Optional[Any] = None
    marks: Optional[float] = None
    selected_answer: Optional[Any] = None


class SubmissionAdminDetail(BaseModel):
    id: int
    examination_id: int
    examination_title: str
    student_id: int
    student_name: str
    student_code: str
    status: str
    submitted_at: Optional[datetime] = None
    questions: List[SubmissionQuestionReview] = Field(default_factory=list)


# --- Smart School 360: Syllabus, Aurax Media Library, Homework & CEO Analytics ---


class SyllabusQuestionOut(BaseModel):
    id: int
    chapter_id: int
    question_number: int
    question_type: str
    question_text: str
    options: Optional[Any] = None
    marks: Optional[float] = None
    page_reference: Optional[str] = None

    model_config = {"from_attributes": True}


class SyllabusChapterOut(BaseModel):
    id: int
    book_id: int
    chapter_number: int
    chapter_title: str
    content_summary: Optional[str] = None
    questions: List[SyllabusQuestionOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class SyllabusBookOut(BaseModel):
    id: int
    title: str
    class_level: str
    subject: str
    source_type: str
    original_filename: Optional[str] = None
    created_at: datetime
    chapters: List[SyllabusChapterOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class SyllabusSearchHit(BaseModel):
    book_id: int
    book_title: str
    class_level: str
    subject: str
    source_type: str
    chapter_id: int
    chapter_number: int
    chapter_title: str
    content_summary: Optional[str] = None
    questions: List[SyllabusQuestionOut] = Field(default_factory=list)


class MediaFolderCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)


class MediaAssetOut(BaseModel):
    id: int
    folder_id: Optional[int] = None
    title: str
    file_path: str
    original_filename: str
    mime_type: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class MediaFolderOut(BaseModel):
    id: int
    name: str
    created_at: datetime
    assets: List[MediaAssetOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class HomeworkCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    class_level: str = Field(..., min_length=1, max_length=50)
    subject: str = Field(..., min_length=1, max_length=120)
    chapter_id: Optional[int] = None
    instructions: Optional[str] = None
    selected_questions: Optional[List[Any]] = None
    attachments: Optional[List[Any]] = None
    target_student_ids: Optional[List[int]] = None
    deadline: Optional[datetime] = None
    status: Literal["draft", "assigned"] = "assigned"


class TeacherCreateExamRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    instructions: Optional[str] = None
    questions: List[QuestionCreate] = Field(..., min_length=1)
    publish: bool = True


class HomeworkOut(BaseModel):
    id: int
    title: str
    class_level: str
    subject: str
    chapter_id: Optional[int] = None
    chapter_title: Optional[str] = None
    chapter_number: Optional[int] = None
    chapter_summary: Optional[str] = None
    teacher_id: int
    teacher_name: Optional[str] = None
    instructions: Optional[str] = None
    selected_questions: Optional[List[Any]] = None
    attachments: Optional[List[Any]] = None
    deadline: Optional[datetime] = None
    status: str
    answer_key_text: Optional[str] = None
    created_at: datetime


class HomeworkSubmissionOut(BaseModel):
    id: int
    homework_id: int
    homework_title: Optional[str] = None
    class_level: Optional[str] = None
    subject: Optional[str] = None
    student_id: int
    student_name: str
    student_code: str
    answer_text: Optional[str] = None
    uploaded_files: Optional[List[Any]] = None
    status: str
    teacher_feedback: Optional[str] = None
    pending_highlights: Optional[str] = None
    resubmission_deadline: Optional[datetime] = None
    submission_history: Optional[List[Any]] = None
    ai_score: Optional[float] = None
    ai_max_score: Optional[float] = None
    ai_verdict: Optional[str] = None
    ai_evaluation: Optional[str] = None
    ai_approved: int = 0
    submitted_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    updated_at: datetime


class TeacherReviewRequest(BaseModel):
    action: Literal["request_correction", "mark_completed"]
    teacher_feedback: Optional[str] = None
    pending_highlights: Optional[str] = None
    resubmission_deadline: Optional[datetime] = None


class StudentHomeworkSubmitRequest(BaseModel):
    answer_text: Optional[str] = None
    uploaded_files: Optional[List[Any]] = None


class AiTutorMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)


class AiTutorRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    homework_id: Optional[int] = None
    history: Optional[List[AiTutorMessage]] = None


class AiTutorResponse(BaseModel):
    message_id: int
    reply: str
    model_used: Optional[str] = None
    image_path: Optional[str] = None
    referenced_chapters: List[str] = Field(default_factory=list)


class AiTutorHistoryItem(BaseModel):
    id: int
    student_id: int
    student_name: Optional[str] = None
    student_code: Optional[str] = None
    class_level: Optional[str] = None
    homework_id: Optional[int] = None
    role: str
    content: str
    image_path: Optional[str] = None
    mode: str
    language: str
    model_used: Optional[str] = None
    referenced_chapters: Optional[List[str]] = None
    is_reported_wrong: int = 0
    report_reason: Optional[str] = None
    escalated_to_teacher: int = 0
    teacher_resolution: Optional[str] = None
    resolved_at: Optional[datetime] = None
    created_at: datetime


class AiTutorFeedbackRequest(BaseModel):
    action: Literal["report_wrong", "escalate_to_teacher"]
    reason: Optional[str] = None


class TeacherDoubtResolveRequest(BaseModel):
    teacher_resolution: str = Field(..., min_length=1, max_length=4000)


class StudyPlanGenerateRequest(BaseModel):
    available_minutes: int = Field(default=60, ge=15, le=480)
    goal: Optional[str] = None


class StudyPlanItemOut(BaseModel):
    id: int
    student_id: int
    title: str
    subject: str
    task_type: str
    duration_minutes: int
    scheduled_date: str
    reason: Optional[str] = None
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class StudyPlanStatusUpdate(BaseModel):
    status: Literal["accepted", "completed", "skipped"]


class ApproveAiGradesRequest(BaseModel):
    submission_id: Optional[int] = None


class NotificationOut(BaseModel):
    id: int
    user_id: int
    title: str
    message: str
    link_type: str
    reference_id: Optional[int] = None
    is_read: int
    created_at: datetime

    model_config = {"from_attributes": True}


class ClassAnalyticsItem(BaseModel):
    class_level: str
    homeworks_assigned: int
    total_submissions: int
    pending: int
    submitted: int
    correction_required: int
    completed: int
    completion_rate: float


class TeacherAnalyticsItem(BaseModel):
    teacher_id: int
    teacher_name: str
    teacher_code: str
    homeworks_assigned: int
    submissions_reviewed: int
    completed_count: int


class CeoAnalyticsOut(BaseModel):
    total_books: int
    total_chapters: int
    total_homeworks_assigned: int
    total_students: int
    total_teachers: int
    status_counts: dict[str, int]
    completion_rate: float
    by_class: List[ClassAnalyticsItem]
    by_teacher: List[TeacherAnalyticsItem]
    recent_activity: List[dict[str, Any]]
