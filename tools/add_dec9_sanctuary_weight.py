"""Sanctuary in the Sky is pulled more often in every pack that has it (the user, 2026-12-09: "make sanctuary in the
sky less rare overall in any pack it shows up in").

Each pack keeps its slot (Rare stays Rare, Common stays Common). The card gets a x3 rarity weight in the pack's
`rarity_weights`, which card_rarity.choose applies to both the premium and the common draws.

Re-running changes nothing. Afterwards regenerate the Draft catalog (tools/build_android.py does it); the Draft
character packs changed, so the rooms Worker needs a deploy at release.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
# The Sanctuary in the Sky card id; WEIGHT = drawn 3 times as often as a weight-1 card of the same slot.
SANCTUARY = 56433456
WEIGHT = 3


def main():
    """Sets the weight in every pack that holds the card, plus the two Millennium Puzzle packs filled at load."""
    path = ROOT / 'data/packs.json'
    packs = json.loads(path.read_text(encoding='utf8'))
    changed = []
    for pack in packs:
        # The Green (every Spell) and Purple (every card) Millennium Puzzle packs are filled in content.py at load,
        # so the card is not in their lists here; their rarity_weights still apply.
        if SANCTUARY not in pack.get('common', []) + pack.get('rare', []) and pack['id'] not in ('WC4-20', 'WC4-23'):
            continue
        weights = pack.setdefault('rarity_weights', {})
        if weights.get(str(SANCTUARY)) != WEIGHT:
            weights[str(SANCTUARY)] = WEIGHT
            changed.append(pack['id'])
    if changed:
        path.write_text(json.dumps(packs, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print('weighted in', changed or 'nothing new')


if __name__ == '__main__':
    main()
