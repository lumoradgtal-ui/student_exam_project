from collections import defaultdict
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload

from app.auth import require_ceo
from app.database import get_db
from app.models import (
    Homework,
    HomeworkSubmission,
    SyllabusBook,
    SyllabusChapter,
    User,
)
from app.schemas import CeoAnalyticsOut, ClassAnalyticsItem, TeacherAnalyticsItem

router = APIRouter(prefix="/api/ceo", tags=["CEO Analytics"])


@router.get("/analytics", response_model=CeoAnalyticsOut)
def get_ceo_analytics(
    db: Session = Depends(get_db),
    _: User = Depends(require_ceo),
):
    total_books = db.query(SyllabusBook).count()
    total_chapters = db.query(SyllabusChapter).count()
    total_students = db.query(User).filter(User.role == "student").count()
    teachers = db.query(User).filter(User.role == "teacher").all()

    homeworks = (
        db.query(Homework)
        .options(joinedload(Homework.teacher))
        .filter(Homework.status == "assigned")
        .order_by(Homework.created_at.desc())
        .all()
    )
    submissions = (
        db.query(HomeworkSubmission)
        .options(joinedload(HomeworkSubmission.student), joinedload(HomeworkSubmission.homework))
        .order_by(HomeworkSubmission.updated_at.desc())
        .all()
    )

    status_counts = {
        "pending": 0,
        "submitted": 0,
        "correction_required": 0,
        "completed": 0,
    }
    class_hw_counts: dict[str, int] = defaultdict(int)
    for hw in homeworks:
        class_hw_counts[hw.class_level] += 1

    class_sub_stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {"total": 0, "pending": 0, "submitted": 0, "correction_required": 0, "completed": 0}
    )
    teacher_stats: dict[int, dict[str, int]] = defaultdict(
        lambda: {"assigned": 0, "reviewed": 0, "completed": 0}
    )
    for hw in homeworks:
        teacher_stats[hw.teacher_id]["assigned"] += 1

    for sub in submissions:
        st = sub.status if sub.status in status_counts else "pending"
        status_counts[st] += 1
        cls = sub.homework.class_level if sub.homework else "Unassigned"
        class_sub_stats[cls]["total"] += 1
        class_sub_stats[cls][st] += 1
        if sub.homework:
            tid = sub.homework.teacher_id
            if st in {"correction_required", "completed"}:
                teacher_stats[tid]["reviewed"] += 1
            if st == "completed":
                teacher_stats[tid]["completed"] += 1

    total_subs = len(submissions)
    completion_rate = round((status_counts["completed"] / total_subs) * 100, 1) if total_subs else 0.0

    all_classes_set = set(class_hw_counts.keys()) | set(class_sub_stats.keys())
    # Include all seeded student classes (Class 1..Class 10, JEE) so CEO sees every class
    for s in db.query(User.class_level).filter(User.role == "student", User.class_level.isnot(None)).distinct().all():
        if s[0]:
            all_classes_set.add(s[0])

    def _class_sort_key(name: str):
        if name.startswith("Class "):
            try:
                return (0, int(name.replace("Class ", "").strip()))
            except ValueError:
                return (1, 0)
        return (2, 0)

    all_classes = sorted(all_classes_set, key=lambda c: (_class_sort_key(c), c))
    by_class = []
    for cls in all_classes:
        cs = class_sub_stats[cls]
        rate = round((cs["completed"] / cs["total"]) * 100, 1) if cs["total"] else 0.0
        by_class.append(
            ClassAnalyticsItem(
                class_level=cls,
                homeworks_assigned=class_hw_counts[cls],
                total_submissions=cs["total"],
                pending=cs["pending"],
                submitted=cs["submitted"],
                correction_required=cs["correction_required"],
                completed=cs["completed"],
                completion_rate=rate,
            )
        )

    by_teacher = [
        TeacherAnalyticsItem(
            teacher_id=t.id,
            teacher_name=t.name,
            teacher_code=t.user_code,
            homeworks_assigned=teacher_stats[t.id]["assigned"],
            submissions_reviewed=teacher_stats[t.id]["reviewed"],
            completed_count=teacher_stats[t.id]["completed"],
        )
        for t in teachers
    ]

    recent_activity = []
    for sub in submissions[:12]:
        recent_activity.append(
            {
                "type": "submission",
                "status": sub.status,
                "student_name": sub.student.name if sub.student else "Student",
                "student_code": sub.student.user_code if sub.student else "",
                "class_level": sub.homework.class_level if sub.homework else "",
                "homework_title": sub.homework.title if sub.homework else "",
                "updated_at": sub.updated_at.isoformat(),
            }
        )

    return CeoAnalyticsOut(
        total_books=total_books,
        total_chapters=total_chapters,
        total_homeworks_assigned=len(homeworks),
        total_students=total_students,
        total_teachers=len(teachers),
        status_counts=status_counts,
        completion_rate=completion_rate,
        by_class=by_class,
        by_teacher=by_teacher,
        recent_activity=recent_activity,
    )
