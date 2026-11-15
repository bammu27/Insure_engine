# backend/app/agent/memory.py
"""Chat memory and permanent SQLite message store."""

from __future__ import annotations

import json
from typing import Any, Sequence

from sqlalchemy.orm import Session

from app.db.models.chat import Conversation, Message


def get_or_create_conversation(
    db: Session,
    user_id: int,
    conversation_id: int | None = None,
    title: str = "Insurance Consultation",
    force_new: bool = False,
) -> Conversation:
    """Retrieve an existing conversation or create a new one.

    Resolution order:
    1. conversation_id given and owned by this user -> that conversation
    2. force_new is False -> the user's most recent conversation
    3. otherwise -> a fresh conversation
    """
    if conversation_id:
        conv = (
            db.query(Conversation)
            .filter(Conversation.id == conversation_id, Conversation.user_id == user_id)
            .first()
        )
        if conv:
            return conv

    if not force_new:
        # id is monotonic; created_at can tie when rows are created in the same second
        conv = (
            db.query(Conversation)
            .filter(Conversation.user_id == user_id)
            .order_by(Conversation.id.desc())
            .first()
        )
        if conv:
            return conv

    conv = Conversation(user_id=user_id, title=title)
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return conv


def save_message(
    db: Session,
    conversation_id: int,
    role: str,
    content: str,
    tool_name: str | None = None,
    tool_args: Any = None,
    tool_result: Any = None,
) -> Message:
    """Save a chat message or tool execution event to SQLite."""
    t_args = (
        json.dumps(tool_args, default=str)
        if isinstance(tool_args, (dict, list))
        else tool_args
    )
    t_res = (
        json.dumps(tool_result, default=str)
        if isinstance(tool_result, (dict, list))
        else tool_result
    )

    msg = Message(
        conversation_id=conversation_id,
        role=role,
        content=content,
        tool_name=tool_name,
        tool_args=t_args,
        tool_result=t_res,
    )
    try:
        db.add(msg)
        db.commit()
        db.refresh(msg)
    except Exception:
        db.rollback()  # leave the session usable for the rest of the request
        raise
    return msg


def get_recent_messages(
    db: Session,
    conversation_id: int,
    limit: int = 10,
    roles: Sequence[str] | None = None,
) -> list[dict[str, Any]]:
    """Return the most recent messages, oldest first, formatted for the LLM.

    roles: optional filter, e.g. ("user", "assistant"). The filter is applied
    in the query BEFORE the limit, so tool rows do not use up window slots.
    """
    query = db.query(Message).filter(Message.conversation_id == conversation_id)
    if roles:
        query = query.filter(Message.role.in_(list(roles)))

    msgs = (
        query
        .order_by(Message.id.desc())  # stable ordering, unlike created_at
        .limit(limit)
        .all()
    )
    msgs.reverse()

    return [
        {
            "role": m.role,
            "content": m.content,
            "tool_name": m.tool_name,
            "tool_result": m.tool_result,
        }
        for m in msgs
    ]