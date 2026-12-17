from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.database import Base, SessionLocal, engine
from app.models import (
    Homework,
    HomeworkSubmission,
    MediaFolder,
    Notification,
    SyllabusBook,
    SyllabusChapter,
    SyllabusQuestion,
    User,
)


def seed_default_users(db: Session) -> None:
    """Create sample admin, teacher, ceo, and student accounts if they do not exist."""
    defaults = [
        {
            "user_code": "ADM-001",
            "name": "System Administrator",
            "email": "admin@exam.edu",
            "password": "admin123",
            "role": "admin",
            "class_level": None,
        },
        {
            "user_code": "TCH-001",
            "name": "Meera Krishnan",
            "email": "teacher@school.edu",
            "password": "teacher123",
            "role": "teacher",
            "class_level": None,
        },
        {
            "user_code": "CEO-001",
            "name": "Rajesh Malhotra (CEO)",
            "email": "ceo@school.edu",
            "password": "ceo123",
            "role": "ceo",
            "class_level": None,
        },
        {
            "user_code": "STU-001",
            "name": "Aarav Sharma",
            "email": "student1@exam.edu",
            "password": "student123",
            "role": "student",
            "class_level": "Class 1",
        },
        {
            "user_code": "STU-002",
            "name": "Priya Nair",
            "email": "student2@exam.edu",
            "password": "student123",
            "role": "student",
            "class_level": "JEE",
        },
        {
            "user_code": "STU-C1-001",
            "name": "Ananya Verma (Class 1)",
            "email": "class1@school.edu",
            "password": "student123",
            "role": "student",
            "class_level": "Class 1",
        },
        {
            "user_code": "STU-JEE-001",
            "name": "Rohan Kulkarni (JEE)",
            "email": "jee@school.edu",
            "password": "student123",
            "role": "student",
            "class_level": "JEE",
        },
    ]

    # Add dedicated Class 1..Class 10 Teachers and 2 Students per class
    student_first_names = [
        ("Aarav", "Diya"),
        ("Kabir", "Saanvi"),
        ("Vivaan", "Anika"),
        ("Aditya", "Myra"),
        ("Vihaan", "Ira"),
        ("Arjun", "Kavya"),
        ("Reyansh", "Riya"),
        ("Sai", "Nisha"),
        ("Ishaan", "Tara"),
        ("Rohan", "Neha"),
    ]
    teacher_names = [
        "Mrs. Sunita Rao",
        "Mr. Vikram Joshi",
        "Mrs. Kavita Nair",
        "Mr. Deepak Verma",
        "Mrs. Anjali Mehta",
        "Mr. Suresh Iyer",
        "Mrs. Pooja Kulkarni",
        "Mr. Rajesh Gupta",
        "Mrs. Sneha Patil",
        "Mr. Amitabh Tiwari",
    ]
    for cls_num in range(1, 11):
        cls_label = f"Class {cls_num}"
        defaults.append(
            {
                "user_code": f"TCH-C{cls_num}",
                "name": f"{teacher_names[cls_num - 1]} ({cls_label})",
                "email": f"teacher{cls_num}@school.edu",
                "password": "teacher123",
                "role": "teacher",
                "class_level": cls_label,
            }
        )
        fn1, fn2 = student_first_names[cls_num - 1]
        defaults.append(
            {
                "user_code": f"STU-C{cls_num}-01",
                "name": f"{fn1} ({cls_label})",
                "email": f"c{cls_num}s1@school.edu",
                "password": "student123",
                "role": "student",
                "class_level": cls_label,
            }
        )
        defaults.append(
            {
                "user_code": f"STU-C{cls_num}-02",
                "name": f"{fn2} ({cls_label})",
                "email": f"c{cls_num}s2@school.edu",
                "password": "student123",
                "role": "student",
                "class_level": cls_label,
            }
        )

    for entry in defaults:
        existing = db.query(User).filter(User.email == entry["email"]).first()
        if not existing:
            user = User(
                user_code=entry["user_code"],
                name=entry["name"],
                email=entry["email"],
                password_hash=hash_password(entry["password"]),
                role=entry["role"],
                class_level=entry["class_level"],
            )
            db.add(user)
        elif not existing.class_level and entry["class_level"]:
            existing.class_level = entry["class_level"]
    db.commit()


def seed_demo_syllabus_and_homework(db: Session) -> None:
    """Seed NCERT Class 1..10 and JEE digitised syllabus + sample homeworks."""
    admin = db.query(User).filter(User.role == "admin").first()
    teacher = db.query(User).filter(User.role == "teacher").first()
    if not admin or not teacher:
        return

    # Ensure Class 2..10 NCERT sample books exist even if Class 1 & JEE were seeded earlier
    class_subjects = {
        2: ("Mathematics", "Shapes and Patterns", "Identify basic 2D and 3D shapes around you."),
        3: ("Mathematics", "Fun with Give and Take", "Addition and subtraction of 3-digit numbers."),
        4: ("Science", "Going to School", "Different landforms, bridges, and modes of transport."),
        5: ("Mathematics", "Parts and Wholes", "Understanding fractions using grids and shapes."),
        6: ("Science", "Components of Food", "Nutrients, balanced diet, and deficiency diseases."),
        7: ("Mathematics", "Integers", "Properties of addition, subtraction, and multiplication of integers."),
        8: ("Mathematics", "Linear Equations in One Variable", "Solving equations with variables on both sides."),
        9: ("Science", "Motion", "Distance, displacement, velocity, acceleration, and equations of motion."),
        10: ("Mathematics", "Quadratic Equations", "Solving quadratic equations by factorization and formula."),
    }
    for cls_num, (subj, ch_title, ch_summary) in class_subjects.items():
        cls_label = f"Class {cls_num}"
        if not db.query(SyllabusBook).filter(SyllabusBook.class_level == cls_label).first():
            bk = SyllabusBook(
                title=f"NCERT {cls_label} {subj}",
                class_level=cls_label,
                subject=subj,
                source_type="ncert",
                original_filename=f"ncert_class{cls_num}_{subj.lower()}.pdf",
                created_by=admin.id,
            )
            db.add(bk)
            db.flush()
            ch = SyllabusChapter(
                book_id=bk.id,
                chapter_number=1,
                chapter_title=ch_title,
                content_summary=ch_summary,
            )
            db.add(ch)
            db.flush()
            db.add_all(
                [
                    SyllabusQuestion(
                        chapter_id=ch.id,
                        question_number=1,
                        question_type="short_answer",
                        question_text=f"[{cls_label} {subj}] Explain the key concept of '{ch_title}' with an example.",
                        marks=2,
                        page_reference="Page 12",
                    ),
                    SyllabusQuestion(
                        chapter_id=ch.id,
                        question_number=2,
                        question_type="short_answer",
                        question_text=f"[{cls_label} {subj}] Solve Exercise 1.1 Question 1 & 2 in your notebook and upload a photo.",
                        marks=3,
                        page_reference="Page 15",
                    ),
                ]
            )
    db.commit()

    if db.query(SyllabusBook).filter(SyllabusBook.class_level == "Class 1").count() > 0:
        return

    # 1. NCERT Class 1 Book
    c1_book = SyllabusBook(
        title="NCERT Class 1 Mathematics (Joyful Mathematics)",
        class_level="Class 1",
        subject="Mathematics",
        source_type="ncert",
        original_filename="ncert_class1_joyful_math.pdf",
        created_by=admin.id,
    )
    db.add(c1_book)
    db.flush()

    c1_ch1 = SyllabusChapter(
        book_id=c1_book.id,
        chapter_number=1,
        chapter_title="Finding the Furry Cat! (Pre-number Concepts)",
        content_summary="Inside and outside, above and below, near and far, big and small objects.",
    )
    c1_ch8 = SyllabusChapter(
        book_id=c1_book.id,
        chapter_number=8,
        chapter_title="Fun with Numbers (Counting 1 to 50)",
        content_summary="Counting objects in groups of tens and ones, comparing smaller and bigger numbers.",
    )
    db.add_all([c1_ch1, c1_ch8])
    db.flush()

    c1_questions = [
        SyllabusQuestion(
            chapter_id=c1_ch1.id,
            question_number=1,
            question_type="mcq",
            question_text="Look around your room: Which object is BIGGER?",
            options=["An Elephant toy", "A small eraser", "A pencil tip", "A button"],
            marks=1,
            page_reference="Page 4",
        ),
        SyllabusQuestion(
            chapter_id=c1_ch8.id,
            question_number=1,
            question_type="fill_in_the_blanks",
            question_text="Count the apples in your notebook and write the number after 19: ____",
            marks=2,
            page_reference="Page 62",
        ),
        SyllabusQuestion(
            chapter_id=c1_ch8.id,
            question_number=2,
            question_type="mcq",
            question_text="How many fingers do you have on BOTH hands together?",
            options=["5", "8", "10", "12"],
            marks=1,
            page_reference="Page 64",
        ),
        SyllabusQuestion(
            chapter_id=c1_ch8.id,
            question_number=3,
            question_type="short_answer",
            question_text="Draw 12 stars in your notebook, color them yellow, and upload a photo!",
            marks=3,
            page_reference="Page 65",
        ),
    ]
    db.add_all(c1_questions)
    db.flush()

    # 2. JEE Preparation Book
    jee_book = SyllabusBook(
        title="JEE Physics & Calculus Comprehensive Guide",
        class_level="JEE",
        subject="Physics",
        source_type="ncert",
        original_filename="jee_physics_mechanics.pdf",
        created_by=admin.id,
    )
    db.add(jee_book)
    db.flush()

    jee_ch3 = SyllabusChapter(
        book_id=jee_book.id,
        chapter_number=3,
        chapter_title="Kinematics & Projectile Motion",
        content_summary="Equations of motion in 2D, range, maximum height, time of flight, and relative velocity.",
    )
    jee_ch8 = SyllabusChapter(
        book_id=jee_book.id,
        chapter_number=8,
        chapter_title="Rotational Dynamics & Moment of Inertia",
        content_summary="Torque, angular momentum conservation, parallel and perpendicular axis theorems.",
    )
    db.add_all([jee_ch3, jee_ch8])
    db.flush()

    jee_questions = [
        SyllabusQuestion(
            chapter_id=jee_ch3.id,
            question_number=1,
            question_type="mcq",
            question_text="A projectile is launched at 45° with speed 20 m/s (g = 10 m/s²). What is its horizontal range?",
            options=["20 m", "40 m", "60 m", "80 m"],
            marks=4,
            page_reference="Page 112",
        ),
        SyllabusQuestion(
            chapter_id=jee_ch3.id,
            question_number=2,
            question_type="long_answer",
            question_text="Derive the trajectory equation y = x tan(θ) - (gx²)/(2u²cos²θ) and upload your step-by-step working.",
            marks=5,
            page_reference="Page 115",
        ),
        SyllabusQuestion(
            chapter_id=jee_ch8.id,
            question_number=1,
            question_type="short_answer",
            question_text="Find the moment of inertia of a uniform solid sphere of mass M and radius R about its tangent.",
            marks=4,
            page_reference="Page 204",
        ),
    ]
    db.add_all(jee_questions)
    db.flush()

    # 3. Aurax Media Library Folders
    f1 = MediaFolder(name="Class 1 Visuals", created_by=teacher.id)
    f2 = MediaFolder(name="JEE Diagrams & Graphs", created_by=teacher.id)
    db.add_all([f1, f2])
    db.flush()

    # 4. Pre-assigned sample homeworks for Class 1 & JEE
    now = datetime.now(timezone.utc)
    hw_c1 = Homework(
        title="Counting Fun: Chapter 8 (Numbers 1-50)",
        class_level="Class 1",
        subject="Mathematics",
        chapter_id=c1_ch8.id,
        teacher_id=teacher.id,
        instructions="Read Chapter 8 with your parent, answer the 2 quick questions, and upload a photo of your 12 stars!",
        selected_questions=[
            {
                "question_number": q.question_number,
                "question_type": q.question_type,
                "question_text": q.question_text,
                "options": q.options,
                "marks": q.marks,
                "page_reference": q.page_reference,
            }
            for q in c1_questions[1:]
        ],
        attachments=[],
        deadline=now + timedelta(days=2),
        status="assigned",
    )
    hw_jee = Homework(
        title="JEE Practice: Projectile Motion (Chapter 3)",
        class_level="JEE",
        subject="Physics",
        chapter_id=jee_ch3.id,
        teacher_id=teacher.id,
        instructions="Solve both problems showing full derivations and upload your solution sheet or type your steps.",
        selected_questions=[
            {
                "question_number": q.question_number,
                "question_type": q.question_type,
                "question_text": q.question_text,
                "options": q.options,
                "marks": q.marks,
                "page_reference": q.page_reference,
            }
            for q in jee_questions[:2]
        ],
        attachments=[],
        deadline=now + timedelta(days=3),
        status="assigned",
    )
    db.add_all([hw_c1, hw_jee])
    db.flush()

    # Create initial pending submissions and notifications for Class 1 & JEE students
    students = db.query(User).filter(User.role == "student").all()
    for stu in students:
        if stu.class_level == "Class 1":
            db.add(HomeworkSubmission(homework_id=hw_c1.id, student_id=stu.id, status="pending"))
            db.add(
                Notification(
                    user_id=stu.id,
                    title="New Math Homework!",
                    message=f"{teacher.name} assigned '{hw_c1.title}'.",
                    link_type="homework_assigned",
                    reference_id=hw_c1.id,
                )
            )
        elif stu.class_level == "JEE":
            db.add(HomeworkSubmission(homework_id=hw_jee.id, student_id=stu.id, status="pending"))
            db.add(
                Notification(
                    user_id=stu.id,
                    title="New JEE Physics Assignment",
                    message=f"{teacher.name} assigned '{hw_jee.title}'.",
                    link_type="homework_assigned",
                    reference_id=hw_jee.id,
                )
            )

    db.commit()


def seed_default_folders(db: Session) -> None:
    """Ensure default Aurax Media Library folders exist."""
    if db.query(MediaFolder).count() > 0:
        return
    teacher = db.query(User).filter(User.role == "teacher").first()
    if not teacher:
        return
    db.add_all(
        [
            MediaFolder(name="Class 1 Visuals", created_by=teacher.id),
            MediaFolder(name="JEE Diagrams & Graphs", created_by=teacher.id),
        ]
    )
    db.commit()


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_default_users(db)
        seed_default_folders(db)
    finally:
        db.close()


if __name__ == "__main__":
    init_db()
    print("Database tables created and default accounts seeded.")
