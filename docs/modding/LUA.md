# Lua scripts for mods

<!-- Made by tools/modding_lua_page.py from MODDING.md: change the text there, then run the tool. -->

How to write the code parts of a YGO Rogue Duelist mod in Lua: card scripts (any effect the Mod Maker's blocks cannot
make), relic scripts, and new effect blocks for the game itself. The game duels on EDOPro's engine, so anyone who has
written an EDOPro card script already knows most of it.

- New to mods? Start with [README.md](README.md), which builds a first mod step by step, or the Mod Maker
  (https://mod-maker.ygo-rogue.pages.dev), which makes mods without code and has a Lua box on every card and relic.
- Every other file a mod can hold is in [MODDING.md](MODDING.md); this page is its Lua sections.

## Writing Lua card scripts

Most effects can be built from blocks (see [Cards](MODDING.md#cards-cardscardsjson) in MODDING.md). An effect the blocks cannot make gets a Lua script:
`cards/scripts/c<id>.lua`, where `<id>` is the card's ID in `cards/cards.json`. A script is code, so players are asked
to trust the mod before it runs.

The game duels on EDOPro's engine, so a script is written exactly like an EDOPro card script. The best examples are
EDOPro's own scripts (the ProjectIgnis/CardScripts repository on GitHub): find a real card that does almost what you
want and copy it. That repository's `constant.lua` lists every constant (`LOCATION_DECK`, `CATEGORY_DRAW`...) and
`utility.lua` the helpers (`aux.`...). The game writes card text only for block effects: write the text yourself in
the card's `desc`.

An example, a monster whose effect searches when it is Normal Summoned:

```lua
--Gale Scout
--If this card is Normal Summoned: You can add 1 WIND monster with 1500 or less ATK from your Deck to your hand.
--You can only use this effect of "Gale Scout" once per turn.
local s,id=GetID()
function s.initial_effect(c)
	local e1=Effect.CreateEffect(c)
	e1:SetDescription(aux.Stringid(id,0))
	e1:SetCategory(CATEGORY_TOHAND+CATEGORY_SEARCH)
	e1:SetType(EFFECT_TYPE_SINGLE+EFFECT_TYPE_TRIGGER_O)
	e1:SetProperty(EFFECT_FLAG_DELAY)
	e1:SetCode(EVENT_SUMMON_SUCCESS)
	e1:SetCountLimit(1,id)
	e1:SetTarget(s.target)
	e1:SetOperation(s.operation)
	c:RegisterEffect(e1)
end
function s.filter(c)
	return c:IsAttribute(ATTRIBUTE_WIND) and c:IsAttackBelow(1500) and c:IsAbleToHand()
end
function s.target(e,tp,eg,ep,ev,re,r,rp,chk)
	if chk==0 then return Duel.IsExistingMatchingCard(s.filter,tp,LOCATION_DECK,0,1,nil) end
	Duel.SetOperationInfo(0,CATEGORY_TOHAND,nil,1,tp,LOCATION_DECK)
end
function s.operation(e,tp,eg,ep,ev,re,r,rp)
	Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_ATOHAND)
	local g=Duel.SelectMatchingCard(tp,s.filter,tp,LOCATION_DECK,0,1,1,nil)
	if #g>0 then
		Duel.SendtoHand(g,nil,REASON_EFFECT)
		Duel.ConfirmCards(1-tp,g)
	end
end
```

- `local s,id=GetID()` gives the card's table (`s`) and its ID (`id`). `s.initial_effect(c)` runs once for each copy
  when the duel starts: it makes the card's effects and registers them on `c`.
- **The kind of effect** is its type (`SetType`) and code (`SetCode`):
  - A Spell or Trap Card's activation: `EFFECT_TYPE_ACTIVATE`, with `EVENT_FREE_CHAIN` (or an event, for "When ...").
  - "You can ..." on the field (ignition): `EFFECT_TYPE_IGNITION`, with `SetRange(LOCATION_MZONE)`.
  - "If/When this card ...: You can": `EFFECT_TYPE_SINGLE+EFFECT_TYPE_TRIGGER_O` and the event (`EVENT_SUMMON_SUCCESS`,
    `EVENT_DESTROYED`...); `EFFECT_TYPE_TRIGGER_F` when it must happen.
  - "If/When (something else) ...": `EFFECT_TYPE_FIELD+EFFECT_TYPE_TRIGGER_O`, the event and `SetRange`.
  - A Quick Effect: `EFFECT_TYPE_QUICK_O`, `EVENT_FREE_CHAIN` (or an event) and `SetRange`.
  - Always-on (gains ATK, cannot be destroyed...): `EFFECT_TYPE_SINGLE` or `EFFECT_TYPE_FIELD`, a code like
    `EFFECT_UPDATE_ATTACK` and `SetValue`; a field one also `SetRange` and `SetTargetRange`.
    `EFFECT_FLAG_DELAY` makes a trigger an "If" (it can activate after the chain) instead of a "When".
- **Target and operation:** the target function is called first with `chk==0`: it only answers whether the effect can
  be activated (`return true` or `false`) and must change nothing. Then it is called again to choose targets and
  announce what will happen (`Duel.SetOperationInfo`). The operation does it. `tp` is the player who activated the
  effect, `1-tp` the opponent.
- **Targeting** ("target 1 monster..."): `SetProperty(EFFECT_FLAG_CARD_TARGET)`; the target function also answers
  `chkc` (is this card still a valid target) and picks with `Duel.SelectTarget`; the operation takes
  `Duel.GetFirstTarget()` and checks `tc:IsRelateToEffect(e)` before using it.
- **Costs** ("discard 1 card; ..."): `SetCost(function(e,tp,eg,ep,ev,re,r,rp,chk) ... end)`, with the same `chk==0`
  check, then paying.
- **Once per turn:** `SetCountLimit(1)` is once per turn for this copy; `SetCountLimit(1,id)` is "You can only use
  this effect of ... once per turn" (all copies). `aux.Stringid(id,0)` is the effect's label in the menus: the
  first of the card's `strings` in `cards/cards.json` (`"strings": ["Add a WIND monster"]`), written in the Mod Maker
  under the script (Effect names). A card with several effects needs one per effect, or every Activate button and the
  window that asks which effect to use can only say "Activate effect".
- **Archetypes:** `c:IsSetCard(code)`. EDOPro's codes are the `!setname` lines of its `strings.conf`; the codes of
  a mod's own archetypes are listed in the README of the Mod Maker's "Export the cards for EDOPro". A script that
  checks a mod's own archetype should use a code the mod gives it (see **An archetype's set code** under Cards).
- **Duel rules that belong to no card** (`relics/<key>.lua`, `curses/<key>.lua`, `code/lua/*.lua`) use
  `Effect.GlobalEffect()` and `Duel.RegisterEffect(e, player)`; the player is 0 and the opponent 1.
- **Alternate win conditions:** `Duel.Win(tp, reason)` wins the duel for `tp` (`PLAYER_NONE` is a draw); any
  `WIN_REASON_...` of `constant.lua` works. Call `Duel.ConfirmCards(1-tp, g)` with the cards that won first, as
  Exodia's script does: the win animation shows them. Or name the animation and the cards yourself:
  `Duel.Win(tp, WIN_REASON_EXODIA, "my-win", g)` (see **Win animations** under Cards).
- **Testing:** "Test in a duel…" on the card in the Mod Maker plays it at once. "Test in game" sends script errors
  back to the Maker's Check & export page. A script that fails to load leaves the card without effects.
- Common mistakes: changing something during the `chk==0` check; forgetting `return` in it; using a target without
  checking `IsRelateToEffect`; a `SetRange` missing on an effect that works from the field.

A script can also use the game's blocks, which is how cards made from blocks work: see the test card in the next
section.

## Writing Lua relic scripts

A relic's Lua (`relics/<key>.lua`, the box "Or a Lua script" on a relic in the Mod Maker) runs once as each duel is
set up, while the player owns the relic. A relic is not a card: there is no `c` and no `s.initial_effect`. The script
registers effects for the player, who is player 0 (the opponent is 1): `Effect.GlobalEffect()`, then
`Duel.RegisterEffect(e,0)`. Use `EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS` effects for "when ... happens" (they never
start a Chain) and `EFFECT_TYPE_FIELD` effects with a target range for lasting changes (ATK, DEF...).

Each relic's script runs in its own `do ... end`, so its `local` variables are its own, and it has `Relic`:

- `Relic.Show()`: the relic's picture appears over the field for half a second, as when a game relic asks something.
  Call it when the relic acts, so the player sees why something happened.
- `Relic.Flash()`: the relic's icon in the relic bar flashes, as a game relic's does when it acts. A mod relic also
  shows its picture each time (at most once a second), as `Relic.Show()` does.
- `Relic.key`: the relic's key.
- `Relic.Forecast(function(c, how) return atk, def end)`: what the relic will give `c` once it is Summoned, for a boost
  your code gives at Summon time (`tc:RegisterEffect` when a monster is Summoned). The game cannot see such a boost
  before it happens, so a card in the hand shows it in its "On the field" ATK/DEF only through this. `how` is how the
  card would be Summoned: `"normal"`, `"tribute"` (Level 5 or higher in the hand), `"special"` (GY, banished, Extra
  Deck), `"fusion"`, `"ritual"` or `"flip"` (a Set monster). Return nothing when it gives that card nothing. Optional;
  a curse's script has `Curse.Forecast` the same way. Relics made of blocks ("When your ... monster is Summoned: it
  gains N ATK") write theirs by themselves, also for "once per turn" and conditions; not those behind a chance, coin
  or die.
- `Duel.Draw`, `Duel.Recover`, `Duel.Damage`, `Duel.SendtoHand`, `Duel.SetLP` and `Duel.NegateEffect` in a relic's
  script flash it by themselves.
- Never write a relic hint number yourself (`Duel.Hint(HINT_MESSAGE,0,1800000165)`): the number is a relic's place in
  the game's list, which changes with every game update and mod, so it shows another relic.

Moments:

- `EVENT_STARTUP`: at the start of the duel, before the opening hands are drawn (a card added then comes on top of
  them). Call `e:Reset()` in the operation so it runs once.
- `EVENT_PHASE_START|PHASE_STANDBY` (or `PHASE_DRAW`, `PHASE_MAIN1`, `PHASE_BATTLE_START`, `PHASE_END`): at the start
  of that phase, in every turn; `Duel.GetTurnPlayer()==0` keeps it to your turns. `EVENT_PHASE|PHASE_END` comes again
  and again while the phase lasts: give it `e:SetCountLimit(1)`.
- Choices work as in card scripts: `g:Select(0,1,1,nil)`, `Duel.SelectMatchingCard(0,...)`, `Duel.SelectYesNo(0,...)`.
  Check first that there is something to choose (in the condition), or the relic acts with nothing to show.
- Card IDs: check them in the Mod Maker's card search. A wrong ID finds nothing, and the relic does nothing.
- **Testing:** "Test in a duel…" on the relic. The test duel opens on turn 3, in your Main Phase 1: turns 1 and 2 skip
  every phase after their Draw Phase, so a Standby Phase effect happens on turn 3, just before you get to play, and
  `EVENT_STARTUP` before turn 1. The Decks are random Level 4 monsters plus the cards put in them: put the card the
  relic searches for in your Deck.

At the start of the duel, add a card from your Deck to your hand (the "Or a Lua script" box starts with this):

```lua
-- At the start of the duel: add 1 "Dark Magician" from your Deck to your hand.
local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS)
e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e)
	e:Reset()
	local g=Duel.GetMatchingGroup(function(c) return c:IsCode(46986414) and c:IsAbleToHand() end,0,LOCATION_DECK,0,nil)
	if #g==0 then return end
	Relic.Show()
	Duel.SendtoHand(g:RandomSelect(0,1),nil,REASON_EFFECT)
	Duel.ShuffleDeck(0)
end)
Duel.RegisterEffect(e,0)
```

ATK and DEF changes show in the monster's window by themselves. When the player taps a monster on the field, the
window under its ATK/DEF lists what changes them, each with its picture and amount. Every `EFFECT_UPDATE_ATTACK` and
`EFFECT_UPDATE_DEFENSE` your relic's script (or its blocks) makes is listed there under the relic's icon, with the amount
the duel gives that monster right now: the game asks the duel engine which of the relic's effects apply to it (target
range, target function, condition), so nothing else needs writing. Effects made with `Effect.GlobalEffect()`,
`Effect.CreateEffect(c)` and `e:Clone()` all count, also those a relic puts on a monster later (`tc:RegisterEffect(x)`
when it is Summoned); several relics each get their own icon. Curses from mods (`curses/<key>.lua`, blocks) show under
the curse's icon the same way. Effects that set the stat to a value (`EFFECT_SET_ATTACK`, `EFFECT_SET_ATTACK_FINAL`,
`EFFECT_SET_BASE_ATTACK` and their DEF ones) show the value they set ("ATK → 2000"). A monster in your hand, GY, Deck or
Extra Deck, or Set, also shows its "On the field" ATK/DEF with your relic's field effects added: the game asks each
effect's range, condition, target and value as if the card were face-up in Attack Position in your Monster Zone, so a
target that checks `c:IsFaceup()` counts there too, and so do values set (the final one is the stat). A boost the
relic's code gives when the monster is Summoned comes in only through `Relic.Forecast` (above). Level changes
(`EFFECT_UPDATE_LEVEL`, `EFFECT_CHANGE_LEVEL`) show there too ("+1 Level").

The deck builder counts your relic as well, with nothing extra written: when the mods load, the game reads your relic's
script (or blocks) once and notes each stat effect it registers, with its amount and the monsters its target reaches
(`c:IsRace`, `c:IsAttribute`, `c:IsType`, `c:IsSetCard`, `c:IsCode`, `c:IsLevelAbove`/`Below`, joined with `and`, `or`,
`not`). A fixed amount on such a target is added to the card's ATK/DEF in the deck builder. An effect only the duel can
work out (a `SetCondition`, a value given by a function, a target that asks about the field, or a boost given when a
monster is Summoned) puts a `*` on the stats it reaches instead of a number that could be wrong. A relic whose "Crew
Member" monsters gain 400 ATK (`0xa42` is the set code the mod gives "Crew Member", see **An archetype's set code**
under Cards; a made code is in the README of the Mod Maker's "Export the cards for EDOPro"):

```lua
-- "Crew Member" monsters you control gain 400 ATK. The window of each shows this relic's icon with +400 ATK.
local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD)
e:SetCode(EFFECT_UPDATE_ATTACK)
e:SetTargetRange(LOCATION_MZONE,0)
e:SetTarget(function(e,c) return c:IsSetCard(0xa42) end)
e:SetValue(400)
Duel.RegisterEffect(e,0)
```

The block `{"when": {"k": "always"}, "do": [{"k": "boost_atk", "monster": "set:Crew Member", "n": 400}]}` does the
same with no code (in the Mod Maker: "Build the effect from blocks…" on the relic, "always", then the ATK block with the
archetype picked by name), and shows in the window the same way. The game's effect kind `archetype_atk` is something else: 400 ATK for each face-up monster of the
archetype on the field (Ojama Gang, the archetype relics), so 3 of them gain 1,200 each.

Once per duel, during your Standby Phase, choose a card from your Deck:

```lua
-- Once per duel, during your Standby Phase: add 1 "Dark Magician" from your Deck to your hand.
local used=false
local function magician(c) return c:IsCode(46986414) and c:IsAbleToHand() end
local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS)
e:SetCode(EVENT_PHASE_START|PHASE_STANDBY)
e:SetCondition(function()
	return not used and Duel.GetTurnPlayer()==0
		and Duel.IsExistingMatchingCard(magician,0,LOCATION_DECK,0,1,nil)
end)
e:SetOperation(function(e)
	used=true
	Relic.Show()
	local g=Duel.GetMatchingGroup(magician,0,LOCATION_DECK,0,nil)
	Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATOHAND)
	local sg=g:Select(0,1,1,nil)
	Duel.SendtoHand(sg,nil,REASON_EFFECT)
	Duel.ConfirmCards(1,sg)
	Duel.ShuffleDeck(0)
end)
Duel.RegisterEffect(e,0)
```

## Writing a new effect block

The blocks of "Edit effects as blocks…" are part of the game, not of a mod: a mod cannot add one. If the blocks are
missing something, write the block and send it to the game's developer (on Discord). Once it is in the game, every mod
can use it in the Mod Maker, with its card text written and translated by the game. Send one `.lua` file per block,
in this form:

```lua
--[[block
part: acts
key: mill_both
text: each player sends the top {n} card{s} of their Deck to the GY
fits: activated
settings: n = 1 to 5
like: (optional) a real card that does this
]]
Randomizer.Act.mill_both={cat=CATEGORY_DECKDES,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return Duel.IsPlayerCanDiscardDeck(tp,p.n) and Duel.IsPlayerCanDiscardDeck(1-tp,p.n) end,
	prep=function(e,tp,eg,ep,ev,re,r,rp,p) Duel.SetOperationInfo(0,CATEGORY_DECKDES,nil,0,PLAYER_ALL,p.n) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p,m) return Duel.DiscardDeck(tp,p.n*m,REASON_EFFECT)+Duel.DiscardDeck(1-tp,p.n*m,REASON_EFFECT) end}
```

- **part** says what the block is, and which table its code goes in:
  - `acts`, `Randomizer.Act`: what the effect does ("draw 1 card"). Its code is `{cat, check, prep, op}` (below).
  - `costs`, `Randomizer.Cost`: what is paid ("discard 1 card"):
    `{check=function(e,tp,p) ... end, pay=function(e,tp,p) ... end}`.
  - `conds` that are a timing, `Randomizer.Event`: when it activates ("When an opponent's monster declares an
    attack"): `{code=EVENT_..., con=function(e,tp,eg,ep,ev,re,r,rp) ... end}`, plus `single=true` for an event about
    this card, `delay=true` for "If", `forced=true` when it must activate, `quick=true` for "During either player's
    turn".
  - `conds` that are a state, `Randomizer.State`: what must be true ("you control a Dragon monster"):
    `function(e,tp,p) return ... end`.
  - `auras`, `Randomizer.Aura`: an always-on effect ("Dragon monsters you control gain 300 ATK"):
    `function(e,p,field,c) ... end` sets the effect's type, code, value and target range; the game registers it.
- **An action** (`acts`) has `cat` (its category, like `CATEGORY_DESTROY`), `check` (can it happen; the first action
  of an effect and every targeting one must be possible to activate), `prep` (the `Duel.SetOperationInfo` line) and
  `op`, which does it. `check` and `prep` can be left out. `op` returns 0 or `false` when nothing happened: a next
  action joined with "and if you do" then stops. `m` is 1, or the die result under "multiply by a die roll".
- **A targeting action** has `target=true`, `loc1` (the zones of the player's own cards it can target, 0 for none),
  `loc2` (the opponent's) and `filter=function(c,e,tp,p) ... end`; the game marks the effect as targeting. Its `check`
  asks `Duel.IsExistingTarget(filter,tp,loc1,loc2,1,nil,e,tp,p)`, its `prep` picks with `Duel.SelectTarget` (after
  `Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_...)`), and `op` takes `Duel.GetFirstTarget()` and checks
  `tc:IsRelateToEffect(e)`. Its text comes in two parts: a `target:` line in the header says what it targets ("target 1
  monster your opponent controls") and `text:` what happens to it ("destroy it").
- **settings** are the block's own values, read from `p`: `p.n` (an amount), `p.race` and `p.attr` (EDOPro's
  numbers), `p.codes` (the cards named in the text by `{names}` or `{names_or}`), `p.setcode` (an archetype),
  `p.zone`... In `text`, `{n}` is the amount, `{s}` an "s" when it is more than 1, `{race}`, `{attr}`, `{names}`
  ("A" and "B"), `{names_or}` ("A" or "B"). Say what each setting takes and its range.
- **text** uses real card wording (see the official cards), in lower case at the start for actions, costs and states:
  the game adds "Then,", "and if you do," and the capitals.
- **fits** is where the block can be: `activated` (any activated effect), `monster` (monster effects only), `spell`,
  `trap`, `continuous` (cards that stay on the field), `equip` or `field`.
- **Test it before sending it**, in your own mod: give a card a script that adds the block and uses it the way cards
  made of blocks do. Write the card's `desc` yourself (the game does not know the block's text yet):

```lua
--Storm Mill (a test card for the mill_both block)
if not Randomizer then Duel.LoadScript("randomizer.lua") end
Randomizer.Act.mill_both=Randomizer.Act.mill_both or {cat=CATEGORY_DECKDES,
	check=function(e,tp,eg,ep,ev,re,r,rp,p) return Duel.IsPlayerCanDiscardDeck(tp,p.n) and Duel.IsPlayerCanDiscardDeck(1-tp,p.n) end,
	prep=function(e,tp,eg,ep,ev,re,r,rp,p) Duel.SetOperationInfo(0,CATEGORY_DECKDES,nil,0,PLAYER_ALL,p.n) end,
	op=function(e,tp,eg,ep,ev,re,r,rp,p,m) return Duel.DiscardDeck(tp,p.n*m,REASON_EFFECT)+Duel.DiscardDeck(1-tp,p.n*m,REASON_EFFECT) end}
local s,id=GetID()
s.rand={slot="s_normal",frame="spell",effects={
	{conds={},costs={{k="lp",n=500}},acts={{k="mill_both",n=3}},limits={{k="hopt"}},others={}}}}
function s.initial_effect(c) Randomizer.BuildReal(c,s,id) end
```

`s.rand` is the card's blocks, as in `cards/cards.json`'s `effects` (each with `conds`, `costs`, `acts`, `limits`,
`others`). `slot` is the kind of card: `m_main` (a main deck monster), `m_fusion`, `m_ritual`, `s_normal`,
`s_quick`, `s_cont`, `s_equip`, `s_field`, `s_ritual`, `t_normal`, `t_cont` or `t_counter`; `frame` is `effect`,
`fusion`, `ritual`, `spell` or `trap`. The other blocks must be the game's: their keys are the `k` of the blocks in
your `cards/cards.json` `effects` (make a card of them in the Mod Maker and look there). `Randomizer.Act.mill_both or`
keeps the game's own block once it is in the game.
