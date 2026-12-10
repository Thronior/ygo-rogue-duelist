// Imported by mod-loader.js, which calls patchRandomTable when it builds the table random-text.js translates from.
// Randomized-card translations from mods (randomizer.json "texts", 2026-12-09). A randomized card's text is translated
// clause by clause from i18n/random/<lang>.json (random-text.js): a clause is its English text with numbers as {n1},
// quoted card names as "{q1}", Types as {r1} and Attributes as {a1}. A mod that rewords a block ships the new clauses in
// i18n/random/<lang>.json ({"units": {"English clause": "translation"}}); they join the game's table. Without them the
// reworded clause stays English, as any clause the table lacks.
import { readJSON } from './mod-format.js';

// Returns the base clause table with every mod's i18n/random/<lang>.json "units" merged in (later mods win).
// Returns the table unchanged when no mod ships clauses for this language.
export function patchRandomTable(table, lang, mods) {
  let units = null;
  for (const mod of mods) {
    const add = readJSON(mod.files, `i18n/random/${lang}.json`);
    if (add?.units && typeof add.units === 'object') units = { ...(units || {}), ...add.units };
  }
  return units ? { ...(table || {}), units: { ...(table?.units || {}), ...units } } : table;
}
