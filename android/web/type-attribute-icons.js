// Used by mobile.js for the Type and Attribute pickers.
// Icon choices for every Type or Attribute picker: DNA Rewrite's run Type and the duel's
// "declare a Type/Attribute" prompts. Only Types and Attributes some card in the game has are
// offered; duel prompts also keep to what the engine allows.
import { TYPES } from './card-genres.js';
import { monsterTypes, attributes } from './feedback-ui.js';

const TYPE_MONSTER = 1; // EDOPro TYPE_MONSTER bit of a card's type

// Both lists are in the engine's bit order: Warrior is bit 0, EARTH is bit 0.
export const ATTRIBUTE_NAMES = Object.values(attributes);
// The Attribute Orb relics, shrunk to icons (tools/make_attribute_orb_icons.py). DIVINE has no Orb, so it gets a matching gold one.
// Image path for an Attribute name.
export const attributeOrbSrc = attribute => `assets/icons/attribute-orbs/${String(attribute).toLowerCase()}.png`;
// Image path for a Type (race) name, or '' when the Type has no icon.
export const typeIconSrc = race => {
  const file = TYPES[String(race).replace(/[^a-z]/gi, '')];
  return file ? `assets/icons/yugipedia/${file}` : '';
};

let cachedBits = null;
// Type and Attribute bits carried by at least one monster in the card list, worked out once per list.
export function cardlistBits(cards) {
  if (cachedBits?.cards === cards) return cachedBits;
  let races = 0n,
    attributeBits = 0;
  for (const card of cards || [])
    if (card.data?.type & TYPE_MONSTER) {
      races |= BigInt(card.data.race || 0);
      attributeBits |= Number(card.data.attribute) || 0;
    }
  return (cachedBits = { cards, races, attributes: attributeBits });
}

// kind is 'race' or 'attribute'. allowed is the engine's mask (every choice when omitted).
// If hiding unused choices would leave fewer than need, every allowed choice stays so a prompt can always be answered.
export function iconChoices(kind, cards, allowed = null, need = 1) {
  const race = kind === 'race',
    names = race ? monsterTypes : ATTRIBUTE_NAMES,
    have = BigInt(cardlistBits(cards)[race ? 'races' : 'attributes']);
  const all = [];
  names.forEach((name, bit) => {
    if (allowed == null || (BigInt(allowed) >> BigInt(bit)) & 1n)
      all.push({ bit, name, icon: race ? typeIconSrc(name) : attributeOrbSrc(name) });
  });
  const used = all.filter(choice => (have >> BigInt(choice.bit)) & 1n);
  return used.length >= need ? used : all;
}

const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
// One button per choice with its icon over its name. extra(choice) adds the button's data attributes.
// The markup is a grid of <button class="icon-choice">; the class names are styled in mobile.css.
export function iconChoiceGrid(choices, kind, extra) {
  return `<div class="type-choice-grid ${kind === 'race' ? 'race-choice' : 'attribute-choice'}">${choices.map(choice => `<button type="button" class="icon-choice" title="${esc(choice.name)}" ${extra(choice)}><img class="${kind === 'race' ? 'genre-icon' : 'attribute-orb'}" src="${choice.icon}" alt="" decoding="async"><span>${esc(choice.name)}</span></button>`).join('')}</div>`;
}
