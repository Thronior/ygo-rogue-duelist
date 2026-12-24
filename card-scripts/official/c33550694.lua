--フュージョン・ゲート
--Fusion Gate
local s,id=GetID()
function s.initial_effect(c)
	--Activate
	local e1=Effect.CreateEffect(c)
	e1:SetType(EFFECT_TYPE_ACTIVATE)
	e1:SetCode(EVENT_FREE_CHAIN)
	c:RegisterEffect(e1)
	--fusion
	local e2=Effect.CreateEffect(c)
	e2:SetDescription(aux.Stringid(id,0))
	e2:SetCategory(CATEGORY_SPECIAL_SUMMON+CATEGORY_FUSION_SUMMON)
	e2:SetType(EFFECT_TYPE_IGNITION)
	e2:SetRange(LOCATION_FZONE)
	e2:SetProperty(EFFECT_FLAG_BOTH_SIDE)
	--Both players use this one effect, and the shared Fusion procedure keeps the first user's player number in it, so
	--it is built anew for each check (else it counted the opponent's free zones from their turn on)
	e2:SetTarget(function(...) return Fusion.SummonEffTG(nil,Card.IsAbleToRemove,nil,Fusion.BanishMaterial)(...) end)
	e2:SetOperation(function(...) return Fusion.SummonEffOP(nil,Card.IsAbleToRemove,nil,Fusion.BanishMaterial)(...) end)
	c:RegisterEffect(e2)
end