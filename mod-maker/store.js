// The mod being made: JSON files as objects, text files (code, CSS) as strings, pictures and sounds as bytes.
// Saved on this device (IndexedDB) after every change; imported from and exported to the game's mod ZIP format.
// Imported by almost every editor and page (project, file, check, ...). The paths in JSON_FILES and the file names
// written by modFiles() are the mod format the game's mod loader (android/web/mod-*.js) reads: never rename them.
// "project" is the open mod: files = parsed JSON by path, text = code/CSS/.ydk by path, assets = {bytes, type} by path.
import { readZip, writeZip } from './lib/mod-zip.js';
import { inspectMod, describeMod, checkManifest, CODE_FILE } from './lib/mod-format.js';
import { refreshTokens } from './tokens.js';
import { cardArchetypes, ownArchetypes, nearArchetypes } from './archetypes.js';

// The mod's JSON files the Maker edits as objects (others, like i18n/<code>.json and data/*.json, are matched in importZip).
export const JSON_FILES = [
  'mod.json',
  'cards/cards.json',
  'packs.json',
  'characters.json',
  'relics.json',
  'curses.json',
  'weights.json',
  'run.json',
  'bosses.json',
  'challenges.json',
  'achievements.json',
  'events.json',
  'menus.json',
  'ui/layout.json',
  'cpu.json'
];
JSON_FILES.push('randomizer.json'); // the card randomizer (randomizer-editor.js), 2026-12-09
JSON_FILES.push('modes.json'); // Easy / Endless tuning and new modes (pages/modes.js), 2026-12-09
JSON_FILES.push('shop.json'); // the shop: items, prices and looks (pages/shop.js), 2026-12-10
JSON_FILES.push('starter-decks.json'); // the shop's Starter and Structure Decks (pages/starter-decks.js), 2026-12-09
// Looks & sound (pages/cosmetics.js), deck rules (deck-shop-editor.js) and duel feats (pages/events-plus.js): without
// these an imported mod kept them as untouched files and their pages showed nothing.
JSON_FILES.push('sleeves.json', 'music.json', 'lines.json', 'looks.json', 'deck-rules.json', 'feats.json');
// Paths kept as text in project.text (code, styles, notes and .ydk decks).
export const TEXT_FILE = /\.(js|mjs|py|lua|css|txt|md|ydk)$/i;
// The game's own languages (i18n/<code>.json for these are translations of the game's texts).
export const LANGUAGES = ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'zh'];
// The game's languages plus the ones this mod adds (i18n/<code>.json with "language": {"name", "locale", "flag"}).
export const modLanguages = () =>
  Object.keys(project.files)
    .map(p => /^i18n\/([a-z]{2,3}(?:-[a-z0-9]{2,8})?)\.json$/.exec(p)?.[1])
    .filter(c => c && !LANGUAGES.includes(c) && project.files[`i18n/${c}.json`]?.language)
    .sort();
// Every language this mod can have texts for.
export const allLanguages = () => [...LANGUAGES, ...modLanguages()];

// The mod being edited (shared by every page; saved by save()).
export const project = { files: {}, text: {}, assets: {} };
// Starts a new empty mod with just a mod.json.
export function blank() {
  project.files = {
    'mod.json': { format: 1, id: 'my-mod', name: 'My Mod', version: '1.0.0', author: '', description: '' }
  };
  project.text = {};
  project.assets = {};
}
// project.files[path], created empty on first use.
export const file = path => (project.files[path] ??= {});
// True for null or an object with no keys other than "_" notes.
export const isEmpty = v =>
  v == null || (typeof v === 'object' && !Object.keys(v).filter(k => !k.startsWith('_')).length);

// ---- Saving on this device ------------------------------------------------------------------------------------------
// Opens the IndexedDB database "ygo-mod-maker" (store "projects", one record under the key "current"). The names
// must stay or authors lose their saved mod.
const db = () =>
  new Promise((resolve, reject) => {
    const r = indexedDB.open('ygo-mod-maker', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('projects');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
let saveTimer = null;
// Told how each save went (set by onSaved).
let savedHook = () => {};
// fn('saving' | 'saved' | 'error', error): the header's "Saved" line.
export function onSaved(fn) {
  savedHook = fn;
}
// Saves 0.4 s after the last change.
export function saveSoon() {
  clearTimeout(saveTimer);
  savedHook('saving');
  saveTimer = setTimeout(save, 400);
}
// Writes the whole project to IndexedDB and tells the header (onSaved).
export async function save() {
  clearTimeout(saveTimer);
  try {
    const d = await db();
    await new Promise((resolve, reject) => {
      const tx = d.transaction('projects', 'readwrite');
      tx.objectStore('projects').put({ files: project.files, text: project.text, assets: project.assets }, 'current');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    savedHook('saved');
  } catch (error) {
    savedHook('error', error);
  }
}
// Loads the saved project; returns false (and starts a blank one) when there is none.
export async function load() {
  try {
    const d = await db();
    const saved = await new Promise((resolve, reject) => {
      const q = d.transaction('projects').objectStore('projects').get('current');
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
    if (saved) {
      project.files = saved.files || {};
      project.text = saved.text || {};
      project.assets = saved.assets || {};
      if (renumberCards()) saveSoon();
      return true;
    }
  } catch (e) {
    console.warn(e);
  }
  blank();
  return false;
}

// Card IDs 191,000,000 to 200,999,999 are the game's randomized cards (they last one run and never join the collection),
// so mod cards from 201,000,000 (testers' feedback, 2026-12-07: mod cards were missing from the Collection). Projects
// made before then get their cards moved there, with every mention of the old ID (fields, keys, file names, code).
// [[old id, new id]] of the cards moved by the last renumberCards() call, for a message to the author.
export let renumbered = [];
// True for ids reserved for the game's randomized cards.
const RANDOM_RANGE = id => id >= 191000000 && id < 201000000;
// Moves mod cards out of the randomized-card id range; returns true when anything changed.
export function renumberCards() {
  const add = project.files['cards/cards.json']?.add || [],
    used = new Set(add.map(c => Number(c.id))),
    map = new Map();
  for (const c of add) {
    const id = Number(c.id);
    if (!RANDOM_RANGE(id) || map.has(id)) continue;
    let next = id >= 200000000 ? id + 1000000 : 201000001;
    while (used.has(next)) next++;
    used.add(next);
    map.set(id, next);
  }
  renumbered = [...map];
  if (!map.size) return false;
  const token = new RegExp(`(?<![0-9])(${[...map.keys()].join('|')})(?![0-9])`, 'g'),
    swap = t => t.replace(token, m => String(map.get(Number(m))));
  // Rewrites ids in numbers, numeric strings and object keys (copies, so Uint8Array bytes are kept as they are).
  const walk = v =>
    Array.isArray(v)
      ? v.map(walk)
      : v && typeof v === 'object' && !(v instanceof Uint8Array)
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [swap(k), walk(x)]))
        : typeof v === 'number' && map.has(v)
          ? map.get(v)
          : typeof v === 'string' && map.has(Number(v)) && String(Number(v)) === v
            ? String(map.get(Number(v)))
            : v;
  for (const path of Object.keys(project.files)) project.files[path] = walk(project.files[path]);
  project.text = Object.fromEntries(
    Object.entries(project.text).map(([p, t]) => [swap(p), typeof t === 'string' ? swap(t) : t])
  );
  project.assets = Object.fromEntries(Object.entries(project.assets).map(([p, a]) => [swap(p), a]));
  return true;
}

// ---- The mod's files ------------------------------------------------------------------------------------------------
const enc = new TextEncoder(),
  dec = new TextDecoder();
// Empty objects, lists and texts are left out (visiting a page makes empty parts; they mean nothing to the game).
export function prune(value) {
  if (Array.isArray(value)) {
    const out = value.map(prune).filter(v => v !== undefined);
    return out.length ? out : undefined;
  }
  if (value && typeof value === 'object' && !(value instanceof Uint8Array)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const p = prune(v);
      if (p !== undefined) out[k] = p;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return value === '' || value === null ? undefined : value;
}
// Empty effect blocks ({} with no "k") are dropped: an effect with no conditions can always be activated.
function dropEmptyBlocks(cards) {
  for (const c of cards?.add || [])
    for (const e of c.effects || [])
      for (const cat of ['conds', 'costs', 'acts', 'limits', 'others'])
        if (Array.isArray(e[cat])) e[cat] = e[cat].filter(b => b && b.k);
}
// The files of the exported ZIP as Map(path -> bytes): pruned JSON (two-space indent, a mod.json always), non-blank
// text files and pictures/sounds. cards/art-source/ (the artist's original upload) stays out.
export function modFiles() {
  dropEmptyBlocks(project.files['cards/cards.json']);
  const out = new Map();
  for (const [path, raw] of Object.entries(project.files)) {
    const value = prune(raw);
    if (value !== undefined || path === 'mod.json')
      out.set(path, enc.encode(JSON.stringify(value ?? {}, null, 2) + '\n'));
  }
  for (const [path, text] of Object.entries(project.text)) if (text && text.trim()) out.set(path, enc.encode(text));
  for (const [path, asset] of Object.entries(project.assets))
    if (!path.startsWith('cards/art-source/'))
      out.set(path, asset.bytes instanceof Uint8Array ? asset.bytes : new Uint8Array(asset.bytes));
  return out;
}
// The mod as a ZIP Blob; token specs are refreshed first.
export async function exportZip() {
  refreshTokens();
  return writeZip(modFiles());
}
// Replaces the project with a mod ZIP (checked with the game's own inspectMod); JSON it knows becomes objects, text
// files stay text, everything else is kept as bytes.
export async function importZip(blob) {
  const files = await readZip(blob);
  await inspectMod(files);
  project.files = {};
  project.text = {};
  project.assets = {};
  for (const [path, bytes] of files) {
    if (
      path.endsWith('.json') &&
      (JSON_FILES.includes(path) || /^i18n\/[a-z]{2,3}(-[a-z0-9]{2,8})?\.json$/.test(path) || path.startsWith('data/'))
    ) {
      project.files[path] = JSON.parse(dec.decode(bytes).replace(/^﻿/, ''));
      continue;
    }
    if (TEXT_FILE.test(path)) {
      project.text[path] = dec.decode(bytes);
      continue;
    }
    project.assets[path] = { bytes, type: mimeOf(path) };
  }
  plainLines(project.files['lines.json']);
  renumberCards();
  saveSoon();
}
// lines.json may hold plain strings ("Bring it on!"); the Opponent lines page edits {text, voice} objects.
function plainLines(lines) {
  for (const o of Object.values(lines?.opponents || {}))
    if (o && typeof o === 'object')
      for (const [k, v] of Object.entries(o))
        if (Array.isArray(v)) o[k] = v.map(l => (typeof l === 'string' ? { text: l } : l));
}
// Picture/sound MIME type by extension.
export const mimeOf = path =>
  ({
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    m4a: 'audio/mp4',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg'
  })[path.split('.').pop().toLowerCase()] || 'application/octet-stream';

// ---- Renames follow everywhere (user, Dec 10: "settings and selections inside the modmaker should be synched with each
// other") ---------------------------------------------------------------------------------------------------------------
// A pack ID, relic key, duelist/opponent key or achievement ID that changes is changed everywhere the mod uses it: values
// and list entries equal to it, object keys, and "<key>:<n>" / "<what>:<key>" forms (loadout relics "aria:2", conditions
// "won_as:aria"). Names and texts are left alone. Returns how many places changed.
const TEXT_KEYS = new Set(['name', 'description', 'desc', 'text', 'title', 'label', 'hint', 'flavor', 'changelog']);
// A mod deck's name is used by opponents (characters.json opponent.decks) and by Run rules (run.json duels.*.decks).
// Renaming keeps both in step; both deck screens use these (UX pass, Dec 10).
// Where a mod deck is used, as readable lines (for the warning before deleting or renaming it).
export function deckUsers(name) {
  const out = [];
  for (const c of project.files['characters.json']?.add || [])
    (c.opponent?.decks || []).forEach((d, i) => {
      if (d === name) out.push(`${c.name || c.key} · Tier ${i + 1}`);
    });
  for (const [duel, r] of Object.entries(project.files['run.json']?.duels || {}))
    if (Object.values(r?.decks || {}).includes(name)) out.push(`Run rules · duel ${duel}`);
  return out;
}
// Renames decks/<old>.ydk and every opponent and run-rule that names it; false when the rename is not possible.
export function renameDeck(old, next) {
  const from = `decks/${old}.ydk`,
    to = `decks/${next}.ydk`;
  if (!next || next === old || project.text[from] == null || project.text[to] != null) return false;
  project.text[to] = project.text[from];
  delete project.text[from];
  for (const c of project.files['characters.json']?.add || [])
    if (c.opponent?.decks) c.opponent.decks = c.opponent.decks.map(d => (d === old ? next : d));
  for (const r of Object.values(project.files['run.json']?.duels || {}))
    if (r?.decks) for (const k in r.decks) if (r.decks[k] === old) r.decks[k] = next;
  return true;
}
// Changes `old` to `next` in every JSON file but mod.json (skip: one object to leave alone); returns how many places.
export function followKey(old, next, { skip = null } = {}) {
  if (!old || !next || old === next) return 0;
  let n = 0;
  // The new value for one string: whole match, or "<old>:rest" / "rest:<old>".
  const swap = x => {
    if (x === old) return next;
    if (typeof x !== 'string') return x;
    if (x.startsWith(old + ':')) return next + x.slice(old.length);
    if (x.endsWith(':' + old)) return x.slice(0, -old.length) + next;
    return x;
  };
  // Swaps old in every string value and object key under v (not under `skip`, not in TEXT_KEYS texts); n counts
  // the changes.
  const walk = v => {
    if (v === skip) return;
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        const y = swap(v[i]);
        if (y !== v[i]) {
          v[i] = y;
          n++;
        } else if (v[i] && typeof v[i] === 'object') walk(v[i]);
      }
      return;
    }
    if (!v || typeof v !== 'object') return;
    for (const k of Object.keys(v)) {
      let key = k;
      const nk = swap(k);
      if (nk !== k && !(nk in v)) {
        v[nk] = v[k];
        delete v[k];
        key = nk;
        n++;
      }
      const x = v[key];
      if (TEXT_KEYS.has(key)) continue;
      const y = swap(x);
      if (y !== x) {
        v[key] = y;
        n++;
      } else if (x && typeof x === 'object') walk(x);
    }
  };
  for (const [path, data] of Object.entries(project.files)) if (path !== 'mod.json') walk(data);
  return n;
}

// ---- Checks before export -------------------------------------------------------------------------------------------
// [{level: 'error' | 'warning' | 'note', text}]
// More checks from page modules (pages/*.js push fn(files, err, warn, note)).
export const CHECKS = [];
// Runs every export check against the loaded game data (cards, packs, relics, curses, blocks...) and returns the list;
// the last entry is {level: 'ok'} when there are no errors. Errors block export in the UI; warnings and notes do not.
export function check(game) {
  const out = [],
    err = t => out.push({ level: 'error', text: t }),
    warn = t => out.push({ level: 'warning', text: t }),
    note = t => out.push({ level: 'note', text: t });
  try {
    checkManifest(project.files['mod.json']);
  } catch (e) {
    err(e.message);
  }
  const icon = project.files['mod.json']?.icon;
  if (icon && !project.assets[icon]) err(`The icon "${icon}" is not in the mod: pick the picture again on Mod info.`);
  else if (icon && project.assets[icon].bytes.length > 1048576)
    err('The icon is larger than 1 MB, so the game does not show it.');
  const files = modFiles(),
    code = [...files.keys()].filter(p => CODE_FILE.test(p));
  if (code.length)
    warn(`The mod contains code (${code.join(', ')}). Players are asked to trust it before it installs.`);
  const cards = project.files['cards/cards.json'] || {},
    gameIds = new Set(game.cards.map(c => c[0])),
    seen = new Set();
  for (const c of cards.add || []) {
    const id = Number(c.id);
    if (!Number.isInteger(id)) err(`A new card has no whole-number ID (${c.name || 'no name'}).`);
    else {
      if (gameIds.has(id)) err(`Card ${id} already exists in the game: change it under "Changed cards" instead.`);
      if (seen.has(id)) err(`Card ID ${id} is used twice.`);
      seen.add(id);
      if (RANDOM_RANGE(id))
        err(
          `Card ${id}: IDs 191,000,000 to 200,999,999 belong to the game's randomized cards. Use 201,000,000 to 299,999,999.`
        );
      else if ((id < 201000000 || id > 299999999) && c.data?.type == null)
        warn(`Card ${id} is outside 201,000,000-299,999,999, where mod cards do not clash with the game.`);
    }
    if (!c.name) err(`Card ${c.id}: it needs a name.`);
    if (!c.type) err(`Card ${c.id}: it needs a card type.`);
    if (
      !project.assets[`cards/art-source/${c.id}.png`] &&
      !project.assets[`cards/art-source/${c.id}.jpg`] &&
      !files.has(`cards/art/${c.id}.jpg`) &&
      !files.has(`cards/art/${c.id}.png`)
    )
      note(`Card ${c.id} (${c.name || '?'}) has no art yet: its art box is empty.`);
    // Fusion Materials and Ritual Spells (card-studio.js summonBox, mod_hooks.summon_spec).
    const known = id => gameIds.has(Number(id)) || (cards.add || []).some(x => Number(x.id) === Number(id));
    // An imported real card (EDOPro's ID) with no effect blocks summons itself with its official script (mod-merge.js builtFromBlocks).
    const official = Number(c.id) > 0 && Number(c.id) < 191000000 && !c.effects?.length;
    if (/Fusion/.test(c.type || '') && !official) {
      const m = c.materials || [];
      if (!m.length)
        warn(`Card ${c.id} (${c.name || '?'}): a Fusion Monster without Fusion Materials cannot be Fusion Summoned.`);
      else if (m.length < 2)
        err(`Card ${c.id} (${c.name || '?'}): a Fusion Monster needs at least 2 Fusion Materials.`);
      for (const x of m)
        if ((x.k === 'code' || x.k === 'mentions') && !known(x.v))
          err(`Card ${c.id} (${c.name || '?'}): its Fusion Material ${x.v ?? '(no card picked)'} is not a card.`);
        else if (x.k === 'arch' && !String(x.v || '').trim())
          err(`Card ${c.id} (${c.name || '?'}): one of its Fusion Materials needs an archetype.`);
    }
    if (c.type === 'Spell Card' && c.race === 'Ritual' && !official) {
      const target =
        (cards.add || []).find(x => Number(x.id) === Number(c.ritual_for)) ||
        game.cards.find(r => Number(r[0]) === Number(c.ritual_for));
      const type = target?.type ?? target?.[2];
      if (!c.ritual_for) warn(`Card ${c.id} (${c.name || '?'}): pick the Ritual Monster this Ritual Spell summons.`);
      else if (!target || !/Ritual/.test(type || ''))
        err(`Card ${c.id} (${c.name || '?'}): it Ritual Summons ${c.ritual_for}, which is not a Ritual Monster.`);
    }
    if (
      /Ritual/.test(c.type || '') &&
      c.type !== 'Spell Card' &&
      !official &&
      !(cards.add || []).some(x => Number(x.ritual_for) === Number(c.id))
    )
      note(`Card ${c.id} (${c.name || '?'}): no Ritual Spell of this mod summons it (fine if a script does).`);
    const summonOnly =
      (/Fusion/.test(c.type || '') && c.materials?.length) ||
      c.ritual_for ||
      (/Ritual/.test(c.type || '') && c.type !== 'Spell Card');
    if (Array.isArray(c.archetypes) && c.archetypes.length > 4)
      err(`Card ${c.id} (${c.name || '?'}): a card can be in at most 4 archetypes.`);
    // Archetypes by name too (archetypes.js): past 4, the last ones are left out.
    else {
      const dropped = cardArchetypes(c).filter(x => x.dropped);
      if (dropped.length)
        warn(
          `Card ${c.id} (${c.name || '?'}) is in more than 4 archetypes; left out: ${dropped.map(x => `"${x.name}"`).join(', ')}. Tick "Not in the archetypes its name says" or pick fewer.`
        );
    }
    // Only the mod's own cards: a real card ("Hero Kid") keeps its official archetypes.
    if (!(Number(c.id) < 191000000))
      for (const name of nearArchetypes(c))
        warn(
          `Card ${c.id} (${c.name}) is not in the "${name}" archetype: archetypes count only when the name has them in the same capitals. If it should be one (for effects such as "1 '${name}' monster"), write "${name}" in its name or pick "${name}" in its archetypes.`
        );
    if (
      !summonOnly &&
      !c.effects?.length &&
      !files.has(`cards/scripts/c${c.id}.lua`) &&
      c.type &&
      !/^Normal Monster$/.test(c.type) &&
      !c.desc
    )
      warn(`Card ${c.id} (${c.name}) has no effect blocks, script or text.`);
    for (const e of c.effects || [])
      for (const cat of ['conds', 'costs', 'acts', 'limits', 'others'])
        for (const b of e[cat] || [])
          if (!b.k) continue;
          else if (!game.blocks[cat]?.some(x => x.key === b.k))
            err(`Card ${c.id}: "${b.k}" is not a ${cat.slice(0, -1)} block.`);
  }
  // Two of the mod's own archetypes with one set code would be one archetype in the game.
  {
    const own = ownArchetypes(),
      twice = own.filter((x, i) => own.findIndex(y => y[0] === x[0]) !== i);
    for (const [code, name] of twice)
      err(
        `The archetypes "${own.find(y => y[0] === code)[1]}" and "${name}" get the same set code (0x${code.toString(16)}): rename one of them.`
      );
  }
  const packs = project.files['packs.json'] || {},
    packIds = new Set(game.packs.map(p => p.id));
  for (const p of packs.add || []) {
    if (!p.id || !p.name) err('A new pack needs an ID and a name.');
    if (packIds.has(p.id)) err(`Pack ${p.id} already exists in the game: change it instead.`);
    const n =
      new Set([...(p.common || []), ...(p.rare || [])]).size +
      (cards.add || []).filter(c => (c.packs || []).some(x => (x.pack || x) === p.id)).length;
    if (n < 9) err(`Pack ${p.id} has ${n} different cards; a pack needs at least 9.`);
    if (!files.has(`assets/packs/${p.id}.jpg`)) note(`Pack ${p.id} has no pack picture (assets/packs/${p.id}.jpg).`);
    // A removed card (or one whose ID was typed wrong) is reported instead of silently missing from the pack.
    const own = new Set((cards.add || []).map(c => Number(c.id)));
    const gone = [...(p.common || []), ...(p.rare || [])].filter(
      id => !gameIds.has(Number(id)) && !own.has(Number(id))
    );
    if (gone.length)
      err(
        `Pack ${p.id} holds ${gone.length > 1 ? 'cards' : 'card'} ${gone.join(', ')}, which ${gone.length > 1 ? 'are' : 'is'} not in the game or this mod.`
      );
  }
  // Opponent decks must exist: a deck deleted on the Deck builder leaves its name behind.
  const deckNames = new Set([
    ...Object.keys(project.text)
      .map(p => /^decks\/(.+)\.ydk$/.exec(p)?.[1])
      .filter(Boolean),
    ...(game.decks || [])
  ]);
  for (const c of (project.files['characters.json'] || {}).add || [])
    for (const d of c.opponent?.decks || [])
      if (d && !deckNames.has(d))
        err(
          `${c.name || c.key}: its deck "${d}" is not a deck any more (deleted or renamed). Pick another on Opponents & decks.`
        );
  // Every pack a card, duelist or loadout names must exist (a pack removed or renamed by hand).
  const allPacks = new Set([...packIds, ...(packs.add || []).map(p => p.id)]);
  for (const c of cards.add || [])
    for (const x of c.packs || []) {
      const id = x?.pack ?? x;
      if (id && !allPacks.has(id)) err(`Card ${c.id} (${c.name || '?'}) is put in pack ${id}, which is not a pack.`);
    }
  // A new duelist with no Character pack takes the first pack its starting packs name (mod_hooks._add_character); one whose
  // starting packs only say "the duelist's character pack" has none (Discord, Dec 11: an alternate Grandpa).
  for (const c of (project.files['characters.json'] || {}).add || [])
    if (!c.pack && !(c.starting_packs || []).some(p => p && p !== 'character'))
      err(
        `${c.name || c.key || 'A new duelist'}: pick a Character pack. Its starting packs open "the duelist's character pack", and it has none (or name the packs in Starting packs).`
      );
  for (const c of [
    ...((project.files['characters.json'] || {}).add || []),
    ...((project.files['opponents.json'] || {}).add || [])
  ]) {
    if (c.pack && !allPacks.has(c.pack)) err(`${c.name || c.key}: its character pack ${c.pack} is not a pack.`);
    for (const lo of [c, ...(c.loadouts || [])])
      for (const id of lo.starting_packs || [])
        if (id && !allPacks.has(id) && id !== 'character')
          err(`${c.name || c.key}: starting pack ${id} is not a pack.`);
  }
  for (const c of (project.files['cards/cards.json'] || {}).add || []) {
    if (c.type === 'Token' && (c.packs?.length || c.decks?.length))
      err(`Token ${c.id} (${c.name || '?'}): tokens go in no pack or deck; card effects make them.`);
    const per = {};
    for (const d of c.decks || []) {
      if (!d.deck) continue;
      per[d.deck] = (per[d.deck] || 0) + Math.max(1, Number(d.copies) || 1);
      if (d.section === 'extra' && !/Fusion/.test(c.type || ''))
        err(`Card ${c.id} (${c.name || '?'}): only Fusion Monsters go in an Extra Deck (${d.deck}).`);
      if (d.section === 'extra' && /^tutorial-/.test(d.deck))
        warn(`Card ${c.id}: Opening Duel decks have no Extra Deck, so it never appears in ${d.deck}'s.`);
    }
    for (const [deck, n] of Object.entries(per))
      if (n > 3) err(`Card ${c.id} (${c.name || '?'}): ${n} copies in ${deck}; a deck holds 3 at most.`);
    // Blocks that make "a token" of their own choosing need one picked (tokens.js).
    for (const e of c.effects || [])
      for (const b of [...(e.acts || []), ...(e.others || [])]) {
        const spec = game.tokenBlocks?.[b.k];
        if (spec?.filter && !b[spec.keys.code])
          err(`Card ${c.id} (${c.name || '?'}): pick the token its "${b.k}" block makes.`);
        else if (
          spec &&
          b[spec.keys.code] &&
          !(game.tokens || []).some(t => t.id === Number(b[spec.keys.code])) &&
          !((project.files['cards/cards.json'] || {}).add || []).some(
            x => x.type === 'Token' && Number(x.id) === Number(b[spec.keys.code])
          )
        )
          err(
            `Card ${c.id} (${c.name || '?'}): its "${b.k}" block makes token ${b[spec.keys.code]}, which is not a Token card of this mod or the game.`
          );
      }
  }
  // Signature cards are kept by name: one renamed or removed after it was picked matches nothing, and the game leaves it
  // out (Spyroking on Discord, Dec 11: "unknown signature cards Speed Magician Girl").
  {
    const known = new Set([
      ...(game.cards || []).map(c => String(c[1])),
      ...((project.files['cards/cards.json'] || {}).add || []).map(c => String(c.name || ''))
    ]);
    // Finds every "cards" list of names (signature cards) under v and reports the names no card has.
    const walk = (v, where) => {
      if (Array.isArray(v)) v.forEach(x => walk(x, where));
      else if (v && typeof v === 'object')
        for (const [k, x] of Object.entries(v)) {
          if (k === 'cards' && Array.isArray(x) && x.every(n => typeof n === 'string')) {
            const bad = x.filter(n => !known.has(n));
            if (bad.length)
              err(
                `${where(v)}: no card is named ${bad.map(n => `"${n}"`).join(', ')} (a signature card renamed or removed?). Pick it again.`
              );
          } else walk(x, where);
        }
    };
    const ch = project.files['characters.json'] || {};
    for (const c of ch.add || []) walk(c, () => `Duelist ${c.name || c.key || '?'}`);
    for (const [id, c] of Object.entries(ch.change || {}))
      walk(c, () => `${game.characters.find(x => String(x.id) === id)?.name || 'Duelist ' + id}`);
    for (const [id, rows] of Object.entries(ch.loadouts || {}))
      walk(rows, r => `${game.characters.find(x => String(x.id) === id)?.name || id}'s loadout ${r.name || ''}`.trim());
  }
  // A shop item that opens a menu needs that menu (pages/shop.js, Dec 11).
  for (const item of project.files['shop.json']?.items || []) {
    if (!item?.id || !item?.name) err(`Shop: "${item?.name || item?.id || 'an item'}" needs a name and an ID.`);
    if (item?.menu && !project.files['menus.json']?.menus?.[item.menu])
      err(`Shop: "${item.name || item.id}" opens the menu "${item.menu}", which this mod does not have (Menus page).`);
  }
  const relicKeys = new Set(game.relics.map(r => r.key));
  const curseKeys = new Set((game.curses || []).map(c => c.key));
  // A curse icon is a picture of the mod (assets/curses/) or one of the game's icon names (mod_hooks.CURSE_ICON).
  const curseIconCheck = (who, icon) => {
    if (!icon) return;
    if (/\.(png|jpe?g|webp|svg)$/i.test(icon)) {
      if (!/^[A-Za-z0-9_-]{1,60}\.[a-z]+$/i.test(icon))
        err(`${who}: its picture name "${icon}" may only use letters, digits, - and _.`);
      else if (!files.has(`assets/curses/${icon}`)) err(`${who}: its icon assets/curses/${icon} is missing.`);
    } else if (!(game.curseIcons || []).includes(icon)) err(`${who}: "${icon}" is not one of the game's curse icons.`);
  };
  // An effect with no "when" block is always active (mod_relic_blocks.normalize), like "While you own this relic".
  // Block keys that cannot be used in an always-active effect.
  const LIMITS = ['once_per_turn', 'once_per_duel', 'chance'];
  // Errors for an always-active block effect that uses an action or a limit it cannot have.
  const alwaysCheck = (who, e) => {
    if (e.when?.k && e.when.k !== 'always') return;
    const bad = (e.do || []).find(b => !game.relicBlocks.always.includes(b.k));
    if (bad)
      err(
        `${who}: "${bad.k}" needs a "when" block. An effect without one is always active, which only takes ATK and DEF changes, piercing, battle damage and shop blocks.`
      );
    if ((e.if || []).some(b => LIMITS.includes(b.k)))
      err(`${who}: an always-active effect (no "when" block) cannot be once per turn, once per duel or random.`);
  };
  for (const c of (project.files['curses.json'] || {}).add || []) {
    if (!/^[a-z0-9_]{2,40}$/.test(c.key || ''))
      err(`Curse "${c.key || ''}": its key must be 2-40 lowercase letters, digits or "_".`);
    if (curseKeys.has(c.key)) err(`Curse ${c.key} already exists in the game: change it instead.`);
    if (!c.blocks?.length && !files.has(`curses/${c.key}.lua`))
      err(`Curse ${c.key} has no effect: blocks or a Lua file.`);
    if (!c.description && !c.blocks?.length) err(`Curse ${c.key} needs a text.`);
    curseIconCheck(`Curse ${c.key}`, c.icon);
    for (const e of c.blocks || []) {
      if (!e.do?.length) err(`Curse ${c.key}: a block effect has no action.`);
      alwaysCheck(`Curse ${c.key}`, e);
      if (
        game.relicBlocks.campaignWhens.includes(e.when?.k) ||
        (e.do || []).some(b => game.relicBlocks.campaignActions.includes(b.k) || game.relicBlocks.passive.includes(b.k))
      )
        err(`Curse ${c.key}: a curse lasts one duel, so it takes no shop or after-duel blocks.`);
    }
  }
  for (const [k, ch] of Object.entries((project.files['curses.json'] || {}).change || {}))
    curseIconCheck(`Curse ${k}`, ch?.icon);
  for (const r of (project.files['relics.json'] || {}).add || []) {
    if (!/^[a-z0-9_]{2,40}$/.test(r.key || ''))
      err(`Relic "${r.key || ''}": its key must be 2-40 lowercase letters, digits or "_".`);
    if (relicKeys.has(r.key)) err(`Relic ${r.key} already exists in the game: change it instead.`);
    if (!r.effect && !r.blocks?.length && !files.has(`relics/${r.key}.lua`) && !files.has(`relics/${r.key}.py`))
      warn(`Relic ${r.key} has no effect: blocks, an effect kind, Lua or Python.`);
    if (r.shadow && !String(r.key).startsWith('cursed_'))
      err(`Shadow relic ${r.key}: its key must start with "cursed_".`);
    if (Array.isArray(r.fused_from)) {
      const known = new Set([...relicKeys, ...((project.files['relics.json'] || {}).add || []).map(x => x.key)]);
      if (String(r.key).startsWith('cursed_')) err(`Relic ${r.key} cannot be both a shadow relic and a fused relic.`);
      if (r.fused_from.length < 2) err(`Fused relic ${r.key} needs at least 2 pieces.`);
      for (const k of r.fused_from)
        if (!known.has(k) || k === r.key) err(`Fused relic ${r.key}: "${k}" is not a relic it can be made of.`);
      if (r.needed != null && !(r.needed >= 2 && r.needed < r.fused_from.length))
        err(`Fused relic ${r.key}: pieces needed must be 2 or more and fewer than its ${r.fused_from.length} pieces.`);
    }
    if (!r.description && !r.blocks?.length && (!r.effect || files.has(`relics/${r.key}.lua`)))
      warn(`Relic ${r.key} needs a description.`);
    for (const e of r.blocks || []) {
      const procedure = ['summon_procedure', 'summon_procedure_ignoring'].includes(e.when?.k);
      if (!e.do?.length && !procedure) err(`Relic ${r.key}: a block effect has no action.`);
      // Summon procedures (mod_relic_blocks.check): costs go with them only, "it" blocks need a summoned monster, card names exist.
      if (!procedure && (e.if || []).some(b => b.k?.startsWith('cost_')))
        err(`Relic ${r.key}: costs only go with "You can Special Summon".`);
      if (
        (e.do || []).some(b => b.k?.startsWith('it_')) &&
        !(
          procedure ||
          [
            'summon',
            'normal_summon',
            'special_summon',
            'tribute_summon',
            'fusion_summon',
            'ritual_summon',
            'flipped'
          ].includes(e.when?.k)
        )
      )
        err(`Relic ${r.key}: "it" blocks need "You can Special Summon" or a "When ... is Summoned" moment.`);
      if (procedure && (e.if || []).some(b => b.k === 'chance'))
        err(`Relic ${r.key}: "You can Special Summon" cannot be random.`);
      const names = new Set([
        ...game.cards.map(c => c[1]),
        ...((project.files['cards/cards.json'] || {}).add || []).map(c => c.name)
      ]);
      for (const b of [e.when, ...(e.if || [])])
        if (b && 'card' in b && !names.has(b.card)) err(`Relic ${r.key}: no card is named "${b.card}".`);
      for (const [part, list] of [
        ['when', e.when ? [e.when] : []],
        ['if', e.if || []],
        ['do', e.do || []]
      ])
        for (const b of list)
          if (!game.relicBlocks[part].some(x => x.key === b.k))
            err(`Relic ${r.key}: "${b.k}" is not a relic ${part} block.`);
      alwaysCheck(`Relic ${r.key}`, e);
    }
  }
  for (const c of (project.files['characters.json'] || {}).add || []) {
    for (const f of ['key', 'name', 'sprite', 'pack'])
      if (!c[f]) err(`A new duelist needs a ${f} (${c.name || c.key || 'no name'}).`);
    if (c.sprite && !files.has('assets/' + c.sprite))
      note(`Duelist ${c.name}: no picture at assets/${c.sprite} in the mod (fine if it is a game picture).`);
  }
  for (const fn of CHECKS)
    try {
      fn(files, err, warn, note);
    } catch (e) {
      warn('A check failed: ' + e.message);
    }
  if (!out.some(o => o.level === 'error'))
    out.push({ level: 'ok', text: 'Ready to export. ' + describeMod(files).join(' · ') });
  return out;
}
