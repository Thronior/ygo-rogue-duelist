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
// Size of the code alphabet.
const ALPHABET_SIZE = 32;
// Characters in a room code.
const ROOM_CODE_LENGTH = 5;
// Random bytes in a seat token (64 hex characters).
const TOKEN_BYTES = 32;
// A room nobody touched for this long (24 h, ms) is dropped.
const ROOM_LIFETIME = 86400000;
// Create/join/watch attempts allowed per address per ATTEMPT_WINDOW ms; addresses tracked at most.
const ATTEMPT_LIMIT = 12;
const ATTEMPT_WINDOW = 60000;
const MAX_TRACKED_ADDRESSES = 4096;
// pruneEmpty runs at most once per this many ms; an idle poll saves the rooms at most this often too.
const PRUNE_EVERY = 60000;
const POLL_SAVE_EVERY = 60000;
// Longest signal message (JSON characters) and most signals waiting for one peer.
const SIGNAL_MAX = 48000;
const SIGNAL_QUEUE_MAX = 256;
// Longest joinId a client may send.
const JOIN_ID_MAX = 64;
// Duelist ids run below this; Tag LVLs run -1 (relicless) to MAX_TAG_LEVEL.
const CHARACTER_LIMIT = 1000;
const MAX_TAG_LEVEL = 6;
// Ping estimate: Earth's diameter in km, fixed cost of a connection in ms, and km of route per ms of round trip.
const EARTH_DIAMETER_KM = 12742;
const BASE_PING_MS = 15;
const KM_PER_PING_MS = 60;
// count random characters of the alphabet; 256 is a multiple of 32, so `byte % 32` favours no character.
const random = count =>
  Array.from(crypto.getRandomValues(new Uint8Array(count)), byte => alphabet[byte % ALPHABET_SIZE]).join('');
// 64 hex characters, a seat's secret.
const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)), byte => byte.toString(16).padStart(2, '0')).join('');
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
const coarse = degrees => Math.round(Number(degrees) * 2) / 2;
// Coarse "lat,lon" (rounded to 0.5 degrees) from Cloudflare's request.cf, or '' when unknown. Only a rough location is ever kept.
export function placeOf(cf) {
  const lat = Number(cf?.latitude),
    lon = Number(cf?.longitude);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)
    ? `${coarse(lat)},${coarse(lon)}`
    : '';
}
// Reads back placeOf's text into [lat, lon] or null.
export function parsePlace(place) {
  const match = /^(-?\d{1,2}(?:\.5|\.0)?),(-?\d{1,3}(?:\.5|\.0)?)$/.exec(typeof place === 'string' ? place : '');
  if (!match) return null;
  const lat = +match[1],
    lon = +match[2];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : null;
}
// Round trip in ms from great-circle distance: fibre is about 200 km per ms each way, real routes run longer, and
// every connection pays a base cost. Unknown places give null (sorted last).
export function estimatePing(from, to) {
  if (!from || !to) return null;
  // Haversine formula.
  const radians = Math.PI / 180,
    dLat = (to[0] - from[0]) * radians,
    dLon = (to[1] - from[1]) * radians,
    haversine =
      Math.sin(dLat / 2) ** 2 + Math.cos(from[0] * radians) * Math.cos(to[0] * radians) * Math.sin(dLon / 2) ** 2,
    km = EARTH_DIAMETER_KM * Math.asin(Math.min(1, Math.sqrt(haversine)));
  return Math.round(BASE_PING_MS + km / KM_PER_PING_MS);
}
// Room name typed by the host: control characters and angle brackets removed, spaces collapsed, cut to ROOM_NAME_MAX.
export const cleanRoomName = value =>
  typeof value === 'string'
    ? value
        .replace(/[\u0000-\u001f\u007f<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, ROOM_NAME_MAX)
    : '';
// Game version a room belongs to (the list only shows rooms of the asker's own version), or null.
const listVersion = value => (typeof value === 'string' && /^\d[\w.+-]{0,23}$/.test(value) ? value : null);
// The public listing stored with a room, or null when the host did not list it (body.listed must be exactly true) or the data is invalid.
export function tagListing(body, place = '') {
  if (body?.listed !== true) return null;
  const name = cleanRoomName(body.name),
    version = listVersion(body.version);
  if (!name || !version) return null;
  const character =
      Number.isInteger(body.character) && body.character >= 0 && body.character < CHARACTER_LIMIT
        ? body.character
        : null,
    level = Number.isInteger(body.level) && body.level >= -1 && body.level <= MAX_TAG_LEVEL ? body.level : 0;
  return {
    name,
    version,
    character,
    level,
    ...(body.easy === true ? { easy: true } : {}),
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
    for (const [code, room] of Object.entries(saved))
      if (clock() - room.touched < ROOM_LIFETIME)
        this.rooms.set(code, {
          ...room,
          generation: room.generation,
          queues: room.queues || [[], []],
          seq: room.seq || 0
        });
  }
  // Tag rooms that have been empty for EMPTY_ROOM_MS (an hour since 2026-11-27; 10 minutes when added on 2026-11-17) are
  // deleted. Hub sockets don't refresh `touched`, so a room untouched that long asks its hub whether anyone is still
  // connected: an empty room goes, a room still in play is marked fresh and asked again EMPTY_ROOM_MS later. Runs at most
  // once a minute, on create, join, list and watch, and asks at most PRUNE_BATCH hubs at a time; a hub that can't answer
  // counts as occupied.
  async pruneEmpty(now) {
    if (now - this.lastPrune < PRUNE_EVERY) return;
    this.lastPrune = now;
    let changed = false,
      asked = 0;
    for (const [code, room] of [...this.rooms]) {
      if (now - room.touched < EMPTY_ROOM_MS) continue;
      if (asked++ >= PRUNE_BATCH) break;
      const occupied = await this.presence(code).catch(() => true);
      if (occupied) room.touched = now;
      else this.rooms.delete(code);
      changed = true;
    }
    if (changed) await this.save();
  }
  // The answer that makes a client a spectator: the room's watch key, made the first time anyone watches.
  async watchTicket(code, room) {
    if (!room.watch) {
      room.watch = token();
      await this.save();
    }
    return { code, spectate: true, watch: room.watch, started: !!room.started };
  }
  // Writes every room in its saved form (the field names are the stored format) through the injected saveState.
  async save() {
    const data = {};
    for (const [code, room] of this.rooms)
      data[code] = {
        ...(room.listing ? { listing: room.listing, created: room.created } : {}),
        ...(room.watch ? { watch: room.watch } : {}),
        ...(room.hostAway ? { hostAway: room.hostAway } : {}),
        tokens: room.tokens,
        joinedAt: room.joinedAt || 0,
        joinId: room.joinId || null,
        generation: room.generation,
        touched: room.touched,
        started: room.started,
        relay: !!room.relay,
        queues: room.queues,
        seq: room.seq
      };
    await this.saveState(data);
    this.lastSave = this.clock();
  }
  // The host's last hub socket closed at `at` (hub.mjs) / the host connected again (worker.mjs /v3/hub sets hostSeen in
  // memory, then hostBack). A report older than the host's latest connect is late and ignored. Every room counts (Dec 10).
  async hostAway(code, at) {
    const room = this.rooms.get(String(code || ''));
    if (!room || room.hostAway || (room.hostSeen && Number.isFinite(at) && room.hostSeen >= at)) return;
    room.hostAway = this.clock();
    await this.save();
  }
  // The host's hub socket is back: the room no longer counts as host-away.
  async hostBack(code) {
    const room = this.rooms.get(String(code || ''));
    if (!room?.hostAway) return;
    delete room.hostAway;
    await this.save();
  }
  // Runs one operation (see the list at the top). `auth` is the seat token from the Authorization header, `address` the caller's IP for the
  // attempt limit, `place` the X-Place header the Worker set.
  async request(action, body, auth = '', address = 'unknown', place = '') {
    const now = this.clock();
    for (const [code, room] of this.rooms) if (now - room.touched >= ROOM_LIFETIME) this.rooms.delete(code);
    if (['create', 'join', 'watch'].includes(action)) {
      for (const [key, list] of this.attempts) if (now - list.at(-1) > ATTEMPT_WINDOW) this.attempts.delete(key);
      if (this.attempts.size > MAX_TRACKED_ADDRESSES && !this.attempts.has(address))
        throw Error('Room service is busy. Try again shortly.');
      const list = (this.attempts.get(address) || []).filter(at => now - at < ATTEMPT_WINDOW);
      if (list.length >= ATTEMPT_LIMIT) throw Error('Too many attempts. Wait one minute.');
      list.push(now);
      this.attempts.set(address, list);
    }
    if (action === 'create' || action === 'join' || action === 'list' || action === 'watch') await this.pruneEmpty(now);
    if (action === 'list') {
      // A client that can spectate (watch:true) also sees full rooms, marked watch, after the open ones. A started room
      // with a free seat stays hidden, as before.
      const version = listVersion(body.version),
        here = parsePlace(place),
        rooms = [],
        spectating = body.watch === true;
      for (const [code, room] of this.rooms) {
        const listing = room.listing;
        if (!listing || listing.version !== version) continue;
        if (room.hostAway && now - room.hostAway >= ROOM_AWAY_HIDE) continue;
        const full = !!room.tokens[1];
        if (full ? !spectating : room.started) continue;
        rooms.push({
          code,
          name: listing.name,
          character: listing.character,
          level: listing.level,
          ...(listing.easy ? { easy: true } : {}),
          ...(full ? { watch: true } : {}),
          ping: estimatePing(here, parsePlace(listing.place)),
          at: room.created || 0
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
        code = random(ROOM_CODE_LENGTH);
      } while (this.rooms.has(code));
      const secret = token();
      const listing = tagListing(body, place);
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
    const code = String(body.code || '').toUpperCase(),
      room = this.rooms.get(code);
    if (!room) throw Error('Room not found or expired.');
    if (action === 'watch') return this.watchTicket(code, room);
    if (action === 'join') {
      let seat,
        secret,
        resumed = false,
        again = false;
      const joinId = typeof body.joinId === 'string' && body.joinId.length <= JOIN_ID_MAX ? body.joinId : null;
      // Resume: a device that still has its seat token reconnects to the same seat; the generation rises so old connections are told they were replaced.
      if (body.resumeToken) {
        seat = room.tokens.indexOf(body.resumeToken);
        if (seat < 0) throw Error('This device cannot resume that seat.');
        secret = body.resumeToken;
        resumed = true;
      }
      // A retry of a join whose answer never arrived (the client gives up after 10 s) gets the same seat back.
      else if (room.tokens[1] && joinId && room.joinId === joinId) {
        seat = 1;
        secret = room.tokens[1];
        again = true;
      } else {
        // Player 2's seat token lives only on the device that joined. A player who lost it (Exit while offline, a lost
        // join answer, another device) was told "two players" for good (bug report, 2026-11-23). In the lobby nothing is
        // lost yet, so a seat whose player is off the hub passes to the new joiner; a started run keeps its seat.
        if (room.tokens[1]) {
          if (room.started) {
            if (body.watch === true) return this.watchTicket(code, room);
            throw Error(SEAT_IN_RUN);
          }
          if (now - (room.joinedAt || 0) < SEAT_GRACE || (await this.seatOnline(code, 1).catch(() => true))) {
            if (body.watch === true) return this.watchTicket(code, room);
            throw Error(SEAT_TAKEN);
          }
        }
        seat = 1;
        secret = token();
      }
      const iceServers = await this.ice();
      if (resumed || again || room.tokens[1]) {
        room.queues = [[], []];
        room.generation++;
      }
      if (!resumed && !again) {
        room.tokens[1] = secret;
        room.joinedAt = now;
        room.joinId = joinId;
      }
      room.touched = now;
      await this.save();
      return {
        code,
        token: secret,
        seat,
        protocol: 1,
        generation: room.generation,
        started: room.started,
        relay: !!room.relay,
        resumed,
        iceServers
      };
    }
    const seat = room.tokens.indexOf(auth);
    if (!auth || seat < 0) throw Error('Invalid room session.');
    room.touched = now;
    if (seat === 0 && room.hostAway) delete room.hostAway;
    if (action === 'started') {
      if (seat !== 0) throw Error('Only the host can start.');
      room.started = true;
      await this.save();
      return { ok: true };
    }
    if (action === 'fallback') {
      if (!room.relay) {
        room.relay = true;
        room.generation++;
        room.queues = [[], []];
        await this.save();
      }
      return { ok: true };
    }
    if (action === 'poll') {
      if (!Number.isSafeInteger(body.after) || body.after < 0) throw Error('Invalid message cursor.');
      if (body.generation === room.generation)
        room.queues[seat] = room.queues[seat].filter(signal => signal.sequence > body.after);
      if (now - this.lastSave >= POLL_SAVE_EVERY) await this.save();
      return {
        messages: room.queues[seat],
        joined: !!room.tokens[1],
        generation: room.generation,
        relay: !!room.relay
      };
    }
    if (action === 'signal') {
      if (body.generation !== room.generation) throw Error('Connection was replaced. Reconnect this peer.');
      if (!body.message || !['offer', 'answer', 'candidate'].includes(body.message.type))
        throw Error('Only connection signals are accepted.');
      if (JSON.stringify(body.message).length > SIGNAL_MAX) throw Error('Signal too large.');
      const queue = room.queues[1 - seat];
      if (queue.length >= SIGNAL_QUEUE_MAX) throw Error('Peer is not receiving signals.');
      queue.push({ sequence: ++room.seq, message: body.message });
      await this.save();
      return { ok: true };
    }
    if (action === 'leave') {
      if (seat === 0) this.rooms.delete(code);
      else {
        room.tokens[1] = null;
        room.queues = [[], []];
        room.generation++;
      }
      await this.save();
      return { ok: true };
    }
    throw Error('Unknown room operation.');
  }
}
