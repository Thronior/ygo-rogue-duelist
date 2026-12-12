// The card inspect window's facts: card type, Attribute, Type, Level and ATK/DEF rows, the full type label
// ("Quick-Play Spell", "Fusion Monster") and the card text without database footnotes.
// Imported by mobile.js and cpu-viewer.js.
import { typeIcon, genreIcons } from './card-search.js';
import { statText } from './stat-cap.js';

// EDOPro card type bits.
const TYPE_MONSTER = 0x1;
const TYPE_SPELL = 0x2;
const TYPE_TRAP = 0x4;
const TYPE_NORMAL = 0x10;
const TYPE_FUSION = 0x40;
const TYPE_RITUAL = 0x80; // Ritual Monster, or Ritual Spell with TYPE_SPELL
const TYPE_QUICKPLAY = 0x10000;
const TYPE_CONTINUOUS = 0x20000; // Continuous Spell or Trap
const TYPE_EQUIP = 0x40000;
const TYPE_FIELD = 0x80000;
const TYPE_COUNTER = 0x100000;
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
// A pixel-art badge from assets/icons/pixel/.
const icon = name => `<img class="pixel-badge" src="assets/icons/pixel/${name}.png" alt="">`;
// The inspect window's heading and fact rows as HTML, with the randomized title and the effect-category icons.
export function cardFacts(card) {
  const cardType = Number(card.data.type || 0),
    monster = !!(cardType & TYPE_MONSTER),
    kind =
      cardType & TYPE_SPELL
        ? 'spell'
        : cardType & TYPE_TRAP
          ? 'trap'
          : cardType & TYPE_FUSION
            ? 'fusion'
            : cardType & TYPE_RITUAL
              ? 'ritual'
              : cardType & TYPE_NORMAL
                ? 'normal'
                : 'effect';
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
  const label = cardTypeLabel(card),
    attributeIcon = String(card.attribute || '')
      .split(/\s*\/\s*/)[0]
      .toLowerCase();
  const subs = monster ? monsterSubtypes(cardType) : [];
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
      row('Attribute', card.attribute, 'attribute-' + attributeIcon) +
      row('Level', card.level).replace(
        '<div>',
        '<div><img class="genre-icon" src="assets/icons/level-star.png" alt="">'
      ) +
      row('Monster Type', card.race).replace('<div>', '<div>' + typeIcon(card)) +
      row('ATK', card.atk < 0 ? '?' : statText(card.atk)) +
      row('DEF', card.defense < 0 ? '?' : statText(card.defense));
  }
  // Randomized cards (CrimsonLance, Discord 2026-11-21: read as plain rares) get a big rainbow title in the inspect window
  // and the desktop hover (user, 2026-11-22). A static gradient, no animation.
  const random = card.randomized ? '<p class="randomized-title">??? RANDOMIZED ???</p>' : '';
  return `${random}<h3 class="inspect-card-name">${esc(card.name)}</h3><div class="inspect-facts">${rows}</div>${genreIcons(card)}`;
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
export const monsterSubtypes = cardType => SUBTYPES.filter(([bit]) => cardType & bit).map(([, name]) => name);

// The card's full kind in English from its EDOPro type bits (Spell 0x2, Trap 0x4, Monster 0x1 plus subtype bits).
export function cardTypeLabel(card) {
  const cardType = Number(card.data.type || 0);
  if (cardType & TYPE_SPELL) {
    if (cardType & TYPE_RITUAL) return 'Ritual Spell';
    if (cardType & TYPE_FIELD) return 'Field Spell';
    if (cardType & TYPE_EQUIP) return 'Equip Spell';
    if (cardType & TYPE_CONTINUOUS) return 'Continuous Spell';
    if (cardType & TYPE_QUICKPLAY) return 'Quick-Play Spell';
    return 'Normal Spell';
  }
  if (cardType & TYPE_TRAP) {
    if (cardType & TYPE_COUNTER) return 'Counter Trap';
    if (cardType & TYPE_CONTINUOUS) return 'Continuous Trap';
    return 'Normal Trap';
  }
  if (cardType & TYPE_MONSTER)
    return cardType & TYPE_FUSION
      ? 'Fusion Monster'
      : cardType & TYPE_RITUAL
        ? 'Ritual Monster'
        : cardType & TYPE_NORMAL
          ? 'Normal Monster'
          : 'Effect Monster';
  return card.type || 'Card';
}

// Hide database editorial footnotes without changing the engine's card text.
export const displayCardText = text =>
  String(text ?? '')
    .replace(
      /(?:\r?\n)*\* The above text is unofficial and describes the card's functionality in the OCG\.[ \t]*(?=\r?\n|$)/g,
      ''
    )
    .trim();
