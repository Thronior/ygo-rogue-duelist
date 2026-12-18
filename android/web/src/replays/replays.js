import { replayVersion } from "../generated/replay-version.js";
// Uploads only ever start from a player's tap, so a used-up daily allowance stops the current upload, not later ones.
import { quotaExhausted } from "../core/quota-pause.js";
import { modsActive, uploadAllowed } from "../mods/mod-loader.js";
// Local, lossless duel journals. Uploads are initiated by players in Settings or Flag behaviour.
// The address comes from multiplayer-config.json, through the generated official-build.js (SELF-HOSTING.md).
import { servers } from "../core/servers.js";
export const REPLAY_ENDPOINT = servers.replays + "/v1/replays";
export const stringify = (value) =>
  JSON.stringify(value, (_, v) =>
    typeof v === "bigint" ? { $bigint: String(v) } : v,
  );
export const parse = (text) =>
  JSON.parse(text, (_, v) =>
    v && typeof v === "object" && Object.keys(v).length === 1 && "$bigint" in v
      ? BigInt(v.$bigint)
      : v,
  );
const clone = (value) => parse(stringify(value));
let database,
  saveQueue = Promise.resolve(),
  uploadBusy = false;
export async function hash(bytes) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
}
// Upload ceiling, kept in step with MAX_REPLAY_BYTES in multiplayer/replays/worker.mjs. It was 20 kB, but a late-loop run's
// duel script (start[8], one Lua block per relic) alone gzips to ~20 kB at 150+ relics, so those runs could send no
// behaviour flag at all (Nori, Discord 2026-11-20). Every relic at once is ~38 kB.
export const MAX_REPLAY_BYTES = 100000,
  REPLAY_TOO_LARGE = "Replay exceeds the 100 kB upload limit.";
// The "-- SHADOW_RUN_AI {json}" line of the duel script is a Lua comment: the core never runs it. It repeats every
// relic's full entry for the CPU's stat forecasts, about a third of a big run's replay. Replays drop the entries' art
// and tag (nothing reads them: smart_policy reads key, effect, amount, filter and parameters) and Python's spaced JSON.
// The duel itself, every relic and curse, and what the CPU and the replay viewer read are unchanged.
export function compactPassives(text) {
  if (typeof text !== "string" || !text.includes("-- SHADOW_RUN_AI "))
    return text;
  return text.replace(/^-- SHADOW_RUN_AI (.+)$/gm, (line, json) => {
    try {
      const info = JSON.parse(json);
      if (Array.isArray(info.statRelics))
        info.statRelics = info.statRelics.map((side) =>
          Array.isArray(side)
            ? side.map((r) => {
                if (!r || typeof r !== "object") return r;
                const { art, tag, ...used } = r;
                return used;
              })
            : side,
        );
      return "-- SHADOW_RUN_AI " + JSON.stringify(info);
    } catch {
      return line;
    }
  });
}
export function compactRecord(record) {
  if (!Array.isArray(record?.start) || typeof record.start[8] !== "string")
    return record;
  const start = [...record.start];
  start[8] = compactPassives(start[8]);
  return { ...record, start };
}
export async function packReplay(record) {
  return new Uint8Array(
    await new Response(
      new Blob([stringify(compactRecord(record))])
        .stream()
        .pipeThrough(new CompressionStream("gzip")),
    ).arrayBuffer(),
  );
}
// Bundles of up to 10 that stay under the Worker's 280 kB bundle body (base64 adds a third), so a large replay travels alone.
export function replayBundles(rows, budget = 250000) {
  const bundles = [];
  let group = [],
    size = 0;
  for (const row of rows) {
    const cost = Math.ceil(row.bytes.byteLength / 3) * 4 + 3;
    if (group.length && (group.length >= 10 || size + cost > budget)) {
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
export async function unpackReplay(bytes) {
  return parse(
    await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).text(),
  );
}
function db() {
  return (database ??= new Promise((resolve, reject) => {
    const r = indexedDB.open("ygo-duel-replays", 3);
    r.onupgradeneeded = () => {
      for (const name of ["duels", "flags"])
        if (!r.result.objectStoreNames.contains(name))
          r.result.createObjectStore(name, { keyPath: "id" });
      const duels = r.transaction.objectStore("duels");
      if (!duels.indexNames.contains("at")) duels.createIndex("at", "at");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => {
      database = null;
      reject(r.error);
    };
  }));
}
export async function replayRows() {
  const d = await db();
  return new Promise((resolve, reject) => {
    const r = d.transaction("duels").objectStore("duels").getAll();
    r.onsuccess = () => resolve(r.result.sort((a, b) => b.at - a.at));
    r.onerror = () => reject(r.error);
  });
}
// meta links a duel to its run for Run History playback; it stays on this device and is never uploaded.
// Mods on (2026-12-01): duels are kept for Run History and the viewer, marked modded, and never uploaded.
export function storeReplay(record) {
  if (!globalThis.indexedDB) return Promise.resolve();
  const copy = clone(record),
    { meta, ...body } = copy;
  const task = saveQueue.then(async () => {
    const bytes = await packReplay(body),
      id = await hash(new TextEncoder().encode(stringify(copy.start))),
      d = await db();
    await new Promise((resolve, reject) => {
      const tx = d.transaction("duels", "readwrite"),
        s = tx.objectStore("duels"),
        q = s.get(id);
      q.onsuccess = () => {
        const old = q.result;
        if (old?.steps > copy.responses.length) return;
        s.put({
          id,
          at: old?.at || copy.at,
          bytes,
          modded: modsActive() || !!old?.modded,
          meta: meta || old?.meta,
          steps: copy.responses.length,
          uploaded:
            old?.steps === copy.responses.length && old?.ended === copy.ended
              ? old.uploaded
              : false,
          ended: copy.ended,
        });
        let count = 0;
        const all = s.index("at").openKeyCursor(null, "prev");
        all.onsuccess = () => {
          const cursor = all.result;
          if (!cursor) return;
          if (++count > 100) s.delete(cursor.primaryKey);
          cursor.continue();
        };
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  });
  saveQueue = task.catch((e) => console.warn("Replay storage:", e.message));
  return task;
}
// The kept duels (newest 100) that belong to a run, for Run History.
export async function runReplayIndex() {
  if (!globalThis.indexedDB) return [];
  await saveQueue;
  return (await replayRows())
    .filter((r) => r.meta)
    .map((r) => ({ id: r.id, meta: r.meta, ended: r.ended }));
}
export async function loadReplay(id) {
  const d = await db(),
    row = await new Promise((resolve, reject) => {
      const q = d.transaction("duels").objectStore("duels").get(id);
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
  return row ? unpackReplay(row.bytes) : null;
}
// players (user, 2026-12-08, new replays only): 'pvp' when humans sit on both sides (PvP, 2v2 Draft; TagDuel sets
// humanSeats before start), else 'pve'. The replay downloader marks PvP files with it.
export function startRecording(engine, args) {
  const randomCards = randomCardsUsed(engine, args);
  engine.replayRecord = {
    format: "ygo-replay",
    version: 1,
    core: "ocgcore-wasm-0.1.2",
    build: replayVersion,
    at: Date.now(),
    players: engine.humanSeats?.includes(1) ? "pvp" : "pve",
    start: clone(args),
    responses: [],
    ended: false,
    ...(randomCards.length ? { randomCards } : {}),
  };
}
// Randomized cards (ids 191000000+, random-cards.js) exist only in the engine of their run: the replay keeps the ones its
// duel uses (decks, relic script, and ids those cards' scripts name), so Run History and flag review can replay it later.
// Without them the replay viewer stopped at the first randomized card's effect (flag 10b84ca9, Discord, Dec 13).
export function randomCardsUsed(engine, args) {
  const ids = new Set(),
    out = [],
    add = (c) => {
      const n = Number(c);
      if (Number.isInteger(n) && n >= 191000000 && n < 201000000) ids.add(n);
    };
  const scan = (text) => {
    for (const m of String(text || "").matchAll(/\b(?:19[1-9]|200)\d{6}\b/g))
      add(m[0]);
  };
  for (const k of [0, 1, 6, 7])
    for (const c of Array.isArray(args[k]) ? args[k] : []) add(c);
  for (const team of Array.isArray(args[10]) ? args[10] : [])
    for (const d of team || [])
      for (const c of [...(d?.main || []), ...(d?.extra || [])]) add(c);
  scan(args[8]);
  for (const id of ids) {
    const card = engine.cards?.get?.(id),
      data = engine.data?.[id],
      script = engine.scripts?.[`c${id}.lua`];
    if (!card || !data || !script) continue;
    out.push(clone({ card, data, script }));
    scan(script);
  }
  return out;
}
// The viewer's engine learns a replay's randomized cards as prepareEngine does in a run (on its own copy of the card table).
export function installRandomCards(engine, record) {
  const list = Array.isArray(record?.randomCards) ? record.randomCards : [];
  if (!list.length) return false;
  engine.data = { ...engine.data };
  for (const { card, data, script } of list) {
    engine.cards.set(card.id, card);
    engine.data[card.id] = data;
    engine.scripts[`c${card.id}.lua`] = script;
  }
  return true;
}
export function recordResponse(engine, response) {
  if (!engine.replayRecord) return;
  engine.replayRecord.responses.push(clone(response));
  if (engine.finished) engine.replayRecord.ended = true;
  clearTimeout(engine.replaySaveTimer);
  engine.replaySaveTimer = setTimeout(() => {
    void saveRecording(engine);
  }, 500);
}
export function saveRecording(engine) {
  clearTimeout(engine.replaySaveTimer);
  if (!engine.replayRecord || engine.replayRecord.noStore)
    return Promise.resolve();
  return storeReplay(engine.replayRecord).catch((e) =>
    console.warn("Replay storage:", e.message),
  );
}
// Bounded bundles reduce network round trips; each replay receives its own acknowledgement.
export async function sendReplayBatch(rows, request = fetch) {
  const ids = await Promise.all(rows.map((row) => hash(row.bytes)));
  const encode = (bytes) => {
    let text = "";
    for (const n of new Uint8Array(bytes)) text += String.fromCharCode(n);
    return btoa(text);
  };
  // text/plain makes uploads simple CORS requests (no OPTIONS preflight); the Worker reads the raw body either way.
  let response = await request(REPLAY_ENDPOINT + "/batch", {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
    body: JSON.stringify({ replays: rows.map((row) => encode(row.bytes)) }),
    signal: AbortSignal.timeout(60000),
  });
  let results;
  if (response.status === 404 || response.status === 405) {
    results = [];
    for (const row of rows) {
      const r = await request(REPLAY_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: row.bytes,
        signal: AbortSignal.timeout(20000),
      });
      results.push({
        status: r.status,
        ...(await r
          .json()
          .catch(() => ({ error: "Unreadable server response." }))),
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
    throw Error("The service did not confirm this replay bundle.");
  return results.map((result, i) =>
    result.ok && result.id === ids[i]
      ? { ...result, ok: true }
      : {
          ok: false,
          status: result.status,
          error: result.error || "The service did not confirm this replay.",
        },
  );
}
async function markUploaded(rows) {
  const d = await db();
  await new Promise((resolve, reject) => {
    const tx = d.transaction("duels", "readwrite"),
      s = tx.objectStore("duels");
    for (const row of rows) {
      const q = s.get(row.id);
      q.onsuccess = () => {
        if (q.result?.steps === row.steps && q.result?.ended === row.ended)
          s.put({ ...q.result, uploaded: true });
      };
    }
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () =>
      reject(tx.error || Error("Could not save upload progress."));
  });
}
export async function uploadReplays(progress = () => {}) {
  if (uploadBusy) return;
  uploadBusy = true;
  try {
    if (!uploadAllowed("replays")) {
      progress("Replays are not uploaded while mods are on.");
      return { uploaded: 0 };
    }
    await saveQueue;
    const all = await replayRows(),
      rows = all.filter((r) => !r.uploaded && !r.modded);
    if (!rows.length) {
      progress(
        all.length
          ? "All saved replays are already uploaded."
          : "No recorded duels yet. Play a duel first.",
      );
      return { uploaded: 0 };
    }
    let sent = 0;
    const errors = [];
    const oversized = rows.filter(
      (r) => r.bytes.byteLength >= MAX_REPLAY_BYTES,
    );
    if (oversized.length)
      errors.push("A replay exceeds the 100 kB upload limit.");
    let done = oversized.length;
    for (const valid of replayBundles(
      rows.filter((r) => r.bytes.byteLength < MAX_REPLAY_BYTES),
    )) {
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
        if (results.some((r) => quotaExhausted(r.status, r.error))) break;
      }
    }
    const pending = rows.length - sent;
    progress(
      pending
        ? `Uploaded ${sent} of ${rows.length} replays. ${pending} remain saved for retry. ${errors[0] || "Please try again."}`
        : `Uploaded ${sent} replay${sent === 1 ? "" : "s"}. Thank you!`,
    );
    return { uploaded: sent, pending, errors };
  } finally {
    uploadBusy = false;
  }
}

export function captureBehaviour(record, context = {}) {
  if (!record) throw Error("No replay is available for this duel yet.");
  const copy = clone(record);
  delete copy.noStore;
  return { record: copy, context: clone(context), at: Date.now() };
}
// Flags have their own durable outbox; duel journal retention never evicts them.
async function flagTransaction(action) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction("flags", "readwrite");
    action(tx.objectStore("flags"));
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || Error("Flag storage aborted."));
  });
}
export async function pendingBehaviourFlags() {
  const d = await db();
  return new Promise((resolve, reject) => {
    const q = d.transaction("flags").objectStore("flags").getAll();
    q.onsuccess = () => resolve(q.result.sort((a, b) => a.at - b.at));
    q.onerror = () => reject(q.error);
  });
}
let flagSendQueue = Promise.resolve();
export function sendUnsentFlags() {
  const task = flagSendQueue.then(async () => {
    if (!uploadAllowed("flags"))
      return { ok: true, sent: 0, pending: 0, error: null };
    const rows = await pendingBehaviourFlags();
    let sent = 0;
    const errors = [];
    for (const row of rows) {
      try {
        if (row.bytes.byteLength >= MAX_REPLAY_BYTES)
          throw Error(REPLAY_TOO_LARGE);
        const response = await fetch(REPLAY_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: row.bytes,
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) {
          const detail = await response.json().catch(() => null);
          const error = Error(
            detail?.error ||
              `Report upload failed (${response.status}). Your flag remains saved for retry.`,
          );
          error.serviceUnavailable = quotaExhausted(
            response.status,
            detail?.error,
            detail,
          );
          throw error;
        }
        const result = await response.json();
        if (!result.ok || result.id !== row.id)
          throw Error("The service did not confirm this report.");
        await flagTransaction((store) => store.delete(row.id));
        sent++;
      } catch (error) {
        errors.push(error.message);
        if (error.serviceUnavailable) break;
      }
    }
    return {
      ok: errors.length === 0,
      sent,
      pending: rows.length - sent,
      error: errors[0] || null,
    };
  });
  flagSendQueue = task.catch(() => {});
  return task;
}
export async function uploadBehaviour(capture, description) {
  if (!uploadAllowed("flags"))
    throw Error("Behaviour reports are off while mods are on.");
  const text = String(description || "").trim();
  if (!text || text.length > 2000)
    throw Error("Describe the behaviour in 1-2,000 characters.");
  const record = clone(capture.record);
  record.behaviourReport = {
    ...capture.context,
    version: 1,
    description: text,
    at: capture.at,
    step: record.responses.length,
  };
  const bytes = await packReplay(record),
    id = await hash(bytes);
  try {
    await flagTransaction((store) => store.put({ id, at: capture.at, bytes }));
  } catch {
    throw Error(
      "Could not save this flag on your device. Keep this window open and retry.",
    );
  }
  const result = await sendUnsentFlags();
  return { ...result, id, saved: true };
}
