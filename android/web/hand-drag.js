// Drag to play (Septarium, Discord 2026-11-22; user's go-ahead). In your Main Phase, drag a card from your hand onto your
// side of the field and let go. Reworked with the user, 2026-11-23:
// - Any hand card can be picked up and dragged around at any time in a duel, just to fidget (user: "it is just for
//   fidgeting and making it feel more responsive"); only hand cards, never field cards. A card with nothing to do flies
//   back to its place when let go.
// - Dragged along the hand, the other cards slide apart to open a gap, and letting go there moves the card to that place
//   (user: "allow players to reorganize their hand cards"). The order is only how the hand is shown: the engine's hand
//   and every tap keep their own sequence. It lasts the duel, new cards join on the right, and it is a CSS `order` on
//   each hand card, applied after every duel render.
// - A playable card lights up only the zones it could go to; over one, the card shrinks to the zone's size and is pulled
//   a little towards it, a preview of where it lands. The card leans with the drag's speed.
// - A Trap is Set. A card with one way onto the field (or one legal action at all) plays it without asking; one with
//   several opens the usual action buttons above the zone it was dropped on.
// - The card stays on that zone (which keeps glowing) while the buttons are up. It goes back to the hand only when the
//   buttons close without a choice (a tap elsewhere, another card, Cancel), or when the play is cancelled later.
// - The zone it was dropped on answers the "choose a zone" prompt that follows; a drop between zones takes the nearest
//   offered one, so a drop never asks for a zone.
// - The card is summoned on that zone: the duel skips its usual flight from the hand (landing(), called by the move cue).
// Fades never stick: duel-dom.js reuses hand elements across renders (the next card moves into the slot), so after every
// duel render one pass takes the fade off any hand card that is not the one being dragged or waiting on its zone; and
// resetHandDrag() (every screen change away from the duel) drops all drag state, the hand order, copies and classes.
// Like attack-drag.js: a drop never invents a response, it replays the taps. While dragging, only transforms move (and
// CSS transitions slide the hand), and every rect is read once at the start.
// Imported by mobile.js (installHandDrag, resetHandDrag and the pure helpers below, which tests also use).
import { DRAG_START_PX } from './attack-drag.js';
import { pageZoom } from './ui-zoom.js';

// Geometry helpers: point inside a rect, a rect's centre, and number clamping.
const inside = (rect, x, y) => !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
const centre = rect => ({ x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 });
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Card type flags (the engine's TYPE_*): 0x80000 Field Spell, 0x1000000 Pendulum.
const TYPE_MONSTER = 1,
  TYPE_SPELL = 2,
  TYPE_TRAP = 4,
  TYPE_FIELD = 0x80000,
  TYPE_PENDULUM = 0x1000000;
// CSS classes: the card being dragged (fades in the hand) and the zone it was dropped on.
const SOURCE = 'hand-drag-source',
  DEST = 'hand-drag-dest';
// Zone sequences: Monster Zones and Spell/Trap Zones 0-4; sequence 5 of the Spell/Trap row is the Field Zone, and the
// Pendulum Zones are the outer Spell/Trap Zones 0 and 4.
const MAIN_ZONE_COUNT = 5;
const FIELD_ZONE_SEQUENCE = 5;
const LEFT_PENDULUM_SEQUENCE = 0;
const RIGHT_PENDULUM_SEQUENCE = 4;
const TRIBUTE_LEVEL = 5; // Level 5 and up may Tribute, so it can go onto an occupied Monster Zone
// The hand's drop area reaches this far past the hand's own rect (px): left and right, and above it.
const HAND_BOX_SIDE_PX = 8;
const HAND_BOX_TOP_PX = 24;
const SLIDE_HOME_MS = 220; // as long as the hand's CSS slide
const ZONE_PULL = 0.35; // share of the way to a hovered zone's centre the card is pulled each frame
const TILT_EASE = 0.3; // share of the gap between tilt and lean closed each frame
const LEAN_DECAY = 0.8; // lean kept per frame once the finger stops
const TILT_REST = 0.15; // degrees: below this tilt and lean, painting stops
const MIN_MOVE_MS = 8; // the shortest time between moves the lean speed is measured over
const LEAN_PER_SPEED = 7; // degrees of lean per px/ms of sideways speed
const MAX_LEAN = 9; // degrees
const FLY_BACK_MS = 200;
const FLY_BACK_TIMEOUT_MS = 420; // finishes the fly-back when a hidden page paused the animation
const SETTLE_MS = 140;
const SETTLE_EASING = 'cubic-bezier(.2,.8,.3,1)';
const HELD_TIMEOUT_MS = 15000; // the safety net for a play that never comes (keepAlive)
const SUPPRESS_CLICK_MS = 400; // the click after a drag's pointerup is swallowed this long
// The installed drag controller (one per page).
let instance = null;
// Drops every drag, waiting card, the hand order and leftover classes. Safe before the drag is installed.
export function resetHandDrag() {
  instance?.reset();
}

// The hand actions that put the card itself on the field: Summons, Sets, and a Spell's activation.
// `I` is the engine's action ids (SELECT_SUMMON ...) and `type` the card's type flags.
export function fieldChoices(choices, type, { I }) {
  return choices.filter(choice => {
    const action = choice.response?.action;
    return (
      action === I.SELECT_SUMMON ||
      action === I.SELECT_SPECIAL_SUMMON ||
      action === I.SELECT_MONSTER_SET ||
      action === I.SELECT_SPELL_SET ||
      (action === I.SELECT_ACTIVATE && !!(type & TYPE_SPELL))
    );
  });
}

// The action a drop plays without asking, or null when the player chooses from the action buttons.
export function dropChoice(choices, type, { I }) {
  const field = fieldChoices(choices, type, { I });
  if (type & TYPE_TRAP) {
    const set = field.find(choice => choice.response.action === I.SELECT_SPELL_SET);
    if (set) return set;
  }
  if (field.length === 1) return field[0];
  if (!field.length && choices.length === 1) return choices[0];
  return null;
}

// The zones a card could go to, for the highlight. zones: [{location,sequence,empty}]; info: {type,level}.
// A Level 5+ monster may tribute, so occupied Monster Zones count for it too.
export function legalZones(zones, { type = 0, level = 0 } = {}, { L }) {
  return zones.filter(zone => {
    if (zone.location === L.MZONE)
      return zone.sequence < MAIN_ZONE_COUNT && !!(type & TYPE_MONSTER) && (zone.empty || level >= TRIBUTE_LEVEL);
    if (zone.location !== L.SZONE || !zone.empty) return false;
    if (type & TYPE_FIELD) return zone.sequence === FIELD_ZONE_SEQUENCE;
    if (type & (TYPE_SPELL | TYPE_TRAP)) return zone.sequence < MAIN_ZONE_COUNT;
    return (
      !!(type & TYPE_PENDULUM) &&
      (zone.sequence === LEFT_PENDULUM_SEQUENCE || zone.sequence === RIGHT_PENDULUM_SEQUENCE)
    );
  });
}

// The place response the drop answers, or null. prompt: the pending prompt; drop: {location, sequence, x, y}; choices: the
// prompt's choices (engine.choices(prompt)); rectOf(place) gives a zone's window rect for the nearest-zone fallback.
export function dropPlace(prompt, drop, choices, { M, rectOf }) {
  if (!drop || !prompt || prompt.player !== 0 || prompt.type !== M.SELECT_PLACE || (prompt.count || 1) !== 1)
    return null;
  const mine = choices
    .map(choice => ({ response: choice.response, p: choice.response?.places?.[0] }))
    .filter(place => place.p && place.p.player === 0);
  const exact = mine.find(place => place.p.location === drop.location && place.p.sequence === drop.sequence);
  if (exact) return exact.response;
  if (!rectOf || !Number.isFinite(drop.x)) return null;
  let best = null,
    bestDistance = Infinity;
  for (const place of mine) {
    const rect = rectOf(place.p);
    if (!rect) continue;
    const point = centre(rect),
      distance = Math.hypot(point.x - drop.x, point.y - drop.y);
    if (distance < bestDistance) {
      best = place;
      bestDistance = distance;
    }
  }
  return best?.response || null;
}

// Hand order. codes: the hand's card codes in engine order; preferred: the codes in the order the player arranged them.
// Returns engine indices in display order: preferred cards first (each code takes the leftmost unused copy), then the
// rest (new draws) in engine order.
export function handOrder(codes, preferred) {
  const left = codes.map((code, index) => ({ code: String(code), index })),
    shown = [];
  for (const code of preferred || []) {
    const position = left.findIndex(card => card.code === String(code));
    if (position >= 0) shown.push(left.splice(position, 1)[0].index);
  }
  return [...shown, ...left.map(card => card.index)];
}
// Where a card from slot `from` would go among `slots` (the hand cards' centre x, left to right) when let go at x.
export function insertIndex(slots, from, x) {
  let index = 0;
  slots.forEach((slotX, slot) => {
    if (slot !== from && slotX < x) index++;
  });
  return index;
}
// The slot card `slot` moves to while the card from `from` is shown at `to`.
export function shiftedSlot(slot, from, to) {
  if (slot === from) return to;
  if (from < to && slot > from && slot <= to) return slot - 1;
  if (to < from && slot >= to && slot < from) return slot + 1;
  return slot;
}

// api: {M,L,I,root(), owner() (the duel the hand order belongs to), idle() (a duel is on screen with no window over it),
// active() (the player may act now), pending(), actionsFor(seq,code) -> choices, cardInfo(code) -> {type,level},
// play(choice,seq,code), showActions(el,seq,code,x,y) -> the action pop, choices(m), onStart()}
// Installs the pointer handlers on the duel screen and returns nothing; the controller is kept in `instance`.
export function installHandDrag(api) {
  let press = null,
    drag = null,
    drop = null,
    held = null,
    suppressClick = 0,
    sweepFrame = 0,
    settleTimer = 0,
    order = null;
  const doc = document;
  // Zone element of the local player (controller 0). Sequence 5 in the Spell/Trap row is the Field Zone.
  const zoneEl = (location, sequence) => api.root().querySelector(`.zone[data-zone="0,${location},${sequence}"]`);
  const handEl = () => api.root().querySelector('.duel .hand');
  // The hand's card buttons (direct children with data-hand).
  const handCards = hand => (hand ? [...hand.querySelectorAll(':scope>[data-hand]')] : []);
  // True while the pressed card can still be played: the player may act, its prompt is still open and it has actions.
  const playable = pressed =>
    api.active() &&
    api.pending() === pressed.prompt &&
    pressed.el.isConnected &&
    api.actionsFor(pressed.seq, pressed.code).length > 0;

  // Shows the hand in the player's order (CSS order on each card; DOM and engine order stay). Every duel render, and
  // after a reorder. A hand never rearranged keeps the plain DOM order and no inline style.
  function applyOrder() {
    const hand = handEl(),
      cards = handCards(hand);
    if (order && order.owner !== api.owner()) order = null;
    if (!order) {
      if (hand?.classList.contains('hand-ordered')) {
        hand.classList.remove('hand-ordered');
        for (const cardEl of cards) {
          cardEl.style.order = '';
          cardEl.classList.remove('hand-first');
        }
      }
      return;
    }
    const shown = handOrder(
      cards.map(cardEl => cardEl.dataset.code),
      order.codes
    ).map(index => cards[index]);
    shown.forEach((cardEl, position) => {
      const orderText = String(position);
      if (cardEl.style.order !== orderText) cardEl.style.order = orderText;
      cardEl.classList.toggle('hand-first', position === 0);
    });
    hand?.classList.add('hand-ordered');
    order.codes = shown.map(cardEl => cardEl.dataset.code);
  }

  // The hand row at the start of a drag, left to right as shown: elements, their codes and slot centres.
  function readRow(source) {
    const hand = handEl();
    if (!hand || !hand.contains(source)) return null;
    const cards = handCards(hand)
      .map(cardEl => ({ el: cardEl, code: cardEl.dataset.code, rect: cardEl.getBoundingClientRect() }))
      .sort((a, b) => a.rect.left - b.rect.left);
    const from = cards.findIndex(entry => entry.el === source);
    if (from < 0) return null;
    const handRect = hand.getBoundingClientRect();
    return {
      hand,
      cards,
      from,
      to: from,
      slots: cards.map(entry => centre(entry.rect).x),
      box: {
        left: handRect.left - HAND_BOX_SIDE_PX,
        right: handRect.right + HAND_BOX_SIDE_PX,
        top: handRect.top - HAND_BOX_TOP_PX,
        bottom: Infinity
      }
    };
  }
  // True while the row measured at the start still matches the hand in the DOM (no redraw changed it mid-drag).
  const rowValid = row =>
    !!row &&
    row.cards.every(entry => entry.el.isConnected && entry.el.dataset.code === entry.code) &&
    handCards(row.hand).length === row.cards.length;
  // Slides the hand so the dragged card's ghost sits at slot `to` and the others close up around it.
  function shiftRow(row, to, zoom) {
    row.to = to;
    row.cards.forEach((entry, slot) => {
      const offset = (row.slots[shiftedSlot(slot, row.from, to)] - row.slots[slot]) / zoom;
      entry.el.style.transform = slot === row.from || offset ? `translateX(${offset}px)` : '';
    });
  }
  // Puts the shifted hand cards back; with `animate` they slide home (hand-reordering stays on for SLIDE_HOME_MS).
  function unshiftRow(row, animate) {
    if (!row) return;
    clearTimeout(settleTimer);
    if (!animate) row.hand.classList.remove('hand-reordering');
    for (const entry of row.cards) entry.el.style.transform = '';
    if (animate) settleTimer = setTimeout(() => row.hand.classList.remove('hand-reordering'), SLIDE_HOME_MS);
  }

  // Starts a drag from a press: marks the legal zones, puts a floating copy of the card on <body> and lifts it.
  function begin(pressed, e) {
    finishHeld(true);
    const root = api.root(),
      zones = [...root.querySelectorAll('.zone[data-zone^="0,"]')].map(zoneEl => {
        const [, location, sequence] = zoneEl.dataset.zone.split(',').map(Number);
        return {
          el: zoneEl,
          location,
          sequence,
          empty: zoneEl.classList.contains('empty'),
          rect: zoneEl.getBoundingClientRect()
        };
      });
    const live = zones.length > 0 && playable(pressed);
    const field = zones.reduce(
      (bounds, zone) => ({
        left: Math.min(bounds.left, zone.rect.left),
        top: Math.min(bounds.top, zone.rect.top),
        right: Math.max(bounds.right, zone.rect.right),
        bottom: Math.max(bounds.bottom, zone.rect.bottom)
      }),
      { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    );
    const legal = live ? legalZones(zones, api.cardInfo(pressed.code), api) : [];
    for (const zone of legal) zone.el.classList.add('hand-drag-legal');
    const img = pressed.el.querySelector('img'),
      pickedRect = (img || pressed.el).getBoundingClientRect(),
      card = doc.createElement('div');
    card.className = 'attack-drag-card hand-drag-card';
    card.setAttribute('aria-hidden', 'true');
    // Hit tests stay in window pixels (rects and the pointer); only style values are divided by the UI Scale zoom (ui-zoom.js).
    const zoom = pageZoom();
    Object.assign(card.style, {
      left: pickedRect.left / zoom + 'px',
      top: pickedRect.top / zoom + 'px',
      width: pickedRect.width / zoom + 'px',
      height: pickedRect.height / zoom + 'px'
    });
    if (img) {
      const copy = doc.createElement('img');
      copy.src = img.currentSrc || img.src;
      copy.alt = '';
      copy.draggable = false;
      card.append(copy);
    }
    doc.body.append(card);
    pressed.el.classList.add(SOURCE);
    const row = readRow(pressed.el);
    if (row) {
      clearTimeout(settleTimer);
      row.hand.classList.add('hand-reordering');
      shiftRow(row, row.from, zoom);
    }
    drag = {
      ...pressed,
      live,
      legal,
      field,
      card,
      row,
      rect: pickedRect,
      z: zoom,
      over: null,
      onField: false,
      inHand: false,
      raf: 0,
      x: e.clientX,
      y: e.clientY,
      t: e.timeStamp,
      tilt: 0,
      lean: 0,
      px: 0,
      py: 0
    };
    if (live) api.onStart?.();
    // The lift eases in from the next frame (a CSS transition on the picture).
    requestAnimationFrame(() => {
      if (drag?.card === card) card.classList.add('lifted');
    });
    move(e);
  }
  // Per frame: the card follows the finger (pulled towards a zone it hovers), leaning with the drag's speed.
  function paint() {
    if (!drag) return;
    drag.raf = 0;
    const dragged = drag;
    let x = dragged.x,
      y = dragged.y;
    if (dragged.over) {
      const zoneCentre = centre(dragged.over.rect);
      x += (zoneCentre.x - x) * ZONE_PULL;
      y += (zoneCentre.y - y) * ZONE_PULL;
    }
    dragged.tilt += (dragged.lean - dragged.tilt) * TILT_EASE;
    dragged.lean *= LEAN_DECAY;
    dragged.card.style.transform = `translate3d(${(x - dragged.sx) / dragged.z}px,${(y - dragged.sy) / dragged.z}px,0) rotate(${dragged.tilt.toFixed(2)}deg)`;
    if (Math.abs(dragged.tilt) > TILT_REST || Math.abs(dragged.lean) > TILT_REST)
      dragged.raf = requestAnimationFrame(paint);
  }
  // Pointer move while dragging: the lean from the drag's speed, and the zone or hand slot under the finger.
  function move(e) {
    const dragged = drag,
      elapsed = Math.max(MIN_MOVE_MS, (e.timeStamp || 0) - dragged.t);
    if (!reduced()) dragged.lean = clamp(((e.clientX - dragged.x) / elapsed) * LEAN_PER_SPEED, -MAX_LEAN, MAX_LEAN);
    dragged.x = e.clientX;
    dragged.y = e.clientY;
    dragged.t = e.timeStamp || 0;
    // A card with nothing to do only follows the finger on the field: no zone or ring suggests it could be played.
    const onField = inside(dragged.field, dragged.x, dragged.y);
    const over =
      dragged.live && onField ? dragged.legal.find(zone => inside(zone.rect, dragged.x, dragged.y)) || null : null;
    if (over !== dragged.over) {
      dragged.over?.el.classList.remove('hand-drag-over');
      over?.el.classList.add('hand-drag-over');
      dragged.over = over;
      if (over) {
        const scale = Math.min(over.rect.width / dragged.rect.width, over.rect.height / dragged.rect.height, 1);
        dragged.card.style.setProperty('--zone-scale', scale.toFixed(3));
        dragged.lean = 0;
      }
      dragged.card.classList.toggle('over-zone', !!over);
    }
    const ready = dragged.live && onField;
    if (ready !== dragged.onField) {
      dragged.card.classList.toggle('on-target', ready);
      dragged.onField = ready;
    }
    dragged.card.classList.toggle('no-play', !dragged.live && onField);
    // Along the hand: open a gap where the card would go; anywhere else the hand closes back up.
    const row = dragged.row && !dragged.row.stale ? dragged.row : null,
      inHand = !!row && !onField && inside(row.box, dragged.x, dragged.y);
    if (row) {
      const to = inHand ? insertIndex(row.slots, row.from, dragged.x) : row.from;
      if (to !== row.to) shiftRow(row, to, dragged.z);
    }
    dragged.inHand = inHand;
    if (!dragged.raf) dragged.raf = requestAnimationFrame(paint);
  }
  // Ends the drag itself; the card copy is handed to the caller (held or flown back), never left behind.
  function cleanup() {
    if (drag) {
      cancelAnimationFrame(drag.raf);
      for (const zone of drag.legal) zone.el.classList.remove('hand-drag-legal');
      drag.over?.el.classList.remove('hand-drag-over');
      clearZones();
    }
    drag = null;
    press = null;
  }
  // Zones are reused across renders too, so the highlight classes are also swept by name.
  function clearZones() {
    for (const zoneEl of api.root().querySelectorAll('.hand-drag-legal,.hand-drag-over'))
      zoneEl.classList.remove('hand-drag-legal', 'hand-drag-over');
  }
  // The copy glides to (dx, dy) from where it was picked up (0, 0: its own slot) and settles to its hand size; then the
  // hand card shows again. Transforms only; a timer finishes it too, as a hidden page pauses animations.
  function flyBack(card, source, dx = 0, dy = 0, zoom = 1) {
    let timer = 0;
    const done = () => {
      clearTimeout(timer);
      card.remove();
      source?.classList.remove(SOURCE);
    };
    card.classList.remove('lifted', 'over-zone', 'on-target', 'no-play', 'waiting');
    if (!card.isConnected || reduced()) return done();
    const animation = card.animate(
      [{ transform: card.style.transform || 'none' }, { transform: `translate3d(${dx / zoom}px,${dy / zoom}px,0)` }],
      { duration: FLY_BACK_MS, easing: SETTLE_EASING }
    );
    animation.finished.catch(() => {}).finally(done);
    timer = setTimeout(done, FLY_BACK_TIMEOUT_MS);
  }
  // Ends a drag with no play: the copy goes and the hand card shows again.
  function cancel() {
    const dragged = drag;
    cleanup();
    if (dragged) {
      unshiftRow(dragged.row, false);
      dragged.card.remove();
      dragged.el.classList.remove(SOURCE);
    }
  }
  // Puts the copy on the zone it was dropped on (the picture already has the zone's size), upright.
  function settle(dragged, over) {
    if (!over) return;
    const zoneCentre = centre(over.rect),
      base = centre(dragged.rect);
    const to = `translate3d(${(zoneCentre.x - base.x) / dragged.z}px,${(zoneCentre.y - base.y) / dragged.z}px,0)`,
      from = dragged.card.style.transform || 'none';
    dragged.card.style.transform = to;
    if (!reduced())
      dragged.card.animate([{ transform: from }, { transform: to }], { duration: SETTLE_MS, easing: SETTLE_EASING });
  }
  // held: the dropped card while its play is open. chosen once an action is picked; its copy then waits for landing().
  // A held card that landed keeps its hand fade until the next render redraws the hand (the sweep then takes it off).
  function finishHeld(back) {
    const waiting = held;
    if (!waiting) return;
    held = null;
    waiting.watch?.disconnect();
    clearTimeout(waiting.timer);
    waiting.zone?.el?.classList.remove(DEST);
    if (back) flyBack(waiting.card, waiting.el, 0, 0, waiting.z);
    else waiting.card.remove();
  }
  // Keeps the dropped copy on its zone (or the drop point) while the card's play is open.
  function hold(dragged, over) {
    held = {
      card: dragged.card,
      el: dragged.el,
      seq: dragged.seq,
      code: dragged.code,
      prompt: dragged.prompt,
      z: dragged.z,
      zone: over ? { location: over.location, sequence: over.sequence, el: over.el } : null,
      chosen: false,
      pop: null,
      watch: null,
      timer: 0
    };
    over?.el.classList.add(DEST);
    dragged.card.classList.remove('on-target');
    settle(dragged, over);
  }
  // The drop's zone answer and the waiting copy wait as long as the buttons are up; the clock starts with the choice, and
  // each further question on the way (tributes, a target) restarts it. It is only a safety net for a play that never comes.
  function keepAlive() {
    if (!held) return;
    clearTimeout(held.timer);
    held.timer = setTimeout(() => finishHeld(true), HELD_TIMEOUT_MS);
    if (drop) drop.until = performance.now() + HELD_TIMEOUT_MS;
  }
  // An action was picked for the held card: it now waits for the play, and the timeout restarts.
  function choose() {
    if (!held) return;
    held.chosen = true;
    keepAlive();
  }
  // Letting go along the hand moves the card there: the gap it opened becomes its place, with no jump (the shifted
  // positions are the new layout) and the copy lands in it.
  function reorder(dragged) {
    const row = dragged.row,
      to = row.to,
      list = row.cards.map(entry => entry.el);
    list.splice(to, 0, list.splice(row.from, 1)[0]);
    order = { owner: api.owner(), codes: list.map(cardEl => cardEl.dataset.code) };
    unshiftRow(row, false);
    applyOrder();
    const landRect = (dragged.el.querySelector('img') || dragged.el).getBoundingClientRect();
    flyBack(dragged.card, dragged.el, landRect.left - dragged.rect.left, landRect.top - dragged.rect.top, dragged.z);
  }
  // Pointer up: within the hand it reorders; on the field it plays the card's one fitting action, or shows its action
  // buttons above the zone; otherwise the copy flies back.
  function release(e) {
    const dragged = drag;
    move(e);
    const onField = dragged.onField,
      over = dragged.over,
      row = dragged.row;
    cleanup();
    if (dragged.inHand && row && !row.stale && rowValid(row)) {
      if (row.to !== row.from) return reorder(dragged);
      unshiftRow(row, true);
      return flyBack(dragged.card, dragged.el, 0, 0, dragged.z);
    }
    unshiftRow(row, true);
    const choices = dragged.live && onField && playable(dragged) ? api.actionsFor(dragged.seq, dragged.code) : [];
    if (!choices.length) return flyBack(dragged.card, dragged.el, 0, 0, dragged.z);
    drop = {
      location: over?.location,
      sequence: over?.sequence,
      x: dragged.x,
      y: dragged.y,
      until: Infinity,
      prompt: dragged.prompt
    };
    hold(dragged, over);
    const choice = dropChoice(choices, api.cardInfo(dragged.code).type || 0, api);
    if (choice) {
      choose();
      api.play(choice, dragged.seq, dragged.code);
      return;
    }
    // The buttons sit above the zone (or the drop point); the card waits under them.
    const anchor = over
      ? { x: centre(over.rect).x, y: over.rect.top }
      : { x: dragged.x, y: dragged.y - dragged.rect.height / 2 };
    const pop = api.showActions(dragged.el, dragged.seq, dragged.code, anchor.x, anchor.y);
    if (!pop?.isConnected) {
      drop = null;
      return finishHeld(true);
    }
    held.pop = pop;
    // Activate that opens the effect chooser is not a choice yet: the card goes back and the chooser's pick plays it.
    pop.addEventListener(
      'click',
      ev => {
        if (ev.target.closest?.('button[data-act]:not([data-effect-chooser])')) choose();
      },
      true
    );
    // The pop is a direct child of <body>; watching only that list, and only while it is up, costs nothing otherwise.
    held.watch = new MutationObserver(() => {
      if (!held || held.pop?.isConnected) return;
      held.watch.disconnect();
      held.watch = null;
      if (!held.chosen) {
        drop = null;
        finishHeld(true);
      }
    });
    held.watch.observe(doc.body, { childList: true });
  }
  // After a duel render (before it is painted): the hand order is put back on the reused elements; a hand element that
  // now shows another card (or whose card is no longer dragged or waiting) loses its fade; a drag whose hand changed under
  // it stops sliding the hand.
  function sweep() {
    sweepFrame = 0;
    if (drag?.row && !drag.row.stale && !rowValid(drag.row)) {
      unshiftRow(drag.row, false);
      drag.row.stale = true;
    }
    applyOrder();
    for (const cardEl of doc.querySelectorAll('.' + SOURCE)) {
      const owner = drag?.el === cardEl ? drag : held?.el === cardEl ? held : null;
      if (!owner || cardEl.dataset.code !== String(owner.code)) cardEl.classList.remove(SOURCE);
    }
  }
  doc.addEventListener(
    'pointerdown',
    e => {
      if (drag || press || !e.isTrusted || e.button !== 0 || !e.isPrimary) return;
      const cardEl = e.target.closest?.('.duel .hand [data-hand]');
      if (!cardEl || !api.idle()) return;
      const seq = Number(cardEl.dataset.hand),
        code = Number(cardEl.dataset.code);
      if (!Number.isInteger(seq)) return;
      press = { id: e.pointerId, el: cardEl, seq, code, sx: e.clientX, sy: e.clientY, prompt: api.pending() };
    },
    true
  );
  doc.addEventListener(
    'pointermove',
    e => {
      if (!press || e.pointerId !== press.id) return;
      if (drag) return move(e);
      if (Math.hypot(e.clientX - press.sx, e.clientY - press.sy) < DRAG_START_PX) return;
      // The hand never scrolls (its cards shrink to fit), so a drag may start in any direction.
      if (!api.idle() || !press.el.isConnected) {
        press = null;
        return;
      }
      begin(press, e);
    },
    { passive: true }
  );
  doc.addEventListener(
    'pointerup',
    e => {
      if (!press || e.pointerId !== press.id) return;
      if (!drag) {
        press = null;
        return;
      }
      suppressClick = performance.now() + SUPPRESS_CLICK_MS;
      release(e);
    },
    true
  );
  doc.addEventListener(
    'pointercancel',
    e => {
      if (press && e.pointerId === press.id) cancel();
    },
    true
  );
  window.addEventListener('blur', () => cancel());
  doc.addEventListener(
    'click',
    e => {
      if (performance.now() < suppressClick) {
        suppressClick = 0;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );
  doc.addEventListener(
    'dragstart',
    e => {
      if (drag || e.target.closest?.('.duel .hand [data-hand]')) e.preventDefault();
    },
    true
  );
  instance = {
    // The response for a "choose a zone" prompt that the last drop answers, once; null otherwise.
    placeFor(prompt) {
      if (!drop || !prompt) return null;
      // The Main Phase prompt the card was dropped in stays open while its action buttons are up; a new one ends the play.
      if (performance.now() > drop.until || (prompt.type === api.M.SELECT_IDLECMD && prompt !== drop.prompt)) {
        drop = null;
        return null;
      }
      if (prompt.type !== api.M.SELECT_PLACE) return null;
      const rectOf = place => zoneEl(place.location, place.sequence)?.getBoundingClientRect() || null;
      const response = dropPlace(prompt, drop, api.choices(prompt), { M: api.M, rectOf });
      drop = null;
      return response;
    },
    // Called by the move cue. When the held card leaves the hand: {el, same}. same: it lands on the zone it waits on, so
    // the cue shows it there at once with no flight; otherwise the flight starts from the card's picture (its real size).
    // done() removes the copy.
    landing(cue) {
      const waiting = held;
      if (
        !waiting?.chosen ||
        cue?.from?.controller !== 0 ||
        cue.from.location !== api.L.HAND ||
        cue.from.sequence !== waiting.seq
      )
        return null;
      const same =
        !!waiting.zone &&
        cue.to?.controller === 0 &&
        cue.to.location === waiting.zone.location &&
        cue.to.sequence === waiting.zone.sequence;
      return {
        el: waiting.card.querySelector('img') || waiting.card,
        same,
        done: () => {
          if (held === waiting) finishHeld(false);
        }
      };
    },
    // Each duel render: schedules the sweep; a play that ended with the card still in hand (tributes cancelled) sends it
    // back; while the duel asks something else on the way (tributes, a target), the waiting copy fades.
    afterRender() {
      if (!sweepFrame) sweepFrame = requestAnimationFrame(sweep);
      const waiting = held;
      if (!waiting?.chosen) return;
      const prompt = api.pending();
      if (!prompt || prompt === waiting.prompt) return;
      if (prompt.player === 0 && prompt.type === api.M.SELECT_IDLECMD) return finishHeld(true);
      if (prompt !== waiting.asked) {
        waiting.asked = prompt;
        keepAlive();
      }
      waiting.card.classList.toggle('waiting', prompt.type !== api.M.SELECT_PLACE);
    },
    reset() {
      const dragged = drag;
      cleanup();
      if (dragged) {
        unshiftRow(dragged.row, false);
        dragged.card.remove();
      }
      const waiting = held;
      held = null;
      if (waiting) {
        waiting.watch?.disconnect();
        clearTimeout(waiting.timer);
        waiting.card.remove();
      }
      drop = null;
      order = null;
      cancelAnimationFrame(sweepFrame);
      sweepFrame = 0;
      clearTimeout(settleTimer);
      for (const element of doc.querySelectorAll('.hand-drag-card')) element.remove();
      for (const element of doc.querySelectorAll(`.${SOURCE},.${DEST},.hand-drag-legal,.hand-drag-over,.hand-first`))
        element.classList.remove(SOURCE, DEST, 'hand-drag-legal', 'hand-drag-over', 'hand-first');
      for (const element of doc.querySelectorAll('.hand-ordered,.hand-reordering')) {
        element.classList.remove('hand-ordered', 'hand-reordering');
        for (const cardEl of handCards(element)) {
          cardEl.style.order = '';
          cardEl.style.transform = '';
        }
      }
    },
    cancel() {
      instance.reset();
    },
    get dragging() {
      return !!drag;
    }
  };
  return instance;
}
