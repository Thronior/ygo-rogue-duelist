// The card inspect window's facts: card type, Attribute, Type, Level and ATK/DEF rows, the full type label
// ("Quick-Play Spell", "Fusion Monster") and the card text without database footnotes.
// Imported by mobile.js and cpu-viewer.js.
import { typeIcon, genreIcons } from './card-search.js';
import { statText } from './stat-cap.js';
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
// A pixel-art badge from assets/icons/pixel/.
const icon = name => `<img class="pixel-badge" src="assets/icons/pixel/${name}.png" alt="">`;
// The inspect window's heading and fact rows as HTML, with the randomized title and the effect-category icons.
export function cardFacts(c) {
  const t = Number(c.data.type || 0),
    monster = !!(t & 1),
    kind = t & 2 ? 'spell' : t & 4 ? 'trap' : t & 64 ? 'fusion' : t & 128 ? 'ritual' : t & 16 ? 'normal' : 'effect';
  const color = {
    spell: 'Green',
    trap: 'Purple',
    fusion: 'Violet',
    ritual: 'Blue',
    normal: 'Yellow',
    effect: 'Orange'
  }[kind];
  // One fact row: optional pixel icon, small label, bold value (`html`, already escaped, replaces the escaped value).
  const row = (label, value, pixel, html) =>
    `<div>${pixel ? icon(pixel) : ''}<span>${label ? `<small>${label}</small>` : ''}<b>${html ?? esc(value)}</b></span></div>`;
  const label = cardTypeLabel(c),
    attributeIcon = String(c.attribute || '')
      .split(/\s*\/\s*/)[0]
      .toLowerCase();
  const subs = monster ? monsterSubtypes(t) : [];
  let rows = row(
    'Card type',
    label,
    'type-' + kind,
    subs.length
      ? `<span class="card-subtype">${subs.join(' · ')}</span> · ${esc(label.replace(/ Monster$/, ''))}`
      : null
  );
  if (monster) {
    rows +=
      row('Attribute', c.attribute, 'attribute-' + attributeIcon) +
      row('Level', c.level).replace('<div>', '<div><img class="genre-icon" src="assets/icons/level-star.png" alt="">') +
      row('Monster Type', c.race).replace('<div>', '<div>' + typeIcon(c)) +
      row('ATK', c.atk < 0 ? '?' : statText(c.atk)) +
      row('DEF', c.defense < 0 ? '?' : statText(c.defense));
  }
  // Randomized cards (CrimsonLance, Discord 2026-11-21: read as plain rares) get a big rainbow title in the inspect window
  // and the desktop hover (user, 2026-11-22). A static gradient, no animation.
  const random = c.randomized ? '<p class="randomized-title">??? RANDOMIZED ???</p>' : '';
  return `${random}<h3 class="inspect-card-name">${esc(c.name)}</h3><div class="inspect-facts">${rows}</div>${genreIcons(c)}`;
}

// Monster subtypes shown in gold before the base type, e.g. "Spirit · Effect".
const SUBTYPES = [
  [0x200, 'Spirit'],
  [0x400, 'Union'],
  [0x800, 'Gemini'],
  [0x400000, 'Toon'],
  [0x1000, 'Tuner'],
  [0x200000, 'Flip']
];
export const monsterSubtypes = t => SUBTYPES.filter(([b]) => t & b).map(([, n]) => n);

// The card's full kind in English from its EDOPro type bits (Spell 0x2, Trap 0x4, Monster 0x1 plus subtype bits).
export function cardTypeLabel(c) {
  const t = Number(c.data.type || 0);
  if (t & 2) {
    if (t & 0x80) return 'Ritual Spell';
    if (t & 0x80000) return 'Field Spell';
    if (t & 0x40000) return 'Equip Spell';
    if (t & 0x20000) return 'Continuous Spell';
    if (t & 0x10000) return 'Quick-Play Spell';
    return 'Normal Spell';
  }
  if (t & 4) {
    if (t & 0x100000) return 'Counter Trap';
    if (t & 0x20000) return 'Continuous Trap';
    return 'Normal Trap';
  }
  if (t & 1)
    return t & 0x40 ? 'Fusion Monster' : t & 0x80 ? 'Ritual Monster' : t & 0x10 ? 'Normal Monster' : 'Effect Monster';
  return c.type || 'Card';
}

// Hide database editorial footnotes without changing the engine's card text.
export const displayCardText = text =>
  String(text ?? '')
    .replace(
      /(?:\r?\n)*\* The above text is unofficial and describes the card's functionality in the OCG\.[ \t]*(?=\r?\n|$)/g,
      ''
    )
    .trim();
