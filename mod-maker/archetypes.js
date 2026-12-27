// Archetypes by name (user, Dec 11: "archetypes should work with names only", "it should also work with new archetypes").
// The same rules as the game (android/web/src/mods/mod-merge.js nameHas, archetypeCode, cardSetcodes): a card is in every archetype
// its name says (data/archetypes.json rows [code, name, 1] from tools/archetype_names.py), every one it picks, and the mod's own
// new archetypes, which are names EDOPro does not have; each gets a set code of its own (0xa00 to 0xfff).
import { project } from "./store.js";

// game.archetypes, given at start (app.js): no import of schemas.js, which would load the pages before their data.
// A set code's low 12 bits are its archetype; the high bits mark a sub-archetype (0x1xxx is part of 0x0xxx).
const ARCHETYPE_BITS = 0xfff;
// The mod's own archetypes get codes from 0xa00 to 0xfff (0x600 codes); EDOPro's own end near 0x600.
const FIRST_OWN_CODE = 0xa00;
const OWN_CODE_COUNT = 0x600;
// FNV-1a 32-bit hash: offset basis and prime, so a name always gets the same code.
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
// Highest set code, and how many set codes a card keeps (EDOPro's limit).
const MAX_SET_CODE = 0xffff;
const MAX_CARD_SET_CODES = 4;
let archetypeRows = [];
// The game cards' own set codes, {card ID: [codes]} (game-data.json cardSetcodes): cards in none are left out.
let gameSetcodes = {};
export function setGameSetcodes(setcodes) {
  gameSetcodes = setcodes || {};
}
export const gameCardSetcodes = (id) => gameSetcodes[id] || [];
// Sets the archetype rows [code, name, by-name flag] (data/archetypes.json). Those of the mods this one requires follow
// (deps.js): [code, name, 1, the mod's name, whether that mod gives the code].
export function setArchetypeRows(rows) {
  archetypeRows = rows || [];
}

// A letter or digit in any script (archetype names match only as whole words).
const isWord = (char) => !!char && /[\p{L}\p{N}]/u.test(char);
// True when the card name holds the archetype name as whole words, with the exact capitals.
export function nameHas(cardName, archetype) {
  const name = String(cardName || "");
  if (!archetype) return false;
  for (
    let i = name.indexOf(archetype);
    i >= 0;
    i = name.indexOf(archetype, i + 1)
  )
    if (
      (!isWord(name[i - 1]) || !isWord(archetype[0])) &&
      (!isWord(name[i + archetype.length]) ||
        !isWord(archetype[archetype.length - 1]))
    )
      return true;
  return false;
}
// Lookup tables built from archetypeRows, rebuilt when the rows change.
let cache = null;
function tables() {
  if (cache?.rows === archetypeRows) return cache;
  const rows = archetypeRows,
    codes = new Map(),
    names = new Map(),
    // EDOPro's own: a required mod's code is not reserved in the game, so two mods can clash on one.
    official = rows.filter((row) => !row[3]),
    officialNames = new Map(),
    bases = new Set(official.map(([code]) => code & ARCHETYPE_BITS));
  for (const [code, name] of official)
    if (!officialNames.has(code)) officialNames.set(code, name);
  for (const [code, name] of rows) {
    if (!codes.has(name.toLowerCase())) codes.set(name.toLowerCase(), code);
    if (!names.has(code)) names.set(code, name);
  }
  return (cache = {
    rows,
    codes,
    names,
    officialNames,
    bases,
    byName: rows.filter((row) => row[2]).map(([code, name]) => [code, name]),
  });
}
// True when EDOPro or a required mod has an archetype of this name (any capitals).
export const knownArchetype = (name) =>
  tables().codes.has(String(name).trim().toLowerCase());
// EDOPro's set code for a name it knows; a new name gets a stable code of its own that EDOPro does not use.
export function archetypeCode(name) {
  const lookup = tables(),
    key = String(name).trim().toLowerCase();
  if (lookup.codes.has(key)) return lookup.codes.get(key);
  let hash = FNV_OFFSET_BASIS;
  for (const char of key) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  let code = FIRST_OWN_CODE + (hash % OWN_CODE_COUNT);
  while (lookup.bases.has(code))
    code = FIRST_OWN_CODE + ((code - FIRST_OWN_CODE + 1) % OWN_CODE_COUNT);
  return code;
}
// True for a set code (a number, or text like "0x3b" or "59") rather than a name.
export const isCode = (value) =>
  typeof value === "number" || /^\s*(0x[\da-f]+|\d+)\s*$/i.test(String(value));
const cardsFile = () => project.files["cards/cards.json"] || {};
// The game cards the mod changes, [[card ID, what changes]].
export const allChanges = () => Object.entries(cardsFile().change || {});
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
  if (t.officialNames.has(code))
    return `is EDOPro's "${t.officialNames.get(code)}"`;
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
      const trimmed = String(name ?? "").trim(),
        key = trimmed.toLowerCase();
      if (trimmed && !out.has(key))
        out.set(key, [given.get(key) ?? archetypeCode(trimmed), trimmed]);
    };
  const file = cardsFile();
  for (const entry of Array.isArray(file.archetypes) ? file.archetypes : [])
    add(typeof entry === "string" ? entry : entry?.name);
  for (const card of file.add || [])
    for (const picked of Array.isArray(card?.archetypes) ? card.archetypes : [])
      if (!isCode(picked) && !knownArchetype(picked)) add(picked);
  for (const [, change] of allChanges())
    for (const picked of Array.isArray(change?.archetypes)
      ? change.archetypes
      : [])
      if (!isCode(picked) && !knownArchetype(picked)) add(picked);
  // a card's own subtype is an archetype of its name (mod-merge.js cardSubtype; Discord Dec 19 #54)
  for (const card of file.add || []) {
    const s = String(card?.subtype ?? "")
      .trim()
      .replace(/\s+/g, " ");
    if (
      s &&
      !/^(spirit|union|gemini|tuner|flip|toon)$/i.test(s) &&
      !knownArchetype(s)
    )
      add(s);
  }
  return [...out.values()];
}
// The archetypes of the mods this one requires: [{code, name, mod, given}].
export const requiredArchetypes = () =>
  tables()
    .rows.filter((row) => row[3])
    .map(([code, name, , mod, given]) => ({ code, name, mod, given: !!given }));
// Every custom archetype, this mod's first and then the required mods': [{code, name, mod, given, clash}]. mod: "" for
// this mod's own. given: its set code is a chosen one, not made from the name. clash: the others with the same set code,
// which a duel would count as one archetype.
export function customArchetypes() {
  const given = givenArchetypeCodes(),
    all = [
      ...ownArchetypes().map(([code, name]) => ({
        code,
        name,
        mod: "",
        given: given.has(name.toLowerCase()),
      })),
      ...requiredArchetypes(),
    ];
  return all.map((entry) => ({
    ...entry,
    clash: all
      .filter((other) => other !== entry && other.code === entry.code)
      .map((other) => other.name),
  }));
}
// The set code of an archetype written by name: the mod's own first (with the code it gives), then EDOPro's or name-made.
export function ownArchetypeCode(name, own = ownArchetypes()) {
  const key = String(name ?? "")
    .trim()
    .toLowerCase();
  return (
    own.find(([, n]) => n.toLowerCase() === key)?.[0] ?? archetypeCode(name)
  );
}
// The name of a set code: the mod's own archetype, else EDOPro's (undefined when neither has it).
export function archetypeName(code, own = ownArchetypes()) {
  const mine = own.find((row) => row[0] === Number(code));
  return mine ? mine[1] : tables().names.get(Number(code));
}
// Every archetype a card may pick, [[saved value, name]]: the mod's own first (saved by name), then EDOPro's (by code).
export const allArchetypes = () => [
  ...ownArchetypes().map(([, name]) => [name, name]),
  ...tables().rows.map(([code, name]) => [code, name]),
];
// True when `code` is `base` or one of its sub-archetypes.
const inSet = (base, code) =>
  (code & ARCHETYPE_BITS) === (base & ARCHETYPE_BITS) && (code & base) === base;
// A card's archetypes as the game will see them: [{code, name, how: 'data' | 'picked' | 'name'}], at most 4.
// own: ownArchetypes(), given by callers that read many cards.
export function cardArchetypes(card, own = ownArchetypes()) {
  const list = [];
  for (const setcode of card.data?.setcodes || [])
    list.push({ code: Number(setcode), how: "data" });
  for (const picked of Array.isArray(card.archetypes) ? card.archetypes : [])
    list.push({
      code: isCode(picked) ? Number(picked) : ownArchetypeCode(picked, own),
      how: "picked",
    });
  if (card.archetypes_by_name !== false)
    for (const [code] of [...tables().byName, ...own]
      .filter(([, name]) => nameHas(card.name, name))
      .sort((a, b) => b[1].length - a[1].length))
      list.push({ code, how: "name" });
  const seen = new Set(),
    valid = list.filter(
      (entry) =>
        Number.isInteger(entry.code) &&
        entry.code > 0 &&
        entry.code <= MAX_SET_CODE &&
        !seen.has(entry.code) &&
        seen.add(entry.code),
    );
  // A code that has a sub-archetype of it in the list is left out (the sub-archetype already counts for it).
  const kept = valid.filter(
    (entry) =>
      !valid.some(
        (other) => other.code !== entry.code && inSet(entry.code, other.code),
      ),
  );
  return kept.map((entry) => ({
    ...entry,
    name: archetypeName(entry.code, own) || `0x${entry.code.toString(16)}`,
    dropped: kept.indexOf(entry) >= MAX_CARD_SET_CODES,
  }));
}
// A game card's archetypes with those the mod adds (cards.json "change": {id: {"archetypes": [...]}}), as mod-merge.js
// joinArchetypes: its own come first, one it is in already takes no place, and `left` did not fit in the 4 it keeps.
// {official, joined, left}, each [{code, name}].
export function addedToCard(id, change, own = ownArchetypes()) {
  const named = (code) => ({
      code,
      name: archetypeName(code, own) || `0x${code.toString(16)}`,
    }),
    official = change?.data?.setcodes || gameSetcodes[id] || [],
    codes = official.map(Number),
    joined = [],
    left = [];
  for (const picked of Array.isArray(change?.archetypes)
    ? change.archetypes
    : []) {
    const code = isCode(picked)
      ? parseArchetypeCode(picked)
      : ownArchetypeCode(picked, own);
    if (!code || codes.some((other) => inSet(code, other))) continue;
    if (codes.length < MAX_CARD_SET_CODES) {
      codes.push(code);
      joined.push(named(code));
    } else left.push(named(code));
  }
  return { official: official.map(Number).map(named), joined, left };
}
// The set codes the game gives a card (cardArchetypes without the dropped ones).
export const cardSetcodes = (card) =>
  cardArchetypes(card)
    .filter((entry) => !entry.dropped)
    .map((entry) => entry.code);
// Archetypes a card's name has in other capitals ("Elemental Hero Blaze" for "Elemental HERO"): the game, like EDOPro,
// counts only the exact name, so those cards are not in it (itch.io, Dec 11: an imported "Elemental HERO Ocean" could
// not pick the player's HERO monsters in the GY). Longest first, only names its exact archetypes do not cover.
export function nearArchetypes(card) {
  if (card.archetypes_by_name === false || !card.name) return [];
  const lower = String(card.name).toLowerCase(),
    exact = cardArchetypes(card).map((entry) => entry.name.toLowerCase());
  const out = [];
  for (const [, name] of [...tables().byName, ...ownArchetypes()].sort(
    (a, b) => b[1].length - a[1].length,
  )) {
    const lowerName = name.toLowerCase();
    if (
      !nameHas(lower, lowerName) ||
      nameHas(card.name, name) ||
      exact.some((exactName) => exactName.includes(lowerName)) ||
      out.some((found) => found.toLowerCase().includes(lowerName))
    )
      continue;
    out.push(name);
  }
  return out;
}
// An archetype written in a block's setting: a set code, or a name (EDOPro's or the mod's own).
export function readArchetype(text) {
  const value = String(text ?? "").trim();
  if (!value) return undefined;
  if (isCode(value)) return Number(value);
  const own = ownArchetypes().find(
    (row) => row[1].toLowerCase() === value.replace(/^"|"$/g, "").toLowerCase(),
  );
  if (own) return own[0];
  const name = value.replace(/^"|"$/g, "");
  if (knownArchetype(name)) return archetypeCode(name);
  throw Error(
    `"${name}" is not an archetype yet. Make it one: on a card, Archetypes → New archetype…`,
  );
}
