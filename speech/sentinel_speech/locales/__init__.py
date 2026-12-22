"""Language rules of the speech service, one module per language."""

from . import en, pl

DEFAULT = "pl"
LANGUAGES = {"pl": pl, "en": en}


def get(code):
    """The rules of a language; Polish for an unknown code."""
    return LANGUAGES.get(code, LANGUAGES[DEFAULT])
