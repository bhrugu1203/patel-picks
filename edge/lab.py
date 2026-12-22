"""Offline challenger replay and forward journal. No odds calls or production model writes."""

from __future__ import annotations

import argparse
import json
import sqlite3
from collections import defaultdict
from contextlib import closing
from pathlib import Path

import numpy as np
import pandas as pd

from . import data, ingest
from .backtest import _bootstrap
from .books import BOOKS, norm_name
from .pricing import devig, payout

LEAGUES = ("nba", "nhl", "nfl")
MODELS = ("posted", "side", "workload", "boost", "ensemble")
VERSION = "shadow-1"
END = "2026-12-22"
START = "2026-12-02"  # exploratory replay only, not a previously unseen test
ALLOWED = set(BOOKS.split(",")) | {"caesars"}


def load(con, schedule=None):
    """Forecast and quote as first posted. Never substitute an opening, closing or assumed price."""
    d = pd.read_sql(
        """
        SELECT p.pick_id, p.league, p.game_id, p.player_id, p.player, g.home_name, g.away_name,
               p.stat, p.side, p.book,
               p.line, p.price, p.p, p.posted, p.graded, p.result, g.date AS start
        FROM picks p LEFT JOIN games g USING(game_id,league)
        WHERE src IN ('play','best') AND side IN ('over','under')
        AND price IS NOT NULL AND abs(price)>=100 AND p>0 AND p<1 AND line IS NOT NULL
        ORDER BY posted,pick_id""",
        con,
    )
    if schedule:
        d["start"] = d.start.fillna(d.game_id.map(schedule))
    for key in ("posted", "graded", "start"):
        d[key] = pd.to_datetime(d[key], format="mixed", utc=True, errors="coerce")
    d = d[
        d.league.isin(LEAGUES)
        & d.book.str.lower().isin(ALLOWED)
        & (d.posted < d.start)
        & np.isfinite(d.price)
    ].copy()
    d["won"] = d.result.map({"win": 1.0, "loss": 0.0}).where(d.graded > d.start)
    d["decimal"] = 1 + payout(d.price)
    return d.reset_index(drop=True)


def archived_market(con, rows):
    """Where both prices were saved at the time, compare identical quotes, never a later pull."""
    market = pd.Series(np.nan, index=rows.index)
    if not con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='book_props'").fetchone():
        return market
    quotes = defaultdict(dict)
    for pulled, home, away, start, book, stat, player, side, line, price in con.execute(
        "SELECT pulled,home,away,commence,book,stat,player,side,line,price FROM book_props WHERE league='nfl'"
    ):
        if not price or abs(price) < 100:
            continue
        key = (
            home,
            away,
            pd.Timestamp(start),
            book.replace("williamhill_us", "caesars"),
            stat,
            norm_name(player),
            line,
        )
        quotes[key].setdefault(pd.Timestamp(pulled), {})[side] = price
    for r in rows[rows.league == "nfl"].itertuples():
        key = (r.home_name, r.away_name, r.start, r.book.lower(), r.stat, norm_name(r.player), r.line)
        pulls = quotes.get(key, {})
        latest = max((t for t in pulls if t <= r.posted), default=None)
        pair = pulls.get(latest, {})
        other = "under" if r.side == "over" else "over"
        if pair.get(r.side) == r.price and other in pair:
            market.loc[r.Index] = float(devig(r.price, pair[other]))
    return market


def workload(con, rows):
    """Backfilled workloads have no receipt time. Embargo 24h, then freeze new features at capture."""
    history = defaultdict(list)
    if rows.empty:
        return []
    first = (rows.posted.min() - pd.Timedelta(days=180)).isoformat()
    for league, pid, start, raw in con.execute(
        """
        SELECT g.league,pg.player_id,g.date,pg.stats FROM player_games pg JOIN games g USING(game_id)
        WHERE final=1 AND dnp=0 AND g.date>=? AND g.league IN ('nba','nhl','nfl')
        ORDER BY g.date,g.game_id""",
        (first,),
    ):
        history[league, pid].append(
            (pd.Timestamp(start).timestamp(), data.PARSERS[league](json.loads(raw), None))
        )
    out = []
    for r in rows.itertuples():
        key = data.STATS[r.league].get(r.stat, (None,))[0]
        t = r.posted.timestamp()
        past = [
            s[key]
            for stamp, s in history[r.league, r.player_id]
            if t - 180 * 86400 <= stamp < t - 86400 and s.get(key) is not None and np.isfinite(s[key])
        ]
        # Estimate next-game minutes, ice time, shots faced, attempts or targets.
        if len(past) < 6:
            out.append((0.0, None, None))
            continue
        base = float(np.mean(past[-12:]))
        estimate = 0.5 * (base + float(np.median(past[-4:])))
        delta = np.clip((estimate - base) / max(base, 1), -0.4, 0.4)
        out.append((float(delta if r.side == "over" else -delta), estimate, base))
    return out


def boosted(x, residual, test):
    """Eight regularized least-squares boosting steps on fixed one-split trees."""
    trees = []
    for j, thresholds in enumerate(
        ((0.5, 0.55, 0.6, 0.7), (0.0, 0.02, 0.04, 0.06), (0.5,), (-0.1, 0.0, 0.1))
    ):
        for threshold in thresholds:
            mask = x[:, j] > threshold
            n = int(mask.sum())
            if min(n, len(x) - n) >= 30:
                trees.append((mask, test[:, j] > threshold, n))
    fit, pred = np.zeros(len(x)), np.zeros(len(test))
    for _ in range(8):
        error = residual - fit
        total, gain, best = error.sum(), 0.0, None
        for mask, target, n in trees:
            right = error[mask].sum()
            left = total - right
            a, b = left / (len(x) - n + 100), right / (n + 100)
            if a * left + b * right > gain:
                gain, best = a * left + b * right, (mask, target, a, b)
        if best is None:
            break
        mask, target, a, b = best
        fit += 0.2 * np.where(mask, b, a)
        pred += 0.2 * np.where(target, b, a)
    return pred


def predict(d):
    """Forecast the posted side only. Every league has a separate expanding training window."""
    d = d.reset_index(drop=True)
    x = np.column_stack([d.p, d.p * d.decimal - 1, d.side == "under", d.trend]).astype(float)
    d = d.copy()
    d["posted_p"] = d.p
    for name in MODELS[1:]:
        d[name + "_p"] = d.p
    for (league, day), batch in d.groupby(["league", d.posted.dt.floor("D")]):
        tr = d[(d.league == league) & (d.posted < day) & (d.start < day) & (d.graded < day) & d.won.notna()]
        if tr.empty:
            continue
        pred = batch.p.copy()
        for side, target in batch.groupby("side"):
            past = tr[tr.side == side]
            pred.loc[target.index] += (past.won - past.p).sum() / (len(past) + 200)
        errors = (tr.won - tr.p).to_numpy()
        slope = np.dot(tr.trend, errors) / (np.dot(tr.trend, tr.trend) + 20)
        d.loc[batch.index, "side_p"] = pred.clip(0.001, 0.999)
        d.loc[batch.index, "workload_p"] = (pred + slope * batch.trend).clip(0.001, 0.999)
        if len(tr) >= 100:
            adj = boosted(x[tr.index], errors, x[batch.index])
            d.loc[batch.index, "boost_p"] = (batch.p + adj).clip(0.001, 0.999)
    d["ensemble_p"] = d[["posted_p", "side_p", "workload_p", "boost_p"]].mean(axis=1)
    return d


def score(d, column):
    if d.empty:
        return None
    y, p = d.won, d[column]
    block = d.start.dt.tz_convert("America/New_York").dt.date
    ev = p * d.decimal - 1
    take = (ev > 0) & (ev <= 0.06)
    pnl = y * d.decimal - 1
    played = pnl[take]
    days = block[take].nunique()
    lo, hi = _bootstrap(played.to_numpy(), block[take].to_numpy()) if days >= 2 else (None, None)
    old_ev = d.p * d.decimal - 1
    base = (old_ev > 0) & (old_ev <= 0.06)
    diff = pnl.where(take, 0.0) - pnl.where(base, 0.0)
    bounds = _bootstrap(diff.to_numpy(), block.to_numpy()) if block.nunique() >= 2 else [None, None]
    clv = d.loc[take, "clv"].dropna()
    return dict(
        clv_n=len(clv),
        mean_clv=float(clv.mean()) if len(clv) else None,
        n=len(d),
        brier=float(((p - y) ** 2).mean()),
        log_loss=float(-(y * np.log(p) + (1 - y) * np.log1p(-p)).mean()),
        bias=float((p - y).mean()),
        sides={k: dict(n=len(s), bias=float((s[column] - s.won).mean())) for k, s in d.groupby("side")},
        bets=int(take.sum()),
        days=int(days),
        units=float(played.sum()),
        roi=float(played.mean()) if len(played) else None,
        lo=lo,
        hi=hi,
        delta=float(diff.mean()),
        delta_interval=list(bounds),
    )


def report(d):
    """All model scores use identical posted opportunities. Market comparison is paired separately."""
    out = {}
    for league in LEAGUES:
        s = d[(d.league == league) & d.won.notna()]
        matched = s[s.market.notna()]
        out[league] = dict(
            models={k: score(s, k + "_p") for k in MODELS},
            market_n=len(matched),
            market_brier=float(((matched.market - matched.won) ** 2).mean()) if len(matched) else None,
            paired_brier={k: float(((matched[k + "_p"] - matched.won) ** 2).mean()) for k in MODELS}
            if len(matched)
            else {},
        )
    return out


def capture(d, journal, slate, now):
    """Freeze the first paired quote and forecasts. Only update a same-line pregame close."""
    stamp = pd.Timestamp(slate["generated"])
    if not pd.Timedelta(0) <= now - stamp < pd.Timedelta(minutes=30):
        return
    quotes = {}
    for group in slate["leagues"]:
        for player in group["players"]:
            for stat, features in player["stats"].items():
                for offer in features["offers"]:
                    if all(
                        offer.get(side) is not None and abs(offer[side]) >= 100 for side in ("over", "under")
                    ):
                        quotes[
                            group["league"],
                            player["game_id"],
                            player["player_id"],
                            stat,
                            offer["book"].lower(),
                            offer["line"],
                        ] = (player, features, offer)
    for r in d[(d.start > now) & (d.posted <= now) & d.result.isna()].itertuples():
        match = quotes.get((r.league, r.game_id, r.player_id, r.stat, r.book.lower(), r.line))
        if not match:
            continue
        player, stat, offer = match
        other = "under" if r.side == "over" else "over"
        market = float(devig(offer[r.side], offer[other]))
        if r.pick_id not in journal:
            if (
                abs(stamp - r.posted) > pd.Timedelta(minutes=10)
                or offer[r.side] != r.price
                or abs(offer["p_" + r.side] - r.p) > 1e-6
            ):
                continue
            journal[r.pick_id] = dict(
                version=VERSION,
                at=now.isoformat(),
                book=r.book,
                price=r.price,
                line=r.line,
                start=r.start.isoformat(),
                market=market,
                opposite=offer[other],
                status=player.get("status"),
                observed=offer.get("observed"),
                posted=r.posted.isoformat(),
                league=r.league,
                side=r.side,
                stat=r.stat,
                projection=stat.get("proj"),
                exposure=stat.get("exp"),
                estimate=r.estimate if np.isfinite(r.estimate) else None,
                baseline=r.baseline if np.isfinite(r.baseline) else None,
                predictions={k: getattr(r, k + "_p") for k in MODELS},
            )
        row = journal[r.pick_id]
        observed = pd.to_datetime(offer.get("observed"), utc=True, errors="coerce")
        if (
            row["version"] == VERSION
            and pd.notna(observed)
            and pd.Timestamp(row["at"]) < observed <= stamp < pd.Timestamp(row["start"])
            and (row.get("close_at") is None or pd.Timestamp(row["close_at"]) < observed)
        ):
            row.update(close_at=observed.isoformat(), close_market=market)


def forward(d, journal):
    """Score immutable predictions only. Never fill a missing shadow prediction from the replay."""
    out = d[d.pick_id.isin(journal)].copy()
    rows = []
    for r in out.itertuples():
        saved = journal[r.pick_id]
        if (
            saved["version"] != VERSION
            or pd.Timestamp(saved["posted"]) != r.posted
            or saved["line"] != r.line
            or saved["price"] != r.price
            or saved["book"] != r.book
            or pd.Timestamp(saved["start"]) != r.start
            or not r.posted <= pd.Timestamp(saved["at"]) < r.start
        ):
            continue
        out.loc[r.Index, "market"] = saved["market"]
        for name in MODELS:
            out.loc[r.Index, name + "_p"] = saved["predictions"][name]
        if (
            saved.get("close_at")
            and r.start - pd.Timedelta(hours=1) <= pd.Timestamp(saved["close_at"]) < r.start
        ):
            out.loc[r.Index, "clv"] = r.decimal * saved["close_market"] - 1
        rows.append(r.Index)
    out = out.loc[rows]
    out["p"] = out["posted_p"]
    return out


def run(con, journal, slate=None):
    now = pd.Timestamp.now(tz="UTC")
    schedule = {
        gid: start
        for group in (slate or {}).get("leagues", [])
        for gid, start in group.get("game_dates", {}).items()
    }
    d = load(con, schedule)
    features = workload(con, d)
    d[["trend", "estimate", "baseline"]] = pd.DataFrame(
        features, index=d.index, columns=["trend", "estimate", "baseline"], dtype=float
    )
    d = predict(d)
    d["market"] = archived_market(con, d)
    d["clv"] = np.nan
    if slate:
        capture(d, journal, slate, now)
    held = forward(d, journal)
    replay = d[(d.posted >= START) & (d.posted < END) & ~d.pick_id.isin(journal)]
    return dict(
        version=VERSION,
        generated=now.isoformat(),
        since=START,
        until=END,
        captured=len(held),
        replay=report(replay),
        forward=report(held),
    )


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, allow_nan=False, separators=(",", ":")))
    tmp.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=ingest.DB)
    parser.add_argument("--out", type=Path, default=Path("app/public/data/lab.json"))
    parser.add_argument("--capture", type=Path, help="Current web/slate.json, only for a live board refresh")
    parser.add_argument("--journal", type=Path, default=Path("data/shadow.json"))
    args = parser.parse_args()
    journal = json.loads(args.journal.read_text()) if args.journal.exists() else {}
    slate = json.loads(args.capture.read_text()) if args.capture else None
    with closing(sqlite3.connect(args.db.resolve().as_uri() + "?mode=ro", uri=True)) as con:
        result = run(con, journal, slate)
    if args.capture:
        write(args.journal, journal)
    write(args.out, result)


if __name__ == "__main__":
    main()
