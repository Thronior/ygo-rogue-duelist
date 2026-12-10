// A mod card's own Chain sometimes moments ("chain_ask", user 2026-12-10; android/web/duel-presentation.js).
//   runtime/ai/node.exe tools/tests/test_mod_chain_ask.mjs
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const { chainWindowAllowed } = await import(pathToFileURL(resolve('android/web/duel-presentation.js')).href);
const cards = {
  1: { name: 'Mine', desc: '', chain_ask: ['summon', 'end_phase'] },
  2: { name: 'Other', desc: 'Draw 1 card.' },
  3: { name: 'Theirs', desc: '', chain_ask: ['any'], chain_ask_turn: 'theirs' }
};
const ctx = { turnPlayer: 0, phase: 4, card: c => cards[c] };
const w = (codes, t, more = {}, mode = 'sometimes') =>
  chainWindowAllowed({ player: 0, selects: codes.map(code => ({ code })), hint_timing: t }, mode, [], {
    ...ctx,
    ...more
  });
const checks = [
  ['asks when a monster is Summoned', w([1], 64), true],
  ['quiet in a plain Main Phase window', w([1], 0), false],
  ['asks in the End Phase', w([1], 0, { phase: 512 }), true],
  ['Chain always unchanged', w([1], 0, {}, 'always'), true],
  ['No chain unchanged', w([1], 64, {}, 'never'), false],
  ['with a game card, the game rules decide for it', w([1, 2], 64), true],
  ['opponent-only card quiet on my turn', w([3], 0), false],
  ['opponent-only card asks on their turn', w([3], 0, { turnPlayer: 1 }), true],
  ['cards without chain_ask unchanged', w([2], 0), w([2], 0, { card: c => ({ ...cards[c], chain_ask: undefined }) })]
];
let fails = 0;
for (const [name, got, want] of checks)
  if (got !== want) {
    fails++;
    console.log(`FAIL ${name}: ${got}`);
  }
console.log(fails ? `${fails} failed` : `PASS (${checks.length} checks)`);
process.exit(fails ? 1 : 0);
