// Shadow Betting fixes from itch.io feedback (2026-11-29): "Before they even began to fight I had to fill the bar, which
// takes way too many clicks", "I have no idea what which upgrade does", and a full screen button for the web version.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hasCode, matchingBrace } from './source-text.mjs';
const rows = new Map();
globalThis.localStorage = {
  getItem: k => rows.get(k) ?? null,
  setItem: (k, v) => rows.set(k, String(v)),
  removeItem: k => rows.delete(k)
};
globalThis.location = { hostname: '127.0.0.1', href: 'http://127.0.0.1/' };
globalThis.window = { addEventListener() {} };
globalThis.addEventListener = () => {};
globalThis.document = {
  hidden: false,
  addEventListener() {},
  documentElement: { classList: { contains: () => false } },
  createElement: () => ({})
};
if (!globalThis.navigator) globalThis.navigator = {};
const M = await import('./web/idle-bets-model.js');
const { DuelBets } = await import('./web/idle-bets.js');

// ---- the first-time tips and the Cheering/Cheats tutorial are visible and clickable ----
// They share the tooltip class .db-tip, which is invisible until hovered; that froze the first duel behind an unseen tutorial.
{
  // idle-bets.css is formatted with Prettier; this puts the rules back to the compact form the checks below read.
  const css = fs
    .readFileSync(new URL('./web/idle-bets.css', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/;}/g, '}');
  const fix = css.lastIndexOf('.db-tier-tip.db-tip{opacity:1;pointer-events:auto');
  assert.ok(fix > 0, 'tips and the tutorial override the hidden tooltip style');
  const later = css.slice(fix + 10);
  assert.ok(
    !/\.db-tier-tip[^{]*\{[^}]*opacity:0/.test(later) && !/\.db-tip\{[^}]*opacity:0/.test(later),
    'nothing after it hides them again'
  );
}

// ---- a tip that waits on the board releases it after 20 s at most ----
{
  const timers = [];
  const real = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms) => {
    timers.push({ fn, ms });
    return timers.length;
  };
  try {
    const g = Object.create(DuelBets.prototype);
    Object.assign(g, { state: { ...M.newState(), tips: {} }, cheerTutorial: () => true });
    const replay = { hold: 0 },
      icon = { classList: { add() {}, remove() {} }, remove() {} };
    assert.equal(g.cheatTip('heal', replay, icon), true, 'the first cheat shows the tutorial');
    assert.equal(replay.hold, Infinity, 'and the board waits');
    const safety = timers.find(t => t.ms === 20000);
    assert.ok(safety, 'with a 20 s safety release');
    safety.fn();
    assert.equal(replay.hold, 0, 'the duel goes on even if the tip is never closed');
  } finally {
    globalThis.setTimeout = real;
  }
}

// ---- the cheer bar: about 50 taps at first, and cheering is optional ----
{
  const s = M.newState();
  let taps = 0,
    ev = null;
  while (!ev && taps < 1000) {
    ev = M.cheerTap(s);
    taps++;
  }
  assert.ok(taps >= 45 && taps <= 55, 'about 50 taps: ' + taps);
  const js = fs.readFileSync(new URL('./web/idle-bets.js', import.meta.url), 'utf8');
  assert.ok(js.includes('It is optional: the duels play on by themselves.'), 'the tutorial says cheering is optional');
}

// ---- no cheats (and no tutorial pause) before the first-steps guide is done ----
{
  const js = fs.readFileSync(new URL('./web/idle-bets.js', import.meta.url), 'utf8');
  const start = js.indexOf(' maybeCheat(view'),
    body = js.slice(start, matchingBrace(js, js.indexOf('{', start)) + 1);
  assert.ok(hasCode(body, 'state.guide<M.GUIDE_DONE)return'), 'cheats wait for the guide');
}

// ---- every upgrade says what it does, right in the shop row ----
{
  const g = Object.create(DuelBets.prototype);
  g.state = M.newState();
  g.buyLabel = () => '1';
  for (const it of M.ITEMS) {
    const d = g.itemDesc(it.id);
    assert.ok(d && d.length > 8, 'a description for ' + it.id + ': ' + d);
  }
  const html = g.shopRows(M.ITEMS.slice(0, 3));
  assert.equal((html.match(/class="db-item-desc"/g) || []).length, 3, 'shown under each name');
}
// ---- no Skip in Destiny Duels (user, 2026-11-30: "remove the skip button from destiny duels") ----
{
  const js = fs.readFileSync(new URL('./web/idle-bets.js', import.meta.url), 'utf8'),
    css = fs.readFileSync(new URL('./web/idle-bets.css', import.meta.url), 'utf8');
  assert.ok(!/db-dd-skip|skipEl/.test(js) && !/db-dd-skip|destiny-skip/.test(css), 'no Skip button on Destiny Duels');
}
console.log('Shadow Betting feedback fixes tests passed');
