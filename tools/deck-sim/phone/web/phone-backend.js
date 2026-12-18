// The phone deck sim's stand-in for the PC tool's local server (deck_sim_ui.mjs). The PC page
// (tools/deck-sim/ui.html, copied in as index.html) sends its /api/... calls here instead:
// globalThis.DeckSimLocal.api(path, options) returns the same JSON the PC server would.
// Duels run in Web Workers (sim-worker.js), so the page only redraws its progress screen.
import {
  fullJobs,
  customJobs,
  fullReport,
  customReport,
  pruneScripts,
  parseYdkText,
  decklistToYdk,
  checkDecks,
  tierCounts,
  reportStamp,
  customKind,
} from "./sim_shared.mjs";

const native = globalThis.DeckSimNative || null;
const getJson = (name) =>
  fetch(name).then((r) => {
    if (!r.ok) throw new Error(`Could not load ${name} (${r.status}).`);
    return r.json();
  });
const once = (fn) => {
  let p = null;
  return () =>
    (p ??= fn().catch((e) => {
      p = null;
      throw e;
    }));
};
const deckData = once(() => getJson("deck-sim-decks.json"));
const buildInfo = once(() => getJson("deck-sim-build.json"));
const content = once(() => getJson("content.json"));
const aliases = once(() => getJson("card-aliases.json"));

// ---------- Settings (this phone's own; defaults come from the PC tool's settings.json at build time) ----------
const SETTINGS_KEY = "deck-sim-phone-settings";
const NUMBER_KEYS = [
  "gamesPerMatchup",
  "customGamesPerMatchup",
  "maxTurns",
  "maxDecisionsPerDuel",
  "workers",
];
async function loadSettings() {
  const defaults = (await buildInfo()).settings;
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
  } catch {}
  return { ...defaults, ...saved };
}
async function saveSettings(changes) {
  const next = await loadSettings();
  for (const key of NUMBER_KEYS)
    if (key in changes) {
      const n = Math.floor(Number(changes[key]));
      if (!Number.isFinite(n) || n < (key === "workers" ? 0 : 1))
        throw new Error(
          `${key} must be a whole number${key === "workers" ? " (0 = automatic)" : " of 1 or more"}.`,
        );
      next[key] = n;
    }
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    throw new Error("This phone would not save the settings.");
  }
  return next;
}

// ---------- Saved runs (IndexedDB: the report JSON, its .txt/.csv text and its PNGs) ----------
let database = null;
const db = () =>
  (database ??= new Promise((resolve, reject) => {
    const r = indexedDB.open("deck-sim-phone", 1);
    r.onupgradeneeded = () =>
      r.result.createObjectStore("runs", { keyPath: "file" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => {
      database = null;
      reject(r.error);
    };
  }));
async function store(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction("runs", mode),
      req = fn(tx.objectStore("runs"));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () =>
      reject(tx.error || new Error("Could not use this phone's storage."));
  });
}
const getRun = (file) =>
  store("readonly", (s) => s.get(file)).then((run) => {
    if (!run) throw new Error("That saved run is gone.");
    return run;
  });
const putRun = (run) => store("readwrite", (s) => s.put(run));
const stampOf = (file) =>
  file.match(/(\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d)\.json$/)?.[1] || "";
async function listRuns() {
  const keys = await store("readonly", (s) => s.getAllKeys());
  return keys.map(String).sort((a, b) => stampOf(b).localeCompare(stampOf(a)));
}
// Keeps the newest 50 runs, like the PC list shows.
async function trimRuns() {
  const old = (await listRuns()).slice(50);
  if (old.length)
    await store("readwrite", (s) => {
      for (const file of old) s.delete(file);
      return null;
    });
}

// Object URLs of the open run's images, for the results page (ui.html asks with imageUrl()).
let shown = { file: null, urls: [] };
function showImages(run) {
  if (shown.file === run.file && shown.urls.length === (run.pngs || []).length)
    return;
  for (const url of shown.urls) URL.revokeObjectURL(url);
  shown = {
    file: run.file,
    urls: (run.pngs || []).map((p) => URL.createObjectURL(p.blob)),
  };
}

async function renderImages(run) {
  const [{ renderReportImages }, meta, info] = await Promise.all([
    import("./phone-images.js"),
    content(),
    buildInfo(),
  ]);
  const base = run.file
    .split("/")
    .pop()
    .replace(/\.json$/, "");
  try {
    run.pngs = await renderReportImages(
      run.report,
      base,
      meta,
      new Set(info.files),
    );
    run.report.images = run.pngs.map((p) => p.name);
    delete run.report.imagesError;
  } catch (error) {
    run.report.imagesError = String(error?.message || error);
  }
  await putRun(run);
  return run;
}

// ---------- Worker pool ----------
// Automatic: one worker per spare core, at most 4 (phones heat up and slow down past that), and fewer
// on phones that report little memory (each worker holds its own duel core and card data).
function autoWorkers() {
  const cores = navigator.hardwareConcurrency || 4,
    memory = navigator.deviceMemory || 4;
  return Math.max(
    1,
    Math.min(cores - 1, 4, memory <= 2 ? 1 : memory <= 3 ? 2 : 4),
  );
}

const workerUrl = "sim-worker.js";
async function runJobs(decks, jobs, settings, hooks) {
  const total = jobs.reduce((sum, job) => sum + job.games, 0);
  const info = hooks.info?.() || "";
  hooks.onInfo?.("Loading the card scripts…");
  const scripts = pruneScripts(await getJson("scripts.json"), decks);
  hooks.onInfo?.(info);
  const init = {
    decks,
    scripts,
    maxTurns: settings.maxTurns,
    maxDecisions: settings.maxDecisionsPerDuel,
  };
  const limit = Math.max(
    1,
    Math.min(
      settings.workers > 0 ? settings.workers : autoWorkers(),
      jobs.length,
    ),
  );
  const started = Date.now();
  const results = [],
    workers = new Set(),
    retry = [];
  let done = 0,
    next = 0,
    alive = 0,
    peak = 0,
    fallback = false;
  const report = () =>
    hooks.onProgress?.({
      done,
      total,
      elapsed: (Date.now() - started) / 1000,
      workers: fallback ? 1 : alive,
    });
  const nextJob = () =>
    hooks.signal.aborted
      ? null
      : retry.shift() || (next < jobs.length ? jobs[next++] : null);
  await new Promise((resolve, reject) => {
    // Every worker gone: done, unless pairings are left (then they all failed to start or keep crashing).
    const finish = () => {
      if (alive !== 0 || fallback) return;
      if (!hooks.signal.aborted && (next < jobs.length || retry.length))
        reject(new Error("The duel workers stopped before the run finished."));
      else resolve();
    };
    hooks.signal.addEventListener(
      "abort",
      () => {
        for (const w of workers) w.terminate();
        workers.clear();
        alive = 0;
        resolve();
      },
      { once: true },
    );
    const spawn = () => {
      let worker,
        current = null,
        played = 0,
        ready = false;
      try {
        worker = new Worker(workerUrl, { type: "module" });
      } catch (error) {
        return startFallback(error);
      }
      workers.add(worker);
      alive++;
      peak = Math.max(peak, alive);
      const stop = () => {
        if (!workers.delete(worker)) return;
        worker.terminate();
        alive--;
      };
      const feed = () => {
        current = nextJob();
        played = 0;
        if (current) worker.postMessage(current);
        else {
          stop();
          finish();
        }
      };
      // A worker that never answers (this WebView cannot load worker scripts) hands over to the page.
      const timer = setTimeout(() => {
        if (!ready) {
          stop();
          if (!alive && !results.length)
            startFallback(new Error("The duel workers did not start."));
        }
      }, 45000);
      worker.onmessage = ({ data }) => {
        if (data.ready) {
          ready = true;
          clearTimeout(timer);
          feed();
        } else if (data.fatal) {
          clearTimeout(timer);
          stop();
          if (!alive && !results.length) reject(new Error(data.fatal));
          else finish();
        } else if (data.progress) {
          done += data.progress;
          played += data.progress;
          report();
        } else if (data.done) {
          results.push(data);
          feed();
        }
      };
      // A crashed worker loses only its current pairing: run it once more on a fresh worker, and count
      // it as failed games if that crashes too (as on the PC).
      worker.onerror = (event) => {
        event.preventDefault?.();
        clearTimeout(timer);
        stop();
        if (hooks.signal.aborted) return;
        if (!ready) {
          if (!alive && !results.length)
            startFallback(new Error(event.message || "Worker failed to start"));
          else finish();
          return;
        }
        if (current) {
          done -= played;
          if (current.retried) {
            results.push({
              a: current.a,
              b: current.b,
              games: Array.from({ length: current.games }, () => ({
                result: "failed",
                error: String(event.message || "Worker crashed"),
              })),
            });
            done += current.games;
          } else retry.push({ ...current, retried: true });
        }
        spawn();
      };
      worker.postMessage({ init });
    };
    // No workers here: play on the page, one duel per task, yielding to the UI between duels.
    const startFallback = async (error) => {
      if (fallback) return;
      fallback = true;
      for (const w of workers) w.terminate();
      workers.clear();
      alive = 0;
      console.warn("Deck sim: running duels on the page.", error);
      hooks.onInfo?.(
        `${hooks.info?.() || ""} (Workers unavailable here: playing on the page, slower.)`.trim(),
      );
      try {
        const { createRunner } = await import("./sim-engine.js");
        const runner = await createRunner(init);
        const yieldToUi = () => new Promise((r) => setTimeout(r, 0));
        for (let job = nextJob(); job; job = nextJob()) {
          const games = [];
          for (let g = 0; g < job.games && !hooks.signal.aborted; g++) {
            games.push(runner.playOne(job, g));
            done++;
            report();
            await yieldToUi();
          }
          if (games.length === job.games)
            results.push({ done: true, a: job.a, b: job.b, games });
        }
        peak = 1;
        resolve();
      } catch (e) {
        reject(e);
      }
    };
    for (let w = 0; w < limit; w++) spawn();
    hooks.onStart?.({ total, workers: limit });
  });
  if (hooks.signal.aborted) throw new Error("Simulation cancelled.");
  return {
    results,
    seconds: (Date.now() - started) / 1000,
    workers: peak,
    total,
  };
}

// ---------- Runs ----------
async function opponents() {
  const { source, decks } = await deckData();
  const meta = await content();
  checkDecks(
    decks,
    new Map(
      [...(meta.cards || []), ...(meta.tokenCards || [])].map((c) => [
        Number(c.id),
        c,
      ]),
    ),
    "Rebuild the phone app.",
  );
  return { source, decks: decks.map((d) => ({ ...d })) };
}
const asRun = (kind, parts) => {
  const name = `deck-sim-${kind}-${reportStamp()}`;
  const file = `${name}/${name}.json`;
  parts.json.files = {
    txt: `${name}.txt`,
    csv: `${name}.csv`,
    json: `${name}.json`,
  };
  return {
    file,
    report: parts.json,
    txt: `${parts.header}\n\n${parts.body}\n`,
    csv: parts.csvText,
    pngs: [],
  };
};

async function runFull(settings, hooks) {
  const { source, decks } = await opponents();
  const games = settings.gamesPerMatchup,
    seed = Date.now() >>> 0;
  const jobs = fullJobs(decks, games, seed),
    counts = tierCounts(decks);
  hooks.onInfo?.(
    `Full list: ${decks.length} decks (T1 ${counts[0]}, T2 ${counts[1]}, T3 ${counts[2]}) from ${source}. Each deck plays every other deck in its own tier ${games} times, alternating who goes first: ${jobs.length.toLocaleString()} pairings.`,
  );
  const run = await runJobs(decks, jobs, settings, hooks);
  const saved = asRun(
    "full",
    fullReport({ decks, run, settings, source, seed }),
  );
  await putRun(saved);
  hooks.onInfo?.("Rendering tier images…");
  await renderImages(saved);
  await trimRuns();
  return saved.file;
}

async function runCustom(settings, { text, name }, hooks) {
  name = String(name || "").trim() || "Custom deck";
  const meta = await content();
  const catalog = new Map(
    [...(meta.cards || []), ...(meta.tokenCards || [])].map((c) => [
      Number(c.id),
      c,
    ]),
  );
  const custom = parseYdkText(
    decklistToYdk(text) ?? text,
    name,
    catalog,
    await aliases(),
  );
  const { source, decks: opponentDecks } = await opponents();
  const decks = [
    { characterId: -1, character: name, tier: 0, deckId: name, ...custom },
    ...opponentDecks,
  ];
  const games = settings.customGamesPerMatchup,
    seed = Date.now() >>> 0;
  const jobs = customJobs(opponentDecks.length, games, seed);
  hooks.onInfo?.(
    `Custom entry: ${name} (${custom.main.length} Main / ${custom.extra.length} Extra) vs ${opponentDecks.length} T1-T3 decks from ${source}, ${games} duels each.`,
  );
  const run = await runJobs(decks, jobs, settings, hooks);
  const saved = asRun(
    customKind(name),
    customReport({
      decks,
      run,
      settings,
      source,
      seed,
      name,
      file: null,
      custom,
    }),
  );
  await putRun(saved);
  hooks.onInfo?.("Rendering the matchup image…");
  await renderImages(saved);
  await trimRuns();
  return saved.file;
}

// ---------- The /api routes ui.html calls ----------
let job = null; // {mode, info, done, total, elapsed, workers, error, finished, reportFile, controller, startedAt}
const jobView = () => {
  if (!job) return null;
  const { controller, startedAt, ...rest } = job;
  return {
    ...rest,
    elapsed: job.finished
      ? job.elapsed
      : job.total
        ? job.elapsed
        : (Date.now() - startedAt) / 1000,
  };
};

async function start(mode, input) {
  if (job && !job.finished) throw new Error("A simulation is already running.");
  const settings = await loadSettings();
  const controller = new AbortController();
  job = {
    mode,
    info: "Loading decks…",
    done: 0,
    total: 0,
    elapsed: 0,
    workers: 0,
    error: null,
    finished: false,
    reportFile: null,
    startedAt: Date.now(),
    controller,
  };
  const current = job;
  const hooks = {
    signal: controller.signal,
    info: () => current.info,
    onInfo: (text) => {
      current.info = text;
    },
    onStart: ({ total, workers }) => Object.assign(current, { total, workers }),
    onProgress: ({ done, total, elapsed, workers }) =>
      Object.assign(current, { done, total, elapsed, workers }),
  };
  native?.keepAwake?.(true);
  setTimeout(async () => {
    try {
      current.reportFile =
        mode === "full"
          ? await runFull(settings, hooks)
          : await runCustom(settings, input, hooks);
    } catch (error) {
      current.error = String(error?.message || error);
    } finally {
      current.finished = true;
      current.elapsed = (Date.now() - current.startedAt) / 1000;
      native?.keepAwake?.(false);
    }
  }, 0);
}

// Average wall-clock seconds per duel over the last 3 runs of 200+ duels (startup then barely counts),
// preferring runs of the same kind, as on the PC. Before the first run: a rough guess for a phone.
const FALLBACK_SECONDS_PER_DUEL = 0.6;
async function measuredSpeed(kind) {
  const runs = [];
  for (const file of await listRuns()) {
    try {
      const r = (await getRun(file)).report;
      if (r.totalDuels >= 200 && r.seconds > 0) runs.push(r);
    } catch {}
    if (runs.length >= 12) break;
  }
  const same = (r) =>
    kind === "full" ? r.mode === "full" : r.mode === "custom";
  const matching = runs.filter(same),
    used = (matching.length ? matching : runs).slice(0, 3);
  const duels = used.reduce((s, r) => s + r.totalDuels, 0),
    seconds = used.reduce((s, r) => s + r.seconds, 0);
  return used.length
    ? {
        secondsPerDuel: seconds / duels,
        runs: used.length,
        sameKind: !!matching.length,
      }
    : { secondsPerDuel: FALLBACK_SECONDS_PER_DUEL, runs: 0, sameKind: false };
}

async function api(path, options = {}) {
  const [route, query = ""] = path.split("?");
  const params = new URLSearchParams(query),
    body = options.body || {};
  switch (route) {
    case "status":
      return { settings: await loadSettings(), job: jobView() };
    case "speed":
      return measuredSpeed(params.get("kind"));
    case "decks": {
      const { source, decks } = await deckData();
      return { source, counts: tierCounts(decks) };
    }
    case "settings":
      return { settings: await saveSettings(body) };
    case "run/full":
      await start("full");
      return { job: jobView() };
    case "run/custom":
      if (!body.text)
        throw new Error("Choose a .ydk file or paste a decklist first.");
      await start("custom", body);
      return { job: jobView() };
    case "cancel":
      job?.controller?.abort();
      return { job: jobView() };
    case "dismiss":
      if (job?.finished) job = null;
      return { job: jobView() };
    case "reports":
      return { reports: (await listRuns()).map((file) => ({ file })) };
    case "report": {
      const run = await getRun(params.get("file"));
      showImages(run);
      return { report: run.report };
    }
    case "images": {
      const run = await renderImages(await getRun(body.file));
      if (run.report.imagesError) throw new Error(run.report.imagesError);
      showImages(run);
      return { report: run.report };
    }
    default:
      throw new Error(`The phone app has no "${route}".`);
  }
}

// Images: shown from object URLs; Save asks where to put the PNG, Share opens the share sheet.
const base64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
async function imageAction(file, index, action) {
  const png = (await getRun(file)).pngs?.[index];
  if (!png) throw new Error("That image is gone. Make it again.");
  if (action === "share" && native?.shareImage) {
    if (!native.shareImage(png.name, await base64(png.blob)))
      throw new Error("Could not prepare the image.");
    return;
  }
  if (native?.saveImage) {
    if (!native.saveImage(png.name, await base64(png.blob)))
      throw new Error("Could not prepare the image.");
    return;
  }
  if (
    action === "share" &&
    navigator.canShare?.({
      files: [new File([png.blob], png.name, { type: "image/png" })],
    })
  ) {
    try {
      await navigator.share({
        files: [new File([png.blob], png.name, { type: "image/png" })],
      });
    } catch {}
    return;
  }
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(png.blob),
    download: png.name,
  });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
// The run's text report, shared or saved like an image (the PC writes the same .txt next to its run).
async function textAction(file, kind) {
  const run = await getRun(file),
    name = run.report.files?.[kind] || `deck-sim.${kind}`,
    text = run[kind] || "";
  if (native?.shareText) {
    native.shareText(name, text);
    return;
  }
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(new Blob([text], { type: "text/plain" })),
    download: name,
  });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// Android back button: the page's own Back/Menu button, or close the app from the main menu.
globalThis.deckSimBack = () => {
  if (document.querySelector(".image-viewer")) {
    document.querySelector(".image-viewer").remove();
    return "stay";
  }
  const back = document.querySelector('[data-go="title"]');
  if (back) {
    back.click();
    return "stay";
  }
  return document.querySelector(".sim-run") ? "stay" : "exit";
};

globalThis.DeckSimLocal = {
  api,
  imageUrl: (file, index) => (shown.file === file ? shown.urls[index] : ""),
  imageAction,
  textAction,
  deckSource: async () => (await deckData()).source,
  builtAt: async () => (await buildInfo()).builtAt,
};
