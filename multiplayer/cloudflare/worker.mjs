// Entry point of the rooms Worker (Tag rooms, Draft Duels, Ultimate Collector, Quick Match queue, backups, progress).
// The game client (android/web: servers.js builds the URLs, tag-session.js/tag-peer.js, draft-ui.js, collector-ui.js, quick-match.js, device-backup.js, run-progress.js) calls this Worker;
// wrangler.jsonc names it as `main` and binds the Durable Objects below. This file only routes and checks the caller; the
// rooms themselves live in registry.mjs/hub.mjs (Tag), collector.mjs (Draft/Collector), queue.mjs, backup.mjs, progress.mjs.
//
// Routes (all JSON bodies unless noted; every answer carries CORS headers and Cache-Control: no-store):
//   GET  /health               no auth; {service, protocol, relayConfigured, relayTransport, legacyClients}.
//   GET  /status               {online:true} after one tiny Durable Object call; clients use it to tell "limit reached" from "offline".
//   POST /v2/{create,join,list,started,poll,signal,leave,fallback,watch}   Tag rooms (Registry in registry.mjs, object ROOMS).
//   POST /v2/draft/*           Draft Duels (DraftRegistry, object DRAFT).  POST /v2/collector/*  Ultimate Collector (COLLECTOR).
//   WS   /v2/relay             game-packet relay between two Tag seats (GameRelay, below).
//   WS   /v3/hub, /v3/draft/hub, /v3/collector/hub   room hubs (hub.mjs / collector.mjs); WS /v3/queue?mode=..&b=..  Quick Match.
//   POST /backup/*, /progress/*   cloud save backups and progress codes (backup.mjs, progress.mjs).
//   POST /v3/admin             developer room tool, bearer ADMIN_TOKEN (admin.mjs).
// Status codes: 426 old client paths (/v1, /draft, /collector) when LEGACY_MULTIPLAYER is not "allow"; 429 rate limit; 503 server
// limit or trouble; an unsigned or unofficial build gets 426 via UNOFFICIAL (shared/official-build.mjs). Imported by nothing else;
// tests import the Durable Object classes re-exported here.
// Durable Object classes must be exported from the Worker's main module; wrangler.jsonc migrations refer to these exact class
// names, so they must not be renamed.
export { BackupRegistry } from './backup.mjs';
export { ProgressRegistry } from './progress.mjs';
export { CollectorRegistry, DraftRegistry } from './collector.mjs';
export { TagHub, MatchHub } from './hub.mjs';
export { MatchQueue } from './queue.mjs';
import { QUEUE_MODES } from './queue.mjs';
// The daily request ceiling (meter.mjs): off on the free plan (2026-11-14, its reports cost object requests), back on
// for Workers Paid (user, 2026-11-16), where nothing else caps the bill. DAILY_REQUEST_CAP and the METER binding in
// wrangler.jsonc switch it; without them overCap is always false.
export { RequestMeter } from './meter.mjs';
import { overCap } from './meter.mjs';
import { Registry, placeOf } from './registry.mjs';
import { adminRoute } from './admin.mjs';
import { officialBuild, rateLimited, UNOFFICIAL, TOO_MANY } from '../shared/official-build.mjs';
// Per address per minute (rateLimited): Tag/Draft play stays far below it; a flood is cut off.
const RATE_LIMIT = 300;
// A Tag room nobody touched for this long (24 h, ms) counts as gone (registry.mjs drops it).
const ROOM_LIFETIME = 86400000;
// Largest POST body for a room action, in bytes (64 KiB).
const MAX_BODY_BYTES = 65536;
// Largest relayed game packet, in characters (1 MiB).
const MAX_PACKET = 1048576;
// Lifetime of Cloudflare TURN credentials (seconds, 24 h) and how long to wait for them (ms).
const TURN_TTL_SECONDS = 86400;
const TURN_TIMEOUT = 7000;
// GameRelay close codes: this socket was replaced by a newer one of the same seat / the other seat left.
const CLOSE_REPLACED = 4001;
const CLOSE_PEER_LEFT = 4002;
// CORS headers for every JSON answer. Clients are the game running from many origins (app, web, itch.io), so any origin is allowed;
// access is controlled by the signed build ID and room tokens, not by origin.
const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
// Builds a JSON response with the standard headers above.
const reply = (status, data) => new Response(JSON.stringify(data), { status, headers });
// Answer when meter.mjs says today's request ceiling is reached; serverLimit:true makes the client show the limit message.
const limited = () => reply(503, { error: "The online servers have reached today's usage limit.", serverLimit: true });
// Online play (tag rooms, relay, Draft Duels, Ultimate Collector) uses /v2 paths. Older clients call /v1, /draft and
// /collector: LEGACY_MULTIPLAYER in wrangler.jsonc ("allow" or "block"; missing means block) decides whether they may
// still play online. Blocked calls get 426 here and never reach a Durable Object. Device sync and backups stay
// unversioned, so every client keeps them.
const legacy = /^\/(?:v1|draft|collector)\//;
// When Cloudflare's daily Durable Object allowance runs out, calls into the objects throw and the platform's own error
// page has no CORS headers, so players only saw "Failed to fetch" (user, 2026-11-13). Every failure now comes back as
// readable JSON, and /status says whether the online servers are reachable (one tiny object call, used only after a
// failure). The client explains it (android/web/online-status.js).
const LIMIT = /exceeded|limit|quota|overloaded|daily/i;
// Turns any thrown error into a readable 503 JSON; serverLimit:true when the text looks like a Cloudflare quota error.
export function serverTrouble(error) {
  const text = String(error?.message || error || '');
  return reply(503, {
    error: LIMIT.test(text)
      ? "The online servers have reached today's usage limit."
      : 'The online servers are not responding.',
    serverLimit: LIMIT.test(text)
  });
}
// Worker entry: counts the request toward the daily cap, checks the caller (admin bearer token, or rate limit + official build ID),
// then hands over to route(). Anything thrown becomes a 503 via serverTrouble.
export default {
  async fetch(request, env, ctx) {
    try {
      const path = new URL(request.url).pathname;
      // /health and CORS preflights are never counted or refused, so players can still see why play is blocked.
      if (request.method !== 'OPTIONS' && path !== '/health' && overCap(env, ctx)) return limited();
      // Only official releases (signed build ID) past this point; the admin tool has its own token. See official-build.mjs.
      // Maintainer tools prove themselves with their own token (the room tool on /v3/admin, backup list/export).
      const auth = request.headers.get('Authorization') || '',
        admin = [env.ADMIN_TOKEN, env.BACKUP_ADMIN_TOKEN].some(token => token && auth === 'Bearer ' + token);
      if (request.method !== 'OPTIONS' && path !== '/health' && path !== '/v3/admin' && !admin) {
        if (rateLimited(request, RATE_LIMIT)) return reply(TOO_MANY.status, TOO_MANY.body);
        if (!(await officialBuild(request, env))) return reply(UNOFFICIAL.status, UNOFFICIAL.body);
      }
      // One cheap object call: it throws when the Durable Object allowance is used up, and the catch below reports that.
      if (path === '/status') {
        await env.ROOMS.get(env.ROOMS.idFromName('rooms-v1')).fetch(
          new Request('https://rooms/status-ping', { method: 'GET' })
        );
        return reply(200, { online: true });
      }
      return await route(request, env);
    } catch (error) {
      return serverTrouble(error);
    }
  }
};
// Picks the Durable Object for a request. Object names are fixed (rooms-v1, draft-v1, collectors-v1, backups-v1, progress-v1,
// queue-v1:<mode>): they are the identity of live data, so they must never change.
async function route(request, env) {
  let path = new URL(request.url).pathname;
  // Coarse place for the room list's ping estimate (registry.mjs placeOf); always set here, so a client cannot send its own.
  if (request.method === 'POST' && /^\/v2\/(create|list|draft\/(host|rooms)|collector\/(host|rooms))$/.test(path))
    request = new Request(request, {
      headers: { ...Object.fromEntries(request.headers), 'X-Place': placeOf(request.cf) }
    });
  else if (request.headers.has('X-Place')) {
    const headers = new Headers(request.headers);
    headers.delete('X-Place');
    request = new Request(request, { headers });
  }
  // Browsers otherwise re-send this preflight every 5 s (Chrome honours up to 2 h).
  if (request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Max-Age': '86400' } });
  // Developer room tool (admin.mjs): needs the ADMIN_TOKEN secret, which no client holds.
  if (path === '/v3/admin' && request.method === 'POST') return adminRoute(request, env);
  // Backups and progress codes carry their own auth inside the object (backup.mjs / progress.mjs).
  if (path.startsWith('/backup/') && request.method === 'POST')
    return env.BACKUP.get(env.BACKUP.idFromName('backups-v1')).fetch(request);
  if (path.startsWith('/progress/') && request.method === 'POST')
    return env.PROGRESS.get(env.PROGRESS.idFromName('progress-v1')).fetch(request);
  if (path === '/health')
    return reply(200, {
      service: 'shadow-run-rooms',
      protocol: 1,
      relayConfigured: true,
      relayTransport: 'websocket',
      legacyClients: env.LEGACY_MULTIPLAYER === 'allow' ? 'allowed' : 'blocked'
    });
  // Old clients: /v1/* and unprefixed /draft, /collector. Blocked with 426 (client shows "update the game") unless LEGACY_MULTIPLAYER is
  // "allow", in which case the path is rewritten to the /v2 form and served normally.
  if (legacy.test(path)) {
    if (env.LEGACY_MULTIPLAYER !== 'allow')
      return reply(426, {
        error: 'Online play needs the latest version of the game. Update to keep playing multiplayer.'
      });
    path = path.replace(/^\/v1\//, '/v2/').replace(/^\/(draft|collector)\//, '/v2/$1/');
  }
  // Hubs only ever accept WebSockets here; hub-report is reachable from hub objects alone.
  const socket = request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
  if (path === '/v3/hub' && socket) return env.ROOMS.get(env.ROOMS.idFromName('rooms-v1')).fetch(request);
  if (path === '/v3/draft/hub' && socket) return env.DRAFT.get(env.DRAFT.idFromName('draft-v1')).fetch(request);
  if (path === '/v3/collector/hub' && socket)
    return env.COLLECTOR.get(env.COLLECTOR.idFromName('collectors-v1')).fetch(request);
  // /hub-report is the private callback hub objects use to tell their registry about the room; from outside it is a 404.
  if (path.endsWith('/hub-report')) return reply(404, { error: 'Unknown room operation.' });
  // Quick Match (queue.mjs): one hibernating socket per waiting player. The queue object trusts X-Queue-Mode and X-Build
  // only because they are set here; X-Build is the build ID fetch() has already checked, so forks never share a queue.
  if (path === '/v3/queue' && socket) {
    const url = new URL(request.url),
      mode = url.searchParams.get('mode') || '';
    if (!QUEUE_MODES.includes(mode) || !env.QUEUE) return reply(404, { error: 'Unknown room operation.' });
    const queueHeaders = new Headers(request.headers);
    queueHeaders.set('X-Queue-Mode', mode);
    queueHeaders.set('X-Build', url.searchParams.get('b') || '');
    return env.QUEUE.get(env.QUEUE.idFromName('queue-v1:' + mode)).fetch(
      new Request(request, { headers: queueHeaders })
    );
  }
  if (path.startsWith('/v2/draft/') && request.method === 'POST')
    return env.DRAFT.get(env.DRAFT.idFromName('draft-v1')).fetch(request);
  if (path.startsWith('/v2/collector/') && request.method === 'POST')
    return env.COLLECTOR.get(env.COLLECTOR.idFromName('collectors-v1')).fetch(request);
  if (path === '/v2/relay' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket')
    return env.ROOMS.get(env.ROOMS.idFromName('rooms-v1')).fetch(request);
  if (request.method !== 'POST' || !/^\/v2\/(create|join|list|started|poll|signal|leave|fallback|watch)$/.test(path))
    return reply(404, { error: 'Unknown room operation.' });
  return env.ROOMS.get(env.ROOMS.idFromName('rooms-v1')).fetch(request);
}
// Durable Object holding every Tag room (single object 'rooms-v1'). Storage: one row 'room:<CODE>' per room (JSON, written only
// when changed), plus the flag 'rooms-migrated'. Old versions kept all rooms in one 'rooms' row; the migration below moves them. All
// row names are live data and must stay.
export class RoomRegistry {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.tail = Promise.resolve();
    ctx.blockConcurrencyWhile(async () => {
      // Migrate atomically so deleted rooms cannot reappear from the old snapshot.
      if (!(await ctx.storage.get('rooms-migrated'))) {
        const legacy = (await ctx.storage.get('rooms')) || {};
        await ctx.storage.transaction(async tx => {
          for (const [code, room] of Object.entries(legacy)) await tx.put('room:' + code, room);
          await tx.put('rooms-migrated', true);
          await tx.delete('rooms');
        });
      }
      const rows = await ctx.storage.list({ prefix: 'room:' }),
        // The room code follows the 5-character 'room:' prefix.
        saved = Object.fromEntries([...rows].map(([key, room]) => [key.slice(5), room]));
      // Each room's last written JSON, so save() writes only rooms that changed.
      let previous = new Map(Object.entries(saved).map(([code, room]) => [code, JSON.stringify(room)]));
      this.registry = new Registry({
        saved,
        save: async data => {
          const next = new Map(Object.entries(data).map(([code, room]) => [code, JSON.stringify(room)]));
          const changed = [...next].filter(([code, json]) => previous.get(code) !== json),
            removed = [...previous.keys()].filter(code => !next.has(code));
          if (changed.length || removed.length)
            await ctx.storage.transaction(async tx => {
              for (const [code, json] of changed) await tx.put('room:' + code, JSON.parse(json));
              for (const code of removed) await tx.delete('room:' + code);
            });
          previous = next;
        },
        ice: () => this.ice(),
        presence: code => this.presence(code),
        seatOnline: (code, seat) => this.seatOnline(code, seat)
      });
    });
  }
  // Whether anyone is connected to a Tag room's hub (Registry.pruneEmpty deletes rooms empty for 10 minutes).
  async presence(code) {
    const response = await this.env.TAG_HUB.get(this.env.TAG_HUB.idFromName(code)).fetch(
      new Request('https://hub/presence', { method: 'POST' })
    );
    if (!response.ok) return true;
    return !!(await response.json()).occupied;
  }
  // Whether a seat's player is connected to the room hub (Registry join: a lobby seat nobody holds can be taken over).
  async seatOnline(code, seat) {
    const response = await this.env.TAG_HUB.get(this.env.TAG_HUB.idFromName(code)).fetch(
      new Request('https://hub/seat', { method: 'POST', body: JSON.stringify({ seat }) })
    );
    if (!response.ok) return true;
    return !!(await response.json()).online;
  }
  // ICE servers for WebRTC signaling: Cloudflare TURN credentials (valid 24 h) when TURN_KEY_ID and TURN_KEY_API_TOKEN secrets are set,
  // otherwise only the free Cloudflare STUN server.
  async ice() {
    if (!this.env.TURN_KEY_ID || !this.env.TURN_KEY_API_TOKEN) {
      return [{ urls: 'stun:stun.cloudflare.com:3478' }];
    }
    const response = await fetch(
      'https://rtc.live.cloudflare.com/v1/turn/keys/' +
        encodeURIComponent(this.env.TURN_KEY_ID) +
        '/credentials/generate-ice-servers',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + this.env.TURN_KEY_API_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: TURN_TTL_SECONDS }),
        signal: AbortSignal.timeout(TURN_TIMEOUT)
      }
    );
    if (!response.ok) throw Error('Relay service is temporarily unavailable. Try again.');
    const data = await response.json();
    if (!Array.isArray(data.iceServers)) throw Error('Relay configuration is unavailable.');
    return data.iceServers;
  }
  async fetch(request) {
    try {
      // Only adminRoute (admin.mjs) builds this path, after checking the admin token.
      if (new URL(request.url).pathname === '/v3/admin') {
        const { code, action } = await request.json(),
          room = this.registry.rooms.get(code);
        if (!room || Date.now() - room.touched >= ROOM_LIFETIME)
          return reply(404, { error: 'No Tag room with that code.' });
        const hub = await this.env.TAG_HUB.get(this.env.TAG_HUB.idFromName(code)).fetch(
          new Request('https://hub/admin', { method: 'POST', body: JSON.stringify(action) })
        );
        return reply(hub.status, {
          mode: 'tag',
          seats: [true, !!room.tokens[1]],
          started: !!room.started,
          ...(await hub.json())
        });
      }
      // Tag room hub socket. The browser WebSocket API cannot set headers, so the client packs room code, seat token and spectator key into the
      // Sec-WebSocket-Protocol list as "room.<CODE>", "auth.<seat token>", "watch.<watch key>". The token is checked here (against room.tokens), and the
      // seat number is passed on to the hub in the X-Seat header; the hub trusts it because client-sent X-Seat/X-Watch/X-Room are deleted first. Rooms
      // untouched for 24 h (ROOM_LIFETIME) are treated as gone (403). Each slice drops its prefix ('room.', 'auth.', 'watch.').
      if (new URL(request.url).pathname === '/v3/hub') {
        const parts = (request.headers.get('Sec-WebSocket-Protocol') || '').split(',').map(part => part.trim());
        const code = parts.find(part => part.startsWith('room.'))?.slice(5),
          token = parts.find(part => part.startsWith('auth.'))?.slice(5),
          watch = parts.find(part => part.startsWith('watch.'))?.slice(6);
        const room = this.registry.rooms.get(code),
          headers = new Headers(request.headers);
        headers.delete('X-Seat');
        headers.delete('X-Watch');
        headers.delete('X-Room');
        // A spectator holds the room's watch key (registry.mjs watchTicket), never a seat token, and does not keep the room alive.
        if (watch && !token) {
          if (!room?.watch || watch !== room.watch || Date.now() - room.touched >= ROOM_LIFETIME)
            return reply(403, { error: 'Invalid hub session.' });
          headers.set('X-Watch', '1');
          return this.env.TAG_HUB.get(this.env.TAG_HUB.idFromName(code)).fetch(new Request(request, { headers }));
        }
        const seat = room?.tokens.indexOf(token);
        if (!token || !room || seat < 0 || Date.now() - room.touched >= ROOM_LIFETIME)
          return reply(403, { error: 'Invalid hub session.' });
        room.touched = Date.now();
        headers.set('X-Seat', String(seat));
        // Discord Dec 10: the host's socket names its room so the hub can report the host leaving (registry hostAway).
        if (seat === 0) {
          headers.set('X-Room', code);
          room.hostSeen = Date.now();
          if (room.hostAway) {
            const job = this.tail.then(() => this.registry.hostBack(code));
            this.tail = job.catch(() => {});
            await job.catch(() => {});
          }
        }
        return this.env.TAG_HUB.get(this.env.TAG_HUB.idFromName(code)).fetch(new Request(request, { headers }));
      }
      // Only a Tag room hub sends this (hub.mjs webSocketClose): route() never forwards /host-away from outside.
      if (new URL(request.url).pathname === '/host-away') {
        const { code, at } = await request.json();
        const job = this.tail.then(() => this.registry.hostAway(code, at));
        this.tail = job.catch(() => {});
        await job;
        return reply(200, { ok: true });
      }
      // Relay socket: same subprotocol trick plus "gen.<n>", the room generation, so a stale connection from before a room restart is refused. The seat
      // goes to GameRelay in X-Relay-Seat. One relay object per room generation (name code:generation).
      if (new URL(request.url).pathname.endsWith('/relay')) {
        const parts = (request.headers.get('Sec-WebSocket-Protocol') || '').split(',').map(part => part.trim());
        const code = parts.find(part => part.startsWith('room.'))?.slice(5),
          token = parts.find(part => part.startsWith('auth.'))?.slice(5),
          generation = Number(parts.find(part => part.startsWith('gen.'))?.slice(4));
        const room = this.registry.rooms.get(code),
          seat = room?.tokens.indexOf(token);
        if (
          !token ||
          !room ||
          seat < 0 ||
          !room.relay ||
          generation !== room.generation ||
          Date.now() - room.touched >= ROOM_LIFETIME
        )
          return reply(403, { error: 'Invalid relay session.' });
        return this.env.RELAY.get(this.env.RELAY.idFromName(code + ':' + generation)).fetch(
          new Request(request, { headers: { ...Object.fromEntries(request.headers), 'X-Relay-Seat': String(seat) } })
        );
      }
      // Plain POST actions: body must be a JSON object of at most 64 KiB (checked by header and again while reading). The last path segment is the
      // action name (create, join, ...), the Authorization bearer is the seat token, and the address comes from Cloudflare for per-address limits.
      // Requests run one after another through this.tail so room changes never interleave. Errors answer 400 {error}.
      if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) throw Error('Request too large.');
      const reader = request.body?.getReader();
      if (!reader) throw Error('Empty request.');
      let size = 0;
      const chunks = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_BODY_BYTES) {
          await reader.cancel();
          throw Error('Request too large.');
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      const body = JSON.parse(new TextDecoder().decode(bytes));
      if (!body || Array.isArray(body) || typeof body !== 'object') throw Error('Invalid request.');
      const action = new URL(request.url).pathname.split('/').at(-1),
        auth = (request.headers.get('Authorization') || '').replace(/^Bearer /, ''),
        address = request.headers.get('CF-Connecting-IP') || 'local';
      const place = request.headers.get('X-Place') || '',
        job = this.tail.then(() => this.registry.request(action, body, auth, address, place));
      this.tail = job.catch(() => {});
      const result = await job;
      if (action === 'create' || action === 'join') {
        result.relayAvailable = true;
        result.relay = !!this.registry.rooms.get(result.code)?.relay;
      }
      return reply(200, result);
    } catch (error) {
      return reply(400, { error: error instanceof SyntaxError ? 'Invalid request.' : error.message });
    }
  }
}

// Only authenticated room peers reach this object. Game traffic is transient.
export class GameRelay {
  constructor(ctx) {
    this.ctx = ctx;
  }
  async fetch(request) {
    const seat = request.headers.get('X-Relay-Seat');
    if (!['0', '1'].includes(seat)) return reply(403, { error: 'Invalid seat.' });
    // A reconnect of the same seat replaces the old socket; mark it first so its close does not tear down the peer.
    for (const old of this.ctx.getWebSockets('seat' + seat)) {
      old.serializeAttachment({ ...old.deserializeAttachment(), replaced: true });
      old.close(CLOSE_REPLACED, 'Replaced connection');
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, ['seat' + seat]);
    server.serializeAttachment({ seat });
    const peers = this.ctx
      .getWebSockets()
      .filter(peer => !peer.deserializeAttachment()?.replaced && peer.readyState === 1);
    // Both seats connected: tell them (once) that the relay is ready.
    if (peers.length === 2) for (const peer of peers) peer.send(JSON.stringify({ relay: 'ready' }));
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'shadowrun' } });
  }
  // Relays each text packet (max 1 MiB, else close 1009) to the other seat; if the other seat is gone, closes with 4002. Close code 4001
  // means this socket was replaced by a newer connection of the same seat (the client must not reconnect), 4002 means the peer left.
  webSocketMessage(ws, message) {
    if (ws.deserializeAttachment()?.replaced) return;
    if (typeof message !== 'string' || message.length > MAX_PACKET) {
      ws.close(1009, 'Packet too large');
      return;
    }
    const { seat } = ws.deserializeAttachment();
    const peers = this.ctx
      .getWebSockets('seat' + (1 - Number(seat)))
      .filter(peer => !peer.deserializeAttachment()?.replaced && peer.readyState === 1);
    if (!peers.length) {
      ws.close(CLOSE_PEER_LEFT, 'Peer disconnected');
      return;
    }
    for (const peer of peers)
      try {
        peer.send(message);
      } catch {
        ws.close(CLOSE_PEER_LEFT, 'Peer disconnected');
      }
  }
  webSocketClose(ws, code, reason) {
    if (ws.deserializeAttachment()?.replaced) return;
    try {
      ws.close(1000, 'Connection closed');
    } catch {}
    for (const peer of this.ctx.getWebSockets())
      if (peer !== ws && !peer.deserializeAttachment()?.replaced)
        try {
          peer.close(CLOSE_PEER_LEFT, 'Peer disconnected');
        } catch {}
  }
  webSocketError(ws) {
    ws.close(1011, 'Relay connection error');
  }
}
