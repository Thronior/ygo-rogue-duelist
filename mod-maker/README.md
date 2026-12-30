# YGO Rogue Duelist · Mod Maker

Makes mod ZIPs for YGO Rogue Duelist without code: cards (effects from the game's own effect blocks, as drag-and-drop
blocks), packs, duelists and loadouts, opponents' decks (new ones, or changes to the game's), relics (normal, fused
and shadow relics with effects from drag-and-drop when/if/do blocks; the game's relics with their own Lua to read or
edit, and Python for what relics do outside duels), curses (the same blocks or Lua) and relic weights, run
rules, bosses, Challenge Levels, achievements, events, menus, screen edits, pictures, sounds and texts. Code files
(JavaScript, Python, Lua) can be added too; players are asked to trust mods with code. The format is the one in the game's `docs/modding/MODDING.md`.

Players install the exported ZIP from the Mods icon under the Discord icon on the game's main menu.

## Use it online

The Maker is hosted at https://mod-maker.ygo-rogue.pages.dev. Your mod is saved in your browser (IndexedDB) after
every change; export the ZIP to keep a copy or share it. "Test in game" opens the game at https://ygo-rogue.pages.dev
(it has the mod loader since 0.2.56) on a test save that uploads nothing. The game's address can be changed on the
Check & export page (a copy of the game on your own computer, for example).

How to make a mod the in-game loader accepts: [docs/modding/README.md](../docs/modding/README.md); the full format is
in [docs/modding/MODDING.md](../docs/modding/MODDING.md).

## Run it locally

A static page with no build step. Serve the folder over HTTP (ES modules do not load from `file://`):

    python -m http.server 4260 --directory mod-maker

then open http://127.0.0.1:4260.

## Files

- `index.html`, `style.css`, `app.js`: the page, its pages (one per mod file) and import/export.
- `form.js`: the form system (fields, lists, maps, effect blocks).
- `schemas.js`: what each mod file holds, as forms.
- `store.js`: the project, saving, ZIP import/export and the checks before export.
- `test-in-game.js`: "Test in game" (header and Check & export page). Opens the game in a new tab with `?modtest`
  and sends it the mod; the game asks, restarts with only this mod on a test save, uploads nothing, and reports back.
- `test-duel.js`: "Test in a duel…" on each card and relic: sets up both hands, fields, LP and relics, then the game
  opens a Free Duel on turn 3 in your Main Phase 1 with that setup.
- `blocks-editor.js`: the drag-and-drop block editors (Blockly) for card effects and relic effects. They load and save
  the same JSON the forms edit; nothing in them makes code (the game writes the Lua from the blocks).
- `card-studio.js`, `card-art.js`, `card-picker.js`, `pickers.js`, `weights-editor.js`: the card studio, card
  previews drawn like the game's randomized cards, the card and relic pickers, and the shop weights page.
- `vendor/blockly/`: Blockly 13.5.0 (Apache 2.0, see its `LICENSE`): `blockly_compressed.js`, `msg/en.js`, `media/`.
- `lib/mod-zip.js`, `lib/mod-format.js`, `lib/randomized-card-art.js`: copied from the game (`android/web/`), so
  exports match what the game reads. Copy them again when the game's versions change.
- `data/relic-code.json`: each game relic's own duel Lua, loaded the first time "The game's code" opens on a changed
  relic. Written by the same export as `game-data.json`.
- `data/game-data.json`: the game's cards, packs, duelists, opponents, decks, relics, curses, relic effect kinds, effect
  blocks, tokens (for the token box on blocks that make one), shop weights and the game's real cards as blocks.
  `data/curse-icons/`: the game's curse icons for the curse icon picker, written by the same export. Made by the game's tools, never by hand:

      python/python.exe tools/export_mod_maker_data.py mod-maker/data/game-data.json
      python/python.exe _legacy/tests/tools/test_mod_maker_data.py mod-maker/data/game-data.json

  Run the check after every export.

## Card pictures

`card-pic/<id>.jpg` holds the pictures of the real cards (288x420). The game and the Maker's import download them from
the hosted site. The folder is not in git: about 15,000 files, made once from YGOPRODeck's pictures. It must be in
the site's folder at every deploy, or mods that leave their pictures out show drawn stand-ins:

    python tools/mod_card_pictures.py fetch <site folder>/card-pic    downloads what is missing, new cards too
    python tools/mod_card_pictures.py check <site folder>/card-pic    run before every deploy

Do not serve them through a Pages Function again: every picture would be billed as a Worker request.
