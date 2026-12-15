from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.database import get_db
from app.models import User
from app.schemas import LoginRequest, RegisterRequest, TokenResponse, UserOut

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _authenticate_user(db: Session, identifier: str, password: str, expected_role: str | None = None) -> User:
    ident = identifier.strip()
    user = (
        db.query(User)
        .filter(or_(User.email == ident.lower(), User.user_code == ident))
        .first()
    )
    if not user or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )
    if expected_role and user.role != expected_role:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This login is restricted to {expected_role} accounts",
        )
    return user


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = _authenticate_user(db, payload.identifier, payload.password)
    token = create_access_token(user_id=user.id, role=user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/admin/login", response_model=TokenResponse)
def admin_login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = _authenticate_user(db, payload.identifier, payload.password, expected_role="admin")
    token = create_access_token(user_id=user.id, role=user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/student/login", response_model=TokenResponse)
def student_login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = _authenticate_user(db, payload.identifier, payload.password, expected_role="student")
    token = create_access_token(user_id=user.id, role=user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/teacher/login", response_model=TokenResponse)
def teacher_login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = _authenticate_user(db, payload.identifier, payload.password, expected_role="teacher")
    token = create_access_token(user_id=user.id, role=user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/ceo/login", response_model=TokenResponse)
def ceo_login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = _authenticate_user(db, payload.identifier, payload.password, expected_role="ceo")
    token = create_access_token(user_id=user.id, role=user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email_lower = payload.email.strip().lower()
    if db.query(User).filter(User.email == email_lower).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email is already registered",
        )

    prefix_map = {"admin": "ADM", "teacher": "TCH", "ceo": "CEO", "student": "STU"}
    prefix = prefix_map.get(payload.role, "USR")
    if payload.user_code:
        code = payload.user_code.strip()
        if db.query(User).filter(User.user_code == code).first():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="User ID code is already in use",
            )
    else:
        count = db.query(User).filter(User.role == payload.role).count() + 1
        code = f"{prefix}-{count:03d}"
        while db.query(User).filter(User.user_code == code).first():
            count += 1
            code = f"{prefix}-{count:03d}"

    user = User(
        user_code=code,
        name=payload.name.strip(),
        email=email_lower,
        password_hash=hash_password(payload.password),
        role=payload.role,
        class_level=payload.class_level,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user_id=user.id, role=user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)
