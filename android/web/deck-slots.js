// Saved decks within a run (TheLarvi on Discord; design picked by the user 2026-11-27): a floppy icon beside the relics
// icon on the deck screen opens 3 slots with Load and Save. They live in the run (run.deck_slots, checked by
// deck_slots.py) and end with it. A slot is a list of [pool index, card id] pairs, so a misprinted copy loads as the same
// copy; a card whose index moved (a Tag trade renumbers the pool) is found again by its id. Nothing runs while the window
// is closed. Solo: mobile.js; Tag: tag-ui.js.
// How many saved deck slots a run has.
export const DECK_SLOTS = 3;
// SVG path data for the floppy icon beside the relics icon on the deck screen.
export const floppyIcon =
  '<path d="M5.5 4h10.5l3.5 3.5v11a1.5 1.5 0 0 1-1.5 1.5h-12a1.5 1.5 0 0 1-1.5-1.5v-13a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M8 4v4.5h7V4"/><path d="M8 20v-6h8v6"/>';
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
const TYPE_FUSION = 0x40; // engine type bit: Fusion Monsters go in the Extra Deck

// The run's slots as exactly DECK_SLOTS entries, null for an empty or malformed one.
export function deckSlots(run) {
  const slots = Array.isArray(run?.deck_slots) ? run.deck_slots : [];
  return Array.from({ length: DECK_SLOTS }, (_, i) => (Array.isArray(slots[i]) && slots[i].length ? slots[i] : null));
}

// A slot from the selected pool indices: [pool index, card id] pairs.
export function slotFromDeck(pool, selected) {
  return selected.filter(i => i >= 0 && i < pool.length).map(i => [i, pool[i]]);
}

// Pool indices for a slot: the saved copy where it still is, otherwise an unused copy of the same card.
export function deckFromSlot(pool, slot) {
  const used = new Set(),
    out = [],
    moved = [];
  for (const [index, id] of slot || []) {
    if (pool[index] === id && !used.has(index)) {
      used.add(index);
      out.push(index);
    } else moved.push(id);
  }
  for (const id of moved) {
    for (let index = 0; index < pool.length; index++)
      if (pool[index] === id && !used.has(index)) {
        used.add(index);
        out.push(index);
        break;
      }
  }
  return out;
}

// True when the slot, once loaded, is the very deck now selected (ignores order).
export function sameDeck(pool, slot, selected) {
  if (!slot) return false;
  const loaded = deckFromSlot(pool, slot);
  if (loaded.length !== selected.length) return false;
  const chosen = new Set(selected);
  return loaded.every(index => chosen.has(index));
}

// The slots with one slot replaced, ready to send to the backend.
export function withSlot(run, slotIndex, pairs) {
  const all = deckSlots(run);
  all[slotIndex] = pairs;
  return all;
}

// The window. `action(label, name, attrs)` makes a button for the host UI; `lookup(id)` gives a card, `image(id)` its art.
export function deckSlotsMarkup({ run, pool, selected, lookup, image, action }) {
  const isExtra = id => !!(lookup(id)?.data?.type & TYPE_FUSION);
  const rows = deckSlots(run).map((slot, slotIndex) => {
    if (!slot)
      return `<div class="deck-slot empty"><span class="deck-slot-thumb"></span><span class="deck-slot-text"><b>Empty slot</b><span class="muted">Save the deck you are editing</span></span><span class="deck-slot-buttons">${action('Save', 'deck-slot-save', `data-slot="${slotIndex}" ${selected.length ? '' : 'disabled'}`)}</span></div>`;
    const ids = deckFromSlot(pool, slot).map(index => pool[index]),
      extra = ids.filter(isExtra).length,
      cover = ids.find(id => !isExtra(id)) ?? ids[0],
      same = sameDeck(pool, slot, selected);
    return `<div class="deck-slot${same ? ' current' : ''}"><span class="deck-slot-thumb">${cover != null ? `<img src="${esc(image(cover))}" alt="" loading="lazy" draggable="false">` : ''}</span><span class="deck-slot-text"><b>Deck ${slotIndex + 1}</b>${same ? '<span class="deck-slot-tag">Same as now</span>' : ''}<span class="deck-slot-counts"><span>${ids.length - extra} main</span> · <span>${extra} Extra</span></span></span><span class="deck-slot-buttons">${same ? '' : action('Load', 'deck-slot-load', `data-slot="${slotIndex}" class="primary"`)}${action('Save', 'deck-slot-save', `data-slot="${slotIndex}" ${selected.length ? '' : 'disabled'}`)}</span></div>`;
  });
  return `<div class="deck-slots"><p class="deck-slots-help">For this run only. A new run starts with empty slots.</p>${rows.join('')}</div>`;
}

// The "replace this slot?" confirmation shown when saving into a slot that already has a deck.
export function saveOverMarkup(slotIndex, action) {
  return `<p>Deck ${slotIndex + 1} will be replaced by the deck you are editing.</p><div class="deck-slots-confirm">${action('Cancel', 'deck-slots')}${action('Save over', 'deck-slot-overwrite', `data-slot="${slotIndex}" class="primary"`)}</div>`;
}
