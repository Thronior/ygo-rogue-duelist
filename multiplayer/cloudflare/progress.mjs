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
// Highest duelist id a progress list may name (duelists 0-38).
const MAX_CHARACTER_ID = 38;
// Most achievement ids kept.
const MAX_ACHIEVEMENTS = 300;
// Highest challenge level (challenge_levels.py).
const MAX_LEVEL = 6;
// Requests per address per RATE_WINDOW ms, and addresses tracked at most.
const RATE_LIMIT = 30;
const RATE_WINDOW = 60000;
const MAX_TRACKED_ADDRESSES = 10000;
// Largest request body, in bytes (16 KiB).
const MAX_BODY_BYTES = 16384;
// Characters in a link code, and the code alphabet's size (32, so `byte % 32` favours no character).
const LINK_CODE_LENGTH = 8;
const CODE_ALPHABET_SIZE = 32;
// Achievements: duelist unlocks (character:N) and card sleeves (sleeve:<id>, data/card-sleeves.json; user, 2026-11-14).
const ACHIEVEMENT = /^(?:character:(?:[0-9]|[12][0-9]|3[0-8])|sleeve:[a-z0-9-]{1,60})$/;
// Challenge levels run 0-6 (challenge_levels.py); dropping 6 hid Level 6 clears on linked devices.
// Keeps only well-formed progress: duelist ids 0-38, achievement ids matching ACHIEVEMENT (max 300), challenge level per duelist 0-6, known flags.
// Returns a fresh object, so uploads cannot store arbitrary data.
export function cleanProgress(progress = {}) {
  const ids = list =>
    [
      ...new Set(
        (Array.isArray(list) ? list : []).filter(id => Number.isInteger(id) && id >= 0 && id <= MAX_CHARACTER_ID)
      )
    ].sort((a, b) => a - b);
  return {
    characters: ids(progress.characters),
    achievements: [
      ...new Set(
        (Array.isArray(progress.achievements) ? progress.achievements : []).filter(
          achievement => typeof achievement === 'string' && ACHIEVEMENT.test(achievement)
        )
      )
    ]
      .sort()
      .slice(0, MAX_ACHIEVEMENTS),
    levels: Object.fromEntries(
      Object.entries(progress.levels || {}).filter(
        ([character, level]) =>
          /^(?:[0-9]|[12][0-9]|3[0-8])$/.test(character) && Number.isInteger(level) && level >= 0 && level <= MAX_LEVEL
      )
    ),
    flags: flags.filter(flag => Array.isArray(progress.flags) && progress.flags.includes(flag))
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
      [...new Set([...Object.keys(a.levels), ...Object.keys(b.levels)])].map(character => [
        character,
        Math.max(a.levels[character] ?? -1, b.levels[character] ?? -1)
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
      for (const [address, limit] of this.limits) if (limit.until < now) this.limits.delete(address);
      const rate = this.limits.get(ip) || { until: now + RATE_WINDOW, count: 0 };
      if (++rate.count > RATE_LIMIT) throw Error('Too many requests. Try again in a minute.');
      if (this.limits.size >= MAX_TRACKED_ADDRESSES && !this.limits.has(ip)) throw Error('Please try again later.');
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
        if (size > MAX_BODY_BYTES) {
          await reader.cancel();
          throw Error('Request too large');
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
      const body = JSON.parse(raw);
      const op = new URL(request.url).pathname.split('/').at(-1);
      if (!['create', 'join', 'sync'].includes(op)) throw Error('Unknown sync operation');
      // Loads the group named in the body and checks its token.
      const auth = async () => {
        if (typeof body.group !== 'string' || !/^[a-f0-9-]{36}$/.test(body.group)) throw Error('Device is not linked');
        const groupRow = await this.ctx.storage.get('group:' + body.group);
        if (!groupRow || groupRow.token !== body.token) throw Error('Invalid device link');
        return groupRow;
      };
      if (op === 'join') {
        if (typeof body.code !== 'string' || !/^[A-Z2-9]{8}$/.test(body.code))
          throw Error('Enter the eight-character code');
        const key = 'code:' + body.code,
          pair = await this.ctx.storage.get(key);
        if (!pair || pair.expires <= now) throw Error('Code expired or already used. Generate a new code.');
        const groupRow = await this.ctx.storage.get('group:' + pair.group);
        if (!groupRow) throw Error('Link unavailable');
        groupRow.progress = mergeProgress(groupRow.progress, body.progress);
        await this.ctx.storage.transaction(async tx => {
          await tx.put('group:' + pair.group, groupRow);
          await tx.delete(key);
        });
        return reply({ group: pair.group, token: groupRow.token, progress: groupRow.progress });
      }
      let group = body.group,
        groupRow;
      if (op === 'create' && !group) {
        group = crypto.randomUUID();
        groupRow = { token: crypto.randomUUID() + crypto.randomUUID(), progress: cleanProgress(body.progress) };
      } else groupRow = await auth();
      const previous = JSON.stringify(groupRow.progress);
      groupRow.progress = mergeProgress(groupRow.progress, body.progress);
      if (op !== 'sync' || JSON.stringify(groupRow.progress) !== previous)
        await this.ctx.storage.put('group:' + group, groupRow);
      if (op === 'sync') return reply({ progress: groupRow.progress });
      if (groupRow.code) await this.ctx.storage.delete('code:' + groupRow.code);
      let code;
      do {
        code = Array.from(
          crypto.getRandomValues(new Uint8Array(LINK_CODE_LENGTH)),
          byte => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[byte % CODE_ALPHABET_SIZE]
        ).join('');
      } while (await this.ctx.storage.get('code:' + code));
      // Codes last 24 hours (user, 2026-11-23, after Sir Renity on Discord: 10 minutes was too short to reach the other device).
      // The cleanup alarm keeps the earliest pending expiry, so a new code never pushes an older one's cleanup back.
      const expires = now + LINK_CODE_LIFETIME;
      groupRow.code = code;
      await this.ctx.storage.put('group:' + group, groupRow);
      await this.ctx.storage.put('code:' + code, { group, expires });
      const alarm = await this.ctx.storage.getAlarm();
      if (alarm === null || alarm > expires) await this.ctx.storage.setAlarm(expires);
      return reply({ group, token: groupRow.token, progress: groupRow.progress, code, expires });
    } catch (error) {
      return reply({ error: error instanceof SyntaxError ? 'Invalid request' : error.message }, 400);
    }
  }
  // Deletes expired 'code:' rows, then sets the alarm for the next code to expire.
  async alarm() {
    const now = Date.now(),
      codes = await this.ctx.storage.list({ prefix: 'code:' });
    let next = Infinity;
    for (const [key, pair] of codes)
      if (pair.expires <= now) await this.ctx.storage.delete(key);
      else next = Math.min(next, pair.expires);
    if (next < Infinity) await this.ctx.storage.setAlarm(next);
  }
}
