# backend/app/agent/tools/registry.py
"""Tool registry and dispatcher for the agentic loop.

Provides tool schemas (JSON schema compatible with Ollama and OpenAI function calling)
and executes tools with strict user context isolation.
"""

from __future__ import annotations
import json
from typing import Any, Callable
from sqlalchemy.orm import Session

from app.db.models.user import User
from app.db.models.product import Product
from app.db.models.policy import Policy
from app.db.models.claim import Claim
from app.rag.retriever import search_hybrid
from app.rules.calculator import check_product_eligibility, calculate_premium_quote, calculate_age


# Tool schemas for the LLM
TOOL_DEFINITIONS = [
    {
        "type": "function",
        "function": {
            "name": "search_policy_docs",
            "description": "Search verified insurance policy wording, coverage, terms, waiting periods, clauses, and exclusions.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Specific insurance question or clause topic (e.g., 'waiting period for cataract', 'suicide clause', 'room rent limit').",
                    },
                    "product_slug": {
                        "type": "string",
                        "description": "Optional specific product slug to filter search (e.g. 'anchor-term-life', 'clearview-health-individual').",
                    },
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_products",
            "description": "List available insurance products offered by the company.",
            "parameters": {
                "type": "object",
                "properties": {
                    "category": {
                        "type": "string",
                        "description": "Optional category filter (e.g. 'health', 'term_life', 'motor', 'cyber').",
                    }
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_my_policies",
            "description": "Retrieve all active and past insurance policies owned by the current authenticated user.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_policy_details",
            "description": "Retrieve comprehensive details of a specific policy by policy ID.",
            "parameters": {
                "type": "object",
                "properties": {
                    "policy_id": {"type": "integer", "description": "The numeric ID of the policy."}
                },
                "required": ["policy_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_eligibility",
            "description": "Check whether the current user is eligible to purchase a specific insurance product.",
            "parameters": {
                "type": "object",
                "properties": {
                    "product_slug": {
                        "type": "string",
                        "description": "The product slug (e.g. 'anchor-term-life', 'clearview-health-individual').",
                    },
                    "sum_insured": {
                        "type": "number",
                        "description": "The requested coverage amount in INR.",
                    },
                },
                "required": ["product_slug"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_premium_quote",
            "description": "Calculate an exact actuarial premium quote for a product and sum insured.",
            "parameters": {
                "type": "object",
                "properties": {
                    "product_slug": {
                        "type": "string",
                        "description": "Product slug to calculate quote for.",
                    },
                    "sum_insured": {
                        "type": "number",
                        "description": "Sum Insured cover in INR.",
                    },
                    "frequency": {
                        "type": "string",
                        "enum": ["annual", "half-yearly", "quarterly", "monthly"],
                        "description": "Payment instalment frequency (default: annual).",
                    },
                },
                "required": ["product_slug", "sum_insured"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "file_claim",
            "description": "File an insurance claim against an active policy owned by the user.",
            "parameters": {
                "type": "object",
                "properties": {
                    "policy_id": {"type": "integer", "description": "ID of the policy being claimed on."},
                    "document_name": {
                        "type": "string",
                        "description": "Reference name of the supporting document (e.g. 'Discharge_Summary.pdf').",
                    },
                    "amount_requested": {
                        "type": "number",
                        "description": "Claim amount in INR.",
                    },
                },
                "required": ["policy_id", "document_name", "amount_requested"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_my_claims",
            "description": "Retrieve all claims submitted by the current authenticated user.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_claim_status",
            "description": "Check the status and approval details of a specific claim by claim ID.",
            "parameters": {
                "type": "object",
                "properties": {
                    "claim_id": {"type": "integer", "description": "The numeric ID of the claim."}
                },
                "required": ["claim_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "recommend_policies",
            "description": "Get tailored product recommendations for the user based on their profile, age, and existing coverage. Optionally filter by category: 'vehicle', 'health', 'life', 'travel', 'home', 'cyber', 'crop', 'accident', or 'all'.",
            "parameters": {
                "type": "object",
                "properties": {
                    "category": {
                        "type": "string",
                        "description": "Category to filter recommendations: 'vehicle' (or 'car'/'bike'/'motor'), 'health', 'life', 'travel', 'home', 'cyber', 'crop', 'accident', or 'all'",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_user_profile",
            "description": "Get the underwriting profile attributes of the current user.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
]


def execute_tool(
    name: str,
    args: dict[str, Any],
    db: Session,
    user_id: int,
) -> dict[str, Any]:
    """Execute a tool function with injected database session and verified user context."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return {"error": "User not found"}

    try:
        if name == "search_policy_docs":
            query = args.get("query", "")
            slug = args.get("product_slug")
            results = search_hybrid(db, query=query, product_slug=slug, top_k=4)
            if not results:
                return {"message": "No matching policy clauses found.", "results": []}
            return {
                "matches_count": len(results),
                "results": [
                    {
                        "heading": r["heading_path"],
                        "product": r["product_name"],
                        "excerpt": r["text"],
                    }
                    for r in results
                ],
            }

        elif name == "list_products":
            category = args.get("category")
            q = db.query(Product)
            products = q.all()
            return {
                "products": [
                    {"id": p.id, "slug": p.slug, "name": p.name, "description": p.description}
                    for p in products
                ]
            }

        elif name == "get_my_policies":
            policies = db.query(Policy).filter(Policy.user_id == user.id).all()
            return {
                "count": len(policies),
                "policies": [
                    {
                        "policy_id": p.id,
                        "product_name": p.product.name if p.product else "Insurance Plan",
                        "sum_insured": p.sum_insured,
                        "premium": p.premium,
                        "status": p.status,
                    }
                    for p in policies
                ],
            }

        elif name == "get_policy_details":
            policy_id = int(args.get("policy_id", 0))
            policy = db.query(Policy).filter(Policy.id == policy_id, Policy.user_id == user.id).first()
            if not policy:
                return {"error": f"Policy #{policy_id} not found or does not belong to your account."}
            return {
                "policy_id": policy.id,
                "product_name": policy.product.name if policy.product else "Insurance Plan",
                "sum_insured": policy.sum_insured,
                "premium": policy.premium,
                "status": policy.status,
                "created_at": policy.created_at.isoformat() if policy.created_at else None,
            }

        elif name == "check_eligibility":
            slug = args.get("product_slug", "")
            sum_insured = float(args.get("sum_insured", 1000000.0))
            age = user.age or 30
            result = check_product_eligibility(
                product_slug=slug,
                age=age,
                sum_insured=sum_insured,
                annual_income=user.annual_income,
                smoker=bool(user.smoker),
                existing_conditions=user.existing_conditions or [],
            )
            return result

        elif name == "get_premium_quote":
            slug = args.get("product_slug", "")
            sum_insured = float(args.get("sum_insured", 1000000.0))
            frequency = args.get("frequency", "annual")
            age = user.age or 30
            has_conditions = bool(user.existing_conditions and len(user.existing_conditions) > 0)
            quote = calculate_premium_quote(
                product_slug=slug,
                sum_insured=sum_insured,
                age=age,
                smoker=bool(user.smoker),
                has_conditions=has_conditions,
                frequency=frequency,
            )
            return quote

        elif name == "file_claim":
            policy_id = int(args.get("policy_id", 0))
            doc_name = args.get("document_name", "Claim_Document.pdf")
            amount = float(args.get("amount_requested", 0.0))

            policy = db.query(Policy).filter(Policy.id == policy_id, Policy.user_id == user.id).first()
            if not policy:
                return {"error": f"Active policy #{policy_id} not found for your account."}

            claim = Claim(
                policy_id=policy.id,
                document_name=doc_name,
                amount_requested=amount,
                status="submitted",
            )
            db.add(claim)
            db.commit()
            db.refresh(claim)
            return {
                "status": "success",
                "claim_id": claim.id,
                "policy_id": claim.policy_id,
                "amount_requested": claim.amount_requested,
                "claim_status": claim.status,
                "message": f"Claim #{claim.id} filed successfully for INR {amount:,.0f}.",
            }

        elif name == "get_my_claims":
            claims = (
                db.query(Claim)
                .join(Policy, Claim.policy_id == Policy.id)
                .filter(Policy.user_id == user.id)
                .all()
            )
            return {
                "count": len(claims),
                "claims": [
                    {
                        "claim_id": c.id,
                        "policy_id": c.policy_id,
                        "document": c.document_name,
                        "amount_requested": c.amount_requested,
                        "amount_approved": c.amount_approved,
                        "status": c.status,
                        "created_at": c.created_at.isoformat() if c.created_at else None,
                    }
                    for c in claims
                ],
            }

        elif name == "get_claim_status":
            claim_id = int(args.get("claim_id", 0))
            claim = (
                db.query(Claim)
                .join(Policy, Claim.policy_id == Policy.id)
                .filter(Claim.id == claim_id, Policy.user_id == user.id)
                .first()
            )
            if not claim:
                return {"error": f"Claim #{claim_id} not found."}
            return {
                "claim_id": claim.id,
                "policy_id": claim.policy_id,
                "status": claim.status,
                "amount_requested": claim.amount_requested,
                "amount_approved": claim.amount_approved,
            }

        elif name == "get_due_payments":
            policies = db.query(Policy).filter(Policy.user_id == user.id).all()
            due_items = []
            for p in policies:
                due_items.append({
                    "policy_id": p.id,
                    "product": p.product.name if p.product else "Plan",
                    "amount_due": p.premium,
                    "status": "Due in 7 days" if p.status == "active" else "Lapsed",
                })
            return {"due_payments": due_items}

        elif name == "recommend_policies":
            age = user.age or 30
            raw_cat = (args.get("category") or "").lower().strip()

            category = "all"
            if any(k in raw_cat for k in ["vehicle", "car", "bike", "motor", "auto", "two_wheeler", "two-wheeler"]):
                category = "vehicle"
            elif any(k in raw_cat for k in ["health", "medical", "mediclaim", "hospital"]):
                category = "health"
            elif any(k in raw_cat for k in ["life", "term"]):
                category = "life"
            elif any(k in raw_cat for k in ["travel", "trip", "flight", "visa"]):
                category = "travel"
            elif any(k in raw_cat for k in ["home", "property", "house"]):
                category = "home"
            elif any(k in raw_cat for k in ["cyber", "online", "fraud"]):
                category = "cyber"
            elif any(k in raw_cat for k in ["accident"]):
                category = "accident"
            elif any(k in raw_cat for k in ["saving", "retire", "ulip"]):
                category = "savings"

            product_meta = {
                "roadwise-private-car": {
                    "category": "vehicle",
                    "highlights": "Comprehensive bumper-to-bumper car insurance with cashless repairs at 5,000+ garages and zero depreciation.",
                    "key_benefits": [
                        "Cashless claim repairs at 5,000+ network garages",
                        "Zero depreciation cover on all plastic, glass, and metal parts",
                        "24x7 emergency roadside assistance and towing support",
                    ],
                },
                "roadwise-two-wheeler": {
                    "category": "vehicle",
                    "highlights": "Comprehensive insurance for motorcycles and scooters covering accidents, theft, and third-party liabilities.",
                    "key_benefits": [
                        "Quick digital claims with video self-inspection",
                        "₹15,00,000 mandatory owner-driver personal accident cover",
                        "No Claim Bonus (NCB) retention on renewal",
                    ],
                },
                "clearview-health-individual": {
                    "category": "health",
                    "highlights": "Individual medical cover with zero room rent capping and cashless hospitalization.",
                    "key_benefits": [
                        "Cashless admission across 8,500+ network hospitals",
                        "Pre and post hospitalization medical expense cover",
                        "Annual complimentary preventive health checkup",
                    ],
                },
                "clearview-family-floater": {
                    "category": "health",
                    "highlights": "Single family floater protecting spouse, children, and parents with 100% restoration.",
                    "key_benefits": [
                        "100% sum-insured restoration on exhaustion",
                        "Maternity and newborn care benefits",
                        "Cashless daycare and OPD treatments",
                    ],
                },
                "lifeguard-critical-illness": {
                    "category": "health",
                    "highlights": "Lump-sum payout upon diagnosis of 36 critical illnesses to protect family income.",
                    "key_benefits": [
                        "100% lump-sum payout without requiring hospital bills",
                        "Covers cancer, heart attack, stroke, and major organ failures",
                        "Tax exemptions under Section 80D",
                    ],
                },
                "silverline-senior-health": {
                    "category": "health",
                    "highlights": "Senior citizen health insurance designed for ages 60–85 with reduced waiting periods.",
                    "key_benefits": [
                        "Covers pre-existing conditions after 12 months",
                        "In-home nursing and post-surgery care support",
                        "Annual complimentary geriatric health screenings",
                    ],
                },
                "anchor-term-life": {
                    "category": "life",
                    "highlights": "Pure risk term life insurance offering high financial protection at affordable fixed rates.",
                    "key_benefits": [
                        "High life risk cover up to age 75",
                        "Tax deductions under Section 80C",
                        "Optional accidental total permanent disability rider",
                    ],
                },
                "brightpath-child-education": {
                    "category": "life",
                    "highlights": "Guaranteed educational milestone payouts securing school and university funds.",
                    "key_benefits": [
                        "Milestone payouts at key educational stages",
                        "Premium waiver benefit if parent passes away",
                        "Guaranteed maturity bonus additions",
                    ],
                },
                "keystone-home-shield": {
                    "category": "home",
                    "highlights": "Comprehensive property insurance covering house structure and contents against fire, theft, and natural disasters.",
                    "key_benefits": [
                        "Structure and content protection up to ₹1,00,00,000",
                        "Emergency temporary accommodation allowance",
                        "Electrical breakdown cover for appliances",
                    ],
                },
                "wayfarer-international-travel": {
                    "category": "travel",
                    "highlights": "Worldwide overseas travel protection for medical emergencies, passport loss, and trip cancellations.",
                    "key_benefits": [
                        "Up to $500,000 overseas medical emergency cover",
                        "Compensation for lost baggage or flight delays",
                        "24x7 worldwide assistance helpline",
                    ],
                },
                "netguard-personal-cyber": {
                    "category": "cyber",
                    "highlights": "Cyber defense cover protecting against financial phishing, identity theft, and online extortion.",
                    "key_benefits": [
                        "Reimbursement for fraudulent bank and UPI transactions",
                        "Legal defense costs for identity theft and cyber harassment",
                        "Credit score restoration and data recovery support",
                    ],
                },
                "sentinel-personal-accident": {
                    "category": "accident",
                    "highlights": "24x7 global accident cover providing financial safety against accidental death and disability.",
                    "key_benefits": [
                        "100% sum insured on accidental death or permanent total disability",
                        "Weekly cash allowance during temporary recovery periods",
                        "Child education allowance bonus",
                    ],
                },
            }

            owned_product_slugs = {p.product.slug for p in user.policies if p.product}
            recommendations = []
            existing_coverage_notes = None

            if category == "vehicle":
                has_car = "roadwise-private-car" in owned_product_slugs
                has_bike = "roadwise-two-wheeler" in owned_product_slugs

                if has_car and not has_bike:
                    existing_coverage_notes = "You currently hold an active Roadwise Private Car Comprehensive policy (Policy #8)."
                    recommendations.append({
                        "product_slug": "roadwise-two-wheeler",
                        "product_name": "Roadwise Two-Wheeler Package",
                        "category": "vehicle",
                        "reason": "Comprehensive protection for your motorcycle or scooter with digital self-inspection and ₹15 Lakh owner personal accident cover.",
                        "key_benefits": product_meta["roadwise-two-wheeler"]["key_benefits"],
                    })
                    recommendations.append({
                        "product_slug": "roadwise-private-car-addons",
                        "product_name": "Roadwise Private Car Add-On Protections",
                        "category": "vehicle",
                        "reason": "Enhance your active car policy with Zero Depreciation, 24x7 Roadside Assistance, and Engine & Gearbox Protection riders.",
                        "key_benefits": [
                            "Zero Depreciation Cover (Nil-Depreciation on plastic and metal parts)",
                            "24x7 Emergency Roadside Assistance (towing, flat tyre, jumpstart)",
                            "Engine and Gearbox Protector against waterlogging damage",
                            "Return to Invoice (RTI) full original purchase price settlement",
                        ],
                    })
                elif not has_car and has_bike:
                    existing_coverage_notes = "You currently hold an active two-wheeler insurance policy."
                    recommendations.append({
                        "product_slug": "roadwise-private-car",
                        "product_name": "Roadwise Private Car Comprehensive",
                        "category": "vehicle",
                        "reason": "Comprehensive bumper-to-bumper car insurance with cashless repairs across 5,000+ garages and zero depreciation.",
                        "key_benefits": product_meta["roadwise-private-car"]["key_benefits"],
                    })
                elif has_car and has_bike:
                    existing_coverage_notes = "You already hold active policies for four-wheeler and two-wheeler."
                    recommendations.append({
                        "product_slug": "roadwise-private-car-addons",
                        "product_name": "Vehicle Policy Riders & Enhancements",
                        "category": "vehicle",
                        "reason": "Upgrade your existing motor coverage with Zero Depreciation, Consumables Cover, and 24x7 Roadside Assistance.",
                        "key_benefits": [
                            "Zero Depreciation Cover for 100% parts reimbursement",
                            "24x7 Roadside Assistance across India",
                            "Engine and Gearbox hydrostatic lock protection",
                        ],
                    })
                else:
                    recommendations.append({
                        "product_slug": "roadwise-private-car",
                        "product_name": "Roadwise Private Car Comprehensive",
                        "category": "vehicle",
                        "reason": "All-in-one bumper-to-bumper car insurance with cashless claims at 5,000+ garages and 24x7 roadside assistance.",
                        "key_benefits": product_meta["roadwise-private-car"]["key_benefits"],
                    })
                    recommendations.append({
                        "product_slug": "roadwise-two-wheeler",
                        "product_name": "Roadwise Two-Wheeler Package",
                        "category": "vehicle",
                        "reason": "Complete protection for bikes and scooters against accidents, theft, and third-party liabilities.",
                        "key_benefits": product_meta["roadwise-two-wheeler"]["key_benefits"],
                    })
            else:
                for slug, meta in product_meta.items():
                    if category != "all" and meta["category"] != category:
                        continue
                    if slug in owned_product_slugs:
                        continue
                    p = db.query(Product).filter(Product.slug == slug).first()
                    if not p:
                        continue
                    elig = check_product_eligibility(slug, age=age, annual_income=user.annual_income, smoker=bool(user.smoker))
                    if elig.get("eligible", True):
                        recommendations.append({
                            "product_slug": slug,
                            "product_name": p.name,
                            "category": meta["category"],
                            "reason": meta["highlights"],
                            "key_benefits": meta["key_benefits"],
                        })
                    if len(recommendations) >= 3:
                        break

            return {
                "category": category,
                "recommendations": recommendations,
                "existing_coverage_notes": existing_coverage_notes,
            }

        elif name == "get_user_profile":
            return {
                "full_name": user.full_name,
                "email": user.email,
                "age": user.age,
                "city": user.city,
                "state": user.state,
                "occupation": user.occupation,
                "annual_income": user.annual_income,
                "smoker": user.smoker,
                "existing_conditions": user.existing_conditions or [],
            }

        else:
            return {"error": f"Unknown tool: '{name}'"}

    except Exception as e:
        return {"error": f"Tool execution error: {str(e)}"}

