// Which cards shine as Ultra Rare and how a pulled card is labelled. Used by pack-opening.js, reward-rarity.js and
// shop-ultra.js (and the tests for mod pack rarities).
import { LIMITS } from './collector-rules.js';
import { championCards } from './champion-cards.js';
// Cards that always show as Ultra Rare: champion cards plus every card the collector rules limit to 1 copy.
export const forcedUltra = new Set([
  ...championCards,
  ...Object.entries(LIMITS)
    .filter(([, n]) => n === 1)
    .map(([id]) => Number(id))
]);
// Same check for one id (a number or a numeric string).
export const isUltra = id => forcedUltra.has(Number(id));
// A pulled card's shine. Mods name a card's rarity (pack "mod_rarity", mod-merge.js; user, Dec 10: "add more rarity
// options to packs"): its name is the label and its tier the look (Secret-type rarities get their own). The game's
// own packs keep their rare_display / super_rare_display / Ultra (champion and limited) cards.
const SECRET = /secret|ghost|starlight|collector|prismatic|quarter century/i,
  ULTRA = /ultra|ultimate|gold|platinum/i,
  SUPER = /super/i;
// Returns { rare, superRare, ultra, secret, label } for card `id` in `pack`. The mod rarity name decides the tier by
// word match (Secret-type words first, then Ultra-type, then Super).
export function shineOf(pack, id) {
  const named = pack?.mod_rarity?.[id];
  if (named) {
    const secret = SECRET.test(named),
      ultra = secret || ULTRA.test(named),
      superRare = !ultra && SUPER.test(named);
    return { rare: true, superRare, ultra, secret, label: String(named).toUpperCase() };
  }
  const superRare = !!pack?.super_rare_display?.includes(id),
    rare = superRare || !!pack?.rare_display?.includes(id),
    ultra = forcedUltra.has(id) && !superRare;
  return {
    rare,
    superRare,
    ultra,
    secret: false,
    label: ultra ? 'ULTRA RARE' : superRare ? 'SUPER RARE' : rare ? 'RARE' : ''
  };
}
