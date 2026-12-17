import json
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, require_admin, require_teacher
from app.database import get_db
from app.models import SyllabusBook, SyllabusChapter, SyllabusQuestion, User
from app.schemas import SyllabusBookOut, SyllabusQuestionOut, SyllabusSearchHit
from app.services.ai_extractor import (
    AIExtractionError,
    extract_questions_with_ai,
    extract_textbook_chapters_with_ai,
)
from app.services.document_processor import DocumentProcessingError, extract_document_content
from app.storage import get_storage_backend

router = APIRouter(prefix="/api/syllabus", tags=["Syllabus"])

ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg"}


@router.post("/upload", response_model=SyllabusBookOut, status_code=status.HTTP_201_CREATED)
async def upload_and_digitise_syllabus(
    file: UploadFile = File(...),
    title: str = Form(...),
    class_level: str = Form(...),
    subject: str = Form(...),
    source_type: str = Form("ncert"),
    chapter_number: Optional[int] = Form(None),
    chapter_title: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    staff: User = Depends(require_teacher),
):
    """Upload a full multi-chapter textbook or single chapter PDF/image and digitise it."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename is required")

    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported format. Allowed: PDF, PNG, JPG, JPEG")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    storage = get_storage_backend()
    stored_path = storage.save_file(content, file.filename)
    file_path = storage.get_file_path(stored_path)

    effective_class = (
        staff.class_level
        if staff.role == "teacher" and staff.class_level
        else class_level.strip()
    )
    book = SyllabusBook(
        title=title.strip(),
        class_level=effective_class,
        subject=subject.strip(),
        source_type=source_type.strip().lower(),
        original_filename=file.filename,
        original_file_path=stored_path,
        created_by=staff.id,
    )
    db.add(book)
    db.flush()

    if chapter_number is None:
        # Full multi-chapter textbook mode
        parsed_chapters = []
        fallback_summary = ""
        try:
            doc_content = extract_document_content(file_path, file.filename)
            fallback_summary = doc_content.raw_text[:600].strip()
            textbook_payload = extract_textbook_chapters_with_ai(doc_content.raw_text[:28000])
            parsed_chapters = textbook_payload.chapters
        except (DocumentProcessingError, AIExtractionError) as exc:
            fallback_summary = f"Uploaded textbook ({file.filename}). Extraction note: {exc}"

        if parsed_chapters:
            for ch_idx, ch_data in enumerate(parsed_chapters, start=1):
                chapter = SyllabusChapter(
                    book_id=book.id,
                    chapter_number=ch_data.chapter_number or ch_idx,
                    chapter_title=ch_data.chapter_title.strip(),
                    content_summary=(ch_data.content_summary or "").strip() or fallback_summary,
                )
                db.add(chapter)
                db.flush()
                for q_idx, q in enumerate(ch_data.questions, start=1):
                    db.add(
                        SyllabusQuestion(
                            chapter_id=chapter.id,
                            question_number=q.question_number or q_idx,
                            question_type=q.question_type,
                            question_text=q.question.strip(),
                            options=q.options,
                            marks=q.marks if q.marks is not None else 1.0,
                            page_reference=None,
                        )
                    )
        else:
            db.add(
                SyllabusChapter(
                    book_id=book.id,
                    chapter_number=1,
                    chapter_title=(chapter_title or "").strip() or f"{subject.strip()} - Chapter 1",
                    content_summary=fallback_summary or f"Digitised content from {file.filename}",
                )
            )
    else:
        extracted_questions = []
        summary_text = ""
        try:
            doc_content = extract_document_content(file_path, file.filename)
            summary_text = doc_content.raw_text[:600].strip()
            ai_payload = extract_questions_with_ai(doc_content.raw_text[:18000])
            extracted_questions = ai_payload.questions
        except (DocumentProcessingError, AIExtractionError) as exc:
            summary_text = f"Uploaded textbook ({file.filename}). Extraction note: {exc}"

        ch_title = (chapter_title or "").strip() or f"{subject.strip()} - Chapter {chapter_number}"
        chapter = SyllabusChapter(
            book_id=book.id,
            chapter_number=chapter_number,
            chapter_title=ch_title,
            content_summary=summary_text or f"Digitised content from {file.filename}",
        )
        db.add(chapter)
        db.flush()

        for idx, q in enumerate(extracted_questions, start=1):
            db.add(
                SyllabusQuestion(
                    chapter_id=chapter.id,
                    question_number=q.question_number or idx,
                    question_type=q.question_type,
                    question_text=q.question.strip(),
                    options=q.options,
                    marks=q.marks if q.marks is not None else 1.0,
                    page_reference=None,
                )
            )

    db.commit()
    refreshed = (
        db.query(SyllabusBook)
        .options(joinedload(SyllabusBook.chapters).joinedload(SyllabusChapter.questions))
        .filter(SyllabusBook.id == book.id)
        .first()
    )
    return SyllabusBookOut.model_validate(refreshed)


@router.get("/books", response_model=List[SyllabusBookOut])
def list_syllabus_books(
    class_level: Optional[str] = None,
    subject: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(SyllabusBook).options(
        joinedload(SyllabusBook.chapters).joinedload(SyllabusChapter.questions)
    )
    effective_class = (
        current_user.class_level
        if current_user.role == "teacher" and current_user.class_level
        else class_level
    )
    if effective_class:
        query = query.filter(SyllabusBook.class_level == effective_class)
    if subject:
        query = query.filter(SyllabusBook.subject.ilike(f"%{subject}%"))
    books = query.order_by(SyllabusBook.created_at.desc()).all()
    return [SyllabusBookOut.model_validate(b) for b in books]


@router.get("/search", response_model=List[SyllabusSearchHit])
def search_syllabus(
    book_id: Optional[int] = None,
    class_level: Optional[str] = None,
    subject: Optional[str] = None,
    chapter_number: Optional[int] = None,
    q: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Search digitised syllabus by textbook, class, subject, chapter number, or keyword."""
    query = (
        db.query(SyllabusChapter)
        .join(SyllabusBook, SyllabusChapter.book_id == SyllabusBook.id)
        .options(joinedload(SyllabusChapter.book), joinedload(SyllabusChapter.questions))
    )

    if book_id is not None:
        query = query.filter(SyllabusBook.id == book_id)
    effective_class = (
        current_user.class_level
        if current_user.role == "teacher" and current_user.class_level
        else class_level
    )
    if effective_class:
        query = query.filter(SyllabusBook.class_level == effective_class)
    if subject:
        query = query.filter(SyllabusBook.subject.ilike(f"%{subject.strip()}%"))
    if chapter_number is not None:
        query = query.filter(SyllabusChapter.chapter_number == chapter_number)

    chapters = query.order_by(SyllabusBook.class_level, SyllabusChapter.chapter_number).all()

    keyword = (q or "").strip().lower()
    hits: List[SyllabusSearchHit] = []
    for ch in chapters:
        matching_questions = ch.questions
        if keyword:
            chapter_match = (
                keyword in ch.chapter_title.lower()
                or keyword in (ch.content_summary or "").lower()
                or keyword in ch.book.title.lower()
                or keyword in ch.book.subject.lower()
            )
            filtered_qs = [
                sq for sq in ch.questions if keyword in sq.question_text.lower()
            ]
            if not chapter_match and not filtered_qs:
                continue
            if not chapter_match and filtered_qs:
                matching_questions = filtered_qs

        hits.append(
            SyllabusSearchHit(
                book_id=ch.book.id,
                book_title=ch.book.title,
                class_level=ch.book.class_level,
                subject=ch.book.subject,
                source_type=ch.book.source_type,
                chapter_id=ch.id,
                chapter_number=ch.chapter_number,
                chapter_title=ch.chapter_title,
                content_summary=ch.content_summary,
                questions=[SyllabusQuestionOut.model_validate(sq) for sq in matching_questions],
            )
        )
    return hits


@router.delete("/books/{book_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_syllabus_book(
    book_id: int,
    db: Session = Depends(get_db),
    staff: User = Depends(require_teacher),
):
    book = db.query(SyllabusBook).filter(SyllabusBook.id == book_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Syllabus book not found")
    if staff.role == "teacher" and staff.class_level and book.class_level != staff.class_level:
        raise HTTPException(status_code=403, detail="Cannot delete textbooks from another class")
    if book.original_file_path:
        get_storage_backend().delete_file(book.original_file_path)
    db.delete(book)
    db.commit()
