# backend/app/api/routers/notifications.py
"""Notifications router.

Allows users to retrieve reminders and notifications about policies and claims.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db

router = APIRouter()


@router.get("/", response_model=list[dict])
def list_notifications(current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    # Baseline notifications list
    return [
        {
            "id": 1,
            "title": "Welcome to Insurance Assistant",
            "message": "Your profile is active. You can browse insurance plans or ask questions in chat.",
            "is_read": False,
        }
    ]

