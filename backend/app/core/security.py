# backend/app/core/security.py
"""Security utilities: password hashing (argon2) and JWT handling.

The spec calls for Argon2 password hashing and JWT tokens (short‑lived access + long‑lived refresh).
Only the minimal functions needed for the auth router are provided now.
"""

from datetime import datetime, timedelta
from typing import Any, Dict

from argon2 import PasswordHasher
from jose import JWTError, jwt

from .config import settings

ph = PasswordHasher()


def hash_password(password: str) -> str:
    """Return Argon2 hash of *password*.
    """
    return ph.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    """Return ``True`` if *password* matches the stored Argon2 *hashed* value.
    """
    try:
        return ph.verify(hashed, password)
    except Exception:
        return False


def create_access_token(data: Dict[str, Any], expires_delta: timedelta | None = None) -> str:
    """Create a JWT access token.

    *data* should contain at least a ``sub`` claim (user identifier).
    """
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=settings.access_token_expire_minutes))
    to_encode.update({"exp": expire, "type": "access"})
    return jwt.encode(to_encode, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def create_refresh_token(data: Dict[str, Any], expires_delta: timedelta | None = None) -> str:
    """Create a JWT refresh token (long‑lived)."""
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(days=settings.refresh_token_expire_days))
    to_encode.update({"exp": expire, "type": "refresh"})
    return jwt.encode(to_encode, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> Dict[str, Any] | None:
    """Validate *token* and return its payload, or ``None`` if invalid/expired.
    """
    try:
        payload = jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
        return payload
    except JWTError:
        return None

