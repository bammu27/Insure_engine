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


class ClaimStatusUpdate(BaseModel):
    status: str
    amount_approved: float | None = None


@router.get("/claims", response_model=list[dict])
def admin_list_claims(admin=Depends(require_admin), db: Session = Depends(get_db)):
    claims = db.query(Claim).all()
    return [
        {
            "id": c.id,
            "policy_id": c.policy_id,
            "document_name": c.document_name,
            "amount_requested": c.amount_requested,
            "amount_approved": c.amount_approved,
            "status": c.status,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        }
        for c in claims
    ]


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

    claim.status = payload.status
    if payload.amount_approved is not None:
        claim.amount_approved = payload.amount_approved
    db.commit()
    db.refresh(claim)
    return {
        "id": claim.id,
        "status": claim.status,
        "amount_approved": claim.amount_approved,
    }

