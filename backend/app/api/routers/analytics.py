"""Analytics dashboards, weak topics and AI study advice."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, status

from app.core.deps import CurrentUser, DbSession
from app.services.ai_features import study_advice
from app.services.analytics import (
    admin_analytics,
    performance_analytics,
    student_dashboard,
    teacher_analytics,
)
from app.services.rag import subject_context

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/dashboard")
def dashboard(db: DbSession, user: CurrentUser):
    if user.role == "student":
        return student_dashboard(db, user)
    if user.role == "teacher":
        return teacher_analytics(db, user)
    return admin_analytics(db)


@router.get("/performance")
def performance(db: DbSession, user: CurrentUser):
    return performance_analytics(db, user)


@router.get("/weak-topics")
def weak_topics(db: DbSession, user: CurrentUser):
    if user.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Weak topics are student-specific")
    data = performance_analytics(db, user)
    return {"topics": data["topics"], "summary": data["summary"]}


@router.post("/advice")
def advice(db: DbSession, user: CurrentUser):
    if user.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Student feature")
    data = student_dashboard(db, user)
    context = {
        "semester": data["user"].get("semester"),
        "stats": data["stats"],
        "subjects": data["subjects"],
        "weak_topics": data["weak_topics"],
        "upcoming": data["upcoming"],
        "weekly_activity": data["weekly_activity"],
    }
    result = study_advice(db, user, context=context)
    db.commit()
    return result
