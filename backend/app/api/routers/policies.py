# backend/app/api/routers/policies.py
"""Policy management and purchasing router backed by rules engine.
"""

from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.db.models.user import User
from app.db.models.policy import Policy
from app.db.models.product import Product
from app.rules.calculator import check_product_eligibility, calculate_premium_quote

router = APIRouter()


def infer_policy_category(slug: str) -> str:
    s = (slug or "").lower()
    if any(k in s for k in ["health", "floater", "illness", "senior", "mediclaim"]):
        return "health"
    if any(k in s for k in ["term", "life"]):
        return "term_life"
    if any(k in s for k in ["car", "motor", "wheeler", "vehicle"]):
        return "motor"
    if any(k in s for k in ["cyber", "netguard"]):
        return "cyber"
    if any(k in s for k in ["travel", "wayfarer"]):
        return "travel"
    return "property"


class PolicyQuoteRequest(BaseModel):
    product_slug: str
    sum_insured: float = Field(..., gt=0)
    frequency: str = Field("annual", description="Payment frequency (annual, half-yearly, quarterly, monthly)")


class PolicyPurchaseRequest(BaseModel):
    product_slug: str
    sum_insured: float = Field(..., gt=0)
    frequency: str = Field("annual", description="Payment frequency (annual, half-yearly, quarterly, monthly)")
    nominee_name: str | None = None
    nominee_relation: str | None = None


@router.get("/", response_model=list[dict])
def list_policies(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List all policies owned by the authenticated user with rich details."""
    policies = db.query(Policy).filter(Policy.user_id == current_user.id).all()
    res = []
    for p in policies:
        slug = p.product.slug if p.product else ""
        cat = infer_policy_category(slug)
        created_dt = p.created_at or datetime.utcnow()
        start_str = created_dt.strftime("%Y-%m-%d")
        try:
            renewal_dt = created_dt.replace(year=created_dt.year + 1)
        except ValueError:
            renewal_dt = created_dt + timedelta(days=365)
        renewal_str = renewal_dt.strftime("%Y-%m-%d")
        pol_num = f"HAL-POL-2026-{p.id + 90000}" if p.id < 10000 else f"HAL-POL-2026-{p.id}"

        res.append({
            "id": p.id,
            "policy_number": pol_num,
            "product_id": p.product_id,
            "product_name": p.product.name if p.product else "Insurance Plan",
            "product_slug": slug,
            "category": cat,
            "sum_insured": p.sum_insured,
            "premium": p.premium,
            "premium_annual": p.premium,
            "frequency": "Annual",
            "status": p.status,
            "start_date": start_str,
            "renewal_date": renewal_str,
            "nominee_name": "Elena Stone" if current_user.email == "alexander.stone@example.com" else "Nominee Beneficiary",
            "nominee_relation": "Spouse" if current_user.email == "alexander.stone@example.com" else "Family",
            "created_at": created_dt.isoformat(),
        })
    return res


@router.get("/{policy_id}", response_model=dict)
def get_policy(policy_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Retrieve details for a single policy."""
    policy = db.query(Policy).filter(Policy.id == policy_id, Policy.user_id == current_user.id).first()
    if not policy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Policy not found")
    
    slug = policy.product.slug if policy.product else ""
    created_dt = policy.created_at or datetime.utcnow()
    try:
        renewal_dt = created_dt.replace(year=created_dt.year + 1)
    except ValueError:
        renewal_dt = created_dt + timedelta(days=365)

    return {
        "id": policy.id,
        "policy_number": f"HAL-POL-2026-{policy.id + 90000}" if policy.id < 10000 else f"HAL-POL-2026-{policy.id}",
        "product_id": policy.product_id,
        "product_name": policy.product.name if policy.product else "Insurance Plan",
        "product_slug": slug,
        "category": infer_policy_category(slug),
        "sum_insured": policy.sum_insured,
        "premium": policy.premium,
        "premium_annual": policy.premium,
        "frequency": "Annual",
        "status": policy.status,
        "start_date": created_dt.strftime("%Y-%m-%d"),
        "renewal_date": renewal_dt.strftime("%Y-%m-%d"),
        "created_at": created_dt.isoformat(),
    }


@router.post("/quote", response_model=dict)
def preview_policy_quote(
    payload: PolicyQuoteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Preview actuarial eligibility and premium quote before purchasing a policy."""
    product = db.query(Product).filter(Product.slug == payload.product_slug).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Product '{payload.product_slug}' not found")

    age = current_user.age or 30
    eligibility = check_product_eligibility(
        product_slug=payload.product_slug,
        age=age,
        sum_insured=payload.sum_insured,
        annual_income=current_user.annual_income,
        smoker=bool(current_user.smoker),
        existing_conditions=current_user.existing_conditions or [],
    )

    quote = calculate_premium_quote(
        product_slug=payload.product_slug,
        sum_insured=payload.sum_insured,
        age=age,
        smoker=bool(current_user.smoker),
        has_conditions=bool(current_user.existing_conditions and len(current_user.existing_conditions) > 0),
        frequency=payload.frequency,
    )
    quote["product_name"] = product.name

    return {
        "eligibility": eligibility,
        "quote": quote,
    }


@router.post("/", status_code=status.HTTP_201_CREATED)
def purchase_policy(
    payload: PolicyPurchaseRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Purchase a policy with automated eligibility validation and actuarial premium calculation."""
    product = db.query(Product).filter(Product.slug == payload.product_slug).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Product '{payload.product_slug}' not found")

    age = current_user.age or 30
    eligibility = check_product_eligibility(
        product_slug=payload.product_slug,
        age=age,
        sum_insured=payload.sum_insured,
        annual_income=current_user.annual_income,
        smoker=bool(current_user.smoker),
        existing_conditions=current_user.existing_conditions or [],
    )

    if not eligibility["eligible"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": "Ineligible for this policy", "reasons": eligibility["reasons"]},
        )

    # Calculate exact actuarial premium
    quote = calculate_premium_quote(
        product_slug=payload.product_slug,
        sum_insured=payload.sum_insured,
        age=age,
        smoker=bool(current_user.smoker),
        has_conditions=bool(current_user.existing_conditions and len(current_user.existing_conditions) > 0),
        frequency=payload.frequency,
    )
    quote["product_name"] = product.name

    policy = Policy(
        user_id=current_user.id,
        product_id=product.id,
        sum_insured=payload.sum_insured,
        premium=quote["total_annual_premium"],
        status="active",
    )
    db.add(policy)
    db.commit()
    db.refresh(policy)

    created_dt = policy.created_at or datetime.utcnow()
    try:
        renewal_dt = created_dt.replace(year=created_dt.year + 1)
    except ValueError:
        renewal_dt = created_dt + timedelta(days=365)
    pol_num = f"HAL-POL-2026-{policy.id + 90000}" if policy.id < 10000 else f"HAL-POL-2026-{policy.id}"

    return {
        "id": policy.id,
        "policy_id": policy.id,
        "policy_number": pol_num,
        "product_id": policy.product_id,
        "product_slug": product.slug,
        "product_name": product.name,
        "category": infer_policy_category(product.slug),
        "sum_insured": policy.sum_insured,
        "premium": policy.premium,
        "premium_annual": policy.premium,
        "frequency": payload.frequency.replace("-", " ").title(),
        "status": policy.status,
        "start_date": created_dt.strftime("%Y-%m-%d"),
        "renewal_date": renewal_dt.strftime("%Y-%m-%d"),
        "nominee_name": (payload.nominee_name or "").strip() or ("Elena Stone" if current_user.email == "alexander.stone@example.com" else "Nominee Beneficiary"),
        "nominee_relation": (payload.nominee_relation or "").strip() or ("Spouse" if current_user.email == "alexander.stone@example.com" else "Family"),
        "quote_breakdown": quote,
    }
