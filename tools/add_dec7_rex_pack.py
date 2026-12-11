"""Rex Raptor's pack loses Insect Armor with Laser Cannon (Discord 2026-12-05, Eriko: an Insect equip with no Insect
in the pack; the user: "This is a fragment of that. Will remove"). The card was a coverage addition, so it also leaves
data/character-pack-coverage-additions.json. Weevil's pack and Savage Wilds keep it.

Re-running changes nothing. Afterwards regenerate the Draft catalog (tools/build_android.py does it), which means a
rooms Worker deploy at release.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INSECT_ARMOR = 3492538
# Pack id -> card ids taken out of every list of that pack.
REMOVE = {'DRAFT-REX-RAPTOR': (INSECT_ARMOR,)}


def main():
    """Removes the cards from data/packs.json."""
    path = ROOT / 'data/packs.json'
    packs = json.loads(path.read_text(encoding='utf8'))
    changed = False
    for pack in packs:
        for cid in REMOVE.get(pack['id'], ()):
            for key in ('common', 'rare', 'rare_display'):
                if cid in pack.get(key, []):
                    pack[key] = [x for x in pack[key] if x != cid]
                    changed = True
                    print('removed', pack['id'], key, cid)
            if pack.get('rarities', {}).pop(str(cid), None) is not None:
                changed = True
    if changed:
        path.write_text(json.dumps(packs, ensure_ascii=False, indent=2) + '\n', encoding='utf8')


if __name__ == '__main__':
    main()
