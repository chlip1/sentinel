"""English: how the recogniser mishears, and how a reply should be read aloud."""

import re

from num2words import num2words

CODE = "en"
FALLBACK_VOICE = "en_US-john-medium"

PRERENDER = ["Let me check.", "Looking now.", "One moment.", "On it.", "Taking a look.", "The rest is on the screen.", "I'm here.", "Done."]

CORE_FIXES = [
    (r"\b[sc][ae]nt[aeiy]n(?:el|al|ell|le)\b", "Sentinel"),
    (r"^(\W*(?:hey|hi|hello|ok|okay)?\W*)[sc][ae]nt(?:i|y|ie)\b", r"\1Senti"),
]

CORE_SAY = []

# Amounts, after a number and an optional "k", "M" or "bn". The currency may come first, as in "$12k".
CURRENCIES = {"$": "dollars", "USD": "dollars", "€": "euros", "EUR": "euros", "£": "pounds", "GBP": "pounds", "PLN": "zlotys", "z\u0142": "zlotys"}
SCALES = {"k": "thousand", "K": "thousand", "M": "million", "m": "million", "bn": "billion", "B": "billion"}
_CURRENCY = "|".join(re.escape(c) for c in CURRENCIES)
_AMOUNT = r"\d[\d,]*(?:\.\d+)?"


def _money(match):
    amount, scale = match.group("amount").rstrip(","), match.group("scale")
    tail = "," if match.group("amount").endswith(",") else ""
    return " ".join(x for x in [amount, SCALES.get(scale), CURRENCIES[match.group("currency")]] if x) + tail


UNITS = [
    (r"\be\.g\.", "for example"),
    (r"\bi\.e\.", "that is"),
    (r"\bvs\b\.?", "versus"),
    (rf"(?P<currency>{_CURRENCY})\s*(?P<amount>{_AMOUNT})(?:\s?(?P<scale>k|K|M|m|bn|B)\b)?", _money),
    (rf"(?P<amount>{_AMOUNT})(?:\s?(?P<scale>k|K|M|m|bn|B))?\s*(?P<currency>{_CURRENCY})(?!\w)", _money),
    (r"(\d)\s?k\b", r"\1 thousand"),
    (r"(\d)\s?M\b", r"\1 million"),
    (r"(\d)\s?bn\b", r"\1 billion"),
    (r"(\d)\s*%", r"\1 percent"),
    (r"(\d)\s*h\b", r"\1 hours"),
    (r"(\d)\s*min\b", r"\1 minutes"),
    (r"(?<![\d.,])1 (hour|minute|dollar|euro|pound|zloty)s\b", r"1 \1"),
]

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

# Characters a voice cannot read.
SYMBOLS = {"→": ", ", "—": ", ", "–": " to ", "×": " times ", "≈": "about ", "~": "about "}

LINK = "link"


def in_words(number, **options):
    return num2words(number, lang=CODE, **options)


def say_time(match):
    """9:05 → "nine oh five", 17:50 → "five fifty PM", 9:00 → "nine o'clock"; a written am or pm is kept."""
    h, m, half = int(match.group(1)), int(match.group(2)), match.group(3)
    if h > 23 or m > 59:
        return match.group(0)
    suffix = f" {half.upper()}M" if half else " PM" if h > 12 else " AM" if h == 0 else ""
    out = in_words(h % 12 or 12)
    if m:
        out += (" oh " if m < 10 else " ") + in_words(m)
    elif not suffix:
        out += " o'clock"
    return out + suffix


def _date(day, month, year, original):
    if not (1 <= day <= 31 and 1 <= month <= 12):
        return original
    return f"{MONTHS[month - 1]} {in_words(day, to='ordinal')}" + (f", {in_words(year, to='year')}" if year else "")


def say_iso_date(match):
    """2026-12-22 in words."""
    return _date(int(match.group(3)), int(match.group(2)), int(match.group(1)), match.group(0))


def say_date(match):
    """22/12/2026 or 22.12.2026 in words, the day first."""
    return _date(int(match.group(1)), int(match.group(2)), int(match.group(3)), match.group(0))


def say_year(match):
    """in 2026 → "in twenty twenty-six"."""
    return f"{match.group(1)} {in_words(int(match.group(2)), to='year')}"


def say_number(match):
    """Numbers in words, with sign, thousands separators and decimals read digit by digit."""
    raw = match.group(0)
    sign = ""
    if raw[0] in "+-−":
        sign = "plus " if raw[0] == "+" else "minus "
        raw = raw[1:]
    whole, _, fraction = re.sub(r"[,\u00a0]", "", raw).partition(".")
    text = in_words(int(whole))
    if fraction.strip("0"):
        text += " point " + " ".join(in_words(int(d)) for d in fraction.rstrip("0"))
    return sign + text


def numbers_in_words(text):
    """Times, dates and numbers."""
    t = text
    t = re.sub(r"\b(\d{1,2}):(\d{2})\b(?:\s?([AaPp])\.?[Mm]\b\.?)?", say_time, t)
    t = re.sub(r"\b(\d{4})-(\d{2})-(\d{2})\b", say_iso_date, t)
    t = re.sub(r"\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b", say_date, t)
    t = re.sub(r"\b(in|since|by|until) ((?:19|20)\d{2})\b(?![.,]?\d)", say_year, t, flags=re.IGNORECASE)
    t = re.sub(r"(?<![\w])[+\-−]?(?:\d{1,3}(?:[,\u00a0]\d{3})+|\d+)(?:\.\d+)?(?![\w])", say_number, t)
    return t
