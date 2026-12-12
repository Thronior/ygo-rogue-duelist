// Duel Bets (incremental minigame): the rules with no DOM — money, shop items and their prices, what each
// duel pays, the board/bracket ladder and the bracket standings. idle-bets.js draws it; the tests import it.
import { winKind } from './idle-bets-sim.js';

// Every duelist's starting Life Points.
const START_LP = 8000;
// Float dust: absorbs rounding error in log10 and in money comparisons.
const EPSILON = 1e-9;
// The most levels a 'max' bulk buy looks ahead.
const BULK_MAX_LEVELS = 1000;
// Win reasons of the recorded duels (EDOPro WIN_REASON_*): LP reached 0, Exodia, Destiny Board.
const WIN_REASON_LP_ZERO = 1;
const WIN_REASON_EXODIA = 16;
const WIN_REASON_DESTINY_BOARD = 21;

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
export const allowDebug = allowed => {
  debugAllowed = DEV_TOOLS || !!allowed;
  return debugAllowed;
};
export const debugOn = () => debugAllowed;
// The Solid Gold card sleeve (data/card-sleeves.json, rule shadow_betting): 100T earned across every run (lifetime).
export const SLEEVE_LIFETIME = 1e14;
// Lifetime earnings that count toward the Solid Gold sleeve: none once debug or infinite money was used.
export const sleeveLifetime = state => (state.debugUsed || state.settings?.infinite ? 0 : state.lifetime || 0);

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
export const bracketName = bracket => BRACKET_NAMES[bracket - 1] || 'Bracket ' + bracket;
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
export const boardOpenerCost = board => 100 * BOARD_RATIO ** (board - 2);
// The price of bracket b: board 9's opener, 1,000 times more for each bracket after the first.
export const bracketOpenerCost = bracket => boardOpenerCost(9) * 1000 ** (bracket - 1);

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
// The total reward of `level` levels when each level is worth GROWTH times the one before (1, 2.15, 3.47 ...).
export const levelValue = level => (level > 0 ? (GROWTH ** level - 1) / (GROWTH - 1) : 0);
const EXP_ITEM = /^(fee_|char_|calls\d$|flawless$|longgame$|blitz$|deckout$|special$|purse$)/;
export const ITEM_GROWTH = 1.15; // every income item's own price growth (× GROWTH for its rising reward)
// Global multipliers are priced like Cookie Clicker's upgrades: each step costs far more than the last.
// The tier bonuses (+% on everything a tier wins) ×5 per level; High Roller (×2 everything) ×1,000 per level.
const TIER_GROWTH = 5; // ×5 per level: a % on everything is a global multiplier (playtest: at ×2.3 it brought ~60% of late income)
// Items whose reward grows by GROWTH per level; itemCost raises their price growth by the same factor.
export const growsExp = id => EXP_ITEM.test(id);
// Duel Speed at a level: 1x plus 0.1x per level.
export function speedAt(level) {
  return Math.round((1 + 0.1 * level) * 10) / 10;
}
// Auto Bet's wait on a betting screen: 10 s at level 1 (as long as the no-bet timer), 15% shorter each level, down to 0.5 s.
export function autoSeconds(level) {
  return Math.max(0.5, Math.round(10 * 0.85 ** (level - 1) * 10) / 10);
}
// The base price of board `board`'s item set: 1/20 of the opener of the next board (5 for board 1).
const setBase = board => (board <= 1 ? 5 : boardOpenerCost(board + 1) / 20);
// One shop item: base price from its set times `factor`, price growth per level and kind ('simple', 'drastic',
// 'opener'); `extra` adds max, text, show and the like.
const shopItem = (id, set, name, icon, factor, growth, kind, extra = {}) => ({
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
// The level of item id owned in the save.
const lvl = (state, id) => state.items?.[id] || 0;
const levelReward = (state, id) => levelValue(lvl(state, id)); // a level count as reward strength
// Lucky Calls is the very first purchase: it costs 1.
const calls = board =>
  shopItem(
    'calls' + board,
    board,
    board === 1 ? 'Lucky Calls' : LEAGUES[board - 1] + ' Calls',
    74137509,
    board === 1 ? 0.2 : 1,
    ITEM_GROWTH,
    'simple',
    {
      text: () => `+${board === 1 ? 1 : fmt(boardPayout(board) * 0.25)} per correct call on board ${board}.`,
      show: state => board === 1 || state.boards >= board
    }
  );
export const ITEMS = [
  calls(1),
  shopItem('fee_summon', 1, 'Summon Fees', 70781052, 1, ITEM_GROWTH, 'simple', {
    text: () => '+0.1 for every summon.',
    show: () => true
  }),
  shopItem('fee_attack', 1, 'Battle Fees', 5053103, 1, ITEM_GROWTH, 'simple', {
    text: () => '+0.1 for every attack.',
    show: () => true
  }),
  shopItem('fee_spell', 1, 'Spell Fees', 55144522, 0.8, ITEM_GROWTH, 'simple', {
    text: () => '+0.1 for every Spell activated.',
    show: () => true
  }),
  shopItem('fee_trap', 1, 'Trap Fees', 44095762, 0.8, ITEM_GROWTH, 'simple', {
    text: () => '+0.2 for every Trap activated.',
    show: () => true
  }),
  // Automation: Auto Bet backs a duelist on one waiting board every few seconds (faster per level);
  // Scouting Report makes it back the higher-tier CPU (a coin flip when both are the same tier).
  // Cheer bar (user, 2026-11-28): taps on the duels fill it; full, it doubles all income for a while.
  shopItem('cheer_tap', 1, 'Megaphone', 0, 3, 1.7, 'simple', {
    max: 25,
    text: level =>
      `Each tap fills the cheer bar ${Math.round(tapFill({ items: { cheer_tap: level + 1 } }) * 1000) / 10}% (now ${Math.round(tapFill({ items: { cheer_tap: level } }) * 1000) / 10}%).`,
    show: state => state.stats.bets >= 1
  }),
  shopItem('cheer_auto', 2, 'Crowd', 0, 4, 1.8, 'simple', {
    max: 25,
    text: level =>
      `The crowd fills the cheer bar ${(autoFill({ items: { cheer_auto: level + 1 } }) * 100).toFixed(2)}% a second (now ${(autoFill({ items: { cheer_auto: level } }) * 100).toFixed(2)}%).`,
    show: state => state.stats.bets >= 1
  }),
  // Encore (user, 2026-11-29): the bar is easy to keep full later on, so it raises the cheer payout instead of its length.
  shopItem('cheer_long', 3, 'Encore', 0, 6, 1.3, 'simple', {
    max: 100,
    text: level =>
      `Cheering pays +${10 * (level + 1)}% more: income ×${cheerBoost({ items: { cheer_long: level + 1 } })} while the bar is full (now ×${cheerBoost({ items: { cheer_long: level } })}).`,
    show: state => state.stats.bets >= 1
  }),
  // Applause (user, 2026-11-29): every cheer tap earns coins; the first level costs 10K.
  shopItem('cheer_coin', 1, 'Applause', 0, 2000, 1.5, 'simple', {
    text: level => `Each cheer tap earns ${level + 1} coin${level ? 's' : ''} (now ${level}).`,
    show: state => state.stats.bets >= 1
  }),
  // Sleight of Hand (user, 2026-11-29): every 10th cheat icon taps itself, then every 9th, 8th... (100K, each level ×1000).
  shopItem('cheer_cheat', 1, 'Sleight of Hand', 0, 20000, 1000, 'simple', {
    max: 10,
    text: level => {
      // Sleight of Hand at level k: 1 in (11 - k) cheat icons taps itself.
      const everyNth = k => 11 - Math.min(10, k),
        next =
          everyNth(level + 1) <= 1
            ? 'Every cheat icon taps itself'
            : `1 in ${everyNth(level + 1)} cheat icons taps itself`,
        now = !level ? 'none' : everyNth(level) <= 1 ? 'every icon' : `1 in ${everyNth(level)}`;
      return `${next} (now: ${now}).`;
    },
    show: state => state.stats.bets >= 1
  }),
  // Stronger cheats (user, 2026-11-29: expensive): Fire burns and Heal mends more, Draw draws more cards.
  shopItem('cheer_burn', 1, 'Wildfire', 0, 200000, 3, 'simple', {
    max: 20,
    text: level =>
      `Fire cheats deal ${cheatAmount({ items: { cheer_burn: level + 1 } }, 'fire')} damage (now ${cheatAmount({ items: { cheer_burn: level } }, 'fire')}).`,
    show: state => state.stats.bets >= 1
  }),
  shopItem('cheer_mend', 1, 'Second Breath', 0, 200000, 3, 'simple', {
    max: 20,
    text: level =>
      `Heal cheats give ${cheatAmount({ items: { cheer_mend: level + 1 } }, 'heal')} LP (now ${cheatAmount({ items: { cheer_mend: level } }, 'heal')}).`,
    show: state => state.stats.bets >= 1
  }),
  shopItem('cheer_draw', 1, 'Deep Pockets', 0, 2000000, 1000, 'simple', {
    max: 2,
    text: level =>
      `Draw cheats draw ${cheatAmount({ items: { cheer_draw: level + 1 } }, 'draw')} cards (now ${cheatAmount({ items: { cheer_draw: level } }, 'draw')}).`,
    show: state => state.stats.bets >= 1
  }),
  shopItem('cheer_keep', 4, 'Afterglow', 0, 6, 2, 'simple', {
    max: 10,
    text: level => `After the double income ends, the bar keeps ${10 * (level + 1)}% (now ${10 * level}%).`,
    show: state => state.stats.bets >= 1
  }),
  shopItem('autobet', 1, 'Auto Bet', 72302403, 6, 1.6, 'simple', {
    max: 20,
    text: level =>
      level
        ? `Bets after ${autoSeconds(level)}s on the betting screen · next level ${autoSeconds(level + 1)}s.`
        : `Bets on a random duelist once a board's betting screen has been up ${autoSeconds(1)}s.`,
    maxText: `Bets after ${autoSeconds(20)}s on the betting screen.`,
    show: state => state.stats.bets >= 1 || lvl(state, 'calls1') >= 1
  }),
  shopItem('betpay', 3, 'Payout Sense', 38299233, 40, 1, 'opener', {
    max: 1,
    keep: true,
    text: () =>
      'Auto Bet backs the duelist whose win would pay you the most, counting your character and tier upgrades.',
    show: state => lvl(state, 'scout') >= 1
  }),
  shopItem('betfav', 5, 'Loyal Backer', 34029630, 40, 1, 'opener', {
    max: 1,
    keep: true,
    text: () => 'Auto Bet backs the character you have upgraded the most.',
    show: state => lvl(state, 'betpay') >= 1
  }),
  shopItem('scout', 1, 'Scouting Report', 4031928, 60, 1, 'opener', {
    max: 1,
    keep: true,
    text: () => 'Auto Bet backs the higher-tier CPU (random when both are the same tier).',
    show: state => lvl(state, 'autobet') >= 1
  }),
  // +0.1× per purchase (user, 2026-11-25), up to 8×; still the steepest-growing price in the opening shop.
  shopItem('speed', 1, 'Duel Speed', 16589042, 10, 1.8, 'drastic', {
    max: 90,
    text: level => `Duels play at ${speedAt(level)}× now · next level ${speedAt(level + 1)}×.`,
    maxText: 'Duels play at 10× speed.',
    show: () => true
  }),
  shopItem('open2', 1, 'The Big Leagues', 37313786, 20, 1, 'opener', {
    max: 1,
    text: () => 'Opens board 2. Bets cost 10 and pay 100.',
    show: state => lvl(state, 'calls1') >= 2 || state.earned >= 20
  }),
  calls(2),
  // CPU-tier bonuses come later: once Board 2 is open. The stronger the tier, the smaller the bonus.
  shopItem('tier1', 2, 'Tier 1 Upsets', 40640057, 2, TIER_GROWTH, 'simple', {
    text: () => '+10% on what a duel pays when a Tier 1 deck wins.',
    show: state => state.boards >= 2
  }),
  shopItem('tier2', 2, 'Tier 2 Wins', 91152256, 1.6, TIER_GROWTH, 'simple', {
    text: () => '+7% on what a duel pays when a Tier 2 deck wins.',
    show: state => state.boards >= 2
  }),
  shopItem('tier3', 2, 'Tier 3 Wins', 89631139, 1.2, TIER_GROWTH, 'simple', {
    text: () => '+5% on what a duel pays when a Tier 3 deck wins.',
    show: state => state.boards >= 2
  }),
  shopItem('endless', 2, 'Endless Wins', 10000020, 0.8, TIER_GROWTH, 'simple', {
    text: () => '+3% on what a duel pays when an Endless deck wins.',
    show: state => state.boards >= 2
  }),
  shopItem('fee_destroy', 2, 'Wreckage Fees', 12580477, 1.6, ITEM_GROWTH, 'simple', {
    text: () => '+0.2 for every monster destroyed.',
    show: state => state.boards >= 2
  }),
  shopItem('fee_direct', 2, 'Direct Hit Fees', 46986414, 2.4, ITEM_GROWTH, 'simple', {
    text: () => '+0.5 for every direct attack.',
    show: state => lvl(state, 'fee_destroy') >= 1
  }),
  shopItem('exodia', 2, 'Exodia Jackpot', 33396948, 8, 4, 'drastic', {
    max: 20,
    text: level =>
      `Exodia wins pay ${fmt(jackpotBase('exodia', { items: { exodia: level + 1 } }))} (now ${fmt(jackpotBase('exodia', { items: { exodia: level } }))}).`,
    show: state => state.boards >= 2
  }),
  // Stinker Jackpot (user, 2026-11-27): an Opening Duel deck winning pays the same jackpot as Exodia, with its own upgrade.
  shopItem('stinker', 2, 'Stinker Jackpot', 40640057, 8, 4, 'drastic', {
    max: 20,
    text: level =>
      `Opening Duel deck wins pay ${fmt(jackpotBase('stinker', { items: { stinker: level + 1 } }))} (now ${fmt(jackpotBase('stinker', { items: { stinker: level } }))}).`,
    show: state => state.boards >= 2
  }),
  shopItem('open3', 2, 'Board 3: ' + LEAGUES[2], 32807846, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 3. Bets cost ${fmt(boardStake(3))} and pay ${fmt(boardPayout(3))}.`,
    show: state => state.boards >= 2 && lvl(state, 'calls2') >= 1
  }),
  calls(3),
  shopItem('highroller', 3, 'High Roller', 3549275, 15, 1000, 'drastic', {
    max: 12,
    text: level => `Everything pays ×${2 ** (level + 1)} (now ×${2 ** level}).`,
    show: state => state.boards >= 3
  }),
  shopItem('open4', 3, 'Board 4: ' + LEAGUES[3], 4031928, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 4. Bets cost ${fmt(boardStake(4))} and pay ${fmt(boardPayout(4))}.`,
    show: state => state.boards >= 3 && lvl(state, 'calls3') >= 1
  }),
  calls(4),
  shopItem('fee_fusion', 4, 'Fusion Fees', 24094653, 2, ITEM_GROWTH, 'simple', {
    text: () => '+1 for every Fusion Summon.',
    show: state => state.boards >= 4
  }),
  shopItem('fee_damage', 4, 'Damage Fees', 19523799, 2, ITEM_GROWTH, 'simple', {
    text: () => '+0.2 for every 1,000 damage dealt.',
    show: state => lvl(state, 'fee_fusion') >= 1
  }),
  shopItem('open5', 4, 'Board 5: ' + LEAGUES[4], 72302403, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 5. Bets cost ${fmt(boardStake(5))} and pay ${fmt(boardPayout(5))}.`,
    show: state => state.boards >= 4 && lvl(state, 'calls4') >= 1
  }),
  calls(5),
  shopItem('deckout', 5, 'Deck-Out Jackpot', 70368879, 3, 3, 'drastic', {
    max: 20,
    text: level =>
      `Deck-out wins pay ${fmt(jackpotBase('deckout', { items: { deckout: level + 1 } }))} (now ${fmt(jackpotBase('deckout', { items: { deckout: level } }))}).`,
    show: state => state.boards >= 5
  }),
  shopItem('fee_heal', 5, "Healer's Tithe", 11714098, 2, ITEM_GROWTH, 'simple', {
    text: () => '+0.5 for every 1,000 LP gained.',
    show: state => state.boards >= 5
  }),
  shopItem('open6', 5, 'Board 6: ' + LEAGUES[5], 83764718, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 6. Bets cost ${fmt(boardStake(6))} and pay ${fmt(boardPayout(6))}.`,
    show: state => state.boards >= 5 && lvl(state, 'calls5') >= 1
  }),
  calls(6),
  shopItem('special', 6, 'Alternate Win Jackpot', 28566710, 3, 3, 'drastic', {
    max: 20,
    text: level =>
      `Alternate wins (not Exodia) pay ${fmt(jackpotBase('special', { items: { special: level + 1 } }))} (now ${fmt(jackpotBase('special', { items: { special: level } }))}).`,
    show: state => state.boards >= 6
  }),
  shopItem('flawless', 6, 'Flawless Bonus', 5318639, 2, ITEM_GROWTH, 'simple', {
    text: () => '+5 whenever the winner still has 8,000 LP or more.',
    show: state => state.boards >= 6
  }),
  shopItem('open7', 6, 'Board 7: ' + LEAGUES[6], 50045299, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 7. Bets cost ${fmt(boardStake(7))} and pay ${fmt(boardPayout(7))}.`,
    show: state => state.boards >= 6 && lvl(state, 'calls6') >= 1
  }),
  calls(7),
  shopItem('longgame', 7, 'Long Game', 19613556, 2, ITEM_GROWTH, 'simple', {
    text: () => 'Pays when a duel goes past turn 10.',
    show: state => state.boards >= 7
  }),
  shopItem('open8', 7, 'Board 8: ' + LEAGUES[7], 98502113, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 8. Bets cost ${fmt(boardStake(8))} and pay ${fmt(boardPayout(8))}.`,
    show: state => state.boards >= 7 && lvl(state, 'calls7') >= 1
  }),
  calls(8),
  shopItem('blitz', 8, 'Blitz Bonus', 38033121, 2, ITEM_GROWTH, 'simple', {
    text: () => '+10 whenever a duel ends by turn 5.',
    show: state => state.boards >= 8
  }),
  shopItem('open9', 8, 'Board 9: ' + LEAGUES[8], 32012841, 20, 1, 'opener', {
    max: 1,
    text: () => `Opens board 9. Nine boards become your first bracket.`,
    show: state => state.boards >= 8 && lvl(state, 'calls8') >= 1
  }),
  calls(9),
  shopItem('purse', 9, "Champion's Purse", 72989439, 2, ITEM_GROWTH, 'simple', {
    text: () => '+50% to bracket champion payouts.',
    show: state => state.brackets >= 1
  }),
  // Fair Fight and Champion's Stage (Discord #betting-feedback, 2026-12-01: many upgraded characters made the duels you bet on
  // harder): one-time Automation switches, ON/OFF like the others. Priced in the Automation ladder: Fair Fight after Loyal
  // Backer (set 7, about 49B), Champion's Stage after Auto Champion Bet at twice its price (about 3Qa).
  shopItem('fairfight', 7, 'Fair Fight', 34029630, 40, 1, 'opener', {
    max: 1,
    keep: true,
    text: () => 'In a duel you bet on, the duelist you did not back plays without their character upgrades.',
    show: state => state.boards >= 7
  }),
  shopItem('champstage', 9, "Champion's Stage", 72989439, 4000, 1, 'opener', {
    max: 1,
    keep: true,
    text: () => 'In a bracket with a champion bet, only your champion pick plays with their character upgrades.',
    show: state => state.brackets >= 1
  }),
  shopItem('autochamp', 9, 'Auto Champion Bet', 72989439, 2000, 1, 'opener', {
    max: 1,
    keep: true,
    text: () => 'Places the champion bet for you when a bracket opens for betting.',
    show: state => state.brackets >= 1
  }),
  shopItem('bracket', 9, 'New Bracket', 12580477, 1, 1, 'opener', {
    max: BRACKET_MAX - 1,
    text: level => `Opens the ${bracketName(level + 2)}: nine more boards at higher stakes.`,
    maxText: 'All nine brackets are open.',
    show: state => state.brackets >= 1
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
export const categoryOf = id => CATEGORIES.find(([, pattern]) => pattern.test(id))?.[0] || 'Other';
for (const item of ITEMS) item.art = /^calls\d$/.test(item.id) ? CALL_ART[Number(item.id.slice(5)) - 1] : ART[item.id];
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
export function tooltip(state, id) {
  const item = ITEM[id],
    level = lvl(state, id),
    plus = amount => '+' + fmt(amount),
    atMax = level >= item.max;
  const rows = (now, next) => [`Now: ${now}`, ...(atMax || next == null ? [] : [`Next level: ${next}`])];
  if (/^calls\d$/.test(id)) {
    const board = Number(id.slice(5)),
      unit = callUnit(board),
      perCall = amount => plus(amount) + (Math.abs(amount - 1) < EPSILON ? ' coin' : ' coins') + ' a call';
    return [
      `Each correct call on Board ${board} pays ${fmt(unit)} more coins; every level adds 15% more than the last.`,
      ...rows(perCall(unit * levelValue(level)), perCall(unit * levelValue(level + 1))),
      `A correct call there pays ${fmt(correctPayout(state, board, board))} coins in total.`
    ];
  }
  if (FEE[id]) {
    const [perLevel, when] = FEE[id],
      amount = perLevel * power(id);
    return [
      `+${fmt(amount)} for ${when}, in every duel. 15% more each level.`,
      ...rows(plus(amount * levelValue(level)), plus(amount * levelValue(level + 1)))
    ];
  }
  if (TIER_PCT[id]) {
    const percent = TIER_PCT[id];
    return [
      `+${percent}% on everything a duel pays when ${TIER_WHO[id]} wins it.`,
      ...rows(`+${percent * level}%`, `+${percent * (level + 1)}%`)
    ];
  }
  if (WIN[id]) {
    const [perLevel, when] = WIN[id],
      amount = perLevel * power(id);
    return [
      `+${fmt(amount)} whenever ${when}. 15% more each level.`,
      ...rows(plus(amount * levelValue(level)), plus(amount * levelValue(level + 1)))
    ];
  }
  if (id === 'exodia')
    return [
      'Exodia wins pay a jackpot, doubled if you backed the winner. Each level doubles it.',
      ...rows(fmt(jackpotBase(id, state)), fmt(jackpotBase(id, { items: { [id]: level + 1 } })))
    ];
  if (id === 'longgame') {
    const amount = power(id);
    return [
      `+${fmt(amount)} when a duel goes past turn 10, +10% for each extra turn (up to double). 15% more each level.`,
      ...rows(plus(amount * levelValue(level)), plus(amount * levelValue(level + 1)))
    ];
  }
  if (id === 'speed')
    return [
      'Every duel plays 0.1× faster per level, up to 8×.',
      ...rows(speedAt(level) + '×', speedAt(level + 1) + '×')
    ];
  if (id === 'autobet')
    return [
      'Bets for you once a betting screen has been up this long. 15% shorter each level, down to 0.5 s.',
      ...rows(level ? autoSeconds(level) + ' s' : 'off', autoSeconds(level + 1) + ' s')
    ];
  if (id === 'scout') return ['Auto Bet backs the higher-tier CPU (random when the tiers are equal).'];
  if (id === 'highroller') return ['Doubles everything you earn.', ...rows('×' + 2 ** level, '×' + 2 ** (level + 1))];
  if (id === 'purse')
    return ['+50% on correct champion bets, per level.', ...rows(`+${50 * level}%`, `+${50 * (level + 1)}%`)];
  if (/^char_/.test(id)) {
    const boost = ITEM[id].boost || 1,
      amount = 2 * power(id) * boost,
      name = ITEM[id].charName;
    return [
      `+${fmt(amount)} whenever ${name} wins a duel. 15% more each level.${ITEM[id].ucCount ? ` Covers all ${ITEM[id].ucCount} Ultimate Collectors.` : ''}`,
      ...rows(plus(amount * levelValue(level)), plus(amount * levelValue(level + 1)))
    ];
  }
  if (id === 'autochamp') return ['Places your champion bet as soon as a bracket opens (picks like Auto Bet).'];
  if (id === 'bracket')
    return [
      `Opens the ${bracketName(state.brackets + 1) || 'next bracket'}: 9 more CPUs on 9 more boards, at higher stakes.`,
      `${state.brackets} of ${BRACKET_MAX} brackets open.`
    ];
  return [item.text(level)];
}
export const ITEM = Object.fromEntries(ITEMS.map(item => [item.id, item]));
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
  const averageWin = labels?.length
    ? labels.reduce((sum, label) => sum + (TIER_WIN[label] ?? 0.5), 0) / labels.length
    : 0.5;
  return Math.min(3, Math.max(1, 0.5 / averageWin));
};
// Adds one "<name> Wins" item per character and one shared item for every Ultimate Collector.
// list: [{ id, name, rank, sprite, labels, uc }].
export function registerCharacters(list) {
  charOrder = null;
  const collectors = list.filter(character => character.uc),
    addItem = item => {
      if (!ITEM[item.id]) {
        ITEMS.push(item);
        ITEM[item.id] = item;
      }
    };
  for (const character of list.filter(character => !character.uc)) {
    CHAR_ITEM[character.id] = 'char_' + character.id;
    addItem(
      shopItem('char_' + character.id, 1, character.name + ' Wins', 0, 4 * 3 ** character.rank, ITEM_GROWTH, 'simple', {
        text: () => `Pays whenever ${character.name} wins a duel.`,
        show: () => true,
        portrait: character.sprite,
        charName: character.name,
        boost: winBoost(character.labels)
      })
    );
  }
  if (collectors.length) {
    for (const character of collectors) CHAR_ITEM[character.id] = 'char_uc';
    const rank = Math.max(...collectors.map(character => character.rank));
    addItem(
      shopItem(
        'char_uc',
        1,
        'Ultimate Collector Wins',
        0,
        4 * 3 ** rank * Math.sqrt(collectors.length),
        ITEM_GROWTH,
        'simple',
        {
          text: () => 'Pays whenever any Ultimate Collector wins a duel.',
          show: () => true,
          portrait: collectors[0].sprite,
          charName: 'an Ultimate Collector',
          ucCount: collectors.length,
          boost: winBoost(collectors.flatMap(character => character.labels || []))
        }
      )
    );
  }
}
// The price of level `level` + 1 of item id before the Haggler discount (see price).
export function itemCost(id, level) {
  const item = ITEM[id];
  // Duel Speed: the first five levels are cheap (the 5th costs 50), then its ×1.8 climb continues from there.
  if (id === 'speed') return Math.ceil(50 * item.growth ** (level - 4));
  if (id === 'bracket') return bracketOpenerCost(level + 1);
  if (/^open\d$/.test(id)) return boardOpenerCost(Number(id.slice(4))); // +level keeps every price strictly rising, even while rounding would repeat a small number.
  return Math.ceil(item.base * (item.growth * (growsExp(id) ? GROWTH : 1)) ** level + level);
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
// Save limits: the FPS Cap's lowest choice and "no cap" (120), the longest cheer boost kept on load (seconds), the most
// sleeves kept and the most relics or curses kept per character.
const FPS_CAP_MIN = 30;
const FPS_UNCAPPED = 120;
const CHEER_LEFT_MAX = 60;
const SAVED_SLEEVES_MAX = 400;
const SAVED_MODS_MAX = 9;
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
// Rebuilds a save from untrusted JSON: every field checked, clamped or defaulted; unknown fields dropped.
export function sanitize(raw) {
  const state = newState();
  if (!raw || typeof raw !== 'object') return state;
  state.coins = Math.max(0, num(raw.coins, START_COINS));
  state.earned = Math.max(0, num(raw.earned));
  state.spent = Math.max(0, num(raw.spent));
  for (const item of ITEMS) {
    const level = Math.floor(num(raw.items?.[item.id]));
    if (level > 0) state.items[item.id] = Math.min(level, item.max);
  }
  state.boards = Math.min(BOARD_MAX, Math.max(1, Math.floor(num(raw.boards, 1))));
  state.brackets = Math.min(BRACKET_MAX, Math.max(0, Math.floor(num(raw.brackets))));
  if (state.boards < BOARD_MAX) state.brackets = 0;
  else state.brackets = Math.max(1, state.brackets);
  for (const field of ['bets', 'correct', 'exodia', 'destiny', 'champions'])
    state.stats[field] = Math.max(0, Math.floor(num(raw.stats?.[field])));
  for (const [slot, count] of Object.entries(raw.stats?.slots || {}))
    if (/^\d$/.test(slot)) state.stats.slots[slot] = Math.max(0, Math.floor(num(count)));
  if (['full', 'light', 'off'].includes(raw.settings?.fx)) state.settings.fx = raw.settings.fx;
  if (raw.settings?.bgRun) state.settings.bgRun = true;
  state.settings.infinite = debugAllowed && !!raw.settings?.infinite;
  for (const itemId of ['scout', 'betpay', 'betfav', 'autochamp', 'autobet', 'destiny', 'fairfight', 'champstage'])
    if (raw.settings?.off?.[itemId]) state.settings.off[itemId] = true;
  if (raw.settings?.noCoins) state.settings.noCoins = true;
  if (raw.settings?.noCheerMusic) state.settings.noCheerMusic = true;
  if (raw.settings?.destinyAuto === true) state.settings.destinyAuto = true;
  if (raw.settings?.perf) state.settings.perf = true;
  {
    const fps = Math.round(Number(raw.settings?.fps) / 10) * 10;
    if (fps >= FPS_CAP_MIN && fps < FPS_UNCAPPED) state.settings.fps = fps;
  } // Performance mode (idle-bets.js perf()); FPS Cap (fps(), none = 120)
  if (raw.deckStats && typeof raw.deckStats === 'object')
    for (const [deckKey, record] of Object.entries(raw.deckStats))
      if (/^\d+:\d+$/.test(deckKey) && Array.isArray(record) && record.length === 4)
        state.deckStats[deckKey] = record.map(count => Math.max(0, Math.floor(num(count))));
  // Character wins come from the deck stats (older saves had no separate count).
  state.charWins = {};
  for (const [deckKey, record] of Object.entries(state.deckStats))
    addCharWin(state, Number(deckKey.split(':')[0]), record[1]);
  state.guide = Math.max(0, Math.min(GUIDE_DONE, Math.floor(num(raw.guide))));
  if (!('guide' in raw) && state.stats.bets > 0) state.guide = GUIDE_DONE; // older saves: no guide
  state.stars = Math.max(0, Math.floor(num(raw.stars)));
  // Destiny Duel milestones already played (older saves: the ones their coins have already passed count as played).
  state.destiny =
    'destiny' in raw
      ? Math.max(0, Math.floor(num(raw.destiny)))
      : Math.max(DESTINY_FIRST - 1, Math.floor(Math.log10(Math.max(1, num(raw.coins))) + EPSILON));
  state.destinyTut = !!raw.destinyTut;
  // Saves from before 2026-11-29 kept the Destiny Duels played across a Regress: a milestone this run never reached is not
  // played (coins can't pass start + this run's earnings), so this run's Destiny Duels open again.
  if (
    'destiny' in raw &&
    state.destiny >= DESTINY_FIRST &&
    state.destiny > destinyMilestone(Math.floor(Math.log10(Math.max(1, state.earned + START_COINS)) + EPSILON))
  )
    state.destiny = DESTINY_FIRST - 1;
  // A Destiny Duel the last session left unfinished: not played, and its all-in bet comes back.
  if (raw.destinyOpen && typeof raw.destinyOpen === 'object') {
    state.destiny = Math.max(0, Math.floor(num(raw.destinyOpen.prev)));
    if (!raw.settings?.infinite) state.coins += Math.max(0, num(raw.destinyOpen.stake));
  }
  // A Destiny Duel the player said No to (user, 2026-11-30) waits on the D button across reloads, until it is played.
  state.destinyWait = Math.max(0, Math.floor(num(raw.destinyWait)));
  if (state.destinyWait <= state.destiny) state.destinyWait = 0;
  state.cheer = Math.max(0, Math.min(1, num(raw.cheer)));
  state.cheerLeft = Math.max(0, Math.min(CHEER_LEFT_MAX, num(raw.cheerLeft)));
  state.tierTip = !!raw.tierTip;
  state.tips = {};
  for (const tip of ['cheer', 'fire', 'heal', 'draw', 'exodia', 'menus']) if (raw.tips?.[tip]) state.tips[tip] = true;
  // Roster (older saves have none: the game fills it from the characters they had upgraded, rosterInit false).
  state.roster = {};
  for (const tier of ROSTER_TIERS) {
    const ids = raw.roster?.[tier];
    if (Array.isArray(ids)) state.roster[tier] = [...new Set(ids.map(Number).filter(Number.isFinite))];
  }
  state.slots = {};
  for (const tier of ROSTER_TIERS) {
    const count = Math.floor(num(raw.slots?.[tier]));
    if (count > 0) state.slots[tier] = count;
  }
  state.rosterPicks = Math.max(0, Math.min(ROSTER_TIERS.length, Math.floor(num(raw.rosterPicks))));
  state.destinyPlayed = Math.max(0, Math.floor(num(raw.destinyPlayed)));
  state.rosterInit = !!raw.rosterInit;
  state.regresses = Math.max(0, Math.floor(num(raw.regresses)));
  state.lifetime = Math.max(0, num(raw.lifetime));
  state.debugUsed = !!raw.debugUsed || !!raw.settings?.infinite;
  // Card sleeves bought here and each roster character's choice (2026-12-01); unknown or unowned choices fall back to the normal back.
  if (Array.isArray(raw.sleeves))
    state.sleeves = [...new Set(raw.sleeves.map(String).filter(sleeveKeyOk))].slice(0, SAVED_SLEEVES_MAX);
  earnSleeves(state);
  if (raw.charSleeve && typeof raw.charSleeve === 'object')
    for (const [id, sleeveKey] of Object.entries(raw.charSleeve))
      if (/^(\d+|uc)$/.test(id) && sleeveKeyOk(String(sleeveKey)) && sleeveOwned(state, String(sleeveKey)))
        state.charSleeve[id] = String(sleeveKey);
  // Seed Money used to have 4 levels; levels past the first are Nest Egg now (the root node, 2026-11-26).
  const rawTree = { ...(raw.tree && typeof raw.tree === 'object' ? raw.tree : {}) };
  if (num(rawTree.seed) > 1) {
    rawTree.nest = Math.max(num(rawTree.nest), num(rawTree.seed) - 1);
    rawTree.seed = 1;
  }
  for (const node of TREE) {
    const level = Math.floor(num(rawTree[node.id]));
    if (level > 0) state.tree[node.id] = Math.min(level, node.max);
  }
  if (raw.chars && typeof raw.chars === 'object')
    for (const [id, rawUps] of Object.entries(raw.chars)) {
      if (!/^(\d+|uc)$/.test(id) || !rawUps || typeof rawUps !== 'object') continue;
      const upgrades = {};
      for (const kind of ['spot', 'card', 'lp', 'foe', 'fan', 'fused']) {
        const level = Math.floor(num(rawUps[kind]));
        if (level > 0) upgrades[kind] = Math.min(level, CHAR_UP[kind].max);
      }
      if (rawUps.fanOff) upgrades.fanOff = true;
      for (const listKey of ['relics', 'curses'])
        if (Array.isArray(rawUps[listKey])) {
          const counts = {};
          upgrades[listKey] = rawUps[listKey]
            .filter(
              key =>
                typeof key === 'string' &&
                (counts[key] = (counts[key] || 0) + 1) <= modLimit(listKey === 'relics' ? 'relic' : 'curse', key)
            )
            .slice(0, SAVED_MODS_MAX);
        }
      if (Object.keys(upgrades).length) state.chars[id] = upgrades;
    }
  if (Array.isArray(raw.brackets_saved))
    state.brackets_saved = raw.brackets_saved
      .filter(saved => saved && Array.isArray(saved.roster) && saved.roster.length === ROSTER_SIZE)
      .slice(0, BRACKET_MAX);
  if (raw.pendingRun) return startRun(state); // left mid-regress: the new run starts now
  return state;
}
// True with infinite (debug) money or enough coins.
export const canAfford = (state, cost) => state.settings.infinite || state.coins >= cost;
// Pays `cost` (nothing is taken with infinite money, but state.spent still counts it); false when it cannot be afforded.
export function spend(state, cost) {
  if (!canAfford(state, cost)) return false;
  if (!state.settings.infinite) state.coins -= cost;
  state.spent += cost;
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
// The character ids in a tier of the roster.
export const rosterOf = (state, tier) => state.roster?.[tier] || [];
// Character upgrades only touch the deck of the tier they joined your roster in (user, 2026-11-29): a seat is upgraded when
// its tier label is a roster tier that holds this character.
export const upgraded = (state, id, label) =>
  id != null &&
  !!label &&
  (CHAR_ITEM[id] === 'char_uc'
    ? rosterOf(state, label).some(charId => CHAR_ITEM[charId] === 'char_uc')
    : rosterOf(state, label).includes(Number(id))); // Ultimate Collectors share one item
// The roster tier that holds character id, or null.
export const rosterTierOf = (state, id) =>
  ROSTER_TIERS.find(tier => rosterOf(state, tier).includes(Number(id))) || null;
export const inRoster = (state, id) => ROSTER_TIERS.some(tier => rosterOf(state, tier).includes(Number(id)));
// True when a roster character is paid through shop item itemId (every Ultimate Collector shares 'char_uc').
const itemInRoster = (state, itemId) =>
  ROSTER_TIERS.some(tier => rosterOf(state, tier).some(id => (CHAR_ITEM[id] || 'char_' + id) === itemId));
// The tier the next Destiny Duel pick fills, or null once all four are picked.
export const rosterPickTier = state => ROSTER_TIERS[state.rosterPicks || 0] || null;
// Slots in a tier: 1 once its Destiny Duel pick is done, plus the slots bought.
export const slotCap = (state, tier) =>
  (ROSTER_TIERS.indexOf(tier) < (state.rosterPicks || 0) ? 1 : 0) + (state.slots?.[tier] || 0);
export const openSlots = (state, tier) => Math.max(0, slotCap(state, tier) - rosterOf(state, tier).length);
// Extra slots go on sale after SLOTS_AFTER Destiny Duels.
export const slotsUnlocked = state => (state.destinyPlayed || 0) >= SLOTS_AFTER;
// Each extra slot in a tier costs 100 times the last (SLOT_BASE for the first), less the Haggler discount.
export const slotCost = (state, tier) =>
  Math.ceil(SLOT_BASE[tier] * 100 ** (state.slots?.[tier] || 0) * discount(state));
// Buys one more slot in a tier; false when slots are locked or it cannot be afforded.
export function buySlot(state, tier) {
  if (!slotsUnlocked(state) || !ROSTER_TIERS.includes(tier)) return false;
  if (!spend(state, slotCost(state, tier))) return false;
  (state.slots ??= {})[tier] = (state.slots[tier] || 0) + 1;
  return true;
}
// Puts character id in an open slot of a tier; false when the tier is full or already holds it.
export function rosterAdd(state, tier, id) {
  id = Number(id);
  if (!ROSTER_TIERS.includes(tier) || openSlots(state, tier) < 1 || rosterOf(state, tier).includes(id)) return false;
  ((state.roster ??= {})[tier] ??= []).push(id);
  return true;
}
// A Destiny Duel pick that won: the duelist joins that tier and the next pick moves to the next tier.
export function rosterWin(state, tier, id) {
  if (rosterPickTier(state) !== tier) return false;
  state.rosterPicks = (state.rosterPicks || 0) + 1;
  return rosterAdd(state, tier, id);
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
// earned it is written into state.sleeves (earnSleeves), so it stays through Regress, Reset aside.
const SLEEVE_EARNED = new Map([['solid-gold', state => sleeveLifetime(state) >= SLEEVE_LIFETIME]]);
// True for a sleeve that is earned, never sold.
export const sleeveEarnedOnly = key => SLEEVE_EARNED.has(String(key ?? ''));
// Writes newly earned sleeves into state.sleeves; returns their keys.
export function earnSleeves(state) {
  const added = [];
  for (const [key, isEarned] of SLEEVE_EARNED)
    if (isEarned(state) && !(state.sleeves || []).includes(key)) {
      (state.sleeves ??= []).push(key);
      added.push(key);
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
  SLEEVE_TIERS.flatMap((ids, tier) => ids.map(id => [id, tier])).concat(
    SLEEVE_TIERS_DEC7.flatMap((ids, tier) => ids.map(id => [id, tier]))
  )
);
// A sleeve key: a duelist id (up to 4 digits) or a card sleeve's key.
export const sleeveKeyOk = key => typeof key === 'string' && /^(\d{1,4}|[a-z0-9-]{1,64})$/.test(key);
const isDuelistSleeve = key => /^\d+$/.test(key);
// -1 free, 0-9 a price tier, null unknown (a sleeve added to the game later and not ranked here: not sold).
export function sleeveTier(key) {
  key = String(key ?? '');
  if (!sleeveKeyOk(key)) return null;
  if (SLEEVE_FREE.includes(key)) return -1;
  if (isDuelistSleeve(key)) return SLEEVE_DUELIST_TIER;
  return sleeveEarnedOnly(key) ? SLEEVE_TIERS.length - 1 : (SLEEVE_TIER_OF.get(key) ?? null);
} // earned ones sort with the top tier
// The price of a sleeve tier: SLEEVE_MIN times 10 per tier; free below tier 0.
export const sleeveTierPrice = tier => (tier < 0 ? 0 : SLEEVE_MIN * 10 ** tier);
// The sleeve's price, or null when it is not sold.
export function sleevePrice(key) {
  const tier = sleeveTier(key);
  return tier == null || sleeveEarnedOnly(key) ? null : sleeveTierPrice(tier);
} // null: not for sale
// Free, bought or earned.
export const sleeveOwned = (state, key) => {
  key = String(key ?? '');
  return sleeveTier(key) === -1 || (state.sleeves || []).includes(key) || !!SLEEVE_EARNED.get(key)?.(state);
};
// Buys a sleeve that is sold and not owned yet; false otherwise or when it cannot be afforded.
export function buySleeve(state, key) {
  key = String(key ?? '');
  const cost = sleevePrice(key);
  if (cost == null || sleeveOwned(state, key)) return false;
  if (!spend(state, cost)) return false;
  (state.sleeves ??= []).push(key);
  return true;
}
// A roster character's sleeve (Ultimate Collectors share one page, so one choice). '' or null: the normal card back.
export function setCharSleeve(state, id, key) {
  const pageKey = charKey(id);
  key = key == null ? '' : String(key);
  if (key && !sleeveOwned(state, key)) return false;
  state.charSleeve ??= {};
  if (key) state.charSleeve[pageKey] = key;
  else delete state.charSleeve[pageKey];
  return true;
}
// The roster character's chosen sleeve while it is still owned, else null.
export const charSleeve = (state, id) => {
  const key = state.charSleeve?.[charKey(id)];
  return key && sleeveOwned(state, key) ? key : null;
};

// ---- Destiny Duel (user, 2026-11-26): the first time your coins reach each power of 100 up to 100M (100, 10K, 1M, 100M),
// then each power of 1000 after it (100B, 100T, ...), a forced duel where you bet everything you hold on one duelist; a
// right call pays a flat 5x, whatever you own. ----
export const DESTINY_FIRST = 2,
  DESTINY_PAYOUT = 5;
// ---- Cheer bar (user, 2026-11-28): taps on the duels fill it (150 taps at first), the Crowd upgrade fills it by itself, a
// little and then more and more; full, it doubles all income for 10 s (Encore: longer), then empties (Afterglow keeps some). ----
const cheerLevel = (state, id) => state.items?.[id] || 0;
// 50 taps fill the bar at first (was 150; itch.io feedback 2026-11-29: "takes way too many clicks").
export const tapFill = state => (1 / 50) * (1 + 0.25 * cheerLevel(state, 'cheer_tap'));
// Crowd: bar fill per second, rising a little faster than its level.
export const autoFill = state => {
  const level = cheerLevel(state, 'cheer_auto');
  return level ? 0.0003 * level * 1.08 ** level : 0;
}; // per second (much slower, user 2026-11-29)
// Seconds of boosted income once the bar fills.
export const cheerTime = state => 10;
// Afterglow: the part of the bar kept when the boost ends (10% per level).
export const cheerKeep = state => 0.1 * cheerLevel(state, 'cheer_keep');
export const CHEER_MULT = 2;
// Sleight of Hand: level L taps every (11-L)th cheat icon by itself (level 10: every one).
export const autoCheatEvery = state => {
  const level = Math.min(10, cheerLevel(state, 'cheer_cheat'));
  return level ? 11 - level : 0;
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
const autoCheatText = level => {
  const nth = 11 - Math.min(10, level);
  return nth <= 1 ? 'every' : 'every ' + ordinal(nth);
};
const cap = text => text[0].toUpperCase() + text.slice(1);
export const tapCoins = state => cheerLevel(state, 'cheer_coin'); // Applause: coins per cheer tap
export const cheerBoost = state =>
  Math.round(CHEER_MULT * (1 + 0.1 * Math.min(100, cheerLevel(state, 'cheer_long'))) * 10) / 10; // x2, +10% per Encore level (up to +1000%)
// The cheer multiplier now: cheerBoost while the boost runs, else 1.
export const cheerMult = state => ((state.cheerLeft || 0) > 0 ? cheerBoost(state) : 1);
// Advances the bar by dt seconds; returns 'start' when it fills up and 'end' when the double income runs out.
export function cheerTick(state, dt) {
  if ((state.cheerLeft || 0) > 0) {
    state.cheerLeft -= dt;
    if (state.cheerLeft <= 0) {
      state.cheerLeft = 0;
      state.cheer = cheerKeep(state);
      return 'end';
    }
    return null;
  }
  state.cheer = Math.min(1, (state.cheer || 0) + autoFill(state) * dt);
  if (state.cheer >= 1) {
    state.cheer = 0;
    state.cheerLeft = cheerTime(state);
    return 'start';
  }
  return null;
}
// One tap on a duel: fills the bar by tapFill (ignored while the boost runs); returns 'start' when it fills.
export function cheerTap(state) {
  if ((state.cheerLeft || 0) > 0) return null;
  state.cheer = Math.min(1, (state.cheer || 0) + tapFill(state));
  if (state.cheer >= 1) {
    state.cheer = 0;
    state.cheerLeft = cheerTime(state);
    return 'start';
  }
  return null;
}
// ---- Cheats (user, 2026-11-28): icons that pop up during a duel you bet on. Fire: 500 damage to the opponent; Cross: your
// duelist gains 500 LP (each about once every 2 turns); Hand: your duelist draws 1 card (rarer). Each applies at the next
// phase change; the duel is recorded again from the same seed with the cheat in it. ----
// How strong a cheat is: Fire/Heal 500 + 100 per Wildfire/Second Breath level; Draw 1 + 1 per Deep Pockets level.
export const cheatAmount = (state, kind) =>
  kind === 'fire'
    ? 500 + 100 * cheerLevel(state, 'cheer_burn')
    : kind === 'heal'
      ? 500 + 100 * cheerLevel(state, 'cheer_mend')
      : kind === 'draw'
        ? 1 + cheerLevel(state, 'cheer_draw')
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
export function cheatScript(cheat) {
  const amount = Math.max(1, Math.floor(Number(cheat.amt) || (cheat.kind === 'draw' ? 1 : 500)));
  const operation =
      cheat.kind === 'exodia'
        ? `Duel.SetLP(${1 - cheat.p},0)`
        : cheat.kind === 'draw'
          ? `Duel.Draw(${cheat.p},${amount},REASON_EFFECT)`
          : cheat.kind === 'heal'
            ? `Duel.Recover(${cheat.p},${amount},REASON_EFFECT)`
            : `Duel.Damage(${1 - cheat.p},${amount},REASON_EFFECT)`,
    turn = Number(cheat.turn) || 0,
    phase = Number(cheat.phase) || 0;
  return `do local done=false local list={PHASE_DRAW,PHASE_STANDBY,PHASE_MAIN1,PHASE_BATTLE_START,PHASE_MAIN2,PHASE_END} for i=1,6 do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START+list[i]) e:SetCondition(function() return not done and (Duel.GetTurnCount()>${turn} or (Duel.GetTurnCount()==${turn} and Duel.GetCurrentPhase()>${phase})) end) e:SetOperation(function(e) done=true ${operation} end) Duel.RegisterEffect(e,${cheat.p}) end end`;
}
// Rolled at every phase change (about 6 a turn), so icons pop up at random moments all through a duel.
export const CHEAT_ROLLS_PER_TURN = 6;
// One roll (per turn; divide the odds by CHEAT_ROLLS_PER_TURN for a roll per phase): which cheat icon (if any) pops up.
export function cheatRoll(roll = Math.random()) {
  let acc = 0;
  for (const [kind, cheat] of Object.entries(CHEATS)) {
    acc += cheat.chance;
    if (roll < acc) return kind;
  }
  return null;
}
// The highest milestone at or below 10^exponent (its power of ten).
export const destinyMilestone = exponent =>
  exponent < DESTINY_FIRST ? 0 : exponent <= 8 ? exponent - (exponent % 2) : 8 + 3 * Math.floor((exponent - 8) / 3);
// Settings › Gameplay › Destiny Duels (user, 2026-11-30: "add a toggle in shadowbetting settings that can turn off destiny duels"):
// on by default; off, none starts and betting goes on. Milestones passed meanwhile are not played, so turning them back on
// starts the one the coins have reached.
export const destinyOn = state => !state.settings?.off?.destiny;
// Settings › Gameplay › Auto-play Destiny Duels (itch.io request, 2026-12-07: "make Destiny Duels automatic again"): off by
// default (you play them yourself). On, the CPU plays your duelist too: a recorded CPU vs CPU duel, same decks, seed and
// upgrades as the one you would play (idle-bets.js DestinyDuel.autoPlay), settled the same way. Only in this save.
export const destinyAuto = state => !!state.settings?.destinyAuto;
// The Destiny Duel milestone to play now (a power of ten the coins have reached and not played yet), or 0. Infinite
// money never triggers one.
export const destinyDue = state => {
  if (state.settings?.infinite || !destinyOn(state) || !(state.coins >= 10 ** DESTINY_FIRST)) return 0;
  const milestone = destinyMilestone(Math.floor(Math.log10(state.coins) + EPSILON));
  return milestone > (state.destiny || DESTINY_FIRST - 1) ? milestone : 0;
};
// Debug Infinite money: this run's earnings still grow (the shop reveals and Regress work for testing), lifetime does not.
export function earn(state, amount) {
  if (!(amount > 0)) return 0;
  state.coins += amount;
  state.earned += amount;
  if (state.settings?.infinite) {
    state.debugUsed = true;
    return amount;
  }
  state.lifetime = (state.lifetime || 0) + amount;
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
      ITEMS.filter(item => /^char_/.test(item.id))
        .sort(
          (a, b) =>
            itemCost(a.id, 0) - itemCost(b.id, 0) ||
            String(a.charName || a.name).localeCompare(String(b.charName || b.name))
        )
        .map((item, index) => [item.id, index])
    );
  }
  return charOrder.get(id) ?? 0;
};
// Total earnings before that character could show (see CHAR_REVEAL).
const charThreshold = id => CHAR_REVEAL * CHAR_STEP ** charIndex(id);
// Whether an item shows in the shop: owned, Lucky Calls 1, or enough earned (REVEAL of its first price, less with Fast
// Learner). A character shows only once in the roster.
export const revealed = (state, item) => {
  if (/^char_/.test(item.id)) return itemInRoster(state, item.id); // characters: only the roster
  const earnedSoFar = (state.earned || 0) / revealFactor(state);
  return (
    lvl(state, item.id) > 0 ||
    item.id === 'calls1' ||
    (earnedSoFar >= itemCost(item.id, 0) * REVEAL && (!/^char_/.test(item.id) || earnedSoFar >= charThreshold(item.id)))
  );
};
// The shop's items now: from an open board's set, past their show() milestone, revealed, and not a one-time opener
// already bought.
export const visibleItems = state =>
  ITEMS.filter(
    item =>
      item.set <= Math.max(state.boards, state.brackets ? 9 : 0) &&
      item.show(state) &&
      revealed(state, item) &&
      !(item.kind === 'opener' && !item.keep && lvl(state, item.id) >= item.max)
  );
// Owned and not switched off in Settings.
export const isOn = (state, id) => lvl(state, id) > 0 && !state.settings?.off?.[id];
// What an item costs you now: its price less the skill tree's Haggler discount.
export const price = (state, id, level) => Math.max(1, Math.ceil(itemCost(id, level) * discount(state)));
// Buys the next level of item id: { kind: 'board' | 'bracket' | 'item', cost }, or null when it cannot.
export function buy(state, id) {
  const item = ITEM[id],
    level = lvl(state, id);
  if (!item || level >= item.max || !item.show(state)) return null;
  const cost = price(state, id, level);
  if (!spend(state, cost)) return null;
  state.items[id] = level + 1;
  if (/^open\d$/.test(id)) {
    state.boards = Math.max(state.boards, Number(id.slice(4)));
    if (state.boards >= BOARD_MAX) {
      state.brackets = Math.max(1, state.brackets);
      return { kind: 'bracket', cost };
    }
    return { kind: 'board', cost };
  }
  if (id === 'bracket') {
    state.brackets = Math.min(BRACKET_MAX, state.brackets + 1);
    return { kind: 'bracket', cost };
  }
  return { kind: 'item', cost };
}

// ---- what things pay ----
export const speedOf = state => speedAt(lvl(state, 'speed'));
// Milliseconds between Auto Bet picks; 0 while it is off.
export const autoInterval = state => (isOn(state, 'autobet') ? autoSeconds(lvl(state, 'autobet')) * 1000 : 0);
const TIER_RANK = { 'Opening Duel': 0, 'Tier 1': 1, 'Tier 2': 2, 'Tier 3': 3, Endless: 4, 'World Championship': 4 };
// Strength order of a deck tier label (an unknown label ranks as Tier 2).
export const tierRank = label => TIER_RANK[label] ?? 2;
// What backing this duelist pays you if they win: the correct call plus their character Payout, raised by their tier's
// upgrade (Payout Sense; user, 2026-11-27: "whichever duelist would gain you the most from payout upgrades + tier upgrades").
export const winValue = (state, seat, level = 1, slot = 1) => {
  if (!seat) return 0;
  const itemId =
    seat.id != null && upgraded(state, seat.id, seat.label) ? CHAR_ITEM[seat.id] || 'char_' + seat.id : null;
  return withTierBonus(
    state,
    { winner: 0, winnerTier: seat.label || '' },
    {
      total: correctPayout(state, slot, level) + (itemId ? charWinPay(state, seat.id, lvl(state, itemId)) : 0),
      parts: []
    }
  ).total;
};
// The board header's "win" (Discord, 2026-12-01: "should actually reflect how much you'd be winning exactly, with the character
// and tier bonuses applied"): winValue for the backed duelist; before a pick, both duelists' values, lowest first.
export const winRange = (state, seats, level = 1, slot = 1) => {
  const values = (seats || []).filter(Boolean).map(seat => winValue(state, seat, level, slot));
  return values.length
    ? [Math.min(...values), Math.max(...values)]
    : [correctPayout(state, slot, level), correctPayout(state, slot, level)];
};
// The seat Auto Bet backs (0 or 1): Fan Club first, then Favourite, Scouting Report, Payout Sense, else random.
export function autoPick(state, seats, random = Math.random, { level = 1, slot = 1 } = {}) {
  // Fan Club: back the character you upgraded; if both are, the one with the higher Payout level.
  const fan = seats.map(seat =>
    seat && upgraded(state, seat.id, seat.label) && charUps(state, seat.id).fan && !charUps(state, seat.id).fanOff
      ? 1 + lvl(state, CHAR_ITEM[seat.id] || 'char_' + seat.id)
      : 0
  );
  if (fan[0] !== fan[1]) return fan[0] > fan[1] ? 0 : 1;
  if (isOn(state, 'betfav')) {
    const invested = seats.map(seat => (seat && upgraded(state, seat.id, seat.label) ? charInvest(state, seat.id) : 0));
    if (invested[0] !== invested[1]) return invested[0] > invested[1] ? 0 : 1;
  }
  // Scouting Report comes before Payout Sense, so switching it off is a real choice (user, 2026-11-27).
  if (isOn(state, 'scout')) {
    const firstRank = tierRank(seats[0].label),
      secondRank = tierRank(seats[1].label);
    if (firstRank !== secondRank) return firstRank > secondRank ? 0 : 1;
  }
  if (isOn(state, 'betpay')) {
    const values = seats.map(seat => winValue(state, seat, level, slot));
    if (Math.abs(values[0] - values[1]) > EPSILON * Math.max(values[0], values[1]))
      return values[0] > values[1] ? 0 : 1;
  }
  return random() < 0.5 ? 0 : 1;
}
// High Roller: everything x2 per level.
export const multiplier = state => 2 ** lvl(state, 'highroller');
// Coins one Calls level adds per correct call on a board: 1 on board 1, a quarter of the board's payout after.
export const callUnit = board => (board === 1 ? 1 : boardPayout(board) * 0.25);
// Every Calls item: +callUnit per correct call at level 1, each level worth 15% more than the one before.
export function callsBonus(slot, level) {
  return levelValue(level) * callUnit(slot);
}
// What a correct call pays on board `slot` played at `level`: the board payout plus the slot's Calls bonus scaled to
// that level, times High Roller, Interest and the Stakes node (+25% a level).
export const correctPayout = (state, slot, level) =>
  (boardPayout(level) + (callsBonus(slot, lvl(state, 'calls' + slot)) * levelScale(level)) / levelScale(slot)) *
  multiplier(state) *
  interest(state) *
  (1 + 0.25 * treeNodeLevel(state, 'stakes'));
// The dearer an income item's first purchase, the more each level earns: (first price / 15)^POWER, never under 1.
// POWER = ln 10 / ln BOARD_RATIO: each board's item set (BOARD_RATIO = 25× dearer) earns 10× the last, exactly like the stakes. With 0.75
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
export function jackpotBase(kind, state) {
  const level = lvl(state, kind);
  // Deck-outs pay Exodia's starting jackpot by default; the Deck-Out Jackpot item adds to it (Thronior, Discord 2026-11-26:
  // "by default, kind of like the exodia and destiny board jackpots ... the upgrade should just increase that amount").
  if (kind === 'deckout') return 50 * power('exodia') + 50 * levelValue(level) * power('deckout');
  if (kind === 'special') return 200 * power('exodia') + 200 * levelValue(level) * power('special'); // alternate wins: the same idea
  return (kind === 'exodia' || kind === 'stinker' ? 50 * 2 ** level : 0) * power(kind);
}
// Income from one replayed frame's events on a board of this level.
// Items pay the same on every board (like Cookie Clicker buildings, a new board never multiplies the old items);
// only the bets and the Calls items grow with a board's stakes. High Roller multiplies everything.
export const itemScale = state => multiplier(state) * interest(state);
// Event fields read below (idle-bets-sim.js): an attack's target -1 is a direct attack; a destroyed card's zone 4 is the
// Monster Zone (EDOPro LOCATION_MZONE); an activation's kind 2 is a Spell, 4 a Trap.
const DIRECT_ATTACK_TARGET = -1;
const ZONE_MONSTER = 4;
const ACTIVATION_SPELL = 2;
const ACTIVATION_TRAP = 4;
// Coins from one frame's events through the Card Fees items (summons, attacks, activations, destruction, LP changes).
export function eventIncome(state, events, level) {
  let total = 0;
  const scale = itemScale(state),
    feeIncome = (id, perLevel) => {
      const level = lvl(state, id);
      return level ? levelValue(level) * perLevel * power(id) : 0;
    };
  for (const event of events) {
    if (event[0] === 's' || event[0] === 'f') {
      total += feeIncome('fee_summon', 0.1);
      if (event[0] === 'f') total += feeIncome('fee_fusion', 1);
    } else if (event[0] === 'a') {
      total += feeIncome('fee_attack', 0.1);
      if (event[3] === DIRECT_ATTACK_TARGET) total += feeIncome('fee_direct', 0.5);
    } else if (event[0] === 'x' && (event[4] ?? ZONE_MONSTER) === ZONE_MONSTER) total += feeIncome('fee_destroy', 0.2);
    else if (event[0] === 'c') {
      if (event[3] === ACTIVATION_SPELL) total += feeIncome('fee_spell', 0.1);
      else if (event[3] === ACTIVATION_TRAP) total += feeIncome('fee_trap', 0.2);
    } else if (event[0] === 'l') {
      if (event[2] < 0) total += feeIncome('fee_damage', 0.2 * (-event[2] / 1000));
      else total += feeIncome('fee_heal', 0.5 * (event[2] / 1000));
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
// Feat thresholds: Flawless needs the winner at this LP or more, Long Game a duel past this turn, Blitz a win by this turn.
const FLAWLESS_LP = 8000;
const LONG_GAME_TURN = 10;
const BLITZ_TURN = 5;
// Everything a finished duel pays. result: {winner, reason, turns, winnerLp, winnerTier (deck label)};
// pick = the seat the player backed (null = no bet). Returns {total, parts:[[label, amount, big]]}.
export function duelPayout(state, result, level, slot, pick = null) {
  const parts = [],
    scale = itemScale(state),
    add = (label, amount, big = false) => {
      if (amount > 0) parts.push([label, amount, big]);
    };
  if (pick != null && result.winner === pick) add('Correct call', correctPayout(state, slot, level), true);
  const kind = winKind(result);
  const fever = 1 + 0.5 * treeNodeLevel(state, 'fever');
  if (kind === 'exodia') {
    const amount = jackpotBase(kind, state) * scale * fever * (pick != null && result.winner === pick ? 2 : 1);
    add('EXODIA JACKPOT', amount, true);
  }
  if (result.winner < 2 && result.winnerTier === 'Opening Duel') {
    const amount = jackpotBase('stinker', state) * scale * fever * (pick != null && result.winner === pick ? 2 : 1);
    add('STINKER JACKPOT', amount, true);
  }
  if (kind === 'deckout') add('Deck-out jackpot', jackpotBase('deckout', state) * scale * fever, true);
  if (kind === 'special') add('Alternate win jackpot', jackpotBase('special', state) * scale * fever, true);
  if (result.winner < 2 && upgraded(state, result.winnerId, result.winnerTier)) {
    const id = CHAR_ITEM[result.winnerId] || 'char_' + result.winnerId,
      level = lvl(state, id);
    if (level)
      add(
        id === 'char_uc' ? 'Ultimate Collector wins' : (ITEM[id]?.charName || 'Character') + ' wins',
        2 * levelValue(level) * power(id) * (ITEM[id]?.boost || 1) * scale
      );
  }
  if (result.winner < 2 && result.winnerLp >= FLAWLESS_LP)
    add('Flawless', 5 * levelReward(state, 'flawless') * power('flawless') * scale);
  if (result.turns > LONG_GAME_TURN)
    add('Long game', longGameFactor(result.turns) * levelReward(state, 'longgame') * power('longgame') * scale);
  if (result.winner < 2 && result.turns <= BLITZ_TURN)
    add('Blitz', 10 * levelReward(state, 'blitz') * power('blitz') * scale);
  return { total: parts.reduce((sum, part) => sum + part[1], 0), parts };
}

// How much you have put into a character: Payout levels plus every character upgrade (Loyal Backer).
export const charInvest = (state, id) => {
  const ups = charUps(state, id);
  return (
    lvl(state, CHAR_ITEM[id] || 'char_' + id) +
    (ups.spot || 0) +
    (ups.card || 0) +
    (ups.lp || 0) +
    (ups.foe || 0) +
    (ups.fan || 0) +
    (ups.relics || []).length +
    (ups.curses || []).length
  );
};
// What a character's win pays at a Payout level: scaled by the item's power, its win-rate boost and the global
// multipliers.
export const charWinPay = (state, id, level) => {
  const itemId = CHAR_ITEM[id] || 'char_' + id;
  return level ? 2 * levelValue(level) * power(itemId) * (ITEM[itemId]?.boost || 1) * itemScale(state) : 0;
};
// Shop bulk buying: how many levels howMany buys ('max': as many as you can afford) and what they cost together
// (Nori, Discord 2026-11-26: "Buy 5x, 10x, 50x or MAX"; the user: "Good point").
export function bulk(state, id, howMany) {
  const item = ITEM[id];
  let level = lvl(state, id),
    count = 0,
    cost = 0;
  if (!item) return { count, cost };
  const want = howMany === 'max' ? BULK_MAX_LEVELS : howMany;
  while (count < want && level < item.max) {
    const next = price(state, id, level);
    if (howMany === 'max' && !canAfford(state, cost + next)) break;
    cost += next;
    count++;
    level++;
  }
  return { count, cost };
}
// Long Game pays once per duel past turn 10: +10% per extra turn, at most double (it used to pay per extra turn, about
// 7.5× on an average duel, and ran away late: playtest 2026-11-26).
export const longGameFactor = turns => (turns > LONG_GAME_TURN ? 1 + Math.min(10, turns - LONG_GAME_TURN) / 10 : 0);

// Tier wins: a percentage on top of everything the duel paid (its fees, the call, jackpots, bonuses and feats).
// Each level adds the same share; the share is smaller for stronger tiers.
export const TIER_PCT = { tier1: 10, tier2: 7, tier3: 5, endless: 3 };
const TIER_LABEL = { tier1: 'Tier 1 upset', tier2: 'Tier 2 win', tier3: 'Tier 3 win', endless: 'Endless win' };
// A tier item's bonus in percent: its share per level times the levels owned.
export const tierPct = (state, tier) => (TIER_PCT[tier] ? TIER_PCT[tier] * lvl(state, tier) : 0);
// Adds the winner's tier bonus (shop item) and the skill tree's tier node (+20% a level) to `pay`, each as its own row
// in pay.parts; `fees` count toward the amount they apply to.
export function withTierBonus(state, result, pay, fees = 0) {
  const tier = result.winner < 2 ? tierKey(result.winnerTier || '') : null,
    pct = tierPct(state, tier),
    tierBonus = (pct / 100) * (pay.total + Math.max(0, fees || 0));
  const node = result.winner < 2 ? TIER_NODE[result.winnerTier] : null,
    nodePercent = node ? 20 * treeNodeLevel(state, node) : 0,
    nodeBonus = (nodePercent / 100) * (pay.total + Math.max(0, fees || 0));
  let out = pay;
  if (tierBonus > 0)
    out = { ...out, total: out.total + tierBonus, parts: [...out.parts, [`${TIER_LABEL[tier]} +${pct}%`, tierBonus]] };
  if (nodeBonus > 0)
    out = {
      ...out,
      total: out.total + nodeBonus,
      parts: [...out.parts, [`${TREE_BY[node].name} +${nodePercent}%`, nodeBonus]]
    };
  return out;
}

// Every finished duel the player's boards and brackets play, per deck ("id:tier" -> [duels, wins, Exodia wins, Destiny wins]).
export function recordDeckResult(state, seats, winner, reason) {
  seats.forEach((deck, seat) => {
    if (!deck) return;
    const deckKey = deck.id + ':' + deck.tier,
      record = (state.deckStats[deckKey] ??= [0, 0, 0, 0]);
    record[0]++;
    if (winner === seat) {
      record[1]++;
      addCharWin(state, deck.id, 1);
      if (EXODIA_WINS.includes(reason)) record[2]++;
      if (reason === WIN_REASON_DESTINY_BOARD) record[3]++;
    }
  });
}
const EXODIA_WINS = [16, 20, 31, 33];
// Counts wins per character; every Ultimate Collector also counts toward 'uc'.
function addCharWin(state, id, count) {
  state.charWins ??= {};
  state.charWins[id] = (state.charWins[id] || 0) + count;
  if (CHAR_ITEM[id] === 'char_uc') state.charWins.uc = (state.charWins.uc || 0) + count;
}

// ---- replay pacing ----
// Milliseconds: a phase-only frame, every other frame before its events add theirs, the most one frame may take, and
// the pause after a duel's last frame.
const PHASE_FRAME_MS = 120;
const FRAME_BASE_MS = 260;
const FRAME_MAX_MS = 1400;
const DUEL_END_MS = 900;
// How long each recorded frame stays on screen at 1× speed.
// A frame that only changes the phase passes quickly, so showing phases doesn't slow duels down.
export function frameDelay(frame) {
  if (!frame[1] && frame[0].length && frame[0].every(event => event[0] === 'p')) return PHASE_FRAME_MS;
  let delay = FRAME_BASE_MS;
  for (const event of frame[0]) {
    delay +=
      event[0] === 't'
        ? 520
        : event[0] === 'a'
          ? 360
          : event[0] === 'f'
            ? 420
            : event[0] === 'x'
              ? 200
              : event[0] === 'c'
                ? 220
                : event[0] === 's'
                  ? 160
                  : event[0] === 'l'
                    ? 140
                    : 0;
  }
  return Math.min(delay, FRAME_MAX_MS);
}
// The start time of each frame at 1x, and the duel's total length (900 ms after the last frame).
export function schedule(timeline) {
  let time = 0;
  const at = timeline.frames.map(frame => {
    const start = time;
    time += frameDelay(frame);
    return start;
  });
  return { at, total: time + DUEL_END_MS };
}
// A seat's LP in the last frame that has a board; START_LP when none.
export const finalLp = (timeline, seat) => {
  for (let i = timeline.frames.length - 1; i >= 0; i--) {
    const board = timeline.frames[i][1];
    if (board && board[seat]) return board[seat][0];
  }
  return START_LP;
};
// The result fields the payout and the screens read from a recorded duel.
export const resultOf = (timeline, decks) => ({
  winnerId: timeline.winner < 2 ? timeline.seats[timeline.winner]?.id : null,
  winner: timeline.winner,
  reason: timeline.reason,
  turns: timeline.turns,
  winnerLp: timeline.winner < 2 ? finalLp(timeline, timeline.winner) : 0,
  winnerTier: timeline.winner < 2 ? decks?.[timeline.winner]?.label || '' : ''
});
// Damage each seat dealt over the duel (from the other seat's LP losses).
export function damageDealt(timeline) {
  const dealt = [0, 0];
  for (const frame of timeline.frames)
    for (const event of frame[0]) if (event[0] === 'l' && event[2] < 0) dealt[1 - event[1]] += -event[2];
  return dealt;
}

// ---- brackets: a round-robin league of the same 9 CPUs on 9 boards; most wins takes it ----
// Round r pairs every CPU i with CPU i+r+1 (mod 9): 9 duels, everyone plays twice per round, and after 4 rounds
// (36 duels) every pair has met exactly once. Then the next 9 CPUs are drawn.
// A seeded random number generator (Mulberry32): each call returns the next number in [0, 1).
const MULBERRY32_STEP = 0x6d2b79f5;
const UINT32_RANGE = 4294967296; // 2 ** 32
export function rng(seed) {
  let rngState = seed >>> 0;
  return () => {
    rngState = (rngState + MULBERRY32_STEP) >>> 0;
    let mixed = rngState;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32_RANGE;
  };
}
// pool: [{id,tier,label}] every CPU deck of every tier. Characters don't repeat inside one roster.
// weight(id): Spotlight makes a character come up more often in brackets too.
// Draws per roster seat before giving up, and before allowing a duelist twice.
const ROSTER_DRAWS_PER_SEAT = 50;
const ROSTER_UNIQUE_DRAWS_PER_SEAT = 40;
export function pickRoster(pool, random, size = ROSTER_SIZE, weight = () => 1, who = id => id) {
  // who: decks that count as one duelist (Ultimate Collectors)
  const out = [],
    seen = new Set();
  let guard = 0;
  const total = pool.reduce((sum, deck) => sum + weight(deck.id), 0);
  // One deck, drawn with odds proportional to its weight.
  const draw = () => {
    let remaining = random() * total;
    for (const deck of pool) {
      remaining -= weight(deck.id);
      if (remaining <= 0) return deck;
    }
    return pool[pool.length - 1];
  };
  while (out.length < size && guard++ < size * ROSTER_DRAWS_PER_SEAT) {
    const deck = draw();
    if (seen.has(who(deck.id)) && guard < size * ROSTER_UNIQUE_DRAWS_PER_SEAT) continue;
    seen.add(who(deck.id));
    out.push(deck);
  }
  return out;
}
// Round `round`'s 9 duels as pairs of roster indexes; who sits first and the order are random.
export function roundPairs(round, random = Math.random, size = ROSTER_SIZE) {
  const pairs = [];
  for (let i = 0; i < size; i++) {
    const j = (i + round + 1) % size;
    pairs.push(random() < 0.5 ? [i, j] : [j, i]);
  }
  for (let i = pairs.length - 1; i > 0; i--) {
    const swap = Math.floor(random() * (i + 1));
    [pairs[i], pairs[swap]] = [pairs[swap], pairs[i]];
  }
  return pairs;
}
// Roster indexes ranked by wins, then damage dealt, then index.
export function standings(wins, damage) {
  return wins.map((_, i) => i).sort((a, b) => wins[b] - wins[a] || damage[b] - damage[a] || a - b);
}
// A champion bet's stake: 10 times board 9's stake in this bracket.
export const championStake = (state, bracket) => boardStake(slotLevel(9, bracket)) * 10;
// One of 9 contenders: a correct champion bet pays 10× its stake (before Champion's Purse and High Roller).
export const championPayout = (state, bracket) =>
  championStake(state, bracket) * 10 * (1 + 0.5 * lvl(state, 'purse')) * multiplier(state);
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
// The made-up prior record every deck starts from, and the base of a tier label not in TIER_BASE.
const PRIOR_WINS = 3;
const PRIOR_DUELS = 6;
const UNKNOWN_TIER_BASE = 1.5;
export function strength(deck, stats) {
  const record = stats?.[deck.id + ':' + deck.tier] || { g: 0, w: 0 };
  return ((TIER_BASE[deck.label] ?? UNKNOWN_TIER_BASE) * ((record.w + PRIOR_WINS) / (record.g + PRIOR_DUELS))) / 0.5;
}
// An unwatched duel's winning seat, drawn by relative strength.
export function modelWinner(deckA, deckB, stats, random) {
  const strengthA = strength(deckA, stats),
    strengthB = strength(deckB, stats);
  return random() < strengthA / (strengthA + strengthB) ? 0 : 1;
}
// The win reason of an unwatched win: Exodia (16) or Destiny Board (21) as often as the deck's record shows, else 1
// (LP reached 0).
export function modelWinKind(deck, stats, random) {
  const record = stats?.[deck.id + ':' + deck.tier];
  if (!record || !record.w) return WIN_REASON_LP_ZERO;
  const roll = random() * (record.w + 1);
  return roll < (record.ex || 0)
    ? WIN_REASON_EXODIA
    : roll < (record.ex || 0) + (record.de || 0)
      ? WIN_REASON_DESTINY_BOARD
      : WIN_REASON_LP_ZERO;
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
// From 1,000 Vg on, money is written in exponent form.
const EXPONENT_FROM = 1e66;
// Short money text: 12.3 and 1,234 below 10K, then 12.34K, 1.5M ... up to Vg, then exponent form.
export function fmt(n) {
  if (!Number.isFinite(n)) return '∞';
  const magnitude = Math.abs(n);
  if (magnitude < 100) return (Math.floor(n * 10) / 10).toLocaleString('en-US');
  if (magnitude < 1e4) return Math.floor(n).toLocaleString('en-US');
  const suffixIndex = Math.min(SUFFIX.length - 1, Math.floor(Math.log10(magnitude) / 3));
  if (suffixIndex >= SUFFIX.length - 1 && magnitude >= EXPONENT_FROM) return n.toExponential(2).replace('+', '');
  const scaled = Math.round((n / 1000 ** suffixIndex) * 1e9) / 1e9;
  return (
    (scaled >= 100 ? Math.floor(scaled) : Math.floor(scaled * 100) / 100).toLocaleString('en-US') + SUFFIX[suffixIndex]
  );
}

// ---- prestige: Regress turns coins into stars; stars buy skill-tree nodes that last through every regress ----
// (user, 2026-11-26; node kinds after Scritchy Scratchy's Jack Point tree: start-with nodes, stacking +% nodes, steeply
// rising costs, a prestige-currency node, a keep-on-reset node).
export const REGRESS_MIN = 1e6,
  STAR_COINS = 5e5;
// The level of skill tree node id.
const treeNodeLevel = (state, id) => state.tree?.[id] || 0;
export const treeLevel = treeNodeLevel;
// A node's cost curve: `first` times `ratio` per level owned, rounded up.
const geometricCost = (first, ratio) => level => Math.ceil(first * ratio ** level);
// Coins a run starts with: 5 with no node, 100 with Seed Money, 10 times more per Nest Egg level.
export const startCoins = level => (level ? 100 * 10 ** (level - 1) : START_COINS);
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
    cost: geometricCost(2, 2),
    req: ['seed', 1],
    at: [5, 1],
    text: level => `Start every run with ${fmt(startCoins(1 + level))} coins.`
  },
  {
    id: 'kit',
    branch: 'Bankroll',
    name: 'Starter Kit',
    max: 5,
    cost: geometricCost(2, 2),
    req: ['nest', 1],
    at: [3, 2],
    text: level => `Start with every Card Fee at level ${3 * level}.`
  },
  {
    id: 'haggle',
    branch: 'Bankroll',
    name: 'Haggler',
    max: 10,
    cost: geometricCost(2, 1.5),
    req: ['nest', 1],
    at: [4.4, 2.5],
    text: level => `Everything in the shop costs ${4 * level}% less.`
  },
  {
    id: 'pass',
    branch: 'Bankroll',
    name: 'Season Pass',
    max: 5,
    cost: geometricCost(3, 3),
    req: ['kit', 1],
    at: [1.5, 3.2],
    text: level => `Start with ${level + 1} boards open.`
  },
  {
    id: 'interest',
    branch: 'Interest',
    name: 'Compound Interest',
    max: 20,
    cost: geometricCost(1, 1.5),
    req: ['seed', 1],
    at: [7.5, 1.6],
    text: level => `+${10 * level}% on everything you earn.`
  },
  {
    id: 'fever',
    branch: 'Interest',
    name: 'Jackpot Fever',
    max: 10,
    cost: geometricCost(2, 1.6),
    req: ['interest', 2],
    at: [6.2, 3],
    text: level => `Jackpots pay +${50 * level}%.`
  },
  {
    id: 'stakes',
    branch: 'Interest',
    name: 'High Stakes',
    max: 10,
    cost: geometricCost(3, 1.6),
    req: ['interest', 3],
    at: [8.6, 3.1],
    text: level => `Correct calls pay +${25 * level}%.`
  },
  {
    id: 't1',
    branch: 'Interest',
    name: 'Underdog Fund',
    max: 10,
    cost: geometricCost(2, 1.6),
    req: ['fever', 1],
    at: [5.2, 4.4],
    text: level => `+${20 * level}% on everything a duel pays when an Opening or Tier 1 deck wins.`
  },
  {
    id: 't2',
    branch: 'Interest',
    name: 'Rising Stars',
    max: 10,
    cost: geometricCost(2, 1.6),
    req: ['fever', 1],
    at: [6.7, 4.7],
    text: level => `+${20 * level}% on everything a duel pays when a Tier 2 deck wins.`
  },
  {
    id: 't3',
    branch: 'Interest',
    name: 'Veterans',
    max: 10,
    cost: geometricCost(2, 1.6),
    req: ['stakes', 1],
    at: [8.2, 4.8],
    text: level => `+${20 * level}% on everything a duel pays when a Tier 3 deck wins.`
  },
  {
    id: 'tE',
    branch: 'Interest',
    name: 'Legends',
    max: 10,
    cost: geometricCost(2, 1.6),
    req: ['stakes', 1],
    at: [9.7, 4.5],
    text: level => `+${20 * level}% on everything a duel pays when an Endless deck wins.`
  },
  {
    id: 'quick',
    branch: 'Automation',
    name: 'Quick Start',
    max: 4,
    cost: geometricCost(1, 3),
    req: ['seed', 1],
    at: [10.8, 1.4],
    text: level => `Start with Duel Speed at level ${5 * level}.`
  },
  {
    id: 'order',
    branch: 'Automation',
    name: 'Standing Order',
    max: 4,
    cost: geometricCost(2, 2),
    req: ['quick', 1],
    at: [11, 2.9],
    text: level => `Start with Auto Bet at level ${3 * level}.`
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
    cost: geometricCost(2, 1.6),
    req: ['seed', 1],
    at: [13.4, 1],
    text: level => `+${10 * level}% stars from every regress.`
  },
  {
    id: 'learner',
    branch: 'Legacy',
    name: 'Fast Learner',
    max: 3,
    cost: geometricCost(3, 2),
    req: ['starpower', 1],
    at: [14.4, 2.3],
    text: level => `Upgrades and characters appear ${[0, 30, 55, 75][level]}% sooner.`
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
for (const node of TREE) node.art = TREE_ART[node.id];
// Every node's first level keeps its price; each later level costs 3× as much, 5% more per level on top (user,
// 2026-11-26: "make the upgrades for stars more expensive except for the first few"; +25% per level made Compound Interest
// alone cost 791K stars, out of reach, so the tree is about 58K stars now).
for (const node of TREE) {
  const base = node.cost;
  node.cost = level => (level < 1 ? base(level) : Math.ceil(base(level) * 3 * 1.05 ** (level - 1)));
}
export const TREE_BY = Object.fromEntries(TREE.map(node => [node.id, node]));
export const BRANCHES = ['Bankroll', 'Interest', 'Automation', 'Legacy'];
export const SK_UNIT = 56; // px per tree unit at zoom 1
// The tree stays hidden until the first regress (user, 2026-11-26).
export const treeUnlocked = state => state.regresses > 0 || state.stars > 0 || Object.keys(state.tree || {}).length > 0;
const TIER_NODE = {
  'Opening Duel': 't1',
  'Tier 1': 't1',
  'Tier 2': 't2',
  'Tier 3': 't3',
  Endless: 'tE',
  'World Championship': 'tE'
};
// Interest nodes: +10% on all income per level.
export const interest = state => 1 + 0.1 * treeNodeLevel(state, 'interest');
// Haggler: prices 4% lower per level.
export const discount = state => 1 - 0.04 * treeNodeLevel(state, 'haggle');
// Fast Learner: shop items show after 30%, 55% or 75% less earned.
const revealFactor = state => 1 - [0, 0.3, 0.55, 0.75][treeNodeLevel(state, 'learner')];
// Stars come from the coins earned this run (buying upgrades no longer costs stars; Cookie Clicker counts cookies baked
// this ascension). They grow with the cube root up to 1T (1M: 1 ★, 8M: 2 ★, 1B: 10 ★, 1T: 100 ★), then slower, with
// the log of the coins: 100 + 100 × log10(coins ÷ 1T)^1.5 (1e15: 619, 1e24: 4,256, 1e36: 11,857). It was 1 ★ per 500K,
// then a plain cube root, and bracket-scale coins maxed the whole tree in one regress (user, 2026-11-26: playtest).
const starMult = state => 1 + 0.1 * treeNodeLevel(state, 'starpower');
const STAR_KNEE = 1e12;
const rawStars = coins =>
  coins < REGRESS_MIN
    ? 0
    : coins < STAR_KNEE
      ? Math.cbrt(coins / REGRESS_MIN)
      : 100 + 100 * Math.log10(coins / STAR_KNEE) ** 1.5;
const starsAt = stars =>
  stars <= 100 ? stars ** 3 * REGRESS_MIN : STAR_KNEE * 10 ** (((stars - 100) / 100) ** (2 / 3)); // coins that give this many raw stars
export const runEarned = state => state.earned || 0;
// Stars a Regress would give now (Starpower adds 10% per level).
export const starsFor = state =>
  runEarned(state) >= REGRESS_MIN ? Math.floor(rawStars(runEarned(state)) * starMult(state) + EPSILON) : 0;
// Coins earned this run at which the next star comes.
export const nextStarAt = state => {
  const target = Math.max(1, starsFor(state) + 1);
  let coins = Math.ceil(starsAt(target / starMult(state))); // float dust: one step either way, at most
  if (starsFor({ ...state, earned: coins }) < target) coins = Math.ceil(coins * (1 + EPSILON) + 1);
  else if (coins - 1 !== coins && starsFor({ ...state, earned: coins - 1 }) >= target) coins -= 1;
  return coins;
};
// A node can be bought once its required node reaches the required level.
export const nodeOpen = (state, node) => !node.req || treeNodeLevel(state, node.req[0]) >= node.req[1];
// Buys the next level of tree node id with stars; false when it cannot.
export function buyNode(state, id) {
  const node = TREE_BY[id],
    level = treeNodeLevel(state, id);
  if (!node || level >= node.max || !nodeOpen(state, node)) return false;
  const cost = node.cost(level);
  if (state.stars < cost) return false;
  state.stars -= cost;
  state.tree[id] = level + 1;
  return true;
}
// A new run with the tree's start-with nodes; stars, the tree, records, stats and settings carry over.
export function startRun(state) {
  const keep = {
    tierTip: state.tierTip,
    tips: state.tips,
    roster: state.roster,
    slots: state.slots,
    rosterPicks: state.rosterPicks,
    destinyPlayed: state.destinyPlayed,
    rosterInit: state.rosterInit,
    destinyTut: state.destinyTut,
    stars: state.stars,
    tree: state.tree,
    regresses: state.regresses,
    lifetime: state.lifetime,
    debugUsed: state.debugUsed,
    sleeves: state.sleeves,
    charSleeve: state.charSleeve,
    deckStats: state.deckStats,
    charWins: state.charWins,
    stats: state.stats,
    settings: state.settings,
    guide: state.guide,
    chars: treeNodeLevel(state, 'friends') ? state.chars : {}
  };
  const run = Object.assign(newState(), keep);
  run.coins = startCoins(treeNodeLevel(state, 'seed') && 1 + treeNodeLevel(state, 'nest'));
  const fees = 3 * treeNodeLevel(state, 'kit');
  if (fees)
    for (const item of ITEMS)
      if (/^fee_/.test(item.id) && item.set <= 1) run.items[item.id] = Math.max(run.items[item.id] || 0, fees);
  const boards = 1 + treeNodeLevel(state, 'pass');
  for (let board = 2; board <= boards; board++) run.items['open' + board] = 1;
  run.boards = boards;
  if (treeNodeLevel(state, 'quick')) run.items.speed = 5 * treeNodeLevel(state, 'quick');
  if (treeNodeLevel(state, 'order')) run.items.autobet = 3 * treeNodeLevel(state, 'order');
  if (treeNodeLevel(state, 'insider')) run.items.scout = 1;
  if (treeNodeLevel(state, 'season')) run.items.autochamp = 1;
  return run;
}
// Regressing first adds the stars and leaves the run waiting (pendingRun), so the skill tree's start-with upgrades bought
// right then apply to the new run; finishRun starts it (user, Discord 2026-11-27: "The upgrade tree should appear before
// it regresses you"). A reload in between starts the new run at once.
export function regressBegin(state) {
  const gained = starsFor(state);
  if (!gained || state.pendingRun) return 0;
  state.stars += gained;
  state.regresses = (state.regresses || 0) + 1;
  state.pendingRun = true;
  return gained;
}
// Starts the new run regressBegin left waiting.
export const finishRun = state => startRun({ ...state, pendingRun: false });
// Regress in one step: { state, gained }, or null when it would give no stars.
export function regress(state) {
  const gained = regressBegin(state);
  if (!gained) return null;
  return { state: finishRun(state), gained };
}

// ---- character upgrades: each CPU character has a page of upgrades (user, 2026-11-26) ----
// Payout is the char_ item. The rest live in state.chars[id] ('uc' = every Ultimate Collector): spot (appears more often),
// card (starts each duel with its signature card), lp (+100 starting LP), foe (opponent −100 starting LP), relics and
// curses (3 tailored each, idle-bets-mods.json). Prices are multiples of the character's payout price.
// fan (Fan Club): Auto Bet backs this character whenever they duel (Discord 2026-11-26: the user and Nori).
// Relics: one copy each (3 stacking copies were too strong); curses: up to 3 stacking copies, except the ones that do
// not stack, as in singleplayer (feedback_update.nonstackable_curses + Mercy once per duel). After all three relics, a
// super expensive Fused Relic: one fused relic from the main game's fusion pool, picked by simulation for that character
// (the user, Discord #shadow-betting and 2026-11-27).
export const MOD_COPIES = 3;
// How many copies of key the list holds.
export const copies = (list, key) => (list || []).filter(entry => entry === key).length;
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
export const modLimit = (kind, key) => (kind === 'relic' ? 1 : CURSE_ONCE.has(key) ? 1 : MOD_COPIES);
export const CHAR_UP = {
  spot: { max: 10, mult: 1.5, growth: 1.6 },
  card: { max: 1, mult: 4, growth: 1 },
  lp: { max: 20, mult: 2, growth: 1.35 },
  foe: { max: 20, mult: 2, growth: 1.35 },
  fan: { max: 1, mult: 3, growth: 1 },
  fused: { max: 1, mult: 400, growth: 1 }
};
// True once the character owns all its tailored relics (the Fused Relic needs that).
export const allRelics = (state, id) => {
  const tailored = MODS.chars[charKey(id)]?.relics || [],
    owned = charUps(state, id).relics || [];
  return tailored.length > 0 && tailored.every(key => owned.includes(key));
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
export const charUps = (state, id) => state.chars?.[charKey(id)] || {};
// The first price of the character's Payout item; upgrade prices are multiples of it.
export const charBase = id => itemCost(CHAR_ITEM[id] || 'char_' + id, 0);
// The next level's price of upgrade `kind`: a relic or curse costs 6 times the base, doubled for each one owned; the
// others follow CHAR_UP. Less the Haggler discount.
// A relic or curse costs this many times the character's base price (doubled per one owned).
const MOD_PRICE_FACTOR = 6;
export function charUpCost(state, id, kind, which = null) {
  const ups = charUps(state, id),
    base = charBase(id);
  if (kind === 'relic' || kind === 'curse') {
    const owned = (ups[kind + 's'] || []).length;
    return Math.ceil(base * MOD_PRICE_FACTOR * 2 ** owned * discount(state));
  }
  const upgrade = CHAR_UP[kind];
  return Math.ceil(base * upgrade.mult * upgrade.growth ** (ups[kind] || 0) * discount(state));
}
// Several levels of a character upgrade at once (the shop's buy amounts on the character page; Nori, Discord 2026-11-26).
export function charBulk(state, id, kind, howMany) {
  const upgrade = CHAR_UP[kind];
  if (!upgrade) return { count: 0, cost: 0 };
  const ups = charUps(state, id),
    base = charBase(id);
  let level = ups[kind] || 0,
    count = 0,
    cost = 0;
  const want = howMany === 'max' ? BULK_MAX_LEVELS : howMany;
  while (count < want && level < upgrade.max) {
    const next = Math.ceil(base * upgrade.mult * upgrade.growth ** level * discount(state));
    if (howMany === 'max' && !canAfford(state, cost + next)) break;
    cost += next;
    count++;
    level++;
  }
  return { count, cost };
}
// Auto Bet Favourite (fan) can be switched off and on again once bought.
export function toggleFan(state, id) {
  const ups = state.chars[charKey(id)];
  if (!ups?.fan) return false;
  if (ups.fanOff) delete ups.fanOff;
  else ups.fanOff = true;
  return true;
}
// Buys one level of upgrade `kind` (`which` names the relic or curse); false when not allowed or not affordable.
export function buyCharUp(state, id, kind, which = null) {
  const key = charKey(id),
    ups = (state.chars[key] ??= {});
  if (kind === 'relic' || kind === 'curse') {
    const list = (ups[kind + 's'] ??= []);
    const allowed = MODS.chars[key]?.[kind + 's'] || [];
    if (!allowed.includes(which) || copies(list, which) >= modLimit(kind, which)) return false;
    const modCost = charUpCost(state, id, kind);
    if (!spend(state, modCost)) return false;
    list.push(which);
    return true;
  }
  const upgrade = CHAR_UP[kind];
  if (!upgrade || (ups[kind] || 0) >= upgrade.max) return false;
  if (kind === 'card' && !MODS.chars[key]?.card) return false;
  if (kind === 'fused' && (!allRelics(state, id) || !MODS.chars[key]?.fused)) return false;
  const cost = charUpCost(state, id, kind);
  if (!spend(state, cost)) return false;
  ups[kind] = (ups[kind] || 0) + 1;
  return true;
}
// How often a character is picked for a duel (Spotlight: +60% per level, 7x at level 10; it was +25%, too weak:
// the user, Discord 2026-11-26).
export const SPOT_STEP = 0.6;
export const charWeight = (state, id) => 1 + SPOT_STEP * (charUps(state, id).spot || 0);
// Which of a duel's two characters play with their upgrades (ids: the character id, or null when not upgraded).
// ctx.pick (the seat you bet on): with Fair Fight on, the other seat plays without upgrades. ctx.champion (the character id
// of your bracket champion bet): with Champion's Stage on, everyone else plays without upgrades.
export function upgradeIds(state, ids, { pick = null, champion = null } = {}) {
  return ids.map((id, seat) =>
    id == null
      ? null
      : (pick != null && seat !== pick && isOn(state, 'fairfight')) ||
          (champion != null && Number(id) !== Number(champion) && isOn(state, 'champstage'))
        ? null
        : id
  );
}
// What a duel between these two characters is played with: starting LP and the passive script for both seats.
// sig is '' when nothing applies, so plain duels keep sharing the library.
// Starting LP changes: per Iron Will (lp) or Intimidation (foe) level, per Drain curse copy, and the lowest a duelist
// starts on.
const LP_PER_LEVEL = 100;
const DRAIN_LP = 1000;
const MIN_START_LP = 2000;
export function duelMods(state, ids) {
  const ups = ids.map(id => charUps(state, id)),
    keys = ids.map(charKey);
  const lp = [0, 1].map(seat => {
    let startLp = START_LP + LP_PER_LEVEL * (ups[seat].lp || 0) - LP_PER_LEVEL * (ups[1 - seat].foe || 0);
    startLp -= DRAIN_LP * copies(ups[1 - seat].curses, 'drain');
    return Math.max(MIN_START_LP, startLp);
  });
  const parts = [];
  for (const seat of [0, 1]) {
    const own = ups[seat],
      rival = ups[1 - seat];
    if (own.card && MODS.chars[keys[seat]]?.card)
      parts.push(startCardScript(seat, MODS.chars[keys[seat]].card, MODS.chars[keys[seat]].field));
    for (const relic of own.relics || []) if (MODS.relics[relic]) parts.push(MODS.relics[relic].s[seat]);
    {
      const fused = own.fused && MODS.chars[keys[seat]]?.fused;
      if (fused && MODS.relics[fused]) parts.push(MODS.relics[fused].s[seat]);
    } // the character's fused relic
    for (const curse of rival.curses || []) if (MODS.curses[curse]?.s?.[seat]) parts.push(MODS.curses[curse].s[seat]);
  }
  const sig =
    lp[0] !== START_LP || lp[1] !== START_LP || parts.length
      ? JSON.stringify([
          lp,
          ups.map(upgrades => [
            upgrades.card || 0,
            (upgrades.relics || []).slice().sort(),
            (upgrades.curses || []).slice().sort(),
            upgrades.fused || 0
          ])
        ])
      : '';
  return { lp, passives: parts.join('\n'), sig };
}
// The signature card at the start of the duel: into the hand from the Deck (a Field Spell goes face-up to the Field Zone).
export function startCardScript(seat, code, field) {
  return `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() local tc=Duel.GetFirstMatchingCard(Card.IsCode,${seat},LOCATION_DECK,0,nil,${Number(code)}) if not tc then return end ${field ? `Duel.MoveToField(tc,${seat},${seat},LOCATION_FZONE,POS_FACEUP,true)` : `Duel.SendtoHand(tc,${seat},REASON_RULE)`} end) Duel.RegisterEffect(e,${seat}) end`;
}
