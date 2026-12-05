"""DuckDB store: migrations, upserts, appends, latest-odds view and run records."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from pp.data.store import MIGRATIONS, Store


@pytest.fixture
def store() -> Store:
    return Store(":memory:")


def test_migrate_is_idempotent(tmp_path: Path) -> None:
    s = Store(tmp_path / "x" / "pp.duckdb")
    assert s.schema_version() == len(MIGRATIONS)
    s.close()
    s2 = Store(tmp_path / "x" / "pp.duckdb")  # reopening applies nothing new
    assert s2.migrate() == len(MIGRATIONS)
    assert s2.count("schema_migrations") == len(MIGRATIONS)


def test_bad_migration_rolls_back(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("pp.data.store.MIGRATIONS", [*MIGRATIONS, "CREATE TABLE ok_t (a INT); SELECT nope;"])
    with pytest.raises(Exception, match="nope"):
        Store(":memory:")


def test_upsert_replaces_by_primary_key(store: Store) -> None:
    row = {"game_id": "1", "league": "nba", "status": "pre", "home_score": None}
    assert store.upsert("games", [row]) == 1
    store.upsert("games", [{**row, "status": "final", "home_score": 101}])
    assert store.query("SELECT status, home_score FROM games") == [{"status": "final", "home_score": 101}]
    assert store.upsert("games", []) == 0


def test_rows_must_share_columns(store: Store) -> None:
    with pytest.raises(ValueError):
        store.append(
            "credit_log", [{"ts": datetime.now(UTC), "provider": "x"}, {"provider": "x", "ts": None}]
        )


def test_dict_values_are_stored_as_json(store: Store) -> None:
    store.upsert("box_team", [{"game_id": "1", "team_id": "a", "stats_json": {"pts": 100, "reb": 40}}])
    raw = store.query("SELECT stats_json FROM box_team")[0]["stats_json"]
    assert json.loads(raw) == {"pts": 100, "reb": 40}


def test_markets_latest_picks_newest_snapshot(store: Store) -> None:
    t0 = datetime(2026, 12, 1, 12, tzinfo=UTC)
    base = {
        "source": "espn",
        "book": "draftkings",
        "game_id": "g",
        "market": "total",
        "player_id": None,
        "side": "over",
        "line": 220.5,
    }
    store.append(
        "odds_snapshots",
        [
            {**base, "captured_at": t0, "price_american": -110, "is_open": True},
            {**base, "captured_at": t0, "price_american": -112, "is_open": False},
            {**base, "captured_at": t0 + timedelta(hours=1), "price_american": -120, "is_open": False},
        ],
    )
    rows = store.query("SELECT price_american, is_open FROM markets_latest ORDER BY is_open")
    assert rows == [{"price_american": -120, "is_open": False}, {"price_american": -110, "is_open": True}]


def test_pipeline_run_records_success_and_failure(store: Store) -> None:
    with store.pipeline_run("ok-job") as counts:
        counts["games"] = 3
    with pytest.raises(RuntimeError), store.pipeline_run("bad-job"):
        raise RuntimeError("boom")
    runs = {r["job"]: r for r in store.query("SELECT job, status, counts_json, error FROM pipeline_runs")}
    assert runs["ok-job"]["status"] == "ok" and json.loads(runs["ok-job"]["counts_json"]) == {"games": 3}
    assert runs["bad-job"]["status"] == "error" and "boom" in runs["bad-job"]["error"]
