// The Ultimate Collector 3x3 roster of save slots. Imported by collector-ui.js, mobile.js, survey-50k.js and
// survey-results.js.
import { rankFor } from './collector-rules.js';
export const COLLECTOR_SLOT_COUNT = 9;
// The main-menu card for the mode: [name, card id (17375316), card kind, tagline, menu key].
export const COLLECTOR_MENU_CARD = Object.freeze([
  'Ultimate Collector',
  17375316,
  'spell',
  'Build your collection. Risk your duelist.',
  'collector'
]);
const escapeHTML = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
// Array of 9 slots, each holding the alive duelist saved there (duelist.slot is 1-based) or null. Throws on a bad or duplicate slot.
export function collectorSlots(duelists = []) {
  const slots = Array(COLLECTOR_SLOT_COUNT).fill(null);
  for (const duelist of duelists) {
    if (!duelist || duelist.status !== 'alive') continue;
    const slot = duelist.slot;
    if (!Number.isInteger(slot) || slot < 1 || slot > COLLECTOR_SLOT_COUNT || slots[slot - 1])
      throw new Error('Invalid Ultimate Collector save slot.');
    slots[slot - 1] = duelist;
  }
  return slots;
}
// HTML for the roster. Slot buttons use data-do collector-select (occupied) or collector-import (empty).
export function collectorRosterMarkup(duelists, characters) {
  return `<div class="collector-roster" aria-label="Ultimate Collector save slots">${collectorSlots(duelists)
    .map((duelist, index) => {
      const slot = index + 1,
        character = duelist ? characters[duelist.character] : null,
        rank = duelist ? rankFor(duelist.wins) : null;
      return `<button class="collector-slot ${duelist ? 'occupied' : 'empty'}" data-rank="${rank?.toLowerCase() || 'empty'}" data-collector-slot="${slot}" data-do="${duelist ? 'collector-select' : 'collector-import'}" aria-label="${escapeHTML(duelist ? `${duelist.name}, ${character?.name || 'Duelist'}` : `Import into slot ${slot}`)}">${rank ? `<b class="collector-rank-badge">${rank}</b>` : ''}${character ? `<img src="assets/${escapeHTML(character.sprite)}" alt="">` : ''}<span class="collector-slot-name">${escapeHTML(duelist?.name || `Slot ${slot}`)}</span><small>${escapeHTML(duelist ? character?.name || 'Duelist' : 'Import save')}</small></button>`;
    })
    .join('')}</div>`;
}
