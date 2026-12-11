// Duel Bets (incremental minigame): the rules with no DOM — money, shop items and their prices, what each
// duel pays, the board/bracket ladder and the bracket standings. idle-bets.js draws it; the tests import it.
import { winKind } from './idle-bets-sim.js';

// Sound (user, 2026-11-29: "add sound settings to shadow betting on all versions"): audio is {get(k)} for 'music',
// 'sound' (0-100) and 'mute'. A muted game plays no sound effect at all; volume() is the host's sound-effect level (0-1).
export const effectLevel = (audio, volume) =>
  audio?.get('mute') ? 0 : Math.max(0, Math.min(1, Number(volume?.()) || 0));
export const SAVE_KEY = 'ygo-duel-bets-v1';
export const BOARD_MAX = 9,
  BRACKET_MAX = 9,
  BRACKET_ROUNDS = 4,
  ROSTER_SIZE = 9;
// Test switch for this branch: the settings window offers "Infinite money". Turn off before merging.
// Off in every build (the game's v0.2.49 shipped it on: Settings showed "Infinite money"). Local test copies flip it.
export const DEV_TOOLS = false;
// Debug money (user, 2026-12-01: "if you have the cheat menu unlocked it also unlocks an infinite money option for
// shadowbetting. I need it for debugging"): the full game calls allowDebug(true) only while its cheat mode is on, and
// Settings then show a Debug section with Infinite money. While it is on nothing is paid and no earning counts toward
// lifetime; the save keeps debugUsed for good, so it never reports its earnings for the Solid Gold sleeve.
let debugAllowed = DEV_TOOLS;
// Turns the debug money option on or off (always on with DEV_TOOLS); returns whether it is now allowed.
export const allowDebug = on => {
  debugAllowed = DEV_TOOLS || !!on;
  return debugAllowed;
};
export const debugOn = () => debugAllowed;
// The Solid Gold card sleeve (data/card-sleeves.json, rule shadow_betting): 100T earned across every run (lifetime).
export const SLEEVE_LIFETIME = 1e14;
// Lifetime earnings that count toward the Solid Gold sleeve: none once debug or infinite money was used.
export const sleeveLifetime = s => (s.debugUsed || s.settings?.infinite ? 0 : s.lifetime || 0);

// The league each board slot plays in. Slot 2 is "The Big Leagues" by request.
// Brackets climb in prestige (and stakes) from the first to the ninth.
export const BRACKET_NAMES = [
  'Card Shop Cup',
  'City Qualifier',
  'Underground Circuit',
  'Invitational Open',
  'Masters Series',
  'Grand Prix',
  "Pharaoh's Tournament",
  'Shadow Games',
  'Millennium Cup'
];
// Bracket b's name (b counts from 1).
export const bracketName = b => BRACKET_NAMES[b - 1] || 'Bracket ' + b;
export const LEAGUES = [
  'Free Table',
  'The Big Leagues',
  'Pro Circuit',
  'Regional Finals',
  'National Finals',
  'Continental Cup',
  'Battle City',
  'Duelist Kingdom',
  'World Championship'
];
// A board's level sets its stakes: board k before brackets, slot k + 2 per extra bracket after.
export const slotLevel = (slot, bracket = 0) => slot + (bracket > 1 ? 2 * (bracket - 1) : 0);
// The stake scale of a board level: 1, 10, 100 ...
export const levelScale = level => 10 ** (level - 1);
// Board 1: bet 1, win 5. Board k after that: bet 10^(k-1), win 10^k.
export const boardStake = level => (level <= 1 ? 1 : 10 ** (level - 1));
export const boardPayout = level => (level <= 1 ? 5 : 10 ** level);
export const BOARD_RATIO = 25;
// The price to open board k: 100 for board 2, BOARD_RATIO times more for each board after it.
export const boardOpenerCost = k => 100 * BOARD_RATIO ** (k - 2);
// The price of bracket b: board 9's opener, 1,000 times more for each bracket after the first.
export const bracketOpenerCost = b => boardOpenerCost(9) * 1000 ** (b - 1);

// Shop items. kind: 'simple' prices grow slowly; 'drastic' ones (they lift every board) grow steeply;
// 'opener' is bought once. set = the board you must own before the item can appear; show = the milestone
// that reveals it. icon = a card id (assets/cards-thumb, falling back to assets/cards).
// A set is priced from the next opener: about 1/20 of what opens the following board.
// Scaling copied from Cookie Clicker / AdVenture Capitalist / Scritchy Scratchy (see docs/DUEL-BETS-BRANCH.md):
// - Income items: each level is worth 15% more than the one before (1 level ×1, 2 ×2.15, 5 ×6.7, 10 ×20) and its
//   price climbs ×1.3225 (1.15²), so every next level takes 15% longer to pay back — Cookie Clicker's 1.15 per building.
// - Boards: stakes ×10 per board (Scritchy Scratchy's first tickets: $10, $100, $1,000…); an opener costs BOARD_RATIO×
//   the one before, so each new board takes about 2.5× longer to pay back than the last (Cookie Clicker's buildings).
// - An item's income per level grows with its first price to the power 0.75 (Cookie Clicker: ~12× price for ~6× income).
export const GROWTH = 1.15;
// The total reward of l levels when each level is worth GROWTH times the one before (1, 2.15, 3.47 ...).
export const levelValue = l => (l > 0 ? (GROWTH ** l - 1) / (GROWTH - 1) : 0);
const EXP_ITEM = /^(fee_|char_|calls\d$|flawless$|longgame$|blitz$|deckout$|special$|purse$)/;
export const ITEM_GROWTH = 1.15; // every income item's own price growth (× GROWTH for its rising reward)
// Global multipliers are priced like Cookie Clicker's upgrades: each step costs far more than the last.
// The tier bonuses (+% on everything a tier wins) ×5 per level; High Roller (×2 everything) ×1,000 per level.
const TIER_GROWTH = 5; // ×5 per level: a % on everything is a global multiplier (playtest: at ×2.3 it brought ~60% of late income)
// Items whose reward grows by GROWTH per level; itemCost raises their price growth by the same factor.
export const growsExp = id => EXP_ITEM.test(id);
// Duel Speed at level l: 1x plus 0.1x per level.
export function speedAt(l) {
  return Math.round((1 + 0.1 * l) * 10) / 10;
}
// Auto Bet's interval in seconds at a level: 5s, 20% faster per level, never under 0.5s.
// Auto Bet's wait on a betting screen: 10 s at level 1 (as long as the no-bet timer), 15% shorter each level, down to 0.5 s.
export function autoSeconds(l) {
  return Math.max(0.5, Math.round(10 * 0.85 ** (l - 1) * 10) / 10);
}
// The base price of set k's items: 1/20 of the opener of board k + 1 (5 for board 1).
const setBase = k => (k <= 1 ? 5 : boardOpenerCost(k + 1) / 20);
// One shop item: base price from its set times `factor`, price growth per level and kind ('simple', 'drastic',
// 'opener'); `extra` adds max, text, show and the like.
const I = (id, set, name, icon, factor, growth, kind, extra = {}) => ({
  id,
  set,
  name,
  icon,
  base: setBase(set) * factor,
  growth,
  kind,
  max: Infinity,
  ...extra
});
// The level of item id owned in save s.
const lvl = (s, id) => s.items?.[id] || 0;
const lv = (s, id) => levelValue(lvl(s, id)); // a level count as reward strength
// Lucky Calls is the very first purchase: it costs 1.
const calls = k =>
  I(
    'calls' + k,
    k,
    k === 1 ? 'Lucky Calls' : LEAGUES[k - 1] + ' Calls',
    74137509,
    k === 1 ? 0.2 : 1,
    ITEM_GROWTH,
    'simple',
    {
      text: () => `+${k === 1 ? 1 : fmt(boardPayout(k) * 0.25)} per correct call on board ${k}.`,
      show: s => k === 1 || s.boards >= k
    }
  );
export const ITEMS = [
  calls(1),
  I('fee_summon', 1, 'Summon Fees', 70781052, 1, ITEM_GROWTH, 'simple', {
    text: () => '+0.1 for every summon.',
    show: () => true
  }),
  I('fee_attack', 1, 'Battle Fees', 5053103, 1, ITEM_GROWTH, 'simple', {
    text: () => '+0.1 for every attack.',
    show: () => true
  }),
  I('fee_spell', 1, 'Spell Fees', 55144522, 0.8, ITEM_GROWTH, 'simple', {
    text: () => '+0.1 for every Spell activated.',
    show: () => true
  }),
  I('fee_trap', 1, 'Trap Fees', 44095762, 0.8, ITEM_GROWTH, 'simple', {
    text: () => '+0.2 for every Trap activated.',
    show: () => true
  }),
  // Automation: Auto Bet backs a duelist on one waiting board every few seconds (faster per level);
  // Scouting Report makes it back the higher-tier CPU (a coin flip when both are the same tier).
  // Cheer bar (user, 2026-11-28): taps on the duels fill it; full, it doubles all income for a while.
  I('cheer_tap', 1, 'Megaphone', 0, 3, 1.7, 'simple', {
    max: 25,
    text: l =>
      `Each tap fills the cheer bar ${Math.round(tapFill({ items: { cheer_tap: l + 1 } }) * 1000) / 10}% (now ${Math.round(tapFill({ items: { cheer_tap: l } }) * 1000) / 10}%).`,
    show: s => s.stats.bets >= 1
  }),
  I('cheer_auto', 2, 'Crowd', 0, 4, 1.8, 'simple', {
    max: 25,
    text: l =>
      `The crowd fills the cheer bar ${(autoFill({ items: { cheer_auto: l + 1 } }) * 100).toFixed(2)}% a second (now ${(autoFill({ items: { cheer_auto: l } }) * 100).toFixed(2)}%).`,
    show: s => s.stats.bets >= 1
  }),
  // Encore (user, 2026-11-29): the bar is easy to keep full later on, so it raises the cheer payout instead of its length.
  I('cheer_long', 3, 'Encore', 0, 6, 1.3, 'simple', {
    max: 100,
    text: l =>
      `Cheering pays +${10 * (l + 1)}% more: income ×${cheerBoost({ items: { cheer_long: l + 1 } })} while the bar is full (now ×${cheerBoost({ items: { cheer_long: l } })}).`,
    show: s => s.stats.bets >= 1
  }),
  // Applause (user, 2026-11-29): every cheer tap earns coins; the first level costs 10K.
  I('cheer_coin', 1, 'Applause', 0, 2000, 1.5, 'simple', {
    text: l => `Each cheer tap earns ${l + 1} coin${l ? 's' : ''} (now ${l}).`,
    show: s => s.stats.bets >= 1
  }),
  // Sleight of Hand (user, 2026-11-29): every 10th cheat icon taps itself, then every 9th, 8th... (100K, each level ×1000).
  I('cheer_cheat', 1, 'Sleight of Hand', 0, 20000, 1000, 'simple', {
    max: 10,
    text: l => {
      // Sleight of Hand at level k: 1 in (11 - k) cheat icons taps itself.
      const f = k => 11 - Math.min(10, k),
        next = f(l + 1) <= 1 ? 'Every cheat icon taps itself' : `1 in ${f(l + 1)} cheat icons taps itself`,
        now = !l ? 'none' : f(l) <= 1 ? 'every icon' : `1 in ${f(l)}`;
      return `${next} (now: ${now}).`;
    },
    show: s => s.stats.bets >= 1
  }),
  // Stronger cheats (user, 2026-11-29: expensive): Fire burns and Heal mends more, Draw draws more cards.
  I('cheer_burn', 1, 'Wildfire', 0, 200000, 3, 'simple', {
    max: 20,
    text: l =>
      `Fire cheats deal ${cheatAmount({ items: { cheer_burn: l + 1 } }, 'fire')} damage (now ${cheatAmount({ items: { cheer_burn: l } }, 'fire')}).`,
    show: s => s.stats.bets >= 1
  }),
  I('cheer_mend', 1, 'Second Breath', 0, 200000, 3, 'simple', {
    max: 20,
    text: l =>
      `Heal cheats give ${cheatAmount({ items: { cheer_mend: l + 1 } }, 'heal')} LP (now ${cheatAmount({ items: { cheer_mend: l } }, 'heal')}).`,
    show: s => s.stats.bets >= 1
  }),
  I('cheer_draw', 1, 'Deep Pockets', 0, 2000000, 1000, 'simple', {
    max: 2,
    text: l =>
      `Draw cheats draw ${cheatAmount({ items: { cheer_draw: l + 1 } }, 'draw')} cards (now ${cheatAmount({ items: { cheer_draw: l } }, 'draw')}).`,
    show: s => s.stats.bets >= 1
  }),
  I('cheer_keep', 4, 'Afterglow', 0, 6, 2, 'simple', {
    max: 10,
    text: l => `After the double income ends, the bar keeps ${10 * (l + 1)}% (now ${10 * l}%).`,
    show: s => s.stats.bets >= 1
  }),
  I('autobet', 1, 'Auto Bet', 72302403, 6, 1.6, 'simple', {
    max: 20,
    text: l =>
      l
        ? `Bets after ${autoSeconds(l)}s on the betting screen · next level ${autoSeconds(l + 1)}s.`
        : `Bets on a random duelist once a board's betting screen has been up ${autoSeconds(1)}s.`,
    maxText: `Bets after ${autoSeconds(20)}s on the betting screen.`,
    show: s => s.stats.bets >= 1 || lvl(s, 'calls1') >= 1
  }),
  I('betpay', 3, 'Payout Sense', 38299233, 40, 1, 'opener', {
    max: 1,
    keep: true,
    text: () =>
      'Auto Bet backs the duelist whose win would pay you the most, counting your character and tier upgrades.',
    show: s => lvl(s, 'scout') >= 1
  }),
  I('betfav', 5, 'Loyal Backer', 34029630, 40, 1, 'opener', {
    max: 1,
    keep: true,
    text: () => 'Auto Bet backs the character you have upgraded the most.',
    show: s => lvl(s, 'betpay') >= 1
  }),
  I('scout', 1, 'Scouting Report', 4031928, 60, 1, 'opener', {
    max: 1,
    keep: true,
    text: () => 'Auto Bet backs the higher-tier CPU (random when both are the same tier).',
    show: s => lvl(s, 'autobet') >= 1
  }),
  // +0.1× per purchase (user, 2026-11-25), up to 8×; still the steepest-growing price in the opening shop.
  I('speed', 1, 'Duel Speed', 16589042, 10, 1.8, 'drastic', {
    max: 90,
    text: l => `Duels play at ${speedAt(l)}× now · next level ${speedAt(l + 1)}×.`,
    maxText: 'Duels play at 10× speed.',
    show: () => true
  }),
  I('open2', 1, 'The Big Leagues', 37313786, 20, 1, 'opener', {
    max: 1,
    text: () => 'Opens board 2. Bets cost 10 and pay 100.',
    show: s => lvl(s, 'calls1') >= 2 || s.earned >= 20
  }),
  calls(2),
  // CPU-tier bonuses come later: once Board 2 is open. The stronger the tier, the smaller the bonus.
  I('tier1', 2, 'Tier 1 Upsets', 40640057, 2, TIER_GROWTH, 'simple', {
    text: () => '+10% on what a duel pays when a Tier 1 deck wins.',
    show: s => s.boards >= 2
  }),
  I('tier2', 2, 'Tier 2 Wins', 91152256, 1.6, TIER_GROWTH, 'simple', {
    text: () => '+7% on what a duel pays when a Tier 2 deck wins.',
    show: s => s.boards >= 2
  }),
  I('tier3', 2, 'Tier 3 Wins', 89631139, 1.2, TIER_GROWTH, 'simple', {
    text: () => '+5% on what a duel pays when a Tier 3 deck wins.',
    show: s => s.boards >= 2
  }),
  I('endless', 2, 'Endless Wins', 10000020, 0.8, TIER_GROWTH, 'simple', {
    text: () => '+3% on what a duel pays when an Endless deck wins.',
    show: s => s.boards >= 2
  }),
  I('fee_destroy', 2, 'Wreckage Fees', 12580477, 1.6, ITEM_GROWTH, 'simple', {
    text: () => '+0.2 for every monster destroyed.',
    show: s => s.boards >= 2
  }),
  I('fee_direct', 2, 'Direct Hit Fees', 46986414, 2.4, ITEM_GROWTH, 'simple', {
    text: () => '+0.5 for every direct attack.',
    show: s => lvl(s, 'fee_destroy') >= 1
  }),
  I('exodia', 2, 'Exodia Jackpot', 33396948, 8, 4, 'drastic', {
    max: 20,
    text: l =>
      `Exodia wins pay ${fmt(jackpotBase('exodia', { items: { exodia: l + 1 } }))} (now ${fmt(jackpotBase('exodia', { items: { exodia: l } }))}).`,
    show: s => s.boards >= 2
  }),
  // Stinker Jackpot (user, 2026-11-27): an Opening Duel deck winning pays the same jackpot as Exodia, with its own upgrade.
  I('stinker', 2, 'Stinker Jackpot', 40640057, 8, 4, 'drastic', {
    max: 20,
    text: l =>
      `Opening Duel deck wins pay ${fmt(jackpotBase('stinker', { items: { stinker: l + 1 } }))} (now ${fmt(jackpotBase('stinker', { items: { stinker: l } }))}).`,
    show: s => s.boards >= 2
  }),
  I('open3', 2, 'Board 3: ' + LEAGUES[2], 32807846, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 3. Bets cost ${fmt(boardStake(3))} and pay ${fmt(boardPayout(3))}.`,
    show: s => s.boards >= 2 && lvl(s, 'calls2') >= 1
  }),
  calls(3),
  I('highroller', 3, 'High Roller', 3549275, 15, 1000, 'drastic', {
    max: 12,
    text: l => `Everything pays ×${2 ** (l + 1)} (now ×${2 ** l}).`,
    show: s => s.boards >= 3
  }),
  I('open4', 3, 'Board 4: ' + LEAGUES[3], 4031928, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 4. Bets cost ${fmt(boardStake(4))} and pay ${fmt(boardPayout(4))}.`,
    show: s => s.boards >= 3 && lvl(s, 'calls3') >= 1
  }),
  calls(4),
  I('fee_fusion', 4, 'Fusion Fees', 24094653, 2, ITEM_GROWTH, 'simple', {
    text: () => '+1 for every Fusion Summon.',
    show: s => s.boards >= 4
  }),
  I('fee_damage', 4, 'Damage Fees', 19523799, 2, ITEM_GROWTH, 'simple', {
    text: () => '+0.2 for every 1,000 damage dealt.',
    show: s => lvl(s, 'fee_fusion') >= 1
  }),
  I('open5', 4, 'Board 5: ' + LEAGUES[4], 72302403, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 5. Bets cost ${fmt(boardStake(5))} and pay ${fmt(boardPayout(5))}.`,
    show: s => s.boards >= 4 && lvl(s, 'calls4') >= 1
  }),
  calls(5),
  I('deckout', 5, 'Deck-Out Jackpot', 70368879, 3, 3, 'drastic', {
    max: 20,
    text: l =>
      `Deck-out wins pay ${fmt(jackpotBase('deckout', { items: { deckout: l + 1 } }))} (now ${fmt(jackpotBase('deckout', { items: { deckout: l } }))}).`,
    show: s => s.boards >= 5
  }),
  I('fee_heal', 5, "Healer's Tithe", 11714098, 2, ITEM_GROWTH, 'simple', {
    text: () => '+0.5 for every 1,000 LP gained.',
    show: s => s.boards >= 5
  }),
  I('open6', 5, 'Board 6: ' + LEAGUES[5], 83764718, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 6. Bets cost ${fmt(boardStake(6))} and pay ${fmt(boardPayout(6))}.`,
    show: s => s.boards >= 5 && lvl(s, 'calls5') >= 1
  }),
  calls(6),
  I('special', 6, 'Alternate Win Jackpot', 28566710, 3, 3, 'drastic', {
    max: 20,
    text: l =>
      `Alternate wins (not Exodia) pay ${fmt(jackpotBase('special', { items: { special: l + 1 } }))} (now ${fmt(jackpotBase('special', { items: { special: l } }))}).`,
    show: s => s.boards >= 6
  }),
  I('flawless', 6, 'Flawless Bonus', 5318639, 2, ITEM_GROWTH, 'simple', {
    text: () => '+5 whenever the winner still has 8,000 LP or more.',
    show: s => s.boards >= 6
  }),
  I('open7', 6, 'Board 7: ' + LEAGUES[6], 50045299, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 7. Bets cost ${fmt(boardStake(7))} and pay ${fmt(boardPayout(7))}.`,
    show: s => s.boards >= 6 && lvl(s, 'calls6') >= 1
  }),
  calls(7),
  I('longgame', 7, 'Long Game', 19613556, 2, ITEM_GROWTH, 'simple', {
    text: () => 'Pays when a duel goes past turn 10.',
    show: s => s.boards >= 7
  }),
  I('open8', 7, 'Board 8: ' + LEAGUES[7], 98502113, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 8. Bets cost ${fmt(boardStake(8))} and pay ${fmt(boardPayout(8))}.`,
    show: s => s.boards >= 7 && lvl(s, 'calls7') >= 1
  }),
  calls(8),
  I('blitz', 8, 'Blitz Bonus', 38033121, 2, ITEM_GROWTH, 'simple', {
    text: () => '+10 whenever a duel ends by turn 5.',
    show: s => s.boards >= 8
  }),
  I('open9', 8, 'Board 9: ' + LEAGUES[8], 32012841, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 9. Nine boards become your first bracket.`,
    show: s => s.boards >= 8 && lvl(s, 'calls8') >= 1
  }),
  calls(9),
  I('purse', 9, "Champion's Purse", 72989439, 2, ITEM_GROWTH, 'simple', {
    text: () => '+50% to bracket champion payouts.',
    show: s => s.brackets >= 1
  }),
  // Fair Fight and Champion's Stage (Discord #betting-feedback, 2026-12-01: many upgraded characters made the duels you bet on
  // harder): one-time Automation switches, ON/OFF like the others. Priced in the Automation ladder: Fair Fight after Loyal
  // Backer (set 7, about 49B), Champion's Stage after Auto Champion Bet at twice its price (about 3Qa).
  I('fairfight', 7, 'Fair Fight', 34029630, 40, 1, 'opener', {
    max: 1,
    keep: true,
    text: () => 'In a duel you bet on, the duelist you did not back plays without their character upgrades.',
    show: s => s.boards >= 7
  }),
  I('champstage', 9, "Champion's Stage", 72989439, 4000, 1, 'opener', {
    max: 1,
    keep: true,
    text: () => 'In a bracket with a champion bet, only your champion pick plays with their character upgrades.',
    show: s => s.brackets >= 1
  }),
  I('autochamp', 9, 'Auto Champion Bet', 72989439, 2000, 1, 'opener', {
    max: 1,
    keep: true,
    text: () => 'Places the champion bet for you when a bracket opens for betting.',
    show: s => s.brackets >= 1
  }),
  I('bracket', 9, 'New Bracket', 12580477, 1, 1, 'opener', {
    max: BRACKET_MAX - 1,
    text: l => `Opens the ${bracketName(l + 2)}: nine more boards at higher stakes.`,
    maxText: 'All nine brackets are open.',
    show: s => s.brackets >= 1
  })
];
// Shop pictures are relic cutouts (assets/relics/<name>.png), one per item.
const CALL_ART = [
  "Let's Go Gambling",
  'Weighted Coins',
  'Divine Gambler',
  "Duelist's Wager",
  'Golden Scale',
  'Golden Receipt',
  'Merchant Sigil',
  "Collector's Stamp",
  'Champion Trophy'
];
const ART = {
  tier1: 'Rallying Banner',
  tier2: "Warrior's Vow",
  tier3: 'Lone Champion',
  endless: 'Eternal Flame',
  fee_summon: 'Tribute Power',
  fee_attack: 'Battle Proficiency',
  autobet: 'Weighted Dice',
  scout: 'Mind Reader',
  speed: 'Sun and Moon Dial',
  open2: 'Grand Bazaar',
  fee_destroy: 'Cracked Sword',
  fee_direct: 'Lancer Spear',
  exodia: 'Legendary Shackles',
  cheer_tap: 'Good Spirits',
  cheer_auto: 'Kindred Bond',
  cheer_long: 'Second Wind',
  cheer_keep: 'Silver Halo',
  cheer_coin: 'Golden Receipt',
  cheer_cheat: 'Ten-thousand Hands',
  cheer_burn: 'Lightning Fire',
  cheer_mend: 'Healing Echo',
  cheer_draw: 'Bottomless Draw',
  stinker: 'Straw Doll',
  open3: 'Treasure Map',
  fee_spell: 'Magician Staff',
  fee_trap: 'Trap Weaver',
  highroller: 'Bottomless Purse',
  open4: 'Booster Box',
  fee_fusion: 'Fusion Chamber',
  fee_damage: 'Burn Proficiency',
  open5: 'Golden Receipt',
  deckout: 'Starving Library',
  fee_heal: 'Healing Spring',
  open6: 'Merchant Sigil',
  special: 'Premature Triumph',
  flawless: 'Life Shield',
  open7: 'Golden Scale',
  longgame: 'Ominous Clock',
  open8: "Collector's Stamp",
  blitz: 'Reckless Spear',
  open9: 'Champion Trophy',
  purse: 'Loaded Purse',
  bracket: 'Twin Banner',
  autochamp: 'Divine Gambler',
  fairfight: 'Broken Seal',
  champstage: 'Necrovalley Throne'
};
// Shop sections, in order. Every item belongs to one.
export const CATEGORIES = [
  ['Payouts', /^(calls\d|highroller|purse)$/],
  ['Card Fees', /^(fee_.*|exodia|stinker|deckout|special|flawless|longgame|blitz)$/],
  ['CPU Tiers', /^(tier[123]|endless)$/],
  ['Characters', /^char_/],
  ['Automation', /^(speed|autobet|scout|betpay|betfav|autochamp|fairfight|champstage)$/],
  ['Cheer', /^cheer_/],
  ['Expansion', /^(open\d|bracket)$/]
];
// The shop's two tab rows (user: Characters on the second line).
// Jackpots and finishes live in Card Fees (user, 2026-11-26).
export const TAB_ROWS = [
  ['Payouts', 'Card Fees', 'CPU Tiers', 'Cheer'],
  ['Characters', 'Automation', 'Expansion']
];
// The shop tab an item id belongs to (CATEGORIES), else 'Other'.
export const categoryOf = id => CATEGORIES.find(([, re]) => re.test(id))?.[0] || 'Other';
for (const it of ITEMS) it.art = /^calls\d$/.test(it.id) ? CALL_ART[Number(it.id.slice(5)) - 1] : ART[it.id];
// Exact tooltip text: what one level does, what you have now, what the next level gives.
const FEE = {
  fee_summon: [0.1, 'every summon'],
  fee_attack: [0.1, 'every attack'],
  fee_spell: [0.1, 'every Spell Card activated'],
  fee_trap: [0.2, 'every Trap Card activated'],
  fee_destroy: [0.2, 'every monster destroyed'],
  fee_direct: [0.5, 'every direct attack'],
  fee_fusion: [1, 'every Fusion Summon (on top of Summon Fees)'],
  fee_damage: [0.2, 'every 1,000 damage dealt'],
  fee_heal: [0.5, 'every 1,000 LP gained']
};
const TIER_WHO = { tier1: 'a Tier 1 deck', tier2: 'a Tier 2 deck', tier3: 'a Tier 3 deck', endless: 'an Endless deck' };
const WIN = {
  flawless: [5, 'the winner still has 8,000 LP or more'],
  blitz: [10, 'a duel ends by turn 5'],
  deckout: [50, 'a duel ends by deck-out'],
  special: [200, 'a duel ends by an alternate win (not Exodia)']
};
// Tooltip lines (Discord: the old ones were walls of text): one short sentence, then "Now: …" and "Next level: …",
// which the shop shows as a small two-row table.
export function tooltip(s, id) {
  const it = ITEM[id],
    l = lvl(s, id),
    c = v => '+' + fmt(v),
    max = l >= it.max;
  const rows = (now, next) => [`Now: ${now}`, ...(max || next == null ? [] : [`Next level: ${next}`])];
  if (/^calls\d$/.test(id)) {
    const k = Number(id.slice(5)),
      u = callUnit(k),
      per = v => c(v) + (Math.abs(v - 1) < 1e-9 ? ' coin' : ' coins') + ' a call';
    return [
      `Each correct call on Board ${k} pays ${fmt(u)} more coins; every level adds 15% more than the last.`,
      ...rows(per(u * levelValue(l)), per(u * levelValue(l + 1))),
      `A correct call there pays ${fmt(correctPayout(s, k, k))} coins in total.`
    ];
  }
  if (FEE[id]) {
    const [v0, w] = FEE[id],
      v = v0 * power(id);
    return [
      `+${fmt(v)} for ${w}, in every duel. 15% more each level.`,
      ...rows(c(v * levelValue(l)), c(v * levelValue(l + 1)))
    ];
  }
  if (TIER_PCT[id]) {
    const p = TIER_PCT[id];
    return [
      `+${p}% on everything a duel pays when ${TIER_WHO[id]} wins it.`,
      ...rows(`+${p * l}%`, `+${p * (l + 1)}%`)
    ];
  }
  if (WIN[id]) {
    const [v0, w] = WIN[id],
      v = v0 * power(id);
    return [`+${fmt(v)} whenever ${w}. 15% more each level.`, ...rows(c(v * levelValue(l)), c(v * levelValue(l + 1)))];
  }
  if (id === 'exodia')
    return [
      'Exodia wins pay a jackpot, doubled if you backed the winner. Each level doubles it.',
      ...rows(fmt(jackpotBase(id, s)), fmt(jackpotBase(id, { items: { [id]: l + 1 } })))
    ];
  if (id === 'longgame') {
    const v = power(id);
    return [
      `+${fmt(v)} when a duel goes past turn 10, +10% for each extra turn (up to double). 15% more each level.`,
      ...rows(c(v * levelValue(l)), c(v * levelValue(l + 1)))
    ];
  }
  if (id === 'speed')
    return ['Every duel plays 0.1× faster per level, up to 8×.', ...rows(speedAt(l) + '×', speedAt(l + 1) + '×')];
  if (id === 'autobet')
    return [
      'Bets for you once a betting screen has been up this long. 15% shorter each level, down to 0.5 s.',
      ...rows(l ? autoSeconds(l) + ' s' : 'off', autoSeconds(l + 1) + ' s')
    ];
  if (id === 'scout') return ['Auto Bet backs the higher-tier CPU (random when the tiers are equal).'];
  if (id === 'highroller') return ['Doubles everything you earn.', ...rows('×' + 2 ** l, '×' + 2 ** (l + 1))];
  if (id === 'purse') return ['+50% on correct champion bets, per level.', ...rows(`+${50 * l}%`, `+${50 * (l + 1)}%`)];
  if (/^char_/.test(id)) {
    const b = ITEM[id].boost || 1,
      v = 2 * power(id) * b,
      n = ITEM[id].charName;
    return [
      `+${fmt(v)} whenever ${n} wins a duel. 15% more each level.${ITEM[id].ucCount ? ` Covers all ${ITEM[id].ucCount} Ultimate Collectors.` : ''}`,
      ...rows(c(v * levelValue(l)), c(v * levelValue(l + 1)))
    ];
  }
  if (id === 'autochamp') return ['Places your champion bet as soon as a bracket opens (picks like Auto Bet).'];
  if (id === 'bracket')
    return [
      `Opens the ${bracketName(s.brackets + 1) || 'next bracket'}: 9 more CPUs on 9 more boards, at higher stakes.`,
      `${s.brackets} of ${BRACKET_MAX} brackets open.`
    ];
  return [it.text(l)];
}
export const ITEM = Object.fromEntries(ITEMS.map(i => [i.id, i]));
// Character items: one per CPU character, registered from the catalog at start (before a save is read).
// Price by the character's strongest deck tier (rank 0 Opening … 4 Endless/World Championship); as with every income
// item, a dearer one earns more per win (power).
// Ultimate Collector characters all share one item (char_uc), priced for how many of them there are.
// Character items appear by price like every item (cheapest first, M.revealed); the old 3-wins unlock revealed the
// strong, dear characters first (user, 2026-11-26).
export const CHAR_UNLOCK = 3;
export const CHAR_ITEM = {};
// Character payouts make up for how rarely a character wins (user, 2026-11-26): ×(50% ÷ the character's average win
// chance over its own decks), never under ×1, at most ×3. Win chance by deck tier, measured over 400 recorded duels
// between random decks of every tier (android/idle_bets_record_library.mjs, 2026-11-26).
export const TIER_WIN = {
  'Opening Duel': 0.1,
  'Tier 1': 0.29,
  'Tier 2': 0.44,
  'Tier 3': 0.62,
  Endless: 0.65,
  'World Championship': 0.67
};
// The payout boost for a character whose decks have these tier labels (an unknown tier counts as 50%).
export const winBoost = labels => {
  const r = labels?.length ? labels.reduce((a, l) => a + (TIER_WIN[l] ?? 0.5), 0) / labels.length : 0.5;
  return Math.min(3, Math.max(1, 0.5 / r));
};
// Adds one "<name> Wins" item per character and one shared item for every Ultimate Collector.
// list: [{ id, name, rank, sprite, labels, uc }].
export function registerCharacters(list) {
  charOrder = null;
  const uc = list.filter(c => c.uc),
    add = it => {
      if (!ITEM[it.id]) {
        ITEMS.push(it);
        ITEM[it.id] = it;
      }
    };
  for (const c of list.filter(c => !c.uc)) {
    CHAR_ITEM[c.id] = 'char_' + c.id;
    add(
      I('char_' + c.id, 1, c.name + ' Wins', 0, 4 * 3 ** c.rank, ITEM_GROWTH, 'simple', {
        text: () => `Pays whenever ${c.name} wins a duel.`,
        show: () => true,
        portrait: c.sprite,
        charName: c.name,
        boost: winBoost(c.labels)
      })
    );
  }
  if (uc.length) {
    for (const c of uc) CHAR_ITEM[c.id] = 'char_uc';
    const rank = Math.max(...uc.map(c => c.rank));
    add(
      I('char_uc', 1, 'Ultimate Collector Wins', 0, 4 * 3 ** rank * Math.sqrt(uc.length), ITEM_GROWTH, 'simple', {
        text: () => 'Pays whenever any Ultimate Collector wins a duel.',
        show: () => true,
        portrait: uc[0].sprite,
        charName: 'an Ultimate Collector',
        ucCount: uc.length,
        boost: winBoost(uc.flatMap(c => c.labels || []))
      })
    );
  }
}
// The price of level `level` + 1 of item id before the Haggler discount (see price).
export function itemCost(id, level) {
  const it = ITEM[id];
  // Duel Speed: the first five levels are cheap (the 5th costs 50), then its ×1.8 climb continues from there.
  if (id === 'speed') return Math.ceil(50 * it.growth ** (level - 4));
  if (id === 'bracket') return bracketOpenerCost(level + 1);
  if (/^open\d$/.test(id)) return boardOpenerCost(Number(id.slice(4))); // +level keeps every price strictly rising, even while rounding would repeat a small number.
  return Math.ceil(it.base * (it.growth * (growsExp(id) ? GROWTH : 1)) ** level + level);
}
export const itemLevel = lvl;

// ---- state ----
// A new game (and a reset) starts with 5 coins.
export const START_COINS = 5;
// First-time guide (Discord 2026-11-26, Nori: a pointing-hand helper like the main game's): 0 point at a duelist,
// 1 point at an affordable upgrade, 2 done.
export const GUIDE_DONE = 2;
// A fresh save (a new game, and the base of a reset or a regress). The field names are save data.
export function newState() {
  return {
    v: 1,
    coins: START_COINS,
    earned: 0,
    spent: 0,
    items: { fee_summon: 1 },
    boards: 1,
    brackets: 0,
    stats: { bets: 0, correct: 0, slots: {}, exodia: 0, destiny: 0, champions: 0 },
    settings: { fx: 'full', infinite: false, off: {} },
    brackets_saved: [],
    deckStats: {},
    guide: 0,
    stars: 0,
    tree: {},
    regresses: 0,
    chars: {},
    lifetime: 0,
    destiny: DESTINY_FIRST - 1,
    destinyTut: false,
    roster: {},
    slots: {},
    rosterPicks: 0,
    destinyPlayed: 0,
    rosterInit: true,
    debugUsed: false,
    sleeves: [],
    charSleeve: {}
  };
}
const num = (x, d = 0) => (Number.isFinite(Number(x)) ? Number(x) : d);
// Rebuilds a save from untrusted JSON: every field checked, clamped or defaulted; unknown fields dropped.
export function sanitize(raw) {
  const s = newState();
  if (!raw || typeof raw !== 'object') return s;
  s.coins = Math.max(0, num(raw.coins, START_COINS));
  s.earned = Math.max(0, num(raw.earned));
  s.spent = Math.max(0, num(raw.spent));
  for (const it of ITEMS) {
    const v = Math.floor(num(raw.items?.[it.id]));
    if (v > 0) s.items[it.id] = Math.min(v, it.max);
  }
  s.boards = Math.min(BOARD_MAX, Math.max(1, Math.floor(num(raw.boards, 1))));
  s.brackets = Math.min(BRACKET_MAX, Math.max(0, Math.floor(num(raw.brackets))));
  if (s.boards < BOARD_MAX) s.brackets = 0;
  else s.brackets = Math.max(1, s.brackets);
  for (const k of ['bets', 'correct', 'exodia', 'destiny', 'champions'])
    s.stats[k] = Math.max(0, Math.floor(num(raw.stats?.[k])));
  for (const [k, v] of Object.entries(raw.stats?.slots || {}))
    if (/^\d$/.test(k)) s.stats.slots[k] = Math.max(0, Math.floor(num(v)));
  if (['full', 'light', 'off'].includes(raw.settings?.fx)) s.settings.fx = raw.settings.fx;
  if (raw.settings?.bgRun) s.settings.bgRun = true;
  s.settings.infinite = debugAllowed && !!raw.settings?.infinite;
  for (const k of ['scout', 'betpay', 'betfav', 'autochamp', 'autobet', 'destiny', 'fairfight', 'champstage'])
    if (raw.settings?.off?.[k]) s.settings.off[k] = true;
  if (raw.settings?.noCoins) s.settings.noCoins = true;
  if (raw.settings?.noCheerMusic) s.settings.noCheerMusic = true;
  if (raw.settings?.destinyAuto === true) s.settings.destinyAuto = true;
  if (raw.settings?.perf) s.settings.perf = true;
  {
    const f = Math.round(Number(raw.settings?.fps) / 10) * 10;
    if (f >= 30 && f < 120) s.settings.fps = f;
  } // Performance mode (idle-bets.js perf()); FPS Cap (fps(), none = 120)
  if (raw.deckStats && typeof raw.deckStats === 'object')
    for (const [k, v] of Object.entries(raw.deckStats))
      if (/^\d+:\d+$/.test(k) && Array.isArray(v) && v.length === 4)
        s.deckStats[k] = v.map(x => Math.max(0, Math.floor(num(x))));
  // Character wins come from the deck stats (older saves had no separate count).
  s.charWins = {};
  for (const [k, v] of Object.entries(s.deckStats)) addCharWin(s, Number(k.split(':')[0]), v[1]);
  s.guide = Math.max(0, Math.min(GUIDE_DONE, Math.floor(num(raw.guide))));
  if (!('guide' in raw) && s.stats.bets > 0) s.guide = GUIDE_DONE; // older saves: no guide
  s.stars = Math.max(0, Math.floor(num(raw.stars)));
  // Destiny Duel milestones already played (older saves: the ones their coins have already passed count as played).
  s.destiny =
    'destiny' in raw
      ? Math.max(0, Math.floor(num(raw.destiny)))
      : Math.max(DESTINY_FIRST - 1, Math.floor(Math.log10(Math.max(1, num(raw.coins))) + 1e-9));
  s.destinyTut = !!raw.destinyTut;
  // Saves from before 2026-11-29 kept the Destiny Duels played across a Regress: a milestone this run never reached is not
  // played (coins can't pass start + this run's earnings), so this run's Destiny Duels open again.
  if (
    'destiny' in raw &&
    s.destiny >= DESTINY_FIRST &&
    s.destiny > destinyMilestone(Math.floor(Math.log10(Math.max(1, s.earned + START_COINS)) + 1e-9))
  )
    s.destiny = DESTINY_FIRST - 1;
  // A Destiny Duel the last session left unfinished: not played, and its all-in bet comes back.
  if (raw.destinyOpen && typeof raw.destinyOpen === 'object') {
    s.destiny = Math.max(0, Math.floor(num(raw.destinyOpen.prev)));
    if (!raw.settings?.infinite) s.coins += Math.max(0, num(raw.destinyOpen.stake));
  }
  // A Destiny Duel the player said No to (user, 2026-11-30) waits on the D button across reloads, until it is played.
  s.destinyWait = Math.max(0, Math.floor(num(raw.destinyWait)));
  if (s.destinyWait <= s.destiny) s.destinyWait = 0;
  s.cheer = Math.max(0, Math.min(1, num(raw.cheer)));
  s.cheerLeft = Math.max(0, Math.min(60, num(raw.cheerLeft)));
  s.tierTip = !!raw.tierTip;
  s.tips = {};
  for (const k of ['cheer', 'fire', 'heal', 'draw', 'exodia', 'menus']) if (raw.tips?.[k]) s.tips[k] = true;
  // Roster (older saves have none: the game fills it from the characters they had upgraded, rosterInit false).
  s.roster = {};
  for (const t of ROSTER_TIERS) {
    const a = raw.roster?.[t];
    if (Array.isArray(a)) s.roster[t] = [...new Set(a.map(Number).filter(Number.isFinite))];
  }
  s.slots = {};
  for (const t of ROSTER_TIERS) {
    const v = Math.floor(num(raw.slots?.[t]));
    if (v > 0) s.slots[t] = v;
  }
  s.rosterPicks = Math.max(0, Math.min(ROSTER_TIERS.length, Math.floor(num(raw.rosterPicks))));
  s.destinyPlayed = Math.max(0, Math.floor(num(raw.destinyPlayed)));
  s.rosterInit = !!raw.rosterInit;
  s.regresses = Math.max(0, Math.floor(num(raw.regresses)));
  s.lifetime = Math.max(0, num(raw.lifetime));
  s.debugUsed = !!raw.debugUsed || !!raw.settings?.infinite;
  // Card sleeves bought here and each roster character's choice (2026-12-01); unknown or unowned choices fall back to the normal back.
  if (Array.isArray(raw.sleeves)) s.sleeves = [...new Set(raw.sleeves.map(String).filter(sleeveKeyOk))].slice(0, 400);
  earnSleeves(s);
  if (raw.charSleeve && typeof raw.charSleeve === 'object')
    for (const [id, k] of Object.entries(raw.charSleeve))
      if (/^(\d+|uc)$/.test(id) && sleeveKeyOk(String(k)) && sleeveOwned(s, String(k))) s.charSleeve[id] = String(k);
  // Seed Money used to have 4 levels; levels past the first are Nest Egg now (the root node, 2026-11-26).
  const rt = { ...(raw.tree && typeof raw.tree === 'object' ? raw.tree : {}) };
  if (num(rt.seed) > 1) {
    rt.nest = Math.max(num(rt.nest), num(rt.seed) - 1);
    rt.seed = 1;
  }
  for (const n of TREE) {
    const v = Math.floor(num(rt[n.id]));
    if (v > 0) s.tree[n.id] = Math.min(v, n.max);
  }
  if (raw.chars && typeof raw.chars === 'object')
    for (const [id, c] of Object.entries(raw.chars)) {
      if (!/^(\d+|uc)$/.test(id) || !c || typeof c !== 'object') continue;
      const o = {};
      for (const k of ['spot', 'card', 'lp', 'foe', 'fan', 'fused']) {
        const v = Math.floor(num(c[k]));
        if (v > 0) o[k] = Math.min(v, CHAR_UP[k].max);
      }
      if (c.fanOff) o.fanOff = true;
      for (const k of ['relics', 'curses'])
        if (Array.isArray(c[k])) {
          const n = {};
          o[k] = c[k]
            .filter(
              x => typeof x === 'string' && (n[x] = (n[x] || 0) + 1) <= modLimit(k === 'relics' ? 'relic' : 'curse', x)
            )
            .slice(0, 9);
        }
      if (Object.keys(o).length) s.chars[id] = o;
    }
  if (Array.isArray(raw.brackets_saved))
    s.brackets_saved = raw.brackets_saved
      .filter(b => b && Array.isArray(b.roster) && b.roster.length === ROSTER_SIZE)
      .slice(0, BRACKET_MAX);
  if (raw.pendingRun) return startRun(s); // left mid-regress: the new run starts now
  return s;
}
// True with infinite (debug) money or enough coins.
export const canAfford = (s, cost) => s.settings.infinite || s.coins >= cost;
// Pays `cost` (nothing is taken with infinite money, but s.spent still counts it); false when it cannot be afforded.
export function spend(s, cost) {
  if (!canAfford(s, cost)) return false;
  if (!s.settings.infinite) s.coins -= cost;
  s.spent += cost;
  return true;
}
// ---- Roster (the user, Discord #shadow-betting 2026-11-27): characters are collected, not revealed. The first four
// Destiny Duels each let you choose a duelist from one tier (Tier 1, Tier 2, Tier 3, Endless); your bet rides on them and
// a win puts them in that tier of your roster, where you can upgrade them. Roster duelists come up in at least 1 of 10
// duels. After the 5th Destiny Duel you can buy more slots per tier and choose who fills them. ----
export const ROSTER_TIERS = ['Tier 1', 'Tier 2', 'Tier 3', 'Endless'];
export const ROSTER_SHORT = { 'Tier 1': 'T1', 'Tier 2': 'T2', 'Tier 3': 'T3', Endless: 'Endless' };
export const SLOTS_AFTER = 5;
const SLOT_BASE = { 'Tier 1': 1e7, 'Tier 2': 1e9, 'Tier 3': 1e11, Endless: 1e13 };
// The character ids in tier t of the roster.
export const rosterOf = (s, t) => s.roster?.[t] || [];
// Character upgrades only touch the deck of the tier they joined your roster in (user, 2026-11-29): a seat is upgraded when
// its tier label is a roster tier that holds this character.
export const upgraded = (s, id, label) =>
  id != null &&
  !!label &&
  (CHAR_ITEM[id] === 'char_uc'
    ? rosterOf(s, label).some(x => CHAR_ITEM[x] === 'char_uc')
    : rosterOf(s, label).includes(Number(id))); // Ultimate Collectors share one item
// The roster tier that holds character id, or null.
export const rosterTierOf = (s, id) => ROSTER_TIERS.find(t => rosterOf(s, t).includes(Number(id))) || null;
export const inRoster = (s, id) => ROSTER_TIERS.some(t => rosterOf(s, t).includes(Number(id)));
// True when a roster character is paid through shop item itemId (every Ultimate Collector shares 'char_uc').
const itemInRoster = (s, itemId) =>
  ROSTER_TIERS.some(t => rosterOf(s, t).some(id => (CHAR_ITEM[id] || 'char_' + id) === itemId));
// The tier the next Destiny Duel pick fills, or null once all four are picked.
export const rosterPickTier = s => ROSTER_TIERS[s.rosterPicks || 0] || null;
// Slots in tier t: 1 once its Destiny Duel pick is done, plus the slots bought.
export const slotCap = (s, t) => (ROSTER_TIERS.indexOf(t) < (s.rosterPicks || 0) ? 1 : 0) + (s.slots?.[t] || 0);
export const openSlots = (s, t) => Math.max(0, slotCap(s, t) - rosterOf(s, t).length);
// Extra slots go on sale after SLOTS_AFTER Destiny Duels.
export const slotsUnlocked = s => (s.destinyPlayed || 0) >= SLOTS_AFTER;
// Each extra slot in a tier costs 100 times the last (SLOT_BASE for the first), less the Haggler discount.
export const slotCost = (s, t) => Math.ceil(SLOT_BASE[t] * 100 ** (s.slots?.[t] || 0) * discount(s));
// Buys one more slot in tier t; false when slots are locked or it cannot be afforded.
export function buySlot(s, t) {
  if (!slotsUnlocked(s) || !ROSTER_TIERS.includes(t)) return false;
  if (!spend(s, slotCost(s, t))) return false;
  (s.slots ??= {})[t] = (s.slots[t] || 0) + 1;
  return true;
}
// Puts character id in an open slot of tier t; false when the tier is full or already holds it.
export function rosterAdd(s, t, id) {
  id = Number(id);
  if (!ROSTER_TIERS.includes(t) || openSlots(s, t) < 1 || rosterOf(s, t).includes(id)) return false;
  ((s.roster ??= {})[t] ??= []).push(id);
  return true;
}
// A Destiny Duel pick that won: the duelist joins that tier and the next pick moves to the next tier.
export function rosterWin(s, t, id) {
  if (rosterPickTier(s) !== t) return false;
  s.rosterPicks = (s.rosterPicks || 0) + 1;
  return rosterAdd(s, t, id);
}

// ---- Card sleeves for roster characters (user, 2026-12-01: "make them selectable in the character roster and make them cost
// money to unlock with the more difficult achievements in the main game costing more money to unlock than the easier ones.
// The cheapest sleeves should be 1M, the most expensive 1Qu"). The main game's sleeves (sleeves.js keys: a card sleeve id
// from data/card-sleeves.json, or a playable character's index as digits for a duelist sleeve) are bought here with Shadow
// Betting money, never with main-game progress, and each roster character's page picks the sleeve their cards show on the
// boards. Shadow Betting has no "Qu": its 1e15 is "Qa" (SUFFIX below), so the dearest sleeve is 1Qa = 1e15.
// Price tiers, hand-ordered from how hard each sleeve's main-game unlock is (no global unlock rates exist to rank them):
// tier k costs 10^(6+k), log-even from 1M (tier 0) to 1Qa (tier 9). Bought sleeves and the choices are permanent unlocks,
// like the roster: they survive Regress (startRun keeps them); only Reset clears them. No Haggler discount.
export const SLEEVE_MIN = 1e6,
  SLEEVE_MAX = 1e15;
export const SLEEVE_FREE = [
  'rogue-duelist',
  'millennium-trials',
  'rogue-duelist-purple',
  'rogue-duelist-logo',
  'rogue-duelist-logo-pikeru',
  'rogue-duelist-red',
  'rogue-duelist-checkered'
]; // everyone's from the start in the main game: free here too
const SLEEVE_TIERS = [
  // 0 · 1M: one ordinary duel or the tutorial
  [
    'kuriboh',
    'blue-eyes-white-dragon',
    'thousand-dragon',
    'petit-dragon',
    'ojama-yellow',
    'dark-magician',
    'harpie-lady-1',
    'red-eyes-black-dragon',
    'flame-swordsman'
  ],
  // 1 · 10M: a few duels' worth, or one less common finish
  [
    'jar-of-greed',
    'gaia-the-fierce-knight',
    'inaba-white-rabbit',
    'marshmallon',
    'thousand-dragon-2',
    'blue-eyes-white-dragon-2',
    'dark-magician-girl-2',
    'mokey-mokey',
    'mudora',
    'man-eater-bug'
  ],
  // 2 · 100M: two run wins, small lifetime counts, deck-specific feats
  [
    'twin-headed-thunder-dragon',
    'change-of-heart',
    'dark-magician-girl',
    'dark-magician-2',
    'celtic-guardian',
    'ancient-golem',
    'thousand-dragon-3',
    'insect-queen',
    'mobius-the-frost-monarch',
    'embodiment-of-apophis',
    'happy-lover',
    'summoned-skull',
    'time-wizard',
    'black-luster-soldier',
    'monster-reborn',
    'pot-of-greed-2',
    'harpie-lady-sisters',
    'scapegoat',
    'obelisk-the-tormentor',
    'polymerization-2',
    'kozaky',
    'nimble-momonga'
  ],
  // 3 · 1B: rarer one-duel feats, mid lifetime counts, boss rematches, one-run conditions
  [
    'dark-magician-3',
    'celtic-guardian-2',
    'ancient-golem-2',
    'thousand-dragon-4',
    'red-eyes-black-dragon-2',
    'harpie-lady-2',
    'black-luster-soldier-2',
    'polymerization',
    'penguin-soldier',
    'sasuke-samurai',
    'sasuke-samurai-2',
    'slate-warrior',
    'magician-of-faith',
    'the-inexperienced-spy',
    'delinquent-duo',
    'super-robolady',
    'morphing-jar',
    'mask-of-dispel',
    'castle-of-dark-illusions',
    'masked-beast-des-gardius',
    'orgoth-the-relentless',
    'pumpking-the-king-of-ghosts',
    'thunder-dragon',
    'gogiga-gagagigo',
    'jinzo',
    'gearfried-the-iron-knight',
    'gemini-elf',
    'xyz-dragon-cannon',
    'petit-angel',
    'jerry-beans-man',
    'toon-world',
    'necrovalley',
    'raigeki',
    'heavy-storm',
    'mirror-force',
    'chaos-emperor-dragon-envoy-of-the-end',
    'magic-cylinder',
    'meteor-black-dragon',
    'black-skull-dragon',
    'blue-eyes-ultimate-dragon',
    'dark-necrofear',
    'vampire-genesis',
    'gandora-the-dragon-of-destruction',
    'fortress-whale',
    'swords-of-revealing-light'
  ],
  // 4 · 10B: big boss monsters on the field, long lifetime counts, odd decks, CL -1
  [
    'celtic-guardian-3',
    'harpie-lady-3',
    'relinquished',
    'polymerization-3',
    'nightmare-penguin',
    'super-roboyarou',
    'book-of-moon',
    'allure-of-darkness',
    'sasuke-samurai-4',
    'buster-blader',
    'time-wizard-2',
    'mokey-mokey-2',
    'mokey-mokey-smackdown',
    'xyz-dragon-cannon-2',
    'spirit-reaper',
    'watapon',
    'petit-moth',
    'gravekeepers-visionary',
    'guardian-angel-joan',
    'shinato-king-of-a-higher-plane',
    'valkyrion-the-magna-warrior',
    'big-shield-gardna',
    'pot-of-greed',
    'banisher-of-the-light',
    'destiny-board',
    'barrel-dragon',
    'card-of-sanctity',
    'gate-guardian',
    'five-headed-dragon',
    'exodia-necross',
    'dark-magician-of-chaos',
    'horus-the-black-flame-dragon-lv8',
    'ultimate-insect-lv7',
    'slifer-the-sky-dragon',
    'obnoxious-celtic-guard'
  ],
  // 5 · 100B: Exodia, late-boss rematches, 10 duelists, several Tag or CL -1 runs, Loop 3
  [
    'black-luster-soldier-3',
    'xyz-dragon-cannon-3',
    'gemini-elf-2',
    'baby-dragon',
    'dark-ruler-ha-des',
    'divine-serpent-geh',
    'exodia-the-forbidden-one',
    'black-luster-soldier-envoy-of-the-beginning',
    'saggi-the-dark-clown',
    'la-jinn',
    'lava-golem',
    'millennium-golem',
    'the-seal-of-orichalcos',
    'cosmo-queen'
  ],
  // 6 · 1T: 15-20 duelists, CL 2+ with 5, 75-100 relic fusions, 60-turn wins
  [
    'xyz-dragon-cannon-4',
    'vw-tiger-catapult',
    'perfectly-ultimate-great-moth',
    'dark-paladin',
    'dark-paladin-2',
    'dark-magician-knight'
  ],
  // 7 · 10T: a Challenge Level 6 run (every duelist sleeve, SLEEVE_DUELIST_TIER), 30 duelists, 150 relic fusions
  ['vwxyz-dragon-catapult-cannon', 'blue-eyes-shining-dragon'],
  // 8 · 100T: every duelist, three different Divine-Beasts at once
  ['dragon-master-knight', 'the-winged-dragon-of-ra'],
  // 9 · 1Qa: CL 6 with every duelist
  ['rainbow']
];
// Earned, never sold (user, 2026-12-01: Solid Gold "100T like the main game"): owned once this save's lifetime earnings reach
// 100T, the measure the main game's rule is told (sleeveLifetime: a save that ever used debug money never earns it). Once
// earned it is written into s.sleeves (earnSleeves), so it stays through Regress, Reset aside.
const SLEEVE_EARNED = new Map([['solid-gold', s => sleeveLifetime(s) >= SLEEVE_LIFETIME]]);
// True for a sleeve that is earned, never sold.
export const sleeveEarnedOnly = key => SLEEVE_EARNED.has(String(key ?? ''));
// Writes newly earned sleeves into s.sleeves; returns their keys.
export function earnSleeves(s) {
  const added = [];
  for (const [k, ok] of SLEEVE_EARNED)
    if (ok(s) && !(s.sleeves || []).includes(k)) {
      (s.sleeves ??= []).push(k);
      added.push(k);
    }
  return added;
}
export const SLEEVE_DUELIST_TIER = 7,
  SLEEVE_TIER_COUNT = SLEEVE_TIERS.length;
// Deds' second batch (2026-12-07), tiers 0-5 by count: runs lost before the first boss 1/2-3/5-7/10, first boss 1/3/5-7/
// 10-16/20-30/40-50, second boss 1/2/5 from tier 1, final boss 1/2/5 from tier 2, a loss to a duelist tier 1, wins against
// a duelist 1/2-3/5/10 in tiers 1/2/3/4.
const SLEEVE_TIERS_DEC7 = [
  ['manga-back-blue', 'book-of-eclipse'],
  [
    'manga-back-magenta',
    'manga-back-yellow',
    'book-of-lunar-eclipse',
    'armed-dragon-lv3',
    'stray-lambs',
    'garnecia-elefantis',
    'dark-attribute',
    'penguin-soljersey',
    'cannon-soljersey',
    'heart-of-gaia',
    'gyakutenno-megami',
    'harpie-lady-sisters-2',
    'mystical-shine-ball',
    'fire-attribute',
    'bean-soldier',
    'light-of-judgment',
    'wind-attribute',
    'water-attribute',
    'dark-hole',
    'crush-card-virus',
    'perfect-machine-king',
    'barox',
    'yami',
    'drop-off',
    'earth-attribute',
    'light-attribute',
    'thestalos-the-firestorm-monarch',
    'battle-footballer',
    'gagagigo',
    'gadget-trio'
  ],
  [
    'manga-back-grey',
    'manga-back-brown',
    'doitsu',
    'soitsu',
    'armed-dragon-lv5',
    'obelisk-card-back',
    'vorse-raider',
    'chu-ske-the-mouse-fighter',
    'chu-ske-the-mouse-fighter-2',
    'knights-title',
    'graverobber',
    'book-of-life',
    'penguin-knight',
    'maju-garzett',
    'foolish-burial',
    'masaki-the-legendary-swordsman',
    'blade-knight',
    'shapesnatch',
    'bean-soljersey',
    'rain-of-mercy',
    'magical-labyrinth',
    'magician-of-black-chaos',
    'the-legendary-fisherman',
    'blue-eyes-toon-dragon',
    'deck-devastation-virus',
    'master-of-oz',
    'ojama-king',
    'reaper-of-the-cards',
    'chaos-sorcerer',
    'comrade-swordsman-of-landstar',
    'gravity-bind',
    'graceful-charity',
    'graceful-charity-2',
    'space-mambo',
    'tiger-axe',
    'gaia-the-fierce-knight-2',
    'mystic-swordsman-lv2',
    'mystic-swordsman-lv4',
    'reshef-the-dark-being'
  ],
  [
    'anime-back',
    'treaty-on-uniform-nomenclature',
    'triggered-summon',
    'cosmos-channeling',
    'armed-dragon-lv7',
    'slifer-card-back',
    'vorse-raider-2',
    'doriado',
    'great-maju-garzett',
    'jinzo-2',
    'blade-knight-2',
    'monster-reborn-2',
    'mind-control',
    'harpies-feather-duster',
    'ryu-ran',
    'horus-the-black-flame-dragon-lv6',
    'soul-release',
    'destroyer-golem',
    'the-creator',
    'aqua-madoor',
    'thunder-nyan-nyan',
    'nobleman-eater-bug',
    'possessed-dark-soul',
    'final-flame',
    'gaia-the-fierce-knight-3',
    'silent-swordsman-lv3'
  ],
  [
    'law-of-the-cosmos',
    'eye-of-illusion',
    'witness-of-the-dragon-destroyer',
    'ra-card-back',
    'gren-maju-da-eiza',
    'launcher-spider',
    'rocket-warrior',
    'triangle-power',
    'makiu-the-magical-mist',
    'wild-natures-release',
    'granmarg-the-rock-monarch',
    'neo-aqua-madoor',
    'thunder-nyan-nyan-2',
    'petit-moth-2',
    'zaborg-the-thunder-monarch',
    'emblem-of-dragon-destroyer',
    'silent-swordsman-lv5'
  ],
  ['sentence-of-doom', 'book-of-taiyou']
];
const SLEEVE_TIER_OF = new Map(
  SLEEVE_TIERS.flatMap((ids, t) => ids.map(id => [id, t])).concat(
    SLEEVE_TIERS_DEC7.flatMap((ids, t) => ids.map(id => [id, t]))
  )
);
// A sleeve key: a duelist id (up to 4 digits) or a card sleeve's key.
export const sleeveKeyOk = k => typeof k === 'string' && /^(\d{1,4}|[a-z0-9-]{1,64})$/.test(k);
const isDuelistSleeve = k => /^\d+$/.test(k);
// -1 free, 0-9 a price tier, null unknown (a sleeve added to the game later and not ranked here: not sold).
export function sleeveTier(key) {
  key = String(key ?? '');
  if (!sleeveKeyOk(key)) return null;
  if (SLEEVE_FREE.includes(key)) return -1;
  if (isDuelistSleeve(key)) return SLEEVE_DUELIST_TIER;
  return sleeveEarnedOnly(key) ? SLEEVE_TIERS.length - 1 : (SLEEVE_TIER_OF.get(key) ?? null);
} // earned ones sort with the top tier
// The price of sleeve tier t: SLEEVE_MIN times 10 per tier; free below tier 0.
export const sleeveTierPrice = t => (t < 0 ? 0 : SLEEVE_MIN * 10 ** t);
// The sleeve's price, or null when it is not sold.
export function sleevePrice(key) {
  const t = sleeveTier(key);
  return t == null || sleeveEarnedOnly(key) ? null : sleeveTierPrice(t);
} // null: not for sale
// Free, bought or earned.
export const sleeveOwned = (s, key) => {
  key = String(key ?? '');
  return sleeveTier(key) === -1 || (s.sleeves || []).includes(key) || !!SLEEVE_EARNED.get(key)?.(s);
};
// Buys a sleeve that is sold and not owned yet; false otherwise or when it cannot be afforded.
export function buySleeve(s, key) {
  key = String(key ?? '');
  const p = sleevePrice(key);
  if (p == null || sleeveOwned(s, key)) return false;
  if (!spend(s, p)) return false;
  (s.sleeves ??= []).push(key);
  return true;
}
// A roster character's sleeve (Ultimate Collectors share one page, so one choice). '' or null: the normal card back.
export function setCharSleeve(s, id, key) {
  const c = charKey(id);
  key = key == null ? '' : String(key);
  if (key && !sleeveOwned(s, key)) return false;
  s.charSleeve ??= {};
  if (key) s.charSleeve[c] = key;
  else delete s.charSleeve[c];
  return true;
}
// The roster character's chosen sleeve while it is still owned, else null.
export const charSleeve = (s, id) => {
  const k = s.charSleeve?.[charKey(id)];
  return k && sleeveOwned(s, k) ? k : null;
};

// ---- Destiny Duel (user, 2026-11-26): the first time your coins reach each power of 100 up to 100M (100, 10K, 1M, 100M),
// then each power of 1000 after it (100B, 100T, ...), a forced duel where you bet everything you hold on one duelist; a
// right call pays a flat 5x, whatever you own. ----
export const DESTINY_FIRST = 2,
  DESTINY_PAYOUT = 5;
// ---- Cheer bar (user, 2026-11-28): taps on the duels fill it (150 taps at first), the Crowd upgrade fills it by itself, a
// little and then more and more; full, it doubles all income for 10 s (Encore: longer), then empties (Afterglow keeps some). ----
const cl = (s, id) => s.items?.[id] || 0;
// 50 taps fill the bar at first (was 150; itch.io feedback 2026-11-29: "takes way too many clicks").
export const tapFill = s => (1 / 50) * (1 + 0.25 * cl(s, 'cheer_tap'));
// Crowd: bar fill per second, rising a little faster than its level.
export const autoFill = s => {
  const l = cl(s, 'cheer_auto');
  return l ? 0.0003 * l * 1.08 ** l : 0;
}; // per second (much slower, user 2026-11-29)
// Seconds of boosted income once the bar fills.
export const cheerTime = s => 10;
// Afterglow: the part of the bar kept when the boost ends (10% per level).
export const cheerKeep = s => 0.1 * cl(s, 'cheer_keep');
export const CHEER_MULT = 2;
// Sleight of Hand: level l taps every (11-l)th cheat icon by itself (level 10: every one).
export const autoCheatEvery = s => {
  const l = Math.min(10, cl(s, 'cheer_cheat'));
  return l ? 11 - l : 0;
};
const ordinal = n =>
  n +
  (n % 10 === 1 && n % 100 !== 11
    ? 'st'
    : n % 10 === 2 && n % 100 !== 12
      ? 'nd'
      : n % 10 === 3 && n % 100 !== 13
        ? 'rd'
        : 'th');
// "every" or "every 7th" ... for the Sleight of Hand text.
const autoCheatText = l => {
  const n = 11 - Math.min(10, l);
  return n <= 1 ? 'every' : 'every ' + ordinal(n);
};
const cap = t => t[0].toUpperCase() + t.slice(1);
export const tapCoins = s => cl(s, 'cheer_coin'); // Applause: coins per cheer tap
export const cheerBoost = s => Math.round(CHEER_MULT * (1 + 0.1 * Math.min(100, cl(s, 'cheer_long'))) * 10) / 10; // x2, +10% per Encore level (up to +1000%)
// The cheer multiplier now: cheerBoost while the boost runs, else 1.
export const cheerMult = s => ((s.cheerLeft || 0) > 0 ? cheerBoost(s) : 1);
// Advances the bar by dt seconds; returns 'start' when it fills up and 'end' when the double income runs out.
export function cheerTick(s, dt) {
  if ((s.cheerLeft || 0) > 0) {
    s.cheerLeft -= dt;
    if (s.cheerLeft <= 0) {
      s.cheerLeft = 0;
      s.cheer = cheerKeep(s);
      return 'end';
    }
    return null;
  }
  s.cheer = Math.min(1, (s.cheer || 0) + autoFill(s) * dt);
  if (s.cheer >= 1) {
    s.cheer = 0;
    s.cheerLeft = cheerTime(s);
    return 'start';
  }
  return null;
}
// One tap on a duel: fills the bar by tapFill (ignored while the boost runs); returns 'start' when it fills.
export function cheerTap(s) {
  if ((s.cheerLeft || 0) > 0) return null;
  s.cheer = Math.min(1, (s.cheer || 0) + tapFill(s));
  if (s.cheer >= 1) {
    s.cheer = 0;
    s.cheerLeft = cheerTime(s);
    return 'start';
  }
  return null;
}
// ---- Cheats (user, 2026-11-28): icons that pop up during a duel you bet on. Fire: 500 damage to the opponent; Cross: your
// duelist gains 500 LP (each about once every 2 turns); Hand: your duelist draws 1 card (rarer). Each applies at the next
// phase change; the duel is recorded again from the same seed with the cheat in it. ----
// How strong a cheat is: Fire/Heal 500 + 100 per Wildfire/Second Breath level; Draw 1 + 1 per Deep Pockets level.
export const cheatAmount = (s, kind) =>
  kind === 'fire'
    ? 500 + 100 * cl(s, 'cheer_burn')
    : kind === 'heal'
      ? 500 + 100 * cl(s, 'cheer_mend')
      : kind === 'draw'
        ? 1 + cl(s, 'cheer_draw')
        : 0;
export const CHEATS = {
  fire: { label: 'Fire', chance: 0.25, text: '500 damage' },
  heal: { label: 'Heal', chance: 0.25, text: '+500 LP' }, // 500 each (user, 2026-11-29)
  draw: { label: 'Draw', chance: 0.08, text: '+1 card' },
  exodia: { label: 'Exodia', chance: 0, text: 'instant win' }
}; // Exodia is not rolled: about 1 bet duel in 20 gets one, at a random moment (user, 2026-11-29)
export const EXODIA_CHANCE = 1 / 20;
// Applied at the first phase start after the moment of the tap (turn c.turn, phase c.phase): practically at once, since
// the board waits for the new recording (user, 2026-11-29: heals happen instantly).
export function cheatScript(c) {
  const n = Math.max(1, Math.floor(Number(c.amt) || (c.kind === 'draw' ? 1 : 500)));
  const op =
      c.kind === 'exodia'
        ? `Duel.SetLP(${1 - c.p},0)`
        : c.kind === 'draw'
          ? `Duel.Draw(${c.p},${n},REASON_EFFECT)`
          : c.kind === 'heal'
            ? `Duel.Recover(${c.p},${n},REASON_EFFECT)`
            : `Duel.Damage(${1 - c.p},${n},REASON_EFFECT)`,
    T = Number(c.turn) || 0,
    PH = Number(c.phase) || 0;
  return `do local done=false local list={PHASE_DRAW,PHASE_STANDBY,PHASE_MAIN1,PHASE_BATTLE_START,PHASE_MAIN2,PHASE_END} for i=1,6 do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START+list[i]) e:SetCondition(function() return not done and (Duel.GetTurnCount()>${T} or (Duel.GetTurnCount()==${T} and Duel.GetCurrentPhase()>${PH})) end) e:SetOperation(function(e) done=true ${op} end) Duel.RegisterEffect(e,${c.p}) end end`;
}
// Rolled at every phase change (about 6 a turn), so icons pop up at random moments all through a duel.
export const CHEAT_ROLLS_PER_TURN = 6;
// One roll (per turn; divide the odds by CHEAT_ROLLS_PER_TURN for a roll per phase): which cheat icon (if any) pops up.
export function cheatRoll(r = Math.random()) {
  let acc = 0;
  for (const [k, c] of Object.entries(CHEATS)) {
    acc += c.chance;
    if (r < acc) return k;
  }
  return null;
}
// The highest milestone at or below 10^k (its power of ten).
export const destinyMilestone = k => (k < DESTINY_FIRST ? 0 : k <= 8 ? k - (k % 2) : 8 + 3 * Math.floor((k - 8) / 3));
// Settings › Gameplay › Destiny Duels (user, 2026-11-30: "add a toggle in shadowbetting settings that can turn off destiny duels"):
// on by default; off, none starts and betting goes on. Milestones passed meanwhile are not played, so turning them back on
// starts the one the coins have reached.
export const destinyOn = s => !s.settings?.off?.destiny;
// Settings › Gameplay › Auto-play Destiny Duels (itch.io request, 2026-12-07: "make Destiny Duels automatic again"): off by
// default (you play them yourself). On, the CPU plays your duelist too: a recorded CPU vs CPU duel, same decks, seed and
// upgrades as the one you would play (idle-bets.js DestinyDuel.autoPlay), settled the same way. Only in this save.
export const destinyAuto = s => !!s.settings?.destinyAuto;
// The Destiny Duel milestone to play now (a power of ten the coins have reached and not played yet), or 0. Infinite
// money never triggers one.
export const destinyDue = s => {
  if (s.settings?.infinite || !destinyOn(s) || !(s.coins >= 10 ** DESTINY_FIRST)) return 0;
  const m = destinyMilestone(Math.floor(Math.log10(s.coins) + 1e-9));
  return m > (s.destiny || DESTINY_FIRST - 1) ? m : 0;
};
// Debug Infinite money: this run's earnings still grow (the shop reveals and Regress work for testing), lifetime does not.
export function earn(s, amount) {
  if (!(amount > 0)) return 0;
  s.coins += amount;
  s.earned += amount;
  if (s.settings?.infinite) {
    s.debugUsed = true;
    return amount;
  }
  s.lifetime = (s.lifetime || 0) + amount;
  return amount;
}
// Bought one-time items leave the shop, except automation ones (keep), which stay with an ON/OFF switch.
// An item appears once you have earned half its first price (Cookie Clicker reveals a building as you near its price),
// so a new game starts with only Lucky Calls and Summon Fees; owned items always stay.
export const REVEAL = 0.5;
// Characters come one at a time (user, 2026-11-26: "revealed much more slowly"): in price order (then name), the k-th
// needs CHAR_REVEAL × CHAR_STEP^k earned in total (200, 320, 512… about 12 by 56K, 20 by 2.4M, all by ~300M).
export const CHAR_REVEAL = 200,
  CHAR_STEP = 1.6;
let charOrder = null;
// A character item's place in price order (then name); recomputed after registerCharacters.
const charIndex = id => {
  if (!charOrder) {
    charOrder = new Map(
      ITEMS.filter(i => /^char_/.test(i.id))
        .sort(
          (a, b) =>
            itemCost(a.id, 0) - itemCost(b.id, 0) ||
            String(a.charName || a.name).localeCompare(String(b.charName || b.name))
        )
        .map((i, k) => [i.id, k])
    );
  }
  return charOrder.get(id) ?? 0;
};
// Total earnings before that character could show (see CHAR_REVEAL).
const charThreshold = id => CHAR_REVEAL * CHAR_STEP ** charIndex(id);
// Whether an item shows in the shop: owned, Lucky Calls 1, or enough earned (REVEAL of its first price, less with Fast
// Learner). A character shows only once in the roster.
export const revealed = (s, it) => {
  if (/^char_/.test(it.id)) return itemInRoster(s, it.id); // characters: only the roster
  const e = (s.earned || 0) / revealFactor(s);
  return (
    lvl(s, it.id) > 0 ||
    it.id === 'calls1' ||
    (e >= itemCost(it.id, 0) * REVEAL && (!/^char_/.test(it.id) || e >= charThreshold(it.id)))
  );
};
// The shop's items now: from an open board's set, past their show() milestone, revealed, and not a one-time opener
// already bought.
export const visibleItems = s =>
  ITEMS.filter(
    it =>
      it.set <= Math.max(s.boards, s.brackets ? 9 : 0) &&
      it.show(s) &&
      revealed(s, it) &&
      !(it.kind === 'opener' && !it.keep && lvl(s, it.id) >= it.max)
  );
// Owned and not switched off in Settings.
export const isOn = (s, id) => lvl(s, id) > 0 && !s.settings?.off?.[id];
// Buying returns what changed so the screen can react ('board', 'bracket' or null).
// What an item costs you now: its price less the skill tree's Haggler discount.
export const price = (s, id, level) => Math.max(1, Math.ceil(itemCost(id, level) * discount(s)));
// Buys the next level of item id: { kind: 'board' | 'bracket' | 'item', cost }, or null when it cannot.
export function buy(s, id) {
  const it = ITEM[id],
    level = lvl(s, id);
  if (!it || level >= it.max || !it.show(s)) return null;
  const cost = price(s, id, level);
  if (!spend(s, cost)) return null;
  s.items[id] = level + 1;
  if (/^open\d$/.test(id)) {
    s.boards = Math.max(s.boards, Number(id.slice(4)));
    if (s.boards >= BOARD_MAX) {
      s.brackets = Math.max(1, s.brackets);
      return { kind: 'bracket', cost };
    }
    return { kind: 'board', cost };
  }
  if (id === 'bracket') {
    s.brackets = Math.min(BRACKET_MAX, s.brackets + 1);
    return { kind: 'bracket', cost };
  }
  return { kind: 'item', cost };
}

// ---- what things pay ----
export const speedOf = s => speedAt(lvl(s, 'speed'));
// Milliseconds between Auto Bet picks; 0 while it is off.
export const autoInterval = s => (isOn(s, 'autobet') ? autoSeconds(lvl(s, 'autobet')) * 1000 : 0);
const TIER_RANK = { 'Opening Duel': 0, 'Tier 1': 1, 'Tier 2': 2, 'Tier 3': 3, Endless: 4, 'World Championship': 4 };
// Strength order of a deck tier label (an unknown label ranks as Tier 2).
export const tierRank = label => TIER_RANK[label] ?? 2;
// What backing this duelist pays you if they win: the correct call plus their character Payout, raised by their tier's
// upgrade (Payout Sense; user, 2026-11-27: "whichever duelist would gain you the most from payout upgrades + tier upgrades").
export const winValue = (s, seat, level = 1, slot = 1) => {
  if (!seat) return 0;
  const it = seat.id != null && upgraded(s, seat.id, seat.label) ? CHAR_ITEM[seat.id] || 'char_' + seat.id : null;
  return withTierBonus(
    s,
    { winner: 0, winnerTier: seat.label || '' },
    { total: correctPayout(s, slot, level) + (it ? charWinPay(s, seat.id, lvl(s, it)) : 0), parts: [] }
  ).total;
};
// The board header's "win" (Discord, 2026-12-01: "should actually reflect how much you'd be winning exactly, with the character
// and tier bonuses applied"): winValue for the backed duelist; before a pick, both duelists' values, lowest first.
export const winRange = (s, seats, level = 1, slot = 1) => {
  const v = (seats || []).filter(Boolean).map(x => winValue(s, x, level, slot));
  return v.length ? [Math.min(...v), Math.max(...v)] : [correctPayout(s, slot, level), correctPayout(s, slot, level)];
};
// The seat Auto Bet backs (0 or 1): Fan Club first, then Favourite, Scouting Report, Payout Sense, else random.
export function autoPick(s, seats, random = Math.random, { level = 1, slot = 1 } = {}) {
  // Fan Club: back the character you upgraded; if both are, the one with the higher Payout level.
  const fan = seats.map(x =>
    x && upgraded(s, x.id, x.label) && charUps(s, x.id).fan && !charUps(s, x.id).fanOff
      ? 1 + lvl(s, CHAR_ITEM[x.id] || 'char_' + x.id)
      : 0
  );
  if (fan[0] !== fan[1]) return fan[0] > fan[1] ? 0 : 1;
  if (isOn(s, 'betfav')) {
    const v = seats.map(x => (x && upgraded(s, x.id, x.label) ? charInvest(s, x.id) : 0));
    if (v[0] !== v[1]) return v[0] > v[1] ? 0 : 1;
  }
  // Scouting Report comes before Payout Sense, so switching it off is a real choice (user, 2026-11-27).
  if (isOn(s, 'scout')) {
    const a = tierRank(seats[0].label),
      b = tierRank(seats[1].label);
    if (a !== b) return a > b ? 0 : 1;
  }
  if (isOn(s, 'betpay')) {
    const v = seats.map(x => winValue(s, x, level, slot));
    if (Math.abs(v[0] - v[1]) > 1e-9 * Math.max(v[0], v[1])) return v[0] > v[1] ? 0 : 1;
  }
  return random() < 0.5 ? 0 : 1;
}
// High Roller: everything x2 per level.
export const multiplier = s => 2 ** lvl(s, 'highroller');
// Coins one Calls level adds per correct call on board k: 1 on board 1, a quarter of the board's payout after.
export const callUnit = k => (k === 1 ? 1 : boardPayout(k) * 0.25);
// Every Calls item: +callUnit per correct call at level 1, each level worth 15% more than the one before.
export function callsBonus(slot, l) {
  return levelValue(l) * callUnit(slot);
}
// What a correct call pays on board `slot` played at `level`: the board payout plus the slot's Calls bonus scaled to
// that level, times High Roller, Interest and the Stakes node (+25% a level).
export const correctPayout = (s, slot, level) =>
  (boardPayout(level) + (callsBonus(slot, lvl(s, 'calls' + slot)) * levelScale(level)) / levelScale(slot)) *
  multiplier(s) *
  interest(s) *
  (1 + 0.25 * tl(s, 'stakes'));
// The dearer an income item's first purchase, the more each level earns: (first price / 15)^POWER, never under 1.
// POWER = ln 10 / ln BOARD_RATIO: each board's item set (35× dearer) earns 10× the last, exactly like the stakes. With 0.75
// (≈14× per set) late items out-earned the boards and the economy ran away (headless playtest, 2026-11-26).
const POWER_REF = 15,
  POWER = Math.log(10) / Math.log(BOARD_RATIO),
  powerCache = new Map();
export function power(id) {
  if (!powerCache.has(id)) powerCache.set(id, Math.max(1, (itemCost(id, 0) / POWER_REF) ** POWER));
  return powerCache.get(id);
}
// The base jackpot of a win kind ('exodia', 'stinker', 'deckout', 'special') at the owned item level; payouts apply
// the multipliers.
export function jackpotBase(kind, s) {
  const l = lvl(s, kind);
  // Deck-outs pay Exodia's starting jackpot by default; the Deck-Out Jackpot item adds to it (Thronior, Discord 2026-11-26:
  // "by default, kind of like the exodia and destiny board jackpots ... the upgrade should just increase that amount").
  if (kind === 'deckout') return 50 * power('exodia') + 50 * levelValue(l) * power('deckout');
  if (kind === 'special') return 200 * power('exodia') + 200 * levelValue(l) * power('special'); // alternate wins: the same idea
  return (kind === 'exodia' || kind === 'stinker' ? 50 * 2 ** l : 0) * power(kind);
}
// Income from one replayed frame's events on a board of this level.
// Items pay the same on every board (like Cookie Clicker buildings, a new board never multiplies the old items);
// only the bets and the Calls items grow with a board's stakes. High Roller multiplies everything.
export const itemScale = s => multiplier(s) * interest(s);
// Coins from one frame's events through the Card Fees items (summons, attacks, activations, destruction, LP changes).
export function eventIncome(s, events, level) {
  let total = 0;
  const scale = itemScale(s),
    f = (id, v) => {
      const l = lvl(s, id);
      return l ? levelValue(l) * v * power(id) : 0;
    };
  for (const e of events) {
    if (e[0] === 's' || e[0] === 'f') {
      total += f('fee_summon', 0.1);
      if (e[0] === 'f') total += f('fee_fusion', 1);
    } else if (e[0] === 'a') {
      total += f('fee_attack', 0.1);
      if (e[3] === -1) total += f('fee_direct', 0.5);
    } else if (e[0] === 'x' && (e[4] ?? 4) === 4) total += f('fee_destroy', 0.2);
    else if (e[0] === 'c') {
      if (e[3] === 2) total += f('fee_spell', 0.1);
      else if (e[3] === 4) total += f('fee_trap', 0.2);
    } else if (e[0] === 'l') {
      if (e[2] < 0) total += f('fee_damage', 0.2 * (-e[2] / 1000));
      else total += f('fee_heal', 0.5 * (e[2] / 1000));
    }
  }
  return total * scale;
}
// The tier item key of a deck label ('Tier 1 ...' gives 'tier1'), null for other labels.
export const tierKey = label =>
  /^Tier 1/.test(label)
    ? 'tier1'
    : /^Tier 2/.test(label)
      ? 'tier2'
      : /^Tier 3/.test(label)
        ? 'tier3'
        : /Endless/.test(label)
          ? 'endless'
          : null;
// Everything a finished duel pays. result: {winner, reason, turns, winnerLp, winnerTier (deck label)};
// pick = the seat the player backed (null = no bet). Returns {total, parts:[[label, amount, big]]}.
export function duelPayout(s, result, level, slot, pick = null) {
  const parts = [],
    scale = itemScale(s),
    add = (label, v, big = false) => {
      if (v > 0) parts.push([label, v, big]);
    };
  if (pick != null && result.winner === pick) add('Correct call', correctPayout(s, slot, level), true);
  const kind = winKind(result);
  const fever = 1 + 0.5 * tl(s, 'fever');
  if (kind === 'exodia') {
    const v = jackpotBase(kind, s) * scale * fever * (pick != null && result.winner === pick ? 2 : 1);
    add('EXODIA JACKPOT', v, true);
  }
  if (result.winner < 2 && result.winnerTier === 'Opening Duel') {
    const v = jackpotBase('stinker', s) * scale * fever * (pick != null && result.winner === pick ? 2 : 1);
    add('STINKER JACKPOT', v, true);
  }
  if (kind === 'deckout') add('Deck-out jackpot', jackpotBase('deckout', s) * scale * fever, true);
  if (kind === 'special') add('Alternate win jackpot', jackpotBase('special', s) * scale * fever, true);
  if (result.winner < 2 && upgraded(s, result.winnerId, result.winnerTier)) {
    const id = CHAR_ITEM[result.winnerId] || 'char_' + result.winnerId,
      l = lvl(s, id);
    if (l)
      add(
        id === 'char_uc' ? 'Ultimate Collector wins' : (ITEM[id]?.charName || 'Character') + ' wins',
        2 * levelValue(l) * power(id) * (ITEM[id]?.boost || 1) * scale
      );
  }
  if (result.winner < 2 && result.winnerLp >= 8000) add('Flawless', 5 * lv(s, 'flawless') * power('flawless') * scale);
  if (result.turns > 10) add('Long game', longGameFactor(result.turns) * lv(s, 'longgame') * power('longgame') * scale);
  if (result.winner < 2 && result.turns <= 5) add('Blitz', 10 * lv(s, 'blitz') * power('blitz') * scale);
  return { total: parts.reduce((a, p) => a + p[1], 0), parts };
}

// How much you have put into a character: Payout levels plus every character upgrade (Loyal Backer).
export const charInvest = (s, id) => {
  const u = charUps(s, id);
  return (
    lvl(s, CHAR_ITEM[id] || 'char_' + id) +
    (u.spot || 0) +
    (u.card || 0) +
    (u.lp || 0) +
    (u.foe || 0) +
    (u.fan || 0) +
    (u.relics || []).length +
    (u.curses || []).length
  );
};
// What a character's win pays at Payout level l: scaled by the item's power, its win-rate boost and the global
// multipliers.
export const charWinPay = (s, id, l) => {
  const it = CHAR_ITEM[id] || 'char_' + id;
  return l ? 2 * levelValue(l) * power(it) * (ITEM[it]?.boost || 1) * itemScale(s) : 0;
};
// Shop bulk buying: how many levels n buys (n = 'max': as many as you can afford) and what they cost together
// (Nori, Discord 2026-11-26: "Buy 5x, 10x, 50x or MAX"; the user: "Good point").
export function bulk(s, id, n) {
  const it = ITEM[id];
  let level = lvl(s, id),
    count = 0,
    cost = 0;
  if (!it) return { count, cost };
  const want = n === 'max' ? 1000 : n;
  while (count < want && level < it.max) {
    const c = price(s, id, level);
    if (n === 'max' && !canAfford(s, cost + c)) break;
    cost += c;
    count++;
    level++;
  }
  return { count, cost };
}
// Long Game pays once per duel past turn 10: +10% per extra turn, at most double (it used to pay per extra turn, about
// 7.5× on an average duel, and ran away late: playtest 2026-11-26).
export const longGameFactor = turns => (turns > 10 ? 1 + Math.min(10, turns - 10) / 10 : 0);

// Tier wins: a percentage on top of everything the duel paid (its fees, the call, jackpots, bonuses and feats).
// Each level adds the same share; the share is smaller for stronger tiers.
export const TIER_PCT = { tier1: 10, tier2: 7, tier3: 5, endless: 3 };
const TIER_LABEL = { tier1: 'Tier 1 upset', tier2: 'Tier 2 win', tier3: 'Tier 3 win', endless: 'Endless win' };
// A tier item's bonus in percent: its share per level times the levels owned.
export const tierPct = (s, tier) => (TIER_PCT[tier] ? TIER_PCT[tier] * lvl(s, tier) : 0);
// Adds the winner's tier bonus (shop item) and the skill tree's tier node (+20% a level) to `pay`, each as its own row
// in pay.parts; `fees` count toward the amount they apply to.
export function withTierBonus(s, result, pay, fees = 0) {
  const tier = result.winner < 2 ? tierKey(result.winnerTier || '') : null,
    pct = tierPct(s, tier),
    v = (pct / 100) * (pay.total + Math.max(0, fees || 0));
  const node = result.winner < 2 ? TIER_NODE[result.winnerTier] : null,
    tp = node ? 20 * tl(s, node) : 0,
    tv = (tp / 100) * (pay.total + Math.max(0, fees || 0));
  let out = pay;
  if (v > 0) out = { ...out, total: out.total + v, parts: [...out.parts, [`${TIER_LABEL[tier]} +${pct}%`, v]] };
  if (tv > 0) out = { ...out, total: out.total + tv, parts: [...out.parts, [`${TREE_BY[node].name} +${tp}%`, tv]] };
  return out;
}

// Every finished duel the player's boards and brackets play, per deck ("id:tier" -> [duels, wins, Exodia wins, Destiny wins]).
export function recordDeckResult(s, seats, winner, reason) {
  seats.forEach((d, p) => {
    if (!d) return;
    const k = d.id + ':' + d.tier,
      v = (s.deckStats[k] ??= [0, 0, 0, 0]);
    v[0]++;
    if (winner === p) {
      v[1]++;
      addCharWin(s, d.id, 1);
      if (EXODIA_WINS.includes(reason)) v[2]++;
      if (reason === 21) v[3]++;
    }
  });
}
const EXODIA_WINS = [16, 20, 31, 33];
// Counts wins per character; every Ultimate Collector also counts toward 'uc'.
function addCharWin(s, id, n) {
  s.charWins ??= {};
  s.charWins[id] = (s.charWins[id] || 0) + n;
  if (CHAR_ITEM[id] === 'char_uc') s.charWins.uc = (s.charWins.uc || 0) + n;
}

// ---- replay pacing ----
// How long each recorded frame stays on screen at 1× speed.
// A frame that only changes the phase passes quickly, so showing phases doesn't slow duels down.
export function frameDelay(frame) {
  if (!frame[1] && frame[0].length && frame[0].every(e => e[0] === 'p')) return 120;
  let ms = 260;
  for (const e of frame[0]) {
    ms +=
      e[0] === 't'
        ? 520
        : e[0] === 'a'
          ? 360
          : e[0] === 'f'
            ? 420
            : e[0] === 'x'
              ? 200
              : e[0] === 'c'
                ? 220
                : e[0] === 's'
                  ? 160
                  : e[0] === 'l'
                    ? 140
                    : 0;
  }
  return Math.min(ms, 1400);
}
// The start time of each frame at 1x, and the duel's total length (900 ms after the last frame).
export function schedule(tl) {
  let t = 0;
  const at = tl.frames.map(f => {
    const start = t;
    t += frameDelay(f);
    return start;
  });
  return { at, total: t + 900 };
}
// Player p's LP in the last frame that has a board; 8000 when none.
export const finalLp = (tl, p) => {
  for (let i = tl.frames.length - 1; i >= 0; i--) {
    const b = tl.frames[i][1];
    if (b && b[p]) return b[p][0];
  }
  return 8000;
};
// The result fields the payout and the screens read from a recorded duel.
export const resultOf = (tl, decks) => ({
  winnerId: tl.winner < 2 ? tl.seats[tl.winner]?.id : null,
  winner: tl.winner,
  reason: tl.reason,
  turns: tl.turns,
  winnerLp: tl.winner < 2 ? finalLp(tl, tl.winner) : 0,
  winnerTier: tl.winner < 2 ? decks?.[tl.winner]?.label || '' : ''
});
// Damage each seat dealt over the duel (from the other seat's LP losses).
export function damageDealt(tl) {
  const d = [0, 0];
  for (const f of tl.frames) for (const e of f[0]) if (e[0] === 'l' && e[2] < 0) d[1 - e[1]] += -e[2];
  return d;
}

// ---- brackets: a round-robin league of the same 9 CPUs on 9 boards; most wins takes it ----
// Round r pairs every CPU i with CPU i+r+1 (mod 9): 9 duels, everyone plays twice per round, and after 4 rounds
// (36 duels) every pair has met exactly once. Then the next 9 CPUs are drawn.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// pool: [{id,tier,label}] every CPU deck of every tier. Characters don't repeat inside one roster.
// weight(id): Spotlight makes a character come up more often in brackets too.
export function pickRoster(pool, random, size = ROSTER_SIZE, weight = () => 1, who = id => id) {
  // who: decks that count as one duelist (Ultimate Collectors)
  const out = [],
    seen = new Set();
  let guard = 0;
  const total = pool.reduce((t, d) => t + weight(d.id), 0);
  // One deck, drawn with odds proportional to its weight.
  const draw = () => {
    let r = random() * total;
    for (const d of pool) {
      r -= weight(d.id);
      if (r <= 0) return d;
    }
    return pool[pool.length - 1];
  };
  while (out.length < size && guard++ < size * 50) {
    const d = draw();
    if (seen.has(who(d.id)) && guard < size * 40) continue;
    seen.add(who(d.id));
    out.push(d);
  }
  return out;
}
// Round `round`'s 9 duels as pairs of roster indexes; who sits first and the order are random.
export function roundPairs(round, random = Math.random, n = ROSTER_SIZE) {
  const pairs = [];
  for (let i = 0; i < n; i++) {
    const j = (i + round + 1) % n;
    pairs.push(random() < 0.5 ? [i, j] : [j, i]);
  }
  for (let i = pairs.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [pairs[i], pairs[k]] = [pairs[k], pairs[i]];
  }
  return pairs;
}
// Roster indexes ranked by wins, then damage dealt, then index.
export function standings(wins, damage) {
  return wins.map((w, i) => i).sort((a, b) => wins[b] - wins[a] || damage[b] - damage[a] || a - b);
}
// A champion bet's stake: 10 times board 9's stake in this bracket.
export const championStake = (s, bracket) => boardStake(slotLevel(9, bracket)) * 10;
// One of 9 contenders: a correct champion bet pays 10× its stake (before Champion's Purse and High Roller).
export const championPayout = (s, bracket) =>
  championStake(s, bracket) * 10 * (1 + 0.5 * lvl(s, 'purse')) * multiplier(s);
// Unwatched bracket duels are settled from each deck's recorded results (idle-bets-library.js keeps them).
const TIER_BASE = {
  'Opening Duel': 0.6,
  'Tier 1': 1,
  'Tier 2': 1.4,
  'Tier 3': 1.9,
  Endless: 2.4,
  'World Championship': 2.4
};
// A deck's modelled strength: its tier's base times its recorded win rate (smoothed as if 3 wins in 6 duels came
// first), relative to 50%.
export function strength(deck, stats) {
  const st = stats?.[deck.id + ':' + deck.tier] || { g: 0, w: 0 };
  return ((TIER_BASE[deck.label] ?? 1.5) * ((st.w + 3) / (st.g + 6))) / 0.5;
}
// An unwatched duel's winning seat, drawn by relative strength.
export function modelWinner(a, b, stats, random) {
  const sa = strength(a, stats),
    sb = strength(b, stats);
  return random() < sa / (sa + sb) ? 0 : 1;
}
// The win reason of an unwatched win: Exodia (16) or Destiny Board (21) as often as the deck's record shows, else 1
// (LP reached 0).
export function modelWinKind(deck, stats, random) {
  const st = stats?.[deck.id + ':' + deck.tier];
  if (!st || !st.w) return 1;
  const r = random() * (st.w + 1);
  return r < (st.ex || 0) ? 16 : r < (st.ex || 0) + (st.de || 0) ? 21 : 1;
}

// ---- numbers ----
const SUFFIX = [
  '',
  'K',
  'M',
  'B',
  'T',
  'Qa',
  'Qi',
  'Sx',
  'Sp',
  'Oc',
  'No',
  'Dc',
  'Ud',
  'Dd',
  'Td',
  'Qad',
  'Qid',
  'Sxd',
  'Spd',
  'Ocd',
  'Nod',
  'Vg'
];
// Short money text: 12.3 and 1,234 below 10K, then 12.34K, 1.5M ... up to Vg, then exponent form.
export function fmt(n) {
  if (!Number.isFinite(n)) return '∞';
  const a = Math.abs(n);
  if (a < 100) return (Math.floor(n * 10) / 10).toLocaleString('en-US');
  if (a < 1e4) return Math.floor(n).toLocaleString('en-US');
  const k = Math.min(SUFFIX.length - 1, Math.floor(Math.log10(a) / 3));
  if (k >= SUFFIX.length - 1 && a >= 1e66) return n.toExponential(2).replace('+', '');
  const v = Math.round((n / 1000 ** k) * 1e9) / 1e9;
  return (v >= 100 ? Math.floor(v) : Math.floor(v * 100) / 100).toLocaleString('en-US') + SUFFIX[k];
}

// ---- prestige: Regress turns coins into stars; stars buy skill-tree nodes that last through every regress ----
// (user, 2026-11-26; node kinds after Scritchy Scratchy's Jack Point tree: start-with nodes, stacking +% nodes, steeply
// rising costs, a prestige-currency node, a keep-on-reset node).
export const REGRESS_MIN = 1e6,
  STAR_COINS = 5e5;
// The level of skill tree node id.
const tl = (s, id) => s.tree?.[id] || 0;
export const treeLevel = tl;
// A node's cost curve: a times r per level owned, rounded up.
const geo = (a, r) => l => Math.ceil(a * r ** l);
// Coins a run starts with: 5 with no node, 100 with Seed Money, 10 times more per Nest Egg level.
export const startCoins = l => (l ? 100 * 10 ** (l - 1) : START_COINS);
// The tree grows up from one root (user, 2026-11-26: "branches off of 1 starting thing that costs 1 and gives you starting
// money", branches going the same direction and forking, nodes shown as icons). at:[x,y] in node units,
// y up from the root; the view can be dragged and zoomed.
export const TREE = [
  {
    id: 'seed',
    branch: 'Root',
    name: 'Seed Money',
    max: 1,
    cost: () => 1,
    at: [9, 0],
    text: () => `Start every run with ${fmt(startCoins(1))} coins.`
  },
  {
    id: 'nest',
    branch: 'Bankroll',
    name: 'Nest Egg',
    max: 3,
    cost: geo(2, 2),
    req: ['seed', 1],
    at: [5, 1],
    text: l => `Start every run with ${fmt(startCoins(1 + l))} coins.`
  },
  {
    id: 'kit',
    branch: 'Bankroll',
    name: 'Starter Kit',
    max: 5,
    cost: geo(2, 2),
    req: ['nest', 1],
    at: [3, 2],
    text: l => `Start with every Card Fee at level ${3 * l}.`
  },
  {
    id: 'haggle',
    branch: 'Bankroll',
    name: 'Haggler',
    max: 10,
    cost: geo(2, 1.5),
    req: ['nest', 1],
    at: [4.4, 2.5],
    text: l => `Everything in the shop costs ${4 * l}% less.`
  },
  {
    id: 'pass',
    branch: 'Bankroll',
    name: 'Season Pass',
    max: 5,
    cost: geo(3, 3),
    req: ['kit', 1],
    at: [1.5, 3.2],
    text: l => `Start with ${l + 1} boards open.`
  },
  {
    id: 'interest',
    branch: 'Interest',
    name: 'Compound Interest',
    max: 20,
    cost: geo(1, 1.5),
    req: ['seed', 1],
    at: [7.5, 1.6],
    text: l => `+${10 * l}% on everything you earn.`
  },
  {
    id: 'fever',
    branch: 'Interest',
    name: 'Jackpot Fever',
    max: 10,
    cost: geo(2, 1.6),
    req: ['interest', 2],
    at: [6.2, 3],
    text: l => `Jackpots pay +${50 * l}%.`
  },
  {
    id: 'stakes',
    branch: 'Interest',
    name: 'High Stakes',
    max: 10,
    cost: geo(3, 1.6),
    req: ['interest', 3],
    at: [8.6, 3.1],
    text: l => `Correct calls pay +${25 * l}%.`
  },
  {
    id: 't1',
    branch: 'Interest',
    name: 'Underdog Fund',
    max: 10,
    cost: geo(2, 1.6),
    req: ['fever', 1],
    at: [5.2, 4.4],
    text: l => `+${20 * l}% on everything a duel pays when an Opening or Tier 1 deck wins.`
  },
  {
    id: 't2',
    branch: 'Interest',
    name: 'Rising Stars',
    max: 10,
    cost: geo(2, 1.6),
    req: ['fever', 1],
    at: [6.7, 4.7],
    text: l => `+${20 * l}% on everything a duel pays when a Tier 2 deck wins.`
  },
  {
    id: 't3',
    branch: 'Interest',
    name: 'Veterans',
    max: 10,
    cost: geo(2, 1.6),
    req: ['stakes', 1],
    at: [8.2, 4.8],
    text: l => `+${20 * l}% on everything a duel pays when a Tier 3 deck wins.`
  },
  {
    id: 'tE',
    branch: 'Interest',
    name: 'Legends',
    max: 10,
    cost: geo(2, 1.6),
    req: ['stakes', 1],
    at: [9.7, 4.5],
    text: l => `+${20 * l}% on everything a duel pays when an Endless deck wins.`
  },
  {
    id: 'quick',
    branch: 'Automation',
    name: 'Quick Start',
    max: 4,
    cost: geo(1, 3),
    req: ['seed', 1],
    at: [10.8, 1.4],
    text: l => `Start with Duel Speed at level ${5 * l}.`
  },
  {
    id: 'order',
    branch: 'Automation',
    name: 'Standing Order',
    max: 4,
    cost: geo(2, 2),
    req: ['quick', 1],
    at: [11, 2.9],
    text: l => `Start with Auto Bet at level ${3 * l}.`
  },
  {
    id: 'insider',
    branch: 'Automation',
    name: 'Insider Tip',
    max: 1,
    cost: () => 5,
    req: ['quick', 2],
    at: [12.7, 2.6],
    text: () => 'Start with Scouting Report.'
  },
  {
    id: 'season',
    branch: 'Automation',
    name: 'Season Ticket',
    max: 1,
    cost: () => 20,
    req: ['order', 2],
    at: [11.4, 4.4],
    text: () => 'Start with Auto Champion Bet.'
  },
  {
    id: 'starpower',
    branch: 'Legacy',
    name: 'Star Power',
    max: 10,
    cost: geo(2, 1.6),
    req: ['seed', 1],
    at: [13.4, 1],
    text: l => `+${10 * l}% stars from every regress.`
  },
  {
    id: 'learner',
    branch: 'Legacy',
    name: 'Fast Learner',
    max: 3,
    cost: geo(3, 2),
    req: ['starpower', 1],
    at: [14.4, 2.3],
    text: l => `Upgrades and characters appear ${[0, 30, 55, 75][l]}% sooner.`
  },
  {
    id: 'friends',
    branch: 'Legacy',
    name: 'Old Friends',
    max: 1,
    cost: () => 40,
    req: ['starpower', 3],
    at: [16, 1.9],
    text: () => 'Keep your character upgrades when you regress.'
  }
];
// Skill-tree icons: relic cutouts (assets/relics/<name>.png).
const TREE_ART = {
  seed: 'Deep Pockets',
  nest: 'Glass Treasury',
  kit: 'Armory Aid',
  haggle: 'Black Market Seal',
  pass: "Duelist's Catalogue",
  interest: 'Silver Chalice',
  fever: 'Dice Jar',
  stakes: 'Blind Fortune',
  t1: 'The Underdog Clause',
  t2: 'Tiny Courage',
  t3: "Giant's Oath",
  tE: 'Phoenix Feather',
  quick: 'Scorched Clock',
  order: 'Razor Ledger',
  insider: 'Deck Spyglass',
  season: 'Millennium Eye',
  starpower: 'Waning Star',
  learner: 'Divine Archive',
  friends: 'Kindred Bond'
};
for (const n of TREE) n.art = TREE_ART[n.id];
// Every node's first level keeps its price; each later level costs 3× as much, 5% more per level on top (user,
// 2026-11-26: "make the upgrades for stars more expensive except for the first few"; +25% per level made Compound Interest
// alone cost 791K stars, out of reach, so the tree is about 58K stars now).
for (const n of TREE) {
  const base = n.cost;
  n.cost = l => (l < 1 ? base(l) : Math.ceil(base(l) * 3 * 1.05 ** (l - 1)));
}
export const TREE_BY = Object.fromEntries(TREE.map(n => [n.id, n]));
export const BRANCHES = ['Bankroll', 'Interest', 'Automation', 'Legacy'];
export const SK_UNIT = 56; // px per tree unit at zoom 1
// The tree stays hidden until the first regress (user, 2026-11-26).
export const treeUnlocked = s => s.regresses > 0 || s.stars > 0 || Object.keys(s.tree || {}).length > 0;
const TIER_NODE = {
  'Opening Duel': 't1',
  'Tier 1': 't1',
  'Tier 2': 't2',
  'Tier 3': 't3',
  Endless: 'tE',
  'World Championship': 'tE'
};
// Interest nodes: +10% on all income per level.
export const interest = s => 1 + 0.1 * tl(s, 'interest');
// Haggler: prices 4% lower per level.
export const discount = s => 1 - 0.04 * tl(s, 'haggle');
// Fast Learner: shop items show after 30%, 55% or 75% less earned.
const revealFactor = s => 1 - [0, 0.3, 0.55, 0.75][tl(s, 'learner')];
// Stars come from the coins earned this run (buying upgrades no longer costs stars; Cookie Clicker counts cookies baked
// this ascension). They grow with the cube root up to 1T (1M: 1 ★, 8M: 2 ★, 1B: 10 ★, 1T: 100 ★), then slower, with
// the log of the coins: 100 + 100 × log10(coins ÷ 1T)^1.5 (1e15: 619, 1e24: 4,256, 1e36: 11,857). It was 1 ★ per 500K,
// then a plain cube root, and bracket-scale coins maxed the whole tree in one regress (user, 2026-11-26: playtest).
const starMult = s => 1 + 0.1 * tl(s, 'starpower');
const STAR_KNEE = 1e12;
const rawStars = v =>
  v < REGRESS_MIN ? 0 : v < STAR_KNEE ? Math.cbrt(v / REGRESS_MIN) : 100 + 100 * Math.log10(v / STAR_KNEE) ** 1.5;
const starsAt = n => (n <= 100 ? n ** 3 * REGRESS_MIN : STAR_KNEE * 10 ** (((n - 100) / 100) ** (2 / 3))); // coins that give n raw stars
export const runEarned = s => s.earned || 0;
// Stars a Regress would give now (Starpower adds 10% per level).
export const starsFor = s =>
  runEarned(s) >= REGRESS_MIN ? Math.floor(rawStars(runEarned(s)) * starMult(s) + 1e-9) : 0;
// Coins earned this run at which the next star comes.
export const nextStarAt = s => {
  const n = Math.max(1, starsFor(s) + 1);
  let v = Math.ceil(starsAt(n / starMult(s))); // float dust: one step either way, at most
  if (starsFor({ ...s, earned: v }) < n) v = Math.ceil(v * (1 + 1e-9) + 1);
  else if (v - 1 !== v && starsFor({ ...s, earned: v - 1 }) >= n) v -= 1;
  return v;
};
// A node can be bought once its required node reaches the required level.
export const nodeOpen = (s, n) => !n.req || tl(s, n.req[0]) >= n.req[1];
// Buys the next level of tree node id with stars; false when it cannot.
export function buyNode(s, id) {
  const n = TREE_BY[id],
    l = tl(s, id);
  if (!n || l >= n.max || !nodeOpen(s, n)) return false;
  const c = n.cost(l);
  if (s.stars < c) return false;
  s.stars -= c;
  s.tree[id] = l + 1;
  return true;
}
// A new run with the tree's start-with nodes; stars, the tree, records, stats and settings carry over.
export function startRun(s) {
  const keep = {
    tierTip: s.tierTip,
    tips: s.tips,
    roster: s.roster,
    slots: s.slots,
    rosterPicks: s.rosterPicks,
    destinyPlayed: s.destinyPlayed,
    rosterInit: s.rosterInit,
    destinyTut: s.destinyTut,
    stars: s.stars,
    tree: s.tree,
    regresses: s.regresses,
    lifetime: s.lifetime,
    debugUsed: s.debugUsed,
    sleeves: s.sleeves,
    charSleeve: s.charSleeve,
    deckStats: s.deckStats,
    charWins: s.charWins,
    stats: s.stats,
    settings: s.settings,
    guide: s.guide,
    chars: tl(s, 'friends') ? s.chars : {}
  };
  const n = Object.assign(newState(), keep);
  n.coins = startCoins(tl(s, 'seed') && 1 + tl(s, 'nest'));
  const fees = 3 * tl(s, 'kit');
  if (fees)
    for (const it of ITEMS)
      if (/^fee_/.test(it.id) && it.set <= 1) n.items[it.id] = Math.max(n.items[it.id] || 0, fees);
  const boards = 1 + tl(s, 'pass');
  for (let k = 2; k <= boards; k++) n.items['open' + k] = 1;
  n.boards = boards;
  if (tl(s, 'quick')) n.items.speed = 5 * tl(s, 'quick');
  if (tl(s, 'order')) n.items.autobet = 3 * tl(s, 'order');
  if (tl(s, 'insider')) n.items.scout = 1;
  if (tl(s, 'season')) n.items.autochamp = 1;
  return n;
}
// Regressing first adds the stars and leaves the run waiting (pendingRun), so the skill tree's start-with upgrades bought
// right then apply to the new run; finishRun starts it (user, Discord 2026-11-27: "The upgrade tree should appear before
// it regresses you"). A reload in between starts the new run at once.
export function regressBegin(s) {
  const gained = starsFor(s);
  if (!gained || s.pendingRun) return 0;
  s.stars += gained;
  s.regresses = (s.regresses || 0) + 1;
  s.pendingRun = true;
  return gained;
}
// Starts the new run regressBegin left waiting.
export const finishRun = s => startRun({ ...s, pendingRun: false });
// Regress in one step: { state, gained }, or null when it would give no stars.
export function regress(s) {
  const gained = regressBegin(s);
  if (!gained) return null;
  return { state: finishRun(s), gained };
}

// ---- character upgrades: each CPU character has a page of upgrades (user, 2026-11-26) ----
// Payout is the char_ item. The rest live in s.chars[id] ('uc' = every Ultimate Collector): spot (appears more often),
// card (starts each duel with its signature card), lp (+100 starting LP), foe (opponent −100 starting LP), relics and
// curses (3 tailored each, idle-bets-mods.json). Prices are multiples of the character's payout price.
// fan (Fan Club): Auto Bet backs this character whenever they duel (Discord 2026-11-26: the user and Nori).
// Relics: one copy each (3 stacking copies were too strong); curses: up to 3 stacking copies, except the ones that do
// not stack, as in singleplayer (feedback_update.nonstackable_curses + Mercy once per duel). After all three relics, a
// super expensive Fused Relic: one fused relic from the main game's fusion pool, picked by simulation for that character
// (the user, Discord #shadow-betting and 2026-11-27).
export const MOD_COPIES = 3;
// How many copies of k the list holds.
export const copies = (list, k) => (list || []).filter(x => x === k).length;
export const CURSE_ONCE = new Set([
  'relic_seal',
  'mirror_stats',
  'effect_reverser',
  'shield_breaker',
  'relic_mirror',
  'no_specials',
  'miller',
  'mercy',
  'no_recovery',
  'fireproof_vest'
]);
// The most copies of a relic (1) or curse (1 for CURSE_ONCE, else MOD_COPIES) one character can hold.
export const modLimit = (kind, k) => (kind === 'relic' ? 1 : CURSE_ONCE.has(k) ? 1 : MOD_COPIES);
export const CHAR_UP = {
  spot: { max: 10, mult: 1.5, growth: 1.6 },
  card: { max: 1, mult: 4, growth: 1 },
  lp: { max: 20, mult: 2, growth: 1.35 },
  foe: { max: 20, mult: 2, growth: 1.35 },
  fan: { max: 1, mult: 3, growth: 1 },
  fused: { max: 1, mult: 400, growth: 1 }
};
// True once the character owns all its tailored relics (the Fused Relic needs that).
export const allRelics = (s, id) => {
  const want = MODS.chars[charKey(id)]?.relics || [],
    own = charUps(s, id).relics || [];
  return want.length > 0 && want.every(k => own.includes(k));
};
let MODS = { chars: {}, relics: {}, curses: {} };
// Sets the tailored relics, curses and signature cards (idle-bets-mods.json) once idle-bets.js has loaded them.
export const registerMods = data => {
  if (data && data.chars) MODS = data;
};
export const mods = () => MODS;
// The key of a character's upgrade page: 'uc' for every Ultimate Collector, else the character id.
const charKey = id => (CHAR_ITEM[id] === 'char_uc' ? 'uc' : String(id));
// A character's bought upgrades: { spot, card, lp, foe, fan, fanOff, relics, curses, fused }.
export const charUps = (s, id) => s.chars?.[charKey(id)] || {};
// The first price of the character's Payout item; upgrade prices are multiples of it.
export const charBase = id => itemCost(CHAR_ITEM[id] || 'char_' + id, 0);
// The next level's price of upgrade `kind`: a relic or curse costs 6 times the base, doubled for each one owned; the
// others follow CHAR_UP. Less the Haggler discount.
export function charUpCost(s, id, kind, which = null) {
  const u = charUps(s, id),
    b = charBase(id);
  if (kind === 'relic' || kind === 'curse') {
    const owned = (u[kind + 's'] || []).length;
    return Math.ceil(b * 6 * 2 ** owned * discount(s));
  }
  const c = CHAR_UP[kind];
  return Math.ceil(b * c.mult * c.growth ** (u[kind] || 0) * discount(s));
}
// Several levels of a character upgrade at once (the shop's buy amounts on the character page; Nori, Discord 2026-11-26).
export function charBulk(s, id, kind, n) {
  const c = CHAR_UP[kind];
  if (!c) return { count: 0, cost: 0 };
  const u = charUps(s, id),
    b = charBase(id);
  let l = u[kind] || 0,
    count = 0,
    cost = 0;
  const want = n === 'max' ? 1000 : n;
  while (count < want && l < c.max) {
    const k = Math.ceil(b * c.mult * c.growth ** l * discount(s));
    if (n === 'max' && !canAfford(s, cost + k)) break;
    cost += k;
    count++;
    l++;
  }
  return { count, cost };
}
// Auto Bet Favourite (fan) can be switched off and on again once bought.
export function toggleFan(s, id) {
  const u = s.chars[charKey(id)];
  if (!u?.fan) return false;
  if (u.fanOff) delete u.fanOff;
  else u.fanOff = true;
  return true;
}
// Buys one level of upgrade `kind` (`which` names the relic or curse); false when not allowed or not affordable.
export function buyCharUp(s, id, kind, which = null) {
  const key = charKey(id),
    u = (s.chars[key] ??= {});
  if (kind === 'relic' || kind === 'curse') {
    const list = (u[kind + 's'] ??= []);
    const allowed = MODS.chars[key]?.[kind + 's'] || [];
    if (!allowed.includes(which) || copies(list, which) >= modLimit(kind, which)) return false;
    const c = charUpCost(s, id, kind);
    if (!spend(s, c)) return false;
    list.push(which);
    return true;
  }
  const c = CHAR_UP[kind];
  if (!c || (u[kind] || 0) >= c.max) return false;
  if (kind === 'card' && !MODS.chars[key]?.card) return false;
  if (kind === 'fused' && (!allRelics(s, id) || !MODS.chars[key]?.fused)) return false;
  const cost = charUpCost(s, id, kind);
  if (!spend(s, cost)) return false;
  u[kind] = (u[kind] || 0) + 1;
  return true;
}
// How often a character is picked for a duel (Spotlight: +60% per level, 7x at level 10; it was +25%, too weak:
// the user, Discord 2026-11-26).
export const SPOT_STEP = 0.6;
export const charWeight = (s, id) => 1 + SPOT_STEP * (charUps(s, id).spot || 0);
// Which of a duel's two characters play with their upgrades (ids: the character id, or null when not upgraded).
// ctx.pick (the seat you bet on): with Fair Fight on, the other seat plays without upgrades. ctx.champion (the character id
// of your bracket champion bet): with Champion's Stage on, everyone else plays without upgrades.
export function upgradeIds(s, ids, { pick = null, champion = null } = {}) {
  return ids.map((id, p) =>
    id == null
      ? null
      : (pick != null && p !== pick && isOn(s, 'fairfight')) ||
          (champion != null && Number(id) !== Number(champion) && isOn(s, 'champstage'))
        ? null
        : id
  );
}
// What a duel between these two characters is played with: starting LP and the passive script for both seats.
// sig is '' when nothing applies, so plain duels keep sharing the library.
export function duelMods(s, ids) {
  const ups = ids.map(id => charUps(s, id)),
    keys = ids.map(charKey);
  const lp = [0, 1].map(p => {
    let v = 8000 + 100 * (ups[p].lp || 0) - 100 * (ups[1 - p].foe || 0);
    v -= 1000 * copies(ups[1 - p].curses, 'drain');
    return Math.max(2000, v);
  });
  const parts = [];
  for (const p of [0, 1]) {
    const u = ups[p],
      o = ups[1 - p];
    if (u.card && MODS.chars[keys[p]]?.card)
      parts.push(startCardScript(p, MODS.chars[keys[p]].card, MODS.chars[keys[p]].field));
    for (const r of u.relics || []) if (MODS.relics[r]) parts.push(MODS.relics[r].s[p]);
    {
      const f = u.fused && MODS.chars[keys[p]]?.fused;
      if (f && MODS.relics[f]) parts.push(MODS.relics[f].s[p]);
    } // the character's fused relic
    for (const c of o.curses || []) if (MODS.curses[c]?.s?.[p]) parts.push(MODS.curses[c].s[p]);
  }
  const sig =
    lp[0] !== 8000 || lp[1] !== 8000 || parts.length
      ? JSON.stringify([
          lp,
          ups.map(u => [u.card || 0, (u.relics || []).slice().sort(), (u.curses || []).slice().sort(), u.fused || 0])
        ])
      : '';
  return { lp, passives: parts.join('\n'), sig };
}
// The signature card at the start of the duel: into the hand from the Deck (a Field Spell goes face-up to the Field Zone).
export function startCardScript(p, code, field) {
  return `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() local tc=Duel.GetFirstMatchingCard(Card.IsCode,${p},LOCATION_DECK,0,nil,${Number(code)}) if not tc then return end ${field ? `Duel.MoveToField(tc,${p},${p},LOCATION_FZONE,POS_FACEUP,true)` : `Duel.SendtoHand(tc,${p},REASON_RULE)`} end) Duel.RegisterEffect(e,${p}) end`;
}
