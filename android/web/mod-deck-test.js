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
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
const DEFAULT_GAMES = 10; // duels when the job names no number
const MIN_TURNS = 5; // the shortest turn limit a job may set
const MIN_MAIN_DECK = 20; // Main Deck cards each side needs to duel
const UNKNOWN_SHOWN = 8; // unknown card ids listed in the error
const GAME_SEED_MIX = 0x9e3779b9; // golden-ratio number that spreads one seed over the games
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
const ids = list => (Array.isArray(list) ? list : []).map(Number).filter(id => Number.isInteger(id) && id > 0);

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
    games: Math.max(1, Math.min(LIMITS.games, Math.round(Number(raw?.games) || DEFAULT_GAMES))),
    seed: Number(raw?.seed) >>> 0 || Date.now() >>> 0,
    maxTurns: Math.max(MIN_TURNS, Math.min(LIMITS.maxTurns, Number(raw?.maxTurns) || LIMITS.maxTurns))
  };
  const name = String(raw?.name || 'Your deck'),
    id = raw?.id ?? null;
  const fail = async message => {
    panel(`<b>Deck test</b><p>${esc(message)}</p>`);
    await reply({ id, state: 'error', message });
  };
  if (!pool) return fail('The game has not finished starting.');
  const known = new Set(pool.map(card => Number(card.id))),
    unknown = [...new Set([...job.deck.main, ...job.deck.extra, ...job.opponent.main, ...job.opponent.extra])].filter(
      id => !known.has(id)
    );
  if (unknown.length)
    return fail(
      `Cards the game does not know: ${unknown.slice(0, UNKNOWN_SHOWN).join(', ')}${unknown.length > UNKNOWN_SHOWN ? '…' : ''}.`
    );
  if (job.deck.main.length < MIN_MAIN_DECK || job.opponent.main.length < MIN_MAIN_DECK)
    return fail('Both decks need at least 20 Main Deck cards to duel.');
  const warnings = [...deckProblems(job.deck, name), ...deckProblems(job.opponent, job.opponent.name)];
  panel(`<b>Deck test</b><p>${esc(name)} against ${esc(job.opponent.name)}: ${job.games} CPU duels…</p>`);
  await reply({ id, state: 'started', games: job.games, warnings });
  const [data, scripts] = await loadDuelResources();
  // The utility scripts plus the scripts of the cards in both decks.
  const used = new Set(
      [...job.deck.main, ...job.deck.extra, ...job.opponent.main, ...job.opponent.extra].map(id => `c${id}.lua`)
    ),
    subset = {};
  for (const [fileName, text] of Object.entries(scripts))
    if (!/^c\d+\.lua$/.test(fileName) || used.has(fileName)) subset[fileName] = text;
  const results = [];
  const progress = result => {
    results.push(result);
    const summary = summarize(results);
    panel(
      `<b>Deck test</b><p>${esc(name)} against ${esc(job.opponent.name)}: ${results.length} / ${job.games} duels · ${summary.wins} won, ${summary.losses} lost, ${summary.draws} drawn</p>`
    );
    void reply({ id, state: 'progress', done: results.length, games: job.games, summary });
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
    const started = worker;
    worker.onmessage = ({ data: message }) => {
      // The worker says when its imports are loaded; a job sent before that was lost (2026-12-09).
      if (message.type === 'ready') started.postMessage({ type: 'run', cards: pool, data, scripts: subset, job });
      else if (message.type === 'missing')
        worker.postMessage({ type: 'script', name: message.name, text: scripts[message.name] || '' });
      else if (message.type === 'game') progress(message);
      else if (message.type === 'done') {
        finish(message.summary);
        worker.terminate();
        worker = null;
      } else if (message.type === 'failed') {
        void fail(`The duels could not run: ${message.error}`);
        worker.terminate();
        worker = null;
      }
    };
    worker.onerror = event => {
      void fail(`The duels could not run: ${event.message || 'worker error'}`);
      worker?.terminate();
      worker = null;
    };
    return;
  }
  // No module workers (old WebViews): on this page, one duel per tick so the screen keeps drawing.
  const { MobileDuel } = await import('./duel.js'),
    { shuffleCPUDeck } = await import('./cpu-deck-model.js');
  const engine = await new MobileDuel(pool).init([data, scripts]);
  for (let game = 0; game < job.games; game++) {
    await new Promise(resolve => setTimeout(resolve, 0));
    const result = playDeckGame(
      engine,
      shuffleCPUDeck,
      job.deck,
      job.opponent,
      (job.seed + Math.imul(game + 1, GAME_SEED_MIX)) >>> 0,
      game % 2,
      job
    );
    progress(result);
  }
  finish(summarize(results));
}
