// Used by mobile.js, collector-ui.js, spectate-ui.js and
// tag-session.js (applying actions), and by multiplayer/cloudflare/admin.mjs and collector.mjs (checking them).
// Developer room tool (tools/room-admin, never shipped): the rooms Worker's /v3/admin route checks every action with
// adminAction() before it reaches a room, and the clients apply them here. Duel changes reach both devices at the same
// step of the duel log (TagSession.adminStep, the Draft hub's event list); text and emotes are shown on arrival.
// The only emoji an admin emote may show.
export const ADMIN_EMOTES = ['❤️', '😜', '🍆'];
// Action kinds by where they act: DUEL (a duel's life points or hand), SHOW (text and emotes shown on arrival), RUN
// (a Draft/Collector run's coins, LP, relics, curses and card pool).
const DUEL_KINDS = new Set(['damage', 'heal', 'set-lp', 'hand']);
const SHOW_KINDS = new Set(['text', 'emote']);
const RUN_KINDS = new Set(['coins', 'run-lp', 'relic-add', 'relic-remove', 'curse-add', 'curse-remove', 'pool']);
const MAX_TEXT = 140; // characters of an admin text (the error messages below say so too)
const DEFAULT_SECONDS = 4; // how long an admin text stays
const MAX_SECONDS = 15;
const MAX_AMOUNT = 99999; // damage or heal
const MAX_LP = 999999; // set-lp, and coins or run LP either way
const MAX_CARD_ID = 2147483647; // the largest 32-bit card code
const MAX_COPIES = 3; // copies added to a card pool at once
const BANNER_FADE_MS = 400; // the banner's leaving fade
// Which group an action's kind belongs to (see the kinds above).
export const isDuelAdmin = action => DUEL_KINDS.has(action?.kind);
export const isShowAdmin = action => SHOW_KINDS.has(action?.kind);
export const isRunAdmin = action => RUN_KINDS.has(action?.kind);
// True for an integer in min..max, inclusive.
const int = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
// Relic and curse keys are lowercase letters, digits and underscores, up to 64 characters.
const validKey = value => typeof value === 'string' && /^[a-z0-9_]{1,64}$/.test(value);
// Returns a clean copy of a valid action, or throws. `id` lets the host report back which action it applied.
// `side` is the seat (0 or 1) for duel actions; emotes, relic and curse actions also accept it as null.
export function adminAction(action) {
  if (!action || typeof action !== 'object' || Array.isArray(action)) throw Error('Missing action.');
  const id =
    typeof action.id === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(action.id)
      ? action.id
      : Math.random().toString(36).slice(2, 12);
  const side = action.side === undefined || action.side === null ? null : action.side;
  switch (action.kind) {
    case 'info':
      return { kind: 'info', id };
    case 'text': {
      const text = typeof action.text === 'string' ? action.text.trim() : '';
      if (!text || text.length > MAX_TEXT) throw Error('Text must be 1-140 characters.');
      const seconds = action.seconds ?? DEFAULT_SECONDS;
      if (!int(seconds, 1, MAX_SECONDS)) throw Error('Seconds must be 1-15.');
      return { kind: 'text', id, text, seconds };
    }
    case 'emote':
      if (!ADMIN_EMOTES.includes(action.emoji)) throw Error('Unknown emote.');
      if (side !== null && side !== 0 && side !== 1) throw Error('Side must be 0 or 1.');
      return { kind: 'emote', id, emoji: action.emoji, side };
    case 'damage':
    case 'heal':
      if (side !== 0 && side !== 1) throw Error('Side must be 0 or 1.');
      if (!int(action.amount, 1, MAX_AMOUNT)) throw Error('Amount must be 1-99999.');
      return { kind: action.kind, id, side, amount: action.amount };
    case 'set-lp':
      if (side !== 0 && side !== 1) throw Error('Side must be 0 or 1.');
      if (!int(action.amount, 0, MAX_LP)) throw Error('LP must be 0-999999.');
      return { kind: 'set-lp', id, side, amount: action.amount };
    case 'hand':
      if (side !== 0 && side !== 1) throw Error('Side must be 0 or 1.');
      if (!int(action.code, 1, MAX_CARD_ID)) throw Error('Card id must be a number.');
      return { kind: 'hand', id, side, code: action.code };
    case 'coins':
    case 'run-lp':
      if (!int(action.amount, -MAX_LP, MAX_LP) || !action.amount) throw Error('Amount must be a non-zero number.');
      return { kind: action.kind, id, amount: action.amount };
    case 'relic-add':
    case 'relic-remove':
    case 'curse-add':
    case 'curse-remove':
      if (!validKey(action.key)) throw Error('Unknown key.');
      if (side !== null && side !== 0 && side !== 1) throw Error('Seat must be 0 or 1.');
      return { kind: action.kind, id, key: action.key, side };
    case 'pool': {
      if (side !== 0 && side !== 1) throw Error('Seat must be 0 or 1.');
      if (!int(action.code, 1, MAX_CARD_ID)) throw Error('Card id must be a number.');
      const count = action.count ?? 1;
      if (!int(count, 1, MAX_COPIES)) throw Error('Copies must be 1-3.');
      return { kind: 'pool', id, side, code: action.code, count };
    }
  }
  throw Error('Unknown admin action.');
}
// Centre-screen text on this device. Plain text only, so nothing typed can become markup.
let banner = null,
  bannerTimer = null;
// Shows an admin text as a banner at the top of the screen for `seconds`.
export function showAdminText(text, seconds = DEFAULT_SECONDS) {
  if (!globalThis.document?.body) return;
  clearTimeout(bannerTimer);
  banner?.remove();
  banner = document.createElement('div');
  banner.className = 'admin-banner';
  banner.setAttribute('role', 'status');
  banner.textContent = String(text).slice(0, MAX_TEXT);
  document.body.append(banner);
  const shown = banner;
  bannerTimer = setTimeout(
    () => {
      shown.classList.add('leaving');
      setTimeout(() => {
        shown.remove();
        if (banner === shown) banner = null;
      }, BANNER_FADE_MS);
    },
    Math.max(1, Math.min(MAX_SECONDS, seconds)) * 1000
  );
}
