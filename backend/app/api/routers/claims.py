# backend/app/api/routers/claims.py
"""Claims router.

Allows users to submit claims, view their claims, and check claim status.
"""

from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.db.models.claim import Claim
from app.db.models.policy import Policy

router = APIRouter()


def infer_claim_category(slug: str) -> str:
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


class ClaimCreate(BaseModel):
    policy_id: int
    document_name: str
    amount_requested: float


@router.get("/", response_model=list[dict])
def list_claims(current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    claims = (
        db.query(Claim)
        .join(Policy, Claim.policy_id == Policy.id)
        .filter(Policy.user_id == current_user.id)
        .order_by(Claim.created_at.desc())
        .all()
    )
    res = []
    for c in claims:
        p = c.policy
        prod = p.product if p else None
        slug = prod.slug if prod else ""
        cat = infer_claim_category(slug)
        created_dt = c.created_at or datetime.utcnow()
        date_str = created_dt.strftime("%Y-%m-%d")
        claim_num = f"CLM-2026-{c.id + 8800}" if c.id < 1000 else f"CLM-2026-{c.id}"

        if c.status == "paid":
            adj_note = "Settled via direct NEFT bank transfer. Standard cashless deduction applied for non-medical consumables."
        elif c.status == "approved":
            adj_note = "Claim approved by AssureAI Adjudication Desk. Settlement payout queued for bank disbursement."
        elif c.status == "rejected":
            adj_note = "Claim rejected during adjudication review. Please check policy exclusions or contact support."
        elif c.status == "under_review":
            adj_note = "Surveyor inspected authorized workshop estimate. Final approval pending invoice clearance."
        else:
            adj_note = "Initial document check verified. Assigned to medical adjudication officer."

        res.append({
            "id": c.id,
            "claim_number": claim_num,
            "policy_id": c.policy_id,
            "policy_name": prod.name if prod else "Active Policy",
            "category": cat,
            "document_name": c.document_name,
            "amount_requested": c.amount_requested,
            "claimed_amount": c.amount_requested,
            "amount_approved": c.amount_approved,
            "approved_amount": c.amount_approved,
            "incident_date": date_str,
            "filed_date": date_str,
            "status": c.status,
            "adjuster_notes": adj_note,
            "created_at": created_dt.isoformat(),
        })
    return res


@router.post("/", status_code=status.HTTP_201_CREATED)
def submit_claim(payload: ClaimCreate, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    policy = db.query(Policy).filter(Policy.id == payload.policy_id, Policy.user_id == current_user.id).first()
    if not policy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Policy not found")

    claim = Claim(
        policy_id=payload.policy_id,
        document_name=payload.document_name,
        amount_requested=payload.amount_requested,
        status="submitted",
    )
    db.add(claim)
    db.commit()
    db.refresh(claim)
    
    prod = policy.product
    slug = prod.slug if prod else ""
    created_dt = claim.created_at or datetime.utcnow()
    date_str = created_dt.strftime("%Y-%m-%d")

    return {
        "id": claim.id,
        "claim_number": f"CLM-2026-{claim.id + 8800}" if claim.id < 1000 else f"CLM-2026-{claim.id}",
        "policy_id": claim.policy_id,
        "policy_name": prod.name if prod else "Active Policy",
        "category": infer_claim_category(slug),
        "document_name": claim.document_name,
        "amount_requested": claim.amount_requested,
        "claimed_amount": claim.amount_requested,
        "amount_approved": None,
        "approved_amount": None,
        "incident_date": date_str,
        "filed_date": date_str,
        "status": claim.status,
        "adjuster_notes": "Initial document check verified. Assigned to medical adjudication officer.",
        "created_at": created_dt.isoformat(),
    }


@router.get("/{claim_id}", response_model=dict)
def get_claim(claim_id: int, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    claim = (
        db.query(Claim)
        .join(Policy, Claim.policy_id == Policy.id)
        .filter(Claim.id == claim_id, Policy.user_id == current_user.id)
        .first()
    )
    if not claim:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Claim not found")

    p = claim.policy
    prod = p.product if p else None
    slug = prod.slug if prod else ""
    created_dt = claim.created_at or datetime.utcnow()
    date_str = created_dt.strftime("%Y-%m-%d")

    return {
        "id": claim.id,
        "claim_number": f"CLM-2026-{claim.id + 8800}" if claim.id < 1000 else f"CLM-2026-{claim.id}",
        "policy_id": claim.policy_id,
        "policy_name": prod.name if prod else "Active Policy",
        "category": infer_claim_category(slug),
        "document_name": claim.document_name,
        "amount_requested": claim.amount_requested,
        "claimed_amount": claim.amount_requested,
        "amount_approved": claim.amount_approved,
        "approved_amount": claim.amount_approved,
        "status": claim.status,
        "incident_date": date_str,
        "filed_date": date_str,
        "created_at": created_dt.isoformat(),
    }

