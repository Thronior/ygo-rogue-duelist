// Mod format (docs/modding/DESIGN.md, 2026-12-01): the manifest, code detection and the one merge rule every mod JSON
// file uses. Pure functions: the loader, the Mod Manager and tests share them.
// This is the Mod Maker's copy of the game's android/web/mod-format.js: keep the two in step (the Maker's copy has no
// starter-decks.json line in describeMod). Used by the Maker's store.js and lib/mod-cosmetics.js.
import { cleanOptions } from './mod-options.js';
// Mod format version this Maker writes; the game refuses a mod.json with a higher "format".
export const FORMAT = 1;
// A mod id: 2-40 characters, lowercase letters, digits, "-" or "_", starting with a letter or digit.
const MOD_ID = /^[a-z0-9][a-z0-9_-]{1,39}$/;
// Any of these is code that runs with the game's own rights, so the player is asked to trust the mod first.
export const CODE_FILE = /\.(js|mjs|py|lua)$/i;
// UTF-8 bytes to text.
const utf8Text = bytes => new TextDecoder().decode(bytes);
// Parses a JSON file from a Map(path -> bytes). Undefined when missing; throws a readable error when invalid.
// A leading BOM is removed.
export const readJSON = (files, path) => {
  const bytes = files.get(path);
  if (!bytes) return undefined;
  try {
    return JSON.parse(utf8Text(bytes).replace(/^﻿/, ''));
  } catch (error) {
    throw Error(path + ' is not valid JSON: ' + error.message);
  }
};

// Validates mod.json and returns a cleaned copy (only known fields, text cut to sane lengths); throws a message when
// unusable. requires: mods that must be on; loadAfter: mods that must load before this one (see loadOrder).
export function checkManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest))
    throw Error('mod.json is missing or not a JSON object.');
  if (manifest.format !== undefined && manifest.format > FORMAT)
    throw Error('This mod needs a newer version of the game.');
  if (!MOD_ID.test(String(manifest.id || '')))
    throw Error('mod.json needs an "id" of 2-40 lowercase letters, digits, "-" or "_".');
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) throw Error('mod.json needs a "name".');
  const clean = {
    format: FORMAT,
    id: manifest.id,
    name: manifest.name.trim().slice(0, 60),
    version: String(manifest.version || '1.0.0').slice(0, 20),
    author: String(manifest.author || '').slice(0, 60),
    description: String(manifest.description || '').slice(0, 600),
    game: String(manifest.game || '').slice(0, 20),
    separateSave: manifest.separateSave === true,
    requires: [],
    loadAfter: [],
    icon: typeof manifest.icon === 'string' ? manifest.icon : ''
  };
  for (const key of ['requires', 'loadAfter'])
    clean[key] = (Array.isArray(manifest[key]) ? manifest[key] : []).filter(id => MOD_ID.test(String(id))).slice(0, 50);
  // Options the player sets in the Mod Manager (mod-options.js, 2026-12-09).
  const options = cleanOptions(manifest.options);
  if (options.length) clean.options = options;
  // Updates and patch notes (mod-updates.js, 2026-12-09): "updateUrl" is an https address of the mod's update file;
  // "changelog" is [{version, date, notes: [...]}].
  if (typeof manifest.updateUrl === 'string' && /^https:\/\/\S{3,500}$/.test(manifest.updateUrl.trim()))
    clean.updateUrl = manifest.updateUrl.trim();
  if (Array.isArray(manifest.changelog))
    clean.changelog = manifest.changelog
      .filter(release => release && typeof release === 'object' && release.version != null)
      .slice(0, 50)
      .map(release => ({
        version: String(release.version).slice(0, 20),
        date: String(release.date || '').slice(0, 20),
        notes: (Array.isArray(release.notes) ? release.notes : release.notes != null ? [release.notes] : [])
          .map(note => String(note).slice(0, 300))
          .slice(0, 40)
      }));
  return clean;
}

// Picture types accepted for a mod icon, at most ICON_MAX_BYTES (1 MB).
const ICON_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
export const ICON_MAX_BYTES = 1048576;
// The mod's icon (mod.json "icon": a picture in the mod, e.g. "icon.png"), shown on the left of the mod in the Mod
// Manager. Returns a Blob, or null when there is none.
export function modIcon(files, manifest) {
  const path = String(manifest?.icon || '').replace(/^\.?\//, ''),
    type = ICON_TYPES[path.split('.').pop().toLowerCase()],
    bytes = type && files.get(path);
  return bytes && bytes.length <= ICON_MAX_BYTES ? new Blob([bytes], { type }) : null;
}

// files: Map(path -> Uint8Array). Returns {manifest, code:[paths], hash, size}; throws when mod.json or any .json file
// is broken.
export async function inspectMod(files) {
  if (!files.has('mod.json'))
    throw Error(
      'This ZIP has no mod.json. Put mod.json next to the other files of the mod (not in a folder of its own) and zip them again.'
    );
  const manifest = checkManifest(readJSON(files, 'mod.json'));
  for (const [path] of files) if (path.endsWith('.json')) readJSON(files, path);
  const code = [...files.keys()].filter(path => CODE_FILE.test(path)).sort();
  const size = [...files.values()].reduce((sum, data) => sum + data.length, 0);
  return { manifest, code, hash: await modHash(files), size };
}

// Bytes as lowercase hex
const hex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
// SHA-256 over every file path and its SHA-256, sorted by path: changes whenever any file changes.
export async function modHash(files) {
  const rows = [];
  for (const path of [...files.keys()].sort())
    rows.push(path + ':' + hex(await crypto.subtle.digest('SHA-256', files.get(path))));
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rows.join('\n'))));
}

// Order: "loadAfter" first, then the player's order. A missing "requires" mod is reported, not guessed.
// Returns {order: mods sorted so loadAfter mods come first, problems: [text]}.
export function loadOrder(mods) {
  const byId = new Map(mods.map(mod => [mod.manifest.id, mod])),
    done = new Set(),
    out = [],
    problems = [];
  const visit = (mod, stack = new Set()) => {
    const id = mod.manifest.id;
    if (done.has(id)) return;
    if (stack.has(id)) {
      problems.push(`${mod.manifest.name}: its load order loops.`);
      return;
    }
    stack.add(id);
    for (const dep of mod.manifest.loadAfter) if (byId.has(dep)) visit(byId.get(dep), stack);
    stack.delete(id);
    done.add(id);
    out.push(mod);
  };
  for (const mod of mods) visit(mod);
  for (const mod of out)
    for (const dep of mod.manifest.requires)
      if (!byId.has(dep)) problems.push(`${mod.manifest.name} needs the mod "${dep}", which is not on.`);
  return { order: out, problems };
}

// ---- The merge rule ----------------------------------------------------------------------------------------------
// A patch is {add, change, remove} (or {replace} for a whole value). Lists of objects are matched on "id" (or the
// key given). Inside "change", an object merges into the old value, a {"+":[...],"-":[...]} edits a list item by
// item, and anything else replaces the old value.
// A plain object (not null, not an array)
const isPlainObject = value => value && typeof value === 'object' && !Array.isArray(value);
// A value is a patch only if it has one of add/change/remove/replace and no other keys than those, key and the
// _comment/_guide notes.
const isPatch = value =>
  isPlainObject(value) &&
  ['add', 'change', 'remove', 'replace'].some(key => key in value) &&
  Object.keys(value).every(key => ['add', 'change', 'remove', 'replace', 'key', '_comment', '_guide'].includes(key));
// ids compare as text, so 5 and "5" are the same card.
const sameId = (a, b) => String(a) === String(b);
// Applies one "change" to an old value: {"+":[],"-":[]} edits a list, an object merges key by key (null deletes a
// key), anything else replaces.
export function mergeValue(old, change) {
  if (
    isPlainObject(change) &&
    ('+' in change || '-' in change) &&
    Object.keys(change).every(key => key === '+' || key === '-')
  ) {
    const list = Array.isArray(old) ? [...old] : [];
    for (const item of change['-'] || []) {
      const i = list.findIndex(entry => JSON.stringify(entry) === JSON.stringify(item));
      if (i >= 0) list.splice(i, 1);
    }
    return [...list, ...(change['+'] || [])];
  }
  if (isPlainObject(change) && isPlainObject(old)) {
    const out = { ...old };
    for (const [key, value] of Object.entries(change))
      out[key] = value === null ? undefined : mergeValue(old[key], value);
    for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
    return out;
  }
  return change;
}
// Applies a patch ({add, change, remove} or {replace}) to a list (items matched on `key`, default "id") or to an object
// keyed by id. A non-patch value replaces the target; undefined leaves it alone.
export function applyPatch(target, patch, key = 'id') {
  if (!isPatch(patch)) return patch === undefined ? target : patch;
  if ('replace' in patch) return patch.replace;
  key = patch.key || key;
  if (Array.isArray(target)) {
    let list = [...target];
    // Position of the item whose `key` field (or, for a plain value, the value itself) equals id; -1 if none.
    const index = id => list.findIndex(entry => (isPlainObject(entry) ? sameId(entry[key], id) : sameId(entry, id)));
    for (const id of patch.remove || []) {
      const i = index(isPlainObject(id) ? id[key] : id);
      if (i >= 0) list.splice(i, 1);
    }
    for (const [id, change] of Object.entries(patch.change || {})) {
      const i = index(id);
      if (i >= 0) list[i] = mergeValue(list[i], change);
    }
    for (const item of patch.add || []) {
      const i = isPlainObject(item) ? index(item[key]) : -1;
      if (i >= 0) list[i] = item;
      else list.push(item);
    }
    return list;
  }
  const out = isPlainObject(target) ? { ...target } : {};
  for (const id of patch.remove || []) delete out[id];
  for (const [id, change] of Object.entries(patch.change || {})) if (id in out) out[id] = mergeValue(out[id], change);
  const added = patch.add;
  if (isPlainObject(added)) Object.assign(out, added);
  else if (Array.isArray(added))
    for (const item of added) if (isPlainObject(item) && item[key] !== undefined) out[item[key]] = item;
  return out;
}

// What the Mod Manager lists for a mod, from its files alone.
// Results upload (user, 2026-12-08): per-duelist, per-opponent and relic results from modded play stay out of the
// vanilla stats unless every mod only changes looks or words, never a duelist, deck, card, relic, rule or code. Only
// these parts count as that; anything else (or a code file anywhere) makes the mod one that changes play.
// Sleeves, music, opponent lines and Duel Looks (mod-cosmetics.js) change looks and sound only.
const LOOKS_ONLY = /^(cards\/art\/|assets\/|sound\/|textures\/|ui\/|i18n\/|(sleeves|music|lines|looks)\.json$)/,
  NOTES_FILE = /\.(md|txt)$/i;
// True when every file of the mod only changes looks or text (see LOOKS_ONLY).
export function looksOnly(files, manifest) {
  const icon = String(manifest?.icon || '').replace(/^\.?\//, '');
  return [...files.keys()].every(
    path =>
      !CODE_FILE.test(path) &&
      (path === 'mod.json' ||
        path === 'changes.json' ||
        path === icon ||
        (NOTES_FILE.test(path) && !path.includes('/')) ||
        LOOKS_ONLY.test(path))
  );
}
// The short phrases ("3 new cards", "1 code file") listing what the mod's files change.
export function describeMod(files) {
  // The mod's file paths under a folder prefix.
  const pathsIn = prefix => [...files.keys()].filter(path => path.startsWith(prefix));
  // count: "1 new card" / "3 new cards"; join drops the parts whose count is 0.
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`,
    join = (...parts) => parts.filter(part => !part.startsWith('0 ')).join(', ');
  const out = [];
  const cards = readJSON(files, 'cards/cards.json');
  if (cards)
    out.push(
      join(
        count((cards.add || []).length, 'new card', 'new cards'),
        count(Object.keys(cards.change || {}).length, 'changed card', 'changed cards')
      )
    );
  const packs = readJSON(files, 'packs.json');
  if (packs)
    out.push(
      join(
        count((packs.add || []).length, 'new pack', 'new packs'),
        count(Object.keys(packs.change || {}).length, 'changed pack', 'changed packs')
      )
    );
  const characters = readJSON(files, 'characters.json');
  if (characters) {
    const loadouts =
      Object.values(characters.loadouts || {}).reduce((sum, list) => sum + list.length, 0) +
      (characters.add || []).reduce((sum, character) => sum + (character.loadouts || []).length, 0);
    out.push(
      join(
        count((characters.add || []).length, 'new duelist', 'new duelists'),
        count(Object.keys(characters.change || {}).length, 'changed duelist', 'changed duelists'),
        count(loadouts, 'new loadout', 'new loadouts')
      ) || 'roster changes'
    );
  }
  const relics = readJSON(files, 'relics.json');
  if (relics)
    out.push(
      join(
        count((relics.add || []).length, 'new relic', 'new relics'),
        count(Object.keys(relics.change || {}).length, 'changed relic', 'changed relics'),
        count((relics.remove || []).length, 'removed relic', 'removed relics')
      ) || 'relic changes'
    );
  const weights = readJSON(files, 'weights.json');
  if (weights)
    out.push(
      join(
        count(Object.keys(weights.categories || {}).length, 'weight category', 'weight categories'),
        count((weights.rules || []).length, 'weight rule', 'weight rules'),
        count(Object.keys(weights.shop_categories || {}).length, 'shop category', 'shop categories')
      ) || 'relic weights'
    );
  const run = readJSON(files, 'run.json');
  if (run)
    out.push(
      join(
        count((run.rules || []).length, 'run rule', 'run rules'),
        count(Object.keys(run.duels || {}).length, 'duel setup', 'duel setups')
      ) || 'run changes'
    );
  const bosses = readJSON(files, 'bosses.json');
  if (bosses)
    out.push(count(Object.keys(bosses).filter(key => !key.startsWith('_')).length, 'boss rule', 'boss rules'));
  const levels = readJSON(files, 'challenges.json');
  if (levels)
    out.push(count(Object.keys(levels.levels || {}).length, 'Challenge Level change', 'Challenge Level changes'));
  const curses = readJSON(files, 'curses.json');
  if (curses)
    out.push(
      join(
        count((curses.add || []).length, 'new curse', 'new curses'),
        count(Object.keys(curses.change || {}).length, 'changed curse', 'changed curses'),
        count((curses.remove || []).length, 'removed curse', 'removed curses')
      ) || 'curses'
    );
  const randomizer = readJSON(files, 'randomizer.json');
  if (randomizer)
    out.push(
      count(
        Object.entries(randomizer)
          .filter(([key, value]) => !key.startsWith('_') && value && typeof value === 'object')
          .reduce((sum, [, setting]) => sum + Object.keys(setting).filter(key => !key.startsWith('_')).length, 0),
        'card randomizer setting',
        'card randomizer settings'
      )
    );
  const deckRules = readJSON(files, 'deck-rules.json');
  if (deckRules)
    out.push(join('deck rules', count(Object.keys(deckRules.banlists || {}).length, 'banlist', 'banlists')));
  const achievements = readJSON(files, 'achievements.json');
  if (achievements) out.push(count((achievements.add || []).length, 'new achievement', 'new achievements'));
  const modes = readJSON(files, 'modes.json');
  if (modes)
    out.push(
      join(
        count((modes.modes || []).length, 'new mode', 'new modes'),
        modes.easy ? 'Easy mode changes' : '0 ',
        modes.endless ? 'Endless Mode changes' : '0 '
      ) || 'modes'
    );
  const events = readJSON(files, 'events.json');
  if (events)
    out.push(
      join(
        count((events.events || []).length, 'event', 'events'),
        count((events.emotes || []).length, 'emote', 'emotes')
      ) || 'events'
    );
  const cpu = readJSON(files, 'cpu.json');
  if (cpu)
    out.push(
      join(
        count(Object.keys(cpu.cards || {}).length, 'CPU hint', 'CPU hints'),
        count((cpu.combos || []).length, 'CPU combo', 'CPU combos')
      ) || 'CPU hints'
    );
  const menus = readJSON(files, 'menus.json');
  if (menus)
    out.push(
      join(
        count(Object.keys(menus.menus || {}).filter(key => !key.startsWith('_')).length, 'menu', 'menus'),
        count((menus.main || []).length, 'main-menu entry', 'main-menu entries')
      ) || 'menus'
    );
  // Sleeves, music, opponent lines and Duel Looks (mod-cosmetics.js).
  const sleeves = readJSON(files, 'sleeves.json');
  if (sleeves)
    out.push(
      join(
        count((sleeves.add || []).length, 'new sleeve', 'new sleeves'),
        count(Object.keys(sleeves.change || {}).length, 'changed sleeve', 'changed sleeves'),
        count((sleeves.remove || []).length, 'removed sleeve', 'removed sleeves')
      ) || 'sleeves'
    );
  const music = readJSON(files, 'music.json');
  if (music)
    out.push(
      join(
        count((music.tracks || []).length, 'music track', 'music tracks'),
        count(
          ['screens', 'opponents', 'bosses', 'characters'].reduce(
            (sum, key) => sum + Object.keys(music[key] || {}).length,
            0
          ),
          'music choice',
          'music choices'
        )
      ) || 'music'
    );
  const lines = readJSON(files, 'lines.json');
  if (lines) out.push(count(Object.keys(lines.opponents || {}).length, 'opponent with lines', 'opponents with lines'));
  const looks = readJSON(files, 'looks.json');
  if (looks) out.push(count((looks.add || []).length, 'Duel Look', 'Duel Looks'));
  const art = pathsIn('cards/art/');
  if (art.length) out.push(count(art.length, 'card picture', 'card pictures'));
  const dataFiles = pathsIn('data/').filter(path => path.endsWith('.json'));
  if (dataFiles.length) out.push(count(dataFiles.length, 'game data file changed', 'game data files changed'));
  const decks = [...pathsIn('decks/'), ...pathsIn('data/decks/')].filter(path => path.endsWith('.ydk'));
  if (decks.length) out.push(count(decks.length, 'deck', 'decks'));
  const assets = [...pathsIn('assets/'), ...pathsIn('sound/'), ...pathsIn('textures/')];
  if (assets.length) out.push(count(assets.length, 'picture or sound', 'pictures and sounds'));
  const ui = pathsIn('ui/');
  if (ui.length) out.push('screen style changes');
  const lang = pathsIn('i18n/');
  if (lang.length) out.push(`texts in ${count(lang.length, 'language', 'languages')}`);
  const code = [...files.keys()].filter(path => CODE_FILE.test(path));
  if (code.length) out.push(count(code.length, 'code file', 'code files'));
  return out.filter(Boolean);
}
