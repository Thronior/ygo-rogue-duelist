// Hold to read a card. 冷到零度 C made it as the mod "Hold to read a card" (Discord, 2026-12-11) and agreed to it being
// built in (user, 2026-12-11: "i got permission add it"). On a touch screen in a duel (Tag Duels included), holding a card
// you can see opens its card window, and lifting the finger closes it again. A quick tap still opens the card's actions;
// moving the finger first (dragging a card to play it, an attack drag) cancels the hold. Mouse and controller keep
// right-click and X. Face-down cards of the opponent carry no data-preview, so a hold never shows them.
// Cost: a few listeners that do nothing until a finger rests on a card; one timer per press.
export const HOLD_MS = 450,
  MOVE_PX = 10; // MOVE_PX stays under attack-drag.js DRAG_START_PX, so a drag always cancels the hold
const CLICK_SUPPRESS_MS = 600; // how long after lifting the finger its click is still swallowed

// The duel card a hold at this target reads, or null.
export function readableCard(target, modal) {
  const card = target?.closest?.('.duel [data-preview]');
  return card && Number(card.dataset.preview) > 0 && !modal?.contains(card) ? card : null;
}

// open(card) opens the card window and returns it (null if it did not open); close(panel) closes that window if it is still
// the one shown. enabled() is the setting, inDuel() is true while a duel is on screen.
export function installHoldToRead({
  doc = document,
  win = window,
  modal,
  enabled,
  inDuel,
  open,
  close,
  holdMs = HOLD_MS
}) {
  let press = null,
    suppressUntil = 0;
  const finish = () => {
    if (!press) return;
    const ended = press;
    press = null;
    clearTimeout(ended.timer);
    // The click that follows lifting the finger is not a tap on the card (it would open its actions).
    if (ended.panel) {
      suppressUntil = performance.now() + CLICK_SUPPRESS_MS;
      close(ended.panel);
    }
  };
  doc.addEventListener(
    'pointerdown',
    e => {
      suppressUntil = 0;
      if (press) {
        finish();
        return;
      } // a second finger ends the hold
      if (e.pointerType !== 'touch' || !e.isPrimary || modal.open || !inDuel() || !enabled()) return;
      const card = readableCard(e.target, modal);
      if (!card) return;
      const code = card.dataset.preview,
        held = (press = { id: e.pointerId, x: e.clientX, y: e.clientY, panel: null });
      held.timer = setTimeout(() => {
        if (press !== held || !card.isConnected || card.dataset.preview !== code || modal.open || !inDuel()) return;
        held.panel = open(card) || null;
        if (!held.panel) press = null;
      }, holdMs);
    },
    true
  );
  doc.addEventListener(
    'pointermove',
    e => {
      if (!press || e.pointerId !== press.id || press.panel) return;
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) >= MOVE_PX) finish();
    },
    { capture: true, passive: true }
  );
  for (const type of ['pointerup', 'pointercancel'])
    doc.addEventListener(
      type,
      e => {
        if (press && e.pointerId === press.id) finish();
      },
      true
    );
  win.addEventListener('blur', finish);
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) finish();
  });
  doc.addEventListener(
    'click',
    e => {
      if (!suppressUntil) return;
      const late = performance.now() > suppressUntil;
      suppressUntil = 0;
      if (late || !e.detail) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true
  );
  // Whether a press on this target may start a hold (the "No chain" screen hold leaves those to the card window).
  return { startsHold: e => e.pointerType === 'touch' && enabled() && !!readableCard(e.target, modal) };
}
