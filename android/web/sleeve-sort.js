// Card sleeve sorts (user, 2026-12-09: "add sorting options for sleeves by monster, design, color and some more, keep the
// default as is"; Deds asked for it on Discord). Default keeps the picker's file order (allSleeves in sleeves.js); the
// "Unlocked first" box still splits unlocked and locked sleeves after any sort. Every sort is stable: ties keep file
// order, so alternate arts of one card stay together.
// The data is content.sleeveSort, worked out at build time by tools/sleeve_sort_table.py (hues from the pictures, cards
// from cards.cdb), so this only compares a few numbers and strings. A sleeve without data (a mod's) goes last in file order.
// The chosen sort is kept per device, like the Achievements sort.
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
const STORE = 'ygo-sleeve-sort';
// The saved sort, or 'Default' when missing or unknown.
export function savedSleeveSort() {
  try {
    const saved = localStorage.getItem(STORE);
    return SLEEVE_SORTS.includes(saved) ? saved : 'Default';
  } catch {
    return 'Default';
  }
}
// Remembers the sort (ignored when the name is not one of SLEEVE_SORTS).
export function saveSleeveSort(sortName) {
  if (!SLEEVE_SORTS.includes(sortName)) return;
  try {
    localStorage.setItem(STORE, sortName);
  } catch {}
}
// Card kinds in Monster and Monster Type order: monsters, Spells, Traps, then designs without a card.
const KIND = { m: 0, s: 1, t: 2 };
// Reds that sit just under 360 (from 345) start the colour wheel with the other reds.
const RED_WRAP_DEGREES = 15;
const wheel = hue => (hue + RED_WRAP_DEGREES) % 360;
// Data fields per sleeve in content.sleeveSort: k kind (m/s/t), n card name, g group name, r monster type, d design
// number, h hue (negative for grey/black/white) and l lightness, a added-in version, u unlock group, um order inside
// the unlock group, p duelist.
const OPP_GROUP = 7; // tools/sleeve_sort_table.py UNLOCK: 'opponents', ordered by duelist inside the group
// keys: sleeve keys in file order. text: the display translation (i18n t), so Name and the groups follow the language.
// Returns `keys` ordered by sort `mode`; the input is not changed.
export function sortSleeves(content, keys, mode, { name = key => String(key), text = label => label, locale } = {}) {
  const list = [...keys];
  if (!SLEEVE_SORTS.includes(mode) || mode === 'Default') return list;
  const data = content?.sleeveSort || {},
    collator = new Intl.Collator(locale || undefined, { sensitivity: 'base', numeric: true });
  const compareText = (a, b) => collator.compare(a || '', b || '');
  const rows = list.map((key, i) => ({ key, i, d: data[String(key)] }));
  // Sleeves with data first; the rest (none, or none for this sort) keep file order at the end.
  const has = {
    Monster: info => info && info.k in KIND,
    'Monster Type': info => info && info.k in KIND,
    Design: info => info && info.d != null,
    Color: info => info && info.h != null,
    Name: () => true,
    Newest: info => !!info?.a,
    'How to unlock': info => info && info.u != null,
    Duelist: info => !!info?.p
  }[mode];
  const cardName = info => text(info.n || ''),
    group = info => text(info.g || info.n || '');
  const order = {
    Monster: (a, b) =>
      KIND[a.d.k] - KIND[b.d.k] || compareText(group(a.d), group(b.d)) || compareText(cardName(a.d), cardName(b.d)),
    'Monster Type': (a, b) =>
      KIND[a.d.k] - KIND[b.d.k] ||
      compareText(text(a.d.r || ''), text(b.d.r || '')) ||
      compareText(group(a.d), group(b.d)) ||
      compareText(cardName(a.d), cardName(b.d)),
    Design: (a, b) => a.d.d - b.d.d,
    // Colours round the wheel, then grey/black/white sleeves from light to dark.
    Color: (a, b) =>
      (a.d.h < 0) - (b.d.h < 0) || (a.d.h < 0 ? (b.d.l ?? 0) - (a.d.l ?? 0) : wheel(a.d.h) - wheel(b.d.h)),
    Name: (a, b) => compareText(a.name, b.name),
    Newest: (a, b) => (a.d.a < b.d.a ? 1 : a.d.a > b.d.a ? -1 : 0),
    'How to unlock': (a, b) =>
      a.d.u - b.d.u ||
      (a.d.u === OPP_GROUP ? compareText(text(a.d.p), text(b.d.p)) : 0) ||
      (a.d.um || 0) - (b.d.um || 0),
    // A duelist's own portrait sleeve leads that duelist's group.
    Duelist: (a, b) =>
      compareText(text(a.d.p), text(b.d.p)) ||
      (typeof b.key === 'number') - (typeof a.key === 'number') ||
      (a.d.um || 0) - (b.d.um || 0)
  }[mode];
  if (mode === 'Name') for (const row of rows) row.name = text(name(row.key));
  const withData = rows.filter(row => has(row.d)),
    withoutData = rows.filter(row => !has(row.d));
  withData.sort((a, b) => order(a, b) || a.i - b.i);
  return [...withData, ...withoutData].map(row => row.key);
}
