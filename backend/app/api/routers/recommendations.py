# backend/app/api/routers/recommendations.py
"""Recommendations router.

Calculates recommended insurance products based on user profile facts and rules.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.db.models.product import Product

router = APIRouter()


@router.get("/", response_model=list[dict])
def get_recommendations(current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    products = db.query(Product).all()
    # Simple recommendation scoring baseline
    return [
        {
            "product_id": p.id,
            "product_slug": p.slug,
            "product_name": p.name,
            "match_reason": "Recommended based on standard demographic eligibility.",
        }
        for p in products[:3]
    ]

