// The Mod Maker's deck test (user 2026-12-09: "a quick CPU test duel" on the opponent deck builder): CPU against CPU,
// the mod's deck against a game deck, headless. The same duel loop as the deck balance sim (tools/deck-sim
// sim_shared.mjs playGame, Watch CPU Duel's setup): 8,000 LP, five-card hands, a seeded CPU shuffle, each seat answered by
// the CPU (engine.auto). No DOM here: the worker (mod-deck-test-worker.js) and Node tests run it.
// Lua run at duel start: SHADOW_RUN_RNG 2 and the anti-streak hook (if the engine has it), so test duels use neutral
// settings instead of any run's relics.
export const NEUTRAL_PASSIVES =
  '-- SHADOW_RUN_RNG 2\nif Duel.EnableRogueAntiStreak then Duel.EnableRogueAntiStreak() end';
// games: most duels per test; maxTurns: duels still running then count as draws; maxDecisions: guard against loops.
export const LIMITS = { games: 100, maxTurns: 80, maxDecisions: 10000 };

// The checks the game's own decks pass: 40-60 Main Deck cards, at most 15 in the Extra Deck, 3 copies of a card.
export function deckProblems(deck, label = 'The deck') {
  const out = [],
    main = deck?.main || [],
    extra = deck?.extra || [];
  if (main.length < 40 || main.length > 60) out.push(`${label} has ${main.length} Main Deck cards (40 to 60).`);
  if (extra.length > 15) out.push(`${label} has ${extra.length} Extra Deck cards (15 at most).`);
  const n = new Map();
  for (const id of [...main, ...extra]) n.set(id, (n.get(id) || 0) + 1);
  for (const [id, k] of n) if (k > 3) out.push(`${label} holds ${k} copies of card ${id} (3 at most).`);
  return out;
}
// A different but repeatable seed for each game of a test.
const seedOf = (base, g) => (base + Math.imul(g + 1, 0x9e3779b9)) >>> 0;
// One duel; seat 0 starts. Result from the tested deck's side: win, loss, draw (or the turn cap) or failed.
export function playDeckGame(
  engine,
  shuffle,
  tested,
  other,
  seed,
  testedSeat,
  { maxTurns = LIMITS.maxTurns, maxDecisions = LIMITS.maxDecisions } = {}
) {
  const seats = testedSeat === 0 ? [tested, other] : [other, tested];
  let state,
    decisions = 0;
  try {
    state = engine.start(
      shuffle(seats[0].main, seed, 0),
      shuffle(seats[1].main, seed, 1),
      8000,
      8000,
      5,
      seed,
      seats[0].extra || [],
      seats[1].extra || [],
      NEUTRAL_PASSIVES
    );
    engine.replayRecord = null; // test duels are not kept as replays
    while (!state.finished && decisions < maxDecisions && state.turn <= maxTurns) {
      state = engine.respond(engine.auto());
      decisions++;
    }
    if (!state.finished) return { result: 'draw', capped: true, turns: state.turn };
    const w = state.finished.player;
    return { result: w !== 0 && w !== 1 ? 'draw' : w === testedSeat ? 'win' : 'loss', turns: state.turn };
  } catch (error) {
    return { result: 'failed', error: String(error?.message || error), turns: state?.turn ?? 0 };
  } finally {
    try {
      engine.destroy();
    } catch {}
  }
}
// N duels, the tested deck going first in every other one. onGame(result, index) after each.
// Runs the job {games, seed, deck, opponent, maxTurns?, maxDecisions?}; games are clamped to 1-LIMITS.games (default 10).
export function playDeckTest(engine, shuffle, job, onGame = () => {}) {
  const games = Math.max(1, Math.min(LIMITS.games, Math.round(Number(job.games) || 10))),
    base = Number(job.seed) >>> 0 || 12345,
    out = [];
  for (let g = 0; g < games; g++) {
    const r = playDeckGame(engine, shuffle, job.deck, job.opponent, seedOf(base, g), g % 2, job);
    out.push(r);
    onGame(r, g);
  }
  return summarize(out);
}
// Totals for the Mod Maker: winRate counts a draw as half a win and ignores failed games; errors lists up to 5 distinct messages.
export function summarize(results) {
  const count = k => results.filter(r => r.result === k).length,
    played = results.filter(r => r.result !== 'failed');
  const wins = count('win'),
    losses = count('loss'),
    draws = count('draw');
  return {
    games: results.length,
    wins,
    losses,
    draws,
    failed: count('failed'),
    capped: results.filter(r => r.capped).length,
    winRate: played.length ? (wins + draws / 2) / played.length : null,
    averageTurns: played.length ? played.reduce((n, r) => n + r.turns, 0) / played.length : null,
    errors: [...new Set(results.filter(r => r.error).map(r => r.error))].slice(0, 5)
  };
}
