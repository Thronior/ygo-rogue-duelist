"""Core-backed rules for the expanded regular artifact pool.

effect(kind, amount, attribute) returns the Lua text that makes one relic's rule real inside the EDOPro core. passives.py
adds it to the duel's start script (as expanded_effect); approved_relic_effects.py and relic_fusions.py reuse
effect() and each_team_member(). Every snippet registers global effects for player 0, the player who owns the relics
(player 1 is the opponent, in Tag too: player 0 is then the whole team). `kind` is the effect name stored with each relic
(artifact_expansion.py), `amount` its number and `attribute` an extra argument (a set code, a card id or an attribute list).

Lua conventions in the snippets: EVENT_STARTUP runs once when the duel starts; Duel.RegisterEffect(e,0) with a
GlobalEffect is a rule that belongs to no card; passives.py replaces the --[[relic-hint]] and --[[relic-ask]] markers
with Duel.Hint calls that tell the client which relic just acted (or is asking the player a question)."""

# Sphinx relics (2026-11-23): the "Sphinx" set code, and the cards outside it whose text mentions a Sphinx: "Pyramid of Light"
# and "Exxod, Master of The Guard" (every card in the game with "sphinx" in its name or text is one of these).
SET_SPHINX = '0x5c'
PYRAMID_OF_LIGHT = 53569894  # card id of "Pyramid of Light"
SPHINX_MENTIONS = '53569894,55737443'  # Pyramid of Light, Exxod, Master of The Guard
SPHINX_MONSTER_MENTIONS = '55737443'  # Exxod, Master of The Guard (the only monster of the two)


def effect(kind, amount, attribute=''):
    """Lua for one relic effect, or None when `kind` is not an expanded-pool kind. Other relic modules answer first."""
    from variant_relics import effect as variant_effect

    result = variant_effect(kind)
    if result is not None:
        return result
    # Before the approved relics: the second Dec 9 batch's shadow relics are approved_* kinds too (relics_dec9b.CURSED).
    from relics_dec9b import effect as dec9b_effect

    result = dec9b_effect(kind)
    if result is not None:
        return result
    from approved_relic_effects import effect as approved_effect

    result = approved_effect(kind)
    if result is not None:
        return result
    from relics_dec9 import effect as dec9_effect

    result = dec9_effect(kind)
    if result is not None:
        return result
    from relic_fusions import effect as fused_effect

    result = fused_effect(kind)
    if result is not None:
        return result
    # Face-down monsters too (Discord 2026-11-24: a Tag opponent's Change of Heart took a face-down monster; field effects skip
    # Set cards without EFFECT_FLAG_SET_AVAILABLE). Player 0 is the whole team in Tag, so both partners' monsters are covered.
    # Only monsters you own: a monster you took (Enemy Controller, Change of Heart) still goes back (flag 3080f92a, 2026-11-26).
    if kind == 'loyalty':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CANNOT_CHANGE_CONTROL) e:SetProperty(EFFECT_FLAG_SET_AVAILABLE) e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:GetOwner()==e:GetHandlerPlayer() end) Duel.RegisterEffect(e,0) end'''
    # Once per duel: the first LP you pay (by any cost) is paid back in full.
    if kind == 'this_life_mine':
        return '''do local used=false local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PAY_LPCOST)
e:SetCondition(function(e,tp,eg,ep,ev) return not used and ep==0 and ev>0 end)
e:SetOperation(function(e,tp,eg,ep,ev) if used then return end used=true Duel.Recover(0,ev,REASON_EFFECT) end)
Duel.RegisterEffect(e,0) end'''
    # Ra support (user, 2026-11-25). Sun's Judgment: every LP payment of yours, by any card (Ra's, Toon World's, Archfiends').
    if kind == 'sun_judgment':
        return '''do local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PAY_LPCOST)
e:SetCondition(function(e,tp,eg,ep,ev) return ep==0 and ev>=2 end)
e:SetOperation(function(e,tp,eg,ep,ev) Duel.Damage(1,ev//2,REASON_EFFECT) end)
Duel.RegisterEffect(e,0) end'''
    # Each Standby Phase: recover `amount` LP for every face-up Divine-Beast you control (only if you control one).
    if kind == 'desert_sunlight':
        from approved_relic_effects import phase

        divine = 'function(c) return c:IsFaceup() and c:IsRace(RACE_DIVINE) end'
        return phase(
            'STANDBY',
            f'Duel.Recover(0,{amount}*Duel.GetMatchingGroupCount({divine},0,LOCATION_MZONE,0,nil),REASON_EFFECT)',
            f'Duel.IsExistingMatchingCard({divine},0,LOCATION_MZONE,0,1,nil)',
        )
    # Seal of the Sun: each Divine-Beast Summoned to your field (Normal, Tribute, Flip or Special) holds until your next Standby
    # Phase ends, so it survives the opponent's turn. Summoned during your own Standby Phase, it lasts to the next one.
    if kind == 'seal_of_the_sun':
        return '''do local function seal(e,tp,eg)
 for c in eg:Filter(function(c) return c:IsControler(0) and c:IsRace(RACE_DIVINE) end,nil):Iter() do
  local own=Duel.GetTurnPlayer()==0 and Duel.GetCurrentPhase()==PHASE_STANDBY
  local e1=Effect.CreateEffect(c) e1:SetType(EFFECT_TYPE_SINGLE) e1:SetProperty(EFFECT_FLAG_SINGLE_RANGE|EFFECT_FLAG_CANNOT_DISABLE)
  e1:SetRange(LOCATION_MZONE) e1:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) e1:SetValue(1)
  e1:SetReset(RESET_EVENT|RESETS_STANDARD|RESET_PHASE|PHASE_STANDBY|RESET_SELF_TURN,own and 2 or 1) c:RegisterEffect(e1)
 end end
 for _,code in ipairs({EVENT_SUMMON_SUCCESS,EVENT_SPSUMMON_SUCCESS,EVENT_FLIP_SUMMON_SUCCESS}) do
  local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(code) e:SetOperation(seal) Duel.RegisterEffect(e,0)
 end end'''
    # A Spell or Trap Card's activation is negated as an activation: negating only the effect still let Snatch Steal equip
    # and take the monster (Discord, 2026-11-25). Since 2026-11-25 (user) it also destroys the card that activated it, so a
    # monster effect or a card that stays on the field is dealt with too ("negate that effect, and if you do, destroy that card").
    # flag Nov 30 (69ae065f): only a monster on the field counts ("you control"); the CPU's Monster Reborn on a Ritual
    # Monster in the player's GY was negated and destroyed.
    if kind == 'boss_monster':
        return '''do local used=false local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_CHAINING)
e:SetCondition(function(e,tp,eg,ep,ev,re) if used or ep~=1 or not re or not re:IsHasProperty(EFFECT_FLAG_CARD_TARGET) then return false end
 local g=Duel.GetChainInfo(ev,CHAININFO_TARGET_CARDS) return g and g:IsExists(function(c) return c:IsLocation(LOCATION_MZONE) and c:IsControler(0) and c:IsMonster() and c:IsLevelAbove(7) end,1,nil) end)
e:SetOperation(function(e,tp,eg,ep,ev,re) if used then return end used=true
 local rc=re:GetHandler() local loc=Duel.GetChainInfo(ev,CHAININFO_TRIGGERING_LOCATION) local activation=re:IsHasType(EFFECT_TYPE_ACTIVATE)
 -- NegateEffect returns nothing in this core, so whether it can work is checked first.
 local negatable=activation and Duel.IsChainNegatable(ev) or not activation and Duel.IsChainDisablable(ev)
 local negated if activation then negated=Duel.NegateActivation(ev) else negated=Duel.NegateEffect(ev) end
 -- The card is destroyed while it is still where it activated (field or hand).
 if negatable and negated~=false and rc and (rc:IsRelateToEffect(re) or loc and loc&(LOCATION_ONFIELD|LOCATION_HAND)~=0 and rc:IsLocation(loc)) then Duel.Destroy(rc,REASON_EFFECT) end end)
Duel.RegisterEffect(e,0) end'''
    # Every monster on the field swaps its original ATK and DEF (EFFECT_SWAP_BASE_AD), both sides.
    if kind == 'swap_base_ad':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SWAP_BASE_AD)
e:SetTargetRange(LOCATION_MZONE,LOCATION_MZONE) Duel.RegisterEffect(e,0) end'''
    # Your Spirit monsters no longer have to return to the hand at the End Phase.
    if kind == 'spirit_may_return':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SPIRIT_MAYNOT_RETURN)
e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsType(TYPE_SPIRIT) end) Duel.RegisterEffect(e,0) end'''
    if kind == 'archetype_atk':
        # Don Zaloog leads the Dark Scorpions but has no archetype code of his own.
        zaloog = lambda v: f' or {v}:IsCode(76922029)' if attribute == '0x1a' else ''
        # Dark Scorpion Squad also counts the Dark Scorpions and Don Zaloog in your GY (2026-11-16 balance picks).
        grave = (
            f'+{amount}*Duel.GetMatchingGroupCount(function(m) return m:IsMonster() and (m:IsSetCard({attribute}){zaloog("m")}) end,0,LOCATION_GRAVE,0,nil)'
            if attribute == '0x1a'
            else ''
        )
        return f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_UPDATE_ATTACK) e:SetTargetRange(LOCATION_MZONE,0)
e:SetTarget(function(e,c) return c:IsFaceup() and (c:IsSetCard({attribute}){zaloog('c')}) end)
e:SetValue(function(e,c) return {amount}*Duel.GetMatchingGroupCount(function(m) return m:IsFaceup() and (m:IsSetCard({attribute}){zaloog('m')}) end,0,LOCATION_MZONE,LOCATION_MZONE,nil){grave} end)
Duel.RegisterEffect(e,0) end'''
    if kind == 'terrorking_atk':
        return f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_UPDATE_ATTACK) e:SetTargetRange(LOCATION_MZONE,0)
e:SetTarget(function(e,c) return c:IsFaceup() and c:IsCode({attribute}) end)
e:SetValue(function(e,c) return {amount}*Duel.GetMatchingGroupCount(function(m) return m~=c and m:IsFaceup() and m:IsSetCard(SET_ARCHFIEND) end,0,LOCATION_MZONE,LOCATION_MZONE,nil) end)
Duel.RegisterEffect(e,0) end'''
    # Gives back half of the LP your "Archfiend" cards cost you (SET_ARCHFIEND), and each Archfiend monster's Standby Phase
    # upkeep only once per turn however many events report it.
    if kind == 'archfiend_cost':
        return '''do
 local standby_costs={}
 local function queue(c,amount,is_standby_monster)
  local refund=math.floor((tonumber(amount) or 0)/2)
  if refund<=0 then return end
  if is_standby_monster and standby_costs[c] then return end
  if is_standby_monster then standby_costs[c]=true end
  Duel.Recover(0,refund,REASON_EFFECT)
 end
 local paid=Effect.GlobalEffect()
 paid:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS)
 paid:SetCode(EVENT_PAY_LPCOST)
 paid:SetOperation(function(e,tp,eg,ep,ev,re,r,rp)
  local c=re and re:GetHandler()
  if ep==0 and c and c:IsSetCard(SET_ARCHFIEND) then
   local upkeep=Duel.GetTurnPlayer()==0 and Duel.IsPhase(PHASE_STANDBY) and c:IsMonster()
   queue(c,ev,upkeep)
  end
 end)
 Duel.RegisterEffect(paid,0)
 -- Pandemonium raises this event (its ID + 1; its search uses its ID) from its cost-replacement
 -- operation because replaced upkeep payments do not emit EVENT_PAY_LPCOST.
 local prevented=Effect.GlobalEffect()
 prevented:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS)
 prevented:SetCode(EVENT_CUSTOM+94585853)
 prevented:SetOperation(function(e,tp,eg,ep,ev,re,r,rp)
  local c=re and re:GetHandler()
  if ep==0 and c and c:IsControler(0) and c:IsMonster() and c:IsSetCard(SET_ARCHFIEND)
   and Duel.GetTurnPlayer()==0 and Duel.IsPhase(PHASE_STANDBY) then queue(c,ev,true) end
 end)
 Duel.RegisterEffect(prevented,0)
 local reset=Effect.GlobalEffect()
 reset:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS)
 reset:SetCode(EVENT_PHASE_START|PHASE_STANDBY)
 reset:SetCondition(function() return Duel.GetTurnPlayer()==0 end)
 reset:SetOperation(function() standby_costs={} end)
 Duel.RegisterEffect(reset,0)
end'''
    if kind == 'rock_reposition':
        return '''do
 -- The core blocks position changes through these statuses, so clear them for your Rock monsters until one
 -- uses the freedom. That spends it for the turn and blocks the others again.
 local used,freed=0x7f34a3,0x7f34a4
 local function marked(c) return c:GetFlagEffect(freed)>0 end
 local function free(e,tp,eg)
  if Duel.GetFlagEffect(0,used)>0 then return end
  for c in eg:Iter() do
   if c:IsControler(0) and c:IsRace(RACE_ROCK) then
    c:SetStatus(STATUS_SUMMON_TURN,false) c:SetStatus(STATUS_SPSUMMON_TURN,false) c:SetStatus(STATUS_FLIP_SUMMON_TURN,false) c:SetStatus(STATUS_FORM_CHANGED,false)
    c:RegisterFlagEffect(freed,RESET_EVENT|RESETS_STANDARD|RESET_PHASE|PHASE_END,0,1)
   end
  end
 end
 local function spend()
  Duel.RegisterFlagEffect(0,used,RESET_PHASE|PHASE_END,0,1)
  for c in Duel.GetMatchingGroup(marked,0,LOCATION_MZONE,0,nil):Iter() do c:SetStatus(STATUS_SUMMON_TURN,true) c:ResetFlagEffect(freed) end
 end
 for _,code in ipairs({EVENT_SUMMON_SUCCESS,EVENT_SPSUMMON_SUCCESS,EVENT_MSET}) do
  local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(code) e:SetOperation(free) Duel.RegisterEffect(e,0)
 end
 -- A monster Set this turn flips with the relic's help; one Set earlier flips normally and may still move once.
 local flip=Effect.GlobalEffect() flip:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) flip:SetCode(EVENT_FLIP_SUMMON_SUCCESS)
 flip:SetOperation(function(e,tp,eg) if eg:IsExists(marked,1,nil) then spend() else free(e,tp,eg) end end) Duel.RegisterEffect(flip,0)
 local pos=Effect.GlobalEffect() pos:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) pos:SetCode(EVENT_CHANGE_POS)
 pos:SetOperation(function(e,tp,eg) if Duel.GetFlagEffect(0,used)==0 and eg:IsExists(marked,1,nil) then spend() end end) Duel.RegisterEffect(pos,0)
end'''
    # Once per turn the player may be asked to toss again after one of their coin or dice tosses (0x7f34a1 is the flag that
    # marks it used for the turn).
    if kind == 'retry_toss':
        return '''do
 local id=0x7f34a1
 local coin=Effect.GlobalEffect() coin:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) coin:SetCode(EVENT_TOSS_COIN_NEGATE)
 coin:SetCondition(function(e,tp,eg,ep) return ep==0 and Duel.GetFlagEffect(0,id)==0 end)
 coin:SetOperation(function(e,tp,eg,ep,ev) if Duel.GetFlagEffect(0,id)>0 then return end --[[relic-ask]] if not Duel.SelectYesNo(0,id) then return end --[[relic-hint]] Duel.RegisterFlagEffect(0,id,RESET_PHASE|PHASE_END,0,1) Duel.TossCoin(ep,ev) end)
 Duel.RegisterEffect(coin,0)
 local dice=Effect.GlobalEffect() dice:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) dice:SetCode(EVENT_TOSS_DICE_NEGATE)
 dice:SetCondition(function(e,tp,eg,ep) return ep==0 and Duel.GetFlagEffect(0,id)==0 end)
 dice:SetOperation(function(e,tp,eg,ep,ev) if Duel.GetFlagEffect(0,id)>0 then return end --[[relic-ask]] if not Duel.SelectYesNo(0,id) then return end --[[relic-hint]] Duel.RegisterFlagEffect(0,id,RESET_PHASE|PHASE_END,0,1) Duel.TossDice(ep,ev&0xff,ev>>16) end)
 Duel.RegisterEffect(dice,0)
end'''
    # Level 7 or higher monsters in your hand need fewer Tributes (the Normal Summon and Set decreases). The gods and
    # Victory Dragon have their own 3-Tribute procedure the decrease cannot reach; the second half below makes it a 2-Tribute one.
    if kind == 'tribute_free':
        return '''do
 local function install(code)
  local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(code) e:SetTargetRange(LOCATION_HAND,0)
  e:SetTarget(function(e,c) return c:IsMonster() and c:IsLevelAbove(7) end)
  e:SetValue(function(e,c) return 1 end) Duel.RegisterEffect(e,0)
 end
 install(EFFECT_DECREASE_TRIBUTE) install(EFFECT_DECREASE_TRIBUTE_SET)
 -- The Egyptian and Wicked Gods and Victory Dragon bring their own 3-Tribute procedure, which the engine's Tribute
 -- decrease never reaches (Discord 2026-11-22). Turn that procedure of each one you own into a 2-Tribute one. A second
 -- procedure next to the 3-Tribute one made the game ask which to use (user, 2026-12-08: just summon with 2 Tributes).
 local three={[10000000]=true,[10000010]=true,[10000020]=true,[21208154]=true,[57793869]=true,[62180201]=true,[44910027]=true}
 local function give(c) if not three[c:GetOriginalCode()] or c:GetFlagEffect(10000001)>0 then return end c:RegisterFlagEffect(10000001,0,0,1)
  local procs={c:GetCardEffect(EFFECT_LIMIT_SUMMON_PROC)}
  if #procs==0 then aux.AddNormalSummonProcedure(c,true,false,2,2) return end
  for _,te in ipairs(procs) do te:SetCondition(aux.NormalSummonCondition1(2,2,nil,false)) te:SetTarget(aux.NormalSummonTarget(2,2,nil)) te:SetOperation(aux.NormalSummonOperation(2,2,nil)) end
  local mt=c:GetMetatable() if mt and (mt.min_tribute_req==nil or mt.min_tribute_req>2) then mt.min_tribute_req=2 end
 end
 local function on(code,f) local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(code) e:SetOperation(f) Duel.RegisterEffect(e,0) end
 on(EVENT_STARTUP,function() for c in Duel.GetMatchingGroup(Card.IsMonster,0,LOCATION_HAND|LOCATION_DECK|LOCATION_GRAVE|LOCATION_REMOVED,0,nil):Iter() do give(c) end end)
 on(EVENT_TO_HAND,function(e,tp,eg) for c in eg:Filter(Card.IsControler,nil,0):Iter() do give(c) end end)
end'''
    # Lets you Fusion Summon from the Extra Deck with no Polymerization, sending the materials from your field to the GY.
    if kind == 'fusion_time':
        # each_card: a Tag partner's Extra Deck is only reachable on their turn.
        from approved_relic_effects import each_card

        start, finish = each_card('fc', 'Duel.GetMatchingGroup(Card.IsType,0,LOCATION_EXTRA,0,nil,TYPE_FUSION)')
        return (
            '''do
 '''
            + start
            + '''
  local e=Effect.CreateEffect(fc) e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SPSUMMON_PROC)
  e:SetProperty(EFFECT_FLAG_UNCOPYABLE) e:SetRange(LOCATION_EXTRA) e:SetValue(SUMMON_TYPE_FUSION)
  e:SetCondition(function(e,c)
   if c==nil then return true end
   local tp=c:GetControler() local mg=Duel.GetMatchingGroup(Card.IsAbleToGraveAsCost,tp,LOCATION_MZONE,0,nil)
   return c:IsCanBeSpecialSummoned(e,SUMMON_TYPE_FUSION,tp,true,false) and c:CheckFusionMaterial(mg,nil,tp)
  end)
  e:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk,c)
   if chk==0 then local mg=Duel.GetMatchingGroup(Card.IsAbleToGraveAsCost,tp,LOCATION_MZONE,0,nil) return c:CheckFusionMaterial(mg,nil,tp) end
   local mg=Duel.GetMatchingGroup(Card.IsAbleToGraveAsCost,tp,LOCATION_MZONE,0,nil)
   local sg=Duel.SelectFusionMaterial(tp,c,mg,nil,tp)
   if not sg or #sg==0 then return false end sg:KeepAlive() e:SetLabelObject(sg) return true
  end)
  e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c)
   local sg=e:GetLabelObject() if not sg then return end
   Duel.SendtoGrave(sg,REASON_MATERIAL|REASON_FUSION) sg:DeleteGroup() e:SetLabelObject(nil)
  end)
  fc:RegisterEffect(e)'''
            + finish
            + '''
end'''
        )
    # Sphinx relics (user, 2026-11-23). Pyramid of Lightning: a new "Pyramid of Light" from outside the Duel (not the Deck's,
    # as Final Hour's Final Countdown) goes face-up into the Spell & Trap Zone. Chimera Sphinx shares it (relic_fusions.py).
    if kind == 'starting_pyramid':
        return f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() if Duel.GetLocationCount(0,LOCATION_SZONE)>0 then local tc=Duel.CreateToken(0,{PYRAMID_OF_LIGHT}) --[[relic-hint]] Duel.MoveToField(tc,0,0,LOCATION_SZONE,POS_FACEUP,true) end end) Duel.RegisterEffect(e,0) end'''
    # Bond of Egypt: a Normal or Tribute Summon of a "Sphinx" monster (set code 0x5c) adds 1 "Sphinx" card, or a card whose text
    # mentions one (SPHINX_MENTIONS), from the Deck. Tribute Sets are not Summons and do not count.
    if kind == 'sphinx_search':
        return f'''do local function search(c) return (c:IsSetCard({SET_SPHINX}) or c:IsCode({SPHINX_MENTIONS})) and c:IsAbleToHand() end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_SUMMON_SUCCESS)
e:SetCondition(function(e,tp,eg) return eg:IsExists(function(c) return c:IsControler(0) and c:IsFaceup() and c:IsSetCard({SET_SPHINX}) end,1,nil) and Duel.IsExistingMatchingCard(search,0,LOCATION_DECK,0,1,nil) end)
e:SetOperation(function(e) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATOHAND) local g=Duel.SelectMatchingCard(0,search,0,LOCATION_DECK,0,1,1,nil)
 if #g>0 then Duel.SendtoHand(g,nil,REASON_EFFECT) Duel.ConfirmCards(1,g) end end)
Duel.RegisterEffect(e,0) end'''
    # Shadow of Anubis: "Sphinx" monsters in the hand are Level 4 (so they Normal Summon without Tributes) while you control a
    # face-up "Andro Sphinx" or "Sphinx Teleia"; amount 1 drops that condition (Chimera Sphinx).
    if kind == 'sphinx_hand_level':
        condition = (
            ''
            if amount
            else ''' e:SetCondition(function() return Duel.IsExistingMatchingCard(function(c) return c:IsFaceup() and c:IsCode(15013468,51402177) end,0,LOCATION_MZONE,0,1,nil) end)'''
        )
        return f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CHANGE_LEVEL) e:SetTargetRange(LOCATION_HAND,0)
e:SetTarget(function(e,c) return c:IsMonster() and c:IsSetCard({SET_SPHINX}) end){condition} e:SetValue(4) Duel.RegisterEffect(e,0) end'''
    # Toon Premiere: a Toon World (15259703) from the Deck goes face-up into the Spell & Trap Zone, so no 1000 LP is paid
    # (no activation).
    if kind == 'starting_toon_world':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() local tc=Duel.GetFirstMatchingCard(Card.IsCode,0,LOCATION_DECK,0,nil,15259703) if tc and Duel.GetLocationCount(0,LOCATION_SZONE)>0 then --[[relic-hint]] Duel.MoveToField(tc,0,0,LOCATION_SZONE,POS_FACEUP,true) end end) Duel.RegisterEffect(e,0) end'''
    # Final Message (fused Destiny Hourglass + Sealed Fate, user 2026-11-24): Destiny Board from the Deck at the start of the Duel.
    if kind == 'starting_destiny_board':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() local tc=Duel.GetFirstMatchingCard(Card.IsCode,0,LOCATION_DECK,0,nil,94212438) if tc and Duel.GetLocationCount(0,LOCATION_SZONE)>0 then --[[relic-hint]] Duel.MoveToField(tc,0,0,LOCATION_SZONE,POS_FACEUP,true) end end) Duel.RegisterEffect(e,0) end'''
    # Sealed Fate: Destiny Board (94212438) and Spirit Message "I"/"N"/"A"/"L" in our Spell & Trap Zone, face-up or Set.
    if kind == 'destiny_untargetable':
        return '''do local t=Effect.GlobalEffect() t:SetType(EFFECT_TYPE_FIELD) t:SetCode(EFFECT_CANNOT_BE_EFFECT_TARGET) t:SetProperty(EFFECT_FLAG_SET_AVAILABLE)
t:SetTargetRange(LOCATION_SZONE,0) t:SetTarget(function(e,c) return c:IsCode(94212438,31893528,67287533,94772232,30170981) end) t:SetValue(1) Duel.RegisterEffect(t,0) end'''
    # starting_field_spell, starting_low_level, starting_union and starting_ritual each add one random matching card from the
    # Deck to the opening hand (REASON_RULE: not a card effect). TEAM_HAND_KINDS below runs the starting-hand kinds once for each
    # Tag team member. starting_low_level takes a Level 1-4 "LV" monster (set code 0x41).
    if kind == 'starting_field_spell':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() local g=Duel.GetMatchingGroup(function(c) return c:IsSpell() and c:IsType(TYPE_FIELD) and c:IsAbleToHand() end,0,LOCATION_DECK,0,nil) if #g>0 then Duel.SendtoHand(g:RandomSelect(0,1),0,REASON_RULE) end end) Duel.RegisterEffect(e,0) end'''
    if kind == 'starting_low_level':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() local g=Duel.GetMatchingGroup(function(c) return c:IsMonster() and c:IsSetCard(0x41) and c:IsLevelAbove(1) and c:IsLevelBelow(4) and c:IsAbleToHand() end,0,LOCATION_DECK,0,nil) if #g>0 then Duel.SendtoHand(g:RandomSelect(0,1),0,REASON_RULE) end end) Duel.RegisterEffect(e,0) end'''
    # Restless Dead: your opponent's Standby Phase since 2026-11-23 (user; Discord, Ace39: on your own it worked against
    # Call of the Mummy and other Zombie plays), so a field cleared on your turn is guarded before their attack.
    if kind == 'standby_zombie_revive':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCountLimit(1)
e:SetCondition(function() return Duel.GetTurnPlayer()==1 and Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)==0 and Duel.GetLocationCount(0,LOCATION_MZONE)>0 end)
e:SetOperation(function(e) local g=Duel.GetMatchingGroup(function(c) return c:IsRace(RACE_ZOMBIE) and c:IsCanBeSpecialSummoned(e,0,0,false,false,POS_FACEUP_DEFENSE) end,0,LOCATION_GRAVE,0,nil) if #g>0 then Duel.SpecialSummon(g:RandomSelect(0,1),0,0,0,false,false,POS_FACEUP_DEFENSE) end end) Duel.RegisterEffect(e,0) end'''
    if kind == 'starting_union':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() local g=Duel.GetMatchingGroup(function(c) return c:IsMonster() and c:IsType(TYPE_UNION) and c:IsAbleToHand() end,0,LOCATION_DECK,0,nil) if #g>0 then Duel.SendtoHand(g:RandomSelect(0,1),0,REASON_RULE) end end) Duel.RegisterEffect(e,0) end'''
    if kind == 'starting_ritual':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() local g=Duel.GetMatchingGroup(function(c) return c:IsType(TYPE_RITUAL) and (c:IsMonster() or c:IsSpell()) and c:IsAbleToHand() end,0,LOCATION_DECK,0,nil) if #g>0 then Duel.SendtoHand(g:RandomSelect(0,1),0,REASON_RULE) end end) Duel.RegisterEffect(e,0) end'''
    # LEVEL UP (user, 2026-11-29): the Deck's "Level Up!" (25290459) if there is one, otherwise a new one from outside the Duel, so the
    # relic works in every mode (Free Duels and Draft build their Decks without the copy campaign_expansion adds).
    if kind == 'starting_level_up':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() if Duel.IsExistingMatchingCard(Card.IsCode,0,LOCATION_HAND,0,1,nil,25290459) then return end local g=Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_DECK,0,nil,25290459) if #g>0 then Duel.SendtoHand(g:GetFirst(),0,REASON_RULE) else Duel.SendtoHand(Duel.CreateToken(0,25290459),0,REASON_RULE) end end) Duel.RegisterEffect(e,0) end'''
    # Surgery relics: `attribute` lists every owned Surgery attribute ("LIGHT|FIRE"). The first replaces
    # your monsters' attribute and each further relic adds one; passives.py emits this once per duel.
    if kind == 'attribute':
        value = '|'.join('ATTRIBUTE_' + a for a in attribute.split('|') if a)
        return f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CHANGE_ATTRIBUTE) e:SetTargetRange(LOCATION_HAND|LOCATION_DECK|LOCATION_GRAVE|LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsMonster() end) e:SetValue({value}) Duel.RegisterEffect(e,0) end'''
    # Each face-up Thunder monster you control gains `amount` ATK for every other face-up Thunder monster you control.
    if kind == 'overcharge':
        return f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_UPDATE_ATTACK) e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsFaceup() and c:IsRace(RACE_THUNDER) end) e:SetValue(function(e,c) return {amount}*Duel.GetMatchingGroupCount(function(x) return x:IsFaceup() and x~=c and x:IsRace(RACE_THUNDER) end,0,LOCATION_MZONE,0,nil) end) Duel.RegisterEffect(e,0) end'''
    if kind == 'kindred_bond':
        bonus = f'function(e,c) return {amount}*Duel.GetMatchingGroupCount(function(x) return x:IsFaceup() and x~=c and x:IsRace(c:GetRace()) end,0,LOCATION_MZONE,0,nil) end'
        return '\n'.join(
            f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({code}) e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsFaceup() end) e:SetValue({bonus}) Duel.RegisterEffect(e,0) end'''
            for code in ('EFFECT_UPDATE_ATTACK', 'EFFECT_UPDATE_DEFENSE')
        )
    if kind in ('backrow_atk', 'banished_atk'):
        location = 'LOCATION_ONFIELD' if kind == 'backrow_atk' else 'LOCATION_REMOVED'
        # Exile Standard counts every banished monster, face-up or face-down (user, 2026-11-25).
        check = 'c:IsFaceup() and c:IsSpellTrap()' if kind == 'backrow_atk' else 'c:IsMonster()'
        return f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_UPDATE_ATTACK) e:SetTargetRange(LOCATION_MZONE,0) e:SetValue(function() return {amount}*Duel.GetMatchingGroupCount(function(c) return {check} end,0,{location},{location},nil) end) Duel.RegisterEffect(e,0) end'''
    # Each of your Standby Phases: one random monster of Level 2+ in your hand becomes 1 Level lower until the End Phase.
    if kind == 'hand_level':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCountLimit(1)
e:SetCondition(function() return Duel.GetTurnPlayer()==0 end)
e:SetOperation(function()
 local g=Duel.GetMatchingGroup(function(c) return c:IsMonster() and c:IsLevelAbove(2) end,0,LOCATION_HAND,0,nil)
 if #g==0 then return end
 --[[relic-hint]] local c=g:RandomSelect(0,1):GetFirst()
 local d=Effect.CreateEffect(c) d:SetType(EFFECT_TYPE_SINGLE) d:SetCode(EFFECT_UPDATE_LEVEL) d:SetValue(-1) d:SetReset(RESET_EVENT|(RESETS_STANDARD&~RESET_TOFIELD)|RESET_PHASE|PHASE_END) c:RegisterEffect(d)
end) Duel.RegisterEffect(e,0) end'''
    # Your Normal monsters are immune to the opponent's Spell effects.
    if kind == 'normal_spell_immune':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_IMMUNE_EFFECT) e:SetTargetRange(LOCATION_MZONE,0)
e:SetTarget(function(e,c) return c:IsType(TYPE_NORMAL) end) e:SetValue(function(e,te) return te:IsActiveType(TYPE_SPELL) and te:GetOwnerPlayer()==1 end) Duel.RegisterEffect(e,0) end'''
    # Reads every lowering effect on the monster and gives half of it back. Same reader as Token Resonance.
    # Relics that read every other bonus on a monster (Stand Tall, Token Resonance) skip each other's value functions, listed
    # in a shared weak table. Reading them called back and forth until Lua's stack overflowed, on every stat check
    # (2026-11-04: Magic Mirror copying Stand Tall). Stand Tall also applies once per duel, however many copies there are.
    if kind == 'halve_debuffs':
        return '''do local readers=__stat_readers or setmetatable({},{__mode='k'}) __stat_readers=readers
 local function soften(code) return function(e,c) local total=0
 for _,other in ipairs({c:GetCardEffect(code)}) do if other~=e then local v=other:GetValue() if type(v)=='function' then if readers[v] then v=nil else v=v(other,c) end end if type(v)=='number' and v<0 then total=total-v end end end
 return math.floor(total/2) end end
if Duel.GetFlagEffect(0,95381720)==0 then Duel.RegisterFlagEffect(0,95381720,0,0,1)
for _,code in ipairs({EFFECT_UPDATE_ATTACK,EFFECT_UPDATE_DEFENSE}) do local f=soften(code) readers[f]=true local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(code) e:SetTargetRange(LOCATION_MZONE,0) e:SetValue(f) Duel.RegisterEffect(e,0) end end end'''
    # The monster with the lowest (or highest) ATK among your monsters cannot be attacked, if you control two or more.
    if kind in ('guard_weakest', 'guard_strongest'):
        better = '<' if kind == 'guard_weakest' else '>'
        # One monster only, so equal ATK can never leave a whole field that cannot be attacked.
        return f'''do local function guarded() if Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)<2 then return nil end local best=nil
 for c in Duel.GetMatchingGroup(Card.IsFaceup,0,LOCATION_MZONE,0,nil):Iter() do if not best or c:GetAttack(){better}best:GetAttack() then best=c end end return best end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CANNOT_BE_BATTLE_TARGET) e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return c==guarded() end) e:SetValue(aux.imval1) Duel.RegisterEffect(e,0) end'''
    # Handled elsewhere (no Lua here); the empty string marks the kind as known.
    if kind == 'protection_charm':
        return ''
    # Only an activated card effect counts: relic and curse damage comes from continuous global effects.
    if kind == 'first_effect_damage':
        return '''do local last=-1 local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CHANGE_DAMAGE) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0)
e:SetValue(function(e,re,val,r) if val>0 and (r&REASON_EFFECT)~=0 and re and re:IsActivated() and last~=Duel.GetTurnCount() then last=Duel.GetTurnCount() return 0 end return val end) Duel.RegisterEffect(e,0) end'''
    # A draw caused by its own mill (the opponent's Parting Gift) re-entered it with no count: "effect went wrong" (flag
    # da667c60, 2026-11-26). That nested draw is not milled.
    if kind == 'hot_deck':
        return '''do local busy=false local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_DRAW)
e:SetCondition(function(e,tp,eg,ep,ev) return not busy and ep==1 and (ev or 0)>0 and Duel.GetTurnCount()>0 end)
e:SetOperation(function(e,tp,eg,ep,ev) busy=true Duel.DiscardDeck(1,ev,REASON_EFFECT) busy=false end) Duel.RegisterEffect(e,0) end'''
    # At your End Phase, with no monster on your field, a Token is Special Summoned in Defense Position.
    if kind == 'token_defender':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_END) e:SetCountLimit(1)
e:SetCondition(function() return Duel.GetTurnPlayer()==0 and Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)==0 and Duel.GetLocationCount(0,LOCATION_MZONE)>0 end)
e:SetOperation(function() Duel.SpecialSummon(Duel.CreateToken(0,60764582),0,0,0,false,false,POS_FACEUP_DEFENSE) end) Duel.RegisterEffect(e,0) end'''
    # Each of your Standby Phases: choose a monster in your GY to Special Summon (once per turn).
    if kind == 'standby_revive':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCountLimit(1)
local function can(c,e) return c:IsMonster() and c:IsCanBeSpecialSummoned(e,0,0,false,false) end
e:SetCondition(function(e) return Duel.GetTurnPlayer()==0 and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard(can,0,LOCATION_GRAVE,0,1,nil,e) end)
e:SetOperation(function(e) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) Duel.SpecialSummon(Duel.SelectMatchingCard(0,can,0,LOCATION_GRAVE,0,1,1,nil,e),0,0,0,false,false,POS_FACEUP) end) Duel.RegisterEffect(e,0) end'''
    # Your Normal monsters of Level 3 or lower cannot be destroyed by card effects.
    if kind == 'weak_normals_stand':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) e:SetTargetRange(LOCATION_MZONE,0)
e:SetTarget(function(e,c) return c:IsType(TYPE_NORMAL) and c:IsLevelBelow(3) end) e:SetValue(1) Duel.RegisterEffect(e,0) end'''
    # Unionize: counts equipped cards that are Union monsters by printed type (an equipped Union is treated as an Equip Card).
    if kind == 'union_equip_atk':
        return f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_UPDATE_ATTACK) e:SetTargetRange(LOCATION_MZONE,0)
e:SetValue(function(e,c) return {amount}*c:GetEquipGroup():FilterCount(function(x) return x:GetOriginalType()&TYPE_UNION~=0 end,nil) end) Duel.RegisterEffect(e,0) end'''
    # Your Tokens gain `amount` ATK.
    if kind == 'token_atk':
        return f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_UPDATE_ATTACK) e:SetTargetRange(LOCATION_MZONE,0)
e:SetTarget(function(e,c) return c:IsType(TYPE_TOKEN) end) e:SetValue({amount}) Duel.RegisterEffect(e,0) end'''
    # Reads every other boost on the Token and adds it again, so relics, equips and Field Spells all double.
    if kind == 'token_double':
        return '''do local readers=__stat_readers or setmetatable({},{__mode='k'}) __stat_readers=readers
 local function double(code) return function(e,c) local total=0
 for _,other in ipairs({c:GetCardEffect(code)}) do if other~=e then local v=other:GetValue() if type(v)=='function' then if readers[v] then v=nil else v=v(other,c) end end if type(v)=='number' and v>0 then total=total+v end end end
 return total end end
for _,code in ipairs({EFFECT_UPDATE_ATTACK,EFFECT_UPDATE_DEFENSE}) do local f=double(code) readers[f]=true local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(code) e:SetTargetRange(LOCATION_MZONE,0)
 e:SetTarget(function(e,c) return c:IsType(TYPE_TOKEN) end) e:SetValue(f) Duel.RegisterEffect(e,0) end end'''
    # When your Tokens are destroyed, the opponent takes `amount` effect damage for each.
    if kind == 'token_burn':
        return f'''do local function lost(c) return c:IsType(TYPE_TOKEN) and c:IsReason(REASON_DESTROY) and c:IsPreviousControler(0) end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_LEAVE_FIELD)
e:SetCondition(function(e,tp,eg) return eg:IsExists(lost,1,nil) end)
e:SetOperation(function(e,tp,eg) Duel.Damage(1,{amount}*eg:FilterCount(lost,nil),REASON_EFFECT) end) Duel.RegisterEffect(e,0) end'''
    # Each of your Standby Phases: choose 1 Spell/Trap on either field to return to the hand.
    if kind == 'standby_bounce':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCountLimit(1) e:SetCondition(function() return Duel.GetTurnPlayer()==0 end)
e:SetOperation(function()
 local g=Duel.GetMatchingGroup(function(c) return c:IsSpellTrap() and c:IsAbleToHand() end,0,LOCATION_ONFIELD,LOCATION_ONFIELD,nil)
 if #g==0 then return end
 --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_RTOHAND)
 local chosen=g:Select(0,1,1,nil)
 Duel.SendtoHand(chosen,nil,REASON_EFFECT)
end) Duel.RegisterEffect(e,0) end'''
    # Final Hour (itch Dec 9, Voidmaster94; the user: "will change it"): the Deck's "Final Countdown" (95308449), not a new one from outside
    # the Duel, so the copy the relic adds to the card pool matters. Nothing when the Deck has none. Once per Tag member.
    if kind == 'countdown':
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() local tc=Duel.GetFirstMatchingCard(Card.IsCode,0,LOCATION_DECK,0,nil,95308449) if tc then --[[relic-hint]] Duel.SendtoHand(tc,0,REASON_RULE) end end) Duel.RegisterEffect(e,0) end'''
    # Field Spells you control give their ATK/DEF bonus twice: this adds every positive bonus a face-up Field Spell of yours
    # already gives each monster, on both sides of the field.
    if kind == 'field_double':
        return '''do
 for _,code in ipairs({EFFECT_UPDATE_ATTACK,EFFECT_UPDATE_DEFENSE}) do
  local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(code) e:SetTargetRange(LOCATION_MZONE,LOCATION_MZONE)
  e:SetValue(function(e,c)
   local total=0
   for _,bonus in ipairs({c:GetCardEffect(code)}) do
    local source=bonus:GetHandler()
    if bonus~=e and source and source:IsControler(0) and source:IsLocation(LOCATION_FZONE) and source:IsFaceup() and source:IsType(TYPE_FIELD) and not source:IsDisabled() then
     local value=bonus:GetValue()
     if type(value)=='function' then value=value(bonus,c) end
     if type(value)=='number' and value>0 then total=total+value end
    end
   end
   return total
  end)
  Duel.RegisterEffect(e,0)
 end
end'''
    # Every third card sent to either player's Graveyard (tokens excepted) is banished instead; the code counts through a
    # global state (RogueGraveGate) and wraps the engine's "is able to send as cost" checks so legality tests do not use up the count.
    if kind == 'third_banish':
        return '''do
 -- Cost-legality probes must predict redirection without advancing the counter.
 if not RogueGraveGate then
  RogueGraveGate={count=0,pending={},probing=0}
  local state=RogueGraveGate
  for _,name in ipairs({'IsAbleToGraveAsCost','IsAbleToHandAsCost','IsAbleToDeckAsCost','IsAbleToExtraAsCost','IsAbleToRemoveAsCost'}) do
   local original=Card[name]
   if original then Card[name]=function(...)
    state.probing=state.probing+1
    local result=table.pack(pcall(original,...))
    state.probing=state.probing-1
    if not result[1] then error(result[2]) end
    return table.unpack(result,2,result.n)
   end end
  end
  local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_TO_GRAVE_REDIRECT)
  e:SetProperty(EFFECT_FLAG_SET_AVAILABLE|EFFECT_FLAG_IGNORE_IMMUNE)
  e:SetTargetRange(LOCATION_ALL,LOCATION_ALL)
  e:SetTarget(function(e,c) return not c:IsType(TYPE_TOKEN) end)
  e:SetValue(function(e,c,r)
   -- A player-level check (IsPlayerCanDiscardDeckAsCost, Gravekeeper's Servant's attack cost) asks with no card: answer
   -- it like a probe. Indexing state.pending with nil threw, the check failed and no attack could be declared (flag b1e7ee57).
   if state.probing>0 or not c then return (state.count+1)%3==0 and LOCATION_REMOVED or 0 end
   local ordinal=state.pending[c]
   if not ordinal then state.count=state.count+1 ordinal=state.count state.pending[c]=ordinal end
   return ordinal%3==0 and LOCATION_REMOVED or 0
  end)
  Duel.RegisterEffect(e,0)
  -- The core refuses "send the top card(s) of your Deck to the GY" costs while any GY redirect covers the Deck (Macro
  -- Cosmos's lock). This relic banishes only every third card, so that one check leaves the Deck out of its range:
  -- with Gravekeeper's Servant out, no attack could be declared (flag b1e7ee57).
  local discard=Duel.IsPlayerCanDiscardDeckAsCost
  if discard then Duel.IsPlayerCanDiscardDeckAsCost=function(...)
   local range=LOCATION_ALL&~LOCATION_DECK
   e:SetTargetRange(range,range)
   local result=table.pack(pcall(discard,...))
   e:SetTargetRange(LOCATION_ALL,LOCATION_ALL)
   if not result[1] then error(result[2]) end
   return table.unpack(result,2,result.n)
  end end
  local moved=Effect.GlobalEffect() moved:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) moved:SetCode(EVENT_MOVE)
  moved:SetOperation(function(e,tp,eg) for c in eg:Iter() do state.pending[c]=nil end end)
  Duel.RegisterEffect(moved,0)
 end
end'''
    return None


# flag Dec 7 (a57afe9d0b, Tag): a Tag team shares its relics, but each duelist has their own Deck and starting hand, and
# EVENT_STARTUP runs once with the first duelist active. Ten-thousand Hands only searched the first duelist's Deck (no
# Ritual cards there), so the partner holding Black Illusion Ritual got nothing. The "to your starting hand" relics now run
# once per team member (Duel.TagSwap); a 1-duelist side has GetPlayersCount 1 and nothing changes.
TEAM_HAND_KINDS = {
    'starting_field_spell',
    'starting_low_level',
    'starting_union',
    'starting_ritual',
    'starting_level_up',
    'countdown',
}


def each_team_member(lua):
    """Wraps a starting-hand relic's Lua so it runs once per Tag team member (Duel.TagSwap between them); other Lua is
    returned unchanged."""
    head = 'e:SetOperation(function(e) e:Reset() '
    tail = ' end) Duel.RegisterEffect(e,0) end'
    if not lua or head not in lua or not lua.endswith(tail):
        return lua
    body_start = lua.index(head) + len(head)
    return (
        lua[:body_start]
        + 'local function add() '
        + lua[body_start : -len(tail)]
        + ' end local n=Duel.GetPlayersCount(0) for i=1,n do add() if n>1 then Duel.TagSwap(0) end end'
        + tail
    )


# The effect() above answers one relic at a time; this wrapper (the name other modules import) adds the Tag handling.
_single_effect = effect


def effect(kind, amount, attribute=''):
    """Lua for one relic effect (see the first effect()), run once per Tag team member for TEAM_HAND_KINDS."""
    lua = _single_effect(kind, amount, attribute)
    return each_team_member(lua) if kind in TEAM_HAND_KINDS else lua
