# backend/app/api/routers/admin.py
"""Admin router.

Provides endpoints for administrators to update claim statuses, view statistics, etc.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.db.session import get_db
from app.db.models.claim import Claim

router = APIRouter()

ALLOWED_CLAIM_STATUSES = {"submitted", "under_review", "approved", "paid", "rejected"}


class ClaimStatusUpdate(BaseModel):
    status: str
    amount_approved: float | None = None


def _serialize_admin_claim(c: Claim) -> dict:
    p = c.policy
    prod = p.product if p else None
    owner = p.user if p else None
    claim_num = f"CLM-2026-{c.id + 8800}" if c.id < 1000 else f"CLM-2026-{c.id}"
    pol_num = (
        (f"HAL-POL-2026-{p.id + 90000}" if p.id < 10000 else f"HAL-POL-2026-{p.id}")
        if p
        else f"POL-{c.policy_id}"
    )
    return {
        "id": c.id,
        "claim_number": claim_num,
        "policy_id": c.policy_id,
        "policy_number": pol_num,
        "product_name": prod.name if prod else "Insurance Policy",
        "product_slug": prod.slug if prod else "",
        "sum_insured": p.sum_insured if p else 0.0,
        "user_id": owner.id if owner else None,
        "user_name": (owner.full_name or owner.email) if owner else "Policyholder",
        "user_email": owner.email if owner else "",
        "user_phone": owner.phone if owner else "",
        "document_name": c.document_name,
        "amount_requested": c.amount_requested,
        "amount_approved": c.amount_approved,
        "status": c.status,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }


@router.get("/claims", response_model=list[dict])
def admin_list_claims(admin=Depends(require_admin), db: Session = Depends(get_db)):
    claims = db.query(Claim).order_by(Claim.created_at.desc()).all()
    return [_serialize_admin_claim(c) for c in claims]


@router.patch("/claims/{claim_id}", response_model=dict)
def admin_update_claim_status(
    claim_id: int,
    payload: ClaimStatusUpdate,
    admin=Depends(require_admin),
    db: Session = Depends(get_db),
):
    claim = db.query(Claim).filter(Claim.id == claim_id).first()
    if not claim:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Claim not found")

    normalized_status = (payload.status or "").strip().lower()
    if normalized_status not in ALLOWED_CLAIM_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid status '{payload.status}'. Must be one of: {', '.join(sorted(ALLOWED_CLAIM_STATUSES))}",
        )

    claim.status = normalized_status
    if payload.amount_approved is not None:
        claim.amount_approved = payload.amount_approved
    elif normalized_status == "rejected":
        claim.amount_approved = 0.0

    db.commit()
    db.refresh(claim)
    return _serialize_admin_claim(claim)

