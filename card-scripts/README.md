# card-scripts: this game's changes to EDOPro's card scripts

The official EDOPro scripts are the git submodule `third_party/CardScripts` (ProjectIgnis/CardScripts), untouched
and pinned to one upstream commit. This folder holds every script the game adds or changes, at the same relative path
as upstream: `card-scripts/official/c123.lua` replaces upstream's `official/c123.lua`.

`tools/card_scripts.py` combines the two into `runtime/script` (read by the Python tools and tests) and
`android/web/scripts.json` (what the engine runs). Both are generated: edit the scripts here, never there.
`tools/build_android.py` runs it on every build; run `py -3 tools/card_scripts.py` by itself after changing a script
here or moving the submodule.

## Updating EDOPro's scripts

1. `git -C third_party/CardScripts fetch`, then `git -C third_party/CardScripts checkout <commit>`.
2. For every **changed** file below that upstream also changed (`git -C third_party/CardScripts diff OLD NEW -- <path>`),
   carry the upstream fix into our copy where it still applies; keep our change.
3. Run `py -3 tools/card_scripts.py`, the tests, and commit the submodule pointer together with any copies changed here.

## What is here and why

**Changed** = upstream has the file and ours replaces it. **Added** = upstream has no such file.

### Rules fixes and house rules (changed)

| File | Card | Change |
|---|---|---|
| `official/c17078030.lua` | Wall of Revealing Light | Large LP amounts are picked in two steps: the core's number prompt holds at most 255 choices, so 999 wrapped and huge LP left no choice (2026-11-17). |
| `official/c24096228.lua` | Double Spell | Curtain, Scapegoat, Stray Lambs and Fires of Doomsday keep their own "except by this effect" lock when copied, so the tokens still come (Discord 2026-11-26). |
| `official/c29389368.lua` | Nutrient Z | Its 2000 damage check uses the battle damage after relics and curses scale it (`SR_BATTLE_SCALE`). |
| `official/c49511705.lua` | Proton Blast | A re-tossed coin no longer reports twice. |
| `official/c53119267.lua` | Magical Thorn | Only triggers when a card it counts was discarded, and deals no 0 damage. |
| `official/c55991637.lua` | Dragon's Gunfire | Activate first, then choose one of the legal effects. |
| `official/c5703682.lua` | Thousand Energy | Its +1000 ends with the End Phase even when the destruction fails (Discord 2026-11-28). |
| `official/c65475294.lua` | The Unfriendly Amazon | The Standby Phase Tribute is a choice, as the official ruling says; declining destroys it (flag 2026-12-10). |
| `official/c73648243.lua` | Sand Moth | Special Summons itself after any destruction from the field, not only by a card effect. |
| `official/c78637313.lua` | Call of Darkness | Stops when no card qualifies. |
| `official/c85562745.lua` | Dark Room of Nightmare | Damage Echo's bonus damage cannot retrigger it. |
| `official/c87880531.lua` | Diffusion Wave-Motion | Needs the "If your opponent controls a monster" condition of its text, so its 1000 LP is never paid without one (flag bd58c14a5436, 2026-12-13). |
| `official/c93599951.lua` | Dark Spirit of the Silent | After its forced damage calculation, the negated attacker cannot attack again; a monster that attacks every opponent's monster only loses that one target (flag 2026-12-07). |
| `official/c94585852.lua`, `goat/c504700165.lua` | Pandemonium | Counts the monster's previous controller, raises the Level event for the right group, and reports when it is checked. |

### Older upstream versions the game still runs (changed)

The game's script bundle kept these from the April 2025 copy that `runtime/script` used to be; upstream has since
rewritten the reset flags or the cost. Kept as they were so nothing changes in play; check them on the next update.

| File | Card |
|---|---|
| `official/c28601770.lua` | Mist Archfiend |
| `official/c84397023.lua` | Level Conversion Lab |
| `pre-errata/c511000228.lua` | Catapult Turtle (pre-errata): Tributing a 0 ATK monster is not allowed. |

### Engine support (changed and added)

| File | What it is |
|---|---|
| `utility.lua` | Upstream's `utility.lua` plus one last line that loads `rogue-rng.lua`. |
| `rogue-rng.lua` | The game's duel-local random number rules (anti-streak coin and dice). Added. |
| `official/c12965762.lua`, `c21770261`, `c22493812`, `c24874631`, `c29843092`-`c29843094`, `c40703223`, `c60764582`-`c60764583`, `c62543394`, `c63442605`, `c65810490`, `c73915052`-`c73915055`, `c86801872`, `c86871615`, `c91512836` | Token scripts (Wicked Plant, Slime, Army Ant, Metal Fiend, Ojama, Kuriboh, Lamb, Lekunga, Mirage, Wicked, Sheep, Poisonous Snake, Clone and Insect Monster Tokens). Upstream has none for tokens; the engine needs one per summoned token. Added. |

### Cards that are not in EDOPro (added)

| File | Card |
|---|---|
| `pre-errata/c23289281.lua` | Karate Man (house ruling 2026-11-06): doubles the original ATK, so other boosts still apply. |
| `pre-errata/c73414375.lua` | Dimension Jar, original TCG print. |
| `custom/c190000050.lua` | Preview-only custom Normal Spell. |
| `custom/c190000051.lua` | Gate Guardian-F. |
| `custom/c190000052.lua` - `c190000055.lua` | Moth LV1, LV2, LV6 and LV8 (user designs, 2026-11-23). |
| `custom/c190000056.lua` | Cocoon of Evolution - S (user design). |
