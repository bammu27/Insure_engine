# backend/app/rag/embedder.py
"""Embedding generator using local BGE small ONNX model (fastembed) with fallback.
"""

from __future__ import annotations
import math
from typing import Sequence

_model = None

BGE_QUERY_PREFIX = "Represent this sentence for searching relevant passages: "


def get_embedding_model():
    """Lazy-load the local embedding model."""
    global _model
    if _model is None:
        try:
            from fastembed import TextEmbedding
            _model = TextEmbedding(model_name="BAAI/bge-small-en-v1.5")
        except Exception as e:
            _model = "fallback"
    return _model


def _fallback_embed(text: str, dim: int = 384) -> list[float]:
    """Lightweight hash-based pseudo-semantic vector if ONNX model is unavailable."""
    vec = [0.0] * dim
    words = text.lower().split()
    if not words:
        return vec
    for i, word in enumerate(words):
        h = hash(word)
        idx = abs(h) % dim
        vec[idx] += 1.0 / (1.0 + math.log(1 + i))
    norm = math.sqrt(sum(x * x for x in vec))
    if norm > 0:
        vec = [x / norm for x in vec]
    return vec


def embed_texts(texts: Sequence[str]) -> list[list[float]]:
    """Embed a sequence of passage texts."""
    model = get_embedding_model()
    if model != "fallback":
        try:
            embeddings = list(model.embed(texts))
            # Convert numpy float32 to native python float
            return [[float(x) for x in e] for e in embeddings]
        except Exception:
            pass
    return [_fallback_embed(t) for t in texts]


def embed_query(query: str) -> list[float]:
    """Embed a single search query with BGE query prefix."""
    text_with_prefix = f"{BGE_QUERY_PREFIX}{query}"
    return embed_texts([text_with_prefix])[0]
