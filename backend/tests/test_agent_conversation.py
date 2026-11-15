# backend/tests/test_agent_conversation.py
"""Tests for the end-to-end agentic conversation loop and memory persistence.
"""

import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BASE_DIR))

from app.db.session import SessionLocal
from app.db.models.user import User
from app.db.models.chat import Conversation, Message
from app.agent.loop import run_agent_query
from tests.test_agent_tools import get_or_create_test_user


def test_agent_policy_question_with_citations():
    """Test policy document question answering with citation injection."""
    db = SessionLocal()
    try:
        user = get_or_create_test_user(db)
        query = "What is the waiting period for pre-existing disease in Clearview Health?"
        result = run_agent_query(query, user_id=user.id)

        assert "reply" in result
        assert len(result["reply"]) > 20
        assert "conversation_id" in result
        assert len(result["citations"]) > 0
        assert "Clearview" in result["reply"] or "waiting" in result["reply"].lower()
        print(f"PASS: test_agent_policy_question_with_citations (Citations: {result['citations'][:2]})")

        # Verify messages table has persisted history
        conv_id = result["conversation_id"]
        messages = db.query(Message).filter(Message.conversation_id == conv_id).all()
        assert len(messages) >= 2, f"Expected user + assistant messages in SQLite, got {len(messages)}"
        print(f"PASS: SQLite message persistence verified ({len(messages)} messages recorded in conversation #{conv_id})")
    finally:
        db.close()


def test_agent_premium_quote_flow():
    """Test natural language premium quote request."""
    db = SessionLocal()
    try:
        user = get_or_create_test_user(db)
        query = "Calculate premium quote for Anchor Term Life with 1 crore cover"
        result = run_agent_query(query, user_id=user.id)

        assert "reply" in result
        assert "Sum Insured" in result["reply"] or "quote" in result["reply"].lower()
        print("PASS: test_agent_premium_quote_flow")
    finally:
        db.close()


def test_agent_multi_turn_continuity():
    """Test sending multiple consecutive queries to the same conversation."""
    db = SessionLocal()
    try:
        user = get_or_create_test_user(db)
        r1 = run_agent_query("What insurance plans are available?", user_id=user.id)
        conv_id = r1["conversation_id"]

        r2 = run_agent_query(
            "Can you recommend the best plan for my profile?",
            user_id=user.id,
            conversation_id=conv_id,
        )
        assert r2["conversation_id"] == conv_id
        assert "recommend" in r2["reply"].lower()

        # Check total messages in conversation
        count = db.query(Message).filter(Message.conversation_id == conv_id).count()
        assert count >= 4, f"Expected at least 4 messages in continuous session, got {count}"
        print(f"PASS: test_agent_multi_turn_continuity (Session #{conv_id} holds {count} messages)")
    finally:
        db.close()


if __name__ == "__main__":
    test_agent_policy_question_with_citations()
    test_agent_premium_quote_flow()
    test_agent_multi_turn_continuity()
    print("\nALL AGENT CONVERSATION TESTS PASSED!")

