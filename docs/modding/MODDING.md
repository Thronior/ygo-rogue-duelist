# Making mods for YGO Rogue Duelist

A mod is a `.zip` file. Players install it from the **Mods** icon under the Discord icon on the main menu, then
restart the game. In the Windows, Linux and Android apps, ZIPs put in the app's `Mods` folder are installed when the
game starts (see [README.md](README.md) for where it is). Everything below is optional except `mod.json`. Working examples are in `examples/`:
`sky-sample` (cards and a pack, no code), `test-mod` (a card and a sound) and `code-test-mod` (code).

## mod.json

```json
{
  "format": 1,
  "id": "my-mod",
  "name": "My Mod",
  "version": "1.0.0",
  "author": "you",
  "description": "What it changes.",
  "icon": "icon.png",
  "separateSave": false,
  "requires": [],
  "loadAfter": [],
  "options": [
    {
      "id": "hard_shop",
      "label": "Hard shop",
      "type": "bool",
      "default": false
    },
    {
      "id": "style",
      "label": "Style",
      "type": "choice",
      "choices": ["calm", "wild"],
      "default": "calm"
    },
    {
      "id": "bonus",
      "label": "Bonus",
      "type": "number",
      "min": 0,
      "max": 50,
      "default": 10,
      "hint": "Coins per shop"
    }
  ],
  "variables": [
    { "id": "stars", "label": "Stars", "start": 0, "min": 0, "max": 10 },
    { "id": "gems", "label": "Gems", "keep": true }
  ],
  "changelog": [
    { "version": "1.0.0", "date": "2026-12-09", "notes": ["First version."] }
  ],
  "updateUrl": "https://github.com/you/my-mod"
}
```

- `id`: 2-40 lowercase letters, digits, `-` or `_`. Installing a mod with the same `id` replaces it (an update).
- `icon`: a picture in the mod (PNG, JPG, WebP or GIF, up to 1 MB; square, 256 × 256 is plenty), shown on the
  left of the mod in the Mod Manager. Without one, the Mods button's plus is shown.
- `separateSave`: `true` suggests a separate save. Players choose when they turn on a mod that changes the game (Mods
  window: "A separate save" or "My normal save", and "Change save…" later); this sets which button is suggested. A
  separate save never touches the normal save, and each set of mods on separate saves has its own.
- `loadAfter`: ids of mods this one must load after (it wins over them). `requires` (the Mod Maker's "Required mods"):
  mods that must be on too. Turning this mod on in the Mods window turns them on as well, and they load before it.
  Building on another mod (its cards in your packs, decks or effects): the Mod Maker's **Dependencies** page takes that
  mod's ZIP. It goes in `requires`, its cards and archetypes join the Maker's lists, its files stay in a read-only tab
  of their own, and "Test in game" sends it along (the game loads it for the test without installing it). Your ZIP does
  not include it: players install both.
- `options` (up to 20): settings players change with the Mod Manager's "Options…" button. Each has an `id` (lowercase
  letters, digits and `_`), a `label`, a `type` (`bool`, `choice` with its `choices`, or `number` with `min` and
  `max`), a `default` and an optional `hint`. Entries that break these rules are dropped. New values apply after a
  restart and are kept with the installed mod. Rules, events, boss rules and levels read them with the `option`
  condition (see Run rules). Online rooms pair only players who use the same values.
- `variables` (up to 50): numbers the mod keeps. `id` is a lowercase letter, then lowercase letters, digits or `_`
  (up to 40); `start` (default 0), `min` and `max` are optional. Without `"keep": true` each run has its own value
  (a new run starts again); with it the value is kept on the device across runs. An action changes them with
  `"var": {"name": "stars", "add": 1}` (less than 0 takes away) or `{"name": "stars", "set": 5}` (or a list of these),
  in events, menu buttons and run rules; the `var` condition reads them; any event or menu text (title, text,
  button, banner, message, bubble) shows one with `{var:stars}`. A text in the same action as the change shows the new
  value, and an open menu redraws with the new values. Undeclared names are this run's, starting at 0.
- `changelog` and `updateUrl`: see below.

### Patch notes and updates

- **Patch notes:** `changelog` in mod.json (a list of `{"version", "date", "notes": [...]}`), else `changes.json` in
  the mod (the same list, or `{"versions": [...]}`), else `CHANGES.md` (`## 1.2.0 (2026-12-09)` headings with
  `- note` lines). After a player installs another version, the next start shows "What's new in <mod> v<version>"
  once, with the notes of every version since the one they had.
- **updateUrl:** updates come from **GitHub only** (the game cannot reach other sites). Use one of:
  - **The mod's GitHub repository** (easiest), `https://github.com/<you>/<repo>`. Publish each version as a GitHub
    release: the tag is the version (`v1.2.0` or `1.2.0`), attach the mod ZIP to it, and the release text becomes the
    update notes. The game reads the latest release and checks the ZIP against the SHA-256 GitHub records for it.
  - **An update file on GitHub** (a `raw.githubusercontent.com` or `github.com` address):
    `{"version": "1.2.0", "url": "https://github.com/<you>/<repo>/releases/download/v1.2.0/my-mod.zip", "notes": "What changed", "sha256": "<hex of the ZIP>"}`
    (`sha256` is optional). The ZIP must be on GitHub too.

  The game reaches GitHub directly or through `gh-proxy.org` (for players where GitHub is blocked). Any other
  address is reported in the Mod Manager ("updates must come from GitHub") and never contacted.

- The game checks each mod at most once a day, a few seconds after the title screen is up; it never holds up the
  start and does not check during a Maker test. The Mod Manager then offers "Update to vX": it downloads the ZIP,
  checks its sha256, id and version, and opens the normal install window with "What's new". It also has "Update
  automatically: On/Off" and "Check for updates". An update that adds or changes code must be trusted again.
- In the Mod Maker, Mod info has a patch-notes editor and the update address. With a repository address,
  "Get the release ZIP…" exports the ZIP to attach to a release tagged `v<version>`; with an update-file address,
  "Write the update file…" exports the ZIP and its update file with the sha256.

### Sharing mods: GitHub links

Players can install a mod from a GitHub link instead of a `.zip` file: the Mods window has a link field under its
buttons ("Or paste a mod's GitHub link"), with no server of the game's own.

- **A repository** (`https://github.com/<owner>/<repo>`): the game takes the `.zip` attached to its latest release,
  checked against GitHub's SHA-256.
- **A `.zip` file on GitHub**: a release download or a `.zip` in a repository.
- Only GitHub works: Google Drive, Dropbox, MEGA and other sites block downloads from other pages (and the game only
  reaches GitHub, through `gh-proxy.org` where needed), so their links are refused with that reason.
- Every download opens the normal install window ("This mod contains code" and the save choice included). Publishing
  a mod as a GitHub release (see **updateUrl** above) gives it updates too.

## Changing game data: add, change, remove

Every JSON file a mod ships uses the same shape:

```json
{ "add": [ { "id": "...", ... } ],
  "change": { "<id>": { "field": "new value" } },
  "remove": [ "<id>" ] }
```

- Inside `change`, an object merges into the old value, `null` deletes a field, and a list is edited item by item
  with `{"+": [items to add], "-": [items to take out]}`. Anything else replaces the old value.
- `{"replace": <whole value>}` replaces a file's value completely.
- `data/<name>.json` in a mod patches the game's `data/<name>.json` with these rules (for lists the game keeps
  elsewhere: archetypes, banlist, opponents' tiers...). `data/decks/index.json` maps deck names to files.

## Cards: cards/cards.json

When two mods add a card with the same ID, both load: the card of the mod later in the load order is the one the game
uses (its text, data, script and picture), and the packs and decks both mods name for it keep it.

A new card or relic may have `"folder": "Dragons"`: the Mod Maker groups its Cards and Relics lists by it (collapsible,
renamable folders); the game ignores it.

```json
{
  "add": [
    {
      "id": 201100002,
      "name": "Gust Sprite",
      "type": "Flip Effect Monster",
      "race": "Winged Beast",
      "attribute": "WIND",
      "level": 2,
      "atk": 300,
      "defense": 400,
      "desc": "",
      "effects": [
        {
          "kind": "activated",
          "conds": [{ "k": "flip" }],
          "acts": [
            {
              "k": "move_target",
              "side": "both",
              "zone": "field",
              "kind": "monster",
              "n": 1,
              "to": "hand"
            }
          ]
        }
      ],
      "packs": [{ "pack": "EN-LOB", "rarity": "Rare" }, "MOD-SKY"],
      "decks": [{ "deck": "opponent-22-tier-1", "copies": 2 }]
    }
  ],
  "change": {
    "40640057": { "atk": 500, "data": { "attack": 500 } }
  }
}
```

- **IDs:** use your own range between 201,000,000 and 299,999,999 so mods do not clash (191,000,000 to 200,999,999
  are the game's randomized cards: the loader refuses them, and the Mod Maker moves them when it opens the mod). Two mods that add the same
  ID cannot be on together (the game names both).
- **Cards from EDOPro:** a card EDOPro has and the game does not keeps its official ID (any ID outside the ranges
  above). Give it `data` with EDOPro's numbers (`type`, `race`, `attribute`, `setcodes`, `alias`); the game already
  ships EDOPro's official script for almost every such card, so the card needs no script of its own (a script in
  `cards/scripts/` would make players trust the mod). The Mod Maker's **Add cards** window does all of this from a
  pasted list of IDs, names or a `.ydk`: it fills the card from EDOPro's database, fetches its full-size picture
  (YGOPRODeck's, through the Maker site; EDOPro's smaller one when YGOPRODeck has none) and, for the very few cards
  the game has no script for, the script from Project Ignis's CardScripts. A card whose effect makes tokens brings
  those tokens too, as Token cards with their official IDs (the game's own tokens are already in every duel). So do
  the deck, pack and card-list imports. Synchro, Xyz, Pendulum and Link Monsters are in its list.
- **Packs from `.ydk` files:** the Packs page's **Make packs from .ydk files** button makes a pack of each `.ydk`
  (or puts its cards in one of the mod's or the game's packs). Cards the game or the mod has are used as they are;
  cards only EDOPro has are added to the mod as **Add cards** adds them. A `.ydk` has no rarities: by default its Main
  Deck cards are Common and its Extra and Side Deck cards Rare, so put a pack's rare cards under `!side`. It then lists
  the cards it added and the ones it could not find.
- **Export for EDOPro:** the Maker's **Export the cards for EDOPro** button writes the mod's own cards (201,000,000 to
  299,999,999) as an EDOPro card pack to unzip in an EDOPro folder: `expansions/<mod>.cdb`, `expansions/pics/` and
  `expansions/script/` (cards made from blocks load `randomizer.lua`, which comes with them).
- **Custom cards from JSON:** the Maker's **Import custom cards (JSON)** button takes a JSON list of cards (a
  `cards.json`, a plain list, or YGOPRODeck-style `{"data": [...]}`, with `type` as words or EDOPro's numbers), their
  pictures (`<id>.jpg` or `.png`, whole card pictures) and scripts (`c<id>.lua`), picked together or inside ZIPs. A card
  with a game card's ID gets a free ID of the mod's own (its picture and script follow it). Synchro, Xyz,
  Pendulum and Link Monsters come in (they are summoned by their scripts; YGOPRODeck's `scale`, `linkval` and
  `linkmarkers` are read). A Fusion Monster or Ritual Spell
  with no script of its own gets its summon from its text: the Fusion Materials of its first line (`"Card A" +
  "Card B"`, `2 Dragon monsters`, `1 "Elemental HERO" monster`...) and the Ritual Monster a Ritual Spell names (or
  the one whose text names the Spell). What the Maker cannot read is listed, to set in the card.
- **type:** `Normal Monster`, `Effect Monster`, `Flip Effect Monster`, `Fusion Monster`, `Ritual Monster`,
  `Ritual Effect Monster`, `Spirit Monster`, `Toon Monster`, `Union Effect Monster`, `Gemini Monster`, `Token`,
  `Spell Card`, `Trap Card`, and `Synchro Monster`, `Synchro Tuner Monster`, `Xyz Monster`, `Pendulum Normal Monster`,
  `Pendulum Effect Monster`, `Link Monster`. Any other monster type in words (`Synchro Pendulum Effect Monster`...)
  loads when `data.type` gives its EDOPro type number. Synchro, Xyz, Pendulum and Link Monsters load and go in the
  Extra Deck (Pendulums in the Main Deck); their summons come from their scripts (EDOPro's official script for a real
  card), and the duel's own selection windows pick the materials. The game has no screens or CPU plans of its own
  for them yet, so test such cards in a duel. A Pendulum Monster is played as a monster only: there are no Pendulum
  Zones, so no Scales or Pendulum Summons. `data` holds its Scales (`lscale`, `rscale`) and a Link Monster's arrows
  (`link_marker`: the sum of Bottom-Left 1, Bottom 2, Bottom-Right 4, Left 8, Right 32, Top-Left 64, Top 128,
  Top-Right 256); a Link Monster's `level` is its Link Rating and it has no DEF.
- **Fusion Materials:** a `Fusion Monster` lists them in `materials`, one entry per material: `{"k": "code", "v": <card ID>}`
  (that card), `{"k": "race", "v": "Dragon"}` (any monster of a Type), `{"k": "attr", "v": "DARK"}` (any monster of an
  Attribute), `{"k": "normal"}` (any Normal Monster), `{"k": "low"}` (Level 4 or lower) or `{"k": "high"}` (Level 5 or
  higher). At least 2. "Polymerization" and other Fusion Spells then Fusion Summon it, and the card text starts with
  them (`"Koumori Dragon" + 1 Dragon monster`). The Mod Maker's "Fusion Materials" box on a Fusion Monster sets these.
- **When Chain sometimes asks:** `"chain_ask": ["summon", "attack"]` makes the game's Chain sometimes setting ask
  about this card at those moments only (when it can really be activated): `any` (whenever possible), `summon`,
  `attack`, `damage_step`, `chain` (in answer to a chain), `before_battle` (end of the opponent's Main Phase 1),
  `battle_start`, `draw_phase`, `standby`, `end_phase`, `set`, `destroyed`, `to_grave`, `damage`, `recover`, `draw`,
  `position`. `"chain_ask_turn": "mine"` or `"theirs"` limits them to one player's turns. Without `chain_ask` a card
  your mod adds asks whenever it can be activated when a monster is Summoned, an attack is declared or an effect is
  activated (as `["summon", "attack", "chain"]`); a game card you change keeps the game's rules. Chain always and No
  chain are not changed. The Mod Maker's card screen sets these.
- **Ritual Spells:** a `Spell Card` with `race` `Ritual` names the Ritual Monster it summons in `ritual_for` (its ID);
  the player Tributes monsters whose Levels add up to that monster's Level. Its effect blocks happen right after the
  Ritual Summon. In the Mod Maker, a Ritual Monster's "Ritual Spell" box makes one for it or picks one of the mod's.
- **Tokens:** a `Token` card is made only by card effects (`Duel.CreateToken(tp, <its id>)` in a card script). Give it
  its name, Type, Attribute, Level, ATK and DEF; it goes in no pack or deck and stays out of the Collection.
  Effect blocks that make a token pick which one: the generic ones (`token_ss`, `tokens_ss_per_opp_monster`,
  `token_summon_attack`, `union_equipped_kill_token`) hold its code and stats (`tcode`, `n`, `def_n`, `level`, `race`,
  `attr` for `token_ss`), and the ones with a token of their own (`wicked_token`, `scapegoat_tokens`, `ojama_tokens`...)
  make another one with `tk` (its ID) and `tk_name`, `tk_atk`, `tk_def`, `tk_level`, `tk_race`, `tk_attr`. The Mod
  Maker's "token" box on those blocks fills all of this in from your Token cards or the game's tokens.
- **race:** a monster's Type (`Dragon`, `Winged Beast`, `Beast-Warrior`...). For a Spell: `Normal`, `Quick-Play`,
  `Continuous`, `Equip`, `Field` or `Ritual`. For a Trap: `Normal`, `Continuous` or `Counter`.
- **attribute:** `DARK`, `LIGHT`, `EARTH`, `WATER`, `FIRE`, `WIND` or `DIVINE`.
- The engine data is filled in from these fields. Give `"data": {...}` (EDOPro's numbers) only for something they
  cannot say.
- **archetypes:** a card is in every archetype its name says, like real cards: "Red-Eyes Inferno Dragon" is a "Red-Eyes"
  card with nothing set. That holds for the EDOPro archetypes real cards follow by name (`data/archetype-names.json`,
  flag `1`); names that say little ("King", "Knight", "Angel") count only when the card lists them. `archetypes` adds
  more: EDOPro set codes (`59` is "Red-Eyes") or names. A name EDOPro does not have is a **new archetype** of the mod
  ("Shadow Knight"): it gets a set code of its own (the same in every mod), and every card of the mod whose name holds
  it joins it. A list of names at the top of `cards/cards.json` (`"archetypes": ["Shadow Knight"]`) makes new
  archetypes without picking them on a card. `"archetypes_by_name": false` keeps a card to the ones it lists. A card is
  in 4 archetypes at most (EDOPro's limit), the ones it lists first. Relics (`set:<name>`), card effect blocks (the
  `setcode` setting of blocks that pick cards) and Lua scripts (`c:IsSetCard(code)`) can name any of them. The Mod
  Maker's Archetypes field picks them by name and makes new ones.
  Cards that search like "E - Emergency Call": the `search_sel` block ("add {n} {filter} from your {zone} to your
  hand") with an archetype in `setcode` searches that archetype, a mod's own included; the `search_named` block ("Search
  by card name") searches the cards it names (`names` or `codes`).
- **subtype** (monsters, Discord Dec 19): a kind of monster like Toon or Spirit, as `"subtype": "Manga"`. `Spirit`,
  `Toon`, `Union`, `Gemini`, `Tuner` and `Flip` give the card that Type for real (cards that look for Tuners find it).
  Any other name (up to 30 letters, no `/` or brackets) is the mod's own subtype: the type line says it
  ("[Dragon/Manga/Effect]"), the inspect window shows it, and it is an archetype of that name (its first one), so
  relics (`set:Manga`), card effect blocks (`setcode`) and Lua (`c:IsSetCard(code)`) pick these cards by it. What the
  subtype does (a Spirit's return to the hand, say) comes from the card's own effect. The Mod Maker's Subtype box sets it.
- **Real cards in your archetype:** a card of the game can join archetypes on top of the ones it has: in `change`,
  `"6285791": {"archetypes": ["The Wicked"]}` puts The Wicked Worm Beast in the mod's "The Wicked" as well as in "Worm".
  Names (your own archetypes or EDOPro's) and set codes both work. Everything that asks for the archetype then finds
  the card: Lua's `c:IsSetCard(code)`, effect blocks (`setcode`), relics (`set:The Wicked`) and Fusion Materials by
  archetype. The inspect window says it under the card's text. It holds while the mod is on. The card keeps its own
  archetypes first and is in 4 at most (EDOPro's limit): one that does not fit is left out, and the Mod Maker's Check
  page and the Mods window say so. When several mods put archetypes on the same card, all of them count, in load order,
  up to the 4. In the Mod Maker: Cards → Archetypes lists every custom archetype, yours and those of the
  mods yours requires: its set code (with a Copy button), whether the code is given or made from the name, how many cards
  are in it, and any other archetype on the same code. "All archetypes and set codes…" under a card's Archetypes field
  opens the same list. Open an archetype to add or take out cards, the game's too. A changed game card has an Archetypes box as well, which
  also offers EDOPro's archetypes.
- **An archetype's set code:** made from its name unless the mod gives one. With no code: in the Mod Maker, Archetypes
  → "New archetype…" on a card has a "Set code" box (the same dialog with an archetype the mod already has changes its
  code). In `cards/cards.json`: `"archetypes": [{"name": "Crew Member", "code": "0xa42"}]` (a number or `"0x..."`; plain
  names and `{name, code}` mix in the list). Give one when your Lua scripts use the code (`c:IsSetCard(0xa42)`), so it
  never depends on the name, or when the Mod Manager says two archetypes share one: two different names on one code
  (made or given, in one mod or across mods) would be one archetype in the duel, so the Mod Manager lists each clash
  with both mods. `0xa00` to `0xfff` is free of EDOPro's archetypes; EDOPro's own codes are refused (`0x3b` is
  "Red-Eyes"), and a new sub-archetype of one (`0x103b`) is fine. Every mod that uses the name gets the given code: two
  mods' "Crew Member" stay one archetype. A name given two codes keeps the first mod's. Relic blocks (`set:Crew
Member`) and Fusion materials by archetype follow the code by themselves; card effect blocks save the code, and the
  Mod Maker moves them to the new one when the dialog changes it (Lua scripts are yours to change).
- **Art:** `cards/art/<id>.jpg` (or `.png`; EDOPro's `pics/<id>.jpg` works too). The same path also replaces an official card's picture (the whole card).
  To change only an official card's artwork, the Mod Maker's "Only the artwork" on a changed game card puts your
  picture into the card's own art box and saves the result there; its name, frame and text stay official.
- **Effects without code:** `effects` is a list of effects built from the game's blocks (`data/randomizer/BLOCKS.md`,
  the same blocks that rebuild the game's real cards). Each effect has `kind` (`activated`, `continuous` or `rule`)
  and lists `conds`, `costs`, `acts`, `limits`, `others`. Leave `desc` empty and the game writes the card text from
  the blocks, and translates it into every language. A block the game does not know is reported and the card has no
  effect. The Mod Maker edits these as drag-and-drop blocks ("Edit effects as blocks…" on a card), and can start from
  any of the game's real cards.
- **Tribute Summons:** `requires_tributes` ("Requires {n} Tributes to Normal Summon/Set", any Level) is then the only
  way to Normal Summon or Set the card; `tribute_summon_n` ("You can Normal Summon this card by Tributing {n}
  monsters") adds a way besides its usual Tributes. Put them in a `continuous` effect. For what happens next, the
  timing `tribute_summoned_n` ("If this card is Tribute Summoned by Tributing {n} monsters"; `"mandatory": true` makes
  it forced, without "You can") or `tribute_summoned` (any number), with the actions `self_base_atk_set` /
  `self_base_def_set` (its original ATK/DEF becomes {n}), `self_base_atk_tributes` / `self_base_def_tributes` (the
  combined original ATK/DEF of the monsters Tributed for its Summon) and `self_atk_per_summon_tribute` (gains {n} ATK
  for each of them). Example: "You can Normal Summon this card by Tributing 1 monster. If this card is Tribute Summoned
  by Tributing 1 monster: This card's original ATK becomes 1800." is `{"kind": "continuous", "acts": [{"k":
"tribute_summon_n", "n": 1}]}` and `{"conds": [{"k": "tribute_summoned_n", "n": 1, "mandatory": true}], "acts":
[{"k": "self_base_atk_set", "n": 1800}]}`.
- **Coin tosses and die rolls:** one of these in an effect's `others` wraps its actions. `{"k": "coin"}` runs the
  actions on Heads and its `tails_acts` (a list of action blocks) on Tails; `coins` (1-5) and `heads` (how many must be
  Heads, all when left out) toss several coins. `{"k": "call"}` is a called toss: a right call runs the actions, a
  wrong one runs `tails_acts`. `{"k": "dice_mult"}` multiplies the actions' amounts by a six-sided die. `{"k":
"dice_branch", "bands": [{"lo": 1, "hi": 2, "acts": [...]}, {"lo": 3, "hi": 6, "acts": [...]}]}` runs the actions of
  the range the die lands in (ranges may not share a result; a result no range covers does nothing). A range may also
  have its own `costs` and `limits`: the costs are paid when that result comes up ("1-2: Pay 500 LP, and if you do,
  draw 2 cards"; nothing happens if they cannot be), and only paying LP, discarding, sending from the hand,
  banishing, milling and Tributing work there. Its limits are `opt`/`hopt` (once per turn) or `once_duel`, counted per
  card name, and the locks `no_bp`, `no_ss` and `self_no_attack` for the rest of the turn. Only activated effects
  toss or roll, once per effect. In the Mod Maker these are the blocks under "Others", with slots for the Tails
  actions and for each range's actions, costs and limits.
- **How long an ATK/DEF change lasts:** `stat_mod_all`, `stat_mod_target` and the other blocks that end "until the End
  Phase" take a `duration`: `end_phase` (when left out), `opp_turn` (until the end of your opponent's turn),
  `battle_phase`, `your_standby` (until your next Standby Phase), `your_next_turn` or `permanent`.
- **Which cards:** the newer blocks (`count_cards`, `banish_cards`, `target_negate`...; the full list with every setting
  is `data/mod-blocks.json`) take the same filter, every part optional: `kind` (`monster`, `spell`, `trap`, `st`),
  `frame` (`normal`, `effect`, `fusion`, `ritual`, `flip`, `spirit`, `toon`, `union`,
  `gemini`, `tuner`, `synchro`, `xyz`, `pendulum`, `link`), `stype` (`quick`, `continuous`,
  `equip`, `field`, `counter`...), `attr`, `race`, `setcode`, `names`, `level_eq`/`level_min`/`level_max`,
  `atk_eq`/`atk_min`/`atk_max`, `def_eq`/`def_min`/`def_max`, `mentions` (a card ID its text names, with the name in
  `mentions_name`), `pos`, `faceup`. `{"k": "banish_cards", "n": 2, "race": "Zombie",
"level_max": 4}` is "banish 2 Level 4 or lower Zombie monsters from your GY".
- **What a card mentions:** a card made from blocks mentions every other card its text names in quotes, and `mentions`
  finds it. A card with its own Lua lists them itself (`s.listed_names={5405694}`).
- **Total ATK, DEF or Level:** the condition `total_stat` adds up your monsters: `stat` is `ATK`, `DEF` or `Level`, and
  `zone` is `mzone` (when left out), `gy` or `banished`.
- **Monsters as Continuous Spells, and Equip Spells that banish:** the action `place_as_spell` puts a monster face-up in
  your Spell & Trap Zone as a Continuous Spell (`zone`: `self` for this card, `mzone`, `hand`, `deck`, `gy`...). The
  always-on `equip_battle_banish` banishes the monsters the equipped monster destroys by battle.
- **You can activate 1 of these effects:** the action `choose_effect` holds 2 to 5 `branches`, each a small effect of its
  own with `conds`, `costs` and `acts`: `{"k": "choose_effect", "branches": [{"acts": [{"k": "draw", "n": 1}]}, {"costs":
[{"k": "lp", "n": 500}], "acts": [{"k": "damage", "n": 800}]}]}`. A branch that cannot be done is not offered, and
  the CPU takes the one that does the most for it. `pick`: `one` (when left out), `each_once` (each only once per turn)
  or `both_if` with `both_conds` ("or if ..., you can activate all of them, in sequence"). `who`: `you`, `opp` (your
  opponent chooses) or `random`.
- **Actions inside an effect:** `do_if` (`conds`, `acts`, `else_acts`: "if ..., ... Otherwise, ..."), `do_later`
  (`when`, `acts`; `when` is `end_phase`, `your_next_standby`, `next_standby`, `opp_standby`, `your_turn`, `opp_turn`,
  `your_end`, `opp_end` or `turns_later` with `turns`: 1 is the next turn's End Phase; `your_nth_end` and `opp_nth_end`
  count that player's End Phases after activation up to `turns`, this turn's too. "Special Summon this card from
  your GY" works inside it while the card stays in the GY. Older mods have `your_standby`, which still works as before: made
  in your Standby Phase, it happens in that same one), `do_after_paying` (`costs`, `acts`: "you can ..., and if you do, ...") and `reveal_top_card`.
  `"link": "if_done"` on an action writes "and if you do" before it instead of "then", and it only happens when the
  action before it did something.
- **Whole hands:** `discard_whole_hand` (`who`: `you`, `opp` or `both`). With `do_later`: `{"k": "do_later", "when":
  "opp_nth_end", "turns": 2, "acts": [{"k": "discard_whole_hand", "who": "opp"}]}` is "during your opponent's 2nd End
  Phase after activation, your opponent discards their entire hand".
- **Those cards:** after an action that moves, Summons or destroys cards, the next ones can be about the same cards:
  `move_those` (`to`: `destroy`, `banish`, `hand`, `deck`, `grave`, `summon`), `stats_of_those`, `negate_those`,
  `those_cannot` (`what`: `attack`, `effects`, `position`, `tribute`, `battle`, `destroy`), `lp_by_those`, `per_those`
  (`what`: `damage`, `gain`, `draw`) and `those_leave_later`. The condition `those_are`, used in `do_if`, asks what
  they are: "if any of those cards is a Dragon monster, ...".
- **Locks and changes for a time:** `player_cannot` and the always-on `players_cannot` (`who`: `you`, `opp`, `both`;
  `what`: `search`, `draw`, `extra`, `gy_summon`, `deck_summon`, `banish`, `tribute`, `gy_effects`, `hand_effects`,
  `set`), `damage_changes` (`change`: `half`, `none`, `double`), `protect_all`, `negate_all`, `hand_stays_revealed`,
  `all_become_attribute`, `all_become_type`, `switch_all_stats` and `multiply_stats` take the `duration` above.
  `each_time` runs its `acts` every time its `event` happens: "each time your opponent Special Summons a monster until
  the end of this turn, draw 1 card".
- **Cards from the hand, and by themselves:** the always-on `from_hand_if` activates a Spell/Trap from the hand when its
  `conds` are true, and `summon_self_if` Special Summons the monster by itself (`zone`: `hand` or `gy`, with `conds`
  and `costs`). The limits `one_effect_per_turn` and `no_response_by` (`reply`: `monster`, `spell`, `trap`) go on any
  activated effect.
- **Union Monsters:** the always-on `union_stats` (`amount`, `stat`), `union_ability` (`ability`: `twice`, `all`,
  `direct`, `pierce`, `double`, `banish`, `battle`, `effect`, `target`, `spells`, `traps`, `monsters`) and `union_when`
  (`when`: `destroys`, `damage`, `attack`, `attacked`, `main`, with its `acts`) are what the monster equipped with it
  gains. `equip_union_from` equips a Union from your hand, Deck or GY, and `summon_equipped` Special Summons your
  equipped Monster Cards.
- **One block per kind of effect:** the block editor lists one block for "Destroy", "Draw cards", "Discard" and so on.
  The menus on top of the block choose which effect it is, and the other settings follow. Mods made before this open as
  the same blocks and save the same way. A new card or relic starts with an Effect block: only what is inside one is
  saved, and the editor says when a block is outside.
- **Blocks with menus or small blocks:** the two buttons beside the search box choose what the lists show. "Small
  blocks" has one block for each thing an effect can do, in a list for each kind of effect, to chain under each other.
  Both save the same, so you can change at any time. Ready-made effects that copy one real card stay under "Blocks with
  menus"; the search finds them in both.
- **Split a big block:** the block editor's "Split into smaller blocks" button rebuilds a block that does several things
  from smaller ones you can change one by one. The old blocks keep working as they are.
- **Effects with code:** `cards/scripts/c<id>.lua`, an EDOPro card script. Lua is code: players are asked to trust
  the mod. A script also replaces an official card's script. How to write one: "Writing Lua card scripts" below; a
  block the game is missing: "Writing a new effect block".
- **Win animations:** when a card's effect wins the duel (an alternate win condition, `Duel.Win` in its script), the
  game plays the Exodia finale with the cards that won: the ones its effect revealed just before
  (`Duel.ConfirmCards`, as Exodia's script does; only the cards one of them lists in `s.listed_names` when one does),
  else the card whose effect resolved. The game's own Exodia, Final Countdown and Destiny Board keep theirs.
  `"win_animation"` picks another: `pieces` (that finale, the default), `countdown` (the Final Countdown finale with
  the first card), `none` (no finale, the usual end of a duel) or the id of one the mod's code makes (Code, "Win
  animations"). `"win_cards": [ids]` are the pictures to show instead, in order (up to 10). The script can name them
  itself, which wins over these fields: `Duel.Win(tp,WIN_REASON_EXODIA,"my-win")` or
  `Duel.Win(tp,WIN_REASON_EXODIA,"pieces",g)` with the group (or card) to show. EDOPro ignores the extra arguments,
  so the script still works there. Mod Maker: a card's "If its effect wins the duel" panel.
- **packs:** pack ids, or `{"pack": id, "rarity": "Common" | "Rare" | "Super Rare" | ...}`. Common goes in the common
  slots; every other rarity in the rare slot. Any rarity name works and is the card's label when the pack opens; its
  kind sets the shine: Super (Super Rare, Super Parallel Rare), Ultra (Ultra, Ultra Parallel, Ultimate, Gold, Platinum
  Rare) or Secret (Secret, Prismatic Secret, Ghost, Starlight, Collector's, Quarter Century Secret Rare). A pack's
  `"rarities": {"<id>": ["Ghost Rare"]}` does the same for its own cards. The rarity also sets how often the card is
  pulled, against a Rare card's chance: Super 50%, Super Parallel 40%, Ultra 25%, Ultra Parallel and Gold 20%,
  Ultimate 15%, Platinum 12%, Secret 10%, Prismatic Secret 8%, Collector's 6%, Quarter Century Secret 5%, Ghost 4%,
  Starlight 2.5% (other names by their kind). A card's own `"rarity_weights": {"<id>": n}` on the pack wins.
- **decks:** opponent decks by name (`data/decks/index.json`), with `copies` (1-3) and `section` (`main`/`extra`).
- Whole decks: `decks/<file>.ydk` adds or replaces a deck file. With a game deck's file name it changes that
  opponent's deck (the Mod Maker's "Changed game decks" starts from the game's list). The Maker's Deck builder makes
  and tests these decks (see "Testing a deck" at the end).
- **change** edits existing cards. Text and stats are fields (`desc`, `atk`...); what a duel uses is in `data`
  (`attack`, `defense`, `level`...), so change both.

## CPU hints: cpu.json

How the CPU plays a card: the mod's new cards, or any of the game's cards (a game card needs no other change to get a
hint). Every CPU reads them: opponents in runs, Watch CPU Duel, Tag and Draft CPUs and the Mod Maker's deck test.

```json
{
  "cards": {
    "201100001": {
      "activate": "when",
      "when": [{ "k": "opp_monsters", "min": 2 }],
      "priority": 8
    },
    "55144522": { "activate": "never" },
    "201100002": {
      "summon": "set",
      "keep": true,
      "when": [{ "k": "being_attacked" }]
    },
    "201100003": { "targets": "weakest", "fodder": "never" },
    "201100004": { "set": "always", "note": "bait for removal" },
    "201100005": {
      "attack_it": "never",
      "remove_it": "never",
      "note": "burns whoever attacks it"
    }
  },
  "combos": [
    { "name": "Sky line", "with": [201100003], "play": [201100002, 201100001] }
  ]
}
```

Card hints (every field is optional; leave it out, or give `"auto"`, and the game decides as before):

- **activate**: `always` (whenever it can), `when` (only while every condition in `when` holds) or `never`.
- **priority** (1-10, default 5): how early an activated card is played among the CPU's planned plays. It becomes the
  activation score 80 + 4 × priority (84-120). The game's own planned plays sit at 80 and up, so 10 goes before
  almost all of them and 1 after most.
- **set**: `always` (Spells and Traps: Set it rather than activate it from the hand) or `never`.
- **summon**: `attack`, `defense` (face-up Defense Position) or `set` (face-down Defense Position). A priority also
  makes an Attack Position Summon come earlier.
- **targets**: what the card's own effect picks first on the field or in a Graveyard: `strongest`, `weakest`,
  `face_down`, `face_up`, `spell_trap` or `monster`. The opponent's cards always come before the CPU's own; the hint
  orders them.
- **keep**: `true` keeps the card in the hand (not activated, Summoned, Set, Tributed or discarded) until every
  condition in `when` holds. With no `when` it stays in the hand for good.
- **fodder**: as a Tribute or a discard or cost, `first` (use this card first) or `never` (keep it; it is still used
  when nothing else can pay).
- **attack_it** and **remove_it**: how a CPU treats the card while its opponent controls it face-up. `attack_it`:
  `never` (its monsters never attack it, for a card like Yubel that punishes attacks) or `first` (attack it rather than
  another monster, when the attack is a good one anyway). `remove_it`: `never` (its effects pick it last, and it counts
  as worth nothing to destroy, banish or take) or `first` (picked first, worth more). A face-down card has no hint: the
  CPU never reads hidden cards.
- **note**: free text for you; the game ignores it.

Conditions (`when`) are `{"k": "<condition>", ...}`. Every condition also takes `"not": true` for the opposite.

- `opp_monsters`, `own_monsters` (`min`, `max`): the opponent or the CPU controls that many monsters (`min` 1 if
  neither is given).
- `opp_backrow`, `own_backrow` (`min`, `max`): that many Spells and Traps on that side.
- `hand` (`min`, `max`): that many cards in the CPU's hand.
- `lp_below`, `lp_above` (`n`): the CPU's LP are under or over n. `opp_lp_below` (`n`): the opponent's LP are under n.
- `turn_min` (`n`): from turn n.
- `can_win`: the CPU's attacks can win this turn. `opp_stronger`: the opponent has a monster stronger than all of the
  CPU's.
- `my_turn`, `their_turn`: whose turn it is. `being_attacked`: an opponent's monster is attacking.
- `on_field`, `in_grave` (`card`, `side`: `you`, `opponent` or `any`): that card is face-up on the field or in a
  Graveyard.
- `in_hand` (`card`): that card is in the CPU's own hand (never the opponent's). With `keep` and `"not": true` it holds
  cards back while another card waits to be played: `{"keep": true, "when": [{"k": "in_hand", "card": 201100006,
  "not": true}]}` keeps a monster in the hand while card 201100006, which needs an empty field, is still there.
- `their_chain`: the card or effect the CPU would answer (the last link of the Chain) is the opponent's. For a card that
  negates "a card effect that targets it" with no word on whose: without this condition it also negates the CPU's own
  Equip Spells and other effects.

**combos** are `{"name", "with": [ids], "play": [ids]}`. While every `with` card is face-up on the CPU's field, the CPU
plays the `play` cards in that order (Normal or Special Summon, or activate). A step counts as done once that card was
activated this turn or is face-up on the field. Later steps wait (not played, not Summoned) while an earlier step is
still in the hand or on the field. A combo with no `with` starts whenever its first card can be played.

- A winning attack the CPU finds itself beats every hint and combo. The game's own rules for its cards (such as cards
  it always keeps in the hand) still apply, and a hint never makes an illegal play legal.
- Problems (an unknown field, value, condition or card ID, a priority outside 1-10, `when` without conditions) are
  listed in the Mod Manager and the Maker's Check page; the rest of the file still works.
- When two mods hint the same card, the later mod wins field by field.
- Without a cpu.json the CPU plays exactly as before; with one, each decision costs one lookup per card.
- cpu.json is not code (no trust question), but it changes play: a mod with it is not "looks only" (see "What modded
  play changes").
- In the Mod Maker, every card on the Cards page has "How the CPU plays <card>", and the Deck builder page lists every
  hint and can add one to any game card.

## The card randomizer: randomizer.json

The randomizer makes the randomized cards of Random Packs (shops, Absolute Random, Tag and Draft rooms) and of
Copycat's Randomizer loadout. `randomizer.json` changes how it works, without code. Every setting is optional: a
missing one keeps the game's value (the Mod Maker shows it greyed in each empty box). Settings are read once when the
game starts, the same way on every device, so Tag and Draft partners (who run the same mods) still make the same cards
from the same seeds.

```json
{
  "appearance": { "shop_chance": 0.1, "pack_size": 9, "copycat_pool": 1000 },
  "shapes": {
    "kinds": { "monster": 1391, "spell": 418, "trap": 304 },
    "frames": { "normal": 586, "effect": 708, "fusion": 77, "ritual": 20 },
    "spell_types": {
      "Normal": 192,
      "Quick-Play": 43,
      "Continuous": 72,
      "Equip": 85,
      "Field": 26
    },
    "trap_types": { "Normal": 187, "Continuous": 97, "Counter": 20 },
    "levels": { "effect": { "7": 300, "8": 200 } },
    "types": { "Dragon": 400, "Zombie": 0 },
    "attributes": { "LIGHT": 300 },
    "monster_kinds": { "spirit": 0.02, "toon": 0, "union": 0.01 },
    "type_match": 0.9
  },
  "effects": {
    "count_decay": {
      "conds": 0.3,
      "costs": 0.3,
      "acts": 0.62,
      "limits": 0.26,
      "others": 0.08
    },
    "max_pieces": {
      "conds": 2,
      "costs": 1,
      "acts": 2,
      "limits": 1,
      "others": 1
    },
    "effect_chance": { "m_fusion": 0.8, "m_ritual": 0.8, "s_ritual": 0.75 },
    "structure": {
      "m_main": {
        "always_on": 0.35,
        "timing": 0.79,
        "state": 0.02,
        "aura_state": 0.01,
        "cost": 0.19
      }
    },
    "power_decay": { "conds": [0.15, 0.35, 0.8], "costs": [0.12, 0.4, 0.9] },
    "power_mult": [0.8, 1.3, 1.7],
    "crazy": 0.03,
    "stat_jitter": 500,
    "tilt": -3,
    "tilt_per_condition": 1.6,
    "genre_cap": 3,
    "equip_only": 0.55,
    "win_min_conditions": 2,
    "tiers": { "common": 8, "uncommon": 4, "rare": 2, "very rare": 1 },
    "unique_tier": 0.028,
    "families": { "burn": 2, "negate": 0.5 },
    "durations": {
      "end_phase": 6,
      "opp_turn": 2,
      "battle_phase": 1,
      "permanent": 1
    },
    "coin": {
      "coin_tails": {
        "none": 5,
        "damage": 4,
        "skip_turn": 1,
        "mill_opp_gy": 1
      },
      "call_tails": {
        "none": 8,
        "damage": 2,
        "skip_turn": 1,
        "mill_opp_gy": 1
      },
      "amounts": [500, 1000]
    }
  },
  "blocks": {
    "blocks": { "draw": 0, "damage": 3, "coin": 2 },
    "texts": { "damage": "inflict {n} damage to your opponent" }
  },
  "names": {
    "exclude": ["Dark Magician"],
    "exclude_art": [46986414],
    "extra": [201000001],
    "only": [],
    "art_matches_type": true
  },
  "dealer": {
    "real_cards": true,
    "rolled_share": 0.12,
    "whimsy": 0.22,
    "whimsy_copy": 0.9,
    "free_hand_summon": 0.05,
    "hand_cost_share": 0.5
  }
}
```

- **appearance**: `shop_chance` is how often a normal shop puts a Random Pack in its second pack slot (0-1;
  Copycat's Randomizer shops sell only randomized cards anyway). `pack_size` is the cards in a Random Pack (1-15,
  also Absolute Random's and the Tag and Draft rooms' packs). `copycat_pool` is the cards Copycat's Randomizer makes
  at the start of a run (30-3000; more is slower on phones). The Absolute Random relic's rarity is a relic weight
  (weights.json).
- **shapes**: weights only count against each other, and a table you give is merged into the game's (so
  `"kinds": {"trap": 0}` keeps monsters and Spells as they are and drops Traps).
  - `levels` is per monster frame (`normal`, `effect`, `fusion`, `ritual`) and Level 1-12. ATK and DEF then come from
    real monsters of that Level, and a monster whose effect needs a Tribute Summon is still raised to Level 5 or 7.
  - `types` and `attributes` are weights per Type and Attribute (0 = never). Type and Attribute are still rolled
    together the way real monsters pair them (no WATER Fiends), so turning off every Attribute a Type has removes
    that Type.
  - `monster_kinds` is the share of Effect Monsters made as Spirit, Toon or Union (0-1, together at most 1; 0 turns
    the kind off).
  - `type_match`: how often a monster is the Type or Attribute its own effect names.
- **effects**:
  - `count_decay` (0-0.95): how fast more pieces get rarer, per kind of piece (conditions, costs, actions,
    restrictions, others = coins, dice and upkeep). `max_pieces`: the most of each in one effect (0-5, actions 1-5).
  - `effect_chance`: how often Fusion and Ritual Monsters have an effect, and Ritual Spells an extra one.
  - `structure`, per card frame (`m_main`, `m_fusion`, `m_ritual`, `s_normal`, `s_quick`, `s_cont`, `s_equip`,
    `s_field`, `s_ritual`, `t_normal`, `t_cont`, `t_counter`): the chances an effect is always-on, has a timing, a
    condition, (always-on) a condition, a cost.
  - `power_decay` and `power_mult` make costs and conditions likelier on strong effects (ordinary, strong, very
    strong).
  - `crazy`: the share of cards allowed to be stronger than real cards. `stat_jitter`: how much rolled ATK changes
    vary. `tilt`: how much amounts lean to the low end (0 = even); `tilt_per_condition`: how much each condition
    raises them. `genre_cap`: the most effect category icons on one card. `equip_only`: how often Equip Spells name
    what they equip to. `win_min_conditions`: the conditions an instant win needs.
  - `tiers` and `unique_tier` weigh the hand-made blocks by rarity. `families` multiply whole families of effects
    (gamble, burn, gain LP, draw, search, special summon, destroy, bounce, banish, negate, stats, position, discard,
    mill, control, attack lock, piercing/direct, upkeep).
  - `durations`: how long ATK/DEF changes last. `coin`: what a lost toss or a wrong call does (weights) and the
    damage it deals.
  - Most of these shape **rolled** cards. With the real-card dealer on (the game's way) most cards copy real cards'
    layouts, so turn `dealer.real_cards` off, or raise `rolled_share`, for them to shape every card.
- **blocks**: `blocks` gives any block (the Maker lists them all, with how many real cards use each) a multiplier:
  2 = twice as often, 0.5 = half. **0 turns it off**: it is never rolled or dealt, and no real-card layout that keeps
  it whole is dealt. A block another one always brings with it (its "needs") still comes with that one. Dice are the
  blocks `dice_mult` and `dice_branch`. `texts` rewords a block in English; the new text may only use the block's own
  `{placeholders}`.
- **Translating reworded blocks:** other languages translate randomized cards clause by clause, so a reworded clause
  shows in English unless the mod adds its translation in `i18n/random/<lang>.json`:
  `{"units": {"Inflict {n1} damage to your opponent with a loud bang.": "Füge deinem Gegner mit lautem Knall {n1} Schaden zu."}}`.
  A clause is cut at ":", ";", ".", ", then" and ", and if you do,", keeps that separator, and starts with a capital
  letter when it starts a sentence (so one block can need two keys). Numbers become `{n1}`, `{n2}`..., quoted card
  names `"{q1}"`, Types `{r1}`, Attributes `{a1}`. In another language the browser console lists each clause it could
  not translate ("Randomized card clause without a translation: ..."): those are the keys to add.
- **names**: each randomized card takes its name from one card and its picture from another. `exclude` (names) and
  `exclude_art` (pictures) take card IDs or exact names. `extra` adds cards, the mod's own new cards with their
  pictures too. `only` limits names and pictures to those cards (plus `extra`). Each kind (monsters, Spells, Traps)
  keeps at least 10 cards, or the game's list is used and the problem is reported. `art_matches_type: false` lets a
  monster's picture come from any monster instead of one of its Type. The names of Exodia's and Destiny Board's pieces
  are never used.
- **dealer**: `real_cards` (default on) deals most cards from the real cards' layouts, Levels, stats and effect
  pieces, shuffled; off, every card is rolled from the blocks. `rolled_share` mixes rolled cards into the deal.
  `whimsy` and `whimsy_copy` are the chances a dealt effect gets a twist (an extra action, cost or condition, or one
  less), the second when it came out as an exact copy of a real effect. `free_hand_summon` is the share of "Special
  Summon this card from your hand" effects left free; `hand_cost_share` how many of their requirements are costs
  rather than conditions.
- Later mods win, setting by setting (`names` lists add up). A value out of range, an unknown key or an unknown block
  is reported in the Mod Manager and the game keeps its own value. If the settings together leave the randomizer
  nothing to make (every card kind at 0, say), all of them are undone and that is reported.
- The randomized cards' ID range is fixed.
- The Mod Maker edits these on 6 pages in its "Randomizer" group. It cannot make random cards itself: use "Test in
  game" and open a Random Pack.

## Packs: packs.json

```json
{
  "add": [
    {
      "id": "MOD-SKY",
      "name": "Skyborne Legends",
      "common": [23771716, 40387124],
      "rare": [],
      "shop_chance": 0.5
    }
  ],
  "change": { "EN-LOB": { "common": { "+": [201100003] } } }
}
```

- A new pack needs `id`, `name` and its cards (at least nine different ones, with Level 1-4 Normal-Summonable
  monsters, as the game's packs). It joins the shop's random packs; `shop_chance` (0-1) is instead the share of shops that stock it (`1`: every shop,
  in one of its random pack slots). A changed game pack can take one too.
- Which packs a duelist starts a run with is set on the duelist: `starting_packs` in `characters.json`. (Older mods
  give a pack with `"starting": [{"character": 0, "loadout": 0, "copies": 1}]` here; the game still reads it, and the
  Mod Maker moves it to the duelist when it opens the mod.)
- Pack art: `assets/packs/<id>.jpg`.

More pack fields:

```json
{"add": [
  {"id": "MOD-STORM", "name": "Storm Pack", "common": [...], "rare": [...], "price": 50, "characters": [0, "aria"],
   "slots": [{"from": "rare", "count": 1, "rarity": {"Super Rare": 3, "Ultra Rare": 1}},
             {"from": "common", "count": 4},
             {"from": [89631139, 46986414], "count": 1}],
   "unlock": {"achievement": "boss-hunter"}},
  {"id": "MOD-MINI", "name": "Mini Pack", "common": [...], "rare": [...], "cards_per_pack": 5}]}
```

- `price`: coins before discounts (default 35). Discounts, price relics and refunds apply as to the game's packs.
- `admin_only: true`: a pack only an online room's admin may give (Mod Studio). The game has no such admin, so the
  pack is left out.
- `slot_weights` (Mod Studio): one `{"<rarity>": weight}` per card slot, read as `slots` with `"from": "any"`.
  `rarity_draw_weights` alone is one weighting for the whole pack. A pack's own `slots` win. `foil_weights` are
  ignored (the game has no foils).
- `cards_per_pack` (1-30, default 9): the game's pack shape at another size (1 card from the rare list, up to 3
  Normal-Summonable Level 1-4 monsters, the rest commons).
- `slots` (instead of `cards_per_pack`): each slot draws `count` cards `from` `common`, `rare`, `any` or a list of
  card IDs. `rarity` picks the rarity first, by weight, from the rarity names in the pack's `rarities`
  (`{"<id>": ["Ultra Rare"]}`; cards without one count as Common or Rare by their list), then a card of it. No card
  comes twice in one pack. The pack window's odds come from 1,200 seeded openings of the pack, so they match.
- `characters`: only these duelists' shops (and opponents' guaranteed packs) offer it. Their own character pack slot
  is unchanged.
- `unlock`: see "Unlocks" under Achievements. Locked packs are not offered, and the pack window says what unlocks them.
- All of these also work in `change` on a game pack.

## The shop: shop.json

New things to buy, price changes and the shop screen's looks (the Mod Maker's Shop page writes it):

```json
{
  "items": [
    {
      "id": "tent",
      "name": "Healer's tent",
      "text": "Gain 1000 LP.",
      "price": 30,
      "icon": "assets/shop/tent.png",
      "chance": 1,
      "limit": 2,
      "characters": [2, "aria"],
      "unlock": { "achievement": "boss-hunter" },
      "gives": {
        "lp": 1000,
        "lose_lp": 0,
        "coins": 0,
        "cards": [46986414],
        "random_cards": { "from": [89631139], "n": 1 },
        "relic": "mage",
        "reset_rerolls": true
      }
    },
    {
      "id": "trader",
      "name": "Card trader",
      "text": "Trade cards for coins.",
      "menu": "card_trader",
      "button": true
    }
  ],
  "prices": {
    "single": 1,
    "pack": 1.5,
    "deck": 1,
    "relic": 0.8,
    "reroll": 0.5
  },
  "ui": {
    "lines": {
      "welcome": ["Welcome to Pegasus's shop!"],
      "pack": ["Fresh packs!"]
    },
    "keeper": "assets/shop/keeper.png",
    "keeper_name": "Pegasus",
    "background": "assets/shop/bg.jpg",
    "accent": "#bcdff6",
    "labels": { "relics": "Trinkets", "specials": "Specials" },
    "hide": ["buy_all", "reroll"]
  }
}
```

- **items** are sold in a "Specials" row beside the relics. `chance` (0-1) is how often a shop stock has the item,
  `limit` how often one run can buy it, `characters` limits it to those duelists' shops, `unlock` locks it behind an
  achievement (see Unlocks). `gives` is what buying it does; an item without it does what the mod's code does. Not in
  Tag shops yet.
- An item with **`menu`** (a menu ID of your menus.json) is free: tapping it opens that menu, as often as the player
  likes, and it is never bought or sold out (its tile says "Open"; `price`, `limit` and `gives` are not used).
  `"button": true` shows it as a button beside Coin scorecard instead of a tile. The menu's buttons do the rest, with
  costs and trades (see Menus), for example a card trader that buys cards for coins or swaps them for random cards.
- **prices** multiply the game's prices of single cards, packs, decks, relics and rerolls (several mods multiply).
- **ui** changes the screen only: `lines` replace what the shopkeeper says (`welcome`, `reroll`, `pack`, `single`,
  `relic`, `premiumRelic`, `ultra`, `mixed`, `poke`, `empty`; one is picked at random), `keeper` / `keeper_name` his
  picture and name, `background` the shop's background, `accent` the colour of its headings, `labels` the titles
  (`featured`, `general`, `packs`, `relics`, `specials`, `buy`, `reroll`), `hide` parts of it (`reroll`, `buy_all`,
  `singles`, `packs`, `relics`, `balance`, `scorecard`, `relic_ledger`, `tour`, `keeper`).
- **Code:** a trusted mod's `code/python/hooks.py` gets `on_shop_stocked(run, items, rng)` after each new stock (add,
  change or remove items; an item `{"kind": "mod", "id": "...", "name": "...", "text": "...", "icon": "...",
"price": 10, "sold": false, "code": true}` is sold by your code alone) and `on_shop_item_bought(run, item, rng,
obtained)` after any purchase. `code/main.js` gets `api.on('shop', ({root, run, content, addButton}) => ...)` after
  every draw of the shop screen: change `root` as you like, or `addButton('Label', () => ...)` beside the Relics button.

## Starter decks: starter-decks.json

```json
{
  "add": [{"id": "MOD-SD-STORM", "name": "Starter Deck: Storm", "cards": [89631139, 89631139, ...]}],
  "change": {"SDK": {"name": "Starter Deck: Kaiba (Revised)", "cards": [...]}},
  "remove": ["SDJ"]
}
```

- The shop sometimes offers one of these decks; taking it replaces every card the player owns. They are also in the
  Collection, and the Dueling Engine starts from one.
- A new deck needs an `id`, a `name` and 40-60 `cards` (IDs, a card listed once per copy, 3 copies at most). Its box
  picture is `assets/decks/<id>.jpg` (200 × 300; `"art"` names another picture there). The Mod Maker draws one with
  the deck's name when the mod has none.
- `change` takes the same fields for a game deck (`SDY`, `SDK`, `YU`, `EN-SD1`... the Mod Maker lists them);
  `cards` replaces the whole list. `remove` takes game decks out.

## Duelists and loadouts: characters.json

Example: `examples/roster-sample`.

```json
{
  "add": [
    {
      "key": "aria",
      "name": "Aria the Skybound",
      "sprite": "characters/aria.png",
      "background": "characters/aria-background.jpg",
      "pack": "DRAFT-ARIA",
      "starting_packs": ["DRAFT-ARIA", "DRAFT-ARIA", "EN-LOB", "EN-MRD"],
      "starting_relic": "flame",
      "cards": ["Harpie Lady"],
      "race": "Winged Beast",
      "attribute": "WIND",
      "theme": "Winged Beast / WIND",
      "loadout_name": "Skybound",
      "loadouts": [
        {
          "name": "Storm Caller",
          "starting_relic": "spring",
          "supporting_packs": ["EN-PSV", "EN-LON"],
          "unlock_level": 1
        }
      ]
    }
  ],
  "change": { "1": { "starting_relic": "buckler" } },
  "loadouts": {
    "2": [
      {
        "name": "Lucky Gambler",
        "starting_relic": "small",
        "supporting_packs": ["EN-MRL", "EN-PSV"],
        "cards": ["Time Wizard"],
        "unlock_level": 0
      }
    ]
  },
  "roster": { "order": ["aria"], "hide": [24] }
}
```

- **New duelists** need a `key` (how this and other mods name them), `name`, `sprite` and `pack` (their character
  pack, often a new `draft_only` pack in `packs.json` with a `reward_pack`). Pictures are paths under `assets/`:
  ship `assets/characters/aria.png` and write `"sprite": "characters/aria.png"`. `background` is the big picture
  behind the portrait.
- **Card sleeve:** winning a run on Challenge Level 6 with a duelist unlocks their card sleeve (Settings › Display).
  `"sleeve": "sleeves/aria.jpg"` is a new duelist's own (a picture under `assets/`, card-back shaped; 214 × 307 is
  plenty). Without one the game draws one from the portrait over the first signature card's art, once at start.
  Mod Maker: Duelists, "Card sleeve".
- **Duel backgrounds**: `duel_background` on a new duelist, or `"duel_backgrounds": {"9": "duel-aurora",
"storm_mage": "backgrounds/storm-field.jpg"}` for any opponent (a game id or a mod key), is the backdrop behind the
  duel field when they duel. One of the game's eight (`duel` Spiral, `duel-summoning`, `duel-glyphs`, `duel-embers`,
  `duel-stars`, `duel-aurora`, `duel-ripples`, `duel-rays`) or a picture of the mod under `assets/` (.png, .jpg, .webp;
  landscape, about 1920 × 1080), shown as a still picture. Left out, the opponent keeps the game's own backdrop.
  Mod Maker: Opponents & decks (each new opponent's "Duel background", and "Duel backgrounds" for any opponent).
- `starting_packs` (the packs a run starts with, in order; the game's loadouts have 4: the character pack twice, then
  two supporting packs). `"character"` in the list means the duelist's own character pack (`pack`; left out, the
  first pack the list names is the character pack). `starting_relic` (a relic id, or `random`, `random_archetype`, `none`),
  `more_starting_relics` (a list of relics the run also starts with, each rolled like `starting_relic` and never twice the
  same; Challenge LVL -1 starts with none; `starting_relic` may also be a list, its first is the starting relic), `cards` (the
  signature cards every run starts with, by name; a name no card has is left out and shown as a problem), `race`, `attribute`, `theme`, `bonus` and `loadout_name` are the
  same fields the game's own duelists have.
- Optional `starter_core` adds guaranteed cards by name after the signature cards. A loadout can provide its own
  list or use `[]` to clear an inherited list. The core follows the same starting pool and Deck rules as signature cards.
- **As an opponent:** `"opponent": {"decks": ["<tier 1 deck>", "<tier 2 deck>", "<tier 3 deck>"]}` (names from
  `data/decks/index.json` or `.ydk` file names). Optional: `"tiers": [2, 3]` keeps them to those tiers' duels,
  `"boss": false` keeps them out of boss duels. Opponent decks follow no banlist, only the 3-copy rule. Mod Studio's
  `studio_tiers`, `boss_allowed: false` and `deck_alternatives` (the first deck of each tier is played) are read the
  same way.
- A new duelist is unlocked from the start, unless it has `"unlock": {"metric": "won_as:0", "target": 1,
"description": "Win a run with Yami Yugi"}` or `"unlock": {"achievement": "<id>"}` (see "Unlocks" under
  Achievements). `"playable": false` keeps it off the roster.
- **change** edits existing duelists by id (the `id` of the game's characters; 0 is Yami Yugi, 1 Seto Kaiba...).
  `"pack"` gives one a new character pack: their shop offers it, and it takes the old pack's places in every
  loadout's starting packs. `"loadouts": {"0": {...}, "1": {...}}` changes a loadout (0 the main one, 1 the second):
  its `name`, `starting_relic`, `more_starting_relics`, `starting_packs` (a whole list) or `supporting_packs` (the 2 after the character
  pack), `cards`, `starter_core` and `background_card`. `"hide_loadouts": [1, 2, 3]` takes loadouts away (1 the second, 2 and 3 the
  extra ones); the main loadout always stays.
- **loadouts** gives any duelist (by id or key) loadouts 3 and 4: a character has at most 4 (main, alternate and
  two more). Each needs a `name`; `starting_relic`, `more_starting_relics` (a loadout with its own `starting_relic`
  keeps only its own), `supporting_packs` (the 2 packs after the character pack),
  `starting_packs`, `cards`, `starter_core` and `background` replace the main loadout's. `unlock_level` is the Challenge Level to
  beat with that duelist first (0 = open from the start; default 2). An `unlock` (see "Unlocks" under Achievements)
  locks the loadout behind an achievement instead.
- **roster**: `order` puts duelists first on the character screen (ids or keys), `hide` takes duelists off it (not
  Yami Yugi or Seto Kaiba), `"one_loadout": true` leaves every duelist only its main loadout. More than 36 duelists scroll on the character screen.
- New duelists are numbered after the game's own characters. A future game update that adds characters can move
  that number, so the progress of a mod's duelist (levels, unlocks) may not follow it. Mods that add duelists are
  safest on a separate save: suggest one with `"separateSave": true` in `mod.json`.
- Draft Duels show only the first two loadouts for now.

## Relics: relics.json

Example: `examples/relic-sample`.

```json
{
  "add": [
    {
      "key": "storm_charm",
      "name": "Storm Charm",
      "price": 90,
      "effect": "atk",
      "amount": 400,
      "filter": "Winged Beast",
      "tag": "offense",
      "art": "storm-charm.png"
    }
  ],
  "change": { "seal": { "price": 70 } },
  "remove": ["rulebook"]
}
```

- **key**: 2-40 lowercase letters, digits or `_`, not a key the game already uses. Mod relics come after the game's.
- **art**: a picture in `assets/relics/` (square), or a card's name to use that card's art. Without one, a picture at
  `assets/relics/<key>.png` (any image type) is used, else Time Wizard's art as a placeholder.
- **Effects without code:** `effect` is one of the game's effect kinds, with your own `amount` and `filter` (a monster
  Type or Attribute; Types joined with `/`). Examples: `atk`, `def`, `both` (ATK/DEF for your monsters), `normal`
  (Normal Monsters), `tribute` (Level 5+), `small` (Level 3 or lower), `pierce`, `empty_hand`, `solo`, `standby`
  (gain LP each Standby Phase), `burn` (damage each End Phase), `reduce` (less effect damage), `empty_draw`,
  `trap_negate`, `spell_negate`, `phoenix`, `gold` (coins after each victory), `victory_heal`, `enemy_lp`,
  `opening` (extra opening cards). Any effect kind a game relic uses works; relics whose effect is written for that
  one relic only do their effect when the relic itself is owned. Without `description`, the text is written from
  the effect.
- **Effects from blocks (no code):** `blocks` is a list of effects, each `{"when": {...}, "if": [...], "do": [...]}`.
  The game writes the relic's Lua and its text from them (`mod_relic_blocks.py`), so no trust prompt. Example:

  ```json
  {
    "key": "storm_tithe",
    "name": "Storm Tithe",
    "price": 80,
    "blocks": [
      { "when": { "k": "duel_start" }, "do": [{ "k": "gain_lp", "n": 1000 }] },
      {
        "when": { "k": "standby", "whose": "you" },
        "if": [{ "k": "lp_at_most", "n": 4000 }, { "k": "once_per_turn" }],
        "do": [{ "k": "gain_lp", "n": 500 }]
      },
      {
        "when": { "k": "always" },
        "do": [{ "k": "boost_atk", "monster": "Winged Beast", "n": 100 }]
      }
    ]
  }
  ```

  - `when` (one): `duel_start`, `turn_start`, `standby`, `battle_phase`, `end_phase` (`whose`); `summon`,
    `normal_summon`, `special_summon` (`side`, `monster`); `tribute_summon`, `fusion_summon`, `ritual_summon`, `flipped`, `card_set`,
    `attack_declared`, `battle_damage`, `battle_destroyed`, `destroys_by_battle` (`monster` too), `destroyed`, `sent_to_gy`, `banished`, `drawn`,
    `spell_activated`, `trap_activated`, `monster_effect`, `direct_attack`, `attack_targeted`, `added_to_hand` (not by
    drawing), `discarded`, `tributed`, `leaves_field`, `damage_step_end` (at the end of the Damage Step, after
    that side's monster attacked: whether the attack dealt damage, destroyed a monster or neither) (`side`);
    `main_phase` (`whose`); `damage_taken`, `opponent_damaged`, `lp_gained`;
    `always` (while the relic is owned). Leave `when` out (or the Mod Maker's "when" slot empty) and the effect is
    `always`: active during every duel, for relics and curses alike.
  - `card_moves` is any card going from one place to another: `side` (`you`, `opponent` or `either`), `moved_from` (`any`,
    `hand`, `deck`, `extra`, `field`, `mzone`, `st`, `gy`, `banished`), `moved_to` (`any`, `gy`, `banished`, `hand` (not
    by drawing), `deck`, `extra`, `field`) and `cards` (which cards). The side is the player who had the card. A card
    that only changes zone or controller on the field did not move. "It" is the card, as after it left the field.
  - `if` (any number, all must hold): `lp_at_most`, `lp_at_least`, `opponent_lp_at_most`, `opponent_lp_at_least`,
    `monsters_at_least`, `monsters_at_most`, `opponent_monsters_at_least`, `opponent_monsters_at_most`,
    `hand_at_most`, `hand_at_least`, `opponent_hand_at_most`, `opponent_hand_at_least`, `gy_at_least`,
    `opponent_gy_at_least`, `banished_at_least`, `spell_trap_at_least`, `opponent_spell_trap_at_least`,
    `deck_at_most`, `turn_at_least`, `turn_at_most`, `control_atk_at_least`, `opponent_control_atk_at_least` (`n`);
    `lp_lower`, `lp_higher`, `opponent_more_monsters`, `control_monster` (`monster`), `no_spell_trap`, `your_turn`,
    `opponent_turn`, `chance` (`n` = percent), `once_per_turn`, `once_per_duel`, `you_choose`; `control_card`,
    `card_in_gy`, `card_in_hand` (`card`); `control_monsters_of`, `gy_monsters_at_least` (`n`, `monster`);
    `control_level_at_least` (`n`); `field_spell` (a Field Spell is face-up), `battle_phase_now`; `coin_heads` (toss a
    coin: the actions only on heads) and `dice_at_least` (roll a die: only on `n` or higher), not under `always`, summon
    procedures or the moments outside duels; `it_level_at_least`, `it_level_at_most`, `it_atk_at_least` (`n`), `it_is` (`monster`): about
    "it", the monster of the moment (see below).
  - Card blocks work in relics too, as `"c:<block>"`: conditions and costs in `if` (a cost needs `you_choose` before
    it), timings in `when`, actions and `choose_effect` in `do` (blocks held inside one are written without `c:`).
    `once_per_turn` and `once_per_duel` take `times` (up to that many times), `coin_heads` takes `coins` and `heads`, the moments
    take `cards` (a filter as on cards), and random or chosen cards take `many` and `cards`.
  - `do` (in order): `gain_lp`, `lose_lp`, `set_lp`, `damage`, `damage_both`, `opponent_gain_lp`, `draw`,
    `opponent_draw`, `mill_opponent`, `mill_self`, `gy_to_deck` (`n`); `discard_random`, `opponent_discard_random`;
    `search_deck`, `recover_gy`, `revive`, `summon_from_deck` (`monster`); `search_spell`, `search_trap`,
    `recover_spell`, `set_spell_trap`; `boost_atk`, `boost_def`, `lower_atk`, `search_deck_choose` (the player picks a
    Level `n` or lower monster) (`monster`, `n`); `weaken_atk`,
    `weaken_def`, `opponent_boost_atk`, `opponent_boost_def` (`n`); `destroy_random`, `destroy_random_spell_trap`,
    `destroy_opponent_spell_traps`, `destroy_own_random`, `banish_random`, `banish_opponent_gy`, `bounce_random`,
    `opponent_defense`, `opponent_attack_position`; `redirect_attack` (`monster`: the player may move the attack to
    another of their monsters; only with `attack_declared` and `"side": "opponent"`).
  - The player chooses (not a target): `destroy_choose`, `destroy_spell_trap_choose`, `bounce_choose`, `banish_choose`
    (the opponent's cards); `search_choose`, `recover_gy_choose`, `revive_choose` (`monster`); `summon_choose`
    (`monster`, `from`: `hand`, `deck`, `hand_deck`, `gy` or `hand_gy`, Special Summons 1 the player picks); `search_spell_choose`,
    `search_trap_choose`. Also `destroy_highest_atk`, `destroy_all_monsters`, `draw_until` (`n` cards in the hand),
    `gain_lp_per_monster`, `damage_per_monster`, `damage_per_opponent_hand` (`n` each), `token` (see below),
    `boost_atk_turn` (`monster`, `n`), `weaken_atk_turn` (`n`) until the end
    of the turn, and `negate_attack` (only with `attack_declared`, `direct_attack` or `attack_targeted`).
  - `token` Special Summons `n` (1-5) Tokens made to measure. Every setting is optional:
    - `token`: the ID of a Token card. Use one of your mod's own Token cards to give the Tokens its name, picture and
      effects (its card script runs as on any Token); a game Token works too. Leave it out (or 0) for a plain Token:
      Beast/EARTH, Level 1, 0 ATK/0 DEF.
    - `position`: `defense` (the default) or `attack`.
    - `race`, `attr`, `level`: a Type, an Attribute and a Level (1-12) the Tokens take instead of their card's. `own`
      (or level 0) keeps the card's.
    - `atk_from` and `def_from`: where the ATK and DEF come from. `own` (the card's own, the default), `number` (the
      number in `atk` / `def`), `opp_highest` / `own_highest` (the highest ATK or DEF among face-up monsters your
      opponent / you control), `gy_highest` (the highest in your Graveyard), `choose` (a face-up monster you choose
      when the relic acts) or `event` ("that monster": the monster Summoned, attacking or attacked at that moment; only
      with a Summoned, flipped or attack moment). `def_from` can also be `atk`: DEF equal to the Token's ATK.
    - `atk_mult` and `def_mult`: `equal` (the default), `half` (rounded up), `double` or `triple`.

    For example, `{"k": "token", "n": 1, "token": 900000001, "position": "attack", "atk_from": "opp_highest",
"atk_mult": "half", "def_from": "atk"}` makes 1 of your mod's Token 900000001 in Attack Position with ATK equal to
    half the highest ATK among your opponent's monsters, and the same DEF. In the Mod Maker, the "Special Summon ...
    Token" block has a row for each: its Token card menu lists your mod's Token cards first.

  - **"It": the monster of the moment.** At these moments "it" is a monster: the one Summoned or flipped, the
    attacker (`attack_declared`, `direct_attack`, and `damage_step_end` after the battle), the attacked monster (`attack_targeted`), that side's monster in the
    battle (`destroys_by_battle`, `battle_damage`), and the card destroyed, sent to the GY, banished, Tributed or that
    left the field (`destroyed`, `battle_destroyed`, `sent_to_gy`, `banished`, `tributed`, `leaves_field`). With the
    `side` of the moment: `"side": "opponent"` makes "it" your opponent's monster. Its blocks (`do`):
    - On the field (not after it left): `it_gain_atk`, `it_gain_def`, `it_lose_atk` (`n`), `it_pierce`,
      `it_indestructible_battle`, `it_unaffected`, `it_to_defense`, `it_change_position` (Attack to Defense or Defense
      to Attack; a Set monster is flipped face-up in Attack Position), `it_negate` (its effects), `it_cannot_attack`
      (this turn).
    - `it_move` (`dest`): on the field `destroy`, `banish`, `hand` (return it), `deck` (shuffle it in) or `gy`; after it
      left, `banish`, `add_hand`, `deck` or `summon` (Special Summon it to your field). Not from a Graveyard under
      Necrovalley.
    - `it_damage`, `it_gain_lp` (`mult`: `equal`, `half` or `double` its ATK, as it was on the field), and
      `it_copy_from_deck` (Special Summon 1 monster with its name from your Deck).
    - `foe_move` (`foe`: `destroy`, `banish`, `hand`, `deck`): the other monster of the battle ("the opposing
      monster"), at `attack_declared`, `attack_targeted`, `battle_destroyed`, `destroys_by_battle`, `battle_damage` and
      `damage_step_end` (if it is still on the field).
  - **Amounts:** `gain_lp_event` (gain LP `mult` that damage: at `battle_damage`, `damage_taken`, `opponent_damaged`),
    `damage_event` (inflict damage `mult` that amount: at `battle_damage`, `damage_taken`, `lp_gained`),
    `gain_lp_difference` (half the difference between both players' LP), `hand_refresh` (shuffle your hand into the
    Deck, then draw as many). `boost_atk_per` (`monster`, `n`, `count`) and `weaken_atk_per` (`n`, `count`): ATK for
    each card counted by `count`: `hand`, `gy`, `gy_monster`, `banished`, `monster`, `spell_trap` (yours),
    `opp_hand`, `opp_monster`, `opp_gy` (your opponent's); under `always` the count is kept up to date.
  - Only under `always` (they last as long as the relic is owned): `pierce`, `extra_attack`,
    `indestructible_battle`, `indestructible_effect`, `extra_normal_summon` (`monster`); `halve_battle_damage`,
    `no_battle_damage`, `double_battle_damage`, `no_effect_damage`; `cannot_be_targeted` (by the opponent's card
    effects), `direct_attack_all` (`monster`); `extra_draw` (`n` more cards in the Draw Phase);
    `double_battle_damage_taken` (battle damage you take is doubled), `double_effect_damage` (effect damage your
    opponent takes is doubled), `indestructible_spell_trap` (your Spells and Traps cannot be destroyed by your
    opponent's card effects); `extra_attacks_n` (`monster`, `n`: up to 2-5 attacks during each Battle Phase).
  - `whose` is `you`, `opponent` or `each`; `side` is `you` or `opponent`; `monster` is `any`, a Type, an Attribute,
    a kind (`kind:normal`, `kind:effect`, `kind:fusion`, `kind:ritual`, `kind:token`, `kind:low` = Level 4 or lower,
    `kind:high` = Level 5 or higher), or an archetype as `set:<name>`
    with an archetype's name (`"set:Harpie"`: "Harpie" monsters, by their set code): any EDOPro archetype, or one of a
    mod's own (see **archetypes** on cards).
  - `always` takes only these lasting blocks, ATK/DEF changes and shop blocks, and no once-per or chance.
  - **100 ideas:** `docs/modding/RELIC_IDEAS.md` has 100 relics made of these blocks, each with its text and its
    blocks to copy (made and checked by `tools/relic_ideas.py`).
  - **Outside duels** (no Lua):
    - Shop blocks under `always`, with no `if`: `shop_discount` (`n` = percent), `extra_relic_slot`, `duel_coins`
      (coins after each victory), `interest` (percent of held coins, 90 at most in all), `victory_heal`,
      `extra_reward_card`, `pack_refund`, `purchase_copy` (percent chance per bought card), `coin_heal`. They add to
      the same totals as the game's own relics (Bargain, Treasure Map, Golden Urn...), so they stack with them.
    - Moments: `duel_won`, `boss_won`, `duel_lost`, `acquired` (when the player gets this relic), `shop_opened`,
      `shop_rerolled`, `item_bought`, `relic_bought`, `pack_bought`, `single_bought`. They take `gain_coins`,
      `lose_coins`, `gain_coins_percent`, `heal_run`, `lose_lp_run` (`n`; never below 1 LP) and `reset_reroll`
      (the next shop reroll is free again), and only a `chance` condition.

    ```json
    {
      "key": "haggler",
      "name": "Haggler's Charm",
      "price": 90,
      "blocks": [
        {
          "when": { "k": "always" },
          "do": [
            { "k": "shop_discount", "n": 10 },
            { "k": "extra_relic_slot", "n": 1 }
          ]
        },
        {
          "when": { "k": "pack_bought" },
          "if": [{ "k": "chance", "n": 25 }],
          "do": [{ "k": "gain_coins", "n": 10 }]
        }
      ]
    }
    ```

  - **Summon procedures** (relics like Blue-Eyes Radiance): the `when` block `summon_procedure` or
    `summon_procedure_ignoring` (`card`: a card name; `from`: `hand`, `deck`, `hand_deck`, `gy` or `hand_gy`) gives each
    copy of that card a way to be Special Summoned ("ignoring its Summoning conditions" with the second one). The player
    sees it as a Special Summon of that card, from the hand or Deck like any other. Its `if` blocks are conditions,
    `once_per_turn` / `once_per_duel` and costs, paid in order as the summon starts: `cost_send` (`n`, `card`,
    `from_field`: `hand_field`, `hand` or `field`), `cost_send_monster` (`n`, `monster`, `from_field`), `cost_tribute`
    (`n`, `monster`), `cost_discard`, `cost_banish_gy` (`n`, `monster`), `cost_lp` (`n`). With no free Monster Zone, a
    cost that can take a monster from the field takes one there first. Its `do` blocks act after the summon starts: any
    regular action, and the "it" blocks for the summoned monster: `it_unaffected` (unaffected by other card effects
    until the end of your opponent's next turn), `it_gain_atk`, `it_gain_def` (`n`), `it_pierce`,
    `it_indestructible_battle`. The "it" blocks also work in the "When ... is Summoned" moments (`summon`,
    `normal_summon`, `special_summon`, `tribute_summon`, `fusion_summon`, `ritual_summon`, `flipped`): "it" is the
    monster that was Summoned. Blue-Eyes Radiance as blocks:

    ```json
    {
      "key": "shining_call",
      "name": "Shining Call",
      "price": 85,
      "blocks": [
        {
          "when": {
            "k": "summon_procedure_ignoring",
            "card": "Blue-Eyes Shining Dragon",
            "from": "hand_deck"
          },
          "if": [
            { "k": "once_per_turn" },
            {
              "k": "cost_send",
              "n": 3,
              "card": "Blue-Eyes White Dragon",
              "from_field": "hand_field"
            }
          ],
          "do": [{ "k": "it_unaffected" }]
        }
      ]
    }
    ```

    Its text: "Once per turn: You can send 3 "Blue-Eyes White Dragon" from your hand and/or field to the GY; Special
    Summon 1 "Blue-Eyes Shining Dragon" from your hand or Deck, ignoring its Summoning conditions. It is unaffected by
    other card effects until the end of your opponent's next turn."

  - **Named cards** (`do`): one card the player names, from one place, sent where `to` says. `card` is a card name;
    the player picks which copy. `named_from_deck` (`to`: `hand`, `summon`, `gy`, `banish`), `named_from_hand`
    (`summon`, `gy`, `banish`, `deck`), `named_from_gy` (`hand`, `summon`, `banish`, `deck`; not under Necrovalley),
    `named_from_banished` (`hand`, `summon`, `gy`, `deck`), `named_from_field` (cards you control: `hand`, `gy`,
    `banish`, `deck`), `named_from_extra` (`summon`, `gy`, `banish`). A monster Special Summoned from the Extra Deck
    this way ignores its Summoning conditions, so it is not properly Summoned (official rules), and the text says so.
    `{"k": "named_from_gy", "to": "summon", "card": "Dark Magician"}`: "Special Summon 1 "Dark Magician" from your GY".
  - **More moments and choices:** `main_phase` (`whose`: at the start of Main Phase 1) and the `if` block `you_choose`:
    the player is asked first ("...: you can draw 1 card"); a "no" does not use up `once_per_turn` / `once_per_duel`.
  - **Card blocks in relics:** a relic's `do` takes the card actions and its `if` the card conditions of
    "Effects from blocks" (cards), written `"c:<key>"` with the same settings: `{"k": "c:destroy_mon"}` (target 1
    monster your opponent controls; destroy it), `{"k": "c:draw", "n": 2}`, `{"k": "c:main1"}`. "You" is the relic's
    owner. Only those that need no card of their own work: about 300 actions and 60 conditions, listed in the game's
    `data/relic-card-blocks.json` and in the Mod Maker's "Card actions" and "Card conditions". Not under `always`,
    not in the moments outside duels.
  - Every block effect that acts shows the relic's picture over the field and flashes its icon.
  - Summon procedures are rules, not moments: in the Mod Maker they are in "Summon rules" and read "Summon rule: You
    can Special Summon ...". To Special Summon a card when something happens, use a `do` block (`named_from_hand`
    with `"to": "summon"`, `revive`, `summon_from_deck`...).
  - The Mod Maker edits these as drag-and-drop blocks ("Build an effect from blocks…" on a relic), with a search box.

- **Effects with code:** `relics/<key>.lua` runs in every duel while the player owns the relic (the player is
  player 0). Lua is code: players are asked to trust the mod. Give a `description`. `Relic.Show()` (its picture over
  the field) and `Relic.Flash()` (its icon flashes) show the player when it acts; examples and the moments that work
  are in "Writing Lua relic scripts" in this guide. Its ATK/DEF changes show in a monster's window under the relic's
  icon with no extra code (see that section).
- **Outside duels with code:** `relics/<key>.py` (Python, so players are asked to trust the mod). Every function is
  optional:

  ```python
  def amount(
      run, kind
  ):  # adds to a total the game reads outside duels: 'discount', 'gold', 'interest'...
      return 20 if kind == "discount" else 0


  def on_duel_won(
      run, info
  ):  # also on_boss_won, on_duel_lost, on_acquired, on_shop_opened, on_shop_rerolled,
      run["gold"] += (
          10  # on_item_bought, on_relic_bought, on_pack_bought, on_single_bought
      )
  ```

  `run` is the run's save (`run['gold']`, `run['lp']`, `run['shop_rerolls']`...); `info` has `rng` (random
  numbers), `relic` (the key) and, for purchases, `item`. A function that fails is reported and skipped.

- **Shadow relics:** a key that starts with `cursed_` (or `"shadow": true`, which then needs that key) makes a shadow
  relic. It is offered after boss duels beside the game's shadow relics and never sold in shops.
- **Fused relics:** `"fused_from": ["ember", "tide"]` (2 or more relic keys, the game's or the mod's) makes a fused
  relic: once the player owns its pieces, they fuse into it, like the game's fused relics. `"needed": 2` lets any 2
  of 3 or more pieces fuse. Without a `price`, it is worth what its pieces cost. A relic is not both shadow and fused.

  ```json
  {
    "key": "steam_heart",
    "name": "Steam Heart",
    "fused_from": ["ember", "tide"],
    "blocks": [
      { "when": { "k": "duel_start" }, "do": [{ "k": "gain_lp", "n": 1500 }] }
    ]
  }
  ```

- **art:** a picture in the mod's `assets/relics/` (`"storm-charm.png"`) or a card name. A changed game relic keeps
  the game's picture unless its change gives `art`. The picture is found whatever its letter case or folder
  (`"Storm-Charm.PNG"`, `"assets/relics/storm-charm.png"`) and with another image type (`.jpg` for `.png`). A relic
  with no `art` uses `assets/relics/<key>.png` (or `.jpg`, `.webp`...) when the mod has one, also for Lua relics.
  A picture saved anywhere else in the mod (`relics/storm-charm.png` beside a Lua relic, `images/...`) is found too,
  by its path or its name, and the Mod Maker's Check page warns about it; one that is nowhere in the mod is listed
  with the mod's problems when the game loads it. `assets/relics/` is the place to put them.
- **tag:** the relic group (`offense`, `healing`, `draw`, `economy`, `other`...).
- **Price, rarity, levels and locks** (new relics, and `change` on a game relic):

  ```json
  {
    "key": "storm_charm",
    "name": "Storm Charm",
    "price": 90,
    "effect": "atk",
    "amount": 200,
    "rarity": "rare",
    "never_for": [1, "aria"],
    "levels": 3,
    "level_up": { "when": "boss_won", "every": 1 },
    "unlock": {
      "metric": "mod:bosses_beaten",
      "target": 3,
      "description": "Beat 3 bosses"
    }
  }
  ```

  - `price`: the shop price (default 80).
  - `rarity`: how often shops and offers roll it: `common` (1), `uncommon` (1/2), `rare` (1/4), `very_rare` (1/10),
    `legendary` (1/20), or any number (the game's relic rarity weights).
  - `never_for`: duelists (ids or keys) never offered this relic (shops, opponents' relics, choices). In Tag the
    partner's duelist can still get it.
  - `levels` (2-10): buying it again levels it up, up to that level, and the shop keeps offering it until then. Each
    level adds the relic's effect once more (its `amount`, blocks or Lua run once per level, like owning another
    copy). The relic text gets "Buy it again ... to level it up (up to Level N)" and the relic windows show "Lv 2/3".
  - `level_up` `{"when": "duel_won" | "boss_won" | "duel_lost", "every": n}`: it also gains a level after that many of
    those moments while owned. Shadow relics have no levels.
  - `unlock`: not offered (in shops, offers or shadow relic choices) until its achievement is done; the relic's window
    says "Locked: ...". See "Unlocks" under Achievements.

- **change** edits a game or mod relic (`name`, `price`, `description`, `amount`, `filter`, `art`...). Its `blocks`,
  `relics/<key>.lua` and `relics/<key>.py` run beside the relic's own effect; with `"replace": true` they run
  instead of it, in duels and outside them (the game's own effect stops, shop and reward parts included). A code file
  alone (`relics/<key>.lua` or `.py` for a game relic) is a change too. The Mod Maker shows each game relic's own
  Lua, and "Edit a copy" puts it in `relics/<key>.lua` with `replace` on.
- **remove** keeps relics out of every shop and offer (runs that already own them keep them).

## Curses: curses.json

Curses come with boss duels. A mod adds curses to the same pool, changes the game's, or keeps some out.

```json
{
  "add": [
    {
      "key": "heavy_chains",
      "name": "Heavy Chains",
      "icon": "heavy-chains.png",
      "blocks": [
        {
          "when": { "k": "standby", "whose": "you" },
          "do": [{ "k": "lose_lp", "n": 300 }]
        }
      ]
    }
  ],
  "change": {
    "frailty": {
      "name": "Cracked Sword",
      "blocks": [
        {
          "when": { "k": "duel_start" },
          "do": [{ "k": "opponent_gain_lp", "n": 1000 }]
        }
      ]
    }
  },
  "remove": ["relic_seal"]
}
```

- **key**: 2-40 lowercase letters, digits or `_`, not a curse the game already has.
- **icon** (new and changed curses): a square picture in the mod's `assets/curses/` (`"heavy-chains.png"`) or the name
  of one of the game's curse icons (`"reduce-life-points"`, `"increase-decrease-atk-def"`, `"special-summon"`...; the
  Mod Maker shows them all). Without it, a new curse gets the game's default curse icon.
- The effect uses the relic blocks above, seen from the player ("you" is the player, "opponent" the boss). A curse
  lasts the duel it is on, so it takes no shop or after-duel blocks (no moments outside duels, coins, run LP or shop
  amounts). Without `description`, the text is written from the blocks.
- **Code:** `curses/<key>.lua` runs in the cursed duel (the player is 0, the boss 1). Players are asked to trust the
  mod.
- **change** renames a game curse or rewrites its text (`name`, `description`); its `blocks` and
  `curses/<key>.lua` run beside the curse's own effect. A Lua file alone is a change too.
- **remove** keeps curses out of the pool.

## Relic weights: weights.json

How likely each relic is to be offered. Example in `examples/relic-sample`.

```json
{
  "categories": {
    "storm": {
      "name": "Storm relics",
      "relics": ["storm_charm", "wing"],
      "multiplier": 1.2
    }
  },
  "relics": { "gale_ward": { "weight": 0.5 }, "wing": { "deck": false } },
  "rules": [
    { "category": "storm", "character": 2, "multiplier": 2 },
    { "category": "storm", "character": "aria", "loadout": 1, "multiplier": 3 },
    {
      "relic": "storm_charm",
      "card": 76812113,
      "multiplier": 2,
      "per_copy": true,
      "max": 3
    }
  ]
}
```

- **categories** are your own groups of relics (game relics too). A category's `multiplier` always applies.
- **relics** sets one relic's own weight (1 = as now, 2 = twice as likely, 0 = never) and `"deck": false` turns off
  the game's own boosts for it.
- **rules** multiply a `relic` or a `category` when the run matches: `character` (id or a mod duelist's key),
  `loadout` (0-3) and `card` (a card ID in the run's card pool; with `per_copy` every copy adds the multiplier's
  extra, up to `max` copies). Everything that matches multiplies together.
- Weights from several mods multiply too. The game's own weighting still applies first; mod weights come last.

### The game's own weighting (`mod_weights.py`)

The shop weighs relics and cards by the run's Deck and duelist. Every input of that can be edited in the same file
(the Mod Maker's weights page shows them all with the game's current values):

- **card_categories** `{"<tag>": {...}}`: the groups cards fall in (`race:Dragon`, `attr:DARK`, `set:<code>`, your
  own tags). Each takes `name`, a `filter` (`kinds`, `races`, `attributes`, `level_min`/`level_max`,
  `atk_min`/`atk_max`, `def_min`/`def_max`, `name_has`, `text_has`), exact `cards`, `add` / `remove` card lists,
  `kind` (`broad`, `common` or `narrow`: how many Deck cards a relic needs before it is favoured), `ceiling` and
  `boost_cards` (whether owning the category's relics favours its cards in the shop).
- **Archetype relic lists**: all the relics of one archetype share one card list, `relic:<key>` with the key of the
  archetype's first relic (`relic:black_chaos_rite` for the Dark Magician relics). Editing it with `add` / `remove`
  or `cards` changes the list of every relic of that archetype.
- **relic_themes** `{"<relic>": [{"categories": [...], "kind": "broad|common|narrow|set"}]}`: which categories a
  relic follows.
- **loadout_relics** `{"<duelist id or key>:<loadout>": [relics]}`, **named_cards** `{"<relic>": {"cards": [...],
"need": 1}}` (relics only offered with those cards), **relic_rarity**, **relic_groups** (`shop_relics`,
  `heal_between`, `heal_in_duel`, `last_stand`, families: `{"add": [...], "remove": [...]}`), **card_weights**
  `{"<card id>": n}` and **tuning** `{"NAME": n}` (the numbers behind all of it, listed in the Mod Maker).

## Run rules and progression: run.json

Example: `examples/rules-sample`.

```json
{
  "rules": [
    { "when": "run_start", "if": { "character": 2 }, "do": { "coins": 60 } },
    {
      "when": "duel_start",
      "if": { "boss": true },
      "do": { "enemy_lp": { "add": 1000 }, "enemy_atk": 200 }
    },
    {
      "when": "duel_start",
      "if": { "duel": { "min": 1, "max": 3 } },
      "do": { "hand": 1 }
    },
    { "when": "boss_won", "do": { "coins": 25, "count": "bosses_beaten" } }
  ],
  "duels": {
    "1": { "remove": [4] },
    "3": { "decks": { "2": "opponent-2-tier-3" } },
    "boss": { "add": ["aria"] }
  }
}
```

- A rule is **when** + **if** + **do**. Every `if` must hold; leave `if` out for every run.
- **when**: `run_start`, `duel_start`, `duel_won`, `duel_lost`, `boss_won`, `run_won`, `run_lost`, and the shop and
  route moments: `shop_opened`, `shop_rerolled`, `item_bought`, `relic_bought`, `pack_bought`, `single_bought`,
  `pack_opened` (a bought pack or a reward pack), `shop_left`, `opponent_chosen`. `shop_left` and `opponent_chosen`
  come once per encounter: a duel start that is refused does not repeat them. Events use the same moments.
- **if** (these work in run rules, events, boss rules and level rules): `character` (id, key or a list), `loadout`
  (0-3), `challenge_level`, `duel` (1-9, or the timeline's duels), `loop` (Endless loops), `boss` (true/false), `opponent` (id, key or a list),
  `relic` (a relic the player owns), `chance` (0-1), and:
  - `mode`: `"normal"`, `"easy"` or a mod mode's id (see Modes), or a list of them.
  - `timeline`: a run timeline's id (or `"<mod id>:<id>"`), or a list; the run plays it (see Run timelines).
  - `card`: a card ID or a list; the card pool holds the card. `deck_card`: the Deck holds it.
  - `coins`, `lp`, `deck_size`: the number matches.
  - `easy`: true or false; the run is or is not in Easy mode.
  - `counter`: `{"name", "min", "max"}`; the counter `mod:<name>` from the profile plus this run reaches the number.
  - `achievement`: an id; that achievement is done (your mod's id, or a game id such as `character:3`).
  - `option`: `{"id", "is"}` or `{"id", "min", "max"}` (with `"mod"` for another mod's option), or a list of these;
    the mod option has that value (see mod.json).
  - `var`: `{"name", "is"}` or `{"name", "min", "max"}` (with `"mod"` for another mod's), or a list of these; the
    mod's variable has that value (see mod.json `variables`).
  - `final_blow` (`duel_won` and `boss_won`): the card that dealt the duel's final blow. A card (ID or exact name), a
    list of them, or `{"card", "race", "attribute", "archetype", "battle"}`: every part given must hold (`race` a
    monster Type such as `"Dragon"`, `archetype` a name such as `"Blue-Eyes"`, `battle` true for battle damage, false
    for an effect's). In battle the card is the player's monster in that battle; otherwise the effect resolving.
- Numbers take a value, a list, or `{"min": 1, "max": 3}`.
- **do**, by when:
  - `run_start`: `lp`, `coins`, `relics` (relic keys to start with), `cards` (card IDs added to the card pool).
  - `duel_start`: `lp` (the player's LP this duel), `enemy_lp`, `hand` / `enemy_hand` (opening hands), `atk`,
    `def` (your monsters), `enemy_atk`, `enemy_def` (the opponent's monsters), `lua` (a file such as
    `rules/storm.lua` that runs in the duel: code).
  - `duel_won`, `duel_lost`, `boss_won`: `coins`, `heal`, `lp`, `count`, `next_opponent` (an opponent's id or key, a
    list, or `{"opponents": [...], "only": true}`): they are on the next "choose your next opponent" screen, beside
    random ones (or alone with `only`; on a boss duel they replace the boss). Beaten opponents are left out; the tier
    does not matter.
  - `run_won`, `run_lost`: `count`.
  - The shop and route moments: `coins`, `heal`, `lp`, `count`.
  - `run_start`, `duel_won`, `duel_lost`, `boss_won` and the shop and route moments also take every reward key
    (`relic`, `relic_choice`, `cards`, `pack`, `curse`, `remove_relic`, `remove_card`; see "Rewards" under Events).
  - Any moment: `python` (a file such as `rules/storm.py` whose `apply(run, info)` runs after the rule's fields: code).
- Numbers add (`"coins": 60`); `{"add": n}`, `{"set": n}` and `{"multiply": f}` say it exactly.
- `count` adds 1 to a counter of yours (`"count": "bosses_beaten"` is the profile value `mod:bosses_beaten`) when
  the run ends. Achievements and duelist unlocks read it like the game's own numbers.
- **duels**: the "choose your next opponent" screen of a duel (1-9, `boss` for every boss duel, `all` for every duel;
  a duel's own entry goes over `boss`, which goes over `all`):
  - `opponents` (only these), `add`, `remove`. Only opponents with a deck for that duel's tier stay.
  - `count`: how many opponents the screen offers (1-8; the game offers 5). A boss duel keeps its one boss.
  - `reveal`: true shows every opponent without paying to reveal them.
  - `fill`: false offers only the opponents you name; left out, random ones fill the screen up to `count`.
  - `rewards`: `{"<opponent>": {"category": "Dragon", "pack": "EN-LOB", "relic": "chalice"}}` fixes what an
    opponent gives: its shop boost category (a key or name, also a mod's own), its guaranteed pack, and its guaranteed
    relic (`"none"` for no relic). What is left out stays random.
  - `decks` gives an opponent a deck in that duel (a name from `data/decks/index.json` or a `.ydk` file name).

  ```json
  "duels": {
    "all": {"reveal": true},
    "4": {"opponents": [1, 2], "fill": false, "rewards": {"2": {"category": "Dragon", "relic": "none"}}}
  }
  ```

  With a rule like `{"when": "duel_won", "if": {"final_blow": {"card": "Blue-Eyes White Dragon"}}, "do":
{"next_opponent": {"opponents": ["78"], "only": true}}}`, a Blue-Eyes final blow brings Kisara (78) next.
  Trusted mods can go further with code: `code/opponent-select.js` and `on_routes` (see Code).

- The run's length (9 duels) and its bosses (every third duel) are the game's; a run timeline changes them (see Run
  timelines below).
- New duelists can be opponents: add `"opponent": {"decks": ["tier-1 deck", "tier-2 deck", "tier-3 deck"]}` to them
  in `characters.json` (`"playable": false` for an opponent only).

## Run timelines: timeline.json

A timeline is a whole run, screen by screen: the opening packs, each opponent choice and duel, shops, packs to open,
events and menus, in the order you put them. You decide how many duels it takes, which are boss duels, who can come in
each one and with which deck, what happens when it starts, is won or lost, and any stop can run code.

```json
{
  "default": "gauntlet",
  "timelines": [
    {
      "id": "gauntlet",
      "name": "Storm Gauntlet",
      "description": "Five duels, two bosses.",
      "endless": false,
      "stops": [
        { "type": "packs" },
        { "type": "choose" },
        { "type": "duel", "name": "The Gate" },
        {
          "type": "event",
          "do": [{ "text": "You rest by the road." }, { "coins": 25 }]
        },
        {
          "type": "duel",
          "tier": 2,
          "opponents": [1, 2],
          "start": { "enemy_lp": { "add": 500 } }
        },
        { "type": "shop", "code": "market" },
        { "type": "menu", "menu": "crossroads" },
        {
          "type": "duel",
          "tier": 1,
          "boss": true,
          "curses": 2,
          "decks": { "1": "opponent-2-tier-3" },
          "lua": "timeline/storm.lua"
        },
        { "type": "packs", "packs": ["EN-LOB", "EN-MRD"] },
        { "type": "shop" },
        { "type": "choose" },
        { "type": "duel", "tier": 3, "heal": 1000, "reveal": true, "count": 3 },
        { "type": "shop", "python": "timeline/last-shop.py" },
        {
          "type": "duel",
          "tier": 3,
          "boss": true,
          "name": "The Storm King",
          "won": { "coins": 100 }
        },
        {
          "type": "event",
          "do": [{ "image": "assets/events/victory.png", "seconds": 4 }]
        }
      ]
    }
  ]
}
```

That run: the opening packs, a choice of opponents and Duel 1; a rest; Duel 2 against Seto Kaiba or Joey with no choice
and no shop before it; a shop and a menu, then the first boss; two packs, a shop, a choice and Duel 4; a last shop and
the final boss; a picture once the run is won.

- **default**: the timeline every run plays (Normal and Easy runs, and modes without their own). Leave it out to keep
  the game's run (9 duels, a boss every third one) and use your timelines only in modes. If two mods set a default, the
  one loaded last wins.
- A **mode** plays its own timeline with `"timeline": "<id>"` in modes.json (see Modes).
- A timeline has an `id` (1-40 lowercase letters, digits, `-` or `_`), a `name`, a `description`, `stops`, and:
  - `endless`: false means no Endless Mode offer after a won run. Endless loops play the whole timeline again with
    Tier 4 opponents.
  - `unlocks`: false makes it work like Easy mode: no game achievements or unlocks.
- **stops** run in order. A run has 1 to 60 duels and up to 200 stops.

**The screens** (`"type"`):

- `packs`: opens packs. As the **first** stop it stands for the run's opening packs, the deck screen every run starts
  on (each duelist's own packs); its `packs`, if any, are opened on top. Anywhere else it needs `packs`: up to 10 pack
  ids, opened one after the other, their cards going to the card pool.
- `choose`: the "choose your next opponent" screen, right before its duel. Without it, the duel's opponent screen shows
  the one opponent the duel brings (picked from who can come), with the deck button and nothing to choose.
- `duel` (you can leave the type out): see below.
- `shop`: the shop, after a duel and before the next one (one per stretch; none before the first duel, as the run starts
  on the opening packs' deck screen). With no shop between two duels the player goes from the rewards straight on.
- `event`: the actions of events.json (a banner, a sound, a picture, `coins`, `heal`, `relic`, `relic_choice`, `cards`,
  `pack`, `curse`...). The game gives each reward once per run and loop.
- `menu`: `"menu": "<id>"` opens one of your menus.json windows: a choice between paths, a card trader, a healer. Its
  buttons give their rewards as usual.

Between two duels the stops come in order: those up to the shop when the player gets there (after the rewards), the
rest when they leave the shop for the opponent screen; without a shop, all of them when the rewards are done. The next
stop waits until a menu or a pack's cards are closed. Stops after the last duel come when the run is won.

A timeline with no `shop` or `choose` stop gives every duel the game's shop and opponent choice, as before: there a duel
stop's `"shop": false` leaves out the shop before it and `"choose": false` the choice.

**Duel stops**:

- `name`: shown on the opponent screen ("Duel 5 / 5 · The Storm King").
- `boss`: true makes it a boss duel: one opponent, the boss reveal and music, boss curses and boss rewards.
- `tier`: which opponents can come and which of their decks they play. 0 is the opening duel's tutorial opponents,
  1-3 are the game's tiers (their decks and LP). Left out, the duel takes the tier of its place in the game's run
  (0 for the first duel, then 1, 1, 2, 2, 2, 3...).
- `curses`: how many curses a boss brings (0-10). Left out: 1 for the first boss, 2 for the second, 3 after that.
- `heal`: LP healed before this duel (below 0 takes LP away, never below 1).
- Who can come, as in run.json `duels`: `opponents` (only these), `add`, `remove`, `count` (1-8 on the screen), `reveal`,
  `fill` (false: only the opponents you name), `rewards` (an opponent's fixed shop category, pack and relic) and `decks`
  (`{"<opponent>": "<deck>"}`: a name from `data/decks/index.json` or a `.ydk` file name; `"all"` for every opponent).
  Only opponents with a deck for the duel's tier can come.
- `start`, `won`, `lost`: the `do` of run.json rules at `duel_start`, `duel_won` and `duel_lost`, for this duel only
  (`enemy_lp`, `hand`, `atk`, `coins`, `heal`, `relic_choice`, `next_opponent`...).
- Run rules, events and achievements still work: their `duel` condition counts the duels of the timeline (1, 2, 3...),
  `boss` follows the timeline's bosses, and the condition `"timeline": "<id>"` holds while a run plays that timeline.
  run.json `duels` entries name duels by their number in the timeline too.

**Code at any stop** (players are asked to trust the mod; files come from `timeline/` or `rules/`):

- `code`: a name your `code/main.js` sees. It hears of every stop of a timeline as the run reaches it (a duel when it
  starts): `api.on('stop', s => { if (s.code === 'market') api.showText('Welcome!', 3) })`. `s` has `mod` (the
  timeline's mod), `timeline` (its id), `index` (its place, 0 first), `type`, `name`, `code`, `stop` (the whole stop),
  `duel` (the duel ahead, 1 first), `loop` and `run`.
- `python`: a file whose `apply(run, info)` runs once (per run and loop) when the run reaches the stop, to change
  anything in the run. `info` is `{"when": "stop", "stop", "type", "name", "code", "timeline", "duel", "loop"}`. On a
  duel stop it runs as the duel is set up, like a `duel_start` rule's `python` (and reads `lp`, `enemy_lp`, `hand`,
  `enemy_hand` back from `info`).
- `lua` (duel stops): EDOPro Lua loaded at the start of this duel only. `start`, `won` and `lost` take `lua` and
  `python` too, as run.json rules do.

A run remembers the shape of its timeline (its duels, bosses, tiers, shops and choices), so a saved run keeps its
length even when the mod is turned off; its other stops and its code need the mod. Tag runs, Draft Duels and the secret
challenge keep the game's own run.

The Mod Maker's Run timeline page (Runs & rules) makes timelines screen by screen, shows the run at a glance (⚙ marks
stops with code), and starts a new timeline from the game's run: the opening packs, then 9 duels with their choices
and shops. The Modes page picks a mode's timeline.

## Deck rules: deck-rules.json

```json
{
  "min": 20,
  "max": 45,
  "extra": 10,
  "copies": 3,
  "banlist": "opening",
  "changes": [
    { "every": "duel", "add": { "min": 1 } },
    { "if": { "duel": { "min": 4 } }, "set": { "banlist": "late" } },
    { "every": "boss", "add": { "min": 5 } },
    { "if": { "character": ["aria", 2] }, "set": { "copies": 2 } }
  ],
  "banlists": {
    "opening": { "limited": ["Pot of Greed"] },
    "late": {
      "forbidden": [55144522],
      "limited": ["Raigeki"],
      "semi_limited": [12580477]
    }
  }
}
```

- `min` / `max`: the Main Deck size (1-60). `extra`: Extra Deck cards at most (0-15). `copies`: copies of one card
  (0 = no limit). `banlist`: the list in force (a name from `banlists`). Only the fields a mod sets replace the
  game's. Without `min` the minimum stays 20, then 30 and 40 after bosses; otherwise 60, 15 and 3, and no list.
- `changes` apply in order, each time the Deck is checked:
  - `if` (all must hold): `duel` (the next duel, 1-9), `bosses` (bosses beaten), `challenge_level`, `loop`,
    `character` (id, key or list), `loadout` (0-3). Numbers take a value, a list or `{"min", "max"}`.
  - `set`: `min`, `max`, `extra`, `copies`, `banlist` (`""` = no list) replace the value.
  - `add`: `min`, `max`, `extra`, `copies` add a number (negative to lower). With `every` the number is added once per
    `duel` played, `boss` beaten, Challenge `level` or Endless `loop` (so `{"every": "duel", "add": {"min": 1}}` is
    "+1 to the minimum after every duel"). An `add` without a set value starts from the game's value.
- A banlist has `forbidden` (0 copies), `limited` (1), `semi_limited` (2), each a list of card IDs or names, and/or
  `limits: {"<id>": n}` (the format of the Ultimate Collector's `data/collector-banlist.json`). A card treated as
  another (Harpie Lady 1/2/3, A Legendary Ocean, alternate artworks) counts as that card.
- Relics still work on top: Collector's Burden +10 and Deck Thinning -10 to the minimum, Singleton Pact 1 copy,
  Broken Limiter no general copy limit (a list's Forbidden and Limited cards stay limited).
- The deck editor (solo and Tag) shows the rules in force (minimum, maximum, Extra Deck, copies, the banlist's name
  and counts) and marks Forbidden, Limited and Semi-Limited cards with a 0/1/2 badge. After a duel the minimum's
  increase shows in the reward tally. When a new list starts, copies over it leave the Deck and auto-fill tops it up.
- Tag partners share the rules (they have the same mods). Draft Duels keep their own rules.
- The Mod Maker's Deck rules page (Cards & packs) sets the sizes and banlist from the start, a list of changes (how
  often, only when, add, set to) and banlists picked like a pack's cards.

## Modes: modes.json

Retunes Easy mode and Endless Mode, and adds new modes that players pick beside Normal and Easy when a run starts.

```json
{
  "easy": {
    "heal": 1000,
    "coin_bonus": 10,
    "removal": ["Fissure", "Mystical Space Typhoon"],
    "curses": 1
  },
  "endless": {
    "final_loop": 20,
    "attack": 200,
    "defense": 200,
    "lp": 3000,
    "curses_per_loop": 2
  },
  "modes": [
    {
      "id": "storm-run",
      "name": "Storm Run",
      "description": "Start poor, heal after every duel; bosses bring 1, 2, then 3 curses.",
      "coins": { "set": 0 },
      "lp": { "add": 2000 },
      "relics": ["storm_charm"],
      "cards": ["Harpie Lady"],
      "heal": 1000,
      "curses": [1, 2, 3],
      "skip_shadow": true,
      "unlocks": true,
      "endless": false,
      "order": [null, null, "aria"],
      "rules": [{ "when": "boss_won", "do": { "coins": 30 } }],
      "achievements": [
        {
          "id": "storm-won",
          "name": "Through the Storm",
          "description": "Win a Storm Run.",
          "metric": "mod:mode_storm-run_wins",
          "target": 1
        }
      ]
    }
  ]
}
```

Every key is optional; a missing one keeps the game's value.

- **easy**: `name`, `description` (without one, the text is written from the numbers), `heal` (LP healed after every
  won duel, default 2,000), `boss_heal`, `coin_bonus` (percent more coins, default 25), `removal` (the removal cards it
  starts with, by name; default 4), `curses` (default 0), `skip_shadow` (shadow relics can be skipped, default true),
  `unlocks` (default false: no achievements or unlocks), `hidden` (true takes Easy off the run start window).
- **endless**: `final_loop` (default 13), `attack` and `defense` (what opponents' monsters gain each loop, default
  100), `lp` (what opponents gain each loop, default 2,000), `curses_per_loop` (default 3: the curses each loop adds
  to every boss).
- **modes**: each new mode needs an `id` (2-40 lowercase letters, digits, `-` or `_`, not `normal`, `easy`, `endless`,
  `tag`, `solo`, `draft` or `sandbox`) and a `name`. The rest:
  - `description`; `challenge_level` (a fixed Challenge Level: the player's level choice does not apply).
  - At the start: `lp` and `coins` (a number sets it, or `{"add" | "set" | "multiply": n}`), `relics` (relic keys),
    `cards` (IDs or names; they join the card pool, and the Deck while it has room for another copy).
  - The same keys as Easy: `heal`, `boss_heal`, `coin_bonus`, `curses`, `skip_shadow`, `unlocks`, plus `endless`
    (false: no Endless Mode offer after the run).
  - `curses`: one number for every boss, or a list for the 1st, 2nd and 3rd boss (0-10 each). Endless loops add their
    curses on top of a count above 0.
  - `order`: up to 9 opponents (ids or keys), one per duel (up to 60 with a run timeline); `null` keeps the normal
    choice for that duel.
  - `timeline`: the id of a run timeline (timeline.json) this mode plays instead of the default one.
  - `duels`: run.json's `duels` format.
  - `rules`: run.json rules that apply only in this mode (they get `"if": {"mode": "<id>"}` by themselves). Their
    `lua` and `python` files come from `modes/` or `rules/` of a trusted mod.
  - `blocks` / `opponent_blocks`: the Challenge Level block format (`opponent_blocks` take duel blocks only).
  - `achievements`: achievements.json rows.
- A broken mode is reported in the Mod Manager and left out; the game still starts.
- Rules, events and achievements read the mode with the `mode` condition. Every mode counts its runs and wins, even
  with `unlocks` off: `mod:mode_<id>_runs` and `mod:mode_<id>_wins`. Run history shows the mode.
- `"unlocks": false` works like Easy: no game achievements, unlocks, Collection or personal bests.
- Tag hosts can pick a mod's modes in the Challenge Level list. When a mode has no Endless, the loop vote is refused.
- In the other languages, a retuned Endless text shows in English.
- The Mod Maker's Modes page (Runs & rules) edits Easy, Endless and new modes, and every "Only when" has a Mode
  condition.

## Boss rules: bosses.json

```json
{
  "1": {
    "only_boss": true,
    "duel_start": { "enemy_hand": 1 },
    "duel_won": { "coins": 50 }
  }
}
```

Rules for one opponent (by id or a mod duelist's key) with the same `do` actions as `run.json`, under `duel_start`,
`duel_won`, `duel_lost` and `boss_won`. `only_boss` applies them only when that opponent is the boss. Lua for a boss:
`"lua": "bosses/kaiba.lua"` (code).

```json
{
  "1": {
    "intro": {
      "image": "assets/bosses/kaiba-intro.png",
      "line": "Face the might of the Blue-Eyes!",
      "sound": "assets/sfx/kaiba-intro.mp3"
    },
    "curses": ["heavy_chains"]
  }
}
```

- `intro` (`image`, `line`, `sound`): when the boss reel lands on this opponent, the reveal shows the picture and the
  line and plays the sound. The reveal lasts 2.2 seconds longer.
- `curses`: curse keys this boss always brings, on top of the ones drawn.

## Challenge Levels: challenges.json

```json
{
  "levels": {
    "2": {
      "description": "Amplified Boss Curses; bosses gain 300 ATK",
      "rules": [
        {
          "when": "duel_start",
          "if": { "boss": true },
          "do": { "enemy_atk": 300 }
        }
      ]
    }
  }
}
```

A level's `description` replaces its text, and its `rules` (run.json rules) apply from that level up. Levels -1 to 6
stay the game's; their own effects stay too.

Levels past 6 (`"7"`, `"8"`...) are new levels: each one unlocks by beating the run on the level before it, like the
game's. A level without a `description` reads "No new modifiers". A level can also hold blocks (the relic block format):
`blocks` work for the player and `opponent_blocks` for the CPU, in every duel from that level up. The player's
`blocks` can also use the outside-duel moments and lasting shop effects (a shop discount, more relic slots...).

```json
{
  "levels": {
    "7": {
      "description": "Cheaper shops; opponents start with 1000 more LP",
      "blocks": [
        { "when": { "k": "always" }, "do": [{ "k": "shop_discount", "n": 20 }] }
      ],
      "opponent_blocks": [
        { "when": { "k": "duel_start" }, "do": [{ "k": "gain_lp", "n": 1000 }] }
      ]
    }
  }
}
```

A level can also change which curses bosses bring:

```json
{
  "levels": {
    "3": {
      "curses": {
        "add": ["heavy_chains"],
        "remove": ["frailty"],
        "forced": ["relic_seal"]
      }
    }
  }
}
```

- `add`: the curse joins the pool from this level up. Before that level it is never drawn.
- `remove`: the curse leaves the pool from this level up.
- `forced`: every boss duel at this level or higher brings these curses.
- There are no curse weights here.

## Achievements: achievements.json

```json
{
  "add": [
    {
      "id": "boss-hunter",
      "name": "Boss Hunter",
      "description": "Beat 3 bosses with the Rules Sample on.",
      "metric": "mod:bosses_beaten",
      "target": 3,
      "reward": "Bragging rights",
      "image": "cards/89631139.jpg"
    }
  ]
}
```

`metric` is a counter of yours (`mod:<name>`, from `count`), `won_as:<id or key>`, or a number the game keeps
(`wins`, `runs`, `victories`, `max_gold`...). `image` is a picture under `assets/`. A mod duelist can unlock with the
same metrics: `"unlock": {"metric": "mod:bosses_beaten", "target": 3}`.

### Unlocks

Anything a mod can lock (duelists, loadouts, packs, relics) takes `unlock` in one of two forms, and every lock is an
achievement:

- `{"achievement": "boss-hunter"}`: unlocks when that achievement is done: an `id` from any mod's achievements.json
  (bare, or `mod:<mod name>:<id>`), or `character:<id>` (that duelist's unlock). The achievement's reward text gets
  "Unlocks the pack Storm Pack, the duelist Aria..." added.
- `{"metric": "mod:bosses_beaten", "target": 3, "description": "Beat 3 bosses", "name": "Storm Hunter"}`: a condition
  of its own. The game adds an achievement for it (id `unlock:<kind>:<key>`, named `name` or the thing's name, reward
  "Unlocks the relic Storm Charm"), shown with the others and announced when done.

What a lock does:

- **Duelist** (characters.json `add` / `change`): not on the character screen. With `achievement` it is linked to that
  achievement (no second row).
- **Loadout** (`loadouts` rows 3 and 4): the loadout button is locked with the achievement's text, instead of
  `unlock_level`.
- **Pack** (packs.json): not in shops or rewards; the pack window says what unlocks it.
- **Relic** (relics.json): not in shops, offers or shadow relic choices.
- **Sleeve** (sleeves.json): sleeves use their own `rule`, which can also wait for an achievement (see Card sleeves).

Once unlocked, a thing stays unlocked. In the Mod Maker, duelists, loadouts, packs and relics have "Locked until" (open,
until an achievement, or its own condition); loadouts keep "Unlocks at Challenge Level" when no achievement lock is
set. Each achievement shows what it unlocks.

## Duel feats: feats.json

A mod's own coin rewards for things done in a duel, paid and listed beside the game's coin rewards.

```json
{
  "feats": [
    {
      "label": "Storm Rider",
      "metric": "attacks",
      "threshold": 5,
      "coins": 20
    },
    {
      "label": "Pot Lover",
      "metric": "card_activated:55144522",
      "threshold": 2,
      "coins": 10,
      "hidden": true
    }
  ]
}
```

- `label` (up to 60 characters) is the name in the coin list. An optional `id` names the feat.
- `metric`: one of the duel numbers the Mod Maker lists (`attacks`, `summons`, `damage`...), or
  `card_played:<id>`, `card_summoned:<id>` or `card_activated:<id>`. A card is played when it is Summoned, Flip
  Summoned or activated.
- When the duel's number reaches `threshold` (default 1), the `coins` are paid (-1000 to 1000).
- `hidden: true` keeps the feat out of the coin lists until the player earns it once.

## Events, emotes and speech bubbles: events.json

Example: `examples/events-sample`.

```json
{
  "events": [
    {
      "on": "run_start",
      "do": [
        { "text": "A storm gathers over your journey...", "seconds": 3 },
        { "sound": "assets/sfx/perfect-chime.wav" }
      ]
    },
    {
      "on": "duel_start",
      "if": { "boss": true },
      "do": [
        {
          "bubble": "You will not pass this storm!",
          "side": "opponent",
          "delay": 900
        }
      ]
    },
    {
      "on": "duel_won",
      "if": { "duel": 9 },
      "do": [{ "image": "assets/events/victory.png", "seconds": 4 }]
    },
    { "on": "shop", "once": "run", "do": [{ "menu": "tips" }] }
  ],
  "emotes": [
    { "text": "Bring it on!" },
    { "image": "assets/emotes/wave.png", "sound": "assets/sfx/wave.mp3" }
  ]
}
```

- **on**: `title` (the game has started), `screen` (any screen; add `"screen": "shop"` for one), `run_start`,
  `duel_start`, `duel_won`, `duel_lost`, `boss_won`, `shop`, `run_won`, `run_lost`, the shop and route moments of
  run.json (`shop_rerolled`, `item_bought`, `relic_bought`, `pack_bought`, `single_bought`, `pack_opened`,
  `shop_left`, `opponent_chosen`; `shop` is `shop_opened`), and the in-duel moments below.
- **if**: every condition of run.json (`character`, `opponent`, `loadout`, `challenge_level`, `duel`, `boss`,
  `chance`, `mode`, `card`, `coins`, `counter`, `option`...).
- **once**: `"run"` (once per run) or `"ever"` (once on this device).
- **do**: a list of actions, each with an optional `delay` (ms) and `seconds`:
  `text` (a banner in the middle of the screen, up to 140 characters), `toast`, `bubble` (a speech bubble beside
  your portrait, or the opponent's with `"side": "opponent"`; a banner when no duel is on screen), `sound`, `image`
  (a picture over the screen; a tap closes it), `menu` (opens one of your menus), `go` (`title`, `characters`,
  `collection`, `achievements`, `settings`, `gallery`, `stats`), and the rewards below.
- **Rewards** work in any event action, in a menu button's `do` and in a run rule's `do`:
  - `coins`: a number, or `{"add" | "set" | "multiply": n}`; adds, sets or multiplies the run's coins.
  - `heal`: heals the run's LP; below 0 takes LP away, but never below 1.
  - `relic`: a relic key or a list; gives the relic (skipped if the player owns it already).
  - `relic_choice`: a list of relic keys (up to 6), with an optional `title`; the player picks one in the game's
    relic picker under that title.
  - `cards`: card IDs added to the card pool.
  - `pack`: a pack id; opens the pack into the card pool, and the game shows the cards that came out.
  - `curse`: a curse key or a list; adds curses to the next boss duel.
  - `remove_relic`: a relic key or a list; takes the relic away.
  - `remove_card`: a card ID or a list; takes away one copy of each, a copy outside the Deck first.
  - `random_cards`: `{"n": 1, "from": [ids], "per_card": true}`; random cards into the card pool (any card without
    `from`), n for each card handed over with `per_card`.
- **Costs** (menu buttons mostly; the action is refused, and nothing is taken, when the player cannot pay):
  - `pay`: coins; `pay_lp`: LP (it never leaves 0 LP).
  - `trade_cards`: `{"n": 2, "up_to": false, "kind": "monster", "from": [ids], "from_deck": false}`; the player
    picks n cards (1 to n with `up_to`) from their card pool, only monsters, spells or traps with `kind`, only those
    cards with `from`, and never cards in the Deck unless `from_deck`. They leave the card pool.
  - `coins_per_card`: coins for each card handed over.
- The game gives a reward from the mod's own files, never from what the screen sends. It checks the event's run
  conditions again, but not those about the moment (duel, boss, opponent, turn, chance). The reward is saved with the
  run and the screen refreshes. `once` is kept by the game too. Rewards need a run in progress: on the title screen
  they show "Start a run first."

In-duel events happen during a duel:

```json
{
  "events": [
    {
      "on": "lp_below",
      "below": 3000,
      "whose": "opponent",
      "if": { "boss": true },
      "do": [
        { "text": "The storm rages!" },
        { "sound": "assets/sfx/thunder.mp3" },
        { "atk": 500, "side": "opponent" },
        { "lp": 2000, "side": "opponent" }
      ]
    },
    {
      "on": "card_played",
      "card": 55144522,
      "whose": "you",
      "repeat": true,
      "do": [{ "toast": "Greedy!" }]
    },
    {
      "on": "turn_start",
      "whose": "you",
      "if": { "turn": { "min": 5 }, "chance": 0.5 },
      "do": [{ "draw": 1 }]
    }
  ]
}
```

- **In-duel moments** (`on`):
  - `turn_start` (`whose`).
  - `lp_below`: `below` (n) and `whose` (default: you).
  - `card_played` (`card` optional, `whose`): a card is Summoned, Flip Summoned or activated.
  - `monster_destroyed` (`card` optional, `whose`: the monster's controller).
  - `whose` is `you`, `opponent` or `any`. `repeat: true` lets the event happen more than once in a duel.
  - `if.turn` (a number, a list or `{"min", "max"}`) and `if.chance` are checked during the duel; every other `if` is
    checked when the duel starts.
- **In-duel actions**: `text`, `toast`, `bubble`, `sound`, `image`, the rewards (given once per duel), and duel effects
  with an optional `side` (`own` or `opponent`): `lp` (gain LP; below 0 loses LP), `atk` / `def` (monsters change ATK
  or DEF for the rest of the duel), `draw` (up to 5 cards) and `blocks` (relic `do` blocks). The duel effects run in
  the duel itself, so replays and resumed duels play them the same way.
- A boss "second phase" is an `lp_below` event on the opponent's side with `if.opponent` or `if.boss`, a banner, a
  sound, ATK and LP, as in the first example above.
- **emotes** join the duel emote picker after the three emoji: a short `text` or an `image`, with an optional
  `sound`. Tag partners see them (they have the same mods). Draft Duels and Ultimate Collector keep the three emoji.
- Pictures and sounds are paths in your mod (`assets/...`) or the game's.

## Menus: menus.json

```json
{
  "menus": {
    "tips": {
      "title": "Storm Tips",
      "items": [
        { "title": "Welcome to the storm" },
        { "text": "Bosses hit harder in this mod." },
        { "image": "assets/events/victory.png" },
        {
          "button": "Play the storm sound",
          "close": false,
          "do": [{ "sound": "assets/sfx/perfect-chime.wav" }]
        },
        { "button": "Close" }
      ]
    }
  },
  "main": [
    {
      "label": "Storm Tips",
      "art": "storm-tips",
      "subtitle": "Read the tips.",
      "menu": "tips"
    }
  ]
}
```

- A menu is a window of `title`, `text`, `image` and `button` items. A button runs its `do` actions (the event
  actions above, so a button can open another menu, play a sound, go to a screen or give a reward) and closes the
  window unless `"close": false`. A reward needs a run in progress; elsewhere the button says "Start a run first."
- A card trader: `{"button": "Sell 1 card for 10 coins", "do": [{"trade_cards": {"n": 1}, "coins_per_card": 10}]}`
  and `{"button": "Trade 3 cards for a random one", "do": [{"trade_cards": {"n": 3}, "random_cards": {"n": 1}}]}`; open
  it from the shop with a shop.json item that has `"menu"` (the Mod Maker's Shop page adds one with "Add a card
  trader").
- **main** adds cards to the main menu that open a menu (`"menu"`), or a page of the mod's code (`"page": "hub"`,
  see Code below). Card art is `assets/menu/<art>.jpg` in your mod.

## Screen edits: ui/layout.json and ui/*.css

```json
[
  {
    "screen": "title",
    "selector": ".title-version",
    "style": { "color": "#bcdff6", "font-weight": "700" }
  },
  { "screen": "shop", "selector": ".some-element", "hide": true },
  { "selector": ".game-logo", "class": "my-logo" }
]
```

- Each entry finds elements by CSS `selector` on one `screen` (or every screen) and can `hide` them, replace their
  `text`, set `style` properties or add a `class`. They are applied after every screen draw.
- `ui/*.css` files are added to every screen for anything else (see above).

## Card sleeves: sleeves.json

Card sleeves, music, opponent lines and Duel Looks are not code: they install without a trust question, and a mod made
only of them (with pictures, sounds, styles and texts) stays "looks only" (see "What modded play changes"). The Mod
Maker's "Looks & sound" group has a page for each.

```json
{
  "add": [
    {
      "id": "storm-dragon",
      "name": "Storm Dragon",
      "image": "assets/sleeves/storm-dragon.png",
      "text": "Weather 3 storms.",
      "rule": { "metric": "mod:storms", "target": 3 },
      "tier": "silver"
    },
    { "id": "storm-starter", "name": "Storm", "rule": { "kind": "default" } }
  ],
  "change": {
    "dark-magician": { "text": "Summon Dark Magician.", "tier": "gold" }
  },
  "remove": ["kuriboh"]
}
```

- **id**: lowercase letters, digits and `-` (up to 64), with at least one letter, not a sleeve the game has. It is
  saved with the player's choice, so keep it once the mod is out.
- **image**: the sleeve picture in the mod (a card back, 2:3; 400 × 580 is plenty). Without it the game looks for
  `assets/sleeves/cards/<id>.jpg`.
- **name** is shown in the sleeve picker, **text** when a locked sleeve is pressed and on its achievement. **tier**
  (`bronze`, `silver`, `gold`, `rainbow`) makes it shine in the picker.
- **rule** is how it unlocks. Every sleeve that does not start unlocked is also an achievement (Collection ›
  Achievements) with its progress, like the game's sleeves:
  - `{"metric": "mod:<counter>", "target": n}` (or `{"kind": "mod", "key": "<counter>", "min": n}`): a counter of the
    mod (`count` in run.json rules) reaches n.
  - `{"metric": "achievement:<id>"}` (or `{"kind": "achievement", "id": "<id>"}`): an achievement is done, one of the
    mod's (an achievements.json id) or one of the game's (`character:5`, `sleeve:dark-magician`...).
  - `{"metric": "<number>", "target": n}`: a number the game keeps (`wins`, `runs`, `victories`, `max_gold`...).
  - `{"kind": "default"}`: unlocked from the start (no achievement). A sleeve with no rule is this.
  - The game's own kinds: `lifetime` (`key`, `min`: a total across runs, such as `draws` or `beat:Yami Marik`), `duel`
    (`key`, `min`: in one duel), `win` (`key`, optional `min`/`max`: at the winning moment, such as `hand`),
    `win_control` (`cards`: names on your field when you win), `streak` (`min` wins in a row without damage),
    `duelists` (`min` duelists with a won run), `duelists_level` (`level`, `min`), `run` (`key`: `no_traps`,
    `no_equips`, `tag`, `level_minus_one`, `loop3`), `mark` (`key`: `tutorial`, `draft`, `solomon`) and `level6_all`.
    The Mod Maker lists every key the game counts.
- **change** edits a game sleeve (`name`, `text`, `tier`, `image`, `rule`). **remove** takes game sleeves out of the
  picker (a player who chose one gets the normal back while the mod is on).
- Sleeves show on the player's own face-down cards and Deck piles. Tag partners and online opponents with the same
  mods see them too.
- Mod Maker: Card sleeves (picture, unlock rule with the mod's counters and achievements, shine; changed and removed
  game sleeves).

## Music: music.json

```json
{
  "tracks": [
    {
      "id": "storm-theme",
      "title": "Storm Theme",
      "file": "assets/music/storm-theme.mp3"
    },
    { "id": "storm-boss", "title": "Eye of the Storm" }
  ],
  "screens": {
    "title": ["storm-theme"],
    "shop": ["storm-theme", "ygo-tf3-11"],
    "victory": ["storm-theme"]
  },
  "opponents": { "5": "storm-theme", "aria": "storm-theme" },
  "bosses": { "1": "storm-boss" },
  "characters": { "0": "storm-theme" },
  "monsters": { "89631139": "storm-boss", "Dark Magician": "storm-theme" }
}
```

- **tracks**: new music. `id` is lowercase letters, digits and `-` (up to 40). `file` is an `.mp3`, `.ogg`, `.m4a` or
  `.wav` in the mod (without `file`, `assets/music/<id>.<ext>`). `title` (and `game`, the line under it) show in the
  music pickers (Settings › Sound › Music per Opponent, each duelist's own music, the Gallery). Tracks load only when
  they play; keep them small (a 3-minute MP3 at 128 kbps is about 3 MB).
- **screens**: the tracks of a screen (several take turns): `title`, `characters` (duelist select), `draft` (draft and
  route map), `shop`, `duel` (duels with no other track: replaces each opponent's own track), `boss` (the boss route
  and the cursed shop), `victory` (run won), `defeat` (run lost), `champion` (World Champion encore, Tag PvP), `packs`.
- **opponents**: the duel track against an opponent. **bosses**: the track when that opponent is the boss (boss
  music). **characters**: the duel track while playing a duelist. Keys are the game's ids, a mod duelist's `key`, or a
  name. Tracks can be the mod's or the game's (`ygo-tf3-08`...; the Mod Maker lists them).
- Order in a duel: the player's own picks (Settings) first in normal duels, then the boss's track (boss duels), the
  opponent's, the duelist's, the mod's `duel` screen music, then the game's choice. With "Boss music" turned off in
  Settings › Effects, boss duels keep the game's duel music.
- **monsters**: a track that takes over the duel music while that monster is face-up on the field, on either side, like
  a legendary monster's theme. Keys are a passcode or a card name. While several are on the field, the one playing
  keeps playing; when none is left, the duel's own track comes back. Players who turn off "Legendary Monster Music"
  (Settings › Effects) keep the duel music.
- A track with the id of a game track and `assets/music/<id>.m4a` in the mod replaces that track everywhere.
- Mod Maker: Music (tracks with their sound, music per screen, per opponent, per boss, per duelist and per monster,
  picked from the mod's and the game's tracks).

## Summon animations: summons.json

Any monster can get the full-screen summon the game's legendary monsters have (Blue-Eyes White Dragon, Dark Magician
and the others): its picture and name light up the field, the field shakes and the summon music plays. Name the
monster by passcode or card name; `color` is the colour of the light (pastel blue `#bcdff6` when left out) and
`hearts: true` adds the hearts of Dark Magician Girl's summon (and the cute summon music).

```json
{
  "monsters": {
    "Summoned Skull": { "color": "#c35cff" },
    "70781052": { "color": "#ff5252" },
    "Dark Magician Girl the Dragon Knight": { "hearts": true }
  }
}
```

The game's own legendary monsters keep their own look. Players who turn off Summon Cut-ins (Settings › Effects)
see the normal summon. In the Mod Maker: Looks & sound › Summon animations.

## Opponent lines: lines.json

```json
{
  "opponents": {
    "1": {
      "start": [
        "Prepare yourself!",
        {
          "text": "The storm answers only to me.",
          "voice": "assets/voices/kaiba-start.mp3"
        }
      ],
      "boss_start": [
        { "text": "You made it this far? Impressive. It ends here." }
      ],
      "win": [
        { "text": "As expected.", "voice": "assets/voices/kaiba-win.mp3" }
      ],
      "lose": "Impossible...",
      "win_picture": "assets/opponents/kaiba-win.png",
      "lose_picture": "assets/opponents/kaiba-lose.png"
    },
    "aria": { "start": ["Let the winds decide!"] }
  }
}
```

- Keys are opponents: the game's ids, a mod duelist's `key`, or a name.
- **start**: said beside the opponent's portrait when a duel against them starts. **boss_start** replaces it in boss
  duels. **win** when they win the duel, **lose** when they lose. One line is picked at random each time.
- A line is a text (up to 80 characters) or `{"text", "voice"}`; a voice alone is fine too. Voices play at the Voice
  Lines volume; a `win` voice plays instead of the game's defeat voice. Lines may use the game's own voice files
  (`assets/sfx/...`).
- **win_picture** / **lose_picture** replace the opponent's portrait on the duel screen when the duel ends.
- Solo runs only (Tag and Draft Duels keep the game's presentation).
- Mod Maker: Opponent lines (lines and voices per moment, win and lose pictures).

## Duel Looks: looks.json

```json
{
  "add": [
    {
      "id": "storm-field",
      "name": "Storm Field",
      "base": "shadow-realm",
      "preview": "assets/looks/storm-preview.png",
      "settings": {
        "accent": "#bcdff6",
        "active": "#1d4f73",
        "buttonBackground": "linear-gradient(#1b2a3a,#0b1420)",
        "buttonBorder": "#5d8fb0",
        "buttonRadius": "6px",
        "duelPicture": "assets/looks/storm-field.jpg",
        "duelBackground": "#06121acc",
        "zoneBackground": "#0a1c2a99",
        "zoneBorder": "#5d8fb0",
        "zoneRadius": "8px",
        "lifeMeter": "linear-gradient(#5aa0e6,#1d4f8c)",
        "enemyLifeMeter": "linear-gradient(#c45b70,#5e1730)",
        "font": "card",
        "cardBack": "assets/looks/storm-back.jpg"
      }
    }
  ]
}
```

- A Look joins Settings › Look and Cosmetics after the game's. The player's choice is saved as
  `mod:<mod id>:<look id>`; when the mod is off, the Default look is used.
- **id**: 2-40 lowercase letters, digits and `-`. **name**: up to 30 characters. **preview**: the picture in the Look
  picker (the game's are 320 × 200; without one, the base Look's picture shows).
- **base**: the game's Look it starts from: `""` (Default), `duel-disk`, `shadow-realm`, `clean-tournament`,
  `millennium-stone`, `kaiba-hologram` or `pixel-art`. Every setting left out keeps the base Look's.
- **settings** (the Mod Maker shows each base Look's own values):
  - Colours: `accent` (highlights, selected cards, titles), `active` (chosen tab), `phaseReady`, `completionStart`,
    `completionEnd`, `completionText`.
  - Buttons (on a base other than Default): `buttonBackground`, `buttonBorder`, `buttonText`, `buttonRadius`,
    `buttonActiveBackground`, `buttonActiveBorder`, `buttonActiveText`, `primaryButtonBackground`, `primaryButtonText`.
  - Duel field: `duelBackground` (a colour or gradient; with `duelPicture`, the tint over the picture), `duelPicture`,
    `textColour`, `font`, `zoneBackground`, `zoneBorder`, `zoneRadius`, `statBackground`, `statText` (ATK/DEF strip),
    `phaseBackground`, `phaseText`, `phaseActiveBackground`, `phaseActiveText`, `cardBack` (cards without a sleeve,
    the opponent's included).
  - Life Points: `lpBarBackground`, `lifeBackground`, `lifeMeter`, `enemyLifeMeter`, `lifeText`, `turnBackground`,
    `turnText`.
  - Card panel: `panelBackground`, `panelBorder`, `panelTitle`, `panelText`.
  - Duelist select (on a base other than Default): `selectTint`, `selectPanel`, `selectPanelBorder`,
    `selectTileBorder`, `selectChosenBorder`, `selectName`, `selectTitle`, `selectAccent`, `selectText`.
- Values: colours (`#bcdff6`, `#06121acc`, `rgba(0, 0, 0, .5)`, `hsl(...)`, colour names), gradients
  (`linear-gradient(...)`, `radial-gradient(...)`, a few layers separated by commas) where the setting takes a
  background, lengths (`6px`, `50%`), fonts (`default`, `serif`, `sans`, `mono`, `card`, `display`, `pixel`) and
  pictures of the mod (`assets/...`). Each value is checked and set on its own; anything else (`url(...)`, `;`,
  braces) is refused and reported. For changes these settings cannot make, use `ui/*.css` (Screen edits).
- Mod Maker: Duel Looks (base Look, preview picture, every setting grouped, with a colour picker, the base Look's
  values as placeholders and a small preview of the duel screen).

## Duel rules

- A `duel_start` rule in run.json can set `"master_rule": 2` (Master Rule 2 instead of the game's Master Rule 1).
  Speed Duels, Rush Duels and Master Rules 3-5 need screens the game does not have yet.

## Pictures, sounds, styles and texts

- `assets/...`, `sound/...`, `textures/...`: same path as the game's file replaces it, a new path adds a file.
- `ui/*.css`: styles added to every screen. `url(assets/...)` may point at the mod's own files.
- `i18n/<lang>.json` (`ar`, `de`, `es`, `fr`, `id`, `it`, `ja`, `ko`, `pt`, `tr`, `zh`, `zh-tw`):
  `{"ui": {"English text": "translation"}, "cards": {"<id>": ["name", "text"]}, "relics": {"<key>": ["name", "text"]}}`.
  `relics` takes your own relics and the game's you change; one mod holds every language, and each player sees theirs. An
  empty name or text stays in English. In the Mod Maker, a relic has a Translations box like a card's.
- **A new language:** `i18n/<code>.json` with a code the game does not have (2-3 letters, a region may follow:
  `nl`, `tr`, `pt-pt`) and a `language` entry:
  `{"language": {"name": "Nederlands", "locale": "nl-NL", "flag": "assets/flags/nl.svg"}, "ui": {...}, "cards": {...}}`.
  It shows in the game's language picker while the mod is on (the flag is optional; without one the picker shows
  the code). Texts and cards you do not translate stay in English. The Mod Maker's Translations page has
  "Add a language".

## Code (players are asked to trust the mod)

- `code/main.js`: `export default function (api) {...}` runs once the title screen is up. `api` has `toast`,
  `dialog`, `go`, `command`, `render`, `state`, `content`, `screen`, `showText(text, seconds)`,
  `playSound(path)`, `asset(path)`, `on(event, fn)` and `mod` (this mod's id, name, version).
- **Options and other mods:** `api.options` is this mod's option values, `{"<option id>": value}` (the player's
  choice, else the `default`). `api.mods` is the list of mods that are on, in load order:
  `[{id, name, version, order}]` (`order` 0 loads first). Both are read-only and hold this start's values (options
  apply after a restart). Read the game only through `api`: the game's own JavaScript files are bundled with names
  that change in every release and build, so importing them breaks.
- **Pages of your own:** `api.page({id, title, music, render(root, page)})` registers a full-screen page drawn in
  the game's frame (title bar, settings and close buttons; Esc and the controller's B go back to the main menu).
  `render` fills `root`; `page.data` is yours to keep between draws and `page.redraw()` draws again.
  `api.openPage(id, data)` shows it (`data` left out keeps the page's data), and a menus.json main card with
  `"page": "<id>"` opens it from the main menu. A page that throws is reported in a message; the game goes on.
- **Duels of your own:** `await api.duel({you, opponent, first, lua})` plays one duel and resolves to
  `{winner: "you" | "opponent" | "draw" | null, turns, left}`. `you` and `opponent` are
  `{deck: [ids], extra: [ids], lp, draw, character, relics: [keys]}` (deck 1-200 cards, extra up to 30, `lp` 1 to
  1,000,000 (8000), `draw` 0-20 (5), `character` an index in characters (0 and 1), relics up to 40). `first` is
  `"you"`, `"opponent"` or left out for the coin toss; `lua` is extra duel rules for this duel only. Cards must be
  in the game or in your mod's cards/cards.json. The duel is a Free Duel: nothing is saved, no run changes, and the
  player comes back to the page that started it (or the main menu). Leaving the duel resolves to
  `{winner: null, left: true}`; "Restart duel" in its menu plays it again. It is refused (the promise rejects) during
  another duel, a run's lesson or a Tag room.
- **Win animations:** `api.winAnimation({id, play(stage, ctx)})` registers a finale a card can name (Cards, "Win
  animations"). When that card's effect wins, the game opens its full-screen result window and calls `play` with an
  empty `stage` element covering the screen, then shows "You win" / "You lose" (if `play` did not) and closes it all.
  `ctx` has `result` (`"win"`, `"lose"` or `"tie"`), `text` (that line), `reason` (the `Duel.Win` reason), `cards`
  (`[{id, picture}]`, the cards that won), `width`, `height`, `image(src)` (an `<img>`), `asset(path)` (a mod file's
  URL), `animate(el, keyframes, options)` (Web Animations; returns the animation), `wait(ms)`, `showResult()` and
  `mod`. Rules that keep it safe and cheap: the game ends it after 10 seconds; every animation from `ctx.animate` is
  cancelled and every `ctx.wait` cleared when it ends; a `play` that throws falls back to the Exodia finale with the
  same cards; with Reduce Motion, Performance Mode or Compatibility Mode on, the game plays that finale instead of
  mod code. Animate only `transform` and `opacity` (no filters or shadows that change every frame) and use pictures the
  size they are shown, so phones keep up. The id is letters, digits, `-` and `_`; `pieces`, `countdown` and `none` are
  the game's.

  ```js
  api.winAnimation({ id: "blight", play: async (stage, ctx) => {
    for (const [i, card] of ctx.cards.entries()) {
      const img = ctx.image(card.picture);
      img.style.cssText = `position:absolute;left:${10 + i * 16}%;top:30%;width:14%`;
      stage.append(img);
      ctx.animate(img, [{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "none" }],
        { duration: 500, delay: i * 150 });
    }
    await ctx.wait(1500 + ctx.cards.length * 150);
    ctx.showResult();
    await ctx.wait(1500);
  } });
  ```
- `code/deck-builder.js`: the deck builder screen ("Build your deck").
  `export default function (db) {...}` runs once at start and gets only `db`, nothing else of the game:
  - `db.addButton({id, label, title, onClick(ctx)})`: a button in the filter row.
  - `db.addSort({id, label, compare(a, b, ctx)})`: a Sort option. `a` and `b` are cards; below 0 puts `a` first.
  - `db.addTab({id, label, filter(card, ctx)})`: a tab beside All, Monster, Spell, Trap and Extra Deck that shows
    the cards `filter` keeps.
  - `db.addSection({id, title, where, render(root, ctx)})`: a panel above the filters (`where: 'top'`) or below the
    cards (`'bottom'`). `render` fills `root` and runs again after every change to the deck.

  A card is `{index, id, name, desc, typeName, kind ("Monster", "Spell" or "Trap"), extra, level, atk, def, race,
attribute, archetypes (set codes), type (EDOPro type bits), inDeck}`; `atk` and `def` are what the player sees,
  relics included. `ctx` has `cards()` (the whole collection), `deck()` (the cards in the deck), `run` (`lp`,
  `coins`, `round`, `duelist`), `readOnly` (a fixed deck), `add(index)` and `remove(index)` (like the player's own
  taps: copy limits and fixed decks still apply), `toast(text)`, `redraw()` and `mod`. Ids are letters, digits,
  `-` and `_`; the same id again replaces the old one. A part that throws shows one message and the screen goes on
  without it. A mod's Sort option is not remembered after the game closes.

- `code/opponent-select.js`: the "choose your next opponent" screen: how it looks and what picking does.
  `export default function (screen) {...}` runs once at start and gets only `screen`:
  - `screen.decorate({id, card(el, opponent, ctx)})`: change each opponent's card (`el`) after it is drawn.
  - `screen.addSection({id, title, where, render(root, ctx)})`: a panel above (`'top'`) or below (`'bottom'`) the
    opponents.
  - `screen.addButton({id, label, title, onClick(ctx)})`: a button under the opponents.
  - `screen.replace({id, render(root, ctx)})`: draw the whole screen yourself (the last mod's wins).
    `ctx.gameScreen(root)` puts the game's own opponent cards in `root`, to wrap or restyle them.
  - `screen.onChoose({id, choose(opponent, ctx)})`: runs when the player picks an opponent; return `false` (or a
    promise of false) to stay on the screen, for example to ask something first.

  An opponent is `{id, name, picture, revealed, boss, reward: {category, label, pack, packName, relic, relicName},
curses}`. A hidden opponent's name is given too: show it only when `revealed` is true, unless your mod means to.
  `ctx` has `opponents()`, `run` (`lp`, `coins`, `round`, `duel`, `loop`, `boss`, `duelist`), `choose(id)` (starts
  that duel, as the player's own tap), `reveal(id)` (pays the usual price; resolves to false when the player
  cannot), `gameScreen(root)`, `toast(text)`, `redraw()`, `command(name, value)` (this mod's `code/python/commands.py`)
  and `mod`. A part that throws shows one message and the screen goes on without it. Styles in `ui/*.css` change the
  screen's look too (`.route-page`, `.routes`, `.opponent`).

- `code/cpu.js`: your own CPU, see [Your own CPU](#your-own-cpu-codecpujs-experimental) below.
- Run timelines: `api.on('stop', s => ...)` in `code/main.js` hears of every stop of the run's timeline (see Run
  timelines: "Code at any stop").
- `code/python/hooks.py`: functions `on_content_loaded(content)` and `on_cards_installed(game)`, and
  `on_routes(run, rng)` after each "choose your next opponent" screen is made: change `run["routes"]` (the opponent
  ids), `run["route_rewards"]` (`{"<id>": {"key", "label", "pack", "relic"}}`), `run["revealed_opponents"]` and
  `run["route_curses"]` as you like.
  More hooks: `on_opponents(run, ids, boss)` before the screen is made (and before a boss is planned): take opponent
  ids out of `ids`, in place, to keep them out of this duel (an empty list is ignored); `on_shop_stocked(run, items,
rng)` and `on_shop_item_bought(run, item, rng, obtained)` for the shop; `on_relic_allowed(run, key)`: return `False`
  to keep a relic out of this run's shop and relic choices (anything else changes nothing).
- `code/python/commands.py`: the mod's own commands, for screens and modes of its own. `api.command('mod:<mod id>:<name>',
value)` calls `dispatch(name, value, save)` there and resolves to what it returns.
  `save.read(default)` and `save.write(data)` keep one JSON file of the mod's own, `saves/mod-<mod id>.json`, at most
  2 MB; it is kept with the save the mods play on and left alone when the mod is off. The game's own save files are
  not handed over. Other `code/python/` files sit beside it: `.py` modules (`from . import helper`) and the data they
  read (`.json`, `.txt`, `.csv`, up to 3 folders deep: `Path(__file__).parent / 'data' / 'tables.json'`). A failing command answers
  `{"error": ...}` and is listed in the Mod Manager.
- `code/lua/*.lua`: rules loaded in every duel.
- `relics/<key>.lua` and `relics/<key>.py`, `curses/<key>.lua`, `cards/scripts/c<id>.lua`: see Relics, Curses and
  Cards above.
- Locks from Python (`mod_unlocks`): `register(kind, key, name, unlock, mod)`, `available(kind, key, profile)` and
  `lock_text(kind, key)`. In the page, `profile.mod_locks["<kind>:<key>"]` is `{id, text, done}` (`modLocked` and
  `modLockText` in `mod-unlocks.js`).

### Your own CPU: code/cpu.js (experimental)

Your own code can pick the CPU's moves in duels. Try CPU hints (`cpu.json`) first: they need no code and are enough for
most cards. This is new, so details may still change; fields will be added, and the ones below should keep their names.
A working mod to copy from is [examples/cpu-sample](examples/cpu-sample).

```js
export default function (cpu) {
  cpu.add({
    id: "my-cpu",
    plays: (duel) => duel.cpu.name === "Aria",
    choose(question, memory, duel) {
      if (question.kind !== "battle") return; // the game's CPU decides
      return question.moves.find((move) => move.does === "attack")?.index;
    },
  });
}
```

- **`plays(duel)`** (optional): which duels this CPU plays; left out, all of them. `duel` is `{mode, cpu: {id, name},
  opponent: {id, name}, boss}`. `mode` is `campaign`, `free`, `tag`, `watch` (Watch CPU Duel, where it can play both
  sides) or `deck_test` (`name` is then the deck's name). In `tag` and `deck_test` there is no `id`, and `boss` is only ever true in `campaign`.
- **`choose(question, memory, duel)`** runs for every decision. Return a move's `index`, or, for the kinds `cards` and
  `tribute`, a list of card indexes such as `[0, 2]`. Return nothing and the game's CPU decides, so you can write code
  for one card or one situation only. It must answer at once: no `async`.
- **`memory`** is an empty object of your own, kept for the whole duel (one per side).
- With several CPUs, the one added last is asked first; the next one is asked when it returns nothing.

`question` holds:

- `kind`: `main` (Main Phase), `battle`, `chain` (activate something in response?), `effect` and `yes_no`, `option`,
  `position`, `zone`, `number`, `pick` (cards one by one), `cards` and `tribute`. Other decisions (cards that must add
  up to a Level, counters, sorting, naming a card) stay with the game's CPU and are not asked.
- `moves`: the legal moves, `[{index, does, text, card}]`. `does` is `summon`, `special_summon`, `set_monster`,
  `set_spell_trap`, `activate`, `change_position`, `battle_phase`, `main_phase_2`, `end_turn`, `attack`, `pass`, `yes`,
  `no`, `attack`/`defense`/`face_down_defense` (for `position`), `select`/`unselect`/`finish` (for `pick`) or
  `choose`. A `zone` move has `side`, `zone` and `slot`.
- `cards`, `min` and `max` for `cards` and `tribute` (`moves` is empty then): the cards to choose from, each with its
  `index`; a Tribute's `worth` is how many Tributes it counts for. `hint` is EDOPro's HINTMSG number (500 Tribute, 501
  discard, 502 destroy...) or null.
- `gameMove`: what the game's CPU would do, in the same form (null when that is not one of the moves).
- `me` and `opponent`: `{lp, hand, monsters, spells, graveyard, banished, deck, extra}`; `deck` and `extra` are counts.
- `turn`, `phase` (`draw`, `standby`, `main1`, `battle`, `main2`, `end`), `myTurn`, `text` (the question, when it has
  one), `source` (`{id, name}`, the card whose effect is asking, or null) and `chain` (`[{id, name, side}]`).

A card is `{id, name, side ("me" or "opponent"), zone, slot, faceUp, attackPosition, type, race, attribute, level, atk,
def, negated, attacks}`; `atk` and `def` are the current ones. **The CPU does not cheat:** a card it cannot see, such as
your hand or a Set card, has `id` 0 and no name, and a Set monster's ATK and DEF are the game's usual guess.

Everything you get is a copy, so changing it changes nothing in the duel. Code that throws, returns something that is
not legal, or takes over 250 ms three times is switched off for the rest of that duel: the game's CPU takes over and
the Mods window says why. After 200 answers in one turn the game's CPU finishes the turn. Code that never returns
freezes the game, so keep loops short; phones are several times slower than a PC.

It plays the CPU's side in the campaign, Free Duels, Tag, Watch CPU Duel and the Mod Maker's "Test against…", where it
plays only the tested deck, so the win rate compares it with the game's CPU. It does not play in Draft Duels, Shadow
Betting, the tutorial, or for the player (Autoplay, Millennium Puzzlebox).

## Mods made with the Mod Studio

Sairox's "YGO Rogue Mod Studio" writes this format (`format: 1`, `.ygomod` files install like `.zip`). Its extra
fields load as described above: Synchro and Xyz cards, `slot_weights`, `admin_only`, `studio_tiers`, `boss_allowed`,
`deck_alternatives`, `won_as:<key>` unlocks, and relics.json `studio_effects` (`[{"kind", "amount", "filter"}]`, up
to 4: any of the game's relic effect kinds, `archetype_atk` with an archetype code like `"0xf"`, and
`archetype_szone_atk`: monsters of the archetype gain `amount` ATK for each monster card of it face-up in your Spell &
Trap Zone; the game writes their Lua, so they need no trust). Not read: `era` (eras are a mod's own rules, written
with the hooks above), `foil_weights`, `studio_deck_ai`, `admin.json`, `wiki/`, `editor/`.

**Pictures of real cards:** a card a mod adds by its real ID (below 191,000,000) without a picture in the mod gets
it the way the Maker's import does: after the game starts, the game downloads it from the Maker's picture relay
(`https://mod-maker.ygo-rogue.pages.dev/card-pic/<id>.jpg`, YGOPRODeck's picture), scales it to 288 × 420 and keeps it
on the device (`android/web/mod-card-pictures.js`). Until then, and offline, the card shows a drawn stand-in; from the
next start it shows at once. Kept pictures are not mod files, so they change nothing for online pairing. A picture in
the mod (`cards/art/<id>.jpg`) always wins and needs no connection; cards of the mod's own IDs need one.

## Writing Lua card scripts

Most effects can be built from blocks (see Cards). An effect the blocks cannot make gets a Lua script:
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

At the start of the duel, add a card from your Deck to your hand (at random: nobody chooses before the opening hands):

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

Once per duel, during your Standby Phase, choose a card from your Deck (the "Or a Lua script" box starts with this):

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

## Large mods

A mod can be up to 2 GB and 60,000 files (a whole card expansion with its pictures). A ZIP over 32 MB is read a piece
at a time: its pictures, sounds and other non-text files go straight to the device's storage and are only read when a
screen shows them, so a large mod starts as fast as a small one and does not fill the phone's memory. ZIP64 archives
(what ZIP tools write past 65,535 files or 4 GB) are read too. Tips for large mods:

- Install them from the Mods window ("Install a mod…" or a GitHub link) or the Android mods folder (up to 2 GB; a
  large one is ready at the next start). The Windows and Linux apps' mods folder only takes ZIPs up to 64 MB.
- Card pictures go in `assets/cards/<id>.jpg` (or `cards/art/<id>.jpg`), JPG or WebP, about 30-60 KB each.
- Keep text in a few large files (cards/cards.json, i18n/*.json) rather than thousands of small ones; text is read
  into memory at every start.
- The device needs about the mod's size free. A full device says so when you install, and nothing is changed.

## What modded play changes

- Mods never change the game's own files. They are laid over the game while it runs (pictures and sounds from the
  mod, data and scripts merged as they load, Python files rebuilt at every start), so a start with every mod off is
  the plain game. A mod's picture never enters the game's card-picture cache.
- **Save copies:** the first start with mods playing on the normal save keeps a copy of that save first (Mod Manager
  › **Save copies…**, the newest 12). Restoring one keeps the current save as a copy too. Mods on their own save never
  touch the normal save.
- Online rooms (Tag, Draft, Ultimate Collector) only pair players with exactly the same mods, files and option values
  (cpu.json and deck-rules.json included).
- Global stats and cloud save are uploaded; replays, behaviour reports and achievement sync stay on the device.
  Cloud save keeps a separate modded copy on the same code (one for mods on the normal save, one for each set of
  mods on their own save), marked with the mods' names. It never changes the normal cloud save, and Restore from code
  finds it only while the same mods are on. A Mod Maker test uploads nothing.
  Results that name a duelist, an opponent or a relic (Character, CPU and relic stats) are uploaded only while every
  mod on is "looks only": made of `mod.json`, its icon, `changes.json`, notes (`.md`, `.txt`), `cards/art/`,
  `assets/`, `sound/`, `textures/`, `ui/`, `i18n/`, `sleeves.json`, `music.json`, `summons.json`, `lines.json` and `looks.json`, with
  no code.
- If the game does not finish starting with mods on, the next start skips them once.
- **Tag:** the shared starting coins follow the host's mod rules and mode. Hosts can pick a mod's modes and its
  Challenge Levels past 6. Mod duel rules come from the host's run, so the second seat's own duel rules are not added.
  The last Endless loop in Tag stays the game's.
- **Draft Duels** deal from the game's own cards, packs and duelists (first two loadouts), so a mod's packs, cards,
  duelists and modes do not reach them yet.

## Testing a mod from the Mod Maker

"Test in game" in the Mod Maker opens the game in a new tab with `?modtest` and sends it the mod (the game's
`mod-test.js`). The game shows what the mod changes, warns about code, and asks before starting. Then it restarts with
only that mod (and installed mods it `requires`), on a save of its own: a copy of your save or a new save, your
choice. Nothing is uploaded during a test, not even global stats, and installed mods are off. A banner at the top says
a test is running. Click "Test in game" again after a change: the game restarts with the new version straight away
(it asks again if the new version adds a code file). The game sends its start, the mod's problems and script errors
back to the Maker's "Check & export" page. The test belongs to that tab; close it to end the test. The Maker's
"Game to test in" setting picks the game's address (the webapp by default).

"Test in a duel…" (on each card, and on each relic's Code section) tests one card or relic straight away. A window
sets up both sides, card by card: the hand (up to 10 cards), monsters (up to 5: face-up Attack Position, face-up
Defense Position or Set; tokens are made on the field), Spells and Traps (up to 5, Set or face-up; Field Spells always
face-up), the GY and banished cards (up to 30 each, Extra Deck monsters too), cards in the Deck (for search effects),
LP and relics. A card can be added several times. Each side's Deck is random Level 4 Normal Monsters plus the cards put
in it (the default), only the cards put in it, or a whole deck: one of the mod's, a starter deck or any game opponent's
deck (the placed cards come from it first). "Play both sides" lets you make the opponent's choices too: no CPU plays,
and the board turns around (that side's hand, relics and duelist) whenever the opponent has to act; chain windows where
the waiting side has nothing to chain pass by themselves. The game then opens a Free Duel on turn 3, in your Main Phase
1; duel-start effects (relics, mod rules) still apply. "Skip setup" sends the card in your hand (or the relic) and
fills both hands to 5 with random Level 4 monsters. The window keeps the last setup while the Maker is open. A second
test duel with the same mod version starts in the open game at once, with no restart or loading (a changed mod still
restarts the game).

### Testing a deck (Duelists › Deck builder)

The Mod Maker's Deck builder page makes and edits the mod's decks (`decks/<name>.ydk`, picked per tier for a mod
opponent with "Use it for this tier" or on Opponents & decks), or changes one of the game's decks (a `.ydk` with the
game deck's file name replaces that deck wherever it is played). It searches the game's cards and the mod's, checks the
deck rules as you go (40-60 Main Deck cards, at most 15 in the Extra Deck, 3 copies of a card, Fusion Monsters in the
Extra Deck only), reads and writes `.ydk` text (a card list such as "3x Dark Magician" from the game's deck editor
reads too) and downloads the `.ydk`.

"Test against…" runs 5-100 quick CPU-against-CPU duels between the deck and a game deck or another mod deck, with the
mod's cards, scripts and cpu.json hints. It shows wins, losses, draws, the win rate (a draw counts half) and the
average turns. Each deck goes first in half of the duels; a duel stops at 80 turns (a draw, "reached the turn limit").

The Maker sends the mod to the game as "Test in game" does, with the scenario
`{"deckTest": {"id", "name", "deck": {"main", "extra"}, "opponent": {"name", "main", "extra"}, "games"}}`. The game
(`mod-deck-test.js`) checks the decks, plays the duels in a Web Worker (on the main thread where module workers are
missing), shows a small progress panel, and posts `{"type": "ygo-mod-deck-test", "id", "state": "started" |
"progress" | "done" | "error", "done", "games", "summary", "warnings", "message"}` back to the Maker's window (only to
the Maker's origin). `summary` is `{games, wins, losses, draws, failed, capped, winRate, averageTurns, errors}`. A
second test of the same mod version starts at once without reloading the game. Test duels record no replays and change
no save or stats.
