// Controller play through the Gamepad API (2026-11-05). Nothing polls until a pad connects; the rAF loop stops
// when the last one leaves. Every button replays an input the game already handles (click, hover, long press,
// right click), so no screen needs controller-specific code.
// Button order is the standard (XInput) layout: 0 A/Cross, 1 B/Circle, 2 X/Square, 3 Y/Triangle, 4 LB, 5 RB, 8 Back/Share, 9 Start/Options.
// Imported by mobile.js (installGamepad, padKind) and tested by test_gamepad_nav.mjs, test_gamepad_settle.mjs and others.
// The selection is a fake "hover": setFocus moves a .pad-cursor element and fires the pointer events a mouse would.
// Standard-layout button indexes (UP..RIGHT are the D-pad). The B button is BTN_B because B is used elsewhere as a name.
const A = 0,
  BTN_B = 1,
  X = 2,
  Y = 3,
  LB = 4,
  RB = 5,
  LT = 6,
  RT = 7,
  SELECT = 8,
  START = 9,
  UP = 12,
  DOWN = 13,
  LEFT = 14,
  RIGHT = 15;
// Sony pads on a non-standard mapping (DirectInput order): Square, Cross, Circle, Triangle, L1, R1, L2, R2, Share, Options.
const SONY = /054c|sony|dualshock|dualsense|wireless controller/i;
// Index in the raw Sony button array for each standard button, same order as the standard layout.
const SONY_ORDER = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11];
// CSS selector of everything the selection may land on: native controls plus the game's own data-* click targets.
const TARGETS =
  'button,a[href],input,select,textarea,summary,[role="button"],[data-do],[data-inspect],[data-pick],[data-shop-item],[data-zone],[data-hand],[data-preview],[data-pile],[data-reveal],[data-tag],[data-relic],[data-enemy-relic],[data-curse],[data-pack],[tabindex]:not([tabindex="-1"])';
// A stop of its own inside a larger one: the relic on an opponent's SHOP BOOST row. Since v0.2.56 the row is a target too
// (it opens the category's card list) and swallowed the relic, which the controller could no longer open (player report, 2026-12-10).
const NESTED = '.route-relic-chip';
// A tile drawn as a label around a hidden radio or checkbox (Cosmetics: Duel Looks, card sleeves) had no target at all.
const LABELS = 'label:has(input[type="radio"]),label:has(input[type="checkbox"])';
// Where a new window never starts: its Close button and the header's corner buttons.
const CORNER =
  '[data-do="close"],[data-do="title"],[data-do="settings"],.pack-close,.navigation-icon-button,header button';
// What a new view starts on when it has one: the front menu card, the selected or pressed item, an autofocus control.
const PREFERRED = '.menu-card[data-distance="0"],.selected,[aria-pressed="true"],[autofocus]';
// DEAD: stick dead zone (0-1). MENU_EVERY: ms between steps while the stick turns the main-menu carousel.
// REPEAT_DELAY / REPEAT_EVERY: D-pad auto-repeat start and rate (ms). HOLD_MS: how long X is held to count as a long press.
const MENU_EVERY = 260,
  DEAD = 0.5,
  REPEAT_DELAY = 320,
  REPEAT_EVERY = 110,
  HOLD_MS = 560;
// pointerId of the fake mouse (A, B, hover) and the fake touch (X's long press), so they never match a real pointer.
const FAKE_MOUSE_POINTER_ID = 7031;
const FAKE_TOUCH_POINTER_ID = 7032;
// Views each layer remembers the selection of.
const VIEWS_PER_LAYER = 12;
// Frames (about 6 s at 60 fps) a view's start spot is waited for while it is still hidden.
const LATE_HOME_FRAMES = 360;

// "Xbox Wireless Controller" matched the Sony test and showed PlayStation glyphs (found 2026-11-15).
const sony = id => SONY.test(id) && !/xbox|045e/i.test(id);
import { pageZoom } from './ui-zoom.js';
// "dualsense", "dualshock" or "xinput" from the pad's id string, for the right button pictures in the legend.
export function padKind(id = '') {
  return sony(id) ? (/0ce6|0df2|dualsense/i.test(id) ? 'dualsense' : 'dualshock') : 'xinput';
}

// Reads one pad into the standard layout: 16 booleans plus the left and right sticks.
// Some phones list built-in sensors (fingerprint readers and the like) as gamepads, and one with an axis or button stuck
// away from rest kept waking pad mode and pushing focus to the right edge, so a deck editor card looked hovered for good
// (player report, 2026-11-13). An input only counts once it has been seen at rest since the pad appeared.
// `rest` remembers per pad which inputs have been seen at rest (b: buttons, a: stick axes); returns `sample` with
// unsettled inputs zeroed.
export function settle(rest, key, sample) {
  let seen = rest.get(key);
  if (!seen) rest.set(key, (seen = { b: new Array(16).fill(false), a: [false, false, false, false] }));
  sample.pressed = sample.pressed.map((down, i) => {
    if (!down) seen.b[i] = true;
    return down && seen.b[i];
  });
  ['lx', 'ly', 'rx', 'ry'].forEach((axis, i) => {
    if (Math.abs(sample[axis]) <= DEAD) seen.a[i] = true;
    if (!seen.a[i]) sample[axis] = 0;
  });
  return sample;
}
// Pad -> {pressed: 16 booleans in standard order, lx, ly, rx, ry}. Pressed means the button is down or past half way.
export function readPad(pad) {
  const pressed = new Array(16).fill(false),
    buttons = pad.buttons,
    axes = pad.axes;
  const on = i => !!buttons[i] && (buttons[i].pressed || buttons[i].value > 0.5);
  if (pad.mapping === 'standard' || !sony(pad.id)) {
    for (let i = 0; i < 16; i++) pressed[i] = on(i);
  } else {
    SONY_ORDER.forEach((raw, i) => {
      pressed[i] = on(raw);
    });
    // The D-pad is a hat axis (usually 9): -1 up, then clockwise in steps of 2/7; above 1 is neutral.
    const hat = axes.length > 9 ? axes[9] : null;
    if (hat !== null && hat >= -1.05 && hat <= 1.05) {
      const step = Math.round((hat + 1) * 3.5) % 8;
      pressed[UP] = step === 0 || step === 1 || step === 7;
      pressed[RIGHT] = step >= 1 && step <= 3;
      pressed[DOWN] = step >= 3 && step <= 5;
      pressed[LEFT] = step >= 5 && step <= 7;
    } else for (let i = 12; i < 16; i++) pressed[i] = on(i);
  }
  return {
    pressed,
    lx: axes[0] || 0,
    ly: axes[1] || 0,
    rx: axes[2] || 0,
    ry: (pad.mapping === 'standard' ? axes[3] : (axes[5] ?? axes[3])) || 0
  };
}

// Whether the selection may land on this element: enabled, on screen and taking pointer events.
// Hidden-from-screen-reader hit areas with an action (the shopkeeper's) still count.
const visible = el => {
  if (el.disabled || el.closest('[inert]') || (!el.dataset.do && el.closest('[aria-hidden="true"]'))) return false;
  const rect = el.getBoundingClientRect();
  return (
    rect.width > 2 &&
    rect.height > 2 &&
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    getComputedStyle(el).pointerEvents !== 'none'
  );
};
// Centre point of a rectangle.
const center = rect => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
// A text that identifies a control across re-renders (its tag, data-* attributes, or its start of text) so the
// selection can find "the same" control after the screen is rebuilt.
const signature = el =>
  el.tagName +
  [...el.attributes]
    .filter(attribute => attribute.name.startsWith('data-') && attribute.name !== 'data-pad-focus')
    .map(attribute => attribute.name + '=' + attribute.value)
    .join('|') +
  (el.dataset && Object.keys(el.dataset).length ? '' : '#' + (el.textContent || '').trim().slice(0, 40));

// The active layer: the topmost open dialog, else the page (with any card action pop-up on top of it).
// Top-layer order follows showModal calls, not DOM order (an inspection opens over a pack dialog appended later).
const opened = new WeakMap();
let openSeq = 0;
if (typeof HTMLDialogElement !== 'undefined')
  for (const name of ['showModal', 'show']) {
    const original = HTMLDialogElement.prototype[name];
    HTMLDialogElement.prototype[name] = function (...args) {
      opened.set(this, ++openSeq);
      return original.apply(this, args);
    };
  }
// The open dialog that opened last, or null when none is open.
function layer() {
  let top = null,
    best = -1;
  for (const dialog of document.querySelectorAll('dialog[open]')) {
    const order = opened.get(dialog) || 0;
    if (order >= best) {
      best = order;
      top = dialog;
    }
  }
  return top;
}
// True when the element belongs to the active layer.
const inLayer = el => {
  const top = layer();
  return top ? top.contains(el) : !el.closest('dialog');
};
// A held control (the duel's "Press to start" coin/dice overlay) is the only target until it goes away.
// All visible controls the selection may move to in the active layer.
function candidates(held = null) {
  if (held) return visible(held) ? [held] : [];
  const top = layer(),
    scope = top || document.body;
  let found;
  try {
    found = scope.querySelectorAll(TARGETS + ',' + LABELS);
  } catch {
    found = scope.querySelectorAll(TARGETS);
  }
  const all = [...found].filter(
    el =>
      el !== scope &&
      !el.closest('.pad-cursor') &&
      (top || !el.closest('dialog')) &&
      (el.tagName !== 'LABEL' || hiddenInput(el))
  );
  // Outermost usable target wins (a card button holding its own image and badges is one stop);
  // a target inside one that ignores clicks (the shopkeeper's hit area) stands on its own.
  return outermost(all.filter(visible), scope);
}
// Keeps only the outermost controls, so a button that contains other targets counts as one stop (NESTED ones excepted).
export function outermost(shown, scope) {
  const set = new Set(shown);
  return shown.filter(el => {
    if (el.matches(NESTED)) return true;
    for (let ancestor = el.parentElement; ancestor && ancestor !== scope; ancestor = ancestor.parentElement)
      if (set.has(ancestor)) return false;
    return true;
  });
}

// A label is a target only while its own radio or checkbox can't be pointed at.
const hiddenInput = label => {
  const input = label.querySelector('input[type="radio"],input[type="checkbox"]');
  return !!input && !input.disabled && !visible(input);
};
// A target scrolled out of its list (or clipped by its panel) can't be seen. The nearest ancestor that clips (scrolls or
// hides overflow) below the page or dialog, or null; `cache`: parent -> its clipping ancestor.
function clipper(el, cache) {
  const parent = el.parentElement;
  if (!parent || parent === document.body || parent === document.documentElement || parent.tagName === 'DIALOG')
    return null;
  if (cache.has(parent)) return cache.get(parent);
  const style = getComputedStyle(parent),
    found = /auto|scroll|hidden|clip/.test(style.overflowX + ' ' + style.overflowY) ? parent : clipper(parent, cache);
  cache.set(parent, found);
  return found;
}
// The scroll container that hides this target (`rect` is its rectangle), or null when at least a sliver shows.
export function hiddenBy(el, rect, cache = new Map(), rectOf = clip => clip.getBoundingClientRect()) {
  for (let clip = clipper(el, cache); clip; clip = clipper(clip, cache)) {
    const clipRect = rectOf(clip);
    if (
      rect.right <= clipRect.left + 2 ||
      rect.left >= clipRect.right - 2 ||
      rect.bottom <= clipRect.top + 2 ||
      rect.top >= clipRect.bottom - 2
    )
      return clip;
  }
  return null;
}
// Picks the nearest target in a direction, weighting sideways drift so rows and columns stay straight.
// Distances run from the centre of the selection (they ran from its top left corner until 2026-12-10, so a wide
// control right below a small one lost to a narrower one further away). A target that overlaps the selection across
// the direction is "in line": its drift is how far the selection's centre lies outside its span, so a full-width row
// under a button counts as straight below. Anything else must lie inside a cone around the direction: at the end of
// a card row, Right used to leap to a corner button far above (deck editor, 2026-12-10). The caller looks without
// the cone (cone=Infinity) only when nothing else is left, so no control ends up out of reach.
export const CONE = 1;
// Returns the element of `list` ({el, r, kin}) to move to from rectangle `from`, in direction (dx, dy), or null.
// `kin` marks siblings of the current selection.
export function nearest(from, list, dx, dy, cone = CONE) {
  let best = null,
    bestScore = Infinity;
  const fromCenter = center(from);
  for (const { el, r, kin } of list) {
    const targetCenter = center(r),
      vx = targetCenter.x - fromCenter.x,
      vy = targetCenter.y - fromCenter.y,
      along = vx * dx + vy * dy;
    const overlap = dx
      ? Math.min(r.bottom, from.bottom) - Math.max(r.top, from.top)
      : Math.min(r.right, from.right) - Math.max(r.left, from.left);
    const edge = dx
      ? dx > 0
        ? r.left - from.right
        : from.left - r.right
      : dy > 0
        ? r.top - from.bottom
        : from.top - r.bottom;
    // A target lying mostly over the selection is not "next to" it, unless the two are siblings (kin): stacked packs and a
    // crowded hand overlap by more than half, and every other one was skipped. A stop inside the selection, or the one around it, is kin too.
    const stacked = kin && overlap > 0 && edge < 0;
    if (along <= 1 || (!stacked && edge < -Math.min(dx ? r.width : r.height, dx ? from.width : from.height) / 2))
      continue;
    const drift = Math.abs(vx * dy - vy * dx),
      side =
        overlap > 0
          ? Math.max(
              (dx ? r.top : r.left) - (dx ? fromCenter.y : fromCenter.x),
              (dx ? fromCenter.y : fromCenter.x) - (dx ? r.bottom : r.right),
              0
            )
          : drift;
    if (overlap <= 0 && side > along * cone) continue;
    // Stacked siblings come first (10000 beats any distance), in the order they are fanned out.
    const score =
      (stacked ? along - 10000 : Math.max(edge, 0)) + (overlap > 0 ? 0 : side * 2) + side * 0.3 + drift * 0.02;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}
// With nothing left or right of the selection, a row of siblings (a card grid, a list of tabs) carries on in reading
// order: Right at the end of a row goes to the start of the next one, Left at its start to the end of the row before.
// The sibling to continue to when the D-pad runs off the end of a row: dx +1 gives the next, -1 the previous.
export function rowWrap(el, list, dx) {
  if (!dx || !el) return null;
  const row = list.filter(item => item.parentElement === el.parentElement),
    index = row.indexOf(el);
  return index < 0 ? null : row[index + dx] || null;
}

// Starts controller support and returns stop(), which removes it again (stop.restart() starts polling again). Every option is a callback the host (mobile.js)
// supplies so this module needs no knowledge of the screens: enabled() whether the setting is on; screen() current
// screen name; phaseButton/options/chainStep duel helpers; shopButton(name) shop buttons buy|reroll|next|deck; carousel()
// the main-menu carousel; autoPress/cursorClass/cursorAnchor/jump/confirmJump/aButton/startButton/settingsButton/steer/snap
// per-screen overrides for where the selection starts or goes; toggleDetails (Y in the deck editor); legend(top, focus)
// the button hints to show; covers() panels that hide what lies under them; hold() a control that takes all input;
// screenBack/back/inspect handle B and X; home() the start spot of a view; tabs()/page() RB/LB and LT/RT.
export function installGamepad({
  screen = () => '',
  phaseButton = () => null,
  options = () => false,
  chainStep = () => {},
  shopButton = () => null,
  carousel = () => null,
  autoPress = () => false,
  cursorClass = () => '',
  cursorAnchor = () => null,
  jump = () => null,
  settingsButton = () => null,
  confirmJump = () => null,
  aButton = () => null,
  toggleDetails = () => false,
  legend = () => null,
  snap = () => null,
  confirm = () => null,
  steer = () => null,
  covers = () => [],
  startButton = () => null,
  hold = () => null,
  screenBack = () => {},
  inspect = () => false,
  back = () => false,
  enabled = () => true,
  home = () => null,
  tabs = () => false,
  page = () => false
} = {}) {
  if (!navigator.getGamepads) return () => {};
  const memory = new WeakMap();
  let menuCache = null,
    menuOff = false,
    picker = null,
    lateHome = null;
  let raf = 0,
    scroller = null,
    snapKey = null,
    snapIdle = true,
    lastPop = null,
    padType = 'xinput',
    legendBox = null,
    legendKey = '',
    cursorKind = '',
    menuMode = false,
    focus = null,
    lastSig = '',
    lastWhere = '',
    lastRect = null,
    cursor = null,
    prev = new Array(16).fill(false),
    heldDir = null,
    repeatAt = 0,
    active = false,
    frame = 0,
    holdTimer = 0;
  const rest = new Map();
  // hold(): a control that covers the page and takes every input until it goes away; an open dialog over it wins.
  // A coin toss waiting for its tap had the selection on the hand card under it, so A never started it (2026-12-07).
  const held = () => {
    const control = hold(),
      top = layer();
    return control?.isConnected && (!top || top.contains(control)) ? control : null;
  };
  // True when the element may be selected now: inside the held control if there is one, else in the active layer.
  const inScope = el => {
    const control = held();
    return control ? control === el || control.contains(el) : inLayer(el);
  };
  const pads = () => [...navigator.getGamepads()].filter(pad => pad?.connected);
  // The .pad-cursor element, created on first use and moved into the active layer.
  function ensureCursor() {
    if (!cursor) {
      cursor = document.createElement('div');
      cursor.className = 'pad-cursor';
      cursor.setAttribute('aria-hidden', 'true');
      cursor.innerHTML = '<i></i>';
    }
    // A modal dialog sits in the top layer, so the cursor must live inside it to stay visible.
    const host = layer() || document.body;
    if (cursor.parentElement !== host) host.append(cursor);
    return cursor;
  }
  // Moves the cursor over the selection (or hides it when there is none or the carousel has the input).
  function place() {
    if (!focus?.isConnected || !active || menuMode) {
      cursor?.classList.remove('on');
      return;
    }
    // The pointer can sit on a part of the selection (a save slot's portrait) rather than the whole control.
    const rect = (cursorAnchor(focus) || focus).getBoundingClientRect(),
      cursorEl = ensureCursor(),
      tip = cursorEl.firstChild,
      tall = tip.offsetHeight,
      wide = tip.offsetWidth;
    // A transformed dialog becomes the fixed cursor's containing block; measure where translate(0,0) lands.
    let origin = { left: 0, top: 0 };
    if (cursorEl.parentElement !== document.body) {
      cursorEl.style.transition = 'opacity 120ms';
      cursorEl.style.transform = 'none';
      origin = cursorEl.getBoundingClientRect();
    } else cursorEl.style.transition = '';
    if (rect.width) lastRect = rect;
    // Window pixels to style pixels: UI Scale zooms the page (ui-zoom.js). The frame sits 3 px outside the control.
    const zoom = pageZoom();
    cursorEl.style.transform = `translate(${Math.round((rect.left - origin.left) / zoom - 3)}px,${Math.round((rect.top - origin.top) / zoom - 3)}px)`;
    cursorEl.style.width = Math.round(rect.width / zoom + 6) + 'px';
    cursorEl.style.height = Math.round(rect.height / zoom + 6) + 'px';
    // Some targets (roster portraits) take the pointer further inside.
    const kind = cursorClass(focus) || '';
    if (kind !== cursorKind) {
      if (cursorKind) cursorEl.classList.remove(cursorKind);
      if (kind) cursorEl.classList.add(kind);
      cursorKind = kind;
    }
    // The pointer hangs below and right of its tip. At the bottom or right edge of the window it turns round to stay on screen.
    const inset = rect.width * 0.1 + 7 * zoom;
    cursorEl.classList.toggle(
      'pad-cursor-up',
      !kind && rect.bottom - 12 * zoom + tall * zoom > innerHeight && rect.top + 9 * zoom - tall * zoom >= 0
    );
    cursorEl.classList.toggle(
      'pad-cursor-left',
      !kind && rect.right - inset + wide * zoom > innerWidth && rect.left + inset - wide * zoom >= 0
    );
    cursorEl.classList.add('on');
  }
  // The legend names what each button does here, drawn with the connected pad's own glyphs (Kenney Input Prompts, CC0).
  // Start and Select differ between PS4 and PS5 pads; every other glyph is shared by both.
  function glyph(key) {
    const playStation = padType !== 'xinput',
      family =
        key === 'start' || key === 'select'
          ? padType === 'dualshock'
            ? 'ps4'
            : playStation
              ? 'ps'
              : 'xbox'
          : playStation
            ? 'ps'
            : 'xbox';
    return `<img src="assets/pad/${family}-${key}.svg" alt="">`;
  }
  // Draws the button legend for the current view, redrawing only when its contents change.
  function showLegend() {
    const top = layer(),
      entries = active
        ? top && top === picker
          ? [
              ['a', 'Select'],
              ['b', 'Close']
            ]
          : legend(top, focus?.isConnected ? focus : null)
        : null,
      host = top || document.body;
    const key = entries?.length
      ? screen() +
        '|' +
        padType +
        '|' +
        entries.map(([keys, label]) => [].concat(keys).join('+') + ':' + label).join('|')
      : '';
    if (key === legendKey && legendBox?.parentElement === host) return;
    legendKey = key;
    if (!key) {
      legendBox?.classList.remove('on');
      return;
    }
    if (!legendBox) {
      legendBox = document.createElement('div');
      legendBox.className = 'pad-legend';
      legendBox.setAttribute('aria-hidden', 'true');
    }
    legendBox.dataset.screen = screen();
    legendBox.innerHTML = entries
      .map(([keys, label]) => `<span>${[].concat(keys).map(glyph).join('')}${label}</span>`)
      .join('');
    if (legendBox.parentElement !== host) host.append(legendBox);
    legendBox.classList.add('on');
  }
  // Dispatches a synthetic pointer or mouse event at the element's centre (`init` overrides the defaults).
  const fire = (el, type, init = {}) => {
    const rect = el.getBoundingClientRect(),
      point = center(rect);
    const Ctor = type.startsWith('pointer') ? PointerEvent : MouseEvent;
    return el.dispatchEvent(
      new Ctor(type, {
        bubbles: !['mouseenter', 'mouseleave', 'pointerenter', 'pointerleave'].includes(type),
        cancelable: true,
        composed: true,
        view: window,
        clientX: point.x,
        clientY: point.y,
        pointerId: FAKE_MOUSE_POINTER_ID,
        pointerType: 'mouse',
        isPrimary: true,
        ...init
      })
    );
  };
  // Ends the fake hover on `el` (next: the element the pointer moves to, or null).
  function leave(el, next) {
    if (!el?.isConnected) return;
    fire(el, 'pointerout', { relatedTarget: next });
    fire(el, 'mouseout', { relatedTarget: next });
    fire(el, 'pointerleave', { relatedTarget: next });
    fire(el, 'mouseleave', { relatedTarget: next });
  }
  // Starts a fake hover on `el`, coming from `from`.
  const hover = (el, from = null) => {
    fire(el, 'pointerover', { relatedTarget: from });
    fire(el, 'mouseover', { relatedTarget: from });
    fire(el, 'pointerenter', { relatedTarget: from });
    fire(el, 'mouseenter', { relatedTarget: from });
  };
  // One view: the screen plus the open window and its title (the game's main window is one element whose contents change).
  const whereNow = () => {
    const top = layer();
    return (
      screen() + '|' + (top ? top.className + '|' + (top.querySelector('.modal-head h2')?.textContent || '') : 'page')
    );
  };
  // Each layer remembers the selection of its last few views, so closing a window (or going back from a card to the list
  // it was opened from) returns to the control that opened it, and coming back to a screen returns to where you were.
  function remember(owner, where, entry) {
    let views = memory.get(owner);
    if (!views) memory.set(owner, (views = new Map()));
    views.delete(where);
    views.set(where, entry);
    if (views.size > VIEWS_PER_LAYER) views.delete(views.keys().next().value);
  }
  // Moves the selection to `el` (null clears it): leaves the old one, remembers it for this view, scrolls it into view
  // unless scroll is false, and hovers it.
  function setFocus(el, { scroll = true } = {}) {
    if (el === focus) {
      place();
      return;
    }
    const old = focus;
    old?.removeAttribute('data-pad-focus');
    leave(old, el);
    focus = el;
    if (!el) {
      place();
      return;
    }
    lastSig = signature(el);
    lastWhere = whereNow();
    el.setAttribute('data-pad-focus', '');
    const owner = layer();
    if (owner ? owner.contains(el) : !el.closest('.action-pop'))
      remember(owner || document, lastWhere, { sig: lastSig, rect: el.getBoundingClientRect() });
    // Scrolling closes hover tooltips, so a selection that scrolled into view is hovered again once it settles.
    if (scroll) {
      const y = el.getBoundingClientRect().top;
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (el.getBoundingClientRect().top !== y)
        setTimeout(() => {
          if (focus === el && active && el.isConnected) {
            leave(el, null);
            hover(el);
          }
        }, 150);
    }
    // Focusing is a mouse hover: previews, tooltips and hand lift all listen for pointerover from a mouse.
    hover(el, old);
    if (el.matches('input,select,textarea')) el.focus({ preventScroll: true });
    place();
  }
  // Finds a selection again after the screen changed: the remembered control of this view, else the one nearest its old
  // spot, else the view's start spot.
  function reacquire() {
    const list = candidates(held());
    if (!list.length) {
      setFocus(null);
      return;
    }
    const top = layer(),
      memo = memory.get(top || document)?.get(whereNow());
    if (memo) {
      const same = list.find(el => signature(el) === memo.sig);
      if (same) return setFocus(same, { scroll: false });
      // A re-render of the same view stays near the old spot.
      const oldCenter = center(memo.rect);
      let pick = list[0],
        bestDistance = Infinity;
      for (const el of list) {
        const elCenter = center(el.getBoundingClientRect()),
          distance = Math.hypot(elCenter.x - oldCenter.x, elCenter.y - oldCenter.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          pick = el;
        }
      }
      return setFocus(pick, { scroll: false });
    }
    // A view seen for the first time starts where the screen says (home), else on its selected item, else on its first
    // control that is not Close or a corner button: a new window used to start on Close, so A dismissed it, and a new
    // screen started on whatever was nearest to the old selection (2026-12-10).
    const wanted = top && top === picker ? null : home(top),
      start = wanted && (list.includes(wanted) ? wanted : list.find(el => el.contains(wanted)));
    const pick = start || list.find(el => el.matches(PREFERRED)) || list.find(el => !el.matches(CORNER)) || list[0];
    // The start spot can still be hidden (the opponents' reveal covers Start duel for two seconds): the selection moves
    // there once it shows, unless the player has pressed something in the meantime (apply; the press that opened the
    // screen is in the same frame and does not count).
    lateHome = start ? null : { where: whereNow(), since: frame, until: frame + LATE_HOME_FRAMES };
    setFocus(pick, { scroll: false });
    const rect = pick.getBoundingClientRect();
    if (hiddenBy(pick, rect) || rect.bottom < 0 || rect.top > innerHeight)
      pick.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
  // One D-pad step in direction (dx, dy); returns whether the selection moved (undefined when it was only found again or
  // a slider was stepped).
  function move(dx, dy) {
    if (!focus?.isConnected || !visible(focus) || (held() && !inScope(focus))) {
      reacquire();
      if (focus) return;
    }
    if (!focus) return;
    if (dx && focus.matches('input[type="range"]')) {
      const step = Number(focus.step) || 1;
      focus.value = Number(focus.value) + dx * step;
      focus.dispatchEvent(new Event('input', { bubbles: true }));
      focus.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    // A panel over the board (a duel prompt) hides what is under it from the mouse, so the D-pad skips it too.
    const shields = covers().map(p => ({ p, r: p.getBoundingClientRect() })),
      under = (el, r) =>
        shields.some(
          shield =>
            !shield.p.contains(el) &&
            (point =>
              point.x >= shield.r.left &&
              point.x <= shield.r.right &&
              point.y >= shield.r.top &&
              point.y <= shield.r.bottom)(center(r))
        );
    // A card's action menu (Summon, Set, Inspect) keeps the D-pad on its own buttons until it closes (B or a choice):
    // the zones under it lined up with Summon and Inspect, so Set took diagonal moves to reach (Discord, 2026-11-15).
    const pop = !layer() && document.querySelector('.action-pop'),
      inPop = pop && pop.contains(focus);
    // A target scrolled out of sight counts only inside the list the selection is in (moving there scrolls it into view);
    // from outside, Down from the deck leapt onto a Collection card far below the screen (2026-12-10).
    const clips = new Map(),
      rects = new Map(),
      rectOf = clip => {
        let rect = rects.get(clip);
        if (!rect) rects.set(clip, (rect = clip.getBoundingClientRect()));
        return rect;
      },
      own = new Set();
    for (let clip = clipper(focus, clips); clip; clip = clipper(clip, clips)) own.add(clip);
    const all = candidates(held()),
      from = focus.getBoundingClientRect(),
      list = all
        .filter(el => el !== focus && (!inPop || pop.contains(el)))
        .map(el => ({
          el,
          r: el.getBoundingClientRect(),
          kin: el.parentElement === focus.parentElement || el.contains(focus) || focus.contains(el)
        }))
        .filter(({ el, r }) => {
          if (under(el, r)) return false;
          const clip = hiddenBy(el, r, clips, rectOf);
          return !clip || own.has(clip);
        });
    // A screen can fix where a direction leads (down from the duel phase buttons goes to your own side).
    let next = (!inPop && steer(focus, dx, dy, from)) || nearest(from, list, dx, dy);
    if (!next) {
      const wrap = rowWrap(focus, all, dx);
      if (wrap && list.some(item => item.el === wrap)) next = wrap;
    }
    // Last, anything at all in that direction: a control off on its own (a Sell button in a far corner) stays reachable.
    if (!next) next = nearest(from, list, dx, dy, Infinity);
    // With nothing further up or down, the D-pad scrolls what is there to read (patch notes, long windows).
    if (!next) {
      if (dy && !inPop) {
        const found = findScroller(true),
          box = found && (layer() || found.contains(focus)) ? found : null,
          room = box && (dy > 0 ? box.scrollHeight - box.clientHeight - box.scrollTop : box.scrollTop);
        if (room > 1) box.scrollBy({ top: dy * Math.max(60, Math.round(box.clientHeight * 0.3)) });
      }
      return false;
    }
    setFocus(next);
    // Moving through the duelist roster picks each duelist, so their details show as you go.
    if (autoPress(next)) press(next);
    return true;
  }
  // A on a drop-down opens its choices as a list the D-pad can walk; A used to step one choice forward with no way back,
  // which made the survey's country list (250 entries) unusable (2026-12-10). B or a click outside closes it unchanged.
  function openPicker(select) {
    const options = [...select.options].filter(option => !option.disabled && !option.hidden);
    if (!options.length) return;
    const box = document.createElement('dialog');
    box.className = 'pad-picker';
    if (options.length > 14) box.classList.add('pad-picker-wide');
    // The label often wraps the drop-down itself: its own words are the title, not the options inside it.
    const label = select.labels?.[0],
      title = (
        select.getAttribute('aria-label') ||
        (label
          ? [...label.childNodes]
              .filter(node => node !== select && !node.contains?.(select))
              .map(node => node.textContent)
              .join(' ')
          : '')
      )
        .replace(/\s+/g, ' ')
        .trim();
    if (title) {
      const heading = document.createElement('h2');
      heading.textContent = title;
      box.append(heading);
    }
    const grid = document.createElement('div');
    grid.className = 'pad-picker-list';
    for (const option of options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = option.textContent;
      button.dataset.padOption = option.index;
      if (option.index === select.selectedIndex) button.setAttribute('aria-pressed', 'true');
      grid.append(button);
    }
    box.append(grid);
    box.addEventListener('click', e => {
      const button = e.target.closest?.('[data-pad-option]');
      if (!button && e.target !== box) return;
      box.close();
      if (button && select.isConnected && select.selectedIndex !== Number(button.dataset.padOption)) {
        select.selectedIndex = Number(button.dataset.padOption);
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    box.addEventListener('close', () => {
      box.remove();
      if (picker === box) picker = null;
    });
    document.body.append(box);
    picker = box;
    box.showModal();
  }
  // A is exactly a mouse click: the full pointer/mouse sequence with detail 1, so tap gestures and click handlers both see it.
  function press(el) {
    if (!el?.isConnected) return;
    if (el.matches('label')) {
      el.click();
      return;
    }
    if (el.matches('select')) {
      openPicker(el);
      return;
    }
    if (
      el.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]),textarea')
    ) {
      el.focus();
      return;
    }
    fire(el, 'pointerdown', { button: 0, buttons: 1 });
    fire(el, 'mousedown', { button: 0, buttons: 1 });
    fire(el, 'pointerup', { button: 0, buttons: 0 });
    fire(el, 'mouseup', { button: 0, buttons: 0 });
    if (el.isConnected) fire(el, 'click', { button: 0, detail: 1 });
  }
  // X is a long press: a touch held past every hold timer (500 ms), then released without a click.
  function longPress(el) {
    if (!el?.isConnected || holdTimer) return;
    const opened = layer();
    fire(el, 'pointerdown', { button: 0, buttons: 1, pointerType: 'touch', pointerId: FAKE_TOUCH_POINTER_ID });
    holdTimer = setTimeout(() => {
      holdTimer = 0;
      if (el.isConnected)
        fire(el, 'pointerup', { button: 0, buttons: 0, pointerType: 'touch', pointerId: FAKE_TOUCH_POINTER_ID });
      // Screens without a hold gesture (duel cards, deck lists) still inspect the card.
      if (layer() === opened && !document.querySelector('.action-pop')) inspect(el);
    }, HOLD_MS);
  }
  // B is a right click; when nothing claims it, it closes the open dialog like its Close button.
  function rightClick(el) {
    // A card's action menu closes like a tap elsewhere would, and the selection returns to the card.
    const pop = !layer() && document.querySelector('.action-pop');
    // Menu screens treat B as their Back button before any right click.
    if (!pop && !layer() && screen() !== 'duel' && screenBack()) return;
    if (pop) {
      document.body.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          pointerId: FAKE_MOUSE_POINTER_ID,
          pointerType: 'mouse',
          button: 0,
          buttons: 1
        })
      );
      document.body.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          pointerId: FAKE_MOUSE_POINTER_ID,
          pointerType: 'mouse',
          button: 0
        })
      );
      if (pop.contains(focus)) reacquire();
      return;
    }
    const before = layer(),
      textBefore = before?.textContent;
    let clicked = false;
    const saw = () => {
      clicked = true;
    };
    document.addEventListener('click', saw, true);
    try {
      if (el?.isConnected) {
        fire(el, 'pointerdown', { button: 2, buttons: 2 });
        fire(el, 'mousedown', { button: 2, buttons: 2 });
        fire(el, 'pointerup', { button: 2, buttons: 0 });
        fire(el, 'mouseup', { button: 2, buttons: 0 });
        fire(el, 'contextmenu', { button: 2, buttons: 0 });
      }
    } finally {
      document.removeEventListener('click', saw, true);
    }
    // The duel's right click presses a visible Cancel; a dialog that is still open and untouched closes instead.
    if (before && before.open && layer() === before && !clicked && before.textContent === textBefore) back(before);
  }
  // A selection that sat on a tab follows the tab that RB / LB opened (the click may have re-rendered the tabs).
  function followTab(find) {
    if (typeof find === 'function' && find.list?.includes(focus))
      setTimeout(() => {
        const el = find();
        if (el && active && visible(el)) setFocus(el);
      }, 60);
    return !!find;
  }
  // Whether the element scrolls (and has more to show) in that direction.
  const scrolls = (el, vertical) =>
    (vertical ? el.scrollHeight > el.clientHeight + 2 : el.scrollWidth > el.clientWidth + 2) &&
    /auto|scroll|overlay/.test(getComputedStyle(el)[vertical ? 'overflowY' : 'overflowX']);
  // The scroller holding the selection, else the biggest one in the active layer, else the page.
  function findScroller(vertical) {
    for (let el = focus?.parentElement; el && el !== document.body; el = el.parentElement)
      if (scrolls(el, vertical)) return el;
    let best = null,
      area = 0;
    for (const el of (layer() || document.body).querySelectorAll('*')) {
      if (!el.clientHeight || el.closest('.pad-cursor,.pad-legend') || !scrolls(el, vertical)) continue;
      const elArea = el.clientWidth * el.clientHeight;
      if (elArea > area) {
        area = elArea;
        best = el;
      }
    }
    return best || document.scrollingElement;
  }
  // Controller input shows the cursor and hover again (pad mode).
  function wake() {
    if (!active) {
      active = true;
      document.documentElement.classList.add('pad-active');
      if (focus?.isConnected) hover(focus);
    }
    if (!focus?.isConnected) reacquire();
  }
  // Handing over to the real mouse ends the fake hover, so no tooltip or lifted card is left behind.
  function sleep() {
    if (!active) return;
    active = false;
    document.documentElement.classList.remove('pad-active');
    leave(focus, null);
    place();
    legendBox?.classList.remove('on');
    legendKey = '';
  }
  // The polling loop, once per animation frame while a pad is connected: reads every pad and merges them into one.
  function tick(now) {
    // Settings › Controller Input off (Valin_Lenoir, Discord 2026-11-28): stop polling; the setting restarts it.
    raf = 0;
    const list = pads();
    if (!list.length || !enabled()) {
      sleep();
      return;
    }
    raf = requestAnimationFrame(tick);
    const state = list.map(pad => settle(rest, pad.index + ':' + pad.id, readPad(pad))),
      pressed = new Array(16).fill(false);
    let lx = 0,
      ly = 0,
      rx = 0,
      ry = 0;
    const used = list.find(
      (_, i) => state[i].pressed.some(Boolean) || Math.abs(state[i].lx) > DEAD || Math.abs(state[i].ly) > DEAD
    );
    if (used) padType = padKind(used.id);
    for (const sample of state) {
      sample.pressed.forEach((down, i) => {
        if (down) pressed[i] = true;
      });
      if (Math.abs(sample.lx) > Math.abs(lx)) lx = sample.lx;
      if (Math.abs(sample.ly) > Math.abs(ly)) ly = sample.ly;
      if (Math.abs(sample.rx) > Math.abs(rx)) rx = sample.rx;
      if (Math.abs(sample.ry) > Math.abs(ry)) ry = sample.ry;
    }
    const dir =
      pressed[UP] || ly < -DEAD
        ? '0,-1'
        : pressed[DOWN] || ly > DEAD
          ? '0,1'
          : pressed[LEFT] || lx < -DEAD
            ? '-1,0'
            : pressed[RIGHT] || lx > DEAD
              ? '1,0'
              : null;
    const any = pressed.some(Boolean) || dir || Math.abs(rx) > DEAD || Math.abs(ry) > DEAD;
    if (any) wake();
    if (active) {
      apply({ now, dir, heldDir, any, rx, ry, downs: pressed.map((down, i) => down && !prev[i]) });
    }
    heldDir = dir;
    prev = pressed;
  }
  // Acts on one frame of merged input (downs: buttons newly pressed this frame; dir: the held direction "dx,dy").
  function apply({ now, dir, heldDir, any, rx, ry, downs }) {
    if (!active) return;
    const down = i => downs[i];
    // The main menu is a carousel: directions turn it and A/Start press the front card, with no cursor.
    // Up leaves the carousel for the corner buttons (patch notes, Mods, language), which no button could reach; Down or B
    // returns to it. The carousel is read on input and a few times a second, not every frame.
    if (any || frame % 6 === 0) {
      menuCache = layer() ? null : carousel();
      if (!menuCache) menuOff = false;
    }
    const menu = menuOff ? null : menuCache;
    menuMode = !!menu;
    if (menu && menu.center && focus !== menu.center) setFocus(menu.center, { scroll: false });
    if (dir && (dir !== heldDir || now >= repeatAt)) {
      repeatAt = now + (dir === heldDir ? (menu ? MENU_EVERY : REPEAT_EVERY) : REPEAT_DELAY);
      const [dx, dy] = dir.split(',').map(Number);
      if (menu) {
        const out =
          dy < 0 &&
          dir !== heldDir &&
          [
            menu.up?.(),
            ...candidates().filter(
              el => !menu.owns?.(el) && el.getBoundingClientRect().bottom < menu.center.getBoundingClientRect().top
            )
          ].find(el => el && visible(el));
        if (out) {
          menuOff = true;
          menuMode = false;
          setFocus(out);
        } else menu.step(dx || dy);
      } else {
        const moved = move(dx, dy);
        if (menuOff && menuCache && (menuCache.owns?.(focus) || (!moved && dy > 0))) {
          menuOff = false;
          menuMode = true;
          setFocus(menuCache.center, { scroll: false });
        }
      }
    }
    // The right stick scrolls the scroller holding the selection, else the biggest one on screen; found once per push.
    if (Math.abs(ry) > 0.25 || Math.abs(rx) > 0.25) {
      if (!scroller?.isConnected) scroller = findScroller(Math.abs(ry) >= Math.abs(rx));
      scroller?.scrollBy(Math.round(rx * rx * rx * 8), Math.round(ry * ry * ry * 8));
    } else scroller = null;
    if (down(A) || down(START) || down(SELECT) || down(BTN_B) || down(X) || down(Y) || down(LB) || down(RB)) {
      if (!focus?.isConnected || !inScope(focus) || !visible(focus)) reacquire();
    }
    // A on a roster portrait confirms the duelist: it moves to START RUN rather than clicking again.
    // Some layers give A a fixed job (a fully revealed pack: Next pack); X still inspects the selected card.
    if (down(A)) {
      const fixed = aButton(layer()),
        next = !fixed && focus && confirmJump(focus);
      if (fixed) press(fixed);
      else if (next) {
        if (autoPress(focus)) press(focus);
        setFocus(next);
      } else press(focus);
    }
    // Shop: RB buys, LB rerolls, Start is Next Duel, Select is Edit deck. Duel: RB/LB step the chain mode, Start confirms, Select opens Options.
    const where = screen(),
      shop = where === 'shop' && !layer();
    if (down(START)) {
      if (where === 'duel') press(confirm());
      else if (shop) press(shopButton('next'));
      else if ((where === 'characters' || where === 'draft') && !layer()) press(startButton());
      else if (where === 'title') press(focus);
    }
    // Select: duel Options, shop Edit deck, elsewhere the screen's or window's Settings button.
    if (down(SELECT)) {
      if (where === 'duel') options();
      else if (shop) press(shopButton('deck'));
      else press(settingsButton());
    }
    // One B press can also reach the game as Android's Back button (mobile.js androidBack); only the first one acts.
    if (down(BTN_B) && performance.now() - (window.androidBackAt || 0) >= 500) {
      window.padBackAt = performance.now();
      if (menuOff && !layer()) {
        menuOff = false;
        menuMode = true;
        setFocus(menuCache?.center || null, { scroll: false });
      } else rightClick(focus);
    }
    if (down(X)) longPress(focus);
    // Y: deck editor toggles hover details (re-hovering applies it at once); elsewhere it jumps to the phase buttons.
    if (down(Y)) {
      if (toggleDetails()) {
        if (focus?.isConnected) {
          leave(focus, null);
          hover(focus);
        }
      } else {
        const el = !held() && phaseButton();
        if (el) setFocus(el);
      }
    }
    // RB/LB: duel chain mode, shop BUY/REROLL, and on character select the variants and back to the roster.
    // Everywhere else RB/LB are the next and previous tab, and the triggers turn pages (Collection, the card window).
    for (const [button, way] of [
      [RB, 1],
      [LB, -1]
    ])
      if (down(button)) {
        if (where === 'duel') {
          if (!layer() || !followTab(tabs(way, focus?.isConnected ? focus : null))) chainStep(way);
        } else if (shop) press(shopButton(way > 0 ? 'buy' : 'reroll'));
        else {
          const el = !layer() && jump(way);
          if (el) setFocus(el);
          else followTab(tabs(way, focus?.isConnected ? focus : null));
        }
      }
    if (down(RT)) page(1);
    if (down(LT)) page(-1);
    // Re-renders replace elements; find the same control again, and follow layout shifts a few times a second.
    // A dialog opening or closing moves the selection into the new top layer.
    // A card's action menu (Summon, Set, ...) takes the selection when it opens.
    const pop = (frame % 3 === 0 || any) && !layer() && document.querySelector('.action-pop');
    if (pop && pop !== lastPop) {
      lastPop = pop;
      const first = [...pop.querySelectorAll('button')].find(visible);
      if (first) setFocus(first);
    }
    const check = ++frame % 6 === 0 || any,
      stale = focus && (!focus.isConnected || (check && !inScope(focus)));
    if (stale || (!focus && check)) reacquire();
    else if (check) place();
    if (lateHome && check) {
      if (
        (frame > lateHome.since && (dir || downs.some(Boolean))) ||
        frame > lateHome.until ||
        whereNow() !== lateHome.where
      )
        lateHome = null;
      else {
        const top = layer(),
          wanted = top && top === picker ? null : home(top);
        if (wanted && visible(wanted)) {
          const list = candidates(held()),
            start = list.includes(wanted) ? wanted : list.find(el => el.contains(wanted));
          lateHome = null;
          if (start && start !== focus) setFocus(start, { scroll: false });
        }
      }
    }
    if (check) {
      // A new prompt (chain, zone or target pick), or choices appearing where there were none, moves the selection onto a choice once.
      // Read-only windows (inspection, piles, log) report the prompt with no element, so closing them leaves the cursor alone.
      const snapped = held() ? null : snap();
      if (!snapped) snapIdle = true;
      else if (snapped.el && (snapped.key !== snapKey || snapIdle)) {
        snapKey = snapped.key;
        snapIdle = false;
        if (snapped.el !== focus) setFocus(snapped.el);
      }
      showLegend();
    }
  }
  const start = () => {
    if (!raf && enabled() && pads().length) raf = requestAnimationFrame(tick);
  };
  const connected = () => start();
  // A real mouse or touch takes over again; the cursor returns with the next controller input.
  const pointer = e => {
    if (e.isTrusted && active) sleep();
  };
  window.addEventListener('gamepadconnected', connected);
  window.addEventListener('pointermove', pointer, { passive: true });
  window.addEventListener('pointerdown', pointer, { passive: true, capture: true });
  start();
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    clearTimeout(holdTimer);
    window.removeEventListener('gamepadconnected', connected);
    window.removeEventListener('pointermove', pointer);
    window.removeEventListener('pointerdown', pointer, { capture: true });
    cursor?.remove();
    legendBox?.remove();
    sleep();
  };
  stop.restart = start;
  return stop;
}
