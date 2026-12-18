import io
from pathlib import Path
from unittest.mock import patch

import pymupdf as fitz
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app
from app.schemas import (
    ExtractedExamPayload,
    ExtractedQuestionSchema,
    ExtractedTextbookChapterSchema,
    ExtractedTextbookPayload,
)
from app.storage import LocalStorageBackend
from init_db import seed_default_users, seed_demo_syllabus_and_homework


@pytest.fixture()
def test_env(tmp_path: Path):
    db_path = tmp_path / "test_exam.db"
    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    db = TestingSessionLocal()
    seed_default_users(db)
    seed_demo_syllabus_and_homework(db)
    db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db

    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    storage_instance = LocalStorageBackend(str(upload_dir))

    with patch("app.routers.admin.get_storage_backend", return_value=storage_instance):
        yield TestClient(app), tmp_path

    app.dependency_overrides.clear()


def _create_digital_pdf_bytes(text_lines: list[str]) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    y = 72
    for line in text_lines:
        page.insert_text((72, y), line, fontsize=12)
        y += 20
    data = doc.tobytes()
    doc.close()
    return data


def _create_image_bytes(text_lines: list[str]) -> bytes:
    img = Image.new("RGB", (900, 400), color="white")
    draw = ImageDraw.Draw(img)
    y = 40
    for line in text_lines:
        draw.text((40, y), line, fill="black")
        y += 35
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _create_scanned_pdf_bytes(text_lines: list[str]) -> bytes:
    img_bytes = _create_image_bytes(text_lines)
    doc = fitz.open()
    page = doc.new_page(width=900, height=400)
    page.insert_image(page.rect, stream=img_bytes)
    data = doc.tobytes()
    doc.close()
    return data


def _login(client: TestClient, path: str, identifier: str, password: str) -> str:
    res = client.post(path, json={"identifier": identifier, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_role_based_access_control(test_env):
    client, _ = test_env

    # Unauthenticated access rejected
    assert client.get("/api/admin/examinations").status_code == 401
    assert client.get("/api/student/examinations").status_code == 401

    admin_token = _login(client, "/api/auth/admin/login", "admin@exam.edu", "admin123")
    student_token = _login(client, "/api/auth/student/login", "STU-001", "student123")

    # Student cannot log into admin endpoint
    res = client.post(
        "/api/auth/admin/login",
        json={"identifier": "STU-001", "password": "student123"},
    )
    assert res.status_code == 403

    # Student cannot access admin routes
    assert (
        client.get(
            "/api/admin/examinations",
            headers={"Authorization": f"Bearer {student_token}"},
        ).status_code
        == 403
    )

    # Admin cannot access student-only routes
    assert (
        client.get(
            "/api/student/examinations",
            headers={"Authorization": f"Bearer {admin_token}"},
        ).status_code
        == 403
    )


def test_document_extraction_digital_pdf_scanned_pdf_and_image(test_env):
    client, _ = test_env
    admin_token = _login(client, "/api/auth/admin/login", "admin@exam.edu", "admin123")
    headers = {"Authorization": f"Bearer {admin_token}"}

    sample_payload = ExtractedExamPayload(
        title="General Knowledge Test",
        instructions="Answer all questions.",
        questions=[
            ExtractedQuestionSchema(
                question_number=1,
                question_type="mcq",
                question="What is the capital of India?",
                options=["Mumbai", "Delhi", "Chennai", "Bengaluru"],
                correct_answer="Delhi",
                answer_confidence="high",
                marks=1,
            ),
            ExtractedQuestionSchema(
                question_number=2,
                question_type="fill_in_the_blanks",
                question="Water boils at ____ degrees Celsius.",
                options=None,
                correct_answer=None,
                answer_confidence="missing",
                extraction_notes="No answer key provided for Q2.",
                marks=2,
            ),
        ],
    )

    # 1. Digital PDF
    pdf_bytes = _create_digital_pdf_bytes(
        [
            "Question 1: What is the capital of India?",
            "A. Mumbai  B. Delhi  C. Chennai  D. Bengaluru",
            "Question 2: Water boils at ____ degrees Celsius.",
        ]
    )
    up_res = client.post(
        "/api/admin/examinations/upload",
        headers=headers,
        files={"file": ("sample.pdf", pdf_bytes, "application/pdf")},
    )
    assert up_res.status_code == 201
    exam_id = up_res.json()["id"]

    with patch("app.routers.admin.extract_questions_with_ai", return_value=sample_payload) as mock_ai:
        proc_res = client.post(f"/api/admin/examinations/{exam_id}/process", headers=headers)
        assert proc_res.status_code == 200, proc_res.text
        extracted_raw_text = mock_ai.call_args[0][0]
        assert "What is the capital of India?" in extracted_raw_text

    # 2. Scanned PDF (OCR)
    scanned_bytes = _create_scanned_pdf_bytes(
        [
            "Question 1: What is 2 + 2?",
            "A. 3  B. 4  C. 5  D. 6",
        ]
    )
    up_scan = client.post(
        "/api/admin/examinations/upload",
        headers=headers,
        files={"file": ("scanned.pdf", scanned_bytes, "application/pdf")},
    )
    assert up_scan.status_code == 201
    with patch("app.routers.admin.extract_questions_with_ai", return_value=sample_payload):
        proc_scan = client.post(
            f"/api/admin/examinations/{up_scan.json()['id']}/process", headers=headers
        )
        assert proc_scan.status_code == 200, proc_scan.text

    # 3. Image PNG (OCR)
    img_bytes = _create_image_bytes(
        [
            "Question 1: The sky is blue. (True / False)",
        ]
    )
    up_img = client.post(
        "/api/admin/examinations/upload",
        headers=headers,
        files={"file": ("paper.png", img_bytes, "image/png")},
    )
    assert up_img.status_code == 201
    with patch("app.routers.admin.extract_questions_with_ai", return_value=sample_payload):
        proc_img = client.post(
            f"/api/admin/examinations/{up_img.json()['id']}/process", headers=headers
        )
        assert proc_img.status_code == 200, proc_img.text


def test_full_exam_workflow_all_question_types_and_submission_retrieval(test_env):
    client, _ = test_env
    admin_token = _login(client, "/api/auth/admin/login", "admin@exam.edu", "admin123")
    student_token = _login(client, "/api/auth/student/login", "student1@exam.edu", "student123")
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    student_headers = {"Authorization": f"Bearer {student_token}"}

    pdf_bytes = _create_digital_pdf_bytes(["Comprehensive Science & Civics Paper"])
    up_res = client.post(
        "/api/admin/examinations/upload",
        headers=admin_headers,
        files={"file": ("multi_format.pdf", pdf_bytes, "application/pdf")},
        data={"title": "Multi-Format Exam"},
    )
    assert up_res.status_code == 201
    exam_id = up_res.json()["id"]

    multi_payload = ExtractedExamPayload(
        title="Multi-Format Exam",
        instructions="Attempt all questions.",
        questions=[
            ExtractedQuestionSchema(
                question_number=1,
                question_type="mcq",
                question="What is the capital of India?",
                options=["Mumbai", "Delhi", "Chennai", "Bengaluru"],
                correct_answer="Delhi",
                answer_confidence="high",
                marks=1,
            ),
            ExtractedQuestionSchema(
                question_number=2,
                question_type="fill_in_the_blanks",
                question="The chemical symbol for water is ____.",
                correct_answer=None,
                answer_confidence="missing",
                marks=1,
            ),
            ExtractedQuestionSchema(
                question_number=3,
                question_type="match_the_following",
                question="Match the country to its capital.",
                options={"left": ["France", "Japan"], "right": ["Tokyo", "Paris"]},
                correct_answer={"France": "Paris", "Japan": "Tokyo"},
                answer_confidence="high",
                marks=2,
            ),
            ExtractedQuestionSchema(
                question_number=4,
                question_type="true_false",
                question="The Earth revolves around the Sun.",
                options=["True", "False"],
                correct_answer="True",
                answer_confidence="high",
                marks=1,
            ),
            ExtractedQuestionSchema(
                question_number=5,
                question_type="short_answer",
                question="Define photosynthesis in one sentence.",
                correct_answer=None,
                answer_confidence="missing",
                marks=2,
            ),
            ExtractedQuestionSchema(
                question_number=6,
                question_type="long_answer",
                question="Explain the water cycle.",
                correct_answer=None,
                answer_confidence="missing",
                marks=5,
            ),
            ExtractedQuestionSchema(
                question_number=7,
                question_type="short_answer",
                question="Garbage header line extracted by mistake",
                correct_answer=None,
                answer_confidence="missing",
                marks=1,
            ),
        ],
    )

    with patch("app.routers.admin.extract_questions_with_ai", return_value=multi_payload):
        proc = client.post(f"/api/admin/examinations/{exam_id}/process", headers=admin_headers)
        assert proc.status_code == 200
        questions = proc.json()["questions"]
        assert len(questions) == 7

    # Admin manually enters answer for Q2 and deletes Q7
    q2_id = questions[1]["id"]
    q7_id = questions[6]["id"]
    upd = client.patch(
        f"/api/admin/questions/{q2_id}",
        headers=admin_headers,
        json={"correct_answer": "H2O"},
    )
    assert upd.status_code == 200
    assert upd.json()["answer_confidence"] == "manual"

    del_res = client.delete(f"/api/admin/questions/{q7_id}", headers=admin_headers)
    assert del_res.status_code == 204

    # Cannot publish before approving
    pub_early = client.post(f"/api/admin/examinations/{exam_id}/publish", headers=admin_headers)
    assert pub_early.status_code == 400

    # Unpublished exam is NOT visible to student
    student_list_before = client.get("/api/student/examinations", headers=student_headers)
    assert student_list_before.status_code == 200
    assert len(student_list_before.json()) == 0
    assert client.post(f"/api/student/examinations/{exam_id}/start", headers=student_headers).status_code == 404

    # Approve and publish
    assert client.post(f"/api/admin/examinations/{exam_id}/approve", headers=admin_headers).status_code == 200
    pub_ok = client.post(f"/api/admin/examinations/{exam_id}/publish", headers=admin_headers)
    assert pub_ok.status_code == 200
    assert pub_ok.json()["status"] == "published"
    assert pub_ok.json()["total_questions"] == 6
    assert pub_ok.json()["total_marks"] == 12.0

    # Student sees published exam
    student_list = client.get("/api/student/examinations", headers=student_headers)
    assert len(student_list.json()) == 1

    # Student starts exam and receives questions WITHOUT correct_answer
    start_res = client.post(f"/api/student/examinations/{exam_id}/start", headers=student_headers)
    assert start_res.status_code == 200
    start_data = start_res.json()
    assert len(start_data["questions"]) == 6
    for q in start_data["questions"]:
        assert "correct_answer" not in q
        assert "answer_confidence" not in q

    # Student saves answers across questions
    q_ids = [q["id"] for q in start_data["questions"]]
    assert (
        client.put(
            f"/api/student/examinations/{exam_id}/answers",
            headers=student_headers,
            json={"question_id": q_ids[0], "selected_answer": "Delhi"},
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/student/examinations/{exam_id}/answers",
            headers=student_headers,
            json={"question_id": q_ids[2], "selected_answer": {"France": "Paris", "Japan": "Tokyo"}},
        ).status_code
        == 200
    )

    # Submit exam
    submit_res = client.post(
        f"/api/student/examinations/{exam_id}/submit",
        headers=student_headers,
        json={
            "answers": [
                {"question_id": q_ids[1], "selected_answer": "H2O"},
                {"question_id": q_ids[3], "selected_answer": "True"},
            ]
        },
    )
    assert submit_res.status_code == 200
    assert submit_res.json()["status"] == "submitted"
    assert submit_res.json()["submitted_at"] is not None

    # Duplicate submission & modifying answers after submit are blocked
    assert (
        client.post(f"/api/student/examinations/{exam_id}/submit", headers=student_headers).status_code
        == 409
    )
    assert (
        client.put(
            f"/api/student/examinations/{exam_id}/answers",
            headers=student_headers,
            json={"question_id": q_ids[0], "selected_answer": "Mumbai"},
        ).status_code
        == 409
    )

    # Admin retrieves submissions
    subs_list = client.get("/api/admin/submissions", headers=admin_headers)
    assert subs_list.status_code == 200
    assert len(subs_list.json()) == 1
    sub_summary = subs_list.json()[0]
    assert sub_summary["student_code"] == "STU-001"
    assert sub_summary["examination_title"] == "Multi-Format Exam"

    sub_detail = client.get(f"/api/admin/submissions/{sub_summary['id']}", headers=admin_headers)
    assert sub_detail.status_code == 200
    reviewed_qs = sub_detail.json()["questions"]
    assert reviewed_qs[0]["selected_answer"] == "Delhi"
    assert reviewed_qs[0]["correct_answer"] == "Delhi"
    assert reviewed_qs[1]["selected_answer"] == "H2O"
    assert reviewed_qs[1]["correct_answer"] == "H2O"
    assert reviewed_qs[2]["selected_answer"] == {"France": "Paris", "Japan": "Tokyo"}


def test_smart_school_360_syllabus_homework_correction_and_ceo_analytics(test_env):
    client, _ = test_env

    teacher_token = _login(client, "/api/auth/teacher/login", "teacher@school.edu", "teacher123")
    c1_token = _login(client, "/api/auth/student/login", "STU-C1-001", "student123")
    jee_token = _login(client, "/api/auth/student/login", "STU-JEE-001", "student123")
    ceo_token = _login(client, "/api/auth/ceo/login", "ceo@school.edu", "ceo123")

    t_headers = {"Authorization": f"Bearer {teacher_token}"}
    c1_headers = {"Authorization": f"Bearer {c1_token}"}
    jee_headers = {"Authorization": f"Bearer {jee_token}"}
    ceo_headers = {"Authorization": f"Bearer {ceo_token}"}

    # 1. Teacher searches digitised NCERT Class 1 & JEE syllabus
    c1_hits = client.get("/api/syllabus/search?class_level=Class%201&chapter_number=8", headers=t_headers)
    assert c1_hits.status_code == 200
    assert len(c1_hits.json()) == 1
    assert len(c1_hits.json()[0]["questions"]) >= 2

    jee_hits = client.get("/api/syllabus/search?class_level=JEE&q=Projectile", headers=t_headers)
    assert jee_hits.status_code == 200
    assert len(jee_hits.json()) == 1

    # 2. Teacher creates Aurax folder & assigns new homework
    folder_res = client.post("/api/media/folders", headers=t_headers, json={"name": "Board Photos"})
    assert folder_res.status_code == 201
    hw_res = client.post(
        "/api/homework/teacher",
        headers=t_headers,
        json={
            "title": "Class 1 Extra Counting",
            "class_level": "Class 1",
            "subject": "Mathematics",
            "chapter_id": c1_hits.json()[0]["chapter_id"],
            "instructions": "Count 1 to 20",
            "selected_questions": c1_hits.json()[0]["questions"][:1],
            "status": "assigned",
        },
    )
    assert hw_res.status_code == 201
    hw_id = hw_res.json()["id"]

    # 3. Class 1 student sees notification & submits homework
    c1_notifs = client.get("/api/homework/notifications", headers=c1_headers)
    assert c1_notifs.status_code == 200
    assert len(c1_notifs.json()) >= 1

    sub_res = client.post(
        f"/api/homework/student/{hw_id}/submit",
        headers=c1_headers,
        json={"answer_text": "1, 2, 3, ... 19"},
    )
    assert sub_res.status_code == 200
    assert sub_res.json()["status"] == "submitted"
    sub_id = sub_res.json()["id"]

    # 4. Teacher requests correction -> student gets notification & resubmits -> teacher marks completed
    corr_res = client.post(
        f"/api/homework/teacher/submissions/{sub_id}/review",
        headers=t_headers,
        json={
            "action": "request_correction",
            "pending_highlights": "Missed 20 at the end!",
            "teacher_feedback": "Almost there, add 20.",
        },
    )
    assert corr_res.status_code == 200
    assert corr_res.json()["status"] == "correction_required"

    resub_res = client.post(
        f"/api/homework/student/{hw_id}/submit",
        headers=c1_headers,
        json={"answer_text": "1, 2, 3, ... 19, 20"},
    )
    assert resub_res.status_code == 200
    assert len(resub_res.json()["submission_history"]) == 1

    done_res = client.post(
        f"/api/homework/teacher/submissions/{sub_id}/review",
        headers=t_headers,
        json={"action": "mark_completed", "teacher_feedback": "Well done!"},
    )
    assert done_res.status_code == 200
    assert done_res.json()["status"] == "completed"

    # 5. JEE student submits JEE homework
    jee_hws = client.get("/api/homework/student", headers=jee_headers)
    assert jee_hws.status_code == 200
    assert len(jee_hws.json()) >= 1

    # 6. CEO analytics reflects digitised books, Class 1 & JEE breakdown, and completed submission
    ceo_res = client.get("/api/ceo/analytics", headers=ceo_headers)
    assert ceo_res.status_code == 200
    ceo_data = ceo_res.json()
    assert ceo_data["total_books"] == 11
    assert ceo_data["status_counts"]["completed"] >= 1
    assert any(c["class_level"] == "Class 1" for c in ceo_data["by_class"])
    assert any(c["class_level"] == "JEE" for c in ceo_data["by_class"])


def test_class_1_to_10_teacher_student_targeting_and_ceo_breakdown(test_env):
    client, _ = test_env

    t5_token = _login(client, "/api/auth/teacher/login", "teacher5@school.edu", "teacher123")
    s5_1_token = _login(client, "/api/auth/student/login", "STU-C5-01", "student123")
    s5_2_token = _login(client, "/api/auth/student/login", "STU-C5-02", "student123")
    ceo_token = _login(client, "/api/auth/ceo/login", "ceo@school.edu", "ceo123")

    t5_headers = {"Authorization": f"Bearer {t5_token}"}
    s5_1_headers = {"Authorization": f"Bearer {s5_1_token}"}
    s5_2_headers = {"Authorization": f"Bearer {s5_2_token}"}
    ceo_headers = {"Authorization": f"Bearer {ceo_token}"}

    # Class 5 teacher lists Class 5 students (2 seeded)
    stu_res = client.get("/api/homework/teacher/students?class_level=Class%205", headers=t5_headers)
    assert stu_res.status_code == 200
    c5_students = stu_res.json()
    assert len(c5_students) == 2
    stu1_id = next(s["id"] for s in c5_students if s["user_code"] == "STU-C5-01")

    # Assign homework specifically to STU-C5-01 only
    hw_res = client.post(
        "/api/homework/teacher",
        headers=t5_headers,
        json={
            "title": "Class 5 Fractions Targeted Task",
            "class_level": "Class 5",
            "subject": "Mathematics",
            "target_student_ids": [stu1_id],
            "status": "assigned",
        },
    )
    assert hw_res.status_code == 201

    assert len(client.get("/api/homework/student", headers=s5_1_headers).json()) == 1
    assert len(client.get("/api/homework/student", headers=s5_2_headers).json()) == 0

    # CEO sees all Class 1..Class 10 in by_class
    ceo_data = client.get("/api/ceo/analytics", headers=ceo_headers).json()
    class_names = {c["class_level"] for c in ceo_data["by_class"]}
    for n in range(1, 11):
        assert f"Class {n}" in class_names


def test_teacher_full_textbook_upload_and_exam_creation(test_env):
    client, _ = test_env

    t3_token = _login(client, "/api/auth/teacher/login", "teacher3@school.edu", "teacher123")
    s3_token = _login(client, "/api/auth/student/login", "STU-C3-01", "student123")
    t3_headers = {"Authorization": f"Bearer {t3_token}"}
    s3_headers = {"Authorization": f"Bearer {s3_token}"}

    pdf_bytes = _create_digital_pdf_bytes(
        [
            "Chapter 1: Numbers",
            "Q1. Write 100 in words.",
            "Chapter 2: Shapes",
            "Q1. How many sides does a triangle have? A. 2 B. 3 C. 4 D. 5",
        ]
    )
    multi_ch = ExtractedTextbookPayload(
        title="Class 3 Math Full Book",
        chapters=[
            ExtractedTextbookChapterSchema(
                chapter_number=1,
                chapter_title="Numbers",
                content_summary="Reading and writing numbers",
                questions=[
                    ExtractedQuestionSchema(
                        question_number=1,
                        question_type="short_answer",
                        question="Write 100 in words.",
                        marks=2,
                    )
                ],
            ),
            ExtractedTextbookChapterSchema(
                chapter_number=2,
                chapter_title="Shapes",
                content_summary="Basic 2D shapes",
                questions=[
                    ExtractedQuestionSchema(
                        question_number=1,
                        question_type="mcq",
                        question="How many sides does a triangle have?",
                        options=["2", "3", "4", "5"],
                        correct_answer="3",
                        answer_confidence="high",
                        marks=1,
                    )
                ],
            ),
        ],
    )

    with (
        patch("app.routers.syllabus.get_storage_backend", return_value=LocalStorageBackend(str(client.app.dependency_overrides and "backend/uploads" or "uploads"))),
        patch("app.routers.syllabus.extract_textbook_chapters_with_ai", return_value=multi_ch),
    ):
        up = client.post(
            "/api/syllabus/upload",
            headers=t3_headers,
            files={"file": ("class3_math.pdf", pdf_bytes, "application/pdf")},
            data={"title": "Class 3 Math Full Book", "class_level": "Class 3", "subject": "Mathematics"},
        )
    assert up.status_code == 201, up.text
    book_data = up.json()
    assert len(book_data["chapters"]) == 2
    book_id = book_data["id"]

    # Teacher selects that textbook and creates an online exam from Chapter 2
    hits = client.get(f"/api/syllabus/search?book_id={book_id}&chapter_number=2", headers=t3_headers).json()
    assert len(hits) == 1
    ch2_q = hits[0]["questions"][0]

    exam_res = client.post(
        "/api/homework/teacher/create-exam",
        headers=t3_headers,
        json={
            "title": "Class 3 Shapes Quiz",
            "instructions": "Answer carefully",
            "questions": [
                {
                    "question_number": 1,
                    "question_type": ch2_q["question_type"],
                    "question_text": ch2_q["question_text"],
                    "options": ch2_q["options"],
                    "marks": ch2_q["marks"],
                }
            ],
            "publish": True,
        },
    )
    assert exam_res.status_code == 201, exam_res.text
    assert exam_res.json()["status"] == "published"

    # Student sees the published exam in their Examinations list
    stu_exams = client.get("/api/student/examinations", headers=s3_headers).json()
    assert any(e["title"] == "Class 3 Shapes Quiz" for e in stu_exams)


def test_student_ai_tutor_grounded_in_textbook_and_homework(test_env):
    client, _ = test_env

    c1_token = _login(client, "/api/auth/student/login", "STU-C1-01", "student123")
    t1_token = _login(client, "/api/auth/teacher/login", "teacher1@school.edu", "teacher123")
    c1_headers = {"Authorization": f"Bearer {c1_token}"}
    t1_headers = {"Authorization": f"Bearer {t1_token}"}

    with patch(
        "app.routers.homework.ask_ai_tutor",
        return_value=("Dekho, 1 se 9 tak count karo!", "gemini-3.5-flash-lite"),
    ) as mock_tutor:
        res = client.post(
            "/api/homework/student/ai-tutor",
            headers=c1_headers,
            data={"message": "Can you explain Chapter 8 numbers?", "mode": "hint", "language": "Hinglish"},
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert "count" in data["reply"].lower()
        assert data["model_used"] == "gemini-3.5-flash-lite"
        assert "Joyful Mathematics" in mock_tutor.call_args.kwargs["textbook_context"]
        msg_id = data["message_id"]

    # Persisted history + escalate to teacher + teacher resolution
    hist = client.get("/api/homework/student/ai-tutor/history", headers=c1_headers).json()
    assert len(hist) == 2

    esc = client.post(
        f"/api/homework/student/ai-tutor/{msg_id}/feedback",
        headers=c1_headers,
        json={"action": "escalate_to_teacher", "reason": "Need teacher example"},
    )
    assert esc.status_code == 200
    assert esc.json()["escalated_to_teacher"] == 1

    doubts = client.get("/api/homework/teacher/ai-doubts", headers=t1_headers).json()
    assert len(doubts) == 1
    resolved = client.post(
        f"/api/homework/teacher/ai-doubts/{msg_id}/resolve",
        headers=t1_headers,
        json={"teacher_resolution": "Count apples 1 to 9 with fingers!"},
    )
    assert resolved.status_code == 200
    assert "Count apples" in resolved.json()["teacher_resolution"]

    # Study Plan generation & status update
    mock_plan = [
        {"title": "Revise Ch 1", "subject": "Mathematics", "task_type": "study", "duration_minutes": 20, "scheduled_date": "Today", "reason": "Pending homework"},
        {"title": "Short Break", "subject": "Break", "task_type": "break", "duration_minutes": 5, "scheduled_date": "Today", "reason": "Rest"},
    ]
    with patch("app.routers.homework.generate_study_plan_with_ai", return_value=mock_plan):
        plan_res = client.post(
            "/api/homework/student/study-plan/generate",
            headers=c1_headers,
            json={"available_minutes": 45, "goal": "Finish math"},
        )
    assert plan_res.status_code == 200
    assert len(plan_res.json()) == 2
    item_id = plan_res.json()[0]["id"]
    upd = client.patch(
        f"/api/homework/student/study-plan/{item_id}",
        headers=c1_headers,
        json={"status": "completed"},
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "completed"


def test_teacher_batch_auto_grade_homework_with_answer_key(test_env):
    client, _ = test_env

    t1_token = _login(client, "/api/auth/teacher/login", "teacher1@school.edu", "teacher123")
    s1_token = _login(client, "/api/auth/student/login", "STU-C1-01", "student123")
    s2_token = _login(client, "/api/auth/student/login", "STU-C1-02", "student123")
    t1_headers = {"Authorization": f"Bearer {t1_token}"}
    s1_headers = {"Authorization": f"Bearer {s1_token}"}
    s2_headers = {"Authorization": f"Bearer {s2_token}"}

    # Assign homework to Class 1
    hw_res = client.post(
        "/api/homework/teacher",
        headers=t1_headers,
        json={
            "title": "Counting 1 to 5",
            "class_level": "Class 1",
            "subject": "Mathematics",
            "instructions": "Write 1 to 5",
            "status": "assigned",
        },
    )
    assert hw_res.status_code == 201
    hw_id = hw_res.json()["id"]

    # Both students submit
    assert client.post(f"/api/homework/student/{hw_id}/submit", headers=s1_headers, json={"answer_text": "1, 2, 3, 4, 5"}).status_code == 200
    assert client.post(f"/api/homework/student/{hw_id}/submit", headers=s2_headers, json={"answer_text": "1, 2"}).status_code == 200

    def fake_grade(homework_title, questions_text, answer_key_text, student_submission_text):
        if "5" in student_submission_text:
            return {"score": 10.0, "max_score": 10.0, "verdict": "correct", "feedback": "All correct!", "pending_highlights": None}
        return {"score": 4.0, "max_score": 10.0, "verdict": "needs_correction", "feedback": "Missing 3, 4, 5", "pending_highlights": "Add 3, 4, 5"}

    with patch("app.routers.homework.evaluate_student_homework_with_ai", side_effect=fake_grade):
        grade_res = client.post(
            f"/api/homework/teacher/{hw_id}/auto-grade",
            headers=t1_headers,
            data={"answer_key_text": "1, 2, 3, 4, 5"},
        )
    assert grade_res.status_code == 200, grade_res.text
    results = {r["student_code"]: r for r in grade_res.json()}
    # Human-in-the-loop: AI suggests grades without finalizing until teacher approves
    assert results["STU-C1-01"]["status"] == "submitted"
    assert results["STU-C1-01"]["ai_approved"] == 0
    assert results["STU-C1-01"]["ai_score"] == 10.0

    # Teacher approves all AI suggestions
    app_res = client.post(f"/api/homework/teacher/{hw_id}/approve-ai-grades", headers=t1_headers, json={})
    assert app_res.status_code == 200
    approved = {r["student_code"]: r for r in app_res.json()}
    assert approved["STU-C1-01"]["status"] == "completed"
    assert approved["STU-C1-01"]["ai_approved"] == 1
    assert approved["STU-C1-02"]["status"] == "correction_required"
    assert approved["STU-C1-02"]["ai_score"] == 4.0
