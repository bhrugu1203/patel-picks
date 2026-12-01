"""EV, CLV and Kelly sizing."""

import math

import pytest
from hypothesis import given
from hypothesis import strategies as st
from scipy.optimize import minimize_scalar

from pp.core import ev, kelly
from pp.core.odds import american_to_decimal

approx = pytest.approx
D110 = american_to_decimal(-110)


def test_expected_value_known_values() -> None:
    assert ev.expected_value(0.55, D110) == approx(0.05, abs=1e-12)
    assert ev.expected_value(110 / 210, D110) == approx(0.0, abs=1e-12)  # break-even at -110
    assert ev.expected_value(0.5, 2.0, p_push=0.1) == approx(0.1, abs=1e-12)
    assert ev.expected_value(0.0, 3.0, p_push=1.0) == 0.0


def test_edge_and_break_even() -> None:
    assert ev.edge(0.58, 0.52) == approx(0.06, abs=1e-12)
    assert ev.break_even_prob(D110) == approx(110 / 210, rel=1e-12)


def test_clv() -> None:
    assert ev.clv_price(2.10, 0.5) == approx(0.05, abs=1e-12)
    assert ev.clv_price(1.90, 0.5) == approx(-0.05, abs=1e-12)
    assert ev.clv_line(220.5, 223.5, "over") == 3.0
    assert ev.clv_line(220.5, 223.5, "under") == -3.0
    assert ev.clv_line(-3.5, -5.5, "handicap") == 2.0
    assert ev.clv_line(3.5, 1.5, "handicap") == 2.0


def test_ev_invalid() -> None:
    for bad in [
        (-0.1, 2.0, 0.0),
        (1.1, 2.0, 0.0),
        (0.5, 2.0, -0.1),
        (0.5, 2.0, 1.1),
        (0.6, 2.0, 0.5),
        (math.nan, 2.0, 0.0),
        (0.5, 2.0, math.nan),
        (0.5, 1.0, 0.0),
    ]:
        with pytest.raises(ValueError):
            ev.expected_value(*bad)
    with pytest.raises(ValueError):
        ev.clv_line(math.nan, 1.0, "over")
    with pytest.raises(ValueError):
        ev.clv_line(1.0, 2.0, "sideways")  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        ev.edge(0.0, 0.5)


def test_kelly_known_values() -> None:
    assert kelly.kelly_fraction(0.55, D110) == approx(0.05 / (D110 - 1), rel=1e-12)  # 0.055
    assert kelly.kelly_fraction(0.6, 2.0) == approx(0.2, rel=1e-12)
    assert kelly.kelly_fraction(0.45, 2.0) == 0.0  # no edge -> no bet
    assert kelly.kelly_fraction(0.5, 2.0, p_push=0.1) == approx(0.1 / 0.9, rel=1e-12)
    assert kelly.kelly_fraction(0.0, 2.0, p_push=1.0) == 0.0


def test_kelly_stake_fraction_and_cap() -> None:
    assert kelly.kelly_stake(0.55, D110, 1000) == approx(1000 * 0.25 * 0.055, rel=1e-9)  # 13.75
    assert kelly.kelly_stake(0.7, 2.0, 1000) == approx(20.0)  # quarter Kelly 10% capped at 2%
    assert kelly.kelly_stake(0.7, 2.0, 1000, fraction=1.0, max_fraction=1.0) == approx(400.0)
    assert kelly.kelly_stake(0.4, 2.0, 1000) == 0.0
    assert kelly.kelly_units(0.55, D110) == approx(1.375, rel=1e-9)


def test_flat_stake() -> None:
    assert kelly.flat_stake(1.5, 2000) == approx(30.0)
    assert kelly.flat_stake(1, 500, unit_pct=0.02) == approx(10.0)


def test_kelly_invalid() -> None:
    with pytest.raises(ValueError):
        kelly.kelly_stake(0.55, D110, -1)
    with pytest.raises(ValueError):
        kelly.kelly_stake(0.55, D110, 100, fraction=0)
    with pytest.raises(ValueError):
        kelly.kelly_stake(0.55, D110, 100, max_fraction=1.5)
    with pytest.raises(ValueError):
        kelly.kelly_units(0.55, D110, unit_pct=0)
    for args in [(-1, 100, 0.01), (1, -100, 0.01), (1, 100, 0.0)]:
        with pytest.raises(ValueError):
            kelly.flat_stake(*args)


@given(st.floats(0.01, 0.99), st.floats(1.05, 15.0), st.floats(0.0, 0.2))
def test_kelly_maximises_log_growth(p: float, dec: float, push: float) -> None:
    push = min(push, 1 - p)
    q = 1 - p - push
    f = kelly.kelly_fraction(p, dec, push)
    if q < 1e-9:  # the bet cannot lose: full Kelly is the whole bankroll
        assert f == approx(1.0)
        return
    assert 0 <= f < 1

    def neg_growth(x: float) -> float:
        return -(p * math.log1p(x * (dec - 1)) + q * math.log1p(-x))

    best = minimize_scalar(neg_growth, bounds=(0, 0.999), method="bounded", options={"xatol": 1e-10}).x
    assert f == approx(best, abs=1e-5)


@given(st.floats(0.01, 0.99), st.floats(1.05, 15.0))
def test_positive_ev_iff_positive_kelly(p: float, dec: float) -> None:
    e = ev.expected_value(p, dec)
    f = kelly.kelly_fraction(p, dec)
    if e > 1e-12:
        assert f > 0
    if e < -1e-12:
        assert f == 0
