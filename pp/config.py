"""Settings from the environment. Locally, a ``.env`` file (see ``.env.example``) is read first."""

from __future__ import annotations

import os
from pathlib import Path


def load_dotenv(path: Path | str = ".env") -> int:
    """Set ``KEY=value`` lines from ``path`` into ``os.environ`` without overriding existing values.

    Blank lines and ``#`` comments are skipped; surrounding quotes are removed. Returns how many
    variables were set. A missing file is fine (GitHub Actions uses secrets instead).
    """
    p = Path(path)
    if not p.is_file():
        return 0
    n = 0
    for raw in p.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key, value = key.strip().removeprefix("export ").strip(), value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
            value = value[1:-1]
        if key and value and key not in os.environ:
            os.environ[key] = value
            n += 1
    return n
