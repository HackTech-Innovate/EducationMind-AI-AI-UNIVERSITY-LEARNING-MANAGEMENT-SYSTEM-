"""AI workflows with mocked Gemini responses (no network, no key required)."""
from __future__ import annotations

import json
import re
from datetime import date, timedelta

import pytest

from app.core.config import settings
from app.core.database import SessionLocal
from app.models import Question
from app.services.gemini import AIResult, GeminiService
from tests.conftest import headers_for, make_subject, register, unique

QUESTION_TEXT = "Explain binary search and its time complexity."


def _result(payload: dict) -> AIResult:
    return AIResult(text=json.dumps(payload), model="gemini-test", prompt_tokens=120, output_tokens=240, latency_ms=50)


@pytest.fixture
def mock_ai(monkeypatch):
    def fake_generate_json(self, prompt, **kwargs):
        if "Create study notes" in prompt:
            payload = {
                "title": "Binary Search — Detailed Notes",
                "sections": [
                    {"heading": "Binary Search", "content": "Binary search works on a **sorted array** and runs in O(log n).", "importance": "exam"},
                    {"heading": "Worked Example", "content": "Search 7 in [1,3,5,7,9] by comparing the middle element.", "importance": "normal"},
                ],
                "key_definitions": [{"term": "Binary search", "definition": "A divide-and-conquer search on sorted data."}],
                "exam_points": ["Time complexity is O(log n)."],
                "memory_aids": ["Halve the search space every step."],
            }
        elif "Rewrite ONE section" in prompt:
            payload = {}
        elif "Answer the student's question" in prompt:
            payload = {
                "answer": "Binary search repeatedly halves a sorted array, giving O(log n) time. [1]",
                "cited_chunk_ids": [],
                "grounded": True,
                "confidence": "high",
            }
        elif "Design a university examination question paper" in prompt:
            payload = {
                "title": "Mock Examination",
                "instructions": "Answer all questions.",
                "questions": [
                    {"text": "Define binary search.", "type": "short_answer", "difficulty": "easy", "marks": 10, "unit_number": 1, "expected_answer": "A search that halves the interval."},
                    {"text": "Analyse the worst case of binary search.", "type": "long_answer", "difficulty": "hard", "marks": 20, "unit_number": 1, "expected_answer": "O(log n)."},
                    {"text": "Compare stacks and queues.", "type": "descriptive", "difficulty": "medium", "marks": 30, "unit_number": 1, "expected_answer": "LIFO vs FIFO."},
                ],
            }
        elif "auto-gradable practice quiz" in prompt:
            payload = {
                "title": "Practice Quiz",
                "questions": [
                    {"text": "Binary search requires a sorted array.", "type": "true_false", "difficulty": "easy", "marks": 1, "options": ["True", "False"], "correct_answer": "True", "explanation": "It discards half each step."},
                    {"text": "What is the complexity of binary search?", "type": "mcq", "difficulty": "easy", "marks": 1, "options": ["O(n)", "O(log n)", "O(n^2)", "O(1)"], "correct_answer": "O(log n)", "explanation": "Halving the interval."},
                    {"text": "Stacks follow FIFO order.", "type": "true_false", "difficulty": "easy", "marks": 1, "options": ["True", "False"], "correct_answer": "False", "explanation": "Stacks are LIFO."},
                ],
            }
        elif "university viva examiner" in prompt:
            match = re.search(r"Ask question (\d+) of (\d+)", prompt)
            index = int(match.group(1)) if match else 1
            payload = {
                "question": f"Viva question {index}: explain complexity of binary search.",
                "topic": "Binary search",
                "expected_points": ["O(log n)", "requires sorted input", "halves the interval"],
                "marks": 10,
            }
        elif "Evaluate a student's viva answer" in prompt:
            payload = {
                "marks_awarded": 8,
                "max_marks": 10,
                "accuracy_percentage": 80,
                "criteria": {
                    "conceptual_understanding": 8,
                    "technical_accuracy": 8,
                    "completeness": 7,
                    "clarity": 9,
                    "problem_solving": 8,
                },
                "correct_points": ["Correct complexity"],
                "missing_points": ["Did not mention sorted input"],
                "feedback": "Good answer with one missing precondition.",
                "model_answer": "Binary search requires sorted data and runs in O(log n).",
            }
        elif "final viva evaluation report" in prompt:
            payload = {
                "overall_summary": "A solid viva performance with minor gaps.",
                "strengths": ["Complexity analysis"],
                "weak_topics": ["Sorted input precondition"],
                "common_mistakes": ["Omitting preconditions"],
                "suggestions": ["State assumptions explicitly."],
                "recommended_revision": ["Binary search preconditions"],
                "recommended_practice": ["Retake in university mode"],
                "examiner_remarks": "Good conceptual grasp.",
            }
        elif "Evaluate a descriptive university answer" in prompt:
            payload = {
                "criteria": [
                    {"name": "Concept correctness", "score": 5, "max": 6, "comment": "Accurate."},
                    {"name": "Coverage", "score": 2, "max": 4, "comment": "Missing precondition."},
                ],
                "total_score": 7,
                "overall_feedback": "Good but incomplete.",
                "strengths": ["Clear explanation"],
                "improvements": ["Mention sorted input"],
                "missing_points": ["Sorted input requirement"],
                "reference_answer": "Binary search on sorted data runs in O(log n).",
            }
        elif "personalised study schedule" in prompt:
            today = re.search(r"TODAY: (\d{4}-\d{2}-\d{2})", prompt).group(1)
            exam = re.search(r"EXAM DATE: (\d{4}-\d{2}-\d{2})", prompt).group(1)
            codes = re.findall(r'"code":\s*"([^"]+)"', prompt)
            code = codes[0] if codes else ""
            payload = {
                "title": "Test Study Plan",
                "summary": "Focused revision across two days.",
                "tasks": [
                    {"title": "Revise binary search", "subject_code": code, "date": today, "start_time": "18:00", "duration_minutes": 60, "type": "study", "priority": "high"},
                    {"title": "Practice complexity questions", "subject_code": code, "date": today, "start_time": "19:00", "duration_minutes": 45, "type": "practice", "priority": "medium"},
                ],
            }
            if exam == today:
                payload["tasks"] = payload["tasks"][:1]
        elif "academic success coach" in prompt:
            payload = {
                "headline": "Focus on your weak topics.",
                "recommendations": [
                    {"title": "Revise binary search", "detail": "Mastery is low.", "priority": "high", "action": "Open analytics"}
                ],
            }
        else:
            raise AssertionError(f"Unmatched AI prompt: {prompt[:120]}")
        return payload, _result(payload)

    def fake_generate_text(self, prompt, **kwargs):
        return AIResult("Rewritten with clearer examples and a sorted-input precondition.", "gemini-test", 20, 40, 10)

    monkeypatch.setattr(GeminiService, "generate_json", fake_generate_json)
    monkeypatch.setattr(GeminiService, "generate_text", fake_generate_text)


def _setup(client):
    teacher = register(client, "teacher")
    student = register(client, "student")
    teacher_headers = headers_for(teacher)
    student_headers = headers_for(student)
    subject = make_subject(client, teacher_headers, enroll=student_headers, code=unique("AIT").upper())
    return teacher, student, teacher_headers, student_headers, subject


def test_notes_generation_export_and_regeneration(client, mock_ai):
    _, _, _, student, subject = _setup(client)
    response = client.post(
        "/api/ai/generate-notes",
        headers=student,
        json={
            "subject_id": subject["id"],
            "unit_id": subject["unit_id"],
            "note_format": "detailed",
            "detail_level": "balanced",
            "language": "English",
        },
    )
    assert response.status_code == 201, response.text
    note = response.json()
    assert len(note["sections"]) == 2
    assert "Binary Search" in note["content"]

    listing = client.get("/api/ai/notes", headers=student)
    assert listing.status_code == 200
    assert len(listing.json()) >= 1

    pdf = client.get(f"/api/ai/notes/{note['id']}/export?format=pdf", headers=student)
    assert pdf.status_code == 200
    assert pdf.content[:4] == b"%PDF"
    docx = client.get(f"/api/ai/notes/{note['id']}/export?format=docx", headers=student)
    assert docx.status_code == 200
    assert docx.content[:2] == b"PK"

    regenerated = client.post(
        f"/api/ai/notes/{note['id']}/regenerate-section",
        headers=student,
        json={"heading": "Binary Search", "instructions": "Add a precondition."},
    )
    assert regenerated.status_code == 200, regenerated.text
    assert "sorted-input" in regenerated.json()["sections"][0]["content"]

    edited = client.patch(
        f"/api/ai/notes/{note['id']}",
        headers=student,
        json={"title": "Edited Notes", "content": "## New Heading\nEdited content"},
    )
    assert edited.status_code == 200
    assert edited.json()["title"] == "Edited Notes"

    other = headers_for(register(client, "student"))
    assert client.get(f"/api/ai/notes/{note['id']}", headers=other).status_code == 404


def test_chat_with_citations_and_privacy(client, mock_ai):
    _, _, _, student, subject = _setup(client)
    upload = client.post(
        "/api/documents/upload",
        headers=student,
        files={"files": ("binary-search.txt", b"Binary search halves a sorted array each step and runs in O(log n) time.", "text/plain")},
        data={"subject_id": str(subject["id"]), "folder": "Class Notes"},
    )
    assert upload.status_code == 201
    response = client.post(
        "/api/ai/chat",
        headers=student,
        json={"message": "Explain binary search complexity", "subject_id": subject["id"], "strict_mode": True},
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert "binary search" in data["message"]["content"].lower()
    assert data["message"]["citations"] is not None
    conversation_id = data["conversation_id"]

    detail = client.get(f"/api/ai/conversations/{conversation_id}", headers=student)
    assert detail.status_code == 200
    assert len(detail.json()["messages"]) == 2

    renamed = client.patch(
        f"/api/ai/conversations/{conversation_id}", headers=student, json={"title": "Search algorithms"}
    )
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Search algorithms"

    outsider = headers_for(register(client, "student"))
    assert client.get(f"/api/ai/conversations/{conversation_id}", headers=outsider).status_code == 404

    deleted = client.delete(f"/api/ai/conversations/{conversation_id}", headers=student)
    assert deleted.status_code == 204


def test_question_paper_generation_reconciles_marks(client, mock_ai):
    _, _, _, student, subject = _setup(client)
    response = client.post(
        "/api/ai/generate-paper",
        headers=student,
        json={
            "subject_id": subject["id"],
            "unit_ids": [subject["unit_id"]],
            "total_marks": 70,
            "duration_minutes": 180,
            "num_questions": 3,
            "question_types": ["short_answer", "long_answer", "descriptive"],
        },
    )
    assert response.status_code == 201, response.text
    paper = response.json()
    assert paper["total_marks"] == 70
    assert sum(q["marks"] for q in paper["questions"]) == 70
    assert len(paper["questions"]) == 3

    export = client.get(f"/api/ai/papers/{paper['id']}/export?format=pdf", headers=student)
    assert export.status_code == 200
    assert export.content[:4] == b"%PDF"

    updated = client.patch(
        f"/api/ai/papers/{paper['id']}", headers=student, json={"is_published": True}
    )
    assert updated.status_code == 200
    assert updated.json()["is_published"] is True


def test_quiz_generation_submission_and_mastery(client, mock_ai):
    _, _, _, student, subject = _setup(client)
    response = client.post(
        "/api/ai/generate-quiz",
        headers=student,
        json={"subject_id": subject["id"], "unit_id": subject["unit_id"], "num_questions": 3},
    )
    assert response.status_code == 201, response.text
    quiz = response.json()
    assert len(quiz["questions"]) == 3
    assert all("correct_answer" not in q for q in quiz["questions"])

    with SessionLocal() as db:
        answers = {
            q.id: q.correct_answer
            for q in db.query(Question).filter(Question.quiz_id == quiz["id"]).all()
        }
    submission = client.post(
        f"/api/ai/quizzes/{quiz['id']}/submit", headers=student, json={"answers": answers}
    )
    assert submission.status_code == 200, submission.text
    result = submission.json()
    assert result["percentage"] == 100.0
    assert result["correct"] == 3

    weak = client.get("/api/analytics/weak-topics", headers=student)
    assert weak.status_code == 200
    topics = weak.json()["topics"]
    assert any(t["topic"] == "Foundations" for t in topics)
    topic = next(t for t in topics if t["topic"] == "Foundations")
    assert topic["evidence_count"] == 1
    assert topic["status"] == "needs_more_evidence"


def test_viva_workflow_hides_answers_until_submission(client, mock_ai):
    _, _, _, student, subject = _setup(client)
    start = client.post(
        "/api/ai/viva/start",
        headers=student,
        json={
            "subject_id": subject["id"],
            "unit_id": subject["unit_id"],
            "mode": "beginner",
            "difficulty": "easy",
            "num_questions": 2,
        },
    )
    assert start.status_code == 201, start.text
    session = start.json()
    assert session["question"]["question"].startswith("Viva question 1")
    assert "expected_points" not in session["question"]
    assert session["question"].get("answer") is None

    first = client.post(
        "/api/ai/viva/answer",
        headers=student,
        json={"session_id": session["id"], "answer": "Binary search halves a sorted array and is O(log n)."},
    )
    assert first.status_code == 200, first.text
    first_data = first.json()
    assert first_data["evaluation"]["marks_awarded"] == 8
    assert first_data["session"]["question"]["question"].startswith("Viva question 2")

    second = client.post(
        "/api/ai/viva/answer",
        headers=student,
        json={"session_id": session["id"], "answer": "It requires the input to be sorted."},
    )
    assert second.status_code == 200, second.text
    final = second.json()["session"]
    assert final["status"] == "completed"
    assert final["report"]["marks_obtained"] == 16
    assert final["report"]["accuracy_percentage"] == 80.0

    detail = client.get(f"/api/ai/viva/{session['id']}", headers=student)
    assert detail.status_code == 200
    assert len(detail.json()["questions"]) == 2
    assert detail.json()["questions"][0]["answer"]


def test_descriptive_evaluation_and_teacher_review(client, mock_ai):
    teacher, _, teacher_headers, student, subject = _setup(client)
    response = client.post(
        "/api/ai/evaluate-answer",
        headers=student,
        json={
            "subject_id": subject["id"],
            "question_text": QUESTION_TEXT,
            "answer_text": "Binary search is fast and works on arrays.",
            "max_marks": 10,
            "topic": "Binary search",
        },
    )
    assert response.status_code == 200, response.text
    evaluation = response.json()
    assert evaluation["ai_score"] == 7.0
    assert evaluation["advisory"] is True
    assert evaluation["status"] != "approved"

    pending = client.get("/api/teacher/evaluations", headers=teacher_headers)
    assert pending.status_code == 200
    assert any(item["id"] == evaluation["id"] for item in pending.json())

    reviewed = client.post(
        f"/api/teacher/evaluations/{evaluation['id']}/review",
        headers=teacher_headers,
        json={"final_score": 8, "feedback": "Well explained.", "publish": True},
    )
    assert reviewed.status_code == 200, reviewed.text
    assert reviewed.json()["status"] == "approved"
    assert reviewed.json()["advisory"] is False
    assert reviewed.json()["final_score"] == 8.0


def test_study_plan_generation_and_task_tracking(client, mock_ai):
    _, _, _, student, subject = _setup(client)
    response = client.post(
        "/api/ai/generate-study-plan",
        headers=student,
        json={
            "exam_date": (date.today() + timedelta(days=5)).isoformat(),
            "subjects": [{"subject_id": subject["id"], "priority": "high", "completed_units": []}],
            "daily_hours": 3,
            "preferred_time": "evening",
            "weak_topics": ["Binary search"],
        },
    )
    assert response.status_code == 201, response.text
    plan = response.json()
    assert len(plan["tasks"]) >= 1
    task = plan["tasks"][0]

    completed = client.patch(
        f"/api/study-plans/{plan['id']}/tasks/{task['id']}",
        headers=student,
        json={"completed": True},
    )
    assert completed.status_code == 200
    assert any(t["id"] == task["id"] and t["completed"] for t in completed.json()["tasks"])

    rescheduled = client.post(f"/api/study-plans/{plan['id']}/reschedule", headers=student)
    assert rescheduled.status_code == 200

    outsider = headers_for(register(client, "student"))
    assert client.get(f"/api/study-plans/{plan['id']}", headers=outsider).status_code == 404


def test_ai_not_configured_is_explicit(client, monkeypatch):
    _, _, _, student, subject = _setup(client)
    monkeypatch.setattr(settings, "gemini_api_key", "")
    response = client.post(
        "/api/ai/generate-notes", headers=student, json={"subject_id": subject["id"]}
    )
    assert response.status_code == 503
    assert "GEMINI_API_KEY" in response.json()["detail"]


def test_ai_upstream_failure_is_handled(client, monkeypatch):
    from app.services.gemini import AIUpstreamError

    _, _, _, student, subject = _setup(client)

    def failing(self, prompt, **kwargs):
        raise AIUpstreamError("Gemini is temporarily unavailable.")

    monkeypatch.setattr(GeminiService, "generate_json", failing)
    response = client.post(
        "/api/ai/generate-notes", headers=student, json={"subject_id": subject["id"]}
    )
    assert response.status_code == 502
    assert "unavailable" in response.json()["detail"].lower()
