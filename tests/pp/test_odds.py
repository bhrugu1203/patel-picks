"""Odds conversions: hand-computed values, round trips and invalid input."""

import math

import pytest
from hypothesis import given
from hypothesis import strategies as st

from pp.core import odds

approx = pytest.approx


@pytest.mark.parametrize(
    ("american", "decimal"),
    [(-110, 1 + 100 / 110), (+150, 2.5), (+100, 2.0), (-100, 2.0), (-200, 1.5), (+300, 4.0), (-250, 1.4)],
)
def test_american_to_decimal(american: float, decimal: float) -> None:
    assert odds.american_to_decimal(american) == approx(decimal, rel=1e-12)


@pytest.mark.parametrize(
    ("decimal", "american"), [(2.5, 150), (1.5, -200), (2.0, 100), (4.0, 300), (1.25, -400)]
)
def test_decimal_to_american(decimal: float, american: float) -> None:
    assert odds.decimal_to_american(decimal) == approx(american, rel=1e-12)


def test_implied_probability() -> None:
    assert odds.american_to_prob(-110) == approx(110 / 210, rel=1e-12)
    assert odds.american_to_prob(+150) == approx(0.4, rel=1e-12)
    assert odds.decimal_to_prob(4.0) == 0.25


@pytest.mark.parametrize(("p", "american"), [(0.5, 100), (0.6, -150), (0.25, 300), (0.8, -400)])
def test_prob_to_american(p: float, american: float) -> None:
    assert odds.prob_to_american(p) == approx(american, rel=1e-12)
    assert odds.prob_to_decimal(p) == approx(1 / p, rel=1e-12)


def test_format_american() -> None:
    assert odds.format_american(-110) == "-110"
    assert odds.format_american(150.4) == "+150"
    assert odds.format_american(100) == "+100"
    assert odds.format_american(-100.2) == "-100"


def test_parlay_and_overround() -> None:
    d = odds.american_to_decimal(-110)
    assert odds.parlay_decimal([d, d]) == approx(d * d, rel=1e-12)
    assert odds.parlay_decimal([2.0]) == 2.0
    assert odds.overround([odds.american_to_prob(-110)] * 2) == approx(2 * 110 / 210 - 1, rel=1e-12)


@pytest.mark.parametrize("bad", [-99, 99, 0, 50, -50, math.nan, math.inf, -math.inf])
def test_bad_american(bad: float) -> None:
    with pytest.raises(ValueError):
        odds.american_to_decimal(bad)
    with pytest.raises(ValueError):
        odds.format_american(bad)


@pytest.mark.parametrize("bad", [1.0, 0.5, 0.0, -2.0, math.nan, math.inf])
def test_bad_decimal(bad: float) -> None:
    with pytest.raises(ValueError):
        odds.decimal_to_american(bad)
    with pytest.raises(ValueError):
        odds.decimal_to_prob(bad)


@pytest.mark.parametrize("bad", [0.0, 1.0, -0.1, 1.1, math.nan])
def test_bad_prob(bad: float) -> None:
    with pytest.raises(ValueError):
        odds.prob_to_decimal(bad)


def test_bad_markets() -> None:
    with pytest.raises(ValueError):
        odds.parlay_decimal([])
    with pytest.raises(ValueError):
        odds.parlay_decimal([2.0, 1.0])
    with pytest.raises(ValueError):
        odds.overround([0.5])
    with pytest.raises(ValueError):
        odds.overround([0.5, 1.2])


american_st = st.one_of(st.floats(100, 100_000), st.floats(-100_000, -100))


@given(american_st)
def test_round_trip_american(a: float) -> None:
    back = odds.decimal_to_american(odds.american_to_decimal(a))
    # Same price after the round trip. (-100 and +100 are the same price; +100 is the canonical form.)
    assert odds.american_to_decimal(back) == approx(odds.american_to_decimal(a), rel=1e-12)
    if abs(a) > 100.001:
        assert back == approx(a, rel=1e-9)


@given(st.floats(0.001, 0.999))
def test_round_trip_prob(p: float) -> None:
    assert odds.american_to_prob(odds.prob_to_american(p)) == approx(p, rel=1e-9)


@given(american_st)
def test_implied_prob_in_range(a: float) -> None:
    assert 0 < odds.american_to_prob(a) < 1
