"""DuckDB storage: schema, migrations, upserts, append-only logs and pipeline-run records.

The database file (default ``data/pp.duckdb``) is restored from the GitHub Actions cache on each run
and backed up nightly to a GitHub Release. Columns ending in ``_json`` hold JSON text.
"""

from __future__ import annotations

import json
import time
import uuid
from collections.abc import Iterator, Mapping, Sequence
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import duckdb

from pp.log import get as get_logger

log = get_logger("pp.store")

DEFAULT_PATH = Path("data/pp.duckdb")

# Each migration runs once, in order. Never edit a shipped migration; add a new one.
MIGRATIONS: list[str] = [
    # 1: initial schema (PLAN.md section 4)
    """
    CREATE TABLE leagues (league VARCHAR PRIMARY KEY, sport VARCHAR NOT NULL, calendar_json VARCHAR);
    CREATE TABLE teams (
        league VARCHAR, team_id VARCHAR, abbr VARCHAR, name VARCHAR, venue_id VARCHAR,
        lat DOUBLE, lon DOUBLE, dome BOOLEAN, updated_at TIMESTAMPTZ,
        PRIMARY KEY (league, team_id));
    CREATE TABLE players (
        league VARCHAR, player_id VARCHAR, name VARCHAR, team_id VARCHAR, position VARCHAR,
        status VARCHAR, updated_at TIMESTAMPTZ, PRIMARY KEY (league, player_id));
    CREATE TABLE games (
        game_id VARCHAR PRIMARY KEY, league VARCHAR NOT NULL, season INTEGER, start_utc TIMESTAMPTZ,
        home_id VARCHAR, away_id VARCHAR, venue_id VARCHAR, status VARCHAR,
        home_score INTEGER, away_score INTEGER, neutral BOOLEAN, indoor BOOLEAN, weather_json VARCHAR,
        updated_at TIMESTAMPTZ);
    CREATE INDEX games_league_start ON games (league, start_utc);
    CREATE TABLE box_player (
        game_id VARCHAR, player_id VARCHAR, team_id VARCHAR, minutes DOUBLE, stats_json VARCHAR,
        PRIMARY KEY (game_id, player_id));
    CREATE TABLE box_team (
        game_id VARCHAR, team_id VARCHAR, stats_json VARCHAR, PRIMARY KEY (game_id, team_id));
    CREATE TABLE injuries (
        league VARCHAR, player_id VARCHAR, status VARCHAR, detail VARCHAR, reported_at TIMESTAMPTZ,
        source VARCHAR, captured_at TIMESTAMPTZ);
    CREATE TABLE lineups (
        game_id VARCHAR, team_id VARCHAR, player_id VARCHAR, slot VARCHAR, confirmed BOOLEAN,
        captured_at TIMESTAMPTZ);
    CREATE SEQUENCE seq_snap;
    CREATE TABLE odds_snapshots (
        snap_id BIGINT DEFAULT nextval('seq_snap') PRIMARY KEY, captured_at TIMESTAMPTZ NOT NULL,
        source VARCHAR NOT NULL, book VARCHAR NOT NULL, game_id VARCHAR NOT NULL, market VARCHAR NOT NULL,
        player_id VARCHAR, side VARCHAR NOT NULL, line DOUBLE, price_american DOUBLE,
        is_open BOOLEAN DEFAULT FALSE, is_close BOOLEAN DEFAULT FALSE);
    CREATE INDEX odds_game_market ON odds_snapshots (game_id, market);
    CREATE VIEW markets_latest AS
        SELECT * EXCLUDE (rn) FROM (
            SELECT *, row_number() OVER (
                PARTITION BY book, game_id, market, coalesce(player_id, ''), side, is_open
                ORDER BY captured_at DESC, snap_id DESC) AS rn
            FROM odds_snapshots) WHERE rn = 1;
    CREATE TABLE ratings (
        league VARCHAR, team_id VARCHAR, as_of DATE, elo DOUBLE, off_rtg DOUBLE, def_rtg DOUBLE,
        pace DOUBLE, extra_json VARCHAR, PRIMARY KEY (league, team_id, as_of));
    CREATE TABLE projections (
        run_id VARCHAR, game_id VARCHAR, player_id VARCHAR, market VARCHAR, mean DOUBLE, median DOUBLE,
        sd DOUBLE, dist_json VARCHAR, model_version VARCHAR, created_at TIMESTAMPTZ);
    CREATE TABLE sim_runs (
        run_id VARCHAR PRIMARY KEY, game_id VARCHAR, n_sims INTEGER, model_version VARCHAR,
        created_at TIMESTAMPTZ, summary_json VARCHAR);
    CREATE TABLE picks (
        pick_id VARCHAR PRIMARY KEY, created_at TIMESTAMPTZ, game_id VARCHAR, market VARCHAR,
        player_id VARCHAR, side VARCHAR, line DOUBLE, book VARCHAR, price DOUBLE, model_p DOUBLE,
        market_p_novig DOUBLE, blended_p DOUBLE, edge DOUBLE, ev DOUBLE, kelly_frac DOUBLE,
        stake_u DOUBLE, tier VARCHAR, why_json VARCHAR, model_version VARCHAR, posted BOOLEAN);
    CREATE TABLE results (
        pick_id VARCHAR PRIMARY KEY, graded_at TIMESTAMPTZ, outcome VARCHAR, close_line DOUBLE,
        close_price DOUBLE, close_novig_p DOUBLE, clv_pct DOUBLE, profit_u DOUBLE);
    CREATE TABLE credit_log (
        ts TIMESTAMPTZ NOT NULL, provider VARCHAR NOT NULL, endpoint VARCHAR, cost INTEGER,
        remaining INTEGER, used INTEGER);
    CREATE TABLE pipeline_runs (
        run_id VARCHAR PRIMARY KEY, job VARCHAR, started_at TIMESTAMPTZ, finished_at TIMESTAMPTZ,
        status VARCHAR, log_url VARCHAR, counts_json VARCHAR, error VARCHAR);
    CREATE TABLE model_registry (
        version VARCHAR PRIMARY KEY, league VARCHAR, market VARCHAR, trained_through DATE,
        metrics_json VARCHAR, gate_passed BOOLEAN, artifact_url VARCHAR, created_at TIMESTAMPTZ);
    """,
    # 2: team display fields for the site (colour, short name, current record)
    """
    ALTER TABLE teams ADD COLUMN short VARCHAR;
    ALTER TABLE teams ADD COLUMN color VARCHAR;
    ALTER TABLE teams ADD COLUMN record VARCHAR;
    """,
]


def utcnow() -> datetime:
    """Timezone-aware current time in UTC."""
    return datetime.now(UTC)


class Store:
    """Thin wrapper around a DuckDB connection."""

    def __init__(self, path: Path | str = DEFAULT_PATH) -> None:
        self.path = Path(path) if str(path) != ":memory:" else path
        if isinstance(self.path, Path):
            self.path.parent.mkdir(parents=True, exist_ok=True)
        self.con = duckdb.connect(str(path))
        self.con.execute("SET TimeZone = 'UTC'")
        self.migrate()

    def close(self) -> None:
        """Close the connection."""
        self.con.close()

    # ---------------------------------------------------------------- schema
    def schema_version(self) -> int:
        """Number of migrations applied."""
        self.con.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version INTEGER PRIMARY KEY, applied_at TIMESTAMPTZ)"
        )
        row = self.con.execute("SELECT coalesce(max(version), 0) FROM schema_migrations").fetchone()
        return int(row[0]) if row else 0

    def migrate(self) -> int:
        """Apply pending migrations. Returns the new schema version."""
        current = self.schema_version()
        for version, sql in enumerate(MIGRATIONS, start=1):
            if version <= current:
                continue
            self.con.execute("BEGIN")
            try:
                self.con.execute(sql)
                self.con.execute("INSERT INTO schema_migrations VALUES (?, ?)", [version, utcnow()])
                self.con.execute("COMMIT")
            except Exception:
                self.con.execute("ROLLBACK")
                raise
            log.info("applied migration %d", version)
        return len(MIGRATIONS)

    # ---------------------------------------------------------------- writes
    @staticmethod
    def _cols(rows: Sequence[Mapping[str, Any]]) -> list[str]:
        cols = list(rows[0].keys())
        for r in rows:
            if list(r.keys()) != cols:
                raise ValueError("All rows must have the same columns in the same order")
        return cols

    @staticmethod
    def _value(v: Any) -> Any:
        return json.dumps(v, separators=(",", ":"), sort_keys=True) if isinstance(v, dict | list) else v

    def upsert(self, table: str, rows: Sequence[Mapping[str, Any]]) -> int:
        """Insert rows, replacing any existing row with the same primary key. Returns rows written."""
        if not rows:
            return 0
        cols = self._cols(rows)
        sql = f"INSERT OR REPLACE INTO {table} ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})"
        self.con.executemany(sql, [[self._value(r[c]) for c in cols] for r in rows])
        return len(rows)

    def append(self, table: str, rows: Sequence[Mapping[str, Any]]) -> int:
        """Insert rows into an append-only table. Returns rows written."""
        if not rows:
            return 0
        cols = self._cols(rows)
        sql = f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})"
        self.con.executemany(sql, [[self._value(r[c]) for c in cols] for r in rows])
        return len(rows)

    # ---------------------------------------------------------------- reads
    def query(self, sql: str, params: Sequence[Any] | None = None) -> list[dict[str, Any]]:
        """Run a query and return rows as dicts."""
        cur = self.con.execute(sql, list(params or []))
        names = [d[0] for d in cur.description or []]
        return [dict(zip(names, row, strict=True)) for row in cur.fetchall()]

    def count(self, table: str) -> int:
        """Row count of ``table``."""
        row = self.con.execute(f"SELECT count(*) FROM {table}").fetchone()
        return int(row[0]) if row else 0

    # ---------------------------------------------------------------- runs
    @contextmanager
    def pipeline_run(self, job: str, log_url: str | None = None) -> Iterator[dict[str, int]]:
        """Record a pipeline run. Yields a dict the job fills with counts (e.g. ``{"games": 12}``).

        The run is saved as ``ok`` or ``error`` (with the message) even if the job raises.
        """
        run_id = uuid.uuid4().hex[:12]
        started = utcnow()
        counts: dict[str, int] = {}
        t0 = time.monotonic()
        self.upsert(
            "pipeline_runs",
            [
                {
                    "run_id": run_id,
                    "job": job,
                    "started_at": started,
                    "finished_at": None,
                    "status": "running",
                    "log_url": log_url,
                    "counts_json": None,
                    "error": None,
                }
            ],
        )
        log.info("run %s start: %s", run_id, job)
        status, error = "ok", None
        try:
            yield counts
        except BaseException as exc:
            status, error = "error", f"{type(exc).__name__}: {exc}"
            raise
        finally:
            self.upsert(
                "pipeline_runs",
                [
                    {
                        "run_id": run_id,
                        "job": job,
                        "started_at": started,
                        "finished_at": utcnow(),
                        "status": status,
                        "log_url": log_url,
                        "counts_json": counts,
                        "error": error,
                    }
                ],
            )
            log.info("run %s %s: %s in %.1fs %s", run_id, status, job, time.monotonic() - t0, counts)
