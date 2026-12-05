"""AI notes generation, saved notes, section regeneration and exports."""
from __future__ import annotations

import re
import copy

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select

from app.core.deps import CurrentUser, DbSession, assert_subject_access, record_audit
from app.models import Document, GeneratedNote, SyllabusUnit
from app.schemas import NoteOut, NotesRequest, RegenerateSectionRequest
from app.services.ai_features import generate_notes, regenerate_section
from app.services.exports import markdown_to_docx, markdown_to_pdf
from app.services.rag import build_context, retrieve_chunks, subject_context

router = APIRouter(prefix="/ai", tags=["ai-notes"])


def _markdown_from_note(note: GeneratedNote) -> str:
    parts = [f"# {note.title}", ""]
    for section in note.sections or []:
        parts.append(f"## {section.get('heading', '')}")
        parts.append(section.get("content", ""))
        parts.append("")
    if note.sources:
        parts.append("## Source documents")
        for source in note.sources:
            parts.append(f"- {source.get('filename')} (page {source.get('page') or 1})")
    return "\n".join(parts)


def _note_dict(note: GeneratedNote) -> dict:
    return {
        "id": note.id,
        "subject_id": note.subject_id,
        "unit_id": note.unit_id,
        "title": note.title,
        "note_format": note.note_format,
        "detail_level": note.detail_level,
        "language": note.language,
        "content": note.content,
        "sections": note.sections or [],
        "sources": note.sources or [],
        "model": note.model,
        "created_at": note.created_at,
        "updated_at": note.updated_at,
    }


def _render_content(sections: list[dict], payload: dict) -> str:
    parts: list[str] = []
    for section in sections:
        parts.append(f"## {section['heading']}\n\n{section['content']}")
    definitions = payload.get("key_definitions") or []
    if definitions:
        parts.append("## Key definitions")
        for item in definitions:
            if isinstance(item, dict):
                parts.append(f"- **{item.get('term', '')}** — {item.get('definition', '')}")
    exam_points = payload.get("exam_points") or []
    if exam_points:
        parts.append("## Important examination points")
        parts.extend(f"- {point}" for point in exam_points)
    memory = payload.get("memory_aids") or []
    if memory:
        parts.append("## Memory aids")
        parts.extend(f"- {item}" for item in memory)
    return "\n\n".join(parts)


@router.post("/generate-notes", response_model=NoteOut, status_code=status.HTTP_201_CREATED)
def create_notes(payload: NotesRequest, db: DbSession, user: CurrentUser, request: Request):
    subject = assert_subject_access(db, user, payload.subject_id)
    unit = None
    if payload.unit_id is not None:
        unit = db.get(SyllabusUnit, payload.unit_id)
        if unit is None or unit.subject_id != subject.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unit does not belong to this subject")

    if payload.document_ids:
        allowed = db.scalars(
            select(Document).where(Document.id.in_(payload.document_ids), Document.status == "ready")
        ).all()
        # Retrieval enforces user visibility; reject silently inaccessible ids.
        visible = retrieve_chunks(
            db,
            user,
            query=f"{subject.name} {unit.title if unit else ''} notes",
            subject_id=subject.id,
            unit_ids=[unit.id] if unit else None,
            document_ids=payload.document_ids,
            top_k=8,
        )
        if not visible:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "None of the selected documents are processed or accessible. Wait for processing to finish.",
            )
        material_context = build_context(visible)
        sources = [
            {"document_id": c["document_id"], "filename": c["filename"], "page": c["page"]}
            for c in visible
        ]
    else:
        retrieved = retrieve_chunks(
            db,
            user,
            query=f"{subject.name} {unit.title if unit else 'syllabus'} important concepts",
            subject_id=subject.id,
            unit_ids=[unit.id] if unit else None,
            top_k=8,
        )
        material_context = build_context(retrieved)
        sources = [
            {"document_id": c["document_id"], "filename": c["filename"], "page": c["page"]}
            for c in retrieved
        ]

    payload_ai = generate_notes(
        db,
        user,
        subject_name=subject.name,
        subject_id=subject.id,
        unit_title=unit.title if unit else None,
        note_format=payload.note_format,
        detail_level=payload.detail_level,
        language=payload.language,
        instructions=payload.instructions,
        context=subject_context(db, subject.id, [unit.id] if unit else None),
        material_context=material_context,
    )
    note = GeneratedNote(
        user_id=user.id,
        subject_id=subject.id,
        unit_id=unit.id if unit else None,
        title=payload_ai["title"],
        note_format=payload.note_format,
        detail_level=payload.detail_level,
        language=payload.language,
        sections=payload_ai["sections"],
        content=_render_content(payload_ai["sections"], payload_ai),
        sources=sources,
        model=payload_ai["model"],
    )
    db.add(note)
    record_audit(db, user, "ai.notes.generate", "note", None, {"subject_id": subject.id}, request)
    db.commit()
    db.refresh(note)
    return _note_dict(note)


@router.get("/notes", response_model=list[NoteOut])
def list_notes(db: DbSession, user: CurrentUser, subject_id: int | None = None):
    stmt = select(GeneratedNote).where(GeneratedNote.user_id == user.id)
    if subject_id is not None:
        stmt = stmt.where(GeneratedNote.subject_id == subject_id)
    notes = db.scalars(stmt.order_by(GeneratedNote.id.desc())).all()
    return [_note_dict(n) for n in notes]


@router.get("/notes/{note_id}", response_model=NoteOut)
def get_note(note_id: int, db: DbSession, user: CurrentUser):
    note = db.get(GeneratedNote, note_id)
    if note is None or note.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Note not found")
    return _note_dict(note)


@router.post("/notes/{note_id}/regenerate-section", response_model=NoteOut)
def regenerate_note_section(
    note_id: int, payload: RegenerateSectionRequest, db: DbSession, user: CurrentUser
):
    note = db.get(GeneratedNote, note_id)
    if note is None or note.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Note not found")
    section = next((s for s in note.sections if s.get("heading") == payload.heading), None)
    if section is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Section not found")
    retrieved = retrieve_chunks(
        db,
        user,
        query=f"{payload.heading} {section.get('content', '')[:400]}",
        subject_id=note.subject_id,
        top_k=5,
    )
    context = build_context(retrieved) or subject_context(db, note.subject_id)
    new_content = regenerate_section(
        db,
        user,
        heading=payload.heading,
        current_content=section.get("content", ""),
        instruction=payload.instructions,
        context=context,
    )
    # Deep-copy before mutating so SQLAlchemy detects the JSON column change.
    sections = copy.deepcopy(note.sections)
    for item in sections:
        if item.get("heading") == payload.heading:
            item["content"] = new_content
            break
    note.sections = sections
    note.content = _render_content(
        sections, {"key_definitions": [], "exam_points": [], "memory_aids": []}
    )
    db.commit()
    db.refresh(note)
    return _note_dict(note)


@router.patch("/notes/{note_id}", response_model=NoteOut)
def edit_note(note_id: int, payload: dict, db: DbSession, user: CurrentUser):
    note = db.get(GeneratedNote, note_id)
    if note is None or note.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Note not found")
    title = payload.get("title")
    content = payload.get("content")
    if isinstance(title, str) and title.strip():
        note.title = title.strip()[:240]
    if isinstance(content, str) and content.strip():
        note.content = content
        # Preserve structured sections by parsing "## " headings from the edited markdown.
        sections = []
        chunks = re.split(r"^##\s+", content, flags=re.MULTILINE)
        for chunk in chunks[1:]:
            lines = chunk.split("\n", 1)
            sections.append(
                {
                    "heading": lines[0].strip(),
                    "content": lines[1].strip() if len(lines) > 1 else "",
                    "importance": "normal",
                }
            )
        if sections:
            note.sections = sections
    db.commit()
    db.refresh(note)
    return _note_dict(note)


@router.get("/notes/{note_id}/export")
def export_note(note_id: int, db: DbSession, user: CurrentUser, format: str = "pdf"):
    note = db.get(GeneratedNote, note_id)
    if note is None or note.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Note not found")
    if format not in ("pdf", "docx"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "format must be pdf or docx")
    stamp = note.created_at.strftime("%Y-%m-%d") if note.created_at else ""
    subtitle = f"EduMind AI • {note.note_format.replace('_', ' ').title()} • {stamp}"
    buffer = (
        markdown_to_pdf(note.title, note.content, subtitle)
        if format == "pdf"
        else markdown_to_docx(note.title, note.content, subtitle)
    )
    media = "application/pdf" if format == "pdf" else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    filename = re.sub(r"[^A-Za-z0-9_-]+", "-", note.title).strip("-")[:60] or "edumind-notes"
    return StreamingResponse(
        buffer,
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="{filename}.{format}"'},
    )


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(note_id: int, db: DbSession, user: CurrentUser):
    note = db.get(GeneratedNote, note_id)
    if note is None or note.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Note not found")
    db.delete(note)
    db.commit()
    return None
