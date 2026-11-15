# backend/app/api/routers/products.py
"""Product catalog router with rich metadata for frontend presentation.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.db.models.product import Product

router = APIRouter()

PRODUCT_METADATA: dict[str, dict] = {
    "anchor-term-life": {
        "category": "term_life",
        "category_label": "Term Life",
        "min_age": 18,
        "max_age": 65,
        "sum_insured_range": "₹25 Lakh to ₹10 Crore",
        "starting_monthly_inr": 499,
        "headline_benefit": "Pure financial security with 100% tax-free death benefit for family.",
        "features": ["Zero maturity deductions", "Accelerated terminal illness cover", "Spouse waiver of premium add-on"],
        "popular": True,
    },
    "clearview-health-individual": {
        "category": "health",
        "category_label": "Health",
        "min_age": 18,
        "max_age": 65,
        "sum_insured_range": "₹3 Lakh to ₹50 Lakh",
        "starting_monthly_inr": 899,
        "headline_benefit": "Zero room rent caps, unlimited restoration, and 10,000+ cashless hospitals.",
        "features": ["100% reload of sum insured", "60 days pre / 180 days post hospital", "Annual free health checkup"],
        "popular": True,
    },
    "clearview-family-floater": {
        "category": "health",
        "category_label": "Health",
        "min_age": 18,
        "max_age": 65,
        "sum_insured_range": "₹5 Lakh to ₹1 Crore",
        "starting_monthly_inr": 1450,
        "headline_benefit": "One single comprehensive health umbrella covering self, spouse, and up to 4 children.",
        "features": ["Maternity & newborn cover after 2 yrs", "Air ambulance included", "No-claim bonus up to 100%"],
        "popular": True,
    },
    "roadwise-private-car": {
        "category": "motor",
        "category_label": "Motor",
        "min_age": 18,
        "max_age": 80,
        "sum_insured_range": "Market IDV (Up to ₹50 Lakh)",
        "starting_monthly_inr": 650,
        "headline_benefit": "Zero-depreciation bumper-to-bumper protection with 24x7 roadside assist.",
        "features": ["Engine & gearbox protection", "Consumables expense cover", "Return-to-invoice rider"],
        "popular": True,
    },
    "lifeguard-critical-illness": {
        "category": "health",
        "category_label": "Critical Illness",
        "min_age": 18,
        "max_age": 60,
        "sum_insured_range": "₹5 Lakh to ₹50 Lakh",
        "starting_monthly_inr": 580,
        "headline_benefit": "Instant lump-sum payout on diagnosis of 36 critical illnesses like cancer or stroke.",
        "features": ["Lump-sum direct payout", "No hospitalisation bill proofs needed", "Second medical opinion"],
    },
    "silverline-senior-health": {
        "category": "health",
        "category_label": "Senior Health",
        "min_age": 60,
        "max_age": 80,
        "sum_insured_range": "₹3 Lakh to ₹25 Lakh",
        "starting_monthly_inr": 2100,
        "headline_benefit": "Specially crafted for parents with reduced 1-year pre-existing waiting periods.",
        "features": ["AYUSH & homecare treatment", "Cataract and joint replacement limits", "Dedicated elderly care manager"],
    },
    "sentinel-personal-accident": {
        "category": "property",
        "category_label": "Accident",
        "min_age": 18,
        "max_age": 70,
        "sum_insured_range": "₹5 Lakh to ₹2 Crore",
        "starting_monthly_inr": 180,
        "headline_benefit": "Worldwide 24-hour protection against accidental death and permanent disability.",
        "features": ["100% SI on permanent disability", "Weekly income benefit during recovery", "Children education grant"],
    },
    "netguard-personal-cyber": {
        "category": "cyber",
        "category_label": "Cyber Shield",
        "min_age": 18,
        "max_age": 75,
        "sum_insured_range": "₹50,000 to ₹10 Lakh",
        "starting_monthly_inr": 120,
        "headline_benefit": "Safeguard your family against UPI frauds, identity theft, malware, and social extortion.",
        "features": ["UPI & bank phishing compensation", "Legal defense & cyber lawyer fees", "Data restoration costs"],
    },
    "roadwise-two-wheeler": {
        "category": "motor",
        "category_label": "Two Wheeler",
        "min_age": 18,
        "max_age": 75,
        "sum_insured_range": "IDV up to ₹5 Lakh",
        "starting_monthly_inr": 99,
        "headline_benefit": "Instant 2-minute comprehensive policy issuance for scooters and motorcycles.",
        "features": ["Cashless repairs at 3000+ garages", "Zero paperwork digital inspection", "Third-party liability covered"],
    },
    "keystone-home-shield": {
        "category": "property",
        "category_label": "Home",
        "min_age": 21,
        "max_age": 80,
        "sum_insured_range": "₹10 Lakh to ₹5 Crore",
        "starting_monthly_inr": 299,
        "headline_benefit": "Complete structure and contents coverage against fire, flood, earthquake, and burglary.",
        "features": ["New-for-old replacement", "Alternative accommodation cover", "Jewellery & electronics covered"],
    },
    "wayfarer-international-travel": {
        "category": "travel",
        "category_label": "Travel",
        "min_age": 1,
        "max_age": 85,
        "sum_insured_range": "$50,000 to $500,000",
        "starting_monthly_inr": 350,
        "headline_benefit": "Seamless worldwide cashless hospitalization, flight delay, and baggage loss protection.",
        "features": ["Schengen visa compliant", "Emergency medical evacuation", "Passport loss reimbursement"],
    },
}


def _enrich_product(p: Product) -> dict:
    meta = PRODUCT_METADATA.get(p.slug, {})
    return {
        "id": p.id,
        "slug": p.slug,
        "name": p.name,
        "description": p.description or meta.get("headline_benefit", ""),
        "category": meta.get("category", "property"),
        "category_label": meta.get("category_label", "General Insurance"),
        "min_age": meta.get("min_age", 18),
        "max_age": meta.get("max_age", 70),
        "sum_insured_range": meta.get("sum_insured_range", "Custom Sum Insured"),
        "starting_monthly_inr": meta.get("starting_monthly_inr", 499),
        "headline_benefit": meta.get("headline_benefit", p.description or "Comprehensive insurance coverage."),
        "features": meta.get("features", ["Instant digital policy", "Cashless claim settlement", "24x7 customer support"]),
        "popular": meta.get("popular", False),
    }


@router.get("/", response_model=list[dict])
def list_products(db: Session = Depends(get_db)):
    products = db.query(Product).all()
    return [_enrich_product(p) for p in products]


@router.get("/{slug}", response_model=dict)
def get_product(slug: str, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.slug == slug).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
    return _enrich_product(product)

