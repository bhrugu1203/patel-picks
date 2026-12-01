# Changelog

All notable changes to Patel Picks Pro. Dates are US Eastern.

## [Unreleased]

### Phase 0: Foundation (2026-12-01)

Added
- `PLAN.md`: architecture, data sources (each endpoint tested 2026-12-01), schema, models per sport,
  free-tier limits and roadmap. Design mockup in `docs/design/mockup.html`.
- `pp/` Python package (Python 3.12, `pyproject.toml`).
- Odds math (`pp/core`): American/decimal/probability conversions, parlay pricing, overround; vig removal
  by multiplicative, additive, power and Shin methods; EV with pushes; edge; CLV by price and by line;
  fractional Kelly with a max-bet cap; flat units. 69 tests including randomized property tests;
  100% line and branch coverage, enforced in CI.
- Shared HTTP client: on-disk cache (binary-safe), per-host rate limits, retries with backoff and
  `Retry-After`, stale-copy fallback flagged as stale, secrets redacted from logs and cache keys.
- Odds API credit manager: daily allowance from the real remaining balance, 10% reserve, high-priority
  allowance, every call logged to `credit_log`. Budget-aware Odds API client limited to PA books.
- DuckDB store with versioned migrations and the full schema; `markets_latest` view; pipeline-run log
  that records failures too.
- ESPN source for all 8 leagues: games, teams and open + current game lines as odds snapshots.
- CLI: `python -m pp ingest` and `python -m pp status`; `.env` loading for local runs.
- CI: lint, format, strict mypy, tests (95% overall coverage floor, 100% for odds math).
- Scheduled workflow `pro-ingest.yml` to start building free line-movement history.

Verified
- Live smoke run 2026-12-01: 83 games (NBA 8, NCAAB 66, NHL 9) and 788 DraftKings odds rows stored in
  2.1 s with no failures. No other league had games that day.
