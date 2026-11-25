# backend/app/api/routers/auth.py
"""Authentication router.

Provides ``/register`` and ``/login`` endpoints that issue JWT access & refresh tokens.
All other routers depend on ``get_current_user`` (defined in ``app.core.deps`` –
we will create a thin stub later).  For now the router is functional enough to
create a user and obtain tokens.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from datetime import date
from sqlalchemy.orm import Session
from sqlalchemy import func


from app.db.session import get_db
from app.db.models.user import User
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
)

router = APIRouter()


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=6)
    # Additional realistic user details
    full_name: str = Field(..., min_length=1, description="User's full name")
    phone: str | None = Field(None, description="Contact phone number")
    dob: date | None = Field(None, description="Date of birth (YYYY-MM-DD)")
    gender: str | None = Field(None, description="Gender identity")
    city: str | None = Field(None, description="City of residence")
    state: str | None = Field(None, description="State/region of residence")
    occupation: str | None = Field(None, description="Current occupation")
    annual_income: float | None = Field(None, ge=0, description="Annual income in local currency")
    smoker: bool | None = Field(None, description="Smoking status")
    existing_conditions: list[str] | None = Field(None, description="List of known medical conditions")


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    # Check if user already exists
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User with this email already exists",
        )
    if payload.phone:
        existing_phone = db.query(User).filter(User.phone == payload.phone).first()
        if existing_phone:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="User with this phone number already exists",
            )
    # Create new user
    user = User(
        email=payload.email,
        hashed_password=hash_password(payload.password),
        role="user",
        full_name=payload.full_name,
        phone=payload.phone,
        dob=payload.dob,
        gender=payload.gender,
        city=payload.city,
        state=payload.state,
        occupation=payload.occupation,
        annual_income=payload.annual_income,
        smoker=payload.smoker if payload.smoker is not None else False,
        existing_conditions=payload.existing_conditions or [],
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    # Issue tokens
    token_data = {"sub": str(user.id)}
    access = create_access_token(token_data)
    refresh = create_refresh_token(token_data)
    return TokenResponse(access_token=access, refresh_token=refresh)



@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db)
):
    email = payload.email.strip().lower()

    # STEP 1: Check whether the account exists.
    user = db.query(User).filter(
        func.lower(User.email) == email
    ).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "USER_NOT_FOUND",
                "message": "No account found. Please create an account first."
            }
        )

    # STEP 2: Verify password.
    if not verify_password(
        payload.password,
        user.hashed_password
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "Incorrect email or password."
            },
            headers={"WWW-Authenticate": "Bearer"}
        )

    # STEP 3: Generate tokens only after successful authentication.
    token_data = {"sub": str(user.id)}

    access = create_access_token(token_data)
    refresh = create_refresh_token(token_data)

    return TokenResponse(
        access_token=access,
        refresh_token=refresh
    )


