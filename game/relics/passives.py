"""Generate real core field effects for the run's artifacts and boss curses.

script(run) builds the Lua text that campaign_expansion appends to a solo duel's setup (draft_relics.py uses
multiplayer_script for each human seat). It turns the run's relics, curses, Challenge Level rules, Name
Changer picks and mod code into global effects registered for player 0, the player who owns them. The
first lines are comments the client reads (SHADOW_RUN_RNG, SHADOW_RUN_AI). Hint messages in the Lua (Duel.Hint with
HINT_MESSAGE and big numbers) are how the script tells the client what just happened; passives' feedback() adds the
relic ones (1800000000 + the relic's index in ART_INFO says which relic acted).
"""

from artifact_effects import effect as expanded_effect
from content import ART_INFO
from game_types import Run

# Relic filter text (content.ART_INFO[key]['filter']) -> EDOPro race constants. Warrior and Beast also include
# Beast-Warrior in script() below.
# Hint numbers for the client (duel.js): one of these plus the relic's index in ART_INFO says which relic it is about.
RELIC_HINT = 1800000000  # the relic acted
AMPLIFIED_LEVEL = 2  # Challenge Level from which curses are amplified
TOON_SETCODE = 0x62  # the "Toon" archetype
MIRROR_RELICS = 2  # relics Relic Mirror gives the opponent
AMPLIFIED_MIRROR_RELICS = 4  # the same when amplified (duplicates counting)
RACES = {
    "Warrior": "RACE_WARRIOR",
    "Spellcaster": "RACE_SPELLCASTER",
    "Dragon": "RACE_DRAGON",
    "Winged Beast": "RACE_WINGEDBEAST",
    "Machine": "RACE_MACHINE",
    "Aqua": "RACE_AQUA",
    "Aqua/Fish": "RACE_AQUA|RACE_FISH",
    "Aqua/Fish/Sea Serpent": "RACE_AQUA|RACE_FISH|RACE_SEASERPENT",
    "Insect/Plant": "RACE_INSECT|RACE_PLANT",
    "Pyro/Thunder": "RACE_PYRO|RACE_THUNDER",
    "Dinosaur": "RACE_DINOSAUR",
    "Reptile": "RACE_REPTILE",
    "Dinosaur/Reptile": "RACE_DINOSAUR|RACE_REPTILE",
    "Divine-Beast": "RACE_DIVINE",
    "Insect": "RACE_INSECT",
    "Zombie": "RACE_ZOMBIE",
    "Fairy": "RACE_FAIRY",
    "Beast": "RACE_BEAST",
    "Fiend": "RACE_FIEND",
    "Rock": "RACE_ROCK",
}


def _copycat_stats(run: Run):
    # Copycat Mirror (relics_dec10_b) runs the relic it copies as well (script() below); the CPU's stat forecasts see it too,
    # as Magic Mirror's copy (CPU sees the new relics, Dec 12).
    copy = run.get("mirror_copy")
    owned = run.get("artifacts", [])
    if (
        "copycat_mirror" not in owned
        or "magic_mirror" in owned
        or copy not in ART_INFO
        or copy in ("magic_mirror", "copycat_mirror")
    ):
        return []
    return [dict(ART_INFO[copy], key="copycat_mirror")]


def ai_modifiers(run: Run):
    """The run's rule numbers for the client, written into the script's SHADOW_RUN_AI line (duel.js reads it for its
    stat forecasts and relic cues). Index 0 of each pair is the player's side, 1 the opponent's.
    """
    from approved_relics import duel_run

    run = duel_run(run)
    from approved_relics import has
    from endless import LOOP
    from feedback_update import opponent_relic

    enemy = opponent_relic(run)
    from approved_relics import mirror_view

    rivals = ([enemy] if enemy else []) + mirror_view(run)["artifacts"]
    # nameChanges: Name Changer's archetypes per side, for the client's stat forecasts (flag Dec 7, a9b1a82b74).
    return {
        "relicFeedback": list(ART_INFO),
        "ritualScar": run.get("ritual_scar_count", 0),
        "expertOpponent": bool(run.get("encore_active") or run.get("secret_challenge")),
        "firstPlayer": run.get("first_player", 0),
        "statRelics": [
            [
                dict(info, key=key)
                for key in run.get("artifacts", [])
                for info in [
                    ART_INFO.get(
                        run.get("mirror_copy") if key == "magic_mirror" else key, {}
                    )
                ]
            ]
            + _copycat_stats(run),
            [dict(ART_INFO[key], key=key) for key in rivals],
        ],
        "activeRelics": [
            run.get("artifacts", [])
            + ([run["mirror_copy"]] if run.get("mirror_copy") else []),
            rivals,
        ],
        "activeCurses": list(run.get("curses", [])),
        "nameChanges": [
            [
                int(setcode)
                for setcode in run.get("name_changes", [])[
                    : run.get("artifacts", []).count("name_changer")
                ]
            ],
            [],
        ],
        "challengeLevel": run.get("challenge_level", 0),
        "spellTrapZones": 3 if has(run, "cursed_narrow_gate") else 5,
        "enemyAttack": (
            300
            if has(run, "cursed_champions_burden")
            and __import__("run_timeline").is_boss(run)
            else 0
        )
        + int(run.get("loop", 0)) * LOOP["attack"]
        + (
            200
            * (2 if run.get("challenge_level", 0) >= AMPLIFIED_LEVEL else 1)
            * run.get("curses", []).count("enemy_power")
        ),
    }


# Each relic's Lua in the last script, tagged (relic_stats.relic_lua reads one relic's this way).
RELIC_LUA = {}


def script(run: Run, telemetry: bool = True):
    """The Lua for the run's duel as player 0. telemetry=False leaves out the extra hint reporting (used for the
    comparison in acts_in_duel and for multiplayer seats, which add their own)."""
    from approved_relics import duel_run

    run = duel_run(run)
    import json

    lines = [
        "-- SHADOW_RUN_RNG 2",
        "if Duel.EnableRogueAntiStreak then Duel.EnableRogueAntiStreak() end",
        "-- Persistent run effects. Registered with the core, not UI-only bonuses.",
        "-- SHADOW_RUN_AI " + json.dumps(ai_modifiers(run)),
    ]
    recovery = run.get("curses", []).count("no_recovery")
    if recovery:
        factor = (
            0 if run.get("challenge_level", 0) >= AMPLIFIED_LEVEL else 0.5**recovery
        )
        lines.append(
            f"""do local recover=Duel.Recover
Duel.Recover=function(p,val,...) if p==0 then val=math.floor(val*{factor}) if val<=0 then return 0 end end return recover(p,val,...) end end"""
        )
    if run.get("first_player") == 1:
        lines.append(
            "-- Coin toss: opponent starts\nDuel.SkipPhase(0,PHASE_DRAW,RESET_PHASE+PHASE_END,1)\nDuel.SkipPhase(0,PHASE_STANDBY,RESET_PHASE+PHASE_END,1)\nDuel.SkipPhase(0,PHASE_END,RESET_PHASE+PHASE_END,1)\nDuel.SkipPhase(0,PHASE_MAIN1,RESET_PHASE+PHASE_END,1)\nDuel.SkipPhase(1,PHASE_BATTLE,RESET_PHASE+PHASE_END,1)"
        )
    # The next two blocks report what happened as hint numbers. First block: damage to player 0 sends 1100000000 (battle)
    # or 1000000000 (effect) + the original code of the card that dealt it, then 1200000000 + the amount; each resolving
    # chain link sends 1300000000 + its card's original code, and a finished chain plain 1300000000. Second block:
    # 1400000000+n and 1500000000+n are n of the opponent's cards destroyed by battle / otherwise, 1700000000+n your
    # Tribute Summons, 1600000000+n cards banished.
    if telemetry:
        lines.append(
            "\n-- Compact private telemetry, consumed by both clients instead of shown as hints.\n-- Card codes go in CODE_HINT + group*10^10 (duel.js): Mod Maker and randomized codes have 9 digits.\ndo\n local CODE_HINT=4400000000000\n local d=Effect.GlobalEffect()\n d:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) d:SetCode(EVENT_DAMAGE)\n d:SetOperation(function(e,tp,eg,ep,ev,re,r,rp)\n  if ep~=0 then return end\n  local battle=e:GetCode()==EVENT_PRE_BATTLE_DAMAGE or (r&REASON_BATTLE)~=0\n  local c=re and re:GetHandler() or nil\n  if battle then\n   local a=Duel.GetAttacker() local t=Duel.GetAttackTarget()\n   c=(a and a:IsControler(1)) and a or t\n  end\n  Duel.Hint(HINT_MESSAGE,0,CODE_HINT+(battle and 11 or 10)*10000000000+(c and c:GetOriginalCode() or 0))\n  Duel.Hint(HINT_MESSAGE,0,1200000000+ev)\n end)\n Duel.RegisterEffect(d,0)\n local bd=d:Clone() bd:SetCode(EVENT_PRE_BATTLE_DAMAGE) Duel.RegisterEffect(bd,0)\n local ch=Effect.GlobalEffect()\n ch:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) ch:SetCode(EVENT_CHAIN_SOLVING)\n ch:SetOperation(function(e,tp,eg,ep,ev)\n  local ce=Duel.GetChainInfo(ev,CHAININFO_TRIGGERING_EFFECT)\n  local c=ce and ce:GetHandler()\n  Duel.Hint(HINT_MESSAGE,0,CODE_HINT+130000000000+(c and c:GetOriginalCode() or 0))\n end)\n Duel.RegisterEffect(ch,0)\n local en=Effect.GlobalEffect()\n en:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) en:SetCode(EVENT_CHAIN_END)\n en:SetOperation(function() Duel.Hint(HINT_MESSAGE,0,CODE_HINT+130000000000) end)\n Duel.RegisterEffect(en,0)\nend\n"
        )
    if telemetry:
        lines.append("""do
 local d=Effect.GlobalEffect() d:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) d:SetCode(EVENT_DESTROYED)
 d:SetOperation(function(e,tp,eg)
  local function enemy(c) return c:IsPreviousControler(1) and c:IsPreviousLocation(LOCATION_ONFIELD) end
  local b=eg:FilterCount(function(c) return enemy(c) and c:IsReason(REASON_BATTLE) end,nil)
  local n=eg:FilterCount(function(c) return enemy(c) and not c:IsReason(REASON_BATTLE) end,nil)
  if b>0 then Duel.Hint(HINT_MESSAGE,0,1400000000+b) end
  if n>0 then Duel.Hint(HINT_MESSAGE,0,1500000000+n) end
 end) Duel.RegisterEffect(d,0)
 local t=Effect.GlobalEffect() t:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) t:SetCode(EVENT_SUMMON_SUCCESS)
 t:SetOperation(function(e,tp,eg) local n=eg:FilterCount(function(c) return c:IsControler(0) and c:IsSummonType(SUMMON_TYPE_TRIBUTE) end,nil) if n>0 then Duel.Hint(HINT_MESSAGE,0,1700000000+n) end end) Duel.RegisterEffect(t,0)
 local r=Effect.GlobalEffect() r:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) r:SetCode(EVENT_REMOVE)
 r:SetOperation(function(e,tp,eg) if #eg>0 then Duel.Hint(HINT_MESSAGE,0,1600000000+#eg) end end) Duel.RegisterEffect(r,0)
end""")
    from approved_relic_effects import (
        battle_rules,
        effect_reverser,
        hand_limit_value,
        hand_limiter,
        miller,
        no_specials,
        ominous_clock,
        relic_hand_limit,
        relic_hand_limit_change,
        shield_breaker,
    )
    from approved_relics import has

    relic_hint = lambda key: (
        f"Duel.Hint(HINT_MESSAGE,0,{RELIC_HINT + list(ART_INFO).index(key)}) "
    )
    # Faulty Printer misprints. The core applies Type/Attribute changes in registration order, so a misprint's own
    # Type and Attribute go in before every relic: Genetic Override, Attribute Mutation and the like still add to it
    # (flag 5401ea29, 2026-11-29: a misprinted Blue-Eyes Ultimate Dragon kept one Type and Attribute). Relic Mirror's copy
    # (mirror_only) is the opponent's side, so the player's misprints stay out of it.
    misprints = [] if run.get("mirror_only") else run.get("duel_modifications", [])
    for misprint in misprints:
        race, attribute = int(misprint.get("race", 0)), int(
            misprint.get("attribute", 0)
        )
        if race > 0 or attribute > 0:
            lines.append(
                f"""do local c=Duel.GetFieldCard(0,LOCATION_{misprint["location"]},{int(misprint["sequence"])}) if c then
local r=Effect.CreateEffect(c) r:SetType(EFFECT_TYPE_SINGLE) r:SetProperty(EFFECT_FLAG_CANNOT_DISABLE|EFFECT_FLAG_UNCOPYABLE) r:SetCode(EFFECT_CHANGE_RACE) r:SetValue({race}) if {race}>0 then c:RegisterEffect(r) end
local t=r:Clone() t:SetCode(EFFECT_CHANGE_ATTRIBUTE) t:SetValue({attribute}) if {attribute}>0 then c:RegisterEffect(t) end end end"""
            )
    lines.append(battle_rules(run, relic_hint))
    lines.append(ominous_clock(run, relic_hint("cursed_ominous_clock")))
    events = {}
    surgery = []
    current_relic = (
        None  # key of the relic whose Lua is being added, so feedback() can tag it
    )

    def feedback(text: str):
        # Adds the hint calls that let the client show which relic acted (see the module docstring).
        if current_relic is None:
            return text
        import re

        hint = f"Duel.Hint(HINT_MESSAGE,0,{RELIC_HINT + list(ART_INFO).index(current_relic)}) "
        text = text.replace("--[[relic-hint]]", hint)
        # A prompt of the relic's own: the client shows the relic's art first (visual only).
        text = text.replace(
            "--[[relic-ask]]",
            f"Duel.Hint(HINT_MESSAGE,0,{1850000000 + list(ART_INFO).index(current_relic)}) ",
        )
        # Every other prompt of the relic gets a name-only hint, so the client's prompt names the relic (duel.js
        # trackPromptRelic; Discord, Deds, 2026-11-21). Prompts follow a selection hint or are a yes/no in an if.
        label = f"Duel.Hint(HINT_MESSAGE,0,{1860000000 + list(ART_INFO).index(current_relic)}) "
        text = re.sub(
            r"(?<!"
            + re.escape(label)
            + r")(?:Duel\.Hint\(HINT_SELECTMSG,0,|(?<![\w.])if (?:not )?Duel\.Select(?:YesNo|EffectYesNo|Option)\(0,|(?<![\w.])local [\w,]+=Duel\.(?:AnnounceCoin|AnnounceNumber|SelectOption)\(0\b)",
            lambda m: label + m.group(0),
            text,
        )
        # An effect the relic gives a card carries the relic's key next to its description (a Lua comment), so the client's
        # effect chooser names the relic that gave it, never the card or a relic that only mentions the card (user,
        # 2026-12-14: Living Monolith's face-down effect showed as the monster's own, with the monster's text).
        text = re.sub(
            r"SetDescription\((\d+|aux\.Stringid\(\d+,\d+\))\)(?! --\[\[grant:)",
            lambda m: f"{m.group(0)} --[[grant:{current_relic}]]",
            text,
        )
        text = re.sub(
            r"(?<!return )Duel\.(Draw|Recover|Damage|NegateEffect|SendtoHand|SetLP|PayLPCost|SpecialSummonComplete)\(",
            lambda m: hint + m.group(0),
            text,
        )

        # These are often used as values, where a statement can't go: only mark the ones that stand alone.
        def alone(m):
            before = text[: m.start()].rstrip()
            return (
                m.group(0)
                if re.search(r"(=|\(|,|\bif|\band|\bor|\bnot|\breturn)$", before)
                else hint + m.group(0)
            )

        text = re.sub(
            r"Duel\.(SpecialSummon|DiscardDeck|ChangePosition)\(", alone, text
        )
        return text

    def stat(code, value, condition="true", enemy: bool = False) -> None:
        # A field effect changing every monster of yours (or the opponent's) for which the Lua `condition` on c holds.
        lines.append(f"""do local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD)
e:SetCode({code})
e:SetTargetRange({"0,LOCATION_MZONE" if enemy else "LOCATION_MZONE,0"})
e:SetTarget(function(e,c) return {condition} end)
e:SetValue({value})
Duel.RegisterEffect(e,0) end""")

    def event(code, operation) -> None:
        # Collects operations to run on a turn-start/end event of your turn; they are written out together after the loop.
        events.setdefault(code, []).append(feedback(operation))

    # Copycat Mirror (relics_dec10_b): its own effect, then once more as the relic it copies (Magic Mirror's copy field;
    # with Magic Mirror also owned, that relic already runs the copy).
    owned = list(run["artifacts"])
    copycat_copy = len(owned)
    undying_copies = 0
    if "copycat_mirror" in owned and "magic_mirror" not in owned:
        owned.append("copycat_mirror")
    segments = []
    RELIC_LUA.clear()  # (relic key, first line): each relic's Lua is wrapped for the stat tags below
    for pos, key in enumerate(owned):
        current_relic = key
        line_start = len(lines)
        segments.append((key, line_start))
        info = ART_INFO[key]
        if key == "magic_mirror" or pos == copycat_copy:
            copy = run.get("mirror_copy")
            if (
                not copy
                or copy not in ART_INFO
                or copy in ("magic_mirror", "copycat_mirror")
            ):
                continue
            info = ART_INFO[copy]
        kind = info["effect"]
        amount = info["amount"]
        filter = info["filter"]
        condition = "true"
        params = info.get("parameters", {})
        # Code a mod added to a game relic (mod_hooks.py: a changed relic's relics/<key>.lua or blocks), beside its own effect.
        import mod_hooks

        if mod_hooks.EXTRA_RELIC_LUA.get(key) and pos != copycat_copy:
            lines.append(mod_hooks.relic_block(key, mod_hooks.EXTRA_RELIC_LUA[key]))
        if kind == "attribute":
            surgery.append(filter)
            continue
        if filter in RACES:
            condition = f"c:IsRace({RACES[filter] + ('|RACE_BEASTWARRIOR' if filter in ('Warrior', 'Beast') else '')})"
        elif filter:
            condition = f"c:IsAttribute(ATTRIBUTE_{filter})"
        expanded = expanded_effect(
            kind, amount, filter
        )  # None when the kind is one of the plain ones handled below
        # The core uses the last hand limit registered, so both relics write the combined limit.
        if kind in ("approved_ritual_scar", "fused_grand_ritual_altar"):
            expanded = expanded.replace(
                "RITUAL_SCAR_COUNT", str(run.get("ritual_scar_count", 0))
            )
        # Set It Up's chosen cards (relics_dec9b.set_it_up).
        if kind == "approved_set_it_up":
            expanded = expanded.replace(
                "SET_IT_UP_CODES",
                ",".join(str(int(c)) for c in run.get("set_it_up_cards", [])),
            )
        # Undying Legion: the first copy halves LP gains once per copy (UNDYING_LEGION_TOTAL is filled in below), later copies add nothing.
        if kind == "fused_undying_legion":
            undying_copies += 1
            expanded = expanded.replace(
                "UNDYING_LEGION_HALVINGS",
                "UNDYING_LEGION_TOTAL" if undying_copies == 1 else "0",
            )
        # Hand-size relics write their number as e:SetValue(n); it is replaced by the limit combined over all owned ones.
        limit_marker = {
            "approved_empty_hand_pact": 4,
            "approved_starving_library": 3,
            "approved_crowded_crypt": 2,
            "approved_deep_pockets": 9,
            "fused_endless_archive": 8,
            "fused_mass_grave": 4,
        }.get(kind)
        if limit_marker:
            expanded = expanded.replace(
                f"e:SetValue({limit_marker})",
                f"e:SetValue({hand_limit_value(relic_hand_limit(run),relic_hand_limit_change(run))})",
            )
        if expanded is not None:
            lines.append(feedback(expanded))
            continue
        if kind == "echo":
            # flag Dec 8 (67bb5a56): a Token cannot be added to the hand, so the opponent's Scapegoat spent Echo Glass on a Sheep
            # Token that never arrived. Tokens are skipped; the relic waits for the first real Level 4 or lower monster.
            lines.append(
                """do local used=false local function echo(c) return c:IsControler(1) and c:IsFaceup() and c:IsLevelBelow(4) and not c:IsType(TYPE_TOKEN) end local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_SUMMON_SUCCESS)
e:SetCondition(function(e,tp,eg) return not used and eg:IsExists(echo,1,nil) end)
e:SetOperation(function(e,tp,eg) local g=eg:Filter(echo,nil) local c=g:GetFirst() if c then used=true local token=Duel.CreateToken(0,c:GetOriginalCode()) Duel.SendtoHand(token,0,REASON_EFFECT) end end)
Duel.RegisterEffect(e,0) local special=e:Clone() special:SetCode(EVENT_SPSUMMON_SUCCESS) Duel.RegisterEffect(special,0) local flip=e:Clone() flip:SetCode(EVENT_FLIP_SUMMON_SUCCESS) Duel.RegisterEffect(flip,0) end"""
            )
        elif kind == "atk":
            # Magician Staff: "Dark Magician" monsters (approved_relic_effects.DARK_MAGICIANS) gain a second bonus.
            if params.get("dark_magician"):
                # Name Changer's "Dark Magician" pick counts too (Septarium, Discord 2026-11-26), as for the other Dark Magician relics.
                from approved_relic_effects import DARK_MAGICIAN_SET, DARK_MAGICIANS

                magician = (
                    "(c:IsCode("
                    + ",".join(map(str, DARK_MAGICIANS))
                    + ") or c:IsSetCard("
                    + DARK_MAGICIAN_SET
                    + "))"
                )
                # Discord Dec 9 (TimeLord): "Dark Magician" monsters of any Type get the first bonus too, so a Warrior one
                # (Dark Magician Knight, a Name Changer pick) gains both, as the text says.
                stat("EFFECT_UPDATE_ATTACK", amount, f"({condition}) or {magician}")
                stat("EFFECT_UPDATE_ATTACK", int(params["dark_magician"]), magician)
            else:
                stat("EFFECT_UPDATE_ATTACK", amount, condition)
        elif kind == "def":
            stat("EFFECT_UPDATE_DEFENSE", amount)
        elif kind == "both":
            stat("EFFECT_UPDATE_ATTACK", amount, condition)
            stat("EFFECT_UPDATE_DEFENSE", amount, condition)
        elif kind == "normal":
            stat("EFFECT_UPDATE_ATTACK", amount, "c:IsType(TYPE_NORMAL)")
        elif kind == "tribute":
            stat("EFFECT_UPDATE_ATTACK", amount, "c:IsLevelAbove(5)")
        elif kind == "small":
            stat("EFFECT_UPDATE_ATTACK", amount, "c:IsLevelBelow(3)")
        elif kind == "pierce":
            stat("EFFECT_PIERCE", 1)
        elif kind == "empty_hand":
            stat(
                "EFFECT_UPDATE_ATTACK",
                amount,
                "Duel.GetFieldGroupCount(0,LOCATION_HAND,0)==0",
            )
        elif kind == "solo":
            stat(
                "EFFECT_UPDATE_ATTACK",
                amount,
                "Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)==1",
            )
        elif kind == "diversity":
            stat(
                "EFFECT_UPDATE_ATTACK",
                f"function(e,c) local races={{}} local g=Duel.GetMatchingGroup(Card.IsFaceup,0,LOCATION_MZONE,0,nil) for m in g:Iter() do races[m:GetRace()]=true end local n=0 for _ in pairs(races) do n=n+1 end return math.min({params.get('cap', 500)},n*{amount}) end",
            )
        elif kind == "normal_grave":
            stat(
                "EFFECT_UPDATE_ATTACK",
                f"function(e,c) return math.min({params.get('cap', 600)},{amount}*Duel.GetMatchingGroupCount(function(m) return m:IsType(TYPE_MONSTER) and m:IsType(TYPE_NORMAL) end,0,LOCATION_GRAVE,0,nil)) end",
            )
        elif kind == "eclipse":
            condition = "Duel.IsExistingMatchingCard(function(m) return m:IsMonster() and m:IsAttribute(ATTRIBUTE_LIGHT) end,0,LOCATION_GRAVE,0,1,nil) and Duel.IsExistingMatchingCard(function(m) return m:IsMonster() and m:IsAttribute(ATTRIBUTE_DARK) end,0,LOCATION_GRAVE,0,1,nil)"
            stat("EFFECT_UPDATE_ATTACK", amount, condition)
            stat("EFFECT_UPDATE_DEFENSE", amount, condition)
        elif kind == "dial":
            stat("EFFECT_UPDATE_ATTACK", amount, "Duel.GetTurnPlayer()==0")
            stat(
                "EFFECT_UPDATE_DEFENSE",
                params.get("defense", 600),
                "Duel.GetTurnPlayer()==1",
            )
        elif kind == "underdog":
            stat(
                "EFFECT_UPDATE_ATTACK",
                amount,
                "Duel.GetLP(0)<Duel.GetLP(1) and Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)<Duel.GetFieldGroupCount(0,0,LOCATION_MZONE)",
            )
        elif kind == "empty_draw":
            event(
                "EVENT_PHASE|PHASE_END",
                f"if Duel.GetFieldGroupCount(0,LOCATION_HAND,0)==0 then Duel.Draw(0,{int(amount)},REASON_EFFECT) end",
            )
        elif kind == "standby":
            event(
                "EVENT_PHASE|PHASE_STANDBY", f"Duel.Recover(0,{amount},REASON_EFFECT)"
            )
        elif kind == "burn":
            event("EVENT_PHASE|PHASE_END", f"Duel.Damage(1,{amount},REASON_EFFECT)")
        elif kind == "reduce":
            lines.append(f"""do local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CHANGE_DAMAGE)
e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0)
e:SetValue(function(e,re,val,r) if (r&REASON_EFFECT)~=0 then return math.max(0,val-{amount}) end return val end)
Duel.RegisterEffect(e,0) end""")
        elif kind in ("trap_negate", "spell_negate"):
            target = "TRAP" if kind == "trap_negate" else "SPELL"
            lines.append(
                f"""do local d=Effect.GlobalEffect() d:SetType(EFFECT_TYPE_FIELD) d:SetCode(EFFECT_DISABLE) d:SetTargetRange(LOCATION_ONFIELD,LOCATION_ONFIELD) d:SetTarget(function(e,c) return c:IsType(TYPE_{target}) end) Duel.RegisterEffect(d,0) local e=d:Clone() e:SetCode(EFFECT_DISABLE_EFFECT) Duel.RegisterEffect(e,0) end"""
            )
            lines.append(f"""do local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_CHAIN_SOLVING)
e:SetCondition(function(e,tp,eg,ep,ev,re) return re:IsActiveType(TYPE_{target}) end)
e:SetOperation(function(e,tp,eg,ep,ev,re) Duel.NegateEffect(ev) end)
Duel.RegisterEffect(e,0) end""")
        # A mod relic's own Lua (relics/<key>.lua in a trusted mod, mod_hooks.py), written for the owner as player 0, with
        # Relic.Flash() / Relic.Show() for its activation (mod_hooks.relic_block). Magic Mirror runs the copied relic's code.
        # Pure Chaos (pure_chaos.py): this run's rolled effect, written from relic blocks; relic_block credits its ATK/DEF.
        # No effect yet (Draft and other runs with no rolled one): nothing at all, so it is no duel relic there.
        elif kind == "pure_chaos":
            import pure_chaos

            code = pure_chaos.lua(run)
            if code:
                lines.append(mod_hooks.relic_block(key, code))
        elif kind == "mod_lua":
            import mod_hooks

            lines.append(
                mod_hooks.relic_block(
                    key, mod_hooks.relic_lua(copy if info is not ART_INFO[key] else key)
                )
            )
        # Once per Duel, LP that reach 0 become `amount` instead. Hint 900000001 tells the client it happened (duel.js
        # records a relic_used event, which campaign_expansion counts as the save).
        elif kind == "phoenix":
            lines.append(f"""do local used=false local shield=Effect.GlobalEffect()
shield:SetType(EFFECT_TYPE_FIELD) shield:SetCode(EFFECT_CANNOT_LOSE_LP) shield:SetProperty(EFFECT_FLAG_PLAYER_TARGET) shield:SetTargetRange(1,0) shield:SetCondition(function() return not used end) Duel.RegisterEffect(shield,0)
local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_ADJUST)
e:SetOperation(function() if not used and Duel.GetLP(0)<=0 then Duel.SetLP(0,{int(amount)}) used=true {("Duel.Hint(HINT_MESSAGE,0,900000001) " if telemetry else "")}end end)
Duel.RegisterEffect(e,0) end""")
        for pos in range(line_start, len(lines)):
            lines[pos] = feedback(lines[pos])
    # Every effect a relic's Lua creates is tagged with the relic's key (mod_hooks.STAT_TAGS), as mod relics' were since Dec 14,
    # so the monster window credits any relic's ATK/DEF/Level changes as the core applies them (engine.js relicStats), with
    # no list per relic (user, Dec 22). Same lines: the tag opens on the relic's first line and closes on its last.
    ends = [start for _, start in segments[1:]] + [len(lines)]
    import mod_hooks

    for (key, start), end in zip(segments, ends):
        if any(lines[i].strip() for i in range(start, end)):
            lines[start] = (
                f'{mod_hooks.STAT_TAGS}do local Effect=ShadowRelicEffect("{key}") '
                + lines[start]
            )
            lines[end - 1] += "\nend"
            RELIC_LUA[key] = "\n".join(lines[start:end])
    # With Berserker's Pact Scapegoat Pasture's Sheep Token comes in Attack Position
    # (user, 2026-12-12). Decided here, per player, since both players' scripts share one Lua state.
    if "cursed_berserkers_pact" in owned and "scapegoat_pasture" in owned:
        sheep = "Duel.SpecialSummon(Duel.CreateToken(0,73915052),0,0,0,false,false,POS_FACEUP_DEFENSE)"
        lines = [
            l.replace(sheep, sheep.replace("POS_FACEUP_DEFENSE", "POS_FACEUP_ATTACK"))
            for l in lines
        ]
    current_relic = None
    if misprints:
        lines.append("do local misprinted={} local previous={{},{}}")
    for misprint in misprints:
        lines.append(
            f"""do local c=Duel.GetFieldCard(0,LOCATION_{misprint["location"]},{int(misprint["sequence"])}) if c then misprinted[c]={{{int(misprint["atk"])},{int(misprint["defense"])}}}
local a=Effect.CreateEffect(c) a:SetType(EFFECT_TYPE_SINGLE) a:SetCode(EFFECT_SET_BASE_ATTACK) a:SetProperty(EFFECT_FLAG_CANNOT_DISABLE|EFFECT_FLAG_UNCOPYABLE) a:SetValue({int(misprint["atk"])}) c:RegisterEffect(a)
local d=a:Clone() d:SetCode(EFFECT_SET_BASE_DEFENSE) d:SetValue({int(misprint["defense"])}) c:RegisterEffect(d) end end"""
        )
    if misprints:
        lines.append("""
local tracker=Effect.GlobalEffect()
tracker:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) tracker:SetCode(EVENT_ADJUST)
tracker:SetOperation(function()
 for p=0,1 do
  local count=Duel.GetFieldGroupCount(p,LOCATION_HAND,0)
  local old=previous[p+1] local current={}
  for i=0,math.max(count,#old)-1 do
   local c=Duel.GetFieldCard(p,LOCATION_HAND,i)
   local stats=c~=nil and misprinted[c]
   local marked=stats and (2100000000000+i*10000000000+stats[1]*100000+stats[2]) or false
   current[i+1]=marked
   if marked~=(old[i+1] or false) then
    Duel.Hint(HINT_MESSAGE,p,1950000000+i*2+(marked and 1 or 0))
    if marked then Duel.Hint(HINT_MESSAGE,p,marked) end
   end
  end
  previous[p+1]=current
 end
end)
Duel.RegisterEffect(tracker,0)
end
""")
    from feedback_update import type_script

    lines.append(type_script(run))
    # Name Changer: every monster you own, wherever it is (hand, Deck, Extra Deck, GY, banished, field).
    for setcode in run.get("name_changes", [])[
        : run.get("artifacts", []).count("name_changer")
    ]:
        lines.append(
            f"do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_ADD_SETCODE) e:SetTargetRange(LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsMonster() end) e:SetValue({int(setcode)}) Duel.RegisterEffect(e,0) end"
        )
        # "Toon" also makes them Toon monsters, so Toon relics and cards that need a Toon monster treat them as one
        # (Badaaron, 2026-11-26: they were "Toon" by name only, unlike real Toon monsters).
        if int(setcode) == TOON_SETCODE:
            lines.append(
                "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_ADD_TYPE) e:SetTargetRange(LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsMonster() end) e:SetValue(TYPE_TOON) Duel.RegisterEffect(e,0) end"
            )
    from choice_relics import weight_script

    lines.append(weight_script(run))
    # One combined Surgery effect, after card modifications so it also overrides a modified attribute.
    if surgery:
        lines.append(expanded_effect("attribute", 0, "|".join(dict.fromkeys(surgery))))
    # Relic Mirror's copy (mirror_view) carries only the copied relics: the opponent's own bonuses are already in the
    # main script, and the side swap would hand them to the player (muto, 2026-11-05).
    if run.get("loop", 0) and not run.get("mirror_only"):
        from endless import LOOP

        stat("EFFECT_UPDATE_ATTACK", run["loop"] * LOOP["attack"], enemy=True)
        stat("EFFECT_UPDATE_DEFENSE", run["loop"] * LOOP["defense"], enemy=True)
    scale = 2 if run.get("challenge_level", 0) >= AMPLIFIED_LEVEL else 1
    from feedback_update import opponent_script

    if not run.get("mirror_only"):
        lines.append(opponent_script(run))
    # Curses from mods (mod_hooks.curses_loaded): their blocks' or trusted Lua, for the player (0).
    import mod_hooks

    lines += mod_hooks.curse_lua(run)
    for curse in run.get("curses", []):
        if curse == "frailty":
            stat("EFFECT_UPDATE_ATTACK", -200 * scale)
        elif curse == "enemy_power":
            stat("EFFECT_UPDATE_ATTACK", 200 * scale, enemy=True)
        elif curse == "hunger":
            stat("EFFECT_UPDATE_DEFENSE", -300 * scale)
        elif curse == "tax":
            event(
                "EVENT_PHASE|PHASE_END",
                f"Duel.Damage(0,{500 if scale >= 2 else 200},REASON_EFFECT)",
            )
        elif curse == "brittle":
            stat("EFFECT_UPDATE_ATTACK", -100 * scale)
            stat("EFFECT_UPDATE_DEFENSE", -200 * scale)
        # Spell, Trap and Monster Jammer: paid as the card activates, so a card you cannot afford cannot be activated.
        jammed = {
            "spell_jammer": "te:IsHasType(EFFECT_TYPE_ACTIVATE) and te:IsActiveType(TYPE_SPELL)",
            "trap_jammer": "te:IsHasType(EFFECT_TYPE_ACTIVATE) and te:IsActiveType(TYPE_TRAP)",
            "monster_jammer": "te:IsActiveType(TYPE_MONSTER)",
        }.get(curse)
        if jammed:
            lines.append(
                f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_ACTIVATE_COST) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0)
e:SetTarget(function(e,te,tp) return {jammed} end) e:SetCost(function(e,te,tp) return Duel.CheckLPCost(tp,{300 * scale}) end) e:SetOperation(function(e,tp) Duel.PayLPCost(tp,{300 * scale}) end) Duel.RegisterEffect(e,0) end"""
            )
        # Rain of Mercy: the opponent heals at the start of each of their Standby Phases.
        # flag Nov 30: an opponent already at 0 LP (Ominous Clock + Static Coil in the same Standby) is not healed back.
        if curse == "rain_of_mercy":
            lines.append(
                f"do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCountLimit(1) e:SetCondition(function() return Duel.GetTurnPlayer()==1 end) e:SetOperation(function() if Duel.GetLP(1)>0 then Duel.Recover(1,{400 * scale},REASON_EFFECT) end end) Duel.RegisterEffect(e,0) end"
            )
        if curse == "mirror_stats":
            target_range = (
                "LOCATION_MZONE,0" if scale >= 2 else "LOCATION_MZONE,LOCATION_MZONE"
            )
            lines.append(
                f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SWAP_BASE_AD) e:SetTargetRange({target_range}) Duel.RegisterEffect(e,0) end"""
            )
    # HALF_DAMAGE is a non-stacking engine flag. Apply the combined divisor once.
    mercy = run.get("curses", []).count("mercy")
    if mercy:
        divisor = (3 if scale == 2 else 2) ** mercy
        lines.append(f"""do local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PRE_BATTLE_DAMAGE)
e:SetCondition(function(e,tp,eg,ep) return ep==1 end)
e:SetOperation(function(e,tp,eg,ep) Duel.ChangeBattleDamage(ep,math.floor(Duel.GetBattleDamage(ep)/{divisor})) end)
Duel.RegisterEffect(e,0) end""")
    vests = run.get("curses", []).count("fireproof_vest")
    if vests:
        factor = 0 if scale >= 2 else 0.5**vests
        lines.append(
            f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CHANGE_DAMAGE) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(0,1) e:SetValue(function(e,re,val,r) if (r&REASON_EFFECT)~=0 then return math.floor(val*{factor}) end return val end) Duel.RegisterEffect(e,0) end"""
        )
    exposed = run.get("curses", []).count("exposed")
    if exposed:
        multiplier = (2 if scale >= 2 else 1.5) ** exposed
        lines.append(
            f"""do local b=Effect.GlobalEffect() b:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) b:SetCode(EVENT_PRE_BATTLE_DAMAGE) b:SetCondition(function(e,tp,eg,ep) return ep==0 end) b:SetOperation(function(e,tp,eg,ep) Duel.ChangeBattleDamage(ep,math.floor(Duel.GetBattleDamage(ep)*{multiplier})) end) Duel.RegisterEffect(b,0) end"""
        )
    # Nutrient Z reads the battle damage before the changes above; it scales by this (scripts: c29389368.lua).
    from approved_relic_effects import battle_damage_scale

    taken, dealt = battle_damage_scale(run, scale)
    if taken != 1 or dealt != 1:
        lines.append(f"SR_BATTLE_SCALE={{[0]={taken:g},[1]={dealt:g}}}")
    lines.append(mirrored_script(run))
    if "effect_reverser" in run.get("curses", []):
        lines.append(effect_reverser(scale))
    if "shield_breaker" in run.get("curses", []):
        lines.append(shield_breaker(scale))
    if "no_specials" in run.get("curses", []):
        lines.append(no_specials(scale))
    if "hand_limiter" in run.get("curses", []):
        lines.append(hand_limiter(run, scale))
    if "miller" in run.get("curses", []):
        lines.append(miller(scale))
    # Time Limit, Junk and Tribute Payment (2026-12-08): see approved_relic_effects. Time Limit never stacks (feedback_update).
    from approved_relic_effects import junk, time_limit, tribute_payment

    if "time_limit" in run.get("curses", []):
        lines.append(time_limit(scale))
    if "junk" in run.get("curses", []):
        lines.append(junk(run, scale))
    if "tribute_payment" in run.get("curses", []):
        lines.append(tribute_payment(scale, run["curses"].count("tribute_payment")))
    # Ashen Droll (never stacks) and Ojamagic (stacks: 2 Tokens per copy in your first Standby Phase, Dec 25; amplified 2 per copy once, at
    # the start of the Duel), 2026-12-09 / Dec 10.
    from approved_relic_effects import ashen_droll, ojamagic

    if "ashen_droll" in run.get("curses", []):
        lines.append(ashen_droll(scale))
    if "ojamagic" in run.get("curses", []):
        lines.append(ojamagic(scale, run["curses"].count("ojamagic")))
    # Blindfold (2026-12-21, never stacks): only what you see changes, so it is a marker the client reads (masked-monsters.js):
    # each opponent monster is shown face-down with this chance, every one when amplified.
    if "blindfold" in run.get("curses", []):
        lines.append(f"-- SHADOW_RUN_MASKED {1 if scale>=2 else 0.5}")

    for code, operations in events.items():
        # Phase-start continuous events resolve without an optional activation prompt.
        code = code.replace("EVENT_PHASE|", "EVENT_PHASE_START|")
        lines.append(f"""do local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS)
e:SetCode({code}) e:SetCountLimit(1)
e:SetCondition(function() return Duel.GetTurnPlayer()==0 end)
e:SetOperation(function() {"; ".join(operations)} end)
Duel.RegisterEffect(e,0) end""")
    if run.get("first_player") == 1:
        lines.append(
            """do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_HAND_LIMIT) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) e:SetCondition(function() return Duel.GetTurnCount()==1 end) e:SetValue(99) Duel.RegisterEffect(e,0) end"""
        )
    # Duel rules from mods (mod_hooks.duel_lua: stat changes and trusted Lua of this duel's duel_start rules).
    import mod_hooks

    lines += mod_hooks.duel_lua(run)
    return "\n".join(lines).replace("UNDYING_LEGION_TOTAL", str(undying_copies))


def duel_rules(source):
    """The script's rule lines without the SHADOW_RUN comment lines."""
    return [
        line
        for line in source.split("\n")
        if line.strip() and not line.startswith("-- SHADOW_RUN")
    ]


def acts_in_duel(key: str):
    """Whether a relic changes a duel, not just shops, coins or the deck editor."""
    if ART_INFO[key]["effect"] in ("opening", "enemy_lp", "glass") or key in (
        "cursed_loaded_purse",
        "cursed_wounded_merchant",
    ):
        return True
    plain = dict(curses=[], artifacts=[], round=2)
    return duel_rules(
        script(dict(plain, artifacts=[key]), telemetry=False)
    ) != duel_rules(script(plain, telemetry=False))


def mirror_relics(run: Run):
    """Relics Relic Mirror gives the opponent this duel. Sealed relics have nothing to copy."""
    if "relic_mirror" not in run.get("curses", []):
        return []
    import random

    from approved_relics import duel_run

    sealed = duel_run(run)
    copy = sealed.get("mirror_copy")
    usable = [
        key
        for key in sealed.get("artifacts", [])
        if (
            bool(copy) and acts_in_duel(copy)
            if key == "magic_mirror"
            else acts_in_duel(key)
        )
    ]
    # Ring of Defense only reports losses in the Duel; its healing comes afterwards, so a copy would do nothing.
    usable = [
        key
        for key in usable
        if key != "ring_of_defense"
        and not (key == "magic_mirror" and copy == "ring_of_defense")
    ]
    # Defense Proficiency on both sides on top of Mercy left battle damage near zero and the duel crawled into the
    # slow-duel penalty (Prunk44/user, 2026-11-12): with Mercy, the opponent never gets a copy of it.
    if "mercy" in run.get("curses", []):
        usable = [
            key
            for key in usable
            if key != "cursed_defense_proficiency"
            and not (key == "magic_mirror" and copy == "cursed_defense_proficiency")
        ]
    rng = random.Random(
        f"{run.get('started_at')}:{run.get('loop', 0)}:{run.get('round', 0)}:relic-mirror"
    )
    # Amplified (LVL 2+): 4 random relics, duplicates counting, instead of all of them (user, 2026-11-05).
    if run.get("challenge_level", 0) >= AMPLIFIED_LEVEL:
        return rng.sample(usable, min(AMPLIFIED_MIRROR_RELICS, len(usable)))
    usable = list(dict.fromkeys(usable))
    return rng.sample(usable, min(MIRROR_RELICS, len(usable)))


def mirrored_script(run: Run):
    # Lua for the relics Relic Mirror gave the opponent: written as seat 1 (see multiplayer_script).
    from approved_relics import mirror_view

    view = mirror_view(run)
    return (
        "\n".join(duel_rules(multiplayer_script(view, 1))) if view["artifacts"] else ""
    )


# Both helpers below walk Duel.<name>(...) calls and split their arguments at top-level commas; `slots` maps a call
# name to the 1-based argument positions that hold a player number.
def _flip_literal_players(src, slots):
    """Duel.<name>(...) calls whose argument in a listed slot is a literal 0 or 1 get 1-n there. Arguments are split at the
    call's own commas, so inline function(...) filters with their own commas and parentheses stay whole.
    """
    import re

    out = []
    emitted = 0
    for call in re.finditer(
        r"\bDuel\.(" + "|".join(sorted(slots, key=len, reverse=True)) + r")\(", src
    ):
        if call.start() < emitted:
            continue
        i = call.end()
        depth = 0
        start = i
        spans = []
        while i < len(src):
            char = src[i]
            if char in "([{":
                depth += 1
            elif char in ")]}":
                if depth == 0:
                    spans.append((start, i))
                    break
                depth -= 1
            elif char == "," and depth == 0:
                spans.append((start, i))
                start = i + 1
            i += 1
        else:
            continue
        piece = src[emitted : call.end()]
        copied = call.end()
        for slot, (arg_start, arg_end) in enumerate(spans, 1):
            arg = src[arg_start:arg_end]
            if slot in slots[call[1]] and arg.strip() in ("0", "1"):
                arg = arg.replace(arg.strip(), str(1 - int(arg.strip())))
            piece += src[copied:arg_start] + arg
            copied = arg_end
        out.append(piece)
        emitted = copied
    out.append(src[emitted:])
    return "".join(out)


def _keep_computed_players(src, slots):
    """Duel.<name>(...) calls whose argument in a listed slot is a worked-out player (tp, c:GetControler(), a local copy)
    become 1-(that) in the text, so the run-time wrapper's flip turns it back to the same player. Literal 0/1 and nil are
    left for the wrapper to flip as before. (Relic audit 2026-11-25: Fusion Time read the opponent's monsters, Parasite
    Infestation's Paracide hurt its owner and Spirit Sanctuary checked the wrong Graveyard on the second Draft seat.)
    """
    import re

    out = []
    emitted = 0
    for call in re.finditer(
        r"\bDuel\.(" + "|".join(sorted(slots, key=len, reverse=True)) + r")\(", src
    ):
        if call.start() < emitted:
            continue
        i = call.end()
        depth = 0
        start = i
        spans = []
        while i < len(src):
            char = src[i]
            if char in "([{":
                depth += 1
            elif char in ")]}":
                if depth == 0:
                    spans.append((start, i))
                    break
                depth -= 1
            elif char == "," and depth == 0:
                spans.append((start, i))
                start = i + 1
            i += 1
        else:
            continue
        piece = src[emitted : call.end()]
        copied = call.end()
        for slot, (arg_start, arg_end) in enumerate(spans, 1):
            arg = src[arg_start:arg_end]
            if slot in slots[call[1]] and arg.strip() not in ("0", "1", "nil", ""):
                arg = f"1-({arg.strip()})"
            piece += src[copied:arg_start] + arg
            copied = arg_end
        out.append(piece)
        emitted = copied
    out.append(src[emitted:])
    return "".join(out)


def multiplayer_script(run: Run, side):
    """Apply the same relic rules to either human, with independent once-only effects. Side 1's script is the player-0
    script with every "which player" number turned around, so the relics work for the second seat (or the opponent).
    """
    if side not in (0, 1):
        raise ValueError("Invalid player.")
    source = script(run, telemetry=False)
    if side == 0:
        return source
    # The campaign script is written relative to player 0. Local wrappers translate
    # player arguments, while effect target ranges remain relative to their owner.
    import re

    # Dec 23c (Discord TricMagic): IsSummonPlayer too, or the CPU's Copycat Mirror copied its own Summons.
    source = re.sub(
        r"(Is(?:(?:Previous)?Controler|SummonPlayer)\()([01])\)",
        lambda m: m[1] + str(1 - int(m[2])) + ")",
        source,
    )
    source = re.sub(
        r"(Duel\.(?:GetCounter|GetBattleDamage|ChangeBattleDamage|ConfirmCards|TossCoin|GetFlagEffect|RegisterFlagEffect|SelectYesNo|GetLocationCount)\()([01])\b",
        lambda m: m[1] + str(1 - int(m[2])),
        source,
    )
    # Dec 23c: ~= too (relics_dec10_a's "Duel.GetTurnPlayer()~=1" stayed the player's turn on the CPU's side).
    source = re.sub(
        r"(Duel.GetTurnPlayer\(\)\s*(?:==|~=)\s*)([01])",
        lambda m: m[1] + str(1 - int(m[2])),
        source,
    )
    source = source.replace(":Select(0,", ":Select(1,").replace(
        ":RandomSelect(0,", ":RandomSelect(1,"
    )
    # Dec 23c: tp too (three Water/Reptile relic conditions read "tp==0"), and a Fusion Monster's GetOwner()==0.
    source = re.sub(
        r"(\b(?:ep|rp|tp)\s*(?:==|~=)\s*|:GetOwner\(\)\s*(?:==|~=)\s*)([01])\b",
        lambda m: m[1] + str(1 - int(m[2])),
        source,
    )
    # Immunity checks such as Normal Barrier and Commoner's Crown read the owner of the other effect.
    source = re.sub(
        r"(:GetOwnerPlayer\(\)\s*(?:==|~=)\s*)([01])",
        lambda m: m[1] + str(1 - int(m[2])),
        source,
    )
    # Card:IsCanBeSpecialSummoned(e,sumtype,sumplayer,...) checks for the summoning player (Restless Dead, The Creator).
    source = re.sub(
        r"(IsCanBeSpecialSummoned\(e,\s*[\w|]+,\s*)([01])\b",
        lambda m: m[1] + str(1 - int(m[2])),
        source,
    )
    # SelectMatchingCard(sel_player,filter,player,...) and SpecialSummon(targets,sumtype,sumplayer,target_player,...): who chooses and whose cards both flip (Nori, Discord 2026-11-21: the
    # other human chose Mulligan's Offer's cards and the owner drew; Restless Dead, The Creator and Token Defender summoned to
    # the other field). SelectMatchingCard used to flip the filter's slot, which is never 0 or 1.
    positions = {
        "RegisterEffect": 2,
        "GetLP": 1,
        "SetLP": 1,
        "GetFieldGroupCount": 1,
        "GetFieldCard": 1,
        "GetMatchingGroup": 2,
        "GetMatchingGroupCount": 2,
        "IsExistingMatchingCard": 2,
        "CreateToken": 1,
        "SendtoHand": 2,
        "DiscardHand": 1,
        "Draw": 1,
        "Recover": 1,
        "Damage": 1,
        "SkipPhase": 1,
        "Hint": 2,
        "DiscardDeck": 1,
        "AnnounceCoin": 1,
        "AnnounceNumber": 1,
        "ShuffleDeck": 1,
    }
    # These three flip only literal 0/1 in the script text, never at run time: relics such as Stars Aligned pass a player
    # they work out themselves (tp, Duel.GetTurnPlayer()), which is already seat 1's, and a run-time flip sent it back
    # (behaviour flag 18fd8685, 2026-11-22: the CPU's Stars Aligned summoned to the player's field; 14 relics affected).
    # MoveToField(card,move_player,target_player,...), GetFirstMatchingCard(filter,player,...) and IsPlayerCanSpecialSummonMonster
    # too (Discord 2026-11-25: Pyramid of Lightning and Toon Premiere worked in Draft only for the player going first).
    # Announce*, Equip and SendtoDeck's deck owner too (relic audit 2026-11-25: Unstable DNA and Genetic Override asked the
    # other player for the Type and Attribute, Parasite Infestation shuffled Paracide into its owner's Deck, Union Buster
    # equipped for the wrong player). Every slot here is a player argument and none of them is in the run-time table below.
    source = _flip_literal_players(
        source,
        {
            "SelectMatchingCard": (1, 3),
            "SpecialSummon": (3, 4),
            "SpecialSummonStep": (3, 4),
            "MoveToField": (2, 3),
            "GetFirstMatchingCard": (2,),
            "IsPlayerCanSpecialSummonMonster": (1,),
            "AnnounceRace": (1,),
            "AnnounceAttribute": (1,),
            "AnnounceCard": (1,),
            "AnnounceType": (1,),
            "AnnounceLevel": (1,),
            "Equip": (1,),
            "SendtoDeck": (2,),
            "SendtoExtraP": (2,),
            "GetControl": (2,),
            "SelectOption": (1,),
            "SelectEffectYesNo": (1,),
            "SelectPosition": (1,),
            "SelectTarget": (1, 3),
            "SelectReleaseGroup": (1,),
            "CheckReleaseGroup": (1,),
            "GetReleaseGroup": (1,),
            "GetFieldGroup": (1,),
            "GetDecktopGroup": (1,),
            "ConfirmDecktop": (1,),
            "SortDecktop": (1, 2),
            "PayLPCost": (1,),
            "CheckLPCost": (1,),
            "IsPlayerCanDraw": (1,),
            "IsPlayerAffectedByEffect": (1,),
            "IsPlayerCanSummon": (1,),
            "IsPlayerCanSpecialSummon": (1,),
            "GetMZoneCount": (1,),
            "GetLocationCountFromEx": (1,),
            "SSet": (1,),
            "ShuffleHand": (1,),
            "TossDice": (1,),
            # flag Dec 7 (a57afe9d0b): the starting-hand relics run for each Tag team member (artifact_effects.each_team_member).
            "GetPlayersCount": (1,),
            "TagSwap": (1,),
        },
    )
    source = _keep_computed_players(
        source,
        {
            name: (index if isinstance(index, tuple) else (index,))
            for name, index in positions.items()
        },
    )
    # What is left is flipped when the script runs: Duel is wrapped so the listed player arguments that equal 0 or 1 swap.
    wrappers = [
        "do local originalDuel=Duel local Duel=setmetatable({}, {__index=originalDuel})"
    ]
    for name, index in positions.items():
        flips = " ".join(
            f"if a[{i}]==0 or a[{i}]==1 then a[{i}]=1-a[{i}] end"
            for i in (index if isinstance(index, tuple) else (index,))
        )
        wrappers.append(
            f"Duel.{name}=function(...) local a=table.pack(...) {flips} return originalDuel.{name}(table.unpack(a,1,a.n)) end"
        )
    return "\n".join(wrappers + [source, "end"])
