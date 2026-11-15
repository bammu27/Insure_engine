# backend/scripts/run_all_tests.py
"""Unified end-to-end test suite runner for Insurance Assistant.

Tests RAG hybrid retrieval, actuarial rules engine, agent tools,
conversation persistence, and FastAPI REST endpoints.

Usage:
    uv run python scripts/run_all_tests.py
"""

from __future__ import annotations
import sys
import time
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BASE_DIR))

from fastapi.testclient import TestClient
from app.main import app
from app.db.session import SessionLocal
from app.db.models.rag import DocChunk
from scripts.ingest_docs import ingest_policy_documents
import tests.test_rag as test_rag
import tests.test_agent_tools as test_agent_tools
import tests.test_agent_conversation as test_agent_conversation


def run_api_e2e_test():
    """Test full API journey with HTTP client."""
    print("\n--- Running FastAPI End-to-End Workflow Test ---")
    client = TestClient(app)

    # 1. Register a realistic user
    email = f"test_{int(time.time())}@example.com"
    reg_payload = {
        "email": email,
        "password": "password123",
        "full_name": "Alexander Stone",
        "phone": f"+9198{int(time.time()) % 100000000:08d}",
        "dob": "1994-08-20",
        "gender": "Male",
        "city": "Pune",
        "state": "Maharashtra",
        "occupation": "Financial Analyst",
        "annual_income": 1200000.0,
        "smoker": False,
        "existing_conditions": [],
    }
    res_reg = client.post("/auth/register", json=reg_payload)
    assert res_reg.status_code == 201, f"Register failed: {res_reg.text}"
    token = res_reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    print("  [OK] User registration successful")

    # 2. Query profile
    res_me = client.get("/users/me", headers=headers)
    assert res_me.status_code == 200
    user_data = res_me.json()
    assert user_data["full_name"] == "Alexander Stone"
    print(f"  [OK] /users/me returned profile (computed age: {user_data['age']})")

    # 3. Browse products
    res_prod = client.get("/products/")
    assert res_prod.status_code == 200
    products = res_prod.json()
    assert len(products) > 0
    print(f"  [OK] /products/ returned {len(products)} available insurance plans")

    # 4. Purchase policy with automated quote
    purchase_payload = {
        "product_slug": "anchor-term-life",
        "sum_insured": 5000000.0,
        "frequency": "annual",
    }
    res_buy = client.post("/policies/", json=purchase_payload, headers=headers)
    assert res_buy.status_code == 201, f"Purchase failed: {res_buy.text}"
    policy_data = res_buy.json()
    policy_id = policy_data["policy_id"]
    print(f"  [OK] /policies/ purchase approved (Policy #{policy_id}, Annual Premium: INR {policy_data['premium']:,.2f})")

    # 5. File a claim
    claim_payload = {
        "policy_id": policy_id,
        "document_name": "Accident_Report.pdf",
        "amount_requested": 15000.0,
    }
    res_claim = client.post("/claims/", json=claim_payload, headers=headers)
    assert res_claim.status_code == 201
    claim_id = res_claim.json()["id"]
    print(f"  [OK] /claims/ submitted claim #{claim_id}")

    # 6. Conversational Agent query via HTTP
    chat_payload = {"message": "What is the waiting period for pre-existing disease in Clearview Health?"}
    res_chat = client.post("/chat/", json=chat_payload, headers=headers)
    assert res_chat.status_code == 200
    chat_resp = res_chat.json()
    assert len(chat_resp["citations"]) > 0
    print(f"  [OK] /chat/ agent loop responded with {len(chat_resp['citations'])} verified citations")

    # 7. Check conversation session persistence
    conv_id = chat_resp["conversation_id"]
    res_hist = client.get(f"/chat/conversations/{conv_id}", headers=headers)
    assert res_hist.status_code == 200
    hist = res_hist.json()
    assert len(hist["messages"]) >= 2
    print(f"  [OK] /chat/conversations/{conv_id} session persistence verified ({len(hist['messages'])} messages)")

    print("PASS: run_api_e2e_test")


def main():
    start_time = time.time()
    print("=" * 70)
    print("    HALDEN ASSURANCE INSURANCE ENGINE — END-TO-END TEST SUITE")
    print("=" * 70)

    # 1. Ensure RAG corpus is populated
    db = SessionLocal()
    chunk_count = db.query(DocChunk).count()
    db.close()
    if chunk_count == 0:
        print("\nIngesting policy documents into SQLite + FTS5...")
        ingest_policy_documents()
    else:
        print(f"\nRAG corpus ready: {chunk_count} chunks indexed in SQLite.")

    # 2. Run test suites
    print("\n--- Running RAG Pipeline Tests ---")
    test_rag.test_chunker_structure()
    test_rag.test_embedder_dimension()
    test_rag.test_hybrid_search_retrieval()

    print("\n--- Running Agent Tools Tests ---")
    test_agent_tools.test_tool_search_policy_docs()
    test_agent_tools.test_tool_check_eligibility()
    test_agent_tools.test_tool_get_premium_quote()
    test_agent_tools.test_tool_claim_lifecycle()

    print("\n--- Running Agent Conversation Tests ---")
    test_agent_conversation.test_agent_policy_question_with_citations()
    test_agent_conversation.test_agent_premium_quote_flow()
    test_agent_conversation.test_agent_multi_turn_continuity()

    # 3. Run FastAPI REST journey
    run_api_e2e_test()

    duration = time.time() - start_time
    print("\n" + "=" * 70)
    print(f"    SUCCESS: ALL TEST SUITES PASSED in {duration:.2f}s!")
    print("=" * 70 + "\n")


if __name__ == "__main__":
    main()
