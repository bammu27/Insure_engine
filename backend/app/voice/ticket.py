# backend/app/voice/ticket.py
"""Single-use, short-lived ticket system for secure WebSocket authentication.

Prevents exposing long-lived JWT access tokens in WebSocket connection URLs or logs.
Tickets are valid for 60 seconds and invalidated immediately upon first use.
"""

from __future__ import annotations
import secrets
import time
from typing import Dict, Tuple

# In-memory store: ticket -> (user_id, expire_timestamp)
_TICKET_STORE: Dict[str, Tuple[int, float]] = {}
TICKET_TTL_SECONDS = 60.0


def create_voice_ticket(user_id: int) -> str:
    """Generate a single-use cryptographically secure ticket for the given user."""
    _cleanup_expired_tickets()
    ticket = secrets.token_urlsafe(32)
    _TICKET_STORE[ticket] = (user_id, time.time() + TICKET_TTL_SECONDS)
    return ticket


def validate_and_consume_ticket(ticket: str) -> int | None:
    """Validate a ticket, consume it (single-use), and return the user_id.

    Returns None if ticket is invalid or expired.
    """
    _cleanup_expired_tickets()
    if not ticket or ticket not in _TICKET_STORE:
        return None
    user_id, expire_time = _TICKET_STORE.pop(ticket)
    if time.time() > expire_time:
        return None
    return user_id


def _cleanup_expired_tickets() -> None:
    """Remove expired tickets from memory."""
    now = time.time()
    expired = [k for k, (_, exp) in _TICKET_STORE.items() if now > exp]
    for k in expired:
        _TICKET_STORE.pop(k, None)
