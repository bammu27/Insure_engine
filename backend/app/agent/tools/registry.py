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
            "description": "Get tailored product recommendations for the user based on their profile, age, and existing coverage.",
            "parameters": {"type": "object", "properties": {}},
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
            # Recommend products based on age and existing conditions
            age = user.age or 30
            owned_product_ids = [p.product_id for p in user.policies]
            candidates = db.query(Product).filter(~Product.id.in_(owned_product_ids) if owned_product_ids else True).all()
            recommendations = []
            for p in candidates:
                elig = check_product_eligibility(p.slug, age=age, annual_income=user.annual_income, smoker=bool(user.smoker))
                if elig["eligible"]:
                    recommendations.append({
                        "product_slug": p.slug,
                        "product_name": p.name,
                        "reason": f"Eligible for age {age}. Comprehensive coverage matching your profile.",
                    })
                if len(recommendations) >= 3:
                    break
            return {"recommendations": recommendations}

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

