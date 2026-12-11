// Durable Objects behind the room WebSockets (/v3/hub, /v3/draft/hub, /v3/collector/hub; worker.mjs, registry/collector.mjs pick the object).
//   TagHub    one per Tag room (object name = room code, binding TAG_HUB). Relays frames between the two seats; stores nothing but
//             'emptySince' and 'admin-report'.
//   MatchHub  one per Draft or Ultimate Collector room (binding MATCH_HUB, see wrangler.jsonc). Orders both players'
//             duel responses, keeps the turn clock and disconnect allowance, and reports results to the registry (collector.mjs).
// The client side is android/web/hub-socket.js and the tag/draft/collector UIs. Sockets arrive already authenticated: the registry checked the seat
// token (or spectator watch key) and passes the result as X-Seat / X-Watch / X-Room / X-Hub-Summary headers, which clients cannot forge because the
// registry deletes theirs first. The Worker itself speaks no JSON to clients except the frames below.
// WebSocket frames (JSON text) from hubs: {hub:'welcome'|'peer'|'watchers'|'host'|'chat'|'admin'|'watch-full'} (Tag) and {t:'sync'|'ev'|'room'|
// 'presence'|'chat'|'emote'|'admin'|'reject'|'desync'|'watch-full'} (Match). Close codes: 1009 packet too large, 4001 replaced by a newer
// connection or too many spectators (clients must not reconnect), 4003 went silent, 1011 error. A text "ping" gets "pong" from the runtime without waking
// the object (setWebSocketAutoResponse), so idle sockets cost nothing.
// Per-room WebSocket hubs. One socket per player replaces signalling polls and Draft/Collector polls: a connect is
// one Worker request, idle sockets hibernate, and the runtime answers "ping" without waking the object.
// JSON answer for the internal requests the registry makes (not for players).
const reply = (status, data) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
// A socket that stopped pinging this long ago is treated as gone. Hidden pages ping about once a minute.
export const STALE_SOCKET = 75000;
// How long a Tag room must have had nobody connected before the registry may delete it (Registry.pruneEmpty).
// An hour since 2026-11-27 (user: only close online rooms after 1h of no activity); was 10 minutes.
export const EMPTY_FOR = 3600000;
// A connected socket that has not pinged for this long is treated as gone by the room's presence check only.
export const PRESENCE_SILENCE = 600000;
// Spectators (user, 2026-12-07: "add the ability to spectate online rooms for any gamemode. Joining full rooms
// automatically makes you a spectator"). A spectator socket carries the 'watch' tag, never a seat: it never counts as a
// player for presence, seats or the clock, and it cannot act. WATCH_MAX per room; one more is
// told so ({hub|t:'watch-full'}) and closed with 4001, which stops the client's reconnects. A spectator's "need"
// (Tag: it missed a frame) reaches the host at most once per WATCH_NEED_EVERY.
// Spectator chat (user, 2026-12-08: "also allow spectators to join the chat of a room they are spectating"): the hub
// gives each spectator socket a number (1..WATCH_MAX, the lowest free one), kept in its attachment. Spectators have no
// name, so a spectator's line carries `watch: number` instead of a seat and clients show it as a spectator. The number
// is the socket's own record, never a field of the message. Spectators read and write the room's chat with the same
// cleaning and rate as players, and never receive a 2v2 team line.
export const WATCH_MAX = 8,
  WATCH_NEED_EVERY = 5000;
// Shared base: seat sockets (tag 'seat0'/'seat1'...), spectator sockets (tag 'watch'), replace-on-reconnect, ping staleness and chat limits.
class Hub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    ctx.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  // Open spectator sockets.
  watchers() {
    return this.ctx.getWebSockets('watch').filter(ws => ws.readyState === 1);
  }
  // Lowest free spectator number 1..WATCH_MAX (0 = none free).
  watcherNumber() {
    const used = new Set(this.watchers().map(ws => ws.deserializeAttachment()?.n));
    for (let n = 1; n <= WATCH_MAX; n++) if (!used.has(n)) return n;
    return 0;
  }
  // Accepts a spectator, or tells one past WATCH_MAX that the room is full of spectators.
  acceptWatcher(full) {
    const [client, server] = Object.values(new WebSocketPair());
    const over = this.watchers().length >= WATCH_MAX,
      n = over ? 0 : this.watcherNumber();
    this.ctx.acceptWebSocket(server, over ? ['watch-over'] : ['watch']);
    server.serializeAttachment({ watch: true, at: Date.now(), ...(over ? { over: true } : { n }) });
    if (over) {
      try {
        server.send(JSON.stringify(full));
        server.close(4001, 'Too many spectators');
      } catch {}
    }
    return {
      server: over ? null : server,
      response: new Response(null, {
        status: 101,
        webSocket: client,
        headers: { 'Sec-WebSocket-Protocol': 'shadowrun' }
      })
    };
  }
  // Sends a frame (object or ready JSON text) to every spectator socket.
  tellWatchers(data) {
    const text = typeof data === 'string' ? data : JSON.stringify(data);
    for (const ws of this.watchers())
      try {
        ws.send(text);
      } catch {}
  }
  // Live sockets of a seat, not counting ones already replaced by a newer connection.
  sockets(seat) {
    return this.ctx
      .getWebSockets('seat' + seat)
      .filter(ws => ws.readyState === 1 && !ws.deserializeAttachment()?.replaced);
  }
  // True when the seat has at least one live socket.
  online(seat) {
    return this.sockets(seat).length > 0;
  }
  // Closes a seat's older sockets with 4001 when the same seat connects again (marked `replaced` so their close handler does nothing).
  replace(seat) {
    for (const old of this.sockets(seat)) {
      old.serializeAttachment({ ...old.deserializeAttachment(), replaced: true });
      old.close(4001, 'Replaced connection');
    }
  }
  // Accepts a new player socket for the seat; the attachment holds {seat, at}.
  accept(seat) {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, ['seat' + seat]);
    server.serializeAttachment({ seat, at: Date.now() });
    return {
      server,
      response: new Response(null, {
        status: 101,
        webSocket: client,
        headers: { 'Sec-WebSocket-Protocol': 'shadowrun' }
      })
    };
  }
  // Half-open sockets never fire a close event, so the waiting player asks.
  // True when a seat had sockets that stopped answering pings and were closed (4003).
  stale(seat, now = Date.now(), limit = STALE_SOCKET) {
    const silent = [];
    for (const ws of this.sockets(seat)) {
      const last = this.ctx.getWebSocketAutoResponseTimestamp?.(ws)?.getTime() || ws.deserializeAttachment()?.at || now;
      if (now - last >= limit) silent.push(ws);
    }
    for (const ws of silent) {
      ws.serializeAttachment({ ...ws.deserializeAttachment(), replaced: true });
      try {
        ws.close(4003, 'Connection went silent');
      } catch {}
    }
    return silent.length > 0;
  }
  // A socket error closes that socket (1011); the close handler does the rest.
  webSocketError(ws) {
    try {
      ws.close(1011, 'Hub connection error');
    } catch {}
  }
  // Chat rate (CHAT_BURST at once, then one per CHAT_EVERY ms) per sender key: 's'+seat or 'w'+spectator number.
  chatTake(key, now = Date.now()) {
    const rates = (this.chatRates ??= {}),
      b = (rates[key] ??= { tokens: CHAT_BURST, at: now });
    b.tokens = Math.min(CHAT_BURST, b.tokens + (now - b.at) / CHAT_EVERY);
    b.at = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }
  // The room's recent chat, in this object's memory only (gone when the hub sleeps, never written to storage).
  remember(line) {
    const history = (this.chatLog ??= []);
    history.push(line);
    if (history.length > CHAT_HISTORY) history.splice(0, history.length - CHAT_HISTORY);
  }
}
// A chat frame as text: oversized ones are dropped before parsing, prototype keys never survive, only objects pass.
function parseChat(raw) {
  if (typeof raw !== 'string' || raw.length > CHAT_FRAME_MAX) return null;
  let v;
  try {
    v = JSON.parse(raw, (key, value) =>
      key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : value
    );
  } catch {
    return null;
  }
  return v && typeof v === 'object' && !Array.isArray(v) && v.t === 'chat' ? v : null;
}
// The only fields a chat frame may give: a valid id, a whole-number seq and text that is not empty once cleaned.
function chatLine(v) {
  const id = v?.id,
    seq = v?.seq;
  if (
    typeof id !== 'string' ||
    !CHAT_ID.test(id) ||
    !Number.isSafeInteger(seq) ||
    seq < 0 ||
    typeof v.text !== 'string' ||
    v.text.length > CHAT_MAX * 4
  )
    return null;
  const text = cleanChat(v.text);
  return text ? { id, seq, text } : null;
}

// Tag rooms: forwards frames between seats, including WebRTC signalling. Traffic is never stored: the sender keeps
// unacknowledged frames and resends them when the partner returns.
export class TagHub extends Hub {
  async fetch(request) {
    // Player sockets keep their /v3/hub URL, so only the registry's admin call reaches this path (admin.mjs).
    if (new URL(request.url).pathname === '/admin') return this.admin(await request.json());
    // The room registry asks before deleting a room left empty. A player still in the room counts as connected, whatever
    // screen they are on (Discord, 2026-11-18: a room expired while one player edited a deck and the other was away; a
    // background tab pings about once a minute, so the 75-second silence rule used to close its socket here). Only a
    // socket that closed, or stayed silent for PRESENCE_SILENCE, counts as gone, and the room counts as empty only once
    // nobody has been connected for EMPTY_FOR: the first empty answer starts the count and any connect clears it.
    // The registry asks whether a seat is held before giving a lobby seat to a new joiner. As for presence, a quiet
    // background tab still holds its seat; only a closed socket, or one silent for PRESENCE_SILENCE, counts as gone.
    if (new URL(request.url).pathname === '/seat') {
      const seat = Number((await request.json().catch(() => ({}))).seat);
      if (seat !== 0 && seat !== 1) return reply(400, { error: 'Invalid seat.' });
      this.stale(seat, Date.now(), PRESENCE_SILENCE);
      return reply(200, { online: this.online(seat) });
    }
    if (new URL(request.url).pathname === '/presence') {
      const now = Date.now();
      this.stale(0, now, PRESENCE_SILENCE);
      this.stale(1, now, PRESENCE_SILENCE);
      if (this.online(0) || this.online(1)) {
        await this.ctx.storage.delete('emptySince');
        return reply(200, { occupied: true });
      }
      const since = await this.ctx.storage.get('emptySince');
      if (since == null) {
        await this.ctx.storage.put('emptySince', now);
        return reply(200, { occupied: true });
      }
      return reply(200, { occupied: now - since < EMPTY_FOR });
    }
    // Spectators (registry.mjs checks the room's watch key). Only the host (seat 0) runs the reference duel, so it sends
    // what spectators see ({"watch":...} frames); it hears how many there are, and `need` when it should send everything.
    if (request.headers.get('X-Watch') === '1') {
      const { server, response } = this.acceptWatcher({ hub: 'watch-full' });
      // chat:1 says this hub carries spectator chat; me is this spectator's number; chatLog the room's recent lines.
      if (server) {
        server.send(
          JSON.stringify({
            hub: 'welcome',
            watch: true,
            host: this.online(0),
            chat: 1,
            me: server.deserializeAttachment().n,
            chatLog: this.chatLog || []
          })
        );
        this.tell(0, { hub: 'watchers', count: this.watchers().length, need: true });
      }
      return response;
    }
    const seat = Number(request.headers.get('X-Seat'));
    if (seat !== 0 && seat !== 1) return reply(403, { error: 'Invalid seat.' });
    await this.ctx.storage.delete('emptySince');
    this.replace(seat);
    const { server, response } = this.accept(seat);
    // The registry names the room (X-Room), so the host's socket can report leaving (webSocketClose, Discord Dec 10).
    const room = request.headers.get('X-Room');
    if (seat === 0 && /^[A-Z2-9]{5}$/.test(room || ''))
      server.serializeAttachment({ ...server.deserializeAttachment(), room });
    const watching = this.watchers().length,
      spectatorLines = (this.chatLog || []).filter(x => x.watch !== undefined);
    // A player hears the partner's chat over the partner link; the hub adds only what spectators said (chatLog).
    server.send(
      JSON.stringify({
        hub: 'welcome',
        seat,
        peer: this.online(1 - seat),
        ...(seat === 0 && watching ? { watchers: watching } : {}),
        chat: 1,
        ...(spectatorLines.length ? { chatLog: spectatorLines } : {})
      })
    );
    if (seat === 0 && watching) this.tellWatchers({ hub: 'host', online: true });
    this.tell(1 - seat, { hub: 'peer', online: true });
    return response;
  }
  // Sends a JSON frame to a Tag seat's sockets.
  // Sends a JSON frame to every live socket of one seat.
  tell(seat, data) {
    for (const ws of this.sockets(seat))
      try {
        ws.send(JSON.stringify(data));
      } catch {}
  }
  webSocketMessage(ws, message) {
    const attachment = ws.deserializeAttachment();
    if (attachment?.replaced) return;
    if (attachment?.watch) {
      // A spectator asks for a full picture ("need"), at most once per WATCH_NEED_EVERY, and may chat; nothing else it sends goes anywhere.
      if (message === 'need' && Date.now() - (attachment.needAt || 0) >= WATCH_NEED_EVERY) {
        ws.serializeAttachment({ ...attachment, needAt: Date.now() });
        this.tell(0, { hub: 'watchers', count: this.watchers().length, need: true });
      } else if (!attachment.over && typeof message === 'string' && message.startsWith('{"t":"chat"'))
        this.chat(ws, attachment, message);
      return;
    }
    if (typeof message !== 'string' || message.length > 1048576) {
      ws.close(1009, 'Packet too large');
      return;
    }
    // The host's spectator frames go to spectators only, never to the partner.
    if (message.startsWith('{"watch"')) {
      if (attachment.seat === 0) this.tellWatchers(message);
      return;
    }
    // A player's own chat line, copied for spectators (the partner has it over the partner link already).
    if (message.startsWith('{"t":"chat"')) {
      this.chat(ws, attachment, message);
      return;
    }
    const other = 1 - attachment.seat;
    if (message === 'check') {
      if (this.stale(other)) this.tell(attachment.seat, { hub: 'peer', online: false });
      return;
    }
    // The host's answer to the room tool: the run's state and the last action it applied. Kept for the tool, never forwarded.
    if (attachment.seat === 0 && message.startsWith('{"adminReport"')) {
      try {
        const report = JSON.parse(message).adminReport;
        if (report && typeof report === 'object') this.ctx.storage.put('admin-report', { ...report, at: Date.now() });
      } catch {}
      return;
    }
    // Frames from the hub itself carry a top-level "hub" key (welcome, peer, chat, admin...). A partner frame never does,
    // so one that tries is dropped: a player cannot pass a line off as a spectator's or as a room tool action. Partner
    // frames ({s,t,q,a,d}) almost never hold a "hub" key or a \u escape (which could spell one), so the parse below
    // almost never runs.
    if (/"hub"\s*:/.test(message) || message.includes('\\u')) {
      let v;
      try {
        v = JSON.parse(message);
      } catch {
        return;
      }
      if (v && typeof v === 'object' && Object.hasOwn(v, 'hub')) return;
    }
    for (const peer of this.sockets(other))
      try {
        peer.send(message);
      } catch {}
  }
  // Chat (user, 2026-12-08). A spectator's line goes to both players and every spectator; a player's copy goes to
  // spectators only. The sender is the socket's seat or spectator number, never a field of the message.
  chat(ws, attachment, raw) {
    const line = chatLine(parseChat(raw));
    if (!line) return;
    const watch = attachment.watch === true,
      n = attachment.n;
    if (watch && !(Number.isInteger(n) && n >= 1 && n <= WATCH_MAX)) return;
    const seat = attachment.seat;
    if (!watch && seat !== 0 && seat !== 1) return;
    const now = Date.now();
    if (!this.chatTake(watch ? 'w' + n : 's' + seat, now)) return;
    const out = { hub: 'chat', ...(watch ? { watch: n } : { seat }), ...line, at: now };
    this.remember(out);
    if (watch) {
      this.tell(0, out);
      this.tell(1, out);
    }
    this.tellWatchers(out);
  }
  // Room tool actions go to both seats: each shows text and emotes itself, and the host alone applies duel and run
  // changes, which then reach the guest through the duel log or the next view, so the two devices never disagree.
  async admin(action) {
    const online = [this.online(0), this.online(1)];
    if (action.kind !== 'info') {
      if (!online[0] && !online[1]) return reply(409, { error: 'Neither player is connected to the room.', online });
      for (const seat of [0, 1]) this.tell(seat, { hub: 'admin', action });
    } else this.tell(0, { hub: 'admin', action });
    return reply(200, { online, report: (await this.ctx.storage.get('admin-report')) ?? null });
  }
  // A socket closed: closes our end too, then tells the host the new spectator count, or the partner that this seat went
  // offline; when the host's last socket goes, spectators and the registry hear it too.
  webSocketClose(ws) {
    const attachment = ws.deserializeAttachment();
    try {
      ws.close(1000, 'Connection closed');
    } catch {}
    if (attachment?.over) return;
    if (attachment?.watch) {
      this.tell(0, { hub: 'watchers', count: this.watchers().filter(x => x !== ws).length });
      return;
    }
    if (attachment?.replaced) return;
    this.tell(1 - attachment.seat, { hub: 'peer', online: false });
    if (attachment.seat === 0 && !this.online(0)) {
      this.tellWatchers({ hub: 'host', online: false });
      // Discord Dec 10 (JP): finished Tag runs stayed in the room list and spectators only saw "Waiting for the host to
      // connect". The registry hears when the host leaves (one request per host disconnect) and hides a started room
      // whose host has been away HOST_AWAY_HIDE (registry.mjs); the host's next hub connect clears it.
      if (attachment.room && this.env?.ROOMS)
        return this.env.ROOMS.get(this.env.ROOMS.idFromName('rooms-v1'))
          .fetch(
            new Request('https://rooms/host-away', {
              method: 'POST',
              body: JSON.stringify({ code: attachment.room, at: Date.now() })
            })
          )
          .catch(() => {});
    }
  }
}

// Draft and Collector rooms. Orders each duel's responses, runs the turn clock and disconnect allowance from socket
// presence, and reports results to the registry, which still owns players, decks and match state. The clock starts
// only after a grace period, so slow links do not pay for transit, and a short drop costs nothing.
// Timings in ms. TURN_TIME = one turn's clock per player; DISCONNECT_ALLOWANCE = total time a player may be offline in a match; HANDOFF_GRACE = delay
// before a clock starts after control changes hands; DROP_GRACE = a drop shorter than this costs nothing.
export const TURN_TIME = 180000,
  DISCONNECT_ALLOWANCE = 300000,
  HANDOFF_GRACE = 2000,
  DROP_GRACE = 20000;
// Ultimate Collector clock (CITYDRIVER, user 2026-11-24). Each play (a Summon, Set or activation) gives that player's
// clock PLAY_BONUS back. The clock never shows more than TURN_TIME, and one turn earns at most MAX_TURN_BONUS, so a
// long combo turn gets up to twice the usual thinking time and no more. Running out of time loses that duel only.
// A player may ask for PAUSES per match; the opponent must accept within PAUSE_ASK. A pause freezes the turn clock
// and the disconnect allowance for up to PAUSE_TIME and ends early when its asker resumes or makes a play. Asking is
// capped by PAUSE_ASKS and PAUSE_RETRY so declined asks cannot be spammed. Draft rooms keep the old clock.
// Online chat limits, the same as android/web/chat-core.js (android/test_online_chat_nov30.mjs compares the two).
export const CHAT_MAX = 200,
  CHAT_HISTORY = 30,
  CHAT_EVERY = 1500,
  CHAT_BURST = 5,
  CHAT_FRAME_MAX = 2048;
const CHAT_ID = /^[A-Za-z0-9_-]{1,24}$/;
// Control characters, zero-width and invisible format characters, line separators and every bidirectional override,
// embedding and isolate (U+202A-202E, U+2066-2069): names and text cannot be spoofed visually. One line per message.
const CHAT_HIDDEN =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;
// Cleans chat text: one line, no hidden or bidirectional characters, at most `max` characters. Also used by collector.mjs (names).
export function cleanChat(value, max = CHAT_MAX) {
  if (typeof value !== 'string') return '';
  const text = value
    .slice(0, max * 8)
    .replace(/[\t\r\n]+/g, ' ')
    .replace(CHAT_HIDDEN, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(text).slice(0, max).join('').trim();
}
export const PLAY_BONUS = 15000,
  MAX_TURN_BONUS = 180000,
  PAUSES = 2,
  PAUSE_TIME = 180000,
  PAUSE_ASK = 30000,
  PAUSE_ASKS = 5,
  PAUSE_RETRY = 60000;
// Wire responses (engine.js, vendor ocgcore types): idle Summon / Special Summon / Set monster / Set Spell-Trap /
// activate (type 1, actions 0, 1, 3, 4, 5), a Battle Phase activation (type 0, action 0) and a chain activation
// (type 8 with a card index; a pass has none).
// True for a response that is a real play (see the list above); only plays earn the Collector clock bonus.
export function isPlay(r) {
  if (!r || typeof r !== 'object') return false;
  if (r.type === 1) return [0, 1, 3, 4, 5].includes(r.action);
  if (r.type === 0) return r.action === 0;
  if (r.type === 8) return Number.isInteger(r.index) && r.index >= 0;
  return false;
}
// Rows written (2026-11-11): the free tier allows 100,000 a day across every Worker, and a put, a delete and a
// setAlarm each cost one. A duel's newest responses ride inside the meta row (`open`), so a response costs one row;
// every EVENT_CHUNK responses they move into one chunk row, and a new game deletes a few chunks, not every event.
// Rooms stored before this keep their `e:` rows, which are still read and cleared.
export const EVENT_CHUNK = 32,
  CHUNK_BYTES = 262144;
// Storage keys of a MatchHub (live data, names must stay): 'meta' (the room's state row), 'e:<game>:<n>' (old one-row-per-event layout), 'c:<game>:<first n>'
// (a closed chunk of events). The open chunk lives inside 'meta'.
const eventKey = (game, n) => `e:${game}:${String(n).padStart(6, '0')}`,
  chunkKey = (game, from) => `c:${game}:${String(from).padStart(6, '0')}`;
// 2v2 Draft rooms (2026-11-26) have four seats; the registry's summary carries `size`. Seats are indices 0..size-1,
// and a reported seat stands for its team (the registry knows the teams). Two-seat rooms behave exactly as before.
// Team chat (POKE2950 on Discord, user 2026-12-08): the summary of a 2v2 room also carries `teams`, seat -> team (0 or
// 1), from the registry's room.teams (collector-rules.js teamOf). The host can move players between teams in the lobby,
// so the hub takes the newest summary each time (every connect and every nudge) and keeps it in meta.teams.
const seatList = n => Array.from({ length: n }, (_, i) => i);
const validTeams = t => Array.isArray(t) && t.length === 4 && t.every(x => x === 0 || x === 1);
export class MatchHub extends Hub {
  // Seats in the room: 4 for 2v2 Draft, otherwise 2.
  size() {
    return this.meta?.size === 4 ? 4 : 2;
  }
  // An actor is a seat index or null (nobody).
  validActor(x) {
    return x === null || (Number.isInteger(x) && x >= 0 && x < this.size());
  }
  // Clock and result votes: both seats in a two-seat room; in a 2v2 room every seat online now, and at least two.
  agreed(votes, same) {
    const n = this.size();
    if (n === 2) {
      const a = votes[0],
        b = votes[1];
      return a !== undefined && b !== undefined ? (same(a, b) ? 'yes' : 'no') : null;
    }
    const online = seatList(n).filter(seat => this.online(seat));
    if (online.length < 2 || online.some(seat => votes[seat] === undefined)) return null;
    const first = votes[online[0]];
    return online.every(seat => same(votes[seat], first)) ? 'yes' : 'no';
  }
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const m = (this.meta = (await ctx.storage.get('meta')) || null);
      // The pending alarm is read back rather than stored, so arming one never rewrites the meta row.
      if (m) {
        m.open ??= [];
        m.openFrom ??= m.count;
        m.openBytes ??= 0;
        m.alarmAt = (await ctx.storage.getAlarm()) ?? null;
      }
    });
  }
  async fetch(request) {
    const summary = request.headers.get('X-Hub-Summary');
    // Player sockets keep their /v3/... URL, so only the registry's admin call reaches this path (admin.mjs).
    if (new URL(request.url).pathname === '/admin') return this.admin(await request.json());
    if (request.headers.get('X-Hub-Sync')) {
      await this.apply(await request.json());
      return reply(200, { ok: true });
    }
    // Spectators (collector.mjs checks the room's watch key) hear the duel's events, the room's phase, presence and emotes,
    // and ask for the log with a hello like a player. They never act, never count as a seat, and get no chat.
    if (request.headers.get('X-Watch') === '1') {
      if (!summary) return reply(403, { error: 'Invalid hub session.' });
      await this.apply(JSON.parse(summary));
      return this.acceptWatcher({ t: 'watch-full' }).response;
    }
    const seat = Number(request.headers.get('X-Seat'));
    if (!(Number.isInteger(seat) && seat >= 0 && seat < 4) || !summary) return reply(403, { error: 'Invalid seat.' });
    await this.apply(JSON.parse(summary));
    this.replace(seat);
    const { response } = this.accept(seat);
    // A seat that was already online changes nothing worth storing: clock and allowance charges are recomputed from
    // the stored marks, so only coming back from offline needs a write.
    if (this.meta) {
      const m = this.meta;
      this.settle();
      const back = m.offlineAt[seat] !== null || m.chargedAt[seat] !== null;
      m.offlineAt[seat] = null;
      m.chargedAt[seat] = null;
      if (back) await this.save();
      await this.arm();
      this.presence();
    }
    return response;
  }
  // Idempotent, because it arrives both from the registry and with every connection.
  // Takes the registry's room summary {kind, code, phase, game, players, size?, teams?, actor, nudge?} (sent by X-Hub-Sync and with every connect); phase 'complete' wipes the hub's storage.
  async apply(s) {
    const now = Date.now();
    if (s.phase === 'complete') {
      this.broadcast({ t: 'room', phase: s.phase, game: s.game });
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      this.meta = null;
      this.chatLog = null;
      this.chatRates = null;
      return;
    }
    const n = s.size === 4 ? 4 : 2,
      teams = n === 4 && validTeams(s.teams) ? [...s.teams] : null,
      m = (this.meta ??= {
        kind: s.kind,
        code: s.code,
        phase: s.phase,
        game: 0,
        players: s.players,
        ...(n === 4 ? { size: 4 } : {}),
        ...(teams ? { teams } : {}),
        actor: null,
        turn: 1,
        turnLeft: Array(n).fill(TURN_TIME),
        clockAt: now,
        count: 0,
        votes: {},
        clockVotes: {},
        disconnectLeft: Array(n).fill(DISCONNECT_ALLOWANCE),
        offlineAt: Array(n).fill(null),
        chargedAt: Array(n).fill(null),
        alarmAt: null,
        open: [],
        openFrom: 0,
        openBytes: 0
      });
    // New teams (a lobby move) cost one row, so team lines never follow an old lineup after the hub sleeps.
    const newTeams = m.size === 4 && teams && JSON.stringify(teams) !== JSON.stringify(m.teams);
    if (newTeams) m.teams = teams;
    const changed = m.phase !== s.phase || m.game !== s.game || m.players !== s.players;
    if (!changed) {
      if (newTeams) await this.save();
      // Ready flags, the chooser and scores live in the registry; a nudge is all the clients need.
      if (s.nudge && s.nudge !== this.nudge) {
        this.nudge = s.nudge;
        this.broadcast({ t: 'room', phase: s.phase, game: s.game });
      }
      return;
    }
    this.settle(now);
    m.players = s.players;
    m.phase = s.phase;
    // A pause ends with its duel; the pauses left last the whole match.
    if (m.pause) {
      m.pause.until = null;
      m.pause.by = null;
      m.pause.from = null;
      m.pause.ask = null;
    }
    if (s.phase === 'duel' && s.game !== m.game) {
      await this.clearEvents(m.game);
      m.game = s.game;
      m.count = 0;
      m.open = [];
      m.openFrom = 0;
      m.openBytes = 0;
      m.actor = s.actor;
      m.turn = 1;
      m.turnLeft = Array(this.size()).fill(TURN_TIME);
      m.bonusLeft = Array(this.size()).fill(MAX_TURN_BONUS);
      m.clockAt = now + HANDOFF_GRACE;
      m.votes = {};
      m.clockVotes = {};
      m.reported = false;
    } else m.game = s.game;
    // A player who never reached the hub is offline, or nothing would ever charge them.
    for (let seat = 0; seat < m.players; seat++)
      if (!this.online(seat) && m.offlineAt[seat] === null) m.offlineAt[seat] = now;
    await this.save();
    await this.arm();
    this.broadcast({ t: 'room', phase: s.phase, game: s.game });
  }
  // Deletes a game's stored events, both the legacy one-per-row `e:` keys and the `c:` chunks, 128 keys per call.
  async clearEvents(game) {
    for (const prefix of [`c:${game}:`, `e:${game}:`])
      for (;;) {
        const keys = [...(await this.ctx.storage.list({ prefix, limit: 128 })).keys()];
        if (!keys.length) break;
        await this.ctx.storage.delete(keys);
      }
  }
  // Every stored event of the current game from n on, in order: legacy `e:` rows, closed chunks, then the open chunk.
  async eventsFrom(from) {
    const m = this.meta,
      game = m.game,
      out = [];
    if (from < m.openFrom) {
      for (const [key, value] of await this.ctx.storage.list({ prefix: `e:${game}:`, start: eventKey(game, from) })) {
        const n = Number(key.split(':')[2]);
        if (n >= from && n < m.openFrom) out[n - from] = value;
      }
      for (const [key, events] of await this.ctx.storage.list({ prefix: `c:${game}:` })) {
        const start = Number(key.split(':')[2]);
        events.forEach((value, i) => {
          const n = start + i;
          if (n >= from && n < m.openFrom) out[n - from] = value;
        });
      }
    }
    m.open.forEach((value, i) => {
      const n = m.openFrom + i;
      if (n >= from) out[n - from] = value;
    });
    return out.filter(Boolean);
  }
  // Event number n of the current game (from the open chunk in memory when it is there).
  async eventAt(n) {
    const m = this.meta;
    if (n >= m.openFrom) return m.open[n - m.openFrom];
    return (await this.eventsFrom(n))[0];
  }
  // Writes the meta row ('meta', the room's whole state) and any extra rows in one storage put.
  save(extra = {}) {
    return this.ctx.storage.put({ meta: this.meta, ...extra });
  }
  // Spectators hear everything players do except 2v2 team chat lines (watchers=false).
  broadcast(data, watchers = true) {
    const text = JSON.stringify(data);
    for (const seat of seatList(this.size()))
      for (const ws of this.sockets(seat))
        try {
          ws.send(text);
        } catch {}
    if (watchers) this.tellWatchers(text);
  }
  // Clock fields every presence/event frame carries so clients can show timers.
  clock() {
    const m = this.meta;
    return { actor: m.actor, turn: m.turn, turnLeft: m.turnLeft, clockAt: m.clockAt, now: Date.now() };
  }
  // `pause` is new (2026-11-24) and only in Collector rooms; older clients ignore it, newer ones show the Pause option only
  // when it is there.
  presenceData() {
    const m = this.meta;
    return {
      online: seatList(this.size()).map(seat => this.online(seat)),
      offlineAt: m.offlineAt,
      chargedAt: m.chargedAt,
      disconnectLeft: m.disconnectLeft,
      grace: DROP_GRACE,
      ...this.clock(),
      ...(m.kind === 'collector' ? { pause: this.pauseView() } : {})
    };
  }
  // The Collector pause record in meta, made on first use: the running pause (until, by, from), a pending ask, and per
  // seat the pauses left, asks left and the time of the next allowed ask.
  pauseState() {
    const m = this.meta;
    return (m.pause ??= {
      until: null,
      by: null,
      from: null,
      ask: null,
      left: [PAUSES, PAUSES],
      asks: [PAUSE_ASKS, PAUSE_ASKS],
      retryAt: [0, 0]
    });
  }
  // The pause record as sent to clients, plus the pause length.
  pauseView() {
    const p = this.pauseState();
    return {
      until: p.until,
      by: p.by,
      from: p.from,
      ask: p.ask,
      left: p.left,
      asks: p.asks,
      retryAt: p.retryAt,
      time: PAUSE_TIME
    };
  }
  // The earliest moment the turn clock may run again: a hand-off grace, or the end of an accepted pause.
  clockFrom(at) {
    const until = this.meta.pause?.until;
    return until && until > at ? until : at;
  }
  // Tells every socket who is online, the disconnect allowances and the clock.
  presence() {
    this.broadcast({ t: 'presence', ...this.presenceData() });
  }
  // Charge everything owed up to now, then advance the marks so the same time is never charged twice.
  // Time inside an accepted pause is marked as charged without costing allowance.
  settle(now = Date.now()) {
    const m = this.meta;
    if (!m || m.players < this.size()) return;
    const free = Math.min(now, m.pause?.until || 0);
    for (let seat = 0; seat < this.size(); seat++) {
      const since = m.offlineAt[seat];
      if (since === null) continue;
      let from = Math.max(since + DROP_GRACE, m.chargedAt[seat] ?? 0);
      if (free > from) {
        m.chargedAt[seat] = free;
        from = free;
      }
      if (now > from) {
        m.disconnectLeft[seat] -= now - from;
        m.chargedAt[seat] = now;
      }
    }
    const waiting = m.offlineAt.some(t => t !== null);
    if (m.phase === 'duel' && m.actor !== null && !waiting && now > m.clockAt) m.turnLeft[m.actor] -= now - m.clockAt;
    m.clockAt = Math.max(m.clockAt, now);
  }
  // Reports a forfeit, a lost duel (Collector timeout) or a double loss when someone's disconnect allowance or turn clock ran out.
  async enforce() {
    const m = this.meta;
    if (!m || m.players < this.size() || m.reported) return;
    const out = m.disconnectLeft.map(t => t <= 0);
    let report = null;
    if (out.every(Boolean)) report = { type: 'both' };
    else if (out.some(Boolean))
      report = { type: 'forfeit', seat: out.indexOf(true), reason: 'Disconnect allowance exhausted' };
    // Collector: the duel is lost, the match goes on (registry hubReport 'timeout'). Draft keeps the forfeit.
    else if (m.phase === 'duel' && m.turnLeft.some(t => t <= 0))
      report = {
        type: m.kind === 'collector' ? 'timeout' : 'forfeit',
        seat: m.turnLeft.findIndex(t => t <= 0),
        reason: 'Turn timer expired'
      };
    if (report) await this.report(report);
  }
  // Posts a result to the registry (POST /hub-report with header X-Hub-Report: 1, only hubs may call it); retries in 5 s on failure.
  async report(data) {
    const m = this.meta;
    m.reported = true;
    await this.save();
    const kind = m.kind,
      name = kind === 'draft' ? 'draft-v1' : 'collectors-v1',
      binding = kind === 'draft' ? this.env.DRAFT : this.env.COLLECTOR;
    try {
      const response = await binding.get(binding.idFromName(name)).fetch('https://internal/hub-report', {
        method: 'POST',
        headers: { 'X-Hub-Report': '1' },
        body: JSON.stringify({ ...data, code: m.code, game: m.game, turns: m.turn })
      });
      if (!response.ok) throw Error('Report refused.');
    } catch {
      if (this.meta) {
        this.meta.reported = false;
        await this.save();
        await this.ctx.storage.setAlarm(Date.now() + 5000);
        this.meta.alarmAt = Date.now() + 5000;
      }
    }
  }
  // Alarms write to storage, so one is set only when it would fire earlier than the one already waiting. A deadline
  // that moved later is re-armed when the older alarm fires.
  deadline(now = Date.now()) {
    const m = this.meta;
    if (!m || m.players < this.size() || m.reported) return null;
    const times = [];
    for (let seat = 0; seat < this.size(); seat++)
      if (m.offlineAt[seat] !== null)
        times.push(
          Math.max(now, m.offlineAt[seat] + DROP_GRACE, m.pause?.until || 0) + Math.max(0, m.disconnectLeft[seat])
        );
    if (m.phase === 'duel' && m.actor !== null && m.offlineAt.every(t => t === null))
      times.push(m.clockAt + Math.max(0, m.turnLeft[m.actor]));
    return times.length ? Math.min(...times) + 50 : null;
  }
  // Sets the alarm to the next deadline unless one at or before it is already set (meta.alarmAt mirrors it).
  async arm() {
    const m = this.meta,
      at = this.deadline();
    if (at === null || (m.alarmAt !== null && m.alarmAt <= at)) return;
    m.alarmAt = at;
    await this.ctx.storage.setAlarm(at);
  }
  // Alarm: drops silent sockets, charges clocks, enforces limits, re-arms.
  async alarm() {
    if (!this.meta) return;
    const m = this.meta;
    m.alarmAt = null;
    let gone = false;
    for (const seat of seatList(this.size()))
      if (this.stale(seat)) {
        gone = true;
        await this.drop(seat);
      }
    this.settle();
    await this.enforce();
    if (!this.meta) return;
    await this.arm();
    if (gone) this.presence();
  }
  // Pause requests (Collector only): {ask:true} from either player, {answer:true|false} from the other one, and
  // {resume:true} from the asker. Each change costs one row and is told to both seats with the clock.
  async pauseMessage(seat, v) {
    const m = this.meta,
      now = Date.now();
    if (m.kind !== 'collector' || m.players < 2) return;
    const p = this.pauseState(),
      paused = p.until !== null && p.until > now,
      asking = p.ask && p.ask.until > now;
    if (v.ask === true) {
      if (paused || asking || p.left[seat] <= 0 || p.asks[seat] <= 0 || now < (p.retryAt[seat] || 0)) return;
      p.ask = { seat, until: now + PAUSE_ASK };
      p.asks[seat]--;
    } else if (typeof v.answer === 'boolean') {
      if (!asking || p.ask.seat === seat) return;
      if (v.answer) {
        this.settle(now);
        p.by = p.ask.seat;
        p.from = now;
        p.until = now + PAUSE_TIME;
        p.left[p.by]--;
        m.clockAt = Math.max(m.clockAt, p.until);
      } else p.retryAt[p.ask.seat] = now + PAUSE_RETRY;
      p.ask = null;
    } else if (v.resume === true) {
      if (!paused || p.by !== seat) return;
      this.settle(now);
      p.until = now;
      m.clockAt = now + HANDOFF_GRACE;
    } else return;
    await this.save();
    await this.arm();
    this.presence();
  }
  // Marks a seat offline (starts its disconnect charge).
  async drop(seat) {
    const m = this.meta;
    if (!m || m.offlineAt[seat] !== null) return;
    this.settle();
    m.offlineAt[seat] = Date.now();
    await this.save();
    await this.arm();
    this.presence();
    if (seatList(this.size()).every(x => !this.online(x))) this.reportAway(m.offlineAt[seat]);
  }
  // Every seat has left (user, 2026-12-10: dead rooms leave the room list). One request to the registry per room that
  // empties, not waited on and not retried: a lost one only keeps the room listed, as before. collector.mjs hubReport.
  reportAway(at) {
    const m = this.meta,
      binding = m?.kind === 'draft' ? this.env?.DRAFT : this.env?.COLLECTOR;
    if (!binding) return;
    const sent = binding
      .get(binding.idFromName(m.kind === 'draft' ? 'draft-v1' : 'collectors-v1'))
      .fetch('https://internal/hub-report', {
        method: 'POST',
        headers: { 'X-Hub-Report': '1' },
        body: JSON.stringify({ type: 'away', code: m.code, at })
      })
      .catch(() => {});
    this.ctx.waitUntil?.(sent);
  }
  // A player's last socket closed: their disconnect allowance starts (drop). Spectators and replaced sockets change nothing.
  async webSocketClose(ws) {
    const attachment = ws.deserializeAttachment();
    try {
      ws.close(1000, 'Connection closed');
    } catch {}
    if (attachment?.watch || attachment?.replaced || !this.meta || this.online(attachment.seat)) return;
    await this.drop(attachment.seat);
  }
  async webSocketMessage(ws, message) {
    const attachment = ws.deserializeAttachment();
    if (attachment?.replaced) return;
    const seat = attachment.seat;
    // A spectator sends its hello (the log from where it is) and chat (user, 2026-12-08); anything else is ignored.
    if (attachment?.watch) {
      if (attachment.over || typeof message !== 'string') return;
      if (message.startsWith('{"t":"chat"')) {
        const c = parseChat(message);
        if (c && this.meta) this.chat(null, c, message, attachment.n);
        return;
      }
      if (message.length > 256) return;
      let v;
      try {
        v = JSON.parse(message);
      } catch {
        return;
      }
      if (v?.t !== 'hello') return;
      if (!this.meta) return ws.send(JSON.stringify({ t: 'room', phase: 'complete' }));
      return this.hello(ws, v, true);
    }
    if (typeof message !== 'string' || message.length > 65536) {
      ws.close(1009, 'Packet too large');
      return;
    }
    // Chat (2026-11-30): an oversized chat frame is dropped before it is parsed; the room carries on.
    if (message.length > CHAT_FRAME_MAX && message.startsWith('{"t":"chat"')) return;
    // Players' answers are stored and sent on to the other seats, so keys that could reach a prototype are dropped here.
    let v;
    try {
      v = JSON.parse(message, (key, value) =>
        key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : value
      );
    } catch {
      return;
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return;
    const m = this.meta;
    if (!m) return ws.send(JSON.stringify({ t: 'room', phase: 'complete' }));
    if (v.t === 'chat') return this.chat(seat, v, message);
    if (v.t === 'hello') return this.hello(ws, v);
    // Client asks whether the others are still there: silent seats are dropped, otherwise it gets the current presence.
    if (v.t === 'check') {
      let gone = false;
      for (const other of seatList(this.size()))
        if (other !== seat && this.stale(other)) {
          gone = true;
          await this.drop(other);
        }
      if (!gone) ws.send(JSON.stringify({ t: 'presence', ...this.presenceData() }));
      return;
    }
    // Emotes: only during a duel, only these three, at most one per 1.5 s per seat.
    if (v.t === 'emote') {
      if (m.phase !== 'duel' || v.game !== m.game || !['❤️', '😜', '🍆'].includes(v.emoji)) return;
      const at = Date.now();
      this.lastEmote ??= {};
      if (at - (this.lastEmote[seat] || 0) < 1500) return;
      this.lastEmote[seat] = at;
      this.broadcast({ t: 'emote', seat, emoji: v.emoji });
      return;
    }
    if (v.game !== m.game || m.phase !== 'duel')
      return ws.send(JSON.stringify({ t: 'room', phase: m.phase, game: m.game }));
    if (v.t === 'r') return this.response(ws, seat, v);
    if (v.t === 'rs') return this.responses(ws, seat, v);
    // Pause requests are handled by pauseMessage (Collector only).
    if (v.t === 'pause') return this.pauseMessage(seat, v);
    // Both seats (all online seats in 2v2) must report the same {number, turn, actor}; only then does the hub move its turn clock, so one client cannot move it.
    if (v.t === 'clock') {
      if (v.number !== m.count || !Number.isInteger(v.turn) || v.turn < 1 || !this.validActor(v.actor)) return;
      this.settle();
      m.clockVotes[seat] = { number: v.number, turn: v.turn, actor: v.actor };
      const a = m.clockVotes[seat];
      if (
        this.agreed(m.clockVotes, (x, y) => x.number === y.number && x.turn === y.turn && x.actor === y.actor) === 'yes'
      ) {
        if (m.turn !== a.turn) {
          m.turn = a.turn;
          m.turnLeft = Array(this.size()).fill(TURN_TIME);
          m.bonusLeft = Array(this.size()).fill(MAX_TURN_BONUS);
        }
        m.actor = a.actor;
        m.clockAt = this.clockFrom(Date.now() + HANDOFF_GRACE);
        await this.save();
        await this.arm();
        this.broadcast({ t: 'presence', ...this.presenceData() });
      } else await this.save();
      return;
    }
    // Result vote {t:'result', winner: 0|1|2, n}: when the seats agree the duel is reported; a disagreement resets the votes and sends {t:'desync'}.
    if (v.t === 'result') {
      if (![0, 1, 2].includes(v.winner) || v.n !== m.count) return;
      m.votes[seat] = v.winner;
      const verdict = this.agreed(m.votes, (x, y) => x === y);
      if (verdict === null) {
        await this.save();
        return;
      }
      if (verdict === 'no') {
        m.votes = {};
        await this.save();
        this.broadcast({ t: 'desync' });
        return;
      }
      await this.report({ type: 'game', winner: v.winner });
      return;
    }
  }
  // Client {t:'hello', game, after}: replies {t:'sync'} with the stored events from n=after, the room phase and presence (so a reconnecting client catches up).
  async hello(ws, v, watcher = false) {
    const m = this.meta,
      after = Number.isInteger(v.after) && v.after >= 0 && v.game === m.game ? v.after : 0,
      events = [];
    if (m.phase === 'duel' && after < m.count) events.push(...(await this.eventsFrom(after)));
    // chat:1 tells clients this hub carries chat; chatLog is the room's recent chat for whoever (re)joins: a 2v2 team line
    // only for the seats it went to, never for a spectator. A spectator also learns its own number (me). teamChat:1 tells a
    // 2v2 player that this hub routes team lines, so a client never offers Team to a hub that would send it to everyone.
    const seat = ws.deserializeAttachment()?.seat,
      chatLog = (this.chatLog || []).filter(x => !x.to || (!watcher && x.to.includes(seat))).map(({ to, ...x }) => x);
    ws.send(
      JSON.stringify({
        t: 'sync',
        phase: m.phase,
        game: m.game,
        from: after,
        count: m.count,
        events,
        ...this.presenceData(),
        ...(watcher
          ? { watch: true, chat: 1, me: ws.deserializeAttachment()?.n, chatLog }
          : { chat: 1, chatLog, ...(this.size() === 4 && validTeams(m.teams) ? { teamChat: 1 } : {}) })
      })
    );
  }
  // Online chat (user, 2026-11-30). The sender's seat is the socket's own record, never a message field. Only a fresh
  // copy of the known fields is sent on (seat, id, seq, cleaned text, the hub's time). Each seat gets CHAT_BURST
  // messages at once, then one per CHAT_EVERY ms; extra ones are dropped. The last CHAT_HISTORY messages stay in this
  // object's memory for rejoining players and are never written to storage (they are gone when the hub sleeps).
  // Spectators (user, 2026-12-08) chat too: `watcher` is the socket's spectator number (seat null), and the line goes out
  // with `watch` instead of `seat`. Every line reaches every seat and every spectator, except a 2v2 team line.
  // Team chat (user, 2026-12-08): in a 2v2 room a player's frame may set team:true (the only other field read from it).
  // That line goes to the sender's team only (meta.teams), carries team:true, and is never sent or replayed to the other
  // team or a spectator. Two-seat rooms ignore it; a 2v2 room whose teams the hub does not know drops the line rather
  // than send it to everyone.
  chat(seat, v, raw, watcher = 0) {
    const spectator = seat === null;
    if (typeof raw !== 'string' || raw.length > CHAT_FRAME_MAX) return;
    if (
      spectator
        ? !(Number.isInteger(watcher) && watcher >= 1 && watcher <= WATCH_MAX)
        : !Number.isInteger(seat) || seat < 0 || seat >= this.size()
    )
      return;
    const line = chatLine(v);
    if (!line) return;
    const m = this.meta,
      team = !spectator && v.team === true && this.size() === 4;
    if (team && !validTeams(m?.teams)) return;
    const now = Date.now();
    if (!this.chatTake(spectator ? 'w' + watcher : 's' + seat, now)) return;
    const out = {
      t: 'chat',
      ...(spectator ? { watch: watcher } : { seat }),
      ...line,
      at: now,
      ...(team ? { team: true } : {})
    };
    if (!team) {
      this.remember(out);
      this.broadcast(out, true);
      return;
    }
    const to = seatList(4).filter(s => m.teams[s] === m.teams[seat]),
      text = JSON.stringify(out);
    this.remember({ ...out, to });
    for (const s of to)
      for (const ws of this.sockets(s))
        try {
          ws.send(text);
        } catch {}
  }
  // Client frame {t:'r', game, n, response, nextActor, turn, h?}: the actor's n-th answer of the game. The hub numbers events (count), rejects a wrong n/actor
  // with {t:'reject'}, resends events a client missed, and broadcasts {t:'ev', n, seat, response, ...clock}.
  async response(ws, seat, v) {
    const m = this.meta;
    if (Number.isInteger(v.n) && v.n < m.count) {
      const event = await this.eventAt(v.n);
      if (event?.seat === seat) ws.send(JSON.stringify({ t: 'ev', game: m.game, n: v.n, ...event, ...this.clock() }));
      return;
    }
    if (!this.accepts(seat, v)) return ws.send(JSON.stringify({ t: 'reject', game: m.game, n: v.n, count: m.count }));
    const chunks = {},
      done = this.record(seat, v, chunks);
    await this.arm();
    await this.save(chunks);
    this.broadcast({ t: 'ev', game: m.game, n: done.n, ...done.event, ...this.clock() });
  }
  // One player's quick answers in a row (Chain Sometimes passes, forced picks), sent as one bundle by v0.2.35+
  // clients: every answer is checked like a single 'r', but they cost one storage write together (user, 2026-11-14).
  // Answers the hub already holds are echoed, a refused one ends the bundle and the rest is rejected.
  async responses(ws, seat, v) {
    const m = this.meta;
    if (!Number.isInteger(v.n) || !Array.isArray(v.items) || !v.items.length || v.items.length > EVENT_CHUNK) return;
    const chunks = {},
      done = [];
    let n = v.n,
      refused = false;
    for (const item of v.items) {
      if (n < m.count) {
        const event = await this.eventAt(n);
        if (event?.seat === seat) ws.send(JSON.stringify({ t: 'ev', game: m.game, n, ...event, ...this.clock() }));
        n++;
        continue;
      }
      const move = { ...item, n };
      if (!this.accepts(seat, move)) {
        refused = true;
        break;
      }
      done.push(this.record(seat, move, chunks));
      n++;
    }
    if (done.length) {
      await this.arm();
      await this.save(chunks);
      const clock = this.clock();
      for (const d of done) this.broadcast({ t: 'ev', game: m.game, n: d.n, ...d.event, ...clock });
    }
    if (refused) ws.send(JSON.stringify({ t: 'reject', game: m.game, n, count: m.count }));
  }
  // Room tool (admin.mjs). A duel change joins the event list like an answer (seat -1, no response), so both clients
  // apply it at the same step; it leaves the actor, turn and clock alone. Text and emotes are only shown.
  async admin(action) {
    const m = this.meta,
      online = [this.online(0), this.online(1)];
    if (!m) return reply(404, { error: 'This match has no hub state yet.', online });
    if (action.kind === 'text' || action.kind === 'emote') {
      this.broadcast({ t: 'admin', action });
      return reply(200, { ok: true, online });
    }
    if (m.phase !== 'duel') return reply(409, { error: 'No duel is running in this match.', online });
    const event = { seat: -1, admin: action },
      n = m.count++,
      chunks = {};
    m.open.push(event);
    m.openBytes += JSON.stringify(event).length;
    if (m.open.length >= EVENT_CHUNK || m.openBytes >= CHUNK_BYTES) {
      chunks[chunkKey(m.game, m.openFrom)] = m.open;
      m.open = [];
      m.openFrom = m.count;
      m.openBytes = 0;
    }
    await this.save(chunks);
    this.broadcast({ t: 'ev', game: m.game, n, ...event, ...this.clock() });
    return reply(200, { ok: true, n, online });
  }
  // An answer counts only if it is the next number, from the seat whose turn it is, names a valid next actor, a turn of this one or the next, and is under 16 KiB.
  accepts(seat, v) {
    const m = this.meta;
    return (
      v.n === m.count &&
      m.actor === seat &&
      this.validActor(v.nextActor) &&
      Number.isInteger(v.turn) &&
      v.turn >= m.turn &&
      v.turn <= m.turn + 1 &&
      !!v.response &&
      JSON.stringify(v.response).length <= 16384
    );
  }
  // Applies one accepted answer in memory; the caller stores it (and any closed chunk) with one save.
  record(seat, v, chunks) {
    const m = this.meta,
      now = Date.now();
    this.settle(now);
    if (v.turn !== m.turn) {
      m.turn = v.turn;
      m.turnLeft = Array(this.size()).fill(TURN_TIME);
      m.bonusLeft = Array(this.size()).fill(MAX_TURN_BONUS);
    }
    if (m.kind === 'collector' && isPlay(v.response) && m.turnLeft[seat] > 0) {
      m.bonusLeft ??= [MAX_TURN_BONUS, MAX_TURN_BONUS];
      const gain = Math.max(0, Math.min(PLAY_BONUS, m.bonusLeft[seat], TURN_TIME - m.turnLeft[seat]));
      m.turnLeft[seat] += gain;
      m.bonusLeft[seat] -= gain;
      // The asker making a play is back, so their pause ends.
      const p = m.pause;
      if (p?.until && p.until > now && p.by === seat) {
        p.until = now;
      }
    }
    m.clockAt = this.clockFrom(now + (v.nextActor !== m.actor ? HANDOFF_GRACE : 0));
    m.actor = v.nextActor;
    m.clockVotes = {};
    const event = { seat, response: v.response, ...(typeof v.h === 'number' ? { h: v.h } : {}) },
      n = m.count++;
    m.open.push(event);
    m.openBytes += JSON.stringify(event).length;
    if (m.open.length >= EVENT_CHUNK || m.openBytes >= CHUNK_BYTES) {
      chunks[chunkKey(m.game, m.openFrom)] = m.open;
      m.open = [];
      m.openFrom = m.count;
      m.openBytes = 0;
    }
    return { n, event };
  }
}
