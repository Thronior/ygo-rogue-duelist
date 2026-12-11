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
// A replay file is gzipped JSON; BigInts are stored as {"$bigint": "<digits>"}.
const parse = bytes =>
  JSON.parse(gunzipSync(bytes), (k, v) =>
    v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && '$bigint' in v
      ? BigInt(v['$bigint'])
      : v
  );
// The CPU's settings from a replay: the "-- SHADOW_RUN_AI {json}" line of the recorded relic/curse Lua (start[8]).
// rec.start is the argument list of DuelEngine.start (engine.js): [1] the CPU's Main Deck, [7] its Extra Deck,
// [8] the passive Lua, [10] Tag teams.
const aiOf = start => {
  const line = String(start[8] || '')
    .split('\n')
    .find(l => l.startsWith('-- SHADOW_RUN_AI '));
  try {
    return line ? JSON.parse(line.slice(17)) : null;
  } catch {
    return null;
  }
};

// The main thread gathers the replay files and splits them among worker threads (the else branch below), each of
// which replays its share in its own engine and sends back { cpu, skipped } counts.
if (isMainThread) {
  const args = process.argv.slice(2),
    opt = (name, fallback) => {
      const i = args.indexOf(name);
      return i >= 0 ? args[i + 1] : fallback;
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
  for (const d of fs.readdirSync(exportsDir)) {
    const index = path.join(exportsDir, d, 'index.jsonl');
    if (!fs.existsSync(index)) continue;
    for (const line of fs.readFileSync(index, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const r = JSON.parse(line);
      latest = Math.max(latest, r.received || 0);
      if (!rows.has(r.id))
        rows.set(r.id, { file: path.join(exportsDir, d, r.replay_file), received: r.received, ended: r.ended });
    }
  }
  const from = latest - days * 86400000,
    jobs = [...rows.values()].filter(r => r.received >= from && r.ended && fs.existsSync(r.file)).map(r => r.file);
  let progress = 0;
  const began = Date.now();
  const n = Math.max(1, Math.min(8, os.cpus().length - 1)),
    parts = Array.from({ length: n }, (_, i) => jobs.filter((_, j) => j % n === i));
  console.log(
    `${jobs.length} finished replays from ${new Date(from).toISOString()} to ${new Date(latest).toISOString()}, ${n} workers`
  );
  const results = await Promise.all(
    parts.map(
      files =>
        new Promise((resolve, reject) => {
          const w = new Worker(fileURLToPath(import.meta.url), { workerData: { files, known } });
          w.on('message', m => {
            if (m.progress) {
              progress += m.progress;
              console.log(`${progress}/${jobs.length} replays read (${Math.round((Date.now() - began) / 1000)} s)`);
              return;
            }
            resolve(m);
          });
          w.on('error', reject);
        })
    )
  );
  const cpu = {},
    skipped = {};
  let counted = 0;
  for (const r of results) {
    for (const [k, n] of Object.entries(r.cpu)) {
      const [tier, key] = k.split('/');
      const row = (cpu['t' + tier] ||= {});
      row[key] = (row[key] || 0) + n;
      counted += n;
    }
    for (const [k, n] of Object.entries(r.skipped)) skipped[k] = (skipped[k] || 0) + n;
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
    decks = new Map(known.decks.map(d => [d.main.join(',') + '|' + d.extra.join(','), d])),
    cpu = {},
    skipped = {},
    skip = k => {
      skipped[k] = (skipped[k] || 0) + 1;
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
      const f = files[next++];
      reads.set(
        f,
        fs.promises.readFile(f).catch(() => null)
      );
    }
  };
  for (const file of files) {
    fill();
    const bytes = await reads.get(file);
    reads.delete(file);
    if (++done % 1000 === 0) parentPort.postMessage({ progress: 1000 });
    let rec;
    try {
      rec = parse(bytes);
    } catch {
      skip('unreadable');
      continue;
    }
    const s = rec.start,
      ai = aiOf(s);
    if (!Array.isArray(s) || !ai) {
      skip('not a campaign duel');
      continue;
    }
    if (s[10]) {
      skip('tag');
      continue;
    }
    if (ai.expertOpponent) {
      skip('special duel');
      continue;
    }
    const deck = decks.get(
      [...s[1]].sort((a, b) => a - b).join(',') + '|' + [...(s[7] || [])].sort((a, b) => a - b).join(',')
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
      engine.start(...s);
      engine.replayRecord = null;
      for (const response of rec.responses) {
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
