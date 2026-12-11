"""Joey Wheeler's pack gets the Red-Eyes Fusions and their materials (Discord 2026-12-03, Team Rokket: "Joey pack
lacks Red-Eyes fusions"; the user, 2026-12-07: "add all of the materials as well, make summoned skull just a little
rare and meteor dragon not rare. The added fusions should be rare").

- Black Skull Dragon (Summoned Skull + Red-Eyes Black Dragon) and Meteor Black Dragon (Red-Eyes Black Dragon +
  Meteor Dragon): Rare.
- Summoned Skull: Rare, but weighted x2 in the pack so it comes up more often than the other Rares ("just a little rare").
- Meteor Dragon: Common.
Red-Eyes Black Dragon is already in the pack (Rare).

Re-running changes nothing. Afterwards regenerate the Draft catalog (tools/build_android.py does it), which means a
rooms Worker deploy at release.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACK = 'DRAFT-JOEY-WHEELER'
SUMMONED_SKULL, METEOR_DRAGON = 70781052, 64271667
BLACK_SKULL_DRAGON, METEOR_BLACK_DRAGON = 11901678, 90660762
# Pack pool ('common' or 'rare' list of the pack in data/packs.json) -> card ids added to it.
ADD = {'common': (METEOR_DRAGON,), 'rare': (SUMMONED_SKULL, BLACK_SKULL_DRAGON, METEOR_BLACK_DRAGON)}
# Card id -> rarity weight inside its slot (card_rarity.choose; 2 = drawn twice as often as a weight-1 card).
WEIGHTS = {SUMMONED_SKULL: 2}


def main():
    """Adds the cards with their rarity labels (Rares also to rare_display) and sets the weights in data/packs.json."""
    path = ROOT / 'data/packs.json'
    packs = json.loads(path.read_text(encoding='utf8'))
    pack = next(p for p in packs if p['id'] == PACK)
    changed = False
    for pool, ids in ADD.items():
        for cid in ids:
            if cid in pack['common'] or cid in pack['rare']:
                continue
            pack[pool].append(cid)
            pack.setdefault('rarities', {})[str(cid)] = ['Rare' if pool == 'rare' else 'Common']
            if pool == 'rare':
                pack.setdefault('rare_display', []).append(cid)
            changed = True
            print('added', PACK, pool, cid)
    for cid, weight in WEIGHTS.items():
        if pack.setdefault('rarity_weights', {}).get(str(cid)) != weight:
            pack['rarity_weights'][str(cid)] = weight
            changed = True
    if changed:
        path.write_text(json.dumps(packs, ensure_ascii=False, indent=2) + '\n', encoding='utf8')


if __name__ == '__main__':
    main()
