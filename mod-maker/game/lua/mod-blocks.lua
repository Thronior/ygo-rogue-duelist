--Effect blocks made for the Mod Maker (user, Dec 26 2026). randomizer.lua builds the cards; this file adds blocks to
--its tables (R.State, R.Event, R.Cost, R.Act, R.Aura, R.Rule) and is loaded only by the cards and relics that use one.
--assets/data/mod-blocks.json holds each block's settings, their defaults and its text: a piece p always arrives with
--every default filled in (game/cards/mod_blocks.py). R.lib is the part of randomizer.lua these blocks build on.
--
--  1. shared helpers          4. moments (R.Event)     7. changes to a target or to all
--  2. what happened this turn 5. costs (R.Cost)        8. blocks that hold other blocks, the "or" block
--  3. conditions (R.State)    6. actions (R.Act)       9. always-on blocks (R.Aura, R.Rule)
--  10. steps about "those cards"  11-13. more of each kind (Jan 1 2027)  14. Union Monsters
local R=Randomizer
if R.mod_blocks then return end
R.mod_blocks=true
local L=R.lib

--============ 1. shared helpers
--"Use this effect?", the engine's own question.
local ASK_USE=94

--A filter for the cards the piece names, with an extra test.
local function names(p,extra)
	return function(c) return L.real_sel(c,p) and (not extra or extra(c)) end
end
--A card in the GY that Necrovalley protects cannot be moved.
local function free(c) return not (c:IsLocation(LOCATION_GRAVE) and c:IsHasEffect(EFFECT_NECRO_VALLEY)) end
--The players a "who" setting means (you, opp, any), as a test of a player.
local function is_who(who,tp)
	return function(player) return who=='any' or who=='both' or player==(who=='opp' and 1-tp or tp) end
end
--Picks n cards (up to n with p.up_to) from a filter; an empty group when there are too few.
local function choose(tp,f,l1,l2,p,hint,except)
	local n=p.n or 1
	local g=Duel.GetMatchingGroup(f,tp,l1,l2,except)
	if #g==0 or (#g<n and not p.up_to) then return Group.CreateGroup() end
	Duel.Hint(HINT_SELECTMSG,tp,hint)
	return g:Select(tp,p.up_to and 1 or n,n,nil)
end
local function enough(tp,f,l1,l2,p,except)
	return Duel.IsExistingMatchingCard(f,tp,l1,l2,p.up_to and 1 or p.n or 1,except)
end
--An effect with one value on a monster; `reset` may be two values (L.lasting).
local function mark(e,tc,code,value,...)
	local e1=Effect.CreateEffect(e:GetHandler())
	e1:SetType(EFFECT_TYPE_SINGLE)
	e1:SetCode(code)
	if value~=nil then e1:SetValue(value) end
	e1:SetReset(...)
	return tc:RegisterEffect(e1)
end
--An effect on a player for the rest of this turn.
local function turn_rule(e,tp,code,set)
	local e1=Effect.CreateEffect(e:GetHandler())
	e1:SetType(EFFECT_TYPE_FIELD)
	e1:SetCode(code)
	e1:SetReset(RESET_PHASE|PHASE_END)
	set(e1)
	Duel.RegisterEffect(e1,tp)
end

--============ 2. what happened this turn
--Counts kept by one set of effects for the whole duel: cards activated, monsters destroyed and damage taken.
local turn_log={turn=0}
local function this_turn()
	local now=Duel.GetTurnCount()
	if turn_log.turn~=now then
		turn_log={turn=now,acts={[0]={spell=0,trap=0,monster=0},[1]={spell=0,trap=0,monster=0}},destroyed={},damage={[0]=0,[1]=0}}
	end
	return turn_log
end
local function kind_of(re)
	if re:IsMonsterEffect() then return 'monster' end
	if not re:IsHasType(EFFECT_TYPE_ACTIVATE) then return nil end
	return re:IsSpellEffect() and 'spell' or 'trap'
end
local function watch(code,op)
	local e=Effect.GlobalEffect()
	e:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS)
	e:SetCode(code)
	e:SetOperation(op)
	Duel.RegisterEffect(e,0)
end
watch(EVENT_CHAINING,function(_,_,_,_,_,re,_,rp)
	local kind=re and kind_of(re)
	if kind then local acts=this_turn().acts[rp] acts[kind]=acts[kind]+1 end
end)
watch(EVENT_DESTROYED,function(_,_,eg,_,_,_,r)
	for c in eg:Iter() do
		if c:IsPreviousLocation(LOCATION_MZONE) then
			local list=this_turn().destroyed
			list[#list+1]={card=c,player=c:GetPreviousControler(),battle=c:IsReason(REASON_BATTLE)}
		end
	end
end)
watch(EVENT_DAMAGE,function(_,_,_,ep,ev) local d=this_turn().damage d[ep]=d[ep]+ev end)

--============ 3. conditions
--How a count compares with the number asked for.
local function compares(how,have,n)
	if how=='most' then return have<=n end
	if how=='exact' then return have==n end
	return have>=n
end
function R.State.chain_link_min(e,tp,p) return Duel.GetCurrentChain()+1>=p.n end
function R.State.count_cards(e,tp,p) return compares(p.how,#L.real_group(tp,p),p.n) end
function R.State.compare_cards(e,tp,p)
	local mine=Duel.GetMatchingGroupCount(names(p),tp,L.real_loc[p.zone],0,nil)
	local theirs=Duel.GetMatchingGroupCount(names(p),tp,0,L.real_loc[p.zone],nil)
	if p.how=='more' then return mine>theirs end
	if p.how=='fewer' then return mine<theirs end
	return mine==theirs
end
local DIFFERENT={name=Card.GetCode,race=Card.GetRace,attr=Card.GetAttribute,level=Card.GetLevel}
function R.State.different_cards(e,tp,p) return L.real_group(tp,p):GetClassCount(DIFFERENT[p.what])>=p.n end
function R.State.all_yours_are(e,tp,p)
	local g=Duel.GetFieldGroup(tp,LOCATION_MZONE,0)
	return #g>0 and g:FilterCount(names(p,Card.IsFaceup),nil)==#g
end
local TOTAL={ATK=Card.GetAttack,DEF=Card.GetDefense,Level=Card.GetLevel}
--The total ATK, DEF or Level of a player's monsters in the place the piece names; a "?" in the GY counts as 0.
local function total_of(player,p)
	local monsters=Duel.GetMatchingGroup(function(c) return c:IsFaceup() and c:IsMonster() end,player,L.real_loc[p.zone],0,nil)
	return monsters:GetSum(function(c) return math.max(0,TOTAL[p.stat](c)) end)
end
function R.State.total_stat(e,tp,p)
	local mine=total_of(tp,p)
	if p.how=='least' then return mine>=p.n end
	local theirs=total_of(1-tp,p)
	if p.how=='lower' then return mine<theirs end
	return mine>theirs
end
function R.State.highest_atk_yours(e,tp)
	local g=Duel.GetMatchingGroup(Card.IsFaceup,tp,LOCATION_MZONE,LOCATION_MZONE,nil)
	return #g>0 and g:GetMaxGroup(Card.GetAttack):IsExists(Card.IsControler,1,nil,tp)
end
function R.State.player_summoned_count(e,tp,p)
	return Duel.GetActivityCount(p.who=='opp' and 1-tp or tp,p.summon=='special' and ACTIVITY_SPSUMMON or ACTIVITY_NORMALSUMMON)>=p.n
end
function R.State.activated_this_turn(e,tp,p) return this_turn().acts[p.who=='opp' and 1-tp or tp][p.card]>=p.n end
function R.State.destroyed_this_turn(e,tp,p)
	for _,d in ipairs(this_turn().destroyed) do
		if d.player==tp and L.real_sel(d.card,p) and (p.by=='any' or d.battle==(p.by=='battle')) then return true end
	end
	return false
end
function R.State.damage_this_turn(e,tp,p) return this_turn().damage[tp]>=p.n end

--============ 4. moments
--A moment about cards: some card of the event is one the piece names and passes the test.
local function about(p,test)
	return function(e,tp,eg,ep,ev,re,r,rp)
		return eg~=nil and eg:IsExists(function(c) return L.real_sel(c,p) and test(c,tp,r) end,1,nil)
	end
end
R.Event.returned_to_deck={build=function(p)
	local from=({field=LOCATION_ONFIELD,hand=LOCATION_HAND,gy=LOCATION_GRAVE})[p.from]
	return {code=EVENT_TO_DECK,delay=true,con=about(p,function(c,tp)
		return is_who(p.who,tp)(c:GetPreviousControler()) and (not from or c:IsPreviousLocation(from))
	end)}
end}
R.Event.control_changes={build=function(p)
	return {code=EVENT_CONTROL_CHANGED,con=about(p,function(c,tp) return is_who(p.who,tp)(c:GetControler()) end)}
end}
R.Event.position_changed={build=function(p)
	return {code=EVENT_CHANGE_POS,con=about(p,function(c,tp)
		local was_attack=c:IsPreviousPosition(POS_ATTACK)
		if not is_who(p.who,tp)(c:GetControler()) or was_attack==c:IsAttackPos() then return false end
		return p.to_pos=='any' or c:IsAttackPos()==(p.to_pos=='attack')
	end)}
end}
R.Event.searched_from_deck={build=function(p)
	return {code=EVENT_TO_HAND,delay=true,con=about(p,function(c,tp)
		return not c:IsReason(REASON_DRAW) and c:IsPreviousLocation(LOCATION_DECK) and is_who(p.who,tp)(c:GetControler())
	end)}
end}
R.Event.lp_paid={build=function(p)
	return {code=EVENT_PAY_LPCOST,con=function(e,tp,eg,ep,ev) return is_who(p.who,tp)(ep) and ev>=p.n end}
end}
--p.result: any, 1 to 6 for a die, heads or tails for a coin (a named result says which of the two it is)
R.Event.rolled={build=function(p)
	local coin=p.result=='heads' or p.result=='tails' or p.what=='coin' and not tonumber(p.result)
	local want=coin and ({heads=COIN_HEADS,tails=COIN_TAILS})[p.result] or not coin and tonumber(p.result) or nil
	return {code=coin and EVENT_TOSS_COIN or EVENT_TOSS_DICE,con=function(e,tp,eg,ep)
		if not is_who(p.who,tp)(ep) then return false end
		if want==nil then return true end
		for _,v in ipairs({(coin and Duel.GetCoinResult or Duel.GetDiceResult)()}) do if v==want then return true end end
		return false
	end}
end}
R.Event.becomes_target={build=function(p)
	local con=about(p,function(c,tp) return c:IsControler(tp) and c:IsLocation(LOCATION_MZONE) end)
	if p.by=='attack' then return {code=EVENT_BE_BATTLE_TARGET,con=con} end
	return {code=EVENT_BECOME_TARGET,quick=true,con=con}
end}
R.Event.used_as_material={build=function(p)
	local reason=({fusion=REASON_FUSION,ritual=REASON_RITUAL})[p.summon]
	return {code=EVENT_BE_MATERIAL,delay=true,con=about(p,function(c,tp,r)
		return c:IsPreviousControler(tp) and r&(reason or REASON_FUSION|REASON_RITUAL)~=0
	end)}
end}
--The core tells only the card itself about a counter, so every AddCounter also raises this event for the field.
local COUNTER_PLACED=EVENT_CUSTOM+90019000
local add_counter=Card.AddCounter
function Card.AddCounter(c,counter,...)
	local added=add_counter(c,counter,...)
	if added then Duel.RaiseEvent(c,COUNTER_PLACED,nil,0,PLAYER_NONE,c:GetControler(),counter) end
	return added
end
R.Event.counter_placed={build=function(p)
	local placed=about(p,function(c,tp) return is_who(p.who,tp)(c:GetControler()) end)
	return {code=COUNTER_PLACED,con=function(e,tp,eg,ep,ev,...) return ev==p.counter and placed(e,tp,eg,ep,ev,...) end}
end}

--A card goes from one place (p.zone, of the player p.side) to another. A drawn card is not "added to the hand".
local MOVE_EVENT={grave=EVENT_TO_GRAVE,banish=EVENT_REMOVE,hand=EVENT_TO_HAND,deck=EVENT_TO_DECK,summon=EVENT_SPSUMMON_SUCCESS}
R.Event.card_moved={build=function(p)
	local from=L.real_loc[p.zone]
	return {code=MOVE_EVENT[p.to],delay=true,con=about(p,function(c,tp)
		return c:IsPreviousLocation(from) and is_who(p.side,tp)(c:GetPreviousControler()) and not (p.to=='hand' and c:IsReason(REASON_DRAW))
	end)}
end}
--The card of the event's own effect (re), of the player who used it.
local function about_effect(p,who)
	return function(e,tp,eg,ep,ev,re,r,rp)
		local card=re and re:GetHandler() --a relic's effect has no card
		return card~=nil and is_who(who,tp)(rp) and L.real_sel(card,p)
	end
end
R.Event.activation_negated={build=function(p)
	return {code=EVENT_CHAIN_NEGATED,codes={EVENT_CHAIN_NEGATED,EVENT_CHAIN_DISABLED},delay=true,con=about_effect(p,p.who)}
end}
R.Event.effect_activated_of={build=function(p) return {code=EVENT_CHAINING,quick=true,con=about_effect(p,p.who)} end}
R.Event.yours_destroys={build=function(p)
	if p.by=='effect' then
		local by_yours=about_effect(p,'you')
		return {code=EVENT_DESTROYED,delay=true,con=function(e,tp,eg,ep,ev,re,r,rp)
			return r&REASON_EFFECT~=0 and by_yours(e,tp,eg,ep,ev,re,r,rp) and eg:IsExists(Card.IsPreviousControler,1,nil,1-tp)
		end}
	end
	return {code=EVENT_BATTLE_DESTROYED,con=function(e,tp,eg)
		return eg:IsExists(function(c)
			local winner=c:GetReasonCard()
			return c:IsPreviousControler(1-tp) and winner~=nil and winner:IsControler(tp) and L.real_sel(winner,p)
		end,1,nil)
	end}
end}
--p.on: what the attack is on (any, direct, attack, defense, facedown).
local ATTACK_ON={
	any=function() return true end,
	direct=function(d) return d==nil end,
	attack=function(d) return d~=nil and d:IsPosition(POS_FACEUP_ATTACK) end,
	defense=function(d) return d~=nil and d:IsPosition(POS_FACEUP_DEFENSE) end,
	facedown=function(d) return d~=nil and d:IsFacedown() end}
R.Event.attack_declared_on={build=function(p)
	return {code=EVENT_ATTACK_ANNOUNCE,con=function(e,tp)
		local a=Duel.GetAttacker()
		return a~=nil and is_who(p.side,tp)(a:GetControler()) and L.real_sel(a,p) and ATTACK_ON[p.on](Duel.GetAttackTarget())
	end}
end}
R.Event.flipped_up={build=function(p)
	return {code=EVENT_FLIP,con=about(p,function(c,tp) return is_who(p.side,tp)(c:GetControler()) end)}
end}
R.Event.lp_moves={build=function(p)
	local reason=({battle=REASON_BATTLE,effect=REASON_EFFECT})[p.what]
	return {code=p.what=='gain' and EVENT_RECOVER or EVENT_DAMAGE,con=function(e,tp,eg,ep,ev,re,r)
		return is_who(p.who,tp)(ep) and ev>=p.n and (not reason or r&reason~=0)
	end}
end}
R.Event.cards_drawn={build=function(p)
	return {code=EVENT_DRAW,delay=true,con=function(e,tp,eg,ep)
		return is_who(p.who,tp)(ep) and not (p.extra and Duel.IsPhase(PHASE_DRAW))
	end}
end}

--============ 5. costs
--A cost that moves n cards the piece names. where: the place, or p.zone when nil. can: may this card go there as a
--cost; pay: does it.
local function moving_cost(where,can,pay,hint)
	local function place(p) return where or L.real_loc[p.zone] end
	local function filter(p) return names(p,can) end
	--a Spell or Trap being activated cannot pay with itself
	local function except(e,p)
		local c=e:GetHandler()
		return c and (p.other or not c:IsLocation(LOCATION_MZONE)) and c or nil
	end
	return {check=function(e,tp,p) return enough(tp,filter(p),place(p),0,p,except(e,p)) end,
		pay=function(e,tp,p)
			local g=choose(tp,filter(p),place(p),0,p,hint,except(e,p))
			if #g>0 then pay(g,tp,p) end
		end}
end
R.Cost.reveal_cards=moving_cost(LOCATION_HAND,function(c) return not c:IsPublic() end,function(g,tp)
	Duel.ConfirmCards(1-tp,g)
	Duel.ShuffleHand(tp)
end,HINTMSG_CONFIRM)
R.Cost.return_yours=moving_cost(LOCATION_ONFIELD,Card.IsAbleToHandAsCost,function(g)
	Duel.HintSelection(g)
	Duel.SendtoHand(g,nil,REASON_COST)
end,HINTMSG_RTOHAND)
R.Cost.shuffle_gy=moving_cost(LOCATION_GRAVE,Card.IsAbleToDeckAsCost,function(g)
	Duel.HintSelection(g)
	Duel.SendtoDeck(g,nil,SEQ_DECKSHUFFLE,REASON_COST)
end,HINTMSG_TODECK)
R.Cost.send_from_deck=moving_cost(LOCATION_DECK,Card.IsAbleToGraveAsCost,function(g)
	Duel.SendtoGrave(g,REASON_COST)
end,HINTMSG_TOGRAVE)
R.Cost.banished_to_gy=moving_cost(LOCATION_REMOVED,Card.IsFaceup,function(g)
	Duel.SendtoGrave(g,REASON_COST|REASON_RETURN)
end,HINTMSG_TOGRAVE)
R.Cost.banish_cards=moving_cost(LOCATION_GRAVE,Card.IsAbleToRemoveAsCost,function(g)
	Duel.Remove(g,POS_FACEUP,REASON_COST)
end,HINTMSG_REMOVE)
R.Cost.banish_from=moving_cost(nil,Card.IsAbleToRemoveAsCost,function(g)
	Duel.Remove(g,POS_FACEUP,REASON_COST)
end,HINTMSG_REMOVE)
R.Cost.send_yours=moving_cost(LOCATION_ONFIELD,Card.IsAbleToGraveAsCost,function(g)
	Duel.SendtoGrave(g,REASON_COST)
end,HINTMSG_TOGRAVE)
R.Cost.hand_to_deck=moving_cost(LOCATION_HAND,Card.IsAbleToDeckAsCost,function(g,tp,p)
	local bottom=p.to=='deckbottom'
	Duel.SendtoDeck(g,nil,bottom and SEQ_DECKBOTTOM or SEQ_DECKTOP,REASON_COST)
	if #g>1 then (bottom and Duel.SortDeckbottom or Duel.SortDecktop)(tp,tp,#g) end
end,HINTMSG_TODECK)
R.Cost.yours_to_defense=moving_cost(LOCATION_MZONE,function(c) return c:IsAttackPos() and c:IsCanChangePosition() end,function(g)
	Duel.HintSelection(g)
	Duel.ChangePosition(g,POS_FACEUP_DEFENSE)
end,HINTMSG_POSCHANGE)

--============ 6. actions
--How many monsters (at most `most`) your Monster Zones can take.
local function room(tp,most)
	local count=0
	while count<most and L.ss_room(tp,count+1) do count=count+1 end
	return count
end
--Where excavated or picked cards can go: p.get is hand or summon.
local function can_get(e,tp,p)
	if p.get=='summon' then
		if Duel.GetLocationCount(tp,LOCATION_MZONE)<=0 then return function() return false end end
		return function(c) return c:IsMonster() and c:IsCanBeSpecialSummoned(e,0,tp,false,false) end
	end
	return Card.IsAbleToHand
end
local function get(tp,g,p)
	Duel.DisableShuffleCheck()
	if p.get=='summon' then return Duel.SpecialSummon(g,0,tp,tp,false,false,POS_FACEUP) end
	local done=Duel.SendtoHand(g,nil,REASON_EFFECT)
	Duel.ConfirmCards(1-tp,g)
	Duel.ShuffleHand(tp)
	return done
end
--The excavated cards that stay: to the bottom in any order, shuffled into the Deck, or sent to the GY.
local function put_rest(tp,g,where)
	if where=='shuffle' or #g==0 then Duel.ShuffleDeck(tp) return end
	Duel.DisableShuffleCheck()
	if where=='grave' then Duel.SendtoGrave(g,REASON_EFFECT|REASON_EXCAVATE) return end
	Duel.MoveToDeckBottom(g)
	Duel.SortDeckbottom(tp,tp,#g)
end
local function has_deck(n) return function(e,tp,eg,ep,ev,re,r,rp,p) return Duel.GetFieldGroupCount(tp,LOCATION_DECK,0)>=(n and n(p) or 1) end end
--You look at the opponent's whole hand and choose what they discard (Confiscation, but discarded by the effect).
R.Act.discard_from_opp_hand={cat=CATEGORY_HANDES,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return Duel.GetFieldGroupCount(tp,0,LOCATION_HAND)>0 end,
	prep=function(e,tp,eg,ep,ev,re,r,rp,p) Duel.SetOperationInfo(0,CATEGORY_HANDES,nil,0,1-tp,p.n) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local hand=Duel.GetFieldGroup(tp,0,LOCATION_HAND)
		if #hand==0 then return 0 end
		Duel.ConfirmCards(tp,hand)
		local fits=names(p,function(c) return c:IsDiscardable(REASON_EFFECT) end)
		local g=choose(tp,fits,0,LOCATION_HAND,p,HINTMSG_DISCARD)
		local done=#g>0 and Duel.SendtoGrave(g,REASON_EFFECT|REASON_DISCARD) or 0
		Duel.ShuffleHand(1-tp)
		return done
	end}
R.Act.excavate_cards={cat=CATEGORY_TOHAND+CATEGORY_SPECIAL_SUMMON,check=has_deck(function(p) return p.dig end),
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local dug=math.min(p.dig,Duel.GetFieldGroupCount(tp,LOCATION_DECK,0))
		if dug==0 then return 0 end
		Duel.ConfirmDecktop(tp,dug)
		local g=Duel.GetDecktopGroup(tp,dug)
		local fit=g:Filter(names(p,can_get(e,tp,p)),nil)
		local most=math.min(p.n,#fit)
		if p.get=='summon' then most=math.min(most,room(tp,p.n)) end
		local got=0
		if most>0 then
			Duel.Hint(HINT_SELECTMSG,tp,p.get=='summon' and HINTMSG_SPSUMMON or HINTMSG_ATOHAND)
			local pick=fit:Select(tp,0,most,nil)
			if #pick>0 then g:Sub(pick) got=get(tp,pick,p) end
		end
		put_rest(tp,g,p.rest)
		return got
	end}
--How many cards from the top reach the first one that passes f, and that card.
local function dig_to(tp,f)
	local size=Duel.GetFieldGroupCount(tp,LOCATION_DECK,0)
	local g=Duel.GetMatchingGroup(f,tp,LOCATION_DECK,0,nil)
	if #g==0 then return size,nil end
	local tc=g:GetMaxGroup(Card.GetSequence):GetFirst()
	return size-tc:GetSequence(),tc
end
R.Act.excavate_until={cat=CATEGORY_TOHAND+CATEGORY_SPECIAL_SUMMON,check=has_deck(),
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local count,tc=dig_to(tp,names(p))
		if count==0 then return 0 end
		Duel.ConfirmDecktop(tp,count)
		local g=Duel.GetDecktopGroup(tp,count)
		local got=0
		if tc and can_get(e,tp,p)(tc) then g:RemoveCard(tc) got=get(tp,Group.FromCards(tc),p) end
		put_rest(tp,g,p.rest)
		return got
	end}
R.Act.mill_until={cat=CATEGORY_DECKDES,
	check=function(e,tp) return Duel.IsPlayerCanDiscardDeck(tp,1) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p) return Duel.DiscardDeck(tp,(dig_to(tp,names(p))),REASON_EFFECT) end}
R.Act.draw_per_card={cat=CATEGORY_DRAW,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		return Duel.IsPlayerCanDraw(tp,1) and #L.real_group(tp,p)>0
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local count=math.min(p.n,#L.real_group(tp,p))
		return count>0 and Duel.Draw(tp,count,REASON_EFFECT) or 0
	end}
R.Act.set_spell_traps={cat=0,
	filter=function(p) return names(p,function(c) return c:IsSpellTrap() and c:IsSSetable() and free(c) end) end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return enough(tp,R.Act.set_spell_traps.filter(p),L.real_locs(p),0,p) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local g=choose(tp,R.Act.set_spell_traps.filter(p),L.real_locs(p),0,p,HINTMSG_SET)
		if #g==0 or Duel.SSet(tp,g)==0 then return 0 end
		if p.this_turn then
			for tc in g:Iter() do
				mark(e,tc,tc:IsTrap() and EFFECT_TRAP_ACT_IN_SET_TURN or EFFECT_QP_ACT_IN_SET_TURN,nil,RESET_EVENT|RESETS_STANDARD)
			end
		end
		return #g
	end}
R.Act.place_faceup={cat=0,
	filter=function(tp,p)
		return names(p,function(c)
			if not c:IsSpellTrap() or c:IsForbidden() or not free(c) or not c:CheckUniqueOnField(tp) then return false end
			return c:IsType(TYPE_FIELD) or c:IsType(TYPE_CONTINUOUS) and Duel.GetLocationCount(tp,LOCATION_SZONE)>0
		end)
	end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		return Duel.IsExistingMatchingCard(R.Act.place_faceup.filter(tp,p),tp,L.real_locs(p),0,1,e:GetHandler())
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local tc=choose(tp,R.Act.place_faceup.filter(tp,p),L.real_locs(p),0,{n=1},HINTMSG_TOFIELD,e:GetHandler()):GetFirst()
		if not tc then return 0 end
		local field=tc:IsType(TYPE_FIELD)
		if field then
			local old=Duel.GetFieldCard(tp,LOCATION_FZONE,0)
			if old then Duel.SendtoGrave(old,REASON_RULE) Duel.BreakEffect() end
		end
		return Duel.MoveToField(tc,tp,tp,field and LOCATION_FZONE or LOCATION_SZONE,POS_FACEUP,true) and 1 or 0
	end}
--Places a monster in your Spell & Trap Zone, where it is a Continuous Spell until it leaves. p.zone "self": this card.
R.Act.place_as_spell={cat=0,
	filter=function(p) return names(p,function(c) return c:IsMonster() and not c:IsForbidden() and not c:IsType(TYPE_TOKEN) and free(c) end) end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		if Duel.GetLocationCount(tp,LOCATION_SZONE)<=0 then return false end
		if p.zone=='self' then return not e:GetHandler():IsForbidden() end
		return enough(tp,R.Act.place_as_spell.filter(p),L.real_locs(p),0,{n=1})
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		if Duel.GetLocationCount(tp,LOCATION_SZONE)<=0 then return 0 end
		local tc
		if p.zone=='self' then tc=e:GetHandler():IsRelateToEffect(e) and e:GetHandler() or nil
		else tc=choose(tp,R.Act.place_as_spell.filter(p),L.real_locs(p),0,{n=1},HINTMSG_TOFIELD):GetFirst() end
		if not tc or not Duel.MoveToField(tc,tp,tp,LOCATION_SZONE,POS_FACEUP,true) then return 0 end
		mark(e,tc,EFFECT_CHANGE_TYPE,TYPE_SPELL|TYPE_CONTINUOUS,RESET_EVENT|(RESETS_STANDARD&~RESET_TURN_SET))
		return 1
	end}
local function sum_ok(p)
	return function(sg)
		local sum=sg:GetSum(Card.GetLevel)
		if p.how=='exact' then return sum==p.total,sum>p.total end
		return sum<=p.total,sum>p.total
	end
end
R.Act.summon_total_level={cat=CATEGORY_SPECIAL_SUMMON,
	group=function(e,tp,p)
		return Duel.GetMatchingGroup(names(p,function(c)
			return c:IsMonster() and c:HasLevel() and c:IsLevelBelow(p.total) and free(c) and c:IsCanBeSpecialSummoned(e,0,tp,false,false)
		end),tp,L.ss_loc(p),0,nil)
	end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		local free_zones=room(tp,p.total)
		return free_zones>0 and aux.SelectUnselectGroup(R.Act.summon_total_level.group(e,tp,p),e,tp,1,free_zones,sum_ok(p),0)
	end,
	prep=function(e,tp,eg,ep,ev,re,r,rp,p) Duel.SetOperationInfo(0,CATEGORY_SPECIAL_SUMMON,nil,1,tp,L.ss_loc(p)) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local free_zones=room(tp,p.total)
		if free_zones<=0 then return 0 end
		local g=aux.SelectUnselectGroup(R.Act.summon_total_level.group(e,tp,p),e,tp,1,free_zones,sum_ok(p),1,tp,HINTMSG_SPSUMMON,sum_ok(p))
		return #g>0 and Duel.SpecialSummon(g,0,tp,tp,false,false,POS_FACEUP) or 0
	end}
--A Ritual Summon by an effect: proc_ritual.lua does it, with GY monsters as banished Tributes when p.how says so.
local function ritual(p)
	local args={filter=names(p),lvtype=RITPROC_GREATER,location=L.ss_loc(p)}
	if p.how=='banish_gy' then
		args.extrafil=function(e,tp)
			return Duel.GetMatchingGroup(function(c) return c:IsMonster() and c:HasLevel() and c:IsAbleToRemove() and free(c) end,tp,LOCATION_GRAVE,0,nil)
		end
	end
	return args
end
R.Act.ritual_summon_by_effect={cat=CATEGORY_SPECIAL_SUMMON,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return Ritual.Target(ritual(p))(e,tp,eg,ep,ev,re,r,rp,0) end,
	prep=function(e,tp,eg,ep,ev,re,r,rp,p) Ritual.Target(ritual(p))(e,tp,eg,ep,ev,re,r,rp,1) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p) Ritual.Operation(ritual(p))(e,tp,eg,ep,ev,re,r,rp) end}
R.Act.extra_normal_summon_of={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	turn_rule(e,tp,EFFECT_EXTRA_SUMMON_COUNT,function(e1)
		e1:SetTargetRange(LOCATION_HAND|LOCATION_MZONE,0)
		e1:SetTarget(function(_,c) return L.real_sel(c,p) end)
	end)
end}
R.Act.only_summon_these={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	turn_rule(e,tp,EFFECT_CANNOT_SPECIAL_SUMMON,function(e1)
		e1:SetProperty(EFFECT_FLAG_PLAYER_TARGET)
		e1:SetTargetRange(1,0)
		e1:SetTarget(function(_,c) return not L.real_sel(c,p) end)
	end)
end}
--Equips ec to tc and lets only tc hold it.
local function equip(e,tp,ec,tc)
	if not Duel.Equip(tp,ec,tc) then return false end
	local e1=Effect.CreateEffect(e:GetHandler())
	e1:SetType(EFFECT_TYPE_SINGLE)
	e1:SetCode(EFFECT_EQUIP_LIMIT)
	e1:SetProperty(EFFECT_FLAG_CANNOT_DISABLE)
	e1:SetValue(function(_,c) return c==tc end)
	e1:SetReset(RESET_EVENT|RESETS_STANDARD)
	ec:RegisterEffect(e1)
	return true
end
--An action on 1 target: filter(c,e,tp,p) and op(tc,e,tp,p); the piece's zone and side say where it can be.
local function on_target(a)
	a.target=true
	a.locs=L.real_locs
	a.cat=a.cat or 0
	a.hint=a.hint or HINTMSG_TARGET
	local fits,op=a.filter,a.op
	a.filter=function(c,e,tp,p) return L.real_sel(c,p) and (not fits or fits(c,e,tp,p)) end
	a.check=function(e,tp,eg,ep,ev,re,r,rp,p)
		local l1,l2=L.real_locs(p)
		return Duel.IsExistingTarget(a.filter,tp,l1,l2,1,nil,e,tp,p)
	end
	a.prep=function(e,tp,eg,ep,ev,re,r,rp,p)
		local l1,l2=L.real_locs(p)
		Duel.Hint(HINT_SELECTMSG,tp,a.hint)
		local g=Duel.SelectTarget(tp,a.filter,tp,l1,l2,1,1,nil,e,tp,p)
		if a.cat~=0 then Duel.SetOperationInfo(0,a.cat,g,1,0,0) end
	end
	a.op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local tc=Duel.GetFirstTarget()
		if not tc or not tc:IsRelateToEffect(e) then return 0 end
		return op(tc,e,tp,p) or 1
	end
	return a
end
--What a monster can be equipped with: the piece's cards that can go to it.
local function equip_source(tp,tc,p,test)
	local l1,l2=L.real_locs(p)
	return Duel.GetMatchingGroup(names(p,function(c) return c~=tc and free(c) and not c:IsForbidden() and test(c) end),tp,l1,l2,nil)
end
local function equip_action(fits,after)
	local a
	a={cat=CATEGORY_EQUIP,target=true,hint=HINTMSG_FACEUP,
		locs=function() return LOCATION_MZONE,0 end,
		filter=function(tc,e,tp,p)
			return tc:IsFaceup() and tc:IsControler(tp) and equip_source(tp,tc,p,function(c) return fits(c,tc,tp) end):GetCount()>0
		end,
		check=function(e,tp,eg,ep,ev,re,r,rp,p)
			return Duel.GetLocationCount(tp,LOCATION_SZONE)>0 and Duel.IsExistingTarget(a.filter,tp,LOCATION_MZONE,0,1,nil,e,tp,p)
		end,
		prep=function(e,tp,eg,ep,ev,re,r,rp,p)
			Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_FACEUP)
			Duel.SelectTarget(tp,a.filter,tp,LOCATION_MZONE,0,1,1,nil,e,tp,p)
		end,
		op=function(e,tp,eg,ep,ev,re,r,rp,p)
			local tc=Duel.GetFirstTarget()
			if not tc or not tc:IsRelateToEffect(e) or tc:IsFacedown() or Duel.GetLocationCount(tp,LOCATION_SZONE)<=0 then return 0 end
			local g=equip_source(tp,tc,p,function(c) return fits(c,tc,tp) end)
			if #g==0 then return 0 end
			Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_EQUIP)
			local ec=g:Select(tp,1,1,nil):GetFirst()
			return after(e,tp,ec,tc,p) and 1 or 0
		end}
	return a
end
R.Act.equip_spell_from=equip_action(function(c,tc,tp) return c:IsType(TYPE_EQUIP) and c:CheckEquipTarget(tc) and c:CheckUniqueOnField(tp) end,
	function(e,tp,ec,tc) return Duel.Equip(tp,ec,tc) end)
R.Act.equip_monster_from=equip_action(function(c,tc,tp)
		return c:IsMonster() and (c:IsControler(tp) or c:IsAbleToChangeControler()) and not c:IsType(TYPE_TOKEN)
	end,
	function(e,tp,ec,tc,p)
		--its ATK is read before it stops being a monster
		local atk=p.gain=='its_atk' and math.max(ec:IsLocation(LOCATION_MZONE) and ec:GetAttack() or ec:GetBaseAttack(),0) or p.amount
		if not equip(e,tp,ec,tc) then return false end
		local e1=Effect.CreateEffect(ec)
		e1:SetType(EFFECT_TYPE_EQUIP)
		e1:SetCode(EFFECT_UPDATE_ATTACK)
		e1:SetValue(atk)
		e1:SetReset(RESET_EVENT|RESETS_STANDARD)
		ec:RegisterEffect(e1)
		return true
	end)

--============ 7. changes to a target, or to every monster the piece names
local function has_level(c) return c:IsFaceup() and c:HasLevel() end
--The Level it gets: set to, or raised or lowered by, p.amount; never under 1.
local function change_level(tc,e,tp,p)
	local lv=p.mode=='set' and p.amount or tc:GetLevel()+(p.mode=='minus' and -p.amount or p.amount)
	mark(e,tc,EFFECT_CHANGE_LEVEL,math.max(1,lv),L.lasting(p,nil,tp))
end
R.Act.target_level=on_target{hint=HINTMSG_FACEUP,filter=has_level,op=change_level}
R.Act.all_levels={cat=0,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return L.real_group(tp,p):IsExists(has_level,1,nil) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local g=L.real_group(tp,p):Filter(has_level,nil)
		for tc in g:Iter() do change_level(tc,e,tp,p) end
		return #g
	end}
local function faceup(c) return c:IsFaceup() end
R.Act.target_attribute=on_target{hint=HINTMSG_FACEUP,filter=faceup,op=function(tc,e,tp,p)
	if tc:IsFacedown() then return 0 end
	local value=p.new_attr
	if value==0 then
		Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_ATTRIBUTE)
		value=Duel.AnnounceAttribute(tp,1,ATTRIBUTE_ALL&~tc:GetAttribute())
	end
	mark(e,tc,EFFECT_CHANGE_ATTRIBUTE,value,L.lasting(p,nil,tp))
end}
R.Act.target_type=on_target{hint=HINTMSG_FACEUP,filter=faceup,op=function(tc,e,tp,p)
	if tc:IsFacedown() then return 0 end
	local value=p.new_race
	if value==0 then
		Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_RACE)
		value=Duel.AnnounceRace(tp,1,RACE_ALL&~tc:GetRace())
	end
	mark(e,tc,EFFECT_CHANGE_RACE,value,L.lasting(p,nil,tp))
end}
R.Act.target_name=on_target{hint=HINTMSG_FACEUP,filter=faceup,op=function(tc,e,tp,p)
	if tc:IsFacedown() then return 0 end
	mark(e,tc,EFFECT_CHANGE_CODE,p.new_code,L.lasting(p,nil,tp))
end}
local function negate_card(tc,e,tp,p)
	Duel.NegateRelatedChain(tc,RESET_TURN_SET)
	mark(e,tc,EFFECT_DISABLE,nil,L.lasting(p,nil,tp))
	mark(e,tc,EFFECT_DISABLE_EFFECT,RESET_TURN_SET,L.lasting(p,nil,tp))
	if tc:IsType(TYPE_TRAPMONSTER) then mark(e,tc,EFFECT_DISABLE_TRAPMONSTER,nil,L.lasting(p,nil,tp)) end
end
R.Act.target_negate=on_target{cat=CATEGORY_DISABLE,hint=HINTMSG_NEGATE,
	filter=function(c) return c:IsNegatable() end,
	op=function(tc,e,tp,p)
		if tc:IsFacedown() or tc:IsDisabled() then return 0 end
		negate_card(tc,e,tp,p)
	end}
R.Act.target_protect=on_target{op=function(tc,e,tp,p)
	if p.from~='effects' then mark(e,tc,EFFECT_INDESTRUCTABLE_BATTLE,1,L.lasting(p,nil,tp)) end
	if p.from~='battle' then mark(e,tc,EFFECT_INDESTRUCTABLE_EFFECT,1,L.lasting(p,nil,tp)) end
end}
R.Act.target_unaffected=on_target{hint=HINTMSG_FACEUP,filter=faceup,op=function(tc,e,tp,p)
	local owner=tp
	mark(e,tc,EFFECT_IMMUNE_EFFECT,function(own,te)
		if p.from=='opp' then return te:GetOwnerPlayer()~=owner end
		return te:GetOwner()~=own:GetHandler() and te:GetOwner()~=own:GetOwner()
	end,L.lasting(p,nil,tp))
end}
local function can_shift(c) return c:GetSequence()<5 and Duel.GetLocationCount(c:GetControler(),LOCATION_MZONE,PLAYER_NONE,0)>0 end
R.Act.target_move_zone=on_target{filter=can_shift,op=function(tc,e,tp)
	if not can_shift(tc) then return 0 end
	local own=tc:IsControler(tp)
	Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_TOZONE)
	local zone=Duel.SelectDisableField(tp,1,own and LOCATION_MZONE or 0,own and 0 or LOCATION_MZONE,0)
	if not own then zone=zone>>16 end
	Duel.MoveSequence(tc,math.floor(math.log(zone,2)+0.5))
end}
--Every other card in a card's column that p.to can move.
local function in_column(c,p) return c:GetColumnGroup():Filter(L.real_can_move,nil,p) end
R.Act.column_of_this={cat=0,catf=function(p) return L.move_cat[p.to] or 0 end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) local c=e:GetHandler() return c:IsOnField() and #in_column(c,p)>0 end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local c=e:GetHandler()
		return c:IsOnField() and L.real_move(in_column(c,p),p) or 0
	end}
R.Act.column_of_target=on_target{filter=function(c,e,tp,p) return #in_column(c,p)>0 end,
	op=function(tc,e,tp,p) return L.real_move(in_column(tc,p),p) end}
R.Act.column_of_target.catf=function(p) return L.move_cat[p.to] or 0 end

--Counters: a card that has no use for them needs a permit first, as Card.EnableCounterPermit gives.
local function add_counters(e,tc,p)
	if not tc:IsCanAddCounter(p.counter,p.n) then
		local permit=Effect.CreateEffect(e:GetHandler())
		permit:SetType(EFFECT_TYPE_SINGLE)
		permit:SetCode(EFFECT_COUNTER_PERMIT+p.counter)
		permit:SetProperty(EFFECT_FLAG_CANNOT_DISABLE)
		permit:SetValue(LOCATION_ONFIELD)
		permit:SetReset(RESET_EVENT|RESETS_STANDARD)
		tc:RegisterEffect(permit)
	end
	return tc:AddCounter(p.counter,p.n) and 1 or 0
end
R.Act.counters_on_this={cat=CATEGORY_COUNTER,check=function(e) return e:GetHandler():IsFaceup() end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local c=e:GetHandler()
		return c:IsRelateToEffect(e) and c:IsFaceup() and add_counters(e,c,p) or 0
	end}
R.Act.counters_on_target=on_target{cat=CATEGORY_COUNTER,hint=HINTMSG_FACEUP,filter=faceup,op=function(tc,e,tp,p)
	return tc:IsFaceup() and add_counters(e,tc,p) or 0
end}
R.Act.counters_on_all={cat=CATEGORY_COUNTER,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return L.real_group(tp,p):IsExists(faceup,1,nil) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local done=0
		for tc in L.real_group(tp,p):Filter(faceup,nil):Iter() do done=done+add_counters(e,tc,p) end
		return done
	end}
--Counters removed from this card, or from anywhere on your side of the field.
local function has_counters(e,tp,p,n,reason)
	if p.on=='this' then return e:GetHandler():IsCanRemoveCounter(tp,p.counter,n,reason) end
	return Duel.IsCanRemoveCounter(tp,1,0,p.counter,n,reason)
end
local function take_counters(e,tp,p,n,reason)
	if p.on=='this' then return e:GetHandler():RemoveCounter(tp,p.counter,n,reason) end
	return Duel.RemoveCounter(tp,1,0,p.counter,n,reason)
end
R.Cost.remove_counters_cost={check=function(e,tp,p) return has_counters(e,tp,p,p.n,REASON_COST) end,
	pay=function(e,tp,p) take_counters(e,tp,p,p.n,REASON_COST) end}
R.Act.remove_counters={cat=CATEGORY_COUNTER,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return has_counters(e,tp,p,1,REASON_EFFECT) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local most=0
		while most<p.n and has_counters(e,tp,p,most+1,REASON_EFFECT) do most=most+1 end
		if most==0 then return 0 end
		local count=most
		if most>1 then
			local numbers={}
			for i=1,most do numbers[i]=i end
			count=Duel.AnnounceNumber(tp,table.unpack(numbers))
		end
		take_counters(e,tp,p,count,REASON_EFFECT)
		return count
	end}

--============ 6b. actions with more settings (user, Dec 31 2026)
--The phases a player can skip: the effect that skips it, and the phase itself.
local SKIP={draw={EFFECT_SKIP_DP,PHASE_DRAW},standby={EFFECT_SKIP_SP,PHASE_STANDBY},main1={EFFECT_SKIP_M1,PHASE_MAIN1},
	battle={EFFECT_SKIP_BP,PHASE_BATTLE_START},main2={EFFECT_SKIP_M2,PHASE_MAIN2}}
R.Act.skip_phases={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	local player=p.who=='opp' and 1-tp or tp
	local code,phase=table.unpack(SKIP[p.phase])
	--counted by the ends of that player's turns; a phase that already began this turn is not the "next" one
	local turns=p.n+(Duel.IsTurnPlayer(player) and Duel.GetCurrentPhase()>=phase and 1 or 0)
	local e1=Effect.CreateEffect(e:GetHandler())
	e1:SetType(EFFECT_TYPE_FIELD)
	e1:SetProperty(EFFECT_FLAG_PLAYER_TARGET)
	e1:SetCode(code)
	e1:SetTargetRange(1,0)
	e1:SetReset(RESET_PHASE|PHASE_END|RESET_SELF_TURN,turns)
	Duel.RegisterEffect(e1,player)
end}
--A Trap Monster with stats of its own.
local SS_POSITION={attack=POS_FACEUP_ATTACK,defense=POS_FACEUP_DEFENSE,facedown=POS_FACEDOWN_DEFENSE}
local function ss_position(p) return SS_POSITION[p.position] or POS_FACEUP end
local function trap_monster_type(p) return p.mon_kind=='effect' and TYPE_EFFECT or TYPE_NORMAL end
local function can_be_trap_monster(c,tp,p)
	return Duel.GetLocationCount(tp,LOCATION_MZONE)>0 and Duel.IsPlayerCanSpecialSummonMonster(tp,c:GetCode(),0,
		TYPE_MONSTER|trap_monster_type(p),p.atk,p.def,p.level,p.mon_race,p.mon_attr,ss_position(p))
end
R.Act.trap_monster_custom={cat=CATEGORY_SPECIAL_SUMMON,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return can_be_trap_monster(e:GetHandler(),tp,p) end,
	prep=function(e) Duel.SetOperationInfo(0,CATEGORY_SPECIAL_SUMMON,e:GetHandler(),1,0,0) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local c=e:GetHandler()
		if not c:IsRelateToEffect(e) or not can_be_trap_monster(c,tp,p) then return 0 end
		c:AddMonsterAttribute(trap_monster_type(p)|TYPE_TRAP,p.mon_attr,p.mon_race,p.level,p.atk,p.def)
		Duel.SpecialSummonStep(c,0,tp,tp,true,false,ss_position(p))
		c:AddMonsterAttributeComplete()
		return Duel.SpecialSummonComplete()
	end}
--p.mode plus, minus or set; p.stat ATK, DEF or both.
local function change_stats(tc,e,tp,p)
	local set=p.mode=='set'
	local value=p.mode=='minus' and -p.amount or p.amount
	if p.stat~='DEF' then mark(e,tc,set and EFFECT_SET_ATTACK_FINAL or EFFECT_UPDATE_ATTACK,value,L.lasting(p,nil,tp)) end
	if p.stat~='ATK' then mark(e,tc,set and EFFECT_SET_DEFENSE_FINAL or EFFECT_UPDATE_DEFENSE,value,L.lasting(p,nil,tp)) end
end
R.Act.stats_of_chosen={cat=CATEGORY_ATKCHANGE,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return L.real_group(tp,p):IsExists(faceup,1,nil) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local l1,l2=L.real_locs(p)
		local g=choose(tp,names(p,faceup),l1,l2,{n=p.n,up_to=true},HINTMSG_FACEUP)
		Duel.HintSelection(g)
		for tc in g:Iter() do change_stats(tc,e,tp,p) end
		return #g
	end}
R.Act.target_attacks=on_target{hint=HINTMSG_FACEUP,filter=faceup,op=function(tc,e,tp,p)
	if tc:IsFacedown() then return 0 end
	mark(e,tc,EFFECT_EXTRA_ATTACK,p.n-1,L.lasting(p,nil,tp))
end}
local CANNOT={attack={EFFECT_CANNOT_ATTACK},position={EFFECT_CANNOT_CHANGE_POSITION},
	tribute={EFFECT_UNRELEASABLE_SUM,EFFECT_UNRELEASABLE_NONSUM},effects={EFFECT_CANNOT_TRIGGER}}
R.Act.target_cannot=on_target{hint=HINTMSG_FACEUP,filter=faceup,op=function(tc,e,tp,p)
	if tc:IsFacedown() then return 0 end
	for _,code in ipairs(CANNOT[p.what]) do mark(e,tc,code,1,L.lasting(p,nil,tp)) end
end}
--Special Summons N chosen monsters. free_rules: their Summoning conditions are ignored; player(tp): whose field.
local function summon_chosen(free_rules,player)
	local function fits(e,tp,p)
		return names(p,function(c)
			return c:IsMonster() and free(c) and c:IsCanBeSpecialSummoned(e,0,tp,free_rules,false,ss_position(p),player(tp))
		end)
	end
	local function has_room(tp,n)
		if player(tp)==tp then return L.ss_room(tp,n) end
		return Duel.GetLocationCount(1-tp,LOCATION_MZONE,tp)>=n
	end
	return {cat=CATEGORY_SPECIAL_SUMMON,
		check=function(e,tp,eg,ep,ev,re,r,rp,p)
			return has_room(tp,p.n) and enough(tp,fits(e,tp,p),L.ss_loc(p),0,p)
		end,
		prep=function(e,tp,eg,ep,ev,re,r,rp,p) Duel.SetOperationInfo(0,CATEGORY_SPECIAL_SUMMON,nil,p.n,tp,L.ss_loc(p)) end,
		op=function(e,tp,eg,ep,ev,re,r,rp,p)
			if not has_room(tp,p.n) then return 0 end
			local g=choose(tp,fits(e,tp,p),L.ss_loc(p),0,p,HINTMSG_SPSUMMON)
			return #g>0 and Duel.SpecialSummon(g,0,tp,player(tp),free_rules,false,ss_position(p)) or 0
		end}
end
R.Act.summon_to_opponent=summon_chosen(false,function(tp) return 1-tp end)
R.Act.summon_ignoring=summon_chosen(true,function(tp) return tp end)
local function whose(p,tp) return p.who=='opp' and 1-tp or tp end
R.Act.reorder_deck_top={cat=0,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return Duel.GetFieldGroupCount(whose(p,tp),LOCATION_DECK,0)>1 end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local count=math.min(p.n,Duel.GetFieldGroupCount(whose(p,tp),LOCATION_DECK,0))
		if count>0 then Duel.SortDecktop(tp,whose(p,tp),count) end
		return count
	end}
R.Act.lp_becomes={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p) Duel.SetLP(whose(p,tp),p.n) end}
R.Act.lp_per_card={cat=0,catf=function(p) return p.what=='gain' and CATEGORY_RECOVER or CATEGORY_DAMAGE end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return #L.real_group(tp,p)>0 end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local total=#L.real_group(tp,p)*p.n
		if total==0 then return 0 end
		if p.what=='gain' then return Duel.Recover(tp,total,REASON_EFFECT) end
		return Duel.Damage(1-tp,total,REASON_EFFECT)
	end}
R.Act.banish_deck_top={cat=CATEGORY_REMOVE,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		local g=Duel.GetDecktopGroup(whose(p,tp),p.n)
		return #g==p.n and g:IsExists(Card.IsAbleToRemove,p.n,nil,tp)
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local g=Duel.GetDecktopGroup(whose(p,tp),p.n)
		if #g==0 then return 0 end
		Duel.DisableShuffleCheck()
		return Duel.Remove(g,POS_FACEUP,REASON_EFFECT)
	end}
local function mentions(p)
	return names(p,function(c) return c:ListsCode(p.card_code) and c:IsAbleToHand() and free(c) end)
end
R.Act.search_mentioning={cat=CATEGORY_TOHAND+CATEGORY_SEARCH,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return enough(tp,mentions(p),L.real_locs(p),0,{n=1}) end,
	prep=function(e,tp,eg,ep,ev,re,r,rp,p) Duel.SetOperationInfo(0,CATEGORY_TOHAND,nil,1,tp,(L.real_locs(p))) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local g=choose(tp,mentions(p),L.real_locs(p),0,{n=1},HINTMSG_ATOHAND)
		if #g==0 then return 0 end
		local done=Duel.SendtoHand(g,nil,REASON_EFFECT)
		Duel.ConfirmCards(1-tp,g)
		return done
	end}

--============ 8. blocks that hold other blocks
local function states_hold(list,e,tp)
	for _,p in ipairs(list or {}) do
		local f=R.State[p.k]
		if f and not f(e,tp,p) then return false end
	end
	return true
end
local function can_pay(list,e,tp)
	for _,p in ipairs(list or {}) do if not R.Cost[p.k].check(e,tp,p) then return false end end
	return true
end
local function pay(list,e,tp) for _,p in ipairs(list or {}) do R.Cost[p.k].pay(e,tp,p) end end
--Whether held actions can happen: the first one and those that target, as target() asks of a whole effect.
local function can_do(list,e,tp,eg,ep,ev,re,r,rp)
	for i,p in ipairs(list or {}) do
		local a=R.Act[p.k]
		if a.check and (i==1 or a.target) and not a.check(e,tp,eg,ep,ev,re,r,rp,p) then return false end
	end
	return true
end
local function holds_target(list)
	for _,p in ipairs(list or {}) do
		local a=R.Act[p.k]
		if a.target and not a.notarget or a.holds_target and a.holds_target(p) then return true end
	end
	return false
end
local function category(list)
	local cat=0
	for _,p in ipairs(list or {}) do local a=R.Act[p.k] cat=cat|(a.catf and a.catf(p) or a.cat or 0) end
	return cat
end
--A held action that would target picks its card as it resolves instead: the effect did not target it.
local function pick_now(a,p,e,tp)
	local l1,l2=a.loc1,a.loc2
	if a.locs then l1,l2=a.locs(p) end
	Duel.Hint(HINT_SELECTMSG,tp,a.hint or HINTMSG_TARGET)
	local g=Duel.SelectMatchingCard(tp,function(c) return a.filter(c,e,tp,p) end,tp,l1 or 0,l2 or 0,1,a.multi and p.n or 1,nil)
	if #g==0 then return nil end
	Duel.HintSelection(g)
	local list={}
	for tc in g:Iter() do
		tc:CreateEffectRelation(e)
		list[#list+1]=tc
	end
	return list
end
--Runs held actions in order, as operation() runs an effect's. targets[p]: the cards an action targeted on activation.
local function run(list,targets,e,tp,eg,ep,ev,re,r,rp)
	local rand={slot='s_normal',conds={},costs={},acts=list or {},limits={},others={}}
	local last
	for i,p in ipairs(list or {}) do
		if p.link=='if_done' and (last==0 or last==false) then return last end
		if i>1 then Duel.BreakEffect() end
		local a=R.Act[p.k]
		local cards=targets and targets[p]
		local possible=true
		if not cards and a.target and not a.notarget then
			cards=pick_now(a,p,e,tp)
			possible=cards~=nil
		elseif not targets and a.prep then
			possible=not a.check or a.check(e,tp,eg,ep,ev,re,r,rp,p)
			if possible then a.prep(e,tp,eg,ep,ev,re,r,rp,p) end
		end
		if possible then
			last=L.with_targets(cards,function() return a.op(e,tp,eg,ep,ev,re,r,rp,p,1,rand) end)
		else last=0 end
		if last==R.STOP then return last end
	end
	return last
end
R.Act.do_if={cat=0,catf=function(p) return category(p.acts)|category(p.else_acts) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		return run(states_hold(p.conds,e,tp) and p.acts or p.else_acts,nil,e,tp,eg,ep,ev,re,r,rp)
	end}
R.Act.do_after_paying={cat=0,catf=function(p) return category(p.acts) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		if not can_pay(p.costs,e,tp) or not can_do(p.acts,e,tp,eg,ep,ev,re,r,rp) or not Duel.SelectYesNo(tp,ASK_USE) then return 0 end
		pay(p.costs,e,tp)
		return run(p.acts,nil,e,tp,eg,ep,ev,re,r,rp)
	end}
--When do_later runs its actions: the phase, and whose turn (nil: any turn's). `next`: not in the phase it is made in.
--your_standby is what mods made before Jan 2 2027 saved: it can be the Standby Phase it is made in, and stays so for them.
local LATER={end_phase={code=EVENT_PHASE+PHASE_END},
	your_next_standby={code=EVENT_PHASE+PHASE_STANDBY,player=function(tp) return tp end,next=true},
	your_standby={code=EVENT_PHASE+PHASE_STANDBY,player=function(tp) return tp end},
	opp_turn={code=EVENT_PHASE_START+PHASE_DRAW,player=function(tp) return 1-tp end},
	your_turn={code=EVENT_PHASE_START+PHASE_DRAW,player=function(tp) return tp end,next=true},
	next_standby={code=EVENT_PHASE+PHASE_STANDBY,next=true},
	opp_standby={code=EVENT_PHASE+PHASE_STANDBY,player=function(tp) return 1-tp end,next=true},
	your_end={code=EVENT_PHASE+PHASE_END,player=function(tp) return tp end,next=true},
	opp_end={code=EVENT_PHASE+PHASE_END,player=function(tp) return 1-tp end,next=true},
	your_nth_end={code=EVENT_PHASE+PHASE_END,player=function(tp) return tp end,next=true,counted=true},
	opp_nth_end={code=EVENT_PHASE+PHASE_END,player=function(tp) return 1-tp end,next=true,counted=true},
	turns_later={code=EVENT_PHASE+PHASE_END}}
--Lets a later action move "this card" (Special Summon it from the GY): only while it stays where it was, except that an
--activated Spell/Trap first goes to the GY.
local function follow_this_card(c,e)
	if c:IsSpellTrap() and c:IsOnField() and not c:IsType(TYPE_CONTINUOUS|TYPE_EQUIP|TYPE_FIELD) then
		return function() if c:IsLocation(LOCATION_GRAVE) then c:CreateEffectRelation(e) end end
	end
	c:CreateEffectRelation(e)
	return function() end
end
R.Act.do_later={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	local when=LATER[p.when]
	local made,made_phase=Duel.GetTurnCount(),Duel.GetCurrentPhase()
	local e1=Effect.CreateEffect(e:GetHandler())
	e1:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS)
	e1:SetCode(when.code)
	e1:SetCountLimit(1)
	local follow=follow_this_card(e:GetHandler(),e1)
	--how many of these phases are still to come ("your 2nd End Phase after activation"): the last one runs the actions
	local left=when.counted and p.turns or 1
	e1:SetCondition(function()
		if p.when=='turns_later' then return Duel.GetTurnCount()==made+p.turns end
		if when.next and Duel.GetTurnCount()==made and Duel.GetCurrentPhase()==made_phase then return false end
		if not when.player then return true end
		return Duel.IsTurnPlayer(when.player(tp)) and (p.when~='opp_turn' or Duel.GetTurnCount()~=made)
	end)
	e1:SetOperation(function(se)
		left=left-1
		if left>0 then return end
		local c=se:GetHandler()
		if c then Duel.Hint(HINT_CARD,0,c:GetOriginalCode()) end
		follow()
		run(p.acts,nil,se,tp,eg,ep,ev,re,r,rp)
		se:Reset()
	end)
	Duel.RegisterEffect(e1,tp)
end}
R.Act.opponent_can_stop={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	local opp=1-tp
	local discards=p.how=='discard'
	local able=discards and Duel.IsExistingMatchingCard(Card.IsDiscardable,opp,LOCATION_HAND,0,p.n,nil,REASON_EFFECT)
		or not discards and Duel.CheckLPCost(opp,p.n)
	if not able or not Duel.SelectYesNo(opp,ASK_USE) then return 1 end
	if discards then Duel.DiscardHand(opp,Card.IsDiscardable,p.n,p.n,REASON_EFFECT|REASON_DISCARD,nil,REASON_EFFECT)
	else Duel.PayLPCost(opp,p.n) end
	return R.STOP
end}
R.Act.reveal_top_card={cat=0,check=has_deck(),
	catf=function(p) return category(p.monster_acts)|category(p.spell_acts)|category(p.trap_acts) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		if Duel.GetFieldGroupCount(tp,LOCATION_DECK,0)==0 then return 0 end
		Duel.ConfirmDecktop(tp,1)
		local tc=Duel.GetDecktopGroup(tp,1):GetFirst()
		local list=tc:IsMonster() and p.monster_acts or tc:IsSpell() and p.spell_acts or tc:IsTrap() and p.trap_acts
		if p.after~='keep' then
			Duel.DisableShuffleCheck()
			if p.after=='hand' then Duel.SendtoHand(tc,nil,REASON_EFFECT) Duel.ShuffleHand(tp)
			elseif p.after=='grave' then Duel.SendtoGrave(tc,REASON_EFFECT)
			else Duel.MoveSequence(tc,SEQ_DECKBOTTOM) end
		end
		return run(list,nil,e,tp,eg,ep,ev,re,r,rp)
	end}

--The "or" block: "You can activate 1 of these effects". Its choice, the costs of the chosen effect and its targets are
--made on activation (prep), as on real cards. chosen[key]: what was chosen, by chain id, or by effect for a relic, which
--has no chain. Each choice's text has a string id of its own: the client reads R.ChoiceText (engine.js description) and
--the CPU reads R.ChoiceScore to take the choice that does the most.
local CHOICE_BASE=1960010000
local CHOICES_PER_BLOCK=8
local BOTH=6
R.ChoiceText,R.ChoiceScore={}, {}
local choice_blocks=0
local chosen={}
local branch_used={}
--Registers the texts and scores of one "or" block and returns its first string id. Ids go in the order cards load.
local function choice_ids(p)
	if p.first_id then return p.first_id end
	p.first_id=CHOICE_BASE+choice_blocks*CHOICES_PER_BLOCK
	choice_blocks=choice_blocks+1
	local all=0
	for i,b in ipairs(p.branches) do
		R.ChoiceText[p.first_id+i]=p.texts and p.texts[i] or nil
		R.ChoiceScore[p.first_id+i]=b.score or #b.acts
		all=all+(b.score or #b.acts)
	end
	R.ChoiceText[p.first_id+BOTH]=p.both_text
	R.ChoiceScore[p.first_id+BOTH]=all
	return p.first_id
end
local function branch_limit(b,k) for _,p in ipairs(b.limits or {}) do if p.k==k then return true end end return false end
--"Once per turn" of one branch: by this copy of the card, or by its name for "hopt" and once per Duel.
local function branch_key(e,tp,b,i)
	local c=e:GetHandler()
	if not c then return tostring(e)..':'..i end
	local by_name=branch_limit(b,'hopt') or branch_limit(b,'once_duel')
	return tp..':'..(by_name and c:GetOriginalCode() or c:GetFieldID())..':'..i
end
local function branch_ready(p,i,e,tp,...)
	local b=p.branches[i]
	local used=branch_used[branch_key(e,tp,b,i)]
	if used and (used==-1 or used==Duel.GetTurnCount()) then return false end
	return states_hold(b.conds,e,tp) and can_pay(b.costs,e,tp) and can_do(b.acts,e,tp,...)
end
local function ready_branches(p,e,tp,...)
	local list={}
	for i=1,#p.branches do if branch_ready(p,i,e,tp,...) then list[#list+1]=i end end
	return list
end
--The branches picked: one, or all when both are allowed and wanted.
local function pick_branches(p,ready,e,tp)
	local first=choice_ids(p)
	local options={}
	for _,i in ipairs(ready) do options[#options+1]=first+i end
	if p.pick=='both_if' and #ready==#p.branches and #ready>1 and states_hold(p.both_conds,e,tp) then options[#options+1]=first+BOTH end
	local player=p.who=='opp' and 1-tp or tp
	local choice
	if p.who=='random' then choice=#options==1 and 0 or Duel.GetRandomNumber(0,#options-1)
	else choice=Duel.SelectOption(player,table.unpack(options)) end
	local id=options[choice+1]
	Duel.Hint(HINT_OPSELECTED,1-player,id)
	if p.who=='random' then Duel.Hint(HINT_OPSELECTED,player,id) end
	return id==first+BOTH and ready or {id-first}
end
--The cards one action adds as targets.
local function targets_of(a,p,e,tp,...)
	local seen,mine={},{}
	local g=Duel.GetChainInfo(0,CHAININFO_TARGET_CARDS)
	if g then for tc in g:Iter() do seen[tc]=true end end
	a.prep(e,tp,...)
	g=Duel.GetChainInfo(0,CHAININFO_TARGET_CARDS)
	if g then for tc in g:Iter() do if not seen[tc] then mine[#mine+1]=tc end end end
	return #mine>0 and mine or nil
end
local function choice_key(e) return Duel.GetCurrentChain()>0 and Duel.GetChainInfo(0,CHAININFO_CHAIN_ID) or e end
R.Act.choose_effect={cat=0,
	catf=function(p) local cat=0 for _,b in ipairs(p.branches) do cat=cat|category(b.acts) end return cat end,
	holds_target=function(p) for _,b in ipairs(p.branches) do if holds_target(b.acts) then return true end end return false end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return #ready_branches(p,e,tp,eg,ep,ev,re,r,rp)>0 end,
	prep=function(e,tp,eg,ep,ev,re,r,rp,p)
		local ready=ready_branches(p,e,tp,eg,ep,ev,re,r,rp)
		if #ready==0 then return end
		local picked=pick_branches(p,ready,e,tp)
		local in_chain=Duel.GetCurrentChain()>0
		local made={branches=picked,targets=in_chain and {} or nil}
		for _,i in ipairs(picked) do
			local b=p.branches[i]
			local once=branch_limit(b,'once_duel') and -1
				or (p.pick=='each_once' or branch_limit(b,'opt') or branch_limit(b,'hopt')) and Duel.GetTurnCount() or nil
			if once then branch_used[branch_key(e,tp,b,i)]=once end
			pay(b.costs,e,tp)
			if in_chain then
				for _,q in ipairs(b.acts) do
					local a=R.Act[q.k]
					if a.prep then made.targets[q]=targets_of(a,q,e,tp,eg,ep,ev,re,r,rp,q) end
				end
			end
		end
		chosen[choice_key(e)]=made
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local key=choice_key(e)
		local made=chosen[key]
		--held by another block (do_if...): there was no activation of its own, so the choice is made now
		if not made then
			R.Act.choose_effect.prep(e,tp,eg,ep,ev,re,r,rp,p)
			made=chosen[key]
			if not made then return 0 end
		end
		chosen[key]=nil
		local last=0
		for n,i in ipairs(made.branches) do
			if n>1 then Duel.BreakEffect() end
			last=run(p.branches[i].acts,made.targets,e,tp,eg,ep,ev,re,r,rp)
			if last==R.STOP then return last end
		end
		return last
	end}

--============ 9. always-on blocks
--A Chain limit that keeps the opponent's monster effects, Spells or Traps from answering (limit no_response_by).
function R.ChainLimitFor(what)
	return function(te,rp,tp) return rp==tp or kind_of(te)~=what end
end
--The player settings of an aura: whose actions it limits (you, opp, both).
local function for_players(e,who)
	e:SetProperty(EFFECT_FLAG_PLAYER_TARGET)
	e:SetTargetRange(who~='opp' and 1 or 0,who~='you' and 1 or 0)
end
R.Aura.activations_per_turn=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(EFFECT_CANNOT_ACTIVATE)
	for_players(e,p.who)
	e:SetValue(function(_,re) return kind_of(re)==p.card and this_turn().acts[re:GetHandlerPlayer()][p.card]>=p.n end)
end
R.Aura.special_summons_per_turn=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(EFFECT_SPSUMMON_COUNT_LIMIT)
	for_players(e,p.who)
	e:SetValue(p.n)
end
--p.what: activate (cards and effects), set or summon. The cost is paid by the player who acts.
R.Rule.pay_lp_to={reg=function(c,_,p,range,cond) R.lp_tax(p,function() return Effect.CreateEffect(c) end,function(e)
	e:SetRange(range)
	if cond then e:SetCondition(cond) end
	c:RegisterEffect(e)
end) end}
function R.lp_tax(p,make,register)
	local function tax(code)
		local e=make()
		e:SetType(EFFECT_TYPE_FIELD)
		e:SetCode(code)
		if code==EFFECT_ACTIVATE_COST then
			for_players(e,p.who)
			e:SetTarget(function(se,te) return te:IsHasType(EFFECT_TYPE_ACTIVATE) or te:IsMonsterEffect() end)
		else
			local loc=code==EFFECT_SPSUMMON_COST and LOCATION_ALL or LOCATION_HAND
			e:SetTargetRange(p.who~='opp' and loc or 0,p.who~='you' and loc or 0)
		end
		e:SetCost(function(_,_,tp) return Duel.CheckLPCost(tp,p.n) end)
		e:SetOperation(function(_,tp) Duel.PayLPCost(tp,p.n) end)
		register(e)
	end
	if p.what=='activate' then tax(EFFECT_ACTIVATE_COST)
	elseif p.what=='set' then tax(EFFECT_MSET_COST) tax(EFFECT_SSET_COST)
	else tax(EFFECT_SPSUMMON_COST) end
end
--p.how: banish this card from the GY, destroy this card, or discard 1 card, instead of destroying your cards.
R.Rule.replace_destruction={reg=function(c,_,p,range,cond)
	local e=Effect.CreateEffect(c)
	e:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS)
	e:SetCode(EFFECT_DESTROY_REPLACE)
	e:SetRange(p.how=='banish_gy' and LOCATION_GRAVE or range)
	if cond then e:SetCondition(cond) end
	local function saved(tc,tp)
		return tc~=c and tc:IsControler(tp) and tc:IsOnField() and tc:IsFaceup() and L.real_sel(tc,p) and not tc:IsReason(REASON_REPLACE)
			and (p.by=='any' or tc:IsReason(p.by=='battle' and REASON_BATTLE or REASON_EFFECT))
	end
	e:SetTarget(function(se,tp,eg,ep,ev,re,r,rp,chk)
		if chk==0 then
			if not eg:IsExists(saved,1,nil,tp) then return false end
			if p.how=='banish_gy' then return c:IsAbleToRemove() end
			if p.how=='destroy_this' then return c:IsDestructable(se) and not c:IsStatus(STATUS_DESTROY_CONFIRMED) end
			return Duel.IsExistingMatchingCard(Card.IsDiscardable,tp,LOCATION_HAND,0,1,nil,REASON_EFFECT)
		end
		return Duel.SelectEffectYesNo(tp,c,96)
	end)
	e:SetValue(function(se,tc) return saved(tc,se:GetHandlerPlayer()) end)
	e:SetOperation(function(_,tp)
		if p.how=='banish_gy' then Duel.Remove(c,POS_FACEUP,REASON_EFFECT|REASON_REPLACE)
		elseif p.how=='destroy_this' then Duel.Destroy(c,REASON_EFFECT|REASON_REPLACE)
		else Duel.DiscardHand(tp,Card.IsDiscardable,1,1,REASON_EFFECT|REASON_DISCARD|REASON_REPLACE,nil,REASON_EFFECT) end
	end)
	c:RegisterEffect(e)
end}
R.Rule.stats_per_counter={reg=function(c,_,p,range,cond)
	local function boost(code)
		local e=Effect.CreateEffect(c)
		e:SetType(EFFECT_TYPE_FIELD)
		e:SetCode(code)
		e:SetRange(range)
		local l1,l2=L.real_locs(p)
		e:SetTargetRange(l1,l2)
		e:SetTarget(function(_,tc) return tc:IsFaceup() and L.real_sel(tc,p) end)
		e:SetValue(function() return (p.per=='this' and c:GetCounter(p.counter) or Duel.GetCounter(0,1,1,p.counter))*p.amount end)
		if cond then e:SetCondition(cond) end
		c:RegisterEffect(e)
	end
	if p.stat~='DEF' then boost(EFFECT_UPDATE_ATTACK) end
	if p.stat~='ATK' then boost(EFFECT_UPDATE_DEFENSE) end
end}

--A player cannot Summon, or activate, the cards the piece names.
R.Aura.no_summons_of=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(p.summon=='normal' and EFFECT_CANNOT_SUMMON or EFFECT_CANNOT_SPECIAL_SUMMON)
	for_players(e,p.who)
	e:SetTarget(function(_,c) return L.real_sel(c,p) end)
end
R.Aura.no_activations_of=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(EFFECT_CANNOT_ACTIVATE)
	for_players(e,p.who)
	e:SetValue(function(_,re) return L.real_sel(re:GetHandler(),p) end)
end
R.Aura.normal_summon_free=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(EFFECT_SUMMON_PROC)
	e:SetTargetRange(LOCATION_HAND,0)
	e:SetCondition(function(_,c,minc)
		if c==nil then return true end
		return minc==0 and c:IsLevelAbove(5) and Duel.GetLocationCount(c:GetControler(),LOCATION_MZONE)>0
	end)
	e:SetTarget(aux.FieldSummonProcTg(function(_,c) return L.real_sel(c,p) end))
end
R.Aura.normal_summons_per_turn=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(EFFECT_SET_SUMMON_COUNT_LIMIT)
	for_players(e,p.who)
	e:SetValue(p.n)
end
R.Aura.gy_to_banish=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(EFFECT_TO_GRAVE_REDIRECT)
	e:SetProperty(EFFECT_FLAG_SET_AVAILABLE|EFFECT_FLAG_IGNORE_RANGE|EFFECT_FLAG_IGNORE_IMMUNE)
	e:SetTargetRange(LOCATION_ALL,LOCATION_ALL)
	--a card goes to its owner's GY
	e:SetTarget(function(se,c) return is_who(p.who,se:GetHandlerPlayer())(c:GetOwner()) and L.real_sel(c,p) end)
	e:SetValue(LOCATION_REMOVED)
end
local PROTECTED_FROM={battle=EFFECT_INDESTRUCTABLE_BATTLE,effect=EFFECT_INDESTRUCTABLE_EFFECT,
	target=EFFECT_CANNOT_BE_EFFECT_TARGET,attack=EFFECT_CANNOT_BE_BATTLE_TARGET}
R.Aura.equip_battle_banish=function(e,p)
	e:SetType(EFFECT_TYPE_EQUIP)
	e:SetCode(EFFECT_BATTLE_DESTROY_REDIRECT)
	e:SetValue(LOCATION_REMOVED)
end
--What is protected, and from whom: the same for a card that stays and for an action that lasts some turns.
local function protect(e,p)
	e:SetTargetRange(L.real_locs(p))
	e:SetTarget(function(_,c) return L.real_sel(c,p) end)
	if p.from~='target' then e:SetValue(1) return end
	e:SetProperty(EFFECT_FLAG_SET_AVAILABLE|EFFECT_FLAG_IGNORE_IMMUNE)
	e:SetValue(aux.tgoval)
end
R.Aura.cards_protected=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(PROTECTED_FROM[p.from])
	protect(e,p)
end
R.Rule.must_summoned_by={reg=function(c,_,p)
	c:EnableReviveLimit()
	local e=Effect.CreateEffect(c)
	e:SetType(EFFECT_TYPE_SINGLE)
	e:SetProperty(EFFECT_FLAG_CANNOT_DISABLE|EFFECT_FLAG_UNCOPYABLE)
	e:SetCode(EFFECT_SPSUMMON_CONDITION)
	e:SetValue(function(_,se)
		local by=se and se:GetHandler() --a relic's effect has no card
		return by~=nil and by:IsCode(p.card_code)
	end)
	c:RegisterEffect(e)
end}

--Fusion Summon with other materials than Polymerization's (p.materials), through the engine's own Fusion procedure:
--which monsters of the hand and field count, the group added to them, and what is done with them.
local function gy_or_deck(loc,can)
	return function(e,tp) return Duel.GetMatchingGroup(aux.NecroValleyFilter(Fusion.IsMonsterFilter(can)),tp,loc,0,nil) end
end
--The opponent's face-up monsters, as for "Super Polymerization".
local function their_field(e,tp)
	return Duel.GetMatchingGroup(Fusion.IsMonsterFilter(Card.IsFaceup,Card.IsAbleToGrave),tp,0,LOCATION_MZONE,nil)
end
local FUSION_MATERIALS={
	hand_field={},
	hand={Card.IsLocation,LOCATION_HAND},
	field={Card.IsLocation,LOCATION_MZONE},
	either_field={Card.IsLocation,LOCATION_MZONE,extra=their_field},
	hand_either_field={extra=their_field},
	deck={extra=gy_or_deck(LOCATION_DECK,Card.IsAbleToGrave)},
	banish_gy={none=true,extra=gy_or_deck(LOCATION_GRAVE,Card.IsAbleToRemove),move=Fusion.BanishMaterial},
	banish_all={Card.IsAbleToRemove,extra=gy_or_deck(LOCATION_GRAVE,Card.IsAbleToRemove),move=Fusion.BanishMaterial},
	shuffle={Card.IsAbleToDeck,extra=gy_or_deck(LOCATION_GRAVE,Card.IsAbleToDeck),move=Fusion.ShuffleMaterial}}
local function fusion_from(p)
	local m=FUSION_MATERIALS[p.materials]
	local ours=m.none and aux.FALSE or m[1] and function(c) return m[1](c,m[2]) and (m.move or c:IsAbleToGrave()) end or nil
	return ours,m.extra,m.move
end
R.Act.fusion_summon_from={cat=CATEGORY_SPECIAL_SUMMON+CATEGORY_FUSION_SUMMON,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		return Fusion.SummonEffTG(nil,fusion_from(p))(e,tp,eg,ep,ev,re,r,rp,0)
	end,
	prep=function(e,tp,eg,ep,ev,re,r,rp,p) Fusion.SummonEffTG(nil,fusion_from(p))(e,tp,eg,ep,ev,re,r,rp,1) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p) Fusion.SummonEffOP(nil,fusion_from(p))(e,tp,eg,ep,ev,re,r,rp) end}
--============ 10. steps that go on with "those cards": what the step before them moved (user, Jan 1 2027)
do
--Real cards chain such steps: "destroy it, then inflict damage equal to its ATK". The engine keeps the cards of the last
--move; a step that moved nothing leaves none.
local function those(test)
	local g=Duel.GetOperatedGroup()
	return g and g:Filter(function(c) return not test or test(c) end,nil) or Group.CreateGroup()
end
local function those_monsters() return those(function(c) return c:IsLocation(LOCATION_MZONE) and c:IsFaceup() end) end
--An ATK or DEF of a moved monster: what it had on the field, or its original one; "?" counts as 0.
local function moved_stat(c,stat)
	local def=stat=='DEF'
	if c:IsPreviousLocation(LOCATION_MZONE) and not c:IsLocation(LOCATION_MZONE) then
		return math.max(0,def and c:GetPreviousDefenseOnField() or c:GetPreviousAttackOnField())
	end
	return math.max(0,def and c:GetDefense() or c:GetAttack())
end
function R.State.those_are(e,tp,p) return #those(names(p))>0 end
R.Act.move_those={cat=0,catf=function(p) return p.to=='summon' and CATEGORY_SPECIAL_SUMMON or L.move_cat[p.to] or 0 end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		if p.to~='summon' then
			local g=those(function(c) return free(c) and L.real_can_move(c,p) end)
			return #g>0 and L.real_move(g,p) or 0
		end
		local g=those(function(c) return c:IsMonster() and free(c) and c:IsCanBeSpecialSummoned(e,0,tp,false,false) end)
		local most=room(tp,#g)
		if most==0 then return 0 end
		if #g>most then
			Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_SPSUMMON)
			g=g:Select(tp,most,most,nil)
		end
		return Duel.SpecialSummon(g,0,tp,tp,false,false,POS_FACEUP)
	end}
R.Act.stats_of_those={cat=CATEGORY_ATKCHANGE,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	local g=those_monsters()
	for tc in g:Iter() do change_stats(tc,e,tp,p) end
	return #g
end}
R.Act.negate_those={cat=CATEGORY_DISABLE,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	local g=those(function(c) return c:IsOnField() and c:IsNegatable() end)
	for tc in g:Iter() do negate_card(tc,e,tp,p) end
	return #g
end}
local THOSE_CANNOT={attack={EFFECT_CANNOT_ATTACK},position={EFFECT_CANNOT_CHANGE_POSITION},effects={EFFECT_CANNOT_TRIGGER},
	tribute={EFFECT_UNRELEASABLE_SUM,EFFECT_UNRELEASABLE_NONSUM},battle={EFFECT_INDESTRUCTABLE_BATTLE},
	destroy={EFFECT_INDESTRUCTABLE_EFFECT}}
R.Act.those_cannot={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	local g=those_monsters()
	for tc in g:Iter() do
		for _,code in ipairs(THOSE_CANNOT[p.what]) do mark(e,tc,code,1,L.lasting(p,nil,tp)) end
	end
	return #g
end}
R.Act.lp_by_those={cat=0,catf=function(p) return p.what=='gain' and CATEGORY_RECOVER or CATEGORY_DAMAGE end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local total=those(function(c) return c:IsMonster() or c:IsPreviousLocation(LOCATION_MZONE) end):GetSum(function(c) return moved_stat(c,p.stat) end)
		if total==0 then return 0 end
		if p.what=='gain' then return Duel.Recover(tp,total,REASON_EFFECT) end
		return Duel.Damage(1-tp,total,REASON_EFFECT)
	end}
R.Act.per_those={cat=0,
	catf=function(p) return ({gain=CATEGORY_RECOVER,damage=CATEGORY_DAMAGE,draw=CATEGORY_DRAW})[p.what] end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local total=#those()*p.n
		if total==0 then return 0 end
		if p.what=='draw' then return Duel.Draw(tp,#those(),REASON_EFFECT) end
		if p.what=='gain' then return Duel.Recover(tp,total,REASON_EFFECT) end
		return Duel.Damage(1-tp,total,REASON_EFFECT)
	end}
--In the End Phase of this turn: each of those cards that has not moved since.
R.Act.those_leave_later={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	local g=those(Card.IsOnField)
	if #g==0 then return 0 end
	local field_ids={}
	for tc in g:Iter() do field_ids[tc]=tc:GetFieldID() end
	g:KeepAlive()
	local function still(tc) return tc:IsOnField() and tc:GetFieldID()==field_ids[tc] and L.real_can_move(tc,p) end
	local e1=Effect.CreateEffect(e:GetHandler())
	e1:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS)
	e1:SetCode(EVENT_PHASE+PHASE_END)
	e1:SetCountLimit(1)
	e1:SetReset(RESET_PHASE|PHASE_END)
	e1:SetCondition(function() return g:IsExists(still,1,nil) end)
	e1:SetOperation(function() L.real_move(g:Filter(still,nil),p) g:DeleteGroup() end)
	Duel.RegisterEffect(e1,tp)
	return #g
end}

--============ 11. more moments, conditions and costs (Jan 1 2027)
--A moment of this card itself (p.which "this") or of a card you control that the piece names.
local function this_or_yours(p,code,test)
	if p.which=='this' then
		return {single=true,code=code,delay=true,con=function(e,tp,eg,ep,ev,re,r,rp) return test(e:GetHandler(),tp,rp) end}
	end
	return {code=code,delay=true,con=function(e,tp,eg,ep,ev,re,r,rp)
		return eg:IsExists(function(c)
			return c:IsPreviousControler(tp) and c:IsPreviousLocation(LOCATION_ONFIELD) and L.real_sel(c,p) and test(c,tp,rp)
		end,1,nil)
	end}
end
R.Event.is_tributed={build=function(p) return this_or_yours(p,EVENT_RELEASE,function() return true end) end}
R.Event.leaves_by_opponent={build=function(p)
	return this_or_yours(p,EVENT_LEAVE_FIELD,function(c,tp,rp)
		return c:IsPreviousControler(tp) and (c:GetReasonPlayer()==1-tp or rp==1-tp)
	end)
end}
R.Event.summoned_by_effect_of={build=function(p)
	return {single=true,code=EVENT_SPSUMMON_SUCCESS,delay=true,con=function(e,tp,eg,ep,ev,re)
		local by=re and re:GetHandler()
		return by~=nil and L.real_sel(by,p)
	end}
end}
R.Event.card_is_set={build=function(p)
	local function con(e,tp,eg,ep,ev,re,r,rp) return is_who(p.who,tp)(rp) end
	return {code=p.card=='monster' and EVENT_MSET or EVENT_SSET,con=con}
end}
function R.State.no_duplicates(e,tp,p)
	local g=Duel.GetFieldGroup(tp,L.real_loc[p.zone],0)
	return #g>0 and g:GetClassCount(Card.GetCode)==#g
end
function R.State.this_in_zone(e,tp,p)
	local c=e:GetHandler()
	local seq=c:GetSequence()
	if not c:IsLocation(LOCATION_MZONE) then return false end
	if p.place=='center' then return seq==2 end
	return seq==0 or seq==4
end
function R.State.in_its_column(e,tp,p)
	local c=e:GetHandler()
	return c:IsOnField() and c:GetColumnGroup():IsExists(function(tc)
		return is_who(p.side,tp)(tc:GetControler()) and L.real_sel(tc,p)
	end,1,nil)
end
function R.State.summoned_from_there(e,tp,p)
	local from=L.real_loc[p.from]
	return Duel.IsExistingMatchingCard(function(c)
		return c:IsSpecialSummoned() and c:IsSummonLocation(from) and is_who(p.side,tp)(c:GetControler())
	end,tp,LOCATION_MZONE,LOCATION_MZONE,1,nil)
end
--Face-down banishing: the top of the Deck, or cards you choose.
local function facedown_cost_cards(e,tp,p)
	local function can(c) return c:IsAbleToRemoveAsCost(POS_FACEDOWN) end
	if p.place=='deck_top' then return Duel.GetDecktopGroup(tp,p.n):Filter(can,nil) end
	return Duel.GetMatchingGroup(can,tp,L.real_loc[p.place],0,e:GetHandler())
end
R.Cost.banish_facedown_cost={check=function(e,tp,p) return #facedown_cost_cards(e,tp,p)>=p.n end,
	pay=function(e,tp,p)
		local g=facedown_cost_cards(e,tp,p)
		if p.place=='deck_top' then Duel.DisableShuffleCheck()
		else
			Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_REMOVE)
			g=g:Select(tp,p.n,p.n,nil)
		end
		Duel.Remove(g,POS_FACEDOWN,REASON_COST)
	end}
local HAND_FIELD=LOCATION_HAND|LOCATION_ONFIELD
local GIVE={
	grave=moving_cost(HAND_FIELD,Card.IsAbleToGraveAsCost,function(g) Duel.SendtoGrave(g,REASON_COST) end,HINTMSG_TOGRAVE),
	banish=moving_cost(HAND_FIELD,Card.IsAbleToRemoveAsCost,function(g) Duel.Remove(g,POS_FACEUP,REASON_COST) end,HINTMSG_REMOVE),
	deck=moving_cost(HAND_FIELD,Card.IsAbleToDeckAsCost,function(g) Duel.SendtoDeck(g,nil,SEQ_DECKSHUFFLE,REASON_COST) end,HINTMSG_TODECK)}
R.Cost.give_hand_or_field={check=function(e,tp,p) return GIVE[p.to].check(e,tp,p) end,
	pay=function(e,tp,p) GIVE[p.to].pay(e,tp,p) end}

--============ 12. more actions, after cards released later than this game's (Jan 1 2027)
--How long an effect on a player lasts: L.lasting without the resets that follow a card.
local function player_lasting(p,tp)
	local reset,count=L.lasting(p,nil,tp)
	return reset&~(RESET_EVENT|RESETS_STANDARD),count or 1
end
--An effect on the field or on players that an action leaves behind.
local function leave_behind(e,tp,p,code,set)
	local e1=Effect.CreateEffect(e:GetHandler())
	e1:SetType(EFFECT_TYPE_FIELD)
	e1:SetCode(code)
	set(e1)
	e1:SetReset(player_lasting(p,tp))
	Duel.RegisterEffect(e1,tp)
end
--When banished cards return to the field: the event, whose turn (nil: any), and not in the phase they left in.
local RETURNS={end_phase={PHASE_END},your_standby={PHASE_STANDBY,0},opp_end={PHASE_END,1}}
R.Act.banish_until={cat=CATEGORY_REMOVE,
	filter=function(p) return names(p,function(c) return c:IsAbleToRemove() and not c:IsType(TYPE_TOKEN) end) end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		local l1,l2=L.real_locs(p)
		return enough(tp,R.Act.banish_until.filter(p),l1,l2,{n=1})
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local l1,l2=L.real_locs(p)
		local g=choose(tp,R.Act.banish_until.filter(p),l1,l2,{n=p.n,up_to=true},HINTMSG_REMOVE)
		if #g==0 then return 0 end
		Duel.HintSelection(g)
		if Duel.Remove(g,0,REASON_EFFECT|REASON_TEMPORARY)==0 then return 0 end
		local gone=Duel.GetOperatedGroup():Filter(Card.IsLocation,nil,LOCATION_REMOVED)
		local done=#gone
		gone:KeepAlive()
		local phase,side=table.unpack(RETURNS[p.when])
		local made,made_phase=Duel.GetTurnCount(),Duel.GetCurrentPhase()
		local e1=Effect.CreateEffect(e:GetHandler())
		e1:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS)
		e1:SetCode(EVENT_PHASE+phase)
		e1:SetCountLimit(1)
		e1:SetCondition(function()
			if side and Duel.GetTurnCount()==made and made_phase==phase then return false end
			return not side or Duel.IsTurnPlayer(side==0 and tp or 1-tp)
		end)
		e1:SetOperation(function(se)
			for tc in gone:Iter() do
				if tc:IsLocation(LOCATION_REMOVED) and tc:IsReason(REASON_TEMPORARY) then Duel.ReturnToField(tc) end
			end
			gone:DeleteGroup()
			se:Reset()
		end)
		Duel.RegisterEffect(e1,tp)
		return done
	end}
R.Act.banish_facedown={cat=CATEGORY_REMOVE,
	filter=function(tp,p) return names(p,function(c) return c:IsAbleToRemove(tp,POS_FACEDOWN) and free(c) end) end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		local l1,l2=L.real_locs(p)
		return enough(tp,R.Act.banish_facedown.filter(tp,p),l1,l2,{n=p.n},e:GetHandler())
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local l1,l2=L.real_locs(p)
		local f=R.Act.banish_facedown.filter(tp,p)
		--a hidden hand is picked from at random
		local g
		if p.zone=='hand' and p.side=='opp' then g=Duel.GetMatchingGroup(f,tp,l1,l2,nil):RandomSelect(tp,p.n)
		else g=choose(tp,f,l1,l2,{n=p.n},HINTMSG_REMOVE,e:GetHandler()) end
		return #g>0 and Duel.Remove(g,POS_FACEDOWN,REASON_EFFECT) or 0
	end}
R.Act.negate_all={cat=CATEGORY_DISABLE,
	group=function(tp,p) return L.real_group(tp,p):Filter(function(c) return c:IsNegatable() end,nil) end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return #R.Act.negate_all.group(tp,p)>0 end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local g=R.Act.negate_all.group(tp,p)
		for tc in g:Iter() do negate_card(tc,e,tp,p) end
		return #g
	end}
R.Act.copy_monster=on_target{filter=function(c,e) return c~=e:GetHandler() and c:IsFaceup() and c:IsMonster() and c:IsType(TYPE_EFFECT) end,
	op=function(tc,e,tp,p)
		local c=e:GetHandler()
		if not c:IsRelateToEffect(e) or c:IsFacedown() or not c:IsLocation(LOCATION_MZONE) then return 0 end
		local code=tc:GetOriginalCode()
		mark(e,c,EFFECT_CHANGE_CODE,code,L.lasting(p,nil,tp))
		c:CopyEffect(code,L.lasting(p,nil,tp))
	end}
R.Act.opponent_keeps={cat=0,catf=function(p) return L.move_cat[p.to] or 0 end,
	cards=function(tp,p)
		return Duel.GetMatchingGroup(function(c)
			if p.to=='facedown' then return c:IsAbleToRemove(1-tp,POS_FACEDOWN,REASON_RULE) end
			return c:IsAbleToGrave()
		end,tp,0,L.real_loc[p.zone],nil)
	end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		return Duel.GetFieldGroupCount(tp,0,L.real_loc[p.zone])>p.n and #R.Act.opponent_keeps.cards(tp,p)>0
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local cards=R.Act.opponent_keeps.cards(tp,p)
		local count=math.min(#cards,Duel.GetFieldGroupCount(tp,0,L.real_loc[p.zone])-p.n)
		if count<=0 then return 0 end
		Duel.Hint(HINT_SELECTMSG,1-tp,p.to=='facedown' and HINTMSG_REMOVE or HINTMSG_TOGRAVE)
		local g=cards:Select(1-tp,count,count,nil)
		--the player does it, not the effect: a card unaffected by effects goes too
		if p.to=='facedown' then return Duel.Remove(g,POS_FACEDOWN,REASON_RULE,PLAYER_NONE,1-tp) end
		return Duel.SendtoGrave(g,REASON_RULE,PLAYER_NONE,1-tp)
	end}
R.Act.opponent_gives_up={cat=0,catf=function(p) return L.move_cat[p.to] or 0 end,
	filter=function(p) return names(p,function(c) return L.real_can_move(c,p) end) end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return enough(tp,R.Act.opponent_gives_up.filter(p),0,L.real_loc[p.zone],{n=1}) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local all=Duel.GetMatchingGroup(R.Act.opponent_gives_up.filter(p),tp,0,L.real_loc[p.zone],nil)
		local count=math.min(p.n,#all)
		if count==0 then return 0 end
		Duel.Hint(HINT_SELECTMSG,1-tp,HINTMSG_TARGET)
		local g=all:Select(1-tp,count,count,nil)
		if p.zone~='hand' then Duel.HintSelection(g) end
		return L.real_move(g,p)
	end}
--Cards with the banished card's original name: face-up ones are negated, and their activated effects too.
R.Act.silence_name={cat=CATEGORY_REMOVE+CATEGORY_DISABLE,
	filter=function(p) return names(p,function(c) return c:IsAbleToRemove() and free(c) end) end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return enough(tp,R.Act.silence_name.filter(p),0,LOCATION_GRAVE,{n=1}) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local tc=choose(tp,R.Act.silence_name.filter(p),0,LOCATION_GRAVE,{n=1},HINTMSG_REMOVE):GetFirst()
		if not tc or Duel.Remove(tc,POS_FACEUP,REASON_EFFECT)==0 then return 0 end
		local code=tc:GetOriginalCodeRule()
		local function same(c) return c:IsOriginalCodeRule(code) end
		leave_behind(e,tp,p,EFFECT_DISABLE,function(e1)
			e1:SetTargetRange(LOCATION_ONFIELD,LOCATION_ONFIELD)
			e1:SetTarget(function(_,c) return same(c) end)
		end)
		local e2=Effect.CreateEffect(e:GetHandler())
		e2:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS)
		e2:SetCode(EVENT_CHAIN_SOLVING)
		e2:SetCondition(function(_,_,_,_,_,re) return same(re:GetHandler()) end)
		e2:SetOperation(function(_,_,_,_,ev) Duel.NegateEffect(ev) end)
		e2:SetReset(player_lasting(p,tp))
		Duel.RegisterEffect(e2,tp)
		return 1
	end}
--What a player cannot do: the effect's code, and the cards (target) or effects (value) it stops.
local function from_place(location) return function(e1) e1:SetTarget(function(_,c) return c:IsLocation(location) end) end end
local function effects_in(location)
	return function(e1)
		e1:SetValue(function(_,re) return Duel.GetCurrentChain()>=0 and re:GetActivateLocation()==location and re:IsMonsterEffect() end)
	end
end
local STOPPED={
	search={{EFFECT_CANNOT_TO_HAND,from_place(LOCATION_DECK)}},
	draw={{EFFECT_CANNOT_DRAW,function(e1) e1:SetCondition(function() return not Duel.IsPhase(PHASE_DRAW) end) end}},
	extra={{EFFECT_CANNOT_SPECIAL_SUMMON,from_place(LOCATION_EXTRA)}},
	gy_summon={{EFFECT_CANNOT_SPECIAL_SUMMON,from_place(LOCATION_GRAVE)}},
	deck_summon={{EFFECT_CANNOT_SPECIAL_SUMMON,from_place(LOCATION_DECK)}},
	banish={{EFFECT_CANNOT_REMOVE}},
	tribute={{EFFECT_CANNOT_RELEASE}},
	gy_effects={{EFFECT_CANNOT_ACTIVATE,effects_in(LOCATION_GRAVE)}},
	hand_effects={{EFFECT_CANNOT_ACTIVATE,effects_in(LOCATION_HAND)}},
	set={{EFFECT_CANNOT_MSET},{EFFECT_CANNOT_SSET}}}
R.Act.player_cannot={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	for _,stop in ipairs(STOPPED[p.what]) do
		leave_behind(e,tp,p,stop[1],function(e1)
			for_players(e1,p.who)
			if stop[2] then stop[2](e1) end
		end)
	end
end}
--Each time something happens: during a Chain, the actions wait until the link that is resolving is done.
local EACH={
	special={EVENT_SPSUMMON_SUCCESS,function(tp,eg) return eg:IsExists(Card.IsSummonPlayer,1,nil,1-tp) end},
	normal={EVENT_SUMMON_SUCCESS,function(tp,eg) return eg:IsExists(Card.IsSummonPlayer,1,nil,1-tp) end},
	monster={EVENT_CHAINING,function(tp,eg,ep,re,rp) return rp==1-tp and kind_of(re)=='monster' end},
	spell={EVENT_CHAINING,function(tp,eg,ep,re,rp) return rp==1-tp and kind_of(re)=='spell' end},
	trap={EVENT_CHAINING,function(tp,eg,ep,re,rp) return rp==1-tp and kind_of(re)=='trap' end},
	search={EVENT_TO_HAND,function(tp,eg)
		return eg:IsExists(function(c) return c:IsControler(1-tp) and c:IsPreviousLocation(LOCATION_DECK) and not c:IsReason(REASON_DRAW) end,1,nil)
	end},
	damage={EVENT_DAMAGE,function(tp,eg,ep) return ep==tp end},
	destroyed={EVENT_DESTROYED,function(tp,eg) return eg:IsExists(Card.IsPreviousLocation,1,nil,LOCATION_MZONE) end}}
R.Act.each_time={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	local code,happened=table.unpack(EACH[p.event])
	local waiting,busy=0,false
	local function act(se,eg2,ep2,ev2,re2,r2,rp2)
		busy=true --its own actions do not set it off again
		run(p.acts,nil,se,tp,eg2,ep2,ev2,re2,r2,rp2)
		busy=false
	end
	local function lasting_watch(event,con,op)
		local e1=Effect.CreateEffect(e:GetHandler())
		e1:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS)
		e1:SetCode(event)
		e1:SetCondition(con)
		e1:SetOperation(op)
		e1:SetReset(player_lasting(p,tp))
		Duel.RegisterEffect(e1,tp)
	end
	lasting_watch(code,function(_,_,eg2,ep2,_,re2,_,rp2) return not busy and happened(tp,eg2,ep2,re2,rp2) end,
		function(se,_,eg2,ep2,ev2,re2,r2,rp2)
			if code==EVENT_CHAINING or Duel.IsChainSolving() then waiting=waiting+1
			else act(se,eg2,ep2,ev2,re2,r2,rp2) end
		end)
	lasting_watch(EVENT_CHAIN_SOLVED,function() return waiting>0 end,function(se,_,...)
		local times=waiting
		waiting=0
		for _=1,times do act(se,...) end
	end)
end}
--The hands the block names, without the card that is being used.
local function named_hands(tp,p,except)
	local yours=p.who~='opp' and LOCATION_HAND or 0
	local theirs=p.who~='you' and LOCATION_HAND or 0
	return Duel.GetFieldGroup(tp,yours,theirs):Filter(function(c) return c~=except and c:IsDiscardable(REASON_EFFECT) end,nil)
end
R.Act.discard_whole_hand={cat=CATEGORY_HANDES,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return #named_hands(tp,p,e:GetHandler())>0 end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local hands=named_hands(tp,p)
		return #hands>0 and Duel.SendtoGrave(hands,REASON_EFFECT|REASON_DISCARD) or 0
	end}
R.Act.discard_to_draw={cat=CATEGORY_HANDES+CATEGORY_DRAW,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		return Duel.IsPlayerCanDraw(tp,1+p.extra) and Duel.IsExistingMatchingCard(Card.IsDiscardable,tp,LOCATION_HAND,0,1,e:GetHandler(),REASON_EFFECT)
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local most=math.min(p.n,Duel.GetFieldGroupCount(tp,LOCATION_DECK,0)-p.extra)
		if most<=0 then return 0 end
		local count=Duel.DiscardHand(tp,Card.IsDiscardable,1,most,REASON_EFFECT|REASON_DISCARD,nil,REASON_EFFECT)
		if count==0 then return 0 end
		Duel.BreakEffect()
		return Duel.Draw(tp,count+p.extra,REASON_EFFECT)
	end}
R.Act.draw_to_match={cat=CATEGORY_DRAW,
	count=function(tp,p)
		return math.min(p.n,Duel.GetFieldGroupCount(tp,0,LOCATION_HAND)-Duel.GetFieldGroupCount(tp,LOCATION_HAND,0))
	end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		--a card played from the hand is still counted there when this is asked
		local leaving=e:GetHandler() and e:GetHandler():IsLocation(LOCATION_HAND) and 1 or 0
		return R.Act.draw_to_match.count(tp,p)+leaving>0 and Duel.IsPlayerCanDraw(tp,1)
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local count=R.Act.draw_to_match.count(tp,p)
		return count>0 and Duel.Draw(tp,count,REASON_EFFECT) or 0
	end}
R.Act.reveal_and_pick={cat=CATEGORY_TOHAND+CATEGORY_SEARCH,
	group=function(tp,p) return Duel.GetMatchingGroup(names(p,Card.IsAbleToHand),tp,LOCATION_DECK,0,nil) end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return R.Act.reveal_and_pick.group(tp,p):GetClassCount(Card.GetCode)>=p.n end,
	prep=function(e,tp) Duel.SetOperationInfo(0,CATEGORY_TOHAND,nil,1,tp,LOCATION_DECK) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local all=R.Act.reveal_and_pick.group(tp,p)
		if all:GetClassCount(Card.GetCode)<p.n then return 0 end
		local g=aux.SelectUnselectGroup(all,e,tp,p.n,p.n,aux.dncheck,1,tp,HINTMSG_CONFIRM)
		Duel.ConfirmCards(1-tp,g)
		local pick
		if p.by=='random' then pick=g:RandomSelect(1-tp,1)
		else
			Duel.Hint(HINT_SELECTMSG,1-tp,HINTMSG_ATOHAND)
			pick=g:Select(1-tp,1,1,nil)
		end
		g:Sub(pick)
		if p.rest=='grave' then Duel.SendtoGrave(g,REASON_EFFECT) end
		local done=Duel.SendtoHand(pick,nil,REASON_EFFECT)
		Duel.ConfirmCards(1-tp,pick)
		Duel.ShuffleDeck(tp)
		return done
	end}
--A change to every face-up monster the piece names.
local function to_all(change)
	return {cat=CATEGORY_ATKCHANGE,
		check=function(e,tp,eg,ep,ev,re,r,rp,p) return L.real_group(tp,p):IsExists(faceup,1,nil) end,
		op=function(e,tp,eg,ep,ev,re,r,rp,p)
			local g=L.real_group(tp,p):Filter(faceup,nil)
			for tc in g:Iter() do change(tc,e,tp,p) end
			return #g
		end}
end
R.Act.switch_all_stats=to_all(function(tc,e,tp,p)
	local atk,def=tc:GetAttack(),tc:GetDefense()
	mark(e,tc,EFFECT_SET_ATTACK_FINAL,def,L.lasting(p,nil,tp))
	mark(e,tc,EFFECT_SET_DEFENSE_FINAL,atk,L.lasting(p,nil,tp))
end)
R.Act.multiply_stats=to_all(function(tc,e,tp,p)
	local function times(value) return p.by=='double' and value*2 or math.ceil(value/2) end
	local atk,def=tc:GetAttack(),tc:GetDefense()
	if p.stat~='DEF' then mark(e,tc,EFFECT_SET_ATTACK_FINAL,times(atk),L.lasting(p,nil,tp)) end
	if p.stat~='ATK' then mark(e,tc,EFFECT_SET_DEFENSE_FINAL,times(def),L.lasting(p,nil,tp)) end
end)
R.Act.all_become_attribute=to_all(function(tc,e,tp,p) mark(e,tc,EFFECT_CHANGE_ATTRIBUTE,p.new_attr,L.lasting(p,nil,tp)) end)
R.Act.all_become_type=to_all(function(tc,e,tp,p) mark(e,tc,EFFECT_CHANGE_RACE,p.new_race,L.lasting(p,nil,tp)) end)
--Uses a Normal or Quick-Play Spell's own effect as this one. Blocks that do the same are left out: two would never end.
local function can_apply(c,e)
	if c==e:GetHandler() or not c:IsSpell() or not (c:GetType()==TYPE_SPELL or c:IsQuickPlaySpell()) then return false end
	local rand=c:GetMetatable() and c:GetMetatable().rand
	for _,one in ipairs(rand and {rand,table.unpack(rand.effects or {})} or {}) do
		for _,a in ipairs(one.acts or {}) do
			if a.k=='apply_spell_from' or a.k=='apply_opp_gy_spell' then return false end
		end
	end
	return c:CheckActivateEffect(false,true,false)~=nil
end
R.Act.apply_spell_from={cat=0,
	filter=function(e,p)
		return names(p,function(c)
			return free(c) and can_apply(c,e) and (p.how=='grave' and c:IsAbleToGrave() or p.how~='grave' and c:IsAbleToRemove())
		end)
	end,
	from=function(p) return p.how=='from_gy' and LOCATION_GRAVE or L.real_loc[p.zone] end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		return enough(tp,R.Act.apply_spell_from.filter(e,p),R.Act.apply_spell_from.from(p),0,{n=1})
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local tc=choose(tp,R.Act.apply_spell_from.filter(e,p),R.Act.apply_spell_from.from(p),0,{n=1},HINTMSG_TARGET):GetFirst()
		if not tc then return 0 end
		local te=tc:CheckActivateEffect(false,true,false)
		local moved=p.how=='grave' and Duel.SendtoGrave(tc,REASON_EFFECT) or p.how~='grave' and Duel.Remove(tc,POS_FACEUP,REASON_EFFECT)
		if moved==0 then return 0 end
		Duel.ClearTargetCard()
		local target,operation=te:GetTarget(),te:GetOperation()
		tc:CreateEffectRelation(te)
		if target then target(te,tp,eg,ep,ev,re,r,rp,1) end
		Duel.BreakEffect()
		local g=Duel.GetChainInfo(0,CHAININFO_TARGET_CARDS)
		for one in (g or Group.CreateGroup()):Iter() do one:CreateEffectRelation(te) end
		if operation then operation(te,tp,eg,ep,ev,re,r,rp) end
		for one in (g or Group.CreateGroup()):Iter() do one:ReleaseEffectRelation(te) end
		tc:ReleaseEffectRelation(te)
		return 1
	end}
R.Act.protect_all={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	leave_behind(e,tp,p,PROTECTED_FROM[p.from],function(e1) protect(e1,p) end)
end}
--How many cards an action may take: a count of something on the board.
local COUNTED={
	your_monsters=function(tp) return Duel.GetFieldGroupCount(tp,LOCATION_MZONE,0) end,
	opp_monsters=function(tp) return Duel.GetFieldGroupCount(tp,0,LOCATION_MZONE) end,
	your_st=function(tp) return Duel.GetMatchingGroupCount(Card.IsSpellTrap,tp,LOCATION_ONFIELD,0,nil) end,
	attributes=function(tp) return Duel.GetMatchingGroup(Card.IsFaceup,tp,LOCATION_MZONE,0,nil):GetBinClassCount(Card.GetAttribute) end,
	types=function(tp) return Duel.GetMatchingGroup(Card.IsFaceup,tp,LOCATION_MZONE,0,nil):GetBinClassCount(Card.GetRace) end}
R.Act.move_up_to_count={cat=0,catf=function(p) return L.move_cat[p.to] or 0 end,
	filter=function(p) return names(p,function(c) return free(c) and L.real_can_move(c,p) end) end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		local l1,l2=L.real_locs(p)
		return COUNTED[p.count](tp)>0 and enough(tp,R.Act.move_up_to_count.filter(p),l1,l2,{n=1},e:GetHandler())
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local most=COUNTED[p.count](tp)
		if most==0 then return 0 end
		local l1,l2=L.real_locs(p)
		local g=choose(tp,R.Act.move_up_to_count.filter(p),l1,l2,{n=most,up_to=true},HINTMSG_TARGET,e:GetHandler())
		if #g==0 then return 0 end
		Duel.HintSelection(g)
		return L.real_move(g,p)
	end}
R.Act.hand_stays_revealed={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	leave_behind(e,tp,p,EFFECT_PUBLIC,function(e1)
		e1:SetTargetRange(p.who~='opp' and LOCATION_HAND or 0,p.who~='you' and LOCATION_HAND or 0)
	end)
end}
--p.what: battle, effect or any damage; p.change: none, half or double.
R.Act.damage_changes={cat=0,op=function(e,tp,eg,ep,ev,re,r,rp,p)
	leave_behind(e,tp,p,EFFECT_CHANGE_DAMAGE,function(e1)
		for_players(e1,p.who)
		e1:SetValue(function(_,_,value,reason)
			local hit=p.what=='any' or reason&(p.what=='battle' and REASON_BATTLE or REASON_EFFECT)~=0
			if not hit then return value end
			if p.change=='none' then return 0 end
			return p.change=='double' and value*2 or value//2
		end)
	end)
end}

--============ 13. more always-on blocks (Jan 1 2027)
R.Aura.first_destruction_saved=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(EFFECT_INDESTRUCTABLE_COUNT)
	e:SetTargetRange(L.real_locs(p))
	e:SetTarget(function(_,c) return L.real_sel(c,p) end)
	local reasons=({battle=REASON_BATTLE,effect=REASON_EFFECT})[p.by] or REASON_BATTLE|REASON_EFFECT
	e:SetValue(function(_,_,r) return r&reasons~=0 and 1 or 0 end)
end
R.Aura.also_attribute=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(EFFECT_ADD_ATTRIBUTE)
	e:SetTargetRange(L.real_locs(p))
	e:SetTarget(function(_,c) return L.real_sel(c,p) end)
	e:SetValue(p.new_attr)
end
R.Aura.also_type=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(EFFECT_ADD_RACE)
	e:SetTargetRange(L.real_locs(p))
	e:SetTarget(function(_,c) return L.real_sel(c,p) end)
	e:SetValue(p.new_race)
end
R.Aura.players_cannot=function(e,p)
	e:SetType(EFFECT_TYPE_FIELD)
	local stop=STOPPED[p.what][1]
	e:SetCode(stop[1])
	for_players(e,p.who)
	if stop[2] then stop[2](e) end
end
--This Spell or Trap itself: from the hand, or the turn it was Set, while the held conditions are true.
local function sooner(trap_code,quick_code)
	return {reg=function(c,_,p)
		local e=Effect.CreateEffect(c)
		e:SetType(EFFECT_TYPE_SINGLE)
		e:SetProperty(EFFECT_FLAG_SET_AVAILABLE)
		e:SetCode(c:IsTrap() and trap_code or quick_code)
		e:SetCondition(function(se) return states_hold(p.conds,se,se:GetHandlerPlayer()) end)
		c:RegisterEffect(e)
	end}
end
R.Rule.from_hand_if=sooner(EFFECT_TRAP_ACT_IN_HAND,EFFECT_QP_ACT_IN_NTPHAND)
--Your activations of the cards the piece names, and their effects, cannot be negated.
R.Rule.yours_not_negated={reg=function(c,_,p,range,cond)
	for _,code in ipairs{EFFECT_CANNOT_INACTIVATE,EFFECT_CANNOT_DISEFFECT} do
		local e=Effect.CreateEffect(c)
		e:SetType(EFFECT_TYPE_FIELD)
		e:SetCode(code)
		e:SetRange(range)
		if cond then e:SetCondition(cond) end
		e:SetValue(function(se,link)
			local te,player=Duel.GetChainInfo(link,CHAININFO_TRIGGERING_EFFECT,CHAININFO_TRIGGERING_PLAYER)
			return te~=nil and player==se:GetHandlerPlayer() and L.real_sel(te:GetHandler(),p)
		end)
		c:RegisterEffect(e)
	end
end}
R.Rule.no_response_to_yours={reg=function(c,_,p,range,cond)
	local e=Effect.CreateEffect(c)
	e:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS)
	e:SetCode(EVENT_CHAINING)
	e:SetRange(range)
	e:SetCondition(function(se,tp,_,_,_,re,_,rp)
		return rp==tp and L.real_sel(re:GetHandler(),p) and (not cond or cond(se))
	end)
	e:SetOperation(function() Duel.SetChainLimit(function(_,rp,tp) return rp==tp end) end)
	c:RegisterEffect(e)
end}
--This card gains p.amount for each different p.what among the cards the piece names.
R.Rule.stats_per_different={reg=function(c,_,p,range,cond)
	local function boost(code)
		local e=Effect.CreateEffect(c)
		e:SetType(EFFECT_TYPE_SINGLE)
		e:SetProperty(EFFECT_FLAG_SINGLE_RANGE)
		e:SetCode(code)
		e:SetRange(range)
		if cond then e:SetCondition(cond) end
		e:SetValue(function(se)
			local g=L.real_group(se:GetHandlerPlayer(),p)
			local bits=p.what=='attr' or p.what=='race'
			return (bits and g:GetBinClassCount(DIFFERENT[p.what]) or g:GetClassCount(DIFFERENT[p.what]))*p.amount
		end)
		c:RegisterEffect(e)
	end
	if p.stat~='DEF' then boost(EFFECT_UPDATE_ATTACK) end
	if p.stat~='ATK' then boost(EFFECT_UPDATE_DEFENSE) end
end}
--Special Summons itself without starting a Chain, as later monsters do: held conditions and costs, once per turn by name
--when p.once says so.
R.Rule.summon_self_if={reg=function(c,_,p)
	local e=Effect.CreateEffect(c)
	e:SetType(EFFECT_TYPE_FIELD)
	e:SetCode(EFFECT_SPSUMMON_PROC)
	e:SetProperty(EFFECT_FLAG_UNCOPYABLE)
	e:SetRange(p.zone=='gy' and LOCATION_GRAVE or LOCATION_HAND)
	if p.once then e:SetCountLimit(1,c:GetOriginalCode(),EFFECT_COUNT_CODE_OATH) end
	e:SetCondition(function(se,sc)
		if sc==nil then return true end
		local tp=sc:GetControler()
		return Duel.GetLocationCount(tp,LOCATION_MZONE)>0 and states_hold(p.conds,se,tp) and can_pay(p.costs,se,tp)
	end)
	e:SetOperation(function(se,tp) pay(p.costs,se,tp) end)
	c:RegisterEffect(e)
end}

--============ 14. Union Monsters and other cards equipped to a monster (Jan 1 2027)
local function equip_bonus(c,code,value,cond,set)
	local e=Effect.CreateEffect(c)
	e:SetType(EFFECT_TYPE_EQUIP)
	e:SetCode(code)
	if value~=nil then e:SetValue(value) end
	if cond then e:SetCondition(cond) end
	if set then set(e) end
	c:RegisterEffect(e)
end
R.Rule.union_stats={reg=function(c,_,p,_,cond)
	if p.stat~='DEF' then equip_bonus(c,EFFECT_UPDATE_ATTACK,p.amount,cond) end
	if p.stat~='ATK' then equip_bonus(c,EFFECT_UPDATE_DEFENSE,p.amount,cond) end
end}
--Effects the equipped monster is unaffected by.
local function immune_to(test)
	return {EFFECT_IMMUNE_EFFECT,function(se,te) return te:GetOwner()~=se:GetHandler():GetEquipTarget() and test(se,te) end}
end
local UNION_ABILITY={
	twice={EFFECT_EXTRA_ATTACK,1},all={EFFECT_ATTACK_ALL,1},direct={EFFECT_DIRECT_ATTACK},pierce={EFFECT_PIERCE},
	battle={EFFECT_INDESTRUCTABLE_BATTLE,1},effect={EFFECT_INDESTRUCTABLE_EFFECT,1},
	target={EFFECT_CANNOT_BE_EFFECT_TARGET,aux.tgoval},banish={EFFECT_BATTLE_DESTROY_REDIRECT,LOCATION_REMOVED},
	double={EFFECT_CHANGE_BATTLE_DAMAGE,aux.ChangeBattleDamage(1,DOUBLE_DAMAGE)},
	spells=immune_to(function(se,te) return te:IsSpellEffect() and te:GetOwnerPlayer()~=se:GetHandlerPlayer() end),
	traps=immune_to(function(se,te) return te:IsTrapEffect() and te:GetOwnerPlayer()~=se:GetHandlerPlayer() end),
	monsters=immune_to(function(se,te) return te:IsMonsterEffect() and te:GetOwnerPlayer()~=se:GetHandlerPlayer() end)}
R.Rule.union_ability={reg=function(c,_,p,_,cond)
	local code,value=table.unpack(UNION_ABILITY[p.ability])
	equip_bonus(c,code,value,cond)
end}
--When the held actions of an equipped card happen: the event, and whether it is about the monster it is equipped to.
local UNION_WHEN={
	destroys={EVENT_BATTLE_DESTROYING,function(ec,tp,eg) return eg:IsContains(ec) end},
	damage={EVENT_BATTLE_DAMAGE,function(ec,tp,eg,ep) return ep~=tp and eg:IsContains(ec) end},
	attack={EVENT_ATTACK_ANNOUNCE,function(ec) return Duel.GetAttacker()==ec end},
	attacked={EVENT_BE_BATTLE_TARGET,function(ec,tp,eg) return eg:IsContains(ec) end}}
R.Rule.union_when={reg=function(c,_,p,_,cond)
	local e=Effect.CreateEffect(c)
	e:SetCategory(category(p.acts))
	e:SetRange(LOCATION_SZONE)
	local when=UNION_WHEN[p.when]
	if when then
		e:SetType(EFFECT_TYPE_FIELD+(p.must and EFFECT_TYPE_TRIGGER_F or EFFECT_TYPE_TRIGGER_O))
		e:SetCode(when[1])
	else
		e:SetType(EFFECT_TYPE_IGNITION)
		e:SetCountLimit(1)
	end
	e:SetCondition(function(se,tp,eg,ep)
		local ec=se:GetHandler():GetEquipTarget()
		return ec~=nil and (not cond or cond(se)) and (not when or when[2](ec,tp,eg,ep))
	end)
	e:SetTarget(function(se,tp,eg,ep,ev,re,r,rp,chk)
		if chk==0 then return when~=nil and p.must or can_do(p.acts,se,tp,eg,ep,ev,re,r,rp) end
	end)
	e:SetOperation(function(se,tp,eg,ep,ev,re,r,rp) run(p.acts,nil,se,tp,eg,ep,ev,re,r,rp) end)
	c:RegisterEffect(e)
end}
--Equips a Union Monster from p.zone to a monster it can go to, as its own effect would.
local function union_host(uc,tp)
	return function(tc) return tc:IsFaceup() and tc~=uc and uc:CheckUnionTarget(tc) and aux.CheckUnionEquip(uc,tc) end
end
R.Act.equip_union_from={cat=CATEGORY_EQUIP,
	filter=function(tp,p)
		return names(p,function(c)
			return c:IsType(TYPE_UNION) and c:IsMonster() and free(c) and c:CheckUniqueOnField(tp) and not c:IsForbidden()
				and Duel.IsExistingMatchingCard(union_host(c,tp),tp,LOCATION_MZONE,0,1,c)
		end)
	end,
	check=function(e,tp,eg,ep,ev,re,r,rp,p)
		return Duel.GetLocationCount(tp,LOCATION_SZONE)>0 and enough(tp,R.Act.equip_union_from.filter(tp,p),L.real_locs(p),0,{n=1})
	end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		if Duel.GetLocationCount(tp,LOCATION_SZONE)<=0 then return 0 end
		local uc=choose(tp,R.Act.equip_union_from.filter(tp,p),L.real_locs(p),0,{n=1},HINTMSG_EQUIP):GetFirst()
		if not uc then return 0 end
		local tc=choose(tp,union_host(uc,tp),LOCATION_MZONE,0,{n=1},HINTMSG_FACEUP,uc):GetFirst()
		if not tc or not Duel.Equip(tp,uc,tc) then return 0 end
		aux.SetUnionState(uc)
		return 1
	end}
R.Act.summon_equipped={cat=CATEGORY_SPECIAL_SUMMON,
	filter=function(e,tp)
		return function(c)
			return c:GetEquipTarget()~=nil and c:GetOriginalType()&TYPE_MONSTER~=0 and c:IsCanBeSpecialSummoned(e,0,tp,true,false)
		end
	end,
	check=function(e,tp)
		return Duel.GetLocationCount(tp,LOCATION_MZONE)>0 and enough(tp,R.Act.summon_equipped.filter(e,tp),LOCATION_SZONE,0,{n=1})
	end,
	prep=function(e,tp) Duel.SetOperationInfo(0,CATEGORY_SPECIAL_SUMMON,nil,1,tp,LOCATION_SZONE) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p)
		local most=room(tp,p.n)
		if most==0 then return 0 end
		local g=choose(tp,R.Act.summon_equipped.filter(e,tp),LOCATION_SZONE,0,{n=most,up_to=true},HINTMSG_SPSUMMON)
		return #g>0 and Duel.SpecialSummon(g,0,tp,tp,true,false,POS_FACEUP) or 0
	end}
end
--============ relics (mod_relic_blocks.py): costs, moments and always-on blocks used without a card
--A stand-in for the effect's card, as RelicAct makes one.
function R.RelicCost(e,tp,p,paying)
	local c=R.Cost[p.k]
	if not paying then return c.check(e,tp,p) and true or false end
	c.pay(e,tp,p)
	return true
end
--Whether a moment block's own test holds; its event codes are listed by the relic's Lua (mod_blocks.py EVENT_CODES).
function R.RelicMoment(p,...)
	local evt=R.Event[p.k]
	if evt.build then evt=evt.build(p) end
	return not evt.con or evt.con(...) and true or false
end
--The relic actions that pick cards ("destroy 1 random monster your opponent controls") with settings of their own
--(mod relics' many, pick, where, what happens...). p: a selector (zone, side, kind...), p.to a real_move destination or
--summon, set or discard, p.n how many, p.random, p.position.
local RELIC_POSITION={attack=POS_FACEUP_ATTACK,defense=POS_FACEUP_DEFENSE,facedown=POS_FACEDOWN_DEFENSE}
local function relic_can(e,tp,p)
	if p.to=='summon' then
		return function(c)
			if not c:IsMonster() or not c:IsCanBeSpecialSummoned(e,0,tp,false,false) then return false end
			return not c:IsLocation(LOCATION_EXTRA) or Duel.GetLocationCountFromEx(tp,tp,nil,c)>0
		end
	elseif p.to=='set' then return function(c) return c:IsSpellTrap() and c:IsSSetable() end
	elseif p.to=='discard' then return function(c) return c:IsDiscardable(REASON_EFFECT) end end
	return function(c) return L.real_can_move(c,p) end
end
local function relic_cards(e,tp,p)
	local can=relic_can(e,tp,p)
	local l1,l2=L.real_locs(p)
	return Duel.GetMatchingGroup(names(p,function(c) return free(c) and can(c) end),tp,l1,l2,nil)
end
--The most cards it can take now: p.n, or fewer when there is no room for them.
local function relic_most(tp,p)
	return p.to=='summon' and room(tp,p.n) or p.n
end
function R.RelicCanMove(e,tp,p) return relic_most(tp,p)>0 and #relic_cards(e,tp,p)>0 end
--The most common message for each destination.
local RELIC_HINT={destroy=HINTMSG_DESTROY,hand=HINTMSG_ATOHAND,summon=HINTMSG_SPSUMMON,banish=HINTMSG_REMOVE,
	grave=HINTMSG_TOGRAVE,deck=HINTMSG_TODECK,set=HINTMSG_SET,discard=HINTMSG_DISCARD}
function R.RelicMove(e,tp,p)
	local g=relic_cards(e,tp,p)
	local most=math.min(relic_most(tp,p),#g)
	if most<=0 then return 0 end
	--a player discards by their own choice
	local chooser=p.to=='discard' and p.side=='opp' and 1-tp or tp
	if p.random then g=g:RandomSelect(tp,most)
	else
		Duel.Hint(HINT_SELECTMSG,chooser,RELIC_HINT[p.to] or HINTMSG_TARGET)
		g=g:Select(chooser,p.up_to and 1 or most,most,nil)
		Duel.HintSelection(g)
	end
	if p.to=='summon' then return Duel.SpecialSummon(g,0,tp,tp,false,false,RELIC_POSITION[p.position] or POS_FACEUP) end
	if p.to=='set' then return Duel.SSet(tp,g) end
	if p.to=='discard' then return Duel.SendtoGrave(g,REASON_EFFECT|REASON_DISCARD) end
	local hidden=g:Filter(function(c) return c:IsLocation(LOCATION_DECK|LOCATION_EXTRA) or c:IsFacedown() end,nil)
	local moved=L.real_move(g,p)
	if p.to=='hand' and #hidden>0 then Duel.ConfirmCards(1-tp,hidden) end
	return moved
end
--What the relic's actions can change, to know whether one did something ("and if you do"): LP, and where each card is
--with its name, position, ATK, DEF and Level.
function R.RelicBoard()
	local out={Duel.GetLP(0),Duel.GetLP(1)}
	for c in Duel.GetFieldGroup(0,LOCATION_ALL,LOCATION_ALL):Iter() do
		out[#out+1]=c:GetControler()..','..c:GetLocation()..','..c:GetSequence()..','..c:GetPosition()..','..c:GetCode()
		if c:IsLocation(LOCATION_MZONE) and c:IsFaceup() then out[#out+1]=c:GetAttack()..','..c:GetDefense()..','..c:GetLevel() end
	end
	return table.concat(out,';')
end
function R.RelicAura(p,tp,cond)
	local function make() return Effect.GlobalEffect() end
	local function register(e)
		--the relic's condition joins the block's own one, as on cards
		local own=e:GetCondition()
		if cond then e:SetCondition(own and function(...) return own(...) and cond(...) end or cond) end
		Duel.RegisterEffect(e,tp)
	end
	if p.k=='pay_lp_to' then return R.lp_tax(p,make,register) end
	local e=make()
	R.Aura[p.k](e,p)
	register(e)
end
