# Translations

The game is in 13 languages: English plus German (`de`), Spanish (`es`), French (`fr`), Indonesian (`id`), Italian
(`it`), Portuguese (`pt`), Turkish (`tr`), Japanese (`ja`), Korean (`ko`), Simplified Chinese (`zh`), Traditional
Chinese (`zh-tw`) and Arabic (`ar`). The list, and the language picker on the title screen, are in
`android/web/src/core/i18n.js`. Every platform loads the same files, so a translation reaches the webapp, Android,
Windows and Linux at once.

Only text is translated. Card scans and other pictures stay as they are, except where noted below.

## Where the text lives

| What                                   | File                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------ |
| Every English interface string         | `assets/data/i18n/catalog.json` (with a note on where each one is used)  |
| Interface translations, one per language | `assets/data/i18n/ui/<lang>.json`, keyed by the English text           |
| Card names and effect text             | `assets/data/i18n/cards/<lang>.json`                                     |
| Engine strings and set names           | `assets/data/i18n/system/<lang>.json`                                    |
| Randomized-card clauses                | `assets/data/i18n/random/<lang>.json`                                    |
| What each game term is called          | `assets/data/i18n/glossary/<lang>.json`, written out as [TERMS.md](TERMS.md) |
| Cards always treated as an archetype's card | `assets/data/card-archetype-rules.json` (the extra line in every language) |
| Patch notes                            | `assets/data/patch-notes/<version>/<lang>.html`                          |

`tools/i18n/build_bundles.py` turns these into `android/web/public/i18n/<lang>.json`, the one file the client loads
for a language. `tools/build_android.py` runs it; run it by hand after editing a translation.

Relic, curse and card texts follow each language's official Yu-Gi-Oh! card wording. Use the terms in
[TERMS.md](TERMS.md) everywhere (for example "shadow relics", never "cursed relics").

## Checking

```powershell
node tools/i18n/check_coverage.mjs
```

It lists interface strings, card option strings, hover texts and randomized prompts that a language is missing.

## Arabic

Arabic was contributed by [yahyaayman111](https://github.com/yahyaayman111) ([#6](https://github.com/Thronior/ygo-rogue-duelist/pull/6)) and has a few extras:

- **Text direction:** the layout stays left-to-right so menus, shops and the duel mat keep their places; only the
  Arabic text runs right-to-left (`android/web/public/arabic.css`).
- **Fonts:** Noto Sans Arabic for the interface and Noto Naskh Arabic for card text, both SIL OFL 1.1
  (`assets/fonts/`).
- **Card faces:** the English scans are kept and the client draws the Arabic name, type line and text on top at run
  time (`android/web/src/cards/localized-card-art.js`). Raise `RENDER` in `android/web/src/cards/localized-cards.js`
  to redraw cached faces.
- **Sources:** card text comes from [Arab-Duelists](https://arab-duelists.com/)
  (`tools/import_arab_duelists.py --ids <id> --no-images`). The interface was machine-translated with
  `tools/i18n/bootstrap_ar.py` and the `tools/i18n/translate_ar*.py` scripts; hand-written terms go in
  `ui/ar.overrides.json` (always wins) and recurring fixes in `ui/ar.replacements.json`.
