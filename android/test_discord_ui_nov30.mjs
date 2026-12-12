// Discord fixes, 2026-11-30 (reports since the v0.2.49 review).
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { hasCode, hasCodeAnyName } from './source-text.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)),
  read = p => fs.readFileSync(root + p, 'utf8').replace(/^﻿/, '');

// 1. Reroll double tap (Lexi): a second reroll tap within the lock is swallowed, a later one goes through.
const { createRerollTapLock, REROLL_SELECTOR, REROLL_LOCK_MS } = await import('./web/reroll-tap-lock.js');
let t = 1000;
const lock = createRerollTapLock({ now: () => t });
const el = {};
assert.equal(lock(el), false, 'first tap rerolls');
t += 150;
assert.equal(lock(el), true, 'double tap swallowed');
t += REROLL_LOCK_MS;
assert.equal(lock(el), false, 'a deliberate later tap rerolls');
for (const s of ['[data-do*="reroll"]', '[data-tag*="reroll"]', '[data-reward-reroll]'])
  assert(REROLL_SELECTOR.includes(s));
const mobile = read('android/web/mobile.js');
assert.match(
  mobile,
  /import\s*\{\s*installRerollTapLock\s*\}\s*from\s*['"]\.\/reroll-tap-lock\.js['"];?\s*installRerollTapLock\(\);/
);

// 2. Drag attack onto a monster (Nori): no "Cancel attack" X while the drag still owes its target.
assert.ok(hasCodeAnyName(mobile, "attackTargetSelection(NAME)&&NAME.can_cancel&&!attackDrag.owesTarget?duelCancel('Cancel attack'"));
assert.ok(hasCode(read('android/web/attack-drag.js'), 'get owesTarget(){return !!intent&&!intent.direct'));

// 3. Tag: Exit room forgets the room, so Tag never drops the player back into a dead room (DeathzTheAwesome).
const tag = read('android/web/tag-ui.js');
assert.ok(
  hasCode(
    tag,
    "if(action==='exit'||action==='confirm-exit'){this.working=true;try{if(this.session)try{await this.session.exit()}catch(error){console.warn('Leaving the tag room failed',error)}forgetRoom();"
  )
);
// 4. Tag opponent picks always show the team's coins (Nori).
assert.ok(
  hasCodeAnyName(tag, 'const coinsLine=`<span class="tag-boss-coins"> · Team coins ${coinLabel(NAME.gold)}</span>`;')
);

// 5. Challenge LVL -1 switches off relics and curses (Draco): no "or" in de/es/pt/ko/zh.
const want = {
  de: 'Alle Relikte und Flüche deaktivieren',
  es: 'Desactiva todas las reliquias y maldiciones',
  pt: 'Desativar todas as relíquias e maldições',
  ko: '모든 유물과 저주 비활성화',
  zh: '禁用所有遗物和诅咒'
};
for (const [l, v] of Object.entries(want)) {
  const ui = JSON.parse(read(`data/i18n/ui/${l}.json`));
  assert.equal(ui['Disable all relics or curses'], v, l);
  assert(!/oder|ou |또는|或/.test(ui['-1 · Disable all relics or curses']), l);
}
// 6. No automatic Tag reconnect (user, 2026-11-30, Discord GallowedCorsair): a window asks Rejoin / Leave it.
const rejoin = tag.slice(
  tag.search(/async\s+autoRejoin\s*\(\)\s*\{/),
  tag.search(/async\s+rejoinSavedRoom\s*\(\)\s*\{/)
);
assert(rejoin.length > 0 && !/this\.action\('rejoin'/.test(rejoin), 'autoRejoin no longer reconnects by itself');
assert.ok(hasCode(rejoin, "this.dialog('Rejoin your Tag run?'"));
assert.ok(hasCode(rejoin, "button('Leave it','forget-saved-room')"));
assert.ok(hasCode(rejoin, "button('Rejoin','rejoin-saved-room'"));
assert.match(tag, /async\s+rejoinSavedRoom\s*\(\)\s*\{[^]*?this\.action\(\s*['"]rejoin['"],\s*\{\s*code:\s*room\.code/);
assert.ok(hasCode(tag, "action==='forget-saved-room'){forgetRoom();this.render();return}await this.rejoinSavedRoom()"));
for (const l of ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'zh']) {
  const ui = JSON.parse(read(`android/web/i18n/${l}.json`)).ui;
  for (const s of [
    'Rejoin your Tag run?',
    'You left this Tag room before the run was over. Rejoin it, or leave it and start something new?',
    'Rejoin',
    'Leave it'
  ])
    assert(ui[s], l + ' ' + s);
}
console.log(
  'PASS discord ui nov30: reroll tap lock, drag attack X, Tag exit forgets the room, Tag coins, LVL -1 wording'
);
