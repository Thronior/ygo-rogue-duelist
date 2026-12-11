// Imported by the solo deck editor, Collector, Draft and Tag screens. Storage key 'ygo-deck-sort' is save data: keep the name.
// Deck editor Sort and Deck status choices, remembered per device (Discord 2026-11-10).
// Solo and Tag share them. The type tab and the search box still reset after each duel; the reset button
// puts Sort and Deck status back to the defaults and remembers that.
const KEY = 'ygo-deck-sort';
export const DEFAULT_DECK_SORT = 'Newest',
  DEFAULT_DECK_STATUS = 'First';
// Valid Deck status filter values; anything else in storage falls back to the default.
const STATUSES = ['Any', 'In', 'Out', 'First', 'Marked'];
let saved = null;
// The saved { sort, status } choices, read from storage once and then kept.
function read() {
  if (saved) return saved;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {
    saved = {};
  }
  return saved;
}
// `allowed` is the caller's sort list (Tag, Draft and Collector offer the same sorts as solo since 2026-11-25).
export const savedDeckSort = allowed => (allowed.includes(read().sort) ? read().sort : DEFAULT_DECK_SORT);
export const savedDeckStatus = () => (STATUSES.includes(read().status) ? read().status : DEFAULT_DECK_STATUS);
// Pass only what changed ({sort} or {status}), so a Tag status change keeps a solo-only sort such as Type.
export function rememberDeckSort(change) {
  saved = { ...read(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {}
}
