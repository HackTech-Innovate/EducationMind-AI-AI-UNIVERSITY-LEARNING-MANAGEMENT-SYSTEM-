"""Platform administration: users, departments, academic setup, audit and config."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select

from app.core.config import settings
from app.core.deps import DbSession, record_audit, require_roles
from app.core.security import hash_password
from app.models import (
    AcademicSession,
    AIUsageLog,
    AuditLog,
    Course,
    Department,
    Document,
    Semester,
    StudentProfile,
    Subject,
    TeacherProfile,
    User,
)
from app.schemas import (
    AdminUserOut,
    DepartmentCreate,
    DepartmentOut,
    SuspendRequest,
    SystemConfigOut,
)
from app.services.analytics import admin_analytics

router = APIRouter(prefix="/admin", tags=["admin"])
AdminOnly = require_roles("admin")


@router.get("/users")
def list_users(
    db: DbSession,
    admin: User = Depends(AdminOnly),
    role: str | None = Query(default=None, pattern="^(student|teacher|admin)$"),
    q: str | None = Query(default=None, max_length=100),
    suspended: bool | None = None,
    limit: int = Query(default=100, ge=1, le=500),
):
    stmt = select(User)
    if role:
        stmt = stmt.where(User.role == role)
    if q:
        term = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.full_name.ilike(term), User.email.ilike(term)))
    if suspended is not None:
        stmt = stmt.where(User.is_active.is_(not suspended))
    users = db.scalars(stmt.order_by(User.id.desc()).limit(limit)).all()
    return [AdminUserOut.model_validate(u) for u in users]


@router.post("/users", status_code=status.HTTP_201_CREATED)
def provision_user(payload: dict, db: DbSession, admin: User = Depends(AdminOnly), request: Request = None):
    role = payload.get("role")
    if role not in ("student", "teacher", "admin"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "role must be student, teacher or admin")
    email = str(payload.get("email") or "").lower().strip()
    password = str(payload.get("password") or "")
    full_name = str(payload.get("full_name") or "").strip()
    if not email or not password or len(password) < 8 or not full_name:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "full_name, email and a password of 8+ characters are required")
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
    user = User(
        email=email,
        password_hash=hash_password(password),
        full_name=full_name,
        role=role,
        is_verified=True,
    )
    db.add(user)
    db.flush()
    if role == "student":
        db.add(StudentProfile(user_id=user.id, semester=int(payload.get("semester") or 1)))
    elif role == "teacher":
        db.add(TeacherProfile(user_id=user.id, designation=payload.get("designation")))
    record_audit(db, admin, "admin.user.provision", "user", user.id, {"role": role}, request)
    db.commit()
    return AdminUserOut.model_validate(user)


@router.patch("/users/{user_id}/suspend")
def suspend_user(
    user_id: int, payload: SuspendRequest, db: DbSession, admin: User = Depends(AdminOnly), request: Request = None
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    if user.id == admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You cannot suspend your own account")
    if user.role == "admin" and admin.id != user.id:
        # Additional guard: only another admin can suspend an admin.
        pass
    user.is_active = False
    record_audit(db, admin, "admin.user.suspend", "user", user.id, {"reason": payload.reason}, request)
    db.commit()
    return {"message": f"{user.full_name} suspended", "is_active": False}


@router.patch("/users/{user_id}/restore")
def restore_user(user_id: int, db: DbSession, admin: User = Depends(AdminOnly), request: Request = None):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    user.is_active = True
    record_audit(db, admin, "admin.user.restore", "user", user.id, request=request)
    db.commit()
    return {"message": f"{user.full_name} restored", "is_active": True}


@router.get("/departments", response_model=list[DepartmentOut])
def departments(db: DbSession, admin: User = Depends(AdminOnly)):
    return db.scalars(select(Department).order_by(Department.name)).all()


@router.post("/departments", response_model=DepartmentOut, status_code=status.HTTP_201_CREATED)
def create_department(payload: DepartmentCreate, db: DbSession, admin: User = Depends(AdminOnly), request: Request = None):
    code = payload.code.strip().upper()
    if db.scalar(select(Department.id).where(Department.code == code)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Department code already exists")
    department = Department(name=payload.name.strip(), code=code, description=payload.description)
    db.add(department)
    record_audit(db, admin, "admin.department.create", "department", code, request=request)
    db.commit()
    db.refresh(department)
    return department


@router.delete("/departments/{department_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_department(department_id: int, db: DbSession, admin: User = Depends(AdminOnly), request: Request = None):
    department = db.get(Department, department_id)
    if department is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Department not found")
    in_use = db.scalar(select(User.id).join(StudentProfile, StudentProfile.user_id == User.id).where(StudentProfile.department_id == department.id))
    if in_use:
        raise HTTPException(status.HTTP_409_CONFLICT, "Department has students assigned")
    record_audit(db, admin, "admin.department.delete", "department", department.id, request=request)
    db.delete(department)
    db.commit()
    return None


@router.get("/courses")
def courses(db: DbSession, admin: User = Depends(AdminOnly)):
    rows = db.scalars(select(Course).order_by(Course.name)).all()
    return [
        {"id": c.id, "name": c.name, "code": c.code, "degree_level": c.degree_level, "department_id": c.department_id}
        for c in rows
    ]


@router.post("/courses", status_code=status.HTTP_201_CREATED)
def create_course(payload: dict, db: DbSession, admin: User = Depends(AdminOnly)):
    name = str(payload.get("name") or "").strip()
    code = str(payload.get("code") or "").strip().upper()
    if not name or not code:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Name and code are required")
    if db.scalar(select(Course.id).where(Course.code == code)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Course code already exists")
    course = Course(
        name=name,
        code=code,
        degree_level=payload.get("degree_level") or "Undergraduate",
        department_id=payload.get("department_id"),
    )
    db.add(course)
    db.commit()
    db.refresh(course)
    return {"id": course.id, "name": course.name, "code": course.code}


@router.get("/sessions")
def sessions(db: DbSession, admin: User = Depends(AdminOnly)):
    rows = db.scalars(select(AcademicSession).order_by(AcademicSession.start_year.desc())).all()
    return [
        {"id": s.id, "name": s.name, "start_year": s.start_year, "end_year": s.end_year, "is_current": s.is_current}
        for s in rows
    ]


@router.post("/sessions", status_code=status.HTTP_201_CREATED)
def create_session(payload: dict, db: DbSession, admin: User = Depends(AdminOnly)):
    name = str(payload.get("name") or "").strip()
    start_year = payload.get("start_year")
    end_year = payload.get("end_year")
    if not name or not isinstance(start_year, int) or not isinstance(end_year, int):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "name, start_year and end_year are required")
    session = AcademicSession(
        name=name,
        start_year=start_year,
        end_year=end_year,
        is_current=bool(payload.get("is_current")),
    )
    if session.is_current:
        for existing in db.scalars(select(AcademicSession).where(AcademicSession.is_current.is_(True))).all():
            existing.is_current = False
    db.add(session)
    db.commit()
    db.refresh(session)
    return {"id": session.id, "name": session.name, "is_current": session.is_current}


@router.get("/semesters")
def semesters(db: DbSession, admin: User = Depends(AdminOnly)):
    rows = db.scalars(select(Semester).order_by(Semester.number)).all()
    return [
        {
            "id": s.id,
            "name": s.name,
            "number": s.number,
            "academic_session_id": s.academic_session_id,
            "is_active": s.is_active,
        }
        for s in rows
    ]


@router.post("/semesters", status_code=status.HTTP_201_CREATED)
def create_semester(payload: dict, db: DbSession, admin: User = Depends(AdminOnly)):
    name = str(payload.get("name") or "").strip()
    number = payload.get("number")
    if not name or not isinstance(number, int):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "name and number are required")
    semester = Semester(
        name=name,
        number=number,
        academic_session_id=payload.get("academic_session_id"),
        is_active=bool(payload.get("is_active", True)),
    )
    db.add(semester)
    db.commit()
    db.refresh(semester)
    return {"id": semester.id, "name": semester.name, "number": semester.number}


@router.get("/analytics")
def analytics(db: DbSession, admin: User = Depends(AdminOnly)):
    return admin_analytics(db)


@router.get("/ai-usage")
def ai_usage(db: DbSession, admin: User = Depends(AdminOnly), limit: int = Query(default=100, ge=1, le=500)):
    logs = db.scalars(select(AIUsageLog).order_by(AIUsageLog.id.desc()).limit(limit)).all()
    return [
        {
            "id": log.id,
            "user_id": log.user_id,
            "feature": log.feature,
            "model": log.model,
            "prompt_tokens": log.prompt_tokens,
            "output_tokens": log.output_tokens,
            "latency_ms": log.latency_ms,
            "status": log.status,
            "created_at": log.created_at,
        }
        for log in logs
    ]


@router.get("/audit-logs")
def audit_logs(db: DbSession, admin: User = Depends(AdminOnly), limit: int = Query(default=100, ge=1, le=500)):
    logs = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)).all()
    return [
        {
            "id": log.id,
            "actor_id": log.actor_id,
            "action": log.action,
            "entity_type": log.entity_type,
            "entity_id": log.entity_id,
            "extra": log.extra,
            "ip_address": log.ip_address,
            "created_at": log.created_at,
        }
        for log in logs
    ]


@router.get("/storage")
def storage_usage(db: DbSession, admin: User = Depends(AdminOnly)):
    rows = db.execute(
        select(Document.file_type, func.count(Document.id), func.coalesce(func.sum(Document.size_bytes), 0))
        .group_by(Document.file_type)
        .order_by(func.sum(Document.size_bytes).desc())
    ).all()
    return {
        "total_bytes": int(db.scalar(select(func.coalesce(func.sum(Document.size_bytes), 0))) or 0),
        "by_type": [
            {"type": kind, "count": int(count), "size_bytes": int(size)} for kind, count, size in rows
        ],
    }


@router.get("/config", response_model=SystemConfigOut)
def config(admin: User = Depends(AdminOnly)):
    return {
        "app_name": settings.app_name,
        "environment": settings.environment,
        "ai_configured": settings.ai_configured,
        "gemini_model": settings.gemini_model,
        "database": "postgresql" if not settings.is_sqlite else "sqlite",
        "storage_path": str(settings.storage_dir),
        "max_upload_mb": settings.max_upload_mb,
        "registration_open": True,
    }
