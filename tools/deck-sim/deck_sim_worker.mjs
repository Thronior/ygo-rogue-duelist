// Plays CPU-vs-CPU duels in the real core for deck_sim.mjs. Same setup as the game's
// Watch CPU Duel (cpu-viewer.js): 8,000 LP, five-card hands, seeded CPU shuffle, no
// campaign passives. engine.auto() answers whichever seat the prompt belongs to, so
// both duelists use the game's CPU policy.
import fs from "node:fs";
import path from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import { MobileDuel } from "../../android/web/src/engine/duel.js";
import { shuffleCPUDeck } from "../../android/web/src/ai/cpu-deck-model.js";
import { playPairing } from "./sim_shared.mjs";

const { root, decks, maxTurns, maxDecisions } = workerData;
const web = path.join(root, "android", "web");
const readJson = (name) =>
  JSON.parse(fs.readFileSync(path.join(web, "public", name), "utf8"));
const meta = readJson("content.json");
// workerData.scripts holds the shared utility scripts and the card scripts these decks use
// (sim_core.mjs prunes them once), so a worker never parses the 33 MB scripts.json and more
// workers fit in RAM. Any other card script (a token, a card an effect creates) loads from
// scripts.json on first use, so duels play exactly as with the full set.
const engine = await new MobileDuel([
  ...(meta.cards || []),
  ...(meta.tokenCards || []),
]).init([readJson("engine-data.json"), workerData.scripts]);
let missing = null;
engine.scripts = new Proxy(engine.scripts, {
  get(target, name) {
    if (typeof name !== "string" || name in target || !/^c\d+\.lua$/.test(name))
      return target[name];
    missing ??= readJson("scripts.json");
    target[name] = missing[name];
    setTimeout(() => {
      missing = null;
    });
    return target[name];
  },
});

parentPort.on("message", (job) => {
  if (job === "stop") {
    process.exit(0);
  }
  parentPort.postMessage(
    playPairing(
      engine,
      shuffleCPUDeck,
      decks,
      job,
      maxTurns,
      maxDecisions,
      () => parentPort.postMessage({ progress: 1 }),
    ),
  );
});
parentPort.postMessage({ ready: true });
