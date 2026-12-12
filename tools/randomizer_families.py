"""How often each family of effects appears on generated cards against the game's real cards (user, Nov 19: no kind of
effect, gambles for one, should be more common than on real cards). Families are randomizer.EFFECT_FAMILIES.
  python/python.exe tools/randomizer_families.py              compare (6,000 generated cards)
  python/python.exe tools/randomizer_families.py --calibrate  tune randomizer.FAMILY_FACTORS in a few rounds and write
                                                              them into randomizer.py"""

import sys, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'tools'))
import randomizer as R
from safe_write import write_bytes

# Stands in for a zero real share so the generated/real ratio never divides by zero.
NO_SHARE = 1e-9
# calibrate() keeps every family's factor between these bounds.
MIN_FACTOR = 0.15
MAX_FACTOR = 5
# How far one calibration round moves a factor toward the real share (1 = all the way in one step).
CALIBRATION_STEP = 0.7
# Families rarer than this on real cards are left out of the "worst family" line...
WORST_FAMILY_MIN_SHARE = 0.01
# ...and families rarer than this are not calibrated at all.
CALIBRATE_MIN_SHARE = 0.005


# A card's text without its summoning restrictions.
def clean(t):
    # "Cannot be Special Summoned" and summoning conditions say how a card is summoned, not what it does.
    return re.sub(
        r'(?i)cannot be special summoned[^.]*\.|must (first )?be special summoned[^.]*\.|can(not)? only be special summoned[^.]*\.',
        '',
        t,
    )


def shares(texts):
    """{family: share of the texts that match its pattern}."""
    return {
        family: sum(1 for text in texts if re.search(pattern, text)) / len(texts)
        for family, pattern in R.EFFECT_FAMILIES.items()
    }


# The shares on the real era cards with an effect (Normal Monsters left out).
REAL = shares(
    [
        clean(c['desc'])
        for c in json.loads((ROOT / 'data/era-cards.json').read_text(encoding='utf8'))
        if c['type'] != 'Normal Monster' and c['desc'].strip()
    ]
)


def generated(seed=7, n=6000):
    """The shares on n freshly generated cards (flavour-text Normal Monsters left out), after clearing the randomizer's
    cached weights so the current FAMILY_FACTORS apply."""
    R._WEIGHTS.clear()
    R._USE_WEIGHTS.clear()
    R._SAMPLE_WEIGHTS.clear()
    return shares(
        [clean(c['desc']) for c in R.make_cards(seed, [(None, None)] * n) if not c.get('flavor') and c['desc'].strip()]
    )


def report(gen):
    """Prints real vs generated share and their ratio per family."""
    print(f'{"effect family":18} {"real":>6} {"generated":>9}  ratio')
    for family in R.EFFECT_FAMILIES:
        print(f'{family:18} {REAL[family]:6.1%} {gen[family]:9.1%}  {gen[family] / max(REAL[family], NO_SHARE):5.2f}')


def calibrate(rounds=5):
    """Moves each family's factor toward the real share for `rounds` rounds (kept between 0.15 and 5), then rewrites the
    FAMILY_FACTORS line of randomizer.py."""
    factors = dict(R.FAMILY_FACTORS)
    for round_index in range(rounds):
        R.FAMILY_FACTORS.clear()
        R.FAMILY_FACTORS.update(factors)
        generated_shares = generated(seed=100 + round_index)
        worst = max(
            abs(generated_shares[family] / max(REAL[family], NO_SHARE) - 1)
            for family in R.EFFECT_FAMILIES
            if REAL[family] >= WORST_FAMILY_MIN_SHARE
        )
        print(f'round {round_index + 1}: worst family off by {worst:.0%}')
        for family in R.EFFECT_FAMILIES:
            if REAL[family] < CALIBRATE_MIN_SHARE or generated_shares[family] <= 0:
                continue
            factors[family] = round(
                min(
                    MAX_FACTOR,
                    max(
                        MIN_FACTOR,
                        factors.get(family, 1) * (REAL[family] / generated_shares[family]) ** CALIBRATION_STEP,
                    ),
                ),
                3,
            )
    R.FAMILY_FACTORS.clear()
    R.FAMILY_FACTORS.update(factors)
    source = (ROOT / 'randomizer.py').read_text(encoding='utf8')
    factors_line = (
        'FAMILY_FACTORS=' + json.dumps(factors) + '   # calibrated by tools/randomizer_families.py --calibrate'
    )
    source = re.sub(r'^FAMILY_FACTORS=.*$', lambda m: factors_line, source, count=1, flags=re.M)
    write_bytes(ROOT / 'randomizer.py', source.encode('utf8'))
    print('wrote', factors_line)


if __name__ == '__main__':
    if '--calibrate' in sys.argv:
        calibrate()
    report(generated())
