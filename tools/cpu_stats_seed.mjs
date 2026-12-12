// CPU Stats seed (user, 2026-11-24: "use player submitted replays from the last 3 days to already fill the stats").
// Reads downloaded replay exports (download_replays.py folders), keeps the finished solo duels of the last N days and
// writes their results in the stats Worker's CPU row format, for its one-time seed (multiplayer/global-stats/cpu-seed.mjs).
//   runtime/ai/node.exe tools/cpu_stats_seed.mjs "D:/Codex Exports/Replay exports" [--days 3] [--out multiplayer/global-stats/cpu-seed.mjs]
// A replay holds no names, so each duel is identified from what it does hold:
//  - opponent and tier: the CPU's exact deck (main + Extra), matched to today's decks (tools/cpu_stats_seed.py). A deck
//    that changed since, a Fallen Collector's or a loop challenge deck matches nothing and is skipped;
//  - player character: the run's first relic, its starting relic (every character and loadout has its own). Skipped at
//    Challenge Level -1 (no starting relic) and when the first relic starts no run;
//  - winner: the recorded answers are played again in today's engine. A duel that no longer replays the same is skipped.
// Tag duels (team decks), the shopkeeper's secret and loop challenges (expertOpponent) and unfinished duels are skipped.
// Nothing about the player leaves this file: only "opponent:character:w|l" counts per tier.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const AI_LINE_PREFIX_LENGTH = 17; // '-- SHADOW_RUN_AI '.length
// Indexes in the argument list of DuelEngine.start (record.start, see aiOf below).
const START_MAIN_DECK = 1;
const START_EXTRA_DECK = 7;
const START_PASSIVE_LUA = 8;
const START_TAG_TEAMS = 10;
const MS_PER_DAY = 86400000; // 24 * 60 * 60 * 1000
const MAX_WORKERS = 8; // worker threads at most (one core is left for the main thread)
const PROGRESS_EVERY = 1000; // replays between progress messages from a worker
// A replay file is gzipped JSON; BigInts are stored as {"$bigint": "<digits>"}.
const parse = bytes =>
  JSON.parse(gunzipSync(bytes), (key, value) =>
    value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 1 && '$bigint' in value
      ? BigInt(value['$bigint'])
      : value
  );
// The CPU's settings from a replay: the "-- SHADOW_RUN_AI {json}" line of the recorded relic/curse Lua (start[8]).
// record.start is the argument list of DuelEngine.start (engine.js): [1] the CPU's Main Deck, [7] its Extra Deck,
// [8] the passive Lua, [10] Tag teams.
const aiOf = start => {
  const line = String(start[START_PASSIVE_LUA] || '')
    .split('\n')
    .find(candidate => candidate.startsWith('-- SHADOW_RUN_AI '));
  try {
    return line ? JSON.parse(line.slice(AI_LINE_PREFIX_LENGTH)) : null;
  } catch {
    return null;
  }
};

// The main thread gathers the replay files and splits them among worker threads (the else branch below), each of
// which replays its share in its own engine and sends back { cpu, skipped } counts.
if (isMainThread) {
  const args = process.argv.slice(2),
    opt = (name, fallback) => {
      const index = args.indexOf(name);
      return index >= 0 ? args[index + 1] : fallback;
    };
  const exportsDir = args[0],
    days = Number(opt('--days', 3)),
    out = path.resolve(root, opt('--out', 'multiplayer/global-stats/cpu-seed.mjs'));
  if (!exportsDir) throw Error('Usage: cpu_stats_seed.mjs <replay exports folder> [--days 3] [--out file]');
  const python = fs.existsSync(root + 'python/python.exe') ? root + 'python/python.exe' : 'python';
  const known = JSON.parse(
    execFileSync(python, ['-B', root + 'tools/cpu_stats_seed.py'], { cwd: root, maxBuffer: 64 << 20 }).toString()
  );
  // Every export folder, newest copy of each replay once.
  const rows = new Map();
  let latest = 0;
  for (const folder of fs.readdirSync(exportsDir)) {
    const index = path.join(exportsDir, folder, 'index.jsonl');
    if (!fs.existsSync(index)) continue;
    for (const line of fs.readFileSync(index, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const entry = JSON.parse(line);
      latest = Math.max(latest, entry.received || 0);
      if (!rows.has(entry.id))
        rows.set(entry.id, {
          file: path.join(exportsDir, folder, entry.replay_file),
          received: entry.received,
          ended: entry.ended
        });
    }
  }
  const from = latest - days * MS_PER_DAY,
    jobs = [...rows.values()]
      .filter(replay => replay.received >= from && replay.ended && fs.existsSync(replay.file))
      .map(replay => replay.file);
  let progress = 0;
  const began = Date.now();
  const workerCount = Math.max(1, Math.min(MAX_WORKERS, os.cpus().length - 1)),
    parts = Array.from({ length: workerCount }, (_, index) => jobs.filter((_, j) => j % workerCount === index));
  console.log(
    `${jobs.length} finished replays from ${new Date(from).toISOString()} to ${new Date(latest).toISOString()}, ${workerCount} workers`
  );
  const results = await Promise.all(
    parts.map(
      files =>
        new Promise((resolve, reject) => {
          const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { files, known } });
          worker.on('message', message => {
            if (message.progress) {
              progress += message.progress;
              console.log(`${progress}/${jobs.length} replays read (${Math.round((Date.now() - began) / 1000)} s)`);
              return;
            }
            resolve(message);
          });
          worker.on('error', reject);
        })
    )
  );
  const cpu = {},
    skipped = {};
  let counted = 0;
  for (const result of results) {
    for (const [cpuKey, count] of Object.entries(result.cpu)) {
      const [tier, key] = cpuKey.split('/');
      const row = (cpu['t' + tier] ||= {});
      row[key] = (row[key] || 0) + count;
      counted += count;
    }
    for (const [reason, count] of Object.entries(result.skipped)) skipped[reason] = (skipped[reason] || 0) + count;
  }
  const seed = {
    note: 'One-time CPU Stats seed from player-submitted replays (tools/cpu_stats_seed.mjs). Counts only: "opponent:character:w|l" per tier, w = the player won.',
    from: new Date(from).toISOString(),
    to: new Date(latest).toISOString(),
    duels: counted,
    skipped,
    cpu
  };
  // A module, so the Worker bundles it as is (worker.mjs imports it) and adds it once (migration:cpu-seed-v1).
  fs.writeFileSync(
    out,
    '// Generated by tools/cpu_stats_seed.mjs. The stats Worker adds it once (migration:cpu-seed-v1); a new file after that deploy changes nothing.\nexport default ' +
      JSON.stringify(seed) +
      ';\n'
  );
  console.log(`${counted} duels counted -> ${path.relative(root, out)}`, skipped);
} else {
  const web = pathToFileURL(root + 'android/web/').href,
    { DuelEngine } = await import(web + 'engine.js');
  const read = name => JSON.parse(fs.readFileSync(root + 'android/web/' + name, 'utf8')),
    meta = read('content.json');
  const engine = await new DuelEngine([...meta.cards, ...(meta.tokenCards || [])]).init([
    read('engine-data.json'),
    read('scripts.json')
  ]);
  const { known } = workerData,
    decks = new Map(
      known.decks.map(knownDeck => [knownDeck.main.join(',') + '|' + knownDeck.extra.join(','), knownDeck])
    ),
    cpu = {},
    skipped = {},
    skip = reason => {
      skipped[reason] = (skipped[reason] || 0) + 1;
    };
  // Reading tens of thousands of small files one by one waits on the disk (about 115 ms each, twice the replay itself),
  // so up to 48 reads are kept in flight while duels replay.
  const files = workerData.files,
    reads = new Map(),
    READ_AHEAD = 48;
  let next = 0,
    done = 0;
  // Tops up the read-ahead queue.
  const fill = () => {
    while (next < files.length && reads.size < READ_AHEAD) {
      const nextFile = files[next++];
      reads.set(
        nextFile,
        fs.promises.readFile(nextFile).catch(() => null)
      );
    }
  };
  for (const file of files) {
    fill();
    const bytes = await reads.get(file);
    reads.delete(file);
    if (++done % PROGRESS_EVERY === 0) parentPort.postMessage({ progress: PROGRESS_EVERY });
    let record;
    try {
      record = parse(bytes);
    } catch {
      skip('unreadable');
      continue;
    }
    const startArgs = record.start,
      ai = aiOf(startArgs);
    if (!Array.isArray(startArgs) || !ai) {
      skip('not a campaign duel');
      continue;
    }
    if (startArgs[START_TAG_TEAMS]) {
      skip('tag');
      continue;
    }
    if (ai.expertOpponent) {
      skip('special duel');
      continue;
    }
    const deck = decks.get(
      [...startArgs[START_MAIN_DECK]].sort((a, b) => a - b).join(',') +
        '|' +
        [...(startArgs[START_EXTRA_DECK] || [])].sort((a, b) => a - b).join(',')
    );
    if (!deck) {
      skip('deck not current');
      continue;
    }
    const first = ai.activeRelics?.[0]?.[0],
      owners = known.startingRelics[first] || [];
    if (ai.challengeLevel === -1 || owners.length !== 1) {
      skip('character unknown');
      continue;
    }
    const character = owners[0];
    if (character === deck.opponent) {
      skip('mirror');
      continue;
    }
    let winner = null;
    try {
      engine.start(...startArgs);
      engine.replayRecord = null;
      for (const response of record.responses) {
        if (engine.finished) break;
        engine.respond(response);
      }
      winner = engine.finished?.player;
    } catch {
      winner = null;
    }
    try {
      engine.destroy();
    } catch {}
    if (winner !== 0 && winner !== 1) {
      skip('replays differently');
      continue;
    }
    const key = deck.tier + '/' + deck.opponent + ':' + character + ':' + (winner === 0 ? 'w' : 'l');
    cpu[key] = (cpu[key] || 0) + 1;
  }
  parentPort.postMessage({ cpu, skipped });
}
