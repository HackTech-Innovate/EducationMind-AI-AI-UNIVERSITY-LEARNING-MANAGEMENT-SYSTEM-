"""Question papers, practice quizzes and descriptive answer evaluation."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import or_, select

from app.core.deps import (
    CurrentUser,
    DbSession,
    assert_subject_access,
    is_teacher_of,
    record_audit,
    require_roles,
)
from app.models import (
    AnswerEvaluation,
    AnswerSubmission,
    Question,
    QuestionPaper,
    Quiz,
    QuizAttempt,
    QuizResponse,
    Subject,
    SyllabusUnit,
    User,
    VivaSession,
)
from app.schemas import (
    EvaluateAnswerRequest,
    PaperOut,
    PaperRequest,
    QuestionOut,
    QuestionUpdate,
    QuizOut,
    QuizRequest,
    QuizResult,
    QuizSubmitRequest,
    TeacherReviewRequest,
)
from app.services.ai_features import (
    evaluate_descriptive_answer,
    generate_paper,
    generate_quiz,
)
from app.services.analytics import record_topic_mastery
from app.services.exports import markdown_to_docx, markdown_to_pdf
from app.services.rag import build_context, retrieve_chunks, subject_context
from app.services.serializers import evaluation_payload

router = APIRouter(prefix="/ai", tags=["ai-exams"])


def _unit_map(db: DbSession, subject_id: int) -> dict[int, SyllabusUnit]:
    units = db.scalars(select(SyllabusUnit).where(SyllabusUnit.subject_id == subject_id)).all()
    return {unit.number: unit for unit in units}


def _paper_access(db, user: User, paper: QuestionPaper) -> None:
    if user.role == "admin" or paper.owner_id == user.id:
        return
    if user.role == "teacher":
        subject = db.get(Subject, paper.subject_id)
        if subject and subject.teacher_id == user.id:
            return
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Question paper not found")


def _paper_dict(paper: QuestionPaper) -> dict:
    return {
        "id": paper.id,
        "subject_id": paper.subject_id,
        "title": paper.title,
        "total_marks": paper.total_marks,
        "duration_minutes": paper.duration_minutes,
        "difficulty": paper.difficulty,
        "instructions": paper.instructions,
        "status": paper.status,
        "is_published": paper.is_published,
        "created_at": paper.created_at,
        "questions": paper.questions,
    }


def _reconcile_marks(questions: list[dict], total_marks: int) -> None:
    """Force difficulty/mark blueprint to exactly match the requested total."""
    if not questions:
        return
    current = sum(q["marks"] for q in questions)
    if current == total_marks:
        return
    if current <= 0:
        base = max(1, total_marks // len(questions))
        for q in questions:
            q["marks"] = base
    else:
        for q in questions:
            q["marks"] = max(1, round(q["marks"] * total_marks / current))
    difference = total_marks - sum(q["marks"] for q in questions)
    index = len(questions) - 1
    while difference != 0 and index >= 0:
        if difference > 0:
            questions[index]["marks"] += 1
            difference -= 1
        elif questions[index]["marks"] > 1:
            questions[index]["marks"] -= 1
            difference += 1
        else:
            index -= 1
        if index < 0 and difference != 0:
            index = len(questions) - 1


@router.post("/generate-paper", response_model=PaperOut, status_code=status.HTTP_201_CREATED)
def create_paper(payload: PaperRequest, db: DbSession, user: CurrentUser, request: Request):
    subject = assert_subject_access(db, user, payload.subject_id)
    if user.role == "student" and subject.created_by != user.id:
        # Students may generate practice papers from enrolled subjects; this is allowed.
        pass
    units = []
    if payload.unit_ids:
        units = db.scalars(
            select(SyllabusUnit).where(
                SyllabusUnit.subject_id == subject.id, SyllabusUnit.id.in_(payload.unit_ids)
            )
        ).all()
        if not units:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "None of the selected units belong to this subject")

    context = subject_context(db, subject.id, payload.unit_ids or None)
    retrieved = retrieve_chunks(
        db,
        user,
        query=f"{subject.name} exam questions {' '.join(u.title for u in units)}",
        subject_id=subject.id,
        unit_ids=[u.id for u in units] if units else None,
        top_k=8,
    )
    generated = generate_paper(
        db,
        user,
        subject_name=subject.name,
        total_marks=payload.total_marks,
        duration_minutes=payload.duration_minutes,
        difficulty=payload.difficulty,
        question_types=payload.question_types,
        num_questions=payload.num_questions,
        exam_pattern=payload.exam_pattern or payload.instructions,
        context=context,
        material_context=build_context(retrieved),
    )
    _reconcile_marks(generated["questions"], payload.total_marks)
    unit_by_number = _unit_map(db, subject.id)
    paper = QuestionPaper(
        owner_id=user.id,
        subject_id=subject.id,
        title=payload.title or generated["title"],
        total_marks=payload.total_marks,
        duration_minutes=payload.duration_minutes,
        difficulty=payload.difficulty,
        instructions=generated["instructions"]
        or "Answer all questions. Marks are indicated against each question.",
        status="draft",
    )
    db.add(paper)
    db.flush()
    for item in generated["questions"]:
        unit = unit_by_number.get(item.get("unit_number") or 0)
        db.add(
            Question(
                paper_id=paper.id,
                subject_id=subject.id,
                unit_id=unit.id if unit else (units[0].id if units else None),
                text=item["text"],
                question_type=item["type"],
                difficulty=item["difficulty"],
                marks=item["marks"],
                options=item.get("options"),
                correct_answer=item.get("correct_answer") if payload.include_answers else item.get("correct_answer"),
                explanation=item.get("explanation"),
                expected_answer=item.get("expected_answer"),
            )
        )
    record_audit(db, user, "ai.paper.generate", "paper", paper.id, {"subject_id": subject.id}, request)
    db.commit()
    db.refresh(paper)
    return _paper_dict(paper)


@router.get("/papers", response_model=list[PaperOut])
def list_papers(db: DbSession, user: CurrentUser, subject_id: int | None = None):
    if user.role == "student":
        stmt = select(QuestionPaper).where(QuestionPaper.owner_id == user.id)
    elif user.role == "teacher":
        taught = select(Subject.id).where(Subject.teacher_id == user.id)
        stmt = select(QuestionPaper).where(
            or_(QuestionPaper.owner_id == user.id, QuestionPaper.subject_id.in_(taught))
        )
    else:
        stmt = select(QuestionPaper)
    if subject_id:
        stmt = stmt.where(QuestionPaper.subject_id == subject_id)
    papers = db.scalars(stmt.order_by(QuestionPaper.id.desc())).all()
    return [_paper_dict(p) for p in papers]


@router.get("/papers/{paper_id}", response_model=PaperOut)
def get_paper(paper_id: int, db: DbSession, user: CurrentUser):
    paper = db.get(QuestionPaper, paper_id)
    if paper is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question paper not found")
    _paper_access(db, user, paper)
    return _paper_dict(paper)


@router.patch("/papers/{paper_id}", response_model=PaperOut)
def update_paper(paper_id: int, payload: dict, db: DbSession, user: CurrentUser):
    paper = db.get(QuestionPaper, paper_id)
    if paper is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question paper not found")
    _paper_access(db, user, paper)
    if isinstance(payload.get("title"), str) and payload["title"].strip():
        paper.title = payload["title"].strip()[:240]
    if isinstance(payload.get("instructions"), str):
        paper.instructions = payload["instructions"][:4000]
    if isinstance(payload.get("is_published"), bool):
        paper.is_published = payload["is_published"]
        paper.status = "published" if payload["is_published"] else "draft"
    db.commit()
    db.refresh(paper)
    return _paper_dict(paper)


@router.patch("/papers/{paper_id}/questions/{question_id}", response_model=QuestionOut)
def update_question(
    paper_id: int, question_id: int, payload: QuestionUpdate, db: DbSession, user: CurrentUser
):
    paper = db.get(QuestionPaper, paper_id)
    if paper is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question paper not found")
    _paper_access(db, user, paper)
    question = db.get(Question, question_id)
    if question is None or question.paper_id != paper.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(question, key, value)
    paper.total_marks = sum(q.marks for q in paper.questions)
    db.commit()
    db.refresh(question)
    return question


@router.delete("/papers/{paper_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_paper(paper_id: int, db: DbSession, user: CurrentUser):
    paper = db.get(QuestionPaper, paper_id)
    if paper is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question paper not found")
    _paper_access(db, user, paper)
    db.delete(paper)
    db.commit()
    return None


@router.get("/papers/{paper_id}/export")
def export_paper(
    paper_id: int, db: DbSession, user: CurrentUser, format: str = "pdf", answers: bool = True
):
    paper = db.get(QuestionPaper, paper_id)
    if paper is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question paper not found")
    _paper_access(db, user, paper)
    if format not in ("pdf", "docx"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "format must be pdf or docx")
    lines = [
        f"**Total marks:** {paper.total_marks}",
        f"**Duration:** {paper.duration_minutes} minutes",
        "",
        paper.instructions or "",
        "",
        "## Questions",
    ]
    for index, question in enumerate(paper.questions, start=1):
        lines.append(
            f"**Q{index}.** {question.text}  \n*[{question.question_type.replace('_', ' ').title()} • {question.marks} marks • {question.difficulty}]*"
        )
        if question.options:
            for option_index, option in enumerate(question.options):
                lines.append(f"   {chr(65 + option_index)}. {option}")
        lines.append("")
    if answers:
        lines.append("## Answer key & marking scheme")
        for index, question in enumerate(paper.questions, start=1):
            answer = question.expected_answer or question.correct_answer or "See marking guide."
            lines.append(f"**Q{index}.** {answer}")
            if question.explanation:
                lines.append(f"_{question.explanation}_")
            lines.append("")
    markdown = "\n".join(lines)
    subtitle = f"EduMind AI • {paper.total_marks} marks • {paper.duration_minutes} minutes"
    buffer = (
        markdown_to_pdf(paper.title, markdown, subtitle)
        if format == "pdf"
        else markdown_to_docx(paper.title, markdown, subtitle)
    )
    media = "application/pdf" if format == "pdf" else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    return StreamingResponse(
        buffer,
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="question-paper-{paper.id}.{format}"'},
    )


# ── Quizzes ──────────────────────────────────────────────────────────────────


def _quiz_dict(quiz: Quiz) -> dict:
    return {
        "id": quiz.id,
        "title": quiz.title,
        "subject_id": quiz.subject_id,
        "unit_id": quiz.unit_id,
        "difficulty": quiz.difficulty,
        "created_at": quiz.created_at,
        "questions": [
            {
                "id": q.id,
                "text": q.text,
                "question_type": q.question_type,
                "difficulty": q.difficulty,
                "marks": q.marks,
                "options": q.options,
            }
            for q in quiz.questions
        ],
    }


@router.post("/generate-quiz", response_model=QuizOut, status_code=status.HTTP_201_CREATED)
def create_quiz(payload: QuizRequest, db: DbSession, user: CurrentUser):
    subject = assert_subject_access(db, user, payload.subject_id)
    unit = None
    if payload.unit_id is not None:
        unit = db.get(SyllabusUnit, payload.unit_id)
        if unit is None or unit.subject_id != subject.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unit does not belong to this subject")
    retrieved = retrieve_chunks(
        db,
        user,
        query=f"{subject.name} {unit.title if unit else ''} practice quiz concepts",
        subject_id=subject.id,
        unit_ids=[unit.id] if unit else None,
        top_k=8,
    )
    generated = generate_quiz(
        db,
        user,
        subject_name=subject.name,
        num_questions=payload.num_questions,
        difficulty=payload.difficulty,
        context=subject_context(db, subject.id, [unit.id] if unit else None),
        material_context=build_context(retrieved),
    )
    quiz = Quiz(
        subject_id=subject.id,
        unit_id=unit.id if unit else None,
        created_by=user.id,
        title=generated["title"],
        difficulty=payload.difficulty,
    )
    db.add(quiz)
    db.flush()
    for item in generated["questions"]:
        db.add(
            Question(
                quiz_id=quiz.id,
                subject_id=subject.id,
                unit_id=unit.id if unit else None,
                text=item["text"],
                question_type=item["type"],
                difficulty=item["difficulty"],
                marks=item["marks"],
                options=item["options"],
                correct_answer=item["correct_answer"],
                explanation=item["explanation"],
            )
        )
    db.commit()
    db.refresh(quiz)
    return _quiz_dict(quiz)


@router.get("/quizzes", response_model=list[QuizOut])
def list_quizzes(db: DbSession, user: CurrentUser, subject_id: int | None = None):
    stmt = select(Quiz)
    if user.role == "teacher":
        stmt = stmt.where(Quiz.created_by == user.id)
    if subject_id:
        assert_subject_access(db, user, subject_id)
        stmt = stmt.where(Quiz.subject_id == subject_id)
    quizzes = db.scalars(stmt.order_by(Quiz.id.desc()).limit(50)).all()
    return [_quiz_dict(q) for q in quizzes]


@router.get("/quizzes/{quiz_id}", response_model=QuizOut)
def get_quiz(quiz_id: int, db: DbSession, user: CurrentUser):
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz not found")
    if quiz.subject_id:
        assert_subject_access(db, user, quiz.subject_id)
    return _quiz_dict(quiz)


@router.post("/quizzes/{quiz_id}/submit", response_model=QuizResult)
def submit_quiz(quiz_id: int, payload: QuizSubmitRequest, db: DbSession, user: CurrentUser):
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz not found")
    if user.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only students can attempt quizzes")
    if quiz.subject_id:
        assert_subject_access(db, user, quiz.subject_id)
    attempt = QuizAttempt(quiz_id=quiz.id, student_id=user.id, total=0, score=0)
    db.add(attempt)
    db.flush()
    score = 0.0
    total = 0.0
    correct_count = 0
    responses = []
    unit = db.get(SyllabusUnit, quiz.unit_id) if quiz.unit_id else None
    topic = unit.title if unit else quiz.title
    for question in quiz.questions:
        total += question.marks
        answer = (payload.answers.get(question.id) or payload.answers.get(str(question.id)) or "").strip()
        is_correct = answer.lower() == (question.correct_answer or "").strip().lower() and bool(answer)
        awarded = question.marks if is_correct else 0
        score += awarded
        correct_count += 1 if is_correct else 0
        db.add(
            QuizResponse(
                attempt_id=attempt.id,
                question_id=question.id,
                answer=answer,
                is_correct=is_correct,
                awarded_marks=awarded,
            )
        )
        responses.append(
            {
                "question_id": question.id,
                "question": question.text,
                "your_answer": answer,
                "correct_answer": question.correct_answer,
                "is_correct": is_correct,
                "explanation": question.explanation,
                "marks": question.marks,
            }
        )
    attempt.score = score
    attempt.total = total
    attempt.completed_at = datetime.now(timezone.utc)
    percentage = (100 * score / total) if total else 0
    if quiz.subject_id:
        record_topic_mastery(
            db,
            user.id,
            quiz.subject_id,
            topic,
            percentage,
            percentage >= 60,
        )
    db.commit()
    return {
        "attempt_id": attempt.id,
        "score": score,
        "total": total,
        "percentage": round(percentage, 1),
        "correct": correct_count,
        "incorrect": len(responses) - correct_count,
        "responses": responses,
    }


# ── Descriptive evaluation ───────────────────────────────────────────────────


def _evaluation_payload(db, submission: AnswerSubmission) -> dict:
    return evaluation_payload(db, submission)


@router.post("/evaluate-answer")
def evaluate_answer(payload: EvaluateAnswerRequest, db: DbSession, user: CurrentUser):
    subject = assert_subject_access(db, user, payload.subject_id)
    result = evaluate_descriptive_answer(
        db,
        user,
        subject_name=subject.name,
        question=payload.question_text,
        answer=payload.answer_text,
        expected_answer=payload.expected_answer,
        max_marks=payload.max_marks,
        rubric=payload.rubric,
        topic=payload.topic,
    )
    submission = AnswerSubmission(
        student_id=user.id,
        subject_id=subject.id,
        question_text=payload.question_text,
        answer_text=payload.answer_text,
        expected_answer=payload.expected_answer,
        rubric=payload.rubric,
        topic=payload.topic,
        ai_score=result["total_score"],
        max_marks=payload.max_marks,
        status="ai_reviewed",
    )
    db.add(submission)
    db.flush()
    db.add(
        AnswerEvaluation(
            submission_id=submission.id,
            criteria=result.get("criteria", []),
            overall_feedback=result.get("overall_feedback", ""),
            strengths=result.get("strengths", []),
            improvements=result.get("improvements", []),
            missing_points=result.get("missing_points", []),
            reference_answer=result.get("reference_answer"),
            model=None,
        )
    )
    if payload.topic:
        record_topic_mastery(
            db,
            user.id,
            subject.id,
            payload.topic,
            100 * result["total_score"] / payload.max_marks,
            result["total_score"] >= 0.6 * payload.max_marks,
        )
    db.commit()
    db.refresh(submission)
    return _evaluation_payload(db, submission)


@router.get("/evaluations")
def list_evaluations(
    db: DbSession,
    user: CurrentUser,
    subject_id: int | None = None,
    pending_only: bool = Query(default=False),
):
    stmt = select(AnswerSubmission)
    if user.role == "student":
        stmt = stmt.where(AnswerSubmission.student_id == user.id)
    else:
        taught = select(Subject.id).where(Subject.teacher_id == user.id)
        stmt = stmt.where(
            or_(AnswerSubmission.subject_id.in_(taught), AnswerSubmission.student_id == user.id)
        )
    if subject_id:
        stmt = stmt.where(AnswerSubmission.subject_id == subject_id)
    if pending_only:
        stmt = stmt.where(AnswerSubmission.status != "approved")
    submissions = db.scalars(stmt.order_by(AnswerSubmission.id.desc()).limit(100)).all()
    return [_evaluation_payload(db, s) for s in submissions]


@router.post("/evaluations/{submission_id}/review")
def review_evaluation(
    submission_id: int,
    payload: TeacherReviewRequest,
    db: DbSession,
    user: CurrentUser,
    request: Request,
):
    if user.role not in ("teacher", "admin"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only teachers can review AI evaluations")
    submission = db.get(AnswerSubmission, submission_id)
    if submission is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Submission not found")
    subject = db.get(Subject, submission.subject_id)
    if user.role != "admin" and not is_teacher_of(db, user, subject):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not teach this subject")
    if payload.final_score > submission.max_marks:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Final score exceeds maximum marks")
    submission.final_score = payload.final_score
    submission.teacher_id = user.id
    submission.teacher_feedback = payload.feedback
    submission.reviewed_at = datetime.now(timezone.utc)
    submission.status = "approved" if payload.publish else "reviewed"
    record_audit(db, user, "evaluation.review", "answer_submission", submission.id, request=request)
    if payload.publish:
        record_topic_mastery(
            db,
            submission.student_id,
            submission.subject_id,
            submission.topic or "Descriptive answer",
            100 * payload.final_score / submission.max_marks,
            payload.final_score >= 0.6 * submission.max_marks,
        )
    db.commit()
    db.refresh(submission)
    return _evaluation_payload(db, submission)
