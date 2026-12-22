"""One promotion rule for the legacy sheet and Pro health report."""

from typing import Any


def passes(entry: dict[str, Any]) -> bool:
    """Require matched, version-specific evidence. Missing evidence stays in shadow."""
    proof = entry.get("validation") or {}
    return bool(
        entry.get("assumed_prices") is False
        and (entry.get("n") or 0) >= 300
        and entry.get("brier_blend") is not None
        and entry.get("brier_market") is not None
        and entry["brier_blend"] < entry["brier_market"]
        and any(
            row.get("min_ev") == 0.02 and (row.get("roi_lo") or 0) > 0 and (row.get("roi") or 0) > 0
            for row in entry.get("bets_pregame_only") or []
        )
        and proof.get("version") == entry.get("version")
        and proof.get("pregame_real_prices") is True
        and proof.get("version")
        and proof.get("min_ev") == 0.02
        and proof.get("max_ev") == 0.06
        and (proof.get("bets") or 0) >= 300
        and (proof.get("roi_lo") or 0) > 0
        and (proof.get("brier_gain") or 0) > 0
        and (proof.get("log_loss_gain") or 0) > 0
        and (proof.get("live_bets") or 0) >= 300
        and (proof.get("live_roi_lo") or 0) > 0
        and (proof.get("clv_bets") or 0) >= 300
        and (proof.get("mean_clv") or 0) > 0
    )
