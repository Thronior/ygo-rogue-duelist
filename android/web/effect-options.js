// The list of visual effects a player can switch off, and the switch state. Imported by duel-motion.js, juice.js and
// mobile.js.
// Visual effects each player can switch off in Settings → Effects. Stored as settings.effectsOff, so everything is
// on by default. An effect that is off does no work at all; none of them changes duel pacing or rules.
export const VISUAL_EFFECTS = [
  ['flames', 'Monster Flames', 'Behind monsters with 2000 or more ATK.'],
  ['shake', 'Screen Shake', 'On heavy hits and big summons.'],
  ['impact', 'Hit & Heal Effects', 'Flashes, sparkles and big damage numbers.'],
  ['finisher', 'Finishing Blow Banners', 'OVERKILL, PERFECT and the others.'],
  ['lp', 'Low LP Warning', 'Red field and heartbeat at low LP.'],
  ['portrait', 'Portrait Reactions', ''],
  ['chain', 'Chain Effects', 'Chain badges and a darker field.'],
  ['summon', 'Heavy Summon Effects', 'When high-Level monsters land.'],
  ['cutins', 'Summon Cut-ins', 'Fusion Summons and legendary monsters.'],
  // itch Nov 30b: the theme a legendary monster's summon starts (and keeps for the rest of the duel). Boss duel themes
  // are not affected. Off keeps the duel track playing (mobile.js summonTrack / activeSummonMusic).
  ['summonMusic', 'Legendary Monster Music', 'Their summon theme takes over the duel music.'],
  // User, 2026-12-01: boss duels (every third duel) play the boss's own theme; off plays your chosen or the normal duel music.
  ['bossMusic', 'Boss Duel Music', "Boss duels play the boss's own theme."],
  ['stat', 'Stat Change Pop-ups', 'The "+500 ATK" texts.'],
  ['warnings', 'Hand & Deck Warnings', 'Full hand and low Deck.'],
  ['particles', 'Floating Particles', ''],
  ['coins', 'Coin & Shop Effects', 'Coin bursts and shop reels.'],
  ['coinText', 'Coin Reward Pop-ups', 'The "+15 Tribute Summon" texts.'],
  ['vibration', 'Vibration', 'On big hits and chain prompts.']
];
// off = the player's choices (settings.effectsOff); forced = switched off by the game for now (Performance mode).
let off = new Set(),
  forced = new Set();
// True when the effect should run. Effects are also switched in CSS: paint() sets html.no-fx-<key> classes.
export const effectOn = key => !off.has(key) && !forced.has(key);
// The player's own choice in Settings › Effects (what its switches show), whatever is forced off for the moment.
export const effectChosen = key => !off.has(key);
// Mirrors both sets onto <html> as no-fx-<key> classes for the stylesheet.
function paint() {
  for (const [key] of VISUAL_EFFECTS)
    document.documentElement.classList.toggle('no-fx-' + key, off.has(key) || forced.has(key));
}
// Loads the saved list from settings.effectsOff.
export function applyEffectOptions(list) {
  off = new Set(Array.isArray(list) ? list : []);
  paint();
}
// Shadow Betting's Performance mode in a Destiny Duel (user, 2026-12-01; mobile.js syncDestinyPerf): every visual effect off
// for that duel only, without touching settings.effectsOff. The music choices and vibration are not animations and stay.
export const PERFORMANCE_OFF = VISUAL_EFFECTS.map(([key]) => key).filter(
  key => !['summonMusic', 'bossMusic', 'vibration'].includes(key)
);
// Set (or clear with []) the effects forced off without changing the player's saved choices.
export function setForcedEffectsOff(list) {
  forced = new Set(Array.isArray(list) ? list : []);
  paint();
}
