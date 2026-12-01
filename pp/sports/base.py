"""The interface every sport module implements.

The pipeline is the same for every league: ingest -> features -> simulate -> price -> compare to market.
Each sport plugs in by implementing :class:`SportModule`. The shared core (odds math, pricing, pick
engine, grading, backtests) never needs to know which sport it is working on.

Phase 0 defines the contract and the data containers. Simulation outputs are filled in from Phase 1.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Literal, Protocol, runtime_checkable

League = Literal["nfl", "ncaaf", "nba", "wnba", "ncaab", "mlb", "nhl", "mls"]
LEAGUES: tuple[League, ...] = ("nfl", "ncaaf", "nba", "wnba", "ncaab", "mlb", "nhl", "mls")


@dataclass(frozen=True, slots=True)
class Game:
    """One scheduled or finished game."""

    game_id: str
    league: League
    season: int
    start_utc: datetime
    home_id: str
    away_id: str
    status: str = "scheduled"
    home_score: int | None = None
    away_score: int | None = None
    neutral: bool = False
    venue_id: str | None = None


@dataclass(slots=True)
class IngestResult:
    """What one ingest call produced, for logging and the pipeline_runs table."""

    league: League
    day: date
    games: list[Game] = field(default_factory=list)
    rows_written: dict[str, int] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class MarketSpec:
    """A market a sport module can price, e.g. ("player", "points") or ("game", "total")."""

    scope: Literal["game", "team", "player"]
    stat: str
    period: str = "full"  # "full", "1h", "1q", "f5", "1p", ...


@dataclass(slots=True)
class SimResult:
    """Joint simulation output. Team and player stats come from the SAME draws so they stay correlated.

    ``team_stats`` maps a team id to {stat: array of length n_sims}; ``player_stats`` maps a
    player id to {stat: array}. Arrays are numpy arrays from Phase 1 on.
    """

    game_id: str
    n_sims: int
    model_version: str
    team_stats: dict[str, dict[str, object]] = field(default_factory=dict)
    player_stats: dict[str, dict[str, object]] = field(default_factory=dict)


@runtime_checkable
class SportModule(Protocol):
    """Plug-in contract for one league."""

    key: League

    def ingest(self, day: date) -> IngestResult:
        """Download schedule, results, box scores, injuries and lineups for ``day`` into the store."""
        ...

    def features(self, games: list[Game]) -> object:
        """Build model inputs (ratings, usage, rest, weather, park...) as of each game's start time."""
        ...

    def simulate(self, game: Game, n: int = 10_000) -> SimResult:
        """Monte Carlo the game ``n`` times, producing team and player stat draws."""
        ...

    def markets(self) -> list[MarketSpec]:
        """Every market this league prices."""
        ...
