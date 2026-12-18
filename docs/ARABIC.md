# Arabic

Arabic is a regular language of the shared web client: it lives in `data/i18n/` and
`android/web/`, so the Android build and the webapp get it from the same files. The
interface layout stays left-to-right; the Arabic text itself reads right-to-left
(`android/web/public/arabic.css`). Card scans stay the project's English prints; the client
redraws the card's name, type line and text in Arabic at run time
(`android/web/src/cards/localized-card-art.js`). No Arabic card images are shipped.

## Sources

- **Card names and effect text**: [Arab-Duelists](https://arab-duelists.com/), text
  only. The source is credited in `assets/CREDITS.md`.
- **Interface and engine strings**: machine-translated, with curated terms in
  `data/i18n/ui/ar.overrides.json` and recurring fixes in
  `data/i18n/ui/ar.replacements.json`.
- **Fonts**: Noto Sans Arabic for the interface and Noto Naskh Arabic for card text,
  both SIL OFL 1.1 (`assets/fonts/`, licences beside the files).

## Files that matter

| Purpose                          | File                                                          |
| -------------------------------- | ------------------------------------------------------------- |
| Language list, RTL text handling | `android/web/src/core/i18n.js`                                         |
| Text direction and Arabic fonts  | `android/web/public/arabic.css`                                      |
| Arabic card-face drawing         | `android/web/src/cards/localized-card-art.js`                           |
| Arabic UI translations           | `data/i18n/ui/ar.json`                                        |
| Curated UI terms (always win)    | `data/i18n/ui/ar.overrides.json`                              |
| Post-translation wording fixes   | `data/i18n/ui/ar.replacements.json`                           |
| Arabic card text                 | `data/i18n/cards/ar.json`                                     |
| Engine strings and set names     | `data/i18n/system/ar.json`                                    |
| Randomized-card clauses          | `data/i18n/random/ar.json`                                    |
| Generated language bundles       | `android/web/public/i18n/ar.json`, `android/web/public/i18n/random/ar.json` |

## Updating the interface

```powershell
python tools/i18n/bootstrap_ar.py              # add new catalog keys, keep existing text
python tools/i18n/translate_ar.py              # machine-translate new UI strings
python tools/i18n/translate_ar_card_strings.py # card option strings
python tools/i18n/translate_ar_missing_cards.py# cards with no Arab-Duelists page
python tools/i18n/translate_ar_random.py       # randomized-card clauses
python tools/i18n/translate_ar_system.py       # engine strings and set names
python tools/i18n/build_bundles.py
```

- A translation cache lives under `local/i18n/` (git-ignored), so reruns resume.
- `ar.overrides.json` wins over the machine output; put hand-written terms there.
- To add or refresh card text and faces from Arab-Duelists:

```powershell
python tools/import_arab_duelists.py --ids 67048711 --no-images
```

The importer only reads the public card pages. Add `--no-images` for the text-only
setup; without it, downloaded faces stay under `local/` and are never committed.

- After changing the randomized tables, rebuild them:

```powershell
python tools/i18n/build_bundles.py
python tools/i18n/add_nov29_randomizer_terms.py
node tools/i18n/add_nov18_pack_summary_terms.mjs --lang=ar
python tools/i18n/build_bundles.py
```

## Tests

```powershell
node _legacy/tests/android/test_i18n.mjs
node tools/i18n/check_coverage.mjs
node _legacy/tests/frontend/test_i18n_random_cards_nov29.mjs
node _legacy/tests/frontend/test_i18n_random_text.mjs
```

`check_coverage.mjs` includes `ar` in `LANGS` and checks the same card option strings,
hover texts, run-card text, randomized prompts, defeat reasons and pack summaries as
the other languages. `test_i18n_random_cards_nov29.mjs` builds fixed-seed randomized
cards and checks every clause in every language.

## Current limitations

- The interface is machine-translated (all catalog keys, including the randomizer and
  engine tables). Wording can be improved by editing `data/i18n/ui/ar.json`,
  `ar.overrides.json` or the relevant table and rebuilding.
- Card scans are the English prints; the Arabic name, type line and text are drawn on
  top at run time. Cards whose Arabic rendering is cached are redrawn after the
  `RENDER` version in `android/web/src/cards/localized-cards.js` changes.
- The Arabic layout deliberately stays left-to-right, so menus, shops and the duel mat
  keep their positions; only text runs are right-to-left.
- Patch notes are translated per release; `android/web/src/core/patch-notes.js` shows the
  releases that have an Arabic sheet and keeps older sheets out of the Arabic list.
