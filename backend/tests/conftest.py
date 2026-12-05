"""Pytest fixtures. Environment is set before importing the app."""
from __future__ import annotations

import os
import shutil
import tempfile
import uuid
from pathlib import Path

TMP = Path(tempfile.mkdtemp(prefix="edumind-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(TMP / 'test.db').as_posix()}"
os.environ["STORAGE_PATH"] = str(TMP / "storage")
os.environ["JWT_SECRET_KEY"] = "test-secret-key-with-more-than-32-bytes-for-hs256"
os.environ["RATE_LIMIT_PER_MINUTE"] = "10000"
os.environ["AI_RATE_LIMIT_PER_MINUTE"] = "10000"
os.environ["GEMINI_API_KEY"] = ""
os.environ["DEBUG"] = "false"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture(scope="session")
def client():
    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session", autouse=True)
def cleanup():
    yield
    shutil.rmtree(TMP, ignore_errors=True)


def unique(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def register(client: TestClient, role: str = "student", **overrides) -> dict:
    email = overrides.pop("email", f"{unique(role)}@test.edumind.ai")
    password = overrides.pop("password", "TestPass123")
    payload = {
        "role": role,
        "full_name": overrides.pop("full_name", f"Test {role.title()}"),
        "email": email,
        "password": password,
        "department": overrides.pop("department", "Test Department"),
    }
    if role == "student":
        payload.update(
            {
                "university_name": "Test University",
                "course": overrides.pop("course", "B.Tech Test"),
                "semester": overrides.pop("semester", 3),
                "enrollment_number": overrides.pop("enrollment_number", unique("ENR")),
            }
        )
    else:
        payload.update(
            {"designation": "Assistant Professor", "employee_id": overrides.pop("employee_id", unique("EMP"))}
        )
    payload.update(overrides)
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 201, response.text
    data = response.json()
    data["_email"] = email
    data["_password"] = password
    return data


def headers_for(token_data: dict) -> dict:
    return {"Authorization": f"Bearer {token_data['access_token']}"}


def make_subject(client: TestClient, teacher_headers: dict, *, enroll: dict | None = None, code: str | None = None) -> dict:
    code = code or unique("SUB").upper()
    response = client.post(
        "/api/subjects",
        headers=teacher_headers,
        json={
            "name": f"Test Subject {code}",
            "code": code,
            "semester": 3,
            "credits": 4,
            "description": "A test subject covering binary search, stacks, queues and complexity analysis.",
            "color": "indigo",
        },
    )
    assert response.status_code == 201, response.text
    subject = response.json()
    unit = client.post(
        f"/api/subjects/{subject['id']}/units",
        headers=teacher_headers,
        json={
            "number": 1,
            "title": "Foundations",
            "description": "Core foundations for the subject.",
            "topics": ["Binary search", "Stacks", "Queues"],
            "estimated_hours": 5,
        },
    )
    assert unit.status_code == 201, unit.text
    subject["unit_id"] = unit.json()["id"]
    if enroll:
        enrolled = client.post(f"/api/subjects/{subject['id']}/enroll", headers=enroll)
        assert enrolled.status_code == 200, enrolled.text
    return subject


def login(client: TestClient, email: str, password: str) -> dict:
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return response.json()
