// Duel runner for the phone deck sim: the game's MobileDuel and the PC tool's duel loop
// (sim_shared.mjs playPairing), so a phone duel plays exactly like a PC one. Used inside
// sim-worker.js, and on the page itself when this WebView cannot start workers.
import { MobileDuel } from "./src/engine/duel.js";
import { shuffleCPUDeck } from "./src/ai/cpu-deck-model.js";
import { playGame, playPairing } from "./sim_shared.mjs";

// Sync request, so a script can load in the middle of a duel (the core asks for it synchronously).
function readJsonSync(url) {
  const xhr = new XMLHttpRequest();
  xhr.open("GET", url, false);
  xhr.send();
  if (xhr.status !== 200)
    throw new Error(`Could not load ${url} (${xhr.status}).`);
  return JSON.parse(xhr.responseText);
}

// init = {decks, scripts, maxTurns, maxDecisions}; scripts holds the shared utility scripts plus the
// card scripts these decks use (phone-backend.js prunes them once). Any other card script (a token, a
// card an effect creates) loads from scripts.json on first use, like the PC worker.
export async function createRunner({ decks, scripts, maxTurns, maxDecisions }) {
  const [meta, data] = await Promise.all(
    ["content.json", "engine-data.json"].map((name) =>
      fetch(name).then((r) => {
        if (!r.ok) throw new Error(`Could not load ${name} (${r.status}).`);
        return r.json();
      }),
    ),
  );
  const engine = await new MobileDuel([
    ...(meta.cards || []),
    ...(meta.tokenCards || []),
  ]).init([data, scripts]);
  let missing = null;
  engine.scripts = new Proxy(engine.scripts, {
    get(target, name) {
      if (
        typeof name !== "string" ||
        name in target ||
        !/^c\d+\.lua$/.test(name)
      )
        return target[name];
      missing ??= readJsonSync("scripts.json");
      target[name] = missing[name];
      setTimeout(() => {
        missing = null;
      });
      return target[name];
    },
  });
  // The game records every duel for flag reports. Thousands of sim duels would only clone every
  // response and fill the replay store, and recording never changes how a duel plays.
  const start = engine.start;
  engine.start = function (...args) {
    const state = start.apply(this, args);
    this.replayRecord = null;
    return state;
  };
  return {
    // One pairing (job = {a, b, games, seed}); onGame() runs after each duel.
    play: (job, onGame) =>
      playPairing(
        engine,
        shuffleCPUDeck,
        decks,
        job,
        maxTurns,
        maxDecisions,
        onGame,
      ),
    // One duel of a pairing, for the on-page fallback that yields to the UI between duels.
    // Same seed and seat as game g of playPairing.
    playOne: (job, g) =>
      playGame(
        engine,
        shuffleCPUDeck,
        decks[job.a],
        decks[job.b],
        (job.seed + Math.imul(g + 1, 0x9e3779b9)) >>> 0,
        g % 2,
        maxTurns,
        maxDecisions,
      ),
  };
}
