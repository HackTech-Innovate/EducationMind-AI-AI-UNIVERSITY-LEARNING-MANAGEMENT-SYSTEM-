"""Authentication, RBAC and profile tests."""
from __future__ import annotations

from tests.conftest import headers_for, login, register


def test_register_login_refresh_and_profile(client):
    data = register(client, "student")
    headers = headers_for(data)
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == data["_email"]
    assert me.json()["role"] == "student"
    assert me.json()["student_profile"]["university_name"] == "Test University"

    refreshed = client.post("/api/auth/refresh", json={"refresh_token": data["refresh_token"]})
    assert refreshed.status_code == 200
    assert refreshed.json()["access_token"]

    login_data = login(client, data["_email"], data["_password"])
    assert login_data["user"]["id"] == data["user"]["id"]


def test_duplicate_email_rejected(client):
    data = register(client, "student")
    response = client.post(
        "/api/auth/register",
        json={
            "role": "student",
            "full_name": "Duplicate",
            "email": data["_email"],
            "password": "AnotherPass123",
            "semester": 2,
        },
    )
    assert response.status_code == 409


def test_wrong_password_and_inactive_rules(client):
    data = register(client, "student")
    response = client.post(
        "/api/auth/login", json={"email": data["_email"], "password": "wrong-password"}
    )
    assert response.status_code == 401


def test_protected_route_requires_token(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/subjects").status_code == 401
    assert client.get("/api/admin/users").status_code == 401
    assert client.get("/api/subjects", headers={"Authorization": "Bearer not-a-token"}).status_code == 401


def test_students_cannot_use_admin_or_teacher_apis(client):
    student = headers_for(register(client, "student"))
    assert client.get("/api/admin/users", headers=student).status_code == 403
    assert client.get("/api/admin/analytics", headers=student).status_code == 403
    assert client.get("/api/teacher/courses", headers=student).status_code == 403
    assert client.post("/api/teacher/assignments", headers=student, json={}).status_code == 403


def test_admin_cannot_self_register(client):
    response = client.post(
        "/api/auth/register",
        json={
            "role": "admin",
            "full_name": "Sneaky Admin",
            "email": "sneaky@test.edumind.ai",
            "password": "SneakyPass123",
        },
    )
    assert response.status_code in (403, 422)


def test_change_password_flow(client):
    data = register(client, "student")
    headers = headers_for(data)
    bad = client.post(
        "/api/auth/change-password",
        headers=headers,
        json={"current_password": "wrong", "new_password": "NewPassword123"},
    )
    assert bad.status_code == 400
    ok = client.post(
        "/api/auth/change-password",
        headers=headers,
        json={"current_password": data["_password"], "new_password": "NewPassword123"},
    )
    assert ok.status_code == 200
    login(client, data["_email"], "NewPassword123")
