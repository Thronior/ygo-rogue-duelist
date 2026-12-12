"""Randomized cards in a run (user, 2026-11-15): the Random Pack, the Absolute Random relic and Copycat's Randomizer
loadout. randomizer.py makes the cards; this module keeps the ones a run owns or can be offered.

Randomized cards last for the run that made them (the user chose run-only). The run stores them compressed under
run['random_cards'], so a saved run comes back with exactly the same cards, and load_run registers them in g.BY_ID
before it checks the pool. They never join g.CARDS or g.BY_NAME: their names are borrowed from real cards, and every
shop, pack and lookup by name must keep finding the real ones.

A "bundle" is a card with the cards it needs to work: a Ritual Monster and its Ritual Spell, Exodia and its pieces, a
Destiny Board and its letters, the Sarcophagus pieces and their monster, Huge Revolution's three monsters. Packs and
shop singles always hand out whole bundles, so a pulled card is never missing its other half.

Copycat's Randomizer loadout makes RANDOMIZER_POOL cards when the run starts ("Randomizing cards" screen), and every
pack and single in its shop comes from them. Other runs make 9 new cards whenever they open a Random Pack."""

import base64, json, random, uuid, zlib
import campaign as g
import randomizer

# Pack id of the Random Pack; shop_only, so it only appears in shops and relic rewards, never in the pack list.
RANDOM_PACK = 'RANDOM-PACK'
# Shaped like a normal pack entry (data/packs.json) so the shop and pack-opening code can treat it as one.
PACK_INFO = dict(
    id=RANDOM_PACK,
    name='Random Pack',
    region='EN',
    code='RANDOM',
    date='',
    image='',
    common=[],
    rare=[],
    size=9,
    rarities={},
    rare_display=[],
    shop_only=True,
    randomized=True,
)
PACK_SIZE = 9  # cards in one Random Pack
RANDOMIZER_POOL = 1000  # cards Copycat's Randomizer makes at run start (mods can change it, see the end of the file)
# How often a normal shop puts a Random Pack in one of its random pack slots (not in Tag).
SHOP_CHANCE = 0.05  # 1 in 20 normal shops (user, 2026-11-15; was 1 in 5)
VERSION = 1  # format version stored in run['random_cards']['version']
# Ids a run's randomized cards may use, counted from randomizer.FIRST_ID.
RANDOM_ID_SPAN = 10_000_000
TRIES_PER_CARD = 40  # card makings tried per card wanted before giving up
COMPRESSION_LEVEL = 6  # zlib level of the saved card store


# The shop's Random Pack and the Absolute Random relic are open at every challenge level again (user, 2026-12-07: "undo the
# thing that makes randomized cards not appear until you beat a challenge level, they are not as op as they used to be";
# Eriko: they vanished when levels were skipped). From 2026-11-18 they waited above Level 2 until the character had beaten
# that level. allowed() and team_allowed() stay so the callers keep one place to change this.
def allowed(run, profile=None):
    return True


def team_allowed(run):
    """allowed() for the run, or in Tag for either player with their own profile (user, 2026-12-07)."""
    if allowed(run):
        return True
    import relic_affinity

    other, profile = relic_affinity.tag_partner(run), relic_affinity.TAG_PARTNER_PROFILE
    return other is not None and profile is not None and allowed(other, profile)


_cards = {}  # id -> randomizer card dict for the run in memory
_key = None  # run['random_cards']['key'] of the cards in _cards
_client = None  # cached client_cards() result


def is_random(cid):
    """True for a randomized card id (they are numbered from randomizer.FIRST_ID, above every real card id)."""
    return isinstance(cid, int) and randomizer.FIRST_ID <= cid < randomizer.FIRST_ID + RANDOM_ID_SPAN


def _encode(cards):
    """Cards -> compact text (JSON, zlib, base64) so a run's save stays small."""
    return base64.b64encode(
        zlib.compress(json.dumps(cards, separators=(',', ':')).encode('utf8'), COMPRESSION_LEVEL)
    ).decode('ascii')


def _decode(blob):
    """Reverse of _encode; an empty blob means no cards."""
    return json.loads(zlib.decompress(base64.b64decode(blob)).decode('utf8')) if blob else []


def _clean(card):
    # The parts that make the card; its text, script and engine row are rebuilt from them.
    return {field: value for field, value in card.items() if field not in ('log', 'strings')}


def _register(cards):
    """Puts randomized cards into g.BY_ID (not g.CARDS) and the in-memory cache; clears the client-cards cache."""
    global _client
    # Older dealt cards: the upkeep their script charges (Discord, Dennis, 2026-11-29).
    randomizer.add_missing_upkeep(cards)
    for card in cards:
        card.setdefault('strings', randomizer._strings(card))
        _cards[card['id']] = card
        g.BY_ID[card['id']] = randomizer.as_game_card(card)['card']
    _client = None


def uninstall():
    """Removes every registered randomized card from g.BY_ID and the caches (when a different run is loaded)."""
    global _key, _client
    # Every run numbers its cards from randomizer.FIRST_ID: the shop's per-card tag caches must not carry one run's cards
    # into the next (the Randomizer shop weighs its pool with them since 2026-12-10).
    import sys

    affinity = sys.modules.get('relic_affinity')
    for cid in list(_cards):
        if g.BY_ID.get(cid, {}).get('randomized') is not None:
            g.BY_ID.pop(cid, None)
        if affinity:
            affinity._tags.pop(cid, None)
            affinity._wtags.pop((cid, False), None)
            affinity._wtags.pop((cid, True), None)
    _cards.clear()
    _key = None
    _client = None


def install(run):
    """Register the run's randomized cards (called before a loaded run's pool is checked)."""
    global _key
    store = run.get('random_cards') if isinstance(run, dict) else None
    if not store:
        if _key is not None:
            uninstall()
        return
    if store.get('key') == _key and len(_cards) == store.get('count', len(_cards)):
        return
    uninstall()
    cards = _decode(store.get('blob'))
    # Older runs: no randomized card keeps an Exodia / Destiny Board piece's name (Nov 28).
    randomizer.rename_win_pieces(cards)
    _register(cards)
    _key = store.get('key')


def _store(run, rng=random):
    """The run's randomized-card store, made on first use (the cards of any other run are unregistered)."""
    global _key
    store = run.get('random_cards')
    if not store:
        uninstall()
        store = run['random_cards'] = dict(
            version=VERSION, key=uuid.uuid4().hex, next=randomizer.FIRST_ID, count=0, blob='', bundles=None
        )
        _key = store['key']
    elif store.get('key') != _key:
        install(run)
    return store


def _save_cards(run):
    """Writes all in-memory cards back into the run's compressed store."""
    store = run['random_cards']
    store['blob'] = _encode([_clean(card) for card in sorted(_cards.values(), key=lambda c: c['id'])])
    store['count'] = len(_cards)


def _make_bundles(run, count_cards, rng):
    """New bundles totalling exactly count_cards cards, registered and saved in the run."""
    store = _store(run, rng)
    # Ids count up from store['next'], so a run never reuses an id even when a made card is thrown away below.
    counter = iter(range(store['next'], store['next'] + RANDOM_ID_SPAN))
    # Names and art already taken by this run's cards: a new card must borrow a different real card's name and art.
    used = set(card['name_from'] for card in _cards.values()) | set(card['art_from'] for card in _cards.values())
    bundles = []
    made = 0
    last = store['next']
    taken = {card.get('name') for card in _cards.values()}  # bootleg names this run already shows (Discord Dec 11)
    for _ in range(count_cards * TRIES_PER_CARD):
        if made >= count_cards:
            break
        batch_ids = []

        def next_id():
            value = next(counter)
            batch_ids.append(value)
            return value

        seed = rng.random()
        batch = randomizer.make_card(random.Random(seed), next_id, used)
        last = max(batch_ids) + 1
        if made + len(batch) > count_cards:
            randomizer.forget(batch, used)
            continue  # no card may name these (Nov 24)
        # Now and then a bootleg card's name (Discord Dec 11, LittleFadeleaf).
        randomizer.bootleg_names(batch, seed, taken)
        _register(batch)
        bundles.append([card['id'] for card in batch])
        made += len(batch)
    store['next'] = last
    _save_cards(run)
    return bundles


def start_pool(run, rng=random, size=None):
    """Copycat's Randomizer: the run's pre-made cards. Packs and shop singles come from these bundles."""
    _store(run, rng)
    run['random_cards']['bundles'] = _make_bundles(run, size or RANDOMIZER_POOL, rng)


def has_pool(run):
    """True when the run has Copycat's Randomizer pool (run['random_cards']['bundles'])."""
    return bool((run.get('random_cards') or {}).get('bundles'))


def _from_pool(run, count_cards, rng):
    # Whole bundles from the run's pool, no bundle twice in one pack; the same card can turn up again in later packs,
    # like a real booster.
    bundles = list(run['random_cards']['bundles'])
    rng.shuffle(bundles)
    out = []
    for bundle in bundles:
        if len(out) + len(bundle) <= count_cards:
            out += bundle
        if len(out) == count_cards:
            break
    return out


def open_pack(run, rng=random):
    """The 9 card ids of a Random Pack."""
    if run.get('history_mode') == 'tag':
        return tag_pack(run, rng)
    if has_pool(run):
        return _from_pool(run, PACK_SIZE, rng)
    return sum(_make_bundles(run, PACK_SIZE, rng), [])


def shop_cards(run):
    """The cards the Randomizer loadout's shop sells as singles: each bundle's main card (campaign_expansion.restock picks
    them like a normal shop's stock and sells each with its bundle, bundle_map)."""
    if not has_pool(run):
        return []
    _store(run)
    return [g.BY_ID[bundle[0]] for bundle in run['random_cards']['bundles'] if bundle and bundle[0] in g.BY_ID]


def bundle_map(run):
    """{main card id: its bundle} for the run's pool."""
    return {bundle[0]: list(bundle) for bundle in (run.get('random_cards') or {}).get('bundles') or () if bundle}


def bundle_of(run, cid):
    """The bundle whose main card is `cid` (all its cards), or just [cid] when it is not a pool card."""
    store = run.get('random_cards') or {}
    for bundle in store.get('bundles') or ():
        if bundle[0] == cid:
            return list(bundle)
    return [cid]


def client_key(run):
    """Changes whenever the run's randomized cards change; the client reloads its copies when it differs."""
    store = (run or {}).get('random_cards')
    return f"{store['key']}:{store.get('count', 0)}" if store else ''


def client_cards():
    """Every registered randomized card as the client needs it: the content entry, the engine row and the Lua script."""
    global _client
    if _client is None:
        _client = [
            dict(card=game['card'], script=game['script'])
            for game in (randomizer.as_game_card(card) for card in sorted(_cards.values(), key=lambda c: c['id']))
        ]
    return _client


# Draft Duels (user, 2026-11-16): the rooms Worker deals a seed per Random Pack booster, and both players' devices build
# the same nine cards from it. Booster k of seat s numbers its cards from DRAFT_FIRST + s*DRAFT_SEAT + k*DRAFT_BLOCK
# (collector-rules.js randomBlock). They belong to no run, so nothing here is registered or saved.
# 2v2 Draft rooms (2026-11-26): seats 2 and 3 use the upper halves of seat 0's and seat 1's blocks (draft_first), so
# ids stay below 201,000,000 and seats 0 and 1 keep their numbers; each seat holds DRAFT_MAX boosters.
DRAFT_FIRST = 199_000_000
DRAFT_SEAT = 1_000_000  # id span of seat 0 and of seat 1
DRAFT_HALF = 500_000  # seats 2 and 3 start this far into seat 0's and seat 1's span
DRAFT_BLOCK = 1_000  # ids per booster
DRAFT_MAX = DRAFT_HALF // DRAFT_BLOCK


def draft_first(seat, k):
    """First card id of booster `k` for table seat `seat` (0-3); see the id layout above."""
    return DRAFT_FIRST + (seat % 2) * DRAFT_SEAT + (seat // 2) * DRAFT_HALF + k * DRAFT_BLOCK


def draft_booster(seed, first):
    """The 9 randomized cards of one draft booster, as randomizer card dicts (whole bundles, ids inside the block)."""
    rng = random.Random(int(seed))
    counter = iter(range(first, first + DRAFT_BLOCK))
    used = set()
    out = []
    taken = set()
    for _ in range(PACK_SIZE * TRIES_PER_CARD):
        if len(out) >= PACK_SIZE:
            break
        batch_seed = rng.random()
        try:
            batch = randomizer.make_card(random.Random(batch_seed), lambda: next(counter), used)
        except StopIteration:
            break
        if len(out) + len(batch) > PACK_SIZE:
            randomizer.forget(batch, used)
            continue  # no card may name these (Nov 24)
        # Discord Dec 11: from the booster's seed, the same on both devices.
        randomizer.bootleg_names(batch, batch_seed, taken)
        out += batch
    for card in out:
        card.setdefault('strings', randomizer._strings(card))
    return out


def draft_cards(value):
    """value: {'players': [[seed, ...] per seat]}. Each booster's card ids, and every card as the client needs it."""
    boosters = []
    cards = []
    for seat, seeds in enumerate(value.get('players') or []):
        ids = []
        for booster, seed in enumerate((seeds or [])[:DRAFT_MAX]):
            made = draft_booster(seed, draft_first(seat, booster))
            ids.append([card['id'] for card in made])
            cards += [
                dict(card=game['card'], script=game['script'])
                for game in (randomizer.as_game_card(card) for card in made)
            ]
        boosters.append(ids)
    return {'boosters': boosters, 'cards': cards}


# Tag (user, 2026-11-16): the host's campaign rolls a seed per Random Pack and keeps it in that player's run
# (run['random_boosters']); both devices build the cards from the seeds with draft_booster, in the same seat blocks as
# Draft Duels (run['tag_seat']). The cards are registered in g.BY_ID only, never in a run's own store, and are rebuilt
# from the seeds whenever a Tag campaign is restored (install_tag).
def _register_shared(cards):
    """Adds Tag/Draft boosters' cards to g.BY_ID only (not stored in the run, not in the cache)."""
    for card in cards:
        g.BY_ID[card['id']] = randomizer.as_game_card(card)['card']


def tag_pack(run, rng=random):
    """A Random Pack in a Tag run: stores a new seed in run['random_boosters'] and returns the 9 card ids it makes."""
    seeds = run.setdefault('random_boosters', [])
    seat = int(run.get('tag_seat', 0))
    booster = len(seeds)
    if booster >= DRAFT_MAX:
        raise ValueError('Too many Random Packs in this run.')
    seed = rng.getrandbits(32)
    seeds.append(seed)
    cards = draft_booster(seed, draft_first(seat, booster))
    _register_shared(cards)
    return [card['id'] for card in cards]


def install_tag(runs):
    """Registers every Random Pack card of a Tag campaign's two runs (after a restore or a reload)."""
    for seat, run in enumerate(runs):
        for booster, seed in enumerate(run.get('random_boosters') or ()):
            _register_shared(draft_booster(seed, draft_first(seat, booster)))


def free_pack(run, rng=random):
    """Absolute Random: one free Random Pack per copy after each victory. Returns the packs for the client to open."""
    import approved_relics as ar

    copies = ar.copies(run, 'absolute_random')
    packs = []
    for _ in range(copies):
        cards = open_pack(run, rng)
        run['pool'].extend(cards)
        packs.append(dict(id=RANDOM_PACK, cards=cards))
    return packs


# Mods (randomizer.json, mod_randomizer.py; user, 2026-12-09): pack size, Copycat's pool and the shop chance.
import mod_randomizer as _mod_randomizer

_mod_randomizer.install_random_cards(__import__(__name__))
