# backend/app/agent/llm.py
"""LLM client connecting to local Ollama with fallback intent generator."""

from __future__ import annotations

import logging
import os
import re
from typing import Any

import httpx

from app.agent.tools.registry import TOOL_DEFINITIONS  # noqa: F401  (kept for importers)

logger = logging.getLogger(__name__)

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_URL = f"{OLLAMA_BASE_URL}/api/chat"
DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:7b-instruct")

# A 7B model on local hardware can take well over 30s for a tool-heavy turn.
OLLAMA_TIMEOUT = float(os.getenv("OLLAMA_TIMEOUT", "120"))


# --------------------------------------------------------------------------
# Ollama client
# --------------------------------------------------------------------------

def check_ollama_alive(base_url: str = OLLAMA_BASE_URL) -> bool:
    """Check if local Ollama daemon is reachable."""
    try:
        r = httpx.get(f"{base_url}/api/tags", timeout=1.0)
        return r.status_code == 200
    except Exception:
        return False


def call_ollama_chat(
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]] | None = None,
    model: str = DEFAULT_MODEL,
) -> dict[str, Any] | None:
    """Send a chat request with tools to local Ollama.

    Returns the assistant message dict (may contain "content" and/or
    "tool_calls"), or None if the request failed.
    """
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "stream": False,
        # Low temperature: this assistant must repeat tool numbers exactly,
        # so we want deterministic behaviour, not creativity.
        "options": {
            "temperature": 0.1,
            "num_ctx": 8192,  # account data + history + tool results need room
        },
    }
    if tools:
        payload["tools"] = tools

    try:
        response = httpx.post(OLLAMA_URL, json=payload, timeout=OLLAMA_TIMEOUT)
        response.raise_for_status()
        return response.json().get("message")
    except Exception as exc:
        # Do not swallow silently: a timeout here looks identical to "no answer".
        logger.warning("Ollama chat call failed: %s", exc)
        return None


# --------------------------------------------------------------------------
# Parsing helpers for the deterministic fallback
# --------------------------------------------------------------------------

_LAKH = re.compile(r"(\d+(?:\.\d+)?)\s*(?:lakh|lac)s?")
_CRORE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:cr|crore)s?")
_POLICY_ID = re.compile(r"polic(?:y|ies)\s*(?:id|no\.?|number)?\s*#?\s*(\d+)")
_AMOUNT = re.compile(r"(?:inr|rs\.?|₹|amount(?:\s+of)?|for)\s*(\d[\d,]*(?:\.\d+)?)")


def _extract_sum_insured(msg_lower: str, default: float) -> float:
    """Read '5 lakh' / '1 crore' style amounts; otherwise use the default."""
    m = _LAKH.search(msg_lower)
    if m:
        return float(m.group(1)) * 100_000.0
    m = _CRORE.search(msg_lower)
    if m:
        return float(m.group(1)) * 10_000_000.0
    return default


def _extract_policy_id(msg_lower: str) -> int | None:
    m = _POLICY_ID.search(msg_lower)
    return int(m.group(1)) if m else None


def _extract_claim_amount(msg_lower: str, default: float = 45000.0) -> float:
    """Find the claim amount without mistaking a policy number for it."""
    m = _AMOUNT.search(msg_lower)
    if m:
        try:
            return float(m.group(1).replace(",", ""))
        except ValueError:
            pass
    return default


def _tool_call(name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
    return {"tool_calls": [{"function": {"name": name, "arguments": arguments or {}}}]}


def _has_any(text: str, keywords: list[str]) -> bool:
    return any(k in text for k in keywords)


# --------------------------------------------------------------------------
# Deterministic fallback
# --------------------------------------------------------------------------

def fallback_intent_agent(
    user_message: str,
    turn_count: int = 0,
) -> dict[str, Any]:
    """Deterministic intent dispatcher when local Ollama is offline or silent.

    Decides tool calls from keywords so behaviour is predictable.
    """
    msg = user_message.lower().strip()

    # 0. Conversational greetings & pleasantries
    if _has_any(msg, ["hello", "hi halden", "hey", "greetings", "good morning", "good afternoon", "good evening"]) and len(msg.split()) <= 4:
        return {
            "content": "Hello! I am your Halden Assurance AI Concierge. I can help you check policy details, track claims, calculate premium quotes, or explain coverage terms. How can I assist you today?"
        }
    if _has_any(msg, ["thank you", "thanks", "appreciate it", "great thanks"]):
        return {
            "content": "You are very welcome! If there is anything else you need regarding your policies or claims, I am always here to assist you."
        }
    if _has_any(msg, ["goodbye", "bye", "see you later", "exit voice"]):
        return {
            "content": "Goodbye! Have a great day and thank you for trusting Halden Assurance."
        }

    # 1. Viewing existing data comes first, so "show my policies" or
    #    "my claim status" are never mistaken for quote or filing requests.
    if _has_any(msg, ["my claim", "claim status", "claims filed", "claims i"]) and not _has_any(
        msg, ["file claim", "submit claim", "claim request"]
    ):
        return _tool_call("get_my_claims")

    if _has_any(
        msg,
        [
            "my polic", "my plan", "covered for", "policies i have", "policies do i",
            "do i have any polic", "do i have a polic", "active polic", "bought",
            "purchased", "what am i covered",
        ],
    ):
        return _tool_call("get_my_policies")

    if _has_any(msg, ["my profile", "my age", "my income", "who am i", "my details"]):
        return _tool_call("get_user_profile")

    # 2. File claim intent
    if _has_any(msg, ["file claim", "file a claim", "submit claim", "submit a claim", "claim request"]):
        args: dict[str, Any] = {
            "document_name": "Hospital_Bills_and_Discharge.pdf",
            "amount_requested": _extract_claim_amount(msg),
        }
        policy_id = _extract_policy_id(msg)
        if policy_id is not None:
            # No hardcoded policy: guessing one could file against someone else's policy.
            args["policy_id"] = policy_id
        return _tool_call("file_claim", args)

    # 3. Premium quote intent
    if _has_any(msg, ["quote", "premium", "calculate", "how much is", "price", "cost of"]):
        slug, si = "anchor-term-life", 5_000_000.0
        if "family" in msg or "floater" in msg:
            slug, si = "clearview-family-floater", 500_000.0
        elif "health" in msg:
            slug, si = "clearview-health-individual", 1_000_000.0
        elif "accident" in msg:
            slug, si = "sentinel-personal-accident", 2_500_000.0
        elif "car" in msg or "motor" in msg:
            slug, si = "roadwise-private-car", 800_000.0
        elif "cyber" in msg:
            slug, si = "netguard-personal-cyber", 500_000.0

        si = _extract_sum_insured(msg, si)
        return _tool_call(
            "get_premium_quote",
            {"product_slug": slug, "sum_insured": si, "frequency": "annual"},
        )

    # 4. Eligibility intent
    if _has_any(msg, ["eligible", "eligibility", "can i buy", "qualify"]):
        slug = "anchor-term-life"
        if "family" in msg or "floater" in msg:
            slug = "clearview-family-floater"
        elif "health" in msg:
            slug = "clearview-health-individual"
        return _tool_call(
            "check_eligibility",
            {"product_slug": slug, "sum_insured": _extract_sum_insured(msg, 5_000_000.0)},
        )

    # 5. Recommendation intent
    if _has_any(msg, ["recommend", "which plan", "suggest", "best insurance", "options for me"]):
        return _tool_call("recommend_policies")

    # 6. Product catalog intent
    if _has_any(msg, ["what products", "list products", "plans available", "offerings"]):
        return _tool_call("list_products")

    # 7. Default: RAG search over policy documents
    return _tool_call("search_policy_docs", {"query": user_message})