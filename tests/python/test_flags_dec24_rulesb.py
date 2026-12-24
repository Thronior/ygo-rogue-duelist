"""Review Dec 24 (rulesb), item 29: only one game activity runs on Android after an update.

Discord promise (Dec 24): after an update, UpdateActivity's Play button and a launcher tap could each start a
MainActivity, so two copies of the game wrote the same save. MainActivity is singleTask and Play reuses its task.
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_main_activity_is_single_task():
    manifest = (ROOT / "android/AndroidManifest.xml").read_text(encoding="utf8")
    activity = re.search(r'<activity android:name="\.MainActivity"[^>]*>', manifest)
    assert activity, "MainActivity is missing from the manifest"
    assert 'android:launchMode="singleTask"' in activity.group(0)


def test_update_play_button_reuses_the_game_task():
    source = (ROOT / "android/src/com/shadowrun/game/UpdateActivity.java").read_text(
        encoding="utf8"
    )
    play = re.search(
        r"new Intent\(this,MainActivity\.class\)\.addFlags\(([^)]*)\)", source
    )
    assert play, "UpdateActivity's Play button no longer starts MainActivity"
    assert "FLAG_ACTIVITY_NEW_TASK" in play.group(1)
    assert "FLAG_ACTIVITY_CLEAR_TOP" in play.group(1)
