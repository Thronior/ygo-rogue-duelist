# YGO Deck Sim (phone)

The deck balance simulator as its own Android app, `com.shadowrun.decksim`, named **YGO Deck Sim**. Its icon is the game's with a red SIM band. It is a dev tool, separate from the game: it is not in the game's APK, webapp or releases, game updates never touch it, and it is never published.

It shows the PC tool's own page (`../ui.html`) with the same main screen: **1: Full list**, **2: Custom entry**, **Previous results** and **Settings**. Duels run on the phone in the game's engine (`android/web/src/engine/duel.js`) with the PC tool's duel loop and scoring (`../sim_shared.mjs`), so a phone run plays and scores duels exactly like a PC run. It ends with the same images, drawn on the phone from the same layouts (`../image_pages.mjs`): the matchup image for a custom entry and the three tier images for a full list. **Save** stores a PNG where you choose, and **Share** opens the share sheet. **Share report** and **Share CSV** send the run's `.txt` and `.csv`.

## Build and install

Run `Build Phone Deck Sim.cmd` (or `python\python.exe tools\deck-sim\phone\build_phone_apk.py --install`). With the phone plugged in by USB and USB debugging on, it installs the app. Otherwise copy `exports\deck-sim-phone\YGO-Deck-Sim.apk` to the phone and open it. Installing over an older build keeps the phone's saved runs and settings.

The opponent decks are frozen in the app when it is built: the campaign's active T1-T3 list from `list_active_decks.py`, the PC tool's live mode. The engine, CPU and card data come from `android/web` as it is at build time. After deck or CPU changes, rebuild so the phone tests what the PC tests. The main screen says when its decks were taken.

## How it runs on the phone

- `phone/web/phone-backend.js` answers the page's `/api/...` calls in place of `deck_sim_ui.mjs`. Settings live in the phone's localStorage; defaults come from `../settings.json` at build time. Saved runs (report, text, CSV, PNGs) live in IndexedDB, newest 50.
- Duels run in Web Workers (`sim-worker.js` → `sim-engine.js`). The page only redraws its progress screen every 0.7 s, so it stays cheap. Automatic worker count: one per spare core, at most 4, and fewer on phones that report 3 GB of memory or less. Settings → Worker threads overrides it.
- If the WebView cannot start workers, it plays on the page instead, one duel per task with a yield to the UI between duels (slower; the run screen says so).
- The screen stays on during a run. Keep the app in front: Android can freeze apps in the background.
- Replays are not recorded for sim duels, since they would only fill storage; recording never changes how a duel plays.

## Desktop preview

`python\python.exe tools\deck-sim\phone\build_phone_apk.py --stage-only` writes `temp\deck-sim-phone\site`. `serve_preview.py` (the `deck-sim-phone` entry in `.claude/launch.json`, port 4186) serves it at phone size in a browser.
