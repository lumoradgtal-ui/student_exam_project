from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.auth import require_student
from app.database import get_db
from app.models import Examination, Question, Submission, SubmissionAnswer, User
from app.schemas import (
    ExaminationStudentOut,
    QuestionStudentOut,
    SaveAnswerRequest,
    StudentExamStartOut,
    SubmissionAnswerOut,
    SubmissionOut,
)

router = APIRouter(prefix="/api/student", tags=["Student"])


def _get_published_exam_or_404(db: Session, exam_id: int) -> Examination:
    exam = (
        db.query(Examination)
        .filter(Examination.id == exam_id, Examination.status == "published")
        .first()
    )
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Published examination not found",
        )
    return exam


@router.get("/examinations", response_model=List[ExaminationStudentOut])
def list_published_examinations(
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    exams = (
        db.query(Examination)
        .filter(Examination.status == "published")
        .order_by(Examination.published_at.desc(), Examination.created_at.desc())
        .all()
    )
    submissions = (
        db.query(Submission)
        .filter(Submission.student_id == student.id)
        .all()
    )
    sub_map = {s.examination_id: s.status for s in submissions}

    return [
        ExaminationStudentOut(
            id=e.id,
            title=e.title,
            instructions=e.instructions,
            total_questions=e.total_questions,
            total_marks=e.total_marks,
            published_at=e.published_at,
            submission_status=sub_map.get(e.id),
        )
        for e in exams
    ]


@router.get("/examinations/{exam_id}/questions", response_model=List[QuestionStudentOut])
def get_examination_questions(
    exam_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_student),
):
    _get_published_exam_or_404(db, exam_id)
    questions = (
        db.query(Question)
        .filter(Question.examination_id == exam_id)
        .order_by(Question.question_number.asc())
        .all()
    )
    return [QuestionStudentOut.model_validate(q) for q in questions]


@router.post("/examinations/{exam_id}/start", response_model=StudentExamStartOut)
def start_examination(
    exam_id: int,
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    exam = _get_published_exam_or_404(db, exam_id)
    questions = (
        db.query(Question)
        .filter(Question.examination_id == exam_id)
        .order_by(Question.question_number.asc())
        .all()
    )

    submission = (
        db.query(Submission)
        .options(joinedload(Submission.answers))
        .filter(Submission.examination_id == exam_id, Submission.student_id == student.id)
        .first()
    )
    if submission and submission.status == "submitted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already submitted this examination.",
        )

    if not submission:
        submission = Submission(
            examination_id=exam_id,
            student_id=student.id,
            status="in_progress",
        )
        db.add(submission)
        db.commit()
        db.refresh(submission)

    exam_out = ExaminationStudentOut(
        id=exam.id,
        title=exam.title,
        instructions=exam.instructions,
        total_questions=exam.total_questions,
        total_marks=exam.total_marks,
        published_at=exam.published_at,
        submission_status=submission.status,
    )
    return StudentExamStartOut(
        examination=exam_out,
        questions=[QuestionStudentOut.model_validate(q) for q in questions],
        submission=SubmissionOut.model_validate(submission),
    )


@router.put("/examinations/{exam_id}/answers", response_model=SubmissionAnswerOut)
def save_answer(
    exam_id: int,
    payload: SaveAnswerRequest,
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    _get_published_exam_or_404(db, exam_id)
    submission = (
        db.query(Submission)
        .filter(Submission.examination_id == exam_id, Submission.student_id == student.id)
        .first()
    )
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Examination has not been started yet.",
        )
    if submission.status == "submitted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot modify answers after examination submission.",
        )

    question = (
        db.query(Question)
        .filter(Question.id == payload.question_id, Question.examination_id == exam_id)
        .first()
    )
    if not question:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found in this examination.",
        )

    existing = (
        db.query(SubmissionAnswer)
        .filter(
            SubmissionAnswer.submission_id == submission.id,
            SubmissionAnswer.question_id == payload.question_id,
        )
        .first()
    )
    if existing:
        existing.selected_answer = payload.selected_answer
        answer_row = existing
    else:
        answer_row = SubmissionAnswer(
            submission_id=submission.id,
            question_id=payload.question_id,
            selected_answer=payload.selected_answer,
        )
        db.add(answer_row)

    db.commit()
    db.refresh(answer_row)
    return SubmissionAnswerOut.model_validate(answer_row)


class SubmitExamRequest(BaseModel):
    answers: Optional[List[SaveAnswerRequest]] = None


@router.post("/examinations/{exam_id}/submit", response_model=SubmissionOut)
def submit_examination(
    exam_id: int,
    payload: Optional[SubmitExamRequest] = None,
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    _get_published_exam_or_404(db, exam_id)
    submission = (
        db.query(Submission)
        .options(joinedload(Submission.answers))
        .filter(Submission.examination_id == exam_id, Submission.student_id == student.id)
        .first()
    )
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Examination has not been started yet.",
        )
    if submission.status == "submitted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Examination has already been submitted.",
        )

    if payload and payload.answers:
        valid_q_ids = {
            q.id
            for q in db.query(Question.id).filter(Question.examination_id == exam_id).all()
        }
        existing_map = {a.question_id: a for a in submission.answers}
        for item in payload.answers:
            if item.question_id not in valid_q_ids:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Question {item.question_id} not found in this examination.",
                )
            if item.question_id in existing_map:
                existing_map[item.question_id].selected_answer = item.selected_answer
            else:
                db.add(
                    SubmissionAnswer(
                        submission_id=submission.id,
                        question_id=item.question_id,
                        selected_answer=item.selected_answer,
                    )
                )

    submission.status = "submitted"
    submission.submitted_at = datetime.now(timezone.utc)
    db.commit()

    refreshed = (
        db.query(Submission)
        .options(joinedload(Submission.answers))
        .filter(Submission.id == submission.id)
        .first()
    )
    return SubmissionOut.model_validate(refreshed)


@router.get("/examinations/{exam_id}/submission", response_model=SubmissionOut)
def get_my_submission(
    exam_id: int,
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    _get_published_exam_or_404(db, exam_id)
    submission = (
        db.query(Submission)
        .options(joinedload(Submission.answers))
        .filter(Submission.examination_id == exam_id, Submission.student_id == student.id)
        .first()
    )
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No submission found for this examination.",
        )
    return SubmissionOut.model_validate(submission)
