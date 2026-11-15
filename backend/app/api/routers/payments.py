# backend/app/api/routers/payments.py
"""Payments router.

Handles premium payments and transaction receipts for demo scope.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.db.models.policy import Policy

router = APIRouter()


class PaymentRequest(BaseModel):
    policy_id: int
    amount: float


@router.post("/", status_code=status.HTTP_201_CREATED)
def make_payment(payload: PaymentRequest, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    policy = db.query(Policy).filter(Policy.id == payload.policy_id, Policy.user_id == current_user.id).first()
    if not policy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Policy not found")

    policy.status = "active"
    db.commit()
    db.refresh(policy)
    return {
        "status": "success",
        "message": f"Payment of INR {payload.amount} recorded for policy {policy.id}",
        "policy_id": policy.id,
        "policy_status": policy.status,
    }

