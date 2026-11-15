# backend/app/db/models/rag.py
"""RAG database models for policy document chunks.
"""

from datetime import datetime
from sqlalchemy import Column, Integer, String, Text, DateTime
from app.db.base import Base


class DocChunk(Base):
    __tablename__ = "doc_chunks"

    id = Column(Integer, primary_key=True, index=True)
    product_slug = Column(String, index=True, nullable=False)
    product_name = Column(String, nullable=False)
    category = Column(String, nullable=True)
    heading_path = Column(String, nullable=False)
    text = Column(Text, nullable=False)
    chunk_index = Column(Integer, nullable=False)
    doc_type = Column(String, default="product", nullable=False)  # product or glossary
    embedding_json = Column(Text, nullable=True)  # JSON-encoded float list for semantic search
    created_at = Column(DateTime, default=datetime.utcnow)

