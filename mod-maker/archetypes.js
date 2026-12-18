// Archetypes by name (user, Dec 11: "archetypes should work with names only", "it should also work with new archetypes").
// The same rules as the game (android/web/src/mods/mod-merge.js nameHas, archetypeCode, cardSetcodes): a card is in every archetype
// its name says (data/archetypes.json rows [code, name, 1] from tools/archetype_names.py), every one it picks, and the mod's own
// new archetypes, which are names EDOPro does not have; each gets a set code of its own (0xa00 to 0xfff).
import { project } from "./store.js";

// game.archetypes, given at start (app.js): no import of schemas.js, which would load the pages before their data.
let ROWS = [];
export function setArchetypeRows(rows) {
  ROWS = rows || [];
}

const isWord = (ch) => !!ch && /[\p{L}\p{N}]/u.test(ch);
export function nameHas(cardName, arch) {
  const name = String(cardName || "");
  if (!arch) return false;
  for (let i = name.indexOf(arch); i >= 0; i = name.indexOf(arch, i + 1))
    if (
      (!isWord(name[i - 1]) || !isWord(arch[0])) &&
      (!isWord(name[i + arch.length]) || !isWord(arch[arch.length - 1]))
    )
      return true;
  return false;
}
let cache = null;
function tables() {
  if (cache?.rows === ROWS) return cache;
  const rows = ROWS,
    codes = new Map(),
    names = new Map(),
    bases = new Set(rows.map(([code]) => code & 0xfff));
  for (const [code, name] of rows) {
    if (!codes.has(name.toLowerCase())) codes.set(name.toLowerCase(), code);
    if (!names.has(code)) names.set(code, name);
  }
  return (cache = {
    rows,
    codes,
    names,
    bases,
    byName: rows.filter((r) => r[2]).map(([code, name]) => [code, name]),
  });
}
export const knownArchetype = (name) =>
  tables().codes.has(String(name).trim().toLowerCase());
export function archetypeCode(name) {
  const t = tables(),
    key = String(name).trim().toLowerCase();
  if (t.codes.has(key)) return t.codes.get(key);
  let h = 0x811c9dc5;
  for (const ch of key) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  let code = 0xa00 + (h % 0x600);
  while (t.bases.has(code)) code = 0xa00 + ((code - 0xa00 + 1) % 0x600);
  return code;
}
const isCode = (a) =>
  typeof a === "number" || /^\s*(0x[\da-f]+|\d+)\s*$/i.test(String(a));
const cardsFile = () => project.files["cards/cards.json"] || {};
// A set code the mod gives one of its own archetypes ("archetypes": [{"name": "Crew Member", "code": "0xa42"}], user Dec 14:
// name-made codes could clash once several mods are loaded). The game's rules (mod-merge.js parseArchetypeCode and
// archetypeCodeProblem): 1 to 0xffff, not an EDOPro archetype's code nor a bare EDOPro base (0x103b, a new sub-archetype
// of "Red-Eyes", is fine).
export function parseArchetypeCode(value) {
  const text = String(value ?? "").trim(),
    n =
      typeof value === "number"
        ? value
        : /^0x[\da-f]+$/i.test(text)
          ? parseInt(text, 16)
          : /^\d+$/.test(text)
            ? Number(text)
            : NaN;
  return Number.isInteger(n) && n > 0 && n <= 0xffff ? n : null;
}
export function archetypeCodeProblem(code) {
  const t = tables();
  if (t.names.has(code)) return `is EDOPro's "${t.names.get(code)}"`;
  if (!(code & 0xf000) && t.bases.has(code))
    return "is an EDOPro archetype's code";
  return "";
}
// The codes the mod gives, by lower-case name (only valid ones, as the game takes them).
export function givenArchetypeCodes() {
  const out = new Map();
  for (const entry of Array.isArray(cardsFile().archetypes)
    ? cardsFile().archetypes
    : []) {
    if (!entry || typeof entry !== "object") continue;
    const key = String(entry.name ?? "")
        .trim()
        .toLowerCase(),
      code = parseArchetypeCode(entry.code);
    if (
      key &&
      !knownArchetype(key) &&
      code !== null &&
      !archetypeCodeProblem(code) &&
      !out.has(key)
    )
      out.set(key, code);
  }
  return out;
}
// The mod's own archetypes, [[code, name]]: cards/cards.json "archetypes" (names, or {name, code}) and names its cards
// pick that EDOPro lacks. A name the mod gives a code has that code; the rest their name-made one.
export function ownArchetypes() {
  const given = givenArchetypeCodes(),
    out = new Map(),
    add = (name) => {
      const n = String(name ?? "").trim(),
        key = n.toLowerCase();
      if (n && !out.has(key))
        out.set(key, [given.get(key) ?? archetypeCode(n), n]);
    };
  const file = cardsFile();
  for (const entry of Array.isArray(file.archetypes) ? file.archetypes : [])
    add(typeof entry === "string" ? entry : entry?.name);
  for (const card of file.add || [])
    for (const a of Array.isArray(card?.archetypes) ? card.archetypes : [])
      if (!isCode(a) && !knownArchetype(a)) add(a);
  return [...out.values()];
}
// The set code of an archetype written by name: the mod's own first (with the code it gives), then EDOPro's or name-made.
export function ownArchetypeCode(name) {
  const key = String(name ?? "")
    .trim()
    .toLowerCase();
  return (
    ownArchetypes().find(([, n]) => n.toLowerCase() === key)?.[0] ??
    archetypeCode(name)
  );
}
export function archetypeName(code) {
  const own = ownArchetypes().find((r) => r[0] === Number(code));
  return own ? own[1] : tables().names.get(Number(code));
}
// Every archetype a card may pick, [[saved value, name]]: the mod's own first (saved by name), then EDOPro's (by code).
export const allArchetypes = () => [
  ...ownArchetypes().map(([, name]) => [name, name]),
  ...tables().rows.map(([code, name]) => [code, name]),
];
const inSet = (base, code) =>
  (code & 0xfff) === (base & 0xfff) && (code & base) === base;
// A card's archetypes as the game will see them: [{code, name, how: 'data' | 'picked' | 'name'}], at most 4.
export function cardArchetypes(card) {
  const list = [],
    own = ownArchetypes();
  for (const c of card.data?.setcodes || [])
    list.push({ code: Number(c), how: "data" });
  for (const a of Array.isArray(card.archetypes) ? card.archetypes : [])
    list.push({
      code: isCode(a) ? Number(a) : ownArchetypeCode(a),
      how: "picked",
    });
  if (card.archetypes_by_name !== false)
    for (const [code] of [...tables().byName, ...own]
      .filter(([, name]) => nameHas(card.name, name))
      .sort((a, b) => b[1].length - a[1].length))
      list.push({ code, how: "name" });
  const seen = new Set(),
    valid = list.filter(
      (x) =>
        Number.isInteger(x.code) &&
        x.code > 0 &&
        x.code <= 0xffff &&
        !seen.has(x.code) &&
        seen.add(x.code),
    );
  const kept = valid.filter(
    (x) => !valid.some((o) => o.code !== x.code && inSet(x.code, o.code)),
  );
  return kept.map((x) => ({
    ...x,
    name: archetypeName(x.code) || `0x${x.code.toString(16)}`,
    dropped: kept.indexOf(x) >= 4,
  }));
}
export const cardSetcodes = (card) =>
  cardArchetypes(card)
    .filter((x) => !x.dropped)
    .map((x) => x.code);
// Archetypes a card's name has in other capitals ("Elemental Hero Blaze" for "Elemental HERO"): the game, like EDOPro,
// counts only the exact name, so those cards are not in it (itch.io, Dec 11: an imported "Elemental HERO Ocean" could
// not pick the player's HERO monsters in the GY). Longest first, only names its exact archetypes do not cover.
export function nearArchetypes(card) {
  if (card.archetypes_by_name === false || !card.name) return [];
  const lower = String(card.name).toLowerCase(),
    exact = cardArchetypes(card).map((x) => x.name.toLowerCase());
  const out = [];
  for (const [, name] of [...tables().byName, ...ownArchetypes()].sort(
    (a, b) => b[1].length - a[1].length,
  )) {
    const l = name.toLowerCase();
    if (
      !nameHas(lower, l) ||
      nameHas(card.name, name) ||
      exact.some((x) => x.includes(l)) ||
      out.some((x) => x.toLowerCase().includes(l))
    )
      continue;
    out.push(name);
  }
  return out;
}
// An archetype written in a block's setting: a set code, or a name (EDOPro's or the mod's own).
export function readArchetype(text) {
  const t = String(text ?? "").trim();
  if (!t) return undefined;
  if (isCode(t)) return Number(t);
  const own = ownArchetypes().find(
    (r) => r[1].toLowerCase() === t.replace(/^"|"$/g, "").toLowerCase(),
  );
  if (own) return own[0];
  const name = t.replace(/^"|"$/g, "");
  if (knownArchetype(name)) return archetypeCode(name);
  throw Error(
    `"${name}" is not an archetype yet. Make it one: on a card, Archetypes → New archetype…`,
  );
}
