import { levelText } from "./challenge-level.js";
export function alternateUnlocked(profile, character) {
  // Testing Code "alteregos" (debug) unlocks every alternate variant.
  return (
    !!profile.variants_unlocked ||
    (profile.character_levels?.[character] ?? -1) >= 2 ||
    (profile.run_history || []).some(
      (r) =>
        r.character === character &&
        r.challenge_level === -1 &&
        r.result === "complete" &&
        r.round >= (r.length || 9),
    )
  );
}
// Shared Challenge Level starts (user, 2026-11-26; Nov 30: next level): once 3 different characters have beaten Level X, every character can
// try Level X+1, up to 5. Unlocks only: character_levels (the roster colours, "Completed") stay each character's own clears.
// Same rule as challenge_levels.shared_start.
export function sharedStart(profile) {
  const levels = Object.values(profile?.character_levels || {})
    .map(Number)
    .filter(Number.isFinite);
  let best = 0;
  // User, 2026-11-30: beating Level X with 3 characters unlocks Level X+1 for everyone, still capped at 5.
  for (let x = 0; x <= 5; x++)
    if (levels.filter((l) => l >= x).length >= 3) best = x + 1;
  return Math.min(5, best);
}
// The highest Level 3 different characters have beaten (-1 if none): the level the menu's note names.
export function sharedBeaten(profile) {
  const levels = Object.values(profile?.character_levels || {})
    .map(Number)
    .filter(Number.isFinite);
  let best = -1;
  for (let x = 0; x <= 6; x++)
    if (levels.filter((l) => l >= x).length >= 3) best = x;
  return best;
}
// The top level is the last level text: 6, or more when a mod adds levels (challenge-level.js levelText, mod-loader.js).
export const unlockedLevel = (profile, character) =>
  Math.min(
    levelText.length - 1,
    Math.max(
      Number(profile?.character_levels?.[character] ?? -1) + 1,
      sharedStart(profile),
    ),
  );
export function rememberedLevel(profile, character) {
  const level = Number(profile.character_last_levels?.[character] ?? 0),
    max = unlockedLevel(profile, character);
  return Number.isInteger(level) &&
    (level === -1 ? profile.relicless_unlocked : level >= 0 && level <= max)
    ? level
    : 0;
}

// Easy mode clears (user, 2026-12-12): a little flower on the character's portrait, like the Level -1 star.
export function hasEasyClear(profile, character) {
  if (profile.testing_all_clears) return true;
  return (profile.run_history || []).some(
    (r) =>
      Number(r.character) === Number(character) &&
      r.easy &&
      r.result === "complete" &&
      r.round >= (r.length || 9),
  );
}
export function hasReliclessClear(profile, character) {
  if (profile.testing_all_clears) return true;
  return (profile.run_history || []).some(
    (r) =>
      Number(r.character) === Number(character) &&
      r.challenge_level === -1 &&
      r.result === "complete" &&
      r.round >= (r.length || 9),
  );
}
