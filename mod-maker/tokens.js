// Tokens for blocks that make one (game-data.json "tokenBlocks", randomizer.TOKEN_BLOCKS in the game): the token picker
// writes the chosen token's code and stats where the block keeps them, so the game summons that token.
// Used by blocks-editor.js (picker), card-studio.js (card text) and store.js (refreshTokens before export).
import { project } from "./store.js";
// The game's data (game-data.json, set once by blocks-editor.js through setTokenGame): .tokenBlocks says which effect blocks make a token and under which keys; .tokens lists the game's own tokens.
let game = null;
// Gives this module the game's token data (see game above).
export function setTokenGame(data) {
  game = data;
}
// How block key `key` stores its token: {keys: {code, atk, defense, level, race, attr, name}, filter?, text?}, or null if that block makes no token.
export const tokenSpec = (key) => game?.tokenBlocks?.[key] || null;
// The mod's own Token cards first, then the game's.
export function tokenList() {
  const own = (project.files["cards/cards.json"]?.add || [])
    .filter((card) => card.type === "Token" && card.id)
    .map((card) => ({
      id: Number(card.id),
      name: card.name || `Token ${card.id}`,
      race: card.race || "",
      attr: card.attribute || "",
      level: Number(card.level) || 1,
      atk: Number(card.atk) || 0,
      defense: Number(card.defense) || 0,
      mod: true,
    }));
  const ids = new Set(own.map((token) => token.id));
  return [
    ...own,
    ...(game?.tokens || []).filter((token) => !ids.has(token.id)),
  ];
}
// The token (own or game) with this card id, or null.
export const findToken = (id) =>
  tokenList().find((token) => token.id === Number(id)) || null;
// Words that fill {position} in a block's "filter" template.
const POSITION = {
  attack: " in face-up Attack Position",
  defense: " in Defense Position",
};
// Puts token `id` into block `item` (a card effect block {k, ...}); returns false when it is not a token block or token.
export function applyToken(item, id) {
  const spec = tokenSpec(item.k),
    token = findToken(id);
  if (!spec || !token) return false;
  const keys = spec.keys;
  item[keys.code] = token.id;
  item[keys.atk] = token.atk;
  item[keys.defense] = token.defense;
  item[keys.level] = token.level;
  if (token.race) item[keys.race] = token.race;
  else delete item[keys.race];
  if (token.attr) item[keys.attr] = token.attr;
  else delete item[keys.attr];
  if (keys.name) item[keys.name] = token.name;
  if (spec.filter)
    item.filter = spec.filter.replace(/\{(\w+)\}/g, (all, field) =>
      field === "position"
        ? POSITION[item.position] || ""
        : String(token[field] ?? ""),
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
  return spec
    ? [...Object.values(spec.keys), ...(spec.filter ? ["filter"] : [])]
    : [];
}
// The text of a fixed-token block ("Wicked Token (...)") naming the picked token instead (randomizer._token_text).
export function tokenText(text, item) {
  const spec = tokenSpec(item.k);
  if (!spec?.text || !item.tk || !item.tk_name) return text;
  return text.replace(
    new RegExp(spec.text),
    `"${item.tk_name}" (${item.tk_race || ""}/${item.tk_attr || ""}/Level ${item.tk_level ?? 1}/ATK ${item.tk_atk ?? 0}/DEF ${item.tk_def ?? 0})`,
  );
}
// Before export: blocks holding one of the mod's own tokens take its current stats (the card may have changed since).
export function refreshTokens() {
  if (!game) return;
  const own = new Set(
    tokenList()
      .filter((token) => token.mod)
      .map((token) => token.id),
  );
  // Refreshes every block in one of an effect's block lists.
  const walk = (list) => {
    for (const block of list || []) {
      const token = tokenOf(block);
      if (token && own.has(token.id)) applyToken(block, token.id);
    }
  };
  for (const card of project.files["cards/cards.json"]?.add || [])
    for (const effect of card.effects || [])
      for (const part of ["conds", "costs", "acts", "limits", "others"])
        walk(effect[part]);
  for (const change of Object.values(
    project.files["cards/cards.json"]?.change || {},
  ))
    for (const effect of change.effects || [])
      for (const part of ["conds", "costs", "acts", "limits", "others"])
        walk(effect[part]);
}
