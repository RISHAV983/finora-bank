"""Spending categories: one name per kind of spending, used on every screen.

Each bill provider has exactly one category, and it says where the money went (Electricity,
Internet...), never a generic "Bills" or "Utilities". The seeded transactions, the upcoming bills
and every new bill payment all read it from here, so Activity, Upcoming payments and the
Spending summary always agree.

The frontend's copy lives in frontend/src/data/billProviders.js;
test_categories.py fails if the two ever differ.
"""

BILL_PROVIDER_CATEGORIES = {
    "Metro Energy": "Electricity",
    "CloudStream Internet": "Internet",
    "Bright Mobile": "Mobile",
    "ClearWater Utilities": "Water",
    "HealthPlus Insurance": "Insurance",
}

# A provider the app does not know (the API accepts any name). Still says what it is, and is
# never the vague "Bills".
OTHER_BILL_CATEGORY = "Other bills"

# Names used before categories were unified; the 0002 migration renames them in stored data.
RETIRED_CATEGORIES = {"Bills", "Utilities"}


def category_for_provider(provider):
    """The category for a bill provider's payments, by provider name (case and spaces ignored)."""
    key = " ".join(str(provider or "").split()).casefold()
    for name, category in BILL_PROVIDER_CATEGORIES.items():
        if name.casefold() == key:
            return category
    return OTHER_BILL_CATEGORY


def provider_of_description(description):
    """The known provider a transaction description names ("Metro Energy", "Metro Energy bill")."""
    text = " ".join(str(description or "").split()).casefold()
    if text.endswith(" bill"):
        text = text[: -len(" bill")]
    for name in BILL_PROVIDER_CATEGORIES:
        if name.casefold() == text:
            return name
    return None
