# backend/scripts/create_admin.py
"""Utility script to create a seeded admin user.

Run with:
    uv run backend/scripts/create_admin.py

The script reads the DB URL from the same settings used by the app and
inserts a user with email ``admin@example.com`` and password ``admin``.
If the user already exists it updates the password.
"""

import os
import sys
from pathlib import Path

# Ensure the backend package is importable
BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BASE_DIR))

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.db.models.user import User

ADMIN_EMAIL = settings.admin_email
ADMIN_PASSWORD = settings.admin_password

def main() -> None:
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == ADMIN_EMAIL).first()
        hashed = hash_password(ADMIN_PASSWORD)
        if user:
            user.hashed_password = hashed
            user.role = "admin"
            if not getattr(user, "full_name", None):
                user.full_name = "System Admin"
            print(f"Updated existing admin user {ADMIN_EMAIL}")
        else:
            user = User(
                email=ADMIN_EMAIL,
                hashed_password=hashed,
                role="admin",
                full_name="System Admin",
            )
            db.add(user)
            print(f"Created admin user {ADMIN_EMAIL}")
        db.commit()
    finally:
        db.close()

if __name__ == "__main__":
    main()

