"""The user's second batch of relic picks of 2026-12-09, from the numbered suggestion sheets #76-#216 (Discord ideas and the
gap-relic second sets): 12 relics, 5 shadow relics and 6 fused relics, with the user's changes to each. Recipes and shop
categories are secret: never in patch notes or in-game.

Art: every one uses a card illustration no other relic uses; _legacy/tests/game/test_relics_dec9b.py checks it.

Campaign-side pieces: Resupply (campaign_expansion.reroll_shop), Structured Approach (restock's deck chance), Speed Duelist
(the victory tally), Set It Up and Lucky Loot (a card choice like the Golden Card Sleeve's: pending_choice/choose below,
game/core/mobile_backend.py 'relic-card', tag_campaign.py and mobile.js offerGoldenCards), Oblivion Fusion Destruction's
Fusion Chamber slot (restock's bonus stock).
"""

from game_types import Run

# key, name, price, rules text, illustration (card name), Type/Attribute filter, tag
ROWS = [
    (
        "substitution_jutsu",
        "Substitution Jutsu",
        95,
        'Once per turn, when a card or effect your opponent activates targets a "Ninja" monster you control: You can return that monster to the hand, then Special Summon 1 "Ninja" monster with a different name from your hand or Deck in face-down Defense Position.',
        "Ninjitsu Art of Decoy",
        "",
        "defense",
    ),
    (
        "feral_instinct",
        "Feral Instinct",
        90,
        "If a Beast, Beast-Warrior, or Winged Beast monster you control attacks a Defense Position monster, inflict piercing battle damage to your opponent. Those monsters gain 300 ATK during your Battle Phase only.",
        "Wild Nature's Release",
        "",
        "offense",
    ),
    (
        "territory",
        "Territory",
        90,
        "While you control 2 or more face-up Beast and/or Beast-Warrior monsters, each monster your opponent Normal or Special Summons loses 500 ATK/DEF.",
        "Sogen",
        "Beast",
        "defense",
    ),
    (
        "court_audience",
        "Court Audience",
        90,
        'During your Main Phase, you can Normal Summon 1 "Queen\'s Knight", "King\'s Knight", or "Jack\'s Knight" in addition to your Normal Summon or Set. (You can only gain this effect once per turn.) Once per turn, "Jack\'s Knight" can be Normal Summoned without Tributing.',
        "King's Knight",
        "",
        "offense",
    ),
    (
        "crump_card",
        "Crump Card",
        120,
        "Each time a monster on the field is returned to its owner's hand, monsters you control gain 500 ATK/DEF.",
        "Compulsory Evacuation Device",
        "",
        "offense",
    ),
    # Fusion Rescue (user, 2026-12-19): takes Fusion Time's place in Oblivion Fusion Destruction's recipe.
    (
        "fusion_rescue",
        "Fusion Rescue",
        90,
        "Once per turn, when a Fusion Monster you control is destroyed and sent to the GY: Target the monsters in your GY and/or banishment that were used as Fusion Material for its Fusion Summon; add them to your hand.",
        "De-Fusion",
        "",
        "summoning",
    ),
    (
        "tainted_goddess_blessing",
        "Tainted Goddess Blessing",
        120,
        "Monsters you control gain this effect.\n● Once per turn, during your Main Phase: You can reveal 1 Fusion Monster in your Extra Deck, then target 2 monsters you control; until the end of this turn, they are treated as the Fusion Materials listed on the revealed monster.",
        "Goddess with the Third Eye",
        "",
        "summon",
    ),
    (
        "resupply",
        "Resupply",
        110,
        "Your shop's boosted single-card category stays when you reroll the shop, instead of becoming general stock.",
        "Exchange",
        "",
        "economy",
    ),
    (
        "structured_approach",
        "Structured Approach",
        90,
        "Each shop has at least a 20% chance to offer a Starter or Structure Deck.",
        "Card of Sanctity",
        "",
        "economy",
    ),
    (
        "silent_rite",
        "Silent Rite",
        100,
        "Once per turn, you can Ritual Summon 1 Ritual Monster from your hand without a Ritual Spell Card, by Tributing monsters from your hand or field whose total Levels equal or exceed its Level.",
        "Paladin of White Dragon",
        "",
        "summon",
    ),
    (
        "ritual_archive",
        "Ritual Archive",
        90,
        "Ritual Spell Cards you activate can Ritual Summon their Ritual Monster from your Deck, as well as from your hand.",
        "Black Luster Ritual",
        "",
        "summon",
    ),
    (
        "divine_knowledge",
        "The Divine Knowledge from Agents",
        150,
        'Once per turn, when you Normal or Special Summon a "The Agent" monster: You can add 1 "The Sanctuary in the Sky", or 1 "The Agent" monster with a different name, from your Deck to your hand.',
        "The Agent of Wisdom - Mercury",
        "",
        "draw",
    ),
    (
        "blessing_of_mars",
        "Blessing of Mars",
        100,
        'When you acquire this relic: Add 1 "The Sanctuary in the Sky" to your card pool. While "The Sanctuary in the Sky" is face-up on the field, "The Agent" monsters you control are unaffected by Spell and Trap Cards other than "The Sanctuary in the Sky".',
        "The Agent of Force - Mars",
        "",
        "defense",
    ),
]
# Shadow relics (approved_relics.CURSED rows: number, key, name, text, illustration). Each splits after its first sentence
# on the shadow relic screen (upside, then drawback), except Set It Up (CURSED_PARTS below).
CURSED = [
    (
        72,
        "sands_of_time",
        "Sands of Time",
        "At the start of your opponent's End Phase: They send the top 2 cards of their Deck to the GY. At the start of your End Phase: Send the top 2 cards of your Deck to the GY.",
        "Hourglass of Life",
    ),
    (
        73,
        "barbarians_rage",
        "Barbarian's Rage",
        "Attack Position monsters your opponent controls must attack, if able. Attack Position monsters you control must also attack, if able.",
        "Berserk Dragon",
    ),
    (
        74,
        "heartstrings",
        "Heartstrings",
        "Each time you gain LP, monsters you control gain ATK/DEF equal to half the LP you gained. Each time you lose LP, monsters you control lose ATK/DEF equal to half the LP you lost. At the start of your End Phase: You take 500 damage.",
        "Change of Heart",
    ),
    (
        75,
        "set_it_up",
        "Set It Up",
        "When you acquire this relic: Choose 1 card in your Deck. Once per Duel, during either player's Standby Phase, if you have that card in your Deck: Add it to your hand. Your starting hand is 3 cards smaller.",
        "Prepare to Strike Back",
    ),
    (
        76,
        "speed_duelist",
        "Speed Duelist",
        "If you win a Duel by turn 8, double that Duel's victory coins. If you win a Duel after turn 12, halve that Duel's victory coins.",
        "Swift Gaia the Fierce Knight",
    ),
]
CURSED_PARTS = {
    "cursed_set_it_up": (
        "When you acquire this relic: Choose 1 card in your Deck. Once per Duel, during either player's Standby Phase, if you have that card in your Deck: Add it to your hand.",
        "Your starting hand is 3 cards smaller.",
    ),
}
# key, name, rules text, illustration, pieces (relic_fusions.FUSED rows; the price is the sum of the pieces)
FUSED = [
    (
        "apex_predator",
        "Apex Predator",
        "Beast and Beast-Warrior monsters you control gain 500 ATK. While you control a face-up Beast monster, each monster your opponent Normal or Special Summons loses 800 ATK/DEF. Once per turn, if a Beast monster you control destroys one of those monsters by battle: Gain LP equal to its original ATK.",
        "Behemoth the King of All Animals",
        ("fang", "territory"),
    ),
    (
        "oblivion_fusion_destruction",
        "Oblivion Fusion Destruction",
        "Once per Duel, you can Fusion Summon 1 Fusion Monster from your Extra Deck by banishing its Fusion Materials from your Deck. Once per Duel, you can Fusion Summon 1 Fusion Monster from your Extra Deck by banishing its Fusion Materials from your GY. Each time a Fusion Monster you control leaves the field: Special Summon the Fusion Materials used for its Fusion Summon from your GY or banishment, if possible. Every shop and reroll offers 1 additional random card from this pool: Fusion support cards, and Fusion Monsters you own at least 1 Fusion Material for.",
        "Re-Fusion",
        ("soul_fusion", "fusion_chamber", "fusion_rescue"),
    ),
    (
        "unbound_rite",
        "Unbound Rite",
        "You can Ritual Summon 1 Ritual Monster from your hand or Extra Deck without a Ritual Spell Card, by Tributing monsters from your hand or field whose total Levels equal or exceed its Level. Ritual Spell Cards you activate can Ritual Summon any Ritual Monster from your hand, Deck, or Extra Deck, without Tributing.",
        "Contract with the Abyss",
        ("silent_rite", "ritual_archive"),
    ),
    (
        "overwhelming_power",
        "Overwhelming Power",
        "Once per Duel, during your first Standby Phase: Special Summon 1 Level 7 or higher monster from your Deck. Once per turn, when your opponent activates a card or effect that targets 1 or more Level 7 or higher monsters you control: Negate that effect, and if you do, destroy that card, then the targeted monster(s) gain 500 ATK. Each time a Level 7 or higher monster you control destroys an opponent's monster by battle: Inflict damage to your opponent equal to the destroyed monster's original ATK, then Level 7 or higher monsters you control gain 500 ATK.",
        "Ultimate Obedient Fiend",
        ("titans_charge", "boss_monster", "dragon_lords_decree"),
    ),
    (
        "lucky_loot",
        "Lucky Loot",
        "After each victory, choose 1 card from your opponent's Deck; add 3 copies of it to your card pool. Does not apply to Copycat or Dueling Engine.",
        "Secret Pass to the Treasures",
        ("satchel", "cursed_collectors_burden", "carbon_copy"),
    ),
    (
        "agents_of_heaven",
        "Agents of Heaven",
        'Once per turn, when you activate a Field Spell Card: You can Special Summon up to 3 "The Agent" monsters from your Deck. Each time you Normal Summon a "The Agent" monster: Add 1 "The Sanctuary in the Sky" from your Deck to your hand. While "The Sanctuary in the Sky" is face-up on the field, "The Agent" monsters you control are unaffected by your opponent\'s Spell and Trap effects.',
        "The Agent of Judgment - Saturn",
        ("divine_knowledge", "blessing_of_mars"),
    ),
]
KEYS = frozenset(k for k, *_ in ROWS)
CURSED_KEYS = frozenset("cursed_" + r[1] for r in CURSED)
FUSED_KEYS = frozenset(k for k, *_ in FUSED)
SANCTUARY = 56433456  # The Sanctuary in the Sky
# Archetype set codes (the low 12 bits of a card's setcodes): "Ninja" and "Agent".
NINJA, AGENT = 0x2B, 0x44
ARCHETYPE_BITS = 0xFFF  # the low 12 bits of a setcode: its archetype
TYPE_MONSTER = 0x1  # EDOPro type bit of every monster card
KNIGHTS = (25652259, 64788463, 90876561)  # Queen's Knight, King's Knight, Jack's Knight
JACK = 90876561  # Jack's Knight
# Shop offers: an archetype relic only once the card pool holds one of its cards (archetype_relics.CARD_THEMES).
THEMES = {
    "substitution_jutsu": lambda c: (
        bool(c["data"]["type"] & TYPE_MONSTER)
        and NINJA
        in [
            int(code) & ARCHETYPE_BITS for code in c.get("data", {}).get("setcodes", [])
        ]
    ),
    "court_audience": lambda c: c["id"] in KNIGHTS,
    "divine_knowledge": lambda c: (
        c["id"] == SANCTUARY
        or (
            bool(c["data"]["type"] & TYPE_MONSTER)
            and AGENT
            in [
                int(code) & ARCHETYPE_BITS
                for code in c.get("data", {}).get("setcodes", [])
            ]
        )
    ),
    "blessing_of_mars": lambda c: (
        bool(c["data"]["type"] & TYPE_MONSTER)
        and AGENT
        in [
            int(code) & ARCHETYPE_BITS for code in c.get("data", {}).get("setcodes", [])
        ]
    ),
}
# Relics whose effect lives outside the duel, or asks for a campaign choice: never in Draft (draft_relics.NOT_IN_DUEL).
NOT_IN_DUEL = ("cursed_set_it_up", "cursed_speed_duelist")


def install(artifact) -> None:
    """Register the 12 relics of ROWS with the relic table (artifact is the relic builder it is given)."""
    # 'dec9b_<key>' is the effect kind effect() below recognises.
    for key, name, price, text, art, type_filter, tag in ROWS:
        artifact(key, name, price, text, art, "dec9b_" + key, 0, tag, type_filter)


# ---- shared pieces ----------------------------------------------------------------------------------------------------
# Lua: the Beast, Beast-Warrior and Winged Beast Types (EDOPro RACE_* flags OR-ed together).
BEAST3 = "RACE_BEAST|RACE_BEASTWARRIOR|RACE_WINGEDBEAST"


def _boost(group, value, defense: bool = True, until_end: bool = False):
    """Each monster in `group` (a Lua expression) gains `value` ATK (and DEF), for good or until the end of the turn."""
    reset = "RESET_EVENT|RESETS_STANDARD" + (
        "|RESET_PHASE|PHASE_END" if until_end else ""
    )
    out = f"for c in {group}:Iter() do local x=Effect.CreateEffect(c) x:SetType(EFFECT_TYPE_SINGLE) x:SetCode(EFFECT_UPDATE_ATTACK) x:SetValue({value}) x:SetReset({reset}) c:RegisterEffect(x)"
    if defense:
        out += " local y=x:Clone() y:SetCode(EFFECT_UPDATE_DEFENSE) c:RegisterEffect(y)"
    return out + " end"


# Lua: the face-up monsters player 0 (the relic's owner) controls.
MINE = "Duel.GetMatchingGroup(Card.IsFaceup,0,LOCATION_MZONE,0,nil)"


def substitution_jutsu() -> str:
    """EVENT_CHAINING, as Boss Monster: the returned monster leaves before the effect resolves, so it no longer applies."""
    return f"""do local used=-1
local function ninja(c) return c:IsLocation(LOCATION_MZONE) and c:IsControler(0) and c:IsFaceup() and c:IsSetCard({NINJA}) and c:IsAbleToHand() end
local function can(c,e,code) return c:IsMonster() and c:IsSetCard({NINJA}) and not c:IsCode(code) and c:IsCanBeSpecialSummoned(e,0,0,false,false,POS_FACEDOWN_DEFENSE) end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_CHAINING)
e:SetCondition(function(e,tp,eg,ep,ev,re,r,rp) if used==Duel.GetTurnCount() or rp~=1 or not re or not re:IsHasProperty(EFFECT_FLAG_CARD_TARGET) then return false end
 local g=Duel.GetChainInfo(ev,CHAININFO_TARGET_CARDS) return g and g:IsExists(ninja,1,nil) end)
e:SetOperation(function(e,tp,eg,ep,ev,re) local g=Duel.GetChainInfo(ev,CHAININFO_TARGET_CARDS):Filter(ninja,nil) if #g==0 then return end
 --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end used=Duel.GetTurnCount()
 local tc=g:GetFirst() if #g>1 then Duel.Hint(HINT_SELECTMSG,0,HINTMSG_RTOHAND) tc=g:Select(0,1,1,nil):GetFirst() end
 local code=tc:GetCode() --[[relic-hint]] Duel.SendtoHand(tc,nil,REASON_EFFECT) if not tc:IsLocation(LOCATION_HAND) or Duel.GetLocationCount(0,LOCATION_MZONE)<=0 then return end
 local s=Duel.GetMatchingGroup(can,0,LOCATION_HAND|LOCATION_DECK,0,nil,e,code) if #s==0 then return end
 Duel.BreakEffect() Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local sg=s:Select(0,1,1,nil) Duel.SpecialSummon(sg,0,0,0,false,false,POS_FACEDOWN_DEFENSE) Duel.ShuffleDeck(0) end)
Duel.RegisterEffect(e,0) end"""


def feral_instinct():
    # Piercing for Beast, Beast-Warrior and Winged Beast monsters, plus +300 ATK on the owner's own Battle Phase.
    from approved_relic_effects import stat

    beast = f"c:IsRace({BEAST3})"
    return (
        stat("EFFECT_PIERCE", 1, beast)
        + "\n"
        + stat(
            "EFFECT_UPDATE_ATTACK",
            300,
            f"{beast} and Duel.GetTurnPlayer()==0 and Duel.IsBattlePhase()",
        )
    )


def territory(beasts, loss, races="RACE_BEAST") -> str:
    """Territory (2 Beasts and/or Beast-Warriors, -500) and Apex Predator (1 Beast, -800): each monster the opponent
    Normal or Special Summons while the condition holds loses ATK/DEF for as long as it stays face-up. `weak` marks them for
    Apex Predator's LP gain.
    """
    beast = f"function(c) return c:IsFaceup() and c:IsRace({races}) end"
    return f"""do local weak={{}}
local function theirs(c) return c:IsControler(1) and c:IsFaceup() end
for _,code in ipairs({{EVENT_SUMMON_SUCCESS,EVENT_SPSUMMON_SUCCESS}}) do
 local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(code)
 e:SetCondition(function(e,tp,eg) return eg:IsExists(theirs,1,nil) end)
 e:SetOperation(function(e,tp,eg) local g=eg:Filter(theirs,nil) local on=Duel.GetMatchingGroupCount({beast},0,LOCATION_MZONE,0,nil)>={beasts}
  for c in g:Iter() do weak[c]=on end if not on then return end --[[relic-hint]] {_boost("g", -loss)} end)
 Duel.RegisterEffect(e,0) end
TERRITORY_WEAK=weak end"""


def court_audience() -> str:
    """Court Audience: an extra Normal Summon for the three Knights, and Jack's Knight's once-per-turn no-Tribute Summon."""
    from approved_relic_effects import each_card

    start, finish = each_card(
        "c",
        f"Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_HAND|LOCATION_DECK|LOCATION_GRAVE|LOCATION_REMOVED,0,nil,{JACK})",
    )
    # The extra Normal Summon (EFFECT_EXTRA_SUMMON_COUNT is once per turn by its nature). Jack's Knight's no-Tribute procedure
    # works once per turn, before or after the turn's own Normal Summon (Discord Dec 10, Rel: it needed the Normal Summon
    # spent first, while Queen's and King's Knight could take the extra Summon at any time). Flag 0x7f34c1 marks it used.
    # Description 91 ("Use your additional Normal Summon?") names the extra Summon when the core asks which Summon to use.
    return f"""do local e=Effect.GlobalEffect() e:SetDescription(91) e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_EXTRA_SUMMON_COUNT) e:SetTargetRange(LOCATION_HAND|LOCATION_MZONE,0)
e:SetTarget(function(e,c) return c:IsCode({",".join(map(str, KNIGHTS))}) end) Duel.RegisterEffect(e,0)
{start}
 local p=Effect.CreateEffect(c) p:SetDescription(90) p:SetType(EFFECT_TYPE_SINGLE) p:SetCode(EFFECT_SUMMON_PROC) p:SetProperty(EFFECT_FLAG_UNCOPYABLE)
 p:SetCondition(function(e,c,minc) if c==nil then return true end local tp=c:GetControler()
  return minc==0 and c:IsLevelAbove(5) and Duel.GetLocationCount(tp,LOCATION_MZONE)>0 and Duel.GetFlagEffect(tp,0x7f34c1)==0 end)
 p:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c) --[[relic-hint]] Duel.RegisterFlagEffect(tp,0x7f34c1,RESET_PHASE|PHASE_END,0,1) end)
 c:RegisterEffect(p){finish} end"""


def crump_card():
    """Crump Card: each time a monster on the field returns to the hand, your face-up monsters gain 500 ATK/DEF."""
    from approved_relic_effects import event

    back = "eg:IsExists(function(c) return c:IsMonster() and c:IsPreviousLocation(LOCATION_MZONE) and c:IsLocation(LOCATION_HAND) end,1,nil)"
    return event(
        "EVENT_TO_HAND",
        "--[[relic-hint]] " + _boost(MINE, 500),
        f"{back} and Duel.IsExistingMatchingCard(Card.IsFaceup,0,LOCATION_MZONE,0,1,nil)",
    )


def fusion_rescue() -> str:
    """Fusion Rescue: once per turn, a Fusion Summoned monster of yours destroyed and sent to the GY returns its Fusion
    Materials from the GY and face-up banishment to the hand. The materials are noted as it leaves the field (Oblivion Fusion
    Destruction's way); they go to the hand once the chain is over."""
    return """do local used=-1 local fused={} local waiting=nil
local p=Effect.GlobalEffect() p:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) p:SetCode(EVENT_LEAVE_FIELD_P)
p:SetOperation(function(e,tp,eg) for c in eg:Iter() do if c:IsControler(0) and c:IsLocation(LOCATION_MZONE) and c:IsSummonType(SUMMON_TYPE_FUSION) then
 local m=c:GetMaterial() if m and #m>0 then local list={} for x in m:Iter() do table.insert(list,x) end fused[c]=list end end end end) Duel.RegisterEffect(p,0)
local g=Effect.GlobalEffect() g:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) g:SetCode(EVENT_TO_GRAVE)
g:SetOperation(function(e,tp,eg) for c in eg:Iter() do local list=fused[c] fused[c]=nil
 if list and not waiting and used~=Duel.GetTurnCount() and c:IsReason(REASON_DESTROY) and c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) then waiting=list end end end) Duel.RegisterEffect(g,0)
local a=Effect.GlobalEffect() a:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) a:SetCode(EVENT_ADJUST)
a:SetCondition(function() return waiting~=nil and Duel.GetCurrentChain()==0 end)
a:SetOperation(function(e) local list=waiting waiting=nil local back=Group.CreateGroup()
 for _,x in ipairs(list) do if (x:IsLocation(LOCATION_GRAVE) or (x:IsLocation(LOCATION_REMOVED) and x:IsFaceup())) and x:IsControler(0) and x:IsAbleToHand() then back:AddCard(x) end end
 if #back==0 then return end used=Duel.GetTurnCount() --[[relic-hint]] Duel.SendtoHand(back,0,REASON_EFFECT) Duel.ConfirmCards(1,back) end) Duel.RegisterEffect(a,0) end"""


def tainted_goddess() -> str:
    """An Ignition Effect on each face-up monster you control (Maelstrom's way), so it is offered with your other actions.
    The first monster chosen becomes the first Fusion Material named on the revealed monster, the second the second.
    Only Fusion Monsters that name exactly 2 materials can be revealed (flag 2e2289b1, Dec 14: XYZ-Dragon Cannon names 3, so
    2 targets could never make it). flag Dec 20 (3e23c417): a Fusion Monster of 2 copies of one name (Twin-Headed Thunder Dragon,
    "Thunder Dragon" + "Thunder Dragon") lists that name once in c.material, so it was never offered; it counts by its
    2 materials now (min_material_count), and both targets take that name. A Fusion of 3 materials with 2 names
    ("A" + "B" + "B") is no longer offered either."""
    from approved_relic_effects import each_card

    start, finish = each_card(
        "c",
        "Duel.GetMatchingGroup(Card.IsMonster,0,LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE,LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE,nil)",
    )
    return f"""do local used=-1
local function fus(c) return c:IsType(TYPE_FUSION) and type(c.material)=='table' and (#c.material==2 or #c.material==1) and (c.min_material_count or #c.material)==2 end
{start}
 local s=Effect.CreateEffect(c) s:SetDescription(1150) s:SetType(EFFECT_TYPE_IGNITION) s:SetProperty(EFFECT_FLAG_UNCOPYABLE|EFFECT_FLAG_CARD_TARGET) s:SetRange(LOCATION_MZONE)
 s:SetCondition(function(e,tp) local h=e:GetHandler() return tp==0 and used~=Duel.GetTurnCount() and h:IsControler(0) and h:IsFaceup() end)
 s:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk,chkc) if chkc then return false end
  if chk==0 then return Duel.IsExistingMatchingCard(fus,tp,LOCATION_EXTRA,0,1,nil) and Duel.IsExistingTarget(Card.IsFaceup,tp,LOCATION_MZONE,0,2,nil) end
  used=Duel.GetTurnCount() Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_CONFIRM) local fc=Duel.SelectMatchingCard(tp,fus,tp,LOCATION_EXTRA,0,1,1,nil):GetFirst()
  Duel.ConfirmCards(1-tp,fc) e:SetLabel(fc.material[1],fc.material[2] or fc.material[1])
  Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_TARGET) local a=Duel.SelectTarget(tp,Card.IsFaceup,tp,LOCATION_MZONE,0,1,1,nil):GetFirst()
  Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_TARGET) local b=Duel.SelectTarget(tp,Card.IsFaceup,tp,LOCATION_MZONE,0,1,1,a):GetFirst()
  e:SetLabelObject(a) end)
 s:SetOperation(function(e) local x,y=e:GetLabel() local a=e:GetLabelObject() --[[relic-hint]]
  for tc in Duel.GetTargetCards(e):Iter() do if tc:IsFaceup() then
   local n=Effect.CreateEffect(e:GetHandler()) n:SetType(EFFECT_TYPE_SINGLE) n:SetCode(EFFECT_ADD_CODE) n:SetValue(tc==a and x or y) n:SetReset(RESET_EVENT|RESETS_STANDARD|RESET_PHASE|PHASE_END) tc:RegisterEffect(n) end end end)
 c:RegisterEffect(s){finish} end"""


def silent_rite(once: bool = True):
    """A Ritual Summon procedure on each Ritual Monster in your hand (Fusion Time's method), once per turn. Unbound Rite uses
    it with no limit (once=False)."""
    from approved_relic_effects import each_card

    start, finish = each_card(
        "c",
        "Duel.GetMatchingGroup(function(x) return x:IsType(TYPE_RITUAL) and x:IsMonster() end,0,LOCATION_HAND|LOCATION_DECK|LOCATION_GRAVE|LOCATION_REMOVED,0,nil)",
    )
    out = f"""do local used=-1
local function mats(tp,c) return Duel.GetRitualMaterial(tp):Filter(function(m) return m~=c and m:IsCanBeRitualMaterial(c) end,nil) end
{start}
 local e=Effect.CreateEffect(c) e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SPSUMMON_PROC) e:SetProperty(EFFECT_FLAG_UNCOPYABLE) e:SetRange(LOCATION_HAND) e:SetValue(SUMMON_TYPE_RITUAL)
 e:SetCondition(function(e,c) if c==nil then return true end if used==Duel.GetTurnCount() then return false end local tp=c:GetControler() local mg=mats(tp,c)
  return (Duel.GetLocationCount(tp,LOCATION_MZONE)>0 or mg:IsExists(Card.IsLocation,1,nil,LOCATION_MZONE)) and mg:CheckWithSumGreater(Card.GetRitualLevel,c:GetLevel(),c) end)
 e:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk,c) local mg=mats(tp,c) if chk==0 then return mg:CheckWithSumGreater(Card.GetRitualLevel,c:GetLevel(),c) end
  Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_RELEASE) local sg=mg:SelectWithSumGreater(tp,Card.GetRitualLevel,c:GetLevel(),c)
  if not sg or #sg==0 or (Duel.GetLocationCount(tp,LOCATION_MZONE)<=0 and not sg:IsExists(Card.IsLocation,1,nil,LOCATION_MZONE)) then return false end
  sg:KeepAlive() e:SetLabelObject(sg) return true end)
 e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c) local sg=e:GetLabelObject() if not sg then return end e:SetLabelObject(nil) used=Duel.GetTurnCount() --[[relic-hint]]
  c:SetMaterial(sg) Duel.ReleaseRitualMaterial(sg) sg:DeleteGroup() end)
 c:RegisterEffect(e){finish} end"""
    if once:
        return out
    return out.replace(
        " if used==Duel.GetTurnCount() then return false end", ""
    ).replace(" used=Duel.GetTurnCount() --[[relic-hint]]", " --[[relic-hint]]")


def ritual_archive(any_monster) -> str:
    """Ritual Spells look for their Ritual Monster in the Deck too (Unbound Rite: any Ritual Monster, whatever they list).
    Ritual Spells use proc_ritual.lua, whose location is the hand unless a card names another; the summon checks go through
    Duel.IsExistingMatchingCard / Duel.SelectMatchingCard with Ritual.Filter (or the Necrovalley wrapper around it), which
    are widened here for the relic's owner. `rp==0` is the owner (passives.multiplayer_script flips it for the other seat).
    """
    return f"""do local G=(_G and _G.Duel) or Duel
local function mine(rp) return rp==0 end
local base=Ritual.Filter
Ritual.Filter=function(c,filter,_type,e,tp,...) if {"true" if any_monster else "false"} and mine(tp) then filter=nil end return base(c,filter,_type,e,tp,...) end
local wrapped=setmetatable({{}},{{__mode='k'}})
local nv=aux.NecroValleyFilter
aux.NecroValleyFilter=function(f,...) local r=nv(f,...) if f==Ritual.Filter then wrapped[r]=true end return r end
local function widen(f,p,s) if mine(p) and (f==Ritual.Filter or wrapped[f]) and s==LOCATION_HAND then return LOCATION_HAND|LOCATION_DECK end return s end
local ie,sm=G.IsExistingMatchingCard,G.SelectMatchingCard
G.IsExistingMatchingCard=function(f,p,s,o,...) return ie(f,p,widen(f,p,s),o,...) end
G.SelectMatchingCard=function(sp,f,p,s,o,...) return sm(sp,f,p,widen(f,p,s),o,...) end end"""


def ritual_free() -> str:
    """Unbound Rite (user 2026-12-15: "Any ritual spell can summon any ritual monster from your deck or extra deck without
    tributing any cards"): the owner's Ritual Spells need no material. Laid over ritual_archive(True): Ritual.Filter only checks
    the summon and a free zone, and while proc_ritual's operation picks the material (Ritual.SummoningLevel is set only then;
    the owner's own Ritual.Filter no longer sets it) the pick comes back empty, so nothing is Tributed and the monster is still
    Ritual Summoned. Every Ritual Spell in the game uses proc_ritual. Thousand-Hand Rite's Extra Deck cards are found by its
    own wrappers. `rp==0` is the owner (passives.multiplayer_script flips it for the other seat).
    """
    return """do local function mine(rp) return rp==0 end
local inner=Ritual.Filter
Ritual.Filter=function(c,filter,_type,e,tp,m,m2,forced,spec,lv,req,sumpos,...)
 if not mine(tp) then return inner(c,filter,_type,e,tp,m,m2,forced,spec,lv,req,sumpos,...) end
 return c:IsOriginalType(TYPE_RITUAL) and c:IsOriginalType(TYPE_MONSTER) and c:IsCanBeSpecialSummoned(e,SUMMON_TYPE_RITUAL,tp,false,true,sumpos or POS_FACEUP)
  and (c:IsLocation(LOCATION_EXTRA) and Duel.GetLocationCountFromEx(tp,tp,nil,c)>0 or not c:IsLocation(LOCATION_EXTRA) and Duel.GetLocationCount(tp,LOCATION_MZONE)>0) end
local function nothing(rp) return mine(rp) and Ritual.SummoningLevel~=nil end
local sg,se,su=Group.SelectWithSumGreater,Group.SelectWithSumEqual,aux.SelectUnselectGroup
Group.SelectWithSumGreater=function(g,rp,...) if nothing(rp) then return Group.CreateGroup() end return sg(g,rp,...) end
Group.SelectWithSumEqual=function(g,rp,...) if nothing(rp) then return Group.CreateGroup() end return se(g,rp,...) end
aux.SelectUnselectGroup=function(g,e,rp,...) if nothing(rp) then return Group.CreateGroup() end return su(g,e,rp,...) end end"""


def rite_vault_summon() -> str:
    """Unbound Rite's summon from the Extra Deck (user 2026-12-15: "make it work like contact fusions where you can click
    special summon in the extra deck"). Ritual Monsters reach the Extra Deck only through Thousand-Hand Rite, which keeps them
    outside the Duel (relics_dec10_c), and the core offers summoning procedures only to cards in a pile. So each of its waiting
    cards gets an Ignition Effect registered to its owner, which the core lists with that card's code at location 0
    (mobile.js puts it on the card in the Extra Deck pile as "Ritual Summon"): Tribute monsters from your hand or field whose
    total Levels equal or exceed its Level (Thousand-Hand Rite banishes hand and GY material, as for its Ritual Spells), then
    Ritual Summon it. RITE_VAULTS / RITE_ON_STORE are Thousand-Hand Rite's: its vault checks, and the calls it makes for each
    card it puts aside. `rp==0` is the owner (the mirrored copy flips it), IsControler(0) too.
    """
    return """do
local function waiting(c) for _,f in ipairs(RITE_VAULTS or {}) do if f(c) then return true end end return false end
local function mats(tp,c) return Duel.GetRitualMaterial(tp):Filter(function(m) return m~=c and m:IsCanBeRitualMaterial(c) end,nil) end
local function ready(e,tp,c) if not waiting(c) or not c:IsCanBeSpecialSummoned(e,SUMMON_TYPE_RITUAL,tp,false,true) then return false end local mg=mats(tp,c)
 return (Duel.GetLocationCount(tp,LOCATION_MZONE)>0 or mg:IsExists(Card.IsLocation,1,nil,LOCATION_MZONE)) and mg:CheckWithSumGreater(Card.GetRitualLevel,c:GetLevel(),c) end
local function add(t) if not t:IsControler(0) then return end
 local x=Effect.CreateEffect(t) x:SetDescription(1171) x:SetCategory(CATEGORY_SPECIAL_SUMMON) x:SetType(EFFECT_TYPE_IGNITION) x:SetProperty(EFFECT_FLAG_UNCOPYABLE)
 x:SetCondition(function(e) return waiting(e:GetHandler()) end)
 x:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk) local c=e:GetHandler() if chk==0 then return ready(e,tp,c) end Duel.SetOperationInfo(0,CATEGORY_SPECIAL_SUMMON,c,1,0,0) end)
 x:SetOperation(function(e,tp) local c=e:GetHandler() if not ready(e,tp,c) then return end local mg=mats(tp,c)
  Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_RELEASE) local sg=mg:SelectWithSumGreater(tp,Card.GetRitualLevel,c:GetLevel(),c)
  if not sg or #sg==0 or (Duel.GetLocationCount(tp,LOCATION_MZONE)<=0 and not sg:IsExists(Card.IsLocation,1,nil,LOCATION_MZONE)) then return end
  --[[relic-hint]] c:SetMaterial(sg) Duel.ReleaseRitualMaterial(sg) Duel.BreakEffect()
  if Duel.SpecialSummon(c,SUMMON_TYPE_RITUAL,tp,tp,false,true,POS_FACEUP)>0 then c:CompleteProcedure() end end)
 Duel.RegisterEffect(x,0) end
RITE_ON_STORE=RITE_ON_STORE or {} table.insert(RITE_ON_STORE,add) end"""


def agent_search():
    """Divine Knowledge: once per turn, when you Normal or Special Summon an "Agent", you may add The Sanctuary in the Sky
    or an "Agent" monster with a different name from the Deck."""
    from approved_relic_effects import event

    agent = f"function(c) return c:IsControler(0) and c:IsFaceup() and c:IsSetCard({AGENT}) end"
    can = f"function(c,names) return c:IsAbleToHand() and (c:IsCode({SANCTUARY}) or (c:IsMonster() and c:IsSetCard({AGENT}) and not names[c:GetCode()])) end"
    op = f"""local names={{}} for c in eg:Filter({agent},nil):Iter() do names[c:GetCode()]=true end
 local g=Duel.GetMatchingGroup({can},0,LOCATION_DECK,0,nil,names) if #g==0 then return end --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATOHAND) local s=g:Select(0,0,1,nil)
 if #s==0 then return end used=Duel.GetTurnCount() --[[relic-hint]] Duel.SendtoHand(s,nil,REASON_EFFECT) Duel.ConfirmCards(1,s)"""
    cond = f"used~=Duel.GetTurnCount() and eg:IsExists({agent},1,nil)"
    return (
        "do local used=-1 "
        + event("EVENT_SUMMON_SUCCESS", op, cond)
        + " "
        + event("EVENT_SPSUMMON_SUCCESS", op, cond)
        + " end"
    )


def agent_immunity(opponent_only):
    """While The Sanctuary in the Sky is face-up, your "Agent" monsters are unaffected by Spell/Trap effects: every one but
    The Sanctuary's own, or with `opponent_only` only your opponent's."""
    from approved_relic_effects import stat

    if opponent_only:
        value = "function(e,te) return te:IsActiveType(TYPE_SPELL|TYPE_TRAP) and te:GetOwnerPlayer()~=0 end"
    else:
        value = f"function(e,te) return te:IsActiveType(TYPE_SPELL|TYPE_TRAP) and not te:GetHandler():IsCode({SANCTUARY}) end"
    return stat(
        "EFFECT_IMMUNE_EFFECT",
        value,
        f"c:IsSetCard({AGENT}) and Duel.IsEnvironment({SANCTUARY})",
    )


# ---- shadow relics -----------------------------------------------------------------------------------------------------
def sands_of_time() -> str:
    # Each End Phase the turn player sends the top 2 cards of their Deck to the GY (if they have any).
    return """do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_END) e:SetCountLimit(1)
e:SetOperation(function(e) local p=Duel.GetTurnPlayer() if Duel.GetFieldGroupCount(p,LOCATION_DECK,0)==0 then return end --[[relic-hint]] Duel.DiscardDeck(p,2,REASON_EFFECT) end)
Duel.RegisterEffect(e,0) end"""


def barbarians_rage() -> str:
    # EFFECT_MUST_ATTACK on every Attack Position monster on both sides.
    return """do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_MUST_ATTACK) e:SetTargetRange(LOCATION_MZONE,LOCATION_MZONE)
e:SetTarget(function(e,c) return c:IsAttackPos() end) Duel.RegisterEffect(e,0) end"""


def heartstrings():
    """Heartstrings (shadow relic): your monsters gain half of each LP gain and lose half of each LP loss (damage or cost),
    and you take 500 damage at the start of your End Phase."""
    from approved_relic_effects import event, phase

    gain = event(
        "EVENT_RECOVER",
        "--[[relic-hint]] " + _boost(MINE, "math.floor(ev/2)"),
        f"ep==0 and ev>=2 and Duel.IsExistingMatchingCard(Card.IsFaceup,0,LOCATION_MZONE,0,1,nil)",
    )
    lose = "--[[relic-hint]] " + _boost(MINE, "-math.floor(ev/2)")
    has = "Duel.IsExistingMatchingCard(Card.IsFaceup,0,LOCATION_MZONE,0,1,nil)"
    return "\n".join(
        (
            gain,
            event("EVENT_DAMAGE", lose, f"ep==0 and ev>=2 and {has}"),
            event("EVENT_PAY_LPCOST", lose, f"ep==0 and ev>=2 and {has}"),
            phase("END", "--[[relic-hint]] Duel.Damage(0,500,REASON_EFFECT)"),
        )
    )


def set_it_up():
    """SET_IT_UP_CODES: the run's chosen cards (passives.script fills them in). Every copy of the relic has its own card;
    the flag keeps a second copy's script from adding them twice. Once per Duel, during either player's Standby Phase, with a
    chosen card in the Deck (user, 2026-12-21, as the other "starting hand" relics); each chosen card in the Deck then.
    """
    from approved_relic_effects import standby_once

    return (
        """do local codes={SET_IT_UP_CODES} local function chosen(c) if not c:IsAbleToHand() then return false end for _,code in ipairs(codes) do if c:IsCode(code) then return true end end return false end
"""
        + standby_once(
            "Duel.IsExistingMatchingCard(chosen,0,LOCATION_DECK,0,1,nil)",
            """local g=Group.CreateGroup()
 for _,code in ipairs(codes) do local tc=Duel.GetMatchingGroup(function(c) return chosen(c) and c:IsCode(code) and not g:IsContains(c) end,0,LOCATION_DECK,0,nil):GetFirst() if tc then g:AddCard(tc) end end
 --[[relic-hint]] Duel.SendtoHand(g,0,REASON_RULE) Duel.ShuffleDeck(0)""",
            190090075,
        )
        + " end"
    )


def effect(kind: str):
    """Lua for the relic whose effect kind is given ('approved_<key>' for shadow relics, 'dec9b_<key>' for the others),
    '' when the relic has no duel script, None when the kind is not one of this file's.
    """
    if kind.startswith("approved_") and "cursed_" + kind[9:] in CURSED_KEYS:
        key = kind[9:]
        if key == "sands_of_time":
            return sands_of_time()
        if key == "barbarians_rage":
            return barbarians_rage()
        if key == "heartstrings":
            return heartstrings()
        if key == "set_it_up":
            return set_it_up()
        if key == "speed_duelist":
            return ""  # Coins only: campaign_expansion's victory tally.
    if not kind.startswith("dec9b_"):
        return None
    key = kind[6:]
    if key == "substitution_jutsu":
        return substitution_jutsu()
    if key == "feral_instinct":
        return feral_instinct()
    if key == "territory":
        return territory(2, 500, "RACE_BEAST|RACE_BEASTWARRIOR")
    if key == "court_audience":
        return court_audience()
    if key == "crump_card":
        return crump_card()
    if key == "tainted_goddess_blessing":
        return tainted_goddess()
    if key == "fusion_rescue":
        return fusion_rescue()
    if key == "silent_rite":
        return silent_rite()
    if key == "ritual_archive":
        return ritual_archive(False)
    if key == "divine_knowledge":
        return agent_search()
    if key == "blessing_of_mars":
        return agent_immunity(False)
    if key in ("resupply", "structured_approach"):
        return ""  # Shop only: campaign_expansion.
    return None


def fused(key: str):
    """The fused relics' rules (relic_fusions.effect hands their keys here)."""
    from approved_relic_effects import event, phase, stat

    if key == "apex_predator":
        beast = "function(c) return c:IsFaceup() and c:IsRace(RACE_BEAST) end"
        heal = f"""do local used=-1
local function prey(c) local rc=c:GetReasonCard() return c:IsPreviousControler(1) and TERRITORY_WEAK and TERRITORY_WEAK[c] and rc and rc:IsControler(0) and rc:IsRace(RACE_BEAST) end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_BATTLE_DESTROYED)
e:SetCondition(function(e,tp,eg) return used~=Duel.GetTurnCount() and eg:IsExists(prey,1,nil) end)
e:SetOperation(function(e,tp,eg) local c=eg:Filter(prey,nil):GetFirst() used=Duel.GetTurnCount() local v=math.max(c:GetBaseAttack(),0) if v>0 then --[[relic-hint]] Duel.Recover(0,v,REASON_EFFECT) end end)
Duel.RegisterEffect(e,0) end"""
        return "\n".join(
            (
                stat(
                    "EFFECT_UPDATE_ATTACK",
                    500,
                    "c:IsRace(RACE_BEAST|RACE_BEASTWARRIOR)",
                ),
                territory(1, 800),
                heal,
            )
        )
    if key == "oblivion_fusion_destruction":
        return "\n".join(
            (
                fusion_banish("LOCATION_DECK"),
                fusion_banish("LOCATION_GRAVE"),
                fusion_return(),
            )
        )
    if key == "unbound_rite":
        return "\n".join(
            (
                silent_rite(False),
                rite_vault_summon(),
                ritual_archive(True),
                ritual_free(),
            )
        )
    if key == "overwhelming_power":
        return overwhelming_power()
    if key == "lucky_loot":
        return ""  # After each victory: pending_choice / choose below.
    if key == "agents_of_heaven":
        agent = f"function(c,e) return c:IsMonster() and c:IsSetCard({AGENT}) and c:IsCanBeSpecialSummoned(e,0,0,false,false) end"
        field = f"""do local used=-1 local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_CHAINING)
e:SetCondition(function(e,tp,eg,ep,ev,re,r,rp) return used~=Duel.GetTurnCount() and rp==0 and re and re:IsHasType(EFFECT_TYPE_ACTIVATE) and re:IsActiveType(TYPE_FIELD)
 and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({agent},0,LOCATION_DECK,0,1,nil,e) end)
e:SetOperation(function(e) local n=math.min(3,Duel.GetLocationCount(0,LOCATION_MZONE)) local g=Duel.GetMatchingGroup({agent},0,LOCATION_DECK,0,nil,e)
 --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local s=g:Select(0,0,n,nil) if #s==0 then return end used=Duel.GetTurnCount() --[[relic-hint]] Duel.SpecialSummon(s,0,0,0,false,false,POS_FACEUP) end)
Duel.RegisterEffect(e,0) end"""
        sanctuary = event(
            "EVENT_SUMMON_SUCCESS",
            f"local tc=Duel.GetMatchingGroup(function(c) return c:IsCode({SANCTUARY}) and c:IsAbleToHand() end,0,LOCATION_DECK,0,nil):GetFirst() if tc then --[[relic-hint]] Duel.SendtoHand(tc,nil,REASON_EFFECT) Duel.ConfirmCards(1,tc) end",
            f"eg:IsExists(function(c) return c:IsControler(0) and c:IsFaceup() and c:IsSetCard({AGENT}) end,1,nil)",
        )
        return "\n".join((field, sanctuary, agent_immunity(True)))
    return None


def fusion_banish(where) -> str:
    """Soul Fusion's procedure with the materials banished from the Deck or the GY, each once per Duel.
    Discord Dec 19 #29 (GreenZanbato): only a monster that can be Fusion Summoned (official rulings): XYZ-Dragon Cannon and
    other "must first be Special Summoned by banishing" monsters are not, like with Fusion Gate.
    """
    from approved_relic_effects import each_card

    start, finish = each_card(
        "fc", "Duel.GetMatchingGroup(Card.IsType,0,LOCATION_EXTRA,0,nil,TYPE_FUSION)"
    )
    return f"""do local used=false
local function mats(tp) return Duel.GetMatchingGroup(function(c) return c:IsMonster() and c:IsAbleToRemoveAsCost() end,tp,{where},0,nil) end
{start}
 local e=Effect.CreateEffect(fc) e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SPSUMMON_PROC) e:SetProperty(EFFECT_FLAG_UNCOPYABLE) e:SetRange(LOCATION_EXTRA) e:SetValue(SUMMON_TYPE_FUSION)
 e:SetCondition(function(e,c) if c==nil then return true end if used then return false end local tp=c:GetControler()
  return Duel.GetLocationCountFromEx(tp,tp,nil,c)>0 and c:IsCanBeSpecialSummoned(e,SUMMON_TYPE_FUSION,tp,false,false) and c:CheckFusionMaterial(mats(tp),nil,tp) end)
 e:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk,c)
  if chk==0 then return c:CheckFusionMaterial(mats(tp),nil,tp) end
  local sg=Duel.SelectFusionMaterial(tp,c,mats(tp),nil,tp|FUSPROC_CANCELABLE)
  if not sg or #sg==0 then return false end sg:KeepAlive() e:SetLabelObject(sg) return true end)
 e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c)
  local sg=e:GetLabelObject() if not sg then return end used=true --[[relic-hint]]
  c:SetMaterial(sg) Duel.Remove(sg,POS_FACEUP,REASON_MATERIAL|REASON_FUSION) sg:DeleteGroup() e:SetLabelObject(nil) {"Duel.ShuffleDeck(tp)" if where == "LOCATION_DECK" else ""} end)
 fc:RegisterEffect(e){finish} end"""


def fusion_return() -> str:
    """When a Fusion Monster you control leaves the field, its Fusion Materials come back from the GY and banishment (face-up),
    as many as there are Monster Zones; the player picks which if there are too few."""
    return """do local waiting={}
local p=Effect.GlobalEffect() p:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) p:SetCode(EVENT_LEAVE_FIELD_P)
p:SetOperation(function(e,tp,eg) for c in eg:Iter() do if c:IsControler(0) and c:IsLocation(LOCATION_MZONE) and c:IsSummonType(SUMMON_TYPE_FUSION) then
 local m=c:GetMaterial() if m and #m>0 then for x in m:Iter() do table.insert(waiting,x) end end end end end) Duel.RegisterEffect(p,0)
local a=Effect.GlobalEffect() a:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) a:SetCode(EVENT_ADJUST)
a:SetCondition(function() return #waiting>0 and Duel.GetCurrentChain()==0 end)
a:SetOperation(function(e) local list=waiting waiting={} local g=Group.CreateGroup()
 for _,x in ipairs(list) do if (x:IsLocation(LOCATION_GRAVE) or (x:IsLocation(LOCATION_REMOVED) and x:IsFaceup())) and x:IsControler(0) and x:IsCanBeSpecialSummoned(e,0,0,false,false) then g:AddCard(x) end end
 local n=Duel.GetLocationCount(0,LOCATION_MZONE) if #g==0 or n<=0 then return end
 if #g>n then Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) g=g:Select(0,n,n,nil) end
 --[[relic-hint]] Duel.SpecialSummon(g,0,0,0,false,false,POS_FACEUP) end) Duel.RegisterEffect(a,0) end"""


def overwhelming_power():
    """Overwhelming Power's three effects: the first-Standby Summon, the negation for Level 7+ monsters, the battle burn."""
    from approved_relic_effects import TEAM_ONCE, event, phase

    big = "function(c,e) return c:IsMonster() and c:IsLevelAbove(7) and c:IsCanBeSpecialSummoned(e,0,0,false,false) end"
    # The first Standby Phase of yours, whether or not anything could be summoned then. In a Tag Duel each member's first
    # one, once per team (TEAM_ONCE): it resolves for the first member with a free zone and a Level 7+ in their Deck (Discord
    # Dec 19 #18, Unlucky_Alby: it summoned only when the first duelist's Deck had one).
    first = f"""do {TEAM_ONCE} local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY)
e:SetCondition(function() return not done and seen<Duel.GetPlayersCount(0) and Duel.GetTurnPlayer()==0 end)
e:SetOperation(function(e) seen=seen+1 if Duel.GetLocationCount(0,LOCATION_MZONE)<=0 then return end local g=Duel.GetMatchingGroup({big},0,LOCATION_DECK,0,nil,e) if #g==0 then return end done=true
 --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local s=g:Select(0,1,1,nil) --[[relic-hint]] Duel.SpecialSummon(s,0,0,0,false,false,POS_FACEUP) end)
Duel.RegisterEffect(e,0) end"""
    # Boss Monster's negation, once per turn, then the targeted monsters gain 500 ATK.
    guard = (
        """do local used=-1 local function boss(c) return c:IsLocation(LOCATION_MZONE) and c:IsControler(0) and c:IsFaceup() and c:IsLevelAbove(7) end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_CHAINING)
e:SetCondition(function(e,tp,eg,ep,ev,re) if used==Duel.GetTurnCount() or ep~=1 or not re or not re:IsHasProperty(EFFECT_FLAG_CARD_TARGET) then return false end
 local g=Duel.GetChainInfo(ev,CHAININFO_TARGET_CARDS) return g and g:IsExists(boss,1,nil) end)
e:SetOperation(function(e,tp,eg,ep,ev,re) if used==Duel.GetTurnCount() then return end used=Duel.GetTurnCount()
 local targets=Duel.GetChainInfo(ev,CHAININFO_TARGET_CARDS):Filter(boss,nil) local rc=re:GetHandler() local loc=Duel.GetChainInfo(ev,CHAININFO_TRIGGERING_LOCATION) local activation=re:IsHasType(EFFECT_TYPE_ACTIVATE)
 local negatable=activation and Duel.IsChainNegatable(ev) or not activation and Duel.IsChainDisablable(ev)
 local negated --[[relic-hint]] if activation then negated=Duel.NegateActivation(ev) else negated=Duel.NegateEffect(ev) end
 if not negatable or negated==false then return end
 if rc and (rc:IsRelateToEffect(re) or loc and loc&(LOCATION_ONFIELD|LOCATION_HAND)~=0 and rc:IsLocation(loc)) then Duel.Destroy(rc,REASON_EFFECT) end
 """
        + _boost("targets", 500, defense=False)
        + """ end)
Duel.RegisterEffect(e,0) end"""
    )
    big7 = "Duel.GetMatchingGroup(function(c) return c:IsFaceup() and c:IsLevelAbove(7) end,0,LOCATION_MZONE,0,nil)"
    slayer = "function(c) return c:IsControler(0) and c:IsLevelAbove(7) and c:IsStatus(STATUS_OPPO_BATTLE) and c:GetBattleTarget()~=nil end"
    crush = event(
        "EVENT_BATTLE_DESTROYING",
        f"""for c in eg:Filter({slayer},nil):Iter() do local t=c:GetBattleTarget() local v=math.max(t:GetBaseAttack(),0)
 --[[relic-hint]] if v>0 then Duel.Damage(1,v,REASON_EFFECT) end {_boost(big7, 500, defense=False)} end""",
        f"eg:IsExists({slayer},1,nil)",
    )
    return "\n".join((first, guard, crush))


# ---- campaign choices (Set It Up, Lucky Loot) -------------------------------------------------------------------------
LUCKY_COPIES = 3  # copies added to the pool per Lucky Loot choice


# Speed Duelist: a win by this turn doubles the victory coins, a win after SLOW_WIN_TURN halves them.
FAST_WIN_TURN = 8
SLOW_WIN_TURN = 12


def set_it_up_cards(run: Run):
    """The card ids already chosen for Set It Up (stored in the run)."""
    return run.setdefault("set_it_up_cards", [])


def pending_choice(run: Run):
    """The card choice waiting for the player, or None: {'kind', 'cards' (ids to pick from), 'left'}."""
    if run.get("challenge_level") == -1:
        return None
    import approved_relics as ar

    left = ar.copies(run, "cursed_set_it_up") - len(set_it_up_cards(run))
    if left > 0:
        deck = []
        for i in run.get("selected", []):
            cid = run["pool"][i] if 0 <= i < len(run.get("pool", [])) else None
            if cid is not None and cid not in deck and cid not in set_it_up_cards(run):
                deck.append(cid)
        if deck:
            return dict(kind="set_it_up", cards=deck, left=left)
    loot = run.get("lucky_loot") or {}
    if loot.get("left", 0) > 0 and loot.get("cards"):
        return dict(kind="lucky_loot", cards=list(loot["cards"]), left=loot["left"])
    return None


def choose(run: Run, value):
    """Apply the player's pick for the waiting choice (Lucky Loot adds LUCKY_COPIES copies to the pool). value: {'kind': 'set_it_up' or 'lucky_loot', 'card': id}."""
    kind = (value or {}).get("kind")
    card = int((value or {}).get("card", 0))
    waiting = pending_choice(run)
    if not waiting or waiting["kind"] != kind:
        raise ValueError("No relic choice is waiting.")
    if card not in waiting["cards"]:
        raise ValueError("Choose one of the cards shown.")
    if kind == "set_it_up":
        set_it_up_cards(run).append(card)
        return
    run["pool"].extend([card] * LUCKY_COPIES)
    loot = run["lucky_loot"]
    loot["left"] -= 1
    loot.setdefault("taken", []).append(card)


def after_victory(run: Run, defeated_deck, copycat, engine) -> None:
    """Lucky Loot: one choice per copy from the defeated Deck (its distinct cards), unless Copycat or Dueling Engine."""
    import approved_relics as ar

    copies = ar.copies(run, "lucky_loot")
    run.pop("lucky_loot", None)
    if copies and defeated_deck and not copycat and not engine:
        run["lucky_loot"] = dict(
            cards=sorted(set(defeated_deck)),
            left=copies,
            duel=(run.get("duel") or {}).get("id"),
        )


def speed_factor(run: Run, events):
    """Speed Duelist: x2 for a win by turn 8, x0.5 after turn 12 (one turn more when going second, as duel_rewards counts)."""
    turns = max(
        [
            int(event.get("turns", 0) or 0)
            for event in events
            if event.get("kind") == "duel_metrics"
        ]
        or [0]
    )
    if not turns:
        return 1
    turn_offset = int(run.get("first_player") == 1)
    if turns <= FAST_WIN_TURN + turn_offset:
        return 2
    if turns > SLOW_WIN_TURN + turn_offset:
        return 0.5
    return 1
