// Removing a card takes it out of everything (user, Dec 14: "when an imported card is removed make sure that it is
// removed from any pack or deck it is in, and it's also removed from the rarities of packs"). Dragunfire's mod (Discord,
// Dec 14) still had Keeper of Dragon Magic in two packs after the card was removed, so Test & export listed errors, and
// ten removed cards had left their pictures and scripts behind, plus the Lua file of a removed relic.
import { project } from "./store.js";

const SKIP = (p) =>
  p === "mod.json" || p.startsWith("i18n/") || p === "cards/cards.json";
const isId = (v) =>
  (typeof v === "number" && Number.isInteger(v)) ||
  (typeof v === "string" && /^\d+$/.test(v));
const cardFiles = (id) => [
  `cards/scripts/c${id}.lua`,
  `cards/scripts/c${id}.py`,
  ...["jpg", "png"].flatMap((x) => [
    `cards/art/${id}.${x}`,
    `cards/art-source/${id}.${x}`,
  ]),
];

// A name another card still has (the game's or one of the mod's) stays in loadouts and signature cards.
function nameTaken(name, except, game) {
  if (!name) return true;
  return (
    (game?.cards || []).some((c) => c[1] === name) ||
    (project.files["cards/cards.json"]?.add || []).some(
      (c) => Number(c.id) !== Number(except) && c.name === name,
    )
  );
}

// Takes card <id> out of every pack, rarity list, deck, .ydk, CPU hint, weight and loadout; files: also its script and
// pictures. game: the Maker's game data (names the game's cards have). Returns {places, files, undo}.
export function forgetCard(
  id,
  { name = null, files = true, game = null } = {},
) {
  const code = Number(id),
    key = String(code),
    before = new Map(),
    texts = new Map(),
    assets = new Map();
  let places = 0,
    gone = 0;
  const dropName = !!game && name && !nameTaken(name, code, game);
  const walk = (v, path) => {
    if (Array.isArray(v)) {
      if (v.length && v.every(isId)) {
        const n = v.length;
        for (let i = v.length - 1; i >= 0; i--)
          if (Number(v[i]) === code) v.splice(i, 1);
        places += n - v.length;
        return;
      }
      // Starting cards and signature cards are names (characters.json, starter-decks.json).
      if (
        dropName &&
        /^(characters|starter-decks)\.json$/.test(path) &&
        v.length &&
        v.every((x) => typeof x === "string")
      ) {
        const n = v.length;
        for (let i = v.length - 1; i >= 0; i--)
          if (v[i] === name) v.splice(i, 1);
        places += n - v.length;
        return;
      }
      v.forEach((x) => walk(x, path));
      return;
    }
    if (!v || typeof v !== "object") return;
    for (const k of Object.keys(v)) {
      if (k === key) {
        delete v[k];
        places++;
        continue;
      }
      walk(v[k], path);
      // A pack change's "+" / "-" list or a rarity table left empty goes too.
      if (Array.isArray(v[k]) && !v[k].length && (k === "+" || k === "-"))
        delete v[k];
      else if (
        k === "rarities" &&
        v[k] &&
        typeof v[k] === "object" &&
        !Array.isArray(v[k]) &&
        !Object.keys(v[k]).length
      )
        delete v[k];
    }
  };
  for (const [path, data] of Object.entries(project.files)) {
    if (SKIP(path) || !data || typeof data !== "object") continue;
    const was = JSON.stringify(data),
      n = places;
    walk(data, path);
    if (places !== n) before.set(path, JSON.parse(was));
  }
  for (const [path, text] of Object.entries(project.text)) {
    if (!/\.ydk$/i.test(path)) continue;
    const lines = String(text).split(/\r?\n/),
      keep = lines.filter((l) => l.trim() !== key);
    if (keep.length !== lines.length) {
      texts.set(path, text);
      project.text[path] = keep.join("\n");
      places += lines.length - keep.length;
    }
  }
  if (files)
    for (const p of cardFiles(code)) {
      if (project.text[p] != null) {
        texts.set(p, project.text[p]);
        delete project.text[p];
        gone++;
      }
      if (project.assets[p]) {
        assets.set(p, project.assets[p]);
        delete project.assets[p];
        gone++;
      }
    }
  const undo = () => {
    for (const [path, data] of before) project.files[path] = data;
    for (const [path, text] of texts) project.text[path] = text;
    for (const [path, a] of assets) project.assets[path] = a;
  };
  return { places, files: gone, undo };
}

// The leftover files themselves are found by store.js check() (leftovers()); Test & export's button deletes them here.
// Deletes files (leftovers); returns an undo.
export function dropFiles(paths) {
  const texts = new Map(),
    assets = new Map();
  for (const p of paths) {
    if (project.text[p] != null) {
      texts.set(p, project.text[p]);
      delete project.text[p];
    }
    if (project.assets[p]) {
      assets.set(p, project.assets[p]);
      delete project.assets[p];
    }
  }
  return () => {
    for (const [p, t] of texts) project.text[p] = t;
    for (const [p, a] of assets) project.assets[p] = a;
  };
}
