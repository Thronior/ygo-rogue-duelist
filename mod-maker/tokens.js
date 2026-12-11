// Tokens for blocks that make one (game-data.json "tokenBlocks", randomizer.TOKEN_BLOCKS in the game): the token picker
// writes the chosen token's code and stats where the block keeps them, so the game summons that token.
// Used by blocks-editor.js (picker), card-studio.js (card text) and store.js (refreshTokens before export).
import { project } from './store.js';
// The game's data (game-data.json, set once by blocks-editor.js through setTokenGame): .tokenBlocks says which effect blocks make a token and under which keys; .tokens lists the game's own tokens.
let game = null;
// Gives this module the game's token data (see game above).
export function setTokenGame(data) {
  game = data;
}
// How block key `key` stores its token: {keys: {code, atk, defense, level, race, attr, name}, filter?, text?}, or null if that block makes no token.
export const tokenSpec = key => game?.tokenBlocks?.[key] || null;
// The mod's own Token cards first, then the game's.
export function tokenList() {
  const own = (project.files['cards/cards.json']?.add || [])
    .filter(c => c.type === 'Token' && c.id)
    .map(c => ({
      id: Number(c.id),
      name: c.name || `Token ${c.id}`,
      race: c.race || '',
      attr: c.attribute || '',
      level: Number(c.level) || 1,
      atk: Number(c.atk) || 0,
      defense: Number(c.defense) || 0,
      mod: true
    }));
  const ids = new Set(own.map(t => t.id));
  return [...own, ...(game?.tokens || []).filter(t => !ids.has(t.id))];
}
// The token (own or game) with this card id, or null.
export const findToken = id => tokenList().find(t => t.id === Number(id)) || null;
// Words that fill {position} in a block's "filter" template.
const POSITION = { attack: ' in face-up Attack Position', defense: ' in Defense Position' };
// Puts token `id` into block `item` (a card effect block {k, ...}); returns false when it is not a token block or token.
export function applyToken(item, id) {
  const spec = tokenSpec(item.k),
    t = findToken(id);
  if (!spec || !t) return false;
  const k = spec.keys;
  item[k.code] = t.id;
  item[k.atk] = t.atk;
  item[k.defense] = t.defense;
  item[k.level] = t.level;
  if (t.race) item[k.race] = t.race;
  else delete item[k.race];
  if (t.attr) item[k.attr] = t.attr;
  else delete item[k.attr];
  if (k.name) item[k.name] = t.name;
  if (spec.filter)
    item.filter = spec.filter.replace(/\{(\w+)\}/g, (all, x) =>
      x === 'position' ? POSITION[item.position] || '' : String(t[x] ?? '')
    );
  return true;
}
// The token a block holds now (its code), if it is one the picker knows.
export function tokenOf(item) {
  const spec = tokenSpec(item.k);
  return spec ? findToken(item[spec.keys.code]) : null;
}
// Keys the picker writes: they are not shown in the block's "extra settings" box while a token is picked.
export function tokenKeys(key) {
  const spec = tokenSpec(key);
  return spec ? [...Object.values(spec.keys), ...(spec.filter ? ['filter'] : [])] : [];
}
// The text of a fixed-token block ("Wicked Token (...)") naming the picked token instead (randomizer._token_text).
export function tokenText(text, item) {
  const spec = tokenSpec(item.k);
  if (!spec?.text || !item.tk || !item.tk_name) return text;
  return text.replace(
    new RegExp(spec.text),
    `"${item.tk_name}" (${item.tk_race || ''}/${item.tk_attr || ''}/Level ${item.tk_level ?? 1}/ATK ${item.tk_atk ?? 0}/DEF ${item.tk_def ?? 0})`
  );
}
// Before export: blocks holding one of the mod's own tokens take its current stats (the card may have changed since).
export function refreshTokens() {
  if (!game) return;
  const own = new Set(
    tokenList()
      .filter(t => t.mod)
      .map(t => t.id)
  );
  const walk = list => {
    for (const b of list || []) {
      const t = tokenOf(b);
      if (t && own.has(t.id)) applyToken(b, t.id);
    }
  };
  for (const c of project.files['cards/cards.json']?.add || [])
    for (const e of c.effects || []) for (const cat of ['conds', 'costs', 'acts', 'limits', 'others']) walk(e[cat]);
  for (const ch of Object.values(project.files['cards/cards.json']?.change || {}))
    for (const e of ch.effects || []) for (const cat of ['conds', 'costs', 'acts', 'limits', 'others']) walk(e[cat]);
}
