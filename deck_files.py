"""EDOPro-editable authoritative opponent deck files. Re-read before each duel.

Reads data/decks/<name>.ydk (the format EDOPro's deck editor saves) for opponent decks and checks them. Used by
content.py, campaign_expansion.py and endless.py when they build an opponent."""

from pathlib import Path
import json
from collections import Counter

ROOT = Path(__file__).parent / 'data/decks'
# Card lists by file: path -> (file mtime, {card id: card}); see _era_cards.
_ERA_CARDS = {}


def _era_cards(path):
    # Parsed once per file version: opponent records, catalogs and reward slots read many decks.
    stamp = path.stat().st_mtime_ns
    if _ERA_CARDS.get(path, (None,))[0] != stamp:
        _ERA_CARDS[path] = (stamp, {c['id']: c for c in json.loads(path.read_text(encoding='utf8'))})
    return _ERA_CARDS[path][1]


def read(name, fallback):
    """Load deck `name` (looked up in data/decks/index.json) as main/extra/side id lists on top of a copy of fallback.

    Raises ValueError for a missing file, bad id, unknown card, too few cards or too many copies."""

    mapping = json.loads((ROOT / 'index.json').read_text(encoding='utf8')) if (ROOT / 'index.json').exists() else {}
    p = ROOT / (mapping.get(name, name) + '.ydk')
    if not p.exists():
        raise ValueError('Missing opponent deck: ' + str(p))
    result = dict(fallback)
    result.update(main=[], extra=[], side=[])
    # .ydk layout: '#main', '#extra' and '!side' mark sections; other '#' lines are comments; the rest are card ids.
    section = 'main'
    for line in p.read_text(encoding='utf-8-sig').splitlines():
        line = line.strip()
        if line == '#main':
            section = 'main'
        elif line == '#extra':
            section = 'extra'
        elif line == '!side':
            section = 'side'
        elif line and not line.startswith(('#', '!')):
            if not line.isdecimal():
                raise ValueError('Invalid card ID in ' + str(p) + ': ' + line)
            result[section].append(int(line))
    if len(result['main']) < 20:
        raise ValueError(str(p) + ' needs at least 20 main-deck cards.')
    # Invalid edits should stop before launching the core, rather than strand a run.
    # Custom cards (data/custom-cards.json, including cards a mod adds) may be in opponent decks too (2026-12-01).
    cards = {**_era_cards(ROOT.parent / 'era-cards.json'), **_era_cards(ROOT.parent / 'custom-cards.json')}
    aliases = {int(k): v for k, v in json.loads((ROOT.parent / 'card-aliases.json').read_text(encoding='utf8')).items()}
    # card-aliases.json maps an id written in a deck file to the id of the card in the card list.
    all_cards = result['main'] + result['extra'] + result['side']
    missing = [c for c in all_cards if aliases.get(c, c) not in cards]
    if missing:
        raise ValueError(p.name + ': unknown/out-of-pool card ID ' + str(missing[0]))
    counts = Counter(aliases.get(c, c) for c in all_cards)
    # Match Ultimate Collector: named copies count across Main, Extra and Side.
    limits = json.loads((ROOT.parent / 'collector-banlist.json').read_text(encoding='utf8'))['names']
    named_counts = Counter(cards[c]['name'] for c in counts for _ in range(counts[c]))
    for card_name, n in named_counts.items():
        maximum = (
            3
            if fallback.get('ignore_limited_list')
            else min(3, fallback.get('limit_exceptions', {}).get(card_name, limits.get(card_name, 3)))
        )
        if n > maximum:
            raise ValueError(f'{p.name}: {card_name} has {n} copies; Ultimate Collector allows {maximum}.')
    for section in ('main', 'extra', 'side'):
        result[section] = [aliases.get(c, c) for c in result[section]]
    return result
