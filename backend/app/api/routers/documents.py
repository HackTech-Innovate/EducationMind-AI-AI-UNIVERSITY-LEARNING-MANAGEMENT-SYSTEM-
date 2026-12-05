"""Secure document upload, background processing, listing, preview and download."""
from __future__ import annotations

import hashlib
import mimetypes
import re
import uuid
from pathlib import Path

from fastapi import (
    APIRouter,
    BackgroundTasks,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select

from app.core.config import settings
from app.core.deps import (
    CurrentUser,
    DbSession,
    assert_subject_access,
    can_access_document,
    is_enrolled,
    record_audit,
    visible_document_filter,
)
from app.models import Document, DocumentChunk, Subject, SyllabusUnit
from app.schemas import DocumentOut, DocumentTextOut
from app.services.documents import ALLOWED_EXTENSIONS
from app.services.rag import process_document
from app.services.serializers import document_payload, document_payloads

router = APIRouter(prefix="/documents", tags=["documents"])

UPLOAD_DIR = settings.storage_dir / "documents"


def _safe_display_name(name: str) -> str:
    name = Path(name).name
    name = re.sub(r"[\x00-\x1f<>:\"/\\|?*]", "_", name).strip().strip(".")
    return (name or "document")[:200]


@router.post("/upload", response_model=list[DocumentOut], status_code=status.HTTP_201_CREATED)
async def upload_documents(
    background: BackgroundTasks,
    db: DbSession,
    user: CurrentUser,
    request: Request,
    files: list[UploadFile] = File(...),
    subject_id: int | None = Form(default=None),
    unit_id: int | None = Form(default=None),
    folder: str = Form(default="General"),
):
    if not files:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No files provided")
    subject = None
    if subject_id is not None:
        subject = assert_subject_access(db, user, subject_id)
        if user.role == "student" and not is_enrolled(db, user.id, subject.id) and subject.created_by != user.id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Enroll in this subject before uploading materials")
    if unit_id is not None:
        unit = db.get(SyllabusUnit, unit_id)
        if unit is None or (subject and unit.subject_id != subject.id):
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unit does not belong to the selected subject")

    folder = _safe_display_name(folder or "General")[:100]
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    limit = settings.max_upload_mb * 1024 * 1024
    created: list[Document] = []

    for upload in files:
        extension = Path(upload.filename or "").suffix.lower().lstrip(".")
        if extension not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                f"Unsupported file type '.{extension}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
            )
        stored_name = f"{uuid.uuid4().hex}.{extension}"
        target = UPLOAD_DIR / stored_name
        size = 0
        checksum = hashlib.sha256()
        try:
            with target.open("wb") as handle:
                while chunk := await upload.read(1024 * 1024):
                    size += len(chunk)
                    if size > limit:
                        raise HTTPException(
                            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                            f"{upload.filename} exceeds the {settings.max_upload_mb} MB upload limit",
                        )
                    checksum.update(chunk)
                    handle.write(chunk)
            if size == 0:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, f"{upload.filename} is empty")
            mime = upload.content_type or mimetypes.guess_type(upload.filename or "")[0] or "application/octet-stream"
            doc = Document(
                owner_id=user.id,
                subject_id=subject.id if subject else None,
                unit_id=unit_id,
                folder=folder,
                original_filename=_safe_display_name(upload.filename or stored_name),
                stored_filename=stored_name,
                file_path=str(target),
                mime_type=mime,
                file_type=extension,
                size_bytes=size,
                checksum=checksum.hexdigest(),
                status="processing",
            )
            db.add(doc)
            db.flush()
            created.append(doc)
        except HTTPException:
            target.unlink(missing_ok=True)
            raise
        except Exception:
            target.unlink(missing_ok=True)
            raise

    record_audit(
        db,
        user,
        "document.upload",
        "document",
        created[0].id if len(created) == 1 else None,
        {"count": len(created), "subject_id": subject_id},
        request,
    )
    db.commit()
    for doc in created:
        db.refresh(doc)
        background.add_task(process_document, doc.id)
    return document_payloads(db, created)


@router.get("", response_model=list[DocumentOut])
def list_documents(
    db: DbSession,
    user: CurrentUser,
    subject_id: int | None = None,
    unit_id: int | None = None,
    folder: str | None = None,
    q: str | None = Query(default=None, max_length=120),
    status_filter: str | None = Query(default=None, alias="status"),
):
    stmt = select(Document)
    visibility = visible_document_filter(user)
    if visibility is not None:
        stmt = stmt.where(visibility)
    if subject_id is not None:
        assert_subject_access(db, user, subject_id)
        stmt = stmt.where(Document.subject_id == subject_id)
    if unit_id is not None:
        stmt = stmt.where(Document.unit_id == unit_id)
    if folder:
        stmt = stmt.where(Document.folder == folder)
    if status_filter:
        stmt = stmt.where(Document.status == status_filter)
    if q:
        term = f"%{q.strip()}%"
        stmt = stmt.where(or_(Document.original_filename.ilike(term), Document.summary.ilike(term)))
    docs = db.scalars(stmt.order_by(Document.id.desc())).all()
    return document_payloads(db, list(docs))


@router.get("/folders")
def list_folders(db: DbSession, user: CurrentUser, subject_id: int | None = None):
    stmt = select(Document.folder, func.count(Document.id), func.coalesce(func.sum(Document.size_bytes), 0))
    visibility = visible_document_filter(user)
    if visibility is not None:
        stmt = stmt.where(visibility)
    if subject_id is not None:
        assert_subject_access(db, user, subject_id)
        stmt = stmt.where(Document.subject_id == subject_id)
    rows = db.execute(stmt.group_by(Document.folder).order_by(Document.folder)).all()
    return [{"name": name, "count": int(count), "size_bytes": int(size)} for name, count, size in rows]


@router.get("/{document_id}", response_model=DocumentOut)
def get_document(document_id: int, db: DbSession, user: CurrentUser):
    doc = db.get(Document, document_id)
    if doc is None or not can_access_document(db, user, doc):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    return document_payload(db, doc)


@router.get("/{document_id}/text", response_model=DocumentTextOut)
def document_text(document_id: int, db: DbSession, user: CurrentUser):
    doc = db.get(Document, document_id)
    if doc is None or not can_access_document(db, user, doc):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    if doc.status != "ready":
        raise HTTPException(status.HTTP_409_CONFLICT, "Document is still processing or failed")
    chunks = db.scalars(
        select(DocumentChunk)
        .where(DocumentChunk.document_id == doc.id)
        .order_by(DocumentChunk.chunk_index)
        .limit(20)
    ).all()
    text = "\n\n".join(
        f"— page {chunk.page_number} —\n{chunk.content}" if chunk.page_number else chunk.content
        for chunk in chunks
    )
    return {"id": doc.id, "text": text[:20000], "page_count": doc.page_count}


@router.get("/{document_id}/download")
def download_document(document_id: int, db: DbSession, user: CurrentUser):
    doc = db.get(Document, document_id)
    if doc is None or not can_access_document(db, user, doc):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    path = Path(doc.file_path)
    if not path.exists():
        raise HTTPException(status.HTTP_410_GONE, "The stored file is no longer available")
    return FileResponse(
        path,
        filename=doc.original_filename,
        media_type=doc.mime_type,
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.post("/{document_id}/reprocess", response_model=DocumentOut)
def reprocess_document(
    document_id: int,
    background: BackgroundTasks,
    db: DbSession,
    user: CurrentUser,
):
    doc = db.get(Document, document_id)
    if doc is None or not can_access_document(db, user, doc):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    if doc.owner_id != user.id and user.role not in ("teacher", "admin"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the owner or a teacher can reprocess")
    doc.status = "processing"
    doc.error_message = None
    db.commit()
    background.add_task(process_document, doc.id)
    return document_payload(db, doc)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(document_id: int, db: DbSession, user: CurrentUser, request: Request):
    doc = db.get(Document, document_id)
    if doc is None or not can_access_document(db, user, doc):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    allowed = doc.owner_id == user.id or user.role == "admin"
    if not allowed and user.role == "teacher" and doc.subject_id:
        subject = db.get(Subject, doc.subject_id)
        allowed = bool(subject and subject.teacher_id == user.id)
    if not allowed:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You cannot delete this document")
    Path(doc.file_path).unlink(missing_ok=True)
    record_audit(db, user, "document.delete", "document", doc.id, {"name": doc.original_filename}, request)
    db.delete(doc)
    db.commit()
    return None
