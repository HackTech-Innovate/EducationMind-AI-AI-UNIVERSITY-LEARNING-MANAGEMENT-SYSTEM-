"""Subject, syllabus and document tests including access control."""
from __future__ import annotations

from pathlib import Path

from tests.conftest import headers_for, make_subject, register


def test_subject_syllabus_and_enrollment(client):
    teacher = headers_for(register(client, "teacher"))
    student = headers_for(register(client, "student"))
    outsider = headers_for(register(client, "student"))
    subject = make_subject(client, teacher, enroll=student)

    detail = client.get(f"/api/subjects/{subject['id']}", headers=student)
    assert detail.status_code == 200
    assert detail.json()["units"][0]["title"] == "Foundations"
    assert detail.json()["teacher"]["full_name"]

    forbidden = client.get(f"/api/subjects/{subject['id']}", headers=outsider)
    assert forbidden.status_code == 403

    update = client.patch(
        f"/api/subjects/{subject['id']}/units/{subject['unit_id']}",
        headers=teacher,
        json={"title": "Foundations of Computing", "topics": ["Search", "Complexity"]},
    )
    assert update.status_code == 200
    assert update.json()["title"] == "Foundations of Computing"

    student_edit = client.patch(
        f"/api/subjects/{subject['id']}", headers=student, json={"name": "Hijacked"}
    )
    assert student_edit.status_code == 403

    duplicate = client.post(
        "/api/subjects",
        headers=teacher,
        json={"name": "Duplicate", "code": subject["code"], "semester": 1},
    )
    assert duplicate.status_code == 409

    roster = client.get(f"/api/subjects/{subject['id']}/students", headers=teacher)
    assert roster.status_code == 200
    assert len(roster.json()) == 1


def test_student_can_create_own_subject_with_units(client):
    student = headers_for(register(client, "student"))
    subject = make_subject(client, student)
    assert subject["teacher_id"] is None
    mine = client.get("/api/subjects", headers=student)
    assert any(item["id"] == subject["id"] for item in mine.json())


def test_document_upload_processing_and_privacy(client):
    teacher = headers_for(register(client, "teacher"))
    owner = headers_for(register(client, "student"))
    other = headers_for(register(client, "student"))
    subject = make_subject(client, teacher, enroll=owner)

    upload = client.post(
        "/api/documents/upload",
        headers=owner,
        files={"files": ("private-notes.txt", b"Binary search halves the search space and runs in O(log n).", "text/plain")},
        data={"subject_id": str(subject["id"]), "folder": "Private"},
    )
    assert upload.status_code == 201, upload.text
    doc = upload.json()[0]
    assert doc["status"] in ("processing", "ready")

    detail = client.get(f"/api/documents/{doc['id']}", headers=owner)
    assert detail.status_code == 200
    assert detail.json()["status"] == "ready"
    assert detail.json()["original_filename"] == "private-notes.txt"

    text = client.get(f"/api/documents/{doc['id']}/text", headers=owner)
    assert text.status_code == 200
    assert "Binary search" in text.json()["text"]

    # A student not enrolled in the course must not see the document at all.
    peer = headers_for(register(client, "student", department="Another Department", semester=6))
    blocked = client.get(f"/api/documents/{doc['id']}", headers=peer)
    assert blocked.status_code == 404
    blocked_text = client.get(f"/api/documents/{doc['id']}/text", headers=peer)
    assert blocked_text.status_code == 404
    blocked_download = client.get(f"/api/documents/{doc['id']}/download", headers=peer)
    assert blocked_download.status_code == 404

    # Enrolling in the course shares the material with the peer.
    enrolled = client.post(f"/api/subjects/{subject['id']}/enroll", headers=peer)
    assert enrolled.status_code == 200
    assert client.get(f"/api/documents/{doc['id']}", headers=peer).status_code == 200

    # Owner can delete; an enrolled peer cannot.
    delete_other = client.delete(f"/api/documents/{doc['id']}", headers=peer)
    assert delete_other.status_code == 403
    deleted = client.delete(f"/api/documents/{doc['id']}", headers=owner)
    assert deleted.status_code == 204


def test_private_personal_document_isolation(client):
    owner = headers_for(register(client, "student"))
    other = headers_for(register(client, "student"))
    upload = client.post(
        "/api/documents/upload",
        headers=owner,
        files={"files": ("personal.txt", b"My private study diary entry with revision plans.", "text/plain")},
        data={"folder": "Personal"},
    )
    assert upload.status_code == 201, upload.text
    doc_id = upload.json()[0]["id"]
    assert client.get(f"/api/documents/{doc_id}", headers=other).status_code == 404


def test_upload_validation(client):
    student = headers_for(register(client, "student"))
    unsupported = client.post(
        "/api/documents/upload",
        headers=student,
        files={"files": ("malware.exe", b"MZ...", "application/octet-stream")},
    )
    assert unsupported.status_code == 415

    traversal = client.post(
        "/api/documents/upload",
        headers=student,
        files={"files": ("../../evil.txt", b"Safe content kept outside parent directories.", "text/plain")},
        data={"folder": "../../etc"},
    )
    assert traversal.status_code == 201
    assert traversal.json()[0]["original_filename"] == "evil.txt"
    assert traversal.json()[0]["folder"] not in ("../../etc", "../etc")
    stored = Path(traversal.json()[0]["original_filename"])
    assert stored.name == "evil.txt"
    client.delete(f"/api/documents/{traversal.json()[0]['id']}", headers=student)
