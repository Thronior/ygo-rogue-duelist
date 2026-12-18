// Visual effects each player can switch off in Settings → Effects. Stored as settings.effectsOff, so everything is
// on by default. An effect that is off does no work at all; none of them changes duel pacing or rules.
export const VISUAL_EFFECTS = [
  ["flames", "Monster Flames", "Behind monsters with 2000 or more ATK."],
  ["shake", "Screen Shake", "On heavy hits and big summons."],
  ["impact", "Hit & Heal Effects", "Flashes, sparkles and big damage numbers."],
  ["finisher", "Finishing Blow Banners", "OVERKILL, PERFECT and the others."],
  ["lp", "Low LP Warning", "Red field and heartbeat at low LP."],
  ["portrait", "Portrait Reactions", ""],
  ["chain", "Chain Effects", "Chain badges and a darker field."],
  ["summon", "Heavy Summon Effects", "When high-Level monsters land."],
  ["cutins", "Summon Cut-ins", "Fusion Summons and legendary monsters."],
  // itch Nov 30b: the theme a legendary monster's summon starts (and keeps for the rest of the duel). Boss duel themes
  // are not affected. Off keeps the duel track playing (mobile.js summonTrack / activeSummonMusic).
  [
    "summonMusic",
    "Legendary Monster Music",
    "Their summon theme takes over the duel music.",
  ],
  // User, 2026-12-01: boss duels (every third duel) play the boss's own theme; off plays your chosen or the normal duel music.
  ["bossMusic", "Boss Duel Music", "Boss duels play the boss's own theme."],
  // 50K survey, Dec 10: the voice line when you lose a duel can be muted on its own (juice.js defeatVoice).
  ["defeatTaunts", "Defeat Taunts", "The voice line when you lose a duel."],
  ["stat", "Stat Change Pop-ups", 'The "+500 ATK" texts.'],
  ["warnings", "Hand & Deck Warnings", "Full hand and low Deck."],
  ["particles", "Floating Particles", ""],
  ["coins", "Coin & Shop Effects", "Coin bursts and shop reels."],
  ["coinText", "Coin Reward Pop-ups", 'The "+15 Tribute Summon" texts.'],
  ["vibration", "Vibration", "On big hits and chain prompts."],
];
let off = new Set(),
  forced = new Set();
export const effectOn = (key) => !off.has(key) && !forced.has(key);
// The player's own choice in Settings › Effects (what its switches show), whatever is forced off for the moment.
export const effectChosen = (key) => !off.has(key);
function paint() {
  for (const [key] of VISUAL_EFFECTS)
    document.documentElement.classList.toggle(
      "no-fx-" + key,
      off.has(key) || forced.has(key),
    );
}
export function applyEffectOptions(list) {
  off = new Set(Array.isArray(list) ? list : []);
  paint();
}
// Shadow Betting's Performance mode in a Destiny Duel (user, 2026-12-01; mobile.js syncDestinyPerf): every visual effect off
// for that duel only, without touching settings.effectsOff. The music choices and vibration are not animations and stay.
export const PERFORMANCE_OFF = VISUAL_EFFECTS.map(([key]) => key).filter(
  (key) =>
    !["summonMusic", "bossMusic", "defeatTaunts", "vibration"].includes(key),
);
export function setForcedEffectsOff(list) {
  forced = new Set(Array.isArray(list) ? list : []);
  paint();
}
