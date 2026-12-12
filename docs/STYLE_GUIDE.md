# Code style guide

How the game's code is written from now on, and how the `readable-code` branch rewrites the existing code. It
follows the Clean Code ideas (clean-code-python, clean-code-javascript, clean-code-java and the HTML/CSS guides),
adapted to this project. Compatibility with players' saves, mods and online play comes first, then speed on cheap
phones, then readability.

## 1. Rules that are never broken

A clean-up must not change what the game does. These stay exactly as they are, character for character:

- **Saves:** every save field, file name and storage key (`profile.json`, `run.json`, run slots, `localStorage` and
  IndexedDB names and keys, cloud backup rows). Old saves must load without a migration. If a field ever needs a
  new shape, the game keeps reading the old shape and converts it on load; that is a feature change, not a clean-up.
- **Mods:** everything a mod can see or call. That is the `api` object of `code/main.js`, the Python hooks
  (`on_content_loaded`, `on_cards_installed`, relic and rule functions and their `run`/`info` arguments), every
  module and top-level function name in the root Python files (a hand-written `.py` mod may import them), every Lua
  function in `randomizer.lua` and the relic/curse script helpers, the JSON file formats in `docs/modding/MODDING.md`,
  and the paths of the game's files (mods patch files by path). Screen-edit mods (`ui/layout.json`, `ui/*.css`)
  select the game's elements with CSS selectors, so the HTML the game builds keeps its tags, classes, ids and
  nesting. Mods made with the Mod Maker or by hand, optimized or not, must keep loading.
- **Online play and stored data:** room messages, Worker routes, request and response fields, Durable Object class
  names and bindings, replay and behaviour-report formats, global-stats keys.
- **Public names:** exported JS names, file paths and module names, CSS class names and ids, HTML ids, i18n keys,
  relic/curse/card/opponent ids. Rename only local variables and private (non-exported, non-global) helpers.
- **Secrets:** no comment, doc or commit message on a branch that may be pushed may describe hidden relics, fused
  relic recipes, hidden coin feats or other secret features.

## 2. Speed and size on low-end phones

- The shipped game is the source files as they are, with no minifier (the user's choice, 2026-12-10). Readable
  formatting adds spaces and line breaks, which the web server and the APK compress well; a clean-up must not add
  work at runtime (no extra loops, copies, closures in
  hot paths, polyfills or new libraries).
- Keep hot code as fast as it is: the duel engine bridge, the CPU (`smart_policy.js`, `deck_policy.js`,
  `cpu-combos.js`), rendering in `mobile.js`, and animation frames. Splitting a function is fine; adding allocation
  per call inside a loop that runs every frame or every CPU decision is not.
- Formatting and checking tools live under `tools/style/` as developer tools only. Nothing in the game imports them
  and the build does not depend on them.

## 3. General (every language)

From Clean Code, applied where it helps and never at the cost of section 1:

- **Names say what a thing is.** `remainingLifePoints`, not `r`; `opponentDeck`, not `d2`. One word per idea across
  the project: a duelist's coins are `gold` everywhere, a run is `run`, a relic's id is `key`. Short names are fine
  for tiny scopes (`i` in a 3-line loop, `a`/`b` in a sort callback).
- **No magic numbers:** name them (`const BOSS_EVERY_N_DUELS = 5`). Card ids and EDOPro constants get a name or a
  comment saying which card or flag they are.
- **Functions do one thing** and read top to bottom at one level of detail. Over ~60 lines, or more than 3 levels
  of nesting, is a sign to split. Prefer early returns over deep `if` nesting.
- **Few parameters:** 3 or fewer; more go in one options object.
- **No flag parameters for new code** where two functions read better; existing signatures stay (section 1).
- **Don't repeat yourself**, but only merge code that changes for the same reason. A wrong shared helper is worse
  than two copies.
- **Side effects in one place:** saving, network calls and DOM writes go through the existing helpers, not new
  ad-hoc ones.
- **Comment wherever something might not be fully clear** (the user, 2026-12-10). Every file starts with a short
  comment saying what it is for and who uses it; every exported function or class has a one-line comment saying
  what it does or returns; and a comment goes next to anything a new reader would have to puzzle out: a game
  ruling, an EDOPro bit flag or card id, a phone or WebView workaround, a number that was tuned, an order that
  matters, a save field kept for old saves, or a name mods depend on. Comments explain why, not what the next line
  obviously does. Keep the existing comments that record a ruling or the user's decision; delete comments that
  only repeat the code or describe code that is gone. Never describe secret features in a comment.
- **Files:** one area per file. A file over ~1,500 lines after formatting is split by area (see section 8).

## 4. JavaScript (`android/web/`, `multiplayer/`, `tools/*.mjs`)

- Formatted with Prettier (settings in `tools/style/.prettierrc.json`): 2-space indent, 120 columns, single quotes,
  semicolons, no trailing commas, `x => ...` without parentheses for one parameter (the code's existing
  habits, so diffs and source-reading tests change as little as possible).
- One statement per line. Braces on every multi-line `if`/`for`; a one-line guard `if (!card) return;` is fine.
- `const` by default, `let` when reassigned, never `var` in new code.
- ES modules: named exports, imports sorted by path at the top. Keep every existing export name; when code moves to
  a new file, the old file re-exports it so other files, tests and mods keep working.
- Strings: template literals for text with values. Player-facing text goes through the existing i18n helpers.
- Prefer plain loops in hot paths; `map`/`filter` chains are fine elsewhere.
- No new dependencies in the game. No TypeScript, no bundler.

## 5. Python (root campaign modules, `tools/*.py`)

- PEP 8, formatted with Ruff's formatter (settings in `tools/style/ruff.toml`): 4-space indent, 120 columns,
  quotes left as written.
- `snake_case` functions and variables, `UPPER_CASE` constants, `PascalCase` classes.
- Type hints on new and touched public functions where they help reading; not required for old code.
- Docstrings on public functions that a mod or another module calls: one line on what it returns or does.
- The campaign runs in Pyodide on phones: no new imports of heavy standard-library modules at import time, and keep
  the module-level caches as they are.

## 6. Java (`android/src/`)

- Google Java Style: 4-space indent in this project (as the existing files), 120 columns, one class per file.
- Keep the package name, class names, intent extras, file names and the update/signing logic unchanged.

## 7. CSS and HTML (`android/web/*.css`, `index.html`)

- One selector per line, one declaration per line, 2-space indent, a blank line between rules, lowercase hex
  colours.
- Do not change selectors, specificity, rule order or `!important` on existing rules: the cascade decides how every
  screen looks, and mods' cosmetics target these classes. Clean-up of existing CSS is formatting and grouping
  comments only.
- New CSS: class selectors, no ids, no `!important` unless overriding an inline style the game sets, shorthands
  (`padding: 4px 8px`), names in `kebab-case`, shared rules in one class instead of copies.
- HTML: lowercase tags and attributes, double-quoted attributes, 2-space indent, no inline styles in new markup.

## 8. How the branch is done

1. **Format only**, one file group per commit (for example `tools/*.py`, then the Workers, then `android/web`
   file by file). A tool checks that the program did not change: JS files minify to byte-identical output with
   esbuild before and after; Python files give the same `ast` dump (docstrings aside).
2. **Tests that read source text** (many `android/test_*.mjs` match code with regular expressions) are updated in
   the same commit as the file they read: preferably to import and run the code, otherwise to match it with a
   whitespace-tolerant pattern. A test is never weakened to make it pass.
3. **Clean-up by hand**, file by file: clearer local names, named constants, split long functions, remove dead
   code, tidy comments. Public names stay (section 1). Each commit runs the full test suite, the mod loader tests
   (`android/test_mod_*.mjs`, `tools/tests/mod_*_check.py`), the save-import tests and the Worker tests.
   Renamed locals and named constants are proven with `same_program.mjs --renames` (tools/style/README.md); a split
   function or removed code is proven by the tests alone, so those go in their own commits.
4. **Large files are split** by area into new modules (`mobile.js`, `smart_policy.js`, `duel.js`, `idle-bets.js`,
   `mobile.css`, `randomizer.py`); the original file keeps its path and re-exports what moved.
5. `main` is merged into the branch regularly. The branch is merged into `main` only when the user says so, after
   the whole project is done and tested on a phone and in the browser with old saves and existing mods.
