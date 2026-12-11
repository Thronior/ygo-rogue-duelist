"""Snapshot shared UC opponents at release time, never during gameplay.

tools/build_release.py runs it (python -B tools/refresh_fallen_collectors.py): downloads the fallen Ultimate Collectors
from the rooms Worker and merges them into data/fallen-collectors.json, which ships with the game. Collectors already
in the file keep their opponent id; new ones get the next free id after the game's characters.
"""

import json, sys, urllib.error, urllib.request
from pathlib import Path
from datetime import datetime, timezone
import safe_write

safe_write.install()
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def refresh(rows=None):
    """Merges `rows` (default: the server's list) into data/fallen-collectors.json and returns the file's data."""
    import content, fallen_collectors

    if rows is None:
        config = json.loads((ROOT / 'android/web/multiplayer-config.json').read_text())
        # /v2 is the current path; the legacy path still answers on a service deployed before it.
        # The rooms Worker only answers signed official builds (multiplayer/shared/official-build.mjs; the unsigned grace
        # period ended 2026-12-01 23:00 UTC), so send the build ID and signature the game sends (android/web/servers.js).
        import re, urllib.parse

        signed = re.search(
            r'officialBuild=\{id:"([^"]*)",sig:"([^"]*)"\}',
            (ROOT / 'android/web/official-build.js').read_text(encoding='utf8'),
        )
        query = (
            '?' + urllib.parse.urlencode({'b': signed.group(1), 's': signed.group(2)})
            if signed and signed.group(2)
            else ''
        )
        for path in ('/v2/collector/fallen', '/collector/fallen'):
            req = urllib.request.Request(
                config['signalingUrl'].rstrip('/') + path + query,
                data=b'{}',
                headers={'Content-Type': 'application/json', 'User-Agent': 'YGO-release'},
            )
            try:
                with urllib.request.urlopen(req, timeout=60) as response:
                    data = json.load(response)
                break
            except urllib.error.HTTPError as error:
                if error.code != 404 or path == '/collector/fallen':
                    raise
        if not isinstance(data.get('fallen'), list):
            raise ValueError('Invalid shared Collector response')
        rows = data['fallen']
    target = ROOT / 'data/fallen-collectors.json'
    old = json.loads(target.read_text(encoding='utf8'))['opponents'] if target.exists() else []
    combined = {}
    for row in fallen_collectors.sanitize(old + rows):
        combined[row['id'] or json.dumps(row, sort_keys=True)] = row
    identities = {row['id']: row['opponent_id'] for row in old}
    next_id = max([len(content.CHARACTERS) - 1, *identities.values()]) + 1
    for row in combined.values():
        if row['id'] not in identities:
            identities[row['id']] = next_id
            next_id += 1
        row['opponent_id'] = identities[row['id']]
    opponents = sorted(combined.values(), key=lambda row: row['opponent_id'])
    data = {
        'schema': 1,
        'source': 'shared-ultimate-collector-registry',
        'updatedAt': datetime.now(timezone.utc).isoformat(),
        'opponents': opponents,
    }
    # Keep the previous roster intact if the request or validation fails.
    temporary = target.with_suffix('.tmp')
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    temporary.replace(target)
    print(f'Bundled {len(opponents)} shared Ultimate Collector opponents; received {len(rows)} server records.')
    return data


if __name__ == '__main__':
    refresh()
