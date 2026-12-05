"""Teacher workspace: classes, students, assignments, reviews and analytics."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select

from app.core.deps import DbSession, is_teacher_of, record_audit, require_roles
from app.models import (
    AnswerSubmission,
    Assignment,
    AssignmentSubmission,
    Notification,
    StudentProfile,
    Subject,
    SubjectEnrollment,
    User,
)
from app.schemas import (
    AssignmentCreate,
    AssignmentOut,
    GradeSubmissionRequest,
    TeacherReviewRequest,
)
from app.services.analytics import teacher_analytics
from app.services.serializers import evaluation_payload, subject_payloads

router = APIRouter(prefix="/teacher", tags=["teacher"])
TeacherOnly = require_roles("teacher", "admin")


@router.get("/courses")
def courses(db: DbSession, teacher: User = Depends(TeacherOnly)):
    stmt = select(Subject).where(Subject.is_active.is_(True))
    if teacher.role == "teacher":
        stmt = stmt.where(Subject.teacher_id == teacher.id)
    subjects = db.scalars(stmt.order_by(Subject.semester, Subject.name)).all()
    return subject_payloads(db, list(subjects))


@router.get("/students")
def students(db: DbSession, teacher: User = Depends(TeacherOnly), subject_id: int | None = None):
    subject_ids = [s.id for s in db.scalars(select(Subject).where(Subject.teacher_id == teacher.id)).all()]
    if teacher.role == "admin":
        subject_ids = [s.id for s in db.scalars(select(Subject)).all()]
    if subject_id:
        if subject_id not in subject_ids:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not teach this subject")
        subject_ids = [subject_id]
    if not subject_ids:
        return []
    rows = db.execute(
        select(User, StudentProfile, SubjectEnrollment.subject_id)
        .join(SubjectEnrollment, SubjectEnrollment.student_id == User.id)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
        .where(SubjectEnrollment.subject_id.in_(subject_ids), SubjectEnrollment.status == "active")
        .order_by(User.full_name)
    ).all()
    subject_map = {
        s.id: s for s in db.scalars(select(Subject).where(Subject.id.in_(subject_ids))).all()
    }
    collected: dict[int, dict] = {}
    for student, profile, enrolled_subject in rows:
        entry = collected.setdefault(
            student.id,
            {
                "id": student.id,
                "full_name": student.full_name,
                "email": student.email,
                "enrollment_number": profile.enrollment_number if profile else None,
                "semester": profile.semester if profile else None,
                "avatar_url": student.avatar_url,
                "subjects": [],
            },
        )
        subject = subject_map.get(enrolled_subject)
        if subject and subject.code not in entry["subjects"]:
            entry["subjects"].append(subject.code)
    return list(collected.values())


@router.get("/assignments", response_model=list[AssignmentOut])
def list_assignments(db: DbSession, teacher: User = Depends(TeacherOnly)):
    stmt = select(Assignment)
    if teacher.role == "teacher":
        subject_ids = select(Subject.id).where(Subject.teacher_id == teacher.id)
        stmt = stmt.where(Assignment.subject_id.in_(subject_ids))
    assignments = db.scalars(stmt.order_by(Assignment.due_date.desc())).all()
    subject_map = {s.id: s for s in db.scalars(select(Subject)).all()}
    result = []
    for assignment in assignments:
        count = int(
            db.scalar(
                select(func.count(AssignmentSubmission.id)).where(
                    AssignmentSubmission.assignment_id == assignment.id
                )
            )
            or 0
        )
        result.append(
            {
                "id": assignment.id,
                "subject_id": assignment.subject_id,
                "teacher_id": assignment.teacher_id,
                "title": assignment.title,
                "description": assignment.description,
                "due_date": assignment.due_date,
                "max_marks": assignment.max_marks,
                "status": assignment.status,
                "created_at": assignment.created_at,
                "subject_name": subject_map.get(assignment.subject_id).name
                if assignment.subject_id in subject_map
                else None,
                "submission_count": count,
            }
        )
    return result


@router.post("/assignments", response_model=AssignmentOut, status_code=status.HTTP_201_CREATED)
def create_assignment(
    payload: AssignmentCreate, db: DbSession, teacher: User = Depends(TeacherOnly)
):
    subject = db.get(Subject, payload.subject_id)
    if subject is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subject not found")
    if teacher.role == "teacher" and subject.teacher_id != teacher.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not teach this subject")
    if payload.due_date.tzinfo is None:
        payload.due_date = payload.due_date.replace(tzinfo=timezone.utc)
    assignment = Assignment(
        subject_id=subject.id,
        teacher_id=teacher.id,
        title=payload.title.strip(),
        description=payload.description,
        due_date=payload.due_date,
        max_marks=payload.max_marks,
    )
    db.add(assignment)
    db.flush()
    student_ids = db.scalars(
        select(SubjectEnrollment.student_id).where(
            SubjectEnrollment.subject_id == subject.id, SubjectEnrollment.status == "active"
        )
    ).all()
    for student_id in student_ids:
        db.add(
            Notification(
                user_id=student_id,
                title=f"New assignment: {assignment.title}",
                message=f"{subject.code} • due {assignment.due_date:%d %b %Y %H:%M}",
                kind="assignment",
                link="/assignments",
            )
        )
    db.commit()
    db.refresh(assignment)
    count = len(student_ids)
    return {
        "id": assignment.id,
        "subject_id": assignment.subject_id,
        "teacher_id": assignment.teacher_id,
        "title": assignment.title,
        "description": assignment.description,
        "due_date": assignment.due_date,
        "max_marks": assignment.max_marks,
        "status": assignment.status,
        "created_at": assignment.created_at,
        "subject_name": subject.name,
        "submission_count": 0,
    }


@router.get("/assignments/{assignment_id}/submissions")
def assignment_submissions(assignment_id: int, db: DbSession, teacher: User = Depends(TeacherOnly)):
    assignment = db.get(Assignment, assignment_id)
    if assignment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Assignment not found")
    subject = db.get(Subject, assignment.subject_id)
    if teacher.role != "admin" and not is_teacher_of(db, teacher, subject):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not teach this subject")
    rows = db.execute(
        select(AssignmentSubmission, User)
        .join(User, AssignmentSubmission.student_id == User.id)
        .where(AssignmentSubmission.assignment_id == assignment.id)
        .order_by(AssignmentSubmission.submitted_at)
    ).all()
    return {
        "assignment": {
            "id": assignment.id,
            "title": assignment.title,
            "max_marks": assignment.max_marks,
            "due_date": assignment.due_date,
        },
        "submissions": [
            {
                "id": submission.id,
                "student_id": student.id,
                "student_name": student.full_name,
                "content": submission.content,
                "submitted_at": submission.submitted_at,
                "status": submission.status,
                "marks": submission.marks,
                "feedback": submission.feedback,
            }
            for submission, student in rows
        ],
    }


@router.post("/assignments/submissions/{submission_id}/grade")
def grade_submission(
    submission_id: int,
    payload: GradeSubmissionRequest,
    db: DbSession,
    teacher: User = Depends(TeacherOnly),
):
    submission = db.get(AssignmentSubmission, submission_id)
    if submission is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Submission not found")
    assignment = db.get(Assignment, submission.assignment_id)
    subject = db.get(Subject, assignment.subject_id) if assignment else None
    if teacher.role != "admin" and not is_teacher_of(db, teacher, subject):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not teach this subject")
    if assignment and payload.marks > assignment.max_marks:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Marks exceed the assignment maximum")
    submission.marks = payload.marks
    submission.feedback = payload.feedback
    submission.status = "graded"
    submission.graded_at = datetime.now(timezone.utc)
    db.add(
        Notification(
            user_id=submission.student_id,
            title=f"Assignment graded: {assignment.title if assignment else ''}",
            message=f"You scored {payload.marks}/{assignment.max_marks if assignment else ''}.",
            kind="grade",
            link="/assignments",
        )
    )
    db.commit()
    return {"message": "Marks published", "marks": submission.marks}


@router.get("/evaluations")
def evaluations(
    db: DbSession,
    teacher: User = Depends(TeacherOnly),
    pending_only: bool = Query(default=True),
):
    subject_ids = select(Subject.id).where(Subject.teacher_id == teacher.id)
    stmt = select(AnswerSubmission).where(
        or_(AnswerSubmission.subject_id.in_(subject_ids), AnswerSubmission.student_id == teacher.id)
    )
    if pending_only:
        stmt = stmt.where(AnswerSubmission.status != "approved")
    submissions = db.scalars(stmt.order_by(AnswerSubmission.id.desc()).limit(100)).all()
    return [evaluation_payload(db, s) for s in submissions]


@router.post("/evaluations/{submission_id}/review")
def review(
    submission_id: int,
    payload: TeacherReviewRequest,
    db: DbSession,
    teacher: User = Depends(TeacherOnly),
):
    submission = db.get(AnswerSubmission, submission_id)
    if submission is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Submission not found")
    subject = db.get(Subject, submission.subject_id)
    if teacher.role != "admin" and not is_teacher_of(db, teacher, subject):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not teach this subject")
    if payload.final_score > submission.max_marks:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Score exceeds maximum marks")
    submission.final_score = payload.final_score
    submission.teacher_id = teacher.id
    submission.teacher_feedback = payload.feedback
    submission.reviewed_at = datetime.now(timezone.utc)
    submission.status = "approved" if payload.publish else "reviewed"
    db.add(
        Notification(
            user_id=submission.student_id,
            title="Answer evaluation reviewed",
            message="A teacher has reviewed your descriptive answer evaluation.",
            kind="grade",
            link="/evaluation",
        )
    )
    db.commit()
    db.refresh(submission)
    return evaluation_payload(db, submission)


@router.get("/analytics")
def analytics(db: DbSession, teacher: User = Depends(TeacherOnly)):
    return teacher_analytics(db, teacher)


@router.get("/dashboard")
def dashboard(db: DbSession, teacher: User = Depends(TeacherOnly)):
    data = teacher_analytics(db, teacher)
    subject_ids = select(Subject.id).where(Subject.teacher_id == teacher.id)
    pending = int(
        db.scalar(
            select(func.count(AnswerSubmission.id)).where(
                AnswerSubmission.subject_id.in_(subject_ids),
                AnswerSubmission.status != "approved",
            )
        )
        or 0
    )
    data["pending_reviews"] = pending
    return data


@router.post("/announcements")
def announce(payload: dict, db: DbSession, teacher: User = Depends(TeacherOnly)):
    subject_id = payload.get("subject_id")
    title = (payload.get("title") or "").strip()
    message = (payload.get("message") or "").strip()
    if not title or not message:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Title and message are required")
    subject = db.get(Subject, subject_id)
    if subject is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subject not found")
    if teacher.role != "admin" and subject.teacher_id != teacher.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not teach this subject")
    student_ids = db.scalars(
        select(SubjectEnrollment.student_id).where(
            SubjectEnrollment.subject_id == subject.id, SubjectEnrollment.status == "active"
        )
    ).all()
    for student_id in student_ids:
        db.add(
            Notification(
                user_id=student_id,
                title=title[:200],
                message=message[:2000],
                kind="announcement",
                link=f"/subjects/{subject.id}",
            )
        )
    record_audit(db, teacher, "teacher.announcement", "subject", subject.id)
    db.commit()
    return {"message": f"Announcement sent to {len(student_ids)} students"}
