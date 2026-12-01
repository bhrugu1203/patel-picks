# Changelog

All notable changes to Patel Picks Pro. Dates are US Eastern.

## [Unreleased]

### Phase 1: The new site (2026-12-01)

Added
- `app/`: the new website and installable phone app (Vite, React, TypeScript, Tailwind, Recharts). Pages:
  Today's Slate, Prop Explorer, Player, Game Simulations, Game, Line Movement, Parlay Builder, Track Record,
  Bankroll, Model Health, Pick Cards and Settings. Dark and light mode, keyboard search (⌘K), mobile tab bar.
- `python -m pp publish`: builds small JSON files for the site from the v1 board and the Pro database
  (≈3.9 MB in total, split per league instead of one 12 MB file).
- Bankroll tracker stored in the browser: CLV against the no-vig close, drawdown and streaks, CSV
  import/export, and a Monte Carlo variance simulator.
- Responsible gambling: daily and weekly loss limits that hide picks, a take-a-break timer that cannot be
  shortened, 1-800-GAMBLER on every page and every share card.
- Model Health page: an honest verdict for every backtest (edge, promising, calibrated, no edge, too little
  data, assumed prices), plus the live record next to it.
- Parlay Builder "Bigger payouts": RISKY (4 legs), LONGSHOT (5), MOONSHOT (6) and LOTTO (4 plus-money legs),
  every leg still positive EV by the model, with "about 1 in N" odds and a $10 payout on each card.
- `scripts/add-key.sh`: add an API key in one step (checks it, saves the GitHub secret and local `.env`).
- Teams and records from ESPN (team colours, short names) for team badges; no logos are used.
- Tests for the publisher (98% total coverage) and unit tests for the site's odds math and bet tracker;
  CI now lints, tests and builds the app.

Changed
- `update.yml` now also runs the Pro ingest, publishes the site data, builds `app/` and deploys it. The
  original board moves to `/classic/` (its parlay app to `/classic/parlay/`, with a redirect from `/parlay/`).
  `pro-ingest.yml` is folded into it and removed.
- Python 3.12 for every workflow.

Fixed
- ESPN sometimes sends `null` odds entries; they crashed the whole ingest. They are now skipped, and one
  league failing no longer stops the others.

Honest status
- The site shows v1 picks. Live v1 best bets: 574–531, −18.6 units (−1.7% ROI), though 58.7% beat the
  closing line. All priced plays: −296.5 units (−4.1%). Parlays: −152.6 units (−16.2%).
- Backtests: NBA props show an edge; NHL props are promising; MLB props are calibrated but not profitable;
  the NFL props backtest used assumed prices, so it proves nothing; game lines show no edge.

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
