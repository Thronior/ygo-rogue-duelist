// Discord requests, 2026-12-01 (second batch). Run from the repo root: runtime\ai\node.exe android\test_discord_dec1b.mjs
// 1. Relic search by effect text (X0dia): the Collection's relic search (and the Stats relic search) match relic names AND
//    effect text, in English and the player's language, like card search. Undiscovered fused relics stay hidden.
// 2. Shadow Betting: Settings › Sound › Cheer music (Figgy), on by default; off, a full cheer bar never interrupts the music.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { anyNameCode, looseCode } from './source-text.mjs';
const web = new URL('./web/', import.meta.url),
  read = p => fs.readFileSync(new URL(p, web), 'utf8');
const rows = new Map();
globalThis.localStorage = {
  getItem: k => rows.get(k) ?? null,
  setItem: (k, v) => rows.set(k, String(v)),
  removeItem: k => rows.delete(k)
};
globalThis.MutationObserver = class {
  observe() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
};
globalThis.NodeFilter = { SHOW_TEXT: 4 };
globalThis.Audio ??= class {
  play() {
    return Promise.resolve();
  }
  pause() {}
};
globalThis.document = {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
  createElement: () => ({}),
  createTreeWalker: () => ({ nextNode: () => null }),
  documentElement: { classList: { contains: () => false } },
  body: {
    childNodes: [],
    nodeType: 0,
    querySelectorAll: () => [],
    getAttribute: () => null,
    hasAttribute: () => false
  },
  querySelectorAll: () => []
};
globalThis.location = { hostname: '127.0.0.1', href: 'http://127.0.0.1/', search: '' };
globalThis.window = { addEventListener() {} };
globalThis.addEventListener = () => {};
if (!globalThis.navigator) globalThis.navigator = {};
globalThis.fetch = async url => ({
  ok: true,
  json: async () => JSON.parse(fs.readFileSync(new URL(String(url), web), 'utf8'))
});

// ---- 1. relic search ----
const i18n = await import('./web/i18n.js');
const content = JSON.parse(read('content.json'));
i18n.attachContent(content);
const relicId = name => Object.keys(content.artifacts).find(k => content.artifacts[k][0] === name);
const staff = relicId('Magician Staff');
assert.ok(staff, 'Magician Staff exists');
const search = q => Object.keys(content.artifacts).filter(id => i18n.relicMatchesQuery(id, q));
// "Dark Magician" finds every relic whose effect names it, not only names that contain it.
const dm = search('Dark Magician');
for (const id of dm) assert.match(i18n.foldSearch(content.artifacts[id][0] + ' ' + content.artifacts[id][2]), /dark/);
assert.ok(dm.includes(staff), 'Magician Staff supports Dark Magician');
assert.ok(dm.length >= 5, 'several Dark Magician relics: ' + dm.length);
assert.ok(
  dm.some(id => !/dark magician/i.test(content.artifacts[id][0])),
  'matched by effect text'
);
// Names still match, words in any order, case and accents ignored; an empty query matches all.
assert.ok(search('STAFF magician').includes(staff));
assert.ok(i18n.relicMatchesQuery(staff, ''));
assert.ok(!i18n.relicMatchesQuery(staff, 'zzzz-no-relic'));
// French: the translated name and effect match (as the UI shows them), English still does.
await i18n.setLanguage('fr', { remember: false });
const frName = i18n.t(content.artifacts[staff][0]),
  frText = i18n.t(content.artifacts[staff][2]);
assert.ok(frText && frText !== content.artifacts[staff][2], 'Magician Staff has French text');
const frWord = i18n
  .foldSearch(frText)
  .split(/[^a-z]+/)
  .filter(w => w.length > 6 && !i18n.foldSearch(content.artifacts[staff][2]).includes(w))[0];
assert.ok(frWord, 'a French-only word in the effect');
assert.ok(i18n.relicMatchesQuery(staff, frWord), 'French effect word: ' + frWord);
assert.ok(i18n.relicMatchesQuery(staff, frName.toUpperCase()), 'French name: ' + frName);
assert.ok(i18n.relicMatchesQuery(staff, 'dark magician'), 'English still matches');
await i18n.setLanguage('en', { remember: false });
assert.ok(!i18n.relicMatchesQuery(staff, frWord), 'English again: French words stop matching');
// The Collection filters by name and text only after leaving out undiscovered fused relics; cards keep card search.
const mobile = read('mobile.js');
const code = snippet => looseCode(snippet).source;
const collect = mobile.slice(
  mobile.search(looseCode('function renderCollection(){')),
  mobile.search(new RegExp(code("if(collectionKind==='relics')") + '\\s*\\{?\\s*' + code('rows=sortRelicCollection')))
);
const at = snippet => collect.search(anyNameCode(snippet));
// NAME stands for the row's local name (any name, the same one throughout one pattern).
const anyName = snippet => anyNameCode(snippet).source;
assert.ok(
  at('(state.profile?.fused_relics||[]).includes(id)') < at('relicMatchesQuery(NAME.id,collectionQuery)'),
  'fused relics hidden first'
);
// The relic branch: undiscovered (locked) relics by name, the rest by relicMatchesQuery; parentheses are optional.
const lockedOrText = anyName(
  'NAME.locked?NAME.name.toLowerCase().includes(collectionQuery.toLowerCase()):relicMatchesQuery(NAME.id,collectionQuery)'
);
assert.match(
  collect,
  new RegExp(
    anyName("collectionKind==='cards'?cardMatchesQuery(card(NAME.id),collectionQuery):collectionKind==='relics'?") +
      '\\s*(?:\\(\\s*' +
      lockedOrText +
      '\\s*\\)|' +
      lockedOrText +
      '|' +
      anyName('relicMatchesQuery(NAME.id,collectionQuery)') +
      ')\\s*:'
  )
);
// Stats: undiscovered fused relics match by name only, so a search cannot hint at their effect.
assert.match(
  mobile,
  looseCode(
    'const relicStatsSearch=id=>(content.fusedRelics||[]).includes(id)&&!(state.profile?.fused_relics||[]).includes(id)?content.artifacts[id][0]:relicSearchText(id);'
  )
);
assert.match(mobile, /<tr data-name="\$\{esc\(relicStatsSearch\([A-Za-z_$][\w$]*\.id\)\)\}">/);

// ---- 2. Shadow Betting cheer music switch ----
const M = await import('./web/idle-bets-model.js');
const { DuelBets } = await import('./web/idle-bets.js');
{
  const s = M.newState();
  assert.equal(s.settings.noCheerMusic, undefined, 'on by default');
  s.settings.noCheerMusic = true;
  assert.equal(M.sanitize(JSON.parse(JSON.stringify(s))).settings.noCheerMusic, true, 'off is saved');
  assert.equal(M.sanitize({ settings: { noCheerMusic: 'x' } }).settings.noCheerMusic, true);
  assert.equal(M.sanitize({ settings: {} }).settings.noCheerMusic, undefined);
}
const fakeEl = () => ({
  dataset: {},
  title: '',
  classList: { toggle() {} },
  firstChild: { style: {} },
  style: { setProperty() {} }
});
const game = (extra = {}) => {
  const g = Object.create(DuelBets.prototype);
  Object.assign(
    g,
    {
      state: M.newState(),
      links: [],
      languages: null,
      cloud: null,
      audio: null,
      saveInfo: null,
      cheerEl: fakeEl(),
      sectionEl: fakeEl(),
      calls: [],
      renderShop() {}
    },
    extra
  );
  g.onFrenzy = on => g.calls.push(on);
  return g;
};
// On: a full bar starts the cheer music and an empty one stops it.
{
  const g = game();
  g.state.cheerLeft = 5;
  g.paintCheer();
  g.paintCheer();
  assert.deepEqual(g.calls, [true]);
  g.state.cheerLeft = 0;
  g.paintCheer();
  assert.deepEqual(g.calls, [true, false]);
}
// Off: a full bar leaves the music alone.
{
  const g = game();
  g.state.settings.noCheerMusic = true;
  g.state.cheerLeft = 5;
  g.paintCheer();
  g.state.cheerLeft = 0;
  g.paintCheer();
  assert.deepEqual(g.calls, []);
}
// Settings › Sound: the switch, ticked by default; untick it while the cheer track plays and the music goes back.
const audio = {
  v: { music: 60, sound: 40, mute: false },
  get(k) {
    return this.v[k];
  },
  set(k, v) {
    this.v[k] = v;
  }
};
{
  const g = game({ audio });
  const html = g.settingsBody();
  const sound = html.slice(html.indexOf('<h3>Sound</h3>'), html.indexOf('<h3>Display</h3>'));
  assert.match(
    sound,
    /<input type="checkbox" data-cheermusic checked> Cheer music<\/label><p class="db-set-hint">When off, a full cheer bar no longer interrupts the music\.<\/p>/
  );
  assert.ok(
    sound.indexOf('Coin sounds') < sound.indexOf('Cheer music') &&
      sound.indexOf('Cheer music') < sound.indexOf('Mute all sounds')
  );
  g.state.cheerLeft = 5;
  g.paintCheer();
  assert.deepEqual(g.calls, [true]);
  let handler = null;
  g.modal = (title, body, h) => {
    handler = h;
    return { addEventListener() {}, querySelector: () => null };
  };
  g.settings();
  const click = checked =>
    handler({ target: { dataset: {}, closest: sel => (sel === '[data-cheermusic]' ? { checked } : null) } }, null);
  click(false);
  assert.equal(g.state.settings.noCheerMusic, true);
  assert.ok(g.dirty);
  assert.deepEqual(g.calls, [true, false], 'unticked mid-cheer: music handed back');
  assert.match(g.settingsBody(), /data-cheermusic > Cheer music/, 'unticked when off');
  click(true);
  assert.equal(g.state.settings.noCheerMusic, undefined);
  assert.deepEqual(g.calls, [true, false, true], 'ticked again mid-cheer: the cheer track returns');
}
// Shadow Betting's own save: the main game's settings never hold it; mobile.js still only hears onFrenzy.
assert.ok(!mobile.includes('noCheerMusic'), 'not in the main game settings');
// Translated in all 8 languages.
for (const lang of ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'zh']) {
  const ui = JSON.parse(read(`i18n/${lang}.json`)).ui;
  for (const k of ['Cheer music', 'When off, a full cheer bar no longer interrupts the music.'])
    assert.ok(ui[k] && ui[k] !== k, `${lang}: ${k}`);
}
// The shadow-betting branch worktree keeps the same Shadow Betting files (line endings aside).
const tree = new URL('../.claude/worktrees/incremental-minigame-228fdc/android/web/', import.meta.url);
if (fs.existsSync(tree))
  for (const f of ['idle-bets.js', 'idle-bets-model.js'])
    assert.equal(
      fs.readFileSync(new URL(f, tree), 'utf8').replace(/\r/g, ''),
      read(f).replace(/\r/g, ''),
      'worktree copy differs: ' + f
    );
console.log(
  'PASS relic text search (' +
    dm.length +
    ' Dark Magician relics, French "' +
    frWord +
    '"), Shadow Betting cheer music switch'
);
