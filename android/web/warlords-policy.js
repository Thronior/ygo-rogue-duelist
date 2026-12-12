// flag/Discord Nov 30b (flags 7a51f7ed, da33b5b8): Rivalry of Warlords / Gozen Match make each player keep one Type
// (Attribute) of face-up monster and send the rest to the GY. The CPU used to declare the first Type the engine listed
// (Spellcaster before Dragon, Fiend before Beast-Warrior), keeping Lord of D. over Blue-Eyes and a 1500 Fiend over Vorse
// Raider. Keep the Type/Attribute whose face-up monsters are worth the most instead.
import { OcgRace, OcgAttribute } from './vendor/package/dist/index.js';
const CARD = {
  race: { name: 'Rivalry of Warlords', values: OcgRace, field: 'race' },
  attribute: { name: 'Gozen Match', values: OcgAttribute, field: 'attribute' }
};
const FACE_UP = 5; // position bit 1 (face-up attack) or 4 (face-up defense)
const POSITION_ATTACK = 1; // position bit for face-up Attack Position
const WORTH_BONUS = 400; // flat bonus so weak monsters still count
// Which Type (kind "race") or Attribute (kind "attribute") the CPU should keep when Rivalry of Warlords / Gozen Match is
// face-up. `available` is the bit mask of choices the engine offers. Returns a bigint bit, or null to let the normal
// CPU choice happen (card not active, or fewer than two choices). Used by duel.js.
export function warlordsKeep(duel, player, locations, available, kind) {
  const spec = CARD[kind];
  if (!spec) return null;
  const face = card => card && card.position & FACE_UP;
  const active = [0, 1].some(side =>
    duel.query(side, locations.SZONE).some(card => face(card) && duel.name(card.code) === spec.name)
  );
  if (!active) return null;
  const mask = BigInt(available),
    bits = [...new Set(Object.values(spec.values).filter(value => typeof value === 'bigint' && value && value & mask))];
  if (bits.length < 2) return null;
  const own = duel.query(player, locations.MZONE).filter(face);
  const of = card => {
    const value = card[spec.field] ?? duel.data[card.code]?.[spec.field];
    return value == null ? 0n : BigInt(value);
  };
  // a monster is worth its ATK or DEF (DEF only when not in Attack Position) plus a flat bonus
  const worth = card =>
    Math.max(0, card.attack ?? 0, card.position & POSITION_ATTACK ? 0 : (card.defense ?? 0)) + WORTH_BONUS;
  const score = bit => own.filter(card => of(card) === bit).reduce((total, card) => total + worth(card), 0);
  const best = bit => Math.max(0, ...own.filter(card => of(card) === bit).map(card => card.attack ?? 0));
  return bits.sort((a, b) => score(b) - score(a) || best(b) - best(a))[0];
}
