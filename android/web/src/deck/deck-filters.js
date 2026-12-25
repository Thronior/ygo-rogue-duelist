// Deck builder rework (user, 2026-12-15): the filters the new top row adds to the card search (card-search.js keeps them
// in searches[key] beside the text, Type, Attribute, Level and effect filters).
//   frame    the card's frame colour: Normal, Effect, Ritual, Fusion... Monster, Spell, Trap ("monster" is every monster)
//   subtype  the line under it: Flip, Toon, Spirit, Union, and each Spell and Trap kind
//   letter   the first letter of the card's name ("#" for a digit or a symbol)
// Pure functions over the type bits and the name, so the editors, the tests and the deck sim share them.
import { localCardText } from "../core/i18n.js";
const MON = 1,
  SPELL = 2,
  TRAP = 4,
  NORMAL = 0x10,
  EFFECT = 0x20,
  FUSION = 0x40,
  RITUAL = 0x80,
  SPIRIT = 0x200,
  UNION = 0x400,
  GEMINI = 0x800,
  TUNER = 0x1000,
  SYNCHRO = 0x2000,
  TOKEN = 0x4000,
  QUICK = 0x10000,
  CONT = 0x20000,
  EQUIP = 0x40000,
  FIELD = 0x80000,
  COUNTER = 0x100000,
  FLIP = 0x200000,
  TOON = 0x400000,
  XYZ = 0x800000,
  LINK = 0x4000000,
  EXTRA = FUSION | SYNCHRO | XYZ | LINK;
const has = (t, whole, none = 0) => (t & whole) === whole && !(t & none);
// [id, label, test(type bits), optional]: optional frames are offered only when a card shown has them (mods add them).
export const CARD_FRAMES = [
  ["monster", "Monster", (t) => has(t, MON, TOKEN)],
  [
    "normal",
    "Normal Monster",
    (t) => has(t, MON | NORMAL, TOKEN | EXTRA | RITUAL),
  ],
  [
    "effect",
    "Effect Monster",
    (t) => has(t, MON | EFFECT, EXTRA | RITUAL | TOKEN),
  ],
  ["ritual", "Ritual Monster", (t) => has(t, MON | RITUAL)],
  ["fusion", "Fusion Monster", (t) => has(t, MON | FUSION)],
  ["synchro", "Synchro Monster", (t) => has(t, MON | SYNCHRO), true],
  ["xyz", "Xyz Monster", (t) => has(t, MON | XYZ), true],
  ["link", "Link Monster", (t) => has(t, MON | LINK), true],
  ["spell", "Spell Card", (t) => has(t, SPELL)],
  ["trap", "Trap Card", (t) => has(t, TRAP)],
];
// [id, label, test, group, optional]. group picks the colour of its tile: monster, spell or trap.
export const CARD_SUBTYPES = [
  ["flip", "Flip", (t) => has(t, MON | FLIP), "monster"],
  ["toon", "Toon", (t) => has(t, MON | TOON), "monster"],
  ["spirit", "Spirit", (t) => has(t, MON | SPIRIT), "monster"],
  ["union", "Union", (t) => has(t, MON | UNION), "monster"],
  ["gemini", "Gemini Monster", (t) => has(t, MON | GEMINI), "monster", true],
  ["tuner", "Tuner", (t) => has(t, MON | TUNER), "monster", true],
  [
    "normal-spell",
    "Normal Spell",
    (t) => has(t, SPELL, QUICK | CONT | EQUIP | FIELD | RITUAL),
    "spell",
  ],
  ["quick-play", "Quick-Play Spell", (t) => has(t, SPELL | QUICK), "spell"],
  [
    "continuous-spell",
    "Continuous Spell",
    (t) => has(t, SPELL | CONT),
    "spell",
  ],
  ["equip", "Equip Spell", (t) => has(t, SPELL | EQUIP), "spell"],
  ["field", "Field Spell", (t) => has(t, SPELL | FIELD), "spell"],
  ["ritual-spell", "Ritual Spell", (t) => has(t, SPELL | RITUAL), "spell"],
  ["normal-trap", "Normal Trap", (t) => has(t, TRAP, CONT | COUNTER), "trap"],
  ["continuous-trap", "Continuous Trap", (t) => has(t, TRAP | CONT), "trap"],
  ["counter", "Counter Trap", (t) => has(t, TRAP | COUNTER), "trap"],
];
const FRAME_TESTS = new Map(CARD_FRAMES.map(([id, , test]) => [id, test])),
  SUBTYPE_TESTS = new Map(CARD_SUBTYPES.map(([id, , test]) => [id, test]));
const typeOf = (c) => c?.data?.type | 0;
export const isCardFrame = (c, frame) => !!FRAME_TESTS.get(frame)?.(typeOf(c));
export const isCardSubtype = (c, subtype) =>
  !!SUBTYPE_TESTS.get(subtype)?.(typeOf(c));
// The frames and subtypes to offer for these cards: every standard one, plus the optional ones a card here has.
const offered = (list, cards, at) =>
  list.filter((row) => !row[at] || cards.some((c) => row[2](typeOf(c))));
export const frameChoices = (cards) => offered(CARD_FRAMES, cards || [], 3);
export const subtypeChoices = (cards) => offered(CARD_SUBTYPES, cards || [], 4);
// A–Z, then "#" for names that start with a digit or a symbol ("7 Completed", "4-Starred Ladybug of Doom").
export const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"];
// The initial of a name: its first letter or digit, accents folded ("Élan" is E), quotes and brackets skipped.
export function nameInitial(name) {
  const s = String(name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  for (const ch of s) {
    const up = ch.toUpperCase();
    if (up >= "A" && up <= "Z") return up;
    if (/[\p{L}\p{N}]/u.test(ch)) return "#";
  }
  return "#";
}
// A card matches its English name's initial and, in another language, its translated name's too.
export function hasInitial(c, letter) {
  if (nameInitial(c?.name) === letter) return true;
  const local = localCardText(c)?.name;
  return !!local && nameInitial(local) === letter;
}
// Several values per filter row (user, 2026-12-25: "Tap to select, tap again to deselect. Tap none to reset"): a row holds
// a list, and a card passes it when it matches any value in it. Older states and card links hold one string; this reads
// either as a list, so "Dragon" and ["Dragon"] filter the same.
export const filterValues = (value) =>
  Array.isArray(value) ? value.filter(Boolean) : value ? [value] : [];
// The row's value when exactly one is picked ("" otherwise): the Extra Deck view opens for the Fusion frame alone.
export const soleFilter = (value) => {
  const list = filterValues(value);
  return list.length === 1 ? list[0] : "";
};
// True when the row is unset or the card passes one of its values.
export const passesAny = (value, test) => {
  const list = filterValues(value);
  return !list.length || list.some(test);
};
// s is one search (searches[key]); unset filters match every card. Rows combine with AND, values in a row with OR.
export function matchesDeckFilters(c, s) {
  if (!passesAny(s.frame, (frame) => isCardFrame(c, frame))) return false;
  if (!passesAny(s.subtype, (subtype) => isCardSubtype(c, subtype)))
    return false;
  if (!passesAny(s.letter, (letter) => hasInitial(c, letter))) return false;
  return true;
}
export const deckFilterCount = (s) =>
  s
    ? ["frame", "subtype", "letter"].filter(
        (row) => filterValues(s[row]).length,
      ).length
    : 0;
