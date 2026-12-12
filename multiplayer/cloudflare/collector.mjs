// Ultimate Collector and Draft Duel rooms. CollectorRegistry is the Durable Object 'collectors-v1' (binding COLLECTOR); DraftRegistry (subclass,
// bottom of the file, object 'draft-v1', binding DRAFT, draftMode=true) is a separate instance so draft identities never enter Collector pools.
// worker.mjs routes POST /v2/collector/<op> and /v2/draft/<op> here (the op is the last path segment); the WebSocket /v3/collector/hub and
// /v3/draft/hub also arrive here (connectHub) and are passed on to the room's MatchHub (hub.mjs). Clients: android/web collector-ui.js, draft-ui.js,
// quick-match.js. Rules shared with the clients are in android/web/collector-rules.js; card data in collector-cards.json, packs in draft-pool.mjs.
// Request body (JSON, max 1,000,000 bytes): {id, token, ...}; id is the player's id (1-64 characters of A-Z a-z 0-9 _ -) and token (40+ characters) the
// secret that proves it, set on 'register' and compared on every later call ('Invalid Collector credentials.' otherwise). Optional: version (game
// version, rooms only pair equal versions), net:3 (the client uses the room hub; older ones poll), draft (client protocol, see draftProtocol), sleeve.
// Operations: register {duelist}; rooms {version, watch?}; watch {code}; fallen; leaderboard; delete; deck {deck}; host {listed?, name?, noRelics?,
// starterRelics?, size?}; join {code, watch?}; leave; open-ready, ready, move {from, to} (2v2 lobby), pick, continue (Draft loop); response, clock, result,
// surrender, emote (duels not on the hub); side, unready, first, next (between duels); prizes {indices}. Any other op just returns the player's state.
// Answer: {record, seat, room, now} (record = the player without token) or {error} with status 400. Storage rows (live data, names must stay):
// 'collector:<players|rooms>:<id>:<n>' text chunks of 30,000 characters, '...:meta' {count}, 'collector:timing:<code>' (clock fields kept apart
// because they change often), 'draftprune:budget'. Writes are saved only when the text changed, to spare the daily row allowance.
import {
  draftPool,
  draftOffer,
  openBooster,
  minDeckFor,
  RANDOM_PACK,
  randomSeed,
  DRAFT_RELICS,
  randomizedLoadout,
  loadout
} from './draft-pool.mjs';
import { draftStarter, loadoutStarter, dealStarter } from '../../android/web/draft-starters.js';
import {
  validateDeck,
  validateDraftDeck,
  deckCards,
  rankFor,
  randomAllowance,
  roomSize,
  teamOf,
  teamSeats,
  duelOrder,
  teamsFromSlots,
  moveSlot
} from '../../android/web/collector-rules.js';
import cards from './collector-cards.json' with { type: 'json' };
import { isDuelAdmin, isShowAdmin } from '../../android/web/room-admin.js';
import { cleanRoomName, LIST_LIMIT, parsePlace, estimatePing, ROOM_AWAY_HIDE } from './registry.mjs';
// Number of distinct 32-bit random words (2^32): uniform draws and the rejection limit of the deck shuffle.
const UINT32_RANGE = 4294967296;
// Times in ms. Polling rooms (no hub): DISCONNECT_ALLOWANCE per seat for a whole match, TURN_CLOCK per turn, and
// SILENCE_GRACE of silence before either is charged. HOUR for the Draft cleanup ages (prune).
const DISCONNECT_ALLOWANCE = 300000,
  TURN_CLOCK = 180000,
  SILENCE_GRACE = 15000,
  HOUR = 3600000;
// A polling room's clock alarm runs this long after a save that left such a room in play (ms).
const POLL_ALARM_DELAY = 10000;
// Stored rows hold JSON text in chunks of ROW_CHUNK_CHARS characters (the 'collector:<kind>:<id>:<n>' rows).
const ROW_CHUNK_CHARS = 30000;
// Largest request body accepted (bytes).
const MAX_BODY_BYTES = 1000000;
// A full Main Deck: the minimum for the fallen list and leaderboard, and for Draft rooms outside the draft loop.
const FULL_DECK = 40;
// Duel wins that take a best-of-three match.
const MATCH_WINS = 2;
// Draft loop: the first win target, and how much each "continue" vote raises it.
const TARGET_STEP = 3;
// Draft client protocol levels (draftProtocol; see the comment there).
const PROTOCOL_LOOP = 2,
  PROTOCOL_NO_RELICS = 3,
  PROTOCOL_RANDOM_PACK = 4,
  PROTOCOL_2V2 = 5,
  PROTOCOL_STARTER_RELICS = 6;
// The `net` value of clients that use the room hub (older ones poll).
const HUB_NET = 3;
// Highest challenge level; reaching it with a duelist unlocks that duelist's card sleeve.
const MAX_CHALLENGE_LEVEL = 6;
// Registering player: at most MAX_POOL_CARDS pool cards and MAX_NAME_LENGTH name characters; the secret token has at
// least MIN_TOKEN_LENGTH characters.
const MAX_POOL_CARDS = 30000,
  MAX_NAME_LENGTH = 32,
  MIN_TOKEN_LENGTH = 40;
// Characters in a room code; random bytes in a spectator watch key (shown as twice as many hex characters).
const ROOM_CODE_LENGTH = 5,
  WATCH_KEY_BYTES = 32;
// Shortest time between two emotes of one seat (ms); longest duel response accepted (characters of JSON).
const EMOTE_SPACING = 1500,
  MAX_RESPONSE_CHARS = 16384;
// Copies the Collector match winner takes from the loser's start deck.
const PRIZE_COPIES = 5;
// Draft player history: newest matches kept, and games kept per match.
const HISTORY_MATCHES = 20,
  HISTORY_GAMES = 12;
const DRAFT_RELIC_KEYS = new Set(DRAFT_RELICS);
// Draft relics whose "When acquired, add ... to your card pool" happens at the Draft Screen pick (draftOp 'pick').
const RELIC_POOL_CARDS = { final_hour: cards.filter(card => card.name === 'Final Countdown').map(card => card.id) };
// Room tool support: true for game versions 0.2.37 and later, which understand admin events (see room-admin.js).
const adminClients = version => {
  const [major, minor, patch] = String(version || '0')
    .split('.')
    .map(part => parseInt(part, 10) || 0);
  return major > 0 || minor > 2 || (minor === 2 && patch >= 37);
};
const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
// Both clients run the duel engine themselves, so a room only pairs players on the same game version.
// Clients before 0.2.4 send none and still pair with each other.
const gameVersion = body =>
  typeof body.version === 'string' && /^\d[\w.+-]{0,23}$/.test(body.version) ? body.version : null;
// Draft client protocol: 2 = draft loop (2026-11-13), 3 = also knows "No relics" rooms (2026-11-15), 4 = builds Random
// Pack boosters from seeds and plays second loadouts (2026-11-16), 5 = also 2v2 rooms of four players (room.size 4,
// 2026-11-26), 6 = also "Starter relics" rooms (room.starterRelics, 2026-12-01). Older clients send none.
const draftProtocol = body => (Number.isInteger(body.draft) ? body.draft : 0);
// Shuffle once on the server at each game boundary. Both clients and reconnects
// receive the same persisted order; editor order and prize snapshots stay intact.
export function shuffleCollectorDeck(deck, randomWord = () => crypto.getRandomValues(new Uint32Array(1))[0]) {
  const result = structuredClone(deck);
  for (let i = result.main.length - 1; i > 0; i--) {
    const range = i + 1,
      limit = UINT32_RANGE - (UINT32_RANGE % range);
    let word;
    do {
      word = randomWord();
    } while (word >= limit);
    const j = word % range;
    [result.main[i], result.main[j]] = [result.main[j], result.main[i]];
  }
  return result;
}
// Card sleeve (android/web/sleeves.js, 2026-11-12): a cosmetic the opponent's client draws on this player's face-down
// cards. Kept to its key and the one unlock that proves it (the client checks it like a Tag partner's); never trusted
// for anything else. Older clients send none and keep the standard back.
export function sleeveOf(sleeve) {
  if (!sleeve || typeof sleeve !== 'object') return null;
  const key = sleeve.key;
  // A number key is a duelist id (below 1000): that duelist's sleeve, proven by a cleared top challenge level.
  if (Number.isInteger(key) && key >= 0 && key < 1000)
    return Number(sleeve.proof?.character_levels?.[key]) >= MAX_CHALLENGE_LEVEL
      ? { key, proof: { character_levels: { [key]: MAX_CHALLENGE_LEVEL } } }
      : null;
  if (typeof key === 'string' && /^[a-z0-9-]{1,64}$/.test(key))
    return Array.isArray(sleeve.proof?.sleeves_earned) && sleeve.proof.sleeves_earned.includes(key)
      ? { key, proof: { sleeves_earned: [key] } }
      : null;
  return null;
}
// PRUNE_KEY holds the day's count of rows deleted by prune(); PRUNE_DAILY caps those deletes per UTC day.
const PRUNE_KEY = 'draftprune:budget',
  PRUNE_DAILY = 20000;
// Spectating (user, 2026-12-07: "Joining full rooms automatically makes you a spectator"). A room that is full or already
// playing answers a join that sends watch:true, and the room list's Watch button (op 'watch', no player needed), with a
// watch ticket: the room's watch key, made once and kept with the room, and the public room (watchRoom) that lets a
// spectator's client replay the duel like a player's. The key lets the spectator onto the match hub (hub.mjs), which
// never lets it act. Rooms from before the hub (no room.hub) cannot be watched. Older clients send no watch flag.
const watchable = room => !!room && room.phase !== 'complete' && !room.cancelled && !!room.hub;
// Dead rooms (user, 2026-12-10: "inactive rooms where the players are disconnected don't show on the room list"). A hub
// room carries `away` (when its last player socket closed; the match hub reports it, hub.mjs MatchHub.drop) from the
// moment it is made until a player's first hub connect, and again whenever every seat has left. The list skips rooms
// away for ROOM_AWAY_HIDE (90 s, registry.mjs); any player's hub connect clears it and lists the room again. Nothing
// else changes: the room, its seats and joins with the code stay as they were. `away` rides in the small timing row.
// Room fields that change every few seconds; saved in their own small row 'collector:timing:<code>' instead of rewriting the whole room.
const TIMING = ['seen', 'charged', 'disconnectLeft', 'turnLeft', 'clockAt', 'away'];
// A hub room every player has been away from for ROOM_AWAY_HIDE: left off the room list (see Dead rooms above).
const deadRoom = (room, now) => !!room.hub && !!room.away && now - room.away >= ROOM_AWAY_HIDE;
// The only room fields a spectator is shown (watchRoom); no tokens, pools or other private data.
const WATCH_FIELDS = [
  'code',
  'phase',
  'game',
  'score',
  'first',
  'seed',
  'size',
  'slots',
  'teams',
  'loop',
  'relics',
  'starters',
  'noRelics',
  'starterRelics',
  'randomPack',
  'round',
  'target',
  'winner',
  'reason',
  'ended',
  'games',
  'listed',
  'name'
];
// One instance keeps all players and rooms in memory (this.data = {players, rooms}); the requests are queued through this.tail.
export class CollectorRegistry {
  constructor(ctx, env) {
    this.validate = validateDeck;
    this.ctx = ctx;
    this.env = env;
    this.tail = Promise.resolve();
    // In memory only: liveAt = room code -> time of its last player hub connect (a late 'away' report older than it is
    // ignored); cache / timingCache = the stored text of each row, so persist() writes only rows that changed.
    this.liveAt = new Map();
    this.cache = new Map();
    this.timingCache = new Map();
    this.alarmAt = null;
    ctx.blockConcurrencyWhile(async () => {
      this.data = { players: {}, rooms: {} };
      const stored = await ctx.storage.list({ prefix: 'collector:' });
      for (const [key, meta] of stored) {
        if (!key.endsWith(':meta')) continue;
        const base = key.slice(0, -5);
        let text = '';
        for (let i = 0; i < meta.count; i++) text += stored.get(base + ':' + i);
        const value = JSON.parse(text),
          [, kind, id] = base.split(':');
        this.data[kind][id] = value;
        this.cache.set(base, { text, count: meta.count });
      }
      for (const [id, room] of Object.entries(this.data.rooms)) {
        const timing = stored.get('collector:timing:' + id);
        if (timing) {
          Object.assign(room, timing);
          this.timingCache.set(id, JSON.stringify(timing));
        }
      }
      if (this.ctx.storage.getAlarm) this.alarmAt = await this.ctx.storage.getAlarm();
      this.pruneBudget = (ctx.storage.get && (await ctx.storage.get(PRUNE_KEY))) || { day: '', rows: 0 };
    });
  }
  // Draft cleanup (2026-11-13): rooms and players were never deleted, and every wake lists all of them, so DraftRegistry
  // alone read ~4.4M of the 5M daily rows_read. Finished rooms go 2 h after their last activity (stuck ones after 48 h);
  // a Draft player (one per draft, dropped by the client afterwards) goes once it has no room and is a day old. Deleting a
  // row is a write, so at most PRUNE_DAILY rows go per UTC day; the rest follow on later days. Ultimate Collector data
  // (persistent collectors, leaderboard) is never pruned.
  prune(now = Date.now()) {
    if (!this.draftMode) return;
    for (const [code, room] of Object.entries(this.data.rooms)) {
      const last = Math.max(0, ...(room.seen || []), ...(room.games || []).map(game => game.at || 0));
      if (now - last >= (room.phase === 'complete' ? 2 : 48) * HOUR) delete this.data.rooms[code];
    }
    for (const [id, player] of Object.entries(this.data.players)) {
      if (player.room && this.data.rooms[player.room]) continue;
      // A player whose room was cleaned up is done. One with no room yet waits a day; players saved before this change carry no
      // creation time and go only once they have played (history), never while waiting in a lobby.
      if (!player.room && (player.created ? now - player.created < 24 * HOUR : !player.history?.length)) continue;
      delete this.data.players[id];
    }
  }
  // Writes only what changed since the last save (the cache holds the last stored text per row) and deletes rows of pruned rooms within the daily budget.
  async persist() {
    this.prune();
    const timingChanges = [];
    const changes = [];
    for (const kind of ['players', 'rooms'])
      for (const [id, value] of Object.entries(this.data[kind])) {
        const base = `collector:${kind}:${id}`,
          text = JSON.stringify(
            kind === 'rooms'
              ? Object.fromEntries(Object.entries(value).filter(([field]) => !TIMING.includes(field)))
              : value
          ),
          previous = this.cache.get(base);
        if (previous?.text === text) continue;
        changes.push({ base, text, count: Math.ceil(text.length / ROW_CHUNK_CHARS), oldCount: previous?.count || 0 });
      }
    for (const [id, room] of Object.entries(this.data.rooms)) {
      const timing = Object.fromEntries(TIMING.filter(field => field in room).map(field => [field, room[field]])),
        text = JSON.stringify(timing);
      if (this.timingCache.get(id) !== text) timingChanges.push({ id, timing, text });
    }
    // Rows of pruned rooms and players, within today's budget.
    const day = new Date().toISOString().slice(0, 10);
    if (this.pruneBudget.day !== day) this.pruneBudget = { day, rows: 0 };
    const gone = [];
    let budget = PRUNE_DAILY - this.pruneBudget.rows;
    for (const [base, row] of this.cache) {
      const [, kind, id] = base.split(':');
      if (this.data[kind]?.[id]) continue;
      const rows = row.count + 1 + (kind === 'rooms' && this.timingCache.has(id) ? 1 : 0);
      if (rows > budget) break;
      budget -= rows;
      gone.push({ base, count: row.count, kind, id });
    }
    if (gone.length) this.pruneBudget.rows = PRUNE_DAILY - budget;
    if (gone.length)
      await this.ctx.storage.transaction(async tx => {
        for (const entry of gone) {
          for (let i = 0; i < entry.count; i++) await tx.delete(entry.base + ':' + i);
          await tx.delete(entry.base + ':meta');
          if (entry.kind === 'rooms' && this.timingCache.has(entry.id)) await tx.delete('collector:timing:' + entry.id);
        }
        await tx.put(PRUNE_KEY, this.pruneBudget);
      });
    for (const entry of gone) {
      this.cache.delete(entry.base);
      if (entry.kind === 'rooms') this.timingCache.delete(entry.id);
    }
    if (changes.length || timingChanges.length)
      await this.ctx.storage.transaction(async tx => {
        for (const row of timingChanges) await tx.put('collector:timing:' + row.id, row.timing);
        for (const row of changes) {
          for (let i = 0; i < row.count; i++)
            await tx.put(row.base + ':' + i, row.text.slice(i * ROW_CHUNK_CHARS, (i + 1) * ROW_CHUNK_CHARS));
          await tx.put(row.base + ':meta', { count: row.count });
          for (let i = row.count; i < row.oldCount; i++) await tx.delete(row.base + ':' + i);
        }
      });
    for (const row of changes) this.cache.set(row.base, row);
    for (const row of timingChanges) this.timingCache.set(row.id, row.text);
    if (
      Object.values(this.data.rooms).some(
        room => !room.hub && room.phase !== 'complete' && room.players.length === 2
      ) &&
      !this.alarmAt
    ) {
      const at = Date.now() + POLL_ALARM_DELAY;
      await this.ctx.storage.setAlarm(at);
      this.alarmAt = at;
    }
  }
  // Ends a Collector match: the loser's Collector is eliminated and its deck becomes a 'fallen' entry; the winner gets a win and the loser's cards as prizes.
  finish(room, loser, reason) {
    if (room.phase === 'complete') return;
    room.phase = 'complete';
    room.winner = 1 - loser;
    room.reason = reason;
    const winnerRecord = this.data.players[room.players[room.winner]],
      loserRecord = this.data.players[room.players[loser]];
    loserRecord.defeatedDeck = structuredClone(room.decks?.[loser] || room.startDecks[loser]);
    loserRecord.defeatedAt = Date.now();
    loserRecord.defeatReason = reason;
    loserRecord.status = 'eliminated';
    loserRecord.pool = [];
    loserRecord.deck = { main: [], side: [], extra: [] };
    winnerRecord.wins++;
    room.prizes = deckCards(room.startDecks[loser]);
    const entry = { room: room.code, at: Date.now(), score: room.score, reason, cards: [] };
    // A game's winner 2 is a draw.
    winnerRecord.history.push({
      ...entry,
      won: true,
      opponent: loserRecord.name,
      games: (room.games || []).map(game => ({
        ...game,
        result: game.winner === 2 ? 'Draw' : game.winner === room.winner ? 'Won' : 'Lost'
      }))
    });
    loserRecord.history.push({
      ...entry,
      won: false,
      opponent: winnerRecord.name,
      games: (room.games || []).map(game => ({
        ...game,
        result: game.winner === 2 ? 'Draw' : game.winner === loser ? 'Won' : 'Lost'
      }))
    });
  }
  // One duel of a best-of-three ended (winner 0, 1 or 2 = draw); two wins end the match, otherwise the room goes to siding.
  finishDuel(room, winner, reason) {
    if (room.phase !== 'duel') return;
    room.games ??= [];
    room.games.push({ game: room.game, winner, turns: room.turn, at: Date.now(), ...(reason ? { reason } : {}) });
    if (winner !== 2) room.score[winner]++;
    if (winner !== 2 && room.score[winner] >= MATCH_WINS) this.finish(room, 1 - winner, 'Match defeat');
    else {
      room.phase = 'siding';
      room.chooser = winner === 2 ? room.first : 1 - winner;
      room.ready = [false, false];
      room.nextFirst = null;
    }
    room.votes = {};
  }
  // Polling rooms (no hub): charges the disconnect allowance (DISCONNECT_ALLOWANCE) and the turn clock (TURN_CLOCK) from how
  // long each seat has been silent. SILENCE_GRACE of silence is free.
  tick(room, now = Date.now()) {
    if (room.hub || room.phase === 'complete' || room.players.length !== 2) return;
    room.disconnectLeft ??= [DISCONNECT_ALLOWANCE, DISCONNECT_ALLOWANCE];
    room.charged ??= [0, 0];
    for (let seat = 0; seat < 2; seat++) {
      const gap = now - room.seen[seat];
      if (gap >= SILENCE_GRACE) {
        room.disconnectLeft[seat] -= Math.max(0, gap - room.charged[seat]);
        room.charged[seat] = gap;
      }
    }
    if (room.phase === 'duel' && room.actor !== null && room.actor !== undefined) {
      const until = Math.min(now, ...room.seen.map(seenAt => seenAt + SILENCE_GRACE));
      const elapsed = Math.max(0, until - (room.clockAt || now));
      room.turnLeft ??= [TURN_CLOCK, TURN_CLOCK];
      room.turnLeft[room.actor] -= elapsed;
    }
    room.clockAt = now;
    const expired = room.disconnectLeft.map(left => left <= 0);
    if (expired.every(Boolean)) this.expireBoth(room, now);
    else if (expired.some(Boolean)) this.finish(room, expired[0] ? 0 : 1, 'Disconnect allowance exhausted');
    // A Collector timeout loses that duel only (user, 2026-11-24); Draft keeps the forfeit.
    else if (room.phase === 'duel' && room.turnLeft?.some(left => left <= 0)) {
      const seat = room.turnLeft[0] <= 0 ? 0 : 1;
      if (this.draftMode) this.finish(room, seat, 'Turn timer expired');
      else this.finishDuel(room, 1 - seat, 'Turn timer expired');
    }
  }
  // Both players ran out of disconnect allowance: nobody wins and both Collectors are eliminated.
  expireBoth(room, now = Date.now()) {
    room.phase = 'complete';
    room.winner = null;
    room.reason = 'Both disconnect allowances expired';
    for (const id of room.players) {
      const player = this.data.players[id],
        seat = room.players.indexOf(id);
      player.defeatedDeck = structuredClone(room.decks?.[seat] || room.startDecks?.[seat] || player.deck);
      player.defeatedAt = now;
      player.defeatReason = room.reason;
      player.status = 'eliminated';
      player.pool = [];
      player.deck = { main: [], side: [], extra: [] };
      player.history.push({ room: room.code, at: now, won: false, reason: room.reason, cards: [] });
    }
  }
  // Runs the clocks of every room (tick), ending duels whose turn timer or disconnect allowance ran out.
  expire() {
    for (const room of Object.values(this.data.rooms)) this.tick(room);
  }
  // Alarm: expire timed-out rooms and save, queued behind any running request.
  async alarm() {
    const job = this.tail.then(async () => {
      this.alarmAt = null;
      this.expire();
      await this.persist();
    });
    this.tail = job.catch(() => {});
    await job;
  }
  // Entry: a WebSocket upgrade goes to connectHub, /v3/admin (Draft only) to admin, X-Hub-Report requests to hubReport, everything else to handle().
  fetch(request) {
    const socket = request.headers.get('Upgrade')?.toLowerCase() === 'websocket',
      report = request.headers.get('X-Hub-Report'),
      admin = this.draftMode && new URL(request.url).pathname === '/v3/admin';
    const job = this.tail.then(() =>
      socket
        ? this.connectHub(request)
        : admin
          ? this.admin(request)
          : report
            ? this.hubReport(request)
            : this.handle(request)
    );
    this.tail = job.catch(() => {});
    return job;
  }
  // Problems with a deck the player submitted, checked against their pool (DraftRegistry adds Draft's limits).
  deckErrors(deck, player) {
    return this.validate(deck, player.pool, cards);
  }
  // 'draft' or 'collector': the MatchHub object name prefix and the spectator ticket's kind.
  hubKind() {
    return this.draftMode ? 'draft' : 'collector';
  }
  // The room's MatchHub Durable Object, named '<kind>:<CODE>' (no hub binding in some tests: undefined).
  hubStub(code) {
    const hub = this.env?.MATCH_HUB;
    return hub?.get(hub.idFromName(this.hubKind() + ':' + code));
  }
  // A 2v2 room also tells its hub the teams (seat -> team), for team chat (hub.mjs MatchHub.chat, user 2026-12-08).
  hubSummary(room) {
    const size = roomSize(room);
    return {
      kind: this.hubKind(),
      code: room.code,
      phase: room.phase,
      game: room.game || 0,
      players: room.players.length,
      size,
      actor: room.actor ?? null,
      ...(size === 4 ? { teams: [0, 1, 2, 3].map(seat => teamOf(room, seat)) } : {})
    };
  }
  // A string that changes whenever something the hub or the clients' lobby needs changes; compared before/after a request to decide whether to nudge the hub.
  hubState(room) {
    return room?.hub
      ? JSON.stringify([this.hubSummary(room), room.ready, room.chooser, room.nextFirst, room.score, room.winner])
      : null;
  }
  // A missed nudge only delays a player until their next slow poll, so nothing here waits on the hub.
  notifyHub(room) {
    const stub = this.hubStub(room.code);
    if (!stub) return;
    const sent = stub
      .fetch('https://internal/sync', {
        method: 'POST',
        headers: { 'X-Hub-Sync': '1' },
        body: JSON.stringify({ ...this.hubSummary(room), nudge: this.hubState(room) })
      })
      .catch(() => {});
    this.ctx.waitUntil?.(sent);
  }
  // WebSocket subprotocols: "id.<player id>", "auth.<token>" (player) or "room.<CODE>", "watch.<watch key>" (spectator). The checked seat travels to the hub in X-Seat
  // and the room summary in X-Hub-Summary; client-supplied copies of those headers are deleted first.
  async connectHub(request) {
    // Each value is '<prefix>.<value>'; slice() drops the prefix and its dot.
    const parts = (request.headers.get('Sec-WebSocket-Protocol') || '').split(',').map(part => part.trim()),
      id = parts.find(part => part.startsWith('id.'))?.slice(3),
      token = parts.find(part => part.startsWith('auth.'))?.slice(5),
      watch = parts.find(part => part.startsWith('watch.'))?.slice(6),
      headers = new Headers(request.headers);
    for (const name of ['X-Seat', 'X-Watch', 'X-Hub-Summary', 'X-Hub-Sync', 'X-Hub-Report']) headers.delete(name);
    // A spectator: the room code and its watch key (watchTicket).
    if (watch && !token) {
      const room = this.data.rooms[String(parts.find(part => part.startsWith('room.'))?.slice(5) || '').toUpperCase()];
      if (!watchable(room) || !room.watch || room.watch !== watch)
        return this.reply({ error: 'Invalid hub session.' }, 403);
      headers.set('X-Watch', '1');
      headers.set('X-Hub-Summary', JSON.stringify(this.hubSummary(room)));
      return this.hubStub(room.code).fetch(new Request(request, { headers }));
    }
    const player = this.data.players[id],
      room = player?.room ? this.data.rooms[player.room] : null,
      seat = room?.players.indexOf(player.id);
    if (!token || !player || player.token !== token || !room?.hub || room.phase === 'complete' || seat < 0)
      return this.reply({ error: 'Invalid hub session.' }, 403);
    headers.set('X-Seat', String(seat));
    headers.set('X-Hub-Summary', JSON.stringify(this.hubSummary(room)));
    // A player is here: the room is live (memory), and one that was marked away is listed again (one timing row).
    this.liveAt.set(room.code, Date.now());
    if (room.away) {
      delete room.away;
      await this.persist();
    }
    return this.hubStub(room.code).fetch(new Request(request, { headers }));
  }
  // Only hub objects can reach this: the Worker refuses the path from outside.
  async hubReport(request) {
    const report = await request.json(),
      room = this.data.rooms[report.code];
    if (!room?.hub || room.phase === 'complete') return this.reply({ ok: true });
    // Every seat left the match hub at report.at. A report older than a player's latest connect is late and ignored.
    if (report.type === 'away') {
      if (!room.away && Number.isFinite(report.at) && (this.liveAt.get(room.code) || 0) < report.at) {
        room.away = Date.now();
        await this.persist();
      }
      return this.reply({ ok: true });
    }
    if (report.type === 'game') {
      if (room.phase === 'duel' && report.game === room.game) {
        room.turn = report.turns;
        this.finishDuel(room, report.winner);
      }
    } else if (report.type === 'forfeit') this.finish(room, teamOf(room, report.seat), report.reason);
    // A Collector player out of turn time loses that duel; the match goes on (hub.mjs enforce, 2026-11-24).
    else if (
      report.type === 'timeout' &&
      Number.isInteger(report.seat) &&
      report.seat >= 0 &&
      report.seat < roomSize(room)
    ) {
      if (this.draftMode) this.finish(room, teamOf(room, report.seat), 'Turn timer expired');
      else if (room.phase === 'duel' && report.game === room.game) {
        room.turn = report.turns;
        this.finishDuel(room, 1 - report.seat, 'Turn timer expired');
      }
    } else if (report.type === 'both') this.expireBoth(room);
    await this.persist();
    this.notifyHub(room);
    return this.reply({ ok: true });
  }
  // Parses the body (max 1 MB) and runs one operation (see the list at the top). Any thrown Error becomes 400 {error} after saving.
  async handle(request) {
    try {
      const reader = request.body?.getReader();
      if (!reader) throw Error('Empty request.');
      let raw = '',
        size = 0;
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY_BYTES) {
          await reader.cancel();
          throw Error('Request too large.');
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
      const body = JSON.parse(raw),
        op = new URL(request.url).pathname.split('/').pop();
      this.expire();
      let player = this.data.players[body.id];
      // Room list (user, 2026-11-26; built 2026-11-27): listed rooms still waiting for players, on the asker's version and
      // connection type only. Answered from memory with no player check and nothing stored.
      if (op === 'rooms') {
        const here = parsePlace(request.headers.get('X-Place')),
          version = gameVersion(body),
          hub = body.net === HUB_NET,
          loop = !!this.draftMode && draftProtocol(body) >= PROTOCOL_LOOP;
        const open = room => room.phase === 'waiting' && room.players.length < roomSize(room),
          watching = body.watch === true && hub;
        // A client that can spectate (watch:true) also gets listed rooms that are full or playing, marked watch, after the open ones.
        // `loop` is a boolean (Dec 10): it was undefined in Ultimate Collector, so no UC room ever matched !!room.loop and the UC
        // list was always empty.
        const now = Date.now(),
          rooms = Object.values(this.data.rooms)
            .filter(
              room =>
                room.listed &&
                !deadRoom(room, now) &&
                (open(room) ? !!room.hub === hub : watching && watchable(room)) &&
                (room.version ?? null) === version &&
                !!room.loop === loop &&
                (room.size !== 4 || draftProtocol(body) >= PROTOCOL_2V2)
            )
            .sort((a, b) => (open(a) ? 0 : 1) - (open(b) ? 0 : 1) || (b.listedAt || 0) - (a.listedAt || 0))
            .slice(0, LIST_LIMIT)
            .map(room => {
              const hostPlayer = this.data.players[room.players[0]];
              return {
                code: room.code,
                name: room.name,
                host: hostPlayer?.name || '',
                character: hostPlayer?.character ?? null,
                players: room.players.length,
                size: roomSize(room),
                ...(open(room) ? {} : { watch: true }),
                ...(room.noRelics ? { noRelics: true } : {}),
                ...(room.starterRelics ? { starterRelics: true } : {}),
                ...(room.randomPack ? { randomPack: true } : {}),
                ping: estimatePing(here, parsePlace(room.place))
              };
            });
        return this.reply({ rooms });
      }
      if (op === 'watch')
        return this.reply(await this.watchTicket(this.data.rooms[String(body.code || '').toUpperCase()], body));
      // Eliminated Collectors whose last deck had at least FULL_DECK main cards, newest first (200 max).
      if (op === 'fallen') {
        const fallen = Object.values(this.data.players)
          .filter(collector => collector.status === 'eliminated' && collector.defeatedDeck?.main?.length >= FULL_DECK)
          .sort((a, b) => (b.defeatedAt || 0) - (a.defeatedAt || 0))
          .slice(0, 200)
          .map(collector => ({
            id: collector.id,
            name: collector.name,
            character: collector.character,
            deck: collector.defeatedDeck
          }));
        return this.reply({ fallen });
      }
      if (this.draftMode && op === 'prizes') throw Error('Draft matches do not award Collector prizes.');
      // Top 10 living Collectors by wins (Collector only), with at least FULL_DECK main-deck cards.
      if (op === 'leaderboard') {
        const list = Object.values(this.data.players)
          .filter(collector => collector.status === 'alive' && collector.deck.main.length >= FULL_DECK)
          .sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name))
          .slice(0, 10)
          .map(collector => ({
            name: collector.name,
            wins: collector.wins,
            rank: rankFor(collector.wins),
            deck: collector.deck,
            character: collector.character
          }));
        await this.persist();
        return this.reply({ leaderboard: list });
      }
      // First contact: creates the player. Draft players get a pool dealt by the server (draftPool) instead of one sent by the client; Collector pools come from the client, limited to known card ids.
      if (op === 'register') {
        if (!player) {
          let duelist = body.duelist;
          if (this.draftMode) {
            const modern = draftProtocol(body) >= PROTOCOL_RANDOM_PACK,
              generated = draftPool(
                duelist?.character,
                undefined,
                draftProtocol(body) >= PROTOCOL_LOOP,
                modern && duelist?.variant === 1 ? 1 : 0
              );
            duelist = { ...duelist, ...generated };
            body.duelist = duelist;
          }
          if (
            !duelist ||
            typeof body.id !== 'string' ||
            !/^[A-Za-z0-9_-]{1,64}$/.test(body.id) ||
            (!this.draftMode && [37].includes(duelist.character)) ||
            duelist.id !== body.id ||
            !Array.isArray(duelist.pool) ||
            duelist.pool.length > MAX_POOL_CARDS ||
            duelist.pool.some(id => !cards.some(card => card.id === id)) ||
            typeof duelist.name !== 'string' ||
            !duelist.name.trim() ||
            duelist.name.length > MAX_NAME_LENGTH ||
            typeof body.token !== 'string' ||
            body.token.length < MIN_TOKEN_LENGTH
          )
            throw Error('Invalid Collector.');
          player = this.data.players[body.id] = {
            id: body.id,
            token: body.token,
            name: duelist.name,
            character: duelist.character,
            pool: duelist.pool,
            deck: { main: [], side: [], extra: [] },
            wins: 0,
            status: 'alive',
            history: [],
            room: null,
            ...(this.draftMode
              ? {
                  created: Date.now(),
                  packs: duelist.packs,
                  packIds: duelist.packIds,
                  ...(draftProtocol(body) >= PROTOCOL_LOOP ? { loop: true } : {}),
                  ...(duelist.randomBoosters?.length ? { randomBoosters: duelist.randomBoosters } : {}),
                  ...(duelist.variant === 1 ? { variant: 1 } : {})
                }
              : {})
          };
        }
      }
      if (!player || player.token !== body.token) throw Error('Invalid Collector credentials.');
      if ('sleeve' in body) {
        const sleeve = sleeveOf(body.sleeve);
        if (JSON.stringify(sleeve) !== JSON.stringify(player.sleeve ?? null)) {
          if (sleeve) player.sleeve = sleeve;
          else delete player.sleeve;
        }
      }
      let room = player.room ? this.data.rooms[player.room] : null,
        seat = room?.players.indexOf(player.id);
      // Snapshot of what the hub is told, so it is nudged only when this request changed it.
      const hubBefore = this.hubState(room);
      if (op === 'join' && body.watch === true && !(room && room.phase !== 'complete')) {
        const target = this.data.rooms[String(body.code || '').toUpperCase()];
        if (
          watchable(target) &&
          !target.players.includes(player.id) &&
          (target.phase !== 'waiting' || target.players.length >= roomSize(target))
        )
          return this.reply(await this.watchTicket(target, body));
      }
      if (op === 'delete') {
        if (this.draftMode) throw Error('Not available in Draft Duels.');
        if (room && room.phase !== 'complete')
          throw Error('Finish or cancel your room before deleting this Collector.');
        player.status = 'deleted';
        player.pool = [];
        player.deck = { main: [], side: [], extra: [] };
        player.room = null;
        await this.persist();
        const { token, ...record } = player;
        return this.reply({ record, room: null, now: Date.now() });
      }
      if (player.status === 'eliminated' && !player.defeatedDeck && room?.startDecks?.[seat]) {
        player.defeatedDeck = structuredClone(room.decks?.[seat] || room.startDecks[seat]);
        player.defeatedAt = player.history?.at(-1)?.at || Date.now();
        player.defeatReason = room.reason;
      }
      if (
        this.draftMode &&
        [
          'deck',
          'open-ready',
          'ready',
          'next',
          'response',
          'result',
          'clock',
          'surrender',
          'emote',
          'pick',
          'continue'
        ].includes(op)
      ) {
        if (
          !room ||
          room.phase === 'complete' ||
          room.players.length !== roomSize(room) ||
          (op !== 'deck' &&
            !room.hub &&
            room.seen.some((seenAt, i) => i !== seat && Date.now() - seenAt >= SILENCE_GRACE))
        )
          throw Error('Waiting for both players to connect.');
        if (op === 'deck' && (room.phase !== 'drafting' || room.ready?.[seat]))
          throw Error('Deck editing is only available during the draft.');
      }
      if (player.status === 'alive') {
        if (op === 'deck') {
          if (
            room &&
            room.phase !== 'complete' &&
            !(this.draftMode && room.phase === 'drafting' && !room.ready?.[seat])
          )
            throw Error('Finish your active match first.');
          const errors = this.deckErrors(body.deck, player, room);
          if (errors.length) throw Error(errors.join(' '));
          player.deck = body.deck;
        }
        if (op === 'host' || op === 'join') {
          if (room && room.phase !== 'complete') throw Error('Reconnect to your existing room.');
          if (!this.draftMode) {
            const errors = this.validate(player.deck, player.pool, cards);
            if (errors.length) throw Error(errors.join(' '));
          }
          if (op === 'host') {
            let code;
            do {
              code = Array.from(
                crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH)),
                byte => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[byte % 31]
              ).join('');
            } while (this.data.rooms[code]);
            room = {
              code,
              players: [player.id],
              phase: 'waiting',
              score: [0, 0],
              seen: [Date.now()],
              events: [],
              game: 0,
              version: gameVersion(body),
              ...(body.net === HUB_NET ? { hub: true, away: Date.now() } : {}),
              ...(body.listed === true && cleanRoomName(body.name)
                ? {
                    listed: true,
                    name: cleanRoomName(body.name),
                    listedAt: Date.now(),
                    ...(parsePlace(request.headers.get('X-Place')) ? { place: request.headers.get('X-Place') } : {})
                  }
                : {}),
              ...(this.draftMode && player.loop ? { loop: true } : {}),
              ...(this.draftMode && player.loop && body.noRelics === true && draftProtocol(body) >= PROTOCOL_NO_RELICS
                ? { noRelics: true }
                : {}),
              ...(this.draftMode &&
              player.loop &&
              body.starterRelics === true &&
              body.noRelics !== true &&
              draftProtocol(body) >= PROTOCOL_STARTER_RELICS
                ? { starterRelics: true }
                : {}),
              ...(this.draftMode && player.loop && draftProtocol(body) >= PROTOCOL_RANDOM_PACK
                ? { randomPack: true }
                : {}),
              ...(this.draftMode &&
              player.loop &&
              body.size === 4 &&
              body.net === HUB_NET &&
              draftProtocol(body) >= PROTOCOL_2V2
                ? { size: 4, slots: [0, null, null, null], teams: teamsFromSlots([0, null, null, null]) }
                : {})
            };
            this.data.rooms[code] = room;
            player.room = code;
            seat = 0;
          } else {
            room = this.data.rooms[String(body.code).toUpperCase()];
            if (
              !room ||
              room.phase !== 'waiting' ||
              room.players.length >= roomSize(room) ||
              room.players.includes(player.id)
            )
              throw Error(
                room?.size === 4 && room.phase === 'waiting' && room.players.length >= 4
                  ? 'This 2v2 room already has four players.'
                  : 'Room unavailable.'
              );
            if (room.size === 4 && draftProtocol(body) < PROTOCOL_2V2)
              throw Error('This is a 2v2 room. Update or refresh the game to join it.');
            if (
              !!room.hub !== (body.net === HUB_NET) ||
              (room.version ?? null) !== gameVersion(body) ||
              !!room.loop !== !!(this.draftMode && player.loop)
            )
              throw Error(
                `This room is on ${room.version ? 'version ' + room.version : 'an older version'} of the game. Both players need the same version: update or refresh the game.`
              );
            if (room.noRelics && draftProtocol(body) < PROTOCOL_NO_RELICS)
              throw Error('This room is played without relics. Update or refresh the game to join it.');
            if (room.randomPack && draftProtocol(body) < PROTOCOL_RANDOM_PACK)
              throw Error('This room offers Random Packs. Update or refresh the game to join it.');
            if (room.starterRelics && draftProtocol(body) < PROTOCOL_STARTER_RELICS)
              throw Error('This room gives starter relics. Update or refresh the game to join it.');
            room.players.push(player.id);
            player.room = room.code;
            seat = room.players.length - 1;
            if (room.size === 4) {
              room.seen = room.players.map((_, i) => (i === seat ? Date.now() : (room.seen?.[i] ?? Date.now())));
              room.ready = Array(4).fill(false);
              room.slots ??= [0, null, null, null];
              room.slots[room.slots.indexOf(null)] = seat;
              room.teams = teamsFromSlots(room.slots);
            } else {
              room.seen = [Date.now(), Date.now()];
              room.startDecks = room.players.map(id => structuredClone(this.data.players[id].deck));
              room.decks = room.startDecks.map(deck => shuffleCollectorDeck(deck));
              room.first = crypto.getRandomValues(new Uint8Array(1))[0] % 2;
              room.seed = crypto.getRandomValues(new Uint32Array(1))[0];
              room.phase = 'duel';
              room.game = 1;
              room.votes = {};
              room.disconnectLeft = [DISCONNECT_ALLOWANCE, DISCONNECT_ALLOWANCE];
              room.charged = [0, 0];
              room.turnLeft = [TURN_CLOCK, TURN_CLOCK];
              room.clockAt = Date.now();
              room.actor = room.first;
              room.turn = 1;
              room.clockVotes = {};
              if (this.draftMode) {
                room.phase = 'waiting';
                room.game = 0;
                room.ready ??= [false, false];
                room.actor = null;
              }
            }
          }
        }
        if (room && room.phase !== 'complete') {
          room.seen[seat] = Date.now();
          room.charged ??= [0, 0];
          room.charged[seat] = 0;
          if (this.draftMode && op === 'open-ready' && room.phase === 'waiting') {
            const seats = roomSize(room);
            room.ready ??= Array(seats).fill(false);
            room.ready[seat] = true;
            if (room.players.length === seats && room.ready.every(Boolean)) {
              room.phase = 'drafting';
              room.ready = Array(seats).fill(false);
              if (room.loop) {
                Object.assign(room, {
                  round: 0,
                  minDeck: minDeckFor(0),
                  target: TARGET_STEP,
                  relics: Array.from({ length: seats }, () => [])
                });
                if (room.starterRelics) this.dealStarters(room);
              }
            }
          }
          // 2v2 lobby (user, 2026-11-26): the host drags a player from one slot to another (slots 1-2 Team A, 3-4 Team B). A move
          // that changes the teams asks everyone to be ready again.
          if (this.draftMode && op === 'move') {
            if (room.size !== 4 || seat !== 0 || room.phase !== 'waiting')
              throw Error('Only the host can change teams, before the draft starts.');
            const slots = room.slots || [0, 1, 2, 3];
            if (
              ![0, 1, 2, 3].includes(body.from) ||
              ![0, 1, 2, 3].includes(body.to) ||
              body.from === body.to ||
              slots[body.from] == null
            )
              throw Error('Drag a player to another slot.');
            room.slots = moveSlot(slots, body.from, body.to);
            const teams = teamsFromSlots(room.slots);
            if (JSON.stringify(teams) !== JSON.stringify(room.teams)) {
              room.teams = teams;
              room.ready = Array(4).fill(false);
            }
          }
          if (this.draftMode && op === 'ready' && room.phase === 'drafting') {
            const errors = this.deckErrors(player.deck, player, room);
            if (errors.length) throw Error(errors.join(' '));
            const seats = roomSize(room);
            room.ready ??= Array(seats).fill(false);
            room.ready[seat] = true;
            if (room.players.length === seats && room.ready.every(Boolean)) {
              room.startDecks = room.players.map(id => structuredClone(this.data.players[id].deck));
              room.decks = room.startDecks.map(deck => shuffleCollectorDeck(deck));
              room.first =
                room.loop && room.nextFirst != null ? room.nextFirst : crypto.getRandomValues(new Uint8Array(1))[0] % 2;
              room.nextFirst = null;
              room.seed = crypto.getRandomValues(new Uint32Array(1))[0];
              room.phase = 'duel';
              room.game = (room.game || 0) + 1;
              room.events = [];
              room.votes = {};
              room.turnLeft = Array(seats).fill(TURN_CLOCK);
              room.actor = room.size === 4 ? duelOrder(room)[0][0] : room.first;
              room.turn = 1;
              room.clockAt = Date.now();
              room.clockVotes = {};
            }
          }
          if (this.draftMode && room.loop && room.game > 0 && room.phase !== 'duel')
            this.draftOp(op, body, room, seat, player);
          else if (op === 'leave' && (room.phase === 'waiting' || (this.draftMode && room.phase === 'drafting'))) {
            room.phase = 'complete';
            room.winner = null;
            if (this.draftMode) {
              room.cancelled = true;
              room.reason = 'Room cancelled';
              for (const id of room.players) this.data.players[id].room = null;
            } else player.room = null;
          }
          if (op === 'surrender' && room.players.length === roomSize(room) && room.phase === 'duel') {
            if (body.game !== undefined && body.game !== room.game)
              throw Error('That surrender is for a previous duel.');
            if (room.hub && Number.isInteger(body.turn)) room.turn = body.turn;
            this.finishDuel(room, 1 - teamOf(room, seat), 'Surrender');
          }
          if (op === 'emote') {
            if (room.phase !== 'duel' || body.game !== room.game || !['❤️', '😜', '🍆'].includes(body.emoji))
              throw Error('Invalid emote.');
            room.emotes ??= {};
            if (Date.now() - (room.emotes[seat]?.at || 0) >= EMOTE_SPACING)
              room.emotes[seat] = { id: crypto.randomUUID(), emoji: body.emoji, game: room.game, at: Date.now() };
          }
          if (op === 'clock') {
            if (
              room.phase !== 'duel' ||
              body.number !== room.events.length ||
              !Number.isInteger(body.turn) ||
              body.turn < 1 ||
              ![0, 1, null].includes(body.actor)
            )
              throw Error('Invalid timer state.');
            room.clockVotes ??= {};
            room.clockVotes[seat] = { number: body.number, turn: body.turn, actor: body.actor };
            const firstVote = room.clockVotes[0],
              secondVote = room.clockVotes[1];
            if (
              firstVote &&
              secondVote &&
              firstVote.number === secondVote.number &&
              firstVote.turn === secondVote.turn &&
              firstVote.actor === secondVote.actor
            ) {
              if (room.turn !== firstVote.turn) {
                room.turn = firstVote.turn;
                room.turnLeft = [TURN_CLOCK, TURN_CLOCK];
              }
              room.actor = firstVote.actor;
              room.clockAt = Date.now();
            }
          }
          if (op === 'response') {
            if (room.phase !== 'duel' || body.number !== room.events.length)
              throw Error('That choice is stale. Refresh the duel.');
            if (
              body.seat !== seat ||
              room.actor !== seat ||
              ![0, 1, null].includes(body.nextActor) ||
              !Number.isInteger(body.turn) ||
              body.turn < room.turn ||
              body.turn > room.turn + 1 ||
              !body.response ||
              JSON.stringify(body.response).length > MAX_RESPONSE_CHARS
            )
              throw Error('Invalid response.');
            room.events.push({ seat, response: body.response });
            if (room.turn !== body.turn) {
              room.turn = body.turn;
              room.turnLeft = [TURN_CLOCK, TURN_CLOCK];
            }
            room.actor = body.nextActor;
            room.clockAt = Date.now();
          }
          if (op === 'result') {
            if (room.phase !== 'duel' || ![0, 1, 2].includes(body.winner) || body.number !== room.events.length)
              throw Error('Invalid duel receipt.');
            room.votes[seat] = body.winner;
            if (Object.keys(room.votes).length === 2) {
              if (room.votes[0] !== room.votes[1])
                throw Error('Duel verification mismatch; match remains recoverable.');
              this.finishDuel(room, body.winner);
            }
          }
          if (this.draftMode && op === 'side') throw Error('Draft duels do not allow siding.');
          if (this.draftMode && op === 'next' && room.phase === 'siding') {
            room.ready[seat] = true;
            room.nextFirst = room.chooser;
          }
          if (op === 'side') {
            if (room.phase !== 'siding') throw Error('Not between duels.');
            const errors = this.validate(body.deck, deckCards(room.startDecks[seat]), cards, room.startDecks[seat]);
            if (errors.length) throw Error(errors.join(' '));
            room.decks[seat] = body.deck;
            room.ready[seat] = true;
          }
          // Unready while siding, to change the deck again (CITYDRIVER, 2026-11-26: edits made after Ready were never sent).
          if (op === 'unready') {
            if (room.phase !== 'siding' || this.draftMode) throw Error('Not between duels.');
            room.ready[seat] = false;
            room.nextFirst = null;
          }
          if (op === 'first') {
            if (room.phase !== 'siding' || seat !== room.chooser || ![0, 1].includes(body.first))
              throw Error('The previous loser chooses who starts.');
            room.nextFirst = body.first;
          }
          if (room.phase === 'siding' && room.ready.every(Boolean) && room.nextFirst !== null) {
            room.first = room.nextFirst;
            room.decks = room.decks.map(deck => shuffleCollectorDeck(deck));
            room.phase = 'duel';
            room.game++;
            room.seed = crypto.getRandomValues(new Uint32Array(1))[0];
            room.events = [];
            room.votes = {};
            room.turn = 1;
            room.turnLeft = [TURN_CLOCK, TURN_CLOCK];
            room.actor = room.first;
            room.clockVotes = {};
            room.clockAt = Date.now();
          }
        }
        // Winner picks PRIZE_COPIES copies (indices into room.prizes) from the loser's start deck; claimed once.
        if (op === 'prizes') {
          if (!room || room.phase !== 'complete' || room.winner !== seat) throw Error('No prizes available.');
          if (!room.claimed) {
            if (
              !Array.isArray(body.indices) ||
              body.indices.length !== Math.min(PRIZE_COPIES, room.prizes.length) ||
              new Set(body.indices).size !== body.indices.length ||
              body.indices.some(i => !Number.isInteger(i) || i < 0 || i >= room.prizes.length)
            )
              throw Error('Choose five prize copies.');
            const earned = body.indices.map(i => room.prizes[i]);
            player.pool.push(...earned);
            player.history.find(entry => entry.room === room.code).cards = earned;
            room.claimed = true;
          }
        }
      }
      await this.persist();
      if (room?.hub && this.hubState(room) !== hubBefore) this.notifyHub(room);
      const { token, ...record } = player;
      return this.reply({
        record,
        seat,
        room: room
          ? {
              ...room,
              players: room.players.map(id => {
                const member = this.data.players[id];
                return {
                  id: member.id,
                  name: member.name,
                  character: member.character,
                  ...(member.sleeve ? { sleeve: member.sleeve } : {}),
                  ...(member.variant ? { variant: member.variant } : {}),
                  ...(member.randomBoosters?.length ? { random: member.randomBoosters } : {})
                };
              })
            }
          : null,
        now: Date.now()
      });
    } catch (error) {
      await this.persist();
      return this.reply({ error: error.message }, 400);
    }
  }
  // JSON answer with the registry's CORS headers.
  reply(data, status = 200) {
    return new Response(JSON.stringify(data), { status, headers });
  }
  // What a spectator's client needs to replay the duel as the players' clients do: the room's public fields, each player's
  // name, duelist, sleeve and Random Pack seeds, and during a duel the decks the room shuffled. Never a token or a pool.
  watchRoom(room) {
    const publicRoom = Object.fromEntries(
      WATCH_FIELDS.filter(field => room[field] !== undefined).map(field => [field, structuredClone(room[field])])
    );
    publicRoom.hub = true;
    publicRoom.players = room.players.map(id => {
      const player = this.data.players[id];
      return player
        ? {
            name: player.name,
            character: player.character,
            ...(player.sleeve ? { sleeve: player.sleeve } : {}),
            ...(player.variant ? { variant: player.variant } : {}),
            ...(player.randomBoosters?.length ? { random: player.randomBoosters } : {})
          }
        : { name: '', character: null };
    });
    if (room.phase === 'duel' && room.decks) publicRoom.decks = structuredClone(room.decks);
    return publicRoom;
  }
  // Spectator ticket: only for a watchable room on the asker's game version and hub protocol (net 3). The room's watch
  // key is made on first use; the hub checks it when the spectator connects.
  async watchTicket(room, body) {
    if (!watchable(room))
      throw Error(
        room?.phase === 'complete' || room?.cancelled
          ? 'This match has ended.'
          : room
            ? 'This match started on an older version and cannot be watched.'
            : 'Room unavailable.'
      );
    if ((room.version ?? null) !== gameVersion(body) || body.net !== HUB_NET)
      throw Error(
        `This room is on ${room.version ? 'version ' + room.version : 'an older version'} of the game. Spectators need the same version: update or refresh the game.`
      );
    if (!room.watch) {
      room.watch = Array.from(crypto.getRandomValues(new Uint8Array(WATCH_KEY_BYTES)), byte =>
        byte.toString(16).padStart(2, '0')
      ).join('');
      await this.persist();
    }
    return {
      spectate: { kind: this.hubKind(), code: room.code, key: room.watch, room: this.watchRoom(room) },
      now: Date.now()
    };
  }
}

// Independent Durable Object instance: draft identities never enter Collector pools.
// Draft loop rooms (room.loop, clients from 2026-11-13): duel → Draft Screen (loser picks a relic and a character
// pack first, then the winner) → two boosters each → deck editor → next duel, until someone reaches room.target wins.
// Both players may then extend the target by three, again and again. Older clients keep the best-of-three rules.
export class DraftRegistry extends CollectorRegistry {
  constructor(ctx, env) {
    super(ctx, env);
    this.draftMode = true;
    this.validate = validateDraftDeck;
  }
  // Random Pack cards are checked against the seat's booster blocks (collector-rules.js randomAllowance).
  deckErrors(deck, player, room) {
    const seat = room ? room.players.indexOf(player.id) : -1;
    return validateDraftDeck(
      deck,
      player.pool,
      cards,
      room?.loop ? room.minDeck : FULL_DECK,
      seat >= 0 ? randomAllowance(seat, (player.randomBoosters || []).length) : null
    );
  }
  // Adds the Draft loop's own lobby fields (round, picks, continue votes, target, 2v2 slots) to the nudge check.
  hubState(room) {
    const base = super.hubState(room);
    return base && room.loop
      ? base +
          JSON.stringify([
            room.round,
            room.picks,
            room.continueVotes,
            room.target,
            ...(room.size === 4 ? [room.slots] : [])
          ])
      : base;
  }
  // The loser of the last duel picks first; after a draw, whoever picked second last time.
  // 2v2 (room.size 4): the teams take turns, losing team first, and partners take turns leading their team's picks.
  startPicking(room, winner) {
    const first = winner === 2 ? (room.pickOrder ? teamOf(room, room.pickOrder[1]) : room.first) : 1 - winner,
      size = roomSize(room),
      round = (room.round || 0) + 1;
    let pickOrder = [first, 1 - first];
    if (size === 4) {
      // Partners lead their team's picks in turn: odd rounds in seat order, even rounds reversed.
      const [firstTeam, secondTeam] = [first, 1 - first].map(team => {
        const members = teamSeats(room, team);
        return round % 2 ? members : members.reverse();
      });
      pickOrder = [firstTeam[0], secondTeam[0], firstTeam[1], secondTeam[1]];
    }
    Object.assign(room, {
      phase: 'picking',
      round,
      offer: draftOffer(undefined, {
        version: room.version ?? null,
        relics: !room.noRelics,
        randomPack: !!room.randomPack,
        count: size === 4 ? 5 : 3,
        allRandom: room.players.every(id => {
          const player = this.data.players[id];
          return !!player && randomizedLoadout(player.character, player.variant);
        })
      }),
      pickOrder,
      picks: Array(size).fill(null),
      ready: Array(size).fill(false),
      nextFirst: winner === 2 ? room.first : 1 - winner,
      votes: {}
    });
  }
  // "Starter relics" rooms (user, 2026-12-01): when the draft starts, each player's loadout brings its starter relic, or the
  // duel relic that replaces a starter acting outside duels (android/web/draft-starters.js). Drawn once here (Ryou Bakura's
  // random one too), so every client reads the same relics from room.relics; room.starters keeps them apart from picks.
  dealStarters(room, random = () => crypto.getRandomValues(new Uint32Array(1))[0] / UINT32_RANGE) {
    room.starters = room.players.map(id => {
      const player = this.data.players[id];
      if (!player) return null;
      let record;
      try {
        record = loadout(player.character, player.variant === 1 ? 1 : 0);
      } catch {
        return null;
      }
      const key = draftStarter(player.character, player.variant === 1 ? 1 : 0, loadoutStarter(record, 0));
      return key ? dealStarter(key, random) : null;
    });
    room.starters.forEach((key, seat) => {
      if (key) room.relics[seat].push(key);
    });
  }
  // Every player of the winning team counts the match win.
  teamWin(room, team) {
    for (const [seat, id] of room.players.entries()) if (teamOf(room, seat) === team) this.data.players[id].wins++;
  }
  // Draft loop: a duel's result counts towards room.target; reaching it decides the match, otherwise the Draft Screen
  // opens (winner 2 = a draw). Older best-of-three rooms use the Collector rules.
  finishDuel(room, winner, reason) {
    if (!room.loop) return super.finishDuel(room, winner, reason);
    if (room.phase !== 'duel') return;
    room.games ??= [];
    room.games.push({ game: room.game, winner, turns: room.turn, at: Date.now(), ...(reason ? { reason } : {}) });
    if (winner !== 2) room.score[winner]++;
    if (winner !== 2 && room.score[winner] >= room.target) {
      room.phase = 'decided';
      room.winner = winner;
      room.reason = `First to ${room.target} wins`;
      room.continueVotes = Array(roomSize(room)).fill(null);
      room.votes = {};
      this.teamWin(room, winner);
      this.record(room);
    } else this.startPicking(room, winner);
  }
  // Adds the decided match to each player's history (newest HISTORY_MATCHES matches kept, last HISTORY_GAMES games each).
  record(room) {
    for (let seat = 0; seat < room.players.length; seat++) {
      const player = this.data.players[room.players[seat]];
      player.history.push({
        room: room.code,
        won: teamOf(room, seat) === room.winner,
        reason: room.reason,
        at: Date.now(),
        score: [...room.score],
        target: room.target,
        games: (room.games || []).slice(-HISTORY_GAMES)
      });
      if (player.history.length > HISTORY_MATCHES) player.history.splice(0, player.history.length - HISTORY_MATCHES);
    }
  }
  // Draft-only room operations: 'leave', 'pick' (a Draft Screen choice) and 'continue' (the vote after a decided match).
  draftOp(op, body, room, seat, player) {
    if (op === 'leave') {
      this.finish(room, teamOf(room, seat), 'Left the match');
      return;
    }
    if (op === 'pick') {
      if (room.phase !== 'picking') throw Error('The Draft Screen is not open.');
      const turn = room.pickOrder.find(pickSeat => !room.picks[pickSeat]);
      if (turn !== seat)
        throw Error(room.size === 4 ? 'Wait for your turn to pick.' : 'Wait for your opponent to pick.');
      const others = room.picks.filter((pick, pickSeat) => pick && pickSeat !== seat);
      // A "No relics" room (room.noRelics, 2026-11-15) picks a pack only; any relic index sent is ignored.
      const validIndex = (index, list) => Number.isInteger(index) && index >= 0 && index < list.length;
      if (room.noRelics) {
        if (!validIndex(body.pack, room.offer.packs) || others.some(pick => pick.pack === body.pack))
          throw Error('Choose a pack that is still available.');
        room.picks[seat] = { pack: body.pack };
      } else {
        if (
          !validIndex(body.relic, room.offer.relics) ||
          !validIndex(body.pack, room.offer.packs) ||
          others.some(pick => pick.relic === body.relic || pick.pack === body.pack)
        )
          throw Error('Choose one relic and one pack that are still available.');
        room.picks[seat] = { relic: body.relic, pack: body.pack };
      }
      if (room.picks.every(Boolean)) {
        for (let pickSeat = 0; pickSeat < room.players.length; pickSeat++) {
          const picker = this.data.players[room.players[pickSeat]],
            packId = room.offer.packs[room.picks[pickSeat].pack];
          // A relic that adds cards to the card pool when acquired (Final Hour, as in solo runs: campaign_expansion.acquire_relic;
          // TRUANT, Discord 2026-11-27: Draft only put it in the opening hand). Added before the boosters, so the boosters stay
          // the pool's last cards (draft-ui.js new_cards_from).
          if (!room.noRelics)
            picker.pool.push(...(RELIC_POOL_CARDS[room.offer.relics[room.picks[pickSeat].relic]] || []));
          // Three boosters of the picked pack (Discord 2026-11-23: two per Draft Screen was too few; was 2). A Random Pack is
          // three seeds; the clients build the cards (empty booster lists here).
          if (packId === RANDOM_PACK) {
            picker.randomBoosters = [...(picker.randomBoosters || []), randomSeed(), randomSeed(), randomSeed()];
            picker.packs = [[], [], []];
            picker.packIds = [packId, packId, packId];
          } else {
            const boosters = [openBooster(packId), openBooster(packId), openBooster(packId)];
            picker.packs = boosters;
            picker.packIds = [packId, packId, packId];
            picker.pool.push(...boosters.flat());
          }
          if (!room.noRelics) room.relics[pickSeat].push(room.offer.relics[room.picks[pickSeat].relic]);
        }
        Object.assign(room, {
          phase: 'drafting',
          minDeck: minDeckFor(room.round),
          ready: Array(roomSize(room)).fill(false)
        });
      }
      return;
    }
    if (op === 'continue') {
      if (room.phase !== 'decided' || typeof body.value !== 'boolean')
        throw Error('The match is not waiting for that choice.');
      if (!body.value) {
        this.finish(room, teamOf(room, seat), 'Match ended');
        return;
      }
      room.continueVotes[seat] = true;
      if (room.continueVotes.every(Boolean)) {
        const last = room.games.at(-1)?.winner ?? room.winner;
        room.target += TARGET_STEP;
        room.winner = null;
        room.reason = null;
        room.continueVotes = null;
        this.startPicking(room, last);
      }
    }
  }
  // Ends the match with `loser` (a seat, or a team in 2v2) losing, for a reason such as leaving. A loop room already
  // decided keeps its result.
  finish(room, loser, reason) {
    if (room.phase === 'complete') return;
    // Once someone reached the target the match is already decided; ending it (either choice, leaving, a lost link) keeps that result.
    if (room.loop && room.phase === 'decided') {
      room.phase = 'complete';
      room.ended = reason;
      return;
    }
    if (room.loop) {
      room.phase = 'complete';
      room.winner = 1 - loser;
      room.reason = reason;
      room.claimed = true;
      this.teamWin(room, room.winner);
      this.record(room);
      return;
    }
    room.phase = 'complete';
    room.winner = 1 - loser;
    room.reason = reason;
    room.claimed = true;
    for (let seat = 0; seat < 2; seat++) {
      const player = this.data.players[room.players[seat]];
      if (seat === room.winner) player.wins++;
      player.history.push({
        room: room.code,
        won: seat === room.winner,
        reason,
        at: Date.now(),
        games: room.games || []
      });
    }
  }
  // Room tool (admin.mjs; only adminRoute builds /v3/admin). Duel changes, text and emotes go to the match hub, which
  // puts duel changes in the event list both clients replay. Pool cards and relics change here; the hub's nudge makes
  // both clients poll, and a relic counts from the next duel, when relics are loaded.
  adminInfo(room) {
    return {
      mode: 'draft',
      phase: room.phase,
      game: room.game || 0,
      score: room.score,
      target: room.target ?? null,
      round: room.round ?? 0,
      loop: !!room.loop,
      players: room.players.map((id, seat) => {
        const player = this.data.players[id];
        return {
          seat,
          name: player.name,
          character: player.character,
          pool: player.pool.length,
          relics: [...(room.relics?.[seat] || [])],
          status: player.status
        };
      })
    };
  }
  // Runs one room tool action ({code, action}) on a Draft room; answers the room's adminInfo.
  async admin(request) {
    const { code, action } = await request.json(),
      room = this.data.rooms[code];
    if (!room || room.phase === 'complete') return this.reply({ error: 'No Draft room with that code.' }, 404);
    if (action.kind === 'info') return this.reply(this.adminInfo(room));
    // Clients before 0.2.37 cannot read a room tool event, and would stall on it.
    if (isDuelAdmin(action) && !adminClients(room.version))
      return this.reply({ error: 'This room runs an older game version that cannot take duel changes.' }, 409);
    if (isDuelAdmin(action) || isShowAdmin(action)) {
      if (!room.hub) return this.reply({ error: 'This match started on an older version and has no hub.' }, 409);
      const response = await this.hubStub(code).fetch(
        new Request('https://internal/admin', { method: 'POST', body: JSON.stringify(action) })
      );
      return this.reply({ ...this.adminInfo(room), ...(await response.json()) }, response.status);
    }
    if (!['pool', 'relic-add', 'relic-remove'].includes(action.kind))
      return this.reply({ error: 'Not available in Draft Duels.' }, 400);
    const player = this.data.players[room.players[action.side]];
    if (!player) return this.reply({ error: 'No player in that seat.' }, 409);
    if (action.kind === 'pool') {
      if (!cards.some(card => card.id === action.code))
        return this.reply({ error: 'That card is not in the Draft card list.' }, 400);
      for (let i = 0; i < action.count; i++) player.pool.push(action.code);
    } else if (action.kind === 'relic-add' || action.kind === 'relic-remove') {
      if (!room.loop || room.noRelics) return this.reply({ error: 'This room has no relics.' }, 409);
      if (!DRAFT_RELIC_KEYS.has(action.key) && !(action.kind === 'relic-remove' && room.starters?.includes(action.key)))
        return this.reply({ error: 'Not a Draft relic.' }, 400);
      room.relics ??= [[], []];
      const list = room.relics[action.side];
      if (action.kind === 'relic-add') list.push(action.key);
      else {
        const at = list.indexOf(action.key);
        if (at < 0) return this.reply({ error: 'That player does not hold this relic.' }, 409);
        list.splice(at, 1);
      }
    }
    await this.persist();
    const stub = this.hubStub(code);
    if (room.hub && stub)
      await stub
        .fetch(
          new Request('https://internal/sync', {
            method: 'POST',
            headers: { 'X-Hub-Sync': '1' },
            body: JSON.stringify({ ...this.hubSummary(room), nudge: this.hubState(room) + ':admin:' + action.id })
          })
        )
        .catch(() => {});
    return this.reply({ ...this.adminInfo(room), ok: true });
  }
  // Draft players are not Collectors: both allowances running out ends the room but leaves each player's record (pool,
  // deck, status, history) as it was; the Collector version eliminates both.
  expireBoth(room, now = Date.now()) {
    const saved = room.players.map(id => structuredClone(this.data.players[id]));
    super.expireBoth(room, now);
    for (let i = 0; i < room.players.length; i++) Object.assign(this.data.players[room.players[i]], saved[i]);
  }
}
