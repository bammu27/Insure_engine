# backend/app/rules/calculator.py
"""Actuarial pricing formulas, eligibility validation, and rule evaluation.
"""

from __future__ import annotations
from datetime import date, datetime
from typing import Any


PRODUCT_CONFIGS: dict[str, dict[str, Any]] = {
    "anchor-term-life": {
        "name": "Anchor Term Life Plan",
        "category": "term_life",
        "min_age": 18,
        "max_age": 65,
        "max_maturity_age": 85,
        "min_sum_insured": 2500000.0,
        "max_sum_insured": 100000000.0,
        "base_rate_per_1000": 1.25,
        "smoker_loading_pct": 50.0,
        "condition_loading_pct": 30.0,
    },
    "clearview-health-individual": {
        "name": "Clearview Health Individual",
        "category": "health",
        "min_age": 18,
        "max_age": 65,
        "max_maturity_age": 99,
        "min_sum_insured": 300000.0,
        "max_sum_insured": 5000000.0,
        "base_rate_per_1000": 14.5,
        "smoker_loading_pct": 20.0,
        "condition_loading_pct": 35.0,
    },
    "clearview-family-floater": {
        "name": "Clearview Family Floater",
        "category": "health",
        "min_age": 18,
        "max_age": 65,
        "max_maturity_age": 99,
        "min_sum_insured": 500000.0,
        "max_sum_insured": 10000000.0,
        "base_rate_per_1000": 22.0,
        "smoker_loading_pct": 15.0,
        "condition_loading_pct": 30.0,
    },
    "lifeguard-critical-illness": {
        "name": "Lifeguard Critical Illness",
        "category": "critical_illness",
        "min_age": 18,
        "max_age": 60,
        "max_maturity_age": 75,
        "min_sum_insured": 500000.0,
        "max_sum_insured": 5000000.0,
        "base_rate_per_1000": 8.0,
        "smoker_loading_pct": 40.0,
        "condition_loading_pct": 50.0,
    },
    "silverline-senior-health": {
        "name": "Silverline Senior Health",
        "category": "health",
        "min_age": 60,
        "max_age": 80,
        "max_maturity_age": 99,
        "min_sum_insured": 300000.0,
        "max_sum_insured": 2500000.0,
        "base_rate_per_1000": 38.0,
        "smoker_loading_pct": 25.0,
        "condition_loading_pct": 25.0,
    },
    "sentinel-personal-accident": {
        "name": "Sentinel Personal Accident",
        "category": "accident",
        "min_age": 18,
        "max_age": 70,
        "max_maturity_age": 75,
        "min_sum_insured": 500000.0,
        "max_sum_insured": 20000000.0,
        "base_rate_per_1000": 1.8,
        "smoker_loading_pct": 0.0,
        "condition_loading_pct": 0.0,
    },
    "roadwise-private-car": {
        "name": "Roadwise Private Car",
        "category": "motor",
        "min_age": 18,
        "max_age": 80,
        "max_maturity_age": 99,
        "min_sum_insured": 100000.0,
        "max_sum_insured": 5000000.0,
        "base_rate_per_1000": 28.0,
        "smoker_loading_pct": 0.0,
        "condition_loading_pct": 0.0,
    },
    "netguard-personal-cyber": {
        "name": "Netguard Personal Cyber Cover",
        "category": "cyber",
        "min_age": 18,
        "max_age": 75,
        "max_maturity_age": 99,
        "min_sum_insured": 50000.0,
        "max_sum_insured": 1000000.0,
        "default_sum_insured": 300000.0,
        "base_rate_per_1000": 6.5,
        "smoker_loading_pct": 0.0,
        "condition_loading_pct": 0.0,
    },
    "roadwise-two-wheeler": {
        "name": "Roadwise Two-Wheeler Package",
        "category": "motor",
        "min_age": 18,
        "max_age": 75,
        "max_maturity_age": 99,
        "min_sum_insured": 25000.0,
        "max_sum_insured": 500000.0,
        "default_sum_insured": 100000.0,
        "base_rate_per_1000": 22.0,
        "smoker_loading_pct": 0.0,
        "condition_loading_pct": 0.0,
    },
    "keystone-home-shield": {
        "name": "Keystone Home Shield",
        "category": "property",
        "min_age": 21,
        "max_age": 80,
        "max_maturity_age": 99,
        "min_sum_insured": 1000000.0,
        "max_sum_insured": 50000000.0,
        "default_sum_insured": 5000000.0,
        "base_rate_per_1000": 1.6,
        "smoker_loading_pct": 0.0,
        "condition_loading_pct": 0.0,
    },
    "wayfarer-international-travel": {
        "name": "Wayfarer International Travel Cover",
        "category": "travel",
        "min_age": 1,
        "max_age": 85,
        "max_maturity_age": 99,
        "min_sum_insured": 500000.0,
        "max_sum_insured": 25000000.0,
        "default_sum_insured": 2500000.0,
        "base_rate_per_1000": 3.2,
        "smoker_loading_pct": 0.0,
        "condition_loading_pct": 15.0,
    },
    "brightpath-child-education": {
        "name": "Brightpath Child Education Plan",
        "category": "term_life",
        "min_age": 21,
        "max_age": 55,
        "max_maturity_age": 75,
        "min_sum_insured": 500000.0,
        "max_sum_insured": 25000000.0,
        "default_sum_insured": 2000000.0,
        "base_rate_per_1000": 4.2,
        "smoker_loading_pct": 25.0,
        "condition_loading_pct": 20.0,
    },
    "evergreen-savings-endowment": {
        "name": "Evergreen Savings Endowment Plan",
        "category": "term_life",
        "min_age": 18,
        "max_age": 60,
        "max_maturity_age": 80,
        "min_sum_insured": 500000.0,
        "max_sum_insured": 20000000.0,
        "default_sum_insured": 1500000.0,
        "base_rate_per_1000": 5.0,
        "smoker_loading_pct": 20.0,
        "condition_loading_pct": 20.0,
    },
    "harvest-shield-crop": {
        "name": "Harvest Shield Crop Cover",
        "category": "property",
        "min_age": 18,
        "max_age": 75,
        "max_maturity_age": 99,
        "min_sum_insured": 50000.0,
        "max_sum_insured": 2500000.0,
        "default_sum_insured": 250000.0,
        "base_rate_per_1000": 12.0,
        "smoker_loading_pct": 0.0,
        "condition_loading_pct": 0.0,
    },
    "horizon-retirement-annuity": {
        "name": "Horizon Retirement Income Plan",
        "category": "term_life",
        "min_age": 25,
        "max_age": 70,
        "max_maturity_age": 99,
        "min_sum_insured": 1000000.0,
        "max_sum_insured": 50000000.0,
        "default_sum_insured": 3000000.0,
        "base_rate_per_1000": 4.5,
        "smoker_loading_pct": 10.0,
        "condition_loading_pct": 15.0,
    },
    "summit-wealth-builder-ulip": {
        "name": "Summit Wealth Builder Unit-Linked Plan",
        "category": "term_life",
        "min_age": 18,
        "max_age": 60,
        "max_maturity_age": 80,
        "min_sum_insured": 500000.0,
        "max_sum_insured": 30000000.0,
        "default_sum_insured": 2500000.0,
        "base_rate_per_1000": 3.8,
        "smoker_loading_pct": 15.0,
        "condition_loading_pct": 15.0,
    },
}

DEFAULT_CONFIG: dict[str, Any] = {
    "name": "General Comprehensive Plan",
    "category": "general",
    "min_age": 18,
    "max_age": 65,
    "max_maturity_age": 85,
    "min_sum_insured": 100000.0,
    "max_sum_insured": 50000000.0,
    "base_rate_per_1000": 10.0,
    "smoker_loading_pct": 20.0,
    "condition_loading_pct": 25.0,
}

FREQUENCY_FACTORS = {
    "annual": 1.0,
    "yearly": 1.0,
    "half-yearly": 0.51,
    "semi-annual": 0.51,
    "quarterly": 0.26,
    "monthly": 0.088,
}


def calculate_age(dob: date | str | None) -> int:
    """Calculate integer age from date or ISO string."""
    if not dob:
        return 30  # default assumption
    if isinstance(dob, str):
        try:
            dob = datetime.fromisoformat(dob.replace("Z", "")).date()
        except Exception:
            return 30
    today = datetime.utcnow().date()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def get_age_factor(age: int) -> float:
    """Age rating factor multiplier."""
    if age < 25:
        return 0.85
    elif age <= 35:
        return 1.0
    elif age <= 45:
        return 1.35
    elif age <= 55:
        return 1.85
    elif age <= 65:
        return 2.5
    else:
        return 3.5


def check_product_eligibility(
    product_slug: str,
    age: int,
    sum_insured: float | None = None,
    annual_income: float | None = None,
    smoker: bool = False,
    existing_conditions: list[str] | None = None,
) -> dict[str, Any]:
    """Evaluate whether an applicant is eligible for a product."""
    cfg = PRODUCT_CONFIGS.get(product_slug, DEFAULT_CONFIG)
    reasons: list[str] = []
    eligible = True

    # 1. Entry age checks
    if age < cfg["min_age"]:
        eligible = False
        reasons.append(f"Applicant age ({age}) is below minimum entry age ({cfg['min_age']}).")
    elif age > cfg["max_age"]:
        eligible = False
        reasons.append(f"Applicant age ({age}) exceeds maximum entry age ({cfg['max_age']}).")

    # 2. Sum insured bounds
    if sum_insured is not None:
        if sum_insured < cfg["min_sum_insured"]:
            eligible = False
            reasons.append(
                f"Requested cover (INR {sum_insured:,.0f}) is below minimum allowed (INR {cfg['min_sum_insured']:,.0f})."
            )
        elif sum_insured > cfg["max_sum_insured"]:
            eligible = False
            reasons.append(
                f"Requested cover (INR {sum_insured:,.0f}) exceeds maximum allowed (INR {cfg['max_sum_insured']:,.0f})."
            )

    # 3. Income multiplier check for term insurance
    if cfg["category"] == "term_life" and sum_insured and annual_income:
        multiplier = 20 if age <= 40 else (15 if age <= 50 else 10)
        max_income_si = annual_income * multiplier
        if sum_insured > max_income_si:
            eligible = False
            reasons.append(
                f"Requested Sum Insured exceeds {multiplier}x annual income maximum (INR {max_income_si:,.0f})."
            )

    if eligible:
        reasons.append("Applicant meets all eligibility criteria for this policy.")

    return {
        "eligible": eligible,
        "product_slug": product_slug,
        "product_name": cfg["name"],
        "age": age,
        "reasons": reasons,
    }


def calculate_premium_quote(
    product_slug: str,
    sum_insured: float,
    age: int,
    smoker: bool = False,
    has_conditions: bool = False,
    frequency: str = "annual",
) -> dict[str, Any]:
    """Calculate exact actuarial premium breakdown with GST and instalment frequency."""
    cfg = PRODUCT_CONFIGS.get(product_slug, DEFAULT_CONFIG)

    base_annual = (sum_insured / 1000.0) * cfg["base_rate_per_1000"]
    age_factor = get_age_factor(age)
    age_adjusted = base_annual * age_factor

    smoker_multiplier = 1.0 + (cfg["smoker_loading_pct"] / 100.0) if smoker else 1.0
    conditions_multiplier = 1.0 + (cfg["condition_loading_pct"] / 100.0) if has_conditions else 1.0

    loaded_premium = age_adjusted * smoker_multiplier * conditions_multiplier
    annual_premium = round(loaded_premium, 2)
    gst = round(annual_premium * 0.18, 2)
    total_annual = round(annual_premium + gst, 2)

    freq_factor = FREQUENCY_FACTORS.get(frequency.lower(), 1.0)
    instalment_premium = round(total_annual * freq_factor, 2)

    return {
        "product_slug": product_slug,
        "product_name": cfg["name"],
        "sum_insured": sum_insured,
        "age": age,
        "smoker_loading_pct": cfg["smoker_loading_pct"] if smoker else 0.0,
        "condition_loading_pct": cfg["condition_loading_pct"] if has_conditions else 0.0,
        "annual_net_premium": annual_premium,
        "gst_18_pct": gst,
        "total_annual_premium": total_annual,
        "frequency": frequency,
        "instalment_premium": instalment_premium,
    }

