"""Tests for the site publisher (pp/publish/site.py)."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from pp.cli import main
from pp.data.store import Store
from pp.publish import site
from pp.sources import espn

FIX = json.loads((Path(__file__).parent / "fixtures" / "espn_nba_scoreboard.json").read_text())
NOW = datetime(2026, 12, 1, 21, 0, tzinfo=UTC)
GID = FIX["events"][0]["id"]


def _store() -> Store:
    """In-memory DB holding the real ESPN fixture, plus a later snapshot where the spread moved 2 points."""
    store = Store(":memory:")
    _, games, teams, odds = espn.parse_scoreboard("nba", FIX)
    store.upsert("games", games)
    store.upsert("teams", teams)
    store.append("odds_snapshots", odds)
    later = []
    for o in odds:
        if o["is_open"]:
            continue
        o = dict(o, captured_at=o["captured_at"] + timedelta(minutes=30))
        if o["market"] == "spread" and o["line"] is not None:
            o["line"] += 2 if o["side"] == "home" else -2
        later.append(o)
    store.append(
        "odds_snapshots", later + [dict(later[0], captured_at=later[0]["captured_at"] + timedelta(hours=1))]
    )
    return store


def _pick(**kw: Any) -> dict[str, Any]:
    base = {
        "league": "nba",
        "game_id": GID,
        "player_id": "p1",
        "player": "A Player",
        "team": "Home Team",
        "team_id": "5",
        "opp": "Away Team",
        "opp_id": "11",
        "stat": "pts",
        "label": "Points",
        "side": "over",
        "line": 20.5,
        "book": "DraftKings",
        "price": 110,
        "p": 0.56,
        "ev": 0.176,
        "proj": 23.1,
        "start": "2026-12-02T00:00Z",
        "why": {"pro": ["reason"], "con": []},
    }
    return base | kw


def _slate() -> dict[str, Any]:
    offer = {
        "book": "DraftKings",
        "line": 20.5,
        "open_line": 19.5,
        "over": 110,
        "under": -130,
        "p_over": 0.56,
        "p_under": 0.44,
        "p_model_raw": 0.6,
        "p_market": 0.45,
        "side": "over",
        "junk": 1,
    }
    return {
        "generated": "2026-12-01T14:00:00-05:00",
        "next_refresh": "2026-12-01T14:30:00-05:00",
        "refresh_minutes": 30,
        "books_enabled": False,
        "status": {"nba": "projected"},
        "leagues": [
            {
                "league": "nba",
                "team_meta": {
                    "5": {"abbr": "CLE", "short": "Cavaliers", "color": None, "record": "9-11", "x": 1}
                },
                "ruled_out": [{"game_id": GID, "name": "Hurt Guy"}, {"game_id": GID}, "bad"],
                "games": [
                    {
                        "game_id": GID,
                        "date": "2026-12-02T00:00Z",
                        "home": "Home Team",
                        "home_id": "5",
                        "away": "Away Team",
                        "away_id": "11",
                        "proj_home": 118.7,
                        "proj_away": 112.1,
                        "sd_margin": 14.6,
                        "lines": {"spread_home_close": -3.5, "total_close": 238.5},
                        "markets": [
                            {
                                "market": "moneyline",
                                "a": "Home Team",
                                "b": "Away Team",
                                "price_a": -161,
                                "price_b": 136,
                                "p_a": None,
                                "p_model_a": 0.67,
                                "pick": "Home Team",
                                "ev": 0.05,
                            }
                        ],
                        "script": {"summary": ["s"], "script": ["t"]},
                        "h2h": [{"date": "2025-01-01"}] * 8,
                    }
                ],
                "players": [
                    {
                        "player_id": "p1",
                        "game_id": GID,
                        "name": "A Player",
                        "team": "Home Team",
                        "team_id": "5",
                        "stats": {
                            "pts": {
                                "label": "Points",
                                "proj": 23.1,
                                "l5": float("nan"),
                                "offers": [offer],
                                "log": [[f"2026-11-0{i}", "BOS", 20 + i] for i in range(1, 10)] + [["x"]],
                            },
                            "reb": {"label": "Rebounds", "proj": 5.0, "offers": []},
                        },
                    },
                    {"player_id": "p2", "game_id": GID, "name": "No Lines", "stats": {"pts": {"offers": []}}},
                ],
            }
        ],
        "boards": {
            "value": [
                _pick(),
                _pick(),
                _pick(player_id="p3", ev=0.01),
                _pick(player_id="p4", ev=None),
                _pick(player_id="p5", side="under", ev=0.07, p=0.5, book="FanDuel"),
            ],
            "likely": [_pick(ev=None, p=0.66)],
            "game_edges": [
                {"league": "nba", "home": "H", "away": "A", "market": "moneyline", "ev": 0.1, "x": 1}
            ],
            "parlays": [{"name": "Safest", "p": 0.4, "price": 150, "legs": [_pick()]}],
            "proven": {"nba|pts": 0.05},
        },
        "potd": {"all": _pick(), "nba": "not a pick"},
        "results": {
            "overall": {"n": 10, "wins": 4, "losses": 6, "units": -2.4, "roi": -0.24},
            "plays": {"n": 20},
            "parlays": {"n": 3},
            "by_grade": {"A": {"n": 4}},
            "recent": [],
        },
        "backtest": {
            "updated": "2026-12-01",
            "games": {
                "nba|spread": {"n": 5000, "brier_market": 0.25, "brier_blend": 0.251, "bets": []},
                "nfl|total": {"n": 120},
                "bad": "x",
            },
            "props": {
                "nba": {
                    "n": 20000,
                    "brier_market": 0.25,
                    "brier_blend": 0.24,
                    "by_stat": {"pts": {}},
                    "bets": [{"min_ev": 0.02, "roi": 0.07, "roi_lo": 0.04}],
                },
                "nhl": {
                    "n": 9000,
                    "bets": [{"min_ev": 0.02, "roi": 0.03, "roi_lo": -0.01}],
                    "bets_pregame_only": [{"min_ev": 0.02, "roi": 0.01, "roi_lo": -0.03}],
                },
                "mlb": {
                    "n": 9000,
                    "brier_market": 0.25,
                    "brier_blend": 0.249,
                    "bets": [{"min_ev": 0.02, "roi": -0.02}],
                },
                "nfl": {"n": 4000, "assumed_prices": True},
            },
        },
    }


# ---------------------------------------------------------------- helpers
def test_compact_rounds_and_drops_nan() -> None:
    assert site.compact({"a": [1.234567, float("nan"), float("inf")], "b": (2.0,), "c": "x"}) == {
        "a": [1.2346, None, None],
        "b": [2.0],
        "c": "x",
    }


def test_read_json_missing_or_broken(tmp_path: Path) -> None:
    assert site.read_json(tmp_path / "nope.json") is None
    (tmp_path / "bad.json").write_text("{")
    assert site.read_json(tmp_path / "bad.json") is None


@pytest.mark.parametrize(
    ("start", "want"),
    [
        (None, None),
        ("2026-12-02T00:00Z", "2026-12-01"),
        (datetime(2026, 12, 2, 4, 59), "2026-12-01"),
        (datetime(2026, 12, 2, 5, 1, tzinfo=UTC), "2026-12-02"),
    ],
)
def test_et_day(start: Any, want: str | None) -> None:
    assert site.et_day(start) == want


def test_iso() -> None:
    assert site.iso(None) is None
    assert site.iso(datetime(2026, 1, 2, 3, 4, 5)) == "2026-01-02T03:04:05Z"


@pytest.mark.parametrize(
    ("ev", "p", "want"),
    [
        (0.12, 0.56, "?"),
        (0.061, 0.5, "?"),
        (0.06, 0.5, "A"),
        (0.03, 0.5, "A"),
        (0.02, 0.5, "B"),
        (0.01, 0.5, "C"),
        (None, 0.65, "A"),
        (float("nan"), 0.6, "B"),
        (None, 0.5, "C"),
    ],
)
def test_grade_of(ev: float | None, p: float, want: str) -> None:
    assert site.grade_of(ev, p) == want


def test_novig_pair() -> None:
    assert site.novig_pair(None, 100) is None
    two = site.novig_pair(-110, -110)
    assert two is not None and two[0] == pytest.approx(0.5)
    three = site.novig_pair(150, 200, 250)
    assert three is not None and sum(three) == pytest.approx(1)
    assert site.novig_pair(-110, 50) is None  # invalid American price


@pytest.mark.parametrize(
    ("entry", "want"),
    [
        ({"n": 10, "assumed_prices": True}, "assumed"),
        ({"n": 10}, "insufficient"),
        ({"n": 500, "bets": [{"min_ev": 0.02, "roi": 0.05, "roi_lo": 0.01}]}, "promising"),
        ({"n": 500, "bets": [{"min_ev": 0.02, "roi": 0.05, "roi_lo": -0.01}]}, "promising"),
        ({"n": 500, "brier_market": 0.25, "brier_blend": 0.24}, "calibrated"),
        ({"n": 500}, "no_edge"),
        # judged on bets priced before the game when the backtest has them, even if all bets look better
        (
            {
                "n": 500,
                "bets": [{"min_ev": 0.02, "roi": 0.05, "roi_lo": 0.01}],
                "bets_pregame_only": [{"min_ev": 0.02, "roi": -0.02, "roi_lo": -0.08}],
            },
            "no_edge",
        ),
    ],
)
def test_verdict(entry: dict[str, Any], want: str) -> None:
    assert site.verdict(entry)[0] == want


# ---------------------------------------------------------------- builders
def test_board_dedupes_filters_and_sorts() -> None:
    b = site.build_board(_slate())
    ids = [p["id"] for p in b["picks"]]
    assert ids == [f"nba:{GID}|p1|pts|over", f"nba:{GID}|p5|pts|under"]  # dup, low-EV and no-EV dropped
    p1 = b["picks"][0]
    assert p1["p_nv"] == 0.45 and p1["open_line"] == 19.5 and p1["grade"] == "?" and p1["day"] == "2026-12-01"
    assert b["picks"][1]["p_nv"] is None  # FanDuel has no offer
    assert set(b["potd"]) == {"all"} and b["likely"][0]["grade"] == "A"
    assert (
        b["game_edges"][0] == {k: b["game_edges"][0].get(k) for k in b["game_edges"][0]}
        and "x" not in b["game_edges"][0]
    )
    assert b["parlays"][0]["legs"][0]["player"] == "A Player" and b["proven"] == {"nba|pts": 0.05}


def test_under_pick_uses_other_side_of_market() -> None:
    s = _slate()
    offers = site._offer_index(s)
    pk = site.build_pick(_pick(side="under"), offers)
    assert pk["p_nv"] == pytest.approx(0.55)
    assert site.build_pick(_pick(line=21.5), offers)["p_nv"] is None  # line moved: no matching price


def test_props_keep_only_players_with_lines() -> None:
    props = site.build_props(_slate())["nba"]
    assert [p["player_id"] for p in props["players"]] == ["p1"]
    pts = props["players"][0]["stats"]["pts"]
    assert "junk" not in pts["offers"][0] and pts["log"][-1] == ["x", None, None]
    assert props["team_meta"]["5"] == {"abbr": "CLE", "short": "Cavaliers", "color": None, "record": "9-11"}


def test_v1_games() -> None:
    (g,) = site.build_v1_games(_slate())
    assert g["id"] == f"nba:{GID}" and g["modeled"] and g["win"] == {"home_model": 0.67, "home_market": None}
    assert g["ruled_out"] == ["Hurt Guy"] and len(g["h2h"]) == 6 and g["home"]["abbr"] == "CLE"
    assert g["away"]["abbr"] == "AWA"  # no team meta: first letters of the name


def test_store_games_merge_and_lines() -> None:
    store = _store()
    pro = site.store_games(store, NOW)
    assert len(pro) == 1
    g = pro[0]
    assert g["id"] == f"nba:{GID}" and not g["modeled"] and g["home"]["color"]
    assert {m["market"] for m in g["markets"]} == {"moneyline", "spread", "total"}
    assert 0 < g["win"]["home_market"] < 1
    merged = site.merge_games(
        site.build_v1_games(_slate()), pro + [dict(g, id="nba:other", start="2026-12-03")]
    )
    assert [m["id"] for m in merged] == [f"nba:{GID}", "nba:other"]
    first = merged[0]
    assert (
        first["modeled"] and first["home"]["color"] and first["win"]["home_market"] == g["win"]["home_market"]
    )
    lines = site.build_lines(store, [f"nba:{GID}"])[f"nba:{GID}"]
    spread = lines["markets"]["spread"]
    assert len(spread["series"]) == 2 and spread["move"] == pytest.approx(
        spread["series"][-1][1] - spread["open"]["line"]
    )
    assert any(f["market"] == "spread" for f in lines["flags"])
    assert "move" in lines["markets"]["moneyline"]
    assert site.build_lines(store, []) == {}
    store.close()


def test_health_and_record() -> None:
    h = site.build_health(_slate())
    assert {k: v["verdict"] for k, v in h["props"].items()} == {
        "nba": "promising",
        "nhl": "promising",
        "mlb": "calibrated",
        "nfl": "assumed",
    }
    assert (
        h["games"]["nba|spread"]["verdict"] == "no_edge"
        and h["games"]["nfl|total"]["verdict"] == "insufficient"
    )
    assert "bad" not in h["games"] and h["props"]["nba"]["by_stat"] == {"pts": {}}
    nhl = h["props"]["nhl"]
    assert (
        nhl["bets_basis"] == "pregame" and nhl["bets"][0]["roi"] == 0.01 and nhl["bets_all"][0]["roi"] == 0.03
    )
    assert h["props"]["nba"]["bets_basis"] == "all" and "bets_all" not in h["props"]["nba"]
    assert h["live"]["overall"]["units"] == -2.4
    r = site.build_record(_slate())
    assert r["overall"]["losses"] == 6 and "clv_beat" in r["definitions"]


# ---------------------------------------------------------------- end to end
def test_publish_writes_every_file(tmp_path: Path) -> None:
    legacy = tmp_path / "web"
    legacy.mkdir()
    (legacy / "slate.json").write_text(json.dumps(_slate()))
    (legacy / "kalshi.json").write_text(
        json.dumps(
            {
                "generated": "g",
                "calibration": {},
                "markets": [
                    {
                        "ticker": "T",
                        "league": "nba",
                        "stat": "pts",
                        "player": "A Player",
                        "line": 20.5,
                        "bid": 0.4,
                        "ask": 0.45,
                        "extra": 1,
                    }
                ],
            }
        )
    )
    out = tmp_path / "out"
    sizes = site.publish(out, legacy, _store(), NOW)
    assert set(sizes) == {
        "meta.json",
        "slate.json",
        "props/nba.json",
        "record.json",
        "health.json",
        "lines.json",
        "kalshi.json",
    }
    meta = json.loads((out / "meta.json").read_text())
    nba = next(x for x in meta["leagues"] if x["key"] == "nba")
    assert nba == {
        "key": "nba",
        "name": "NBA",
        "games": 1,
        "picks": 2,
        "modeled": True,
        "status": "projected",
    }
    assert meta["model"]["name"] == "Patel Picks v1"
    assert "extra" not in json.loads((out / "kalshi.json").read_text())["markets"][0]


def test_publish_without_inputs(tmp_path: Path) -> None:
    sizes = site.publish(tmp_path, None, None, NOW)
    assert set(sizes) == {"meta.json", "slate.json"}
    assert json.loads((tmp_path / "slate.json").read_text())["picks"] == []


def test_cli_publish(tmp_path: Path) -> None:
    legacy = tmp_path / "web"
    legacy.mkdir()
    (legacy / "slate.json").write_text(json.dumps(_slate()))
    db = tmp_path / "pp.duckdb"
    assert main(["--db", str(db), "publish", "--out", str(tmp_path / "a"), "--legacy", str(legacy)]) == 0
    Store(db).close()  # now the database exists
    assert main(["--db", str(db), "publish", "--out", str(tmp_path / "b"), "--legacy", str(legacy)]) == 0
    assert (tmp_path / "b" / "lines.json").exists()
