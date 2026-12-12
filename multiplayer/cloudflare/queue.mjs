// Quick Match (user, 2026-12-10: "introducing matchmaking for Draft duels, Ultimate collector and tag duels, add it as a
// third option next to host and join"). One MatchQueue object per mode ('queue-v1:tag', 'queue-v1:draft',
// 'queue-v1:collector'). A player waits on one hibernating WebSocket: the connect is one Worker request, and the runtime
// answers "ping" without waking the object, so a queue full of idle players costs nothing more. Nothing is written to
// storage: each socket's attachment holds its ticket.
//
// The queue only brokers. When enough players with the same key wait (2, or 4 for a 2v2 Draft), the one who queued first
// is told to host ({t:'host'}) a private room the normal way, with the settings the queue worked out; the others are
// told who they meet ({t:'match'}). The host sends the room code back ({t:'room'}), the queue forwards it and closes
// every socket of the match, and the others join with the code like a typed one. Rooms, seats, Tag save slots and the
// Draft/Collector registries are untouched.
//
// User's choices (2026-12-10):
//  - A match always needs the same signed build (the Worker has checked the `b` signature, so forks and modified
//    builds never get here) and the same room version (game version plus the mods mark, mod-loader.js roomVersion).
//  - Tag: Easy only meets Easy (LVL -1 and mod modes are kept apart too); otherwise the room plays the LOWER of the
//    chosen LVLs. Draft: 1v1 meets 1v1, 2v2 meets 2v2; No relics and Starter relics are on only if every matched player
//    ticked them. Ultimate Collector: anyone.
//  - The player who queued first hosts.
//  - The client stops waiting after 10 minutes; a ticket older than QUEUE_MAX is closed here when anyone else connects.
//
// Failures: a matched player who leaves before the code is sent puts the others back in the queue, keeping their
// place ({t:'requeue'}). A host that does not send a code within HOST_WAIT, or says it failed ({t:'fail'}), is closed
// (4005) and the others go back in the queue. A short alarm runs only while a match waits for its host.
const reply = (status, data) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
// Valid ?mode= values of WS /v3/queue; worker.mjs routes each to its own MatchQueue object named 'queue-v1:<mode>'.
export const QUEUE_MODES = ['tag', 'draft', 'collector'];
// Times in ms: QUEUE_MAX longest wait before a ticket is closed (4004); HOST_WAIT how long a matched host has to send its room code;
// SILENT how long without a ping before a socket counts as dead (4003). QUEUE_LIMIT = most waiting sockets per mode (more get {t:'busy'}, close 4001);
// FRAME_MAX = longest message accepted from a client.
export const QUEUE_MAX = 600000,
  HOST_WAIT = 30000,
  SILENT = 90000,
  QUEUE_LIMIT = 2000,
  FRAME_MAX = 512;
// CODE: a room code, 5 characters from an alphabet without the look-alikes I, O, 0 and 1.
const NAME_MAX = 24,
  CODE = /^[A-HJ-NP-Z2-9]{5}$/;
// Close codes sent to queue sockets (see the MatchQueue comment).
const CLOSE_BUSY = 4001;
const CLOSE_SILENT = 4003;
const CLOSE_TIME_UP = 4004;
const CLOSE_HOST_FAILED = 4005;
// Longest ?q= ticket text accepted (characters).
const TICKET_MAX = 1024;
// Duelist ids run below this; anything else is sent as no character.
const CHARACTER_LIMIT = 1000;
// Highest Tag LVL a ticket may ask for (-1 is the relicless LVL).
const MAX_TAG_LEVEL = 6;
// Longest signed build ID kept in a ticket (characters).
const BUILD_MAX = 80;
// Random bytes in a match id (24 hex characters).
const MATCH_ID_BYTES = 12;
// Shortest gap before the next alarm (ms).
const MIN_ALARM_DELAY = 1000;
// Strips control characters and angle brackets from a player name, collapses spaces, cuts it to NAME_MAX.
const cleanName = value =>
  typeof value === 'string'
    ? value
        .replace(/[\u0000-\u001f\u007f<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, NAME_MAX)
    : '';
// Room version text like '0.2.56' (digits first, max 24 characters) or null.
const roomVersion = value => (typeof value === 'string' && /^\d[\w.+-]{0,23}$/.test(value) ? value : null);
// Random 24-hex-character id shared by the sockets of one match (kept in their attachments).
const matchId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(MATCH_ID_BYTES)), byte => byte.toString(16).padStart(2, '0')).join(
    ''
  );

// A player's ticket from the URL (?q=, JSON), or null. `build` is the signed build ID the Worker checked.
export function readTicket(mode, raw, build = '') {
  if (!QUEUE_MODES.includes(mode) || typeof raw !== 'string' || raw.length > TICKET_MAX) return null;
  let fields;
  try {
    fields = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return null;
  const version = roomVersion(fields.version),
    id = typeof fields.id === 'string' && /^[\w-]{8,64}$/.test(fields.id) ? fields.id : null;
  if (!version || !id) return null;
  const character =
    Number.isInteger(fields.character) && fields.character >= 0 && fields.character < CHARACTER_LIMIT
      ? fields.character
      : null;
  const base = { id, name: cleanName(fields.name), character, version, build: String(build || '').slice(0, BUILD_MAX) };
  if (mode === 'tag') {
    const easy = fields.easy === true,
      tagMode = !easy && typeof fields.mode === 'string' && /^[\w.:-]{1,40}$/.test(fields.mode) ? fields.mode : '',
      level = Number.isInteger(fields.level) && fields.level >= -1 && fields.level <= MAX_TAG_LEVEL ? fields.level : 0;
    const group = easy ? 'easy' : tagMode ? 'mode:' + tagMode : level === -1 ? 'relicless' : 'normal';
    return { ...base, size: 2, group, level: easy ? 0 : level, easy, mode: tagMode };
  }
  if (mode === 'draft') {
    const size = fields.size === 4 ? 4 : 2,
      noRelics = fields.noRelics === true;
    return {
      ...base,
      size,
      group: 'draft' + size,
      noRelics,
      starterRelics: !noRelics && fields.starterRelics === true
    };
  }
  return { ...base, size: 2, group: 'collector' };
}
// Tickets only match when this key is equal: mode, signed build, room version and group (see readTicket).
export const ticketKey = (mode, ticket) => [mode, ticket.build, ticket.version, ticket.group].join('|');
// The room the host makes for a matched group (tickets in queue order).
export function matchSettings(mode, tickets) {
  if (mode === 'tag')
    return { level: Math.min(...tickets.map(ticket => ticket.level)), easy: tickets[0].easy, mode: tickets[0].mode };
  if (mode === 'draft') {
    const noRelics = tickets.every(ticket => ticket.noRelics);
    return {
      size: tickets[0].size,
      noRelics,
      starterRelics: !noRelics && tickets.every(ticket => ticket.starterRelics)
    };
  }
  return {};
}

// Durable Object per mode. Messages from the client: {t:'room', code} (host: the private room is ready) and {t:'fail'} (host could not
// create it). To the client: {t:'queued', size}, {t:'host', you, players, settings}, {t:'match', you, players}, {t:'room', code}, {t:'requeue'}, {t:'busy'}.
// Close codes: 1000 matched or left, 4001 busy/replaced, 4003 silent, 4004 queue time up, 4005 host failed. Socket attachments hold the tickets (no storage).
export class MatchQueue {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    ctx.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  // A socket's ticket and state from its attachment: the ticket fields plus kind, key, at (queued time), state
  // ('waiting' | 'matched'), and when matched: match, role ('host' | 'guest'), matchedAt; gone = taken out for good.
  info(ws) {
    return ws.deserializeAttachment() || {};
  }
  // Open sockets still in play (not dropped).
  live() {
    return this.ctx.getWebSockets().filter(ws => ws.readyState === 1 && !this.info(ws).gone);
  }
  // Sends a JSON frame; a socket that already closed is ignored.
  send(ws, data) {
    try {
      ws.send(JSON.stringify(data));
    } catch {}
  }
  // Takes a socket out of the queue for good, then closes it.
  drop(ws, code, reason) {
    const attachment = this.info(ws);
    ws.serializeAttachment({ ...attachment, gone: true });
    try {
      ws.close(code, reason);
    } catch {}
  }
  // A socket that stopped pinging (half-open: a phone changed network) is never matched; it is closed instead.
  silent(ws, now) {
    const lastPing = this.ctx.getWebSocketAutoResponseTimestamp?.(ws)?.getTime() || this.info(ws).at || now;
    if (now - Math.max(lastPing, this.info(ws).at || 0) < SILENT) return false;
    this.drop(ws, CLOSE_SILENT, 'Connection went silent');
    return true;
  }
  async fetch(request) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return reply(426, { error: 'Quick Match needs a WebSocket.' });
    const mode = request.headers.get('X-Queue-Mode') || '',
      ticket = readTicket(mode, new URL(request.url).searchParams.get('q') || '', request.headers.get('X-Build') || '');
    if (!ticket) return reply(400, { error: 'Invalid Quick Match request.' });
    const now = Date.now();
    for (const ws of this.live()) {
      const attachment = this.info(ws);
      if (attachment.state === 'waiting' && now - attachment.at >= QUEUE_MAX)
        this.drop(ws, CLOSE_TIME_UP, 'Queue time is up');
    }
    const [client, server] = Object.values(new WebSocketPair());
    if (this.live().length >= QUEUE_LIMIT) {
      this.ctx.acceptWebSocket(server, ['busy']);
      server.serializeAttachment({ gone: true });
      this.send(server, { t: 'busy' });
      try {
        server.close(CLOSE_BUSY, 'Quick Match is busy');
      } catch {}
      return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'shadowrun' } });
    }
    // The same player again (a second tab, a reconnect): the older ticket leaves the queue first.
    for (const ws of this.live())
      if (this.info(ws).id === ticket.id) this.leave(ws, CLOSE_BUSY, 'Replaced connection', now);
    const key = ticketKey(mode, ticket);
    this.ctx.acceptWebSocket(server, ['q']);
    server.serializeAttachment({ ...ticket, kind: mode, key, at: now, state: 'waiting' });
    this.send(server, { t: 'queued', size: ticket.size });
    await this.match(key, now);
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'shadowrun' } });
  }
  // Waiting sockets with this ticket key in queue order (oldest first, then by player id); silent ones are closed on the way.
  waiting(key, now) {
    return this.live()
      .filter(ws => {
        const attachment = this.info(ws);
        return attachment.state === 'waiting' && attachment.key === key;
      })
      .filter(ws => !this.silent(ws, now))
      .sort((x, y) => this.info(x).at - this.info(y).at || (this.info(x).id < this.info(y).id ? -1 : 1));
  }
  // Forms as many full matches as the waiting sockets for `key` allow: the first of each group is told to host, the
  // others who they meet. Arms the HOST_WAIT alarm when a match started.
  async match(key, now) {
    const queue = this.waiting(key, now);
    let started = false;
    while (queue.length && queue.length >= this.info(queue[0]).size) {
      const group = queue.splice(0, this.info(queue[0]).size),
        tickets = group.map(ws => this.info(ws)),
        match = matchId();
      const players = tickets.map((ticket, i) => ({
        name: ticket.name,
        character: ticket.character,
        ...(i === 0 ? { host: true } : {})
      }));
      group.forEach((ws, i) => {
        ws.serializeAttachment({ ...tickets[i], state: 'matched', match, role: i ? 'guest' : 'host', matchedAt: now });
        this.send(ws, {
          t: i ? 'match' : 'host',
          you: i,
          players,
          ...(i ? {} : { settings: matchSettings(tickets[0].kind, tickets) })
        });
      });
      started = true;
    }
    if (started) await this.schedule(now + HOST_WAIT);
  }
  // Sets the alarm to `at` unless an earlier one is already set.
  async schedule(at) {
    const current = await this.ctx.storage?.getAlarm?.();
    if (!current || current > at) await this.ctx.storage?.setAlarm?.(at);
  }
  // A matched player is gone before the code went out: everyone else in that match goes back in the queue in their old
  // place. Anyone else just leaves.
  async leave(ws, code, reason, now = Date.now()) {
    const attachment = this.info(ws);
    this.drop(ws, code, reason);
    if (attachment.state !== 'matched') return;
    const others = this.live().filter(other => {
      const otherAttachment = this.info(other);
      return otherAttachment.state === 'matched' && otherAttachment.match === attachment.match;
    });
    for (const other of others) {
      const { match, role, matchedAt, ...ticket } = this.info(other);
      other.serializeAttachment({ ...ticket, state: 'waiting' });
      this.send(other, { t: 'requeue' });
    }
    if (others.length) await this.match(attachment.key, now);
  }
  // Only a matched host's frames count: {t:'fail'} or {t:'room', code}. The code goes to the other players and the
  // whole match's sockets close with 1000.
  async webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > FRAME_MAX) return;
    let frame;
    try {
      frame = JSON.parse(message);
    } catch {
      return;
    }
    const attachment = this.info(ws);
    if (
      attachment.gone ||
      attachment.state !== 'matched' ||
      attachment.role !== 'host' ||
      !frame ||
      typeof frame !== 'object'
    )
      return;
    if (frame.t === 'fail') {
      await this.leave(ws, CLOSE_HOST_FAILED, 'Could not host');
      return;
    }
    if (frame.t !== 'room' || !CODE.test(String(frame.code || ''))) return;
    const group = this.live().filter(other => {
      const otherAttachment = this.info(other);
      return otherAttachment.state === 'matched' && otherAttachment.match === attachment.match;
    });
    for (const other of group) {
      if (other !== ws) this.send(other, { t: 'room', code: frame.code });
      this.drop(other, 1000, 'Matched');
    }
  }
  async webSocketClose(ws) {
    if (!this.info(ws).gone) await this.leave(ws, 1000, 'Left the queue');
  }
  async webSocketError(ws) {
    if (!this.info(ws).gone) await this.leave(ws, 1011, 'Queue connection error');
  }
  // Hosts that never sent a code: closed, and their matches go back in the queue.
  async alarm() {
    const now = Date.now();
    let next = Infinity;
    for (const ws of this.live()) {
      const attachment = this.info(ws);
      if (attachment.state !== 'matched' || attachment.role !== 'host') continue;
      if (now - attachment.matchedAt >= HOST_WAIT) await this.leave(ws, CLOSE_HOST_FAILED, 'Could not host', now);
      else next = Math.min(next, attachment.matchedAt + HOST_WAIT);
    }
    for (const ws of this.live()) {
      const attachment = this.info(ws);
      if (attachment.state === 'matched') next = Math.min(next, attachment.matchedAt + HOST_WAIT);
    }
    if (next < Infinity) await this.ctx.storage?.setAlarm?.(Math.max(next, now + MIN_ALARM_DELAY));
  }
}
