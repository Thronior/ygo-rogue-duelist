// itch Nov 30b (theyliaster, 2026-11-30): "Is there any way to turn off the boss monster music?" Settings → Effects →
// Legendary Monster Music. On (the default) a legendary summon starts its theme, which stays for the rest of the duel;
// off, no theme starts and the duel track plays on untouched. Boss duel themes are not part of this option.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { declarationSource, functionSource, hasCode } from './source-text.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)),
  read = p => fs.readFileSync(root + p, 'utf8').replace(/^﻿/, '');

// A small DOM, enough for the cut-in and the Effects classes.
const classes = new Set(),
  node = () => ({
    style: { setProperty() {} },
    setAttribute() {},
    append() {},
    remove() {},
    animate: () => ({ cancel() {} }),
    isConnected: true
  });
globalThis.document = {
  documentElement: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } },
  createElement: node,
  hidden: false,
  addEventListener() {},
  querySelector: () => null,
  querySelectorAll: () => []
};
const { VISUAL_EFFECTS, effectOn, applyEffectOptions } = await import('./web/effect-options.js');
const { playLegendarySummon } = await import('./web/legendary-summon.js');

// 1. The option exists in Effects and is on by default.
const row = VISUAL_EFFECTS.find(([key]) => key === 'summonMusic');
assert.deepEqual(row, ['summonMusic', 'Legendary Monster Music', 'Their summon theme takes over the duel music.']);
applyEffectOptions(undefined);
assert.equal(effectOn('summonMusic'), true, 'on by default');

// 2. mobile.js's own summonTrack / activeSummonMusic, run against a stub engine and a track() spy.
const mobile = read('android/web/mobile.js');
// activeSummonMusic is a function since the 50K-survey fix (the theme ends once its monster leaves the field).
const summonCode = functionSource(mobile, 'summonTrack') + '\n' + functionSource(mobile, 'activeSummonMusic');
const make = new Function(
  'effectOn',
  'summonMusic',
  'getEngine',
  'track',
  `let engine,snapshot;${summonCode}\nreturn {summonTrack,activeSummonMusic,setEngine:e=>{engine=e},setSnapshot:s=>{snapshot=s}};`
);
const played = [],
  summonMusic = new WeakMap(),
  music = make(effectOn, summonMusic, null, name => played.push(name));
const duel = {};
music.setEngine(duel);

// A legendary summon (Obelisk) in a duel, as mobile.js legendaryCutIn() plays it.
let ticks = 0;
const summon = () =>
  playLegendarySummon(10000000, {
    field: node(),
    image: () => 'x.jpg',
    music: music.summonTrack,
    active: () => ticks++ < 1
  });

// On: the epic summon theme starts and stays the duel's music.
assert.equal(await summon(), true, 'the cut-in played');
assert.deepEqual(played, ['summon-epic'], 'the summon theme starts');
assert.equal(music.activeSummonMusic(), 'summon-epic', 'and stays for the duel');

// Off mid-duel: the summon theme no longer counts, so the next screen draw goes back to the duel track.
applyEffectOptions(['summonMusic']);
assert.equal(effectOn('summonMusic'), false);
assert.equal(music.activeSummonMusic(), undefined, 'turning it off mid-duel drops the summon theme');

// Off: a new duel's legendary summon still plays its cut-in but never touches the music.
const next = {};
music.setEngine(next);
played.length = 0;
ticks = 0;
assert.equal(await summon(), true, 'the cut-in still plays');
assert.deepEqual(played, [], 'no track change, the duel music plays on');
assert.equal(summonMusic.has(next), false, 'nothing remembered');
applyEffectOptions([]);
assert.equal(music.activeSummonMusic(), undefined, 'turning it back on does not start a theme by itself');

// 3. Every place that picks the duel music goes through activeSummonMusic, never the raw WeakMap.
assert.ok(hasCode(mobile, 'if (activeSummonMusic()) return activeSummonMusic();'), 'screenMusic (solo duels)');
assert.ok(
  hasCode(mobile, "track(view.phase === 'duel' ? activeSummonMusic() ||") ||
    hasCode(mobile, "track(view.phase === 'duel' ? (activeSummonMusic() ||"),
  'Tag duels'
);
assert.equal((mobile.match(/summonMusic\.get\(/g) || []).length, 1, 'only activeSummonMusic reads it');
assert.ok(
  hasCode(mobile, 'music: summonTrack,') || hasCode(mobile, 'music: name => summonTrack(name, code),'),
  'the cut-in uses summonTrack'
);
assert.ok(hasCode(read('android/web/legendary-summon.js'), "music(theme.hearts ? 'summon-cute' : 'summon-epic')"));
// Boss duel themes are untouched by this option.
assert.doesNotMatch(read('android/web/music-config.js'), /summonMusic|effectOn/);

// 4. The toggle saves: the Effects change handler writes effectsOff and sends the settings, and storage.py keeps it.
assert.ok(
  hasCode(
    mobile,
    `if (!e.target.matches('[data-visual-effect]')) return;
     const off = new Set(state.settings.effectsOff || []);
     off[e.target.checked ? 'delete' : 'add'](e.target.dataset.visualEffect);
     state.settings.effectsOff = [...off];
     applyEffectOptions(state.settings.effectsOff);
     await command('settings', state.settings)`
  )
);
const python = fs.existsSync(root + 'python/python.exe') ? root + 'python/python.exe' : 'python';
const out = execFileSync(
  python,
  [
    '-B',
    '-c',
    `
import sys,json,tempfile;from pathlib import Path;sys.path.insert(0,'.')
import storage;storage.ROOT=Path(tempfile.mkdtemp())
f=lambda v:(storage.write(storage.ROOT/'settings.json',v),storage.settings())[1]
print(json.dumps([f({}),f({'effectsOff':['summonMusic','flames']})]))`
  ],
  { cwd: root }
).toString();
const [fresh, saved] = JSON.parse(out);
assert.deepEqual(fresh.effectsOff, [], 'a new save has it on');
assert.deepEqual(saved.effectsOff, ['summonMusic', 'flames'], 'off is kept');
assert.ok(VISUAL_EFFECTS.length <= 32, 'every option fits the 32 saved keys');

// 5. The label and hint are translated in all 8 languages.
const catalog = JSON.parse(read('data/i18n/catalog.json'));
for (const text of [row[1], row[2]]) {
  assert.ok(
    catalog.some(r => r.en === text),
    text + ' is in the catalog'
  );
  for (const lang of ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'zh']) {
    const t = JSON.parse(read(`data/i18n/ui/${lang}.json`))[text];
    assert.ok(t && t !== text, `${lang}: ${text}`);
  }
}
console.log('PASS boss music toggle nov30b: on plays the summon theme, off keeps the duel music, saved, 8 languages');
