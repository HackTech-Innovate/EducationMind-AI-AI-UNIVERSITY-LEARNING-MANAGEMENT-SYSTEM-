"""Serialization helpers shared by routers."""
from __future__ import annotations

from collections import defaultdict

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    AnswerEvaluation,
    AnswerSubmission,
    Document,
    Subject,
    SubjectEnrollment,
    SyllabusUnit,
    User,
)


def _unit_payload(unit: SyllabusUnit) -> dict:
    return {
        "id": unit.id,
        "subject_id": unit.subject_id,
        "number": unit.number,
        "title": unit.title,
        "description": unit.description,
        "topics": unit.topics or [],
        "estimated_hours": unit.estimated_hours,
    }


def _subject_payload(
    subject: Subject,
    units: list[SyllabusUnit],
    material_count: int,
    student_count: int,
    teacher: User | None,
) -> dict:
    return {
        "id": subject.id,
        "name": subject.name,
        "code": subject.code,
        "description": subject.description,
        "semester": subject.semester,
        "credits": subject.credits,
        "color": subject.color,
        "teacher_id": subject.teacher_id,
        "department_id": subject.department_id,
        "created_by": subject.created_by,
        "is_active": subject.is_active,
        "teacher": (
            {
                "id": teacher.id,
                "full_name": teacher.full_name,
                "email": teacher.email,
                "avatar_url": teacher.avatar_url,
            }
            if teacher
            else None
        ),
        "units": [_unit_payload(unit) for unit in units],
        "material_count": material_count,
        "student_count": student_count,
    }


def subject_payload(db: Session, subject: Subject) -> dict:
    material_count = int(
        db.scalar(
            select(func.count(Document.id)).where(
                Document.subject_id == subject.id, Document.status == "ready"
            )
        )
        or 0
    )
    student_count = int(
        db.scalar(
            select(func.count(SubjectEnrollment.id)).where(
                SubjectEnrollment.subject_id == subject.id,
                SubjectEnrollment.status == "active",
            )
        )
        or 0
    )
    return _subject_payload(
        subject,
        sorted(subject.units, key=lambda unit: unit.number),
        material_count,
        student_count,
        subject.teacher,
    )


def subject_payloads(db: Session, subjects: list[Subject]) -> list[dict]:
    """Serialize many subjects without the per-row N+1 queries."""
    if not subjects:
        return []
    ids = [subject.id for subject in subjects]
    material_counts = dict(
        db.execute(
            select(Document.subject_id, func.count(Document.id))
            .where(Document.subject_id.in_(ids), Document.status == "ready")
            .group_by(Document.subject_id)
        ).all()
    )
    student_counts = dict(
        db.execute(
            select(SubjectEnrollment.subject_id, func.count(SubjectEnrollment.id))
            .where(
                SubjectEnrollment.subject_id.in_(ids),
                SubjectEnrollment.status == "active",
            )
            .group_by(SubjectEnrollment.subject_id)
        ).all()
    )
    units_by_subject: dict[int, list[SyllabusUnit]] = defaultdict(list)
    for unit in db.scalars(
        select(SyllabusUnit)
        .where(SyllabusUnit.subject_id.in_(ids))
        .order_by(SyllabusUnit.subject_id, SyllabusUnit.number)
    ).all():
        units_by_subject[unit.subject_id].append(unit)
    teacher_ids = {subject.teacher_id for subject in subjects if subject.teacher_id}
    teachers = (
        {user.id: user for user in db.scalars(select(User).where(User.id.in_(teacher_ids))).all()}
        if teacher_ids
        else {}
    )
    return [
        _subject_payload(
            subject,
            units_by_subject.get(subject.id, []),
            int(material_counts.get(subject.id, 0) or 0),
            int(student_counts.get(subject.id, 0) or 0),
            teachers.get(subject.teacher_id) if subject.teacher_id else None,
        )
        for subject in subjects
    ]


def _document_payload(doc: Document, subject_name: str | None) -> dict:
    return {
        "id": doc.id,
        "owner_id": doc.owner_id,
        "subject_id": doc.subject_id,
        "unit_id": doc.unit_id,
        "folder": doc.folder,
        "original_filename": doc.original_filename,
        "mime_type": doc.mime_type,
        "file_type": doc.file_type,
        "size_bytes": doc.size_bytes,
        "status": doc.status,
        "error_message": doc.error_message,
        "page_count": doc.page_count,
        "extracted_chars": doc.extracted_chars,
        "created_at": doc.created_at,
        "subject_name": subject_name,
    }


def document_payload(db: Session, doc: Document) -> dict:
    subject = db.get(Subject, doc.subject_id) if doc.subject_id else None
    return _document_payload(doc, subject.name if subject else None)


def document_payloads(db: Session, docs: list[Document]) -> list[dict]:
    if not docs:
        return []
    subject_ids = {doc.subject_id for doc in docs if doc.subject_id}
    names = (
        dict(db.execute(select(Subject.id, Subject.name).where(Subject.id.in_(subject_ids))).all())
        if subject_ids
        else {}
    )
    return [_document_payload(doc, names.get(doc.subject_id) if doc.subject_id else None) for doc in docs]


def evaluation_payload(db: Session, submission: AnswerSubmission) -> dict:
    evaluation = db.scalar(
        select(AnswerEvaluation).where(AnswerEvaluation.submission_id == submission.id)
    )
    return {
        "id": submission.id,
        "question_text": submission.question_text,
        "answer_text": submission.answer_text,
        "ai_score": submission.ai_score,
        "max_marks": submission.max_marks,
        "final_score": submission.final_score,
        "status": submission.status,
        "topic": submission.topic,
        "created_at": submission.created_at,
        "evaluation": (
            {
                "criteria": evaluation.criteria,
                "overall_feedback": evaluation.overall_feedback,
                "strengths": evaluation.strengths,
                "improvements": evaluation.improvements,
                "missing_points": evaluation.missing_points,
                "reference_answer": evaluation.reference_answer,
                "model": evaluation.model,
            }
            if evaluation
            else None
        ),
        "teacher_feedback": submission.teacher_feedback,
        "advisory": submission.status != "approved",
    }
