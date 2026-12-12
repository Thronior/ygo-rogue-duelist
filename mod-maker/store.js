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
    .map(path => /^i18n\/([a-z]{2,3}(?:-[a-z0-9]{2,8})?)\.json$/.exec(path)?.[1])
    .filter(code => code && !LANGUAGES.includes(code) && project.files[`i18n/${code}.json`]?.language)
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
export const isEmpty = value =>
  value == null || (typeof value === 'object' && !Object.keys(value).filter(key => !key.startsWith('_')).length);

// ---- Saving on this device ------------------------------------------------------------------------------------------
// Opens the IndexedDB database "ygo-mod-maker" (store "projects", one record under the key "current"). The names
// must stay or authors lose their saved mod.
const openDatabase = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open('ygo-mod-maker', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
let saveTimer = null;
// How long after the last change the project is saved (0.4 s).
const SAVE_DELAY_MS = 400;
// A mod icon over 1 MB (1024 * 1024 bytes) is not shown by the game.
const MAX_ICON_BYTES = 1048576;
// A card can be in at most 4 archetypes; a deck holds at most 3 copies of a card; a pack needs at least 9 cards.
const MAX_ARCHETYPES = 4;
const MAX_COPIES = 3;
const MIN_PACK_CARDS = 9;
// Told how each save went (set by onSaved).
let savedHook = () => {};
// fn('saving' | 'saved' | 'error', error): the header's "Saved" line.
export function onSaved(fn) {
  savedHook = fn;
}
export function saveSoon() {
  clearTimeout(saveTimer);
  savedHook('saving');
  saveTimer = setTimeout(save, SAVE_DELAY_MS);
}
// Writes the whole project to IndexedDB and tells the header (onSaved).
export async function save() {
  clearTimeout(saveTimer);
  try {
    const database = await openDatabase();
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('projects', 'readwrite');
      transaction
        .objectStore('projects')
        .put({ files: project.files, text: project.text, assets: project.assets }, 'current');
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    savedHook('saved');
  } catch (error) {
    savedHook('error', error);
  }
}
// Loads the saved project; returns false (and starts a blank one) when there is none.
export async function load() {
  try {
    const database = await openDatabase();
    const saved = await new Promise((resolve, reject) => {
      const request = database.transaction('projects').objectStore('projects').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (saved) {
      project.files = saved.files || {};
      project.text = saved.text || {};
      project.assets = saved.assets || {};
      if (renumberCards()) saveSoon();
      return true;
    }
  } catch (error) {
    console.warn(error);
  }
  blank();
  return false;
}

// Card IDs 191,000,000 to 200,999,999 are the game's randomized cards (they last one run and never join the collection),
// so mod cards from 201,000,000 (testers' feedback, 2026-12-07: mod cards were missing from the Collection). Projects
// made before then get their cards moved there, with every mention of the old ID (fields, keys, file names, code).
// [[old id, new id]] of the cards moved by the last renumberCards() call, for a message to the author.
export let renumbered = [];
// The game's randomized cards use IDs 191,000,000 to 200,999,999; mod cards belong in 201,000,000 to 299,999,999.
const RANDOMIZED_FIRST_ID = 191000000;
const MOD_FIRST_ID = 201000000;
const MOD_LAST_ID = 299999999;
// renumberCards(): an ID from 200,000,000 moves up by 1,000,000 (keeping its last digits); a lower one moves to the
// first free ID from 201,000,001.
const SHIFT_FROM_ID = 200000000;
const RENUMBER_SHIFT = 1000000;
const FIRST_RENUMBERED_ID = 201000001;
// True for ids reserved for the game's randomized cards.
const inRandomRange = id => id >= RANDOMIZED_FIRST_ID && id < MOD_FIRST_ID;
// Moves mod cards out of the randomized-card id range; returns true when anything changed.
export function renumberCards() {
  const add = project.files['cards/cards.json']?.add || [],
    used = new Set(add.map(card => Number(card.id))),
    newIds = new Map();
  for (const card of add) {
    const id = Number(card.id);
    if (!inRandomRange(id) || newIds.has(id)) continue;
    let next = id >= SHIFT_FROM_ID ? id + RENUMBER_SHIFT : FIRST_RENUMBERED_ID;
    while (used.has(next)) next++;
    used.add(next);
    newIds.set(id, next);
  }
  renumbered = [...newIds];
  if (!newIds.size) return false;
  const token = new RegExp(`(?<![0-9])(${[...newIds.keys()].join('|')})(?![0-9])`, 'g'),
    swap = text => text.replace(token, match => String(newIds.get(Number(match))));
  // Rewrites ids in numbers, numeric strings and object keys (copies, so Uint8Array bytes are kept as they are).
  const walk = value =>
    Array.isArray(value)
      ? value.map(walk)
      : value && typeof value === 'object' && !(value instanceof Uint8Array)
        ? Object.fromEntries(Object.entries(value).map(([key, child]) => [swap(key), walk(child)]))
        : typeof value === 'number' && newIds.has(value)
          ? newIds.get(value)
          : typeof value === 'string' && newIds.has(Number(value)) && String(Number(value)) === value
            ? String(newIds.get(Number(value)))
            : value;
  for (const path of Object.keys(project.files)) project.files[path] = walk(project.files[path]);
  project.text = Object.fromEntries(
    Object.entries(project.text).map(([path, text]) => [swap(path), typeof text === 'string' ? swap(text) : text])
  );
  project.assets = Object.fromEntries(Object.entries(project.assets).map(([path, asset]) => [swap(path), asset]));
  return true;
}

// ---- The mod's files ------------------------------------------------------------------------------------------------
const encoder = new TextEncoder(),
  decoder = new TextDecoder();
// Empty objects, lists and texts are left out (visiting a page makes empty parts; they mean nothing to the game).
export function prune(value) {
  if (Array.isArray(value)) {
    const out = value.map(prune).filter(item => item !== undefined);
    return out.length ? out : undefined;
  }
  if (value && typeof value === 'object' && !(value instanceof Uint8Array)) {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      const pruned = prune(item);
      if (pruned !== undefined) out[key] = pruned;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return value === '' || value === null ? undefined : value;
}
// Empty effect blocks ({} with no "k") are dropped: an effect with no conditions can always be activated.
function dropEmptyBlocks(cards) {
  for (const card of cards?.add || [])
    for (const effect of card.effects || [])
      for (const cat of ['conds', 'costs', 'acts', 'limits', 'others'])
        if (Array.isArray(effect[cat])) effect[cat] = effect[cat].filter(block => block && block.k);
}
// The files of the exported ZIP as Map(path -> bytes): pruned JSON (two-space indent, a mod.json always), non-blank
// text files and pictures/sounds. cards/art-source/ (the artist's original upload) stays out.
export function modFiles() {
  dropEmptyBlocks(project.files['cards/cards.json']);
  const out = new Map();
  for (const [path, raw] of Object.entries(project.files)) {
    const value = prune(raw);
    if (value !== undefined || path === 'mod.json')
      out.set(path, encoder.encode(JSON.stringify(value ?? {}, null, 2) + '\n'));
  }
  for (const [path, text] of Object.entries(project.text)) if (text && text.trim()) out.set(path, encoder.encode(text));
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
      project.files[path] = JSON.parse(decoder.decode(bytes).replace(/^﻿/, ''));
      continue;
    }
    if (TEXT_FILE.test(path)) {
      project.text[path] = decoder.decode(bytes);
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
  for (const opponentLines of Object.values(lines?.opponents || {}))
    if (opponentLines && typeof opponentLines === 'object')
      for (const [key, list] of Object.entries(opponentLines))
        if (Array.isArray(list))
          opponentLines[key] = list.map(line => (typeof line === 'string' ? { text: line } : line));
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
  for (const character of project.files['characters.json']?.add || [])
    (character.opponent?.decks || []).forEach((deck, i) => {
      if (deck === name) out.push(`${character.name || character.key} · Tier ${i + 1}`);
    });
  for (const [duel, rules] of Object.entries(project.files['run.json']?.duels || {}))
    if (Object.values(rules?.decks || {}).includes(name)) out.push(`Run rules · duel ${duel}`);
  return out;
}
// Renames decks/<old>.ydk and every opponent and run-rule that names it; false when the rename is not possible.
export function renameDeck(old, next) {
  const from = `decks/${old}.ydk`,
    to = `decks/${next}.ydk`;
  if (!next || next === old || project.text[from] == null || project.text[to] != null) return false;
  project.text[to] = project.text[from];
  delete project.text[from];
  for (const character of project.files['characters.json']?.add || [])
    if (character.opponent?.decks)
      character.opponent.decks = character.opponent.decks.map(deck => (deck === old ? next : deck));
  for (const rules of Object.values(project.files['run.json']?.duels || {}))
    if (rules?.decks) for (const key in rules.decks) if (rules.decks[key] === old) rules.decks[key] = next;
  return true;
}
// Changes `old` to `next` in every JSON file but mod.json (skip: one object to leave alone); returns how many places.
export function followKey(old, next, { skip = null } = {}) {
  if (!old || !next || old === next) return 0;
  let changes = 0;
  // The new value for one string: whole match, or "<old>:rest" / "rest:<old>".
  const swap = value => {
    if (value === old) return next;
    if (typeof value !== 'string') return value;
    if (value.startsWith(old + ':')) return next + value.slice(old.length);
    if (value.endsWith(':' + old)) return value.slice(0, -old.length) + next;
    return value;
  };
  // Swaps old in every string value and object key under node (not under `skip`, not in TEXT_KEYS texts); changes
  // counts them.
  const walk = node => {
    if (node === skip) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        const swapped = swap(node[i]);
        if (swapped !== node[i]) {
          node[i] = swapped;
          changes++;
        } else if (node[i] && typeof node[i] === 'object') walk(node[i]);
      }
      return;
    }
    if (!node || typeof node !== 'object') return;
    for (const oldKey of Object.keys(node)) {
      let key = oldKey;
      const newKey = swap(oldKey);
      if (newKey !== oldKey && !(newKey in node)) {
        node[newKey] = node[oldKey];
        delete node[oldKey];
        key = newKey;
        changes++;
      }
      const value = node[key];
      if (TEXT_KEYS.has(key)) continue;
      const swapped = swap(value);
      if (swapped !== value) {
        node[key] = swapped;
        changes++;
      } else if (value && typeof value === 'object') walk(value);
    }
  };
  for (const [path, data] of Object.entries(project.files)) if (path !== 'mod.json') walk(data);
  return changes;
}

// ---- Checks before export -------------------------------------------------------------------------------------------
// [{level: 'error' | 'warning' | 'note', text}]
// More checks from page modules (pages/*.js push fn(files, err, warn, note)).
export const CHECKS = [];
// Runs every export check against the loaded game data (cards, packs, relics, curses, blocks...) and returns the list;
// the last entry is {level: 'ok'} when there are no errors. Errors block export in the UI; warnings and notes do not.
export function check(game) {
  const out = [],
    err = text => out.push({ level: 'error', text: text }),
    warn = text => out.push({ level: 'warning', text: text }),
    note = text => out.push({ level: 'note', text: text });
  try {
    checkManifest(project.files['mod.json']);
  } catch (error) {
    err(error.message);
  }
  const icon = project.files['mod.json']?.icon;
  if (icon && !project.assets[icon]) err(`The icon "${icon}" is not in the mod: pick the picture again on Mod info.`);
  else if (icon && project.assets[icon].bytes.length > MAX_ICON_BYTES)
    err('The icon is larger than 1 MB, so the game does not show it.');
  const files = modFiles(),
    code = [...files.keys()].filter(path => CODE_FILE.test(path));
  if (code.length)
    warn(`The mod contains code (${code.join(', ')}). Players are asked to trust it before it installs.`);
  const cards = project.files['cards/cards.json'] || {},
    gameIds = new Set(game.cards.map(gameCard => gameCard[0])),
    seen = new Set();
  for (const card of cards.add || []) {
    const id = Number(card.id);
    if (!Number.isInteger(id)) err(`A new card has no whole-number ID (${card.name || 'no name'}).`);
    else {
      if (gameIds.has(id)) err(`Card ${id} already exists in the game: change it under "Changed cards" instead.`);
      if (seen.has(id)) err(`Card ID ${id} is used twice.`);
      seen.add(id);
      if (inRandomRange(id))
        err(
          `Card ${id}: IDs 191,000,000 to 200,999,999 belong to the game's randomized cards. Use 201,000,000 to 299,999,999.`
        );
      else if ((id < MOD_FIRST_ID || id > MOD_LAST_ID) && card.data?.type == null)
        warn(`Card ${id} is outside 201,000,000-299,999,999, where mod cards do not clash with the game.`);
    }
    if (!card.name) err(`Card ${card.id}: it needs a name.`);
    if (!card.type) err(`Card ${card.id}: it needs a card type.`);
    if (
      !project.assets[`cards/art-source/${card.id}.png`] &&
      !project.assets[`cards/art-source/${card.id}.jpg`] &&
      !files.has(`cards/art/${card.id}.jpg`) &&
      !files.has(`cards/art/${card.id}.png`)
    )
      note(`Card ${card.id} (${card.name || '?'}) has no art yet: its art box is empty.`);
    // Fusion Materials and Ritual Spells (card-studio.js summonBox, mod_hooks.summon_spec).
    const known = id => gameIds.has(Number(id)) || (cards.add || []).some(other => Number(other.id) === Number(id));
    // An imported real card (EDOPro's ID) with no effect blocks summons itself with its official script (mod-merge.js builtFromBlocks).
    const official = Number(card.id) > 0 && Number(card.id) < RANDOMIZED_FIRST_ID && !card.effects?.length;
    if (/Fusion/.test(card.type || '') && !official) {
      const materials = card.materials || [];
      if (!materials.length)
        warn(
          `Card ${card.id} (${card.name || '?'}): a Fusion Monster without Fusion Materials cannot be Fusion Summoned.`
        );
      else if (materials.length < 2)
        err(`Card ${card.id} (${card.name || '?'}): a Fusion Monster needs at least 2 Fusion Materials.`);
      for (const material of materials)
        if ((material.k === 'code' || material.k === 'mentions') && !known(material.v))
          err(
            `Card ${card.id} (${card.name || '?'}): its Fusion Material ${material.v ?? '(no card picked)'} is not a card.`
          );
        else if (material.k === 'arch' && !String(material.v || '').trim())
          err(`Card ${card.id} (${card.name || '?'}): one of its Fusion Materials needs an archetype.`);
    }
    if (card.type === 'Spell Card' && card.race === 'Ritual' && !official) {
      const target =
        (cards.add || []).find(other => Number(other.id) === Number(card.ritual_for)) ||
        game.cards.find(gameCard => Number(gameCard[0]) === Number(card.ritual_for));
      const type = target?.type ?? target?.[2];
      if (!card.ritual_for)
        warn(`Card ${card.id} (${card.name || '?'}): pick the Ritual Monster this Ritual Spell summons.`);
      else if (!target || !/Ritual/.test(type || ''))
        err(
          `Card ${card.id} (${card.name || '?'}): it Ritual Summons ${card.ritual_for}, which is not a Ritual Monster.`
        );
    }
    if (
      /Ritual/.test(card.type || '') &&
      card.type !== 'Spell Card' &&
      !official &&
      !(cards.add || []).some(other => Number(other.ritual_for) === Number(card.id))
    )
      note(`Card ${card.id} (${card.name || '?'}): no Ritual Spell of this mod summons it (fine if a script does).`);
    const summonOnly =
      (/Fusion/.test(card.type || '') && card.materials?.length) ||
      card.ritual_for ||
      (/Ritual/.test(card.type || '') && card.type !== 'Spell Card');
    if (Array.isArray(card.archetypes) && card.archetypes.length > MAX_ARCHETYPES)
      err(`Card ${card.id} (${card.name || '?'}): a card can be in at most 4 archetypes.`);
    // Archetypes by name too (archetypes.js): past 4, the last ones are left out.
    else {
      const dropped = cardArchetypes(card).filter(archetype => archetype.dropped);
      if (dropped.length)
        warn(
          `Card ${card.id} (${card.name || '?'}) is in more than 4 archetypes; left out: ${dropped.map(archetype => `"${archetype.name}"`).join(', ')}. Tick "Not in the archetypes its name says" or pick fewer.`
        );
    }
    // Only the mod's own cards: a real card ("Hero Kid") keeps its official archetypes.
    if (!(Number(card.id) < RANDOMIZED_FIRST_ID))
      for (const name of nearArchetypes(card))
        warn(
          `Card ${card.id} (${card.name}) is not in the "${name}" archetype: archetypes count only when the name has them in the same capitals. If it should be one (for effects such as "1 '${name}' monster"), write "${name}" in its name or pick "${name}" in its archetypes.`
        );
    if (
      !summonOnly &&
      !card.effects?.length &&
      !files.has(`cards/scripts/c${card.id}.lua`) &&
      card.type &&
      !/^Normal Monster$/.test(card.type) &&
      !card.desc
    )
      warn(`Card ${card.id} (${card.name}) has no effect blocks, script or text.`);
    for (const effect of card.effects || [])
      for (const cat of ['conds', 'costs', 'acts', 'limits', 'others'])
        for (const block of effect[cat] || [])
          if (!block.k) continue;
          else if (!game.blocks[cat]?.some(blockDef => blockDef.key === block.k))
            err(`Card ${card.id}: "${block.k}" is not a ${cat.slice(0, -1)} block.`);
  }
  // Two of the mod's own archetypes with one set code would be one archetype in the game.
  {
    const own = ownArchetypes(),
      twice = own.filter((archetype, i) => own.findIndex(other => other[0] === archetype[0]) !== i);
    for (const [code, name] of twice)
      err(
        `The archetypes "${own.find(other => other[0] === code)[1]}" and "${name}" get the same set code (0x${code.toString(16)}): rename one of them.`
      );
  }
  const packs = project.files['packs.json'] || {},
    packIds = new Set(game.packs.map(p => p.id));
  for (const pack of packs.add || []) {
    if (!pack.id || !pack.name) err('A new pack needs an ID and a name.');
    if (packIds.has(pack.id)) err(`Pack ${pack.id} already exists in the game: change it instead.`);
    const cardCount =
      new Set([...(pack.common || []), ...(pack.rare || [])]).size +
      (cards.add || []).filter(card => (card.packs || []).some(entry => (entry.pack || entry) === pack.id)).length;
    if (cardCount < MIN_PACK_CARDS) err(`Pack ${pack.id} has ${cardCount} different cards; a pack needs at least 9.`);
    if (!files.has(`assets/packs/${pack.id}.jpg`))
      note(`Pack ${pack.id} has no pack picture (assets/packs/${pack.id}.jpg).`);
    // A removed card (or one whose ID was typed wrong) is reported instead of silently missing from the pack.
    const own = new Set((cards.add || []).map(card => Number(card.id)));
    const gone = [...(pack.common || []), ...(pack.rare || [])].filter(
      id => !gameIds.has(Number(id)) && !own.has(Number(id))
    );
    if (gone.length)
      err(
        `Pack ${pack.id} holds ${gone.length > 1 ? 'cards' : 'card'} ${gone.join(', ')}, which ${gone.length > 1 ? 'are' : 'is'} not in the game or this mod.`
      );
  }
  // Opponent decks must exist: a deck deleted on the Deck builder leaves its name behind.
  const deckNames = new Set([
    ...Object.keys(project.text)
      .map(path => /^decks\/(.+)\.ydk$/.exec(path)?.[1])
      .filter(Boolean),
    ...(game.decks || [])
  ]);
  for (const character of (project.files['characters.json'] || {}).add || [])
    for (const deck of character.opponent?.decks || [])
      if (deck && !deckNames.has(deck))
        err(
          `${character.name || character.key}: its deck "${deck}" is not a deck any more (deleted or renamed). Pick another on Opponents & decks.`
        );
  // Every pack a card, duelist or loadout names must exist (a pack removed or renamed by hand).
  const allPacks = new Set([...packIds, ...(packs.add || []).map(pack => pack.id)]);
  for (const card of cards.add || [])
    for (const entry of card.packs || []) {
      const id = entry?.pack ?? entry;
      if (id && !allPacks.has(id))
        err(`Card ${card.id} (${card.name || '?'}) is put in pack ${id}, which is not a pack.`);
    }
  // A new duelist with no Character pack takes the first pack its starting packs name (mod_hooks._add_character); one whose
  // starting packs only say "the duelist's character pack" has none (Discord, Dec 11: an alternate Grandpa).
  for (const character of (project.files['characters.json'] || {}).add || [])
    if (!character.pack && !(character.starting_packs || []).some(pack => pack && pack !== 'character'))
      err(
        `${character.name || character.key || 'A new duelist'}: pick a Character pack. Its starting packs open "the duelist's character pack", and it has none (or name the packs in Starting packs).`
      );
  for (const duelist of [
    ...((project.files['characters.json'] || {}).add || []),
    ...((project.files['opponents.json'] || {}).add || [])
  ]) {
    if (duelist.pack && !allPacks.has(duelist.pack))
      err(`${duelist.name || duelist.key}: its character pack ${duelist.pack} is not a pack.`);
    for (const loadout of [duelist, ...(duelist.loadouts || [])])
      for (const id of loadout.starting_packs || [])
        if (id && !allPacks.has(id) && id !== 'character')
          err(`${duelist.name || duelist.key}: starting pack ${id} is not a pack.`);
  }
  for (const card of (project.files['cards/cards.json'] || {}).add || []) {
    if (card.type === 'Token' && (card.packs?.length || card.decks?.length))
      err(`Token ${card.id} (${card.name || '?'}): tokens go in no pack or deck; card effects make them.`);
    const copiesPerDeck = {};
    for (const placement of card.decks || []) {
      if (!placement.deck) continue;
      copiesPerDeck[placement.deck] = (copiesPerDeck[placement.deck] || 0) + Math.max(1, Number(placement.copies) || 1);
      if (placement.section === 'extra' && !/Fusion/.test(card.type || ''))
        err(`Card ${card.id} (${card.name || '?'}): only Fusion Monsters go in an Extra Deck (${placement.deck}).`);
      if (placement.section === 'extra' && /^tutorial-/.test(placement.deck))
        warn(`Card ${card.id}: Opening Duel decks have no Extra Deck, so it never appears in ${placement.deck}'s.`);
    }
    for (const [deck, copies] of Object.entries(copiesPerDeck))
      if (copies > MAX_COPIES)
        err(`Card ${card.id} (${card.name || '?'}): ${copies} copies in ${deck}; a deck holds 3 at most.`);
    // Blocks that make "a token" of their own choosing need one picked (tokens.js).
    for (const effect of card.effects || [])
      for (const block of [...(effect.acts || []), ...(effect.others || [])]) {
        const spec = game.tokenBlocks?.[block.k];
        if (spec?.filter && !block[spec.keys.code])
          err(`Card ${card.id} (${card.name || '?'}): pick the token its "${block.k}" block makes.`);
        else if (
          spec &&
          block[spec.keys.code] &&
          !(game.tokens || []).some(token => token.id === Number(block[spec.keys.code])) &&
          !((project.files['cards/cards.json'] || {}).add || []).some(
            modCard => modCard.type === 'Token' && Number(modCard.id) === Number(block[spec.keys.code])
          )
        )
          err(
            `Card ${card.id} (${card.name || '?'}): its "${block.k}" block makes token ${block[spec.keys.code]}, which is not a Token card of this mod or the game.`
          );
      }
  }
  // Signature cards are kept by name: one renamed or removed after it was picked matches nothing, and the game leaves it
  // out (Spyroking on Discord, Dec 11: "unknown signature cards Speed Magician Girl").
  {
    const known = new Set([
      ...(game.cards || []).map(card => String(card[1])),
      ...((project.files['cards/cards.json'] || {}).add || []).map(card => String(card.name || ''))
    ]);
    // Finds every "cards" list of names (signature cards) under node and reports the names no card has.
    const walk = (node, where) => {
      if (Array.isArray(node)) node.forEach(child => walk(child, where));
      else if (node && typeof node === 'object')
        for (const [key, child] of Object.entries(node)) {
          if (key === 'cards' && Array.isArray(child) && child.every(name => typeof name === 'string')) {
            const bad = child.filter(name => !known.has(name));
            if (bad.length)
              err(
                `${where(node)}: no card is named ${bad.map(name => `"${name}"`).join(', ')} (a signature card renamed or removed?). Pick it again.`
              );
          } else walk(child, where);
        }
    };
    const characters = project.files['characters.json'] || {};
    for (const duelist of characters.add || []) walk(duelist, () => `Duelist ${duelist.name || duelist.key || '?'}`);
    for (const [id, change] of Object.entries(characters.change || {}))
      walk(change, () => `${game.characters.find(duelist => String(duelist.id) === id)?.name || 'Duelist ' + id}`);
    for (const [id, rows] of Object.entries(characters.loadouts || {}))
      walk(rows, loadout =>
        `${game.characters.find(duelist => String(duelist.id) === id)?.name || id}'s loadout ${loadout.name || ''}`.trim()
      );
  }
  // A shop item that opens a menu needs that menu (pages/shop.js, Dec 11).
  for (const item of project.files['shop.json']?.items || []) {
    if (!item?.id || !item?.name) err(`Shop: "${item?.name || item?.id || 'an item'}" needs a name and an ID.`);
    if (item?.menu && !project.files['menus.json']?.menus?.[item.menu])
      err(`Shop: "${item.name || item.id}" opens the menu "${item.menu}", which this mod does not have (Menus page).`);
  }
  const relicKeys = new Set(game.relics.map(relic => relic.key));
  const curseKeys = new Set((game.curses || []).map(curse => curse.key));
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
  const alwaysCheck = (who, effect) => {
    if (effect.when?.k && effect.when.k !== 'always') return;
    const bad = (effect.do || []).find(block => !game.relicBlocks.always.includes(block.k));
    if (bad)
      err(
        `${who}: "${bad.k}" needs a "when" block. An effect without one is always active, which only takes ATK and DEF changes, piercing, battle damage and shop blocks.`
      );
    if ((effect.if || []).some(block => LIMITS.includes(block.k)))
      err(`${who}: an always-active effect (no "when" block) cannot be once per turn, once per duel or random.`);
  };
  for (const curse of (project.files['curses.json'] || {}).add || []) {
    if (!/^[a-z0-9_]{2,40}$/.test(curse.key || ''))
      err(`Curse "${curse.key || ''}": its key must be 2-40 lowercase letters, digits or "_".`);
    if (curseKeys.has(curse.key)) err(`Curse ${curse.key} already exists in the game: change it instead.`);
    if (!curse.blocks?.length && !files.has(`curses/${curse.key}.lua`))
      err(`Curse ${curse.key} has no effect: blocks or a Lua file.`);
    if (!curse.description && !curse.blocks?.length) err(`Curse ${curse.key} needs a text.`);
    curseIconCheck(`Curse ${curse.key}`, curse.icon);
    for (const effect of curse.blocks || []) {
      if (!effect.do?.length) err(`Curse ${curse.key}: a block effect has no action.`);
      alwaysCheck(`Curse ${curse.key}`, effect);
      if (
        game.relicBlocks.campaignWhens.includes(effect.when?.k) ||
        (effect.do || []).some(
          block => game.relicBlocks.campaignActions.includes(block.k) || game.relicBlocks.passive.includes(block.k)
        )
      )
        err(`Curse ${curse.key}: a curse lasts one duel, so it takes no shop or after-duel blocks.`);
    }
  }
  for (const [key, change] of Object.entries((project.files['curses.json'] || {}).change || {}))
    curseIconCheck(`Curse ${key}`, change?.icon);
  for (const relic of (project.files['relics.json'] || {}).add || []) {
    if (!/^[a-z0-9_]{2,40}$/.test(relic.key || ''))
      err(`Relic "${relic.key || ''}": its key must be 2-40 lowercase letters, digits or "_".`);
    if (relicKeys.has(relic.key)) err(`Relic ${relic.key} already exists in the game: change it instead.`);
    if (
      !relic.effect &&
      !relic.blocks?.length &&
      !files.has(`relics/${relic.key}.lua`) &&
      !files.has(`relics/${relic.key}.py`)
    )
      warn(`Relic ${relic.key} has no effect: blocks, an effect kind, Lua or Python.`);
    if (relic.shadow && !String(relic.key).startsWith('cursed_'))
      err(`Shadow relic ${relic.key}: its key must start with "cursed_".`);
    if (Array.isArray(relic.fused_from)) {
      const known = new Set([
        ...relicKeys,
        ...((project.files['relics.json'] || {}).add || []).map(other => other.key)
      ]);
      if (String(relic.key).startsWith('cursed_'))
        err(`Relic ${relic.key} cannot be both a shadow relic and a fused relic.`);
      if (relic.fused_from.length < 2) err(`Fused relic ${relic.key} needs at least 2 pieces.`);
      for (const piece of relic.fused_from)
        if (!known.has(piece) || piece === relic.key)
          err(`Fused relic ${relic.key}: "${piece}" is not a relic it can be made of.`);
      if (relic.needed != null && !(relic.needed >= 2 && relic.needed < relic.fused_from.length))
        err(
          `Fused relic ${relic.key}: pieces needed must be 2 or more and fewer than its ${relic.fused_from.length} pieces.`
        );
    }
    if (!relic.description && !relic.blocks?.length && (!relic.effect || files.has(`relics/${relic.key}.lua`)))
      warn(`Relic ${relic.key} needs a description.`);
    for (const effect of relic.blocks || []) {
      const procedure = ['summon_procedure', 'summon_procedure_ignoring'].includes(effect.when?.k);
      if (!effect.do?.length && !procedure) err(`Relic ${relic.key}: a block effect has no action.`);
      // Summon procedures (mod_relic_blocks.check): costs go with them only, "it" blocks need a summoned monster, card names exist.
      if (!procedure && (effect.if || []).some(block => block.k?.startsWith('cost_')))
        err(`Relic ${relic.key}: costs only go with "You can Special Summon".`);
      if (
        (effect.do || []).some(block => block.k?.startsWith('it_')) &&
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
          ].includes(effect.when?.k)
        )
      )
        err(`Relic ${relic.key}: "it" blocks need "You can Special Summon" or a "When ... is Summoned" moment.`);
      if (procedure && (effect.if || []).some(block => block.k === 'chance'))
        err(`Relic ${relic.key}: "You can Special Summon" cannot be random.`);
      const names = new Set([
        ...game.cards.map(card => card[1]),
        ...((project.files['cards/cards.json'] || {}).add || []).map(card => card.name)
      ]);
      for (const block of [effect.when, ...(effect.if || [])])
        if (block && 'card' in block && !names.has(block.card))
          err(`Relic ${relic.key}: no card is named "${block.card}".`);
      for (const [part, list] of [
        ['when', effect.when ? [effect.when] : []],
        ['if', effect.if || []],
        ['do', effect.do || []]
      ])
        for (const block of list)
          if (!game.relicBlocks[part].some(other => other.key === block.k))
            err(`Relic ${relic.key}: "${block.k}" is not a relic ${part} block.`);
      alwaysCheck(`Relic ${relic.key}`, effect);
    }
  }
  for (const character of (project.files['characters.json'] || {}).add || []) {
    for (const field of ['key', 'name', 'sprite', 'pack'])
      if (!character[field]) err(`A new duelist needs a ${field} (${character.name || character.key || 'no name'}).`);
    if (character.sprite && !files.has('assets/' + character.sprite))
      note(
        `Duelist ${character.name}: no picture at assets/${character.sprite} in the mod (fine if it is a game picture).`
      );
  }
  for (const extraCheck of CHECKS)
    try {
      extraCheck(files, err, warn, note);
    } catch (error) {
      warn('A check failed: ' + error.message);
    }
  if (!out.some(entry => entry.level === 'error'))
    out.push({ level: 'ok', text: 'Ready to export. ' + describeMod(files).join(' · ') });
  return out;
}
