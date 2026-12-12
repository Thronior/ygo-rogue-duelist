// Replay collection Worker: players' duel replays (gzip JSON, format 'ygo-replay', client android/web/replays.js) are uploaded here so the maintainer can
// review CPU play and behaviour flags (tools read them through the export route). Replays are stored by content hash in 256 Durable Object buckets
// (ReplayBucket, namespace REPLAYS, object name = first two hex characters of the SHA-256 id; bytes go to the REPLAY_FILES R2 bucket when bound).
// Routes:
//   GET  /health                         {ok:true}, no checks.
//   POST /v1/replays                     one gzip replay as the raw body (under 100 kB, else 413); answer {ok, id, duplicate?}; 400 with a short reason when invalid.
//   POST /v1/replays/batch               {replays:[base64 gzip, ...]} 1-10 per bundle, bundle up to 280 kB; answer {results:[{status, ok, id}|{ok:false, error}]}.
//   GET  /v1/replays[?bucket=xx&cursor=]   listing, GET /v1/replays/<id> one replay, GET /v1/replays/export?after=<ms> every replay received after that time as
//                                        frames (see exportReplays). All GETs need "Authorization: Bearer <REPLAY_ADMIN_TOKEN>" (401 otherwise).
// Uploads need an official signed build, 60 requests per address per minute (429) and the daily ceiling (503); the admin token skips those checks.
// Storage (live data, names must stay): bucket key = the 64-hex replay id, value {meta:{build, steps, ended}, received (ms), bytes | object (R2 key), size}.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store'
};
const reply = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
// Storage outages must return CORS-readable errors; reports stay in the client outbox.
// Calls a bucket and turns a storage failure (daily row allowance used up, or any error) into a readable 503, so the client keeps the report and retries later.
export async function storageRequest(bucket, request) {
  try {
    return await bucket.fetch(request);
  } catch (error) {
    const quota = /Exceeded allowed rows (written|read)/i.test(String(error?.message || error));
    return reply(
      {
        error: quota
          ? 'Report service reached its daily storage allowance. Your report is saved on this device; retry after 00:00 UTC.'
          : 'Report storage is temporarily unavailable. Your report is saved on this device; please retry later.'
      },
      503
    );
  }
}
// Late-loop runs carry 150+ relics: their duel script (start[8]) alone gzips to about 20 kB, so the old 20 kB ceiling
// refused every behaviour flag from those runs (Nori, Discord 2026-11-20). Every relic in the game at once is ~290k
// characters / ~38 kB gzipped. Keep in step with MAX_REPLAY_BYTES in android/web/replays.js. Uploads still write one row.
export const MAX_REPLAY_BYTES = 100000,
  MAX_SCRIPT_CHARS = 1000000,
  TOO_LARGE = 'Replay must be below 100 kB.';
const MAX_ENCODED = Math.ceil(MAX_REPLAY_BYTES / 3) * 4;
// Smallest upload that can be a gzip replay (bytes); a shorter one gets the TOO_LARGE answer too.
const MIN_REPLAY_BYTES = 20;
// Most characters a replay may gunzip to.
const MAX_EXPANDED_CHARS = 2000000;
// Most responses in one replay, most cards in one deck, and the highest card code (0x7fffffff, the largest int32).
const MAX_RESPONSES = 25000;
const MAX_DECK_CARDS = 200;
const MAX_CARD_CODE = 2147483647;
// Index of the duel script text and of the optional rules value in start[], and the Master Rule a replay may ask for.
const SCRIPT_INDEX = 8;
const RULES_INDEX = 11;
const MASTER_RULE_2 = 2;
// Largest batch body (bytes), most replays per batch, and how many replays of a batch are stored at once.
const MAX_BATCH_BYTES = 280000;
const MAX_BATCH_REPLAYS = 10;
const BATCH_WORKERS = 2;
// Rows per storage page in a bucket's listing and export.
const BUCKET_PAGE = 100;
// Bytes of an export frame's big-endian header length.
const FRAME_LENGTH_BYTES = 4;
// Checks a compressed replay (gunzips it, at most 2,000,000 characters) and returns {build, steps, ended}; throws Error with one of the short messages the upload
// routes pass back to the client. start[] holds the duel setup: decks at 0, 1, 6, 7, the duel script text at 8, and an optional rules value (null or 2) at 11.
export async function validate(bytes) {
  if (bytes.byteLength >= MAX_REPLAY_BYTES || bytes.byteLength < MIN_REPLAY_BYTES) throw Error(TOO_LARGE);
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  let length = 0,
    chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > MAX_EXPANDED_CHARS) throw Error('Replay expands beyond the limit.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const text = await new Blob(chunks).text(),
    replay = JSON.parse(text);
  if (
    replay.format !== 'ygo-replay' ||
    replay.version !== 1 ||
    replay.core !== 'ocgcore-wasm-0.1.2' ||
    !Array.isArray(replay.start) ||
    ![11, 12].includes(replay.start.length) ||
    !Array.isArray(replay.responses) ||
    replay.responses.length > MAX_RESPONSES ||
    typeof replay.start[SCRIPT_INDEX] !== 'string' ||
    replay.start[SCRIPT_INDEX].length > MAX_SCRIPT_CHARS ||
    typeof replay.ended !== 'boolean'
  )
    throw Error('Invalid replay.');
  if (replay.start.length === 12 && replay.start[RULES_INDEX] !== null && replay.start[RULES_INDEX] !== MASTER_RULE_2)
    throw Error('Invalid duel rules.');
  for (const deck of [replay.start[0], replay.start[1], replay.start[6], replay.start[7]])
    if (
      !Array.isArray(deck) ||
      deck.length > MAX_DECK_CARDS ||
      deck.some(code => !Number.isInteger(code) || code < 1 || code > MAX_CARD_CODE)
    )
      throw Error('Invalid deck.');
  return { build: String(replay.build).slice(0, 32), steps: replay.responses.length, ended: replay.ended };
}
// Reads a request body, failing once it exceeds `limit` bytes.
async function readLimited(request, limit) {
  const reader = request.body?.getReader();
  if (!reader) throw Error('Missing upload body.');
  let size = 0,
    chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw Error('Upload body is too large.');
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
// Validates one replay, then stores it in the bucket picked by the first two hex characters of its SHA-256 (the same replay twice is a duplicate).
async function storeValidated(bytes, env) {
  const meta = await validate(bytes),
    id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte =>
      byte.toString(16).padStart(2, '0')
    ).join('');
  const bucket = env.REPLAYS.get(env.REPLAYS.idFromName(id.slice(0, 2)));
  const response = await storageRequest(
    bucket,
    new Request('https://bucket/' + id, {
      method: 'POST',
      headers: { 'X-Replay-Meta': JSON.stringify(meta) },
      body: bytes
    })
  );
  return { status: response.status, ...(await response.json()) };
}
// The bundle body stays capped at 280 kB: clients split bundles by size (replayBundles), so a large replay travels alone.
export async function uploadBatch(request, env) {
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(await readLimited(request, MAX_BATCH_BYTES)));
  } catch {
    return reply({ error: 'Invalid or oversized replay bundle.' }, 400);
  }
  if (!Array.isArray(body?.replays) || !body.replays.length || body.replays.length > MAX_BATCH_REPLAYS)
    return reply({ error: 'Bundles must contain 1 to 10 replays.' }, 400);
  const results = new Array(body.replays.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: BATCH_WORKERS }, async () => {
      for (;;) {
        const index = next++;
        if (index >= results.length) return;
        try {
          const encoded = body.replays[index];
          if (typeof encoded !== 'string' || encoded.length > MAX_ENCODED || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))
            throw Error('Invalid replay encoding.');
          const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
          results[index] = await storeValidated(bytes, env);
        } catch (error) {
          results[index] = {
            ok: false,
            status: 400,
            error: [
              TOO_LARGE,
              'Replay expands beyond the limit.',
              'Invalid replay.',
              'Invalid duel rules.',
              'Invalid deck.',
              'Invalid replay encoding.'
            ].includes(error.message)
              ? error.message
              : 'Invalid compressed replay.'
          };
        }
      }
    })
  );
  return reply({ results });
}
// One admin request returns every replay received after `after` (ms). Each bucket answers once with
// ready-made frames that are piped through untouched, so the Worker spends almost no CPU.
// Frame: 4-byte big-endian header length, UTF-8 JSON header, then header.bytes raw replay bytes.
// The last frame is {end:true,count,failed} with no body; a missing trailer means the stream broke.
// EXPORT_BUCKETS = number of buckets (00..ff); EXPORT_WINDOW = how many are asked at once.
export const EXPORT_BUCKETS = 256,
  EXPORT_WINDOW = 8;
// Builds one export frame (layout in the comment above).
export function frame(header, body) {
  const headerBytes = new TextEncoder().encode(JSON.stringify(body ? { ...header, bytes: body.byteLength } : header)),
    out = new Uint8Array(FRAME_LENGTH_BYTES + headerBytes.length + (body?.byteLength || 0));
  new DataView(out.buffer).setUint32(0, headerBytes.length);
  out.set(headerBytes, FRAME_LENGTH_BYTES);
  if (body) out.set(new Uint8Array(body), FRAME_LENGTH_BYTES + headerBytes.length);
  return out;
}
// Streams the whole export; buckets that fail are listed in the final frame's `failed`.
export function exportReplays(env, after, ctx) {
  const { readable, writable } = new TransformStream(),
    failed = [];
  let count = 0;
  // Asks bucket number `index` (two hex characters) for its export; a failed call gives response = null.
  const call = index => {
    const name = index.toString(16).padStart(2, '0');
    return Promise.resolve()
      .then(() =>
        env.REPLAYS.get(env.REPLAYS.idFromName(name)).fetch(new Request('https://bucket/?export=1&after=' + after))
      )
      .catch(() => null)
      .then(response => ({ b: name, r: response }));
  };
  const pending = [];
  for (let index = 0; index < Math.min(EXPORT_WINDOW, EXPORT_BUCKETS); index++) pending.push(call(index));
  // Copies the buckets' frames into the stream in bucket order while the next calls are already running.
  const pump = (async () => {
    for (let index = 0; index < EXPORT_BUCKETS; index++) {
      const { b: name, r: response } = await pending[index];
      if (pending.length < EXPORT_BUCKETS) pending.push(call(pending.length));
      if (!response?.ok || !response.body) {
        failed.push(name);
        await response?.body?.cancel().catch(() => {});
        continue;
      }
      // A body that breaks part-way aborts the whole stream: the client then sees no trailer and stops.
      try {
        await response.body.pipeTo(writable, { preventClose: true });
      } catch {
        return;
      }
      count += Number(response.headers.get('X-Replay-Count')) || 0;
    }
    const writer = writable.getWriter();
    await writer.write(frame({ end: true, count, failed }));
    await writer.close();
  })().catch(() => {});
  ctx?.waitUntil?.(pump);
  return new Response(readable, {
    headers: { ...cors, 'Content-Type': 'application/octet-stream', 'X-Replay-Format': 'ygr-frames-1' }
  });
}
// Official builds only, a per-address limit and a daily ceiling (user, 2026-11-24: no stranger may run up the bill).
// The maintainer's export proves itself with REPLAY_ADMIN_TOKEN. See ../shared/official-build.mjs and ../cloudflare/meter.mjs.
import { officialBuild, rateLimited, UNOFFICIAL, TOO_MANY } from '../shared/official-build.mjs';
import { overCap } from '../cloudflare/meter.mjs';
export { RequestMeter } from '../cloudflare/meter.mjs';
// Upload requests per address per minute (rateLimited in shared/official-build.mjs).
const RATE_LIMIT = 60;
// Router for the routes listed at the top.
export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (url.pathname === '/health') return reply({ ok: true });
    const admin =
      !!env.REPLAY_ADMIN_TOKEN && request.headers.get('Authorization') === 'Bearer ' + env.REPLAY_ADMIN_TOKEN;
    if (!admin) {
      if (overCap(env, ctx))
        return reply({ error: "The online servers have reached today's usage limit.", serverLimit: true }, 503);
      if (rateLimited(request, RATE_LIMIT)) return reply(TOO_MANY.body, TOO_MANY.status);
      if (!(await officialBuild(request, env))) return reply(UNOFFICIAL.body, UNOFFICIAL.status);
    }
    if (request.method === 'POST' && url.pathname === '/v1/replays/batch') return uploadBatch(request, env);
    if (request.method === 'POST' && url.pathname === '/v1/replays') {
      if (Number(request.headers.get('content-length')) >= MAX_REPLAY_BYTES)
        return reply({ error: 'Replay too large' }, 413);
      try {
        const reader = request.body.getReader();
        let size = 0,
          chunks = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size >= MAX_REPLAY_BYTES) {
            await reader.cancel();
            return reply({ error: 'Replay too large' }, 413);
          }
          chunks.push(value);
        }
        const bytes = await new Blob(chunks).arrayBuffer(),
          meta = await validate(bytes),
          id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte =>
            byte.toString(16).padStart(2, '0')
          ).join('');
        const bucket = env.REPLAYS.get(env.REPLAYS.idFromName(id.slice(0, 2)));
        return storageRequest(
          bucket,
          new Request('https://bucket/' + id, {
            method: 'POST',
            headers: { 'X-Replay-Meta': JSON.stringify(meta) },
            body: bytes
          })
        );
      } catch (error) {
        return reply(
          {
            error: [
              TOO_LARGE,
              'Replay expands beyond the limit.',
              'Invalid replay.',
              'Invalid duel rules.',
              'Invalid deck.'
            ].includes(error.message)
              ? error.message
              : 'Invalid compressed replay'
          },
          400
        );
      }
    }
    // Replay downloads and listings are private to the game's maintainer.
    if (request.method === 'GET' && url.pathname.startsWith('/v1/replays')) {
      if (!env.REPLAY_ADMIN_TOKEN || request.headers.get('Authorization') !== 'Bearer ' + env.REPLAY_ADMIN_TOKEN)
        return reply({ error: 'Unauthorized' }, 401);
      if (url.pathname === '/v1/replays/export') {
        const after = Number(url.searchParams.get('after') || 0);
        if (!Number.isSafeInteger(after) || after < 0) return reply({ error: 'Invalid after' }, 400);
        return exportReplays(env, after, ctx);
      }
      const id = url.pathname.split('/')[3],
        bucket = id?.slice(0, 2) || url.searchParams.get('bucket');
      if (!/^[a-f0-9]{2}$/.test(bucket || '') || (id && !/^[a-f0-9]{64}$/.test(id)))
        return reply({ error: 'Invalid identifier' }, 400);
      return storageRequest(
        env.REPLAYS.get(env.REPLAYS.idFromName(bucket)),
        new Request(
          'https://bucket/' + (id || '') + '?cursor=' + encodeURIComponent(url.searchParams.get('cursor') || '')
        )
      );
    }
    return reply({ error: 'Not found' }, 404);
  }
};
// One of 256 Durable Objects. Requests: POST /<id> with header X-Replay-Meta (store), GET /<id> (download), GET / (list, 100 per page, cursor), GET /?export=1&after= (frames).
export class ReplayBucket {
  constructor(ctx, env = {}) {
    this.ctx = ctx;
    this.objects = env.REPLAY_FILES;
    this.tail = Promise.resolve();
  }
  // No time index on purpose: an index would add a storage write to every upload (the tighter daily allowance).
  // A bucket holds a few hundred replays, so scanning it costs only rows read, the cheapest allowance.
  async exportSince(after) {
    const storage = this.ctx.storage,
      parts = [];
    let size = 0,
      cursor = null;
    for (;;) {
      const rows = await storage.list({ limit: BUCKET_PAGE, ...(cursor ? { startAfter: cursor } : {}) });
      for (const [id, row] of rows) {
        if (!((Number(row?.received) || 0) > after)) continue;
        let bytes = row.bytes;
        if (!bytes && row.object) {
          const object = await this.objects?.get(row.object);
          bytes = object ? await new Response(object.body).arrayBuffer() : null;
        }
        if (!bytes) throw Error('Replay file temporarily unavailable');
        const framed = frame(
          { id, received: row.received, build: row.meta?.build, steps: row.meta?.steps, ended: row.meta?.ended },
          bytes
        );
        parts.push(framed);
        size += framed.length;
      }
      if (rows.size < BUCKET_PAGE) break;
      cursor = [...rows.keys()].at(-1);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const framed of parts) {
      out.set(framed, at);
      at += framed.length;
    }
    return new Response(out, {
      headers: { 'Content-Type': 'application/octet-stream', 'X-Replay-Count': String(parts.length) }
    });
  }
  // Requests to one bucket run one at a time behind this.tail.
  fetch(request) {
    const job = this.tail.then(() => this.handle(request));
    this.tail = job.catch(() => {});
    return job;
  }
  // Moves a replay's bytes to the R2 bucket and keeps only a pointer row (saves Durable Object storage).
  async archive(id, row) {
    if (!this.objects || !row.bytes) return row;
    await this.objects.put(id, row.bytes, { httpMetadata: { contentType: 'application/octet-stream' } });
    const next = { meta: row.meta, received: row.received, size: row.bytes.byteLength, object: id };
    await this.ctx.storage.put(id, next);
    return next;
  }
  // Store, download, list or export (see the class comment above).
  async handle(request) {
    const url = new URL(request.url),
      id = url.pathname.slice(1),
      storage = this.ctx.storage;
    if (request.method === 'GET' && !id && url.searchParams.get('export')) {
      try {
        return await this.exportSince(Number(url.searchParams.get('after')) || 0);
      } catch (error) {
        return reply({ error: String(error?.message || error) }, 503);
      }
    }
    if (request.method === 'POST') {
      const existing = await storage.get(id);
      if (existing) return reply({ ok: true, id, duplicate: true });
      const bytes = await request.arrayBuffer(),
        meta = JSON.parse(request.headers.get('X-Replay-Meta'));
      const row = { bytes, meta, received: Date.now() };
      if (this.objects) await this.archive(id, row);
      else await storage.put(id, row);
      return reply({ ok: true, id });
    }
    if (id) {
      let row = await storage.get(id);
      if (!row) return reply({ error: 'Not found' }, 404);
      // Legacy payloads remain readable; migrate only after a successful object upload.
      if (row.bytes && this.objects) row = await this.archive(id, row);
      const bytes = row.bytes || (await this.objects?.get(row.object))?.body;
      if (!bytes) return reply({ error: 'Replay file temporarily unavailable' }, 503);
      return new Response(bytes, {
        headers: {
          ...cors,
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${id}.ygr"`
        }
      });
    }
    const cursor = new URL(request.url).searchParams.get('cursor'),
      rows = await storage.list({ limit: BUCKET_PAGE, ...(cursor ? { startAfter: cursor } : {}) });
    return reply({
      replays: Array.from(rows, ([id, row]) => ({
        id,
        ...row.meta,
        received: row.received,
        bytes: row.size ?? row.bytes.byteLength
      })),
      cursor: rows.size === BUCKET_PAGE ? [...rows.keys()].at(-1) : null
    });
  }
}
