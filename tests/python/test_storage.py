"""Save files: versioned JSON envelopes, atomic replacement and a last-known-good backup."""

import json

import storage


def test_write_then_read_round_trips(save_dir):
    path = save_dir / "settings.json"
    value = {"music": 0.5, "language": "en", "list": [1, 2, 3]}
    storage.write(path, value)
    assert storage.read(path) == value


def test_written_file_is_a_checksummed_envelope(save_dir):
    path = save_dir / "settings.json"
    storage.write(path, {"a": 1})
    envelope = json.loads(path.read_text(encoding="utf8"))
    assert envelope["schema"] == 1
    assert envelope["payload"] == {"a": 1}
    assert len(envelope["sha256"]) == 64


def test_missing_file_returns_default(save_dir):
    assert storage.read(save_dir / "nothing.json", default={"x": 1}) == {"x": 1}


def test_second_write_keeps_previous_value_as_backup(save_dir):
    path = save_dir / "settings.json"
    storage.write(path, {"v": 1})
    storage.write(path, {"v": 2})
    assert storage.read(path) == {"v": 2}
    assert storage.read(path.with_suffix(".bak")) == {"v": 1}


def test_corrupt_save_falls_back_to_backup(save_dir):
    path = save_dir / "settings.json"
    storage.write(path, {"v": 1})
    storage.write(path, {"v": 2})
    path.write_text("{ this is not json", encoding="utf8")
    assert storage.read(path) == {"v": 1}


def test_tampered_payload_fails_checksum_and_falls_back(save_dir):
    path = save_dir / "settings.json"
    storage.write(path, {"gold": 10})
    storage.write(path, {"gold": 20})
    envelope = json.loads(path.read_text(encoding="utf8"))
    envelope["payload"]["gold"] = 99999
    path.write_text(json.dumps(envelope), encoding="utf8")
    assert storage.read(path) == {"gold": 10}


def test_validate_rejects_and_falls_back(save_dir):
    path = save_dir / "settings.json"
    storage.write(path, {"ok": True})
    storage.write(path, {"ok": False})
    assert storage.read(path, validate=lambda v: v["ok"]) == {"ok": True}


def test_no_temporary_files_left_behind(save_dir):
    path = save_dir / "settings.json"
    for i in range(3):
        storage.write(path, {"i": i})
    assert sorted(p.name for p in save_dir.iterdir()) == [
        "settings.bak",
        "settings.json",
    ]


def test_profile_on_empty_save_has_defaults(save_dir):
    profile = storage.profile()
    assert profile["unlocked"] == [0, 1]
    assert profile["wins"] == 0
    assert profile["runs"] == 0


def test_profile_repairs_damaged_parts_and_keeps_good_ones(save_dir):
    storage.write(
        save_dir / "profile.json",
        {"wins": None, "unlocked": "broken", "run_history": None, "victories": 7},
    )
    profile = storage.profile()
    assert profile["wins"] == 0
    assert profile["unlocked"] == [0, 1]
    assert profile["run_history"] == []
    assert profile["victories"] == 7
