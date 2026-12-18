// Web Worker for the phone deck sim; the browser counterpart of tools/deck-sim/deck_sim_worker.mjs.
// Messages in: {init: {decks, scripts, maxTurns, maxDecisions}}, then pairing jobs or 'stop'.
// Messages out: {ready}, {progress: 1} per duel, {done, a, b, games} per pairing, {fatal} if it cannot start.
// Workers have IndexedDB; hiding it keeps the game's replay store from ever opening here.
Object.defineProperty(globalThis, "indexedDB", {
  value: undefined,
  configurable: true,
});

let runner = null;
self.onmessage = async ({ data }) => {
  if (data === "stop") {
    self.close();
    return;
  }
  if (data?.init) {
    try {
      const { createRunner } = await import("./sim-engine.js");
      runner = await createRunner(data.init);
      self.postMessage({ ready: true });
    } catch (error) {
      self.postMessage({ fatal: String(error?.message || error) });
    }
    return;
  }
  self.postMessage(runner.play(data, () => self.postMessage({ progress: 1 })));
};
