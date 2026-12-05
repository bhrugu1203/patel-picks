"""ESPN public scoreboard JSON: schedules, scores and embedded game lines for every league (free, no key).

The scoreboard carries one sportsbook's (currently DraftKings') moneyline, spread and total, each with
an opening and a current price. Every pull is saved as rows in ``odds_snapshots``, which gives free
line-movement history and closing lines for CLV.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

from pp.data.http import HttpClient
from pp.data.store import Store, utcnow
from pp.log import get as get_logger
from pp.sports.base import Game, IngestResult, League

log = get_logger("pp.espn")

SITE = "https://site.api.espn.com/apis/site/v2/sports"

PATHS: dict[League, str] = {
    "nfl": "football/nfl",
    "ncaaf": "football/college-football",
    "nba": "basketball/nba",
    "wnba": "basketball/wnba",
    "ncaab": "basketball/mens-college-basketball",
    "mlb": "baseball/mlb",
    "nhl": "hockey/nhl",
    "mls": "soccer/usa.1",
}
EXTRA_PARAMS: dict[League, dict[str, str]] = {
    "ncaaf": {"groups": "80", "limit": "300"},  # FBS
    "ncaab": {"groups": "50", "limit": "500"},  # Division I
}
STATE = {"pre": "scheduled", "in": "live", "post": "final"}


def parse_american(value: Any) -> float | None:
    """ESPN odds strings: ``"-161"``, ``"+136"``, ``"EVEN"``. Returns None for missing or off-board."""
    if value is None:
        return None
    if isinstance(value, int | float):
        return float(value) if abs(value) >= 100 else None
    s = str(value).strip().upper()
    if s in ("EVEN", "EV"):
        return 100.0
    try:
        v = float(s.replace("+", ""))
    except ValueError:
        return None
    return v if abs(v) >= 100 else None


def parse_line(value: Any) -> float | None:
    """ESPN line strings: ``"-3.5"``, ``"+3.5"``, ``"o238.5"``, ``"u238.5"``, ``"PK"``."""
    if value is None:
        return None
    s = str(value).strip().lower().lstrip("ou")
    if s in ("pk", "pick", "even"):
        return 0.0
    try:
        return float(s)
    except ValueError:
        return None


def _odds_rows(game_id: str, odds: dict[str, Any], captured: datetime) -> list[dict[str, Any]]:
    provider = (odds.get("provider") or {}).get("name")
    if not provider:
        return []
    book = str(provider).lower().replace(" ", "")
    rows: list[dict[str, Any]] = []

    def add(market: str, side: str, block: dict[str, Any] | None, has_line: bool) -> None:
        for phase in ("open", "close"):
            p = (block or {}).get(phase) or {}
            price = parse_american(p.get("odds"))
            line = parse_line(p.get("line")) if has_line else None
            if price is None or (has_line and line is None):
                continue
            rows.append(
                {
                    "captured_at": captured,
                    "source": "espn",
                    "book": book,
                    "game_id": game_id,
                    "market": market,
                    "player_id": None,
                    "side": side,
                    "line": line,
                    "price_american": price,
                    "is_open": phase == "open",
                    "is_close": False,
                }
            )

    ml, ps, tot = odds.get("moneyline") or {}, odds.get("pointSpread") or {}, odds.get("total") or {}
    for side in ("home", "away", "draw"):
        add("moneyline", side, ml.get(side), False)
        add("spread", side, ps.get(side), True)
    for side in ("over", "under"):
        add("total", side, tot.get(side), True)
    if not ml and not ps and not tot:  # older layout: current numbers only
        for side, key in (("home", "homeTeamOdds"), ("away", "awayTeamOdds")):
            price = parse_american((odds.get(key) or {}).get("moneyLine"))
            if price is not None:
                rows.append(
                    {
                        "captured_at": captured,
                        "source": "espn",
                        "book": book,
                        "game_id": game_id,
                        "market": "moneyline",
                        "player_id": None,
                        "side": side,
                        "line": None,
                        "price_american": price,
                        "is_open": False,
                        "is_close": False,
                    }
                )
    return rows


def parse_scoreboard(
    league: League, js: dict[str, Any], captured: datetime | None = None
) -> tuple[list[Game], list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """Turn one scoreboard response into (games, game rows, team rows, odds rows)."""
    captured = captured or utcnow()
    games: list[Game] = []
    game_rows: list[dict[str, Any]] = []
    team_rows: dict[str, dict[str, Any]] = {}
    odds_rows: list[dict[str, Any]] = []
    for ev in js.get("events", []):
        comp = (ev.get("competitions") or [{}])[0]
        teams = {c.get("homeAway"): c for c in comp.get("competitors", [])}
        if "home" not in teams or "away" not in teams:
            continue
        gid = f"{league}:{ev['id']}"
        state = STATE.get(
            ((comp.get("status") or ev.get("status") or {}).get("type") or {}).get("state", ""), "scheduled"
        )

        def score(c: dict[str, Any]) -> int | None:
            try:
                return int(float(c.get("score")))  # type: ignore[arg-type]
            except (TypeError, ValueError):
                return None

        home, away = teams["home"], teams["away"]
        venue = comp.get("venue") or {}
        start = datetime.fromisoformat(ev["date"].replace("Z", "+00:00"))
        g = Game(
            game_id=gid,
            league=league,
            season=int((ev.get("season") or {}).get("year") or start.year),
            start_utc=start,
            home_id=str(home["team"]["id"]),
            away_id=str(away["team"]["id"]),
            status=state,
            home_score=score(home) if state != "scheduled" else None,
            away_score=score(away) if state != "scheduled" else None,
            neutral=bool(comp.get("neutralSite")),
            venue_id=str(venue["id"]) if venue.get("id") else None,
        )
        games.append(g)
        game_rows.append(
            {
                "game_id": g.game_id,
                "league": league,
                "season": g.season,
                "start_utc": g.start_utc,
                "home_id": g.home_id,
                "away_id": g.away_id,
                "venue_id": g.venue_id,
                "status": g.status,
                "home_score": g.home_score,
                "away_score": g.away_score,
                "neutral": g.neutral,
                "indoor": venue.get("indoor"),
                "weather_json": None,
                "updated_at": captured,
            }
        )
        for c in (home, away):
            t = c["team"]
            rec = next((r.get("summary") for r in c.get("records") or [] if r.get("type") == "total"), None)
            team_rows[str(t["id"])] = {
                "league": league,
                "team_id": str(t["id"]),
                "abbr": t.get("abbreviation"),
                "name": t.get("displayName"),
                "venue_id": None,
                "lat": None,
                "lon": None,
                "dome": None,
                "updated_at": captured,
                "short": t.get("shortDisplayName") or t.get("name"),
                "color": t.get("color"),
                "record": rec,
            }
        for odds in comp.get("odds") or []:
            if isinstance(odds, dict):  # ESPN sometimes sends null entries
                odds_rows.extend(_odds_rows(gid, odds, captured))
    return games, game_rows, list(team_rows.values()), odds_rows


def scoreboard(http: HttpClient, league: League, day: date, ttl: float = 120) -> dict[str, Any]:
    """Raw scoreboard JSON for ``league`` on ``day`` (ESPN's date is US Eastern)."""
    params = {"dates": day.strftime("%Y%m%d"), **EXTRA_PARAMS.get(league, {})}
    res = http.get(f"{SITE}/{PATHS[league]}/scoreboard", params, ttl=ttl)
    if res.stale:
        log.warning("%s scoreboard for %s is a stale cached copy", league, day)
    data: dict[str, Any] = res.json()
    return data


def ingest_scoreboard(store: Store, http: HttpClient, league: League, day: date) -> IngestResult:
    """Download one league-day and write games, teams and an odds snapshot."""
    js = scoreboard(http, league, day)
    games, game_rows, team_rows, odds_rows = parse_scoreboard(league, js)
    out = IngestResult(league=league, day=day, games=games)
    out.rows_written = {
        "games": store.upsert("games", game_rows),
        "teams": store.upsert("teams", team_rows),
        "odds_snapshots": store.append("odds_snapshots", odds_rows),
    }
    log.info("%s %s: %d games, %d odds rows", league, day, len(games), len(odds_rows))
    return out
