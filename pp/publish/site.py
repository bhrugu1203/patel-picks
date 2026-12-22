"""Build the JSON files the website reads (``app/public/data/*.json``).

Inputs
------
* The current board's output (``web/slate.json``, ``web/stats.json``, ``web/kalshi.json``), written by
  ``edge.ci``. Until the Patel Picks Pro models pass their backtest gate, every projection and pick on the
  site comes from here and is labelled "Patel Picks v1".
* The Pro database (``data/pp.duckdb``): schedules, scores and free ESPN odds snapshots for all 8 leagues.
  It adds leagues the v1 model does not cover (market numbers only, never invented projections) and the
  open-to-now line history.

Outputs (small, so the site loads fast on a phone)
-------
``meta.json``      generation time, refresh cadence, per-league status, model label
``slate.json``     games for every league, the pick board, play of the day, game-line edges, v1 parlays
``props/<lg>.json`` players with a posted line: projections, offers, last 25 games (same field names as
                   the v1 slate so the parlay engine reads it unchanged)
``record.json``    the public track record (wins and losses)
``health.json``    backtest results per sport and market, with an honest verdict for each
``lines.json``     open-to-now line history per game, with big-move flags
``kalshi.json``    Kalshi prices for the parlay builder
"""

from __future__ import annotations

import json
import math
from collections import defaultdict
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from pp.core.devig import multiplicative
from pp.core.odds import american_to_prob
from pp.data.store import Store, utcnow
from pp.gate import passes
from pp.log import get as get_logger

log = get_logger("pp.publish")
ET = ZoneInfo("America/New_York")

LEAGUE_NAMES = {
    "nfl": "NFL",
    "ncaaf": "NCAAF",
    "nba": "NBA",
    "wnba": "WNBA",
    "ncaab": "NCAAB",
    "mlb": "MLB",
    "nhl": "NHL",
    "mls": "MLS",
}
V1_LEAGUES = ("nfl", "nba", "nhl", "mlb")
MODEL_V1 = "Patel Picks v1"
LOG_GAMES = 25
EV_FLOOR = 0.02  # anything below this never reaches the board; the site's default filter is 3%

Json = dict[str, Any]


# ---------------------------------------------------------------- helpers
def compact(x: Any, nd: int = 4) -> Any:
    """Round floats (and drop NaN) recursively so the JSON stays small."""
    if isinstance(x, float):
        if math.isnan(x) or math.isinf(x):
            return None
        return round(x, nd)
    if isinstance(x, dict):
        return {k: compact(v, nd) for k, v in x.items()}
    if isinstance(x, list | tuple):
        return [compact(v, nd) for v in x]
    return x


def write_json(path: Path, data: Any) -> int:
    """Write compact JSON; returns bytes written."""
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(compact(data), separators=(",", ":"), ensure_ascii=False)
    path.write_text(raw, encoding="utf-8")
    return len(raw.encode("utf-8"))


def read_json(path: Path) -> Any:
    """Load a JSON file, or None if it is missing or broken (the site then shows that section as empty)."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        log.warning("could not read %s: %s", path, exc)
        return None


def et_day(start: str | datetime | None) -> str | None:
    """US Eastern calendar date of a start time: every game belongs to its Eastern game day."""
    if start is None:
        return None
    dt = start if isinstance(start, datetime) else datetime.fromisoformat(str(start).replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(ET).date().isoformat()


def iso(dt: datetime | None) -> str | None:
    """UTC ISO timestamp with a Z suffix."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def grade_of(ev: float | None, p: float) -> str:
    """Same grade the v1 board and its track record use, so a pick's grade can be checked against history."""
    if ev is not None and not math.isnan(ev):
        # live: edges above 6% lost in both halves; 3-6% held up. '?' means check the news first.
        return "?" if ev > 0.06 else "A" if ev >= 0.03 else "B" if ev >= 0.015 else "C"
    return "A" if p >= 0.64 else "B" if p >= 0.58 else "C"


def novig_pair(a: float | None, b: float | None, draw: float | None = None) -> list[float] | None:
    """No-vig probabilities for a two-way (or three-way with a draw) market from American prices."""
    prices = [x for x in (a, b, draw) if x is not None]
    if a is None or b is None:
        return None
    try:
        return multiplicative([american_to_prob(x) for x in prices])
    except ValueError:
        return None


# ---------------------------------------------------------------- v1 board
def _offer_index(slate: Json) -> dict[tuple[str, str, str, str], Json]:
    """(game_id, player_id, stat, book) -> offer, to recover the market no-vig chance for each pick."""
    idx: dict[tuple[str, str, str, str], Json] = {}
    for L in slate.get("leagues") or []:
        for p in L.get("players") or []:
            for stat, s in (p.get("stats") or {}).items():
                for o in s.get("offers") or []:
                    idx[(str(p.get("game_id")), str(p.get("player_id")), stat, str(o.get("book")))] = o
    return idx


def build_pick(x: Json, offers: dict[tuple[str, str, str, str], Json]) -> Json:
    """One pick for the site from a v1 board entry."""
    league = x.get("league", "")
    o = offers.get((str(x.get("game_id")), str(x.get("player_id")), str(x.get("stat")), str(x.get("book"))))
    p_nv = None
    if o and o.get("p_market") is not None and o.get("line") == x.get("line"):
        p_nv = o["p_market"] if x.get("side") == "over" else 1 - o["p_market"]
    p = float(x.get("p") or 0)
    ev = x.get("ev")
    return {
        "id": f"{league}:{x.get('game_id')}|{x.get('player_id')}|{x.get('stat')}|{x.get('side')}",
        "league": league,
        "game_id": f"{league}:{x.get('game_id')}",
        "player_id": str(x.get("player_id")),
        "player": x.get("player"),
        "team": x.get("team"),
        "team_id": str(x.get("team_id") or ""),
        "opp": x.get("opp"),
        "opp_id": str(x.get("opp_id") or ""),
        "pos": x.get("pos"),
        "stat": x.get("stat"),
        "label": x.get("label"),
        "side": x.get("side"),
        "line": x.get("line"),
        "open_line": o.get("open_line") if o else None,
        "book": x.get("book"),
        "price": x.get("price"),
        "p": p,
        "p_nv": p_nv,
        "ev": ev,
        "fair": x.get("fair"),
        "proj": x.get("proj"),
        "conf": x.get("conf"),
        "grade": grade_of(ev, p),
        "proven": bool(x.get("proven")),
        "why": x.get("why") or {"pro": [], "con": []},
        "hit_l10": x.get("hit_l10"),
        "hit_opp": x.get("hit_opp"),
        "start": x.get("start"),
        "day": x.get("game_day") or et_day(x.get("start")),
        "status": x.get("status"),
    }


def _team(meta: Json, team_id: str, name: str | None) -> Json:
    m = meta.get(str(team_id)) or {}
    return {
        "id": str(team_id),
        "name": name,
        "abbr": m.get("abbr") or (name or "")[:3].upper(),
        "short": m.get("short") or name,
        "color": m.get("color"),
        "record": m.get("record"),
    }


def build_v1_games(slate: Json) -> list[Json]:
    """Games with v1 projections (NFL, NBA, NHL, MLB)."""
    out: list[Json] = []
    for L in slate.get("leagues") or []:
        lg = L.get("league")
        meta = L.get("team_meta") or {}
        out_names = defaultdict(list)
        for r in L.get("ruled_out") or []:
            if isinstance(r, dict) and r.get("game_id"):
                out_names[str(r["game_id"])].append(r.get("name") or r.get("player"))
        for g in L.get("games") or []:
            lines = g.get("lines") or {}
            markets = []
            for m in g.get("markets") or []:
                markets.append(
                    {
                        "market": m.get("market"),
                        "a": m.get("a"),
                        "b": m.get("b"),
                        "price_a": m.get("price_a"),
                        "price_b": m.get("price_b"),
                        "nv_a": m.get("p_a"),
                        "model_a": m.get("p_model_a"),
                        "pick": m.get("pick"),
                        "ev": m.get("ev"),
                    }
                )
            ml = next((m for m in markets if m["market"] == "moneyline"), None)
            script = g.get("script") or {}
            out.append(
                {
                    "id": f"{lg}:{g.get('game_id')}",
                    "league": lg,
                    "start": g.get("date"),
                    "day": g.get("game_day") or et_day(g.get("date")),
                    "status": "scheduled",
                    "home": _team(meta, g.get("home_id", ""), g.get("home")),
                    "away": _team(meta, g.get("away_id", ""), g.get("away")),
                    "modeled": True,
                    "proj": {
                        "home": g.get("proj_home"),
                        "away": g.get("proj_away"),
                        "sd_margin": g.get("sd_margin"),
                    },
                    "win": {
                        "home_model": ml["model_a"] if ml else None,
                        "home_market": ml["nv_a"] if ml else None,
                    },
                    "lines": {
                        "spread_home": lines.get("spread_home_close"),
                        "spread_home_open": lines.get("spread_home_open"),
                        "total": lines.get("total_close"),
                        "total_open": lines.get("total_open"),
                        "ml_home": lines.get("ml_home_close"),
                        "ml_away": lines.get("ml_away_close"),
                    },
                    "markets": markets,
                    "summary": script.get("summary") or [],
                    "script": script.get("script") or [],
                    "h2h": (g.get("h2h") or [])[:6],
                    "ruled_out": [n for n in out_names.get(str(g.get("game_id")), []) if n][:12],
                    "probables": g.get("probables") or {},
                }
            )
    return out


def build_props(slate: Json) -> dict[str, Json]:
    """Per league: players who have a posted line, in the v1 field layout (the parlay engine reads it)."""
    keep_stat = (
        "label",
        "proj",
        "median",
        "l5",
        "l10",
        "season",
        "vs_opp",
        "vs_key",
        "def_rank",
        "def_n",
        "def_pct",
        "tags",
        "hit",
    )
    keep_offer = (
        "p_over",
        "p_under",
        "p_model_raw",
        "p_market",
        "fair_over",
        "fair_under",
        "book",
        "line",
        "open_line",
        "over",
        "under",
        "side",
    )
    out: dict[str, Json] = {}
    for L in slate.get("leagues") or []:
        lg = L.get("league")
        players = []
        for p in L.get("players") or []:
            stats = p.get("stats") or {}
            if not any(s.get("offers") for s in stats.values()):
                continue
            slim = {}
            for stat, s in stats.items():
                d = {k: s.get(k) for k in keep_stat if s.get(k) is not None}
                d["offers"] = [{k: o.get(k) for k in keep_offer} for o in s.get("offers") or []]
                d["log"] = [
                    [e[0], e[1] if len(e) > 1 else None, e[2] if len(e) > 2 else None]
                    for e in (s.get("log") or [])[-LOG_GAMES:]
                ]
                slim[stat] = d
            players.append(
                {
                    k: p.get(k)
                    for k in (
                        "player_id",
                        "game_id",
                        "name",
                        "team",
                        "team_id",
                        "opp",
                        "opp_id",
                        "pos",
                        "status",
                        "note",
                    )
                }
                | {"stats": slim}
            )
        out[lg] = {
            "league": lg,
            "team_meta": {
                k: {kk: v.get(kk) for kk in ("abbr", "short", "color", "record")}
                for k, v in (L.get("team_meta") or {}).items()
            },
            "games": [{"game_id": g.get("game_id"), "date": g.get("date")} for g in L.get("games") or []],
            "players": players,
        }
    return out


def build_board(slate: Json) -> Json:
    """Pick board, play of the day, game-line edges and the v1 parlays."""
    offers = _offer_index(slate)
    B = slate.get("boards") or {}
    seen: set[str] = set()
    picks: list[Json] = []
    for x in B.get("value") or []:
        if x.get("ev") is None or x["ev"] < EV_FLOOR:
            continue
        pk = build_pick(x, offers)
        if pk["id"] not in seen:
            seen.add(pk["id"])
            picks.append(pk)
    picks.sort(key=lambda p: -(p["ev"] or 0))
    likely = [build_pick(x, offers) for x in (B.get("likely") or [])[:40]]
    potd = {k: build_pick(v, offers) for k, v in (slate.get("potd") or {}).items() if isinstance(v, dict)}
    edges = []
    for e in B.get("game_edges") or []:
        edges.append(
            {
                k: e.get(k)
                for k in (
                    "league",
                    "home",
                    "away",
                    "market",
                    "a",
                    "b",
                    "price_a",
                    "price_b",
                    "p_a",
                    "p_model_a",
                    "pick",
                    "ev",
                )
            }
        )
    parlays = []
    for pl in B.get("parlays") or []:
        parlays.append(
            {
                "name": pl.get("name"),
                "desc": pl.get("desc"),
                "p": pl.get("p"),
                "price": pl.get("price"),
                "decimal": pl.get("decimal"),
                "ev": pl.get("ev"),
                "book": pl.get("book"),
                "legs": [build_pick(leg, offers) for leg in pl.get("legs") or []],
            }
        )
    return {
        "picks": picks,
        "likely": likely,
        "potd": potd,
        "game_edges": edges,
        "parlays": parlays,
        "proven": B.get("proven") or {},
    }


# ---------------------------------------------------------------- Pro database
def store_games(store: Store, now: datetime, back_days: int = 1, ahead_days: int = 3) -> list[Json]:
    """Games for every league from the Pro database, with the latest free market lines."""
    rows = store.query(
        """
        SELECT g.game_id, g.league, g.start_utc, g.status, g.home_score, g.away_score, g.neutral,
               g.home_id, g.away_id,
               h.name AS h_name, h.abbr AS h_abbr, h.short AS h_short,
               h.color AS h_color, h.record AS h_record,
               a.name AS a_name, a.abbr AS a_abbr, a.short AS a_short,
               a.color AS a_color, a.record AS a_record
        FROM games g
        LEFT JOIN teams h ON h.league = g.league AND h.team_id = g.home_id
        LEFT JOIN teams a ON a.league = g.league AND a.team_id = g.away_id
        WHERE g.start_utc >= ? AND g.start_utc < ?
        ORDER BY g.start_utc
        """,
        [now - timedelta(days=back_days), now + timedelta(days=ahead_days)],
    )
    latest: dict[str, dict[tuple[str, str, bool], Json]] = defaultdict(dict)
    for r in store.query("SELECT game_id, market, side, line, price_american, is_open FROM markets_latest"):
        latest[r["game_id"]][(r["market"], r["side"], bool(r["is_open"]))] = r
    out = []
    for r in rows:
        m = latest.get(r["game_id"], {})

        def get(market: str, side: str, field: str, is_open: bool = False, m: dict[Any, Any] = m) -> Any:
            row = m.get((market, side, is_open))
            return row[field] if row else None

        ml_h, ml_a, ml_d = (get("moneyline", s, "price_american") for s in ("home", "away", "draw"))
        nv = novig_pair(ml_h, ml_a, ml_d)
        markets = []
        for market, sa, sb, la in (
            ("moneyline", "home", "away", None),
            ("spread", "home", "away", "home"),
            ("total", "over", "under", "over"),
        ):
            pa, pb = get(market, sa, "price_american"), get(market, sb, "price_american")
            if pa is None or pb is None:
                continue
            pair = novig_pair(pa, pb, ml_d if market == "moneyline" else None)
            line = get(market, la, "line") if la else None
            name_a = r["h_name"] if sa == "home" else "Over"
            name_b = r["a_name"] if sb == "away" else "Under"
            if market == "spread" and line is not None:
                name_a, name_b = f"{r['h_name']} {line:+g}", f"{r['a_name']} {-line:+g}"
            if market == "total" and line is not None:
                name_a, name_b = f"Over {line:g}", f"Under {line:g}"
            markets.append(
                {
                    "market": market,
                    "a": name_a,
                    "b": name_b,
                    "price_a": pa,
                    "price_b": pb,
                    "nv_a": pair[0] if pair else None,
                    "model_a": None,
                    "pick": None,
                    "ev": None,
                }
            )
        status = r["status"] or "scheduled"
        out.append(
            {
                "id": r["game_id"],
                "league": r["league"],
                "start": iso(r["start_utc"]),
                "day": et_day(r["start_utc"]),
                "status": status,
                "score": {"home": r["home_score"], "away": r["away_score"]}
                if status != "scheduled"
                else None,
                "home": {
                    "id": r["home_id"],
                    "name": r["h_name"],
                    "abbr": r["h_abbr"],
                    "short": r["h_short"],
                    "color": r["h_color"],
                    "record": r["h_record"],
                },
                "away": {
                    "id": r["away_id"],
                    "name": r["a_name"],
                    "abbr": r["a_abbr"],
                    "short": r["a_short"],
                    "color": r["a_color"],
                    "record": r["a_record"],
                },
                "modeled": False,
                "proj": None,
                "win": {"home_model": None, "home_market": nv[0] if nv else None},
                "lines": {
                    "spread_home": get("spread", "home", "line"),
                    "spread_home_open": get("spread", "home", "line", True),
                    "total": get("total", "over", "line"),
                    "total_open": get("total", "over", "line", True),
                    "ml_home": ml_h,
                    "ml_away": ml_a,
                },
                "markets": markets,
                "summary": [],
                "script": [],
                "h2h": [],
                "ruled_out": [],
                "probables": {},
            }
        )
    return out


def merge_games(v1: list[Json], pro: list[Json]) -> list[Json]:
    """v1 games keep their projections and gain live status/score and team colours from the Pro database."""
    by_id = {g["id"]: g for g in pro}
    merged = []
    for g in v1:
        p = by_id.pop(g["id"], None)
        if p:
            g["status"] = p["status"]
            g["score"] = p.get("score")
            for side in ("home", "away"):
                for k in ("color", "record", "abbr", "short"):
                    if not g[side].get(k) and p[side].get(k):
                        g[side][k] = p[side][k]
            if g["win"].get("home_market") is None:
                g["win"]["home_market"] = p["win"]["home_market"]
        g.setdefault("score", None)
        merged.append(g)
    merged.extend(by_id.values())
    merged.sort(key=lambda g: (g.get("start") or "", g["league"]))
    return merged


BIG_MOVE = {"spread": 1.5, "total": 2.0, "moneyline": 0.04}


def build_lines(store: Store, game_ids: Iterable[str]) -> Json:
    """Open-to-now history per game from saved snapshots, with big-move flags.

    Moneyline moves are measured in no-vig-free implied probability (4 points = big); spreads and
    totals in points.
    """
    ids = list(game_ids)
    out: Json = {}
    if not ids:
        return out
    marks = ",".join("?" * len(ids))
    rows = store.query(
        f"""SELECT game_id, market, side, line, price_american, is_open, captured_at FROM odds_snapshots
            WHERE game_id IN ({marks}) AND side IN ('home', 'over') ORDER BY captured_at, snap_id""",
        ids,
    )
    per: dict[str, dict[str, Json]] = defaultdict(dict)
    for r in rows:
        key = r["market"]
        rec = per[r["game_id"]].setdefault(key, {"open": None, "series": []})
        point = {"line": r["line"], "price": r["price_american"]}
        if r["is_open"]:
            rec["open"] = point
        else:
            t = iso(r["captured_at"])
            # keep a point only when the number changes, stamped with when it first appeared
            if not rec["series"] or (rec["series"][-1][1], rec["series"][-1][2]) != (
                r["line"],
                r["price_american"],
            ):
                rec["series"].append([t, r["line"], r["price_american"]])
    for gid, markets in per.items():
        flags = []
        for market, rec in markets.items():
            op, series = rec["open"], rec["series"]
            if not op or not series:
                continue
            now_line, now_price = series[-1][1], series[-1][2]
            if market in ("spread", "total") and op["line"] is not None and now_line is not None:
                move = now_line - op["line"]
                rec["move"] = move
                if abs(move) >= BIG_MOVE[market]:
                    flags.append({"market": market, "move": move})
            elif market == "moneyline" and op["price"] is not None and now_price is not None:
                move = american_to_prob(now_price) - american_to_prob(op["price"])
                rec["move"] = move
                if abs(move) >= BIG_MOVE["moneyline"]:
                    flags.append({"market": market, "move": move})
        out[gid] = {"markets": markets, "flags": flags}
    return out


# ---------------------------------------------------------------- record and model health
def build_record(slate: Json) -> Json:
    """The public record exactly as graded by the v1 tracker (wins and losses, 1-unit flat stakes)."""
    r = slate.get("results") or {}
    keys = (
        "overall",
        "plays",
        "leans",
        "by_league",
        "by_day",
        "recent",
        "by_grade",
        "by_side",
        "by_stat",
        "plays_by_league",
        "parlays",
        "parlays_by_name",
        "parlay_recent",
    )
    out = {k: r.get(k) for k in keys}
    out["definitions"] = {
        "overall": "Best bets: the posted sheet, 1 unit each",
        "plays": "Every priced over/under shown on the board, 1 unit each",
        "leans": "Most-likely list, graded for hit rate only (no price)",
        "clv_beat": "Share of bets whose price or line was better than the closing number",
    }
    return out


def _bets(entry: Json) -> list[Json]:
    """Bet results to judge a model on: only bets priced before the game started when the backtest has
    them (stricter: a closing price recorded after the start can leak the result), else all bets."""
    pre = entry.get("bets_pregame_only")
    return list(pre) if pre else list(entry.get("bets") or [])


def verdict(entry: Json) -> tuple[str, str]:
    """Honest one-line verdict for one backtest entry."""
    n = entry.get("n") or 0
    if entry.get("assumed_prices"):
        return "assumed", "Backtest used assumed -110 prices, not real ones. Not proof of an edge."
    if n < 300:
        return "insufficient", f"Only {n} games tested. Too few to judge."
    bets = {b.get("min_ev"): b for b in _bets(entry)}
    b2 = bets.get(0.02) or {}
    roi, lo = b2.get("roi"), b2.get("roi_lo")
    bm, bb = entry.get("brier_market"), entry.get("brier_blend")
    better = bm is not None and bb is not None and bb < bm
    if passes(entry) and better and roi is not None and roi > 0 and lo is not None and lo > 0:
        return "edge", "Profitable out of sample, and the confidence interval stays above zero."
    if roi is not None and roi > 0:
        return "promising", "Positive historical ROI. Full forward validation has not passed."
    if better:
        return "calibrated", "Slightly sharper than the market, but bets at its edges lost money."
    return "no_edge", "No demonstrated edge over the market."


def build_health(slate: Json) -> Json:
    """Backtest results per sport/market with a verdict, plus how the live record compares."""
    bt = slate.get("backtest") or {}
    out: Json = {"updated": bt.get("updated"), "games": {}, "props": {}}
    for section in ("games", "props"):
        for key, entry in (bt.get(section) or {}).items():
            if not isinstance(entry, dict):
                continue
            v, why = verdict(entry)
            slim = {
                k: entry.get(k)
                for k in (
                    "n",
                    "assumed_prices",
                    "first_test",
                    "brier_market",
                    "brier_raw_model",
                    "brier_blend",
                    "weight_on_model",
                    "mae_line",
                    "mae_model",
                    "likely",
                )
            }
            slim["bets"] = _bets(entry)
            slim["bets_basis"] = "pregame" if entry.get("bets_pregame_only") else "all"
            if entry.get("bets_pregame_only"):
                slim["bets_all"] = entry.get("bets")
            if entry.get("by_stat"):
                slim["by_stat"] = entry["by_stat"]
            out[section][key] = slim | {"verdict": v, "verdict_text": why}
    res = slate.get("results") or {}
    out["live"] = {
        "overall": res.get("overall"),
        "plays": res.get("plays"),
        "parlays": res.get("parlays"),
        "by_grade": res.get("by_grade"),
    }
    return out


# ---------------------------------------------------------------- top level
def build_meta(slate: Json | None, games: list[Json], picks: list[Json], generated: datetime) -> Json:
    """Status for the header and the sport filter."""
    count_g: dict[str, int] = defaultdict(int)
    count_p: dict[str, int] = defaultdict(int)
    for g in games:
        count_g[g["league"]] += 1
    for p in picks:
        count_p[p["league"]] += 1
    status = (slate or {}).get("status") or {}
    return {
        "generated": iso(generated),
        "board_generated": (slate or {}).get("generated"),
        "next_refresh": (slate or {}).get("next_refresh"),
        "refresh_minutes": (slate or {}).get("refresh_minutes"),
        "books_enabled": bool((slate or {}).get("books_enabled")),
        "model": {
            "name": MODEL_V1,
            "note": "Projections and picks come from the current v1 model until the "
            "Pro models pass their walk-forward backtest.",
        },
        "leagues": [
            {
                "key": k,
                "name": n,
                "games": count_g.get(k, 0),
                "picks": count_p.get(k, 0),
                "modeled": k in V1_LEAGUES,
                "status": status.get(k),
            }
            for k, n in LEAGUE_NAMES.items()
        ],
    }


def publish(
    out_dir: Path, legacy_dir: Path | None, store: Store | None, now: datetime | None = None
) -> dict[str, int]:
    """Build every site data file. Returns bytes written per file."""
    now = now or utcnow()
    slate = read_json(legacy_dir / "slate.json") if legacy_dir else None
    kalshi = read_json(legacy_dir / "kalshi.json") if legacy_dir else None
    v1 = build_v1_games(slate) if slate else []
    pro = store_games(store, now) if store else []
    games = merge_games(v1, pro)
    board = (
        build_board(slate)
        if slate
        else {"picks": [], "likely": [], "potd": {}, "game_edges": [], "parlays": [], "proven": {}}
    )
    sizes = {}
    sizes["meta.json"] = write_json(out_dir / "meta.json", build_meta(slate, games, board["picks"], now))
    sizes["slate.json"] = write_json(out_dir / "slate.json", {"generated": iso(now), "games": games, **board})
    if slate:
        for lg, data in build_props(slate).items():
            sizes[f"props/{lg}.json"] = write_json(out_dir / "props" / f"{lg}.json", data)
        sizes["record.json"] = write_json(out_dir / "record.json", build_record(slate))
        sizes["health.json"] = write_json(out_dir / "health.json", build_health(slate))
    if store:
        sizes["lines.json"] = write_json(out_dir / "lines.json", build_lines(store, [g["id"] for g in games]))
    if kalshi:
        sizes["kalshi.json"] = write_json(
            out_dir / "kalshi.json",
            {
                "generated": kalshi.get("generated"),
                "calibration": kalshi.get("calibration"),
                "markets": [
                    {k: m.get(k) for k in ("ticker", "league", "stat", "player", "line", "bid", "ask")}
                    for m in kalshi.get("markets") or []
                ],
            },
        )
    total = sum(sizes.values())
    log.info(
        "published %d files, %.1f KB: %s",
        len(sizes),
        total / 1024,
        ", ".join(f"{k} {v / 1024:.0f}KB" for k, v in sizes.items()),
    )
    return sizes
