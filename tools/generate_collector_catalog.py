"""Keep the service's legal card IDs in sync with the actual game catalog.

Run by tools/build_android.py sync() (or python tools/generate_collector_catalog.py [--draft-relics]). Writes what the
rooms Worker (multiplayer/cloudflare) bundles, so a change here needs a Worker deploy at release:
draft-catalog.json (Draft characters, packs and card weights), draft-relics.json and collector-cards.json (every
card's id, name, type and alias), and the card limits inside android/web/collector-rules.js.
"""

from pathlib import Path
import json, sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import campaign


def generate():
    """Writes the Draft and collector catalogs (see the module docstring)."""
    import content, card_rarity

    ids = lambda names: [campaign.BY_NAME[n]['id'] for n in names]

    # A second loadout carries its own signature card ids (Draft Duels, user 2026-11-16).
    def character(i):
        c = dict(content.CHARACTERS[i], id=i, signatures=ids(content.CHARACTERS[i]['cards']))
        if c.get('alternate'):
            c['alternate'] = dict(c['alternate'], signatures=ids(c['alternate'].get('cards', [])))
        return c

    draft = {
        'characters': [character(i) for i in content.PLAYABLE_IDS],
        'packs': content.PACKS,
        # Card id -> pull weight, only for cards whose weight is not 1 (card_rarity.weight).
        'weights': {
            str(c['id']): card_rarity.weight(c['id']) for c in campaign.CARDS if card_rarity.weight(c['id']) != 1
        },
    }
    (ROOT / 'multiplayer/cloudflare/draft-catalog.json').write_text(
        json.dumps(draft, separators=(',', ':')), encoding='utf-8'
    )
    generate_draft_relics()
    cards = [
        {
            'id': c['id'],
            'name': c['name'],
            'type': c['type'],
            'data': {'type': c['data']['type'], 'alias': c['data'].get('alias', 0)},
        }
        for c in campaign.CARDS
    ]
    (ROOT / 'multiplayer/cloudflare/collector-cards.json').write_text(
        json.dumps(cards, separators=(',', ':')), encoding='utf-8'
    )
    rules = json.loads((ROOT / 'data/collector-banlist.json').read_text(encoding='utf8'))
    limits = {c['id']: rules['names'][c['name']] for c in campaign.CARDS if c['name'] in rules['names']}
    path = ROOT / 'android/web/collector-rules.js'
    source = path.read_text(encoding='utf-8')
    # The limits (card id -> copies allowed) are the JSON inside the first Object.freeze(...) of collector-rules.js
    # (LIMITS); only that part is replaced, so LIMITS must stay the first one in that file.
    start = source.index('Object.freeze(') + len('Object.freeze(')
    end = source.index(');', start)
    path.write_text(source[:start] + json.dumps(limits) + source[end:], encoding='utf-8')


def released_version():
    """The newest released game version (highest vX.Y.Z git tag); VERSION when git has no tags."""
    import subprocess

    try:
        tags = subprocess.run(
            ['git', 'tag', '-l', 'v*'], cwd=ROOT, capture_output=True, text=True, check=True
        ).stdout.split()
    except Exception:
        tags = []
    parse = lambda v: tuple(int(x) for x in v.split('.'))
    versions = [t[1:] for t in tags if all(x.isdigit() for x in t[1:].split('.'))]
    return max(versions, key=parse) if versions else (ROOT / 'VERSION').read_text().strip()


def generate_draft_relics():
    """Relics the Draft Screen may offer, with their rarity weights (draft_relics.offers); the Worker reads this list.
    Discord Dec 10 (Ekkoz): the rooms Worker deploys before the clients and offered the new relics to rooms of the
    previous version, whose clients have no name or art for them ("ritual_archive" on a broken picture). A relic that
    is new since the last released version gets after=<that version>: the Worker offers it only to rooms on a newer
    version. Relics already in the list keep their after (or none)."""
    import draft_relics

    path = ROOT / 'multiplayer/cloudflare/draft-relics.json'
    try:
        old = {r['key']: r.get('after') for r in json.loads(path.read_text(encoding='utf-8'))}
    except (OSError, ValueError):
        old = {}
    released = released_version()
    rows = []
    offers = draft_relics.offers()
    # Every offered relic needs a name and artwork in the clients' content (Discord Dec 10): stop the build otherwise.
    import content

    broken = [
        r['key']
        for r in offers
        if r['key'] not in content.ARTIFACTS or not (content.ART_INFO.get(r['key']) or {}).get('art')
    ]
    if broken:
        raise SystemExit('Draft relics without a name or artwork in content: ' + ', '.join(broken))
    for row in offers:
        after = old.get(row['key']) if row['key'] in old or not old else released
        rows.append(dict(row, after=after) if after else row)
    path.write_text(json.dumps(rows), encoding='utf-8')


if __name__ == '__main__':
    if '--draft-relics' in sys.argv:
        generate_draft_relics()
    else:
        generate()
