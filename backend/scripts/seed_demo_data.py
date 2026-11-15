# backend/scripts/seed_demo_data.py
"""Seed demo user, policies, and claims for testing and frontend presentation.
"""

from datetime import datetime, timedelta
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BASE_DIR))

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.db.models.user import User
from app.db.models.product import Product
from app.db.models.policy import Policy
from app.db.models.claim import Claim

def seed_demo_data():
    db = SessionLocal()
    try:
        # 1. Alexander Stone
        email = "alexander.stone@example.com"
        user = db.query(User).filter(User.email == email).first()
        hashed = hash_password("password123")
        
        if not user:
            user = User(
                email=email,
                hashed_password=hashed,
                role="user",
                full_name="Alexander Stone",
                phone="+91 98765 43210",
                dob="1992-06-15",
                gender="Male",
                city="Pune",
                state="Maharashtra",
                occupation="Senior Product Architect",
                annual_income=2400000,
                smoker=0,
                existing_conditions=["Mild Asthma"],
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            print(f"Created demo user {email} (id={user.id})")
        else:
            user.hashed_password = hashed
            user.full_name = "Alexander Stone"
            user.phone = "+91 98765 43210"
            user.dob = "1992-06-15"
            user.city = "Pune"
            user.state = "Maharashtra"
            user.occupation = "Senior Product Architect"
            user.annual_income = 2400000
            user.smoker = 0
            user.existing_conditions = ["Mild Asthma"]
            db.commit()
            print(f"Updated demo user {email} (id={user.id})")

        # 2. Seed Alexander's Policies
        p_term = db.query(Product).filter(Product.slug == "anchor-term-life").first()
        p_health = db.query(Product).filter(Product.slug == "clearview-health-individual").first()
        p_car = db.query(Product).filter(Product.slug == "roadwise-private-car").first()

        existing_policies = db.query(Policy).filter(Policy.user_id == user.id).all()
        if not existing_policies:
            policies_to_add = []
            if p_term:
                policies_to_add.append(
                    Policy(
                        user_id=user.id,
                        product_id=p_term.id,
                        sum_insured=10000000.0,
                        premium=11250.0,
                        status="active",
                        created_at=datetime.utcnow() - timedelta(days=240),
                    )
                )
            if p_health:
                policies_to_add.append(
                    Policy(
                        user_id=user.id,
                        product_id=p_health.id,
                        sum_insured=1500000.0,
                        premium=21500.0,
                        status="active",
                        created_at=datetime.utcnow() - timedelta(days=90),
                    )
                )
            if p_car:
                policies_to_add.append(
                    Policy(
                        user_id=user.id,
                        product_id=p_car.id,
                        sum_insured=950000.0,
                        premium=15500.0,
                        status="active",
                        created_at=datetime.utcnow() - timedelta(days=340),
                    )
                )
            db.add_all(policies_to_add)
            db.commit()
            print(f"Added {len(policies_to_add)} policies for {email}")

        # 3. Seed Alexander's Claims
        alex_policies = db.query(Policy).filter(Policy.user_id == user.id).all()
        policy_by_prod = {p.product.slug: p for p in alex_policies if p.product}

        existing_claims = (
            db.query(Claim)
            .join(Policy, Claim.policy_id == Policy.id)
            .filter(Policy.user_id == user.id)
            .all()
        )

        if not existing_claims and policy_by_prod:
            claims_to_add = []
            if "clearview-health-individual" in policy_by_prod:
                hp = policy_by_prod["clearview-health-individual"]
                claims_to_add.append(
                    Claim(
                        policy_id=hp.id,
                        document_name="Hospital_Discharge_Summary_RubyHall.pdf",
                        amount_requested=68500.0,
                        amount_approved=64200.0,
                        status="paid",
                        created_at=datetime.utcnow() - timedelta(days=60),
                    )
                )
                claims_to_add.append(
                    Claim(
                        policy_id=hp.id,
                        document_name="Diagnostic_MRI_Lab_Receipts.pdf",
                        amount_requested=14500.0,
                        amount_approved=None,
                        status="submitted",
                        created_at=datetime.utcnow() - timedelta(days=3),
                    )
                )
            if "roadwise-private-car" in policy_by_prod:
                cp = policy_by_prod["roadwise-private-car"]
                claims_to_add.append(
                    Claim(
                        policy_id=cp.id,
                        document_name="Bumper_Dent_Repair_Estimate.pdf",
                        amount_requested=32000.0,
                        amount_approved=28500.0,
                        status="under_review",
                        created_at=datetime.utcnow() - timedelta(days=12),
                    )
                )
            db.add_all(claims_to_add)
            db.commit()
            print(f"Added {len(claims_to_add)} claims for {email}")

        print("Demo seed complete!")
    finally:
        db.close()

if __name__ == "__main__":
    seed_demo_data()
