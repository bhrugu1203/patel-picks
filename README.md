# Patel Picks

Open **Model Lab** at `#/lab` to compare NBA, NHL and NFL forecasts. Replay a graded database copy with `python -m edge.lab --db /path/to/copy.db`. This writes `app/public/data/lab.json` without fetching odds or changing the database. The scheduled refresh uses `--capture web/slate.json` to save pregame predictions in an Actions cache. Cache expiry can leave gaps. Historical results are exploratory and never substitute for missing forward predictions. See PLAN §12a for the audit.

> **Patel Picks Pro** is a free, all-sports rebuild: one shared framework (ingest → features → simulate →
> price → compare to market) with a plug-in per league, a professional React dashboard (`app/`), and
> walk-forward backtests that every market must pass before it can post picks. See [PLAN.md](PLAN.md) for
> the plan and [CHANGELOG.md](CHANGELOG.md) for progress.
>
> **Today the site shows the v1 model's projections and picks** (labelled "Patel Picks v1") inside the new
> dashboard, plus market-only numbers for leagues v1 does not cover. The original board is still served
> at `/classic/`. The v1 best-bet record is currently losing money; the site shows that on the Slate,
> Track Record and Model Health pages.

## Patel Picks Pro: setup

Everything is free: no paid APIs, hosting or credit card.

```bash
# Python 3.12+
python3.12 -m venv .venv
.venv/bin/pip install -e ".[dev]"
cp .env.example .env                       # optional locally: add your free ODDS_API_KEY / CFBD_API_KEY

.venv/bin/python -m pp ingest              # today's schedules, scores and free ESPN odds, all 8 leagues
.venv/bin/python -m pp ingest --league nba --date 2026-12-01 --days 3
.venv/bin/python -m pp status              # what's in data/pp.duckdb, recent runs, Odds API credits left
```

Website (`app/`, Vite + React + TypeScript + Tailwind):

```bash
.venv/bin/python -m pp publish --legacy web   # writes app/public/data/*.json from web/slate.json + the DB
cd app && npm install && npm run dev           # http://localhost:5173
npm test && npm run build                      # unit tests, type check, production build in app/dist
bash scripts/assemble.sh                       # adds the classic board (/classic/) and the /parlay/ redirect
```

Pages: Today's Slate, Prop Explorer, Player, Game Simulations, Game, Line Movement, Parlay Builder,
Track Record, Bankroll (your own bet log with CLV, CSV import/export, variance simulator, stored only in
your browser), Model Health, Pick Cards (1080×1080 and 1080×1920 PNGs) and Settings (odds format,
EV threshold, Kelly fraction and cap, loss limits, take a break). Dark and light mode; installable on a phone.

Checks (the same ones CI runs on every pull request):

```bash
.venv/bin/ruff check pp tests/pp && .venv/bin/ruff format --check pp tests/pp
.venv/bin/mypy pp
.venv/bin/pytest --cov=pp
```

**Adding a key** (one command; checks the key works, saves it as a GitHub secret and in your local `.env`):

```bash
bash scripts/add-key.sh          # The Odds API
bash scripts/add-key.sh cfbd     # CollegeFootballData
```

**Keys** go in GitHub → Settings → Secrets and variables → Actions, never in the repo:
`ODDS_API_KEY` (https://the-odds-api.com, 500 free credits a month) and `CFBD_API_KEY`
(https://collegefootballdata.com/key). The credit manager (`pp/data/budget.py`) spreads Odds API credits
evenly over the month, keeps a 10% reserve, and refuses any call that would go over.

**Layout so far:**

| Path | What it does |
|---|---|
| `pp/core/` | Odds math: conversions, vig removal (multiplicative, additive, power, Shin), EV, CLV, Kelly. 100% test coverage. |
| `pp/data/http.py` | Shared HTTP client: disk cache, per-host rate limits, retries, stale fallback, secret redaction |
| `pp/data/budget.py` | Odds API credit manager |
| `pp/data/store.py` | DuckDB schema and migrations, upserts, append-only odds snapshots, pipeline-run log |
| `pp/sources/` | `espn.py` (all leagues, free odds), `odds_api.py` (budgeted multi-book odds) |
| `pp/sports/base.py` | The interface every league module implements |
| `pp/publish/site.py` | Builds the website's JSON files (slate, props, record, model health, line history, Kalshi) |
| `app/` | The website and phone app |
| `.github/workflows/update.yml` | Every 30 min: v1 model run, Pro ingest, publish, build the site, deploy to GitHub Pages |

---

## Current board

A betting model for the NFL, NBA, NHL and MLB. For every player in upcoming games it projects
each stat, gives the chance of going over or under each sportsbook line, and ranks bets two ways:
the best value (expected value at the posted price) and the most likely to hit.

## Run it

```bash
python3 -m venv .venv && .venv/bin/pip install numpy pandas scipy requests
.venv/bin/python -m edge.ingest --since 2024-09-01      # first time: two seasons of history (~10 min)
.venv/bin/python -m edge.backtest                       # tests the model and saves its calibration
.venv/bin/python -m edge.live                           # keeps the board current; open http://localhost:8765
```

`edge.live` refreshes lines, prices and injuries every 5 minutes, re-projects every 30 minutes
(or immediately when an injury status changes), and downloads new final scores every hour.
Change the cadence with `--every`, `--project-every` and `--books-every`.

## Hosted version

The site is published with GitHub Pages and rebuilt by GitHub Actions
(`.github/workflows/update.yml`) about every 30 minutes: it downloads new scores, grades the
pick record, re-projects every upcoming game, saves free odds snapshots for all leagues, builds the
new site (`app/dist`, with this board at `/classic/`) and deploys it. Both databases are kept in the
Actions cache, with daily backups on the `db` and `pp-db` releases. To use real sportsbook prices there,
add `ODDS_API_KEY` under Settings → Secrets and variables → Actions. Run an update by hand from
the Actions tab (Update board → Run workflow).

## Parlays app (phones)

`web/parlay/` is an installable web app with the daily **SAFE / SOLID / BOLD** parlays for **Kalshi** and
**sportsbooks**, today and tomorrow, mixed or NBA only, in American, decimal, fractional or implied odds.
Open https://bhrugu1203.github.io/patel-picks/parlay/ on a phone; on iPhone tap Share → Add to Home Screen.
It is a port of the macOS parlay popup's math (`web/parlay/engine.js`, checked by
`node tests/test_parlay_engine.mjs`), reads `slate.json` and `kalshi.json` from this site, locks today's
parlays at 11 AM and keeps a track record on the phone. Kalshi blocks browser requests, so each board
update saves its prop prices to `web/kalshi.json` (`edge/kalshi.py`).

## How the board stays steady

- **Game days.** Every pick, game and play of the day belongs to the calendar date its game is
  played, in US Eastern time. The site shows one section per game day, nearest first: on a
  Monday with only a Tuesday NFL game, Tuesday's game is what you see; on a Sunday with Sunday
  and Monday games, Sunday and Monday are separate sections.
- **Locked play of the day.** It is picked once per game day (the best play on the nearest day
  that still has games to start) and saved in the database. Later updates don't swap it. It is
  only replaced before its game starts if the player is ruled out, the game moves to another
  day, or the game or prop is missing from two updates in a row. After kickoff it stays for the
  rest of that day. See `edge/lock.py`.
- **Bad fetches.** A schedule that can't be downloaded is an error, never "no games". If a
  league fails to update, or comes back with most of its players missing, the last good board
  for that league (up to 12 hours old, games already started removed) is shown instead.
- **Play of the day record.** Every locked play of the day is kept and graded from the same box
  scores as the pick record, at the line and odds it was locked at, so the Home card shows an
  honest win-loss and units record with the last five results. Replaced picks never count.

## Sportsbook prices

ESPN's free feed carries DraftKings lines and prices for NBA, NHL and MLB props and all game lines.
For NFL props it has lines but no prices. For real FanDuel, DraftKings, BetMGM, Caesars, ESPN BET,
BetRivers and Fanatics prices on every sport, get a key at https://the-odds-api.com and create `.env`:

```
ODDS_API_KEY=your_key_here
```

The free tier is 500 credits a month, so pulls are rationed (`edge/books.py`, credit guard):
only NFL is priced by default (`ODDS_LEAGUES=nfl`; ESPN already prices NBA and NHL props), each game is
priced once, about a day before kickoff, with the four core markets (passing, rushing and receiving
yards, receptions: 4 credits a game), and a rolling 7-day allowance plus a 50-credit reserve keep a full
month under 500. A busy NFL month (about 70 games) uses about 280 credits. Prices are saved to the
database and reused on every later run, which also builds a priced NFL history for the backtest.
A game whose props the free ESPN feed already prices is never bought, whatever the league.

## How a projection is made

1. **Volume x efficiency.** Expected minutes / targets / carries / time on ice / plate appearances,
   times the player's per-opportunity rate. Recent form is shrunk toward the player's own long-run
   rate, then toward the position average.
2. **Matchup and history** (each one is only used as much as it proved useful on past games):
   - defense vs. position: what this opponent allows to this position, relative to expectation
   - player vs. this team, and player vs. the key opposing player (NBA positional counterpart,
     NHL goalie, MLB starting pitcher)
   - opponent scheme profile from box-score tendencies (pace, three-point rate allowed, rim
     protection, run/pass funnel, pressure rate, explosive plays allowed, shot suppression,
     pitcher strikeout/walk/HR rates, lineup strikeout rate)
   - game environment from the market total and spread, home/away, back-to-backs, and usage
     freed up by injured teammates
3. **Chance of beating the line.** A negative-binomial distribution around the projection gives the
   raw over/under chance. That is then blended with the market's no-vig price using a calibration
   fitted on past games, so the model only moves off the market as far as its past disagreements
   have been right.

## Limits

- Free data has no charted scheme information (man/zone rates, coverage shells, route data);
  scheme profiles are estimated from what opponents' box scores show.
- NFL defensive matchups are team and position level; individual WR-vs-CB data is not public for free.
- MLB total bases is not available in ESPN box scores, so it is not projected.
- No model guarantees profit. The Model Report tab shows real out-of-sample results, including
  the ones that lost.

## Phone app

The site installs as an app, with its own home-screen icon and full-screen view:
- **iPhone:** open the site in Safari, tap Share, then Add to Home Screen.
- **Android / Chrome / Edge:** tap **Get the app** in the header (or the browser's Install option).

The app is the same site, so every update to the board shows up in it. When the phone is offline it opens the
last board it saw. Files: `web/manifest.webmanifest`, `web/sw.js` (offline copy, always network first),
`web/pwa.js` (install button and iPhone tip), `web/pwa.css`, `web/icons/`. If you change `sw.js`, bump `VERSION`
so phones pick up the new copy.
