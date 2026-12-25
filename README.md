# Yu-Gi-Oh! Rogue Duelist

A single-player roguelike deckbuilder built on Yu-Gi-Oh! duels: pick a duelist, draft from era-accurate booster packs, collect relics and fight through a campaign of CPU opponents.

It runs on four platforms, all from the same game files:

- **Web:** play in the browser at [ygo-rogue.pages.dev](https://ygo-rogue.pages.dev) or on [itch.io](https://thronior.itch.io/ygo-rogue), on desktop or phone.
- **Android:** install `YGO-Rogue-Android.apk` from the latest [GitHub release](https://github.com/Thronior/ygo-rogue-duelist/releases) on Android 10 or newer. See [android/README.md](android/README.md) for controls and save behavior.
- **Windows:** run `YGO-Rogue-Windows-Setup.exe` from the latest [GitHub release](https://github.com/Thronior/ygo-rogue-duelist/releases). It installs a small app that shows the game in Microsoft Edge WebView2 and keeps itself and the game up to date.
- **Linux:** unpack `YGO-Rogue-Linux-x86_64.tar.gz` from the latest [GitHub release](https://github.com/Thronior/ygo-rogue-duelist/releases). It is a small app that shows the game in the system's WebKitGTK (2.36 or newer) and keeps itself and the game up to date.

The game is in 13 languages: English, German, Spanish, French, Indonesian, Italian, Portuguese, Turkish, Japanese, Korean, Simplified Chinese, Traditional Chinese and Arabic. How the translations are made is in [docs/i18n/README.md](docs/i18n/README.md).

It also has online Tag Duels and Draft Duels, spectating, replays and a mod loader.

Making your own version? Online play needs its own servers: see [SELF-HOSTING.md](SELF-HOSTING.md).

## Mods

Every version of the game installs mods from ZIP files: **Mods** on the main menu, then **Install a mod…**. Mods can
add cards, relics, duelists, packs and more.

- Make one without code in the **Mod Maker**: https://mod-maker.ygo-rogue.pages.dev, also behind **Make a mod** in
  the game's Mods window. Its source is in [mod-maker/](mod-maker).
- Make one by hand: [docs/modding/README.md](docs/modding/README.md).
- Every file a mod can hold: [docs/modding/MODDING.md](docs/modding/MODDING.md), with examples in
  [docs/modding/examples/](docs/modding/examples).
- Writing card scripts, relic scripts and effect blocks in Lua: [docs/modding/LUA.md](docs/modding/LUA.md).

The game is an unofficial fan project. Yu-Gi-Oh! cards, characters, artwork and music belong to their respective owners. See [assets/CREDITS.md](assets/CREDITS.md).

> The old native Windows desktop edition is retired and its source has been removed; the Windows app above replaces it. Saves from the old desktop app can be imported in the game's Settings.

## Use the Dueling AI in your own project

The game's CPU opponent is a standalone JavaScript AI that plays full duels on the EDOPro rules engine, in the browser or in Node.js. It can also answer for one player in a duel your own EDOPro-based project runs, through a small adapter and a stdin/stdout bridge for C++ hosts. [docs/DUELING-AI.md](docs/DUELING-AI.md) lists the files to copy and shows both ways, with JavaScript and C++ examples. To watch it play itself:

```powershell
runtime/ai/node.exe tools/dueling_ai_demo.mjs
```

## How it fits together

Every platform runs the same web client. The duel runs on the Project Ignis/EDOPro core compiled to WebAssembly (`ocgcore-wasm`). The campaign rules are Python, run in the browser by Pyodide. Android wraps the web client in a small WebView app (`android/`); the Windows and Linux apps are small launchers that download the web build and show it in WebView2 or WebKitGTK. Their source is kept outside this repository.

## Project layout

| Path                           | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `game/`                        | Campaign rules shared by every build, sorted into folders (below). Every module ships; in the page they run under Pyodide from `/game/game/` (`tools/build_android.py`, `android/web/mobile.js`). Modules keep flat names (`import content`): `game/game_path.py` puts each folder on `sys.path` and knows where `data/` and `saves/` are. Tools and tests put `game/` on `sys.path` and call `game_path.install()`. New functions get type hints; `core/game_types.py` names the shared shapes, and `python -m mypy` checks them. |
| `android/web/`                 | The web/Android client. `index.html` and the `mobile.js` entry sit at its root; the stylesheets are SCSS in `styles/` (`mobile.scss` lists its parts in order), compiled to `.css` by `tools/build_styles.mjs`; every other module is in a feature folder of `src/` (`engine/` with `duel.js`, `ai/` with `smart_policy.js`, `duel/`, `deck/`, `shop/`, `mods/`, `multiplayer/` and so on; `generated/` holds the modules the build writes). `public/` holds the data and assets, served at the app's root; `vendor/` and `pyodide/` hold the vendored engine and Pyodide. Release builds bundle the modules into a few files (`tools/bundle_client.mjs`). |
| `android/src/`, `android/res/` | The Android WebView shell and in-app updater.                                                                                                                                                                                                                                                                                                                                                                                                               |
| `assets/data/`                 | Game data in JSON: packs, characters, relics (`tuning.json`), opponents. CPU deck lists are in `assets/data/decks/*.ydk`. See [assets/data/EDITING.md](assets/data/EDITING.md). `assets/data/sources/` keeps reference material that the game doesn't read.                                                                                                                                                                                                                             |
| `assets/img/`, `assets/audio/`, `assets/fonts/` | Card images, portraits, packs, relic icons; music and sound; fonts. Everything here is packaged, so keep source/working files elsewhere. The build serves them under their old paths (`assets/cards/...`, `assets/sfx/...`, `data/...`: `tools/asset_paths.py`), which mods and saves use. |
| `third_party/CardScripts/`     | EDOPro's official card scripts ([ProjectIgnis/CardScripts](https://github.com/ProjectIgnis/CardScripts)), a git submodule pinned to one commit.                                                                                                                                                                                                                                                                                                             |
| `third_party/BabelCDB/`        | EDOPro's official card databases ([ProjectIgnis/BabelCDB](https://github.com/ProjectIgnis/BabelCDB)), a shallow git submodule pinned to one commit.                                                                                                                                                                                                                                                                                                         |
| `card-scripts/`                | Every card script the game changes or adds, at the same path as upstream; [card-scripts/README.md](card-scripts/README.md) says why each one is there.                                                                                                                                                                                                                                                                                                      |
| `runtime/`                     | Strings and textures used by the duel engine, plus two generated folders: `runtime/script/`, the card scripts made from the CardScripts submodule and `card-scripts/`, and `runtime/expansions/`, the card databases made from the BabelCDB submodule and this game's own rows (`tools/card_databases.py`).                                                                                                                                                 |
| `multiplayer/`                 | Cloudflare Workers for tag-duel rooms, replays and global stats, plus an optional self-hosted signaling server. See [multiplayer/README.md](multiplayer/README.md).                                                                                                                                                                                                                                                                                         |
| `tools/`                       | Build, release and data scripts.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `tests/python/`                | pytest tests for the campaign rules in `game/` (`pyproject.toml`).                                                                                                                                                                                                                                                                                                                                                                                          |
| `tests/js/`                    | Vitest tests for the web client (`vitest.config.mjs`).                                                                                                                                                                                                                                                                                                                                                                                                      |
| `tests/e2e/`                   | Playwright browser tests: the client in Chromium on the Vite dev server (`playwright.config.mjs`).                                                                                                                                                                                                                                                                                                                                                          |
| `_legacy/`                     | The old standalone test scripts, archived and not run. See [_legacy/README.md](_legacy/README.md).                                                                                                                                                                                                                                                                                                                                                          |
| `docs/`                        | Feature notes, release notes and historical reviews. See [docs/README.md](docs/README.md).                                                                                                                                                                                                                                                                                                                                                                  |

The campaign modules in `game/` are sorted into folders (`game_path.FOLDERS`):

- **`core/`**, saves, game content and the shared campaign rules, plus `mobile_backend.py`, the client's entry point into Python: `storage.py`, `content.py`, `game_types.py`, `campaign.py`, `campaign_catalog.py`, `deck_files.py`, `custom_cards.py`, `encounters.py`, `loss_reason.py`, `debug_codes.py`, `mobile_backend.py`
- **`run/`**, a run from start to finish: encounters, bosses, modes, Tag, Collector, the shop and duel rewards: `campaign_expansion.py`, `run_timeline.py`, `endless.py`, `easy_mode.py`, `sandbox.py`, `secret_challenge.py`, `boss_selection.py`, `boss_preview.py`, `tag_campaign.py`, `collector.py`, `fallen_collectors.py`, `stall_weights.py`, `payment.py`, `single_prices.py`, `deck_slots.py`, `deck_view.py`, `feedback_update.py`, `shop_rewards.py`, `duel_rewards.py`, `reward_slots.py`
- **`cards/`**, card rarity, packs and their odds, and randomized cards: `card_rarity.py`, `golden_cards.py`, `pack_odds.py`, `pack_merges.py`, `random_cards.py`, `randomizer.py`
- **`relics/`**, relics, their effects, fusions and the weights that pick them: `approved_relics.py`, `approved_relic_effects.py`, `archetype_relics.py`, `artifact_effects.py`, `artifact_expansion.py`, `artifact_text.py`, `choice_relics.py`, `cursed_relics.py`, `draft_relics.py`, `variant_relics.py`, `relic_affinity.py`, `relic_fusions.py`, `passives.py`, `pure_chaos.py`, `relics_dec9.py`, `relics_dec9b.py`, `relics_dec10.py`, `relics_dec10_a.py`, `relics_dec10_b.py`, `relics_dec10_c.py`, `relics_dec13.py`, `relics_dec24.py`, `relics_dec24b.py`, `relic_stats.py`
- **`progression/`**, achievements, challenge levels, character unlocks, sleeves and device sync: `achievement_model.py`, `challenge_levels.py`, `character_progression.py`, `character_variants.py`, `unlocks.py`, `sleeve_progress.py`, `progress_sync.py`
- **`modding/`**, what mods change in the campaign (mod_hooks and the other `mod_*` modules): `mod_deck_rules.py`, `mod_events.py`, `mod_feats.py`, `mod_hooks.py`, `mod_modes.py`, `mod_randomizer.py`, `mod_relic_blocks.py`, `mod_saves.py`, `mod_shop.py`, `mod_shop_items.py`, `mod_unlocks.py`, `mod_weights.py`

## Prerequisites

| Tool                                        | Version            | Used for                                                                                    |
| ------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------- |
| [Python](https://www.python.org/downloads/) | 3.12               | The build and sync scripts, and pytest. 3.12 matches the Pyodide the game runs in the page. |
| [Node.js](https://nodejs.org/en/download)   | 22.12+ or 24 (LTS) | Vite, Vitest and the build's CPU policy check. Vitest needs at least 22.12.                 |
| [Git](https://git-scm.com/downloads)        | any recent         | Cloning, and the card script and card database submodules.                                  |

Python and Node must be on the PATH (`python --version`, `node --version`). The project's own copies are used instead
when present: `python/python.exe` and `runtime/ai/node.exe`.

The Python and npm packages (Pillow, pytest, Ruff, Vite, Vitest, Playwright, Prettier) are installed by the one-time setup below.

**Only for building the Android APK:** a JDK and the Android SDK files, unpacked into `dependencies/android/` (not in
Git): the JDK as `jdk/jdk-*/`, the build tools as `sdk/android-15/` and the platform jar as `sdk/android-35/android.jar`.
The webapp and local development do not need them.

## Running locally

For day-to-day work, run the web client with Vite. From the project root:

```powershell
# Once
npm install                                     # Vite, Vitest, Playwright, Prettier
npx playwright install chromium                 # the browser for the Playwright tests
python -m pip install -r requirements-dev.txt   # pytest, Pillow and Ruff
git submodule update --init --depth 1           # on a fresh clone

# Each session
python -B tools/build_android.py --sync-only    # bundle game/ and data/ into the client
npm run dev                                     # open http://localhost:5173
```

When you need to do what:

- **Changed JS or CSS in `android/web/`:** reload the page.
- **Changed Python in `game/` or anything in `data/`:** run `--sync-only` again, then reload. The page runs the campaign
  rules from the bundle the sync builds (`android/web/public/campaign-files.json`), not from `game/` directly.
- **Testing:** `npm test` runs Vitest and pytest, which don't need the dev server; `npm run test:e2e` runs the browser tests. See [Tests](#tests).
- **Checking the bundled web build:** `npm run build:vite` builds the client with Vite into `temp/vite-build/`
  (`vite.build.config.mjs`), and `npm run preview:vite` serves that build at http://localhost:4173. Run `--sync-only`
  first. This is a trial of the Vite build; releases don't use it yet.
- **Formatting:** `npm run js:fix` (Prettier) and `npm run py:fix` (Ruff, settings in `pyproject.toml`).
- **A release build** (APK and webapp): `Build Android and Web.cmd`, only when shipping; see [Building](#building).

## Tests

```powershell
npm test                                        # both: Vitest (tests/js), then pytest (tests/python)
npm run test:watch                              # Vitest only, re-running on changes
npm run test:py                                 # pytest only (same as python -m pytest)
npm run test:e2e                                # Playwright: tests/e2e in headless Chromium
npm run test:e2e:headed                         # the same in a visible browser window
```

Every pytest test gets its own empty save folder (`tests/python/conftest.py`), and the run fails if anything in `saves/` changed. The build runs `tests/js/cpu-parity.test.mjs` and stops if it fails.

The Playwright tests need the synced client (`--sync-only`) and use the Vite dev server: one already running on port 5173 (`npm run dev`), or one they start. The first, `tests/e2e/boot.spec.mjs`, boots the game to the title screen and checks the version label against `VERSION`, with no failed requests or page errors. Failures leave a trace in `temp/playwright/results/` (`npx playwright show-trace <trace.zip>`).

Write tests for behaviour, not for the text of the source. The Cloudflare Worker tests are separate: `npm test` in `multiplayer/cloudflare/`.

## Building

Release builds need the [prerequisites](#prerequisites) and the one-time setup from [Running locally](#running-locally).
The build runs the submodule update by itself if you forgot it, and fetches the duel engine package (ocgcore-wasm from
npm, checked against its checksum) the first time. `git clone --recursive` also works instead of the submodule update,
but downloads their whole history (over 200 MB more).

- `Build Android and Web.cmd` builds the APK into `releases/` and the webapp into `releases/web-<VERSION>`. Releases
  still come from the Python build (`tools/build_android.py`, `tools/build_pwa.py`), not from Vite.
- `python -B tools/build_android.py --sync-only` refreshes the client's data and assets without packaging an APK.
- `python -B tools/card_scripts.py` regenerates only the card scripts (`runtime/script/` and `android/web/public/scripts.json`) after a change in `card-scripts/`, `python -B tools/card_databases.py` only the card databases (`runtime/expansions/`), and `python -B tools/ocgcore_package.py` only the duel engine (`android/web/vendor/`).

Publishing is a separate step. See [tools/BUILDING.md](tools/BUILDING.md), [tools/pwa/README.md](tools/pwa/README.md) and [docs/ANDROID-DELTA-UPDATES.md](docs/ANDROID-DELTA-UPDATES.md).

## What is not in Git

Saves (`saves/`), signing keys, service credentials, toolchains (`python/`, `dependencies/`), build output (`releases/`, `temp/`, `android/build/`) and caches are ignored on purpose. They stay on disk, so Git is not a backup of them. Keep saves and the Android signing key (`android/signing/`) backed up separately: replacing the key stops in-place app updates.

Some generated client files (`android/web/public/assets/`, `content.json`, `campaign-files.json` and others listed in `.gitignore`) are recreated by the build. So are the card scripts (`runtime/script/`, `android/web/public/scripts.json`; see `tools/card_scripts.py`), the card databases (`runtime/expansions/`; see `tools/card_databases.py`) and the duel engine (`android/web/vendor/`; see `tools/ocgcore_package.py`, which pins the ocgcore-wasm release and lists this game's fixes to it). The Pyodide files under `android/web/` are tracked because builds rely on them.

The EDOPro source tree (`edopro-source/`) and `tools/core/` are separate repositories and are not part of this one. `local/` holds ignored personal experiments and source artwork.

## Contributors

Thank you to everyone who sent a pull request:

- [yahyaayman111](https://github.com/yahyaayman111): the Arabic language (interface, card text drawn on the cards, fonts and patch notes), [#6](https://github.com/Thronior/ygo-rogue-duelist/pull/6). Card names and effect text come from [Arab-Duelists](https://arab-duelists.com/).
- [gonferzika](https://github.com/gonferzika): fixed the What's new window shaking at some window sizes, [#3](https://github.com/Thronior/ygo-rogue-duelist/pull/3).
- [NinjaPhase](https://github.com/NinjaPhase): the new project layout, the Vite dev server and the new test suites, [#13](https://github.com/Thronior/ygo-rogue-duelist/pull/13).

## License

The game's own code and data are dedicated to the public domain under [CC0 1.0](LICENSE). That includes the Dueling AI, the campaign rules, tools, tests and data files. Use them however you like; no credit or permission needed.

CC0 doesn't cover third-party material in this repository. That material keeps its own terms:

- **The rules engine:** the Project Ignis (EDOPro) engine (the ocgcore-wasm package the build puts in `android/web/vendor/`) is AGPL-3.0, and the ocgcore-wasm wrapper around it is MIT. `runtime/notices/` holds the bundled third-party notices.
- **Card scripts and EDOPro resources:** the Lua scripts in `third_party/CardScripts/` (and the generated `runtime/script/` and `android/web/public/scripts.json`), this game's edits of them in `card-scripts/`, the card databases in `third_party/BabelCDB/` (and the generated `runtime/expansions/`), and the textures and sounds in `runtime/`, come from Project Ignis/EDOPro and keep their own licenses. The game's own scripts (`card-scripts/custom/` and `card-scripts/rogue-rng.lua`) are CC0.
- **Reference AI sources:** the WindBot executor files in `assets/data/ai-source/` keep their original terms.
- **Pyodide** (`android/web/pyodide/`) is under the Mozilla Public License 2.0.
- **Konami and other rights holders:** Yu-Gi-Oh! card names, text, artwork, characters and music belong to their respective owners. See [assets/CREDITS.md](assets/CREDITS.md).
