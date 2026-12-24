"""The user's relic picks of 2026-12-09, from the numbered gap-relic sheets (#1-#75): new relics for Fiend, Warrior, FIRE,
WATER, WIND and EARTH decks, and ten fused relics (Fiend, Warrior, Fairy, banish, the four Attributes and Pyro), with the
user's changes to each. Recipes and shop categories are secret: never in patch notes or in-game.

Art: every one uses a card illustration no other relic uses (user: "even if the existing ones only use a cutout");
_legacy/tests/game/test_relics_dec9.py checks it.
"""

# key, name, price, rules text, illustration (card name), Type/Attribute filter, tag
ROWS = [
    (
        "infernal_tithe",
        "Infernal Tithe",
        90,
        "Each time you pay LP or take effect damage, Fiend monsters you control gain 400 ATK until the end of this turn.",
        "Infernalqueen Archfiend",
        "Fiend",
        "offense",
    ),
    (
        "infernal_recruiter",
        "Infernal Recruiter",
        70,
        "Once per Duel, if a Fiend monster you control is destroyed and sent to your GY: You can add 1 Fiend monster with 1500 or less ATK from your Deck to your hand.",
        "Fiend's Sanctuary",
        "Fiend",
        "draw",
    ),
    (
        "vanguard_call",
        "Vanguard Call",
        100,
        "Once per turn, when you Normal Summon a Warrior monster: You can Special Summon 1 Level 4 or lower Warrior monster from your hand in Defense Position.",
        "Marauding Captain",
        "Warrior",
        "offense",
    ),
    (
        "inherited_blade",
        "Inherited Blade",
        80,
        "Once per turn, if a monster you control that is equipped with an Equip Spell is destroyed: You can equip that Equip Spell from your GY to another face-up monster you control.",
        "Fusion Sword Murasame Blade",
        "",
        "offense",
    ),
    (
        "funeral_pyre",
        "Funeral Pyre",
        90,
        "Each time a FIRE monster you control is destroyed and sent to your GY: Inflict 600 damage to your opponent.",
        "Inferno",
        "FIRE",
        "offense",
    ),
    (
        "riptide",
        "Riptide",
        60,
        "Once per Duel, if a WATER monster you control is destroyed by battle: Return the monster that destroyed it to the hand.",
        "Penguin Soldier",
        "WATER",
        "defense",
    ),
    (
        "tailwind",
        "Tailwind",
        90,
        "Once per turn, when you Normal or Flip Summon a WIND monster: You can target 1 Spell/Trap your opponent controls; return it to the hand.",
        "Tornado Bird",
        "WIND",
        "defense",
    ),
    (
        "bedrock",
        "Bedrock",
        85,
        "Any battle damage your opponent takes from battles involving a Defense Position EARTH monster you control is doubled.",
        "Millennium Golem",
        "EARTH",
        "defense",
    ),
]
# key, name, rules text, illustration, pieces (relic_fusions.FUSED rows; the price is the sum of the pieces)
FUSED = [
    (
        "dark_rulers_court",
        "Dark Ruler's Court",
        "Fiend monsters you control gain 600 ATK. Each time you pay LP or take effect damage, Fiend monsters you control gain 300 ATK. Once per turn, if a Fiend monster is sent to your GY: You can Special Summon 1 Fiend monster with 1500 or less ATK from your Deck.",
        "Skull Archfiend of Lightning",
        ("horn", "infernal_tithe", "infernal_recruiter"),
    ),
    (
        "banner_of_the_vanguard",
        "Banner of the Vanguard",
        "Warrior and Beast-Warrior monsters you control gain 500 ATK. Once per turn, when you Normal Summon a Warrior or Beast-Warrior monster: You can Special Summon 1 Warrior or Beast-Warrior monster from your hand.",
        "Command Knight",
        ("blade", "vanguard_call"),
    ),
    (
        "legacy_of_the_sword",
        "Legacy of the Sword",
        "Once per Duel, during either player's Standby Phase, if you have an Equip Spell in your Deck: Add 1 of them to your hand at random. Each time a monster you control that is equipped with 1 or more Equip Spells leaves the field: You can equip those Equip Spells from your GY to other face-up monsters you control. Monsters you control that are equipped with 2 or more Equip Spells can make a second attack during each Battle Phase, and cannot be destroyed by card effects.",
        "Release Restraint",
        ("armory_aid", "ultimate_armory", "inherited_blade"),
    ),
    (
        "heavenly_court",
        "Heavenly Court",
        'Once per Duel, during either player\'s Standby Phase, if you have "The Sanctuary in the Sky" in your Deck: Activate it from your Deck. Each time you gain LP: Inflict damage to your opponent equal to the LP you gained, and Fairy monsters you control gain ATK equal to the LP you gained until the end of this turn. Once per turn, while "The Sanctuary in the Sky" is face-up on the field: You can Tribute 1 Fairy monster; Special Summon 1 Level 7 or higher Fairy monster from your hand or Deck, ignoring its Summoning conditions.',
        "Shinato, King of a Higher Plane",
        ("halo", "sanctuary_hymn", "herald_of_heaven"),
    ),
    (
        "dimensional_sovereign",
        "Dimensional Sovereign",
        "Monsters you control gain 100 ATK for each banished card. Once per turn, during your Standby Phase: You can banish 1 card from your Deck. Each time a monster you control inflicts battle damage to your opponent: You can target 1 card in either GY; banish it. Once per turn, during your End Phase: You can target 1 of your banished monsters; Special Summon it.",
        "Dimension Fusion",
        ("exile_standard", "omni_banishment", "ghost_destruction"),
    ),
    (
        "inferno_crown",
        "Inferno Crown",
        "FIRE monsters you control gain 400 ATK/DEF. Each time a FIRE monster you control is destroyed and sent to your GY: Inflict 1000 damage to your opponent. Once per turn, if a FIRE monster you control destroys an opponent's monster by battle: Inflict damage to your opponent equal to half that monster's original ATK.",
        "Infernal Flame Emperor",
        ("ember", "funeral_pyre"),
    ),
    (
        "maelstrom",
        "Maelstrom",
        "WATER monsters you control gain 400 ATK/DEF. Each time a WATER monster you control is destroyed by battle, return the monster that destroyed it to the hand. WATER monsters you control gain this effect.\n● Once per turn, during your Main Phase, if you control 3 or more face-up WATER monsters: You can target 1 card your opponent controls; return it to the hand.",
        "Tornado Wall",
        ("tide", "riptide"),
    ),
    # Discord Dec 19 #2 (Staruniva): ATK/DEF like the other Orb-built crowns (Inferno Crown, Maelstrom, Gaia's Bulwark).
    (
        "cyclone_crown",
        "Cyclone Crown",
        "WIND monsters you control gain 400 ATK/DEF. Each time you Normal or Flip Summon a WIND monster: You can target 1 card your opponent controls; return it to the hand. When an opponent's monster declares an attack on a WIND monster you control, while it is the only monster you control: You can make that attack a direct attack.",
        "Raiza the Storm Monarch",
        ("gale", "tailwind"),
    ),
    (
        "gaias_bulwark",
        "Gaia's Bulwark",
        "EARTH monsters you control gain 400 ATK/DEF. Any battle damage your opponent takes from battles involving a Defense Position EARTH monster you control is doubled. Attack Position monsters your opponent controls must attack, if able. Once per turn, at the start of your opponent's Battle Phase: You can change 1 Defense Position monster your opponent controls to face-up Attack Position.",
        "Granmarg the Rock Monarch",
        ("earth", "bedrock", "cursed_barbarians_rage"),
    ),
    (
        "wildfire",
        "Wildfire",
        "Pyro monsters you control gain 600 ATK. FIRE monsters you control gain 200 ATK/DEF. Each time a Pyro monster you control destroys an opponent's monster by battle: Inflict 1000 damage to your opponent.",
        "Spirit of Flames",
        ("storm_core", "ember"),
    ),
]
KEYS = frozenset(k for k, *_ in ROWS)
FUSED_KEYS = frozenset(k for k, *_ in FUSED)
SANCTUARY = 56433456  # The Sanctuary in the Sky
# Maelstrom's Ignition Effect uses description 1150 ("Activate"; 1105 "Send to Hand" is a Spirit script's): relic-usable.js lights the relic by it.


def install(artifact) -> None:
    """Adds each ROWS relic to content.ARTIFACTS; its effect kind is 'dec9_<key>' (see effect())."""
    for key, name, price, text, art, type_filter, tag in ROWS:
        artifact(key, name, price, text, art, "dec9_" + key, 0, tag, type_filter)


# ---- shared pieces ----------------------------------------------------------------------------------------------------
# Lua test for a face-up Fiend monster; the helpers below paste it into the scripts.
FIEND = "function(c) return c:IsFaceup() and c:IsRace(RACE_FIEND) end"


def _gain(group, value, until_end) -> str:
    """Each monster in `group` (a Lua expression) gains `value` ATK; until the End Phase, or while it stays face-up."""
    reset = "RESET_EVENT|RESETS_STANDARD" + (
        "|RESET_PHASE|PHASE_END" if until_end else ""
    )
    return f"""for c in {group}:Iter() do local x=Effect.CreateEffect(c) x:SetType(EFFECT_TYPE_SINGLE) x:SetCode(EFFECT_UPDATE_ATTACK) x:SetValue({value}) x:SetReset({reset}) c:RegisterEffect(x) end"""


def fiend_tithe(value, until_end):
    """Infernal Tithe (+400 until the End Phase) and Dark Ruler's Court (+300 for good): every LP payment of yours and every
    effect damage you take, one boost per payment or damage (Lava Golem's 1,000 is one).
    """
    from approved_relic_effects import event

    has = f"Duel.IsExistingMatchingCard({FIEND},0,LOCATION_MZONE,0,1,nil)"
    op = "--[[relic-hint]] " + _gain(
        f"Duel.GetMatchingGroup({FIEND},0,LOCATION_MZONE,0,nil)", value, until_end
    )
    return (
        event("EVENT_PAY_LPCOST", op, f"ep==0 and ev>0 and {has}")
        + "\n"
        + event(
            "EVENT_DAMAGE", op, f"ep==0 and ev>0 and (r&REASON_EFFECT)~=0 and {has}"
        )
    )


def after_chain(gone, once, action, ready) -> str:
    """A trigger on cards sent to the GY that acts outside any chain: a card can go there as a cost or in the middle of a
    Summon, so the action waits for the next adjustment with no chain (Storm Conduit's method). `once` is 'duel' or 'turn';
    the use is spent only when `action` returns true (the player can decline)."""
    spent = "used" if once == "duel" else "used==Duel.GetTurnCount()"
    mark = "used=true" if once == "duel" else "used=Duel.GetTurnCount()"
    # Review Dec 22 (itch MIC132): a Tribute (or material) sent during a Summon outside any chain must not let the action
    # run before that Summon is performed. Dark Ruler's Court filled the Tributed Fiend's zone and a Monarch stayed in the
    # hand with its effect still resolving. Such cards wait for the Summon to succeed or be negated.
    return f"""do local used,pending,wait={'false' if once=='duel' else '-1'},false,false
local l=Effect.GlobalEffect() l:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) l:SetCode(EVENT_TO_GRAVE)
l:SetCondition(function(e,tp,eg) return not ({spent}) and eg:IsExists({gone},1,nil) end)
l:SetOperation(function(e,tp,eg) pending=true if Duel.GetCurrentChain()==0 and eg:IsExists(function(c) return c:IsReason(REASON_SUMMON) or c:IsReason(REASON_MATERIAL) end,1,nil) then wait=true end end) Duel.RegisterEffect(l,0)
for _,code in ipairs({{EVENT_SUMMON_SUCCESS,EVENT_SPSUMMON_SUCCESS,EVENT_MSET,EVENT_SUMMON_NEGATED,EVENT_SPSUMMON_NEGATED}}) do
 local w=Effect.GlobalEffect() w:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) w:SetCode(code) w:SetOperation(function() wait=false end) Duel.RegisterEffect(w,0) end
local a=Effect.GlobalEffect() a:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) a:SetCode(EVENT_ADJUST)
a:SetCondition(function() return pending and not wait and Duel.GetCurrentChain()==0 end)
a:SetOperation(function(e) pending=false if {spent} or not ({ready}) then return end
 if (function() {action} end)() then {mark} end end) Duel.RegisterEffect(a,0) end"""


def fiend_search():
    """Infernal Recruiter: once per Duel, when a Fiend you control is destroyed and sent to your GY, search a Fiend with 1500 or less ATK."""
    gone = "function(c) return c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and c:IsReason(REASON_DESTROY) and c:IsLocation(LOCATION_GRAVE) and c:IsControler(0) and (c:GetPreviousRaceOnField()&RACE_FIEND)~=0 end"
    can = "function(c) return c:IsMonster() and c:IsRace(RACE_FIEND) and c:IsAttackBelow(1500) and c:IsAbleToHand() end"
    return after_chain(
        gone,
        "duel",
        f"""local g=Duel.GetMatchingGroup({can},0,LOCATION_DECK,0,nil) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATOHAND) local s=g:Select(0,0,1,nil)
 if #s==0 then return false end --[[relic-hint]] Duel.SendtoHand(s,nil,REASON_EFFECT) Duel.ConfirmCards(1,s) return true""",
        f"Duel.IsExistingMatchingCard({can},0,LOCATION_DECK,0,1,nil)",
    )


def fiend_summon():
    """Once per turn, when any Fiend is sent to your GY from anywhere: Special Summon a Fiend with 1500 or less ATK from the Deck."""
    # Any Fiend sent to your GY from anywhere: the field, the hand (discards, costs) or the Deck (user's "(from anywhere)").
    gone = "function(c) return c:IsLocation(LOCATION_GRAVE) and c:IsControler(0) and c:IsMonster() and c:IsRace(RACE_FIEND) end"
    can = "function(c,e) return c:IsMonster() and c:IsRace(RACE_FIEND) and c:IsAttackBelow(1500) and c:IsCanBeSpecialSummoned(e,0,0,false,false) end"
    return after_chain(
        gone,
        "turn",
        f"""local g=Duel.GetMatchingGroup({can},0,LOCATION_DECK,0,nil,e) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local s=g:Select(0,0,1,nil)
 if #s==0 then return false end --[[relic-hint]] Duel.SpecialSummon(s,0,0,0,false,false,POS_FACEUP) return true""",
        f"Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({can},0,LOCATION_DECK,0,1,nil,e)",
    )


def warrior_call(level4, position, races="RACE_WARRIOR"):
    """Vanguard Call (a Level 4 or lower Warrior, Defense Position) and Banner of the Vanguard (any Warrior or
    Beast-Warrior, either position, the player's choice): once per turn, when you Normal Summon one of `races` (Tribute
    Summons too).
    """
    from approved_relic_effects import event

    can = f"function(c,e) return c:IsMonster() and c:IsRace({races}){' and c:IsLevelBelow(4)' if level4 else ''} and c:IsCanBeSpecialSummoned(e,0,0,false,false,{position}) end"
    warrior = f"eg:IsExists(function(c) return c:IsControler(0) and c:IsFaceup() and c:IsRace({races}) end,1,nil)"
    return (
        "do local used=-1 "
        + event(
            "EVENT_SUMMON_SUCCESS",
            f"""local g=Duel.GetMatchingGroup({can},0,LOCATION_HAND,0,nil,e) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local s=g:Select(0,0,1,nil)
 if #s==0 then return end used=Duel.GetTurnCount() --[[relic-hint]] Duel.SpecialSummon(s,0,0,0,false,false,{position})""",
            f"used~=Duel.GetTurnCount() and {warrior} and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({can},0,LOCATION_HAND,0,1,nil,e)",
        )
        + " end"
    )


# Equip Spells whose equip effect only exists through their activation (its choice or cost is made then): 7 Completed
# (ATK or DEF), Sword of the Soul-Eater (Tributes), Scroll of Bewitchment (Attribute), Psychic Blade (LP paid).
ACTIVATION_ONLY_EQUIPS = "86198326,5371656,10352095,75539614"


def equip_carry(destroyed_only, once_per_turn) -> str:
    """Inherited Blade / Legacy of the Sword. Before a face-up monster you control leaves the field (destroyed only, for
    Inherited Blade), its Equip Spells are noted; the core then destroys them for having no target (REASON_LOST_TARGET)
    and they reach the GY. Outside any chain the player can equip each of them from the GY to another face-up monster they
    control that it can equip (its own equip limit, e.g. Warrior-only Equips). Inherited Blade is spent only when it does.
    """
    why = " and c:IsReason(REASON_DESTROY)" if destroyed_only else ""
    # Discord Dec 19 #39 (李一依, 7 Completed came back with no ATK/DEF; user: excluded by the official rules): an Equip Spell
    # whose bonus is chosen or paid for when it is activated has nothing to give when equipped without being activated, so
    # it is never noted (ACTIVATION_ONLY_EQUIPS).
    return f"""do local used,marked,waiting=-1,{{}},{{}}
local function equipspell(q) return q:IsType(TYPE_SPELL) and q:IsType(TYPE_EQUIP) and not q:IsOriginalCode({ACTIVATION_ONLY_EQUIPS}) end
local p=Effect.GlobalEffect() p:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) p:SetCode(EVENT_LEAVE_FIELD_P)
p:SetOperation(function(e,tp,eg) for c in eg:Iter() do if c:IsControler(0) and c:IsLocation(LOCATION_MZONE) and c:IsFaceup(){why} then
 for q in c:GetEquipGroup():Iter() do if equipspell(q) then marked[q]=true end end end end end) Duel.RegisterEffect(p,0)
local t=Effect.GlobalEffect() t:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) t:SetCode(EVENT_TO_GRAVE)
t:SetOperation(function(e,tp,eg) for q in eg:Iter() do if marked[q] then marked[q]=nil if q:IsReason(REASON_LOST_TARGET) and q:IsControler(0) then table.insert(waiting,q) end end end end) Duel.RegisterEffect(t,0)
local a=Effect.GlobalEffect() a:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) a:SetCode(EVENT_ADJUST)
a:SetCondition(function() return #waiting>0 and Duel.GetCurrentChain()==0 end)
a:SetOperation(function(e) local list=waiting waiting={{}}
 for _,q in ipairs(list) do
  if {"used==Duel.GetTurnCount()" if once_per_turn else "false"} then return end
  local g=Duel.GetMatchingGroup(function(m) return m:IsFaceup() and q:CheckEquipTarget(m) end,0,LOCATION_MZONE,0,nil)
  if q:IsLocation(LOCATION_GRAVE) and #g>0 and Duel.GetLocationCount(0,LOCATION_SZONE)>0 then
   Duel.Hint(HINT_CARD,0,q:GetOriginalCode()) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_EQUIP) local s=g:Select(0,0,1,nil)
   if #s>0 then {"used=Duel.GetTurnCount() " if once_per_turn else ""}--[[relic-hint]] Duel.Equip(0,q,s:GetFirst()) end
  end
 end end) Duel.RegisterEffect(a,0) end"""


def fire_destroyed(damage):
    """Each time FIRE monsters you control are destroyed and sent to your GY: inflict `damage` per monster to the opponent."""
    from approved_relic_effects import event

    gone = "function(c) return c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and c:IsReason(REASON_DESTROY) and c:IsLocation(LOCATION_GRAVE) and c:IsControler(0) and (c:GetPreviousAttributeOnField()&ATTRIBUTE_FIRE)~=0 end"
    return event(
        "EVENT_TO_GRAVE",
        f"local n=eg:FilterCount({gone},nil) if n>0 then --[[relic-hint]] Duel.Damage(1,{damage}*n,REASON_EFFECT) end",
        f"eg:IsExists({gone},1,nil)",
    )


def water_return(once_per_duel) -> str:
    """Riptide (once per Duel; mandatory) and Maelstrom (each time): the opponent's monster that destroyed your WATER
    monster by battle goes back to the hand (a Fusion Monster to the Extra Deck)."""
    return f"""do local used=false
local function killer(eg) for c in eg:Iter() do if c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and (c:GetPreviousAttributeOnField()&ATTRIBUTE_WATER)~=0 then
 local rc=c:GetReasonCard() if rc and rc:IsLocation(LOCATION_MZONE) and rc:IsControler(1) and rc:IsAbleToHand() then return rc end end end end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_BATTLE_DESTROYED)
e:SetCondition(function(e,tp,eg) return {"not used and " if once_per_duel else ""}killer(eg)~=nil end)
e:SetOperation(function(e,tp,eg) local rc=killer(eg) if not rc then return end {"used=true " if once_per_duel else ""}--[[relic-hint]] Duel.SendtoHand(rc,nil,REASON_EFFECT) end)
Duel.RegisterEffect(e,0) end"""


def wind_bounce(any_card, once_per_turn) -> str:
    """Tailwind (a Spell/Trap, once per turn) and Cyclone Crown (any card, each time): when you Normal or Flip Summon a WIND
    monster, return 1 card your opponent controls to the hand."""
    card = (
        "Card.IsAbleToHand"
        if any_card
        else "function(c) return c:IsSpellTrap() and c:IsAbleToHand() end"
    )
    wind = "function(c) return c:IsControler(0) and c:IsFaceup() and c:IsAttribute(ATTRIBUTE_WIND) end"
    spent = "used==Duel.GetTurnCount()" if once_per_turn else "false"
    return f"""do local used=-1
for _,code in ipairs({{EVENT_SUMMON_SUCCESS,EVENT_FLIP_SUMMON_SUCCESS}}) do
 local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(code)
 e:SetCondition(function(e,tp,eg) return not ({spent}) and eg:IsExists({wind},1,nil) and Duel.IsExistingMatchingCard({card},0,0,LOCATION_ONFIELD,1,nil) end)
 e:SetOperation(function(e) local g=Duel.GetMatchingGroup({card},0,0,LOCATION_ONFIELD,nil) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_RTOHAND) local s=g:Select(0,0,1,nil)
  if #s==0 then return end used=Duel.GetTurnCount() Duel.HintSelection(s) --[[relic-hint]] Duel.SendtoHand(s,nil,REASON_EFFECT) end)
 Duel.RegisterEffect(e,0) end end"""


def earth_double():
    """Bedrock and Gaia's Bulwark: battle damage the opponent takes from a battle where your monster is a Defense Position
    EARTH monster (attacked, or attacking from Defense Position under Labyrinth Bastion or Shield Bash) is doubled.
    """
    from approved_relic_effects import event

    mine = """(function() local a,d=Duel.GetAttacker(),Duel.GetAttackTarget() local m=(a and a:IsControler(0) and a) or (d and d:IsControler(0) and d) or nil
 return m~=nil and m:IsDefensePos() and m:IsAttribute(ATTRIBUTE_EARTH) end)()"""
    return event(
        "EVENT_PRE_BATTLE_DAMAGE",
        "--[[relic-hint]] Duel.ChangeBattleDamage(1,Duel.GetBattleDamage(1)*2)",
        f"ep==1 and Duel.GetBattleDamage(1)>0 and {mine}",
    )


def effect(kind: str):
    """The Lua script of a ROWS relic from its effect kind 'dec9_<key>'; None for any other kind."""
    if not kind.startswith("dec9_"):
        return None
    key = kind[5:]
    if key == "infernal_tithe":
        return fiend_tithe(400, True)
    if key == "infernal_recruiter":
        return fiend_search()
    if key == "vanguard_call":
        return warrior_call(True, "POS_FACEUP_DEFENSE")
    if key == "inherited_blade":
        return equip_carry(True, True)
    if key == "funeral_pyre":
        return fire_destroyed(600)
    if key == "riptide":
        return water_return(True)
    if key == "tailwind":
        return wind_bounce(False, True)
    if key == "bedrock":
        return earth_double()
    return None


def fused(key: str):
    """The fused relics' rules (relic_fusions.effect hands their keys here)."""
    from approved_relic_effects import event, phase, stat, summon_proc

    both = lambda v, t: (
        stat("EFFECT_UPDATE_ATTACK", v, t) + "\n" + stat("EFFECT_UPDATE_DEFENSE", v, t)
    )
    if key == "dark_rulers_court":
        return "\n".join(
            (
                stat("EFFECT_UPDATE_ATTACK", 600, "c:IsRace(RACE_FIEND)"),
                fiend_tithe(300, False),
                fiend_summon(),
            )
        )
    if key == "banner_of_the_vanguard":
        return "\n".join(
            (
                stat(
                    "EFFECT_UPDATE_ATTACK",
                    500,
                    "c:IsRace(RACE_WARRIOR|RACE_BEASTWARRIOR)",
                ),
                warrior_call(False, "POS_FACEUP", "RACE_WARRIOR|RACE_BEASTWARRIOR"),
            )
        )
    if key == "legacy_of_the_sword":
        equips = "c:GetEquipGroup():FilterCount(function(x) return x:IsSpell() and x:IsType(TYPE_EQUIP) end,nil)>=2"
        # Armory Aid's search: once per Duel, during either player's Standby Phase (user, 2026-12-21).
        from approved_relic_effects import standby_hand

        aid = standby_hand("c:IsSpell() and c:IsType(TYPE_EQUIP)")
        return "\n".join(
            (
                aid,
                equip_carry(False, False),
                stat("EFFECT_EXTRA_ATTACK", 1, equips),
                stat("EFFECT_INDESTRUCTABLE_EFFECT", 1, equips),
            )
        )
    if key == "heavenly_court":
        # The Sanctuary goes to an empty Field Zone, as Ocean Dominion's Umi does. Every LP gain of yours, by any card or relic.
        # Once per Duel, during either player's Standby Phase, when both hold (user, 2026-12-19).
        from approved_relic_effects import standby_once

        # Discord Dec 19 #40 (user's call, option A): a real activation from the Deck (a chain link, so "when you activate a
        # Field Spell" effects such as Agents of Heaven see it). The core only moves a Deck card to a Spell & Trap Zone when it
        # activates it, so it goes face-down to the Field Zone first; a card that cannot be activated stays placed face-up.
        place = standby_once(
            f"not Duel.GetFieldCard(0,LOCATION_FZONE,0) and Duel.IsExistingMatchingCard(Card.IsCode,0,LOCATION_DECK,0,1,nil,{SANCTUARY})",
            f"local tc=Duel.GetFirstMatchingCard(Card.IsCode,0,LOCATION_DECK,0,nil,{SANCTUARY}) --[[relic-hint]] Duel.MoveToField(tc,0,0,LOCATION_FZONE,POS_FACEDOWN,true)"
            " local te=tc:GetActivateEffect() if te and te:IsActivatable(0) then Duel.Activate(te) else Duel.ChangePosition(tc,POS_FACEUP) end",
        )
        fairy = "Duel.GetMatchingGroup(function(c) return c:IsFaceup() and c:IsRace(RACE_FAIRY) end,0,LOCATION_MZONE,0,nil)"
        # flag Dec 10 (994b8cbc): label 937203 skips LP gained from a Heavenly Court's own damage. Under Effect Reverser with
        # Relic Mirror both players' Courts turned each other's damage into gains forever (core recursion error, Lua error).
        hymn = event(
            "EVENT_RECOVER",
            "--[[relic-hint]] Duel.Damage(1,ev,REASON_EFFECT) "
            + _gain(fairy, "ev", True),
            "ep==0 and ev>0 and not (re~=nil and re:GetLabel()==937203)",
        ).replace(
            "e:SetCode(EVENT_RECOVER)", "e:SetCode(EVENT_RECOVER) e:SetLabel(937203)", 1
        )
        # Herald of Heaven's summon procedure, once per turn instead of once per Duel.
        herald = summon_proc(
            None,
            "LOCATION_HAND|LOCATION_DECK",
            0,
            "used==Duel.GetTurnCount()",
            "local function fodder(c,tp) return c:IsRace(RACE_FAIRY) and c:IsReleasable() and D.GetMZoneCount(tp,c)>0 end",
            f"return D.IsEnvironment({SANCTUARY}) and D.IsExistingMatchingCard(fodder,tp,LOCATION_MZONE,0,1,nil,tp)",
            "D.Hint(HINT_SELECTMSG,tp,HINTMSG_RELEASE) local sg=D.GetMatchingGroup(fodder,tp,LOCATION_MZONE,0,nil,tp):Select(tp,1,1,true,nil) if not sg or #sg==0 then return false end",
            "used=Duel.GetTurnCount() Duel.Release(sg,REASON_COST)",
            "-1",
            handlers="function(c) return c:IsMonster() and c:IsRace(RACE_FAIRY) and c:GetOriginalLevel()>=7 end",
        )
        return "\n".join((place, hymn, herald))
    if key == "dimensional_sovereign":
        atk = stat(
            "EFFECT_UPDATE_ATTACK",
            "function() return 100*Duel.GetFieldGroupCount(0,LOCATION_REMOVED,LOCATION_REMOVED) end",
        )
        standby = phase(
            "STANDBY",
            "local g=Duel.GetMatchingGroup(Card.IsAbleToRemove,0,LOCATION_DECK,0,nil) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_REMOVE) local s=g:Select(0,0,1,nil) if #s>0 then --[[relic-hint]] Duel.Remove(s,POS_FACEUP,REASON_EFFECT) end Duel.ShuffleDeck(0)",
            "Duel.IsExistingMatchingCard(Card.IsAbleToRemove,0,LOCATION_DECK,0,1,nil)",
        )
        ghost = event(
            "EVENT_BATTLE_DAMAGE",
            "local g=Duel.GetMatchingGroup(Card.IsAbleToRemove,0,LOCATION_GRAVE,LOCATION_GRAVE,nil) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_REMOVE) local s=g:Select(0,0,1,nil) if #s>0 then Duel.HintSelection(s) --[[relic-hint]] Duel.Remove(s,POS_FACEUP,REASON_EFFECT) end",
            "ep==1 and Duel.IsExistingMatchingCard(Card.IsAbleToRemove,0,LOCATION_GRAVE,LOCATION_GRAVE,1,nil)",
        )
        can = "function(c,e) return c:IsFaceup() and c:IsMonster() and c:IsCanBeSpecialSummoned(e,0,0,false,false) end"
        back = phase(
            "END",
            f"local g=Duel.GetMatchingGroup({can},0,LOCATION_REMOVED,0,nil,e) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local s=g:Select(0,0,1,nil) if #s>0 then --[[relic-hint]] Duel.SpecialSummon(s,0,0,0,false,false,POS_FACEUP) end",
            f"Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({can},0,LOCATION_REMOVED,0,1,nil,e)",
        )
        return "\n".join((atk, standby, ghost, back))
    if key == "inferno_crown":
        fire = "function(c) return c:IsControler(0) and c:IsAttribute(ATTRIBUTE_FIRE) and c:IsStatus(STATUS_OPPO_BATTLE) and c:GetBattleTarget()~=nil end"
        half = (
            "do local used=-1 "
            + event(
                "EVENT_BATTLE_DESTROYING",
                f"local t=eg:Filter({fire},nil):GetFirst():GetBattleTarget() used=Duel.GetTurnCount() --[[relic-hint]] Duel.Damage(1,math.floor(math.max(t:GetBaseAttack(),0)/2),REASON_EFFECT)",
                f"used~=Duel.GetTurnCount() and eg:IsExists({fire},1,nil)",
            )
            + " end"
        )
        return "\n".join(
            (both(400, "c:IsAttribute(ATTRIBUTE_FIRE)"), fire_destroyed(1000), half)
        )
    if key == "maelstrom":
        # The Main Phase return is an Ignition Effect on each face-up WATER monster you control (shared once per turn), like
        # Mimicry's, so it is offered with your other actions.
        from approved_relic_effects import each_card

        start, finish = each_card(
            "c",
            "Duel.GetMatchingGroup(Card.IsMonster,0,LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE,LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE,nil)",
        )
        water = "function(x) return x:IsFaceup() and x:IsAttribute(ATTRIBUTE_WATER) end"
        bounce = f"""do local used=-1
{start}
 local s=Effect.CreateEffect(c) s:SetDescription(1150) s:SetCategory(CATEGORY_TOHAND) s:SetType(EFFECT_TYPE_IGNITION) s:SetProperty(EFFECT_FLAG_UNCOPYABLE|EFFECT_FLAG_CARD_TARGET) s:SetRange(LOCATION_MZONE)
 s:SetCondition(function(e,tp) local h=e:GetHandler() return tp==0 and used~=Duel.GetTurnCount() and h:IsControler(0) and ({water})(h) and Duel.GetMatchingGroupCount({water},0,LOCATION_MZONE,0,nil)>=3 end)
 s:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk,chkc) if chkc then return chkc:IsOnField() and chkc:IsControler(1-tp) and chkc:IsAbleToHand() end
  if chk==0 then return Duel.IsExistingTarget(Card.IsAbleToHand,tp,0,LOCATION_ONFIELD,1,nil) end
  used=Duel.GetTurnCount() Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_RTOHAND) local g=Duel.SelectTarget(tp,Card.IsAbleToHand,tp,0,LOCATION_ONFIELD,1,1,nil) Duel.SetOperationInfo(0,CATEGORY_TOHAND,g,1,0,0) end)
 s:SetOperation(function(e) local tc=Duel.GetFirstTarget() if tc and tc:IsRelateToEffect(e) then --[[relic-hint]] Duel.SendtoHand(tc,nil,REASON_EFFECT) end end)
 c:RegisterEffect(s){finish} end"""
        return "\n".join(
            (both(400, "c:IsAttribute(ATTRIBUTE_WATER)"), water_return(False), bounce)
        )
    if key == "cyclone_crown":
        direct = """do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_ATTACK_ANNOUNCE)
e:SetCondition(function() local a,t=Duel.GetAttacker(),Duel.GetAttackTarget()
 return a and a:IsControler(1) and t and t:IsControler(0) and t:IsFaceup() and t:IsAttribute(ATTRIBUTE_WIND) and Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)==1 end)
e:SetOperation(function() --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end --[[relic-hint]] Duel.ChangeAttackTarget(nil) end) Duel.RegisterEffect(e,0) end"""
        return "\n".join(
            (
                both(400, "c:IsAttribute(ATTRIBUTE_WIND)"),
                wind_bounce(True, False),
                direct,
            )
        )  # Discord Dec 19 #2: ATK/DEF
    if key == "gaias_bulwark":
        # Discord, Dec 10 (Raka): "forcing the opponent to attack on a two augment fusion of really common peices is borked".
        # The user added the shadow relic Barbarian's Rage to the recipe and took the effect closer to it: only the opponent's
        # Attack Position monsters must attack (no forced Battle Phase any more), and once per turn, at the start of their
        # Battle Phase, you can change 1 of their Defense Position monsters to face-up Attack Position (it must then attack).
        # Barbarian's Rage's own drawback (your Attack Position monsters must attack too) is gone in the fused relic.
        force = """do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_MUST_ATTACK) e:SetTargetRange(0,LOCATION_MZONE)
e:SetTarget(function(e,c) return c:IsAttackPos() end) Duel.RegisterEffect(e,0) end"""
        turn = event(
            "EVENT_PHASE_START|PHASE_BATTLE_START",
            """local g=Duel.GetMatchingGroup(Card.IsDefensePos,0,0,LOCATION_MZONE,nil) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_POSCHANGE) local s=g:Select(0,0,1,nil)
 if #s==0 then return end Duel.HintSelection(s) --[[relic-hint]] Duel.ChangePosition(s,POS_FACEUP_ATTACK)""",
            "Duel.GetTurnPlayer()==1 and Duel.IsExistingMatchingCard(Card.IsDefensePos,0,0,LOCATION_MZONE,1,nil)",
        )
        return "\n".join(
            (both(400, "c:IsAttribute(ATTRIBUTE_EARTH)"), earth_double(), force, turn)
        )
    if key == "wildfire":
        pyro = "function(c) return c:IsControler(0) and c:IsRace(RACE_PYRO) and c:IsStatus(STATUS_OPPO_BATTLE) end"
        burn = event(
            "EVENT_BATTLE_DESTROYING",
            f"--[[relic-hint]] Duel.Damage(1,1000*eg:FilterCount({pyro},nil),REASON_EFFECT)",
            f"eg:IsExists({pyro},1,nil)",
        )
        return "\n".join(
            (
                stat("EFFECT_UPDATE_ATTACK", 600, "c:IsRace(RACE_PYRO)"),
                both(200, "c:IsAttribute(ATTRIBUTE_FIRE)"),
                burn,
            )
        )
    return None
