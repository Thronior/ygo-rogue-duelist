--沈黙の邪悪霊
--Dark Spirit of the Silent
local s,id=GetID()
function s.initial_effect(c)
	--Activate
	local e1=Effect.CreateEffect(c)
	e1:SetType(EFFECT_TYPE_ACTIVATE)
	e1:SetProperty(EFFECT_FLAG_CARD_TARGET)
	e1:SetCode(EVENT_FREE_CHAIN)
	e1:SetCondition(s.condition)
	e1:SetTarget(s.target)
	e1:SetOperation(s.activate)
	c:RegisterEffect(e1)
end
function s.condition(e,tp,eg,ep,ev,re,r,rp)
	return Duel.IsTurnPlayer(1-tp)
end
function s.target(e,tp,eg,ep,ev,re,r,rp,chk,chkc)
	if chkc then return false end
	local a=Duel.GetAttacker()
	if chk==0 then return a and a:IsCanBeEffectTarget(e) and Duel.IsExistingTarget(Card.IsFaceup,tp,0,LOCATION_MZONE,1,a) end
	Duel.SetTargetCard(a)
	Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_TARGET)
	local g=Duel.SelectTarget(tp,Card.IsFaceup,tp,0,LOCATION_MZONE,1,1,a)
	e:SetLabelObject(g:GetFirst())
end
function s.activate(e,tp,eg,ep,ev,re,r,rp)
	local tc=e:GetLabelObject()
	local attacker=Duel.GetAttacker()
	local target=Duel.GetAttackTarget()
	if Duel.NegateAttack() and tc:IsRelateToEffect(e) and tc:IsFaceup() then
		if tc:IsDefensePos() then
			Duel.ChangePosition(tc,POS_FACEUP_ATTACK)
		end
		if tc:CanAttack() and not tc:IsImmuneToEffect(e) then
			Duel.BreakEffect()
			Duel.CalculateDamage(tc,Duel.GetAttackTarget())
			-- Forced damage calculation resets the core's current attack state.
			-- Keep the original, successfully negated attacker from attacking again.
			if attacker and attacker:IsRelateToEffect(e) and attacker:IsLocation(LOCATION_MZONE) then
				local stop=Effect.CreateEffect(e:GetHandler())
				stop:SetType(EFFECT_TYPE_SINGLE)
				stop:SetProperty(EFFECT_FLAG_CANNOT_DISABLE+EFFECT_FLAG_IGNORE_IMMUNE)
				-- flag Dec 7 (b050c8f311): a monster that attacks every opponent's monster once each (Asura Priest) only
				-- used its attack on that target; it can still attack the others, so only that target is closed to it.
				if target and attacker:IsHasEffect(EFFECT_ATTACK_ALL) then
					stop:SetCode(EFFECT_CANNOT_SELECT_BATTLE_TARGET)
					stop:SetValue(function(_,c) return c==target end)
				else
					stop:SetCode(EFFECT_CANNOT_ATTACK)
				end
				stop:SetReset(RESET_EVENT+RESETS_STANDARD+RESET_PHASE+PHASE_END)
				attacker:RegisterEffect(stop)
			end
		end
	end
end