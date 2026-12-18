"""The user's fused relic of 2026-12-13: Grandmaster's Scroll = Ninja Scroll + Substitution Jutsu. Recipe is secret: never
in patch notes or in-game.

The user's effect: "ninjas monsters you control gains 500 atk and DEF, starts with a ninjutsu art of transformation, if a
ninja monster you control is destroyed by a card effect, special summon one ninja monster from your hand or GY in face-down
position". The starting card works as Metal Coating's Metalmorph: campaign_expansion adds one to the Deck when the Deck has
none, and the duel script moves it to the starting hand. Art: Ninja Grandmaster Sasuke, a card no other relic uses.
Same day (user): "make it so that you can only summon a ninja with a different name" (than the destroyed one).
"""

# key, name, rules text, illustration (card name), pieces (relic_fusions.FUSED rows; the price is the sum of the pieces)
FUSED = [
    (
        "grandmasters_scroll",
        "Grandmaster's Scroll",
        'Add 1 "Ninjitsu Art of Transformation" to your starting hand. "Ninja" monsters you control gain 500 ATK/DEF. If a "Ninja" monster you control is destroyed by a card effect: Special Summon 1 "Ninja" monster with a different name from your hand or GY in face-down Defense Position.',
        "Ninja Grandmaster Sasuke",
        ("ninja_scroll", "substitution_jutsu"),
    ),
]
FUSED_KEYS = frozenset(k for k, *_ in FUSED)
NINJA = 0x2B
TRANSFORMATION = 70861343  # Ninjitsu Art of Transformation


def grandmasters_scroll():
    """The Summon happens at the next adjustment outside a chain (as Storm Conduit's), so a Ninja destroyed in the middle of
    a chain never summons into a half-resolved chain; one Summon for each time Ninja monsters are destroyed, never with the
    name of a Ninja destroyed that time (its name on the field or in the GY)."""
    from approved_relic_effects import stat

    ninja = f"c:IsSetCard({NINJA})"
    start = f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() if Duel.IsExistingMatchingCard(Card.IsCode,0,LOCATION_HAND,0,1,nil,{TRANSFORMATION}) then return end local g=Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_DECK,0,nil,{TRANSFORMATION}) if #g>0 then Duel.SendtoHand(g:GetFirst(),0,REASON_RULE) end end) Duel.RegisterEffect(e,0) end"""
    revive = f"""do local pending={{}}
local function gone(c) return c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and c:IsReason(REASON_EFFECT) and (c:IsPreviousSetCard({NINJA}) or c:IsSetCard({NINJA})) end
local function can(c,e,names) return c:IsMonster() and c:IsSetCard({NINJA}) and not c:IsCode(table.unpack(names)) and c:IsCanBeSpecialSummoned(e,0,0,false,false,POS_FACEDOWN_DEFENSE) end
local d=Effect.GlobalEffect() d:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) d:SetCode(EVENT_DESTROYED)
d:SetCondition(function(e,tp,eg) return eg:IsExists(gone,1,nil) end)
d:SetOperation(function(e,tp,eg) local names={{}} for c in eg:Filter(gone,nil):Iter() do table.insert(names,c:GetPreviousCodeOnField()) table.insert(names,c:GetCode()) end table.insert(pending,names) end) Duel.RegisterEffect(d,0)
local a=Effect.GlobalEffect() a:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) a:SetCode(EVENT_ADJUST)
a:SetCondition(function() return #pending>0 and Duel.GetCurrentChain()==0 end)
a:SetOperation(function(e) local names=table.remove(pending,1) if Duel.GetLocationCount(0,LOCATION_MZONE)<1 then return end
 local g=Duel.GetMatchingGroup(aux.NecroValleyFilter(can),0,LOCATION_HAND|LOCATION_GRAVE,0,nil,e,names) if #g==0 then return end
 --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local s=g:Select(0,1,1,nil)
 --[[relic-hint]] Duel.SpecialSummon(s,0,0,0,false,false,POS_FACEDOWN_DEFENSE) end) Duel.RegisterEffect(a,0) end"""
    return "\n".join(
        (
            start,
            stat("EFFECT_UPDATE_ATTACK", 500, ninja),
            stat("EFFECT_UPDATE_DEFENSE", 500, ninja),
            revive,
        )
    )


def fused(key):
    if key == "grandmasters_scroll":
        return grandmasters_scroll()
    return None
