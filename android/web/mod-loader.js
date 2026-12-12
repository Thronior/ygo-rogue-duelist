// Mod loader (docs/modding/DESIGN.md, 2026-12-01). The first import of mobile.js: its top-level await reads the enabled
// mods before the game starts, then the game's own bundle files are merged with them as they are fetched:
//   campaign-files.json  data/*.json patches, decks, new cards for the Python pool, mod Python (trusted mods only)
//   content.json         new and changed cards for the interface (Python refreshes packs/characters after boot)
//   engine-data.json, scripts*.json   card data and Lua for duels
//   i18n/<lang>.json     added texts
//   assets/..., sound/..., textures/...   replaced or added pictures and sounds (blob: URLs)
// With no mod on, nothing is wrapped and the game runs exactly as before.
// Imported by mobile.js and the screens and mod-*.js modules that ask about the loaded mods (modsInfo, modFiles,
// modAssetURL ...).
import { listMods, updateMod } from './mod-store.js';
import { loadOrder, readJSON, looksOnly } from './mod-format.js';
import {
  patchCampaign as patchCampaignFiles,
  patchContent as patchContentFile,
  patchEngineData as patchEngineFile,
  patchScripts as patchScriptFile,
  patchLanguage as patchLanguageFile,
  modCards,
  officialCardExtras
} from './mod-merge.js';
// Shadow Betting's standalone app (idle-bets-standalone.js isStandalone) never loads mods. Checked here without importing
// that module, which pulls in cloud code that tests run without a browser cannot load.
const isStandalone = () =>
  globalThis.SHADOW_BETTING_APP === true ||
  new URLSearchParams(globalThis.location?.search || '').has('shadow-betting');
import { cardImages, artCacheRules } from './card-assets.js';
import { guardSave, applyPendingRestore } from './mod-save-backup.js';
import { modCardPicture } from './mod-card-picture.js';
import { patchRandomTable } from './mod-randomizer.js';
import { keepEnglish, addLanguage, isModLanguage } from './i18n.js';
import { levelText } from './challenge-level.js';
import { optionValues } from './mod-options.js';
import { testRequested, currentTest, waitForTest, watchTest, reportTest, testSave } from './mod-test.js';

// Players get the Mods button, the mods folder and installed mods only while this is true (user, 2026-12-07: hidden in
// 0.2.54; user, 2026-12-09: released with the Mod Maker). The mod-game test site (mod-maker-sites) always has them.
const MODS_RELEASED = true;
// Whether this build loads installed mods for players (always true since release; the mod-game test site too).
export const modsReleased = () => MODS_RELEASED || /^mod-game\./.test(globalThis.location?.hostname || '');
// BOOTING: localStorage key (saved data, keep the name) set while a modded start runs; still there at the next start
// means that start crashed, so the mods are skipped once.
const BOOTING = 'ygo-mods-booting',
  params = new URLSearchParams(globalThis.location?.search || '');
// How long the start waits for the installed apps' mods folder to sync, and for the list of installed mods (ms).
const FOLDER_SYNC_TIMEOUT_MS = 20000,
  MOD_LIST_TIMEOUT_MS = 4000;
// A relic picture cut from a card: the illustration box as fractions of the card (as tools/generate_art_crops.py
// cuts it), at most RELIC_ART_MAX_PX on its longer side, saved as JPEG at this quality.
const RELIC_ART_LEFT = 0.12,
  RELIC_ART_TOP = 0.192,
  RELIC_ART_RIGHT = 0.88,
  RELIC_ART_BOTTOM = 0.7,
  RELIC_ART_MAX_PX = 512,
  RELIC_ART_JPEG_QUALITY = 0.9;
// Mod pictures and sounds: path -> blob: URL, made the first time the path is asked for (a large mod has thousands).
class LazyURLs extends Map {
  get(path) {
    const entry = super.get(path);
    if (!entry || typeof entry !== 'object') return entry;
    const url = URL.createObjectURL(
      entry.data instanceof Blob && entry.data.type === entry.type
        ? entry.data
        : new Blob([entry.data], { type: entry.type })
    );
    super.set(path, url);
    return url;
  }
}
const state = {
  test: null,
  active: false,
  mods: [],
  problems: [],
  folder: [],
  skipped: null,
  hash: '',
  separateSave: false,
  saveKey: 'save',
  assets: new LazyURLs(),
  cardArt: new Map(),
  js: [],
  menuCode: new Map(),
  css: [],
  generatedScripts: {}
};
const decoder = new TextDecoder(),
  utf8 = bytes => decoder.decode(bytes).replace(/^﻿/, '');
const ASSET = /^(assets|sound|textures)\//;
const MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  json: 'application/json',
  css: 'text/css'
};
// A file's MIME type from its extension.
const mime = path => MIME[path.split('.').pop().toLowerCase()] || 'application/octet-stream';

// ---- Reading the enabled mods --------------------------------------------------------------------------------------
// Every start: a save restore the Mod Manager asked for comes first (before the game reads the save), then the mods,
// then the save copy taken before mods first play on the normal save (mod-save-backup.js).
async function load() {
  if (isStandalone() || params.has('nomods') || !globalThis.indexedDB) return;
  try {
    const restored = await applyPendingRestore();
    if (restored) state.restored = restored;
  } catch (error) {
    state.problems.push('The save copy could not be restored: ' + error.message);
  }
  await loadMods();
  if (state.test) return;
  try {
    await guardSave({
      onNormalSave: state.active && !state.separateSave,
      mods: state.mods.map(mod => mod.manifest.name)
    });
  } catch (error) {
    state.problems.push('No copy of your save could be kept before the mods played on it: ' + error.message);
  }
}
// Picks the mods to load this start (a Maker test, or the enabled and trusted installed ones) and activates them.
async function loadMods() {
  // While mods are not released to players (user, 2026-12-07: hidden in 0.2.54; released 2026-12-09), only Mod Maker
  // tests and the mod-game test site load them.
  if (!modsReleased() && !testRequested()) return;
  // A test from the Mod Maker (mod-test.js): only the tested mod and installed mods it needs, never the crash skip.
  if (testRequested()) {
    const test = await currentTest().catch(() => null);
    if (!test) return waitForTest();
    state.test = test;
    watchTest(test);
    const needs = new Set(test.record.manifest.requires),
      installed = needs.size ? await listMods().catch(() => []) : [];
    await activate([
      ...installed.filter(
        mod => needs.has(mod.id) && mod.id !== test.record.id && mod.enabled && (!mod.code.length || mod.trusted)
      ),
      test.record
    ]);
    return;
  }
  // A start that did not finish with mods on skips them once (DESIGN.md: a broken mod does not break the game).
  let crashed = false;
  try {
    crashed = !!localStorage.getItem(BOOTING);
  } catch {}
  // The installed apps' mods folder (mod-folder.js): new ZIPs there are installed first, so they load on this start.
  if (
    typeof globalThis.ShadowDesktop?.modsFolder === 'function' ||
    typeof globalThis.ShadowNative?.modsFolderList === 'function'
  ) {
    const folder = await Promise.race([
      import('./mod-folder.js').then(module => module.syncModsFolder()).catch(() => null),
      new Promise(resolve => setTimeout(() => resolve(null), FOLDER_SYNC_TIMEOUT_MS))
    ]);
    if (folder) {
      state.folder = folder.installed;
      state.problems.push(...folder.problems);
    }
  }
  const installed = await Promise.race([
    listMods().catch(() => []),
    new Promise(resolve => setTimeout(() => resolve([]), MOD_LIST_TIMEOUT_MS))
  ]);
  const enabled = installed.filter(mod => mod.enabled && (!mod.code.length || mod.trusted));
  if (!enabled.length) return;
  if (crashed) {
    state.skipped = enabled.map(mod => mod.manifest.name);
    try {
      localStorage.removeItem(BOOTING);
    } catch {}
    return;
  }
  await activate(enabled);
  if (state.active)
    try {
      localStorage.setItem(BOOTING, String(Date.now()));
    } catch {}
}
// Turns the chosen mods on: load order, the mod-set hash rooms compare, pictures, sounds, CSS, code, languages, and the
// fetch and DOM hooks that lay them over the game.
async function activate(enabled) {
  const { order, problems } = loadOrder(enabled);
  state.problems.push(...problems);
  // Two mods adding the same new card ID: the later one is not loaded, and both are named.
  const seenCards = new Map();
  for (const mod of order) {
    try {
      const cards = readJSON(mod.files, 'cards/cards.json');
      for (const card of cards?.add || []) {
        const owner = seenCards.get(Number(card.id));
        if (owner) throw Error(`card ${card.id} is also added by ${owner}`);
      }
      for (const card of cards?.add || []) seenCards.set(Number(card.id), mod.manifest.name);
      state.mods.push(mod);
    } catch (error) {
      state.problems.push(`${mod.manifest.name} was not loaded: ${error.message}`);
    }
  }
  if (!state.mods.length) return;
  state.active = true;
  state.separateSave = state.mods.some(usesOwnSave);
  // Each set of mods on their own save has its own save ("save:a+b"); the mods' order does not matter.
  state.saveKey =
    'save:' +
    state.mods
      .filter(usesOwnSave)
      .map(mod => mod.id)
      .sort()
      .join('+');
  // Only mods whose maker asked for a separate save used the one save of before Dec 10 ("save").
  state.oldSave = state.mods.some(mod => usesOwnSave(mod) && mod.manifest.separateSave);
  // A mod's options change play (mod-options.js), so rooms pair only players who set them the same way.
  const ids = state.mods
    .map(
      mod =>
        mod.id +
        '@' +
        mod.manifest.version +
        ':' +
        mod.hash +
        (mod.manifest.options?.length ? ':' + JSON.stringify(optionValues(mod)) : '')
    )
    .join('|');
  state.hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ids))), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  for (const mod of state.mods)
    for (const [path, bytes] of mod.files) {
      // cards/art/<id>, the game's own path assets/cards/<id>.jpg and EDOPro's pics/<id>.jpg all replace a card's picture
      // (masterkast39 on Discord, Dec 11: a mod's cards showed as text, its art in an EDOPro-style pics folder).
      const art = /^(?:cards\/art|assets\/cards|(?:cards\/)?pics)\/(\d+)\.(jpe?g|png|webp)$/i.exec(path);
      if (art) {
        const key = `assets/cards/${art[1]}.jpg`;
        state.assets.set(key, { data: bytes, type: mime(path) });
        state.cardArt.set(Number(art[1]), () => state.assets.get(key));
        continue;
      }
      if (ASSET.test(path)) state.assets.set(path, { data: bytes, type: mime(path) });
      else if (/^ui\/.+\.css$/i.test(path)) state.css.push({ mod: mod.id, text: utf8(bytes) });
      else if (path === 'code/main.js' && mod.trusted)
        state.js.push({ mod, url: URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' })) });
      else if (/^menus\/[\w-]+\.js$/.test(path) && mod.trusted)
        state.menuCode.set(`${mod.id}:${path}`, URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' })));
    }
  // New languages (i18n/<code>.json with a "language" entry): listed in the language picker beside the game's own.
  for (const mod of state.mods)
    for (const path of mod.files.keys()) {
      const language = /^i18n\/([a-z]{2,3}(?:-[a-z0-9]{2,8})?)\.json$/.exec(path);
      if (!language) continue;
      const info = readJSON(mod.files, path)?.language;
      if (!info) continue;
      addLanguage(
        language[1],
        info.name,
        info.locale,
        info.flag ? state.assets.get(String(info.flag).replace(/^\.\//, '')) : null
      );
    }
  for (const [id, url] of state.cardArt) cardImages.set(id, url);
  artCacheRules.modsOn = true;
  artCacheRules.modPath = path => state.assets.has(path);
  installFetch();
  installStyles();
  if (state.assets.size) {
    observing = true;
    installObserver();
  }
}

// ---- Merging into the game's files (mod-merge.js) ------------------------------------------------------------------
const patchCampaign = files => patchCampaignFiles(files, state.mods, state.problems);
let observing = false;
// content.json with the mods' cards merged in.
const patchContent = content => {
  const before = new Set([...content.cards, ...(content.tokenCards || [])].map(card => Number(card.id))),
    out = patchContentFile(content, state.mods, state.problems, new Set(state.cardArt.keys()));
  // A card a mod adds without a picture gets a drawn stand-in (mod-card-picture.js), or the card preloader stops the game.
  for (const card of [...out.cards, ...(out.tokenCards || [])]) {
    const id = Number(card.id);
    if (before.has(id) || state.cardArt.has(id)) continue;
    const url = modCardPicture(card);
    state.cardArt.set(id, url);
    state.assets.set(`assets/cards/${id}.jpg`, url);
    cardImages.set(id, url);
    card.image = `assets/cards/${id}.jpg`;
    if (!observing) {
      observing = true;
      installObserver();
    }
  }
  return out;
};
// The official EDOPro cards mods add by their real ID: the released game keeps their scripts and data in edopro-cards/
// (mod-merge.js officialCardExtras), fetched once, only when an active mod adds cards. They fill in what the game's
// files lack; the mods' own data and scripts still win.
let extras = null;
// Fetched once and shared: {scripts, data} of the official cards the active mods add, or null.
const officialExtras = () =>
  (extras ??= (async () => {
    const ids = modCards(state.mods).added.map(({ card }) => card.id);
    if (!ids.length) return null;
    const get = async path => {
      const response = await nativeFetch(new URL(path, base()));
      if (!response.ok) throw Error(`${path}: ${response.status}`);
      return response.json();
    };
    try {
      return await officialCardExtras(
        ids,
        () => get('edopro-cards/index.json').catch(() => null),
        part => get(`edopro-cards/${part}.json`)
      );
    } catch (error) {
      console.error('Mods: official card scripts', error);
      state.problems.push('The official scripts of cards added from EDOPro could not be loaded: ' + error.message);
      return null;
    }
  })());
// Copies keys of `from` that `target` lacks (the game's own and the mods' entries win).
const fillIn = (target, from) => {
  for (const [key, value] of Object.entries(from || {})) if (!(key in target)) target[key] = value;
  return target;
};
// engine-data.json with the official extras filled in, then the mods' card data.
const patchEngineData = async data => patchEngineFile(fillIn(data, (await officialExtras())?.data), state.mods);
// Scripts Python wrote for cards made from blocks (refreshContentFromPython) join the mods' own Lua. The web build splits
// scripts.json into parts (scripts-<n>.json): the official extras go in the one with utility.lua.
const patchScripts = async scripts =>
  patchScriptFile(
    'utility.lua' in scripts ? fillIn(scripts, (await officialExtras())?.scripts) : scripts,
    state.mods,
    state.generatedScripts
  );
// A language bundle with the mods' translations merged in.
const patchLanguage = (bundle, lang) => patchLanguageFile(bundle, lang, state.mods);

const nativeFetch = globalThis.fetch?.bind(globalThis);
// The game's folder URL (every game file is fetched relative to it).
const base = () => new URL('./', location.href);
// A request's path inside the game's folder, or null for another origin or folder.
function relativePath(input) {
  try {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href),
      root = base();
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return null;
    return decodeURIComponent(url.pathname.slice(root.pathname.length));
  } catch {
    return null;
  }
}
// A 200 JSON response holding `value` (a patched file).
const jsonResponse = value =>
  new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
// Runs `patch` on a fetched JSON file and answers with the result; failed responses pass through.
async function patched(response, patch) {
  if (!response.ok) return response;
  return jsonResponse(await patch(await response.json()));
}
// Passes everything else on to the fetch in place when mods load, never the browser's own: servers.js has wrapped it
// by then to sign online requests (sibling modules run while this one awaits). Calling the captured native fetch
// sent them unsigned, and the servers answer those with "Online play needs the latest official version" (Discord,
// Dec 10: hosting a Tag room with a modded duelist).
function installFetch() {
  const next = globalThis.fetch,
    nativeFetch = next;
  // GET requests for game files: mod assets answer from their blob: URLs, the game's data files come back patched.
  const modFetch = async (input, init) => {
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase(),
      path = method === 'GET' ? relativePath(input) : null;
    if (path !== null) {
      if (state.assets.has(path)) return nativeFetch(state.assets.get(path));
      if (path === 'campaign-files.json') return patched(await nativeFetch(input, init), patchCampaign);
      if (path === 'content.json') return patched(await nativeFetch(input, init), patchContent);
      if (path === 'engine-data.json') return patched(await nativeFetch(input, init), patchEngineData);
      if (/^scripts(-\d+)?\.json$/.test(path)) return patched(await nativeFetch(input, init), patchScripts);
      // Randomized-card clause tables (i18n/random/<lang>.json): the mods' translations of reworded blocks join them.
      const random = /^i18n\/random\/([a-z]{2,3}(?:-[a-z0-9]{2,8})?)\.json$/.exec(path);
      if (random)
        return patched(await nativeFetch(input, init), table => patchRandomTable(table, random[1], state.mods));
      const lang = /^i18n\/([a-z]{2,3}(?:-[a-z0-9]{2,8})?)\.json$/.exec(path);
      // A language a mod adds has no game file: its bundle is the mods' texts alone.
      if (lang && isModLanguage(lang[1])) return jsonResponse(patchLanguage({ ui: {}, cards: null }, lang[1]));
      if (lang) return patched(await nativeFetch(input, init), bundle => patchLanguage(bundle, lang[1]));
    }
    return nativeFetch(input, init);
  };
  if (next?.signedBuild) modFetch.signedBuild = true;
  globalThis.fetch = modFetch;
}

// ---- Pictures, sounds and styles -----------------------------------------------------------------------------------
// A trusted mod's menu code (menus/<id>.js, user 2026-12-07); mod-events.js runs it when its menu opens.
export const modMenuCodeURL = (mod, path) => state.menuCode.get(`${mod}:${path}`);
// A curse's icon from a mod (curses.json "icon", mod_hooks.CURSE_ICONS): a file in assets/curses/ or a game icon name.
export const modCurseIcon = key => (state.active ? state.curseIcons?.[key] : undefined);
// A mod's blob: URL for a game path ("./" and "?query" ignored), or undefined when no active mod replaces it.
export const modAssetURL = path =>
  state.active ? state.assets.get(decodeURIComponent(String(path)).replace(/^\.\//, '').split('?')[0]) : undefined;
// A mod relic drawn with a card's art (a card name as its "art", or no picture: Pot of Greed) is shown from
// assets/relics/<card id>.jpg, a crop of the card's illustration that tools/generate_art_crops.py makes for the game's
// own relics only. Mod relics with other cards had a broken picture in the relic bar, so their activation flash
// (pulseRelic) showed nothing either (Discord, Dec 12: a Lua relic's icon was missing in the Maker's test duel). The
// same crop is made here once per card at start-up, from the card's picture (the mod's own for its cards).
async function relicCardArt(ids) {
  for (const id of new Set(ids)) {
    const path = `assets/relics/${id}.jpg`;
    if (state.assets.has(path)) continue;
    let src = cardImages.get(id);
    if (typeof src === 'function') src = src();
    src = src || modAssetURL(`assets/cards/${id}.jpg`) || `assets/cards/${id}.jpg`;
    try {
      const img = new Image();
      img.src = src;
      await img.decode();
      const width = img.naturalWidth,
        height = img.naturalHeight,
        left = Math.round(width * RELIC_ART_LEFT),
        top = Math.round(height * RELIC_ART_TOP),
        cropWidth = Math.round(width * RELIC_ART_RIGHT) - left,
        cropHeight = Math.round(height * RELIC_ART_BOTTOM) - top,
        scale = Math.min(1, RELIC_ART_MAX_PX / Math.max(cropWidth, cropHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(cropWidth * scale));
      canvas.height = Math.max(1, Math.round(cropHeight * scale));
      canvas.getContext('2d').drawImage(img, left, top, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', RELIC_ART_JPEG_QUALITY));
      state.assets.set(path, blob ? URL.createObjectURL(blob) : src);
    } catch {
      state.assets.set(path, src);
    } // the whole card rather than no picture
  }
}
// Points url(...) in CSS at the mods' files where a mod replaces that path.
function rewriteCSS(text) {
  return text.replace(/url\((['"]?)([^'")]+)\1\)/g, (whole, quote, path) => {
    const url = modAssetURL(path.replace(/^(\.\.\/)+/, ''));
    return url ? `url("${url}")` : whole;
  });
}
// Adds each mod's ui/*.css as a <style data-mod="<id>"> in the page head.
function installStyles() {
  if (!state.css.length) return;
  const add = () => {
    for (const { mod, text } of state.css) {
      const style = document.createElement('style');
      style.dataset.mod = mod;
      style.textContent = rewriteCSS(text);
      document.head.append(style);
    }
  };
  if (document.head) add();
  else document.addEventListener('DOMContentLoaded', add, { once: true });
}
// Most pictures and sounds already go through assetURL / cardImages; this catches the ones written straight into HTML.
function swap(el) {
  for (const attr of ['src', 'poster']) {
    const value = el.getAttribute?.(attr);
    if (value && !value.startsWith('blob:')) {
      const url = modAssetURL(value);
      if (url) el.setAttribute(attr, url);
    }
  }
  const style = el.getAttribute?.('style');
  if (style && style.includes('url(')) {
    const next = rewriteCSS(style);
    if (next !== style) el.setAttribute('style', next);
  }
}
// Swaps mod pictures and sounds into elements added to the page later, and into changed src/style/poster attributes.
function installObserver() {
  const scan = root => {
    if (root.nodeType !== 1) return;
    swap(root);
    for (const element of root.querySelectorAll('img,audio,video,source,[style*="url("]')) swap(element);
  };
  const start = () => {
    scan(document.body);
    new MutationObserver(list => {
      for (const mutation of list) {
        if (mutation.type === 'attributes') swap(mutation.target);
        else for (const node of mutation.addedNodes) scan(node);
      }
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['src', 'style', 'poster']
    });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}

// ---- What the rest of the game asks --------------------------------------------------------------------------------
// One JSON file from every loaded mod that has it, in load order: [{mod, data}] (mod-events.js).
export const modFiles = path =>
  state.mods
    .filter(mod => mod.files.has(path))
    .map(mod => {
      try {
        return { mod, data: readJSON(mod.files, path) };
      } catch (error) {
        state.problems.push(`${mod.manifest.name}: ${error.message}`);
        return null;
      }
    })
    .filter(Boolean);
// Whether any mod is loaded this start.
export const modsActive = () => state.active;
// The player's options of a loaded mod ({id: value}, defaults when unset; mod-options.js).
export const modOptionValues = id => {
  const mod = state.mods.find(loaded => loaded.id === id);
  return mod ? optionValues(mod) : {};
};
// A mod's variables (mod.json "variables", mod-options.js), by its id or its name.
export const modVariables = id =>
  state.mods.find(mod => mod.id === id || mod.manifest.name === id)?.manifest.variables || [];
// A loaded mod's id, given its id or its name (unchanged when no loaded mod matches).
export const modIdOf = id => state.mods.find(mod => mod.id === id || mod.manifest.name === id)?.id || id;
// A loaded mod's place in the load order (in-duel event hints carry it; mod-events-merge.js writes the same index).
export const modIndex = id => state.mods.findIndex(mod => mod.id === id);
// The Mod Maker's "Test in a duel" setup for this test (mod-test.js), or null.
export const modTestScenario = () => state.test?.scenario || null;
// What the Mod Manager, rooms and the save code need to know about this start's mods.
export const modsInfo = () => ({
  active: state.active,
  restored: state.restored || null,
  mods: state.mods.map(mod => ({
    id: mod.id,
    name: mod.manifest.name,
    version: mod.manifest.version,
    code: mod.code.length > 0
  })),
  problems: [...state.problems],
  folder: [...state.folder],
  skipped: state.skipped,
  separateSave: state.separateSave,
  hash: state.hash,
  test: state.test ? { name: state.test.record.manifest.name, origin: state.test.origin } : null
});
// Rooms pair only players with the same mods (developer, 2026-12-01). The rooms Worker accepts versions up to 24
// characters (/^\d[\w.+-]{0,23}$/), so the mark is "+m" and 12 hex digits of the mod-set hash.
export const roomVersion = version => (state.active ? `${version}+m${state.hash.slice(0, 12)}` : version);
// Modded play uploads only global stats (developer, 2026-12-01); the rest stays on the device. A test uploads nothing.
export const uploadAllowed = kind => !state.test && (!state.active || kind === 'stats');
// Results that name a duelist, an opponent or a relic (Character, CPU and relic stats) only when no mod changes play
// (user, 2026-12-08: "anything related to specific opponents, duels, etc. should not merge with the vanilla stats",
// except mods that don't touch duelists). Looks-only mods (mod-format.js looksOnly) keep them.
export const resultsAllowed = () =>
  !state.test && (!state.active || state.mods.every(mod => looksOnly(mod.files, mod.manifest)));

// Which save a mod plays on (user, Dec 10: "allow player to decide if they want to make a new save for a mod or not"):
// the player's choice in the Mods window (record.saveChoice "own" or "normal"), else the mod's own suggestion
// (mod.json "separateSave").
export const usesOwnSave = mod => (mod?.saveChoice || (mod?.manifest?.separateSave ? 'own' : 'normal')) === 'own';
// The separate save: its own IndexedDB database, so the normal save is never touched. One save per set of mods on their
// own save (state.saveKey); before Dec 10 there was one, "save", which a set with such a mod continues until it has its own.
function saveDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ygo-modded-save', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('saves');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
// A test from the Mod Maker always plays on its own test save (mod-test.js testSave).
export const modSave = {
  active: () => !!state.test || (state.active && state.separateSave),
  async load() {
    if (state.test) return testSave.load(state.test);
    const db = await saveDB();
    return new Promise((resolve, reject) => {
      const store = db.transaction('saves').objectStore('saves'),
        request = store.get(state.saveKey);
      request.onsuccess = () => {
        if (request.result != null || !state.oldSave) return resolve(request.result ?? '{}');
        const old = store.get('save');
        old.onsuccess = () => resolve(old.result || '{}');
        old.onerror = () => resolve('{}');
      };
      request.onerror = () => reject(request.error);
    });
  },
  async store(data) {
    if (state.test) return testSave.store(state.test, data);
    const db = await saveDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(data, state.saveKey);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return true;
  }
};

// Python's view of the mods: after `import mobile_backend`, the game asks mod_hooks for the parts of content.json that
// Python builds (packs, characters), so the interface shows what the campaign really uses.
export async function refreshContentFromPython(py, content) {
  if (!state.active) return;
  const {
    modProblems = [],
    blockCards = {},
    relicUi = {},
    levelTexts = {},
    modCurses = null,
    curseIcons = {},
    modCoinRules = [],
    ...result
  } = JSON.parse(await py.runPythonAsync('import mod_hooks\nmod_hooks.ui_content_json()'));
  state.problems.push(...modProblems);
  Object.assign(content, result);
  // Mods' duel feats (feats.json, mod_feats.py) join the coin lists after the game's; hidden ones only once found.
  if (modCoinRules.length)
    content.battleCoinRules = [...(content.battleCoinRules || []).filter(rule => !rule.mod), ...modCoinRules];
  // Relics mods added (at the end, as in Python) or changed; the rest of content.artifacts stays as built.
  // A changed game relic comes without "art" unless the mod sets a picture, so it keeps the game's (mod_hooks.relic_ui).
  const gameArts = new Set(Object.values(content.artifactInfo || {}).map(info => info?.art));
  Object.assign(content.artifacts, relicUi.artifacts || {});
  for (const [key, info] of Object.entries(relicUi.artifactInfo || {}))
    content.artifactInfo[key] = { ...(content.artifactInfo[key] || {}), ...info };
  await relicCardArt(
    Object.values(relicUi.artifactInfo || {})
      .map(info => info.art)
      .filter(art => typeof art === 'number' && !gameArts.has(art))
  );
  // Fused relics a mod adds: their Fusion Material (shown once fused) and the fused-relic list (user 2026-12-07).
  if (relicUi.fusions && Object.keys(relicUi.fusions).length) {
    content.fusionMaterials = { ...(content.fusionMaterials || {}), ...relicUi.fusions };
    content.fusedRelics = [...new Set([...(content.fusedRelics || []), ...Object.keys(relicUi.fusions)])];
  }
  // Curses with mods' new and changed ones (names and texts on the boss screens).
  if (modCurses) content.curses = modCurses;
  state.curseIcons = curseIcons;
  // Challenge Level texts a mod rewrites (challenges.json), shown by the level select and the Relics window.
  // Levels after 6 (user 2026-12-07) are added in order, a gap with a plain text, like challenge_levels.DESCRIPTIONS.
  const top = Math.max(-1, ...Object.keys(levelTexts).map(Number).filter(Number.isInteger));
  while (levelText.length <= top) levelText.push('No new modifiers');
  for (const [level, text] of Object.entries(levelTexts))
    if (Number(level) >= 0 && Number(level) in levelText) levelText[Number(level)] = text;
  // Cards made from effect blocks: Python wrote their Lua and English text (mod_hooks.py block_cards).
  const byId = new Map(content.cards.map(card => [Number(card.id), card]));
  for (const [id, { script, desc }] of Object.entries(blockCards)) {
    state.generatedScripts[`c${id}.lua`] = script;
    const card = byId.get(Number(id));
    if (card && desc && !card.desc) card.desc = desc;
    // Written from the game's own blocks, so other languages translate it clause by clause like randomized cards
    // (i18n.js); a translation the mod ships in i18n/<lang>.json still wins.
    if (card?.desc) keepEnglish(card.desc);
  }
}

// Code mods: code/main.js exports a default function that receives the game's mod API.
const listeners = new Map();
export const modEvents = {
  on(name, listener) {
    if (!listeners.has(name)) listeners.set(name, []);
    listeners.get(name).push(listener);
  },
  emit(name, detail) {
    for (const listener of listeners.get(name) || [])
      try {
        listener(detail);
      } catch (error) {
        console.error('Mod event', name, error);
      }
  }
};
// api.scoped(modId) gives the calls that belong to one mod (pages and duels, mod-pages.js).
export async function startCodeMods({ scoped, ...api }) {
  for (const { mod, url } of state.js) {
    try {
      const module = await import(url);
      await module.default?.({
        ...api,
        ...(scoped?.(mod.id) || {}),
        mod: { id: mod.id, name: mod.manifest.name, version: mod.manifest.version },
        on: modEvents.on,
        asset: path => modAssetURL(path) || path
      });
    } catch (error) {
      console.error(error);
      state.problems.push(`${mod.manifest.name}: its code failed (${error.message}).`);
    }
  }
}
// Called once the title screen is up: the start finished, so mods load normally next time.
export function bootFinished() {
  try {
    localStorage.removeItem(BOOTING);
  } catch {}
  if (state.test) reportTest(state.test, [...state.problems]);
}
// Switches an installed mod off in the mod store; it stops loading from the next start.
export async function disableMod(id) {
  await updateMod(id, { enabled: false });
}

try {
  await load();
} catch (error) {
  console.error('Mods', error);
  state.problems.push('Mods could not be loaded: ' + error.message);
  state.active = false;
}
