// Duel replays and behaviour flags: records every duel, keeps the last 100 on this device (IndexedDB "ygo-duel-replays", stores
// "duels" and "flags"), and uploads them when the player asks. Imported by engine.js (recording), mobile.js, replay-upload-reminder.js
// and tag-session.js; the receiving side is multiplayer/replays/worker.mjs.
import { replayVersion } from './replay-version.js';
// Uploads only ever start from a player's tap, so a used-up daily allowance stops the current upload, not later ones.
import { quotaExhausted } from './quota-pause.js';
import { modsActive, uploadAllowed } from './mod-loader.js';
// Local, lossless duel journals. Uploads are initiated by players in Settings or Flag behaviour.
// The address comes from multiplayer-config.json, through the generated official-build.js (SELF-HOSTING.md).
import { servers } from './servers.js';
export const REPLAY_ENDPOINT = servers.replays + '/v1/replays';
// JSON with BigInt support: a BigInt is written as { $bigint: "123" } and read back by `parse`. The core reports some card fields as BigInt.
export const stringify = value =>
  JSON.stringify(value, (_, field) => (typeof field === 'bigint' ? { $bigint: String(field) } : field));
export const parse = text =>
  JSON.parse(text, (_, field) =>
    field && typeof field === 'object' && Object.keys(field).length === 1 && '$bigint' in field
      ? BigInt(field.$bigint)
      : field
  );
// Deep copy through stringify/parse (keeps BigInt).
const clone = value => parse(stringify(value));
// record.start[DUEL_SCRIPT_ARG]: the duel script (relic and curse Lua plus the SHADOW_RUN_AI line).
const DUEL_SCRIPT_ARG = 8;
// IndexedDB version of "ygo-duel-replays" (3 added the "flags" store).
const DB_VERSION = 3;
// Duel rows kept on the device; older ones are deleted.
const KEPT_DUELS = 100;
// A duel is saved this long (ms) after its last response.
const SAVE_DELAY_MS = 500;
// Replays per upload bundle, and the bundle's base64 budget (characters) under the Worker's 280 kB body.
const MAX_BUNDLE_REPLAYS = 10;
const BUNDLE_BUDGET_CHARS = 250000;
// Request timeouts (ms): a whole bundle, and one replay or flag.
const BATCH_TIMEOUT_MS = 60000;
const UPLOAD_TIMEOUT_MS = 20000;
// Longest behaviour description, in characters.
const MAX_DESCRIPTION_CHARS = 2000;
// database: the open IndexedDB. saveQueue: stores run one after another. uploadBusy: an upload is already running.
let database,
  saveQueue = Promise.resolve(),
  uploadBusy = false;
// SHA-256 of the bytes as hex. A replay's id is the hash of its start data; the Worker returns the hash of the upload as its id.
export async function hash(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}
// Upload ceiling, kept in step with MAX_REPLAY_BYTES in multiplayer/replays/worker.mjs. It was 20 kB, but a late-loop run's
// duel script (start[8], one Lua block per relic) alone gzips to ~20 kB at 150+ relics, so those runs could send no
// behaviour flag at all (Nori, Discord 2026-11-20). Every relic at once is ~38 kB.
export const MAX_REPLAY_BYTES = 100000,
  REPLAY_TOO_LARGE = 'Replay exceeds the 100 kB upload limit.';
// The "-- SHADOW_RUN_AI {json}" line of the duel script is a Lua comment: the core never runs it. It repeats every
// relic's full entry for the CPU's stat forecasts, about a third of a big run's replay. Replays drop the entries' art
// and tag (nothing reads them: smart_policy reads key, effect, amount, filter and parameters) and Python's spaced JSON.
// The duel itself, every relic and curse, and what the CPU and the replay viewer read are unchanged.
export function compactPassives(text) {
  if (typeof text !== 'string' || !text.includes('-- SHADOW_RUN_AI ')) return text;
  return text.replace(/^-- SHADOW_RUN_AI (.+)$/gm, (line, json) => {
    try {
      const info = JSON.parse(json);
      if (Array.isArray(info.statRelics))
        info.statRelics = info.statRelics.map(side =>
          Array.isArray(side)
            ? side.map(relic => {
                if (!relic || typeof relic !== 'object') return relic;
                const { art, tag, ...used } = relic;
                return used;
              })
            : side
        );
      return '-- SHADOW_RUN_AI ' + JSON.stringify(info);
    } catch {
      return line;
    }
  });
}
// Slims record.start[8] (the duel script) before storing or uploading.
export function compactRecord(record) {
  if (!Array.isArray(record?.start) || typeof record.start[DUEL_SCRIPT_ARG] !== 'string') return record;
  const start = [...record.start];
  start[DUEL_SCRIPT_ARG] = compactPassives(start[DUEL_SCRIPT_ARG]);
  return { ...record, start };
}
// Record -> gzip bytes (what is stored and uploaded).
export async function packReplay(record) {
  return new Uint8Array(
    await new Response(
      new Blob([stringify(compactRecord(record))]).stream().pipeThrough(new CompressionStream('gzip'))
    ).arrayBuffer()
  );
}
// Bundles of up to 10 that stay under the Worker's 280 kB bundle body (base64 adds a third), so a large replay travels alone.
// Splits replay rows into upload bundles. A replay's cost is its base64 size (4 characters per 3 bytes) plus 3 for its
// quotes and comma in the JSON body.
export function replayBundles(rows, budget = BUNDLE_BUDGET_CHARS) {
  const bundles = [];
  let group = [],
    size = 0;
  for (const row of rows) {
    const cost = Math.ceil(row.bytes.byteLength / 3) * 4 + 3;
    if (group.length && (group.length >= MAX_BUNDLE_REPLAYS || size + cost > budget)) {
      bundles.push(group);
      group = [];
      size = 0;
    }
    group.push(row);
    size += cost;
  }
  if (group.length) bundles.push(group);
  return bundles;
}
// gzip bytes -> record.
export async function unpackReplay(bytes) {
  return parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
// Opens the database (version 3). "duels" has an index on "at" (time); "flags" holds behaviour reports waiting to be sent.
function db() {
  return (database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('ygo-duel-replays', DB_VERSION);
    request.onupgradeneeded = () => {
      for (const name of ['duels', 'flags'])
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: 'id' });
      const duels = request.transaction.objectStore('duels');
      if (!duels.indexNames.contains('at')) duels.createIndex('at', 'at');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      database = null;
      reject(request.error);
    };
  }));
}
// Every stored duel row, newest first.
export async function replayRows() {
  const replayDb = await db();
  return new Promise((resolve, reject) => {
    const request = replayDb.transaction('duels').objectStore('duels').getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => b.at - a.at));
    request.onerror = () => reject(request.error);
  });
}
// meta links a duel to its run for Run History playback; it stays on this device and is never uploaded.
// Mods on (2026-12-01): duels are kept for Run History and the viewer, marked modded, and never uploaded.
// Saves (or updates) a duel row: { id, at, bytes, modded, meta, steps, uploaded, ended }. A shorter version of a stored duel never
// overwrites a longer one; a changed duel counts as not uploaded again; only the newest 100 rows are kept.
export function storeReplay(record) {
  if (!globalThis.indexedDB) return Promise.resolve();
  const copy = clone(record),
    { meta, ...body } = copy;
  const task = saveQueue.then(async () => {
    const bytes = await packReplay(body),
      id = await hash(new TextEncoder().encode(stringify(copy.start))),
      replayDb = await db();
    await new Promise((resolve, reject) => {
      const tx = replayDb.transaction('duels', 'readwrite'),
        store = tx.objectStore('duels'),
        request = store.get(id);
      request.onsuccess = () => {
        const old = request.result;
        if (old?.steps > copy.responses.length) return;
        store.put({
          id,
          at: old?.at || copy.at,
          bytes,
          modded: modsActive() || !!old?.modded,
          meta: meta || old?.meta,
          steps: copy.responses.length,
          uploaded: old?.steps === copy.responses.length && old?.ended === copy.ended ? old.uploaded : false,
          ended: copy.ended
        });
        let count = 0;
        const all = store.index('at').openKeyCursor(null, 'prev');
        all.onsuccess = () => {
          const cursor = all.result;
          if (!cursor) return;
          if (++count > KEPT_DUELS) store.delete(cursor.primaryKey);
          cursor.continue();
        };
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  });
  saveQueue = task.catch(error => console.warn('Replay storage:', error.message));
  return task;
}
// The kept duels (newest 100) that belong to a run, for Run History.
export async function runReplayIndex() {
  if (!globalThis.indexedDB) return [];
  await saveQueue;
  return (await replayRows()).filter(row => row.meta).map(row => ({ id: row.id, meta: row.meta, ended: row.ended }));
}
// The record of one stored duel, or null.
export async function loadReplay(id) {
  const replayDb = await db(),
    row = await new Promise((resolve, reject) => {
      const request = replayDb.transaction('duels').objectStore('duels').get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  return row ? unpackReplay(row.bytes) : null;
}
// players (user, 2026-12-08, new replays only): 'pvp' when humans sit on both sides (PvP, 2v2 Draft; TagDuel sets
// humanSeats before start), else 'pve'. The replay downloader marks PvP files with it.
// Starts the record on the engine. format/version/core identify the file for the Worker and the replay viewer; `core` names the duel
// engine build. start: the arguments the duel was created with; responses: every player response in order.
export function startRecording(engine, args) {
  engine.replayRecord = {
    format: 'ygo-replay',
    version: 1,
    core: 'ocgcore-wasm-0.1.2',
    build: replayVersion,
    at: Date.now(),
    players: engine.humanSeats?.includes(1) ? 'pvp' : 'pve',
    start: clone(args),
    responses: [],
    ended: false
  };
}
// Appends a response; the record is saved 500 ms after the last one, and marked ended when the duel finished.
export function recordResponse(engine, response) {
  if (!engine.replayRecord) return;
  engine.replayRecord.responses.push(clone(response));
  if (engine.finished) engine.replayRecord.ended = true;
  clearTimeout(engine.replaySaveTimer);
  engine.replaySaveTimer = setTimeout(() => {
    void saveRecording(engine);
  }, SAVE_DELAY_MS);
}
// Saves now (e.g. when leaving the duel). Records with noStore are not kept.
export function saveRecording(engine) {
  clearTimeout(engine.replaySaveTimer);
  if (!engine.replayRecord || engine.replayRecord.noStore) return Promise.resolve();
  return storeReplay(engine.replayRecord).catch(error => console.warn('Replay storage:', error.message));
}
// Bounded bundles reduce network round trips; each replay receives its own acknowledgement.
// Uploads rows in one request. Returns one { ok, id?, status?, error? } per row, checked against the row's own hash.
// A Worker without the batch route (404/405) is handled by sending the replays one at a time.
export async function sendReplayBatch(rows, request = fetch) {
  const ids = await Promise.all(rows.map(row => hash(row.bytes)));
  // Bytes as base64.
  const encode = bytes => {
    let text = '';
    for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
    return btoa(text);
  };
  // text/plain makes uploads simple CORS requests (no OPTIONS preflight); the Worker reads the raw body either way.
  let response = await request(REPLAY_ENDPOINT + '/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({ replays: rows.map(row => encode(row.bytes)) }),
    signal: AbortSignal.timeout(BATCH_TIMEOUT_MS)
  });
  let results;
  if (response.status === 404 || response.status === 405) {
    results = [];
    for (const row of rows) {
      const reply = await request(REPLAY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: row.bytes,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS)
      });
      results.push({
        status: reply.status,
        ...(await reply.json().catch(() => ({ error: 'Unreadable server response.' })))
      });
    }
  } else {
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw Error(result?.error || `Upload failed (${response.status}).`);
    }
    results = result?.results;
  }
  if (!Array.isArray(results) || results.length !== rows.length)
    throw Error('The service did not confirm this replay bundle.');
  return results.map((result, i) =>
    result.ok && result.id === ids[i]
      ? { ...result, ok: true }
      : { ok: false, status: result.status, error: result.error || 'The service did not confirm this replay.' }
  );
}
// Flags rows as uploaded, unless the stored duel has moved on since.
async function markUploaded(rows) {
  const replayDb = await db();
  await new Promise((resolve, reject) => {
    const tx = replayDb.transaction('duels', 'readwrite'),
      store = tx.objectStore('duels');
    for (const row of rows) {
      const request = store.get(row.id);
      request.onsuccess = () => {
        if (request.result?.steps === row.steps && request.result?.ended === row.ended)
          store.put({ ...request.result, uploaded: true });
      };
    }
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || Error('Could not save upload progress.'));
  });
}
// Uploads every stored, unmodded, not-yet-uploaded replay. `progress(text)` gets status lines. Stops on a service or daily-quota
// error; the rest stay saved. Not allowed while mods are on.
export async function uploadReplays(progress = () => {}) {
  if (uploadBusy) return;
  uploadBusy = true;
  try {
    if (!uploadAllowed('replays')) {
      progress('Replays are not uploaded while mods are on.');
      return { uploaded: 0 };
    }
    await saveQueue;
    const all = await replayRows(),
      rows = all.filter(row => !row.uploaded && !row.modded);
    if (!rows.length) {
      progress(all.length ? 'All saved replays are already uploaded.' : 'No recorded duels yet. Play a duel first.');
      return { uploaded: 0 };
    }
    let sent = 0;
    const errors = [];
    const oversized = rows.filter(row => row.bytes.byteLength >= MAX_REPLAY_BYTES);
    if (oversized.length) errors.push('A replay exceeds the 100 kB upload limit.');
    let done = oversized.length;
    for (const valid of replayBundles(rows.filter(row => row.bytes.byteLength < MAX_REPLAY_BYTES))) {
      done += valid.length;
      progress(`Uploading ${done} / ${rows.length}...`);
      if (valid.length) {
        let results;
        try {
          results = await sendReplayBatch(valid);
        } catch (error) {
          errors.push(error.message);
          break;
        }
        const accepted = valid.filter((row, i) => results[i].ok);
        await markUploaded(accepted);
        sent += accepted.length;
        for (const result of results) if (!result.ok) errors.push(result.error);
        if (results.some(result => quotaExhausted(result.status, result.error))) break;
      }
    }
    const pending = rows.length - sent;
    progress(
      pending
        ? `Uploaded ${sent} of ${rows.length} replays. ${pending} remain saved for retry. ${errors[0] || 'Please try again.'}`
        : `Uploaded ${sent} replay${sent === 1 ? '' : 's'}. Thank you!`
    );
    return { uploaded: sent, pending, errors };
  } finally {
    uploadBusy = false;
  }
}

// Snapshot of the duel record plus the context the player was looking at, taken when "Flag behaviour" is opened.
export function captureBehaviour(record, context = {}) {
  if (!record) throw Error('No replay is available for this duel yet.');
  const copy = clone(record);
  delete copy.noStore;
  return { record: copy, context: clone(context), at: Date.now() };
}
// Flags have their own durable outbox; duel journal retention never evicts them.
// Runs `action(store)` on the flags store in one transaction.
async function flagTransaction(action) {
  const replayDb = await db();
  return new Promise((resolve, reject) => {
    const tx = replayDb.transaction('flags', 'readwrite');
    action(tx.objectStore('flags'));
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || Error('Flag storage aborted.'));
  });
}
// Flags saved on the device and not yet sent, oldest first.
export async function pendingBehaviourFlags() {
  const replayDb = await db();
  return new Promise((resolve, reject) => {
    const request = replayDb.transaction('flags').objectStore('flags').getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => a.at - b.at));
    request.onerror = () => reject(request.error);
  });
}
// Sends one batch at a time.
let flagSendQueue = Promise.resolve();
// Sends every waiting flag, deleting each once the service confirms it. Returns { ok, sent, pending, error }.
export function sendUnsentFlags() {
  const task = flagSendQueue.then(async () => {
    if (!uploadAllowed('flags')) return { ok: true, sent: 0, pending: 0, error: null };
    const rows = await pendingBehaviourFlags();
    let sent = 0;
    const errors = [];
    for (const row of rows) {
      try {
        if (row.bytes.byteLength >= MAX_REPLAY_BYTES) throw Error(REPLAY_TOO_LARGE);
        const response = await fetch(REPLAY_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: row.bytes,
          signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS)
        });
        if (!response.ok) {
          const detail = await response.json().catch(() => null);
          const error = Error(
            detail?.error || `Report upload failed (${response.status}). Your flag remains saved for retry.`
          );
          error.serviceUnavailable = quotaExhausted(response.status, detail?.error, detail);
          throw error;
        }
        const result = await response.json();
        if (!result.ok || result.id !== row.id) throw Error('The service did not confirm this report.');
        await flagTransaction(store => store.delete(row.id));
        sent++;
      } catch (error) {
        errors.push(error.message);
        if (error.serviceUnavailable) break;
      }
    }
    return { ok: errors.length === 0, sent, pending: rows.length - sent, error: errors[0] || null };
  });
  flagSendQueue = task.catch(() => {});
  return task;
}
// Saves the flag to the outbox first (so it survives a failed upload), then tries to send it. `description` is 1-2,000 characters.
export async function uploadBehaviour(capture, description) {
  if (!uploadAllowed('flags')) throw Error('Behaviour reports are off while mods are on.');
  const text = String(description || '').trim();
  if (!text || text.length > MAX_DESCRIPTION_CHARS) throw Error('Describe the behaviour in 1-2,000 characters.');
  const record = clone(capture.record);
  record.behaviourReport = {
    ...capture.context,
    version: 1,
    description: text,
    at: capture.at,
    step: record.responses.length
  };
  const bytes = await packReplay(record),
    id = await hash(bytes);
  try {
    await flagTransaction(store => store.put({ id, at: capture.at, bytes }));
  } catch {
    throw Error('Could not save this flag on your device. Keep this window open and retry.');
  }
  const result = await sendUnsentFlags();
  return { ...result, id, saved: true };
}
