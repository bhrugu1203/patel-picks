"""Posted parlays: every leg within 0-6% EV, and never a negative-EV ticket.
Run: python tests/test_parlays.py (or pytest)."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from edge import insights as I  # noqa: E402


def leg(i, p, price, book="DraftKings"):
    dec = 1 + (price / 100 if price > 0 else 100 / -price)
    return {"game_id": f"g{i}", "player_id": f"p{i}", "stat": "pts", "side": "over", "line": 10.5, "book": book,
            "price": price, "p": p, "ev": p * dec - 1, "player": f"P{i}", "league": "nba"}


def test_value_legs_capped_and_positive():
    picks = [leg(0, 0.56, -110), leg(1, 0.55, -110), leg(2, 0.54, -110),  # +6.9%, +5.0%, +3.1%
             leg(3, 0.70, -110), leg(4, 0.535, -110)]                     # +33.6% (too big), +2.1%
    out = {x["name"]: x for x in I.parlays(picks, [], None)}
    for name in ("Value 2-leg", "Value 3-leg"):
        assert name in out, name
        assert all(0 < l["ev"] <= I.PARLAY_MAX_LEG_EV for l in out[name]["legs"]), name
        assert out[name]["ev"] > 0
    assert "Longshot 4-leg" not in out  # only three legs qualify


def test_no_negative_ev_ticket():
    assert I.parlays([], [leg(0, 0.71, -250), leg(1, 0.74, -250)], None) == []
    likely = [leg(0, 0.70, -250), leg(1, 0.70, -250)]  # each -2% EV
    assert I.parlays([], likely, None) == []
    likely = [leg(0, 0.72, -250), leg(1, 0.72, -250)]  # each +0.8%
    out = I.parlays([], likely, None)
    assert out and out[0]["name"] == "Safest 2-leg" and out[0]["ev"] > 0


if __name__ == "__main__":
    test_value_legs_capped_and_positive()
    test_no_negative_ev_ticket()
    print("all parlay tests passed")
