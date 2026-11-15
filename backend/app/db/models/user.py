# backend/app/db/models/user.py
"""User ORM model.

Fields:
- id: primary key
- email: unique, indexed
- hashed_password: stored password hash (argon2)
- role: 'user' or 'admin'
- full_name: user's full name
- phone: contact phone number (unique, indexed)
- dob: date of birth (used to compute age)
- gender: gender identity
- city: city of residence
- state: state / region of residence
- occupation: occupation
- annual_income: annual income in currency units
- smoker: smoking status flag
- existing_conditions: list of pre-existing health conditions (JSON array)
- created_at / updated_at timestamps
"""

from datetime import date, datetime

from sqlalchemy import Column, Integer, String, DateTime, Date, Boolean, Float, JSON
from sqlalchemy.orm import validates

from ..base import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String, default="user", nullable=False)

    # Realistic policy & underwriting profile fields
    full_name = Column(String, nullable=True)
    phone = Column(String, unique=True, index=True, nullable=True)
    dob = Column(Date, nullable=True)
    gender = Column(String, nullable=True)
    city = Column(String, nullable=True)
    state = Column(String, nullable=True)
    occupation = Column(String, nullable=True)
    annual_income = Column(Float, nullable=True)
    smoker = Column(Boolean, default=False, nullable=True)
    existing_conditions = Column(JSON, default=list, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    @validates("dob")
    def validate_dob(self, key, value):
        if isinstance(value, str) and value:
            return date.fromisoformat(value)
        return value

    @property
    def name(self) -> str | None:
        return self.full_name

    @name.setter
    def name(self, val: str | None) -> None:
        self.full_name = val

    @property
    def age(self) -> int | None:
        """Compute current age from date of birth (never stored statically)."""
        if not self.dob:
            return None
        today = datetime.utcnow().date()
        return today.year - self.dob.year - ((today.month, today.day) < (self.dob.month, self.dob.day))
