"""Live player-prop prices from DraftKings, FanDuel, BetMGM and other books via The Odds API.

Put your key in a file named .env at the project root:
    ODDS_API_KEY=your_key_here
Free keys: https://the-odds-api.com (500 credits a month). Each event costs one
credit per market per region, so pulls are rationed: see the credit guard below.
Every pull is also saved to the database, building a priced history for future backtests.
"""
from __future__ import annotations

import datetime as dt
import os
import re
import unicodedata

import pandas as pd

from .ingest import ROOT, _session, connect

API = "https://api.the-odds-api.com/v4"
SPORT = {"nfl": "americanfootball_nfl", "nba": "basketball_nba", "nhl": "icehockey_nhl", "mlb": "baseball_mlb"}
BOOKS = "draftkings,fanduel,betmgm,williamhill_us,betrivers,fanatics"
# Odds API market key -> model stat
MARKETS = {
    "nfl": {"player_pass_yds": "pass_yds", "player_pass_attempts": "pass_att",
            "player_pass_completions": "pass_cmp", "player_pass_tds": "pass_td",
            "player_pass_interceptions": "pass_int", "player_rush_yds": "rush_yds",
            "player_rush_attempts": "rush_att", "player_receptions": "rec",
            "player_reception_yds": "rec_yds", "player_rush_reception_yds": "rush_rec_yds",
            "player_pass_rush_yds": "pass_rush_yds", "player_tackles_assists": "tackles"},
    "nba": {"player_points": "pts", "player_rebounds": "reb", "player_assists": "ast",
            "player_threes": "fg3m", "player_points_rebounds_assists": "pra"},
    "nhl": {"player_shots_on_goal": "sog", "player_points": "p", "player_goalie_saves": "sv"},
    "mlb": {"pitcher_strikeouts": "p_k", "batter_hits": "h", "batter_total_bases": None},
}
SCHEMA = """CREATE TABLE IF NOT EXISTS book_props(
  pulled TEXT, league TEXT, event TEXT, home TEXT, away TEXT, commence TEXT, book TEXT,
  stat TEXT, player TEXT, side TEXT, line REAL, price REAL)"""


def api_key() -> str | None:
    if os.environ.get("ODDS_API_KEY"):
        return os.environ["ODDS_API_KEY"].strip()
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if line.strip().startswith("ODDS_API_KEY="):
                return line.split("=", 1)[1].strip().strip('"') or None
    return None


def norm_name(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z ]", "", s.replace("-", " "))
    return " ".join(w for w in s.split() if w not in {"jr", "sr", "ii", "iii", "iv", "v"})


def parse_event(league: str, ev: dict, pulled: str) -> list[tuple]:
    """Flatten one Odds API event-odds response into rows."""
    rows = []
    mk = MARKETS[league]
    for bk in ev.get("bookmakers") or []:
        for m in bk.get("markets") or []:
            stat = mk.get(m.get("key"))
            if not stat:
                continue
            for o in m.get("outcomes") or []:
                side = (o.get("name") or "").lower()
                if side not in ("over", "under") or o.get("point") is None:
                    continue
                rows.append((pulled, league, ev["id"], ev.get("home_team"), ev.get("away_team"),
                             ev.get("commence_time"), bk["key"], stat, o.get("description"), side,
                             float(o["point"]), float(o["price"])))
    return rows


# ---------------------------------------------------------------- free-tier credit guard
# 500 credits a month cannot price every sport every 30 minutes (one NFL game with every prop market costs
# 11 credits). So: only the leagues in ODDS_LEAGUES are priced (default NFL; the free ESPN feed already
# carries DraftKings prices for NBA and NHL props but not NFL), each game is priced once, about a day
# before kickoff, with the core markets, and a rolling 7-day allowance keeps the month under its credits.
MONTHLY_CREDITS = 500
RESERVE = 50                    # never touch the last 10%
PRICE_WINDOW_H = 26             # price a game once it is within this many hours of kickoff
CORE = {"nfl": ("player_pass_yds", "player_rush_yds", "player_reception_yds", "player_receptions"),
        "nba": ("player_points", "player_rebounds", "player_assists"),
        "nhl": ("player_shots_on_goal",), "mlb": ("pitcher_strikeouts",)}
PULLS = """CREATE TABLE IF NOT EXISTS odds_pulls(
  pulled TEXT, league TEXT, event TEXT, cost INTEGER, remaining INTEGER)"""
COLS = ["pulled", "league", "event", "home", "away", "commence", "book", "stat", "player", "side", "line", "price"]


def priced_leagues() -> set[str]:
    return {x.strip() for x in os.environ.get("ODDS_LEAGUES", "nfl").lower().split(",") if x.strip()}


def week_allowance(remaining: int, spent_7d: int, today: dt.date) -> int:
    """Credits this run may spend: the balance above the reserve, spread so a week gets its share of the
    days left in the month (the free quota resets monthly), minus what the last 7 days already used."""
    nxt = (today.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
    days_left = (nxt - today).days
    per_week = (remaining - RESERVE) * 7 / max(days_left, 7)
    return max(0, min(int(per_week) - spent_7d, remaining - RESERVE))


def _saved(con, league: str, now: dt.datetime) -> pd.DataFrame:
    """Latest saved prices for this league's games that have not started (each run starts fresh in CI)."""
    con.execute(SCHEMA)
    rows = con.execute(
        """SELECT b.* FROM book_props b JOIN (
             SELECT event, MAX(pulled) AS p FROM book_props WHERE league = ? GROUP BY event) l
           ON b.event = l.event AND b.pulled = l.p
           WHERE b.league = ? AND b.commence > ?""",
        (league, league, now.strftime("%Y-%m-%dT%H:%M:%SZ"))).fetchall()
    return pd.DataFrame(rows, columns=COLS)


def free_priced(slate_games: list[dict], share: float = 0.5) -> set[str]:
    """Home teams (normalized) of games whose free ESPN feed already carries prop prices: never pay for those.
    A game counts once at least `share` of its prop rows have a price."""
    out = set()
    for g in slate_games:
        rows = g.get("props") or []
        if rows and sum(r[6] is not None for r in rows) >= share * len(rows):
            out.add(norm_name(g["home_name"]))
    return out


def fetch(league: str, hours_ahead: float = 36, free_homes: set[str] | None = None) -> tuple[pd.DataFrame, str]:
    """Saved prices for upcoming games, topped up with new pulls the credit allowance can afford.
    Games in free_homes (the free feed already prices them) are never bought.
    Returns (rows, status message). Never spends below the reserve."""
    key = api_key()
    if not key:
        return pd.DataFrame(columns=COLS), "no ODDS_API_KEY in .env"
    now = dt.datetime.now(dt.timezone.utc)
    con = connect()
    try:
        con.execute(SCHEMA)
        con.execute(PULLS)
        if league not in priced_leagues():
            saved = _saved(con, league, now)
            return saved, f"not priced on the free plan (ODDS_LEAGUES={','.join(sorted(priced_leagues()))})"
        sport = SPORT[league]
        r = _session.get(f"{API}/sports/{sport}/events", params={"apiKey": key}, timeout=30)  # free call
        if r.status_code != 200:
            return _saved(con, league, now), f"events request failed ({r.status_code}): {r.text[:120]}"
        remaining = int(r.headers.get("x-requests-remaining") or 0)
        since = (now - dt.timedelta(days=7)).isoformat(timespec="seconds")
        spent_7d = con.execute("SELECT COALESCE(SUM(cost), 0) FROM odds_pulls WHERE pulled >= ?", (since,)).fetchone()[0]
        budget = week_allowance(remaining, spent_7d, now.date())
        done = {e for (e,) in con.execute("SELECT DISTINCT event FROM odds_pulls WHERE league = ? AND cost > 0", (league,))}
        window = min(hours_ahead, PRICE_WINDOW_H) * 3600
        free_homes = free_homes or set()
        events = r.json()
        free = [e for e in events if norm_name(e.get("home_team") or "") in free_homes]
        due = sorted((e for e in events if e["id"] not in done and e not in free and 0 <= (
            dt.datetime.fromisoformat(e["commence_time"].replace("Z", "+00:00")) - now).total_seconds() <= window),
            key=lambda e: e["commence_time"])
        markets = [m for m in CORE[league] if MARKETS[league].get(m)]
        cost = len(markets)  # one region (us); the bookmakers list counts as one region
        pulled = now.isoformat(timespec="seconds")
        new, priced, skipped = [], 0, 0
        for e in due:
            if cost > budget:
                skipped += 1
                continue
            r = _session.get(f"{API}/sports/{sport}/events/{e['id']}/odds", timeout=30, params={
                "apiKey": key, "regions": "us", "markets": ",".join(markets), "oddsFormat": "american",
                "bookmakers": BOOKS})
            used = int(r.headers.get("x-requests-last") or (cost if r.status_code == 200 else 0))
            remaining = int(r.headers.get("x-requests-remaining") or remaining - used)
            budget -= used
            con.execute("INSERT INTO odds_pulls VALUES(?,?,?,?,?)", (pulled, league, e["id"], used, remaining))
            if r.status_code == 200:
                new.extend(parse_event(league, r.json(), pulled))
                priced += 1
            elif r.status_code in (401, 429):  # bad key or out of credits: stop for this run
                break
        if new:
            con.executemany(f"INSERT INTO book_props VALUES({','.join('?' * len(COLS))})", new)
        con.commit()
        df = _saved(con, league, now)
        msg = f"priced {priced} new game(s), {df['event'].nunique()} with prices, {remaining} credits left"
        if skipped:
            msg += f"; {skipped} game(s) wait for credits"
        if free:
            msg += f"; {len(free)} game(s) already priced free"
        return df, msg
    finally:
        con.close()


def attach(book: pd.DataFrame, roster: pd.DataFrame, slate_games: list[dict]) -> pd.DataFrame:
    """Match book rows to ESPN player ids by normalized name within the game's two teams."""
    if book.empty:
        return book
    # The same team may appear twice in the lookahead, including once as a visitor.
    # Resolve an event once, requiring both opponents and an unambiguous kickoff.
    events = {}
    for row in book.drop_duplicates("event").itertuples():
        kickoff = pd.to_datetime(row.commence, utc=True, errors="coerce")
        matches = [g["game_id"] for g in slate_games
                   if norm_name(g["home_name"]) == norm_name(row.home)
                   and norm_name(g["away_name"]) == norm_name(row.away)
                   and abs(pd.to_datetime(g["date"], utc=True, errors="coerce") - kickoff) <= pd.Timedelta(hours=6)]
        if len(matches) == 1:
            events[row.event] = matches[0]
    book = book.copy()
    book["game_id"] = book["event"].map(events)
    teams = {g["game_id"]: {g["home_id"], g["away_id"]} for g in slate_games}
    roster = roster.assign(key=roster["name"].map(norm_name))
    ids = []
    for r in book.itertuples():
        cand = roster[(roster["key"] == norm_name(r.player)) & roster["team_id"].isin(teams.get(r.game_id, set()))]
        ids.append(cand["player_id"].iloc[0] if cand["player_id"].nunique() == 1 else None)
    book["player_id"] = ids
    return book.dropna(subset=["game_id", "player_id"])
