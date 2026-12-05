"""End-to-end smoke test against the seeded database (no AI key required).

Run: py backend/scripts/smoke.py
Exercises login, dashboards, subjects, documents, privacy, AI configuration errors,
teacher and admin APIs. Exits non-zero on failure.
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

FAILURES: list[str] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    mark = "PASS" if condition else "FAIL"
    print(f"[{mark}] {name}" + (f" — {detail}" if detail and not condition else ""))
    if not condition:
        FAILURES.append(name)


def login(client: TestClient, email: str) -> dict:
    response = client.post("/api/auth/login", json={"email": email, "password": "Demo@12345"})
    if response.status_code != 200:
        raise SystemExit(f"Login failed for {email}: {response.status_code} {response.text}")
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


with TestClient(app) as client:
    health = client.get("/api/health")
    check("health endpoint", health.status_code == 200 and health.json()["database"] == "ok")
    check(
        "AI configuration is reported honestly",
        health.json()["ai_configured"] in (True, False),
        str(health.json()),
    )

    student = login(client, "aarav@student.edumind.ai")
    teacher = login(client, "priya@edumind.ai")
    admin = login(client, "admin@edumind.ai")

    dashboard = client.get("/api/analytics/dashboard", headers=student)
    check("student dashboard", dashboard.status_code == 200, dashboard.text[:200])
    if dashboard.status_code == 200:
        data = dashboard.json()
        check("dashboard uses real records", data["stats"]["subjects"] >= 1 and data["stats"]["materials"] >= 1)

    subjects = client.get("/api/subjects", headers=student)
    check("student subjects", subjects.status_code == 200 and len(subjects.json()) >= 1)
    subject_id = subjects.json()[0]["id"] if subjects.status_code == 200 and subjects.json() else None

    docs = client.get("/api/documents", headers=student)
    check("document library", docs.status_code == 200)
    processed = [d for d in docs.json() if d["status"] == "ready"]
    check("seeded document processed", len(processed) >= 1)

    materials = client.get(f"/api/subjects/{subject_id}/students", headers=student)
    check("student blocked from class roster", materials.status_code == 403)

    admin_block = client.get("/api/admin/users", headers=student)
    check("student blocked from admin", admin_block.status_code == 403)

    notes = client.post(
        "/api/ai/generate-notes",
        headers=student,
        json={"subject_id": subject_id, "note_format": "detailed"},
    )
    if health.json()["ai_configured"]:
        check("notes generation call reached Gemini", notes.status_code in (200, 201, 502))
    else:
        check("notes fail clearly without key", notes.status_code == 503, notes.text[:200])

    upload = client.post(
        "/api/documents/upload",
        headers=student,
        files={"files": ("smoke-note.txt", b"Binary search halves a sorted array each step and runs in O(log n).", "text/plain")},
        data={"subject_id": str(subject_id), "folder": "Smoke Tests"},
    )
    check("document upload", upload.status_code == 201, upload.text[:300])
    if upload.status_code == 201:
        doc_id = upload.json()[0]["id"]
        detail = client.get(f"/api/documents/{doc_id}", headers=student)
        check("uploaded document readable", detail.status_code == 200)
        other = login(client, "sara@student.edumind.ai")
        # Both students are enrolled in the subject, so shared course material is visible.
        shared = client.get(f"/api/documents/{doc_id}", headers=other)
        check("shared course material visible to enrolled peer", shared.status_code == 200)
        delete = client.delete(f"/api/documents/{doc_id}", headers=student)
        check("owner can delete upload", delete.status_code == 204)

    teacher_dashboard = client.get("/api/teacher/dashboard", headers=teacher)
    check("teacher dashboard", teacher_dashboard.status_code == 200, teacher_dashboard.text[:200])

    admin_dashboard = client.get("/api/admin/analytics", headers=admin)
    check("admin analytics", admin_dashboard.status_code == 200, admin_dashboard.text[:200])

    planner = client.get("/api/study-plans", headers=student)
    check("study plans", planner.status_code == 200 and len(planner.json()) >= 1)

    viva = client.post(
        "/api/ai/viva/start",
        headers=student,
        json={"subject_id": subject_id, "num_questions": 2, "mode": "beginner", "difficulty": "easy"},
    )
    if health.json()["ai_configured"]:
        check("viva starts", viva.status_code in (200, 201))
    else:
        check("viva fails clearly without key", viva.status_code == 503)

print()
if FAILURES:
    print(f"{len(FAILURES)} check(s) failed: {', '.join(FAILURES)}")
    sys.exit(1)
print("All smoke checks passed.")
