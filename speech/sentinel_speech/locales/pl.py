"""Polish: how the recogniser mishears, and how a reply should be read aloud."""

import re

from num2words import num2words

CODE = "pl"
FALLBACK_VOICE = "pl_PL-gosia-medium"

# Short phrases rendered ahead for a cloned voice, so acknowledgements play at once.
PRERENDER = ["Sprawdzam.", "Już patrzę.", "Moment.", "Robi się.", "Zaglądam.", "Resztę masz na ekranie.", "Jestem.", "Gotowe."]

# The assistant's name in the core; specific words come from config.speech.fixes.
CORE_FIXES = [
    (r"\b(?:s|c)[ae]nt[iy]n(?:el|ał|al|a|e)?\b", "Sentinel"),
    (r"^(\W*(?:hej|hey|ok)?\W*)(?:s|c)[ae]nt[iy]\b", r"\1Senti"),
]

# How English words in replies should sound; config.speech.say comes first.
CORE_SAY = [
    (r"chill(u?)", r"czil\1"),
    (r"stripe(['’]?a)?", "Strajp"),
    (r"google", "Gugl"),
    (r"claude", "Klod"),
    (r"sonnet", "Sonet"),
    (r"firefox(ie|a)?", r"Fajerfoks\1"),
    (r"chrome", "Chrom"),
    (r"feedback", "fidbek"),
    (r"deploy", "diploj"),
    (r"lead(y|ów)?", r"lid\1"),
    (r"landing(u|ów)?", r"lending\1"),
    (r"push", "pusz"),
    (r"commit", "komit"),
]

UNITS = [
    (r"(\d)\s*tys\.", r"\1 tysięcy"),
    (r"(\d)\s*mln\b", r"\1 milionów"),
    (r"(\d)\s*mld\b", r"\1 miliardów"),
    (r"(\d)\s*k\b", r"\1 tysięcy"),
    (r"(\d|tysięcy|milionów|miliardów)\s*zł\b", r"\1 złotych"),
    (r"(\d|tysięcy|milionów|miliardów)\s*(?:\$|USD\b)", r"\1 dolarów"),
    (r"(\d|tysięcy|milionów|miliardów)\s*(?:€|EUR\b)", r"\1 euro"),
    (r"(\d|tysięcy|milionów|miliardów)\s*PLN\b", r"\1 złotych"),
    (r"\$\s*(\d[\d .,]*)", r"\1 dolarów"),
    (r"€\s*(\d[\d .,]*)", r"\1 euro"),
    (r"(\d)\s*%", r"\1 procent"),
    (r"(\d)\s*h\b", r"\1 godzin"),
    (r"(\d)\s*min\b", r"\1 minut"),
    (r"\br\.", "roku"),
]

MONTHS = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"]

# Characters a voice cannot read.
SYMBOLS = {"→": ", ", "—": ", ", "–": " do ", "×": " razy ", "≈": "około ", "~": "około "}

LINK = "link"
PLUS = "plus "
MINUS = "minus "
DECIMAL_POINT = " przecinek "
ZERO = "zero"

# Endings that turn an ordinal ("dwunasty") into an hour ("dwunasta") and a day of the month ("dwunastego").
ORDINAL_ENDING = r"y$"
HOUR_ENDING = "a"
DAY_ENDING = "ego"


def in_words(number, **options):
    return num2words(number, lang=CODE, **options)


def say_time(match):
    """12:30 in words, the hour as an ordinal."""
    h, m = int(match.group(1)), int(match.group(2))
    if h > 23 or m > 59:
        return match.group(0)
    out = re.sub(ORDINAL_ENDING, HOUR_ENDING, in_words(h, to="ordinal"))
    return out + ("" if m == 0 else " " + in_words(m))


def say_date(match):
    """24.12 or 24.12.2026 in words: the day as an ordinal, the month by name and the year if given."""
    day, month = int(match.group(1)), int(match.group(2))
    if not (1 <= day <= 31 and 1 <= month <= 12):
        return match.group(0)
    out = in_words(day, to="ordinal")
    out = re.sub(ORDINAL_ENDING, DAY_ENDING, out)
    out += " " + MONTHS[month - 1]
    if match.group(3):
        out += " " + in_words(int(match.group(3)))
    return out


def say_number(match):
    """Numbers in words, with sign, thousands separators and decimals."""
    raw = match.group(0)
    sign = ""
    if raw[0] in "+-−":
        sign = PLUS if raw[0] == "+" else MINUS
        raw = raw[1:]
    raw = raw.replace("\u00a0", "").replace(" ", "")
    try:
        if "," in raw or "." in raw:
            whole, frac = re.split(r"[.,]", raw, maxsplit=1)
            text = in_words(int(whole))
            if int(frac) != 0:
                if len(frac) > 2:
                    text += DECIMAL_POINT + " ".join(in_words(int(d)) for d in frac.rstrip("0"))
                else:
                    zeros = len(frac) - len(frac.lstrip("0"))
                    text += DECIMAL_POINT + " ".join([ZERO] * zeros + [in_words(int(frac))])
            return sign + text
        return sign + in_words(int(raw))
    except Exception:
        return match.group(0)


def numbers_in_words(text):
    """Times, dates and numbers."""
    t = text
    t = re.sub(r"\b(\d{1,2}):(\d{2})\b", say_time, t)
    t = re.sub(r"\b(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?(?![\d,])", say_date, t)
    t = re.sub(r"(?<![\w])[+\-−]?(?:\d{1,3}(?:[ \u00a0]\d{3})+|\d+)(?:[.,]\d+)?(?![\w])", say_number, t)
    return t
