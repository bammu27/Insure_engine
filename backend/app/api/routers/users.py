# backend/app/api/routers/users.py
"""User management router.

Provides endpoints to:
- ``GET /me``: retrieve current authenticated user's own profile and policy underwriting details.
- ``GET /``: list all users (admin only).
- ``GET /{user_id}``: retrieve a specific user (admin only).
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_admin
from app.db.session import get_db
from app.db.models.user import User

router = APIRouter()


def serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "full_name": user.full_name,
        "phone": user.phone,
        "dob": user.dob.isoformat() if user.dob else None,
        "age": user.age,
        "gender": user.gender,
        "city": user.city,
        "state": user.state,
        "occupation": user.occupation,
        "annual_income": user.annual_income,
        "smoker": user.smoker,
        "existing_conditions": user.existing_conditions or [],
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


@router.get("/me", response_model=dict)
def get_my_profile(current_user: User = Depends(get_current_user)):
    """Retrieve profile of the currently authenticated user."""
    return serialize_user(current_user)


@router.get("/", response_model=list[dict])
def list_users(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """List all registered users (admin only)."""
    users = db.query(User).all()
    return [serialize_user(u) for u in users]


@router.get("/{user_id}", response_model=dict)
def get_user(user_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Retrieve a single user by ID (admin only)."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return serialize_user(user)
