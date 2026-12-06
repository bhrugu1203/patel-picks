"""The published value board keeps believable edges (0 < EV <= MAX_EV) ahead of over-cap ones.
Run: python tests/test_value_order.py (or pytest)."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from edge import slate as S  # noqa: E402


def test_believable_edges_survive_truncation():
    big = [{"id": f"b{i}", "ev": 0.10 + i / 100} for i in range(200)]  # more over-cap plays than the board keeps
    good = [{"id": "g1", "ev": 0.05}, {"id": "g2", "ev": 0.03}, {"id": "g3", "ev": S.MAX_EV}]
    junk = [{"id": "neg", "ev": -0.01}, {"id": "none", "ev": None}, {"id": "zero", "ev": 0.0}]
    out = S.order_value(big + junk + good)
    top = [v["id"] for v in out[:150]]
    assert top[:3] == ["g3", "g1", "g2"]
    assert not {"neg", "none", "zero"} & {v["id"] for v in out}
    assert out[3]["ev"] > out[4]["ev"] > S.MAX_EV


if __name__ == "__main__":
    test_believable_edges_survive_truncation()
    print("ok")
