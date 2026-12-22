"""Text fixes both ways: recognised text cleaned up for the brain, replies rewritten for the voice."""

import re

from . import locales


def owner_rules(extra, key, code):
    """config.speech: the plain rules are for the language of the config, extra["en"] and the like for one language."""
    plain = extra.get(key) if extra.get("language", locales.DEFAULT) == code else None
    return [tuple(x) for x in [*(plain or []), *((extra.get(code) or {}).get(key) or [])]]


def owner_prompt(extra, code):
    """config.speech.whisperPrompt for a language."""
    plain = extra.get("whisperPrompt") if extra.get("language", locales.DEFAULT) == code else None
    return (extra.get(code) or {}).get("whisperPrompt") or plain or None


def build_fixes(extra, code=locales.DEFAULT):
    return locales.get(code).CORE_FIXES + owner_rules(extra, "fixes", code)


def build_say(extra, code=locales.DEFAULT):
    return owner_rules(extra, "say", code) + locales.get(code).CORE_SAY


def fix_text(text, fixes):
    """Recognition fixes: the assistant's name and the owner's words that the model tends to mishear."""
    out = text.strip()
    for pattern, repl in fixes:
        out = re.sub(pattern, repl, out, flags=re.IGNORECASE)
    return out


def speakable(text, say, code=locales.DEFAULT):
    """A reply as the voice should read it: no markdown, links or code, units, dates, times and numbers in words."""
    language = locales.get(code)
    t = text
    t = re.sub(r"```.*?```", " ", t, flags=re.S)
    t = re.sub(r"`([^`]*)`", r"\1", t)
    t = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", t)
    t = re.sub(r"https?://\S+", language.LINK, t)
    t = re.sub(r"[*_#>|]+", " ", t)
    t = re.sub(r"^\s*[-•]\s*", "", t, flags=re.M)
    for symbol, spoken in language.SYMBOLS.items():
        t = t.replace(symbol, spoken)
    for pattern, repl in language.UNITS:
        t = re.sub(pattern, repl, t)
    for pattern, repl in say:
        t = re.sub(rf"\b(?:{pattern})\b", repl, t, flags=re.IGNORECASE)
    t = language.numbers_in_words(t)
    t = re.sub(r"\s+", " ", t).strip()
    return t
