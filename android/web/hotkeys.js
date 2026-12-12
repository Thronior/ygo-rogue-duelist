// Keyboard hotkeys (user, 2026-11-24): every keyboard shortcut in the game, its default keys and its label, in one
// place. Settings > Hotkeys rebinds them; the saved overrides live in settings.hotkeys ({action id: [key, key]}) and
// storage.py keeps only that shape. Every screen asks this module whether a key press is one of its actions.
//
// A key is the event's key with letters lowercased, ' ' as 'Space', and the digit row and number pad as their digit
// (an AZERTY digit row types & é " ' without Shift). Ctrl, Alt and Meta presses are never hotkeys: those are the
// browser's own shortcuts. Each action has up to two keys; scopes say where it works, and two actions may share a key
// only when their scopes never meet.
// Imported by card-nav.js, duel-keys.js, escape-inspection.js, hotkeys-ui.js (Settings) and mobile.js.
// Keys per action. The action ids ("duel.confirm" ...) are save data in settings.hotkeys and must stay.
export const SLOTS = 2;
export const GROUPS = ['General', 'Duel', 'Choices', 'Shop and deck', 'Menus'];
// 'any' meets every scope. 'card' is the open card window, 'dialog' any other open window, 'menu' every other screen.
// Each action: id, Settings group, label, default keys, optional `fixed` key (always in slot 0, cannot be rebound) and scopes.
export const ACTIONS = [
  {
    id: 'back',
    group: 'General',
    label: 'Back / Close window',
    keys: ['Escape', 'Backspace'],
    fixed: 'Escape',
    scopes: ['any']
  },
  { id: 'inspect', group: 'General', label: 'Inspect the card under the mouse', keys: ['i'], scopes: ['any'] },
  {
    id: 'settings',
    group: 'General',
    label: 'Open Settings',
    keys: ['p'],
    scopes: ['duel', 'shop', 'draft', 'routes', 'title', 'menu']
  },
  {
    id: 'run.restart',
    group: 'General',
    label: 'Restart the run (hold 3 seconds, before the first duel ends)',
    keys: ['r'],
    scopes: ['draft', 'routes', 'duel']
  },
  {
    id: 'duel.next-phase',
    group: 'Duel',
    label: 'Next phase (confirms a waiting selection first)',
    keys: ['Space'],
    scopes: ['duel']
  },
  { id: 'duel.confirm', group: 'Duel', label: 'Confirm selection or activation', keys: ['Enter'], scopes: ['duel'] },
  { id: 'duel.cancel', group: 'Duel', label: 'Cancel / Do not chain', keys: ['x'], scopes: ['duel'] },
  { id: 'duel.battle', group: 'Duel', label: 'Go to the Battle Phase', keys: ['b'], scopes: ['duel'] },
  { id: 'duel.main2', group: 'Duel', label: 'Go to Main Phase 2', keys: ['m'], scopes: ['duel'] },
  { id: 'duel.end-turn', group: 'Duel', label: 'End turn', keys: ['e'], scopes: ['duel'] },
  { id: 'duel.chain', group: 'Duel', label: 'Change chain mode', keys: ['c'], scopes: ['duel'] },
  { id: 'duel.log', group: 'Duel', label: 'Open or close the duel log', keys: ['l'], scopes: ['duel'] },
  { id: 'duel.options', group: 'Duel', label: 'Duel options', keys: ['o'], scopes: ['duel'] },
  ...[1, 2, 3, 4, 5].map(number => ({
    id: 'choice-' + number,
    group: 'Choices',
    label: `Choose option ${number}`,
    keys: [String(number)],
    scopes: ['duel', 'routes']
  })),
  { id: 'shop.buy', group: 'Shop and deck', label: 'Buy the selected items', keys: ['b'], scopes: ['shop'] },
  { id: 'shop.reroll', group: 'Shop and deck', label: 'Reroll the shop', keys: ['r'], scopes: ['shop'] },
  { id: 'shop.next', group: 'Shop and deck', label: 'Next duel', keys: ['n'], scopes: ['shop', 'draft'] },
  {
    id: 'shop.deck',
    group: 'Shop and deck',
    label: 'Edit deck / Back to shop',
    keys: ['d'],
    scopes: ['shop', 'routes', 'draft']
  },
  { id: 'deck.search', group: 'Shop and deck', label: 'Search cards', keys: ['f'], scopes: ['draft', 'menu'] },
  { id: 'tab.prev', group: 'Menus', label: 'Previous tab', keys: ['q'], scopes: ['draft', 'menu', 'dialog'] },
  { id: 'tab.next', group: 'Menus', label: 'Next tab', keys: ['e'], scopes: ['draft', 'menu', 'dialog'] },
  { id: 'title.prev', group: 'Menus', label: 'Main menu: previous', keys: ['ArrowLeft', 'ArrowUp'], scopes: ['title'] },
  { id: 'title.next', group: 'Menus', label: 'Main menu: next', keys: ['ArrowRight', 'ArrowDown'], scopes: ['title'] },
  { id: 'card.prev', group: 'Menus', label: 'Card window: previous card', keys: ['ArrowLeft'], scopes: ['card'] },
  { id: 'card.next', group: 'Menus', label: 'Card window: next card', keys: ['ArrowRight'], scopes: ['card'] }
];
// Hints under a label, shown in Settings.
export const HINTS = {
  'choice-1': 'Card menu, chain or selection choices in a duel; the opponents on the duel select screen.',
  'inspect': 'Works on every screen with cards.'
};
// Action lookup by id.
const BY_ID = new Map(ACTIONS.map(entry => [entry.id, entry]));
// The action entry for an id, or undefined.
export const action = id => BY_ID.get(id);
// Keys that stay the browser's or the window's: focus moves (Tab), find, reload, full screen, developer tools.
// Escape is always Back and cancels rebinding; Delete clears a key while rebinding.
export const RESERVED = new Set([
  'Escape',
  'Tab',
  'Delete',
  'F1',
  'F3',
  'F5',
  'F6',
  'F7',
  'F10',
  'F11',
  'F12',
  'ContextMenu',
  'PrintScreen',
  'Pause'
]);
// Key values that are modifiers or dead/composing keys, never a hotkey.
const IGNORED = new Set([
  'Dead',
  'Unidentified',
  'Process',
  'Shift',
  'Control',
  'Alt',
  'AltGraph',
  'Meta',
  'OS',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Fn',
  'FnLock',
  'Hyper',
  'Super',
  'Symbol',
  'SymbolLock',
  'Compose'
]);
// A saved key is 1-24 printable characters with no spaces or control characters.
const VALID = /^[^\s\x00-\x1f\x7f]{1,24}$/u;

// The hotkey name of a keyboard event (see the top of the file), or null when it cannot be a hotkey. Digits use
// e.code so the number pad and AZERTY digit row both give '1'...'9'.
export function eventKey(event) {
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(event?.code || '');
  if (digit) return digit[1];
  const pressed = event?.key;
  if (typeof pressed !== 'string' || !pressed) return null;
  if (pressed === ' ' || pressed === 'Spacebar') return 'Space';
  if (pressed === 'Esc') return 'Escape';
  if (IGNORED.has(pressed)) return null;
  if ([...pressed].length === 1) return pressed.toLowerCase();
  return VALID.test(pressed) ? pressed : null;
}
// Text for a key in Settings and hints.
const ARROWS = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
export function keyLabel(key) {
  if (!key) return '—';
  if (ARROWS[key]) return ARROWS[key];
  if (key === 'Escape') return 'Esc';
  if ([...key].length === 1) return key.toUpperCase();
  return key;
}
// True when two scope lists can be active together (so the same key would clash).
export const scopesMeet = (a, b) => a.includes('any') || b.includes('any') || a.some(scope => b.includes(scope));
// True when the player may bind this key.
export const bindable = key => typeof key === 'string' && VALID.test(key) && !RESERVED.has(key);

// Saved overrides -> the full keymap {id: [key or '', ...]} (always SLOTS long). Unknown actions, bad keys and
// reserved keys are dropped; the fixed key stays in its first slot.
export function resolve(saved) {
  const out = {};
  for (const entry of ACTIONS) {
    const row = saved && typeof saved === 'object' && Array.isArray(saved[entry.id]) ? saved[entry.id] : entry.keys;
    const keys = [];
    for (let i = 0; i < SLOTS; i++) {
      const key = row[i];
      keys.push(typeof key === 'string' && (bindable(key) || key === entry.fixed) ? key : '');
    }
    if (entry.fixed) {
      keys[0] = entry.fixed;
      if (keys[1] === entry.fixed) keys[1] = '';
    }
    if (keys[1] && keys[1] === keys[0]) keys[1] = '';
    out[entry.id] = keys;
  }
  return out;
}
// The full keymap -> overrides to save: only actions that differ from their defaults.
export function overrides(map) {
  const out = {};
  for (const entry of ACTIONS) {
    const keys = map[entry.id] || [],
      defaults = resolve(null)[entry.id];
    if (keys.some((key, i) => key !== defaults[i])) out[entry.id] = [...keys];
  }
  return out;
}
// Every pair of actions whose scopes meet and that share a key.
export function conflicts(map) {
  const out = [];
  for (let i = 0; i < ACTIONS.length; i++)
    for (let j = i + 1; j < ACTIONS.length; j++) {
      const first = ACTIONS[i],
        second = ACTIONS[j];
      if (!scopesMeet(first.scopes, second.scopes)) continue;
      for (const key of map[first.id] || [])
        if (key && (map[second.id] || []).includes(key)) out.push({ key, a: first.id, b: second.id });
    }
  return out;
}
// Puts key in action id's slot. A key another action already uses (where their scopes meet) moves over: that action
// takes this slot's old key, so nothing ends up with two jobs. Returns {map, swapped:[{id,slot}], error}.
export function bind(map, id, slot, key) {
  const entry = action(id);
  if (!entry || !(slot >= 0 && slot < SLOTS)) return { map, swapped: [], error: 'unknown' };
  if (entry.fixed && slot === 0) return { map, swapped: [], error: 'fixed' };
  if (key === '') {
    const next = { ...map, [id]: [...map[id]] };
    next[id][slot] = '';
    return { map: next, swapped: [], error: null };
  }
  if (!bindable(key)) return { map, swapped: [], error: 'reserved' };
  const next = {};
  for (const k of Object.keys(map)) next[k] = [...map[k]];
  const old = next[id][slot];
  if (old === key) return { map: next, swapped: [], error: null };
  const other = next[id].indexOf(key);
  // Already this action's other key: the two slots trade places.
  if (other >= 0) {
    next[id][other] = old;
    next[id][slot] = key;
    return { map: next, swapped: [], error: null };
  }
  const swapped = [];
  for (const holder of ACTIONS) {
    if (holder.id === id || !scopesMeet(entry.scopes, holder.scopes)) continue;
    const at = next[holder.id].indexOf(key);
    if (at < 0) continue;
    // It takes the old key unless that would clash again somewhere else (fixed keys are reserved, so never moved).
    const free =
      old &&
      !next[holder.id].includes(old) &&
      ACTIONS.every(
        bystander =>
          bystander.id === id ||
          bystander.id === holder.id ||
          !scopesMeet(holder.scopes, bystander.scopes) ||
          !next[bystander.id].includes(old)
      );
    next[holder.id][at] = free ? old : '';
    swapped.push({ id: holder.id, slot: at });
  }
  next[id][slot] = key;
  return { map: next, swapped, error: null };
}
// Restores one action's default keys.
export function reset(map, id) {
  return { ...map, [id]: [...resolve(null)[id]] };
}

// The live keymap, read from the saved settings on every use (cached while the saved object stays the same).
let source = () => null,
  cachedFrom,
  cached = resolve(null);
// mobile.js passes a function that returns settings.hotkeys.
export function setSource(fn) {
  source = fn;
  cachedFrom = undefined;
}
// The keymap in force.
export function current() {
  const saved = source();
  if (saved !== cachedFrom) {
    cachedFrom = saved;
    cached = resolve(saved);
  }
  return cached;
}
// The keys (up to two, '' for an empty slot) bound to an action.
export const keysFor = id => current()[id] || [];
// True when the keyboard event is one of the action's keys.
export function matches(id, event) {
  const key = eventKey(event);
  return !!key && keysFor(id).includes(key);
}
// "E / Q" style text for an action's keys.
export function labelFor(id) {
  return keysFor(id).filter(Boolean).map(keyLabel).join(' / ') || '—';
}
// Typing in a field is never a hotkey.
export const typing = target =>
  !!target?.closest?.(
    'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]),textarea,select,[contenteditable]:not([contenteditable="false"])'
  );
// A press with no Ctrl, Alt or Meta, and not part of text composition (IME).
export const plain = event => !event.ctrlKey && !event.altKey && !event.metaKey && !event.isComposing;

// Rebinding: the next key press goes to onKey(key) instead of the game; Escape cancels and Delete clears the slot.
// It listens first (registered when this module loads, before any other key handler).
let capture = null;
// True while Settings waits for a key to bind.
export const capturing = () => !!capture;
// Starts waiting for the next key press.
export function captureKey(onKey, onCancel = () => {}) {
  capture = { onKey, onCancel };
}
// Ends the wait and returns its callbacks.
export function stopCapture() {
  const waiting = capture;
  capture = null;
  return waiting;
}
if (typeof window !== 'undefined')
  window.addEventListener(
    'keydown',
    event => {
      if (!capture) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      const key = eventKey(event);
      if (!key) return; // a lone Shift or Ctrl waits for the real key
      const waiting = stopCapture();
      if (key === 'Escape') waiting.onCancel();
      else waiting.onKey(key === 'Delete' ? '' : key, event);
    },
    true
  );

// The game's hotkeys outside the duel: one listener, which runs the first handler whose action uses the key and works
// in the current scope. A handler returns true when it acted; only then is the key's own job (scrolling, typing) stopped.
// scope() returns the current scope name ('duel', 'shop'...) or a falsy value to turn hotkeys off; handlers maps an
// action id to a function; ids in `repeats` still fire while the key is held. Returns the function that removes the listener.
export function installHotkeys({ scope, handlers, repeats = new Set() }) {
  const keydown = event => {
    if (capture || event.defaultPrevented || !plain(event) || typing(event.target)) return;
    const key = eventKey(event);
    if (!key) return;
    const here = scope();
    if (!here) return;
    const map = current();
    for (const entry of ACTIONS) {
      const run = handlers[entry.id];
      if (!run || !map[entry.id].includes(key) || !(entry.scopes.includes('any') || entry.scopes.includes(here)))
        continue;
      if (event.repeat && !repeats.has(entry.id)) {
        event.preventDefault();
        return;
      }
      if (run(event)) {
        event.preventDefault();
        return;
      }
    }
  };
  window.addEventListener('keydown', keydown);
  return () => window.removeEventListener('keydown', keydown);
}
