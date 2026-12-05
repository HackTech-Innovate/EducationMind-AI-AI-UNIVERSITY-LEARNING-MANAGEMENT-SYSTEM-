"""RAG document chatbot with conversations, citations and privacy boundaries."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.core.deps import CurrentUser, DbSession, assert_subject_access
from app.models import ChatMessage, Conversation
from app.schemas import (
    ChatMessageOut,
    ChatRequest,
    ChatResponse,
    ConversationDetail,
    ConversationOut,
)
from app.services.ai_features import answer_question
from app.services.rag import build_context, citations_from_chunks, retrieve_chunks

router = APIRouter(prefix="/ai", tags=["ai-chat"])


def _conversation_out(db, conversation: Conversation) -> dict:
    count = int(
        db.scalar(
            select(func.count(ChatMessage.id)).where(ChatMessage.conversation_id == conversation.id)
        )
        or 0
    )
    return {
        "id": conversation.id,
        "title": conversation.title,
        "subject_id": conversation.subject_id,
        "strict_mode": conversation.strict_mode,
        "updated_at": conversation.updated_at,
        "message_count": count,
    }


@router.post("/chat", response_model=ChatResponse)
def chat(payload: ChatRequest, db: DbSession, user: CurrentUser):
    conversation = None
    if payload.conversation_id is not None:
        conversation = db.get(Conversation, payload.conversation_id)
        if conversation is None or conversation.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    else:
        if payload.subject_id is not None:
            assert_subject_access(db, user, payload.subject_id)
        conversation = Conversation(
            user_id=user.id,
            subject_id=payload.subject_id,
            title=payload.message.strip()[:70] or "New conversation",
            strict_mode=payload.strict_mode,
        )
        db.add(conversation)
        db.flush()

    subject_id = conversation.subject_id
    if subject_id is not None:
        assert_subject_access(db, user, subject_id)

    history_rows = db.scalars(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation.id)
        .order_by(ChatMessage.id.desc())
        .limit(10)
    ).all()
    history = [{"role": m.role, "content": m.content} for m in reversed(history_rows)]

    chunks = retrieve_chunks(db, user, payload.message, subject_id=subject_id, top_k=6)
    material_context = build_context(chunks)
    result = answer_question(
        db,
        user,
        question=payload.message,
        history=history,
        material_context=material_context,
        strict=payload.strict_mode,
    )

    cited_ids = set(result.get("cited_chunk_ids") or [])
    used = [c for c in chunks if c["chunk_id"] in cited_ids]
    if not used and result.get("grounded"):
        used = chunks[:3]
    citations = citations_from_chunks(used)

    user_message = ChatMessage(
        conversation_id=conversation.id, role="user", content=payload.message, citations=[]
    )
    assistant_message = ChatMessage(
        conversation_id=conversation.id,
        role="assistant",
        content=result["answer"],
        citations=citations,
    )
    db.add_all([user_message, assistant_message])
    conversation.strict_mode = payload.strict_mode
    if conversation.title == "New conversation":
        conversation.title = payload.message.strip()[:70]
    db.commit()
    db.refresh(assistant_message)
    return {
        "conversation_id": conversation.id,
        "message": assistant_message,
        "sources_used": len(citations),
    }


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(db: DbSession, user: CurrentUser):
    conversations = db.scalars(
        select(Conversation).where(Conversation.user_id == user.id).order_by(Conversation.updated_at.desc())
    ).all()
    return [_conversation_out(db, c) for c in conversations]


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
def get_conversation(conversation_id: int, db: DbSession, user: CurrentUser):
    conversation = db.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    data = _conversation_out(db, conversation)
    data["messages"] = [
        {
            "id": m.id,
            "role": m.role,
            "content": m.content,
            "citations": m.citations or [],
            "created_at": m.created_at,
        }
        for m in conversation.messages
    ]
    return data


@router.patch("/conversations/{conversation_id}", response_model=ConversationOut)
def rename_conversation(conversation_id: int, payload: dict, db: DbSession, user: CurrentUser):
    conversation = db.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    title = payload.get("title")
    if isinstance(title, str) and title.strip():
        conversation.title = title.strip()[:200]
    if isinstance(payload.get("strict_mode"), bool):
        conversation.strict_mode = payload["strict_mode"]
    db.commit()
    db.refresh(conversation)
    return _conversation_out(db, conversation)


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(conversation_id: int, db: DbSession, user: CurrentUser):
    conversation = db.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    db.delete(conversation)
    db.commit()
    return None
