"""Keeps the assistant's app guide in step with the real frontend navigation.

The guide in llm_service.APP_GUIDE is what the AI uses to answer "how do I..." questions. If a
page, tab or button is renamed or removed in the frontend and the guide is not updated, the
assistant sends users to screens that do not exist. These tests read the frontend source and fail
when the two drift apart.
"""

import os
import re
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from llm_service import APP_GUIDE, generate_reply

FRONTEND = Path(__file__).resolve().parent.parent / "frontend" / "src"


def _read(relative):
    return (FRONTEND / relative).read_text(encoding="utf-8")


def _first_labels(source, list_name):
    """Labels of a JSX constant like `const links = [['Dashboard', '/dashboard'], ...]`."""
    block = re.search(rf"const {list_name} = \[(.*?)\n\];", source, re.S)
    if not block:
        raise AssertionError(f"{list_name} list not found; update this test if it moved")
    return re.findall(r"\[\s*'([^']+)'", block.group(1))


@unittest.skipUnless(FRONTEND.is_dir(), "frontend source not present (backend-only checkout)")
class AppGuideMatchesFrontendTests(unittest.TestCase):
    def test_every_main_menu_page_is_named(self):
        pages = _first_labels(_read("components/Topbar.jsx"), "MAIN_LINKS")
        self.assertGreaterEqual(len(pages), 6)
        for page in pages + ["Profile", "Settings"]:
            self.assertIn(page, APP_GUIDE, f"menu page {page!r} is missing from APP_GUIDE")

    def test_every_phone_tab_is_named(self):
        tabs = _first_labels(_read("components/TabBar.jsx"), "TABS")
        for tab in tabs + ["More", "Ask Finora"]:
            self.assertIn(tab, APP_GUIDE, f"tab {tab!r} is missing from APP_GUIDE")
        self.assertIn("<span>More</span>", _read("components/TabBar.jsx"))

    def test_every_section_in_the_phone_more_panel_is_named(self):
        source = _read("components/TabBar.jsx")
        sections = _first_labels(source, "MORE_SECTIONS")
        # More lists only the pages without a tab, so it never repeats a tab.
        self.assertGreaterEqual(len(sections), 7)
        self.assertFalse(set(sections) & set(_first_labels(source, "TABS")))
        for section in sections:
            self.assertIn(section, APP_GUIDE, f"More section {section!r} is missing from APP_GUIDE")

    def test_guide_describes_no_navigation_that_does_not_exist(self):
        # There is no menu button at the top left, and the transactions page is called Activity.
        self.assertNotIn("top left", APP_GUIDE)
        self.assertNotIn("Transactions,", APP_GUIDE)
        self.assertNotIn("(Transactions)", APP_GUIDE)
        self.assertIn("<span>Ask Finora</span>", _read("components/TabBar.jsx"))

    def test_every_settings_switch_is_named(self):
        titles = re.findall(r"title: '([^']+)'", _read("pages/Settings.jsx"))
        self.assertGreaterEqual(len(titles), 2)
        for title in titles:
            self.assertIn(title, APP_GUIDE, f"setting {title!r} is missing from APP_GUIDE")

    def test_guide_says_payment_review_cannot_be_turned_off(self):
        # The old "Security confirmations" switch is gone: the assistant must not offer it.
        self.assertNotIn("Security confirmations", APP_GUIDE)
        self.assertNotIn("Security confirmations", _read("pages/Settings.jsx"))
        self.assertIn("cannot be turned off", APP_GUIDE)

    def test_every_button_the_guide_quotes_exists_in_the_app(self):
        source = "\n".join(p.read_text(encoding="utf-8") for p in FRONTEND.rglob("*.jsx"))
        for label in (
            "Review transfer",
            "Confirm demo transfer",
            "Review payment",
            "Confirm demo payment",
            "Add beneficiary",
            "Edit details",
            "Conversation history",
            "Freeze demo card",
            "Unfreeze demo card",
            "Mark read",
            "Mark all read",
        ):
            self.assertIn(label, APP_GUIDE)
            self.assertIn(label, source, f"APP_GUIDE quotes {label!r} but no screen has it")

    def test_removed_navigation_is_not_described(self):
        self.assertNotIn("sidebar", APP_GUIDE.lower())
        self.assertIn("no separate assistant page", APP_GUIDE)
        nav = _first_labels(_read("components/Topbar.jsx"), "MAIN_LINKS")
        self.assertNotIn("Assistant", nav)


class AppGuideIsSentToTheModelTests(unittest.TestCase):
    def test_system_prompt_uses_the_ask_finora_name_and_the_current_guide(self):
        module = types.ModuleType("openai")
        client = MagicMock()
        client.chat.completions.create.return_value = types.SimpleNamespace(
            choices=[types.SimpleNamespace(message=types.SimpleNamespace(content="ok"))]
        )
        module.OpenAI = MagicMock(return_value=client)
        for name in (
            "APIConnectionError",
            "APIStatusError",
            "APITimeoutError",
            "AuthenticationError",
            "RateLimitError",
        ):
            setattr(module, name, type(name, (Exception,), {}))
        env = {"OPENAI_API_KEY": "test-key-not-real", "OPENAI_MODEL": "gpt-4o-mini"}
        with patch.dict(sys.modules, {"openai": module}), patch.dict(os.environ, env):
            os.environ.pop("FINORA_TEST_LLM", None)
            generate_reply("How do I freeze my card?", [], {"demo_only": True})
        system = client.chat.completions.create.call_args.kwargs["messages"][0]["content"]
        self.assertTrue(system.startswith("You are Ask Finora"))
        self.assertIn(APP_GUIDE, system)
        self.assertNotIn("Finora Assistant", system)
        self.assertNotIn("left sidebar", system)


if __name__ == "__main__":
    unittest.main()
