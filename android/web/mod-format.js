// Mod format (docs/modding/DESIGN.md, 2026-12-01): the manifest, code detection and the one merge rule every mod JSON
// file uses. Pure functions: the loader, the Mod Manager and tests share them.
import { cleanOptions } from './mod-options.js';
// Mod format version this game reads; a mod.json with a higher "format" is refused.
export const FORMAT = 1;
// A mod id: 2-40 characters, lowercase letters, digits, "-" or "_", starting with a letter or digit.
const ID = /^[a-z0-9][a-z0-9_-]{1,39}$/;
// Any of these is code that runs with the game's own rights, so the player is asked to trust the mod first.
export const CODE_FILE = /\.(js|mjs|py|lua)$/i;
const text = bytes => new TextDecoder().decode(bytes);
// Parses a JSON file from the mod's file map (Map path -> bytes). Undefined when missing; throws a readable error when invalid.
// A leading BOM is removed.
export const readJSON = (files, path) => {
  const b = files.get(path);
  if (!b) return undefined;
  try {
    return JSON.parse(text(b).replace(/^﻿/, ''));
  } catch (e) {
    throw Error(path + ' is not valid JSON: ' + e.message);
  }
};

// Validates mod.json and returns a cleaned copy (text cut to sane lengths, only known fields); throws a message for the player when it is unusable.
// requires: mods that must be on; loadAfter: mods that must load before this one (see loadOrder).
export function checkManifest(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw Error('mod.json is missing or not a JSON object.');
  if (m.format !== undefined && m.format > FORMAT) throw Error('This mod needs a newer version of the game.');
  if (!ID.test(String(m.id || '')))
    throw Error('mod.json needs an "id" of 2-40 lowercase letters, digits, "-" or "_".');
  if (typeof m.name !== 'string' || !m.name.trim()) throw Error('mod.json needs a "name".');
  const clean = {
    format: FORMAT,
    id: m.id,
    name: m.name.trim().slice(0, 60),
    version: String(m.version || '1.0.0').slice(0, 20),
    author: String(m.author || '').slice(0, 60),
    description: String(m.description || '').slice(0, 600),
    game: String(m.game || '').slice(0, 20),
    separateSave: m.separateSave === true,
    requires: [],
    loadAfter: [],
    icon: typeof m.icon === 'string' ? m.icon : ''
  };
  for (const key of ['requires', 'loadAfter'])
    clean[key] = (Array.isArray(m[key]) ? m[key] : []).filter(x => ID.test(String(x))).slice(0, 50);
  // Options the player sets in the Mod Manager (mod-options.js, 2026-12-09).
  const options = cleanOptions(m.options);
  if (options.length) clean.options = options;
  // Updates and patch notes (mod-updates.js, 2026-12-09): "updateUrl" is an https address of the mod's update file;
  // "changelog" is [{version, date, notes: [...]}].
  if (typeof m.updateUrl === 'string' && /^https:\/\/\S{3,500}$/.test(m.updateUrl.trim()))
    clean.updateUrl = m.updateUrl.trim();
  if (Array.isArray(m.changelog))
    clean.changelog = m.changelog
      .filter(e => e && typeof e === 'object' && e.version != null)
      .slice(0, 50)
      .map(e => ({
        version: String(e.version).slice(0, 20),
        date: String(e.date || '').slice(0, 20),
        notes: (Array.isArray(e.notes) ? e.notes : e.notes != null ? [e.notes] : [])
          .map(n => String(n).slice(0, 300))
          .slice(0, 40)
      }));
  return clean;
}

// files: Map(path -> Uint8Array). Returns {manifest, code:[paths], hash, size}.
// The mod's icon (mod.json "icon": a picture in the mod, e.g. "icon.png"), shown on the left of the mod in the Mod
// Manager. Returns a Blob, or null when there is none.
// Picture types the Mod Manager accepts for a mod icon, at most ICON_MAX_BYTES.
const ICON_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
export const ICON_MAX_BYTES = 1048576;
// Blob of the mod's icon picture, or null.
export function modIcon(files, manifest) {
  const path = String(manifest?.icon || '').replace(/^\.?\//, ''),
    type = ICON_TYPES[path.split('.').pop().toLowerCase()],
    bytes = type && files.get(path);
  return bytes && bytes.length <= ICON_MAX_BYTES ? new Blob([bytes], { type }) : null;
}

// Reads a mod's files and returns {manifest, code: [code file paths], hash, size}; throws when mod.json or any .json file is broken.
export async function inspectMod(files) {
  if (!files.has('mod.json'))
    throw Error(
      'This ZIP has no mod.json. Put mod.json next to the other files of the mod (not in a folder of its own) and zip them again.'
    );
  const manifest = checkManifest(readJSON(files, 'mod.json'));
  for (const [path] of files) if (path.endsWith('.json')) readJSON(files, path);
  const code = [...files.keys()].filter(p => CODE_FILE.test(p)).sort();
  const size = [...files.values()].reduce((n, b) => n + b.length, 0);
  return { manifest, code, hash: await modHash(files), size };
}

// bytes to lowercase hex
const hex = buffer => Array.from(new Uint8Array(buffer), n => n.toString(16).padStart(2, '0')).join('');
// SHA-256 over every file path and its SHA-256, sorted by path: changes whenever any file changes. Used to recognise a changed mod.
export async function modHash(files) {
  const rows = [];
  for (const path of [...files.keys()].sort())
    rows.push(path + ':' + hex(await crypto.subtle.digest('SHA-256', files.get(path))));
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rows.join('\n'))));
}

// Order: "loadAfter" first, then the player's order. A missing "requires" mod is reported, not guessed.
// Returns {order: mods sorted so loadAfter mods come first, problems: [text]} for the Mod Manager and the loader.
export function loadOrder(mods) {
  const byId = new Map(mods.map(m => [m.manifest.id, m])),
    done = new Set(),
    out = [],
    problems = [];
  const visit = (m, stack = new Set()) => {
    const id = m.manifest.id;
    if (done.has(id)) return;
    if (stack.has(id)) {
      problems.push(`${m.manifest.name}: its load order loops.`);
      return;
    }
    stack.add(id);
    for (const dep of m.manifest.loadAfter) if (byId.has(dep)) visit(byId.get(dep), stack);
    stack.delete(id);
    done.add(id);
    out.push(m);
  };
  for (const m of mods) visit(m);
  for (const m of out)
    for (const dep of m.manifest.requires)
      if (!byId.has(dep)) problems.push(`${m.manifest.name} needs the mod "${dep}", which is not on.`);
  return { order: out, problems };
}

// ---- The merge rule ----------------------------------------------------------------------------------------------
// A patch is {add, change, remove} (or {replace} for a whole value). Lists of objects are matched on "id" (or the
// key given). Inside "change", an object merges into the old value, a {"+":[...],"-":[...]} edits a list item by
// item, and anything else replaces the old value.
// plain object (not null, not an array)
const plain = v => v && typeof v === 'object' && !Array.isArray(v);
// A value is a patch only if it has one of add/change/remove/replace and no other keys than those, key and the _comment/_guide notes.
const isPatch = p =>
  plain(p) &&
  ['add', 'change', 'remove', 'replace'].some(k => k in p) &&
  Object.keys(p).every(k => ['add', 'change', 'remove', 'replace', 'key', '_comment', '_guide'].includes(k));
const sameId = (a, b) => String(a) === String(b);
// Applies one "change" to an old value: {"+":[],"-":[]} edits a list, an object merges key by key (null deletes a key), anything else replaces.
export function mergeValue(old, change) {
  if (plain(change) && ('+' in change || '-' in change) && Object.keys(change).every(k => k === '+' || k === '-')) {
    const list = Array.isArray(old) ? [...old] : [];
    for (const item of change['-'] || []) {
      const i = list.findIndex(x => JSON.stringify(x) === JSON.stringify(item));
      if (i >= 0) list.splice(i, 1);
    }
    return [...list, ...(change['+'] || [])];
  }
  if (plain(change) && plain(old)) {
    const out = { ...old };
    for (const [k, v] of Object.entries(change)) out[k] = v === null ? undefined : mergeValue(old[k], v);
    for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
    return out;
  }
  return change;
}
// Applies a mod patch ({add, change, remove} or {replace}) to a list (items matched on `key`, default "id") or to an object keyed by id.
// A non-patch value replaces the target; undefined leaves it alone.
export function applyPatch(target, patch, key = 'id') {
  if (!isPatch(patch)) return patch === undefined ? target : patch;
  if ('replace' in patch) return patch.replace;
  key = patch.key || key;
  if (Array.isArray(target)) {
    let list = [...target];
    const index = id => list.findIndex(x => (plain(x) ? sameId(x[key], id) : sameId(x, id)));
    for (const id of patch.remove || []) {
      const i = index(plain(id) ? id[key] : id);
      if (i >= 0) list.splice(i, 1);
    }
    for (const [id, change] of Object.entries(patch.change || {})) {
      const i = index(id);
      if (i >= 0) list[i] = mergeValue(list[i], change);
    }
    for (const item of patch.add || []) {
      const i = plain(item) ? index(item[key]) : -1;
      if (i >= 0) list[i] = item;
      else list.push(item);
    }
    return list;
  }
  const out = plain(target) ? { ...target } : {};
  for (const id of patch.remove || []) delete out[id];
  for (const [id, change] of Object.entries(patch.change || {})) if (id in out) out[id] = mergeValue(out[id], change);
  const added = patch.add;
  if (plain(added)) Object.assign(out, added);
  else if (Array.isArray(added))
    for (const item of added) if (plain(item) && item[key] !== undefined) out[item[key]] = item;
  return out;
}

// What the Mod Manager lists for a mod, from its files alone.
// Results upload (user, 2026-12-08): per-duelist, per-opponent and relic results from modded play stay out of the
// vanilla stats unless every mod only changes looks or words, never a duelist, deck, card, relic, rule or code. Only
// these parts count as that; anything else (or a code file anywhere) makes the mod one that changes play.
// Sleeves, music, opponent lines and Duel Looks (mod-cosmetics.js) change looks and sound only.
const LOOKS_ONLY = /^(cards\/art\/|assets\/|sound\/|textures\/|ui\/|i18n\/|(sleeves|music|lines|looks)\.json$)/,
  NOTES = /\.(md|txt)$/i;
// True when every file of the mod only changes looks or text (see LOOKS_ONLY), so its results may still count in the normal stats.
export function looksOnly(files, manifest) {
  const icon = String(manifest?.icon || '').replace(/^\.?\//, '');
  return [...files.keys()].every(
    p =>
      !CODE_FILE.test(p) &&
      (p === 'mod.json' ||
        p === 'changes.json' ||
        p === icon ||
        (NOTES.test(p) && !p.includes('/')) ||
        LOOKS_ONLY.test(p))
  );
}
// Returns the Mod Manager's list of short phrases ("3 new cards", "1 code file") describing what the mod's files change.
export function describeMod(files) {
  const has = prefix => [...files.keys()].filter(p => p.startsWith(prefix));
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`,
    join = (...parts) => parts.filter(p => !p.startsWith('0 ')).join(', ');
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
  const starters = readJSON(files, 'starter-decks.json');
  if (starters)
    out.push(
      join(
        count((starters.add || []).length, 'new starter deck', 'new starter decks'),
        count(Object.keys(starters.change || {}).length, 'changed starter deck', 'changed starter decks'),
        count((starters.remove || []).length, 'removed starter deck', 'removed starter decks')
      )
    );
  const chars = readJSON(files, 'characters.json');
  if (chars) {
    const loadouts =
      Object.values(chars.loadouts || {}).reduce((n, l) => n + l.length, 0) +
      (chars.add || []).reduce((n, c) => n + (c.loadouts || []).length, 0);
    out.push(
      join(
        count((chars.add || []).length, 'new duelist', 'new duelists'),
        count(Object.keys(chars.change || {}).length, 'changed duelist', 'changed duelists'),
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
  if (bosses) out.push(count(Object.keys(bosses).filter(k => !k.startsWith('_')).length, 'boss rule', 'boss rules'));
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
          .filter(([k, v]) => !k.startsWith('_') && v && typeof v === 'object')
          .reduce((n, [, v]) => n + Object.keys(v).filter(k => !k.startsWith('_')).length, 0),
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
        count(Object.keys(menus.menus || {}).filter(k => !k.startsWith('_')).length, 'menu', 'menus'),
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
          ['screens', 'opponents', 'bosses', 'characters'].reduce((n, k) => n + Object.keys(music[k] || {}).length, 0),
          'music choice',
          'music choices'
        )
      ) || 'music'
    );
  const lines = readJSON(files, 'lines.json');
  if (lines) out.push(count(Object.keys(lines.opponents || {}).length, 'opponent with lines', 'opponents with lines'));
  const looks = readJSON(files, 'looks.json');
  if (looks) out.push(count((looks.add || []).length, 'Duel Look', 'Duel Looks'));
  const art = has('cards/art/');
  if (art.length) out.push(count(art.length, 'card picture', 'card pictures'));
  const data = has('data/').filter(p => p.endsWith('.json'));
  if (data.length) out.push(count(data.length, 'game data file changed', 'game data files changed'));
  const decks = [...has('decks/'), ...has('data/decks/')].filter(p => p.endsWith('.ydk'));
  if (decks.length) out.push(count(decks.length, 'deck', 'decks'));
  const assets = [...has('assets/'), ...has('sound/'), ...has('textures/')];
  if (assets.length) out.push(count(assets.length, 'picture or sound', 'pictures and sounds'));
  const ui = has('ui/');
  if (ui.length) out.push('screen style changes');
  const lang = has('i18n/');
  if (lang.length) out.push(`texts in ${count(lang.length, 'language', 'languages')}`);
  const code = [...files.keys()].filter(p => CODE_FILE.test(p));
  if (code.length) out.push(count(code.length, 'code file', 'code files'));
  return out.filter(Boolean);
}
