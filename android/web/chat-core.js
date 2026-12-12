// Online chat rules without the page (user, 2026-11-30): cleaning, frame checks, the send rate and the room's message
// list. online-chat.js draws it; tag-session.js and collector-ui.js carry it. The rooms Worker repeats the same rules
// (multiplayer/cloudflare/hub.mjs cleanChat); android/test_online_chat_nov30.mjs checks that both agree.
// Security (user: "make sure the chat can't be used for injecting code"): chat text is only ever data. Every field is
// checked for type and length, only known fields are copied out of a frame, and nothing from a frame becomes an object
// key, class, id, attribute name or URL. The text is drawn as a text node (online-chat.js).
// Limits: CHAT_MAX/CHAT_NAME_MAX characters, CHAT_LOG messages kept, CHAT_HISTORY shown at once, CHAT_EVERY ms per message after a
// CHAT_BURST, CHAT_FRAME_MAX characters per network frame. The rooms Worker uses the same numbers.
export const CHAT_MAX = 200,
  CHAT_NAME_MAX = 24,
  CHAT_LOG = 50,
  CHAT_HISTORY = 30,
  CHAT_EVERY = 1500,
  CHAT_BURST = 5,
  CHAT_FRAME_MAX = 2048;
const ID = /^[A-Za-z0-9_-]{1,24}$/;
const ID_MAX = 24; // characters of a message id (the ID pattern above)
const MAX_PLAYER_SEAT = 3; // player seats are 0-3 (2v2 rooms)
// Control characters (C0, DEL, C1), zero-width and invisible format characters, line and paragraph separators, and
// every bidirectional override, embedding and isolate (U+202A-202E, U+2066-2069, U+200E/200F, U+061C), so text and
// names cannot be spoofed visually. Newlines become spaces: chat is one line per message.
const HIDDEN =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;
// Returns the text with hidden characters and extra spaces removed, cut to `max` characters; non-strings become "".
export function cleanChat(value, max = CHAT_MAX) {
  if (typeof value !== 'string') return '';
  const text = value
    .slice(0, max * 8)
    .replace(/[\t\r\n]+/g, ' ')
    .replace(HIDDEN, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(text).slice(0, max).join('').trim();
}
// A player name cleaned like a chat line, cut to CHAT_NAME_MAX characters.
export const cleanName = value => cleanChat(value, CHAT_NAME_MAX);
// True for a chat message id: 1-24 letters, digits, '_' or '-'.
export const validChatId = id => typeof id === 'string' && ID.test(id);
// Spectator chat (user, 2026-12-08). A room hub numbers its spectators 1..WATCH_MAX (multiplayer/cloudflare/hub.mjs)
// and sends a spectator's line with `watch: number` instead of `seat`. Inside the chat a spectator is the sender
// SPECTATOR_SEAT + number (101..108), so player seats (0-3) and spectators never collide; mute and dedupe work alike.
export const SPECTATOR_SEAT = 100,
  WATCH_MAX = 8;
export const spectatorSeat = number =>
  Number.isInteger(number) && number >= 1 && number <= WATCH_MAX ? SPECTATOR_SEAT + number : null;
// True for a spectator sender (SPECTATOR_SEAT + 1 .. SPECTATOR_SEAT + WATCH_MAX).
export const isSpectatorSeat = seat =>
  Number.isInteger(seat) && seat > SPECTATOR_SEAT && seat <= SPECTATOR_SEAT + WATCH_MAX;
export const spectatorNumber = seat => (isSpectatorSeat(seat) ? seat - SPECTATOR_SEAT : null);
// A valid chat sender: a player seat 0-3 or a spectator sender.
export const validSender = seat =>
  (Number.isInteger(seat) && seat >= 0 && seat <= MAX_PLAYER_SEAT) || isSpectatorSeat(seat);
// The sender of a line from a room hub: a player's seat, or a spectator (never both). The hub sets these from the
// socket; anything else is no sender at all.
export function hubChatSender(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return null;
  if (message.watch === undefined)
    return Number.isInteger(message.seat) && message.seat >= 0 && message.seat <= MAX_PLAYER_SEAT ? message.seat : null;
  return message.seat === undefined ? spectatorSeat(message.watch) : null;
}
let counter = 0;
// Short random id (24 characters at most) for a new message; with the seat it identifies a message for de-duplication.
export function newChatId() {
  counter = (counter + 1) % 1e6;
  return (Date.now().toString(36) + counter.toString(36) + Math.random().toString(36).slice(2, 6))
    .slice(0, ID_MAX)
    .replace(/[^A-Za-z0-9]/g, 'x');
}
// A chat frame from the partner (Tag) or the hub (Draft, Collector). Anything that is not exactly this shape is dropped:
// an object (not an array), a valid id, a whole-number seq, and string text of a sane size that is not empty once
// cleaned. Text over 4 x CHAT_MAX is dropped rather than cut, since no honest client sends it.
export function readChatFrame(frame) {
  if (!frame || typeof frame !== 'object' || Array.isArray(frame)) return null;
  const id = frame.id,
    seq = frame.seq,
    text = frame.text;
  if (
    !validChatId(id) ||
    !Number.isSafeInteger(seq) ||
    seq < 0 ||
    typeof text !== 'string' ||
    text.length > CHAT_MAX * 4
  )
    return null;
  const clean = cleanChat(text);
  return clean ? { id, seq, text: clean } : null;
}
// The size of a frame before anything reads it (text from the network, or a frame object a peer delivered).
export function frameTooLarge(raw) {
  if (typeof raw === 'string') return raw.length > CHAT_FRAME_MAX;
  try {
    return JSON.stringify(raw).length > CHAT_FRAME_MAX;
  } catch {
    return true;
  }
}
// Token bucket: CHAT_BURST messages at once, then one per CHAT_EVERY ms. The hub runs the same bucket per seat.
// take() spends a token and says whether the send is allowed; wait() says how many ms until one is.
export class ChatRate {
  constructor(every = CHAT_EVERY, burst = CHAT_BURST) {
    this.every = every;
    this.burst = burst;
    this.tokens = burst;
    this.at = 0;
  }
  take(now = Date.now()) {
    if (this.at) this.tokens = Math.min(this.burst, this.tokens + (now - this.at) / this.every);
    this.at = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
  wait(now = Date.now()) {
    const tokens = this.at ? Math.min(this.burst, this.tokens + (now - this.at) / this.every) : this.tokens;
    return tokens >= 1 ? 0 : Math.ceil((1 - tokens) * this.every);
  }
}
// One room's messages: newest last, at most CHAT_LOG, each {id, seat, mine, text, at, pending, team}. Seats are whole
// numbers from the server or the room (never from a message): 0-3 for players, SPECTATOR_SEAT + n for spectators.
// Names are looked up from the room when drawn. team: a 2v2 team line (only the sender's team got it).
export class ChatLog {
  constructor(limit = CHAT_LOG) {
    this.limit = limit;
    this.items = [];
    this.muted = new Set();
  }
  // True when this message was already added (retransmits are ignored).
  has(id, seat) {
    return this.items.some(message => message.id === id && message.seat === seat);
  }
  // Adds a message and returns it, or null when it is invalid, empty, a duplicate (a pending one is then marked sent) or from a muted seat.
  add({ id, seat, text, at = Date.now(), mine = false, pending = false, team = false }) {
    if (!validChatId(id) || !validSender(seat)) return null;
    const clean = cleanChat(text);
    if (!clean) return null;
    const known = this.items.find(message => message.id === id && message.seat === seat);
    if (known) {
      if (known.pending && !pending) known.pending = false;
      return null;
    }
    if (!mine && this.muted.has(seat)) return null;
    const item = {
      id,
      seat,
      mine: !!mine,
      text: clean,
      at: Number.isFinite(at) ? at : Date.now(),
      pending: !!pending,
      ...(team === true ? { team: true } : {})
    };
    this.items.push(item);
    this.items.sort((a, b) => a.at - b.at);
    if (this.items.length > this.limit) this.items.splice(0, this.items.length - this.limit);
    return item;
  }
  // Hides this seat's messages and ignores new ones until unmuted (your own messages stay).
  mute(seat) {
    if (Number.isInteger(seat)) {
      this.muted.add(seat);
      this.items = this.items.filter(message => message.mine || message.seat !== seat);
    }
  }
  unmute(seat) {
    this.muted.delete(seat);
  }
  clear() {
    this.items = [];
    this.muted.clear();
  }
  recent(count = CHAT_HISTORY) {
    return this.items.slice(-count);
  }
}
// Unread count and the once-per-10-seconds alert (a short sound and a badge pulse).
// arrive() returns true when an alert should play (at most once per `quiet` ms).
export class ChatUnread {
  constructor(quiet = 10000) {
    this.quiet = quiet;
    this.count = 0;
    this.alertAt = -Infinity;
  }
  arrive(now = Date.now()) {
    this.count++;
    if (now - this.alertAt < this.quiet) return false;
    this.alertAt = now;
    return true;
  }
  clear() {
    this.count = 0;
  }
}
// A chat report rides the behaviour-flag channel (replays.js uploadBehaviour → replays Worker /v1/replays). That
// channel takes replay records only, so the report is an empty replay (no decks, no responses) whose behaviourReport
// holds the payload: {kind:'chat-report', via, room, reporter, muted, messages:[{seat,name,mine,text,at}]} as plain
// JSON strings. multiplayer/replays/worker.mjs validate() accepts it (android/test_online_chat_nov30.mjs).
// Builds the empty replay record that carries a chat report; the caller fills record.behaviourReport.
export function chatReportRecord(build = '') {
  return {
    record: {
      format: 'ygo-replay',
      version: 1,
      core: 'ocgcore-wasm-0.1.2',
      build: String(build).slice(0, 32),
      at: Date.now(),
      start: [[], [], 0, 0, 0, 0, [], [], '', 0, 0],
      responses: [],
      ended: false,
      chatReport: true
    },
    description: 'Online chat report'
  };
}
