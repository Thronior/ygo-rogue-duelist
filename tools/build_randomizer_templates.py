"""Real-card data for the randomizer (user, 2026-11-19): what the game's own cards do, so randomized cards follow it.

Reads the recreation of every real card as randomizer blocks (temp/recreate/cards, made by tools/recreate_cards.py;
only cards marked full) and writes data/randomizer-templates.json, which ships with the game:
  templates  real uses of blocks the generator cannot roll by itself: [slot, parameters, timing, effect kind]. A
             randomized card that rolls one of these blocks copies the parameters of a real use ("target 1 Spell/Trap
             your opponent controls; return it to the hand") and, when every real use has a timing, one of those
             timings, so it says what real cards say, as often. Uses that name a specific card are left out (randomized
             pools rarely hold that card).
  lua        per template block, what its Lua does that the generator must know: a mandatory trigger, this card in the GY
  counts     per slot and category, how many real effects use each block (rollable blocks and templates)
  structure  per slot, the real share of always-on effects, and of activated effects with a timing, a condition or a
             cost; for Fusion / Ritual Monsters and Ritual Spells, the share of cards with an effect
randomizer.py turns on every template except those in TEMPLATE_OFF (each one is tested in the duel engine first).
  python/python.exe tools/build_randomizer_templates.py"""

import json, re, sys, collections
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'tools'))
from safe_write import write_bytes
import os

os.environ['RANDOMIZER_RAW_TEXT'] = '1'  # the deck is built from the blocks' own texts, not the reworded ones
import randomizer as R

# Parameters that name a specific card, archetype or board: real uses with them are not templates. CATS are the
# block categories counted; MIN_USES the real uses a block needs to become a template.
SPECIFIC = {'names', 'codes', 'code', 'name', 'payoff_name', 'board_name', 'board', 'board_code', 'setcode'}
CATS = ('conds', 'costs', 'acts', 'limits')
MIN_USES = 1  # every mapped block (user, Nov 19: use the recreation's blocks in the randomizer)
TYPE_MONSTER = 1  # EDOPro TYPE_* bits of a card's type
TYPE_SPELL = 2
MIN_NAMED_LENGTH = 6  # shorter card names are not looked for in a use's text (too many false matches)
BUDGET_PERCENTILE = 0.9  # a slot's power budget: this percentile of its real effects' strength


def lua_facts(keys):
    """Mandatory triggers and GY timings, read from each block's Lua definition (one table entry or R.X.key=...)."""
    lua = (ROOT / 'data/randomizer/randomizer.lua').read_text(encoding='utf8')
    facts_by_key = {}
    for key in keys:
        match = re.search(r'(?:^|\n)\s*(?:R\.\w+\.)?' + re.escape(key) + r'\s*=\s*\{(.{0,700})', lua, re.S)
        if not match:
            continue
        body = match.group(1)
        facts = {}
        if re.search(r'forced\s*=\s*true', body.split('\n\t},')[0]):
            facts['forced'] = True
        if 'LOCATION_GRAVE' in body.split('\n\t},')[0] and 'IsLocation' in body:
            facts['gy'] = True
        if facts:
            facts_by_key[key] = facts
    return facts_by_key


KIND_TAGS = ('spirit', 'toon', 'union')
# Blocks that are a whole effect, not a piece: the Lua builds them on their own (R.Rule), or their text is a whole
# sentence with its own trigger ("when this card inflicts Battle Damage, ..."). They stay with their card, whole.
LUA_RULES = set(
    re.findall(r'^R\.Rule\.(\w+)=', (ROOT / 'data/randomizer/randomizer.lua').read_text(encoding='utf8'), re.M)
)
RACE_LIST = re.compile(
    '(?:(?:'
    + '|'.join(re.escape(race) for race in sorted(R.RACES, key=len, reverse=True))
    + r')(?:, and |, | and | or |, or )?)+ monsters'
)
SHUFFLED_RULES = {
    'archetype_no_standby_cost',
    'archetype_destroyed_search',
}  # Lua rules built to stand alone: dealt like any piece
SENTENCE = re.compile(r'^(Once|When|If|During|While|At|Each|You cannot|This card)\b|^(when|if|once|while|you cannot)\b')
# An action that only works with its real timing (it negates, or reads the attack or battle) keeps that timing, and
# one that reads its cost ("the number banished for this effect", "that many") keeps its costs.
NEEDS_TIMING = re.compile(r'negate|attack|battl|chain|redirect')
TIMING_TEXT = re.compile(
    r'\bnegate|\bthat (?:Spell|Trap|card|monster|attack|effect|draw)\b|\bthe (?:attack|attacking|attacked|activated|Summoned)\b',
    re.I,
)
# Pieces that only set up another effect of their card (counters it places, a count it keeps): dealt alone they did
# nothing ("Place 1 counter on this card during each of your Standby Phases", Discord Nov 20). A card with one keeps
# all its effects, whole.
SETUP_ONLY = {
    'wave_motion_counter',
    'breaker_place_counter',
    'hannibal_counter_setup',
    'hannibal_normal_summon_counter',
    'royal_magical_library_counters',
    'spell_counter_per_spell_activation',
    'mausoleum_proc',
    'manticore_grave_flag',  # "If this card is sent to the GY, remember it until the End Phase" (Nov 20)
    # a timing that needs another effect of its card: "When this card is Special Summoned from your hand by its own
    # effect" was dealt to cards with no such effect (Discord Nov 21, Minomushi Warrior)
    'gilasaurus_procedure_summoned',
    # pieces about this card as a Trap Monster stay with the effect that makes it one: "While this card is a monster,
    # ..." was dealt to a Continuous Trap that never becomes a monster (Discord Nov 22, "Enervating Mist")
    'tiki_soul_protect',
    'zoma_burn',
    # "When this card is destroyed by a card effect while equipped" needs its card's own equip effect (Nov 23 review)
    'blast_with_chain_destroyed',
    # "When this card leaves the field, destroy the monster it Special Summoned" without the effect that Special Summons
    # it (500-card review, Nov 24)
    'ninjitsu_transform_leave_destroy',
    # Dec 7 splits: Tiki Curse's "If another Trap Monster battles" stays with its Trap Monster Summon; counters and
    # marks only its own card places (Spell Counters on a draw or a resolved Spell, "place 1 counter on this card",
    # Revival Jam's mark) and the conditions that read them
    'trap_monster_battle_destroy',
    'place_counter_self',
    'spell_counter_on_opp_draw',
    'spell_counter_on_spell_resolve',
    'marked_for_revival',
    'self_spell_counters',
}
READS_COST = re.compile(
    r'for this effect|for the cost|that many|the (?:discarded|Tributed|banished|sent|paid)\b|as many', re.I
)
DCATS = ('conds', 'costs', 'acts', 'limits', 'others')
# Archetypes (user, Nov 19): a piece that names an archetype ("Archfiend monster", "'Gravekeeper's' monster", or an
# archetype code) is dealt, and the card it lands on takes the archetype into its name and its codes (_ar). Toon is a
# monster kind, LV a Level series, Exodia a set; archetypes that are also a Type ("Aqua monsters") mean the Type.
_ARCH = json.loads((ROOT / 'data/archetypes.json').read_text(encoding='utf8'))['archetypes']
ARCH = {
    archetype['name']: archetype['setcode']
    for archetype in _ARCH
    if archetype['name'] not in {'Toon', 'LV', 'Exodia', 'Forbidden One'} and archetype['name'] not in R.RACES
}
ARCH_BY_CODE = {code: name for name, code in ARCH.items()}
ARCH_TEXT = re.compile(
    r'''(?<!["\w])['\u2018]?('''
    + '|'.join(re.escape(name) for name in sorted(ARCH, key=len, reverse=True))
    + r''')['\u2019]?\s+(?:monsters?|cards?|Spells?|Traps?)\b'''
)


def archetypes(cat, p):
    """[[name, setcode]] of every archetype a piece names in its text or filter, or by its setcode."""
    meta = R.CATEGORIES[cat].get(p['k'], {})
    text = ' '.join(str(part) for part in (meta.get('text', ''), meta.get('tclause', ''), p.get('filter', '')))
    found = list(
        dict.fromkeys(
            ARCH_TEXT.findall(text) + ([ARCH_BY_CODE[p['setcode']]] if p.get('setcode') in ARCH_BY_CODE else [])
        )
    )
    return [[name, ARCH[name]] for name in found]


def apply_splits(cards):
    """Big blocks rebuilt from smaller ones (user, Nov 19: "Pandemonium can still be broken down"): data/randomizer-splits.json
    maps a big block to, per real card, the effects that replace the effect holding it. A split is used only when every
    piece is a known block that fits the card; the others are reported and the card keeps its big block."""
    path = ROOT / 'data/randomizer-splits.json'
    if not path.exists():
        return cards, {}
    splits = json.loads(path.read_text(encoding='utf8')).get('splits', {})
    category_of = {key: category for category, table in R.CATEGORIES.items() for key in table}
    report = collections.Counter()
    rebuilt = []
    for card in cards:
        effects = []
        for effect in card.get('effects', []):
            keys = [piece['k'] for piece in effect.get('acts', [])]
            big = next((key for key in keys if key in splits and card['name'] in splits[key]), None)
            if big is None:
                effects.append(effect)
                continue
            # "keep": ["conds", ...] takes those pieces from the effect it replaces (Nov 30: Twin-Barrel Dragon's three Summon
            # timings share one split)
            replacement = [
                {**split, **{cat: effect.get(cat, []) for cat in split.get('keep', ())}}
                for split in splits[big][card['name']]
            ]
            bad = [
                piece.get('k')
                for split in replacement
                for cat in DCATS
                for piece in split.get(cat, [])
                if category_of.get(piece.get('k')) != cat
                or card['slot'] not in R.CATEGORIES[cat][piece['k']].get('fits', ())
            ]
            if bad or not replacement:
                report['split refused (unknown or unfitting block)'] += 1
                print('  split refused:', big, card['name'], bad)
                effects.append(effect)
                continue
            report['effects split'] += 1
            effects += [
                {
                    'kind': split.get('kind', 'activated'),
                    **{cat: [dict(piece) for piece in split.get(cat, [])] for cat in DCATS},
                }
                for split in replacement
            ]
        rebuilt.append({**card, 'effects': effects})
    return rebuilt, dict(report)


def build_deck(cards, named):
    """The deal (user, Nov 19): every real card as a shell, every piece of its effects in a bag. randomizer.py shuffles the
    shells and deals the pieces back into them, so every block, amount, card type and stat line appears as often as on the
    real cards. A shell keeps what makes it work: its summoning rules, its Spirit / Toon pieces, a Flip monster's FLIP
    timing (Unions use the generic Union procedure: real Union blocks name their partner cards). Pieces that name real
    cards keep them (user, Nov 19): each named card (codes / names / code / name) is marked with its kind (_nk) and the
    deal swaps it for a randomized card dealt before it. Pieces whose text names a card with no parameter to swap (the
    name is in the block itself), archetype and board pieces, blocks with real faults (randomizer.DEAL_OFF) and
    blocks with no Lua are left out. Big blocks whose steps exist as blocks (randomizer.BUNDLES) go in as their steps."""
    name_of = {card['id']: card['name'] for card in json_era}
    kind_of = {
        card['id']: (
            'monster'
            if card['data']['type'] & TYPE_MONSTER
            else 'spell'
            if card['data']['type'] & TYPE_SPELL
            else 'trap'
        )
        for card in json_era
    }
    SWAP = {'names', 'codes', 'code', 'name'}

    def ok(cat, p):
        """Whether a piece can go in the deal: it has Lua, isn't in DEAL_OFF, and names no card the deal can't swap."""
        meta = R.CATEGORIES[cat].get(p['k'])
        if meta is None or meta.get('lua') is False or p['k'] in R.DEAL_OFF:
            return False
        if (SPECIFIC - SWAP - {'setcode'}) & set(p):
            return False
        if SWAP & set(p):
            return bool(named_codes(p))
        try:
            text = R._fmt(
                (meta.get('tclause', '') + ' ' + meta.get('gen_text', meta.get('text', ''))).replace('{what}', 'card'),
                dict(p),
                {'slot': 'm_main', 'name': 'X'},
            )
        except Exception:
            return True
        return not named.search(text)

    def named_codes(p):
        """The real card ids a piece names (codes / code) that are in the era pool."""
        codes = list(p.get('codes') or []) + ([p['code']] if isinstance(p.get('code'), int) else [])
        return [code for code in codes if code in kind_of]

    def mark(p):
        # the kinds of the cards a piece names, so the deal can swap in randomized cards of the same kind
        codes = named_codes(p)
        if codes and not p.get('names') and not (isinstance(p.get('name'), str) and p.get('name')):
            p = {**p, 'names': [name_of[code] for code in codes]}  # its text says them (they were only codes)
        return {**p, '_nk': [kind_of[code] for code in codes]} if codes else p

    def markar(cat, p):
        # a piece for one Type whose filter lists the Types of its whole real effect ("Machine and Pyro monsters" on the
        # Machine piece) says only its own Type once dealt alone
        if isinstance(p.get('race'), str) and isinstance(p.get('filter'), str):
            others = [
                race
                for race in R.RACES
                if race != p['race'] and re.search(r'(?<![\w-])' + re.escape(race) + r'(?![\w-])', p['filter'])
            ]
            if others:
                p = {**p, 'filter': RACE_LIST.sub(p['race'] + ' monsters', p['filter'], count=1)}
        if (
            'exclude_codes' in p
        ):  # the real cards an archetype search leaves out mean nothing on randomized cards (user, Nov 19)
            p = {name: value for name, value in p.items() if name != 'exclude_codes'}
            if isinstance(p.get('filter'), str):
                p['filter'] = re.sub(r'\s+except (?:the )?\w+ excluded cards?', '', p['filter'])
        found = archetypes(cat, p)
        if (
            found
            and p.get('setcode') in ARCH_BY_CODE
            and 'filter' not in p
            and '{filter}' in str(R.CATEGORIES[cat].get(p['k'], {}))
        ):
            where = {
                'gy': ' in your GY',
                'deck': ' in your Deck',
                'hand': ' in your hand',
                'banished': ' that is banished',
                'deck_hand': ' in your hand or Deck',
                'deck_gy': ' in your Deck or GY',
            }.get(p.get('zone'), '')
            if p.get('side') == 'opp':
                where = where.replace('your', 'your opponent\'s')
            p = {
                **p,
                'filter': f'"{ARCH_BY_CODE[p["setcode"]]}" '
                + ('card' if p.get('kind') in ('spell', 'trap', 'card') else 'monster')
                + where,
            }  # the text says which cards, and where
        return {**p, '_ar': found} if found else p

    def evkey(e):
        """The key of an effect's event condition (its timing), or None."""
        return next(
            (
                piece['k']
                for piece in e.get('conds', [])
                if R.CATEGORIES['conds'].get(piece['k'], {}).get('kind') == 'event'
            ),
            None,
        )

    def timed(p):
        """Whether an action only works with its real timing (see NEEDS_TIMING / TIMING_TEXT)."""
        meta = R.ACTS.get(p['k'], {})
        return bool(
            meta.get('ctx')
            or meta.get('ctx_events')
            or NEEDS_TIMING.search(p['k'])
            or any(NEEDS_TIMING.search(name) for name in p if name != 'k')
            or TIMING_TEXT.search(meta.get('text', ''))
        )

    shells = []
    bags = collections.defaultdict(list)
    excluded = collections.Counter()
    for card in cards:
        slot = card['slot']
        if slot == 's_ritual':
            continue  # a Ritual Spell is made with its Ritual Monster
        tags = [tag for tag in card.get('frame_tags', []) if tag in KIND_TAGS + ('flip',)]
        # Shell keys (read by randomizer.py's deal): s slot, f frame, t kind tags, an effects that stay on the shell
        # whole, sk one outline per effect the deal fills (its piece counts n, power p and action strength pa), st
        # [Level, ATK, DEF] and ra [Type, Attribute].
        shell = dict(s=slot, f=card.get('frame', ''), t=tags, an=[], sk=[])
        pinned = any(
            piece['k'] in SETUP_ONLY
            for effect in card.get('effects', [])
            for cat in DCATS
            for piece in effect.get(cat, [])
        )
        for effect in card.get('effects', []):
            keys = {piece['k'] for cat in DCATS for piece in effect.get(cat, [])}
            # what makes a Spirit or a Toon, and every summoning rule, stays with its card
            kind_piece = (
                'spirit' in tags and (keys & {'spirit_return'} or (effect['kind'] == 'rule' and keys == {'cannot_ss'}))
            ) or ('toon' in tags and any(key.startswith('toon_') for key in keys))
            if 'union' in tags and effect['kind'] == 'rule':
                excluded['union rule (generic Union instead)'] += 1
                continue
            if kind_piece or effect['kind'] == 'rule':
                if all(ok(cat, piece) for cat in DCATS for piece in effect.get(cat, [])):
                    shell['an'].append(
                        {cat: [markar(cat, mark(piece)) for piece in effect.get(cat, [])] for cat in DCATS}
                        | {'kind': effect['kind']}
                    )
                else:
                    excluded['rule naming a real card'] += 1
                continue
            if not effect.get('acts'):
                continue
            if pinned:
                if all(ok(cat, piece) for cat in DCATS for piece in effect.get(cat, [])):
                    shell['an'].append(
                        {cat: [markar(cat, mark(piece)) for piece in effect.get(cat, [])] for cat in DCATS}
                        | {'kind': effect['kind'], 'whole': True}
                    )
                else:
                    excluded['effect of a card with a setup piece, naming a real card'] += 1
                continue
            # a die whose results name its card's own actions (Dec 7 splits: Dicephoon's "1: You take 1000 damage. 2-4: ...")
            # stays whole with them: dealt alone its bands named actions the card was not dealt
            if any(piece.get('k') == 'dice_branch' and piece.get('bands') for piece in effect.get('others', [])):
                if all(ok(cat, piece) for cat in DCATS for piece in effect.get(cat, [])):
                    shell['an'].append(
                        {cat: [markar(cat, mark(piece)) for piece in effect.get(cat, [])] for cat in DCATS}
                        | {'kind': effect['kind'], 'whole': True}
                    )
                else:
                    excluded['whole effect naming a real card or turned off'] += 1
                continue
            if any(
                piece['k'] not in SHUFFLED_RULES
                and (
                    piece['k'] in LUA_RULES
                    or SENTENCE.match(R.ACTS.get(piece['k'], R.AURAS.get(piece['k'], {})).get('text', ''))
                )
                for piece in effect['acts']
            ):
                if all(ok(cat, piece) for cat in DCATS for piece in effect.get(cat, [])):
                    shell['an'].append(
                        {cat: [markar(cat, mark(piece)) for piece in effect.get(cat, [])] for cat in DCATS}
                        | {'kind': effect['kind'], 'whole': True}
                    )
                else:
                    excluded['whole effect naming a real card or turned off'] += 1
                continue
            acts = []
            for piece in effect['acts']:
                if piece['k'] in R.BUNDLES:
                    acts += [
                        {name: value for name, value in step.items() if name not in ('link', 'part', 'bundle')}
                        for step in R.BUNDLES[piece['k']]({name: value for name, value in piece.items() if name != 'k'})
                    ]
                else:
                    acts.append(piece)
            kept = {
                cat: [
                    markar(cat, mark(piece))
                    for piece in (acts if cat == 'acts' else effect.get(cat, []))
                    if ok(cat, piece)
                ]
                for cat in DCATS
            }
            excluded['pieces naming a real card or turned off'] += sum(
                len(acts if cat == 'acts' else effect.get(cat, [])) - len(kept[cat]) for cat in DCATS
            )
            if evkey(effect) and not evkey({'conds': kept['conds']}):
                # its timing was left out: an action that needs a timing goes too (it errored on another one)
                timed_out = [piece for piece in kept['acts'] if timed(piece)]
                kept['acts'] = [piece for piece in kept['acts'] if not timed(piece)]
                excluded['pieces naming a real card or turned off'] += len(timed_out)
            # an effect that is only a drawback ("Skip your next 2 Draw Phases", "your opponent gains 200 LP") is never dealt on
            # its own: its card keeps the layout and the deal fills it (review of 200 cards, Nov 23)
            if kept['acts'] and all(R._drawback_only(piece) for piece in kept['acts']):
                excluded['effects that are only a drawback (layout kept)'] += 1
                kept['acts'] = []
            # a drawback piece of a longer effect ("draw 2, then discard 1") is dealt on its own too, where it is only a
            # drawback: the deal drew and refused it thousands of times (seed 47 lost 40 cards, Nov 24). It is left out.
            elif any(R._drawback_only(piece) for piece in kept['acts']):
                excluded['drawback pieces of longer effects'] += sum(
                    1 for piece in kept['acts'] if R._drawback_only(piece)
                )
                kept['acts'] = [piece for piece in kept['acts'] if not R._drawback_only(piece)]
            if not kept['acts']:
                # nothing of it can be used (its blocks name cards in their text or are faulty): its card keeps the layout, the
                # deal fills it with other pieces, so the card's frame still counts
                excluded['effects with no usable action (layout kept)'] += 1
                event = evkey(effect)
                fixed = 'flip' if 'flip' in tags and event == 'flip' else None
                counts = dict(
                    a=len(acts),
                    c=len(effect.get('costs', [])),
                    l=len(effect.get('limits', [])),
                    o=len(effect.get('others', [])),
                    st=sum(
                        1
                        for piece in effect.get('conds', [])
                        if R.CATEGORIES['conds'].get(piece['k'], {}).get('kind') != 'event'
                    ),
                    ev=int(event is not None),
                )
                shell['sk'].append(dict(kind=effect['kind'], n=counts, **({'fix': 'flip'} if fixed else {})))
                continue
            event = evkey({'conds': kept['conds']})
            fixed = 'flip' if 'flip' in tags and event == 'flip' else None
            # an action that needs a timing its real effect never had builds that timing itself (Judgment of Anubis): whole
            if (
                event is None
                and len(kept['acts']) == len(acts)
                and any(
                    timed(piece)
                    and not R.ACTS.get(piece['k'], {}).get('ctx')
                    and not R.ACTS.get(piece['k'], {}).get('ctx_events')
                    for piece in kept['acts']
                )
                and all(ok(cat, piece) for cat in DCATS for piece in effect.get(cat, []))
            ):
                shell['an'].append(
                    {cat: [markar(cat, mark(piece)) for piece in effect.get(cat, [])] for cat in DCATS}
                    | {'kind': effect['kind'], 'whole': True}
                )
                excluded['whole effect (its action makes its own timing)'] += 1
                continue
            counts = dict(
                a=len(kept['acts']),
                c=len(kept['costs']),
                l=len(kept['limits']),
                o=len(kept['others']),
                st=sum(1 for piece in kept['conds'] if R.CATEGORIES['conds'][piece['k']].get('kind') != 'event'),
                ev=int(event is not None),
            )
            # how strong the real effect is: the deal lets a dealt effect be as strong as the real one in its place
            try:
                clean = {
                    cat: [{name: value for name, value in piece.items() if name != '_nk'} for piece in kept[cat]]
                    for cat in DCATS
                }
                power = round(R.power_score(clean, slot), 2)
                strength = round(sum(R._act_strength(act, {'slot': slot, 'name': 'X'}) for act in clean['acts']), 2)
            except Exception:
                power = strength = 0
            shell['sk'].append(
                dict(kind=effect['kind'], n=counts, p=power, pa=strength, **({'fix': 'flip'} if fixed else {}))
            )
            effect_kind = effect['kind']
            # an action that only works after certain timings ("negate the activation") keeps its real timing with it
            event_piece = (
                next((piece for piece in kept['conds'] if piece['k'] == event), None) if event and not fixed else None
            )
            glue = next((piece for piece in kept['acts'] if event_piece and timed(piece)), None)
            reader = next(
                (
                    piece
                    for piece in kept['acts']
                    if kept['costs']
                    and READS_COST.search(R.ACTS.get(piece['k'], R.AURAS.get(piece['k'], {})).get('text', ''))
                ),
                None,
            )
            for cat in ('acts', 'costs', 'limits', 'others'):
                for piece in kept[cat]:
                    if cat == 'costs' and reader is not None:
                        continue  # they travel with the action that reads them
                    bags[f'{effect_kind}|{cat}'].append(
                        {
                            **piece,
                            '_s': slot,
                            **({'_e': event} if cat == 'acts' else {}),
                            **({'_ev': event_piece} if piece is glue else {}),
                            **({'_cost': kept['costs']} if piece is reader else {}),
                        }
                    )
            for piece in kept['conds']:
                if fixed and piece['k'] == 'flip':
                    continue  # the FLIP timing stays with its shell
                if glue is not None and piece is event_piece:
                    continue  # it travels with its action
                sub = 'event' if R.CATEGORIES['conds'][piece['k']].get('kind') == 'event' else 'state'
                bags[f'{effect_kind}|conds|{sub}'].append({**piece, '_s': slot})
        if card['frame'] in ('normal', 'effect', 'fusion', 'ritual'):
            era_card = next(era for era in json_era if era['id'] == card['id'])
            # a "?" ATK or DEF (-1/-2 in the card data) only means something with its card's own effect; dealt to another
            # card it was a 0/0 Level 10 (Nov 20), so that stat line is left out
            if era_card['atk'] >= 0 and era_card['defense'] >= 0:
                shell['st'] = [era_card['level'], era_card['atk'], era_card['defense']]
            shell['ra'] = [era_card['race'], era_card['attribute']]
        shells.append(shell)
    return dict(shells=shells, bags=dict(bags), excluded=dict(excluded), lua_rules=sorted(LUA_RULES))


# The real era cards (build_deck reads their names and kinds).
json_era = json.loads((ROOT / 'data/era-cards.json').read_text(encoding='utf8'))


def main():
    """Reads the full recreations and writes data/randomizer-templates.json (see the module docstring)."""
    cards = [
        card
        for path in sorted((ROOT / 'temp/recreate/cards').glob('batch-*.json'))
        for card in json.loads(path.read_text(encoding='utf8'))
    ]
    full = [card for card in cards if card.get('coverage') == 'full' and card['slot'] != 'm_none']
    uses = collections.defaultdict(list)
    counts = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
    slot_stats = collections.defaultdict(collections.Counter)
    for card in full:
        slot = card['slot']
        effects = [
            effect
            for effect in card.get('effects', [])
            if effect.get('acts') and effect['kind'] in ('activated', 'continuous')
        ]
        slot_stats[slot]['cards'] += 1
        slot_stats[slot]['with_effect'] += bool(effects)
        for effect in effects:
            continuous = effect['kind'] == 'continuous'
            slot_stats[slot]['continuous' if continuous else 'activated'] += 1
            event = next(
                (
                    piece['k']
                    for piece in effect.get('conds', [])
                    if R.CATEGORIES['conds'].get(piece['k'], {}).get('kind') == 'event'
                ),
                None,
            )
            if not continuous:
                kinds = {R.CATEGORIES['conds'].get(piece['k'], {}).get('kind') for piece in effect.get('conds', [])}
                slot_stats[slot]['timing'] += 'event' in kinds
                slot_stats[slot]['state'] += 'state' in kinds
                slot_stats[slot]['cost'] += bool(effect.get('costs'))
            else:
                slot_stats[slot]['aura_state'] += any(
                    R.CATEGORIES['conds'].get(piece['k'], {}).get('kind') == 'state'
                    for piece in effect.get('conds', [])
                )
            for cat in CATS:
                for piece in effect.get(cat, []):
                    key = piece['k']
                    meta = R.CATEGORIES[cat].get(key)
                    if meta is None:
                        continue
                    params = {name: value for name, value in piece.items() if name != 'k'}
                    if (
                        meta.get('real_only')
                        or meta.get('templates') is not None
                        or key in R.TEMPLATE_META
                        or key in R.TEMPLATE_OFF
                    ):  # randomizer.py turned the enabled ones on at import
                        if SPECIFIC & set(params):
                            continue
                        uses[key].append([slot, params, event if cat == 'acts' else None, effect['kind']])
                    counts[slot][cat][key] += 1
    # Uses whose text names a real card ("Batteryman AA monsters", "Special Summoned by Ultimate Insect LV5") are about that
    # card, not a kind of effect: left out like uses with a card code (Nov 19).
    names = sorted(
        {
            card['name']
            for card in json.loads((ROOT / 'data/era-cards.json').read_text(encoding='utf8'))
            if len(card['name']) >= MIN_NAMED_LENGTH
        },
        key=len,
        reverse=True,
    )
    named = re.compile('|'.join(re.escape(name) for name in names))

    def generic(k, u):
        """Whether a real use's text, filled in, names no real card (only those become templates)."""
        meta = next((table[k] for table in R.CATEGORIES.values() if k in table), {})
        try:
            text = R._fmt(
                (meta.get('tclause', '') + ' ' + meta.get('gen_text', meta.get('text', ''))).replace('{what}', 'card'),
                {'k': k, **u[1]},
                {'slot': u[0], 'name': 'X'},
            )
        except Exception:
            return True
        return not named.search(text)

    uses = {key: [use for use in block_uses if generic(key, use)] for key, block_uses in uses.items()}
    templates = {key: block_uses for key, block_uses in sorted(uses.items()) if len(block_uses) >= MIN_USES}
    # Counts only for what the generator can roll: its own blocks and the templates it keeps.
    for slot in counts:
        for cat in counts[slot]:
            for key in list(counts[slot][cat]):
                block_meta = R.CATEGORIES[cat][key]
                if (
                    block_meta.get('real_only') or block_meta.get('templates') is not None or key in R.TEMPLATE_OFF
                ) and key not in templates:
                    del counts[slot][cat][key]
    # Power budget per slot: the 90th percentile of the real cards' effect strength (randomizer.power_score).
    powers = collections.defaultdict(list)
    for card in full:
        for effect in card.get('effects', []):
            if effect.get('acts') and effect['kind'] in ('activated', 'continuous'):
                try:
                    powers[card['slot']].append(
                        R.power_score(
                            {key: effect.get(key, []) for key in R.CATEGORIES},
                            card['slot'],
                            {'slot': card['slot'], 'name': card['name']},
                        )
                    )
                except Exception:
                    pass
    structure = {}
    for slot, stats in slot_stats.items():
        activated = max(stats['activated'], 1)
        effects_total = max(stats['activated'] + stats['continuous'], 1)
        structure[slot] = dict(
            effect=round(stats['with_effect'] / max(stats['cards'], 1), 3),
            always_on=round(stats['continuous'] / effects_total, 3),
            timing=round(stats['timing'] / activated, 3),
            state=round(stats['state'] / activated, 3),
            cost=round(stats['cost'] / activated, 3),
            aura_state=round(stats['aura_state'] / max(stats['continuous'], 1), 3),
            effects=stats['activated'] + stats['continuous'],
            budget=sorted(powers[slot])[int(BUDGET_PERCENTILE * (len(powers[slot]) - 1))] if powers[slot] else None,
        )
    split_cards, split_report = apply_splits(cards)
    deck = build_deck(split_cards, named)
    deck['splits'] = split_report
    print('splits:', split_report)
    # the piece sets of every real effect ("conds|costs|acts" keys): a dealt effect that comes out as an exact copy of a
    # real one is varied more often (user, Nov 24: "a lot of the effects are just fully copied blocks from other cards")
    deck['real_sigs'] = sorted(
        {R.effect_sig(effect) for card in split_cards for effect in card.get('effects', []) if effect.get('acts')}
    )
    data = dict(
        _note='Generated by tools/build_randomizer_templates.py from the real-card recreation. Do not edit by hand.',
        cards=len(full),
        templates=templates,
        lua=lua_facts(templates),
        deck=deck,
        wording=json.loads((ROOT / 'data/randomizer-wording.json').read_text(encoding='utf8'))
        if (ROOT / 'data/randomizer-wording.json').exists()
        else {},
        counts={
            stats: {card: dict(block_uses.most_common()) for card, block_uses in slot_counts.items()}
            for stats, slot_counts in sorted(counts.items())
        },
        structure=dict(sorted(structure.items())),
    )
    path = ROOT / 'data/randomizer-templates.json'
    write_bytes(path, (json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf8'))
    print(
        f"{len(full)} real effect cards; {len(templates)} template blocks ({sum(len(block_uses) for block_uses in templates.values())} uses); {path.stat().st_size // 1024} KB"
    )
    for slot, stats in sorted(structure.items()):
        print(' ', slot, stats)


if __name__ == '__main__':
    main()
