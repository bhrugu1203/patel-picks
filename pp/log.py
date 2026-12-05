"""Logging setup shared by every command.

One line per event, UTC timestamps, so GitHub Actions logs read cleanly. Every data pull logs its
host, path, status, size, time and cache outcome (see :mod:`pp.data.http`).
"""

from __future__ import annotations

import logging
import os
import re
import sys
import time

_SECRET_PARAM = re.compile(r"(?i)\b(api_?key|apikey|key|token|access_token|secret)=([^&\s]+)")


def redact(text: str) -> str:
    """Hide secret query-string values (``apiKey=abc`` -> ``apiKey=***``) before anything is logged."""
    return _SECRET_PARAM.sub(r"\1=***", text)


class _RedactingFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return redact(super().format(record))


def setup(level: str | None = None) -> None:
    """Configure root logging once. Level comes from ``level``, else ``PP_LOG_LEVEL``, else INFO."""
    root = logging.getLogger()
    if any(getattr(h, "_pp", False) for h in root.handlers):
        return
    handler = logging.StreamHandler(sys.stdout)
    handler._pp = True  # type: ignore[attr-defined]
    fmt = _RedactingFormatter("%(asctime)sZ %(levelname)-5s %(name)s | %(message)s", "%Y-%m-%dT%H:%M:%S")
    fmt.converter = time.gmtime
    handler.setFormatter(fmt)
    root.addHandler(handler)
    root.setLevel((level or os.environ.get("PP_LOG_LEVEL") or "INFO").upper())


def get(name: str) -> logging.Logger:
    """A named logger, e.g. ``get("pp.http")``."""
    return logging.getLogger(name)
