# backend/scripts/ingest_docs.py
"""Ingestion script: Chunks policy documents, generates BGE embeddings, and populates SQLite + FTS5.

Usage:
    uv run python scripts/ingest_docs.py
"""

from __future__ import annotations
import sys
from pathlib import Path

# Add backend directory to path
BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BASE_DIR))

# Locate docs directory (in workspace root or docs/)
WORKSPACE_DIR = BASE_DIR.parent
DOCS_DIR = WORKSPACE_DIR / "docs" / "policy_docs"
if not DOCS_DIR.exists():
    DOCS_DIR = BASE_DIR / "docs" / "policy_docs"

from app.db.session import SessionLocal
from app.db.models.product import Product
from app.rag.chunker import chunk_document
from app.rag.embedder import embed_texts
from app.rag.store import clear_all_chunks, save_chunks


def ingest_policy_documents() -> int:
    if not DOCS_DIR.exists():
        print(f"Error: Policy documents directory not found at {DOCS_DIR}")
        return 0

    md_files = list(DOCS_DIR.glob("*.md"))
    # Filter out README.md
    policy_files = [f for f in md_files if f.name.lower() != "readme.md"]
    print(f"Found {len(policy_files)} policy documents in {DOCS_DIR}")

    db = SessionLocal()
    try:
        print("Clearing existing chunks and FTS index...")
        clear_all_chunks(db)

        all_chunks: list[dict] = []
        products_seen: dict[str, str] = {}

        for pf in policy_files:
            content = pf.read_text(encoding="utf-8")
            slug = pf.stem
            chunks = chunk_document(content, default_slug=slug)
            all_chunks.extend(chunks)

            # Record product
            if chunks and chunks[0].get("doc_type") != "glossary":
                products_seen[chunks[0]["product_slug"]] = chunks[0]["product_name"]

        print(f"Parsed {len(all_chunks)} chunks across {len(policy_files)} documents.")
        print("Generating embeddings with BGE small...")

        # Batch embed texts
        batch_size = 32
        texts = [c["text"] for c in all_chunks]
        embeddings = []
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            emb_batch = embed_texts(batch)
            embeddings.extend(emb_batch)
            print(f"  Embedded {min(i + batch_size, len(texts))}/{len(texts)} chunks...")

        for c, emb in zip(all_chunks, embeddings):
            c["embedding"] = emb

        print("Saving chunks and FTS5 indices into SQLite...")
        saved_count = save_chunks(db, all_chunks)

        # Sync products table
        for slug, name in products_seen.items():
            existing = db.query(Product).filter(Product.slug == slug).first()
            if not existing:
                p = Product(slug=slug, name=name, description=f"{name} policy coverage and benefits.")
                db.add(p)
            else:
                existing.name = name
        db.commit()

        print(f"Successfully ingested {saved_count} chunks and synced {len(products_seen)} products.")
        return saved_count
    finally:
        db.close()


if __name__ == "__main__":
    ingest_policy_documents()

