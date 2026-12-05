"""Subjects, syllabus units, enrollment and discovery."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select

from app.core.deps import (
    CurrentUser,
    DbSession,
    assert_subject_access,
    can_access_subject,
    is_enrolled,
    record_audit,
    require_roles,
)
from app.models import (
    Department,
    StudentProfile,
    Subject,
    SubjectEnrollment,
    TeacherProfile,
    User,
)
from app.schemas import (
    EnrollRequest,
    SubjectCreate,
    SubjectOut,
    SubjectUpdate,
    UnitIn,
    UnitOut,
    UnitUpdate,
)
from app.models import SyllabusUnit
from app.services.serializers import subject_payload, subject_payloads

router = APIRouter(prefix="/subjects", tags=["subjects"])


@router.get("", response_model=list[SubjectOut])
def list_subjects(
    db: DbSession,
    user: CurrentUser,
    search: str | None = Query(default=None, max_length=100),
    semester: int | None = Query(default=None, ge=1, le=12),
):
    stmt = select(Subject).where(Subject.is_active.is_(True))
    if user.role == "student":
        enrolled = select(SubjectEnrollment.subject_id).where(
            SubjectEnrollment.student_id == user.id, SubjectEnrollment.status == "active"
        )
        stmt = stmt.where(or_(Subject.id.in_(enrolled), Subject.created_by == user.id))
    elif user.role == "teacher":
        stmt = stmt.where(Subject.teacher_id == user.id)
    if search:
        term = f"%{search.strip()}%"
        stmt = stmt.where(or_(Subject.name.ilike(term), Subject.code.ilike(term)))
    if semester:
        stmt = stmt.where(Subject.semester == semester)
    subjects = db.scalars(stmt.order_by(Subject.semester, Subject.name)).all()
    return subject_payloads(db, list(subjects))


@router.get("/available", response_model=list[SubjectOut])
def available_subjects(db: DbSession, user: CurrentUser):
    if user.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only students can browse elective subjects")
    enrolled = select(SubjectEnrollment.subject_id).where(
        SubjectEnrollment.student_id == user.id, SubjectEnrollment.status == "active"
    )
    profile = user.student_profile
    stmt = select(Subject).where(Subject.is_active.is_(True), Subject.id.not_in(enrolled))
    if profile:
        stmt = stmt.where(
            or_(
                Subject.course_id == profile.course_id,
                Subject.department_id == profile.department_id,
                Subject.course_id.is_(None),
            )
        )
    subjects = db.scalars(stmt.limit(30)).all()
    return subject_payloads(db, list(subjects))


@router.post("", response_model=SubjectOut, status_code=status.HTTP_201_CREATED)
def create_subject(payload: SubjectCreate, db: DbSession, user: CurrentUser, request: Request):
    code = payload.code.strip().upper()
    if db.scalar(select(Subject.id).where(Subject.code == code)):
        raise HTTPException(status.HTTP_409_CONFLICT, "A subject with this code already exists")
    teacher_id = payload.teacher_id
    if user.role == "teacher":
        teacher_id = user.id
    elif user.role == "student":
        teacher_id = None
    if teacher_id:
        teacher = db.get(User, teacher_id)
        if teacher is None or teacher.role not in ("teacher", "admin"):
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Teacher not found")

    department_id = payload.department_id
    if department_id is None and user.student_profile:
        department_id = user.student_profile.department_id
    if department_id is None and user.teacher_profile:
        department_id = user.teacher_profile.department_id

    subject = Subject(
        name=payload.name.strip(),
        code=code,
        description=payload.description,
        semester=payload.semester,
        credits=payload.credits,
        color=payload.color,
        department_id=department_id,
        course_id=payload.course_id,
        teacher_id=teacher_id,
        created_by=user.id,
    )
    db.add(subject)
    db.flush()
    if user.role == "student":
        db.add(SubjectEnrollment(subject_id=subject.id, student_id=user.id))
    record_audit(db, user, "subject.create", "subject", subject.id, request=request)
    db.commit()
    db.refresh(subject)
    return subject_payload(db, subject)


@router.get("/{subject_id}", response_model=SubjectOut)
def get_subject(subject_id: int, db: DbSession, user: CurrentUser):
    subject = assert_subject_access(db, user, subject_id)
    return subject_payload(db, subject)


@router.patch("/{subject_id}", response_model=SubjectOut)
def update_subject(
    subject_id: int, payload: SubjectUpdate, db: DbSession, user: CurrentUser, request: Request
):
    subject = assert_subject_access(db, user, subject_id)
    if user.role == "student" and subject.created_by != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only edit subjects you created")
    if user.role == "teacher" and subject.teacher_id not in (user.id, None):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not teach this subject")
    updates = payload.model_dump(exclude_unset=True)
    if "code" in updates and updates["code"]:
        updates["code"] = updates["code"].strip().upper()
        clash = db.scalar(select(Subject.id).where(Subject.code == updates["code"], Subject.id != subject.id))
        if clash:
            raise HTTPException(status.HTTP_409_CONFLICT, "Subject code already in use")
    if "teacher_id" in updates and user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only administrators can reassign teachers")
    for key, value in updates.items():
        setattr(subject, key, value)
    record_audit(db, user, "subject.update", "subject", subject.id, {"fields": list(updates)}, request)
    db.commit()
    db.refresh(subject)
    return subject_payload(db, subject)


@router.delete("/{subject_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subject(subject_id: int, db: DbSession, user: CurrentUser, request: Request):
    subject = assert_subject_access(db, user, subject_id)
    if user.role != "admin" and subject.created_by != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the creator or an administrator can remove this subject")
    record_audit(db, user, "subject.delete", "subject", subject.id, {"name": subject.name}, request)
    db.delete(subject)
    db.commit()
    return None


# ── Units ────────────────────────────────────────────────────────────────────


@router.post("/{subject_id}/units", response_model=UnitOut, status_code=status.HTTP_201_CREATED)
def add_unit(subject_id: int, payload: UnitIn, db: DbSession, user: CurrentUser, request: Request):
    subject = assert_subject_access(db, user, subject_id)
    if user.role == "student" and subject.created_by != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only edit your own subject syllabus")
    if db.scalar(
        select(SyllabusUnit.id).where(
            SyllabusUnit.subject_id == subject.id, SyllabusUnit.number == payload.number
        )
    ):
        raise HTTPException(status.HTTP_409_CONFLICT, "A unit with this number already exists")
    unit = SyllabusUnit(subject_id=subject.id, **payload.model_dump())
    db.add(unit)
    record_audit(db, user, "unit.create", "subject", subject.id, {"unit": payload.title}, request)
    db.commit()
    db.refresh(unit)
    return unit


@router.patch("/{subject_id}/units/{unit_id}", response_model=UnitOut)
def update_unit(
    subject_id: int, unit_id: int, payload: UnitUpdate, db: DbSession, user: CurrentUser
):
    subject = assert_subject_access(db, user, subject_id)
    if user.role == "student" and subject.created_by != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only edit your own subject syllabus")
    unit = db.get(SyllabusUnit, unit_id)
    if unit is None or unit.subject_id != subject.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unit not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(unit, key, value)
    db.commit()
    db.refresh(unit)
    return unit


@router.delete("/{subject_id}/units/{unit_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_unit(subject_id: int, unit_id: int, db: DbSession, user: CurrentUser):
    subject = assert_subject_access(db, user, subject_id)
    if user.role == "student" and subject.created_by != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only edit your own subject syllabus")
    unit = db.get(SyllabusUnit, unit_id)
    if unit is None or unit.subject_id != subject.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unit not found")
    db.delete(unit)
    db.commit()
    return None


# ── Enrollment ───────────────────────────────────────────────────────────────


@router.post("/{subject_id}/enroll", response_model=SubjectOut)
def enroll(subject_id: int, db: DbSession, user: CurrentUser, payload: EnrollRequest | None = None):
    subject = db.get(Subject, subject_id)
    if subject is None or not subject.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subject not found")
    if user.role == "student":
        student_id = user.id
    elif user.role in ("teacher", "admin"):
        if payload is None or payload.student_id is None:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "student_id is required")
        student = db.get(User, payload.student_id)
        if student is None or student.role != "student":
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Student not found")
        student_id = student.id
    else:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed")
    if not is_enrolled(db, student_id, subject.id):
        db.add(SubjectEnrollment(subject_id=subject.id, student_id=student_id))
        db.commit()
    return subject_payload(db, subject)


@router.delete("/{subject_id}/enroll", status_code=status.HTTP_204_NO_CONTENT)
def unenroll(subject_id: int, db: DbSession, user: CurrentUser):
    if user.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only students can leave a subject")
    enrollment = db.scalar(
        select(SubjectEnrollment).where(
            SubjectEnrollment.subject_id == subject_id, SubjectEnrollment.student_id == user.id
        )
    )
    if enrollment:
        db.delete(enrollment)
        db.commit()
    return None


@router.get("/{subject_id}/students")
def subject_students(subject_id: int, db: DbSession, user: CurrentUser):
    subject = assert_subject_access(db, user, subject_id)
    if user.role == "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed")
    rows = db.execute(
        select(User, StudentProfile)
        .join(SubjectEnrollment, SubjectEnrollment.student_id == User.id)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
        .where(SubjectEnrollment.subject_id == subject.id, SubjectEnrollment.status == "active")
        .order_by(User.full_name)
    ).all()
    return [
        {
            "id": student.id,
            "full_name": student.full_name,
            "email": student.email,
            "enrollment_number": profile.enrollment_number if profile else None,
            "semester": profile.semester if profile else None,
            "avatar_url": student.avatar_url,
        }
        for student, profile in rows
    ]


@router.get("/{subject_id}/teacher-directory")
def teacher_directory(subject_id: int, db: DbSession, user: CurrentUser):
    assert_subject_access(db, user, subject_id)
    if user.role not in ("teacher", "admin"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed")
    rows = db.execute(
        select(User, TeacherProfile).join(TeacherProfile, TeacherProfile.user_id == User.id)
    ).all()
    return [
        {
            "id": teacher.id,
            "full_name": teacher.full_name,
            "email": teacher.email,
            "designation": profile.designation,
            "department_id": profile.department_id,
        }
        for teacher, profile in rows
    ]
