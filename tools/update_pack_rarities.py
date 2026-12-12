"""Attach original set-printing rarity labels without changing pull pools or odds.

Called by tools/build_content.py (annotate), or run alone to relabel data/packs.json:
python tools/update_pack_rarities.py
"""

from pathlib import Path
import json, re

ROOT = Path(__file__).resolve().parents[1]


def annotate(packs):
    """Sets each pack's 'rarities' (card id -> its printed rarity labels), 'rare_display' (cards printed at any Rare
    rarity) and 'rarity_source' from YGOJSON (or a saved checklist in temp/pack-<code>.json). Raises when a card
    of a pack has no known rarity."""
    sets = json.loads((ROOT / 'dependencies/ygojson/sets.json').read_text(encoding='utf8'))
    raw = {
        card['id']: card for card in json.loads((ROOT / 'dependencies/ygojson/cards.json').read_text(encoding='utf8'))
    }
    cards = json.loads((ROOT / 'data/era-cards.json').read_text(encoding='utf8'))
    byname = {card['name']: card['id'] for card in cards}
    aliases = json.loads((ROOT / 'data/card-aliases.json').read_text())
    valid = {card['id'] for card in cards}
    # YGOJSON rarity -> the label shown in the game (short prints count as Common).
    labels = {
        'common': 'Common',
        'shortprint': 'Common',
        'supershortprint': 'Common',
        'normal': 'Common',
        'rare': 'Rare',
        'super': 'Super Rare',
        'ultra': 'Ultra Rare',
        'secret': 'Secret Rare',
        'ultimate': 'Ultimate Rare',
        'parallel': 'Parallel Rare',
    }
    missing = []
    for pack in packs:
        locale = 'na' if pack['region'] == 'EN' else 'jp'
        card_set = next(
            card_set
            for card_set in sets
            if card_set['name'].get('en', '').replace(' (set)', '') == pack['name']
            and locale in card_set.get('locales', {})
        )
        rarities = {}
        for content in card_set['contents']:
            if locale not in content.get('locales', []):
                continue
            for printing in content['cards']:
                card = raw[printing['card']]
                card_id = byname.get(card.get('text', {}).get('en', {}).get('name')) or next(
                    (
                        int(aliases.get(str(password), password))
                        for password in card.get('passwords', [])
                        if int(aliases.get(str(password), password)) in valid
                    ),
                    None,
                )
                if card_id and printing.get('rarity'):
                    rarity = printing['rarity']
                    label = labels.get(rarity, rarity.replace('_', ' ').title())
                    rarities.setdefault(str(card_id), [])
                    if label not in rarities[str(card_id)]:
                        rarities[str(card_id)].append(label)
        fallback = ROOT / f'temp/pack-{pack["code"]}.json'
        if not rarities and fallback.exists():
            text = json.loads(fallback.read_text(encoding='utf8'))
            for match in re.finditer(
                re.escape(pack['code']) + r'-\d+ - \$[\d.]+ (.*?)(?=' + re.escape(pack['code']) + r'-\d+|\n|$)', text
            ):
                card_id = byname.get(match.group(1).strip())
                headers = list(
                    re.finditer(
                        r'## (Common|Normal|Rare|Super Rare|Ultra Rare|Secret Rare|Ultimate Rare)',
                        text[: match.start()],
                    )
                )
                if card_id and headers:
                    rarities.setdefault(str(card_id), []).append(
                        'Common' if headers[-1][1] == 'Normal' else headers[-1][1]
                    )
        ids = set(pack['common'] + pack['rare'])
        missing.extend((pack['id'], card_id) for card_id in ids if str(card_id) not in rarities)
        pack['rarities'] = {
            str(card_id): sorted(set(rarities[str(card_id)])) for card_id in sorted(ids) if str(card_id) in rarities
        }
        pack['rare_display'] = [
            card_id for card_id in sorted(ids) if any('Rare' in name for name in rarities.get(str(card_id), []))
        ]
        pack['rarity_source'] = (
            'Original '
            + ('North American TCG' if locale == 'na' else 'Japanese OCG')
            + ' set printing; YGOJSON / published set checklist'
        )
    if missing:
        raise ValueError('Missing set rarities: ' + str(missing))
    return packs


if __name__ == '__main__':
    path = ROOT / 'data/packs.json'
    packs = json.loads(path.read_text(encoding='utf8'))
    before = [(p['common'][:], p['rare'][:]) for p in packs]
    annotate(packs)
    assert before == [(p['common'], p['rare']) for p in packs]
    path.write_text(json.dumps(packs, indent=2) + '\n', encoding='utf8')
    print('PASS original-set rarity coverage for', len(packs), 'packs; pull pools unchanged')
