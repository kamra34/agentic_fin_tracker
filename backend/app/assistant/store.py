"""Conversations with the assistant, kept in the database so they are there next time."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.assistant import ChatConversation, ChatMessage

# How much of a conversation the coordinator is shown again on a follow-up question.
HISTORY_TURNS = 16
_FINDING_CHARS = 2500


def list_conversations(db: Session, user_id: int, limit: int = 60) -> List[Dict[str, Any]]:
    rows = (
        db.query(ChatConversation)
        .filter(ChatConversation.user_id == user_id)
        .order_by(ChatConversation.updated_at.desc(), ChatConversation.id.desc())
        .limit(limit)
        .all()
    )
    return [{"id": c.id, "title": c.title, "updated_at": _iso(c.updated_at)} for c in rows]


def get_conversation(db: Session, user_id: int, conversation_id: int) -> Optional[ChatConversation]:
    return (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conversation_id, ChatConversation.user_id == user_id)
        .first()
    )


def conversation_payload(conversation: ChatConversation) -> Dict[str, Any]:
    return {
        "id": conversation.id,
        "title": conversation.title,
        "updated_at": _iso(conversation.updated_at),
        "messages": [
            {"id": m.id, "role": m.role, "content": m.content, "meta": m.meta or {}, "created_at": _iso(m.created_at)}
            for m in conversation.messages
        ],
    }


def start_or_continue(db: Session, user_id: int, conversation_id: Optional[int], question: str) -> ChatConversation:
    """The conversation this question belongs to, with the question saved as its newest message."""
    conversation = get_conversation(db, user_id, conversation_id) if conversation_id else None
    if conversation is None:
        conversation = ChatConversation(user_id=user_id, title=_first_title(question))
        db.add(conversation)
        db.flush()
    db.add(ChatMessage(conversation_id=conversation.id, role="user", content=question))
    conversation.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(conversation)
    return conversation


def save_answer(db: Session, conversation_id: int, content: str, meta: Dict[str, Any]) -> int:
    message = ChatMessage(conversation_id=conversation_id, role="assistant", content=content, meta=meta)
    db.add(message)
    conversation = db.get(ChatConversation, conversation_id)
    if conversation:
        conversation.updated_at = datetime.utcnow()
    db.commit()
    return message.id


def rename(db: Session, conversation: ChatConversation, title: str) -> None:
    conversation.title = (title or "").strip()[:200] or "New chat"
    db.commit()


def history_for_model(conversation: ChatConversation) -> List[Dict[str, str]]:
    """
    Earlier turns as plain text for the coordinator, oldest first, ending with the new question.

    An earlier answer carries a short note of the figures the specialists found for it, so a
    follow-up like "and the month before?" can build on them without asking for everything again.
    """
    turns: List[Dict[str, str]] = []
    for m in conversation.messages[-HISTORY_TURNS:]:
        text = m.content or ""
        if m.role == "assistant":
            findings = (m.meta or {}).get("findings") or []
            if findings:
                notes = "\n\n".join(
                    f"{f.get('agent', 'Specialist')} was asked: {f.get('question', '')}\n{(f.get('report') or '')[:_FINDING_CHARS]}"
                    for f in findings
                )
                text += f"\n\n[Working notes for this answer, never shown to the user]\n{notes}"
            if not text.strip():
                continue
        turns.append({"role": "assistant" if m.role == "assistant" else "user", "content": text})
    while turns and turns[0]["role"] != "user":
        turns.pop(0)
    return turns


def _first_title(question: str) -> str:
    title = " ".join((question or "").split())
    return (title[:57] + "…") if len(title) > 58 else (title or "New chat")


def _iso(value: Optional[datetime]) -> Optional[str]:
    return value.isoformat() + "Z" if value else None
