// Behaviour flags of 2026-11-30 (builds 0.2.48-0.2.50). Replayed flags are skipped when the flag folder is not on this
// machine; the relic script checks always run.
// 24ecd063: two Kuriboh chained to one 300-damage attack (fixed Nov 29, flag b8d62d67; kept here).
// 69ae065f: Boss Monster negated the CPU's Monster Reborn on a Ritual Monster in the player's GY (relic read "you control"
//           as any location) -> artifact_effects.py boss_monster only counts the Monster Zone.
// e5348a4a: Tribute to the Doomed thrown into the player's unused Boss Monster (Blue-Eyes, Level 8).
// 6e313eb0: Thousand Energy on the CPU's own first turn (turn 2 when it goes first), when nothing can attack.
// 0c66ec86: Back to Square One on a Normal Monster that Normal Barrier makes unaffected by the CPU's Spells.
// ec5a948e: Hyosube (1500) attacked Zoma the Spirit at 900 LP; Zoma's burn was lethal.
// 7f61d67c: Breaker aimed at Mystic Plasma Zone kept by Necrovalley Throne while Royal Decree was beside it.
// 4466b84d: Raigeki Break held through a 2200 direct attack at 3100 LP, then spent on the same attacker after battle.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { MobileDuel, M } from './web/duel.js';
import { parse } from './web/replays.js';
import { hasCode } from './source-text.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)),
  read = p => fs.readFileSync(root + p, 'utf8').replace(/^\uFEFF/, ''),
  json = p => JSON.parse(read(p));
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};

// Relic script: Boss Monster only protects monsters on the field.
const relics = read('artifact_effects.py');
ok(
  hasCode(relics, 'c:IsLocation(LOCATION_MZONE) and c:IsControler(0) and c:IsMonster() and c:IsLevelAbove(7)'),
  'Boss Monster counts only Monster Zone targets'
);
const policy = read('android/web/smart_policy.js');
ok(
  hasCode(policy, "relic(c.controller,'necrovalley_throne')&&(data(c).type&0x80000)") ||
    hasCode(policy, "relic(c.controller,'necrovalley_throne')&&data(c).type&0x80000") ||
    (hasCode(policy, "relic(c.controller,'necrovalley_throne')&&data(c).type&TYPE_FIELD") &&
      hasCode(policy, 'const TYPE_FIELD=0x80000;')),
  'Necrovalley Throne keeps the Field Spell in effectShielded'
);
ok(hasCode(policy, "relic(0,'boss_monster')&&!e.bossMonsterSpent"), 'removalAffects reads an unused Boss Monster');
ok(hasCode(read('android/web/duel.js'), 'bossMonsterSpent=true'), 'duel.js records Boss Monster once spent');

const folder = 'D:/Codex Exports/Replays/flags-20261130/replays/';
if (fs.existsSync(folder)) {
  const meta = json('android/web/content.json'),
    cards = [...meta.cards, ...(meta.tokenCards || [])];
  const duel = await new MobileDuel(cards).init([
    json('android/web/engine-data.json'),
    json('android/web/scripts.json')
  ]);
  const file = prefix => fs.readdirSync(folder).find(f => f.startsWith(prefix));
  const answerAt = (prefix, step) => {
    const rec = parse(gunzipSync(fs.readFileSync(folder + file(prefix))).toString());
    duel.start(...rec.start);
    for (let i = 0; i < rec.responses.length; i++) {
      const m = duel.pending,
        r = rec.responses[i];
      assert(m, `no prompt at ${i}`);
      if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN) continue;
      if (m.type === M.SELECT_CHAIN && r.type !== 8) {
        duel.respond({ type: 8, index: null });
        i--;
        continue;
      }
      if (i === step) {
        assert.equal(m.player, 1, `the CPU answers ${prefix}@${step}`);
        return { prompt: m, answer: duel.auto() };
      }
      duel.respond(r);
    }
    throw Error(`step ${step} not reached`);
  };
  const picked = ({ prompt, answer }) =>
    answer.index == null ? null : duel.name((prompt.selects || prompt.activates || [])[answer.index]?.code);
  const pickedCard = ({ prompt, answer }) => duel.name(prompt.selects?.[(answer.indicies || [])[0]]?.code);

  // 24ecd063 step 78: Yellow Gadget 2000 attacks Juragedo 1700 (300 damage at 9000 LP): no Kuriboh.
  const kuriboh = answerAt('24ecd06318', 78);
  ok(picked(kuriboh) !== 'Kuriboh', 'no Kuriboh for 300 damage');

  // e5348a4a step 8: Tribute to the Doomed picks Axe Raider, not the Blue-Eyes behind an unused Boss Monster.
  const doomed = answerAt('e5348a4a1e', 8);
  ok(pickedCard(doomed) === 'Axe Raider', `Tribute to the Doomed avoids Boss Monster (picked ${pickedCard(doomed)})`);

  // 6e313eb0 step 6: the CPU's first turn: no Thousand Energy.
  const energy = answerAt('6e313eb023', 6);
  ok(
    !(
      energy.answer.action === 5 && duel.name(energy.prompt.activates[energy.answer.index]?.code) === 'Thousand Energy'
    ),
    'no Thousand Energy on the opening turn'
  );

  // 0c66ec86 step 62: both of the player's monsters are Normal Monsters under Normal Barrier: no Back to Square One.
  const square = answerAt('0c66ec8630', 62);
  ok(
    !(
      square.answer.action === 5 &&
      duel.name(square.prompt.activates[square.answer.index]?.code) === 'Back to Square One'
    ),
    'Back to Square One is not cast into Normal Barrier'
  );

  // ec5a948e step 71: Hyosube's target is not Zoma the Spirit at 900 LP.
  const zoma = answerAt('ec5a948e5f', 71);
  ok(
    pickedCard(zoma) !== 'Zoma the Spirit',
    `Hyosube does not attack Zoma for lethal burn (picked ${pickedCard(zoma)})`
  );

  // 7f61d67c step 251: Breaker destroys Royal Decree, not the Field Spell Necrovalley Throne protects.
  const breaker = answerAt('7f61d67cfb', 251);
  ok(pickedCard(breaker) === 'Royal Decree', `Breaker takes Royal Decree (picked ${pickedCard(breaker)})`);

  // 4466b84d step 240: X-Head Cannon attacks directly for 2200 at 3100 LP: Raigeki Break now.
  const brk = answerAt('4466b84d58', 240);
  ok(picked(brk) === 'Raigeki Break', 'Raigeki Break answers the 2200 direct attack');
} else console.log('flag folder not on this machine: replay checks skipped');
console.log(`PASS cpu flags nov30 (${checks} checks)`);
