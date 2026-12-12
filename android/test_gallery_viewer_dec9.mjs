// Gallery viewer with wiki character info, and shop category card lists (the dev's Discord ideas, user 2026-12-09:
// "yes but take all the trivia straight from the wikis, don't invent anything").
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { hasCode, hasCodeAnyName, looseCode, functionSource, declarationSource } from './source-text.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)),
  read = p => fs.readFileSync(root + p, 'utf8').replace(/^﻿/, '');
const mobile = read('android/web/mobile.js'),
  css = read('android/web/mobile.css'),
  encounter = read('android/web/encounter-reveal.js'),
  tag = read('android/web/tag-ui.js');
const content = JSON.parse(read('android/web/content.json'));
// Layout-independent checks of the source text (the code is formatted with Prettier).
const has = (src, snippet, message) => assert.ok(hasCode(src, snippet), message ?? 'missing ' + snippet);
// NAME stands for a local's name (any name).
const hasAny = (src, snippet, message) => assert.ok(hasCodeAnyName(src, snippet), message ?? 'missing ' + snippet);

// 1. Viewer markup: every portrait and background tile is a button that opens the viewer; images stay lazy.
const pane = functionSource(mobile, 'galleryImagesPane');
hasAny(
  pane,
  `<button type="button" class="gallery-\${kind}" data-do="gallery-view" data-view="\${NAME}"`,
  'tiles are buttons (touch, keyboard, controller)'
);
has(pane, `galleryViewItems=[]`, 'the tile list is rebuilt with the pane');
has(mobile, `if(a==='gallery-view'){openGalleryViewer(+el.dataset.view);return}`);
const viewer = functionSource(mobile, 'openGalleryViewer');
hasAny(viewer, `dialog(NAME.name,`, 'opens in the usual window: Close, tap outside, Back/Esc and B close it');
has(
  viewer,
  `<video class="gallery-viewer-video" muted playsinline loop preload="none" poster=`,
  'duel backgrounds play their clip'
);
hasAny(
  viewer,
  `preloadBackground(backgroundSpec(NAME.scene))`,
  'the clip is the duel one, from the background cache, fetched on open'
);
has(viewer, `modal.addEventListener('close',stop,{once:true})`, 'closing the window stops the clip');
hasAny(viewer, `const clip=!!NAME.scene&&!galleryStill()`, 'still where the duel would be still');
has(
  mobile,
  `const galleryStill=()=>!!(state.settings.simpleBackgrounds||state.settings.performanceMode||compatibilityEnabled()||matchMedia('(prefers-reduced-motion: reduce)').matches)`
);
hasAny(
  viewer,
  `NAME.kind==='portrait'?'<section class="gallery-info" data-gallery-info aria-live="polite" hidden></section>'`,
  'portraits get an info panel, hidden until it has an entry'
);
assert.ok(
  [
    "function loadGalleryInfo(){return galleryInfo??=fetch('gallery-character-info.json')",
    "function loadGalleryInfo(){return (galleryInfo??=fetch('gallery-character-info.json')"
  ].some(snippet => hasCode(mobile, snippet)),
  'the info file is read on first use and kept'
);
assert.equal(
  (mobile.match(/fetch\(['"]gallery-character-info\.json['"]/g) || []).length,
  1,
  'nothing else reads the info file (no startup cost)'
);
const scenes = functionSource(mobile, 'galleryBackgroundGroups');
hasAny(scenes, `scene:NAME}`, 'duel backgrounds carry their scene');
for (const c of [
  'button.gallery-portrait,button.gallery-backdrop{',
  '#modal:has(.gallery-viewer){',
  '.gallery-info{',
  '.gallery-info h3{margin:12px 0 4px;color:#bcdff6;'
])
  assert(hasCode(css, c), 'css ' + c);
const viewerCss = css.slice(css.indexOf('/* Gallery viewer'), css.indexOf('/* Shop category card lists'));
assert(
  viewerCss.length > 200 && !/#ffd|#ffe|gold|#f5c|#fc0|yellow/i.test(viewerCss),
  'no yellow or gold in the viewer'
);

// 2. Every info entry is short, paraphrased wiki fact with its source page, for a real character name.
const info = JSON.parse(read('android/web/gallery-character-info.json')),
  entries = Object.entries(info.characters);
const names = new Set(content.characters.map(c => c?.name).filter(Boolean));
assert(entries.length >= 50, 'characters with info: ' + entries.length);
for (const [name, x] of entries) {
  assert(names.has(name), 'not a character name: ' + name);
  assert.match(
    x.source,
    /^https:\/\/(yugipedia\.com|yugioh\.fandom\.com)\/wiki\/\S+$/,
    name + ' has a wiki source URL'
  );
  assert(
    typeof x.who === 'string' && x.who.length >= 20 && x.who.length <= 330,
    name + ': who is 1-2 sentences (' + x.who.length + ')'
  );
  assert(
    Array.isArray(x.first) &&
      x.first.length >= 1 &&
      x.first.every(f => /^(Anime|Manga|Movie|Game): /.test(f) && f.length <= 90),
    name + ': first appearance'
  );
  if (x.duels)
    assert(
      Array.isArray(x.duels) && x.duels.length <= 12 && x.duels.every(d => typeof d === 'string' && d.length <= 90),
      name + ': duels'
    );
  assert.deepEqual(
    Object.keys(x).filter(k => !['who', 'first', 'duels', 'source'].includes(k)),
    [],
    name + ': only known fields'
  );
}
// The game's own duelists and the monsters have no wiki character page, so they show no panel instead of invented text.
for (const name of [
  'Copycat',
  'Dueling Engine',
  'Shopkeeper',
  'Time Wizard',
  'Dark Magician',
  'Obelisk the Tormentor',
  'Harpie Lady Sisters',
  'Mushroom Man',
  'The Creator'
])
  assert(!info.characters[name], 'no invented info for ' + name);
// The panel's text is not run through the UI dictionary (English facts); its headings are.
const markup = functionSource(mobile, 'galleryInfoMarkup');
has(markup, `gallery-info-who" data-no-i18n`);
has(markup, `rel="noopener noreferrer"`);

// 3. Shop category card lists: the SHOP BOOST row (solo and Tag) opens the category's cards, never its relics or weights.
has(encounter, `<div class="reward shop-category\${reward.relic?' has-relic-chip':''}"\${shopCategoryAttrs(reward)}>`);
has(tag, `<div class="reward shop-category\${reward?.relic?' has-relic-chip':''}"\${shopCategoryAttrs(reward)}>`);
const attrs = declarationSource(encounter, 'shopCategoryAttrs');
has(attrs, `data-do="shop-category" data-category="\${esc(reward.key)}"`);
has(attrs, `role="button" tabindex="0"`);
const inspectCategory = functionSource(mobile, 'inspectShopCategory');
has(inspectCategory, `command('category-cards',key)`);
// Like pack-inspect, the answer is only the list: it must never replace the game state (it did before this check).
assert.match(
  mobile,
  new RegExp(
    looseCode('if([').source +
      '[^\\]]*' +
      looseCode("'pack-inspect','category-cards'").source +
      '[^\\]]*' +
      looseCode('].includes(statsRequest.action))return result.result;').source
  )
);
assert(
  !/relic|weight|boost\b|CATEGORY_|tier/i.test(inspectCategory.replace(/shop boost/g, '')),
  'the window shows cards only'
);
has(mobile, `if(a==='shop-category'){inspectShopCategory(el.dataset.category,el.dataset.label);return}`);
const backend = read('android/mobile_backend.py');
assert.match(
  backend,
  new RegExp(
    looseCode("if action=='category-cards':").source +
      '[\\s\\S]{0,300}?' +
      looseCode('import shop_rewards').source +
      '\\s+' +
      looseCode(
        'return json.dumps(dict(result=shop_rewards.category_cards(value,storage.profile())),ensure_ascii=False)'
      ).source
  )
);
// The Python side, on the real card pool: every reward category lists only card ids, each printing once, nothing else.
const py = fs.existsSync(root + 'python/python.exe') ? root + 'python/python.exe' : 'python';
const run = spawnSync(
  py,
  [
    '-B',
    '-c',
    `
import json,campaign as g,shop_rewards as s
out={}
for k in s.reward_keys()+['Warrior','Spellcaster','DIVINE']:
 ids=s.category_cards(k);assert all(isinstance(i,int) and i in g.BY_ID for i in ids),k
 assert len({g.BY_ID[i]['name'].casefold() for i in ids})==len(ids),k
 assert all(s.matches(g.BY_ID[i],k) for i in ids),k
 out[k]=len(ids)
assert s.category_cards('')==[]
print(json.dumps(out))`
  ],
  { cwd: root, encoding: 'utf8', timeout: 300000 }
);
assert.equal(run.status, 0, run.stderr);
const counts = JSON.parse(run.stdout.trim().split('\n').pop());
assert(counts.harpie > 0 && counts.Warrior > 0 && counts.burn > 0, 'categories list cards');
const relicKeys = new Set(Object.keys(content.artifacts || {}));
assert(relicKeys.size > 50, 'relics known');

// 4. New UI text is translated in the 8 languages plus Arabic and catalogued.
const terms = [
  'First appearance',
  'Notable duels',
  'Source',
  'View cards',
  'Every card this shop boost can feature in the shop.',
  'Loading cards…',
  'No cards.'
];
const catalog = new Set(JSON.parse(read('data/i18n/catalog.json')).map(r => r.en));
for (const lang of ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'zh', 'ar']) {
  const ui = JSON.parse(read(`data/i18n/ui/${lang}.json`));
  for (const t of terms) assert(ui[t], `${lang} lacks "${t}"`);
}
for (const t of terms) assert(catalog.has(t), 'catalog lacks ' + t);
console.log(
  `gallery viewer + shop category lists ok: ${entries.length} characters with wiki info, categories ${JSON.stringify(Object.fromEntries(Object.entries(counts).slice(0, 4)))}`
);
