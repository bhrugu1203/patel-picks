"""Credit manager and Odds API client: never overspend the free tier."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from pp.data.budget import BudgetExceeded, CreditBudget
from pp.data.http import HttpClient
from pp.data.store import Store
from pp.sources.odds_api import PA_BOOKS, MissingKey, OddsApi
from tests.pp.test_http import Clock, FakeResponse, FakeSession


class Now:
    def __init__(self, t: datetime) -> None:
        self.t = t

    def __call__(self) -> datetime:
        return self.t


@pytest.fixture
def setup() -> tuple[CreditBudget, Now]:
    now = Now(datetime(2026, 12, 1, 15, tzinfo=UTC))  # December: 31 days left including today
    return CreditBudget(Store(":memory:"), monthly_limit=500, reserve_frac=0.10, clock=now), now


def test_fresh_month_allowance(setup: tuple[CreditBudget, Now]) -> None:
    b, _ = setup
    assert b.reserve == 50
    assert b.days_left() == 31
    assert b.remaining() == 500
    assert b.allowance_today() == pytest.approx(450 / 31)  # about 14.5 credits a day


def test_spending_today_counts_against_allowance(setup: tuple[CreditBudget, Now]) -> None:
    b, _ = setup
    assert b.can_spend(14)
    b.record("odds:nba", 3, {"x-requests-remaining": "497", "x-requests-used": "3", "x-requests-last": "3"})
    assert b.spent_today() == 3 and b.remaining() == 497
    assert b.can_spend(11) and not b.can_spend(12)
    assert b.can_spend(20, priority="high")  # high priority may use up to 2x today's allowance
    assert b.can_spend(0)


def test_unused_credit_rolls_forward(setup: tuple[CreditBudget, Now]) -> None:
    b, now = setup
    b.record("x", 0, {"x-requests-remaining": "500"})
    now.t += timedelta(days=10)  # Dec 11, nothing spent for 10 days: 21 days left
    assert b.allowance_today() == pytest.approx(450 / 21)


def test_reserve_is_never_spent(setup: tuple[CreditBudget, Now]) -> None:
    b, now = setup
    now.t = datetime(2026, 12, 31, 12, tzinfo=UTC)  # last day: allowance is everything above reserve
    b.record("x", 1, {"x-requests-remaining": "60"})
    assert b.can_spend(9) and not b.can_spend(11, priority="high")
    with pytest.raises(BudgetExceeded):
        b.require(11, "too much", priority="high")


def test_new_month_resets(setup: tuple[CreditBudget, Now]) -> None:
    b, now = setup
    b.record("x", 400, {"x-requests-remaining": "100"})
    now.t = datetime(2027, 1, 1, 9, tzinfo=UTC)
    assert b.remaining() == 500  # last month's balance no longer applies


def test_record_without_headers_uses_expected_cost(setup: tuple[CreditBudget, Now]) -> None:
    b, _ = setup
    assert b.record("x", 4, None) == 4
    assert b.record("x", 2, {"x-requests-last": "junk"}) == 2
    assert b.remaining() == 494


def test_invalid_budget_args(setup: tuple[CreditBudget, Now]) -> None:
    b, _ = setup
    with pytest.raises(ValueError):
        CreditBudget(b.store, monthly_limit=0)
    with pytest.raises(ValueError):
        b.can_spend(-1)


# ------------------------------------------------------------------- Odds API client
def make_api(tmp_path: Path, script: list[Any], key: str = "k") -> tuple[OddsApi, FakeSession, CreditBudget]:
    sess, clock = FakeSession(script), Clock()
    http = HttpClient(cache_dir=tmp_path, session=sess, clock=clock.now, sleep=clock.sleep)  # type: ignore[arg-type]
    budget = CreditBudget(Store(":memory:"), clock=lambda: datetime(2026, 12, 1, 15, tzinfo=UTC))
    return OddsApi(http, budget, api_key=key), sess, budget


HDRS = {"x-requests-remaining": "497", "x-requests-used": "3", "x-requests-last": "3"}


def test_cost_counts_markets_and_book_groups(tmp_path: Path) -> None:
    api, _, _ = make_api(tmp_path, [])
    assert len(PA_BOOKS) <= 10
    assert api.cost(["h2h", "spreads", "totals"]) == 3
    assert api.cost(["h2h", "h2h"]) == 1


def test_paid_call_is_budgeted_logged_and_cached(tmp_path: Path) -> None:
    api, sess, budget = make_api(tmp_path, [FakeResponse(200, b"[]", HDRS)])
    assert api.odds("nba") == []
    assert budget.spent_today() == 3
    assert api.odds("nba") == []  # second call within ttl: served from cache, no network, no credits
    assert len(sess.calls) == 1 and budget.spent_today() == 3
    params = sess.calls[0]["params"]
    assert params["bookmakers"] == ",".join(PA_BOOKS) and params["markets"] == "h2h,spreads,totals"


def test_refuses_when_over_budget(tmp_path: Path) -> None:
    api, sess, _ = make_api(tmp_path, [])
    with pytest.raises(BudgetExceeded):
        api.event_odds("nfl", "abc", [f"m{i}" for i in range(20)])  # 20 credits > ~14.5 allowance
    assert sess.calls == []


def test_free_endpoints_and_missing_key(tmp_path: Path) -> None:
    api, _, budget = make_api(tmp_path, [FakeResponse(200, b"[1]"), FakeResponse(200, b"[2]")])
    assert api.sports() == [1] and api.events("nhl") == [2]
    assert budget.spent_today() == 0
    nokey, _, _ = make_api(tmp_path, [], key="")
    with pytest.raises(MissingKey):
        nokey.odds("nba")
