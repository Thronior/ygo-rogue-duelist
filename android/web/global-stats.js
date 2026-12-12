// Play statistics: the player's own lifetime counters, the anonymous counts sent to the stats Worker, and the global
// and CPU numbers the Stats screens read.
// Local lifetime counters are never uploaded. Network statistics contain increments only.
// The address comes from multiplayer-config.json, through the generated official-build.js (SELF-HOSTING.md).
import { servers } from './servers.js';
// Imported by mobile.js (Settings, the Stats screens and the places that record runs and duels).
// localStorage keys below are save data; the names must stay:
//   ygo-usage-stats-enabled   the player's choice to send anonymous statistics ('false' = off)
//   ygo-global-stats-v1       the player's own lifetime counters + ids of events already counted (never uploaded)
//   ygo-stats-batches-v2      the upload queue: counts waiting to go out and the one batch being retried
const endpoint = servers.stats + '/v2/stats';
const CONSENT = 'ygo-usage-stats-enabled',
  personalKey = 'ygo-global-stats-v1',
  queueKey = 'ygo-stats-batches-v2';
// The plain counters the stats Worker adds up.
const fields = ['runs', 'duels', 'wins', 'losses', 'seconds', 'firstTimePlayers'];
const empty = () => Object.fromEntries(fields.map(field => [field, 0]));
// Event tokens remembered in saved.seen, so an event is never counted twice.
const SEEN_LIMIT = 1000;
// Highest duelist number (player character or CPU opponent) a result may name.
const MAX_DUELIST_ID = 999;
// Results per batch, the Worker's limits: run (Character and relic) results and CPU results.
const MAX_RESULTS_PER_BATCH = 32;
const MAX_CPU_RESULTS_PER_BATCH = 16;
// Milliseconds before an upload is aborted, and before a Stats screen read gives up.
const UPLOAD_TIMEOUT = 8000;
const FETCH_TIMEOUT = 10000;
// Play time: the clock ticks every minute (ms) and counts only while the player touched something in the last
// 2 minutes (ms).
const PLAY_TICK = 60000;
const INPUT_IDLE_LIMIT = 120000;
// Parsed JSON from localStorage, or null when missing, broken or blocked.
const read = storageKey => {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || 'null');
  } catch {
    return null;
  }
};
// Discord Dec 9 (Chris, iPhone): Settings failed with "null is not an object (evaluating 'localStorage.getItem')".
// True unless the player switched statistics off (also true when storage is blocked).
export const statsEnabled = () => {
  try {
    return localStorage.getItem(CONSENT) !== 'false';
  } catch {
    return true;
  }
};
// saved = {counts, seen (the last 1000 event tokens, so an event is never counted twice), playUntil (play time
// already counted, ms)}. controller aborts a request in flight.
let controller = null,
  saved = read(personalKey);
if (!saved?.counts || !Array.isArray(saved.seen)) saved = { counts: empty(), seen: [] };
// Preserve personal counters and event deduplication, but discard the old network identity.
saved = { counts: saved.counts, seen: saved.seen, playUntil: saved.playUntil || 0 };
// Re-reads the saved counters, since another tab may have changed them.
const refreshPersonal = () => {
  const latest = read(personalKey);
  if (latest?.counts && Array.isArray(latest.seen))
    saved = { counts: latest.counts, seen: latest.seen, playUntil: latest.playUntil || 0 };
};
let queue = read(queueKey) || { pending: empty(), batch: null },
  queueTail = Promise.resolve();
// Runs a queue change one at a time, also across tabs (Web Locks when the browser has them), re-reading the queue first.
function withQueue(task) {
  const run = () => {
    queue = read(queueKey) || { pending: empty(), batch: null };
    return task();
  };
  const work = queueTail.then(() =>
    globalThis.navigator?.locks ? navigator.locks.request('ygo-stats-batches-v2', run) : run()
  );
  queueTail = work.catch(() => {});
  return work;
}
// Statistics are never recorded or sent from a local test server.
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
// Modded play (user, 2026-12-08): only the worldwide counters (players, play time, runs, duels, wins, losses) may join
// the vanilla stats; Character, CPU and relic results stay out unless every mod only changes looks (mod-loader.js
// resultsAllowed). A Mod Maker test sends nothing. mobile.js sets the rules, so this file needs no mod imports.
let countsAllowed = () => true,
  resultsAllowed = () => true;
// mobile.js passes {counts(), results()}: whether mods allow counters and per-character/CPU/relic results to count.
export function setUploadRules(rules) {
  countsAllowed = rules?.counts || countsAllowed;
  resultsAllowed = rules?.results || resultsAllowed;
}
// Request savings (user, 2026-11-14): a batch goes out at most every 30 minutes (was 10), and one holding only play time
// waits until it is an hour old unless a duel or run result joins it. Nothing is dropped: counts wait in localStorage.
const syncInterval = 1800000,
  secondsOnlyWait = 3600000,
  batchLifetime = 7 * 86400000;
// active() says whether the game is being played (for play time); nextSync is the earliest time for the next upload.
let active = () => false,
  busy = false,
  last = Date.now(),
  input = Date.now(),
  nextSync = Date.now() + syncInterval,
  started = false;
// Saves the player's own counters.
const store = () => {
  try {
    localStorage.setItem(personalKey, JSON.stringify(saved));
  } catch {}
};
// Saves the upload queue; false when storage refused (then nothing is sent).
const storeQueue = () => {
  try {
    localStorage.setItem(queueKey, JSON.stringify(queue));
    return true;
  } catch {
    return false;
  }
};
// Saves the choice; switching off also cancels a request in flight and drops everything still waiting to be sent.
export function setStatsEnabled(value) {
  localStorage.setItem(CONSENT, value ? 'true' : 'false');
  if (!value) {
    controller?.abort();
    void withQueue(() => {
      queue = { pending: empty(), batch: null };
      storeQueue();
    });
  }
}

// Counts one run, duel, win or loss. `id` identifies the event so it is counted only once.
export function recordStat(kind, id) {
  if (local || !countsAllowed() || !['runs', 'duels', 'wins', 'losses'].includes(kind) || !id) return;
  void withQueue(() => {
    refreshPersonal();
    const token = kind + ':' + id;
    if (saved.seen.includes(token)) return;
    saved.seen.push(token);
    if (saved.seen.length > SEEN_LIMIT) saved.seen.splice(0, saved.seen.length - SEEN_LIMIT);
    saved.counts[kind] = (saved.counts[kind] || 0) + 1;
    store();
    if (statsEnabled()) {
      queue.pending[kind] = (queue.pending[kind] || 0) + 1;
      storeQueue();
    }
  });
  void syncStats();
}
// Character Stats: each finished run once, by character and challenge level. A run is won when its first loop is
// cleared, and dying in a later loop keeps it a win; it is lost only when it ends inside the first loop.
// The result token for a finished run ("<character>:<challenge level>:w|l"), or null when the run does not count.
export function runResult(run) {
  // Easy runs (easy_mode.py) stay out of the per-duelist and relic win rates.
  if (!run || run.secret_challenge || run.easy || run.history_mode === 'tag') return null;
  const character = Number(run.character),
    level = Number(run.challenge_level ?? 0),
    looped = Number(run.loop) > 0;
  if (
    !Number.isInteger(character) ||
    character < 0 ||
    character > MAX_DUELIST_ID ||
    !Number.isInteger(level) ||
    level < -1 ||
    level > 6
  )
    return null;
  if (run.stage === 'complete' || (run.stage === 'gameover' && looped)) return `${character}:${level}:w`;
  return run.stage === 'gameover' ? `${character}:${level}:l` : null;
}
// Global relic stats: the same finished run once more per relic it ended with, as "r:relic:w|l" (2026-11-03).
// One token per relic the finished run ended with.
export function relicResults(run) {
  const result = runResult(run);
  if (!result) return [];
  const outcome = result.slice(-1);
  return [...new Set(run.artifacts || [])].filter(id => /^[a-z0-9_]{1,40}$/.test(id)).map(id => `r:${id}:${outcome}`);
}
// Queues a finished run's results for the Character and relic stats, once per run.
export function recordRunResult(run) {
  const result = runResult(run),
    id = run?.started_at || run?.history_id;
  if (local || !result || !id || !resultsAllowed()) return;
  void withQueue(() => {
    refreshPersonal();
    const token = 'result:' + id;
    if (saved.seen.includes(token)) return;
    saved.seen.push(token);
    if (saved.seen.length > SEEN_LIMIT) saved.seen.splice(0, saved.seen.length - SEEN_LIMIT);
    store();
    if (statsEnabled()) {
      const results = (queue.pending.results ||= {});
      for (const token of [result, ...relicResults(run)]) results[token] = (results[token] || 0) + 1;
      storeQueue();
    }
  });
  void syncStats();
}
// CPU Stats (user, 2026-11-24): each finished solo duel against a CPU once, as "opponent:tier:character:w|l" (w = the
// player won). The campaign sets duel.cpu_tier only for duels that count (campaign_expansion.py: not Tag, easy runs,
// the shopkeeper's secret, Fallen Collectors or the loop challenge). Nothing else is sent: no player, run or device ID.
// It rides in the next stats batch with the duel counters, so it costs no request of its own.
// Result token for a duel; null when it must not count (bad ids, same duelist on both sides, unknown tier 0-4).
export function cpuResult(duel, character, won) {
  const opponent = Number(duel?.opponent),
    tier = duel?.cpu_tier,
    characterNumber = Number(character);
  if (
    !Number.isInteger(opponent) ||
    opponent < 0 ||
    opponent > MAX_DUELIST_ID ||
    ![0, 1, 2, 3, 4].includes(tier) ||
    !Number.isInteger(characterNumber) ||
    characterNumber < 0 ||
    characterNumber > MAX_DUELIST_ID ||
    characterNumber === opponent
  )
    return null;
  return `${opponent}:${tier}:${characterNumber}:${won ? 'w' : 'l'}`;
}
// Queues a finished CPU duel's result, once per duel id.
export function recordCpuResult(duel, character, won) {
  const result = cpuResult(duel, character, won);
  if (local || !result || !duel?.id || !resultsAllowed()) return;
  void withQueue(() => {
    refreshPersonal();
    const token = 'cpu:' + duel.id;
    if (saved.seen.includes(token)) return;
    saved.seen.push(token);
    if (saved.seen.length > SEEN_LIMIT) saved.seen.splice(0, saved.seen.length - SEEN_LIMIT);
    store();
    if (statsEnabled()) {
      const cpu = (queue.pending.cpu ||= {});
      cpu[result] = (cpu[result] || 0) + 1;
      storeQueue();
    }
  });
}
// Tries to upload now (it still waits for the timing rules in syncBatch).
export function syncStats() {
  return withQueue(syncBatch);
}
// Moves the waiting counts into one batch and uploads it. A batch with a batchId is kept and resent until the
// Worker accepts it (the Worker uses the id to ignore a repeat), and is dropped after batchLifetime.
async function syncBatch() {
  if (local || !statsEnabled() || busy || Date.now() < Math.max(nextSync, queue.nextSyncAt || 0)) return;
  if (queue.batch && queue.batch.expiresAt <= Date.now()) {
    queue.batch = null;
    storeQueue();
  }
  if (!queue.batch) {
    // Run results ride along with the counters, at most 32 per batch (the Worker's limit); any rest waits.
    const results = Object.entries(queue.pending.results || {}),
      sent = Object.fromEntries(results.slice(0, MAX_RESULTS_PER_BATCH)),
      rest = Object.fromEntries(results.slice(MAX_RESULTS_PER_BATCH));
    // CPU results likewise, at most 16 per batch.
    const cpu = Object.entries(queue.pending.cpu || {}),
      cpuSent = Object.fromEntries(cpu.slice(0, MAX_CPU_RESULTS_PER_BATCH)),
      cpuRest = Object.fromEntries(cpu.slice(MAX_CPU_RESULTS_PER_BATCH));
    if (!fields.some(field => queue.pending[field] > 0) && !results.length && !cpu.length) return;
    if (!results.length && !cpu.length && !fields.some(field => field !== 'seconds' && queue.pending[field] > 0)) {
      if (!queue.secondsSince) {
        queue.secondsSince = Date.now();
        storeQueue();
        return;
      }
      if (Date.now() - queue.secondsSince < secondsOnlyWait) return;
    }
    delete queue.secondsSince;
    queue.batch = {
      batchId: crypto.randomUUID(),
      expiresAt: Date.now() + batchLifetime,
      counts: Object.fromEntries(fields.map(field => [field, queue.pending[field] || 0])),
      ...(results.length ? { results: sent } : {}),
      ...(cpu.length ? { cpu: cpuSent } : {})
    };
    queue.pending = {
      ...empty(),
      ...(results.length > MAX_RESULTS_PER_BATCH ? { results: rest } : {}),
      ...(cpu.length > MAX_CPU_RESULTS_PER_BATCH ? { cpu: cpuRest } : {})
    };
  }
  // Persist the exact retry payload before sending; never regenerate a lost acknowledgement.
  nextSync = Date.now() + syncInterval;
  queue.nextSyncAt = nextSync;
  if (!storeQueue()) return;
  const batch = queue.batch;
  busy = true;
  controller = new AbortController();
  const timer = setTimeout(() => controller?.abort(), UPLOAD_TIMEOUT);
  // text/plain keeps the upload a CORS simple request, so it costs no OPTIONS preflight.
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(batch),
      signal: controller.signal
    });
    if (!response.ok) throw Error('Stats unavailable');
    if (queue.batch === batch) {
      queue.batch = null;
      storeQueue();
    }
  } catch {
  } finally {
    clearTimeout(timer);
    controller = null;
    busy = false;
  }
}
// CPU Stats tab: per-opponent records by tier, one opponent's record per player character, or (Character Stats) one
// player character's record per opponent. Read on demand only.
// Reads the CPU win rates from the stats Worker.
export async function fetchCpuStats(opponent = null, character = null) {
  const response = await fetch(
    servers.stats +
      '/v2/cpu-stats' +
      (opponent !== null
        ? '?opponent=' + encodeURIComponent(opponent)
        : character !== null
          ? '?character=' + encodeURIComponent(character)
          : ''),
    { signal: AbortSignal.timeout(FETCH_TIMEOUT), cache: 'no-store' }
  );
  if (!response.ok) throw Error('CPU stats are temporarily unavailable.');
  return response.json();
}
// The wins and losses behind a Stats win rate, shown on hover (title) and on tap (CITYDRIVER, Discord 2026-11-27: "can I
// see the total wins and losses on the new stats screen somewhere?"). cpu: counted from the CPU's side, like the CPU win
// rates. English; i18n.js translates the title and the toast (tools/i18n/add_nov27_stats_terms.py).
export function winLossText(wins, losses, cpu = false) {
  const count = value => Math.max(0, Number(value) || 0).toLocaleString();
  return (cpu ? 'CPU wins: {0} · CPU losses: {1}' : 'Wins: {0} · Losses: {1}')
    .replace('{0}', count(wins))
    .replace('{1}', count(losses));
}
// Attributes for a figure that shows its record: the hover title, and data-do="stats-wl" so a tap shows it (mobile.js).
export const winLossAttrs = (wins, losses, cpu = false) => {
  const text = winLossText(wins, losses, cpu).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `data-do="stats-wl" data-wl="${text}" title="${text}"`;
};
// The player's own total play time in seconds (local only).
export function personalPlaySeconds() {
  refreshPersonal();
  return Math.max(0, Number(saved.counts.seconds) || 0);
}
// Reads the worldwide totals from the stats Worker.
export async function fetchStats() {
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(FETCH_TIMEOUT), cache: 'no-store' });
  if (!response.ok) throw Error('Global stats are temporarily unavailable.');
  return response.json();
}
// Starts the play-time clock and the periodic upload. `isActive()` tells whether the game is in play. Runs once.
export function startStats(isActive) {
  active = isActive;
  if (started) return;
  started = true;
  store();
  document.addEventListener(
    'game-startup-ready',
    event => {
      if (event.detail?.newDevice && !local)
        void withQueue(() => {
          if (localStorage.getItem('ygo-first-launch-counted-v2')) return;
          localStorage.setItem('ygo-first-launch-counted-v2', 'true');
          if (statsEnabled() && countsAllowed()) {
            queue.pending.firstTimePlayers = 1;
            storeQueue();
          }
        });
    },
    { once: true }
  );
  document.addEventListener('visibilitychange', () => {
    last = Date.now();
    input = Date.now();
  });
  for (const event of ['pointerdown', 'keydown', 'touchstart'])
    document.addEventListener(event, () => (input = Date.now()), { passive: true });
  // Every minute: add up to 60 s of play time if the page is visible and the player touched something in the last
  // 2 minutes, then try an upload.
  setInterval(() => {
    const now = Date.now(),
      previous = last;
    last = now;
    if (!local && !document.hidden && active() && now - input < INPUT_IDLE_LIMIT) {
      void withQueue(() => {
        refreshPersonal();
        const seconds = Math.max(0, Math.min(60, Math.floor((now - Math.max(previous, saved.playUntil || 0)) / 1000)));
        if (!seconds) return;
        saved.counts.seconds = (saved.counts.seconds || 0) + seconds;
        saved.playUntil = now;
        store();
        if (statsEnabled() && countsAllowed()) {
          queue.pending.seconds = (queue.pending.seconds || 0) + seconds;
          storeQueue();
        }
      });
    }
    void syncStats();
  }, PLAY_TICK);
  void syncStats();
}
// Counts a Tag room's run, duels and results from its view; only seat 0 reports so a pair is counted once.
export function observeTagStats(view) {
  if (view.seat !== 0 || view.phase === 'lobby') return;
  const id = view.run?.started_at;
  if (!id) return;
  recordStat('runs', 'tag:' + id);
  if (view.phase === 'duel' && view.duel?.mode !== 'pvp')
    recordStat('duels', 'tag:' + id + ':' + ((view.run.loop || 0) + 1) + ':' + ((view.run.round || 0) + 1));
  for (const row of view.run?.timeline || []) {
    const key = 'tag:' + id + ':' + row.loop + ':' + row.duel;
    recordStat('duels', key);
    recordStat(row.won ? 'wins' : 'losses', key);
  }
}
