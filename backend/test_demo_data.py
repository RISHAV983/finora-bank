"""Checks on the seeded demo data itself."""

import unittest

from services.demo_data import ACCOUNTS, BENEFICIARIES, CARDS


class DemoDataTests(unittest.TestCase):
    def test_demo_data_unique_last_four(self):
        """A "••xxxx" label must point at exactly one account, card or beneficiary."""
        labels = (
            [("account", a["name"], a["lastFour"]) for a in ACCOUNTS]
            + [("card", c["name"], c["number"]) for c in CARDS]
            + [("beneficiary", b["name"], b["account"].lstrip("•")) for b in BENEFICIARIES]
        )
        seen = {}
        for kind, name, digits in labels:
            self.assertEqual(len(digits), 4, f"{kind} {name} needs four digits, got {digits!r}")
            self.assertNotIn(
                digits, seen, f"{kind} {name} shares ••{digits} with {seen.get(digits)}"
            )
            seen[digits] = f"{kind} {name}"


if __name__ == "__main__":
    unittest.main()
