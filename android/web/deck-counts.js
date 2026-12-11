// Monster / Spell / Trap counts in the deck editors' summary line (Septarium, Discord 2026-11-22; the user picked the
// summary line, with small card-frame icons instead of words). Shared by the solo, Tag and Draft deck editors.
import { attributeIconSrc, typeIconSrc } from './feedback-ui.js';
// [kind, label] in display order; the kind is also the CSS class of the small frame icon (.deck-frame-icon).
const KINDS = [
  ['monster', 'Monsters'],
  ['spell', 'Spells'],
  ['trap', 'Traps']
];
// Small card-frame icon; `label` is unused (kept so callers keep working).
export const frameIcon = (kind, label) => `<i class="deck-frame-icon ${kind}" aria-hidden="true"></i>`;
// One count chip: icon and number, with the label as tooltip and screen-reader text.
const chip = (kind, label, n) =>
  `<span class="deck-kind" title="${label}" aria-label="${n} ${label}">${frameIcon(kind)}<b>${n}</b></span>`;
// types: the Main Deck cards' type bits (data.type). Monsters are type & 1, Spells & 2, Traps & 4.
export function deckKindCounts(types) {
  const n = { monster: 0, spell: 0, trap: 0 };
  for (const t of types) {
    if (t & 1) n.monster++;
    else if (t & 2) n.spell++;
    else if (t & 4) n.trap++;
  }
  return n;
}
// The Monster / Spell / Trap chips for a Main Deck.
export function deckKindsMarkup(types) {
  const n = deckKindCounts(types);
  return `<span class="deck-kinds">${KINDS.map(([k, label]) => chip(k, label, n[k])).join('')}</span>`;
}
// The Extra Deck count sits on the same line as the Main Deck chips and keeps its label beside it (Challenge LV6 screenshot,
// Discord 2026-11-28: the bare chip sat 2px off the others and its label could wrap away from it).
export const extraDeckMarkup = n =>
  `<span class="deck-kinds deck-extra-count"><span class="deck-kind" title="Extra Deck" aria-label="${n} Extra Deck">${frameIcon('extra')}<b>${n}</b></span> Extra Deck</span>`;

// Attribute and Type counts of the Main Deck's monsters, most first (Septarium, Discord 2026-11-26). Only with Settings ›
// Display › "Deck Attribute and Type Counts", which is off by default (user).
export function deckTraitsMarkup(cards) {
  const attrs = new Map(),
    races = new Map();
  for (const c of cards) {
    if (!(c?.data?.type & 1)) continue;
    const a = String(c.attribute || '').split(/\s*\/\s*/)[0];
    if (a) attrs.set(a, (attrs.get(a) || 0) + 1);
    if (c.race) races.set(c.race, (races.get(c.race) || 0) + 1);
  }
  // One count chip: the icon and the number, with the name as its tooltip.
  const chip = (src, label, n) =>
    `<span class="deck-kind deck-trait" title="${label}" aria-label="${n} ${label}"><img src="${src}" alt="" draggable="false"><b>${n}</b></span>`;
  // Most first, then by name.
  const sorted = m => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return `<span class="deck-traits">${sorted(attrs)
    .map(([a, n]) => chip(attributeIconSrc(a), a, n))
    .join('')}</span><span class="deck-traits">${sorted(races)
    .map(([r, n]) => chip(typeIconSrc(r), r, n))
    .join('')}</span>`;
}
// 50K survey, Dec 10: the Tag and Draft deck editors show the same line as solo, under the same Settings toggle. mobile.js
// hands the toggle over once (useDeckTraits); until then the line stays off, the toggle's default.
let traitsOn = () => false;
// `on` is a function that reads the Settings toggle.
export function useDeckTraits(on) {
  traitsOn = on;
}
// The traits line for the Tag and Draft editors, or '' while the toggle is off.
export function deckTraitsLine(cards) {
  return traitsOn() ? `<span class="deck-traits-line">${deckTraitsMarkup(cards)}</span>` : '';
}
