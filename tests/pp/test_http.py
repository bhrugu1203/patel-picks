"""HTTP client: caching, retries, stale fallback, throttling and secret redaction (no network)."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import pytest
import requests

from pp.data.http import FetchError, HttpClient
from pp.log import redact


class FakeResponse:
    def __init__(self, status: int, body: bytes = b"{}", headers: dict[str, str] | None = None) -> None:
        self.status_code = status
        self.content = body
        self.headers = headers or {}
        self.url = ""


class FakeSession:
    """Plays back a script of responses (or exceptions) and records every call."""

    def __init__(self, script: list[FakeResponse | Exception]) -> None:
        self.script = list(script)
        self.calls: list[dict[str, Any]] = []

    def get(self, url: str, **kw: Any) -> FakeResponse:
        self.calls.append({"url": url, **kw})
        item = self.script.pop(0)
        if isinstance(item, Exception):
            raise item
        item.url = url
        return item


class Clock:
    def __init__(self) -> None:
        self.t = 1_000_000.0
        self.slept: list[float] = []

    def now(self) -> float:
        return self.t

    def sleep(self, s: float) -> None:
        self.slept.append(s)
        self.t += s


def make(tmp_path: Path, script: list[FakeResponse | Exception]) -> tuple[HttpClient, FakeSession, Clock]:
    sess, clock = FakeSession(script), Clock()
    client = HttpClient(cache_dir=tmp_path, session=sess, clock=clock.now, sleep=clock.sleep)  # type: ignore[arg-type]
    return client, sess, clock


URL = "https://example.com/api"


def test_success_is_cached_and_ttl_hit_skips_network(tmp_path: Path) -> None:
    client, sess, clock = make(tmp_path, [FakeResponse(200, b'{"a": 1}', {"X-Requests-Remaining": "9"})])
    res = client.get(URL, {"q": 1})
    assert res.json() == {"a": 1} and not res.from_cache
    assert res.headers["x-requests-remaining"] == "9"
    clock.t += 10
    again = client.get(URL, {"q": 1}, ttl=60)
    assert again.from_cache and again.json() == {"a": 1}
    assert len(sess.calls) == 1


def test_expired_ttl_goes_to_network(tmp_path: Path) -> None:
    client, sess, clock = make(tmp_path, [FakeResponse(200, b"1"), FakeResponse(200, b"2")])
    client.get(URL)
    clock.t += 120
    assert client.get(URL, ttl=60).body == b"2"
    assert len(sess.calls) == 2


def test_retries_5xx_then_succeeds_with_backoff(tmp_path: Path) -> None:
    client, sess, clock = make(tmp_path, [FakeResponse(503), FakeResponse(502), FakeResponse(200, b"ok")])
    assert client.get(URL).body == b"ok"
    assert len(sess.calls) == 3
    assert 1.0 in clock.slept and 2.0 in clock.slept  # backoff 1s then 2s


def test_retry_after_header_is_honoured(tmp_path: Path) -> None:
    client, _, clock = make(tmp_path, [FakeResponse(429, headers={"Retry-After": "7"}), FakeResponse(200)])
    client.get(URL)
    assert 7.0 in clock.slept


def test_connection_error_is_retried(tmp_path: Path) -> None:
    client, sess, _ = make(tmp_path, [requests.ConnectionError("boom"), FakeResponse(200, b"ok")])
    assert client.get(URL).body == b"ok"
    assert len(sess.calls) == 2


def test_404_fails_fast_without_cache(tmp_path: Path) -> None:
    client, sess, _ = make(tmp_path, [FakeResponse(404)])
    with pytest.raises(FetchError, match="HTTP 404"):
        client.get(URL)
    assert len(sess.calls) == 1


def test_failure_falls_back_to_stale_cache(tmp_path: Path) -> None:
    client, _, _ = make(tmp_path, [FakeResponse(200, b"good"), FakeResponse(404)])
    client.get(URL)
    res = client.get(URL)
    assert res.stale and res.from_cache and res.body == b"good"


def test_all_retries_exhausted_raises(tmp_path: Path) -> None:
    client, sess, _ = make(tmp_path, [FakeResponse(500)] * 5)
    with pytest.raises(FetchError):
        client.get(URL)
    assert len(sess.calls) == 5


def test_use_cache_false_never_writes(tmp_path: Path) -> None:
    client, _, _ = make(tmp_path, [FakeResponse(200, b"x"), FakeResponse(500)] + [FakeResponse(500)] * 4)
    client.get(URL, use_cache=False)
    assert not any(tmp_path.rglob("*.gz"))
    with pytest.raises(FetchError):
        client.get(URL, use_cache=False)


def test_binary_body_round_trips(tmp_path: Path) -> None:
    blob = bytes(range(256)) * 4 + b"\n\n\x00"
    client, _, _ = make(tmp_path, [FakeResponse(200, blob)])
    client.get(URL)
    assert client.get(URL, ttl=1e9).body == blob


def test_corrupt_cache_file_is_ignored(tmp_path: Path) -> None:
    client, _, _ = make(tmp_path, [FakeResponse(200, b"fresh")])
    path = client._cache_path(URL, client.cache_key(URL, None))
    path.parent.mkdir(parents=True)
    path.write_bytes(b"not gzip")
    assert client.get(URL, ttl=1e9).body == b"fresh"


def test_throttle_spaces_calls_to_same_host(tmp_path: Path) -> None:
    client, _, clock = make(tmp_path, [FakeResponse(200), FakeResponse(200)])
    client.get(URL)
    client.get(URL + "/2")
    assert clock.slept and clock.slept[0] == pytest.approx(0.25)


def test_secrets_never_reach_cache_key_or_logs(tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    client, _, _ = make(tmp_path, [FakeResponse(200)])
    assert client.cache_key(URL, {"apiKey": "SECRET1", "s": 1}) == client.cache_key(
        URL, {"apiKey": "x", "s": 1}
    )
    with caplog.at_level(logging.INFO):
        client.get(URL, {"apiKey": "SECRET1", "markets": "h2h"})
    assert "SECRET1" not in caplog.text and "apiKey=***" in caplog.text
    for f in tmp_path.rglob("*.gz"):
        import gzip

        assert b"SECRET1" not in gzip.decompress(f.read_bytes())


def test_redact() -> None:
    assert (
        redact("https://x/y?apiKey=abc&markets=h2h&token=zz")
        == "https://x/y?apiKey=***&markets=h2h&token=***"
    )
