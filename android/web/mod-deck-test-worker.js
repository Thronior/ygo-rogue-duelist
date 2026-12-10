// The Mod Maker's deck test off the page's main thread (mod-deck-test.js): the duel data and scripts come from the page,
// already merged with the tested mod (its cards, scripts and cpu.json hints). Like idle-bets-worker.js, the page sends
// the utility scripts plus the scripts the two decks use; any other card script (a token, a card an effect makes) is
// asked for and joins from the next duel on (each duel waits a tick, so the answer arrives in between).
import { MobileDuel } from './duel.js';
import { shuffleCPUDeck } from './cpu-deck-model.js';
import { playDeckGame, summarize, LIMITS } from './mod-deck-test-core.js';

// engine: the duel engine, created on the first "run" message. stop: set by a "stop" message to end the loop between games.
// asked: card scripts already requested from the page.
let engine = null,
  stop = false;
const asked = new Set(),
  tick = () => new Promise(resolve => setTimeout(resolve, 0));
// Messages from the page: script {name,text} (an answer to "missing"), stop, run {cards,data,scripts,job}. Replies: ready, missing,
// game, done, failed.
onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'script') {
      if (engine && m.text) engine.scripts[m.name] = m.text;
      return;
    }
    if (m.type === 'stop') {
      stop = true;
      return;
    }
    if (m.type !== 'run') return;
    engine = await new MobileDuel(m.cards).init([m.data, m.scripts]);
    // Asks the page (once per name) for a card script the engine reads but does not have yet (cNNN.lua).
    engine.scripts = new Proxy(engine.scripts, {
      get(target, name) {
        if (typeof name !== 'string' || name in target || !/^c\d+\.lua$/.test(name)) return target[name];
        if (!asked.has(name)) {
          asked.add(name);
          postMessage({ type: 'missing', name });
        }
        return undefined;
      }
    });
    const job = m.job,
      games = Math.max(1, Math.min(LIMITS.games, Math.round(Number(job.games) || 10))),
      base = Number(job.seed) >>> 0 || 12345,
      results = [];
    for (let g = 0; g < games && !stop; g++) {
      await tick();
      const r = playDeckGame(
        engine,
        shuffleCPUDeck,
        job.deck,
        job.opponent,
        // Each game gets its own seed from the job seed. g % 2 alternates the tested deck between seat 0 (starts) and seat 1.
        (base + Math.imul(g + 1, 0x9e3779b9)) >>> 0,
        g % 2,
        job
      );
      results.push(r);
      postMessage({
        type: 'game',
        index: g,
        games,
        result: r.result,
        turns: r.turns,
        capped: !!r.capped,
        error: r.error || null
      });
    }
    postMessage({ type: 'done', summary: summarize(results) });
  } catch (error) {
    postMessage({ type: 'failed', error: String(error?.message || error) });
  }
};
// The page sends the job only after this: a message posted while the module's imports still load was lost (2026-12-09).
postMessage({ type: 'ready' });
