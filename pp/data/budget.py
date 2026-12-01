"""Credit manager: keeps paid-by-credit APIs (The Odds API) inside their free monthly allowance.

How it decides:

* The API's own ``x-requests-remaining`` header is the source of truth; every call is logged to the
  ``credit_log`` table with its cost and the remaining balance.
* A reserve (default 10% of the monthly limit) is never spent automatically.
* The rest is spread evenly over the days left in the month: today's allowance is
  ``(remaining at start of today - reserve) / days left including today``. Unspent credit rolls forward
  because tomorrow's allowance is recomputed from what is actually left.
* ``priority="high"`` (e.g. a confirmation pull for a strong candidate) may use up to twice today's
  allowance, but never the reserve.

The free plan's quota resets monthly; months are counted in UTC from the 1st.
"""

from __future__ import annotations

import calendar
from collections.abc import Callable, Mapping
from datetime import UTC, datetime
from typing import Literal

from pp.data.store import Store, utcnow
from pp.log import get as get_logger

log = get_logger("pp.budget")

Priority = Literal["normal", "high"]


class BudgetExceeded(RuntimeError):
    """The call would break the free-tier budget, so it was not made."""


class CreditBudget:
    """Daily credit allowance for one provider."""

    def __init__(
        self,
        store: Store,
        provider: str = "odds_api",
        monthly_limit: int = 500,
        reserve_frac: float = 0.10,
        clock: Callable[[], datetime] = utcnow,
    ) -> None:
        if monthly_limit <= 0 or not 0.0 <= reserve_frac < 1.0:
            raise ValueError("monthly_limit must be > 0 and reserve_frac in [0, 1)")
        self.store = store
        self.provider = provider
        self.monthly_limit = monthly_limit
        self.reserve = int(round(monthly_limit * reserve_frac))
        self.clock = clock

    # ---------------------------------------------------------------- time
    def _month_start(self, now: datetime) -> datetime:
        return now.astimezone(UTC).replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    def _day_start(self, now: datetime) -> datetime:
        return now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)

    def days_left(self, now: datetime | None = None) -> int:
        """Days left in the month, including today."""
        n = (now or self.clock()).astimezone(UTC)
        return calendar.monthrange(n.year, n.month)[1] - n.day + 1

    # ---------------------------------------------------------------- state
    def _spent_since(self, since: datetime) -> int:
        rows = self.store.query(
            "SELECT coalesce(sum(cost), 0) AS s FROM credit_log WHERE provider = ? AND ts >= ?",
            [self.provider, since],
        )
        return int(rows[0]["s"])

    def spent_today(self) -> int:
        """Credits logged since midnight UTC."""
        return self._spent_since(self._day_start(self.clock()))

    def remaining(self) -> int:
        """Credits left this month: the latest reported balance, else the limit minus what we logged."""
        now = self.clock()
        rows = self.store.query(
            "SELECT remaining FROM credit_log WHERE provider = ? AND ts >= ? AND remaining IS NOT NULL "
            "ORDER BY ts DESC LIMIT 1",
            [self.provider, self._month_start(now)],
        )
        if rows:
            return int(rows[0]["remaining"])
        return max(0, self.monthly_limit - self._spent_since(self._month_start(now)))

    def allowance_today(self) -> float:
        """Credits budgeted for today (see module docstring)."""
        start_of_day = self.remaining() + self.spent_today()
        return max(0.0, (start_of_day - self.reserve) / self.days_left())

    def can_spend(self, cost: int, priority: Priority = "normal") -> bool:
        """Whether a call costing ``cost`` credits fits today's allowance and leaves the reserve intact."""
        if cost < 0:
            raise ValueError("cost must be >= 0")
        if cost == 0:
            return True
        if self.remaining() - cost < self.reserve:
            return False
        cap = self.allowance_today() * (2.0 if priority == "high" else 1.0)
        return self.spent_today() + cost <= cap

    def require(self, cost: int, what: str, priority: Priority = "normal") -> None:
        """Raise :class:`BudgetExceeded` unless ``can_spend``."""
        if not self.can_spend(cost, priority):
            msg = (
                f"{self.provider}: refusing {what} ({cost} credits); remaining {self.remaining()}, "
                f"spent today {self.spent_today()}, allowance {self.allowance_today():.1f}, "
                f"reserve {self.reserve}"
            )
            log.warning(msg)
            raise BudgetExceeded(msg)

    def record(self, endpoint: str, expected_cost: int, headers: Mapping[str, str] | None = None) -> int:
        """Log a completed call. Uses the API's reported cost and balance when the headers have them."""
        h = {k.lower(): v for k, v in (headers or {}).items()}

        def num(name: str) -> int | None:
            v = h.get(name)
            try:
                return int(float(v)) if v is not None else None
            except ValueError:
                return None

        cost = num("x-requests-last")
        cost = expected_cost if cost is None else cost
        remaining, used = num("x-requests-remaining"), num("x-requests-used")
        self.store.append(
            "credit_log",
            [
                {
                    "ts": self.clock(),
                    "provider": self.provider,
                    "endpoint": endpoint,
                    "cost": cost,
                    "remaining": remaining,
                    "used": used,
                }
            ],
        )
        log.info(
            "%s credits: %s cost %d, remaining %s",
            self.provider,
            endpoint,
            cost,
            remaining if remaining is not None else "?",
        )
        return cost
