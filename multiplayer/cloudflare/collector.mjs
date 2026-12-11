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
const DRAFT_RELIC_KEYS = new Set(DRAFT_RELICS);
// Draft relics whose "When acquired, add ... to your card pool" happens at the Draft Screen pick (draftOp 'pick').
const RELIC_POOL_CARDS = { final_hour: cards.filter(c => c.name === 'Final Countdown').map(c => c.id) };
// Room tool support: true for game versions 0.2.37 and later, which understand admin events (see room-admin.js).
const adminClients = version => {
  const [a, b, c] = String(version || '0')
    .split('.')
    .map(n => parseInt(n, 10) || 0);
  return a > 0 || b > 2 || (b === 2 && c >= 37);
};
const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
// Both clients run the duel engine themselves, so a room only pairs players on the same game version.
// Clients before 0.2.4 send none and still pair with each other.
const gameVersion = v => (typeof v.version === 'string' && /^\d[\w.+-]{0,23}$/.test(v.version) ? v.version : null);
// Draft client protocol: 2 = draft loop (2026-11-13), 3 = also knows "No relics" rooms (2026-11-15), 4 = builds Random
// Pack boosters from seeds and plays second loadouts (2026-11-16), 5 = also 2v2 rooms of four players (room.size 4,
// 2026-11-26), 6 = also "Starter relics" rooms (room.starterRelics, 2026-12-01). Older clients send none.
const draftProtocol = v => (Number.isInteger(v.draft) ? v.draft : 0);
// Shuffle once on the server at each game boundary. Both clients and reconnects
// receive the same persisted order; editor order and prize snapshots stay intact.
export function shuffleCollectorDeck(deck, randomWord = () => crypto.getRandomValues(new Uint32Array(1))[0]) {
  const result = structuredClone(deck);
  for (let i = result.main.length - 1; i > 0; i--) {
    const range = i + 1,
      limit = 4294967296 - (4294967296 % range);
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
export function sleeveOf(s) {
  if (!s || typeof s !== 'object') return null;
  const key = s.key;
  if (Number.isInteger(key) && key >= 0 && key < 1000)
    return Number(s.proof?.character_levels?.[key]) >= 6 ? { key, proof: { character_levels: { [key]: 6 } } } : null;
  if (typeof key === 'string' && /^[a-z0-9-]{1,64}$/.test(key))
    return Array.isArray(s.proof?.sleeves_earned) && s.proof.sleeves_earned.includes(key)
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
const watchable = r => !!r && r.phase !== 'complete' && !r.cancelled && !!r.hub;
// Dead rooms (user, 2026-12-10: "inactive rooms where the players are disconnected don't show on the room list"). A hub
// room carries `away` (when its last player socket closed; the match hub reports it, hub.mjs MatchHub.drop) from the
// moment it is made until a player's first hub connect, and again whenever every seat has left. The list skips rooms
// away for ROOM_AWAY_HIDE (90 s, registry.mjs); any player's hub connect clears it and lists the room again. Nothing
// else changes: the room, its seats and joins with the code stay as they were. `away` rides in the small timing row.
// Room fields that change every few seconds; saved in their own small row 'collector:timing:<code>' instead of rewriting the whole room.
const TIMING = ['seen', 'charged', 'disconnectLeft', 'turnLeft', 'clockAt', 'away'];
// A hub room every player has been away from for ROOM_AWAY_HIDE: left off the room list (see Dead rooms above).
const deadRoom = (r, now) => !!r.hub && !!r.away && now - r.away >= ROOM_AWAY_HIDE;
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
    const H = 3600000;
    for (const [code, room] of Object.entries(this.data.rooms)) {
      const last = Math.max(0, ...(room.seen || []), ...(room.games || []).map(g => g.at || 0));
      if (now - last >= (room.phase === 'complete' ? 2 : 48) * H) delete this.data.rooms[code];
    }
    for (const [id, p] of Object.entries(this.data.players)) {
      if (p.room && this.data.rooms[p.room]) continue;
      // A player whose room was cleaned up is done. One with no room yet waits a day; players saved before this change carry no
      // creation time and go only once they have played (history), never while waiting in a lobby.
      if (!p.room && (p.created ? now - p.created < 24 * H : !p.history?.length)) continue;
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
            kind === 'rooms' ? Object.fromEntries(Object.entries(value).filter(([k]) => !TIMING.includes(k))) : value
          ),
          previous = this.cache.get(base);
        if (previous?.text === text) continue;
        changes.push({ base, text, count: Math.ceil(text.length / 30000), oldCount: previous?.count || 0 });
      }
    for (const [id, room] of Object.entries(this.data.rooms)) {
      const timing = Object.fromEntries(TIMING.filter(k => k in room).map(k => [k, room[k]])),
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
        for (const g of gone) {
          for (let i = 0; i < g.count; i++) await tx.delete(g.base + ':' + i);
          await tx.delete(g.base + ':meta');
          if (g.kind === 'rooms' && this.timingCache.has(g.id)) await tx.delete('collector:timing:' + g.id);
        }
        await tx.put(PRUNE_KEY, this.pruneBudget);
      });
    for (const g of gone) {
      this.cache.delete(g.base);
      if (g.kind === 'rooms') this.timingCache.delete(g.id);
    }
    if (changes.length || timingChanges.length)
      await this.ctx.storage.transaction(async tx => {
        for (const row of timingChanges) await tx.put('collector:timing:' + row.id, row.timing);
        for (const row of changes) {
          for (let i = 0; i < row.count; i++)
            await tx.put(row.base + ':' + i, row.text.slice(i * 30000, (i + 1) * 30000));
          await tx.put(row.base + ':meta', { count: row.count });
          for (let i = row.count; i < row.oldCount; i++) await tx.delete(row.base + ':' + i);
        }
      });
    for (const row of changes) this.cache.set(row.base, row);
    for (const row of timingChanges) this.timingCache.set(row.id, row.text);
    if (
      Object.values(this.data.rooms).some(r => !r.hub && r.phase !== 'complete' && r.players.length === 2) &&
      !this.alarmAt
    ) {
      const at = Date.now() + 10000;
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
    const win = this.data.players[room.players[room.winner]],
      loss = this.data.players[room.players[loser]];
    loss.defeatedDeck = structuredClone(room.decks?.[loser] || room.startDecks[loser]);
    loss.defeatedAt = Date.now();
    loss.defeatReason = reason;
    loss.status = 'eliminated';
    loss.pool = [];
    loss.deck = { main: [], side: [], extra: [] };
    win.wins++;
    room.prizes = deckCards(room.startDecks[loser]);
    const entry = { room: room.code, at: Date.now(), score: room.score, reason, cards: [] };
    win.history.push({
      ...entry,
      won: true,
      opponent: loss.name,
      games: (room.games || []).map(g => ({
        ...g,
        result: g.winner === 2 ? 'Draw' : g.winner === room.winner ? 'Won' : 'Lost'
      }))
    });
    loss.history.push({
      ...entry,
      won: false,
      opponent: win.name,
      games: (room.games || []).map(g => ({
        ...g,
        result: g.winner === 2 ? 'Draw' : g.winner === loser ? 'Won' : 'Lost'
      }))
    });
  }
  // One duel of a best-of-three ended (winner 0, 1 or 2 = draw); two wins end the match, otherwise the room goes to siding.
  finishDuel(room, winner, reason) {
    if (room.phase !== 'duel') return;
    room.games ??= [];
    room.games.push({ game: room.game, winner, turns: room.turn, at: Date.now(), ...(reason ? { reason } : {}) });
    if (winner !== 2) room.score[winner]++;
    if (winner !== 2 && room.score[winner] >= 2) this.finish(room, 1 - winner, 'Match defeat');
    else {
      room.phase = 'siding';
      room.chooser = winner === 2 ? room.first : 1 - winner;
      room.ready = [false, false];
      room.nextFirst = null;
    }
    room.votes = {};
  }
  // Polling rooms (no hub): charges the disconnect allowance (300000 ms) and the turn clock (180000 ms) from how long each seat has been silent. 15 s of silence is the grace.
  tick(room, now = Date.now()) {
    if (room.hub || room.phase === 'complete' || room.players.length !== 2) return;
    room.disconnectLeft ??= [300000, 300000];
    room.charged ??= [0, 0];
    for (let seat = 0; seat < 2; seat++) {
      const gap = now - room.seen[seat];
      if (gap >= 15000) {
        room.disconnectLeft[seat] -= Math.max(0, gap - room.charged[seat]);
        room.charged[seat] = gap;
      }
    }
    if (room.phase === 'duel' && room.actor !== null && room.actor !== undefined) {
      const until = Math.min(now, ...room.seen.map(t => t + 15000));
      const elapsed = Math.max(0, until - (room.clockAt || now));
      room.turnLeft ??= [180000, 180000];
      room.turnLeft[room.actor] -= elapsed;
    }
    room.clockAt = now;
    const expired = room.disconnectLeft.map(t => t <= 0);
    if (expired.every(Boolean)) this.expireBoth(room, now);
    else if (expired.some(Boolean)) this.finish(room, expired[0] ? 0 : 1, 'Disconnect allowance exhausted');
    // A Collector timeout loses that duel only (user, 2026-11-24); Draft keeps the forfeit.
    else if (room.phase === 'duel' && room.turnLeft?.some(t => t <= 0)) {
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
      const p = this.data.players[id],
        seat = room.players.indexOf(id);
      p.defeatedDeck = structuredClone(room.decks?.[seat] || room.startDecks?.[seat] || p.deck);
      p.defeatedAt = now;
      p.defeatReason = room.reason;
      p.status = 'eliminated';
      p.pool = [];
      p.deck = { main: [], side: [], extra: [] };
      p.history.push({ room: room.code, at: now, won: false, reason: room.reason, cards: [] });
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
  deckErrors(deck, p) {
    return this.validate(deck, p.pool, cards);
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
    const parts = (request.headers.get('Sec-WebSocket-Protocol') || '').split(',').map(x => x.trim()),
      id = parts.find(x => x.startsWith('id.'))?.slice(3),
      token = parts.find(x => x.startsWith('auth.'))?.slice(5),
      watch = parts.find(x => x.startsWith('watch.'))?.slice(6),
      headers = new Headers(request.headers);
    for (const name of ['X-Seat', 'X-Watch', 'X-Hub-Summary', 'X-Hub-Sync', 'X-Hub-Report']) headers.delete(name);
    // A spectator: the room code and its watch key (watchTicket).
    if (watch && !token) {
      const room = this.data.rooms[String(parts.find(x => x.startsWith('room.'))?.slice(5) || '').toUpperCase()];
      if (!watchable(room) || !room.watch || room.watch !== watch)
        return this.reply({ error: 'Invalid hub session.' }, 403);
      headers.set('X-Watch', '1');
      headers.set('X-Hub-Summary', JSON.stringify(this.hubSummary(room)));
      return this.hubStub(room.code).fetch(new Request(request, { headers }));
    }
    const p = this.data.players[id],
      room = p?.room ? this.data.rooms[p.room] : null,
      seat = room?.players.indexOf(p.id);
    if (!token || !p || p.token !== token || !room?.hub || room.phase === 'complete' || seat < 0)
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
    const v = await request.json(),
      room = this.data.rooms[v.code];
    if (!room?.hub || room.phase === 'complete') return this.reply({ ok: true });
    // Every seat left the match hub at v.at. A report older than a player's latest connect is late and ignored.
    if (v.type === 'away') {
      if (!room.away && Number.isFinite(v.at) && (this.liveAt.get(room.code) || 0) < v.at) {
        room.away = Date.now();
        await this.persist();
      }
      return this.reply({ ok: true });
    }
    if (v.type === 'game') {
      if (room.phase === 'duel' && v.game === room.game) {
        room.turn = v.turns;
        this.finishDuel(room, v.winner);
      }
    } else if (v.type === 'forfeit') this.finish(room, teamOf(room, v.seat), v.reason);
    // A Collector player out of turn time loses that duel; the match goes on (hub.mjs enforce, 2026-11-24).
    else if (v.type === 'timeout' && Number.isInteger(v.seat) && v.seat >= 0 && v.seat < roomSize(room)) {
      if (this.draftMode) this.finish(room, teamOf(room, v.seat), 'Turn timer expired');
      else if (room.phase === 'duel' && v.game === room.game) {
        room.turn = v.turns;
        this.finishDuel(room, 1 - v.seat, 'Turn timer expired');
      }
    } else if (v.type === 'both') this.expireBoth(room);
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
        if (size > 1000000) {
          await reader.cancel();
          throw Error('Request too large.');
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
      const v = JSON.parse(raw),
        op = new URL(request.url).pathname.split('/').pop();
      this.expire();
      let p = this.data.players[v.id];
      // Room list (user, 2026-11-26; built 2026-11-27): listed rooms still waiting for players, on the asker's version and
      // connection type only. Answered from memory with no player check and nothing stored.
      if (op === 'rooms') {
        const here = parsePlace(request.headers.get('X-Place')),
          version = gameVersion(v),
          hub = v.net === 3,
          loop = !!this.draftMode && draftProtocol(v) >= 2;
        const open = r => r.phase === 'waiting' && r.players.length < roomSize(r),
          watching = v.watch === true && hub;
        // A client that can spectate (watch:true) also gets listed rooms that are full or playing, marked watch, after the open ones.
        // `loop` is a boolean (Dec 10): it was undefined in Ultimate Collector, so no UC room ever matched !!r.loop and the UC
        // list was always empty.
        const now = Date.now(),
          rooms = Object.values(this.data.rooms)
            .filter(
              r =>
                r.listed &&
                !deadRoom(r, now) &&
                (open(r) ? !!r.hub === hub : watching && watchable(r)) &&
                (r.version ?? null) === version &&
                !!r.loop === loop &&
                (r.size !== 4 || draftProtocol(v) >= 5)
            )
            .sort((a, b) => (open(a) ? 0 : 1) - (open(b) ? 0 : 1) || (b.listedAt || 0) - (a.listedAt || 0))
            .slice(0, LIST_LIMIT)
            .map(r => {
              const h = this.data.players[r.players[0]];
              return {
                code: r.code,
                name: r.name,
                host: h?.name || '',
                character: h?.character ?? null,
                players: r.players.length,
                size: roomSize(r),
                ...(open(r) ? {} : { watch: true }),
                ...(r.noRelics ? { noRelics: true } : {}),
                ...(r.starterRelics ? { starterRelics: true } : {}),
                ...(r.randomPack ? { randomPack: true } : {}),
                ping: estimatePing(here, parsePlace(r.place))
              };
            });
        return this.reply({ rooms });
      }
      if (op === 'watch')
        return this.reply(await this.watchTicket(this.data.rooms[String(v.code || '').toUpperCase()], v));
      // Eliminated Collectors whose last deck had at least 40 main cards, newest first (200 max).
      if (op === 'fallen') {
        const fallen = Object.values(this.data.players)
          .filter(x => x.status === 'eliminated' && x.defeatedDeck?.main?.length >= 40)
          .sort((a, b) => (b.defeatedAt || 0) - (a.defeatedAt || 0))
          .slice(0, 200)
          .map(x => ({ id: x.id, name: x.name, character: x.character, deck: x.defeatedDeck }));
        return this.reply({ fallen });
      }
      if (this.draftMode && op === 'prizes') throw Error('Draft matches do not award Collector prizes.');
      // Top 10 living Collectors by wins (Collector only), with at least 40 main-deck cards.
      if (op === 'leaderboard') {
        const list = Object.values(this.data.players)
          .filter(x => x.status === 'alive' && x.deck.main.length >= 40)
          .sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name))
          .slice(0, 10)
          .map(x => ({ name: x.name, wins: x.wins, rank: rankFor(x.wins), deck: x.deck, character: x.character }));
        await this.persist();
        return this.reply({ leaderboard: list });
      }
      // First contact: creates the player. Draft players get a pool dealt by the server (draftPool) instead of one sent by the client; Collector pools come from the client, limited to known card ids.
      if (op === 'register') {
        if (!p) {
          let q = v.duelist;
          if (this.draftMode) {
            const modern = draftProtocol(v) >= 4,
              generated = draftPool(q?.character, undefined, draftProtocol(v) >= 2, modern && q?.variant === 1 ? 1 : 0);
            q = { ...q, ...generated };
            v.duelist = q;
          }
          if (
            !q ||
            typeof v.id !== 'string' ||
            !/^[A-Za-z0-9_-]{1,64}$/.test(v.id) ||
            (!this.draftMode && [37].includes(q.character)) ||
            q.id !== v.id ||
            !Array.isArray(q.pool) ||
            q.pool.length > 30000 ||
            q.pool.some(id => !cards.some(c => c.id === id)) ||
            typeof q.name !== 'string' ||
            !q.name.trim() ||
            q.name.length > 32 ||
            typeof v.token !== 'string' ||
            v.token.length < 40
          )
            throw Error('Invalid Collector.');
          p = this.data.players[v.id] = {
            id: v.id,
            token: v.token,
            name: q.name,
            character: q.character,
            pool: q.pool,
            deck: { main: [], side: [], extra: [] },
            wins: 0,
            status: 'alive',
            history: [],
            room: null,
            ...(this.draftMode
              ? {
                  created: Date.now(),
                  packs: q.packs,
                  packIds: q.packIds,
                  ...(draftProtocol(v) >= 2 ? { loop: true } : {}),
                  ...(q.randomBoosters?.length ? { randomBoosters: q.randomBoosters } : {}),
                  ...(q.variant === 1 ? { variant: 1 } : {})
                }
              : {})
          };
        }
      }
      if (!p || p.token !== v.token) throw Error('Invalid Collector credentials.');
      if ('sleeve' in v) {
        const s = sleeveOf(v.sleeve);
        if (JSON.stringify(s) !== JSON.stringify(p.sleeve ?? null)) {
          if (s) p.sleeve = s;
          else delete p.sleeve;
        }
      }
      let room = p.room ? this.data.rooms[p.room] : null,
        seat = room?.players.indexOf(p.id);
      // Snapshot of what the hub is told, so it is nudged only when this request changed it.
      const hubBefore = this.hubState(room);
      if (op === 'join' && v.watch === true && !(room && room.phase !== 'complete')) {
        const target = this.data.rooms[String(v.code || '').toUpperCase()];
        if (
          watchable(target) &&
          !target.players.includes(p.id) &&
          (target.phase !== 'waiting' || target.players.length >= roomSize(target))
        )
          return this.reply(await this.watchTicket(target, v));
      }
      if (op === 'delete') {
        if (this.draftMode) throw Error('Not available in Draft Duels.');
        if (room && room.phase !== 'complete')
          throw Error('Finish or cancel your room before deleting this Collector.');
        p.status = 'deleted';
        p.pool = [];
        p.deck = { main: [], side: [], extra: [] };
        p.room = null;
        await this.persist();
        const { token, ...record } = p;
        return this.reply({ record, room: null, now: Date.now() });
      }
      if (p.status === 'eliminated' && !p.defeatedDeck && room?.startDecks?.[seat]) {
        p.defeatedDeck = structuredClone(room.decks?.[seat] || room.startDecks[seat]);
        p.defeatedAt = p.history?.at(-1)?.at || Date.now();
        p.defeatReason = room.reason;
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
          (op !== 'deck' && !room.hub && room.seen.some((t, i) => i !== seat && Date.now() - t >= 15000))
        )
          throw Error('Waiting for both players to connect.');
        if (op === 'deck' && (room.phase !== 'drafting' || room.ready?.[seat]))
          throw Error('Deck editing is only available during the draft.');
      }
      if (p.status === 'alive') {
        if (op === 'deck') {
          if (
            room &&
            room.phase !== 'complete' &&
            !(this.draftMode && room.phase === 'drafting' && !room.ready?.[seat])
          )
            throw Error('Finish your active match first.');
          const errors = this.deckErrors(v.deck, p, room);
          if (errors.length) throw Error(errors.join(' '));
          p.deck = v.deck;
        }
        if (op === 'host' || op === 'join') {
          if (room && room.phase !== 'complete') throw Error('Reconnect to your existing room.');
          if (!this.draftMode) {
            const errors = this.validate(p.deck, p.pool, cards);
            if (errors.length) throw Error(errors.join(' '));
          }
          if (op === 'host') {
            let code;
            do {
              code = Array.from(
                crypto.getRandomValues(new Uint8Array(5)),
                x => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 31]
              ).join('');
            } while (this.data.rooms[code]);
            room = {
              code,
              players: [p.id],
              phase: 'waiting',
              score: [0, 0],
              seen: [Date.now()],
              events: [],
              game: 0,
              version: gameVersion(v),
              ...(v.net === 3 ? { hub: true, away: Date.now() } : {}),
              ...(v.listed === true && cleanRoomName(v.name)
                ? {
                    listed: true,
                    name: cleanRoomName(v.name),
                    listedAt: Date.now(),
                    ...(parsePlace(request.headers.get('X-Place')) ? { place: request.headers.get('X-Place') } : {})
                  }
                : {}),
              ...(this.draftMode && p.loop ? { loop: true } : {}),
              ...(this.draftMode && p.loop && v.noRelics === true && draftProtocol(v) >= 3 ? { noRelics: true } : {}),
              ...(this.draftMode && p.loop && v.starterRelics === true && v.noRelics !== true && draftProtocol(v) >= 6
                ? { starterRelics: true }
                : {}),
              ...(this.draftMode && p.loop && draftProtocol(v) >= 4 ? { randomPack: true } : {}),
              ...(this.draftMode && p.loop && v.size === 4 && v.net === 3 && draftProtocol(v) >= 5
                ? { size: 4, slots: [0, null, null, null], teams: teamsFromSlots([0, null, null, null]) }
                : {})
            };
            this.data.rooms[code] = room;
            p.room = code;
            seat = 0;
          } else {
            room = this.data.rooms[String(v.code).toUpperCase()];
            if (
              !room ||
              room.phase !== 'waiting' ||
              room.players.length >= roomSize(room) ||
              room.players.includes(p.id)
            )
              throw Error(
                room?.size === 4 && room.phase === 'waiting' && room.players.length >= 4
                  ? 'This 2v2 room already has four players.'
                  : 'Room unavailable.'
              );
            if (room.size === 4 && draftProtocol(v) < 5)
              throw Error('This is a 2v2 room. Update or refresh the game to join it.');
            if (
              !!room.hub !== (v.net === 3) ||
              (room.version ?? null) !== gameVersion(v) ||
              !!room.loop !== !!(this.draftMode && p.loop)
            )
              throw Error(
                `This room is on ${room.version ? 'version ' + room.version : 'an older version'} of the game. Both players need the same version: update or refresh the game.`
              );
            if (room.noRelics && draftProtocol(v) < 3)
              throw Error('This room is played without relics. Update or refresh the game to join it.');
            if (room.randomPack && draftProtocol(v) < 4)
              throw Error('This room offers Random Packs. Update or refresh the game to join it.');
            if (room.starterRelics && draftProtocol(v) < 6)
              throw Error('This room gives starter relics. Update or refresh the game to join it.');
            room.players.push(p.id);
            p.room = room.code;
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
              room.disconnectLeft = [300000, 300000];
              room.charged = [0, 0];
              room.turnLeft = [180000, 180000];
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
            const n = roomSize(room);
            room.ready ??= Array(n).fill(false);
            room.ready[seat] = true;
            if (room.players.length === n && room.ready.every(Boolean)) {
              room.phase = 'drafting';
              room.ready = Array(n).fill(false);
              if (room.loop) {
                Object.assign(room, {
                  round: 0,
                  minDeck: minDeckFor(0),
                  target: 3,
                  relics: Array.from({ length: n }, () => [])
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
              ![0, 1, 2, 3].includes(v.from) ||
              ![0, 1, 2, 3].includes(v.to) ||
              v.from === v.to ||
              slots[v.from] == null
            )
              throw Error('Drag a player to another slot.');
            room.slots = moveSlot(slots, v.from, v.to);
            const teams = teamsFromSlots(room.slots);
            if (JSON.stringify(teams) !== JSON.stringify(room.teams)) {
              room.teams = teams;
              room.ready = Array(4).fill(false);
            }
          }
          if (this.draftMode && op === 'ready' && room.phase === 'drafting') {
            const errors = this.deckErrors(p.deck, p, room);
            if (errors.length) throw Error(errors.join(' '));
            const n = roomSize(room);
            room.ready ??= Array(n).fill(false);
            room.ready[seat] = true;
            if (room.players.length === n && room.ready.every(Boolean)) {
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
              room.turnLeft = Array(n).fill(180000);
              room.actor = room.size === 4 ? duelOrder(room)[0][0] : room.first;
              room.turn = 1;
              room.clockAt = Date.now();
              room.clockVotes = {};
            }
          }
          if (this.draftMode && room.loop && room.game > 0 && room.phase !== 'duel') this.draftOp(op, v, room, seat, p);
          else if (op === 'leave' && (room.phase === 'waiting' || (this.draftMode && room.phase === 'drafting'))) {
            room.phase = 'complete';
            room.winner = null;
            if (this.draftMode) {
              room.cancelled = true;
              room.reason = 'Room cancelled';
              for (const id of room.players) this.data.players[id].room = null;
            } else p.room = null;
          }
          if (op === 'surrender' && room.players.length === roomSize(room) && room.phase === 'duel') {
            if (v.game !== undefined && v.game !== room.game) throw Error('That surrender is for a previous duel.');
            if (room.hub && Number.isInteger(v.turn)) room.turn = v.turn;
            this.finishDuel(room, 1 - teamOf(room, seat), 'Surrender');
          }
          if (op === 'emote') {
            if (room.phase !== 'duel' || v.game !== room.game || !['❤️', '😜', '🍆'].includes(v.emoji))
              throw Error('Invalid emote.');
            room.emotes ??= {};
            if (Date.now() - (room.emotes[seat]?.at || 0) >= 1500)
              room.emotes[seat] = { id: crypto.randomUUID(), emoji: v.emoji, game: room.game, at: Date.now() };
          }
          if (op === 'clock') {
            if (
              room.phase !== 'duel' ||
              v.number !== room.events.length ||
              !Number.isInteger(v.turn) ||
              v.turn < 1 ||
              ![0, 1, null].includes(v.actor)
            )
              throw Error('Invalid timer state.');
            room.clockVotes ??= {};
            room.clockVotes[seat] = { number: v.number, turn: v.turn, actor: v.actor };
            const a = room.clockVotes[0],
              b = room.clockVotes[1];
            if (a && b && a.number === b.number && a.turn === b.turn && a.actor === b.actor) {
              if (room.turn !== a.turn) {
                room.turn = a.turn;
                room.turnLeft = [180000, 180000];
              }
              room.actor = a.actor;
              room.clockAt = Date.now();
            }
          }
          if (op === 'response') {
            if (room.phase !== 'duel' || v.number !== room.events.length)
              throw Error('That choice is stale. Refresh the duel.');
            if (
              v.seat !== seat ||
              room.actor !== seat ||
              ![0, 1, null].includes(v.nextActor) ||
              !Number.isInteger(v.turn) ||
              v.turn < room.turn ||
              v.turn > room.turn + 1 ||
              !v.response ||
              JSON.stringify(v.response).length > 16384
            )
              throw Error('Invalid response.');
            room.events.push({ seat, response: v.response });
            if (room.turn !== v.turn) {
              room.turn = v.turn;
              room.turnLeft = [180000, 180000];
            }
            room.actor = v.nextActor;
            room.clockAt = Date.now();
          }
          if (op === 'result') {
            if (room.phase !== 'duel' || ![0, 1, 2].includes(v.winner) || v.number !== room.events.length)
              throw Error('Invalid duel receipt.');
            room.votes[seat] = v.winner;
            if (Object.keys(room.votes).length === 2) {
              if (room.votes[0] !== room.votes[1])
                throw Error('Duel verification mismatch; match remains recoverable.');
              this.finishDuel(room, v.winner);
            }
          }
          if (this.draftMode && op === 'side') throw Error('Draft duels do not allow siding.');
          if (this.draftMode && op === 'next' && room.phase === 'siding') {
            room.ready[seat] = true;
            room.nextFirst = room.chooser;
          }
          if (op === 'side') {
            if (room.phase !== 'siding') throw Error('Not between duels.');
            const errors = this.validate(v.deck, deckCards(room.startDecks[seat]), cards, room.startDecks[seat]);
            if (errors.length) throw Error(errors.join(' '));
            room.decks[seat] = v.deck;
            room.ready[seat] = true;
          }
          // Unready while siding, to change the deck again (CITYDRIVER, 2026-11-26: edits made after Ready were never sent).
          if (op === 'unready') {
            if (room.phase !== 'siding' || this.draftMode) throw Error('Not between duels.');
            room.ready[seat] = false;
            room.nextFirst = null;
          }
          if (op === 'first') {
            if (room.phase !== 'siding' || seat !== room.chooser || ![0, 1].includes(v.first))
              throw Error('The previous loser chooses who starts.');
            room.nextFirst = v.first;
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
            room.turnLeft = [180000, 180000];
            room.actor = room.first;
            room.clockVotes = {};
            room.clockAt = Date.now();
          }
        }
        // Winner picks five copies (indices into room.prizes) from the loser's start deck; claimed once.
        if (op === 'prizes') {
          if (!room || room.phase !== 'complete' || room.winner !== seat) throw Error('No prizes available.');
          if (!room.claimed) {
            if (
              !Array.isArray(v.indices) ||
              v.indices.length !== Math.min(5, room.prizes.length) ||
              new Set(v.indices).size !== v.indices.length ||
              v.indices.some(i => !Number.isInteger(i) || i < 0 || i >= room.prizes.length)
            )
              throw Error('Choose five prize copies.');
            const earned = v.indices.map(i => room.prizes[i]);
            p.pool.push(...earned);
            p.history.find(h => h.room === room.code).cards = earned;
            room.claimed = true;
          }
        }
      }
      await this.persist();
      if (room?.hub && this.hubState(room) !== hubBefore) this.notifyHub(room);
      const { token, ...record } = p;
      return this.reply({
        record,
        seat,
        room: room
          ? {
              ...room,
              players: room.players.map(id => {
                const x = this.data.players[id];
                return {
                  id: x.id,
                  name: x.name,
                  character: x.character,
                  ...(x.sleeve ? { sleeve: x.sleeve } : {}),
                  ...(x.variant ? { variant: x.variant } : {}),
                  ...(x.randomBoosters?.length ? { random: x.randomBoosters } : {})
                };
              })
            }
          : null,
        now: Date.now()
      });
    } catch (e) {
      await this.persist();
      return this.reply({ error: e.message }, 400);
    }
  }
  // JSON answer with the registry's CORS headers.
  reply(data, status = 200) {
    return new Response(JSON.stringify(data), { status, headers });
  }
  // What a spectator's client needs to replay the duel as the players' clients do: the room's public fields, each player's
  // name, duelist, sleeve and Random Pack seeds, and during a duel the decks the room shuffled. Never a token or a pool.
  watchRoom(room) {
    const out = Object.fromEntries(
      WATCH_FIELDS.filter(k => room[k] !== undefined).map(k => [k, structuredClone(room[k])])
    );
    out.hub = true;
    out.players = room.players.map(id => {
      const x = this.data.players[id];
      return x
        ? {
            name: x.name,
            character: x.character,
            ...(x.sleeve ? { sleeve: x.sleeve } : {}),
            ...(x.variant ? { variant: x.variant } : {}),
            ...(x.randomBoosters?.length ? { random: x.randomBoosters } : {})
          }
        : { name: '', character: null };
    });
    if (room.phase === 'duel' && room.decks) out.decks = structuredClone(room.decks);
    return out;
  }
  // Spectator ticket: only for a watchable room on the asker's game version and hub protocol (net 3). The room's watch
  // key is made on first use; the hub checks it when the spectator connects.
  async watchTicket(room, v) {
    if (!watchable(room))
      throw Error(
        room?.phase === 'complete' || room?.cancelled
          ? 'This match has ended.'
          : room
            ? 'This match started on an older version and cannot be watched.'
            : 'Room unavailable.'
      );
    if ((room.version ?? null) !== gameVersion(v) || v.net !== 3)
      throw Error(
        `This room is on ${room.version ? 'version ' + room.version : 'an older version'} of the game. Spectators need the same version: update or refresh the game.`
      );
    if (!room.watch) {
      room.watch = Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, '0')).join(
        ''
      );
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
  deckErrors(deck, p, room) {
    const seat = room ? room.players.indexOf(p.id) : -1;
    return validateDraftDeck(
      deck,
      p.pool,
      cards,
      room?.loop ? room.minDeck : 40,
      seat >= 0 ? randomAllowance(seat, (p.randomBoosters || []).length) : null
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
      n = roomSize(room),
      round = (room.round || 0) + 1;
    let pickOrder = [first, 1 - first];
    if (n === 4) {
      const [a, b] = [first, 1 - first].map(t => {
        const s = teamSeats(room, t);
        return round % 2 ? s : s.reverse();
      });
      pickOrder = [a[0], b[0], a[1], b[1]];
    }
    Object.assign(room, {
      phase: 'picking',
      round,
      offer: draftOffer(undefined, {
        version: room.version ?? null,
        relics: !room.noRelics,
        randomPack: !!room.randomPack,
        count: n === 4 ? 5 : 3,
        allRandom: room.players.every(id => {
          const x = this.data.players[id];
          return !!x && randomizedLoadout(x.character, x.variant);
        })
      }),
      pickOrder,
      picks: Array(n).fill(null),
      ready: Array(n).fill(false),
      nextFirst: winner === 2 ? room.first : 1 - winner,
      votes: {}
    });
  }
  // "Starter relics" rooms (user, 2026-12-01): when the draft starts, each player's loadout brings its starter relic, or the
  // duel relic that replaces a starter acting outside duels (android/web/draft-starters.js). Drawn once here (Ryou Bakura's
  // random one too), so every client reads the same relics from room.relics; room.starters keeps them apart from picks.
  dealStarters(room, random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) {
    room.starters = room.players.map(id => {
      const x = this.data.players[id];
      if (!x) return null;
      let c;
      try {
        c = loadout(x.character, x.variant === 1 ? 1 : 0);
      } catch {
        return null;
      }
      const key = draftStarter(x.character, x.variant === 1 ? 1 : 0, loadoutStarter(c, 0));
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
  // Adds the decided match to each player's history (newest 20 matches kept, last 12 games each).
  record(room) {
    for (let seat = 0; seat < room.players.length; seat++) {
      const p = this.data.players[room.players[seat]];
      p.history.push({
        room: room.code,
        won: teamOf(room, seat) === room.winner,
        reason: room.reason,
        at: Date.now(),
        score: [...room.score],
        target: room.target,
        games: (room.games || []).slice(-12)
      });
      if (p.history.length > 20) p.history.splice(0, p.history.length - 20);
    }
  }
  // Draft-only room operations: 'leave', 'pick' (a Draft Screen choice) and 'continue' (the vote after a decided match).
  draftOp(op, v, room, seat, p) {
    if (op === 'leave') {
      this.finish(room, teamOf(room, seat), 'Left the match');
      return;
    }
    if (op === 'pick') {
      if (room.phase !== 'picking') throw Error('The Draft Screen is not open.');
      const turn = room.pickOrder.find(s => !room.picks[s]);
      if (turn !== seat)
        throw Error(room.size === 4 ? 'Wait for your turn to pick.' : 'Wait for your opponent to pick.');
      const others = room.picks.filter((x, s) => x && s !== seat);
      // A "No relics" room (room.noRelics, 2026-11-15) picks a pack only; any relic index sent is ignored.
      const ok = (i, list) => Number.isInteger(i) && i >= 0 && i < list.length;
      if (room.noRelics) {
        if (!ok(v.pack, room.offer.packs) || others.some(o => o.pack === v.pack))
          throw Error('Choose a pack that is still available.');
        room.picks[seat] = { pack: v.pack };
      } else {
        if (
          !ok(v.relic, room.offer.relics) ||
          !ok(v.pack, room.offer.packs) ||
          others.some(o => o.relic === v.relic || o.pack === v.pack)
        )
          throw Error('Choose one relic and one pack that are still available.');
        room.picks[seat] = { relic: v.relic, pack: v.pack };
      }
      if (room.picks.every(Boolean)) {
        for (let s = 0; s < room.players.length; s++) {
          const x = this.data.players[room.players[s]],
            id = room.offer.packs[room.picks[s].pack];
          // A relic that adds cards to the card pool when acquired (Final Hour, as in solo runs: campaign_expansion.acquire_relic;
          // TRUANT, Discord 2026-11-27: Draft only put it in the opening hand). Added before the boosters, so the boosters stay
          // the pool's last cards (draft-ui.js new_cards_from).
          if (!room.noRelics) x.pool.push(...(RELIC_POOL_CARDS[room.offer.relics[room.picks[s].relic]] || []));
          // Three boosters of the picked pack (Discord 2026-11-23: two per Draft Screen was too few; was 2). A Random Pack is
          // three seeds; the clients build the cards (empty booster lists here).
          if (id === RANDOM_PACK) {
            x.randomBoosters = [...(x.randomBoosters || []), randomSeed(), randomSeed(), randomSeed()];
            x.packs = [[], [], []];
            x.packIds = [id, id, id];
          } else {
            const boosters = [openBooster(id), openBooster(id), openBooster(id)];
            x.packs = boosters;
            x.packIds = [id, id, id];
            x.pool.push(...boosters.flat());
          }
          if (!room.noRelics) room.relics[s].push(room.offer.relics[room.picks[s].relic]);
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
      if (room.phase !== 'decided' || typeof v.value !== 'boolean')
        throw Error('The match is not waiting for that choice.');
      if (!v.value) {
        this.finish(room, teamOf(room, seat), 'Match ended');
        return;
      }
      room.continueVotes[seat] = true;
      if (room.continueVotes.every(Boolean)) {
        const last = room.games.at(-1)?.winner ?? room.winner;
        room.target += 3;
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
      const p = this.data.players[room.players[seat]];
      if (seat === room.winner) p.wins++;
      p.history.push({ room: room.code, won: seat === room.winner, reason, at: Date.now(), games: room.games || [] });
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
        const p = this.data.players[id];
        return {
          seat,
          name: p.name,
          character: p.character,
          pool: p.pool.length,
          relics: [...(room.relics?.[seat] || [])],
          status: p.status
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
    const p = this.data.players[room.players[action.side]];
    if (!p) return this.reply({ error: 'No player in that seat.' }, 409);
    if (action.kind === 'pool') {
      if (!cards.some(c => c.id === action.code))
        return this.reply({ error: 'That card is not in the Draft card list.' }, 400);
      for (let i = 0; i < action.count; i++) p.pool.push(action.code);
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
