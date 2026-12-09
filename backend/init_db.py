from sqlalchemy.orm import Session

from app.auth import hash_password
from app.database import Base, SessionLocal, engine
from app.models import User


def seed_default_users(db: Session) -> None:
    """Create sample admin and student accounts if they do not exist."""
    defaults = [
        {
            "user_code": "ADM-001",
            "name": "System Administrator",
            "email": "admin@exam.edu",
            "password": "admin123",
            "role": "admin",
        },
        {
            "user_code": "STU-001",
            "name": "Aarav Sharma",
            "email": "student1@exam.edu",
            "password": "student123",
            "role": "student",
        },
        {
            "user_code": "STU-002",
            "name": "Priya Nair",
            "email": "student2@exam.edu",
            "password": "student123",
            "role": "student",
        },
    ]

    for entry in defaults:
        existing = db.query(User).filter(User.email == entry["email"]).first()
        if not existing:
            user = User(
                user_code=entry["user_code"],
                name=entry["name"],
                email=entry["email"],
                password_hash=hash_password(entry["password"]),
                role=entry["role"],
            )
            db.add(user)
    db.commit()


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_default_users(db)
    finally:
        db.close()


if __name__ == "__main__":
    init_db()
    print("Database tables created and default accounts seeded.")
