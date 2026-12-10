// Duel Bets: plays whole CPU vs CPU duels off the main thread and posts back each recorded timeline
// (idle-bets-sim.js). The page sends the duel data and only the card scripts the CPU decks use (the web build
// splits scripts.json into chunks, so the page's own loader, engine.js loadDuelResources, reads them).
import { MobileDuel } from './duel.js';
import { recordDuel } from './idle-bets-sim.js';

let engine = null,
  decks = null,
  ready = null;
const late = {};
// Called by the Proxy below when the engine asks for a card script that was never sent; asks the page once per card.
function missingScript(target, name) {
  // A card an effect creates that no deck lists: ask the page for it. This duel goes on without it; later ones have it.
  if (!late[name]) {
    late[name] = 1;
    postMessage({ type: 'missing', name });
  }
  return undefined;
}
// Creates the engine from the data the page sent; `deckList` maps deck key -> deck.
async function init({ cards, deckList, data, scripts }) {
  decks = deckList;
  engine = await new MobileDuel(cards).init([data, scripts]);
  engine.scripts = new Proxy(engine.scripts, {
    get(target, name) {
      if (typeof name !== 'string' || name in target || !/^c\d+\.lua$/.test(name)) return target[name];
      return missingScript(target, name);
    }
  });
}
// Messages from the page: init -> ready, script (a late card script), sim (play one duel -> done with its timeline), failed on any error.
onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'init') {
      ready ??= init(m);
      await ready;
      postMessage({ type: 'ready' });
      return;
    } // a second 'init' (the page's fallback) reuses the first
    if (m.type === 'script') {
      await ready;
      if (m.text) engine.scripts[m.name] = m.text;
      return;
    }
    if (m.type === 'sim') {
      await ready;
      const t0 = performance.now();
      const tl = recordDuel(
        engine,
        [decks[m.seats[0].key], decks[m.seats[1].key]],
        m.seats.map(({ id, tier }) => ({ id, tier })),
        m.seed,
        { lp: m.lp || [8000, 8000], passives: m.passives || '' }
      );
      if (m.sig) tl.mods = m.sig;
      tl.seed = m.seed >>> 0;
      if (m.cheat) tl.cheat = true; // the seed lets a cheat re-record the same duel
      engine.visuals?.splice?.(0);
      postMessage({ type: 'done', id: m.id, tl, ms: performance.now() - t0 });
      return;
    }
  } catch (error) {
    postMessage({ type: 'failed', id: m.id, error: String(error?.message || error) });
  }
};
// Tells the page this module is listening (Dec 10): an 'init' posted before onmessage was set was lost on a slow or
// service-worker load, so the worker never got ready and every board stayed on "Shuffling decks…" (idle-bets-library.js).
postMessage({ type: 'loaded' });
