"""The Odds API (https://the-odds-api.com), free tier: 500 credits a month.

Cost rules (from the API docs): ``/sports`` and ``/events`` are free; ``/odds`` and
``/events/{id}/odds`` cost (number of markets) x (number of regions). Passing ``bookmakers`` instead of
``regions`` counts every 10 books as one region, so our 6 PA books cost the same as one region.

Every paid call goes through :class:`pp.data.budget.CreditBudget` first and is logged afterwards.
The key comes from the ``ODDS_API_KEY`` environment variable (a GitHub Secret in Actions) and is never
logged or cached.
"""

from __future__ import annotations

import math
import os
from collections.abc import Sequence
from typing import Any

from pp.data.budget import CreditBudget, Priority
from pp.data.http import HttpClient

API = "https://api.the-odds-api.com/v4"

# Books licensed in Pennsylvania (re-check against the PA Gaming Control Board list before launch).
PA_BOOKS: tuple[str, ...] = ("draftkings", "fanduel", "betmgm", "williamhill_us", "betrivers", "fanatics")

SPORT_KEYS: dict[str, str] = {
    "nfl": "americanfootball_nfl",
    "ncaaf": "americanfootball_ncaaf",
    "nba": "basketball_nba",
    "wnba": "basketball_wnba",
    "ncaab": "basketball_ncaab",
    "mlb": "baseball_mlb",
    "nhl": "icehockey_nhl",
    "mls": "soccer_usa_mls",
}


class MissingKey(RuntimeError):
    """ODDS_API_KEY is not set."""


class OddsApi:
    """Budget-aware client."""

    def __init__(
        self,
        http: HttpClient,
        budget: CreditBudget,
        api_key: str | None = None,
        books: Sequence[str] = PA_BOOKS,
    ) -> None:
        self.http = http
        self.budget = budget
        self.api_key = api_key if api_key is not None else os.environ.get("ODDS_API_KEY", "")
        self.books = tuple(books)

    def _key(self) -> str:
        if not self.api_key:
            raise MissingKey("ODDS_API_KEY is not set; see .env.example")
        return self.api_key

    def cost(self, markets: Sequence[str]) -> int:
        """Credits a call for ``markets`` at our books will cost."""
        return len(set(markets)) * max(1, math.ceil(len(self.books) / 10))

    def _paid_get(
        self,
        path: str,
        markets: Sequence[str],
        params: dict[str, Any],
        what: str,
        priority: Priority,
        ttl: float,
    ) -> Any:
        cost = self.cost(markets)
        params = {
            **params,
            "markets": ",".join(sorted(set(markets))),
            "bookmakers": ",".join(self.books),
            "oddsFormat": "american",
            "apiKey": self._key(),
        }
        hit = self.http.cached(f"{API}{path}", params, ttl)  # a fresh cached copy costs nothing
        if hit is not None:
            return hit.json()
        self.budget.require(cost, what, priority)
        res = self.http.get(f"{API}{path}", params)
        if not res.from_cache:
            self.budget.record(what, cost, res.headers)
        return res.json()

    def sports(self) -> Any:
        """In-season sports (free)."""
        return self.http.get(f"{API}/sports", {"apiKey": self._key()}, ttl=6 * 3600).json()

    def events(self, league: str) -> Any:
        """Upcoming events with ids (free)."""
        return self.http.get(
            f"{API}/sports/{SPORT_KEYS[league]}/events", {"apiKey": self._key()}, ttl=1800
        ).json()

    def odds(
        self,
        league: str,
        markets: Sequence[str] = ("h2h", "spreads", "totals"),
        priority: Priority = "normal",
        ttl: float = 900,
    ) -> Any:
        """Featured-market odds for every upcoming game in ``league`` at PA books."""
        return self._paid_get(
            f"/sports/{SPORT_KEYS[league]}/odds", markets, {}, f"odds:{league}", priority, ttl
        )

    def event_odds(
        self,
        league: str,
        event_id: str,
        markets: Sequence[str],
        priority: Priority = "normal",
        ttl: float = 600,
    ) -> Any:
        """Any markets (including player props) for one event at PA books."""
        return self._paid_get(
            f"/sports/{SPORT_KEYS[league]}/events/{event_id}/odds",
            markets,
            {},
            f"event_odds:{league}:{event_id}",
            priority,
            ttl,
        )
