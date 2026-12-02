"""Credit guard for The Odds API (free tier, 500 credits a month). Run: python tests/test_books_budget.py
No network: the HTTP session is replaced by a fake that counts credits like the real API."""
import datetime as dt, os, pathlib, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from edge import books, ingest
ingest.DB = pathlib.Path(tempfile.mkdtemp()) / "edge.db"
os.environ["ODDS_API_KEY"] = "test-key"
os.environ.pop("ODDS_LEAGUES", None)
UTC = dt.timezone.utc

# --- allowance math
d = dt.date(2026, 12, 1)                       # 31 days left in December
assert books.week_allowance(500, 0, d) == int(450 * 7 / 31), books.week_allowance(500, 0, d)
assert books.week_allowance(500, 100, d) == 1  # a week's share is 101; 100 already spent
assert books.week_allowance(500, 200, d) == 0
assert books.week_allowance(60, 0, dt.date(2026, 12, 29)) == 10   # last days: everything above the reserve
assert books.week_allowance(40, 0, d) == 0     # below the reserve: spend nothing

class Resp:
    def __init__(self, code, js, headers): self.status_code, self._js, self.headers, self.text = code, js, headers, ""
    def json(self): return self._js

class FakeAPI:
    """Mimics The Odds API: events list is free, event odds cost one credit per market."""
    def __init__(self, remaining, events): self.remaining, self.events, self.odds_calls = remaining, events, []
    def get(self, url, params=None, timeout=None):
        h = {"x-requests-remaining": str(self.remaining)}
        if url.endswith("/events"):
            return Resp(200, self.events, h)
        cost = len(params["markets"].split(","))
        if cost > self.remaining:
            return Resp(429, {}, h)
        self.remaining -= cost
        self.odds_calls.append(url)
        eid = url.split("/events/")[1].split("/")[0]
        ev = next(e for e in self.events if e["id"] == eid)
        return Resp(200, {"id": eid, "home_team": "H", "away_team": "A", "commence_time": ev["commence_time"],
                          "bookmakers": [{"key": "fanduel", "markets": [{"key": "player_pass_yds", "outcomes": [
                              {"name": "Over", "description": "QB One", "point": 230.5, "price": -112},
                              {"name": "Under", "description": "QB One", "point": 230.5, "price": -108}]}]}]},
                    {"x-requests-remaining": str(self.remaining), "x-requests-last": str(cost)})

now = dt.datetime.now(UTC)
iso = lambda h: (now + dt.timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M:%SZ")
events = [{"id": f"g{i}", "commence_time": iso(h)} for i, h in enumerate([3, 20, 25, 60, 120, -2])]
api = FakeAPI(500, events)
books._session = api

# 1st run: only the 3 games within 26 hours are priced, 4 markets each = 12 credits
df, msg = books.fetch("nfl", hours_ahead=180)
assert len(api.odds_calls) == 3 and api.remaining == 488, (api.odds_calls, api.remaining)
assert set(df["event"]) == {"g0", "g1", "g2"} and len(df) == 6, df
assert "priced 3 new" in msg and "488 credits left" in msg, msg

# 2nd run (next 30-minute update): nothing new to price, saved prices still returned, 0 credits spent
df, msg = books.fetch("nfl", hours_ahead=180)
assert len(api.odds_calls) == 3 and api.remaining == 488 and len(df) == 6, msg

# NBA is not priced on the free plan by default: no calls at all
df, msg = books.fetch("nba")
assert df.empty and "not priced" in msg and len(api.odds_calls) == 3

# Games the free ESPN feed already prices are never bought
row = lambda price: ("p1", "Pass Yards", 0, 230.5, 230.5, price, price, None)
slate = [{"home_name": "Free Home", "props": [row(-110), row(-110), row(None)]},
         {"home_name": "Paid Home", "props": [row(None), row(None)]}]
assert books.free_priced(slate) == {books.norm_name("Free Home")}
ingest.DB = pathlib.Path(tempfile.mkdtemp()) / "edge.db"
evs = [{"id": "f1", "home_team": "Free Home", "commence_time": iso(5)},
       {"id": "p1", "home_team": "Paid Home", "commence_time": iso(5)}]
api3 = FakeAPI(500, evs); books._session = api3
df, msg = books.fetch("nfl", hours_ahead=180, free_homes=books.free_priced(slate))
assert len(api3.odds_calls) == 1 and "/p1/" in api3.odds_calls[0] and "1 game(s) already priced free" in msg, msg

# Low balance: the reserve is never touched
ingest.DB = pathlib.Path(tempfile.mkdtemp()) / "edge.db"
api2 = FakeAPI(55, events); books._session = api2
df, msg = books.fetch("nfl", hours_ahead=180)
assert api2.remaining >= books.RESERVE and "wait for credits" in msg, (api2.remaining, msg)

# A whole month of 30-minute runs never spends more than the month's credits
ingest.DB = pathlib.Path(tempfile.mkdtemp()) / "edge.db"
month = FakeAPI(500, [])
books._session = month
start = dt.datetime(2026, 12, 1, tzinfo=UTC)
real_dt = books.dt.datetime
class Clock(real_dt):
    t = start
    @classmethod
    def now(cls, tz=None): return cls.t
books.dt.datetime = Clock
# a heavy schedule: 16 games a week (Thursday, Sunday, Monday), all listed in advance
month.events = [{"id": f"w{w}g{i}", "commence_time": (dt.datetime(2026, 12, 3, 18, tzinfo=UTC)
                + dt.timedelta(days=7 * w + (0, 3, 4)[i % 3])).strftime("%Y-%m-%dT%H:%M:%SZ")}
                for w in range(5) for i in range(16)]
in_dec = sum(e["commence_time"] < "2027-01-01" for e in month.events)
skips = 0
for day in range(31):
    for half in range(48):
        Clock.t = start + dt.timedelta(days=day, minutes=30 * half)
        _df, _m = books.fetch("nfl", hours_ahead=180)
        skips += "wait" in _m
books.dt.datetime = real_dt
spent = 500 - month.remaining
assert month.remaining >= books.RESERVE, month.remaining
print(f"month simulation: {len(month.odds_calls)} of {in_dec} December games priced, {spent} credits spent, "
      f"{month.remaining} left, {skips} runs had to wait")
print("books budget: all checks passed")
