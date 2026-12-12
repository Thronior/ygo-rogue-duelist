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
// the object (setWebSocketAutoResponse), so idle sockets cost nothing. One socket per player replaces the older
// signalling and Draft/Collector polls: a connect is one Worker request and idle sockets hibernate.
// Close codes (see above): REPLACED tells the client not to reconnect; SILENT closes a socket that stopped pinging.
const CLOSE_REPLACED = 4001,
  CLOSE_SILENT = 4003;
// Longest frame (characters) a Tag seat may send (1 MiB) and a Draft/Collector seat (64 KiB); longer ones close 1009.
const TAG_FRAME_MAX = 1048576,
  MATCH_FRAME_MAX = 65536;
// Longest spectator hello frame in a Draft/Collector room ({t:'hello', game, after}).
const HELLO_FRAME_MAX = 256;
// Emotes: at most one per seat this often (ms).
const EMOTE_EVERY = 1500;
// A result report the registry refused is sent again after this long (ms).
const REPORT_RETRY = 5000;
// An alarm fires this long (ms) after the deadline it is for, so the clock has surely run out when it is checked.
const ALARM_MARGIN = 50;
// Stored event rows deleted per storage call when a game's events are cleared.
const CLEAR_BATCH = 128;
// Largest duel response a player may send, as JSON text (16 KiB).
const RESPONSE_MAX = 16384;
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
    for (let number = 1; number <= WATCH_MAX; number++) if (!used.has(number)) return number;
    return 0;
  }
  // Accepts a spectator, or tells one past WATCH_MAX that the room is full of spectators (`fullFrame`).
  acceptWatcher(fullFrame) {
    const [client, server] = Object.values(new WebSocketPair());
    const roomFull = this.watchers().length >= WATCH_MAX,
      number = roomFull ? 0 : this.watcherNumber();
    this.ctx.acceptWebSocket(server, roomFull ? ['watch-over'] : ['watch']);
    server.serializeAttachment({ watch: true, at: Date.now(), ...(roomFull ? { over: true } : { n: number }) });
    if (roomFull) {
      try {
        server.send(JSON.stringify(fullFrame));
        server.close(CLOSE_REPLACED, 'Too many spectators');
      } catch {}
    }
    return {
      server: roomFull ? null : server,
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
      old.close(CLOSE_REPLACED, 'Replaced connection');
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
      const lastPing =
        this.ctx.getWebSocketAutoResponseTimestamp?.(ws)?.getTime() || ws.deserializeAttachment()?.at || now;
      if (now - lastPing >= limit) silent.push(ws);
    }
    for (const ws of silent) {
      ws.serializeAttachment({ ...ws.deserializeAttachment(), replaced: true });
      try {
        ws.close(CLOSE_SILENT, 'Connection went silent');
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
      bucket = (rates[key] ??= { tokens: CHAT_BURST, at: now });
    bucket.tokens = Math.min(CHAT_BURST, bucket.tokens + (now - bucket.at) / CHAT_EVERY);
    bucket.at = now;
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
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
  let frame;
  try {
    frame = JSON.parse(raw, (key, value) =>
      key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : value
    );
  } catch {
    return null;
  }
  return frame && typeof frame === 'object' && !Array.isArray(frame) && frame.t === 'chat' ? frame : null;
}
// The only fields a chat frame may give: a valid id, a whole-number seq and text that is not empty once cleaned.
function chatLine(frame) {
  const id = frame?.id,
    seq = frame?.seq;
  if (
    typeof id !== 'string' ||
    !CHAT_ID.test(id) ||
    !Number.isSafeInteger(seq) ||
    seq < 0 ||
    typeof frame.text !== 'string' ||
    frame.text.length > CHAT_MAX * 4
  )
    return null;
  const text = cleanChat(frame.text);
  return text ? { id, seq, text } : null;
}

// Tag rooms: forwards frames between seats, including WebRTC signalling. Traffic is never stored: the sender keeps
// unacknowledged frames and resends them when the partner returns.
export class TagHub extends Hub {
  async fetch(request) {
    // Player sockets keep their /v3/hub URL, so only the registry's admin call reaches this path (admin.mjs).
    if (new URL(request.url).pathname === '/admin') return this.admin(await request.json());
    // The registry asks whether a seat is held before giving a lobby seat to a new joiner. As for presence (below), a
    // quiet background tab still holds its seat; only a closed socket, or one silent for PRESENCE_SILENCE, counts as gone.
    if (new URL(request.url).pathname === '/seat') {
      const seat = Number((await request.json().catch(() => ({}))).seat);
      if (seat !== 0 && seat !== 1) return reply(400, { error: 'Invalid seat.' });
      this.stale(seat, Date.now(), PRESENCE_SILENCE);
      return reply(200, { online: this.online(seat) });
    }
    // The room registry asks before deleting a room left empty. A player still in the room counts as connected, whatever
    // screen they are on (Discord, 2026-11-18: a room expired while one player edited a deck and the other was away; a
    // background tab pings about once a minute, so the 75-second silence rule used to close its socket here). Only a
    // socket that closed, or stayed silent for PRESENCE_SILENCE, counts as gone, and the room counts as empty only once
    // nobody has been connected for EMPTY_FOR: the first empty answer starts the count and any connect clears it.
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
      spectatorLines = (this.chatLog || []).filter(line => line.watch !== undefined);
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
    if (typeof message !== 'string' || message.length > TAG_FRAME_MAX) {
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
      let frame;
      try {
        frame = JSON.parse(message);
      } catch {
        return;
      }
      if (frame && typeof frame === 'object' && Object.hasOwn(frame, 'hub')) return;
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
      number = attachment.n;
    if (watch && !(Number.isInteger(number) && number >= 1 && number <= WATCH_MAX)) return;
    const seat = attachment.seat;
    if (!watch && seat !== 0 && seat !== 1) return;
    const now = Date.now();
    if (!this.chatTake(watch ? 'w' + number : 's' + seat, now)) return;
    const outgoing = { hub: 'chat', ...(watch ? { watch: number } : { seat }), ...line, at: now };
    this.remember(outgoing);
    if (watch) {
      this.tell(0, outgoing);
      this.tell(1, outgoing);
    }
    this.tellWatchers(outgoing);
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
      this.tell(0, { hub: 'watchers', count: this.watchers().filter(other => other !== ws).length });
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
// Ultimate Collector clock (CITYDRIVER, user 2026-11-24). Each play (a Summon, Set or activation) gives that player's
// clock PLAY_BONUS back. The clock never shows more than TURN_TIME, and one turn earns at most MAX_TURN_BONUS, so a
// long combo turn gets up to twice the usual thinking time and no more. Running out of time loses that duel only.
// A player may ask for PAUSES per match; the opponent must accept within PAUSE_ASK. A pause freezes the turn clock
// and the disconnect allowance for up to PAUSE_TIME and ends early when its asker resumes or makes a play. Asking is
// capped by PAUSE_ASKS and PAUSE_RETRY so declined asks cannot be spammed. Draft rooms keep the old clock.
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
export function isPlay(response) {
  if (!response || typeof response !== 'object') return false;
  if (response.type === 1) return [0, 1, 3, 4, 5].includes(response.action);
  if (response.type === 0) return response.action === 0;
  if (response.type === 8) return Number.isInteger(response.index) && response.index >= 0;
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
const eventKey = (game, number) => `e:${game}:${String(number).padStart(6, '0')}`,
  chunkKey = (game, from) => `c:${game}:${String(from).padStart(6, '0')}`;
// 2v2 Draft rooms (2026-11-26) have four seats; the registry's summary carries `size`. Seats are indices 0..size-1,
// and a reported seat stands for its team (the registry knows the teams). Two-seat rooms behave exactly as before.
// Team chat (POKE2950 on Discord, user 2026-12-08): the summary of a 2v2 room also carries `teams`, seat -> team (0 or
// 1), from the registry's room.teams (collector-rules.js teamOf). The host can move players between teams in the lobby,
// so the hub takes the newest summary each time (every connect and every nudge) and keeps it in meta.teams.
// Seat indices 0..count-1.
const seatList = count => Array.from({ length: count }, (_, i) => i);
// True for a 2v2 team list: four seats, each on team 0 or 1.
const validTeams = teams => Array.isArray(teams) && teams.length === 4 && teams.every(team => team === 0 || team === 1);
export class MatchHub extends Hub {
  // Seats in the room: 4 for 2v2 Draft, otherwise 2.
  size() {
    return this.meta?.size === 4 ? 4 : 2;
  }
  // An actor is a seat index or null (nobody).
  validActor(actor) {
    return actor === null || (Number.isInteger(actor) && actor >= 0 && actor < this.size());
  }
  // Clock and result votes: both seats in a two-seat room; in a 2v2 room every seat online now, and at least two.
  // Answers 'yes' (all agree), 'no' (they differ) or null (a vote is missing).
  agreed(votes, same) {
    const seatCount = this.size();
    if (seatCount === 2) {
      const hostVote = votes[0],
        guestVote = votes[1];
      return hostVote !== undefined && guestVote !== undefined ? (same(hostVote, guestVote) ? 'yes' : 'no') : null;
    }
    const online = seatList(seatCount).filter(seat => this.online(seat));
    if (online.length < 2 || online.some(seat => votes[seat] === undefined)) return null;
    const first = votes[online[0]];
    return online.every(seat => same(votes[seat], first)) ? 'yes' : 'no';
  }
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const meta = (this.meta = (await ctx.storage.get('meta')) || null);
      // The pending alarm is read back rather than stored, so arming one never rewrites the meta row.
      if (meta) {
        meta.open ??= [];
        meta.openFrom ??= meta.count;
        meta.openBytes ??= 0;
        meta.alarmAt = (await ctx.storage.getAlarm()) ?? null;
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
      const meta = this.meta;
      this.settle();
      const back = meta.offlineAt[seat] !== null || meta.chargedAt[seat] !== null;
      meta.offlineAt[seat] = null;
      meta.chargedAt[seat] = null;
      if (back) await this.save();
      await this.arm();
      this.presence();
    }
    return response;
  }
  // Idempotent, because it arrives both from the registry and with every connection.
  // Takes the registry's room summary {kind, code, phase, game, players, size?, teams?, actor, nudge?} (sent by X-Hub-Sync and with every connect); phase 'complete' wipes the hub's storage.
  async apply(summary) {
    const now = Date.now();
    if (summary.phase === 'complete') {
      this.broadcast({ t: 'room', phase: summary.phase, game: summary.game });
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      this.meta = null;
      this.chatLog = null;
      this.chatRates = null;
      return;
    }
    const seatCount = summary.size === 4 ? 4 : 2,
      teams = seatCount === 4 && validTeams(summary.teams) ? [...summary.teams] : null,
      meta = (this.meta ??= {
        kind: summary.kind,
        code: summary.code,
        phase: summary.phase,
        game: 0,
        players: summary.players,
        ...(seatCount === 4 ? { size: 4 } : {}),
        ...(teams ? { teams } : {}),
        actor: null,
        turn: 1,
        turnLeft: Array(seatCount).fill(TURN_TIME),
        clockAt: now,
        count: 0,
        votes: {},
        clockVotes: {},
        disconnectLeft: Array(seatCount).fill(DISCONNECT_ALLOWANCE),
        offlineAt: Array(seatCount).fill(null),
        chargedAt: Array(seatCount).fill(null),
        alarmAt: null,
        open: [],
        openFrom: 0,
        openBytes: 0
      });
    // New teams (a lobby move) cost one row, so team lines never follow an old lineup after the hub sleeps.
    const newTeams = meta.size === 4 && teams && JSON.stringify(teams) !== JSON.stringify(meta.teams);
    if (newTeams) meta.teams = teams;
    const changed = meta.phase !== summary.phase || meta.game !== summary.game || meta.players !== summary.players;
    if (!changed) {
      if (newTeams) await this.save();
      // Ready flags, the chooser and scores live in the registry; a nudge is all the clients need.
      if (summary.nudge && summary.nudge !== this.nudge) {
        this.nudge = summary.nudge;
        this.broadcast({ t: 'room', phase: summary.phase, game: summary.game });
      }
      return;
    }
    this.settle(now);
    meta.players = summary.players;
    meta.phase = summary.phase;
    // A pause ends with its duel; the pauses left last the whole match.
    if (meta.pause) {
      meta.pause.until = null;
      meta.pause.by = null;
      meta.pause.from = null;
      meta.pause.ask = null;
    }
    if (summary.phase === 'duel' && summary.game !== meta.game) {
      await this.clearEvents(meta.game);
      meta.game = summary.game;
      meta.count = 0;
      meta.open = [];
      meta.openFrom = 0;
      meta.openBytes = 0;
      meta.actor = summary.actor;
      meta.turn = 1;
      meta.turnLeft = Array(this.size()).fill(TURN_TIME);
      meta.bonusLeft = Array(this.size()).fill(MAX_TURN_BONUS);
      meta.clockAt = now + HANDOFF_GRACE;
      meta.votes = {};
      meta.clockVotes = {};
      meta.reported = false;
    } else meta.game = summary.game;
    // A player who never reached the hub is offline, or nothing would ever charge them.
    for (let seat = 0; seat < meta.players; seat++)
      if (!this.online(seat) && meta.offlineAt[seat] === null) meta.offlineAt[seat] = now;
    await this.save();
    await this.arm();
    this.broadcast({ t: 'room', phase: summary.phase, game: summary.game });
  }
  // Deletes a game's stored events, both the legacy one-per-row `e:` keys and the `c:` chunks, CLEAR_BATCH keys per call.
  async clearEvents(game) {
    for (const prefix of [`c:${game}:`, `e:${game}:`])
      for (;;) {
        const keys = [...(await this.ctx.storage.list({ prefix, limit: CLEAR_BATCH })).keys()];
        if (!keys.length) break;
        await this.ctx.storage.delete(keys);
      }
  }
  // Every stored event of the current game from number `from` on, in order: legacy `e:` rows, closed chunks, then the
  // open chunk.
  async eventsFrom(from) {
    const meta = this.meta,
      game = meta.game,
      found = [];
    if (from < meta.openFrom) {
      for (const [key, value] of await this.ctx.storage.list({ prefix: `e:${game}:`, start: eventKey(game, from) })) {
        const number = Number(key.split(':')[2]);
        if (number >= from && number < meta.openFrom) found[number - from] = value;
      }
      for (const [key, chunk] of await this.ctx.storage.list({ prefix: `c:${game}:` })) {
        const start = Number(key.split(':')[2]);
        chunk.forEach((value, i) => {
          const number = start + i;
          if (number >= from && number < meta.openFrom) found[number - from] = value;
        });
      }
    }
    meta.open.forEach((value, i) => {
      const number = meta.openFrom + i;
      if (number >= from) found[number - from] = value;
    });
    return found.filter(Boolean);
  }
  // Event `number` of the current game (from the open chunk in memory when it is there).
  async eventAt(number) {
    const meta = this.meta;
    if (number >= meta.openFrom) return meta.open[number - meta.openFrom];
    return (await this.eventsFrom(number))[0];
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
    const meta = this.meta;
    return { actor: meta.actor, turn: meta.turn, turnLeft: meta.turnLeft, clockAt: meta.clockAt, now: Date.now() };
  }
  // `pause` is new (2026-11-24) and only in Collector rooms; older clients ignore it, newer ones show the Pause option only
  // when it is there.
  presenceData() {
    const meta = this.meta;
    return {
      online: seatList(this.size()).map(seat => this.online(seat)),
      offlineAt: meta.offlineAt,
      chargedAt: meta.chargedAt,
      disconnectLeft: meta.disconnectLeft,
      grace: DROP_GRACE,
      ...this.clock(),
      ...(meta.kind === 'collector' ? { pause: this.pauseView() } : {})
    };
  }
  // The Collector pause record in meta, made on first use: the running pause (until, by, from), a pending ask, and per
  // seat the pauses left, asks left and the time of the next allowed ask.
  pauseState() {
    const meta = this.meta;
    return (meta.pause ??= {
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
    const meta = this.meta;
    if (!meta || meta.players < this.size()) return;
    const pausedUntil = Math.min(now, meta.pause?.until || 0);
    for (let seat = 0; seat < this.size(); seat++) {
      const since = meta.offlineAt[seat];
      if (since === null) continue;
      let from = Math.max(since + DROP_GRACE, meta.chargedAt[seat] ?? 0);
      if (pausedUntil > from) {
        meta.chargedAt[seat] = pausedUntil;
        from = pausedUntil;
      }
      if (now > from) {
        meta.disconnectLeft[seat] -= now - from;
        meta.chargedAt[seat] = now;
      }
    }
    const waiting = meta.offlineAt.some(at => at !== null);
    if (meta.phase === 'duel' && meta.actor !== null && !waiting && now > meta.clockAt)
      meta.turnLeft[meta.actor] -= now - meta.clockAt;
    meta.clockAt = Math.max(meta.clockAt, now);
  }
  // Reports a forfeit, a lost duel (Collector timeout) or a double loss when someone's disconnect allowance or turn clock ran out.
  async enforce() {
    const meta = this.meta;
    if (!meta || meta.players < this.size() || meta.reported) return;
    const exhausted = meta.disconnectLeft.map(left => left <= 0);
    let report = null;
    if (exhausted.every(Boolean)) report = { type: 'both' };
    else if (exhausted.some(Boolean))
      report = { type: 'forfeit', seat: exhausted.indexOf(true), reason: 'Disconnect allowance exhausted' };
    // Collector: the duel is lost, the match goes on (registry hubReport 'timeout'). Draft keeps the forfeit.
    else if (meta.phase === 'duel' && meta.turnLeft.some(left => left <= 0))
      report = {
        type: meta.kind === 'collector' ? 'timeout' : 'forfeit',
        seat: meta.turnLeft.findIndex(left => left <= 0),
        reason: 'Turn timer expired'
      };
    if (report) await this.report(report);
  }
  // Posts a result to the registry (POST /hub-report with header X-Hub-Report: 1, only hubs may call it); retries after REPORT_RETRY on failure.
  async report(data) {
    const meta = this.meta;
    meta.reported = true;
    await this.save();
    const kind = meta.kind,
      name = kind === 'draft' ? 'draft-v1' : 'collectors-v1',
      binding = kind === 'draft' ? this.env.DRAFT : this.env.COLLECTOR;
    try {
      const response = await binding.get(binding.idFromName(name)).fetch('https://internal/hub-report', {
        method: 'POST',
        headers: { 'X-Hub-Report': '1' },
        body: JSON.stringify({ ...data, code: meta.code, game: meta.game, turns: meta.turn })
      });
      if (!response.ok) throw Error('Report refused.');
    } catch {
      if (this.meta) {
        this.meta.reported = false;
        await this.save();
        await this.ctx.storage.setAlarm(Date.now() + REPORT_RETRY);
        this.meta.alarmAt = Date.now() + REPORT_RETRY;
      }
    }
  }
  // Alarms write to storage, so one is set only when it would fire earlier than the one already waiting. A deadline
  // that moved later is re-armed when the older alarm fires.
  deadline(now = Date.now()) {
    const meta = this.meta;
    if (!meta || meta.players < this.size() || meta.reported) return null;
    const times = [];
    for (let seat = 0; seat < this.size(); seat++)
      if (meta.offlineAt[seat] !== null)
        times.push(
          Math.max(now, meta.offlineAt[seat] + DROP_GRACE, meta.pause?.until || 0) +
            Math.max(0, meta.disconnectLeft[seat])
        );
    if (meta.phase === 'duel' && meta.actor !== null && meta.offlineAt.every(at => at === null))
      times.push(meta.clockAt + Math.max(0, meta.turnLeft[meta.actor]));
    return times.length ? Math.min(...times) + ALARM_MARGIN : null;
  }
  // Sets the alarm to the next deadline unless one at or before it is already set (meta.alarmAt mirrors it).
  async arm() {
    const meta = this.meta,
      at = this.deadline();
    if (at === null || (meta.alarmAt !== null && meta.alarmAt <= at)) return;
    meta.alarmAt = at;
    await this.ctx.storage.setAlarm(at);
  }
  // Alarm: drops silent sockets, charges clocks, enforces limits, re-arms.
  async alarm() {
    if (!this.meta) return;
    const meta = this.meta;
    meta.alarmAt = null;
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
  async pauseMessage(seat, frame) {
    const meta = this.meta,
      now = Date.now();
    if (meta.kind !== 'collector' || meta.players < 2) return;
    const pause = this.pauseState(),
      paused = pause.until !== null && pause.until > now,
      asking = pause.ask && pause.ask.until > now;
    if (frame.ask === true) {
      if (paused || asking || pause.left[seat] <= 0 || pause.asks[seat] <= 0 || now < (pause.retryAt[seat] || 0))
        return;
      pause.ask = { seat, until: now + PAUSE_ASK };
      pause.asks[seat]--;
    } else if (typeof frame.answer === 'boolean') {
      if (!asking || pause.ask.seat === seat) return;
      if (frame.answer) {
        this.settle(now);
        pause.by = pause.ask.seat;
        pause.from = now;
        pause.until = now + PAUSE_TIME;
        pause.left[pause.by]--;
        meta.clockAt = Math.max(meta.clockAt, pause.until);
      } else pause.retryAt[pause.ask.seat] = now + PAUSE_RETRY;
      pause.ask = null;
    } else if (frame.resume === true) {
      if (!paused || pause.by !== seat) return;
      this.settle(now);
      pause.until = now;
      meta.clockAt = now + HANDOFF_GRACE;
    } else return;
    await this.save();
    await this.arm();
    this.presence();
  }
  // Marks a seat offline (starts its disconnect charge).
  async drop(seat) {
    const meta = this.meta;
    if (!meta || meta.offlineAt[seat] !== null) return;
    this.settle();
    meta.offlineAt[seat] = Date.now();
    await this.save();
    await this.arm();
    this.presence();
    if (seatList(this.size()).every(other => !this.online(other))) this.reportAway(meta.offlineAt[seat]);
  }
  // Every seat has left (user, 2026-12-10: dead rooms leave the room list). One request to the registry per room that
  // empties, not waited on and not retried: a lost one only keeps the room listed, as before. collector.mjs hubReport.
  reportAway(at) {
    const meta = this.meta,
      binding = meta?.kind === 'draft' ? this.env?.DRAFT : this.env?.COLLECTOR;
    if (!binding) return;
    const sent = binding
      .get(binding.idFromName(meta.kind === 'draft' ? 'draft-v1' : 'collectors-v1'))
      .fetch('https://internal/hub-report', {
        method: 'POST',
        headers: { 'X-Hub-Report': '1' },
        body: JSON.stringify({ type: 'away', code: meta.code, at })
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
        const chatFrame = parseChat(message);
        if (chatFrame && this.meta) this.chat(null, chatFrame, message, attachment.n);
        return;
      }
      if (message.length > HELLO_FRAME_MAX) return;
      let frame;
      try {
        frame = JSON.parse(message);
      } catch {
        return;
      }
      if (frame?.t !== 'hello') return;
      if (!this.meta) return ws.send(JSON.stringify({ t: 'room', phase: 'complete' }));
      return this.hello(ws, frame, true);
    }
    if (typeof message !== 'string' || message.length > MATCH_FRAME_MAX) {
      ws.close(1009, 'Packet too large');
      return;
    }
    // Chat (2026-11-30): an oversized chat frame is dropped before it is parsed; the room carries on.
    if (message.length > CHAT_FRAME_MAX && message.startsWith('{"t":"chat"')) return;
    // Players' answers are stored and sent on to the other seats, so keys that could reach a prototype are dropped here.
    let frame;
    try {
      frame = JSON.parse(message, (key, value) =>
        key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : value
      );
    } catch {
      return;
    }
    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) return;
    const meta = this.meta;
    if (!meta) return ws.send(JSON.stringify({ t: 'room', phase: 'complete' }));
    if (frame.t === 'chat') return this.chat(seat, frame, message);
    if (frame.t === 'hello') return this.hello(ws, frame);
    // Client asks whether the others are still there: silent seats are dropped, otherwise it gets the current presence.
    if (frame.t === 'check') {
      let gone = false;
      for (const other of seatList(this.size()))
        if (other !== seat && this.stale(other)) {
          gone = true;
          await this.drop(other);
        }
      if (!gone) ws.send(JSON.stringify({ t: 'presence', ...this.presenceData() }));
      return;
    }
    // Emotes: only during a duel, only these three, at most one per EMOTE_EVERY per seat.
    if (frame.t === 'emote') {
      if (meta.phase !== 'duel' || frame.game !== meta.game || !['❤️', '😜', '🍆'].includes(frame.emoji)) return;
      const at = Date.now();
      this.lastEmote ??= {};
      if (at - (this.lastEmote[seat] || 0) < EMOTE_EVERY) return;
      this.lastEmote[seat] = at;
      this.broadcast({ t: 'emote', seat, emoji: frame.emoji });
      return;
    }
    if (frame.game !== meta.game || meta.phase !== 'duel')
      return ws.send(JSON.stringify({ t: 'room', phase: meta.phase, game: meta.game }));
    if (frame.t === 'r') return this.response(ws, seat, frame);
    if (frame.t === 'rs') return this.responses(ws, seat, frame);
    if (frame.t === 'pause') return this.pauseMessage(seat, frame);
    // Both seats (all online seats in 2v2) must report the same {number, turn, actor}; only then does the hub move its turn clock, so one client cannot move it.
    if (frame.t === 'clock') {
      if (
        frame.number !== meta.count ||
        !Number.isInteger(frame.turn) ||
        frame.turn < 1 ||
        !this.validActor(frame.actor)
      )
        return;
      this.settle();
      meta.clockVotes[seat] = { number: frame.number, turn: frame.turn, actor: frame.actor };
      const vote = meta.clockVotes[seat];
      if (
        this.agreed(meta.clockVotes, (x, y) => x.number === y.number && x.turn === y.turn && x.actor === y.actor) ===
        'yes'
      ) {
        if (meta.turn !== vote.turn) {
          meta.turn = vote.turn;
          meta.turnLeft = Array(this.size()).fill(TURN_TIME);
          meta.bonusLeft = Array(this.size()).fill(MAX_TURN_BONUS);
        }
        meta.actor = vote.actor;
        meta.clockAt = this.clockFrom(Date.now() + HANDOFF_GRACE);
        await this.save();
        await this.arm();
        this.broadcast({ t: 'presence', ...this.presenceData() });
      } else await this.save();
      return;
    }
    // Result vote {t:'result', winner: 0|1|2, n}: when the seats agree the duel is reported; a disagreement resets the votes and sends {t:'desync'}.
    if (frame.t === 'result') {
      if (![0, 1, 2].includes(frame.winner) || frame.n !== meta.count) return;
      meta.votes[seat] = frame.winner;
      const verdict = this.agreed(meta.votes, (x, y) => x === y);
      if (verdict === null) {
        await this.save();
        return;
      }
      if (verdict === 'no') {
        meta.votes = {};
        await this.save();
        this.broadcast({ t: 'desync' });
        return;
      }
      await this.report({ type: 'game', winner: frame.winner });
      return;
    }
  }
  // Client {t:'hello', game, after}: replies {t:'sync'} with the stored events from n=after, the room phase and presence (so a reconnecting client catches up).
  async hello(ws, frame, watcher = false) {
    const meta = this.meta,
      after = Number.isInteger(frame.after) && frame.after >= 0 && frame.game === meta.game ? frame.after : 0,
      events = [];
    if (meta.phase === 'duel' && after < meta.count) events.push(...(await this.eventsFrom(after)));
    // chat:1 tells clients this hub carries chat; chatLog is the room's recent chat for whoever (re)joins: a 2v2 team line
    // only for the seats it went to, never for a spectator. A spectator also learns its own number (me). teamChat:1 tells a
    // 2v2 player that this hub routes team lines, so a client never offers Team to a hub that would send it to everyone.
    const seat = ws.deserializeAttachment()?.seat,
      chatLog = (this.chatLog || [])
        .filter(line => !line.to || (!watcher && line.to.includes(seat)))
        .map(({ to, ...line }) => line);
    ws.send(
      JSON.stringify({
        t: 'sync',
        phase: meta.phase,
        game: meta.game,
        from: after,
        count: meta.count,
        events,
        ...this.presenceData(),
        ...(watcher
          ? { watch: true, chat: 1, me: ws.deserializeAttachment()?.n, chatLog }
          : { chat: 1, chatLog, ...(this.size() === 4 && validTeams(meta.teams) ? { teamChat: 1 } : {}) })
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
  chat(seat, frame, raw, watcher = 0) {
    const spectator = seat === null;
    if (typeof raw !== 'string' || raw.length > CHAT_FRAME_MAX) return;
    if (
      spectator
        ? !(Number.isInteger(watcher) && watcher >= 1 && watcher <= WATCH_MAX)
        : !Number.isInteger(seat) || seat < 0 || seat >= this.size()
    )
      return;
    const line = chatLine(frame);
    if (!line) return;
    const meta = this.meta,
      team = !spectator && frame.team === true && this.size() === 4;
    if (team && !validTeams(meta?.teams)) return;
    const now = Date.now();
    if (!this.chatTake(spectator ? 'w' + watcher : 's' + seat, now)) return;
    const outgoing = {
      t: 'chat',
      ...(spectator ? { watch: watcher } : { seat }),
      ...line,
      at: now,
      ...(team ? { team: true } : {})
    };
    if (!team) {
      this.remember(outgoing);
      this.broadcast(outgoing, true);
      return;
    }
    const to = seatList(4).filter(teammate => meta.teams[teammate] === meta.teams[seat]),
      text = JSON.stringify(outgoing);
    this.remember({ ...outgoing, to });
    for (const teammate of to)
      for (const ws of this.sockets(teammate))
        try {
          ws.send(text);
        } catch {}
  }
  // Client frame {t:'r', game, n, response, nextActor, turn, h?}: the actor's n-th answer of the game. The hub numbers events (count), rejects a wrong n/actor
  // with {t:'reject'}, resends events a client missed, and broadcasts {t:'ev', n, seat, response, ...clock}.
  async response(ws, seat, frame) {
    const meta = this.meta;
    if (Number.isInteger(frame.n) && frame.n < meta.count) {
      const event = await this.eventAt(frame.n);
      if (event?.seat === seat)
        ws.send(JSON.stringify({ t: 'ev', game: meta.game, n: frame.n, ...event, ...this.clock() }));
      return;
    }
    if (!this.accepts(seat, frame))
      return ws.send(JSON.stringify({ t: 'reject', game: meta.game, n: frame.n, count: meta.count }));
    const chunks = {},
      recorded = this.record(seat, frame, chunks);
    await this.arm();
    await this.save(chunks);
    this.broadcast({ t: 'ev', game: meta.game, n: recorded.n, ...recorded.event, ...this.clock() });
  }
  // One player's quick answers in a row (Chain Sometimes passes, forced picks), sent as one bundle by v0.2.35+
  // clients: every answer is checked like a single 'r', but they cost one storage write together (user, 2026-11-14).
  // Answers the hub already holds are echoed, a refused one ends the bundle and the rest is rejected.
  async responses(ws, seat, frame) {
    const meta = this.meta;
    if (
      !Number.isInteger(frame.n) ||
      !Array.isArray(frame.items) ||
      !frame.items.length ||
      frame.items.length > EVENT_CHUNK
    )
      return;
    const chunks = {},
      recorded = [];
    let number = frame.n,
      refused = false;
    for (const item of frame.items) {
      if (number < meta.count) {
        const event = await this.eventAt(number);
        if (event?.seat === seat)
          ws.send(JSON.stringify({ t: 'ev', game: meta.game, n: number, ...event, ...this.clock() }));
        number++;
        continue;
      }
      const move = { ...item, n: number };
      if (!this.accepts(seat, move)) {
        refused = true;
        break;
      }
      recorded.push(this.record(seat, move, chunks));
      number++;
    }
    if (recorded.length) {
      await this.arm();
      await this.save(chunks);
      const clock = this.clock();
      for (const entry of recorded) this.broadcast({ t: 'ev', game: meta.game, n: entry.n, ...entry.event, ...clock });
    }
    if (refused) ws.send(JSON.stringify({ t: 'reject', game: meta.game, n: number, count: meta.count }));
  }
  // Room tool (admin.mjs). A duel change joins the event list like an answer (seat -1, no response), so both clients
  // apply it at the same step; it leaves the actor, turn and clock alone. Text and emotes are only shown.
  async admin(action) {
    const meta = this.meta,
      online = [this.online(0), this.online(1)];
    if (!meta) return reply(404, { error: 'This match has no hub state yet.', online });
    if (action.kind === 'text' || action.kind === 'emote') {
      this.broadcast({ t: 'admin', action });
      return reply(200, { ok: true, online });
    }
    if (meta.phase !== 'duel') return reply(409, { error: 'No duel is running in this match.', online });
    const event = { seat: -1, admin: action },
      number = meta.count++,
      chunks = {};
    meta.open.push(event);
    meta.openBytes += JSON.stringify(event).length;
    if (meta.open.length >= EVENT_CHUNK || meta.openBytes >= CHUNK_BYTES) {
      chunks[chunkKey(meta.game, meta.openFrom)] = meta.open;
      meta.open = [];
      meta.openFrom = meta.count;
      meta.openBytes = 0;
    }
    await this.save(chunks);
    this.broadcast({ t: 'ev', game: meta.game, n: number, ...event, ...this.clock() });
    return reply(200, { ok: true, n: number, online });
  }
  // An answer counts only if it is the next number, from the seat whose turn it is, names a valid next actor, a turn of this one or the next, and is under 16 KiB.
  accepts(seat, answer) {
    const meta = this.meta;
    return (
      answer.n === meta.count &&
      meta.actor === seat &&
      this.validActor(answer.nextActor) &&
      Number.isInteger(answer.turn) &&
      answer.turn >= meta.turn &&
      answer.turn <= meta.turn + 1 &&
      !!answer.response &&
      JSON.stringify(answer.response).length <= RESPONSE_MAX
    );
  }
  // Applies one accepted answer in memory; the caller stores it (and any closed chunk) with one save.
  record(seat, answer, chunks) {
    const meta = this.meta,
      now = Date.now();
    this.settle(now);
    if (answer.turn !== meta.turn) {
      meta.turn = answer.turn;
      meta.turnLeft = Array(this.size()).fill(TURN_TIME);
      meta.bonusLeft = Array(this.size()).fill(MAX_TURN_BONUS);
    }
    if (meta.kind === 'collector' && isPlay(answer.response) && meta.turnLeft[seat] > 0) {
      meta.bonusLeft ??= [MAX_TURN_BONUS, MAX_TURN_BONUS];
      const gain = Math.max(0, Math.min(PLAY_BONUS, meta.bonusLeft[seat], TURN_TIME - meta.turnLeft[seat]));
      meta.turnLeft[seat] += gain;
      meta.bonusLeft[seat] -= gain;
      // The asker making a play is back, so their pause ends.
      const pause = meta.pause;
      if (pause?.until && pause.until > now && pause.by === seat) {
        pause.until = now;
      }
    }
    meta.clockAt = this.clockFrom(now + (answer.nextActor !== meta.actor ? HANDOFF_GRACE : 0));
    meta.actor = answer.nextActor;
    meta.clockVotes = {};
    const event = { seat, response: answer.response, ...(typeof answer.h === 'number' ? { h: answer.h } : {}) },
      number = meta.count++;
    meta.open.push(event);
    meta.openBytes += JSON.stringify(event).length;
    if (meta.open.length >= EVENT_CHUNK || meta.openBytes >= CHUNK_BYTES) {
      chunks[chunkKey(meta.game, meta.openFrom)] = meta.open;
      meta.open = [];
      meta.openFrom = meta.count;
      meta.openBytes = 0;
    }
    return { n: number, event };
  }
}
