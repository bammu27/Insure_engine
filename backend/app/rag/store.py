# backend/app/rag/store.py
"""Storage and database operations for policy document chunks and FTS5 index.
"""

from __future__ import annotations
import json
import re
from typing import Any
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.db.models.rag import DocChunk


def clean_fts_query(query: str) -> str:
    """Sanitize user query for SQLite FTS5 MATCH syntax."""
    # Keep alphanumeric characters and spaces
    words = re.findall(r"\w+", query)
    if not words:
        return ""
    # Search each word or word prefix
    return " OR ".join(f'"{w}"*' for w in words)


def save_chunks(db: Session, chunks_data: list[dict[str, Any]]) -> int:
    """Save chunk records and update FTS5 virtual table."""
    count = 0
    for item in chunks_data:
        raw_emb = item.get("embedding", [])
        clean_emb = [float(x) for x in raw_emb] if raw_emb else None
        embedding_json = json.dumps(clean_emb) if clean_emb else None
        chunk = DocChunk(
            product_slug=item["product_slug"],
            product_name=item["product_name"],
            category=item.get("category", ""),
            heading_path=item["heading_path"],
            text=item["text"],
            chunk_index=item["chunk_index"],
            doc_type=item.get("doc_type", "product"),
            embedding_json=embedding_json,
        )
        db.add(chunk)
        db.flush()

        # Insert into FTS5
        db.execute(
            text(
                """
                INSERT INTO doc_chunks_fts (chunk_id, product_slug, product_name, heading_path, text)
                VALUES (:chunk_id, :product_slug, :product_name, :heading_path, :text)
                """
            ),
            {
                "chunk_id": str(chunk.id),
                "product_slug": chunk.product_slug,
                "product_name": chunk.product_name,
                "heading_path": chunk.heading_path,
                "text": chunk.text,
            },
        )
        count += 1

    db.commit()
    return count


def clear_all_chunks(db: Session) -> None:
    """Clear all RAG chunks and FTS index."""
    db.query(DocChunk).delete()
    db.execute(text("DELETE FROM doc_chunks_fts;"))
    db.commit()


def search_fts(db: Session, query: str, limit: int = 10, product_slug: str | None = None) -> list[tuple[int, float]]:
    """Query FTS5 table using BM25 ranking. Returns list of (chunk_id, score)."""
    fts_match = clean_fts_query(query)
    if not fts_match:
        return []

    sql = """
        SELECT chunk_id, bm25(doc_chunks_fts) as rank
        FROM doc_chunks_fts
        WHERE doc_chunks_fts MATCH :match_expr
    """
    params: dict[str, Any] = {"match_expr": fts_match}

    if product_slug:
        sql += " AND product_slug = :product_slug"
        params["product_slug"] = product_slug

    sql += " ORDER BY rank LIMIT :limit"
    params["limit"] = limit

    try:
        rows = db.execute(text(sql), params).fetchall()
        # In SQLite FTS5 bm25, lower rank value is better (more negative/closer to 0)
        return [(int(r[0]), float(r[1])) for r in rows]
    except Exception:
        return []


def get_chunks_with_embeddings(db: Session, product_slug: str | None = None) -> list[tuple[DocChunk, list[float]]]:
    """Retrieve chunks and parse their vector embeddings."""
    q = db.query(DocChunk)
    if product_slug:
        q = q.filter(DocChunk.product_slug == product_slug)
    chunks = q.all()
    results = []
    for c in chunks:
        if c.embedding_json:
            try:
                emb = json.loads(c.embedding_json)
                results.append((c, emb))
            except Exception:
                continue
    return results
