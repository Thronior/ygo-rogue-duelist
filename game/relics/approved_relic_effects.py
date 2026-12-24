"""The duel scripts (Lua text for the EDOPro core) of the approved relics, shadow relics and curses; all effects are persistent duel rules.

artifact_effects.py calls effect(kind) with a relic's effect kind ('approved_<id>') and passives.py joins the returned
Lua into the duel's script; passives.py also calls the curse builders below (shield_breaker, hand_limiter, time_limit ...)
and relic_fusions.py and the relics_dec9*.py files reuse the helpers (stat, event, phase, summon_proc, each_card).
Everything here is a string of Lua. `Duel.RegisterEffect(e,0)` registers a global effect for player 0, the human; passives.py
rewrites the player numbers for the opponent's copy of a relic. The markers `--[[relic-hint]]` and `--[[relic-ask]]` are
replaced by passives.py with hints that make the client show the relic's art when it acts or asks a question.
"""

from game_types import Card, Run


def stat(code, value, target="true", enemy: bool = False) -> str:
    """Lua for a continuous stat effect (`code` such as EFFECT_UPDATE_ATTACK) on your face-up monsters (the opponent's if `enemy`) that `target` accepts."""
    return f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({code}) e:SetTargetRange({"0,LOCATION_MZONE" if enemy else "LOCATION_MZONE,0"}) e:SetTarget(function(e,c) return c:IsFaceup() and ({target}) end) e:SetValue({value}) Duel.RegisterEffect(e,0) end"""


def event(code, operation, condition="true", phase: bool = False) -> str:
    """Lua for a continuous effect that runs `operation` when event `code` happens and `condition` holds (`phase`: once per phase)."""
    return f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode({code}) {"e:SetCountLimit(1)" if phase else ""} e:SetCondition(function(e,tp,eg,ep,ev,re,r,rp) return {condition} end) e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp) {operation} end) Duel.RegisterEffect(e,0) end"""


def phase(which, op, condition="true"):
    """Lua for 'at the start of your <which> Phase' (STANDBY, END ...), on your own turn only, once per turn."""
    return event(
        "EVENT_PHASE_START|PHASE_" + which,
        op,
        "Duel.GetTurnPlayer()==0 and (" + condition + ")",
        True,
    )


# Relics that used to put a card on the field "at the start of the Duel" (user, 2026-12-19): once per Duel, during either
# player's Standby Phase, when there is something for them to place or Summon. With nothing yet (the card is not in the
# Deck, no free zone), every later Standby Phase tries again until it can. A Tag partner's Deck is only reachable on
# their own turns, so a relic waits for the duelist who has the card (Harpie Lady Sisters' Nest, Discord Dec 18). The
# effect is never reset before it summons (My Pride and Soul, Dark Lotus: a reset effect cannot summon).
# flag: a Duel flag of the owner for relics that name one card, so two scripts of the relic (a Copycat Mirror copy, a fused
# relic that runs its piece's effect) add it only once, as the start-of-Duel "unless one is already in the hand" did. Both
# conditions pass in the same Standby Phase before either operation runs, so the operation checks the flag again.
def standby_once(condition, operation, flag=None) -> str:
    if flag:
        condition, operation = (
            f"Duel.GetFlagEffect(tp,{flag})==0 and ({condition})",
            f"if Duel.GetFlagEffect(tp,{flag})>0 then return end Duel.RegisterFlagEffect(tp,{flag},0,0,1) {operation}",
        )
    # The operation checks the condition again (flag 340dcb6a, Dec 23): another relic's Standby operation can take the card
    # first (Overwhelming Power Summoned the only Blue-Eyes in the Deck, then My Pride and Soul summoned nil: a script
    # error). Then the relic waits for a later Standby Phase.
    return f"""do local done=false local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY)
e:SetCondition(function(e,tp) return not done and ({condition}) end)
e:SetOperation(function(e,tp) if done or not ({condition}) then return end done=true {operation} end) Duel.RegisterEffect(e,0) end"""


# Relics that added cards "to your starting hand" (user, 2026-12-21: "check if the player has a target or not before
# activating (like the other ones that do now)"): the same once per Duel Standby Phase, when the Deck holds a card for them
# (a Tag partner's Deck on their own turns; once per team, as the field relics). card: a Lua test of c; up to `count` random
# matching cards from the Deck go to the hand. The Duel flags below are for the one-card relics (standby_once's flag).
HAND_FLAGS = {
    "stronghold": 190091001,
    "metalmorph": 190091002,
    "necrovalley": 190091003,
    "transformation": 190091004,
    "level_up": 190091005,
}


def standby_hand(card: str, count=1, flag=None):
    return (
        f"""do local function want(c) return ({card}) and c:IsAbleToHand() end
"""
        + standby_once(
            "Duel.IsExistingMatchingCard(want,0,LOCATION_DECK,0,1,nil)",
            f"local g=Duel.GetMatchingGroup(want,0,LOCATION_DECK,0,nil) --[[relic-hint]] Duel.SendtoHand(g:RandomSelect(0,math.min({count},#g)),0,REASON_RULE) Duel.ShuffleDeck(0)",
            HAND_FLAGS[flag] if flag else None,
        )
        + " end"
    )


# "Once per Duel, (at the start of) your first Standby Phase" relics in a Tag Duel (user, 2026-12-08: once per team, not
# once per member). The team shares its relics, members alternate the team's turns and each has their own hand, Deck and
# Extra Deck, so the first GetPlayersCount(0) team Standby Phases (`seen`) are each member's first one. The relic resolves
# in the first of them whose duelist can use it (`done`); a member with nothing for it passes it on. Outside Tag
# GetPlayersCount is 1: only the first Standby Phase counts, as before. Twin Eyes, Dark Lotus and Mulligan's Offer.
TEAM_ONCE = "local seen,done=0,false"

# Discord Dec 19 #8 (TricMagic: a Set Cold Wave could not be activated at the start of the opponent's Main Phase 1 under
# Spell Ambush; user: "will fix"). With Spell Sanctuary or Spell Ambush a Set Spell has Quick-Play speed in the opponent's
# turn, but the core gives the non-turn player no chance to act when Main Phase 1 starts (processor.cpp Turn step 7), so a
# Spell that can only be activated "at the start of Main Phase 1" (Cold Wave, the only one in the game: CheckPhaseActivity)
# could never be. At that moment the relic offers it, and Duel.Activate opens a normal chain (Processors::ActivateEffect
# checks the card can be activated, then the turn player may respond).
START_OF_MAIN1_SPELLS = "60682203"
START_OF_MAIN1_WINDOW = f"""do local w=Effect.GlobalEffect() w:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) w:SetCode(EVENT_PHASE_START|PHASE_MAIN1)
w:SetCondition(function(e,tp) return Duel.GetTurnPlayer()==1 end)
w:SetOperation(function(e,tp) local g=Duel.GetMatchingGroup(function(c) local te=c:GetActivateEffect() return c:IsFacedown() and c:IsOriginalCode({START_OF_MAIN1_SPELLS}) and te~=nil and te:IsActivatable(tp) end,0,LOCATION_SZONE,0,nil)
 local c=g:GetFirst() if not c then return end
 --[[relic-ask]] if not Duel.SelectEffectYesNo(0,c) then return end
 Duel.Activate(c:GetActivateEffect()) end)
Duel.RegisterEffect(w,0) end"""


def each_card(var, group):
    """The opening and closing Lua around a per-card loop that registers effects on the player's cards. In a Tag Duel the core
    keeps the partner's Deck, hand and Extra Deck aside until their turn, so a loop run once when the script loads never reaches
    them (behaviour flag 5a313fbb, 2026-11-18: Dragon Lord's Decree never offered to the second duelist). The loop runs again at
    the start of every Draw Phase and handles each card once."""
    return (
        f"local given={{}} local function give() for {var} in {group}:Iter() do if not given[{var}] then given[{var}]=true",
        " end end end give() " + event("EVENT_PHASE_START|PHASE_DRAW", "give()"),
    )


# Card ids of Spells and Traps that can only Special Summon in Defense Position; Berserker's Pact would leave them doing nothing.
DEFENSE_ONLY_SUMMONS = "26905245,40703222,29843091,73915051,42534368,92924317,60764581,13955608,33057951,75622824,79852326"

# Card ids whose Special Summon effects only summon in Defense Position, Spells and Traps or not.
DEFENSE_SUMMON_EFFECTS = "6104968,9074847,9156135,13386503,13955608,22567609,26905245,27911549,29843091,31709826,33057951,34124316,40703222,42534368,43434803,58551308,60764581,73915051,75622824,79106360,79852326,81210420,92924317"
# A summon that could go either way goes to Attack Position.
ATTACK_ONLY_SUMMONS = "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_FORCE_SPSUMMON_POSITION) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) e:SetTarget(function(e,c,sump,sumtype,sumpos) return not sumpos or (sumpos&POS_FACEUP_ATTACK)~=0 end) e:SetValue(POS_FACEUP_ATTACK) Duel.RegisterEffect(e,0) end"

# Berserker's Pact (user, 2026-11-18): the core takes the highest EFFECT_EXTRA_ATTACK value, so a plain +1 did nothing for
# Mataza the Zapper. The relic's value is 1 more than the card's best other extra-attack effect. Relic copies carry a label
# and skip each other, so two copies (Relic Mirror) never evaluate one another.
BERSERK_LABEL = (
    0x42455253  # 'BERS' in ASCII; marks the relic's own extra-attack effects
)
# Its must-attack clause (user, 2026-12-08). The core then offers no Main Phase 2 or End Phase while a monster that must
# attack can still declare one, the relic's second attack included, and none from Main Phase 1 while one could attack.
BERSERK_MUST_ATTACK = "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_MUST_ATTACK) e:SetTargetRange(LOCATION_MZONE,0) Duel.RegisterEffect(e,0) end"
BERSERK_ATTACK = f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_EXTRA_ATTACK) e:SetLabel({BERSERK_LABEL}) e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsFaceup() end) e:SetValue(function(e,c) local n=0 for _,x in ipairs({{c:GetCardEffect(EFFECT_EXTRA_ATTACK)}}) do if x~=e and x:GetLabel()~={BERSERK_LABEL} then local v=x:GetValue() if type(v)=='function' then v=v(x,c) end if type(v)=='number' and v>n then n=v end end end return n+1 end) Duel.RegisterEffect(e,0) end"""

# Infinite Cards (Discord, 2026-11-25): "There is no limit to the hand size of each player." Every relic, shadow relic and
# curse hand limit is written here, and none applies while a face-up Infinite Cards whose effect is not negated is on
# either field, whichever hand limit the core happens to read. The hand warning in mobile.js (handSizeLimit) matches it.
INFINITE_CARDS = 94163677  # card id of Infinite Cards
NO_INFINITE_CARDS = f"function() return not Duel.IsExistingMatchingCard(function(c) return c:IsFaceup() and c:IsCode({INFINITE_CARDS}) and not c:IsDisabled() end,0,LOCATION_ONFIELD,LOCATION_ONFIELD,1,nil) end"


def player_rule(code, value) -> str:
    """Lua for a player-wide rule effect (for you only) with the given EFFECT_ code and value."""
    condition = (
        f" e:SetCondition({NO_INFINITE_CARDS})" if code == "EFFECT_HAND_LIMIT" else ""
    )
    return f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD){condition} e:SetCode({code}) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) e:SetValue({value}) Duel.RegisterEffect(e,0) end"""


STRONGHOLD = 13955608  # Stronghold the Moving Fortress
HARPIE_LADY = 76812113  # Harpie Lady (Harpie's Call, Harpie Lady Sisters' Nest)
HARPIES_PET_DRAGON = 52040216  # Harpie's Pet Dragon (Harpie Lady Sisters' Nest)
# The relics' own Clone Token (data/custom-tokens.json): a Machine with the Engine Token's art. The official Clone Token
# 86871615 prints [Warrior] and stays Cloning's (user, Dec 12).
CLONE_TOKEN = 190000059


def effect(kind: str):
    """The Lua script of an approved relic from its effect kind 'approved_<id>'; None for any other kind."""
    if not kind.startswith("approved_"):
        return None
    key = kind[9:]
    out = []

    def atk(v, t="true") -> None:
        out.append(stat("EFFECT_UPDATE_ATTACK", v, t))

    def defense(v, t="true") -> None:
        out.append(stat("EFFECT_UPDATE_DEFENSE", v, t))

    def both(v, t="true") -> None:
        atk(v, t)
        defense(v, t)

    def handlimit(n) -> None:
        out.append(player_rule("EFFECT_HAND_LIMIT", n))

    if key == "solemn_relic":
        # Spent on the first negatable activation even if another copy (Magic Mirror) already negated it, so two copies
        # never negate the next link of that chain too (Discord, 2026-11-14).
        out.append(
            "do local used=false "
            + event(
                "EVENT_CHAINING",
                "used=true if Duel.NegateActivation(ev) then --[[relic-hint]] end",
                "not used and rp==1 and re~=nil and Duel.IsChainNegatable(ev) and re:IsActiveType(TYPE_MONSTER|TYPE_SPELL|TYPE_TRAP)",
            )
            + " end"
        )
    elif key == "second_wind":
        out.append(
            "do local used=false "
            + phase(
                "END",
                "used=true Duel.Draw(0,2,REASON_EFFECT)",
                "not used and Duel.GetFieldGroupCount(0,LOCATION_HAND,0)==0",
            )
            + " end"
        )
    elif key == "grave_lantern":
        defense(
            "function() return math.min(800,100*Duel.GetMatchingGroupCount(Card.IsMonster,0,LOCATION_GRAVE,0,nil)) end"
        )
    elif key == "ritual_vestment":
        both(300, "c:IsType(TYPE_RITUAL)")
    elif key == "fusion_insignia":
        both(300, "c:IsType(TYPE_FUSION)")
    elif key == "tribute_dividend":
        out.append(
            event(
                "EVENT_SUMMON_SUCCESS",
                "--[[relic-hint]] Duel.Hint(HINT_MESSAGE,0,900000002)",
                "eg:IsExists(function(c) return c:IsControler(0) and c:IsSummonType(SUMMON_TYPE_TRIBUTE) end,1,nil)",
            )
        )
    elif key == "patient_guardian":
        out.append(
            phase(
                "STANDBY",
                "Duel.Recover(0,300,REASON_EFFECT)",
                "not Duel.IsExistingMatchingCard(Card.IsAttackPos,0,LOCATION_MZONE,0,1,nil)",
            )
        )
    elif key == "healing_echo":
        # Shared label (937201) excludes every Echo instance, including Magic Mirror, from recursion.
        out.append(
            event(
                "EVENT_RECOVER",
                "Duel.Recover(0,200,REASON_EFFECT)",
                "ep==0 and ev>0 and re~=nil and re:GetLabel()~=937201",
            )
        )
        out[-1] = out[-1].replace(
            "e:SetCode(EVENT_RECOVER)", "e:SetCode(EVENT_RECOVER) e:SetLabel(937201)"
        )
    elif key == "trap_weaver":
        both(400, "c:IsType(TYPE_TRAPMONSTER)")
    elif key == "twin_banner":
        both(
            200,
            "Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)==2 and Duel.IsExistingMatchingCard(function(m) return m:IsFaceup() and m:GetRace()~=c:GetRace() end,0,LOCATION_MZONE,0,1,c)",
        )
    elif key == "quiet_library":
        out.append(
            "do local attacked=-1 "
            + event(
                "EVENT_ATTACK_ANNOUNCE",
                "attacked=Duel.GetTurnCount()",
                "Duel.GetAttacker() and Duel.GetAttacker():IsControler(0)",
            )
            + " "
            + phase(
                "END",
                "Duel.Recover(0,250,REASON_EFFECT)",
                "attacked~=Duel.GetTurnCount()",
            )
            + " end"
        )
    elif key == "blood_crown":
        atk(500)
        out.append(phase("END", "Duel.Damage(0,300,REASON_EFFECT)"))
    elif key == "hollow_chalice":
        out.append(phase("STANDBY", "Duel.Recover(0,600,REASON_EFFECT)"))
        out.append(
            player_rule(
                "EFFECT_CHANGE_DAMAGE",
                "function(e,re,val,r,rp) return math.floor(val*1.5) end",
            )
        )
    elif key == "brittle_armor":
        atk(-300)
        defense(900)
    elif key == "cracked_sword":
        atk(300)
        defense(-1000)
    elif key == "starving_library":
        out.append(player_rule("EFFECT_DRAW_COUNT", 2))
        handlimit(3)
    elif key == "ashen_nursery":
        atk(700, "c:IsLevelBelow(3)")
        atk(-700, "c:IsLevelAbove(5)")
    elif key == "giants_oath":
        atk(800, "c:IsLevelAbove(5)")
        atk(-300, "c:IsLevelBelow(4)")
    elif key == "commoners_chain":
        both(300, "c:IsType(TYPE_NORMAL)")
        both(-200, "c:IsType(TYPE_EFFECT)")
    elif key == "zombies_bargain":
        atk(800)
        out.append(player_rule("EFFECT_REVERSE_RECOVER", 1))
        out.append(
            player_rule(
                "EFFECT_CHANGE_DAMAGE",
                "function(e,re,val,r,rp) if (r&REASON_RRECOVER)~=0 then return 0 end return val end",
            )
        )
    elif key == "warriors_vow":
        atk(200)
        out.append(stat("EFFECT_CANNOT_CHANGE_POSITION", 1, "c:IsAttackPos()"))
    elif key == "ritual_scar":
        # Each copy keeps its own count, as Tag seats and Relic Mirror register separately. RITUAL_SCAR_COUNT comes from passives.py;
        # the hint tells finish_duel to carry this duel's summons over.
        out.append("do local n=RITUAL_SCAR_COUNT")
        atk("function() return 100*n-300 end")
        out.append(
            event(
                "EVENT_SPSUMMON_SUCCESS",
                "local g=eg:Filter(function(c) return c:IsControler(0) and c:IsSummonType(SUMMON_TYPE_RITUAL) end,nil) n=n+#g if #g>0 then --[[relic-hint]] end for c in g:Iter() do Duel.Hint(HINT_MESSAGE,c:GetControler(),1900000051) end",
            )
        )
        out.append("end")
    elif key == "fusion_fever":
        atk(1000, "c:IsType(TYPE_FUSION)")
        out.append(stat("EFFECT_PIERCE", 1, "c:IsType(TYPE_FUSION)"))
        for code in ("EFFECT_CANNOT_SUMMON", "EFFECT_CANNOT_MSET"):
            out.append(
                f"do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({code}) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) e:SetTarget(function(e,c) return c:GetTributeRequirement()>0 end) Duel.RegisterEffect(e,0) end"
            )
    elif key == "empty_hand_pact":
        atk(1000, "Duel.GetFieldGroupCount(0,LOCATION_HAND,0)==0")
        handlimit(4)
    elif key == "deep_pockets":
        handlimit(9)
    elif key == "corpse_ritual":
        # Monsters in your GY count as Ritual Material; the Ritual procedure (Duel.ReleaseRitualMaterial) banishes them.
        out.append(
            "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_EXTRA_RITUAL_MATERIAL) e:SetTargetRange(LOCATION_GRAVE,0) e:SetTarget(function(e,c) return c:IsMonster() end) e:SetValue(1) Duel.RegisterEffect(e,0) end"
        )
        out.append(
            event(
                "EVENT_REMOVE",
                "--[[relic-hint]]",
                "eg:IsExists(function(c) return c:IsPreviousLocation(LOCATION_GRAVE) and c:IsPreviousControler(0) and c:IsReason(REASON_RITUAL) end,1,nil)",
            )
        )
    elif key == "illusionary_tribute":
        # True Draco's rule (EFFECT_ADD_EXTRA_TRIBUTE): the effect sits on the monster being summoned and names where extra
        # Tributes may come from. Every monster you own gets it at the start of the Duel, and any that reach your hand later.
        # It switches off for good once a Tribute Summon or Set has used a Spell or Trap.
        # Tag (mexicanmagikarp on Discord, Dec 13: "doesn't let me and my friend tribute our backrow"): EVENT_STARTUP runs with
        # the team's first duelist active, so the partner's Deck and opening hand are given the effect too (Duel.TagSwap, as
        # artifact_effects.each_team_member); a 1-duelist side has GetPlayersCount 1 and swaps nothing.
        used = "not used and eg:IsExists(function(c) return c:IsControler(0) and c:GetMaterial() and c:GetMaterial():IsExists(function(m) return m:IsPreviousLocation(LOCATION_SZONE) end,1,nil) end,1,nil)"
        out.append(
            """do local used=false
local function give(c) if not c:IsMonster() or c:GetFlagEffect(93720111)>0 then return end c:RegisterFlagEffect(93720111,0,0,1)
 local x=Effect.CreateEffect(c) x:SetType(EFFECT_TYPE_SINGLE) x:SetProperty(EFFECT_FLAG_CANNOT_DISABLE|EFFECT_FLAG_UNCOPYABLE) x:SetCode(EFFECT_ADD_EXTRA_TRIBUTE) x:SetTargetRange(LOCATION_SZONE,0) x:SetCondition(function() return not used end) x:SetValue(POS_FACEUP_ATTACK|POS_FACEDOWN_DEFENSE) c:RegisterEffect(x,true) end
"""
            + event(
                "EVENT_STARTUP",
                "local n=Duel.GetPlayersCount(0) for i=1,n do for c in Duel.GetMatchingGroup(Card.IsMonster,0,LOCATION_HAND|LOCATION_DECK,0,nil):Iter() do give(c) end if n>1 then Duel.TagSwap(0) end end",
            )
            + " "
            + event(
                "EVENT_TO_HAND",
                "for c in eg:Filter(function(c) return c:IsControler(0) end,nil):Iter() do give(c) end",
            )
            + " "
            + event("EVENT_SUMMON_SUCCESS", "used=true --[[relic-hint]]", used)
            + " "
            + event("EVENT_MSET", "used=true --[[relic-hint]]", used)
            + " end"
        )
    elif key == "overkill_bounty":
        pass  # Coins only: approved_relics.rewards.
    elif key == "parting_gift":
        out.append(
            "do local last=-1 "
            + event(
                "EVENT_TO_GRAVE",
                "last=Duel.GetTurnCount() Duel.Draw(0,1,REASON_EFFECT)",
                "last~=Duel.GetTurnCount() and rp==1 and eg:IsExists(function(c) return c:IsMonster() and c:IsControler(0) and c:IsReason(REASON_EFFECT) end,1,nil)",
            )
            + " end"
        )
    elif key == "tactical_espionage":
        # Tactical Espionage Expert's effect, for every monster you Normal Summon.
        out.append(
            event(
                "EVENT_SUMMON_SUCCESS",
                "--[[relic-hint]] Duel.SetChainLimitTillChainEnd(function(re) return not re:GetHandler():IsTrap() or not re:IsHasType(EFFECT_TYPE_ACTIVATE) end)",
                "eg:IsExists(function(c) return c:IsControler(0) end,1,nil)",
            )
        )
    elif key == "stars_aligned":
        # The turn player is the relic's owner here, so the summon needs no fixed player number (Relic Mirror gives it to the opponent).
        # At least 1 monster in your GY (user, 2026-11-18: an empty GY no longer counts). The free zone is checked again when it
        # resolves: another End Phase effect may have filled it, and the chosen monster went to the GY (flag 1962e4d3, 2026-11-26).
        out.append(
            """do local function level() if not Duel.IsExistingMatchingCard(Card.IsMonster,0,LOCATION_GRAVE,0,1,nil) then return nil end local g=Duel.GetMatchingGroup(Card.IsMonster,0,LOCATION_GRAVE|LOCATION_MZONE,0,nil) if #g==0 then return nil end local l=g:GetFirst():GetLevel() if l<=0 or g:IsExists(function(c) return c:GetLevel()~=l end,1,nil) then return nil end return l end
local function can(c,e,l,p) return c:IsMonster() and c:GetLevel()==l and c:IsCanBeSpecialSummoned(e,0,p,false,false) end
"""
            + event(
                "EVENT_PHASE_START|PHASE_END",
                "local p=Duel.GetTurnPlayer() local l=level() if not l or Duel.GetLocationCount(0,LOCATION_MZONE)<=0 then return end --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local g=Duel.SelectMatchingCard(0,can,0,LOCATION_HAND,0,0,1,nil,e,l,p) if #g>0 then Duel.SpecialSummon(g,0,p,p,false,false,POS_FACEUP) end",
                "Duel.GetTurnPlayer()==0 and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and level()~=nil and Duel.IsExistingMatchingCard(can,0,LOCATION_HAND,0,1,nil,e,level(),Duel.GetTurnPlayer())",
                True,
            )
            + " end"
        )
    elif key == "anime_rule_2":
        # "You destroy": the effect's player is you (rp). One hit of damage for everything a single effect destroyed.
        hit = "function(c) return c:IsPreviousControler(1) and c:IsPreviousLocation(LOCATION_MZONE) and c:IsReason(REASON_EFFECT) end"
        out.append(
            event(
                "EVENT_DESTROYED",
                f"local sum=0 for c in eg:Filter({hit},nil):Iter() do sum=sum+math.floor(math.max(0,c:GetPreviousAttackOnField())/2) end if sum>0 then Duel.Damage(1,sum,REASON_EFFECT) end",
                f"rp==0 and eg:IsExists({hit},1,nil)",
            )
        )
        out.append(stat("EFFECT_CANNOT_DIRECT_ATTACK", 1))
    elif key == "solitary_tyrant":
        atk(600, "Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)==1")
        atk(-400, "Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)>1")
    elif key == "crowded_crypt":
        atk(
            "function() return math.min(750,75*Duel.GetMatchingGroupCount(Card.IsMonster,0,LOCATION_GRAVE,0,nil)) end"
        )
        handlimit(2)
    elif key == "golden_grave":
        defense(-400)
    elif key == "scorched_clock":
        out.extend(
            [
                phase("STANDBY", "Duel.Damage(1,400,REASON_EFFECT)"),
                phase("END", "Duel.Damage(0,300,REASON_EFFECT)"),
            ]
        )
    elif key == "reckless_spear":
        out.append(stat("EFFECT_DIRECT_ATTACK", 1))
        atk(-700)
    elif key == "nocturnal_guard":
        defense(600, "Duel.GetTurnPlayer()==1")
        atk(-300, "Duel.GetTurnPlayer()==0")
    elif key == "narrow_gate":
        # The first and last Main Monster Zone and Spell & Trap Zone of both players (sequences 0 and 4: bits 0/4, 8/12, and
        # 16+ for the opponent); the user, 2026-11-23, in place of the fourth and fifth (0x18181818). Field Zones stay open.
        out.append(
            """if not RogueNarrowGate then RogueNarrowGate=true local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_DISABLE_FIELD) e:SetValue(0x11111111) Duel.RegisterEffect(e,0) end"""
        )
    elif key == "trapbound_idol":
        out.append(
            stat("EFFECT_INDESTRUCTABLE_BATTLE", 1, "c:IsType(TYPE_TRAPMONSTER)")
        )
        # Paid as the card activates, so a Spell you cannot afford cannot be activated.
        out.append(
            "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_ACTIVATE_COST) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) e:SetTarget(function(e,te,tp) return te:IsHasType(EFFECT_TYPE_ACTIVATE) and te:IsActiveType(TYPE_SPELL) end) e:SetCost(function(e,te,tp) return Duel.CheckLPCost(tp,300) end) e:SetOperation(function(e,tp) Duel.PayLPCost(tp,300) end) Duel.RegisterEffect(e,0) end"
        )
    elif key == "burn_proficiency":
        out.append(
            "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CHANGE_DAMAGE) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(0,1) e:SetValue(function(e,re,val,r,rp) if val<=0 or rp~=0 or (r&REASON_EFFECT)==0 then return val end return math.floor(val*1.5) end) Duel.RegisterEffect(e,0) end"
        )
    elif key == "defense_proficiency":
        # Battle damage both ways is halved in battle_rules; this halves the effect damage you take.
        out.append(
            player_rule(
                "EFFECT_CHANGE_DAMAGE",
                "function(e,re,val,r,rp) if val<=0 or (r&REASON_BATTLE)~=0 then return val end return math.floor(val/2) end",
            )
        )
    elif key == "straw_doll":
        out.append(
            "do local used=-1 "
            + event(
                "EVENT_PRE_BATTLE_DAMAGE",
                "used=Duel.GetTurnCount() --[[relic-hint]] Duel.ChangeBattleDamage(0,0)",
                "ep==0 and Duel.GetTurnPlayer()==1 and used~=Duel.GetTurnCount() and Duel.GetBattleDamage(0)>0",
            )
            + " end"
        )
    elif key == "almighty":
        # Immune only to fixed ATK/DEF losses and to the opponent's fixed "becomes" values, so no rescans are needed.
        out.append(
            """do RogueAlmighty=true local up={[EFFECT_UPDATE_ATTACK]=true,[EFFECT_UPDATE_DEFENSE]=true} local set={[EFFECT_SET_ATTACK]=true,[EFFECT_SET_ATTACK_FINAL]=true,[EFFECT_SET_BASE_ATTACK]=true,[EFFECT_SET_DEFENSE]=true,[EFFECT_SET_DEFENSE_FINAL]=true,[EFFECT_SET_BASE_DEFENSE]=true}
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_IMMUNE_EFFECT) e:SetTargetRange(LOCATION_MZONE,0)
e:SetValue(function(e,te) local code=te:GetCode() local v=te:GetValue() if type(v)~='number' then return false end if up[code] then return v<0 end return set[code]==true and te:GetOwnerPlayer()==1 end)
Duel.RegisterEffect(e,0) end"""
        )
    elif key == "anime_rule":
        # Only widens the position a Normal Summon can pick. EFFECT_LIGHT_OF_INTERVENTION would also turn every face-down Special Summon face-up.
        out.append(
            "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_NORMAL_SUMMON_FACEUP_DEFENSE) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) Duel.RegisterEffect(e,0) end"
        )
    elif key == "mind_reader":
        out.append(
            phase(
                "STANDBY",
                "--[[relic-hint]] --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_CONFIRM) local g=Duel.SelectMatchingCard(0,Card.IsFacedown,0,0,LOCATION_ONFIELD,1,1,nil) if #g>0 then Duel.ConfirmCards(0,g) end",
                "Duel.IsExistingMatchingCard(Card.IsFacedown,0,0,LOCATION_ONFIELD,1,nil)",
            )
        )
    elif key == "jesters_coin":
        # The last toss holds until the next Standby Phase: +1 heads, -1 tails, 0 before the first toss. No call,
        # so the duel does not stop for a prompt (2026-10-29).
        # --[[relic-hint]] marks where passives.py shows the relic, since the toss's result is assigned.
        # Almighty (RogueAlmighty) keeps tails from lowering your monsters.
        out.append(
            "do local call=0 local function value() local v=300*call if RogueAlmighty and v<0 then return 0 end return v end "
            + phase(
                "STANDBY",
                "--[[relic-hint]] call=Duel.TossCoin(0,1)==COIN_HEADS and 1 or -1",
            )
            + " "
            + stat("EFFECT_UPDATE_ATTACK", "value")
            + " "
            + stat("EFFECT_UPDATE_DEFENSE", "value")
            + " end"
        )
    elif key == "berserkers_pact":
        out.extend(
            [
                BERSERK_ATTACK,
                BERSERK_MUST_ATTACK,
                player_rule("EFFECT_CANNOT_EP", "1"),
                player_rule("EFFECT_CANNOT_MSET", "1"),
                ATTACK_ONLY_SUMMONS,
                player_rule(
                    "EFFECT_CANNOT_ACTIVATE",
                    f"function(e,re,tp) return re:GetHandler():IsCode({DEFENSE_ONLY_SUMMONS}) end",
                ),
            ]
        )
    elif key == "shield_bash":
        # Total Defense Shogun's rule: a face-up Defense Position monster attacks and uses its DEF.
        out.extend(
            [
                stat("EFFECT_DEFENSE_ATTACK", 1, "c:IsDefensePos()"),
                stat("EFFECT_CANNOT_ATTACK", 1, "c:IsAttackPos()"),
            ]
        )
    elif key == "reversed_remedy":
        # Both players. The core cancels REVERSE_DAMAGE when REVERSE_RECOVER is also active, so healing is turned into
        # damage by wrapping the global Duel.Recover instead (as the Withered Hope curse does). That damage carries
        # REASON_RRECOVER, which the reversal skips, so the two rules never loop. LP costs heal through the original Recover,
        # and are always affordable because they no longer cost anything. Once per Duel, even if both players own it.
        out.append(
            "if not RogueReversedRemedy then RogueReversedRemedy=true local D=(_G and _G.Duel) or Duel local damage,recover=D.Damage,D.Recover D.PayLPCost=function(p,cost) return recover(p,cost,REASON_EFFECT) end D.CheckLPCost=function() return true end D.Recover=function(p,val,r,...) return damage(p,val,(r or REASON_EFFECT)|REASON_RRECOVER,...) end local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_REVERSE_DAMAGE) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,1) e:SetValue(function(e,re,r,rp,rc) return (r&REASON_EFFECT)~=0 and (r&REASON_RRECOVER)==0 end) D.RegisterEffect(e,0) RogueRemedyUndo=function() e:Reset() D.Recover=recover return recover end end"
        )
    elif key == "ominous_clock":
        pass  # Needs the run's turn count: see ominous_clock below.
    elif key == "conscription_drum":
        # Exactly Double Summon's effect, permanent and with no activation: 2 Normal Summons or Sets per turn, in any mix,
        # with no "which summon" prompt (user, 2026-11-11). Double Summon itself is not in the game, so they never clash.
        out.append(
            "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SET_SUMMON_COUNT_LIMIT) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) e:SetValue(2) Duel.RegisterEffect(e,0) end"
        )
        # Only a real Normal Summon locks the monster for that turn. The core gives a Set monster STATUS_SUMMON_TURN and
        # SUMMON_TYPE_NORMAL too, so the old status check also locked a monster Set this turn and then turned face-up by an
        # effect (Book of Taiyou, an attack), which the text does not cover (player report, 2026-11-25). Flip Summons and
        # Sets never lock; Tribute and Gemini Summons are Normal Summons and do.
        out.append(
            "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_SUMMON_SUCCESS) e:SetOperation(function(e,tp,eg) for c in eg:Iter() do if c:IsControler(0) then c:RegisterFlagEffect(0x7f34b1,RESET_EVENT|RESETS_STANDARD|RESET_PHASE|PHASE_END,0,1) end end end) Duel.RegisterEffect(e,0) end"
        )
        out.append(stat("EFFECT_CANNOT_ATTACK", 1, "c:GetFlagEffect(0x7f34b1)>0"))
    elif key == "iron_silence":
        both(600)
        out.extend(
            [
                stat("EFFECT_DISABLE", 1),
                stat("EFFECT_DISABLE_EFFECT", 1),
                event(
                    "EVENT_CHAIN_SOLVING",
                    "Duel.NegateEffect(ev)",
                    "re and re:IsActiveType(TYPE_MONSTER) and rp==0",
                ),
            ]
        )
    # Relics of 2026-11-12 (Discord suggestions with the user's edits). Choices go through Group:Select, which
    # multiplayer_script hands to the relic's owner; summons use the turn player, who owns these phase effects.
    elif key == "anime_rule_3":
        # Tribute_free's method, taking off every Tribute a Level 5+ monster needs.
        for code in ("EFFECT_DECREASE_TRIBUTE", "EFFECT_DECREASE_TRIBUTE_SET"):
            out.append(
                f"do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({code}) e:SetTargetRange(LOCATION_HAND,0) e:SetTarget(function(e,c) return c:IsMonster() and c:IsLevelAbove(5) end) e:SetValue(function(e,c) return 3 end) Duel.RegisterEffect(e,0) end"
            )
        both(
            -1000,
            "not Duel.IsExistingMatchingCard(Card.IsFaceup,0,LOCATION_FZONE,0,1,nil)",
        )
    elif key == "typhoon":
        mine = "function(c) return c:IsSpellTrap() end"
        # The opponent's End Phase (Prunk44/user, 2026-11-12), so a Set card can be cleared before their turn.
        out.append(
            event(
                "EVENT_PHASE_START|PHASE_END",
                f"local g=Duel.GetMatchingGroup({mine},0,LOCATION_SZONE,0,nil) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_DESTROY) local s=g:Select(0,0,1,nil) if #s==0 then return end --[[relic-hint]] if Duel.Destroy(s,REASON_EFFECT)==0 then return end local o=Duel.GetMatchingGroup({mine},0,0,LOCATION_SZONE,nil) if #o==0 then return end Duel.Hint(HINT_SELECTMSG,0,HINTMSG_DESTROY) Duel.Destroy(o:Select(0,1,1,nil),REASON_EFFECT)",
                f"Duel.GetTurnPlayer()==1 and Duel.IsExistingMatchingCard({mine},0,LOCATION_SZONE,0,1,nil) and Duel.IsExistingMatchingCard({mine},0,0,LOCATION_SZONE,1,nil)",
                True,
            )
        )
    elif key == "machine_duplication":
        machine = "function(c) return c:IsFaceup() and c:IsRace(RACE_MACHINE) end"
        out.append(
            phase(
                "END",
                f"""local p=Duel.GetTurnPlayer() local g=Duel.GetMatchingGroup({machine},0,LOCATION_MZONE,0,nil) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_TARGET) local c=g:Select(0,0,1,nil):GetFirst() if not c then return end
local t=Duel.CreateToken(0,{CLONE_TOKEN}) local reset=RESET_EVENT|(RESETS_STANDARD&~RESET_TOFIELD)
local function give(code,value) local x=Effect.CreateEffect(t) x:SetType(EFFECT_TYPE_SINGLE) x:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) x:SetCode(code) x:SetValue(value) x:SetReset(reset) t:RegisterEffect(x,true) end
give(EFFECT_SET_BASE_ATTACK,math.floor(math.max(0,c:GetAttack())/2)) give(EFFECT_SET_BASE_DEFENSE,math.floor(math.max(0,c:GetDefense())/2)) give(EFFECT_CHANGE_RACE,RACE_MACHINE) give(EFFECT_CHANGE_ATTRIBUTE,c:GetAttribute()) if c:GetLevel()>0 then give(EFFECT_CHANGE_LEVEL,c:GetLevel()) end
--[[relic-hint]] Duel.SpecialSummonStep(t,0,p,p,false,false,POS_FACEUP_ATTACK) Duel.SpecialSummonComplete()""",
                f"Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({machine},0,LOCATION_MZONE,0,1,nil)",
            )
        )
    elif key == "ghost_destruction":
        # Kycoo the Ghost Destroyer's effect for every monster you control, 1 monster from either GY.
        ghost = "function(c) return c:IsMonster() and c:IsAbleToRemove() end"
        out.append(
            event(
                "EVENT_BATTLE_DAMAGE",
                f"local g=Duel.GetMatchingGroup({ghost},0,LOCATION_GRAVE,LOCATION_GRAVE,nil) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_REMOVE) local s=g:Select(0,0,1,nil) if #s>0 then --[[relic-hint]] Duel.Remove(s,POS_FACEUP,REASON_EFFECT) end",
                f"ep==1 and Duel.IsExistingMatchingCard({ghost},0,LOCATION_GRAVE,LOCATION_GRAVE,1,nil)",
            )
        )
    elif key == "omni_banishment":
        # "you can" (Discord, 2026-12-13: the banish felt forced): a Yes/No first, as the other optional relics ask, so declining
        # never depends on finding Cancel under a whole Deck's card list. After Yes, 1 card is banished.
        out.append(
            phase(
                "STANDBY",
                "local g=Duel.GetMatchingGroup(Card.IsAbleToRemove,0,LOCATION_DECK,0,nil) --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end Duel.Hint(HINT_SELECTMSG,0,HINTMSG_REMOVE) local s=g:Select(0,1,1,nil) if #s>0 then --[[relic-hint]] Duel.Remove(s,POS_FACEUP,REASON_EFFECT) end Duel.ShuffleDeck(0)",
                "Duel.IsExistingMatchingCard(Card.IsAbleToRemove,0,LOCATION_DECK,0,1,nil)",
            )
        )
    elif key == "dimensional_rift":
        # Macro Cosmos's rule for both players, from the start of the Duel, with its flags: without SET_AVAILABLE a Set card
        # destroyed face-down still went to the GY (flag c81f6011, 2026-11-23).
        # The core refuses "send the top card of your Deck to the GY" costs under any redirect that covers the Deck (Macro
        # Cosmos's lock), so with PaniK's Gravekeeper's Servant out the player could never declare an attack (flag c2730438,
        # 2026-11-28). The relic says the card is banished instead, so that one check runs with the Deck out of its range,
        # as Artifact third_banish does (flag b1e7ee57); the top card is still banished when the cost is paid.
        out.append(
            "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_TO_GRAVE_REDIRECT) e:SetProperty(EFFECT_FLAG_SET_AVAILABLE+EFFECT_FLAG_IGNORE_RANGE+EFFECT_FLAG_IGNORE_IMMUNE) e:SetTargetRange(0xff,0xff) e:SetValue(LOCATION_REMOVED) Duel.RegisterEffect(e,0)"
            " local discard=Duel.IsPlayerCanDiscardDeckAsCost if discard then Duel.IsPlayerCanDiscardDeckAsCost=function(...)"
            " e:SetProperty(EFFECT_FLAG_SET_AVAILABLE+EFFECT_FLAG_IGNORE_IMMUNE) e:SetTargetRange(0xff&~LOCATION_DECK,0xff&~LOCATION_DECK)"
            " local result=table.pack(pcall(discard,...))"
            " e:SetProperty(EFFECT_FLAG_SET_AVAILABLE+EFFECT_FLAG_IGNORE_RANGE+EFFECT_FLAG_IGNORE_IMMUNE) e:SetTargetRange(0xff,0xff)"
            " if not result[1] then error(result[2]) end return table.unpack(result,2,result.n) end end end"
        )
    elif key == "spell_provider":
        # Only one card can hold a Spell Counter: it gets the counter without a prompt (itch.io, user 2026-11-22).
        holder = (
            "function(c) return c:IsFaceup() and c:IsCanAddCounter(COUNTER_SPELL,1) end"
        )
        out.append(
            phase(
                "STANDBY",
                f"local g=Duel.GetMatchingGroup({holder},0,LOCATION_ONFIELD,0,nil) local s=g if #g>1 then --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_FACEUP) s=g:Select(0,0,1,nil) end if #s>0 then --[[relic-hint]] s:GetFirst():AddCounter(COUNTER_SPELL,1) end",
                f"Duel.IsExistingMatchingCard({holder},0,LOCATION_ONFIELD,0,1,nil)",
            )
        )
    elif key == "cursed_restock":
        pass  # Shop only: campaign_expansion.reroll_price and buy.
    elif key == "disturbed_sleep":
        # Every End Phase, both players' face-down Defense Position monsters; FLIP effects activate as they turn face-up.
        hidden = "function(c) return c:IsPosition(POS_FACEDOWN_DEFENSE) end"
        out.append(
            event(
                "EVENT_PHASE_START|PHASE_END",
                f"local g=Duel.GetMatchingGroup({hidden},0,LOCATION_MZONE,LOCATION_MZONE,nil) if #g==0 then return end --[[relic-hint]] Duel.ChangePosition(g,POS_FACEUP_ATTACK)",
                f"Duel.IsExistingMatchingCard({hidden},0,LOCATION_MZONE,LOCATION_MZONE,1,nil)",
                True,
            )
        )
    elif key == "gadget_call":
        # The Gadgets' searches call Duel.SendtoHand from their resolving effect: the global function is wrapped (as Reversed
        # Remedy wraps Duel.Recover), so the summon is the last thing the effect does and the summoned Gadget's own search
        # can still activate. With no free zone, or when the core forbids the summon, the card goes to the hand as usual.
        # Once per turn (Discord, 2026-11-27): after one summon, later Gadget searches that turn add to the hand.
        out.append(
            """do local D=(_G and _G.Duel) or Duel local send=D.SendtoHand local used=-1
D.SendtoHand=function(targets,player,reason,...)
 if used==D.GetTurnCount() then return send(targets,player,reason,...) end
 local te=D.GetCurrentChain()>0 and D.GetChainInfo(0,CHAININFO_TRIGGERING_EFFECT) or nil local h=te and te:GetHandler()
 if not (h and reason and (reason&REASON_EFFECT)~=0 and te:IsActiveType(TYPE_MONSTER) and h:IsSetCard(SET_GADGET)) then return send(targets,player,reason,...) end
 local g=targets.GetCount and targets:Clone() or Group.FromCards(targets)
 local s=g:Filter(function(c) return c~=h and c:IsControler(0) and c:IsMonster() and c:IsSetCard(SET_GADGET) and not c:IsLocation(LOCATION_HAND) end,nil)
 local tc=s:GetFirst() if #s~=1 or not tc:IsCanBeSpecialSummoned(te,0,tc:GetControler(),false,false) or D.GetLocationCount(tc:GetControler(),LOCATION_MZONE)<1 then return send(targets,player,reason,...) end
 g:RemoveCard(tc) used=D.GetTurnCount() --[[relic-hint]] local n=D.SpecialSummon(tc,0,tc:GetControler(),tc:GetControler(),false,false,POS_FACEUP)
 if #g>0 then n=n+send(g,player,reason,...) end return n end end"""
        )
    elif key == "vampiric_contact":
        # Its ATK as it left the field; the loss is LP lost, not damage, so damage modifiers don't change it.
        out.append(
            event(
                "EVENT_BATTLE_DESTROYED",
                """local won=eg:FilterCount(function(c) return c:IsPreviousControler(1) end,nil) local lost=0
for c in eg:Iter() do if c:IsPreviousControler(0) then lost=lost+math.max(0,c:GetPreviousAttackOnField()) end end
if won+lost>0 then --[[relic-hint]] end if won>0 then Duel.Recover(0,500*won,REASON_EFFECT) end if lost>0 then Duel.SetLP(0,math.max(0,Duel.GetLP(0)-lost)) end""",
                "eg:IsExists(function(c) return c:IsPreviousControler(0) or c:IsPreviousControler(1) end,1,nil)",
            )
        )
    elif key == "armory_aid":
        # Once per Duel, during either player's Standby Phase, with an Equip Spell in the Deck (standby_hand, user 2026-12-21).
        out.append(standby_hand("c:IsSpell() and c:IsType(TYPE_EQUIP)"))
    elif key == "spiritual_retribution":
        # A second Tribute Summon procedure for Spirits in your hand, used once per Duel: the Tributes are monsters banished
        # from your GY (as many as the Spirit needs), the same idea as Corpse Ritual for Ritual Summons.
        # When a normal Tribute Summon is possible too, the choice reads "Normal Summon" / "Banish" (system string 1107).
        out.append(spirit_tribute(True))
    elif key == "gadget_stronghold":
        # Like Metal Coating: the Deck's Stronghold; getting the relic adds 1 to the card pool (campaign_expansion, user 2026-12-21).
        out.append(standby_hand(f"c:IsCode({STRONGHOLD})", 1, "stronghold"))
    elif key == "harpies_call":
        # The user's relic (2026-12-01), started like Armory Aid: up to 3 random cards from the Deck whose name is "Harpie Lady"
        # or always treated as it (Card.IsCode reads the alias: Harpie Lady 1/2/3, Cyber Harpie Lady; not Harpie Lady Sisters).
        # Copies of one name may come together: the effect names "Harpie Lady", not different names.
        # Once per Duel, during either player's Standby Phase (user, 2026-12-21; Tag flag 00a39996: only the first duelist's Deck).
        out.append(standby_hand(f"c:IsCode({HARPIE_LADY})", 3))
    # 2026-11-14 Discord relics. Player arguments: literal 0 for the Duel functions passives.multiplayer_script wraps or rewrites;
    # tp (the owner) for card methods, for SpecialSummon / GetLocationCountFromEx, which it leaves alone, and through D (the
    # unwrapped Duel) for lookups the wrapper would flip back to the other player.
    elif key == "guardians_call":
        # A summon procedure on each Guardian the player owns. The Guardian's own rule (it cannot be Summoned unless you control
        # its Equip Spell face-up) still applies, so the procedure only adds the summon from the hand.
        pairs = ",".join(f"[{g}]={e}" for g, e in GUARDIAN_EQUIPS.items())
        start, finish = each_card(
            "c",
            "Duel.GetMatchingGroup(function(c) return equip[c:GetOriginalCode()]~=nil end,0,LOCATION_HAND|LOCATION_DECK|LOCATION_GRAVE|LOCATION_REMOVED,0,nil)",
        )
        out.append(
            f"""do local D=(_G and _G.Duel) or Duel local used=-1 local equip={{{pairs}}}
{start}
 local e=Effect.CreateEffect(c) e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SPSUMMON_PROC) e:SetProperty(EFFECT_FLAG_UNCOPYABLE) e:SetRange(LOCATION_HAND)
 e:SetCondition(function(e,c) if c==nil then return true end local tp=c:GetControler() local code=equip[c:GetOriginalCode()]
  return used~=Duel.GetTurnCount() and D.GetLocationCount(tp,LOCATION_MZONE)>0 and D.IsExistingMatchingCard(function(x) return x:IsFaceup() and x:IsCode(code) end,tp,LOCATION_SZONE,0,1,nil) end)
 e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c) used=Duel.GetTurnCount() --[[relic-hint]] end)
 c:RegisterEffect(e){finish} end"""
        )
    elif key == "soul_fusion":
        # Fusion Time's procedure (artifact_effects.fusion_time) with the materials banished from the GY instead of sent from the field.
        start, finish = each_card(
            "fc",
            "Duel.GetMatchingGroup(Card.IsType,0,LOCATION_EXTRA,0,nil,TYPE_FUSION)",
        )
        out.append(
            """do local D=(_G and _G.Duel) or Duel local used=false
local function mats(tp) return D.GetMatchingGroup(function(c) return c:IsMonster() and c:IsAbleToRemoveAsCost() end,tp,LOCATION_GRAVE,0,nil) end
"""
            + start
            + """
 local e=Effect.CreateEffect(fc) e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SPSUMMON_PROC) e:SetProperty(EFFECT_FLAG_UNCOPYABLE) e:SetRange(LOCATION_EXTRA) e:SetValue(SUMMON_TYPE_FUSION)
 e:SetCondition(function(e,c) if c==nil then return true end if used then return false end local tp=c:GetControler()
  return Duel.GetLocationCountFromEx(tp,tp,nil,c)>0 and c:CheckFusionMaterial(mats(tp),nil,tp) end)
 e:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk,c)
  if chk==0 then return c:CheckFusionMaterial(mats(tp),nil,tp) end
  local sg=Duel.SelectFusionMaterial(tp,c,mats(tp),nil,tp|FUSPROC_CANCELABLE)
  if not sg or #sg==0 then return false end sg:KeepAlive() e:SetLabelObject(sg) return true end)
 e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c)
  local sg=e:GetLabelObject() if not sg then return end used=true --[[relic-hint]]
  c:SetMaterial(sg) Duel.Remove(sg,POS_FACEUP,REASON_MATERIAL|REASON_FUSION) sg:DeleteGroup() e:SetLabelObject(nil)
  local a=Effect.CreateEffect(c) a:SetType(EFFECT_TYPE_SINGLE) a:SetCode(EFFECT_CANNOT_ATTACK) a:SetReset(RESET_EVENT|(RESETS_STANDARD&~RESET_TOFIELD)|RESET_PHASE|PHASE_END) c:RegisterEffect(a) end)
 fc:RegisterEffect(e)"""
            + finish
            + " end"
        )
    elif key == "gate_calling":
        # The question is the generic 94 like the other relics (Suijin<<4 showed Suijin's own "ATK becomes 0" text, Discord 2026-11-16).
        # Special Summons count too since the 2026-11-16 balance picks; the relic's own summon is the turn's one use, so it cannot chain.
        trio = ",".join(map(str, GATE_TRIO))
        out.append(
            f"""do local used=-1
local function called(eg,tp) return eg:Filter(function(c) return c:IsControler(tp) and c:IsCode({trio}) and (c:IsSummonType(SUMMON_TYPE_TRIBUTE) or c:IsSummonType(SUMMON_TYPE_SPECIAL)) end,nil):GetFirst() end
local function other(s,e,tp) return function(c) return c:IsCode({trio}) and not c:IsCode(s:GetCode()) and c:IsCanBeSpecialSummoned(e,0,tp,false,false) end end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_SUMMON_SUCCESS)
e:SetCondition(function(e,tp,eg) local s=called(eg,tp) return used~=Duel.GetTurnCount() and s~=nil and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard(other(s,e,tp),0,LOCATION_HAND,0,1,nil) end)
e:SetOperation(function(e,tp,eg) local s=called(eg,tp) if not s then return end
 local g=Duel.GetMatchingGroup(other(s,e,tp),0,LOCATION_HAND,0,nil) if #g==0 or Duel.GetLocationCount(0,LOCATION_MZONE)<1 then return end
 --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end
 used=Duel.GetTurnCount() Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local tc=g:Select(0,1,1,nil):GetFirst()
 --[[relic-hint]] Duel.SpecialSummon(tc,0,tp,tp,false,false,POS_FACEUP) end)
Duel.RegisterEffect(e,0) local special=e:Clone() special:SetCode(EVENT_SPSUMMON_SUCCESS) Duel.RegisterEffect(special,0) end"""
        )
    elif key == "jin_trio":
        out.append(jin_trio())
    elif key == "dark_lotus":
        # A reset effect can no longer summon, so the first Standby Phase is marked with a flag instead.
        # Tag (user, 2026-12-08): once per team, like Twin Eyes (TEAM_ONCE): it goes to the first team member's first Standby
        # Phase with a monster it can summon, and that member's yes or no spends it. Outside Tag nothing changes.
        out.append(
            """do """
            + TEAM_ONCE
            + """ local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY)
e:SetCondition(function() return not done and seen<Duel.GetPlayersCount(0) and Duel.GetTurnPlayer()==0 end)
e:SetOperation(function(e,tp) seen=seen+1
 local g=Duel.GetMatchingGroup(function(c) return c:IsMonster() and c:IsCanBeSpecialSummoned(e,0,tp,true,true)
  and (c:IsLocation(LOCATION_EXTRA) and Duel.GetLocationCountFromEx(tp,tp,nil,c)>0 or c:IsLocation(LOCATION_DECK) and Duel.GetLocationCount(0,LOCATION_MZONE)>0) end,0,LOCATION_DECK|LOCATION_EXTRA,0,nil)
 if #g==0 then return end done=true
 --[[relic-ask]] if not Duel.SelectYesNo(0,5592689<<4) then return end
 Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local tc=g:Select(0,1,1,nil):GetFirst()
 --[[relic-hint]] Duel.SpecialSummon(tc,0,tp,tp,true,true,POS_FACEUP) if tc:IsLocation(LOCATION_DECK) then Duel.ShuffleDeck(0) end end)
Duel.RegisterEffect(e,0) end"""
        )
    elif key == "ultimate_armory":
        out.append(
            stat(
                "EFFECT_INDESTRUCTABLE_EFFECT",
                1,
                "c:GetEquipGroup():FilterCount(function(x) return x:IsSpell() and x:IsType(TYPE_EQUIP) end,nil)>=3",
            )
        )
    elif key == "ring_of_defense":
        # Reports each loss to the client (hint group 20, duel.js 'self_lp_loss'); the LP come back after the Duel
        # (approved_relics.self_lp_lost). Only card effects count: relic and curse damage comes from handler-less global effects.
        # A global effect's handler is a placeholder with no card code.
        out.append(
            """do local function report(e,tp,eg,ep,ev) if ev>0 then Duel.Hint(HINT_MESSAGE,0,2000000000+math.min(ev,99999999)) end end
local function card(re) local h=re and re:GetHandler() return h~=nil and h:GetOriginalCode()>0 end
local d=Effect.GlobalEffect() d:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) d:SetCode(EVENT_DAMAGE)
d:SetCondition(function(e,tp,eg,ep,ev,re,r,rp) return ep==0 and rp==0 and (r&REASON_EFFECT)~=0 and card(re) end) d:SetOperation(report) Duel.RegisterEffect(d,0)
local c=Effect.GlobalEffect() c:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) c:SetCode(EVENT_PAY_LPCOST)
c:SetCondition(function(e,tp,eg,ep,ev,re) return ep==0 and card(re) end) c:SetOperation(report) Duel.RegisterEffect(c,0) end"""
        )
    # 2026-11-15 Discord relics, with the same player-argument rules as the 2026-11-14 ones above. "You can" summons from the
    # hand, Deck or Extra Deck are summon procedures (the card shows "Special Summon", like Guardian's Call); triggered ones ask.
    elif key == "magicians_bond":
        # Normal or Special Summon since the 2026-11-16 balance picks. It also adds "Dark Magician" monsters (DARK_MAGICIANS or the
        # archetype, as Name Changer gives it): Dark Magician does not mention itself, so 2 in the Deck were never listed (user, 2026-11-20).
        out.append(
            f"""do local used=-1
local function search(c) return (c:IsCode({codes(DARK_MAGICIAN_MENTIONS)}) or c:IsMonster() and (c:IsCode({codes(DARK_MAGICIANS)}) or c:IsSetCard({DARK_MAGICIAN_SET}))) and c:IsAbleToHand() end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_SUMMON_SUCCESS)
e:SetCondition(function(e,tp,eg) return used~=Duel.GetTurnCount() and eg:IsExists(function(c) return c:IsControler(0) and (c:IsCode({codes(DARK_MAGICIANS)}) or c:IsSetCard({DARK_MAGICIAN_SET})) end,1,nil) and Duel.IsExistingMatchingCard(search,0,LOCATION_DECK,0,1,nil) end)
e:SetOperation(function(e,tp,eg) local g=Duel.GetMatchingGroup(search,0,LOCATION_DECK,0,nil) if #g==0 then return end
 --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end
 used=Duel.GetTurnCount() Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATOHAND) local s=g:Select(0,1,1,nil)
 Duel.SendtoHand(s,0,REASON_EFFECT) Duel.ConfirmCards(1,s) end)
Duel.RegisterEffect(e,0) local special=e:Clone() special:SetCode(EVENT_SPSUMMON_SUCCESS) Duel.RegisterEffect(special,0) end"""
        )
    elif key == "blue_eyes_radiance":
        # The 3 "Blue-Eyes White Dragon" are the cost. With no free Monster Zone, one of them must come from the field.
        # "Other card effects": its own effects still apply, and so do relics and curses (handler-less global effects).
        out.append(
            summon_proc(
                SHINING,
                "LOCATION_HAND|LOCATION_DECK",
                1104,
                "used==Duel.GetTurnCount()",
                f"""local function cost(c) return c:IsCode({BEWD}) and (c:IsLocation(LOCATION_HAND) or c:IsFaceup()) and c:IsAbleToGraveAsCost() end""",
                "local g=D.GetMatchingGroup(cost,tp,LOCATION_HAND|LOCATION_MZONE,0,nil) return #g>=3 and (D.GetLocationCount(tp,LOCATION_MZONE)>0 or g:IsExists(Card.IsLocation,1,nil,LOCATION_MZONE))",
                """local g=D.GetMatchingGroup(cost,tp,LOCATION_HAND|LOCATION_MZONE,0,nil) local sg=Group.CreateGroup() D.Hint(HINT_SELECTMSG,tp,HINTMSG_TOGRAVE)
  if D.GetLocationCount(tp,LOCATION_MZONE)<=0 then local f=g:Filter(Card.IsLocation,nil,LOCATION_MZONE):Select(tp,1,1,true,nil) if not f or #f==0 then return false end sg:Merge(f) g:Sub(f) D.Hint(HINT_SELECTMSG,tp,HINTMSG_TOGRAVE) end
  local rest=g:Select(tp,3-#sg,3-#sg,true,nil) if not rest or #rest==0 then return false end sg:Merge(rest) if #sg~=3 then return false end""",
                """used=Duel.GetTurnCount() Duel.SendtoGrave(sg,REASON_COST)
  local x=Effect.CreateEffect(c) x:SetType(EFFECT_TYPE_SINGLE) x:SetCode(EFFECT_IMMUNE_EFFECT) x:SetProperty(EFFECT_FLAG_CANNOT_DISABLE)
  x:SetValue(function(x,te) local o=te:GetOwner() return o~=x:GetOwner() and o:GetOriginalCode()>0 end)
  x:SetReset(RESET_EVENT|(RESETS_STANDARD&~RESET_TOFIELD)|RESET_PHASE|PHASE_END|RESET_OPPO_TURN) c:RegisterEffect(x)""",
                "-1",
            )
        )
    elif key == "master_and_apprentice":
        # Battle or card effect; the summon waits for no chain, like Gate Calling's.
        dm = codes(DARK_MAGICIANS)
        out.append(f"""do local used=-1
local function lost(c) return c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and (c:IsCode({dm}) or c:IsPreviousCodeOnField({dm}) or c:IsPreviousSetCard({DARK_MAGICIAN_SET})) end
local function can(c,e,tp) return (c:IsCode({dm}) or c:IsSetCard({DARK_MAGICIAN_SET})) and c:IsCanBeSpecialSummoned(e,0,tp,true,false) end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_DESTROYED)
e:SetCondition(function(e,tp,eg) return used~=Duel.GetTurnCount() and eg:IsExists(lost,1,nil) and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard(can,0,LOCATION_HAND,0,1,nil,e,tp) end)
e:SetOperation(function(e,tp,eg) local g=Duel.GetMatchingGroup(can,0,LOCATION_HAND,0,nil,e,tp) if #g==0 or Duel.GetLocationCount(0,LOCATION_MZONE)<1 then return end
 --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end
 used=Duel.GetTurnCount() Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local tc=g:Select(0,1,1,nil):GetFirst()
 Duel.SpecialSummon(tc,0,tp,tp,true,false,POS_FACEUP) end)
Duel.RegisterEffect(e,0) end""")
    elif key == "black_chaos_rite":
        # The Tribute is the cost; it may be the only monster in a full field, since it frees its zone.
        out.append(
            summon_proc(
                DARK_MAGICIAN_OF_CHAOS,
                "LOCATION_HAND|LOCATION_DECK",
                0,
                "used",
                f"local function dm(c,tp) return c:IsCode({DARK_MAGICIAN}) and c:IsReleasable() and D.GetMZoneCount(tp,c)>0 end",
                "return D.IsExistingMatchingCard(dm,tp,LOCATION_MZONE,0,1,nil,tp)",
                "D.Hint(HINT_SELECTMSG,tp,HINTMSG_RELEASE) local sg=D.GetMatchingGroup(dm,tp,LOCATION_MZONE,0,nil,tp):Select(tp,1,1,true,nil) if not sg or #sg==0 then return false end",
                "used=true Duel.Release(sg,REASON_COST)",
                "false",
            )
        )
    elif key == "dragon_lords_decree":
        # Its own Summoning conditions still apply (no "ignoring" in the text), so a Dragon that cannot be Special Summoned
        # from the hand (Blue-Eyes Shining Dragon, Red-Eyes Darkness Dragon) is not offered.
        out.append(
            summon_proc(
                None,
                "LOCATION_HAND",
                1104,
                "used",
                "local function fodder(c) return c:IsMonster() and c:IsRace(RACE_DRAGON) and c:IsDiscardable(REASON_COST) end",
                "return c:IsRace(RACE_DRAGON) and c:IsLevelAbove(7) and c:IsCanBeSpecialSummoned(e,0,tp,false,false) and D.GetLocationCount(tp,LOCATION_MZONE)>0 and D.IsExistingMatchingCard(fodder,tp,LOCATION_HAND,0,2,c)",
                "D.Hint(HINT_SELECTMSG,tp,HINTMSG_DISCARD) local sg=D.GetMatchingGroup(fodder,tp,LOCATION_HAND,0,c):Select(tp,2,2,true,nil) if not sg or #sg~=2 then return false end",
                "used=true Duel.SendtoGrave(sg,REASON_COST|REASON_DISCARD)",
                "false",
                handlers="function(c) return c:IsMonster() and c:GetOriginalLevel()>=7 end",
            )
        )
    elif key == "twin_eyes":
        # Name Changer's "Blue-Eyes" (0xdd added to every monster) counts too; real cards stay the EYES list (2026-11-20).
        # So does its "Red-Eyes" (0x3b), offered since 2026-12-07 (Voidmaster94 on itch).
        # Hand or Deck (user, 2026-11-16: an opening hand Red-Eyes left it with nothing to summon). Dark Lotus's first-Standby flag. No "you can": the summon happens whenever a monster can be summoned.
        # Randomized cards named after a "Blue-Eyes" or "Red-Eyes" card carry its code (randomizer.name_setcodes) and count too
        # (Discord 2026-12-08, RegalSeraph: a randomized "Red-Eyes Wyvern" was not offered). RANDOM_EYES is that check.
        # flag Dec 8 (e7efea75, Tag): a Tag team shares its relics but each duelist has their own hand and Deck; the team's first
        # Standby Phase went to the partner without a Blue-Eyes/Red-Eyes and the duelist with Red-Eyes Black Dragon got nothing.
        # It then fired for each member; now once per team (user, 2026-12-08; TEAM_ONCE): it resolves in the first Standby Phase of a team member whose hand or Deck
        # has a "Blue-Eyes" or "Red-Eyes" monster, never once for each member. 1 duelist outside Tag: as before.
        out.append(
            f"""do {TEAM_ONCE} local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY)
e:SetCondition(function() return not done and seen<Duel.GetPlayersCount(0) and Duel.GetTurnPlayer()==0 end)
e:SetOperation(function(e,tp) seen=seen+1 if Duel.GetLocationCount(0,LOCATION_MZONE)<1 then return end
 local g=Duel.GetMatchingGroup(function(c) return c:IsMonster() and (c:IsCode({codes(EYES)}) or c:IsSetCard(0xdd) and not c:IsOriginalSetCard(0xdd) or c:IsSetCard(0x3b) and not c:IsOriginalSetCard(0x3b) or {RANDOM_EYES.format(c="c")}) and c:IsCanBeSpecialSummoned(e,0,tp,false,false,POS_FACEUP_ATTACK) end,0,LOCATION_HAND|LOCATION_DECK,0,nil)
 if #g==0 then return end done=true
 --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local tc=g:Select(0,1,1,nil):GetFirst()
 Duel.SpecialSummon(tc,0,tp,tp,false,false,POS_FACEUP_ATTACK) end)
Duel.RegisterEffect(e,0) end"""
        )
    elif key == "dragon_blood_fusion":
        # Name Changer's "Blue-Eyes" (0xdd) and "Red-Eyes" (0x3b) count too, like Twin Eyes: a renamed Y-Dragon Head can be
        # banished for a Fusion that lists it (user, 2026-12-07, flag 544fe98ddb). Real cards stay the EYES list.
        # Not a Fusion Summon (SUMMON_TYPE_SPECIAL): a Fusion Monster cannot be Special Summoned from the Extra Deck any other
        # way, so this procedure is the summon. "Lists as Fusion Material" is the script's material list (Card.ListsCodeAsMaterial).
        out.append(
            summon_proc(
                None,
                "LOCATION_EXTRA",
                1107,
                "used==Duel.GetTurnCount()",
                f"""local function eyes(m,c,tp) return m:IsFaceup() and (m:IsCode({codes(EYES)}) or m:IsSetCard(0xdd) and not m:IsOriginalSetCard(0xdd) or m:IsSetCard(0x3b) and not m:IsOriginalSetCard(0x3b) or {RANDOM_EYES.format(c="m")}) and m:IsAbleToRemoveAsCost() and (c:ListsCodeAsMaterial(m:GetCode()) or c:ListsCodeAsMaterial(m:GetOriginalCode())) and D.GetLocationCountFromEx(tp,tp,m,c)>0 end""",
                "return D.IsExistingMatchingCard(eyes,tp,LOCATION_MZONE,0,1,nil,c,tp)",
                "D.Hint(HINT_SELECTMSG,tp,HINTMSG_REMOVE) local sg=D.GetMatchingGroup(eyes,tp,LOCATION_MZONE,0,nil,c,tp):Select(tp,1,1,true,nil) if not sg or #sg==0 then return false end",
                # Official rule (user, 2026-11-30: "Always keep the official rules"; a Chinese player's report): a monster Special
                # Summoned ignoring its Summoning conditions is not properly summoned, so Monster Reborn & co. cannot revive it. The
                # procedure marks it complete, so its summon success clears STATUS_PROC_COMPLETE again.
                "used=Duel.GetTurnCount() Duel.Remove(sg,POS_FACEUP,REASON_COST) "
                "local np=Effect.CreateEffect(c) np:SetType(EFFECT_TYPE_SINGLE+EFFECT_TYPE_CONTINUOUS) np:SetCode(EVENT_SPSUMMON_SUCCESS) "
                "np:SetProperty(EFFECT_FLAG_CANNOT_DISABLE+EFFECT_FLAG_UNCOPYABLE) np:SetReset(RESET_EVENT+RESETS_STANDARD-RESET_TOFIELD) "
                "np:SetOperation(function(e) e:GetHandler():SetStatus(STATUS_PROC_COMPLETE,false) e:Reset() end) c:RegisterEffect(np,true)",
                "-1",
                handlers="function(c) return c:IsType(TYPE_FUSION) and c.material~=nil end",
                location="LOCATION_EXTRA",
            )
        )
    elif key == "titans_charge":
        # Duel.ChainAttack, as cards that "can make a second attack in a row" use; the attack itself stays the player's choice.
        out.append("""do local used=-1
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_BATTLE_DESTROYING)
e:SetCondition(function(e,tp,eg) local a,d=Duel.GetAttacker(),Duel.GetAttackTarget()
 return used~=Duel.GetTurnCount() and a~=nil and d~=nil and eg:IsContains(a) and a:IsControler(0) and a:IsLevelAbove(7) and a:IsRelateToBattle() and (d:IsPreviousControler(1) or d:IsControler(1)) end)
e:SetOperation(function(e) used=Duel.GetTurnCount() --[[relic-hint]] Duel.ChainAttack() end)
Duel.RegisterEffect(e,0) end""")
    elif key == "mulligans_offer":
        # Once per Duel, your first Standby Phase (user's Discord approval, 2026-11-17). Choosing no cards keeps the hand.
        # The drawback is Mistake's rule on your own Deck: nothing goes from it to your hand except by drawing.
        # Tag (user, 2026-12-08; TEAM_ONCE): once per team, in the first team member's first Standby Phase with a card in hand;
        # that member's choice (none included) spends it. Outside Tag nothing changes.
        out.append(
            "do "
            + TEAM_ONCE
            + " "
            + phase(
                "STANDBY",
                "seen=seen+1 local n=Duel.GetFieldGroupCount(0,LOCATION_HAND,0) if n==0 then return end done=true --[[relic-hint]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_TODECK) local g=Duel.SelectMatchingCard(0,aux.TRUE,0,LOCATION_HAND,0,0,n,nil) if not g or #g==0 then return end local k=Duel.SendtoDeck(g,nil,SEQ_DECKSHUFFLE,REASON_EFFECT) Duel.ShuffleDeck(0) if k>0 then Duel.Draw(0,k,REASON_EFFECT) end",
                "not done and seen<Duel.GetPlayersCount(0)",
            )
            + " end"
        )
        out.append(
            "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CANNOT_TO_HAND) e:SetTargetRange(LOCATION_DECK,0) Duel.RegisterEffect(e,0) end"
        )
    elif key == "graceful_skull_dice":
        # The first die you roll each turn (the low byte of ev counts the roller's dice): gain result x100 LP, and your
        # face-up monsters lose that much ATK until the End Phase. Almighty (RogueAlmighty) keeps the ATK loss off.
        out.append(
            "do local turn=-1 "
            + event(
                "EVENT_TOSS_DICE",
                """turn=Duel.GetTurnCount() local v=(Duel.GetDiceResult() or 0)*100 if v<=0 then return end --[[relic-hint]] Duel.Recover(0,v,REASON_EFFECT)
if not RogueAlmighty then for c in Duel.GetMatchingGroup(Card.IsFaceup,0,LOCATION_MZONE,0,nil):Iter() do local e1=Effect.CreateEffect(c) e1:SetType(EFFECT_TYPE_SINGLE) e1:SetCode(EFFECT_UPDATE_ATTACK) e1:SetValue(-v) e1:SetReset(RESET_EVENT|RESETS_STANDARD|RESET_PHASE|PHASE_END) c:RegisterEffect(e1) end end""",
                "ep==0 and (ev&0xff)>0 and turn~=Duel.GetTurnCount()",
            )
            + " end"
        )
    elif key == "spell_sanctuary":
        # The user's shadow relic (2026-11-19). EFFECT_BECOME_QUICK gives your Spells Quick-Play speed in the core (effect.cpp
        # get_speed and is_activateable): Set ones can be activated in your opponent's turn and in chains, but never the turn
        # they were Set, nor from the hand in your opponent's turn. The second rule stops every Spell activation from the hand,
        # so each Spell, Field Spells included, is Set first. EFFECT_FLAG_SET_AVAILABLE: the core skips face-down cards on the
        # field otherwise (effect::is_target). Ignition effects of face-up Spells are not card activations and keep their speed.
        out.append(
            "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_BECOME_QUICK) e:SetProperty(EFFECT_FLAG_SET_AVAILABLE) e:SetTargetRange(LOCATION_HAND|LOCATION_SZONE,0) e:SetTarget(function(e,c) return c:IsSpell() end) Duel.RegisterEffect(e,0) end"
        )
        out.append(
            player_rule(
                "EFFECT_CANNOT_ACTIVATE",
                "function(e,re,tp) return re:IsHasType(EFFECT_TYPE_ACTIVATE) and re:IsActiveType(TYPE_SPELL) and re:GetHandler():IsLocation(LOCATION_HAND) end",
            )
        )
        out.append(
            START_OF_MAIN1_WINDOW
        )  # Discord Dec 19 #8: Cold Wave at the start of the opponent's Main Phase 1
    elif key == "scorching_strikes":
        # 10K survey shadow relic (user, 2026-11-25). The opponent's battle damage is halved and dealt at the end of the Damage
        # Step as effect damage, where Burn Proficiency, Damage Echo and Scorched Hourglass apply. Damage already prevented (0)
        # stays 0. battle_rules leaves the opponent's battle damage alone while this is owned (itch.io 2026-12-07), so Battle and
        # Defense Proficiency and Duelist's Wager never scale it, in any purchase order.
        # flag Dec 1 (ad3082d1c7; user decision 2026-11-27): the converted damage carries REASON_RRECOVER, so Reversed Remedy and
        # the Effect Reverser curse never turn it into LP gain (both skip that reason). Direct attacks healed the CPU to 92,374 LP.
        out.append(
            "do local pending=0 "
            + event(
                "EVENT_PRE_BATTLE_DAMAGE",
                "pending=pending+math.floor(Duel.GetBattleDamage(1)/2) Duel.ChangeBattleDamage(1,0)",
                "ep==1 and Duel.GetBattleDamage(1)>0",
            )
            + " "
            + event(
                "EVENT_DAMAGE_STEP_END",
                "local d=pending pending=0 Duel.Damage(1,d,REASON_EFFECT|REASON_RRECOVER)",
                "pending>0",
            )
            + " end"
        )
    elif key == "poison_of_the_old_man":
        # A real coin toss, so coin relics and cards that change or redo tosses apply. "Lose" LP is not damage. Recover and SetLP
        # are called through locals so the relic is shown once, before the toss.
        out.append(
            phase(
                "END",
                "--[[relic-hint]] local heads=Duel.TossCoin(0,1)==COIN_HEADS local gain,set,lp=Duel.Recover,Duel.SetLP,Duel.GetLP if heads then gain(0,500,REASON_EFFECT) else set(0,math.max(0,lp(0)-500)) end",
            )
        )
    return "\n".join(out)


def codes(ids):
    """Card ids joined with commas, ready to paste into a Lua call such as c:IsCode(...)."""
    return ",".join(map(str, ids))


def summon_proc(
    code,
    where,
    description,
    spent,
    helpers,
    condition,
    target,
    operation,
    initial,
    handlers=None,
    location="LOCATION_HAND|LOCATION_DECK|LOCATION_GRAVE|LOCATION_REMOVED",
) -> str:
    """A relic's summon procedure on each card it can summon (Guardian's Call's method). `spent` says the relic is used up;
    `condition` and `target` see c (the card) and tp (its controller); `target` leaves the cost in sg. D is the unwrapped
    Duel, for lookups by tp under passives.multiplayer_script."""
    pick = handlers or f"function(c) return c:GetOriginalCode()=={code} end"
    start, finish = each_card("c", f"Duel.GetMatchingGroup({pick},0,{location},0,nil)")
    return f"""do local D=(_G and _G.Duel) or Duel local used={initial}
{helpers}
{start}
 local e=Effect.CreateEffect(c) {f"e:SetDescription({description}) " if description else ""}e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SPSUMMON_PROC) e:SetProperty(EFFECT_FLAG_UNCOPYABLE) e:SetRange({where})
 e:SetCondition(function(e,c) if c==nil then return true end if {spent} then return false end local tp=c:GetControler() {condition} end)
 e:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk,c) {target} sg:KeepAlive() e:SetLabelObject(sg) return true end)
 e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c) local sg=e:GetLabelObject() if not sg then return end e:SetLabelObject(nil) --[[relic-hint]] {operation} sg:DeleteGroup() end)
 c:RegisterEffect(e){finish} end"""


# Guardian's Call: each Guardian and the Equip Spell its name is listed on. Pairs, in order: Guardian Baou /
# Wicked-Breaking Flamberge - Baou, Guardian Ceal / Shooting Star Bow - Ceal, Guardian Elma / Butterfly Dagger - Elma,
# Guardian Grarl / Gravity Axe - Grarl, Guardian Kay'est / Rod of Silence - Kay'est, Guardian Tryce / Twin Swords of
# Flashing Light - Tryce. No comments inside the dict: android/test_relic_usable_glow_dec8.mjs reads it as text.
GUARDIAN_EQUIPS = {
    73544866: 68427465,
    10755153: 95638658,
    74367458: 69243953,
    47150851: 32022366,
    9633505: 95515060,
    46037213: 21900719,
}
# Gate Calling: Sanga of the Thunder, Kazejin, Suijin.
GATE_TRIO = (25955164, 62340868, 98434877)
GATE_GUARDIAN, GATE_GUARDIAN_F = 25833572, 190000051


def jin_trio(fused: bool = False) -> str:
    """Jin Trio (the user's design, 2026-11-18): Sanga of the Thunder, Kazejin and Suijin get one effect for each of them
    you control (different names, face-up). Ultimate Gate Combination (fused=True) gives all three to them and to Gate
    Guardian (and Gate Guardian-F) whatever you control. The effects are the cards' own, so the core asks the player at the
    usual times: 1. at the start of the Damage Step of its attack, the attacked monster's ATK becomes 0 until the End Phase;
    2. a Quick Effect once per turn for each card, in the opponent's turn: negate the activation of a Trap Card or monster effect
    they activate, and if it is, destroy that card (Paradox Brothers on Discord, Dec 16; user, Dec 19: "Change the relic to negate a
    trap or monster effect and destroy that card"; it returned Spells to the hand, so the CPU just cast them again); 3. once per turn (shared): Special Summon Gate Guardian from
    the Deck, ignoring its Summoning conditions.
    D.NegateActivation / D.Destroy keep passives' automatic relic hint out of the `if` (one hint, from the marker).
    """
    holders = GATE_TRIO + ((GATE_GUARDIAN, GATE_GUARDIAN_F) if fused else ())
    holder = ",".join(f"[{code}]=true" for code in holders)
    tier = "3" if fused else "n"
    start, finish = each_card(
        "c",
        "Duel.GetMatchingGroup(function(c) return holder[c:GetOriginalCode()] end,0,LOCATION_HAND|LOCATION_DECK|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_EXTRA|LOCATION_MZONE,0,nil)",
    )
    return f"""do local D=(_G and _G.Duel) or Duel local summoned=-1 local holder={{{holder}}} local TRIO={{{",".join(map(str, GATE_TRIO))}}}
local function tier(tp) local n=0 for _,code in ipairs(TRIO) do if D.IsExistingMatchingCard(function(x) return x:IsFaceup() and x:IsCode(code) end,tp,LOCATION_MZONE,0,1,nil) then n=n+1 end end return {tier} end
local function gate(e,tp) return function(x) return x:IsCode({GATE_GUARDIAN}) and x:IsCanBeSpecialSummoned(e,0,tp,true,false) end end
{start}
 local a=Effect.CreateEffect(c) a:SetType(EFFECT_TYPE_SINGLE|EFFECT_TYPE_CONTINUOUS) a:SetCode(EVENT_BATTLE_START) a:SetProperty(EFFECT_FLAG_UNCOPYABLE)
 a:SetCondition(function(e) local h=e:GetHandler() local t=Duel.GetAttackTarget() return Duel.GetAttacker()==h and t~=nil and t:IsControler(1-h:GetControler()) and t:IsRelateToBattle() and tier(h:GetControler())>=1 end)
 a:SetOperation(function(e) local t=Duel.GetAttackTarget() if not t or not t:IsRelateToBattle() then return end --[[relic-hint]]
  local x=Effect.CreateEffect(e:GetHandler()) x:SetType(EFFECT_TYPE_SINGLE) x:SetCode(EFFECT_SET_ATTACK_FINAL) x:SetValue(0) x:SetReset(RESET_EVENT|RESETS_STANDARD|RESET_PHASE|PHASE_END) t:RegisterEffect(x) end)
 c:RegisterEffect(a)
 local q=Effect.CreateEffect(c) q:SetDescription(1117) q:SetCategory(CATEGORY_NEGATE|CATEGORY_DESTROY) q:SetType(EFFECT_TYPE_QUICK_O) q:SetCode(EVENT_CHAINING)
 q:SetProperty(EFFECT_FLAG_UNCOPYABLE|EFFECT_FLAG_DAMAGE_STEP|EFFECT_FLAG_DAMAGE_CAL) q:SetRange(LOCATION_MZONE) q:SetCountLimit(1)
 q:SetCondition(function(e,tp,eg,ep,ev,re,r,rp) local h=e:GetHandler()
  return rp==1-tp and Duel.GetTurnPlayer()==1-tp and h:IsFaceup() and not h:IsStatus(STATUS_BATTLE_DESTROYED) and (re:IsActiveType(TYPE_MONSTER) or re:IsActiveType(TYPE_TRAP)) and Duel.IsChainNegatable(ev) and tier(tp)>=2 end)
 q:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk) if chk==0 then return true end Duel.SetOperationInfo(0,CATEGORY_NEGATE,eg,1,0,0)
  local rc=re:GetHandler() if rc:IsDestructable() and rc:IsRelateToEffect(re) then Duel.SetOperationInfo(0,CATEGORY_DESTROY,eg,1,0,0) end end)
 q:SetOperation(function(e,tp,eg,ep,ev,re,r,rp) local rc=re:GetHandler() --[[relic-hint]]
  if D.NegateActivation(ev) and rc:IsRelateToEffect(re) then D.Destroy(rc,REASON_EFFECT) end end)
 c:RegisterEffect(q)
 local s=Effect.CreateEffect(c) s:SetDescription(1120) s:SetCategory(CATEGORY_SPECIAL_SUMMON) s:SetType(EFFECT_TYPE_IGNITION) s:SetProperty(EFFECT_FLAG_UNCOPYABLE) s:SetRange(LOCATION_MZONE)
 s:SetCondition(function(e,tp) return summoned~=Duel.GetTurnCount() and tier(tp)>=3 end)
 s:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk) if chk==0 then return D.GetLocationCount(tp,LOCATION_MZONE)>0 and D.IsExistingMatchingCard(gate(e,tp),tp,LOCATION_DECK,0,1,nil) end
  Duel.SetOperationInfo(0,CATEGORY_SPECIAL_SUMMON,nil,1,tp,LOCATION_DECK) end)
 s:SetOperation(function(e,tp) summoned=Duel.GetTurnCount() if D.GetLocationCount(tp,LOCATION_MZONE)<1 then return end
  D.Hint(HINT_SELECTMSG,tp,HINTMSG_SPSUMMON) local tc=D.SelectMatchingCard(tp,gate(e,tp),tp,LOCATION_DECK,0,1,1,nil):GetFirst()
  --[[relic-hint]] if tc and Duel.SpecialSummon(tc,0,tp,tp,true,false,POS_FACEUP)>0 then tc:CompleteProcedure() end end)
 c:RegisterEffect(s){finish} end"""


# 2026-11-15 relics. "Dark Magician" monsters: every monster whose name includes "Dark Magician" (user). Cards that mention
# "Dark Magician": its quoted name is in their text. "Blue-Eyes" or "Red-Eyes" monsters: the name includes it.
# _legacy/tests/game/test_relics_nov15.py checks these lists against the card list.
DARK_MAGICIAN, DARK_MAGICIAN_OF_CHAOS, BEWD, SHINING = (
    46986414,
    40737112,
    89631139,
    53347303,
)
DARK_MAGICIANS = (
    46986414,
    38033121,
    50725996,
    40737112,
    73752131,
    90960358,
    21296502,
)  # 21296502 Toon Dark Magician (2026-11-23)
# The "Dark Magician" archetype (Dark Magician Girl's 0x30a2 included): Name Changer's pick adds it to your other monsters,
# and Master and Apprentice and Magician's Bond ignored those (user on Discord, 2026-11-19).
DARK_MAGICIAN_SET = "0x10a2"
DARK_MAGICIAN_MENTIONS = (
    13722870,
    2314238,
    99789342,
    38033121,
    98502113,
    92377303,
    69542930,
    87210505,
    67227834,
    68334074,
    13604200,
    73752131,
    63391643,
    90960358,
)
EYES = (
    53347303,
    53183600,
    23995346,
    89631139,
    74677422,
    64335804,
    96561011,
    67300516,
)  # 67300516 Red-Eyes Wyvern (survey card, 2026-11-25)
# Randomized cards (randomizer.FIRST_ID and up) are "Blue-Eyes" / "Red-Eyes" by the archetype code their name brings
# (Discord 2026-12-08, RegalSeraph); real cards stay the EYES list.
RANDOM_EYES = (
    "{c}:GetOriginalCode()>=191000000 and ({c}:IsSetCard(0xdd) or {c}:IsSetCard(0x3b))"
)


def immortal_dark_magic():
    """Immortal Dark Magic (relic_fusions.py, user's text 2026-11-19): the four Dark Magician relics fused.
    No once-per-turn limits, as the text has none: the Normal Summon effect only Special Summons, so it cannot set itself off
    again, and each Deck/Extra Deck summon needs a new "Dark Magician" monster destroyed. "Dark Magician" monsters and cards that
    mention it are Magician's Bond's and Master and Apprentice's (DARK_MAGICIANS or the archetype, DARK_MAGICIAN_MENTIONS).
    """
    dark_magician_codes, mentions = codes(DARK_MAGICIANS), codes(DARK_MAGICIAN_MENTIONS)
    # Discord Dec 9 (TimeLord): "Dark Magician" monsters of every Type gain the 600 ATK too.
    return (
        stat(
            "EFFECT_UPDATE_ATTACK",
            600,
            f"(c:IsRace(RACE_SPELLCASTER) or c:IsCode({dark_magician_codes}) or c:IsSetCard({DARK_MAGICIAN_SET}))",
        )
        + f"""
do local function magician(c,e,tp) return c:IsMonster() and (c:IsCode({dark_magician_codes}) or c:IsSetCard({DARK_MAGICIAN_SET})) and c:IsCanBeSpecialSummoned(e,0,tp,false,false) end
local function search(c) return c:IsCode({mentions}) and c:IsAbleToHand() end
local function caster(c) return c:IsControler(0) and c:IsFaceup() and c:IsRace(RACE_SPELLCASTER) end
local n=Effect.GlobalEffect() n:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) n:SetCode(EVENT_SUMMON_SUCCESS)
n:SetCondition(function(e,tp,eg) return eg:IsExists(caster,1,nil) and (Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard(magician,0,LOCATION_DECK,0,1,nil,e,tp) or Duel.IsExistingMatchingCard(search,0,LOCATION_DECK,0,1,nil)) end)
n:SetOperation(function(e,tp,eg)
 --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end
 local g=Duel.GetMatchingGroup(magician,0,LOCATION_DECK,0,nil,e,tp)
 if #g>0 and Duel.GetLocationCount(0,LOCATION_MZONE)>0 then Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local tc=g:Select(0,1,1,nil):GetFirst()
  Duel.SpecialSummon(tc,0,tp,tp,false,false,POS_FACEUP) end
 local s=Duel.GetMatchingGroup(search,0,LOCATION_DECK,0,nil)
 if #s>0 then Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATOHAND) local h=s:Select(0,1,1,nil) Duel.SendtoHand(h,0,REASON_EFFECT) Duel.ConfirmCards(1,h) end end)
Duel.RegisterEffect(n,0)
local function lost(c) return c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and c:IsReason(REASON_DESTROY) and (c:IsCode({dark_magician_codes}) or c:IsPreviousCodeOnField({dark_magician_codes}) or c:IsPreviousSetCard({DARK_MAGICIAN_SET})) end
local function called(c,e,tp) return c:IsMonster() and c:IsCode({mentions}) and c:IsCanBeSpecialSummoned(e,0,tp,true,true)
 and (c:IsLocation(LOCATION_EXTRA) and Duel.GetLocationCountFromEx(tp,tp,nil,c)>0 or c:IsLocation(LOCATION_DECK) and Duel.GetLocationCount(tp,LOCATION_MZONE)>0) end
local d=Effect.GlobalEffect() d:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) d:SetCode(EVENT_TO_GRAVE)
d:SetCondition(function(e,tp,eg) return eg:IsExists(lost,1,nil) and Duel.IsExistingMatchingCard(called,0,LOCATION_DECK|LOCATION_EXTRA,0,1,nil,e,tp) end)
d:SetOperation(function(e,tp) local g=Duel.GetMatchingGroup(called,0,LOCATION_DECK|LOCATION_EXTRA,0,nil,e,tp) if #g==0 then return end
 --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local tc=g:Select(0,1,1,nil):GetFirst()
 Duel.SpecialSummon(tc,0,tp,tp,true,true,POS_FACEUP) if tc:IsPreviousLocation(LOCATION_DECK) then Duel.ShuffleDeck(0) end end)
Duel.RegisterEffect(d,0) end"""
    )


# My Pride and Soul (2026-11-21). "Blue-Eyes" monsters: the "Blue-Eyes" archetype (0xdd, so Name Changer's pick counts) or a
# name that includes "Blue-Eyes"; Red-Eyes is not one. Cards that mention "Blue-Eyes White Dragon": its quoted name is in their
# text, or their script lists it (Card.ListsCode, as Union Buster reads Union cards). _legacy/tests/game/test_relics_nov15.py-style checks
# against the card list are in _legacy/tests/android/test_pride_soul_nov21.mjs.
BLUE_EYES_SET = "0xdd"
# Blue-Eyes Shining Dragon, Blue-Eyes Toon Dragon, Blue-Eyes Ultimate Dragon, Blue-Eyes White Dragon.
BLUE_EYES = (53347303, 53183600, 23995346, 89631139)
# Burst Stream of Destruction, Blue-Eyes Ultimate Dragon, Kaibaman, Paladin of White Dragon.
BLUE_EYES_MENTIONS = (17655904, 23995346, 34627841, 73398797)


def my_pride_and_soul():
    """My Pride and Soul (relic_fusions.py, user's text 2026-11-21): the four Blue-Eyes relics fused; their own effects are gone.
    1. Dragons +800 ATK/DEF. 2. The opponent cannot activate Trap Cards (card activations) from the start to the end of your
    Battle Phase, Damage Step included. 3. Once per Duel, during either player's Standby Phase (standby_once, user 2026-12-19):
    a "Blue-Eyes" monster from the Deck that can be Special Summoned normally (its own conditions apply), in Attack Position,
    then the search; it waits for a Standby Phase with one in the Deck and a free zone. 4. Once per turn, a "Blue-Eyes" monster you control destroyed (battle or effect): you are
    asked, then any LIGHT Dragon from the hand, Deck or Extra Deck, ignoring its Summoning conditions (Dark Magic's method).
    The turn's use is spent only on a yes. The global effect is not reset before it summons (Dark Lotus: a reset effect cannot).
    """
    blue, mentions = codes(BLUE_EYES), codes(BLUE_EYES_MENTIONS)
    lock = """do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CANNOT_ACTIVATE) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(0,1)
e:SetCondition(function() return Duel.GetTurnPlayer()==0 and Duel.IsBattlePhase() end)
e:SetValue(function(e,re,tp) return re:IsHasType(EFFECT_TYPE_ACTIVATE) and re:IsActiveType(TYPE_TRAP) end) Duel.RegisterEffect(e,0) end"""
    return (
        stat("EFFECT_UPDATE_ATTACK", 800, "c:IsRace(RACE_DRAGON)")
        + "\n"
        + stat("EFFECT_UPDATE_DEFENSE", 800, "c:IsRace(RACE_DRAGON)")
        + "\n"
        + lock
        + f"""
do local used=-1
local function eyes(c,e,tp) return c:IsMonster() and (c:IsSetCard({BLUE_EYES_SET}) or c:IsCode({blue})) and c:IsCanBeSpecialSummoned(e,0,tp,false,false,POS_FACEUP_ATTACK) end
local function search(c) return (c:IsCode({mentions}) or c:ListsCode({BEWD})) and c:IsAbleToHand() end
"""
        + standby_once(
            "Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard(eyes,0,LOCATION_DECK,0,1,nil,e,tp)",
            """--[[relic-ask]] local g=Duel.GetMatchingGroup(eyes,0,LOCATION_DECK,0,nil,e,tp)
 Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local tc=g:Select(0,1,1,nil):GetFirst() Duel.SpecialSummon(tc,0,tp,tp,false,false,POS_FACEUP_ATTACK)
 local h=Duel.GetMatchingGroup(search,0,LOCATION_DECK,0,nil)
 if #h>0 then Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATOHAND) local sg=h:Select(0,1,1,nil) Duel.SendtoHand(sg,0,REASON_EFFECT) Duel.ConfirmCards(1,sg) end
 Duel.ShuffleDeck(0)""",
        )
        + f"""
local function lost(c) return c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and (c:IsPreviousSetCard({BLUE_EYES_SET}) or c:IsCode({blue}) or c:IsPreviousCodeOnField({blue})) end
local function dragon(c,e,tp) return c:IsMonster() and c:IsAttribute(ATTRIBUTE_LIGHT) and c:IsRace(RACE_DRAGON) and c:IsCanBeSpecialSummoned(e,0,tp,true,true)
 and (c:IsLocation(LOCATION_EXTRA) and Duel.GetLocationCountFromEx(tp,tp,nil,c)>0 or not c:IsLocation(LOCATION_EXTRA) and Duel.GetLocationCount(tp,LOCATION_MZONE)>0) end
local d=Effect.GlobalEffect() d:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) d:SetCode(EVENT_DESTROYED)
d:SetCondition(function(e,tp,eg) return used~=Duel.GetTurnCount() and eg:IsExists(lost,1,nil) and Duel.IsExistingMatchingCard(dragon,0,LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA,0,1,nil,e,tp) end)
d:SetOperation(function(e,tp) local g=Duel.GetMatchingGroup(dragon,0,LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA,0,nil,e,tp) if #g==0 then return end
 --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end
 used=Duel.GetTurnCount() Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local tc=g:Select(0,1,1,nil):GetFirst()
 local deck=tc:IsLocation(LOCATION_DECK) Duel.SpecialSummon(tc,0,tp,tp,true,true,POS_FACEUP) if deck then Duel.ShuffleDeck(0) end end)
Duel.RegisterEffect(d,0) end"""
    )


def spirit_tribute(once):
    """Lua for a second Tribute Summon procedure for Spirit monsters in your hand: the Tributes are monsters banished from
    your GY instead (Spiritual Retribution). `once`: usable once per Duel; otherwise no limit.
    """
    # Its value carries TRIBUTE_PROC_MARK (0x800000, hidden from every summon type a card reads): it Tributes no monsters, so
    # Tribute Payment's base curse leaves it usable (the amplified curse still stops it, as a Tribute Summon).
    script = """do local used=false local function gy(c) return c:IsMonster() and c:IsAbleToRemoveAsCost() end
local e=Effect.GlobalEffect() e:SetDescription(1107) e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SUMMON_PROC) e:SetTargetRange(LOCATION_HAND,0) e:SetValue(SUMMON_TYPE_TRIBUTE|0x800000)
e:SetCondition(function(e,c,minc) if c==nil then return true end if used then return false end local n=c:GetTributeRequirement() local p=c:GetControler()
 return n>0 and minc<=n and Duel.GetLocationCount(p,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard(gy,p,LOCATION_GRAVE,0,n,nil) end)
e:SetTarget(aux.FieldSummonProcTg(function(e,c) return c:IsType(TYPE_SPIRIT) end,function(e,tp,eg,ep,ev,re,r,rp,chk,c) local n=c:GetTributeRequirement()
 Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_REMOVE) local g=Duel.SelectMatchingCard(tp,gy,tp,LOCATION_GRAVE,0,n,n,true,nil) if g and #g==n then g:KeepAlive() e:SetLabelObject(g) return true end return false end))
e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c) local g=e:GetLabelObject() used=true --[[relic-hint]] Duel.Remove(g,POS_FACEUP,REASON_COST) g:DeleteGroup() end)
Duel.RegisterEffect(e,0) end"""
    if once:
        return script
    return (
        script.replace("local used=false ", "")
        .replace(" if used then return false end", "")
        .replace(" used=true", "")
    )


def ominous_clock(run: Run, hint=""):
    """Ominous Clock: at the start of the opponent's Standby Phase 600 damage, 100 less for every 10 turns counted over all
    the run's duels (run['clock_turns'] plus this duel's turns); below 0 it heals them. One copy of the effect per relic copy.
    """
    from approved_relics import copies

    base = int(run.get("clock_turns", 0))
    return "\n".join(
        [
            f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCountLimit(1) e:SetCondition(function() return Duel.GetTurnPlayer()==1 end)
e:SetOperation(function() {hint}local amount=600-100*math.floor(({base}+Duel.GetTurnCount())/10) if amount>0 then Duel.Damage(1,amount,REASON_EFFECT) elseif amount<0 then Duel.Recover(1,-amount,REASON_EFFECT,false,0) end end) Duel.RegisterEffect(e,0) end"""
        ]
        * copies(run, "cursed_ominous_clock")
    )


AMPLIFIED_SCALE = 2  # a curse's scale when amplified (from Challenge Level 2)


def effect_reverser(scale) -> str:
    """The Effect Reverser curse (scale 2 from Challenge Level 2 flips only what you do to the opponent); the Lua is run after
    the relics so it can cancel Reversed Remedy."""
    # Reversed Remedy's method, without its LP-cost rule. Emitted after the relics, where RogueRemedyUndo means Reversed
    # Remedy is active too: two reversals cancel, so whatever both flip goes back to normal and its LP-cost rule stays.
    # At Level 2+ only what player 0 does to the opponent flips.
    side = "local _,rp=... if rp==nil and D.GetCurrentChain()>0 then rp=D.GetChainInfo(0,CHAININFO_TRIGGERING_PLAYER) end"
    reverse = lambda players, only: (
        f"local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_REVERSE_DAMAGE) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange({players}) e:SetValue(function(e,re,r,rp,rc) return {only}(r&REASON_EFFECT)~=0 and (r&REASON_RRECOVER)==0 end) D.RegisterEffect(e,0)"
    )
    if scale >= AMPLIFIED_SCALE:
        wrapper = (
            f"local recover=D.Recover D.Recover=function(p,val,r,...) {side} if p==1 and rp==0 then return damage(p,val,(r or REASON_EFFECT)|REASON_RRECOVER,...) end return recover(p,val,r,...) end "
            + reverse("0,1", "rp==0 and ")
        )
        cancelled = (
            f"local recover=RogueRemedyUndo() D.Recover=function(p,val,r,...) {side} if p==1 and rp==0 then return recover(p,val,r,...) end return damage(p,val,(r or REASON_EFFECT)|REASON_RRECOVER,...) end do "
            + reverse("1,0", "")
            + " end do "
            + reverse("0,1", "rp~=0 and ")
            + " end"
        )
    else:
        wrapper = (
            "D.Recover=function(p,val,r,...) return damage(p,val,(r or REASON_EFFECT)|REASON_RRECOVER,...) end "
            + reverse("1,1", "")
        )
        cancelled = "RogueRemedyUndo()"
    return f"do local D=(_G and _G.Duel) or Duel local damage=D.Damage if RogueRemedyUndo then {cancelled} else {wrapper} end end"


def shield_breaker(scale):
    """The Shield Breaker curse: you cannot Set monsters; amplified, your Special Summons also go only to Attack Position."""
    out = [player_rule("EFFECT_CANNOT_MSET", "1")]
    if scale >= AMPLIFIED_SCALE:
        out.extend(
            [
                ATTACK_ONLY_SUMMONS,
                player_rule(
                    "EFFECT_CANNOT_ACTIVATE",
                    f"function(e,re,tp) return re:IsHasCategory(CATEGORY_SPECIAL_SUMMON) and re:GetHandler():IsCode({DEFENSE_SUMMON_EFFECTS}) end",
                ),
            ]
        )
        # Anything the list misses still cannot put a monster in Defense Position.
        out.append(
            "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CANNOT_SPECIAL_SUMMON) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) e:SetTarget(function(e,c,sump,sumtype,sumpos) return sumpos and (sumpos&POS_ATTACK)==0 end) Duel.RegisterEffect(e,0) end"
        )
    return "\n".join(out)


def no_specials(scale) -> str:
    """The No Specials Allowed curse: neither player can Special Summon; amplified, only you cannot."""
    return f"do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CANNOT_SPECIAL_SUMMON) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,{0 if scale >= AMPLIFIED_SCALE else 1}) Duel.RegisterEffect(e,0) end"


def relic_hand_limit(run: Run):
    """The end-of-turn hand size limit the run's relics give (6 without relics, never below 0)."""
    from approved_relics import copies, has

    return max(
        0,
        (3 if has(run, "cursed_starving_library") else 6)
        + 3 * copies(run, "deep_pockets")
        + 2 * copies(run, "endless_archive")
        - 2 * copies(run, "mass_grave")
        - 2 * copies(run, "cursed_empty_hand_pact")
        - 4 * copies(run, "cursed_crowded_crypt"),
    )


def relic_hand_limit_change(run: Run):
    from approved_relics import copies

    return (
        3 * copies(run, "deep_pockets")
        - 2 * copies(run, "mass_grave")
        - 2 * copies(run, "cursed_empty_hand_pact")
        - 4 * copies(run, "cursed_crowded_crypt")
    )


def hand_limit_value(fixed, change) -> str:
    """The value the relics' and curses' hand limit effects write. A card that makes a hand size limit "become" a number
    (Hieroglyph Lithograph, Finite Cards, Enervating Mist, randomized cards) does so later than the relics, so it replaces
    Starving Library's 3 and Divine Archive's 8 and the relics' and curses' increases and reductions apply to it: Lithograph
    with Crowded Crypt is 3 (flag f3aab84a, review Dec 22). The core reads the relic's conditioned effect over the card's,
    which kept the relic's own limit (2) before."""
    return (
        f"function(e) local v=nil for _,x in ipairs({{Duel.GetPlayerEffect(e:GetOwnerPlayer(),EFFECT_HAND_LIMIT)}}) do local h=x:GetHandler() "
        f"if x~=e and h and h:GetOriginalCode()>0 then local n=x:GetValue() if type(n)=='number' then v=n end end end "
        f"if v then return math.max(0,v+({change})) end return {fixed} end"
    )


def hand_limiter(run: Run, scale):
    """The Hand Limiter curse: lowers the relics' hand limit by 2 for each Hand Limiter curse (3 amplified)."""
    # The core uses the last hand limit registered, so this one starts from any relic's limit.
    cut = (3 if scale >= 2 else 2) * run["curses"].count("hand_limiter")
    return player_rule(
        "EFFECT_HAND_LIMIT",
        hand_limit_value(
            max(0, relic_hand_limit(run) - cut), relic_hand_limit_change(run) - cut
        ),
    )


def miller(scale) -> str:
    """The Miller curse: at the start of your first Standby Phase, send cards from the top of your Deck to the GY (10, or half the Deck amplified)."""
    count = (
        "math.floor(Duel.GetFieldGroupCount(0,LOCATION_DECK,0)/2)"
        if scale >= AMPLIFIED_SCALE
        else "10"
    )
    return f"do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCondition(function() return Duel.GetTurnPlayer()==0 end) e:SetOperation(function(e) e:Reset() Duel.DiscardDeck(0,{count},REASON_EFFECT) end) Duel.RegisterEffect(e,0) end"


# Three curses from Discord (UberTrainer3000), the user's numbers (2026-12-08).
FINAL_COUNTDOWN = 95308449  # card id of Final Countdown
# Time Limit tells the client how many turns had already passed (duel.js shows Final Countdown's turns left).
TIME_LIMIT_HINT = 900000200  # the client's hint code base for Time Limit; the turns already passed are added to it


def time_limit(scale) -> str:
    """Time Limit (scale 2 = amplified, from Challenge Level 2): at the start of the opponent's first turn their Final Countdown applies, without a chain or its 2000 LP.
    The real card's script does the counting and the win (c95308449.lua: its player effect counts turn ends, the activation
    turn as the 1st, and Duel.Win with WIN_REASON_FINAL_COUNTDOWN at 20). A copy is created for the opponent and its
    activation operation runs as if it resolved; amplified, the count starts at 5 (that turn is the 6th). The copy is in no
    zone, so nothing can take it. The opponent's first turn is turn 2 either way: going second, the player's turn 1 is
    skipped (passives.script)."""
    passed = 5 if scale >= AMPLIFIED_SCALE else 0
    return f"""do local done=false local function apply()
 if done then return end done=true
 local c=Duel.CreateToken(1,{FINAL_COUNTDOWN}) local s=c{FINAL_COUNTDOWN} local p=c:GetOwner()
 if s and s.activate then s.activate({{GetHandler=function() return c end}},p,nil,0,0,nil,0,p) end
 if {passed}>0 then for _,te in ipairs({{Duel.GetPlayerEffect(p,{FINAL_COUNTDOWN})}}) do if te:GetHandler()==c then te:SetValue({passed}) end end c:SetTurnCounter({passed}) end
 Duel.Hint(HINT_MESSAGE,1-p,{TIME_LIMIT_HINT + passed})
end
for _,code in ipairs({{EVENT_PHASE_START|PHASE_DRAW,EVENT_PHASE_START|PHASE_STANDBY,EVENT_PHASE_START|PHASE_MAIN1}}) do
 local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(code)
 e:SetCondition(function() return not done and Duel.GetTurnPlayer()==1 end) e:SetOperation(apply) Duel.RegisterEffect(e,0)
end end"""


JUNK_PACK = "CUSTOM-STINKERS"  # id of the pack the Junk curse draws its cards from


def junk_cards(run: Run, count):
    """Junk's cards for this duel: random cards of the Stinkers pack (all Normal Monsters), different ones while the pack
    has enough, the same for every attempt at this duel. Locked cards (unlocks.card_allowed) are left out like in packs.
    """
    import random

    import campaign as g
    import unlocks
    from content import PACK_BY_ID

    pack = PACK_BY_ID.get(JUNK_PACK) or {}
    pool = []
    seen = set()
    for cid in pack.get("common", []) + pack.get("rare", []):
        card = g.BY_ID.get(cid)
        if not card or not unlocks.card_allowed(card):
            continue
        key = g.print_identity(cid)
        if key not in seen:
            seen.add(key)
            pool.append(cid)
    if not pool or count <= 0:
        return []
    rng = random.Random(
        f"{run.get('started_at')}:{run.get('loop', 0)}:{run.get('round', 0)}:junk"
    )
    return (
        rng.sample(pool, count)
        if count <= len(pool)
        else [rng.choice(pool) for _ in range(count)]
    )


def junk(run: Run, scale):
    """Junk: at the start of the Duel the cards are made for this Duel only (Duel.CreateToken) and shuffled into the Deck, so
    they never join the run's deck or collection. Stacked copies add their cards together. In Tag each duelist's Deck gets them.
    """
    count = (10 if scale >= 2 else 5) * run.get("curses", []).count("junk")
    codes = junk_cards(run, count)
    if not codes:
        return ""
    from artifact_effects import each_team_member

    return each_team_member(
        f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() local g=Group.CreateGroup() for _,code in ipairs({{{",".join(map(str, codes))}}}) do g:AddCard(Duel.CreateToken(0,code)) end Duel.SendtoDeck(g,nil,SEQ_DECKSHUFFLE,REASON_RULE) Duel.ShuffleDeck(0) end) Duel.RegisterEffect(e,0) end"""
    )


# A summon procedure value bit the core keeps out of every summon type a card sees (Card.GetSummonType and IsSummonType
# read summon.type & 0xff00ffff), so a procedure marked with it is still a plain Tribute Summon to every card.
TRIBUTE_PROC_MARK = 0x800000


def tribute_payment(
    scale, copies=1
) -> str:  # scale 2 = amplified curse; `copies` = how many Tribute Payment curses
    """Tribute Payment. Base: each copy adds 1 Tribute to every Tribute Summon or Tribute Set of yours. Amplified: you cannot
    Tribute Summon or Tribute Set. Only the cursed player; Tributes for costs (Ritual Summons, Cannon Soldier) are not Tribute
    Summons and stay as they are; a monster that needs no Tribute (Level 4 or lower, Beast King Barbaros's no-Tribute
    Summon, a relic that drops the need to 0) is unaffected.
    The core counts the ordinary Tributes itself (Level 5-6: 1, 7+: 2, less Tribute Free and the like), and no effect can raise
    that count. So the ordinary Tribute Summon/Set is shut off (EFFECT_CANNOT_SUMMON/MSET on a bare SUMMON_TYPE_TRIBUTE, which
    is what the core checks for it) and replaced by a procedure asking for the same Tributes plus the curse's. Procedures of a
    card's own (the Gods' 3 Tributes, Barbaros's 3) go through Duel.CheckTribute/SelectTribute, which ask for the curse's
    Tributes too; they are marked (TRIBUTE_PROC_MARK) so the shut-off does not catch them. A double-Tribute monster still
    counts as 2 (the core counts each monster's Tribute value)."""
    if scale >= AMPLIFIED_SCALE:
        block = "function(e,c,sp,st) return (st&SUMMON_TYPE_TRIBUTE)==SUMMON_TYPE_TRIBUTE end"
        return f"""do local D=(_G and _G.Duel) or Duel local check=D.CheckTribute
D.CheckTribute=function(c,mi,...) if c and c:IsControler(0) and mi and mi>0 then return false end return check(c,mi,...) end
for _,code in ipairs({{EFFECT_CANNOT_SUMMON,EFFECT_CANNOT_MSET}}) do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(code) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) e:SetTarget({block}) Duel.RegisterEffect(e,0) end end"""
    return f"""do local K={int(copies)} local MARK={TRIBUTE_PROC_MARK} local D=(_G and _G.Duel) or Duel local check,pick=D.CheckTribute,D.SelectTribute
local function cursed(c) return c and c:IsControler(0) end
D.CheckTribute=function(c,mi,ma,...) if cursed(c) and mi and mi>0 then ma=(ma or mi)+K mi=mi+K end return check(c,mi,ma,...) end
D.SelectTribute=function(tp,c,mi,ma,...) if cursed(c) and mi and mi>0 then ma=(ma or mi)+K mi=mi+K end return pick(tp,c,mi,ma,...) end
local function summon_need(c) return c:GetTributeRequirement() end
local function set_need(c) local lv=c:GetLevel() if lv<5 then return 0,0 end local mi=lv<7 and 1 or 2 local ma=mi
 local list={{c:IsHasEffect(EFFECT_DECREASE_TRIBUTE_SET)}} local te=list[#list]
 if te then local v=te:GetValue() if type(v)=='function' then v=v(te,c) end v=math.tointeger(tonumber(v) or 0) or 0 mi=mi-(v&0xffff) ma=ma-(v>>16) end
 if mi<0 then mi=0 end if ma<mi then ma=mi end return mi,ma end
local function counts(need,c) local mi,ma=need(c) if not ma or ma<=0 then return nil end return math.max(mi,1)+K,ma+K end
local function group(c,relzone,tp) local g=Duel.GetTributeGroup(c) if relzone then g=g:Filter(aux.IsZone,nil,relzone,tp) end return g end
for _,v in ipairs({{{{EFFECT_SUMMON_PROC,summon_need}},{{EFFECT_SET_PROC,set_need}}}}) do local code,need=v[1],v[2]
 local e=Effect.GlobalEffect() e:SetDescription(1) e:SetType(EFFECT_TYPE_FIELD) e:SetCode(code) e:SetTargetRange(LOCATION_HAND,0) e:SetValue(SUMMON_TYPE_TRIBUTE|MARK)
 e:SetCondition(function(e,c,minc,zone,relzone) if c==nil then return true end local mi,ma=counts(need,c) if not mi then return false end local tp=c:GetControler()
  return (minc or 0)<=mi and check(c,mi,ma,group(c,relzone,tp),tp,zone or 0x1f) end)
 e:SetTarget(aux.FieldSummonProcTg(function(e,c) return c and c:IsMonster() end,function(e,tp,eg,ep,ev,re,r,rp,chk,c,minc,zone,relzone)
  local mi,ma=counts(need,c) if not mi then return false end local g=pick(tp,c,mi,ma,group(c,relzone,tp),tp,zone or 0x1f,Duel.IsSummonCancelable())
  if g and #g>0 then g:KeepAlive() e:SetLabelObject(g) return true end return false end))
 e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c) local g=e:GetLabelObject() c:SetMaterial(g) Duel.Release(g,REASON_SUMMON|REASON_MATERIAL) g:DeleteGroup() end)
 Duel.RegisterEffect(e,0)
end
local procs={{[EFFECT_CANNOT_SUMMON]={{EFFECT_SUMMON_PROC,EFFECT_LIMIT_SUMMON_PROC}},[EFFECT_CANNOT_MSET]={{EFFECT_SET_PROC,EFFECT_LIMIT_SET_PROC}}}}
local function mark(c) for _,list in pairs(procs) do for _,code in ipairs(list) do for _,te in ipairs({{c:GetCardEffect(code)}}) do if te:GetValue()==SUMMON_TYPE_TRIBUTE then te:SetValue(SUMMON_TYPE_TRIBUTE|MARK) end end end end end
for block,list in pairs(procs) do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(block) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0)
 e:SetTarget(function(e,c,sp,st) if st~=SUMMON_TYPE_TRIBUTE or not c then return false end mark(c) return not c:GetCardEffect(list[2]) end) Duel.RegisterEffect(e,0) end
local function on(code,f) local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(code) e:SetOperation(f) Duel.RegisterEffect(e,0) end
on(EVENT_STARTUP,function() for c in Duel.GetMatchingGroup(Card.IsMonster,0,LOCATION_HAND|LOCATION_DECK|LOCATION_GRAVE|LOCATION_REMOVED,0,nil):Iter() do mark(c) end end)
on(EVENT_TO_HAND,function(e,tp,eg) for c in eg:Filter(Card.IsControler,nil,0):Iter() do mark(c) end end)
end"""


# Two curses from Discord (2026-12-09), with the user's changes: Ashen Droll (UberTrainer3000) and Ojamagic (Xaddgx).
def ashen_droll(scale):
    """Ashen Droll, only you. Base: you cannot add cards from your Deck to your hand, except by drawing them (Droll & Lock
    Bird's restriction: EFFECT_CANNOT_TO_HAND on Deck cards, which a draw is not).
    Amplified (the user's version): you cannot add cards to your hand from anywhere (Deck, GY, banished; a card returned
    from the field is returned, not added, so bounces still work), and the only draw left is your normal draw in your Draw
    Phase, 1 card: every other draw is stopped (EFFECT_CANNOT_DRAW), and the normal draw is 1 whatever raises it (the core
    keeps the highest EFFECT_DRAW_COUNT, so the others, such as Endless Archive's 2, are switched off as each Draw Phase starts).
    Both start from turn 1, so the opening hand and the relics that put cards in it at the start of the Duel are untouched.
    """
    where = (
        "not c:IsLocation(LOCATION_ONFIELD)"
        if scale >= AMPLIFIED_SCALE
        else "c:IsLocation(LOCATION_DECK)"
    )
    out = f"""do local function open() return Duel.GetTurnCount()>0 end
local t=Effect.GlobalEffect() t:SetType(EFFECT_TYPE_FIELD) t:SetCode(EFFECT_CANNOT_TO_HAND) t:SetProperty(EFFECT_FLAG_PLAYER_TARGET) t:SetTargetRange(1,0)
t:SetCondition(open) t:SetTarget(function(e,c) return {where} end) Duel.RegisterEffect(t,0)"""
    if scale >= AMPLIFIED_SCALE:
        out += """
local last=-1
local w=Effect.GlobalEffect() w:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) w:SetCode(EVENT_DRAW) w:SetOperation(function(e,tp,eg,ep) if ep==0 and open() then last=Duel.GetTurnCount() end end) Duel.RegisterEffect(w,0)
local d=Effect.GlobalEffect() d:SetType(EFFECT_TYPE_FIELD) d:SetCode(EFFECT_CANNOT_DRAW) d:SetProperty(EFFECT_FLAG_PLAYER_TARGET) d:SetTargetRange(1,0)
d:SetCondition(function() return open() and not (Duel.GetTurnPlayer()==0 and Duel.GetCurrentPhase()==PHASE_DRAW and last~=Duel.GetTurnCount()) end) Duel.RegisterEffect(d,0)
local n=Effect.GlobalEffect() n:SetType(EFFECT_TYPE_FIELD) n:SetCode(EFFECT_DRAW_COUNT) n:SetProperty(EFFECT_FLAG_PLAYER_TARGET) n:SetTargetRange(1,0) n:SetValue(1) Duel.RegisterEffect(n,0)
local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetCondition(function() return Duel.GetTurnPlayer()==0 end)
s:SetOperation(function() for _,te in ipairs({Duel.GetPlayerEffect(Duel.GetTurnPlayer(),EFFECT_DRAW_COUNT)}) do if te~=n then te:Reset() end end end) Duel.RegisterEffect(s,0)"""
    return out + " end"


OJAMA_TOKEN = (
    29843092  # Ojama Trio's "Ojama Token" (Beast/LIGHT/Level 2/ATK 0/DEF 1000)
)
# The curse's own copies of it (data/custom-tokens.json; TricMagic on Discord, 2026-12-20): Ojama Trio's token says it deals
# 300 damage "when it is destroyed", while the curse's deal 500 (1000 amplified) each time one leaves the field. Same
# stats, picture and "Ojama" archetype; their own text says what they do.
OJAMAGIC_TOKEN, OJAMAGIC_TOKEN_AMPLIFIED = 190000060, 190000061
OJAMAGIC_TOKENS = 2  # per copy, amplified or not; the plain curse summons them once, in your first Standby Phase


def ojamagic(scale, copies=1) -> str:
    """Ojamagic: at the start of your first Standby Phase only (user, 2026-12-25; it was every Standby Phase), Ojama Trio's
    Tokens are Special Summoned to your field in Defense Position, 2 per copy (it was 1), as many as your free Main Monster Zones hold. Like Ojama Trio's they cannot be Tributed
    for a Tribute Summon; the user's change: each time one leaves the field (not only when destroyed) its controller takes
    500 damage. Amplified (user, Dec 10): 2 Tokens per copy once (3 until the user's nerf, Dec 12), at the start of the Duel (EVENT_STARTUP, as the other "at
    the start of the Duel" relics), and none in the Standby Phases after that; 1000 damage each. Nothing happens while you
    cannot Special Summon it (No Specials Allowed; amplified Shield Breaker's Defense Position ban), so those never roll with
    it (feedback_update.CLASHES)."""
    count = OJAMAGIC_TOKENS * max(1, int(copies))
    damage = 1000 if scale >= 2 else 500
    when = (
        "e:SetCode(EVENT_STARTUP)"
        if scale >= 2
        else "e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCountLimit(1)\ne:SetCondition(function() return Duel.GetTurnPlayer()==0 end)"
    )
    return f"""do local T={OJAMAGIC_TOKEN_AMPLIFIED if scale>=2 else OJAMAGIC_TOKEN}
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) {when}
e:SetOperation(function(e) e:Reset()
 local n=math.min({count},Duel.GetLocationCount(0,LOCATION_MZONE))
 if n<=0 or not Duel.IsPlayerCanSpecialSummonMonster(0,T,0,TYPES_TOKEN,0,1000,2,RACE_BEAST,ATTRIBUTE_LIGHT,POS_FACEUP_DEFENSE) then return end
 for i=1,n do local c=Duel.CreateToken(0,T)
  if Duel.SpecialSummonStep(c,0,0,0,false,false,POS_FACEUP_DEFENSE) then
   local u=Effect.CreateEffect(c) u:SetType(EFFECT_TYPE_SINGLE) u:SetCode(EFFECT_UNRELEASABLE_SUM) u:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) u:SetValue(1) u:SetReset(RESET_EVENT|RESETS_STANDARD) c:RegisterEffect(u,true)
   local l=Effect.CreateEffect(c) l:SetType(EFFECT_TYPE_SINGLE|EFFECT_TYPE_CONTINUOUS) l:SetCode(EVENT_LEAVE_FIELD)
   l:SetOperation(function(e) local h=e:GetHandler() Duel.Damage(h:GetPreviousControler(),{damage},REASON_EFFECT) e:Reset() end) c:RegisterEffect(l,true)
  end
 end
 Duel.SpecialSummonComplete()
end) Duel.RegisterEffect(e,0) end"""


# Battle damage factors per copy: Duelist's Wager, Battle Proficiency and Hollow Chalice raise it by half, Defense
# Proficiency and Retribution Ward halve it. The Exposed curse multiplies the damage you take, Mercy divides yours.
BATTLE_DAMAGE_UP = 1.5
BATTLE_DAMAGE_HALVED = 0.5


def battle_damage_scale(run: Run, scale=1):
    """How much the battle damage each player takes is scaled after damage calculation, by battle_rules, Hollow Chalice
    and the Exposed and Mercy curses: (you take, your opponent takes). Nutrient Z checks the damage before those changes,
    so its condition multiplies by this (Prunk44, Discord 2026-11-09)."""
    # Hollow Chalice's id is cursed_hollow_chalice (a shadow relic); 'hollow_chalice' never matched, so Nutrient Z missed its
    # x1.5 (behaviour flag 061a3450, 2026-11-24: 1400 damage became 2100 and Nutrient Z was never offered).
    from approved_relics import copies

    shield = 0.5 ** copies(run, "cursed_defense_proficiency")
    taken = (
        1.5 ** copies(run, "cursed_duelists_wager")
        * shield
        * 1.5 ** copies(run, "cursed_hollow_chalice")
        * 0.5 ** copies(run, "retribution_ward")
    )  # fused relic (2026-12-11): halves only the battle damage you take
    dealt = (
        1.5
        ** (copies(run, "cursed_duelists_wager") + copies(run, "battle_proficiency"))
        * shield
    )
    curses = run.get("curses", [])
    taken *= (2 if scale >= 2 else 1.5) ** curses.count("exposed")
    dealt /= (3 if scale >= 2 else 2) ** curses.count("mercy")
    # Scorching Strikes replaces the opponent's battle damage before any of these change it (see battle_rules).
    if copies(run, "cursed_scorching_strikes"):
        dealt = 1
    return taken, dealt


def battle_rules(run: Run, relic_hint=lambda key: ""):
    """Lua that scales the battle damage each player takes for the damage relics and curses (see battle_damage_scale); '' if none apply."""
    from approved_relics import copies

    shield = BATTLE_DAMAGE_HALVED ** copies(run, "cursed_defense_proficiency")
    dealt = (
        BATTLE_DAMAGE_UP
        ** (copies(run, "cursed_duelists_wager") + copies(run, "battle_proficiency"))
        * shield
    )
    # itch.io, 2026-12-07: Scorching Strikes + Defense Proficiency left the opponent 1/4 of the damage. Scorching Strikes
    # replaces the battle damage your opponent would take, so they take effect damage, never battle damage: effects that
    # change "battle damage your opponent takes" (Defense Proficiency, Battle Proficiency, Duelist's Wager, the Mercy curse)
    # never apply to it; effects on effect damage (Burn Proficiency, Damage Echo, ...) do. Only its own halving applies,
    # whatever order the relics were bought in.
    if copies(run, "cursed_scorching_strikes"):
        dealt = 1
    taken = (
        BATTLE_DAMAGE_UP ** copies(run, "cursed_duelists_wager")
        * shield
        * BATTLE_DAMAGE_HALVED ** copies(run, "retribution_ward")
    )
    if dealt == 1 and taken == 1:
        return ""
    # Defense Proficiency halves every hit, so its icon popping up each time got annoying (the user, 2026-12-13): it is
    # treated as an always-active relic and never shows its icon here. Its damage halving is unchanged.
    quiet = {"cursed_defense_proficiency"}

    def shown(*keys):
        return "".join(
            relic_hint(key) for key in keys if copies(run, key) and key not in quiet
        )

    return event(
        "EVENT_PRE_BATTLE_DAMAGE",
        f"if Duel.GetBattleDamage(ep)>0 then if ep==0 then {shown('cursed_duelists_wager', 'cursed_defense_proficiency', 'retribution_ward')}else {'' if dealt == 1 else shown('cursed_duelists_wager', 'battle_proficiency', 'cursed_defense_proficiency')}end end Duel.ChangeBattleDamage(ep,math.floor(Duel.GetBattleDamage(ep)*(ep==0 and {taken} or {dealt})))",
    )
