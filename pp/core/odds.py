"""Odds format conversions.

Conventions used everywhere in Patel Picks:

* **American** odds are ints or floats with ``|odds| >= 100`` (e.g. ``-110``, ``+150``).
  Even money is ``+100``.
* **Decimal** odds include the stake (``2.0`` = even money) and must be ``> 1``.
* **Probability** is a float strictly between 0 and 1.

All functions raise :class:`ValueError` on invalid input instead of returning nonsense.
"""

from __future__ import annotations

import math
from collections.abc import Iterable


def _check_american(odds: float) -> None:
    if not math.isfinite(odds) or abs(odds) < 100:
        raise ValueError(f"American odds must be finite with |odds| >= 100, got {odds!r}")


def _check_decimal(dec: float) -> None:
    if not math.isfinite(dec) or dec <= 1.0:
        raise ValueError(f"Decimal odds must be finite and > 1, got {dec!r}")


def _check_prob(p: float) -> None:
    if not math.isfinite(p) or not 0.0 < p < 1.0:
        raise ValueError(f"Probability must be strictly between 0 and 1, got {p!r}")


def american_to_decimal(odds: float) -> float:
    """Convert American odds to decimal odds. ``-110 -> 1.9090...``, ``+150 -> 2.5``."""
    _check_american(odds)
    if odds > 0:
        return 1.0 + odds / 100.0
    return 1.0 + 100.0 / -odds


def decimal_to_american(dec: float) -> float:
    """Convert decimal odds to American odds. ``2.5 -> +150``, ``1.5 -> -200``, ``2.0 -> +100``."""
    _check_decimal(dec)
    if dec >= 2.0:
        return (dec - 1.0) * 100.0
    return -100.0 / (dec - 1.0)


def decimal_to_prob(dec: float) -> float:
    """Implied probability of decimal odds, vig included: ``1 / dec``."""
    _check_decimal(dec)
    return 1.0 / dec


def american_to_prob(odds: float) -> float:
    """Implied probability of American odds, vig included. ``-110 -> 0.5238...``."""
    return decimal_to_prob(american_to_decimal(odds))


def prob_to_decimal(p: float) -> float:
    """Fair decimal odds for probability ``p``: ``1 / p``."""
    _check_prob(p)
    return 1.0 / p


def prob_to_american(p: float) -> float:
    """Fair American odds for probability ``p``. ``0.5 -> +100``, ``0.6 -> -150``."""
    return decimal_to_american(prob_to_decimal(p))


def format_american(odds: float) -> str:
    """Display American odds the way books do: ``+150``, ``-110`` (rounded to a whole number)."""
    _check_american(odds)
    r = round(odds)
    return f"+{r}" if r > 0 else str(r)


def parlay_decimal(legs: Iterable[float]) -> float:
    """Decimal price of a parlay: the product of the legs' decimal odds (assumes the book pays it fully)."""
    out = 1.0
    n = 0
    for dec in legs:
        _check_decimal(dec)
        out *= dec
        n += 1
    if n == 0:
        raise ValueError("A parlay needs at least one leg")
    return out


def overround(implied: Iterable[float]) -> float:
    """Book margin: the sum of implied probabilities minus 1 (``-110/-110`` -> ``0.0476...``)."""
    probs = list(implied)
    if len(probs) < 2:
        raise ValueError("A market needs at least two outcomes")
    for p in probs:
        _check_prob(p)
    return sum(probs) - 1.0
