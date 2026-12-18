// The run's shape (run_timeline.py, user 2026-12-13): a mod's run timeline sets how many duels a run has, which ones are
// boss duels, each duel's tier and name, and whether a shop comes before it. The run saves it as run.journey
// ({src, name, endless, unlocks, duels: [{boss, tier, name, shop, stops}], end}); without one the game's run is 9 duels with a
// boss every third. Every screen that counts duels or marks bosses asks here.
export const RUN_LENGTH = 9,
  BOSS_EVERY = 3;
const duelsOf = (r) =>
  Array.isArray(r?.journey?.duels) && r.journey.duels.length
    ? r.journey.duels
    : null;
const roundOf = (r, round) => Number(round ?? r?.round ?? 0) || 0;

// How many duels the run has; a history row keeps it as row.length.
export const runLength = (r) =>
  duelsOf(r)?.length || Number(r?.length) || RUN_LENGTH;
// The duel at round (0-based), or null without a timeline.
export const journeyDuel = (r, round) =>
  duelsOf(r)?.[roundOf(r, round)] || null;
export function isBossRound(r, round) {
  const duels = duelsOf(r),
    i = roundOf(r, round);
  return duels ? !!duels[i]?.boss : (i + 1) % BOSS_EVERY === 0;
}
// Duel n (1-based) is a boss duel.
export const isBossDuel = (r, n) => isBossRound(r, Number(n) - 1);
// The opponents' tier of the duel at round: 0 the opening duel, 1-3 the game's tiers, 4 Endless loops.
export function duelTier(r, round) {
  if (r?.loop) return 4;
  const d = journeyDuel(r, round),
    i = roundOf(r, round);
  return d
    ? Number(d.tier) || 0
    : i === 0
      ? 0
      : Math.min(3, Math.floor(i / BOSS_EVERY) + 1);
}
// A duel stop's own name ("The Bridge of Souls"), or ''.
export const duelName = (r, round) => String(journeyDuel(r, round)?.name || "");
// False when the duel ahead has no shop before it (the timeline's "shop": false).
export const shopOpen = (r) => journeyDuel(r)?.shop !== false;
// The round of the next boss duel from round on, or -1 when no boss is left.
export function nextBossRound(r, round) {
  const duels = duelsOf(r),
    i = roundOf(r, round);
  if (!duels) return i - (i % BOSS_EVERY) + BOSS_EVERY - 1;
  for (let n = i; n < duels.length; n++) if (duels[n]?.boss) return n;
  return -1;
}
// The run's timeline name, for the save slots and the run history ('' for the game's own run).
export const journeyName = (r) => String(r?.journey?.name || "");
