// Used by mobile.js (installs it on the duel screen, passing the api below) and hand-drag.js (shares DRAG_START_PX).
// Drag to attack (user, 2026-11-21). In your Battle Phase, press a monster that can attack and drag it:
// onto an opponent's monster to attack it; onto an empty opponent field (or their LP) for a direct attack; and when the
// attacker can attack directly past monsters, onto the opponent's Spell & Trap Zones for that direct attack.
// A drop never invents a response: it replays the taps (Attack, then "Attack directly?" yes/no, then the target), so
// tapping keeps working exactly as before. Nothing runs until a press lands on a zone marked .can-attack; while
// dragging, the only per-frame work is one transform on the arrow, and every rect is read once when the drag starts.

import { pageZoom } from './ui-zoom.js';

// Pointer movement (CSS pixels) before a press on a monster counts as a drag instead of a tap.
export const DRAG_START_PX = 12;

// The engine's text ids: selection hint "choose the attack target", and the yes/no question "attack directly?".
const HINT_ATTACK_TARGET = 549;
const DESC_ATTACK_DIRECTLY = 31;
// A drop's follow-up taps are given up after this long (ms).
const INTENT_TIMEOUT_MS = 5000;
// The click that ends a drag is swallowed within this long (ms) of the release.
const SUPPRESS_CLICK_MS = 400;
// While the duel screen is busy (animations), the follow-up tap is retried after this long (ms).
const BUSY_RETRY_MS = 60;

// True when point (x, y) is inside `rect` (a DOMRect-like object).
const inside = (rect, x, y) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

// The drop target under (x, y). Monster targets win over the direct-attack areas behind them.
// Targets are { kind: 'monster' | 'direct', rect, el, seq? }; a monster target wins where they overlap.
export function dropTarget(targets, x, y) {
  for (const target of targets) if (target.kind === 'monster' && inside(target.rect, x, y)) return target;
  for (const target of targets) if (target.kind === 'direct' && inside(target.rect, x, y)) return target;
  return null;
}

// Where a drag may drop, from the opponent's board. zones: [{player,loc,seq,occupied,rect,el}], extras: rects of the
// opponent's LP / portrait. canDirect is the attack entry's can_direct; L carries the location constants.
// Targets are only the opponent's side (player 1). The zone data attribute is "player,location,sequence".
export function dragTargets({ zones, extras = [], canDirect, L }) {
  const enemy = zones.filter(zone => zone.player === 1),
    monsters = enemy.filter(zone => zone.loc === L.MZONE && zone.occupied),
    out = [];
  for (const zone of monsters) out.push({ kind: 'monster', seq: zone.seq, rect: zone.rect, el: zone.el });
  if (!canDirect) return out;
  if (!monsters.length) {
    // Empty field: anywhere on their side counts, the gaps between zones included.
    for (const zone of enemy) out.push({ kind: 'direct', rect: zone.rect, el: zone.el });
    const box = enemy.reduce(
      (bounds, zone) =>
        bounds
          ? {
              left: Math.min(bounds.left, zone.rect.left),
              top: Math.min(bounds.top, zone.rect.top),
              right: Math.max(bounds.right, zone.rect.right),
              bottom: Math.max(bounds.bottom, zone.rect.bottom)
            }
          : { left: zone.rect.left, top: zone.rect.top, right: zone.rect.right, bottom: zone.rect.bottom },
      null
    ); // DOMRect fields are getters: never spread one
    if (box) out.push({ kind: 'direct', rect: box, el: null });
  } else for (const zone of enemy) if (zone.loc === L.SZONE) out.push({ kind: 'direct', rect: zone.rect, el: zone.el });
  for (const extra of extras) out.push({ kind: 'direct', rect: extra.rect, el: extra.el });
  return out;
}

// The tap a drag still owes once the engine asks the next battle question, or null when the prompt is not part of
// this attack. hint is the engine's selection hint (HINT_ATTACK_TARGET asks for the attack target); attacker is
// engine.attacker.
export function dragAttackStep(intent, pending, { M, L, hint, attacker }) {
  if (!intent || !pending || pending.player !== 0) return null;
  if (
    [M.SELECT_YESNO, M.SELECT_EFFECTYN].includes(pending.type) &&
    Number(pending.description) === DESC_ATTACK_DIRECTLY
  )
    return { kind: 'yesno', yes: !!intent.direct };
  if (
    pending.type === M.SELECT_CARD &&
    hint === HINT_ATTACK_TARGET &&
    !intent.direct &&
    attacker?.player === 0 &&
    attacker.sequence === intent.attacker
  ) {
    const index = (pending.selects || []).findIndex(
      choice => choice.controller === 1 && choice.location === L.MZONE && choice.sequence === intent.target
    );
    return index >= 0 ? { kind: 'target', index } : null;
  }
  return null;
}

// DOM wiring. api: {M,L,active(), attackFor(seq) -> {choice,canDirect}|null, declare(choice,seq), answerYesNo(yes),
// chooseTarget(index), pending(), hint(), attacker(), busy(), root}.
// Returns { afterRender(), cancel(), dragging, owesTarget }; mobile.js calls afterRender after every duel redraw.
export function installAttackDrag(api) {
  let press = null,
    drag = null,
    intent = null,
    suppressClick = 0,
    stepTimer = 0;
  const doc = document;
  function zoneInfo(el) {
    const [player, loc, seq] = (el.dataset.zone || '').split(',').map(Number);
    return { player, loc, seq, occupied: !el.classList.contains('empty'), rect: el.getBoundingClientRect(), el };
  }
  // Creates the arrow and the dragged card copy, marks the possible targets with CSS classes (attack-drag-target,
  // attack-drag-direct, attack-drag-over, attack-drag-source), and reads every rect once.
  function begin(pressed, event) {
    const attack = api.attackFor(pressed.seq);
    if (!attack) return cancel();
    const root = api.root(),
      zones = [...root.querySelectorAll('.zone[data-zone^="1,"]')].map(zoneInfo);
    const extras = [...root.querySelectorAll('.life.enemy,.field-character:not(.own)')].map(el => ({
      rect: el.getBoundingClientRect(),
      el
    }));
    const targets = dragTargets({ zones, extras, canDirect: attack.canDirect, L: api.L });
    if (!targets.length) return cancel();
    const sourceRect = pressed.el.getBoundingClientRect(),
      arrow = doc.createElement('div');
    arrow.className = 'attack-drag-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.innerHTML = '<i></i>';
    // Hit tests stay in window pixels (rects and the pointer); only style values are divided by the UI Scale zoom (ui-zoom.js).
    const zoom = pageZoom();
    Object.assign(arrow.style, {
      left: (sourceRect.left + sourceRect.width / 2) / zoom + 'px',
      top: (sourceRect.top + sourceRect.height / 2) / zoom + 'px'
    });
    doc.body.append(arrow);
    // The card itself follows the finger (user, 2026-11-21), held where it was grabbed. A copy of its picture, sized once.
    const img = pressed.el.querySelector?.('img'),
      imageRect = img ? img.getBoundingClientRect() : sourceRect,
      card = doc.createElement('div');
    card.className = 'attack-drag-card';
    card.setAttribute('aria-hidden', 'true');
    Object.assign(card.style, {
      left: imageRect.left / zoom + 'px',
      top: imageRect.top / zoom + 'px',
      width: imageRect.width / zoom + 'px',
      height: imageRect.height / zoom + 'px'
    });
    if (img) {
      const copy = doc.createElement('img');
      copy.src = img.currentSrc || img.src;
      copy.alt = '';
      copy.draggable = false;
      card.append(copy);
    }
    doc.body.append(card);
    pressed.el.classList.add('attack-drag-source');
    for (const target of targets)
      target.el?.classList.add(target.kind === 'monster' ? 'attack-drag-target' : 'attack-drag-direct');
    drag = {
      ...pressed,
      choice: attack.choice,
      targets,
      arrow,
      card,
      x0: sourceRect.left + sourceRect.width / 2,
      y0: sourceRect.top + sourceRect.height / 2,
      z: zoom,
      over: null,
      raf: 0,
      x: event.clientX,
      y: event.clientY
    };
    api.onStart?.();
    move(event);
  }
  function paint() {
    if (!drag) return;
    drag.raf = 0;
    const zoom = drag.z,
      dx = (drag.x - drag.x0) / zoom,
      dy = (drag.y - drag.y0) / zoom;
    // Transforms only: the trail stretches, the card moves with the finger, and nothing is laid out again.
    const distance = Math.hypot(dx, dy);
    drag.arrow.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
    drag.arrow.firstChild.style.transform = `scaleX(${distance})`;
    drag.card.style.transform = `translate3d(${(drag.x - drag.sx) / zoom}px,${(drag.y - drag.sy) / zoom}px,0) scale(1.08)`;
  }
  function move(event) {
    drag.x = event.clientX;
    drag.y = event.clientY;
    const over = dropTarget(drag.targets, drag.x, drag.y);
    if (over !== drag.over) {
      drag.over?.el?.classList.remove('attack-drag-over');
      over?.el?.classList.add('attack-drag-over');
      drag.arrow.classList.toggle('on-target', !!over);
      drag.card.classList.toggle('on-target', !!over);
      drag.over = over;
    }
    if (!drag.raf) drag.raf = requestAnimationFrame(paint);
  }
  function cleanup() {
    if (drag) {
      cancelAnimationFrame(drag.raf);
      drag.arrow.remove();
      drag.card.remove();
      drag.el.classList.remove('attack-drag-source');
      for (const target of drag.targets)
        target.el?.classList.remove('attack-drag-target', 'attack-drag-direct', 'attack-drag-over');
    }
    drag = null;
    press = null;
  }
  function cancel() {
    cleanup();
  }
  // Only a drop while the same prompt is still pending declares the attack, and records what it still owes in `intent`.
  function drop(event) {
    const finished = drag;
    finished.x = event.clientX;
    finished.y = event.clientY;
    const over = dropTarget(finished.targets, finished.x, finished.y);
    cleanup();
    if (!over || !api.active() || api.pending() !== finished.prompt) return;
    const attack = api.attackFor(finished.seq);
    if (!attack) return;
    intent = {
      attacker: finished.seq,
      target: over.kind === 'monster' ? over.seq : null,
      direct: over.kind === 'direct',
      prompt: finished.prompt,
      until: performance.now() + INTENT_TIMEOUT_MS
    };
    api.declare(attack.choice, finished.seq);
  }
  doc.addEventListener(
    'pointerdown',
    event => {
      if (drag || press || !event.isTrusted || event.button !== 0 || !event.isPrimary) return;
      const zoneElement = event.target.closest?.('.zone.can-attack[data-zone^="0,"]');
      if (!zoneElement || !api.active()) return;
      const seq = +zoneElement.dataset.zone.split(',')[2];
      press = {
        id: event.pointerId,
        el: zoneElement,
        seq,
        sx: event.clientX,
        sy: event.clientY,
        prompt: api.pending()
      };
    },
    true
  );
  doc.addEventListener(
    'pointermove',
    event => {
      if (!press || event.pointerId !== press.id) return;
      if (drag) return move(event);
      if (Math.hypot(event.clientX - press.sx, event.clientY - press.sy) < DRAG_START_PX) return;
      if (!api.active() || api.pending() !== press.prompt || !press.el.isConnected) return cancel();
      begin(press, event);
    },
    { passive: true }
  );
  doc.addEventListener(
    'pointerup',
    event => {
      if (!press || event.pointerId !== press.id) return;
      if (!drag) {
        press = null;
        return;
      }
      suppressClick = performance.now() + SUPPRESS_CLICK_MS;
      drop(event);
    },
    true
  );
  doc.addEventListener(
    'pointercancel',
    event => {
      if (press && event.pointerId === press.id) cancel();
    },
    true
  );
  window.addEventListener('blur', () => cancel());
  // The click that ends a drag is not a tap on whatever lies under the finger.
  doc.addEventListener(
    'click',
    event => {
      if (performance.now() < suppressClick) {
        suppressClick = 0;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true
  );
  // A mouse must not start the browser's own image drag on the card.
  doc.addEventListener(
    'dragstart',
    event => {
      if (event.target.closest?.('.zone.can-attack') || drag) event.preventDefault();
    },
    true
  );
  // Called after each duel redraw while `intent` is set: answers the next battle question this drag owes, and gives up
  // after INTENT_TIMEOUT_MS.
  function step() {
    stepTimer = 0;
    if (!intent) return;
    const pending = api.pending();
    if (performance.now() > intent.until || !api.active(true)) {
      intent = null;
      return;
    }
    if (pending === intent.prompt) return; // the attack is still being sent (Tag) or the board is redrawing
    if (api.busy()) {
      stepTimer = setTimeout(step, BUSY_RETRY_MS);
      return;
    }
    const next = dragAttackStep(intent, pending, { M: api.M, L: api.L, hint: api.hint(), attacker: api.attacker() });
    if (!next) {
      intent = null;
      return;
    }
    intent.prompt = pending;
    if (next.kind === 'yesno') {
      if (intent.direct) intent = null;
      api.answerYesNo(next.yes);
    } else {
      intent = null;
      api.chooseTarget(next.index);
    }
  }
  return {
    afterRender() {
      if (intent && !stepTimer) stepTimer = setTimeout(step, 0);
    },
    cancel() {
      cancel();
      intent = null;
      clearTimeout(stepTimer);
      stepTimer = 0;
    },
    get dragging() {
      return !!drag;
    },
    // A drop onto a monster still owes its target tap: the attack can no longer be cancelled from the board, so the
    // "Cancel attack" X stays hidden meanwhile (Discord 2026-11-29, Nori).
    get owesTarget() {
      return !!intent && !intent.direct && !(performance.now() > intent.until);
    }
  };
}
