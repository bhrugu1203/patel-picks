"""ESPN scoreboard parsing and ingest (offline, using a saved real response)."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

import pytest

from pp import log as pplog
from pp.cli import main
from pp.data.http import HttpClient
from pp.data.store import Store
from pp.sources import espn
from tests.pp.test_http import Clock, FakeResponse, FakeSession

FIX = json.loads((Path(__file__).parent / "fixtures" / "espn_nba_scoreboard.json").read_text())


@pytest.mark.parametrize(
    ("raw", "want"),
    [
        ("-161", -161.0),
        ("+136", 136.0),
        ("EVEN", 100.0),
        (-110, -110.0),
        (None, None),
        ("OFF", None),
        ("50", None),
        (5, None),
    ],
)
def test_parse_american(raw: object, want: float | None) -> None:
    assert espn.parse_american(raw) == want


@pytest.mark.parametrize(
    ("raw", "want"),
    [
        ("-3.5", -3.5),
        ("+3.5", 3.5),
        ("o238.5", 238.5),
        ("u238.5", 238.5),
        ("PK", 0.0),
        (None, None),
        ("n/a", None),
    ],
)
def test_parse_line(raw: object, want: float | None) -> None:
    assert espn.parse_line(raw) == want


def test_parse_real_scoreboard() -> None:
    games, game_rows, teams, odds = espn.parse_scoreboard("nba", FIX)
    assert len(games) == 1 and games[0].game_id.startswith("nba:")
    assert games[0].status == "scheduled" and games[0].home_score is None
    assert len(teams) == 2
    markets = {(o["market"], o["side"], o["is_open"]) for o in odds}
    for m, sides in (
        ("moneyline", ("home", "away")),
        ("spread", ("home", "away")),
        ("total", ("over", "under")),
    ):
        for s in sides:
            assert (m, s, True) in markets and (m, s, False) in markets
    spreads = {o["side"]: o["line"] for o in odds if o["market"] == "spread" and not o["is_open"]}
    assert spreads["home"] == -spreads["away"]  # the two sides of a spread mirror each other
    assert all(o["book"] == "draftkings" for o in odds)


def test_skips_incomplete_events_and_handles_old_odds_layout() -> None:
    ev = json.loads(json.dumps(FIX["events"][0]))
    comp = ev["competitions"][0]
    comp["status"] = {"type": {"state": "post"}}
    for c in comp["competitors"]:
        c["score"] = "101"
    comp["odds"] = [
        {
            "provider": {"name": "DraftKings"},
            "homeTeamOdds": {"moneyLine": -150},
            "awayTeamOdds": {"moneyLine": 130},
        },
        {"provider": None},
        None,
    ]
    broken = {"id": "x", "date": ev["date"], "competitions": [{"competitors": []}]}
    games, _, _, odds = espn.parse_scoreboard("nba", {"events": [ev, broken]})
    assert len(games) == 1 and games[0].status == "final" and games[0].home_score == 101
    assert sorted(o["price_american"] for o in odds) == [-150, 130]


def test_ingest_writes_rows(tmp_path: Path) -> None:
    sess, clock = FakeSession([FakeResponse(200, json.dumps(FIX).encode())]), Clock()
    http = HttpClient(cache_dir=tmp_path, session=sess, clock=clock.now, sleep=clock.sleep)  # type: ignore[arg-type]
    store = Store(":memory:")
    res = espn.ingest_scoreboard(store, http, "nba", date(2026, 12, 1))
    assert (
        res.rows_written["games"] == 1 and store.count("odds_snapshots") == res.rows_written["odds_snapshots"]
    )
    assert sess.calls[0]["params"]["dates"] == "20261201"


def test_cli_ingest_and_status(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def fake_scoreboard(http: HttpClient, league: str, day: date, ttl: float = 120) -> dict[str, object]:
        if league == "nhl":
            from pp.data.http import FetchError

            raise FetchError("down")
        return FIX if league == "nba" else {"events": []}

    monkeypatch.setattr(espn, "scoreboard", fake_scoreboard)
    db = str(tmp_path / "t.duckdb")
    assert main(["--db", db, "ingest", "--date", "2026-12-01", "--league", "nba", "--league", "nhl"]) == 0
    assert main(["--db", db, "ingest", "--date", "2026-12-01", "--league", "nhl"]) == 1  # everything failed
    assert main(["--db", db, "status"]) == 0
    out = capsys.readouterr().out
    assert "nba" in out and "odds api credits: 500 left" in out
    pplog.setup()  # second call is a no-op
