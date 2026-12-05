"""FastAPI dependencies: authentication, RBAC and resource ownership."""
from __future__ import annotations

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_token
from app.models import (
    AuditLog,
    Document,
    Subject,
    SubjectEnrollment,
    TeacherProfile,
    User,
)

bearer_scheme = HTTPBearer(auto_error=False)

DbSession = Annotated[Session, Depends(get_db)]


def get_current_user(
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> User:
    if credentials is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    payload = decode_token(credentials.credentials, expected_type="access")
    if not payload or not payload.get("sub"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    user = db.get(User, int(payload["sub"]))
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account is suspended")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: str) -> Callable[..., User]:
    def dependency(user: CurrentUser) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not have permission to do that")
        return user

    return dependency


def is_teacher_of(db: Session, user: User, subject: Subject | None) -> bool:
    if subject is None or user.role not in ("teacher", "admin"):
        return False
    if user.role == "admin":
        return True
    return subject.teacher_id == user.id


def is_enrolled(db: Session, user_id: int, subject_id: int) -> bool:
    return (
        db.scalar(
            select(SubjectEnrollment.id).where(
                SubjectEnrollment.student_id == user_id,
                SubjectEnrollment.subject_id == subject_id,
                SubjectEnrollment.status == "active",
            )
        )
        is not None
    )


def can_access_subject(db: Session, user: User, subject: Subject) -> bool:
    if user.role == "admin":
        return True
    if user.role == "teacher":
        if subject.teacher_id == user.id:
            return True
        profile = db.scalar(select(TeacherProfile).where(TeacherProfile.user_id == user.id))
        return bool(profile and subject.department_id == profile.department_id)
    return subject.created_by == user.id or is_enrolled(db, user.id, subject.id)


def assert_subject_access(db: Session, user: User, subject_id: int) -> Subject:
    subject = db.get(Subject, subject_id)
    if subject is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subject not found")
    if not can_access_subject(db, user, subject):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You cannot access this subject")
    return subject


def can_access_document(db: Session, user: User, doc: Document) -> bool:
    if user.role == "admin" or doc.owner_id == user.id:
        return True
    if doc.subject_id:
        subject = db.get(Subject, doc.subject_id)
        if subject is None:
            return False
        if user.role == "teacher" and subject.teacher_id == user.id:
            return True
        if user.role == "student" and is_enrolled(db, user.id, subject.id):
            return True
    return False


def visible_document_filter(user: User):
    """SQLAlchemy filter for documents visible to a user."""
    if user.role == "admin":
        return None
    if user.role == "teacher":
        return or_(
            Document.owner_id == user.id,
            Document.subject_id.in_(
                select(Subject.id).where(Subject.teacher_id == user.id)
            ),
        )
    return or_(
        Document.owner_id == user.id,
        Document.subject_id.in_(
            select(SubjectEnrollment.subject_id).where(
                SubjectEnrollment.student_id == user.id,
                SubjectEnrollment.status == "active",
            )
        ),
    )


def record_audit(
    db: Session,
    actor: User | None,
    action: str,
    entity_type: str | None = None,
    entity_id: object | None = None,
    extra: dict | None = None,
    request: Request | None = None,
) -> None:
    ip = None
    if request is not None and request.client:
        ip = request.client.host
    db.add(
        AuditLog(
            actor_id=actor.id if actor else None,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            extra=extra,
            ip_address=ip,
        )
    )
