// Tag room bookkeeping, with no Cloudflare calls of its own: the Registry class holds every Tag room in memory and implements the
// POST /v2/<action> operations that worker.mjs's RoomRegistry Durable Object forwards (create, join, list, started, poll, signal, leave,
// fallback, watch). Storage, the hub sockets and TURN credentials are injected through the constructor, so tests (dead-rooms.test.mjs,
// admin.test.mjs) use it directly. collector.mjs imports the helpers (cleanRoomName, LIST_LIMIT, parsePlace, estimatePing, ROOM_AWAY_HIDE).
// A room is {tokens:[hostToken, guestToken|null], generation, queues:[[],[]], seq, touched, started, relay, listing?, created?, watch?,
// hostAway?, joinedAt, joinId}; the saved form (see save()) is what the Durable Object stores as 'room:<CODE>', so keep field names.
// Request bodies and answers by action (errors are thrown Errors that worker.mjs turns into 400 {error}):
//   create {listed?, name?, version?, character?, level?, easy?}  -> {code, token, seat:0, protocol:1, generation, started, iceServers}
//   join   {code, resumeToken?, joinId?, watch?}  -> same shape with seat 1 (or {spectate:true, watch} for a spectator)
//   list   {version, watch?} -> {rooms:[{code, name, character, level, easy?, watch?, ping}]}, at most LIST_LIMIT
//   watch  {code} -> spectator ticket.   started/leave/fallback/poll/signal need the seat token as Authorization bearer.
//   poll {after, generation} -> {messages, joined, generation, relay};  signal {generation, message:{type: offer|answer|candidate}}.
// Rooms older than 24 h (86400000 ms) without activity are dropped. Create/join/watch are limited to 12 per address per minute.
// Room codes: 5 characters from this alphabet (no I, O, 0, 1, which look alike).
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// n random characters of the alphabet; 256 is a multiple of 32, so `v % 32` favours no character.
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), v => alphabet[v % 32]).join('');
// 64 hex characters, a seat's secret.
const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), v => v.toString(16).padStart(2, '0')).join('');
// Rooms close only after an hour with nobody in them (user, 2026-11-27; was 10 minutes).
export const EMPTY_ROOM_MS = 3600000,
  PRUNE_BATCH = 50;
// A lobby seat whose player has been off the room hub this long after joining can go to someone else (SEAT_GRACE covers
// the moment between the join answer and the player's hub connect).
export const SEAT_GRACE = 30000;
export const SEAT_TAKEN = 'Room already has two players.';
// Room list (user, 2026-11-26; built 2026-11-27 for the release after v0.2.47). A host may list a lobby under a name; the
// list shows listed rooms that have not started and still have a free seat, on the asker's game version only. Private
// rooms (the default) stay code-only, as before. Listing reads memory only, so it costs one request and no storage.
// Rooms sort by an estimated ping (user, 2026-11-27): the Worker adds X-Place, the asker's coarse location from
// Cloudflare (request.cf, rounded to 0.5 degrees), to room calls. A listed room keeps its host's place; the list answers
// each room's ping estimated from the distance and never sends a place to anyone.
export const LIST_LIMIT = 90,
  ROOM_NAME_MAX = 24;
// Rounds a coordinate to the nearest 0.5 degree.
const coarse = x => Math.round(Number(x) * 2) / 2;
// Coarse "lat,lon" (rounded to 0.5 degrees) from Cloudflare's request.cf, or '' when unknown. Only a rough location is ever kept.
export function placeOf(cf) {
  const lat = Number(cf?.latitude),
    lon = Number(cf?.longitude);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)
    ? `${coarse(lat)},${coarse(lon)}`
    : '';
}
// Reads back placeOf's text into [lat, lon] or null.
export function parsePlace(x) {
  const m = /^(-?\d{1,2}(?:\.5|\.0)?),(-?\d{1,3}(?:\.5|\.0)?)$/.exec(typeof x === 'string' ? x : '');
  if (!m) return null;
  const lat = +m[1],
    lon = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : null;
}
// Round trip in ms from great-circle distance: fibre is about 200 km per ms each way, real routes run longer, and
// every connection pays a base cost. Unknown places give null (sorted last).
export function estimatePing(a, b) {
  if (!a || !b) return null;
  const r = Math.PI / 180,
    dLat = (b[0] - a[0]) * r,
    dLon = (b[1] - a[1]) * r,
    h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2,
    km = 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  return Math.round(15 + km / 60);
}
// Room name typed by the host: control characters and angle brackets removed, spaces collapsed, cut to ROOM_NAME_MAX.
export const cleanRoomName = x =>
  typeof x === 'string'
    ? x
        .replace(/[\u0000-\u001f\u007f<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, ROOM_NAME_MAX)
    : '';
// Game version a room belongs to (the list only shows rooms of the asker's own version), or null.
const listVersion = x => (typeof x === 'string' && /^\d[\w.+-]{0,23}$/.test(x) ? x : null);
// The public listing stored with a room, or null when the host did not list it (b.listed must be exactly true) or the data is invalid.
export function tagListing(b, place = '') {
  if (b?.listed !== true) return null;
  const name = cleanRoomName(b.name),
    version = listVersion(b.version);
  if (!name || !version) return null;
  const character = Number.isInteger(b.character) && b.character >= 0 && b.character < 1000 ? b.character : null,
    level = Number.isInteger(b.level) && b.level >= -1 && b.level <= 6 ? b.level : 0;
  return {
    name,
    version,
    character,
    level,
    ...(b.easy === true ? { easy: true } : {}),
    ...(parsePlace(place) ? { place } : {})
  };
}
// Spectating (user, 2026-12-07). A full room (both seats held, or a started run) answers a new client's join that sends
// watch:true, and the room list's Watch button (action 'watch'), with the room's watch key instead of an error: the
// key lets a spectator onto the room hub (hub.mjs TagHub), where the host sends what spectators see. Older clients send
// no watch flag and keep the old answers. The key is made once per room and kept with it.
// Discord Dec 10 (JP; the dev: "hiding lobbies that started a run and have been disconnected for more than 5 minutes").
// Finished Tag runs stay until their room expires, so the list showed them to spectators, who then waited for a host who
// had gone. The room hub reports the host's last socket closing (hub.mjs, action hostAway); a started room whose host
// has been away HOST_AWAY_HIDE leaves the list, and comes back when the host reconnects (hostBack). Direct joins with
// the code are unchanged.
// Dead rooms (user, 2026-12-10: "make sure that inactive rooms where the players are disconnected don't show on the room
// list anymore"): every listed room, started or not, leaves the list once its host has had no live hub connection for
// ROOM_AWAY_HIDE, and a new room counts as away from the moment it is made until the host's first hub connect, so a
// host that never got there drops off too. 90 s outlasts a network switch or a short screen-off (hub-socket.js retries
// at most every 30 s, ~37 s with jitter), and a dead room is gone within a minute and a half. Hiding is all it does:
// the room, its seats and its Tag save data stay, joins with the code work as before, and the host's next connect lists
// it again. HOST_AWAY_HIDE is the old name.
export const ROOM_AWAY_HIDE = 90000,
  HOST_AWAY_HIDE = ROOM_AWAY_HIDE;
export const SEAT_IN_RUN =
  "Player 2's seat in this run belongs to the device that joined it. Rejoin from that device, or ask the host to open a new room.";
// Rooms in memory (this.rooms: code -> room); save() persists through the injected callback.
export class Registry {
  constructor({
    saved = {},
    clock = () => Date.now(),
    save = async () => {},
    ice = async () => [],
    presence = async () => true,
    seatOnline = async () => true
  } = {}) {
    this.clock = clock;
    this.saveState = save;
    this.ice = ice;
    this.presence = presence;
    this.seatOnline = seatOnline;
    this.rooms = new Map();
    this.attempts = new Map();
    this.lastSave = 0;
    this.lastPrune = 0;
    for (const [code, r] of Object.entries(saved))
      if (clock() - r.touched < 86400000)
        this.rooms.set(code, { ...r, generation: r.generation, queues: r.queues || [[], []], seq: r.seq || 0 });
  }
  // Tag rooms that have been empty for 10 minutes are deleted (user, 2026-11-17). Hub sockets don't refresh `touched`,
  // so a room untouched that long asks its hub whether anyone is still connected: an empty room goes, a room still in
  // play is marked fresh and asked again 10 minutes later. Runs at most once a minute, on create and join, and asks at
  // most PRUNE_BATCH hubs at a time; a hub that can't answer counts as occupied.
  async pruneEmpty(now) {
    if (now - this.lastPrune < 60000) return;
    this.lastPrune = now;
    let changed = false,
      asked = 0;
    for (const [code, r] of [...this.rooms]) {
      if (now - r.touched < EMPTY_ROOM_MS) continue;
      if (asked++ >= PRUNE_BATCH) break;
      const occupied = await this.presence(code).catch(() => true);
      if (occupied) r.touched = now;
      else this.rooms.delete(code);
      changed = true;
    }
    if (changed) await this.save();
  }
  // The answer that makes a client a spectator: the room's watch key, made the first time anyone watches.
  async watchTicket(code, r) {
    if (!r.watch) {
      r.watch = token();
      await this.save();
    }
    return { code, spectate: true, watch: r.watch, started: !!r.started };
  }
  // Writes every room in its saved form (the field names are the stored format) through the injected saveState.
  async save() {
    const data = {};
    for (const [code, r] of this.rooms)
      data[code] = {
        ...(r.listing ? { listing: r.listing, created: r.created } : {}),
        ...(r.watch ? { watch: r.watch } : {}),
        ...(r.hostAway ? { hostAway: r.hostAway } : {}),
        tokens: r.tokens,
        joinedAt: r.joinedAt || 0,
        joinId: r.joinId || null,
        generation: r.generation,
        touched: r.touched,
        started: r.started,
        relay: !!r.relay,
        queues: r.queues,
        seq: r.seq
      };
    await this.saveState(data);
    this.lastSave = this.clock();
  }
  // The host's last hub socket closed at `at` (hub.mjs) / the host connected again (worker.mjs /v3/hub sets hostSeen in
  // memory, then hostBack). A report older than the host's latest connect is late and ignored. Every room counts (Dec 10).
  async hostAway(code, at) {
    const r = this.rooms.get(String(code || ''));
    if (!r || r.hostAway || (r.hostSeen && Number.isFinite(at) && r.hostSeen >= at)) return;
    r.hostAway = this.clock();
    await this.save();
  }
  // The host's hub socket is back: the room no longer counts as host-away.
  async hostBack(code) {
    const r = this.rooms.get(String(code || ''));
    if (!r?.hostAway) return;
    delete r.hostAway;
    await this.save();
  }
  // Runs one operation (see the list at the top). `auth` is the seat token from the Authorization header, `address` the caller's IP for the
  // attempt limit, `place` the X-Place header the Worker set.
  async request(action, b, auth = '', address = 'unknown', place = '') {
    const now = this.clock();
    for (const [code, r] of this.rooms) if (now - r.touched >= 86400000) this.rooms.delete(code);
    if (['create', 'join', 'watch'].includes(action)) {
      for (const [key, list] of this.attempts) if (now - list.at(-1) > 60000) this.attempts.delete(key);
      if (this.attempts.size > 4096 && !this.attempts.has(address))
        throw Error('Room service is busy. Try again shortly.');
      const list = (this.attempts.get(address) || []).filter(t => now - t < 60000);
      if (list.length >= 12) throw Error('Too many attempts. Wait one minute.');
      list.push(now);
      this.attempts.set(address, list);
    }
    if (action === 'create' || action === 'join' || action === 'list' || action === 'watch') await this.pruneEmpty(now);
    if (action === 'list') {
      // A client that can spectate (watch:true) also sees full rooms, marked watch, after the open ones. A started room
      // with a free seat stays hidden, as before.
      const version = listVersion(b.version),
        here = parsePlace(place),
        rooms = [],
        spectating = b.watch === true;
      for (const [code, r] of this.rooms) {
        const l = r.listing;
        if (!l || l.version !== version) continue;
        if (r.hostAway && now - r.hostAway >= ROOM_AWAY_HIDE) continue;
        const full = !!r.tokens[1];
        if (full ? !spectating : r.started) continue;
        rooms.push({
          code,
          name: l.name,
          character: l.character,
          level: l.level,
          ...(l.easy ? { easy: true } : {}),
          ...(full ? { watch: true } : {}),
          ping: estimatePing(here, parsePlace(l.place)),
          at: r.created || 0
        });
      }
      return {
        rooms: rooms
          .sort((a, b) => (a.watch ? 1 : 0) - (b.watch ? 1 : 0) || b.at - a.at)
          .slice(0, LIST_LIMIT)
          .map(({ at, ...room }) => room)
      };
    }
    // No room limit (user, 2026-11-17): rooms left empty for EMPTY_ROOM_MS are deleted instead (pruneEmpty).
    if (action === 'create') {
      const iceServers = await this.ice();
      let code;
      do {
        code = random(5);
      } while (this.rooms.has(code));
      const secret = token();
      const listing = tagListing(b, place);
      this.rooms.set(code, {
        ...(listing ? { listing, created: now } : {}),
        hostAway: now,
        tokens: [secret, null],
        generation: 0,
        queues: [[], []],
        seq: 0,
        touched: now,
        started: false
      });
      await this.save();
      return { code, token: secret, seat: 0, protocol: 1, generation: 0, started: false, iceServers };
    }
    const code = String(b.code || '').toUpperCase(),
      r = this.rooms.get(code);
    if (!r) throw Error('Room not found or expired.');
    if (action === 'watch') return this.watchTicket(code, r);
    if (action === 'join') {
      let seat,
        secret,
        resumed = false,
        again = false;
      const joinId = typeof b.joinId === 'string' && b.joinId.length <= 64 ? b.joinId : null;
      // Resume: a device that still has its seat token reconnects to the same seat; the generation rises so old connections are told they were replaced.
      if (b.resumeToken) {
        seat = r.tokens.indexOf(b.resumeToken);
        if (seat < 0) throw Error('This device cannot resume that seat.');
        secret = b.resumeToken;
        resumed = true;
      }
      // A retry of a join whose answer never arrived (the client gives up after 10 s) gets the same seat back.
      else if (r.tokens[1] && joinId && r.joinId === joinId) {
        seat = 1;
        secret = r.tokens[1];
        again = true;
      } else {
        // Player 2's seat token lives only on the device that joined. A player who lost it (Exit while offline, a lost
        // join answer, another device) was told "two players" for good (bug report, 2026-11-23). In the lobby nothing is
        // lost yet, so a seat whose player is off the hub passes to the new joiner; a started run keeps its seat.
        if (r.tokens[1]) {
          if (r.started) {
            if (b.watch === true) return this.watchTicket(code, r);
            throw Error(SEAT_IN_RUN);
          }
          if (now - (r.joinedAt || 0) < SEAT_GRACE || (await this.seatOnline(code, 1).catch(() => true))) {
            if (b.watch === true) return this.watchTicket(code, r);
            throw Error(SEAT_TAKEN);
          }
        }
        seat = 1;
        secret = token();
      }
      const iceServers = await this.ice();
      if (resumed || again || r.tokens[1]) {
        r.queues = [[], []];
        r.generation++;
      }
      if (!resumed && !again) {
        r.tokens[1] = secret;
        r.joinedAt = now;
        r.joinId = joinId;
      }
      r.touched = now;
      await this.save();
      return {
        code,
        token: secret,
        seat,
        protocol: 1,
        generation: r.generation,
        started: r.started,
        relay: !!r.relay,
        resumed,
        iceServers
      };
    }
    const seat = r.tokens.indexOf(auth);
    if (!auth || seat < 0) throw Error('Invalid room session.');
    r.touched = now;
    if (seat === 0 && r.hostAway) delete r.hostAway;
    if (action === 'started') {
      if (seat !== 0) throw Error('Only the host can start.');
      r.started = true;
      await this.save();
      return { ok: true };
    }
    if (action === 'fallback') {
      if (!r.relay) {
        r.relay = true;
        r.generation++;
        r.queues = [[], []];
        await this.save();
      }
      return { ok: true };
    }
    if (action === 'poll') {
      if (!Number.isSafeInteger(b.after) || b.after < 0) throw Error('Invalid message cursor.');
      if (b.generation === r.generation) r.queues[seat] = r.queues[seat].filter(m => m.sequence > b.after);
      if (now - this.lastSave >= 60000) await this.save();
      return { messages: r.queues[seat], joined: !!r.tokens[1], generation: r.generation, relay: !!r.relay };
    }
    if (action === 'signal') {
      if (b.generation !== r.generation) throw Error('Connection was replaced. Reconnect this peer.');
      if (!b.message || !['offer', 'answer', 'candidate'].includes(b.message.type))
        throw Error('Only connection signals are accepted.');
      if (JSON.stringify(b.message).length > 48000) throw Error('Signal too large.');
      const queue = r.queues[1 - seat];
      if (queue.length >= 256) throw Error('Peer is not receiving signals.');
      queue.push({ sequence: ++r.seq, message: b.message });
      await this.save();
      return { ok: true };
    }
    if (action === 'leave') {
      if (seat === 0) this.rooms.delete(code);
      else {
        r.tokens[1] = null;
        r.queues = [[], []];
        r.generation++;
      }
      await this.save();
      return { ok: true };
    }
    throw Error('Unknown room operation.');
  }
}
