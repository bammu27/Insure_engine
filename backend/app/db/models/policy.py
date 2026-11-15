# backend/app/db/models/policy.py
"""Policy ORM model.

Represents a purchased insurance product for a user.
Fields include references to ``User`` and ``Product``, the sum insured,
calculated premium, status, and timestamps.
"""

from datetime import datetime

from sqlalchemy import Column, Integer, String, DateTime, Float, ForeignKey
from sqlalchemy.orm import relationship

from ..base import Base

class Policy(Base):
    __tablename__ = "policies"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    product_id = Column(Integer, ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    sum_insured = Column(Float, nullable=False)
    premium = Column(Float, nullable=False)
    status = Column(String, default="active", nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships for convenience (optional)
    user = relationship("User", backref="policies")
    product = relationship("Product", backref="policies")

