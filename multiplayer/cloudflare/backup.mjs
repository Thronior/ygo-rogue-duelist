// Cloud save backups: the BackupRegistry Durable Object behind POST /backup/<op> (routed by worker.mjs to the single object 'backups-v1').
// The game (android/web/device-backup.js) uploads the player's save files; maintainers use list/export (tools) to recover them.
// Operations, all POST with a JSON body (max 16 MiB, 413 above it; 40 requests per address per minute, then 429):
//   save    {id, auth, blob}  encrypted cloud save, current format. id and auth are 64 hex characters derived on the device from the
//                             player's cloud save code; blob is the encrypted file (ygo1g/ygo1n.<iv>.<ciphertext>). Answers {updatedAt}; 429 if the
//                             same id saved less than 20 s ago; 409 if the id belongs to someone else's auth.
//   load    {id, auth}        answers {savedAt, blob}; 404 (same answer for a missing save and a wrong code).
//   delete  {id, auth}        removes the save.
//   put     {code, token, backup}  legacy unencrypted backup (codes SB-<24 hex>), kept for old clients; 426 when LEGACY_BACKUPS is "block".
//   forget  {code, token}     lets a device delete its old unencrypted backup after moving to encrypted saves.
//   list    {cursor?}         maintainer only: Authorization Bearer BACKUP_ADMIN_TOKEN, else 401. Summaries of up to 100 backups per page.
//   export  {code, revision?} maintainer only, same token: the full legacy backup.
// Storage keys (live data, names must stay): 'enc:<id>' meta of an encrypted save; 'one:<id>' or 'blob:<id>:<rev>:<n>' its text; 'sweep:after'
// retention cursor; legacy 'meta:<code>' and 'data:<code>:<revision>:<n>'. Saves not updated for a year are deleted by a daily alarm.
const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });
// CODE = legacy recovery code; TOKEN = legacy write token (sha-256 hex); HEX64 = id / auth of encrypted saves.
const CODE = /^SB-[A-F0-9]{24}$/,
  TOKEN = /^[a-f0-9]{64}$/,
  HEX64 = /^[a-f0-9]{64}$/;
// An encrypted save: format and compression flag, then the base64 IV and ciphertext.
const BLOB = /^ygo1[gn]\.[A-Za-z0-9+/]+=*\.[A-Za-z0-9+/]+=*$/,
  DAY = 86400000,
  RETENTION = 365 * DAY;
// Hex SHA-256 of a string; the server stores only a hash of a save's write password (auth), never the password.
const sha256 = async text =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
// The only extra entries (besides the save files) a legacy backup upload may carry; anything else is rejected.
export const EXTRA_KEYS = ['ygo-global-stats-v1', 'cpu-deck-suggestions-v1'];
// Checks a legacy backup upload (schema 1: up to 100 JSON files incl. profile.json, plus whitelisted extras) and returns a trimmed copy; throws on bad input.
export function validateBackup(data) {
  if (!data || data.schema !== 1 || !data.files || Array.isArray(data.files) || typeof data.files !== 'object')
    throw Error('Invalid backup');
  const names = Object.keys(data.files);
  if (!names.length || names.length > 100 || !names.includes('profile.json')) throw Error('Missing progress');
  for (const [name, text] of Object.entries(data.files)) {
    if (!/^[\w-]+\.(json|bak)$/.test(name) || typeof text !== 'string') throw Error('Invalid save file');
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object') throw Error('Invalid save contents');
  }
  if (!data.extras || typeof data.extras !== 'object' || Array.isArray(data.extras)) throw Error('Invalid extras');
  for (const [key, text] of Object.entries(data.extras)) {
    if (!EXTRA_KEYS.includes(key) || typeof text !== 'string') throw Error('Invalid extra');
    JSON.parse(text);
  }
  return {
    schema: 1,
    files: data.files,
    extras: data.extras,
    version: String(data.version || '').slice(0, 32),
    platform: String(data.platform || '').slice(0, 80)
  };
}
// Small summary shown in the maintainer list: version, platform, Ultimate Collector duelist names, win and run counts. No save contents.
export function backupSummary(data) {
  const unpack = text => {
    const value = JSON.parse(text || '{}');
    return value.payload || value;
  };
  let collectors = [];
  try {
    collectors = unpack(data.files['collector.json']).duelists || [];
  } catch {}
  const profile = unpack(data.files['profile.json']);
  return {
    version: data.version,
    platform: data.platform,
    collectors: collectors.slice(0, 100).map(d => ({
      name: String(d.name || '').slice(0, 40),
      character: Number.isInteger(d.character) ? d.character : null,
      status: String(d.status || '').slice(0, 20)
    })),
    files: Object.keys(data.files).length,
    wins: Number(profile.wins) || 0,
    runs: Number(profile.runs) || 0
  };
}
// Single Durable Object for all backups; requests are queued through this.tail so storage updates never interleave.
export class BackupRegistry {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.tail = Promise.resolve();
    // In memory only (lost when the object sleeps): rates = per-address request count {n, until} for the 40/minute
    // limit; saved = time of each encrypted save id's last write, for the 20 s save spacing.
    this.rates = new Map();
    this.saved = new Map();
  }
  // Chains each request after the previous one, so storage reads and writes of two requests never interleave.
  fetch(request) {
    const job = this.tail.then(() => this.handle(request));
    this.tail = job.catch(() => {});
    return job;
  }
  // Parses the op from the last path segment, checks admin token / legacy block / rate limit, reads the capped body, then dispatches.
  async handle(request) {
    try {
      const op = new URL(request.url).pathname.split('/').at(-1),
        admin = ['list', 'export'].includes(op);
      if (
        admin &&
        (!this.env.BACKUP_ADMIN_TOKEN ||
          request.headers.get('Authorization') !== 'Bearer ' + this.env.BACKUP_ADMIN_TOKEN)
      )
        return reply({ error: 'Unauthorized' }, 401);
      if (!['put', 'list', 'export', 'forget', 'save', 'load', 'delete'].includes(op))
        return reply({ error: 'Unknown operation' }, 404);
      // Unencrypted uploads from clients before v0.2.10 stop once those clients can move to encrypted saves.
      if (op === 'put' && this.env.LEGACY_BACKUPS === 'block')
        return reply({ error: 'Update the game to keep using cloud save.' }, 426);
      const now = Date.now(),
        ip = request.headers.get('CF-Connecting-IP') || 'local';
      for (const [k, v] of this.rates) if (v.until < now) this.rates.delete(k);
      const rate = this.rates.get(ip) || { n: 0, until: now + 60000 };
      if (++rate.n > 40 || this.rates.size > 10000) return reply({ error: 'Retry later' }, 429);
      this.rates.set(ip, rate);
      const reader = request.body?.getReader();
      if (!reader) throw Error('Missing body');
      let raw = '',
        bytes = 0;
      const decoder = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 16 * 1024 * 1024) {
          await reader.cancel();
          return reply({ error: 'Backup too large' }, 413);
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
      const v = JSON.parse(raw),
        storage = this.ctx.storage;
      if (['save', 'load', 'delete'].includes(op)) return await this.encrypted(op, v, now);
      if (op === 'list') {
        const options = { prefix: 'meta:', limit: 100 };
        if (typeof v.cursor === 'string' && /^meta:SB-[A-F0-9]{24}$/.test(v.cursor)) options.startAfter = v.cursor;
        const rows = await storage.list(options);
        return reply({
          backups: [...rows.values()].map(({ token, ...m }) => m),
          cursor: rows.size === 100 ? [...rows.keys()].at(-1) : null
        });
      }
      if (!CODE.test(v.code)) throw Error('Invalid recovery code');
      const key = 'meta:' + v.code,
        old = await storage.get(key);
      if (op === 'export') {
        if (!old) return reply({ error: 'Backup not found' }, 404);
        const revision = v.revision || old.latest;
        const snapshot = old.snapshots.find(s => s.id === revision);
        if (!snapshot) return reply({ error: 'Snapshot not found' }, 404);
        const chunks = [];
        for (let i = 0; i < snapshot.parts; i++) {
          const part = await storage.get('data:' + v.code + ':' + revision + ':' + i);
          if (typeof part !== 'string') throw Error('Incomplete backup');
          chunks.push(part);
        }
        return reply({
          format: 'ygo-device-recovery-v1',
          code: v.code,
          savedAt: snapshot.at,
          backup: JSON.parse(chunks.join(''))
        });
      }
      // A device that moved to an encrypted save deletes its old unencrypted backup, proving it with the old token.
      if (op === 'forget') {
        if (!TOKEN.test(v.token) || !old || old.token !== v.token) return reply({ error: 'Backup not found' }, 404);
        await storage.transaction(async tx => {
          for (const s of old.snapshots)
            for (let i = 0; i < s.parts; i++) await tx.delete('data:' + v.code + ':' + s.id + ':' + i);
          await tx.delete(key);
        });
        return reply({ forgotten: true });
      }
      if (!TOKEN.test(v.token) || (old && old.token !== v.token)) return reply({ error: 'Unauthorized' }, 401);
      if (old && now - old.updatedAt < 20000) return reply({ error: 'Retry later' }, 429);
      const data = validateBackup(v.backup),
        text = JSON.stringify(data),
        digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
          .map(b => b.toString(16).padStart(2, '0'))
          .join('');
      // Identical to the last upload: nothing is rewritten.
      if (old?.digest === digest) return reply({ code: v.code, updatedAt: old.updatedAt, unchanged: true });
      const revision = crypto.randomUUID(),
        parts = Math.ceil(text.length / 24000),
        snapshot = { id: revision, at: now, parts },
        history = old?.snapshots || [];
      // Original + latest three + one per day for 30 days.
      const keep = new Set(history.slice(0, 2).map(s => s.id));
      if (history.length) keep.add(history.at(-1).id);
      const days = new Set();
      for (const s of history) {
        const day = Math.floor(s.at / 86400000);
        if (now - s.at < 30 * 86400000 && !days.has(day)) {
          keep.add(s.id);
          days.add(day);
        }
      }
      const kept = history.filter(s => keep.has(s.id)),
        dropped = history.filter(s => !keep.has(s.id));
      const meta = {
        code: v.code,
        token: v.token,
        createdAt: old?.createdAt || now,
        updatedAt: now,
        latest: revision,
        digest,
        summary: backupSummary(data),
        snapshots: [snapshot, ...kept]
      };
      await storage.transaction(async tx => {
        for (let i = 0; i < parts; i++)
          await tx.put('data:' + v.code + ':' + revision + ':' + i, text.slice(i * 24000, (i + 1) * 24000));
        await tx.put(key, meta);
        for (const s of dropped)
          for (let i = 0; i < s.parts; i++) await tx.delete('data:' + v.code + ':' + s.id + ':' + i);
      });
      return reply({ code: v.code, updatedAt: now });
    } catch (e) {
      return reply({ error: e instanceof SyntaxError ? 'Invalid backup JSON' : e.message }, 400);
    }
  }
  // Encrypted cloud saves (2026-10-29). The device turns the player's cloud save code into a lookup id, a write
  // password and an AES key. Only the id, a hash of the password and the encrypted file reach the server, so
  // nobody without the code can read a save, and nothing stored says whose it is.
  async encrypted(op, v, now) {
    if (!HEX64.test(v.id) || !HEX64.test(v.auth)) throw Error('Invalid cloud save code');
    const storage = this.ctx.storage,
      key = 'enc:' + v.id,
      old = await storage.get(key),
      owned = !!old && old.authHash === (await sha256(v.auth));
    const blobs = m => blobKeys(v.id, m);
    // A missing save and a wrong code give the same answer.
    if (op !== 'save' && !owned) return reply({ error: 'No cloud save matches this code.' }, 404);
    // A single-value save is stored as {at,blob} (2026-11-12) so its exact time needs no meta write; older ones are plain text.
    if (op === 'load') {
      const parts = [];
      let at = old.updatedAt;
      for (const k of blobs(old)) {
        const part = await storage.get(k);
        const text = typeof part === 'string' ? part : part?.blob;
        if (typeof text !== 'string') throw Error('Incomplete cloud save');
        if (part?.at) at = part.at;
        parts.push(text);
      }
      return reply({ savedAt: at, blob: parts.join('') });
    }
    if (op === 'delete') {
      await storage.transaction(async tx => {
        for (const k of blobs(old)) await tx.delete(k);
        await tx.delete(key);
      });
      return reply({ deleted: true });
    }
    if (old && !owned) return reply({ error: 'This cloud save code is already in use.' }, 409);
    // The meta row's time is only refreshed once a day now, so the 20-second limit also checks this instance's memory.
    for (const [k, t] of this.saved) if (now - t > 20000) this.saved.delete(k);
    if (old && now - Math.max(old.updatedAt, this.saved.get(v.id) || 0) < 20000)
      return reply({ error: 'Retry later' }, 429);
    if (typeof v.blob !== 'string' || !BLOB.test(v.blob)) throw Error('Invalid cloud save');
    // Rows written are the scarce daily allowance (2026-11-11). A save is one value overwritten in place plus its small
    // meta row: 2 rows, where the old layout wrote every 24,000-character part and deleted the previous ones
    // (2 x parts + 1). Only saves too big for one value still use parts, each as large as one value allows.
    const one = v.blob.length <= ONE_VALUE,
      sameDay = old && Math.floor(old.updatedAt / DAY) === Math.floor(now / DAY);
    // Same day, same single-value layout: only the save row is written (1 row). The meta row (owner, layout, the day
    // the one-year retention sweep reads) is rewritten when the day or the layout changes.
    if (old && one && old.one && sameDay) {
      await storage.put('one:' + v.id, { at: now, blob: v.blob });
      this.saved.set(v.id, now);
      return reply({ updatedAt: now });
    }
    const meta = {
      authHash: old?.authHash || (await sha256(v.auth)),
      createdAt: old?.createdAt || now,
      updatedAt: now,
      ...(one
        ? { one: true, rev: null, parts: 1 }
        : { rev: crypto.randomUUID(), parts: Math.ceil(v.blob.length / ONE_VALUE) })
    };
    const keys = blobs(meta),
      stale = old ? blobs(old).filter(k => !keys.includes(k)) : [];
    await storage.transaction(async tx => {
      for (let i = 0; i < keys.length; i++)
        await tx.put(keys[i], one ? { at: now, blob: v.blob } : v.blob.slice(i * ONE_VALUE, (i + 1) * ONE_VALUE));
      await tx.put(key, meta);
      for (const k of stale) await tx.delete(k);
    });
    this.saved.set(v.id, now);
    if (!(await storage.getAlarm())) await storage.setAlarm(now + DAY);
    return reply({ updatedAt: now });
  }
  // Storage limitation: an encrypted save nobody has updated for a year is deleted, checked once a day.
  alarm() {
    const job = this.tail.then(() => this.sweep());
    this.tail = job.catch(() => {});
    return job;
  }
  // Checks at most 1000 encrypted saves per alarm, 100 per list call, and remembers where it stopped in 'sweep:after'
  // so the next day's alarm goes on from there.
  async sweep() {
    const storage = this.ctx.storage,
      cutoff = Date.now() - RETENTION;
    const start = (await storage.get('sweep:after')) || '';
    let after = start,
      rows,
      seen = 0;
    do {
      rows = await storage.list({ prefix: 'enc:', limit: 100, ...(after ? { startAfter: after } : {}) });
      for (const [k, m] of rows) {
        after = k;
        seen++;
        if (m.updatedAt < cutoff) {
          const id = k.slice(4);
          await storage.transaction(async tx => {
            for (const b of blobKeys(id, m)) await tx.delete(b);
            await tx.delete(k);
          });
        }
      }
    } while (rows.size === 100 && seen < 1000);
    // Writing the same cursor again would still cost a row.
    const next = rows.size === 100 ? after : '';
    if (next !== start) await storage.put('sweep:after', next);
    await storage.setAlarm(Date.now() + DAY);
  }
}
// Where a save's encrypted text lives: one value (current layout) or numbered parts of one revision (older saves,
// and saves too large for one value).
export const ONE_VALUE = 1900000;
// Storage keys holding a save's encrypted text, from its meta row m ({one} or {rev, parts}).
export function blobKeys(id, m) {
  return m.one ? ['one:' + id] : Array.from({ length: m.parts }, (_, i) => 'blob:' + id + ':' + m.rev + ':' + i);
}
