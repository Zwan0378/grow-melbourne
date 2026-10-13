"""Pick the candidates worth sending to the model.

The hard filter can leave most of the table (86 plants for a garden bed with no flags), and sending all of
them can exceed a provider's per-request token limit (Groq answers HTTP 413). This keeps the plants whose
text best matches the resident's description. It only decides what the model sees: the safety filter has
already run, and the model still cannot pick anything that was not sent.

The ranking is deterministic (no randomness, no model call), so the same request always gets the same list.
"""

from __future__ import annotations

import hashlib
import re

from .catalog import Plant

# Words that carry no preference ("I want a plant for my yard").
STOPWORDS = frozenset(
    """a an and are as at be but by can for from have i if in is it its like me my of on or our so some
    that the their there this to want we with would you your plant plants garden yard attract attracts soil light
    something spot need looking good nice help get make place area""".split()
)

# A resident's everyday word -> words the table uses for the same idea. Both sides are matched after
# light stemming, so "birds" and "bird" count as the same word.
SYNONYMS = {
    "bird": {"bird", "seed-eating", "insect-eating", "nectar", "honeyeater"},
    "butterfly": {"butterfly", "butterflies", "moth", "moths"},
    "bee": {"bee", "pollinator", "pollinators", "insect"},
    "insect": {"insect", "beetle", "moth", "butterfly", "bee"},
    "frog": {"frog", "frogs", "damp", "wet", "moist"},
    "lizard": {"lizard", "reptile", "skink"},
    "shade": {"shade", "shaded", "shady"},
    "shady": {"shade", "shaded", "shady"},
    "sunny": {"sun", "sunny"},
    "sun": {"sun", "sunny"},
    "wet": {"wet", "damp", "moist", "boggy", "waterlogged"},
    "damp": {"wet", "damp", "moist", "boggy"},
    "dry": {"dry", "drought", "well-drained", "draining"},
    "clay": {"clay", "heavy"},
    "sandy": {"sandy", "sand", "coastal"},
    "tall": {"tall", "tree", "canopy"},
    "tree": {"tree", "canopy", "tall"},
    "small": {"small", "compact", "low", "groundcover"},
    "low": {"low", "groundcover", "compact"},
    "ground": {"groundcover", "ground"},
    "groundcover": {"groundcover", "ground", "low"},
    "screen": {"screen", "hedge", "shrub"},
    "privacy": {"screen", "hedge", "shrub"},
    "hedge": {"hedge", "screen", "shrub"},
    "flower": {"flower", "flowers", "flowering", "blossom"},
    "grass": {"grass", "tussock", "sedge", "rush"},
    "shrub": {"shrub", "bush", "hedge"},
    "pot": {"pot", "pots", "container"},
    "container": {"pot", "pots", "container"},
}


def _stem(word: str) -> str:
    """Very light stemming: birds -> bird, butterflies -> butterfly."""
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


# Notes sentences repeated across the table; they say nothing about what a resident wants, but words like
# "low" and "screening" in them would make dozens of plants match for no reason.
BOILERPLATE = re.compile(
    r"low-height powerline screening only|confirm site clearance|supplementary field sources are listed in \S+"
    r"|match the documented light, soil and mature size to the planting position",
    re.IGNORECASE,
)


def _words(text: str) -> list[str]:
    """Lower-case words with hyphens and apostrophes treated as breaks (tea-tree -> tea, tree)."""
    return [_stem(w) for w in re.findall(r"[a-z]+", text.lower())]


def _wanted_terms(description: str) -> set[str]:
    """The words to look for: the description's own words plus their synonyms."""
    terms: set[str] = set()
    for word in _words(description):
        if word in STOPWORDS or len(word) < 3:
            continue
        terms.add(word)
        for synonym in SYNONYMS.get(word, ()):
            terms.update(_words(synonym))
    return terms


def _searchable_words(plant: Plant) -> set[str]:
    notes = BOILERPLATE.sub(" ", plant.notes)
    text = " ".join([plant.commonName, plant.lightAndSoil, plant.wildlife, plant.matureSize, notes])
    return set(_words(text))


def _tie_break(plant: Plant) -> str:
    """A fixed order for plants with the same score that is not alphabetical, so no genus is always favoured."""
    return hashlib.sha256(plant.id.encode()).hexdigest()


def score(plant: Plant, terms: set[str]) -> int:
    """How many of the wanted terms appear in the plant's text. Each term counts once."""
    return len(terms & _searchable_words(plant))


def shortlist(candidates: list[Plant], description: str, limit: int) -> list[Plant]:
    """At most `limit` candidates, best match first. A limit of 0 or less, or a list already within the
    limit, returns the candidates unchanged. Plants that match nothing are still included to fill the
    list (in a fixed order), so a description in another language or with no useful words still works."""
    if limit <= 0 or len(candidates) <= limit:
        return list(candidates)
    terms = _wanted_terms(description)
    ranked = sorted(candidates, key=lambda p: (-score(p, terms), _tie_break(p)))
    return ranked[:limit]
