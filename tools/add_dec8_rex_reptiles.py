"""Rex Raptor's second loadout becomes the Reptile loadout "Cold-Blooded Survivors" (user, 2026-12-08), replacing Fossil
Graveyard. It starts with the Mimicry relic (variant_relics.py) and Ultra Evolution Pill, Sinister Serpent and Gogiga
Gagagigo; its support packs are Expert Edition Volume.2 and Storm Tide. His pack itself was reworked by
tools/rework_dec8_rex_pack.py (Dinosaurs and Reptiles), so every card named here is already in it; Fossil Graveyard's
additions stay there too.

The hidden loadout relics (data/loadout-relics.json) are secret: never shown to players or in patch notes. The main
Dinosaur loadout's list stays as it was.

Usage: python tools/add_dec8_rex_reptiles.py   (re-running changes nothing)
"""

import json, runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Writes retry when another program briefly holds the file (tools/safe_write.py).
runpy.run_path(str(ROOT / 'tools/safe_write.py'))['install']()
# Rex Raptor's character id: his key in data/character-variants.json 'variants'.
REX = '8'
# The loadout entry as data/character-variants.json stores it; JP-EE2 is Expert Edition Volume.2, the card names
# must match data/era-cards.json.
LOADOUT = {
    'name': 'Cold-Blooded Survivors',
    'starting_relic': 'mimicry',
    'supporting_packs': ['JP-EE2', 'CUSTOM-STORM-TIDE'],
    'cards': ['Ultra Evolution Pill', 'Sinister Serpent', 'Gogiga Gagagigo'],
    'pack_additions': [
        'Ultra Evolution Pill',
        'Sinister Serpent',
        'Gogiga Gagagigo',
        'Giga Gagagigo',
        'Gagagigo',
        'Mechaleon',
        'Granadora',
        'Embodiment of Apophis',
    ],
    'background_card': 'Gogiga Gagagigo',
    'background': 'character-backgrounds/variant-8.jpg',
}
HIDDEN = {'8:1': ['cold_blood', 'fossil', 'stampede', 'field_amplifier', 'tide']}


def main():
    """Writes the loadout, then checks that every card it adds is already in Rex Raptor's pack."""
    path = ROOT / 'data/character-variants.json'
    variants = json.loads(path.read_text(encoding='utf8'))
    variants['variants'][REX] = LOADOUT
    path.write_text(json.dumps(variants, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    # data/loadout-relics.json keeps one loadout per line: replace those lines only.
    path = ROOT / 'data/loadout-relics.json'
    lines = path.read_text(encoding='utf8').split('\n')
    for i, line in enumerate(lines):
        for slot, relics in HIDDEN.items():
            if line.startswith(f' "{slot}": '):
                lines[i] = f' "{slot}": ' + json.dumps(relics) + (',' if line.rstrip().endswith(',') else '')
    text = '\n'.join(lines)
    assert all(json.loads(text)[slot] == relics for slot, relics in HIDDEN.items())
    path.write_text(text, encoding='utf8')
    ids = {c['name']: c['id'] for c in json.loads((ROOT / 'data/era-cards.json').read_text(encoding='utf8'))}
    pack = next(
        p for p in json.loads((ROOT / 'data/packs.json').read_text(encoding='utf8')) if p['id'] == 'DRAFT-REX-RAPTOR'
    )
    missing = [n for n in LOADOUT['pack_additions'] if ids[n] not in pack['common'] and ids[n] not in pack['rare']]
    assert not missing, f'Not in Rex Raptor\'s pack (run tools/rework_dec8_rex_pack.py): {missing}'


if __name__ == '__main__':
    main()
