// Installed once by mobile.js. The buttons it guards are found by REROLL_SELECTOR (attributes set by the shop, boss,
// relic and Tag screens), so a new reroll button must match that selector to get the lock.
// Reroll tap lock (user, 2026-11-27, Lexi on Discord; asked again 2026-11-29): an accidental double tap on a reroll
// button rerolled twice and cost the coins twice. After a reroll tap, every reroll control (shop, boss, shadow relic,
// Relic Picker, reward slots, Tag) ignores taps for a short moment, in every mode.
// How long (milliseconds) taps on any reroll button are ignored after one counts.
export const REROLL_LOCK_MS = 700;
// Matches every reroll button: data-do or data-tag containing "reroll", the reward-slot reroll and the landscape shop one.
export const REROLL_SELECTOR = '[data-do*="reroll"],[data-tag*="reroll"],[data-reward-reroll],.shop-reroll-landscape';
// Builds the lock. `now` and `ms` can be replaced so tests control the clock.
export function createRerollTapLock({ now = () => performance.now(), ms = REROLL_LOCK_MS } = {}) {
  let until = 0;
  // True when this tap must be swallowed; otherwise it starts the lock.
  return el => {
    if (!el) return false;
    const t = now();
    if (t < until) return true;
    until = t + ms;
    return false;
  };
}
// A capture-phase click listener on the document: a swallowed tap never reaches the button's own handler.
export function installRerollTapLock(doc = document, lock = createRerollTapLock()) {
  doc.addEventListener(
    'click',
    e => {
      const el = e.target?.closest?.(REROLL_SELECTOR);
      if (!el || el.disabled) return;
      if (lock(el)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );
}
