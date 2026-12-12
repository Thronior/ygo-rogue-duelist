// Cosmetic mod files (user 2026-12-09, Mod Maker batch 2, group A), all code-free:
//   sleeves.json  {"add": [{"id", "name", "image", "text", "rule", "tier"}], "change": {"<id>": {...}}, "remove": ["<id>"]}
//   music.json    {"tracks": [{"id", "title", "file"}], "screens": {"title": [ids]...}, "opponents": {"<ref>": id},
//                  "bosses": {"<ref>": id}, "characters": {"<ref>": id}}
//   lines.json    {"opponents": {"<ref>": {"start" | "boss_start" | "win" | "lose": [{"text", "voice"}],
//                  "win_picture", "lose_picture"}}}
//   looks.json    {"add": [{"id", "name", "base", "preview", "settings": {"<setting>": value}}]}
// <ref> is an opponent or duelist: the game's id, a mod duelist's key, or the name. Pure functions over the loader's mod
// objects ({id, manifest, files}): mod-merge.js, mod-cosmetics-ui.js, tools/tests and the Mod Maker data export use them.
// This is the Mod Maker's copy of the game's android/web/mod-cosmetics.js; keep the two in step. In the Maker it is
// imported by pages/cosmetics.js (to check and preview what an author types). Every function collects readable
// messages in `problems` instead of throwing, so one bad entry never stops the rest.
import { readJSON, applyPatch } from './mod-format.js';

// A plain object (not null, not an array)
const isPlainObject = value => value && typeof value === 'object' && !Array.isArray(value);
// Text trimmed and cut to max characters.
const cutText = (value, max) =>
  String(value ?? '')
    .trim()
    .slice(0, max);
// A mod file path without a leading "./" or "/".
const withoutLeadingSlash = path =>
  String(path || '')
    .trim()
    .replace(/^\.?\//, '');
// [{mod, data}] for each mod that has the JSON file `path`; a file that is not valid JSON is reported in problems.
export const entriesOf = (mods, path, problems = []) =>
  mods
    .map(mod => {
      try {
        const data = readJSON(mod.files, path);
        return data === undefined ? null : { mod, data };
      } catch (error) {
        problems.push(`${mod.manifest.name}: ${error.message}`);
        return null;
      }
    })
    .filter(Boolean);
// A picture or sound named by a mod: a file of the mod, or one of the game's files (any path under assets/).
const AUDIO_FILE = /\.(m4a|mp3|ogg|wav)$/i,
  IMAGE_FILE = /\.(png|jpe?g|webp|gif)$/i;
// Checks that `path` is a picture or sound under assets/ (or sound/) with no ".."; returns the cleaned path, or ''
// (and reports a problem) when it is not. `what` names the entry in the message.
function assetPath(mod, path, kind, problems, what) {
  const cleaned = withoutLeadingSlash(path);
  if (!cleaned) return '';
  if (
    !/^(assets|sound)\//.test(cleaned) ||
    cleaned.includes('..') ||
    !(kind === 'audio' ? AUDIO_FILE : IMAGE_FILE).test(cleaned)
  ) {
    problems.push(
      `${mod.manifest.name}: ${what}: "${path}" is not a ${kind === 'audio' ? 'sound (.m4a, .mp3, .ogg, .wav)' : 'picture (.png, .jpg, .webp, .gif)'} under assets/.`
    );
    return '';
  }
  return cleaned;
}

// ---- Card sleeves (sleeves.json) --------------------------------------------------------------------------------------
// Rule kinds sleeve_progress.py reads (data/card-sleeves.json) and the parameters each one needs. "mod" (a counter of a
// mod, profile "mod:<key>"), "achievement" (any achievement done, by id) and "profile" (a number the game keeps) were
// added for mods: every unlock condition is also an achievement (user 2026-12-09).
export const SLEEVE_RULES = {
  default: [],
  lifetime: ['key', 'min'],
  lifetime_all: ['keys'],
  win: ['key'],
  duel: ['key', 'min'],
  win_control: ['cards'],
  streak: ['min'],
  duelists: ['min'],
  duelists_level: ['level', 'min'],
  run: ['key'],
  mark: ['key'],
  level6_all: [],
  mod: ['key', 'min'],
  achievement: ['id'],
  profile: ['key', 'min']
};
// Sleeve tiers (the colour of the sleeve's frame); a sleeve may have none.
export const SLEEVE_TIERS = ['bronze', 'silver', 'gold', 'rainbow'];
// A card sleeve id: sleeves.js and storage.py keep a setting of digits as a duelist sleeve, so it needs a letter.
const SLEEVE_ID = /^(?=[a-z0-9-]*[a-z])[a-z0-9-]{1,64}$/;
// {"metric": "mod:wins_in_storm", "target": 3} (the achievements.json way) is the same as {"kind": "mod", ...}.
// Cleans a sleeve's unlock rule: the kind must be in SLEEVE_RULES and carry its parameters; returns null when not.
export function sleeveRule(raw) {
  if (!isPlainObject(raw)) return null;
  if (raw.metric !== undefined && raw.kind === undefined) {
    const metric = String(raw.metric),
      target = Math.max(1, Number(raw.target) || 1);
    // Cut off the prefix: "mod:" is 4 characters, "achievement:" 12.
    if (metric.startsWith('mod:')) return { kind: 'mod', key: metric.slice(4), min: target };
    if (metric.startsWith('achievement:')) return { kind: 'achievement', id: metric.slice(12) };
    return { kind: 'profile', key: metric, min: target };
  }
  const kind = String(raw.kind || ''),
    required = SLEEVE_RULES[kind];
  if (!required) return null;
  for (const key of required) if (raw[key] === undefined || raw[key] === '') return null;
  const rule = { ...raw, kind };
  for (const key of ['min', 'level'])
    if (key in rule) {
      rule[key] = Number(rule[key]);
      if (!Number.isFinite(rule[key])) return null;
    }
  if (kind === 'win_control' && (!Array.isArray(rule.cards) || !rule.cards.length)) return null;
  if (kind === 'lifetime_all' && (!isPlainObject(rule.keys) || !Object.keys(rule.keys).length)) return null;
  for (const key of ['key', 'id']) if (key in rule) rule[key] = String(rule[key]);
  return rule;
}
// Default description of a sleeve with no "text" of its own.
export function sleeveText(rule) {
  if (rule.kind === 'default') return 'Unlocked from the start.';
  if (rule.kind === 'mod') return `Reach ${rule.min} ${rule.key.replace(/_/g, ' ')}.`;
  if (rule.kind === 'achievement') return `Complete the achievement "${rule.id}".`;
  return 'Unlock this sleeve.';
}
// One mod's sleeves.json as a patch of data/card-sleeves.json's list (full rows, as sleeve_progress.py reads them).
export function sleevePatch(mod, data, problems = []) {
  const name = mod.manifest.name,
    patch = { add: [], change: {}, remove: [] };
  // Cleans one sleeve entry (fields of sleeves.json) into the game's row shape: name->art, text, tier, image, rule.
  // Returns null when its rule is unusable. `where` is the sleeve id, for messages. (`old` is not used.)
  const row = (raw, where, old = {}) => {
    const out = {};
    if ('name' in raw || 'art' in raw) out.art = cutText(raw.name ?? raw.art, 60);
    if ('text' in raw) out.text = cutText(raw.text, 160);
    if ('tier' in raw) {
      if (raw.tier && !SLEEVE_TIERS.includes(raw.tier))
        problems.push(`${name}: sleeve ${where}: tier "${raw.tier}" is not ${SLEEVE_TIERS.join(', ')}.`);
      else if (raw.tier) out.tier = raw.tier;
      else out.tier = null;
    }
    if ('image' in raw) {
      const imagePath = assetPath(mod, raw.image, 'image', problems, `sleeve ${where}`);
      if (imagePath) {
        if (!mod.files.has(imagePath))
          problems.push(`${name}: sleeve ${where}: the picture ${imagePath} is not in the mod.`);
        out.image = imagePath;
      }
    }
    if ('rule' in raw) {
      const rule = sleeveRule(raw.rule);
      if (!rule) {
        problems.push(
          `${name}: sleeve ${where} has an unknown or incomplete unlock rule (kinds: ${Object.keys(SLEEVE_RULES).join(', ')}).`
        );
        return null;
      }
      out.rule = rule;
    }
    return out;
  };
  for (const raw of Array.isArray(data.add) ? data.add : []) {
    if (!isPlainObject(raw) || !SLEEVE_ID.test(String(raw.id || ''))) {
      problems.push(
        `${name}: a new sleeve needs an "id" of lowercase letters, digits and "-" (got ${JSON.stringify(raw?.id)}).`
      );
      continue;
    }
    const out = row({ rule: { kind: 'default' }, ...raw }, raw.id);
    if (!out) continue;
    // Without its own picture the sleeve uses assets/sleeves/cards/<id>.jpg, which the mod must ship.
    const image = out.image || `assets/sleeves/cards/${raw.id}.jpg`;
    if (!out.image && !mod.files.has(image))
      problems.push(`${name}: sleeve ${raw.id} has no picture (give "image" or add ${image}).`);
    patch.add.push({
      id: raw.id,
      art: out.art || raw.id,
      text: out.text || sleeveText(out.rule),
      rule: out.rule,
      ...(out.tier ? { tier: out.tier } : {}),
      ...(out.image ? { image: out.image } : {}),
      mod: name
    });
  }
  for (const [id, raw] of Object.entries(isPlainObject(data.change) ? data.change : {})) {
    if (!isPlainObject(raw)) continue;
    const out = row(raw, id);
    if (out) patch.change[id] = out;
  }
  patch.remove = (Array.isArray(data.remove) ? data.remove : []).map(String);
  return patch;
}
// data/card-sleeves.json in campaign-files.json (sleeve_progress.py reads it when it is imported).
// Applies the mods' sleeves.json to the game's sleeve list (the "sleeves" key of the data file).
export function patchSleeveFile(files, mods, problems = []) {
  const path = 'data/card-sleeves.json';
  if (!(path in files)) return files;
  const list = entriesOf(mods, 'sleeves.json', problems);
  if (!list.length) return files;
  const value = JSON.parse(files[path]);
  for (const { mod, data } of list) {
    const patch = sleevePatch(mod, data, problems);
    value.sleeves = applyPatch(value.sleeves, patch);
  }
  files[path] = JSON.stringify(value);
  return files;
}
// content.cardSleeves (the picker and the duel's backs read id, art, text, tier and image).
export function patchSleeveContent(content, mods) {
  const list = entriesOf(mods, 'sleeves.json');
  if (!list.length) return content;
  // The fields the game's sleeve list keeps.
  const pick = sleeve =>
    Object.fromEntries(
      ['id', 'art', 'text', 'tier', 'image'].filter(key => sleeve[key] != null).map(key => [key, sleeve[key]])
    );
  for (const { mod, data } of list) {
    const { add, change, remove } = sleevePatch(mod, data, []);
    content.cardSleeves = applyPatch(content.cardSleeves || [], {
      add: add.map(pick),
      change: Object.fromEntries(
        Object.entries(change).map(([id, sleeveChange]) => {
          const { rule, ...rest } = sleeveChange;
          return [id, rest];
        })
      ),
      remove
    });
    for (const sleeve of content.cardSleeves)
      for (const key of Object.keys(sleeve)) if (sleeve[key] == null) delete sleeve[key];
  }
  return content;
}

// ---- Music (music.json) -------------------------------------------------------------------------------------------------
// The playlists a mod can set (music-config.js playlists): what plays on each screen.
export const MUSIC_SCREENS = {
  title: 'Title screen',
  characters: 'Duelist select',
  draft: 'Draft and route map',
  shop: 'Shop',
  duel: 'Duels (when no other track is set)',
  boss: 'Boss route and cursed shop',
  victory: 'Run won',
  defeat: 'Run lost',
  champion: 'World Champion encore and Tag PvP',
  packs: 'Opening packs'
};
// A track id: storage.py keeps only letters, digits and "-" (up to 40) in the players' music picks.
export const TRACK_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Merges every mod's music.json into {tracks, screens, opponents, bosses, characters}. A later mod's track with the
// same id replaces an earlier one. Track files default to assets/music/<id>.(m4a|mp3|ogg|wav) in the mod.
export function musicConfig(mods, problems = []) {
  const out = { tracks: [], screens: {}, opponents: {}, bosses: {}, characters: {} };
  for (const { mod, data } of entriesOf(mods, 'music.json', problems)) {
    const name = mod.manifest.name;
    for (const raw of Array.isArray(data.tracks) ? data.tracks : []) {
      const id = String(raw?.id || '');
      if (!TRACK_ID.test(id)) {
        problems.push(
          `${name}: a track needs an "id" of lowercase letters, digits and "-" (got ${JSON.stringify(raw?.id)}).`
        );
        continue;
      }
      let file = raw.file ? assetPath(mod, raw.file, 'audio', problems, `track ${id}`) : '';
      if (!file)
        file =
          ['m4a', 'mp3', 'ogg', 'wav']
            .map(extension => `assets/music/${id}.${extension}`)
            .find(path => mod.files.has(path)) || '';
      if (!file || !mod.files.has(file)) {
        problems.push(`${name}: track ${id} has no sound in the mod (give "file" or add assets/music/${id}.mp3).`);
        continue;
      }
      const track = { id, title: cutText(raw.title || id, 80), game: cutText(raw.game || name, 80), file };
      const i = out.tracks.findIndex(existing => existing.id === id);
      if (i >= 0) out.tracks[i] = track;
      else out.tracks.push(track);
    }
    for (const [screen, list] of Object.entries(isPlainObject(data.screens) ? data.screens : {})) {
      if (!(screen in MUSIC_SCREENS)) {
        problems.push(`${name}: music for "${screen}": screens are ${Object.keys(MUSIC_SCREENS).join(', ')}.`);
        continue;
      }
      const ids = (Array.isArray(list) ? list : [list]).map(String).filter(id => TRACK_ID.test(id));
      if (ids.length) out.screens[screen] = ids;
    }
    for (const key of ['opponents', 'bosses', 'characters'])
      for (const [ref, id] of Object.entries(isPlainObject(data[key]) ? data[key] : {}))
        if (TRACK_ID.test(String(id))) out[key][String(ref)] = String(id);
  }
  return out;
}
// content.soundtrack (the music pickers and the Gallery) with the mods' tracks; a track the game has is not repeated.
export function patchMusicContent(content, mods, problems = []) {
  const { tracks, screens, opponents, bosses, characters } = musicConfig(mods, problems);
  const list = content.soundtrack || [],
    known = new Set(list.map(track => track.id));
  for (const track of tracks)
    if (!known.has(track.id)) {
      list.push({ id: track.id, title: track.title, game: track.game });
      known.add(track.id);
    }
  content.soundtrack = list;
  const unknown = [
    ...Object.values(screens).flat(),
    ...Object.values(opponents),
    ...Object.values(bosses),
    ...Object.values(characters)
  ].filter(id => !known.has(id));
  for (const id of new Set(unknown))
    problems.push(`music.json names the track "${id}", which neither the game nor a mod has.`);
  return content;
}

// ---- Opponent lines (lines.json) ----------------------------------------------------------------------------------------
// The moments an opponent can speak at: the keys of an opponent in lines.json; the values describe each to authors.
export const LINE_MOMENTS = {
  start: 'When a duel against them starts',
  boss_start: 'When a boss duel against them starts (instead of start)',
  win: 'When they win the duel',
  lose: 'When they lose the duel'
};
// Merges every mod's lines.json into {<ref>: {start, boss_start, win, lose: [{text, voice}], win_picture,
// lose_picture}}. A line is a text (up to 80 characters) and/or a voice sound; a bare string means text only.
export function opponentLines(mods, problems = []) {
  const out = {};
  for (const { mod, data } of entriesOf(mods, 'lines.json', problems)) {
    const name = mod.manifest.name;
    for (const [ref, raw] of Object.entries(isPlainObject(data.opponents) ? data.opponents : {})) {
      if (!isPlainObject(raw)) continue;
      const entry = (out[ref] = { ...(out[ref] || {}) });
      for (const moment of Object.keys(LINE_MOMENTS)) {
        if (!(moment in raw)) continue;
        entry[moment] = (Array.isArray(raw[moment]) ? raw[moment] : [raw[moment]])
          .map(line => (typeof line === 'string' ? { text: line } : line))
          .filter(isPlainObject)
          .map(line => {
            const text = cutText(line.text, 80),
              voice = line.voice ? assetPath(mod, line.voice, 'audio', problems, `line for ${ref}`) : '';
            if (voice && !mod.files.has(voice) && !/^assets\/sfx\//.test(voice))
              problems.push(`${name}: the voice ${voice} for ${ref} is not in the mod.`);
            return text || voice ? { text, voice } : null;
          })
          .filter(Boolean);
      }
      for (const key of ['win_picture', 'lose_picture'])
        if (key in raw) {
          const picture = assetPath(mod, raw[key], 'image', problems, `${key} of ${ref}`);
          if (picture) entry[key] = picture;
          else delete entry[key];
        }
    }
  }
  return out;
}
// The lines of an opponent: refs are tried as id, mod key, then name.
export function linesFor(lines, refs) {
  for (const ref of refs) if (ref != null && ref !== '' && lines[String(ref)]) return lines[String(ref)];
  return null;
}

// ---- Duel Looks (looks.json) --------------------------------------------------------------------------------------------
// The game's Looks a mod Look starts from (display-options.js DUEL_THEMES).
export const BASE_LOOKS = [
  ['', 'Default'],
  ['duel-disk', 'Duel Disk'],
  ['shadow-realm', 'Shadow Realm'],
  ['clean-tournament', 'Clean Tournament'],
  ['millennium-stone', 'Millennium Stone'],
  ['kaiba-hologram', 'Kaiba Hologram'],
  ['pixel-art', 'Pixel Art']
];
// Every setting a Look can have. "var": a CSS variable the game's Looks set on :root; "rule": [elements, property] the
// value is put on (mod-cosmetics-ui.js writes these rules once, from this list, never from mod text). Kinds: colour (a
// colour), paint (a colour or a gradient), length (px or %), font (one of LOOK_FONTS), picture (a picture of the mod).
// tools/export_mod_maker_data.py reads this list as JSON: keep it strict JSON between the markers.
export const LOOK_SETTINGS = /*json*/ [
  {
    'key': 'accent',
    'label': 'Accent (highlights, selected cards, titles)',
    'group': 'Colours',
    'kind': 'colour',
    'var': '--ui-accent'
  },
  {
    'key': 'active',
    'label': 'Chosen tab and pressed items',
    'group': 'Colours',
    'kind': 'colour',
    'var': '--ui-active'
  },
  { 'key': 'phaseReady', 'label': 'Phase you can go to', 'group': 'Colours', 'kind': 'colour', 'var': '--phase-ready' },
  {
    'key': 'completionStart',
    'label': 'Completion bar (start)',
    'group': 'Colours',
    'kind': 'colour',
    'var': '--completion-a'
  },
  {
    'key': 'completionEnd',
    'label': 'Completion bar (end)',
    'group': 'Colours',
    'kind': 'colour',
    'var': '--completion-b'
  },
  {
    'key': 'completionText',
    'label': 'Completion bar text',
    'group': 'Colours',
    'kind': 'colour',
    'var': '--completion-text'
  },
  {
    'key': 'buttonBackground',
    'label': 'Button background',
    'group': 'Buttons (not on the Default base)',
    'kind': 'paint',
    'var': '--btn-bg'
  },
  {
    'key': 'buttonBorder',
    'label': 'Button border',
    'group': 'Buttons (not on the Default base)',
    'kind': 'colour',
    'var': '--btn-line'
  },
  {
    'key': 'buttonText',
    'label': 'Button text',
    'group': 'Buttons (not on the Default base)',
    'kind': 'colour',
    'var': '--btn-text'
  },
  {
    'key': 'buttonRadius',
    'label': 'Button corner rounding',
    'group': 'Buttons (not on the Default base)',
    'kind': 'length',
    'var': '--btn-radius'
  },
  {
    'key': 'buttonActiveBackground',
    'label': 'Chosen button background',
    'group': 'Buttons (not on the Default base)',
    'kind': 'paint',
    'var': '--btn-active-bg'
  },
  {
    'key': 'buttonActiveBorder',
    'label': 'Chosen button border',
    'group': 'Buttons (not on the Default base)',
    'kind': 'colour',
    'var': '--btn-active-line'
  },
  {
    'key': 'buttonActiveText',
    'label': 'Chosen button text',
    'group': 'Buttons (not on the Default base)',
    'kind': 'colour',
    'var': '--btn-active-text'
  },
  {
    'key': 'primaryButtonBackground',
    'label': 'Main button background (Start, Confirm)',
    'group': 'Buttons (not on the Default base)',
    'kind': 'paint',
    'var': '--btn-primary-bg'
  },
  {
    'key': 'primaryButtonText',
    'label': 'Main button text',
    'group': 'Buttons (not on the Default base)',
    'kind': 'colour',
    'var': '--btn-primary-text'
  },
  {
    'key': 'duelBackground',
    'label': 'Duel background (colour, or the tint over the picture)',
    'group': 'Duel field',
    'kind': 'paint',
    'rule': ['.duel', 'background']
  },
  {
    'key': 'duelPicture',
    'label': 'Duel background picture',
    'group': 'Duel field',
    'kind': 'picture',
    'rule': ['.duel', 'background']
  },
  { 'key': 'textColour', 'label': 'Duel text', 'group': 'Duel field', 'kind': 'colour', 'rule': ['.duel', 'color'] },
  { 'key': 'font', 'label': 'Duel font', 'group': 'Duel field', 'kind': 'font', 'rule': ['.duel', 'font-family'] },
  {
    'key': 'zoneBackground',
    'label': 'Card zones',
    'group': 'Duel field',
    'kind': 'paint',
    'rule': ['.duel .zone', 'background']
  },
  {
    'key': 'zoneBorder',
    'label': 'Card zone border',
    'group': 'Duel field',
    'kind': 'colour',
    'rule': ['.duel .zone', 'border-color']
  },
  {
    'key': 'zoneRadius',
    'label': 'Card zone corner rounding',
    'group': 'Duel field',
    'kind': 'length',
    'rule': ['.duel .zone', 'border-radius']
  },
  {
    'key': 'statBackground',
    'label': 'ATK/DEF strip under monsters',
    'group': 'Duel field',
    'kind': 'paint',
    'rule': ['.duel .zone .power', 'background']
  },
  {
    'key': 'statText',
    'label': 'ATK/DEF text',
    'group': 'Duel field',
    'kind': 'colour',
    'rule': ['.duel .zone .power', 'color']
  },
  {
    'key': 'phaseBackground',
    'label': 'Phase buttons',
    'group': 'Duel field',
    'kind': 'paint',
    'rule': ['.duel .phases button', 'background']
  },
  {
    'key': 'phaseText',
    'label': 'Phase button text',
    'group': 'Duel field',
    'kind': 'colour',
    'rule': ['.duel .phases button', 'color']
  },
  {
    'key': 'phaseActiveBackground',
    'label': 'Current phase',
    'group': 'Duel field',
    'kind': 'paint',
    'rule': ['.duel .phases button.active', 'background']
  },
  {
    'key': 'phaseActiveText',
    'label': 'Current phase text',
    'group': 'Duel field',
    'kind': 'colour',
    'rule': ['.duel .phases button.active', 'color']
  },
  {
    'key': 'cardBack',
    'label': 'Card back (cards without a sleeve)',
    'group': 'Duel field',
    'kind': 'picture',
    'special': 'cardBack'
  },
  {
    'key': 'lpBarBackground',
    'label': 'Life Points bar',
    'group': 'Life Points',
    'kind': 'paint',
    'rule': ['.duel .lpbar', 'background']
  },
  {
    'key': 'lifeBackground',
    'label': 'Behind the Life Points',
    'group': 'Life Points',
    'kind': 'paint',
    'rule': ['.duel .life,.duel .life.enemy', 'background']
  },
  {
    'key': 'lifeMeter',
    'label': 'Your Life Points meter',
    'group': 'Life Points',
    'kind': 'paint',
    'rule': ['.duel .life .life-meter', 'background']
  },
  {
    'key': 'enemyLifeMeter',
    'label': "Opponent's Life Points meter",
    'group': 'Life Points',
    'kind': 'paint',
    'rule': ['.duel .life.enemy .life-meter', 'background']
  },
  {
    'key': 'lifeText',
    'label': 'Life Points numbers',
    'group': 'Life Points',
    'kind': 'colour',
    'rule': ['.duel .life strong', 'color']
  },
  {
    'key': 'turnBackground',
    'label': 'Turn counter',
    'group': 'Life Points',
    'kind': 'paint',
    'rule': ['.duel .turn', 'background']
  },
  {
    'key': 'turnText',
    'label': 'Turn counter text',
    'group': 'Life Points',
    'kind': 'colour',
    'rule': ['.duel .turn', 'color']
  },
  {
    'key': 'panelBackground',
    'label': 'Card panel (left)',
    'group': 'Card panel',
    'kind': 'paint',
    'rule': ['.duel .inspection', 'background']
  },
  {
    'key': 'panelBorder',
    'label': 'Card panel border',
    'group': 'Card panel',
    'kind': 'colour',
    'rule': ['.duel .inspection', 'border-right-color']
  },
  {
    'key': 'panelTitle',
    'label': 'Card name in the panel',
    'group': 'Card panel',
    'kind': 'colour',
    'rule': ['.duel .inspection h3', 'color']
  },
  {
    'key': 'panelText',
    'label': 'Card text in the panel',
    'group': 'Card panel',
    'kind': 'colour',
    'rule': ['.duel .inspection .card-text', 'color']
  },
  {
    'key': 'selectTint',
    'label': 'Tint over the background',
    'group': 'Duelist select (not on the Default base)',
    'kind': 'paint',
    'var': '--cs-tint'
  },
  {
    'key': 'selectPanel',
    'label': 'Panels',
    'group': 'Duelist select (not on the Default base)',
    'kind': 'paint',
    'var': '--cs-panel-bg'
  },
  {
    'key': 'selectPanelBorder',
    'label': 'Panel border',
    'group': 'Duelist select (not on the Default base)',
    'kind': 'colour',
    'var': '--cs-panel-line'
  },
  {
    'key': 'selectTileBorder',
    'label': 'Duelist tile border',
    'group': 'Duelist select (not on the Default base)',
    'kind': 'colour',
    'var': '--cs-tile-line'
  },
  {
    'key': 'selectChosenBorder',
    'label': 'Chosen duelist border',
    'group': 'Duelist select (not on the Default base)',
    'kind': 'colour',
    'var': '--cs-sel-line'
  },
  {
    'key': 'selectName',
    'label': 'Duelist names',
    'group': 'Duelist select (not on the Default base)',
    'kind': 'colour',
    'var': '--cs-name-color'
  },
  {
    'key': 'selectTitle',
    'label': 'Titles',
    'group': 'Duelist select (not on the Default base)',
    'kind': 'colour',
    'var': '--cs-title-color'
  },
  {
    'key': 'selectAccent',
    'label': 'Accent',
    'group': 'Duelist select (not on the Default base)',
    'kind': 'colour',
    'var': '--cs-accent'
  },
  {
    'key': 'selectText',
    'label': 'Text',
    'group': 'Duelist select (not on the Default base)',
    'kind': 'colour',
    'var': '--cs-text'
  }
]; /*end*/
// Font choices for a Look: the key is what looks.json stores; the value is the CSS font-family it stands for.
export const LOOK_FONTS = {
  default: '',
  serif: 'Georgia,"Times New Roman",serif',
  sans: '"Segoe UI",Arial,sans-serif',
  mono: 'Consolas,"Courier New",monospace',
  card: '"YGO Card Name",Georgia,serif',
  display: '"YGO Display",Arial,sans-serif',
  pixel: '"YGO Pixel",monospace'
};
// Pieces of a colour check: NUMBER is a CSS number, COLOUR accepts hex, rgb()/hsl() or a plain colour word only.
const NUMBER = '-?(?:\\d{1,4}(?:\\.\\d+)?|\\.\\d+)';
const COLOUR = new RegExp(
  `^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgba?|hsla?)\\(\\s*${NUMBER}(?:deg|%)?(?:\\s*[, ]\\s*${NUMBER}%?){2}(?:\\s*[,/]\\s*${NUMBER}%?)?\\s*\\)|[a-z]{3,24})$`,
  'i'
);
// A gradient: colours, numbers, %, deg, "to right", "circle at 50% 50%"... and no url(), quotes, ";" or braces.
const GRADIENT = /^(?:repeating-)?(?:linear|radial|conic)-gradient\((?:[#a-z0-9.,%\s/-]|\((?:[a-z0-9.,%\s/-])*\))*\)$/i;
// A length: 0 or a number with px, %, em or rem.
const LENGTH = /^(?:0|\d{1,3}(?:\.\d+)?(?:px|%|em|rem))$/;
// Longest Look setting value, and most layers in a "paint" value.
const MAX_LOOK_VALUE_LENGTH = 300;
const MAX_PAINT_LAYERS = 4;
// Checks one Look setting value for its `kind` (see LOOK_SETTINGS) and returns it, or null when it is not allowed.
// Strict on purpose: the values are written into CSS, so no url(), expressions or script text may pass.
export function lookValue(kind, value) {
  const text = String(value ?? '').trim();
  if (!text || text.length > MAX_LOOK_VALUE_LENGTH) return null;
  if (kind === 'colour')
    return COLOUR.test(text) && !/^(?:url|expression|inherit|initial|unset|revert)$/i.test(text) ? text : null;
  // Layers like the game's own Looks: gradients and a colour, separated by commas outside brackets.
  if (kind === 'paint') {
    if (/url|expression|javascript/i.test(text)) return null;
    const layers = [];
    let depth = 0,
      start = 0;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')') depth--;
      else if (text[i] === ',' && !depth) {
        layers.push(text.slice(start, i).trim());
        start = i + 1;
      }
      if (depth < 0) return null;
    }
    layers.push(text.slice(start).trim());
    return layers.length <= MAX_PAINT_LAYERS && layers.every(layer => COLOUR.test(layer) || GRADIENT.test(layer))
      ? text
      : null;
  }
  if (kind === 'length') return LENGTH.test(text) ? text : null;
  if (kind === 'font') return text in LOOK_FONTS ? text : null;
  if (kind === 'picture')
    return /^assets\/[\w ./-]+\.(png|jpe?g|webp|gif)$/i.test(text) && !text.includes('..') ? text : null;
  return null;
}
// "#rrggbb" / "#rgb" / "rgb(r, g, b)" -> "r,g,b" for --ui-accent-rgb, else null.
export function rgbOf(colour) {
  let match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(colour);
  if (match) {
    let hex = match[1];
    if (hex.length <= 4) hex = [...hex].map(digit => digit + digit).join('');
    return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',');
  }
  match = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/i.exec(colour);
  return match ? [match[1], match[2], match[3]].join(',') : null;
}
// A Look id: 2-40 lowercase letters, digits and "-".
const LOOK_ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
// A mod Look's id in settings.duelTheme: "mod:<mod id>:<look id>" (storage.py accepts this shape).
export const modLookId = (mod, id) => `mod:${mod}:${id}`;
// Merges every mod's looks.json into [{id: "mod:<mod>:<look>", name, base, preview, settings, mod}]. Unknown settings
// and invalid values are dropped with a problem message.
export function duelLooks(mods, problems = []) {
  const out = [],
    byKey = new Map(LOOK_SETTINGS.map(setting => [setting.key, setting]));
  for (const { mod, data } of entriesOf(mods, 'looks.json', problems)) {
    const name = mod.manifest.name;
    for (const raw of Array.isArray(data.add) ? data.add : []) {
      if (!isPlainObject(raw) || !LOOK_ID.test(String(raw.id || ''))) {
        problems.push(
          `${name}: a Duel Look needs an "id" of 2-40 lowercase letters, digits and "-" (got ${JSON.stringify(raw?.id)}).`
        );
        continue;
      }
      const base = String(raw.base || '');
      if (!BASE_LOOKS.some(([id]) => id === base)) {
        problems.push(
          `${name}: Duel Look ${raw.id}: "base" must be one of ${BASE_LOOKS.map(([id]) => id || '""').join(', ')}.`
        );
        continue;
      }
      const settings = {};
      for (const [key, value] of Object.entries(isPlainObject(raw.settings) ? raw.settings : {})) {
        const spec = byKey.get(key);
        if (!spec) {
          problems.push(`${name}: Duel Look ${raw.id}: unknown setting "${key}".`);
          continue;
        }
        const checked = lookValue(spec.kind, value);
        if (checked === null) {
          problems.push(
            `${name}: Duel Look ${raw.id}: "${value}" is not a ${spec.kind === 'paint' ? 'colour or gradient' : spec.kind} for ${key}.`
          );
          continue;
        }
        if (spec.kind === 'picture' && !mod.files.has(checked)) {
          problems.push(`${name}: Duel Look ${raw.id}: the picture ${checked} is not in the mod.`);
          continue;
        }
        settings[key] = checked;
      }
      const preview = raw.preview ? lookValue('picture', withoutLeadingSlash(raw.preview)) : null;
      if (raw.preview && (!preview || !mod.files.has(preview)))
        problems.push(`${name}: Duel Look ${raw.id}: the preview picture ${raw.preview} is not in the mod.`);
      out.push({
        id: modLookId(mod.id, raw.id),
        name: cutText(raw.name || raw.id, 30),
        base,
        preview: preview && mod.files.has(preview) ? preview : '',
        settings,
        mod: mod.id
      });
    }
  }
  return out;
}

// content.json with the mods' sleeves and tracks; lines and Looks are checked here so their problems are shown once.
export function patchCosmeticsContent(content, mods, problems = []) {
  patchSleeveContent(content, mods);
  patchMusicContent(content, mods, problems);
  opponentLines(mods, problems);
  duelLooks(mods, problems);
  return content;
}
