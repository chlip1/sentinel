import unittest

from sentinel_speech.text import build_fixes, build_say, fix_text, owner_prompt, speakable

SAY = build_say({"en": {"say": [["GPW", "the Warsaw exchange"]]}}, "en")
FIXES = build_fixes({}, "en")


def say(text):
    return speakable(text, SAY, "en")


class FixTextTest(unittest.TestCase):
    def test_assistant_name(self):
        self.assertEqual(fix_text(" centinel, what's new ", FIXES), "Sentinel, what's new")
        self.assertEqual(fix_text("hey Senty what's on today", FIXES), "hey Senti what's on today")
        self.assertEqual(fix_text("Send it to Santa in the centre", FIXES), "Send it to Santa in the centre")


class OwnerRulesTest(unittest.TestCase):
    def test_plain_rules_belong_to_the_language_of_the_config(self):
        extra = {"language": "pl", "say": [["a", "b"]], "whisperPrompt": "x", "en": {"say": [["c", "d"]]}}
        self.assertIn(("a", "b"), build_say(extra, "pl"))
        self.assertEqual(build_say(extra, "en"), [("c", "d")])
        self.assertEqual(owner_prompt(extra, "pl"), "x")
        self.assertIsNone(owner_prompt(extra, "en"))
        self.assertEqual(build_say({"language": "en", "say": [["a", "b"]]}, "en"), [("a", "b")])


class SpeakableTest(unittest.TestCase):
    def test_drops_markdown_code_and_links(self):
        text = "**Done**: see the [report](https://example.com) and `npm test`.\n```\ncode\n```"
        self.assertEqual(say(text), "Done : see the report and npm test.")

    def test_numbers(self):
        self.assertEqual(say("up 2.5%"), "up two point five percent")
        self.assertEqual(say("down −3"), "down minus three")
        self.assertEqual(say("12,500 lines"), "twelve thousand, five hundred lines")
        self.assertEqual(say("3 tasks, 2 agents"), "three tasks, two agents")

    def test_money(self):
        self.assertEqual(say("$12k"), "twelve thousand dollars")
        self.assertEqual(say("It is $1."), "It is one dollar.")
        self.assertEqual(say("500 PLN a month"), "five hundred zlotys a month")
        self.assertEqual(say("€2.5M, then more"), "two point five million euros, then more")

    def test_times(self):
        self.assertEqual(say("at 9:00"), "at nine o'clock")
        self.assertEqual(say("at 9:05 and 17:50"), "at nine oh five and five fifty PM")
        self.assertEqual(say("at 9:30 am"), "at nine thirty AM")
        self.assertEqual(say("in 1 h or 20 min"), "in one hour or twenty minutes")

    def test_dates(self):
        self.assertEqual(say("due 2026-12-22"), "due December twenty-second, twenty twenty-six")
        self.assertEqual(say("on 5/12/2026"), "on December fifth, twenty twenty-six")
        self.assertEqual(say("in 2026"), "in twenty twenty-six")

    def test_symbols_abbreviations_and_owner_words(self):
        self.assertEqual(say("e.g. 3–5 days"), "for example three to five days")
        self.assertEqual(say("GPW vs. Nasdaq"), "the Warsaw exchange versus Nasdaq")


if __name__ == "__main__":
    unittest.main()
