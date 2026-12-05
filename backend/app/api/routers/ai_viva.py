"""Interactive text-based AI viva examination with adaptive questioning."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.core.deps import CurrentUser, DbSession, assert_subject_access
from app.models import Subject, SyllabusUnit, VivaQuestion, VivaResponse, VivaSession
from app.schemas import VivaAnswerRequest, VivaAnswerResponse, VivaSessionOut, VivaStartRequest
from app.services.ai_features import evaluate_viva_answer, viva_question, viva_report
from app.services.rag import subject_context

router = APIRouter(prefix="/ai/viva", tags=["ai-viva"])


def _session_dict(session: VivaSession, question: VivaQuestion | None = None) -> dict:
    return {
        "id": session.id,
        "status": session.status,
        "mode": session.mode,
        "difficulty": session.difficulty,
        "total_questions": session.total_questions,
        "current_index": session.current_index,
        "total_marks": session.total_marks,
        "marks_obtained": round(session.marks_obtained, 1),
        "question": (
            {
                "id": question.id,
                "question": question.question,
                "topic": question.topic,
                "index": question.index,
                "marks": question.marks,
            }
            if question and session.status == "active"
            else None
        ),
        "report": session.report,
    }


def _current_question(db: DbSession, session: VivaSession) -> VivaQuestion | None:
    return db.scalar(
        select(VivaQuestion).where(
            VivaQuestion.session_id == session.id, VivaQuestion.index == session.current_index
        )
    )


@router.post("/start", response_model=VivaSessionOut, status_code=status.HTTP_201_CREATED)
def start_viva(payload: VivaStartRequest, db: DbSession, user: CurrentUser):
    if user.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only students can attend a viva")
    subject = assert_subject_access(db, user, payload.subject_id)
    unit = None
    if payload.unit_id is not None:
        unit = db.get(SyllabusUnit, payload.unit_id)
        if unit is None or unit.subject_id != subject.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unit does not belong to this subject")
    context = subject_context(db, subject.id, [unit.id] if unit else None)
    generated = viva_question(
        db,
        user,
        subject_name=subject.name,
        unit_title=unit.title if unit else None,
        mode=payload.mode,
        difficulty=payload.difficulty,
        index=1,
        total=payload.num_questions,
        previous=[],
        context=context,
    )
    session = VivaSession(
        student_id=user.id,
        subject_id=subject.id,
        unit_id=unit.id if unit else None,
        mode=payload.mode,
        difficulty=payload.difficulty,
        total_questions=payload.num_questions,
        duration_minutes=payload.duration_minutes,
        total_marks=payload.num_questions * 10,
        current_index=1,
        status="active",
    )
    db.add(session)
    db.flush()
    question = VivaQuestion(
        session_id=session.id,
        index=1,
        question=generated["question"],
        topic=generated["topic"],
        expected_points=generated["expected_points"],
        marks=10,
    )
    db.add(question)
    db.commit()
    db.refresh(session)
    db.refresh(question)
    result = _session_dict(session, question)
    result["examiner_intro"] = (
        f"Good day. I am your EduMind examiner for {subject.name}"
        + (f", Unit {unit.number}: {unit.title}" if unit else "")
        + f". This is a {payload.mode} viva with {payload.num_questions} questions. "
        "Answer in your own words. I will not reveal the correct answer until you submit. Let us begin."
    )
    return result


@router.get("/sessions")
def list_sessions(db: DbSession, user: CurrentUser):
    stmt = select(VivaSession)
    if user.role == "student":
        stmt = stmt.where(VivaSession.student_id == user.id)
    sessions = db.scalars(stmt.order_by(VivaSession.id.desc()).limit(40)).all()
    subject_ids = {s.subject_id for s in sessions}
    subjects = {s.id: s for s in db.scalars(select(Subject).where(Subject.id.in_(subject_ids))).all()} if subject_ids else {}
    return [
        {
            **_session_dict(s),
            "subject_name": subjects[s.subject_id].name if s.subject_id in subjects else "Subject",
            "started_at": s.started_at,
            "finished_at": s.finished_at,
        }
        for s in sessions
    ]


@router.get("/{session_id}")
def get_session(session_id: int, db: DbSession, user: CurrentUser):
    session = db.get(VivaSession, session_id)
    if session is None or (user.role == "student" and session.student_id != user.id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Viva session not found")
    if user.role == "teacher":
        subject = db.get(Subject, session.subject_id)
        if subject is None or subject.teacher_id != user.id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your student")
    questions = db.scalars(
        select(VivaQuestion)
        .where(VivaQuestion.session_id == session.id)
        .order_by(VivaQuestion.index)
    ).all()
    details = []
    for question in questions:
        response = db.scalar(select(VivaResponse).where(VivaResponse.viva_question_id == question.id))
        details.append(
            {
                "id": question.id,
                "index": question.index,
                "question": question.question,
                "topic": question.topic,
                "marks": question.marks,
                "answer": response.answer if response else None,
                "marks_awarded": response.marks_awarded if response else None,
                "evaluation": response.evaluation if response else None,
            }
        )
    result = _session_dict(session, _current_question(db, session))
    result["questions"] = details
    return result


@router.post("/answer", response_model=VivaAnswerResponse)
def answer_viva(payload: VivaAnswerRequest, db: DbSession, user: CurrentUser):
    session = db.get(VivaSession, payload.session_id)
    if session is None or session.student_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Viva session not found")
    if session.status != "active":
        raise HTTPException(status.HTTP_409_CONFLICT, "This viva has already finished")
    question = _current_question(db, session)
    if question is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "No active question in this session")
    existing = db.scalar(select(VivaResponse).where(VivaResponse.viva_question_id == question.id))
    if existing is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This question has already been answered")
    subject = db.get(Subject, session.subject_id)
    if subject is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subject not found")

    evaluation = evaluate_viva_answer(
        db,
        user,
        question=question.question,
        expected_points=question.expected_points or [],
        answer=payload.answer,
        subject_name=subject.name,
    )
    response = VivaResponse(
        viva_question_id=question.id,
        answer=payload.answer,
        evaluation=evaluation,
        marks_awarded=evaluation["marks_awarded"],
        max_marks=10,
    )
    db.add(response)
    session.marks_obtained = round(session.marks_obtained + evaluation["marks_awarded"], 2)

    if session.current_index >= session.total_questions:
        _complete_session(db, user, session, subject)
        db.commit()
        db.refresh(session)
        return {"session": _session_dict(session), "evaluation": evaluation}

    previous = []
    for past in db.scalars(
        select(VivaQuestion)
        .where(VivaQuestion.session_id == session.id)
        .order_by(VivaQuestion.index)
    ).all():
        past_response = db.scalar(select(VivaResponse).where(VivaResponse.viva_question_id == past.id))
        previous.append({"q": past.question, "a": past_response.answer if past_response else ""})
    previous.append({"q": question.question, "a": payload.answer})

    unit = db.get(SyllabusUnit, session.unit_id) if session.unit_id else None
    generated = viva_question(
        db,
        user,
        subject_name=subject.name,
        unit_title=unit.title if unit else None,
        mode=session.mode,
        difficulty=session.difficulty,
        index=session.current_index + 1,
        total=session.total_questions,
        previous=previous,
        context=subject_context(db, subject.id, [unit.id] if unit else None),
    )
    next_question = VivaQuestion(
        session_id=session.id,
        index=session.current_index + 1,
        question=generated["question"],
        topic=generated["topic"],
        expected_points=generated["expected_points"],
        marks=10,
    )
    db.add(next_question)
    session.current_index += 1
    db.commit()
    db.refresh(session)
    db.refresh(next_question)
    return {
        "session": _session_dict(session, next_question),
        "evaluation": evaluation,
    }


@router.post("/{session_id}/finish", response_model=VivaSessionOut)
def finish_viva(session_id: int, db: DbSession, user: CurrentUser):
    session = db.get(VivaSession, session_id)
    if session is None or session.student_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Viva session not found")
    if session.status == "completed":
        return _session_dict(session)
    subject = db.get(Subject, session.subject_id)
    if subject is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subject not found")
    _complete_session(db, user, session, subject)
    db.commit()
    db.refresh(session)
    return _session_dict(session)


def _complete_session(db: DbSession, user, session: VivaSession, subject: Subject) -> None:
    questions = db.scalars(
        select(VivaQuestion)
        .where(VivaQuestion.session_id == session.id)
        .order_by(VivaQuestion.index)
    ).all()
    transcript = []
    accurate = 0
    for question in questions:
        response = db.scalar(select(VivaResponse).where(VivaResponse.viva_question_id == question.id))
        if response is None:
            continue
        evaluation = response.evaluation or {}
        if response.marks_awarded >= 6:
            accurate += 1
        transcript.append(
            {
                "question": question.question,
                "answer": response.answer,
                "marks": response.marks_awarded,
                "feedback": evaluation.get("feedback"),
                "missing_points": evaluation.get("missing_points", []),
                "criteria": evaluation.get("criteria", {}),
            }
        )
    answered = len(transcript)
    accuracy = (100 * session.marks_obtained / session.total_marks) if session.total_marks else 0
    try:
        report = viva_report(
            db,
            user,
            subject_name=subject.name,
            transcript=transcript,
            accuracy=accuracy,
            marks=session.marks_obtained,
            total=session.total_marks,
        )
    except HTTPException:
        # Preserve the student's session with a data-derived report if the final AI call fails.
        report = {
            "overall_summary": (
                f"You answered {answered} of {session.total_questions} questions and scored "
                f"{session.marks_obtained:.1f}/{session.total_marks:.1f}. Review the missing points below."
            ),
            "strengths": [],
            "weak_topics": sorted({q.topic for q in questions if q.topic})[:5],
            "common_mistakes": [],
            "suggestions": ["Revise the topics where you lost marks and attempt another viva."],
            "recommended_revision": sorted({q.topic for q in questions if q.topic})[:5],
            "recommended_practice": ["Retake this viva in university mode."],
            "examiner_remarks": "Report generated from recorded evaluations.",
        }
        report["marks_obtained"] = round(session.marks_obtained, 1)
        report["total_marks"] = round(session.total_marks, 1)
        report["accuracy_percentage"] = round(accuracy, 1)
    report["answered_questions"] = answered
    report["total_questions"] = session.total_questions
    session.report = report
    session.status = "completed"
    session.finished_at = datetime.now(timezone.utc)
