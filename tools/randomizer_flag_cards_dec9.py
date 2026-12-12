"""Randomized cards for android/test_randomizer_flags_dec9.mjs (flag Dec 9). The flagged replays do not store their
randomized cards (only their ids), so the test rebuilds the flagged kinds of cards: dealt ones (a seed range and a
shape, kept when the text matches) and hand-made ones (a slot and its effects, as a dealt card stores them).

  python/python.exe -B tools/randomizer_flag_cards_dec9.py <spec.json> <out.json>

spec: {"deal": [{"seeds": [first, last], "shape": ["spell", "Equip"], "match": "regex", "max": 40}],
       "cards": [{"slot": "m_main", "name": "...", "effects": [...], "atk": 0, "level": 6}]}
out: {"deal": [[{card, script}, ...] per deal entry], "cards": [{card, script}, ...]}"""

import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import randomizer as R

# Seeds shell() tries before giving up on a slot.
SHELL_SEEDS = 400
# Dealt card ids: FIRST_ID + DEALT_ID_OFFSET + deal entry * IDS_PER_DEAL_ENTRY + seed * IDS_PER_SEED, so no two
# deal entries or seeds share an id.
DEALT_ID_OFFSET = 500000
IDS_PER_DEAL_ENTRY = 100000
IDS_PER_SEED = 100

# Card slot -> (kind, shape) asked of R.make_cards to deal a card of that slot.
SHAPES = {
    'm_main': ('monster', 'effect'),
    's_equip': ('spell', 'Equip'),
    's_normal': ('spell', 'Normal'),
    's_quick': ('spell', 'Quick-Play'),
    's_cont': ('spell', 'Continuous'),
    't_normal': ('trap', 'Normal'),
    't_cont': ('trap', 'Continuous'),
    't_counter': ('trap', 'Counter'),
}
# Ids for the hand-made cards; dealt cards number theirs from FIRST_ID + 500000 up, by block and seed.
ids = iter(range(R.FIRST_ID + 970000, R.FIRST_ID + 979999))


def shell(slot):
    """A copy of the first dealt card of this slot (a valid card to put other effects into)."""
    kind, shape = SHAPES[slot]
    for seed in range(SHELL_SEEDS):
        for card in R.make_cards(seed, [(kind, shape)] * 4):
            if card.get('slot') == slot and card.get('effects') is not None:
                return json.loads(json.dumps(card))
    raise SystemExit(f'no {slot} shell')


def made(spec):
    """A hand-made card: a shell of spec's slot with spec's stats and effects, its text written by the randomizer."""
    card = shell(spec['slot'])
    card['id'] = next(ids)
    for field in ('name', 'atk', 'defense', 'level', 'race', 'attribute'):
        if field in spec:
            card[field] = spec[field]
    card['effects'] = spec['effects']
    card['parts'] = {category: spec['effects'][0].get(category, []) for category in R.CATEGORIES}
    card['desc'] = R._deal_text(card)
    card['strings'] = R._strings(card)
    return R.as_game_card(card)


def dealt(entry, block):
    """The dealt cards over entry's seed range whose text matches entry['match'] (at most entry['max']), with their
    effects, parts and condition kinds. block keeps each deal entry's ids apart."""
    out = []
    kind, shape = entry['shape']
    for seed in range(*entry['seeds']):
        for card in R.make_cards(
            seed,
            [(kind, shape)] * entry.get('per_seed', 6),
            first_id=R.FIRST_ID + DEALT_ID_OFFSET + block * IDS_PER_DEAL_ENTRY + seed * IDS_PER_SEED,
        ):
            if re.search(entry['match'], card.get('desc', '')):
                out.append(
                    {
                        **R.as_game_card(card),
                        'effects': card.get('effects'),
                        'parts': card.get('parts'),
                        'cond_kinds': {
                            condition['k']: R.CONDS.get(condition['k'], {}).get('kind')
                            for effect in (card.get('effects') or [card.get('parts') or {}])
                            for condition in effect.get('conds', [])
                        },
                    }
                )
                if len(out) >= entry.get('max', 40):
                    return out
    return out


spec = json.loads(Path(sys.argv[1]).read_text(encoding='utf8'))
result = {
    'deal': [dealt(e, i) for i, e in enumerate(spec.get('deal', []))],
    'cards': [made(s) for s in spec.get('cards', [])],
}
Path(sys.argv[2]).write_text(json.dumps(result, ensure_ascii=False), encoding='utf8')
