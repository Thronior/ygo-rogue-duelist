import { LIMITS } from "../collector/collector-rules.js";
import { championCards } from "../generated/champion-cards.js";
export const forcedUltra = new Set([
  ...championCards,
  ...Object.entries(LIMITS)
    .filter(([, n]) => n === 1)
    .map(([id]) => Number(id)),
]);
export const isUltra = (id) => forcedUltra.has(Number(id));
// A pulled card's shine. Mods name a card's rarity (pack "mod_rarity", mod-merge.js; user, Dec 10: "add more rarity
// options to packs"): its name is the label and its tier the look (Secret-type rarities get their own). The game's
// own packs keep their rare_display / super_rare_display / Ultra (champion and limited) cards.
const SECRET = /secret|ghost|starlight|collector|prismatic|quarter century/i,
  ULTRA = /ultra|ultimate|gold|platinum/i,
  SUPER = /super/i;
export function shineOf(pack, id) {
  const named = pack?.mod_rarity?.[id];
  if (named) {
    const secret = SECRET.test(named),
      ultra = secret || ULTRA.test(named),
      superRare = !ultra && SUPER.test(named);
    return {
      rare: true,
      superRare,
      ultra,
      secret,
      label: String(named).toUpperCase(),
    };
  }
  const superRare = !!pack?.super_rare_display?.includes(id),
    rare = superRare || !!pack?.rare_display?.includes(id),
    ultra = forcedUltra.has(id) && !superRare;
  return {
    rare,
    superRare,
    ultra,
    secret: false,
    label: ultra ? "ULTRA RARE" : superRare ? "SUPER RARE" : rare ? "RARE" : "",
  };
}
