"""Expected value, edge and closing line value.

Every function works per 1 unit staked, with decimal odds (stake included). Probabilities may
include a push chance for whole-number lines: a push returns the stake, so it neither wins nor loses.
"""

from __future__ import annotations

import math
from typing import Literal

from pp.core.odds import _check_decimal, _check_prob


def _check_outcomes(p_win: float, p_push: float) -> None:
    if not math.isfinite(p_win) or not 0.0 <= p_win <= 1.0:
        raise ValueError(f"p_win must be in [0, 1], got {p_win!r}")
    if not math.isfinite(p_push) or not 0.0 <= p_push <= 1.0:
        raise ValueError(f"p_push must be in [0, 1], got {p_push!r}")
    if p_win + p_push > 1.0 + 1e-12:
        raise ValueError("p_win + p_push cannot exceed 1")


def expected_value(p_win: float, dec: float, p_push: float = 0.0) -> float:
    """Expected profit per 1 unit staked: ``p_win*(dec-1) - p_loss``.

    ``expected_value(0.55, 1.909)`` is about ``+0.05`` (a 5% edge on the stake).
    """
    _check_decimal(dec)
    _check_outcomes(p_win, p_push)
    p_loss = max(0.0, 1.0 - p_win - p_push)
    return p_win * (dec - 1.0) - p_loss


def edge(p_model: float, p_market_novig: float) -> float:
    """Probability edge: how much more likely the model thinks the bet is than the no-vig market."""
    _check_prob(p_model)
    _check_prob(p_market_novig)
    return p_model - p_market_novig


def break_even_prob(dec: float) -> float:
    """Win probability needed to break even at ``dec`` (no pushes): ``1/dec``."""
    _check_decimal(dec)
    return 1.0 / dec


def clv_price(dec_taken: float, p_close_novig: float) -> float:
    """Closing line value from price: the EV of your bet if the no-vig closing price is the truth.

    ``dec_taken * p_close_novig - 1``. Positive means you beat the close. Took ``+110`` (2.10) and the
    no-vig close on your side is 50%: CLV = +5%.
    """
    _check_decimal(dec_taken)
    _check_prob(p_close_novig)
    return dec_taken * p_close_novig - 1.0


LineSide = Literal["over", "under", "handicap"]


def clv_line(taken: float, close: float, side: LineSide) -> float:
    """Closing line value in points. Positive means the line moved in your favour.

    * ``over``: you want a lower number, so CLV = close - taken (took o220.5, closed 223.5 -> +3).
    * ``under``: you want a higher number, so CLV = taken - close.
    * ``handicap`` (a team spread, line from your team's view): you want a bigger number, so
      CLV = taken - close (took -3.5, closed -5.5 -> +2; took +3.5, closed +1.5 -> +2).
    """
    if not (math.isfinite(taken) and math.isfinite(close)):
        raise ValueError("Lines must be finite")
    if side == "over":
        return close - taken
    if side in ("under", "handicap"):
        return taken - close
    raise ValueError(f"Unknown side {side!r}")
