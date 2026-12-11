// Cross-device progress link: ProgressRegistry Durable Object behind POST /progress/{create,join,sync} (worker.mjs routes to the single object
// 'progress-v1'). The game (android/web/device-sync.js, linked devices) merges unlocks between a player's devices.
//   create {group?, token?, progress}  makes a link group (or, with group+token, refreshes its code) and returns {group, token, progress, code, expires}.
//                                      The 8-character code (alphabet without I, O, 0, 1) is shown to the player and lasts 24 h.
//   join   {code, progress}            the second device enters the code; returns {group, token, progress} (the merged progress) and uses up the code.
//   sync   {group, token, progress}    merges and returns {progress}.
// The body is JSON sent as text/plain (a simple CORS request with no preflight). Auth: the token is a secret handed out at create/join and checked here against the group row (error 'Invalid device link'). All failures are 400
// {error}. Limits: 30 requests per address per minute, bodies up to 16 KiB. Merging only ever adds (union, highest level), so nothing is lost.
// Storage keys (live data, names must stay): 'group:<uuid>' = {token, progress, code?}, 'code:<CODE>' = {group, expires}; an alarm deletes expired codes.
const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });
// How long a link code can be entered (ms).
export const LINK_CODE_LIFETIME = 24 * 60 * 60 * 1000;
// shadow_betting_unlocked (2026-11-30): progress_sync.py has sent it since v0.2.49, but linked devices never received it.
// Unlock flags that travel between linked devices (the sender is progress_sync.py in the game logic); unknown flags are dropped.
const flags = [
  'gallery_unlocked',
  'relicless_unlocked',
  'cpu_viewer_unlocked',
  'shadow_betting_unlocked',
  'sleeves_all'
];
// Achievements: duelist unlocks (character:N) and card sleeves (sleeve:<id>, data/card-sleeves.json; user, 2026-11-14).
const ACHIEVEMENT = /^(?:character:(?:[0-9]|[12][0-9]|3[0-8])|sleeve:[a-z0-9-]{1,60})$/;
// Challenge levels run 0-6 (challenge_levels.py); dropping 6 hid Level 6 clears on linked devices.
// Keeps only well-formed progress: duelist ids 0-38, achievement ids matching ACHIEVEMENT (max 300), challenge level per duelist 0-6, known flags.
// Returns a fresh object, so uploads cannot store arbitrary data.
export function cleanProgress(p = {}) {
  const ids = a =>
    [...new Set((Array.isArray(a) ? a : []).filter(n => Number.isInteger(n) && n >= 0 && n <= 38))].sort(
      (a, b) => a - b
    );
  return {
    characters: ids(p.characters),
    achievements: [
      ...new Set(
        (Array.isArray(p.achievements) ? p.achievements : []).filter(x => typeof x === 'string' && ACHIEVEMENT.test(x))
      )
    ]
      .sort()
      .slice(0, 300),
    levels: Object.fromEntries(
      Object.entries(p.levels || {}).filter(
        ([k, v]) => /^(?:[0-9]|[12][0-9]|3[0-8])$/.test(k) && Number.isInteger(v) && v >= 0 && v <= 6
      )
    ),
    flags: flags.filter(k => Array.isArray(p.flags) && p.flags.includes(k))
  };
}
// Union of two progress objects (lists joined, flags joined, per-duelist level = the higher one).
export function mergeProgress(a, b) {
  a = cleanProgress(a);
  b = cleanProgress(b);
  return cleanProgress({
    characters: [...a.characters, ...b.characters],
    achievements: [...a.achievements, ...b.achievements],
    flags: [...a.flags, ...b.flags],
    levels: Object.fromEntries(
      [...new Set([...Object.keys(a.levels), ...Object.keys(b.levels)])].map(k => [
        k,
        Math.max(a.levels[k] ?? -1, b.levels[k] ?? -1)
      ])
    )
  });
}
// Requests run one at a time through this.tail; this.limits is the in-memory per-address rate counter.
export class ProgressRegistry {
  constructor(ctx) {
    this.ctx = ctx;
    this.tail = Promise.resolve();
    this.limits = new Map();
  }
  fetch(request) {
    const job = this.tail.then(() => this.handle(request));
    this.tail = job.catch(() => {});
    return job;
  }
  async handle(request) {
    try {
      const ip = request.headers.get('CF-Connecting-IP') || 'local',
        now = Date.now();
      for (const [k, v] of this.limits) if (v.until < now) this.limits.delete(k);
      const rate = this.limits.get(ip) || { until: now + 60000, count: 0 };
      if (++rate.count > 30) throw Error('Too many requests. Try again in a minute.');
      if (this.limits.size >= 10000 && !this.limits.has(ip)) throw Error('Please try again later.');
      this.limits.set(ip, rate);
      const reader = request.body?.getReader();
      if (!reader) throw Error('Empty request');
      let raw = '',
        size = 0;
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 16384) {
          await reader.cancel();
          throw Error('Request too large');
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
      const v = JSON.parse(raw);
      const op = new URL(request.url).pathname.split('/').at(-1);
      if (!['create', 'join', 'sync'].includes(op)) throw Error('Unknown sync operation');
      // Loads the group named in the body and checks its token.
      const auth = async () => {
        if (typeof v.group !== 'string' || !/^[a-f0-9-]{36}$/.test(v.group)) throw Error('Device is not linked');
        const g = await this.ctx.storage.get('group:' + v.group);
        if (!g || g.token !== v.token) throw Error('Invalid device link');
        return g;
      };
      if (op === 'join') {
        if (typeof v.code !== 'string' || !/^[A-Z2-9]{8}$/.test(v.code)) throw Error('Enter the eight-character code');
        const key = 'code:' + v.code,
          pair = await this.ctx.storage.get(key);
        if (!pair || pair.expires <= now) throw Error('Code expired or already used. Generate a new code.');
        const g = await this.ctx.storage.get('group:' + pair.group);
        if (!g) throw Error('Link unavailable');
        g.progress = mergeProgress(g.progress, v.progress);
        await this.ctx.storage.transaction(async tx => {
          await tx.put('group:' + pair.group, g);
          await tx.delete(key);
        });
        return reply({ group: pair.group, token: g.token, progress: g.progress });
      }
      let group = v.group,
        g;
      if (op === 'create' && !group) {
        group = crypto.randomUUID();
        g = { token: crypto.randomUUID() + crypto.randomUUID(), progress: cleanProgress(v.progress) };
      } else g = await auth();
      const previous = JSON.stringify(g.progress);
      g.progress = mergeProgress(g.progress, v.progress);
      if (op !== 'sync' || JSON.stringify(g.progress) !== previous) await this.ctx.storage.put('group:' + group, g);
      if (op === 'sync') return reply({ progress: g.progress });
      if (g.code) await this.ctx.storage.delete('code:' + g.code);
      let code;
      do {
        code = Array.from(
          crypto.getRandomValues(new Uint8Array(8)),
          x => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]
        ).join('');
      } while (await this.ctx.storage.get('code:' + code));
      // Codes last 24 hours (user, 2026-11-23, after Sir Renity on Discord: 10 minutes was too short to reach the other device).
      // The cleanup alarm keeps the earliest pending expiry, so a new code never pushes an older one's cleanup back.
      const expires = now + LINK_CODE_LIFETIME;
      g.code = code;
      await this.ctx.storage.put('group:' + group, g);
      await this.ctx.storage.put('code:' + code, { group, expires });
      const alarm = await this.ctx.storage.getAlarm();
      if (alarm === null || alarm > expires) await this.ctx.storage.setAlarm(expires);
      return reply({ group, token: g.token, progress: g.progress, code, expires });
    } catch (e) {
      return reply({ error: e instanceof SyntaxError ? 'Invalid request' : e.message }, 400);
    }
  }
  // Deletes expired 'code:' rows, then sets the alarm for the next code to expire.
  async alarm() {
    const now = Date.now(),
      codes = await this.ctx.storage.list({ prefix: 'code:' });
    let next = Infinity;
    for (const [k, v] of codes)
      if (v.expires <= now) await this.ctx.storage.delete(k);
      else next = Math.min(next, v.expires);
    if (next < Infinity) await this.ctx.storage.setAlarm(next);
  }
}
