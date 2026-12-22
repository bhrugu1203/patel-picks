# Changelog

All notable changes to Patel Picks Pro. Dates are US Eastern.

## [Unreleased]

- Added NBA, NHL and NFL Model Lab comparisons with separate historical and forward results.
- Separated ticket legs from singles, restricted recording to pregame schedules and tightened book matching. Each new posted parlay leg must have modeled EV above zero and at most 6% at the ticket book.
- Required independent evidence before model promotion. No challenger qualified.

### Model audit (2026-12-01)

Found from the live record (7,317 graded priced plays, Nov 10 - Dec 1) and a re-run of every backtest.

Fixed
- **Backtest hindsight leak.** The "teammates missing" feature was built from who actually played, so the
  backtest knew about late scratches the live model can't. It now counts only absences known before tip-off
  (missed the team's previous game too). NBA props at 2%+ EV drop from +5.3% to about +1% ROI, with a
  range that includes zero. That is much closer to the live result. Calibration is refit on the honest data: the NBA weight on the model
  falls from 0.36 to 0.15 and the rebounds over-lean disappears. Honest numbers for every league are in PLAN.md 12a.
- **Forced overs.** The plays lists showed as many overs as unders in every league, which filled the over
  column with bets the model priced below zero (-166u live). Plays now need positive EV, with no forced balance.
- **Edges that are too big.** Best bets above 6% EV lost in both halves of the season (-5.8%, -12.0%) while
  0-6% won in both (+3.5%, +15.6%). Picks more than 6% from the market no longer become best bets, plays or
  the play of the day. They stay visible, graded `?` ("check the news").

Changed
- Grades: A is 3-6% EV, B 1.5-3%, C below that, `?` above 6%. The old scale gave A and A+ to the band that
  lost most. Track Record "by grade" regrades history on the new scale.
- Parlays. Posted record by type: Safest 2-leg +17.2% (hit 49% vs 45% predicted), Value 2-leg -9.7%,
  Value 3-leg -30.7% (hit 10% vs 18% predicted), Longshot 4-leg -34.6% (6% vs 10%). The value tiers filled
  up on the overconfident high-EV legs. Now every leg must be 0-6% EV (Safest: not worse than -1%), value
  parlays draw from the positive-EV plays instead of the empty best-bet sheet, and no parlay below 0% EV is
  posted or shown: the builder used to fall back to a losing ticket when nothing qualified. Parlay Builder
  shows the record by type with predicted vs actual hit rates.
- Best-bet gate ignores backtests run on assumed -110 prices. With the honest backtest no league passes the
  gate right now, so there are no "best bets" until one does. Positive-EV plays, the play of the day and
  the pick list still run.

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
