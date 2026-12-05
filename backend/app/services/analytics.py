"""Analytics computed from real assessment and activity records (no dummy metrics)."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import visible_document_filter
from app.models import (
    AIUsageLog,
    AnswerEvaluation,
    AnswerSubmission,
    Assignment,
    AssignmentSubmission,
    AuditLog,
    Document,
    GeneratedNote,
    Question,
    Quiz,
    QuizAttempt,
    StudyPlan,
    StudyPlanTask,
    StudentTopicMastery,
    Subject,
    SubjectEnrollment,
    User,
    VivaSession,
)

WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _ts(value: datetime | None) -> float:
    if value is None:
        return 0.0
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.timestamp()


def accessible_subjects(db: Session, user: User) -> list[Subject]:
    stmt = select(Subject).where(Subject.is_active.is_(True))
    if user.role == "student":
        ids = select(SubjectEnrollment.subject_id).where(
            SubjectEnrollment.student_id == user.id, SubjectEnrollment.status == "active"
        )
        stmt = stmt.where((Subject.id.in_(ids)) | (Subject.created_by == user.id))
    elif user.role == "teacher":
        stmt = stmt.where(Subject.teacher_id == user.id)
    return list(db.scalars(stmt.order_by(Subject.semester, Subject.name)).all())


def _student_ids_for_teacher(db: Session, teacher_id: int) -> list[int]:
    subject_ids = select(Subject.id).where(Subject.teacher_id == teacher_id)
    return list(
        db.scalars(
            select(SubjectEnrollment.student_id)
            .where(SubjectEnrollment.subject_id.in_(subject_ids), SubjectEnrollment.status == "active")
            .distinct()
        ).all()
    )


def _performance_records(db: Session, student_id: int) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    attempts = db.execute(
        select(QuizAttempt, Quiz).join(Quiz, QuizAttempt.quiz_id == Quiz.id).where(
            QuizAttempt.student_id == student_id, QuizAttempt.total > 0
        )
    ).all()
    for attempt, quiz in attempts:
        records.append(
            {
                "date": attempt.completed_at or attempt.created_at,
                "percentage": round(100 * attempt.score / attempt.total, 1),
                "source": "Quiz",
                "label": quiz.title,
                "subject_id": quiz.subject_id,
                "href": "/exams",
            }
        )
    vivas = db.scalars(
        select(VivaSession).where(
            VivaSession.student_id == student_id,
            VivaSession.status == "completed",
            VivaSession.total_marks > 0,
        )
    ).all()
    for viva in vivas:
        records.append(
            {
                "date": viva.finished_at or viva.updated_at,
                "percentage": round(100 * viva.marks_obtained / viva.total_marks, 1),
                "source": "Viva",
                "label": f"Viva — {viva.mode.title()}",
                "subject_id": viva.subject_id,
                "href": "/viva",
            }
        )
    answers = db.execute(
        select(AnswerSubmission, AnswerEvaluation)
        .outerjoin(AnswerEvaluation, AnswerEvaluation.submission_id == AnswerSubmission.id)
        .where(AnswerSubmission.student_id == student_id, AnswerSubmission.max_marks > 0)
    ).all()
    for sub, evaluation in answers:
        score = sub.final_score if sub.final_score is not None else sub.ai_score
        if score is None:
            continue
        records.append(
            {
                "date": sub.updated_at,
                "percentage": round(100 * score / sub.max_marks, 1),
                "source": "Answer",
                "label": (sub.topic or "Descriptive answer")[:80],
                "subject_id": sub.subject_id,
                "href": "/evaluation",
            }
        )
    graded = db.execute(
        select(AssignmentSubmission, Assignment)
        .join(Assignment, AssignmentSubmission.assignment_id == Assignment.id)
        .where(
            AssignmentSubmission.student_id == student_id,
            AssignmentSubmission.marks.is_not(None),
            Assignment.max_marks > 0,
        )
    ).all()
    for submission, assignment in graded:
        records.append(
            {
                "date": submission.graded_at or submission.updated_at,
                "percentage": round(100 * (submission.marks or 0) / assignment.max_marks, 1),
                "source": "Assignment",
                "label": assignment.title,
                "subject_id": assignment.subject_id,
                "href": "/assignments",
            }
        )
    records.sort(key=lambda item: _ts(item["date"]))
    return records


def _streak(db: Session, student_id: int) -> int:
    days = db.scalars(
        select(func.date(StudyPlanTask.completed_at))
        .join(StudyPlan, StudyPlanTask.plan_id == StudyPlan.id)
        .where(StudyPlan.student_id == student_id, StudyPlanTask.completed.is_(True))
        .distinct()
    ).all()
    dates = set()
    for day in days:
        if isinstance(day, str):
            try:
                dates.add(date.fromisoformat(day[:10]))
            except ValueError:
                pass
        elif isinstance(day, (date, datetime)):
            dates.add(day if isinstance(day, date) else day.date())
    if not dates:
        return 0
    today = date.today()
    cursor = today if today in dates else today - timedelta(days=1)
    if cursor not in dates:
        return 0
    streak = 0
    while cursor in dates:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def _weekly_activity(db: Session, student_id: int) -> list[dict[str, Any]]:
    start = date.today() - timedelta(days=6)
    rows = db.execute(
        select(StudyPlanTask.scheduled_date, func.coalesce(func.sum(StudyPlanTask.duration_minutes), 0), func.count())
        .join(StudyPlan, StudyPlanTask.plan_id == StudyPlan.id)
        .where(
            StudyPlan.student_id == student_id,
            StudyPlanTask.completed.is_(True),
            StudyPlanTask.scheduled_date >= start,
        )
        .group_by(StudyPlanTask.scheduled_date)
    ).all()
    by_day = {str(day): (int(minutes), int(count)) for day, minutes, count in rows}
    output = []
    for offset in range(7):
        day = start + timedelta(days=offset)
        minutes, count = by_day.get(day.isoformat(), (0, 0))
        output.append(
            {
                "day": WEEKDAYS[day.weekday()],
                "date": day.isoformat(),
                "minutes": minutes,
                "hours": round(minutes / 60, 1),
                "sessions": count,
            }
        )
    return output


def _weak_topics(db: Session, student_id: int) -> list[dict[str, Any]]:
    rows = db.scalars(
        select(StudentTopicMastery).where(StudentTopicMastery.student_id == student_id)
    ).all()
    subjects = {s.id: s for s in db.scalars(select(Subject)).all()}
    topics = []
    for row in rows:
        status = "needs_more_evidence" if row.evidence_count < 2 else (
            "strong" if row.mastery >= 75 else "developing" if row.mastery >= 55 else "weak"
        )
        subject = subjects.get(row.subject_id)
        topics.append(
            {
                "id": row.id,
                "topic": row.topic,
                "subject_id": row.subject_id,
                "subject_name": subject.name if subject else "Subject",
                "subject_code": subject.code if subject else "",
                "mastery": round(row.mastery, 1),
                "evidence_count": row.evidence_count,
                "correct_count": row.correct_count,
                "status": status,
                "last_assessed_at": row.last_assessed_at,
                "common_mistakes": [],
                "recommended_practice": [
                    f"Re-read the notes for {row.topic}",
                    f"Attempt 5 practice questions on {row.topic}",
                ],
            }
        )
    topics.sort(key=lambda item: (item["evidence_count"] < 2, item["mastery"]))
    return topics


def _subject_performance(
    db: Session, student_id: int, subjects: list[Subject], records: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    by_subject: dict[int, list[float]] = defaultdict(list)
    for record in records:
        if record["subject_id"]:
            by_subject[record["subject_id"]].append(record["percentage"])
    mastery_rows = db.scalars(
        select(StudentTopicMastery).where(StudentTopicMastery.student_id == student_id)
    ).all()
    mastery_by_subject: dict[int, list[float]] = defaultdict(list)
    for row in mastery_rows:
        if row.evidence_count >= 1:
            mastery_by_subject[row.subject_id].append(row.mastery)
    material_counts = dict(
        db.execute(
            select(Document.subject_id, func.count())
            .where(Document.status == "ready", Document.subject_id.is_not(None))
            .group_by(Document.subject_id)
        ).all()
    )
    completed_by_subject = dict(
        db.execute(
            select(StudyPlanTask.subject_id, func.count())
            .join(StudyPlan, StudyPlanTask.plan_id == StudyPlan.id)
            .where(StudyPlan.student_id == student_id, StudyPlanTask.completed.is_(True))
            .group_by(StudyPlanTask.subject_id)
        ).all()
    )
    result = []
    for subject in subjects:
        scores = by_subject.get(subject.id, [])
        mastery = mastery_by_subject.get(subject.id, [])
        performance = round(sum(scores) / len(scores), 1) if scores else None
        mastery_avg = round(sum(mastery) / len(mastery), 1) if mastery else None
        progress = mastery_avg if mastery_avg is not None else performance if performance is not None else 0
        result.append(
            {
                "subject_id": subject.id,
                "name": subject.name,
                "code": subject.code,
                "color": subject.color,
                "performance": performance,
                "mastery": mastery_avg,
                "progress": progress,
                "materials": int(material_counts.get(subject.id, 0) or 0),
                "completed_tasks": int(completed_by_subject.get(subject.id, 0) or 0),
                "assessments": len(scores),
                "evidence": "assessment" if scores else "none",
            }
        )
    return result


def _recommendations(
    subjects: list[dict[str, Any]], weak: list[dict[str, Any]], upcoming: list[dict[str, Any]], streak: int
) -> list[dict[str, Any]]:
    recs: list[dict[str, Any]] = []
    weak_evidenced = [t for t in weak if t["status"] == "weak"]
    for topic in weak_evidenced[:2]:
        recs.append(
            {
                "title": f"Revise {topic['topic']}",
                "detail": f"Mastery is {topic['mastery']}% across {topic['evidence_count']} assessments in {topic['subject_code']}.",
                "action": "Open weak topics",
                "href": "/analytics",
                "priority": "high",
            }
        )
    for item in upcoming[:2]:
        recs.append(
            {
                "title": f"Prepare for {item['title']}",
                "detail": f"Due {item['date']}" + (f" • {item['subject']}" if item.get("subject") else ""),
                "action": "Open planner",
                "href": "/planner",
                "priority": "medium",
            }
        )
    if not weak_evidenced and subjects:
        with_data = [s for s in subjects if s["performance"] is not None]
        if with_data:
            best = max(with_data, key=lambda s: s["performance"] or 0)
            recs.append(
                {
                    "title": f"Keep momentum in {best['code']}",
                    "detail": f"Your average in this subject is {best['performance']}%.",
                    "action": "Practice quiz",
                    "href": "/exams",
                    "priority": "low",
                }
            )
        else:
            recs.append(
                {
                    "title": "Take your first practice quiz",
                    "detail": "Assessments unlock topic mastery insights. Generate a quiz from any subject.",
                    "action": "Generate quiz",
                    "href": "/exams",
                    "priority": "medium",
                }
            )
    if streak == 0:
        recs.append(
            {
                "title": "Start a study streak",
                "detail": "Complete one scheduled task today to begin tracking consistency.",
                "action": "Open planner",
                "href": "/planner",
                "priority": "low",
            }
        )
    return recs[:4]


def student_dashboard(db: Session, student: User) -> dict[str, Any]:
    subjects = accessible_subjects(db, student)
    records = _performance_records(db, student.id)
    scores = [r["percentage"] for r in records]
    materials_stmt = select(func.count(Document.id)).where(Document.status == "ready")
    visibility = visible_document_filter(student)
    if visibility is not None:
        materials_stmt = materials_stmt.where(visibility)
    material_count = int(db.scalar(materials_stmt) or 0)
    completed_tasks = int(
        db.scalar(
            select(func.count(StudyPlanTask.id))
            .join(StudyPlan, StudyPlanTask.plan_id == StudyPlan.id)
            .where(StudyPlan.student_id == student.id, StudyPlanTask.completed.is_(True))
        )
        or 0
    )
    week_activity = _weekly_activity(db, student.id)
    week_minutes = sum(item["minutes"] for item in week_activity)
    weak = _weak_topics(db, student.id)
    subject_rows = _subject_performance(db, student.id, subjects, records)

    subject_ids = [s.id for s in subjects]
    now = datetime.now(timezone.utc)
    upcoming: list[dict[str, Any]] = []
    if subject_ids:
        assignments = db.scalars(
            select(Assignment).where(
                Assignment.subject_id.in_(subject_ids),
                Assignment.due_date >= now,
                Assignment.status == "published",
            )
        ).all()
        subject_map = {s.id: s for s in subjects}
        submitted = set(
            db.scalars(
                select(AssignmentSubmission.assignment_id).where(
                    AssignmentSubmission.student_id == student.id
                )
            ).all()
        )
        for assignment in assignments:
            upcoming.append(
                {
                    "type": "assignment",
                    "id": assignment.id,
                    "title": assignment.title,
                    "date": assignment.due_date.isoformat(),
                    "subject": subject_map[assignment.subject_id].code if assignment.subject_id in subject_map else None,
                    "submitted": assignment.id in submitted,
                }
            )
    plans = db.scalars(
        select(StudyPlan).where(
            StudyPlan.student_id == student.id,
            StudyPlan.exam_date.is_not(None),
            StudyPlan.exam_date >= date.today(),
        )
    ).all()
    for plan in plans:
        upcoming.append(
            {
                "type": "exam",
                "id": plan.id,
                "title": plan.title,
                "date": plan.exam_date.isoformat() if plan.exam_date else "",
                "subject": None,
                "submitted": False,
            }
        )
    upcoming.sort(key=lambda item: item["date"])

    mastery_values = [t["mastery"] for t in weak if t["evidence_count"] >= 2]
    mastery_level = round(sum(mastery_values) / len(mastery_values), 0) if mastery_values else (
        round(sum(scores) / len(scores), 0) if scores else 0
    )
    recent = sorted(records, key=lambda r: _ts(r["date"]), reverse=True)[:6]
    recent_activity = [
        {
            "title": record["label"],
            "type": record["source"],
            "score": record["percentage"],
            "date": record["date"].isoformat() if record["date"] else None,
        }
        for record in recent
    ]
    notes_count = int(
        db.scalar(select(func.count(GeneratedNote.id)).where(GeneratedNote.user_id == student.id)) or 0
    )
    plan_tasks = db.scalars(
        select(StudyPlanTask)
        .join(StudyPlan, StudyPlanTask.plan_id == StudyPlan.id)
        .where(
            StudyPlan.student_id == student.id,
            StudyPlanTask.scheduled_date >= date.today(),
            StudyPlanTask.completed.is_(False),
        )
        .order_by(StudyPlanTask.scheduled_date)
        .limit(5)
    ).all()
    return {
        "user": {
            "id": student.id,
            "full_name": student.full_name,
            "semester": student.student_profile.semester if student.student_profile else None,
            "enrollment_number": student.student_profile.enrollment_number if student.student_profile else None,
            "university": student.student_profile.university_name if student.student_profile else None,
        },
        "stats": {
            "subjects": len(subjects),
            "materials": material_count,
            "notes": notes_count,
            "completed_sessions": completed_tasks,
            "study_minutes_week": week_minutes,
            "study_hours_week": round(week_minutes / 60, 1),
            "streak": _streak(db, student.id),
            "average_performance": round(sum(scores) / len(scores), 1) if scores else None,
            "mastery_level": mastery_level,
            "assessments": len(records),
            "weak_topics": len([t for t in weak if t["status"] == "weak"]),
        },
        "subjects": subject_rows,
        "performance_series": [
            {
                "label": (record["label"] or "")[:18],
                "date": record["date"].isoformat() if record["date"] else None,
                "score": record["percentage"],
                "source": record["source"],
            }
            for record in records[-12:]
        ],
        "weekly_activity": week_activity,
        "upcoming": upcoming[:6],
        "weak_topics": [t for t in weak if t["status"] in ("weak", "needs_more_evidence")][:5],
        "recent_activity": recent_activity,
        "recommendations": _recommendations(subject_rows, weak, upcoming, _streak(db, student.id)),
        "study_tasks": [
            {
                "id": task.id,
                "title": task.title,
                "date": task.scheduled_date.isoformat(),
                "duration_minutes": task.duration_minutes,
                "type": task.task_type,
                "priority": task.priority,
            }
            for task in plan_tasks
        ],
    }


def performance_analytics(db: Session, user: User) -> dict[str, Any]:
    if user.role == "student":
        subjects = accessible_subjects(db, user)
        records = _performance_records(db, user.id)
        weak = _weak_topics(db, user.id)
        return {
            "series": [
                {
                    "date": r["date"].isoformat() if r["date"] else None,
                    "score": r["percentage"],
                    "source": r["source"],
                    "label": r["label"],
                }
                for r in records
            ],
            "subjects": _subject_performance(db, user.id, subjects, records),
            "topics": weak,
            "summary": {
                "assessments": len(records),
                "average": round(sum(r["percentage"] for r in records) / len(records), 1) if records else None,
                "best": max((r["percentage"] for r in records), default=None),
                "needs_evidence": len([t for t in weak if t["evidence_count"] < 2]),
            },
        }
    # Teachers/admins: class-level aggregate
    return teacher_analytics(db, user)


def teacher_analytics(db: Session, teacher: User) -> dict[str, Any]:
    if teacher.role == "admin":
        subjects = list(db.scalars(select(Subject)).all())
    else:
        subjects = list(db.scalars(select(Subject).where(Subject.teacher_id == teacher.id)).all())
    subject_ids = [s.id for s in subjects]
    student_ids = list(
        db.scalars(
            select(SubjectEnrollment.student_id)
            .where(SubjectEnrollment.subject_id.in_(subject_ids) if subject_ids else False)
            .distinct()
        ).all()
    ) if subject_ids else []
    all_records: list[dict[str, Any]] = []
    per_student: dict[int, list[float]] = defaultdict(list)
    for sid in student_ids:
        records = _performance_records(db, sid)
        all_records.extend(records)
        per_student[sid].extend(r["percentage"] for r in records)
    avg = round(sum(r["percentage"] for r in all_records) / len(all_records), 1) if all_records else None
    support = []
    if student_ids:
        students = {u.id: u for u in db.scalars(select(User).where(User.id.in_(student_ids))).all()}
        for sid, scores in per_student.items():
            if scores and (sum(scores) / len(scores)) < 55 and len(scores) >= 2 and sid in students:
                support.append(
                    {
                        "student_id": sid,
                        "name": students[sid].full_name,
                        "average": round(sum(scores) / len(scores), 1),
                        "assessments": len(scores),
                    }
                )
    support.sort(key=lambda item: item["average"])
    weak_rows = db.scalars(
        select(StudentTopicMastery).where(
            StudentTopicMastery.subject_id.in_(subject_ids) if subject_ids else False
        )
    ).all() if subject_ids else []
    topics: dict[str, dict[str, Any]] = {}
    for row in weak_rows:
        key = f"{row.subject_id}:{row.topic}"
        bucket = topics.setdefault(key, {"topic": row.topic, "subject_id": row.subject_id, "total": 0.0, "count": 0})
        bucket["total"] += row.mastery
        bucket["count"] += 1
    misunderstood = [
        {"topic": v["topic"], "subject_id": v["subject_id"], "average_mastery": round(v["total"] / v["count"], 1)}
        for v in topics.values()
        if v["count"] >= 1
    ]
    misunderstood.sort(key=lambda item: item["average_mastery"])
    assignments = db.scalars(
        select(Assignment).where(Assignment.subject_id.in_(subject_ids) if subject_ids else False)
    ).all() if subject_ids else []
    submissions = db.scalars(
        select(AssignmentSubmission).where(
            AssignmentSubmission.assignment_id.in_([a.id for a in assignments]) if assignments else False
        )
    ).all() if assignments else []
    expected = len(assignments) * len(student_ids)
    subject_perf = []
    for subject in subjects:
        scores = [r["percentage"] for r in all_records if r["subject_id"] == subject.id]
        subject_perf.append(
            {
                "subject_id": subject.id,
                "name": subject.name,
                "code": subject.code,
                "average": round(sum(scores) / len(scores), 1) if scores else None,
                "students": int(
                    db.scalar(
                        select(func.count(SubjectEnrollment.id)).where(
                            SubjectEnrollment.subject_id == subject.id
                        )
                    )
                    or 0
                ),
            }
        )
    return {
        "summary": {
            "students": len(student_ids),
            "subjects": len(subjects),
            "average_performance": avg,
            "assignment_completion": round(100 * len(submissions) / expected, 1) if expected else None,
            "weak_topics": len([t for t in misunderstood if t["average_mastery"] < 55]),
            "assessments": len(all_records),
        },
        "subjects": subject_perf,
        "weak_topics": misunderstood[:10],
        "support_students": support[:10],
        "recent_activity": [
            {
                "title": r["label"],
                "score": r["percentage"],
                "source": r["source"],
                "date": r["date"].isoformat() if r["date"] else None,
            }
            for r in sorted(all_records, key=lambda x: _ts(x["date"]), reverse=True)[:8]
        ],
    }


def admin_analytics(db: Session) -> dict[str, Any]:
    since = datetime.now(timezone.utc) - timedelta(days=30)
    role_counts = dict(db.execute(select(User.role, func.count()).group_by(User.role)).all())
    storage = int(db.scalar(select(func.coalesce(func.sum(Document.size_bytes), 0))) or 0)
    ai_logs = db.scalars(select(AIUsageLog).where(AIUsageLog.created_at >= since)).all()
    feature_counts: dict[str, int] = defaultdict(int)
    daily: dict[str, int] = defaultdict(int)
    tokens = 0
    for log in ai_logs:
        feature_counts[log.feature] += 1
        tokens += log.prompt_tokens + log.output_tokens
        day = (log.created_at.date() if isinstance(log.created_at, datetime) else log.created_at)
        daily[day.isoformat()] += 1
    thirty_days = [(date.today() - timedelta(days=offset)).isoformat() for offset in range(29, -1, -1)]
    recent_audit = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(10)).all()
    return {
        "summary": {
            "students": int(role_counts.get("student", 0)),
            "teachers": int(role_counts.get("teacher", 0)),
            "admins": int(role_counts.get("admin", 0)),
            "subjects": int(db.scalar(select(func.count(Subject.id))) or 0),
            "documents": int(db.scalar(select(func.count(Document.id))) or 0),
            "storage_bytes": storage,
            "ai_calls_30d": len(ai_logs),
            "ai_tokens_30d": tokens,
            "active_users_30d": int(
                db.scalar(select(func.count(func.distinct(AIUsageLog.user_id))).where(AIUsageLog.created_at >= since)) or 0
            ),
        },
        "ai_usage": [{"date": day, "calls": daily.get(day, 0)} for day in thirty_days],
        "ai_features": sorted(
            [{"feature": k, "calls": v} for k, v in feature_counts.items()],
            key=lambda item: item["calls"],
            reverse=True,
        )[:8],
        "recent_audit": [
            {
                "action": log.action,
                "entity": log.entity_type,
                "at": log.created_at.isoformat(),
                "actor_id": log.actor_id,
            }
            for log in recent_audit
        ],
    }


def record_topic_mastery(
    db: Session, student_id: int, subject_id: int, topic: str, percentage: float, correct: bool
) -> None:
    if not topic or not topic.strip():
        return
    topic = topic.strip()[:180]
    row = db.scalar(
        select(StudentTopicMastery).where(
            StudentTopicMastery.student_id == student_id,
            StudentTopicMastery.subject_id == subject_id,
            StudentTopicMastery.topic == topic,
        )
    )
    now = datetime.now(timezone.utc)
    if row is None:
        db.add(
            StudentTopicMastery(
                student_id=student_id,
                subject_id=subject_id,
                topic=topic,
                mastery=max(0.0, min(100.0, percentage)),
                evidence_count=1,
                correct_count=1 if correct else 0,
                last_assessed_at=now,
            )
        )
        return
    total = row.mastery * row.evidence_count + max(0.0, min(100.0, percentage))
    row.evidence_count += 1
    row.mastery = round(total / row.evidence_count, 1)
    row.correct_count += 1 if correct else 0
    row.last_assessed_at = now
