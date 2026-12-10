"""Writes the description text of each relic (an "artifact" in the code) from its effect kind and numbers.

content.py and mod_hooks.py call description() when they build the relic list; tools/export_mod_maker_data.py uses it
too. Duel rules use Yu-Gi-Oh! card-text wording (PSCT); campaign-only rewards use plain rules text.
Artifact phase effects are continuous rules and do not start a Chain: no colon.
"""


def description(key, info, previous):
    """The text for relic `key`; `info` holds its effect, filter, amount and parameters. `previous` (the text it had) is kept when no pattern applies."""
    a = info['amount']
    f = info['filter']
    p = info.get('parameters', {})
    kind = info['effect']
    n = lambda x: f'{x:,}'
    # `filter` is a '/'-separated list of monster Types, e.g. 'Warrior/Spellcaster'.
    types = f.split('/') if f else []
    if f in ('Warrior', 'Beast'):
        types.append('Beast-Warrior')
    label = ', '.join(types[:-1]) + ', and ' + types[-1] if len(types) > 2 else ' and '.join(types)
    subject = (label + ' monsters' if label else 'Monsters') + ' you control'
    # Glass Shard's coin multiplier (tripled since 2026-11-16).
    coins = {2: 'Double', 3: 'Triple'}.get(int(p.get('coins', 3)), f"Multiply by {p.get('coins')}")
    # effect kind (info['effect']) -> text. Kinds missing here keep `previous`.
    patterns = {
        'atk': f'{subject} gain {n(a)} ATK.',
        'def': f'Monsters you control gain {n(a)} DEF.',
        'both': f'{subject} gain {n(a)} ATK/DEF.',
        'normal': f'Normal Monsters you control gain {n(a)} ATK.',
        'tribute': f'Level 5 or higher monsters you control gain {n(a)} ATK.',
        'small': f'Level 3 or lower monsters you control gain {n(a)} ATK.',
        'opening': f'Your opening hand contains {a} additional card' + ('s.' if a != 1 else '.'),
        'gold': f'Earn {a} additional coins after each victory.',
        'victory_heal': f'After each victory, gain {n(a)} LP, up to your current healing limit.',
        'shop_heal': f'After each victory, gain {n(a)} LP before entering the shop, up to your current healing limit.',
        'coin_heal': f'After each victory, gain {n(a)} LP for every 10 coins you held before the victory payout, up to your current healing limit.',
        'enemy_lp': f'Your opponent starts each Duel with {n(a)} fewer LP. Apply this reduction after challenge-level starting LP rules (minimum 1 LP).',
        'archfiend_cost': 'Recover half the LP cost whenever you pay it for an Archfiend card. If Pandemonium prevents an Archfiend monster’s Standby Phase cost, recover half of the prevented amount.',
        'standby': f'Once per turn, at the start of your Standby Phase, gain {n(a)} LP.',
        'burn': f'Once per turn, at the start of your End Phase, inflict {n(a)} damage to your opponent.',
        'reduce': f'Each time you would take effect damage, reduce that damage by {n(a)} (min. 0).',
        'pierce': 'If a monster you control attacks a Defense Position monster, inflict piercing battle damage.',
        'reward_card': "After each victory, add 1 additional random card from your opponent's duel decklist to your card pool. Dueling Engine gains 1 additional deck choice instead. Does not apply to Copycat.",
        'discount': f'Shop prices are reduced by {a}%.',
        'interest': f'After each victory, earn additional coins equal to {a}% of your held coins, rounded down.',
        'extra_artifact': f'Shops offer {a} additional relic' + ('s.' if a != 1 else '.'),
        'empty_hand': f'While you have no cards in your hand, monsters you control gain {n(a)} ATK.',
        'solo': f'While you control exactly 1 monster, it gains {n(a)} ATK.',
        'diversity': f'Monsters you control gain {n(a)} ATK for each different Type among face-up monsters you control (max. {n(p.get("cap", 500))}).',
        'normal_grave': f'Monsters you control gain {n(a)} ATK for each Normal Monster in your GY (max. {n(p.get("cap", 600))}).',
        'eclipse': f'While you have both a LIGHT and a DARK monster in your GY, monsters you control gain {n(a)} ATK/DEF.',
        'dial': f'During your turn, monsters you control gain {n(a)} ATK. During your opponent\'s turn, monsters you control gain {n(p.get("defense", 600))} DEF.',
        'underdog': f'While your LP are lower than your opponent\'s and you control fewer monsters than they do, monsters you control gain {n(a)} ATK.',
        'empty_draw': f'Once per turn, at the start of your End Phase, if you have no cards in your hand, draw {a} card'
        + ('s.' if a != 1 else '.'),
        'pack_refund': f'After buying a booster pack, receive a refund of {a} coins (up to the price paid minus 1).',
        'lean_bonus': f'If you win a Duel while your Main Deck has exactly this run’s current minimum number of cards, earn {a} additional coins.',
        'clutch_bonus': f'If you win a Duel with less than 2000 LP, earn {a} additional coins. Check your LP before post-duel healing.',
        'single_stamp': ('Each single-card purchase' if a == 1 else f'Every {a} single-card purchases')
        + ' includes 1 additional random unlocked card at no cost.',
        'echo': 'Once per Duel, the first time your opponent Normal, Flip, or Special Summons a face-up Level 4 or lower monster, add a copy of 1 such monster to your hand.',
        'faulty': f'Each monster purchased as a single or pulled from a purchased booster has a {a}% chance to become a misprint. A misprint changes that copy\'s original ATK and DEF independently by a random amount from -1000 to +1000 (min. 0) and gives it a random Type and Attribute. Free Random Packs count too.',
        'golden': f'Designate 1 card in the deck editor. If you win a Duel, earn {a} additional coins for each time you Summoned, Set, or activated a card with that name during that Duel.',
        'mirror': 'At the start of each Duel, copy the effects of 1 random other relic you own, except "Blank Relic". Keep those effects until the next Duel starts.',
        'underdog_gold': f'After each victory, earn {a} additional coins for each Level 3 or lower monster in your Main Deck.',
        'trap_negate': 'Negate all Trap effects on the field and all activated Trap effects.',
        'spell_negate': 'Negate all Spell effects on the field and all activated Spell effects.',
        'like_exodia': 'Adds one extra random Exodia piece you do not own yet to every shop and reroll. Once you own all five, it adds a random Exodia support card instead.',
        'like_archfiend': 'Adds one extra random Archfiend card to every shop and reroll.',
        'like_toon': 'Adds one extra random card with "Toon" in its name to every shop and reroll.',
        'like_ritual': 'Ritual Monsters and Ritual Spells appear more often in shops.',
        'like_fusion': 'Fusion Monsters, "Polymerization", and "Fusion Sage" appear more often in shops.',
        'phoenix': f'Once per Duel, if your LP become 0, your LP become {n(a)} instead and you do not lose the Duel for having 0 LP. After this effect is applied, this relic is consumed.',
        'cursed_pick': 'You can select a second shadow relic after each boss fight.',
        'bounty_list': 'Each Duel, receive a random bounty objective in the deck editor. Complete it to earn a random 50–120 coins.',
        'glass': f'Your starting LP become {n(a)} in each Duel, before boss LP penalties. {coins} your victory coin rewards.',
        'spyglass': "Reveals opponent portraits and lets you view their decks on the opponent-selection screen.",
        'rulebook': 'Both players start each Duel with 1 card in their hand, regardless of other opening-hand bonuses.',
    }
    if key == 'chalice':
        return f'After each victory, gain {n(a)} LP. After-duel healing past your current healing limit, from any source, is not lost: every 100 LP over becomes 3 coins.'
    if key == 'ankh':
        return 'When acquired, gain 2000 LP. Increase your between-duel healing limit by 2000 LP, including challenge-level and boss-victory healing limits.'
    if key == 'blank_relic':
        return 'After your next Duel, this relic becomes an Attribute Orb matching the most common Attribute among monsters in your Main and Extra Decks. If there are no monsters, or the most common Attribute has no matching Orb, it becomes Earth Orb.'
    # Fused relics share some base effects but keep their own wording.
    from relic_fusions import KEYS

    if key in KEYS:
        return previous
    text = patterns.get(kind, previous)
    # Magician Staff (2026-11-16 balance picks): "Dark Magician" monsters get a second bonus on top.
    # Discord Dec 9 (TimeLord): "Dark Magician" monsters of every Type get the first bonus too, so the text names them there.
    if kind == 'atk' and p.get('dark_magician'):
        text = f'{label} and "Dark Magician" monsters you control gain {n(a)} ATK. "Dark Magician" monsters you control gain {n(p["dark_magician"])} more ATK.'
    return text
