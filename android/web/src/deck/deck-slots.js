// Saved decks within a run (TheLarvi on Discord; design picked by the user 2026-11-27): a floppy icon beside the relics
// icon on the deck screen opens 3 slots with Load and Save. They live in the run (run.deck_slots, checked by
// deck_slots.py) and end with it. A slot is a list of [pool index, card id] pairs, so a misprinted copy loads as the same
// copy; a card whose index moved (a Tag trade renumbers the pool) is found again by its id. Nothing runs while the window
// is closed. Solo: mobile.js; Tag: tag-ui.js.
import { isExtraDeckCard } from "../engine/extra-deck.js";
export const DECK_SLOTS = 3;
export const floppyIcon =
  '<path d="M5.5 4h10.5l3.5 3.5v11a1.5 1.5 0 0 1-1.5 1.5h-12a1.5 1.5 0 0 1-1.5-1.5v-13a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M8 4v4.5h7V4"/><path d="M8 20v-6h8v6"/>';
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

export function deckSlots(run) {
  const s = Array.isArray(run?.deck_slots) ? run.deck_slots : [];
  return Array.from({ length: DECK_SLOTS }, (_, i) =>
    Array.isArray(s[i]) && s[i].length ? s[i] : null,
  );
}

export function slotFromDeck(pool, selected) {
  return selected
    .filter((i) => i >= 0 && i < pool.length)
    .map((i) => [i, pool[i]]);
}

// Pool indices for a slot: the saved copy where it still is, otherwise an unused copy of the same card.
export function deckFromSlot(pool, slot) {
  const used = new Set(),
    out = [],
    moved = [];
  for (const [i, id] of slot || []) {
    if (pool[i] === id && !used.has(i)) {
      used.add(i);
      out.push(i);
    } else moved.push(id);
  }
  for (const id of moved) {
    for (let k = 0; k < pool.length; k++)
      if (pool[k] === id && !used.has(k)) {
        used.add(k);
        out.push(k);
        break;
      }
  }
  return out;
}

export function sameDeck(pool, slot, selected) {
  if (!slot) return false;
  const a = deckFromSlot(pool, slot);
  if (a.length !== selected.length) return false;
  const s = new Set(selected);
  return a.every((i) => s.has(i));
}

// The slots with one slot replaced, ready to send to the backend.
export function withSlot(run, n, pairs) {
  const all = deckSlots(run);
  all[n] = pairs;
  return all;
}

// The window. `action(label, name, attrs)` makes a button for the host UI; `lookup(id)` gives a card, `image(id)` its art.
export function deckSlotsMarkup({
  run,
  pool,
  selected,
  lookup,
  image,
  action,
}) {
  const isExtra = (id) => isExtraDeckCard(lookup(id));
  const rows = deckSlots(run).map((slot, n) => {
    if (!slot)
      return `<div class="deck-slot empty"><span class="deck-slot-thumb"></span><span class="deck-slot-text"><b>Empty slot</b><span class="muted">Save the deck you are editing</span></span><span class="deck-slot-buttons">${action("Save", "deck-slot-save", `data-slot="${n}" ${selected.length ? "" : "disabled"}`)}</span></div>`;
    const ids = deckFromSlot(pool, slot).map((i) => pool[i]),
      extra = ids.filter(isExtra).length,
      cover = ids.find((id) => !isExtra(id)) ?? ids[0],
      same = sameDeck(pool, slot, selected);
    return `<div class="deck-slot${same ? " current" : ""}"><span class="deck-slot-thumb">${cover != null ? `<img src="${esc(image(cover))}" alt="" loading="lazy" draggable="false">` : ""}</span><span class="deck-slot-text"><b>Deck ${n + 1}</b>${same ? '<span class="deck-slot-tag">Same as now</span>' : ""}<span class="deck-slot-counts"><span>${ids.length - extra} main</span> · <span>${extra} Extra</span></span></span><span class="deck-slot-buttons">${same ? "" : action("Load", "deck-slot-load", `data-slot="${n}" class="primary"`)}${action("Save", "deck-slot-save", `data-slot="${n}" ${selected.length ? "" : "disabled"}`)}</span></div>`;
  });
  return `<div class="deck-slots"><p class="deck-slots-help">For this run only. A new run starts with empty slots.</p>${rows.join("")}</div>`;
}

export function saveOverMarkup(n, action) {
  return `<p>Deck ${n + 1} will be replaced by the deck you are editing.</p><div class="deck-slots-confirm">${action("Cancel", "deck-slots")}${action("Save over", "deck-slot-overwrite", `data-slot="${n}" class="primary"`)}</div>`;
}
