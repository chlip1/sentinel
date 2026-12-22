import unittest

from sentinel_speech.text import build_fixes, build_say, fix_text, speakable

SAY = build_say({"say": [["acme ?hub", "Akme Hab"]]})
FIXES = build_fixes({"fixes": [["\\bakme ?h(?:ub|ab|ap)\\b", "AcmeHub"]]})


class FixTextTest(unittest.TestCase):
    def test_assistant_name_and_owner_words(self):
        self.assertEqual(fix_text(" centinał, co nowego w akme hab ", FIXES), "Sentinel, co nowego w AcmeHub")
        self.assertEqual(fix_text("hej santy jaka pogoda", FIXES), "hej Senti jaka pogoda")


class SpeakableTest(unittest.TestCase):
    def test_drops_markdown_code_and_links(self):
        text = "**Gotowe**: zobacz [raport](https://example.com) i `npm test`.\n```\nkod\n```"
        self.assertEqual(speakable(text, SAY), "Gotowe : zobacz raport i npm test.")

    def test_units_and_numbers_in_words(self):
        self.assertEqual(speakable("Masz 12 tys. zł", SAY), "Masz dwanaście tysięcy złotych")
        self.assertEqual(speakable("wzrost o 2,5%", SAY), "wzrost o dwa przecinek pięć procent")
        self.assertEqual(speakable("spadek −3", SAY), "spadek minus trzy")

    def test_times_and_dates(self):
        self.assertEqual(speakable("o 9:30", SAY), "o dziewiąta trzydzieści")
        self.assertEqual(speakable("5.12", SAY), "piątego grudnia")

    def test_pronunciation_with_owner_words_first(self):
        self.assertEqual(speakable("AcmeHub i Claude", SAY), "Akme Hab i Klod")


if __name__ == "__main__":
    unittest.main()
