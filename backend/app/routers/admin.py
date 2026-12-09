from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.auth import require_admin
from app.database import get_db
from app.models import Examination, Question, Submission, SubmissionAnswer, User
from app.schemas import (
    ExaminationAdminDetailOut,
    ExaminationAdminOut,
    ExaminationUpdate,
    QuestionAdminOut,
    QuestionCreate,
    QuestionUpdate,
    SubmissionAdminDetail,
    SubmissionAdminSummary,
    SubmissionQuestionReview,
)
from app.services.ai_extractor import AIExtractionError, extract_questions_with_ai
from app.services.document_processor import DocumentProcessingError, extract_document_content
from app.storage import get_storage_backend

router = APIRouter(prefix="/api/admin", tags=["Admin"])

ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg"}


def _recalculate_exam_totals(db: Session, exam: Examination) -> None:
    questions = db.query(Question).filter(Question.examination_id == exam.id).all()
    exam.total_questions = len(questions)
    exam.total_marks = sum(q.marks or 0.0 for q in questions) if questions else 0.0


def _get_exam_or_404(db: Session, exam_id: int) -> Examination:
    exam = db.query(Examination).filter(Examination.id == exam_id).first()
    if not exam:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Examination not found")
    return exam


@router.post("/examinations/upload", response_model=ExaminationAdminOut, status_code=status.HTTP_201_CREATED)
async def upload_examination_document(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    if not file.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Filename is required")

    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{ext}'. Allowed: PDF, PNG, JPG, JPEG.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty")

    storage = get_storage_backend()
    stored_path = storage.save_file(content, file.filename)

    exam_title = (title or "").strip() or Path(file.filename).stem.replace("_", " ").replace("-", " ").title()
    file_type = "pdf" if ext == ".pdf" else "image"

    exam = Examination(
        title=exam_title,
        original_file_path=stored_path,
        original_filename=file.filename,
        file_type=file_type,
        status="draft",
        created_by=admin_user.id,
    )
    db.add(exam)
    db.commit()
    db.refresh(exam)
    return ExaminationAdminOut.model_validate(exam)


@router.post("/examinations/{exam_id}/process", response_model=ExaminationAdminDetailOut)
def process_examination_document(
    exam_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    exam = _get_exam_or_404(db, exam_id)
    if not exam.original_file_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No uploaded document associated with this examination",
        )

    storage = get_storage_backend()
    file_path = storage.get_file_path(exam.original_file_path)
    if not file_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uploaded document file not found on storage",
        )

    exam.status = "processing"
    exam.processing_error = None
    db.commit()

    try:
        doc_content = extract_document_content(file_path, exam.original_filename)
        extracted = extract_questions_with_ai(doc_content.raw_text)
    except (DocumentProcessingError, AIExtractionError) as exc:
        exam.status = "failed"
        exam.processing_error = str(exc)
        db.commit()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    except Exception as exc:
        exam.status = "failed"
        exam.processing_error = f"Unexpected processing error: {exc}"
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=exam.processing_error,
        )

    # Clear previously extracted questions if re-processing
    db.query(Question).filter(Question.examination_id == exam.id).delete()

    if extracted.title and exam.title == Path(exam.original_filename or "").stem.replace("_", " ").replace("-", " ").title():
        exam.title = extracted.title.strip()
    if extracted.instructions:
        exam.instructions = extracted.instructions.strip()

    for idx, q in enumerate(extracted.questions, start=1):
        question_row = Question(
            examination_id=exam.id,
            question_number=q.question_number or idx,
            question_type=q.question_type,
            question_text=q.question.strip(),
            options=q.options,
            correct_answer=q.correct_answer,
            answer_confidence=q.answer_confidence,
            extraction_notes=q.extraction_notes,
            marks=q.marks if q.marks is not None else 1.0,
        )
        db.add(question_row)

    db.flush()
    _recalculate_exam_totals(db, exam)
    exam.status = "ready_for_review"
    exam.processing_error = None
    db.commit()

    refreshed = (
        db.query(Examination)
        .options(joinedload(Examination.questions))
        .filter(Examination.id == exam.id)
        .first()
    )
    return ExaminationAdminDetailOut.model_validate(refreshed)


@router.get("/examinations", response_model=List[ExaminationAdminOut])
def list_examinations(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    exams = db.query(Examination).order_by(Examination.created_at.desc()).all()
    return [ExaminationAdminOut.model_validate(e) for e in exams]


@router.get("/examinations/{exam_id}", response_model=ExaminationAdminDetailOut)
def get_examination_detail(
    exam_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    exam = (
        db.query(Examination)
        .options(joinedload(Examination.questions))
        .filter(Examination.id == exam_id)
        .first()
    )
    if not exam:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Examination not found")
    return ExaminationAdminDetailOut.model_validate(exam)


@router.patch("/examinations/{exam_id}", response_model=ExaminationAdminOut)
def update_examination(
    exam_id: int,
    payload: ExaminationUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    exam = _get_exam_or_404(db, exam_id)
    if payload.title is not None:
        exam.title = payload.title.strip()
    if payload.instructions is not None:
        exam.instructions = payload.instructions.strip() or None
    db.commit()
    db.refresh(exam)
    return ExaminationAdminOut.model_validate(exam)


@router.delete("/examinations/{exam_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_examination(
    exam_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    exam = _get_exam_or_404(db, exam_id)
    if exam.original_file_path:
        storage = get_storage_backend()
        storage.delete_file(exam.original_file_path)
    db.delete(exam)
    db.commit()


@router.post("/examinations/{exam_id}/questions", response_model=QuestionAdminOut, status_code=status.HTTP_201_CREATED)
def add_question(
    exam_id: int,
    payload: QuestionCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    exam = _get_exam_or_404(db, exam_id)
    question = Question(
        examination_id=exam.id,
        question_number=payload.question_number,
        question_type=payload.question_type,
        question_text=payload.question_text.strip(),
        options=payload.options,
        correct_answer=payload.correct_answer,
        answer_confidence=payload.answer_confidence,
        extraction_notes=payload.extraction_notes,
        marks=payload.marks,
    )
    db.add(question)
    db.flush()
    _recalculate_exam_totals(db, exam)
    if exam.status in {"draft", "failed"}:
        exam.status = "ready_for_review"
    db.commit()
    db.refresh(question)
    return QuestionAdminOut.model_validate(question)


@router.patch("/questions/{question_id}", response_model=QuestionAdminOut)
def update_question(
    question_id: int,
    payload: QuestionUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    question = db.query(Question).filter(Question.id == question_id).first()
    if not question:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(question, field, value)

    # If admin manually set a correct_answer without explicitly setting confidence, mark manual
    if "correct_answer" in update_data and "answer_confidence" not in update_data:
        question.answer_confidence = "manual" if update_data["correct_answer"] is not None else "missing"

    exam = _get_exam_or_404(db, question.examination_id)
    db.flush()
    _recalculate_exam_totals(db, exam)
    # Editing a previously approved exam returns it to ready_for_review until re-approved
    if exam.status == "approved":
        exam.status = "ready_for_review"
    db.commit()
    db.refresh(question)
    return QuestionAdminOut.model_validate(question)


@router.delete("/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(
    question_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    question = db.query(Question).filter(Question.id == question_id).first()
    if not question:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")

    exam = _get_exam_or_404(db, question.examination_id)
    db.delete(question)
    db.flush()
    _recalculate_exam_totals(db, exam)
    db.commit()


@router.post("/examinations/{exam_id}/approve", response_model=ExaminationAdminOut)
def approve_examination(
    exam_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    exam = _get_exam_or_404(db, exam_id)
    question_count = db.query(Question).filter(Question.examination_id == exam.id).count()
    if question_count == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot approve an examination with zero questions",
        )
    _recalculate_exam_totals(db, exam)
    exam.status = "approved"
    db.commit()
    db.refresh(exam)
    return ExaminationAdminOut.model_validate(exam)


@router.post("/examinations/{exam_id}/publish", response_model=ExaminationAdminOut)
def publish_examination(
    exam_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    exam = _get_exam_or_404(db, exam_id)
    if exam.status != "approved" and exam.status != "published":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Examination must be reviewed and approved before publishing",
        )
    question_count = db.query(Question).filter(Question.examination_id == exam.id).count()
    if question_count == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot publish an examination with zero questions",
        )
    _recalculate_exam_totals(db, exam)
    exam.status = "published"
    if not exam.published_at:
        exam.published_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(exam)
    return ExaminationAdminOut.model_validate(exam)


@router.get("/submissions", response_model=List[SubmissionAdminSummary])
def list_submissions(
    examination_id: Optional[int] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    query = (
        db.query(Submission)
        .options(joinedload(Submission.student), joinedload(Submission.examination))
        .order_by(Submission.submitted_at.desc(), Submission.created_at.desc())
    )
    if examination_id is not None:
        query = query.filter(Submission.examination_id == examination_id)

    submissions = query.all()
    return [
        SubmissionAdminSummary(
            id=sub.id,
            examination_id=sub.examination_id,
            examination_title=sub.examination.title,
            student_id=sub.student_id,
            student_name=sub.student.name,
            student_code=sub.student.user_code,
            status=sub.status,
            submitted_at=sub.submitted_at,
            created_at=sub.created_at,
        )
        for sub in submissions
    ]


@router.get("/submissions/{submission_id}", response_model=SubmissionAdminDetail)
def get_submission_detail(
    submission_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    submission = (
        db.query(Submission)
        .options(
            joinedload(Submission.student),
            joinedload(Submission.examination).joinedload(Examination.questions),
            joinedload(Submission.answers),
        )
        .filter(Submission.id == submission_id)
        .first()
    )
    if not submission:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")

    answer_map: dict[int, SubmissionAnswer] = {a.question_id: a for a in submission.answers}
    questions_review = []
    for q in sorted(submission.examination.questions, key=lambda item: item.question_number):
        ans = answer_map.get(q.id)
        questions_review.append(
            SubmissionQuestionReview(
                question_id=q.id,
                question_number=q.question_number,
                question_type=q.question_type,
                question_text=q.question_text,
                options=q.options,
                correct_answer=q.correct_answer,
                marks=q.marks,
                selected_answer=ans.selected_answer if ans else None,
            )
        )

    return SubmissionAdminDetail(
        id=submission.id,
        examination_id=submission.examination_id,
        examination_title=submission.examination.title,
        student_id=submission.student_id,
        student_name=submission.student.name,
        student_code=submission.student.user_code,
        status=submission.status,
        submitted_at=submission.submitted_at,
        questions=questions_review,
    )
