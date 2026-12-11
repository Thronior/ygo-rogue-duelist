"""The user's fused relic picks of 2026-12-10, from the fused relic idea sheet (exports/fused-relic-ideas-dec10, local only).
Recipes are secret: never in patch notes or in-game.

Doomsday Clock (#1, option B): Ominous Clock + Fire Extinguisher. The clock starts at 300 and grows by 100 each time it
deals damage; the first effect damage you would take each turn is stopped and added to the clock's next strike.
Art: Barrel Behind the Door, a card no other relic uses (tools/test_relics_dec10.py checks it).

Dec 11 picks from the 3-4 piece sheet (#30B Retribution Ward, #35B Royal Guard, #36B Copycat Mirror, #37A Spell Ambush,
#38 Thousand-Hand Rite, #45A Sudden Death, #47B Destiny Draw), with the user's changes: rows below, scripts in PARTS.
"""

# key, name, rules text, illustration (card name), pieces (relic_fusions.FUSED rows; the price is the sum of the pieces)
FUSED = [
    (
        'doomsday_clock',
        'Doomsday Clock',
        "At the start of your opponent's Standby Phase, inflict 300 damage to them. Each time this effect inflicts damage, the damage it inflicts during this Duel increases by 100. Once per turn, the first time you would take effect damage, you take no damage instead, and the next damage this effect inflicts is increased by that amount.",
        'Barrel Behind the Door',
        ('cursed_ominous_clock', 'fire_extinguisher'),
    ),
    # The user's second set of picks (Dec 11, from the 3-4 piece sheet #29-#47), with their changes.
    (
        'retribution_ward',
        'Retribution Ward',
        "Each time you would take effect damage, reduce that damage by 400 (min. 0), and inflict damage to your opponent equal to the amount reduced. Halve battle damage you take (rounded down). Earn 7 coins every time you lose LP, paid after each victory.",
        'Magic Cylinder',
        ('prism', 'no_pain_no_gain', 'cursed_defense_proficiency'),
    ),
    (
        'royal_guard',
        'Royal Guard',
        "Your opponent cannot take control of monsters you control. Once per Duel, negate your opponent's first Spell, Trap or monster effect activation that can be negated; for the rest of the Duel, your opponent cannot activate cards or effects with that card's name. If curses are active, 2 random curses are disabled until the end of the Duel.",
        'Royal Command',
        ('solemn_relic', 'loyalty', 'protection_charm'),
    ),
    (
        'copycat_mirror',
        'Copycat Mirror',
        'Before each Duel, choose 1 other relic you own, except "Blank Relic"; copy its effects during that Duel. Once per turn, when your opponent Normal or Special Summons a face-up monster: You can Special Summon 1 copy of that monster from outside the Duel to your field, ignoring its Summoning conditions.',
        'Mystical Refpanel',
        ('echo_glass', 'magic_mirror'),
    ),
    (
        'spell_ambush',
        'Spell Ambush',
        "You can activate Set Spell Cards during your opponent's turn, including the turn they were Set. Once per turn, when a Set Spell Card you activated during your opponent's turn resolves and would be sent to the GY: Return it to your hand instead. Once per turn, at the start of your Standby Phase: You can return 1 Spell/Trap Card your opponent controls to the hand.",
        'Emergency Provisions',
        ('cursed_spell_sanctuary', 'returning_tide'),
    ),
    (
        'thousand_hand_rite',
        'Thousand-Hand Rite',
        "Ritual Monsters in your Main Deck are placed in your Extra Deck instead. At the start of the Duel, Special Summon 1 random Ritual Monster from your Extra Deck, ignoring its Summoning conditions. You can Ritual Summon Ritual Monsters from your Extra Deck with Ritual Spell Cards in your hand, by banishing monsters from your hand or GY whose total Levels equal or exceed its Level instead of Tributing. Each time a Ritual Monster is Special Summoned to your field: Draw 2 cards.",
        'Senju of the Thousand Hands',
        ('ritual_dagger', 'ten_thousand_hands', 'corpse_ritual', 'ritual_incense'),
    ),
    (
        'sudden_death',
        'Sudden Death',
        "Both players start each Duel with exactly 2,000 LP; boss and challenge level LP changes do not apply. If you win a Duel, triple its victory coins (x6 if you win by turn 6).",
        'Ring of Destruction',
        ('glass_shard', 'seal', 'cursed_speed_duelist'),
    ),
    (
        'destiny_draw',
        'Destiny Draw',
        "Your opening hand contains 2 additional cards. Once per Duel, during your Draw Phase, instead of conducting your normal draw: You can add 1 card of your choice from your Deck to your hand.",
        'Card of Demise',
        ('cursed_set_it_up', 'eye'),
    ),
]
FUSED_KEYS = frozenset(k for k, *_ in FUSED)


def doomsday_clock():
    """The strike is Ominous Clock's (start of the opponent's Standby Phase, once per turn). The block is Fire Extinguisher's
    EFFECT_CHANGE_DAMAGE, for any effect damage as the text says (not only activated effects): the blocked amount is
    stored and added to the next strike. A strike that deals no damage (the opponent stops it) does not raise the clock. passives.py
    adds the relic hint before Duel.Damage itself, so the strike is its own statement."""
    return '''do local strikes,stored,blocked=0,0,-1
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCountLimit(1)
e:SetCondition(function() return Duel.GetTurnPlayer()==1 end)
e:SetOperation(function() local amount=300+100*strikes+stored local before=Duel.GetLP(1) stored=0
 Duel.Damage(1,amount,REASON_EFFECT) if Duel.GetLP(1)<before then strikes=strikes+1 end end) Duel.RegisterEffect(e,0)
local b=Effect.GlobalEffect() b:SetType(EFFECT_TYPE_FIELD) b:SetCode(EFFECT_CHANGE_DAMAGE) b:SetProperty(EFFECT_FLAG_PLAYER_TARGET) b:SetTargetRange(1,0)
b:SetValue(function(e,re,val,r) if val>0 and (r&REASON_EFFECT)~=0 and blocked~=Duel.GetTurnCount() then blocked=Duel.GetTurnCount() stored=stored+val return 0 end return val end)
Duel.RegisterEffect(b,0) end'''


# Duel scripts of the Dec 11 picks live in one module per group (relics_dec10_a/b/c.py), each with fused(key).
PARTS = {
    'retribution_ward': 'relics_dec10_a',
    'royal_guard': 'relics_dec10_a',
    'spell_ambush': 'relics_dec10_a',
    'copycat_mirror': 'relics_dec10_b',
    'destiny_draw': 'relics_dec10_b',
    'thousand_hand_rite': 'relics_dec10_c',
    'sudden_death': 'relics_dec10_c',
}


def fused(key):
    """Lua for one of this file's fused relics (relic_fusions.effect passes the key without 'fused_'), or None."""
    if key == 'doomsday_clock':
        return doomsday_clock()
    if key in PARTS:
        import importlib

        try:
            module = importlib.import_module(PARTS[key])
        except ImportError:
            return None
        return module.fused(key)
    return None
