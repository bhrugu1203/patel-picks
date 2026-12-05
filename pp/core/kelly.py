"""Bet sizing: fractional Kelly with a hard cap, and flat units.

Full Kelly maximises long-run bankroll growth if the probabilities are exactly right. They never are,
so Patel Picks uses a fraction of Kelly (default 1/4) and caps any single bet (default 2% of bankroll).
"""

from __future__ import annotations

import math

from pp.core.ev import _check_outcomes
from pp.core.odds import _check_decimal

DEFAULT_FRACTION = 0.25
DEFAULT_MAX_FRACTION = 0.02


def kelly_fraction(p_win: float, dec: float, p_push: float = 0.0) -> float:
    """Full-Kelly fraction of bankroll for one bet, never negative.

    With ``b = dec - 1`` and loss probability ``q``, maximising
    ``p*ln(1 + f*b) + q*ln(1 - f)`` gives ``f* = (p*b - q) / (b*(p + q))``. With no pushes this is
    the textbook ``(p*dec - 1) / (dec - 1)``. Returns 0 when the bet has no edge.
    """
    _check_decimal(dec)
    _check_outcomes(p_win, p_push)
    p_loss = max(0.0, 1.0 - p_win - p_push)
    b = dec - 1.0
    if p_win + p_loss == 0.0:  # certain push: nothing to gain
        return 0.0
    f = (p_win * b - p_loss) / (b * (p_win + p_loss))
    return max(0.0, f)


def kelly_stake(
    p_win: float,
    dec: float,
    bankroll: float,
    fraction: float = DEFAULT_FRACTION,
    max_fraction: float = DEFAULT_MAX_FRACTION,
    p_push: float = 0.0,
) -> float:
    """Amount to stake: ``bankroll * min(fraction * kelly, max_fraction)``.

    ``fraction`` is the Kelly multiplier (0.25 = quarter Kelly); ``max_fraction`` caps any single bet
    as a share of bankroll.
    """
    if not math.isfinite(bankroll) or bankroll < 0.0:
        raise ValueError(f"bankroll must be >= 0, got {bankroll!r}")
    if not math.isfinite(fraction) or not 0.0 < fraction <= 1.0:
        raise ValueError(f"fraction must be in (0, 1], got {fraction!r}")
    if not math.isfinite(max_fraction) or not 0.0 < max_fraction <= 1.0:
        raise ValueError(f"max_fraction must be in (0, 1], got {max_fraction!r}")
    f = min(fraction * kelly_fraction(p_win, dec, p_push), max_fraction)
    return bankroll * f


def kelly_units(
    p_win: float,
    dec: float,
    unit_pct: float = 0.01,
    fraction: float = DEFAULT_FRACTION,
    max_fraction: float = DEFAULT_MAX_FRACTION,
    p_push: float = 0.0,
) -> float:
    """Kelly stake expressed in units, where one unit is ``unit_pct`` of bankroll (default 1%)."""
    if not math.isfinite(unit_pct) or not 0.0 < unit_pct <= 1.0:
        raise ValueError(f"unit_pct must be in (0, 1], got {unit_pct!r}")
    return kelly_stake(p_win, dec, 1.0, fraction, max_fraction, p_push) / unit_pct


def flat_stake(units: float, bankroll: float, unit_pct: float = 0.01) -> float:
    """Flat staking: ``units`` units where one unit is ``unit_pct`` of bankroll."""
    if not math.isfinite(units) or units < 0.0:
        raise ValueError(f"units must be >= 0, got {units!r}")
    if not math.isfinite(bankroll) or bankroll < 0.0:
        raise ValueError(f"bankroll must be >= 0, got {bankroll!r}")
    if not math.isfinite(unit_pct) or not 0.0 < unit_pct <= 1.0:
        raise ValueError(f"unit_pct must be in (0, 1], got {unit_pct!r}")
    return units * unit_pct * bankroll
