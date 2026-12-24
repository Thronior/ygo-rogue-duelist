# Making a mod by hand

YGO Rogue Duelist installs mods from `.zip` files: the player opens **Mods** (the icon under the Discord icon on the
main menu), presses **Install a mod…**, picks the ZIP, presses **Install** and then **Restart game**. That is all a
player ever does. This page is for people who build a mod themselves, with a text editor and a ZIP tool, instead of
the **Mod Maker** (https://mod-maker.ygo-rogue.pages.dev, also behind the **Make a mod** button in the game's Mods
window). Follow it and your ZIP installs with those clicks on every version of the game: the web version, the
Windows and Linux apps and the Android app.

The full file format is in [MODDING.md](MODDING.md). Finished mods to copy from are in [examples/](examples); the
one this page builds, step by step, is [examples/first-mod](examples/first-mod).
Card and relic effects the blocks cannot make are written in Lua: see [LUA.md](LUA.md).

## What you need

- **A text editor that saves UTF-8.** Visual Studio Code, Notepad++, Sublime Text or Windows Notepad all work. VS Code
  is the most helpful: it underlines JSON mistakes (a missing comma, a stray quote) while you type.
- **A ZIP tool.** The one built into Windows, macOS or Linux is enough. 7-Zip works too, with the settings below.
- **The game**, to test the mod. Any version works.

## Step 1: make a folder

Make a folder for the mod, for example `my-first-mod`. Everything the mod contains goes in it. When it is done it
looks like this:

```
my-first-mod/
├── mod.json            the mod's name and id (the only file every mod needs)
├── packs.json          new packs
└── cards/
    ├── cards.json      new and changed cards
    └── art/            card pictures (optional)
        └── 201990001.jpg
```

File and folder names are case-sensitive and must be exactly as written here and in MODDING.md: `cards/cards.json`,
not `Cards/Cards.json`. Use plain letters, digits, `-`, `_` and `.` in your own file names.

## Step 2: write mod.json

Create `mod.json` in the folder:

<!-- file: mod.json -->

```json
{
  "format": 1,
  "id": "my-first-mod",
  "name": "My First Mod",
  "version": "1.0.0",
  "author": "Your name",
  "description": "Two new cards in a new pack that Yami Yugi starts with, and a stronger Kuriboh."
}
```

- **`id`** (required): 2-40 characters made of lowercase letters, digits, `-` and `_`, starting with a letter or a
  digit. It is how the game recognises your mod, so never change it once players have it: installing a ZIP with the
  same `id` replaces the installed one (that is how players update).
- **`name`** (required): what players see, up to 60 characters.
- **`version`**: raise it with every release you share (`1.0.0`, `1.1.0`, `2.0.0`…). The install window shows
  "Replaces the installed v1.0.0" when a player updates.
- **`format`**: always `1`.
- **`author`** and **`description`** (up to 600 characters) are shown in the install window.
- Optional extras: `icon` (a PNG, JPG, WebP or GIF in the mod, up to 1 MB, shown next to the mod's name),
  `separateSave` (`true` suggests a separate save; players choose), `options` (settings players change in the Mods window),
  `changelog` and `updateUrl` (patch notes and updates from GitHub), `requires` and `loadAfter` (other mods). See
  "mod.json" in MODDING.md.

## Step 3: add what the mod changes

Every data file has the same shape: `add` for new things, `change` for edits to the game's things (keyed by their
id) and `remove` for things to take out. You only write the fields you need; the game fills in the rest.

**New and changed cards** go in `cards/cards.json`:

<!-- file: cards/cards.json -->

```json
{
  "add": [
    {
      "id": 201990001,
      "name": "Lantern Knight",
      "type": "Normal Monster",
      "race": "Warrior",
      "attribute": "LIGHT",
      "level": 4,
      "atk": 1800,
      "defense": 1200,
      "desc": "A knight who walks the dark roads with a lantern that never goes out.",
      "packs": ["MOD-FIRST"]
    },
    {
      "id": 201990002,
      "name": "Lantern Light",
      "type": "Spell Card",
      "race": "Normal",
      "desc": "",
      "effects": [{ "kind": "activated", "acts": [{ "k": "draw", "n": 1 }] }],
      "packs": [{ "pack": "MOD-FIRST", "rarity": "Rare" }]
    }
  ],
  "change": {
    "40640057": { "atk": 500, "data": { "attack": 500 } }
  }
}
```

- **Card IDs:** new cards need IDs from 201,000,000 to 299,999,999. Pick a block of your own (here 2019900xx) so
  two mods never use the same ID. Lower IDs belong to the game.
- **Effects without code:** `effects` is built from the game's effect blocks (`{"k": "draw", "n": 1}` draws a card).
  Leave `desc` empty and the game writes the card text from the blocks, in every language. The blocks are listed in
  `data/randomizer/BLOCKS.md`; the easiest way to build them is the Mod Maker's block editor, then copy the JSON.
- **Changing a game card:** put it under `change` with its card ID (40640057 is Kuriboh). Change both the shown
  value (`atk`) and the duel value (`data.attack`).
- `packs` puts the card in packs; `decks` can add it to opponents' decks. Every field is in "Cards" in MODDING.md.

**New packs** go in `packs.json`:

<!-- file: packs.json -->

```json
{
  "add": [
    {
      "id": "MOD-FIRST",
      "name": "Lantern Road",
      "common": [
        201990001, 40640057, 23771716, 40387124, 77568553, 47372349, 38035986,
        70924884, 64428736
      ],
      "rare": [201990002],
      "shop_chance": 0.5
    }
  ]
}
```

`common` and `rare` list the card IDs in each slot (any of the game's cards and your own). **A pack needs at least
9 different cards** in all, or it cannot be opened. `shop_chance` is the share of shops that stock the pack (0 to 1): `1` puts it in every shop, in one of the random
pack slots; `0.25` in one shop in four. Without it, the pack is one of the many the shop picks from at random. Pack
art goes in `assets/packs/<pack id>.jpg`.

**Starting packs** belong to the duelist, in `characters.json`:

<!-- file: characters.json -->

```json
{
  "change": {
    "0": {
      "loadouts": {
        "0": {
          "starting_packs": [
            "character",
            "character",
            "EN-MFC",
            "WC4-16",
            "MOD-FIRST"
          ]
        }
      }
    }
  }
}
```

Character 0 is Yami Yugi and loadout 0 his first. `starting_packs` are the packs he opens at the start of a run, in
order: `"character"` means his own character pack, then the game's two supporting packs, then the new one.

**Everything else** works the same way, each in its own file. The game reads these names (anything else in the ZIP
is kept but not used):

| File                                                                | What it changes                                                                 |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `cards/cards.json`, `cards/art/<id>.jpg`, `cards/scripts/c<id>.lua` | cards, their pictures, card scripts (code)                                      |
| `packs.json`                                                        | packs                                                                           |
| `characters.json`, `decks/<name>.ydk`                               | playable duelists, loadouts, opponents and their decks                          |
| `relics.json`, `curses.json`, `weights.json`                        | relics, curses and how often relics are offered                                 |
| `run.json`, `bosses.json`, `challenges.json`, `modes.json`          | run rules, bosses, Challenge Levels, Easy/Endless and new modes                 |
| `deck-rules.json`                                                   | deck size, copies and banlists (also changing during the run)                   |
| `achievements.json`, `feats.json`                                   | achievements (and unlocks), duel feats                                          |
| `events.json`, `menus.json`                                         | events, emotes, speech bubbles, menu buttons                                    |
| `cpu.json`                                                          | how the CPU plays your cards                                                    |
| `randomizer.json`                                                   | the card randomizer                                                             |
| `sleeves.json`, `music.json`, `lines.json`, `looks.json`            | card sleeves, music, opponent lines, Duel Looks                                 |
| `ui/layout.json`, `ui/*.css`                                        | screen edits and styles                                                         |
| `i18n/<language>.json`                                              | texts in other languages (`fr`, `de`, `es`, `it`, `pt`, `ja`, `ko`, `zh`, `ar`) |
| `data/<name>.json`                                                  | the game's own data files, patched                                              |
| `assets/…`, `sound/…`, `textures/…`                                 | pictures and sounds the files above point to                                    |
| `*.js`, `*.py`, `*.lua`                                             | code (players are asked to trust the mod first)                                 |

MODDING.md has a section for each file, with every field.

## Step 4: add pictures (optional)

- **Card pictures:** `cards/art/<card id>.jpg` (or `.png`), the card's artwork. A card without one is still playable.
- **Pack art:** `assets/packs/<pack id>.jpg`.
- **Mod icon:** a square picture (256 × 256 is plenty) named in `mod.json` `"icon"`.
- Keep pictures small (JPG for art, under a few hundred kB each). A mod may be up to 256 MB unpacked, but a small one
  installs faster on phones.

## Step 5: check your JSON

Before zipping, open each `.json` file in VS Code (or paste it into any JSON checker) and make sure there are no
errors. The usual mistakes:

- a comma after the last item of a list or object (`"1.0.0",}`): remove it;
- a missing comma between two items;
- straight quotes only: `"name"`, never curly quotes copied from a word processor;
- comments (`// …`) are not allowed in JSON. For a note, add a `"_comment": "…"` field at the top of the file (next
  to `add` / `change`): the game ignores it.

## Step 6: zip it

Zip the files so `mod.json` is at the top of the ZIP. Zipping the folder itself is fine too: the game finds
`mod.json` inside it.

- **Windows:** open the folder, select everything inside it (Ctrl+A), right-click → **Send to** → **Compressed
  (zipped) folder** (Windows 11: **Compress to ZIP file**). Or right-click the folder itself and do the same.
- **Windows PowerShell:** `Compress-Archive -Path .\my-first-mod\* -DestinationPath my-first-mod.zip`
- **macOS:** right-click the folder → **Compress "my-first-mod"**.
- **Linux:** `cd my-first-mod && zip -r ../my-first-mod.zip .`
- **7-Zip:** Add to archive → Archive format **zip**, Compression method **Deflate** (not LZMA, BZip2 or Deflate64),
  no password.
- **Android:** most file managers have **Compress** / **Zip** on a selected folder.

The game takes care of the rest of what ZIP tools do on their own: the `__MACOSX` folder and `.DS_Store` files macOS
adds, `Thumbs.db` and `desktop.ini` from Windows, Windows' backslashes in paths, the mod being one or two folders deep,
`Mod.json` or `mod.json.txt` (Notepad's hidden `.txt`) instead of `mod.json`, and text files saved by Notepad as
"Unicode" (UTF-16) or "UTF-8 with BOM". Rename the ZIP however you like; only its contents count.

Do not use RAR or 7z archives: the game only reads ZIP. A `.ygomod` file is a ZIP with another name and works too.

## Step 7: install and test it

1. Start the game, open **Mods** (under the Discord icon on the main menu).
2. **Install a mod…** → pick your ZIP. The install window shows the mod's name, version, author, description and a
   summary of what it changes ("2 new cards, 1 changed card · 1 new pack · 1 changed duelist"). Check that summary: a
   file that is missing from it was not found (wrong name or folder).
3. **Install**, then **Restart game**. The mod is on. For this example: start a run with Yami Yugi and the Lantern
   Road pack is in his starting packs, with Lantern Knight and Lantern Light in it; Kuriboh has 500 ATK.
4. Problems the game finds while loading a mod (an unknown effect block, a card ID in the game's range, a pack that
   does not exist…) are listed at the top of the Mods window, each with the mod's name. Fix them, zip again and
   install again: the new ZIP replaces the old one.

**On the apps** you can also skip the Install button: the Windows, Linux and Android apps have a `Mods` folder, and
every ZIP put there is installed when the game starts. The Mods window shows where it is.

- Windows: `Documents\Yu-Gi-Oh! Rogue Duelist\Mods`
- Linux: `~/.local/share/ygo-rogue-duelist/Mods`
- Android: `Android/data/com.shadowrun.game/files/Mods` (copy the ZIP there from a PC over USB)

"Change mods folder…" in the Mods window picks another folder instead (on Android, any folder the system's folder picker
offers, such as Download); its ZIPs are installed right away, and "Default mods folder" goes back.

Removing a mod in the Mods window keeps it removed until its ZIP changes; deleting the ZIP does not uninstall it.

**Testing safely:** players choose the save a mod plays on when they turn it on (pick "A separate save" while you
try things out; `"separateSave": true` suggests it to everyone), or test from the Mod Maker ("Open a mod ZIP…", then "Test in game"), which runs the game with only
your mod on a test save.

## Step 8: share it and update it

- **Share** the ZIP however you like (Discord, itch.io, GitHub, a file host). Players only press Install.
- **Update:** keep the same `id`, raise `version`, zip again and share the new ZIP. Installing it replaces the old
  version; the player's save and the mod's on/off setting stay. Add `changelog` to `mod.json` and players see "What's
  new in My First Mod v1.1.0" once after updating.
- **Automatic updates:** put the mod on GitHub, set `"updateUrl": "https://github.com/<you>/<repo>"` and publish each
  version as a GitHub release tagged `v1.1.0` with the ZIP attached. The game checks once a day and offers (or
  installs) the update. See "Patch notes and updates" in MODDING.md.

## When something goes wrong

These are the messages the Install button shows, and what to do:

| Message                                                               | Fix                                                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| This file is not a ZIP archive.                                       | Zip it again with one of the tools above.                                               |
| This file is a RAR archive / a 7z archive, not a ZIP.                 | Unpack it and zip the files as a `.zip`.                                                |
| This ZIP has no mod.json.                                             | `mod.json` is missing or in the wrong place: put it next to the other files of the mod. |
| mod.json is not valid JSON: … (line 5 column 22)                      | Fix the JSON at that line (usually a missing or extra comma).                           |
| cards/cards.json is not valid JSON: …                                 | The same, in that file.                                                                 |
| mod.json needs an "id" of 2-40 lowercase letters, digits, "-" or "_". | `"id": "my-first-mod"`, no spaces or capitals.                                          |
| mod.json needs a "name".                                              | Add `"name"`.                                                                           |
| Unsupported compression in …                                          | Zip it with Deflate (7-Zip: Compression method "Deflate").                              |
| Encrypted ZIP archives are not supported.                             | Zip it without a password.                                                              |
| This mod needs a newer version of the game.                           | `"format"` must be `1`.                                                                 |

And after installing:

- **Nothing changed in the game:** did you press Restart game? Is the mod **On** in the Mods window? Is the file name
  right (the install summary lists what was found)?
- **A card has no effect:** the Mods window names the block the game did not know.
- **"the pack … has 4 different cards; a pack needs at least 9"** in the Mods window: add cards to that pack, or a
  new run cannot open it.
- **Two mods change the same thing:** the one lower in the Mods list wins; `loadAfter` in `mod.json` makes yours load
  after another mod.
- **Online rooms** only match players with the same mods (and the same mod options) on, and with mods on the game only
  uploads global statistics.

## The short checklist

1. `mod.json` with an `id` and a `name`, at the top of the ZIP (or in the one folder the ZIP holds).
2. The game's file names, exactly as in MODDING.md.
3. Valid JSON in every `.json` file, saved as UTF-8.
4. New card IDs from 201,000,000 to 299,999,999, in a block of your own.
5. A normal ZIP (Deflate, no password), not RAR or 7z.
6. Same `id` and a higher `version` for every update.
7. Installed with Install a mod… → Install → Restart game, and the Mods window shows no problems.
