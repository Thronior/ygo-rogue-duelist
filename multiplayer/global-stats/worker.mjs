// Global statistics Worker (the "stats" Worker, separate from the rooms Worker). Clients (android/web: stats upload, Character/CPU Stats tabs, survey.js)
// send anonymous increments; the maintainer's tools read them. All requests need an official signed build (shared/official-build.mjs, 426 otherwise),
// are limited to 60 per address per minute (429) and count toward the daily request ceiling (meter.mjs, 503). Routes:
//   GET  /v2/stats        totals {runs, duels, wins, losses, seconds, firstTimePlayers, devices, results, resultsSince}
//   POST /v2/stats        one batch {batchId (UUID v4), expiresAt (ms, at most 7 days ahead), counts, results?, cpu?}; max 4096 bytes; 30 per address per minute.
//                         Retries of the same batchId are acknowledged without counting again. Old clients that post to /v1/stats get 426: they sent
//                         cumulative device totals, which must never be mixed with these increments.
//   GET  /v2/cpu-stats    [wins, losses] per opponent and tier; ?opponent=N or ?character=N narrows it.
//   POST /v1/survey, /v1/survey-50k, GET ...csv   survey answers (survey.mjs).
// All of it lives in one Durable Object, class GlobalStats, namespace STATS, object 'global-v1' (AGENTS.md: these names must never change).
// Storage keys: 'total', 'results', 'cpu:t0'..'cpu:t4', receipts 'rcpt:<slot>' (batch ids grouped by expiry, plus older 'batch:'/'expiry:' rows),
// and migration markers 'migration:aggregate-v2', 'migration:cpu-seed-v1', 'migration:cpu-foreign-v1' (each runs once; never re-add them).
const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store'
};
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });
// The counters a batch may carry (all non-negative integers); firstTimePlayers is at most 1 per batch.
export const fields = ['runs', 'duels', 'wins', 'losses', 'seconds', 'firstTimePlayers'];
// Results are "character:level:w|l" per finished run, or "r:relic:w|l" for each relic it ended with (2026-11-03).
// lifetime = how long a retry receipt is kept (7 days); RESULT = a character result key "character:challenge level:w|l" or a relic result "r:relic:w|l"; MAX_RESULT_KEYS caps the stored result rows.
const lifetime = 7 * 86400000,
  RESULT = /^(?:\d{1,3}:(?:-1|[0-6])|r:[a-z0-9_]{1,40}):[wl]$/,
  MAX_RESULT_KEYS = 2000;
// Key of an older per-batch expiry-index row (stored data, format must stay); only cleanup still reads them. The
// zero-padded time makes keys sort by expiry.
const expiryKey = (at, id) => 'expiry:' + String(at).padStart(16, '0') + ':' + id;
// Retry receipts (2026-11-11): rows written are the scarce daily allowance. Receipts are grouped by when they expire,
// ten minutes to a row, so a new batch writes one receipt row (was a receipt plus an expiry-index row, and two deletes
// later) and cleanup deletes one row per ten minutes. Older 'batch:' receipts are still honoured until they expire.
const SLOT = 600000,
  slotOf = at => Math.floor(at / SLOT),
  slotKey = slot => 'rcpt:' + String(slot).padStart(12, '0'),
  slotEnd = key => (Number(key.slice(5)) + 1) * SLOT;
// Uploads gathered in memory and written together (2026-11-12): one write of the totals (and receipts) per window
// instead of per upload. An instance restarting inside a window loses that window's not-yet-written increments
// (an undercount, never a double count).
// FLUSH = ms before waiting uploads are written; FLUSH_AT = number of waiting batches that triggers an early write.
const FLUSH = 30000,
  FLUSH_AT = 200;
// CPU Stats (user, 2026-11-24): each finished solo duel against a CPU, as "opponent:tier:character:w|l" from the
// player's side (w = the player won), in the batch's own "cpu" field. No player, run or device identity. Tiers: 0 the
// opening duel's starter deck, 1-3 the run tiers, 4 a later loop (Tier 4 decks and Ultimate Collector decks).
// Stored as one row per tier ('cpu:t0'..'cpu:t4', keys "opponent:character:w|l"), so a flush writes only the tiers it touched.
// CPU key in an upload: "opponent:tier:character:w|l"; MAX_CPU keys per batch; MAX_CPU_KEYS per stored tier row.
const CPU = /^(\d{1,3}):([0-4]):(\d{1,3}):([wl])$/,
  MAX_CPU = 16,
  MAX_CPU_KEYS = 12000,
  cpuRow = tier => 'cpu:t' + tier,
  CPU_TIERS = [0, 1, 2, 3, 4];
// The stored totals with every counter present (older rows lacked some; firstTimePlayers falls back to the old `devices` field).
function totals(value) {
  const t = value || { since: new Date().toISOString() };
  return { ...t, ...Object.fromEntries(fields.map(k => [k, t[k] ?? (k === 'firstTimePlayers' ? t.devices || 0 : 0)])) };
}
// Official builds only, a per-address limit and a daily ceiling (user, 2026-11-24). The STATS namespace, class and
// global-v1 object are unchanged (AGENTS.md aggregate migration rule). See ../shared/official-build.mjs.
import { officialBuild, rateLimited, UNOFFICIAL, TOO_MANY } from '../shared/official-build.mjs';
import { overCap } from '../cloudflare/meter.mjs';
export { RequestMeter } from '../cloudflare/meter.mjs';
// The 10K player survey: its own Durable Object and routes (survey.mjs).
import { adminAllowed, surveyFor } from './survey.mjs';
import cpuSeed from './cpu-seed.mjs';
import cpuForeign from './cpu-foreign.mjs';
export { SurveyAnswers } from './survey.mjs';
// Requests per address per minute for every route (rateLimited in shared/official-build.mjs).
const RATE_LIMIT = 60;
export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    // Each survey (10K, 50K) keeps its answers in its own object of the SURVEY namespace (survey.mjs SURVEYS).
    const path = new URL(request.url).pathname,
      survey = surveyFor(path);
    if (!survey && !['/v1/stats', '/v2/stats', '/v2/cpu-stats'].includes(path))
      return reply({ error: 'Not found' }, 404);
    // The CSV export is for the maintainer's tool only (tools/export_survey.mjs), so it skips the build check.
    if (survey && path.endsWith('.csv')) {
      if (!adminAllowed(request, env)) return reply({ error: 'Unauthorized' }, 401);
      return env.SURVEY.get(env.SURVEY.idFromName(survey.object)).fetch(request);
    }
    if (overCap(env, ctx))
      return reply({ error: "The online servers have reached today's usage limit.", serverLimit: true }, 503);
    if (rateLimited(request, RATE_LIMIT)) return reply(TOO_MANY.body, TOO_MANY.status);
    if (!(await officialBuild(request, env))) return reply(UNOFFICIAL.body, UNOFFICIAL.status);
    if (survey) return env.SURVEY.get(env.SURVEY.idFromName(survey.object)).fetch(request);
    return env.STATS.get(env.STATS.idFromName('global-v1')).fetch(request);
  }
};
export class GlobalStats {
  constructor(ctx, env, seed = cpuSeed, foreign = cpuForeign) {
    this.ctx = ctx;
    this.tail = Promise.resolve();
    // In memory only: rates = per-address POST counter {n, until} (30 a minute); pending = uploads waiting for the next
    // flush {counts, results, cpu, slots, ids, since}, or null.
    this.rates = new Map();
    this.pending = null;
    this.ready = ctx.blockConcurrencyWhile(() =>
      ctx.storage.transaction(async storage => {
        const rows = {};
        if (!(await storage.get('migration:aggregate-v2'))) {
          const previous = await storage.get('total'),
            total = totals(previous);
          Object.assign(rows, {
            'migration:aggregate-v2': {
              capturedAt: new Date().toISOString(),
              previous: previous || null,
              baseline: total
            },
            total
          });
        }
        // CPU Stats seed (user, 2026-11-24): duels from player-submitted replays before the tab existed (cpu-seed.mjs, made by
        // tools/cpu_stats_seed.mjs), added exactly once: the marker is written in the same transaction, so a restart or a
        // later deploy never adds it again. It only adds to the CPU rows; the totals and the aggregate baseline are untouched.
        if (seed?.cpu && !(await storage.get('migration:cpu-seed-v1'))) {
          let added = 0;
          for (const tier of CPU_TIERS) {
            const counts = seed.cpu['t' + tier];
            if (!counts) continue;
            const tally = (await storage.get(cpuRow(tier))) || {
              since: seed.from || new Date().toISOString(),
              counts: {}
            };
            if (seed.from && seed.from < tally.since) tally.since = seed.from;
            for (const [k, n] of Object.entries(counts)) {
              if (!/^\d{1,3}:\d{1,3}:[wl]$/.test(k) || !Number.isSafeInteger(n) || n < 1) continue;
              if (!(k in tally.counts) && Object.keys(tally.counts).length >= MAX_CPU_KEYS) continue;
              tally.counts[k] = (tally.counts[k] || 0) + n;
              added += n;
            }
            rows[cpuRow(tier)] = tally;
          }
          rows['migration:cpu-seed-v1'] = {
            addedAt: new Date().toISOString(),
            from: seed.from || null,
            to: seed.to || null,
            duels: added
          };
        }
        // Foreign CPU rows (user, 2026-12-08): duels a client with another roster sent before unsigned builds were refused
        // (UNSIGNED_UNTIL), under opponent numbers this game never fielded in that tier. Subtracted exactly once, never below
        // zero, with the marker in the same transaction. Only CPU rows change; totals and the aggregate baseline stay.
        if (foreign?.cpu && !(await storage.get('migration:cpu-foreign-v1'))) {
          let removed = 0;
          for (const tier of CPU_TIERS) {
            const counts = foreign.cpu['t' + tier];
            if (!counts) continue;
            const tally = rows[cpuRow(tier)] || (await storage.get(cpuRow(tier)));
            if (!tally?.counts) continue;
            for (const [k, n] of Object.entries(counts)) {
              const have = tally.counts[k];
              if (!Number.isSafeInteger(have) || !Number.isSafeInteger(n) || n < 1) continue;
              const cut = Math.min(have, n);
              removed += cut;
              if (have - cut > 0) tally.counts[k] = have - cut;
              else delete tally.counts[k];
            }
            rows[cpuRow(tier)] = tally;
          }
          rows['migration:cpu-foreign-v1'] = { removedAt: new Date().toISOString(), duels: removed };
        }
        if (Object.keys(rows).length) await storage.put(rows);
      })
    );
  }
  // All requests run one at a time behind this.tail, after the constructor's migrations (this.ready).
  async fetch(request) {
    const work = async () => {
      await this.ready;
      const url = new URL(request.url);
      if (url.pathname === '/v2/cpu-stats')
        return request.method === 'GET'
          ? this.cpuStats(url.searchParams.get('opponent'), url.searchParams.get('character'))
          : reply({ error: 'Method not allowed' }, 405);
      if (request.method === 'GET') {
        const t = totals(await this.ctx.storage.get('total')),
          r = await this.ctx.storage.get('results'),
          q = this.pending,
          counts = { ...(r?.counts || {}) };
        // Totals include uploads still waiting in memory, so the numbers are live.
        if (q) {
          for (const k of fields) t[k] += q.counts[k];
          for (const [k, n] of Object.entries(q.results)) counts[k] = (counts[k] || 0) + n;
        }
        return reply({
          ...t,
          devices: t.firstTimePlayers,
          results: counts,
          resultsSince: r?.since || (q && Object.keys(q.results).length ? new Date(q.since).toISOString() : null)
        });
      }
      if (request.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
      // Retire cumulative device uploads: old clients must not double-count v2 increments.
      if (new URL(request.url).pathname !== '/v2/stats') return reply({ error: 'Update required' }, 426);
      const now = Date.now(),
        ip = request.headers.get('CF-Connecting-IP') || 'local';
      for (const [k, v] of this.rates) if (v.until <= now) this.rates.delete(k);
      const rate = this.rates.get(ip) || { n: 0, until: now + 60000 };
      if (++rate.n > 30 || (!this.rates.has(ip) && this.rates.size >= 10000))
        return reply({ error: 'Retry later' }, 429);
      this.rates.set(ip, rate);
      const reader = request.body?.getReader();
      if (!reader) return reply({ error: 'Missing body' }, 400);
      let size = 0,
        raw = '';
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4096) {
          await reader.cancel();
          return reply({ error: 'Too large' }, 413);
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
      const data = JSON.parse(raw);
      if (
        !data ||
        Object.keys(data).some(k => !['batchId', 'expiresAt', 'counts', 'results', 'cpu'].includes(k)) ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.batchId || '')
      )
        throw Error('Invalid batch');
      if (!Number.isSafeInteger(data.expiresAt) || data.expiresAt <= now || data.expiresAt > now + lifetime + 60000)
        throw Error('Expired batch');
      if (
        !data.counts ||
        typeof data.counts !== 'object' ||
        Array.isArray(data.counts) ||
        Object.keys(data.counts).some(k => !fields.includes(k))
      )
        throw Error('Invalid counts');
      const counts = Object.fromEntries(fields.map(k => [k, data.counts[k] ?? 0]));
      if (
        fields.some(k => !Number.isSafeInteger(counts[k]) || counts[k] < 0 || counts[k] > 1e9) ||
        counts.firstTimePlayers > 1
      )
        throw Error('Invalid counts');
      // Character Stats: finished runs as "character:challenge level:w|l" increments. No run or device identity.
      const results = data.results ?? {};
      if (
        !results ||
        typeof results !== 'object' ||
        Array.isArray(results) ||
        Object.keys(results).length > 32 ||
        Object.entries(results).some(([k, n]) => !RESULT.test(k) || !Number.isSafeInteger(n) || n < 1 || n > 1000)
      )
        throw Error('Invalid results');
      const cpu = data.cpu ?? {};
      if (
        !cpu ||
        typeof cpu !== 'object' ||
        Array.isArray(cpu) ||
        Object.keys(cpu).length > MAX_CPU ||
        Object.entries(cpu).some(([k, n]) => !CPU.test(k) || !Number.isSafeInteger(n) || n < 1 || n > 1000)
      )
        throw Error('Invalid CPU results');
      if (!fields.some(k => counts[k]) && !Object.keys(results).length && !Object.keys(cpu).length)
        return reply({ accepted: true });
      const key = 'batch:' + data.batchId,
        slot = slotKey(slotOf(data.expiresAt)),
        id = data.batchId.replace(/-/g, '');
      // A retry is recognised from memory, from a written receipt slot, or from an older per-batch receipt.
      if (this.pending?.ids.has(id)) return reply({ accepted: true });
      const receipts = (await this.ctx.storage.get(slot)) || [];
      if (receipts.includes(id) || (await this.ctx.storage.get(key)) !== undefined) return reply({ accepted: true });
      const fresh = !this.pending,
        q = (this.pending ??= {
          counts: Object.fromEntries(fields.map(k => [k, 0])),
          results: {},
          cpu: {},
          slots: new Map(),
          ids: new Set(),
          since: now
        });
      for (const k of fields) {
        q.counts[k] += counts[k];
        if (!Number.isSafeInteger(q.counts[k])) throw Error('Counter overflow');
      }
      for (const [k, n] of Object.entries(results)) q.results[k] = (q.results[k] || 0) + n;
      for (const [k, n] of Object.entries(cpu)) q.cpu[k] = (q.cpu[k] || 0) + n;
      // A receipt is only the random batch id in its expiry slot, never a per-device identity or activity history.
      q.ids.add(id);
      if (!q.slots.has(slot)) q.slots.set(slot, []);
      q.slots.get(slot).push(id);
      if (q.ids.size >= FLUSH_AT) await this.flush();
      else if (fresh) {
        const alarm = await this.ctx.storage.getAlarm();
        if (!alarm || alarm > now + FLUSH) await this.ctx.storage.setAlarm(now + FLUSH);
      }
      return reply({ accepted: true });
    };
    const task = this.tail.then(work);
    this.tail = task.catch(() => {});
    try {
      return await task;
    } catch {
      return reply({ error: 'Invalid stats request' }, 400);
    }
  }
  // Writes the waiting uploads: totals, results and receipt slots, in one transaction.
  async flush() {
    const q = this.pending;
    if (!q) return;
    await this.ctx.storage.transaction(async storage => {
      const total = totals(await storage.get('total'));
      for (const k of fields) {
        total[k] += q.counts[k];
        if (!Number.isSafeInteger(total[k])) throw Error('Counter overflow');
      }
      const rows = { total };
      // Tracking starts with the first recorded result; that date is shown as "since".
      if (Object.keys(q.results).length) {
        const tally = (await storage.get('results')) || { since: new Date(q.since).toISOString(), counts: {} };
        for (const [k, n] of Object.entries(q.results)) {
          if (!(k in tally.counts) && Object.keys(tally.counts).length >= MAX_RESULT_KEYS) continue;
          tally.counts[k] = (tally.counts[k] || 0) + n;
          if (!Number.isSafeInteger(tally.counts[k])) throw Error('Counter overflow');
        }
        rows.results = tally;
      }
      // CPU results: only the tier rows this window touched are read and written.
      const byTier = new Map();
      for (const [k, n] of Object.entries(q.cpu || {})) {
        const [, opponent, tier, character, outcome] = CPU.exec(k);
        if (!byTier.has(tier)) byTier.set(tier, []);
        byTier.get(tier).push([opponent + ':' + character + ':' + outcome, n]);
      }
      for (const [tier, list] of byTier) {
        const row = cpuRow(tier),
          tally = (await storage.get(row)) || { since: new Date(q.since).toISOString(), counts: {} };
        for (const [k, n] of list) {
          if (!(k in tally.counts) && Object.keys(tally.counts).length >= MAX_CPU_KEYS) continue;
          tally.counts[k] = (tally.counts[k] || 0) + n;
          if (!Number.isSafeInteger(tally.counts[k])) throw Error('Counter overflow');
        }
        rows[row] = tally;
      }
      for (const [slot, ids] of q.slots) {
        const receipts = (await storage.get(slot)) || [];
        for (const id of ids) if (!receipts.includes(id)) receipts.push(id);
        rows[slot] = receipts;
      }
      await storage.put(rows);
    });
    if (this.pending === q) this.pending = null;
  }
  // GET /v2/cpu-stats: [player wins, player losses] per opponent in each tier ("tiers":{"1":{"12":[w,l]}}), or with
  // ?opponent=N that opponent's record per player character ("tiers":{"1":{"5":[w,l]}}), or with ?character=N that
  // player character's record per opponent ("tiers":{"1":{"12":[w,l]}}, for Character Stats). Waiting uploads are included.
  async cpuStats(param, characterParam = null) {
    const id = v => (v === null ? null : /^\d{1,3}$/.test(v) ? Number(v) : NaN),
      opponent = id(param),
      character = id(characterParam);
    if (Number.isNaN(opponent) || Number.isNaN(character) || (opponent !== null && character !== null))
      return reply({ error: 'Invalid opponent' }, 400);
    const rows = await Promise.all(CPU_TIERS.map(t => this.ctx.storage.get(cpuRow(t)))),
      q = this.pending,
      tiers = {};
    let since = null;
    // Adds one stored or waiting "opponent:character:w|l" count to the answer if it matches the filter.
    const add = (tier, key, n) => {
      const [o, c, outcome] = key.split(':');
      if ((opponent !== null && Number(o) !== opponent) || (character !== null && Number(c) !== character)) return;
      const group = (tiers[tier] ||= {}),
        id = opponent === null ? o : c,
        cell = (group[id] ||= [0, 0]);
      cell[outcome === 'w' ? 0 : 1] += Number(n) || 0;
    };
    CPU_TIERS.forEach((t, i) => {
      const row = rows[i];
      if (!row) return;
      if (!since || row.since < since) since = row.since;
      for (const [k, n] of Object.entries(row.counts || {})) add(t, k, n);
    });
    if (q)
      for (const [k, n] of Object.entries(q.cpu || {})) {
        const [, o, t, c, outcome] = CPU.exec(k);
        add(Number(t), o + ':' + c + ':' + outcome, n);
        const at = new Date(q.since).toISOString();
        if (!since || at < since) since = at;
      }
    return reply({
      since,
      ...(opponent === null ? {} : { opponent }),
      ...(character === null ? {} : { character }),
      tiers
    });
  }
  // Alarm: writes waiting uploads, then deletes expired receipts in small batches and schedules the next cleanup.
  async alarm() {
    await this.ready;
    const flushed = this.tail.then(() => this.flush());
    this.tail = flushed.catch(() => {});
    await flushed;
    // Ordered expiry index: never scan the live seven-day receipt population.
    // Each alarm handles at most 512 receipts, then yields before continuing.
    const storage = this.ctx.storage,
      now = Date.now(),
      end = expiryKey(now, '~');
    // Receipt slots that have fully expired: one row each.
    const slots = [...(await storage.list({ prefix: 'rcpt:', end: slotKey(slotOf(now)), limit: 128 })).keys()];
    if (slots.length) await storage.delete(slots);
    for (let page = 0; page < 4; page++) {
      const rows = await storage.list({ prefix: 'expiry:', end, limit: 128 });
      if (!rows.size) break;
      const keys = [...rows].flatMap(([index, receipt]) => [index, receipt]);
      for (let i = 0; i < keys.length; i += 128) await storage.delete(keys.slice(i, i + 128));
      if (rows.size < 128) break;
    }
    const next = await storage.list({ prefix: 'expiry:', limit: 1 }),
      nextSlot = await storage.list({ prefix: 'rcpt:', limit: 1 });
    const at = Math.min(
      next.size ? Number([...next.keys()][0].split(':')[1]) : Infinity,
      nextSlot.size ? slotEnd([...nextSlot.keys()][0]) : Infinity
    );
    const soon = this.pending ? now + FLUSH : Infinity;
    if (Math.min(at, soon) < Infinity) await storage.setAlarm(Math.min(Math.max(now + 60000, at), soon));
  }
}
