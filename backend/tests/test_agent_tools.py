# backend/tests/test_agent_tools.py
"""Tests for agentic tools: RAG lookup, actuarial quotes, eligibility, policy claims.
"""

import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BASE_DIR))

from datetime import date
from app.db.session import SessionLocal
from app.db.models.user import User
from app.db.models.product import Product
from app.db.models.policy import Policy
from app.db.models.claim import Claim
from app.core.security import hash_password
from app.agent.tools.registry import execute_tool
from app.rules.calculator import check_product_eligibility, calculate_premium_quote


def get_or_create_test_user(db):
    user = db.query(User).filter(User.email == "agent_test_user@example.com").first()
    if not user:
        user = User(
            email="agent_test_user@example.com",
            hashed_password=hash_password("testpass123"),
            role="user",
            full_name="Sarah Connor",
            phone="+919876543210",
            dob=date(1992, 4, 10),
            gender="Female",
            city="Mumbai",
            state="Maharashtra",
            occupation="Cybersecurity Analyst",
            annual_income=1500000.0,
            smoker=False,
            existing_conditions=["Mild Hypertension"],
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


def test_tool_search_policy_docs():
    db = SessionLocal()
    try:
        user = get_or_create_test_user(db)
        res = execute_tool(
            "search_policy_docs",
            {"query": "maternity waiting period and newborn baby cover"},
            db=db,
            user_id=user.id,
        )
        assert "results" in res
        assert len(res["results"]) > 0
        print(f"PASS: test_tool_search_policy_docs (Found {len(res['results'])} matches)")
    finally:
        db.close()


def test_tool_check_eligibility():
    db = SessionLocal()
    try:
        user = get_or_create_test_user(db)

        # Standard eligible request
        res1 = execute_tool(
            "check_eligibility",
            {"product_slug": "anchor-term-life", "sum_insured": 5000000.0},
            db=db,
            user_id=user.id,
        )
        assert res1["eligible"] is True

        # Ineligible due to cover below minimum
        res2 = execute_tool(
            "check_eligibility",
            {"product_slug": "anchor-term-life", "sum_insured": 500000.0},
            db=db,
            user_id=user.id,
        )
        assert res2["eligible"] is False
        print("PASS: test_tool_check_eligibility (Valid and invalid boundaries tested)")
    finally:
        db.close()


def test_tool_get_premium_quote():
    db = SessionLocal()
    try:
        user = get_or_create_test_user(db)
        res = execute_tool(
            "get_premium_quote",
            {"product_slug": "anchor-term-life", "sum_insured": 10000000.0, "frequency": "annual"},
            db=db,
            user_id=user.id,
        )
        assert res["sum_insured"] == 10000000.0
        assert res["total_annual_premium"] > 0
        assert res["gst_18_pct"] > 0
        print(f"PASS: test_tool_get_premium_quote (Total: INR {res['total_annual_premium']:,.2f})")
    finally:
        db.close()


def test_tool_claim_lifecycle():
    db = SessionLocal()
    try:
        user = get_or_create_test_user(db)
        prod = db.query(Product).first()

        # Create policy if user has none
        policy = db.query(Policy).filter(Policy.user_id == user.id).first()
        if not policy:
            policy = Policy(
                user_id=user.id,
                product_id=prod.id,
                sum_insured=2000000.0,
                premium=15000.0,
                status="active",
            )
            db.add(policy)
            db.commit()
            db.refresh(policy)

        # File a claim
        claim_res = execute_tool(
            "file_claim",
            {
                "policy_id": policy.id,
                "document_name": "Hospital_Bills.pdf",
                "amount_requested": 42000.0,
            },
            db=db,
            user_id=user.id,
        )
        assert claim_res["status"] == "success"
        claim_id = claim_res["claim_id"]

        # Check claim status
        status_res = execute_tool("get_claim_status", {"claim_id": claim_id}, db=db, user_id=user.id)
        assert status_res["status"] == "submitted"
        assert status_res["amount_requested"] == 42000.0
        print(f"PASS: test_tool_claim_lifecycle (Claim #{claim_id} filed & queried)")
    finally:
        db.close()


if __name__ == "__main__":
    test_tool_search_policy_docs()
    test_tool_check_eligibility()
    test_tool_get_premium_quote()
    test_tool_claim_lifecycle()
    print("\nALL AGENT TOOLS TESTS PASSED!")
