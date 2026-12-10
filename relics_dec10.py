"""The user's fused relic picks of 2026-12-10, from the fused relic idea sheet (exports/fused-relic-ideas-dec10, local only).
Recipes are secret: never in patch notes or in-game.

Doomsday Clock (#1, option B): Ominous Clock + Fire Extinguisher. The clock starts at 300 and grows by 100 each time it
deals damage; the first effect damage you would take each turn is stopped and added to the clock's next strike.
Art: Barrel Behind the Door, a card no other relic uses (tools/test_relics_dec10.py checks it).
"""
# key, name, rules text, illustration (card name), pieces (relic_fusions.FUSED rows; the price is the sum of the pieces)
FUSED=[
 ('doomsday_clock','Doomsday Clock',"At the start of your opponent's Standby Phase, inflict 300 damage to them. Each time this effect inflicts damage, the damage it inflicts during this Duel increases by 100. Once per turn, the first time you would take effect damage, you take no damage instead, and the next damage this effect inflicts is increased by that amount.",'Barrel Behind the Door',('cursed_ominous_clock','fire_extinguisher')),
]
FUSED_KEYS=frozenset(k for k,*_ in FUSED)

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

def fused(key):
 if key=='doomsday_clock':return doomsday_clock()
 return None
