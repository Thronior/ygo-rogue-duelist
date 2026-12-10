// Mods' music, opponent lines and Duel Looks in the running game (mod-cosmetics.js has the file formats). Everything is
// read once when this module loads (the mods are loaded by then: mod-loader.js awaits them at its top level) and costs
// nothing per frame: a Look is a few CSS variables set when it is chosen, music and voices load only when they play.
import { modFiles, modAssetURL } from './mod-loader.js';
import { musicConfig, opponentLines, linesFor, duelLooks, LOOK_SETTINGS, LOOK_FONTS, rgbOf } from './mod-cosmetics.js';
import { playlists } from './music-config.js';
import { registerDuelLook } from './display-options.js';
import { setCardBack } from './sleeves.js';
import { showSpeechBubble } from './duel-emotes.js';
import { voiceLine, overrideDefeatVoice } from './juice.js';

// Mods that ship the given file (music.json, lines.json, looks.json).
const modsWith = path => modFiles(path).map(e => e.mod);
// URL of a file inside a mod, or the path itself when it is not a mod file.
const asset = path => (path ? modAssetURL(path) || path : '');
// The names a mod may use for an opponent or duelist, tried in order: the index number, the key, the display name.
const refsOf = (c, index) => [index == null ? null : String(index), c?.mod_key, c?.name];
// First entry of `map` that matches one of the refs, or null.
const pick = (map, refs) => {
  for (const ref of refs) if (ref != null && ref !== '' && map[ref]) return map[ref];
  return null;
};

// ---- Music --------------------------------------------------------------------------------------------------------------
const music = musicConfig(modsWith('music.json'));
for (const [screen, ids] of Object.entries(music.screens)) playlists[screen] = ids;
const trackFiles = new Map(music.tracks.map(t => [t.id, t.file]));
// The file of a mod's track (mobile.js track): mods may ship .mp3, .ogg or .wav; the game's tracks are .m4a.
export const modTrackPath = id => trackFiles.get(id) || null;
// A duel's track from music.json: the boss's own track in a boss duel, then the opponent's, then the player's duelist's,
// then the mod's "duel" playlist. null keeps the game's choice (mobile.js screenMusic; the player's own picks come first).
// `boss` says it is a boss duel; `opponent` defaults to content.characters[opponentIndex].
export function modDuelMusic(
  content,
  opponentIndex,
  characterIndex,
  boss,
  opponent = content?.characters?.[opponentIndex]
) {
  const refs = refsOf(opponent, opponentIndex);
  if (boss) {
    const own = pick(music.bosses, refs);
    if (own) return own;
  }
  const own = pick(music.opponents, refs);
  if (own) return own;
  const mine = pick(music.characters, refsOf(content?.characters?.[characterIndex], characterIndex));
  if (mine) return mine;
  return !boss && music.screens.duel ? 'duel' : null;
}

// ---- Opponent lines ------------------------------------------------------------------------------------------------------
const lines = opponentLines(modsWith('lines.json'));
const hasLines = Object.keys(lines).length > 0;
// A random entry of a list, or null when empty.
const one = list => (list?.length ? list[Math.floor(Math.random() * list.length)] : null);
// The mod's lines for this run's opponent, or null when no mod gives lines.
const linesOf = (content, run) =>
  hasLines && run ? linesFor(lines, refsOf(content?.characters?.[run.opponent], run.opponent)) : null;
// A duel starts (mobile.js startDuel, not on a resumed duel): the opponent's taunt beside their portrait, with its voice.
// Boss duels are every third duel (round + 1 divisible by 3). The line shows 0.9 s after the duel starts.
export function modDuelStartLine(content, run) {
  const l = linesOf(content, run);
  if (!l) return;
  const boss = ((run.round || 0) + 1) % 3 === 0,
    line = one(boss && l.boss_start?.length ? l.boss_start : l.start);
  if (!line) return;
  setTimeout(() => {
    if (line.text) showSpeechBubble(line.text, false, 4);
    if (line.voice) voiceLine(line.voice);
  }, 900);
}
// The duel is over (mobile.js completeDuel, before the defeat screen): the opponent's line and picture. Their voice
// plays instead of the game's defeat voice when they win. Resolves once the line has been seen when the player won.
export function modDuelEndLine(content, run, winner) {
  const l = linesOf(content, run);
  if (!l || (winner !== 0 && winner !== 1)) return null;
  const won = winner === 1,
    line = one(won ? l.win : l.lose),
    picture = won ? l.win_picture : l.lose_picture;
  if (!line && !picture) return null;
  if (picture) {
    const img = document.querySelector('.duel .field-character:not(.own)');
    if (img) img.src = asset(picture);
  }
  if (line?.text) showSpeechBubble(line.text, false, 3);
  if (line?.voice) {
    if (won) overrideDefeatVoice(line.voice);
    else voiceLine(line.voice);
  }
  return won ? null : new Promise(resolve => setTimeout(resolve, 1600));
}

// ---- Duel Looks ----------------------------------------------------------------------------------------------------------
// camelCase setting key to kebab-case for CSS names.
const kebab = key => key.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
// Look settings that restyle through a generated stylesheet rule rather than a plain CSS variable.
const RULES = LOOK_SETTINGS.filter(s => s.rule && s.kind !== 'picture');
let styled = false;
// One stylesheet, written from LOOK_SETTINGS only: each rule reads a variable the chosen Look sets, and only while that
// Look sets it (data-look-<setting> on <html>), so a Look changes only what it names.
function installRules() {
  if (styled) return;
  styled = true;
  const css = RULES.map(s => {
    const k = kebab(s.key);
    return `${s.rule[0]
      .split(',')
      .map(sel => `:root:root[data-look-${k}] ${sel.trim()}`)
      .join(',')}{${s.rule[1]}:var(--look-${k})!important}`;
  }).join('\n');
  const style = document.createElement('style');
  style.dataset.modLooks = '';
  style.textContent = css;
  document.head.append(style);
}
// A Look's settings with its background picture folded into the duel background and its font name resolved.
function lookValues(look) {
  const values = { ...look.settings };
  // The background picture goes under the duel background's colour or gradient (a tint), in the same rule.
  if (values.duelPicture) {
    const tint = values.duelBackground,
      url = `url("${asset(values.duelPicture)}") center/cover no-repeat`;
    values.duelBackground = tint
      ? `${/gradient\(/.test(tint) ? tint : `linear-gradient(${tint},${tint})`},${url}`
      : url;
    delete values.duelPicture;
  }
  if (values.font) values.font = LOOK_FONTS[values.font] || '';
  return values;
}
// Object the Duel Look picker (display-options.js registerDuelLook) calls: apply() sets the Look's CSS variables on <html>,
// remove() undoes exactly what apply() set.
function lookControl(look) {
  const html = () => document.documentElement,
    props = [],
    attrs = [];
  return {
    base: look.base,
    preview: look.preview ? asset(look.preview) : '',
    apply() {
      const root = html(),
        values = lookValues(look);
      for (const s of LOOK_SETTINGS) {
        const v = values[s.key];
        if (!v) continue;
        if (s.special === 'cardBack') {
          setCardBack(asset(v));
          continue;
        }
        if (s.var) {
          root.style.setProperty(s.var, v);
          props.push(s.var);
          if (s.var === '--ui-accent') {
            const rgb = rgbOf(v);
            if (rgb) {
              root.style.setProperty('--ui-accent-rgb', rgb);
              props.push('--ui-accent-rgb');
            }
          }
          continue;
        }
        if (s.rule) {
          installRules();
          const k = kebab(s.key);
          root.style.setProperty(`--look-${k}`, v);
          props.push(`--look-${k}`);
          root.setAttribute(`data-look-${k}`, '');
          attrs.push(`data-look-${k}`);
        }
      }
    },
    remove() {
      const root = html();
      for (const p of props.splice(0)) root.style.removeProperty(p);
      for (const a of attrs.splice(0)) root.removeAttribute(a);
      setCardBack(null);
    }
  };
}
// Look names are shown as text, so characters that could form markup are dropped.
const plainName = text => String(text).replace(/[<>&"']/g, '');
for (const look of duelLooks(modsWith('looks.json')))
  registerDuelLook(look.id, plainName(look.name), lookControl(look));
