// Which Challenge Levels and alternate loadouts a profile has unlocked, and which level the menu remembers.
// Imported by mobile.js, draft-ui.js, tag-ui.js, loadouts.js and draft-character-select.js. profile is the campaign
// profile: character_levels {character: highest level beaten}, character_last_levels, run_history entries.
import { levelText } from './challenge-level.js';

const ALTERNATE_UNLOCK_LEVEL = 2; // beating this Challenge Level opens the alternate loadout
const FINAL_ROUND = 9; // a complete run reached this round
const SHARED_CLEARS = 3; // different characters that must beat a level before it counts for everyone
const SHARED_START_CAP = 5; // shared starts never go above this level
const TOP_LEVEL = 6; // highest built-in Challenge Level
// True when the alternate loadout of `character` is open: the debug code, level 2 beaten, or a Level -1 (no relics) win.
export function alternateUnlocked(profile, character) {
  // Testing Code "alteregos" (debug) unlocks every alternate variant.
  return (
    !!profile.variants_unlocked ||
    (profile.character_levels?.[character] ?? -1) >= ALTERNATE_UNLOCK_LEVEL ||
    (profile.run_history || []).some(
      run =>
        run.character === character &&
        run.challenge_level === -1 &&
        run.result === 'complete' &&
        run.round >= FINAL_ROUND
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
  for (let level = 0; level <= SHARED_START_CAP; level++)
    if (levels.filter(beaten => beaten >= level).length >= SHARED_CLEARS) best = level + 1;
  return Math.min(SHARED_START_CAP, best);
}
// The highest Level 3 different characters have beaten (-1 if none): the level the menu's note names.
export function sharedBeaten(profile) {
  const levels = Object.values(profile?.character_levels || {})
    .map(Number)
    .filter(Number.isFinite);
  let best = -1;
  for (let level = 0; level <= TOP_LEVEL; level++)
    if (levels.filter(beaten => beaten >= level).length >= SHARED_CLEARS) best = level;
  return best;
}
// The top level is the last level text: 6, or more when a mod adds levels (challenge-level.js levelText, mod-loader.js).
export const unlockedLevel = (profile, character) =>
  Math.min(
    levelText.length - 1,
    Math.max(Number(profile?.character_levels?.[character] ?? -1) + 1, sharedStart(profile))
  );
// The level the character screen preselects: the last one played if still allowed, else 0.
// -1 is the no-relics level and needs relicless_unlocked.
export function rememberedLevel(profile, character) {
  const level = Number(profile.character_last_levels?.[character] ?? 0),
    max = unlockedLevel(profile, character);
  return Number.isInteger(level) && (level === -1 ? profile.relicless_unlocked : level >= 0 && level <= max)
    ? level
    : 0;
}

// True when the character beat a Level -1 run (or the debug code testing_all_clears is on).
export function hasReliclessClear(profile, character) {
  if (profile.testing_all_clears) return true;
  return (profile.run_history || []).some(
    run =>
      Number(run.character) === Number(character) &&
      run.challenge_level === -1 &&
      run.result === 'complete' &&
      run.round >= FINAL_ROUND
  );
}
