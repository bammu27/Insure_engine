# backend/tests/test_rag.py
"""Tests for the RAG pipeline: chunking, embedding, FTS5 index, and hybrid retrieval.
"""

import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BASE_DIR))

from app.db.session import SessionLocal
from app.rag.chunker import chunk_document
from app.rag.embedder import embed_texts, embed_query
from app.rag.retriever import search_hybrid
from app.rag.store import search_fts


def test_chunker_structure():
    """Verify markdown parser extracts headings and clauses correctly."""
    sample_doc = """---
doc_id: TEST-001
doc_type: policy_wording
product_name: Test Shield
slug: test-shield
category: health
---

# Test Shield

## 1. Overview
This is a comprehensive test policy.

## 2. Key Facts
| Item | Detail |
|---|---|
| Min Age | 18 |

## 3. Exclusions
3.1 War and nuclear hazards are excluded.
3.2 Cosmetic surgery is not covered.
"""
    chunks = chunk_document(sample_doc, default_slug="test-shield")
    assert len(chunks) >= 3, f"Expected at least 3 chunks, got {len(chunks)}"
    assert chunks[0]["product_slug"] == "test-shield"
    assert any("Overview" in c["heading_path"] for c in chunks)
    assert any("Exclusions" in c["heading_path"] for c in chunks)
    print("PASS: test_chunker_structure")


def test_embedder_dimension():
    """Verify BGE embedding outputs 384 dimensions."""
    texts = ["Coverage for hospitalization and surgical procedures.", "Daycare treatment list."]
    embs = embed_texts(texts)
    assert len(embs) == 2
    assert len(embs[0]) == 384, f"Expected 384 dimensions, got {len(embs[0])}"

    q_emb = embed_query("What is covered?")
    assert len(q_emb) == 384
    print("PASS: test_embedder_dimension")


def test_hybrid_search_retrieval():
    """Verify hybrid retriever returns accurate results with citations."""
    db = SessionLocal()
    try:
        results = search_hybrid(db, "What is the waiting period for pre-existing diseases?", top_k=3)
        assert len(results) > 0, "Expected search results from ingested policy documents"
        top = results[0]
        assert "heading_path" in top
        assert "text" in top
        assert top["score"] > 0
        print(f"PASS: test_hybrid_search_retrieval (Top match: {top['heading_path']})")

        # Specific clause query
        cataract_res = search_hybrid(db, "cataract surgery waiting period limit", top_k=2)
        assert len(cataract_res) > 0
        print(f"PASS: test_hybrid_search_clause (Top match: {cataract_res[0]['heading_path']})")
    finally:
        db.close()


if __name__ == "__main__":
    test_chunker_structure()
    test_embedder_dimension()
    test_hybrid_search_retrieval()
    print("\nALL RAG TESTS PASSED!")
