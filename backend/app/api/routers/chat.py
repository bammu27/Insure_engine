# backend/app/api/routers/chat.py
"""Chat router providing conversational intelligence, tool execution, and session history.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.db.models.user import User
from app.db.models.chat import Conversation, Message
from app.agent.loop import run_agent_query

router = APIRouter()


class ChatMessageRequest(BaseModel):
    message: str
    conversation_id: int | None = None
    fast_mode: bool = False


@router.post("/", response_model=dict)
def chat_endpoint(payload: ChatMessageRequest, current_user: User = Depends(get_current_user)):
    """Send user message to agent loop, execute relevant tools, and return response with citations."""
    result = run_agent_query(
        query=payload.message,
        user_id=current_user.id,
        conversation_id=payload.conversation_id,
        fast_mode=payload.fast_mode,
    )
    result["user_id"] = current_user.id
    return result


@router.get("/conversations", response_model=list[dict])
def list_my_conversations(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Retrieve all conversations for the authenticated user."""
    convs = (
        db.query(Conversation)
        .filter(Conversation.user_id == current_user.id)
        .order_by(Conversation.created_at.desc())
        .all()
    )
    return [
        {
            "id": c.id,
            "title": c.title,
            "created_at": c.created_at.isoformat() if c.created_at else None,
            "updated_at": c.updated_at.isoformat() if c.updated_at else None,
        }
        for c in convs
    ]


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Permanently delete a conversation and all its messages (cascade)."""
    conv = (
        db.query(Conversation)
        .filter(Conversation.id == conversation_id, Conversation.user_id == current_user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    db.delete(conv)
    db.commit()


@router.get("/conversations/{conversation_id}", response_model=dict)
def get_conversation_history(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve full message history for a specific conversation."""
    conv = (
        db.query(Conversation)
        .filter(Conversation.id == conversation_id, Conversation.user_id == current_user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    messages = (
        db.query(Message)
        .filter(Message.conversation_id == conv.id)
        .order_by(Message.created_at.asc())
        .all()
    )
    return {
        "id": conv.id,
        "title": conv.title,
        "created_at": conv.created_at.isoformat() if conv.created_at else None,
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "tool_name": m.tool_name,
                "tool_args": m.tool_args,
                "tool_result": m.tool_result,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in messages
        ],
    }
