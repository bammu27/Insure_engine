# backend/app/agent/loop.py
"""Agent query loop.

Coordinates LLM reasoning, multi-step tool execution, RAG citation injection,
and permanent conversation persistence in SQLite.
"""

from __future__ import annotations
import json
import re
from typing import Any
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.db.models.user import User
from app.db.models.product import Product
from app.db.models.policy import Policy
from app.rules.calculator import PRODUCT_CONFIGS, DEFAULT_CONFIG, calculate_premium_quote
from app.agent.tools.registry import execute_tool, TOOL_DEFINITIONS
from app.agent.memory import get_or_create_conversation, save_message, get_recent_messages
from app.agent.llm import check_ollama_alive, call_ollama_chat, fallback_intent_agent

MAX_TOOL_STEPS = 4
CLOSING_LINE = "Feel free to reach out anytime if you'd like to explore another policy or question!"


def _is_conversational_no(text: str) -> bool:
    """Detect polite decline / wrap-up responses like 'no', 'no thanks', 'nothing else', 'nope'."""
    cleaned = re.sub(r"[.!?,]+$", "", (text or "").lower().strip())
    if not cleaned:
        return False
    exact_phrases = {
        "no", "nope", "nah", "na", "nothing", "nothing else", "no thanks", "no thank you",
        "thank you no", "thanks no", "that's all", "thats all", "that is all",
        "all good", "i'm good", "im good", "no i'm good", "no im good", "i am good",
        "no more", "no more questions", "not right now", "not now", "none",
    }
    if cleaned in exact_phrases:
        return True
    if len(cleaned.split()) <= 5 and re.match(r"^(?:no|nope|nah|nothing)\b", cleaned):
        # Avoid false positives on domain phrases like "no claim bonus" or "no waiting period"
        if not any(k in cleaned for k in ("claim", "waiting", "room", "deductible", "copay", "limit")):
            return True
    return False


def _format_inr_compact(amount: float) -> str:
    if amount >= 10_000_000:
        cr = amount / 10_000_000
        return f"₹{int(cr) if cr.is_integer() else f'{cr:.2f}'} Cr"
    if amount >= 100_000:
        lakh = amount / 100_000
        return f"₹{int(lakh) if lakh.is_integer() else f'{lakh:.1f}'} Lakh"
    return f"₹{amount:,.0f}"


def _build_conversation_recommendation(
    db: Session,
    user_id: int,
    recent_history: list[dict[str, Any]],
) -> tuple[str, dict[str, Any] | None]:
    """Infer context from conversation history and recommend a tailored policy + UI card."""
    user = db.query(User).filter(User.id == user_id).first()
    owned_slugs = set()
    if user:
        owned_slugs = {p.product.slug for p in user.policies if p.product}

    convo_text = " ".join(
        (h.get("content") or "").lower()
        for h in recent_history[:-1]  # exclude the final "no"
        if h.get("role") in ("user", "assistant")
    )

    topic_label = "your protection portfolio"
    candidates: list[tuple[str, str]] = []

    if any(k in convo_text for k in ("car", "vehicle", "motor", "bike", "scooter", "garage", "roadwise", "bumper")):
        topic_label = "your vehicle protection"
        candidates = [
            ("roadwise-two-wheeler", "Complements your motor cover for two-wheelers with ₹15 Lakh PA cover and digital claims."),
            ("roadwise-private-car", "Comprehensive bumper-to-bumper car protection with cashless repairs at 5,000+ garages."),
            ("sentinel-personal-accident", "Pairs well with motor cover by providing 24x7 worldwide personal accident disability protection."),
        ]
    elif any(k in convo_text for k in ("health", "hospital", "medical", "cataract", "pre-existing", "clearview", "illness", "maternity", "deductible")):
        topic_label = "the health coverage we discussed"
        candidates = [
            ("lifeguard-critical-illness", "Pays an instant lump sum on diagnosis of 36 critical illnesses with no hospital bills needed."),
            ("clearview-family-floater", "Covers your entire family under one umbrella with unlimited 100% sum-insured restoration."),
            ("clearview-health-individual", "Zero room-rent caps and cashless treatment at 10,000+ partner hospitals."),
        ]
    elif any(k in convo_text for k in ("life", "term", "anchor", "family", "nominee", "child", "education", "retire", "ulip")):
        topic_label = "your family's long-term financial security"
        candidates = [
            ("lifeguard-critical-illness", "Adds an immediate lump-sum payout shield against 36 major illnesses alongside life cover."),
            ("brightpath-child-education", "Guarantees milestone payouts for higher education with automatic premium waiver."),
            ("anchor-term-life", "Pure ₹1 Cr+ financial protection with terminal illness cover and Section 80C tax benefits."),
        ]
    elif any(k in convo_text for k in ("travel", "flight", "abroad", "visa", "wayfarer")):
        topic_label = "your upcoming travel plans"
        candidates = [
            ("wayfarer-international-travel", "Worldwide cashless medical emergency, flight delay, and baggage loss protection."),
            ("sentinel-personal-accident", "24x7 global accidental death and disability cover across every trip."),
        ]
    elif any(k in convo_text for k in ("cyber", "upi", "phishing", "scam", "fraud", "online")):
        topic_label = "digital and financial safety"
        candidates = [
            ("netguard-personal-cyber", "Protects against UPI/bank phishing, identity theft, malware, and legal defense costs."),
        ]
    elif any(k in convo_text for k in ("home", "house", "property", "fire", "flood", "keystone")):
        topic_label = "your home & asset protection"
        candidates = [
            ("keystone-home-shield", "Complete structure and contents protection against fire, floods, earthquakes, and burglary."),
        ]
    else:
        topic_label = "rounding out your coverage"
        candidates = [
            ("lifeguard-critical-illness", "Pays an instant lump sum on diagnosis of 36 major illnesses—great alongside standard health cover."),
            ("netguard-personal-cyber", "Affordable shield against UPI frauds, banking phishing, and identity theft."),
            ("clearview-family-floater", "Comprehensive family health umbrella with unlimited restoration and maternity cover."),
            ("anchor-term-life", "High-value pure term protection securing your family's financial future."),
        ]

    # Prefer a product the user doesn't already own
    chosen_slug, chosen_reason = candidates[0]
    for slug, reason in candidates:
        if slug not in owned_slugs:
            chosen_slug, chosen_reason = slug, reason
            break

    product = db.query(Product).filter(Product.slug == chosen_slug).first()
    cfg = PRODUCT_CONFIGS.get(chosen_slug, DEFAULT_CONFIG)
    prod_name = product.name if product else cfg["name"]
    default_si = cfg.get("default_sum_insured", cfg["min_sum_insured"])

    age = (user.age if user and user.age else 30)
    quote = calculate_premium_quote(
        product_slug=chosen_slug,
        sum_insured=default_si,
        age=age,
        smoker=bool(user.smoker) if user else False,
        has_conditions=bool(user and user.existing_conditions),
        frequency="monthly",
    )
    monthly_est = int(round(quote["instalment_premium"]))

    card = {
        "slug": chosen_slug,
        "name": prod_name,
        "cover": _format_inr_compact(default_si),
        "premium": f"₹{monthly_est:,} / mo",
        "tag": "Suggested from our chat",
    }

    reply = (
        f"Sounds good! I'm glad I could help.\n\n"
        f"Before you wrap up — based on {topic_label}, you might want to check out **{prod_name}**: {chosen_reason}\n\n"
        f"I've shared a quick summary card below if you'd like to explore it later. Have a wonderful day!"
    )
    return reply, card


def to_spoken_text(text: str) -> str:
    """Convert any markdown response into human, natural spoken speech.

    Strips all markdown symbols (*, #, `, |, etc.) so speech synthesizers
    NEVER pronounce 'star star', 'hash', 'vertical bar', or 'backtick'.
    Converts currency codes (INR) into conversational words (rupees).
    """
    if not text:
        return ""
    # Strip markdown links [label](url) -> label
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    # Strip citation blocks
    s = re.sub(r"\*\*Citations:\*\*.*$", "", s, flags=re.DOTALL)
    s = re.sub(r"Citations:.*$", "", s, flags=re.DOTALL)
    # Strip markdown table rows
    s = re.sub(r"\|[^\n]+\|", " ", s)
    # Currency conversions
    s = re.sub(r"(?:INR|Rs\.?|₹)\s*(\d[\d,]*(?:\.\d+)?)", r"\1 rupees", s, flags=re.IGNORECASE)
    # Convert bold / italics markers **text** -> text, *text* -> text
    s = re.sub(r"\*{1,3}([^*]+)\*{1,3}", r"\1", s)
    # Convert code backticks `text` -> text
    s = re.sub(r"`([^`]+)`", r"\1", s)
    # Strip markdown headers # Header -> Header
    s = re.sub(r"^#+\s*", "", s, flags=re.MULTILINE)
    # Clean bullets
    s = re.sub(r"^\s*[-*•]\s*", "", s, flags=re.MULTILINE)
    s = re.sub(r"^\s*\d+\.\s*", "", s, flags=re.MULTILINE)
    # Strip policy and claim IDs
    s = re.sub(r"#CLM-", "Claim ", s, flags=re.IGNORECASE)
    s = re.sub(r"#HAL-POL-", "Policy ", s, flags=re.IGNORECASE)
    s = re.sub(r"#(\d+)", r"number \1", s)
    # Convert symbols to natural words
    s = s.replace("&", " and ").replace("%", " percent ").replace("@", " at ").replace("+", " plus ")
    # ABSOLUTELY STRIP any remaining symbols: * # ` | _ ~ < > { } [ ] \
    for char in ["*", "#", "`", "|", "_", "~", "<", ">", "{", "}", "[", "]", "\\"]:
        s = s.replace(char, " ")
    # Normalize whitespace
    s = re.sub(r"\s+", " ", s).strip()
    return s


def format_tool_result_response(
    tool_name: str,
    tool_args: dict[str, Any],
    tool_result: dict[str, Any],
) -> tuple[str, list[str], str]:
    """Synthesize clean markdown response, citations, and natural spoken speech from tool output."""
    citations: list[str] = []

    if tool_name == "search_policy_docs":
        matches = tool_result.get("results", [])
        if not matches:
            return (
                "I searched the policy documents but could not find a specific clause matching your question. "
                "Please verify the policy type or let me know if you would like me to check another plan.",
                [],
                "I searched our policy documents but could not find a matching clause. Please let me know if you would like me to check another plan.",
            )
        citations = [m["heading"] for m in matches]
        top = matches[0]
        excerpt = top["excerpt"].strip()
        # Clean internal metadata lines like "Product: ... | Section: ..."
        clean_body = re.sub(r"Product:[^\n]+\n*", "", excerpt)
        clean_body = re.sub(r"Section:[^\n]+\n*", "", clean_body)
        clean_body = re.sub(r"#[^\n]+\n*", "", clean_body).strip()
        reply = (
            f"According to the **{top['product']}** policy document (*{top['heading']}*):\n\n"
            f"{clean_body}\n\n"
            f"**Citations:**\n" + "\n".join(f"- {c}" for c in citations)
        )
        clean_excerpt = re.sub(r"\|[^\n]*\|?", " ", clean_body)
        clean_excerpt = re.sub(r"[*#`_~>•-]", " ", clean_excerpt).strip()
        sentences = [s.strip() for s in re.split(r"\.\s+", clean_excerpt) if len(s.strip()) > 5]
        summary_text = ". ".join(sentences[:2]) if sentences else clean_excerpt[:160]
        spoken = f"Under your {top['product']} policy, {summary_text}."
        return reply, citations, spoken

    elif tool_name == "get_premium_quote":
        si = tool_result.get("sum_insured", 0.0)
        ann = tool_result.get("annual_net_premium", 0.0)
        gst = tool_result.get("gst_18_pct", 0.0)
        tot = tool_result.get("total_annual_premium", 0.0)
        freq = tool_result.get("frequency", "annual")
        inst = tool_result.get("instalment_premium", 0.0)
        smoker_l = tool_result.get("smoker_loading_pct", 0.0)
        cond_l = tool_result.get("condition_loading_pct", 0.0)

        loadings_text = ""
        if smoker_l > 0:
            loadings_text += f"\n- Smoker loading: +{smoker_l:.0f}%"
        if cond_l > 0:
            loadings_text += f"\n- Pre-existing condition loading: +{cond_l:.0f}%"

        reply = (
            f"Here is your actuarial premium quote for **{tool_result.get('product_name')}**:\n\n"
            f"- **Sum Insured:** INR {si:,.0f}\n"
            f"- **Applicant Age:** {tool_result.get('age')} years{loadings_text}\n"
            f"- **Net Annual Premium:** INR {ann:,.2f}\n"
            f"- **GST (18%):** INR {gst:,.2f}\n"
            f"- **Total Annual Premium:** INR {tot:,.2f}\n"
            f"- **{freq.title()} Instalment:** INR {inst:,.2f}"
        )
        spoken = f"Your actuarial quote for {tool_result.get('product_name')} is {int(tot):,} rupees per year, covering a sum insured of {int(si):,} rupees."
        return reply, [], spoken

    elif tool_name == "check_eligibility":
        elig = tool_result.get("eligible", False)
        status_str = "Eligible" if elig else "Not Eligible"
        reasons = "\n".join(f"- {r}" for r in tool_result.get("reasons", []))
        reply = (
            f"Eligibility Assessment for **{tool_result.get('product_name')}**:\n\n"
            f"- **Status:** {status_str}\n"
            f"- **Applicant Age:** {tool_result.get('age')}\n"
            f"{reasons}"
        )
        spoken = f"Based on your profile, you are {status_str.lower()} for {tool_result.get('product_name')}."
        return reply, [], spoken

    elif tool_name == "get_my_policies":
        policies = tool_result.get("policies", [])
        if not policies:
            return (
                "You do not currently have any active policies registered under your profile. "
                "Would you like to browse our available plans or get an instant quote?",
                [],
                "You do not currently have any active policies registered under your profile. Would you like to browse our available plans or get a quote?",
            )
        lines = [
            f"- **Policy #{p['policy_id']}**: {p['product_name']} | Cover: INR {p['sum_insured']:,.0f} | Status: `{p['status']}`"
            for p in policies
        ]
        names = [p.get("product_name") for p in policies]
        if len(names) == 1:
            spoken = f"You have one active policy with AssureAI: {names[0]}."
        elif len(names) == 2:
            spoken = f"You have two active policies with AssureAI: {names[0]} and {names[1]}."
        else:
            spoken = f"You have {len(names)} active policies with AssureAI: {', '.join(names[:-1])}, and {names[-1]}."
        return "Here are the policies currently registered to your account:\n\n" + "\n".join(lines), [], spoken

    elif tool_name == "file_claim":
        if "error" in tool_result:
            return f"Unable to file claim: {tool_result['error']}", [], f"Unable to file claim: {tool_result['error']}"
        spoken = f"Your claim has been submitted successfully for {int(tool_result.get('amount_requested', 0)):,} rupees. Our adjudication officer will review your file shortly."
        return (
            f"Claim submitted successfully!\n\n"
            f"- **Claim ID:** #{tool_result.get('claim_id')}\n"
            f"- **Policy ID:** #{tool_result.get('policy_id')}\n"
            f"- **Amount Requested:** INR {tool_result.get('amount_requested', 0):,.2f}\n"
            f"- **Current Status:** `submitted` (under review)",
            [],
            spoken,
        )

    elif tool_name == "get_my_claims":
        claims = tool_result.get("claims", [])
        if not claims:
            return "You have not submitted any insurance claims yet.", [], "You do not have any submitted insurance claims on file."
        lines = [
            f"- **Claim #{c['claim_id']}** (Policy #{c['policy_id']}): INR {c['amount_requested']:,.2f} | Status: `{c['status']}`"
            for c in claims
        ]
        paid = [c for c in claims if c.get("status") == "paid"]
        under_review = [c for c in claims if c.get("status") == "under_review"]
        submitted = [c for c in claims if c.get("status") == "submitted"]
        spoken_parts = [f"You have {len(claims)} claims on file."]
        if paid:
            p = paid[0]
            amt = int(p.get("amount_approved") or p.get("amount_requested", 0))
            spoken_parts.append(f"Your claim for {amt:,} rupees has been approved and paid.")
        if under_review:
            u = under_review[0]
            amt = int(u.get("amount_requested", 0))
            spoken_parts.append(f"A claim for {amt:,} rupees is currently under review by our adjuster.")
        if submitted:
            spoken_parts.append(f"You also have {len(submitted)} submitted claim awaiting medical adjudication.")
        spoken = " ".join(spoken_parts)
        return "Here are your filed claims:\n\n" + "\n".join(lines), [], spoken

    elif tool_name == "recommend_policies":
        recos = tool_result.get("recommendations", [])
        category = tool_result.get("category", "all")
        existing_notes = tool_result.get("existing_coverage_notes")

        if not recos:
            return (
                "You currently have comprehensive coverage in this category, and no additional policies are needed at this time.",
                [],
                "You currently have comprehensive coverage in this category.",
            )

        cat_title = f"{category.capitalize()} Insurance" if category and category != "all" else "Insurance Plans"
        lines = []
        for i, r in enumerate(recos, start=1):
            name = r.get("product_name")
            reason = r.get("reason", "")
            benefits = r.get("key_benefits", [])
            benefit_bullets = "".join(f"\n   - {b}" for b in benefits[:3]) if benefits else ""
            lines.append(f"{i}. **{name}**\n   - **Recommendation:** {reason}{benefit_bullets}")

        out_text = f"Based on your profile and coverage needs, here are tailored recommendations for **{cat_title}**:\n\n" + "\n\n".join(lines)
        if existing_notes:
            out_text += f"\n\n> **Active Coverage:** {existing_notes}"

        first_prod = recos[0].get("product_name", "our recommended plan")
        spoken = f"For {category} insurance, I recommend {first_prod}. {recos[0].get('reason', '')}"
        return out_text, [], spoken

    elif tool_name == "list_products":
        prods = tool_result.get("products", [])
        lines = [f"- **{p['name']}** (`{p['slug']}`): {p['description']}" for p in prods[:6]]
        spoken = "We offer Anchor Term Life, Clearview Health, Roadwise Private Car, and Lifeguard Critical Illness plans."
        return "Here are some of our core insurance products:\n\n" + "\n".join(lines), [], spoken

    elif tool_name == "get_user_profile":
        smoker_text = "Yes" if tool_result.get("smoker") else "No"
        conditions = ", ".join(tool_result.get("existing_conditions") or ["None reported"])
        income = tool_result.get("annual_income")
        income_text = f"INR {income:,.0f}" if income else "Not stated"
        spoken = f"Your profile is registered under {tool_result.get('full_name')}, age {tool_result.get('age')}, based in {tool_result.get('city')}."
        return (
            f"Your Policyholder Profile:\n\n"
            f"- **Name:** {tool_result.get('full_name')}\n"
            f"- **Age:** {tool_result.get('age')} years\n"
            f"- **Location:** {tool_result.get('city')}, {tool_result.get('state')}\n"
            f"- **Occupation:** {tool_result.get('occupation')}\n"
            f"- **Annual Income:** {income_text}\n"
            f"- **Smoker / Tobacco:** {smoker_text}\n"
            f"- **Pre-existing Conditions:** {conditions}",
            [],
            spoken,
        )

    return f"Result: {json.dumps(tool_result)}", [], "Here is the result of your insurance query."


def build_user_context(db: Session, user_id: int) -> dict[str, Any]:
    """Fetch live account data so the LLM never relies on stale chat history."""
    context: dict[str, Any] = {}
    for tool_name in ("get_user_profile", "get_my_policies", "get_my_claims"):
        try:
            context[tool_name] = execute_tool(tool_name, {}, db=db, user_id=user_id)
        except Exception as exc:
            context[tool_name] = {"error": f"unavailable: {exc}"}
    return context


def clean_and_polish_response(text: str, skip_closing: bool = False) -> str:
    """Clean up robotic filler, redundant self-prompts, and repetitive closing lines."""
    if not text:
        return text

    # 1. Strip robotic prefixes
    patterns_to_remove = [
        r"^(?:Sure(?: thing)?|Certainly|Of course|I would be happy to)[,!.]?\s*(?:I can (?:help with that|provide you with (?:the status of )?your (?:recent )?claim)[.!]?)\s*",
        r"^According to (?:the )?(?:current )?account data(?: and tool results)?[,.]?\s*",
        r"^Based on (?:the )?(?:current )?(?:account data|my records|the database)[,.]?\s*",
        r"^According to the database[,.]?\s*",
    ]
    for p in patterns_to_remove:
        text = re.sub(p, "", text, flags=re.IGNORECASE)

    # 2. Strip redundant self-prompts when claim details have already been stated
    redundant_questions = [
        r"(?:To get the latest status.*?check the claim details now\.?\s*)",
        r"(?:Would you like me to check the status (?:for you )?now\??\s*)",
        r"(?:Would you like me to check (?:on )?this claim for you\??\s*)",
        r"(?:Shall I check the status of your claim now\??\s*)",
    ]
    for p in redundant_questions:
        text = re.sub(p, "", text, flags=re.IGNORECASE)

    # 3. Clean up and deduplicate stiff closing lines
    for stiff in ("Is there anything else I can help with?", CLOSING_LINE):
        text = re.sub(r"(?:\s*" + re.escape(stiff) + r"\s*)+$", "", text, flags=re.IGNORECASE).strip()

    if not skip_closing and not text.endswith("?") and not text.endswith("!"):
        text += "\n\nLet me know if you'd like me to break down any clause, check another policy, or help with anything else."

    return text.strip()


def build_system_prompt(account_context: dict[str, Any]) -> str:
    """System prompt with live account data embedded and executive formatting rules."""
    return (
        "You are AssureAI's dedicated AI Concierge. Communicate warmly, conversationally, and authoritatively—like a thoughtful human advisor, never robotic.\n\n"
        "Persona & Writing Guidelines:\n"
        "1. Direct & Warm Tone: Never use robotic phrases like 'According to the current account data', 'According to my records', or 'Sure, I can provide you with...'. Start directly with the answer.\n"
        "2. No Redundant Self-Prompts: When you have already retrieved and presented claim details, NEVER ask 'Would you like me to check the status now?'. The details are already shown! Instead, explain the current status meaning or constructive next steps.\n"
        "3. Claim Explanations:\n"
        "   - If status is 'Submitted': Explain that initial document intake is complete and the file is queued for medical adjudication review (typically 24–48 hours turnaround).\n"
        "   - If status is 'Under Review': Explain that bills and estimates are currently being audited by the surveyor.\n"
        "   - If status is 'Paid' or 'Approved': State the settlement amount and payment confirmation.\n"
        "4. Formatting: Use clean markdown bullet points, bold labels (e.g. **Status:**, **Amount:**), and rupee figures (₹).\n"
        "5. Category-Specific Recommendations: When recommending policies, STRICTLY match the user's requested category. For vehicle/motor/car requests, ONLY recommend vehicle insurance products (Roadwise Private Car Comprehensive, Roadwise Two-Wheeler Package) or vehicle add-on riders. NEVER suggest life, health, or child education policies for vehicle queries.\n"
        "6. Natural Follow-up: Never end every message with the exact same repetitive phrase 'Is there anything else I can help with?'. Instead, ask a brief, natural, context-relevant follow-up (or wrap up warmly if none is needed).\n\n"
        "CURRENT ACCOUNT DATA (JSON):\n"
        f"{json.dumps(account_context, default=str)}"
    )


def _parse_args(raw: Any) -> dict[str, Any]:
    """Tool arguments may arrive as a dict or a JSON string."""
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    return {}


def _run_and_log_tool(
    db: Session,
    conversation_id: int,
    user_id: int,
    fn_name: str,
    fn_args: dict[str, Any],
    tool_logs: list[dict[str, Any]],
) -> dict[str, Any]:
    """Execute a tool, record it in tool_logs, and persist it to SQLite."""
    tool_res = execute_tool(fn_name, fn_args, db=db, user_id=user_id)
    tool_logs.append({"tool": fn_name, "args": fn_args, "result": tool_res})
    save_message(
        db,
        conversation_id=conversation_id,
        role="tool",
        content=json.dumps(tool_res),
        tool_name=fn_name,
        tool_args=fn_args,
        tool_result=tool_res,
    )
    return tool_res


def run_agent_query(
    query: str,
    user_id: int,
    conversation_id: int | None = None,
    fast_mode: bool = False,
) -> dict[str, Any]:
    """Execute the multi-turn agent loop for a user query.

    When fast_mode is True (e.g. for real-time voice conversations), it bypasses
    heavy multi-turn LLM generation and directly runs deterministic tool execution
    and RAG search in sub-50ms for instantaneous voice response.
    """
    db: Session = SessionLocal()
    try:
        # 1. Retrieve or create conversation
        conv_title = (query[:36] + "...") if len(query) > 36 else query
        conversation = get_or_create_conversation(
            db,
            user_id=user_id,
            conversation_id=conversation_id,
            title=conv_title,
            force_new=(conversation_id is None),
        )

        # 2. Persist user message in SQLite
        save_message(db, conversation_id=conversation.id, role="user", content=query)

        # 3. Load recent chat history (includes the message just saved)
        recent_history = get_recent_messages(db, conversation_id=conversation.id, limit=10)

        tool_logs: list[dict[str, Any]] = []
        final_answer = ""
        citations: list[str] = []
        spoken_parts: list[str] = []
        recommendation_card: dict[str, Any] | None = None
        skip_closing = False

        # 3b. Conversational 'no' / wrap-up -> recommend tailored policy card based on chat context
        if _is_conversational_no(query):
            final_answer, recommendation_card = _build_conversation_recommendation(
                db, user_id, recent_history
            )
            skip_closing = True
            spoken_parts.append(final_answer)

        # 4. Check if fast_mode is requested or local Ollama is active
        use_ollama = (not final_answer) and (not fast_mode) and check_ollama_alive()

        if use_ollama:
            # Live account data goes into the prompt on every request
            account_context = build_user_context(db, user_id)

            messages: list[dict[str, Any]] = [
                {"role": "system", "content": build_system_prompt(account_context)}
            ]

            # Replay only user/assistant turns; tool rows stay in the DB but are not replayed
            for h in recent_history:
                if h["role"] in ("user", "assistant"):
                    messages.append({"role": h["role"], "content": h["content"]})

            # Multi-turn tool execution loop
            for _ in range(MAX_TOOL_STEPS):
                msg_resp = call_ollama_chat(messages, tools=TOOL_DEFINITIONS)
                if not msg_resp:
                    break

                tool_calls = msg_resp.get("tool_calls", [])
                if not tool_calls:
                    final_answer = (msg_resp.get("content") or "").strip()
                    break

                # The assistant's tool-call message must precede the tool results
                messages.append(msg_resp)

                for tc in tool_calls:
                    fn = tc.get("function", {})
                    fn_name = fn.get("name", "")
                    fn_args = _parse_args(fn.get("arguments", {}))

                    tool_res = _run_and_log_tool(
                        db, conversation.id, user_id, fn_name, fn_args, tool_logs
                    )

                    messages.append({
                        "role": "tool",
                        "content": json.dumps(tool_res, default=str),
                        "name": fn_name,
                    })

            # Model ran tools but never produced text: build the answer from those results
            if not final_answer and tool_logs:
                parts: list[str] = []
                for log in tool_logs:
                    res = format_tool_result_response(
                        log["tool"], log["args"], log["result"]
                    )
                    sub_answer, sub_citations = res[0], res[1]
                    if len(res) > 2 and res[2]:
                        spoken_parts.append(res[2])
                    parts.append(sub_answer)
                    citations.extend(sub_citations)
                final_answer = "\n\n".join(parts) + f"\n\n{CLOSING_LINE}"

            # Always harvest citations from any search_policy_docs tool execution in tool_logs
            for log in tool_logs:
                if log.get("tool") == "search_policy_docs":
                    for m in log.get("result", {}).get("results", []):
                        h = m.get("heading")
                        if h and h not in citations:
                            citations.append(h)

        # Fallback (or fast_mode) intent agent
        if not final_answer:
            dispatch = fallback_intent_agent(query)
            if dispatch.get("content"):
                final_answer = dispatch["content"]
            else:
                for tc in dispatch.get("tool_calls", []):
                    fn = tc.get("function", {})
                    fn_name = fn.get("name", "")
                    fn_args = _parse_args(fn.get("arguments", {}))

                    tool_res = _run_and_log_tool(
                        db, conversation.id, user_id, fn_name, fn_args, tool_logs
                    )

                    res = format_tool_result_response(fn_name, fn_args, tool_res)
                    sub_answer, sub_citations = res[0], res[1]
                    if len(res) > 2 and res[2]:
                        spoken_parts.append(res[2])
                    final_answer += sub_answer + "\n\n"
                    citations.extend(sub_citations)

                final_answer += CLOSING_LINE

        # 5. Clean, format, and polish response
        final_answer = clean_and_polish_response(final_answer, skip_closing=skip_closing)

        # If a recommendation tool ran, attach a recommendation_card for the top match
        if recommendation_card is None:
            for log in tool_logs:
                if log.get("tool") == "recommend_policies":
                    recos = log.get("result", {}).get("recommendations", [])
                    if recos:
                        top_slug = recos[0].get("product_slug", "")
                        cfg = PRODUCT_CONFIGS.get(top_slug)
                        if cfg:
                            default_si = cfg.get("default_sum_insured", cfg["min_sum_insured"])
                            q = calculate_premium_quote(top_slug, default_si, 30, frequency="monthly")
                            recommendation_card = {
                                "slug": top_slug,
                                "name": recos[0].get("product_name", cfg["name"]),
                                "cover": _format_inr_compact(default_si),
                                "premium": f"₹{int(round(q['instalment_premium'])):,} / mo",
                                "tag": "Recommended for you",
                            }
                            break

        # 6. Persist assistant response to SQLite
        save_message(db, conversation_id=conversation.id, role="assistant", content=final_answer)

        raw_spoken = " ".join(spoken_parts).strip() if spoken_parts else final_answer
        spoken_text = to_spoken_text(raw_spoken)

        return {
            "reply": final_answer.strip(),
            "spoken_reply": spoken_text.strip(),
            "conversation_id": conversation.id,
            "tool_executions": tool_logs,
            "citations": list(set(citations)),
            "recommendation_card": recommendation_card,
        }

    finally:
        db.close()