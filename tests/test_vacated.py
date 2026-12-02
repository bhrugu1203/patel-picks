"""known_vacated must use only absences known before tip-off, never who actually played.
Run: python tests/test_vacated.py (or pytest)."""
import pathlib
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from edge.players import known_vacated  # noqa: E402


def _games(rows):
    return pd.DataFrame(rows, columns=["date", "game_id", "team_id", "player_id", "base", "y"]).assign(
        date=lambda d: pd.to_datetime(d["date"]))


def test_late_scratch_is_not_known():
    # star (base 30) plays g1, g2; is a surprise scratch in g3 (no row): g3 must read 0
    rows = []
    for i, g in enumerate(["g1", "g2", "g3"]):
        rows += [(f"2026-11-0{i + 1}", g, "T", "role", 10.0, 9.0)]
        if g != "g3":
            rows += [(f"2026-11-0{i + 1}", g, "T", "star", 30.0, 28.0)]
    d = _games(rows)
    v = known_vacated(d)
    assert np.allclose(v, 0.0)


def test_absence_known_after_a_missed_game():
    # star misses g3 and g4: by g4 the absence is known (missed the previous game too)
    rows = []
    for i, g in enumerate(["g1", "g2", "g3", "g4"]):
        rows += [(f"2026-11-0{i + 1}", g, "T", "role", 10.0, 9.0)]
        if g in ("g1", "g2"):
            rows += [(f"2026-11-0{i + 1}", g, "T", "star", 30.0, 28.0)]
    d = _games(rows)
    v = known_vacated(d)
    g4 = v[d["game_id"] == "g4"].iloc[0]
    assert abs(g4 - 0.7) < 1e-9  # log(40/10) = 1.39, clipped to 0.7
    assert v[d["game_id"] == "g3"].iloc[0] == 0.0


if __name__ == "__main__":
    test_late_scratch_is_not_known()
    test_absence_known_after_a_missed_game()
    print("all vacated tests passed")
