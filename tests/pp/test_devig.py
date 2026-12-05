"""Vig removal: known values, published identities and properties every method must satisfy."""

import pytest
from hypothesis import assume, given
from hypothesis import strategies as st
from scipy.optimize import brentq

from pp.core import devig
from pp.core.odds import american_to_prob

approx = pytest.approx
FAV, DOG = american_to_prob(-150), american_to_prob(+130)  # 0.6, 0.43478...


@pytest.mark.parametrize("method", devig.METHODS)
def test_symmetric_market_is_fifty_fifty(method: devig.Method) -> None:
    q = american_to_prob(-110)
    assert devig.devig([q, q], method) == approx([0.5, 0.5], abs=1e-12)


def test_multiplicative_known_value() -> None:
    s = FAV + DOG
    assert devig.multiplicative([FAV, DOG]) == approx([FAV / s, DOG / s], rel=1e-12)
    assert devig.multiplicative([FAV, DOG])[0] == approx(0.579832, abs=1e-6)


def test_additive_known_value() -> None:
    cut = (FAV + DOG - 1) / 2
    assert devig.additive([FAV, DOG]) == approx([FAV - cut, DOG - cut], rel=1e-12)
    assert devig.additive([FAV, DOG])[0] == approx(0.5826087, abs=1e-6)


def test_additive_rejects_negative_longshot() -> None:
    with pytest.raises(ValueError):
        devig.additive([0.97, 0.02, 0.2])


def test_power_matches_independent_solve() -> None:
    q = [0.55, 0.30, 0.25]
    k = brentq(lambda k: sum(x**k for x in q) - 1, 1, 10, xtol=1e-15)
    assert devig.power(q) == approx([x**k for x in q], rel=1e-10)


def test_power_with_huge_margin_expands_bracket() -> None:
    out = devig.power([0.9, 0.9])  # sum 1.8 -> k > 2, exercises the bracket-doubling loop
    assert out == approx([0.5, 0.5], abs=1e-12)


def test_shin_equals_additive_for_two_outcomes() -> None:
    # Known identity (e.g. Clarke, Kovalchik & Ingram 2017): with two outcomes Shin == additive.
    for a, b in [(-150, +130), (-300, +240), (-110, -110), (-800, +550)]:
        q = [american_to_prob(a), american_to_prob(b)]
        assert devig.shin(q) == approx(devig.additive(q), abs=1e-10)


def test_shin_z_positive_with_margin_and_zero_without() -> None:
    assert 0 < devig.shin_z([FAV, DOG]) < 0.1
    assert devig.shin_z([0.45, 0.5]) == 0.0


@pytest.mark.parametrize("method", ["power", "shin"])
def test_no_margin_or_arb_falls_back_to_multiplicative(method: devig.Method) -> None:
    q = [0.45, 0.5]  # sums to 0.95: an arbitrage
    assert devig.devig(q, method) == approx(devig.multiplicative(q), rel=1e-12)


def test_three_way_soccer_market() -> None:
    q = [american_to_prob(x) for x in (+120, +240, +230)]
    for m in devig.METHODS:
        out = devig.devig(q, m)
        assert sum(out) == approx(1, abs=1e-12)
        assert out[0] > out[2] > out[1]


def test_invalid_input() -> None:
    with pytest.raises(ValueError):
        devig.devig([0.5])
    with pytest.raises(ValueError):
        devig.devig([0.5, 1.0])
    with pytest.raises(ValueError):
        devig.devig([0.5, float("nan")])
    with pytest.raises(ValueError):
        devig.devig([0.5, 0.5], "magic")  # type: ignore[arg-type]


market_st = st.lists(st.floats(0.02, 0.97), min_size=2, max_size=6)


@given(market_st)
def test_every_method_sums_to_one_and_keeps_order(q: list[float]) -> None:
    for m in devig.METHODS:
        try:
            out = devig.devig(q, m)
        except ValueError:
            assert m == "additive"  # the only method allowed to refuse a valid market
            continue
        assert sum(out) == approx(1, abs=1e-9)
        assert all(0 < p < 1 for p in out)
        order = sorted(range(len(q)), key=lambda i: q[i])
        assert all(out[order[i]] <= out[order[i + 1]] + 1e-12 for i in range(len(q) - 1))


@given(market_st)
def test_power_and_shin_shade_the_longshot(q: list[float]) -> None:
    assume(sum(q) > 1.01)
    assume(max(q) - min(q) > 0.05)
    lo = q.index(min(q))
    mult = devig.multiplicative(q)[lo]
    assert devig.power(q)[lo] <= mult + 1e-12
    assert devig.shin(q)[lo] <= mult + 1e-12
