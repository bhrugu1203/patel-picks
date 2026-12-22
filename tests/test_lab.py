"""Run directly, as in Checks. Synthetic fixtures only, no data or network required."""

import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from edge import books, ingest, lab, tracker  # noqa: E402

T = pd.Timestamp("2026-12-10T15:00:00Z")


def fixture():
    return pd.DataFrame(
        [
            dict(
                pick_id="id",
                game_id="g",
                player_id="p",
                player="Pat",
                league="nba",
                stat="pts",
                book="DraftKings",
                side="over",
                p=0.55,
                price=-110,
                line=10.5,
                trend=0.2,
                market=np.nan,
                estimate=20.0,
                baseline=19.0,
                decimal=1 + 100 / 110,
                clv=np.nan,
                posted=T,
                graded=pd.NaT,
                result=None,
                start=T + pd.Timedelta(hours=3),
                won=np.nan,
            )
        ]
    )


class TestLab(unittest.TestCase):
    def test_no_hindsight(self):
        row = fixture().iloc[0].to_dict()
        old = dict(
            row,
            posted=T - pd.Timedelta(days=4),
            start=T - pd.Timedelta(days=3),
            graded=T - pd.Timedelta(days=2),
            won=0.0,
        )
        future = dict(old, graded=T + pd.Timedelta(days=2))
        d = pd.DataFrame([old, dict(old, league="nhl"), dict(old, side="under"), future, row])
        p = lab.predict(d)
        self.assertAlmostEqual(p.side_p.iloc[-1], 0.55 - 0.55 / 201)
        d.loc[[1, 3, 4], "won"] = 1.0
        for model in lab.MODELS:
            col = model + "_p"
            self.assertEqual(p[col].iloc[-1], lab.predict(d)[col].iloc[-1])

    def test_workload_does_not_use_current_or_recent_game(self):
        with sqlite3.connect(":memory:") as con:
            con.executescript(ingest.SCHEMA)
            for i in range(8):
                con.execute(
                    "INSERT INTO games(game_id,league,date,final) VALUES(?,?,?,1)",
                    (str(i), "nba", (T - pd.Timedelta(days=i)).isoformat()),
                )
                con.execute(
                    "INSERT INTO player_games(game_id,player_id,dnp,stats) VALUES(?,'p',0,?)",
                    (str(i), json.dumps({"x": {"PTS": 10, "MIN": 90 if i < 2 else 20}})),
                )
            self.assertEqual(lab.workload(con, fixture()), [(0.0, 20.0, 20.0)])

    def test_freeze_and_close(self):
        data = fixture()
        data["graded"] = pd.to_datetime(data.graded, utc=True)
        d = lab.predict(data)
        offer = dict(over=-110, under=-110, book="DraftKings", line=10.5, p_over=0.55)
        player = dict(game_id="g", player_id="p", stats={"pts": {"offers": [offer]}})
        slate = dict(generated=T.isoformat(), leagues=[dict(league="nba", players=[player])])
        journal = {}
        lab.capture(d, journal, slate, T)
        self.assertEqual(journal["id"]["market"], 0.5)
        later = T + pd.Timedelta(minutes=160)
        slate["generated"] = later.isoformat()
        offer.update(over=-150, under=130)
        lab.capture(d, journal, slate, later)
        self.assertNotIn("close_at", journal["id"])
        offer["observed"] = later.isoformat()
        lab.capture(d, journal, slate, later)
        d["side_p"] = 0.99
        out = lab.forward(d, journal)
        self.assertEqual(out.side_p.iloc[0], 0.55)
        self.assertGreater(out.clv.iloc[0], 0)
        d["price"] = -111
        self.assertTrue(lab.forward(d, journal).empty)
        self.assertIsNone(lab.report(out)["nba"]["models"]["posted"])

    def test_game_match(self):
        game = dict(
            home_name="Home", away_name="Away", game_id="right", home_id="H", away_id="A", date=T.isoformat()
        )
        rows = pd.DataFrame([dict(event="g", home="Home", away="Away", player="Pat", commence=T.isoformat())])
        roster = pd.DataFrame([dict(player_id="p", name="Pat", team_id="H")])
        matches = books.attach(
            rows, roster, [game, dict(game, game_id="wrong", home_name="Other", away_name="Home")]
        )
        self.assertEqual(matches.game_id.tolist(), ["right"])
        self.assertTrue(books.attach(rows, roster, [game, dict(game, game_id="wrong")]).empty)

    def test_legacy_unpriced_leg_does_not_block_grading(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ingest, "DB", Path(tmp) / "test.db"):
            con = tracker._con()
            con.execute(
                "INSERT INTO games(game_id,league,final,date) VALUES('g','nba',1,'2026-01-01T00:00Z')"
            )
            con.execute(
                "INSERT INTO player_games(game_id,player_id,dnp,stats) VALUES('g','p',0,?)",
                (json.dumps({"x": {"PTS": 20, "MIN": 30}}),),
            )
            for key, price, src in (("a", None, None), ("b", -110, "best")):
                con.execute(
                    """INSERT INTO picks(pick_id,game_id,league,player_id,stat,side,line,price,src,posted,p)
                 VALUES(?,'g','nba','p','pts','over',10.5,?,?,'2025-12-31T00:00Z',.6)""",
                    (key, price, src),
                )
            con.execute(
                "INSERT INTO parlays(parlay_id,legs,price) VALUES('t',?,180)", (json.dumps(["a", "b"]),)
            )
            con.commit()
            con.close()
            tracker.grade()
            tracker.grade()
            summary = tracker.summary()
            self.assertEqual(summary["overall"]["wins"], 1)
            self.assertAlmostEqual(summary["parlays"]["units"], 1.8)
            self.assertEqual(len(summary["recent"]), 1)

    def test_ticket_has_its_own_prices_and_lines(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ingest, "DB", Path(tmp) / "test.db"):
            con = tracker._con()
            con.executemany(
                "INSERT INTO games(game_id,league,final,date) VALUES(?,'nba',0,?)",
                [("g", "2099-01-01T00:00Z"), ("h", "2099-01-02T00:00Z"), ("old", "2000-01-01T00:00Z")],
            )
            con.commit()
            con.close()
            a = dict(fixture().iloc[0].to_dict(), team="A", opp="B", label="Points")
            pl = dict(
                name="pair",
                price=230,
                p=0.32,
                ev=0.05,
                legs=[dict(a, line=11.5, price=105), dict(a, game_id="h")],
            )
            board = dict(overs=[a, dict(a, game_id="old")], parlays=[pl])
            schedule = {"g": "2099-01-01T00:00Z", "h": "2099-01-02T00:00Z", "old": "2000-01-01T00:00Z"}
            with ingest.connect() as db:
                db.execute("DELETE FROM games")
            priced = [{"league": "nba", "players": [], "game_dates": schedule}]
            tracker.record(board, priced)
            tracker.record(board, priced)
            with ingest.connect() as db:
                self.assertEqual(lab.load(db, schedule).game_id.tolist(), ["g"])
            with ingest.connect() as con:
                self.assertEqual(con.execute("SELECT count(*) FROM picks").fetchone()[0], 3)
                self.assertEqual(
                    con.execute("SELECT line,price FROM picks WHERE game_id='g' AND src='leg'").fetchone(),
                    (11.5, 105.0),
                )
                self.assertEqual(con.execute("SELECT count(*) FROM parlays").fetchone()[0], 1)


if __name__ == "__main__":
    unittest.main()
