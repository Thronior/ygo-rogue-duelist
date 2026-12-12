// Decides which deck cards show as ultra / rare / common on reward screens (imported by reward-slots.js).
import { isUltra } from './ultra-rarity.js';

// Card scores: each tier outweighs everything below it (attack tops out near 5000, level 12 adds 1200).
const ULTRA_POOL_SCORE = 1000000;
const PRINTED_ULTRA_SCORE = 100000;
const PRINTED_RARE_SCORE = 10000;
const LEVEL_SCORE = 100; // per level
const ULTRA_SHARE = 8; // 1 in 8 of the deck's copies show as ultra
const RARE_SHARE = 4; // 1 in 4 show as rare
// Classify deck copies, never roll rewards. Identical cards keep the same tier.
// Returns Map(card id -> "ultra" | "rare" | "common"). About 1/8 of the deck's copies become ultra and 1/4 rare:
// cards are scored (ultra pool, printed Ultra/Rare/Super rarity, attack, level), then a small knapsack picks the
// highest-scoring set of cards whose copy count is closest to the target. Deterministic: no random rolls.
export function deckRewardRarities(source, card = () => null) {
  const counts = new Map();
  for (const id of source || []) counts.set(Number(id), (counts.get(Number(id)) || 0) + 1);
  const entries = [...counts]
    .map(([id, count]) => {
      const info = card(id),
        printed = info?.sets || [];
      return {
        id,
        count,
        score:
          (isUltra(id) ? ULTRA_POOL_SCORE : 0) +
          (printed.some(set => set.rarity === 'Ultra Rare') ? PRINTED_ULTRA_SCORE : 0) +
          (printed.some(set => set.rarity === 'Rare' || set.rarity === 'Super Rare') ? PRINTED_RARE_SCORE : 0) +
          Math.max(0, info?.attack || info?.data?.attack || 0) +
          Math.max(0, info?.level || 0) * LEVEL_SCORE
      };
    })
    .sort((a, b) => b.score - a.score || a.id - b.id);
  // Knapsack over cards: best total score for each possible copy count, then the count nearest `target` wins.
  function pick(pool, target) {
    let bestByCopies = new Map([[0, { score: 0, ids: [] }]]);
    for (const entry of pool) {
      for (const [copies, best] of [...bestByCopies]) {
        const next = copies + entry.count,
          score = best.score + entry.score * entry.count;
        if (!bestByCopies.has(next) || score > bestByCopies.get(next).score)
          bestByCopies.set(next, { score, ids: [...best.ids, entry.id] });
      }
    }
    const nearest = [...bestByCopies.keys()].sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b)[0];
    return new Set(bestByCopies.get(nearest).ids);
  }
  const deckSize = (source || []).length,
    ultras = pick(entries, Math.round(deckSize / ULTRA_SHARE)),
    rares = pick(
      entries.filter(entry => !ultras.has(entry.id)),
      Math.round(deckSize / RARE_SHARE)
    );
  return new Map(
    entries.map(entry => [entry.id, ultras.has(entry.id) ? 'ultra' : rares.has(entry.id) ? 'rare' : 'common'])
  );
}
