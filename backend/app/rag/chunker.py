# backend/app/rag/chunker.py
"""Markdown policy document chunker.

Parses YAML front matter and chunks policy documents by section and clause headings.
"""

from __future__ import annotations
import re
from typing import Any
import yaml


def extract_frontmatter(content: str) -> tuple[dict[str, Any], str]:
    """Split frontmatter YAML and markdown body."""
    if content.startswith("---"):
        parts = content.split("---", 2)
        if len(parts) >= 3:
            fm_str = parts[1]
            body = parts[2]
            try:
                fm = yaml.safe_load(fm_str) or {}
                return fm, body.strip()
            except Exception:
                pass
    return {}, content.strip()


def chunk_document(file_content: str, default_slug: str = "") -> list[dict[str, Any]]:
    """Chunk a policy markdown file into structured RAG chunks."""
    frontmatter, body = extract_frontmatter(file_content)

    doc_type = frontmatter.get("doc_type", "product")
    slug = frontmatter.get("slug", default_slug)
    product_name = frontmatter.get("product_name", slug.replace("-", " ").title())
    category = frontmatter.get("category", "")

    chunks: list[dict[str, Any]] = []

    if doc_type == "glossary":
        # Split on ### for glossary terms
        current_topic = "General Glossary"
        topic_blocks = re.split(r"\n(?=##\s+)", body)
        for t_block in topic_blocks:
            t_block = t_block.strip()
            if not t_block:
                continue
            lines = t_block.splitlines()
            if lines[0].startswith("## "):
                current_topic = lines[0].replace("## ", "").strip()
                t_block = "\n".join(lines[1:]).strip()

            # Now split on ###
            term_blocks = re.split(r"\n(?=###\s+)", t_block)
            for tb in term_blocks:
                tb = tb.strip()
                if not tb:
                    continue
                tb_lines = tb.splitlines()
                if tb_lines[0].startswith("### "):
                    term_name = tb_lines[0].replace("### ", "").strip()
                    term_body = "\n".join(tb_lines[1:]).strip()
                else:
                    term_name = "Overview"
                    term_body = tb

                heading_path = f"{product_name} > {current_topic} > {term_name}"
                formatted_text = f"Product: {product_name} | Section: {heading_path}\n\n{term_body}"
                chunks.append({
                    "product_slug": slug,
                    "product_name": product_name,
                    "category": category,
                    "heading_path": heading_path,
                    "text": formatted_text,
                    "chunk_index": len(chunks),
                    "doc_type": "glossary",
                })
        return chunks

    # Standard product policy document: split by ## headings
    sections = re.split(r"\n(?=##\s+)", body)
    for sec in sections:
        sec = sec.strip()
        if not sec:
            continue
        lines = sec.splitlines()
        heading = lines[0].replace("##", "").strip() if lines[0].startswith("##") else "Introduction"
        sec_body = "\n".join(lines[1:]).strip() if lines[0].startswith("##") else sec

        if not sec_body:
            continue

        words = sec_body.split()
        heading_path = f"{product_name} > {heading}"

        # If section is excessively long (over 400 words) and has numbered clauses, split by sub-clauses
        if len(words) > 400 and re.search(r"\n(?=\d+\.\d+\s+)", sec_body):
            subsections = re.split(r"\n(?=\d+\.\d+\s+)", sec_body)
            for sub in subsections:
                sub = sub.strip()
                if not sub:
                    continue
                sub_formatted = f"Product: {product_name} | Section: {heading_path}\n\n{sub}"
                chunks.append({
                    "product_slug": slug,
                    "product_name": product_name,
                    "category": category,
                    "heading_path": heading_path,
                    "text": sub_formatted,
                    "chunk_index": len(chunks),
                    "doc_type": "product",
                })
        else:
            formatted_text = f"Product: {product_name} | Section: {heading_path}\n\n{sec_body}"
            chunks.append({
                "product_slug": slug,
                "product_name": product_name,
                "category": category,
                "heading_path": heading_path,
                "text": formatted_text,
                "chunk_index": len(chunks),
                "doc_type": "product",
            })

    return chunks

