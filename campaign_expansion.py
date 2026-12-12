"""Nine-duel progression and persistent profile integration.

The heart of the solo campaign: install(g) defines the run actions (new_run, load_run, prepare_duel, finish_duel, rewards,
restock, buy and the shop helpers) on the campaign module (campaign.py, imported everywhere as `g`). Called by
android/mobile_backend.py for the solo game and by tag_campaign.py for Tag; a run is a plain dict saved as JSON, so
fields are kept for old saves (see load_run).
"""

import variant_relics
import challenge_levels
import easy_mode
import mod_modes

"""Nine-duel progression and persistent profile integration."""
import random, uuid, json, time
import shop_rewards, card_rarity, archetype_relics, relic_affinity, mod_hooks
from collections import Counter

# Coins to banish a relic from the shop for the rest of the run (user, 2026-11-24). Since 2026-11-25 the first banish costs 20
# and each banish this run adds 10, up to 60 (Tag: the team's shared banish list, like its shared shop and coins).
BANISH_PRICE = 20
BANISH_STEP = 10
BANISH_MAX = 60


def banish_price(run):
    """Coins for the next relic banish: 20, +10 per banish already made this run, at most 60."""
    return min(BANISH_MAX, BANISH_PRICE + BANISH_STEP * len(run.get('relic_banishes') or []))


import storage
from content import *
import passives, unlocks, encounters, endless
import cursed_relics, approved_relics as ar
import relic_fusions
import random_cards

# EDOPro card type bits (TYPE_*) of card['data']['type'], alone and in the pairs the Bounty List looks for.
TYPE_MONSTER = 0x1
TYPE_FUSION = 0x40
TYPE_RITUAL = 0x80
FUSION_MONSTER = 0x41  # TYPE_MONSTER | TYPE_FUSION
RITUAL_MONSTER = 0x81  # TYPE_MONSTER | TYPE_RITUAL
RITUAL_SPELL = 0x82  # TYPE_SPELL (0x2) | TYPE_RITUAL
# Copies of one card a Deck may hold (the official limit; Broken Limiter lifts it).
MAX_COPIES = 3
# A new run's LP and coins. From Challenge Level LOW_LP_LEVEL a run starts at LOW_LP, and after-duel healing stops there.
STARTING_LP = 8000
STARTING_GOLD = 40
LOW_LP_LEVEL = 4
LOW_LP = 4000
# LP Ankh adds when it is got, and to the healing limit for each copy.
ANKH_LP = 2000
# From this Challenge Level the bosses' curses stay for the rest of the run, and the first duel of a run brings one.
PERSISTENT_CURSE_LEVEL = 6
# Opponents on an ordinary duel's encounter screen (a boss duel offers 1), and the most curses one boss brings.
ROUTE_CHOICES = 5
MAX_BOSS_CURSES = 3
# Highest run['round'] a saved run may hold (load_run's check).
MAX_SAVED_ROUND = 12
# Rule-set marks a run saves (version, boss_rules, campaign_rules, reward_rules): load_run redraws the parts of an older
# save that followed older rules.
RUN_VERSION = 3
BOSS_RULES_VERSION = 3
CAMPAIGN_RULES_VERSION = 4
REWARD_RULES_VERSION = 5
# new_run opens the starting packs again, up to this many times, until they make a legal draft: DRAFT_CARDS cards
# (MAX_COPIES of each at most), DRAFT_STARTERS of them playable starter monsters.
DRAFT_ATTEMPTS = 500
DRAFT_CARDS = 20
DRAFT_STARTERS = 9
# Cards in an opening hand before relics.
OPENING_HAND = 5
# LP the shadow relics Wounded Merchant takes and Loaded Purse gives at the start of a duel, per copy.
WOUNDED_MERCHANT_LP = 1000
LOADED_PURSE_LP = 4000
# EDOPro win reasons (the duel's "reason"): a deck-out, Exodia and Final Countdown.
WIN_REASON_DECK_OUT = 2
WIN_REASON_EXODIA = 0x10
WIN_REASON_FINAL_COUNTDOWN = 0x11
# The least a won duel pays when a deck-out win gives coins back, and the most the duel feats pay together.
VICTORY_MINIMUM = 30
FEAT_PAYOUT_CAP = 400
# Coins of relic payout lines (rewards): per LP loss for Retribution Ward, per duel for Bottomless Purse (twice after a
# boss), Pharaoh's Hoard and Sacred Phoenix, and per use of a Golden Card.
RETRIBUTION_WARD_COINS = 7
BOTTOMLESS_PURSE_COINS = 80
PHARAOHS_HOARD_COINS = 50
SACRED_PHOENIX_COINS = 40
GOLDEN_CARD_COINS = 10
# Phoenix IOU pays when the duel ends below this LP; Underdog's Clause counts monsters of this Level or lower.
CLUTCH_LP = 2000
UNDERDOG_LEVEL = 3
# Glass Treasury multiplies the payout by this for each copy; from CHALLENGE_PENALTY_LEVEL the payout loses a quarter.
GLASS_TREASURY_RATE = 1.25
CHALLENGE_PENALTY_LEVEL = 3
# A Tag win at this LP or less counts as Phoenix Rebirth's save (Tag duels send no save signal).
PHOENIX_SAVE_LP = 1000
# Cards taken from a beaten boss's Deck (1 from other opponents), and the extra ones per Collector's Burden.
BOSS_REWARD_CARDS = 5
COLLECTORS_BURDEN_CARDS = 2
# Silver Chalice: every CHALICE_STEP LP of healing past the limit becomes CHALICE_COINS coins.
CHALICE_STEP = 100
CHALICE_COINS = 3
# Coins Cursed Refund gives back for each booster pack bought.
CURSED_REFUND_COINS = 20
# Shop stock: featured singles, general singles (plus the removal card), and a single's price (more from Level
# TRIBUTE_LEVEL on).
FEATURED_SINGLES = 5
GENERAL_SINGLES = 4
SINGLE_PRICE = 15
TRIBUTE_SINGLE_EXTRA = 10
TRIBUTE_LEVEL = 5
# The least chance of a starter deck in the shop with Structured Approach.
STRUCTURED_APPROACH_CHANCE = 0.2
# Relic slots of a shop, and the extra ones each Rusted Compass and Grand Bazaar adds.
SHOP_RELIC_SLOTS = 3
RUSTED_COMPASS_SLOTS = 2
GRAND_BAZAAR_SLOTS = 3
# Faulty Printer changes a misprint's ATK and DEF by up to this much each way.
MISPRINT_RANGE = 1000
# Bounty List: the coins an objective pays (rolled when it is drawn) and the numbers its objectives name.
BOUNTY_REWARD_MIN = 50
BOUNTY_REWARD_MAX = 120
BOUNTY_FIELD_MONSTERS = 5
BOUNTY_ACTIVATIONS = 11
BOUNTY_ATK = 3000

BOUNTY_OBJECTIVES = (
    {'id': 'ritual_summon', 'title': 'Ritual Summon', 'description': 'Ritual Summon a monster this Duel.'},
    {'id': 'fusion_summon', 'title': 'Fusion Summon', 'description': 'Fusion Summon a monster this Duel.'},
    {'id': 'five_monsters', 'title': 'Full Field', 'description': 'Control at least 5 monsters at once this Duel.'},
    {
        'id': 'eleven_activations',
        'title': 'Keep the Pressure',
        'description': 'Activate at least 11 cards or effects this Duel.',
    },
    {'id': 'over_3000_atk', 'title': 'Heavy Hitter', 'description': 'Control a monster with over 3,000 ATK this Duel.'},
)

# Bounty List offers a Fusion or Ritual Summon bounty only when the run's cards (or a relic) can make one (Tali, Discord
# Dec 11: "if you dont own polymerisation you cant get the bounty for a fusion summon"; user: "Bounty only if possible").
# Any card the run owns counts, since the deck can change in the shop before the Duel.
FUSION_RELICS = frozenset({'soul_fusion', 'fusion_time', 'oblivion_fusion_destruction'})
RITUAL_RELICS = frozenset(
    {'silent_rite', 'unbound_rite', 'thousand_hand_rite'}
)  # summon a Ritual Monster without its own Ritual Spell
ANY_RITUAL_SPELL = frozenset({'ritual_archive', 'unbound_rite'})  # a Ritual Spell can Ritual Summon any Ritual Monster
FUSION_MAKER = ('Fusion Summon', 'Fusion Monster', 'Polymerization')


def bounty_possible(run, key, by_id):
    if key not in ('ritual_summon', 'fusion_summon'):
        return True
    relics = set(run.get('artifacts') or [])
    cards = [card for card in (by_id.get(int(card_id)) for card_id in set(run.get('pool') or [])) if card]
    kind = lambda c: int(c.get('data', {}).get('type', 0))
    if key == 'fusion_summon':
        if not any(kind(card) & FUSION_MONSTER == FUSION_MONSTER for card in cards):
            return False
        return bool(relics & FUSION_RELICS) or any(
            not kind(card) & TYPE_FUSION
            and any(word in card.get('desc', '') for word in FUSION_MAKER)
            and 'Summon' in card.get('desc', '')
            for card in cards
        )
    monsters = [card for card in cards if kind(card) & RITUAL_MONSTER == RITUAL_MONSTER]
    if not monsters:
        return False
    if relics & RITUAL_RELICS:
        return True
    spells = [card for card in cards if kind(card) & RITUAL_SPELL == RITUAL_SPELL]
    if relics & ANY_RITUAL_SPELL and spells:
        return True
    # A Ritual Spell that names its Ritual Monsters needs one of them; one that names none works for any.
    names = {card['name'] for card in by_id.values() if kind(card) & RITUAL_MONSTER == RITUAL_MONSTER}
    for spell in spells:
        named = {name for name in names if f'"{name}"' in spell.get('desc', '')}
        if not named or any(monster['name'] in named for monster in monsters):
            return True
    return False


def bounty_complete(objective, events, by_id):
    """Whether the duel's events meet a Bounty List objective (one of BOUNTY_OBJECTIVES)."""
    if not objective:
        return False
    key = objective.get('id')
    if key in ('ritual_summon', 'fusion_summon'):
        mask = TYPE_RITUAL if key == 'ritual_summon' else TYPE_FUSION
        return any(
            event.get('kind') == 'summon'
            and (by_id.get(int(event.get('card', 0)), {}).get('data', {}).get('type', 0) & mask)
            for event in events
        )
    if key == 'five_monsters':
        return any(
            event.get('kind') == 'duel_metrics'
            and max(int(event.get('peak_monsters', 0)), int(event.get('peak_field', 0))) >= BOUNTY_FIELD_MONSTERS
            for event in events
        )
    if key == 'eleven_activations':
        return sum(1 for event in events if event.get('kind') == 'activate') >= BOUNTY_ACTIVATIONS
    if key == 'over_3000_atk':
        return any(
            event.get('kind') == 'duel_metrics' and int(event.get('peak_attack', 0)) > BOUNTY_ATK for event in events
        )
    return False


# Shop effect names (ART_INFO[key]['effect']) of relics that do nothing for these characters.
# These effects require buying or changing card stock, unavailable to fixed-deck characters.
FIXED_DECK_UNUSED_SHOP_EFFECTS = frozenset(
    {
        'archetype_stock',
        'like_archfiend',
        'like_exodia',
        'like_toon',
        'like_ritual',
        'single_stamp',
        'pack_refund',
        'purchase_clone',
        'faulty',
        'approved_booster_shelf',
        'approved_duelist_catalogue',
        'approved_prospector_lens',
        'approved_morphing_jar_2',
        'approved_deck_thinning',
        'approved_card_picker',
        'random_pack',
    }
)

# Sanga of the Thunder, Kazejin, Suijin (Gate Calling).
GATE_TRIO = frozenset({25955164, 62340868, 98434877})
# Relics offered only while the current Deck holds a card they need (by name, so alternate artworks count).
# "Dark Magician" monsters include the archetype (0x10a2), so Dark Sage counts too (data/card-archetype-rules.json, 2026-11-19).
DECK_NEEDS = {
    # 0xA2 is the "Dark Magician" archetype code, 0x1000 its "counts as" flag.
    'magicians_bond': lambda c: (
        bool(c['data']['type'] & TYPE_MONSTER)
        and (
            'Dark Magician' in c['name']
            or any(int(x) & 0xFFF == 0xA2 and int(x) & 0x1000 for x in c['data'].get('setcodes', []))
        )
    ),
    'blue_eyes_radiance': lambda c: c['name'] == 'Blue-Eyes White Dragon',
}


def shop_relic_eligible(run, key):
    """Whether the shop may offer this relic to this run now (Tag: if either player could use it)."""
    # Fused relics only come from fusing, and a fused set's pieces are not offered again.
    if key in relic_fusions.KEYS or relic_fusions.absorbed(run, key):
        return False
    # Relics a mod removes are never offered (mod_hooks.py relics.json "remove"); saved runs keep theirs.
    import mod_hooks

    if key in mod_hooks.REMOVED_RELICS:
        return False
    # Relics a mod locks behind an achievement (mod_unlocks.py) wait until it is done.
    import mod_unlocks

    if mod_unlocks.LOCKS and not mod_unlocks.available('relic', key):
        return False
    if key in ar.CHOICE_RELICS and run.get('history_mode') == 'tag':
        return False
    # Singleton Pact fixes the deck rules these relics would change.
    if key in ('deck_thinning', 'broken_limiter') and ar.has(run, 'cursed_singleton_pact'):
        return False
    if key == 'deck_thinning' and run.get('secret_challenge'):
        return False
    # Absolute Random above challenge level 3 waits until this character has beaten that level (random_cards.allowed).
    if key == 'absolute_random' and not random_cards.team_allowed(run):
        return False
    # Tag (DwayneHardt on itch, user 2026-12-07): the shared shop offers a relic that either player's cards or character can
    # use; the host's alone decided before, so a Yugi host never saw his Seto partner's Blue-Eyes relics.
    if _deck_eligible(run, key):
        return True
    other = relic_affinity.tag_partner(run)
    return other is not None and _deck_eligible(other, key)


def _deck_eligible(run, key):
    """The checks of shop_relic_eligible that follow one player's character, card pool and Deck."""
    character = CHARACTERS[run['character']]
    # A mod relic's "never_for" duelists (mod_shop.py).
    import mod_shop

    if not mod_shop.relic_for(run, key):
        return False
    effect = ART_INFO[key]['effect']
    # Deck Assembler still cannot buy cards, but he edits his deck, so a lower minimum helps him.
    if (
        (copies_deck(run) or character.get('engine_deck'))
        and effect in FIXED_DECK_UNUSED_SHOP_EFFECTS
        and (fixed_deck(run) or effect != 'approved_deck_thinning')
    ):
        return False
    if not archetype_relics.has_member(key, run):
        return False
    # Gate Calling only shows up while the current Deck holds Sanga of the Thunder, Kazejin or Suijin (user, 2026-11-14).
    if key in ('gate_calling', 'jin_trio') and not {
        run['pool'][i] for i in run.get('selected', []) if i < len(run.get('pool', []))
    }.intersection(GATE_TRIO):
        return False
    # Likewise Magician's Bond needs a "Dark Magician" monster in the Deck, Blue-Eyes Radiance a Blue-Eyes White Dragon (user, 2026-11-15).
    # Name Changer's "Dark Magician" makes every monster one for Magician's Bond; Blue-Eyes Radiance's one card never changes.
    if key in DECK_NEEDS and not archetype_relics.name_changed(key, run):
        import campaign as g

        if not any(
            DECK_NEEDS[key](g.BY_ID[cid])
            for cid in {run['pool'][i] for i in run.get('selected', []) if i < len(run.get('pool', []))}
            if cid in g.BY_ID
        ):
            return False
    # Engine converts this bonus into an extra reward-deck choice.
    return not (copies_deck(run) and effect == 'reward_card')


def buys_cards(run):
    """Whether a player of this shop can buy cards: the run's character, or in Tag either player's (Copycat and the Dueling
    Engine buy relics only). The shop then stocks packs and starter decks for them (user, 2026-12-07)."""
    return any(
        not (copies_deck(player_run) or CHARACTERS[player_run['character']].get('engine_deck'))
        for player_run in relic_affinity.team(run)
    )


# Fortune's Favorite (user, 2026-11-18): the archetype relics a pack supports, an archetype counting as present when the
# pack holds at least PACK_ARCHETYPE_CARDS different cards of it. Card-specific and loadout-only relics are left out.
PACK_ARCHETYPE_CARDS = 2
# Tag teams split one shop, so it sells two more booster packs (Nemu on Discord, user agreed 2026-11-20). Packs, not
# singles: the booster row is the shop's short row (3 offers beside two 5-card shelves), and 5 packs line up with those
# shelves on every screen. Singles and relics stay as in solo play.
TAG_EXTRA_PACKS = 2


def shop_pack_count(run):
    """How many booster packs a shop offers: 3 (4 with Booster Shelf), plus TAG_EXTRA_PACKS in Tag."""
    return (4 if ar.has(run, 'booster_shelf') else 3) + (TAG_EXTRA_PACKS if run.get('history_mode') == 'tag' else 0)


# Ryou Bakura's first loadout (user, 2026-12-10): he starts from four random packs and has no character pack of his own,
# which makes his Deck hard to build. The first shop of each round (the shop after each won Duel, run['round']; Endless
# loops and Tag likewise) puts a random character booster in the 3rd booster slot, where other duelists' own character
# pack goes. Rerolls keep the normal random pack. In Tag it takes the slot of the player on that loadout: the 3rd when it
# is their round's character pack, the 4th when it is the teammate's (restock's Tag character pack slots).
def random_pack_loadout(run):
    """Ryou Bakura's first loadout: random starting packs (content.starting_packs), no character pack of his own."""
    return bool(CHARACTERS[run.get('character', 0)].get('random_packs')) and not run.get('variant')


def character_booster_slots(run, count):
    """The booster slots (0-based) of a new stock that hold a random character booster for random_pack_loadout."""
    if run.get('history_mode') == 'tag' and len(run.get('shop_pack_characters') or []) == 2:
        runs = relic_affinity.team(run)
        out = []
        for slot, character in zip((2, 3), run['shop_pack_characters']):
            players = [player_run for player_run in runs if player_run.get('character') == character]
            if players and slot < count and random_pack_loadout(players[0] if slot == 2 else players[-1]):
                out.append(slot)
        return out
    return [2] if count > 2 and random_pack_loadout(run) else []


def character_boosters(run, profile=None):
    """Every character's own booster pack (draft packs) the shop may offer this run."""
    import mod_shop

    own = {character.get('pack') for character in CHARACTERS}
    return [
        pack['id']
        for pack in PACKS
        if pack['id'] in own
        and pack.get('draft_only')
        and unlocks.available('pack', pack['id'], profile)
        and mod_shop.pack_for(relic_affinity.team(run), pack)
    ]


_pack_relics = {}


def pack_archetype_relics(pack_id):
    """Archetype relics a pack supports (at least PACK_ARCHETYPE_CARDS different cards of the archetype), cached."""
    if pack_id in _pack_relics:
        return _pack_relics[pack_id]
    import campaign as g

    pack = PACK_BY_ID.get(pack_id) or {}
    cards = [g.BY_ID[cid] for cid in {*pack.get('common', []), *pack.get('rare', [])} if cid in g.BY_ID]
    cursed = set(cursed_relics.approved())
    out = []
    for key in ARTIFACTS:
        effect = ART_INFO.get(key, {}).get('effect', '')
        if (
            key in RETIRED_ARTIFACTS
            or key in cursed
            or key in relic_fusions.KEYS
            or key in archetype_relics.SPECIFIC_CARDS
            or effect == 'terrorking_atk'
            or effect.startswith('variant_')
        ):
            continue
        test = archetype_relics.weight_test(key, {'pool': [], 'artifacts': []})
        if test is None or test is True:
            continue
        if len({card['name'] for card in cards if test(card)}) >= PACK_ARCHETYPE_CARDS:
            out.append(key)
    _pack_relics[pack_id] = out
    return out


def pack_main_relics(pack_id):
    """Fortune's Favorite's starting relic (Discord Dec 9, Septarium: Mako's packs started with Toon World for 2 Toon cards).
    Only the relics that fit the pack's main archetypes: at least half as many of the pack's cards as the best fit."""
    import campaign as g, archetype_relics

    pack = PACK_BY_ID.get(pack_id) or {}
    cards = [g.BY_ID[cid] for cid in {*pack.get('common', []), *pack.get('rare', [])} if cid in g.BY_ID]
    fit = {
        key: len(
            {card['name'] for card in cards if archetype_relics.weight_test(key, {'pool': [], 'artifacts': []})(card)}
        )
        for key in pack_archetype_relics(pack_id)
    }
    best = max(fit.values(), default=0)
    return [key for key, count in fit.items() if 2 * count >= best]


def install(g):
    """Load the card data into the campaign module `g` and define the run actions (load_run, save, new_run, open_pack,
    prepare_duel, finish_duel, restock, buy...) as functions on it. Called once by the end of campaign.py."""
    g.CARDS = json.loads((g.ROOT / 'data/era-cards.json').read_text(encoding='utf8')) + custom_cards.CARDS
    g.BY_ID = {c['id']: c for c in g.CARDS}
    g.BY_NAME = {c['name']: c for c in g.CARDS}
    # Pre-errata cards keep their passcode; the build bundles the matching script.
    for cid, row in json.loads((g.ROOT / 'data/pre-errata.json').read_text(encoding='utf8'))['cards'].items():
        g.BY_ID[int(cid)]['desc'] = row['desc']
    # Dev notes for confusing old rulings go after the card's text (data/card-dev-notes.json).
    for cid, row in json.loads((g.ROOT / 'data/card-dev-notes.json').read_text(encoding='utf8'))['cards'].items():
        if int(cid) in g.BY_ID and row['en'] not in g.BY_ID[int(cid)]['desc']:
            g.BY_ID[int(cid)]['desc'] += ' ' + row['en']
    # Cards always treated as an archetype's card (data/card-archetype-rules.json): its setcodes and a line after the text,
    # set apart like Summoned Skull's. tools/build_android.py gives the engine the same setcodes.
    for cid, row in json.loads((g.ROOT / 'data/card-archetype-rules.json').read_text(encoding='utf8'))['cards'].items():
        card = g.BY_ID.get(int(cid))
        if not card:
            continue
        setcodes = card['data'].setdefault('setcodes', [])
        setcodes.extend([code for code in (int(s, 16) for s in row['setcodes']) if code not in setcodes])
        if row['en'] not in card['desc']:
            card['desc'] += '\n\n' + row['en']
    import mod_hooks

    mod_hooks.cards_installed(g)
    # Alternate-artwork / renamed passcodes -> the card id the game keeps (also applied to old saves in load_run).
    aliases = {int(k): v for k, v in json.loads((g.ROOT / 'data/card-aliases.json').read_text()).items()}
    g.CHARACTERS = CHARACTERS
    g.ARTIFACTS = ARTIFACTS
    g.OPPONENTS = ['Act I'] * 3 + ['Act II'] * 3 + ['Act III'] * 3

    def ensure_bounty(run, rng=random, force=False):
        # Bounty List relic: pick (or keep) this duel's objective and its 50-120 coin reward; never the same one twice in a row.
        if 'bounty_list' not in run.get('artifacts', []):
            run.pop('bounty_objective', None)
            return None
        if force or not run.get('bounty_objective'):
            previous = (run.get('last_bounty') or {}).get('id')
            possible = [item for item in BOUNTY_OBJECTIVES if bounty_possible(run, item['id'], g.BY_ID)]
            choices = [item for item in possible if item['id'] != previous] or possible or list(BOUNTY_OBJECTIVES)
            objective = dict(rng.choice(choices))
            objective['reward'] = rng.randint(BOUNTY_REWARD_MIN, BOUNTY_REWARD_MAX)
            run['bounty_objective'] = objective
        elif 'reward' not in run['bounty_objective']:
            run['bounty_objective'] = dict(
                run['bounty_objective'], reward=rng.randint(BOUNTY_REWARD_MIN, BOUNTY_REWARD_MAX)
            )
        return run['bounty_objective']

    def load_run(slot=None):
        # Read a save slot, drop it if invalid, and migrate old saves forward (the many setdefault / version steps below
        # exist so saves from older releases keep working). Returns None when the slot is empty or the run is over.
        slot = storage.active_slot() if slot is None else slot

        def valid(r):
            try:
                random_cards.install(r)
                return (
                    isinstance(r, dict)
                    and 0 <= r['character'] < len(CHARACTERS)
                    and 0 <= r['round'] <= MAX_SAVED_ROUND
                    and 0 <= r['lp']
                    and 0 <= r['gold']
                    and len(r['pool']) <= MAX_POOL
                    and all(aliases.get(card_id, card_id) in g.BY_ID for card_id in r['pool'])
                    and all(isinstance(i, int) and 0 <= i < len(r['pool']) for i in r['selected'])
                    and len(set(r['selected'])) == len(r['selected'])
                    and all(relic in ARTIFACTS or relic in ar.REMOVED for relic in r.get('artifacts', []))
                    and r.get('stage', 'draft') in ('draft', 'shop', 'duel', 'gameover', 'complete')
                )
            except (KeyError, TypeError):
                return False

        # (A run needs round 0-12, a valid pool and selection, and only known relics.)
        run = storage.read(storage.run_path(slot), None, valid)
        # Older runs could outgrow the caps; bring them back in rather than refuse the save.
        if run:
            run['gold'] = min(run['gold'], MAX_COINS)
            run['lp'] = min(run['lp'], MAX_LP)
        if run and run.get('stage') == 'gameover':
            storage.archive_run(run)
            storage.clear_run(slot)
            return None
        if run:
            normalize_pack_references(run)
            if run.get('challenge_level', 0) >= PERSISTENT_CURSE_LEVEL:
                run.setdefault('persistent_curses', list(run.get('curses', [])))
            shop_rewards.normalize_run(run)
            # Retire removed relics without invalidating an existing run.
            ar.drop_removed(run)
            ar.reconcile_turn_order(run)
            if run.get('stage') == 'shop':
                settle_lp_refunds(run)  # Blood Toll shops saved before pack refunds lowered LP prices
            run['_save_slot'] = slot
            run['content_unlocks_earned'] = []
            run['pool'] = [aliases.get(card_id, card_id) for card_id in run['pool']]
            run['guaranteed'] = [aliases.get(card_id, card_id) for card_id in run['guaranteed']]
            run['packs'] = [[aliases.get(card_id, card_id) for card_id in pack] for pack in run.get('packs', [])]
            for item in run.get('shop', []):
                if item['kind'] == 'single':
                    item['id'] = aliases.get(item['id'], item['id'])
            for field, default in dict(
                version=RUN_VERSION,
                stage='draft',
                curses=[],
                boss_cursed=[],
                purchased=0,
                artifacts=[],
                history=[],
                shop=[],
                duel=None,
                routes=[],
                opponent=None,
            ).items():
                run.setdefault(field, default)
            if run.get('stage') != 'duel' and (run['round'] + 1) % 3 == 0 and len(run.get('routes', [])) > 1:
                run['routes'] = run['routes'][:1]
                run['opponent'] = run['routes'][0]
            # version / boss_rules / campaign_rules mark old rule sets; a save from before them has its shop, routes and
            # curses redrawn so it follows the current rules.
            if run['version'] < RUN_VERSION:
                run['shop'] = []
                run['version'] = RUN_VERSION
            if run.get('boss_rules') != BOSS_RULES_VERSION:
                run['boss_rules'] = BOSS_RULES_VERSION
                if run['stage'] != 'duel':
                    run['routes'] = []
                    run['curses'] = []
                    run['boss_curse'] = None
            if run.get('campaign_rules') != CAMPAIGN_RULES_VERSION:
                run['campaign_rules'] = CAMPAIGN_RULES_VERSION
                run['routes'] = []
                run['curses'] = []
                run['boss_curse'] = None
                if run['round'] >= RUN_LENGTH and run['stage'] != 'gameover':
                    run['round'] = RUN_LENGTH
                    run['stage'] = 'complete'
            run.setdefault('stats', {})
            run.setdefault('unlocks_earned', [])
            run.setdefault('started_at', time.time())
            bounty_reward_migrated = (
                run.get('stage') != 'duel'
                and 'bounty_list' in run.get('artifacts', [])
                and 'reward' not in (run.get('bounty_objective') or {})
            )
            if run.get('stage') != 'duel':
                ensure_bounty(run)
            # Repair old over-limit decks without discarding owned cards or resetting a run.
            counts = Counter()
            selected = []
            for i in sorted(set(run['selected'])):
                key = g.limit_identity(run['pool'][i])
                if ar.copy_limit(run) is None or counts[key] < ar.copy_limit(run):
                    selected.append(i)
                    counts[key] += 1
            run['selected'] = selected
            if (
                run['stage'] != 'duel'
                and not run.get('encore_active')
                and (
                    len(run['routes']) != (1 if (run['round'] + 1) % BOSS_EVERY == 0 else ROUTE_CHOICES)
                    or any(
                        i not in eligible_opponents(deck_round(run), run.get('loop', 0))
                        or i == run['character']
                        or i in run.get('defeated_opponents', [])
                        for i in run['routes']
                    )
                )
                and run['round'] < RUN_LENGTH
            ):
                routes(run)
            import boss_preview

            if boss_preview.ensure(run, random, route_choices, boss_curse_block):
                save(run)
            if run.get('reward_rules') != REWARD_RULES_VERSION and run['stage'] != 'duel':
                run['route_rewards'] = shop_rewards.route_rewards(run['routes'], random, storage.profile(), run)
                run['reward_rules'] = REWARD_RULES_VERSION
                save(run)
            # Every opponent shows a guaranteed shop relic (v0.2.47): an encounter screen saved without some (Nori, Discord
            # 2026-11-27: two rows showed none) gets them now.
            if run['stage'] != 'duel' and shop_rewards.fill_route_relics(run, random):
                save(run)
            # Discord Dec 11 (totoye): a single from a mod that is now off is not in the card pool (sold or not: the shop screen
            # draws sold ones too); restock instead of failing to start.
            if run['stage'] == 'shop' and (
                not run['shop']
                or any(item['kind'] == 'single' and item['id'] not in g.BY_ID for item in run['shop'])
                or any(
                    not item['sold']
                    and (
                        (item['kind'] == 'single' and not unlocks.card_allowed(g.BY_ID[item['id']]))
                        or (item['kind'] == 'pack' and not unlocks.available('pack', item['id']))
                    )
                    for item in run['shop']
                )
            ):
                restock(run)
            if run['stage'] == 'shop' and ensure_shop_packs(run):
                save(run)
            if bounty_reward_migrated:
                save(run)
        if run:
            challenge_levels.suppress(run)
            endless.mark_final(run)
            if cursed_relics.pending(run):
                cursed_relics.create_offer(run)
        return run

    def save(run):
        # Write the run to its slot (coins capped), archive it, and delete the file once the run is over.
        if '_save_slot' not in run:
            run['_save_slot'] = storage.active_slot()
        run['gold'] = min(run['gold'], MAX_COINS)
        run['last_played_at'] = time.time()
        storage.archive_run(run)
        if run.get('stage') == 'gameover':
            storage.clear_run(run['_save_slot'])
        else:
            storage.write(storage.run_path(run['_save_slot']), run)

    def open_pack(name, rng=random):
        """Open a booster and return its 9 card ids: 8 draws (up to 3 of them playable starter monsters) and the premium
        card last, drawn from the rare list. No two cards share a print. Mod packs with their own slots go to mod_shop."""
        pack = PACK_BY_ID.get(name) or next(
            (pack for pack in PACKS if pack['name'] == name and pack['region'] == 'EN'), None
        )
        if not pack:
            raise ValueError('Unknown booster')
        # Expanded draft boosters: nine cards even for five-card OCG originals,
        # otherwise four packs cannot reliably make a legal 20-card draft.
        profile = storage.profile()
        if not unlocks.available('pack', pack['id'], profile):
            raise ValueError('This booster is still locked. See Collection unlocks.')
        common = [cid for cid in pack['common'] if unlocks.card_allowed(g.BY_ID[cid], profile)]
        rare = [cid for cid in pack['rare'] if unlocks.card_allowed(g.BY_ID[cid], profile)]
        basic = [
            cid
            for cid in set(common if pack.get('draft_only') else common + rare + pack.get('starter_support', []))
            if g.normal_starter(cid) and unlocks.card_allowed(g.BY_ID[cid], profile)
        ]
        # A mod pack with its own slots or size (mod_shop.py).
        import mod_shop

        if mod_shop.custom(pack):
            return mod_shop.open_pack(pack, rng, profile)
        if not basic and not pack.get('shop_only'):
            raise ValueError('Booster has no playable starter monsters.')

        # Reserve the premium slot first; exclude already-pulled identities everywhere.
        def unique(pool):
            seen = set()
            out = []
            for cid in pool:
                key = g.print_identity(cid)
                if key not in seen:
                    seen.add(key)
                    out.append(cid)
            return out

        common, rare, basic = unique(common), unique(rare), unique(basic)
        all_cards = unique(common + rare + basic)
        if len(all_cards) < 9:
            raise ValueError('Booster needs at least nine different cards.')
        premium = card_rarity.choose(rare or common, rng, pack.get('rarity_weights'))
        used = {g.print_identity(premium)}
        starters = [cid for cid in basic if g.print_identity(cid) not in used]
        count = max(0, min(3, len(basic)) - int(g.normal_starter(premium)))
        pulls = card_rarity.sample(starters, min(count, len(starters)), rng)
        used.update(g.print_identity(cid) for cid in pulls)
        while len(pulls) < 8:
            available = [cid for cid in common if g.print_identity(cid) not in used]
            if not available:
                available = [cid for cid in all_cards if g.print_identity(cid) not in used]
            # A pack's rarity_weights also tune its common draws, e.g. Polymerization in fusion packs.
            cid = card_rarity.choose(available, rng, pack.get('rarity_weights'))
            pulls.append(cid)
            used.add(g.print_identity(cid))
        return pulls + [premium]

    def route_choices(run, rng=random, avoid=()):
        """Who routes() may offer on run['round']; avoid keeps a stretch's planned boss out of its ordinary duels."""
        round_index = run['round']
        boss = (round_index + 1) % BOSS_EVERY == 0
        tutorial = deck_round(run) == 0 and not run.get('loop')
        if tutorial:
            choices = list(TUTORIAL_OPPONENTS)
        # Every duelist of the tier is as likely in a boss duel as in any other (user, 2026-12-07: "the opponent appearance
        # rate should be equal for all opponents within their tiers"). Boss duels used fixed lists (ten duelists, six for the
        # final boss) plus the tier's own opponents, so the other twelve to sixteen got about half as many duels in the
        # worldwide CPU stats. Duels 7 and 8 have offered every duelist since 2026-11-26.
        else:
            choices = list(GAME_DECKS)
        eligible = eligible_opponents(deck_round(run), run.get('loop', 0))
        choices += [
            opponent
            for opponent in eligible
            if (opponent in TIER_EXCLUSIVE_OPPONENTS or opponent in UC_OPPONENTS) and opponent not in choices
        ]
        # Mods name who may come in which duel (mod_hooks.route_override); the tier check below still applies.
        import mod_hooks

        choices = mod_hooks.route_override(run, choices, boss)
        choices = [opponent for opponent in choices if opponent in eligible]
        defeated = set(run.get('defeated_opponents', [])) | set(avoid)
        choices = [opponent for opponent in choices if opponent not in defeated and opponent != run['character']]
        # A mod mode's fixed opponent for this duel (modes.json "order") is offered alone (mod_modes.fixed_order).
        if len(choices) < ROUTE_CHOICES and not (choices and mod_modes.fixed_order(run)):
            extra = [
                opponent
                for opponent in eligible
                if opponent not in defeated and opponent != run['character'] and opponent not in choices
            ]
            choices += rng.sample(extra, min(ROUTE_CHOICES - len(choices), len(extra)))
        if not choices:
            choices = [opponent for opponent in eligible if opponent not in defeated and opponent != run['character']]
        if not choices and avoid:
            return route_choices(run, rng)
        if not choices:
            raise ValueError('All eligible opponents in this journey have been defeated.')
        return choices

    def routes(run, rng=random, exclude=(), avoid_curses=()):
        """Draw the opponent routes for this duel (5 choices, or the single planned boss every 3rd duel) and their curses."""
        round_index = run['round']
        boss = (round_index + 1) % BOSS_EVERY == 0
        tutorial = deck_round(run) == 0 and not run.get('loop')
        # Next boss preview (2026-11-15): the stretch's boss is rolled when it starts and used when its round arrives.
        import boss_preview

        plan = boss_preview.planned(run) if boss else boss_preview.ensure_opponent(run, rng, route_choices)
        if boss and plan and not exclude:
            run['routes'] = [plan['opponent']]
        else:
            choices = route_choices(run, rng, avoid=(plan['opponent'],) if plan and not boss else ())
            alternatives = [i for i in choices if i not in exclude]
            if exclude:
                if not alternatives:
                    raise ValueError('No different eligible opponent remains. Your coins were not spent.')
                choices = alternatives
            run['routes'] = rng.sample(choices, min(1 if boss else ROUTE_CHOICES, len(choices)))
        run['opponent'] = run['routes'][0]
        if tutorial:
            run['tutorial_variants'] = {str(i): TUTORIAL_OPPONENTS[i] for i in run['routes']}
        else:
            run.pop('tutorial_variants', None)
        import fallen_collectors

        fallen_collectors.add_route(run, rng)
        run['route_rewards'] = shop_rewards.route_rewards(run['routes'], rng, storage.profile(), run)
        # Curses per boss: 1 for the first boss, 2 for the second, 3 after that (Challenge Level 6 and up always gives 1).
        count = min(MAX_BOSS_CURSES, (round_index + 1) // BOSS_EVERY) + mod_modes.loop_curses(run)
        from feedback_update import draw_curses

        if run.get('challenge_level', 0) >= PERSISTENT_CURSE_LEVEL:
            count = 1
        count = mod_modes.curse_count(
            run, count, round_index
        )  # Easy: none (or its modes.json tuning); a mod mode's own count
        draw_routes = bool(
            boss
            or (round_index == 0 and not run.get('loop') and run.get('challenge_level', 0) >= PERSISTENT_CURSE_LEVEL)
        )
        distinct_opening = bool(
            round_index == 0 and not run.get('loop') and run.get('challenge_level', 0) >= PERSISTENT_CURSE_LEVEL
        )
        choices = []
        if boss and plan and not exclude and boss_preview.fits(run, plan.get('curses')):
            choices = [list(plan['curses'])]
        elif draw_routes:
            for opponent in run['routes']:
                blocked = list(run.get('persistent_curses', []))
                if distinct_opening:
                    blocked.extend(key for option in choices for key in option)
                choices.append(
                    draw_curses(
                        rng,
                        count,
                        run.get('challenge_level', 0),
                        blocked,
                        distinct=distinct_opening,
                        excluded=boss_curse_block(run, opponent) | set(avoid_curses),
                    )
                )
        run['route_curses'] = {str(i): list(curse_keys) for i, curse_keys in zip(run['routes'], choices)}
        run['boss_curse'] = choices[0][0] if choices and choices[0] else None
        challenge_levels.suppress(run)
        if boss:
            boss_preview.record(run)
        else:
            boss_preview.ensure_curses(run, rng, boss_curse_block)
        run['reward_rules'] = REWARD_RULES_VERSION
        run['revealed_opponents'] = []

    def new_run(index, rng=random, level=0, variant=0, easy=False, mode=None):
        """Start a run as duelist `index` (loadout `variant`, Challenge Level `level`) and return it; raises ValueError if locked."""
        # A mod mode (modes.json, mod_modes.py) picked beside Normal and Easy: "easy" is Easy; a mode may fix the level.
        modded_easy, mode = mod_modes.check_new(mode)
        easy = easy or modded_easy
        # Easy mode plays by Level 0 rules with its own changes (easy_mode.py); the Challenge Level choice does not apply.
        if easy:
            level = 0
        level = (
            challenge_levels.validate(index, level)
            if not (mode and mod_modes.fixed_level(mode, None) is not None)
            else mod_modes.fixed_level(mode, level)
        )
        reload_tuning()
        if index not in PLAYABLE_IDS or index not in storage.profile()['unlocked']:
            raise ValueError('This duelist is locked.')
        import character_variants

        character = character_variants.loadout(CHARACTERS, index, variant, storage.profile())
        signatures = [g.BY_NAME[n]['id'] for n in character['cards']]
        pack_ids = (
            character.get('starting_packs')
            if variant and character.get('starting_packs')
            else starting_packs(index, rng)
        )
        # Ryou Bakura's Fortune's Favorite (user, 2026-11-18): 4 copies of one random character's draft pack, and a starting
        # archetype relic for an archetype in that pack (pack_archetype_relics).
        pack_relics = []
        if character.get('one_character_packs'):
            choices = [
                draft_pack['id']
                for draft_pack in PACKS
                if draft_pack['id'].startswith('DRAFT-') and pack_archetype_relics(draft_pack['id'])
            ]
            chosen_pack = rng.choice(choices)
            pack_ids = [chosen_pack] * 4
            pack_relics = pack_main_relics(chosen_pack)
        # Copycat's Randomizer: its packs come from the run's own randomized cards, made once the run exists (below).
        if character.get('randomized'):
            random_cards.uninstall()
        for _ in range(0 if character.get('randomized') else DRAFT_ATTEMPTS):
            packs = [open_pack(pack, rng) for pack in pack_ids]
            counts = Counter(g.card_identity(cid) for cid in signatures + sum(packs, []) if not g.is_extra(cid))
            if (
                character.get('copycat')
                or character.get('engine_deck')
                or (
                    sum(min(MAX_COPIES, n) for n in counts.values()) >= DRAFT_CARDS
                    and (
                        character.get('random_packs')
                        or sum(
                            min(MAX_COPIES, n)
                            for cid, n in Counter(
                                cid for cid in signatures + sum(packs, []) if g.normal_starter(cid)
                            ).items()
                        )
                        >= DRAFT_STARTERS
                    )
                )
            ):
                break
        else:
            if not character.get('randomized'):
                raise ValueError('This pack could not provide a legal draft. Please try another duelist.')
            packs = []
        # A new run: 8000 LP and 40 coins; 'guaranteed' are the duelist's signature cards, always in the deck.
        run = dict(
            version=RUN_VERSION,
            shop_rerolls=0,
            character=index,
            lp=STARTING_LP,
            gold=STARTING_GOLD,
            round=0,
            stage='draft',
            pool=signatures + sum(packs, []),
            selected=list(range(len(signatures))),
            guaranteed=signatures,
            packs=packs,
            artifacts=[],
            history=[],
            shop=[],
            duel=None,
            curses=[],
            boss_cursed=[],
            boss_rules=BOSS_RULES_VERSION,
            boss_curse=None,
            purchased=0,
        )
        run['new_cards_from'] = 0
        run.update(
            variant=variant,
            variant_name=character_variants.loadout_name(CHARACTERS[index], variant) or 'Standard',
            campaign_rules=CAMPAIGN_RULES_VERSION,
            started_at=time.time(),
            unlocks_earned=[],
            stats={},
            pack_ids=pack_ids,
        )
        # Copycat and the Dueling Engine start with no cards; their deck is filled by copy_deck / engine_deck below.
        if character.get('copycat') or character.get('engine_deck'):
            run['selected'] = []
            run['guaranteed'] = []
            run['stage'] = 'draft'
        if character.get('randomized'):
            # "Randomizing cards" (user, 2026-11-15): the run's cards are made now, and the 4 starting packs come from them.
            random_cards.start_pool(run, rng)
            run['packs'] = [random_cards.open_pack(run, rng) for _ in pack_ids]
            run['pool'] = sum(run['packs'], [])
            run['selected'] = []
            run['guaranteed'] = []
        run['challenge_level'] = level
        if easy:
            easy_mode.start(
                run,
                []
                if character.get('copycat') or character.get('engine_deck')
                else [g.BY_NAME[n]['id'] for n in easy_mode.REMOVAL],
                lambda run, cid: (
                    sum(g.limit_identity(run['pool'][i]) == g.limit_identity(cid) for i in run['selected']) < MAX_COPIES
                ),
            )
        # From Challenge Level 4 the run starts at 4000 LP; level -1 starts with no relic.
        if level >= LOW_LP_LEVEL:
            run['lp'] = LOW_LP
        relic = 'none' if level == -1 else character['starting_relic']
        cursed = cursed_relics.approved()

        def roll(relic, owned=()):
            if relic == 'random':
                return archetype_relics.sample(
                    [
                        relic_key
                        for relic_key in ARTIFACTS
                        if relic_key not in RETIRED_ARTIFACTS
                        and relic_key not in cursed
                        and relic_key not in relic_fusions.KEYS
                        and relic_key not in owned
                        and (relic_key != 'absolute_random' or random_cards.allowed(run))
                    ],
                    1,
                    run,
                    rng,
                )[0]
            if relic == 'random_archetype':
                return archetype_relics.sample(
                    [
                        relic_key
                        for relic_key in ARTIFACTS
                        if relic_key not in RETIRED_ARTIFACTS
                        and relic_key not in cursed
                        and relic_key not in owned
                        and ART_INFO.get(relic_key, {}).get('effect') == 'archetype_stock'
                    ],
                    1,
                    run,
                    rng,
                )[0]
            if relic == 'random_pack_archetype':
                left = [relic_key for relic_key in pack_relics if relic_key not in owned]
                return rng.choice(left) if left else 'none'
            return relic

        relic = roll(relic)
        if relic in (None, 'none'):
            run['artifacts'] = []
            run['starting_relic'] = 'none'
        else:
            run['artifacts'] = [relic]
            run['starting_relic'] = relic
        # More starting relics from mods (Dennis on Discord, Dec 11; user: "fair point will do"): each rolls like the starting
        # relic, never twice the same. LVL -1 starts with none of them.
        for extra in [] if level == -1 else character.get('more_starting_relics') or []:
            extra = roll(extra, run['artifacts'])
            if extra not in (None, 'none') and extra not in run['artifacts']:
                run['artifacts'].append(extra)
        for relic in run['artifacts']:
            # Ankh adds 2000 starting LP.
            if relic == 'ankh':
                run['lp'] += ANKH_LP
            if relic in ('weighted_coins', 'weighted_dice'):
                import choice_relics

                choice_relics.queue_weight_pick(run, relic)
        ensure_bounty(run, rng)
        # Final Hour starts with a Final Countdown in the pool.
        if 'final_hour' in run['artifacts']:
            run['pool'].append(g.BY_NAME['Final Countdown']['id'])
        # Run rules from mods (mod_hooks.py run.json run_start): LP, coins, relics, cards.
        import mod_hooks

        # A mod mode's starting LP, coins, relics and cards, before mods' run_start rules (which may read {"mode": ...}).
        if mode:
            mod_modes.start(
                run,
                mode,
                g,
                lambda run, cid: (
                    sum(g.limit_identity(run['pool'][i]) == g.limit_identity(cid) for i in run['selected']) < MAX_COPIES
                ),
                fixed=bool(character.get('copycat') or character.get('engine_deck')),
            )
        mod_hooks.run_started(run, rng)
        routes(run, rng)
        if character.get('copycat'):
            copy_deck(run, rng)
        if character.get('engine_deck'):
            engine_deck(run, rng)
        return run

    def opponent_deck(round_index, rng=random, opponent=None, tutorial_variant=0, loop=0):
        """The shuffled main deck (card ids) an opponent plays at this round of the run."""
        # Round 0 is tier 0: the weak tutorial pool, always stupid easy.
        if round_index == 0 and not loop:
            from deck_files import read

            tutorial_index = tutorial_variant % len(encounters.TUTORIALS)
            result = read('tutorial-' + str(tutorial_index + 1), encounters.TUTORIALS[tutorial_index])['main'][:]
        else:
            # One exact deck for this opponent and tier. Only draw order changes.
            result = opponent_record(round_index, opponent if opponent is not None else 2, loop)['main'][:]
        rng.shuffle(result)
        return result

    def boss_curse_block(run, opponent):
        """Curses this boss never rolls, judged on the deck it will play (a fallen collector's, in loops)."""
        if run.get('challenge_level', 0) >= 2:
            return set()
        from feedback_update import ritual_curse_block
        import fallen_collectors

        fallen = fallen_collectors.opponent(run, opponent)
        try:
            deck = (
                fallen['deck']['main']
                if fallen
                else opponent_record(deck_round(run), opponent, run.get('loop', 0))['main']
            )
        except ValueError:
            deck = []
        return ritual_curse_block(deck, run.get('challenge_level', 0))

    def copy_deck(run, rng=random):
        # Copycat: the player's deck becomes a copy of the current opponent's (plus one Copycat, at most 3 in the main deck).
        if not copies_deck(run):
            return
        import fallen_collectors

        fallen = fallen_collectors.opponent(run)
        if fallen:
            main = fallen['deck']['main'][:]
            extra = fallen['deck']['extra'][:]
        else:
            encore = endless.encore_record(run) if run.get('encore_active') else None
            main = (
                encore['main'][:]
                if encore
                else opponent_deck(
                    deck_round(run),
                    rng,
                    run['opponent'],
                    run.get('tutorial_variants', {}).get(str(run['opponent']), 0),
                    loop=run.get('loop', 0),
                )
            )
            extra = (
                encore['extra'][:]
                if encore
                else (
                    []
                    if deck_round(run) == 0 and not run.get('loop')
                    else opponent_record(deck_round(run), run['opponent'], run.get('loop', 0))['extra']
                )
            )
        signature = g.BY_NAME['Copycat']['id']
        if main.count(signature) >= 3:
            main.remove(signature)
        main.append(signature)
        if not run.get('encore_active'):
            main, extra = g.legal_fixed_cards(main, extra)
        run['pool'] = main + extra
        run['selected'] = list(range(len(run['pool'])))
        run['guaranteed'] = [signature]
        run['copied_opponent'] = run['opponent']

    def engine_deck(run, rng=random):
        # Dueling Engine: the starting deck is one random premade deck (Structure Decks only for his second loadout).
        if not CHARACTERS[run['character']].get('engine_deck'):
            return
        if run.get('engine_reward_selected'):
            return
        # Deck Assembler rolls once; his pool then only grows through victory decks.
        if run.get('variant') and run.get('engine_deck'):
            return
        import reward_slots

        decks = reward_slots.engine_decks()
        choice = rng.choice(
            [deck for deck in decks if deck['name'].startswith('Structure Deck')] if run.get('variant') else decks
        )
        main = [card_id for card_id in choice['cards'] if not g.is_extra(card_id)]
        extra = [card_id for card_id in choice['cards'] if g.is_extra(card_id)]
        main, extra = g.legal_fixed_cards(main, extra)
        run['pool'] = main + extra
        run['selected'] = list(range(len(run['pool'])))
        run['guaranteed'] = []
        run['engine_deck'] = choice['id']
        if run.get('variant'):
            run['assembled_decks'] = [choice['id']]

    def owns(run, key):
        """Whether the run owns the relic."""
        return ar.has(run, key)

    def amount(run, kind):
        """Total of the run's relic amounts for one effect kind (0 at Challenge Level -1, where relics are off)."""
        if run.get('challenge_level') == -1:
            return 0
        total = sum(ART_INFO[relic]['amount'] for relic in run['artifacts'] if ART_INFO[relic]['effect'] == kind)
        copy = run.get('mirror_copy')
        if copy and copy in ART_INFO and ART_INFO[copy]['effect'] == kind:
            total += ART_INFO[copy]['amount']
        # Destiny Draw (relics_dec10_b): 2 more opening cards per copy, a copied one included.
        if kind == 'opening':
            import relics_dec10_b

            total += relics_dec10_b.OPENING_BONUS * ar.copies(run, 'destiny_draw')
        # Mod relics' run-wide shop blocks (mod_relic_blocks.PASSIVE_ACTIONS); 0 without mods.
        if mod_hooks.RELIC_PASSIVES or mod_hooks.RELIC_PY or mod_hooks.level_passives():
            total += mod_hooks.relic_amount(run, kind)
        return total

    def prepare_duel(run, rng=random):
        """Build the duel setup for the run's current opponent (deck, relic scripts, curses...) and store it in run['duel']."""
        challenge_levels.suppress(run)
        ensure_bounty(run, rng)
        if run.get('reward_slots', {}).get('kind') == 'deck' and run['reward_slots'].get('pending'):
            raise ValueError('Choose your reward deck before starting the duel.')
        cursed_relics.require_choice(run)
        reload_tuning()
        if run['stage'] == 'shop':
            run['gold_leaving_shop'] = run['gold']
        run.pop('fusion_events', None)
        if copies_deck(run):
            if not run.get('routes'):
                routes(run, rng)
            if run['opponent'] not in run['routes']:
                raise ValueError('Choose an available opponent.')
            copy_deck(run, rng)
        if CHARACTERS[run['character']].get('engine_deck'):
            if not run.get('routes'):
                routes(run, rng)
            if run['opponent'] not in run['routes']:
                raise ValueError('Choose an available opponent.')
            engine_deck(run, rng)
        error = g.validate(run)
        if error:
            raise ValueError(error)
        if run['lp'] <= 0 or (run['round'] >= RUN_LENGTH and not run.get('encore_active')):
            raise ValueError('This run has ended.')
        if not run.get('routes'):
            routes(run, rng)
        if run['opponent'] not in run['routes']:
            raise ValueError('Choose an available opponent.')
        # Run rules when the shop is left and the opponent picked (mod_events.moment, once per encounter; 2026-12-09).
        import mod_events

        if run['stage'] == 'shop':
            mod_events.route_moment(run, 'shop_left', rng)
        if run['stage'] in ('shop', 'draft'):
            mod_events.route_moment(run, 'opponent_chosen', rng)
        number = run['round'] + 1
        from feedback_update import draw_curses, dedupe_curses, require_type_choice

        require_type_choice(run)
        persistent = run.get('challenge_level', 0) >= PERSISTENT_CURSE_LEVEL
        # Easy (and a mod mode with "curses": 0) has no boss curses (mod_modes.curse_count; Easy's count is tunable).
        boss = (
            number % BOSS_EVERY == 0 or (persistent and number == 1 and not run.get('loop'))
        ) and mod_modes.curse_count(run, 1) > 0
        if boss:
            count = mod_modes.curse_count(
                run, 1 if persistent else min(MAX_BOSS_CURSES, number // BOSS_EVERY) + mod_modes.loop_curses(run)
            )
            selected = run.get('route_curses', {}).get(str(run['opponent']))
            if (
                not selected
                or len(selected) != count
                or any(curse not in CURSES for curse in selected)
                or selected != dedupe_curses(selected, run.get('challenge_level', 0), per_encounter=True)
            ):
                selected = draw_curses(
                    rng,
                    count,
                    run.get('challenge_level', 0),
                    run.get('persistent_curses', []),
                    excluded=boss_curse_block(run, run['opponent']),
                )
                run.setdefault('route_curses', {})[str(run['opponent'])] = selected
            if persistent:
                encounter = str(run.get('loop', 0)) + ':' + str(run['round'])
                if run.get('curse_committed') != encounter:
                    run['persistent_curses'] = dedupe_curses(
                        run.get('persistent_curses', []) + selected[:], run.get('challenge_level', 0)
                    )
                    run['curse_committed'] = encounter
                run['curses'] = dedupe_curses(run['persistent_curses'], run.get('challenge_level', 0))
            else:
                run['curses'] = dedupe_curses(selected, run.get('challenge_level', 0))
            run['boss_curse'] = selected[0]
        else:
            run['curses'] = (
                dedupe_curses(run.get('persistent_curses', []), run.get('challenge_level', 0)) if persistent else []
            )
        # Mods' fixed boss curses: per Challenge Level, per boss (bosses.json "curses") and from events (mod_events, 2026-12-09).
        if boss and number % BOSS_EVERY == 0:
            import mod_events

            run['curses'] = mod_events.boss_curses(run, run['curses'])
        challenge_levels.suppress(run)
        # Every curse active in this duel, for the run card; finish_duel clears run['curses'] before the timeline is written.
        # Protection Charm lifts one curse for this duel only; persistent curses return with the next one.
        if ar.has(run, 'protection_charm') and run['curses'] and 'relic_seal' not in run['curses']:
            run['charmed_curse'] = random.Random(f"{run.get('started_at')}:{run.get('loop', 0)}:{run['round']}").choice(
                run['curses']
            )
            run['curses'].remove(run['charmed_curse'])
        else:
            run.pop('charmed_curse', None)
        # Royal Guard (fused relic, user 2026-12-11) lifts 2 more, the same way.
        if ar.has(run, 'royal_guard') and run['curses'] and 'relic_seal' not in run['curses']:
            run['guarded_curses'] = random.Random(
                f"{run.get('started_at')}:{run.get('loop', 0)}:{run['round']}:royal"
            ).sample(run['curses'], min(2, len(run['curses'])))
            for curse in run['guarded_curses']:
                run['curses'].remove(curse)
        else:
            run.pop('guarded_curses', None)
        run['duel_curses'] = list(run['curses'])
        # Withering Soul is applied last (Discord, 2026-11-27): Wounded Merchant's 1000 LP used to come off after the curse's
        # floor, so stacked copies plus the Merchant started the duel at 1 LP. Under the curse the other starting-LP losses are
        # taken first and the floor (2000, or 1000 from LVL 2) still holds; Ankh's copy and a mirrored Loaded Purse add after.
        # Without the curse the order is unchanged.
        lp = run['lp']
        heal = 0
        if 'magic_mirror' in run.get('artifacts', []):
            # Run-level deck rules and choice relics have nothing to copy for one duel.
            others = [
                relic
                for relic in run['artifacts']
                if relic
                not in ('magic_mirror', 'blank_relic', 'deck_thinning', 'cursed_singleton_pact', *ar.CHOICE_RELICS)
            ]
            run['mirror_copy'] = rng.choice(others) if others else None
        else:
            run['mirror_copy'] = None
        # Copycat Mirror (relics_dec10_b, user Dec 11): the relic the player chose becomes this Duel's copy.
        import relics_dec10_b

        relics_dec10_b.before_duel(run, rng)
        duel_run = ar.duel_run(run)
        run['mirrored_relics'] = passives.mirror_relics(run)
        mirror = ar.mirror_view(run)
        if duel_run.get('mirror_copy') == 'ankh' and ar.can_heal(duel_run, between=True):
            heal = ANKH_LP
        if owns(duel_run, 'glass_shard'):
            lp, heal = ART_INFO['glass_shard']['amount'], 0
        run['golden_hits'] = 0
        # first_player: 0 = the player goes first, 1 = the opponent (a relic may force it).
        run['first_player'] = ar.first(duel_run, 0 if rng.random() < 0.5 else 1)
        merchant, seal, purse = (
            WOUNDED_MERCHANT_LP * ar.copies(duel_run, 'cursed_wounded_merchant'),
            amount(mirror, 'enemy_lp'),
            LOADED_PURSE_LP * ar.copies(mirror, 'cursed_loaded_purse'),
        )
        if 'drain' in run.get('curses', []):
            lp = challenge_levels.drained_lp(run, max(1, lp - merchant - seal)) + heal + purse
        else:
            lp = max(1, max(1, lp + heal - merchant) - seal + purse)
        request = dict(protocol=1, id=uuid.uuid4().hex, lp=lp, round=run['round'], opponent=run['opponent'])
        char = CHARACTERS[run['opponent']]
        enemy_lp = (
            (
                STARTING_LP
                if run.get('encore_active') or run.get('challenge_level', 0) >= 1
                else encounters.LP[run['round']]
            )
            + run.get('loop', 0) * endless.LOOP['lp']
            - amount(duel_run, 'enemy_lp')
        )
        enemy_lp = max(1, enemy_lp + LOADED_PURSE_LP * ar.copies(duel_run, 'cursed_loaded_purse'))
        if owns(mirror, 'glass_shard'):
            enemy_lp = ART_INFO['glass_shard']['amount']
        enemy_lp = max(1, enemy_lp - WOUNDED_MERCHANT_LP * ar.copies(mirror, 'cursed_wounded_merchant'))
        main_pairs = [(i, run['pool'][i]) for i in sorted(run['selected']) if not g.is_extra(run['pool'][i])]
        extra_pairs = [(i, run['pool'][i]) for i in sorted(run['selected']) if g.is_extra(run['pool'][i])]
        rng.shuffle(main_pairs)
        main = [cid for _, cid in main_pairs]
        extra = [cid for _, cid in extra_pairs]
        if owns(duel_run, 'level_up_relic'):
            level_up = g.BY_NAME['Level Up!']['id']
            if level_up not in main:
                main.append(level_up)
        # Machine King's Coating (the fused relic) runs Metal Coating's startup effect too since 2026-12-12 (user).
        if (
            owns(duel_run, 'metal_coating') or owns(duel_run, 'machine_kings_coating')
        ) and variant_relics.METALMORPH not in main:
            main.append(variant_relics.METALMORPH)
        # Gadget Stronghold (2026-11-13), the same way: its script moves the copy to the starting hand.
        from approved_relic_effects import STRONGHOLD

        # Gadget Gadget (the fused relic) searches Stronghold from the Deck on a Gadget Normal Summon. The piece's copy used to
        # vanish with the fusion, so a Deck without its own Stronghold never got one (Discord, KooriJoufu, 2026-11-29).
        # Since 2026-11-30 (user) Gadget Gadget also runs the piece's startup effect (relic_fusions.effect), so this copy starts in the hand.
        if (owns(duel_run, 'gadget_stronghold') or owns(duel_run, 'gadget_gadget')) and STRONGHOLD not in main:
            main.append(STRONGHOLD)
        # Ultimate Gate Combination adds no trio card to the Deck since 2026-12-07 (user): it only takes the Deck's own copies.
        # card_mods: {pool index: [ATK change, DEF change, optional new Type, optional new Attribute]} for misprinted copies;
        # they are keyed by pool index so only that copy changes. Below they become 'duel_modifications' for the duel script.
        mods = run.setdefault('card_mods', {})
        if run.get('faulty'):
            for i, cid in enumerate(run['pool']):
                if str(cid) in run['faulty']:
                    mods.setdefault(str(i), run['faulty'][str(cid)])
            run.pop('faulty', None)
        run['duel_modifications'] = []
        for location, pairs in [('DECK', main_pairs), ('EXTRA', extra_pairs)]:
            for sequence, (i, cid) in enumerate(pairs):
                if str(i) in mods:
                    atk_change, def_change = mods[str(i)][:2]
                    card = g.BY_ID[cid]
                    run['duel_modifications'].append(
                        dict(
                            location=location,
                            sequence=sequence,
                            atk=max(0, card['atk'] + atk_change),
                            defense=max(0, card['defense'] + def_change),
                            race=mods[str(i)][2] if len(mods[str(i)]) > 2 else int(card['data']['race']),
                            attribute=mods[str(i)][3] if len(mods[str(i)]) > 3 else card['data']['attribute'],
                        )
                    )
        # Shuffle both main decks before the engine draws opening hands, on every attempt.
        import fallen_collectors

        fallen = fallen_collectors.opponent(run)
        if fallen:
            # A saved Collector encounter owns its deck; it may predate roster restrictions.
            enemy = fallen['deck']['main'][:]
            enemy_extra = fallen['deck']['extra'][:]
        elif run.get('encore_active'):
            encore = endless.encore_record(run)
            enemy = encore['main'][:]
            enemy_extra = encore['extra'][:]
        else:
            enemy = opponent_deck(
                deck_round(run),
                rng,
                run['opponent'],
                run.get('tutorial_variants', {}).get(str(run['opponent']), 0),
                loop=run.get('loop', 0),
            )
            enemy_extra = (
                []
                if deck_round(run) == 0 and not run.get('loop')
                else opponent_record(deck_round(run), run['opponent'], run.get('loop', 0))['extra']
            )
        rng.shuffle(enemy)
        run['new_cards_from'] = len(run['pool'])
        request['enemy_deck'] = enemy[:] + enemy_extra[:]
        # CPU Stats (user, 2026-11-24): the tier of the deck this CPU plays, for the anonymous per-opponent win/loss counts
        # (global-stats.js recordCpuResult): 0 the opening starter deck, 1-3 the run tiers, 4 any later loop. Left out for
        # duels that don't count: Tag, easy runs, the shopkeeper's secret, Fallen Collectors and the loop challenge.
        if not (
            fallen
            or run.get('encore_active')
            or run.get('secret_challenge')
            or easy_mode.active(run)
            or run.get('history_mode') == 'tag'
        ):
            request['cpu_tier'] = (
                4 if run.get('loop') else 0 if deck_round(run) == 0 else min(3, deck_round(run) // 3 + 1)
            )
        from feedback_update import opponent_relic

        run['opponent_relic'] = opponent_relic(dict(run, opponent_cards=request['enemy_deck']))
        enemy_name = (
            (
                'BOSS: '
                + char['name']
                + (' - ' + ' + '.join(CURSES[curse][0] for curse in run['curses']) if run['curses'] else '')
            )
            if number % BOSS_EVERY == 0
            else char['name']
        )
        if fallen:
            enemy_name = 'Fallen ' + fallen['name']
        if run.get('encore_active'):
            enemy_name = endless.encore_record(run)['name']
        # The shopkeeper's secret duel (user, 2026-11-18).
        if run.get('secret_challenge') == 'relicless':
            enemy_name = 'Angry Grandpa'
        # Starting hand: 5 cards plus relic bonuses (1 with Rulebook).
        hand0 = ar.opening(duel_run, 1 if owns(duel_run, 'rulebook') else OPENING_HAND + amount(duel_run, "opening"))
        hand0 = challenge_levels.curse_opening_hand(run, hand0)
        hand1 = ar.opening(mirror, 1 if owns(duel_run, 'rulebook') else OPENING_HAND + amount(mirror, 'opening'))
        # Run, boss and Challenge Level rules from mods (mod_hooks.duel_setup); their Lua joins passives.script.
        import mod_hooks

        # Sudden Death (fused relic, relics_dec10_c): exactly 2,000 LP each, after every boss, curse and Challenge Level change.
        if owns(duel_run, 'sudden_death'):
            import relics_dec10_c

            lp = enemy_lp = request['lp'] = relics_dec10_c.SUDDEN_LP
        lp, enemy_lp, hand0, hand1 = mod_hooks.duel_setup(run, lp, enemy_lp, hand0, hand1, rng)
        # The duel is set up as an EDOPro puzzle script: Debug.SetPlayerInfo(player, LP, starting hand size, cards drawn per
        # turn) and Debug.AddCard(code, owner, controller, location, sequence, position). MR1 = Master Rule 1 rules.
        lua = [
            '-- Shadow Run: native EDOPro campaign.',
            'Debug.SetAIName(' + json.dumps(enemy_name) + ')',
            'Debug.ReloadFieldBegin(DUEL_MODE_MR1|DUEL_SIMPLE_AI,1)',
            f'Debug.SetPlayerInfo(0,{lp},{hand0},1)',
            f'Debug.SetPlayerInfo(1,{enemy_lp},{hand1},1)',
        ]
        for player, cards, zone in [
            (0, main, 'LOCATION_DECK'),
            (0, extra, 'LOCATION_EXTRA'),
            (1, enemy, 'LOCATION_DECK'),
            (1, enemy_extra, 'LOCATION_EXTRA'),
        ]:
            lua += [f'Debug.AddCard({cid},{player},{player},{zone},0,POS_FACEDOWN_DEFENSE)' for cid in cards]
        # Legacy native result events do not include damage-tracker hint messages.
        lua += ['Debug.ReloadFieldEnd()', passives.script(run, telemetry=False)]
        (g.RUNTIME / 'puzzles').mkdir(exist_ok=True)
        (g.RUNTIME / 'puzzles/shadow-run.lua').write_text('\n'.join(lua), encoding='utf8')
        (g.RUNTIME / 'campaign-result.json').unlink(missing_ok=True)
        request_file = g.RUNTIME / 'campaign-request.tmp'
        request_file.write_text(json.dumps(request), encoding='utf8')
        request_file.replace(g.RUNTIME / 'campaign-request.json')
        run['duel'] = request
        run['stage'] = 'duel'
        save(run)
        return request

    old_rewards = g.rewards  # the base payout (duel_rewards.score); rewards() below adds the relic lines to it
    FINAL_COUNTDOWN_COINS = 300
    # Exodia wins (CITYDRIVER, user 2026-11-20): handled like Final Countdown, with a lower floor ("maybe not 300").
    EXODIA_COINS = 150
    TAG_VICTORY_BONUS = 25  # percent

    def rewards(run, events, reason=None):
        """The coin payout of a won duel: ({line name: coins}, total). `reason` is the EDOPro win reason (None: read it
        from the duel events). The order matters: lines are added, then the multipliers and percentage bonuses apply."""
        tally, _ = old_rewards(run, events)
        feat_lines = set(tally)  # duel_rewards.score: the victory award, duel feats and pace lines
        tally['Artifacts'] = amount(run, 'gold')  # coins from relics that pay a flat amount after each duel
        if amount(run, 'interest'):
            tally['Interest'] = int(
                run['gold'] * amount(run, 'interest') / 100
            )  # no limit since 2026-12-10 (user: relic payouts uncapped)
        if amount(run, 'lp_loss_coins'):
            losses = sum(1 for event in events if event.get('kind') == 'lp_lost')
            if losses:
                tally['No Pain No Gain'] = losses * amount(run, 'lp_loss_coins')
        if ar.copies(run, 'retribution_ward'):  # fused relic (user 2026-12-11): No Pain No Gain's payout at 7
            losses = sum(1 for event in events if event.get('kind') == 'lp_lost')
            if losses:
                tally['Retribution Ward'] = losses * RETRIBUTION_WARD_COINS * ar.copies(run, 'retribution_ward')
        if amount(run, 'lean_bonus') and sum(not g.is_extra(card_id) for card_id in g.deck(run)) == ar.minimum(run):
            tally['Razor Ledger'] = amount(run, 'lean_bonus')
        if amount(run, 'clutch_bonus') and run['lp'] < CLUTCH_LP:
            tally['Phoenix IOU'] = amount(run, 'clutch_bonus')
        if owns(run, 'bottomless_purse'):
            tally['Bottomless Purse'] = (
                BOTTOMLESS_PURSE_COINS + (BOTTOMLESS_PURSE_COINS if (run['round'] + 1) % BOSS_EVERY == 0 else 0)
            ) * ar.copies(run, 'bottomless_purse')
        if owns(run, 'gold_sarcophagus'):
            tally["Pharaoh's Hoard"] = PHARAOHS_HOARD_COINS * ar.copies(run, 'gold_sarcophagus')
        if owns(run, 'sacred_phoenix') and any(
            event.get('kind') == 'relic_used' and event.get('relic') == 'phoenix_rebirth' for event in events
        ):
            tally['Sacred Phoenix'] = SACRED_PHOENIX_COINS
        if owns(run, 'golden_sleeve'):
            from golden_cards import choices

            hits = sum(
                sum(
                    1
                    for event in events
                    if event.get('kind') in ('summon', 'set', 'activate') and event.get('card') == cid
                )
                for cid in choices(run)
            )  # no 5-per-card limit since 2026-12-10
            if hits:
                tally['Golden Card'] = hits * GOLDEN_CARD_COINS
        if owns(run, 'underdog_clause'):
            pups = 0
            for card_id in g.deck(run):
                card = g.BY_ID.get(card_id)
                if card and card['data']['type'] & TYPE_MONSTER and card['level'] <= UNDERDOG_LEVEL:
                    pups += 1
            if pups:
                tally["Underdog's Clause"] = pups * amount(run, 'underdog_gold')
        tally.update(ar.rewards(run, events, (run['round'] + 1) % BOSS_EVERY == 0))
        # Deck-out wins (user, 2026-11-13): stall decks keep a third of the duel's coins whatever the slow duel penalty says.
        # The penalty line stays as it was; 'Deck-out win' gives back what it took beyond two thirds of the earnings.
        if reason is None:
            reason = next((event.get('winReason') for event in events if event.get('kind') == 'sleeve_metrics'), None)
        if reason == WIN_REASON_DECK_OUT and tally.get('Slow duel', 0) < 0:
            tally.pop('Victory minimum', None)
            earned = sum(coins for label, coins in tally.items() if label != 'Slow duel' and coins > 0)
            back = max(0, -(earned - earned // 3) - tally['Slow duel'])
            if back:
                tally['Deck-out win'] = back
            if sum(tally.values()) < VICTORY_MINIMUM:
                tally['Victory minimum'] = VICTORY_MINIMUM - sum(tally.values())
        # Final Countdown (0x11, user 2026-11-18) and Exodia (0x10, user 2026-11-20) wins: no slow duel penalty, and at least
        # their floor after every deduction (the line 'Final Countdown win' / 'Exodia win' tops the total up, below).
        card_win = {
            WIN_REASON_FINAL_COUNTDOWN: ('Final Countdown win', FINAL_COUNTDOWN_COINS),
            WIN_REASON_EXODIA: ('Exodia win', EXODIA_COINS),
        }.get(reason)
        if card_win:
            tally.pop('Slow duel', None)
            tally.pop('Victory minimum', None)
        # Only the duel feats are capped (user, 2026-12-10: "remove the payout caps from relic payouts, only keep the cap for
        # duel feats payouts"): the lines from duel_rewards.score pay at most 400 together; relic coins add on top uncapped.
        feats = sum(coins for label, coins in tally.items() if label in feat_lines)
        if feats > FEAT_PAYOUT_CAP:
            tally['Payout cap'] = FEAT_PAYOUT_CAP - feats
        total = sum(tally.values())
        # How the multiplying lines were worked out, shown beside them on the payout card (Discord 2026-11-23: "+1704" from a
        # mirrored Glass Shard looked wrong without its x9). label: [multiplier text, relic that added to it].
        notes = run['last_reward_notes'] = {}
        if owns(run, 'glass_shard'):
            # Tripled since 2026-11-16 (balance picks); a Magic Mirror copy multiplies again.
            factor = int(ART_INFO['glass_shard'].get('parameters', {}).get('coins', 3))
            mirrored = 'glass_shard' in run['artifacts'] and run.get('mirror_copy') == 'glass_shard'
            multiplier = factor * factor if mirrored else factor
            tally['Glass Shard'] = total * (multiplier - 1)
            total *= multiplier
            notes['Glass Shard'] = [f'×{multiplier}', 'Magic Mirror' if mirrored else '']
        if ar.has(run, 'cursed_glass_treasury'):
            bonus = int(total * ((GLASS_TREASURY_RATE ** ar.copies(run, 'cursed_glass_treasury')) - 1))
            tally['Glass Treasury'] = bonus
            total += bonus
            notes['Glass Treasury'] = [
                f'+{round((GLASS_TREASURY_RATE ** ar.copies(run, "cursed_glass_treasury") - 1) * 100)}%',
                '',
            ]
        # Speed Duelist (shadow relic, 2026-12-09): x2 by turn 8, x0.5 after turn 12, each copy.
        if ar.has(run, 'cursed_speed_duelist'):
            import relics_dec9b

            factor = relics_dec9b.speed_factor(run, events) ** ar.copies(run, 'cursed_speed_duelist')
            if factor != 1:
                changed = int(total * factor)
                tally['Speed Duelist'] = changed - total
                total = changed
                notes['Speed Duelist'] = [f'×{factor:g}', '']
        # Sudden Death (fused relic, relics_dec10_c): x3, or x6 for a win by turn 6; a copy (Magic Mirror) multiplies again.
        if ar.has(run, 'sudden_death'):
            import relics_dec10_c

            factor = relics_dec10_c.coin_factor(run, events) ** ar.copies(run, 'sudden_death')
            changed = int(total * factor)
            tally['Sudden Death'] = changed - total
            total = changed
            notes['Sudden Death'] = [f'×{factor:g}', 'Magic Mirror' if ar.copies(run, 'sudden_death') > 1 else '']
        if run.get('challenge_level', 0) >= CHALLENGE_PENALTY_LEVEL:
            reduced = total * 3 // 4
            tally['Challenge level penalty'] = reduced - total
            total = reduced
            notes['Challenge level penalty'] = ['−25%', '']
        # Tag is harder than solo, so each victory pays the team 25% more (user, Discord 2026-11-26; a flat +20 until the user
        # asked for a percentage, 2026-11-27). Only the host's payout becomes the team's coins (tag_campaign.finish), so it counts once.
        if run.get('history_mode') == 'tag' and total > 0:
            bonus = total * TAG_VICTORY_BONUS // 100
            tally['Tag team bonus'] = bonus
            total += bonus
            notes['Tag team bonus'] = [f'+{TAG_VICTORY_BONUS}%', '']
        if easy_mode.active(run):
            bonus = easy_mode.coin_bonus(total)
            tally[easy_mode.BONUS_LINE] = bonus
            total += bonus
            notes[easy_mode.BONUS_LINE] = [f'{easy_mode.COIN_BONUS:+}%', '']
        for line, percent in mod_modes.coin_bonus(run):  # a mod mode's own coin bonus (modes.json "coin_bonus")
            bonus = total * percent // 100
            tally[line] = bonus
            total += bonus
            notes[line] = [f'{percent:+}%', '']
        # The win's floor shows beside its line, so a penalty that it makes up is explained (Discord 2026-11-23: an Exodia win
        # at LVL 3+ looked like the penalty vanished).
        if card_win and total < card_win[1]:
            tally[card_win[0]] = card_win[1] - total
            total = card_win[1]
            notes[card_win[0]] = [f'≥{card_win[1]}', '']
        bonus = custom_cards.coins(events)
        if bonus:
            tally['Ancient Treasure'] = bonus
            total += bonus
        bonus = variant_relics.coins(run, events)
        if bonus:
            tally['Fusion Dividend'] = bonus
            total += bonus
        return {label: coins for label, coins in tally.items() if coins}, total

    def update_profile(run, won=False):
        # Fold a finished run into the player's profile (records, achievements, unlocks, level progress).
        import achievement_model, character_variants

        # Easy runs never touch the profile: no achievement progress, unlocks, levels, sleeves or records (easy_mode.py).
        # So do mod modes with "unlocks": false, and Easy unless a mod tunes it (mod_modes.no_progress); a mod mode's own
        # counters still count (counters_only).
        if mod_modes.no_progress(run):
            return mod_modes.counters_only(run, won)
        profile = storage.profile()
        previous = {entry['id'] for entry in achievement_model.entries(profile) if entry['done']}
        import mod_hooks

        mod_hooks.run_ended(run, profile, won)
        had_variant = character_variants.unlocked(profile, run['character'])
        profile['max_gold'] = max(profile['max_gold'], run['gold'])
        profile['max_bought'] = max(profile['max_bought'], run.get('purchased', 0))
        profile['max_artifacts'] = max(profile['max_artifacts'], len(run['artifacts']))
        if won:
            profile['victories'] += 1
        # Hidden coin feats earned (user, 2026-11-20): from then on the shop Coin scorecard lists them.
        import duel_rewards

        earned = run.get('last_rewards') or {}
        feats = sorted(
            set(profile.get('secret_coin_feats', []))
            | {key for key, label in duel_rewards.SECRET.items() if label in earned}
        )
        if feats:
            profile['secret_coin_feats'] = feats
        import mod_feats

        mod_feats.found(profile, earned)  # hidden duel feats of mods, listed once found (feats.json, 2026-12-09)
        # Fused relics stay out of the collection until this player has made one.
        found = sorted(
            set(profile.get('fused_relics', []))
            | {relic for relic in run.get('artifacts', []) if relic in relic_fusions.KEYS}
        )
        if found:
            profile['fused_relics'] = found
        if run['stage'] == 'complete' and not run.get('profile_complete') and not run.get('secret_challenge'):
            challenge_levels.award(profile, run)
            profile['highest_challenge_level'] = max(challenge_levels.highest(profile, i) for i in PLAYABLE_IDS)
            profile['wins'] += 1
            profile['won_as'] = list(set(profile['won_as'] + [run['character']]))
            run['profile_complete'] = True
        # The end screen celebrates the run that unlocked the second variant (Challenge LVL 2, or a full LVL -1 run).
        if (
            not had_variant
            and str(run['character']) in character_variants.VARIANTS
            and run['stage'] == 'complete'
            and (
                character_variants.unlocked(profile, run['character'])
                or (run.get('challenge_level') == -1 and not run.get('secret_challenge') and run.get('round', 0) >= 9)
            )
        ):
            run['variant_unlocked'] = True
        import character_progression

        character_progression.observe(profile, run)
        unlocked = set(profile['unlocked']) | {0, 1}
        for i in PLAYABLE_IDS[2:]:
            metric, target = unlock_rule(i)
            value = (
                (int(metric.split(':')[1]) in profile['won_as'])
                if metric.startswith('won_as:')
                else profile.get(metric, 0)
            )
            if value >= target:
                unlocked.add(i)
        run['unlocks_earned'] = sorted(set(run.get('unlocks_earned', [])) | (unlocked - set(profile['unlocked'])))
        profile['unlocked'] = sorted(unlocked)
        unlocks.award(profile, run, run.get('opponent') if won else None)
        # Losing an Opening Duel unlocks Shadow Betting once (user, 2026-11-29); the end screen lists it with this run's unlocks.
        if not profile.get('shadow_betting_unlocked') and achievement_model.opening_duel_loss(run, won):
            profile['shadow_betting_unlocked'] = True
            run.setdefault('content_unlocks_earned', []).append(achievement_model.SHADOW_BETTING)
        notices = [
            dict(id=entry['id'], name=entry['name'], reward=entry['reward'])
            for entry in achievement_model.entries(profile)
            if entry['done'] and entry['id'] not in previous and not entry['id'].startswith('sleeve:')
        ]
        profile.setdefault('achievement_notices', []).extend(notices)
        storage.write(storage.ROOT / 'profile.json', profile)

    def unlock_rule(i):
        """(profile metric, target) that unlocks playable duelist `i` (from the progression data)."""
        rule = PROGRESSION['unlocks'][str(i)]
        return rule['metric'], rule['target']

    def unlock_text(i):
        """The player-facing sentence for how duelist `i` is unlocked."""
        if i in (0, 1):
            return 'Available from the beginning'
        return PROGRESSION['unlocks'][str(i)]['description']

    def finish_duel(run, result, rng=random):
        """Apply a duel result {protocol, id, winner (0 = the player), lp, events, reason} to the run: payout, reward cards,
        next round or game over. Raises ValueError for a result that is not this run's current duel."""
        if result.get('protocol') != 1 or not run.get('duel') or result.get('id') != run['duel']['id']:
            raise ValueError('Duel result does not belong to this run.')
        if run['stage'] != 'duel':
            raise ValueError('Result already processed.')
        minimum_before = ar.minimum(run)
        run['new_cards_from'] = len(run['pool'])
        run['last_deck_minimum_increase'] = 0
        duel_number = run['round'] + 1
        duel_opponent = run.get('duel', {}).get('opponent', run['opponent'])
        boss = duel_number % BOSS_EVERY == 0
        run['lp'] = max(0, int(result['lp']))
        won = result['winner'] == 0 and run['lp'] > 0
        # Solo duels report the save itself (passives.py hint 900000001). Only Tag duels, whose relic scripts carry no
        # such signal, still treat a win at 1,000 LP or less as the save; a plain low-LP win must not spend it.
        saved = any(
            event.get('kind') == 'relic_used' and event.get('relic') == 'phoenix_rebirth'
            for event in result.get('events', [])
        )
        if not saved and result.get('phoenix_signal') is False:
            saved = result.get('winner') == 0 and run['lp'] <= PHOENIX_SAVE_LP
        if 'phoenix_rebirth' in ar.duel_run(run).get('artifacts', []) and saved:
            run['artifacts'] = [relic for relic in run['artifacts'] if relic != 'phoenix_rebirth']
            run['phoenix_spent'] = True
        import character_progression

        character_progression.duel(g, run, result, won, boss)
        import mod_hooks

        mod_hooks.duel_ended(run, won, boss, duel_number, duel_opponent, rng)
        run['ritual_scar_count'] = run.get('ritual_scar_count', 0) + sum(
            event.get('kind') == 'ritual_scar' for event in result.get('events', [])
        )
        run['last_rewards'] = {}
        run['last_gold'] = 0
        run['last_reward_notes'] = {}
        run['last_boss_heal'] = 0
        if 'bounty_list' in run.get('artifacts', []):
            ensure_bounty(run, rng)
        active_bounty = dict(run.get('bounty_objective') or {}) if 'bounty_list' in run.get('artifacts', []) else None
        run['shop_rerolls'] = 0
        # Curses end with this encounter, including defeats and the final boss.
        run['curses'] = (
            run.get('persistent_curses', [])[:] if run.get('challenge_level', 0) >= PERSISTENT_CURSE_LEVEL else []
        )
        run['boss_curse'] = None
        if not won:
            import loss_reason

            run['stage'] = 'gameover'
            run['loss'] = loss_reason.describe(result, g.BY_ID)
            bonus = custom_cards.coins(result.get('events', []))
            if bonus:
                run['last_rewards']['Ancient Treasure'] = bonus
                run['last_gold'] = bonus
                run['gold'] += bonus
            bonus = variant_relics.coins(run, result.get('events', []))
            if bonus:
                run['last_rewards']['Fusion Dividend'] = bonus
                run['last_gold'] += bonus
                run['gold'] += bonus
        else:
            defeated_deck = run['duel'].get('enemy_deck') or opponent_deck(
                deck_round(run),
                rng,
                run['opponent'],
                run.get('tutorial_variants', {}).get(str(run['opponent']), 0),
                loop=run.get('loop', 0),
            )
            defeated_deck = [] if copies_deck(run) else [cid for cid in defeated_deck if cid not in custom_cards.IDS]
            # A custom-only test/imported deck has no eligible post-duel card reward.
            reward_start = len(run['pool'])
            run['last_reward_cards'] = rng.sample(
                defeated_deck, min(BOSS_REWARD_CARDS if boss else 1, len(defeated_deck))
            )
            run['last_reward_card'] = next(iter(run['last_reward_cards']), None)
            run['pool'].extend(run['last_reward_cards'])
            run['defeated_opponents'] = sorted(set(run.get('defeated_opponents', [])) | {run['opponent']})
            coins_before_rewards = run['gold']
            run['last_rewards'], gold = rewards(run, result.get('events', []), int(result.get('reason', 0) or 0))
            run['last_gold'] = gold
            run['gold'] += gold
            run['shop_reward'] = run.get('route_rewards', {}).get(
                str(run['opponent']), shop_rewards.reward_for(run['opponent'])
            )
            run['bias'] = run['shop_reward']['key']
            run['round'] += 0 if run.get('encore_active') else 1
            # A mod's deck rules (mod_deck_rules.py) can raise the minimum after any duel, and a new banlist drops copies over it.
            import mod_deck_rules

            if boss or mod_deck_rules.current(run):
                run['last_deck_minimum_increase'] = max(0, ar.minimum(run) - minimum_before)
            if mod_deck_rules.current(run).get('limits'):
                ar.trim_to_copy_limit(run)
            cap = (LOW_LP if run.get('challenge_level', 0) >= LOW_LP_LEVEL else STARTING_LP) + ANKH_LP * ar.copies(
                run, 'ankh'
            )
            overflow = 0
            # Easy mode heals the boss's 2,000 LP after every won duel (mod_modes.after_duel_heal: tunable, and mod modes' own).
            base_heal = mod_modes.after_duel_heal(run, boss)
            if base_heal and ar.can_heal(run, between=True):
                healed = max(0, min(int(base_heal * ar.heal_scale(run)), cap - run['lp']))
                run['lp'] += healed
                run['last_boss_heal'] = healed
                overflow = base_heal - healed
            heal = (
                (
                    amount(run, 'victory_heal')
                    + amount(run, 'shop_heal')
                    + (coins_before_rewards // 10) * amount(run, 'coin_heal')
                )
                if ar.can_heal(run, between=True)
                else 0
            )
            # Ring of Defense: the LP the player's own cards took during this Duel (approved_relics.self_lp_lost).
            if ar.can_heal(run, between=True):
                heal += ar.self_lp_lost(run, result.get('events', []))
            heal = int(heal * ar.heal_scale(run))
            # Silver Chalice: all post-duel healing past the limit (boss, relic and coin healing) is not lost; every
            # 100 LP over becomes 3 coins.
            overflow += max(0, run['lp'] + heal - max(cap, run['lp']))
            run['lp'] = max(run['lp'], min(cap, run['lp'] + heal))
            if ar.has(run, 'chalice') and overflow >= CHALICE_STEP:
                coins = CHALICE_COINS * (overflow // CHALICE_STEP)
                run['gold'] += coins
                run['last_gold'] = run.get('last_gold', 0) + coins
                run['last_rewards']['Silver Chalice'] = run['last_rewards'].get('Silver Chalice', 0) + coins
                stats = run.setdefault('stats', {})
                stats['coins_earned'] = stats.get('coins_earned', 0) + coins
            for _ in range(
                int(amount(run, 'reward_card'))
                if defeated_deck and not copies_deck(run) and not CHARACTERS[run['character']].get('engine_deck')
                else 0
            ):
                bonus = rng.choice(defeated_deck)
                run['pool'].append(bonus)
                run['last_reward_cards'].append(bonus)
            for _ in range(
                COLLECTORS_BURDEN_CARDS * ar.copies(run, 'cursed_collectors_burden') if defeated_deck else 0
            ):
                bonus = rng.choice(defeated_deck)
                run['pool'].append(bonus)
                run['last_reward_cards'].append(bonus)
            # Lucky Loot (fused, 2026-12-09): the player picks a card of the defeated Deck after the rewards (relics_dec9b.choose).
            import relics_dec9b

            relics_dec9b.after_victory(
                run, defeated_deck, bool(copies_deck(run)), bool(CHARACTERS[run['character']].get('engine_deck'))
            )
            import reward_slots

            if CHARACTERS[run['character']].get('engine_deck'):
                del run['pool'][reward_start:]
                reward_slots.prepare_decks(
                    run,
                    1
                    + int(amount(run, 'reward_card'))
                    + COLLECTORS_BURDEN_CARDS * ar.copies(run, 'cursed_collectors_burden'),
                    rng,
                )
            else:
                reward_slots.prepare(run, defeated_deck, reward_start)
            # Absolute Random: a free Random Pack per copy, after the reward cards; the client opens it (run['free_packs']).
            run['free_packs'] = (
                random_cards.free_pack(run, rng) if ar.has(run, 'absolute_random') and not copies_deck(run) else []
            )
            pool_index = len(run['pool']) - sum(len(free_pack['cards']) for free_pack in run['free_packs'])
            for free_pack in run['free_packs']:
                free_pack['misprints'] = roll_misprints(run, free_pack['cards'], pool_index, rng)
                pool_index += len(free_pack['cards'])
            if run.get('encore_active'):
                run.update(encore_active=False, encore_won=True)
            run['stage'] = 'complete' if run['round'] == RUN_LENGTH or run.get('secret_challenge') else 'shop'
            endless.mark_final(run)
            # Award collection progress before generating this victory's shop.
            update_profile(run, True)
            if run['stage'] == 'shop':
                routes(run, rng)
                if not boss:
                    restock(run, rng)
                    mod_hooks.relic_moment(run, 'shop_opened', rng)
        if active_bounty and bounty_complete(active_bounty, result.get('events', []), g.BY_ID):
            reward = max(BOUNTY_REWARD_MIN, min(BOUNTY_REWARD_MAX, int(active_bounty.get('reward', BOUNTY_REWARD_MIN))))
            run['last_rewards']['Bounty List'] = reward
            run['last_gold'] += reward
            run['gold'] += reward
            run['last_bounty'] = {
                'id': active_bounty.get('id'),
                'title': active_bounty.get('title'),
                'completed': True,
                'reward': reward,
            }
        elif active_bounty:
            run['last_bounty'] = {
                'id': active_bounty.get('id'),
                'title': active_bounty.get('title'),
                'completed': False,
                'reward': 0,
            }
        if run['stage'] == 'shop' and 'bounty_list' in run.get('artifacts', []):
            ensure_bounty(run, rng, force=True)
        elif 'bounty_list' not in run.get('artifacts', []):
            run.pop('bounty_objective', None)
        if 'blank_relic' in run.get('artifacts', []):
            attribute_counts = {}
            # Attribute Surgery relics make every monster those Attributes (Discord, Nov 15: Blank Relic used to count the
            # printed ones), so with any of them owned each monster counts for each Surgery Attribute instead.
            surgery_attributes = [
                relic[len('attribute_') :].upper()
                for relic in run.get('artifacts', [])
                if relic
                in (
                    'attribute_light',
                    'attribute_dark',
                    'attribute_fire',
                    'attribute_water',
                    'attribute_wind',
                    'attribute_earth',
                )
            ]
            for card_id in g.deck(run):
                card = g.BY_ID.get(card_id)
                if not (card and card['data']['type'] & TYPE_MONSTER):
                    continue
                for attribute in (
                    dict.fromkeys(surgery_attributes)
                    if surgery_attributes
                    else [card.get('attribute')]
                    if card.get('attribute')
                    else []
                ):
                    attribute_counts[attribute] = attribute_counts.get(attribute, 0) + 1
            orb = {
                'LIGHT': 'light',
                'DARK': 'dark',
                'FIRE': 'ember',
                'WATER': 'tide',
                'WIND': 'gale',
                'EARTH': 'earth',
            }.get(max(attribute_counts, key=attribute_counts.get) if attribute_counts else None)
            became = orb or 'earth'
            run['artifacts'] = [became if relic == 'blank_relic' else relic for relic in run['artifacts']]
            run['blank_became'] = became
            relic_fusions.fuse(run)
        stats = run.setdefault('stats', {})
        stats['coins_earned'] = stats.get('coins_earned', 0) + run['last_gold']
        if boss and won:
            stats['bosses_defeated'] = stats.get('bosses_defeated', 0) + 1
        # Flawless needs a full record, so only runs counted from their first duel get this stat.
        if not run.get('timeline'):
            stats.setdefault('damage_taken', 0)
        for event in result.get('events', []):
            key = {
                'summon': 'monsters_summoned',
                'activate': 'cards_activated',
                'attack': 'attacks_declared',
                'damage': 'damage_dealt',
                'damage_taken': 'damage_taken',
            }.get(event.get('kind'))
            if key:
                stats[key] = stats.get(key, 0) + (
                    event.get('amount', 0) if key in ('damage_dealt', 'damage_taken') else 1
                )
        run['personal_bests'] = []
        if won and not mod_modes.no_progress(run):
            # A first win only sets the records: there is nothing to beat yet.
            profile = storage.profile()
            biggest_hit = max(
                [event.get('amount', 0) for event in result.get('events', []) if event.get('kind') == 'damage'],
                default=0,
            )
            for key, label, value in (
                ('best_payout', 'New best payout!', run['last_gold']),
                ('best_hit', 'New biggest hit!', biggest_hit),
            ):
                if value > profile.get(key, 0):
                    if profile.get(key):
                        run['personal_bests'].append(label)
                    profile[key] = value
            storage.write(storage.ROOT / 'profile.json', profile)
        if run['stage'] in ('complete', 'gameover'):
            run['finished_at'] = time.time()
        if ar.has(run, 'cursed_ominous_clock'):
            run['clock_turns'] = run.get('clock_turns', 0) + int(
                next(
                    (
                        event.get('turns', 0)
                        for event in result.get('events', [])
                        if event.get('kind') == 'duel_metrics'
                    ),
                    0,
                )
                or 0
            )
        # Magic Mirror copies a relic for one Duel only: once its rewards are paid, the copy ends, so a copied stat relic
        # no longer boosts cards in the shop (Discord 2026-11-12, Kzulu). The next Duel picks a new copy.
        run['mirror_copy'] = None
        # Copycat Mirror asks again before the next Duel (relics_dec10_b).
        run.pop('copycat_choice', None)
        run.setdefault('timeline', []).append(
            dict(
                duel=duel_number,
                loop=run.get('loop', 0) + 1,
                opponent=duel_opponent,
                won=won,
                lp_before_healing=int(result.get('lp', 0)),
                lp_after_healing=run['lp'],
                curses=list(run.get('duel_curses') or []),
                coins=run.get('last_gold', 0),
                turns=next(
                    (
                        event.get('turns', 0)
                        for event in result.get('events', [])
                        if event.get('kind') == 'duel_metrics'
                    ),
                    0,
                ),
            )
        )
        run['last_healing'] = {'before': int(result.get('lp', 0)), 'after': run['lp']}
        run['history'].append(result)
        if not won:
            update_profile(run)
        if won and boss and run['stage'] == 'shop':
            cursed_relics.create_offer(run, rng)
            if cursed_relics.pending(run):
                run['shop'] = []
            else:
                restock(run, rng)
                mod_hooks.relic_moment(run, 'shop_opened', rng)
        save(run)

    def ensure_shop_packs(run, rng=random):
        # Top the shop's booster row up to shop_pack_count(run); returns whether packs could be offered (None if nothing to do).
        if run.get('stage') != 'shop' or not buys_cards(run):
            return
        current = [item['id'] for item in run.get('shop', []) if item['kind'] == 'pack']
        count = shop_pack_count(run) - len(current)
        if count <= 0:
            return
        profile = storage.profile()
        import mod_shop

        options = [
            pack['id']
            for pack in PACKS
            if (not pack.get('draft_only') or ar.has(run, 'duelist_catalogue'))
            and pack['id'] not in current
            and shop_rewards.pack_offered(pack, rng)
            and unlocks.available('pack', pack['id'], profile)
            and mod_shop.pack_for(relic_affinity.team(run), pack)
        ]
        # Copycat's Randomizer sells Random Packs only.
        if random_cards.has_pool(run):
            options = [random_cards.RANDOM_PACK] * count
        for pack_id in options if random_cards.has_pool(run) else rng.sample(options, min(count, len(options))):
            run['shop'].append(
                dict(kind='pack', id=pack_id, price=pack_price(run, pack_id), sold=False, opponent_pack=False)
            )
        settle_lp_refunds(run)
        return bool(options)

    def pack_price(run, pid=None):
        """A booster pack's coin price under the relics owned now (same steps as restock: discount, then ar.price)."""
        import mod_shop

        return ar.price(
            run,
            'pack',
            max(1, round(mod_shop.pack_price(PACK_BY_ID.get(pid)) * max(0, 1 - amount(run, 'discount') / 100))),
        )

    def pack_refund(run, price):
        """Coins buying a booster pack gives back (Golden Receipt, Cursed Refund), at most its price minus 1."""
        return max(
            0, min(price - 1, amount(run, 'pack_refund') + CURSED_REFUND_COINS * ar.copies(run, 'cursed_cursed_refund'))
        )

    def settle_lp_refunds(run):
        """Blood Toll (Lawzt, Discord 2026-12-01; user: "discounts should lower LP costs"): coins are worth nothing while the
        shop takes LP, so a booster pack's refund comes off its price instead of being paid in coins. item['lp_refund'] holds
        the coins taken off (list price = price + lp_refund), so the LP shown and charged stay 10 per coin of item['price'].
        Idempotent; call it whenever the stock, Blood Toll or a refund relic changes. Without Blood Toll it restores the list
        price and buy() pays the refund in coins as before."""
        import payment

        lp = payment.in_lp(run)
        for item in run.get('shop') or []:
            if item.get('kind') != 'pack' or item.get('sold'):
                continue
            full = item['price'] + int(item.pop('lp_refund', 0) or 0)
            cut = pack_refund(run, full) if lp else 0
            item['price'] = full - cut
            if cut:
                item['lp_refund'] = cut

    def restock(run, rng=random, general_stock=False, spend=0, reroll=False):
        """Fill run['shop'] with a new stock: the encounter's featured singles (or general stock), packs, relics and decks.
        `spend` is a reroll's price, still to be charged, which deck offers must leave affordable; locked relics are kept."""
        import payment

        challenge_levels.suppress(run)
        reload_tuning()
        shop_rewards.normalize_run(run)
        profile = storage.profile()
        # Copycat's Randomizer (user, 2026-11-15): every single is one of the run's randomized cards, sold with the cards it needs
        # (a Ritual Monster comes with its Ritual Spell). Since 2026-12-10 (itch, Xer7) they go through the same steps as a
        # normal shop: the chosen category, the Deck weighting and the shop relics' slots pick from the run's pool, whose cards
        # fit categories by their generated type, Type, Attribute and effect (shop_rewards.random_matches).
        randomized_shop = random_cards.has_pool(run)
        eligible = (
            random_cards.shop_cards(run)
            if randomized_shop
            else [card for card in g.CARDS if unlocks.card_allowed(card, profile)]
        )
        removal_pool = [card for card in eligible if shop_rewards.removes_backrow(card)] or (
            eligible if randomized_shop else []
        )
        removal = rng.choices(removal_pool, weights=[card_rarity.weight(card['id']) for card in removal_pool], k=1)[0]
        eligible = [card for card in eligible if card['id'] != removal['id']]
        bias = run.get('bias', '')
        preferred = [card for card in eligible if shop_rewards.matches(card, bias)]
        like = set()
        held_relics = set(run.get('artifacts', [])) | {run.get('mirror_copy')}
        # Legendary Shackles likewise grants its own slot below.
        # Toon World now grants a separate guaranteed slot instead of weighting general stock.
        # One Deck weighting per restock, shared by the stock_sample calls below (relic_affinity.card_multipliers memo).
        affinity_memo = {}

        def stock_sample(cards, count, affinity=None, focus=''):
            # General stock uses the run's deck weighting (relic_affinity.card_multipliers, 2026-11-13); featured stock keeps its theme.
            boost = (
                archetype_relics.fused_stock_boost(
                    relic_affinity.card_multipliers(cards, run, affinity_memo), cards, run
                )
                if affinity
                else {}
            )
            # Mods' card rules (weights.json "card_category" / "single", mod_hooks.card_factors); {} without mods.
            modded = mod_hooks.card_factors(cards, run)
            return sorted(
                cards,
                key=lambda c: (
                    rng.random()
                    ** (
                        1
                        / (
                            (4 if c['id'] in like else 1)
                            * card_rarity.weight(c['id'])
                            * boost.get(c['id'], 1.0)
                            * modded.get(c['id'], 1.0)
                            * shop_rewards.focus_weight(c, focus)
                        )
                    )
                ),
                reverse=True,
            )[:count]

        themed = [card for card in eligible if card['id'] not in custom_cards.IDS]
        pool = preferred or themed
        if general_stock:
            top = stock_sample(eligible, FEATURED_SINGLES, affinity=True)
        elif run.get('history_mode') == 'tag' and len(run.get('tag_shop_rewards', [])) == 2:
            offered = themed + [removal]
            # Broad Tag categories follow both Decks too (shop_rewards.deck_weighted_slots, user 2026-11-26).
            deck_boost = (
                archetype_relics.fused_stock_boost(relic_affinity.card_multipliers(offered, run), offered, run)
                if any(shop_rewards.deck_weighted_slots(r['key']) for r in run['tag_shop_rewards'])
                else None
            )
            top = shop_rewards.tag_featured(offered, run['tag_shop_rewards'], rng, deck_boost)
        else:
            # Broad categories (Types, Attributes, Levels, Spells, Traps...) pick some or all of their featured cards with the
            # Deck weighting as well (user, 2026-11-26); the rest of the shelf stays random within the category.
            count = min(FEATURED_SINGLES, len(pool))
            weighted = shop_rewards.deck_weighted_slots(bias, count) if preferred else 0
            top = stock_sample(pool, weighted, affinity=True, focus=bias) if weighted else []
            top += stock_sample([card for card in pool if card not in top], count - len(top), focus=bias)
            top += stock_sample([card for card in themed if card not in top], FEATURED_SINGLES - len(top))
        # Exodia always shows at least one Forbidden One piece in its featured stock.
        tag_rewards = run.get('tag_shop_rewards', [])
        if 'exodia' in {bias} | {r['key'] for r in tag_rewards}:
            slots = None
            if len(tag_rewards) == 2:
                slots = []
                if tag_rewards[0]['key'] == 'exodia':
                    slots += [0, 1, 2]
                if tag_rewards[1]['key'] == 'exodia':
                    slots += [3, 4]
            top = shop_rewards.guarantee_exodia(top, eligible, rng, slots)
        remaining = [card for card in eligible if card not in top]
        rest = stock_sample(remaining, GENERAL_SINGLES, affinity=True)
        lens_count = ar.copies(run, 'prospector_lens')
        if lens_count:
            # The same cards the shop shows with the ultra rare finish (shop-ultra.js).
            is_ultra = lambda c: (
                c['id'] in card_rarity.ULTRA
                or any(str(printing.get('rarity', '')) == 'Ultra Rare' for printing in c.get('sets', []))
            )
            ultra_pool = [card for card in eligible if is_ultra(card)]
            ultra_bonus = stock_sample(
                [card for card in ultra_pool if card not in top and card not in rest], lens_count
            )
            while len(ultra_bonus) < lens_count and ultra_pool:
                ultra_bonus.append(rng.choice(ultra_pool))
            rest.extend(ultra_bonus)
        rest.append(removal)
        singles = top + rest

        # Bonus stock is additional to the ten normal singles and refreshes on rerolls.
        # A randomized card's name is borrowed from a real card, so in the Randomizer shop these slots take the cards of the
        # matching category (shop_rewards.random_matches) and the archetype relics' tests skip the name.
        def relic_stock(test, key):
            return [card for card in eligible if (shop_rewards.matches(card, key) if randomized_shop else test(card))]

        for relic, bonus in [
            (
                'archfiend_contract',
                relic_stock(
                    lambda c: (
                        'archfiend' in c['name'].lower()
                        or any(int(code) & 0xFFF == 0x45 for code in c.get('data', {}).get('setcodes', []))
                    ),
                    'archfiend',
                )
                if 'archfiend_contract' in held_relics
                else [],
            ),
            (
                'toon_world',
                relic_stock(lambda c: 'toon' in c['name'].lower() or c['name'] == 'Comic Hand', 'toon')
                if 'toon_world' in held_relics
                else [],
            ),
            ('legendary_shackles', shackles_stock(run, eligible + [removal])),
        ]:
            if relic in held_relics and bonus:
                singles.append(rng.choice(bonus))
        # Tag: Fusion Chamber offers a Fusion Monster either player owns a material for (user, 2026-12-07).
        owned = [
            g.BY_ID[cid]
            for cid in set().union(*(r.get('pool', []) for r in relic_affinity.team(run)))
            if cid in g.BY_ID
        ]
        # Oblivion Fusion Destruction keeps Fusion Chamber's slot (user, 2026-12-09).
        for relic in sorted(
            archetype_relics.NEW_IDS
            & (held_relics | ({'fusion_chamber'} if 'oblivion_fusion_destruction' in held_relics else set()))
        ):
            bonus = [
                card
                for card in eligible + [removal]
                if archetype_relics.matches(relic, dict(card, name='') if randomized_shop else card)
                and (relic != 'fusion_chamber' or archetype_relics.fusion_offerable(card, owned))
            ]
            if relic == 'destiny_hourglass':
                bonus = destiny_stock(run, bonus, team=True)
            if bonus:
                singles.append(rng.choice(bonus))
        items = [
            dict(
                kind='single',
                id=card['id'],
                price=SINGLE_PRICE + (TRIBUTE_SINGLE_EXTRA if card['level'] >= TRIBUTE_LEVEL else 0),
                sold=False,
            )
            for card in singles
        ]
        # Copycat's Randomizer: each single is sold with the rest of its bundle.
        if randomized_shop:
            bundles = random_cards.bundle_map(run)
            for item in items:
                if len(bundles.get(item['id'], ())) > 1:
                    item['bundle'] = list(bundles[item['id']])

        def usable(pid):
            # Old shops/routes can predate progression; an unlocked early pack is the fallback.
            return (
                'EN-LOB'
                if PACK_BY_ID.get(pid, {}).get('draft_only') or not unlocks.available('pack', pid, profile)
                else pid
            )

        # Discord Dec 11 (MasterC0re): a Tag loop's first shop has no current opponent (TagCampaign.routes clears it), and the
        # old .get default ran reward_for(None) even with a saved shop_reward, so the second Reroll lock crashed.
        reward = run.get('shop_reward') or (
            shop_rewards.reward_for(run['opponent']) if run.get('opponent') is not None else {}
        )
        tied_ids = [usable(reward.get('pack', 'EN-LOB'))]
        if run.get('history_mode') == 'tag' and len(tag_rewards) == 2:
            # Each seat chose an opponent for its guaranteed pack; the shared shop offers both.
            tied_ids = []
            for reward in tag_rewards:
                pack_id = usable(reward.get('pack', 'EN-LOB'))
                if pack_id not in tied_ids:
                    tied_ids.append(pack_id)
        pack_count = shop_pack_count(run)
        # Character-only mod packs (mod_shop.py "characters") join only their duelists' shops.
        import mod_shop

        pack_pool = [
            pack_id['id']
            for pack_id in PACKS
            if (not pack_id.get('draft_only') or ar.has(run, 'duelist_catalogue'))
            and pack_id['id'] not in tied_ids
            and shop_rewards.pack_offered(pack_id, rng)
            and unlocks.available('pack', pack_id['id'], profile)
            and mod_shop.pack_for(relic_affinity.team(run), pack_id)
        ]
        # A mod's pack with a shop chance (mod-merge.js "shop_chance_slot") is in that share of shops: once its roll above
        # passes, it takes a random slot before the other packs (Byxis on Discord, Dec 10: "even if i put 1 ... it doesnt
        # appear"; in the pool of ~90 packs it came 1-2% of the time). The game's packs (Stinkers) keep their rarer pool roll.
        room = max(0, pack_count - len(tied_ids))
        sure = [pack_id for pack_id in pack_pool if PACK_BY_ID.get(pack_id, {}).get('shop_chance_slot')]
        sure = rng.sample(sure, min(len(sure), room))
        rest = [pack_id for pack_id in pack_pool if pack_id not in sure]
        others = sure + rng.sample(rest, min(len(rest), room - len(sure)))
        pack_ids = tied_ids + others
        drawn = list(pack_ids)
        personal = CHARACTERS[run.get('shop_pack_character', run['character'])]['pack']
        # A Tag personal pack that is already a guaranteed pack keeps its random slot.
        if (
            (not general_stock or ar.has(run, 'morphing_jar_2'))
            and len(pack_ids) > 2
            and personal in PACK_BY_ID
            and not (len(tied_ids) > 1 and personal in tied_ids)
            and buys_cards(run)
        ):
            pack_ids[2] = personal
        # Tag (ATM on Discord, user 2026-11-21): the teammate's character pack takes the first extra slot, so every Tag shop
        # offers both players' character packs; it is skipped when it is already on the shelf.
        # This round's player may have no character pack (Ryou Bakura's 'RANDOM', user 2026-11-25: the partner's pack vanished from
        # the first shop); the partner's pack still takes its slot then. Both players on the same character (user, 2026-11-25):
        # that pack is offered twice, one copy for each player.
        team = run.get('shop_pack_characters') or []
        twin = None
        personal_slot = pack_ids[2] == personal if len(pack_ids) > 2 else False
        if (
            not personal_slot
            and personal not in PACK_BY_ID
            and (not general_stock or ar.has(run, 'morphing_jar_2'))
            and buys_cards(run)
        ):
            personal_slot = True
        if (
            run.get('history_mode') == 'tag'
            and len(team) == 2
            and len(pack_ids) > 3
            and personal_slot
            and not (general_stock and not ar.has(run, 'morphing_jar_2'))
        ):
            other = CHARACTERS[team[1]].get('pack') if 0 <= team[1] < len(CHARACTERS) else None
            same = 0 <= team[0] < len(CHARACTERS) and CHARACTERS[team[0]].get('pack') == other and pack_ids[2] == other
            if other in PACK_BY_ID and (same or other not in pack_ids[:3]):
                pack_ids[3] = other
                if same:
                    twin = 3
        # The slots after the character pack (Booster Shelf, Tag's extra packs) never repeat a pack already on the shelf, except
        # the same-character twin above.
        for slot in range(3, len(pack_ids)):
            if slot != twin and pack_ids[slot] in pack_ids[:slot]:
                spare = [pack_id for pack_id in pack_pool if pack_id not in pack_ids]
                if spare:
                    pack_ids[slot] = rng.choice(spare)
        # A sure mod pack the character packs pushed out takes the slot of an ordinary random pack instead.
        for pack_id in [pack_id for pack_id in sure if pack_id not in pack_ids]:
            free = [
                slot
                for slot in range(len(tied_ids), len(pack_ids))
                if pack_ids[slot] == drawn[slot] and drawn[slot] not in sure and drawn[slot] not in tied_ids
            ]
            if free:
                pack_ids[free[-1]] = pack_id
        # Ryou Bakura's first loadout: a random character booster in his character pack's slot (character_booster_slots).
        if not reroll and not general_stock and not randomized_shop and buys_cards(run):
            for slot in character_booster_slots(run, len(pack_ids)):
                boosters = character_boosters(run, profile)
                boosters = [pack_id for pack_id in boosters if pack_id not in pack_ids] or boosters
                if boosters:
                    pack_ids[slot] = rng.choice(boosters)
        if randomized_shop:
            pack_ids = [random_cards.RANDOM_PACK] * len(pack_ids)
        # Elsewhere a Random Pack sometimes takes one of the random pack slots. Tag too since 2026-11-16: its cards come from
        # seeds both devices share (random_cards.tag_pack).
        # It takes the second booster slot only, never the guaranteed pack or the character pack in the last slot (user, 2026-11-16:
        # it replaced the character booster).
        elif (
            any(
                not fixed_deck(r) and not CHARACTERS[r['character']].get('engine_deck')
                for r in relic_affinity.team(run)
            )
            and len(tied_ids) == 1
            and len(pack_ids) >= 3
            and random_cards.team_allowed(run)
            and rng.random() < random_cards.SHOP_CHANCE
            and pack_ids[1] not in sure
        ):
            # (Rolled first, so the odds after it stay; a sure mod pack keeps its slot.)
            pack_ids[1] = random_cards.RANDOM_PACK
        items += [
            dict(
                kind='pack',
                id=pack_id,
                price=mod_shop.pack_price(PACK_BY_ID.get(pack_id)),
                sold=False,
                opponent_pack=(slot < len(tied_ids)),
            )
            for slot, pack_id in enumerate(pack_ids)
        ]
        starter_decks = json.loads((g.ROOT / 'data/preconstructed.json').read_text(encoding='utf8'))
        chance = min(
            starter_decks['max_chance'],
            starter_decks['base_chance'] + max(0, run.get('gold_leaving_shop', 0)) * starter_decks['chance_per_gold'],
        )
        # Structured Approach (2026-12-09): at least 20%.
        if owns(run, 'structured_approach'):
            chance = max(chance, STRUCTURED_APPROACH_CHANCE)
        if buys_cards(run) and rng.random() < chance:
            choice = rng.choice(starter_decks['decks'])
            # A starter deck the player cannot pay for is not offered (Discord via the user, 2026-11-19: runs felt decided by
            # whether a deck showed up when it was affordable). The roll still happens, so no other odds or later draws move,
            # and nothing takes its place. The check uses the deck's final price (discounts and price relics below) and the
            # coins (LP with Blood Toll) left once `spend` (a reroll's price, charged after the new stock) is paid. In Tag the
            # host's run rolls the shared shop and holds the team's shared coins, which both carts are paid from.
            deck_price = ar.price(
                run, 'deck', max(1, round(starter_decks['price'] * max(0, 1 - amount(run, 'discount') / 100)))
            )
            # A run with no purse yet (bare test or legacy runs) keeps the old behaviour and is offered the deck.
            if (
                'gold' not in run
                and not payment.in_lp(run)
                or payment.can_pay(run, deck_price + max(0, int(spend or 0)))
            ):
                items.append(
                    dict(
                        kind='deck',
                        id=choice['id'],
                        name=choice['name'],
                        art=choice['art'],
                        cards=choice['cards'][:],
                        price=starter_decks['price'],
                        sold=False,
                    )
                )
        import choice_relics

        # How rare a relic is lives in archetype_relics.RARITY (was a coin flip here before 2026-11-13).
        available = shop_relic_pool(run)
        # The chosen category favours its relics after a duel; rerolls use normal weights.
        # {relic: tier}: strong, medium and light category relics (shop_rewards.CATEGORY_TIERS, user 2026-12-07).
        favored = {} if general_stock else shop_rewards.category_tiers(bias)
        # Tag: both players' picked categories favour their relics, not the host's alone (user, 2026-12-07); a relic in both takes
        # its stronger tier.
        if not general_stock and run.get('history_mode') == 'tag' and len(tag_rewards) == 2:
            favored = shop_rewards.category_tiers(*(r.get('key', '') for r in tag_rewards))
        count = min(
            SHOP_RELIC_SLOTS
            + amount(run, 'extra_artifact')
            + RUSTED_COMPASS_SLOTS * ar.copies(run, 'cursed_rusted_compass')
            + GRAND_BAZAAR_SLOTS * ar.copies(run, 'grand_bazaar'),
            len(available),
        )
        # Two weighted relic slots, then random ones (archetype_relics.shop_sample).
        modifier = max(0, 1 - amount(run, 'discount') / 100)
        archetype_relics.note_skipped(run, run.get('shop'))
        # Locked relics (user, 2026-11-13) stay through rerolls and into the next shop until bought or unlocked. A relic that can
        # no longer be offered (owned, fused away) drops its lock; they take relic slots first, the rest are rolled as usual.
        kept = [relic for relic in dict.fromkeys(run.get('relic_locks') or []) if relic in available][:count]
        run['relic_locks'] = kept
        # The beaten opponent's guaranteed relic (shop_rewards.route_relics, user 2026-11-26) takes the next relic slot; in Tag
        # each of the two opponents' relics does. Rerolls don't keep it: players lock it themselves.
        beaten = (
            tag_rewards
            if run.get('history_mode') == 'tag' and len(tag_rewards) == 2
            else [run.get('shop_reward') or {}]
        )
        guaranteed = (
            []
            if general_stock
            else [
                relic
                for relic in dict.fromkeys(r.get('relic') for r in beaten)
                if relic and relic in available and relic not in kept
            ][: max(0, count - len(kept))]
        )
        kept = kept + guaranteed
        prices = {
            relic: ar.price(run, 'artifact', max(1, round(ARTIFACTS[relic][1] * modifier))) for relic in available
        }
        # The guaranteed relics fill weighted slots, not the random one (archetype_relics.shop_sample weighted_taken).
        chosen = kept + archetype_relics.shop_sample(
            [relic for relic in available if relic not in kept],
            count - len(kept),
            run,
            rng,
            favored,
            shop_rewards.CATEGORY_RELIC_BOOST,
            prices,
            weighted_taken=len(guaranteed),
        )
        items += [dict(kind='artifact', id=relic, price=ARTIFACTS[relic][1], sold=False) for relic in chosen]
        for item in items:
            item['price'] = max(1, round(item['price'] * modifier))
        for item in items:
            item['price'] = ar.price(run, item['kind'], item['price'])
        # Mods' shop items, price changes and on_shop_stocked (mod_shop_items.py, user 2026-12-10).
        import mod_shop_items

        mod_shop_items.stock(run, items, rng, modifier)
        run['shop'] = items
        settle_lp_refunds(run)
        # Cursed Restock: one purchase per stock, so a new stock opens the shop again.
        run.pop('restock_bought', None)
        relic_fusions.greed_free_relic(run, rng)
        challenge_levels.suppress(run)

    def shop_relic_pool(run):
        """Relics the shop may offer: eligible, not owned (Golden Sleeve stacks) and not banished this run."""
        cursed = cursed_relics.approved()
        banished = set(run.get('relic_banishes') or [])
        import mod_shop

        return [
            relic
            for relic in ARTIFACTS
            if shop_relic_eligible(run, relic)
            and relic not in RETIRED_ARTIFACTS
            and relic not in cursed
            and (relic not in run['artifacts'] or relic == 'golden_sleeve' or mod_shop.can_level(run, relic))
            and relic not in banished
        ]

    def banish_relic(run, index, rng=random):
        """Banish a relic in stock (Discord suggestion, user 2026-11-24): pay banish_price coins and the shop never offers it again
        this run. Since 2026-11-25 (user) the slot is not rerolled: it stays empty (sold out) until the next reroll or shop."""
        cursed_relics.require_choice(run)
        if run.get('stage') != 'shop':
            raise ValueError('Shop is closed.')
        shop = run.get('shop', [])
        index = int(index)
        if not 0 <= index < len(shop) or shop[index].get('kind') != 'artifact' or shop[index].get('sold'):
            raise ValueError('Only relics in stock can be banished.')
        import payment

        key = shop[index]['id']
        price = banish_price(run)
        payment.pay(run, price, 'a banish')
        if not payment.in_lp(run):
            stats = run.setdefault('stats', {})
            stats['coins_spent'] = stats.get('coins_spent', 0) + price
        banished = list(run.get('relic_banishes') or [])
        run['relic_banishes'] = banished
        if key not in banished:
            banished.append(key)
        if key in (run.get('relic_locks') or []):
            run['relic_locks'].remove(key)
        shop[index] = dict(shop[index], sold=True, banished=True)
        shop_rewards.refresh_route_relics(run, rng)
        return {'banished': key, 'replacement': None, 'price': price}

    def reroll_price(run):
        """Coins for the next shop reroll: free with Dice Jar once per encounter or with free Cursed Restock rerolls, else
        10, 20, 40, 60, 100, 150, then 200 and +50 each."""
        if ar.free_use(run, 'dice_jar', 'shop') or ar.restock_free_left(run) > 0:
            return 0
        count = max(0, int(run.get('shop_rerolls', 0) or 0))
        import mod_shop_items

        return mod_shop_items.reroll_price([10, 20, 40, 60, 100, 150][count] if count < 6 else 200 + 50 * (count - 6))

    def lock_relic(run, index):
        """Toggle the lock on a relic in stock: locked relics survive rerolls and carry into the next shop (2026-11-13)."""
        if run.get('stage') != 'shop':
            raise ValueError('Shop is closed.')
        shop = run.get('shop', [])
        index = int(index)
        if not 0 <= index < len(shop) or shop[index].get('kind') != 'artifact' or shop[index].get('sold'):
            raise ValueError('Only relics in stock can be locked.')
        locks = run.setdefault('relic_locks', [])
        key = shop[index]['id']
        if key in locks:
            locks.remove(key)
        else:
            locks.append(key)
        # The encounter screen never previews a locked relic (Nori, Discord 2026-11-28).
        shop_rewards.refresh_route_relics(run, random)
        return {'locked': key in locks}

    def reroll_shop(run, rng=random):
        """Pay for and make a new shop stock; returns the coins charged."""
        cursed_relics.require_choice(run)
        if run.get('stage') != 'shop':
            raise ValueError('Shop is closed.')
        if (
            run.get('challenge_level') == -1
            and run.get('history_mode') != 'tag'
            and (copies_deck(run) or CHARACTERS[run['character']].get('engine_deck'))
        ):
            raise ValueError('There is no purchasable stock to reroll at LVL -1.')
        price = reroll_price(run)
        import payment

        if not payment.can_pay(run, price):
            payment.pay(run, price, 'a reroll')
        # Rerolls replace the encounter's featured singles with general stock.
        # Generate first so a failed restock cannot charge the player.
        # Resupply (2026-12-09): the boosted category stays on reroll.
        restock(run, rng, general_stock=not owns(run, 'resupply'), spend=price, reroll=True)
        payment.pay(run, price, 'a reroll')
        mod_hooks.relic_moment(run, 'shop_rerolled', rng)
        run['sleeve_rerolls'] = int(run.get('sleeve_rerolls', 0) or 0) + 1  # Morphing Jar sleeve (sleeve_progress.py)
        if price == 0 and ar.free_use(run, 'dice_jar', 'shop'):
            ar.use_free(run, 'shop')
        elif price == 0:
            ar.use_restock_free(run)
        else:
            run['shop_rerolls'] = int(run.get('shop_rerolls', 0) or 0) + 1
        return price

    def sell_relic(run, key):
        """Sell an owned relic for half its list price. Shadow relics can never be sold."""
        cursed_relics.require_choice(run)
        if run.get('stage') != 'shop':
            raise ValueError('Relics can only be sold in the shop.')
        if key not in ARTIFACTS or key not in run.get('artifacts', []):
            raise ValueError('You do not own that relic.')
        if key in run.get('cursed_artifacts', []) or key in cursed_relics.approved():
            raise ValueError('Shadow relics cannot be sold.')
        if key == 'broken_limiter' and run['artifacts'].count(key) == 1:
            counts = Counter(g.limit_identity(run['pool'][i]) for i in run.get('selected', []))
            if max(counts.values(), default=0) > MAX_COPIES:
                raise ValueError('Remove extra copies from your deck before selling Broken Limiter.')
        price = ARTIFACTS[key][1] // 2
        run['artifacts'].remove(key)
        run['gold'] += price
        if key == 'bounty_list':
            run.pop('bounty_objective', None)
        if key == 'dna_rewrite' and key not in run['artifacts']:
            run.pop('monster_type', None)
        if key == 'name_changer' and run.get('name_changes'):
            run['name_changes'].pop()
        if key in ('weighted_coins', 'weighted_dice'):
            import choice_relics

            choice_relics.clear_weight(run, key)
        stats = run.setdefault('stats', {})
        stats['coins_earned'] = stats.get('coins_earned', 0) + price
        settle_lp_refunds(run)  # a sold Golden Receipt no longer takes its refund off Blood Toll's LP prices
        save(run)
        return dict(relic=key, coins=price, gold=run['gold'])

    def shackles_stock(run, cards):
        # Returns the card list the Legendary Shackles relic stocks (see the rule below).
        # Legendary Shackles (2026-11-16 balance picks): only Forbidden One pieces the card pool does not hold yet; with all five,
        # Exodia support cards (the Exodia shop category's other cards) instead.
        # Tag: a piece counts as missing while either player's card pool lacks it (user, 2026-12-07).
        held = team_held(run)
        missing = [g.BY_NAME[name] for name in sorted(archetype_relics.EXODIA - held)]
        return missing or [
            card
            for card in cards
            if shop_rewards.matches(card, 'exodia') and card['name'] not in archetype_relics.EXODIA
        ]

    def team_held(run):
        """Card names every player's card pool holds: the run's alone, or in Tag both players' (relic_affinity.team)."""
        return set.intersection(
            *(
                {g.BY_ID[cid]['name'] for cid in player_run.get('pool', []) if cid in g.BY_ID}
                for player_run in relic_affinity.team(run)
            )
        )

    def destiny_stock(run, cards, team=False):
        # Returns the card list the Destiny Hourglass relic stocks: the missing pieces, else `cards`.
        # Destiny Hourglass (user, 2026-11-24): the Destiny Board and Spirit Message pieces the card pool does not hold yet; with
        # all five, its whole pool (Final Countdown too). In the Tag shop (team=True) a piece is missing while either player lacks
        # it; the card it adds when bought goes by the buyer's own pool.
        held = team_held(run) if team else {g.BY_ID[cid]['name'] for cid in run.get('pool', []) if cid in g.BY_ID}
        missing = [
            g.BY_NAME[name]
            for name in sorted(archetype_relics.DESTINY_PIECES - held)
            if name in g.BY_NAME and unlocks.card_allowed(g.BY_NAME[name])
        ]
        return missing or cards

    def acquire_relic(run, key, rng=random):
        """Add a relic and run its on-acquire effects; returns any cards it grants."""
        import choice_relics

        price_factor = lambda: max(0, 1 - amount(run, 'discount') / 100) * ar.price_mult(run)
        factor_before = price_factor()
        obtained = []
        # Only stock priced under the old relics is rescaled below. Packs Booster Box or a Grand Bazaar fusion add here were
        # priced partway through (ensure_shop_packs) and rescaling them too discounted them twice: they get the price a pack
        # made now would have instead.
        old_stock = {id(item) for item in run.get('shop') or []}
        run['artifacts'].append(key)
        if key == 'bounty_list':
            ensure_bounty(run, rng, force=True)
        if key == 'booster_shelf':
            ensure_shop_packs(run, rng)
        if key == 'final_hour':
            obtained.append(g.BY_NAME['Final Countdown']['id'])
        # Ninja Scroll, Destiny Hourglass, Guardian Arsenal and Scorpion Emblem bring 1 card of their pool (2026-11-16 balance picks).
        # Not for decks the player does not build from the card pool, or a randomized run's own cards.
        if key in archetype_relics.STARTER_CARD and not (
            copies_deck(run) or CHARACTERS[run['character']].get('engine_deck') or random_cards.has_pool(run)
        ):
            cards = [card for card in g.CARDS if unlocks.card_allowed(card) and archetype_relics.matches(key, card)]
            if key == 'destiny_hourglass':
                cards = destiny_stock(run, cards)
            if cards:
                obtained.append(
                    rng.choices(cards, weights=[card_rarity.weight(card['id']) for card in cards], k=1)[0]['id']
                )
        if key == 'stamp':
            run['stamped_singles'] = 0
        if key == 'ankh' and ar.can_heal(run, between=True):
            run['lp'] = run['lp'] + ANKH_LP
        if any(fusion['relic'] == 'grand_bazaar' for fusion in relic_fusions.fuse(run)):
            ensure_shop_packs(run, rng)
        # A new discount relic, or a fusion that changes the total discount, reprices the unsold stock.
        if price_factor() != factor_before:
            new_factor = price_factor()
            old_factor = factor_before
            if old_factor > 0:
                for item in run['shop']:
                    if (
                        id(item) in old_stock
                        and item.get('kind') != 'pack'
                        and not item.get('sold')
                        and not item.get('greed')
                    ):
                        item['price'] = max(
                            1, round((item['price'] + int(item.pop('lp_refund', 0) or 0)) * new_factor / old_factor)
                        )
        # Every pack costs the same, so packs get the exact fresh price instead of a rescaled one (rescaling a rounded price
        # drifted by 1: 16 beside a new 15 after Grand Bazaar fused).
        factor_changed = price_factor() != factor_before
        for item in run.get('shop') or []:
            if item.get('kind') == 'pack' and not item.get('sold') and (factor_changed or id(item) not in old_stock):
                item.pop('lp_refund', None)
                item['price'] = pack_price(run, item.get('id'))
        # Blood Toll: a new refund relic (Golden Receipt) lowers the LP price of the packs in stock, one fused away raises it.
        settle_lp_refunds(run)
        # Choice relics wait for the player's pick; Relic Picker and Card Picker are used up by it.
        if key in ar.CONSUMED_RELICS and key in run['artifacts']:
            run['artifacts'].remove(key)
        relic_fusions.greed_free_relic(run, rng)
        if key == 'relic_picker':
            choice_relics.queue_relic_pick(run, rng)
        if key == 'card_picker':
            run['card_picks'] = run.get('card_picks', 0) + 1
        if key == 'name_changer':
            run['name_change_picks'] = run.get('name_change_picks', 0) + 1
        # A weighted relic that fused straight away has no face left to choose.
        if key in ('weighted_coins', 'weighted_dice') and key in run['artifacts']:
            choice_relics.queue_weight_pick(run, key)
        mod_hooks.relic_moment(run, 'acquired', rng, only=key)
        return obtained

    # Faulty Printer: each monster obtained has a chance to come out misprinted. `base` is the pool index of the first card.
    # Bought singles and packs, and Absolute Random's free Random Packs (Discord 2026-11-26: rainbow packs never misprinted).
    def roll_misprints(run, obtained, base, rng=random):
        """Faulty Printer: each newly obtained monster (pool indices base, base+1...) may become a misprint with ATK/DEF
        changed by up to 1000 and a new Type and Attribute. Stored in run['card_mods']; returns what the client shows."""
        if not owns(run, 'faulty_printer'):
            return []
        from feedback_update import RACE_VALUES, ATTRIBUTE_VALUES

        chance = amount(run, 'faulty') / 100
        card_mods = run.setdefault('card_mods', {})
        fresh = []
        for offset, card_id in enumerate(obtained):
            card = g.BY_ID.get(card_id)
            if not card or not card['data']['type'] & TYPE_MONSTER:
                continue
            if rng.random() < chance:
                change = [
                    max(-(card['atk'] or 0), rng.randint(-MISPRINT_RANGE, MISPRINT_RANGE)),
                    max(-(card['defense'] or 0), rng.randint(-MISPRINT_RANGE, MISPRINT_RANGE)),
                ]
                # Only Types that monsters in the card pool actually have (no Psychic, Wyrm, Cyberse...).
                pool_types = sorted(
                    {
                        RACE_VALUES[pool_card['race']]
                        for pool_card in g.CARDS
                        if pool_card['data']['type'] & TYPE_MONSTER and pool_card['race'] in RACE_VALUES
                    }
                )
                change.extend([rng.choice(pool_types), rng.choice(list(ATTRIBUTE_VALUES.values()))])
                card_mods[str(base + offset)] = change
                new_race = {value: name for name, value in RACE_VALUES.items()}.get(change[2], card['race'])
                new_attribute = {value: name for name, value in ATTRIBUTE_VALUES.items()}.get(
                    change[3], card['attribute']
                )
                fresh.append(
                    dict(
                        pool=base + offset,
                        id=card_id,
                        name=card['name'],
                        atk=card['atk'] or 0,
                        defense=card['defense'] or 0,
                        datk=change[0],
                        ddef=change[1],
                        race=card['race'],
                        new_race=new_race,
                        attribute=card['attribute'],
                        new_attribute=new_attribute,
                    )
                )
        return fresh

    def buy(run, index, rng=random):
        """Buy shop item `index` and return the cards it gives; raises ValueError when it cannot be bought."""
        cursed_relics.require_choice(run)
        if run['stage'] != 'shop':
            raise ValueError('Shop is closed.')
        settle_lp_refunds(
            run
        )  # no-op unless a save from before 2026-12-01 holds Blood Toll pack prices without their refund
        item = run['shop'][index]
        if run.get('challenge_level') == -1 and item['kind'] == 'artifact':
            raise ValueError('Relics are disabled at LVL -1.')
        if copies_deck(run) and item['kind'] not in ('artifact', 'mod'):
            raise ValueError('Copycat borrows the opponent deck and can only buy relics.')
        if CHARACTERS[run['character']].get('engine_deck') and item['kind'] not in ('artifact', 'mod'):
            raise ValueError('The Dueling Engine uses reward decks and can only buy relics.')
        import payment

        if item['sold']:
            raise ValueError('Item unavailable.')
        if ar.restock_locked(run, item):
            raise ValueError('Cursed Restock: you can only buy 1 item from each shop stock.')
        if not payment.can_pay(run, item['price']):
            payment.pay(run, item['price'], 'this item')
        if item['kind'] == 'artifact' and item['id'] == 'golden_sleeve':
            from golden_cards import choices, pending

            available = set(run['pool'][i] for i in run.get('selected', [])) - set(choices(run))
            if len(available) <= pending(run):
                raise ValueError('Your current deck has no undesignated card for another Golden Card Sleeve.')
        obtained = []
        if item['kind'] == 'single':
            if not unlocks.card_allowed(g.BY_ID[item['id']]):
                raise ValueError('This card is still locked. See Collection unlocks.')
            obtained = list(item.get('bundle') or [item['id']])
            if amount(run, 'single_stamp'):
                run['stamped_singles'] = run.get('stamped_singles', 0) + 1
                if run['stamped_singles'] % max(1, amount(run, 'single_stamp')) == 0:
                    obtained.append(rng.choice([card for card in g.CARDS if unlocks.card_allowed(card)])['id'])
        elif item['kind'] == 'pack':
            obtained = (
                random_cards.open_pack(run, rng)
                if item['id'] == random_cards.RANDOM_PACK
                else open_pack(item['id'], rng)
            )
        elif item['kind'] == 'deck':
            obtained = item['cards'][:]
            if not obtained or any(cid not in g.BY_ID for cid in obtained):
                raise ValueError('This starter deck is invalid.')
        if item['kind'] == 'deck':
            profile = storage.profile()
            profile['decks_bought'] = profile.get('decks_bought', 0) + 1
            storage.write(storage.ROOT / 'profile.json', profile)
        elif item['kind'] == 'artifact':
            obtained += acquire_relic(run, item['id'], rng)
        elif item['kind'] == 'mod':
            import mod_shop_items

            obtained += mod_shop_items.buy(run, item, rng)
        if item['kind'] in ('single', 'pack') and amount(run, 'purchase_clone'):
            obtained += [cid for cid in obtained[:] if rng.random() < amount(run, 'purchase_clone') / 100]
        run['last_misprints'] = (
            roll_misprints(run, obtained, len(run['pool']), rng) if item['kind'] in ('single', 'pack') else []
        )
        stats = run.setdefault('stats', {})
        if not payment.in_lp(run):
            stats['coins_spent'] = stats.get('coins_spent', 0) + item['price']
        if item['kind'] == 'pack':
            stats['packs_bought'] = stats.get('packs_bought', 0) + 1
        if item['kind'] == 'single':
            run['singles_bought'] = run.get('singles_bought', 0) + 1
        if item['kind'] == 'artifact':
            run['relics_bought'] = run.get('relics_bought', 0) + 1
        if item['kind'] == 'pack':
            run['bought_pack_ids'] = sorted(set(run.get('bought_pack_ids', [])) | {item['id']})
        if item['kind'] in ('single', 'pack', 'deck'):
            run['card_purchases'] = run.get('card_purchases', 0) + 1
        run['pool'] += obtained
        run['purchased'] += len(obtained)
        payment.pay(run, item['price'], 'this item')
        item['sold'] = True
        if ar.has(run, 'cursed_cursed_restock') and not item.get('greed'):
            run['restock_bought'] = True
        if item.get('greed'):
            run['greed_relic_taken'] = ar.encounter_key(run)
        # Buying a locked relic ends its lock (Prunk44, MonkehestMan, IceRain, Discord 2026-11-29). restock only dropped locks on
        # relics that left the pool, so a used-up relic (Relic Picker, Card Picker) came back locked in every shop.
        if item['kind'] == 'artifact' and item['id'] in (run.get('relic_locks') or []):
            run['relic_locks'] = [a for a in run['relic_locks'] if a != item['id']]
        # A bought relic is no longer an opponent's guaranteed shop relic (Nori, Discord 2026-11-28: Earth Orb bought, then previewed).
        if item['kind'] == 'artifact':
            shop_rewards.refresh_route_relics(run, rng)
        # Under Blood Toll the refund already came off the LP price (settle_lp_refunds), so no coins are paid out here.
        if (
            item['kind'] == 'pack'
            and not payment.in_lp(run)
            and (amount(run, 'pack_refund') or ar.has(run, 'cursed_cursed_refund'))
        ):
            refund = pack_refund(run, item['price'])
            run['gold'] += refund
            stats = run.setdefault('stats', {})
            stats['coins_earned'] = stats.get('coins_earned', 0) + refund
        mod_hooks.item_bought(run, item, rng)
        import mod_shop_items

        mod_shop_items.bought(run, item, rng, obtained)
        update_profile(run)
        save(run)
        return obtained

    def buy_many(run, indices, rng=random):
        """Buy several shop items at once (checked and paid together); returns [{kind, id, cards}] for each."""
        indices = list(dict.fromkeys(int(i) for i in indices))
        if not indices:
            return []
        if any(i < 0 or i >= len(run['shop']) for i in indices):
            raise ValueError('Unknown shop item.')
        items = [run['shop'][i] for i in indices]
        import payment

        if run.get('stage') == 'shop':
            settle_lp_refunds(run)
        if not payment.can_pay(run, sum(item['price'] for item in items)):
            payment.pay(run, sum(item['price'] for item in items), 'these items')
        if run['stage'] != 'shop' or any(item['sold'] for item in items):
            raise ValueError('Item unavailable.')
        if ar.has(run, 'cursed_cursed_restock') and (
            sum(not item.get('greed') for item in items) > 1 or any(ar.restock_locked(run, item) for item in items)
        ):
            raise ValueError('Cursed Restock: you can only buy 1 item from each shop stock.')
        if copies_deck(run) and any(item['kind'] != 'artifact' for item in items):
            raise ValueError('Copycat can only buy relics.')
        if CHARACTERS[run['character']].get('engine_deck') and any(item['kind'] != 'artifact' for item in items):
            raise ValueError('The Dueling Engine can only buy relics.')
        if any(item['kind'] == 'single' and not unlocks.card_allowed(g.BY_ID[item['id']]) for item in items):
            raise ValueError('Card is locked.')
        bought = []
        misprints = []
        for i in indices:
            cards = buy(run, i, rng)
            misprints += run.get('last_misprints', [])
            bought.append(dict(kind=run['shop'][i]['kind'], id=run['shop'][i]['id'], cards=cards))
        run['last_misprints'] = misprints
        return bought

    # Publish the inner functions on the campaign module, so callers use them as campaign.buy(...), campaign.save(...).
    for name in [
        'acquire_relic',
        'load_run',
        'save',
        'open_pack',
        'new_run',
        'copy_deck',
        'engine_deck',
        'routes',
        'prepare_duel',
        'opponent_deck',
        'rewards',
        'finish_duel',
        'restock',
        'reroll_price',
        'reroll_shop',
        'lock_relic',
        'banish_relic',
        'shop_relic_pool',
        'sell_relic',
        'buy',
        'buy_many',
        'roll_misprints',
        'unlock_text',
        'unlock_rule',
        'update_profile',
        'route_choices',
        'boss_curse_block',
        'amount',
    ]:
        setattr(g, name, locals()[name])
    g.banish_price = banish_price
    g.shackles_stock, g.destiny_stock = (
        shackles_stock,
        destiny_stock,
    )  # the Tag shop tests read the bonus stock (2026-12-07)
    g.bounty_complete = bounty_complete
    g.ensure_bounty = ensure_bounty
    g.bounty_objectives = BOUNTY_OBJECTIVES
