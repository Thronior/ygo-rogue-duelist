"""Mods' packs and relics in the shop (user 2026-12-09).

Packs (packs.json rows, the game's or a mod's):
  "cards_per_pack": 5            cards in one pack (default 9): 1 from the rare list, up to 3 Normal-Summonable
                                 Level 1-4 monsters, the rest commons, as the game's packs.
  "slots": [{"from": "rare", "count": 1, "rarity": {"Super Rare": 3, "Ultra Rare": 1}},
            {"from": "common", "count": 4}, {"from": [id, ...], "count": 1}]
                                 a pack made of slots instead: each slot draws "count" cards from "common", "rare",
                                 "any" (both) or a list of card IDs; "rarity" picks the card's rarity first (weights by
                                 the rarity names in the pack's "rarities"). No card comes twice in one pack.
  "price": 50                    coins before discounts (default 35)
  "characters": [2, "aria"]      only these duelists' shops offer it
  "unlock": {...}                mod_unlocks.py (not offered until its achievement is done)

Relics (relics.json add / change):
  "rarity": 0.5 or "rare"        how often it is offered (archetype_relics.RARITY): common 1, uncommon .5, rare .25,
                                 very_rare .1, or any number
  "never_for": [3, "aria"]       never offered to these duelists
  "unlock": {...}                not offered until its achievement is done
  "levels": 3                    buying it again levels it up, up to Level 3: each level adds its effect once more
  "level_up": {"when": "boss_won", "every": 1}   also levels up after this many duel_won / boss_won / duel_lost

Callers: campaign_expansion (open_pack, shop stock), pack_odds.py (pack_odds), mod_hooks (packs_loaded, relics_loaded,
level_moment), mod_shop_items.py (_refs). A relic's level is the number of copies in run['artifacts'].
"""

import random

DEFAULT_PRICE = 35  # coins for a pack whose mod gives no "price"
DEFAULT_SIZE = 9  # cards in a pack with no "cards_per_pack" (as the game's packs; not read in this file)
# Rarity names a relic's "rarity" may use -> its offer weight (archetype_relics.RARITY; an ordinary relic is 1).
RARITY_TIERS = {'common': 1.0, 'uncommon': 0.5, 'rare': 0.25, 'very_rare': 0.1, 'legendary': 0.05}
NEVER_FOR = {}  # relic key -> {character ids}
LEVELS = {}  # relic key -> (max level, level_up spec or None)
# Moments a relic's "level_up" may name.
LEVEL_WHENS = ('duel_won', 'boss_won', 'duel_lost')
PACK_CHARACTERS = {}  # pack id -> {character ids}; filled by packs_loaded, read by pack_for
MAX_CARDS_PER_PACK = 30  # the largest "cards_per_pack" a mod may set
PACK_STARTERS = 3  # Normal-Summonable starters a cards_per_pack pack holds at most, as the game's packs
ODDS_SEED = 20261209  # fixed seed of pack_odds' trial opens, so the odds window shows the same numbers every time
MAX_RELIC_LEVEL = 10  # the highest "levels" a mod relic may have


def _problem(text):
    # Reports a mod mistake once, in the mod problems list shown to the player.
    import mod_hooks

    if text not in mod_hooks.problems:
        mod_hooks.problems.append(text)


def _refs(refs, where):
    # Turns duelist references (an id or a name like "aria") into a set of character ids; unknown ones are reported.
    import mod_hooks

    out = set()
    for ref in refs if isinstance(refs, list) else [refs]:
        cid = mod_hooks._ref_id(ref)
        if cid is None:
            _problem(f'{where} names the duelist "{ref}", which does not exist')
        else:
            out.add(cid)
    return out


# ---- Packs ------------------------------------------------------------------------------------------------------------
def packs_loaded(content):
    """Checks the packs' own fields once the characters exist (mod_hooks.content_loaded)."""
    PACK_CHARACTERS.clear()
    for pack in content.PACKS:
        where = f'The pack {pack.get("name") or pack["id"]}'
        if pack.get('characters'):
            PACK_CHARACTERS[pack['id']] = _refs(pack['characters'], where)
        try:
            if 'price' in pack:
                pack['price'] = max(0, int(pack['price']))
            if 'cards_per_pack' in pack:
                pack['cards_per_pack'] = max(1, min(MAX_CARDS_PER_PACK, int(pack['cards_per_pack'])))
            for slot in pack.get('slots') or []:
                if not isinstance(slot, dict) or not (
                    slot.get('from') in ('common', 'rare', 'any') or isinstance(slot.get('from'), list)
                ):
                    raise ValueError('a slot draws "from" common, rare, any or a list of card IDs')
                if int(slot.get('count', 1)) < 1:
                    raise ValueError('a slot\'s "count" is 1 or more')
                if not isinstance(slot.get('rarity', {}), dict):
                    raise ValueError('a slot\'s "rarity" maps rarity names to weights')
        except (ValueError, TypeError) as error:
            _problem(f'{where}: {error}')
            pack.pop('slots', None)
            pack.pop('cards_per_pack', None)


def custom(p):
    """True for a pack that must be drawn by open_pack here instead of the game's normal draw."""
    return bool(p.get('slots') or p.get('cards_per_pack'))


def pack_price(p):
    """Coins before discounts for pack `p`."""
    return int(p.get('price', DEFAULT_PRICE)) if p else DEFAULT_PRICE


def pack_for(runs, p):
    """Character-only packs ("characters"): offered when one of the runs (a run, a list of Tag runs, or None) plays one of
    those duelists. Without runs they are not offered."""
    if isinstance(p, str):
        import content

        p = content.PACK_BY_ID.get(p) or {}
    only = PACK_CHARACTERS.get(p.get('id'))
    if not only:
        return True
    runs = [runs] if isinstance(runs, dict) else [run for run in runs or [] if run]
    return any(run.get('character') in only for run in runs)


def _rarity(p, cid):
    # The rarity name printed for card cid in this pack (first of p['rarities'][cid]), else Rare/Common by its list.
    names = (p.get('rarities') or {}).get(str(cid)) or []
    if isinstance(names, str):
        names = [names]
    return names[0] if names else ('Rare' if cid in p.get('rare', []) else 'Common')


def open_pack(p, rng=random, profile=None):
    """A pack with "slots" or "cards_per_pack" (campaign_expansion.open_pack hands it here)."""
    import campaign as g, card_rarity, unlocks

    allowed = lambda cid: cid in g.BY_ID and unlocks.card_allowed(g.BY_ID[cid], profile)
    common = [cid for cid in p.get('common', []) if allowed(cid)]
    rare = [cid for cid in p.get('rare', []) if allowed(cid)]
    used, out = set(), []  # used: print identities already in this pack (no card twice); out: the cards drawn

    def fresh(pool):
        seen, keep = set(), []
        for cid in pool:
            key = g.print_identity(cid)
            if key not in used and key not in seen:
                seen.add(key)
                keep.append(cid)
        return keep

    def draw(pool, rarity=None):
        # Draws one card not yet in the pack (a slot's "rarity" first picks the rarity by weight); None if the pool is empty.
        pool = fresh(pool)
        if rarity:
            by_rarity = {}
            for cid in pool:
                by_rarity.setdefault(_rarity(p, cid), []).append(cid)
            names = [name for name in rarity if by_rarity.get(name) and float(rarity[name]) > 0]
            if names:
                pool = by_rarity[rng.choices(names, weights=[float(rarity[name]) for name in names], k=1)[0]]
        if not pool:
            return None
        cid = card_rarity.choose(pool, rng, p.get('rarity_weights'))
        used.add(g.print_identity(cid))
        out.append(cid)
        return cid

    if p.get('slots'):
        for slot in p['slots']:
            source = slot['from']
            pool = (
                common
                if source == 'common'
                else rare
                if source == 'rare'
                else common + rare
                if source == 'any'
                else [int(cid) for cid in source if allowed(int(cid))]
            )
            for _ in range(int(slot.get('count', 1))):
                if draw(pool, slot.get('rarity')) is None:
                    draw(common + rare)  # the slot's pool ran dry: fill it from anything left
        if not out:
            raise ValueError('This pack has no cards to give.')
        return out
    # cards_per_pack: the game's pack (1 premium, up to 3 Normal-Summonable starters, commons) at another size.
    size = int(p['cards_per_pack'])
    basic = [
        cid
        for cid in (common if p.get('draft_only') else common + rare + p.get('starter_support', []))
        if allowed(cid) and g.normal_starter(cid)
    ]
    premium = draw(rare or common)
    starters = max(0, min(PACK_STARTERS, len(set(basic)), size - 1) - int(bool(premium) and g.normal_starter(premium)))
    for _ in range(starters):
        if draw(basic) is None:
            break
    while len(out) < size:
        if draw(common) is None and draw(common + rare) is None:
            break
    # The premium card comes last, as in the game's packs.
    if premium is not None:
        out.remove(premium)
        out.append(premium)
    return out


_odds = {}  # cache for pack_odds, keyed by the pack's id and draw settings


def pack_odds(p, profile, trials=1200):
    """The odds window's chances for a custom pack, from opens with a fixed seed (the same every time)."""
    key = (p['id'], repr(p.get('slots')), p.get('cards_per_pack'), len(p.get('common', [])), len(p.get('rare', [])))
    if key not in _odds:
        rng, seen = random.Random(ODDS_SEED), {}
        for _ in range(trials):
            for cid in set(open_pack(p, rng, profile)):
                seen[cid] = seen.get(cid, 0) + 1
        _odds[key] = {cid: count / trials for cid, count in seen.items()}
    return _odds[key]


# ---- Relics -----------------------------------------------------------------------------------------------------------
def relics_loaded(content, entries):
    """relics.json fields for the shop (mod_hooks.relics_reloaded calls this at its end)."""
    import archetype_relics, mod_unlocks

    NEVER_FOR.clear()
    LEVELS.clear()
    for entry in entries:
        mod, data = entry['mod'], entry.get('data') or {}
        rows = [(str(row.get('key', '')), row) for row in data.get('add', []) if isinstance(row, dict)]
        rows += [
            (str(relic), change) for relic, change in (data.get('change') or {}).items() if isinstance(change, dict)
        ]
        for key, raw in rows:
            if key not in content.ARTIFACTS:
                continue
            where = f'{mod}: the relic {key}'
            name = content.ARTIFACTS[key][0]
            if 'rarity' in raw:
                value = RARITY_TIERS.get(str(raw['rarity'])) if isinstance(raw['rarity'], str) else raw['rarity']
                try:
                    archetype_relics.RARITY[key] = max(0.0, float(value))
                except (TypeError, ValueError):
                    _problem(f'{where}: "rarity" is a number or one of {", ".join(RARITY_TIERS)}')
            if raw.get('never_for'):
                NEVER_FOR[key] = _refs(raw['never_for'], where)
            if 'unlock' in raw:
                mod_unlocks.register('relic', key, name, raw['unlock'], mod)
            if raw.get('levels'):
                try:
                    top = max(1, min(MAX_RELIC_LEVEL, int(raw['levels'])))
                    spec = raw.get('level_up')
                    if spec is not None and (not isinstance(spec, dict) or spec.get('when') not in LEVEL_WHENS):
                        raise ValueError(f'"level_up" needs "when": one of {", ".join(LEVEL_WHENS)}')
                    if key.startswith('cursed_'):
                        raise ValueError('shadow relics have no levels')
                    LEVELS[key] = (top, spec)
                    content.ART_INFO[key]['levels'] = top
                    text = content.ARTIFACTS[key][2]
                    how = (
                        'Buy it again'
                        + (f' or {_level_text(spec)}' if spec else '')
                        + f' to level it up (up to Level {top}): each level adds this effect again.'
                    )
                    if how not in text:
                        content.ARTIFACTS[key] = (
                            content.ARTIFACTS[key][0],
                            content.ARTIFACTS[key][1],
                            f'{text} {how}'.strip(),
                        )
                except (ValueError, TypeError) as error:
                    _problem(f'{where}: {error}')


def _level_text(spec):
    # The phrase added to a relic's text, e.g. "beat 2 bosses" (count = spec['every']).
    count = max(1, int(spec.get('every', 1)))
    phrases = {
        'duel_won': ('win a duel', 'win {n} duels'),
        'boss_won': ('beat a boss', 'beat {n} bosses'),
        'duel_lost': ('lose a duel', 'lose {n} duels'),
    }[spec['when']]
    return phrases[0] if count == 1 else phrases[1].format(n=count)


def level(run, key):
    """The relic's level: how many copies the run owns."""
    return run.get('artifacts', []).count(key)


def can_level(run, key):
    """A relic with levels stays in the shop while the player owns fewer copies than its top level."""
    return key in LEVELS and 0 < level(run, key) < LEVELS[key][0]


def relic_for(run, key):
    """False for a relic this duelist never gets ("never_for")."""
    return run.get('character') not in NEVER_FOR.get(key, ())


def level_moment(run, when):
    """duel_won / boss_won / duel_lost (mod_hooks.duel_ended): relics with "level_up" count it and level up."""
    if not LEVELS:
        return
    counts = run.setdefault('relic_level_counts', {})
    for key, (top, spec) in LEVELS.items():
        if not spec or spec['when'] != when or not 0 < level(run, key) < top:
            continue
        counts[key] = counts.get(key, 0) + 1
        if counts[key] >= max(1, int(spec.get('every', 1))):
            counts[key] = 0
            run['artifacts'].append(key)  # one more copy is one more level
            run.setdefault('relic_level_ups', []).append(key)
