"""Shadow Betting version numbers (user, 2026-11-29: "start numbering the shadow betting versions and naming them
Shadow-Betting-v1.0 [1.1/1.2/1.3/etc.]"; every push of an update gets the next one).

Players see v1.0, v1.1, v1.2... (file names Shadow-Betting-v1.0.apk / .zip, the release title, the bell's update notes).
The app's updaters compare three-part numbers, and the builds before this scheme were dated (2026.1129.2246), so each
public version also has an update number that is always higher than those: v<major>.<minor> -> 3000.<major>.<minor>
(v1.0 -> 3000.1.0, v1.1 -> 3000.1.1). The update number is the APK's versionName, build.json's "version", the manifest's
"version" and the "(v3000.1.0)" in the release title, so apps installed before the change still see every new build as newer.

tools/shadow-betting/VERSION holds the last published public version; tools/publish_shadow_betting.py publishes the next.
"""
import re
from pathlib import Path

FILE = Path(__file__).resolve().parent / 'shadow-betting' / 'VERSION'
BASE = 3000


def parse(public):
    m = re.fullmatch(r'v?(\d+)\.(\d+)', str(public).strip())
    if not m:
        raise ValueError(f'Shadow Betting versions look like 1.0, 1.1, 2.0 (got {public!r})')
    return int(m[1]), int(m[2])


def name(public):
    """The public name: v1.0."""
    major, minor = parse(public)
    return f'v{major}.{minor}'


def internal(public):
    """The update number the app and page compare: 3000.1.0 for v1.0."""
    major, minor = parse(public)
    return f'{BASE}.{major}.{minor}'


def public_of(update_number):
    """3000.1.0 -> 1.0 (None for an older dated build)."""
    m = re.fullmatch(r'v?(\d+)\.(\d+)\.(\d+)', str(update_number or ''))
    return f'{m[2]}.{m[3]}' if m and int(m[1]) == BASE else None


def current():
    """The last published public version ('' before the first one)."""
    return FILE.read_text(encoding='utf8').strip() if FILE.exists() else ''


def following(public=None):
    """The next version to publish: 1.0 first, then one minor number up each time."""
    last = current() if public is None else public
    if not last:
        return '1.0'
    major, minor = parse(last)
    return f'{major}.{minor + 1}'


def remember(public):
    FILE.write_text(name(public)[1:] + '\n', encoding='utf8', newline='\n')
