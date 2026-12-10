// flag/Discord Nov 30b (flags 7a51f7ed, da33b5b8): Rivalry of Warlords / Gozen Match make each player keep one Type
// (Attribute) of face-up monster and send the rest to the GY. The CPU used to declare the first Type the engine listed
// (Spellcaster before Dragon, Fiend before Beast-Warrior), keeping Lord of D. over Blue-Eyes and a 1500 Fiend over Vorse
// Raider. Keep the Type/Attribute whose face-up monsters are worth the most instead.
import { OcgRace, OcgAttribute } from './vendor/package/dist/index.js';
const CARD = {
  race: { name: 'Rivalry of Warlords', values: OcgRace, field: 'race' },
  attribute: { name: 'Gozen Match', values: OcgAttribute, field: 'attribute' }
};
// Which Type (kind "race") or Attribute (kind "attribute") the CPU should keep when Rivalry of Warlords / Gozen Match is
// face-up. `available` is the bit mask of choices the engine offers. Returns a bigint bit, or null to let the normal
// CPU choice happen (card not active, or fewer than two choices). Used by duel.js.
export function warlordsKeep(e, p, L, available, kind) {
  const spec = CARD[kind];
  if (!spec) return null;
  // face-up = position bit 1 (face-up attack) or 4 (face-up defense)
  const face = c => c && c.position & 5;
  const active = [0, 1].some(side => e.query(side, L.SZONE).some(c => face(c) && e.name(c.code) === spec.name));
  if (!active) return null;
  const mask = BigInt(available),
    bits = [...new Set(Object.values(spec.values).filter(v => typeof v === 'bigint' && v && v & mask))];
  if (bits.length < 2) return null;
  const own = e.query(p, L.MZONE).filter(face);
  const of = c => {
    const v = c[spec.field] ?? e.data[c.code]?.[spec.field];
    return v == null ? 0n : BigInt(v);
  };
  // a monster is worth its ATK or DEF (DEF only when not in Attack Position) plus a flat 400 so weak monsters still count
  const worth = c => Math.max(0, c.attack ?? 0, c.position & 1 ? 0 : (c.defense ?? 0)) + 400;
  const score = b => own.filter(c => of(c) === b).reduce((n, c) => n + worth(c), 0);
  const best = b => Math.max(0, ...own.filter(c => of(c) === b).map(c => c.attack ?? 0));
  return bits.sort((a, b) => score(b) - score(a) || best(b) - best(a))[0];
}
