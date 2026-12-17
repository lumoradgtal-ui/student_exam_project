from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, require_student, require_teacher
from app.database import get_db
from app.models import (
    Examination,
    Homework,
    HomeworkSubmission,
    Notification,
    Question,
    SyllabusBook,
    SyllabusChapter,
    User,
)
from app.schemas import (
    AiTutorRequest,
    AiTutorResponse,
    ExaminationAdminOut,
    HomeworkCreateRequest,
    HomeworkOut,
    HomeworkSubmissionOut,
    NotificationOut,
    StudentHomeworkSubmitRequest,
    TeacherCreateExamRequest,
    TeacherReviewRequest,
    UserOut,
)
from app.services.ai_extractor import (
    AIExtractionError,
    ask_ai_tutor,
    evaluate_student_homework_with_ai,
)
from app.services.document_processor import DocumentProcessingError, extract_document_content
from app.storage import get_storage_backend

router = APIRouter(prefix="/api/homework", tags=["Homework"])


def _to_homework_out(hw: Homework) -> HomeworkOut:
    return HomeworkOut(
        id=hw.id,
        title=hw.title,
        class_level=hw.class_level,
        subject=hw.subject,
        chapter_id=hw.chapter_id,
        chapter_title=hw.chapter.chapter_title if hw.chapter else None,
        chapter_number=hw.chapter.chapter_number if hw.chapter else None,
        chapter_summary=hw.chapter.content_summary if hw.chapter else None,
        teacher_id=hw.teacher_id,
        teacher_name=hw.teacher.name if hw.teacher else None,
        instructions=hw.instructions,
        selected_questions=hw.selected_questions or [],
        attachments=hw.attachments or [],
        deadline=hw.deadline,
        status=hw.status,
        answer_key_text=hw.answer_key_text,
        created_at=hw.created_at,
    )


def _to_submission_out(sub: HomeworkSubmission) -> HomeworkSubmissionOut:
    return HomeworkSubmissionOut(
        id=sub.id,
        homework_id=sub.homework_id,
        homework_title=sub.homework.title if sub.homework else None,
        class_level=sub.homework.class_level if sub.homework else None,
        subject=sub.homework.subject if sub.homework else None,
        student_id=sub.student_id,
        student_name=sub.student.name if sub.student else "",
        student_code=sub.student.user_code if sub.student else "",
        answer_text=sub.answer_text,
        uploaded_files=sub.uploaded_files or [],
        status=sub.status,
        teacher_feedback=sub.teacher_feedback,
        pending_highlights=sub.pending_highlights,
        resubmission_deadline=sub.resubmission_deadline,
        submission_history=sub.submission_history or [],
        ai_score=sub.ai_score,
        ai_max_score=sub.ai_max_score,
        ai_verdict=sub.ai_verdict,
        ai_evaluation=sub.ai_evaluation,
        submitted_at=sub.submitted_at,
        completed_at=sub.completed_at,
        updated_at=sub.updated_at,
    )


def _assign_to_class_students(
    db: Session,
    hw: Homework,
    teacher: User,
    target_student_ids: Optional[List[int]] = None,
) -> None:
    query = db.query(User).filter(User.role == "student", User.class_level == hw.class_level)
    if target_student_ids:
        query = query.filter(User.id.in_(target_student_ids))
    students = query.all()
    for stu in students:
        existing = (
            db.query(HomeworkSubmission)
            .filter(HomeworkSubmission.homework_id == hw.id, HomeworkSubmission.student_id == stu.id)
            .first()
        )
        if not existing:
            db.add(HomeworkSubmission(homework_id=hw.id, student_id=stu.id, status="pending"))
            db.add(
                Notification(
                    user_id=stu.id,
                    title=f"New {hw.subject} Homework",
                    message=f"{teacher.name} assigned '{hw.title}'.",
                    link_type="homework_assigned",
                    reference_id=hw.id,
                )
            )


# --- Teacher Endpoints ---


@router.get("/teacher/students", response_model=List[UserOut])
def list_class_students(
    class_level: Optional[str] = None,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    """List students for the requested class (or the teacher's assigned class)."""
    target_class = class_level or teacher.class_level
    query = db.query(User).filter(User.role == "student")
    if target_class:
        query = query.filter(User.class_level == target_class)
    students = query.order_by(User.user_code.asc()).all()
    return [UserOut.model_validate(s) for s in students]


@router.post("/teacher", response_model=HomeworkOut, status_code=status.HTTP_201_CREATED)
def create_homework(
    payload: HomeworkCreateRequest,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    if payload.chapter_id is not None:
        ch = db.query(SyllabusChapter).filter(SyllabusChapter.id == payload.chapter_id).first()
        if not ch:
            raise HTTPException(status_code=404, detail="Referenced chapter not found")

    hw = Homework(
        title=payload.title.strip(),
        class_level=payload.class_level.strip(),
        subject=payload.subject.strip(),
        chapter_id=payload.chapter_id,
        teacher_id=teacher.id,
        instructions=payload.instructions,
        selected_questions=payload.selected_questions or [],
        attachments=payload.attachments or [],
        deadline=payload.deadline,
        status=payload.status,
    )
    db.add(hw)
    db.flush()

    if hw.status == "assigned":
        _assign_to_class_students(db, hw, teacher, payload.target_student_ids)

    db.commit()
    refreshed = (
        db.query(Homework)
        .options(joinedload(Homework.teacher), joinedload(Homework.chapter))
        .filter(Homework.id == hw.id)
        .first()
    )
    return _to_homework_out(refreshed)


@router.post("/teacher/create-exam", response_model=ExaminationAdminOut, status_code=status.HTTP_201_CREATED)
def teacher_create_exam_from_syllabus(
    payload: TeacherCreateExamRequest,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    """Create and optionally publish an online Examination directly from selected textbook chapter questions."""
    now = datetime.now(timezone.utc)
    total_marks = sum(q.marks or 0.0 for q in payload.questions)
    exam = Examination(
        title=payload.title.strip(),
        instructions=payload.instructions.strip() if payload.instructions else None,
        total_questions=len(payload.questions),
        total_marks=total_marks,
        status="published" if payload.publish else "approved",
        created_by=teacher.id,
        published_at=now if payload.publish else None,
    )
    db.add(exam)
    db.flush()

    for idx, q in enumerate(payload.questions, start=1):
        db.add(
            Question(
                examination_id=exam.id,
                question_number=q.question_number or idx,
                question_type=q.question_type,
                question_text=q.question_text.strip(),
                options=q.options,
                correct_answer=q.correct_answer,
                answer_confidence=q.answer_confidence,
                marks=q.marks if q.marks is not None else 1.0,
            )
        )

    db.commit()
    db.refresh(exam)
    return ExaminationAdminOut.model_validate(exam)


@router.get("/teacher", response_model=List[HomeworkOut])
def list_teacher_homeworks(
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    query = db.query(Homework).options(joinedload(Homework.teacher), joinedload(Homework.chapter))
    if teacher.role != "admin":
        query = query.filter(Homework.teacher_id == teacher.id)
    items = query.order_by(Homework.created_at.desc()).all()
    return [_to_homework_out(hw) for hw in items]


@router.post("/teacher/{hw_id}/publish", response_model=HomeworkOut)
def publish_draft_homework(
    hw_id: int,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    hw = (
        db.query(Homework)
        .options(joinedload(Homework.teacher), joinedload(Homework.chapter))
        .filter(Homework.id == hw_id)
        .first()
    )
    if not hw:
        raise HTTPException(status_code=404, detail="Homework not found")
    hw.status = "assigned"
    _assign_to_class_students(db, hw, teacher)
    db.commit()
    db.refresh(hw)
    return _to_homework_out(hw)


@router.get("/teacher/{hw_id}/submissions", response_model=List[HomeworkSubmissionOut])
def list_homework_submissions(
    hw_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    hw = db.query(Homework).filter(Homework.id == hw_id).first()
    if not hw:
        raise HTTPException(status_code=404, detail="Homework not found")
    subs = (
        db.query(HomeworkSubmission)
        .options(joinedload(HomeworkSubmission.student), joinedload(HomeworkSubmission.homework))
        .filter(HomeworkSubmission.homework_id == hw_id)
        .order_by(HomeworkSubmission.updated_at.desc())
        .all()
    )
    return [_to_submission_out(s) for s in subs]


@router.post("/teacher/submissions/{sub_id}/review", response_model=HomeworkSubmissionOut)
def review_student_submission(
    sub_id: int,
    payload: TeacherReviewRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    sub = (
        db.query(HomeworkSubmission)
        .options(joinedload(HomeworkSubmission.student), joinedload(HomeworkSubmission.homework))
        .filter(HomeworkSubmission.id == sub_id)
        .first()
    )
    if not sub:
        raise HTTPException(status_code=404, detail="Submission not found")

    if payload.action == "request_correction":
        sub.status = "correction_required"
        sub.teacher_feedback = payload.teacher_feedback
        sub.pending_highlights = payload.pending_highlights
        sub.resubmission_deadline = payload.resubmission_deadline
        db.add(
            Notification(
                user_id=sub.student_id,
                title=f"Correction Needed: {sub.homework.title}",
                message=payload.pending_highlights
                or payload.teacher_feedback
                or "Your teacher requested corrections. Please review and resubmit.",
                link_type="correction_required",
                reference_id=sub.homework_id,
            )
        )
    else:
        sub.status = "completed"
        sub.teacher_feedback = payload.teacher_feedback or "Great job! Completed."
        sub.pending_highlights = None
        sub.completed_at = datetime.now(timezone.utc)
        db.add(
            Notification(
                user_id=sub.student_id,
                title=f"Completed: {sub.homework.title}",
                message="Your teacher marked this homework as completed!",
                link_type="homework_completed",
                reference_id=sub.homework_id,
            )
        )

    db.commit()
    db.refresh(sub)
    return _to_submission_out(sub)


@router.post("/teacher/{hw_id}/auto-grade", response_model=List[HomeworkSubmissionOut])
async def auto_grade_homework_submissions(
    hw_id: int,
    answer_key_text: Optional[str] = Form(None),
    file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    """Upload a reference answer key once and have AI automatically check all submitted student work."""
    hw = db.query(Homework).filter(Homework.id == hw_id).first()
    if not hw:
        raise HTTPException(status_code=404, detail="Homework not found")

    storage = get_storage_backend()
    combined_key_parts: list[str] = []
    if answer_key_text and answer_key_text.strip():
        combined_key_parts.append(answer_key_text.strip())

    if file and file.filename:
        content = await file.read()
        if content:
            stored_path = storage.save_file(content, file.filename)
            hw.answer_key_file_path = stored_path
            try:
                doc_content = extract_document_content(storage.get_file_path(stored_path), file.filename)
                if doc_content.raw_text:
                    combined_key_parts.append(doc_content.raw_text)
            except DocumentProcessingError:
                pass

    final_key = "\n\n".join(combined_key_parts).strip() or (hw.answer_key_text or "").strip()
    if not final_key:
        raise HTTPException(
            status_code=400,
            detail="Please provide answer key text or upload a readable answer key PDF/image.",
        )

    hw.answer_key_text = final_key
    db.flush()

    subs = (
        db.query(HomeworkSubmission)
        .options(joinedload(HomeworkSubmission.student), joinedload(HomeworkSubmission.homework))
        .filter(HomeworkSubmission.homework_id == hw_id)
        .order_by(HomeworkSubmission.updated_at.desc())
        .all()
    )

    q_lines = "\n".join(
        f"- {q.get('question_text', '')}" for q in (hw.selected_questions or [])
    )
    questions_context = f"Instructions: {hw.instructions or 'None'}\nQuestions:\n{q_lines}"

    for sub in subs:
        if sub.status == "pending":
            continue

        student_parts: list[str] = []
        if sub.answer_text and sub.answer_text.strip():
            student_parts.append(sub.answer_text.strip())
        for uf in sub.uploaded_files or []:
            fpath = uf.get("file_path")
            if fpath:
                disk_path = storage.get_file_path(fpath)
                if disk_path.exists():
                    try:
                        extracted = extract_document_content(disk_path, uf.get("title") or disk_path.name)
                        if extracted.raw_text:
                            student_parts.append(extracted.raw_text)
                    except DocumentProcessingError:
                        pass

        student_work = "\n\n".join(student_parts).strip()
        try:
            result = evaluate_student_homework_with_ai(
                homework_title=hw.title,
                questions_text=questions_context,
                answer_key_text=final_key,
                student_submission_text=student_work,
            )
        except AIExtractionError as exc:
            raise HTTPException(status_code=503, detail=str(exc))

        sub.ai_score = result["score"]
        sub.ai_max_score = result["max_score"]
        sub.ai_verdict = result["verdict"]
        sub.ai_evaluation = result["feedback"]
        sub.teacher_feedback = result["feedback"]
        sub.pending_highlights = result["pending_highlights"]

        if result["verdict"] == "correct":
            sub.status = "completed"
            sub.completed_at = datetime.now(timezone.utc)
            db.add(
                Notification(
                    user_id=sub.student_id,
                    title=f"Checked & Completed: {hw.title}",
                    message=f"Score: {result['score']}/{result['max_score']}. {result['feedback']}",
                    link_type="homework_completed",
                    reference_id=hw.id,
                )
            )
        else:
            sub.status = "correction_required"
            db.add(
                Notification(
                    user_id=sub.student_id,
                    title=f"Correction Needed: {hw.title}",
                    message=result["pending_highlights"] or result["feedback"],
                    link_type="correction_required",
                    reference_id=hw.id,
                )
            )

    db.commit()
    refreshed_subs = (
        db.query(HomeworkSubmission)
        .options(joinedload(HomeworkSubmission.student), joinedload(HomeworkSubmission.homework))
        .filter(HomeworkSubmission.homework_id == hw_id)
        .order_by(HomeworkSubmission.updated_at.desc())
        .all()
    )
    return [_to_submission_out(s) for s in refreshed_subs]


# --- Student Endpoints ---


@router.get("/student", response_model=List[HomeworkOut])
def list_student_homeworks(
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    """Return assigned homeworks specifically assigned to this student."""
    items = (
        db.query(Homework)
        .join(HomeworkSubmission, HomeworkSubmission.homework_id == Homework.id)
        .options(joinedload(Homework.teacher), joinedload(Homework.chapter))
        .filter(
            Homework.status == "assigned",
            HomeworkSubmission.student_id == student.id,
        )
        .order_by(Homework.created_at.desc())
        .all()
    )
    return [_to_homework_out(hw) for hw in items]


@router.get("/student/submissions", response_model=List[HomeworkSubmissionOut])
def list_my_homework_submissions(
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    subs = (
        db.query(HomeworkSubmission)
        .options(joinedload(HomeworkSubmission.student), joinedload(HomeworkSubmission.homework))
        .filter(HomeworkSubmission.student_id == student.id)
        .order_by(HomeworkSubmission.updated_at.desc())
        .all()
    )
    return [_to_submission_out(s) for s in subs]


@router.post("/student/{hw_id}/submit", response_model=HomeworkSubmissionOut)
def submit_or_resubmit_homework(
    hw_id: int,
    payload: StudentHomeworkSubmitRequest,
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    hw = db.query(Homework).filter(Homework.id == hw_id, Homework.status == "assigned").first()
    if not hw:
        raise HTTPException(status_code=404, detail="Assigned homework not found")

    sub = (
        db.query(HomeworkSubmission)
        .options(joinedload(HomeworkSubmission.student), joinedload(HomeworkSubmission.homework))
        .filter(HomeworkSubmission.homework_id == hw_id, HomeworkSubmission.student_id == student.id)
        .first()
    )
    if not sub:
        sub = HomeworkSubmission(homework_id=hw_id, student_id=student.id, status="pending")
        db.add(sub)
        db.flush()

    if sub.status == "completed":
        raise HTTPException(status_code=409, detail="Homework is already marked completed")

    # Preserve previous attempt in history if already submitted once
    history = list(sub.submission_history or [])
    if sub.submitted_at is not None:
        history.append(
            {
                "submitted_at": sub.submitted_at.isoformat(),
                "answer_text": sub.answer_text,
                "uploaded_files": sub.uploaded_files or [],
                "teacher_feedback": sub.teacher_feedback,
                "pending_highlights": sub.pending_highlights,
            }
        )

    sub.submission_history = history
    sub.answer_text = payload.answer_text
    sub.uploaded_files = payload.uploaded_files or []
    sub.status = "submitted"
    sub.submitted_at = datetime.now(timezone.utc)

    db.commit()
    refreshed = (
        db.query(HomeworkSubmission)
        .options(joinedload(HomeworkSubmission.student), joinedload(HomeworkSubmission.homework))
        .filter(HomeworkSubmission.id == sub.id)
        .first()
    )
    return _to_submission_out(refreshed)


@router.post("/student/ai-tutor", response_model=AiTutorResponse)
def student_ai_tutor(
    payload: AiTutorRequest,
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    """AI Voice & Chat Teacher grounded in the student's class textbooks and homework/corrections."""
    class_lvl = student.class_level or "Class 1"
    books = (
        db.query(SyllabusBook)
        .options(joinedload(SyllabusBook.chapters).joinedload(SyllabusChapter.questions))
        .filter(SyllabusBook.class_level == class_lvl)
        .all()
    )

    referenced: list[str] = []
    tb_parts: list[str] = []
    for bk in books:
        for ch in bk.chapters:
            ref_label = f"{bk.title} - Ch {ch.chapter_number}: {ch.chapter_title}"
            referenced.append(ref_label)
            q_lines = "\n".join(
                f"  Q{q.question_number}: {q.question_text}" for q in ch.questions[:10]
            )
            tb_parts.append(
                f"[{ref_label}]\nSummary: {ch.content_summary or ''}\n{q_lines}"
            )

    textbook_context = "\n\n".join(tb_parts)[:14000]

    hw_context = ""
    if payload.homework_id is not None:
        hw = (
            db.query(Homework)
            .options(joinedload(Homework.chapter))
            .filter(Homework.id == payload.homework_id)
            .first()
        )
        if hw:
            sub = (
                db.query(HomeworkSubmission)
                .filter(
                    HomeworkSubmission.homework_id == hw.id,
                    HomeworkSubmission.student_id == student.id,
                )
                .first()
            )
            hw_q_lines = "\n".join(
                f"- {q.get('question_text', '')}" for q in (hw.selected_questions or [])
            )
            hw_context = (
                f"Homework: {hw.title} ({hw.subject})\n"
                f"Instructions: {hw.instructions or 'None'}\n"
                f"Questions:\n{hw_q_lines}\n"
            )
            if sub and (sub.teacher_feedback or sub.pending_highlights):
                hw_context += (
                    f"Teacher Correction Request: {sub.pending_highlights or ''}\n"
                    f"Teacher Feedback: {sub.teacher_feedback or ''}\n"
                )

    try:
        reply = ask_ai_tutor(
            student_name=student.name,
            class_level=class_lvl,
            user_message=payload.message.strip(),
            textbook_context=textbook_context,
            homework_context=hw_context,
            history=[m.model_dump() for m in (payload.history or [])],
        )
    except AIExtractionError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    return AiTutorResponse(reply=reply, referenced_chapters=referenced[:8])


# --- Notifications ---


@router.get("/notifications", response_model=List[NotificationOut])
def list_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    notes = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(30)
        .all()
    )
    return [NotificationOut.model_validate(n) for n in notes]


@router.post("/notifications/{notif_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notif_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = (
        db.query(Notification)
        .filter(Notification.id == notif_id, Notification.user_id == current_user.id)
        .first()
    )
    if not note:
        raise HTTPException(status_code=404, detail="Notification not found")
    note.is_read = 1
    db.commit()
    db.refresh(note)
    return NotificationOut.model_validate(note)
