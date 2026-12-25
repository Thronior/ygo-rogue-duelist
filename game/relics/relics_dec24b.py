"""The user's second set of picks of 2026-12-24 from the Dec 23 Discord relic suggestion sheets (#32-#56, D:/Codex
Exports/Relic suggestions/2026-12-23), with the user's changes: 11 relics and 2 fused relics. Recipes are secret: never in
patch notes or in-game.

- Shen's weak-monster set, the "Level 3 or lower Normal Monster" parts changed to monsters with 1 to 500 original ATK
  (WEAK_ATK): #32 Revenge of the Mokey Mokey, #39 Hearts and Wings (destruction only, summons a weak monster), #40
  Blissfully Unaware and their fused relic #41 The Weak United. They weigh by the Deck's monsters with 1 to 1000 ATK, a weight
  group of their own (relic_affinity 'weak_atk').
- Sonnybc's Fusion set: #36 Rapid Morph (Tribute 1 material instead of Polymerization), #37 Instant Morph (equips a material
  from the GY) and their fused relic #38 Super Metamorphosis (equips any monsters from the GY).
- #35 Impossible Shuffle (Hoshigan): a Main Deck of up to DECK_LIMIT cards (mod_deck_rules.main_max, deck-minimum.js).
- #42 Regenerating Limbs (Prunk44): an Exodia piece discarded from the hand brings another copy from the Deck.
- #46 Doppelganger (RockmanEXE220x, user's effect): 1 more copy of 5 random Deck cards when acquired (acquired below).
- #49 Deal with the Devil (arase's wish, user's effect): shadow relics in the shop's relic slots (devil_stock, devil_bought).
- #50 Take it Steady (UberTrainer3000): no Slow Duel penalty; offered only after the run lost STEADY_MIN coins to it.
- #56 Gun (Holypunisher's name, user's effect): 1 in GUN_ODDS to win during your first Standby Phase, with the green screen
  clip (android/web/src/duel/gun-win.js).
"""

import random
import re

from game_types import Rng, Run

# key, name, price, rules text, illustration (card name or relic-custom-art.json image), tag
ROWS = [
    (
        "revenge_of_the_mokey_mokey",
        "Revenge of the Mokey Mokey",
        100,
        "Once per Duel, if a monster you control with 1 to 500 original ATK is destroyed: Special Summon that monster in Attack Position. Its original ATK becomes 3000, and its effects are negated.",
        "Mokey Mokey",
        "summon",
    ),
    (
        "hearts_and_wings",
        "Hearts and Wings",
        90,
        "Once per turn, if a monster you control with 1 to 500 original ATK is destroyed: You can Special Summon 1 monster with 1 to 500 original ATK from your Deck.",
        "Mokey Mokey",
        "summon",
    ),
    (
        "blissfully_unaware",
        "Blissfully Unaware",
        80,
        "You take no battle damage from battles involving monsters you control with 1 to 500 original ATK.",
        "Mokey Mokey",
        "defense",
    ),
    (
        "rapid_morph",
        "Rapid Morph",
        90,
        'You can Fusion Summon a Level 6 or lower Fusion Monster from your Extra Deck by Tributing 1 monster you control that is one of its Fusion Materials, without "Polymerization" or its other Fusion Materials.',
        "Fusionist",
        "summon",
    ),
    (
        "instant_morph",
        "Instant Morph",
        120,
        "When you Fusion Summon a Level 6 or lower Fusion Monster: Equip 1 monster used as its Fusion Material from your GY to it. It gains ATK equal to half the equipped monster's original ATK, and if it would be destroyed, destroy that equipped monster instead.",
        "Rose Spectre of Dunn",
        "offense",
    ),
    (
        "impossible_shuffle",
        "Impossible Shuffle",
        60,
        "Your Main Deck can contain up to 500 cards.",
        "Card Shuffle",
        "defense",
    ),
    (
        "regenerating_limbs",
        "Regenerating Limbs",
        80,
        'Each time a "Forbidden One" monster is sent from your hand to the GY: Add 1 card with the same name from your Deck to your hand.',
        "Left Arm of the Forbidden One",
        "draw",
    ),
    (
        "doppelganger",
        "Doppelganger",
        90,
        "When you acquire this relic: Add 1 more copy of 5 random cards from the Deck you used in your previous Duel to your card pool.",
        "Copycat",
        "economy",
    ),
    (
        "deal_with_the_devil",
        "Deal with the Devil",
        200,
        "Each relic slot in your shop has a 1 in 5 chance to offer a shadow relic instead. The first shadow relic you buy this way costs 10 coins, and each one after that costs twice as much as the last.",
        "Contract with the Dark Master",
        "economy",
    ),
    (
        "take_it_steady",
        "Take it Steady",
        150,
        "The Slow Duel penalty no longer applies to your post-Duel rewards.",
        "Time Wizard",
        "economy",
    ),
    (
        "gun",
        "Gun",
        200,
        "During your first Standby Phase of the Duel: You have a 1 in 10 chance to win the Duel.",
        "Barrel Dragon",
        "offense",
    ),
]
# key, name, rules text, illustration, pieces (relic_fusions.FUSED rows; the price is the sum of the pieces)
FUSED = [
    (
        "the_weak_united",
        "The Weak United",
        "Once per turn, if a monster you control with 1 to 500 original ATK leaves the field: You can Special Summon 1 monster with 1 to 500 original ATK from your Deck or GY; its original ATK becomes 3000. While you control only monsters with 1 to 500 original ATK, you take no battle or effect damage.",
        "Mokey Mokey",
        ("revenge_of_the_mokey_mokey", "hearts_and_wings", "blissfully_unaware"),
    ),
    (
        "super_metamorphosis",
        "Super Metamorphosis",
        'Level 6 or lower Fusion Monsters you control gain 500 ATK/DEF. You can Fusion Summon them by Tributing 1 monster you control that is one of their Fusion Materials, without "Polymerization" or their other Fusion Materials. When you Fusion Summon one: You can equip monsters from your GY to it, up to the number of Fusion Materials used for its Summon; it gains ATK equal to their original ATK. If it would be destroyed, return 1 of those equipped monsters to your hand instead.',
        "Metamorphosis",
        ("instant_morph", "rapid_morph"),
    ),
]
# Pictures from the Discord posts (relic-custom-art.json): Shen's cutouts keep their transparent backgrounds.
CUSTOM_ART = {
    "revenge_of_the_mokey_mokey": "Revenge of the Mokey Mokey.png",
    "hearts_and_wings": "Hearts and Wings.png",
    "blissfully_unaware": "Blissfully Unaware.png",
    "the_weak_united": "The Weak United.png",
    "take_it_steady": "Take it Steady.png",
}
KEYS = frozenset(k for k, *_ in ROWS)
FUSED_KEYS = frozenset(k for k, *_ in FUSED)
WEAK_KEYS = ("revenge_of_the_mokey_mokey", "hearts_and_wings", "blissfully_unaware")
FUSION_KEYS = ("rapid_morph", "instant_morph")
# Relics whose effect lives outside the duel, or that a PvP Draft must not have (an instant win): never in Draft
# (draft_relics.NOT_IN_DUEL).
NOT_IN_DUEL = (
    "impossible_shuffle",
    "doppelganger",
    "deal_with_the_devil",
    "take_it_steady",
    "gun",
)
WEAK_ATK = (
    500  # "1 to 500 original ATK" (user: "500 or less original ATK but more than 0")
)
FUSION_LEVEL = 6  # Level 6 or lower Fusion Monsters
REVENGE_ATK = 3000  # the original ATK a revived weak monster gets
SUPER_BOOST = 500  # Super Metamorphosis's ATK/DEF gain
DECK_LIMIT = 500  # Impossible Shuffle's Main Deck maximum (user: "just in case having too many cards might break the game")
DOPPELGANGER_CARDS = 5  # Deck cards Doppelganger copies
LAST_DUEL_DECK = "last_duel_deck"  # run key: the Main Deck of the previous Duel, which Doppelganger copies from
DEVIL_CHANCE = (
    0.2  # a relic slot's chance to hold a shadow relic under Deal with the Devil
)
DEVIL_FIRST_PRICE = 10  # the first one; each later one costs twice the last
DEVIL_MAX_PRICE = (
    900_000  # the doubling stops here and the price stays at it (user, Dec 24)
)
STEADY_MIN = 100  # coins a run must lose to the Slow Duel penalty before Take it Steady can be offered
STEADY_CAP = 5.0  # its weight grows with the coins lost (x1 at STEADY_MIN), up to this
GUN_ODDS = 10  # 1 in GUN_ODDS
GUN_WIN_REASON = 0x70  # the win reason Gun's Duel.Win uses (no EDOPro card uses it); gun-win.js plays the clip for it
FORBIDDEN_ONE = (
    "Exodia the Forbidden One",
    "Right Arm of the Forbidden One",
    "Left Arm of the Forbidden One",
    "Right Leg of the Forbidden One",
    "Left Leg of the Forbidden One",
)
TYPE_MONSTER, TYPE_FUSION, TYPE_TOKEN = 0x1, 0x40, 0x4000


def is_piece(card) -> bool:
    """One of the five "Forbidden One" monsters (Regenerating Limbs' cards)."""
    return card["name"] in FORBIDDEN_ONE


def is_small_fusion(card) -> bool:
    """A Level 6 or lower Fusion Monster (the Fusion relics' cards)."""
    return (
        bool(card["data"]["type"] & TYPE_FUSION)
        and 0 < int(card.get("level") or 0) <= FUSION_LEVEL
    )


# Shop offers: only once the card pool holds a card these relics work with (archetype_relics.CARD_THEMES).
THEMES = {"regenerating_limbs": is_piece, **{k: is_small_fusion for k in FUSION_KEYS}}


def install(artifact) -> None:
    """Register the relics of ROWS with the relic table (artifact is the relic builder it is given)."""
    for key, name, price, text, art, tag in ROWS:
        artifact(key, name, price, text, art, "dec24b_" + key, 0, tag)


# ---- duel scripts ------------------------------------------------------------------------------------------------------
# Lua test of c: a monster with 1 to 500 original ATK (GetBaseAttack: "original ATK", printed unless an effect changed it).
WEAK = f"local function weak(c) local a=c:GetBaseAttack() return c:IsMonster() and a>0 and a<={WEAK_ATK} end"
# Lua test of c: your monster that just left the field (destroyed only with `destroyed`), with 1 to 500 original ATK.
LEFT = "local function left(c,destroyed) return c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and weak(c) and (not destroyed or c:IsReason(REASON_DESTROY)) end"


def _base_attack(value) -> str:
    """Lua: tc's original ATK becomes `value` while it stays face-up. Dec 24: the effect is the relic's, so negating tc
    does not switch it off (EFFECT_FLAG_CANNOT_DISABLE; effects tc owns stop while tc is negated, effect.cpp is_available).
    """
    return f"local b=Effect.CreateEffect(tc) b:SetType(EFFECT_TYPE_SINGLE) b:SetCode(EFFECT_SET_BASE_ATTACK) b:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) b:SetValue({value}) b:SetReset(RESET_EVENT|RESETS_STANDARD) tc:RegisterEffect(b)"


def _on_leave(events, condition, operation) -> str:
    """Lua: a continuous effect for each event code in `events`, running `operation` when `condition` (eg in scope) holds."""
    out = ""
    for code in events:
        out += f"""
do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode({code})
e:SetCondition(function(e,tp,eg) return {condition} end) e:SetOperation(function(e,tp,eg) {operation} end) Duel.RegisterEffect(e,0) end"""
    return out


def revenge() -> str:
    """Once per Duel: your destroyed weak monster comes back from the GY (or face-up from banishment) in Attack Position with
    3000 original ATK and its effects negated. Mandatory, as the text reads. Dec 24: the negation and the 3000 are
    CANNOT_DISABLE, or the negation switched itself and the 3000 off and on at every check (flags 663e9650, cc97e850).
    """
    ok = "c:IsLocation(LOCATION_GRAVE) or (c:IsLocation(LOCATION_REMOVED) and c:IsFaceup())"
    back = f"function(c) return left(c,true) and ({ok}) and c:IsCanBeSpecialSummoned(e,0,0,false,false,POS_FACEUP_ATTACK) end"
    return (
        f"do local done=false {WEAK} {LEFT}"
        + _on_leave(
            ("EVENT_TO_GRAVE", "EVENT_REMOVE"),
            f"not done and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and eg:IsExists({back},1,nil)",
            f"""local tc=eg:Filter({back},nil):GetFirst() if done or not tc then return end done=true
 --[[relic-hint]] if Duel.SpecialSummonStep(tc,0,0,0,false,false,POS_FACEUP_ATTACK) then {_base_attack(REVENGE_ATK)}
 local d=Effect.CreateEffect(tc) d:SetType(EFFECT_TYPE_SINGLE) d:SetCode(EFFECT_DISABLE) d:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) d:SetReset(RESET_EVENT|RESETS_STANDARD) tc:RegisterEffect(d)
 local x=d:Clone() x:SetCode(EFFECT_DISABLE_EFFECT) tc:RegisterEffect(x) end Duel.SpecialSummonComplete()""",
        )
        + " end"
    )


def weak_summon(places, destroyed, boosted) -> str:
    """Once per turn, when your weak monster leaves the field (is destroyed, with `destroyed`): you may Special Summon 1 weak
    monster from `places` (a Lua LOCATION_ mask); `boosted`: its original ATK becomes 3000 (The Weak United).
    """
    pick = "function(c) return weak(c) and c:IsCanBeSpecialSummoned(e,0,0,false,false) and not c:IsHasEffect(EFFECT_NECRO_VALLEY) end"
    gone = f"function(c) return left(c,{'true' if destroyed else 'false'}) end"
    boost = _base_attack(REVENGE_ATK) if boosted else ""
    events = ("EVENT_TO_GRAVE", "EVENT_REMOVE") if destroyed else ("EVENT_LEAVE_FIELD",)
    return (
        f"do local used=-1 {WEAK} {LEFT}"
        + _on_leave(
            events,
            f"used~=Duel.GetTurnCount() and eg:IsExists({gone},1,nil) and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({pick},0,{places},0,1,nil)",
            f"""if used==Duel.GetTurnCount() then return end
 --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end used=Duel.GetTurnCount()
 Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local tc=Duel.SelectMatchingCard(0,{pick},0,{places},0,1,1,nil):GetFirst() if not tc then return end
 --[[relic-hint]] if Duel.SpecialSummonStep(tc,0,0,0,false,false,POS_FACEUP) then {boost} end Duel.SpecialSummonComplete()""",
        )
        + " end"
    )


def no_weak_battle_damage() -> str:
    """Blissfully Unaware: no battle damage to you from battles involving your weak monsters."""
    return f"""do {WEAK} local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_AVOID_BATTLE_DAMAGE) e:SetTargetRange(LOCATION_MZONE,0)
e:SetTarget(function(e,c) return c:IsFaceup() and weak(c) end) e:SetValue(1) Duel.RegisterEffect(e,0) end"""


def weak_only_shield() -> str:
    """The Weak United: no battle or effect damage while every monster you control (at least one) is a weak monster."""
    return f"""do {WEAK}
local function only() local g=Duel.GetFieldGroup(0,LOCATION_MZONE,0) return #g>0 and not g:IsExists(function(c) return not (c:IsFaceup() and weak(c)) end,1,nil) end
local b=Effect.GlobalEffect() b:SetType(EFFECT_TYPE_FIELD) b:SetCode(EFFECT_AVOID_BATTLE_DAMAGE) b:SetProperty(EFFECT_FLAG_PLAYER_TARGET) b:SetTargetRange(1,0) b:SetCondition(only) b:SetValue(1) Duel.RegisterEffect(b,0)
local c=Effect.GlobalEffect() c:SetType(EFFECT_TYPE_FIELD) c:SetCode(EFFECT_CHANGE_DAMAGE) c:SetProperty(EFFECT_FLAG_PLAYER_TARGET) c:SetTargetRange(1,0) c:SetCondition(only)
c:SetValue(function(e,re,val,r) if (r&REASON_EFFECT)~=0 then return 0 end return val end) Duel.RegisterEffect(c,0)
local n=c:Clone() n:SetCode(EFFECT_NO_EFFECT_DAMAGE) Duel.RegisterEffect(n,0) end"""


_RACES = (
    "Spellcaster",
    "Dragon",
    "Zombie",
    "Warrior",
    "Beast-Warrior",
    "Beast",
    "Winged Beast",
    "Fiend",
    "Fairy",
    "Insect",
    "Dinosaur",
    "Reptile",
    "Fish",
    "Sea Serpent",
    "Aqua",
    "Pyro",
    "Thunder",
    "Rock",
    "Plant",
    "Machine",
    "Psychic",
    "Divine-Beast",
)
_ATTRIBUTES = ("EARTH", "WATER", "FIRE", "WIND", "LIGHT", "DARK", "DIVINE")


def _race_constant(name) -> str:
    return "RACE_" + name.upper().replace("-", "").replace(" ", "")


def materials(card):
    """(material card ids, Lua race mask, Lua attribute mask) written in the first line of Fusion Monster card's text."""
    import campaign as g

    line = (card.get("desc") or "").split("\n")[0]
    codes = sorted(
        {
            g.BY_NAME[name]["id"]
            for name in re.findall(r'"([^"]+)"', line)
            if name in g.BY_NAME
        }
    )
    rest = re.sub(r'"[^"]*"', "", line)
    races, taken = [], rest
    for race in sorted(_RACES, key=len, reverse=True):
        if re.search(rf"\b{re.escape(race)}(?:-Type)? monsters?\b", taken):
            races.append(_race_constant(race))
            taken = taken.replace(race, "")
    attributes = [
        "ATTRIBUTE_" + a for a in _ATTRIBUTES if re.search(rf"\b{a} monsters?\b", rest)
    ]
    return codes, "|".join(races) or "0", "|".join(attributes) or "0"


def material_table() -> str:
    """Lua table M: Level 6 or lower Fusion Monster id -> {c={material ids}, r=race mask, a=attribute mask}."""
    import campaign as g

    rows = []
    for card in g.CARDS:
        if not is_small_fusion(card):
            continue
        codes, races, attributes = materials(card)
        if codes or races != "0" or attributes != "0":
            rows.append(
                f"[{card['id']}]={{c={{{','.join(map(str, codes))}}},r={races},a={attributes}}}"
            )
    return "local M={" + ",".join(rows) + "}"


def tribute_fusion() -> str:
    """Rapid Morph: a summon procedure on each Level 6 or lower Fusion Monster in the Extra Deck (each_card, as Soul Fusion):
    Tribute 1 face-up monster you control that its text names as a material (by name, Type or Attribute); it is Fusion
    Summoned with that monster as its only material."""
    from approved_relic_effects import each_card

    start, finish = each_card(
        "fc",
        "Duel.GetMatchingGroup(Card.IsType,0,LOCATION_EXTRA,0,nil,TYPE_FUSION)",
    )
    return f"""do local D=(_G and _G.Duel) or Duel {material_table()}
local function mat(fc,c) local m=M[fc:GetOriginalCode()] if not m then return false end
 for _,x in ipairs(m.c) do if c:IsCode(x) then return true end end
 return (m.r~=0 and c:IsRace(m.r)) or (m.a~=0 and c:IsAttribute(m.a)) end
local function cand(c,fc,tp) return c:IsFaceup() and mat(fc,c) and c:IsReleasable() and c:IsCanBeFusionMaterial(fc) and D.GetLocationCountFromEx(tp,tp,c,fc)>0 end
{start}
 if M[fc:GetOriginalCode()] and fc:IsLevelBelow({FUSION_LEVEL}) then
 local e=Effect.CreateEffect(fc) e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SPSUMMON_PROC) e:SetProperty(EFFECT_FLAG_UNCOPYABLE) e:SetRange(LOCATION_EXTRA) e:SetValue(SUMMON_TYPE_FUSION)
 e:SetCondition(function(e,c) if c==nil then return true end local tp=c:GetControler() return D.IsExistingMatchingCard(cand,tp,LOCATION_MZONE,0,1,nil,c,tp) end)
 e:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk,c)
  local g=D.GetMatchingGroup(cand,tp,LOCATION_MZONE,0,nil,c,tp) if #g==0 then return false end
  Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_RELEASE) local s=g:Select(tp,1,1,true,nil)
  if not s or #s==0 then return false end s:KeepAlive() e:SetLabelObject(s) return true end)
 e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c) local s=e:GetLabelObject() if not s then return end --[[relic-hint]]
  c:SetMaterial(s) Duel.Release(s,REASON_COST|REASON_MATERIAL|REASON_FUSION) s:DeleteGroup() e:SetLabelObject(nil) end)
 fc:RegisterEffect(e) end
{finish} end"""


# Lua: equip monster mc to fc as an Equip Card that gives `atk` ATK, and (with sub) is destroyed in fc's place.
EQUIP = """local function equip(mc,fc,atk,sub) if not Duel.Equip(0,mc,fc,true) then return false end
 local l=Effect.CreateEffect(fc) l:SetType(EFFECT_TYPE_SINGLE) l:SetCode(EFFECT_EQUIP_LIMIT) l:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) l:SetReset(RESET_EVENT|RESETS_STANDARD) l:SetValue(function(e,c) return c==e:GetOwner() end) mc:RegisterEffect(l)
 local a=Effect.CreateEffect(mc) a:SetType(EFFECT_TYPE_EQUIP) a:SetCode(EFFECT_UPDATE_ATTACK) a:SetValue(atk) a:SetReset(RESET_EVENT|RESETS_STANDARD) mc:RegisterEffect(a)
 if sub then local s=Effect.CreateEffect(mc) s:SetType(EFFECT_TYPE_EQUIP) s:SetCode(EFFECT_DESTROY_SUBSTITUTE) s:SetValue(function(e,re,r) return (r&(REASON_BATTLE|REASON_EFFECT))~=0 end) s:SetReset(RESET_EVENT|RESETS_STANDARD) mc:RegisterEffect(s) end
 return true end"""
# Lua: Level 6 or lower Fusion Monsters you just Fusion Summoned (eg in scope).
SMALL_FUSION = f"local function fused(c) return c:IsControler(0) and c:IsFaceup() and c:IsSummonType(SUMMON_TYPE_FUSION) and c:IsLevelBelow({FUSION_LEVEL}) end"


def equip_material() -> str:
    """Instant Morph: when you Fusion Summon a small Fusion Monster, 1 of its materials in your GY is equipped to it: half
    that monster's original ATK, destroyed in its place."""
    from approved_relic_effects import event

    grave = "function(m) return m:IsLocation(LOCATION_GRAVE) and m:IsControler(0) and m:IsMonster() and not m:IsForbidden() and not m:IsHasEffect(EFFECT_NECRO_VALLEY) end"
    return (
        f"do {EQUIP} {SMALL_FUSION}\n"
        + event(
            "EVENT_SPSUMMON_SUCCESS",
            f"""for fc in eg:Filter(fused,nil):Iter() do local mg=fc:GetMaterial():Filter({grave},nil)
 if #mg>0 and Duel.GetLocationCount(0,LOCATION_SZONE)>0 and fc:IsLocation(LOCATION_MZONE) then
  Duel.Hint(HINT_SELECTMSG,0,HINTMSG_EQUIP) local mc=mg:Select(0,1,1,nil):GetFirst()
  --[[relic-hint]] equip(mc,fc,math.floor(mc:GetBaseAttack()/2),true) end end""",
            "eg:IsExists(fused,1,nil)",
        )
        + " end"
    )


def super_equip() -> str:
    """Super Metamorphosis: when you Fusion Summon a small Fusion Monster, you can equip monsters from your GY to it, up to
    its material count, each giving its original ATK; if it would be destroyed, 1 of them goes back to the hand instead.
    """
    from approved_relic_effects import event

    grave = "function(m) return m:IsMonster() and not m:IsForbidden() and not m:IsHasEffect(EFFECT_NECRO_VALLEY) end"
    keep = """local r=Effect.CreateEffect(fc) r:SetType(EFFECT_TYPE_SINGLE|EFFECT_TYPE_CONTINUOUS) r:SetCode(EFFECT_DESTROY_REPLACE) r:SetProperty(EFFECT_FLAG_SINGLE_RANGE) r:SetRange(LOCATION_MZONE) r:SetReset(RESET_EVENT|RESETS_STANDARD)
  r:SetTarget(function(e,tp,eg,ep,ev,re,rr,rp,chk) local c=e:GetHandler() local q=c:GetEquipGroup():Filter(function(x) return mine[x]==c and x:IsAbleToHand() end,nil)
   if chk==0 then return not c:IsReason(REASON_REPLACE) and #q>0 end
   Duel.Hint(HINT_SELECTMSG,0,HINTMSG_RTOHAND) local x=q:Select(0,1,1,nil) --[[relic-hint]] Duel.SendtoHand(x,nil,REASON_EFFECT|REASON_REPLACE) return true end)
  fc:RegisterEffect(r)"""
    return (
        f"do local mine={{}} {EQUIP} {SMALL_FUSION}\n"
        + event(
            "EVENT_SPSUMMON_SUCCESS",
            f"""for fc in eg:Filter(fused,nil):Iter() do
 local g=Duel.GetMatchingGroup({grave},0,LOCATION_GRAVE,0,nil) local most=fc:GetMaterialCount() if most<1 then most=1 end if #g<most then most=#g end local zones=Duel.GetLocationCount(0,LOCATION_SZONE) if zones<most then most=zones end
 if most>0 and fc:IsLocation(LOCATION_MZONE) then
  --[[relic-ask]] if Duel.SelectYesNo(0,94) then
  Duel.Hint(HINT_SELECTMSG,0,HINTMSG_EQUIP) local s=g:Select(0,1,most,nil) --[[relic-hint]]
  for mc in s:Iter() do if equip(mc,fc,mc:GetBaseAttack(),false) then mine[mc]=fc end end
  {keep} end end end""",
            "eg:IsExists(fused,1,nil)",
        )
        + " end"
    )


def regenerating_limbs() -> str:
    """Each time a "Forbidden One" monster goes from your hand to the GY: another card with its name from the Deck to the hand."""
    import campaign as g

    from approved_relic_effects import event

    ids = ",".join(str(g.BY_NAME[n]["id"]) for n in FORBIDDEN_ONE if n in g.BY_NAME)
    gone = f"function(c) return c:IsPreviousLocation(LOCATION_HAND) and c:IsPreviousControler(0) and c:IsControler(0) and c:IsOriginalCode({ids}) end"
    return event(
        "EVENT_TO_GRAVE",
        f"""for c in eg:Filter({gone},nil):Iter() do local code=c:GetCode()
 local tc=Duel.GetFirstMatchingCard(function(x) return x:IsCode(code) and x:IsAbleToHand() end,0,LOCATION_DECK,0,nil)
 if tc then --[[relic-hint]] Duel.SendtoHand(tc,0,REASON_EFFECT) Duel.ConfirmCards(1,tc) end end""",
        f"eg:IsExists({gone},1,nil)",
    )


def gun() -> str:
    """During your first Standby Phase: 1 in 10 to win at once. The win names the "gun" animation (win-source.js)."""
    return f"""do local done=false local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY)
e:SetCondition(function() return not done and Duel.GetTurnPlayer()==0 end)
e:SetOperation(function() done=true if Duel.GetRandomNumber(1,{GUN_ODDS})==1 then --[[relic-hint]] Duel.Win(0,{GUN_WIN_REASON},"gun") end end)
Duel.RegisterEffect(e,0) end"""


def effect(kind: str):
    """Lua for one of this file's relics ('dec24b_<key>'), '' when it has no duel script, None when the kind is not one of
    this file's."""
    if not kind.startswith("dec24b_"):
        return None
    key = kind[7:]
    if key == "revenge_of_the_mokey_mokey":
        return revenge()
    if key == "hearts_and_wings":
        return weak_summon("LOCATION_DECK", True, False)
    if key == "blissfully_unaware":
        return no_weak_battle_damage()
    if key == "rapid_morph":
        return tribute_fusion()
    if key == "instant_morph":
        return equip_material()
    if key == "regenerating_limbs":
        return regenerating_limbs()
    if key == "gun":
        return gun()
    return ""  # Impossible Shuffle, Doppelganger, Deal with the Devil, Take it Steady: outside the duel.


def fused(key: str):
    """The fused relics' rules (relic_fusions.effect hands their keys here)."""
    from approved_relic_effects import stat

    if key == "the_weak_united":
        return "\n".join(
            (
                weak_summon("LOCATION_DECK|LOCATION_GRAVE", False, True),
                weak_only_shield(),
            )
        )
    if key == "super_metamorphosis":
        small = f"c:IsType(TYPE_FUSION) and c:IsLevelBelow({FUSION_LEVEL})"
        return "\n".join(
            (
                stat("EFFECT_UPDATE_ATTACK", SUPER_BOOST, small),
                stat("EFFECT_UPDATE_DEFENSE", SUPER_BOOST, small),
                tribute_fusion(),
                super_equip(),
            )
        )
    return None


# ---- outside the duel --------------------------------------------------------------------------------------------------
def has(run: Run, key: str) -> bool:
    import approved_relics as ar

    return ar.has(run, key)


def deck_limit(run: Run, base: int) -> int:
    """Impossible Shuffle: the Main Deck maximum becomes DECK_LIMIT (mod_deck_rules.main_max)."""
    return max(base, DECK_LIMIT) if has(run, "impossible_shuffle") else base


def eligible(run: Run, key: str):
    """False when this file's relic `key` cannot be offered to the run, None for keys that are not this file's."""
    if key not in KEYS:
        return None
    import random_cards
    from content import CHARACTERS

    character = CHARACTERS[run["character"]]
    builds = not (
        character.get("copycat")
        or character.get("engine_deck")
        or random_cards.has_pool(run)
    )
    if key in ("impossible_shuffle", "doppelganger") and not builds:
        return False
    if key == "deal_with_the_devil" and (
        run.get("history_mode") == "tag" or run.get("challenge_level") == -1
    ):
        return False
    if key == "take_it_steady" and int(run.get("slow_duel_lost", 0) or 0) < STEADY_MIN:
        return False
    return True


def weight(key: str, run: Run) -> float:
    """Take it Steady weighs more the more coins the Slow Duel penalty took this run (x1 at STEADY_MIN, up to STEADY_CAP)."""
    if key != "take_it_steady":
        return 1.0
    return min(
        STEADY_CAP, max(1.0, int(run.get("slow_duel_lost", 0) or 0) / STEADY_MIN)
    )


def acquired(run: Run, key: str, rng: Rng = random):
    """Doppelganger's card ids for the card pool when it is acquired: 1 more copy of 5 random different cards of the
    Deck you used in your previous Duel (Sigma on Discord, 2026-12-25: emptying the Deck down to 5 cards before buying
    it picked them). Before the run's first Duel it uses the current Deck."""
    if key != "doppelganger":
        return []
    import campaign as g

    cards = sorted(set(run.get(LAST_DUEL_DECK) or g.deck(run)))
    return rng.sample(cards, min(DOPPELGANGER_CARDS, len(cards)))


def remember_duel_deck(run: Run) -> None:
    """Called when a Duel ends: the Main Deck it was played with, for Doppelganger."""
    import campaign as g

    run[LAST_DUEL_DECK] = list(g.deck(run))


def slow_penalty(run: Run, tally: dict) -> None:
    """After a won duel: Take it Steady takes the Slow Duel line away; otherwise the coins it took count towards the run's
    run['slow_duel_lost'] (Take it Steady's offer)."""
    lost = -int(tally.get("Slow duel", 0) or 0)
    if lost <= 0:
        return
    if has(run, "take_it_steady"):
        tally.pop("Slow duel")
        return
    run["slow_duel_lost"] = int(run.get("slow_duel_lost", 0) or 0) + lost


def devil_price(run: Run) -> int:
    """The price of the next shadow relic bought through Deal with the Devil: 10, then 20, 40, 80... up to DEVIL_MAX_PRICE."""
    bought = int(run.get("devil_bought", 0) or 0)
    if (
        bought >= DEVIL_MAX_PRICE.bit_length()
    ):  # already past the cap: skip the huge power
        return DEVIL_MAX_PRICE
    return min(DEVIL_MAX_PRICE, DEVIL_FIRST_PRICE * 2**bought)


def devil_stock(run: Run, items: list, kept, rng: Rng = random) -> None:
    """Deal with the Devil: each rolled relic slot (not a locked or guaranteed one, `kept`) becomes a shadow relic 1 time in 5.
    The item is marked devil=True and priced devil_price."""
    if not has(run, "deal_with_the_devil"):
        return
    import cursed_relics
    from content import ARTIFACTS

    taken = {item["id"] for item in items}
    pool = [
        key
        for key in cursed_relics.approved()
        if key in ARTIFACTS
        and key not in run.get("artifacts", [])
        and cursed_relics.team_eligible(run, key)
    ]
    for item in items:
        if item["kind"] != "artifact" or item["id"] in kept or item.get("sold"):
            continue
        if rng.random() >= DEVIL_CHANCE:
            continue
        choices = [key for key in pool if key not in taken]
        if not choices:
            return
        key = rng.choice(choices)
        taken.add(key)
        item.update(id=key, price=devil_price(run), devil=True)


def devil_bought(run: Run, item: dict) -> None:
    """After buying a Deal with the Devil shadow relic: it is a shadow relic of the run, and the next one costs double."""
    if not item.get("devil"):
        return
    import approved_relics as ar

    run.setdefault("cursed_artifacts", []).append(item["id"])
    if item["id"] == "cursed_singleton_pact":
        ar.trim_to_copy_limit(run)
    ar.reconcile_turn_order(run)
    run["devil_bought"] = int(run.get("devil_bought", 0) or 0) + 1
    for other in run.get("shop") or []:
        if other.get("devil") and not other.get("sold"):
            other["price"] = devil_price(run)
