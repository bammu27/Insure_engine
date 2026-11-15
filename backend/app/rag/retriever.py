# backend/app/rag/retriever.py
"""Hybrid RAG retriever combining FTS5 BM25 keyword search and dense vector search with Reciprocal Rank Fusion (RRF).
"""

from __future__ import annotations
import math
from typing import Any
from sqlalchemy.orm import Session

from app.db.models.rag import DocChunk
from app.rag.embedder import embed_query
from app.rag.store import search_fts, get_chunks_with_embeddings


def cosine_similarity(v1: list[float], v2: list[float]) -> float:
    """Calculate cosine similarity between two normalized vectors."""
    dot = sum(a * b for a, b in zip(v1, v2))
    norm1 = math.sqrt(sum(a * a for a in v1))
    norm2 = math.sqrt(sum(b * b for b in v2))
    if norm1 == 0 or norm2 == 0:
        return 0.0
    return dot / (norm1 * norm2)


def search_hybrid(
    db: Session,
    query: str,
    product_slug: str | None = None,
    top_k: int = 5,
    rrf_k: int = 60,
) -> list[dict[str, Any]]:
    """Execute hybrid search using Reciprocal Rank Fusion (RRF) between FTS5 and vector similarity."""
    if not query.strip():
        return []

    # 1. Keyword search via SQLite FTS5
    fts_results = search_fts(db, query, limit=12, product_slug=product_slug)
    fts_ranked_ids = [chunk_id for chunk_id, _ in fts_results]

    # 2. Dense vector similarity search
    query_vec = embed_query(query)
    all_chunks_with_emb = get_chunks_with_embeddings(db, product_slug=product_slug)

    scored_vector_chunks: list[tuple[DocChunk, float]] = []
    for chunk, emb in all_chunks_with_emb:
        sim = cosine_similarity(query_vec, emb)
        scored_vector_chunks.append((chunk, sim))

    scored_vector_chunks.sort(key=lambda x: x[1], reverse=True)
    vector_ranked_chunks = scored_vector_chunks[:12]
    vector_ranked_ids = [chunk.id for chunk, _ in vector_ranked_chunks]

    # Map chunk id to DocChunk object for quick lookup
    chunk_map: dict[int, DocChunk] = {chunk.id: chunk for chunk, _ in all_chunks_with_emb}

    # If any FTS chunks are not in chunk_map, query them
    missing_ids = [cid for cid in fts_ranked_ids if cid not in chunk_map]
    if missing_ids:
        for c in db.query(DocChunk).filter(DocChunk.id.in_(missing_ids)).all():
            chunk_map[c.id] = c

    # 3. Reciprocal Rank Fusion (RRF)
    rrf_scores: dict[int, float] = {}

    for rank, cid in enumerate(vector_ranked_ids):
        rrf_scores[cid] = rrf_scores.get(cid, 0.0) + (1.0 / (rrf_k + rank + 1))

    for rank, cid in enumerate(fts_ranked_ids):
        rrf_scores[cid] = rrf_scores.get(cid, 0.0) + (1.0 / (rrf_k + rank + 1))

    sorted_fused = sorted(rrf_scores.items(), key=lambda x: x[1], reverse=True)[:top_k]

    results: list[dict[str, Any]] = []
    for cid, score in sorted_fused:
        chunk = chunk_map.get(cid)
        if not chunk:
            continue
        results.append({
            "chunk_id": chunk.id,
            "product_slug": chunk.product_slug,
            "product_name": chunk.product_name,
            "heading_path": chunk.heading_path,
            "text": chunk.text,
            "score": round(score, 5),
            "doc_type": chunk.doc_type,
        })

    return results

