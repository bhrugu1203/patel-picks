# Patel Picks Pro: Build Plan

Status: **draft for approval**. No app code is written yet.
Branch: `claude/pro-rebuild` in `bhrugu1203/patel-picks`. Design mockup: [`docs/design/mockup.html`](docs/design/mockup.html).
Researched and endpoint-tested on **December 1, 2026**.

---

## 0. Where we start (honest read of the current repo)

The current `patel-picks` is a working 4-sport board: about 5,800 lines of Python and JavaScript, ESPN plus The Odds API data, GitHub Actions every 30 minutes, a PWA, a parlays app, Kalshi prices and a locked play of the day.

Its own backtest (`data/backtest.json`) shows these results.

| Market | Out-of-sample result | Verdict |
|---|---|---|
| Game moneyline, spread and total (NBA, NHL, MLB) | Model Brier score is **worse than the market's** in 8 of 9 sport/market pairs. Bets at EV ≥ 2% lost 5% to 33%. | **Does not beat the market.** |
| NFL game lines | Only 16 games | Too few games to judge |
| NBA props, EV ≥ 2% | +7.2% ROI over 8,948 bets | Promising. Need to confirm the prices were real posted prices, not assumed −110. |
| NFL props, EV ≥ 2% | +9.6% ROI over 1,898 bets | Same check needed |
| NHL props | +0.7% ROI | About break-even |
| MLB props | −3.3% ROI | Loses |

**What this means for the plan:**
- Game lines are the hardest market. The new simulation engine must prove itself before it publishes anything.
- Props are where free data has a real chance at an edge. They get priority, along with honest verification.

**Other findings:**
- **The live site is down.** https://bhrugu1203.github.io/patel-picks/ returns 404 and the GitHub Pages API reports the site as not configured. Every deploy step still reports success. Pages was likely switched off in repo settings. Fixing this is step 1 of Phase 0.
- **Local Python is 3.9.6.** The pipeline will target Python 3.12 (Actions already uses 3.11). Install it locally for free with `uv`.

### Decisions already made (from your answers)
- Rebuild inside `patel-picks` on a branch. The old board stays live until the new one is ready.
- Vite + React + TypeScript + Tailwind frontend, held to a professional design bar (Section 9).
- Carry over: the parlays app, Kalshi prices and the locked play of the day. Old pick history is **not** imported; the new track record starts clean.
- You'll get a free Odds API key. Until then, ESPN's free DraftKings lines are the only price source.

---

## 1. Architecture

```
            ┌──────────────── GitHub Actions (free, public repo) ────────────────┐
 sources →  │ ingest → features → simulate → price → compare → picks → publish  │ → JSON → GitHub Pages (React app)
            │   ▲                                         │                      │        ↘ Discord / Telegram alerts
            │   └──── DuckDB + Parquet (Actions cache + Release backup) ◄──────┘ │
            └─────────────────────────────────────────────────────────────────────┘
```

**One shared framework, one plug-in per sport.** Every sport implements the same interface:

```python
class SportModule(Protocol):
    key: str                                     # "nba", "nfl", ...
    def ingest(self, day: date) -> IngestResult            # schedule, box scores, injuries, lineups
    def features(self, games: list[Game]) -> FeatureFrame  # ratings, usage, rest, weather, park...
    def simulate(self, game: Game, n: int = 10_000) -> SimResult  # joint team AND player outcomes
    def markets(self) -> list[MarketSpec]                  # which sides/totals/props it prices
```

The shared core is written once:
- odds math
- market loading
- vig removal
- pricing any line from simulation output
- blending with the market
- the pick engine
- Kelly sizing
- grading and CLV
- backtesting
- alerts
- publishing

**Repo layout (new):**

```
pp/                      Python package
  core/                  odds.py, devig.py, kelly.py, ev.py, pricing.py, blend.py, calibration.py
  data/                  http.py (cache + retry + rate limits), budget.py (credit manager), store.py (DuckDB)
  sources/               espn.py, odds_api.py, kalshi.py, nflverse.py, mlbstats.py, nhl.py, cfbd.py,
                         sportsdataverse.py, moneypuck.py, asa.py, torvik.py, openmeteo.py
  sports/                nba.py, wnba.py, ncaab.py, nfl.py, ncaaf.py, mlb.py, nhl.py, mls.py
  sim/                   basketball.py (possessions), football.py (drives), baseball.py (PAs), poisson.py (NHL/MLS)
  engine/                picks.py, parlays.py, arbs.py, lines.py (steam/RLM), explain.py
  track/                 grade.py, clv.py, record.py (append-only), lock.py (play of the day)
  backtest/              walkforward.py, metrics.py, gate.py, registry.py
  publish/               build_json.py, alerts.py
  cli.py                 python -m pp <command>
web/                     Vite + React app (builds to dist/ → Pages)
record/                  picks-2026.jsonl: append-only public record, committed to git
models/                  registry.json (versions + metrics; weights live in Release assets)
tests/                   pytest (odds math 100% covered) + vitest (frontend math)
```

---

## 2. Data sources (tested Dec 1, 2026)

✅ = responded today from this Mac. ⚠️ = works with a caveat. ❌ = blocked.

| Sport | Source | Status | Use |
|---|---|---|---|
| All | ESPN `site.api.espn.com/.../scoreboard`, `summary`, `injuries` | ✅ every league | Schedules, box scores, injuries, **DraftKings game lines** (live for NBA, NHL, NCAAF, NCAAB today) |
| All | ESPN core API (`sports.core.api.espn.com`) | ✅ | Per-event odds and prop lines (the current repo uses this) |
| NBA | `stats.nba.com` (nba_api) | ❌ times out | Blocks non-browser and cloud IPs. **Not used.** |
| NBA | `cdn.nba.com` live data | ❌ 403 | Not used |
| NBA, WNBA, NCAAB | sportsdataverse releases (`hoopR-nba-data`, `wehoop-wnba-data`, `hoopR-mbb-data`) | ✅ | Historical play-by-play and box scores (Parquet) |
| NCAAB | barttorvik `team_results.csv` | ✅ | Adjusted efficiency, tempo |
| NFL | nflverse releases (play-by-play Parquet, `games.csv` with closing spreads and totals) | ✅ | Play-by-play, EPA, snaps, rosters, injuries, **historical closing lines** |
| NFL | `nflreadpy` (replaces the deprecated `nfl_data_py`) | verify on install | Python loader for nflverse |
| NCAAF | CollegeFootballData API | ⚠️ needs a free key (401 without) | Games, EPA, lines, recruiting. Key goes in GitHub Secrets. |
| MLB | MLB Stats API (`statsapi.mlb.com`) | ✅ | Schedule, lineups, box scores, probable pitchers |
| MLB | Baseball Savant CSV (pybaseball) | ✅ (slow, about 6 s per call) | Statcast pitch and batted-ball data. Pull nightly, never live. |
| MLB | Retrosheet | ✅ | History back to 1900s |
| NHL | `api-web.nhle.com` (redirects, follow it), `api.nhle.com/stats` | ✅ | Schedule, box scores, TOI, goalies |
| NHL | MoneyPuck CSVs | ✅ | xG, shot data, goalie GSAx |
| MLS | American Soccer Analysis API | ✅ | xG, xPass, player shots |
| Weather | Open-Meteo forecast + archive | ✅ no key | Wind and temperature for outdoor NFL, NCAAF, MLB and MLS |
| Odds | The Odds API | ⚠️ free key, **500 credits/month** | Multi-book prices (FanDuel, DraftKings, BetMGM, Caesars, BetRivers, Fanatics) |
| Odds | Kalshi public events API | ✅ | Exchange prices (kept per your choice). See Section 10. |
| History | sportsbookreviewsonline archives | ✅ | Historical NBA, NHL, MLB, NCAA closing lines for backtests |

**Rules for every source:**
- Respect each site's terms and rate limits; no sportsbook-site scraping.
- One shared HTTP client with an on-disk response cache, retries with backoff, a per-host rate limit, and a log line for every pull.
- A source that fails is an error, never "no games": the last good data is kept and flagged as stale.

---

## 3. Odds strategy and the credit budget

500 Odds API credits a month is about **16 a day**. That cannot cover multi-book props for 8 sports, so the system works like a funnel.

1. **Scan for free.** ESPN's DraftKings lines and props, plus Kalshi, are snapshotted every run. These snapshots feed line movement, steam detection and CLV.
2. **Shortlist.** The model prices every line it can. Only bets that clear EV ≥ 2% on the free price become candidates.
3. **Confirm with credits.** For candidate events starting within about 3 hours, the credit manager buys a multi-book quote from The Odds API's event-odds endpoint. It pulls only the markets needed (1 credit per market per region), so we find the best PA price and recheck the edge.
4. **Close.** A last free ESPN snapshot near start time is the closing line for CLV. Odds API closing pulls are made only when there are leftover credits.

**Credit manager (`pp/data/budget.py`):**
- Tracks `x-requests-remaining` from every response.
- Keeps a daily allowance with rollover and a 10% reserve.
- Refuses any call that would break the month, and logs every credit spent.

**Expected effect:** most days get multi-book prices for the 5 to 15 best candidates, not the whole slate. Flagging stale or off-market lines across all books needs more coverage than the free tier allows. With a second free key from another email you'd have 1,000 credits, but that likely breaks the Odds API's terms, so I won't set that up.

---

## 4. Storage and schema (DuckDB + Parquet)

**Where data lives:**
- The working database is `data/pp.duckdb`, restored from the Actions cache; a nightly gzip backup goes to the `db` Release.
- Large history lives in Parquet files (play-by-play, Statcast) attached to a `history` Release.
- The public pick record lives in git (`record/*.jsonl`), so the commit history timestamps every pick.

**Tables:**

```
leagues(league PK, sport, season_type_calendar)
teams(league, team_id, abbr, name, venue_id, lat, lon, dome BOOL)              PK(league, team_id)
players(league, player_id, name, team_id, position, status, updated_at)          PK(league, player_id)
games(game_id PK, league, season, start_utc, home_id, away_id, venue_id, status,
      home_score, away_score, neutral BOOL, weather_json)
box_player(game_id, player_id, team_id, minutes, stats_json)                     PK(game_id, player_id)
box_team(game_id, team_id, stats_json)                                           PK(game_id, team_id)
injuries(league, player_id, status, detail, reported_at, source)                 append-only
lineups(game_id, team_id, player_id, slot, confirmed BOOL, captured_at)          append-only

odds_snapshots(snap_id PK, captured_at, source, book, game_id, market, player_id NULL,
               side, line, price_american, is_open BOOL, is_close BOOL)          append-only, every pull
markets_latest  VIEW: newest snapshot per (book, game, market, player, side)

ratings(league, team_id, as_of, elo, off_rtg, def_rtg, pace, extra_json)         PK(league, team_id, as_of)
projections(run_id, game_id, player_id NULL, market, mean, median, sd, dist_json,
            model_version, created_at)
sim_runs(run_id PK, game_id, n_sims, model_version, created_at, summary_json)

picks(pick_id PK, created_at, game_id, market, player_id, side, line, book, price,
      model_p, market_p_novig, blended_p, edge, ev, kelly_frac, stake_u, tier,
      why_json, model_version, posted BOOL)
results(pick_id PK, graded_at, outcome  W|L|P|V, close_line, close_price, close_novig_p,
        clv_pct, profit_u)
credit_log(ts, provider, endpoint, cost, remaining)
pipeline_runs(run_id PK, job, started_at, finished_at, status, log_url, counts_json)
model_registry(version PK, league, market, trained_through, metrics_json, gate_passed BOOL, artifact_url)
```

**Bankroll and personal bets** live in the browser (localStorage, with CSV import and export), as you asked. They never go to a server.

---

## 5. Odds math (shared core; 100% unit tested)

| Function | Notes |
|---|---|
| American ↔ decimal ↔ implied probability | Exact; handles +100/−100 and edge cases |
| Vig removal | Multiplicative, additive, power (solve k so Σpᵢᵏ = 1), Shin (solve for z). Two-way and n-way markets. |
| EV | `EV = p·(dec−1) − (1−p)` per 1 unit staked |
| Kelly | `f* = (p·dec − 1)/(dec − 1)`, times the fraction (default ¼), with a max-stake cap (default 2% of bankroll) and a flat-unit option |
| CLV | Your price vs the closing no-vig fair price: `clv = dec_taken · p_close_novig − 1`, plus the plain line difference (points) |
| Parlay joint probability | From the same simulation draws (same-game legs), and independent across games |
| Arbs and middles | Across books per market; flagged only when every leg is at a PA-licensed book |

Tests check known values by hand, symmetry (devig always sums to 1), boundaries and property-based randomized checks (`hypothesis`).

---

## 6. Models, by sport

**Shared ideas:**
- Team strength comes from Elo plus opponent-adjusted efficiency, refit daily with recency decay.
- Player rates are shrunk toward the player's long-run rate, then toward the position mean (empirical Bayes).
- Every game simulation produces team **and** player stats from the same draws, so props, sides and totals stay consistent and correlated.

| Sport | Simulation unit | Team ratings | Player props from the same sim |
|---|---|---|---|
| **NBA / WNBA** | Possessions: pace ~ Normal(home/away pace, rest, market total). Each possession ends in a 2, 3, FT, turnover or miss, with an offensive-rebound chance. | Ridge-adjusted off/def rating per 100 possessions, pace | Minutes projection (injuries, blowout risk, back-to-backs) × usage share → PTS, REB, AST, 3PM, STL, BLK, PRA. Injured teammates' usage is redistributed by on/off history. |
| **NCAAB** | Same engine, using barttorvik efficiency and tempo | Adjusted efficiency margin | Props only where books post them (few) |
| **NFL** | Drives: plays per drive, pass/rush mix by game script, drive outcome (TD, FG, punt, turnover, downs) from offense EPA vs defense EPA. Wind and cold applied. | EPA/play (offense, defense, pass, rush) + Elo | Snap share × target/carry share × yards per opportunity (shrunk) → pass, rush and rec yards, receptions, completions, anytime TD |
| **NCAAF** | Same drive engine, using CFBD EPA and talent composites | EPA + SP+-style ratings | Big-game props only (books post few) |
| **MLB** | Plate appearances: batter vs pitcher event rates via log5/odds-ratio (K, BB, HBP, 1B, 2B, 3B, HR, out), park factors, weather, starter pitch-count leash, then bullpen | Run values, starter + bullpen | Ks, hits, total bases (computed from PA outcomes, which the old model couldn't do), HR, outs recorded. **F5 lines from the same sim.** |
| **NHL** | Shot-based: shot rate × xG per shot vs goalie GSAx, power plays, empty-net logic, OT/shootout | xGF/xGA per 60 at 5v5 and special teams | TOI projection × shot share → SOG, points, goalie saves. 1st-period lines. |
| **MLS** | Dixon-Coles bivariate Poisson on xG ratings, with draw adjustment | ASA xG ratings | Minutes × shots/90 → shots, SOT |

**Market blend.** The final probability is a walk-forward logistic blend of logit(model) and logit(market no-vig), fit per sport and market. This is the current repo's best idea and it is kept. The model only moves off the market as far as its past disagreements were right. When the blend weight is about 0, there's no edge and nothing is published.

**Confidence tiers:**
- **A:** edge ≥ 5%, simulation SD low, market liquid
- **B:** edge ≥ 3%
- **C:** edge ≥ 3% but higher uncertainty, such as late injury news or a thin market

**"Why this pick":** each feature's contribution to the projection, computed from the model's own inputs.

---

## 7. Backtesting and the publish gate (non-negotiable)

- **Walk-forward only.** Train through day D−1, predict day D, roll. Features are built "as of" each game's start, so nothing that happened later leaks in. Injuries come from snapshots made before the game. Lines are the open and close lines available at that time.
- **Metrics per sport and market:** log loss, Brier score, calibration curve, hit rate, ROI at EV thresholds (with bootstrap 95% CI), CLV vs close, and the number of bets.
- **Baselines:** the closing line (the bar to beat), the opening line, and season averages (for props).
- **Gate:** a sport/market publishes live picks only if, out of sample:
  - its blended log loss is below the market's;
  - its average CLV on would-be bets is > 0 over at least 300 bets;
  - its ROI CI is not clearly negative.

  Anything else runs in **shadow mode**: tracked privately, not posted. The Model Health page shows every result, including the failures.
- **Retraining:** weekly via Actions. Every model gets a version (`2026.48-nba-props`); metrics go to `models/registry.json` and weights to a Release asset. A new version replaces the old one only if it scores at least as well on the same holdout.
- **Historical closing-line coverage:**
  - **NFL:** nflverse, back to 1999.
  - **NBA, NHL, MLB, NCAA:** sportsbookreviewsonline archives for game lines.
  - **Props:** no free history exists. Prop backtests must use our own saved snapshots, which start accumulating at launch. The current DB backup has some from this season, and I'll check how many are real prices.

---

## 8. Automation (GitHub Actions, free on public repos)

Every job logs to the `pipeline_runs` table and the Actions log; failures post to Discord.

| Workflow | When (ET) | Does |
|---|---|---|
| `slate.yml` | 9:00 AM daily | Ingest overnight results and injuries, refit ratings, simulate all of today's games, build JSON, deploy |
| `refresh.yml` | Every 30 min, 10 AM to 1 AM | Free odds snapshots (ESPN, Kalshi) and injuries; re-simulate affected games; credit-managed Odds API confirmation for candidates near start; alerts; deploy |
| `nightly.yml` | 4:00 AM | Grade picks, compute CLV, append to `record/`, back up the DB to the Release |
| `retrain.yml` | Monday 5:00 AM | Retrain, walk-forward backtest, gate, update the registry, refresh the Model Health JSON |
| `checks.yml` | Every PR | pytest, vitest, type checks, lint, frontend build |

**GitHub limits:**
- Scheduled runs can be delayed 10 to 60 minutes when GitHub is busy, so "about every 30 minutes" is best-effort.
- Schedules switch off after 60 days with no repo activity. The nightly commit to `record/` keeps them alive.

---

## 9. Frontend: professional design

**Goal:** it should look and feel like a product from a serious fintech or data company (Bloomberg, Robinhood, Stripe), not a hobby site.

**Design system** (tokens shown in the mockup):
- **Neutral graphite surfaces**, one brand blue for UI, and green and red **only for numbers that mean win or loss**. No neon, gradients or emoji.
- **Type:** Inter for UI. JetBrains Mono with tabular numerals for every odds, percent and units figure, so columns line up.
- **Spacing and borders:** an 8-pt spacing scale, 1px borders instead of heavy shadows, 6 to 10px radii.
- **Density:** comfortable on desktop, card-based on phones (bottom tab bar, as in the mockup).
- **Themes:** dark and light, both checked for contrast (WCAG AA).
- **Charts** (Recharts) follow one style: light gridlines, direct labels, consistent series colors, and tooltips with exact numbers.

**Pages** (hash routes, so Pages needs no server):

| Route | Content |
|---|---|
| `/` Slate | KPI strip (+EV count, 30-day CLV, units, record), Top Edges table, detail panel (distribution, why-this-pick, line movement, PA book prices), game simulation cards |
| `/props` | Prop explorer: filter by sport, team, player, market, book and minimum edge; sort by EV |
| `/player/:id` | Projection, distribution chart, game log, hit rate vs the line over the last 5, 10 and 20 games |
| `/game/:id` | Win %, cover %, total %, score heatmap, team totals, 1H/1Q/F5/1P, key factors |
| `/lines` | Open → current → close charts, steam and reverse-line-movement flags |
| `/parlays` | The current SAFE/SOLID/BOLD app rebuilt in the new design, with the same-game parlay analyzer (joint simulated probabilities) |
| `/record` | Public append-only record: wins and losses, ROI, CLV, filters |
| `/bankroll` | Bet tracker (localStorage + CSV), ROI and CLV by sport, market and book, drawdown, streaks, variance simulator, loss limits |
| `/health` | Calibration curves and backtest tables per sport and market, gate status, model versions |
| `/cards` | Instagram pick cards (1080×1080 and 1080×1920) rendered with `html-to-image` in the browser |

**PWA:** home-screen install, offline last board, and `/parlay/` redirects to `/parlays` so installed apps keep working. The JSON per day and sport is split into chunks so the first load stays fast.

---

## 10. Alerts, responsible gambling and legal

**Alerts:**
- **Discord webhook** (`DISCORD_WEBHOOK_URL` secret) for new Tier A/B picks, injury news that moves a projection past a threshold, lines moving into or out of +EV range, and pipeline failures.
- **Telegram bot** is optional and uses the same message builder.

**Responsible gambling:**
- Loss limits (daily and weekly, stored locally) and a "Take a break" toggle that hides picks for 24h, 7 days or 30 days.
- 21+ and 1-800-GAMBLER in the footer, and "Analysis only, not guaranteed" on every pick and card.

**Books:**
- Only PA-licensed sportsbooks are shown: DraftKings, FanDuel, BetMGM, Caesars, BetRivers and Fanatics. I'll re-check the PA Gaming Control Board's list before launch and trim The Odds API's book list to match.
- **Kalshi:** kept as you chose, shown separately and labeled "Exchange (CFTC-regulated), not a PA sportsbook". It is never mixed into "best PA price". Kalshi's legal status for sports contracts in PA is being contested in court, so you should decide whether to show it publicly.
- The app never places bets.

---

## 11. Free-tier limits (all $0, no card)

| Service | Free limit | Our expected use |
|---|---|---|
| GitHub Actions (public repo) | Unlimited minutes; 6 h max per job | About 40 runs/day, about 10 min each |
| Actions cache | 10 GB/repo; evicted after 7 days unused | DB ≈ 0.2 to 1 GB |
| Release assets | 2 GB per file | DB backups, Parquet history, model weights |
| GitHub Pages | 1 GB site, about 100 GB/month bandwidth | Under 50 MB site |
| The Odds API | 500 credits/month | Managed (Section 3) |
| CollegeFootballData | Free tier, monthly call cap (verify when the key is issued) | Nightly batch only |
| Open-Meteo | About 10,000 calls/day, non-commercial | Under 100/day |
| Discord webhooks | About 30 messages/min | A handful/day |

**Paid services and their free alternatives:**
- **Real-time multi-book odds for all games:** paid. The free alternative is the funnel in Section 3.
- **Historical prop prices:** paid. The free alternative is our own snapshots from launch onward.
- **Charted NFL coverage and route data** (PFF and similar): paid. The free alternative is nflverse participation data plus box-score-derived scheme profiles.

---

## 12a. Model audit and owner's priorities (December 1, 2026)

### December 22 follow-up

On a copy of the December 21 release, 69 unlabeled rows belonged to tickets. Separating them and catching up grading produced 549–532, −29.72 units (−2.75%), despite beating the recorded close 56.89% of the time. Historical parlays returned −10.61% on priced decisions. Safest pairs returned +17.57%, value pairs −1.98%, triples −23.89% and four-leg tickets −28.91%. Legacy shared leg quotes limit reconstruction, especially after voids. The stricter parlay filter has no verified forward return.

The existing pregame backtest at 2% minimum modeled EV gave NBA +2.55% (95% interval −2.34 to +7.20%), NHL −4.09% (−10.31 to +2.04%) and NFL +9.65% with assumed prices. The NFL result cannot establish profitability.

Model Lab v1 replays December 2–21 UTC, holding the posted side fixed. Training uses only earlier days with grades available before the forecast day. Box scores use a 24-hour availability proxy. Historical lineup arrival times are incomplete. Each row below gives flat-stake ROI on that model's selections above 0% and through 6% EV. Eligible counts precede that filter.

| League | Eligible | Posted bets | Posted ROI | Side calibration | Workload | Boost | Ensemble |
|---|---:|---:|---:|---:|---:|---:|---:|
| NBA | 591 | 554 | +4.00% | +15.94% | +16.50% | +2.25% | +9.56% |
| NHL | 196 | 138 | +15.05% | +7.91% | +3.66% | +12.00% | +9.37% |
| NFL | 193 | 155 | −4.73% | −7.41% | −7.49% | −4.73% | −3.92% |

Different volumes matter. NBA workload earned 23.92 units on 145 vs 22.17 on 554. Its paired gain per eligible quote was 0.30 percentage points (game-day bootstrap 95% interval −6.31 to +7.44). No challenger reliably improved returns. Only 162 NFL quotes had matched opposite prices. Market Brier was 0.24696 vs posted 0.24798, where lower is better. Limited NFL history left boosting at baseline.

Prioritize collecting two-sided prices and verified closing timestamps, then test workload and side calibration on fresh data before adding lineup, rest or matchup features. Manual promotion requires versioned 2–6% evidence, at least 300 replay and 300 forward bets with positive lower ROI bounds, improvements in Brier and log loss, and positive average CLV over at least 300 observations. The exploratory table cannot qualify a model.


**The honest position:** no part of the model is proven to beat the market live yet. The live record lost
296.5 units over 7,317 graded priced plays (Nov 10 - Dec 1). The changes below remove the clearest leaks.
They are judged on the live record's two halves and on a backtest without hindsight.

### What was wrong

| Problem | Evidence | Fix (shipped) |
|---|---|---|
| Backtest used hindsight | The "teammates missing" feature came from who actually played. Without it, NBA props at 2%+ EV went from +5.3% to about +1% ROI. | Absences count only if known before the game (player also missed the previous game) |
| Forced overs | Plays lists showed as many overs as unders. Over plays the model priced at or below 0 EV lost 166u. | Plays need positive EV; no forced balance |
| Edges too big to be true | Best bets above 6% EV: -5.8% and -12.0% in the two halves. 0-6%: +3.5% and +15.6%. | Above 6% is graded `?` (check the news) and never becomes a best bet, play, play of the day or parlay leg |
| Grades upside down | Old grade A (6%+ EV): -10.7% and -7.1%. Grade C (under 3%): +1.7% in both halves. | A = 3-6%, B = 1.5-3%, C below, `?` above 6% |

### Backtest after the fix (props, 2%+ EV, flat bets; [95% range])

| League | Before (with hindsight) | After, all bets | After, priced before the game | Read |
|---|---|---|---|---|
| NBA | +7.2% [+4.0, +10.6] | +1.1% [-1.9, +4.0] | +2.3% [-2.8, +7.6] | Break-even to small edge; not proven |
| NHL | +0.7% [-4.3, +5.7] | -1.5% [-6.1, +3.8] | -4.8% [-11.1, +1.8] | No edge |
| MLB | -3.3% [-6.9, +0.5] | -2.2% [-5.6, +1.3] | -1.0% [-6.0, +4.1] | No edge |
| NFL | +9.6% [+5.0, +13.9] | +8.9% [+5.2, +12.7] | +9.1% [+3.0, +14.2] | Looks good, but **prices are assumed -110** (no real NFL prices yet), so it proves nothing until the Odds API prices come in |

Calibration refit on this data trusts the model about half as much in the NBA (weight 0.36 -> 0.15) and
drops the NBA rebounds over-lean (+0.107 -> -0.008). Expect fewer, smaller edges on the board.

### What to do next, in order

1. **Judge the fixes on new games only.** Two weeks of live results under the new rules, compared against the
   two old halves. The fixes were chosen using the live record, so that record can't prove them.
2. **Price timing and line shopping (NFL first).** Live, plays where the line moved against us by close
   lost 15.1%. Prices taken 26h before kickoff (the credit guard) are the cheapest way to get early numbers.
   Check the best PA book, not only DraftKings.
3. **Lineups and minutes.** The biggest single input to a prop is minutes. Use the official NBA injury
   report and confirmed starters before tip-off, refresh projections, and drop plays whose player status changed.
4. **Calibration per side.** Some stats carry a fixed lean (NBA rebounds +0.107 toward overs, which lost
   64u live). Refit each calibration with a time-decay weight and check the lean against the live record.
5. **Parlays.** Posted parlays are 203-742 (-16.2% ROI) and the SAFE tier often shows negative EV. Either
   build only from legs that pass the single-bet rules and show only positive-EV parlays, or label every
   parlay as entertainment. Recommended: the first.
6. **Publish gate.** Nothing is called an "edge" on Model Health unless its pregame-only backtest and
   at least 300 live bets both have a 95% low end above zero.

## 12. Roadmap

Sport order follows today's calendar:
- In season now: NFL, NBA, NHL, NCAAF (conference championships, then bowls and playoff) and NCAAB.
- MLS ends with MLS Cup this month. MLB opens late March, and WNBA starts in May.

| Phase | Scope | Done when |
|---|---|---|
| **0. Foundation** (about 1 week) | Re-enable Pages; repo layout; Python 3.12 + `uv`; HTTP client and cache; credit manager; DuckDB store; **odds math + full tests**; logging; README, CHANGELOG, `.env.example` | Odds-math tests at 100% coverage; a pipeline run that writes to the DB |
| **1. Framework + NBA** | Sport interface, possession sim, NBA module, pricing, blend, pick engine, Kelly, grading, CLV, walk-forward backtest, gate | NBA backtest report delivered with honest numbers |
| **2. Frontend v1** | Vite app in the mockup's design: Slate, Props, Game, Player, Record, Health; PWA; parlays rebuilt | New site live on Pages; old board retired |
| **3. NHL, then NFL** | Shot sim, drive sim, nflverse integration, weather | Backtests + gate results per market |
| **4. NCAAB, then NCAAF** | Reuse engines; Torvik + CFBD | Same |
| **5. Line movement + alerts** | Steam and reverse line movement, Discord, Telegram, arbs and middles | Alerts firing from real runs |
| **6. Bankroll, cards, SGP** | Tracker, variance sim, Instagram cards, same-game parlay analyzer | Feature complete |
| **7. MLB (by March), MLS (by Feb), WNBA (by May)** | PA sim, Dixon-Coles, WNBA reuse of NBA | Each passes the gate or stays in shadow mode |

After each phase you get tests, backtests and a short, honest summary.

---

## 13. Open items for you

1. **Re-enable GitHub Pages:** Settings → Pages → Source: GitHub Actions. I can't change repo settings for you.
2. **Get keys** and add them as Actions secrets: `ODDS_API_KEY` (https://the-odds-api.com), `CFBD_API_KEY` (https://collegefootballdata.com/key), and later `DISCORD_WEBHOOK_URL`.
3. **Kalshi on the public site:** yes or no (see Section 10).
4. **Approve this plan and the design direction** in `docs/design/mockup.html`, or tell me what to change.
