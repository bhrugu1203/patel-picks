"""Local .env loading."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from pp.config import load_dotenv


def test_load_dotenv(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    for k in ("PP_A", "PP_B", "PP_C", "PP_EMPTY"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("PP_KEEP", "original")
    f = tmp_path / ".env"
    f.write_text(
        "# comment\n\nPP_A=1\nexport PP_B=\"two words\"\nPP_C='x'\nPP_EMPTY=\nPP_KEEP=new\nnot a line\n"
    )
    assert load_dotenv(f) == 3
    assert (os.environ["PP_A"], os.environ["PP_B"], os.environ["PP_C"]) == ("1", "two words", "x")
    assert os.environ["PP_KEEP"] == "original" and "PP_EMPTY" not in os.environ
    assert load_dotenv(tmp_path / "missing") == 0
