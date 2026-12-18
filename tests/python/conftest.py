"""Shared pytest setup for the campaign rules in game/.

Every test runs against its own empty save folder: storage.ROOT and campaign.SAVE point into tmp_path, so no test can
read or write the player's real saves/ (profile.json there must be preserved). A session check fails the run if
anything in saves/ changed anyway.
"""

from pathlib import Path

import game_path

# The folders of game/ (pyproject.toml puts game/ itself on sys.path).
game_path.install()

import campaign  # noqa: E402
import pytest  # noqa: E402
import storage  # noqa: E402

REAL_SAVES = Path(__file__).resolve().parents[2] / "saves"


def _snapshot():
    if not REAL_SAVES.exists():
        return {}
    return {
        p.relative_to(REAL_SAVES).as_posix(): (p.stat().st_size, p.stat().st_mtime_ns)
        for p in REAL_SAVES.rglob("*")
        if p.is_file()
    }


def pytest_sessionstart(session):
    session.config._real_saves = _snapshot()


def pytest_sessionfinish(session, exitstatus):
    if _snapshot() != session.config._real_saves:
        session.exitstatus = pytest.ExitCode.TESTS_FAILED
        print(
            "\nERROR: a test changed the real saves/ folder; it must use the save_dir fixture."
        )


@pytest.fixture(autouse=True)
def save_dir(tmp_path, monkeypatch):
    """An empty save folder for this test (what storage.ROOT points to)."""
    root = tmp_path / "saves"
    root.mkdir()
    monkeypatch.setattr(storage, "ROOT", root)
    monkeypatch.setattr(campaign, "SAVE", root / "run.json")
    # Per-path caches of checked and written save text must not leak between tests.
    monkeypatch.setattr(storage, "_checked", {})
    monkeypatch.setattr(storage, "_written", {})
    return root
