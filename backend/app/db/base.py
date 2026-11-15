# backend/app/db/base.py
"""SQLAlchemy declarative base used by all ORM models.
"""

from sqlalchemy.orm import declarative_base

Base = declarative_base()

