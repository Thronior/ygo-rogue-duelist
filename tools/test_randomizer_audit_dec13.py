"""Randomized-card text audit of Dec 13 (user: "test every one ... does the written effect text match what the card
actually does"; "make effects and cards that target specific monsters a lot rarer"). The engine side is
tools/test_randomizer_audit.mjs (it plays a fixed-seed batch); this checks the generator side in seconds:

  - named cards are rare: a fixed-seed 500-card batch, made the way a run makes it, has under 6% of its cards with
    effects or materials naming a specific card (12.4% before Dec 13; NAMED_KEEP)
  - a lasting card's activation cost is in its text ("Activate this card by paying 800 LP, then target ...")
  - "Cannot be Normal Summoned/Set." stays beside a hand Summon with a condition
  - riders that refer to a step the effect does not have are refused (ORPHANS)
  - an always-on rule is never left on a Normal Spell/Trap that does not stay on the field
  - an action with its own timing gets no second timing
  - no effect pays LP twice, no cost sends this card away from its own action ("discard this card; Special Summon this
    card"), no card that cannot be Special Summoned keeps an "If this card is Special Summoned" timing
  - every Lua action that reads its target as it resolves also chooses one as it is activated (6 never did)

  python/python.exe -B tools/test_randomizer_audit_dec13.py"""
import re
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'tools'))
import randomizer as R
import randomizer_audit_cards as A

fails = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what)
    if not ok:
        fails.append(what)

eff = lambda kind, **o: {'kind': kind, 'conds': [], 'costs': [], 'acts': [], 'limits': [], 'others': [], **o}
card = lambda slot, *effects: {'slot': slot, 'name': 'Audit Test', 'effects': list(effects)}

# 1. the batch: named cards are rare
cards = [A.entry(c) for c in A.batch(500, 20261213)]
hit, with_effects, total, hits = A.named_share(cards)
check(hit / with_effects < .06, f'{hit} of {with_effects} cards with effects or materials name a specific card ({hit / with_effects:.1%}, under 6%)')

# 2. the activation cost of a lasting card is written ("Dragged Down into the Grave": 800 LP taken, not in its text)
premature = card('s_equip', eff('activated', whole=True, costs=[{'k': 'equip_lp', 'n': 800}],
                               acts=[{'k': 'ss_target', 'kind': 'monster', 'zone': 'gy', 'side': 'you', 'n': 1, 'filter': '1 Ritual Monster in your GY'},
                                     {'k': 'equip_self_to_target'}, {'k': 'banish_target_if_this_destroyed'}]))
text = R._deal_text(premature)
check(text.startswith('Activate this card by paying 800 LP, then target 1 Ritual Monster in your GY;'), f'Equip Spell cost in its text: {text}')

# 3. "Cannot be Normal Summoned/Set." beside "If ..., you can Special Summon this card from your hand by Tributing ..."
eldeen = card('m_main', eff('rule', conds=[{'k': 'field_named', 'name': 'Talisman of Trap Sealing', 'code': 1}],
                            acts=[{'k': 'ss_tribute_named_hand_if', 'names': ["Gravekeeper's Curse"], 'codes': [2]}], limits=[{'k': 'cannot_normal'}]))
text = R._deal_text(eldeen)
check(text.startswith('Cannot be Normal Summoned/Set. If a face-up "Talisman of Trap Sealing" is on the field'), f'summoning limit kept: {text}')

# 4. riders with nothing to refer to
for t in ['If this card is destroyed by battle and sent to the GY, during your next Standby Phase: You can discard cards from your hand at random equal to the number of cards you drew by this effect.',
          'Once per turn: You can destroy it during the End Phase of this turn.',
          'Once per turn: You can inflict 1000 damage to the controller of the monster that attacked this card.',
          'During your End Phase: You can discard 1 card of the same type (Monster, Spell, or Trap) as that card; this card permanently gains 200 ATK.',
          'If this card is destroyed and sent to the GY, return the monsters banished by its effect to the field in the same battle positions.']:
    check(bool(R._orphan(t)), f'refused: {t[:70]}...')
check(not R._orphan('Halve the Battle Damage this card inflicts to your opponent.'), 'kept: "Halve the Battle Damage this card inflicts"')

# 5. an always-on rule on a card used once
log = []
lambs = [eff('continuous', acts=[{'k': 'opp_monsters_cannot_attack'}]), eff('activated', acts=[{'k': 'draw', 'n': 1}])]
check(len(R._one_shot_rules(lambs, 's_normal', log)) == 1, 'a Normal Spell loses "Monsters your opponent controls cannot declare an attack."')
check(len(R._one_shot_rules(lambs + [eff('activated', acts=[{'k': 'stay_until_opp_nth_end_phase', 'n': 3}])], 's_normal', log)) == 3, '... unless it stays on the field')
check(len(R._one_shot_rules(lambs, 's_cont', log)) == 2, 'a Continuous Spell keeps it')

# 6. two timings
shape = {'conds': [{'k': 'battled'}], 'costs': [], 'acts': [{'k': 'delayed_battle_destroy', 'n': 5}], 'limits': [], 'others': []}
check(bool(R._text_problem(shape, 'm_main')), f'two timings refused: {R.effect_text({"slot": "m_main", "name": "X", "parts": shape})}')

# 7. none of the batch's dealt effects has a problem the deal refuses
bad = []
for c in cards:
    for e in c['effects']:
        parts = {k: e.get(k, []) for k in R.CATEGORIES}
        if parts['acts'] and not e.get('whole') and (p := R._text_problem(parts, c['slot'])) and p.startswith(('refers to', 'two timings')):
            bad.append(f"{c['card']['name']}: {p}")
check(not bad, f'no dealt effect of the batch refers to nothing or has two timings {bad[:3]}')

# 8. an always-on effect is built with no cost and no count limit (R.Build's aura), so none is dealt to it
# ("Once per turn: You can pay 300 LP; target 1 face-up Spell Card" on Dragonic Attack applied without either)
bad = [c['card']['name'] for c in cards for e in c['effects'] if e.get('kind') == 'continuous'
       and (e.get('costs') or any(R.LIMITS.get(p['k'], {}).get('once') for p in e.get('limits', [])))]
check(not bad, f'no always-on effect has a cost or "Once per turn" {bad[:3]}')

# 9. deal refusals of the second audit round (Dec 13)
two_lp = {'conds': [], 'costs': [{'k': 'lp', 'n': 800}, {'k': 'lp_half'}], 'acts': [{'k': 'skip_phase', 'side': 'opp', 'phase': 'battle'}], 'limits': [], 'others': []}
check(not R._deal_ok(two_lp, 'm_main', 'activated'), 'refused: "pay 800 LP and pay half your LP"')
check(R._deal_ok({**two_lp, 'costs': two_lp['costs'][:1]}, 'm_main', 'activated'), '... one LP cost is fine')
gone = {'conds': [], 'costs': [{'k': 'discard_self_hand'}], 'acts': [{'k': 'ss_self_hand'}], 'limits': [], 'others': []}
check(not R._deal_ok(gone, 'm_main', 'activated'), 'refused: "discard this card from your hand; Special Summon this card from your hand"')
check(R._deal_ok({**gone, 'acts': [{'k': 'draw', 'n': 1}]}, 'm_main', 'activated'), '... a discard cost with another action is fine')
text = R.effect_text({'slot': 'm_main', 'name': 'X', 'parts': {'conds': [{'k': 'standby_mandatory'}], 'costs': [], 'acts': [
    {'k': 'destroy_sel_end_phase', 'filter': 'face-up Level 1 Normal Monsters you control'}], 'limits': [{'k': 'opt'}], 'others': []}})
check(text.count('During') + text.count('during') == 2 and text.endswith('during the End Phase of this turn.'), f'the End Phase delay comes after the action: {text}')
bad = [c['card']['name'] for c in cards if any(p['k'] == 'cannot_ss' for e in c['effects'] for p in e.get('limits', []))
       and any(re.search(r'(?i)this card is (?:[\w-]+ )?Special Summoned', R.CONDS.get(R._event(e), {}).get('text', '')) for e in c['effects'] if R._event(e))]
check(not bad, f'no card that cannot be Special Summoned has a Special Summoned timing {bad[:3]}')

# 10. a Lua action marked target=true that reads its target in op must choose it (SelectTarget, targeted(), SetTargetCard):
# Dust Tornado's, Acid Trap Hole's and 4 others chose none and did nothing (audit of 500 cards, Dec 13)
lua = (ROOT / 'data/randomizer/randomizer.lua').read_text(encoding='utf-8')
starts = list(re.finditer(r'(?m)^R\.Act\.(\w+)\s*=', lua))
bad = []
for i, m in enumerate(starts):
    body = lua[m.start():starts[i + 1].start() if i + 1 < len(starts) else len(lua)]
    if 'target=true' in body[:400] and re.search(r'GetFirstTarget|GetTargetCards|CHAININFO_TARGET_CARDS', body) \
       and not re.search(r'SelectTarget|targeted\(|SetTargetCard', body):
        bad.append(m.group(1))
check(not bad, f'every targeting Lua action chooses its target {bad[:6]}')

print(f'{len(fails)} FAILED' if fails else 'all passed')
sys.exit(1 if fails else 0)
