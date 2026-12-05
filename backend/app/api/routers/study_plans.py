"""Personalised AI study planner plus manual schedule editing."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.core.deps import CurrentUser, DbSession, assert_subject_access
from app.models import StudyPlan, StudyPlanTask, Subject
from app.schemas import StudyPlanOut, StudyPlanRequest, TaskUpdate
from app.services.ai_features import generate_study_plan
from app.services.rag import subject_context

router = APIRouter(tags=["study-plans"])


def _plan_dict(db, plan: StudyPlan) -> dict:
    return {
        "id": plan.id,
        "title": plan.title,
        "exam_date": plan.exam_date,
        "daily_hours": plan.daily_hours,
        "preferences": plan.preferences or {},
        "status": plan.status,
        "created_at": plan.created_at,
        "tasks": plan.tasks,
    }


def _assert_plan(db, plan_id: int, user) -> StudyPlan:
    plan = db.get(StudyPlan, plan_id)
    if plan is None or plan.student_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Study plan not found")
    return plan


@router.post("/ai/generate-study-plan", response_model=StudyPlanOut, status_code=status.HTTP_201_CREATED)
def create_study_plan(payload: StudyPlanRequest, db: DbSession, user: CurrentUser):
    if user.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only students can generate a study plan")
    today = date.today()
    if payload.exam_date < today:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The examination date must be in the future")
    subject_inputs = []
    code_map: dict[str, int] = {}
    for item in payload.subjects:
        subject = assert_subject_access(db, user, item.subject_id)
        code_map[subject.code.lower()] = subject.id
        code_map[subject.name.lower()] = subject.id
        subject_inputs.append(
            {
                "subject_id": subject.id,
                "code": subject.code,
                "name": subject.name,
                "priority": item.priority,
                "completed_units": item.completed_units,
                "syllabus": subject_context(db, subject.id),
            }
        )
    generated = generate_study_plan(
        db,
        user,
        exam_date=payload.exam_date,
        subjects=subject_inputs,
        daily_hours=payload.daily_hours,
        preferred_time=payload.preferred_time,
        current_level=payload.current_level,
        weak_topics=payload.weak_topics,
        today=today,
    )
    plan = StudyPlan(
        student_id=user.id,
        title=payload.title or generated["title"],
        exam_date=payload.exam_date,
        daily_hours=payload.daily_hours,
        preferences={
            "preferred_time": payload.preferred_time,
            "current_level": payload.current_level,
            "weak_topics": payload.weak_topics,
            "summary": generated.get("summary", ""),
            "subjects": [item.model_dump() for item in payload.subjects],
        },
        status="active",
    )
    db.add(plan)
    db.flush()
    for task in generated["tasks"]:
        subject_id = code_map.get(task["subject_code"].lower().strip())
        db.add(
            StudyPlanTask(
                plan_id=plan.id,
                subject_id=subject_id,
                title=task["title"],
                scheduled_date=task["date"],
                start_time=task["start_time"],
                duration_minutes=task["duration_minutes"],
                task_type=task["type"],
                priority=task["priority"],
            )
        )
    db.commit()
    db.refresh(plan)
    return _plan_dict(db, plan)


@router.get("/study-plans", response_model=list[StudyPlanOut])
def list_plans(db: DbSession, user: CurrentUser):
    plans = db.scalars(
        select(StudyPlan).where(StudyPlan.student_id == user.id).order_by(StudyPlan.id.desc())
    ).all()
    return [_plan_dict(db, plan) for plan in plans]


@router.get("/study-plans/{plan_id}", response_model=StudyPlanOut)
def get_plan(plan_id: int, db: DbSession, user: CurrentUser):
    return _plan_dict(db, _assert_plan(db, plan_id, user))


@router.patch("/study-plans/{plan_id}/tasks/{task_id}", response_model=StudyPlanOut)
def update_task(
    plan_id: int, task_id: int, payload: TaskUpdate, db: DbSession, user: CurrentUser
):
    plan = _assert_plan(db, plan_id, user)
    task = db.get(StudyPlanTask, task_id)
    if task is None or task.plan_id != plan.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found")
    updates = payload.model_dump(exclude_unset=True)
    if "completed" in updates:
        task.completed = bool(updates["completed"])
        task.completed_at = datetime.now(timezone.utc) if task.completed else None
    for field in ("scheduled_date", "start_time", "duration_minutes", "title"):
        if field in updates and updates[field] is not None:
            setattr(task, field, updates[field])
    db.commit()
    db.refresh(plan)
    return _plan_dict(db, plan)


@router.post("/study-plans/{plan_id}/reschedule", response_model=StudyPlanOut)
def reschedule(plan_id: int, db: DbSession, user: CurrentUser):
    plan = _assert_plan(db, plan_id, user)
    today = date.today()
    incomplete = [task for task in plan.tasks if not task.completed]
    incomplete.sort(key=lambda t: (t.scheduled_date, t.start_time or "00:00"))
    daily_limit = plan.daily_hours * 60
    cursor = max(today, incomplete[0].scheduled_date if incomplete else today)
    used = 0
    for task in incomplete:
        if task.scheduled_date >= today:
            continue
        if used + task.duration_minutes > daily_limit:
            cursor += timedelta(days=1)
            used = 0
        task.scheduled_date = cursor
        used += task.duration_minutes
        if used >= daily_limit:
            cursor += timedelta(days=1)
            used = 0
    plan.status = "active"
    db.commit()
    db.refresh(plan)
    return _plan_dict(db, plan)


@router.delete("/study-plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_plan(plan_id: int, db: DbSession, user: CurrentUser):
    plan = _assert_plan(db, plan_id, user)
    db.delete(plan)
    db.commit()
    return None
