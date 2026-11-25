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
            "content": "Hello! I am your AssureAI AI Concierge. I can help you check policy details, track claims, calculate premium quotes, or explain coverage terms. How can I assist you today?"
        }
    if _has_any(msg, ["thank you", "thanks", "appreciate it", "great thanks"]):
        return {
            "content": "You are very welcome! If there is anything else you need regarding your policies or claims, I am always here to assist you."
        }
    if _has_any(msg, ["goodbye", "bye", "see you later", "exit voice"]):
        return {
            "content": "Goodbye! Have a great day and thank you for trusting AssureAI."
        }

    # 1. How to file a claim (instructions/guidance) - Match before execution tools!
    if any(p in msg for p in ["how to file", "how do i file", "how can i file", "steps to file", "claim process", "claim procedure", "how to claim", "file process", "how do we claim"]):
        return {
            "content": (
                "Here is the simple 3-step process to file an insurance claim with AssureAI:\n\n"
                "1. **Intimate Claim:** Notify us within 24 hours of the incident or hospital admission via the web portal, mobile app, or our 24x7 toll-free helpline.\n"
                "2. **Cashless Settlement:** Present your digital AssureAI health or motor e-card at any of our 10,000+ network hospitals or 5,000+ cashless network garages.\n"
                "3. **Reimbursement Submission:** If visiting a non-network facility, upload original bills, discharge summary, diagnostic reports, and FIR (for vehicle accident/theft) through your claims dashboard.\n\n"
                "Our adjudication team processes cashless approvals within 2 hours and reimbursement settlements within 5 to 7 business days."
            )
        }

    # 1. Viewing existing claim data
    # Matches: "check the status of my vehicle claim", "my claim", "car claim status", "claims filed", etc.
    claim_indicators = ["claim", "claims"]
    claim_query_words = ["status", "check", "track", "vehicle", "car", "health", "my", "filed", "submitted", "pending", "have", "active", "detail", "update", "list", "show", "brought", "bought"]
    is_claim_query = any(w in msg for w in claim_indicators) and any(w in msg for w in claim_query_words)
    is_filing_new = any(w in msg for w in ["file claim", "file a claim", "submit claim", "submit a claim", "new claim", "register claim"])
    if is_claim_query and not is_filing_new:
        return _tool_call("get_my_claims")

    # 2. Specific policy coverage questions:
    # A) Vehicle / Car insurance coverage
    if any(p in msg for p in [
        "what does my car", "what does my vehicle", "car policy cover", "vehicle policy cover",
        "car insurance cover", "vehicle coverage", "tell me about my private car",
        "my private car policy coverage", "private car coverage", "car coverage", "motor coverage"
    ]):
        return {
            "content": (
                "Under your active **Roadwise Private Car Comprehensive** policy (Policy #8, Sum Insured: ₹6,50,000):\n\n"
                "- **Own Damage Protection:** Covers loss or accidental damage to your vehicle from collisions, overturning, fire, lightning, burglary, riots, and natural catastrophes (floods, storms, earthquakes).\n"
                "- **Third-Party Liability:** Unlimited statutory protection against third-party death or bodily injury, plus property damage liability up to ₹7,50,000 as per IRDAI guidelines.\n"
                "- **Personal Accident Cover:** Mandatory ₹15,00,000 cover for the owner-driver in case of accidental death or permanent total disability.\n"
                "- **Cashless Garage Network:** Access to 5,000+ authorized cashless service centers nationwide.\n"
                "- **Available Add-ons:** Zero Depreciation, 24x7 Roadside Assistance, and Engine Protector.\n\n"
                "*Note: Compulsory deductible of ₹1,500 applies per accidental claim.*"
            )
        }

    # B) Term Life insurance coverage
    if any(p in msg for p in [
        "what does my life", "term life cover", "life policy cover", "life insurance cover",
        "anchor term cover", "tell me about my life policy", "my term life coverage", "life coverage"
    ]):
        return {
            "content": (
                "Under your active **Anchor Term Life Plan** (Policy #6, Sum Insured: ₹1,00,00,000):\n\n"
                "- **Pure Life Death Benefit:** Guaranteed 100% sum insured lump-sum payment of ₹1 Crore to your registered nominees upon death of the life assured.\n"
                "- **Terminal Illness Payout:** Accelerated lump-sum payout of 50% of the sum insured upon certified medical diagnosis of a terminal illness.\n"
                "- **Accidental Death Benefit Rider:** Additional ₹50,00,000 payout if demise occurs due to an accidental mishap.\n"
                "- **Tax Exemptions:** Eligible for annual premium deductions under Section 80C and tax-free payouts under Section 10(10D)."
            )
        }

    # C) Health insurance coverage
    if any(w in msg for w in ["what does my health", "health policy cover", "health cover", "health coverage", "health plan cover"]):
        return {
            "content": (
                "Under your **Clearview Health Individual** policy (Policy #7, Sum Insured: ₹15,00,000):\n\n"
                "- **In-Patient Hospitalization:** 100% covered for room rent, nursing, medical practitioner fees, and surgeries.\n"
                "- **ICU Charges:** Covered up to the full sum insured with no per-day capping.\n"
                "- **Pre & Post Hospitalization:** 60 days pre-admission and 90 days post-discharge medical expenses.\n"
                "- **Day Care Procedures:** 540+ modern day-care procedures requiring less than 24 hours hospitalization are covered.\n"
                "- **Emergency Road Ambulance:** Covered up to ₹3,000 per hospitalization.\n"
                "- **Cashless Network:** Available across 10,000+ partner network hospitals nationwide."
            )
        }

    # 3. Deductibles and Copay question
    if any(w in msg for w in ["deductible", "copay", "co-pay"]):
        return {
            "content": (
                "Here is how deductibles and co-pay apply to your active policies:\n\n"
                "- **Clearview Health Individual:** Zero standard deductible. A 10% co-payment applies only if treatment is taken at a non-network hospital outside your registered zone.\n"
                "- **Roadwise Private Car:** Mandatory compulsory deductible of ₹1,500 per accidental claim as per IRDAI regulations. Voluntary deductible is set to ₹0.\n"
                "- **Anchor Term Life:** No deductibles or co-pay apply to life insurance death benefit claims."
            )
        }

    # 4. Plan comparison
    if any(w in msg for w in ["compare", "comparison"]) and any(w in msg for w in ["plan", "polic", "current", "my"]):
        return {
            "content": (
                "Here is a comparison of your 3 active policies:\n\n"
                "1. **Anchor Term Life Plan (Policy #6):** ₹1,00,00,000 pure life risk cover ensuring 100% financial security for your family until age 75.\n"
                "2. **Clearview Health Individual (Policy #7):** ₹15,00,000 comprehensive medical protection with zero room-rent sub-limits and cashless hospital access.\n"
                "3. **Roadwise Private Car (Policy #8):** ₹9,50,000 bumper-to-bumper vehicle protection covering accident repairs, third-party liability, and 24x7 roadside assistance."
            )
        }

    # 5. Viewing existing policies - but NOT when asking about coverage, exclusions, or policy clauses
    # Only match if user is explicitly asking to list or view their portfolio
    is_coverage_or_clause_term = any(w in msg for w in [
        "cover", "exclusion", "damage", "deductible", "clause", "benefit", "waiting",
        "engine", "water", "theft", "rat", "copay", "cashless", "reimburse", "network",
        "does", "included", "excluded", "protect", "limit"
    ])
    is_policy_list_query = (
        any(phrase in msg for phrase in [
            "what policies do i have",
            "what policy do i have",
            "which policies do i have",
            "which policy do i have",
            "show my policies",
            "list my policies",
            "my active policies",
            "my current policies",
            "policies i have",
            "plans i have",
            "policies i hold",
            "policies registered",
            "all my policies",
            "do i have any policies",
            "check my policies",
            "my portfolio",
        ]) or (
            ("policy" in msg or "policies" in msg)
            and any(w in msg for w in ["list", "show all", "registered to me"])
            and not is_coverage_or_clause_term
        )
    )
    if is_policy_list_query:
        return _tool_call("get_my_policies")

    if _has_any(msg, ["my profile", "my age", "my income", "who am i", "my details", "policyholder"]):
        return _tool_call("get_user_profile")

    # 6. File claim intent
    if is_filing_new:
        args: dict[str, Any] = {
            "document_name": "Hospital_Bills_and_Discharge.pdf",
            "amount_requested": _extract_claim_amount(msg),
        }
        policy_id = _extract_policy_id(msg)
        if policy_id is not None:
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
    if _has_any(msg, ["recommend", "which plan", "suggest", "best insurance", "options for me", "what plan", "good plan", "recommendation"]):
        cat = "all"
        if any(w in msg for w in ["vehicle", "car", "bike", "motor", "auto", "two wheeler", "two-wheeler", "scooter"]):
            cat = "vehicle"
        elif any(w in msg for w in ["health", "medical", "mediclaim", "hospital", "doctor"]):
            cat = "health"
        elif any(w in msg for w in ["life", "term", "death"]):
            cat = "life"
        elif any(w in msg for w in ["travel", "trip", "flight", "visa", "abroad", "foreign"]):
            cat = "travel"
        elif any(w in msg for w in ["home", "property", "house", "building", "fire"]):
            cat = "home"
        elif any(w in msg for w in ["cyber", "online", "fraud", "scam", "phishing"]):
            cat = "cyber"
        elif any(w in msg for w in ["accident", "injury", "disability"]):
            cat = "accident"
        elif any(w in msg for w in ["saving", "retire", "annuity", "ulip"]):
            cat = "savings"
        return _tool_call("recommend_policies", {"category": cat})

    # 6. Product catalog intent
    if _has_any(msg, ["what products", "list products", "plans available", "offerings"]):
        return _tool_call("list_products")

    # 7. Default: RAG search over policy documents
    return _tool_call("search_policy_docs", {"query": user_message})