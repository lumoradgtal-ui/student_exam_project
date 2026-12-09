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
    role: Literal["admin", "student"] = "student"
    user_code: Optional[str] = Field(None, max_length=50)


class UserOut(BaseModel):
    id: int
    user_code: str
    name: str
    email: str
    role: str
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
