// Reroll tap lock (user, 2026-11-27, Lexi on Discord; asked again 2026-11-29): an accidental double tap on a reroll
// button rerolled twice and cost the coins twice. After a reroll tap, every reroll control (shop, boss, shadow relic,
// Relic Picker, reward slots, Tag) ignores taps for a short moment, in every mode.
export const REROLL_LOCK_MS = 700;
export const REROLL_SELECTOR =
  '[data-do*="reroll"],[data-tag*="reroll"],[data-reward-reroll],.shop-reroll-landscape';
export function createRerollTapLock({
  now = () => performance.now(),
  ms = REROLL_LOCK_MS,
} = {}) {
  let until = 0;
  // True when this tap must be swallowed; otherwise it starts the lock.
  return (el) => {
    if (!el) return false;
    const t = now();
    if (t < until) return true;
    until = t + ms;
    return false;
  };
}
export function installRerollTapLock(
  doc = document,
  lock = createRerollTapLock(),
) {
  doc.addEventListener(
    "click",
    (e) => {
      const el = e.target?.closest?.(REROLL_SELECTOR);
      if (!el || el.disabled) return;
      if (lock(el)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
}
