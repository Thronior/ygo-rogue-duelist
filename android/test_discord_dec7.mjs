// Discord review 2026-12-07: quick fixes from the report (temp/discord-review-2026-12-07.md).
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import url from 'url';
import { hasCode, functionSource, hasCodeAnyName } from './source-text.mjs';

const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.resolve(root, p), 'utf8');
const json = p => JSON.parse(read(p).replace(/^﻿/, ''));

// i18n.js in Node (same mocks as test_i18n.mjs).
const local = {
  data: new Map(),
  getItem(k) {
    return this.data.get(k) ?? null;
  },
  setItem(k, v) {
    this.data.set(k, String(v));
  }
};
globalThis.localStorage = local;
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { languages: ['zh-CN'], language: 'zh-CN' }
});
globalThis.MutationObserver = class {
  observe() {}
  disconnect() {}
};
globalThis.NodeFilter = { SHOW_TEXT: 4 };
globalThis.document = {
  documentElement: { lang: '' },
  body: {
    nodeType: 1,
    tagName: 'BODY',
    closest() {
      return null;
    },
    getAttribute() {
      return null;
    },
    querySelectorAll() {
      return [];
    }
  },
  title: '',
  createTreeWalker() {
    return {
      nextNode() {
        return null;
      }
    };
  }
};
globalThis.window = {
  alert() {},
  confirm() {
    return true;
  }
};
globalThis.fetch = async p => {
  const m = /i18n\/([a-z]{2})\.json/.exec(String(p));
  if (!m) return { ok: false, status: 404 };
  const d = json(`android/web/i18n/${m[1]}.json`);
  return { ok: true, json: async () => d };
};
const i18n = await import(`data:text/javascript;base64,${Buffer.from(read('android/web/i18n.js')).toString('base64')}`);
i18n.attachContent(json('android/web/content.json'));

for (const lang of ['zh', 'de', 'fr']) {
  await i18n.setLanguage(lang, { remember: false });
  const ui = json(`android/web/i18n/${lang}.json`).ui;
  // Senju of the Thousand Hands' reveal popup title: the card name stays a name, the " — revealed cards" tail translates.
  const senju = i18n.t('Senju of the Thousand Hands — revealed cards');
  assert.ok(!/revealed cards/.test(senju), `${lang}: Senju reveal title tail stays English: ${senju}`);
  // Dual attributes ("LIGHT / EARTH") translate part by part.
  assert.equal(i18n.t('LIGHT / EARTH'), `${ui.LIGHT} / ${ui.EARTH}`, `${lang}: dual attribute line`);
  // The Collection's pack window registration line.
  assert.equal(
    i18n.t('30 / 105 cards unregistered'),
    ui['{0} / {1} cards unregistered'].replace('{0}', '30').replace('{1}', '105'),
    `${lang}: pack registration line`
  );
  assert.equal(i18n.t('Odds per 9-card pack, rounded'), ui['Odds per 9-card pack, rounded'], `${lang}: pack odds line`);
}

// Randomized cards: a lead-in clause ending "," borrows the ":" clause's translation (Teq's German card).
const { translateText } = await import(url.pathToFileURL(path.resolve(root, 'android/web/random-text.js')).href);
const de = json('android/web/i18n/random/de.json'),
  misses = [];
const teq =
  'During your End Phase, if you control 3 face-up "Dark Magician Knight", during your next Draw Phase: You can look at the top card of your Deck before you draw; you can place it on the bottom of your Deck.';
const german = translateText(
  teq,
  de,
  () => undefined,
  k => misses.push(k)
);
assert.ok(
  german && !/During your End Phase/.test(german),
  `German randomized text should translate: ${german} (missing ${misses.join(' | ')})`
);

// Deck editor and Draft sort: the stored "Default" order reads "Card frame".
assert.ok(
  hasCodeAnyName(read('android/web/deck-editor-view.js'), "NAME==='Default'?'Card frame'"),
  'deck editor sort label'
);
assert.ok(hasCodeAnyName(read('android/web/mobile.js'), "NAME==='Default'?'Card frame'"), 'draft sort label');

// Chain mode goes back to "Chain sometimes" for every new duel (solo and Tag).
const mobile = read('android/web/mobile.js');
assert.ok(hasCode(mobile, "const resetChainMode=()=>{chainMode='sometimes';rightClickNoChain=false}"));
assert.ok((mobile.match(/resetChainMode\(\)/g) || []).length >= 2, 'reset on a new solo duel and a new Tag duel');

// Character settings: favourite packs can be cleared.
assert.ok(hasCode(read('android/web/character-settings.js'), 'export function clearPackFavourites('));
assert.ok(hasCode(read('android/web/character-settings.js'), 'data-do="char-packs-clear"'));
assert.ok(hasCode(mobile, "a==='char-packs-clear'"));

// Duel themes (Shadow Realm) keep the ready phase buttons framed; the boss card shows Challenge before View deck.
const css = read('android/web/mobile.css');
assert.ok(
  hasCode(
    css,
    ':root[data-duel-theme] .duel .phases button:not(:disabled,.active,.phase-confirm){color:var(--phase-ready'
  )
);
assert.ok(hasCode(css, '.page.boss .routes .opponent>[data-do="peek-deck"]{order:1}'));

// CPU forecast counts The Seal of Orichalcos and Jurassic World.
const policy = read('android/web/smart_policy.js');
assert.ok(hasCodeAnyName(policy, "NAME==='The Seal of Orichalcos'&&stat==='attack'"));
assert.ok(hasCodeAnyName(policy, "NAME==='Jurassic World'&&race(c)==='Dinosaur'"));

// Rex Raptor's pack has no Insect equip.
const rex = json('data/packs.json').find(p => p.id === 'DRAFT-REX-RAPTOR');
assert.ok(rex, 'Rex Raptor pack exists');
assert.ok(
  ![...(rex.common || []), ...(rex.rare || [])].includes(3492538),
  "Insect Armor with Laser Cannon left Rex Raptor's pack"
);

// The user's decisions of 2026-12-07.
// Joey's pack: the Red-Eyes Fusions (Rare) and their materials (Summoned Skull Rare x2 weight, Meteor Dragon Common).
const joey = json('data/packs.json').find(p => p.id === 'DRAFT-JOEY-WHEELER');
for (const id of [11901678, 90660762, 70781052])
  assert.ok(joey.rare.includes(id) && joey.rarities[String(id)][0] === 'Rare', `Joey rare ${id}`);
assert.ok(joey.common.includes(64271667) && joey.rarities['64271667'][0] === 'Common', 'Meteor Dragon is Common');
assert.equal(joey.rarity_weights['70781052'], 2, 'Summoned Skull a little less rare');
// Collection › Relics: undiscovered fused relics show as a named silhouette with a count, never their effect.
assert.ok(hasCode(mobile, 'locked:(content.fusedRelics||[]).includes(id)&&!'));
assert.ok(hasCodeAnyName(mobile, 'NAME.locked?`<div class="cardbtn relic-undiscovered"'));
assert.ok(hasCodeAnyName(mobile, 'NAME.locked?NAME.name.toLowerCase().includes'), 'a locked relic is searched by name only');
assert.ok(hasCode(mobile, " discovered</small>`:''}"));
// Normal, Fused and Shadow relics are sub-tabs of Collection › Relics, each showing only its own kind.
assert.ok(hasCodeAnyName(mobile, 'rows=rows.filter(NAME=>NAME.relicKind===relicTab)'));
assert.ok(hasCode(mobile, "a==='relic-tab'){relicTab=el.dataset.tab;collectionPage=0"));
for (const lang of ['de', 'ja']) {
  const ui = json(`android/web/i18n/${lang}.json`).ui;
  assert.ok(ui['{0} / {1} discovered'] && ui['Not discovered yet'], lang);
}

// New-run dialog: small Easy mode button with its warning underneath, an "or" divider, level + "Start a normal run";
// Easy mode asks first, and only its Continue starts an Easy run.
// The Easy row is drawn by mod-modes-ui.js easyRowMarkup (a mod may rename or tune Easy, 2026-12-09).
const modesUi = fs.readFileSync(new URL('./web/mod-modes-ui.js', import.meta.url), 'utf8');
assert.ok(hasCode(mobile, '${easyRowMarkup(content)}${modeRowsMarkup(content)}'));
assert.ok(hasCode(modesUi, 'data-do="difficulty-easy">${esc(name)}</button>${warn?`<small class="difficulty-warn">'));
assert.ok(
  hasCodeAnyName(modesUi, "'Easy mode',warn=NAME?.changed&&NAME.unlocks?'':'Disables all unlocks and achievements'")
);
assert.ok(hasCode(mobile, '<div class="difficulty-or" role="separator">or</div>'));
assert.ok(hasCode(mobile, 'data-do="difficulty" data-easy="0">Start a normal run</button>'));
assert.ok(hasCode(mobile, "if(a==='difficulty-easy'){confirmEasyRun();return}"));
const confirmEasy = functionSource(mobile, 'confirmEasyRun');
assert.ok(
  hasCode(
    confirmEasy,
    `dialog('Easy mode',\`<p class="difficulty-confirm">You're about to play on Easy mode. All unlocks and achievements are disabled on Easy mode. Continue?</p>`
  )
);
assert.ok(hasCode(confirmEasy, "${btn('Back','new')}${btn('Continue','difficulty','data-easy=\"1\"','primary')}"));
assert.equal((mobile.match(/data-easy="1"/g) || []).length, 1, 'only the confirmation starts an Easy run');
for (const lang of ['fr', 'zh']) {
  const ui = json(`android/web/i18n/${lang}.json`).ui;
  for (const k of [
    'New run',
    'or',
    'Start a normal run',
    'Disables all unlocks and achievements',
    "You're about to play on Easy mode. All unlocks and achievements are disabled on Easy mode. Continue?"
  ])
    assert.ok(ui[k], `${lang}: ${k}`);
}

// Room lists: "Show in room list" is ticked by default; a host who unticked it keeps a private room.
globalThis.document.addEventListener ??= () => {};
const rooms = await import(url.pathToFileURL(path.resolve(root, 'android/web/room-list.js')).href);
local.data.delete('ygo-room-listing');
assert.deepEqual(
  rooms.listingBody('Yami Yugi'),
  { listed: true, name: 'Yami Yugi' },
  'a new host lists the room by default'
);
local.setItem('ygo-room-listing', JSON.stringify({ listed: false, name: '' }));
assert.deepEqual(rooms.listingBody('Yami Yugi'), {}, 'an unticked box stays private');
local.data.delete('ygo-room-listing');

console.log('discord dec7 ok');
