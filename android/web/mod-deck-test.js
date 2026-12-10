// The Mod Maker's deck test (user 2026-12-09): "Test against…" on the Maker's deck builder sends the mod with a deck test
// (mod-test.js scenario {deckTest}); once the game has started with the mod, this runs N CPU-against-CPU duels between
// the mod's deck and a game deck in a Web Worker (mod-deck-test-worker.js) and sends each result back to the Maker.
// The duels use the mod's cards, their scripts (block cards' Lua from Python included) and its cpu.json hints, because
// the duel data and scripts come from engine.js loadDuelResources, which the mod loader has already merged.
//   job: {id, name, deck: {main, extra}, opponent: {name, main, extra}, games (1-100), seed, maxTurns}
import { loadDuelResources } from './engine.js';
import { currentTest } from './mod-test.js';
import { deckProblems, summarize, LIMITS, playDeckGame } from './mod-deck-test-core.js';

// HTML-escape text before it goes into the panel
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
let pool = null,
  worker = null;
// The card list (content.cards + tokenCards) from the game's start, kept for the next test of the same mod version.
export const deckTestReady = () => !!pool;

// Posts a message to the Mod Maker window that opened this page (only to the origin the test came from).
async function reply(message) {
  const test = await currentTest().catch(() => null);
  if (test?.origin)
    try {
      window.opener?.postMessage({ type: 'ygo-mod-deck-test', ...message }, test.origin);
    } catch {}
}
// Shows the small status box at the bottom right of the game; its Close button also stops the running worker.
function panel(html) {
  let box = document.querySelector('.mod-deck-test');
  if (!box) {
    box = document.createElement('div');
    box.className = 'mod-deck-test';
    box.style.cssText =
      'position:fixed;right:12px;bottom:12px;z-index:10050;max-width:340px;padding:12px 14px;border-radius:10px;background:rgba(10,18,32,.94);color:#fff;border:1px solid #bcdff6;font:14px/1.4 sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.5)';
    document.body.append(box);
  }
  box.innerHTML =
    html +
    '<div style="margin-top:8px;text-align:right"><button type="button" style="background:#bcdff6;color:#0a1220;border:0;border-radius:6px;padding:4px 10px">Close</button></div>';
  box.querySelector('button').onclick = () => {
    worker?.postMessage({ type: 'stop' });
    box.remove();
  };
}
// Keeps only positive whole card ids
const ids = list => (Array.isArray(list) ? list : []).map(Number).filter(n => Number.isInteger(n) && n > 0);

// Runs the deck test job from the Maker: checks the decks, then plays the duels in a Web Worker (or on this page one per tick when workers are not available)
// and reports started / progress / done / error to the Maker. `cards` (first call) is the card list kept in `pool`.
export async function runDeckTest(raw, cards = null) {
  if (cards) pool = cards;
  const job = {
    ...raw,
    deck: { main: ids(raw?.deck?.main), extra: ids(raw?.deck?.extra) },
    opponent: {
      name: String(raw?.opponent?.name || 'the game deck'),
      main: ids(raw?.opponent?.main),
      extra: ids(raw?.opponent?.extra)
    },
    games: Math.max(1, Math.min(LIMITS.games, Math.round(Number(raw?.games) || 10))),
    seed: Number(raw?.seed) >>> 0 || Date.now() >>> 0,
    maxTurns: Math.max(5, Math.min(LIMITS.maxTurns, Number(raw?.maxTurns) || LIMITS.maxTurns))
  };
  const name = String(raw?.name || 'Your deck'),
    id = raw?.id ?? null;
  const fail = async message => {
    panel(`<b>Deck test</b><p>${esc(message)}</p>`);
    await reply({ id, state: 'error', message });
  };
  if (!pool) return fail('The game has not finished starting.');
  const known = new Set(pool.map(c => Number(c.id))),
    unknown = [...new Set([...job.deck.main, ...job.deck.extra, ...job.opponent.main, ...job.opponent.extra])].filter(
      x => !known.has(x)
    );
  if (unknown.length)
    return fail(`Cards the game does not know: ${unknown.slice(0, 8).join(', ')}${unknown.length > 8 ? '…' : ''}.`);
  if (job.deck.main.length < 20 || job.opponent.main.length < 20)
    return fail('Both decks need at least 20 Main Deck cards to duel.');
  const warnings = [...deckProblems(job.deck, name), ...deckProblems(job.opponent, job.opponent.name)];
  panel(`<b>Deck test</b><p>${esc(name)} against ${esc(job.opponent.name)}: ${job.games} CPU duels…</p>`);
  await reply({ id, state: 'started', games: job.games, warnings });
  const [data, scripts] = await loadDuelResources();
  // The utility scripts plus the scripts of the cards in both decks.
  const used = new Set(
      [...job.deck.main, ...job.deck.extra, ...job.opponent.main, ...job.opponent.extra].map(x => `c${x}.lua`)
    ),
    subset = {};
  for (const [k, v] of Object.entries(scripts)) if (!/^c\d+\.lua$/.test(k) || used.has(k)) subset[k] = v;
  const results = [];
  const progress = r => {
    results.push(r);
    const s = summarize(results);
    panel(
      `<b>Deck test</b><p>${esc(name)} against ${esc(job.opponent.name)}: ${results.length} / ${job.games} duels · ${s.wins} won, ${s.losses} lost, ${s.draws} drawn</p>`
    );
    void reply({ id, state: 'progress', done: results.length, games: job.games, summary: s });
  };
  const finish = summary => {
    const rate = summary.winRate === null ? '—' : `${Math.round(summary.winRate * 100)}%`;
    panel(
      `<b>Deck test done</b><p>${esc(name)} against ${esc(job.opponent.name)}: won ${summary.wins} of ${summary.games} (${rate}), ${summary.averageTurns?.toFixed(1) ?? '—'} turns on average.${summary.failed ? ` ${summary.failed} duels failed.` : ''}</p>${window.opener ? '<p style="opacity:.75">The results are in the Mod Maker too.</p>' : ''}`
    );
    void reply({ id, state: 'done', summary, warnings });
  };
  try {
    worker = new Worker(new URL('./mod-deck-test-worker.js', import.meta.url), { type: 'module' });
  } catch {
    worker = null;
  }
  if (worker) {
    const w = worker;
    worker.onmessage = ({ data: m }) => {
      // The worker says when its imports are loaded; a job sent before that was lost (2026-12-09).
      if (m.type === 'ready') w.postMessage({ type: 'run', cards: pool, data, scripts: subset, job });
      else if (m.type === 'missing') worker.postMessage({ type: 'script', name: m.name, text: scripts[m.name] || '' });
      else if (m.type === 'game') progress(m);
      else if (m.type === 'done') {
        finish(m.summary);
        worker.terminate();
        worker = null;
      } else if (m.type === 'failed') {
        void fail(`The duels could not run: ${m.error}`);
        worker.terminate();
        worker = null;
      }
    };
    worker.onerror = e => {
      void fail(`The duels could not run: ${e.message || 'worker error'}`);
      worker?.terminate();
      worker = null;
    };
    return;
  }
  // No module workers (old WebViews): on this page, one duel per tick so the screen keeps drawing.
  const { MobileDuel } = await import('./duel.js'),
    { shuffleCPUDeck } = await import('./cpu-deck-model.js');
  const engine = await new MobileDuel(pool).init([data, scripts]);
  for (let g = 0; g < job.games; g++) {
    await new Promise(resolve => setTimeout(resolve, 0));
    const r = playDeckGame(
      engine,
      shuffleCPUDeck,
      job.deck,
      job.opponent,
      (job.seed + Math.imul(g + 1, 0x9e3779b9)) >>> 0,
      g % 2,
      job
    );
    progress(r);
  }
  finish(summarize(results));
}
