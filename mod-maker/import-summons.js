// How imported custom cards get summoned (Pending input item 69, Dec 27): a Fusion Monster's Fusion Materials and a
// Ritual Spell's Ritual Monster are read from the cards' own texts on import, instead of being left for the maker to set
// by hand in the card's summon box. Only cards the game builds itself need them: a card with a Lua script of its own,
// or a real card running its official script, summons the way its script says (mod-merge.js builtFromBlocks).
// The stored shapes are the summon box's (card-studio.js MATERIAL_KINDS): materials [{k, v}], ritual_for (a card ID).
import { RACES, ATTRIBUTES } from "./schemas.js";

// "2 Level 4 or lower monsters" -> 2 and "Level 4 or lower monster".
const COUNTED = /^(\d+)\s+(.+?)s?$/;
// A part of the material line that names no card, by its words, as the stored material kind.
const WORDED = [
  [/^Level 4 or lower monster$/i, () => ({ k: "low" })],
  [/^Level 5 or higher monster$/i, () => ({ k: "high" })],
  [/^Effect Monster$/i, () => ({ k: "effect" })],
  [/^Normal Monster$/i, () => ({ k: "normal" })],
  [/^"(.+)" monster$/, (match) => ({ k: "arch", v: match[1] })],
];

// One part of a material line ('"Dark Magician"', '2 Dragon monsters') as materials, or null when it cannot be read.
function readPart(part, findCard) {
  const named = /^"(.+)"$/.exec(part);
  if (named) {
    const card = findCard(named[1]);
    return card ? [{ k: "code", v: Number(card.id) }] : null;
  }
  const counted = COUNTED.exec(part);
  const count = counted ? Number(counted[1]) : 1,
    what = counted ? counted[2] : part;
  let material = null;
  for (const [pattern, make] of WORDED) {
    const match = pattern.exec(what);
    if (match) material = make(match);
  }
  const kind = /^(.+) monster$/.exec(what)?.[1];
  if (!material && RACES.includes(kind)) material = { k: "race", v: kind };
  if (!material && ATTRIBUTES.includes(kind)) material = { k: "attr", v: kind };
  return material
    ? Array.from({ length: count }, () => ({ ...material }))
    : null;
}

// The Fusion Materials of a card's first text line ('"Elemental HERO Avian" + "Elemental HERO Burstinatrix"'), or null
// when a part names no known card or kind (it is then left for the summon box).
export function readMaterials(desc, findCard) {
  const line = String(desc || "")
    .split("\n")[0]
    .trim();
  const parts = line.split(/\s+\+\s+/);
  if (parts.length < 2 && !COUNTED.test(line)) return null;
  const materials = [];
  for (const part of parts) {
    const read = readPart(part.trim(), findCard);
    if (!read) return null;
    materials.push(...read);
  }
  return materials.length >= 2 ? materials : null;
}

// The Ritual Monster a Ritual Spell is for: the first card in quotes in its text that is a Ritual Monster, else a
// Ritual Monster whose own text names the Spell ('You can Ritual Summon this card with "Black Luster Ritual"').
export function ritualMonsterFor(spell, findCard, ritualMonsters) {
  for (const [, name] of String(spell.desc || "").matchAll(/"([^"]+)"/g)) {
    const card = findCard(name);
    if (card && isRitualMonster(card)) return Number(card.id);
  }
  const naming = ritualMonsters.find((monster) =>
    String(monster.desc || "").includes(`"${spell.name}"`),
  );
  return naming ? Number(naming.id) : null;
}

const isRitualMonster = (card) =>
  /Ritual/.test(card.type || "") && card.type !== "Spell Card";
const isRitualSpell = (card) =>
  card.type === "Spell Card" && card.race === "Ritual";

// Gives the imported cards that the game builds (needsSummon) their Fusion Materials and Ritual Spells' monsters.
// findCard(name): a card of the mod, the game or EDOPro by its exact name. Returns the cards left to set by hand, as
// sentences for the import's message.
export function fillSummons(cards, needsSummon, findCard) {
  const left = [],
    ritualMonsters = cards.filter(isRitualMonster);
  for (const card of cards.filter(needsSummon)) {
    if (/Fusion/.test(card.type || "") && !card.materials?.length) {
      const materials = readMaterials(card.desc, findCard);
      if (materials) card.materials = materials;
      else
        left.push(
          `${card.name}: set its Fusion Materials in the card (its text names none the Maker knows)`,
        );
    } else if (isRitualSpell(card) && !card.ritual_for) {
      const monster = ritualMonsterFor(card, findCard, ritualMonsters);
      if (monster) card.ritual_for = monster;
      else
        left.push(
          `${card.name}: pick its Ritual Monster in the card (its text names none the Maker knows)`,
        );
    }
  }
  return left;
}
