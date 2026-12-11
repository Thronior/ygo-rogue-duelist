// Settings -> Effects "Boss Duel Music" (user, 2026-12-01): on (default) boss duels (every third duel) play the boss's own
// theme; off they play the player's chosen character/opponent music, else the normal duel playlist.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { looseCode } from './source-text.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)),
  read = p => fs.readFileSync(root + p, 'utf8').replace(/^﻿/, '');
globalThis.document ??= { documentElement: { classList: { toggle() {}, add() {}, remove() {} }, dataset: {} } };
const opts = await import('./web/effect-options.js');
assert(
  opts.VISUAL_EFFECTS.some(([k, l]) => k === 'bossMusic' && l === 'Boss Duel Music'),
  'listed under Effects'
);
assert.equal(opts.effectOn('bossMusic'), true, 'on by default');
const mobile = read('android/web/mobile.js');
assert.match(
  mobile,
  new RegExp(
    looseCode(
      "const bossDuel=((run?.round??0)+1)%3===0;if(!bossDuel||!effectOn('bossMusic')){if(has(yours))return yours;if(has(mine))return mine}if(bossDuel&&!effectOn('bossMusic'))return 'duel';"
    ).source +
      '\\s*(?:' +
      looseCode("if(!bossDuel&&screenPicks('duel'))return 'duel';").source +
      '\\s*)?' +
      looseCode('return').source +
      /\s*\(?\s*(?:modDuelMusic\([^)]*\)\s*\|\|\s*)?duelTheme\(opponent\?\.name\)\s*\)?\s*[;,]?\s*\}/.source
  )
);
// The logic, replayed: on -> boss theme on boss rounds; off -> chosen music, else 'duel'.
const pick = ({ round, on, yours, mine, theme }) => {
  const bossDuel = (round + 1) % 3 === 0;
  if (!bossDuel || !on) {
    if (yours) return yours;
    if (mine) return mine;
  }
  if (bossDuel && !on) return 'duel';
  return theme;
};
assert.equal(pick({ round: 2, on: true, yours: 'a', theme: 'boss' }), 'boss');
assert.equal(pick({ round: 2, on: false, yours: 'a', theme: 'boss' }), 'a');
assert.equal(pick({ round: 2, on: false, theme: 'boss' }), 'duel');
assert.equal(pick({ round: 1, on: false, theme: 'opp' }), 'opp', 'normal duels unchanged');
for (const l of ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'zh']) {
  const ui = JSON.parse(read(`android/web/i18n/${l}.json`)).ui;
  for (const s of ['Boss Duel Music', "Boss duels play the boss's own theme."]) assert(ui[s], l + ' ' + s);
}
console.log(
  'PASS boss duel music toggle: Effects switch, on by default, off plays chosen or normal duel music in boss duels, 8 languages'
);
