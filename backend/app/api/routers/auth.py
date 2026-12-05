"""Authentication, registration, profiles and password reset."""
from __future__ import annotations

import mimetypes
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import CurrentUser, DbSession, get_current_user, record_audit
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    new_reset_token,
    verify_password,
)
from app.models import (
    Course,
    Department,
    Notification,
    PasswordResetToken,
    StudentProfile,
    Subject,
    SubjectEnrollment,
    TeacherProfile,
    User,
)
from app.schemas import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    ProfileUpdate,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserOut,
)
from app.services.serializers import subject_payloads

router = APIRouter(prefix="/auth", tags=["auth"])

AVATAR_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}


def _tokens(user: User) -> dict:
    return {
        "access_token": create_access_token(user.id),
        "refresh_token": create_refresh_token(user.id),
        "token_type": "bearer",
        "user": user,
    }


def _slug_code(name: str, fallback: str) -> str:
    candidate = re.sub(r"[^A-Za-z0-9]+", "", name).upper()[:8] or fallback
    return candidate


def _resolve_department(db: Session, name: str | None) -> Department | None:
    if not name or not name.strip():
        return None
    clean = name.strip()
    department = db.scalar(select(Department).where(func.lower(Department.name) == clean.lower()))
    if department:
        return department
    code = _slug_code(clean, "DEPT")
    candidate, suffix = code, 1
    while db.scalar(select(Department.id).where(Department.code == candidate)):
        suffix += 1
        candidate = f"{code}{suffix}"
    department = Department(name=clean, code=candidate)
    db.add(department)
    db.flush()
    return department


def _resolve_course(db: Session, name: str | None, department: Department | None) -> Course | None:
    if not name or not name.strip():
        return None
    clean = name.strip()
    course = db.scalar(select(Course).where(func.lower(Course.name) == clean.lower()))
    if course:
        return course
    code = _slug_code(clean, "COURSE")
    candidate, suffix = code, 1
    while db.scalar(select(Course.id).where(Course.code == candidate)):
        suffix += 1
        candidate = f"{code}{suffix}"
    course = Course(name=clean, code=candidate, department_id=department.id if department else None)
    db.add(course)
    db.flush()
    return course


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: DbSession, request: Request):
    if payload.role == "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Administrators cannot self-register")
    email = payload.email.lower().strip()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")

    department = _resolve_department(db, payload.department)
    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=payload.role,
        is_verified=False,
    )
    db.add(user)
    db.flush()

    if payload.role == "student":
        enrollment = payload.enrollment_number.strip() if payload.enrollment_number else None
        if enrollment and db.scalar(select(StudentProfile.id).where(StudentProfile.enrollment_number == enrollment)):
            raise HTTPException(status.HTTP_409_CONFLICT, "This enrollment number is already registered")
        course = _resolve_course(db, payload.course, department)
        profile = StudentProfile(
            user_id=user.id,
            university_name=payload.university_name,
            department_id=department.id if department else None,
            course_id=course.id if course else None,
            semester=payload.semester or 1,
            enrollment_number=enrollment,
        )
        db.add(profile)
        # Auto-enroll into matching subjects for a useful first dashboard.
        matches = db.scalars(
            select(Subject).where(
                Subject.is_active.is_(True),
                Subject.semester == (payload.semester or 1),
                or_(
                    Subject.course_id == (course.id if course else None),
                    Subject.department_id == (department.id if department else None),
                ),
            )
        ).all()
        for subject in matches:
            db.add(SubjectEnrollment(subject_id=subject.id, student_id=user.id))
    else:
        if payload.employee_id and db.scalar(
            select(TeacherProfile.id).where(TeacherProfile.employee_id == payload.employee_id)
        ):
            raise HTTPException(status.HTTP_409_CONFLICT, "This employee ID is already registered")
        db.add(
            TeacherProfile(
                user_id=user.id,
                department_id=department.id if department else None,
                designation=payload.designation,
                employee_id=payload.employee_id,
            )
        )

    db.add(
        Notification(
            user_id=user.id,
            title="Welcome to EduMind AI",
            message="Complete your profile, upload your syllabus, and generate your first set of notes.",
            kind="success",
            link="/subjects",
        )
    )
    record_audit(db, user, "auth.register", "user", user.id, request=request)
    db.commit()
    db.refresh(user)
    return _tokens(user)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: DbSession, request: Request):
    user = db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been suspended. Contact your administrator.")
    user.last_login_at = datetime.now(timezone.utc)
    record_audit(db, user, "auth.login", "user", user.id, request=request)
    db.commit()
    db.refresh(user)
    return _tokens(user)


@router.post("/refresh", response_model=TokenResponse)
def refresh(payload: RefreshRequest, db: DbSession):
    data = decode_token(payload.refresh_token, expected_type="refresh")
    if not data or not data.get("sub"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid refresh token")
    user = db.get(User, int(data["sub"]))
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account unavailable")
    return _tokens(user)


@router.post("/logout")
def logout(user: CurrentUser, db: DbSession):
    record_audit(db, user, "auth.logout", "user", user.id)
    db.commit()
    return {"message": "Signed out"}


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser):
    return user


@router.patch("/profile", response_model=UserOut)
def update_profile(payload: ProfileUpdate, user: CurrentUser, db: DbSession):
    if payload.full_name:
        user.full_name = payload.full_name.strip()
    if user.role == "student" and user.student_profile:
        profile = user.student_profile
        if payload.bio is not None:
            profile.bio = payload.bio
        if payload.university_name is not None:
            profile.university_name = payload.university_name
        if payload.semester is not None:
            profile.semester = payload.semester
    elif user.role == "teacher" and user.teacher_profile:
        profile = user.teacher_profile
        if payload.bio is not None:
            profile.bio = payload.bio
        if payload.designation is not None:
            profile.designation = payload.designation
        if payload.office_hours is not None:
            profile.office_hours = payload.office_hours
    db.commit()
    db.refresh(user)
    return user


@router.post("/change-password")
def change_password(payload: ChangePasswordRequest, user: CurrentUser, db: DbSession):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    if len(payload.new_password) < 8:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "New password must be at least 8 characters")
    user.password_hash = hash_password(payload.new_password)
    record_audit(db, user, "auth.change_password", "user", user.id)
    db.commit()
    return {"message": "Password updated"}


@router.post("/avatar", response_model=UserOut)
async def upload_avatar(user: CurrentUser, db: DbSession, file: UploadFile = File(...)):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in AVATAR_EXTENSIONS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Avatar must be a PNG, JPG or WEBP image")
    data = await file.read()
    if len(data) > 3 * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Avatar must be under 3 MB")
    if not data:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Empty file")
    avatar_dir = settings.storage_dir / "avatars"
    avatar_dir.mkdir(parents=True, exist_ok=True)
    filename = f"u{user.id}_{uuid.uuid4().hex[:12]}{suffix}"
    (avatar_dir / filename).write_bytes(data)
    user.avatar_url = f"/api/auth/avatar/{filename}"
    db.commit()
    db.refresh(user)
    return user


@router.get("/avatar/{filename}")
def get_avatar(filename: str):
    if not re.fullmatch(r"u\d+_[a-f0-9]{12}\.(png|jpg|jpeg|webp)", filename):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    path = settings.storage_dir / "avatars" / filename
    if not path.exists():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    media_type = mimetypes.guess_type(path.name)[0] or "image/png"
    return FileResponse(path, media_type=media_type, headers={"Cache-Control": "public, max-age=3600"})


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: DbSession):
    generic = {"message": "If that email is registered, a reset link has been created."}
    user = db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    if user is None or not user.is_active:
        return generic
    token, token_hash = new_reset_token()
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
        )
    )
    db.commit()
    # Email delivery is abstracted; in development the token is returned to enable testing.
    if settings.debug and settings.environment != "production":
        generic["dev_reset_token"] = token
        generic["reset_url"] = f"{settings.frontend_url}/reset-password?token={token}"
    return generic


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: DbSession):
    import hashlib

    token_hash = hashlib.sha256(payload.token.encode("utf-8")).hexdigest()
    record = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash))
    if record is None or record.used:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reset link is invalid")
    expires = record.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < datetime.now(timezone.utc):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reset link has expired")
    user = db.get(User, record.user_id)
    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Account unavailable")
    user.password_hash = hash_password(payload.new_password)
    record.used = True
    record_audit(db, user, "auth.reset_password", "user", user.id)
    db.commit()
    return {"message": "Password reset successfully. You can now sign in."}


@router.get("/verify-email")
def verify_email(token: str, db: DbSession):
    """Email verification architecture: signed, time-limited tokens.

    A production deployment plugs an email provider into `send_verification_email`;
    the token endpoint is already wired and safe.
    """
    data = decode_token(token, expected_type="verify")
    if not data:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid or expired verification token")
    user = db.get(User, int(data["sub"]))
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found")
    user.is_verified = True
    db.commit()
    return {"message": "Email verified"}


@router.get("/my-subjects")
def my_subjects(user: CurrentUser, db: DbSession):
    if user.role == "student":
        subject_ids = select(SubjectEnrollment.subject_id).where(
            SubjectEnrollment.student_id == user.id, SubjectEnrollment.status == "active"
        )
        subjects = db.scalars(select(Subject).where(Subject.id.in_(subject_ids))).all()
        return subject_payloads(db, list(subjects))
    if user.role == "teacher":
        subjects = db.scalars(select(Subject).where(Subject.teacher_id == user.id)).all()
        return subject_payloads(db, list(subjects))
    subjects = db.scalars(select(Subject)).all()
    return subject_payloads(db, list(subjects))
