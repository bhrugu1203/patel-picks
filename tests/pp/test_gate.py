from pp.gate import passes

PROOF = {
    "version": "candidate",
    "pregame_real_prices": True,
    "min_ev": 0.02,
    "max_ev": 0.06,
    "bets": 300,
    "roi_lo": 0.01,
    "brier_gain": 0.001,
    "log_loss_gain": 0.002,
    "live_bets": 300,
    "live_roi_lo": 0.01,
    "clv_bets": 300,
    "mean_clv": 0.001,
}


def test_gate_requires_every_piece_of_evidence() -> None:
    entry = {
        "n": 800,
        "version": "candidate",
        "brier_market": 0.24,
        "brier_blend": 0.239,
        "bets_pregame_only": [{"min_ev": 0.02, "roi": 0.05, "roi_lo": 0.01}],
        "assumed_prices": False,
        "validation": PROOF,
    }
    assert passes(entry)
    for key in PROOF:
        assert not passes({**entry, "validation": {k: v for k, v in PROOF.items() if k != key}})
    for key in entry:
        assert not passes({k: v for k, v in entry.items() if k != key})
    assert not passes({**entry, "assumed_prices": True})
    assert not passes({**entry, "version": "new"})
    assert not passes({**entry, "brier_blend": 0.24})
    assert not passes({**entry, "validation": {**PROOF, "live_roi_lo": 0}})
