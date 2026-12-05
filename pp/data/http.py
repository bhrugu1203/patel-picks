"""One HTTP client for every data source: on-disk cache, per-host rate limits, retries, logging.

Rules it enforces:

* **Rate limits.** At most one request per ``min_interval`` seconds to each host (defaults below).
* **Retries.** Connection errors, 429 and 5xx are retried with exponential backoff, honouring
  ``Retry-After``. Other 4xx errors fail at once.
* **Cache.** Every successful response is saved to disk. A call with ``ttl`` returns the saved copy if
  it is younger than ``ttl`` seconds, without touching the network.
* **Stale fallback.** If the network fails and a saved copy exists, that copy is returned with
  ``stale=True`` so the caller can flag it. A failure with no saved copy raises :class:`FetchError`;
  it is never silently turned into "no data".
* **No secrets in logs or cache keys.** Query values named like keys or tokens are redacted.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlencode, urlsplit

import requests

from pp.log import get as get_logger
from pp.log import redact

log = get_logger("pp.http")

USER_AGENT = "patel-picks-pro/0.1 (personal analytics; low volume)"
DEFAULT_INTERVAL = 0.25
HOST_INTERVALS: dict[str, float] = {
    "baseballsavant.mlb.com": 3.0,  # slow and fragile; never hammer it
    "api.collegefootballdata.com": 1.0,
    "api.the-odds-api.com": 1.0,
    "www.sportsbookreviewsonline.com": 2.0,
    "barttorvik.com": 2.0,
    "moneypuck.com": 1.0,
}
RETRY_STATUS = frozenset({429, 500, 502, 503, 504})
SECRET_PARAMS = frozenset({"apikey", "api_key", "key", "token", "access_token", "secret"})


class FetchError(RuntimeError):
    """A request failed and there was no cached copy to fall back on."""


@dataclass(slots=True)
class FetchResult:
    """A response (live or cached)."""

    url: str
    status: int
    body: bytes
    headers: dict[str, str]
    fetched_at: float
    from_cache: bool = False
    stale: bool = False

    def json(self) -> Any:
        """Parse the body as JSON."""
        return json.loads(self.body)

    def text(self) -> str:
        """The body as UTF-8 text."""
        return self.body.decode("utf-8", errors="replace")


@dataclass
class HttpClient:
    """Shared client. Inject ``session``, ``clock`` and ``sleep`` in tests."""

    cache_dir: Path = Path("data/cache/http")
    session: requests.Session = field(default_factory=requests.Session)
    max_retries: int = 4
    backoff: float = 1.0
    timeout: float = 30.0
    clock: Callable[[], float] = time.time
    sleep: Callable[[float], None] = time.sleep
    _last_call: dict[str, float] = field(default_factory=dict)

    # ---------------------------------------------------------------- cache
    @staticmethod
    def cache_key(url: str, params: Mapping[str, Any] | None) -> str:
        """Stable key for a request, ignoring secret params so rotating a key keeps the cache."""
        clean = sorted((k, str(v)) for k, v in (params or {}).items() if k.lower() not in SECRET_PARAMS)
        return hashlib.sha256(f"{url}?{urlencode(clean)}".encode()).hexdigest()[:32]

    def _cache_path(self, url: str, key: str) -> Path:
        return self.cache_dir / (urlsplit(url).hostname or "unknown") / f"{key}.gz"

    def _read_cache(self, path: Path) -> FetchResult | None:
        """Cache files are gzip(one JSON metadata line + newline + raw body bytes)."""
        try:
            with gzip.open(path, "rb") as fh:
                raw = fh.read()
            head, body = raw.split(b"\n", 1)
            meta = json.loads(head)
        except (OSError, ValueError):
            return None
        return FetchResult(
            url=meta["url"],
            status=meta["status"],
            body=body,
            headers=meta["headers"],
            fetched_at=meta["fetched_at"],
            from_cache=True,
        )

    def _write_cache(self, path: Path, res: FetchResult) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        meta = {
            "url": redact(res.url),
            "status": res.status,
            "headers": res.headers,
            "fetched_at": res.fetched_at,
        }
        with gzip.open(tmp, "wb") as fh:
            fh.write(json.dumps(meta).encode("utf-8") + b"\n" + res.body)
        tmp.replace(path)

    def cached(self, url: str, params: Mapping[str, Any] | None, ttl: float) -> FetchResult | None:
        """The saved copy of a request if it is younger than ``ttl`` seconds, without any network call."""
        hit = self._read_cache(self._cache_path(url, self.cache_key(url, params)))
        if hit is not None and self.clock() - hit.fetched_at < ttl:
            return hit
        return None

    # ---------------------------------------------------------------- network
    def _throttle(self, host: str) -> None:
        gap = HOST_INTERVALS.get(host, DEFAULT_INTERVAL)
        last = self._last_call.get(host)
        if last is not None:
            wait = gap - (self.clock() - last)
            if wait > 0:
                self.sleep(wait)
        self._last_call[host] = self.clock()

    def _retry_wait(self, attempt: int, resp: requests.Response | None) -> float:
        if resp is not None:
            ra = resp.headers.get("Retry-After")
            if ra and ra.strip().isdigit():
                return min(float(ra), 120.0)
        return float(self.backoff * 2**attempt)

    def get(
        self,
        url: str,
        params: Mapping[str, Any] | None = None,
        *,
        ttl: float | None = None,
        headers: Mapping[str, str] | None = None,
        use_cache: bool = True,
    ) -> FetchResult:
        """GET ``url``.

        ``ttl``: seconds a cached copy stays fresh (``None`` = always go to the network first).
        ``use_cache=False`` skips the disk cache entirely (for responses that must never be stored).
        """
        key = self.cache_key(url, params)
        path = self._cache_path(url, key)
        host = urlsplit(url).hostname or "unknown"
        shown = redact(f"{url}?{urlencode(dict(params))}" if params else url)

        if use_cache and ttl is not None:
            cached = self._read_cache(path)
            if cached is not None and self.clock() - cached.fetched_at < ttl:
                log.info("cache hit  %s (age %.0fs)", shown, self.clock() - cached.fetched_at)
                return cached

        hdrs = {"User-Agent": USER_AGENT, "Accept": "application/json, text/csv, */*"}
        hdrs.update(headers or {})
        error = "unknown error"
        for attempt in range(self.max_retries + 1):
            self._throttle(host)
            start = self.clock()
            resp: requests.Response | None = None
            try:
                resp = self.session.get(url, params=params, headers=hdrs, timeout=self.timeout)
            except requests.RequestException as exc:
                error = f"{type(exc).__name__}: {exc}"
            else:
                ms = (self.clock() - start) * 1000
                log.info("GET %s -> %s %dB %.0fms", shown, resp.status_code, len(resp.content), ms)
                if resp.status_code < 400:
                    res = FetchResult(
                        url=resp.url or url,
                        status=resp.status_code,
                        body=resp.content,
                        headers={k.lower(): v for k, v in resp.headers.items() if k.lower() != "set-cookie"},
                        fetched_at=self.clock(),
                    )
                    if use_cache:
                        self._write_cache(path, res)
                    return res
                error = f"HTTP {resp.status_code}"
                if resp.status_code not in RETRY_STATUS:
                    break
            if attempt < self.max_retries:
                wait = self._retry_wait(attempt, resp)
                log.warning(
                    "retry %d/%d %s after %s (wait %.1fs)",
                    attempt + 1,
                    self.max_retries,
                    shown,
                    redact(error),
                    wait,
                )
                self.sleep(wait)

        cached = self._read_cache(path) if use_cache else None
        if cached is not None:
            cached.stale = True
            log.warning(
                "FAILED %s (%s); using cached copy from %.0fs ago",
                shown,
                redact(error),
                self.clock() - cached.fetched_at,
            )
            return cached
        log.error("FAILED %s (%s); no cached copy", shown, redact(error))
        raise FetchError(f"{shown}: {redact(error)}")
