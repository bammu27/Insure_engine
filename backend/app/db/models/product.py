# backend/app/db/models/product.py
"""Product ORM model.

Each product is defined by a slug (unique identifier), a display name and a short description.
Additional fields (e.g., loading factors) can be added later.
"""

from sqlalchemy import Column, Integer, String, Text

from ..base import Base

class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String, unique=True, index=True, nullable=False)
    name = Column(String, nullable=False)
    description = Column(Text, nullable=True)

