# backend/app/db/models/claim.py
"""Claim ORM model.

Stores a claim made against a policy.  The spec records only the document name
(no file upload), so we keep a ``document_name`` field.  Status progresses
through ``submitted`` → ``under_review`` → ``approved`` / ``rejected``.
"""

from datetime import datetime

from sqlalchemy import Column, Integer, String, DateTime, Float, ForeignKey
from sqlalchemy.orm import relationship

from ..base import Base

class Claim(Base):
    __tablename__ = "claims"

    id = Column(Integer, primary_key=True, index=True)
    policy_id = Column(Integer, ForeignKey("policies.id", ondelete="CASCADE"), nullable=False)
    document_name = Column(String, nullable=False)
    amount_requested = Column(Float, nullable=False)
    amount_approved = Column(Float, nullable=True)
    status = Column(String, default="submitted", nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    policy = relationship("Policy", backref="claims")

