"""Command line: ``python -m pp <command>``.

Commands
--------
ingest   Download schedules, scores and free ESPN odds for one or more leagues and days.
status   Show what is in the database: row counts, recent runs and Odds API credits.
"""

from __future__ import annotations

import argparse
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from pp import log as pplog
from pp.config import load_dotenv
from pp.data.budget import CreditBudget
from pp.data.http import FetchError, HttpClient
from pp.data.store import DEFAULT_PATH, Store
from pp.publish import site
from pp.sources import espn
from pp.sports.base import LEAGUES, League

ET = ZoneInfo("America/New_York")
log = pplog.get("pp.cli")


def today_et() -> date:
    """Today's date in US Eastern time (game days are Eastern dates)."""
    return datetime.now(ET).date()


def _run_url() -> str | None:
    if os.environ.get("GITHUB_RUN_ID"):
        return (
            f"{os.environ.get('GITHUB_SERVER_URL', 'https://github.com')}/"
            f"{os.environ.get('GITHUB_REPOSITORY', '')}/actions/runs/{os.environ['GITHUB_RUN_ID']}"
        )
    return None


def cmd_ingest(args: argparse.Namespace) -> int:
    leagues: list[League] = args.league or list(LEAGUES)
    start = date.fromisoformat(args.date) if args.date else today_et()
    days = [start + timedelta(days=i) for i in range(args.days)]
    store, http = Store(args.db), HttpClient()
    failures = 0
    with store.pipeline_run("ingest", _run_url()) as counts:
        for league in leagues:
            for day in days:
                try:
                    res = espn.ingest_scoreboard(store, http, league, day)
                except FetchError as exc:  # one league failing never blanks the others
                    failures += 1
                    log.error("%s %s failed: %s", league, day, exc)
                    continue
                except Exception:  # an unexpected response shape: log it, keep the other leagues going
                    failures += 1
                    log.exception("%s %s: could not parse the response", league, day)
                    continue
                for k, v in res.rows_written.items():
                    counts[k] = counts.get(k, 0) + v
        counts["failures"] = failures
    store.close()
    return 1 if failures and failures == len(leagues) * len(days) else 0


def cmd_status(args: argparse.Namespace) -> int:
    store = Store(args.db)
    print(f"database: {args.db} (schema v{store.schema_version()})")
    for t in ("games", "teams", "odds_snapshots", "picks", "credit_log", "pipeline_runs"):
        print(f"  {t:<16}{store.count(t):>10,}")
    print("games by league (UTC dates):")
    for r in store.query(
        "SELECT league, count(*) n, min(start_utc)::DATE first, max(start_utc)::DATE last "
        "FROM games GROUP BY 1 ORDER BY 1"
    ):
        print(f"  {r['league']:<6}{r['n']:>6}  {r['first']} → {r['last']}")
    print("recent runs:")
    for r in store.query(
        "SELECT job, status, started_at, counts_json FROM pipeline_runs ORDER BY started_at DESC LIMIT 5"
    ):
        print(f"  {r['started_at']:%Y-%m-%d %H:%M}Z  {r['job']:<8}{r['status']:<7}{r['counts_json']}")
    b = CreditBudget(store)
    print(
        f"odds api credits: {b.remaining()} left this month, {b.spent_today()} spent today, "
        f"today's allowance {b.allowance_today():.1f}"
    )
    store.close()
    return 0


def cmd_publish(args: argparse.Namespace) -> int:
    legacy = Path(args.legacy) if args.legacy else None
    store = Store(args.db) if Path(args.db).exists() else None
    if store is None:
        log.warning("no database at %s; publishing without Pro data", args.db)
    sizes = site.publish(Path(args.out), legacy, store)
    if store:
        store.close()
    return 0 if sizes else 1


def main(argv: list[str] | None = None) -> int:
    """Entry point."""
    load_dotenv()
    pplog.setup()
    p = argparse.ArgumentParser(prog="python -m pp", description="Patel Picks Pro pipeline")
    p.add_argument("--db", default=str(DEFAULT_PATH), help="DuckDB file (default data/pp.duckdb)")
    sub = p.add_subparsers(dest="cmd", required=True)
    pi = sub.add_parser("ingest", help="schedules, scores and free ESPN odds")
    pi.add_argument("--league", action="append", choices=LEAGUES, help="repeatable; default all")
    pi.add_argument("--date", help="YYYY-MM-DD (US Eastern); default today")
    pi.add_argument("--days", type=int, default=1, help="number of days from --date (default 1)")
    pi.set_defaults(func=cmd_ingest)
    pp_ = sub.add_parser("publish", help="build the website's JSON data files")
    pp_.add_argument("--out", default="app/public/data", help="output folder (default app/public/data)")
    pp_.add_argument("--legacy", default="web", help="folder with the v1 board's slate/stats/kalshi JSON")
    pp_.set_defaults(func=cmd_publish)
    ps = sub.add_parser("status", help="what is in the database")
    ps.set_defaults(func=cmd_status)
    args = p.parse_args(argv)
    return int(args.func(args))
