"""Duel scripts of three Dec 11 fused relic picks (rows in relics_dec10.FUSED, dispatched by relics_dec10.PARTS).
Recipes are secret: never in patch notes or in-game.

Retribution Ward (#30B): Life Shield's 400 cut on effect damage, sent back to the opponent; the battle half is in
 approved_relic_effects.battle_rules/battle_damage_scale (so Nutrient Z sees it), the 7 coins per LP loss in
 campaign_expansion.rewards.
Royal Guard (#35B): Loyalty + Solemn Relic, which also locks the negated card's name; its 2 curses are lifted in
 campaign_expansion.prepare_duel, next to Protection Charm's.
Spell Ambush (#37A): Spell Sanctuary's upside without its drawback, the Set turn included, a once-per-turn return to the
 hand, and Returning Tide limited to your opponent's Spell/Trap Cards (optional, as the text says "You can").
passives.py puts the relic hint before Duel.Damage and Duel.SendtoHand itself, so those calls are statements here.
"""


def retribution_ward():
    # The cut is stored by EFFECT_CHANGE_DAMAGE (a value function cannot inflict damage) and dealt on the next EVENT_ADJUST,
    # which also runs when the cut left 0 damage (no EVENT_DAMAGE then). Damage a ward deals is never cut again by any ward:
    # if the opponent reflects it back, the two would bounce forever. Behaviour flag ddb6ff67e70e (2026-12-13): with a ward
    # on each side (Relic Mirror, the CPU's own copy) only a ward's own damage was skipped, so 400 bounced between the two
    # every time the game checked, the picture popping up endlessly. Every ward's damage effect carries the same label.
    return """do local pending,a=0,nil
local b=Effect.GlobalEffect() b:SetType(EFFECT_TYPE_FIELD) b:SetCode(EFFECT_CHANGE_DAMAGE) b:SetProperty(EFFECT_FLAG_PLAYER_TARGET) b:SetTargetRange(1,0)
b:SetValue(function(e,re,val,r) if val<=0 or (r&REASON_EFFECT)==0 or (re~=nil and (re==a or re:GetLabel()==0x52574152)) then return val end local cut=math.min(400,val) pending=pending+cut return val-cut end)
Duel.RegisterEffect(b,0)
a=Effect.GlobalEffect() a:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) a:SetCode(EVENT_ADJUST) a:SetLabel(0x52574152)
a:SetCondition(function() return pending>0 end)
a:SetOperation(function() local d=pending pending=0 Duel.Damage(1,d,REASON_EFFECT) end) Duel.RegisterEffect(a,0) end"""


def royal_guard():
    # Loyalty's rule as it is (monsters you own and control: a monster you borrowed still goes back), then Solemn Relic's
    # once-per-Duel negation. The lock covers every name the card had when it was activated (Card.GetCode), from the
    # opponent's hand, field, GY and Deck alike, for the rest of the Duel.
    return """do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CANNOT_CHANGE_CONTROL) e:SetProperty(EFFECT_FLAG_SET_AVAILABLE) e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:GetOwner()==e:GetHandlerPlayer() end) Duel.RegisterEffect(e,0) end
do local used=false
local n=Effect.GlobalEffect() n:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) n:SetCode(EVENT_CHAINING)
n:SetCondition(function(e,tp,eg,ep,ev,re,r,rp) return not used and rp==1 and re~=nil and Duel.IsChainNegatable(ev) and re:IsActiveType(TYPE_MONSTER|TYPE_SPELL|TYPE_TRAP) end)
n:SetOperation(function(e,tp,eg,ep,ev,re,r,rp) used=true local codes={re:GetHandler():GetCode()}
 if Duel.NegateActivation(ev) then --[[relic-hint]] end
 local l=Effect.GlobalEffect() l:SetType(EFFECT_TYPE_FIELD) l:SetCode(EFFECT_CANNOT_ACTIVATE) l:SetProperty(EFFECT_FLAG_PLAYER_TARGET) l:SetTargetRange(0,1)
 l:SetValue(function(e,te,p) return te:GetHandler():IsCode(table.unpack(codes)) end) Duel.RegisterEffect(l,0) end)
Duel.RegisterEffect(n,0) end"""


def spell_ambush():
    # EFFECT_BECOME_QUICK in your opponent's turn only (effect.cpp get_speed/is_activateable): Set Spells can be activated
    # then and chained, while your own turn plays as usual (no Normal Spell chained to your own cards). The core refuses a
    # quick Spell the turn it was Set unless EFFECT_QP_ACT_IN_SET_TURN applies, so that is granted too. Hand Spells still
    # cannot be activated in your opponent's turn (EFFECT_QP_ACT_IN_NTPHAND is not given).
    # Return: at EVENT_CHAIN_SOLVED the resolved card still waits for the GY (STATUS_LEAVE_CONFIRMED, processor.cpp chain
    # step 11); CancelToGrave keeps it on the field (a card about to leave is never "able to go to the hand", card.cpp) and it
    # goes to the hand instead. One that cannot go there (EFFECT_CANNOT_TO_HAND) still goes to the GY without using the turn's
    # return. Continuous/Field/Equip Spells that stay are not "sent to the GY"; negated activations do not resolve.
    return """do local back=-1
local q=Effect.GlobalEffect() q:SetType(EFFECT_TYPE_FIELD) q:SetCode(EFFECT_BECOME_QUICK) q:SetProperty(EFFECT_FLAG_SET_AVAILABLE) q:SetTargetRange(LOCATION_SZONE,0)
q:SetCondition(function() return Duel.GetTurnPlayer()==1 end) q:SetTarget(function(e,c) return c:IsSpell() end) Duel.RegisterEffect(q,0)
local s=q:Clone() s:SetCode(EFFECT_QP_ACT_IN_SET_TURN) Duel.RegisterEffect(s,0)
local r=Effect.GlobalEffect() r:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) r:SetCode(EVENT_CHAIN_SOLVED)
r:SetCondition(function(e,tp,eg,ep,ev,re,rr,rp) if back==Duel.GetTurnCount() or rp~=0 or Duel.GetTurnPlayer()~=1 or re==nil or not re:IsHasType(EFFECT_TYPE_ACTIVATE) or not re:IsActiveType(TYPE_SPELL) then return false end
 local c=re:GetHandler() return c:IsLocation(LOCATION_SZONE) and c:IsStatus(STATUS_LEAVE_CONFIRMED) end)
r:SetOperation(function(e,tp,eg,ep,ev,re) local c=re:GetHandler() c:CancelToGrave()
 if not c:IsAbleToHand() then c:CancelToGrave(false) return end
 back=Duel.GetTurnCount() Duel.SendtoHand(c,nil,REASON_EFFECT) end)
Duel.RegisterEffect(r,0)
local t=Effect.GlobalEffect() t:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) t:SetCode(EVENT_PHASE_START|PHASE_STANDBY) t:SetCountLimit(1)
t:SetCondition(function() return Duel.GetTurnPlayer()==0 and Duel.IsExistingMatchingCard(function(c) return c:IsSpellTrap() and c:IsAbleToHand() end,0,0,LOCATION_ONFIELD,1,nil) end)
t:SetOperation(function()
 --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end
 Duel.Hint(HINT_SELECTMSG,0,HINTMSG_RTOHAND) local g=Duel.SelectMatchingCard(0,function(c) return c:IsSpellTrap() and c:IsAbleToHand() end,0,0,LOCATION_ONFIELD,1,1,nil)
 if #g>0 then Duel.SendtoHand(g,nil,REASON_EFFECT) end end)
Duel.RegisterEffect(t,0) end"""


SCRIPTS = {
    "retribution_ward": retribution_ward,
    "royal_guard": royal_guard,
    "spell_ambush": spell_ambush,
}


def fused(key):
    make = SCRIPTS.get(key)
    return make() if make else None
