// Card sleeve sorts (user, 2026-12-09: "add sorting options for sleeves by monster, design, color and some more, keep the
// default as is"; Deds asked for it on Discord). Default keeps the picker's file order (allSleeves in sleeves.js); the
// "Unlocked first" box still splits unlocked and locked sleeves after any sort. Every sort is stable: ties keep file
// order, so alternate arts of one card stay together.
// The data is content.sleeveSort, worked out at build time by tools/sleeve_sort_table.py (hues from the pictures, cards
// from cards.cdb), so this only compares a few numbers and strings. A sleeve without data (a mod's) goes last in file order.
// The chosen sort is kept per device, like the Achievements sort.
// The sort names shown in the picker; the names are also what is saved, so they must stay. Imported by mobile.js.
// The sort names shown in the picker; the names are also what is saved, so they must stay. Imported by mobile.js.
export const SLEEVE_SORTS = [
  'Default',
  'Monster',
  'Monster Type',
  'Design',
  'Color',
  'Name',
  'Newest',
  'How to unlock',
  'Duelist'
];
// localStorage key holding the chosen sort name (name must stay).
// localStorage key holding the chosen sort name (name must stay).
const STORE = 'ygo-sleeve-sort';
// The saved sort, or 'Default' when missing or unknown.
// The saved sort, or 'Default' when missing or unknown.
export function savedSleeveSort() {
  try {
    const v = localStorage.getItem(STORE);
    return SLEEVE_SORTS.includes(v) ? v : 'Default';
  } catch {
    return 'Default';
  }
}
// Remembers the sort (ignored when the name is not one of SLEEVE_SORTS).
// Remembers the sort (ignored when the name is not one of SLEEVE_SORTS).
export function saveSleeveSort(v) {
  if (!SLEEVE_SORTS.includes(v)) return;
  try {
    localStorage.setItem(STORE, v);
  } catch {}
}
// Card kinds in Monster and Monster Type order: monsters, Spells, Traps, then designs without a card.
const KIND = { m: 0, s: 1, t: 2 };
// Reds that sit just under 360 start the colour wheel with the other reds.
const wheel = h => (h + 15) % 360;
// Data fields per sleeve in content.sleeveSort: k kind (m/s/t), n card name, g group name, r monster type, d design
// number, h hue (negative for grey/black/white) and l lightness, a added-in version, u unlock group, um order inside
// the unlock group, p duelist.
// Data fields per sleeve in content.sleeveSort: k kind (m/s/t), n card name, g group name, r monster type, d design
// number, h hue (negative for grey/black/white) and l lightness, a added-in version, u unlock group, um order inside
// the unlock group, p duelist.
const OPP_GROUP = 7; // tools/sleeve_sort_table.py UNLOCK: 'opponents', ordered by duelist inside the group
// keys: sleeve keys in file order. text: the display translation (i18n t), so Name and the groups follow the language.
// Returns `keys` ordered by sort `mode`; the input is not changed.
// Returns `keys` ordered by sort `mode`; the input is not changed.
export function sortSleeves(content, keys, mode, { name = k => String(k), text = s => s, locale } = {}) {
  const list = [...keys];
  if (!SLEEVE_SORTS.includes(mode) || mode === 'Default') return list;
  const data = content?.sleeveSort || {},
    col = new Intl.Collator(locale || undefined, { sensitivity: 'base', numeric: true });
  const str = (a, b) => col.compare(a || '', b || '');
  const rows = list.map((key, i) => ({ key, i, d: data[String(key)] }));
  // Sleeves with data first; the rest (none, or none for this sort) keep file order at the end.
  const has = {
    Monster: d => d && d.k in KIND,
    'Monster Type': d => d && d.k in KIND,
    Design: d => d && d.d != null,
    Color: d => d && d.h != null,
    Name: () => true,
    Newest: d => !!d?.a,
    'How to unlock': d => d && d.u != null,
    Duelist: d => !!d?.p
  }[mode];
  const cardName = d => text(d.n || ''),
    group = d => text(d.g || d.n || '');
  const by = {
    Monster: (a, b) => KIND[a.d.k] - KIND[b.d.k] || str(group(a.d), group(b.d)) || str(cardName(a.d), cardName(b.d)),
    'Monster Type': (a, b) =>
      KIND[a.d.k] - KIND[b.d.k] ||
      str(text(a.d.r || ''), text(b.d.r || '')) ||
      str(group(a.d), group(b.d)) ||
      str(cardName(a.d), cardName(b.d)),
    Design: (a, b) => a.d.d - b.d.d,
    // Colours round the wheel, then grey/black/white sleeves from light to dark.
    Color: (a, b) =>
      (a.d.h < 0) - (b.d.h < 0) || (a.d.h < 0 ? (b.d.l ?? 0) - (a.d.l ?? 0) : wheel(a.d.h) - wheel(b.d.h)),
    Name: (a, b) => str(a.name, b.name),
    Newest: (a, b) => (a.d.a < b.d.a ? 1 : a.d.a > b.d.a ? -1 : 0),
    'How to unlock': (a, b) =>
      a.d.u - b.d.u || (a.d.u === OPP_GROUP ? str(text(a.d.p), text(b.d.p)) : 0) || (a.d.um || 0) - (b.d.um || 0),
    // A duelist's own portrait sleeve leads that duelist's group.
    Duelist: (a, b) =>
      str(text(a.d.p), text(b.d.p)) ||
      (typeof b.key === 'number') - (typeof a.key === 'number') ||
      (a.d.um || 0) - (b.d.um || 0)
  }[mode];
  if (mode === 'Name') for (const r of rows) r.name = text(name(r.key));
  const yes = rows.filter(r => has(r.d)),
    no = rows.filter(r => !has(r.d));
  yes.sort((a, b) => by(a, b) || a.i - b.i);
  return [...yes, ...no].map(r => r.key);
}
