"""Tests every real-card block the randomizer rolls (dev tool, 2026-11-19). Run it after the recreation adds blocks:
  python/python.exe tools/build_randomizer_templates.py     (refresh data/randomizer-templates.json)
  python/python.exe tools/randomizer_template_gate.py [out-dir] [cards per block] [duels per group]
Each enabled template block is forced onto cards of the kinds real cards use it on; their text is checked, then they play
in the duel engine (tools/test_randomizer_engine.mjs). A block fails on: an error while making the card, text with a
gap or placeholder, text that is a whole sentence where a piece belongs, or that describes the recreation ("listed",
"mapped"), a Lua error, an activated block never used, an always-on block never on the field. The failures are
printed as a set to add to TEMPLATE_OFF in randomizer.py."""

import sys, json, random, re, collections, subprocess, traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import randomizer as R

R.DEAL_MODE = False  # the gate forces blocks onto rolled cards

ROLL_SEED = 11  # fixed seed, so a gate run rolls the same cards again
ID_RANGE = 900000  # card ids handed out from R.FIRST_ID on
FORCED_WEIGHT = 10000  # the tested block's weight, so nearly every roll picks it
MAX_TRIES = 400  # card rolls per block before giving up
SNIPPET_LENGTH = 200  # characters kept of an error or a bad card text
CARDS_PER_GROUP = '12'  # tools/test_randomizer_engine.mjs: cards per group of duels

# Card slot -> (kind, frame or sub-type) asked of R.make_card to roll a card of that slot.
SHAPE = {
    'm_main': ('monster', 'effect'),
    'm_fusion': ('monster', 'fusion'),
    'm_ritual': ('monster', 'ritual'),
    's_ritual': ('monster', 'ritual'),
    's_normal': ('spell', 'Normal'),
    's_quick': ('spell', 'Quick-Play'),
    's_cont': ('spell', 'Continuous'),
    's_equip': ('spell', 'Equip'),
    's_field': ('spell', 'Field'),
    't_normal': ('trap', 'Normal'),
    't_cont': ('trap', 'Continuous'),
    't_counter': ('trap', 'Counter'),
}
# Text with a gap: a leftover brace, None or nan, doubled punctuation or a double space.
BADTEXT = re.compile(r'\{|\}|\bNone\b|\bnan\b|\.\.|\.,|  ')
# A whole effect, not a piece: starts like a card sentence, or with its own trigger in lower case ("when this card inflicts
# Battle Damage, ..."; Nov 19). A lower-case "during ..." is a delayed step and reads fine after "then".
SENTENCE = re.compile(r'^(Once|When|If|During|While|At|Each|You cannot|This card)\b|^(when|if|once|while|you cannot)\b')


def make(out, per):
    """Rolls up to `per` card sets for each template block (its weight raised so it gets picked), writes them to `out`
    and returns {block: {cards, errors, bad_text}}."""
    category_of = {block_key: category for category, blocks in R.CATEGORIES.items() for block_key in blocks}
    keys = [
        block_key
        for category, blocks in R.CATEGORIES.items()
        for block_key, block in blocks.items()
        if block.get('templates')
    ]
    rng = random.Random(ROLL_SEED)
    ids = iter(range(R.FIRST_ID, R.FIRST_ID + ID_RANGE))
    used = set()
    saved = dict(R.BLOCK_WEIGHTS)
    cards = []
    gate = {}
    for key in keys:
        slots = sorted(R.CATEGORIES[category_of[key]][key].get('roll_fits') or [])
        R.BLOCK_WEIGHTS.clear()
        R.BLOCK_WEIGHTS.update(saved)
        R.BLOCK_WEIGHTS[key] = FORCED_WEIGHT
        rolled = []
        errors = []
        texts = []
        tries = 0
        while len(rolled) < per and tries < MAX_TRIES and slots:
            tries += 1
            kind, shape = SHAPE[slots[tries % len(slots)]]
            try:
                batch = R.make_card(
                    random.Random(rng.random()),
                    lambda: next(ids),
                    used,
                    kind=kind,
                    frame=shape if kind == 'monster' else None,
                    sub=shape if kind != 'monster' else None,
                )
            except Exception as error:
                errors.append(''.join(traceback.format_exception_only(error)).strip()[:SNIPPET_LENGTH])
                continue
            if not any(
                key in (part['k'], part.get('bundle'))
                for card in batch
                for category_parts in card['parts'].values()
                for part in category_parts
            ):
                continue  # bundles roll as their steps
            texts += [
                card['desc'][:SNIPPET_LENGTH]
                for card in batch
                if not card.get('flavor') and BADTEXT.search(card['desc'])
            ]
            rolled.append([R.as_game_card(card) for card in batch])
        gate[key] = dict(cards=len(rolled), errors=errors[:3], bad_text=texts[:3])
        for card_set in rolled:
            cards += card_set
    R.BLOCK_WEIGHTS.clear()
    R.BLOCK_WEIGHTS.update(saved)
    out.write_text(json.dumps({'seed': ROLL_SEED, 'cards': cards}), encoding='utf8')
    return gate


def score(out, gate):
    """(blocks to turn off with the reason, stalled duels, engine report) from the gate and the engine's
    <out>.engine.json."""
    category_of = {block_key: category for category, blocks in R.CATEGORIES.items() for block_key in blocks}
    cards = json.loads(out.read_text(encoding='utf8'))['cards']
    report = json.loads(out.with_suffix('.engine.json').read_text(encoding='utf8'))
    engine_by_id = {row['id']: row for row in report['cards']}
    template_keys = set(gate)
    tally = collections.defaultdict(lambda: dict(cards=0, act=0, summ=0, err=0))
    for rolled in cards:
        engine_row = engine_by_id.get(rolled['card']['id'], {})
        for key in (
            set(re.findall(r'k="(\w+)"', rolled['script'])) | set(re.findall(r'bundle="(\w+)"', rolled['script']))
        ) & template_keys:
            counts = tally[key]
            counts['cards'] += 1
            counts['act'] += engine_row.get('activated', 0)
            counts['summ'] += engine_row.get('summoned', 0)
            counts['err'] += bool(engine_row.get('errors'))
    off = {}
    for key, result in gate.items():
        meta = R.CATEGORIES[category_of[key]][key]
        counts = tally.get(key)
        text = (meta.get('tclause', '') + ' ' + meta.get('gen_text', meta.get('text', ''))).strip()
        activated = (
            category_of[key] in ('acts', 'costs')
            and key not in R.AURAS
            or (category_of[key] == 'conds' and R.CONDS[key]['kind'] == 'event')
        )
        if not result['cards']:
            off[key] = 'never rolled'
        elif result['bad_text']:
            off[key] = 'text: ' + result['bad_text'][0][:90]
        elif re.search(r'\b(mapped|listed|selected)\b', text):
            off[key] = 'text describes the recreation'
        elif category_of[key] in ('acts', 'costs') and key not in R.AURAS and SENTENCE.search(meta.get('text', '')):
            off[key] = 'a whole sentence'
        elif not counts:
            off[key] = 'not in the engine test'
        elif counts['err']:
            off[key] = f"Lua errors on {counts['err']} of {counts['cards']} cards"
        elif activated and counts['act'] == 0:
            off[key] = f"never used in {counts['cards']} cards' duels"
        elif not activated and counts['act'] + counts['summ'] == 0:
            off[key] = f"never on the field in {counts['cards']} cards' duels"
    stalls = [failure for failure in report['failures'] if failure['kind'] == 'stall']
    return off, stalls, report


def main():
    """Command line (see the module docstring); also writes gate-off.json to the output folder."""
    out_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'temp/randomizer-gate'
    out_dir.mkdir(parents=True, exist_ok=True)
    per = int(sys.argv[2]) if len(sys.argv) > 2 else 4
    duels = sys.argv[3] if len(sys.argv) > 3 else '10'
    out = out_dir / 'gate.json'
    gate = make(out, per)
    print(
        f'{len(gate)} enabled template blocks; {sum(g["cards"] for g in gate.values())} card sets; playing them in the duel engine...',
        flush=True,
    )
    node = ROOT / 'runtime/ai/node.exe'
    subprocess.run(
        [str(node), str(ROOT / 'tools/test_randomizer_engine.mjs'), str(out), duels, CARDS_PER_GROUP],
        cwd=ROOT,
        check=True,
    )
    off, stalls, report = score(out, gate)
    print(f"{report['duels']} duels, {report['capped']} hit the turn cap, {len(stalls)} stalled (6000 steps: a loop)")
    for key, why in sorted(off.items()):
        print(f'  {key}: {why}')
    print('Add to TEMPLATE_OFF:', sorted(off) if off else 'nothing')
    (out_dir / 'gate-off.json').write_text(json.dumps(off, indent=1, ensure_ascii=False), encoding='utf8')


if __name__ == '__main__':
    main()
