"""Student assignments and submissions."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.core.deps import CurrentUser, DbSession, is_enrolled
from app.models import Assignment, AssignmentSubmission, Subject
from app.schemas import AssignmentOut, AssignmentSubmit

router = APIRouter(prefix="/assignments", tags=["assignments"])


def _assignment_dict(db, assignment: Assignment, student_id: int | None = None) -> dict:
    subject = db.get(Subject, assignment.subject_id)
    submission = None
    if student_id:
        record = db.scalar(
            select(AssignmentSubmission).where(
                AssignmentSubmission.assignment_id == assignment.id,
                AssignmentSubmission.student_id == student_id,
            )
        )
        if record:
            submission = {
                "id": record.id,
                "content": record.content,
                "status": record.status,
                "marks": record.marks,
                "feedback": record.feedback,
                "submitted_at": record.submitted_at,
            }
    count = len(
        db.scalars(
            select(AssignmentSubmission.id).where(AssignmentSubmission.assignment_id == assignment.id)
        ).all()
    )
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
        "subject_name": subject.name if subject else None,
        "submission_count": count,
        "student_submission": submission,
    }


@router.get("", response_model=list[AssignmentOut])
def list_assignments(db: DbSession, user: CurrentUser):
    if user.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Use /teacher/assignments for teaching views")
    from app.models import SubjectEnrollment

    subject_ids = select(SubjectEnrollment.subject_id).where(
        SubjectEnrollment.student_id == user.id, SubjectEnrollment.status == "active"
    )
    assignments = db.scalars(
        select(Assignment)
        .where(Assignment.subject_id.in_(subject_ids), Assignment.status == "published")
        .order_by(Assignment.due_date)
    ).all()
    return [_assignment_dict(db, a, user.id) for a in assignments]


@router.get("/{assignment_id}", response_model=AssignmentOut)
def get_assignment(assignment_id: int, db: DbSession, user: CurrentUser):
    assignment = db.get(Assignment, assignment_id)
    if assignment is None or user.role != "student" or not is_enrolled(db, user.id, assignment.subject_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Assignment not found")
    return _assignment_dict(db, assignment, user.id)


@router.post("/{assignment_id}/submit", response_model=AssignmentOut)
def submit_assignment(
    assignment_id: int, payload: AssignmentSubmit, db: DbSession, user: CurrentUser
):
    if user.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only students can submit assignments")
    assignment = db.get(Assignment, assignment_id)
    if assignment is None or not is_enrolled(db, user.id, assignment.subject_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Assignment not found")
    if assignment.status != "published":
        raise HTTPException(status.HTTP_409_CONFLICT, "This assignment is not open for submissions")
    due = assignment.due_date
    if due.tzinfo is None:
        due = due.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > due:
        raise HTTPException(status.HTTP_409_CONFLICT, "The submission deadline has passed")
    if not payload.content.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Submission content is required")
    submission = db.scalar(
        select(AssignmentSubmission).where(
            AssignmentSubmission.assignment_id == assignment.id,
            AssignmentSubmission.student_id == user.id,
        )
    )
    if submission is None:
        submission = AssignmentSubmission(
            assignment_id=assignment.id, student_id=user.id, content=payload.content.strip()
        )
        db.add(submission)
    else:
        submission.content = payload.content.strip()
        submission.status = "resubmitted"
        submission.submitted_at = datetime.now(timezone.utc)
    db.commit()
    return _assignment_dict(db, assignment, user.id)
