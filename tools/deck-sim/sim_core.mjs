// Shared core for the deck balance simulator: deck loading, worker pool, tallies and saved reports.
// Used by deck_sim.mjs (terminal) and deck_sim_ui.mjs (local web UI). Dev tool only.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { exportTierImages } from "./tier_images.mjs";
import { exportCustomImage } from "./custom_image.mjs";
import {
  rateOf,
  pct,
  fmtTime,
  seedFor,
  tierCounts,
  tierCountText,
  tally,
  csvCell,
  csvRate,
  parseYdkText,
  decklistToYdk,
  pruneScripts,
  fullJobs,
  customJobs,
  fullReport,
  customReport,
  reportStamp,
  customKind,
} from "./sim_shared.mjs";

export { rateOf, pct, fmtTime, decklistToYdk };

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..", "..");
export const SETTINGS_FILE = path.join(HERE, "settings.json");
export const DEFAULT_SETTINGS = {
  // true: read the campaign's active opponent decks (Python content + data/decks/*.ydk) on every run.
  // false: use the packaged catalog in android/web/public/content.json (what the last build shipped).
  useActiveGameDecks: true,
  // Full list only: also play the Tier 4 (Endless) pool, its 55 decks against each other (user, 2026-11-24).
  includeTier4: false,
  // Full list: duels per pairing within a tier. Custom entry: duels against each opponent deck.
  gamesPerMatchup: 50,
  customGamesPerMatchup: 10,
  // A duel still running after this many turns is scored as a draw.
  maxTurns: 80,
  maxDecisionsPerDuel: 10000,
  // 0 = automatic (CPU threads - 1, limited by free memory).
  workers: 0,
  outputFolder: "exports/deck-sim",
};

export function loadSettings() {
  let saved = {};
  if (fs.existsSync(SETTINGS_FILE))
    saved = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
  else
    fs.writeFileSync(
      SETTINGS_FILE,
      JSON.stringify(DEFAULT_SETTINGS, null, 2) + "\n",
    );
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveSettings(changes) {
  const next = { ...loadSettings() };
  for (const key of Object.keys(DEFAULT_SETTINGS))
    if (key in changes) {
      const value = changes[key];
      if (typeof DEFAULT_SETTINGS[key] === "boolean") next[key] = !!value;
      else if (typeof DEFAULT_SETTINGS[key] === "number") {
        const n = Math.floor(Number(value));
        if (!Number.isFinite(n) || n < (key === "workers" ? 0 : 1))
          throw new Error(
            `${key} must be a whole number${key === "workers" ? " (0 = automatic)" : " of 1 or more"}.`,
          );
        next[key] = n;
      }
    }
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2) + "\n");
  return next;
}

function pythonExe() {
  const bundled = path.join(ROOT, "python", "python.exe");
  return fs.existsSync(bundled) ? bundled : "python";
}

// T1-T3 decks, plus the Tier 4 (Endless) pool as tier 4 when `tier4` is set (only the full list asks for it).
export function loadOpponentDecks(settings, { tier4 = false } = {}) {
  if (settings.useActiveGameDecks) {
    const out = execFileSync(
      pythonExe(),
      [path.join(HERE, "list_active_decks.py"), ...(tier4 ? ["--tier4"] : [])],
      { cwd: ROOT, maxBuffer: 64 << 20, encoding: "utf8" },
    );
    return {
      source: "active campaign decks (content.py + data/decks/*.ydk)",
      decks: JSON.parse(out).decks,
    };
  }
  const meta = JSON.parse(
    fs.readFileSync(path.join(ROOT, "android", "web", "public", "content.json"), "utf8"),
  );
  const decks = [];
  for (const [id, rows] of Object.entries(meta.cpuWatchDecks || {}))
    for (const row of rows || []) {
      // The packaged catalog labels the Tier 4 pool "Endless".
      const tier = /^Endless$/i.test(String(row.label || ""))
        ? tier4
          ? 4
          : 0
        : Number(String(row.label || "").match(/Tier\s*([1-3])/i)?.[1]);
      if (!tier) continue;
      const character =
        meta.cpuWatchOpponents?.[id]?.name ||
        meta.characters?.[Number(id)]?.name ||
        `Character ${id}`;
      const campaign = (meta.cpuDecks?.[id] || []).find(
        (item) => Number(item.tier) === tier,
      );
      decks.push({
        characterId: Number(id),
        character,
        tier,
        deckId: campaign?.deck || `${character} T${tier}`,
        main: row.main,
        extra: row.extra || [],
      });
    }
  return { source: "packaged catalog (android/web/public/content.json)", decks };
}

export function cardCatalog() {
  const meta = JSON.parse(
    fs.readFileSync(path.join(ROOT, "android", "web", "public", "content.json"), "utf8"),
  );
  return new Map(
    [...(meta.cards || []), ...(meta.tokenCards || [])].map((card) => [
      Number(card.id),
      card,
    ]),
  );
}

export function parseYdk(text, label, catalog) {
  const aliases = JSON.parse(
    fs.readFileSync(path.join(ROOT, "data", "card-aliases.json"), "utf8"),
  );
  return parseYdkText(text, label, catalog, aliases);
}

function checkDecks(decks, catalog) {
  for (const deck of decks)
    for (const id of [...deck.main, ...deck.extra]) {
      if (!catalog.has(Number(id)))
        throw new Error(
          `${deck.character} T${deck.tier} (${deck.deckId}) has card ${id}, which android/web/public/content.json does not know. Rebuild content.json first.`,
        );
    }
}

// A worker's live heap is ~20 MB with pruned scripts, but V8 lets garbage pile up to its heap
// limit before collecting. Capping the old generation at 320 MB keeps a busy worker near
// 160-200 MB (measured) without slowing it; 250 MB is budgeted per worker and RESERVE_BYTES
// stays free for the rest of the PC.
const WORKER_LIMITS = {
  maxOldGenerationSizeMb: 320,
  maxYoungGenerationSizeMb: 16,
};
const WORKER_BYTES = 250e6;
const RESERVE_BYTES = 1e9;
const roomForWorkers = () =>
  Math.floor((os.freemem() - RESERVE_BYTES) / WORKER_BYTES);

// Shared utility scripts plus the card scripts the decks use. Workers load anything else on demand.
function scriptsFor(decks) {
  return pruneScripts(
    JSON.parse(
      fs.readFileSync(
        path.join(ROOT, "android", "web", "public", "scripts.json"),
        "utf8",
      ),
    ),
    decks,
  );
}

// hooks: onStart({total, workers}), onProgress({done, total, elapsed, workers}), signal (AbortSignal) stops early.
// With workers = 0 the pool starts with what free RAM allows and keeps adding workers, up to CPU
// threads - 1, whenever RAM frees up during the run.
async function runJobs(decks, jobs, settings, hooks = {}) {
  const total = jobs.reduce((sum, job) => sum + job.games, 0);
  const fixed = settings.workers > 0;
  const limit = Math.max(
    1,
    Math.min(
      fixed ? settings.workers : os.availableParallelism() - 1,
      jobs.length,
    ),
  );
  const workerData = {
    root: ROOT,
    decks,
    scripts: scriptsFor(decks),
    maxTurns: settings.maxTurns,
    maxDecisions: settings.maxDecisionsPerDuel,
  };
  const started = Date.now();
  const results = [];
  const workers = [];
  let done = 0,
    next = 0,
    alive = 0,
    peak = 0,
    growTimer = null;
  const report = () =>
    hooks.onProgress?.({
      done,
      total,
      elapsed: (Date.now() - started) / 1000,
      workers: alive,
    });
  await new Promise((resolve, reject) => {
    const stopAll = () => {
      clearInterval(growTimer);
      for (const w of workers) w.terminate();
    };
    hooks.signal?.addEventListener("abort", stopAll, { once: true });
    const retry = [];
    const spawn = () => {
      // execArgv: [] keeps launch flags (e.g. --input-type) from breaking the worker.
      const worker = new Worker(path.join(HERE, "deck_sim_worker.mjs"), {
        workerData,
        resourceLimits: WORKER_LIMITS,
        execArgv: [],
      });
      workers.push(worker);
      alive++;
      peak = Math.max(peak, alive);
      let current = null,
        played = 0;
      const feed = () => {
        current = hooks.signal?.aborted
          ? null
          : retry.shift() || (next < jobs.length ? jobs[next++] : null);
        played = 0;
        worker.postMessage(current || "stop");
      };
      worker.on("message", (msg) => {
        if (msg.ready) feed();
        else if (msg.progress) {
          done += msg.progress;
          played += msg.progress;
          report();
        } else if (msg.done) {
          results.push(msg);
          feed();
        }
      });
      // A crashed worker (out of memory, engine fault) loses only its current pairing: run it once
      // more on a fresh worker, and count it as failed games if that crashes too.
      worker.on("error", (error) => {
        if (hooks.signal?.aborted) return;
        // Failing before its first pairing means the worker cannot start at all: stop with the error.
        if (!current) {
          stopAll();
          reject(error);
          return;
        }
        done -= played;
        if (current.retried) {
          results.push({
            a: current.a,
            b: current.b,
            games: Array.from({ length: current.games }, () => ({
              result: "failed",
              error: String(error?.message || error),
            })),
          });
          done += current.games;
        } else retry.push({ ...current, retried: true });
        current = null;
        spawn();
      });
      worker.on("exit", () => {
        if (
          --alive === 0 &&
          ((next >= jobs.length && !retry.length) || hooks.signal?.aborted)
        ) {
          clearInterval(growTimer);
          resolve();
        }
      });
    };
    const first = fixed
      ? limit
      : Math.max(1, Math.min(limit, roomForWorkers()));
    for (let w = 0; w < first; w++) spawn();
    hooks.onStart?.({ total, workers: first });
    // One worker at a time, so each free-RAM reading includes the worker added before it.
    if (!fixed)
      growTimer = setInterval(() => {
        if (
          alive < limit &&
          next < jobs.length &&
          roomForWorkers() >= 1 &&
          !hooks.signal?.aborted
        ) {
          spawn();
          report();
        }
      }, 5000);
  });
  if (hooks.signal?.aborted) throw new Error("Simulation cancelled.");
  return {
    results,
    seconds: (Date.now() - started) / 1000,
    workers: peak,
    total,
  };
}

function save(settings, kind, header, body, csvText, json) {
  const dir = path.resolve(ROOT, settings.outputFolder);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = reportStamp();
  // Each run gets its own folder (report, CSV, JSON and tier images) named like its files.
  const name = `deck-sim-${kind}-${stamp}`;
  fs.mkdirSync(path.join(dir, name), { recursive: true });
  const base = path.join(dir, name, name);
  json.files = { txt: `${base}.txt`, csv: `${base}.csv`, json: `${base}.json` };
  fs.writeFileSync(`${base}.txt`, `${header}\n\n${body}\n`);
  fs.writeFileSync(`${base}.csv`, csvText);
  fs.writeFileSync(`${base}.json`, JSON.stringify(json, null, 1) + "\n");
  return json;
}

// Every active T1-T3 deck (and T4 with includeTier4) plays every other deck of its tier. Returns the saved report object.
export async function runFull(settings, hooks = {}) {
  const { source, decks } = loadOpponentDecks(settings, {
    tier4: settings.includeTier4,
  });
  checkDecks(decks, cardCatalog());
  const games = settings.gamesPerMatchup;
  const seed = Date.now() >>> 0;
  // Decks only meet the other decks of their own tier.
  const jobs = fullJobs(decks, games, seed);
  const counts = tierCounts(decks);
  hooks.onInfo?.(
    `Full list: ${decks.length} decks (${tierCountText(counts)}) from ${source}. Each deck plays every other deck in its own tier ${games} times, alternating who goes first: ${jobs.length.toLocaleString()} pairings.`,
  );
  const run = await runJobs(decks, jobs, settings, hooks);
  const { header, body, csvText, json } = fullReport({
    decks,
    run,
    settings,
    source,
    seed,
  });
  const report = save(settings, "full", header, body, csvText, json);
  hooks.onInfo?.("Rendering tier images…");
  await addImages(report, report.files.json);
  return { ...report, text: `${header}\n\n${body}` };
}

// Renders a report's PNGs next to it (one image per tier for a full list, the matchup image for a
// custom entry) and records them (or the error) in its JSON.
export async function addImages(report, jsonFile) {
  try {
    report.images = await (
      report.mode === "custom" ? exportCustomImage : exportTierImages
    )(report, jsonFile);
    delete report.imagesError;
  } catch (error) {
    report.imagesError = String(error?.message || error);
  }
  fs.writeFileSync(jsonFile, JSON.stringify(report, null, 1) + "\n");
  return report;
}

// Quick re-test: only the bottom `perTier` decks of each tier in a previous full-list report play, each against
// every deck in its own tier. Only those decks get win rates; the others play fewer games and are not reported.
// `only` ([{tier, characterId}]) tests exactly those decks instead of the bottom ones.
export async function runFocus(
  settings,
  { reportFile, perTier = 5, only = null },
  hooks = {},
) {
  const previous = readReport(settings, reportFile);
  // Picking the bottom decks needs a full list; a chosen list can take its "before" rates from a focus report too.
  if (previous.mode !== "full" && !(only && previous.mode === "focus"))
    throw new Error(
      "Focus mode needs a full-list report to pick the bottom decks from.",
    );
  // Plays the same tiers as the report it re-tests.
  const { source, decks } = loadOpponentDecks(settings, {
    tier4: previous.decks.some((d) => d.tier === 4),
  });
  checkDecks(decks, cardCatalog());
  const before = new Map(
    previous.decks.map((d) => [
      `${d.tier}:${d.characterId}`,
      rateOf(d.record.all),
    ]),
  );
  const focus = new Set();
  if (only)
    decks.forEach((d, i) => {
      if (
        only.some((o) => o.tier === d.tier && o.characterId === d.characterId)
      )
        focus.add(i);
    });
  else
    for (const tier of [1, 2, 3, 4]) {
      decks
        .map((d, i) => ({ i, rate: before.get(`${tier}:${d.characterId}`) }))
        .filter(
          ({ i, rate }) =>
            decks[i].tier === tier && rate !== undefined && rate !== null,
        )
        .sort((x, y) => x.rate - y.rate)
        .slice(0, perTier)
        .forEach(({ i }) => focus.add(i));
    }
  const games = settings.gamesPerMatchup;
  const seed = Date.now() >>> 0;
  const jobs = [];
  for (let a = 0; a < decks.length; a++)
    for (let b = a + 1; b < decks.length; b++) {
      if (decks[a].tier === decks[b].tier && (focus.has(a) || focus.has(b)))
        jobs.push({ a, b, games, seed: seedFor(seed, jobs.length) });
    }
  hooks.onInfo?.(
    `Focus test: ${only ? `${focus.size} chosen decks` : `the bottom ${perTier} decks of each tier`} from ${path.basename(path.dirname(exportPath(settings, reportFile)))} each play every deck in their own tier ${games} times: ${jobs.length.toLocaleString()} pairings.`,
  );
  const run = await runJobs(decks, jobs, settings, hooks);
  const records = tally(decks, run.results);
  const rows = [...focus]
    .map((i) => ({
      ...(({ main, extra, ...d }) => d)(decks[i]),
      record: records[i],
      before: before.get(`${decks[i].tier}:${decks[i].characterId}`),
    }))
    .sort(
      (x, y) =>
        x.tier - y.tier ||
        (rateOf(y.record.all) ?? -1) - (rateOf(x.record.all) ?? -1),
    );
  const header = [
    `Deck balance simulation — focus test (${new Date().toLocaleString()})`,
    `${only ? `${focus.size} chosen decks` : `Bottom ${perTier} decks per tier`} (before = ${reportFile}), each against every deck in its own tier, ${games} duels per pairing, ${run.total} duels total, seed ${seed}.`,
    `Both sides use the game CPU; 8,000 LP, 5-card hands, no relics or curses. Duels past turn ${settings.maxTurns} count as draws. Run time ${fmtTime(run.seconds)} on ${run.workers} workers.`,
  ].join("\n");
  const width = Math.max(
    10,
    ...rows.map((r) => `T${r.tier} ${r.character}`.length),
  );
  const body = [
    `${"Deck".padEnd(width)}  ${"Before".padStart(7)}  ${"Now".padStart(7)}  ${"W-L-D".padStart(11)}`,
    "-".repeat(width + 34),
    ...rows.map(
      (r) =>
        `${`T${r.tier} ${r.character}`.padEnd(width)}  ${(r.before === null || r.before === undefined ? "—" : `${(r.before * 100).toFixed(1)}%`).padStart(7)}  ${pct(r.record.all).padStart(7)}  ${`${r.record.all.w}-${r.record.all.l}-${r.record.all.d}`.padStart(11)}`,
    ),
  ].join("\n");
  const csvText =
    [
      "tier,character,deck_id,before_pct,win_rate_pct,wins,losses,draws",
      ...rows.map((r) =>
        [
          r.tier,
          r.character,
          r.deckId,
          r.before == null ? "" : (r.before * 100).toFixed(1),
          csvRate(r.record.all),
          r.record.all.w,
          r.record.all.l,
          r.record.all.d,
        ]
          .map(csvCell)
          .join(","),
      ),
    ].join("\r\n") + "\r\n";
  const report = save(settings, "focus", header, body, csvText, {
    mode: "focus",
    scope: "within-tier",
    createdAt: new Date().toISOString(),
    source,
    seed,
    settings,
    seconds: run.seconds,
    workers: run.workers,
    totalDuels: run.total,
    basedOn: reportFile,
    perTier,
    decks: rows,
  });
  return { ...report, text: `${header}\n\n${body}` };
}

// One .ydk (path or pasted/uploaded text) against every active T1-T3 deck.
export async function runCustom(settings, { file, text, name }, hooks = {}) {
  const catalog = cardCatalog();
  if (file) {
    file = path.resolve(
      String(file)
        .replace(/^["']|["']$/g, "")
        .trim(),
    );
    if (!fs.existsSync(file)) throw new Error(`File not found: ${file}`);
    text = fs.readFileSync(file, "utf8");
    name = path.basename(file, path.extname(file));
  }
  name = name || "Custom deck";
  // A pasted decklist is converted and saved under exports/decks so the deck can be reused.
  const converted = file ? null : decklistToYdk(text);
  if (converted) {
    text = converted;
    parseYdk(text, name, catalog);
    file = path.join(
      ROOT,
      "exports",
      "decks",
      `${name.replace(/[<>:"/\\|?*]+/g, "_")}.ydk`,
    );
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    hooks.onInfo?.(`Saved the pasted list as ${file}`);
  }
  const custom = parseYdk(text, name, catalog);
  const { source, decks: opponents } = loadOpponentDecks(settings);
  checkDecks(opponents, catalog);
  const decks = [
    {
      characterId: -1,
      character: name,
      tier: 0,
      deckId: file || name,
      ...custom,
    },
    ...opponents,
  ];
  const games = settings.customGamesPerMatchup;
  const seed = Date.now() >>> 0;
  const jobs = customJobs(opponents.length, games, seed);
  hooks.onInfo?.(
    `Custom entry: ${name} (${custom.main.length} Main / ${custom.extra.length} Extra) vs ${opponents.length} T1-T3 decks from ${source}, ${games} duels each.`,
  );
  const run = await runJobs(decks, jobs, settings, hooks);
  const { header, body, csvText, json } = customReport({
    decks,
    run,
    settings,
    source,
    seed,
    name,
    file,
    custom,
  });
  const report = save(settings, customKind(name), header, body, csvText, json);
  hooks.onInfo?.("Rendering the matchup image…");
  await addImages(report, report.files.json);
  return { ...report, text: `${header}\n\n${body}` };
}

// Saved reports, newest first: one per run folder (plus any loose reports from before run folders).
// `file` is the report's path relative to the output folder, with forward slashes.
export function listReports(settings) {
  const dir = path.resolve(ROOT, settings.outputFolder);
  if (!fs.existsSync(dir)) return [];
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && /^deck-sim-.*\.json$/.test(entry.name))
      found.push(entry.name);
    else if (entry.isDirectory())
      for (const f of fs.readdirSync(path.join(dir, entry.name)))
        if (/^deck-sim-.*\.json$/.test(f)) found.push(`${entry.name}/${f}`);
  }
  // Newest run first, by the timestamp in the name (reports get rewritten, e.g. when images are added).
  const stamp = (file) =>
    file.match(/(\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d)\.json$/)?.[1] || "";
  return found
    .map((file) => ({ file, mtime: fs.statSync(path.join(dir, file)).mtimeMs }))
    .sort(
      (a, b) => stamp(b.file).localeCompare(stamp(a.file)) || b.mtime - a.mtime,
    );
}

// Resolves a path relative to the output folder, refusing anything outside it or of another kind.
export function exportPath(settings, file, pattern = /^deck-sim-.*\.json$/) {
  const dir = path.resolve(ROOT, settings.outputFolder);
  const target = path.resolve(dir, String(file));
  if (
    !target.startsWith(dir + path.sep) ||
    !pattern.test(path.basename(target))
  )
    throw new Error("Not a deck-sim export.");
  return target;
}

export function readReport(settings, file) {
  return JSON.parse(fs.readFileSync(exportPath(settings, file), "utf8"));
}
