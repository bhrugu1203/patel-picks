"""Remove the bookmaker's margin (vig) from a market to get fair, no-vig probabilities.

Input is the list of *implied* probabilities of every outcome in one market (e.g. both sides of a
total), as produced by :func:`pp.core.odds.american_to_prob`. Every method returns probabilities that
sum to exactly 1 (within floating-point error) in the same order.

Methods
-------
multiplicative
    ``p_i = q_i / sum(q)``. Simple and the default; spreads the margin in proportion to each price.
additive
    ``p_i = q_i - (sum(q) - 1) / n``. Takes the same margin off every outcome. Can fail for longshots.
power
    ``p_i = q_i ** k`` with ``k`` solved so the sum is 1. Puts more margin on longshots, which matches
    the favourite-longshot bias seen in real markets.
shin
    Shin (1993): models the margin as protection against insider bettors with share ``z`` and solves
    for ``z``. Also loads margin onto longshots.

When a market has no margin or is an arbitrage (``sum(q) <= 1``) the power and Shin models have no
meaningful margin to remove, so they fall back to multiplicative normalisation.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Literal

from scipy.optimize import brentq

Method = Literal["multiplicative", "additive", "power", "shin"]
METHODS: tuple[Method, ...] = ("multiplicative", "additive", "power", "shin")


def _validate(implied: Sequence[float]) -> list[float]:
    q = [float(x) for x in implied]
    if len(q) < 2:
        raise ValueError("A market needs at least two outcomes")
    for x in q:
        if not math.isfinite(x) or not 0.0 < x < 1.0:
            raise ValueError(f"Implied probabilities must be strictly between 0 and 1, got {x!r}")
    return q


def multiplicative(implied: Sequence[float]) -> list[float]:
    """Normalise implied probabilities so they sum to 1."""
    q = _validate(implied)
    s = sum(q)
    return [x / s for x in q]


def additive(implied: Sequence[float]) -> list[float]:
    """Subtract an equal share of the margin from every outcome.

    Raises :class:`ValueError` if that would leave an outcome with probability <= 0.
    """
    q = _validate(implied)
    cut = (sum(q) - 1.0) / len(q)
    out = [x - cut for x in q]
    if min(out) <= 0.0:
        raise ValueError("Additive devig gives a non-positive probability; use another method")
    return out


def power(implied: Sequence[float]) -> list[float]:
    """Find ``k`` with ``sum(q_i ** k) == 1`` and return ``q_i ** k``."""
    q = _validate(implied)
    if sum(q) <= 1.0:
        return multiplicative(q)

    def f(k: float) -> float:
        return sum(math.pow(x, k) for x in q) - 1.0

    # f(1) = sum(q) - 1 > 0 and f decreases in k, so the root is above 1.
    hi = 2.0
    while f(hi) > 0.0:
        hi *= 2.0
    k = float(brentq(f, 1.0, hi, xtol=1e-14, rtol=1e-14, maxiter=200))
    out = [math.pow(x, k) for x in q]
    s = sum(out)
    return [x / s for x in out]  # remove the last ~1e-15 of solver error


def _shin_probs(q: Sequence[float], s: float, z: float) -> list[float]:
    return [(math.sqrt(z * z + 4.0 * (1.0 - z) * x * x / s) - z) / (2.0 * (1.0 - z)) for x in q]


def shin_z(implied: Sequence[float]) -> float:
    """The Shin insider-trading share ``z`` implied by a market (0 when there is no margin)."""
    q = _validate(implied)
    s = sum(q)
    if s <= 1.0:
        return 0.0

    def f(z: float) -> float:
        return sum(_shin_probs(q, s, z)) - 1.0

    # At z=0 the sum is sqrt(s) > 1; as z -> 1 it falls below 1, so a root exists in (0, 1).
    return float(brentq(f, 0.0, 1.0 - 1e-12, xtol=1e-15, rtol=1e-14, maxiter=200))


def shin(implied: Sequence[float]) -> list[float]:
    """Shin (1993) fair probabilities."""
    q = _validate(implied)
    s = sum(q)
    if s <= 1.0:
        return multiplicative(q)
    out = _shin_probs(q, s, shin_z(q))
    t = sum(out)
    return [x / t for x in out]


def devig(implied: Sequence[float], method: Method = "multiplicative") -> list[float]:
    """Fair probabilities for a market using ``method`` (see module docstring)."""
    if method == "multiplicative":
        return multiplicative(implied)
    if method == "additive":
        return additive(implied)
    if method == "power":
        return power(implied)
    if method == "shin":
        return shin(implied)
    raise ValueError(f"Unknown devig method {method!r}; choose one of {METHODS}")
