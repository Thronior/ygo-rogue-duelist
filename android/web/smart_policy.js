// smart_policy.js: the CPU opponent's decision policy (comments added in the readable-code pass; the code is unchanged).
//
// How a decision flows: duel.js and mobile.js call smartContext(e, p, L, prompt) whenever the CPU has a choice. e is the engine bridge
// (card queries, LP, turn, phase), p the deciding player, L the LOCATION_* constants and prompt the engine message being answered.
// smartContext builds one big closure of helpers over the current board and returns an object of scoring functions, wrapped by
// modHints().wrap (the mods' CPU hints). The duel code asks them one question at a time and takes the highest score:
//   activation(c, chain)           whether and how much to activate a card (the value comes from activationValue)
//   summonScore / summonUtility / preferSet / position / flipUseful   how to Summon, Set or turn a monster
//   attackScore / attackAllowed / attackBlocked   which attack to make
//   targetScore(effectName, cand, info)   which card to pick for an effect's target or cost
//   resourceOption, handLimitScore, tributeAdj, setScore ...   smaller choices (options, discards, Tributes, Set cards)
// A negative score generally means "do not"; very negative values (-100000) are hard vetoes.
//
// Main sections of this file, in order:
//   1. Top-level helpers and constants: Exodia pieces, LP_COST, swapParity, diceJarOdds, FLIP_LOOPERS, then smartContext itself (line ~106).
//   2. Board snapshot and basic readers: q, atk, def, burnDamage, battleDamage, then handLimitScore and resourceOption.
//   3. Removal and lock knowledge: reservedForRemoval, attackBlocked, tributeWorth, effectThreat, battleProof, targetValue, lethalSave.
//   4. Damage planning: planDamage, candidates, emergency, removalScore.
//   5. Hooks to helper modules (modHints, deckPolicy, comboPlanner), then activation and activationValue (the card-by-card activation rules).
//   6. Stat forecasts: projectedAttack, projectedDefense and the relic and field-spell stat helpers.
//   7. Summon, Set and position choices: preferSet, summonUtility, summonScore, specialOk, flipUseful, incomingDamage.
//   8. Attacks: attackAllowed, attackLocked, attackScore, then tributeAdj.
//   9. targetScore (the large effect-target scorer), position, the deck-out clock and the returned object.
// Card-specific rules carry dated notes naming the deck review or report that produced them; keep those when editing.
import { ritualMatches, ritualLevelsReady } from './cpu-card-plans.js';
import { comboPlanner } from './cpu-combos.js';
import { coinSpellValue } from './custom-card-policy.js';
import { acceptedReplayRules } from './replay-rules.js';
import { deckPolicy } from './deck_policy.js';
import { cpuHints, hasCpuHints } from './cpu-hints.js';
import { STAT_CAP } from './stat-cap.js';
// Card id of Harpie Lady (Harpie Lady 1-3 and Cyber Harpie Lady carry it as their alias).
const HARPIE_LADY = 76812113;
// Optional draws and self-mills are safe while the Deck holds more cards than these.
const SAFE_DECK_FOR_DRAW = 8;
const SAFE_DECK_FOR_MILL = 10;
// Card types a "declare a card type" prompt offers (the options of Vampire Lord and Vampire Lady).
const DECLTYPE_MONSTER = 70;
const DECLTYPE_SPELL = 71;
// Card id of the game's own custom coin toss Spell (custom-card-policy.js scores it).
const COIN_TOSS_SPELL = 190000050;
// A hard veto: the score of a choice the CPU must not take (summons, activations, attacks, targets).
const HARD_VETO = -100000;
// Scores at or below this line are vetoes: a score above it is a choice the CPU may take.
const VETO_LINE = -99999;
// targetScore: a card that must never be picked, below every hard veto.
const NEVER_TARGET = -1000000000;
// EDOPro card type bits (data(c).type).
const TYPE_MONSTER = 0x1;
const TYPE_SPELL = 0x2;
const TYPE_TRAP = 0x4;
const TYPE_SPELL_OR_TRAP = 0x6; // TYPE_SPELL | TYPE_TRAP
const TYPE_NORMAL = 0x10;
const TYPE_EFFECT = 0x20;
const TYPE_FUSION = 0x40;
const TYPE_RITUAL = 0x80;
const TYPE_FUSION_OR_RITUAL = 0xc0; // TYPE_FUSION | TYPE_RITUAL
const TYPE_TRAPMONSTER = 0x100;
const TYPE_SPIRIT = 0x200;
const TYPE_UNION = 0x400;
const TYPE_TOKEN = 0x4000;
const TYPE_CONTINUOUS = 0x20000;
const TYPE_EQUIP = 0x40000;
const TYPE_FIELD = 0x80000;
const TYPE_FLIP = 0x200000;
const TYPE_TOON = 0x400000;
const TYPE_SPSUMMON = 0x2000000; // a monster that cannot be Normal Summoned (Special Summon only)
const TYPE_NORMAL_MONSTER = 0x11; // TYPE_MONSTER | TYPE_NORMAL
const TYPE_RITUAL_MONSTER = 0x81; // TYPE_MONSTER | TYPE_RITUAL
const TYPE_RITUAL_SPELL = 0x82; // TYPE_SPELL | TYPE_RITUAL
const TYPE_FIELD_SPELL = 0x80002; // TYPE_SPELL | TYPE_FIELD
// TYPE_TOKEN | TYPE_NORMAL | TYPE_MONSTER: (type & mask) === TYPE_NORMAL_MONSTER is a Normal Monster that is no Token.
const NORMAL_MONSTER_TOKEN_MASK = 0x4011;
const TYPE_TOKEN_OR_FUSION = 0x4040; // TYPE_TOKEN | TYPE_FUSION
const TYPE_TOKEN_FUSION_OR_RITUAL = 0x40c0; // TYPE_TOKEN | TYPE_FUSION | TYPE_RITUAL
const TYPE_SPSUMMON_FUSION_OR_RITUAL = 0x20000c0; // TYPE_SPSUMMON | TYPE_FUSION | TYPE_RITUAL
const TYPE_STAYS_ON_FIELD = 0xe0000; // TYPE_CONTINUOUS | TYPE_EQUIP | TYPE_FIELD
// EDOPro race bits (c.race).
const RACE_DINOSAUR = 0x10000;
const RACE_REPTILE = 0x80000;
// EDOPro archetype set codes (setMatch).
const SET_AMAZONESS = 0x4;
const SET_DARK_SCORPION = 0x1a;
const SET_NINJA = 0x2b;
const SET_GRAVEKEEPERS = 0x2e;
const SET_LV = 0x41;
const SET_AGENT = 0x44;
const SET_ARCHFIEND = 0x45;
const SET_GADGET = 0x51;
const SET_HARPIE = 0x64;
// Card id of Don Zaloog (a Dark Scorpion by text, not by set code).
const DON_ZALOOG = 76922029;
// EDOPro positions (c.position).
const POS_FACEUP_ATTACK = 0x1;
const POS_FACEUP_DEFENSE = 0x4;
const POS_FACEUP = 0x5; // POS_FACEUP_ATTACK | POS_FACEUP_DEFENSE
const POS_DEFENSE = 0xc; // face-up or face-down Defense Position
// EDOPro status bits (c.status).
const STATUS_DISABLED = 0x1;
const STATUS_SET_TURN = 0x10;
const STATUS_BATTLE_DESTROYED = 0x4000;
const STATUS_SUMMONED_THIS_TURN = 0x40000800; // STATUS_SPSUMMON_TURN | STATUS_SUMMON_TURN
// EDOPro chain timing bit (prompt.hint_timing): the Battle Phase has ended.
const TIMING_BATTLE_END = 0x10;
// EDOPro phases (e.phase).
const PHASE_DRAW = 0x1;
const PHASE_STANDBY = 0x2;
const PHASE_MAIN1 = 0x4;
const PHASE_BATTLE_START = 0x8;
const PHASE_BATTLE_STEP = 0x10;
const PHASE_DAMAGE = 0x20;
const PHASE_DAMAGE_CAL = 0x40;
const PHASE_BATTLE = 0x80; // the end of the Battle Phase
const PHASE_MAIN2 = 0x100;
const PHASE_END = 0x200;
// Shared vintage policy. Adapted decision principles from the supplied Classic2004SmartExecutor
// and WindBot DefaultExecutor; see data/ai-source for attribution and the original source.
// Pool cards whose stat-changing activation is legal in the Damage Step.
// Keep explicit: mentioning ATK in text does not make attack-declaration traps eligible.
export const damageStepModifiers = new Set([
  'Aqua Chorus',
  'Bark of Dark Ruler',
  'Blast with Chain',
  'Castle Walls',
  'Curse of Aging',
  'Deal of Phantom',
  'Energy Drain',
  'Graceful Dice',
  'Limiter Removal',
  'Mask of Weakness',
  'Micro Ray',
  'Mirror Wall',
  'Pyramid Energy',
  'Reinforcements',
  'Rush Recklessly',
  'Shadow Spell',
  'Shrink',
  'Skull Dice',
  'Snake Fang',
  'The Reliable Guardian',
  'Unity',
  'Metalmorph'
]);
// Card ids of the five Exodia pieces: Exodia the Forbidden One, Left Arm, Right Arm, Left Leg, Right Leg.
export const exodiaPieces = new Set([33396948, 70903634, 7902349, 44519536, 8124921]);
// Names of the three Egyptian God cards.
export const egyptianGods = new Set(['Slifer the Sky Dragon', 'Obelisk the Tormentor', 'The Winged Dragon of Ra']);
// Picks how many cards to choose in a min..max prompt: one per card with a non-negative score, clamped to the range.
// preferMaximum takes the upper bound regardless of scores.
export function preferredSelectionCount(min, max, scores, preferMaximum = false) {
  const lower = Math.max(0, Number(min) || 0),
    upper = Math.max(lower, Number.isFinite(Number(max)) ? Number(max) : lower);
  if (preferMaximum) return upper;
  const favorable = (scores || []).filter(score => Number.isFinite(score) && score >= 0).length;
  return Math.max(lower, Math.min(upper, favorable));
}
// Printed LP costs: "pay 800 LP", "by paying 1000 Life Points".
export const LP_COST = /\bpay(?:ing)?\s+([\d,]+)\s*(?:LP|Life Points)/i;
// Each Battleguard names the other one of the pair.
const BATTLEGUARD_PARTNER = { 'Lava Battleguard': 'Swamp Battleguard', 'Swamp Battleguard': 'Lava Battleguard' };
// Sword and Shield (every copy, either side) and Reversed Might each register their own EFFECT_SWAP_BASE_AD, and the
// core swaps once per effect: an even count leaves the printed ATK/DEF (VellianCrowler, 2026-11-21). From Level 2 the
// curse swaps only your monsters (passives.py).
// True when the net number of ATK/DEF swaps is odd, i.e. monsters not yet on the field start with their printed ATK and DEF
// exchanged. `side` is the player whose monsters are asked about.
export function swapParity(mods, side) {
  let swapCount = 0;
  for (const list of mods?.activeRelics || [])
    for (const key of list || []) if (key === 'sword_and_shield') swapCount++;
  if ((mods?.challengeLevel ?? 0) < 2 || side === 0)
    for (const key of mods?.activeCurses || []) if (key === 'mirror_stats') swapCount++;
  return swapCount % 2 === 1;
}
// Dice Jar's FLIP (Lamp deck review, 2026-11-22): both players roll until the rolls differ; the lower roller takes the
// higher roll x 500, or 6000 on a 6. Of the 30 unequal pairs, a side takes 1000/1500/2000/2500/6000 in 1/2/3/4/5 of
// them. kill: chance it finishes the opponent; death: chance it finishes us.
// [damage dealt, number of the 30 unequal roll pairs that give it]; see the Dice Jar note above.
const DICE_JAR_UNEQUAL_PAIRS = 30;
const DICE_JAR_HITS = [
  [1000, 1],
  [1500, 2],
  [2000, 3],
  [2500, 4],
  [6000, 5]
];
// Chance that Dice Jar's FLIP finishes the opponent (kill) or us (death) at the given Life Points.
export function diceJarOdds(ownLp, theirLp) {
  const chance = lp =>
    DICE_JAR_HITS.reduce((sum, [damage, pairs]) => sum + (damage >= lp ? pairs : 0), 0) / DICE_JAR_UNEQUAL_PAIRS;
  return { kill: chance(theirLp), death: chance(ownLp) };
}
// Pacman deck review, 2026-11-30 (Araw): flip-loop monsters. Each turns itself face-down once per turn and has a Flip
// Summon trigger, so it can attack face-up and be Flip Summoned again next turn.
// flag Dec 7 (6098d30483): cards with no effect but burning the opponent (see activation).
// Cards whose only use is burning the opponent (checked by the burn-only rule in activation).
const BURN_ONLY = new Set([
  'Stealth Bird',
  'Cannon Soldier',
  'Catapult Turtle',
  'Bowganian',
  'Ookazi',
  'Hinotama',
  'Tremendous Fire',
  'Just Desserts',
  'Wave-Motion Cannon',
  'Secret Barrel',
  'Sparks',
  'Solar Flare Dragon',
  'Mine Golem'
]);
// flag Dec 11 (556a5b17): Field Spells whose whole value is the ATK/DEF change fieldSpellBonus prices (fieldSwapLoses).
const STAT_FIELDS = new Set([
  'Yami',
  'Mountain',
  'Forest',
  'Umi',
  'Wasteland',
  'Sogen',
  'Luminous Spark',
  'Mystic Plasma Zone',
  'Rising Air Current',
  'Molten Destruction',
  'Umiiruka',
  'Gaia Power',
  'Jurassic World'
]);
// Monsters that flip themselves face-down once per turn and Flip Summon again (Pacman deck review note above).
export const FLIP_LOOPERS = ['Des Lacooda', 'Golem Sentry', 'Medusa Worm', 'Swarm of Scarabs', 'Swarm of Locusts'];
// The CPU's decision policy. Called by duel.js / mobile.js each time the CPU must choose. Builds a context for one
// decision of player `p`: `e` is the engine bridge (card queries, LP, turn, phase), `L` the LOCATION_* constants, `prompt` the
// engine message being answered (or null). Everything below is one big closure over those, and the object returned at the end
// exposes the scoring functions (summonScore, attackScore, targetScore, activation, position ...) to the callers.
export function smartContext(e, p, L, prompt = null) {
  // Replay-derived behaviour switches: a trial list on the engine (e.cpuTrialRules) overrides the accepted set.
  const replayRule = key => (e.cpuTrialRules ? e.cpuTrialRules.includes(key) : acceptedReplayRules.has(key));
  // Per-decision caches: engine queries are slow, so each (side, location) is asked once.
  const queryCache = new Map(),
    safetyCache = new Map();
  const rawQuery = (side, loc) => {
    const key = side + ':' + loc;
    if (!queryCache.has(key)) queryCache.set(key, e.query(side, loc));
    return queryCache.get(key);
  };
  // q(side, loc): cards of that zone as plain objects that always carry controller, location and sequence.
  const q = (side, loc) =>
      rawQuery(side, loc)
        .map((c, sequence) =>
          c
            ? c.controller !== undefined && c.location !== undefined && c.sequence !== undefined
              ? c
              : { controller: side, location: loc, sequence, ...c }
            : null
        )
        .filter(Boolean),
    name = c => e.name(c.code),
    data = c => e.data[c.code] || {};
  // True while there is no Battle Phase to plan for: turn 1, or turn 2 when aiModifiers.firstPlayer is 1.
  const openingTurn = e.turn <= 1 || (e.aiModifiers?.firstPlayer === 1 && e.turn === 2);
  // Relic lists come from e.aiModifiers.activeRelics, one array of relic keys per side (index = player).
  const relics = side => e.aiModifiers?.activeRelics?.[side] || [],
    relic = (side, key) => relics(side).includes(key),
    // Disturbed Sleep (relic, 2026-11-13): every End Phase flips each face-down Defense Position monster to face-up Attack
    // Position, so a Set monster spends the opponent's next turn in Attack Position, and its FLIP effect fires.
    sleepFlips = relic(0, 'disturbed_sleep') || relic(1, 'disturbed_sleep'),
    swapOriginalStats = side => swapParity(e.aiModifiers, side);
  // Reversed Remedy (either owner) and base Effect Reverser: effect damage heals and healing hurts, for both players.
  // Amplified Effect Reverser only flips what the player does to the CPU, so the CPU's own plans stay the same.
  // Reversed Remedy and the base Effect Reverser cancel out.
  const remedyRelic = !!(relic(0, 'cursed_reversed_remedy') || relic(1, 'cursed_reversed_remedy')),
    remedyCurse =
      (e.aiModifiers?.activeCurses || []).includes('effect_reverser') && (e.aiModifiers?.challengeLevel ?? 0) < 2,
    remedy = remedyRelic !== remedyCurse;
  // Live ATK/DEF straight from the engine for a monster on the field (includes every effect); undefined elsewhere.
  const liveStat = (c, key) =>
    c.location === L.MZONE ? rawQuery(c.controller ?? p, L.MZONE)[c.sequence]?.[key] : undefined;
  // A printed ? counts as 0 until the monster lands; questionStat forecasts it.
  // Printed ATK/DEF from the engine card or the pool data; a printed ? counts as 0.
  const printed = (c, key) => Math.max(0, c[key] ?? data(c)[key] ?? 0);
  // Current ATK of a card: live value on the field, otherwise printed (swapped with DEF while a swap is pending).
  const atk = c => {
    const live = liveStat(c, 'attack');
    if (live !== undefined) return live;
    return data(c).type & TYPE_MONSTER && c.location !== L.MZONE && swapOriginalStats(c.controller ?? p)
      ? printed(c, 'defense')
      : printed(c, 'attack');
  };
  // Current DEF of a card, mirror image of atk().
  const def = c => {
    const live = liveStat(c, 'defense');
    if (live !== undefined) return live;
    return data(c).type & TYPE_MONSTER && c.location !== L.MZONE && swapOriginalStats(c.controller ?? p)
      ? printed(c, 'attack')
      : printed(c, 'defense');
  };
  // Damage plans include visible prevention/conversion and the defender's known relics.
  // Damage the CPU can expect to deal by an effect, after the opponent's known reducers and boosters; negative when
  // healing and damage are reversed (remedy).
  const burnDamage = raw => {
    if (
      q(1 - p, L.MZONE).some(c => enabled(c) && name(c) === 'Des Wombat') ||
      [...q(0, L.MZONE), ...q(1, L.MZONE)].some(c => enabled(c) && name(c) === 'Prime Material Dragon')
    )
      return 0;
    const count = (side, key) => relics(side).filter(relicKey => relicKey === key).length;
    // Retribution Ward (fused relic): their effect damage is 400 lower (CPU sees the new relics, Dec 12).
    const reduction =
      (e.aiModifiers?.statRelics?.[1 - p] || [])
        .filter(entry => entry.effect === 'reduce')
        .reduce((sum, entry) => sum + (entry.amount || 0), 0) +
      400 * count(1 - p, 'retribution_ward');
    const dealt = Math.floor(
      Math.max(0, raw - reduction) *
        1.5 ** (count(1 - p, 'cursed_hollow_chalice') + count(p, 'burn_proficiency')) *
        0.5 ** count(1 - p, 'cursed_defense_proficiency')
    );
    return remedy ? -dealt : dealt;
  };
  // The same for effect damage we take (CPU sees the new relics, Dec 12: Funeral Pyre / Inferno Crown burn; our Retribution Ward lowers it).
  const burnTaken = raw => {
    const count = (side, key) => relics(side).filter(relicKey => relicKey === key).length,
      reduction =
        (e.aiModifiers?.statRelics?.[p] || [])
          .filter(entry => entry.effect === 'reduce')
          .reduce((sum, entry) => sum + (entry.amount || 0), 0) +
        400 * count(p, 'retribution_ward');
    const taken = Math.floor(
      Math.max(0, raw - reduction) *
        1.5 ** (count(p, 'cursed_hollow_chalice') + count(1 - p, 'burn_proficiency')) *
        0.5 ** count(p, 'cursed_defense_proficiency')
    );
    return remedy ? -taken : taken;
  };
  // A face-up Bad Reaction to Simochi or Nurse Reficule the Fallen One on the other side turns this side's healing into
  // damage (user, 2026-11-23, after Twist on Discord saw the CPU heal itself to death under Simochi): every heal rule asks here.
  // True when `side`'s healing would hurt it (the other side controls the card that reverses it).
  const healTurnedToDamage = side =>
    q(1 - side, L.SZONE).some(
      c => c.position & POS_FACEUP && !c.is_disabled && name(c) === 'Bad Reaction to Simochi'
    ) ||
    q(1 - side, L.MZONE).some(
      c => c.position & POS_FACEUP && !c.is_disabled && name(c) === 'Nurse Reficule the Fallen One'
    );
  // Whether `side` may count on healing at all (no Zombie's Bargain, no reversal).
  const healingAllowed = side => !relic(side, 'cursed_zombies_bargain') && !remedy && !healTurnedToDamage(side);
  // The Iron Silence shadow relic turns off all card effects for its owner.
  const effectsEnabled = side => !relic(side, 'cursed_iron_silence');
  // Battle damage after every relic multiplier that changes it (see Scorching Strikes below); `attacker` is the attacking player.
  const battleDamage = (raw, attacker = p) => {
    const defender = 1 - attacker;
    let factor = 1;
    // Scorching Strikes deals half of it, as effect damage (2026-11-25), and replaces it before battle damage changes
    // apply (itch.io 2026-12-07).
    const scorch = relics(attacker).includes('cursed_scorching_strikes');
    for (const side of [0, 1])
      for (const key of relics(side)) {
        if (key === 'cursed_duelists_wager' && !scorch) factor *= 1.5;
        if (key === 'cursed_hollow_chalice' && side === defender) factor *= 1.5;
        if (key === 'battle_proficiency' && side === attacker && !scorch) factor *= 1.5;
        if (key === 'cursed_defense_proficiency' && (!scorch || side === defender)) factor *= 0.5;
        // Retribution Ward halves the battle damage its owner takes (CPU sees the new relics, Dec 12).
        if (key === 'retribution_ward' && side === defender && !scorch) factor *= 0.5;
      }
    if (scorch) factor *= 0.5;
    return Math.floor(Math.max(0, raw) * factor);
  };
  // Zones of the deciding player (own, hand, grave, back = Spell/Trap zone) and of the opponent (enemy, theirBack).
  const own = q(p, L.MZONE),
    enemy = q(1 - p, L.MZONE),
    hand = q(p, L.HAND),
    grave = q(p, L.GRAVE),
    back = q(p, L.SZONE),
    theirBack = q(1 - p, L.SZONE);
  // Deck sizes; used for deck-out races.
  const deckSize = side => (e.deckCount ? e.deckCount(side) : q(side, L.DECK).length),
    myDeck = deckSize(p),
    oppDeck = deckSize(1 - p);
  // True when the CPU should Set/hold Rescue Cat for its Special Summon line: see the dated notes inside.
  const rescueCatReady = () => {
    // Rescue Cat and Last Will kept together for the OTK while it is not lethal yet (cpu-combos rescueCatHold; Rescue
    // Cat OTK deck review, 2026-11-30).
    // Or Rescue Cat > Last Will > Hand of Nephthys > Sacred Phoenix of Nephthys (cpu-combos phoenixCatReady; Cats deck
    // review, 2026-12-08).
    if (combos.phoenixCatReady()) return true;
    if (combos.rescueCatHold()) return false;
    const beasts = q(p, L.DECK).filter(c => data(c).type & TYPE_MONSTER && race(c) === 'Beast' && lvl(c) <= 3);
    if (5 - own.length < 2 || beasts.length < 2 || e.turn <= 1) return false;
    // A face-up Maji-Gire Panda gains 500 ATK for each of the two when they are destroyed in the End Phase, for good
    // (Animal March review, 2026-11-29).
    if (own.some(x => face(x) && !x.is_disabled && name(x) === 'Maji-Gire Panda')) return true;
    // Against monsters: when one of the two strongest (with Field Spells and auras) beats a monster they show. Only an
    // empty field counted, so it was Set as a 300/100 wall 12 times in 30 duels (same review).
    if (!openingTurn && e.player === p && enemy.length) {
      const best = [...beasts].sort((a, b) => projectedAttack(b) - projectedAttack(a)).slice(0, 2);
      // Not when a monster in hand beats it too and stays: the Cat's two leave an empty field at the End Phase (Skull
      // Dog Marron with Beast Fangs did the job and lasted).
      const lasting = hand.filter(x => data(x).type & TYPE_MONSTER && lvl(x) <= 4 && name(x) !== 'Rescue Cat');
      if (
        enemy.some(
          target =>
            face(target) &&
            best.some(b => projectedAttack(b) > power(target)) &&
            !lasting.some(x => projectedAttack(x) > power(target))
        )
      )
        return true;
    }
    const missing = ['Ojama Green', 'Ojama Yellow', 'Ojama Black'].filter(
      part => !own.some(x => face(x) && name(x) === part)
    );
    if (
      hand.some(x => name(x) === 'Ojama Delta Hurricane!!') &&
      missing.length <= 2 &&
      missing.every(part => beasts.some(x => name(x) === part))
    )
      return true;
    // Their Beasts are destroyed at the End Phase: on an opening turn with no Battle Phase (the CPU starts) they hit
    // nothing (flag 7e51fc19, 2026-11-20).
    return (
      !openingTurn &&
      !enemy.length &&
      beasts
        .map(atk)
        .sort((a, b) => b - a)
        .slice(0, 2)
        .reduce((a, b) => a + b, 0) >= 1000
    );
  };
  // Exodia pieces in hand (by card id).
  const heldPieces = new Set(hand.filter(c => exodiaPieces.has(c.code)).map(c => c.code));
  // An Exodia Necross deck wants the five pieces in the Graveyard, not the hand (Gozaburo deck, user 2026-11-23: "Whenever
  // there's a Discard Cost to Pay use Exodia Pieces ABOVE ALL ELSE"). With Exodia Necross or Contract with Exodia left in the
  // hand, Graveyard or Deck the pieces become discard fodder and Necross and Contract are kept; four pieces already in
  // the hand go back to the classic win. Only a deck with Exodia Necross in it (user, 2026-11-23): every card of the
  // deck is in one of these zones, so this is the decklist; Contract with Exodia alone changes nothing.
  const NECROSS = 12600382,
    CONTRACT = 33244944,
    necrossCard = c => c.code === NECROSS || c.code === CONTRACT;
  const necrossDeck = side =>
    [L.HAND, L.DECK, L.GRAVE, L.MZONE, L.REMOVED].some(loc => q(side, loc).some(c => c?.code === NECROSS));
  const necross = heldPieces.size < 4 && necrossDeck(p);
  const keptPieces = necross ? new Set() : exodiaPieces,
    piecesInGrave = new Set(grave.filter(c => exodiaPieces.has(c.code)).map(c => c.code));
  e.exodiaPlan ??= [false, false];
  if (heldPieces.size && !necross) e.exodiaPlan[p] = true;
  const exodiaPlan = e.exodiaPlan[p] && !necross,
    missingPiece = c => exodiaPieces.has(c.code) && !heldPieces.has(c.code);
  // Cards that put another card into the hand (searchers).
  const handSearch = new Set([
    'Sangan',
    'Witch of the Black Forest',
    'Emissary of the Afterlife',
    'Different Dimension Capsule'
  ]);
  // Cards that recover cards from the Graveyard to the hand.
  const handRecovery = new Set([
    'Backup Soldier',
    'Dark Factory of Mass Production',
    'Monster Reincarnation',
    'Dark Eruption',
    'Return of the Doomed'
  ]);
  // Re-Fusion (Johnny Steps deck review, 2026-11-23): a Premature Burial for Fusion Monsters only; without a rule the
  // generic guess read "destroyed" in its text and refused it 19 times in 30 duels.
  // Revival spells: names the CPU treats as "bring a monster back from the Graveyard".
  const revival = new Set([
    'Monster Reborn',
    'Premature Burial',
    'Call of the Haunted',
    'The Shallow Grave',
    'Soul Charge',
    'Re-Fusion'
  ]);
  // Revivals that stay on as the monster's Equip Card: a monster that destroys Equip Cards put on it (Gearfried the Iron
  // Knight) breaks the equip and dies with it. Premature Burial revived Gearfried and lost both (flag 20a8bb28, 2026-11-21).
  const equipRevivals = new Set([
    'Premature Burial',
    'Autonomous Action Unit',
    'Fulfillment of the Contract',
    'Re-Fusion'
  ]);
  // True for monsters that destroy Equip Cards put on them (so an equip-type revival would kill the pair).
  const dropsEquips = c =>
    name(c) === 'Gearfried the Iron Knight' ||
    /equips? an Equip Card[\s\S]{0,40}to this card[\s\S]{0,40}destroy that Equip/i.test(
      e.cards.get(c.code)?.desc || ''
    );
  const reviveKeeps = (spellName, c) => !equipRevivals.has(spellName) || !dropsEquips(c);
  // face(c): the card is face-up (position bit 1 = Attack or 4 = Defense face-up). known(c): face-up or
  // a face-down card the engine says we have seen. power(c): the number that matters in battle, ATK in Attack Position,
  // DEF in Defense Position, hidden DEF (a guess) for face-down cards.
  const face = c => !!(c.position & POS_FACEUP),
    known = c => face(c) || !!e.knownFieldCard?.(p, c),
    power = c => (face(c) ? Math.max(0, c.position & POS_FACEUP_ATTACK ? atk(c) : def(c)) : hiddenDefense(c));
  // Compare remaining turns to deck-out rather than assuming both decks draw at
  // the same rate. Revival Jam plus an active Card of Safe Return is a recurring
  // extra draw each turn while its owner has enough LP to revive it.
  function expectedDrawsPerTurn(side) {
    const field = q(side, L.SZONE).concat(q(side, L.MZONE));
    const recurringJam =
      field.some(x => face(x) && !x.is_disabled && name(x) === 'Card of Safe Return') &&
      q(side, L.GRAVE).some(x => name(x) === 'Revival Jam') &&
      (e.lp?.[side] ?? 0) > 1000;
    return 1 + (recurringJam ? 1 : 0);
  }
  const myExpectedDraws = expectedDrawsPerTurn(p),
    oppExpectedDraws = expectedDrawsPerTurn(1 - p);
  const myDeckOutTurns = myDeck / myExpectedDraws,
    oppDeckOutTurns = oppDeck / oppExpectedDraws;
  // Never stall or skip combat because our deck-out clock is ahead. When behind,
  // value damage more highly so the CPU keeps trying to finish the duel.
  const deckOutMode = myDeckOutTurns < oppDeckOutTurns ? 'race' : 'neutral';
  // True when no defender is in the way and the attackers we still have add up to at least the opponent's LP this turn.
  function directLethalThisTurn() {
    if (
      e.player !== p ||
      openingTurn ||
      e.phase >= PHASE_MAIN2 ||
      prompt?.to_bp === false ||
      battleLocked ||
      enemy.length ||
      theirBack.some(x => !face(x))
    )
      return false;
    return remainingAttackers().reduce((sum, x) => sum + battleDamage(Math.max(0, atk(x))), 0) >= e.lp[1 - p];
  }
  // Whether an optional draw effect is safe: the Deck holds enough cards (or lethal is already on the board).
  function optionalDrawSafe(cards = 1) {
    if (myDeck < cards) return false;
    if (directLethalThisTurn()) return true;
    return myDeck > SAFE_DECK_FOR_DRAW;
  }
  // Whether an optional self-mill effect leaves enough Deck behind.
  function optionalMillSafe() {
    return myDeck > SAFE_DECK_FOR_MILL;
  }
  // has(cards, cardName): any of the cards has that name. types(cards, mask): the cards whose type has any of the bits in
  // mask (TYPE_* bits).
  const has = (cards, cardName) => cards.some(c => name(c) === cardName),
    types = (cards, mask) => cards.filter(c => (data(c).type & mask) !== 0);
  // "Harpie Lady" by name or by alias (Harpie Lady 1-3, Cyber Harpie Lady), as card text means it (2026-11-29).
  const harpieLady = c => c.code === HARPIE_LADY || data(c).alias === HARPIE_LADY;
  // Traps that stop attacks as long as they are face-up; the CPU plans around them.
  const LOCK = [
    'Gravity Bind',
    'Messenger of Peace',
    'Swords of Revealing Light',
    "Nightmare's Steelcage",
    'Level Limit - Area B'
  ];
  // True when an enabled attack-stopping Trap sits on the opponent's side.
  const lockUp = theirBack.some(x => face(x) && !x.is_disabled && LOCK.includes(name(x)));
  // Viser Des destroys its target at our third Standby Phase only while it stays on the field: keep it as long as
  // that link is live, and count the monster it will destroy as its worth (flag, 2026-11-05).
  const doomTarget = c => {
    if (c.location !== L.MZONE || name(c) !== 'Viser Des' || !effectsEnabled(c.controller ?? p)) return null;
    const target = e.cardTargets?.get(`${c.controller ?? p}:${c.sequence}`);
    return (target && q(target.controller, L.MZONE).find(x => x.sequence === target.sequence)) || null;
  };
  // Reaper on the Nightmare cost a Fusion (three cards): never cheap Tribute fodder (2026-11-06).
  // Legion the Fiend Jester on the field searches a Spellcaster Normal Monster when it goes to the GY: cheap fodder (2026-11-06).
  // Ultimate Insect LV3/LV5 that can still level up next Standby Phase is worth its next level, not its ATK (2026-11-07).
  const insectNext = { 'Ultimate Insect LV3': 'Ultimate Insect LV5', 'Ultimate Insect LV5': 'Ultimate Insect LV7' };
  // A face-up Hex-Sealed Fusion beside (or with in hand) a Blowback Dragon is half of a Gatling Dragon, not a 1000 ATK body:
  // a Blowback summon Tributed it over a Mystic Tomato (Gatling Hex deck review, 2026-11-30).
  const hexKept = c =>
    c.location === L.MZONE &&
    name(c) === 'The Dark - Hex-Sealed Fusion' &&
    face(c) &&
    effectsEnabled(p) &&
    [...own, ...hand].some(x => name(x) === 'Blowback Dragon') &&
    q(p, L.EXTRA).some(x => name(x) === 'Gatling Dragon');
  // Lava Golem deck review, 2026-11-30: a Lava Golem on our field burns us 1000 in each of our Standby Phases: cheap
  // Tribute fodder, and the first to go once our LP are low.
  // Dandylion deck review (Xaddgx, 2026-12-08): our Dandylion sent from the field leaves two Fluff Tokens (it needs 2 free
  // zones), so it is the cheapest Tribute or cost there is, cheaper than a Token.
  const expendable = c =>
    c.location === L.MZONE &&
    (c.controller ?? p) === p &&
    effectsEnabled(p) &&
    name(c) === 'Dandylion' &&
    !c.is_disabled &&
    own.length <= 4
      ? -200
      : c.location === L.MZONE &&
          (c.controller ?? p) === p &&
          effectsEnabled(p) &&
          name(c) === 'Lava Golem' &&
          !c.is_disabled
        ? e.lp[p] <= 3000
          ? 200
          : 1500
        : hexKept(c)
          ? 2600
          : c.location === L.MZONE &&
              effectsEnabled(p) &&
              insectNext[name(c)] &&
              [...hand, ...q(p, L.DECK)].some(x => name(x) === insectNext[name(c)])
            ? Math.max(0, atk(c)) + 1000
            : effectsEnabled(p) && name(c) === 'Relinquished'
              ? 1000000
              : effectsEnabled(p) && name(c) === 'Reaper on the Nightmare' && c.location === L.MZONE
                ? 2600
                : /Sinister Serpent|Sangan|Witch of the Black Forest/.test(name(c)) ||
                    (name(c) === 'Legion the Fiend Jester' &&
                      c.location === L.MZONE &&
                      effectsEnabled(p) &&
                      [...q(p, L.DECK), ...grave].some(
                        x => (data(x).type & TYPE_NORMAL_MONSTER) === TYPE_NORMAL_MONSTER && race(x) === 'Spellcaster'
                      ))
                  ? 500
                  : Math.max(0, atk(c)) + (doomTarget(c) ? Math.max(1000, atk(doomTarget(c))) : 0);
  // Add verified hand-to-Graveyard recovery to the established discard priorities.
  function discardBenefit(c) {
    if (
      !effectsEnabled(p) ||
      [...back, ...theirBack, ...own, ...enemy].some(
        x =>
          face(x) &&
          !x.is_disabled &&
          ['Macro Cosmos', 'Dimensional Fissure', 'Banisher of the Light', 'Banisher of the Radiance'].includes(name(x))
      )
    )
      return 0;
    const cardName = name(c),
      graveLocked = [...back, ...theirBack].some(x => face(x) && !x.is_disabled && name(x) === 'Necrovalley');
    if (cardName === 'Night Assailant' && !graveLocked && grave.some(x => data(x).type & TYPE_FLIP)) return 2200;
    if (cardName === 'Sinister Serpent') return 1400;
    if (
      cardName === 'Skull-Mark Ladybug' &&
      healingAllowed(p) &&
      ![...back, ...theirBack, ...own, ...enemy].some(
        x => face(x) && !x.is_disabled && ['Bad Reaction to Simochi', 'Nurse Reficule the Fallen One'].includes(name(x))
      )
    )
      return e.lp[p] < 4000 ? 1600 : 600;
    if (cardName === 'Darklord Marie' && healingAllowed(p)) return e.lp[p] < 4000 ? 800 : 400;
    return 0;
  }
  // Daedalus deck review, 2026-11-30 (Araw): Abyss Soldier discards Levia-Dragon - Daedalus so Premature Burial or Call of the
  // Haunted brings it back without a Tribute. True while one is ready (Premature Burial in hand, or a Set Call) and Daedalus
  // cannot be Normal Summoned right now.
  const daedalusRevivable = () =>
    ((hand.some(x => name(x) === 'Premature Burial') && e.lp[p] > 800) ||
      back.some(x => !face(x) && name(x) === 'Call of the Haunted')) &&
    !(prompt?.summons || []).some(x => name(x) === 'Levia-Dragon - Daedalus');
  // Summoner Monk's cost (Sergei Ivanoff deck review, Xaddgx's list, 2026-12-08): every Spell counted a flat 1600, so its
  // discard was whichever Spell came first (a Heavy Storm as easily as a spare Terraforming). While Monk pays, the Spells
  // that win games on their own are kept.
  const MONK_KEEP = new Set([
    'Pot of Greed',
    'Graceful Charity',
    'Heavy Storm',
    "Harpie's Feather Duster",
    'Raigeki',
    'Dark Hole',
    'Monster Reborn',
    'Premature Burial',
    'Change of Heart',
    'Snatch Steal',
    'Brain Control',
    'Lightning Vortex',
    'Mystical Space Typhoon',
    'Swords of Revealing Light',
    'Delinquent Duo',
    'Confiscation',
    'Limiter Removal',
    'Megamorph'
  ]);
  function monkSpellLoss(c) {
    return handLossBase(c) + (MONK_KEEP.has(name(c)) ? 1500 : 0);
  }
  function handLoss(c) {
    const loss = handLossBase(c);
    return data(c).type & TYPE_SPELL && MONK_KEEP.has(name(c)) && e.name(e.effect?.code) === 'Summoner Monk'
      ? loss + 1500
      : loss;
  }
  // A spare copy of the Field Spell we already have face-up, or Terraforming then (or with no Field Spell left in the Deck),
  // is close to a dead card. At a flat 1600, Graceful Charity threw away two Summoner Monks and kept a spare Mystic Plasma
  // Zone (same review, sim game 14).
  function spareField(c) {
    if (e.cpuReviewRules?.sergeiMonk?.[p] === false) return false; // A/B switch for the review sims
    const field = x => !!(data(x).type & TYPE_FIELD) && !!(data(x).type & TYPE_SPELL);
    if (field(c)) return back.some(x => face(x) && name(x) === name(c));
    return name(c) === 'Terraforming' && (back.some(x => face(x) && field(x)) || !q(p, L.DECK).some(field));
  }
  // Chaos Sorcerer and the Envoys come out by banishing a LIGHT and a DARK monster from our GY: with both there they are no
  // stranded high-Level discard. Dark Core threw away a Black Luster Soldier that was offered as a Special Summon that turn
  // and kept Card Destruction and a targetless Nobleman of Extermination (D.D. Warrior Lady deck review, 2026-12-08, game 40).
  function chaosEnvoyReady(c) {
    if (
      ![
        'Chaos Sorcerer',
        'Black Luster Soldier - Envoy of the Beginning',
        'Chaos Emperor Dragon - Envoy of the End'
      ].includes(name(c))
    )
      return false;
    const graveMonsters = grave.filter(x => data(x).type & TYPE_MONSTER);
    return graveMonsters.some(x => hasAttribute(x, 'LIGHT')) && graveMonsters.some(x => hasAttribute(x, 'DARK'));
  }
  function chaosPairDiscard(c) {
    const graveMonsters = grave.filter(x => data(x).type & TYPE_MONSTER),
      light = graveMonsters.some(x => hasAttribute(x, 'LIGHT')),
      dark = graveMonsters.some(x => hasAttribute(x, 'DARK'));
    if (light === dark || chaosEnvoyReady(c) || !effectsEnabled(p)) return false;
    const fills = light ? hasAttribute(c, 'DARK') : hasAttribute(c, 'LIGHT');
    return (
      fills &&
      hand.some(
        x =>
          !same(x, c) &&
          [
            'Chaos Sorcerer',
            'Black Luster Soldier - Envoy of the Beginning',
            'Chaos Emperor Dragon - Envoy of the End'
          ].includes(name(x))
      )
    );
  }
  // Discard-cost value of a hand card: what we lose by throwing it away. Higher = keep, negative = throw first.
  // duel.js scores a discard cost as -handLoss(c). The branches below are the card-specific exceptions, then a general ranking at the end.
  function handLossBase(c) {
    if (spareField(c)) return 400;
    // Jar of Greed and Legacy of Yata-Garasu only replace themselves: Graceful Charity threw away both monsters in hand and kept
    // three of them, then the field stayed empty (Cats deck review, 2026-12-08, sim game 07).
    if (['Jar of Greed', 'Legacy of Yata-Garasu'].includes(name(c))) return 300;
    if (name(c) === 'Levia-Dragon - Daedalus' && daedalusRevivable()) return 0;
    // Necross: a piece not yet in the Graveyard is discarded before anything else; Necross and Contract never are.
    if (necross && exodiaPieces.has(c.code)) return piecesInGrave.has(c.code) ? -15000 : -20000;
    if (necross && necrossCard(c)) return 50000;
    // The only Foolish Burial or Painful Choice in hand is kept while a piece is still in the Deck (Raigeki Break paid with one).
    if (
      necross &&
      (name(c) === 'Foolish Burial' || name(c) === 'Painful Choice') &&
      hand.filter(x => x.code === c.code).length === 1 &&
      q(p, L.DECK).some(x => exodiaPieces.has(x.code))
    )
      return 6000;
    if (exodiaPieces.has(c.code)) return 100000;
    // Dandylion discarded is two Fluff Tokens (Dandylion deck review, 2026-12-08).
    if (name(c) === 'Dandylion' && effectsEnabled(p) && own.length <= 3) return -500;
    // Lava Golem deck review, 2026-11-30: Snipe Hunter discarded Lava Golem as a stranded Level 8 (deck trace games 07 and
    // 08). It Tributes 2 of their monsters, not ours, a 2-for-1 removal: the last copy in hand is kept like a Spell. Owner's
    // Seal with no Lava Golem in hand to take back and none of our monsters on their field is close to a dead card.
    if (name(c) === 'Lava Golem' && hand.filter(x => name(x) === 'Lava Golem').length === 1) return 2000;
    if (
      name(c) === "Owner's Seal" &&
      !hand.some(x => name(x) === 'Lava Golem') &&
      !enemy.some(x => (x.owner ?? 1 - p) === p)
    )
      return 500;
    // Ultra Evolution Pill with no Dinosaur in hand to summon is close to a dead card (deck trace, 2026-11-06).
    // RACE_DINOSAUR bit (0x10000) on the race field.
    const dinoBit = x => {
      try {
        return (BigInt(x.race ?? data(x).race ?? 0) & 0x10000n) !== 0n;
      } catch {
        return false;
      }
    };
    if (name(c) === 'Ultra Evolution Pill' && !hand.some(x => !same(x, c) && data(x).type & TYPE_MONSTER && dinoBit(x)))
      return 400;
    // Fusion Sage only fetches Polymerization: with none left in the Deck it is a dead card (2026-11-06).
    if (name(c) === 'Fusion Sage' && !q(p, L.DECK).some(x => name(x) === 'Polymerization')) return 0;
    // With no Destiny Board left in the hand, Deck or field (e.g. it is in the GY), a Spirit Message is a dead card: discard it first (user, 2026-11-06).
    if (
      name(c).startsWith('Spirit Message') &&
      ![...back, ...hand, ...q(p, L.DECK)].some(x => name(x) === 'Destiny Board')
    )
      return 0;
    // Monster Reincarnation may have to discard a card before it chooses its
    // target. Keep Egyptian Gods available as future summon plans instead of
    // treating an unplayable high-level God as cheap discard fodder.
    if (e.name(e.effect?.code) === 'Monster Reincarnation' && egyptianGods.has(name(c))) return 8000 + expendable(c);
    const type = data(c).type || 0,
      level = effectiveLevel(c, true),
      // Tributes a Normal Summon of this Level needs: Levels 5-6 take 1, Levels 7+ take 2.
      required = level > 6 ? 2 : level > 4 ? 1 : 0;
    // Monsters that can come out without enough Tributes, so a high Level does not strand them in hand.
    const cardName = name(c),
      specialReady =
        (cardName === 'Megarock Dragon' && grave.some(x => race(x) === 'Rock')) ||
        (cardName === 'The Rock Spirit' && grave.some(x => race(x) === 'Rock')) ||
        (cardName === 'Gigantes' && grave.some(x => hasAttribute(x, 'EARTH'))) ||
        (cardName === 'Valkyrion the Magna Warrior' &&
          ['Alpha The Magnet Warrior', 'Beta The Magnet Warrior', 'Gamma the Magnet Warrior'].every(piece =>
            own.some(x => name(x) === piece)
          )) ||
        cardName === 'Dark Necrofear' ||
        chaosEnvoyReady(c) ||
        (hand.some(x => name(x) === 'Ultra Evolution Pill') &&
          (() => {
            try {
              return (BigInt(c.race ?? data(c).race ?? 0) & 0x10000n) !== 0n;
            } catch {
              return false;
            }
          })());
    // stranded: a high-Level monster we cannot Summon soon (not enough monsters for the Tributes): cheap to discard.
    const stranded = type & TYPE_MONSTER && !(type & TYPE_FUSION_OR_RITUAL) && required > own.length && !specialReady;
    const monsterCost = stranded ? Math.min(expendable(c), 250) : expendable(c);
    const ojamaParts = ['Ojama Green', 'Ojama Yellow', 'Ojama Black'];
    const ojamaPlan =
      (hand.some(x => name(x) === 'Ojama Delta Hurricane!!') ||
        back.some(x => name(x) === 'Ojama Delta Hurricane!!') ||
        q(p, L.DECK).some(x => name(x) === 'Ojama Delta Hurricane!!')) &&
      ojamaParts.every(
        part =>
          own.some(x => name(x) === part) ||
          hand.some(x => name(x) === part) ||
          q(p, L.DECK).some(x => name(x) === part)
      );
    const heldOjamaCopies =
      ojamaPlan && ojamaParts.includes(cardName) && !own.some(x => name(x) === cardName)
        ? hand.filter(x => name(x) === cardName)
        : [];
    const reservedOjama =
      heldOjamaCopies.length && c.sequence === Math.max(...heldOjamaCopies.map(x => x.sequence)) ? 5000 : 0;
    // Dark Necrofear needs no Tributes (it banishes 3 Fiends from the GY), so it is never a stranded high-level discard (2026-11-06).
    // Destiny Board places each Spirit Message from the hand or Deck: keep the only copy of a letter while the Board can still win (2026-11-06).
    const destinyLetter =
      cardName.startsWith('Spirit Message') &&
      [...back, ...hand, ...q(p, L.DECK)].some(x => name(x) === 'Destiny Board') &&
      !q(p, L.DECK).some(x => name(x) === cardName)
        ? 4000
        : 0;
    // Juragedo Special Summons itself from the hand in a Battle Step: discard it last (user, 2026-11-06).
    const juragedoHand = cardName === 'Juragedo' && effectsEnabled(p) ? 1500 : 0;
    // Extra weight for combo pieces that are worth keeping in hand (summed into `legacy`).
    const comboRetention =
      (cardName === 'Spirit Reaper'
        ? 2200
        : cardName === 'Revival Jam'
          ? 1200
          : cardName === 'Monster Reincarnation' &&
              grave.some(x => data(x).type & TYPE_MONSTER && !exodiaPieces.has(x.code))
            ? 1800
            : 0) +
      reservedOjama +
      destinyLetter +
      juragedoHand;
    // Pot of Greed is two free cards while Spells can still be played: Graceful Charity threw away the copy it had just
    // drawn beside Mirage of Nightmare and a Torrential Tribute (World Championship deck trace, 2026-11-22).
    // legacy: the flat ranking from before the card rules above: monster cost + 1600 for any Spell or Trap, plus a few big cards.
    const legacy =
      monsterCost +
      (type & TYPE_SPELL_OR_TRAP ? 1600 : 0) +
      (cardName === 'Raigeki' ? 5000 : 0) +
      (cardName === 'Pot of Greed' && !spellNegated ? 3000 : 0) +
      comboRetention;
    // The LIGHT or DARK monster whose discard completes the pair a Chaos Sorcerer / Envoy in hand needs is the one to throw:
    // Dark Core discarded Chaos Sorcerer with a Peten already in the GY and kept a dead Black Luster Soldier, whose discard
    // would have let Chaos Sorcerer out that turn (D.D. Warrior Lady deck review, 2026-12-08, T1 games 20 and 45).
    if (type & TYPE_MONSTER && chaosPairDiscard(c)) return Math.min(legacy, 150);
    // Change established rankings only for a verified recovery plan.
    const benefit = ['Night Assailant', 'Sinister Serpent'].includes(name(c)) ? discardBenefit(c) : 0;
    // Pharaoh deck (Badaaron, 2026-11-28): The First Sarcophagus takes the Second, the Third and then Spirit of the Pharaoh
    // from the hand or Deck, and Great Dezard takes Fushioh Richie from there: discarded, those lines are dead. While Spirit
    // of the Pharaoh can still come, a Level 2 or lower Zombie Normal Monster in the GY is one it brings back: discard those first.
    const pool = [...hand, ...back, ...q(p, L.DECK)];
    if (
      ['The Second Sarcophagus', 'The Third Sarcophagus', 'Spirit of the Pharaoh'].includes(cardName) &&
      has(pool, 'The First Sarcophagus')
    )
      return 9000 + legacy;
    if (cardName === 'Fushioh Richie' && [...own, ...hand, ...q(p, L.DECK)].some(x => name(x) === 'Great Dezard'))
      return 9000 + legacy;
    if (
      (type & NORMAL_MONSTER_TOKEN_MASK) === TYPE_NORMAL_MONSTER &&
      level <= 2 &&
      race(c) === 'Zombie' &&
      has(pool, 'Spirit of the Pharaoh') &&
      has(pool, 'The First Sarcophagus')
    )
      return Math.min(legacy - benefit, 200);
    // Anubis deck review, 2026-11-30: Andro Sphinx and Sphinx Teleia come out for 500 LP while a Pyramid of Light is in hand,
    // Set, face-up or in the Deck, so they are no stranded Level 10s: Graceful Charity threw both away and kept Theinen the
    // Great Sphinx, which still only comes when Pyramid takes both of them.
    if ((cardName === 'Andro Sphinx' || cardName === 'Sphinx Teleia') && has(pool, 'Pyramid of Light'))
      return 2000 + legacy;
    // Rescue Cat OTK recheck, 2026-11-30: Rescue Cat is the combo itself (2 Beasts from the Deck, and the second Cat through
    // Last Will), but as a 300 ATK monster it was the cheapest discard: Graceful Charity threw it away in 7 of 13 uses, once
    // keeping two Last Wills. While two Level 3 or lower Beasts are left in the Deck it is kept like a good Spell.
    if (
      cardName === 'Rescue Cat' &&
      effectsEnabled(p) &&
      q(p, L.DECK).filter(x => data(x).type & TYPE_MONSTER && race(x) === 'Beast' && lvl(x) <= 3).length >= 2
    )
      return 2000 + legacy;
    // The OTK needs one Last Will (for the second Cat), so with Rescue Cat in hand or Deck a second copy in hand is the
    // cheaper Spell: Graceful Charity threw away Heavy Storm (which clears their back row for the OTK) and kept both (same
    // recheck).
    if (
      cardName === 'Last Will' &&
      hand.filter(x => name(x) === 'Last Will').length >= 2 &&
      [...hand, ...q(p, L.DECK)].some(x => name(x) === 'Rescue Cat')
    )
      return legacy - 400;
    return legacy - benefit;
  }
  // Hand-limit discard at the End Phase (duel.js, selectionHint 501): a high-Level monster that we cannot Tribute Summon is
  // thrown first. Returns null when this rule has no opinion (not a Tribute-Summoned monster, or an alternate route exists).
  function handLimitScore(c) {
    const text = e.cards.get(c.code)?.desc || '',
      type = data(c).type;
    if (!(type & TYPE_MONSTER) || type & TYPE_FUSION_OR_RITUAL || exodiaPieces.has(c.code)) return null;
    const specialTributes = /by Tributing ([12]) monsters?/i.exec(text);
    if (type & TYPE_SPSUMMON && !specialTributes) return null;
    const level = effectiveLevel(c, true),
      required = specialTributes ? Number(specialTributes[1]) : level > 6 ? 2 : level > 4 ? 1 : 0;
    if (!required || own.length >= required) return null;
    // Keep alternate routes and double-Tribute effects out of this conservative rule.
    if (own.some(x => /2 tributes|two tributes/i.test(e.cards.get(x.code)?.desc || ''))) return null;
    if (
      hand.some(x =>
        [
          'Cost Down',
          'Soul Exchange',
          'Change of Heart',
          'Snatch Steal',
          'Brain Control',
          'The Monarchs Stormforth',
          'Mausoleum of the Emperor'
        ].includes(name(x))
      )
    )
      return null;
    if (q(p, L.EXTRA).some(x => (e.cards.get(x.code)?.desc || '').split('\n')[0].includes('"' + name(c) + '"')))
      return null;
    return 10000 + atk(c);
  }
  // Dark Coffin: how much it costs us to lose this monster to its destroy mode (higher = worse for us).
  function coffinMonsterLoss(c) {
    if (data(c).type & TYPE_TOKEN) return 0;
    let loss = Math.max(600, atk(c), def(c));
    if (name(c) === 'Relinquished' && effectsEnabled(p)) loss += 3000;
    if (effectsEnabled(p) && ['Sangan', 'Witch of the Black Forest'].includes(name(c)) && q(p, L.DECK).length)
      loss -= 1400;
    if (effectsEnabled(p) && name(c) === 'Darklord Marie' && healingAllowed(p)) loss -= 500;
    return Math.max(0, loss);
  }
  // Answers SELECT_OPTION prompts of specific effects (duel.js calls it with the option list). Returns the index to take, or
  // null to let the generic code choose. Options are description codes: the low 20 bits (older cores: 4 bits) are the option
  // number and the rest is the card id, hence the masks and shifts below.
  function resourceOption(options) {
    const effectName = e.name(e.effect?.code),
      find = value => options.findIndex(x => BigInt(x) === BigInt(value));
    // Vampire Lord and Vampire Lady: the opponent sends a card of the declared type from their Deck to the GY, and picks it.
    // A Monster feeds their revival cards; declare Spell (DECLTYPE_SPELL 71), as their decks hold the most Spells (2026-11-17).
    if (
      ['Vampire Lord', 'Vampire Lady'].includes(e.name(e.effect?.code || e.resolvingChain)) &&
      find(DECLTYPE_SPELL) >= 0 &&
      find(DECLTYPE_MONSTER) >= 0
    )
      return find(DECLTYPE_SPELL);
    // Formation Union: equip a Union (option 1) rather than Special Summoning an equipped one.
    // Cyber Raider: take your own Equip Card rather than destroy it. Option 1 destroys, option 2 equips.
    if (effectName === 'Cyber Raider') {
      const wanted = raiderHurtsOwn() ? 2n : 1n,
        index = options.findIndex(x => (BigInt(x) & 0xfn) === wanted);
      if (index >= 0) return index;
    }
    // Half or Nothing (their trap, our choice): halve our monsters' ATK, or end our Battle Phase.
    // Halve only when the attack under way, or with none declared one still to come, still wins at half ATK.
    if (effectName === 'Half or Nothing') {
      const mode = optionNumber => options.findIndex(x => (BigInt(x) & 0xfffffn) === optionNumber),
        halve = mode(0n),
        stop = mode(1n);
      if (halve >= 0 && stop >= 0) {
        const wins = (monster, defender) => {
          const half = Math.floor(combatPower(monster, defender) / 2);
          return defender ? half > power(defender) : half > 0;
        };
        const attacker = e.attackCard?.controller === p ? own.find(x => same(x, e.attackCard)) : null,
          target = attacker && e.attackTarget ? enemy.find(x => same(x, e.attackTarget)) : null;
        if (attacker && (!e.attackTarget || target)) return wins(attacker, target) ? halve : stop;
        return remainingAttackers().some(monster =>
          enemy.length ? enemy.some(defender => wins(monster, defender)) : wins(monster, null)
        )
          ? halve
          : stop;
      }
    }
    if (effectName === 'Formation Union') {
      const equip = options.findIndex(x => (BigInt(x) & 0xfffffn) === 1n);
      if (equip >= 0) return equip;
    }
    if (effectName === 'Enemy Controller') {
      const mode = BigInt(e.controllerChoice?.mode ?? 1),
        index = options.findIndex(x => (BigInt(x) & 0xfffffn) === mode);
      if (index >= 0) return index;
    }
    if (effectName === 'Dark Scorpion - Cliff the Trap Remover') {
      const mode = optionNumber => options.findIndex(x => (BigInt(x) & 0xfffffn) === BigInt(optionNumber));
      const mill = mode(2),
        destroy = mode(1);
      // If there is no opposing back row, milling is the only mode with a payoff.
      if (!theirBack.length && mill >= 0) return mill;
      if (destroy >= 0) return destroy;
    }
    if (effectName === 'Dark Coffin') {
      const discard = find((1804528n << 20n) + 1n),
        destroy = find((1804528n << 20n) + 2n);
      // Older cores use a four-bit description shift.
      const discardIndex = discard >= 0 ? discard : find((1804528n << 4n) + 1n),
        destroyIndex = destroy >= 0 ? destroy : find((1804528n << 4n) + 2n);
      if (discardIndex < 0 || destroyIndex < 0) return options.length === 1 ? 0 : null;
      const randomLoss = hand.length ? hand.reduce((sum, c) => sum + handLoss(c), 0) / hand.length : 0;
      return own.length && Math.min(...own.map(coffinMonsterLoss)) < randomLoss ? destroyIndex : discardIndex;
    }
    if (effectName === 'Kunai with Chain') {
      const mode = optionNumber => options.findIndex(x => (BigInt(x) & 0xfffffn) === BigInt(optionNumber));
      const attack = mode(1),
        equip = mode(2),
        both = mode(3);
      if (e.attackCard?.controller === p) return equip >= 0 ? equip : options.length === 1 ? 0 : null;
      // When the opponent attacks, use the combined mode when it can both stop
      // the attack and strengthen a friendly monster. The attack-only mode is a
      // fallback for an empty friendly field or when the combined option is absent.
      return both >= 0 ? both : attack >= 0 ? attack : options.length === 1 ? 0 : null;
    }
    if (effectName === 'Magic Drain') {
      const pay = find(1213),
        decline = find(1214);
      if (pay < 0 || decline < 0) return options.length === 1 ? 0 : null;
      const spells = hand.filter(c => data(c).type & TYPE_SPELL);
      if (!spells.length) return decline;
      const chain = e.activeChain || [],
        drain = chain.findLastIndex(x => x.code === e.effect.code),
        link = chain
          .slice(0, drain < 0 ? chain.length : drain)
          .findLast(x => !x.inactive && x.player === p && data(x).type & TYPE_SPELL);
      if (!link) return decline; // Do not spend another card without knowing what is protected.
      const cardName = name(link);
      let value = 1600;
      if (['Red Medicine', "Goblin's Secret Remedy", 'Mooyan Curry', 'Dian Keto the Cure Master'].includes(cardName))
        value = 400;
      if (cardName === 'Pot of Greed' || cardName === 'Graceful Charity') value = 2800;
      if (['Raigeki', 'Dark Hole'].includes(cardName))
        value =
          enemy.reduce((sum, c) => sum + targetValue(c), 0) -
          (cardName === 'Dark Hole' ? own.reduce((sum, c) => sum + coffinMonsterLoss(c), 0) : 0);
      if (['Fissure', 'Smashing Ground', 'Mystical Space Typhoon', 'Nobleman of Crossout'].includes(cardName))
        value = (link.targets || []).length
          ? Math.max(0, ...link.targets.filter(c => c.controller !== p).map(targetValue))
          : enemy.length
            ? Math.max(...enemy.map(targetValue))
            : 0;
      if (['Monster Reborn', 'Premature Burial'].includes(cardName))
        value = Math.max(0, ...(link.targets || []).map(c => Math.max(atk(c), data(c).defense || 0)));
      // A Ritual Spell also carries the Ritual Monster it brings out: Contract with the Abyss for The Masked Beast was let go
      // to keep a dead Hamburger Recipe (flag fad7a32f, 2026-11-25).
      if (data(link).type & TYPE_RITUAL)
        value = Math.max(
          value,
          1600 +
            Math.max(
              0,
              ...hand
                .filter(c => (data(c).type & TYPE_RITUAL_MONSTER) === TYPE_RITUAL_MONSTER)
                .map(c => data(c).attack || 0)
            )
        );
      return value > Math.min(...spells.map(handLoss)) ? pay : decline;
    }
    return null;
  }
  // allOwn: hand and our monsters on the field.
  const allOwn = [...hand, ...own];
  // ATTRIBUTE_* bit values (EARTH 1 ... DIVINE 64) mapped to names.
  const attributeBits = { 1: 'EARTH', 2: 'WATER', 4: 'FIRE', 8: 'WIND', 16: 'LIGHT', 32: 'DARK', 64: 'DIVINE' };
  // Surgery relics: the first replaces the attribute of the owner's monsters in these locations,
  // each further relic adds one (passives.py builds the matching core effect).
  const SURGERY_LOCATIONS = [L.HAND, L.DECK, L.GRAVE, L.MZONE];
  // Attribute Mutation and Genetic Override (fused relics) give every Attribute.
  const surgeryAttributes = side =>
    relics(side).some(key => key === 'attribute_mutation' || key === 'genetic_override')
      ? Object.values(attributeBits)
      : [
          ...new Set(
            relics(side)
              .filter(key => /^attribute_(light|dark|fire|water|wind|earth)$/.test(key))
              .map(key => key.slice(10).toUpperCase())
          )
        ];
  // Attributes a card currently has, as a Set of names: live core value on a face-up monster, Surgery relic attributes, or the printed one.
  const attributeSet = c => {
    const result = new Set(),
      base = e.cards.get(c.code)?.attribute;
    const add = value => {
      if (typeof value === 'number') {
        for (const [bit, label] of Object.entries(attributeBits)) if (value & Number(bit)) result.add(label);
      } else if (value) result.add(String(value).toUpperCase());
    };
    // The core's live value already includes every attribute change on face-up monsters.
    const live =
      c.location === L.MZONE && c.position & POS_FACEUP
        ? typeof c.attribute === 'number'
          ? c.attribute
          : liveStat(c, 'attribute')
        : undefined;
    const surgery = surgeryAttributes(c.controller ?? p);
    if (typeof live === 'number' && live) add(live);
    // Like the core, a face-down monster keeps its printed attribute until it is face-up.
    else if (
      surgery.length &&
      data(c).type & TYPE_MONSTER &&
      SURGERY_LOCATIONS.includes(c.location) &&
      (c.location !== L.MZONE || c.position & POS_FACEUP)
    )
      for (const value of surgery) result.add(value);
    else add(base || c.attribute);
    return result;
  };
  // Attributes a monster will have once it is on `side`'s field, for summon and relic planning.
  const fieldAttributes = (c, side) => {
    const surgery = surgeryAttributes(side);
    return surgery.length && data(c).type & TYPE_MONSTER ? new Set(surgery) : attributeSet(c);
  };
  // hasAttribute(c, 'DARK'): case-insensitive test against attributeSet.
  const hasAttribute = (c, value) => attributeSet(c).has(String(value).toUpperCase());
  // The first attribute of a card as a name.
  const attr = c => attributeSet(c).values().next().value || e.cards.get(c.code)?.attribute;
  // Monsters that stand in for one named Fusion Material (their text says so); the planner allows one per Fusion.
  const fusionSubstitutes = new Set([
    'Beastking of the Swamps',
    'King of the Swamp',
    'Goddess with the Third Eye',
    'Mystical Sheep #1',
    'Versago the Destroyer',
    'The Dark - Hex-Sealed Fusion'
  ]);
  // True when some Fusion Monster in the Extra Deck has all its named materials in hand or on our field (one substitute allowed).
  const fusionReady = () =>
    q(p, L.EXTRA).some(c => {
      const text = e.cards.get(c.code)?.desc || '',
        materials = [...text.split('\n')[0].matchAll(/"([^"]+)"/g)].map(match => match[1]),
        available = allOwn.slice();
      let usedSubstitute = false;
      const ready =
        materials.length > 1 &&
        materials.every(materialName => {
          let index = available.findIndex(x => name(x) === materialName);
          if (index < 0 && !usedSubstitute) {
            index = available.findIndex(x => fusionSubstitutes.has(name(x)));
            if (index >= 0) usedSubstitute = true;
          }
          if (index < 0) return false;
          available.splice(index, 1);
          return true;
        });
      return (
        ready &&
        (atk(c) + weaponBoost(c) > threat ||
          (name(c) === 'Reaper on the Nightmare' && enemy.length > 0 && effectsEnabled(p)))
      );
    });
  // True when Ritual Spell `spell` can summon Ritual Monster `monster` (cpu-card-plans.js knows the pairings).
  const matchesRitual = (spell, monster) => ritualMatches(e.cards.get(spell.code), e.cards.get(monster.code));
  // `skip` leaves out more material (The Chef deck review, 2026-11-30b: our field monsters stronger than the Ritual Monster).
  // True when the monsters we could use as Ritual material add up to the Ritual Monster's Level (exactly, for Spells that say
  // so). Advanced Ritual Art uses Normal monsters from the Deck instead of the hand and field.
  const ritualMaterialReady = (spell, monster, skip = null) => {
    const advanced = name(spell) === 'Advanced Ritual Art',
      source = (advanced ? q(p, L.DECK) : allOwn).filter(x => !skip?.(x));
    // Zorc deck review, 2026-11-30 (Araw): a copy of the Ritual Monster we already own on the field is never material for
    // another copy (duel.js SELECT_SUM keeps it): Contract with the Dark Master paid a Zorc to summon a Zorc (sim 3 of 50).
    const levels = source
      .filter(
        x =>
          !same(x, monster) &&
          data(x).type & TYPE_MONSTER &&
          (!advanced || data(x).type & TYPE_NORMAL) &&
          !(x.location === L.MZONE && name(x) === 'Relinquished') &&
          !(x.location === L.MZONE && name(x) === name(monster) && !borrowedMonster(x))
      )
      .map(x => x.level ?? e.cards.get(x.code)?.level ?? 0);
    return ritualLevelsReady(
      levels,
      e.cards.get(monster.code)?.level || 0,
      /exactly equal/.test(e.cards.get(spell.code)?.desc || '')
    );
  };
  // Ritual Archive and Unbound Rite: our Ritual Spells also Ritual Summon from the Deck (CPU sees the new relics, Dec 12).
  const ritualPool = () => (relic(p, 'ritual_archive') || relic(p, 'unbound_rite') ? [...hand, ...q(p, L.DECK)] : hand);
  // True when Ritual Spell `c` has a Ritual Monster in hand with enough material available.
  const ritualReady = c => ritualPool().some(monster => matchesRitual(c, monster) && ritualMaterialReady(c, monster));
  // lvl(c): Level (engine value, else pool data). race(c): printed Type as a name such as 'Dragon'.
  const lvl = c => c.level ?? e.cards.get(c.code)?.level ?? 0,
    race = c => e.cards.get(c.code)?.race || '';
  // A Fusion Weapon in hand makes a Level 6 or lower Fusion 1500 ATK stronger: Musician King (1750) and Empress Judge
  // (2100) beat nothing at T2/T3 on their own, so Polymerization and Re-Fusion sat in hand (Johnny Steps deck review, 2026-11-23).
  const weaponBoost = x =>
    data(x).type & TYPE_FUSION && lvl(x) <= 6 && hand.some(held => name(held) === 'Fusion Weapon') ? 1500 : 0;
  // The Type a relic bonus checks (Discord, 2026-11-16: Lord of D. turned Dragon by DNA Surgery showed no Dragon relic
  // bonus in hand). On the field it is the card's live Type; a face-up DNA Surgery makes every face-up monster the declared
  // Type, read from any face-up monster, so a card still in hand is forecast with it too.
  const RACE_LABELS = [
    'Warrior',
    'Spellcaster',
    'Fairy',
    'Fiend',
    'Zombie',
    'Machine',
    'Aqua',
    'Pyro',
    'Rock',
    'Winged Beast',
    'Plant',
    'Insect',
    'Thunder',
    'Dragon',
    'Beast',
    'Beast-Warrior',
    'Dinosaur',
    'Fish',
    'Sea Serpent',
    'Reptile',
    'Psychic',
    'Divine-Beast',
    'Creator God',
    'Wyrm',
    'Cyberse',
    'Illusion'
  ];
  // Turns a single RACE_* bit (1 << index into RACE_LABELS) into its name; '' when it is not exactly one known Type.
  const raceName = bits => {
    try {
      const bit = BigInt(bits || 0);
      const index = RACE_LABELS.findIndex((_, bitIndex) => bit === 1n << BigInt(bitIndex));
      return index >= 0 ? RACE_LABELS[index] : '';
    } catch {
      return '';
    }
  };
  // surgeryRace(): the Type that a face-up DNA Surgery declared, read from any face-up monster ('' when none); cached.
  let surgeryCache;
  const surgeryRace = () =>
    (surgeryCache ??= (() => {
      const fieldCards = [...q(0, L.SZONE), ...q(1, L.SZONE)];
      if (!fieldCards.some(x => face(x) && name(x) === 'DNA Surgery' && !x.is_disabled)) return '';
      const monster = [...q(0, L.MZONE), ...q(1, L.MZONE)].find(x => face(x) && x.race);
      return monster ? raceName(monster.race) : '';
    })());
  // Off the field the core's Type already includes DNA Rewrite (a Type change for every location; Discord, Nori,
  // 2026-11-23: Dragon Crest showed only on printed Dragons in hand).
  const statRace = c =>
    (c.location === L.MZONE && face(c) && raceName(c.race)) ||
    (c.location !== L.MZONE && data(c).type & TYPE_MONSTER && surgeryRace()) ||
    (c.location !== L.MZONE && raceName(c.race)) ||
    race(c);
  // Our face-up Fire Princess (burns the opponent whenever we gain Life Points).
  const firePrincess = effectsEnabled(p) && own.some(c => face(c) && name(c) === 'Fire Princess' && !c.is_disabled);
  // Fire Princess only burns face-up: show her when one of our locks guards her, or when nothing face-up out-attacks her 1300 ATK (user, 2026-11-04).
  const firePrincessSafe = () =>
    effectsEnabled(p) &&
    (back.some(x => face(x) && ['Gravity Bind', 'Messenger of Peace', 'Swords of Revealing Light'].includes(name(x))) ||
      !enemy.some(x => face(x) && x.position & POS_FACEUP_ATTACK && atk(x) > 1300));
  const fireBonus = firePrincess ? 35 : 0;
  // Field Spells that matter for Level/ATK rules below: Umi (or its Legendary Ocean alias) and Toon World.
  const umiActive = has(back, 'Umi') || has(back, 'A Legendary Ocean');
  const toonWorld = has(back, 'Toon World');
  // Tributes needed to Normal Summon these Toons.
  const TOON_TRIBUTES = { 'Toon Summoned Skull': 1, 'Toon Dark Magician Girl': 1, 'Blue-Eyes Toon Dragon': 2 };
  // Graveyard monsters by Attribute, for Chaos Sorcerer / Envoy planning (they banish one LIGHT and one DARK).
  const gyLight = grave.filter(c => e.cards.get(c.code)?.attribute === 'LIGHT'),
    gyDark = grave.filter(c => e.cards.get(c.code)?.attribute === 'DARK');
  const chaosPair = gyLight.length > 0 && gyDark.length > 0;
  // atkAfter / lethalAfter: ATK with a bonus added; whether that much damage is at least the opponent's Life Points.
  const atkAfter = (c, bonus) => atk(c) + bonus;
  const lethalAfter = dmg => dmg >= e.lp[1 - p];
  // Our face-up monsters grouped by Type or Attribute, for cards that pay out per such monster.
  const machineFace = own.filter(c => face(c) && race(c) === 'Machine'),
    dragonFace = own.filter(c => face(c) && race(c) === 'Dragon');
  const warriorFace = own.filter(c => face(c) && race(c) === 'Warrior'),
    spellcasterFace = own.filter(c => face(c) && race(c) === 'Spellcaster');
  const zombieFace = own.filter(c => face(c) && race(c) === 'Zombie'),
    lightFace = own.filter(c => face(c) && e.cards.get(c.code)?.attribute === 'LIGHT');
  const darkFace = own.filter(c => face(c) && e.cards.get(c.code)?.attribute === 'DARK');
  // Forest (Field Spell) boosts Insect, Beast, Plant and Beast-Warrior: forestNet = ours face-up minus theirs face-up.
  const relevantForest = c => ['Insect', 'Beast', 'Plant', 'Beast-Warrior'].includes(race(c));
  const forestNet =
    own.filter(c => face(c) && relevantForest(c)).length - enemy.filter(c => face(c) && relevantForest(c)).length;
  // Number of Spell/Trap cards on the opponent's side (face-up and Set).
  const oppSets = theirBack.length;
  // Score for a Ritual Spell `c` that summons `targetName`: -1 when that monster is not in hand or the material is missing,
  // otherwise `extra` (default 95).
  function ritualGate(c, targetName, extra) {
    const ritualMonster = ritualPool().find(c => name(c) === targetName);
    if (!ritualMonster) return -1;
    if (!ritualReady(c)) return -1;
    // The Masked Beast has no effect; never trade away a stronger face-up monster for it.
    if (
      targetName === 'The Masked Beast' &&
      own.some(x => face(x) && projectedAttack(x) > projectedAttack(ritualMonster))
    )
      return -1;
    return extra ?? 95;
  }
  // Score for an Equip-style boost: 75 when it makes lethal or lets a monster beat their strongest, 70 with a real piercing gain, 45 otherwise, -1 with no target.
  function equipScore(c, bonus) {
    const targets = own.filter(monster => face(monster) && equipUseful(c, monster));
    return targets.some(monster => lethalAfter(atk(monster) + bonus - e.lp[1 - p])) ||
      targets.some(monster => atk(monster) <= threat && atkAfter(monster, bonus) > threat)
      ? 75
      : targets.length
        ? pierceGain(c, bonus) >= 500
          ? 70
          : 45
        : -1;
  }
  // Extra piercing damage a boost adds this turn: a piercing monster that can still attack, against their Defense
  // Position monsters. Winning that battle already is not the whole value (user, 2026-11-06).
  function pierceGain(c, bonus) {
    const defenders = enemy.filter(defender => !(defender.position & POS_FACEUP_ATTACK));
    if (!defenders.length || e.battleProtected?.[1 - p]) return 0;
    return Math.max(
      0,
      ...remainingAttackers()
        .filter(attacker => pierce(attacker) && equipUseful(c, attacker))
        .map(attacker =>
          Math.max(
            0,
            ...defenders.map(defender => Math.min(bonus, Math.max(0, atk(attacker) + bonus - power(defender))))
          )
        )
    );
  }
  // Shield Crush (T4 review, 2026-11-24): destroys a Defense Position monster; it had no rule and was never used (0 of 2504).
  // Names of removal cards (destroy, banish, bounce or return effects). Used to decide what to hold back and which chain links count as removal.
  const removalNames = new Set([
    'Shield Crush',
    'Ring of Destruction',
    'Raigeki Break',
    'Tribute to the Doomed',
    'Sakuretsu Armor',
    'Fissure',
    'Smashing Ground',
    'Nobleman of Crossout',
    'Offerings to the Doomed',
    'Man-Eater Bug',
    'Hane-Hane',
    "Gravekeeper's Guard",
    'Penguin Soldier',
    'Newdoria',
    'Dark Core',
    'Compulsory Evacuation Device',
    'Bottomless Trap Hole',
    'Trap Hole',
    'Two-Pronged Attack',
    'Thousand Knives',
    'Exiled Force',
    'Widespread Ruin',
    'Michizure'
  ]);
  const isRemoval = cardName => removalNames.has(cardName);
  // Subset of removal that destroys (the rest banish, bounce or take control).
  const destructionNames = new Set([
    'Shield Crush',
    'Ring of Destruction',
    'Raigeki Break',
    'Tribute to the Doomed',
    'Sakuretsu Armor',
    'Fissure',
    'Smashing Ground',
    'Offerings to the Doomed',
    'Man-Eater Bug',
    'Newdoria',
    'Bottomless Trap Hole',
    'Trap Hole',
    'Two-Pronged Attack',
    'Widespread Ruin',
    'Thousand Knives',
    'Exiled Force',
    'Raigeki',
    'Dark Hole',
    'Torrential Tribute',
    'Mirror Force',
    'Burst Stream of Destruction',
    'Lightning Vortex',
    'Michizure'
  ]);
  // Subset of removal that targets (Spell Ruler-style protection and negation check these).
  const targetedRemovalNames = new Set([
    'Shield Crush',
    'Ring of Destruction',
    'Raigeki Break',
    'Tribute to the Doomed',
    'Sakuretsu Armor',
    'Nobleman of Crossout',
    'Offerings to the Doomed',
    'Man-Eater Bug',
    'Hane-Hane',
    "Gravekeeper's Guard",
    'Penguin Soldier',
    'Newdoria',
    'Dark Core',
    'Compulsory Evacuation Device',
    'Thousand Knives',
    'Exiled Force',
    'Spellbinding Circle',
    'Nightmare Wheel',
    'Mask of the Accursed',
    'Michizure'
  ]);
  // True when a removal card we already have on the chain is going to take card `c`, so no second removal should aim at it.
  function reservedForRemoval(c) {
    return (e.activeChain || []).some(link => {
      if (link.player !== p || link.inactive) return false;
      // flag Dec 7 (89f178004a): the link now resolving reserves nothing from its own choice: our Fissure, choosing between two
      // tied monsters, saw both as "already taken" and picked at random (Neo over Skilled White Magician).
      if (e.resolvingChain && link.code === e.resolvingChain) return false;
      const linkName = e.name(link.code);
      if (linkName === 'Heavy Storm') return c.location === L.SZONE;
      if (linkName === "Harpie's Feather Duster") return c.controller !== p && c.location === L.SZONE;
      if (linkName === 'Raigeki' || linkName === 'Burst Stream of Destruction')
        return c.controller !== p && c.location === L.MZONE;
      if (linkName === 'Dark Hole' || linkName === 'Torrential Tribute') return c.location === L.MZONE;
      // flag Dec 9 (4746656673): Crush Card Virus destroys their face-up monsters with 1500 or more ATK (c57728570 tgfilter).
      if (linkName === 'Crush Card Virus')
        return c.controller !== p && c.location === L.MZONE && face(c) && atk(c) >= 1500;
      if (linkName === 'Mirror Force')
        return c.controller !== p && c.location === L.MZONE && !!(c.position & POS_FACEUP_ATTACK);
      // Bottomless does not target. Reserve the summoned monsters it will destroy.
      // flag Dec 1 (7e553dacf0): Fissure and Smashing Ground do not target either: they take their lowest-ATK / highest-DEF
      // face-up monster (any tied one may go). Shadow Spell was chained onto the only monster our own Fissure was destroying.
      if ((linkName === 'Fissure' || linkName === 'Smashing Ground') && c.controller !== p && c.location === L.MZONE) {
        const live = enemy.find(x => same(x, c));
        if (!live || !face(live)) return false;
        const faceUp = enemy.filter(face),
          stat = linkName === 'Fissure' ? atk : def;
        return stat(live) === (linkName === 'Fissure' ? Math.min(...faceUp.map(atk)) : Math.max(...faceUp.map(def)));
      }
      if (e.cpuReviewRules?.duplicateRemoval !== false && linkName === 'Bottomless Trap Hole')
        return (
          c.controller !== p &&
          c.location === L.MZONE &&
          face(c) &&
          atk(c) >= 1500 &&
          (e.lastSummoned || []).some(summoned => same(summoned, c))
        );
      return (
        (isRemoval(linkName) ||
          [
            'Mystical Space Typhoon',
            'Dust Tornado',
            'Breaker the Magical Warrior',
            'De-Spell',
            'Remove Trap',
            'Old Vindictive Magician' /* flag Dec 11 (dc3cfe46) */
          ].includes(linkName)) &&
        (link.targets || []).some(
          target =>
            target.controller === c.controller && target.location === c.location && target.sequence === c.sequence
        )
      );
    });
  }
  // Cards that stop or negate an attack; used to see whether an attack under way will still connect.
  const attackStops = new Set([
    'Sakuretsu Armor',
    'Magic Cylinder',
    'Negate Attack',
    'Mirror Force',
    'Widespread Ruin',
    'Draining Shield',
    'Waboku',
    'Threatening Roar'
  ]);
  // While their attack on our face-up Defense Position monster is under way and nothing on our chain stops it, returns that
  // defender so Castle Walls can be used on it; otherwise null.
  function castleWallsDefender() {
    const attacker = e.attackCard,
      target = e.attackTarget;
    if (
      !attacker ||
      !target ||
      attacker.controller === p ||
      attacker.location !== L.MZONE ||
      target.controller !== p ||
      target.location !== L.MZONE
    )
      return null;
    if (!enemy.some(x => x.sequence === attacker.sequence) || reservedForRemoval(attacker) || e.battleProtected?.[p])
      return null;
    if ((e.activeChain || []).some(x => !x.inactive && x.player === p && attackStops.has(e.name(x.code)))) return null;
    const defender = own.find(x => x.sequence === target.sequence);
    // The first Damage Step window can precede the defender's reveal. Castle
    // Walls targets only face-up monsters; wait for the post-flip window.
    return defender && defender.position & POS_FACEUP_DEFENSE ? defender : null;
  }
  // Resource decisions use public information and previously revealed identities only.
  // Removal that counts when judging our resources (the flip and "destroyed by" monster effects are not played as removal).
  const resourceRemoval = new Set(
    [...removalNames].filter(
      cardName =>
        !['Man-Eater Bug', 'Hane-Hane', "Gravekeeper's Guard", 'Penguin Soldier', 'Newdoria'].includes(cardName)
    )
  );
  // Mass removal.
  const wipes = new Set(['Raigeki', 'Dark Hole', 'Torrential Tribute', 'Mirror Force', 'Burst Stream of Destruction']);
  // Cards that make a board dangerous beyond ATK (burn, locks, engines): preferred targets for removal.
  const engineThreats = new Set([
    'Fire Princess',
    'Stealth Bird',
    'Solar Flare Dragon',
    'Bowganian',
    'Cannon Soldier',
    'Catapult Turtle',
    'Magical Scientist',
    'Royal Magical Library',
    'Card of Safe Return',
    'Wave-Motion Cannon',
    'Airknight Parshath',
    'Jinzo',
    'Thousand-Eyes Restrict',
    'Guardian Sphinx',
    'The Agent of Judgment - Saturn'
  ]);
  // Monsters that punish attacking into them or being attacked by them (indestructible, bounce, destroy or banish the attacker).
  const battleHazards = new Set([
    'Spirit Reaper',
    'Marshmallon',
    'Wall of Illusion',
    'Newdoria',
    'Yomi Ship',
    'Reflect Bounder',
    'D.D. Warrior Lady',
    'D.D. Warrior',
    'D.D. Assailant'
  ]); // D.D. Warrior: flag Dec 8
  // survivalDeck: the deck plays for Exodia or a stall lock, so it protects its Life Points rather than racing.
  const survivalDeck =
    [...hand, ...own, ...grave].some(c => /Forbidden One|Exodia/.test(name(c))) ||
    back.some(c => face(c) && LOCK.includes(name(c)));
  // Same card slot (controller, location and sequence match).
  const same = (a, b) =>
    a && b && a.controller === b.controller && a.location === b.location && a.sequence === b.sequence;
  // After the relic and attribute helpers that hiddenDefense reads.
  // threat: the highest power on their field. ownPower / enemyPower: total ATK of our monsters / total power of theirs.
  // danger: their board could kill us or outweighs ours by more than 1000.
  const threat = Math.max(0, ...enemy.map(power)),
    ownPower = own.reduce((sum, c) => sum + atk(c), 0),
    enemyPower = enemy.reduce((sum, c) => sum + power(c), 0);
  const danger = battleDamage(enemyPower, 1 - p) >= e.lp[p] || enemyPower > ownPower + 1000;
  // True for a face-up, un-negated card whose owner's effects are on (monsters need effectsEnabled).
  const enabled = c =>
    face(c) && !c.is_disabled && (!(data(c).type & TYPE_MONSTER) || effectsEnabled(c.controller ?? p));
  // Traps are negated: the Traps No More relic, Jinzo, or Royal Decree.
  const trapNegated =
    [0, 1].some(side => relic(side, 'traps_no_more')) ||
    [...own, ...enemy].some(c => enabled(c) && name(c) === 'Jinzo') ||
    [...back, ...theirBack].some(c => enabled(c) && name(c) === 'Royal Decree');
  // Imperial Order in play: it negates every Spell.
  const imperialUp = [...back, ...theirBack].some(c => enabled(c) && name(c) === 'Imperial Order');
  // Silent Swordsman LV7 negates every Spell on the field while face-up: a Messenger of Peace across from it locks nothing
  // (outside network benchmark, 2026-11-28: answer 378 went to Main Phase 2 with LV7, LV5 and a 3500 Silent Magician).
  const spellNegated =
    [0, 1].some(side => relic(side, 'spells_no_more')) ||
    [...own, ...enemy].some(c => enabled(c) && ['Spell Canceller', 'Silent Swordsman LV7'].includes(name(c))) ||
    imperialUp;
  // Face-up Spell/Trap cards on either side whose continuous effect is actually working.
  const activeLocks = [...back, ...theirBack].filter(
    c => enabled(c) && !(data(c).type & TYPE_TRAP && trapNegated) && !(data(c).type & TYPE_SPELL && spellNegated)
  );
  // "Once per turn, this card cannot be destroyed by card effects" (The Seal of Orichalcos): duel.js records the turn a
  // destroy effect aimed at the card resolved without moving it, which spent the count.
  const onceShieldText =
    /once per turn,? this card (?:cannot|can't) be destroyed by (?:battle (?:or|and) )?card effects|this card (?:cannot|can't) be destroyed by (?:battle (?:or|and) )?card effects,? once per turn/i;
  // True when a once-per-turn destruction shield on `c` was already used this turn.
  function effectShieldSpent(c) {
    return !!c && e.effectShieldUsed?.get?.(`${c.controller}:${c.location}:${c.sequence}`) === e.turn;
  }
  // A face-up Spell/Trap that a destroy effect cannot destroy now (flag ee24a4d9, 2026-11-27: Dust Tornado was spent on
  // The Seal of Orichalcos, which survived on its count, while Negate Attack and Trap Hole were Set beside it).
  // True when a destroy effect cannot destroy this face-up Spell/Trap now (immune, relic-protected, or an unspent shield).
  function effectShielded(c) {
    c = [...back, ...theirBack].find(x => same(x, c)) || c;
    if (!c || c.location !== L.SZONE || !face(c)) return false;
    if (c.is_immune) return true;
    // Relics: Chimera Sphinx keeps "Pyramid of Light" and Toon Kingdom keeps "Toon World" from card-effect destruction
    // (flag 9823a7f7, 2026-11-29: Swarm of Locusts destroyed nothing on the Pyramid beside a Set Waboku).
    if (
      (relic(c.controller, 'chimera_sphinx') && name(c) === 'Pyramid of Light') ||
      (relic(c.controller, 'toon_kingdom') && name(c) === 'Toon World')
    )
      return true;
    // Necrovalley Throne: "Your Field Spell cannot be destroyed" (flag Nov 30, 7f61d67c: Breaker aimed at Mystic Plasma Zone
    // twice while Royal Decree was beside it).
    if (relic(c.controller, 'necrovalley_throne') && data(c).type & TYPE_FIELD) return true;
    // flag Dec 1 (29270e1e4d): Ocean Dominion (fused relic) keeps Field Spells from card-effect destruction as well.
    if (relic(c.controller, 'ocean_dominion') && data(c).type & TYPE_FIELD) return true;
    const text = e.cards.get(c.code)?.desc || '';
    // flag Dec 1 (29270e1e4d): a destroy effect aimed at this face-up card already resolved and left it where it is (a relic
    // or effect the CPU cannot read keeps it): aim nothing else at it while it stays. Two Mystical Space Typhoons went into
    // a Mountain that a relic kept, one after the other.
    if (!onceShieldText.test(text) && e.effectShieldUsed?.has?.(`${c.controller}:${c.location}:${c.sequence}`))
      return true;
    if (!enabled(c)) return false;
    if (onceShieldText.test(text)) return !effectShieldSpent(c);
    return /this card (?:cannot|can't) be destroyed by (?:battle (?:or|and) )?(?:card effects|(?:your opponent's|your opponent’s) card effects)/i.test(
      text
    );
  }
  // Can `source` (a card or an effect name) affect `target`? Returns false when the target is immune, unable to be targeted, or
  // warded against that kind of effect. `destroy` and `targeting` default from the removal name lists. The long run of
  // checks below reads the target's own text because the engine does not expose every immunity.
  function removalAffects(
    source,
    target,
    effectName = source ? name(source) : '',
    { destroy = destructionNames.has(effectName), targeting = targetedRemovalNames.has(effectName) } = {}
  ) {
    if (!target || target.is_immune) return false;
    // Face-down monsters' text is not active or publicly knowable; rely on the
    // engine's live immunity bit for them and evaluate visible text after reveal.
    // Boss Monster (player relic, once per Duel): the first targeting effect on their face-up Level 7+ monster is negated
    // and its card destroyed (flag Nov 30, e5348a4a: Tribute to the Doomed and Blowback Dragon were thrown into it).
    if (
      targeting &&
      target.location === L.MZONE &&
      face(target) &&
      (target.controller ?? 1 - p) === 0 &&
      p === 1 &&
      relic(0, 'boss_monster') &&
      !e.bossMonsterSpent &&
      lvl(target) >= 7
    )
      return false;
    if (relicWarded(source, target, { destroy, targeting })) return false;
    if (destroy && oceanAegis(target)) return false;
    if (!face(target) || !enabled(target)) return true;
    const sourceCard = source && typeof source === 'object' ? source : null,
      sourceType = Number((sourceCard && data(sourceCard).type) || 0);
    const sourceController = sourceCard?.controller ?? p,
      targetController = target.controller ?? 1 - p;
    const opponentSource = sourceController !== targetController,
      text = e.cards.get(target.code)?.desc || '';
    if (targeting && /neither player can target this card|cannot be targeted/i.test(text)) return false;
    if (targeting && sourceType & TYPE_SPELL && !(sourceType & TYPE_EQUIP) && spellWarded(target)) return false;
    // flag Dec 7 (3be4e4067b): Gora Turtle of Illusion negates the opponent's Spells and Traps that target it; Sakuretsu Armor
    // and Tribute to the Doomed were both spent on it.
    if (
      targeting &&
      opponentSource &&
      sourceType & TYPE_SPELL_OR_TRAP &&
      /negate the effects? of (?:spell and trap|spell\/trap|spell or trap) cards? controlled by your opponent that targets? this/i.test(
        text
      )
    )
      return false;
    // Discord Dec 10 (Cezas, #cpu-improvement): Blue-Eyes Shining Dragon negates any card or effect that targets it, with no
    // limit per turn; Snipe Hunter kept throwing discards at it.
    if (
      targeting &&
      opponentSource &&
      /when a card or effect is activated that targets this card \(quick effect\): you can negate that effect/i.test(
        text
      )
    )
      return false;
    // Lord of D. (neither player) and King Dragun (its controller's opponent) keep face-up Dragons from being targeted
    // (flag 9ecaf159, 2026-11-29: Black Luster Soldier's banish had only the CPU's own monsters left and took itself).
    if (
      targeting &&
      target.location === L.MZONE &&
      BigInt(target.race || data(target).race || 0) & 0x2000n &&
      [...own, ...enemy].some(
        x =>
          face(x) &&
          enabled(x) &&
          (name(x) === 'Lord of D.' ||
            (name(x) === 'King Dragun' && x.controller === targetController && opponentSource))
      )
    )
      return false;
    const effectKind =
      sourceType & TYPE_SPELL
        ? 'spell'
        : sourceType & TYPE_TRAP
          ? 'trap'
          : sourceType & TYPE_MONSTER
            ? 'monster'
            : null;
    // "Unaffected by your opponent's Spell effects" (Silent Swordsman LV5) still yields to their monster effects: read as
    // immune to everything, it made a flipped Man-Eater Bug destroy itself (deck trace, 2026-11-07). Unknown sources stay immune.
    const opponentImmune =
      opponentSource &&
      /unaffected by (?:your opponent's|your opponent’s) (card|spell|trap|monster)(?: card)? effects/i.exec(text);
    if (
      opponentImmune &&
      (!effectKind || /^card$/i.test(opponentImmune[1]) || opponentImmune[1].toLowerCase() === effectKind)
    )
      return false;
    if (/unaffected by (?:the effects of )?(?:(?:all|any|other) )*(?:card|card effects)(?: effects)?/i.test(text))
      return false;
    if (effectKind) {
      const kind = new RegExp(
        `(?:unaffected by|cannot be affected by) (?:the effects of )?(?:(?:all|any|other) )*${effectKind}(?: cards?)?(?: effects?)?`,
        'i'
      );
      if (kind.test(text)) return false;
    }
    // Pole Position continuously makes each tied highest-ATK face-up monster
    // immune to Spell effects. Some engine snapshots omit that immunity bit.
    if (sourceType & TYPE_SPELL && activeLocks.some(x => name(x) === 'Pole Position')) {
      const field = [...own, ...enemy].filter(face),
        highest = Math.max(0, ...field.map(atk));
      if (atk(target) === highest) return false;
    }
    // flag Dec 11 (9459cb3b): Non-Spellcasting Area leaves face-up monsters other than Effect Monsters unaffected by other
    // Spell effects; Tribute to the Doomed was spent on a Luster Dragon under it.
    if (
      sourceType & TYPE_SPELL &&
      target.location === L.MZONE &&
      data(target).type & TYPE_MONSTER &&
      !(data(target).type & TYPE_EFFECT) &&
      (!sourceCard || name(sourceCard) !== 'Non-Spellcasting Area') &&
      activeLocks.some(x => name(x) === 'Non-Spellcasting Area')
    )
      return false;
    if (
      targeting &&
      opponentSource &&
      /cannot be targeted by (?:your opponent's|your opponent’s) (?:card|spell|trap|monster)(?: card)? effects/i.test(
        text
      )
    )
      return false;
    if (targeting && /cannot be targeted by (?:card|spell|trap|monster)(?: card)? effects/i.test(text)) return false;
    // Battle-only protection (Marshmallon, Spirit Reaper, Celtic Guard) does not stop destruction effects.
    // A once-per-turn count already spent this turn no longer protects it (effectShielded).
    if (
      destroy &&
      /(?:cannot|can't) be destroyed by (?:battle (?:or|and) (?:by )?)?(?:card effects?|monster effects?|spell effects?|trap effects?|(?:your opponent's|your opponent’s) (?:card )?effects?)/i.test(
        text
      ) &&
      !(onceShieldText.test(text) && effectShieldSpent(target))
    )
      return false;
    // Randomized card texts (flag ebcd3888): "cannot be destroyed by non-targeting Spell/Trap effects", "battle or Spell/Trap effects".
    const spellTrapSafe =
      destroy &&
      (effectKind === 'spell' || effectKind === 'trap') &&
      /cannot be destroyed by (?:battle or )?(non-targeting )?(spell\/trap|spell|trap) effects/i.exec(text);
    if (
      spellTrapSafe &&
      !(spellTrapSafe[1] && targeting) &&
      ['spell/trap', effectKind].includes(spellTrapSafe[2].toLowerCase())
    )
      return false;
    // Ultimate Armory (relic): a monster carrying 3 or more Equip Spells cannot be destroyed by card effects.
    if (
      destroy &&
      target.location === L.MZONE &&
      relic(targetController, 'ultimate_armory') &&
      equippedCount(target, TYPE_EQUIP) >= 3
    )
      return false;
    // Tenacity of the Weak (relic): Level 3 or lower Normal Monsters cannot be destroyed by card effects. Snipe Hunter was
    // rolled 5 times at one (Badaaron, Discord 2026-11-28). Normal Barrier: Normal Monsters are unaffected by the other side's Spells.
    if (target.location === L.MZONE && normalMonster(target)) {
      if (destroy && relic(targetController, 'tenacity_of_the_weak') && lvl(target) <= 3) return false;
      if (opponentSource && effectKind === 'spell' && relic(targetController, 'normal_barrier')) return false;
    }
    // Discord 2026-12-08: Tyrant's Throne (a lone monster is unaffected by its opponent's Spells) and Level Up Chain (their LV
    // monsters are unaffected by our monster effects) are public relics.
    if (
      target.location === L.MZONE &&
      opponentSource &&
      effectKind === 'spell' &&
      relic(targetController, 'tyrants_throne') &&
      q(targetController, L.MZONE).filter(Boolean).length === 1
    )
      return false;
    if (
      target.location === L.MZONE &&
      opponentSource &&
      effectKind === 'monster' &&
      relic(targetController, 'level_up_chain') &&
      setMatch(target, SET_LV)
    )
      return false;
    return true;
  }
  // CPU sees the new relics (Dec 12): protections a relic gives a face-up monster that its card text does not show.
  // Overwhelming Power negates the first effect each turn that targets its owner's Level 7+ monsters (and destroys our card);
  // Substitution Jutsu swaps a targeted "Ninja" out; while "The Sanctuary in the Sky" is face-up, Blessing of Mars leaves
  // "Agent" monsters unaffected by Spells/Traps other than the Sanctuary, and Agents of Heaven by their opponent's; Legacy of
  // the Sword keeps a monster with 2 or more Equip Spells from destruction by card effects.
  function relicWarded(source, target, { destroy = false, targeting = false, kind = 0 } = {}) {
    if (!target || target.location !== L.MZONE || !face(target)) return false;
    const side = target.controller ?? 1 - p,
      sourceCard = source && typeof source === 'object' ? source : null,
      opponent = (sourceCard?.controller ?? p) !== side;
    kind ||= Number((sourceCard && data(sourceCard).type) || 0);
    if (
      targeting &&
      opponent &&
      lvl(target) >= 7 &&
      relic(side, 'overwhelming_power') &&
      e.overwhelmingTurn?.[side] !== e.turn
    )
      return true;
    if (targeting && opponent && relic(side, 'substitution_jutsu') && setMatch(target, SET_NINJA)) return true;
    if (
      kind & TYPE_SPELL_OR_TRAP &&
      setMatch(target, SET_AGENT) &&
      ((relic(side, 'blessing_of_mars') && !(sourceCard && name(sourceCard) === 'The Sanctuary in the Sky')) ||
        (opponent && relic(side, 'agents_of_heaven'))) &&
      [0, 1].some(player =>
        q(player, L.SZONE).some(x => x.sequence === 5 && face(x) && name(x) === 'The Sanctuary in the Sky')
      )
    )
      return true;
    return destroy && relic(side, 'legacy_of_the_sword') && equippedCount(target, TYPE_EQUIP) >= 2;
  }
  // umi: Umi or A Legendary Ocean is face-up and working.
  const umi = activeLocks.some(c => ['Umi', 'A Legendary Ocean'].includes(name(c)));
  // Level used for Tribute counts; with A Legendary Ocean a WATER monster still off the field is planned one Level lower when `future`.
  function effectiveLevel(c, future = false) {
    return Math.max(
      1,
      lvl(c) -
        (future &&
        c.level === undefined &&
        c.location !== L.MZONE &&
        hasAttribute(c, 'WATER') &&
        activeLocks.some(x => name(x) === 'A Legendary Ocean')
          ? 1
          : 0)
    );
  }
  // Does attack-limiting card `lock` stop monster `c` (controlled by `side`) from attacking? `future` judges the card as it will
  // be once Summoned.
  function blockedBy(c, side, lock, future = false) {
    const lockName = name(lock),
      level = effectiveLevel(c, future),
      attack = c.location === L.MZONE ? atk(c) : projectedAttack(c);
    if (data(lock).type & TYPE_SPELL && umi && name(c) === 'The Legendary Fisherman' && !c.is_disabled) return false;
    if (lockName === 'Level Limit - Area B' || lockName === 'Gravity Bind') return level >= 4;
    // "Unaffected by your opponent's Spell effects" (Silent Swordsman LV5): their Messenger of Peace or Swords of Revealing
    // Light does not stop it attacking (outside network benchmark, 2026-11-28: answers 407 and 442 skipped LV5's attack).
    if (
      data(lock).type & TYPE_SPELL &&
      lock.controller !== side &&
      c.location === L.MZONE &&
      face(c) &&
      /unaffected/i.test(e.cards.get(c.code)?.desc || '') &&
      !removalAffects(lock, c, lockName, { destroy: false, targeting: false })
    )
      return false;
    if (lockName === 'Messenger of Peace') return attack >= 1500;
    if (lockName === 'Swords of Revealing Light') return lock.controller !== side;
    if (lockName === "Nightmare's Steelcage") return true;
    if (lockName === 'Stumbling') return future;
    if (lockName === 'Dragon Capture Jar') return race(c) === 'Dragon';
    return false;
  }
  // True when monster `c` of `side` cannot attack now: shadow relic, Flash Assailant, an attack lock, an Equip that forbids it,
  // or Thousand-Eyes Restrict. `ignore` leaves one lock out (used to ask "what if that lock were gone").
  function attackBlocked(c, side = p, future = false, ignore = null) {
    // Shield Bash: only Defense Position monsters attack.
    if (c.location === L.MZONE && c.position & POS_FACEUP_ATTACK && relic(side, 'cursed_shield_bash')) return true;
    // Flash Assailant loses 400 ATK/DEF per card in its controller's hand and
    // cannot attack while that hand contains five or more cards. Account for
    // the card leaving hand when evaluating a Normal Summon.
    if (name(c) === 'Flash Assailant' && effectsEnabled(side)) {
      const handCards = q(side, L.HAND),
        willLeaveHand = c.location === L.HAND && handCards.some(x => same(x, c));
      if (handCards.length - (willLeaveHand ? 1 : 0) >= 5) return true;
    }
    const targetLock = e.attackLocks?.get?.(`${side}:${c.sequence}`);
    if (c.location === L.MZONE && targetLock && activeLocks.some(x => same(x, targetLock) && !same(x, ignore)))
      return true;
    // Equips such as Mask of the Accursed, Ekibyo Drakmord and Paralyzing Potion stop the equipped monster attacking.
    // So does Flint ("cannot change its battle position or declare an attack", Vagabond deck review, 2026-11-29).
    if (
      c.location === L.MZONE &&
      [...back, ...theirBack].some(
        x =>
          face(x) &&
          enabled(x) &&
          !same(x, ignore) &&
          same(x.equipCard || x.equip_card, c) &&
          (text =>
            /(?:equipped monster|monster equipped with this card) cannot attack\.|equipped monster loses \d+ ATK and cannot change its battle position or declare an attack/i.test(
              text
            ) && !(/non Machine-Type/i.test(text) && race(c) === 'Machine'))(e.cards.get(x.code)?.desc || '')
      )
    )
      return true;
    return (
      activeLocks.some(
        x =>
          !same(x, ignore) &&
          !(future && name(c) === 'Jinzo' && data(x).type & TYPE_TRAP) &&
          !(future && name(c) === 'Spell Canceller' && data(x).type & TYPE_SPELL) &&
          blockedBy(c, side, x, future)
      ) || [...own, ...enemy].some(x => enabled(x) && name(x) === 'Thousand-Eyes Restrict' && !same(x, c))
    );
  }
  // battleLocked: the opponent cannot be attacked this turn (e.battleProtected set by the duel code).
  const battleLocked = !!e.battleProtected?.[1 - p];
  // Our monsters that can attack: face-up, in Attack Position, ATK above 0 and not locked.
  const activeAttackers = side =>
    q(side, L.MZONE).filter(c => face(c) && c.position & POS_FACEUP_ATTACK && atk(c) > 0 && !attackBlocked(c, side));
  // Worth of keeping/removing a lock card `c`: 3000+ when it stops our opponent's attackers, 4000 for our own lock when removing it opens a real attack, else 0.
  function lockValue(c) {
    if (!activeLocks.some(x => same(x, c))) return 0;
    const stopped = own.filter(x => blockedBy(x, p, c)).reduce((sum, x) => sum + Math.max(0, atk(x)), 0);
    const stoppedEnemy = enemy
      .filter(x => face(x) && blockedBy(x, 1 - p, c))
      .reduce((sum, x) => sum + Math.max(0, atk(x)), 0);
    // Keep a lock that protects an Exodia/burn plan; remove our own only when it opens a real attack.
    if (c.controller === p) {
      const canUse = own.filter(
        x =>
          face(x) &&
          blockedBy(x, p, c) &&
          !attackBlocked(x, p, false, c) &&
          (x.position & POS_FACEUP_ATTACK || (prompt?.pos_changes || []).some(change => change.sequence === x.sequence))
      );
      const gain = canUse.reduce((sum, x) => sum + atk(x), 0);
      return e.player === p &&
        e.phase === PHASE_MAIN1 &&
        canUse.length &&
        ((!enemy.length && gain >= e.lp[1 - p]) || gain > stoppedEnemy + 1000) &&
        !hand.some(x => /Forbidden One|Exodia/.test(name(x)))
        ? 4000
        : 0;
    }
    return stopped ? 3000 + Math.min(1500, stopped * 0.2) : LOCK.includes(name(c)) ? 1500 : 0;
  }
  // A monster we control but do not own goes back to its owner (or to their GY when used): free Tribute fodder.
  // Only a monster whose control was taken (Brain Control, Snatch Steal) goes back; one of theirs we Summoned (Monster
  // Reborn from their GY) stays ours, so it is no free Tribute (flag e21a2f1d, 2026-11-29: Blue-Eyes White Dragon for a Set Jinzo).
  // borrowedMonster(x): a monster we control but do not own.
  function borrowedMonster(x) {
    return !!x && x.location === L.MZONE && x.owner !== undefined && x.owner !== p && !e.summonedHere?.(x);
  }
  // Army Ant, Sheep, Ojama and Kuriboh Tokens cannot pay a Tribute Summon. Counted as fodder, they made the CPU Tribute
  // its 2800 Insect Queen for a 2300 Ultimate Insect LV5 beside two Army Ant Tokens (deck trace, 2026-11-07).
  // Monsters that cannot pay a Tribute Summon (their text, or the Army Ant, Sheep, Ojama and Kuriboh Tokens).
  const noTributeSummon = x =>
    /cannot be used as a Tribute for a Tribute Summon/i.test(e.cards.get(x.code)?.desc || '') ||
    /^(?:Army Ant|Sheep|Ojama|Kuriboh) Token$/.test(name(x));
  // Is it right to Tribute Summon (or Tribute Set when `setting`) monster `c` now? Returns true/false; null means "no opinion,
  // use the normal score". The checks pick the Tributes the engine would likely take (cheapest first, borrowed ones free)
  // and only accept when the new monster is a real upgrade, crosses their top threat, is lethal, or is useful by itself.
  function tributeWorth(c, setting = false) {
    const cardName = name(c);
    // A God offered in the engine's normal-summon list is already a legal
    // three-Tribute summon. Do not reject it for ordinary strategic tradeoffs.
    // A God is never paid for with another God: with a God out, it needs three other Tributes.
    if (egyptianGods.has(cardName))
      return (
        !setting &&
        !(own.some(x => egyptianGods.has(name(x))) && own.filter(x => !egyptianGods.has(name(x))).length < 3) &&
        (prompt?.summons || []).some(x => same(x, c))
      );
    // Juragedo Special Summons itself from the hand in a Battle Step (ours or theirs) and gains 1000 LP: keep the
    // Normal Summon for another monster. With two in hand, one may still be summoned (user, 2026-11-06).
    if (
      cardName === 'Juragedo' &&
      c.location === L.HAND &&
      effectsEnabled(p) &&
      own.length < 4 &&
      hand.filter(x => name(x) === 'Juragedo').length === 1
    )
      return false;
    // Without a Temple of the Kings a Set Serket is a 2000 DEF wall that destroys itself once flipped: worth a spent flip
    // monster (Mask of Darkness, Man-Eater Bug), not an 1800 DEF Embodiment of Apophis it was Tribute-Set for (deck trace, 2026-11-08).
    if (
      cardName === 'Mystical Beast of Serket' &&
      effectsEnabled(p) &&
      !back.some(x => name(x) === 'Temple of the Kings') &&
      !own.some(x => !noTributeSummon(x) && Math.max(atk(x), def(x)) <= 1200)
    )
      return false;
    // Fusilier Dragon can be Normal Summoned without Tributes at half its stats (1400/1000): with fewer than two Tributes
    // it is a plain Level 4 body, not a stranded Level 7 (all-decks sweep, 2026-11-19: Bandit Keith held it for turns
    // with an empty field).
    if (cardName === 'Fusilier Dragon, the Dual-Mode Beast' && c.location === L.HAND && own.length < 2) return true;
    const required =
      cardName === 'The Wicked Eraser' || cardName === 'The Wicked Avatar' || cardName === 'The Wicked Dreadroot'
        ? 3
        : effectiveLevel(c, true) > 6
          ? 2
          : effectiveLevel(c, true) > 4
            ? 1
            : 0;
    if (required) {
      // A borrowed monster (Brain Control, Change of Heart, Snatch Steal) is paid first: it costs us nothing (flag c9299a1c2a, 2026-11-07).
      const eligible = own
        .filter(
          x =>
            !(
              effectsEnabled(p) &&
              (name(x) === 'Relinquished' ||
                (face(x) && name(x) === 'Reaper on the Nightmare') ||
                (face(x) && name(x) === BATTLEGUARD_PARTNER[cardName]))
            ) &&
            !doomTarget(x) &&
            !noTributeSummon(x)
        )
        .sort(
          (a, b) =>
            borrowedMonster(b) - borrowedMonster(a) ||
            Math.max(atk(a), a.defense ?? 0) - Math.max(atk(b), b.defense ?? 0)
        );
      if (eligible.length < required) return false;
      const paid = eligible.slice(0, required),
        newAtk = projectedAttack(c),
        newDef = projectedDefense(c),
        free = paid.every(borrowedMonster);
      // Daedalus deck review, 2026-11-30 (Araw: "the CPU always offers Daedalus as the Tribute for Daedalus"): the copy on the
      // field already does everything the new one would, so a face-up Levia-Dragon - Daedalus never pays for another.
      if (cardName === 'Levia-Dragon - Daedalus' && paid.some(x => face(x) && name(x) === cardName)) return false;
      const freed = x => attackBlocked(x, p) && !attackBlocked(c, p, true) && newAtk > 0;
      // A Set is judged on DEF alone: comparing ATK kept every 0-ATK wall (Labyrinth Wall, Millennium Shield) in hand (user, 2026-11-04).
      if (
        paid.some(
          x =>
            !freed(x) && !borrowedMonster(x) && (setting ? newDef < Math.max(atk(x), x.defense ?? 0) : newAtk < atk(x))
        )
      )
        return false;
      const released = paid.some(freed) && paid.every(x => freed(x) || newAtk >= atk(x));
      const enemyAtk = Math.max(0, ...enemy.filter(face).map(atk));
      const wall = paid.some(x => !borrowedMonster(x) && (x.defense ?? 0) >= enemyAtk && (x.defense ?? 0) > newDef);
      // A set Cyber Jar has an unusually large, board-wide effect. Keep it from
      // being consumed as Tribute while its useful flip is still available.
      if (
        paid.some(
          x =>
            name(x) === 'Cyber Jar' &&
            !face(x) &&
            flipUseful('Cyber Jar', x) &&
            prompt?.pos_changes?.some(change => same(x, change))
        )
      )
        return false;
      if (
        setting &&
        paid.some(x => face(x) && x.position & POS_FACEUP_ATTACK && attackAllowed(x, false)) &&
        enemyAtk < newDef &&
        newDef < paid.reduce((sum, x) => sum + atk(x), 0)
      )
        return false;
      // Main Phase 1: a Tribute that can still attack (directly, or over something) attacks first; the Set can wait for Main
      // Phase 2 (flag fa29c337 follow-up: a revived 2100 Archfiend General became a Set Archfiend of Gilfer before an empty field).
      if (
        setting &&
        !free &&
        e.phase === PHASE_MAIN1 &&
        prompt?.to_bp &&
        !battleLocked &&
        paid.some(
          x =>
            !borrowedMonster(x) &&
            face(x) &&
            x.position & POS_FACEUP_ATTACK &&
            !(x.attack_count > 0) &&
            attackAllowed(x, !enemy.length) &&
            !attackBlocked(x, p) &&
            (!enemy.length || enemy.some(defender => atk(x) > power(defender)))
        )
      )
        return false;
      if (setting)
        return (
          free ||
          (newDef >= enemyAtk &&
            !wall &&
            newDef > Math.max(0, ...paid.map(x => Math.max(atk(x), x.defense ?? 0))) + 200)
        );
      if (wall && newAtk <= threat && !released) return false;
      if (
        e.phase === PHASE_MAIN1 &&
        prompt?.to_bp &&
        paid.some(
          x =>
            face(x) &&
            x.position & POS_FACEUP_ATTACK &&
            attackAllowed(x, !enemy.length) &&
            (!enemy.length || enemy.some(defender => atk(x) > power(defender)))
        ) &&
        newAtk <= paid.reduce((sum, x) => sum + atk(x), 0)
      )
        return false;
      const oldAtk = Math.max(0, ...paid.map(atk)),
        oldDef = Math.max(0, ...paid.map(x => x.defense ?? 0));
      const crossesThreat = enemy.length && newAtk > threat && oldAtk <= threat && !attackBlocked(c, p, true);
      const lethal =
        e.phase === PHASE_MAIN1 &&
        prompt?.to_bp &&
        !enemy.length &&
        newAtk >= e.lp[1 - p] &&
        paid.reduce((sum, x) => sum + atk(x), 0) < e.lp[1 - p];
      const useful = summonUtility(c) && !paid.some(x => name(x) === name(c));
      // The Tributes' combined ATK only matters while they can still attack this turn, and a face-up Tribute
      // that cannot beat anything the opponent controls adds nothing as an attacker. Otherwise two small
      // monsters always "outweigh" a Dark Magician, even in Main Phase 2 after they have attacked, and
      // top-heavy decks never summon their bosses (deck-sim, 2026-11-04).
      const stuck = x => enemy.length && face(x) && !enemy.some(defender => atk(x) > power(defender));
      const canStillAttack = e.phase === PHASE_MAIN1 && prompt?.to_bp;
      const clearUpgrade =
        newAtk >= Math.max(oldAtk, oldDef) + 400 + (required - 1) * 200 &&
        (!canStillAttack || newAtk > paid.reduce((sum, x) => sum + (stuck(x) ? 0 : atk(x)), 0));
      if (!crossesThreat && !lethal && !useful && !clearUpgrade && !released && !free) return false;
      // Keeping the Tributes and Normal Summoning a Level 4 or lower monster beside them can hit harder this turn (replay
      // review 2026-11-18: in 1,585 turns players kept Silent Magician LV4 and summoned Zombie Tiger instead of Dark
      // Magician Girl, clearing the lone Set monster and hitting directly: ~520 more damage and one more body). Decline the
      // Tribute when that line deals 1000+ more this turn. planDamage is 0 when a blocker survives, so walls are unchanged.
      if (canStillAttack && !lethal && !useful && !free && !released && prompt?.summons?.some(x => same(x, c))) {
        const keep = planDamage(freeSummon()),
          take = planDamage(attackAllowed(c, !enemy.length) && !attackBlocked(c, p, true) ? [newAtk] : [], [], paid);
        if (keep >= take + 1000) return false;
      }
    }
    if (
      required &&
      effectsEnabled(p) &&
      own.some(x => name(x) === 'Relinquished') &&
      own.filter(x => name(x) !== 'Relinquished').length < required
    )
      return false;
    if (['The Winged Dragon of Ra', 'The Wicked Eraser'].includes(name(c))) return summonScore(c) >= 0;
    const count = effectiveLevel(c, true) > 6 ? 2 : effectiveLevel(c, true) > 4 ? 1 : 0;
    if (!count || !attackBlocked(c, p, true)) return null;
    if (name(c) === 'Jinzo' && activeLocks.some(x => name(x) === 'Gravity Bind')) return true;
    if (effectThreat({ ...c, position: POS_FACEUP_ATTACK }) >= 2000) return null;
    // A Monarch's Tribute Summon removal pays for the Tribute even while it cannot attack (Caius and the Gravity Bind lock,
    // D.D. Warrior Lady deck review, 2026-12-08, T2 game 36).
    if (monarchHasTarget(name(c))) return null;
    // A large printed ATK is not an upgrade while it cannot battle. Keep useful low-level bodies.
    const fodder = own
      .filter(x => attackBlocked(x, p) || atk(x) <= 0)
      .sort((a, b) => (a.defense ?? 0) - (b.defense ?? 0));
    return (
      fodder.length >= count &&
      projectedDefense(c) > Math.max(0, ...fodder.slice(0, count).map(x => x.defense ?? 0)) + 500
    );
  }
  // Score for activating one of the attack-limiting cards (Level Limit - Area B, Gravity Bind, Messenger of Peace, Nightmare's
  // Steelcage, Stumbling). -1 = do not; 70 to 140 = do, higher is more urgent. Null for any other card.
  function lockActivation(c) {
    const cardName = name(c);
    if (
      !['Level Limit - Area B', 'Gravity Bind', 'Messenger of Peace', "Nightmare's Steelcage", 'Stumbling'].includes(
        cardName
      )
    )
      return null;
    if (activeLocks.some(x => name(x) === cardName && !same(x, c))) return -1;
    // Decks only run Gravity Bind and Messenger of Peace when they are the plan: activate whenever the opponent
    // has a stronger monster than the CPU's best (user, 2026-11-04).
    if (
      (cardName === 'Gravity Bind' || cardName === 'Messenger of Peace') &&
      enemy.length &&
      Math.max(0, ...enemy.map(power)) > Math.max(0, ...own.map(power))
    )
      return 85;
    // flag Dec 8 (7f4695f7): Nightmare's Steelcage was activated right after our Swords of Revealing Light, which already
    // stopped every monster of theirs (the Steelcage-on-Swords rule further down is never reached from here). A monster another
    // active lock already stops is not counted.
    const stop = side =>
      q(side, L.MZONE).filter(
        x =>
          face(x) &&
          blockedBy(x, side, c, cardName === 'Stumbling') &&
          !(cardName !== 'Stumbling' && activeLocks.some(lock => !same(lock, c) && blockedBy(x, side, lock)))
      );
    const mine = stop(p).reduce((sum, x) => sum + atk(x), 0),
      theirs = stop(1 - p).reduce((sum, x) => sum + atk(x), 0);
    // Lava Golem deck review, 2026-11-30 (Yarashi Kaminato: "it doesn't seem to like opening with Stumbling"; it scored -1 on
    // every empty field). Stumbling only changes monsters Summoned from now on, so the monsters on the field say little about
    // it: it slows whoever must Summon an attacker to attack that turn. Placed early (their field empty or face-down) by a deck
    // whose own monsters rarely are such attackers (Flip monsters, walls, low ATK: at most 1 in 3 of the monsters in its hand
    // and Deck), once any attacker of ours in hand has had its Normal Summon. A Set is not a Summon, so our Sets keep their place.
    if (cardName === 'Stumbling' && e.player === p && !enemy.some(face)) {
      const beater = x =>
        !!(data(x).type & TYPE_MONSTER) &&
        !(data(x).type & TYPE_FLIP) &&
        name(x) !== 'Lava Golem' &&
        (data(x).attack ?? 0) >= 1600;
      const pool = [...hand, ...q(p, L.DECK)].filter(x => data(x).type & TYPE_MONSTER);
      if (pool.length && pool.filter(beater).length * 3 <= pool.length && !(prompt?.summons || []).some(beater))
        return 70;
    }
    if (!theirs) return -1;
    const attacker = e.attackCard;
    if (e.player !== p && attacker && blockedBy(attacker, 1 - p, c) && atk(attacker) >= e.lp[p]) return 140;
    const alternate =
      hand.some(x => /Forbidden One|Exodia/.test(name(x))) ||
      own.some(x => enabled(x) && ['Stealth Bird', 'Fire Princess', 'Bowganian'].includes(name(x)));
    if (e.player === p && !enemy.length) return -1;
    return theirs > mine + 300 || (alternate && theirs >= mine) ? 85 : -1;
  }
  // ATK an "all <Type> monsters you control gain N ATK" card is worth: N per Type monster it raises (itself counted once).
  function auraValue(c) {
    const text = e.cards.get(c.code)?.desc || '',
      aura = /All ([A-Za-z-]+?)(?:-Type)? monsters you control gain (\d+) ATK/i.exec(text);
    if (!aura) return 0;
    const side = (c.controller ?? p) === p ? own : enemy,
      raced = x => race(x) === aura[1] && !same(x, c);
    const count =
      1 +
      side.filter(x => face(x) && raced(x)).length +
      ((c.controller ?? p) === p ? Math.min(2, hand.filter(x => data(x).type & TYPE_MONSTER && raced(x)).length) : 0);
    return count * Number(aura[2]) + (/cannot target this card for attacks/i.test(text) ? 400 : 0);
  }
  // Extra worth of a card's effect when removing or choosing it: 2300 for engine cards, aura value, or 700 for an Effect Monster (TYPE_EFFECT 0x20) whose text draws, Special Summons, destroys, inflicts or negates.
  function effectThreat(c) {
    if (!known(c) || c.is_disabled || (data(c).type & TYPE_MONSTER && !effectsEnabled(c.controller ?? p))) return 0;
    if (engineThreats.has(name(c))) return 2300;
    // Patrician of Darkness sends every attack at the monster its controller picks: beside other monsters it walls our
    // attackers, so it is worth removing, more so when that opens our attacks this turn (Discord 2026-11-24).
    if (name(c) === 'Patrician of Darkness' && c.location === L.MZONE) {
      if (q(c.controller ?? 1 - p, L.MZONE).length < 2) return 0;
      return 400 + (c.controller !== p ? Math.min(2000, Math.max(0, planDamage([], [c]) - planDamage())) : 0);
    }
    const text = e.cards.get(c.code)?.desc || '';
    // flag Dec 7 (99a2ba0d81): Monster Reborn took King's Knight (1600 + 700 for its Special Summon) over Command Knight,
    // whose +400 ATK to every Warrior (and attack shield beside another monster) was worth more. An ATK aura counts 400 per
    // Warrior it raises: those face-up on its controller's field and itself, plus our own in hand when it is ours.
    const aura = auraValue(c);
    if (aura) return aura;
    return data(c).type & TYPE_EFFECT && /draw |Special Summon|destroy|inflict|negate/i.test(text) ? 700 : 0;
  }
  // Battle immunity printed on a card. Some of it only holds on its controller's turn or against certain attackers; with
  // no attacker to judge by, those still count, so plans stay cautious. turn: whose turn the battle happens on.
  // flag Dec 12 (6ae9e3e3): Aegis of the Ocean Dragon Lord resolved this turn (duel.js oceanAegis): its activator's face-up
  // Level 3 or lower WATER monsters cannot be destroyed by battle or card effects until the End Phase. Tribute to the
  // Doomed went twice at a Gagagigo that A Legendary Ocean had made Level 3.
  function oceanAegis(c) {
    return (
      !!c &&
      c.location === L.MZONE &&
      face(c) &&
      lvl(c) <= 3 &&
      hasAttribute(c, 'WATER') &&
      e.oceanAegis?.[c.controller ?? 1 - p] === `${e.turn}/${e.presentationDuel}`
    );
  }
  // battleProof(c, attacker, turn): the card cannot be destroyed by that battle (printed text, a few attacker-dependent monsters,
  // or the Trapbound Idol shadow relic for Trap Monsters).
  function battleProof(c, attacker = null, turn = e.player) {
    const cardName = name(c);
    if (oceanAegis(c)) return true;
    if (data(c).type & TYPE_TRAPMONSTER && relic(c.controller ?? p, 'cursed_trapbound_idol')) return true;
    if (cardName === 'Rocket Warrior') return turn === (c.controller ?? p);
    if (attacker) {
      if (cardName === 'Obnoxious Celtic Guard') return atk(attacker) >= 1900;
      if (cardName === 'Different Dimension Dragon') return atk(attacker) <= 1900;
      if (cardName === 'Kaiser Glider') return atk(attacker) === atk(c);
      if (cardName === 'Satellite Cannon') return lvl(attacker) <= 7;
      if (cardName === 'Five-Headed Dragon') return !hasAttribute(attacker, 'LIGHT');
    }
    return /cannot be destroyed (?:by|as a result of) battle/i.test(e.cards.get(c.code)?.desc || '');
  }
  // Relinquished and Thousand-Eyes Restrict survive a battle only by destroying the monster they equip: with none they are
  // destroyed like any other. D.D. Warrior Lady banished herself with a 0/0 Relinquished that Harpie's Feather Duster had
  // stripped (D.D. Warrior Lady deck review, 2026-12-08, T1 game 01).
  // True when attacking `c` would not destroy it (Marshmallon and the other battle-proof monsters).
  function resilient(c, attacker = null) {
    return (
      known(c) &&
      enabled(c) &&
      (['Marshmallon', 'Spirit Reaper'].includes(name(c)) ||
        (['Relinquished', 'Thousand-Eyes Restrict'].includes(name(c)) && relinquishedEquipped(c)) ||
        battleProof(c, attacker))
    );
  }
  // True when `c` has an Equip Card attached.
  function relinquishedEquipped(c) {
    return !!(c.equip_cards?.length || [...back, ...theirBack].some(x => same(x.equipCard || x.equip_card, c)));
  }
  // Lava Golem deck review, 2026-11-30: a Lava Golem on their field burns them 1000 in each of their Standby Phases, so
  // removing it helps them: worth little while a lock stops it attacking or while the burn finishes them within two of their
  // Standby Phases, its ATK less the burn otherwise. Swarm of Scarabs and Snipe Hunter destroyed the one we had given them,
  // as their best monster, 9 times in 50 duels (game 03: the last one, with them at 1000 LP).
  // True for their face-up Lava Golem.
  function burningGolem(c) {
    return (
      !!c &&
      c.location === L.MZONE &&
      c.controller === 1 - p &&
      face(c) &&
      enabled(c) &&
      effectsEnabled(1 - p) &&
      name(c) === 'Lava Golem'
    );
  }
  // A mod's cpu.json "attack_it" / "remove_it" (mod-cpu.js) for a card the other side controls face-up: Yubel takes no battle
  // damage and burns the attacker's controller, so the CPU attacking it as a 0/0 lost to it (Sairox, Discord, Dec 2026).
  // One cached check with no hints in the duel data.
  const theirHint = c => {
    if (!c || !hasCpuHints(e.data)) return null;
    const live = enemy.find(x => same(x, c));
    return (live && face(live) && e.data[live.code]?.cpu) || null;
  };
  // How worth removing or beating a card is: the highest of its power / ATK-based figure and 600, plus effect threat, resilience,
  // an unequipped Relinquished and 450 per Equip Card. Unknown face-down cards count 1000.
  function targetValue(c) {
    const value = printedTargetValue(c),
      hint = theirHint(c)?.remove_it;
    return !hint ? value : hint === 'never' ? 0 : value + 4000;
  }
  function printedTargetValue(c) {
    c = [...own, ...enemy, ...back, ...theirBack].find(x => same(x, c)) || c;
    if (burningGolem(c)) return attackBlocked(c, 1 - p) || e.lp[1 - p] <= 2000 ? 300 : Math.max(600, power(c) - 1000);
    return !known(c)
      ? 1000
      : Math.max(
          power(c),
          (face(c) ? atk(c) : power(c)) * (c.location === L.MZONE && attackBlocked(c, c.controller) ? 0.3 : 0.8),
          600
        ) +
          effectThreat(c) +
          (resilient(c) ? 2500 : 0) +
          (name(c) === 'Relinquished' && enabled(c) && !relinquishedEquipped(c) ? 5000 : 0) +
          (c.equip_cards?.length || 0) * 450;
  }
  // During the opponent's Battle Phase: damage this monster can still deal this turn, from
  // public information (attacks already declared and resolved "attack twice" effects).
  function remainingBattleDamage(c) {
    if (
      e.player !== 1 - p ||
      e.phase < PHASE_BATTLE_START ||
      e.phase >= PHASE_MAIN2 ||
      c.controller === p ||
      c.location !== L.MZONE ||
      !face(c) ||
      !(c.position & POS_FACEUP_ATTACK) ||
      attackBlocked(c, 1 - p)
    )
      return 0;
    // A Legendary Ocean is always treated as "Umi" (Daedalus deck review, 2026-11-30).
    const key = `${c.controller}:${c.sequence}`,
      umi = [...back, ...theirBack].some(x => enabled(x) && ['Umi', 'A Legendary Ocean'].includes(name(x)));
    const allowed =
      1 +
      (e.extraAttacks?.get?.(key) === c.code || name(c) === 'Twinheaded Beast' || (name(c) === 'Mermaid Knight' && umi)
        ? 1
        : 0);
    const left = Math.max(0, allowed - (e.attacksThisTurn?.get?.(key) || 0));
    return left * battleDamage(atk(c), 1 - p);
  }
  // flag Dec 9 (22943d4df5): their attacks left this turn would finish us and removing this monster stops that. A flipped
  // Man-Eater Bug destroyed the 2300 Blowback Dragon whose attack had already resolved and left 4700 ATK of direct attacks
  // into 4400 LP; destroying The Rock Spirit (1700) instead left 3000. Only on an empty field of ours (no blocker to place).
  // True when the monster is already destroyed by battle this turn (STATUS_BATTLE_DESTROYED).
  const battleDestroyed = c => !!((c?.status ?? 0) & STATUS_BATTLE_DESTROYED);
  // A Trap Card that Special Summons itself as a monster (Trap Monster).
  const trapMonster = c =>
    !!(data(c).type & TYPE_TRAP) &&
    /Special Summon this card (?:in Defense Position )?as an? (?:Normal |Effect )?Monster/i.test(
      e.cards.get(c.code)?.desc || ''
    );
  // Score 60000 for the one monster whose removal keeps us alive when their remaining attacks this turn would otherwise be lethal.
  function lethalSave(c) {
    if (
      e.player !== 1 - p ||
      e.phase < PHASE_BATTLE_START ||
      e.phase >= PHASE_MAIN2 ||
      own.some(x => x.location === L.MZONE && !battleDestroyed(x)) ||
      e.battleProtected?.[p]
    )
      return 0;
    const left = enemy.reduce((sum, x) => sum + remainingBattleDamage(x), 0),
      mine = remainingBattleDamage(c);
    return left >= e.lp[p] && mine > 0 && left - mine < e.lp[p] ? 60000 : 0;
  }
  // A harmful effect forced onto our own cards: keep the most valuable. A flip monster
  // returned to the hand can be set again, so it is the cheapest bounce.
  // Score for which of OUR monsters to give up to a harmful effect (bounce, destroy): the cheapest one scores highest. A flip monster bounced to the hand can be Set again, so it is the cheapest.
  function ownSacrificeScore(c, bounce) {
    const live = own.find(x => same(x, c)) || c,
      reflip = bounce && data(live).type & TYPE_FLIP ? 3000 : 0;
    return HARD_VETO + reflip - targetValue(live);
  }
  // flag Dec 7 (30e268f94c): their face-up monster one of our ready attackers destroys in battle this turn is the last pick
  // for removal: Old Vindictive Magician destroyed a 0 DEF Goblin Attack Force in Defense Position (its own 450 ATK beat it)
  // and left the 2700 Archfiend Soldier. Public information only: a Set monster's DEF is a guess, so it never counts here.
  // True when one of our ready attackers beats this monster of theirs in battle anyway, so removal should go elsewhere.
  function battleFodder(c) {
    c = enemy.find(x => same(x, c)) || c;
    if (
      c.location !== L.MZONE ||
      (c.controller ?? 1 - p) === p ||
      !face(c) ||
      e.player !== p ||
      e.phase !== PHASE_MAIN1 ||
      openingTurn ||
      battleLocked
    )
      return false;
    const guard = power(c);
    return activeAttackers(p).some(
      attacker =>
        !same(attacker, c) &&
        attackAllowed(attacker, false) &&
        !attacker.attack_disabled &&
        !(attacker.attack_count > 0) &&
        atk(attacker) > guard &&
        !battleProof(c, attacker) &&
        !attackBackfires(attacker, c)
    );
  }
  // True when an attack with monster `c` this turn looks safe: we can attack, `c` is no battle hazard or resilient monster, their back row is all known, and some attacker (or a summon) beats their best.
  function safeBattle(c) {
    if (
      e.player !== p ||
      e.phase !== PHASE_MAIN1 ||
      prompt?.to_bp === false ||
      battleLocked ||
      !face(c) ||
      battleHazards.has(name(c)) ||
      resilient(c) ||
      effectThreat(c) >= 2000
    )
      return false;
    // Unknown back row makes a battle plan uncertain; do not assume it is safe.
    if (theirBack.some(x => !face(x))) return false;
    // Under their Patrician of Darkness they pick the target: only an attacker that beats each of their monsters gets there.
    const wall = theyPick(enemy) ? Math.max(...enemy.map(power)) : power(c);
    return (
      activeAttackers(p).some(
        attacker =>
          attackAllowed(attacker, false) &&
          !attacker.attack_disabled &&
          !(attacker.attack_count > 0) &&
          atk(attacker) > wall
      ) ||
      // A monster we can still Normal Summon, with the ATK equips in hand, wins that battle too (deck trace, 2026-11-06).
      (prompt?.summons || []).some(
        monster =>
          effectiveLevel(monster, true) <= 4 && attackAllowed(monster, false) && projectedAttack(monster) > wall
      )
    );
  }
  // The most battle damage the opponent can still deal this turn: each of our blockers is taken by their weakest
  // attacker that beats it, the rest attack directly; a blocker nobody beats stops all direct attacks. extra: the
  // ATK of a monster we would add in Attack Position.
  // Their face-up attackers' damage next turn (attack counts from their last turn ignored); a blocker absorbs the
  // weakest attacker that beats it. extra: the battle stat of a blocker we would add.
  // Battle damage their face-up attackers would deal us on their next turn, with our monsters as blockers; `extra` is a blocker we would add.
  function nextTurnDamage(extra = null) {
    const strikers = enemy
      .filter(
        attacker => face(attacker) && attacker.position & POS_FACEUP_ATTACK && !attackBlocked(attacker, 1 - p, true)
      )
      .map(atk)
      .sort((a, b) => a - b);
    const blockers = [...own.map(power), ...(extra === null ? [] : [extra])].sort((a, b) => b - a);
    for (const blocker of blockers) {
      const index = strikers.findIndex(x => x > blocker);
      if (index < 0) return 0;
      strikers.splice(index, 1);
    }
    return strikers.reduce((sum, x) => sum + battleDamage(x, 1 - p), 0);
  }
  // Battle damage they can still deal us this turn, from attackers that have not attacked: each of our blockers absorbs their weakest attacker that beats it.
  function incomingBattleDamage(extra = null) {
    if (e.battleProtected?.[p]) return 0;
    const strikers = activeAttackers(1 - p)
      .filter(attacker => !attacker.attack_disabled && (!(attacker.attack_count > 0) || same(attacker, e.attackCard)))
      .map(atk)
      .sort((a, b) => a - b);
    const blockers = [
      ...own.map(c => ({ v: power(c), atk: face(c) && !!(c.position & POS_FACEUP_ATTACK) })),
      ...(extra === null ? [] : [{ v: extra, atk: true }])
    ].sort((a, b) => b.v - a.v);
    let damage = 0;
    for (const blocker of blockers) {
      const index = strikers.findIndex(attack => attack > blocker.v);
      if (index < 0) return damage;
      if (blocker.atk) damage += battleDamage(strikers[index] - blocker.v, 1 - p);
      strikers.splice(index, 1);
    }
    return damage + strikers.reduce((sum, x) => sum + battleDamage(x, 1 - p), 0);
  }
  // Lethal battle plan (2026-10-28 replay review): each blocker is taken by the weakest attacker that beats
  // it, and the rest attack directly. extra: ATK of monsters we can still add this turn; removed: blockers
  // taken away first. Returns the damage, or 0 when a blocker cannot be cleared in battle.
  // An attacker that beats a blocker, or ties a face-up Attack Position one: equal ATK destroys both, which still clears
  // the way (behaviour flag 2026-11-22: a Battle Ox into an equal Battle Ox would have opened lethal).
  // True when an attack of ATK `attack` clears monster `target` (strictly stronger, or equal ATK against an Attack Position
  // monster).
  function clears(attack, target) {
    return (
      attack > power(target) ||
      (attack > 0 && attack === power(target) && face(target) && !!(target.position & POS_FACEUP_ATTACK))
    );
  }
  // Damage our remaining attackers can deal this turn if we attack as well as possible: blockers are taken by the weakest
  // attacker that clears them, the rest go direct. extra = ATK of monsters we may still add, removed = their monsters taken
  // away first, spent = our monsters that must not attack. Returns 0 when it is not our Battle Phase window or a blocker survives.
  function planDamage(extra = [], removed = [], spent = []) {
    const window =
      e.phase === PHASE_MAIN1
        ? prompt?.to_bp !== false
        : (e.phase === PHASE_BATTLE_START || e.phase === PHASE_BATTLE_STEP) && !e.attackCard && !e.inDamageStep;
    if (e.player !== p || !window || battleLocked) return 0;
    const blockers = enemy.filter(c => !removed.some(x => same(x, c))).sort((a, b) => power(b) - power(a));
    // v: ATK, f: share of battle damage it deals (Susa Soldier halves it), d: can it still attack directly afterwards.
    // Asura Priest either attacks every monster once each (never directly after that) or makes one ordinary attack,
    // which can go direct once the others cleared the way: both are tried (replay review 2026-11-22).
    const all = activeAttackers(p).filter(
      c => attackAllowed(c, !blockers.length) && !c.attack_disabled && !spent.some(x => same(x, c))
    );
    // Monsters that attack directly over the blockers deal their damage whatever the blockers are (directCapable).
    const over = blockers.length ? all.filter(c => directCapable(c)) : [],
      ready = all.filter(c => !over.includes(c));
    const overDamage = over.reduce(
      (sum, c) =>
        sum +
        Math.floor(battleDamage(atk(c) + feralBonus(c, p)) * (halfDamage(c) ? 0.5 : 1)) *
          Math.max(0, swings(c) - (c.attack_count || 0)),
      0
    );
    if (blockers.length && theyPick(blockers)) return overDamage + patricianSum(ready, blockers, extra);
    const sweep = ready.some(c => attacksAll(c) && !c.attack_count) && blockers.length > 1;
    return (
      overDamage +
      Math.max(battleSum(ready, blockers, extra, false), sweep ? battleSum(ready, blockers, extra, true) : 0)
    );
  }
  // Patrician of Darkness (Discord 2026-11-24): its controller picks the target of each attack. Strongest attacks go
  // first; one that does not clear every monster left is sent at one it does not clear, and one that does takes the
  // monster that costs them the least damage. Direct attacks only once their field is empty.
  // True when their side has a Patrician of Darkness (they choose what our attacks hit).
  function theyPick(side) {
    return side.some(c => enabled(c) && name(c) === 'Patrician of Darkness');
  }
  // planDamage for Patrician of Darkness: strongest attackers first, one that cannot clear every monster left is held back.
  function patricianSum(ready, blockers, extra) {
    const strikers = [
      ...ready.flatMap(c =>
        Array(Math.max(0, swings(c) - (c.attack_count || 0))).fill({
          v: atk(c) + feralBonus(c, p),
          f: halfDamage(c) ? 0.5 : 1
        })
      ),
      ...extra.map(attack => ({ v: attack, f: 1 }))
    ].sort((a, b) => b.v - a.v);
    const left = [...blockers];
    let damage = 0;
    for (const x of strikers) {
      if (!left.length) {
        damage += Math.floor(battleDamage(x.v) * x.f);
        continue;
      }
      if (
        left.some(
          blocker =>
            !clears(x.v, blocker) ||
            (face(blocker) && (resilient(blocker) || ['Newdoria', 'Reflect Bounder'].includes(name(blocker))))
        )
      )
        continue;
      let pick = 0,
        least = Infinity;
      left.forEach((blocker, index) => {
        const cost =
          face(blocker) && blocker.position & POS_FACEUP_ATTACK
            ? Math.floor(battleDamage(x.v - power(blocker)) * x.f)
            : 0;
        if (cost < least) {
          least = cost;
          pick = index;
        }
      });
      damage += least;
      left.splice(pick, 1);
    }
    return damage;
  }
  // planDamage for the normal case. `sweep` tries Asura Priest attacking every monster once; strikers carry v = ATK, f = damage factor and d = can still attack directly.
  function battleSum(ready, blockers, extra, sweep) {
    const strikers = [
      ...ready.flatMap(c => {
        const one = { v: atk(c) + feralBonus(c, p), f: halfDamage(c) ? 0.5 : 1, d: true, again: rampager(c, p) };
        // Once it has attacked, Asura Priest can only go on through the monsters left.
        if (attacksAll(c) && (sweep || c.attack_count)) return blockers.map(() => ({ ...one, d: false }));
        if (attacksAll(c)) return [one];
        return Array(Math.max(0, swings(c) - (c.attack_count || 0)))
          .fill(0)
          .map(() => ({ ...one }));
      }),
      ...extra.map(attack => ({ v: attack, f: 1, d: true }))
    ].sort((a, b) => a.v - b.v);
    const direct = x => (x.d ? x.v * x.f : 0);
    let damage = 0,
      rampaged = false;
    for (const blocker of blockers) {
      if (face(blocker) && (resilient(blocker) || ['Newdoria', 'Reflect Bounder'].includes(name(blocker)))) return 0;
      // The attacker that clears it at the least cost to the direct attacks: the weakest, or one whose damage is halved
      // or that cannot attack directly anyway (players sent Susa Soldier and Asura Priest into the blockers).
      let best = -1;
      for (let j = 0; j < strikers.length; j++)
        if (clears(strikers[j].v, blocker) && (best < 0 || direct(strikers[j]) < direct(strikers[best]))) best = j;
      if (best < 0) return 0;
      if (face(blocker) && blocker.position & POS_FACEUP_ATTACK)
        damage += Math.floor(battleDamage(strikers[best].v - power(blocker)) * strikers[best].f);
      // Stampede / Pack of Tyrants: once per turn the Dinosaur that destroyed it attacks again in a row.
      const used = strikers.splice(best, 1)[0];
      if (used.again && !rampaged) {
        rampaged = true;
        strikers.push({ ...used, again: false });
      }
    }
    return damage + strikers.reduce((sum, x) => sum + (x.d ? Math.floor(battleDamage(x.v) * x.f) : 0), 0);
  }
  // Susa Soldier: "The Battle Damage this card inflicts to your opponent's Life Points is halved."
  // A face-up Attack Position monster that can still attack in this Main Phase 1 is worth its attack too: players paid
  // Tributes and Ritual materials with walls, Set cards and spare hand monsters instead (replay review 2026-11-22: in 194
  // of 606 differing Tribute choices the CPU paid an attack-ready monster and the player did not, e.g. Skilled White
  // Magician released while Big Shield Gardna stayed, or Sonic Bird off the field for Black Illusion Ritual).
  // Value (up to 2000) of the attack a face-up Attack Position monster can still make this Main Phase 1, so it is not wasted as Tribute or material.
  function attackReadyValue(c) {
    if (!c || c.location !== L.MZONE || c.controller !== p || e.player !== p || e.phase !== PHASE_MAIN1 || battleLocked)
      return 0;
    if (
      !face(c) ||
      !(c.position & POS_FACEUP_ATTACK) ||
      c.attack_count ||
      c.attack_disabled ||
      !attackAllowed(c, !enemy.length) ||
      attackBlocked(c, p)
    )
      return 0;
    const attack = Math.max(0, atk(c));
    return enemy.length && !enemy.some(defender => clears(attack, defender)) ? 0 : Math.min(attack, 2000);
  }
  // What a Ritual Spell's material costs (duel.js SELECT_SUM). The Chef deck review, 2026-11-30b (MAGIKYLE): a copy of a Ritual
  // Monster in hand beyond the copies its Ritual Spells in hand can summon is dead weight, the material of choice (Hamburger
  // Recipe paid a Marshmallon and a 7 Colored Fish beside two Crab Turtles and no Turtle Oath); Marshmallon and Spirit Reaper are
  // worth their battle immunity, not their 300 ATK (12 of 66 Rituals paid a Marshmallon, mostly beside 1600+ vanilla monsters).
  // Cost of using card `c` as Ritual material: its usual worth plus its attack value, with spare Ritual Monster copies in hand cheap (100).
  function ritualMaterialCost(c, subject = null) {
    const cardName = name(c),
      base = expendable(c) + attackReadyValue(c);
    if (c.location === L.HAND && (data(c).type & TYPE_RITUAL_MONSTER) === TYPE_RITUAL_MONSTER) {
      const copies = hand.filter(x => name(x) === cardName).length - (cardName === subject ? 1 : 0),
        spells = hand.filter(
          x => (data(x).type & TYPE_RITUAL_SPELL) === TYPE_RITUAL_SPELL && matchesRitual(x, c)
        ).length;
      if (copies > Math.max(1, spells)) return 100;
    }
    // flag Dec 11 (bc10c98d): a face-up battle floater on the field is a blocker that replaces itself (Pyramid Turtle); Revival
    // of Dokurorider paid it and Manju while two Dragon Zombies sat in hand. Sangan and Witch trigger on a Tribute anyway.
    const floater =
      c.location === L.MZONE &&
      face(c) &&
      battleFloaters.has(cardName) &&
      !['Sangan', 'Witch of the Black Forest'].includes(cardName);
    return (
      base +
      ((['Marshmallon', 'Spirit Reaper'].includes(cardName) || floater) && effectsEnabled(p) && !c.is_disabled
        ? 1000
        : 0)
    );
  }
  // True for monsters whose battle damage to the opponent is halved (Susa Soldier).
  function halfDamage(c) {
    return (
      !!c &&
      !c.is_disabled &&
      effectsEnabled(c.controller ?? p) &&
      /Battle Damage this card inflicts to your opponent's Life Points is halved/i.test(e.cards.get(c.code)?.desc || '')
    );
  }
  // Asura Priest: "can attack all monsters your opponent controls once each".
  function attacksAll(c) {
    return (
      !!c &&
      !c.is_disabled &&
      effectsEnabled(c.controller ?? p) &&
      /can attack all monsters your opponent controls once each/i.test(e.cards.get(c.code)?.desc || '')
    );
  }
  // planLethal: true when the planned damage covers the opponent's Life Points.
  const planLethal = (extra = [], removed = []) => planDamage(extra, removed) >= e.lp[1 - p];
  // Attacks a monster makes each Battle Phase. Players won with Hayabusa Knight swinging twice where the CPU counted
  // one attack and summoned something else (replay review 2026-11-18: d0a3dc3f7b74@11, 35b2a28ae2fb@5).
  function swings(c) {
    return (['Hayabusa Knight', 'Mataza the Zapper'].includes(name(c)) &&
      effectsEnabled(c.controller ?? p) &&
      !c.is_disabled) ||
      legacyTwice(c)
      ? 2
      : 1;
  }
  // CPU sees the new relics (Dec 12). Legacy of the Sword: a monster equipped with 2 or more Equip Spells attacks twice each
  // Battle Phase. Stampede and Pack of Tyrants: once per turn a Dinosaur that destroys a monster by battle attacks again in a row.
  // Feral Instinct: Beast, Beast-Warrior and Winged Beast monsters gain 300 ATK during their owner's Battle Phase (live ATK
  // shows it only then, so plans made before it add it).
  function legacyTwice(c) {
    return (
      c?.location === L.MZONE && relic(c.controller ?? p, 'legacy_of_the_sword') && equippedCount(c, TYPE_EQUIP) >= 2
    );
  }
  // Titan's Charge (older relic, missing until Dec 12) does the same for a Level 7 or higher monster.
  function rampager(c, side = c?.controller ?? p) {
    return (
      ((relic(side, 'stampede') || relic(side, 'pack_of_tyrants')) && statRace(c) === 'Dinosaur') ||
      (relic(side, 'titans_charge') && lvl(c) >= 7)
    );
  }
  function feralBonus(c, side = c?.controller ?? p) {
    return relic(side, 'feral_instinct') &&
      !(e.player === side && e.phase >= PHASE_BATTLE_START && e.phase <= PHASE_BATTLE) &&
      ['Beast', 'Beast-Warrior', 'Winged Beast'].includes(statRace(c))
      ? 300
      : 0;
  }
  // The strongest monster we could still Normal Summon without Tributes to join this turn's attack.
  // Attack values of the monster(s) we could Normal Summon for free (Level 4 or lower) this turn, best total first; [] if none.
  function freeSummon() {
    const options = (prompt?.summons || [])
      .filter(x => effectiveLevel(x, true) <= 4 && attackAllowed(x, true) && !attackBlocked(x, p, true))
      .map(x => combos.strikersFor(x) || Array(swings(x)).fill(projectedAttack(x)));
    return options.length
      ? options.sort(
          (x, y) => y.reduce((sum, attack) => sum + attack, 0) - x.reduce((sum, attack) => sum + attack, 0)
        )[0]
      : [];
  }
  // Their cards that removal card `removalName` could legally and usefully take, per its text (face-up only, Set only, the attacker, summoned this turn, ATK limits, lowest/highest stat ties).
  function candidates(removalName, source = null) {
    source ??= [...hand, ...back, ...own].find(x => name(x) === removalName) || null;
    let list = enemy.filter(c => !reservedForRemoval(c));
    if (
      ['Fissure', 'Smashing Ground', 'Ring of Destruction', 'Dark Core', 'Trap Hole', 'Bottomless Trap Hole'].includes(
        removalName
      )
    )
      list = list.filter(face);
    if (removalName === 'Nobleman of Crossout' || removalName === 'Acid Trap Hole') list = list.filter(c => !face(c));
    // Post-errata Ring (2026-11-04): only an opponent's face-up monster whose ATK is at most their LP, and we take the damage too.
    if (removalName === 'Ring of Destruction') list = list.filter(c => atk(c) <= e.lp[1 - p] && atk(c) < e.lp[p]);
    if (removalName === 'Sakuretsu Armor') list = list.filter(c => same(c, e.attackCard));
    if (removalName === 'Shield Crush') list = list.filter(c => c.position & POS_DEFENSE);
    if (removalName === 'Mirror Force') list = list.filter(c => c.position & POS_FACEUP_ATTACK);
    if (removalName === 'Widespread Ruin') list = list.filter(c => c.position & POS_FACEUP_ATTACK);
    if (removalName === 'Trap Hole' || removalName === 'Bottomless Trap Hole') {
      const summoned = e.lastSummoned || [];
      if (summoned.length) list = list.filter(c => summoned.some(x => same(x, c)));
      list = list.filter(c => atk(c) >= (removalName === 'Trap Hole' ? 1000 : 1500));
    }
    if (['Fissure', 'Smashing Ground', 'Widespread Ruin'].includes(removalName) && list.length) {
      const stat = c => (removalName === 'Smashing Ground' ? def(c) : atk(c));
      const extreme = (removalName === 'Fissure' ? Math.min : Math.max)(...list.map(stat));
      list = list.filter(c => stat(c) === extreme);
    }
    if (isRemoval(removalName) || wipes.has(removalName))
      list = list.filter(c => removalAffects(source, c, removalName));
    return list;
  }
  // Damage a monster we control deals us in each of our Standby Phases (Lava Golem), 0 for any other.
  function upkeepDamage(x) {
    const match = enabled(x) && /during your Standby Phase:? take (\d+) damage/i.exec(e.cards.get(x.code)?.desc || '');
    return match ? Number(match[1]) : 0;
  }
  // True when this removal (n, aimed at `targets`) is needed right now: it stops lethal damage this turn or opens our own lethal.
  function emergency(removalName, targets) {
    if (removalName === 'Ring of Destruction' && targets.some(c => atk(c) === e.lp[1 - p])) return true;
    const attacker = enemy.find(x => same(x, e.attackCard)),
      defender = own.find(x => same(x, e.attackTarget));
    // Once the attack's target has left the field (destroyed in that battle: Newdoria's trigger), the battle is over and this
    // attacker deals no more damage now (flag b394b63c, 2026-11-26).
    if (
      attacker?.controller === 1 - p &&
      targets.some(c => same(c, attacker)) &&
      !e.battleProtected?.[p] &&
      !(e.attackTarget && !defender)
    ) {
      const damage = battleDamage(
        defender
          ? defender.position & POS_FACEUP_ATTACK
            ? Math.max(0, atk(attacker) - atk(defender))
            : 0
          : atk(attacker),
        1 - p
      );
      if (damage >= e.lp[p]) return true;
    }
    // Removal opens lethal when the remaining blockers fall in battle, counting a free Normal Summon.
    // A face-down back row could still stop the attack, so only claim it against a known back row.
    if (
      !theirBack.some(x => !face(x)) &&
      !['Dark Hole', 'Torrential Tribute', 'Burst Stream of Destruction'].includes(removalName) &&
      planLethal(freeSummon(), targets)
    )
      return true;
    return (
      !attacker &&
      !own.length &&
      activeAttackers(1 - p).reduce((sum, c) => sum + atk(c), 0) >= e.lp[p] &&
      targets.some(c => face(c) && c.position & POS_FACEUP_ATTACK)
    );
  }
  // Extra price of using removal card `c` beyond its card: discards, Tributes, Life Points paid (Infinity when it cannot be paid).
  function resourceCost(c) {
    const cardName = name(c);
    let cost = 0;
    if (['Raigeki Break', 'Tribute to the Doomed', 'Dark Core'].includes(cardName)) {
      const discards = hand.filter(
        x => !same(x, c) && (necross ? !necrossCard(x) : !/Forbidden One|Exodia/.test(name(x)))
      );
      if (!discards.length) return Infinity;
      // Necross: a piece paid as the discard is a cost we want (Gozaburo deck, 2026-11-23).
      cost +=
        necross && discards.some(x => exodiaPieces.has(x.code))
          ? 200
          : 700 + Math.min(...discards.map(x => expendable(x))) * 0.25;
    }
    if (cardName === 'Offerings to the Doomed') cost += 1200;
    if (cardName === 'Exiled Force') cost += 700;
    if (cardName === 'Two-Pronged Attack') {
      if (own.length < 2) return Infinity;
      cost += own
        .map(targetValue)
        .sort((a, b) => a - b)
        .slice(0, 2)
        .reduce((a, b) => a + b, 0);
    }
    if (cardName === 'Ring of Destruction') cost += 400;
    const payment = /pay ([\d,]+) (?:LP|Life Points)/i.exec(e.cards.get(c.code)?.desc || '');
    if (payment) {
      const lifePoints = Number(payment[1].replaceAll(',', ''));
      if (lifePoints >= e.lp[p]) return Infinity;
      cost += lifePoints * (e.lp[p] < 3000 ? 1 : 0.4);
    }
    return cost;
  }
  // Spell/Trap removal that only reaches the back row.
  const backRemoval = new Set([
    'Heavy Storm',
    "Harpie's Feather Duster",
    'Mystical Space Typhoon',
    'Dust Tornado',
    'Breaker the Magical Warrior',
    'De-Spell',
    'Remove Trap'
  ]);
  // Destroying Toon World destroys its controller's Toon monsters too (all-decks review, 2026-11-19: Heavy Storm was held
  // against Toon World, Mirror Wall and Mirror Force while Blue-Eyes Toon Dragon beat us).
  // Equip Spells that take their monster with them when they leave the field (Big Bang Shot banishes it, Amplifier destroys
  // its Jinzo). Destroyed in answer to their activation they only miss a buff; once on their monster, they take it along.
  // Discord 2026-11-25: Mystical Space Typhoon was chained to Big Bang Shot instead of waiting for it to be equipped.
  const equipTakesHolder = new Set(['Big Bang Shot', 'Amplifier']);
  // Worth of an Equip Spell that takes its monster with it: its holder's worth when theirs, 0 when ours, null when no holder yet.
  function holderEquipValue(c) {
    const link = (e.activeChain || []).find(
      entry =>
        !entry.inactive &&
        entry.player === c.controller &&
        entry.code === c.code &&
        entry.location === L.SZONE &&
        entry.sequence === c.sequence
    );
    // Still resolving: worth little unless it is aimed at our monster (then it is a trap for that monster).
    if (link)
      return (link.targets || []).some(target => target.controller === p && target.location === L.MZONE) ? null : 100;
    const holder = c.equipCard || c.equip_card,
      live = holder && q(holder.controller ?? 1 - p, L.MZONE).find(x => same(x, holder));
    return live ? (live.controller === p ? 0 : 1500 + targetValue(live)) : null;
  }
  // flag Dec 7 (41517e2f0b): damage a face-up card deals its controller's opponent when it is sent to the GY (Black Pendant).
  function leaveBurn(c) {
    const match = /sent (?:from the field )?to the (?:GY|Graveyard)[^.]*?inflict (\d+) damage to your opponent/i.exec(
      e.cards.get(c.code)?.desc || ''
    );
    return match ? burnDamage(Number(match[1])) : 0;
  }
  // Worth of a Spell/Trap card as a removal target: dead cards cost little, locks and engine cards a lot, unknown Set cards 900.
  function backValue(c) {
    c = [...back, ...theirBack].find(x => same(x, c)) || c; // A lock card whose monster has left holds nothing, it only takes up a zone (behaviour flag becd514f, 2026-11-22).
    // flag Dec 10 (c4ef44d7): only one Field Spell can be face-up (Master Rule 1/2), so the Field Spell in our hand destroys
    // theirs when we activate it this turn. Mystical Space Typhoon went on Jurassic World before The Sanctuary in the Sky.
    if (
      face(c) &&
      c.controller !== p &&
      data(c).type & TYPE_FIELD &&
      e.player === p &&
      !spellNegated &&
      hand.some(x => (data(x).type & TYPE_FIELD_SPELL) === TYPE_FIELD_SPELL)
    )
      return 100;
    // flag Dec 7 (3ad8fd6c4f): a face-up Call of the Haunted (or Limit Reverse) that revived nothing is a dead card: Breaker
    // destroyed it instead of one of the two Set cards, and the Set Magic Cylinder finished the CPU.
    if (face(c) && ['Call of the Haunted', 'Limit Reverse'].includes(name(c)) && e.queriedTargets?.(c)?.length === 0)
      return 50;
    // flag Dec 7 (3bb0bea125): Butterfly Dagger - Elma goes back to their hand when destroyed: Mystical Space Typhoon on it only
    // cost them 300 ATK for a turn.
    if (face(c) && !c.is_disabled && name(c) === 'Butterfly Dagger - Elma') return 150;
    if (known(c) && face(c) && !c.is_disabled && equipTakesHolder.has(name(c))) {
      const value = holderEquipValue(c);
      if (value !== null) return value;
    }
    if (
      known(c) &&
      face(c) &&
      ['Spellbinding Circle', 'Shadow Spell', 'Nightmare Wheel', 'Fiendish Chain'].includes(name(c)) &&
      ![...(e.attackLocks || new Map()).values()].some(lockCard => same(lockCard, c))
    )
      return 100;
    // Pyramid of Light destroys and banishes its controller's Andro Sphinx and Sphinx Teleia when it leaves, like Toon
    // World (Anubis deck review, 2026-11-30).
    if (known(c) && face(c) && !c.is_disabled && name(c) === 'Pyramid of Light')
      return (
        1500 +
        q(c.controller ?? 1 - p, L.MZONE)
          .filter(x => face(x) && (name(x) === 'Andro Sphinx' || name(x) === 'Sphinx Teleia'))
          .reduce((sum, x) => sum + targetValue(x), 0)
      );
    if (known(c) && name(c) === 'Toon World')
      return (
        1500 +
        q(c.controller ?? 1 - p, L.MZONE)
          .filter(x => face(x) && /Toon/.test(name(x)))
          .reduce((sum, x) => sum + targetValue(x), 0)
      );
    return known(c)
      ? lockValue(c) || (LOCK.includes(name(c)) ? 1500 : 0)
        ? Math.max(lockValue(c), 1500)
        : engineThreats.has(name(c))
          ? 3200
          : data(c).type & (TYPE_CONTINUOUS | TYPE_FIELD | TYPE_EQUIP)
            ? 1500
            : 400
      : 900;
  }
  // Snipe Hunter's legal, worthwhile targets: the opponent's cards it can destroy, never our own.
  function snipeTargets(source) {
    // Skip a visible monster one of our remaining attackers already destroys in battle: save the discard.
    const attackers = remainingAttackers().filter(attacker => !same(attacker, source) || !(attacker.attack_count > 0));
    const beaten = monster =>
      face(monster) &&
      attackers.some(
        attacker => attackAllowed(attacker, false) && atk(attacker) > power(monster) && !battleProof(monster, attacker)
      );
    return [
      ...enemy.filter(x => removalAffects(source, x, 'Snipe Hunter', { destroy: true, targeting: true }) && !beaten(x)),
      ...theirBack
    ].filter(x => !reservedForRemoval(x));
  }
  const snipeValue = x => (x.location === L.MZONE ? targetValue(x) : backValue(x));
  // A target's worth to Snipe Hunter: a monster also opens the direct damage its removal frees. flag Dec 1 (391bf92680): a Set
  // monster whose DEF we only guess at (900) was all that stood between five attackers and lethal; the guess already counted
  // the lethal, so the removal looked worth 1,100 damage and Royal Decree was shot instead. Removing it makes lethal certain.
  // flag Dec 1 (44e1a542fb): their Spell/Trap removal that can reach no card of ours but this negator costs us nothing to let
  // resolve: the negator leaves the field either way (Giant Trunade even hands it back, Heavy Storm also takes their own back
  // row), so negating it only pays the negator's cost. Solemn Judgment paid half the CPU's LP against Harpie's Feather Duster.
  // flag Dec 7 (0f6a16b433): Dark Magic Attack too (Magic Jammer, our only Spell/Trap, negated it for a discard).
  const backOnlyRemoval = new Set([
    'Mystical Space Typhoon',
    'Dust Tornado',
    'Twister',
    'Remove Trap',
    'De-Spell',
    'Night Beam',
    'Heavy Storm',
    "Harpie's Feather Duster",
    'Giant Trunade',
    'Dark Magic Attack'
  ]);
  // True when the opponent's removal on the chain would only take the negator `c` (so negating it costs us for nothing).
  function removesOnlyNegator(c) {
    const link = (e.activeChain || []).filter(x => !x.inactive).at(-1);
    if (!link || link.player !== 1 - p || !backOnlyRemoval.has(e.name(link.code))) return false;
    const targets = link.targets || [];
    if (targets.length) return targets.every(x => same(x, c));
    // Unknown targets of a targeted removal are never assumed to be the negator (test_magic_jammer); only the mass removals
    // (Heavy Storm, Harpie's Feather Duster, Giant Trunade) are judged by our whole back row.
    return (
      ['Heavy Storm', "Harpie's Feather Duster", 'Giant Trunade', 'Dark Magic Attack'].includes(e.name(link.code)) &&
      !back.some(x => !same(x, c))
    );
  }
  // A target's worth to Snipe Hunter: its own value plus the extra damage its removal opens.
  function snipeWorth(target, extra = [], base = planDamage(extra)) {
    if (target.location !== L.MZONE) return backValue(target);
    const open = planDamage(extra, [target]);
    return (
      targetValue(target) +
      Math.max(0, open - base) +
      (!face(target) && !e.knownFieldCard?.(p, target) && open >= e.lp[1 - p] ? 3000 : 0)
    );
  }
  // Snipe Hunter's expected gain (2 in 3 rolls) and the cheapest discard, or null. A monster target also opens the
  // direct damage its removal frees (replay review 2026-11-18: players sniped a lone Set wall, then attacked directly).
  // extra: ATK of a Snipe Hunter still in the hand (cpu-combos snipeLine), so the line and the activation agree.
  function snipeNet(source, extra = []) {
    // Juragedo is only discarded when it is all we hold and the target is a real threat (user, 2026-11-06).
    const spare = hand.filter(x => !keptPieces.has(x.code) && !same(x, source)),
      discard = spare.some(x => name(x) !== 'Juragedo') ? spare.filter(x => name(x) !== 'Juragedo') : spare;
    const targets = snipeTargets(source);
    if (!discard.length || !targets.length) return null;
    const base = planDamage(extra),
      value = target => snipeWorth(target, extra, base);
    // With Snipe Hunter still in the hand, a Level 5+ monster may become summonable once it is out: never count it as cheap.
    const loss = x =>
      extra.length && data(x).type & TYPE_MONSTER && effectiveLevel(x, true) > 4
        ? Math.max(handLoss(x), 2000)
        : handLoss(x);
    const best = Math.max(...targets.map(snipeValue)),
      cost = Math.min(...discard.map(loss));
    return {
      best,
      cost,
      gain: (Math.max(...targets.map(value)) * 2) / 3,
      juragedo: discard.every(x => name(x) === 'Juragedo')
    };
  }
  // Vampire Genesis: the discard duel.js will pay (cheapest eligible Zombie) and the best GY Zombie it can then revive.
  // zombie(x): RACE_ZOMBIE bit (0x10) is set.
  const zombie = x => {
    try {
      return (BigInt(x.race ?? data(x).race ?? 0) & 0x10n) !== 0n;
    } catch {
      return false;
    }
  };
  // Vampire Genesis: the discard we will pay and the best Graveyard Zombie of lower Level it can bring back, or null.
  function genesisPair() {
    const graveZombies = grave.filter(x => data(x).type & TYPE_MONSTER && zombie(x) && specialOk(x));
    const discards = hand
      .filter(
        x =>
          data(x).type & TYPE_MONSTER &&
          zombie(x) &&
          graveZombies.some(target => lvl(target) >= 1 && lvl(target) < lvl(x))
      )
      .sort((a, b) => handLoss(a) - handLoss(b));
    if (!discards.length) return null;
    const discard = discards[0],
      targets = graveZombies
        .filter(target => lvl(target) >= 1 && lvl(target) < lvl(discard))
        .sort((a, b) => projectedAttack(b) - projectedAttack(a));
    return targets.length ? { discard, target: targets[0] } : null;
  }
  // Ultra Evolution Pill's Tribute: Sinister Serpent returns to the hand, anything else is a real loss.
  const pillTributeCost = x => (name(x) === 'Sinister Serpent' ? 0 : targetValue(x));
  // Live race bits: a Trap Monster such as Embodiment of Apophis is a Reptile only on the field.
  const raceBit = (x, bit) => {
    try {
      return (BigInt(x.race ?? data(x).race ?? 0) & BigInt(bit)) !== 0n;
    } catch {
      return false;
    }
  };
  // reptile / dinosaur: RACE_REPTILE and RACE_DINOSAUR tests on the live race bits.
  const reptile = x => raceBit(x, RACE_REPTILE),
    dinosaur = x => raceBit(x, RACE_DINOSAUR);
  // True when Breaker the Magical Warrior should keep its Spell Counter (ATK stays) because the extra 300 ATK is what lets it
  // and an ally clear their walls this turn.
  function preserveBreakerCounter(c, targets) {
    if (e.player !== p || e.phase !== PHASE_MAIN1 || prompt?.to_bp === false || battleLocked) return false;
    const breaker = own.find(x => same(x, c));
    if (
      !breaker ||
      !face(breaker) ||
      !(breaker.position & POS_FACEUP_ATTACK) ||
      breaker.attack_disabled ||
      breaker.attack_count > 0
    )
      return false;
    // Clear an actual battle lock first; the larger ATK is useless behind it.
    if (attackBlocked(breaker, p) || targets.some(x => lockValue(x) >= 3000 || (face(x) && engineThreats.has(name(x)))))
      return false;
    const before = atk(breaker),
      after = before - 300;
    const walls = enemy.filter(
      monster =>
        face(monster) &&
        !reservedForRemoval(monster) &&
        !battleHazards.has(name(monster)) &&
        power(monster) < before &&
        power(monster) >= after
    );
    if (!walls.length) return false;
    // Assign other available attackers once each; one ally cannot clear two walls.
    const allies = activeAttackers(p)
      .filter(
        ally => !same(ally, breaker) && !ally.attack_disabled && !(ally.attack_count > 0) && attackAllowed(ally, false)
      )
      .sort((a, b) => atk(a) - atk(b));
    for (const wall of walls.sort((a, b) => power(b) - power(a))) {
      const index = allies.findIndex(
        ally => atk(ally) > power(wall) && !(name(ally) === 'Panther Warrior' && own.length < 3)
      );
      if (index < 0) return true;
      allies.splice(index, 1);
    }
    return false;
  }
  // TF3 explicitly targets its own Mirage at selected timings. Here we use
  // our engine's confirmed discard trigger, not PSP phase numbers or hidden labels.
  // A resolving continuous effect needs its source to remain on the field.
  // Mirage of Nightmare: 6000 when it is on our chain in their Standby Phase with cards in hand, so it should be kept safe from our own removal.
  function mirageEscapeValue(c) {
    const live = back.find(x => same(x, c));
    if (
      !live ||
      name(live) !== 'Mirage of Nightmare' ||
      !face(live) ||
      live.is_disabled ||
      e.player !== p ||
      e.phase !== PHASE_STANDBY ||
      !hand.length ||
      reservedForRemoval(live)
    )
      return 0;
    return (e.activeChain || []).some(
      link =>
        !link.inactive &&
        link.player === p &&
        link.code === live.code &&
        link.location === L.SZONE &&
        link.sequence === live.sequence
    )
      ? 6000
      : 0;
  }
  // Worth of our own back-row card as a thing to remove for our benefit (a lock that blocks us, or a Mirage that is escaping).
  function friendlyRemovalValue(c) {
    return Math.max(lockValue(c), mirageEscapeValue(c));
  }
  // What Heavy Storm costs us per own back-row card: our Snatch Steal hands the stolen monster back.
  function ownBackLoss(x) {
    if (face(x) && name(x) === 'Snatch Steal') {
      const stolen = own.find(
        monster =>
          same(x.equipCard || x.equip_card, monster) || (monster.equip_cards || []).some(equip => same(equip, x))
      );
      return 1500 + 2 * (stolen ? targetValue(stolen) : 1000);
    }
    if (face(x) && name(x) === 'Swords of Revealing Light') return 2500;
    return backValue(x);
  }
  // True when clearing their Set back row with this Spell (Heavy Storm, Feather Duster, MST, Dust Tornado) in Main Phase 1 turns our attack into lethal.
  function lethalClear(c) {
    const cardName = name(c),
      all = cardName === 'Heavy Storm' || cardName === "Harpie's Feather Duster";
    if (
      (!all && cardName !== 'Mystical Space Typhoon' && cardName !== 'Dust Tornado') ||
      e.player !== p ||
      e.phase !== PHASE_MAIN1 ||
      (e.activeChain || []).length
    )
      return false;
    const hidden = theirBack.filter(x => !face(x) && x.sequence < 5);
    if (
      !hidden.length ||
      (!all && hidden.length > 1) ||
      (cardName === 'Heavy Storm' && back.some(x => !same(x, c) && x.sequence < 5 && ownBackLoss(x) >= 1500))
    )
      return false;
    return planLethal(freeSummon());
  }
  // Score for Spell/Trap removal that hits the back row (Heavy Storm, Harpie's Feather Duster, MST, Dust Tornado, Breaker, De-Spell, Remove Trap).
  // -1 = do not use; 98 to 125 = use, higher first.
  function backScore(c) {
    // A card its own protection keeps on the field is no target: with nothing else to hit, the card is kept (flag ee24a4d9).
    const cardName = name(c);
    let targets = [...theirBack, ...back.filter(x => friendlyRemovalValue(x) >= 4000)].filter(
      x => !reservedForRemoval(x) && !effectShielded(x)
    );
    if (cardName === 'De-Spell') targets = targets.filter(x => face(x) && data(x).type & TYPE_SPELL);
    if (cardName === 'Remove Trap') targets = targets.filter(x => face(x) && data(x).type & TYPE_TRAP);
    if (!targets.length) return -1;
    // Their Set back-row is all that stands between this turn's attacks and lethal: clear it first. Players do this
    // before swinging; the CPU attacked into it (replay review 2026-11-10).
    if (lethalClear(c)) return 125;
    // Resolve other monster removal first, then reconsider Breaker's counter.
    if (cardName === 'Breaker the Magical Warrior' && preserveBreakerCounter(c, targets)) return -1;
    const cost = resourceCost(c);
    if (!Number.isFinite(cost)) return -1;
    const best = Math.max(...targets.map(x => (x.controller === p ? friendlyRemovalValue(x) : backValue(x))));
    if (cardName === 'Heavy Storm' || cardName === "Harpie's Feather Duster") {
      targets = targets.filter(x => x.controller !== p || (cardName === 'Heavy Storm' && lockValue(x) >= 4000));
      const loss =
        cardName === 'Heavy Storm'
          ? back
              .filter(x => !same(x, c) && lockValue(x) < 4000 && !effectShielded(x))
              .reduce((sum, x) => sum + ownBackLoss(x), 0)
          : 0;
      const gain = targets.reduce((sum, x) => sum + backValue(x), 0) - loss;
      // Two or more of their cards for none of ours is a free trade too (deck trace, 2026-11-06).
      const free =
        cardName === 'Heavy Storm' &&
        loss === 0 &&
        targets.filter(x => x.controller !== p).length >= 2 &&
        !back.some(x => !same(x, c) && x.sequence < 5);
      // flag Dec 7 (5c48e0df11): Harpie's Feather Duster never touches our cards, so two of their Set cards (900 each, under
      // the 2300 bar) are a free +1. It leads, before the Spells their Set cards could answer (Snatch Steal went first).
      if (cardName === "Harpie's Feather Duster" && targets.filter(x => x.controller !== p).length >= 2 && gain >= 1600)
        return 115;
      return (gain >= 2300 && (targets.length >= 2 || lockUp || targets.some(x => lockValue(x) >= 4000))) ||
        (free && gain >= 1600)
        ? 110
        : -1;
    }
    // MST is a cheap one-for-one answer: an unknown set card is worth clearing.
    // Keep the stricter threshold for discard removal and other expensive answers.
    // Breaker's counter is free too: it was Normal Summoned for a Set card, then kept its counter (900 < 1400) and
    // stood in Attack Position for nothing (flag 17613ea1, 2026-11-24).
    const threshold =
      cardName === 'Mystical Space Typhoon' ||
      cardName === 'Breaker the Magical Warrior' ||
      (cardName === 'Dust Tornado' && e.cpuReviewRules?.dustTornado !== false)
        ? 850
        : 1400;
    if (best < threshold + cost) return -1;
    const offered = [...(prompt?.activates || []), ...(prompt?.chains || []), ...(prompt?.selects || [])];
    if (
      cardName === 'Raigeki Break' &&
      offered.some(
        x => ['Mystical Space Typhoon', 'Dust Tornado', 'De-Spell', 'Remove Trap'].includes(name(x)) && backScore(x) > 0
      )
    )
      return -1;
    return 98 + Math.min(15, best / 400);
  }
  // True when our face-up Exiled Force would be destroyed in battle next turn with no ally able to answer the attacker.
  function exiledForceAtRisk() {
    if (e.player !== p || e.phase >= PHASE_MAIN2) return false;
    return own.some(c => {
      if (name(c) !== 'Exiled Force' || !face(c) || c.is_disabled) return false;
      const battleValue = c.position & POS_FACEUP_ATTACK ? atk(c) : def(c),
        text = e.cards.get(c.code)?.desc || '';
      if (effectsEnabled(p) && /cannot be destroyed (?:by|as a result of) battle/i.test(text)) return false;
      const threats = enemy.filter(
        attacker =>
          face(attacker) &&
          attacker.position & POS_FACEUP_ATTACK &&
          atk(attacker) > battleValue &&
          !attackBlocked(attacker, 1 - p, true)
      );
      return threats.some(
        threat =>
          !own.some(
            ally =>
              !same(ally, c) &&
              face(ally) &&
              ally.position & POS_FACEUP_ATTACK &&
              !ally.attack_disabled &&
              !(ally.attack_count > 0) &&
              attackAllowed(ally, false) &&
              atk(ally) > atk(threat)
          )
      );
    });
  }
  // Score for removal cards aimed at monsters (destroy, banish, bounce, board wipes): -1 = do not use, 95 to 145 = use,
  // higher first. Compares the best target's value against a threshold that grows with the card's own cost and with whether
  // it is our last answer. Wipes (Raigeki, Dark Hole, Torrential Tribute, Mirror Force ...) are judged on net value.
  function removalScore(c) {
    const cardName = name(c),
      targets = candidates(cardName, c);
    if (!targets.length) return -1;
    if (cardName === 'Thousand Knives' && !own.some(x => face(x) && name(x) === 'Dark Magician')) return -1;
    if (cardName === 'Burst Stream of Destruction' && !own.some(x => face(x) && name(x) === 'Blue-Eyes White Dragon'))
      return -1;
    const doomedExiled = cardName === 'Exiled Force' && exiledForceAtRisk();
    const resource = resourceCost(c);
    if (!Number.isFinite(resource)) return -1;
    // Its 700-point body cost is largely sunk when an opposing attacker will destroy it next turn.
    const cost = Math.max(0, resource - (doomedExiled ? 700 : 0));
    // If a legal board wipe is already worth spending, do not start that same
    // chain with Trap Hole and then spend both on the summoned monster.
    if (['Trap Hole', 'Bottomless Trap Hole'].includes(cardName)) {
      const offered = prompt?.selects || [];
      if (offered.some(x => name(x) === 'Torrential Tribute' && removalScore(x) >= 0)) return -1;
    }
    // Preserve narrow removal when an offered, worthwhile wipe already covers its targets and more. Against a
    // lone monster the narrow card does the same job, so the wipe is kept instead (flag 2026-10-29: Raigeki on
    // one face-up monster while holding Fissure).
    if (
      !wipes.has(cardName) &&
      e.player === p &&
      !(e.activeChain || []).length &&
      (prompt?.activates || []).some(
        x =>
          ['Dark Hole', 'Raigeki', 'Burst Stream of Destruction'].includes(name(x)) &&
          candidates(name(x), x).length >= 2 &&
          targets.every(target => candidates(name(x), x).some(candidate => same(candidate, target))) &&
          removalScore(x) >= 0
      )
    )
      return -1;
    if (
      wipes.has(cardName) &&
      targets.length === 1 &&
      e.player === p &&
      !(e.activeChain || []).length &&
      (prompt?.activates || []).some(
        x =>
          !same(x, c) &&
          isRemoval(name(x)) &&
          !wipes.has(name(x)) &&
          candidates(name(x), x).some(candidate => same(candidate, targets[0])) &&
          removalScore(x) >= 0
      )
    )
      return -1;
    const urgent = wipes.has(cardName) ? emergency(cardName, targets) : targets.some(x => emergency(cardName, [x]));
    if (urgent) return 145;
    const answers = [...hand, ...back].filter(x => resourceRemoval.has(name(x)) || wipes.has(name(x)));
    const lastAnswer = answers.length <= 1 && !doomedExiled ? 450 : 0;
    const valued = targets
      .map(x => ({ c: x, value: targetValue(x) - (safeBattle(x) ? 2300 : 0) }))
      .sort((a, b) => b.value - a.value);
    if (wipes.has(cardName)) {
      // A monster of ours that burns us every Standby Phase (Lava Golem) is a gain to lose, not a loss: Dark Hole
      // stayed at -1 with Lava Golem and 2 Stealth Birds burning us 3000 a turn at 3300 LP (Fairy deck trace, 2026-11-21).
      // Our face-up Sacred Phoenix of Nephthys destroyed by the wipe comes back next Standby Phase and destroys every Spell/Trap:
      // a gain while they have Spells/Traps out (Cats deck review, 2026-12-08: Torrential Tribute and Dark Hole counted it as a 2400 loss).
      const phoenixRises = x =>
        name(x) === 'Sacred Phoenix of Nephthys' && face(x) && !x.is_disabled && effectsEnabled(p);
      const ownLoss = ['Dark Hole', 'Torrential Tribute'].includes(cardName)
        ? own.reduce(
            (sum, x) =>
              sum +
              (upkeepDamage(x)
                ? -2 * upkeepDamage(x)
                : phoenixRises(x)
                  ? 400 - 500 * theirBack.length
                  : targetValue(x)),
            0
          )
        : 0;
      const upkeep = ['Dark Hole', 'Torrential Tribute'].includes(cardName)
        ? own.reduce((sum, x) => sum + upkeepDamage(x), 0)
        : 0;
      if (upkeep && upkeep * 2 >= e.lp[p]) return 140;
      // Before the Battle Phase, a wipe of their monsters that lets our attacks deal 1000+ more damage than attacking into
      // them is spent now: the monsters our attackers would beat count in full (the wipe takes their place in battle), and
      // the damage it opens counts too (flag a6206a7d, 2026-11-27: XZ-Tank Cannon and Shining Angel attacked into 4 monsters,
      // then Raigeki was cast in Main Phase 2; cast first, it opened 3800 direct damage). Without attackers nothing opens.
      // A lone monster keeps the rule above: one weak monster our attacker beats anyway is not worth the wipe.
      const opened =
        e.player === p &&
        e.phase === PHASE_MAIN1 &&
        prompt?.to_bp &&
        !(e.activeChain || []).length &&
        targets.length >= 2 &&
        ['Raigeki', 'Dark Hole'].includes(cardName)
          ? Math.max(
              0,
              planDamage(freeSummon(), targets, cardName === 'Dark Hole' ? own : []) - planDamage(freeSummon())
            )
          : 0;
      const pool = opened >= 1000 ? targets.map(x => ({ c: x, value: targetValue(x) })) : valued;
      // flag Dec 9 (fc57eb9ee3): Seiyaryu was Tribute Set (2 monsters) and Dark Hole then destroyed it: three cards of ours for
      // their three. A wipe in our own turn never takes the monster our Normal Summon / Set just put down (the wipe goes first,
      // see duel.js), unless it opens lethal.
      if (cardName === 'Dark Hole' && e.player === p && !(e.activeChain || []).length) {
        const fresh = e.normalSummoned?.[p];
        if (
          fresh?.turn === e.turn &&
          own.some(x => x.location === L.MZONE && x.sequence === fresh.sequence && x.code === fresh.code) &&
          opened < e.lp[1 - p]
        )
          return -1;
      }
      const useful = pool.filter(x => x.value >= 1400).length + (opened >= 1400 ? 1 : 0);
      const net = pool.reduce((sum, x) => sum + Math.max(0, x.value), 0) - ownLoss + (opened >= 1000 ? opened : 0);
      // Raigeki (or Dark Hole with nothing of ours to lose) on their only monster in our Main Phase 1, when that opens
      // 1000+ direct damage: players spend it like a Fissure (replay review 2026-11-18: 30 such turns, ~1600 more damage;
      // 83c83eaa240c@5 Raigeki on Summoned Skull, then Master Kyonshee hit for 1750; the CPU Set a monster instead).
      // Same bar as a single destroy against a lone monster; a monster we already beat in battle stays below it.
      if (
        e.player === p &&
        e.phase === PHASE_MAIN1 &&
        prompt?.to_bp &&
        !(e.activeChain || []).length &&
        enemy.length === 1 &&
        valued.length === 1 &&
        !ownLoss &&
        ['Raigeki', 'Dark Hole'].includes(cardName) &&
        valued[0].value >= 1200 + cost &&
        planDamage(freeSummon(), targets) >= 1000
      )
        return 104;
      // Total ATK counts, not only the number of monsters (Discord 2026-11-24, user's call): Mirror Force was held against
      // a lone 6000 ATK attacker although the wipe opened our lethal, then spent next turn on 2 monsters. In their attack, a
      // big attacker, a hit that costs us a monster or much of our LP, or a wipe that leaves them open to our lethal is
      // worth it; a weak lone attacker, or one that our defender destroys in battle anyway, still is not.
      let pressure = false;
      const attacker = e.player !== p && e.attackCard && targets.find(x => same(x, e.attackCard));
      const defender = attacker && e.attackTarget && own.find(x => same(x, e.attackTarget)),
        hit = attacker ? combatPower(attacker, defender) : 0;
      if (attacker && !(defender && face(defender) && defender.position & POS_FACEUP_ATTACK && atk(defender) > hit)) {
        const lost =
          !!defender &&
          !resilient(defender, attacker) &&
          (defender.position & POS_FACEUP_ATTACK ? hit >= atk(defender) : hit > def(defender));
        const taken = e.battleProtected?.[p]
          ? 0
          : battleDamage(
              defender
                ? defender.position & POS_FACEUP_ATTACK
                  ? Math.max(0, hit - atk(defender))
                  : pierce(attacker, 1 - p)
                    ? Math.max(0, hit - def(defender))
                    : 0
                : hit,
              1 - p
            );
        const stake = taken + (lost ? targetValue(defender) : 0);
        const strongest = Math.max(0, ...targets.map(x => (face(x) ? atk(x) : 0)));
        const ours = ['Dark Hole', 'Torrential Tribute'].includes(cardName)
          ? []
          : own
              .filter(x => face(x) && atk(x) > 0 && !attackBlocked(x, p, true))
              .flatMap(x => Array(swings(x)).fill(atk(x)));
        const left = enemy.filter(x => !targets.some(target => same(target, x))).sort((a, b) => power(b) - power(a));
        const opensLethal =
          ours.length > 0 &&
          battleSum([], left, ours, false) >= e.lp[1 - p] &&
          battleSum(
            [],
            [...enemy].sort((a, b) => power(b) - power(a)),
            ours,
            false
          ) < e.lp[1 - p];
        pressure =
          strongest >= 3000 ||
          stake >= Math.max(2000, e.lp[p] * 0.35) ||
          incomingBattleDamage() >= e.lp[p] * 0.6 ||
          opensLethal;
      }
      if ((useful < 2 && !(danger && net >= 2600) && !pressure) || net < (pressure ? 1400 : 2300 + lastAnswer) + cost)
        return -1;
      return 105 + Math.min(15, net / 1000);
    }
    // During their attack, the damage this attacker is about to deal counts toward destroying it now (flag Nov 30, 4466b84d:
    // Raigeki Break was held through a 2200 direct attack at 3100 LP, then spent on the same monster after the battle).
    if (e.player !== p && e.attackCard && !e.battleProtected?.[p]) {
      const hit = valued.find(x => same(x.c, e.attackCard)),
        guard = hit && e.attackTarget ? own.find(x => same(x, e.attackTarget)) : null;
      if (hit && !(e.attackTarget && !guard)) {
        const taken = battleDamage(
          guard
            ? guard.position & POS_FACEUP_ATTACK
              ? Math.max(0, combatPower(hit.c, guard) - atk(guard))
              : 0
            : combatPower(hit.c),
          1 - p
        );
        if (taken >= Math.max(1000, e.lp[p] * 0.3)) {
          hit.value += taken;
          valued.sort((a, b) => b.value - a.value);
        }
      }
    }
    const target = valued[0];
    const defender = own.find(x => same(x, e.attackTarget));
    // A 2000+ ATK defender counts by its ATK too: Giant Orc and Goblin Attack Force sit in Defense with 0 DEF after
    // attacking, and Sakuretsu Armor let Axe Raider kill them (Sergei Ivanoff deck review, 2026-11-28).
    if (
      same(target.c, e.attackCard) &&
      defender &&
      atk(target.c) > power(defender) &&
      Math.max(targetValue(defender), face(defender) ? atk(defender) : 0) >= 2000
    )
      target.value += 1200;
    // Hold reactive removal until an attack or a visible engine demands an answer.
    if (
      e.player !== p &&
      !e.attackCard &&
      !danger &&
      effectThreat(target.c) < 2000 &&
      !['Trap Hole', 'Bottomless Trap Hole'].includes(cardName)
    )
      return -1;
    // Summon-only traps lose their opportunity now; do not save them as flexible removal.
    let threshold = ['Trap Hole', 'Bottomless Trap Hole'].includes(cardName)
      ? 1000 + cost
      : cardName === 'Nobleman of Crossout'
        ? 850 + lastAnswer * 0.25 + cost
        : cardName === 'Dark Core'
          ? 900 + lastAnswer * 0.4 + cost * 0.65
          : 1400 + lastAnswer + cost + (survivalDeck ? 250 : 0);
    // Destruction on our turn, their only monster, and a monster in hand to attack the open field (or none of ours to
    // stop it): keeping the last answer costs more than it saves. Bounces stay temporary relief (deck trace, 2026-11-06).
    if (
      destructionNames.has(cardName) &&
      e.player === p &&
      enemy.length === 1 &&
      (!own.length ||
        hand.some(
          monster =>
            data(monster).type & TYPE_MONSTER && effectiveLevel(monster, true) <= 4 && projectedAttack(monster) > 0
        ))
    )
      threshold -= lastAnswer + 200;
    // A bounce is temporary relief, except against what cannot come straight back: a Fusion returns to the Extra Deck
    // and a Token vanishes (gone for good), a Ritual Monster loses its Ritual Spell and Tributes, and a Tribute Summon
    // wastes its Tributes. Value those like real removal (user, 2026-11-04).
    if (cardName === 'Compulsory Evacuation Device') {
      const kind = data(target.c).type || 0;
      if (kind & TYPE_TOKEN_OR_FUSION) target.value += 1000;
      else if (kind & TYPE_RITUAL) target.value += 700;
      else if (lvl(target.c) >= 5) target.value += 400;
      threshold += 500;
    }
    if (target.value < threshold) return -1;
    // Spend a legal narrow answer before a flexible or costly one. Never assume a set trap is usable.
    const offered = [...(prompt?.activates || []), ...(prompt?.chains || []), ...(prompt?.selects || [])];
    const cheaper = offered.some(
      x =>
        ['Fissure', 'Smashing Ground', 'Nobleman of Crossout', 'Sakuretsu Armor'].includes(name(x)) &&
        name(x) !== cardName &&
        resourceCost(x) <
          cost + (['Raigeki Break', 'Dark Core', 'Compulsory Evacuation Device'].includes(cardName) ? 500 : 0) &&
        candidates(name(x), x).some(candidate => same(candidate, target.c))
    );
    if (cheaper) return -1;
    // flag Dec 7 (99d097d491): with Mirror Force and Sakuretsu Armor both offered against a declared attack, Sakuretsu
    // destroyed one attacker and Mirror Force took the other two on the next attack. A worthwhile wipe offered in the same
    // window that also hits this target and at least one more does the narrow card's job and more: keep the narrow one.
    if (
      !wipes.has(cardName) &&
      e.player !== p &&
      e.attackCard &&
      offered.some(
        x =>
          !same(x, c) &&
          wipes.has(name(x)) &&
          candidates(name(x), x).length >= 2 &&
          candidates(name(x), x).some(candidate => same(candidate, target.c)) &&
          removalScore(x) >= 0
      )
    )
      return -1;
    return 95 + Math.min(20, (target.value - threshold) / 200);
  }
  // Section: hooks to the helper modules (mod hints, deckPolicy, comboPlanner), which receive this closure's functions.
  // Mods' CPU hints (cpu-hints.js): a no-op unless the duel data holds some. var + function: activation may run first.
  var hintCache;
  function modHints() {
    return (hintCache ??= cpuHints({
      e,
      p,
      L,
      q,
      name,
      data,
      atk,
      face,
      own,
      enemy,
      hand,
      back,
      theirBack,
      prompt,
      planDamage
    }));
  }
  // Deck-specific rules (deck_policy.js), given the helpers above.
  const deck = deckPolicy({
    e,
    p,
    L,
    q,
    name,
    data,
    atk,
    face,
    own,
    enemy,
    hand,
    grave,
    back,
    theirBack,
    lvl,
    race,
    attr,
    hasAttribute,
    same,
    threat,
    ownPower,
    enemyPower,
    danger,
    targetValue,
    backValue,
    attackBlocked,
    effectsEnabled,
    removalAffects,
    exodiaPieces: keptPieces,
    projectedAttack,
    battleDamage,
    prompt,
    planLethal,
    freeSummon,
    battleProof,
    reservedForRemoval
  });
  // Multi-card combo planner (cpu-combos.js), given the helpers above; the function names it needs are passed in the object.
  const combos = comboPlanner({
    threat,
    lethalCost,
    e,
    p,
    L,
    q,
    name,
    data,
    atk,
    face,
    own,
    enemy,
    hand,
    back,
    theirBack,
    lvl,
    race,
    same,
    prompt,
    targetValue,
    effectsEnabled,
    spellsOk: !spellNegated,
    exodiaPieces,
    specialOk,
    projectedAttack,
    planDamage,
    snipeNet,
    contactMaterials: deck.contactMaterials,
    contactUseful: deck.contactFusionUseful,
    hexPlans: deck.hexPlans,
    hexScore: deck.hexScore,
    fusionPlan: deck.fusionPlan,
    resilient,
    attackBackfires,
    matchesRitual,
    ritualMaterialReady,
    removalAffects,
    battleDamage,
    battleProof,
    combatPower,
    attackLocked,
    incomingDamage,
    burnDamage,
    monkSpellLoss,
    soulExchanged
  });
  // Their monster under our resolved Soul Exchange this turn (duel.js soulExchange), or null (Soul Hunter deck review, 2026-12-08).
  function soulExchanged() {
    const exchange = e.soulExchange,
      target = exchange?.target;
    if (!target || exchange.player !== p || exchange.turn !== e.turn) return null;
    return (
      enemy.find(
        x =>
          x.location === target.location && x.sequence === target.sequence && (!target.code || x.code === target.code)
      ) || null
    );
  }
  // Spend Waboku for a threatened monster, meaningful damage, or survival.
  // Count the declared attack plus other attackers that have not attacked yet.
  // Amazoness Spellcaster: the pair (our attack-ready Amazoness, their face-up monster) whose original ATK swap lets our
  // Amazoness beat a monster it cannot beat now; the most valuable such monster (all-decks sweep, 2026-11-19).
  // Amazoness Spellcaster: best {ours, theirs, value} pair for its original-ATK swap, or null.
  function spellcasterPick() {
    const base = x => Math.max(0, data(x).attack ?? 0);
    let best = null;
    for (const ours of own.filter(
      x =>
        face(x) &&
        x.position & POS_FACEUP_ATTACK &&
        name(x).includes('Amazoness') &&
        !(x.attack_count > 0) &&
        attackAllowed(x, false)
    ))
      for (const theirs of enemy.filter(face)) {
        if (base(theirs) <= base(ours)) continue;
        const mine = atk(ours) - base(ours) + base(theirs),
          guard = theirs.position & POS_FACEUP_ATTACK ? atk(theirs) - base(theirs) + base(ours) : def(theirs);
        if (atk(ours) > power(theirs) || mine <= guard) continue;
        const value = targetValue(theirs);
        if (!best || value > best.value) best = { ours, theirs, value };
      }
    return best;
  }
  // Monsters that Special Summon or search a replacement when destroyed by battle.
  const battleFloaters = new Set([
    'Mystic Tomato',
    'Giant Rat',
    'Shining Angel',
    'Mother Grizzly',
    'Flying Kamakiri #1',
    'UFO Turtle',
    'Pyramid Turtle',
    'Masked Dragon',
    'Hyena',
    'Troop Dragon',
    'Giant Germ',
    'Nimble Momonga',
    'Sangan',
    'Witch of the Black Forest',
    'Birdface'
  ]);
  // later (Threatening Roar, Pacman deck review, 2026-11-30): only the attacks not declared yet count, with or without a
  // declared one.
  // True when Waboku (or Threatening Roar when `later`) saves enough: the damage of the declared and still-ready attackers exceeds the lethal or meaningful-damage bar.
  function wabokuWorthUsing(later = false) {
    if (later) {
      if (e.player === p) return false;
    } else if (e.player === p || !e.attackCard || e.attackCard.controller !== 1 - p) return false;
    const current = e.attackCard?.controller === 1 - p ? enemy.find(x => same(x, e.attackCard)) : null;
    if (!later) {
      if (!current) return false;
      // An attacker already turned face-down or to Defense (a resolved Book of Moon, Enemy Controller...) has no attack
      // left to stop (flag ff10d7c1, 2026-11-23: Waboku after Book of Moon resolved).
      if (!face(current) || !(current.position & POS_FACEUP_ATTACK)) return false;
    }
    const attackers = [
      ...(later || !current ? [] : [current]),
      ...enemy.filter(
        x =>
          !(current && same(x, current)) &&
          face(x) &&
          x.position & POS_FACEUP_ATTACK &&
          !x.attack_disabled &&
          !(x.attack_count > 0) &&
          !attackBlocked(x, 1 - p)
      )
    ];
    let damage = 0;
    for (const attacker of attackers) {
      // Ready for Intercepting turns its target face-down like Book of Moon (flag 1761eff9, 2026-11-26: Waboku chained on top).
      if (
        (e.activeChain || []).some(
          link =>
            !link.inactive &&
            link.player === p &&
            ['Book of Moon', 'Ready for Intercepting'].includes(e.name(link.code)) &&
            (link.targets || []).some(target => same(target, attacker))
        )
      )
        continue;
      const declared = same(attacker, current),
        target = declared && e.attackTarget ? own.find(x => same(x, e.attackTarget)) : null;
      const defenders = declared ? (target ? [target] : []) : own;
      if (!defenders.length) {
        damage += Math.max(0, atk(attacker));
        continue;
      }
      let chip = 0;
      for (const defender of defenders) {
        const attackPosition = !!(defender.position & POS_FACEUP_ATTACK),
          strength = attackPosition ? atk(defender) : def(defender);
        const difference = atk(attacker) - strength;
        const immune = effectsEnabled(p) && !defender.is_disabled && battleProof(defender, attacker, 1 - p);
        // A battle floater (Mystic Tomato...) replaces itself when destroyed: only its battle damage counts (PaniK T2
        // review, 2026-11-19: Waboku saved a defending Mystic Tomato from Roc, then 5900 damage came into an empty field).
        // Not undone by negation: these trigger in the GY, after Skill Drain stops applying (2026-11-30, is_disabled now filled).
        const floats = effectsEnabled(p) && battleFloaters.has(name(defender));
        if (!immune && !floats && (attackPosition ? difference >= 0 && atk(attacker) > 0 : difference > 0)) return true;
        chip = Math.max(chip, attackPosition || pierce(attacker, 1 - p) ? Math.max(0, difference) : 0);
      }
      damage += chip;
    }
    damage = battleDamage(damage, 1 - p);
    return damage >= 1000 || (damage > 0 && damage >= e.lp[p]);
  }
  // Equip Spells that go on THEIR monster (hostile) and revival/other Equip-type cards that are not stat buffs.
  // Revival equips and hostile equips have different target ownership rules.
  // Flint (-300 ATK, cannot attack or change position) goes on their monster: it was scored as a buff and put on our own
  // monster in 13 of 22 uses (Nazz's Vagabond deck review, 2026-11-29).
  const hostileEquips = new Set([
    'Snatch Steal',
    'Falling Down',
    'Mask of the Accursed',
    'Ekibyo Drakmord',
    'Germ Infection',
    'Paralyzing Potion',
    'Flint'
  ]);
  // Re-Fusion revives like Premature Burial: it needs no monster of ours on the field (Johnny Steps review, 2026-11-23).
  const nonBuffEquips = new Set([
    'Premature Burial',
    'Re-Fusion',
    'Autonomous Action Unit',
    'Demotion',
    'Scroll of Bewitchment',
    'Smoke Grenade of the Thief'
  ]);
  // friendlyEquip(c): an Equip Spell (Spell with the Equip type bit 0x40000) that buffs the monster it is put on.
  const friendlyEquip = c =>
    !!(data(c).type & TYPE_SPELL) &&
    !!(data(c).type & TYPE_EQUIP) &&
    !hostileEquips.has(name(c)) &&
    !nonBuffEquips.has(name(c));
  // Check restricted equips before committing: the engine may offer activation
  // solely because an opponent's monster is eligible, leaving a mandatory target.
  // Type restriction of Equip Spells: card name -> RACE_* bit (1 Warrior, 2 Spellcaster, 4 Fairy, 8 Fiend, 16 Zombie, 32 Machine, 64 Aqua,
  // ... in RACE_LABELS order) the target must have. Checked before activating so we never pick a Spell with no legal target of ours.
  const equipRaces = {
    '7 Completed': 32,
    'Beast Fangs': 16384,
    'Book of Secret Arts': 2,
    'Cestus of Dagla': 4,
    'Dark Energy': 8,
    'Dragon Treasure': 8192,
    'Dragonic Attack': 1,
    'Electro-Whip': 4096,
    'Follow Wind': 512,
    'Fusion Sword Murasame Blade': 1,
    'Insect Armor with Laser Cannon': 2048,
    'Laser Cannon Armor': 2048,
    'Legendary Sword': 1,
    'Lightning Blade': 1,
    'Machine Conversion Factory': 32,
    'Mystical Moon': 32768,
    'Power of Kaishin': 64,
    'Raise Body Heat': 65536,
    'Silver Bow and Arrow': 4,
    "Sword of Dragon's Soul": 1,
    'Vile Germs': 1024,
    'Violet Crystal': 16
  };
  // Attribute restriction of Equip Spells: card name -> required Attribute.
  const equipAttributes = {
    'Burning Spear': 'FIRE',
    "Elf's Light": 'LIGHT',
    'Gust Fan': 'WIND',
    'Invigoration': 'EARTH',
    'Salamandra': 'FIRE',
    'Shine Palace': 'LIGHT',
    'Steel Shell': 'WATER',
    'Sword of Dark Destruction': 'DARK'
  };
  // True when Equip Spell `source` could legally be put on `target` (race, Attribute, Ritual Weapon and Gradius rules).
  function equipCompatible(source, target) {
    const cardName = name(source),
      requiredRace = equipRaces[cardName],
      requiredAttribute = equipAttributes[cardName];
    if (requiredRace && !(BigInt(target.race ?? data(target).race ?? 0) & BigInt(requiredRace))) return false;
    if (requiredAttribute && !hasAttribute(target, requiredAttribute)) return false;
    // Ritual Weapon: "Equip only to a Level 6 or lower Ritual Monster" (Ethan Shark deck review, 2026-11-28).
    if (
      cardName === 'Ritual Weapon' &&
      !(data(target).type & TYPE_RITUAL && data(target).type & TYPE_MONSTER && lvl(target) <= 6)
    )
      return false;
    // Cyclon Laser equips only to "Gradius". Gradius' Option's ATK and DEF are set to its Gradius's, so an ATK/DEF Equip on it
    // does nothing: boost the Gradius, which raises every Option with it (Vagabond deck review, 2026-11-29).
    if (cardName === 'Cyclon Laser' && name(target) !== 'Gradius') return false;
    if (name(target) === "Gradius' Option" && friendlyEquip(source)) return false;
    return true;
  }
  // Face-up Gradius' Options copying this face-up Gradius (shared evenly when we have several Gradius): an ATK boost on it
  // counts once more for each (Vagabond deck review, 2026-11-29).
  // The Gradius a Gradius' Option from the hand would copy: our strongest face-up Gradius, else one in hand that a combo line
  // summons first (cpu-combos gradiusOptionLine). The Option's printed ATK/DEF are placeholders (Vagabond review, 2026-11-29).
  // optionGradius(): the Gradius whose stats a Gradius' Option would copy.
  function optionGradius() {
    const strongest = own.filter(x => face(x) && name(x) === 'Gradius').sort((a, b) => atk(b) - atk(a))[0];
    return strongest || (prompt && hand.find(x => name(x) === 'Gradius')) || null;
  }
  // optionShare(c): how many Gradius' Options share each Gradius (ATK boosts on the Gradius count that many times more).
  function optionShare(c) {
    if (name(c) !== 'Gradius' || !face(c)) return 0;
    const options = own.filter(x => face(x) && name(x) === "Gradius' Option").length;
    return options ? options / Math.max(1, own.filter(x => face(x) && name(x) === 'Gradius').length) : 0;
  }
  // ATK each Equip Spell adds (fixed bonus ones; Mage Power and United We Stand are computed in handEquipBonus).
  const equipAttackValues = {
    'Cyclon Laser': 300,
    'Axe of Despair': 1000,
    'Beast Fangs': 300,
    'Black Pendant': 500,
    'Book of Secret Arts': 300,
    'Cestus of Dagla': 500,
    'Dark Energy': 300,
    'Dragon Treasure': 300,
    'Dragonic Attack': 500,
    'Electro-Whip': 300,
    'Follow Wind': 300,
    'Horn of the Unicorn': 700,
    'Insect Armor with Laser Cannon': 700,
    'Laser Cannon Armor': 300,
    'Legendary Sword': 300,
    'Lightning Blade': 800,
    'Machine Conversion Factory': 300,
    'Malevolent Nuzzler': 700,
    'Mystical Moon': 300,
    'Power of Kaishin': 300,
    'Raise Body Heat': 300,
    'Shine Palace': 700,
    'Silver Bow and Arrow': 300,
    'Sword of Deep-Seated': 500,
    "Sword of Dragon's Soul": 700,
    'Sword of Dark Destruction': 400,
    'Vile Germs': 300,
    'Violet Crystal': 300,
    '7 Completed': 700,
    'Ritual Weapon': 1500
  };
  // ATK that Equip Spells in hand could add to a monster still in hand (limited by free Spell/Trap Zones), for summon planning.
  function handEquipBonus(monster) {
    if (
      monster.location !== L.HAND ||
      !(data(monster).type & TYPE_MONSTER) ||
      spellNegated ||
      activeLocks.some(x => name(x) === 'Pole Position')
    )
      return 0;
    const slots = Math.max(0, (e.aiModifiers?.spellTrapZones ?? 5) - back.filter(x => x.sequence < 5).length);
    if (!slots) return 0;
    const future = { ...monster, controller: p, location: L.MZONE, sequence: 5, position: POS_FACEUP_ATTACK };
    const bonuses = hand
      .filter(x => x.code !== monster.code && friendlyEquip(x) && equipUseful(x, future))
      .map(x => {
        const cardName = name(x);
        if (cardName === 'Mage Power') return 500 * (back.length + 1);
        if (cardName === 'United We Stand') return 800 * (own.filter(face).length + 1);
        return equipAttackValues[cardName] || 0;
      })
      .filter(x => x > 0)
      .sort((a, b) => b - a);
    return bonuses.slice(0, slots).reduce((sum, value) => sum + value, 0);
  }

  // Only expose a defender when a visible, favourable attack is available.
  // True when a monster of ours (with `bonus` extra ATK) would have a visible, favourable attack this turn.
  function attackOpportunity(c, bonus = 0) {
    if (
      e.player !== p ||
      openingTurn ||
      e.phase !== PHASE_MAIN1 ||
      idleNow()?.to_bp !== true ||
      battleLocked ||
      c.attack_count > 0
    )
      return false;
    const attacker = { ...c, position: POS_FACEUP_ATTACK },
      strength = atk(c) + bonus;
    if (!attackAllowed(attacker, !enemy.length) || strength <= 0) return false;
    if (!enemy.length) return battleDamage(strength) > 0;
    return enemy.some(
      defender =>
        face(defender) &&
        strength > power(defender) &&
        attackScore(attacker, defender, {
          dmg: battleDamage(defender.position & POS_FACEUP_ATTACK ? strength - power(defender) : 0)
        }) > VETO_LINE &&
        !enemy.some(
          other => !same(other, defender) && face(other) && other.position & POS_FACEUP_ATTACK && atk(other) > strength
        )
    );
  }
  // Equip Spells that lower a stat of the monster (DEF) while raising another, so Defense Position is not a reason to skip them.
  const defenseReducingEquips = new Set([
    'Invigoration',
    'Burning Spear',
    "Elf's Light",
    'Steel Shell',
    'Sword of Dark Destruction'
  ]);
  // A face-up Rare Metalmorph still negates the first Spell that targets its monster, ours included (duel.js metalmorphShields,
  // Vagabond deck review, 2026-11-29).
  // True when the face-up Rare Metalmorph on this monster will negate the first Spell targeting it.
  function metalmorphShielded(x) {
    const shield = x && x.location === L.MZONE && e.metalmorphShields?.get(`${x.controller ?? p}:${x.sequence}`);
    return (
      !!shield &&
      q(shield.controller, L.SZONE).some(
        metalmorph =>
          metalmorph.sequence === shield.sequence &&
          face(metalmorph) &&
          !metalmorph.is_disabled &&
          name(metalmorph) === 'Rare Metalmorph'
      )
    );
  }
  // True when Spell `source` can do nothing to `target` (immune, untargetable, Rare Metalmorph, Dust Barrier).
  function spellCannotAffect(source, target) {
    if (target?.is_immune || !removalAffects(source, target, name(source), { destroy: false, targeting: true }))
      return true;
    if (data(source).type & TYPE_SPELL && metalmorphShielded(target)) return true;
    const sourcePlayer = source.controller ?? p;
    return (
      face(target) &&
      data(source).type & TYPE_SPELL &&
      data(target).type & TYPE_NORMAL &&
      q(1 - sourcePlayer, L.SZONE).some(x => face(x) && !x.is_disabled && name(x) === 'Dust Barrier')
    );
  }
  // Should Equip Spell `source` be put on `target`? False for incompatible targets, locked or borrowed monsters, a monster that destroys its Equips, and boosts that cannot matter.
  function equipUseful(source, target) {
    if (!equipCompatible(source, target) || spellCannotAffect(source, target)) return false;
    // flag Dec 7 (876358d5e3): Mirror of Yata went on Susa Soldier held by the player's Nightmare Wheel, so the Spirit stayed on
    // the field under the Wheel (500 damage a turn) instead of returning to the hand. A monster of ours held by their
    // Spellbinding Circle, Shadow Spell, Nightmare Wheel and the like gets no Equip Card.
    if ((target.controller ?? p) === p && target.location === L.MZONE) {
      const lock = e.attackLocks?.get?.(`${p}:${target.sequence}`);
      if (lock && theirBack.some(x => face(x) && same(x, lock))) return false;
    }
    // A face-up Frontier Wiseman negates and destroys a Spell that targets its controller's Warrior (flag 6647ca22).
    if (
      data(source).type & TYPE_SPELL &&
      race(target) === 'Warrior' &&
      q(target.controller ?? p, L.MZONE).some(x => x && enabled(x) && name(x) === 'Frontier Wiseman')
    )
      return false;
    // Equipping your own Spirit Reaper destroys it, and the Equip Card with it (behaviour flag 2026-11-06).
    if ((target.controller ?? p) === p && destroyedWhenTargeted(target)) return false;
    // A monster we only borrow (Brain Control, Change of Heart) goes back at the End Phase with our Equip Card on it,
    // So does our own monster held by their Snatch Steal, unless it wins the duel this turn (deck trace, 2026-11-06).
    // A monster that leaves at the End Phase (Rescue Cat's Beasts, Magical Scientist's Fusions) takes the Equip Card too
    // (Animal March review, 2026-11-29).
    const borrowed =
      (target.owner !== undefined && target.owner !== p) ||
      theirBack.some(x => face(x) && name(x) === 'Snatch Steal' && same(x.equipCard || x.equip_card, target)) ||
      !!e.returnsAtEnd?.(target);
    if ((target.controller ?? p) === p && target.location === L.MZONE && borrowed && !directLethalThisTurn())
      return false;
    // An ATK-only bonus does nothing for a Defense Position monster that will not attack this turn.
    const text = e.cards.get(source.code)?.desc || '',
      atkOnly = /gains? \d+ ATK/i.test(text) && !/DEF/.test(text);
    const defending = target.location === L.MZONE && face(target) && !(target.position & POS_FACEUP_ATTACK);
    if (!(defenseReducingEquips.has(name(source)) || (atkOnly && defending)) || target.position & POS_FACEUP_ATTACK)
      return true;
    return (idleNow()?.pos_changes || []).some(x => same(x, target)) && attackOpportunity(target, 400);
  }
  // Gearfried the Iron Knight (or any monster that destroys Equip Cards put on it) breaks equip steals and boosts.
  // equipBreaker(c): the monster destroys Equip Cards put on it.
  function equipBreaker(c) {
    return (
      enabled(c) &&
      (name(c) === 'Gearfried the Iron Knight' ||
        /equips? an Equip Card[\s\S]{0,40}to this card[\s\S]{0,40}destroy that Equip/i.test(
          e.cards.get(c.code)?.desc || ''
        ))
    );
  }
  // Royal Guard (fused relic) and Loyalty (older relic, missing until Dec 12): "Your opponent cannot take control of monsters you control."
  function controlLocked(side) {
    return relic(side, 'royal_guard') || relic(side, 'loyalty');
  }
  // Can a Spell that takes control (Snatch Steal, Change of Heart, Brain Control, Enemy Controller) legally take monster `c`?
  function controlTarget(c, spellName = null) {
    if (c.is_immune || (spellWarded(c) && spellName !== 'Snatch Steal')) return false;
    // CPU sees the new relics (Dec 12): Royal Guard (their monsters cannot change control), and the relic wards of removalAffects
    // (Overwhelming Power, Substitution Jutsu, the Agents' relics) against a Spell.
    if (
      (c.controller ?? 1 - p) !== p &&
      (controlLocked(c.controller ?? 1 - p) || relicWarded({ controller: p }, c, { targeting: true, kind: TYPE_SPELL }))
    )
      return false;
    // flag Dec 7 (cde8b7f28b, cb8a84006f, 5f351e5417, 986c64cdee): every caller is a Spell (Snatch Steal, Change of Heart,
    // Brain Control, Enemy Controller) and the player's relics are public: Normal Barrier keeps their Normal Monsters
    // unaffected by our Spells, and Boss Monster negates the first targeting effect on their face-up Level 7+ monster.
    if (
      c.location === L.MZONE &&
      face(c) &&
      (c.controller ?? 1 - p) !== p &&
      ((normalMonster(c) && relic(c.controller ?? 1 - p, 'normal_barrier')) ||
        ((c.controller ?? 1 - p) === 0 && p === 1 && relic(0, 'boss_monster') && !e.bossMonsterSpent && lvl(c) >= 7))
    )
      return false;
    // Change of Heart also takes a Set monster: it stops blocking and can be flipped to attack. Players use it on a
    // lone Set monster to open lethal (replay review 2026-11-10: 13 lethal turns the CPU missed from the same position).
    if (!face(c)) return spellName === 'Change of Heart' && !(known(c) && name(c) === 'Spirit Reaper');
    // Spirit Reaper destroys itself after a resolving effect targets it, so
    // temporary-control effects cannot actually steal it for battle or Tribute.
    if (name(c) === 'Spirit Reaper' && enabled(c)) return false;
    // Discord 2026-12-08 (TimeLord): "unaffected by any Spell Cards" (The Agent of Force - Mars, Torpedo Fish) and "unaffected by
    // (other) card effects" were not read, so a steal could be aimed at them; Tyrant's Throne makes a lone monster of theirs
    // unaffected by our Spells. Every caller here is a Spell.
    if (
      face(c) &&
      (c.controller ?? 1 - p) !== p &&
      relic(c.controller ?? 1 - p, 'tyrants_throne') &&
      q(c.controller ?? 1 - p, L.MZONE).filter(Boolean).length === 1
    )
      return false;
    if (
      enabled(c) &&
      (/unaffected by (?:the effects of )?(?:(?:all|any|other) |your opponent's |your opponent’s )*(?:spell|card)/i.test(
        e.cards.get(c.code)?.desc || ''
      ) ||
        /control of this card cannot|cannot switch control/i.test(e.cards.get(c.code)?.desc || ''))
    )
      return false;
    if (race(c) === 'Dragon' && [...own, ...enemy].some(x => enabled(x) && name(x) === 'Lord of D.')) return false;
    return true;
  }
  // Normal Summons still open this turn: the idle prompt's list, or the one recorded when the current card was activated.
  // openSummons(): Normal Summons still open this turn.
  function openSummons() {
    return prompt?.summons ?? (e.lastIdle?.player === p && e.lastIdle.turn === e.turn ? e.lastIdle.summons : []);
  }
  // The idle prompt, or the one recorded when the current card was activated: an Equip Spell's target prompt still knows
  // which monsters may switch to Attack and whether a Battle Phase follows (flag 49546946: Black Pendant went on their monster).
  // idleNow(): the Main Phase idle prompt (or the last one recorded this turn).
  function idleNow() {
    return prompt && 'pos_changes' in prompt
      ? prompt
      : e.lastIdle?.player === p && e.lastIdle.turn === e.turn
        ? e.lastIdle
        : null;
  }
  // Lava Golem deck review, 2026-11-30. Owner's Seal: every monster we own that they control comes back, every one of
  // theirs we control goes back. Lava Golem: taken back when it can attack this turn, or when nothing stops it attacking
  // us; left with them while a lock holds it (it only burns them), or while the burn finishes them at 1000 LP or less.
  // Worth of Owner's Seal now: the monsters we own that they control come back, our borrowed ones go.
  function sealValue() {
    const attackNow =
      e.player === p && e.phase === PHASE_MAIN1 && !openingTurn && prompt?.to_bp === true && !battleLocked;
    let value = 0;
    for (const x of enemy) {
      if ((x.owner ?? 1 - p) !== p) continue;
      if (name(x) !== 'Lava Golem' || !enabled(x)) {
        value += targetValue(x) + 1000;
        continue;
      }
      const mine = { ...x, controller: p },
        strikes = attackNow && x.position & POS_FACEUP_ATTACK && !x.attack_count && !attackBlocked(mine, p);
      const lethal = strikes && enemy.length === 1 && battleDamage(atk(x)) >= e.lp[1 - p];
      if (lethal) {
        value += 20000;
        continue;
      }
      // Ours, it burns us: not taken back at 2000 LP or less (deck trace game 05: taken back at 1800 LP, it hit for 3000
      // and then burned us out).
      if ((effectsEnabled(1 - p) && e.lp[1 - p] <= 1000) || e.lp[p] <= 2000) {
        value -= 3000;
        continue;
      }
      value += strikes ? 2500 : attackBlocked(x, 1 - p) ? -1000 : 1200;
    }
    for (const x of own) if (borrowedMonster(x)) value -= targetValue(x);
    return value;
  }
  // Book of Taiyou: our Set Flip monster whose Flip effect is wanted now (flipUseful) and that the engine does not offer to
  // Flip Summon (Set this turn, or turned face-down this turn); a Flip Summon costs no card.
  // Book of Taiyou: the Set Flip monster of ours worth flipping face-up, else a Set monster of theirs (theirTaiyouTarget), else null.
  function taiyouTarget() {
    if (e.player !== p || !effectsEnabled(p)) return null;
    const summonable = new Set((prompt?.pos_changes || []).map(x => x.sequence));
    // Not a card spent only so a flip-loop Swarm attacks an empty field (flipUseful's free Flip Summon case).
    // Only true Flip monsters (Cyber Jar, Morphing Jar): Swarm of Scarabs, Swarm of Locusts and Guardian Sphinx trigger
    // "when Flip Summoned", which a flip by Taiyou is not.
    return (
      own
        .filter(
          x =>
            !face(x) &&
            data(x).type & TYPE_FLIP &&
            !summonable.has(x.sequence) &&
            !(
              FLIP_LOOPERS.includes(name(x)) &&
              !enemy.length &&
              !(name(x) === 'Swarm of Locusts' && theirBack.length)
            ) &&
            (flipUseful(name(x), x) === true ||
              (name(x) === 'Morphing Jar' && hand.length - 1 < 3 && q(p, L.DECK).length > 5))
        )
        .sort((a, b) => targetValue(b) - targetValue(a))[0] || theirTaiyouTarget()
    );
  }
  // flag Dec 7 (07131de097, 09ab972a11, developer: "yes if it is useful"): Book of Taiyou can flip their Set monster into
  // face-up Attack Position, where our attackers can destroy it for damage. In our Main Phase 1 with a Battle Phase ahead.
  // A card we saw face-up is judged by its printed ATK and is skipped if it is a FLIP monster (its effect would trigger);
  // an unseen one is never read: only a ready attacker of ours with 2000+ ATK (more than most Set monsters) makes it worth
  // it, and never a Tribute Set (a public action). The highest-ATK attack still to come decides; nothing hidden is used.
  // Book of Taiyou aimed at their Set monster when it lets a ready attacker of ours destroy it; null if not worth it.
  function theirTaiyouTarget() {
    if (e.phase !== PHASE_MAIN1 || prompt?.to_bp !== true || openingTurn || battleLocked) return null;
    const ready = activeAttackers(p)
      .filter(attacker => attackAllowed(attacker, false) && !attacker.attack_disabled && !(attacker.attack_count > 0))
      .map(atk);
    if (!ready.length) return null;
    const best = Math.max(...ready);
    const src = [...hand, ...back].find(x => name(x) === 'Book of Taiyou');
    // Only what the CPU saw of the card goes into the protection check: an unseen card is passed with no identity.
    return (
      enemy
        .filter(
          x =>
            !face(x) &&
            (!src ||
              removalAffects(src, { ...x, code: e.knownFieldCard?.(p, x) || 0 }, 'Book of Taiyou', {
                destroy: false,
                targeting: true
              }))
        )
        .map(x => {
          const code = e.knownFieldCard?.(p, x) || 0;
          if (code) {
            const cardData = e.data[code] || {};
            if (cardData.type & TYPE_FLIP) return null;
            const printedAttack = Math.max(0, cardData.attack ?? 0);
            return best > printedAttack ? { x, gain: best - printedAttack + 1000 } : null;
          }
          if (e.tributeSets?.has?.(e.fieldKnowledge?.key?.(x)) || best < 2000) return null;
          return { x, gain: best - 1000 };
        })
        .filter(Boolean)
        .sort((a, b) => b.gain - a.gain)[0]?.x || null
    );
  }
  // Emergency Provisions: what it sends. Our Spells/Traps that an opponent's chain link destroys, banishes or returns
  // anyway (targeted, or every Spell/Trap), and, when their link's burn would finish us, the cheapest others that keep us
  // alive. Not a card of ours already activated in this chain.
  // Emergency Provisions: the Spells/Traps of ours to send to the Graveyard for Life Points (those about to be removed, plus the cheapest ones if burn threatens us).
  function provisionsFodder(src) {
    const links = (e.activeChain || []).filter(x => !x.inactive && x.player !== p);
    // A Lava Golem on our field burns us 1000 in our Standby Phase: its trigger is our own link (deck trace game 47: Yami
    // Marik's Lava Golem burned us out at 400 LP with Emergency Provisions Set).
    // Its trigger is offered with Provisions in the same window, so the burn still to come counts from their turn on and in
    // our Standby Phase.
    const golems = own.filter(x => face(x) && enabled(x) && effectsEnabled(p) && name(x) === 'Lava Golem').length;
    const selfBurn =
      Math.max(
        (e.activeChain || []).filter(x => !x.inactive && x.player === p && e.name(x.code) === 'Lava Golem').length,
        e.player !== p || e.phase <= PHASE_STANDBY ? golems : 0
      ) * 1000;
    if (!links.length && !selfBurn) return [];
    const chained = c => (e.activeChain || []).some(x => !x.inactive && x.player === p && x.code === c.code && face(c));
    const mine = back.filter(x => !same(x, src) && !chained(x));
    const sweep = x => {
      const text = e.cards.get(x.code)?.desc || '';
      return (
        ['Heavy Storm', "Harpie's Feather Duster", 'Giant Trunade', 'Malevolent Catastrophe'].includes(
          e.name(x.code)
        ) ||
        /(?:destroy|banish|return) all spells?(?: cards?)? (?:and|&) traps?/i.test(text) ||
        (/all spell (?:and|&) trap cards/i.test(text) && /destroy|banish|return/i.test(text))
      );
    };
    const removes = x => /destroy|banish|return/i.test(e.cards.get(x.code)?.desc || '');
    const doomed = mine.filter(c =>
      links.some(
        link =>
          sweep(link) ||
          (removes(link) &&
            (link.targets || []).some(
              target => target.controller === p && target.location === L.SZONE && target.sequence === c.sequence
            ))
      )
    );
    const burn =
      selfBurn +
      links.reduce((sum, link) => {
        const match = /inflict (\d+) damage to your opponent/i.exec(e.cards.get(link.code)?.desc || '');
        return sum + (match ? Number(match[1]) : 0);
      }, 0);
    if (!burn || burn < e.lp[p]) return doomed;
    const need = Math.ceil((burn - e.lp[p] + 1) / 1000),
      spare = mine
        .filter(c => !doomed.some(doomedCard => same(doomedCard, c)))
        .sort((a, b) => backValue(a) - backValue(b));
    return doomed.length + spare.length >= need
      ? [...doomed, ...spare.slice(0, Math.max(0, need - doomed.length))]
      : doomed;
  }
  // Score for a temporary control Spell (Change of Heart, Brain Control) on monster `c`: 20000 when it opens lethal, 10000+ATK for a good attack or Tribute, -1 otherwise.
  function temporaryControlValue(c, spellName) {
    if (!controlTarget(c, spellName)) return -1;
    if (spellName === 'Brain Control' && e.lp[p] <= 1800) return -1;
    // A Set monster is worth only the lethal it opens (its ATK counts once we know the card). A bigger hit alone
    // lost games in the deck-sim A/B (2026-11-10).
    if (!face(c)) {
      if (e.player !== p || openingTurn || e.phase >= PHASE_MAIN2 || prompt?.to_bp === false || battleLocked) return -1;
      const flipped =
        known(c) && attackAllowed({ ...c, controller: p, position: POS_FACEUP_ATTACK }, true)
          ? [controlledAttack(c)].filter(attack => attack > 0)
          : [];
      return !theirBack.some(x => !face(x)) && planLethal([...freeSummon(), ...flipped], [c]) ? 20000 : -1;
    }
    // A currently legal tribute summon is a concrete use even after battle.
    if (
      openSummons().some(
        x =>
          effectiveLevel(x, true) > 4 &&
          tributeWorth(x) !== false &&
          (projectedAttack(x) > Math.max(0, ...own.map(atk)) || summonUtility(x))
      )
    )
      return 10000 + controlledAttack(c);
    if (e.player !== p || openingTurn || e.phase >= PHASE_MAIN2 || prompt?.to_bp === false || battleLocked) return -1;
    const rest = enemy.filter(x => !same(x, c)),
      attacker = { ...c, controller: p, position: POS_FACEUP_ATTACK },
      strength = controlledAttack(c);
    const usefulAttack =
      attackAllowed(attacker, !rest.length) &&
      !c.attack_count &&
      strength > 0 &&
      (!rest.length
        ? battleDamage(strength) > 0
        : rest.some(
            defender =>
              face(defender) &&
              strength > power(defender) &&
              attackScore(attacker, defender, {
                dmg: battleDamage(defender.position & POS_FACEUP_ATTACK ? strength - power(defender) : 0)
              }) > VETO_LINE
          ));
    // Stealing a blocker can also enable a real attack by an existing monster.
    const opensLane =
      !rest.length &&
      own.some(
        x =>
          face(x) &&
          x.position & POS_FACEUP_ATTACK &&
          !x.attack_count &&
          attackAllowed(x, true) &&
          battleDamage(atk(x)) > 0
      );
    // Taking this blocker, and attacking with it, wins: prefer it over any other target.
    if (
      !theirBack.some(x => !face(x)) &&
      planLethal(
        [...freeSummon(), ...(attackAllowed(attacker, true) && !c.attack_count && strength > 0 ? [strength] : [])],
        [c]
      )
    )
      return 20000 + strength;
    return usefulAttack || opensLane ? 10000 + strength : -1;
  }
  // True when a Snatch Steal on `c` is worth it: lethal, their only blocker, a Tribute for us, a strong monster or an engine card.
  function snatchStealWorthy(c) {
    if (!controlTarget(c) || equipBreaker(c)) return false;
    const stealAttack = controlledAttack(c);
    const immediateLethal =
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      prompt?.to_bp !== false &&
      !battleLocked &&
      enemy.length === 1 &&
      remainingAttackers().reduce((sum, x) => sum + Math.max(0, atk(x)), 0) +
        (!(c.attack_count > 0) ? stealAttack : 0) >=
        e.lp[1 - p];
    const onlyBlocker = enemy.length === 1;
    const tributeReady = openSummons().some(x => {
      const required = effectiveLevel(x, true) > 6 ? 2 : effectiveLevel(x, true) > 4 ? 1 : 0;
      return required > 0 && own.length < required && tributeWorth(x) !== false;
    });
    return immediateLethal || onlyBlocker || tributeReady || stealAttack >= 1800 || engineThreats.has(name(c));
  }

  // templeSummonValue / templeUpgradeAvailable: Temple of the Kings and Mystical Beast of Serket: whether a better monster than Serket can come out from hand/Deck/Extra Deck.
  function templeSummonValue(c) {
    const projected = { ...c, controller: p, location: L.MZONE, position: POS_FACEUP_ATTACK };
    const useful = effectsEnabled(p) ? effectThreat(projected) : 0;
    return projectedAttack(c) + Math.min(1400, useful * 0.35) + (summonUtility(c) ? 700 : 0);
  }
  function templeUpgradeAvailable() {
    const serket = own.find(x => face(x) && name(x) === 'Mystical Beast of Serket');
    if (!serket) return false;
    const cost = templeSummonValue(serket) + 500;
    return [...hand, ...q(p, L.DECK), ...q(p, L.EXTRA)].some(x => {
      const text = e.cards.get(x.code)?.desc || '';
      if (
        !(data(x).type & TYPE_MONSTER) ||
        data(x).type & TYPE_RITUAL ||
        exodiaPieces.has(x.code) ||
        name(x) === 'Mystical Beast of Serket' ||
        /must (?:first )?be (?:special|fusion|ritual) summoned|cannot be special summoned/i.test(text) ||
        !specialOk(x)
      )
        return false;
      return (
        templeSummonValue(x) > cost ||
        (projectedAttack(x) > threat && atk(serket) <= threat && projectedAttack(x) >= atk(serket) + 300)
      );
    });
  }
  // Value (30 to 90) of resetting our monster `c` to Set so its Flip effect fires again; -1 when it has no good Flip effect or should attack first.
  function resetValue(c) {
    if (!c || !face(c) || c.controller !== p || !effectsEnabled(p) || c.is_disabled) return -1;
    const cardName = name(c);
    let value = 0;
    if (cardName === 'Stealth Bird') value = 85;
    if (cardName === 'Magician of Faith' && grave.some(x => data(x).type & TYPE_SPELL)) value = 80;
    if (cardName === 'Mask of Darkness' && grave.some(x => data(x).type & TYPE_TRAP)) value = 65;
    if (cardName === 'Man-Eater Bug' && enemy.length) value = 75;
    if (cardName === 'Penguin Soldier' && enemy.length) value = 70;
    // Gravekeeper's flips: Guard bounces a monster, Spy summons another Gravekeeper's from the Deck (deck trace, 2026-11-08).
    if (cardName === "Gravekeeper's Guard" && enemy.length) value = 70;
    if (
      cardName === "Gravekeeper's Spy" &&
      q(p, L.DECK).some(
        x => setMatch(x, SET_GRAVEKEEPERS) && data(x).type & TYPE_MONSTER && (data(x).attack ?? 0) <= 1500
      )
    )
      value = 70;
    if (cardName === 'Big Eye' && q(p, L.DECK).length >= 5) value = 30;
    if (cardName === 'Relinquished' && atk(c) < threat && enemy.some(face)) value = 90;
    if (!value) return -1;
    if (
      e.player === p &&
      remainingAttackers().includes(c) &&
      (!enemy.length || enemy.some(defender => atk(c) > power(defender)))
    )
      return -1;
    return value;
  }
  // Our monsters that can still attack this turn (none on the opening turn, in Main Phase 2 or after, or when the Battle Phase is skipped).
  function remainingAttackers() {
    if ((Number(prompt?.hint_timing || 0) | Number(prompt?.hint_timing_other || 0)) & TIMING_BATTLE_END) return [];
    if (e.player !== p || openingTurn || e.phase >= PHASE_MAIN2 || prompt?.to_bp === false || battleLocked) return [];
    return own.filter(
      attacker =>
        face(attacker) &&
        attacker.position & POS_FACEUP_ATTACK &&
        !attacker.attack_disabled &&
        !attackBlocked(attacker, p) &&
        (!(attacker.attack_count > 0) || same(attacker, e.attackCard))
    );
  }
  // True when a Book of Moon or Ready for Intercepting on the chain already targets `c`.
  function moonPending(c) {
    return (
      !!c &&
      (e.activeChain || []).some(
        link =>
          !link.inactive &&
          ['Book of Moon', 'Ready for Intercepting'].includes(e.name(link.code)) &&
          (link.targets || []).some(target => same(target, c))
      )
    );
  }
  // Fissure on the chain with only one face-up monster of ours: that monster, if Book of Moon could still save it.
  function moonRescue() {
    // Fissure only destroys face-up monsters. Do not pretend to save one by
    // merely redirecting it into another valuable face-up friendly monster.
    if (!(e.activeChain || []).some(x => !x.inactive && x.player !== p && e.name(x.code) === 'Fissure')) return null;
    const targets = own.filter(face);
    if (targets.length !== 1) return null;
    const c = targets[0];
    return !moonPending(c) && !(data(c).type & TYPE_TOKEN) && !c.is_immune ? c : null;
  }
  // Spells/Traps that are only worth activating while one of our monsters can still attack (see activation).
  const attackOnly = new Set([
    'Diffusion Wave-Motion',
    'Stop Defense',
    'Shooting Star Bow - Ceal',
    'Fairy Meteor Crush',
    'Big Bang Shot',
    'Meteorain',
    'Opti-Camouflage Armor',
    'Riryoku'
  ]);
  // doomed(c): Limiter Removal on this monster will destroy it at the End Phase (e.limiterDoom).
  function doomed(c) {
    return e.limiterDoom?.has(`${c.controller}:${c.sequence}`);
  }
  // An opponent's chain link already targets this Set card, or sweeps every Spell/Trap it could be.
  function setCardThreatened(c) {
    const sweepers = new Set(['Heavy Storm', "Harpie's Feather Duster", 'Giant Trunade']);
    return (e.activeChain || []).some(
      x =>
        !x.inactive &&
        x.player !== p &&
        (sweepers.has(e.name(x.code)) ||
          (x.targets || []).some(
            target => target.controller === p && target.location === L.SZONE && target.sequence === c.sequence
          ))
    );
  }
  // An opponent's link will destroy this Set Blast with Chain (a targeted destroyer, Heavy Storm or Harpie's
  // Feather Duster), we have a face-up monster to equip, and a card will be left to destroy afterwards.
  function blastBait(c) {
    if (!own.some(face)) return false;
    const links = (e.activeChain || []).filter(x => !x.inactive && x.player !== p);
    const destroyedBy = links.find(x => {
      const linkName = e.name(x.code);
      if (!/destroy/i.test(e.cards.get(x.code)?.desc || '')) return false;
      return (
        ['Heavy Storm', "Harpie's Feather Duster"].includes(linkName) ||
        (x.targets || []).some(
          target => target.controller === p && target.location === L.SZONE && target.sequence === c.sequence
        )
      );
    });
    if (!destroyedBy) return false;
    // Heavy Storm takes their back row too; a targeted card leaves their other Spells/Traps in place.
    return (
      enemy.length > 0 ||
      (e.name(destroyedBy.code) !== 'Heavy Storm' &&
        theirBack.some(x => !links.some(link => link.code === x.code && face(x))))
    );
  }
  // Printed LP costs ("pay 800 LP", "by paying 1000 Life Points"). The core lets a player pay
  // exactly their LP and lose, so no activation may spend everything. Reversed Remedy turns costs into healing.
  // lpCost(c): Life Points printed in the card's "pay N LP" cost text, 0 if none.
  function lpCost(c) {
    const cost = LP_COST.exec(e.cards.get(c?.code)?.desc || '');
    return cost ? Number(cost[1].replaceAll(',', '')) : 0;
  }
  // True when paying this card's LP cost would take us to 0 (never allowed, unless Reversed Remedy heals instead).
  function lethalCost(c) {
    return !remedyRelic && lpCost(c) >= e.lp[p];
  }
  // Standby Phase upkeep ("pay 700 LP or destroy this card", Archfiends' "pays 500"): declining only costs the card.
  // Second Coin Toss (Sid T3 review, 2026-11-12): the toss's result reaches us before the redo prompt (duel.js lastCoin).
  // Redo only a toss that went against us: the card's own success rule, or our own call for a called toss.
  // True when a Second Coin Toss of ours can redo a toss this turn.
  const coinRedoReady = () =>
    back.some(x => face(x) && !x.is_disabled && name(x) === 'Second Coin Toss') && e.coinRedoTurn?.[p] !== e.turn;
  // Gambler of Legend's 1 head destroys one of our own cards: it took Ms. Judge over the spent Gambler itself (Sid T3
  // review, 2026-11-12). The cheapest card goes: the Gambler, then a spare Lucky Chance or Second Coin Toss, then the
  // weakest monster or Set card.
  // Index of the cheapest card of ours to lose to Gambler of Legend and similar effects that destroy one of our own cards.
  function ownLossPick(cards, source) {
    const value = c => {
      const cardName = name(c);
      if (source && c.code === source.code && (source.sequence === undefined || c.sequence === source.sequence))
        return 0;
      if (cardName === 'Lucky Chance') return 200;
      if (cardName === 'Second Coin Toss')
        return hand.some(x => name(x) === cardName) || back.filter(x => face(x) && name(x) === cardName).length > 1
          ? 300
          : 1500;
      if (data(c).type & TYPE_MONSTER) return Math.max(300, atk(c));
      return face(c) ? 600 : 700;
    };
    let best = 0;
    cards.forEach((c, i) => {
      if (value(c) < value(cards[best])) best = i;
    });
    return best;
  }
  // Should Second Coin Toss redo this toss? True when the result went against us (the card's own success rule, or our call).
  function coinRedo(toss, call) {
    if (!toss || toss.player !== p || toss.turn !== e.turn) return false;
    const results = toss.results || [],
      heads = results.filter(Boolean).length,
      card = name({ code: toss.code });
    if (results.length === 1 && call && call.turn === e.turn && call.code === toss.code)
      return (heads === 1) !== call.heads;
    if (['Gambler of Legend', 'Blowback Dragon', 'Twin-Barrel Dragon', 'Ms. Judge'].includes(card)) return heads < 2;
    return heads * 2 < results.length;
  }
  // Fairy Box's 500 LP upkeep (user, 2026-11-12): keep paying, unless the CPU has had the better board at two of its
  // Standby Phases in a row. Better board: its strongest monster beats every monster the opponent shows. The streak is
  // kept on the engine, counted once per turn, and only reset while Fairy Box asks.
  // Standby Phase upkeep ("pay LP or destroy this card"): returns true when the CPU should NOT pay and let the card go.
  function releaseUpkeep(code) {
    // flag Dec 1 (Discord): a "pay LP or destroy this card" upkeep is not paid when the card only helps the opponent. Our Mask
    // of Brutality stayed on a monster the player had taken (Snatch Steal), and the CPU paid 1000 LP every Standby Phase for
    // their +1000 ATK. An Equip that boosts the monster it is on is let go once the opponent controls that monster.
    // Messenger of Peace is always paid (user, 2026-12-01): decks that run it are built around stalling.
    const mine = back.filter(x => x.code === code && face(x));
    if (
      mine.length &&
      /equipped monster gains/i.test(e.cards.get(code)?.desc || '') &&
      mine.every(x => {
        const holder = x.equipCard || x.equip_card;
        return !!holder && holder.controller === 1 - p;
      })
    )
      return true;
    if (name({ code }) !== 'Fairy Box') return false;
    const ahead = own.length > 0 && Math.max(...own.map(atk)) > Math.max(0, ...enemy.map(power));
    const seen = e.fairyBoxStreak || { turn: -1, count: 0 };
    if (seen.turn !== e.turn) e.fairyBoxStreak = { turn: e.turn, count: ahead ? seen.count + 1 : 0 };
    return e.fairyBoxStreak.count >= 2;
  }
  // True when the upkeep LP payment in this card's text would take us to 0.
  function lethalUpkeep(code) {
    const cost = /\bpay(?:s|ing)?\s+([\d,]+)\s*(?:LP|Life Points)/i.exec(e.cards.get(code)?.desc || '');
    return !remedyRelic && !!cost && Number(cost[1].replaceAll(',', '')) >= e.lp[p];
  }
  // Tower of Babel (user request 2026-11-11). Each Spell Card activated while it is face-up adds a counter when that
  // Spell resolves, and whoever activated the Spell that makes the 4th takes 3000. A chain resolves backwards, so
  // the count runs from the card being considered down through the Spell Cards already on the chain.
  // - Never activate the Spell that would make the 4th counter, in a chain or not. Heavy Storm and Giant Trunade are
  //   safe: the Tower is gone before a counter could be placed (Harpie's Feather Duster too, if no Tower is yours).
  // - Never chain a Spell that would push one of your own earlier Spells onto the 4th counter.
  // - Do chain a Spell when that makes the opponent's Spell lower on the chain the 4th one.
  // Spell Counters (counter type 1) on a Tower of Babel; the counters may arrive as an array or an object keyed by type.
  const spellCounters = c => {
    const raw = c.counters || {};
    return Array.isArray(raw)
      ? raw.filter(x => (x.type & 0xfff) === 1).reduce((sum, x) => sum + x.count, 0)
      : Number(raw[1] ?? raw['1'] ?? 0) || 0;
  };
  // Face-up Tower of Babel on either side (empty when the review rule is switched off in cpuReviewRules).
  const babelTowers = () =>
    e.cpuReviewRules?.babel === false
      ? []
      : [...back, ...theirBack].filter(c => face(c) && !c.is_disabled && name(c) === 'Tower of Babel');
  // Who takes the 3000 if this Spell Card is activated now: a player number, -1 for nobody, null when no Tower counts it.
  function babelVictim(c) {
    if (!(data(c).type & TYPE_SPELL) || !(c.location === L.HAND || (c.location === L.SZONE && !face(c)))) return null;
    const towers = babelTowers();
    if (!towers.length) return null;
    const order = [
      p,
      ...(e.activeChain || [])
        .slice()
        .reverse()
        .filter(link => e.data[link.code]?.type & TYPE_SPELL)
        .map(link => link.player)
    ];
    let hit = -1;
    for (const tower of towers) {
      let counters = spellCounters(tower);
      for (const who of order) {
        if (++counters >= 4) {
          if (who === p) return p;
          hit = who;
          break;
        }
      }
    }
    return hit;
  }
  // Spells that remove Tower of Babel before a counter lands, so they are safe to activate.
  const babelEscape = c =>
    ['Heavy Storm', 'Giant Trunade'].includes(name(c)) ||
    (name(c) === "Harpie's Feather Duster" && !back.some(x => face(x) && name(x) === 'Tower of Babel'));
  // flag Dec 1 (fa389fe6f7): a face-up King Tiger Wanghu (either side) destroys every 1400-or-less ATK monster as it is
  // Summoned. Multiplication of Ants Tributed a Set Insect for two 500 ATK Army Ant Tokens that died at once. A Spell/Trap
  // whose only job is to Special Summon such Tokens to our field is not activated then.
  // True for a Spell/Trap whose only job is to Special Summon Tokens of 1400 ATK or less to our side while King Tiger Wanghu is out.
  function wanghuTokens(c) {
    if (
      !(data(c).type & TYPE_SPELL_OR_TRAP) ||
      ![...own, ...enemy].some(x => enabled(x) && name(x) === 'King Tiger Wanghu')
    )
      return false;
    const match = /Special Summon[^.]{0,40}?Tokens?"?\s*\(([^)]*)\)([^.]*)/i.exec(e.cards.get(c.code)?.desc || ''),
      attackMatch = match && /ATK\s*(\d+)/i.exec(match[1]);
    return !!attackMatch && Number(attackMatch[1]) <= 1400 && !/opponent's (?:field|side)/i.test(match[2]);
  }
  // Entry point for "should the CPU activate this card or effect now?". Returns a score: -1 = no, 60 to 150 = yes, higher is
  // more urgent. First the global vetoes (LP cost, activation cap, negated, Tower of Babel, mod hints), then activationValue.
  function activation(c, chain = false) {
    if (lethalCost(c)) return -1;
    if (wanghuTokens(c)) return -1;
    // At most 3 activations of the same card per turn (user, 2026-11-23).
    // Not for a flip-loop monster turning itself face-down (Pacman deck review, 2026-11-30): its script allows it once per
    // turn per copy, so it cannot loop, but with three copies the Flip Summon triggers and re-Sets passed the cap and the
    // third copy stayed face-up.
    if (
      (e.activationCounts?.get(`${e.turn}:${p}:${c.code}`) || 0) >= 3 &&
      !(
        FLIP_LOOPERS.includes(name(c)) &&
        c.location === L.MZONE &&
        (!chain || /face-down/i.test(e.description?.(c.description) || ''))
      )
    )
      return -1;
    // flag Dec 7 (6098d30483): a card whose only effect is burn heals them while Reversed Remedy turns effect damage into
    // healing (burnDamage goes negative; also 0 under Des Wombat). Stealth Bird kept flipping and gave the player 1000 a turn.
    if (BURN_ONLY.has(name(c)) && burnDamage(1000) <= 0) return -1;
    // flag Dec 7 (1d337f01f9): their Metalsilver Armor lets our targeting effects choose only the monster it equips, so two
    // Black Pendants went on their X-Head Cannon (Tag Duel). A friendly Equip Spell then has no monster of ours to go on.
    if (
      friendlyEquip(c) &&
      c.location === L.HAND &&
      theirBack.some(
        x => face(x) && !x.is_disabled && /except the equipped monster/i.test(e.cards.get(x.code)?.desc || '')
      )
    )
      return -1;
    // flag Dec 7 (2c93f3aa5d): a face-up monster whose effects are negated activates for nothing but its cost. Under its own
    // Skill Drain, Tribe-Infecting Virus discarded two cards a turn and its declared Type was never destroyed.
    if (c.location === L.MZONE && own.find(x => same(x, c) && face(x))?.is_disabled) return -1;
    const babel = babelVictim(c);
    if (babel === p && !remedy && !babelEscape(c)) return -1;
    // A mod's CPU hint for this card (cpu.json, cpu-hints.js), after the safety checks above.
    {
      const hinted = modHints().activation(c, chain);
      if (hinted !== null) return hinted;
    }
    const value = activationValue(c, chain);
    // Not with a Spell that could take the Tower away first.
    if (babel === 1 - p && !remedy && burnDamage(3000) > 0 && !backRemoval.has(name(c)) && name(c) !== 'Giant Trunade')
      return Math.max(value, burnDamage(3000) >= e.lp[1 - p] ? 100 : 92);
    return value;
  }
  // Normal Monster decks (deck trace, 2026-11-17). A Normal Monster, a Trap Monster summoned "as a Normal Monster"
  // (Swamp Mirrorer) included; never a Token.
  // True for Normal Monsters (and Trap Monsters summoned as Normal Monsters), never Tokens.
  function normalMonster(c) {
    const cardType = data(c).type || 0;
    return (
      !(cardType & TYPE_TOKEN) &&
      ((cardType & TYPE_NORMAL_MONSTER) === TYPE_NORMAL_MONSTER ||
        (c.location === L.MZONE &&
          !!(cardType & TYPE_TRAP) &&
          /as a Normal Monster/i.test(e.cards.get(c.code)?.desc || '')))
    );
  }
  // Order to Charge's Tribute: what the Normal Monster is worth to us (a Defense Position wall keeps half its DEF),
  // nothing when it is lost anyway (their removal aims at it, or it loses the battle it is in).
  // Order to Charge: true when the Normal Monster is lost anyway this turn (their removal aims at it, or it loses its battle).
  function chargeLost(x) {
    if (
      (e.activeChain || []).some(
        link =>
          !link.inactive &&
          link.player !== p &&
          /destroy|banish|return|control/i.test(e.cards.get(link.code)?.desc || '') &&
          (link.targets || []).some(target => same(target, x))
      )
    )
      return true;
    const attacker =
      e.attackCard?.controller === 1 - p && same(x, e.attackTarget)
        ? enemy.find(monster => same(monster, e.attackCard))
        : null;
    return !!attacker && atk(attacker) > power(x);
  }
  // Cost to us of Tributing this Normal Monster to Order to Charge.
  function chargeCost(x) {
    return chargeLost(x) ? 0 : Math.max(expendable(x), x.position & POS_FACEUP_ATTACK ? 0 : def(x) * 0.5);
  }
  // A monster one of our own unresolved chain links already targets (Order to Charge / Order to Smash Tribute it). Order to
  // Charge and two Order to Smash all aimed at one Pharaonic Protector: the first to resolve Tributed it and the other two
  // fizzled (Pharaoh deck trace, 2026-11-28).
  // True when one of our own chain links already targets monster `x`.
  function ownChainTarget(x) {
    return (e.activeChain || []).some(
      link => !link.inactive && link.player === p && (link.targets || []).some(target => same(target, x))
    );
  }
  // Order to Smash fodder: our face-up Normal Monsters of Level 2 or lower, cheapest first.
  function smashFodder() {
    return own
      .filter(x => face(x) && normalMonster(x) && lvl(x) <= 2 && !(data(x).type & TYPE_TOKEN) && !ownChainTarget(x))
      .sort((a, b) => expendable(a) - expendable(b));
  }
  // Order to Charge fodder: our face-up Normal Monsters, cheapest first.
  function chargeFodder() {
    return own
      .filter(x => face(x) && normalMonster(x) && !ownChainTarget(x))
      .sort((a, b) => chargeCost(a) - chargeCost(b));
  }
  // The monster it destroys, picked on resolution (no target, so a face-down one too): the most valuable one it can
  // destroy, or their attacker during their battle. Not that attacker when it attacks the Tributed monster and a
  // stronger one stands behind it: the attack is replayed anyway, and killing a 1600 Overdrive left a 2450 Pendulum
  // Machine to attack directly (deck trace, 2026-11-17).
  // The monster Order to Charge would destroy: the most valuable of theirs, or their attacker during their battle.
  function chargePrey(c) {
    const legal = enemy
      .filter(
        x => removalAffects(c, x, 'Order to Charge', { destroy: true, targeting: false }) && !reservedForRemoval(x)
      )
      .sort((a, b) => targetValue(b) - targetValue(a));
    const attacker = e.player !== p && legal.find(x => same(x, e.attackCard));
    if (
      attacker &&
      legal[0] &&
      targetValue(legal[0]) > targetValue(attacker) + 500 &&
      own.some(x => same(x, e.attackTarget) && face(x) && normalMonster(x))
    )
      return legal[0];
    return attacker || legal[0] || null;
  }
  // T4 and Ultimate Collector deck review (2026-11-24). Each card below had no rule and was never (or almost never)
  // activated across 6050 duels of the 55 Tier 4 pool decks: a null score passes every chain window and the generic
  // guess refuses any text that says "destroy". undefined = no rule here.
  // cpuReviewRules.t4Review[seat]=false turns these off for one seat (card_trace --opp-off t4Review measures a deck alone).
  // t4Review: the Tier 4 review rules below are on for this seat unless cpuReviewRules switches them off.
  const t4Review = e.cpuReviewRules?.t4Review?.[p] !== false;
  // Shorthands used by the card rules below: whose turn it is and the top chain link.
  const ownTurn = e.player === p,
    theirTurn = e.player !== p,
    lastLink = () => (e.activeChain || []).at(-1);
  // Combined worth of the face-up monsters in a list.
  const faceValue = list => list.filter(face).reduce((sum, x) => sum + targetValue(x), 0);
  // Wall of Revealing Light's amount (index into the offered amounts): the least that stops their strongest face-up
  // monster, keeping 1000 LP; the core offered 1000 by default, which stopped nothing at T4.
  // Wall of Revealing Light: index of the LP amount to pay (a prompt choice).
  function wallPayment(options) {
    const amounts = [...options].map(Number),
      top = Math.max(0, ...enemy.filter(face).map(atk)),
      afford = amounts.map((amount, index) => ({ v: amount, i: index })).filter(x => e.lp[p] - x.v >= 1000);
    if (!afford.length) return 0;
    return (afford.find(x => x.v >= top) || afford.at(-1)).i;
  }
  // Activation rules for the Tier 4 pool cards that had none: returns a score, -1 = do not, undefined = no rule here.
  function tier4ReviewRule(c, cardName, chain) {
    // Skill Drain (Warrior Skill Drain, Goat 777 machines, Nickeldon: 0 of 2822): pay 1000 when their face-up effect
    // monsters are worth more to them than ours are to us.
    if (cardName === 'Skill Drain') {
      if ([...back, ...theirBack].some(x => face(x) && name(x) === cardName) || e.lp[p] <= 2000) return -1;
      // Anubis deck review, 2026-11-30: Andro Sphinx, Sphinx Teleia and Goblin Attack Force carry drawbacks, not effects to
      // keep, so they no longer count as ours to lose. In our Main Phase 1 before battle, Skill Drain also lets a Sphinx
      // summoned this turn attack (status 0x800 Normal / 0x40000000 Special Summoned this turn; checked in the real core) and
      // keeps an attacking Goblin Attack Force in Attack Position.
      const drawback = x => ['Andro Sphinx', 'Sphinx Teleia', 'Goblin Attack Force'].includes(name(x));
      const effectWorth = x =>
        face(x) && !x.is_disabled && data(x).type & TYPE_EFFECT ? Math.max(effectThreat(x), 400) : 0;
      const theirs = enemy.reduce((sum, x) => sum + effectWorth(x), 0),
        ours = own.reduce((sum, x) => sum + (drawback(x) ? 0 : effectWorth(x)), 0);
      const opens = x =>
        !attackBlocked(x) &&
        !enemy.some(defender => face(defender) && defender.position & POS_FACEUP_ATTACK && atk(defender) >= atk(x));
      const unlock =
        e.player === p && e.phase === PHASE_MAIN1 && prompt?.to_bp && !e.battleProtected?.[1 - p]
          ? own.reduce(
              (sum, x) =>
                sum +
                (!face(x) || !(x.position & POS_FACEUP_ATTACK) || x.is_disabled || !opens(x)
                  ? 0
                  : name(x) === 'Goblin Attack Force'
                    ? 1000
                    : (name(x) === 'Andro Sphinx' || name(x) === 'Sphinx Teleia') &&
                        x.status & STATUS_SUMMONED_THIS_TURN
                      ? 1500
                      : 0),
              0
            )
          : 0;
      if (unlock && !chain && theirs + unlock >= 1000 && theirs + unlock > ours + 300) return 80;
      return theirs >= 700 && theirs > ours + 300 ? (chain ? 88 : 80) : -1;
    }
    // Wall of Revealing Light (0 of 1972): on their turn before battle, when their face-up attackers outclass ours. The
    // amount is wallPayment's (duel.js ANNOUNCE_NUMBER): enough to stop their strongest one, keeping 1000 LP.
    if (cardName === 'Wall of Revealing Light') {
      if (
        back.some(x => face(x) && name(x) === cardName) ||
        !theirTurn ||
        (e.phase >= PHASE_BATTLE_START && e.attackCard)
      )
        return -1;
      const foes = enemy.filter(x => face(x) && x.position & POS_FACEUP_ATTACK && !attackBlocked(x, 1 - p)).map(atk);
      if (!foes.length) return -1;
      const need = Math.ceil(Math.max(...foes) / 1000) * 1000;
      return e.lp[p] - need >= 1000 && Math.max(...foes) > Math.max(0, ...own.filter(face).map(power)) ? 85 : -1;
    }
    // Anti-Spell Fragrance (Trap Control: 0 of 1241): it slows the opponent's Spells; flip it on their turn while we
    // hold at most one Spell ourselves.
    if (cardName === 'Anti-Spell Fragrance')
      return !theirTurn ||
        [...back, ...theirBack].some(x => face(x) && name(x) === cardName) ||
        hand.filter(x => data(x).type & TYPE_SPELL).length > 1
        ? -1
        : 70;
    // Shield Crush, Chaos Sorcerer: removal. Shield Crush goes through removalScore (removalNames); Chaos Sorcerer
    // (6 decks, 0 of 766) banishes their best face-up monster, unless its own attack would take that one anyway.
    if (cardName === 'Chaos Sorcerer' && c.location === L.MZONE) {
      const self = own.find(x => same(x, c)) || c;
      const prey = enemy
        .filter(
          x => face(x) && !reservedForRemoval(x) && removalAffects(c, x, cardName, { destroy: false, targeting: true })
        )
        .sort((a, b) => targetValue(b) - targetValue(a))[0];
      if (!prey) return -1;
      const swing = remainingAttackers().some(attacker => same(attacker, self)),
        beats = prey.position & POS_FACEUP_ATTACK ? atk(self) > atk(prey) : atk(self) > def(prey);
      // Spending its attack on a Sheep Token or a 1400 body is a loss; after battle (Main Phase 2) the banish is free.
      if (!swing) return 95;
      return targetValue(prey) < 1500 ||
        (enemy.length === 1 && beats && !resilient(prey, self) && targetValue(prey) < 2500)
        ? -1
        : 95;
    }
    // Gear Golem (0 of 703): 800 LP for a direct attack, worth it with an ATK boost (7 Completed, Limiter Removal) or for game.
    if (cardName === 'Gear Golem the Moving Fortress' && c.location === L.MZONE) {
      const self = own.find(x => same(x, c)) || c;
      if (
        !ownTurn ||
        !face(self) ||
        !(self.position & POS_FACEUP_ATTACK) ||
        self.attack_disabled ||
        self.attack_count ||
        attackBlocked(self, p) ||
        !enemy.length ||
        e.lp[p] <= 1800
      )
        return -1;
      const hit = battleDamage(atk(self), p);
      return hit >= e.lp[1 - p] ? 110 : hit >= 1300 ? 75 : -1;
    }
    // Rivalry of Warlords (0 of 438): each player keeps one Type of face-up monster. Worth it when they lose more.
    if (cardName === 'Rivalry of Warlords') {
      if ([...back, ...theirBack].some(x => face(x) && name(x) === cardName)) return -1;
      const loss = list => {
        const byRace = new Map();
        for (const x of list.filter(face)) byRace.set(race(x), (byRace.get(race(x)) || 0) + targetValue(x));
        const totals = [...byRace.values()];
        return totals.reduce((sum, x) => sum + x, 0) - Math.max(0, ...totals);
      };
      return loss(enemy) >= loss(own) + 1000 ? 85 : -1;
    }
    // Needle Ceiling (0 of 775): destroys every face-up monster once 4 are on the field.
    if (cardName === 'Needle Ceiling')
      return faceValue(enemy) >= Math.max(2000, faceValue(own) + 1500) ? (chain ? 90 : 80) : -1;
    // Bottomless Shifting Sand (2 of 874): destroys the highest-ATK face-up monsters at the end of their turn. Flip it
    // during their turn when those are theirs alone.
    if (cardName === 'Bottomless Shifting Sand') {
      if (
        !theirTurn ||
        e.phase < PHASE_BATTLE_START ||
        e.phase >= PHASE_END ||
        back.some(x => face(x) && name(x) === cardName)
      )
        return -1;
      const top = Math.max(0, ...[...own, ...enemy].filter(face).map(atk));
      return top >= 1500 && !own.some(x => face(x) && atk(x) === top) ? 85 : -1;
    }
    if (cardName === 'Marshmallon Glasses')
      return own.some(x => name(x) === 'Marshmallon') &&
        !back.some(x => face(x) && name(x) === cardName) &&
        enemy.length
        ? 75
        : -1;
    // Thunder of Ruler (their Standby Phase): skip their Battle Phase when it would hurt us.
    if (cardName === 'Thunder of Ruler')
      return chain &&
        theirTurn &&
        e.phase === PHASE_STANDBY &&
        (danger || enemy.some(x => known(x) && power(x) > Math.max(0, ...own.map(power))))
        ? 90
        : -1;
    // Magic Drain (0 of 290): a Counter Trap like Magic Jammer, against an opponent's Spell Card.
    if (cardName === 'Magic Drain') {
      const link = lastLink();
      return chain &&
        link &&
        !link.inactive &&
        link.player === 1 - p &&
        e.data[link.code]?.type & TYPE_SPELL &&
        e.lp[p] > 1000
        ? 95
        : -1;
    }
    // Horn of Heaven: Tribute 1 of ours to negate their Summon, only for a monster worth that card and the Horn (a 330-duel
    // check: negating every Summon cost Sussyboy 6 wins).
    if (cardName === 'Horn of Heaven') {
      if (!chain || e.chainDepth || e.summoningPlayer !== 1 - p) return -1;
      const fodder = Math.min(Infinity, ...own.map(expendable)),
        summoned = enemy.find(x => (e.lastSummoned || []).some(summonedCard => same(x, summonedCard)));
      // Dandylion deck review (Xaddgx, 2026-12-08): a Token or Dandylion (two Tokens when it goes) is a free Tribute, so the
      // Horn is a 1-for-1 against any real monster: 1400 instead of 2000 (it held 57 of 68 chances with Fluff Tokens up).
      const free = own.some(x => data(x).type & TYPE_TOKEN || (name(x) === 'Dandylion' && effectsEnabled(p)));
      return Number.isFinite(fodder) &&
        fodder <= 1200 &&
        (summoned ? targetValue(summoned) : 1500) >= (free ? 1400 : Math.max(2000, fodder + 1200))
        ? 90
        : -1;
    }
    // Chain Destruction: thins their copies of a summoned monster with 2000 or less ATK; never ours.
    if (cardName === 'Chain Destruction')
      return chain &&
        (e.lastSummoned || []).some(
          x =>
            x.controller === 1 - p && enemy.some(monster => same(x, monster) && face(monster) && atk(monster) <= 2000)
        )
        ? 75
        : -1;
    // My Body as a Shield: 1500 LP to negate removal that would destroy our monsters worth more.
    if (cardName === 'My Body as a Shield') {
      const link = lastLink();
      if (!chain || !link || link.inactive || link.player !== 1 - p || e.lp[p] <= 2500) return -1;
      const text = e.cards.get(link.code)?.desc || '';
      if (!/destroy/i.test(text)) return -1;
      const hit = /destroy all/i.test(text)
        ? faceValue(own) + own.filter(x => !face(x)).length * 800
        : (link.targets || [])
            .filter(target => target.controller === p && target.location === L.MZONE)
            .reduce((sum, target) => sum + targetValue(target), 0);
      return hit >= 2000 ? 100 : -1;
    }
    // Cloning: a Clone Token of the monster they Normal Summoned.
    if (cardName === 'Cloning')
      return chain &&
        own.length < 5 &&
        (e.lastSummoned || []).some(
          x =>
            x.controller === 1 - p && enemy.some(monster => same(x, monster) && face(monster) && atk(monster) >= 1500)
        )
        ? 85
        : -1;
    if (cardName === 'Nutrient Z') return chain && healingAllowed(p) ? 100 : -1;
    // Exarion Universe: -400 ATK for piercing, only when it still beats the defender.
    if (cardName === 'Exarion Universe') {
      const self = own.find(x => same(x, c)),
        defender = enemy.find(x => same(x, e.attackTarget));
      return self &&
        defender &&
        same(self, e.attackCard) &&
        !(defender.position & POS_FACEUP_ATTACK) &&
        atk(self) - 400 > power(defender)
        ? 80
        : -1;
    }
    // Injection Fairy Lily: 2000 LP for +3000 ATK in a battle it would otherwise not win.
    if (cardName === 'Injection Fairy Lily') {
      const self = own.find(x => same(x, c)),
        foe = self && enemy.find(x => same(x, same(self, e.attackCard) ? e.attackTarget : e.attackCard));
      // flag Dec 7 (95b1aeeaed, cd586d0498): its effect works in either position (official text: "when this card battles"),
      // but ATK decides nothing for a Defense Position monster: 2000 LP were paid for no change in the battle.
      if (!self || !foe || e.lp[p] <= 3000 || !(self.position & POS_FACEUP_ATTACK)) return -1;
      const guard = foe.position & POS_FACEUP_ATTACK ? atk(foe) : def(foe);
      return atk(self) <= guard && atk(self) + 3000 > guard ? 95 : -1;
    }
    // Order to Smash: Tribute a Level 2 or lower Normal Monster of ours to destroy up to 2 of their Spells/Traps.
    if (cardName === 'Order to Smash') {
      // An Order to Smash already in our chain destroys 2 of their Spells/Traps first: count only what it leaves.
      const pending = (e.activeChain || []).filter(
        link => !link.inactive && link.player === p && e.name(link.code) === 'Order to Smash'
      ).length;
      const fodder = smashFodder()[0],
        rows = theirBack.filter(x => x.location === L.SZONE).length - 2 * pending;
      return fodder && rows > 0 && (rows >= 2 || expendable(fodder) < 800) ? 80 : -1;
    }
    // Summoner Monk: discard a Spell for a Level 4 monster from the Deck.
    // Sergei Ivanoff deck review (Xaddgx's list), 2026-12-08: it asked for a Spell worth under 1200, but every Spell counts
    // 1600 or more, so the effect was refused all 78 times it was offered in 60 duels. Any Spell but the ones Monk keeps
    // (monkSpellLoss) is worth a 2000+ ATK body from the Deck. Our effects negated (Skill Drain): refused above.
    if (cardName === 'Summoner Monk' && c.location === L.MZONE) {
      const spells = hand.filter(x => data(x).type & TYPE_SPELL);
      return ownTurn &&
        own.length < 5 &&
        spells.length &&
        Math.min(...spells.map(monkSpellLoss)) <= (e.cpuReviewRules?.sergeiMonk?.[p] === false ? -1 : 1600) &&
        q(p, L.DECK).some(x => data(x).type & TYPE_MONSTER && lvl(x) === 4 && specialOk(x) !== false)
        ? 75
        : -1;
    }
    // Begone, Knave!: bounces any monster that deals battle damage; worth it when their attackers are the bigger ones.
    if (cardName === 'Begone, Knave!')
      return theirTurn &&
        !back.some(x => face(x) && name(x) === cardName) &&
        Math.max(0, ...enemy.filter(face).map(atk)) > Math.max(0, ...own.filter(face).map(atk))
        ? 70
        : -1;
    // Different Dimension Capsule: a tutor that arrives two turns later; on our turn with a thin hand.
    if (cardName === 'Different Dimension Capsule')
      return ownTurn && e.phase === PHASE_MAIN1 && hand.length <= 3 ? 60 : -1;
    // A Feint Plan (0 of 5244): on their Battle Phase, before an attack, when every monster we have is Set.
    if (cardName === 'A Feint Plan')
      return chain &&
        theirTurn &&
        e.phase === PHASE_BATTLE_START &&
        !e.attackCard &&
        own.length &&
        own.every(x => !face(x)) &&
        enemy.some(x => face(x) && x.position & POS_FACEUP_ATTACK && !attackBlocked(x, 1 - p))
        ? 80
        : -1;
    // Dragon's Gunfire (0 of 689): legal only with a Dragon of ours; 800 damage (the first option) or a 800 DEF kill.
    if (cardName === "Dragon's Gunfire") return 80;
    // Trap Dustshoot (0 of 95): legal only while they hold 4 or more cards.
    if (cardName === 'Trap Dustshoot') return 75;
    // Terraforming: a Field Spell from the Deck when we have none (deck_policy keeps its Pandemonium rule).
    if (cardName === 'Terraforming')
      return q(p, L.DECK).some(x => data(x).type & TYPE_FIELD) &&
        !back.some(x => face(x) && data(x).type & TYPE_FIELD && x.controller === p) &&
        !hand.some(x => data(x).type & TYPE_FIELD)
        ? 80
        : -1;
    return undefined;
  }
  // Soul Hunter deck review, 2026-12-08 (Xaddgx's T1/T2/T3 "Soul" decks, Discord). None of these had a rule: in 180 traced
  // duels Soul Taker (0 of 2000 offers), Soul Absorption, Frozen Soul, Soul Reversal, Soul Demolition and Beast Soul Swap were
  // never activated (null refuses "destroy" text and passes chain windows). The deck plays every "Soul" card it can; these
  // still only fire where the card does something. null = no rule here.
  // Soul cards (Soul Taker, Soul Absorption, Frozen Soul, Soul Reversal, Soul Demolition, Beast Soul Swap, Possessed Dark Soul, Soul Resurrection ...): activation score, null = no rule here.
  function soulCardValue(c, cardName, chain) {
    const absorbing = () => back.some(x => face(x) && !x.is_disabled && name(x) === 'Soul Absorption');
    const mainOwn = ownTurn && (e.phase === PHASE_MAIN1 || e.phase === PHASE_MAIN2);
    // Soul Taker: destroy their face-up monster, they gain 1000. For one stronger than every attacker of ours (Xaddgx: "if it
    // cannot use something as tribute, and it is stronger"), or one worth far more than the LP. Not the monster our Soul
    // Exchange already takes this turn.
    if (cardName === 'Soul Taker') {
      if (chain || !mainOwn) return -1;
      const taken = soulExchanged(),
        prey = enemy
          .filter(
            monster =>
              face(monster) &&
              !(taken && same(monster, taken)) &&
              removalAffects(c, monster, cardName, { destroy: true, targeting: true })
          )
          .sort((a, b) => targetValue(b) - targetValue(a))[0];
      if (!prey) return -1;
      const best = Math.max(0, ...own.filter(x => face(x) && x.position & POS_FACEUP_ATTACK).map(atk)),
        wall = prey.position & POS_FACEUP_ATTACK ? atk(prey) : (prey.defense ?? 0);
      return (wall >= best && targetValue(prey) >= 1200) || targetValue(prey) >= 2400 ? 88 : -1;
    }
    // Soul Absorption (Continuous): 500 LP per banished card, theirs too. Up early while the back row has room.
    if (cardName === 'Soul Absorption') {
      if ((chain && c.location === L.HAND) || !ownTurn || face(c) || back.some(x => face(x) && name(x) === cardName))
        return -1;
      return back.filter(x => x.sequence < 5 && !same(x, c)).length <= 2 ? 62 : -1;
    }
    // Frozen Soul (2000+ LP behind, the core checks): they skip their next Battle Phase. Before their attacks, from our End
    // Phase to their Main Phase 1 (on their Battle Phase it would only skip the one after), when their board hits us.
    if (cardName === 'Frozen Soul') {
      if (!((theirTurn && e.phase < PHASE_BATTLE_START) || (ownTurn && e.phase === PHASE_END))) return -1;
      return enemy.some(x => face(x) && atk(x) > 0) && incomingDamage(null, false) >= 800 ? 86 : -1;
    }
    // Soul Reversal: a Flip monster from our GY to the top of the Deck, so our next draw is a known Cyber Jar / Morphing Jar.
    // At their End Phase when Set, or in our Main Phase 2 from the hand.
    if (cardName === 'Soul Reversal') {
      if (!grave.some(x => data(x).type & TYPE_FLIP && data(x).type & TYPE_MONSTER) || myDeck < 2) return -1;
      return (chain && theirTurn && e.phase === PHASE_END) || (!chain && ownTurn && e.phase === PHASE_MAIN2) ? 72 : -1;
    }
    // Soul Demolition (Continuous Trap): with a face-up Fiend of ours, pay 500: each player banishes a monster from the other's GY.
    // Worth it when their best GY monster is worth more than ours (they pick ours), or for 1000 LP under Soul Absorption.
    if (cardName === 'Soul Demolition') {
      const fiend = own.some(x => face(x) && race(x) === 'Fiend'),
        graveWorth = x => Math.max(atk(x), def(x)),
        theirs = Math.max(
          0,
          ...q(1 - p, L.GRAVE)
            .filter(x => data(x).type & TYPE_MONSTER)
            .map(graveWorth)
        ),
        mine = Math.max(0, ...grave.filter(x => data(x).type & TYPE_MONSTER).map(graveWorth));
      const worth =
        e.lp[p] > 2000 &&
        q(1 - p, L.GRAVE).some(x => data(x).type & TYPE_MONSTER) &&
        ((theirs >= 1500 && theirs >= mine) || absorbing());
      if (!face(c)) return chain && ((theirTurn && e.phase === PHASE_END) || (worth && fiend)) ? 60 : -1;
      if (!fiend || !worth || (e.activationCounts?.get(`${e.turn}:${p}:${c.code}`) || 0) >= 1) return -1;
      return (theirTurn && chain) || (mainOwn && !chain) ? 74 : -1;
    }
    // Beast Soul Swap: our face-up Beast back to the hand, then a Beast of its Level from the hand (that one again too). It
    // saves a Beast their removal targets or that loses the battle it is in.
    if (cardName === 'Beast Soul Swap') {
      if (!chain || !theirTurn) return -1;
      const beasts = own.filter(x => face(x) && race(x) === 'Beast');
      const aimed = beasts.some(x =>
        (e.activeChain || []).some(
          link => !link.inactive && link.player !== p && (link.targets || []).some(target => same(target, x))
        )
      );
      const losing =
        e.attackCard?.controller === 1 - p &&
        !e.inDamageStep &&
        beasts.some(
          x =>
            same(x, e.attackTarget) && combatPower(e.attackCard, x) > (x.position & POS_FACEUP_ATTACK ? atk(x) : def(x))
        );
      return aimed || losing ? 85 : -1;
    }
    // Possessed Dark Soul Tributes itself to take every face-up Level 3 or lower monster of theirs (the core checks the zones).
    if (cardName === 'Possessed Dark Soul' && c.location === L.MZONE) {
      if (chain || !mainOwn) return -1;
      const prey = enemy.filter(
        x => face(x) && data(x).type & TYPE_MONSTER && lvl(x) > 0 && lvl(x) <= 3 && !(data(x).type & TYPE_TOKEN)
      );
      return prey.length >= 2 || prey.reduce((sum, x) => sum + targetValue(x), 0) >= 1600 ? 84 : -1;
    }
    // Soul Resurrection: a Normal Monster from our GY in Defense Position (Lord of the Lamp, Invader from Another Dimension).
    // Offered 954 times in 40 traced duels of the T2 list and never used. At their End Phase, or in front of a direct attack.
    if (cardName === 'Soul Resurrection') {
      if (
        !chain ||
        !theirTurn ||
        own.length >= 5 ||
        !grave.some(x => (data(x).type & TYPE_NORMAL_MONSTER) === TYPE_NORMAL_MONSTER)
      )
        return -1;
      const direct =
        e.attackCard?.controller === 1 - p && !e.attackTarget && !e.inDamageStep && atk(e.attackCard) >= 1000;
      return e.phase === PHASE_END || direct ? 70 : -1;
    }
    // Card of Safe Return goes up before the revival it pays for (Xaddgx: "before using Soul Charge or Monster Reborn").
    if (
      cardName === 'Card of Safe Return' &&
      !chain &&
      mainOwn &&
      myDeck > 8 &&
      !face(c) &&
      hand.some(x => ['Soul Charge', 'Monster Reborn', 'Premature Burial', 'Call of the Haunted'].includes(name(x))) &&
      grave.some(x => data(x).type & TYPE_MONSTER && !exodiaPieces.has(x.code)) &&
      back.filter(x => x.sequence < 5 && !same(x, c)).length <= 3
    )
      return 99;
    return null;
  }
  // Per-card activation rules: should the CPU activate card or effect `c` now (`chain` = answering a chain link)? Returns a
  // score (-1 = no; roughly 60 to 150 = yes, higher is more urgent) or null for no opinion (the generic scoring takes over).
  // A long list of `if (cardName === 'Card name')` blocks, most specific and most dated first; the shared checks (negation, protected
  // boards, equips, Exodia pieces) sit between them. Ends by handing the rest to the generic text-based guesses.
  function activationValue(c, chain = false) {
    const cardName = name(c),
      cardData = data(c),
      spell = !!(cardData.type & TYPE_SPELL),
      text = e.cards.get(c.code)?.desc || '';
    // The game's own custom coin toss Spell: its policy lives in custom-card-policy.js.
    if (c.code === COIN_TOSS_SPELL) return coinSpellValue(e, p, L);
    // Tower of Babel itself (a Continuous Trap): flip it at the first chance, since only Spells activated while it is
    // face-up count. Not when a Tower is already up, and not while you hold 3 or more Spells yourself, which would
    // mostly punish you.
    if (cardName === 'Tower of Babel' && e.cpuReviewRules?.babel !== false)
      return [...back, ...theirBack].some(x => face(x) && name(x) === cardName) ||
        hand.filter(x => data(x).type & TYPE_SPELL).length >= 3
        ? -1
        : 70;
    // Stealth Bird (Flip: burns 1000): flip it unless it can attack profitably this turn.
    if (cardName === 'Stealth Bird')
      return chain
        ? 85
        : remainingAttackers().some(attacker => same(attacker, c)) &&
            (!enemy.length || enemy.some(defender => face(defender) && atk(c) > power(defender)))
          ? -1
          : 85;
    // Pacman deck review, 2026-11-30 (Araw): a face-up flip-loop monster attacks first, on an empty board too, and turns
    // face-down in Main Phase 2. In Main Phase 1 it waits whenever a Battle Phase is still to come: a later flip may clear
    // the board for its attack (Des Lacooda went face-down before Medusa Worm destroyed the last monster), and going
    // face-down earlier gains nothing. With no rule, Golem Sentry and Medusa Worm (on an empty board) stayed face-up, and
    // the generic "draw" guess turned Des Lacooda face-down in Main Phase 1 every turn, so it never attacked. The flip
    // triggers themselves are left alone.
    if (
      FLIP_LOOPERS.includes(cardName) &&
      c.location === L.MZONE &&
      (!chain || /face-down/i.test(e.description?.(c.description) || ''))
    ) {
      const self = own.find(x => same(x, c)) || c;
      if (chain || e.player !== p || !face(self)) return -1;
      return e.phase === PHASE_MAIN1 && !openingTurn && prompt?.to_bp !== false ? -1 : 82;
    }
    // flag Dec 7 (ca5bf71f41): once face-up, Ordeal of a Traveler's own trigger on each attack was answered "no" (the check
    // for a face-up copy found the card itself), so it never sent an attacker back. Its trigger fires on every attack.
    if (cardName === 'Ordeal of a Traveler' && face(c) && c.location === L.SZONE)
      return e.player !== p && hand.length ? 82 : -1;
    if (replayRule('persistent_defense') && cardName === 'Ordeal of a Traveler')
      return chain &&
        e.player !== p &&
        e.phase === PHASE_BATTLE_START &&
        !e.inDamageStep &&
        e.attackCard?.controller === 1 - p &&
        hand.length &&
        !back.some(x => face(x) && name(x) === cardName)
        ? 82
        : -1;
    // Creature Swap: give our cheapest monster for their best, only when what we get is worth clearly more than what we give.
    if (replayRule('swap_value') && cardName === 'Creature Swap') {
      if (swapFlipFirst()) return -1; // flag Dec 8
      // A Magical Scientist Fusion goes back to our Extra Deck at the End Phase: handing it over costs nothing (2026-11-22).
      // Never Stealth Bird: they flip it for 1000 every turn (Mushroom Man deck review, 2026-11-30, game 10: 7000 burn).
      const cheap =
        own.find(x => e.returnsAtEnd?.(x)) ||
        own
          .filter(x => !resilient(x) && name(x) !== 'Stealth Bird')
          .sort((a, b) => Math.max(atk(a), a.defense ?? 0) - Math.max(atk(b), b.defense ?? 0))[0];
      if (e.cpuReviewRules?.swapForecast !== false) {
        const obtained = Math.min(...enemy.map(x => (known(x) ? controlledAttack(x) : 900)));
        // A face-up Spirit handed over goes back to our hand at this End Phase: it costs nothing
        // (the spirit-swap combo summons one for exactly this). The targeting rule hands it over first.
        const spiritGift = own.find(
          x =>
            face(x) &&
            data(x).type & TYPE_SPIRIT &&
            effectsEnabled(p) &&
            !x.is_disabled &&
            !back.some(backCard => enabled(backCard) && name(backCard) === 'Spiritual Energy Settle Machine')
        );
        if (spiritGift && e.player === p && e.phase < PHASE_END) return enemy.length && obtained > 500 ? 88 : -1;
        // Mushroom Man deck review, 2026-11-30: our face-up Mushroom Man #2 burns whoever holds it, so handing it over costs
        // nothing either (the targeting rule gives it first).
        if (own.some(x => face(x) && name(x) === 'Mushroom Man #2') && e.player === p && e.phase < PHASE_END)
          return enemy.length && obtained > 500 ? 88 : -1;
        const given = cheap ? (e.returnsAtEnd?.(cheap) ? 0 : controlledAttack(cheap, 1 - p)) : Infinity;
        // Dandylion deck review (2026-12-08): against a lone monster the Swap takes it, Share the Pain only sends it: Swap first.
        if (swapTokenFirst()) return -1;
        return cheap && enemy.length && obtained > given + 500
          ? enemy.length === 1 && has(hand, 'Share the Pain')
            ? 92
            : 88
          : -1;
      }
      const floor = Math.min(...enemy.map(x => (known(x) ? Math.max(controlledAttack(x), x.defense ?? 0) : 900)));
      return cheap && enemy.length && floor > Math.max(atk(cheap), cheap.defense ?? 0) + 500 ? 88 : -1;
    }
    // Soul Exchange is never activated here: it costs the Battle Phase, so only combo lines (cpu-combos.js) use it.
    if (cardName === 'Soul Exchange') return -1; // Only as a planned line: it costs the Battle Phase.
    const soulRule = soulCardValue(c, cardName, chain);
    if (soulRule !== null) return soulRule;
    // Skilled White Magician: only when Buster Blader can be summoned from somewhere.
    if (cardName === 'Skilled White Magician')
      return q(p, L.DECK)
        .concat(hand, grave)
        .some(x => name(x) === 'Buster Blader')
        ? 85
        : -1;
    // Fairy deck review (2026-11-21). With no rule these three were never used: null refused Freed's "destroy" and passed
    // Solar Ray in every one of its 1336 chain windows; D.D. Warrior Lady said yes to every banish, even of a monster
    // the battle destroyed anyway. Freed banishes 2 LIGHT monsters (its target pick takes them from the GY first) to
    // destroy a face-up monster with more ATK: only with 2 in the GY, never by spending our field.
    if (cardName === 'Freed the Brave Wanderer' && c.location === L.MZONE) {
      const self = own.find(x => same(x, c)) || c,
        light = grave.filter(x => data(x).type & TYPE_MONSTER && hasAttribute(x, 'LIGHT')).length;
      return light >= 2 &&
        enemy.some(
          x => face(x) && atk(x) > atk(self) && removalAffects(c, x, cardName, { destroy: true, targeting: true })
        )
        ? 95
        : -1;
    }
    // Solar Ray: 600 per face-up LIGHT monster we control. Fire for lethal, before removal takes our LIGHT monsters or
    // the Ray itself, when a LIGHT monster loses the battle it is in, or at their End Phase with 2 or more.
    if (cardName === 'Solar Ray') {
      const lights = own.filter(x => face(x) && hasAttribute(x, 'LIGHT')),
        burn = 600 * lights.length;
      if (!lights.length) return -1;
      if (burn >= e.lp[1 - p]) return 130;
      // A single LIGHT monster lost to removal is not worth spending the Ray for 600; the Ray itself under fire is.
      const links = (e.activeChain || []).filter(link => !link.inactive && link.player !== p);
      const rayHit = links.some(
        link =>
          (link.targets || []).some(target => same(target, c)) ||
          /destroy all (?:Spell|cards)|return all (?:Spell|cards)/i.test(e.cards.get(link.code)?.desc || '')
      );
      const lightsHit = links.some(
        link =>
          /(destroy|banish|return) all/i.test(e.cards.get(link.code)?.desc || '') ||
          (link.targets || []).some(target => lights.some(x => same(x, target)))
      );
      if (chain && (rayHit || (lightsHit && lights.length >= 2))) return 100;
      const attacker =
          e.player !== p && e.attackCard?.controller === 1 - p ? enemy.find(x => same(x, e.attackCard)) : null,
        defender = attacker && lights.find(x => same(x, e.attackTarget));
      if (
        chain &&
        defender &&
        lights.length >= 2 &&
        face(attacker) &&
        atk(attacker) > power(defender) &&
        !battleProof(defender, attacker)
      )
        return 95;
      return e.player !== p && e.phase === PHASE_END && lights.length >= 2 ? 80 : -1;
    }
    // D.D. Warrior Lady banishes the monster she battled and herself, after damage calculation. Worth it when she is lost
    // anyway, the other monster survives the battle and is worth her, or it would trigger on being destroyed (Sangan,
    // Mystic Tomato); not when the battle destroys it and leaves her standing.
    if (cardName === 'D.D. Warrior Lady') {
      const mine = x => x && x.controller === p,
        warriorLady = [e.attackCard, e.attackTarget].find(
          x => mine(x) && name(own.find(monster => same(monster, x)) || {}) === cardName
        );
      const live = warriorLady && own.find(monster => same(monster, warriorLady)),
        foeRef = warriorLady && (same(warriorLady, e.attackCard) ? e.attackTarget : e.attackCard),
        foe = foeRef && enemy.find(monster => same(monster, foeRef));
      if (!live || !foe) return null;
      const attacking = same(warriorLady, e.attackCard),
        foeAttack = atk(foe),
        ladyAttack = atk(live);
      const ddDies = attacking
        ? !!(foe.position & POS_FACEUP_ATTACK) && foeAttack >= ladyAttack
        : live.position & POS_FACEUP_ATTACK
          ? foeAttack >= ladyAttack
          : foeAttack > def(live);
      const foeDies =
        !resilient(foe, attacking ? live : null) &&
        (attacking
          ? foe.position & POS_FACEUP_ATTACK
            ? ladyAttack >= foeAttack
            : ladyAttack > def(foe)
          : !!(live.position & POS_FACEUP_ATTACK) && ladyAttack >= foeAttack);
      // Only its own "when/if this card is destroyed / sent to the GY" trigger counts: any "destroyed" matched Relinquished's "would
      // be destroyed by battle", so she banished a 0/0 Relinquished the battle was destroying anyway and left the field empty
      // (D.D. Warrior Lady deck review, 2026-12-08, T1 game 01).
      const floats =
        face(foe) &&
        enabled(foe) &&
        (battleFloaters.has(name(foe)) ||
          /(?:When|If) this (?:card|face-up card) (?:is|was) (?:destroyed|sent (?:from the field )?to the (?:GY|Graveyard))/i.test(
            e.cards.get(foe.code)?.desc || ''
          ));
      // flag Dec 11 (931bca54): defending and still standing, she waits for a better attacker still to come (she banished a
      // Shining Angel that only bounced off her, then Chaos Sorcerer and Breaker attacked directly).
      if (
        !ddDies &&
        !foeDies &&
        !attacking &&
        e.player !== p &&
        enemy.some(
          x =>
            !same(x, foe) &&
            face(x) &&
            x.position & POS_FACEUP_ATTACK &&
            !x.attack_disabled &&
            !(x.attack_count > 0) &&
            !attackBlocked(x, 1 - p) &&
            targetValue(x) > targetValue(foe)
        )
      )
        return -1;
      return ddDies || (!foeDies && targetValue(foe) >= targetValue(live) - 300) || (foeDies && floats) ? 90 : -1;
    }
    // Skill Drain's own-drawback handling (ownDrainValue), then the Tier 4 and Soul card rules.
    if (cardName === 'Skill Drain') {
      const own = ownDrainValue(chain);
      if (own !== null) return own;
    }
    const t4Rule = t4Review ? tier4ReviewRule(c, cardName, chain) : undefined;
    if (t4Rule !== undefined) return t4Rule;
    // Search/summon cards: only when the Deck has a body worth taking.
    if (replayRule('summon_resources')) {
      if (cardName === 'Reasoning')
        return own.length < 5 &&
          q(p, L.DECK).some(
            x => data(x).type & TYPE_MONSTER && !(data(x).type & TYPE_FUSION_OR_RITUAL) && summonScore(x) >= 0
          )
          ? 85
          : -1;
      if (cardName === 'Reinforcement of the Army')
        return q(p, L.DECK).some(x => race(x) === 'Warrior' && effectiveLevel(x, true) <= 4) ? 90 : -1;
      if (cardName === 'Skilled Dark Magician')
        return q(p, L.DECK)
          .concat(hand, grave)
          .some(
            x => name(x) === 'Dark Magician' && projectedAttack(x) > atk(own.find(monster => same(monster, c)) || c)
          )
          ? 85
          : -1;
    }
    // Share the Pain: only when the cheapest monster we give is worth far less than every monster of theirs.
    if (replayRule('efficient_sacrifice') && cardName === 'Share the Pain') {
      const cheap = own.filter(x => !resilient(x)).sort((a, b) => sharePainPrice(a) - sharePainPrice(b))[0];
      return cheap && enemy.length && enemy.every(x => known(x) && targetValue(x) > sharePainPrice(cheap) + 600)
        ? 88
        : -1;
    }
    // Combat Traps wait for a real attack instead of being flipped in the Main Phase.
    if (
      replayRule('hold_combat_traps') &&
      ['Kunai with Chain', 'Energy Drain', 'Metalmorph'].includes(cardName) &&
      c.location === L.SZONE &&
      !e.attackCard
    )
      return -1;
    // Avatar of The Pot needs a Pot of Greed in hand.
    if (cardName === 'Avatar of The Pot') return has(hand, 'Pot of Greed') && optionalDrawSafe(2) ? 96 : -1;
    if (replayRule('repeat_flip') && cardName === 'Royal Keeper')
      return e.phase >= PHASE_MAIN2 && !enemy.some(x => face(x) && pierce(x, 1 - p)) ? 70 : -1;

    // Do not commit a beneficial equip when only enemy/set monsters can receive it.
    // Face-up/Graveyard effects (including costs and recovery) use their own rules.
    if (
      friendlyEquip(c) &&
      prompt?.summons?.some(
        x => lvl(x) >= 5 && tributeWorth(x) !== false && projectedAttack(x) > Math.max(0, ...own.map(atk))
      )
    )
      return -1;
    if (
      cardName === 'Black Luster Soldier - Envoy of the Beginning' &&
      !enemy.some(x => removalAffects(c, x, cardName, { destroy: false, targeting: true })) &&
      !blsSecondAttack(c)
    )
      return -1;
    if (friendlyEquip(c) && (c.location === L.HAND || (c.location === L.SZONE && !face(c))) && !own.some(face))
      return -1;
    // Main Phase 1 with a summon still to come: an equip waits for a monster that can attack with it, instead of going on
    // a defending wall (PaniK T2 review, 2026-11-19: Dark Energy on a Defense Position Castle of Dark Illusions, then the
    // Archfiend Soldier summoned after it attacked without the 300 ATK it needed).
    if (
      friendlyEquip(c) &&
      c.location === L.HAND &&
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      (prompt?.summons?.length || prompt?.special_summons?.length) &&
      !own.some(x => face(x) && x.position & POS_FACEUP_ATTACK && equipUseful(c, x) && !attackBlocked(x, p))
    )
      return -1;
    // flag/Discord Nov 30b (flag 280b9b2d): the same with a Flip Summon still to come. Against an empty field Stim-Pack and Axe
    // of Despair went on Zombyra the Dark, which cannot attack directly, before Armed Samurai - Ben Kei was flipped up.
    if (
      friendlyEquip(c) &&
      c.location === L.HAND &&
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      prompt?.to_bp &&
      (prompt?.pos_changes || []).some(x => {
        const ours = own.find(monster => same(monster, x));
        return ours && !face(ours) && equipUseful(c, ours);
      }) &&
      !own.some(
        x =>
          face(x) &&
          x.position & POS_FACEUP_ATTACK &&
          equipUseful(c, x) &&
          !attackBlocked(x, p) &&
          (enemy.length || !/cannot attack (?:your opponent )?directly/i.test(e.cards.get(x.code)?.desc || ''))
      )
    )
      return -1;
    // Fish Force deck review round 2, 2026-11-30b (Nazz): Steel Shell, Power of Kaishin and Stim-Pack from the hand in our Main
    // Phase 1 wait for a monster whose bonus wins a battle it would not win without it (or attacks an empty field): Power of
    // Kaishin and Steel Shell both went on a Kappa Avenger that destroyed a Set Rogue Doll (1000 DEF) anyway, Steel Shell and
    // Stim-Pack on Night Lizard before a Set Needle Worm, and Steel Shell then Stim-Pack on Kappa Avenger facing Obelisk.
    {
      const bonus = { 'Steel Shell': 400, 'Power of Kaishin': 300, 'Stim-Pack': 700 }[cardName];
      if (
        bonus &&
        c.location === L.HAND &&
        e.player === p &&
        e.phase === PHASE_MAIN1 &&
        !openingTurn &&
        !battleLocked &&
        prompt?.to_bp === true
      ) {
        const hosts = own.filter(
          x =>
            equipUseful(c, x) &&
            ((face(x) && x.position & POS_FACEUP_ATTACK) || (prompt?.pos_changes || []).some(change => same(change, x)))
        );
        if (!hosts.some(x => attackOpportunity(x, bonus) && (!enemy.length || !attackOpportunity(x, 0)))) return -1;
      }
    }
    if (cardName === 'Bubonic Vermin')
      return optionalMillSafe() && q(p, L.DECK).some(x => name(x) === cardName) ? 85 : -1;
    if (cardName === 'Nimble Momonga')
      return optionalMillSafe() && q(p, L.DECK).some(x => name(x) === cardName) ? 85 : -1;
    if (cardName === 'Cyber Jar') return cyberJarFlipUseful() ? 85 : -1;

    // A Set Waboku about to be destroyed or returned can still be chained in response: use it rather than lose it (user, 2026-11-04).
    if (cardName === 'Waboku' && chain && !face(c) && setCardThreatened(c)) return 95;
    // Blast with Chain destroys a card only when an effect destroys it while equipped: chain it to the opponent's
    // Spell/Trap destruction so it equips first, then trades itself for a card (user, 2026-11-06).
    if (cardName === 'Blast with Chain' && chain && !face(c) && c.location === L.SZONE && blastBait(c)) return 120;
    // Save Waboku for the Battle Phase, including its start/end steps.
    if (
      cardName === 'Waboku' &&
      ![PHASE_BATTLE_START, PHASE_BATTLE_STEP, PHASE_DAMAGE, PHASE_DAMAGE_CAL, PHASE_BATTLE].includes(e.phase)
    )
      return -1;
    // Protect the five actual win-condition pieces, including send-to-GY costs.
    // Never discard Exodia pieces: skip discard effects when the hand would lose a piece or too few other cards are left to discard.
    if (hand.some(x => keptPieces.has(x.code))) {
      const available = hand.filter(x => !same(x, c) && !keptPieces.has(x.code)).length;
      if (['Card Destruction', 'Morphing Jar', 'Fiber Jar'].includes(cardName)) return -1;
      const fixed = {
        'Graceful Charity': 2,
        'Hand Destruction': 2,
        'Dark World Dealings': 1,
        'Magical Stone Excavation': 2,
        'Spell Reproduction': 2
      };
      const match = text.match(/discard (\d+|a|an|one|two|three)\b/i);
      const count =
        fixed[cardName] ??
        (match ? ({ a: 1, an: 1, one: 1, two: 2, three: 3 }[match[1].toLowerCase()] ?? Number(match[1])) : 0);
      if (count > available) return -1;
      if (/discard (?:your|their|the|all(?: the cards in your)?) hand/i.test(text)) return -1;
    }

    // spent: the card's effect comes from the Graveyard or banished zone (a "from the GY" effect, not a hand/field card).
    const spent = c.location === L.GRAVE || c.location === L.REMOVED;
    if (c.is_disabled || (cardData.type & TYPE_MONSTER && !effectsEnabled(p))) return -1;
    // Do not spend removal on an entirely protected board. Check immunity for
    // the source's actual card type (Spell/Trap/monster), not just card text.
    // Removal effects are skipped when nothing of theirs can be affected (all immune or protected).
    const monsterRemovalEffect =
      isRemoval(cardName) ||
      wipes.has(cardName) ||
      cardName === 'Lightning Vortex' ||
      cardName === 'Swords of Revealing Light';
    if (!spent && monsterRemovalEffect && enemy.length && !enemy.some(x => removalAffects(c, x, cardName))) return -1;
    if (
      (cardData.type & TYPE_SPELL && [0, 1].some(side => relic(side, 'spells_no_more'))) ||
      (cardData.type & TYPE_TRAP && trapNegated)
    )
      return -1;
    // Reserve one ordinary S/T slot for cards that leave after resolving. Not for a +1500 Weapon, which is worth more
    // than the open slot: Ethan Shark's Ritual Weapon sat in hand for 5 turns beside a bare Dokurorider facing a Defense
    // wall with 4 Set or Continuous cards out (Ethan Shark deck trace, 2026-11-28).
    // lasting: Continuous/Equip-type cards (and two Trap locks) that occupy a Spell/Trap Zone after resolving.
    const lasting =
      !!(cardData.type & (TYPE_CONTINUOUS | TYPE_EQUIP)) ||
      ['Swords of Revealing Light', "Nightmare's Steelcage"].includes(cardName);
    // Nor Kaiser Colosseum beside a monster of ours: the lock is worth the slot (Mushroom Man deck review, 2026-11-30,
    // game 16: held for 20 turns behind 4 Continuous cards).
    if (
      c.location === L.HAND &&
      cardData.type & TYPE_SPELL_OR_TRAP &&
      !(cardData.type & TYPE_FIELD) &&
      lasting &&
      !(cardName === 'Temple of the Kings' && own.some(x => name(x) === 'Mystical Beast of Serket')) &&
      !(cardName === 'Kaiser Colosseum' && own.length) &&
      !['Ritual Weapon', 'Fusion Weapon'].includes(cardName) &&
      back.filter(x => x.sequence < 5).length >= (e.aiModifiers?.spellTrapZones ?? 5) - 1
    )
      return -1;
    if (cardData.type & TYPE_SPELL_OR_TRAP && attackOnly.has(cardName) && !remainingAttackers().length) return -1;
    if (friendlyEquip(c) && !own.some(x => face(x) && equipUseful(c, x) && !doomed(x) && !equipBreaker(x))) return -1;
    // The Cheerful Coffin: discards monsters to recover them; not when we would lose our only blocker doing it.
    if (cardName === 'The Cheerful Coffin') {
      // Recovery next turn does not replace a blocker needed this turn.
      const body = x =>
        data(x).type & TYPE_MONSTER &&
        !(data(x).type & TYPE_SPSUMMON_FUSION_OR_RITUAL) &&
        (e.cards.get(x.code)?.level || 0) <= 4;
      if (
        !own.length &&
        enemy.some(x => face(x) && x.position & POS_FACEUP_ATTACK && atk(x) > 0) &&
        !hand.some(x => body(x) && handLoss(x) >= -600)
      )
        return -1;
      return hand.some(x => data(x).type & TYPE_MONSTER && handLoss(x) < -600) ? 65 : -1;
    }
    // Obelisk the Tormentor: Tribute 2 monsters to destroy all their monsters: 160 for lethal, 110 when the cleared value beats the cost by 1800.
    if (cardName === 'Obelisk the Tormentor' && c.location === L.MZONE) {
      if (chain || e.player !== p || e.phase !== PHASE_MAIN1 || c.attack_count > 0) return -1;
      const tributeCandidates = own
        .filter(x => !same(x, c) && !x.cannot_be_released)
        .sort((a, b) => expendable(a) - expendable(b));
      // hidden info Dec 1: a Set monster's text is unknown unless the CPU remembers the card.
      const targets = enemy.filter(
        x =>
          !x.is_immune &&
          !(known(x) && /cannot be destroyed by (?:card|monster) effects/i.test(e.cards.get(x.code)?.desc || ''))
      );
      if (tributeCandidates.length < 2 || !targets.length) return -1;
      const tributes = tributeCandidates.slice(0, 2),
        cost = tributes.reduce((sum, x) => sum + Math.max(400, expendable(x)), 0);
      const clearValue = targets.reduce((sum, x) => sum + targetValue(x), 0);
      const postWipeDamage = own
        .filter(
          x =>
            !same(x, c) &&
            !tributes.some(tribute => same(tribute, x)) &&
            face(x) &&
            x.position & POS_FACEUP_ATTACK &&
            !x.attack_disabled &&
            !(x.attack_count > 0) &&
            !attackBlocked(x, p)
        )
        .reduce((sum, x) => sum + atk(x), 0);
      const lethal = theirBack.length === 0 && postWipeDamage >= e.lp[1 - p];
      if (lethal) return 160;
      return clearValue >= cost + 1800 ? 110 : -1;
    }
    // From the Battle Phase only: in the Draw or Main Phase it doubled Machines that then became Fusion Material (behaviour
    // flag a6da310a, 2026-11-22: two Limiter Removals wasted on X-Head Cannon before XY-Dragon Cannon).
    // Limiter Removal: doubles Machine ATK; only in the Battle Phase and only for lethal or to get past a monster.
    if (cardName === 'Limiter Removal') {
      if (e.phase < PHASE_BATTLE_START) return -1;
      const machines = remainingAttackers().filter(x => race(x) === 'Machine');
      const lethal = !enemy.length && machines.reduce((sum, x) => sum + atk(x) * 2, 0) >= e.lp[1 - p];
      const breakthrough = enemy.some(
        monster =>
          known(monster) &&
          !resilient(monster) &&
          machines.some(machine => atk(machine) <= power(monster) && atk(machine) * 2 > power(monster))
      );
      if (!lethal && !breakthrough) return -1;
    }
    // canBattle: we may still attack this turn (our turn, not turn 1, before Main Phase 2, no Battle Phase skip, no protection).
    const canBattle = e.player === p && e.turn > 1 && e.phase < PHASE_MAIN2 && prompt?.to_bp !== false && !battleLocked;
    if (cardName === 'Stop Defense' && !canBattle) return -1;
    // Their face-up lock (Swords of Revealing Light, Messenger of Peace) goes back to the hand too: count the attackers it
    // frees. Trunade stayed at -1 for turns under Swords with 1900 and 2000 ATK attackers held back (Fairy deck trace, 2026-11-21).
    // The last Last Will in hand waits with Rescue Cat for the OTK while that is not ready (cpu-combos rescueCatHold): both
    // copies went on Cyber Jar and a Panda for 2400 beside a held Cat (Rescue Cat OTK deck review, 2026-11-30).
    if (
      cardName === 'Last Will' &&
      !chain &&
      hand.filter(x => name(x) === 'Last Will').length < 2 &&
      combos.rescueCatHold()
    )
      return -1;
    // Ceasefire waits for our face-up Rescue Cat to be used in our Main Phase 1: its two Beasts are one more Effect Monster
    // (it burned 1500 between the two Cats, then the second Cat was not used; same review). Unless the burn already wins.
    if (
      cardName === 'Ceasefire' &&
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      effectsEnabled(p) &&
      own.length <= 4 &&
      q(p, L.DECK).filter(x => data(x).type & TYPE_MONSTER && race(x) === 'Beast' && lvl(x) <= 3).length >= 2 &&
      own.some(x => face(x) && !x.is_disabled && name(x) === 'Rescue Cat') &&
      burnDamage(500 * [...own, ...enemy].filter(x => face(x) && data(x).type & TYPE_EFFECT).length) < e.lp[1 - p]
    )
      return -1;
    // Giant Trunade: returns all Spells/Traps to the hand; only when it frees our attackers (or a Summon) against their back row.
    if (cardName === 'Giant Trunade')
      return canBattle &&
        (activeAttackers(p).length > 0 ||
          own.some(
            x =>
              face(x) &&
              x.position & POS_FACEUP_ATTACK &&
              atk(x) > 0 &&
              !x.attack_disabled &&
              theirBack.some(lock => face(lock) && LOCK.includes(name(lock)) && !attackBlocked(x, p, false, lock))
          ) ||
          (prompt?.special_summons?.length > 0 && prompt?.summons?.length > 0) ||
          // flag Dec 7 (a57bf3dffe): the attacker we are about to Normal Summon counts too: Trunade first, so a Set Trap Hole
          // goes back to their hand before it can meet the summon (it summoned, then Trunaded).
          (prompt?.summons || []).some(
            x => effectiveLevel(x, true) <= 4 && projectedAttack(x) > 0 && attackAllowed(x, false)
          )) &&
        theirBack.length
        ? 90
        : -1;
    // Rite of Spirit revives a Gravekeeper's even under Necrovalley; with no rule it was never used (deck trace, 2026-11-08).
    // Their turn: only to stop lethal or in their End Phase; our turn: an attacker before battle, or a wall in Main Phase 2.
    // Losses showed three slips (deck trace, 2026-11-08): it answered Torrential Tribute on our summon and lost the revived
    // monster to it, revived in their Draw or Main Phase where removal meets it before battle, and chained a second copy
    // onto the only target in the GY.
    if (cardName === 'Rite of Spirit') {
      const links = (e.activeChain || []).filter(link => !link.inactive),
        pending = links.filter(link => link.player === p && e.name(link.code) === 'Rite of Spirit').length;
      if (
        own.length + pending >= 5 ||
        grave.filter(x => data(x).type & TYPE_MONSTER && setMatch(x, SET_GRAVEKEEPERS)).length <= pending
      )
        return -1;
      if (e.player !== p)
        return (incomingBattleDamage() >= e.lp[p] && e.phase >= PHASE_BATTLE_START && e.phase <= PHASE_BATTLE) ||
          e.phase === PHASE_END
          ? 100
          : -1;
      if (links.some(link => link.player !== p)) return -1;
      return canBattle ? 85 : e.phase === PHASE_MAIN2 ? 70 : -1;
    }
    // Ready for Intercepting is Book of Moon for Warrior and Spellcaster monsters (deck trace, 2026-11-08).
    // Only a monster that can still attack this turn uses the flipped target: a just-Set monster cannot (flag 98ae2db9,
    // 2026-11-25: Book of Moon on the player's monster right after the CPU Set its only monster).
    // Our attackers that Book of Moon / Ready for Intercepting could help.
    const moonAttackers = () =>
      activeAttackers(p).filter(
        attacker => !attacker.attack_disabled && !(attacker.attack_count > 0) && attackAllowed(attacker, false)
      );
    if (cardName === 'Ready for Intercepting') {
      const fits = x => ['Warrior', 'Spellcaster'].includes(race(x));
      if (
        e.player !== p &&
        (e.battleProtected?.[p] ||
          (e.activeChain || []).some(link => !link.inactive && link.player === p && attackStops.has(e.name(link.code))))
      )
        return -1;
      const attacker = enemy.find(x => same(x, e.attackCard));
      if (e.player !== p)
        return attacker &&
          fits(attacker) &&
          face(attacker) &&
          attacker.position & POS_FACEUP_ATTACK &&
          attackAllowed(attacker, !own.length) &&
          !reservedForRemoval(attacker)
          ? 95
          : own.some(x => fits(x) && resetValue(x) >= 65) && e.phase === PHASE_END
            ? 70
            : -1;
      return canBattle &&
        enemy.some(
          x =>
            fits(x) &&
            face(x) &&
            x.position & POS_FACEUP_ATTACK &&
            moonAttackers().some(attacker => atk(attacker) > (x.defense ?? 0) && atk(attacker) <= atk(x))
        )
        ? 85
        : own.some(x => fits(x) && resetValue(x) >= 65)
          ? 70
          : -1;
    }
    if (cardName === 'Book of Moon') {
      if (moonRescue()) return 115;
      // Our own Enemy Controller or Kunai with Chain already answers the attack: Book of Moon chained on our Enemy Controller
      // turned the attacker face-down before Enemy Controller resolved on it (flag 14bf6880, 2026-11-28).
      if (
        e.player !== p &&
        (e.battleProtected?.[p] ||
          (e.activeChain || []).some(
            link =>
              !link.inactive &&
              link.player === p &&
              (attackStops.has(e.name(link.code)) ||
                ['Enemy Controller', 'Kunai with Chain'].includes(e.name(link.code)))
          ))
      )
        return -1;
      const attacker = enemy.find(x => same(x, e.attackCard));
      // flag Dec 7 (8a407e842f): Book of Moon went on an 1800 direct attack and a 3000 ATK Beta The Magnet Warrior (with Mask
      // of Brutality, which a face-down turn also removes) hit next. A hit that destroys nothing and is not lethal waits when a
      // stronger attacker (1000+ more ATK) can still attack this turn.
      if (e.player !== p && attacker) {
        const guard = e.attackTarget && own.find(x => same(x, e.attackTarget)),
          hit = combatPower(attacker, guard);
        const lost =
          !!guard &&
          !resilient(guard, attacker) &&
          (guard.position & POS_FACEUP_ATTACK ? hit >= atk(guard) : hit > def(guard));
        const taken = battleDamage(
          guard
            ? guard.position & POS_FACEUP_ATTACK
              ? Math.max(0, hit - atk(guard))
              : pierce(attacker, 1 - p)
                ? Math.max(0, hit - def(guard))
                : 0
            : hit,
          1 - p
        );
        if (
          !lost &&
          taken < e.lp[p] * 0.5 &&
          enemy.some(
            x =>
              !same(x, attacker) &&
              face(x) &&
              x.position & POS_FACEUP_ATTACK &&
              !x.attack_disabled &&
              !(x.attack_count > 0) &&
              !attackBlocked(x, 1 - p) &&
              atk(x) >= hit + 1000
          )
        )
          return -1;
      }
      if (e.player !== p)
        return attacker &&
          face(attacker) &&
          attacker.position & POS_FACEUP_ATTACK &&
          !moonPending(attacker) &&
          attackAllowed(attacker, !own.length) &&
          !reservedForRemoval(attacker)
          ? 95
          : -1;
      // flag Dec 11 (dc3cfe46, edcb2423): not on a monster our own chain already destroys (Old Vindictive Magician, Raigeki Break).
      return canBattle &&
        enemy.some(
          x =>
            !moonPending(x) &&
            !reservedForRemoval(x) &&
            face(x) &&
            x.position & POS_FACEUP_ATTACK &&
            moonAttackers().some(attacker => atk(attacker) > (x.defense ?? 0) && atk(attacker) <= atk(x))
        )
        ? 85
        : own.some(x => !moonPending(x) && resetValue(x) >= 65)
          ? 70
          : -1;
    }
    // Order to Charge (Quick-Play): Tribute our face-up Normal Monster, destroy one of their monsters. With no rule it was
    // Set 53 times in 50 duels and never used (deck trace, 2026-11-17). In answer to removal aimed at the Normal Monster;
    // on their attacker when the attack costs us; on our turn for lethal or a kill worth more than the Tribute.
    if (cardName === 'Order to Charge') {
      const fodder = chargeFodder(),
        prey = fodder.length ? chargePrey(c) : null;
      if (!prey) return -1;
      const cost = chargeCost(fodder[0]),
        gain = targetValue(prey);
      if (chain && fodder.some(x => chargeLost(x) && !same(x, e.attackTarget))) return 95;
      if (e.player !== p) {
        const stopped =
          e.battleProtected?.[p] ||
          (e.activeChain || []).some(link => !link.inactive && link.player === p && attackStops.has(e.name(link.code)));
        const attacked = chargeLost(fodder[0]) && same(fodder[0], e.attackTarget);
        if (
          chain &&
          !stopped &&
          wabokuWorthUsing() &&
          (same(prey, e.attackCard) ? chargeLost(fodder[0]) || gain + 1000 >= cost : attacked)
        )
          return 92;
        return e.phase === PHASE_END && gain >= cost + 800 ? 75 : -1;
      }
      if (canBattle && planDamage([], [prey], [fodder[0]]) >= e.lp[1 - p]) return 120;
      return gain >= cost + 800 && (e.phase === PHASE_MAIN1 || e.phase === PHASE_MAIN2) ? 85 : -1;
    }
    // Silent Doom: a Normal Monster from our GY in face-up Defense Position that cannot attack; never used with no rule
    // (deck trace, 2026-11-17). A wall that cuts their next attack, the Tribute a strong Level 5-8 in hand still needs,
    // or a body for a held Order to Charge to trade for one of theirs.
    if (cardName === 'Silent Doom') {
      const pool = grave.filter(x => normalMonster(x) && specialOk(x));
      if (e.player !== p || own.length >= 5 || !pool.length) return -1;
      const pick = pool.reduce((best, x) => (def(x) > def(best) ? x : best)),
        wall = def(pick);
      const normalLeft = prompt?.summons?.length || prompt?.monster_sets?.length || e.normalSummonTurn?.[p] !== e.turn;
      const need = monster => (effectiveLevel(monster, true) > 6 ? 2 : effectiveLevel(monster, true) > 4 ? 1 : 0);
      if (
        normalLeft &&
        hand.some(
          monster =>
            data(monster).type & TYPE_MONSTER &&
            !(data(monster).type & TYPE_FUSION_OR_RITUAL) &&
            need(monster) === own.length + 1 &&
            ((projectedAttack(monster) >= 1800 && projectedAttack(monster) > threat) || monarchHasTarget(name(monster)))
        )
      )
        return 84;
      const now = nextTurnDamage();
      if (now > 0 && nextTurnDamage(wall) < now) return 82;
      // An empty field after our own Dark Hole: Mako's fresh 1400 ATK attacker took the last 1250 LP while it waited for one.
      if (!own.length && wall >= 1500 && (enemy.length || e.lp[p] <= 4000)) return 78;
      const charge =
        [...hand, ...back].some(x => name(x) === 'Order to Charge' && !same(x, c)) && !chargeFodder().length;
      return charge && enemy.some(x => known(x) && targetValue(x) >= Math.max(atk(pick), wall * 0.5) + 800) ? 80 : -1;
    }
    // Heart of the Underdog: a lasting draw for a deck with Normal Monsters; never used with no rule (deck trace, 2026-11-17).
    // Its Draw Phase draw follows the deck-out guard.
    if (cardName === 'Heart of the Underdog') {
      if (e.phase === PHASE_DRAW) return optionalDrawSafe(1) ? 80 : -1;
      // One copy: a second only burns the Deck faster and takes a Trap's zone (the generic duplicate check comes later).
      if (back.some(x => face(x) && name(x) === cardName && !same(x, c))) return -1;
      const library = q(p, L.DECK),
        normals = library.filter(x => (data(x).type & NORMAL_MONSTER_TOKEN_MASK) === TYPE_NORMAL_MONSTER).length;
      // Exodia's four limbs are Normal Monsters: each one drawn draws again, the dig the deck is built on. GOAT Exodia held it in
      // 2214 of 2215 offers, its 4 limbs short of a fifth of the Deck (T4 review, 2026-11-24).
      const limbs = library.filter(
        x => exodiaPieces.has(x.code) && (data(x).type & NORMAL_MONSTER_TOKEN_MASK) === TYPE_NORMAL_MONSTER
      ).length;
      if (t4Review && e.player === p && limbs >= 2 && myDeck > 8 && back.filter(x => x.sequence < 5).length <= 3)
        return 75;
      return e.player === p &&
        normals >= 3 &&
        normals * 5 >= library.length &&
        myDeck > 8 &&
        back.filter(x => x.sequence < 5).length <= 2
        ? 60
        : -1;
    }
    // Dust Barrier: our face-up Normal Monsters ignore their Spells until our second Standby Phase; never used with no rule
    // (deck trace, 2026-11-17). After battle, when it guards a real monster and they show no Normal Monster that our
    // own Spells would then miss.
    if (cardName === 'Dust Barrier') {
      if (
        e.player !== p ||
        (canBattle && e.phase === PHASE_MAIN1) ||
        back.some(x => face(x) && name(x) === cardName && !same(x, c))
      )
        return -1;
      const guarded = own.filter(x => face(x) && normalMonster(x)).reduce((sum, x) => sum + targetValue(x), 0);
      return guarded >= 1500 &&
        !enemy.some(x => face(x) && normalMonster(x)) &&
        back.filter(x => x.sequence < 5).length <= 3
        ? 55
        : -1;
    }
    // Deal of Phantom gives the monster in the battle 100 ATK per monster in our GY: judged like Reinforcements. With no
    // rule it was never activated in 2118 chain windows (all-decks sweep, 2026-11-19).
    if (['Reinforcements', 'Rush Recklessly', 'Deal of Phantom'].includes(cardName)) {
      if (
        !chain ||
        !e.attackCard ||
        (e.player !== p && !(e.inDamageStep || e.phase === PHASE_DAMAGE || e.phase === PHASE_DAMAGE_CAL))
      )
        return -1;
      const our = own.find(x => same(x, e.attackCard) || same(x, e.attackTarget)),
        other = enemy.find(x => same(x, e.attackCard) || same(x, e.attackTarget));
      if (!our || !(our.position & POS_FACEUP_ATTACK) || e.battleProtected?.[e.player === p ? 1 - p : p]) return -1;
      // Our own Rare Metalmorph would negate the Spell (Vagabond deck review, 2026-11-29).
      if (cardData.type & TYPE_SPELL && metalmorphShielded(our)) return -1;
      // Vagabond recheck, 2026-11-30: Gradius' Option's ATK is set to its Gradius's (EFFECT_SET_ATTACK_FINAL), so a boost on it
      // does nothing: Rush Recklessly was spent on an attacking Option twice in 30 duels (once for "lethal").
      if (name(our) === "Gradius' Option" && own.some(x => face(x) && name(x) === 'Gradius' && !x.is_disabled))
        return -1;
      const bonus =
        cardName === 'Reinforcements'
          ? 500
          : cardName === 'Deal of Phantom'
            ? 100 * grave.filter(x => data(x).type & TYPE_MONSTER).length
            : 700;
      if (bonus <= 0) return -1;
      return (other && atk(our) <= power(other) && atk(our) + bonus > power(other)) ||
        (!other && e.player === p && atk(our) < e.lp[1 - p] && atk(our) + bonus >= e.lp[1 - p])
        ? 95
        : -1;
    }
    const stall = lockActivation(c);
    if (stall !== null) return stall;
    if (
      e.player === p &&
      !e.attackCard &&
      [
        'Limiter Removal',
        'Rush Recklessly',
        'Reinforcements',
        'Axe of Despair',
        'Malevolent Nuzzler',
        'United We Stand',
        'Mage Power'
      ].includes(cardName) &&
      own.length &&
      own.every(x => attackBlocked(x, p))
    )
      return -1;
    // With no attack left this turn an extra equip only adds defence: hold it while every monster it could go on
    // already carries one and our strongest monster beats everything they show, e.g. a second Axe on turn 1 (user, 2026-11-06).
    if (
      friendlyEquip(c) &&
      c.location === L.HAND &&
      e.player === p &&
      !e.attackCard &&
      own.some(face) &&
      !remainingAttackers().length
    ) {
      const bare = own.filter(
        x => face(x) && equipUseful(c, x) && !back.some(backCard => same(backCard.equipCard || backCard.equip_card, x))
      );
      if (!bare.length && Math.max(...own.filter(face).map(atk)) > threat) return -1;
    }
    // During the other player's turn, preserve combat tricks until the Damage Step.
    // Do not suppress a spent card's separate graveyard/banished triggered effect.
    // A face-up Imperial Order negates every spell on the field, including our
    // own. Hold spells while it stands, except a direct answer to its activation.
    if (
      imperialUp &&
      !spent &&
      cardData.type & TYPE_SPELL &&
      !(chain && e.effect && name(e.effect.code) === 'Imperial Order')
    )
      return -1;
    // Temporary combat boosts expire before the opponent can attack: hold them
    // when there is no remaining attack this turn, or resolved protection nullifies it.
    const temporaryBoost =
      ['Limiter Removal', 'Riryoku', 'Deal of Phantom'].includes(cardName) ||
      (!!(cardData.type & TYPE_SPELL_OR_TRAP) &&
        text
          .split(/[.!?]/)
          .some(
            sentence =>
              /\b(?:ATK|DEF)\b/i.test(sentence) &&
              /(?:until (?:the )?(?:end (?:phase|of (?:this|the) turn))|during the turn this card is activated)/i.test(
                sentence
              ) &&
              /(?:gain|increase|double|add|become|switch)/i.test(sentence)
          ));
    // The World Tree's +400 is one of three options; its own rule judges them (Dandylion deck review, 2026-12-08).
    if (
      !spent &&
      e.player === p &&
      temporaryBoost &&
      cardName !== 'Mokey Mokey Smackdown' &&
      cardName !== 'The World Tree'
    ) {
      const inBattle = e.attackCard?.controller === p;
      // The engine lists only monsters with an attack left, including second attacks.
      const listed = Array.isArray(prompt?.attacks),
        candidates = listed ? prompt.attacks.map(entry => own.find(x => x.sequence === entry.sequence) || entry) : own;
      const canAttack =
        e.turn !== 1 &&
        e.phase < PHASE_MAIN2 &&
        !(e.phase === PHASE_MAIN1 && prompt?.to_bp === false) &&
        !e.battleProtected?.[1 - p] &&
        candidates.some(
          attacker =>
            face(attacker) &&
            attacker.position & POS_FACEUP_ATTACK &&
            !attacker.attack_disabled &&
            !attackBlocked(attacker, p) &&
            (listed || !(attacker.attack_count > 0) || (inBattle && same(attacker, e.attackCard))) &&
            (cardName !== 'Limiter Removal' || race(attacker) === 'Machine')
        );
      if (!canAttack) return -1;
    }

    // damageStep: we are inside the Damage Step (phases 32 and 64 are the Damage Step and damage calculation).
    const damageStep = e.inDamageStep || e.phase === PHASE_DAMAGE || e.phase === PHASE_DAMAGE_CAL;
    // Shadow Spell's "cannot attack" goes before their attack is declared (flag Dec 11, 7211fe57; deck_policy).
    if (
      e.player !== p &&
      !damageStep &&
      !spent &&
      damageStepModifiers.has(cardName) &&
      !(cardName === 'Shadow Spell' && deck.shadowSpellPreAttack())
    )
      return -1;
    if (
      chain &&
      attackStops.has(cardName) &&
      (e.activeChain || []).some(x => !x.inactive && x.player === p && attackStops.has(e.name(x.code)))
    )
      return -1;
    if (chain && attackStops.has(cardName) && e.attackCard && reservedForRemoval(e.attackCard)) return -1;
    // flag Dec 8 (4ac52769): Trap Hole was activated on a summoned Helping Robo for Combat and Adhesion Trap Hole was chained
    // to halve the same monster. A Trap that only answers "When your opponent Summons" waits while our own chain already
    // removes every monster just summoned.
    if (
      chain &&
      data(c).type & TYPE_TRAP &&
      e.player !== p &&
      (e.lastSummoned || []).length &&
      /^When your opponent (?:Normal|Flip|Special|Summons)/i.test(e.cards.get(c.code)?.desc || '')
    ) {
      const summoned = e.lastSummoned.map(summoned => enemy.find(x => same(x, summoned))).filter(Boolean);
      if (summoned.length && summoned.every(x => reservedForRemoval(x))) return -1;
    }
    // flag Dec 9 (4746656673): Torrential Tribute was chained to our own Crush Card Virus, which already destroyed the summoned
    // 1800 Ms. Judge. A board wipe whose every opposing monster our chain already removes only costs the Trap (and ours).
    if (
      chain &&
      ['Torrential Tribute', 'Dark Hole', 'Raigeki', 'Mirror Force', 'Burst Stream of Destruction'].includes(cardName)
    ) {
      const hit = enemy.filter(x => x.location === L.MZONE);
      if (hit.length && hit.every(x => reservedForRemoval(x))) return -1;
    }
    // flag Dec 9 (0dc1b7ba53): under their Kaiser Colosseum (1 monster) our Embodiment of Apophis was activated and Tiki Soul
    // chained to it: Tiki Soul resolved first, took the only place and Apophis stayed a dead Trap. A Trap Monster is not chained
    // while our own Trap Monsters already in the chain fill every place left.
    if (chain && trapMonster(c)) {
      const pending = (e.activeChain || []).filter(
        x => !x.inactive && x.player === p && trapMonster({ code: x.code })
      ).length;
      const kaiser =
        enemy.length && [...theirBack].some(x => face(x) && !x.is_disabled && name(x) === 'Kaiser Colosseum');
      const room = Math.min(5, kaiser ? enemy.length : 5) - own.length;
      if (pending && pending >= room) return -1;
    }
    // Resolved protection survives CHAIN_END; do not spend another pure battle stopper.
    if (chain && ['Waboku', 'Threatening Roar', 'Negate Attack'].includes(cardName) && e.battleProtected?.[p])
      return -1;
    // Order to Charge on their turn destroys the attacker (chargePrey), so a stopper on top of it is wasted (deck trace, 2026-11-17).
    if (
      ['Waboku', 'Negate Attack', 'Threatening Roar', 'Enchanted Javelin', 'Draining Shield'].includes(cardName) &&
      (e.activeChain || []).some(
        x =>
          !x.inactive &&
          x.player === p &&
          [
            'Negate Attack',
            'Waboku',
            'Threatening Roar',
            'Draining Shield',
            'Magic Cylinder',
            'Mirror Force',
            'Order to Charge'
          ].includes(e.name(x.code))
      )
    )
      return -1;
    // Our Enemy Controller already in this chain on the attacker stops the attack (switched to Defense or taken over):
    // a pure stopper on top is wasted (flag 7db4ef7d, 2026-11-08).
    if (
      ['Waboku', 'Negate Attack', 'Threatening Roar'].includes(cardName) &&
      e.attackCard &&
      (e.activeChain || []).some(
        x =>
          !x.inactive &&
          x.player === p &&
          e.name(x.code) === 'Enemy Controller' &&
          x.targets?.some(target => same(target, e.attackCard))
      )
    )
      return -1;
    // flag Dec 7 (3c9e2cea95, a3e0077485): our Book of Moon (or a removal) already in this chain on the attacker ends the
    // attack; Waboku / Negate Attack chained on top of it were spent for nothing.
    if (
      ['Waboku', 'Negate Attack', 'Threatening Roar', 'Draining Shield'].includes(cardName) &&
      e.attackCard &&
      (e.activeChain || []).some(
        x =>
          !x.inactive &&
          x.player === p &&
          ([
            'Book of Moon',
            'Ready for Intercepting',
            'Compulsory Evacuation Device',
            'Interdimensional Matter Transporter',
            'Sakuretsu Armor'
          ].includes(e.name(x.code)) ||
            isRemoval(e.name(x.code))) &&
          x.targets?.some(target => same(target, e.attackCard))
      )
    )
      return -1;
    // Threatening Roar only stops attack declarations (Lua: EFFECT_CANNOT_ATTACK_ANNOUNCE): chained to a declared attack, that
    // attack still goes through. It is judged on the attacks still to come, at their Battle Phase before the Damage Step
    // (Pacman deck review, 2026-11-30: chained to Snipe Hunter's direct attack, the 1500 damage went through, twice).
    if (cardName === 'Threatening Roar')
      return chain &&
        e.phase >= PHASE_BATTLE_START &&
        e.phase < PHASE_MAIN2 &&
        !e.inDamageStep &&
        wabokuWorthUsing(true)
        ? 90
        : -1;
    if (['Waboku', 'Negate Attack', 'Threatening Roar'].includes(cardName))
      return chain && wabokuWorthUsing() ? 90 : -1;
    // Draining Shield also gains LP equal to the attacker's ATK, so it is the better stop.
    // Under Reversed Remedy its LP gain hurts for the attacker's full ATK, more than the hit it stops (Discord, Twist, 2026-11-21).
    if (cardName === 'Draining Shield')
      return chain && e.attackCard?.controller === 1 - p && healingAllowed(p) && wabokuWorthUsing() ? 92 : -1;
    if (isRemoval(cardName) && enemy.length) {
      const legal = candidates(cardName, c);
      if (legal.length && legal.every(reservedForRemoval) && !(cardName === 'Raigeki Break' && backScore(c) >= 0))
        return -1;
    }
    // Spell/Trap duplicate checks: never a second copy while the same card is already on the chain or face-up (continuous/field types).
    if (cardData.type & TYPE_SPELL_OR_TRAP) {
      // Inspect the live back row before committing any spell/trap activation.
      // Ignore the source itself: an already-set card must remain activatable.
      const duplicates = back.filter(
        x =>
          x.code === c.code && face(x) && !(c.location === L.SZONE && c.controller === p && x.sequence === c.sequence)
      );
      // A card's own yes/no prompt (Fairy Box's coin toss) is not a second activation of it.
      if (c !== prompt && (e.activeChain || []).some(x => !x.inactive && x.player === p && x.code === c.code))
        return -1;
      // A second face-up continuous/field copy ordinarily adds no useful action.
      // Solemn Wishes stacks: each copy gains 500 per draw, and every gain is its own Fire Princess burn (user, 2026-11-04).
      // Animal March recheck, 2026-11-30: Poison Fangs stacks too (each copy burns its own 500 per Beast hit); MAGIKYLE: "it
      // can / should play it whenever available", but a second copy was refused 173 times in 30 duels.
      if (
        duplicates.length &&
        cardData.type & (TYPE_CONTINUOUS | TYPE_FIELD) &&
        !['Wave-Motion Cannon', "Gravekeeper's Servant", 'Solemn Wishes', 'Poison Fangs'].includes(cardName)
      )
        return -1;
    }
    // Sanctuary is a mandatory field setup for this policy: prioritize it over
    // other activations whenever the Field Zone is free.
    // 1000000: the Sanctuary in the Sky outranks every other activation whenever the Field Zone is free.
    if (!spent && c.location === L.HAND && cardName === 'The Sanctuary in the Sky' && !back.some(x => x.sequence === 5))
      return 1000000;
    // Dandylion deck review (Xaddgx, 2026-12-08): a Set monster absorbed leaves Thousand-Eyes Restrict at 0/0 for good (it
    // holds one at a time) while its lock idles our other monsters. T3 game 29: a 0/0 TER holding a Set Mars beside a 1900
    // Botanical Lion for 30 turns, a 2400 Saturn face-up across, lost on deck-out at 5900 LP to 2300 (4 of 14 T3 losses were
    // such deck-outs). With only Set monsters (or 0 ATK ones: it takes printed stats, so a Fluff Token we handed over gives 0
    // too) to take and a face-up monster of ours the lock idles, it waits for a face-up one with ATK.
    if (
      cardName === 'Thousand-Eyes Restrict' &&
      c.location === L.MZONE &&
      effectsEnabled(p) &&
      !enemy.some(x => face(x) && (data(x).attack ?? 0) > 0 && !reservedForRemoval(x)) &&
      own.some(x => !same(x, c) && face(x) && atk(x) > 0)
    )
      return -1;
    // Thousand-Eyes Restrict (absorbs a monster) and Relinquished (equips one) are used whenever there is something to take and a free zone.
    if (cardName === 'Thousand-Eyes Restrict')
      return back.filter(x => x.sequence < 5).length < 5 && enemy.some(x => !reservedForRemoval(x)) ? 140 : -1;
    if (cardName === 'Relinquished') return enemy.length && back.length < 5 ? 140 : -1;
    // The Shallow Grave: each player Special Summons a monster face-down from their own Graveyard; only when ours is clearly better.
    if (cardName === 'The Shallow Grave') {
      const value = c => Math.max(atk(c), def(c));
      // Only our monsters it can bring back count: Harpie Lady Sisters ("Must first be Special Summoned with Elegant
      // Egotist") made a lone Harpie Lady look worth handing back a Destroyer Golem just destroyed (flag 32806f04).
      const revivable = c =>
        data(c).type & TYPE_MONSTER &&
        !exodiaPieces.has(c.code) &&
        !/must (?:first )?be (?:special|fusion|ritual) summoned|cannot be special summoned/i.test(
          e.cards.get(c.code)?.desc || ''
        ) &&
        specialOk(c);
      const mine = grave.filter(revivable),
        theirs = q(1 - p, L.GRAVE).filter(c => data(c).type & TYPE_MONSTER);
      // Both monsters come back face-down: a near-equal pair is a wash. It handed back a Gagagigo just destroyed by
      // Smashing Ground for our Slate Warrior (deck trace, 2026-11-06).
      if (!mine.length || Math.max(...mine.map(value)) < Math.max(0, ...theirs.map(value)) + 500) return -1;
    }
    // Revival spells (Monster Reborn, Premature Burial, Call of the Haunted ...): skip under Necrovalley, with a pointless target pool, or when banking the revival for later is better.
    if (revival.has(cardName)) {
      // flag Dec 7 (6b4e89a9e3, 7a3610bc6a): a face-up Necrovalley negates every effect that moves a card out of the GY: Call of
      // the Haunted was activated under it and stayed on the field with nothing revived. Soul Charge pays LP for nothing too.
      if ([...back, ...theirBack].some(x => face(x) && !x.is_disabled && name(x) === 'Necrovalley')) return -1;
      const safeReturnEngine = back.some(x => face(x) && !x.is_disabled && name(x) === 'Card of Safe Return');
      if (safeReturnEngine && !optionalDrawSafe(1) && !directLethalThisTurn()) {
        const bestRevival = grave
          .filter(x => data(x).type & TYPE_MONSTER && !exodiaPieces.has(x.code))
          .reduce((best, x) => Math.max(best, projectedAttack(x)), 0);
        const canDefend =
          own.length === 0 || (danger && ownPower < enemyPower) || (bestRevival > threat && own.length < 5);
        const canClose =
          enemy.length === 0 &&
          own
            .filter(x => face(x) && x.position & POS_FACEUP_ATTACK && !x.attack_disabled && !(x.attack_count > 0))
            .reduce((sum, x) => sum + atk(x), 0) +
            bestRevival >=
            e.lp[1 - p];
        if (!canDefend && !canClose) return -1;
      }
      if (
        openingTurn &&
        !grave
          .concat(q(1 - p, L.GRAVE))
          .some(
            x =>
              data(x).type & TYPE_MONSTER &&
              !exodiaPieces.has(x.code) &&
              (Math.max(atk(x), def(x)) >= 1800 || summonUtility(x))
          )
      )
        return -1;
      const pool =
        cardName === 'Monster Reborn'
          ? [...grave, ...q(1 - p, L.GRAVE)]
          : cardName === 'Re-Fusion'
            ? grave.filter(x => data(x).type & TYPE_FUSION)
            : grave;
      if (!pool.some(x => data(x).type & TYPE_MONSTER && specialOk(x) && reviveKeeps(cardName, x))) return -1;
      // Bank revival resources after battle when the existing board already covers
      // the visible threat. Do not apply this to reactive chains or a recovery turn.
      if (
        !chain &&
        e.player === p &&
        e.phase === PHASE_MAIN2 &&
        own.length >= (e.cpuReviewRules?.holdRevival !== false ? 1 : 2) &&
        own.length >= enemy.length
      ) {
        const available = pool.filter(x => data(x).type & TYPE_MONSTER && !exodiaPieces.has(x.code));
        const strongest = Math.max(0, ...own.map(power));
        const protectionNeeded =
          enemy.some(x => face(x) && atk(x) >= strongest) || enemyPower > own.reduce((sum, x) => sum + power(x), 0);
        const combo = available.some(
          x =>
            summonUtility(x) ||
            (effectsEnabled(p) &&
              ((name(x) === 'Breaker the Magical Warrior' && theirBack.length > 0) ||
                (name(x) === 'Jinzo' && theirBack.some(card => face(card) && data(card).type & TYPE_TRAP)) ||
                (name(x) === 'Cure Mermaid' && firePrincess)))
        );
        const tributeNeeded =
          (e.cpuReviewRules?.holdRevival === false || !!prompt?.summons?.length) &&
          hand.some(x => {
            const need =
              egyptianGods.has(name(x)) ||
              name(x) === 'The Wicked Eraser' ||
              name(x) === 'The Wicked Avatar' ||
              name(x) === 'The Wicked Dreadroot'
                ? 3
                : effectiveLevel(x, true) > 6
                  ? 2
                  : effectiveLevel(x, true) > 4
                    ? 1
                    : 0;
            return need > own.length && (projectedAttack(x) > strongest || summonUtility(x));
          });
        // A ritual or fusion with identified materials is an immediate use, unlike
        // a speculative extra body. Keep this conservative when a combo is possible.
        const materialUse =
          (hand.some(x => data(x).type & TYPE_SPELL && data(x).type & TYPE_RITUAL) &&
            hand.some(x => data(x).type & TYPE_RITUAL && data(x).type & TYPE_MONSTER)) ||
          (hand.some(x => name(x) === 'Polymerization') &&
            q(p, L.EXTRA).some(x =>
              available.some(material =>
                (e.cards.get(x.code)?.desc || '').split('\n')[0].includes('"' + name(material) + '"')
              )
            ));
        if (!protectionNeeded && !combo && !tributeNeeded && !materialUse) return -1;
      }
    }
    // exodiaPlan: we are collecting Exodia pieces. Draw and search cards are pushed up, discard-and-shuffle effects shut off.
    if (exodiaPlan) {
      if (
        [
          'Reload',
          'Magical Mallet',
          'Fiber Jar',
          'Morphing Jar #2',
          'Cyber Jar',
          'Dragged Down into the Grave',
          'Exchange'
        ].includes(cardName)
      )
        return -1;
      const draws = {
        'Pot of Greed': 2,
        'Graceful Charity': 3,
        'Upstart Goblin': 1,
        'Jar of Greed': 1,
        'Reckless Greed': 2
      };
      // Drawing the missing pieces is the win, so keep drawing near deck end unless it only empties the deck.
      if (draws[cardName]) {
        const drawCount = draws[cardName],
          reach = new Set(
            q(p, L.DECK)
              .filter(missingPiece)
              .map(x => x.code)
          ).size;
        return optionalDrawSafe(drawCount) ||
          (reach && myDeck >= drawCount && (myDeck > drawCount || heldPieces.size + reach >= 5))
          ? 125
          : -1;
      }
      if (handSearch.has(cardName) && q(p, L.DECK).some(missingPiece)) return 135;
      if (
        handRecovery.has(cardName) &&
        grave.some(
          x =>
            missingPiece(x) &&
            ((cardName !== 'Backup Soldier' && cardName !== 'Dark Factory of Mass Production') ||
              !(data(x).type & TYPE_EFFECT))
        )
      )
        return 135;
    }
    // Wave-Motion Cannon: activate once to start charging (1000 damage per turn it stays); fire it when the charge is lethal.
    if (cardName === 'Wave-Motion Cannon') {
      const live = back.find(x => same(x, c));
      // Card activation starts charging; its face-up ignition effect spends the charge.
      if (c.location !== L.SZONE || !live || !face(live)) return spellNegated ? -1 : 85;
      const charge = x => 1000 * (e.cardTurnCounts?.get(`${x.controller}:${x.location}:${x.sequence}`) || 0);
      const damage = charge(live);
      if (
        !damage ||
        spellNegated ||
        live.is_disabled ||
        enemy.some(x => enabled(x) && ['Des Wombat', 'Prime Material Dragon'].includes(name(x)))
      )
        return -1;
      return burnDamage(damage) >= e.lp[1 - p] ? 180 : -1;
    }
    // Prefer the legal, worthwhile free wipe to discarding a card for the same targets.
    if (
      cardName === 'Lightning Vortex' &&
      (prompt?.activates || []).some(x => name(x) === 'Raigeki' && removalScore(x) > 0)
    )
      return -1;
    // Change of Heart / Brain Control: only when some monster of theirs is worth taking (temporaryControlValue).
    if (['Change of Heart', 'Brain Control'].includes(cardName))
      return enemy.some(x => temporaryControlValue(x, cardName) >= 0) ? 110 : -1;
    // Lava Golem deck review, 2026-11-30: three cards of Yarashi Kaminato's Gateway Lava Return had no rule.
    // Owner's Seal (0 of 764 offers) hands every monster back to its owner: worth it for what comes back (sealValue).
    if (cardName === "Owner's Seal") return !spellNegated && sealValue() >= 800 ? 85 : -1;
    // Book of Taiyou (0 of 406) flips a Set monster face-up in Attack Position, which triggers its Flip effect: our own Set
    // Flip monster whose effect is wanted now and that cannot be Flip Summoned this turn (taiyouTarget).
    if (cardName === 'Book of Taiyou') return !spellNegated && taiyouTarget() ? 84 : -1;
    // Emergency Provisions (0 of 3443 chain windows) sends our other Spells/Traps for 1000 LP each: in answer to their
    // card that removes ours anyway, or to live through a burn that would finish us (provisionsFodder).
    if (cardName === 'Emergency Provisions') return chain && !spellNegated && provisionsFodder(c).length ? 88 : -1;
    // De-Fusion: returns a Fusion Monster to the Extra Deck; saves ours from removal or removes a valuable one of theirs.
    if (cardName === 'De-Fusion') {
      const threatenedOwnFusion = own.some(
        fusion =>
          !!(data(fusion).type & TYPE_FUSION) &&
          (e.activeChain || []).some(
            link => link.player !== p && !link.inactive && (link.targets || []).some(target => same(target, fusion))
          )
      );
      if (chain && threatenedOwnFusion) return 135;
      return enemy.some(fusion => !!(data(fusion).type & TYPE_FUSION) && face(fusion) && targetValue(fusion) >= 1800)
        ? 108
        : -1;
    }
    // Sasuke Samurai #2: its effect is used only above 1000 LP, with their back row occupied, attackers ready to profit and no cheaper back-row removal on offer.
    if (cardName === 'Sasuke Samurai #2') {
      if (
        !face(c) ||
        c.is_disabled ||
        e.player !== p ||
        e.phase !== PHASE_MAIN1 ||
        e.lp[p] <= 1000 ||
        !theirBack.length
      )
        return -1;
      const attackers = remainingAttackers().filter(attacker => !same(attacker, c) && atk(attacker) >= 1200);
      if (!attackers.length) return -1;
      const clearAvailable = (prompt?.activates || []).some(
        x =>
          !same(x, c) &&
          ['Mystical Space Typhoon', 'Dust Tornado', 'Heavy Storm', "Harpie's Feather Duster"].includes(name(x))
      );
      return clearAvailable ? -1 : 76;
    }
    // Metalmorph (+300 ATK and half of the target's ATK when equipped to an attacker, or +300 for our defender): used when the boost turns the battle or finishes them.
    if (cardName === 'Metalmorph') {
      if (!chain || !e.attackCard) return -1;
      if (e.attackCard.controller === p) {
        // Our attacker also gains half the attack target's ATK during damage calculation (user, 2026-11-06).
        if (!damageStep || !e.attackTarget || e.battleProtected?.[1 - p]) return -1;
        const attacker = own.find(x => same(x, e.attackCard)),
          target = enemy.find(x => same(x, e.attackTarget));
        if (!attacker || !face(attacker) || !target || !face(target)) return -1;
        // A Blast Sphere attacked face-down equips itself to the attacker before damage calculation: no battle is left to win
        // (nayeemhi, Discord 2026-11-28).
        if (name(target) === 'Blast Sphere' && enabled(target) && !(target.position & POS_FACEUP_ATTACK)) return -1;
        const current = atk(attacker),
          opposing = power(target),
          boosted = current + 300 + Math.floor(atk(target) / 2);
        if (current <= opposing && boosted > opposing) return 120;
        const dealt = x =>
          target.position & POS_FACEUP_ATTACK || pierce(attacker) ? battleDamage(Math.max(0, x - opposing)) : 0;
        return dealt(current) < e.lp[1 - p] && dealt(boosted) >= e.lp[1 - p] ? 150 : -1;
      }
      if (e.player === p) return -1;
      const attacker = enemy.find(x => same(x, e.attackCard)) || e.attackCard;
      const defender = e.attackTarget && own.find(x => same(x, e.attackTarget));
      if (!defender || !face(defender) || e.battleProtected?.[p]) return -1;
      const indestructible = effectsEnabled(p) && !defender.is_disabled && battleProof(defender, attacker);
      if (indestructible) return -1;
      const incoming = combatPower(attacker, defender);
      // An Attack Position defender needs more ATK than the attacker; a Defense Position one only needs to match it.
      if (defender.position & POS_FACEUP_ATTACK)
        return atk(defender) <= incoming && atk(defender) + 300 > incoming ? 100 : -1;
      const defense = def(defender);
      return defense < incoming && defense + 300 >= incoming ? 100 : -1;
    }
    // Rare Metalmorph (Continuous Trap: our Machine gains 500 ATK and negates the first Spell that targets it). It was never
    // activated (0 of 1,495 chances, Nazz's Vagabond deck review, 2026-11-29). In a chain to their Spell that targets our
    // Machine; in the Damage Step when the 500 wins the battle (or the duel); in Main Phase 1 when it lets a ready attacker
    // beat a monster none of our attackers beats now.
    // ATK our own links already on the chain give the monster in battle: Rare Metalmorph was chained on top of a Covering Fire
    // that had already won the battle (Vagabond deck review, 2026-11-29).
    const battleBoost = () => {
      const battler = own.find(x => same(x, e.attackCard) || same(x, e.attackTarget));
      return (e.activeChain || [])
        .filter(link => !link.inactive && link.player === p)
        .reduce((sum, link) => {
          const linkName = e.name(link.code);
          return (
            sum +
            (linkName === 'Rare Metalmorph'
              ? 500
              : linkName === 'Covering Fire'
                ? Math.max(0, ...own.filter(x => face(x) && !same(x, battler)).map(atk))
                : 0)
          );
        }, 0);
    };
    if (cardName === 'Rare Metalmorph') {
      const machine = x => !!x && face(x) && race(x) === 'Machine' && name(x) !== "Gradius' Option";
      const link = chain && (e.activeChain || []).filter(entry => !entry.inactive).at(-1);
      if (
        link &&
        link.player === 1 - p &&
        data({ code: link.code }).type & TYPE_SPELL &&
        (link.targets || []).some(target => machine(own.find(x => same(x, target))))
      )
        return 110;
      if (chain && e.attackCard) {
        if (!damageStep) return -1;
        if (e.attackCard.controller === p) {
          const attacker = own.find(x => same(x, e.attackCard)),
            target = e.attackTarget && enemy.find(x => same(x, e.attackTarget));
          if (!machine(attacker) || e.battleProtected?.[1 - p]) return -1;
          if (!target)
            return battleDamage(atk(attacker)) < e.lp[1 - p] && battleDamage(atk(attacker) + 500) >= e.lp[1 - p]
              ? 150
              : -1;
          if (!face(target)) return -1;
          const current = atk(attacker) + battleBoost(),
            opposing = power(target),
            dealt = x =>
              target.position & POS_FACEUP_ATTACK || pierce(attacker) ? battleDamage(Math.max(0, x - opposing)) : 0;
          if (current <= opposing && current + 500 > opposing && !battleProof(target, attacker)) return 120;
          return dealt(current) < e.lp[1 - p] && dealt(current + 500) >= e.lp[1 - p] ? 150 : -1;
        }
        const attacker = enemy.find(x => same(x, e.attackCard)) || e.attackCard,
          defender = e.attackTarget && own.find(x => same(x, e.attackTarget));
        if (!machine(defender) || !(defender.position & POS_FACEUP_ATTACK) || e.battleProtected?.[p]) return -1;
        const incoming = combatPower(attacker, defender),
          current = atk(defender) + battleBoost();
        return current <= incoming && current + 500 > incoming ? 110 : -1;
      }
      if (chain || e.player !== p || e.phase !== PHASE_MAIN1 || prompt?.to_bp !== true || openingTurn || battleLocked)
        return -1;
      const ready = own.filter(
        attacker =>
          machine(attacker) &&
          attacker.position & POS_FACEUP_ATTACK &&
          !attacker.attack_count &&
          !attackBlocked(attacker, p) &&
          attackAllowed(attacker, false)
      );
      // Equip Spells first: once it is up, the next Spell that targets the monster is negated (7 Completed and Cyclon Laser then
      // stayed in hand, Vagabond deck review, 2026-11-29).
      if (!spellNegated && hand.some(x => friendlyEquip(x) && ready.some(attacker => equipUseful(x, attacker))))
        return -1;
      const wall = monster =>
        face(monster) &&
        !resilient(monster) &&
        !own.some(
          attacker =>
            face(attacker) &&
            attacker.position & POS_FACEUP_ATTACK &&
            !attacker.attack_count &&
            !attackBlocked(attacker, p) &&
            combatPower(attacker, monster) > power(monster)
        );
      return ready.some(attacker =>
        enemy.some(
          defender =>
            wall(defender) &&
            atk(attacker) <= power(defender) &&
            atk(attacker) + 500 > power(defender) &&
            attackScore(attacker, defender, {
              dmg: battleDamage(defender.position & POS_FACEUP_ATTACK ? atk(attacker) + 500 - power(defender) : 0)
            }) > VETO_LINE
        )
      )
        ? 80
        : -1;
    }
    // Covering Fire: their monster attacks our face-up Attack Position monster; it gains the ATK of another of ours for the
    // Damage Step. Only when that wins (or stops losing) the battle. It had no rule and was never used (0 of 80 chances,
    // Vagabond deck review, 2026-11-29).
    if (cardName === 'Covering Fire') {
      if (
        !chain ||
        !damageStep ||
        e.player === p ||
        !e.attackCard ||
        e.attackCard.controller === p ||
        e.battleProtected?.[p]
      )
        return -1;
      const attacker = enemy.find(x => same(x, e.attackCard)) || e.attackCard,
        defender = e.attackTarget && own.find(x => same(x, e.attackTarget));
      if (!defender || !face(defender) || !(defender.position & POS_FACEUP_ATTACK)) return -1;
      const help = Math.max(0, ...own.filter(x => face(x) && !same(x, defender)).map(atk)),
        incoming = combatPower(attacker, defender);
      const current = atk(defender) + battleBoost();
      return help > 0 && current <= incoming && current + help > incoming ? 115 : -1;
    }
    // Blast with Chain: +500 ATK in the Damage Step when it wins the battle or makes the hit lethal, else kept Set as bait for removal.
    if (cardName === 'Blast with Chain') {
      // Kept Set for the opponent's removal (see blastBait); otherwise only spent in the Damage Step when 500 ATK
      // wins the battle or makes the attack lethal (user, 2026-11-06).
      if (!chain || !e.attackCard || !damageStep) return -1;
      const ours = own.find(x => same(x, e.attackCard) || same(x, e.attackTarget)),
        theirs = enemy.find(x => same(x, e.attackCard) || same(x, e.attackTarget));
      if (!ours || !face(ours) || !(ours.position & POS_FACEUP_ATTACK)) return -1;
      const current = atk(ours),
        boosted = current + 500;
      if (e.attackCard.controller === p) {
        if (theirs && !face(theirs)) return -1;
        const opposing = theirs ? power(theirs) : 0;
        if (theirs && !e.battleProtected?.[1 - p] && current <= opposing && boosted > opposing) return 125;
        const dealt = x =>
          !theirs || theirs.position & POS_FACEUP_ATTACK || pierce(ours) ? battleDamage(Math.max(0, x - opposing)) : 0;
        return dealt(current) < e.lp[1 - p] && dealt(boosted) >= e.lp[1 - p] ? 150 : -1;
      }
      if (!theirs || e.battleProtected?.[p]) return -1;
      const incoming = combatPower(theirs, ours);
      return current <= incoming && boosted > incoming ? 125 : -1;
    }
    // Kunai with Chain: +500 ATK for our attacker in battle (judged like Blast with Chain), or on their attack the position-change mode like Enemy Controller.
    if (cardName === 'Kunai with Chain') {
      if (!chain || !e.attackCard) return -1;
      if (e.attackCard.controller === p) {
        if (!e.attackTarget) return -1;
        const attacker = own.find(x => same(x, e.attackCard)),
          target = enemy.find(x => same(x, e.attackTarget));
        if (!attacker || !target || !face(target) || (target.position & POS_FACEUP_ATTACK) === 0) return -1;
        const current = atk(attacker),
          opposing = atk(target),
          boosted = current + 500;
        if (current <= opposing && boosted > opposing) return 125 + Math.min(15, (boosted - opposing) / 50);
        if (battleDamage(current) < e.lp[1 - p] && battleDamage(boosted) >= e.lp[1 - p]) return 150;
        return -1;
      }
      if (e.attackCard.controller !== 1 - p) return -1;
      const attacker = enemy.find(x => same(x, e.attackCard));
      if (!attacker || !face(attacker) || (attacker.position & POS_FACEUP_ATTACK) === 0) return -1;
      // The position change is only open when the attack is declared, so judge it like Enemy Controller.
      if (!damageStep) return controllerStopValue(c);
      // From the Damage Step only the equip is left: spend it when 500 ATK changes the battle.
      const defender = e.attackTarget && own.find(x => same(x, e.attackTarget));
      if (!defender || !face(defender) || !(defender.position & POS_FACEUP_ATTACK)) return -1;
      const attack = atk(attacker),
        current = atk(defender);
      return current <= attack && current + 500 > attack
        ? 125
        : current < attack && current + 500 === attack
          ? 100
          : -1;
    }
    // A battle float (Flying Kamakiri #1, Giant Rat, Mother Grizzly...) lands in face-up Attack Position during their Battle
    // Phase: decline when one of their ready attackers runs over the best recruit for lethal and our field holds without
    // it (behaviour flag 3c08eea2, 2026-11-25). Deck cards use base ATK, since atk() reads 0 for an unseen card.
    if (
      chain &&
      e.player !== p &&
      e.phase === PHASE_BATTLE_START &&
      c.location !== L.MZONE &&
      /destroyed by battle/i.test(text) &&
      /Special Summon[^.]*from your Deck[^.]*face-up Attack Position/i.test(text)
    ) {
      const ready = enemy.filter(
        x =>
          face(x) &&
          x.position & POS_FACEUP_ATTACK &&
          !x.attack_disabled &&
          !(x.attack_count > 0) &&
          !attackBlocked(x, 1 - p)
      );
      const field = own.filter(x => !same(x, c));
      const worst = extra => {
        const targets = [...field, ...extra];
        return Math.max(
          0,
          ...ready.map(attacker =>
            targets.length
              ? Math.max(0, ...targets.map(defender => attackDamageToUs(attacker, defender)))
              : attackDamageToUs(attacker, null)
          )
        );
      };
      const cap = Number(text.match(/(\d+) or less ATK/i)?.[1] ?? 99999),
        base = x => data(x).attack ?? 0,
        pool = q(p, L.DECK)
          .filter(x => data(x).type & TYPE_MONSTER && base(x) <= cap)
          .sort((a, b) => base(b) - base(a)),
        recruit = pool[0] && { ...pool[0], position: POS_FACEUP_ATTACK };
      if (recruit && ready.length && worst([recruit]) >= e.lp[p] && worst([]) < e.lp[p]) return -1;
    }
    // deck.activation: the deck-specific rules (deck_policy.js) get their say here; null means they have no rule for this card.
    const recent = deck.activation(c, chain);
    if (recent !== null) return recent;
    // The Creator (AngelSad's Creator of Chaos deck review, 2026-12-08): once per turn, send 1 card from the hand to the GY
    // to Special Summon a monster from our GY (never a The Creator: it cannot be Special Summoned from there). With no rule
    // it was never used (44 offers in 60 duels). Worth it when the best body beats the cheapest card in hand (handLoss, the
    // card targetScore sends); a Creator Incarnate counts as the Creator in hand it Tributes itself for.
    if (cardName === 'The Creator' && c.location === L.MZONE) {
      if (chain || own.length >= 5 || !hand.length) return -1;
      const creatorInHand = hand.some(x => name(x) === 'The Creator');
      const worth = x =>
        Math.max(0, projectedAttack(x)) + (name(x) === 'The Creator Incarnate' && creatorInHand ? 700 : 0);
      const best = Math.max(
        0,
        ...grave.filter(x => data(x).type & TYPE_MONSTER && name(x) !== 'The Creator' && specialOk(x)).map(worth)
      );
      return best >= 1000 && best > Math.min(...hand.map(handLoss)) ? 100 : -1;
    }
    // Monster Reincarnation: discard a card to return a monster from the Graveyard to the hand; only for a strong target, the discard being the cheapest card (handLoss).
    if (cardName === 'Monster Reincarnation') {
      if (chain || e.player !== p || c.location !== L.HAND) return -1;
      const discards = hand.filter(x => !same(x, c) && !exodiaPieces.has(x.code));
      if (!discards.length) return -1;
      const targets = grave.filter(
        x =>
          x.controller === p &&
          data(x).type & TYPE_MONSTER &&
          !exodiaPieces.has(x.code) &&
          !hand.some(held => name(held) === name(x))
      );
      if (!targets.length || [...back, ...theirBack].some(x => face(x) && !x.is_disabled && name(x) === 'Necrovalley'))
        return -1;
      const value = x => {
        const monsterName = name(x),
          projected =
            monsterName === 'Slifer the Sky Dragon'
              ? 1000 * hand.length
              : projectedAttack({ ...x, controller: p, location: L.HAND });
        const god = egyptianGods.has(monsterName) ? 2200 : 0;
        const tributeBody = hand.some(held => egyptianGods.has(name(held))) && own.length < 3 && lvl(x) <= 4 ? 1000 : 0;
        const reusableEffect = [
          'Cyber Jar',
          'Marshmallon',
          'Spirit Reaper',
          'Nimble Momonga',
          'Bubonic Vermin',
          'Revival Jam'
        ].includes(monsterName)
          ? danger || own.length < 2
            ? 1400
            : 650
          : 0;
        return (
          projected +
          god +
          tributeBody +
          reusableEffect +
          Math.min(900, effectThreat(x) * 0.35) +
          (summonUtility(x) ? 500 : 0)
        );
      };
      const best = Math.max(...targets.map(value));
      if (best < 1700) return -1;
      const cost = Math.max(0, Math.min(...discards.map(handLoss)));
      return 82 + Math.min(24, best / 500) - Math.min(14, cost / 650);
    }
    // Back to Square One: discard a card to return one of their monsters to the hand; scored by that monster's value against the cheapest discard.
    if (!spent && cardName === 'Back to Square One') {
      // flag Nov 30 (0c66ec86): only a monster the Spell can affect (Normal Barrier kept a Normal Monster on the field).
      const discard = hand.filter(x => !same(x, c) && !exodiaPieces.has(x.code)),
        hit = squareOneTargets(c);
      if (!discard.length || !hit.length) return -1;
      const target = Math.max(...hit.map(targetValue)),
        cost = Math.min(...discard.map(handLoss));
      if (target < 900) return -1;
      return 84 + Math.min(20, target / 500) - Math.min(12, cost / 800);
    }
    // Snipe Hunter: discard 1 card, then destroy any card on the field on a die roll of 2-5. It has no
    // once-per-turn limit, so each activation is judged again: spend the cheapest discard when two thirds of the
    // best target is worth more than that card (user, 2026-11-06).
    // Vampire Genesis (once per turn): discard a Zombie, then revive a lower-Level Zombie from our GY. The cheapest
    // eligible discard is the one paid (duel.js discards by handLoss), so judge that pair (2026-11-06).
    if (cardName === 'Vampire Genesis' && c.location === L.MZONE) {
      if (chain || e.player !== p || own.length >= 5) return -1;
      const pair = genesisPair();
      return pair && projectedAttack(pair.target) >= 1500 && projectedAttack(pair.target) > handLoss(pair.discard) + 300
        ? 86
        : -1;
    }
    // Vampire's Curse comes back in the Standby Phase after it was destroyed by battle, for 500 LP and with +500 ATK. With no
    // rule it passed whenever another card shared the chain window (PaniK deck trace, 2026-11-17).
    if (cardName === "Vampire's Curse" && c.location === L.GRAVE)
      return chain && e.lp[p] > 1500 && own.length < 5 ? 88 : -1;
    // Giant Axe Mummy turns itself face-down once per turn: a 2000 DEF wall that destroys attackers with less ATK. It never
    // did in 150 duels (PaniK deck trace, 2026-11-17). It attacks first when it has a target, since the flip can wait for
    // Main Phase 2; an Equip Card on it would be lost.
    if (cardName === 'Giant Axe Mummy' && c.location === L.MZONE) {
      // The idle list's entry has no position: read the live card.
      const self = own.find(x => same(x, c)) || c;
      if (chain || e.player !== p || !face(self) || back.some(x => same(x.equipCard || x.equip_card, self))) return -1;
      if (
        e.phase === PHASE_MAIN1 &&
        prompt?.to_bp &&
        !openingTurn &&
        !attackBlocked(self, p) &&
        !(self.attack_count > 0) &&
        (!enemy.length || enemy.some(defender => known(defender) && atk(self) > power(defender)))
      )
        return -1;
      return 70;
    }
    // Chaosrider Gustaph banishes up to 2 Spells from our Graveyard for +300 ATK each until the end of their next turn.
    // Only in Attack Position: the generic guess spent the Spells on a Defense Position Gustaph that gains nothing, when
    // they could have powered a later attack (Ethan Shark deck trace, 2026-11-28).
    if (cardName === 'Chaosrider Gustaph' && c.location === L.MZONE) {
      const self = own.find(x => same(x, c)) || c;
      return !chain && e.player === p && face(self) && self.position & POS_FACEUP_ATTACK ? 70 : -1;
    }
    // Robbin' Zombie mills a card whenever our monster deals battle damage: turn it on while we have an attacker,
    // on our turn before the attacks or at the end of theirs (2026-11-06).
    if (cardName === "Robbin' Zombie") {
      if (c.location !== L.SZONE || face(c)) return -1;
      if (!own.some(x => face(x) && x.position & POS_FACEUP_ATTACK)) return -1;
      return e.player === p
        ? e.phase <= PHASE_BATTLE_START && remainingAttackers().length
          ? 72
          : -1
        : chain && e.phase === PHASE_END
          ? 72
          : -1;
    }
    // Ultra Evolution Pill: Tribute 1 Reptile we control to Special Summon a Dinosaur from the hand. Sinister Serpent
    // comes back every Standby Phase, so it is the cheapest Tribute; a Level 5+ Dinosaur skips its Tributes (2026-11-06).
    if (cardName === 'Ultra Evolution Pill') {
      if (chain || e.player !== p || ![PHASE_MAIN1, PHASE_MAIN2].includes(e.phase)) return -1;
      const reptiles = own.filter(reptile),
        dinos = hand.filter(
          x =>
            data(x).type & TYPE_MONSTER &&
            dinosaur(x) &&
            name(x) !== 'Gilasaurus' &&
            (lvl(x) >= 5 || projectedAttack(x) >= 1700)
        );
      if (!reptiles.length || !dinos.length) return -1;
      const cost = Math.min(...reptiles.map(pillTributeCost)),
        best = Math.max(...dinos.map(projectedAttack));
      return best > cost + 300 ? 88 : -1;
    }
    // Soul Release: banish up to 5 cards from the GYs. Our Giant Rex comes back when banished, 200 ATK stronger for each
    // of our banished Dinosaurs; otherwise only spend it on a big revival target in their GY (2026-11-06).
    if (cardName === 'Soul Release') {
      if (chain || e.player !== p || ![PHASE_MAIN1, PHASE_MAIN2].includes(e.phase)) return -1;
      if (grave.some(x => name(x) === 'Giant Rex') && own.length < 5 && effectsEnabled(p)) return 92;
      return q(1 - p, L.GRAVE).some(x => data(x).type & TYPE_MONSTER && atk(x) >= 2500) ? 60 : -1;
    }
    // Snipe Hunter: judged by snipeNet (expected gain at 2 in 3 rolls against the cheapest discard).
    if (cardName === 'Snipe Hunter') {
      if (chain || c.location !== L.MZONE || e.player !== p) return -1;
      const net = snipeNet(c);
      return net === null
        ? -1
        : net.juragedo
          ? net.best >= 2500
            ? 84
            : -1
          : net.gain >= net.cost + 200
            ? 84 + Math.min(16, (net.gain - net.cost) / 150)
            : -1;
    }
    // Good Goblin Housekeeping: draws, so it is held back near deck-out.
    if (!spent && cardName === 'Good Goblin Housekeeping') {
      const draws = grave.filter(x => x.code === c.code).length + 1;
      if (!optionalDrawSafe(draws)) return -1;
      return 84 + Math.min(20, (draws - 1) * 10);
    }
    // Spell/Trap removal for the back row goes through backScore; monster removal and wipes through removalScore below.
    if (!spent && backRemoval.has(cardName)) {
      return backScore(c);
    }
    // A Set Shrink that makes our Attack Position monster destroy this attacker in the Damage Step does the job and also
    // deals battle damage (White Magical Hat's discard): keep Sakuretsu Armor (Paul McGregor deck review, 2026-11-28).
    if (
      cardName === 'Sakuretsu Armor' &&
      chain &&
      e.player !== p &&
      !spellNegated &&
      e.attackCard?.controller === 1 - p
    ) {
      const attacker = enemy.find(x => same(x, e.attackCard)),
        defender = e.attackTarget && own.find(x => same(x, e.attackTarget));
      const shrink = back.some(x => !face(x) && name(x) === 'Shrink' && !(x.status & STATUS_SET_TURN));
      if (
        shrink &&
        attacker &&
        face(attacker) &&
        defender &&
        face(defender) &&
        defender.position & POS_FACEUP_ATTACK &&
        !resilient(defender, attacker) &&
        combatPower(attacker, defender) >= atk(defender) &&
        combatPower(attacker, defender) - Math.ceil(Math.max(0, data(attacker).attack ?? 0) / 2) < atk(defender)
      )
        return -1;
    }
    // flag Dec 7 (be46f344d4): Mystical Space Typhoon took a Set Raigeki Break that could have destroyed their Set Trap Hole in
    // answer; Yata-Garasu then came through and locked our draws. A Set targeted destroyer about to be destroyed takes a
    // card of theirs with it (not a card already resolving in this chain; Giant Trunade only returns it to the hand).
    if (
      chain &&
      !face(c) &&
      ['Raigeki Break', 'Dust Tornado'].includes(cardName) &&
      !spellNegated &&
      setCardThreatened(c) &&
      !(e.activeChain || []).some(x => e.name(x.code) === 'Giant Trunade') &&
      (cardName !== 'Raigeki Break' || hand.length >= 1)
    ) {
      const chained = x => face(x) && (e.activeChain || []).some(link => link.player !== p && link.code === x.code);
      if (
        [...(cardName === 'Raigeki Break' ? enemy : []), ...theirBack].some(
          x => !chained(x) && removalAffects(c, x, cardName)
        )
      )
        return 95;
    }
    if (!spent && (resourceRemoval.has(cardName) || wipes.has(cardName)))
      return cardName === 'Raigeki Break' ? Math.max(removalScore(c), backScore(c)) : removalScore(c);
    // Cats deck review, 2026-12-08 (Xaddgx's "Cats Chasing a Bird" notes): a Set Jar of Greed or Legacy of Yata-Garasu is bait
    // for their Spell/Trap removal. Drawn when a link of theirs would destroy or return it, when Sacred Phoenix of Nephthys is
    // about to destroy every Spell/Trap, in their End Phase, or in our own turn; not at their first chance (it was flipped in
    // their Draw Phase 81 of 81 times, so their Mystical Space Typhoon always went on a real card).
    if (
      ['Jar of Greed', 'Legacy of Yata-Garasu'].includes(cardName) &&
      c.location === L.SZONE &&
      !face(c) &&
      e.cpuReviewRules?.drawBait?.[p] !== false
    ) {
      const swept = (e.activeChain || []).some(x => !x.inactive && e.name(x.code) === 'Sacred Phoenix of Nephthys');
      if (chain && (setCardThreatened(c) || swept)) return myDeck >= 2 ? 95 : -1;
      if (e.player !== p && e.phase !== PHASE_END) return -1;
    }
    // The Seal of Orichalcos (once per Duel): +500 ATK to all of ours, and it destroys our Special Summoned monsters when it is
    // activated. It had no rule (its text says "destroy"), so it was never activated in 50 duels (Cats deck review,
    // 2026-12-08). Played when it costs little: Rescue Cat's Beasts die at the End Phase anyway, a destroyed Sacred Phoenix of
    // Nephthys comes back next Standby Phase and destroys every Spell/Trap (the Seal survives once), and a destroyed monster
    // turns on Last Will. With their back row out, a Phoenix still able to attack does so first (Seal in Main Phase 2), and a
    // Phoenix coming this turn (cpu-combos phoenixCatReady) comes before the Seal so the Seal destroys it.
    if (cardName === 'The Seal of Orichalcos' && e.cpuReviewRules?.seal?.[p] !== false) {
      if (chain || e.player !== p || !(e.phase === PHASE_MAIN1 || e.phase === PHASE_MAIN2)) return -1;
      const bird = x => name(x) === 'Sacred Phoenix of Nephthys' && face(x) && !x.is_disabled && effectsEnabled(p),
        specialSummoned = own.filter(x => e.specialSummoned?.(x));
      const swing = e.phase === PHASE_MAIN1 && prompt?.to_bp !== false && !openingTurn;
      let loss = specialSummoned.reduce(
        (sum, x) =>
          sum +
          (bird(x)
            ? theirBack.length
              ? -500 * theirBack.length
              : 600
            : e.returnsAtEnd?.(x)
              ? swing
                ? Math.max(0, atk(x))
                : 0
              : targetValue(x)),
        0
      );
      if (
        specialSummoned.length &&
        has(hand, 'Last Will') &&
        e.fieldToGraveTurn?.[p] !== e.turn &&
        own.length - specialSummoned.length < 5 &&
        q(p, L.DECK).some(x => data(x).type & TYPE_MONSTER && (data(x).attack ?? 0) <= 1500)
      )
        loss -= 800;
      if (
        theirBack.length &&
        swing &&
        specialSummoned.some(x => bird(x) && x.position & POS_FACEUP_ATTACK && !(x.attack_count > 0))
      )
        return -1;
      if (theirBack.length && !specialSummoned.some(bird) && combos.phoenixCatReady()) return -1;
      return loss <= 300 ? 88 : -1;
    }
    // Draw spells: used while the Deck can pay the draws (optionalDrawSafe). Number = cards drawn.
    if (
      ['Pot of Greed', 'Graceful Charity', 'Upstart Goblin', 'Jar of Greed', 'Legacy of Yata-Garasu'].includes(cardName)
    )
      return optionalDrawSafe(cardName === 'Pot of Greed' ? 2 : cardName === 'Graceful Charity' ? 3 : 1) ? 95 : -1;
    if (cardName === 'Reckless Greed') return optionalDrawSafe(2) ? (chain && hand.length <= 1 ? 75 : 65) : -1;
    // Character-specific packages: only commit when their real prerequisite is present.
    // Character-specific packages (Dark Magician and Blue-Eyes lines): only played when their key monster is on the field.
    if (['Thousand Knives', 'Dark Magic Attack', 'Dark Magic Curtain', 'Diffusion Wave-Motion'].includes(cardName)) {
      // Also with a weak field and healthy LP in Main Phase 1, when Dark Magician has something to beat: the Arkana deck
      // held it for 7 turns at 6200 LP behind Set 1000-ATK monsters (all-decks review, 2026-11-19).
      if (cardName === 'Dark Magic Curtain')
        return has(q(p, L.DECK), 'Dark Magician') &&
          own.length < 5 &&
          ((!own.length && e.lp[p] > 2000) ||
            (e.player === p &&
              e.phase === PHASE_MAIN1 &&
              e.lp[p] >= 4000 &&
              !own.some(x => face(x) && atk(x) >= 2500) &&
              (!enemy.length || enemy.some(x => known(x) && power(x) < 2500))))
          ? 98
          : -1;
      if (cardName === 'Diffusion Wave-Motion')
        return e.lp[p] > 1500 &&
          remainingAttackers().some(
            x =>
              race(x) === 'Spellcaster' &&
              lvl(x) >= 7 &&
              enemy.filter(defender => !known(defender) || atk(x) > power(defender)).length >= 2
          )
          ? 85
          : -1;
      return has(own, 'Dark Magician') && (cardName === 'Thousand Knives' ? enemy.length : theirBack.length) ? 110 : -1;
    }
    if (cardName === 'Burst Stream of Destruction')
      return has(own, 'Blue-Eyes White Dragon') && enemy.length ? 115 : -1;
    if (cardName === 'The Flute of Summoning Dragon')
      return has(own, 'Lord of D.') &&
        hand.some(x => race(x) === 'Dragon' && name(x) !== 'Lord of D.' && atk(x) >= 1200) &&
        own.length < 5
        ? 96
        : -1;
    if (cardName === 'Stamping Destruction') return dragonFace.length && theirBack.length ? 105 : -1;
    if (cardName === 'Toon Table of Contents') return q(p, L.DECK).some(x => name(x).includes('Toon')) ? 93 : -1;
    if (cardName === 'Amplifier') return has(own, 'Jinzo') ? 60 : -1;
    // Poison Fangs (Continuous): 500 more each time a Beast deals battle damage. It had no rule and was never activated
    // (MAGIKYLE, Discord 2026-11-28). In our Main Phase with a Beast on the field or in hand, while the burn still hurts.
    if (cardName === 'Poison Fangs')
      return !chain &&
        e.player === p &&
        [PHASE_MAIN1, PHASE_MAIN2].includes(e.phase) &&
        burnDamage(500) > 0 &&
        [...own.filter(face), ...hand].some(x => data(x).type & TYPE_MONSTER && race(x) === 'Beast')
        ? e.phase === PHASE_MAIN1
          ? 66
          : 50
        : -1;
    // Dandylion deck review (Xaddgx, Discord 2026-12-07; 2026-12-08). With no rule, The World Tree (602 offers in 30
    // duels) and Foolish Burial (779: the generic guess refuses "destroy" and has no case for "send to the GY") were never
    // activated and Gigaplant's Special Summon never used (Des Dendle's equip is deck_policy's Union rule).
    // The World Tree: activate one copy at once (its counters come from any face-up Plant destroyed, Fluff Tokens too); a
    // second only in Main Phase 2 with room. Face-up, its 3 options by description: 0 = +400 (1 counter), 1 = destroy
    // (2), 2 = revive a Plant (3). The engine offers only the options the counters pay for.
    if (cardName === 'The World Tree') {
      // The idle option carries no position: read the field card (a face-up Tree's +400 read as a second copy, 2026-12-08).
      const live = c.location === L.SZONE ? back.find(x => same(x, c)) || c : c;
      if (c.location === L.HAND || (c.location === L.SZONE && !face(live))) {
        if (e.player !== p || ![PHASE_MAIN1, PHASE_MAIN2].includes(e.phase)) return -1;
        const faceUpCopies = back.filter(x => face(x) && name(x) === cardName).length,
          free = (e.aiModifiers?.spellTrapZones ?? 5) - back.filter(x => x.sequence < 5).length;
        return !faceUpCopies ? 72 : free >= 3 && e.phase === PHASE_MAIN2 ? 40 : -1;
      }
      if (chain || e.player !== p || ![PHASE_MAIN1, PHASE_MAIN2].includes(e.phase)) return -1;
      const opt = Number(BigInt(c.description || 0) & 0xfffffn);
      if (opt === 1) {
        const best = Math.max(
          0,
          ...enemy
            .filter(x => !reservedForRemoval(x) && removalAffects(c, x, cardName, { destroy: true, targeting: true }))
            .map(targetValue)
        );
        return best >= 1400 ? 96 : theirBack.some(x => face(x) && data(x).type & TYPE_STAYS_ON_FIELD) ? 84 : -1;
      }
      if (opt === 2)
        return own.length < 5 &&
          grave.some(x => data(x).type & TYPE_MONSTER && race(x) === 'Plant' && projectedAttack(x) >= 1500)
          ? 95
          : -1;
      if (opt === 0) {
        if (
          e.phase !== PHASE_MAIN1 ||
          openingTurn ||
          battleLocked ||
          prompt?.to_bp === false ||
          worldTreeFlowers(live) === 2
        )
          return -1;
        const ready = remainingAttackers().filter(x => race(x) === 'Plant');
        return ready.some(attacker =>
          enemy.some(
            defender => known(defender) && atk(attacker) <= power(defender) && atk(attacker) + 400 > power(defender)
          )
        ) ||
          (!enemy.length &&
            ready.length &&
            ready.reduce((sum, x) => sum + atk(x), 0) < e.lp[1 - p] &&
            ready.reduce((sum, x) => sum + atk(x), 0) + 400 >= e.lp[1 - p])
          ? 70
          : -1;
      }
      return -1;
    }
    // Foolish Burial: Dandylion to the GY is two Fluff Tokens now (Tribute, Metamorphosis, Share the Pain and Horn of Heaven
    // fodder); else a Gigaplant to bring back (a face-up Gigaplant, Monster Reborn, Call of the Haunted).
    if (cardName === 'Foolish Burial' && !necross && !chain) {
      if (e.player !== p || ![PHASE_MAIN1, PHASE_MAIN2].includes(e.phase)) return -1;
      const deck = q(p, L.DECK);
      if (own.length <= 3 && deck.some(x => name(x) === 'Dandylion')) return 80;
      const revive =
        (own.some(x => face(x) && name(x) === 'Gigaplant') && own.length < 5) ||
        [...hand, ...back].some(x => ['Monster Reborn', 'Call of the Haunted'].includes(name(x)));
      return revive && deck.some(x => name(x) === 'Gigaplant') ? 60 : -1;
    }
    // Gigaplant (a Gemini monster, Normal Summoned again on the field): once per turn a Plant or Insect from hand or GY.
    if (cardName === 'Gigaplant' && c.location === L.MZONE)
      return !chain && own.length < 5 && gigaplantPick() ? 90 : -1;
    // Vampiric Orchis' Normal Summon trigger: Des Dendle from the hand.
    if (cardName === 'Vampiric Orchis') return own.length < 5 && has(hand, 'Des Dendle') ? 90 : -1;
    // Animal March deck review (MAGIKYLE, Discord 2026-11-29). These had no rule: Stray Lambs was never activated (310
    // offers in 30 duels), Spirit Barrier never flipped (1450 chain windows), and Big March fell to the generic guess.
    // Stray Lambs: two Beast Tokens, but no Normal/Flip/Special Summon after it this turn (a Set still is). In Main Phase
    // 2 nothing was summoned (the engine only offers it then): two more blockers. In Main Phase 1 only when no monster
    // in hand would be Normal Summoned face-up or Tribute Summoned, since it forbids that.
    if (cardName === 'Stray Lambs') {
      if (chain || e.player !== p || ![PHASE_MAIN1, PHASE_MAIN2].includes(e.phase) || own.length > 3) return -1;
      if (e.phase === PHASE_MAIN2) return 58;
      const tribute =
        own.some(x => !(x.position & POS_FACEUP) || atk(x) < 1500) &&
        hand.some(
          x =>
            data(x).type & TYPE_MONSTER &&
            (lvl(x) === 5 || lvl(x) === 6 || name(x) === 'Behemoth the King of All Animals')
        );
      return tribute || hand.some(x => data(x).type & TYPE_MONSTER && lvl(x) <= 4 && !preferSet(x)) ? -1 : 58;
    }
    // Spirit Barrier (Continuous Trap): no battle damage to us while we control a monster. Flip it when they attack and
    // we have a monster; once up it stays.
    if (cardName === 'Spirit Barrier')
      return chain &&
        e.player !== p &&
        e.phase === PHASE_BATTLE_START &&
        !e.inDamageStep &&
        e.attackCard?.controller === 1 - p &&
        own.length &&
        !back.some(x => face(x) && name(x) === cardName)
        ? 80
        : -1;
    // The Big March of Animals: our face-up Beasts gain 200 ATK per face-up Beast we control this turn. In Main Phase 1
    // when one of our Beast attackers then beats a monster it could not, or the direct attacks (with Poison Fangs) become
    // lethal. In battle like Reinforcements: our Beast in the battle wins only with it.
    if (cardName === 'The Big March of Animals') {
      const boost = 200 * own.filter(x => face(x) && statRace(x) === 'Beast').length;
      if (!boost) return -1;
      if (chain && e.attackCard) {
        if (e.player !== p && !(e.inDamageStep || e.phase === PHASE_DAMAGE || e.phase === PHASE_DAMAGE_CAL)) return -1;
        const our = own.find(x => same(x, e.attackCard) || same(x, e.attackTarget)),
          other = enemy.find(x => same(x, e.attackCard) || same(x, e.attackTarget));
        if (
          !our ||
          !face(our) ||
          !(our.position & POS_FACEUP_ATTACK) ||
          statRace(our) !== 'Beast' ||
          e.battleProtected?.[e.player === p ? 1 - p : p]
        )
          return -1;
        return (other && known(other) && atk(our) <= power(other) && atk(our) + boost > power(other)) ||
          (!other && e.player === p && atk(our) < e.lp[1 - p] && atk(our) + boost >= e.lp[1 - p])
          ? 95
          : -1;
      }
      if (chain || e.player !== p || e.phase !== PHASE_MAIN1) return -1;
      // Face-up Defense Position Beasts that may still change position count too (Tokens are Beasts by their live race):
      // boosted, the Sheep switch to Attack Position and attack, the deck's plan.
      const ready = remainingAttackers().filter(x => statRace(x) === 'Beast');
      const swing =
        e.player === p && !openingTurn && !battleLocked && prompt?.to_bp !== false
          ? own.filter(
              x =>
                face(x) &&
                !(x.position & POS_FACEUP_ATTACK) &&
                statRace(x) === 'Beast' &&
                !attackBlocked(x, p) &&
                (prompt?.pos_changes || []).some(change => same(change, x))
            )
          : [];
      const attackers = [...ready, ...swing];
      if (!attackers.length) return -1;
      const fangs = 500 * back.filter(x => face(x) && name(x) === 'Poison Fangs').length,
        hit = (list, bonus) => list.reduce((sum, x) => sum + atk(x) + bonus + fangs, 0);
      const flips = attackers.some(attacker =>
        enemy.some(
          defender => known(defender) && atk(attacker) <= power(defender) && atk(attacker) + boost > power(defender)
        )
      );
      return flips || (!enemy.length && hit(ready, 0) < e.lp[1 - p] && hit(attackers, boost) >= e.lp[1 - p]) ? 70 : -1;
    }
    // Catnipped Kitty: one of their face-up monsters has 0 DEF this turn. When it is in Defense Position and one of our
    // attackers cannot beat its DEF, or Enraged Battle Ox makes the attack pierce.
    if (cardName === 'Catnipped Kitty') {
      if (chain || e.player !== p || e.phase !== PHASE_MAIN1) return -1;
      const attackers = remainingAttackers(),
        battleOx = own.some(x => face(x) && enabled(x) && name(x) === 'Enraged Battle Ox');
      return attackers.length &&
        enemy.some(
          defender =>
            face(defender) &&
            !(defender.position & POS_FACEUP_ATTACK) &&
            def(defender) > 0 &&
            (battleOx || attackers.some(attacker => atk(attacker) <= def(defender)))
        )
        ? 68
        : -1;
    }
    // Insect / Plant / Beast deck cards below: simple conditions on what the field holds.
    if (cardName === 'Insect Barrier') return enemy.some(x => face(x) && race(x) === 'Insect') ? 70 : -1;
    if (cardName === 'Eradicating Aerosol')
      return enemy.filter(x => face(x) && race(x) === 'Insect').length >
        own.filter(x => face(x) && race(x) === 'Insect').length
        ? 110
        : -1;
    if (cardName === 'DNA Surgery') return has(back, 'Insect Barrier') ? 85 : -1;
    if (cardName === 'Multiplication of Ants')
      return own.length <= 2 && own.some(x => race(x) === 'Insect' && atk(x) < 1000) ? 65 : -1;
    if (cardName === 'Jam Breeding Machine')
      return !own.length && !hand.some(x => data(x).type & TYPE_MONSTER && lvl(x) <= 4) ? 40 : -1;
    if (cardName === 'Exchange of the Spirit')
      return e.lp[p] > 2000 && q(1 - p, L.GRAVE).length < grave.length ? 80 : -1;
    // Recovering an equip is not worth sacrificing a stronger established monster.
    if (cardName === 'Axe of Despair' && c.location === L.GRAVE)
      return own.some(
        x =>
          atk(x) <= 1000 && !exodiaPieces.has(x.code) && !['Relinquished', 'Thousand-Eyes Restrict'].includes(name(x))
      )
        ? 35
        : -1;
    // On the opponent's turn the position change only matters while their monster is attacking;
    // afterwards they simply switch it back in Main Phase 2.
    // Enemy Controller: sets e.controllerChoice (read by duel.js to pick the mode) and scores the activation.
    if (cardName === 'Enemy Controller') {
      e.controllerChoice = e.player === p ? controllerPlan(c, chain) : null;
      return e.player === p ? (e.controllerChoice?.score ?? -1) : chain ? controllerStopValue(c) : -1;
    }
    // Almighty makes these fixed ATK/DEF losses fail against the opponent's monsters.
    if (
      relic(1 - p, 'almighty') &&
      ['Shrink', 'Mask of Weakness', 'Curse of Aging', 'Micro Ray', 'Bark of Dark Ruler'].includes(cardName)
    )
      return -1;
    // Its optional effect may destroy any Spell/Trap, so only use it on the opponent's.
    // Mobius the Frost Monarch destroys up to 2 Spells/Traps; only worth it when their back row has a card that can be destroyed.
    if (cardName === 'Mobius the Frost Monarch') return theirBack.some(x => !effectShielded(x)) ? 100 : -1;
    // Daedalus deck review, 2026-11-30 (Araw's Deadalus Bomb): the face-up Umi it sends is the cost, not a card the wipe
    // loses, and only a face-up Umi of ours pays it (A Legendary Ocean is always treated as "Umi").
    // Aqua Spirit's Standby Phase switch (no rule before): only when a switch helps us (aquaSpiritScore).
    if (cardName === 'Aqua Spirit' && c.location === L.MZONE)
      return e.player !== p && enemy.some(x => aquaSpiritScore(x) >= 0) ? 75 : -1;
    if (cardName === 'Levia-Dragon - Daedalus') {
      const fuel = x => face(x) && ['Umi', 'A Legendary Ocean'].includes(name(x));
      return back.some(fuel) &&
        enemyPower + theirBack.length * 800 > ownPower - atk(c) + back.filter(x => !fuel(x)).length * 800
        ? 115
        : -1;
    }
    // Their once-per-turn turn face-down waits for Main Phase 2 while the monster has an attack to make, as Giant Axe Mummy's
    // does: Swarm of Locusts went face-down in Main Phase 1 beside 4200 damage into 5100 LP, its own 1000 ATK direct attack
    // the lethal one (flag 103f01b2, 2026-11-28).
    // The engine offers it in the summon's chain window too; its description tells it from the Flip Summon trigger.
    if (
      ['Guardian Sphinx', 'Swarm of Scarabs', 'Swarm of Locusts'].includes(cardName) &&
      c.location === L.MZONE &&
      (!chain || /face-down/i.test(e.description?.(c.description) || ''))
    ) {
      const self = own.find(x => same(x, c)) || c;
      if (
        face(self) &&
        self.position & POS_FACEUP_ATTACK &&
        e.player === p &&
        e.phase === PHASE_MAIN1 &&
        prompt?.to_bp !== false &&
        !battleLocked &&
        !openingTurn &&
        !attackBlocked(self, p) &&
        !(self.attack_count > 0) &&
        atk(self) > 0 &&
        (!enemy.length || enemy.some(x => known(x) && atk(self) > power(x)))
      )
        return -1;
    }
    // Flip monsters whose effect hits their side: Guardian Sphinx, Swarm of Scarabs and Swarm of Locusts when there is something to hit.
    if (cardName === 'Guardian Sphinx') return enemy.length ? 110 : -1;
    if (cardName === 'Swarm of Scarabs') return enemy.length ? 100 : -1;
    if (cardName === 'Swarm of Locusts') return theirBack.some(x => !effectShielded(x)) ? 100 : -1;
    // Spellbinding Circle: stops a strong or chained monster of theirs.
    if (cardName === 'Spellbinding Circle')
      return enemy.some(
        x =>
          face(x) &&
          removalAffects(c, x, cardName) &&
          !reservedForRemoval(x) &&
          (chain || (x.position & POS_FACEUP_ATTACK && atk(x) >= 1700))
      )
        ? 85
        : -1;
    // flag Dec 8 (326aad38): Ekibyo Drakmord went on a face-up Gearfried the Iron Knight, which destroys every Equip Card put
    // on it. A hostile equip whose only targets break equips is not played (a Set monster's effect is not on, so it may take one).
    if (hostileEquips.has(cardName) && cardName !== 'Snatch Steal' && enemy.length && enemy.every(equipBreaker))
      return -1;
    if (cardName === 'Mask of the Accursed' && (e.player !== p || e.phase !== PHASE_MAIN2)) return -1;
    // Flint locks their monster: -300 ATK, no attack, no position change (also keeps a big monster stuck in Defense).
    // Their threat only: one stronger than our best, 1600+ ATK, or one the -300 lets our attacker beat. Not when our
    // attackers destroy every such monster this turn anyway, as with Mask of the Accursed (Vagabond deck review, 2026-11-29:
    // with no rule it was scored as a buff and Flint went on our own monster).
    if (cardName === 'Flint') {
      const best = Math.max(0, ...own.filter(face).map(x => (x.position & POS_FACEUP_ATTACK ? atk(x) : def(x))));
      const flinted = x =>
        [...back, ...theirBack].some(
          backCard => name(backCard) === 'Flint' && same(backCard.equipCard || backCard.equip_card, x)
        );
      const threats = enemy.filter(
        x =>
          face(x) &&
          atk(x) > 0 &&
          !flinted(x) &&
          !attackBlocked(x, 1 - p) &&
          removalAffects(c, x, cardName, { destroy: false, targeting: true }) &&
          !reservedForRemoval(x) &&
          (atk(x) > best ||
            atk(x) >= 1600 ||
            (x.position & POS_FACEUP_ATTACK &&
              own.some(
                attacker =>
                  face(attacker) &&
                  attacker.position & POS_FACEUP_ATTACK &&
                  atk(attacker) <= atk(x) &&
                  atk(attacker) > atk(x) - 300
              )))
      );
      if (!threats.length || e.player !== p) return -1;
      // Our Set or Defense Position monsters that can still switch to Attack count too: Flint went on a 0 DEF Goblin Attack Force
      // that the Set Moai, switched to Attack right after, destroyed anyway (same review).
      const switchable = attacker => (prompt?.pos_changes || []).some(x => same(x, attacker)),
        hitters = own
          .filter(
            attacker =>
              ((face(attacker) && attacker.position & POS_FACEUP_ATTACK) || switchable(attacker)) &&
              !attacker.attack_count &&
              !attackBlocked(attacker, p)
          )
          .map(attacker => ({ ...attacker, position: POS_FACEUP_ATTACK }));
      if (
        e.phase === PHASE_MAIN1 &&
        prompt?.to_bp === true &&
        threats.every(threat =>
          hitters.some(
            attacker =>
              combatPower(attacker, threat) > power(threat) &&
              attackScore(attacker, threat, { dmg: battleDamage(combatPower(attacker, threat) - power(threat)) }) >
                VETO_LINE
          )
        )
      )
        return -1;
      return 80;
    }
    // Nightmare Wheel / Mask of the Accursed: equip on their monster; kept back when our attackers already beat every target.
    if (['Nightmare Wheel', 'Mask of the Accursed'].includes(cardName)) {
      const targets = enemy.filter(
        x => face(x) && removalAffects(c, x, cardName, { destroy: false, targeting: true }) && !reservedForRemoval(x)
      );
      if (!targets.length) return -1;
      // Do not spend the equip when every usable target can already be safely
      // destroyed in battle this turn; let the CPU take that free removal first.
      if (
        cardName === 'Mask of the Accursed' &&
        e.player === p &&
        e.phase === PHASE_MAIN1 &&
        prompt?.to_bp === true &&
        targets.every(target =>
          own.some(
            attacker =>
              face(attacker) &&
              attacker.position & POS_FACEUP_ATTACK &&
              !attacker.attack_count &&
              !attackBlocked(attacker, p) &&
              combatPower(attacker, target) > power(target) &&
              attackScore(attacker, target, { dmg: battleDamage(combatPower(attacker, target) - power(target)) }) >
                VETO_LINE
          )
        )
      )
        return -1;
      return 85;
    }
    if (cardName === 'Mask of Dispel') return theirBack.some(x => face(x) && data(x).type & TYPE_SPELL) ? 55 : -1;
    if (cardName === 'Shield & Sword') return shieldSwordScore();
    // Skull Dice: -600 to their attacker's ATK; used when that stops a loss or lethal.
    if (cardName === 'Skull Dice') {
      const attacker = e.attackCard && enemy.find(x => same(x, e.attackCard));
      if (!chain || !attacker) return -1;
      const reduced = Math.max(0, combatPower(attacker, e.attackTarget) - 600),
        target = e.attackTarget && own.find(x => same(x, e.attackTarget));
      if (!target) return battleDamage(combatPower(attacker)) >= e.lp[p] && battleDamage(reduced) < e.lp[p] ? 80 : -1;
      const limit = target.position & POS_FACEUP_ATTACK ? combatPower(target, attacker) : def(target);
      return (target.position & POS_FACEUP_ATTACK ? reduced < limit : reduced <= limit) ? 80 : -1;
    }
    // Graceful Dice / Acid Trap Hole: simple conditions (a monster each side; an unknown Set monster of theirs).
    if (cardName === 'Graceful Dice') return chain && enemy.length && own.some(face) ? 80 : -1;
    if (cardName === 'Acid Trap Hole')
      return enemy.some(
        x => !face(x) && !reservedForRemoval(x) && (!e.knownFieldCard?.(p, x) || hiddenDefense(x) <= 2000)
      )
        ? 95
        : -1;
    // Activation lists carry no position; read it from the card on the field.
    // Temple of the Kings: activate (125) when Mystical Beast of Serket can be played with it; once face-up, only while an upgrade is possible.
    const templeFaceUp =
      cardName === 'Temple of the Kings' && c.location === L.SZONE && face(back.find(x => same(x, c)) || c);
    if (
      cardName === 'Temple of the Kings' &&
      !templeFaceUp &&
      [...own, ...hand].some(x => name(x) === 'Mystical Beast of Serket')
    )
      return 125;
    if (templeFaceUp) return templeUpgradeAvailable() ? 100 : -1;
    // flag/Discord Nov 30b (flag 05bb40d0, The Chef deck): Bad Reaction to Simochi had no rule and was never activated. Chain it
    // to their LP gain (Enchanted Javelin, Fairy Box's...), else flip it up at once: heals from relics cannot be answered.
    if (cardName === 'Bad Reaction to Simochi') {
      if (c.location !== L.SZONE || face(c) || !healingAllowed(1 - p)) return -1;
      const heals = (e.activeChain || []).some(
        x =>
          !x.inactive &&
          x.player !== p &&
          /gains? (?:\d+ )?(?:LP|Life Points)|gain (?:Life Points|LP) equal|recovers?/i.test(
            e.cards.get(x.code)?.desc || ''
          )
      );
      return heals ? 98 : (e.activeChain || []).some(x => !x.inactive) ? -1 : 60;
    }
    if (cardName === 'Dark Spirit of the Silent') {
      // It only stops this attack: the monster it forces to attack was going to attack anyway. Spent on Nightmare
      // Penguin (1700) it sent Abyss Soldier in for 2600 instead (flag d03c8435, 2026-11-10), so save it for the
      // biggest attack still to come unless this one is lethal.
      if (!chain || e.player === p || e.attackCard?.controller !== 1 - p) return -1;
      // flag/Discord Nov 30b (flag b1f59116): chained on our own Sakuretsu Armor it resolves first and cancels the attack, so
      // the Armor no longer destroys the attacker (Blue-Eyes Ultimate Dragon survived). Our chain already answers this attack.
      if ((e.activeChain || []).some(x => !x.inactive && x.player === p && attackStops.has(e.name(x.code)))) return -1;
      const attacker = enemy.find(x => same(x, e.attackCard));
      if (!attacker) return 95;
      if (!e.attackTarget && atk(attacker) >= e.lp[p]) return 95;
      // flag Dec 7 (70bcc80ce4): the monster forced to attack instead had already attacked, so the redirect gave it a second
      // attack: Divine Dragon Ragnarok (1900) hit us in place of Dark Blade (1800). Our pick is their weakest other face-up
      // Attack Position monster (targetScore); when that one has attacked, it only pays off if it hits for less.
      const forced = enemy
        .filter(x => !same(x, attacker) && face(x) && x.position & POS_FACEUP_ATTACK)
        .sort((a, b) => atk(a) - atk(b))[0];
      if (forced && forced.attack_count > 0 && atk(forced) >= atk(attacker)) return -1;
      const later = enemy.filter(
        x =>
          !same(x, attacker) && face(x) && x.position & POS_FACEUP_ATTACK && !x.attack_disabled && !(x.attack_count > 0)
      );
      return later.some(x => atk(x) > atk(attacker)) ? -1 : 95;
    }
    // Reactive Traps (Widespread Ruin, Lightforce Sword, Blast Held by a Tribute, Judgment of Anubis, White Hole): only in answer on their turn.
    if (
      ['Widespread Ruin', 'Lightforce Sword', 'Blast Held by a Tribute', 'Judgment of Anubis', 'White Hole'].includes(
        cardName
      )
    )
      return chain && e.player !== p ? 95 : -1;
    // Trap Monsters that summon themselves (Embodiment of Apophis, Metal Reflect Slime): with a free monster zone, in battle windows or in our own turn.
    if (['Embodiment of Apophis', 'Metal Reflect Slime'].includes(cardName))
      return own.length < 5 && (!chain || (e.phase >= PHASE_BATTLE_START && e.phase < PHASE_MAIN2)) ? 65 : -1;
    // flag Dec 7 (3e06b465a4): Bait Doll had no rule and was played with only our own Set Rite of Spirit to target. It needs a
    // Set card of theirs in the Spell & Trap Zone (and its pick never takes ours, targetScore).
    if (cardName === 'Bait Doll') return theirBack.some(x => !face(x) && x.sequence < 5) ? 55 : -1;
    if (cardName === 'Card of Safe Return') return myDeck > 8 ? 45 : -1;
    if (cardName === 'Coffin Seller' || cardName === 'Temple of the Kings') return 45;
    // flag Dec 7 (05512797db): the "no second Steelcage beside our face-up Swords/Steelcage" rule further down was never
    // reached because this line returned first; Magician of Faith recycled Steelcage onto a face-up Swords of Revealing Light.
    // Steelcage / Swords: never a second lock beside a face-up Steelcage or Swords (see the rule at Swords below).
    if (
      cardName === "Nightmare's Steelcage" &&
      back.some(x => face(x) && !same(x, c) && ["Nightmare's Steelcage", 'Swords of Revealing Light'].includes(name(x)))
    )
      return -1;
    // Nightmare's Steelcage and The Dark Door stall: used only when their board is dangerous.
    if (["Nightmare's Steelcage", 'The Dark Door'].includes(cardName)) return danger ? 70 : -1;
    // Dragon Capture Jar locks every face-up Dragon in Defense Position, ours included.
    if (cardName === 'Dragon Capture Jar') {
      const attackPower = side =>
        (side === p ? own : enemy)
          .filter(x => face(x) && x.position & POS_FACEUP_ATTACK && race(x) === 'Dragon')
          .reduce((sum, x) => sum + atk(x), 0);
      return danger && attackPower(1 - p) > attackPower(p) ? 70 : -1;
    }
    // Small conditional rules for single cards: Spiritualism (their back row), Cyber Shield (a Harpie Lady of ours), Follow Wind (Winged Beast) ...
    if (cardName === 'Spiritualism') return theirBack.length ? 90 : -1;
    if (equipRaces[cardName] || equipAttributes[cardName]) return own.some(x => face(x) && equipUseful(c, x)) ? 65 : -1;
    if (cardName === 'Cyber Shield') return own.some(x => face(x) && harpieLady(x)) ? 65 : -1;
    if (cardName === 'Follow Wind') return own.some(x => face(x) && race(x) === 'Winged Beast') ? 60 : -1;
    // Time Machine: revives our monster that was just destroyed in battle (e.battleLosses holds the battle's losers).
    if (cardName === 'Time Machine') {
      const losses = e.battleLosses || [],
        lost = losses[0];
      return chain &&
        losses.length === 1 &&
        lost.controller === p &&
        !exodiaPieces.has(lost.code) &&
        own.length < 5 &&
        q(lost.graveController, L.GRAVE).some(x => x.code === lost.code)
        ? 90
        : -1;
    }
    // Fake Trap, Magical Hats, Interdimensional Matter Transporter, The Mask of Remnants, Revival Jam: simple board conditions.
    if (cardName === 'Fake Trap')
      return chain && back.filter(x => data(x).type & TYPE_TRAP).length > 1 && e.effect?.player !== p ? 95 : -1;
    if (cardName === 'Magical Hats')
      return chain &&
        own.length < 4 &&
        e.player !== p &&
        q(p, L.DECK).filter(x => data(x).type & TYPE_SPELL_OR_TRAP).length >= 2
        ? 85
        : -1;
    if (cardName === 'Interdimensional Matter Transporter')
      return chain && e.effect?.player !== p && own.some(x => face(x) && atk(x) >= 1800) ? 80 : -1;
    if (cardName === 'The Mask of Remnants')
      return has(own, 'Masked Beast Des Gardius') ? -1 : hand.length < 3 ? 20 : -1;
    if (cardName === 'Revival Jam')
      return e.lp[p] > 2500 &&
        own.length < 3 &&
        (!back.some(x => face(x) && name(x) === 'Card of Safe Return') || optionalDrawSafe(1))
        ? 65
        : -1;
    // Kuriboh: discard it to cancel one battle's damage, but only for a hit large enough to matter or lethal.
    // Kuriboh: one discard already makes this battle damage 0, and small damage is not worth the card (flag b8d62d67,
    // 2026-11-29: two Kuriboh were chained to one Rogue Doll attack for 500 damage at 6000 LP).
    if (cardName === 'Kuriboh') {
      if (!chain || e.battleProtected?.[p]) return -1;
      if ((e.activeChain || []).some(link => !link.inactive && link.player === p && e.name(link.code) === 'Kuriboh'))
        return -1;
      const attacker = e.attackCard && enemy.find(x => same(x, e.attackCard));
      if (!attacker) return 95;
      const defender = e.attackTarget && own.find(x => same(x, e.attackTarget));
      const raw = !defender
          ? atk(attacker)
          : defender.position & POS_FACEUP_ATTACK
            ? atk(attacker) - atk(defender)
            : pierce(attacker)
              ? atk(attacker) - power(defender)
              : 0,
        damage = battleDamage(raw, 1 - p);
      // flag Dec 7 (5a1272b041): Kuriboh went on a 1700 direct attack and the 3000 ATK Sanga of the Thunder hit next. When a
      // stronger monster of theirs can still attack this turn and this hit is not lethal, Kuriboh waits for it.
      if (
        damage < e.lp[p] &&
        enemy.some(
          x =>
            !same(x, attacker) &&
            face(x) &&
            x.position & POS_FACEUP_ATTACK &&
            !x.attack_disabled &&
            !(x.attack_count > 0) &&
            !attackBlocked(x, 1 - p) &&
            atk(x) > atk(attacker)
        )
      )
        return -1;
      return damage >= e.lp[p] ? 120 : damage > 0 && (damage >= 1500 || damage >= e.lp[p] * 0.3) ? 95 : -1;
    }
    // flag Dec 7 (1cc240c38c, 2519569d67): the player's Gilasaurus asks us whether to Special Summon from our GY. The rule
    // below is for our own Gilasaurus (it judged the player's GY), so a free monster was always declined.
    // Gilasaurus: its Special Summon prompt may also come from THEIR Gilasaurus (it revives from our graveyard then).
    if (cardName === 'Gilasaurus' && chain && (c.controller ?? c.player ?? p) !== p)
      return own.length < 5 && q(p, L.GRAVE).some(x => data(x).type & TYPE_MONSTER) ? 80 : -1;
    if (cardName === 'Gilasaurus')
      return own.length < 4 && !q(1 - p, L.GRAVE).some(x => data(x).type & TYPE_MONSTER && atk(x) > 1400) ? 80 : -1;
    if (cardName === 'Viser Des') return enemy.length ? 80 : -1;
    // Little-Winguard and monsters with an optional position switch: switch only to the position that fares better (betterPosition).
    // Little-Winguard's End Phase switch (and any optional switch of this card): only into the position
    // that fares better, so it never undoes a manual switch to Defense.
    if (
      cardName === 'Little-Winguard' ||
      (c.location === L.MZONE &&
        /You can change (?:the battle position of this card|this card's battle position)/i.test(text))
    ) {
      const live = own.find(x => same(x, c)),
        better = live && face(live) ? betterPosition(live) : null;
      return better !== null && better !== !!(live.position & POS_FACEUP_ATTACK) ? 60 : -1;
    }
    if (cardName === 'Cyber Raider') return theirBack.some(x => face(x) && data(x).type & TYPE_EQUIP) ? 80 : -1;
    // Sergei Ivanoff deck review (Xaddgx's list), 2026-12-08: only DARK monsters already face-up counted, so with the attacker
    // still in hand it was refused 583 of 629 times in 60 duels and Terraforming fetched it for nothing. A DARK monster we can
    // Normal Summon now counts too (duel.js lays the Field Spell before the summon it boosts).
    // flag Dec 11 (556a5b17): a stat Field Spell that would replace a face-up one (ours always, theirs under Master Rule 1/2)
    // and leave our face-up monsters worse off against theirs is not played (Wasteland over our own Gaia Power).
    if (cardData.type & TYPE_FIELD && fieldSwapLoses(c)) return -1;
    if (cardName === 'Mystic Plasma Zone') {
      // Only when our strongest such summon is DARK: an EARTH Goblin Attack Force was summoned after it and the Zone only lifted
      // their Archfiends and Dark Necrofear (same review, sim games 21 and 53).
      const best = (prompt?.summons || [])
        .filter(x => lvl(x) <= 4)
        .sort((a, b) => (data(b).attack ?? 0) - (data(a).attack ?? 0))[0];
      const coming =
        e.player === p && e.cpuReviewRules?.sergeiMonk?.[p] !== false && best && hasAttribute(best, 'DARK') ? 1 : 0;
      return own.filter(x => face(x) && hasAttribute(x, 'DARK')).length + coming >
        enemy.filter(x => face(x) && hasAttribute(x, 'DARK')).length
        ? 60
        : -1;
    }
    // Field Spells that boost a Type: Yami (Fiend/Spellcaster +200, Fairy -200), Mountain (Dragon, Winged Beast, Thunder +200), Wasteland (Dinosaur, Zombie, Rock): played when the net boost favours us.
    if (cardName === 'Yami' || cardName === 'Mountain') {
      const bonus = x =>
        cardName === 'Yami'
          ? ['Fiend', 'Spellcaster'].includes(race(x))
            ? 200
            : race(x) === 'Fairy'
              ? -200
              : 0
          : ['Dragon', 'Winged Beast', 'Thunder'].includes(race(x))
            ? 200
            : 0;
      const net =
        own.filter(face).reduce((sum, x) => sum + bonus(x), 0) -
        enemy.filter(face).reduce((sum, x) => sum + bonus(x), 0);
      return net > 0 ? 60 : -1;
    }
    if (cardName === 'Wasteland')
      return own.filter(x => face(x) && ['Dinosaur', 'Zombie', 'Rock'].includes(race(x))).length >
        enemy.filter(x => face(x) && ['Dinosaur', 'Zombie', 'Rock'].includes(race(x))).length
        ? 60
        : -1;
    // Coin cards (Sid T3 review, 2026-11-12). A face-up Second Coin Toss not yet used this turn redoes our bad toss
    // (coinRedo), so a 50% toss becomes 75%.
    // Second Coin Toss had no rule and was never activated (869 offers, 0 uses in 50 duels). One face-up copy is enough:
    // its redo is once per turn per player. 82 puts it among the planned plays (duel.js idle: 80+ go by score, lower ones
    // by hand order), so it lands before a Cup of Ace that wants its redo.
    if (cardName === 'Second Coin Toss') return back.some(x => face(x) && name(x) === cardName) ? -1 : 82;
    // Cup of Ace: played (holding it was 4 wins worse in 50 duels), after any Second Coin Toss in hand. Never with fewer than 3 cards left in our Deck.
    if (cardName === 'Cup of Ace') return myDeck < 3 ? -1 : coinRedoReady() ? 60 : 40;
    // Gambler of Legend: 3 heads destroy all their monsters, 2 discard a random card from their hand, 1 destroys one of
    // our cards, 0 discards our hand. Use it only when that gamble is worth it on this board.
    // Gambler of Legend: expected value of the coin toss outcomes (heads count 3, 2, 1, 0 as listed above), with Second Coin Toss improving the odds.
    if (cardName === 'Gambler of Legend') {
      const redo = coinRedoReady(),
        threeHeads = redo ? 3 / 16 : 1 / 8,
        twoHeads = redo ? 9 / 16 : 3 / 8,
        oneHead = redo ? 3 / 16 : 3 / 8,
        noHeads = redo ? 1 / 16 : 1 / 8;
      const sweep = enemy.reduce((sum, x) => sum + (face(x) ? Math.max(500, atk(x)) : 1000), 0),
        discard = q(1 - p, L.HAND).length ? 600 : 0;
      const ownLoss = Math.min(
        ...[...own, ...back].map(x => (same(x, c) ? 400 : data(x).type & TYPE_MONSTER ? Math.max(400, atk(x)) : 500))
      );
      const value = threeHeads * sweep + twoHeads * discard - oneHead * ownLoss - noHeads * 500 * hand.length;
      return value > 150 ? 70 : -1;
    }
    // Necross: Card Destruction once the hand is nothing but pieces; Painful Choice with two or more pieces left in the
    // Deck (the opponent hands back one, the rest go to the Graveyard); Foolish Burial for a single piece; Contract the
    // moment it can be activated. Painful Choice and Foolish Burial had no rule and were never played in 400 duels.
    // Contract with Exodia is Set first (necrossSetFirst, user 2026-11-23: "make it set contract before using card
    // destruction"), so the Contract is never discarded; Card Destruction waits until only pieces are left in hand.
    // flag Dec 7 (bb24e74b6b): Card Destruction wins when they must draw more cards than their Deck holds (hand and Deck sizes
    // are public) and our own redraw is covered.
    // Card Destruction: wins outright when they must draw more cards than their Deck holds.
    if (cardName === 'Card Destruction' && !chain && q(1 - p, L.HAND).length > oppDeck && hand.length - 1 <= myDeck)
      return 140;
    if (necross && cardName === 'Card Destruction') {
      const rest = hand.filter(x => !same(x, c));
      return rest.length && rest.every(x => exodiaPieces.has(x.code)) ? 130 : -1;
    }
    if (necross && (cardName === 'Painful Choice' || cardName === 'Foolish Burial') && !chain) {
      const left = new Set(
        q(p, L.DECK)
          .filter(x => exodiaPieces.has(x.code))
          .map(x => x.code)
      ).size;
      // flag Dec 7 (4ab076638d): with every piece already in the GY it was held for good while the field was empty. Five
      // other cards (never Necross or a Contract, targetScore) thin the Deck toward Contract/Necross and hand us one card.
      if (
        cardName === 'Painful Choice' &&
        !left &&
        myDeck >= 12 &&
        q(p, L.DECK).filter(x => !necrossCard(x)).length >= 5
      )
        return 60;
      return cardName === 'Painful Choice' ? (left >= 2 && myDeck >= 5 ? 132 : -1) : left ? 128 : -1;
    }
    if (necross && cardName === 'Contract with Exodia') return own.length < 5 ? 150 : -1;
    // D.D. Warrior Lady deck review (2026-12-08): Card Destruction stayed in hand for 10 turns beside two targetless Noblemen
    // of Crossout and a Black Luster Soldier with no LIGHT/DARK in the GY (T3 game 49; refused in 392 such Main Phases over
    // 150 duels). With nothing to summon, Set as a monster or activate from the hand (and no Trap to Set), a hand of 2+ other
    // cards is redrawn in Main Phase 1 when they hold no more cards than that.
    if (
      cardName === 'Card Destruction' &&
      !chain &&
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      prompt &&
      'pos_changes' in prompt
    ) {
      const rest = hand.filter(x => !same(x, c));
      // Every monster left is unplayable (a T2 sim used it after the turn's Normal Summon and threw away a Peten for next turn).
      const deadMonster = x => {
        if (chaosEnvoyReady(x)) return false;
        if (/cannot be Normal Summoned/i.test(e.cards.get(x.code)?.desc || '')) return true;
        const level = effectiveLevel(x, true),
          need = level > 6 ? 2 : level > 4 ? 1 : 0;
        return need > own.length;
      };
      if (
        rest.length >= 2 &&
        !rest.some(x => data(x).type & TYPE_TRAP) &&
        rest.every(x => !(data(x).type & TYPE_MONSTER) || deadMonster(x)) &&
        !(prompt.summons || []).length &&
        !(prompt.monster_sets || []).length &&
        !(prompt.special_summons || []).length &&
        !(prompt.activates || []).some(x => !same(x, c) && x.location === L.HAND) &&
        q(1 - p, L.HAND).length <= rest.length &&
        optionalDrawSafe(rest.length)
      )
        return 70;
    }
    if (cardName === 'Card Destruction' || cardName === 'Morphing Jar')
      return hand.length < 3 && optionalDrawSafe(Math.max(1, hand.length)) ? 60 : -1;
    // Delinquent Duo, Confiscation, The Forceful Sentry: hand-disruption Spells, used while they have cards in hand and we can pay.
    if (cardName === 'Delinquent Duo') return e.lp[p] > 2000 && q(1 - p, L.HAND).length >= 2 ? 92 : -1;
    // Monster Gate (Gatling Hex deck review, 2026-11-30; 0 of 1,005 offers: the generic guess refused "Tribute"). Tributes 1
    // monster, then Special Summons the first Normal Summonable monster from the top of our Deck, milling the cards above it.
    // Worth it in our Main Phase when the Tribute it takes (a Token first, as the Tribute pick does) is worth clearly less
    // than our Deck's average such monster, with Deck to spare.
    if (cardName === 'Monster Gate') {
      const pool = q(p, L.DECK).filter(
        x =>
          data(x).type & TYPE_MONSTER &&
          !(data(x).type & TYPE_TOKEN_FUSION_OR_RITUAL) &&
          !/cannot be Normal Summoned/i.test(e.cards.get(x.code)?.desc || '')
      );
      if (e.player !== p || ![PHASE_MAIN1, PHASE_MAIN2].includes(e.phase) || !pool.length || q(p, L.DECK).length < 10)
        return -1;
      const avg = pool.reduce((sum, x) => sum + Math.max(0, atk(x)), 0) / pool.length,
        cost = x => (data(x).type & TYPE_TOKEN ? -1 : expendable(x));
      const fodder = own.filter(x => !ownChainTarget(x)).sort((a, b) => cost(a) - cost(b))[0];
      return fodder && Math.max(0, cost(fodder)) + 800 <= avg ? 80 : -1;
    }
    // Dimension Fusion (Daedalus deck review, 2026-11-30; 0 of 554 offers, no rule). Pay 2000 LP: both players Special
    // Summon their banished monsters, as many as each has free zones. Worth it when ours clearly outweigh theirs and the LP
    // left still covers their strongest attack. A monster Special Summoned only by its own procedure (Fenrir, Aqua Spirit)
    // may not come back, so it counts nothing.
    // Primal Seed (no rule, never used in 44 legal offers): +1 card while Black Luster Soldier is on the field, when two of
    // our banished cards are worth taking back (primalSeedPick).
    if (cardName === 'Primal Seed')
      return q(p, L.REMOVED).filter(x => face(x) && primalSeedPick(x) >= 1500).length >= 2 ? 88 : -1;
    if (cardName === 'Dimension Fusion') {
      const returns = side =>
        q(side, L.REMOVED)
          .filter(
            x =>
              face(x) &&
              data(x).type & TYPE_MONSTER &&
              !/cannot be Normal Summoned/i.test(e.cards.get(x.code)?.desc || '')
          )
          .map(x => Math.max(0, atk(x)))
          .sort((a, b) => b - a)
          .slice(0, 5 - q(side, L.MZONE).length)
          .reduce((sum, value) => sum + value, 0);
      const mine = returns(p),
        theirs = returns(1 - p);
      return e.player === p && e.lp[p] - 2000 > Math.max(1000, threat) && mine >= 2000 && mine - theirs >= 1500
        ? 84
        : -1;
    }
    // Hand/board removal Spells with simple rules. 120+ means clearly worth it (Raigeki, Dark Hole, Heavy Storm, Feather Duster, MST ...); the scores order them.
    if (cardName === 'Confiscation' || cardName === 'The Forceful Sentry')
      return e.lp[p] > (cardName === 'Confiscation' ? 2000 : 0) && q(1 - p, L.HAND).length ? 92 : -1;
    if (cardName === 'Raigeki') return enemy.length ? 120 : -1;
    if (cardName === 'Dark Hole' || cardName === 'Torrential Tribute')
      return enemy.length && enemyPower > ownPower + 800 ? 120 : -1;
    if (cardName === 'Heavy Storm')
      return theirBack.length >= 2 && theirBack.length > back.filter(x => x.code !== c.code).length ? 115 : -1;
    if (cardName === "Harpie's Feather Duster") return theirBack.length ? 115 : -1;
    if (['Mystical Space Typhoon', 'Dust Tornado', 'Breaker the Magical Warrior'].includes(cardName)) {
      return lockUp ? 118 : theirBack.some(x => face(x)) ? 110 : danger ? 105 : -1;
    }
    if ((cardName === 'Heavy Storm' || cardName === "Harpie's Feather Duster") && lockUp) return 122;
    if (
      cardName === 'De-Spell' &&
      theirBack.some(x => face(x) && (name(x) === 'Messenger of Peace' || name(x) === 'Swords of Revealing Light'))
    )
      return 112;
    if (cardName === 'De-Spell') return theirBack.some(x => face(x) && data(x).type & TYPE_SPELL) ? 105 : -1;
    if (cardName === 'Remove Trap') return theirBack.some(x => face(x) && data(x).type & TYPE_TRAP) ? 105 : -1;
    if (cardName === 'Raigeki Break')
      return hand.length >= 2 &&
        [...enemy, ...theirBack].some(x => face(x) && targetValue(x) >= 1800 && removalAffects(c, x, cardName))
        ? 105
        : -1;
    if (cardName === 'Tribute to the Doomed')
      return hand.length >= 2 && enemy.some(x => removalAffects(c, x, cardName)) ? 105 : -1;
    if (['Fissure', 'Smashing Ground'].includes(cardName)) return enemy.length ? 105 : -1;
    if (cardName === 'Two-Pronged Attack')
      return own.length >= 2 &&
        own
          .map(expendable)
          .sort((a, b) => a - b)
          .slice(0, 2)
          .reduce((a, b) => a + b, 0) < threat
        ? 100
        : -1;

    // Snatch Steal / Swords wait for a Heavy Storm we are about to cast.
    // A Heavy Storm we are about to cast would destroy Snatch Steal or Swords: cast the Storm first.
    if (
      (cardName === 'Snatch Steal' || cardName === 'Swords of Revealing Light') &&
      !chain &&
      (prompt?.activates || []).some(x => !same(x, c) && name(x) === 'Heavy Storm' && backScore(x) > 0)
    )
      return -1;
    if (cardName === 'Snatch Steal') return enemy.some(x => snatchStealWorthy(x)) ? 110 : -1;
    if (cardName === 'Mind Control')
      return !controlLocked(1 - p) &&
        enemy.some(x => face(x)) &&
        (canBattle || hand.some(held => effectiveLevel(held, true) > 4 && effectiveLevel(held, true) <= 6))
        ? 105
        : -1;
    if (cardName === 'Nobleman of Crossout') return enemy.some(c => !face(c)) ? 105 : -1;
    // Skip Stop Defense only when no defender is worth switching: face-down defenders are targets too, and a
    // face-up one is not when Level Limit - Area B would send it straight back (2026-10-29: an empty list skipped it).
    if (
      cardName === 'Stop Defense' &&
      !enemy.some(
        x =>
          !(x.position & POS_FACEUP_ATTACK) &&
          !(face(x) && activeLocks.some(lock => name(lock) === 'Level Limit - Area B' && blockedBy(x, 1 - p, lock)))
      )
    )
      return -1;
    if (cardName === 'Block Attack') return canBattle && enemy.some(x => blockAttackUseful(x)) ? 85 : -1;
    // Revival Spells (Monster Reborn, Premature Burial, Call of the Haunted, The Shallow Grave, Re-Fusion): the order of checks goes from "stops lethal" (115) through "opens lethal" (100), "blocks their attack" (85-88) to "a strong body" (90).
    if (
      cardName === 'Monster Reborn' ||
      cardName === 'Premature Burial' ||
      cardName === 'Call of the Haunted' ||
      cardName === 'The Shallow Grave' ||
      cardName === 'Re-Fusion'
    ) {
      // Re-Fusion pays 800 LP like Premature Burial and only brings back a Fusion Monster from our GY.
      const paid = cardName === 'Premature Burial' || cardName === 'Re-Fusion';
      const choices =
        cardName === 'Monster Reborn'
          ? [...grave, ...q(1 - p, L.GRAVE)]
          : cardName === 'Re-Fusion'
            ? grave.filter(x => data(x).type & TYPE_FUSION)
            : grave;
      const elig = choices.filter(
        x =>
          data(x).type & TYPE_MONSTER &&
          !exodiaPieces.has(x.code) &&
          reviveKeeps(cardName, x) &&
          !diesWithout(x) &&
          !forcedLoser(x) &&
          !selfReturning(x)
      );
      const best = Math.max(0, ...elig.map(atk));
      // Call of the Haunted on their turn waits for their End Phase: revived in their Draw Phase, the monster stood in Attack
      // Position through their Main and Battle Phases and was lost on their turn (Sergei Ivanoff review, 2026-11-28). It still
      // goes up against lethal damage (next line) and in answer to removal aimed at it or sweeping the back row.
      const hauntWait =
        cardName === 'Call of the Haunted' && e.player !== p && e.phase !== PHASE_END && !setCardThreatened(c);
      // Facing lethal on the opponent's turn: any monster that stops it is worth reviving, however weak (2026-10-29).
      if (
        cardName !== 'The Shallow Grave' &&
        e.player !== p &&
        own.length < 5 &&
        (!paid || e.lp[p] > 800) &&
        incomingBattleDamage() >= e.lp[p] &&
        elig.some(x => incomingBattleDamage(atk(x)) < e.lp[p])
      )
        return 115;
      // One more attacker can be lethal even when it is weaker than their strongest monster.
      if (hauntWait) return -1;
      // flag Dec 7 (be8cc61103, 0b621d0e68, 43178b01b3): a Dark Hole in our hand destroys what we revive. Monster Reborn,
      // Premature Burial and Call of the Haunted (at their End Phase) brought a monster back and Dark Hole took it at once.
      // While we hold one that is worth playing (now, or next turn against their monsters), the wipe goes first.
      if (
        cardName !== 'The Shallow Grave' &&
        enemy.length &&
        !(e.activeChain || []).some(link => !link.inactive && link.player !== p)
      ) {
        const hole = hand.find(x => name(x) === 'Dark Hole');
        if (hole && (e.player !== p || activation(hole, false) >= 0)) return -1;
      }
      if (
        cardName !== 'The Shallow Grave' &&
        own.length < 5 &&
        (!paid || e.lp[p] > 800) &&
        elig.some(x => planLethal([...freeSummon(), atk(x)]))
      )
        return 100;
      // An empty field facing attackers: revive a wall that stops at least one of them, even if it cannot beat
      // their best monster. Low-ATK decks otherwise hold Monster Reborn all duel (deck-sim, 2026-11-04).
      // The Shallow Grave is left out: it revives a monster for the opponent too.
      // Our turn, and their board kills us (or takes most of our LP) next turn: any revived body that stops it is worth it (deck trace, 2026-11-06).
      // Premature Burial and Call of the Haunted revive in Attack Position: a beaten blocker still takes the difference, and
      // Premature Burial's 800 LP comes off first. A Mystic Tomato revived at 1300 LP left 500 LP to a 900 overflow (deck trace, 2026-11-06).
      const attackOnly = cardName !== 'Monster Reborn',
        lpAfter = e.lp[p] - (paid ? 800 : 0),
        guard = x => (attackOnly ? atk(x) : Math.max(atk(x), def(x)));
      const afterRevive = x => {
        const over =
          attackOnly &&
          enemy
            .filter(
              attacker =>
                face(attacker) &&
                attacker.position & POS_FACEUP_ATTACK &&
                !attackBlocked(attacker, 1 - p, true) &&
                atk(attacker) > atk(x)
            )
            .map(atk)
            .sort((a, b) => a - b)[0];
        return nextTurnDamage(guard(x)) + (over ? battleDamage(over - atk(x), 1 - p) : 0);
      };
      if (
        cardName !== 'The Shallow Grave' &&
        e.player === p &&
        own.length < 5 &&
        (!paid || e.lp[p] > 800) &&
        nextTurnDamage() >= Math.min(e.lp[p], Math.max(1500, e.lp[p] * 0.6)) &&
        elig.some(x => afterRevive(x) < Math.min(lpAfter, Math.max(1500, lpAfter * 0.6)))
      )
        return 88;
      const attackers = enemy.filter(x => face(x) && x.position & POS_FACEUP_ATTACK && atk(x) > 0).map(atk);
      if (
        cardName !== 'The Shallow Grave' &&
        e.player === p &&
        !own.length &&
        attackers.length &&
        (!paid || e.lp[p] > 1800) &&
        elig.some(x => guard(x) >= Math.min(...attackers))
      )
        return 85;
      if (!(own.length < 5 && elig.some(x => atk(x) + weaponBoost(x) > threat) && (!paid || e.lp[p] > 1800))) return -1;
      if (best >= 1800) return 90;
      const need = monster => (effectiveLevel(monster, true) > 6 ? 2 : effectiveLevel(monster, true) > 4 ? 1 : 0);
      return hand.some(monster => !same(monster, c) && data(monster).type & TYPE_MONSTER && need(monster) > own.length)
        ? 90
        : -1;
    }
    // Fusion and Ritual Spells: Polymerization when a Fusion is ready; each Ritual Spell uses ritualGate with its Ritual Monster in hand.
    if (cardName === 'Polymerization') return fusionReady() ? 95 : -1;
    if (cardName === 'Fusion Sage')
      return !has(hand, 'Polymerization') && has(q(p, L.DECK), 'Polymerization') ? 95 : -1;
    if (
      cardName === 'Black Illusion Ritual' &&
      (!enemy.length ||
        back.filter(x => x.sequence < 5).length >= (e.aiModifiers?.spellTrapZones ?? 5) ||
        !effectsEnabled(p))
    )
      return -1;
    // Relinquished needs a monster it can take: five Dragons under King Dragun left it 0/0, and the Ritual paid the
    // Thousand-Eyes Restrict that kept Blue-Eyes from attacking (Relinquished deck review, 2026-11-30).
    if (cardName === 'Black Illusion Ritual') {
      const relinquished = hand.find(x => name(x) === 'Relinquished');
      if (
        relinquished &&
        !enemy.some(x => removalAffects(relinquished, x, 'Relinquished', { destroy: false, targeting: true }))
      )
        return -1;
    }
    if (cardName === 'Black Illusion Ritual')
      return ritualGate(c, 'Relinquished', threat >= 1800 || enemy.some(x => face(x) && atk(x) >= 2000) ? 97 : 95);
    if (cardName === 'Black Magic Ritual') return ritualGate(c, 'Magician of Black Chaos', 95);
    // Revival of Dokurorider: a 1900 body (3400 with Ritual Weapon). When the hand cannot pay the 6 Levels, Tributes come
    // off the field: two blockers became one 1850 DEF Dokurorider under a 2200 Ryu-Ran, lost the next turn (Ethan Shark
    // deck trace, 2026-11-28). Then only when it beats every monster that can attack us; Defense walls such as Royal
    // Magical Library do not take blockers, and Dokurorider is the body Ritual Weapon needs to break them.
    if (cardName === 'Revival of Dokurorider') {
      const rider = ritualPool().find(x => name(x) === 'Dokurorider');
      if (!rider) return -1;
      const handLevels = hand
        .filter(x => data(x).type & TYPE_MONSTER && !same(x, rider))
        .reduce((sum, x) => sum + lvl(x), 0);
      const attackers = Math.max(0, ...enemy.filter(x => face(x) && x.position & POS_FACEUP_ATTACK).map(atk));
      return ritualGate(c, 'Dokurorider', handLevels >= 6 || projectedAttack(rider) > attackers ? 95 : -1);
    }
    if (cardName === 'Curse of the Masked Beast')
      return ritualGate(c, 'The Masked Beast', ownPower <= enemyPower + 2000 ? 95 : -1);
    if (cardName === "Shinato's Ark")
      return ritualGate(
        c,
        'Shinato, King of a Higher Plane',
        enemy.some(x => !(x.position & POS_FACEUP_ATTACK)) ? 96 : 95
      );
    // The Chef deck review, 2026-11-30b (MAGIKYLE): never pay a stronger monster we keep on the field for a weaker Ritual Monster.
    // With a face-up Crab Turtle (2550) as the only material, Hamburger Recipe Tributed it for a 2000 Hungry Burger (3 of 50).
    if (cardData.type & TYPE_RITUAL && spell)
      return ritualPool().some(
        monster =>
          matchesRitual(c, monster) &&
          ritualMaterialReady(
            c,
            monster,
            x =>
              x.location === L.MZONE &&
              !borrowedMonster(x) &&
              !e.returnsAtEnd?.(x) &&
              atk(x) >= (data(monster).attack || 0)
          )
      )
        ? 95
        : -1;
    if (cardName === 'Toon World') return e.lp[p] > 2000 && hand.some(x => data(x).type & TYPE_TOON) ? 90 : -1;
    // Elegant Egotist needs a face-up "Harpie Lady" on either field, and Harpie Lady 1-3 and Cyber Harpie Lady count as one
    // (their alias is Harpie Lady's code). Asking for a card named exactly "Harpie Lady" on our side kept it in hand beside a
    // Harpie Lady 2, or with only the opponent's Harpie Lady 1 face-up (outside network benchmark, 2026-11-28: answers 190, 211, 236).
    if (cardName === 'Elegant Egotist')
      return [...own, ...enemy].some(x => face(x) && harpieLady(x)) && own.length < 5 ? 95 : -1;
    // Mirage of Nightmare refills the hand to 4 in their Standby Phase; our Mystical Space Typhoon then destroys it in
    // answer to the discard in our Standby Phase (mirageEscapeValue). With no rule it was never activated: 834 offers in
    // 100 duels (World Championship deck trace, 2026-11-22). Only with that escape, a near-empty hand and a free zone left for it.
    if (cardName === 'Mirage of Nightmare') {
      const fromHand = c.location === L.HAND;
      if (
        chain ||
        e.player !== p ||
        (!fromHand && face(c)) ||
        back.filter(x => x.sequence < 5).length + (fromHand ? 1 : 0) >= (e.aiModifiers?.spellTrapZones ?? 5)
      )
        return -1;
      return hand.length - (fromHand ? 1 : 0) <= 2 &&
        [...hand, ...back].some(x => name(x) === 'Mystical Space Typhoon' && !same(x, c))
        ? 82
        : -1;
    }
    // Not in answer to a wipe: chained to the player's Torrential Tribute, its 4 Tokens were destroyed with the rest
    // (nayeemhi, Discord 2026-11-28). Once the wipe has resolved the window comes again.
    if (
      cardName === 'Scapegoat' &&
      (e.activeChain || []).some(
        link =>
          !link.inactive &&
          (['Torrential Tribute', 'Dark Hole', 'Black Rose Dragon'].includes(e.name(link.code)) ||
            (link.player !== p && ['Raigeki', 'Lightning Vortex'].includes(e.name(link.code))))
      )
    )
      return -1;
    // Animal March (MAGIKYLE, Discord 2026-11-29): the Sheep are attackers there. At their End Phase, with an empty or
    // near-empty field, call them when something makes them hit on our turn (Gaia Power or Milus Radiant face-up, The Big
    // March of Animals ready) or a face-up Maji-Gire Panda grows when they fall. On their turn the summon lock costs nothing.
    if (
      cardName === 'Scapegoat' &&
      chain &&
      e.player !== p &&
      e.phase === PHASE_END &&
      own.length <= 1 &&
      effectsEnabled(p) &&
      ([...back, ...own].some(x => face(x) && ['Gaia Power', 'Milus Radiant', 'Maji-Gire Panda'].includes(name(x))) ||
        [...hand, ...back].some(x => name(x) === 'The Big March of Animals'))
    )
      return 88;
    // Scapegoat: Sheep Tokens in answer to a threat (danger) or for specific combos.
    if (cardName === 'Scapegoat')
      return chain &&
        e.player !== p &&
        ((own.length <= 1 && danger) ||
          (e.phase === PHASE_END &&
            own.length <= 1 &&
            has(hand, 'Metamorphosis') &&
            q(p, L.EXTRA).some(x => lvl(x) === 1)))
        ? 90
        : -1;
    // Limiter Removal as a chain-window Machine boost; Swords of Revealing Light: 3 turns of protection, cast in Main Phase 2 or when in danger.
    if (cardName === 'Limiter Removal')
      return chain && e.player === p && own.some(x => e.cards.get(x.code)?.race === 'Machine') ? 95 : -1;
    if (
      cardName === "Nightmare's Steelcage" &&
      back.some(x => face(x) && !same(x, c) && ["Nightmare's Steelcage", 'Swords of Revealing Light'].includes(name(x)))
    )
      return -1;
    // Swords buys three turns: cast it in our Main Phase 2 against any board, or when behind, not only once in danger.
    if (cardName === 'Swords of Revealing Light')
      return ((enemy.length && danger) ||
        (e.player === p && e.phase === PHASE_MAIN2 && (enemy.length || e.lp[p] < e.lp[1 - p]))) &&
        !back.some(
          x => face(x) && !same(x, c) && ["Nightmare's Steelcage", 'Swords of Revealing Light'].includes(name(x))
        )
        ? 70
        : -1;
    if (
      cardName === 'Enchanted Javelin' &&
      chain &&
      wabokuWorthUsing() &&
      (prompt?.selects || []).some(x => name(x) === 'Negate Attack')
    )
      return -1;
    // Enchanted Javelin: LP gain equal to the attacker's ATK; waits for a bigger attacker unless the hit is lethal.
    if (cardName === 'Enchanted Javelin') {
      // Its whole point is the LP gain, which Reversed Remedy turns into damage (Discord, Twist, 2026-11-21).
      if (!chain || e.player === p || !e.attackCard || e.attackCard.controller !== 1 - p || !healingAllowed(p))
        return -1;
      const attacker = enemy.find(x => same(x, e.attackCard)),
        room = Math.max(0, 99999 - (e.lp[p] || 0));
      if (
        !attacker ||
        room <= 0 ||
        atk(attacker) <= 0 ||
        !removalAffects(c, attacker, cardName, { destroy: false, targeting: true })
      )
        return -1;
      const gain = Math.min(room, atk(attacker)),
        defender = e.attackTarget && own.find(x => same(x, e.attackTarget));
      const rawDamage = defender
        ? defender.position & POS_FACEUP_ATTACK
          ? Math.max(0, combatPower(attacker, defender) - atk(defender))
          : pierce(attacker)
            ? Math.max(0, combatPower(attacker, defender) - def(defender))
            : 0
        : combatPower(attacker);
      const incoming = battleDamage(rawDamage, 1 - p);
      const canWaitForLarger = enemy.some(
        x =>
          !same(x, attacker) &&
          face(x) &&
          x.position & POS_FACEUP_ATTACK &&
          !x.attack_disabled &&
          !(x.attack_count > 0) &&
          !attackBlocked(x, 1 - p) &&
          atk(x) > atk(attacker)
      );
      // A bigger attacker still to come gains more, so wait unless this hit alone is lethal. The 'danger' guard (their board
      // 1000 over ours) spent it on a 1300 ATK attack beside a 2000 ATK one (behaviour flag 2026-11-20).
      return canWaitForLarger && e.lp[p] > incoming ? -1 : 90;
    }
    // Fairy Box: coin toss on their attack (heads sets its ATK to 0); used when it prevents lethal, saves our monster or the expected damage is large.
    if (cardName === 'Fairy Box') {
      if (!chain || e.player === p || !e.attackCard || e.attackCard.controller !== 1 - p || e.lp[p] <= 500) return -1;
      const attacker = enemy.find(x => same(x, e.attackCard));
      if (!attacker) return -1;
      // A trap offered beside it that destroys this attacker answers it for good, with no coin toss and no 500 LP upkeep
      // (flag e12df582, 2026-11-28: Fairy Box went first and Sakuretsu Armor was chained on top).
      if (
        (prompt?.selects || []).some(
          x =>
            !same(x, c) &&
            ['Sakuretsu Armor', 'Mirror Force'].includes(name(x)) &&
            removalAffects(x, attacker, name(x), { destroy: true, targeting: name(x) === 'Sakuretsu Armor' }) &&
            activation(x, true) >= 0
        )
      )
        return -1;
      const defender = e.attackTarget && own.find(x => same(x, e.attackTarget));
      const power = combatPower(attacker, defender),
        defenderPower = defender ? (defender.position & POS_FACEUP_ATTACK ? atk(defender) : def(defender)) : 0;
      // Fairy Box sets the attacker's ATK to zero on heads; it does not halve it.
      const damageAt = attack =>
        defender
          ? defender.position & POS_FACEUP_ATTACK
            ? battleDamage(Math.max(0, attack - atk(defender)), 1 - p)
            : pierce(attacker, 1 - p)
              ? battleDamage(Math.max(0, attack - def(defender)), 1 - p)
              : 0
          : battleDamage(attack, 1 - p);
      const missDamage = damageAt(0),
        hitDamage = damageAt(power),
        expectedDamage = (missDamage + hitDamage) / 2;
      const savesBody = !!defender && power >= defenderPower && defenderPower > 0 && !resilient(defender, attacker);
      const opponentBattleDamage =
        !!defender && defender.position & POS_FACEUP_ATTACK && atk(defender) > 0 && !resilient(attacker)
          ? battleDamage(atk(defender), 1 - p)
          : 0;
      const preventsLethal = hitDamage >= e.lp[p] && missDamage < e.lp[p];
      return preventsLethal || savesBody ? 120 : expectedDamage + opponentBattleDamage / 2 >= 900 ? 90 : -1;
    }
    // Mirror Wall: when in danger on their turn.
    if (cardName === 'Mirror Wall') return chain && e.player !== p && danger ? 90 : -1;
    // Toon Defense (Continuous Trap) must be face-up before the attack is declared: its trigger cannot answer an attack that
    // came first. It was Set 17 times in 50 duels and never flipped (deck trace, 2026-11-17). Flip it in the opponent's turn,
    // outside an attack, while we have a face-up Level 4 or lower Toon and they have an attacker. Its trigger then turns an
    // attack on that Toon into a direct one when the Toon would lose the battle and the hit leaves us 2000 LP or more.
    if (cardName === 'Toon Defense') {
      if (!chain || e.player === p) return -1;
      const smallToon = x => face(x) && data(x).type & TYPE_TOON && lvl(x) <= 4;
      // The trigger's yes/no prompt carries no position: with no live Set card found, an attack in progress means the trigger.
      const live = back.find(x => same(x, c));
      if (live ? !face(live) : !e.attackCard)
        return !e.attackCard &&
          e.phase <= PHASE_BATTLE_START &&
          own.some(smallToon) &&
          enemy.some(x => face(x) && x.position & POS_FACEUP_ATTACK && atk(x) > 0)
          ? 70
          : -1;
      const attacker = e.attackCard?.controller === 1 - p ? enemy.find(x => same(x, e.attackCard)) : null,
        defender = e.attackTarget && own.find(x => same(x, e.attackTarget));
      if (!attacker || !defender || !smallToon(defender)) return -1;
      // A Set answer to the attack comes first: Toon Defense and then Mirror Wall turned a 500 reflect onto a Toon Cannon Soldier
      // into 800 direct damage to us (deck trace, 2026-11-17).
      if (
        back.some(
          x =>
            !face(x) &&
            [
              'Mirror Force',
              'Sakuretsu Armor',
              'Mirror Wall',
              'Negate Attack',
              'Magic Cylinder',
              'Waboku',
              'Draining Shield',
              'Dimension Wall',
              'Spellbinding Circle'
            ].includes(name(x))
        )
      )
        return -1;
      const hit = combatPower(attacker, defender),
        guard = defender.position & POS_FACEUP_ATTACK ? atk(defender) : def(defender);
      const loses =
        !resilient(defender, attacker) &&
        (hit > guard || (defender.position & POS_FACEUP_ATTACK && hit === guard && hit > 0));
      return loses && e.lp[p] - battleDamage(combatPower(attacker), 1 - p) >= 2000 ? 90 : -1;
    }
    // Shrink (Paul McGregor deck review, 2026-11-28) halves a face-up monster's original ATK for the turn; with no rule it
    // was never activated in 2455 chain windows. Our attack: their face-up Attack Position target that beats or ties our
    // attacker, when the cut makes ours win (cpu-combos battleLine makes that attack). Their attack (in the Damage Step):
    // when the cut saves our monster or stops lethal damage; 105 when our Attack Position monster then destroys the attacker,
    // which also hands White Magical Hat or Great Phantom Thief their battle-damage effect.
    if (cardName === 'Shrink') {
      if (!chain || !e.attackCard) return -1;
      const pending = (e.activeChain || []).filter(x => !x.inactive && x.player === p);
      if (pending.some(x => e.name(x.code) === 'Shrink' || attackStops.has(e.name(x.code)))) return -1;
      const cut = x => Math.ceil(Math.max(0, data(x).attack ?? 0) / 2);
      if (e.player === p) {
        const ours = own.find(x => same(x, e.attackCard)),
          target = e.attackTarget && enemy.find(x => same(x, e.attackTarget));
        if (!ours || !target || !face(target) || !(target.position & POS_FACEUP_ATTACK) || resilient(target, ours))
          return -1;
        const mine = combatPower(ours, target);
        return atk(target) >= mine && atk(target) - cut(target) < mine ? 95 : -1;
      }
      const attacker = e.attackCard.controller === 1 - p ? enemy.find(x => same(x, e.attackCard)) : null;
      if (!attacker || !face(attacker)) return -1;
      const defender = e.attackTarget ? own.find(x => same(x, e.attackTarget)) : null;
      if (e.attackTarget && (!defender || !face(defender))) return -1;
      // Their destroy effect already on the chain removes the defender whatever the ATK: Ninja Grandmaster Sasuke's Damage
      // Step destruction took a Defense Position monster after a Shrink.
      if (
        defender &&
        (e.activeChain || []).some(
          x => !x.inactive && x.player === 1 - p && /destroy/i.test(e.cards.get(x.code)?.desc || '')
        )
      )
        return -1;
      const masks = 700 * pending.filter(x => e.name(x.code) === 'Mask of Weakness').length;
      const before = Math.max(0, combatPower(attacker, defender) - masks),
        after = Math.max(0, before - cut(attacker));
      const taken = attack =>
        !defender
          ? battleDamage(attack, 1 - p)
          : defender.position & POS_FACEUP_ATTACK
            ? battleDamage(Math.max(0, attack - atk(defender)), 1 - p)
            : pierce(attacker, 1 - p)
              ? battleDamage(Math.max(0, attack - def(defender)), 1 - p)
              : 0;
      const lost = attack =>
        !!defender &&
        !resilient(defender, attacker) &&
        (defender.position & POS_FACEUP_ATTACK ? attack >= atk(defender) : attack > def(defender));
      if (lost(before) && defender && defender.position & POS_FACEUP_ATTACK && after < atk(defender)) return 105;
      return (lost(before) && !lost(after)) || (taken(before) >= e.lp[p] && taken(after) < e.lp[p]) ? 88 : -1;
    }
    // Drop Off (same review) is only offered for their normal draw and costs nothing; with no rule it always passed.
    if (cardName === 'Drop Off') return chain && e.player !== p ? 90 : -1;
    // Mind Crush (same review): a miss discards a random card of ours, so only while we know a card in their hand: a public
    // one, or one Great Phantom Thief or an earlier Mind Crush showed that cannot have left unseen (duel.js knownHand); 70
    // while at least 2 seen cards, and 60% of them, must still be there (it then names the most dangerous of them).
    if (cardName === 'Mind Crush') {
      const known = e.knownHand?.(p, 1 - p);
      return known?.sure?.size ? 90 : known && known.kept >= 2 && known.kept >= known.seen * 0.6 ? 70 : -1;
    }
    // Rope of Life (same review) discards our whole hand to bring back a monster of ours just destroyed in battle, with 800
    // more ATK: when the rest of the hand is at most 2 cards worth less than that monster.
    if (cardName === 'Rope of Life') {
      if (!chain) return -1;
      const rest = hand.filter(x => !same(x, c)),
        lost = (e.battleLosses || [])
          .filter(x => x.graveController === p)
          .map(x => grave.find(graveCard => graveCard.code === x.code))
          .filter(Boolean);
      if (!rest.length || rest.length > 2 || !lost.length) return -1;
      const worth = Math.max(
        ...lost.map(
          x =>
            Math.max(0, data(x).attack ?? 0) +
            800 +
            (effectsEnabled(p) && /battle damage/i.test(e.cards.get(x.code)?.desc || '') ? 600 : 0)
        )
      );
      return rest.reduce((sum, x) => sum + handLoss(x), 0) < worth ? 70 : -1;
    }
    // Mask of Weakness (-700 ATK) on an attack: only when the cut changes the battle (the defender survives or
    // wins) or stops lethal damage. Copies already on the chain count; a lost cause keeps the card.
    // Mask of Weakness: -700 ATK on an attacker.
    if (cardName === 'Mask of Weakness') {
      // Without danger too when our Attack Position monster then destroys the attacker: a White Magical Hat kept in Attack
      // Position for it died to a 1550 Skull Red Bird with Mask Set (Paul McGregor deck review, 2026-11-28).
      if (!chain || e.player === p) return -1;
      // Our Shrink on the chain already settles the battle (Paul McGregor deck review, 2026-11-28).
      if ((e.activeChain || []).some(x => !x.inactive && x.player === p && e.name(x.code) === 'Shrink')) return -1;
      const attacker = e.attackCard?.controller === 1 - p ? enemy.find(x => same(x, e.attackCard)) : null;
      if (!attacker) return -1;
      const defender = e.attackTarget ? own.find(x => same(x, e.attackTarget)) : null;
      if (e.attackTarget && !defender) return -1;
      const pending = (e.activeChain || []).filter(x => !x.inactive && x.player === p && name(x) === cardName).length;
      const before = Math.max(0, combatPower(attacker, defender) - 700 * pending),
        after = Math.max(0, before - 700);
      const taken = attack =>
        !defender
          ? battleDamage(attack, 1 - p)
          : defender.position & POS_FACEUP_ATTACK
            ? battleDamage(Math.max(0, attack - atk(defender)), 1 - p)
            : pierce(attacker, 1 - p)
              ? battleDamage(Math.max(0, attack - def(defender)), 1 - p)
              : 0;
      const lost = attack =>
        !!defender &&
        !resilient(defender, attacker) &&
        (defender.position & POS_FACEUP_ATTACK ? attack >= atk(defender) : attack > def(defender));
      const savesBody = lost(before) && !lost(after),
        stopsLethal = taken(before) >= e.lp[p] && taken(after) < e.lp[p];
      return (danger && (!defender || savesBody || stopsLethal)) ||
        (savesBody && !!(defender.position & POS_FACEUP_ATTACK))
        ? 90
        : -1;
    }
    // Magic Cylinder: negates an attack and burns its ATK as effect damage.
    if (cardName === 'Magic Cylinder') {
      if (!chain || e.player !== 1 - p || !e.attackCard || e.attackCard.controller !== 1 - p) return -1;
      const attacker = enemy.find(x => same(x, e.attackCard));
      if (!attacker) return -1;
      // flag Dec 7 (8a407e842f): Magic Cylinder deals effect damage, not battle damage. Under their Reversed Remedy it healed
      // them 1800; then it only stops the attack, worth it against a lethal hit alone.
      const damage = burnDamage(combatPower(attacker));
      if (damage <= 0) {
        const guard = e.attackTarget && own.find(x => same(x, e.attackTarget));
        return !e.battleProtected?.[p] &&
          !guard &&
          !e.attackTarget &&
          battleDamage(combatPower(attacker), 1 - p) >= e.lp[p]
          ? 90
          : -1;
      }
      const alternative =
        (prompt?.selects || []).some(x => ['Negate Attack', 'Waboku', 'Threatening Roar'].includes(name(x))) ||
        (prompt?.chains || []).some(x => ['Negate Attack', 'Waboku', 'Threatening Roar'].includes(name(x)));
      // Keep Cylinder for meaningful damage when a pure battle stopper can cover
      // a weak hit. In particular, it avoids consuming Cylinder and then Negate
      // Attack on separate small/large attacks.
      if (alternative && damage < Math.min(1300, Math.ceil(e.lp[p] * 0.2))) return -1;
      // A much bigger attacker can still attack and this one destroys nothing and is not lethal: keep Cylinder for it. It was
      // spent on an attack under 1000 ATK beside a 3000+ ATK monster (behaviour flag 2026-11-20).
      {
        const defender = e.attackTarget && own.find(x => same(x, e.attackTarget)),
          hit = combatPower(attacker, defender);
        const lost =
          !!defender &&
          !resilient(defender, attacker) &&
          (defender.position & POS_FACEUP_ATTACK ? hit >= atk(defender) : hit > def(defender));
        const taken = battleDamage(
          defender
            ? defender.position & POS_FACEUP_ATTACK
              ? Math.max(0, hit - atk(defender))
              : pierce(attacker, 1 - p)
                ? Math.max(0, hit - def(defender))
                : 0
            : hit,
          1 - p
        );
        const bigger = enemy.some(
          x =>
            !same(x, attacker) &&
            face(x) &&
            x.position & POS_FACEUP_ATTACK &&
            !x.attack_disabled &&
            !(x.attack_count > 0) &&
            !attackBlocked(x, 1 - p) &&
            atk(x) >= Math.max(2 * hit, hit + 1500)
        );
        if (bigger && !lost && taken < e.lp[p]) return -1;
      }
      return damage > 0 ? 100 + Math.min(100, Math.floor(damage / 100)) : -1;
    }
    // Shadow of Eyes (flip a monster face-up): not when the target is a FLIP monster that was just turned face-down by them (it would give them the FLIP effect).
    // flag Nov 30: Shadow of Eyes flipping a known FLIP monster just turned face-down (Royal Keeper) hands its owner the FLIP effect.
    if (
      cardName === 'Shadow of Eyes' &&
      chain &&
      e.lastTurnedSet &&
      e.lastTurnedSet.controller !== p &&
      e.lastTurnedSet.turn === e.turn &&
      (e.data?.[e.lastTurnedSet.code]?.type & TYPE_FLIP ||
        /\bFLIP:|flipped face-up/i.test(e.cards.get(e.lastTurnedSet.code)?.desc || ''))
    )
      return -1;
    // Trap cards that are only worth chaining, never Set-activated: 100 in a chain, -1 otherwise (they have their own target rules in targetScore).
    if (
      [
        'Mirror Force',
        'Trap Hole',
        'Bottomless Trap Hole',
        'Sakuretsu Armor',
        'Anti Raigeki',
        'Gryphon Wing',
        'Call of the Grave',
        'Numinous Healer',
        'Shadow of Eyes'
      ].includes(cardName)
    )
      return chain ? 100 : -1;
    // Ekibyo Drakmord: only against a face-up attacker of 1600+ ATK that we cannot beat safely.
    if (cardName === 'Ekibyo Drakmord' && e.cpuReviewRules?.ekibyo !== false)
      return enemy.some(x => face(x) && !attackBlocked(x, 1 - p) && !safeBattle(x) && atk(x) >= 1600) ? 85 : -1;
    // Anubis deck review, 2026-11-30: that deck pays its engine in LP (Skill Drain 1000, each Pyramid of Light Sphinx 500), and
    // three Solemn Judgments halved 8000 to 2000 on a Graceful Charity, a Toon Table of Contents or a Bistro Butcher before the
    // Sphinxes came. While Pyramid of Light, Skill Drain or a Sphinx is in our hand or on our field, Solemn Judgment only
    // answers a summon of a 1800+ ATK monster or a card that destroys, banishes, takes, revives, bounces or negates.
    // Solemn Judgment, Magic Jammer, Seven Tools of the Bandit, Tutan Mask, Spell Shield Type-8: negation cards. They cost LP or cards, so each only answers a worthwhile link.
    if (
      cardName === 'Solemn Judgment' &&
      chain &&
      [...hand, ...back, ...own].some(x =>
        ['Pyramid of Light', 'Skill Drain', 'Andro Sphinx', 'Sphinx Teleia'].includes(name(x))
      )
    ) {
      const summoned =
        !e.chainDepth && enemy.filter(x => (e.lastSummoned || []).some(summonedCard => same(x, summonedCard)));
      const worth = summoned
        ? summoned.some(x => !face(x) || atk(x) >= 1800)
        : /destroy|banish|take control|Special Summon|return .{0,40}to the hand|negate/i.test(
            e.cards.get(e.effect?.code)?.desc || ''
          );
      if (!worth) return -1;
    }
    // Their card whose only target is this Solemn Judgment (Mystical Space Typhoon on it) costs us nothing but the Solemn,
    // which is spent either way: negating it would only pay half our LP (Pacman deck review, 2026-11-30: 8000 to 4000).
    if (
      cardName === 'Solemn Judgment' &&
      chain &&
      (link => link?.player === 1 - p && link.targets?.length && link.targets.every(x => same(x, c)))(
        (e.activeChain || []).at(-1)
      )
    )
      return -1;
    // flag Dec 1 (44e1a542fb): the same for their back-row sweep when this negator is all it would hit (Harpie's Feather Duster).
    if (
      ['Solemn Judgment', 'Magic Jammer', 'Seven Tools of the Bandit'].includes(cardName) &&
      chain &&
      removesOnlyNegator(c)
    )
      return -1;
    if (cardName === 'Solemn Judgment')
      return chain && (e.chainDepth ? e.effect?.player === 1 - p : e.summoningPlayer === 1 - p) && e.lp[p] > 1500
        ? 100
        : -1;
    if (cardName === 'Magic Jammer') {
      if (!chain || e.effect?.player !== 1 - p) return -1;
      const link = (e.activeChain || []).at(-1);
      // Jammer is consumed either way. Do not also discard just to negate pure
      // backrow removal when no other friendly card would be protected.
      if (link && !link.inactive && link.player === 1 - p && link.code === e.effect.code) {
        const incoming = e.name(link.code),
          targets = link.targets || [];
        if (
          incoming === 'Mystical Space Typhoon' &&
          targets.some(x => same(x, c)) &&
          !targets.some(x => x.controller === p && !same(x, c))
        )
          return -1;
        if (
          ['Heavy Storm', "Harpie's Feather Duster", 'Giant Trunade'].includes(incoming) &&
          !back.some(x => !same(x, c))
        )
          return -1;
      }
      return e.lp[p] > 1500 ? 100 : -1;
    }
    // Tutan Mask negates and destroys a Spell/Trap that targets exactly 1 face-up Zombie (the core only offers it then).
    // With no rule it passed on Trap Hole and Change of Heart aimed at our Zombies (Ethan Shark deck trace, 2026-11-28).
    // Their card on their own Zombie is a boost for them; our own cards are never negated.
    if (cardName === 'Tutan Mask') {
      if (!chain || e.effect?.player !== 1 - p) return -1;
      const link = (e.activeChain || []).findLast(x => !x.inactive && x.player === 1 - p && x.code === e.effect.code);
      const target = link?.targets?.[0];
      if (!link || !(data(link).type & TYPE_SPELL_OR_TRAP) || !target) return -1;
      return target.controller === p ? 110 : 90;
    }
    if (cardName === 'Spell Shield Type-8') {
      if (!chain || e.effect?.player !== 1 - p) return -1;
      const link = (e.activeChain || []).findLast(x => !x.inactive && x.player === 1 - p && x.code === e.effect.code);
      if (!link || !(data(link).type & TYPE_SPELL)) return -1;
      const targeted = link.targets || [],
        ourTargets = targeted.filter(x => x.controller === p && x.location === L.MZONE);
      if (ourTargets.length) return 115;
      const spellCosts = hand.filter(x => data(x).type & TYPE_SPELL).sort((a, b) => handLoss(a) - handLoss(b));
      if (!spellCosts.length) return -1;
      const text = e.cards.get(link.code)?.desc || '',
        nameOfSpell = e.name(link.code);
      let value = ourTargets.reduce((sum, x) => sum + targetValue(x), 0);
      if (
        [
          'Dark Hole',
          'Raigeki',
          'Lightning Vortex',
          'Heavy Storm',
          "Harpie's Feather Duster",
          'Giant Trunade'
        ].includes(nameOfSpell)
      )
        value +=
          own.reduce((sum, x) => sum + targetValue(x), 0) +
          back.filter(x => face(x)).reduce((sum, x) => sum + targetValue(x), 0);
      else if (/destroy|banish|return to the hand|send .* to the Graveyard/i.test(text))
        value += own.filter(face).reduce((sum, x) => sum + targetValue(x), 0) * 0.65;
      return value > handLoss(spellCosts[0]) + 500 ? 105 + Math.min(20, value / 500) : -1;
    }
    if (cardName === 'Seven Tools of the Bandit') {
      if (!chain || e.effect?.player !== 1 - p || e.lp[p] <= 1500) return -1;
      // A Continuous Trap that our own lower chain link already removes loses its effect when that link resolves, so negating
      // it wastes the card and 1000 LP (Dust Tornado on Nightmare Wheel, behaviour flag cc774753, 2026-11-25).
      const trap = (e.activeChain || []).filter(x => !x.inactive).at(-1);
      if (
        trap &&
        trap.player === 1 - p &&
        data(trap).type & TYPE_CONTINUOUS &&
        reservedForRemoval({ controller: trap.controller, location: trap.location, sequence: trap.sequence })
      )
        return -1;
      return 100;
    }
    // Dark Balter the Terrible / Ryu Senshi: negation effects, used in answer to their effect above 1000 LP.
    if (cardName === 'Dark Balter the Terrible' || cardName === 'Ryu Senshi')
      return chain && e.effect?.player !== p && e.lp[p] > 1000 ? 92 : -1;
    // Post-errata Ring: an opponent's face-up monster with ATK at most their LP, during their turn; it wins at exactly their LP.
    if (cardName === 'Ring of Destruction')
      return enemy.some(x => face(x) && atk(x) <= e.lp[1 - p] && atk(x) < e.lp[p]) ? 100 : -1;
    if (cardName === 'Reckless Greed') return chain && hand.length <= 1 && q(p, L.DECK).length > 2 ? 65 : -1;
    // Burn that heals them: Reversed Remedy (either side's shadow relic) or the Effect Reverser curse turns effect damage into
    // healing, and Des Wombat or Prime Material Dragon stops it; burnDamage knows all of these. Ookazi healed the player 800
    // under Effect Reverser (flag 362c3306, 2026-11-28; jerichoholic, Discord the same day).
    // Burn cards are not used while burn heals them (burnDamage <= 0); Ceasefire, Just Desserts and Secret Barrel scale with the cards on the board.
    if (
      [
        'Ookazi',
        'Hinotama',
        'Sparks',
        'Tremendous Fire',
        'Goblin Thief',
        'Ceasefire',
        'Just Desserts',
        'Secret Barrel',
        'Poison of the Old Man'
      ].includes(cardName) &&
      burnDamage(1000) <= 0
    )
      return -1;
    // Ceasefire had no activation rule at all: 500 damage per face-up monster.
    if (cardName === 'Ceasefire') {
      const burn = 500 * [...own, ...enemy].filter(x => face(x)).length;
      return burn >= e.lp[1 - p] ? 120 : (chain || e.phase === PHASE_MAIN1) && burn >= 1000 ? 80 : -1;
    }
    // flag Dec 7 (7196073dad, a658ab2bff): a Set burn Trap their removal is about to destroy fires for whatever it deals now
    // (Just Desserts let Mystical Space Typhoon and Harpie's Feather Duster take it for nothing with a monster on their field).
    if (
      chain &&
      !face(c) &&
      setCardThreatened(c) &&
      ((cardName === 'Just Desserts' && enemy.length) ||
        (cardName === 'Secret Barrel' && q(1 - p, L.HAND).length + enemy.length + theirBack.length > 0))
    )
      return 95;
    if (cardName === 'Just Desserts') return enemy.length >= 2 || enemy.length * 500 >= e.lp[1 - p] ? 80 : -1;
    if (cardName === 'Secret Barrel') {
      const cards = q(1 - p, L.HAND).length + enemy.length + theirBack.filter(Boolean).length;
      return cards * 200 >= e.lp[1 - p] ? 120 : cards >= 6 ? 75 : -1;
    }
    // Gift of The Mystical Elf, Red Medicine and similar LP gain: low-priority, used when threatened with removal or the board is crowded.
    if (cardName === 'Gift of The Mystical Elf') {
      if (
        !healingAllowed(p) ||
        [...own, ...enemy].some(x => face(x) && enabled(x) && name(x) === 'Nurse Reficule the Fallen One') ||
        [...back, ...theirBack].some(x => face(x) && !x.is_disabled && name(x) === 'Bad Reaction to Simochi')
      )
        return -1;
      const monsters = [...own, ...enemy].filter(face).length;
      const threatened =
        e.cpuReviewRules?.chainHealing !== false &&
        chain &&
        (e.activeChain || []).some(
          link =>
            !link.inactive &&
            (['Heavy Storm', "Harpie's Feather Duster", 'Giant Trunade'].includes(e.name(link.code)) ||
              ((link.targets || []).some(target => same(target, c)) &&
                [
                  'Mystical Space Typhoon',
                  'Dust Tornado',
                  'Raigeki Break',
                  'Tornado Bird',
                  'Breaker the Magical Warrior',
                  'Mobius the Frost Monarch'
                ].includes(e.name(link.code))))
        );
      return monsters > 0 && (threatened || (monsters >= 3 && e.lp[p] < 6000)) ? 50 : -1;
    }
    if (['Red Medicine', "Goblin's Secret Remedy"].includes(cardName))
      return healingAllowed(p) && e.lp[p] < 8000 ? 40 : -1;
    if (cardName === 'Reinforcements' || cardName === 'Rush Recklessly') {
      if (!chain) return -1;
      if (e.phase === PHASE_BATTLE_START && e.attacker && e.attacker.player === p) {
        const attacker = e.attacker,
          orig = attacker.attack ?? 0;
        const needless =
          enemy.length &&
          enemy.every(
            x =>
              face(x) && !(x.position & POS_FACEUP_ATTACK) && (x.defense ?? e.data[x.code]?.defense ?? Infinity) <= orig
          );
        if (needless) return -1;
        return own.some(x => face(x) && x.position & POS_FACEUP_ATTACK && atk(x) > threat) ? 50 : -1;
      }
      return own.some(x => face(x) && x.position & POS_FACEUP_ATTACK) ? 50 : -1;
    }
    // Castle Walls: +500 DEF for the defender (castleWallsDefender); only when that exactly saves it.
    if (cardName === 'Castle Walls') {
      if (!chain) return -1;
      const defender = castleWallsDefender();
      if (!defender) return -1;
      const attacker = enemy.find(x => x.sequence === e.attackCard.sequence);
      const defense = def(defender);
      // Save a losing defender; never spend the trap on an already-safe or doomed wall.
      return atk(attacker) > defense && atk(attacker) <= defense + 500 ? 90 : -1;
    }
    // Reverse Trap turns every ATK/DEF gain into a loss (and every loss into a gain) on the field until the End Phase.
    // Without a rule it was Set 13 times in 30 duels and never activated (PaniK T2 review, 2026-11-19). Spring it at an
    // attack when the reversed numbers clearly turn that battle our way: a printed stat less the current modifier,
    // never a face-down monster's hidden stats. Reversed Equips and Field Spells on our side count against it.
    // Helper for Reverse Trap and Amazoness Archers: how much better the declared battle goes for us after a stat change.
    // battleSwing(change): how much better the declared battle goes for us when change(monster,'attack'|'defense') gives
    // the new stats: destroyed monsters (1000 + printed ATK each) and battle damage. null for no battle or a hidden target.
    const battleSwing = change => {
      if (!e.attackCard) return null;
      const live = ref => ref && q(ref.controller, L.MZONE).find(x => x.sequence === ref.sequence);
      const attacker = live(e.attackCard),
        defender = e.attackTarget ? live(e.attackTarget) : null;
      if (!attacker || !face(attacker) || (e.attackTarget && (!defender || !known(defender)))) return null;
      const mine = attacker.controller === p,
        worth = x => 1000 + Math.max(0, data(x).attack ?? 0),
        key = defender && !(defender.position & POS_FACEUP_ATTACK) ? 'defense' : 'attack';
      const battle = (attack, defense) => {
        if (!defender) return mine ? attack : -attack;
        const attackPosition = !!(defender.position & POS_FACEUP_ATTACK);
        let swing = 0;
        if (attack > defense) {
          swing += mine ? worth(defender) : -worth(defender);
          if (attackPosition) swing += mine ? attack - defense : -(attack - defense);
        } else if (attack < defense) {
          if (attackPosition) swing += mine ? -worth(attacker) : worth(attacker);
          swing += mine ? -(defense - attack) : defense - attack;
        } else if (attackPosition)
          swing += mine ? worth(defender) - worth(attacker) : worth(attacker) - worth(defender);
        return swing;
      };
      const stat = (x, key) => (key === 'attack' ? atk(x) : def(x));
      return (
        battle(change(attacker, 'attack'), defender ? change(defender, key) : 0) -
        battle(atk(attacker), defender ? stat(defender, key) : 0)
      );
    };
    // Reverse Trap (stat gains become losses): only when the reversed numbers swing the battle by 800 or more.
    if (cardName === 'Reverse Trap') {
      if (!chain) return -1;
      // The printed stat comes from the card data: a field card's own attack/defense are its current values.
      const swing = battleSwing((x, key) =>
        Math.max(0, 2 * Math.max(0, data(x)[key] ?? 0) - (key === 'attack' ? atk(x) : def(x)))
      );
      return swing !== null && swing >= 800 ? 88 : -1;
    }
    // Amazoness Archers (all-decks sweep, 2026-11-19, never activated without a rule): at their attack, while we control an
    // Amazoness, every monster they control loses 500 ATK. Spring it when that turns the battle, or saves us from a lethal
    // direct attack.
    if (cardName === 'Amazoness Archers') {
      if (
        !chain ||
        e.player === p ||
        e.attackCard?.controller !== 1 - p ||
        !own.some(x => face(x) && name(x).includes('Amazoness'))
      )
        return -1;
      const attacker = enemy.find(x => same(x, e.attackCard));
      if (attacker && !e.attackTarget && atk(attacker) >= e.lp[p] && atk(attacker) - 500 < e.lp[p]) return 95;
      const swing = battleSwing((x, key) =>
        x.controller !== p && key === 'attack' ? Math.max(0, atk(x) - 500) : key === 'attack' ? atk(x) : def(x)
      );
      return swing !== null && swing >= 800 ? 86 : -1;
    }
    // Windstorm of Etaqua (all-decks sweep, 2026-11-19, never activated without a rule) changes every face-up monster they
    // control to the other position: at their attack it switches the attacker to Defense Position, a Waboku-like stop.
    if (cardName === 'Windstorm of Etaqua') {
      if (!chain || (e.activeChain || []).some(x => !x.inactive && x.player === p && attackStops.has(e.name(x.code))))
        return -1;
      const attacker = enemy.find(x => same(x, e.attackCard));
      return attacker && face(attacker) && attacker.position & POS_FACEUP_ATTACK && wabokuWorthUsing() ? 89 : -1;
    }
    // Dark Mirror Force (all-decks sweep, 2026-11-19): at their attack, banish all their Defense Position monsters.
    if (cardName === 'Dark Mirror Force') {
      if (!chain || e.player === p || e.attackCard?.controller !== 1 - p) return -1;
      const walls = enemy.filter(x => !(x.position & POS_FACEUP_ATTACK));
      return walls.length >= 2 || walls.some(x => targetValue(x) >= 1500) ? 85 : -1;
    }
    // Dramatic Rescue (all-decks sweep, 2026-11-19): their card targets our Amazoness; save it to the hand and Special
    // Summon another monster from the hand.
    if (cardName === 'Dramatic Rescue') {
      if (!chain) return -1;
      const link = (e.activeChain || []).findLast(x => !x.inactive && x.player !== p);
      const saved =
        link &&
        (link.targets || []).some(target => {
          const x = own.find(monster => same(monster, target));
          return x && name(x).includes('Amazoness');
        });
      return saved && hand.some(x => data(x).type & TYPE_MONSTER && specialOk(x)) ? 88 : -1;
    }
    // Soul Rope (all-decks sweep, 2026-11-19): pay 1000 LP to Special Summon a Level 4 from the Deck after a monster of
    // ours is destroyed by an effect.
    if (cardName === 'Soul Rope')
      return chain &&
        e.lp[p] > 2500 &&
        own.length < 5 &&
        q(p, L.DECK).some(x => data(x).type & TYPE_MONSTER && (e.cards.get(x.code)?.level || 0) === 4)
        ? 80
        : -1;
    // Birdface and Amazoness Chain Master: optional battle-destroyed triggers from the Graveyard.
    // Optional battle-destruction triggers that had no rule, so they passed whenever another card triggered with them
    // (all-decks sweep, 2026-11-19): Birdface searches a Harpie Lady; Amazoness Chain Master pays 1500 LP to take a
    // monster from their hand, worth it while our LP is healthy and their hand holds cards.
    if (cardName === 'Birdface' && c.location === L.GRAVE) return 90;
    if (cardName === 'Amazoness Chain Master' && c.location === L.GRAVE)
      return e.lp[p] > 3500 && q(1 - p, L.HAND).length ? 80 : -1;
    // Amazoness Archer Tributes 2 monsters for 1200 damage: only as the finishing blow.
    if (cardName === 'Amazoness Archer' && c.location === L.MZONE) return burnDamage(1200) >= e.lp[1 - p] ? 95 : -1;
    // Karate Man doubles its original ATK and dies in the End Phase (all-decks sweep, 2026-11-19, never used): spend it
    // in Main Phase 1 on a kill worth the card, or on lethal damage to an empty field.
    if (cardName === 'Karate Man' && c.location === L.MZONE) {
      c = own.find(x => same(x, c)) || c; // The idle activate entry carries no position.
      if (
        e.player !== p ||
        e.phase !== PHASE_MAIN1 ||
        !face(c) ||
        !(c.position & POS_FACEUP_ATTACK) ||
        c.attack_count > 0 ||
        !attackAllowed(c, !enemy.length)
      )
        return -1;
      const now = atk(c),
        then = now + Math.max(0, data(c).attack ?? 0);
      if (!enemy.length) {
        const total = remainingAttackers().reduce((sum, x) => sum + Math.max(0, atk(x)), 0);
        return total < e.lp[1 - p] && total + then - now >= e.lp[1 - p] ? 90 : -1;
      }
      return enemy.some(x => known(x) && power(x) >= now && power(x) < then && targetValue(x) >= 1500) ? 75 : -1;
    }
    // Triangle Ecstasy Spark (all-decks sweep, 2026-11-19, never used): Harpie Lady Sisters become 2700 ATK and their
    // Traps are shut off for the turn. Use it in Main Phase 1 when a Sisters can attack and it opens a kill, lethal, or a
    // safe attack past Set cards.
    if (cardName === 'Triangle Ecstasy Spark') {
      if (e.player !== p || e.phase !== PHASE_MAIN1) return -1;
      const sisters = own.filter(
        x =>
          face(x) &&
          x.position & POS_FACEUP_ATTACK &&
          name(x) === 'Harpie Lady Sisters' &&
          !(x.attack_count > 0) &&
          attackAllowed(x, !enemy.length)
      );
      if (!sisters.length) return -1;
      const gain = Math.max(...sisters.map(x => 2700 - atk(x)));
      const kill = enemy.some(x => known(x) && sisters.some(sister => power(x) >= atk(sister) && power(x) < 2700));
      const lethal =
        !enemy.length &&
        remainingAttackers().reduce((sum, x) => sum + Math.max(0, atk(x)), 0) + gain * sisters.length >= e.lp[1 - p];
      return (gain > 0 && (kill || lethal)) || (gain >= 0 && theirBack.some(x => !face(x))) ? 80 : -1;
    }
    // Amazoness Spellcaster swaps the original ATK of our Amazoness and their face-up monster (all-decks sweep,
    // 2026-11-19, never used): only when the swap lets that Amazoness win a battle it would lose (spellcasterPick).
    if (cardName === 'Amazoness Spellcaster')
      return e.player === p && e.phase === PHASE_MAIN1 && spellcasterPick() ? 80 : -1;
    // Reload shuffles the hand back and draws as many (all-decks sweep, 2026-11-19, never used): only a mostly dead
    // hand (stranded high-Level monsters, see handLoss) is worth redrawing, with Deck to spare.
    if (cardName === 'Reload') {
      if (e.player !== p || e.phase !== PHASE_MAIN1 || chain || exodiaPlan) return -1;
      const rest = hand.filter(x => !same(x, c));
      if (rest.length < 2 || myDeck < rest.length + 8) return -1;
      return rest.filter(x => handLoss(x) <= 400).length * 2 >= rest.length ? 70 : -1;
    }
    // More cards the all-decks sweep (2026-11-19) found never played for want of a rule:
    // Backup Soldier returns up to 3 non-Effect monsters with 1500 or less ATK from the GY (5+ monsters there).
    if (cardName === 'Backup Soldier') {
      const back3 = grave.filter(
        x => data(x).type & TYPE_MONSTER && !(data(x).type & TYPE_EFFECT) && Math.max(0, data(x).attack ?? 0) <= 1500
      ).length;
      return back3 >= 2 || (back3 === 1 && hand.length <= 1) ? 75 : -1;
    }
    // Archfiend's Roar: pay 500 LP for an Archfiend from the GY that attacks this turn and dies in the End Phase.
    if (cardName === "Archfiend's Roar") {
      if (e.player !== p || e.phase !== PHASE_MAIN1 || own.length >= 5 || e.lp[p] <= 1500) return -1;
      const best = Math.max(
        0,
        ...grave
          .filter(x => data(x).type & TYPE_MONSTER && /Archfiend/.test(name(x)) && specialOk(x))
          .map(x => Math.max(0, data(x).attack ?? 0))
      );
      return best > 0 && (!enemy.length || enemy.some(x => known(x) && best > power(x))) ? 75 : -1;
    }
    // Lady Ninja Yae discards a WIND monster to return all their Spells and Traps to the hand: worth it against two or
    // more, or one lock card (Swords of Revealing Light, Gravity Bind...).
    if (cardName === 'Lady Ninja Yae' && c.location === L.MZONE) {
      if (
        e.player !== p ||
        ![PHASE_MAIN1, PHASE_MAIN2].includes(e.phase) ||
        !hand.some(x => data(x).type & TYPE_MONSTER && hasAttribute(x, 'WIND'))
      )
        return -1;
      return theirBack.length >= 2 || theirBack.some(x => face(x) && LOCK.includes(name(x))) ? 80 : -1;
    }
    // Miracle Restoring revives Dark Magician or Buster Blader (the engine checks the 2 Spell Counters).
    if (cardName === 'Miracle Restoring')
      return own.length < 5 && grave.some(x => ['Dark Magician', 'Buster Blader'].includes(name(x)) && specialOk(x))
        ? 85
        : -1;
    // Catapult Turtle Tributes a monster for half its ATK as damage: only as the finishing blow.
    if (cardName === 'Catapult Turtle' && c.location === L.MZONE)
      return own.some(x => !same(x, c) && burnDamage(Math.floor(atk(x) / 2)) >= e.lp[1 - p]) ? 95 : -1;
    // Destiny Board, Spirit Message: the Destiny Board line; Spirit Message letters are never activated by hand.
    if (cardName === 'Destiny Board') return back.length <= 1 ? 80 : -1;
    if (cardName.startsWith('Spirit Message')) return -1;
    // hidden info Dec 1: only their monsters it can see or remembers count; a Set monster's Level is not public.
    if (cardName === 'Gravity Bind')
      return own.every(x => (e.cards.get(x.code)?.level || 0) < 4) &&
        enemy.some(x => known(x) && (e.cards.get(x.code)?.level || 0) >= 4)
        ? 75
        : -1;
    // Royal Decree clears the way for a lethal attack into set cards, unless we hold a set trap worth more.
    if (
      cardName === 'Royal Decree' &&
      theirBack.some(x => !face(x)) &&
      !back.some(x => !same(x, c) && !face(x) && data(x).type & TYPE_TRAP) &&
      planLethal(freeSummon())
    )
      return 100;
    if (cardName === 'Royal Decree') return theirBack.length > back.length ? 65 : -1;
    if (cardName === 'Infinite Cards') {
      const sliferInHand = hand.some(x => name(x) === 'Slifer the Sky Dragon');
      const sliferOnField = own.some(x => face(x) && !x.is_disabled && name(x) === 'Slifer the Sky Dragon');
      // Pot of Greed increases the hand by one after replacing itself. If Slifer
      // is already out, enable Infinite Cards before that draw crosses the limit.
      const likelyExtraCards = hand.filter(x => name(x) === 'Pot of Greed').length;
      if (sliferInHand || (sliferOnField && hand.length + likelyExtraCards >= 7)) return 112;
      return hand.length >= 7 ? 85 : -1;
    }
    // Spell Absorption (gain LP per Spell activated): worth more with Spells in hand.
    if (cardName === 'Spell Absorption') {
      const otherSpells = hand.filter(x => !same(x, c) && data(x).type & TYPE_SPELL).length;
      return otherSpells ? 86 + Math.min(12, otherSpells * 4) : -1;
    }
    // Gamble / Monster Recovery are never activated.
    if (cardName === 'Gamble' || cardName === 'Monster Recovery') return -1;
    if (cardName === 'Tornado Wall') return has(back, 'Umi') || has(back, 'A Legendary Ocean') ? 70 : -1;
    // Solemn Wishes and Life Absorbing Machine only gain LP (2026-11-23: not under Simochi or Nurse Reficule).
    if (['Solemn Wishes', 'Life Absorbing Machine'].includes(cardName) && !healingAllowed(p)) return -1;
    // Aqua Chorus boosts each face-up monster sharing its name with another face-up one, on both sides: only when more of
    // ours gain. It was flipped in their Battle Phase beside their two X-Head Cannons with no monster of ours (flag b715d560).
    if (cardName === 'Aqua Chorus') {
      const faceUp = [...own, ...enemy].filter(face),
        twins = side =>
          side.filter(x => face(x) && faceUp.some(other => !same(x, other) && name(other) === name(x))).length;
      return twins(own) > twins(enemy) ? 40 : -1;
    }
    if (
      ['Solemn Wishes', 'Life Absorbing Machine', "Gravekeeper's Servant", "Robbin' Goblin", 'Magical Thorn'].includes(
        cardName
      )
    )
      return 40;
    // Equip Spells that raise ATK (7 Completed, Axe of Despair, Black Pendant, United We Stand ...): scored on lethal or beating their best monster.
    // --- Enemy-deck expansion: equip spells (before generic equip fallback) ---
    if (cardName === '7 Completed')
      return machineFace.length
        ? machineFace.some(machine => atk(machine) <= threat && atk(machine) + 700 > threat) ||
          machineFace.some(machine => lethalAfter(atk(machine) + 700 - e.lp[1 - p]))
          ? 78
          : 50
        : -1;
    if (cardName === 'Axe of Despair') return equipScore(c, 1000) >= 75 ? 78 : equipScore(c, 1000);
    if (cardName === 'Black Pendant') return e.lp[1 - p] <= 500 ? 96 : equipScore(c, 500);
    if (cardName === 'Horn of the Unicorn') return equipScore(c, 700);
    if (cardName === 'Machine Conversion Factory') return machineFace.length ? 62 : -1;
    if (cardName === 'Malevolent Nuzzler') return equipScore(c, 700);
    if (cardName === 'Mage Power') {
      const bonus = 500 * back.length;
      return own.some(
        monster =>
          face(monster) &&
          (lethalAfter(atk(monster) + bonus - e.lp[1 - p]) || (atk(monster) <= threat && atk(monster) + bonus > threat))
      )
        ? 82
        : pierceGain(c, bonus) >= 500
          ? 70
          : own.some(face)
            ? 50
            : -1;
    }
    if (cardName === 'United We Stand') {
      const bonus = 800 * own.filter(face).length;
      return own.length >= 2 &&
        (own.some(monster => face(monster) && lethalAfter(atk(monster) + bonus - e.lp[1 - p])) ||
          own.some(monster => face(monster) && atk(monster) <= threat && atk(monster) + bonus > threat))
        ? 82
        : pierceGain(c, bonus) >= 500
          ? 70
          : own.length >= 2
            ? 55
            : -1;
    }
    if (cardName === 'Sword of Deep-Seated') return equipScore(c, 500);
    if (cardName === 'Sword of Dark Destruction') return darkFace.length ? equipScore(c, 400) : -1;
    if (cardName === 'Shine Palace') return lightFace.length ? equipScore(c, 700) : -1;
    if (cardName === 'Violet Crystal') return zombieFace.length ? 60 : -1;
    if (cardName === 'Book of Secret Arts') return spellcasterFace.length ? 62 : -1;
    if (cardName === 'Dragon Treasure') return dragonFace.length ? 62 : -1;
    if (cardName === 'Legendary Sword') return warriorFace.length ? 60 : -1;
    if (cardName === 'Big Bang Shot') return own.some(face) && (enemy.length || e.lp[1 - p] <= 800) ? 74 : -1;
    if (cardName === 'Mask of Brutality')
      return own.some(
        monster =>
          face(monster) &&
          (lethalAfter(atk(monster) + 1000 - e.lp[1 - p]) || (atk(monster) <= threat && atk(monster) + 1000 > threat))
      )
        ? 77
        : own.some(face)
          ? 50
          : -1;
    if (cardName === 'Forest') return forestNet > 0 ? 65 : -1;
    // LP engine cards: simple burn (130) and heal (70, or 100 with Fire Princess out) tables; healing waits for a Fire Princess to be summoned first.
    // --- LP engine (Fire Princess values each gain +500 burn) ---
    // Goblin Thief (T4 review, 2026-11-24: 86 of 1191 with no rule): 500 damage and 500 LP, a plain burn card.
    const simpleBurn = { 'Goblin Thief': 500, 'Ookazi': 800, 'Hinotama': 500, 'Sparks': 200, 'Tremendous Fire': 1000 };
    if (cardName === 'Goblin Thief' && !t4Review) return null;
    if (cardName in simpleBurn)
      return cardName === 'Tremendous Fire' && e.lp[p] <= 500
        ? -1
        : enemy.some(x => enabled(x) && ['Des Wombat', 'Prime Material Dragon'].includes(name(x)))
          ? -1
          : 130;
    const simpleHeal = {
      'Dian Keto the Cure Master': 1000,
      "Goblin's Secret Remedy": 600,
      'Soul of the Pure': 800,
      'Mooyan Curry': 200,
      'Red Medicine': 500,
      'Blue Medicine': 400
    };
    if (cardName in simpleHeal) {
      if (!healingAllowed(p)) return -1;
      // Life Points have no 8,000 cap. Summon a legal Fire Princess first for its burn trigger.
      if (!firePrincess && (prompt?.summons || []).some(x => name(x) === 'Fire Princess')) return -1;
      if (!firePrincess && e.lp[p] > 2000 && own.some(x => !face(x) && name(x) === 'Fire Princess')) return -1;
      if (
        !firePrincess &&
        e.lp[p] > 4000 &&
        hand.length <= 6 &&
        [...hand, ...q(p, L.DECK)].some(x => name(x) === 'Fire Princess')
      )
        return -1;
      return firePrincess ? 100 : 70;
    }
    if (cardName === 'Poison of the Old Man') return e.lp[1 - p] <= 800 ? 125 : 85;
    if (cardName === 'Soul of the Pure') return firePrincess ? 85 : e.lp[p] < 7900 ? 70 : -1;
    if (cardName === 'Mooyan Curry') return firePrincess ? 85 : e.lp[p] < 7800 ? 60 : -1;
    if (cardName === 'Cure Mermaid') return healingAllowed(p) ? null : -1;
    if (cardName === 'Zolga') return null;
    if (cardName === 'Kiseitai') return null;
    // Board wipes and special effect monsters (Chaos Emperor Dragon, Cannon Soldier, Time Wizard, Tribe-Infecting Virus ...) with 2004-rules valuations.
    // --- board wipes with 2004-correct valuation ---
    if (
      cardName === 'Chaos Emperor Dragon - Envoy of the Beginning' ||
      cardName === 'Chaos Emperor Dragon - Envoy of the End'
    ) {
      if (e.lp[p] <= 1000) return -1;
      const total = hand.length + own.length + back.length + enemy.length + theirBack.length + q(1 - p, L.HAND).length;
      if (300 * total >= e.lp[1 - p]) return 120;
      const oppTotal = enemy.length + theirBack.length + q(1 - p, L.HAND).length,
        ownTotal = own.length + back.length + hand.length;
      if (oppTotal >= ownTotal + 3) return 96;
      if (ownPower > enemyPower + 1500) return -1;
      return 90;
    }
    if (cardName === 'Cannon Soldier' || cardName === 'Toon Cannon Soldier') {
      const damage = burnDamage(500);
      if (damage <= 0 || !effectsEnabled(p) || own.find(x => same(x, c))?.is_disabled) return -1;
      if (damage * own.filter(x => name(x) !== 'Relinquished').length >= e.lp[1 - p]) return 180;
      return cardName === 'Cannon Soldier' && own.some(x => expendable(x) <= 800) ? 55 : -1;
    }
    if (cardName === 'Penguin Soldier') return enemy.length ? 90 : -1;
    if (cardName === 'Gray Wing') {
      const live = own.find(x => same(x, c));
      const cost = hand.filter(x => !exodiaPieces.has(x.code)).sort((a, b) => expendable(a) - expendable(b))[0];
      if (
        !live ||
        !cost ||
        !canBattle ||
        !attackAllowed(live, !enemy.length) ||
        !(live.position & POS_FACEUP_ATTACK) ||
        !enabled(live)
      )
        return -1;
      const damage = enemy.length
        ? Math.max(
            0,
            ...enemy
              .filter(x => known(x) && x.position & POS_FACEUP_ATTACK && !resilient(x))
              .map(x => battleDamage(atk(live) - atk(x)))
          )
        : battleDamage(atk(live));
      return damage >= e.lp[1 - p] || (damage >= 1000 && expendable(cost) <= damage) ? 95 : -1;
    }
    if (cardName === 'Tribe-Infecting Virus') {
      if (hand.length < 2) return -1;
      const byType = {};
      for (const monster of enemy) {
        if (!face(monster)) continue;
        const monsterType = race(monster) || 'Unknown';
        (byType[monsterType] = byType[monsterType] || []).push(monster);
      }
      let best = 0;
      for (const monsterType in byType) {
        const hit = own.filter(x => face(x) && race(x) === monsterType).length;
        const val = byType[monsterType].length * 2 - hit * 2;
        if (val > best) best = val;
      }
      return best >= 3 ? 100 : best >= 2 ? 85 : -1;
    }
    if (cardName === 'Time Wizard') {
      const loss = own.reduce((sum, x) => sum + Math.max(atk(x), power(x)), 0),
        gain = enemy.reduce((sum, x) => sum + (known(x) ? Math.max(atk(x), power(x)) : 1500), 0);
      const backlash = own.reduce((sum, x) => sum + Math.max(0, data(x).attack ?? atk(x)), 0) / 2;
      if (!enemy.length || backlash >= e.lp[p] || gain <= loss + 750) return -1;
      if (
        enemy.every(
          defender =>
            known(defender) && own.some(attacker => attackAllowed(attacker, false) && atk(attacker) > power(defender))
        )
      )
        return -1;
      return 90;
    }
    if (cardName === 'Dark-Piercing Light') {
      const faceDown = enemy.filter(x => !face(x)).length;
      return faceDown >= 2 ? 95 : faceDown >= 1 ? 80 : -1;
    }
    if (cardName === 'Call of Darkness') {
      const loss = own.filter(x => e.wasReborn?.(x)).reduce((sum, x) => sum + targetValue(x), 0),
        gain = enemy.filter(x => e.wasReborn?.(x)).reduce((sum, x) => sum + targetValue(x), 0);
      return gain > loss ? 96 : -1;
    }
    if (cardName === 'Creature Swap') {
      if (swapFlipFirst() || controlLocked(1 - p)) return -1; // flag Dec 8; Royal Guard (CPU sees the new relics, Dec 12)
      const gift = x => (data(x).type & TYPE_SPIRIT || e.returnsAtEnd?.(x) ? 0 : expendable(x));
      const give = Math.min(Infinity, ...own.map(gift));
      // The opponent chooses what to give us: evaluate their weakest eligible body.
      const take = Math.min(Infinity, ...enemy.map(x => (face(x) ? atk(x) : 0)));
      return own.length && enemy.length && give + 400 < take ? 102 : -1;
    }
    if (cardName === 'Stop Defense') {
      const strikers = own.filter(x => face(x) && x.position & POS_FACEUP_ATTACK).map(atk),
        best = Math.max(0, ...strikers),
        peak = Math.max(0, ...own.map(atk));
      return enemy.some(x => {
        if (x.position & POS_FACEUP_ATTACK) return false;
        // hidden info Dec 12 (cpu2 report Dec 11): a Set monster's ATK only when the CPU saw it, else the usual estimate
        // (1000, 2000 after a Tribute Set).
        const seen = !face(x) && e.knownFieldCard?.(p, x);
        const attack = face(x)
          ? (x.attack ?? data(x).attack ?? 9999)
          : seen
            ? Math.max(0, e.data[seen]?.attack ?? 9999)
            : (e.unknownDefense?.(x) ?? 1000);
        if (!face(x)) return attack < peak;
        const defense = def(x);
        return attack > defense ? best > attack : attack < peak;
      })
        ? 80
        : -1;
    }
    // Field Spells (type 0x80000): played when more of our monsters than theirs benefit from it. Tables give the Types and Attributes each boosts.
    if (cardData.type & TYPE_FIELD) {
      const boosts = {
        Umi: ['Aqua', 'Fish', 'Sea Serpent', 'Thunder'],
        Yami: ['Fiend', 'Spellcaster'],
        Mountain: ['Dragon', 'Winged Beast', 'Thunder'],
        Forest: ['Insect', 'Beast', 'Plant', 'Beast-Warrior'],
        Wasteland: ['Dinosaur', 'Zombie', 'Rock'],
        Sogen: ['Warrior', 'Beast-Warrior']
      };
      const attrs = {
        'A Legendary Ocean': 'WATER',
        'Luminous Spark': 'LIGHT',
        'Rising Air Current': 'WIND',
        'Mystic Plasma Zone': 'DARK',
        'Molten Destruction': 'FIRE',
        Umiiruka: 'WATER',
        'Gaia Power': 'EARTH'
      };
      // Necrovalley gives Gravekeeper's monsters 500 ATK/DEF; it was never activated because only race fields counted (deck trace, 2026-11-08).
      const benefit = x =>
        cardName === 'Necrovalley'
          ? setMatch(x, SET_GRAVEKEEPERS)
          : boosts[cardName]
            ? boosts[cardName].includes(race(x))
            : attrs[cardName]
              ? hasAttribute(x, attrs[cardName])
              : false;
      const curFields = back.filter(c => face(c)).map(name);
      if (curFields.includes(cardName)) return -1;
      if (curFields.includes('A Legendary Ocean') && cardName !== 'A Legendary Ocean') return -1;
      // flag Dec 7 (6c3d6c9a17): Umi was activated and A Legendary Ocean replaced it in the same Main Phase. A Legendary Ocean is
      // always treated as "Umi" and also lowers WATER Levels, so with both offered only the Ocean is played.
      if (cardName === 'Umi' && (prompt?.activates || []).some(x => name(x) === 'A Legendary Ocean')) return -1;
      // A Legendary Ocean lowers WATER monsters by 1 Level: a Level 5 in hand becomes a no-Tribute summon.
      if (
        cardName === 'A Legendary Ocean' &&
        hand.some(x => data(x).type & TYPE_MONSTER && hasAttribute(x, 'WATER') && lvl(x) === 5)
      )
        return 70;
      // Count the CPU's own face-down monsters and the monsters it holds, not just face-up ones; a deck that
      // Sets its fish or still holds them never met the face-up count (deck-sim, 2026-11-04).
      const mine = [...own, ...hand.filter(x => data(x).type & TYPE_MONSTER)].filter(benefit).length;
      return mine > enemy.filter(x => face(x) && benefit(x)).length ? 60 : -1;
    }
    // Equip Spells (0x40000) without their own rule: only with a face-up monster of ours (Megamorph only when behind in Life Points).
    if (cardData.type & TYPE_EQUIP)
      return own.some(face) && (!/Megamorph/.test(cardName) || e.lp[p] < e.lp[1 - p]) ? 45 : -1;
    // Ryu Kokki destroys a Warrior that battles it: Black Luster Soldier attacked it at 3000 and was lost instead of banishing
    // it (Relinquished deck review, 2026-11-30).
    if (cardName === 'Black Luster Soldier - Envoy of the Beginning') {
      if (blsSecondAttack(c)) return 110;
      return enemy.some(x => removalAffects(c, x, cardName, { destroy: false, targeting: true })) &&
        (threat >= atk(c) ||
          e.phase >= PHASE_MAIN2 ||
          (c.location === L.MZONE && attackBlocked(c, p)) ||
          enemy.some(x => battleHazards.has(name(x)) || (face(x) && name(x) === 'Ryu Kokki' && enabled(x))))
        ? 100
        : -1;
    }
    if (cardName === 'Tsukuyomi') return has(own, 'Magician of Faith') || enemy.some(face) ? 80 : -1;
    if (
      ['Magician of Faith', 'Mask of Darkness', 'Sangan', 'Witch of the Black Forest', 'Sinister Serpent'].includes(
        cardName
      )
    )
      return 85;
    if (cardName === 'Cyber-Stein') return e.lp[p] > 6000 && own.length < 5 ? 80 : -1;
    if (cardName === 'Magical Scientist') return scientistUseful() ? 80 : -1;
    if (cardName === 'Exiled Force') return threat > atk(c) ? 105 : -1;
    if (cardName === 'Barrel Dragon') return enemy.length ? 105 : -1;
    // Everything else: null = no specific rule, generic scoring handles it.
    return null;
  }
  // Evaluate the attacks this spell actually enables; a lower enemy ATK can
  // still mean a much stronger defender after swapping its original stats.
  // Shield & Sword swaps the original ATK/DEF of every monster: used only when the swap lets us win more battles than without it.
  function shieldSwordScore() {
    if (e.player !== p || openingTurn || e.phase !== PHASE_MAIN1 || prompt?.to_bp === false || battleLocked) return -1;
    // flag Dec 9 (c6026f9e61): a Shield & Sword already activated this turn (either side's) has swapped the stats, and another
    // swaps them back: the second copy was played right after the first and undid it. Odd count = swapped now.
    const code = hand.concat(back).find(x => name(x) === 'Shield & Sword')?.code,
      count = code
        ? [0, 1].reduce((sum, side) => sum + (e.activationCounts?.get(`${e.turn}:${side}:${code}`) || 0), 0)
        : 0,
      sign = count % 2 ? -1 : 1;
    const stats = (c, swap) => {
      const attack = atk(c),
        defense = def(c),
        base = data(c),
        shift = sign * ((base.defense ?? 0) - (base.attack ?? 0));
      return swap && face(c) ? [Math.max(0, attack + shift), Math.max(0, defense - shift)] : [attack, defense];
    };
    const value = swap => {
      const targets = enemy.map(c => ({
        c,
        power: face(c) ? stats(c, swap)[c.position & POS_FACEUP_ATTACK ? 0 : 1] : power(c)
      }));
      let score = 0;
      for (const attacker of own
        .filter(c => face(c) && c.position & POS_FACEUP_ATTACK && attackAllowed(c, !targets.length))
        .sort((a, b) => stats(b, swap)[0] - stats(a, swap)[0])) {
        const attack = stats(attacker, swap)[0];
        if (!targets.length) {
          if (attackAllowed(attacker, true)) score += battleDamage(attack);
          continue;
        }
        const choices = targets
          .map((target, index) => ({ t: target, i: index }))
          .filter(({ t: target }) => attack > target.power && !resilient(target.c))
          .sort((a, b) => targetValue(b.t.c) - targetValue(a.t.c));
        if (choices.length) {
          const { t: target, i: index } = choices[0];
          score +=
            1000 + (face(target.c) && target.c.position & POS_FACEUP_ATTACK ? battleDamage(attack - target.power) : 0);
          targets.splice(index, 1);
        }
      }
      return score;
    };
    return value(true) > value(false) + 300 ? 80 : -1;
  }
  // Reserve a distinct stronger attacker for each obstacle before exposing a
  // weaker monster. Never assume a hidden defender/back row is harmless.
  // True when attacking with `c` first clears a lane: a stronger attacker is reserved for each obstacle before a weaker monster is exposed.
  function clearedLane(c) {
    if (
      e.cpuOffenseTrial === false ||
      openingTurn ||
      e.player !== p ||
      e.phase !== PHASE_MAIN1 ||
      prompt?.to_bp !== true ||
      battleLocked ||
      attackBlocked(c, p, true) ||
      theirBack.some(x => !face(x)) ||
      enemy.some(
        x =>
          !face(x) ||
          attackLocked(x) ||
          resilient(x) ||
          battleHazards.has(name(x)) ||
          (enabled(x) &&
            /destroyed by battle.*(?:special summon|destroy|return)/is.test(e.cards.get(x.code)?.desc || ''))
      )
    )
      return false;
    if (projectedAttack(c) <= 0 || exodiaPieces.has(c.code) || !attackAllowed(c, true)) return false;
    const strikers = activeAttackers(p)
      .filter(x => !same(x, c) && attackAllowed(x, false) && !x.attack_disabled && !x.attack_count)
      .sort((a, b) => atk(a) - atk(b));
    for (const target of [...enemy].sort((a, b) => power(b) - power(a))) {
      const index = strikers.findIndex(striker => atk(striker) > power(target));
      if (index < 0) return false;
      strikers.splice(index, 1);
    }
    return true;
  }
  // Section: stat forecasts (questionStat, projectedAttack, projectedDefense and their helpers). They predict the ATK/DEF a card will have once it is on the field, for hand display, summon planning and the inspection window.
  // equips:false is the hand display's "On the field" forecast: equip Spells still in hand are not on the monster yet.
  // What a monster printed with ? ATK/DEF would have once it lands, or null for any other monster.
  // ATK a monster printed with "?" will have once it lands (it depends on the board), or null for any other monster.
  function questionStat(c) {
    const cardName = name(c),
      ownEffects = effectsEnabled(p);
    if (cardName === 'Megarock Dragon') return 700 * grave.filter(x => race(x) === 'Rock').length;
    if (cardName === 'Slifer the Sky Dragon') return 1000 * Math.max(0, hand.length - (c.location === L.HAND ? 1 : 0));
    // flag Dec 7 (2119e767ae): Copycat (0/0) copies the original ATK/DEF of a monster of theirs when summoned. Read as 0 ATK
    // it was never summoned; from the hand it is worth their best face-up monster's original ATK.
    if (cardName === 'Copycat' && c.location === L.HAND)
      return ownEffects ? Math.max(0, ...enemy.filter(face).map(x => data(x).attack ?? 0)) : 0;
    // In this game's script Ra gains ATK/DEF equal to the LP paid, leaving 100 LP.
    if (cardName === 'The Winged Dragon of Ra') return Math.max(0, (e.lp?.[p] ?? 0) - 100);
    if (cardName === 'Gren Maju Da Eiza') return ownEffects ? 400 * q(p, L.REMOVED).length : 0;
    if (cardName === 'The Wicked Eraser') return ownEffects ? 1000 * (enemy.length + theirBack.length) : 0;
    // The Wicked Avatar (added 2026-12-09): the highest face-up ATK on the field +100, other Avatars aside. Its 3 Tributes are
    // our weakest monsters, so only the ones left beside it count on our side.
    if (cardName === 'The Wicked Avatar') {
      if (!ownEffects) return 0;
      const kept = own
        .filter(x => face(x) && name(x) !== cardName)
        .map(atk)
        .sort((a, b) => b - a)
        .slice(0, Math.max(0, own.length - 3));
      return Math.max(0, ...enemy.filter(x => face(x) && name(x) !== cardName).map(atk), ...kept) + 100;
    }
    if (cardName === 'Maju Garzett')
      return ownEffects && own.length >= 2
        ? own
            .map(x => printed(x, 'attack'))
            .sort((a, b) => a - b)
            .slice(0, 2)
            .reduce((a, b) => a + b, 0)
        : 0;
    return null;
  }
  // ATK a monster will have once summoned: live value on the field, otherwise printed or ? value, equips in hand, stat relics and curses,
  // self-boosting monsters, Field Spells, aura monsters and the stat cap. equips:false leaves hand Equips out.
  function projectedAttack(c, { equips = true } = {}) {
    if (c.location === L.MZONE) return atk(c);
    const monsterName = name(c);
    if (monsterName === "Gradius' Option") {
      const gradius = optionGradius();
      return gradius ? projectedAttack(gradius, { equips }) : 0;
    }
    let baseAttack =
      questionStat(c) ?? (monsterName === 'Fusilier Dragon, the Dual-Mode Beast' && own.length < 2 ? 1400 : atk(c));
    if (monsterName === 'Flash Assailant' && effectsEnabled(p)) {
      const inHand = c.location === L.HAND && hand.some(x => same(x, c));
      baseAttack = Math.max(0, baseAttack - 400 * Math.max(0, hand.length - (inHand ? 1 : 0)));
    }
    let result = baseAttack + (p === 1 ? e.aiModifiers?.enemyAttack || 0 : 0) + (equips ? handEquipBonus(c) : 0);
    // Relic bonuses apply only on the field, so a forecast adds them as if the monster had landed.
    result += relicAttack(c, p) + curseStat(p, 'attack');
    if (effectsEnabled(p)) {
      if (name(c) === 'Tyranno Infinity')
        result =
          1000 * q(p, L.REMOVED).filter(x => face(x) && race(x) === 'Dinosaur').length +
          (p === 1 ? e.aiModifiers?.enemyAttack || 0 : 0);
      if (name(c) === 'Element Saurus' && [...own, ...enemy].some(x => face(x) && hasAttribute(x, 'FIRE')))
        result += 500;
      if (
        monsterName === 'The Agent of Force - Mars' &&
        e.lp[p] > e.lp[1 - p] &&
        back.some(x => x.sequence === 5 && enabled(x) && name(x) === 'The Sanctuary in the Sky')
      )
        result += e.lp[p] - e.lp[1 - p];
    }
    if (effectsEnabled(p)) result += selfStat(c, 'attack');
    // Only face-up field cards affect a future summon; do not copy equipped monsters' bonuses.
    const futureAttributes = fieldAttributes(c, p);
    result += fieldSpellBonus(c, 'attack');
    for (const x of [...own, ...enemy, ...back, ...theirBack].filter(enabled)) {
      const cardName = name(x),
        attributes = futureAttributes;
      const auras = {
        'Hoshiningen': ['LIGHT', 500, 'DARK', -400],
        "Witch's Apprentice": ['DARK', 500, 'LIGHT', -400],
        'Little Chimera': ['FIRE', 500, 'WATER', -400],
        'Star Boy': ['WATER', 500, 'FIRE', -400],
        'Bladefly': ['WIND', 500, 'EARTH', -400],
        'Milus Radiant': ['EARTH', 500, 'WIND', -400]
      };
      const aura = auras[cardName];
      if (aura) result += (attributes.has(aura[0]) ? aura[1] : 0) + (attributes.has(aura[2]) ? aura[3] : 0);
      if (cardName === 'Burden of the Mighty' && x.controller !== p) result -= 100 * effectiveLevel(c, true);
      if (cardName === 'Banner of Courage' && x.controller === p && e.player === p) result += 200;
    }
    // A summoned aura monster (Star Boy, Hoshiningen, ...) also boosts itself.
    {
      const aura =
        effectsEnabled(p) &&
        {
          'Hoshiningen': ['LIGHT', 500, 'DARK', -400],
          "Witch's Apprentice": ['DARK', 500, 'LIGHT', -400],
          'Little Chimera': ['FIRE', 500, 'WATER', -400],
          'Star Boy': ['WATER', 500, 'FIRE', -400],
          'Bladefly': ['WIND', 500, 'EARTH', -400],
          'Milus Radiant': ['EARTH', 500, 'WIND', -400]
        }[monsterName];
      if (aura) result += (futureAttributes.has(aura[0]) ? aura[1] : 0) + (futureAttributes.has(aura[2]) ? aura[3] : 0);
    }
    if (race(c) === 'Warrior') {
      const knights =
        own.filter(x => enabled(x) && name(x) === 'Command Knight').length +
        (c.location !== L.MZONE && monsterName === 'Command Knight' ? 1 : 0);
      result += 400 * knights;
    }
    // The core caps ATK at 1,000,000 (stat-cap.js), so a forecast never goes past it either.
    return Math.min(STAT_CAP, Math.max(0, dreadrootHalved(c, result - summonedLoss(p))));
  }
  // Your own stat curses (passives.py): Cracked Blade, Brittle Guard and Empty Scabbard, doubled from challenge
  // level 2. The opponent's side is already in aiModifiers.enemyAttack.
  // Each relic and stat curse changing c, for the inspection window.
  // Per-source breakdown for the inspection window: each stat relic and stat curse with its ATK and DEF effect on `c`.
  function statSources(c, side) {
    const relicRows = (e.aiModifiers?.statRelics?.[side] || [])
      .map(statRelic => ({
        key: statRelic.key,
        atk: relicAttack(c, side, statRelic),
        def: relicDefense(c, side, statRelic)
      }))
      .filter(statRelic => statRelic.key && (statRelic.atk || statRelic.def));
    const curses = side
      ? []
      : [...new Set(e.aiModifiers?.activeCurses || [])]
          .filter(curse => ['frailty', 'hunger', 'brittle'].includes(curse))
          .map(curse => {
            const only = stat => {
              const saved = e.aiModifiers.activeCurses;
              e.aiModifiers.activeCurses = saved.filter(x => x === curse);
              try {
                return curseStat(0, stat);
              } finally {
                e.aiModifiers.activeCurses = saved;
              }
            };
            return { key: curse, atk: only('attack') + 0, def: only('defense') + 0 };
          });
    return { relics: relicRows, curses };
  }
  // Total stat change of our own stat curses (side 0 only; the opponent's side is in aiModifiers.enemyAttack).
  function curseStat(side, stat) {
    if (side !== 0) return 0;
    const curses = e.aiModifiers?.activeCurses || [],
      scale = (e.aiModifiers?.challengeLevel ?? 0) >= 2 ? 2 : 1,
      curseCount = curse => curses.filter(x => x === curse).length;
    const loss =
      scale *
      (stat === 'attack'
        ? 200 * curseCount('frailty') + 100 * curseCount('brittle')
        : 300 * curseCount('hunger') + 200 * curseCount('brittle'));
    return -(relic(side, 'stand_tall') ? Math.ceil(loss / 2) : loss);
  }
  // DEF a monster will have once summoned (the DEF counterpart of projectedAttack).
  function projectedDefense(c, { equips = true } = {}) {
    if (c.location === L.MZONE) return def(c);
    if (name(c) === "Gradius' Option") {
      const gradius = optionGradius();
      return gradius ? projectedDefense(gradius, { equips }) : 0;
    }
    let result = (data(c).defense < 0 ? questionStat(c) : null) ?? def(c);
    const type = data(c).type || 0;
    if (!(type & TYPE_MONSTER)) return result;
    if (name(c) === 'Flash Assailant' && effectsEnabled(p)) {
      const inHand = c.location === L.HAND && hand.some(x => same(x, c));
      result = Math.max(0, result - 400 * Math.max(0, hand.length - (inHand ? 1 : 0)));
    }
    result +=
      relicDefense(c, p) +
      curseStat(p, 'defense') +
      fieldSpellBonus(c, 'defense') +
      (effectsEnabled(p) ? selfStat(c, 'defense') : 0);
    const equipDefense = { 'Horn of Light': 800, 'Ritual Weapon': 1500 };
    if (equips && c.location === L.HAND && !spellNegated) {
      const slots = Math.max(0, (e.aiModifiers?.spellTrapZones ?? 5) - back.filter(x => x.sequence < 5).length);
      if (slots) {
        const future = { ...c, controller: p, location: L.MZONE, sequence: 5, position: POS_FACEUP_ATTACK };
        const bonus = hand
          .filter(x => x.code !== c.code && friendlyEquip(x) && equipUseful(x, future))
          .map(x => equipDefense[name(x)] || 0)
          .filter(x => x > 0)
          .sort((a, b) => b - a)
          .slice(0, slots);
        result += bonus.reduce((sum, value) => sum + value, 0);
      }
    }
    return Math.min(STAT_CAP, Math.max(0, dreadrootHalved(c, result)));
  }
  // flag Dec 10 (50dc7792): a face-up The Wicked Dreadroot (either side) halves every other monster's ATK and DEF, rounded up
  // as its script does, so a monster forecast to land beside it is halved too (Revival Jam went to Attack Position at 1500
  // "beating" their halved monsters and landed at 750). Field monsters already show the halved figures.
  // Halves a forecast stat when a face-up The Wicked Dreadroot is on the field (rounded up, as the card script does).
  function dreadrootHalved(c, value) {
    let result = value;
    for (const x of [...own, ...enemy])
      if (enabled(x) && name(x) === 'The Wicked Dreadroot' && !same(x, c)) result = Math.ceil(result / 2);
    return result;
  }
  // Territory and Apex Predator (Dec 9 relics) on the other side: a monster this side Normal or Special Summons face-up while
  // they control 2 face-up Beasts (Territory) or 1 (Apex Predator) loses 500 / 800 ATK/DEF (relics_dec9b.territory). Only the
  // ATK forecast takes it: a Set monster is not summoned face-up, so its DEF stays (CPU sees the new relics, Dec 12).
  function summonedLoss(side) {
    const other = 1 - side,
      beasts = q(other, L.MZONE).filter(x => face(x) && statRace(x) === 'Beast').length;
    return (
      (relic(other, 'territory') && beasts >= 2 ? 500 : 0) + (relic(other, 'apex_predator') && beasts >= 1 ? 800 : 0)
    );
  }
  // Monsters a Tribute Summon from hand sends to the GY before it lands; Gigantes banishes one from the GY as its cost.
  // How many monsters a Tribute Summon of `c` from the hand sends to the Graveyard first (0, 1 or 2; -1 for Gigantes, which banishes instead).
  function tributesToGrave(c) {
    if (c.location !== L.HAND) return 0;
    if (name(c) === 'Gigantes') return -1;
    const level = lvl(c);
    return level >= 7 ? 2 : level >= 5 ? 1 : 0;
  }
  // The forecast monster's own continuous ATK/DEF effects, counted as it will be once summoned from hand
  // (it is then one of your monsters and no longer in your hand). Random ones (Maximum Six) stay unforecast.
  // ATK/DEF a monster gains from its own continuous effect once on the field (counted by hand, Graveyard, Type), for forecasts only.
  function selfStat(c, stat) {
    if (c.location === L.MZONE) return 0;
    const cardName = name(c),
      mine = [...own.filter(x => face(x) && !same(x, c)), c],
      handAfter = hand.filter(x => !same(x, c)).length,
      graveMonsters = grave.filter(x => data(x).type & TYPE_MONSTER),
      graveCount = graveMonsters.length + tributesToGrave(c),
      fire = [...own, ...enemy].filter(x => face(x) && hasAttribute(x, 'FIRE'));
    if (stat === 'attack')
      switch (cardName) {
        case 'Mudora':
          return 200 * graveMonsters.filter(x => race(x) === 'Fairy').length;
        case 'Lava Battleguard':
        case 'Swamp Battleguard':
          return 500 * mine.filter(x => name(x) === BATTLEGUARD_PARTNER[cardName]).length;
        case 'Amazoness Tiger':
          return 400 * mine.filter(x => setMatch(x, SET_AMAZONESS)).length;
        case 'Amazoness Paladin':
          return 100 * mine.filter(x => setMatch(x, SET_AMAZONESS)).length;
        case 'Chaos Necromancer':
          return 300 * graveCount;
        case 'Shadow Ghoul':
          return 100 * graveCount;
        case 'Dark Magician Girl':
          return (
            300 *
            [0, 1]
              .flatMap(side => q(side, L.GRAVE))
              .filter(x => ['Dark Magician', 'Magician of Black Chaos'].includes(name(x))).length
          );
        case 'Muka Muka':
          return 300 * handAfter;
        case 'Blade Knight':
          return handAfter <= 1 ? 400 : 0;
        case 'Breaker the Magical Warrior':
          return 300; // Its Spell Counter is placed when it is Normal Summoned.
        case 'Gyaku-Gire Panda':
          return 500 * enemy.length;
        case 'Ultimate Baseball Kid':
          return 1000 * fire.length;
        case 'Element Valkyrie':
          return fire.length ? 500 : 0;
      }
    if (stat === 'defense' && cardName === 'Muka Muka') return 300 * handAfter;
    return 0;
  }
  // Face-up Field Spells, as the card scripts apply them; only positive bonuses are amplified.
  // flag Dec 11 (556a5b17): activating Field Spell c replaces the face-up one(s). Wasteland replaced the CPU's own Gaia Power:
  // its Giant Soldier of Stone fell from 1800 to 1500 ATK and its forced attack (Barbarian's Rage) then lost. True when c is a
  // stat Field Spell and the swap leaves our face-up monsters (their current position's stat) worse off against theirs.
  function fieldSwapLoses(c) {
    if (!STAT_FIELDS.has(name(c))) return false;
    const replaced = [...back, ...theirBack].filter(
      x => face(x) && !x.is_disabled && data(x).type & TYPE_FIELD && !same(x, c)
    );
    if (!replaced.length) return false;
    const side = (list, fields) =>
        list
          .filter(face)
          .reduce(
            (sum, x) => sum + fieldSpellBonus(x, x.position & POS_FACEUP_ATTACK ? 'attack' : 'defense', fields),
            0
          ),
      swing = fields => side(own, fields) - side(enemy, fields);
    return swing([{ ...c, controller: p }]) < swing(replaced);
  }
  // fields: the Field Spells to count (default: the face-up ones); a list of one prices a single Field Spell (flag Dec 11).
  // Field Spell boosts as the card scripts apply them: +200/-200 per Type, +500 ATK / -400 DEF per Attribute, plus a few special cases. Relic amplification and the Almighty relic are applied at the end.
  function fieldSpellBonus(c, stat, fields = null) {
    const races = {
      'Yami': [['Fiend', 'Spellcaster'], ['Fairy']],
      'Mountain': [['Dragon', 'Winged Beast', 'Thunder'], []],
      'Forest': [['Insect', 'Beast', 'Plant', 'Beast-Warrior'], []],
      'Umi': [
        ['Aqua', 'Fish', 'Sea Serpent', 'Thunder'],
        ['Machine', 'Pyro']
      ],
      'Wasteland': [['Dinosaur', 'Zombie', 'Rock'], []],
      'Sogen': [['Warrior', 'Beast-Warrior'], []]
    };
    const attributes = {
      'Luminous Spark': 'LIGHT',
      'Mystic Plasma Zone': 'DARK',
      'Rising Air Current': 'WIND',
      'Molten Destruction': 'FIRE',
      'Umiiruka': 'WATER',
      'Gaia Power': 'EARTH'
    };
    const future = fieldAttributes(c, p);
    let total = 0;
    for (const field of fields ||
      [...back, ...theirBack].filter(x => face(x) && !x.is_disabled && data(x).type & TYPE_FIELD)) {
      const fieldName = name(field),
        boostedRaces = races[fieldName];
      let bonus = boostedRaces
        ? boostedRaces[0].includes(race(c))
          ? 200
          : boostedRaces[1].includes(race(c))
            ? -200
            : 0
        : 0;
      if (fieldName === 'A Legendary Ocean' && future.has('WATER')) bonus += 200;
      if (fieldName === 'Necrovalley' && setMatch(c, SET_GRAVEKEEPERS)) bonus += 500;
      // Discord 2026-12-03 (mrharp9, Eriko): the forecast left out The Seal of Orichalcos (+500 ATK, its controller's
      // monsters only) and Jurassic World (Dinosaurs +300 ATK/DEF).
      if (fieldName === 'The Seal of Orichalcos' && stat === 'attack' && field.controller === p) bonus += 500;
      if (fieldName === 'Jurassic World' && race(c) === 'Dinosaur') bonus += 300;
      if (attributes[fieldName] && future.has(attributes[fieldName])) bonus += stat === 'attack' ? 500 : -400;
      if (bonus > 0) bonus *= 1 + relics(field.controller).filter(relicKey => relicKey === 'field_amplifier').length;
      total += relic(p, 'almighty') ? Math.max(0, bonus) : bonus;
    }
    return total;
  }
  // A hoisted declaration: forecasts can run while the context is still being built.
  // Name Changer's archetype counts for its owner's monsters everywhere, as the core's EFFECT_ADD_SETCODE does (flag Dec 7,
  // a9b1a82b74: Necrovalley Throne's 800 was missing from the forecast and chips of monsters renamed "Gravekeeper's").
  // True when monster `c` belongs to archetype (setcode) `set`, including archetypes added by Name Changer. Used throughout instead of reading setcodes directly.
  function setMatch(c, set) {
    return (
      (data(c).setcodes || []).some(x => (x & 0xfff) === (set & 0xfff) && (x & set & 0xf000) === (set & 0xf000)) ||
      (!!(data(c).type & TYPE_MONSTER) &&
        (e.aiModifiers?.nameChanges?.[c.controller ?? c.owner ?? p] || []).some(
          x => (Number(x) & 0xfff) === (set & 0xfff) && (Number(x) & set & 0xf000) === (set & 0xf000)
        ))
    );
  }
  // A set monster is flipped face-up before damage, so its controller's stat relics and Field
  // Spells, which skip face-down cards, apply again. A card never seen face-up stays anonymous.
  // flag Dec 7 (02dc080dda, 13dbdf01f3): the player's public DEF relics (Gaia Plate, +1500) lifted every unseen Set monster's
  // guess above our attackers, so the CPU never attacked a Set monster again (49 turns in one duel). Developer's call (Dec 7):
  // the CPU has no information on the player's face-down monsters, so no DEF figure (base guess or relic-lifted) decides a
  // probe. Public facts only: our attacker's own ATK, our LP, and that the monster was never seen face-up. An attack into a
  // Set monster never costs the attacker in battle (it is in Defense Position), only the bounce, which our LP must absorb
  // whatever it hides: a 1500+ ATK attacker probes while we hold 4000+ LP. A Tribute Set (a public action) is left alone.
  // True when attacking Set monster `target` with `attacker` is a reasonable probe (see the developer's call above).
  function probeAttack(attacker, target) {
    if (
      !attacker ||
      !target ||
      target.location !== L.MZONE ||
      (target.controller ?? 1 - p) === p ||
      face(target) ||
      e.knownFieldCard?.(p, target) ||
      e.player !== p ||
      battleLocked
    )
      return false;
    if (e.tributeSets?.has?.(e.fieldKnowledge?.key?.(target))) return false;
    return (
      atk(attacker) >= 1500 && e.lp[p] >= 4000 && attackAllowed(attacker, false) && !attackBackfires(attacker, target)
    );
  }
  // Guess of a face-down monster's DEF: its printed DEF when we remember the card, else a default of 900, plus relics and Field Spells that apply once it is flipped.
  function hiddenDefense(c) {
    const code = e.knownFieldCard?.(p, c) || 0,
      card = code
        ? { ...c, code, position: POS_FACEUP_DEFENSE }
        : { controller: c.controller, location: c.location, sequence: c.sequence, code, position: POS_FACEUP_DEFENSE };
    // Mirror Stats and Sword and Shield swap original ATK and DEF, so a known card flips up with its printed ATK as DEF (flag 6a504a5098, 2026-11-07).
    const printedDef =
      code && (swapOriginalStats(c.controller ?? 1 - p) ? e.data[code]?.attack : e.data[code]?.defense);
    const base = code ? (printedDef >= 0 ? printedDef : 900) : (e.unknownDefense?.(c) ?? 900);
    return Math.max(
      0,
      base + relicDefense(card, c.controller ?? 1 - p) + (code ? fieldSpellBonus(card, 'defense') : 0)
    );
  }
  // The DEF half of the stat relics in passives.py and approved_relic_effects.py.
  // Type checks read statRace (flag Dec 7, b368f1b389): DNA Rewrite made Mechanicalchaser a Spellcaster and the core gave it
  // Immortal Dark Magic's 600 ATK, but the hand forecast and the bonus chips read the printed Machine Type.
  // DEF part of the stat relics (data comes from e.aiModifiers.statRelics[side]; each entry has effect, amount, filter, parameters). Mirrors the relic scripts so the CPU's numbers match the engine's.
  function relicDefense(c, side, only = null) {
    const field = q(side, L.MZONE).filter(x => !same(x, c));
    field.push({ ...c, controller: side, ...(c.location === L.MZONE ? {} : { position: POS_FACEUP_ATTACK }) });
    const hasType = mask => !!(data(c).type & mask),
      attributes = fieldAttributes(c, side),
      level = lvl(c);
    return (only ? [only] : e.aiModifiers?.statRelics?.[side] || []).reduce((sum, statRelic) => {
      const amount = statRelic.amount || 0,
        match =
          !statRelic.filter ||
          statRelic.filter === statRace(c) ||
          statRelic.filter?.split('/').includes(statRace(c)) ||
          (statRace(c) === 'Beast-Warrior' && ['Warrior', 'Beast'].includes(statRelic.filter)) ||
          attributes.has(String(statRelic.filter).toUpperCase());
      let value = 0;
      switch (statRelic.effect) {
        case 'def':
          value = amount;
          break;
        case 'both':
          value = match ? amount : 0;
          break;
        case 'approved_brittle_armor':
          value = 900;
          break;
        case 'approved_cracked_sword':
          value = -1000;
          break;
        case 'approved_iron_silence':
          value = 600;
          break;
        case 'approved_ritual_vestment':
          value = hasType(TYPE_RITUAL) ? 300 : 0;
          break;
        case 'approved_fusion_insignia':
          value = hasType(TYPE_FUSION) ? 300 : 0;
          break;
        case 'approved_trap_weaver':
          value = hasType(TYPE_TRAPMONSTER) ? 400 : 0;
          break;
        case 'approved_twin_banner':
          value =
            field.length === 2 && field.some(x => !same(x, c) && face(x) && statRace(x) !== statRace(c)) ? 200 : 0;
          break;
        case 'approved_commoners_chain':
          value = hasType(TYPE_NORMAL) ? 300 : hasType(TYPE_EFFECT) ? -200 : 0;
          break;
        case 'approved_nocturnal_guard':
          value = e.player !== side ? 600 : 0;
          break;
        case 'approved_golden_grave':
          value = -400;
          break;
        // Anime Rule #3 (2026-11-12): -1000 ATK/DEF unless that side controls a face-up Field Spell.
        case 'approved_anime_rule_3':
          value = q(side, L.SZONE).some(x => x.sequence === 5 && face(x)) ? 0 : -1000;
          break;
        case 'approved_grave_lantern':
          value = Math.min(
            800,
            100 * (q(side, L.GRAVE).filter(x => data(x).type & TYPE_MONSTER).length + tributesToGrave(c))
          );
          break;
        case 'approved_jesters_coin':
          value = side === 0 ? 300 * (e.jesterCall || 0) : 0;
          break;
        case 'variant_chitin_carapace':
        case 'fused_insect_swarm':
          value = statRace(c) === 'Insect' ? 800 : 0;
          break;
        // Rex Raptor's Cold Blood (2026-12-08): Reptiles +300 ATK/DEF while either player has a face-up Field Spell.
        case 'variant_cold_blood':
          value =
            statRace(c) === 'Reptile' &&
            [0, 1].some(side => q(side, L.SZONE).some(x => x && x.sequence === 5 && face(x)))
              ? 300
              : 0;
          break;
        case 'fused_necrovalley_throne':
          value = setMatch(c, SET_GRAVEKEEPERS) ? 800 : 0;
          break;
        case 'fused_gaia_plate':
          value = 1500;
          break;
        case 'fused_commoners_crown':
          value = hasType(TYPE_NORMAL) ? 1000 : 0;
          break;
        // relics_dec9.py (2026-12-09).
        case 'fused_inferno_crown':
          value = hasAttribute(c, 'FIRE') ? 400 : 0;
          break;
        case 'fused_maelstrom':
          value = hasAttribute(c, 'WATER') ? 400 : 0;
          break;
        case 'fused_gaias_bulwark':
          value = hasAttribute(c, 'EARTH') ? 400 : 0;
          break;
        case 'fused_wildfire':
          value = hasAttribute(c, 'FIRE') ? 200 : 0;
          break;
        case 'fused_my_pride_and_soul':
          value = statRace(c) === 'Dragon' ? 800 : 0;
          break;
        case 'fused_mass_grave':
          value = Math.min(
            1500,
            100 * (q(side, L.GRAVE).filter(x => data(x).type & TYPE_MONSTER).length + tributesToGrave(c))
          );
          break;
        // Nov 29 fused relics (relic_fusions.nov29).
        case 'fused_living_monolith':
          value = statRace(c) === 'Rock' ? 600 : 0;
          break;
        case 'fused_rallying_banner':
          value = level === 4 ? 500 : 0;
          break;
        case 'fused_labyrinth_bastion':
          value = 600;
          break;
        case 'fused_duelist_kingdom_rules':
          value = q(side, L.SZONE).some(x => x.sequence === 5 && face(x))
            ? Math.floor((Math.max(0, data(c).defense || 0) * 3) / 10)
            : 0;
          break;
        case 'variant_village_banner':
          value = lvl(c) === 4 ? 200 : 0;
          break;
        case 'eclipse':
          value = ['LIGHT', 'DARK'].every(attribute =>
            q(side, L.GRAVE).some(x => data(x).type & TYPE_MONSTER && face(x) && hasAttribute(x, attribute))
          )
            ? amount
            : 0;
          break;
        case 'kindred_bond':
          value = amount * field.filter(x => !same(x, c) && face(x) && statRace(x) === statRace(c)).length;
          break;
      }
      return sum + (relic(side, 'almighty') ? Math.max(0, value) : value);
    }, 0);
  }
  // Equipped cards of a printed type (0x400 Union, 0x1 any monster) attached to a monster on the field.
  // Rod of Silence - Kay'est negates and destroys every other Spell effect that targets the monster it equips (flag e52ead1d,
  // 2026-11-25: Brain Control paid 800 LP on that monster and was negated).
  // Silent Swordsman LV3 negates the opponent's Spell effects that target it: Brain Control, Change of Heart and the rest
  // are wasted on it (flag 09a979b6, 2026-11-29: two Brain Controls went on one). Equip Spells such as Snatch Steal still
  // equip and work through that negation, as in EDOPro (user, 2026-11-29), so they are not warded.
  // Text of cards that negate Spells targeting them.
  const spellNegatingText =
    /negate (?:the effects of )?(?:your opponent's |your opponent’s )?spell(?: card)?s?(?: card)? effects? that targets? (?:only )?this (?:face-up )?card/i;
  // True when a Spell that targets monster `c` would be negated (Rod of Silence - Kay'est on it, or its own text).
  function spellWarded(c) {
    return (
      c?.location === L.MZONE &&
      ([0, 1].some(side =>
        q(side, L.SZONE).some(
          x =>
            x &&
            face(x) &&
            !x.is_disabled &&
            name(x) === "Rod of Silence - Kay'est" &&
            same(x.equipCard || x.equip_card, c)
        )
      ) ||
        (c.controller !== p && face(c) && enabled(c) && spellNegatingText.test(e.cards.get(c.code)?.desc || '')))
    );
  }
  // How many Equip/Union cards of the given type bits are attached to `c`.
  function equippedCount(c, type) {
    return c.location === L.MZONE
      ? [0, 1]
          .flatMap(side => q(side, L.SZONE))
          .filter(x => x && same(x.equipCard || x.equip_card, c) && data(x).type & type).length
      : 0;
  }
  // ATK part of the stat relics, mirroring relicDefense (and the same data in e.aiModifiers.statRelics[side]).
  function relicAttack(c, side, only = null) {
    const field = q(side, L.MZONE).filter(x => !same(x, c));
    field.push({ ...c, controller: side, ...(c.location === L.MZONE ? {} : { position: POS_FACEUP_ATTACK }) });
    const monsters = loc => q(side, loc).filter(x => data(x).type & TYPE_MONSTER && face(x)),
      hasType = mask => !!(data(c).type & mask),
      level = lvl(c);
    // A forecast for a card still in hand counts the hand it leaves behind.
    const handAfter = q(side, L.HAND).filter(x => !same(x, c)).length;
    const attributes = fieldAttributes(c, side);
    return (only ? [only] : e.aiModifiers?.statRelics?.[side] || []).reduce((sum, statRelic) => {
      const amount = statRelic.amount || 0,
        kind = statRelic.effect || 'atk',
        match =
          !statRelic.filter ||
          statRelic.filter === statRace(c) ||
          statRelic.filter?.split('/').includes(statRace(c)) ||
          (statRace(c) === 'Beast-Warrior' && ['Warrior', 'Beast'].includes(statRelic.filter)) ||
          attributes.has(String(statRelic.filter).toUpperCase());
      let value = 0;
      switch (kind) {
        case 'atk':
        case 'both':
          value = match ? amount : 0;
          if (kind === 'atk' && statRelic.parameters?.dark_magician && name(c).includes('Dark Magician'))
            value += Number(statRelic.parameters.dark_magician) || 0;
          break;
        case 'small':
          value = level <= 3 ? amount : 0;
          break;
        case 'normal':
          value = hasType(TYPE_NORMAL) ? amount : 0;
          break;
        case 'tribute':
          value = level >= 5 ? amount : 0;
          break;
        case 'empty_hand':
          value = handAfter === 0 ? amount : 0;
          break;
        case 'solo':
          value = field.length === 1 ? amount : 0;
          break;
        case 'archetype_atk': {
          const set = Number(statRelic.filter),
            member = x => setMatch(x, set) || (set === SET_DARK_SCORPION && name(x) === 'Don Zaloog');
          value = member(c)
            ? amount *
              ([...field, ...q(1 - side, L.MZONE)].filter(x => face(x) && member(x)).length +
                (set === SET_DARK_SCORPION
                  ? q(side, L.GRAVE).filter(x => data(x).type & TYPE_MONSTER && member(x)).length
                  : 0))
            : 0;
          break;
        }
        case 'diversity':
          value = Math.min(statRelic.parameters?.cap ?? 500, new Set(field.filter(face).map(race)).size * amount);
          break;
        case 'normal_grave':
          value = Math.min(
            statRelic.parameters?.cap ?? 600,
            monsters(L.GRAVE).filter(x => data(x).type & TYPE_NORMAL).length * amount
          );
          break;
        case 'eclipse':
          value = ['LIGHT', 'DARK'].every(attribute => monsters(L.GRAVE).some(x => hasAttribute(x, attribute)))
            ? amount
            : 0;
          break;
        case 'dial':
          value = e.player === side ? amount : 0;
          break;
        case 'underdog':
          value =
            e.lp[side] < e.lp[1 - side] && field.length < q(1 - side, L.MZONE).filter(x => !same(x, c)).length
              ? amount
              : 0;
          break;
        case 'backrow_atk':
          value = [0, 1].flatMap(side => q(side, L.SZONE)).filter(face).length * amount;
          break;
        case 'banished_atk':
          value = [0, 1].flatMap(side => q(side, L.REMOVED)).filter(x => data(x).type & TYPE_MONSTER).length * amount;
          break;
        case 'approved_blood_crown':
          value = 500;
          break;
        case 'approved_brittle_armor':
          value = -300;
          break;
        case 'approved_cracked_sword':
          value = 300;
          break;
        case 'approved_zombies_bargain':
          value = 800;
          break;
        case 'approved_warriors_vow':
          value = 200;
          break;
        case 'approved_iron_silence':
          value = 600;
          break;
        case 'approved_ritual_vestment':
          value = hasType(TYPE_RITUAL) ? 300 : 0;
          break;
        case 'approved_fusion_insignia':
          value = hasType(TYPE_FUSION) ? 300 : 0;
          break;
        case 'approved_trap_weaver':
          value = hasType(TYPE_TRAPMONSTER) ? 400 : 0;
          break;
        case 'approved_reckless_spear':
          value = -700;
          break;
        case 'approved_twin_banner':
          value = field.length === 2 && field.some(x => face(x) && statRace(x) !== statRace(c)) ? 200 : 0;
          break;
        case 'approved_ashen_nursery':
          value = level <= 3 ? 700 : level >= 5 ? -700 : 0;
          break;
        case 'approved_giants_oath':
          value = level >= 5 ? 800 : level <= 4 ? -300 : 0;
          break;
        case 'approved_commoners_chain':
          value = hasType(TYPE_NORMAL) ? 300 : hasType(TYPE_EFFECT) ? -200 : 0;
          break;
        case 'approved_ritual_scar':
          value = 100 * (e.aiModifiers?.ritualScar || 0) - 300;
          break;
        case 'approved_fusion_fever':
          value = hasType(TYPE_FUSION) ? 1000 : 0;
          break;
        case 'approved_empty_hand_pact':
          value = handAfter === 0 ? 1000 : 0;
          break;
        case 'approved_solitary_tyrant':
          value = field.length === 1 ? 600 : -400;
          break;
        case 'approved_crowded_crypt':
          value = Math.min(
            750,
            75 * (q(side, L.GRAVE).filter(x => data(x).type & TYPE_MONSTER).length + tributesToGrave(c))
          );
          break;
        case 'approved_nocturnal_guard':
          value = e.player === side ? -300 : 0;
          break;
        case 'approved_anime_rule_3':
          value = q(side, L.SZONE).some(x => x.sequence === 5 && face(x)) ? 0 : -1000;
          break;
        case 'approved_jesters_coin':
          value = side === 0 ? 300 * (e.jesterCall || 0) : 0;
          break;
        case 'variant_swordsman_oath':
          value = setMatch(c, SET_LV) ? 400 : 0;
          break;
        // Fused relics (relic_fusions.py).
        case 'fused_chaos_orb':
          value = hasAttribute(c, 'LIGHT') || hasAttribute(c, 'DARK') ? 400 : 0;
          break;
        // The user's relic picks of 2026-12-09 (relics_dec9.py): permanent bonuses only (Dark Ruler's Court's +300s grow in the duel).
        case 'fused_dark_rulers_court':
          value = statRace(c) === 'Fiend' ? 600 : 0;
          break;
        case 'fused_banner_of_the_vanguard':
          value = ['Warrior', 'Beast-Warrior'].includes(statRace(c)) ? 500 : 0;
          break;
        case 'fused_inferno_crown':
          value = hasAttribute(c, 'FIRE') ? 400 : 0;
          break;
        case 'fused_maelstrom':
          value = hasAttribute(c, 'WATER') ? 400 : 0;
          break;
        case 'fused_cyclone_crown':
          value = hasAttribute(c, 'WIND') ? 400 : 0;
          break;
        case 'fused_gaias_bulwark':
          value = hasAttribute(c, 'EARTH') ? 400 : 0;
          break;
        case 'fused_wildfire':
          value = (statRace(c) === 'Pyro' ? 600 : 0) + (hasAttribute(c, 'FIRE') ? 200 : 0);
          break;
        // relics_dec9b.py (2026-12-09): Apex Predator's +500; the rest change only in the duel (Summons, battles, LP changes).
        case 'fused_apex_predator':
          value = ['Beast', 'Beast-Warrior'].includes(statRace(c)) ? 500 : 0;
          break;
        case 'fused_four_elements':
          value =
            200 *
            ['EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK', 'DIVINE'].filter(attribute =>
              field.some(x => face(x) && hasAttribute(x, attribute))
            ).length;
          break;
        case 'fused_harpie_nest':
          value = setMatch(c, SET_HARPIE) ? 800 : 0;
          break;
        case 'fused_amazoness_village':
          value = setMatch(c, SET_AMAZONESS) ? 800 : 0;
          break;
        case 'fused_zaloog_hideout':
          value = setMatch(c, SET_DARK_SCORPION) || c.code === DON_ZALOOG ? 800 : 0;
          break;
        // Unionize and Union Buster count what is equipped to the monster now (a monster in hand has nothing equipped).
        case 'union_equip_atk':
          value = amount * equippedCount(c, TYPE_UNION);
          break;
        case 'fused_union_buster':
          value = 400 * equippedCount(c, TYPE_MONSTER);
          break;
        case 'fused_necrovalley_throne':
          value = setMatch(c, SET_GRAVEKEEPERS) ? 800 : 0;
          break;
        case 'fused_masterwork_blade':
          value = 800;
          break;
        case 'fused_giant_killers_cradle':
          value = level <= 3 ? 1000 : 0;
          break;
        case 'fused_titans_covenant':
          value = level >= 5 ? 1200 : 0;
          break;
        case 'fused_commoners_crown':
          value = hasType(TYPE_NORMAL) ? 1000 : 0;
          break;
        case 'fused_undying_legion':
          value = statRace(c) === 'Zombie' ? 1200 : 0;
          break;
        case 'fused_grand_ritual_altar':
          value = 200 * (e.aiModifiers?.ritualScar || 0);
          break;
        case 'fused_tyrants_throne':
          value = field.length === 1 ? 1200 : 0;
          break;
        case 'fused_immortal_dark_magic':
          value = statRace(c) === 'Spellcaster' ? 600 : 0;
          break;
        case 'fused_my_pride_and_soul':
          value = statRace(c) === 'Dragon' ? 800 : 0;
          break;
        // Level Up Chain: LV monsters +500 ATK (Discord, Nameless, 2026-11-22: Horus LV4's forecast left it out).
        case 'fused_level_up_chain':
          value = setMatch(c, SET_LV) ? 500 : 0;
          break;
        case 'fused_toon_kingdom':
          value = hasType(TYPE_TOON) ? 500 : 0;
          break;
        // Missing from the hand forecast until 2026-11-25 (Discord, Kingstersam and CITYDRIVER: Insect Swarm's +800).
        case 'fused_insect_swarm':
          value = statRace(c) === 'Insect' ? 800 : 0;
          break;
        case 'fused_eternal_garden':
          value = statRace(c) === 'Plant' ? 800 : 0;
          break;
        // Rex Raptor's relics (2026-12-08): Pack of Tyrants (Dinosaurs +600), Perfect Adaptation (Reptiles +600), Cold Blood.
        case 'fused_pack_of_tyrants':
          value = statRace(c) === 'Dinosaur' ? 600 : 0;
          break;
        case 'fused_perfect_adaptation':
          value = statRace(c) === 'Reptile' ? 600 : 0;
          break;
        case 'variant_cold_blood':
          value =
            statRace(c) === 'Reptile' &&
            [0, 1].some(side => q(side, L.SZONE).some(x => x && x.sequence === 5 && face(x)))
              ? 300
              : 0;
          break;
        case 'fused_spirit_sanctuary':
          value = hasType(TYPE_SPIRIT) ? 500 : 0;
          break;
        case 'fused_gadget_gadget':
          value = setMatch(c, SET_GADGET) ? 500 : 0;
          break;
        // Each face-up Archfiend you control (this one included once it is summoned) adds 400 to every Archfiend.
        case 'fused_terrorking_magnus':
          value = setMatch(c, SET_ARCHFIEND)
            ? 400 * field.filter(x => face(x) && setMatch(x, SET_ARCHFIEND)).length
            : 0;
          break;
        case 'fused_spell_counter_engine':
          value =
            200 *
            [...q(side, L.MZONE), ...q(side, L.SZONE)].reduce(
              (sum, x) => sum + (Number(x.counters?.[1] ?? x.counters?.['1']) || 0),
              0
            );
          break;
        // Every monster becomes the chosen Type and Attribute, so each face-up monster on both fields counts (itself included).
        // Dimensional Sovereign (Dec 9 relic): 100 for each banished card, both players' (its engine script counts both).
        case 'fused_dimensional_sovereign':
          value = 100 * (q(0, L.REMOVED).length + q(1, L.REMOVED).length);
          break;
        case 'fused_unstable_dna':
          value = 100 * (field.filter(face).length + q(1 - side, L.MZONE).filter(face).length);
          break;
        // Genetic Override: 300 for each monster in both Monster Zones, face-down ones too.
        case 'fused_genetic_override':
          value = 300 * (field.length + q(1 - side, L.MZONE).length);
          break;
        case 'fused_mass_grave':
          value = Math.min(
            1500,
            100 * (q(side, L.GRAVE).filter(x => data(x).type & TYPE_MONSTER).length + tributesToGrave(c))
          );
          break;
        // Nov 29 fused relics (relic_fusions.nov29). Storm Conduit counts every other face-up Thunder on both fields.
        case 'fused_machine_kings_coating':
          value = statRace(c) === 'Machine' ? 600 : 0;
          break;
        case 'fused_living_monolith':
          value = statRace(c) === 'Rock' ? 600 : 0;
          break;
        case 'fused_storm_conduit':
          value =
            statRace(c) === 'Thunder'
              ? 600 +
                300 *
                  [...field, ...q(1 - side, L.MZONE)].filter(x => !same(x, c) && face(x) && statRace(x) === 'Thunder')
                    .length
              : 0;
          break;
        case 'fused_rallying_banner':
          value = (level === 4 ? 500 : 0) + (e.lp[side] < e.lp[1 - side] ? 700 : 0);
          break;
        case 'fused_duelist_kingdom_rules':
          value = q(side, L.SZONE).some(x => x.sequence === 5 && face(x))
            ? Math.floor((Math.max(0, data(c).attack || 0) * 3) / 10)
            : 0;
          break;
        case 'fused_ocean_dominion':
          value = ['Aqua', 'Fish', 'Sea Serpent'].includes(statRace(c)) ? 600 : 0;
          break;
        case 'variant_village_banner':
          value = level === 4 ? 200 : 0;
          break;
        case 'variant_counterweight':
          value =
            100 *
            [...q(side, L.MZONE), ...q(side, L.SZONE)].reduce(
              (sum, x) => sum + (Number(x.counters?.[1] ?? x.counters?.['1']) || 0),
              0
            );
          break;
        case 'overcharge':
          value =
            statRace(c) === 'Thunder'
              ? amount * field.filter(x => !same(x, c) && face(x) && statRace(x) === 'Thunder').length
              : 0;
          break;
        case 'kindred_bond':
          value = amount * field.filter(x => !same(x, c) && face(x) && statRace(x) === statRace(c)).length;
          break;
        case 'terrorking_atk':
          value =
            c.code === Number(statRelic.filter)
              ? amount *
                [...field, ...q(1 - side, L.MZONE)].filter(x => !same(x, c) && face(x) && setMatch(x, SET_ARCHFIEND))
                  .length
              : 0;
          break;
      }
      return sum + (relic(side, 'almighty') ? Math.max(0, value) : value);
    }, 0);
  }
  // ATK monster `c` would have under `side`'s control: swaps the stat relic and opponent-bonus parts between sides (for control-stealing plans).
  function controlledAttack(c, side = p) {
    return Math.max(
      0,
      atk(c) -
        relicAttack(c, c.controller ?? 1 - p) +
        relicAttack(c, side) -
        (c.controller === 1 ? e.aiModifiers?.enemyAttack || 0 : 0) +
        (side === 1 ? e.aiModifiers?.enemyAttack || 0 : 0)
    );
  }
  // True when Spirit Reaper `c` can attack directly this turn (empty enemy field, Battle Phase ahead, no lock).
  function reaperDirectReady(c) {
    const live = own.find(x => same(x, c)) || c;
    return (
      e.player === p &&
      (e.phase === PHASE_MAIN1 || e.phase === PHASE_BATTLE_START) &&
      (prompt?.to_bp === true || e.turn > 1) &&
      prompt?.to_bp !== false &&
      !enemy.length &&
      !battleLocked &&
      !live?.attack_disabled &&
      !(live?.attack_count > 0) &&
      !attackBlocked(live, p, true) &&
      !theirBack.some(x => !face(x))
    );
  }
  // Spirit Reaper with relic-boosted ATK can win a battle this turn: stay in Attack Position when it beats a visible
  // monster and Attack Position costs no more LP through their next turn. A 2200 ATK Reaper went to Defense in front of
  // a 0/0 Exodia piece under its own Swords of Revealing Light (behaviour flag 2026-11-21).
  function reaperBattleReady(c) {
    const live = own.find(x => same(x, c)) || c;
    if (!(
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      prompt?.to_bp === true &&
      !openingTurn &&
      !battleLocked &&
      !live?.attack_disabled &&
      !(live?.attack_count > 0) &&
      !attackBlocked(live, p) &&
      attackAllowed(live, false)
    ))
      return false;
    const target = enemy.some(
      defender =>
        face(defender) &&
        !attackLocked(defender) &&
        combatPower(live, defender) > power(defender) &&
        attackScore(live, defender, {
          dmg: battleDamage(defender.position & POS_FACEUP_ATTACK ? combatPower(live, defender) - power(defender) : 0)
        }) > VETO_LINE
    );
    return target && incomingDamage(live, true) <= incomingDamage(live, false);
  }
  // The three Ojama monsters that Ojama Delta Hurricane!! needs.
  const ojamaParts = ['Ojama Green', 'Ojama Yellow', 'Ojama Black'];
  // True when Summoning this Ojama completes the set for Ojama Delta Hurricane!! in hand.
  function ojamaComboSummon(c) {
    const cardName = name(c);
    return (
      effectsEnabled(p) &&
      ojamaParts.includes(cardName) &&
      !own.some(x => name(x) === cardName) &&
      own.length < 5 &&
      hand.some(x => name(x) === 'Ojama Delta Hurricane!!') &&
      ojamaParts.filter(part => part !== cardName).every(part => own.some(x => name(x) === part))
    );
  }
  // Milus Radiant gives every EARTH monster 500 ATK, theirs too, and only face-up: Summon it (a Set one shows nothing)
  // when the 500 lets one of our face-up EARTH attackers beat a monster it could not (their EARTH Attack Position
  // monsters gain it too), or two of them attack an empty field (Animal March review, 2026-11-29: Set 12 of 20; summoned
  // over a Maji-Gire Panda only to over-power Giant Rat, it lost a 2-for-1 attack).
  function milusLift() {
    if (!effectsEnabled(p) || openingTurn || e.player !== p || e.phase !== PHASE_MAIN1 || battleLocked) return false;
    const attackers = own.filter(
      x =>
        face(x) &&
        x.position & POS_FACEUP_ATTACK &&
        !x.attack_disabled &&
        !(x.attack_count > 0) &&
        hasAttribute(x, 'EARTH') &&
        !attackBlocked(x, p)
    );
    if (!enemy.length) return attackers.length >= 2;
    return attackers.some(attacker =>
      enemy.some(defender => {
        if (!known(defender)) return false;
        const after =
          power(defender) +
          (face(defender) && defender.position & POS_FACEUP_ATTACK && hasAttribute(defender, 'EARTH') ? 500 : 0);
        return atk(attacker) <= power(defender) && atk(attacker) + 500 > after;
      })
    );
  }
  // Fish Force deck review, 2026-11-30b (Nazz): Star Boy gives every face-up WATER monster 500 ATK (theirs too) and takes 400 from
  // FIRE ones, only while face-up. As milusLift: Summon it when the 500 lets one of our face-up WATER attackers beat a monster it
  // could not, or two of them attack an empty field (it was Set 4 of 8 times, a Set one shows nothing).
  function starBoyLift() {
    if (!effectsEnabled(p) || openingTurn || e.player !== p || e.phase !== PHASE_MAIN1 || battleLocked) return false;
    const attackers = own.filter(
      x =>
        face(x) &&
        x.position & POS_FACEUP_ATTACK &&
        !x.attack_disabled &&
        !(x.attack_count > 0) &&
        hasAttribute(x, 'WATER') &&
        !attackBlocked(x, p)
    );
    if (!enemy.length) return attackers.length >= 2;
    return attackers.some(attacker =>
      enemy.some(defender => {
        if (!known(defender)) return false;
        const attackPosition = face(defender) && defender.position & POS_FACEUP_ATTACK,
          after =
            power(defender) +
            (attackPosition && hasAttribute(defender, 'WATER') ? 500 : 0) -
            (attackPosition && hasAttribute(defender, 'FIRE') ? 400 : 0);
        return atk(attacker) <= power(defender) && atk(attacker) + 500 > after;
      })
    );
  }
  // True when monster `c` should be Set face-down instead of Summoned face-up. The chain of checks goes from special cases (the
  // listed cards, flip monsters, summon-for-attack, safer position) to general rules (defence beats attack, Flip effects).
  function preferSet(c) {
    const cardName = name(c);
    if (wanghuDestroys(c)) return true;
    // Cats deck review, 2026-12-08 (Xaddgx): Hand of Nephthys is played face-up to use its effect at once (duel.js
    // keptInHand keeps it in hand otherwise), and Cat's Ear Tribe only works face-up (a Set one has 100 DEF).
    if (['Hand of Nephthys', "Cat's Ear Tribe"].includes(cardName) && effectsEnabled(p)) return false;
    if (sleepFlips && !(data(c).type & TYPE_FLIP)) return false;
    if (cardName === 'Rescue Cat' && effectsEnabled(p) && rescueCatReady()) return false;
    if (cardName === 'Milus Radiant' && milusLift()) return false;
    if (cardName === 'Star Boy' && starBoyLift()) return false;
    if (cardName === 'Fire Princess' && firePrincessSafe()) return false;
    // Face-up it cannot be attacked (The Legendary Fisherman under Umi): Summon it rather than Set it (Discord 2026-11-25).
    if (!(data(c).type & TYPE_FLIP) && attackLocked({ ...c, position: POS_FACEUP_ATTACK }, true)) return false;
    if (directLethalSummon(c)) return false;
    // flag Dec 9 (f8e38adac7): Dandylion's 300 ATK in Attack Position only hands them battle damage (and a 300 direct attack is
    // no reason); Set, it still leaves two Fluff Tokens when destroyed and is the same Tribute.
    if (cardName === 'Dandylion' && effectsEnabled(p)) return true;
    // Slate Warrior's 1900 ATK is worth attacking with now: summon it when it can attack this turn, instead of
    // Setting it for a flip it may never get (player report, 2026-11-04). Against an empty field it is Set unless
    // it can attack directly this turn (Main Phase 1, Battle Phase ahead, direct attacks allowed).
    if (
      cardName === 'Slate Warrior' &&
      e.phase === PHASE_MAIN1 &&
      prompt?.to_bp === true &&
      !openingTurn &&
      !battleLocked &&
      !attackBlocked(c, p, true) &&
      (enemy.length ? enemy.some(x => face(x) && projectedAttack(c) > power(x)) : attackAllowed(c, true))
    )
      return false;
    if (cardName === 'Viser Des' && effectsEnabled(p)) return false;
    if (cardName === 'Tribe-Infecting Virus' && effectsEnabled(p) && virusSweep(c)) return false;
    if (cardName === 'Orca Mega-Fortress of Darkness' && effectsEnabled(p) && orcaReady(c)) return false;
    if (cardName === 'Kaibaman' && hand.some(x => name(x) === 'Blue-Eyes White Dragon')) return false;
    // Creator of Chaos deck review, 2026-12-08: face-up, to Tribute itself for The Creator in hand.
    if (cardName === 'The Creator Incarnate' && effectsEnabled(p) && hand.some(x => name(x) === 'The Creator'))
      return false;
    if (ojamaComboSummon(c)) return false;
    if (clearedLane(c) && !(data(c).type & TYPE_FLIP) && !['Spirit Reaper', 'Dancing Fairy'].includes(cardName))
      return false;
    if (swordsWomanShield(c)) return false;
    const safe = saferPosition(c);
    if (safe !== null) return !safe;

    if (data(c).type & TYPE_SPIRIT && e.turn <= 2) return true;
    if (cardName === 'Dark Jeroid' && effectsEnabled(p)) {
      if (!enemy.some(face)) return true;
      if (summonUtility(c)) return false;
    }
    if ((openingTurn || prompt?.to_bp === false) && projectedDefense(c) > projectedAttack(c)) return true;
    if (projectedDefense(c) > projectedAttack(c) && enemy.some(x => face(x) && atk(x) > projectedAttack(c)))
      return true;
    if (e.phase >= PHASE_MAIN2 && projectedDefense(c) > projectedAttack(c)) return true;
    if (!effectsEnabled(p)) return false;
    if (cardName === 'Spirit Reaper') return !reaperDirectReady(c);
    if (cardName === 'Dancing Fairy')
      return openingTurn || prompt?.to_bp === false || attackBlocked(c, p, true) || projectedAttack(c) <= threat;
    if (
      data(c).type & TYPE_SPIRIT &&
      !back.some(x => enabled(x) && name(x) === 'Spiritual Energy Settle Machine') &&
      (e.turn === 1 || prompt?.to_bp === false || battleLocked)
    )
      return true;
    return (
      !!(data(c).type & TYPE_FLIP) ||
      [
        'Guardian Sphinx',
        'Swarm of Scarabs',
        'Swarm of Locusts',
        'Blast Sphere',
        'Kiseitai',
        'Nimble Momonga',
        'Newdoria',
        'Greenkappa',
        'Hane-Hane',
        'Needle Worm',
        'Cyber Jar',
        '4-Starred Ladybug of Doom',
        'Slate Warrior',
        'Sangan',
        'Witch of the Black Forest'
      ].includes(cardName)
    );
  }
  // Magical Scientist's Fusion targets: monsters of theirs worth removing with Thousand-Eyes Restrict.
  function scientistRemovalTargets() {
    return enemy.filter(
      c =>
        face(c) &&
        !c.is_immune &&
        !reservedForRemoval(c) &&
        !/cannot be targeted by (?:card|monster) effects|unaffected by (?:other )?monster effects/i.test(
          e.cards.get(c.code)?.desc || ''
        ) &&
        (effectThreat(c) >= 1000 ||
          resilient(c) ||
          (power(c) >= 1800 && power(c) >= Math.max(0, ...own.filter(x => face(x) && !attackBlocked(x, p)).map(atk))))
    );
  }
  // The monsters a Level 5-6 Fusion from Magical Scientist would run over: their monsters our ready attackers cannot
  // beat, each attacker paired with one monster. Only TER was ever chosen, so the Scientist sat on the field in 59 of
  // 100 duels with 2000-2100 ATK Fusions in the Extra Deck (World Championship deck trace, 2026-11-22).
  function scientistBeaterTargets(fusion) {
    // 1000 LP a Fusion: only from 4000 LP, and only for a face-up monster worth it. Two Fusions spent on Mystic Tomato and a
    // third on a Set Sinister Serpent at 2700 LP lost won duels (same-seed A/B, 2026-11-22).
    if (
      !(data(fusion).type & TYPE_FUSION) ||
      lvl(fusion) > 6 ||
      name(fusion) === 'Thousand-Eyes Restrict' ||
      e.lp[p] < 4000 ||
      e.player !== p ||
      e.phase !== PHASE_MAIN1 ||
      openingTurn ||
      prompt?.to_bp === false ||
      battleLocked ||
      own.length >= 5
    )
      return [];
    const body = { ...fusion, controller: p, location: L.HAND },
      hit = projectedAttack(body);
    if (attackBlocked(body, p, true)) return [];
    const ready = remainingAttackers()
        .map(atk)
        .sort((a, b) => a - b),
      left = [];
    for (const target of [...enemy].sort((a, b) => targetValue(b) - targetValue(a))) {
      if (
        !face(target) ||
        target.is_immune ||
        resilient(target, body) ||
        battleFloaters.has(name(target)) ||
        (Math.max(0, atk(target)) < 1700 && effectThreat(target) < 1000)
      )
        continue;
      const index = ready.findIndex(attack => attack > power(target));
      if (index >= 0) {
        ready.splice(index, 1);
        continue;
      }
      if (hit > power(target)) left.push(target);
    }
    return left;
  }
  // Scientist into Creature Swap: a Fusion handed over goes back to our Extra Deck at the End Phase, so we keep their
  // monster for 1000 LP. They pick what they give, so every monster they have must be worth taking (2026-11-22).
  function scientistSwapReady() {
    if (
      spellNegated ||
      controlLocked(1 - p) ||
      !has(hand, 'Creature Swap') ||
      e.player !== p ||
      e.phase !== PHASE_MAIN1 ||
      !enemy.length ||
      own.some(x => e.returnsAtEnd?.(x))
    )
      return false;
    return Math.min(...enemy.map(x => (face(x) && !x.is_immune ? atk(x) : 0))) >= 1200;
  }
  // Necross: the Contract with Exodia to Set before Card Destruction, when the rest of the hand is pieces and a zone stays
  // free for Card Destruction itself. Returns an index into `sets` (the prompt's spell_sets), or -1.
  // Necross: a piece Set as a blocker shields the LP and reaches the Graveyard when it is destroyed. Only when nothing
  // else is Set this turn; the piece missing from the Graveyard with the most DEF (Exodia the Forbidden One first).
  // Four pieces and Necross sat in a hand on an empty field for four turns, 6800 to 1200 LP (deck trace, 2026-11-23).
  function necrossPieceSet(sets) {
    // Limiting it to an empty-ish field facing an attacker that destroys it lost wins (428 vs 439 of 1100, 2026-11-23).
    if (!necross || e.player !== p || own.length >= 5) return -1;
    const options = (sets || [])
      .map((c, index) => ({ c, i: index }))
      .filter(x => exodiaPieces.has(x.c.code) && !piecesInGrave.has(x.c.code));
    return options.sort((a, b) => def(b.c) - def(a.c))[0]?.i ?? -1;
  }
  function necrossSetFirst(sets) {
    if (!necross || spellNegated || e.player !== p || !hand.some(x => name(x) === 'Card Destruction')) return -1;
    const rest = hand.filter(x => name(x) !== 'Card Destruction' && x.code !== CONTRACT);
    if (
      !rest.length ||
      !rest.every(x => exodiaPieces.has(x.code)) ||
      back.filter(x => x.sequence < 5).length + 2 > (e.aiModifiers?.spellTrapZones ?? 5)
    )
      return -1;
    return (sets || []).findIndex(x => x.code === CONTRACT);
  }
  // Score of an Extra Deck Fusion for Magical Scientist (-1000000 = never): highest wins.
  function scientistFusionScore(c) {
    if (!(data(c).type & TYPE_FUSION) || lvl(c) > 6 || !effectsEnabled(p)) return -1000000;
    if (name(c) !== 'Thousand-Eyes Restrict') {
      // Run over the best monster left, the strongest Fusion first, Ryu Senshi on a tie when a Set card could be a Normal Trap.
      const hits = scientistBeaterTargets(c);
      if (hits.length)
        return (
          5000 +
          Math.max(...hits.map(targetValue)) +
          projectedAttack({ ...c, controller: p, location: L.HAND }) / 10 +
          (name(c) === 'Ryu Senshi' && e.lp[p] > 3000 && theirBack.some(x => !face(x)) ? 20 : 0)
        );
      // For Creature Swap the weakest Fusion: it is theirs for the rest of our turn.
      return scientistSwapReady() ? 3000 - Math.max(0, atk(c)) : -1000000;
    }
    if (back.filter(x => x.sequence < 5).length >= 5) return -1000000;
    if (
      [...back, ...theirBack].some(x => enabled(x) && name(x) === 'Skill Drain') ||
      own.some(x => enabled(x) && name(x) === 'Thousand-Eyes Restrict')
    )
      return -1000000;
    const targets = scientistRemovalTargets();
    return targets.length ? 10000 + Math.max(...targets.map(targetValue)) : -1000000;
  }
  // True when Magical Scientist's effect is worth using now (LP above 2500, a zone free, a Fusion with a positive score).
  function scientistUseful() {
    return e.lp[p] > 2500 && own.length < 5 && q(p, L.EXTRA).some(c => scientistFusionScore(c) > 0);
  }
  // True when Block Attack (switches a monster to Defense) on `target` lets one of our attackers beat it.
  function blockAttackUseful(target) {
    if (!face(target) || !(target.position & POS_FACEUP_ATTACK)) return false;
    const defense = def(target);
    return own.some(
      attacker =>
        face(attacker) &&
        attacker.position & POS_FACEUP_ATTACK &&
        !attackBlocked(attacker, p) &&
        atk(attacker) > defense &&
        atk(attacker) <= atk(target)
    );
  }
  // The battle damage we take if this attack goes through; defender is null for a direct attack.
  // Muka Muka and friends lose ATK with every card that leaves the hand: with an attack to make, set cards afterwards.
  // True when a monster that loses ATK with every card leaving the hand (Muka Muka, Slifer) still has an attack to make, so hand cards are kept until the Battle Phase.
  function holdHandForBattle() {
    return remainingAttackers().some(
      attacker =>
        enabled(attacker) &&
        ['Muka Muka', 'Enraged Muka Muka', 'Slifer the Sky Dragon'].includes(name(attacker)) &&
        attackAllowed(attacker, !enemy.length) &&
        (!enemy.length || enemy.some(defender => atk(attacker) > power(defender)))
    );
  }
  // What the attack in progress costs us when `c` is that attacker: its damage and the monster of ours it destroys. A
  // removal target score without it let a 2400 Slate Warrior's attack through: Compulsory Evacuation Device bounced a
  // fresh Bistro Butcher instead (Paul McGregor deck review, 2026-11-28).
  function attackStake(c) {
    if (e.player === p || !e.attackCard || !same(c, e.attackCard) || !face(c)) return 0;
    const defender = e.attackTarget && own.find(x => same(x, e.attackTarget)),
      hit = combatPower(c, defender);
    // flag Dec 9 (22943d4df5): the attacked monster has left the field or is already destroyed by that battle (a flipped
    // Man-Eater Bug resolves after damage calculation, STATUS_BATTLE_DESTROYED): the battle is over and this attack deals
    // nothing more, so it is no reason to destroy the attacker.
    if (e.attackTarget && (!defender || battleDestroyed(defender))) return 0;
    const lost =
      !!defender &&
      !resilient(defender, c) &&
      (defender.position & POS_FACEUP_ATTACK ? hit >= atk(defender) : hit > def(defender));
    return (e.battleProtected?.[p] ? 0 : attackDamageToUs(c, defender)) + (lost ? targetValue(defender) : 0);
  }
  // Battle damage we take if `attacker` attacks `defender` (null = direct attack).
  function attackDamageToUs(attacker, defender) {
    const attack = atk(attacker);
    return !defender
      ? battleDamage(attack, 1 - p)
      : defender.position & POS_FACEUP_ATTACK
        ? battleDamage(Math.max(0, attack - atk(defender)), 1 - p)
        : pierce(attacker, 1 - p)
          ? battleDamage(Math.max(0, attack - def(defender)), 1 - p)
          : 0;
  }
  // Enemy Controller on the opponent's turn: stop the attack in progress if it costs us something.
  function controllerStopValue(c) {
    const attacker = enemy.find(x => same(x, e.attackCard));
    if (
      !attacker ||
      !face(attacker) ||
      !(attacker.position & POS_FACEUP_ATTACK) ||
      e.battleProtected?.[p] ||
      reservedForRemoval(attacker) ||
      !removalAffects(c, attacker, name(c), { destroy: false, targeting: true })
    )
      return -1;
    // Already answered: another position change would switch the attacker back.
    if (
      (e.activeChain || []).some(
        link =>
          !link.inactive &&
          link.player === p &&
          (attackStops.has(e.name(link.code)) ||
            ['Enemy Controller', 'Book of Moon', 'Kunai with Chain'].includes(e.name(link.code)))
      )
    )
      return -1;
    // A trap that destroys this attacker answers it for good: keep the position change. Enemy Controller went first and
    // Sakuretsu Armor was chained on top, wasting it (flag dae92092, 2026-11-10).
    if (
      (prompt?.selects || []).some(
        x =>
          !same(x, c) &&
          ['Sakuretsu Armor', 'Mirror Force'].includes(name(x)) &&
          removalAffects(x, attacker, name(x), { destroy: true, targeting: name(x) === 'Sakuretsu Armor' }) &&
          activation(x, true) >= 0
      )
    )
      return -1;
    const defender = e.attackTarget && own.find(x => same(x, e.attackTarget)),
      damage = attackDamageToUs(attacker, defender);
    if (damage >= e.lp[p]) return 160;
    // Keep the card for a bigger attack still to come.
    if (enemy.some(x => !same(x, attacker) && remainingBattleDamage(x) > 0 && atk(x) >= atk(attacker) + 500)) return -1;
    if (destroyedWhenTargeted(attacker)) return 100;
    const replaces =
      /(?:destroyed by battle|sent from the field to the (?:GY|Graveyard))[^.]*(?:Special Summon|add \d)/i.test(
        e.cards.get(defender?.code)?.desc || ''
      );
    // A set Flip monster gets its effect from the attack; a weak monster is not worth the card.
    const saves =
      !!defender &&
      atk(attacker) > (defender.position & POS_FACEUP_ATTACK ? atk(defender) : def(defender)) &&
      !resilient(defender, attacker) &&
      !replaces &&
      !(!face(defender) && data(defender).type & TYPE_FLIP) &&
      Math.max(atk(defender), def(defender), face(defender) ? targetValue(defender) : 0) >= 1000;
    return saves ? 110 : damage >= Math.min(1000, Math.ceil(e.lp[p] * 0.25)) ? 90 : -1;
  }
  // Spirit Reaper's own rule: any card effect that targets it destroys it.
  function destroyedWhenTargeted(c) {
    return enabled(c) && ['Spirit Reaper', 'Reaper on the Nightmare'].includes(name(c));
  }
  // The attacks still open to us this turn: each blocker is taken by the weakest attacker that beats it, and the rest
  // go direct once the way is clear. flip: a monster seen in its other position; gone: monsters removed first;
  // extra: the ATK of an attacker we would add.
  function attackOutlook({ flip = null, gone = [], extra = [] } = {}) {
    const blockers = enemy
      .filter(blocker => !gone.some(x => same(x, blocker)))
      .map(blocker =>
        same(blocker, flip)
          ? { ...blocker, position: blocker.position & POS_FACEUP_ATTACK ? POS_FACEUP_DEFENSE : POS_FACEUP_ATTACK }
          : blocker
      )
      .sort((a, b) => power(b) - power(a));
    const strikers = [
      ...remainingAttackers()
        .filter(attacker => !gone.some(x => same(x, attacker)) && attackAllowed(attacker, !blockers.length))
        .map(atk),
      ...extra
    ].sort((a, b) => a - b);
    let damage = 0,
      kills = 0,
      trades = 0,
      clear = true;
    for (const blocker of blockers) {
      const index = strikers.findIndex(attack => clears(attack, blocker));
      if (index < 0 || resilient(blocker) || (face(blocker) && battleHazards.has(name(blocker)))) {
        clear = false;
        continue;
      }
      if (blocker.position & POS_FACEUP_ATTACK) damage += battleDamage(strikers[index] - power(blocker));
      // An equal-ATK trade clears the way but costs our attacker too (Enemy Controller test 3c2684350b).
      if (strikers[index] === power(blocker)) trades++;
      kills++;
      strikers.splice(index, 1);
    }
    if (clear) damage += strikers.reduce((sum, x) => sum + battleDamage(x), 0);
    return { damage, value: damage + kills * 1000 - trades * 1000 };
  }
  // Enemy Controller on our turn, or null. The position change must win, open a battle we could not win, or add real
  // damage. The Tribute mode (1 is the position change, 2 the Tribute) must win or gain far more than the Tribute, and
  // never spends our only monster otherwise. Only attackers already on the field count, since a summon may end up set;
  // a Normal Summon that does as well holds the card back. Main Phase 1 decides at the idle prompt. e.controllerChoice
  // keeps the result for the activation's own prompts: leaving the hand can change the board (Muka Muka).
  function controllerPlan(c, chain) {
    if (
      e.player !== p ||
      ![PHASE_MAIN1, PHASE_BATTLE_START, PHASE_BATTLE_STEP].includes(e.phase) ||
      (e.phase === PHASE_MAIN1 && chain) ||
      e.attackCard ||
      e.inDamageStep ||
      e.activeChain?.length
    )
      return null;
    const base = attackOutlook(),
      summon = attackOutlook({ extra: freeSummon() }),
      theirLp = e.lp[1 - p],
      plans = [];
    if (summon.damage >= theirLp) return null;
    const tribute = [...own].sort((a, b) => expendable(a) - tributeAdj(a) - expendable(b) + tributeAdj(b))[0];
    const consider = (mode, target, outlook, cost, needed) => {
      const lethal = outlook.damage >= theirLp,
        gain = outlook.value - base.value - cost;
      if ((lethal || gain >= needed) && outlook.value > summon.value)
        plans.push({ mode, target, lethal, gain, score: lethal ? 125 : 85 });
    };
    for (const monster of enemy.filter(face)) {
      if (!removalAffects(c, monster, 'Enemy Controller', { destroy: false, targeting: true })) continue;
      if (destroyedWhenTargeted(monster)) {
        const outlook = attackOutlook({ gone: [monster] });
        consider(1, monster, { ...outlook, value: outlook.value + 1000 }, 0, 800);
        continue;
      }
      if (!activeLocks.some(lock => name(lock) === 'Level Limit - Area B' && blockedBy(monster, 1 - p, lock)))
        consider(1, monster, attackOutlook({ flip: monster }), 0, 800);
      if (
        e.phase !== PHASE_MAIN1 ||
        !tribute ||
        !controlTarget(monster) ||
        temporaryControlValue(monster, 'Enemy Controller') < 0
      )
        continue;
      const stolen = { ...monster, controller: p, position: POS_FACEUP_ATTACK },
        outlook = attackOutlook({
          gone: [monster, tribute],
          extra:
            monster.position & POS_FACEUP_ATTACK && attackAllowed(stolen, false) && !attackBlocked(stolen, p, true)
              ? [controlledAttack(monster)]
              : []
        });
      consider(
        2,
        monster,
        outlook,
        Math.max(expendable(tribute), targetValue(tribute)) + 2000,
        own.length > 1 ? 0 : Infinity
      );
    }
    return plans.sort((a, b) => b.lethal - a.lethal || (a.lethal ? a.mode - b.mode : b.gain - a.gain))[0] || null;
  }
  // True when their Set monster is a Cyber Jar we remember and one of our attackers beats it: battle comes before any Summon.
  function battleBeforeSummon() {
    if (e.phase !== PHASE_MAIN1 || prompt?.to_bp !== true || battleLocked || !effectsEnabled(1 - p)) return false;
    return enemy.some(
      monster =>
        !face(monster) &&
        e.knownFieldCard?.(p, monster) &&
        e.name(e.knownFieldCard(p, monster)) === 'Cyber Jar' &&
        own.some(
          attacker =>
            face(attacker) &&
            attacker.position & POS_FACEUP_ATTACK &&
            !attackBlocked(attacker, p) &&
            atk(attacker) > power(monster) &&
            attackScore(attacker, monster, { dmg: 0 }) > VETO_LINE
        )
    );
  }
  // True when Manju, Sonic Bird or Senju could fetch a Ritual Spell/Monster that pairs with a Ritual Monster/Spell in our hand.
  function ritualSearcherUseful(cardName) {
    if (!['Manju of the Ten Thousand Hands', 'Sonic Bird', 'Senju of the Thousand Hands'].includes(cardName))
      return false;
    return q(p, L.DECK).some(target => {
      const isSpell = !!(data(target).type & TYPE_SPELL) && !!(data(target).type & TYPE_RITUAL),
        isMonster = !!(data(target).type & TYPE_MONSTER) && !!(data(target).type & TYPE_RITUAL);
      if (
        (!isSpell && !isMonster) ||
        hand.some(x => x.code === target.code) ||
        (cardName === 'Sonic Bird' && !isSpell) ||
        (cardName === 'Senju of the Thousand Hands' && !isMonster)
      )
        return false;
      return hand.some(partner =>
        isSpell
          ? !!(data(partner).type & TYPE_MONSTER) &&
            !!(data(partner).type & TYPE_RITUAL) &&
            matchesRitual(target, partner)
          : !!(data(partner).type & TYPE_SPELL) &&
            !!(data(partner).type & TYPE_RITUAL) &&
            matchesRitual(partner, target)
      );
    });
  }
  // A Monarch's "when Tribute Summoned" effect is worth the summon when it has something to hit (flag c9299a1c2a, 2026-11-07).
  function monarchHasTarget(monarchName) {
    if (monarchName === 'Zaborg the Thunder Monarch') return enemy.length > 0;
    if (monarchName === 'Mobius the Frost Monarch') return theirBack.some(x => !effectShielded(x));
    if (monarchName === 'Caius the Shadow Monarch') return [...enemy, ...theirBack].length > 0;
    if (monarchName === 'Granmarg the Rock Monarch') return [...enemy, ...theirBack].some(x => !face(x));
    if (monarchName === 'Thestalos the Firestorm Monarch') return q(1 - p, L.HAND).length > 0;
    return false;
  }
  // Amazoness Swords Woman hands the opponent the battle damage of her battles.
  function swordsWoman(c) {
    return !!c && name(c) === 'Amazoness Swords Woman' && !c.is_disabled && effectsEnabled(p);
  }
  // Against a visible attacker that none of our summons can match, she is the monster to show: their attack hurts them.
  // On turn 2 against a piercing 2800 ATK Gearfried the CPU summoned an 1800 ATK Amazoness Paladin and took 1000 instead
  // (behaviour flag 2026-11-19).
  function swordsWomanShield(c) {
    if (!swordsWoman(c) || c.location !== L.HAND) return false;
    const strongest = Math.max(
      0,
      ...enemy.filter(x => face(x) && x.position & POS_FACEUP_ATTACK && !attackBlocked(x, 1 - p, true)).map(atk)
    );
    return strongest > projectedAttack(c) && !(prompt?.summons || []).some(x => projectedAttack(x) >= strongest);
  }
  // Chaos Sorcerer and Black Luster Soldier banish a monster even when they cannot attack: with our Thousand-Eyes
  // Restrict out (or their Swords of Revealing Light) they stayed in hand 28 times in 50 duels beside a face-up Relinquished
  // across (Relinquished deck review, 2026-11-30). Only from the hand, only when attacking is what stops them.
  function chaosBanishReady(c) {
    const cardName = name(c);
    if (c.location !== L.HAND || !effectsEnabled(p) || !attackBlocked(c, p, true)) return false;
    if (cardName === 'Chaos Sorcerer')
      return enemy.some(
        x =>
          face(x) &&
          !reservedForRemoval(x) &&
          removalAffects(c, x, cardName, { destroy: false, targeting: true }) &&
          targetValue(x) >= 1000
      );
    if (cardName === 'Black Luster Soldier - Envoy of the Beginning')
      return enemy.some(
        x => !reservedForRemoval(x) && removalAffects(c, x, cardName, { destroy: false, targeting: true })
      );
    return false;
  }
  // Soul Hunter deck review, 2026-12-08 (Xaddgx: "prioritize a summon and/or set of The Dark - Hex-Sealed Fusion and Invader
  // ... if it has Crush Card Virus"): with our Set Crush Card Virus and no Tribute for it on the field, a DARK monster with 1000
  // or less ATK (no Flip monster) is summoned for it while a 1500+ ATK monster of theirs is up.
  function virusFodderSummon(c) {
    if (
      !c ||
      c.location !== L.HAND ||
      !(data(c).type & TYPE_MONSTER) ||
      data(c).type & TYPE_FLIP ||
      lvl(c) > 4 ||
      !hasAttribute(c, 'DARK') ||
      (data(c).attack ?? 0) > 1000 ||
      own.length >= 5
    )
      return false;
    const fodder = x =>
      hasAttribute(x, 'DARK') && (data(x).attack ?? 0) <= 1000 && !(!face(x) && data(x).type & TYPE_FLIP);
    return (
      back.some(x => !face(x) && name(x) === 'Crush Card Virus') &&
      !own.some(fodder) &&
      enemy.some(x => face(x) && atk(x) >= 1500) &&
      ![...back, ...theirBack].some(x => face(x) && name(x) === 'Mask of Restrict')
    );
  }
  // Summons a monster for its own effect rather than as an attacker (Gigaplant, Vampiric Orchis, Lava Golem, Sphinxes, Monarchs ...): true = worth Summoning now.
  function summonUtility(c) {
    if (replayRule('efficient_sacrifice') && name(c) === 'Dark Dust Spirit') return summonScore(c) > 0;
    if (exodiaPieces.has(c.code)) return false;
    if (virusFodderSummon(c)) return true;
    const cardName = name(c);
    // Dandylion deck review, 2026-12-08: a field Gigaplant's Gemini Summon, Vampiric Orchis with Des Dendle in hand.
    if (cardName === 'Gigaplant' && c.location === L.MZONE)
      return effectsEnabled(p) && own.length < 5 && gigaplantPick();
    if (
      cardName === 'Vampiric Orchis' &&
      c.location === L.HAND &&
      effectsEnabled(p) &&
      has(hand, 'Des Dendle') &&
      own.length < 4
    )
      return true;
    // Lava Golem deck review, 2026-11-30: from the hand Lava Golem goes to their field, its use the trade (deck trace
    // game 11: a Witch was Set instead).
    if (cardName === 'Lava Golem' && c.location === L.HAND) return !!lavaGolemTrade();
    // Daedalus deck review, 2026-11-30: Fenrir and Aqua Spirit (daedalusFodder).
    if (daedalusFodder(c)) return true;
    if (raiderSummon(c)) return true;
    if (egyptianGods.has(cardName)) return true;
    // Gradius' Option is a free body from the hand that copies our face-up Gradius: only 1 of 57 chances was taken
    // (Nazz's Vagabond deck review, 2026-11-29).
    if (cardName === "Gradius' Option") return own.some(x => face(x) && name(x) === 'Gradius');
    // Andro Sphinx and Sphinx Teleia come from the hand for 500 LP while a Pyramid of Light is face-up: a 3000/2500 or
    // 2500/3000 body even on the turn it cannot attack. A Teleia stayed in hand beside an empty enemy field (Anubis deck
    // review, 2026-11-30).
    if (
      (cardName === 'Andro Sphinx' || cardName === 'Sphinx Teleia') &&
      c.location === L.HAND &&
      own.length < 5 &&
      e.lp[p] > 1000 &&
      [...back, ...theirBack].some(x => face(x) && !x.is_disabled && name(x) === 'Pyramid of Light')
    )
      return true;
    // Heavy Mech Support Platform is summoned to equip itself to a face-up Machine of ours (+500 ATK/DEF, and it is
    // destroyed instead): it was Set as a 500/500 wall 40 times and equipped once (same review).
    if (
      cardName === 'Heavy Mech Support Platform' &&
      c.location === L.HAND &&
      effectsEnabled(p) &&
      own.some(
        x =>
          face(x) &&
          race(x) === 'Machine' &&
          name(x) !== cardName &&
          name(x) !== "Gradius' Option" &&
          atk(x) >= 900 &&
          !back.some(backCard => name(backCard) === cardName && same(backCard.equipCard || backCard.equip_card, x))
      )
    )
      return true;
    // Ishizu's free Special Summon: always take it (user, 2026-11-04).
    if (cardName === 'Soul of Purity and Light') return true;
    // Gigantes and The Rock Spirit come from the hand for a Graveyard EARTH monster: a free blocker on an empty field
    // against their attackers; only attackers were Special Summoned, so Gigantes stayed in hand under a 2700 + 1900
    // attack (deck trace, 2026-11-17).
    if (
      (cardName === 'Gigantes' || cardName === 'The Rock Spirit') &&
      c.location === L.HAND &&
      !own.length &&
      enemy.some(x => face(x) && x.position & POS_FACEUP_ATTACK && atk(x) > 0)
    )
      return true;
    if (deck.contactFusionUseful(c)) return true;
    if (!effectsEnabled(p)) return false;
    // Dark Magician of Chaos returns a Spell from our GY at the End Phase only if it was summoned: it was Tribute Set 9
    // times in 50 duels (Main Phase 2, Swords of Revealing Light up), paying two monsters for a 2600 DEF wall and no
    // Spell (Relinquished deck review, 2026-11-30).
    if (cardName === 'Dark Magician of Chaos' && q(p, L.GRAVE).some(x => data(x).type & TYPE_SPELL)) return true;
    if (chaosBanishReady(c)) return true;
    if (ojamaComboSummon(c)) return true;
    if (swordsWomanShield(c)) return true;
    // Toon Mermaid comes from the hand for free beside Toon World and attacks directly from next turn while they have no
    // Toon. With only 1400 ATK it never passed the attacker check and sat in hand on empty fields, a Toon Summoned Skull
    // and a Blue-Eyes Toon Dragon waiting for a Tribute beside it (deck trace, 2026-11-17).
    if (
      cardName === 'Toon Mermaid' &&
      c.location === L.HAND &&
      toonWorld &&
      own.length < 5 &&
      !attackBlocked(c, p, true) &&
      !enemy.some(x => face(x) && data(x).type & TYPE_TOON)
    )
      return true;
    if (ritualSearcherUseful(cardName)) return true;
    if (exodiaPlan && handSearch.has(cardName) && q(p, L.DECK).some(missingPiece)) return true;
    if (monarchHasTarget(cardName)) return true;
    return (
      (cardName === 'Star Boy' && starBoyLift()) ||
      (cardName === 'Rescue Cat' && rescueCatReady()) ||
      (cardName === 'Magical Scientist' && scientistUseful()) ||
      (cardName === 'Kaibaman' && hand.some(x => name(x) === 'Blue-Eyes White Dragon')) ||
      (cardName === 'The Creator Incarnate' && hand.some(x => name(x) === 'The Creator')) ||
      (cardName === 'The Agent of Force - Mars' && projectedAttack(c) >= 1400) ||
      (cardName === 'Command Knight' && [...own, ...hand].some(x => !same(x, c) && race(x) === 'Warrior')) ||
      (cardName === 'Mokey Mokey' && has([...hand, ...back], 'Mokey Mokey Smackdown')) ||
      (cardName === 'Viser Des' &&
        enemy.length &&
        e.lp[p] >
          Math.max(
            0,
            ...enemy.filter(x => face(x) && x.position & POS_FACEUP_ATTACK).map(x => atk(x) - projectedAttack(c))
          )) ||
      (cardName === 'Relinquished' && enemy.some(face)) ||
      (cardName === 'Cyber-Stein' && e.lp[p] > 6000 && q(p, L.EXTRA).some(fusion => atk(fusion) >= 3000)) ||
      (cardName === 'The Winged Dragon of Ra' && summonScore(c) >= 0) ||
      (cardName === 'Megarock Dragon' && projectedAttack(c) >= 1400 && own.length < 5) ||
      (cardName === 'Breaker the Magical Warrior' && theirBack.length > 0) ||
      (cardName === 'Tribe-Infecting Virus' && virusSweep(c)) ||
      (cardName === 'Orca Mega-Fortress of Darkness' && orcaReady(c)) ||
      (cardName === 'Dark Jeroid' &&
        enemy.some(
          x =>
            face(x) &&
            atk(x) > 0 &&
            ((!openingTurn &&
              prompt?.to_bp !== false &&
              !battleLocked &&
              x.position & POS_FACEUP_ATTACK &&
              atk(x) - 800 <
                Math.max(
                  projectedAttack(c),
                  ...own
                    .filter(
                      attacker => face(attacker) && attacker.position & POS_FACEUP_ATTACK && !attackBlocked(attacker, p)
                    )
                    .map(atk)
                )) ||
              own.some(monster => face(monster) && atk(x) > power(monster) && atk(x) - 800 <= power(monster)))
        )) ||
      (cardName === 'Exiled Force' && enemy.some(x => targetValue(x) >= 2400)) ||
      // flag Dec 9 (6ec9fe4d4c): under Reversed Remedy their burn heals the opponent and Cure Mermaid's LP gain hurts us
      (!remedy &&
        (['Fire Princess', 'Bowganian'].includes(cardName) || (cardName === 'Cure Mermaid' && firePrincess))) ||
      // flag Dec 9 (c03e8aa02e): Cat's Ear Tribe face-up in Attack Position trades with any attacker (its original ATK
      // becomes 200); Set, its 100 DEF just loses. Not while a monster of theirs has ATK above its original ATK (boosts
      // stay).
      (cardName === "Cat's Ear Tribe" &&
        c.location === L.HAND &&
        own.length < 5 &&
        !enemy.some(x => face(x) && atk(x) > (data(x).attack || 0))) ||
      (cardName === 'Inaba White Rabbit' &&
        e.turn > 1 &&
        prompt?.to_bp === true &&
        !battleLocked &&
        !attackBlocked(c, p, true))
    );
  }
  // King Tiger Wanghu destroys each monster with 1400 or less ATK that is Normal or Special Summoned, ours too (Discord
  // 2026-11-24: Sinister Serpent was Normal Summoned into their Wanghu and destroyed). Such a monster is Set instead,
  // unless its own summon or leaving the field still pays (Sangan, Witch of the Black Forest).
  function wanghuDestroys(c) {
    if (
      !c ||
      c.location === L.MZONE ||
      !(data(c).type & TYPE_MONSTER) ||
      ![...own, ...enemy].some(x => enabled(x) && name(x) === 'King Tiger Wanghu')
    )
      return false;
    if (projectedAttack(c, { equips: false }) > 1400) return false;
    return !/sent from the field to the (?:GY|Graveyard)|(?:When|If) this card is (?:Normal |Special )?Summoned/i.test(
      e.cards.get(c.code)?.desc || ''
    );
  }
  // Score for Summoning `c` for a reason beyond its stats: -1 = do not, 0 = no special reason, higher = take it first (egyptian gods 1000000, Rescue Cat, Kaibaman and the other combo summons).
  function summonScore(c) {
    if (exodiaPieces.has(c.code)) return -1;
    if (wanghuDestroys(c)) return -1;

    if (replayRule('restricted_attackers')) {
      if (name(c) === 'Cave Dragon' && !own.some(x => face(x) && race(x) === 'Dragon')) return -1;
      if (name(c) === 'The Unfriendly Amazon' && own.filter(x => !same(x, c) && atk(x) < 1000).length === 0) return -1;
    }
    if (replayRule('efficient_sacrifice') && name(c) === 'Dark Dust Spirit')
      return enemy.filter(face).reduce((sum, x) => sum + targetValue(x), 0) >
        own.filter(face).reduce((sum, x) => sum + targetValue(x), 0) + 700
        ? 110
        : -1;
    if (data(c).type & TYPE_SPIRIT && e.turn <= 2) return -1; // early spirits set instead of summoning
    const cardName = name(c);
    if (egyptianGods.has(cardName)) return 1000000;
    if (virusFodderSummon(c)) return 130;
    if (!effectsEnabled(p)) return 0;
    // Dandylion deck review (Xaddgx, 2026-12-08): Gigaplant on the field Normal Summoned again gains its effect, a Plant or
    // Insect from hand or GY every turn; it was offered 70 times and never taken. Vampiric Orchis brings Des Dendle.
    if (cardName === 'Gigaplant' && c.location === L.MZONE) return own.length < 5 && gigaplantPick() ? 150 : -1;
    if (cardName === 'Vampiric Orchis' && has(hand, 'Des Dendle') && own.length < 4) return 110;
    if (swordsWomanShield(c)) return 40;
    if (cardName === 'Rescue Cat') return rescueCatReady() ? 180 : -1;
    // Hand of Nephthys beside a monster of ours it can Tribute brings Sacred Phoenix of Nephthys at once (Cats deck review, 2026-12-08).
    if (cardName === 'Hand of Nephthys')
      return own.length >= 1 &&
        own.length < 5 &&
        own.some(x => name(x) !== 'Sacred Phoenix of Nephthys' && (!face(x) || targetValue(x) < 2000)) &&
        [...hand, ...q(p, L.DECK)].some(x => name(x) === 'Sacred Phoenix of Nephthys')
        ? 150
        : -1;
    if (cardName === 'Milus Radiant' && milusLift()) return 120;
    if (cardName === 'Star Boy' && starBoyLift()) return 120;
    // Zaborg's Tribute Summon effect must destroy a monster on the field: with none of theirs it destroyed itself after
    // taking the only other monster as Tribute (behaviour flag 2026-11-20).
    if (cardName === 'Zaborg the Thunder Monarch' && !enemy.length) return -1;
    // Caius must target a card on the field: with none of theirs it banished itself or our Set Trap (4 of 48 summons; Xaddgx's
    // note, D.D. Warrior Lady deck review 2026-12-08). At 1000 LP or less they lose to it banishing itself (a DARK monster).
    if (cardName === 'Caius the Shadow Monarch' && ![...enemy, ...theirBack].length)
      return e.lp[1 - p] <= 1000 && burnDamage(1000) >= e.lp[1 - p] ? 300 : -1;
    if (cardName === 'Kaibaman' && hand.some(x => name(x) === 'Blue-Eyes White Dragon')) return 180;
    if (cardName === 'The Creator Incarnate' && hand.some(x => name(x) === 'The Creator')) return 180;
    if (cardName === 'Exiled Force')
      return enemy.some(x => !reservedForRemoval(x) && targetValue(x) >= 1400) ? 105 : -1;
    // Spirit deck losses (all-decks review, 2026-11-19): Tsukuyomi was Normal Summoned with no face-up monster to turn
    // face-down, so its effect turned itself face-down; Yata-Garasu was never chosen against an empty field, where one
    // hit of battle damage skips their Draw Phase (Susa Soldier's 1000 damage won instead).
    if (cardName === 'Tsukuyomi' && !enemy.some(face) && !own.some(x => face(x) && name(x) === 'Magician of Faith'))
      return -1;
    if (cardName === 'Yata-Garasu' && !enemy.length && !openingTurn && !attackBlocked(c, p, true)) return 150;
    if (ojamaComboSummon(c)) return 170;
    if (exodiaPlan && handSearch.has(cardName) && q(p, L.DECK).some(missingPiece)) return 120;
    if (cardName === 'The Wicked Eraser') return own.length >= 3 && enemy.length + theirBack.length >= 4 ? 60 : -1;
    // Zorc deck review, 2026-11-30: Sonic Bird, Senju and Manju are summoned for their Ritual search, which Swords of
    // Revealing Light does not stop (Sonic Bird was Set under it with Contract with the Dark Master still in the Deck).
    // A Monarch's Tribute Summon removal is worth it even when it cannot attack: Caius was never summoned to banish the Gravity
    // Bind that held three of our monsters for 22 turns, and the duel was lost to deck-out (D.D. Warrior Lady deck review,
    // 2026-12-08, T2 game 36).
    // Dark Magician of Chaos still returns a Spell when it cannot attack (our Thousand-Eyes Restrict, their Swords of Revealing
    // Light): it was Tribute Set instead (Relinquished deck review, 2026-11-30).
    if (
      attackBlocked(c, p, true) &&
      !['Jinzo', 'Breaker the Magical Warrior', 'Exiled Force', 'Fire Princess', 'Bowganian'].includes(cardName) &&
      !ritualSearcherUseful(cardName) &&
      !(
        cardName === 'Dark Magician of Chaos' &&
        effectsEnabled(p) &&
        q(p, L.GRAVE).some(x => data(x).type & TYPE_SPELL)
      ) &&
      !chaosBanishReady(c) &&
      !monarchHasTarget(cardName)
    )
      return -1;
    if (['Darklord Marie', 'Nuvia the Wicked'].includes(cardName)) return -1;
    if (cardName === 'Mystical Beast of Serket' && !back.some(x => face(x) && name(x) === 'Temple of the Kings'))
      return -1;
    // Archfiend General destroys itself at once with no Pandemonium on the field (flag d8c581cf, 2026-11-25: Normal Summoned
    // after the player destroyed Pandemonium). Pandemonium from the hand goes first; then this scores again.
    if (diesWithout(c) || forcedLoser(c)) return -1;
    if (cardName === 'Cyber Raider' && raiderHurtsOwn()) return -1;
    if (cardName === 'Frontier Wiseman' && wisemanHurtsOwn()) return -1;
    if (cardName === 'The Masked Beast' && ownPower > enemyPower + 2000) return -1;
    if (
      (cardName === 'Blue-Eyes Toon Dragon' || cardName === 'Toon Mermaid' || cardName === 'Toon Summoned Skull') &&
      !toonWorld
    )
      return -1;
    if (cardName === 'Thousand-Eyes Restrict' && own.length >= 2 && ownPower > enemyPower + 1500) return -1;
    if (cardName === 'Jinzo' && theirBack.length >= 1) return 60;
    if (
      cardName === 'Fire Princess' &&
      (has(hand, 'Mooyan Curry') ||
        has(hand, 'Soul of the Pure') ||
        has(hand, 'Zolga') ||
        grave.some(x => name(x) === 'Darklord Marie'))
    )
      return 60;
    if (cardName === 'Kycoo the Ghost Destroyer' && q(1 - p, L.GRAVE).length >= 3) return 40;
    if (cardName === 'The Legendary Fisherman' && umiActive) return 40;
    if (cardName === 'Pumpking the King of Ghosts' && has(back, 'Castle of Dark Illusions')) return 30;
    return 0;
  }
  // 'If "Pandemonium" is not on the field, destroy this card' (Archfiend General): without that card it dies on arrival
  // (flag fa29c337: Premature Burial revived it before Pandemonium and lost both).
  function diesWithout(c) {
    const need = /If "([^"]+)" is not on the field, destroy this card/i.exec(e.cards.get(c.code)?.desc || '');
    return !!need && effectsEnabled(p) && ![...back, ...theirBack].some(x => face(x) && name(x) === need[1]);
  }
  // flag Dec 7 (4a139cc3a1, 083c1b44b0): Berserk Gorilla "must attack if able". Premature Burial revived it (and United We
  // Stand made it 2800) against 3000 and 2900 ATK monsters: it had to attack and died. A monster that must attack, when
  // every monster they control is face-up and at least as strong, only loses itself in battle: not worth a summon.
  // flag Dec 7 (b24f411497): the GY monster the revive-fusion combo (cpu-combos reviveFusionLine) is for: with Polymerization
  // in hand it completes a Fusion worth more than itself that beats their strongest monster. The revive pick prefers it.
  function fusionReviveMaterial(c) {
    if (!hand.some(x => name(x) === 'Polymerization') || !(data(c).type & TYPE_MONSTER)) return false;
    const body = { ...c, controller: p, location: L.MZONE, position: POS_FACEUP_ATTACK, sequence: 9 };
    return q(p, L.EXTRA).some(fusion => {
      const plan = deck.fusionPlan(fusion, false, [body]);
      const fusionAttack = projectedAttack({ ...fusion, controller: p, location: L.HAND });
      return !!plan && plan.used.includes(body) && fusionAttack > atk(c) && fusionAttack > threat;
    });
  }
  function forcedLoser(c) {
    if (!/must attack,? if able/i.test(e.cards.get(c.code)?.desc || '') || !effectsEnabled(p) || !enemy.length)
      return false;
    const attack = atk(c) + weaponBoost(c);
    return enemy.every(x => face(x) && power(x) >= attack);
  }
  // Daedalus deck review, 2026-11-30 (Araw's Deadalus Bomb). Aqua Spirit switches one of their face-up monsters in their
  // Standby Phase and locks it for that turn: an Attack Position one goes to Defense and cannot attack (the stronger the
  // better); a Defense Position one goes to Attack only when it cannot hurt us (weaker than our weakest Attack Position
  // monster) and our strongest monster cannot get through its DEF but beats its ATK on our next turn. -1: no switch helps.
  function aquaSpiritScore(target) {
    if (!target || target.controller === p || target.location !== L.MZONE || !face(target)) return -1;
    if (target.position & POS_FACEUP_ATTACK) return atk(target) > 0 ? 1000 + atk(target) : -1;
    const best = Math.max(0, ...own.filter(face).map(atk)),
      weakest = Math.min(Infinity, ...own.filter(x => face(x) && x.position & POS_FACEUP_ATTACK).map(atk));
    return atk(target) < weakest && atk(target) < best && def(target) >= best ? 500 + def(target) - atk(target) : -1;
  }
  // Fenrir and Aqua Spirit banish WATER monsters from our GY to come out; the engine took the first card offered. Araw's
  // plan: banish Levia-Dragon - Daedalus, which Dimension Fusion brings back, unless it is the last Daedalus there and a
  // revive in hand or Set brings it back sooner. Then a monster that only its own procedure Summons (no revive brings it
  // back), then by ATK: the strongest while Dimension Fusion is left, else the weakest.
  function waterBanishScore(c) {
    const cardName = name(c),
      fusionLeft = [...hand, ...back, ...q(p, L.DECK)].some(x => name(x) === 'Dimension Fusion');
    // Daedalus recheck, 2026-11-30: a face-up Call of the Haunted is already holding a monster, not a revive to come (it kept
    // Aqua Spirit's banish off the last Daedalus while Call held Abyss Soldier).
    const revive =
      (hand.some(x => name(x) === 'Premature Burial') && e.lp[p] > 800) ||
      [...hand, ...back.filter(x => !face(x))].some(x => ['Call of the Haunted', 'Monster Reborn'].includes(name(x)));
    if (cardName === 'Levia-Dragon - Daedalus') {
      if (revive && grave.filter(x => name(x) === cardName).length <= 1) return HARD_VETO;
      if (fusionLeft) return 100000;
    }
    if (/cannot be Normal Summoned/i.test(e.cards.get(c.code)?.desc || '')) return 50000;
    return fusionLeft ? atk(c) : 10000 - atk(c);
  }
  // Fenrir and Aqua Spirit come out of the hand for a GY WATER monster. Aqua Spirit is worth a body while they have an
  // attacker for it to lock; either pays the one Tribute a Levia-Dragon - Daedalus in hand needs under A Legendary Ocean
  // when nothing else can (never a face-up Daedalus, see tributeWorth).
  function daedalusFodder(c) {
    const cardName = name(c);
    if (!['Fenrir', 'Aqua Spirit'].includes(cardName) || c.location !== L.HAND) return false;
    if (cardName === 'Aqua Spirit' && enemy.some(x => aquaSpiritScore(x) >= 2500)) return true;
    const daedalus = hand.find(x => name(x) === 'Levia-Dragon - Daedalus');
    return (
      !!daedalus &&
      e.normalSummonTurn?.[p] !== e.turn &&
      effectiveLevel(daedalus, true) > 4 &&
      effectiveLevel(daedalus, true) <= 6 &&
      !own.some(x => !noTributeSummon(x))
    );
  }
  // flag Dec 1 (fbdc514f6a): a GY monster whose own effect already brings it back at its controller's next Standby Phase
  // (Revival Jam, 1000 LP paid) is not revived first: Call of the Haunted went on the Jam in the Draw Phase before it.
  function selfReturning(x) {
    const until = x?.location === L.GRAVE && e.selfReturns?.get(`${x.controller ?? p}:${x.code}`);
    return !!until && (e.turn < until || (e.turn === until && e.phase <= PHASE_STANDBY));
  }
  // True when `c` may be Special Summoned now (revive, procedure or effect); false for Exodia pieces, self-destroying cards, Lava Golem under bad conditions and similar.
  function specialOk(c) {
    if (exodiaPieces.has(c.code)) return false;
    const cardName = name(c);
    if (!deck.specialOk(c)) return false;
    if (wanghuDestroys(c)) return false;
    if (selfReturning(c)) return false;
    if (diesWithout(c) || forcedLoser(c)) return false;
    if (
      cardName === 'Mystical Beast of Serket' &&
      effectsEnabled(p) &&
      !back.some(x => face(x) && name(x) === 'Temple of the Kings')
    )
      return false;
    // Lava Golem deck review, 2026-11-30: from the hand its own summon goes to their field, judged by lavaGolemTrade.
    if (cardName === 'Lava Golem' && c.location === L.HAND) return !!lavaGolemTrade();
    // Revived (Monster Reborn, The Shallow Grave), it lands on our field and burns us 1000 in each of our Standby Phases:
    // only from 5000 LP up, and only when it can attack (deck trace game 03: revived under our own Gravity Bind and Stumbling,
    // it burned us out with them at 1000 LP).
    if (
      cardName === 'Lava Golem' &&
      (e.lp[p] < 5000 ||
        attackBlocked({ ...c, controller: p, location: L.MZONE, position: POS_FACEUP_ATTACK, sequence: 9 }, p, true))
    )
      return false;
    if (cardName === 'Lava Golem') {
      if (enemy.length < 2) return false;
      const answer =
        own.some(x => face(x) && atk(x) >= 3000) ||
        hand.some(x =>
          [
            'Fissure',
            'Smashing Ground',
            'Tribute to the Doomed',
            'Raigeki Break',
            'Raigeki',
            'Dark Hole',
            'Change of Heart',
            'Snatch Steal'
          ].includes(name(x))
        );
      if (e.lp[1 - p] <= 3000 || answer) return true;
      return false;
    }
    if (cardName === 'Thousand-Eyes Restrict' && own.length >= 2 && ownPower > enemyPower + 1500) return false;
    if (cardName === 'Frontier Wiseman' && wisemanHurtsOwn()) return false;
    if ((cardName === 'Toon Mermaid' || cardName === 'Blue-Eyes Toon Dragon') && !toonWorld) return false;
    if (TOON_TRIBUTES[cardName] && c.location === L.HAND && !toonTributeOk(c)) return false;
    return true;
  }
  // Lava Golem deck review, 2026-11-30 (Yarashi Kaminato's Gateway Lava Return: "the npc is allergic to using Lava Golem";
  // it only came out under a lock or with them at 1000 LP: 18 of 195 chances, a lone Spirit Reaper lost to XZ-Tank Cannon
  // and Shining Angel with Lava Golem and Owner's Seal in hand). From the hand it Tributes 2 monsters they control and goes
  // to their field, burning them 1000 in each of their Standby Phases. The trade: the 2 best monsters it takes against the
  // 3000 ATK body they get. That body costs little while a lock stops it attacking, or with Owner's Seal in hand to take it
  // back. Never Tributes a monster we own (a Lava Golem already burning them), and never hands them lethal unless the burn
  // finishes them first. Any deck holding Lava Golem. {gain, taken} or null.
  function lavaGolemTrade() {
    const golem = hand.find(x => name(x) === 'Lava Golem');
    if (!golem) return null;
    // A Token costs them no card (deck trace game 07: 2 Sheep Tokens taken).
    const worth = x => (data(x).type & TYPE_TOKEN ? 200 : targetValue(x));
    const pool = enemy
      .filter(x => (x.owner ?? 1 - p) !== p && !(known(x) && name(x) === 'Lava Golem'))
      .sort((a, b) => worth(b) - worth(a)); // hidden info Dec 1
    if (pool.length < 2) return null;
    const taken = pool.slice(0, 2),
      takenValue = taken.reduce((sum, x) => sum + worth(x), 0);
    const body = { ...golem, controller: 1 - p, location: L.MZONE, position: POS_FACEUP_ATTACK, sequence: 9 };
    const locked = attackBlocked(body, 1 - p),
      seal = !spellNegated && e.lp[p] > 2000 && hand.some(x => name(x) === "Owner's Seal");
    const burns = effectsEnabled(1 - p),
      finish = burns && e.lp[1 - p] <= 1000;
    // Their next attacks, before and after: each of our monsters stops one attacker, the strongest others hit directly.
    // At 1800 LP against Dark Magician Girl and Skilled Dark Magician beside one Set monster, it was the only out (game 08).
    const attackers = list =>
      list
        .filter(x => face(x) && x.position & POS_FACEUP_ATTACK && !attackBlocked(x, 1 - p))
        .map(x => Math.max(0, atk(x)));
    // Lava Golem forbids our Normal Summon or Set this turn: a monster we would Set is a blocker it costs (Yami Marik T2
    // trace game 27: no Set Stealth Bird beside the Golem they got).
    const setter = (prompt?.monster_sets || prompt?.summons || []).some(x => name(x) !== 'Lava Golem');
    const direct = (list, blockers) =>
      list
        .sort((a, b) => b - a)
        .slice(0, Math.max(0, list.length - blockers))
        .reduce((sum, x) => sum + x, 0);
    const before = direct(attackers(enemy), own.length + (setter ? 1 : 0)),
      after = direct(
        [...attackers(enemy.filter(x => !taken.some(target => same(target, x)))), ...(locked || seal ? [] : [3000])],
        own.length
      );
    if (!finish && after >= e.lp[p]) return null;
    const gain =
      takenValue -
      (locked || seal ? 600 : 2400) +
      (finish ? 6000 : burns ? 1000 : 0) +
      (before >= e.lp[p] ? 3000 : 0) -
      Math.max(0, after - before) -
      (setter ? 300 : 0);
    return gain >= 1200 ? { gain, taken } : null;
  }
  // The Tribute Lava Golem's summon takes next: their best monster not yet chosen, never one we own (duel.js).
  function lavaTributeScore(c) {
    return (c.owner ?? 1 - p) === p || name(c) === 'Lava Golem' ? HARD_VETO : targetValue(c);
  }
  // Toon Summoned Skull and Toon Dark Magician Girl Tribute 1 monster to come out from the hand, Blue-Eyes Toon Dragon 2; the
  // cheapest go first (see the Release rule in targetScore). Only a real upgrade is worth the card: on turn 1 the CPU turned Toon
  // Goblin Attack Force into Toon Summoned Skull, that Skull into a second Skull and the second into Toon Dark Magician Girl, ending
  // with one 2000 ATK monster (deck trace, 2026-11-17). Skull and Blue-Eyes cannot attack the turn they arrive, so in Main Phase 1
  // they wait for Main Phase 2 while a Tribute can still attack: Toon Gemini Elf lost a 1900 direct attack that way.
  function toonTributeOk(c) {
    const need = TOON_TRIBUTES[name(c)];
    if (!toonWorld) return false;
    const pool = own
      .filter(x => !(effectsEnabled(p) && name(x) === 'Relinquished'))
      .sort((a, b) => expendable(a) - tributeAdj(a) - expendable(b) + tributeAdj(b));
    if (pool.length < need) return false;
    // A borrowed or locked Tribute (Change of Heart, Spellbinding Circle) costs nothing.
    const paid = pool.slice(0, need),
      newAtk = projectedAttack(c),
      cost = paid.reduce((sum, x) => sum + (borrowedMonster(x) || attackBlocked(x, p) ? 0 : expendable(x)), 0);
    const battleAhead = e.player === p && e.phase === PHASE_MAIN1 && !!prompt?.to_bp,
      enemyToon = enemy.some(monster => face(monster) && data(monster).type & TYPE_TOON);
    // Toons cannot attack the turn they are summoned (STATUS_SUMMON_TURN, FLIP_SUMMON_TURN, SPSUMMON_TURN); Toon Dark Magician Girl
    // only after a Normal Summon, which she never gets.
    const fresh = x =>
      data(x).type & TYPE_TOON && name(x) !== 'Toon Dark Magician Girl' && !!((x.status || 0) & 0x60000800);
    const canHit = x =>
      face(x) &&
      x.position & POS_FACEUP_ATTACK &&
      atk(x) > 0 &&
      !fresh(x) &&
      !x.attack_disabled &&
      !(x.attack_count > 0) &&
      !attackBlocked(x, p) &&
      ((data(x).type & TYPE_TOON && !enemyToon) ||
        !enemy.length ||
        enemy.some(defender => known(defender) && atk(x) > power(defender)));
    if (name(c) === 'Toon Dark Magician Girl') {
      // She attacks the turn she arrives: a Toon Summoned Skull that cannot attack yet is fair trade for 2000 direct damage now.
      if (newAtk > cost) return true;
      return battleAhead && !enemyToon && !paid.some(canHit) && newAtk + 500 >= cost;
    }
    // Blue-Eyes Toon Dragon is judged per Tribute, as tributeWorth judges a Tribute Summon: summing both kept it in hand for a
    // Toon Mermaid and a Toon Goblin Attack Force, and the 3000 ATK body won those duels.
    if (
      need === 1
        ? newAtk <= cost
        : paid.some(x => !borrowedMonster(x) && !attackBlocked(x, p) && expendable(x) >= newAtk)
    )
      return false;
    return !battleAhead || !paid.some(canHit);
  }
  // handSize lets the idle planner ask about the hand left after this turn's other plays.
  function cyberJarFlipUseful(handSize = hand.length) {
    if (myDeck <= 8) return false;
    if (oppDeck <= 5) return true;
    // flag Dec 7 (12797e8eae, developer: "if needed yes"): the Jar stayed Set on our turn and their attack flipped it on theirs,
    // taking our Set Morphing Jar too. In our Main Phase 1 (Battle Phase ahead, not the opening turn) the flip goes first when
    // their monsters are worth more than ours (the Jar aside): the wipe costs them more, and the monsters it summons for us
    // attack before theirs can. Unseen Set monsters count 1000 (targetValue never reads them).
    if (
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      prompt?.to_bp &&
      !openingTurn &&
      enemy.length &&
      enemy.reduce((sum, x) => sum + targetValue(x), 0) >
        own.filter(x => name(x) !== 'Cyber Jar').reduce((sum, x) => sum + targetValue(x), 0)
    )
      return true;
    const largestEnemy = Math.max(0, ...enemy.filter(face).map(atk));
    const liveWall = lockUp || own.some(x => face(x) && !(x.position & POS_FACEUP_ATTACK) && def(x) >= largestEnemy);
    if (ownPower >= enemyPower && liveWall) return false;
    if (handSize <= 2) return deckOutMode !== 'race' || (handSize <= 1 && ownPower < enemyPower);
    return (ownPower < enemyPower - 500 || (own.length === 0 && enemy.length > 0)) && myDeck > 10;
  }
  // Orca Mega-Fortress of Darkness destroys by Tributing Torpedo Fish (a monster) or Cannonball Spear Shellfish (a Spell/Trap),
  // face-up only. Set under Swords of Revealing Light, it left a Torpedo Fish beside it unused (deck trace, 2026-11-06). Ready when
  // a Fish with a target is out and other monsters can pay its own Tribute.
  function orcaReady(c) {
    const need = effectiveLevel(c, true) > 6 ? 2 : effectiveLevel(c, true) > 4 ? 1 : 0,
      fuel = own.filter(
        x =>
          face(x) &&
          ((name(x) === 'Torpedo Fish' && enemy.length) ||
            (name(x) === 'Cannonball Spear Shellfish' && theirBack.length))
      ).length;
    return fuel > 0 && own.length - fuel >= need;
  }
  // Tribe-Infecting Virus sweeps only face-up: Set against three Winged Beasts it never used its effect (deck trace,
  // 2026-11-06). Worth summoning when the sweep takes 2+ more of theirs than of ours (itself included) and a discard remains.
  function virusSweep(c) {
    if (hand.filter(x => !same(x, c)).length < 2) return false;
    const net = {};
    for (const monster of enemy) if (face(monster)) net[race(monster)] = (net[race(monster)] || 0) + 1;
    for (const monster of [...own.filter(face), c]) if (net[race(monster)] !== undefined) net[race(monster)]--;
    return Object.values(net).some(count => count >= 2);
  }
  // Tribe-Infecting Virus: the declared Type also hits your own face-up monsters, this one included.
  // Score each Type bit on its own: a monster with every Type (a relic-changed token) once scored as one multi-bit
  // "Type" that the core refused to accept, so the CPU announced it forever (flags 193a843a, 7c1c03de, 86cdd987, 2026-11-25).
  function virusRace(available) {
    const allowed = BigInt(available),
      score = new Map(),
      add = (c, value) => {
        if (!face(c)) return;
        const types = BigInt(c.race || data(c).race || 0) & allowed;
        for (let type = 1n; type <= types; type <<= 1n)
          if (type & types) score.set(type, (score.get(type) || 0) + value);
      };
    for (const c of enemy) add(c, 1);
    for (const c of own) add(c, -1);
    const best = [...score].sort((a, b) => b[1] - a[1])[0];
    if (best?.[1] > 0) return best[0];
    for (let type = 1n; type <= allowed; type <<= 1n) if (type & allowed && !score.has(type)) return type;
    return null;
  }
  // Cyber Raider must target an Equip Card when Summoned, even if every one left on the field is its controller's.
  // Frontier Wiseman negates and destroys every Spell that targets a face-up Warrior its controller has, its own Equip Spells
  // too (behaviour flag 6647ca22, 2026-11-18: summoned beside Beautiful Headhuntress with two Legendary Swords). Their Spells on
  // our Warriors are the reason to summon it.
  function wisemanLosses(side) {
    return [...back, ...theirBack].filter(
      x =>
        face(x) &&
        (x.controller ?? p) === side &&
        data(x).type & TYPE_SPELL &&
        own.some(warrior => face(warrior) && race(warrior) === 'Warrior' && same(x.equipCard || x.equip_card, warrior))
    ).length;
  }
  // True when Frontier Wiseman would destroy more of our Warriors' Equip Spells than theirs.
  function wisemanHurtsOwn() {
    return effectsEnabled(p) && wisemanLosses(p) > wisemanLosses(1 - p);
  }
  // True when Cyber Raider would have to destroy one of our own Equip Cards (every Equip on the field is ours).
  function raiderHurtsOwn() {
    const equips = [...back, ...theirBack].filter(x => face(x) && data(x).type & TYPE_EQUIP);
    return effectsEnabled(p) && equips.length > 0 && equips.every(x => x.controller === p);
  }
  // Reaper on the Nightmare and Nightmare Horse attack directly past monsters: Attack Position whenever that attack is
  // open this turn (the Fusion was summoned in Defense Position and never attacked, deck trace 2026-11-06).
  function directAttackNow(c) {
    return (
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      !openingTurn &&
      prompt?.to_bp !== false &&
      !battleLocked &&
      !e.battleProtected?.[1 - p] &&
      !attackBlocked(c, p, true) &&
      !(c.attack_count > 0)
    );
  }
  // A Set monster shows its printed stats; face-up it takes Mirror Stats and relic changes. A Set Luster Dragon (1900) was
  // flipped to Attack Position as 1300 ATK beside a 1700 ATK attacker (behaviour flag 2026-11-19). Keep a plain monster Set
  // when its face-up ATK loses to a visible attacker and beats nothing there.
  function flipWeakened(field) {
    if (!field || face(field) || field.location !== L.MZONE || data(field).type & TYPE_FLIP) return false;
    const real = projectedAttack({ ...field, location: L.HAND }, { equips: false });
    return (
      real < atk(field) &&
      enemy.some(x => face(x) && x.position & POS_FACEUP_ATTACK && !attackBlocked(x, 1 - p, true) && atk(x) > real) &&
      !enemy.some(defender => face(defender) && real > power(defender))
    );
  }
  // flag Dec 8 (1c0da555, Tag): Creature Swap handed over a Set Magician of Faith that could still be Flip Summoned this
  // turn; flipped first, its effect is ours and they get a spent face-up monster. A Swap waits for such a flip.
  function swapFlipFirst() {
    return (
      effectsEnabled(p) &&
      own.some(
        x =>
          !face(x) &&
          data(x).type & TYPE_FLIP &&
          (prompt?.pos_changes || []).some(change => same(x, change)) &&
          flipUseful(name(x), x) !== false &&
          (name(x) !== 'Magician of Faith' || grave.some(graveCard => data(graveCard).type & TYPE_SPELL)) &&
          (name(x) !== 'Mask of Darkness' || grave.some(graveCard => data(graveCard).type & TYPE_TRAP))
      )
    );
  }
  // Dandylion deck review (Xaddgx, 2026-12-08). Flower Counters on The World Tree (counter type 0x18); a Plant or Insect
  // worth Gigaplant's Special Summon.
  function worldTreeFlowers(c) {
    const raw = c?.counters || {};
    return Array.isArray(raw)
      ? raw.filter(counter => (counter.type & 0xfff) === 0x18).reduce((sum, counter) => sum + (counter.count || 0), 0)
      : Number(raw[0x18] ?? raw['24'] ?? 0) || 0;
  }
  // True when a Plant or Insect worth Gigaplant's Special Summon is in our hand or Graveyard.
  function gigaplantPick() {
    return [...hand, ...grave].some(
      x =>
        data(x).type & TYPE_MONSTER &&
        ['Plant', 'Insect'].includes(race(x)) &&
        (projectedAttack(x) >= 1000 || name(x) === 'Botanical Lion')
    );
  }
  // Creature Swap hands over a Token switched to Attack Position first (Xaddgx's note): they get a 0 ATK monster our
  // attackers hit for their full ATK, not a 0 DEF wall. In Main Phase 1, with a Defense Position Token that may change
  // position, no Attack Position Token yet, an attacker of ours, and a Swap the CPU would play anyway.
  let swapTokenProbe = false;
  function swapTokenFirst() {
    if (
      swapTokenProbe ||
      e.player !== p ||
      e.phase !== PHASE_MAIN1 ||
      openingTurn ||
      battleLocked ||
      prompt?.to_bp === false ||
      spellNegated
    )
      return null;
    const swap = hand.find(x => name(x) === 'Creature Swap');
    if (
      !swap ||
      own.some(x => face(x) && x.position & POS_FACEUP_ATTACK && data(x).type & TYPE_TOKEN && !relinquishedEquipped(x))
    )
      return null;
    const token = own.find(
      x =>
        face(x) &&
        !(x.position & POS_FACEUP_ATTACK) &&
        data(x).type & TYPE_TOKEN &&
        !relinquishedEquipped(x) &&
        (prompt?.pos_changes || []).some(change => same(x, change))
    );
    if (
      !token ||
      !own.some(x => !same(x, token) && face(x) && x.position & POS_FACEUP_ATTACK && atk(x) > 0 && !attackBlocked(x, p))
    )
      return null;
    swapTokenProbe = true;
    let value;
    try {
      value = activationValue(swap, false);
    } finally {
      swapTokenProbe = false;
    }
    return value > 0 ? token : null;
  }
  // D.D. Warrior Lady deck review (Xaddgx, 2026-12-08): Black Luster Soldier's "attack again" trigger is asked as a
  // SELECT_EFFECTYN with the system text 221, not its own string, so the option-2 check never matched and it was declined
  // all 36 times. Its banish is an Ignition effect (Main Phase only): a BLS activation in the Battle Phase is the second attack.
  function blsSecondAttack(c) {
    return (
      Number(BigInt(c.description || 0) & 0xfffffn) === 2 || (e.phase >= PHASE_BATTLE_START && e.phase <= PHASE_BATTLE)
    );
  }
  // Primal Seed's picks among our banished cards (D.D. Warrior Lady deck review, 2026-12-08): the draw and removal Spells
  // first, then monsters by ATK, then any other Spell or Trap.
  function primalSeedPick(c) {
    const cardName = name(c),
      fixed = {
        'Pot of Greed': 5000,
        'Graceful Charity': 4200,
        'Raigeki': 5000,
        'Monster Reborn': 4000,
        'Dark Hole': 4000,
        'Heavy Storm': 1000 + theirBack.length * 1200,
        "Harpie's Feather Duster": theirBack.length ? 4500 : 1500
      };
    if (cardName in fixed) return fixed[cardName];
    if (data(c).type & TYPE_MONSTER) return 1500 + Math.max(0, atk(c)) / 2;
    return 2000;
  }
  // Banisher of the Light (100 ATK) is a wall: switched to Attack Position it gave the opponent free damage (Xaddgx's note,
  // D.D. Warrior Lady deck review, 2026-12-08: 26 switches in 90 duels). A lethal attack is still found before this (duel.js).
  function flipUseful(cardName, field) {
    if (flipWeakened(field)) return false;
    if (cardName === 'Banisher of the Light') return false;
    if (field && face(field) && data(field).type & TYPE_TOKEN && !(field.position & POS_FACEUP_ATTACK)) {
      const swapToken = swapTokenFirst();
      if (swapToken && same(swapToken, field)) return true;
    }
    // flag Dec 7 (8a54752b6a): Slifer the Sky Dragon turned face-down by Book of Moon (0/0 while Set) stayed Set with 4 cards in
    // hand against a 2500 Kabazauls. Flipped face-up it has 1000 ATK per card in our hand: worth it when that beats their best.
    if (cardName === 'Slifer the Sky Dragon' && field && !face(field) && field.location === L.MZONE) {
      const flippedAttack = 1000 * hand.length;
      return flippedAttack > 0 && flippedAttack > Math.max(0, ...enemy.filter(face).map(atk)) && flippedAttack >= 2000;
    }
    // A face-down Relinquished (our Book of Moon, their Tsukuyomi) holding nothing is flipped to take a monster again: two sat
    // Set for three turns while Ryu Kokki grew to 2900 (Relinquished deck review, 2026-11-30).
    if (
      cardName === 'Relinquished' &&
      field &&
      !face(field) &&
      effectsEnabled(p) &&
      !relinquishedEquipped(field) &&
      back.filter(x => x.sequence < 5).length < (e.aiModifiers?.spellTrapZones ?? 5) &&
      enemy.some(x => removalAffects(field, x, 'Relinquished', { destroy: false, targeting: true }))
    )
      return true;
    if (
      (cardName === 'Reaper on the Nightmare' || cardName === 'Nightmare Horse') &&
      field &&
      face(field) &&
      !(field.position & POS_FACEUP_ATTACK) &&
      enabled(field)
    )
      return directAttackNow(field);
    if (cardName === 'Fire Princess') return firePrincessSafe();
    if (cardName === 'Cyber Raider' && raiderHurtsOwn()) return false;
    if (cardName === 'Frontier Wiseman' && wisemanHurtsOwn()) return false;
    if (
      cardName === 'Mystical Beast of Serket' &&
      effectsEnabled(p) &&
      !back.some(x => face(x) && name(x) === 'Temple of the Kings')
    )
      return false;
    const ojamaParts = ['Ojama Green', 'Ojama Yellow', 'Ojama Black'];
    if (
      field &&
      !face(field) &&
      ojamaParts.includes(cardName) &&
      ojamaParts.every(part => own.some(x => name(x) === part)) &&
      (hand.some(x => name(x) === 'Ojama Delta Hurricane!!') || back.some(x => name(x) === 'Ojama Delta Hurricane!!'))
    )
      return true;
    if (replayRule('clown_removal') && cardName === 'Crass Clown' && effectsEnabled(p) && field?.position === 4)
      return enemy.length > 0;
    if (!effectsEnabled(p)) return false;
    // Dark Cat with White Tail returns 2 of their monsters (and 1 of ours): only worth flipping with 2 of theirs out; the Lua
    // does nothing with fewer (Cats deck review, 2026-12-08).
    if (field && !face(field) && cardName === 'Dark Cat with White Tail') return enemy.length >= 2;
    // Pacman deck review, 2026-11-30 (Araw): facing an empty monster zone, a Set flip-loop monster is Flip Summoned to
    // attack directly, even with no target for its effect, and turns face-down again in Main Phase 2 (activationValue).
    // Not a Des Lacooda with 5 or fewer cards left in the Deck (its draw is forced).
    if (
      field &&
      !face(field) &&
      FLIP_LOOPERS.includes(cardName) &&
      !enemy.length &&
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      !openingTurn &&
      !battleLocked &&
      prompt?.to_bp !== false &&
      atk(field) > 0 &&
      !attackBlocked({ ...field, position: POS_FACEUP_ATTACK }, p, true) &&
      !(cardName === 'Des Lacooda' && q(p, L.DECK).length <= 5)
    )
      return true;
    // Golem Sentry, Medusa Worm and Swarm of Scarabs need a monster of theirs their trigger can target (Pacman deck review,
    // 2026-11-30: with five Dragons under King Dragun, Golem Sentry was flipped in Main Phase 2 with nothing to return).
    if (
      field &&
      !face(field) &&
      ['Golem Sentry', 'Medusa Worm', 'Swarm of Scarabs'].includes(cardName) &&
      enemy.length &&
      !enemy.some(x => removalAffects(field, x, cardName, { destroy: cardName !== 'Golem Sentry', targeting: true }))
    )
      return false;
    // Flip Summoned triggers: these monsters earn their effect every time they turn face-up this way.
    // Stealth Bird turned face-down by its own effect this turn cannot do so again: Flip Summoned now it stays a 700 ATK
    // Attack Position monster through their turn (Mushroom Man deck review, 2026-11-30, game 39: attacked, then 1250 + 1000
    // direct). Left Set, it flips next turn for the same 1000 and turns face-down again. Unless the 1000 is lethal or
    // nothing of theirs could attack it.
    if (
      field &&
      !face(field) &&
      cardName === 'Stealth Bird' &&
      e.stealthSetTurn?.get(p + ':' + field.sequence) === e.turn &&
      e.lp[1 - p] > 1000 &&
      enemy.some(x => !face(x) || (atk(x) > 700 && !attackBlocked(x, 1 - p, true)))
    )
      return false;
    if (field && !face(field)) {
      if (cardName === 'Stealth Bird') return burnDamage(1000) > 0;
      // flag Dec 7 (6098d30483)
      if (cardName === 'Des Lacooda') return q(p, L.DECK).length > 5;
      if (['Medusa Worm', 'Guardian Statue', 'Golem Sentry'].includes(cardName)) return enemy.length > 0;
    }
    if (cardName === 'Dancing Fairy')
      return e.phase === PHASE_MAIN1 && prompt?.to_bp !== false && atk(field) > threat && !attackBlocked(field, p);
    if (
      field &&
      data(field).type & TYPE_SPIRIT &&
      (e.turn === 1 || prompt?.to_bp === false || battleLocked) &&
      !['Tsukuyomi', 'Otohime', 'Dark Dust Spirit'].includes(cardName)
    )
      return false;
    if (cardName === 'Spirit Reaper') return reaperDirectReady(field);
    if (exodiaPieces.has(field?.code)) return false;
    if (exodiaPlan && ['Cyber Jar', 'Morphing Jar #2', 'Fiber Jar'].includes(cardName)) return false;
    if (cardName === '4-Starred Ladybug of Doom')
      return enemy.some(x => face(x) && Number(x.level ?? data(x).level) === 4);
    if (cardName === 'Man-Eater Bug' || cardName === 'Old Vindictive Magician') return enemy.length > 0;
    // Lava Golem deck review, 2026-11-30: Swarm of Scarabs is not flipped to destroy only the Lava Golem burning them.
    if (cardName === 'Guardian Sphinx' || cardName === 'Swarm of Scarabs')
      return cardName === 'Swarm of Scarabs' ? enemy.some(x => !burningGolem(x)) : enemy.length > 0;
    if (cardName === 'Swarm of Locusts') return theirBack.some(x => !effectShielded(x));
    // Fish Force deck review round 2, 2026-11-30b (Nazz): Nightmare Penguin waited Set to be attacked (Flip Summoned 0 times in
    // 100 duels). In our Main Phase 1 it is flipped to return their most costly card to the hand before our attacks: a monster
    // worth 1600+ (a Fusion or Ritual goes back to the Extra Deck or the hand) or a face-up lock.
    if (cardName === 'Nightmare Penguin')
      return (
        !!field &&
        !face(field) &&
        e.player === p &&
        e.phase === PHASE_MAIN1 &&
        !openingTurn &&
        [...enemy, ...theirBack].some(
          x =>
            removalAffects(field, x, cardName, { destroy: false, targeting: true }) &&
            !reservedForRemoval(x) &&
            (x.location === L.MZONE ? face(x) && targetValue(x) >= 1600 : face(x) && LOCK.includes(name(x)))
        )
      );
    if (cardName === 'Greenkappa') return theirBack.filter(Boolean).length >= 2;
    if (cardName === 'Hane-Hane') return enemy.some(x => face(x) && (e.cards.get(x.code)?.level || 0) >= 5);
    if (cardName === 'Bubonic Vermin') return q(p, L.DECK).some(x => name(x) === cardName) && optionalMillSafe();
    if (cardName === "Hiro's Shadow Scout") return q(1 - p, L.HAND).length >= 3 && q(1 - p, L.DECK).length > 3;
    if (cardName === 'Needle Worm') return q(1 - p, L.DECK).length <= 10;
    if (cardName === 'Cyber Jar') return cyberJarFlipUseful();
    if (cardName === 'Night Assailant' || cardName === 'Electromagnetic Bagworm' || cardName === 'Parasite Paracide')
      return enemy.length > 0;
    // Gravekeeper's flips: Guard needs a monster to bounce, Spy a free zone and a Gravekeeper's to summon (deck trace, 2026-11-08).
    if (cardName === "Gravekeeper's Guard") return enemy.length > 0;
    if (cardName === "Gravekeeper's Spy")
      return (
        own.length < 5 &&
        q(p, L.DECK).some(
          x => setMatch(x, SET_GRAVEKEEPERS) && data(x).type & TYPE_MONSTER && (data(x).attack ?? 0) <= 1500
        )
      );
    if (cardName === 'Morphing Jar' && hand.some(c => exodiaPieces.has(c.code))) return false;
    if (cardName === 'Morphing Jar #2') return morphingJar2Useful(field);
    // Dice Jar: a Flip Summon is a coin flip in LP; only when it is likelier to finish them than us (2026-11-22).
    if (cardName === 'Dice Jar' && e.cpuReviewRules?.diceJar !== false) {
      const odds = diceJarOdds(e.lp[p], e.lp[1 - p]);
      return odds.kill > odds.death;
    }
    if (cardName === 'Rafflesia Seduction') return e.player === p && enemy.some(face);
    if (cardName === 'Blast Sphere' || cardName === 'Kiseitai') return false;
    if (cardName === 'Slate Warrior') return enemy.some(x => power(x) < 1900);
    if (cardName === 'Shining Angel') return true;
    return null;
  }
  // Morphing Jar #2 (flag 2026-10-29): every monster goes back to its OWNER's Deck, and each player gets one random
  // face-down monster per monster they own that left. A stolen monster therefore refills the opponent's side,
  // and the new monsters cannot attack this turn, so the CPU attacks first and flips in Main Phase 2.
  function morphingJar2Useful(jar) {
    if (
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      prompt?.to_bp &&
      activeAttackers(p).some(
        attacker => !same(attacker, jar) && attackAllowed(attacker, !enemy.length) && !attacker.attack_disabled
      )
    )
      return false;
    const replacement = 1000,
      all = [...own, ...enemy],
      owner = c => c.owner ?? c.controller;
    const ours = all.filter(c => owner(c) === p).length,
      theirs = all.filter(c => owner(c) !== p).length;
    const lost = own.filter(c => !same(c, jar)).reduce((sum, c) => sum + targetValue(c), 0),
      removed = enemy.reduce((sum, c) => sum + targetValue(c), 0);
    return removed - lost + replacement * (ours - theirs) >= 800;
  }
  // Sides (0/1) whose Spell/Trap gives `card` (a monster or its name) piercing damage: Dragon's Rage for a Dragon, Fairy Meteor Crush and Big Bang Shot equipped to it.
  function piercingSourceSides(card) {
    const c = typeof card === 'string' ? q(card?.controller ?? p, L.MZONE).find(x => name(x) === card) : card;
    if (!c) return [];
    const sides = [];
    for (const controller of [0, 1])
      for (const x of q(controller, L.SZONE)) {
        if (!face(x) || x.is_disabled || x.status & STATUS_DISABLED) continue;
        const cardName = name(x);
        if (
          (cardName === "Dragon's Rage" &&
            !trapNegated &&
            race(c) === 'Dragon' &&
            (c.controller ?? p) === controller) ||
          (!spellNegated &&
            ['Fairy Meteor Crush', 'Big Bang Shot'].includes(cardName) &&
            same(x.equipCard || x.equip_card, c))
        )
          sides.push(x.controller ?? controller);
      }
    return sides;
  }
  // Piercing granted by the attacker's own side: its own effect, relics, or that side's cards.
  function ownPierce(card, side = card?.controller ?? p, future = false) {
    const c = typeof card === 'string' ? q(side, L.MZONE).find(x => name(x) === card) : card,
      cardName = typeof card === 'string' ? card : name(card);
    if ((e.aiModifiers?.statRelics?.[side] || []).some(statRelic => statRelic.effect === 'pierce')) return true;
    // Feral Instinct (Dec 9 relic): its owner's Beast, Beast-Warrior and Winged Beast monsters pierce (CPU sees the new relics, Dec 12).
    if (
      c &&
      (future || face(c)) &&
      relic(side, 'feral_instinct') &&
      ['Beast', 'Beast-Warrior', 'Winged Beast'].includes(statRace(c))
    )
      return true;
    if ((!future || e.player === side) && e.piercingTurn?.[side] === e.turn) return true;
    if ((!future || e.player === side) && c && e.piercingCards?.get?.(`${side}:${c.sequence}`) === c.code) return true;
    if (
      c &&
      face(c) &&
      !c.is_disabled &&
      !(c.status & STATUS_DISABLED) &&
      [
        'Dark Driceratops',
        'Mad Sword Beast',
        'Spear Dragon',
        'Airknight Parshath',
        "Gravekeeper's Spear Soldier",
        'Mefist the Infernal General'
      ].includes(cardName)
    )
      return true;
    if (
      c &&
      q(side, L.MZONE).some(x => enabled(x) && name(x) === 'Enraged Battle Ox') &&
      ['Beast', 'Beast-Warrior', 'Winged Beast'].includes(race(c))
    )
      return true;
    return !!c && piercingSourceSides(c).includes(side);
  }
  // True when `card` deals piercing battle damage: its own sources (ownPierce) or a card on either side that grants it.
  function pierce(card, side = card?.controller ?? p, future = false) {
    const c = typeof card === 'string' ? q(side, L.MZONE).find(x => name(x) === card) : card;
    return ownPierce(card, side, future) || (!!c && piercingSourceSides(c).length > 0);
  }
  // True for monsters that send their controller's battle damage to the opponent (Metal Fiend Token or the same text on the card).
  function reflectsBattleDamage(c) {
    return (
      name(c) === 'Metal Fiend Token' ||
      /Your opponent takes any battle damage you would have taken from battles involving (?:it|this)/i.test(
        e.cards.get(c.code)?.desc || ''
      )
    );
  } // Discord 2026-12-08
  // True when `card` attacking `target` would hurt its own controller: a reflecting defender, or an opponent's piercing card making us take the damage.
  function attackBackfires(card, target) {
    // Discord 2026-12-08 (wilkiryu): Valon's 5900 ATK Zombyra attacked the player's 0 ATK Metal Fiend Token (Fiend's Sanctuary)
    // at 5200 LP and lost: its controller's battle damage from battles involving it goes to their opponent. Any damage
    // through it, even piercing, is ours.
    if (
      card &&
      target &&
      target.location === L.MZONE &&
      face(target) &&
      !target.is_disabled &&
      target.controller !== p &&
      reflectsBattleDamage(target)
    ) {
      const power = combatPower(card, target);
      if (target.position & POS_FACEUP_ATTACK ? power > atk(target) : pierce(card) && power > def(target)) return true;
    }
    if (!card || !target || target.location !== L.MZONE || target.position & POS_FACEUP_ATTACK) return false;
    const sources = piercingSourceSides(card);
    // An opponent-controlled piercing card can make the CPU take the damage,
    // unless the attacker pierces on its own (the core then damages the defender).
    return sources.includes(1 - p) && !ownPierce(card) && (!face(target) || atk(card) > def(target));
  }

  // flag Dec 9 (78b20bfd2a, Tag): an attack whose battle damage comes back to us (Amazoness Swords Woman, Metal Fiend Token) is
  // still made when we survive that damage and destroying the monster opens lethal for the attackers left: at 700 LP, Summoned
  // Skull (2500) into the 2250 Swords Woman costs 250 and lets Horus LV8 (3000) attack directly for the 2825 they had left.
  function backfireFinishes(attacker, target) {
    if (!attacker || !target || !face(target) || resilient(target, attacker) || e.player !== p) return false;
    const power = combatPower(attacker, target),
      back = target.position & POS_FACEUP_ATTACK ? power - atk(target) : power - def(target);
    if (back <= 0 || battleDamage(back, p) >= e.lp[p]) return false;
    return planDamage([], [target], [attacker]) >= e.lp[1 - p];
  }
  // Compare whole-board damage, including follow-up direct attacks after a defender falls.
  // Only publicly visible opposing monsters enter the forecast; never inspect hidden cards.
  // With c null, the damage through the board as it stands, without a new monster. gone: monsters of either side that a
  // play this turn takes off the field first (a trade attack's target and attacker, cpu-combos battleLine).
  function incomingDamage(c, attackPosition, gone = []) {
    const returns = x =>
      !!(data(x).type & TYPE_SPIRIT) &&
      effectsEnabled(p) &&
      !back.some(backCard => enabled(backCard) && name(backCard) === 'Spiritual Energy Settle Machine') &&
      !(relic(p, 'good_spirits') && face(x) && spiritStays(x));
    // Under Disturbed Sleep our Set monsters are in Attack Position by the opponent's turn; at an idle prompt a monster
    // from the hand in Defense Position means a Set.
    if (sleepFlips && !attackPosition && c?.location === L.HAND && prompt?.monster_sets) attackPosition = true;
    const flipped = x =>
      sleepFlips && !face(x) && !(x.position & POS_FACEUP_ATTACK)
        ? { ...x, position: POS_FACEUP_ATTACK, attack: atk(x) }
        : x;
    // A monster that cannot be attacked (The Legendary Fisherman under Umi) blocks nothing: with only those left, every
    // attack is direct. Two Fishermen under A Legendary Ocean were counted as walls and took 5600 direct (behaviour flag
    // 2026-11-19).
    const defenders = own
      .filter(
        x =>
          !(c && same(x, c)) &&
          !(face(x) && returns(x)) &&
          !attackLocked(x, true) &&
          !gone.some(removed => same(removed, x))
      )
      .map(flipped)
      .concat(
        !c || (attackPosition && returns(c))
          ? []
          : [
              {
                ...c,
                controller: p,
                position: attackPosition ? 1 : 4,
                attack: c.location === L.MZONE ? atk(c) : projectedAttack(c),
                defense: projectedDefense(c)
              }
            ].filter(x => !attackLocked(x, true))
      );
    // Shield Bash attacks with DEF from Defense Position; Berserker's Pact gives each monster a second attack (capped to keep the search small).
    const bash = relic(1 - p, 'cursed_shield_bash') || relic(1 - p, 'labyrinth_bastion'),
      swing = x => (bash && !(x.position & POS_FACEUP_ATTACK) ? def(x) : atk(x) + feralBonus(x, 1 - p));
    const attackers = enemy
      .filter(x => face(x) && swing(x) > 0 && !attackBlocked(x, 1 - p, true) && !gone.some(removed => same(removed, x)))
      .map(x => ({
        ...x,
        forecastPierce: pierce(x, 1 - p, true),
        forecastExarion: enabled(x) && name(x) === 'Exarion Universe',
        forecastAttack: swing(x)
      }));
    if (relic(1 - p, 'cursed_berserkers_pact'))
      attackers.push(...attackers.slice(0, Math.max(0, 6 - attackers.length)).map(x => ({ ...x })));
    // Legacy of the Sword's second attacks, and one Stampede / Pack of Tyrants attack again for a Dinosaur that beats one of ours
    // (CPU sees the new relics, Dec 12).
    else {
      const beats = x =>
        defenders.some(
          defender =>
            x.forecastAttack >
            (defender.position & POS_FACEUP_ATTACK ? (defender.attack ?? atk(defender)) : def(defender))
        );
      const dino = attackers
        .filter(x => rampager(x, 1 - p) && beats(x))
        .sort((a, b) => b.forecastAttack - a.forecastAttack)[0];
      attackers.push(
        ...[...attackers.filter(legacyTwice), ...(dino ? [dino] : [])]
          .slice(0, Math.max(0, 8 - attackers.length))
          .map(x => ({ ...x }))
      );
    }
    const memo = new Map();
    function visit(attackerMask, defenderMask) {
      const key = attackerMask + ':' + defenderMask;
      if (memo.has(key)) return memo.get(key);
      let best = 0;
      for (let i = 0; i < attackers.length; i++)
        if (attackerMask & (1 << i)) {
          const attacker = attackers[i],
            next = attackerMask & ~(1 << i),
            attackPower = attacker.forecastAttack;
          best = Math.max(best, visit(next, defenderMask));
          if (!defenderMask) {
            if (!['Zombyra the Dark', 'Giant Rex'].includes(name(attacker)) || drawbackOff(attacker))
              best = Math.max(best, battleDamage(attackPower, 1 - p) + visit(next, defenderMask));
            continue;
          }
          for (let j = 0; j < defenders.length; j++)
            if (defenderMask & (1 << j)) {
              const defender = defenders[j],
                defensePower =
                  defender.position & POS_FACEUP_ATTACK ? (defender.attack ?? atk(defender)) : def(defender);
              const immortal = effectsEnabled(p) && !defender.is_disabled && battleProof(defender, attacker, 1 - p);
              const dies =
                  !immortal &&
                  (attackPower > defensePower ||
                    (!!(defender.position & POS_FACEUP_ATTACK) && attackPower === defensePower)),
                left = dies ? defenderMask & ~(1 << j) : defenderMask;
              let raw =
                defender.position & POS_FACEUP_ATTACK
                  ? Math.max(0, attackPower - defensePower)
                  : attacker.forecastPierce
                    ? Math.max(0, attackPower - defensePower)
                    : 0;
              // Exarion can buy piercing for 400 ATK during its next Battle Step.
              if (!(defender.position & POS_FACEUP_ATTACK) && attacker.forecastExarion)
                raw = Math.max(raw, attackPower - 400 - defensePower, 0);
              // Amazoness Swords Woman sends battle damage from her battles to the opponent (behaviour flag 2026-11-19).
              if (swordsWoman(defender)) raw = 0;
              best = Math.max(best, battleDamage(raw, 1 - p) + visit(next, left));
            }
        }
      memo.set(key, best);
      return best;
    }
    return visit((1 << attackers.length) - 1, (1 << defenders.length) - 1);
  }
  // Safer position for a monster against piercing: true = Attack Position takes less damage, false = Defense, null = no difference or Flip monster. Cached per card.
  function saferPosition(c) {
    if (data(c).type & TYPE_FLIP) return null; // Preserve Flip effects when choosing Set versus Normal Summon.
    const key = [c.controller, c.location, c.sequence, c.code].join(':');
    if (safetyCache.has(key)) return safetyCache.get(key);
    if (!enemy.some(x => face(x) && (pierce(x, 1 - p, true) || (enabled(x) && name(x) === 'Exarion Universe'))))
      return null;
    const attack = incomingDamage(c, true),
      defense = incomingDamage(c, false);
    const result = attack === defense ? null : attack < defense;
    safetyCache.set(key, result);
    return result;
  }
  // Good Spirits (relic, 2026-11-13) lets each Spirit stay at the End Phase. Send back the ones that want their summon
  // effect again (TRUANT: Otohime, Tsukuyomi) and any a visible attacker would beat next turn; keep the rest.
  function spiritStays(c) {
    if (['Otohime', 'Tsukuyomi', 'Yata-Garasu'].includes(name(c))) return false;
    const held = c.position & POS_FACEUP_ATTACK ? atk(c) : def(c);
    return !enemy.some(x => face(x) && !attackBlocked(x, 1 - p, true) && atk(x) > held);
  }
  // White Magical Hat and the other small monsters whose effect needs battle damage (Paul McGregor deck review, 2026-11-28;
  // Kyky on Discord: the CPU always Set them or turned them to Defense instead of guarding them with its back row). True
  // while each visible monster that would beat or tie it in Attack Position meets its own Set answer of ours: Shrink or
  // Mask of Weakness when the cut makes that attacker lose, or a trap that stops or removes it. Their DEF (700, 1000) saves
  // nothing anyway, and in Attack Position a won battle deals the damage their effect needs.
  const RAIDERS = new Set(['White Magical Hat', 'Great Phantom Thief', 'Don Zaloog', 'Masked Sorcerer']);
  function guardedRaider(c) {
    if (!c || !RAIDERS.has(name(c)) || !effectsEnabled(p)) return false;
    const mine = c.location === L.MZONE ? atk(c) : projectedAttack(c);
    const attackers = enemy
      .filter(x => face(x) && x.position & POS_FACEUP_ATTACK && !attackBlocked(x, 1 - p, true) && atk(x) >= mine)
      .sort((a, b) => atk(b) - atk(a));
    if (!attackers.length) return false;
    const answers = back
      .filter(x => !face(x) && x.sequence < 5 && (data(x).type & TYPE_TRAP ? !trapNegated : !spellNegated))
      .map(name);
    for (const attacker of attackers) {
      const fits = answerName =>
        answerName === 'Shrink'
          ? atk(attacker) - Math.ceil(Math.max(0, data(attacker).attack ?? 0) / 2) < mine
          : answerName === 'Mask of Weakness'
            ? atk(attacker) - 700 < mine
            : attackStops.has(answerName) || answerName === 'Compulsory Evacuation Device';
      const index = answers.findIndex(fits);
      if (index < 0) return false;
      answers.splice(index, 1);
    }
    return true;
  }
  // A raider summoned now: it attacks directly this turn, or our back row guards it in Attack Position (guardedRaider).
  function raiderSummon(c) {
    if (!RAIDERS.has(name(c)) || c.location !== L.HAND || !effectsEnabled(p) || e.player !== p) return false;
    if (!enemy.length)
      return (
        e.phase === PHASE_MAIN1 &&
        prompt?.to_bp === true &&
        !openingTurn &&
        !battleLocked &&
        !attackBlocked(c, p, true) &&
        attackAllowed(c, true) &&
        projectedAttack(c) > 0
      );
    return enemy.some(x => face(x) && x.position & POS_FACEUP_ATTACK) && guardedRaider(c);
  }
  // The position that fares better through the opponent's next turn: true for Attack, false for Defense,
  // null when it makes no difference. As in the manual switch (duel.js), a visible attacker that beats
  // this monster's ATK means Defense; saferPosition weighs piercing damage.
  function betterPosition(c) {
    // Under Gaia's Bulwark or Barbarian's Rage a monster summoned in our Main Phase 1 would have to attack this turn: when that
    // attack loses, Defense Position (forcedBattle below).
    if (
      forcedAttacks() &&
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      c.location === L.HAND &&
      !openingTurn &&
      forcedCost({ ...c, controller: p, position: POS_FACEUP_ATTACK }, projectedAttack(c)) > 0
    )
      return false;
    // A monster that cannot be attacked loses nothing in Attack Position (Discord 2026-11-25: A Legendary Ocean put The Legendary
    // Fisherman in Defense against a stronger monster although Umi kept it safe).
    if (attackLocked({ ...c, position: POS_FACEUP_ATTACK }, true)) return true;
    const bash = relic(1 - p, 'cursed_shield_bash') || relic(1 - p, 'labyrinth_bastion'),
      swing = x => (bash && !(x.position & POS_FACEUP_ATTACK) ? def(x) : atk(x) + feralBonus(x, 1 - p));
    const attackers = enemy.filter(x => face(x) && !attackBlocked(x, 1 - p, true));
    const losesAttack = attackers.some(x => swing(x) > projectedAttack(c)),
      losesDefense = attackers.some(x => swing(x) > projectedDefense(c));
    if (losesAttack && guardedRaider(c)) return true;
    if (losesAttack !== losesDefense) return losesDefense;
    // Lost in either position: in our Main Phase 1, Attack Position at least destroys something first (flag, 2026-11-05).
    if (
      losesAttack &&
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      !openingTurn &&
      !battleLocked &&
      !attackBlocked(c, p, true) &&
      attackAllowed(c, false) &&
      enemy.some(
        defender =>
          face(defender) &&
          !attackLocked(defender) &&
          !resilient(defender, c) &&
          !battleHazards.has(name(defender)) &&
          projectedAttack(c) > power(defender)
      )
    )
      return true;
    const safer = saferPosition(c);
    return safer !== null ? safer : losesAttack ? false : null;
  }

  // Gaia's Bulwark and Barbarian's Rage (user, 2026-12-10: "also teach the cpu to play around the new relics"). With either
  // relic on the player's side our Attack Position monsters must attack, if able, and with Gaia's Bulwark the player may turn 1
  // of our Defense Position monsters to face-up Attack Position at the start of our Battle Phase, which then must attack too.
  // The Battle Phase itself is not forced, so: weak attackers go to Defense first, and we skip the Battle Phase when what the
  // forced attacks (and that switch) cost is more than what our attacks win.
  function forcedAttacks() {
    return relic(1 - p, 'gaias_bulwark') || relic(0, 'cursed_barbarians_rage') || relic(1, 'cursed_barbarians_rage');
  }
  // The least a forced attack by x costs us: 0 when it destroys something, trades evenly or attacks directly (or a Set monster
  // could be anything); else x itself when it is destroyed, plus the battle damage we take (doubled by Gaia's Bulwark from its
  // Defense Position EARTH monsters).
  function forcedCost(x, power = atk(x)) {
    const targets = enemy.filter(monster => !attackLocked(monster, false));
    if (!targets.length) return 0;
    let least = Infinity;
    for (const target of targets) {
      if (!face(target)) return 0;
      if (target.position & POS_FACEUP_ATTACK) {
        const margin = atk(target) - power;
        least = Math.min(least, margin <= 0 ? 0 : Math.max(500, power, def(x)) + battleDamage(margin, 1 - p));
      } else {
        const margin = def(target) - power;
        least = Math.min(least, margin <= 0 ? 0 : battleDamage(margin, 1 - p) * bedrockFactor(target));
      }
    }
    return least === Infinity ? 0 : least;
  }
  // Gaia's Bulwark and Bedrock (CPU sees the new relics, Dec 12) each double the battle damage we take from a battle with their
  // Defense Position EARTH monster.
  function bedrockFactor(target) {
    const side = target.controller ?? 1 - p;
    return target.location === L.MZONE &&
      face(target) &&
      !(target.position & POS_FACEUP_ATTACK) &&
      hasAttribute(target, 'EARTH')
      ? 2 ** ((relic(side, 'gaias_bulwark') ? 1 : 0) + (relic(side, 'bedrock') ? 1 : 0))
      : 1;
  }
  // null without the relics or outside our turn; else {losers, loss, flipRisk, gain} for the Battle Phase ahead.
  function forcedBattle() {
    if (!forcedAttacks() || e.player !== p) return null;
    const ready = own.filter(
      x =>
        face(x) &&
        x.position & POS_FACEUP_ATTACK &&
        !(x.attack_count > 0) &&
        !attackBlocked(x, p) &&
        attackAllowed(x, !enemy.length)
    );
    const losers = ready.filter(x => forcedCost(x) > 0),
      loss = losers.reduce((sum, x) => sum + forcedCost(x), 0);
    // The player picks the Defense Position monster whose forced attack hurts us most.
    const flipRisk = relic(1 - p, 'gaias_bulwark')
      ? Math.max(
          0,
          ...own
            .filter(x => !(x.position & POS_FACEUP_ATTACK) && !attackBlocked(x, p))
            .map(x => forcedCost({ ...x, position: POS_FACEUP_ATTACK }))
        )
      : 0;
    // What the other attacks win: the damage through their board, and the strongest monster each of them destroys.
    const beaten = ready
      .filter(x => !losers.includes(x))
      .map(x =>
        Math.max(
          0,
          ...enemy
            .filter(
              defender =>
                face(defender) &&
                !attackLocked(defender, false) &&
                atk(x) > (defender.position & POS_FACEUP_ATTACK ? atk(defender) : def(defender))
            )
            .map(monster => Math.max(500, atk(monster)))
        )
      );
    return { losers, loss, flipRisk, gain: planDamage() + beaten.reduce((sum, value) => sum + value, 0) };
  }
  // ATK `attacker` fights with, including the declared-Type bonus of The Hunter with 7 Weapons and Spirit Ryu's +1000 (when a Dragon in hand pays for it).
  function combatPower(attacker, target = null) {
    const base = atk(attacker);
    if (
      name(attacker) === 'The Hunter with 7 Weapons' &&
      !(attacker.status & STATUS_DISABLED) &&
      enabled(attacker) &&
      effectsEnabled(attacker.controller ?? p) &&
      !e.inDamageStep
    ) {
      const declared = e.declaredRaces?.get(`${attacker.controller}:${attacker.location}:${attacker.sequence}`);
      if (
        declared &&
        (target ? [target] : enemy).some(
          monster => face(monster) && (BigInt(monster.race ?? data(monster).race ?? 0) & declared) !== 0n
        )
      )
        return base + 1000;
    }
    if (name(attacker) !== 'Spirit Ryu' || !enabled(attacker) || !effectsEnabled(p)) return base;
    const affordable = hand.some(c => race(c) === 'Dragon' && !exodiaPieces.has(c.code) && atk(c) <= 1700);
    if (!affordable) return base;
    const targets = target ? [target] : enemy;
    return targets.some(monster => face(monster) && power(monster) >= base && power(monster) < base + 1000)
      ? base + 1000
      : base;
  }
  // Giant Orc, Goblin Attack Force and Spear Dragon go to Defense Position after attacking (0 DEF, locked): once one has
  // attacked this turn it is the best Panther Warrior cost, whatever its ATK. Not a Giant Orc wearing Second Goblin, which
  // turns it back to Attack next turn (Kyky's Sergei Ivanoff deck, Discord 2026-11-28: attack with the Orc, then Tribute it).
  // A monster whose effects are negated has no drawback either: under Skill Drain (on the field, or face-up when it is
  // summoned) Giant Orc stays in Attack, Zombyra attacks directly, Panther Warrior and Dark Elf attack for free (Sergei T3
  // deck review, 2026-11-30: Kyky's Skill Drain list; the CPU still judged them by their printed drawbacks).
  // The core reports negation as STATUS_DISABLED (status bit 1); our queries never fill is_disabled, so read both.
  function negated(c) {
    return !!c.is_disabled || !!((c.status || 0) & 1);
  }
  // True when a monster's drawback (Giant Orc, Zombyra, Panther Warrior ...) does not apply: effects off, the card negated, or a Skill Drain on the field.
  function drawbackOff(c) {
    if (!effectsEnabled(c.controller ?? p)) return true;
    if (c.location === L.MZONE) return negated(c);
    return [...back, ...theirBack].some(x => face(x) && !negated(x) && name(x) === 'Skill Drain');
  }
  // Skill Drain for our own drawback monsters (Sergei T3 deck review, 2026-11-30). The T4 rule only counted the
  // opponent's effects and counted ours as a loss, so a Set Skill Drain stayed down while Giant Orc and Goblin Attack
  // Force locked themselves in Defense 28 times in 50 duels. Flip it in our Main Phase 1, before the attacks, when what
  // our monsters gain (plus their negated effects) beats what our own useful effects lose. Battle floaters (Mystic Tomato,
  // Witch of the Black Forest...) trigger in the GY and keep working, so they lose nothing. null when none of ours gains:
  // the T4 rule decides as before.
  function drainFreed(x, inHand) {
    const cardName = name(x);
    if (cardName === 'Fusilier Dragon, the Dual-Mode Beast')
      return inHand ? (own.length < 2 ? 1400 : 0) : Math.max(0, (data(x).attack ?? 0) - atk(x)); // its half-stat summon resets for good
    if (inHand ? openingTurn || attackBlocked(x, p, true) : !remainingAttackers().some(attacker => same(attacker, x)))
      return 0; // a Dark Elf in hand under Messenger of Peace counted (game 26)
    // Only a monster that will attack: it beats something of theirs. Skill Drain was flipped for a Dark Elf in hand facing
    // Roc from the Valley of Haze, then the Elf was Set (same review, game 7).
    const hit = inHand ? projectedAttack(x) : atk(x);
    if (enemy.length && !enemy.some(defender => hit > power(defender))) return 0;
    if (cardName === 'Giant Orc' || cardName === 'Goblin Attack Force') return 900; // stays in Attack after attacking
    if (cardName === 'Zombyra the Dark') return enemy.length ? 300 : Math.max(0, inHand ? projectedAttack(x) : atk(x)); // direct attacks, no ATK loss
    if (cardName === 'Dark Elf') return 1000; // no LP per attack
    if (cardName === 'Panther Warrior') return 800; // no Tribute per attack
    return 0;
  }
  // Value of flipping our own Skill Drain in Main Phase 1 to free our drawback monsters: 82 = do it, -1 = no, null = no opinion (the usual rule decides).
  function ownDrainValue(chain) {
    if (chain || e.player !== p || e.phase !== PHASE_MAIN1 || !prompt?.to_bp) return null;
    const gain =
      own.filter(x => face(x) && !negated(x) && effectsEnabled(p)).reduce((sum, x) => sum + drainFreed(x, false), 0) +
      Math.max(0, ...(prompt.summons || []).map(x => drainFreed(x, true)));
    if (gain <= 0) return null;
    if ([...back, ...theirBack].some(x => face(x) && name(x) === 'Skill Drain') || e.lp[p] <= 2000) return -1;
    const effectWorth = x =>
      face(x) && !negated(x) && data(x).type & TYPE_EFFECT ? Math.max(effectThreat(x), 400) : 0;
    const theirs = enemy.reduce((sum, x) => sum + effectWorth(x), 0),
      ours = own
        .filter(
          x =>
            !battleFloaters.has(name(x)) &&
            ![
              'Giant Orc',
              'Goblin Attack Force',
              'Zombyra the Dark',
              'Dark Elf',
              'Panther Warrior',
              'Fusilier Dragon, the Dual-Mode Beast'
            ].includes(name(x))
        )
        .reduce((sum, x) => sum + effectWorth(x), 0);
    return gain + theirs - ours >= 900 ? 82 : -1;
  }
  // True when this Giant Orc / Goblin Attack Force / Spear Dragon has already attacked and is stuck in Defense Position (a cheap Tribute).
  function spentSelfDefender(c) {
    if (
      !(c.attack_count > 0) ||
      !['Giant Orc', 'Goblin Attack Force', 'Spear Dragon'].includes(name(c)) ||
      drawbackOff(c)
    )
      return false;
    return !back.some(
      backCard => name(backCard) === 'Second Goblin' && same(backCard.equipCard || backCard.equip_card, c)
    );
  }
  // Panther Warrior's cost, cheapest first: Sinister Serpent comes back next Standby Phase, then a spent Orc, then the
  // usual expendable order. Second Goblin is kept while it has a Giant Orc to equip (same deck, 2026-11-28).
  function pantherTributeCost(c) {
    if (name(c) === 'Sinister Serpent' && effectsEnabled(p)) return -2;
    if (spentSelfDefender(c)) return -1;
    const orc = name(c) === 'Second Goblin' && [...own, ...hand].some(x => name(x) === 'Giant Orc');
    return expendable(c) + (orc ? 1500 : 0);
  }
  // True when `c` may be paid as the Tribute for Panther Warrior `attacker` attacking (not itself, not Relinquished; a stronger monster only for lethal).
  function pantherTributeAllowed(attacker, c, direct) {
    if (same(attacker, c) || name(c) === 'Relinquished') return false;
    if (atk(c) <= atk(attacker) || spentSelfDefender(c)) return true;
    // United We Stand loses one body when the attack cost is paid.
    const shrink =
      back.filter(
        backCard =>
          name(backCard) === 'United We Stand' &&
          backCard.equipCard?.controller === p &&
          backCard.equipCard?.sequence === attacker.sequence
      ).length * 800;
    return direct && !e.battleProtected?.[1 - p] && battleDamage(Math.max(0, atk(attacker) - shrink)) >= e.lp[1 - p];
  }
  // Special attack restrictions of single cards (Flash Assailant, Drillago, Panther Warrior, Dark Elf, Serket ...): false when attacking with `attacker` is pointless or harmful. direct = attacking the player.
  function attackAllowed(attacker, direct) {
    const attackerName = name(attacker);
    if (attackerName === 'Flash Assailant' && effectsEnabled(attacker.controller ?? p)) {
      const side = attacker.controller ?? p,
        handCards = q(side, L.HAND),
        inHand = attacker.location === L.HAND && handCards.some(x => same(x, attacker));
      if (handCards.length - (inHand ? 1 : 0) >= 5) return false;
    }
    if (attackerName === 'Drillago' && direct) {
      const side = attacker.controller ?? p,
        targetSide = 1 - side,
        defenders = q(targetSide, L.MZONE),
        defenderBack = q(targetSide, L.SZONE);
      // With no opposing monsters this is an ordinary direct attack. Otherwise
      // Drillago's effect requires only face-up 1600+ ATK monsters and no back row.
      if (defenders.length && (defenderBack.length || defenders.some(c => !face(c) || atk(c) < 1600))) return false;
    }
    if (
      attackerName === 'Panther Warrior' &&
      !drawbackOff(attacker) &&
      !own.some(c => pantherTributeAllowed(attacker, c, direct))
    )
      return false;
    // Dark Elf pays 1000 LP per attack: not when that leaves us at 1000 or less, short of a lethal direct attack. At 1300 LP
    // it paid for 1000 damage and the 300 LP left could not pay for Skill Drain (Sergei T3 deck review, 2026-11-30, game 12).
    if (
      attackerName === 'Dark Elf' &&
      (attacker.controller ?? p) === p &&
      !drawbackOff(attacker) &&
      e.lp[p] - 1000 <= 1000 &&
      !(direct && battleDamage(Math.max(0, atk(attacker))) >= e.lp[1 - p])
    )
      return false;
    // Serket destroys itself without a face-up Temple of the Kings, so it never stays to attack. It was Tribute Summoned
    // for "lethal" onto an empty field and died at once (behaviour flag 2026-11-19).
    if (
      attackerName === 'Mystical Beast of Serket' &&
      effectsEnabled(attacker.controller ?? p) &&
      !q(attacker.controller ?? p, L.SZONE).some(x => face(x) && name(x) === 'Temple of the Kings')
    )
      return false;
    if (attackBlocked(attacker, attacker.controller ?? p)) return false;
    if (['Zombyra the Dark', 'Giant Rex'].includes(attackerName) && direct && !drawbackOff(attacker)) return false;
    if (["Queen's Double", 'Inaba White Rabbit'].includes(attackerName) && !direct) return false;
    return true;
  }
  // Cards that keep a monster out of attack range. The core never offers it as a target, so it can't justify a
  // summon or an attack: a 0 DEF Relinquished beside Magician's Valkyria only looks like a free kill.
  // Monsters that attack directly whatever the opponent controls (云洛, Discord 2026-11-26: Jinzo #7 and Toons were switched
  // to Defense or Set even when their direct attack won the Duel). Conditional ones only when their condition holds now.
  const ALWAYS_DIRECT = new Set([
    'Jinzo #7',
    'Leghul',
    'Mucus Yolk',
    'Mystic Lamp',
    'Nightmare Horse',
    'Ooguchi',
    "Queen's Double",
    'Raging Flame Sprite',
    'Rainbow Flower',
    'Reaper on the Nightmare',
    'Servant of Catabolism'
  ]);
  // True when `c` attacks the player directly even with monsters on their side (ALWAYS_DIRECT, Toons beside Toon World, Amphibious Bugroth MK-3 under Umi, Black Tyranno / Rocket Jumper / Shadowslayer against Defense-only boards).
  function directCapable(c) {
    if (!c || !effectsEnabled(p)) return false;
    const cardName = name(c);
    if (ALWAYS_DIRECT.has(cardName)) return true;
    if (data(c).type & TYPE_TOON)
      return (
        [...back].some(x => face(x) && name(x) === 'Toon World') &&
        !enemy.some(monster => face(monster) && data(monster).type & TYPE_TOON)
      );
    // A Legendary Ocean is always treated as "Umi" (Daedalus deck review, 2026-11-30).
    if (cardName === 'Amphibious Bugroth MK-3')
      return [...back, ...theirBack].some(x => face(x) && ['Umi', 'A Legendary Ocean'].includes(name(x)));
    if (['Black Tyranno', 'Rocket Jumper'].includes(cardName))
      return enemy.length > 0 && !theirBack.length && enemy.every(monster => !(monster.position & POS_FACEUP_ATTACK));
    if (cardName === 'Shadowslayer')
      return enemy.length > 0 && enemy.every(monster => !(monster.position & POS_FACEUP_ATTACK));
    return false;
  }
  // Summoning it now wins with its direct attack this turn (Toons cannot attack the turn they are Summoned).
  function directLethalSummon(c) {
    return (
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      prompt?.to_bp !== false &&
      !openingTurn &&
      !battleLocked &&
      !e.battleProtected?.[1 - p] &&
      !(data(c).type & TYPE_TOON) &&
      directCapable(c) &&
      battleDamage(projectedAttack(c)) >= e.lp[1 - p]
    );
  }
  // True when monster `target` cannot be attacked because of a protecting card or its own text (Valkyria, Marauding Captain, Marshmallon with Glasses, Command Knight, Legendary Fisherman under Umi ...). `mine` = it is on our side.
  function attackLocked(target, mine = own.some(x => same(x, target))) {
    const side = mine ? own : enemy,
      others = side.filter(x => !same(x, target)),
      field = side === own ? back : theirBack,
      targetName = name(target);
    const guard = (card, covers) => covers && others.some(x => name(x) === card && enabled(x));
    if (!face(target)) return target.position === 8 && guard('Hieracosphinx', true);
    if (
      guard("Magician's Valkyria", race(target) === 'Spellcaster') ||
      guard('Marauding Captain', race(target) === 'Warrior') ||
      guard('Amazoness Tiger', targetName.includes('Amazoness')) ||
      guard('Vilepawn Archfiend', targetName.includes('Archfiend') && targetName !== 'Vilepawn Archfiend') ||
      guard('Batteryman D', race(target) === 'Thunder' && targetName !== 'Batteryman D')
    )
      return true;
    if (
      others.some(x => name(x) === 'Marshmallon') &&
      targetName !== 'Marshmallon' &&
      field.some(x => enabled(x) && name(x) === 'Marshmallon Glasses')
    )
      return true;
    if (
      field.some(
        x =>
          enabled(x) && name(x) === 'Raregold Armor' && others.some(other => same(x.equipCard || x.equip_card, other))
      )
    )
      return true;
    if (!enabled(target)) return false;
    if (targetName === "Guardian Kay'est" || (targetName === 'Command Knight' && others.length)) return true;
    if (targetName === 'Emissary of the Oasis')
      return others.some(x => face(x) && lvl(x) <= 3 && data(x).type & TYPE_NORMAL);
    if (targetName === 'Soul-Absorbing Bone Tower') return others.some(x => face(x) && race(x) === 'Zombie');
    return (
      targetName === 'The Legendary Fisherman' &&
      [...back, ...theirBack].some(x => face(x) && ['Umi', 'A Legendary Ocean'].includes(name(x)))
    );
  }
  // Score for attacking `target` (null = direct attack) with `attacker`: HARD_VETO = never, high = take it. ctx: dmg = battle damage we would deal, deckOut = deck-out mode, alternativeCheck (internal) stops recursion. Many card-specific traps and drawbacks are checked first; the plain value comes from the callers.
  function attackScore(attacker, target, ctx) {
    const hint = theirHint(target)?.attack_it;
    if (hint === 'never') return HARD_VETO;
    const score = printedAttackScore(attacker, target, ctx);
    return hint === 'first' && score > VETO_LINE ? score + 3000 : score;
  }
  function printedAttackScore(attacker, target, ctx) {
    const attackerName = name(attacker),
      dmg = (ctx && ctx.dmg) || 0,
      deckOut = !!(ctx && ctx.deckOut);
    let score = 0;
    if (target && attackLocked(target)) return HARD_VETO;
    if (attackBackfires(attacker, target)) return backfireFinishes(attacker, target) ? 5000 : HARD_VETO; // flag Dec 9 (78b20bfd2a)
    // A Token costs its controller no card: never trade a monster for one at equal ATK. Giant Turtle (1400) hit Physical
    // Double's 1400 Mirage Token on the attack replay and both died, though the Token was gone at the End Phase anyway
    // (behaviour flag 2026-11-20).
    if (
      target &&
      face(target) &&
      target.position & POS_FACEUP_ATTACK &&
      data(target).type & TYPE_TOKEN &&
      !battleProof(attacker, target, p) &&
      combatPower(attacker, target) <= combatPower(target, attacker) &&
      !(dmg > 0 && dmg >= e.lp[1 - p])
    )
      return HARD_VETO;
    // Our Spirit on their side comes back to our hand at the End Phase; destroying it throws the card away.
    if (
      target &&
      target.owner === p &&
      target.controller !== p &&
      face(target) &&
      data(target).type & TYPE_SPIRIT &&
      dmg < e.lp[1 - p]
    )
      return HARD_VETO;
    // Lava Golem deck review, 2026-11-30: the Lava Golem burning them is not destroyed in battle while a lock holds it or
    // while its burn finishes them within two of their Standby Phases (deck trace game 13: our Lava Golem destroyed theirs
    // with them at 2000 LP).
    if (target && burningGolem(target) && (attackBlocked(target, 1 - p) || e.lp[1 - p] <= 2000) && dmg < e.lp[1 - p])
      return HARD_VETO;
    // A face-up Mirror Wall halves the attacking monster's ATK during damage
    // calculation. Avoid trades the board's unmodified ATK would wrongly approve.
    if (
      target &&
      face(target) &&
      e.player === p &&
      e.cpuReviewRules?.mirrorWall !== false &&
      !trapNegated &&
      theirBack.some(x => enabled(x) && name(x) === 'Mirror Wall')
    ) {
      const reduced = Math.floor(combatPower(attacker, target) / 2),
        targetAtk = atk(target),
        targetDef = def(target);
      if (target.position & POS_FACEUP_ATTACK && reduced <= targetAtk) return HARD_VETO;
      if (!(target.position & POS_FACEUP_ATTACK) && !pierce(attacker) && reduced < targetDef) return HARD_VETO;
    }
    // Attacking a visible Defense Position monster without piercing cannot deal
    // damage. With higher DEF the attack costs LP; with equal DEF nothing happens
    // except handing the defender any battle trigger.
    if (
      target &&
      face(target) &&
      !(target.position & POS_FACEUP_ATTACK) &&
      !pierce(attacker) &&
      combatPower(attacker, target) <= def(target)
    )
      return HARD_VETO;
    // flag Dec 7 (a81aee84bb): once the attack is declared the Tribute is paid, so the target pick (hint 549) does not ask
    // for another one: every target scored -100000 and Panther Warrior hit the first, a 2700 Giant Rex, not the 1200 Momonga.
    const declared =
      e.selectionHint === 549 &&
      e.attacker &&
      e.attacker.controller === attacker.controller &&
      e.attacker.sequence === attacker.sequence;
    if (
      attackerName === 'Panther Warrior' &&
      !declared &&
      !drawbackOff(attacker) &&
      !own.some(c => pantherTributeAllowed(attacker, c, !target))
    )
      return HARD_VETO;
    // Jirai Gumo's attack is a coin toss that costs half our LP when lost. A stolen one attacked twice and halved our LP
    // twice for 2200 damage (deck trace, 2026-11-06): attack only for game or when the gain beats the expected loss.
    if (attackerName === 'Jirai Gumo' && enabled(attacker) && dmg < e.lp[1 - p]) {
      // A ready Second Coin Toss redoes a lost toss, so the loss chance is 1/4, not 1/2 (Sid T3 review, 2026-11-12: two
      // Jirai Gumo left an empty field unattacked).
      const gain = dmg + (target ? (combatPower(attacker, target) > power(target) ? targetValue(target) : 0) : 0);
      if (gain < e.lp[p] / (coinRedoReady() ? 8 : 4) + 500) return HARD_VETO;
    }
    if (
      target &&
      face(target) &&
      ((name(target) === 'The Hunter with 7 Weapons' && target.position & POS_FACEUP_ATTACK) ||
        attackerName === 'The Hunter with 7 Weapons') &&
      combatPower(attacker, target) <
        (target.position & POS_FACEUP_ATTACK ? combatPower(target, attacker) : def(target))
    )
      return HARD_VETO;
    const remembered = target && e.knownFieldCard?.(p, target),
      known = target && (face(target) ? target : remembered ? { ...target, code: remembered } : null);
    // Kelbek returns an attacker to its owner's hand after damage calculation.
    // Whenever its identity is known (face-up, or a remembered set card), take a
    // safe profitable battle elsewhere instead of handing the opponent a free bounce.
    // The look-ahead below must not repeat this check, or two Kelbeks recurse forever.
    if (
      !(ctx && ctx.alternativeCheck) &&
      known &&
      /monster that attacks this card returns to the hand|attacks this card is returned to/i.test(
        e.cards.get(known.code)?.desc || ''
      ) &&
      !(face(target) && target.is_disabled) &&
      effectsEnabled(1 - p) &&
      !(dmg > 0 && dmg >= e.lp[1 - p])
    ) {
      const alternative = enemy.some(
        other =>
          !same(other, target) &&
          face(other) &&
          combatPower(attacker, other) > power(other) &&
          attackScore(attacker, other, {
            dmg: battleDamage(Math.max(0, combatPower(attacker, other) - power(other))),
            alternativeCheck: true
          }) > VETO_LINE
      );
      if (alternative) return HARD_VETO;
    }
    const protectedByEffect =
      known && !target.is_disabled && effectsEnabled(target.controller ?? 1 - p) && battleProof(known, attacker);
    if (
      protectedByEffect &&
      dmg <= 0 &&
      !(
        pierce(attacker) &&
        target &&
        !(target.position & POS_FACEUP_ATTACK) &&
        atk(attacker) > (face(target) ? (target.defense ?? data(known).defense ?? 0) : hiddenDefense(target))
      )
    )
      return HARD_VETO; // hidden info Dec 1: a remembered Set card by its printed DEF
    // Dreamsprite moves every attack aimed at it onto another monster its controller picks, with no once-per-turn limit.
    // The CPU kept attacking a 300 ATK Dreamsprite with 4 monsters and was bounced into the best defender each time
    // (Discord, 2026-11-18). Attack it only when this attacker safely beats every other monster they control.
    if (
      !(ctx && ctx.alternativeCheck) &&
      known &&
      face(target) &&
      name(known) === 'Dreamsprite' &&
      enabled(target) &&
      !target.is_disabled &&
      effectsEnabled(target.controller ?? 1 - p)
    ) {
      const others = enemy.filter(other => !same(other, target));
      if (
        others.some(
          other =>
            combatPower(attacker, other) <= power(other) ||
            attackScore(attacker, other, { dmg: 0, alternativeCheck: true }) <= VETO_LINE
        )
      )
        return HARD_VETO;
    }

    // Reflect Bounder deals the attacking monster's ATK as effect damage. Do
    // not commit to an attack that would defeat the CPU before that damage is
    // resolved, even if the Bounder would also be destroyed in battle.
    if (
      known &&
      face(target) &&
      name(known) === 'Reflect Bounder' &&
      enabled(target) &&
      effectsEnabled(target.controller ?? 1 - p) &&
      burnDamage(combatPower(attacker, target)) >= e.lp[p]
    )
      return HARD_VETO;
    // Zoma the Spirit, destroyed by battle, deals the destroyer's ATK to its controller's opponent (flag Nov 30, ec5a948e:
    // a 1500 ATK Hyosube at 900 LP attacked it and lost the Duel).
    if (
      known &&
      face(target) &&
      name(known) === 'Zoma the Spirit' &&
      enabled(target) &&
      effectsEnabled(target.controller ?? 1 - p) &&
      combatPower(attacker, target) >
        (target.position & POS_FACEUP_ATTACK ? power(target) : (target.defense ?? data(known).defense ?? 0)) &&
      burnDamage(combatPower(attacker, target)) >= e.lp[p]
    )
      return HARD_VETO;
    // CPU sees the new relics (Dec 12). Funeral Pyre (600) and Inferno Crown (1000): their FIRE monster destroyed and sent to
    // the GY burns us, so never destroy one when that burn finishes us and the battle does not win first.
    if (
      target &&
      face(target) &&
      hasAttribute(target, 'FIRE') &&
      !(dmg > 0 && dmg >= e.lp[1 - p]) &&
      combatPower(attacker, target) > (target.position & POS_FACEUP_ATTACK ? power(target) : def(target)) &&
      !battleProof(target, attacker, p)
    ) {
      const side = target.controller ?? 1 - p,
        burn =
          600 * relics(side).filter(relicKey => relicKey === 'funeral_pyre').length +
          1000 * relics(side).filter(relicKey => relicKey === 'inferno_crown').length;
      if (burn && burnTaken(burn) >= e.lp[p]) return HARD_VETO;
    }
    // Riptide (once per Duel) and Maelstrom: their WATER monster destroyed by battle returns its destroyer to the hand. Prefer
    // another target; a Fusion or Tribute Summoned attacker loses most.
    if (
      target &&
      face(target) &&
      hasAttribute(target, 'WATER') &&
      !(dmg > 0 && dmg >= e.lp[1 - p]) &&
      (relic(target.controller ?? 1 - p, 'riptide') || relic(target.controller ?? 1 - p, 'maelstrom')) &&
      combatPower(attacker, target) > (target.position & POS_FACEUP_ATTACK ? power(target) : def(target))
    )
      score -= data(attacker).type & TYPE_FUSION_OR_RITUAL || lvl(attacker) >= 5 ? 1500 : 400;
    // Cat's Ear Tribe makes the original ATK of a monster battling it in its opponent's turn 200, so judge our attack with
    // that ATK. Three attacks into a 700 DEF Cat's Ear Tribe cost 1500 LP (behaviour flag 2026-11-19).
    if (
      known &&
      name(known) === "Cat's Ear Tribe" &&
      !target.is_disabled &&
      effectsEnabled(target.controller ?? 1 - p)
    ) {
      const original = Math.max(0, (swapOriginalStats(p) ? data(attacker).defense : data(attacker).attack) ?? 0),
        reduced = Math.max(0, 200 + combatPower(attacker, target) - original);
      if (reduced <= (face(target) ? power(target) : Math.max(0, data(known).defense ?? 0))) return HARD_VETO;
    }
    // Prickle Fairy turns its attacker to Defense Position after the battle: a 300 ATK wall is not worth that while another
    // target is open. Soul of Purity and Light hit it and left a 2400 ATK Granmarg alone (behaviour flag 2026-11-19).
    if (target && enabled(target) && name(target) === 'Prickle Fairy') score -= 1000;
    // Continuous Destruction Punch destroys an attacker that hits a higher DEF. An unknown Set monster is then a gamble while
    // a visible target is open: Cyber Raider died on a Set Prickle Fairy beside a 100 ATK Big Shield Gardna in Attack
    // Position (behaviour flag 2026-11-19).
    if (
      target &&
      !face(target) &&
      !trapNegated &&
      theirBack.some(x => enabled(x) && name(x) === 'Continuous Destruction Punch')
    ) {
      if (!known) score -= 1500;
      else if (Math.max(0, data(known).defense ?? 0) >= combatPower(attacker, target)) return HARD_VETO;
    }

    // flag Dec 8 (0b0bdea3): D.D. Warrior banishes itself and the monster it battled after damage calculation, like the Lady
    // (and without her choice): an equipped Queen's Knight attacked a face-up one and both were gone.
    if (
      known &&
      enabled(target) &&
      ['D.D. Assailant', 'D.D. Warrior Lady', 'D.D. Warrior'].includes(name(known)) &&
      !(dmg > 0 && dmg >= e.lp[1 - p]) &&
      atk(attacker) > atk(known)
    )
      return HARD_VETO;
    if (
      known &&
      name(known) === 'Yomi Ship' &&
      enabled(target) &&
      effectsEnabled(1 - p) &&
      !(dmg > 0 && dmg >= e.lp[1 - p]) &&
      atk(attacker) > atk(known) &&
      !['Dark Balter the Terrible', 'Dark Ruler Ha Des'].includes(attackerName)
    )
      return HARD_VETO;
    if (
      known &&
      name(known) === 'Relinquished' &&
      enabled(known) &&
      !relinquishedEquipped(known) &&
      target.position & POS_FACEUP_ATTACK &&
      atk(attacker) >= atk(known)
    )
      score += 16000;
    // Direct attackers swing first too: a Giant Orc that has attacked becomes Panther Warrior's cost (2026-11-28).
    if (
      attackerName === 'Panther Warrior' &&
      !drawbackOff(attacker) &&
      (prompt?.attacks || []).some(
        c =>
          !same(c, attacker) &&
          name(c) !== 'Panther Warrior' &&
          (enemy.length
            ? attackAllowed(c, false) && enemy.some(defender => face(defender) && atk(c) > power(defender))
            : attackAllowed(c, true) && atk(c) > 0)
      )
    )
      score -= 10000;
    if (attackerName === 'Airknight Parshath' && dmg > 0) score += 800;
    if (attackerName === 'Masked Sorcerer' && dmg > 0) score += 600;
    if (attackerName === 'White Magical Hat' && dmg > 0) score += q(1 - p, L.HAND).length > 0 ? 600 : 0;
    if (attackerName === 'Kycoo the Ghost Destroyer' && dmg > 0) score += 400;
    // hidden info Dec 1: only a monster the CPU can see or remembers counts as an Effect Monster here.
    if (attackerName === 'Dark Balter the Terrible' && known && data(known).type & TYPE_EFFECT) score += 500;
    if (attackerName === 'Fiend Skull Dragon' && target && !face(target)) score += 500;
    if (attackerName === 'Goblin Attack Force' && dmg <= 0 && !drawbackOff(attacker)) score -= 1500; // No Defense lock under Skill Drain (Sergei T3 deck review, 2026-11-30).
    if (attackerName === 'Panther Warrior' && dmg <= 0 && !drawbackOff(attacker)) score -= 2500;
    if (deckOutMode === 'race' && dmg > 0) score += Math.min(1000, 350 + dmg * 0.15);
    if (attackerName === 'The Bistro Butcher' && dmg > 0 && enabled(attacker) && dmg < e.lp[1 - p]) {
      const discard = back.some(x => enabled(x) && name(x) === "Robbin' Goblin"),
        punish = back.some(x => enabled(x) && name(x) === 'Magical Thorn');
      score += deckOut ? 100000 : -(discard ? (punish ? 300 : 800) : 1500);
    }
    if (attackerName === 'Slate Warrior' && dmg <= 0 && threat >= 2500) score += 10;
    // hidden info Dec 1 (Discord, Miles Parker): a Set monster's real DEF is not public. A piercing attacker read it here and
    // always picked the Set monster with the lowest DEF; it now uses the same guess as every other battle check.
    if (pierce(attacker) && target && !(target.position & POS_FACEUP_ATTACK))
      score += Math.max(
        0,
        atk(attacker) - (face(target) ? (target.defense ?? e.data[target.code]?.defense ?? 0) : hiddenDefense(target))
      );
    if (attackerName === 'Newdoria' && dmg <= 0 && target && power(target) > atk(attacker)) score += 50;
    return score;
  }
  // The CPU never attacks into a stronger monster to die on purpose (user, 2026-11-17): not Sangan or Witch of the
  // Black Forest (Set in Defense Position instead, preferSet), and not the battle floaters (Mystic Tomato, Giant Rat...).
  // Kept as a stub so the battle code's callers stay the same.
  function suicideScore() {
    return 0;
  }
  // Tribute choice adjustment for Tributing `c`: higher = pay it first, very negative = keep it. Used for Tribute Summons, Toons and Ritual/Fusion material.
  function tributeAdj(c) {
    const cardName = name(c);
    if (replayRule('wipe_tribute') && e.name(e.materialSubject) === 'Dark Dust Spirit' && face(c)) return 100000;
    // A Magical Scientist Fusion leaves at the End Phase anyway, like a borrowed monster (2026-11-22).
    if (borrowedMonster(c) || e.returnsAtEnd?.(c)) return 1000000;
    const subject = e.materialSubject && { code: e.materialSubject, controller: p, location: L.HAND };
    // A Tribute Set is judged by DEF, as tributeWorth does: by ATK a 0 ATK Labyrinth Wall was "weaker" than a 300 ATK Kuriboh
    // or a Set Mystic Tomato, so the Wall already on the field became the only Tribute it would pay, for another Labyrinth
    // Wall (user, Shadow Betting CPU duel, 2026-11-29).
    const keepsTribute =
      subject &&
      (e.materialSet
        ? Math.max(projectedAttack(subject), projectedDefense(subject)) < Math.max(atk(c), def(c))
        : projectedAttack(subject) < atk(c));
    if (keepsTribute && !(attackBlocked(c, p) && !attackBlocked(subject, p, true))) return -100000000;
    if (subject && effectsEnabled(p) && face(c) && BATTLEGUARD_PARTNER[e.name(e.materialSubject)] === cardName)
      return -100000000;
    // Daedalus deck review, 2026-11-30: never a face-up Levia-Dragon - Daedalus as the Tribute for another Daedalus (Araw).
    if (subject && face(c) && cardName === 'Levia-Dragon - Daedalus' && e.name(e.materialSubject) === cardName)
      return -100000000;
    if (cardName === 'Relinquished' && effectsEnabled(p)) return -1000000;
    let score = -Math.max(0, def(c) - atk(c)) - attackReadyValue(c);
    if (cardName === 'Zolga') score -= firePrincess ? 1000 : 500;
    if (cardName === 'Darklord Marie' || cardName === 'Magician of Black Chaos') score += 5000;
    // Fish Force deck review round 2, 2026-11-30b (Nazz): a Tribute for Orca Mega-Fortress of Darkness keeps the Torpedo Fish
    // (monster removal) or Cannonball Spear Shellfish (Spell/Trap removal) its effect Tributes next (Cannonball was paid 3 times
    // beside a Fiend Kraken and a Yomi Ship with their back row up); a face-up Star Boy is worth its 500 ATK on every WATER monster.
    if (
      subject &&
      e.name(e.materialSubject) === 'Orca Mega-Fortress of Darkness' &&
      ((cardName === 'Torpedo Fish' && enemy.length) || (cardName === 'Cannonball Spear Shellfish' && theirBack.length))
    )
      score -= 3000;
    if (cardName === 'Star Boy' && face(c) && enabled(c))
      score -=
        500 *
        (own.filter(x => !same(x, c) && face(x) && hasAttribute(x, 'WATER')).length +
          (subject && hasAttribute(subject, 'WATER') ? 1 : 0));
    // Creator of Chaos deck review, 2026-12-08 (game 35): our face-up Thousand-Eyes Restrict stops our own monsters
    // attacking. Beside a stronger monster of ours it is the Tribute to pay, so the lock ends (a Creator Incarnate was paid
    // and a 2800 Dark Magician of Chaos stayed idle beside the TER).
    if (
      cardName === 'Thousand-Eyes Restrict' &&
      face(c) &&
      enabled(c) &&
      own.some(x => !same(x, c) && face(x) && atk(x) > atk(c))
    )
      score += 3000;
    if (chaosPair && grave.length <= 6 && (hasAttribute(c, 'LIGHT') || hasAttribute(c, 'DARK'))) {
      const light = hasAttribute(c, 'LIGHT');
      if ((light && gyLight.length < 2) || (!light && gyDark.length < 2)) score += 3000;
    }
    return score;
  }
  // flag Dec 8: which card of our Deck an opponent's effect should take (higher = send it).
  function deckSendScore(c) {
    const deck = q(p, L.DECK),
      mons = [...hand, ...own, ...deck].filter(x => data(x).type & TYPE_MONSTER).map(name);
    const supports = x =>
      [...(e.cards.get(x.code)?.desc || '').matchAll(/"([^"]+)"/g)].some(([, quoted]) =>
        mons.some(monsterName => monsterName !== quoted && monsterName.includes(quoted))
      );
    const keep =
      supports(c) || (name(c) === 'Terraforming' && deck.some(x => data(x).type & TYPE_FIELD && supports(x)));
    return deck.filter(x => name(x) === name(c)).length * 100 - (keep ? 5000 : 0);
  }
  // Score for picking `cand` when the effect of the card named `effectName` asks for a target or a card to select: higher = pick it first, very negative = never. `info` is optional prompt context (the candidate list, Graveyard flags). Huge function: card-specific rules for each effect first, then generic removal, Tribute and cost rules.
  function targetScore(effectName, cand, info) {
    if (effectName === 'Ready for Intercepting') effectName = 'Book of Moon';
    const candidateName = name(cand),
      source = e.effect || [...hand, ...back, ...own].find(x => name(x) === effectName) || null;
    // flag Dec 7 (71311fd056): A Man with Wdjat looked again at the Set Gravekeeper's Spy it had already seen and left the
    // unseen Magician of Faith. An effect that only looks at a Set card of theirs picks one we have not seen yet.
    if (
      cand.controller !== p &&
      (cand.location === L.MZONE || cand.location === L.SZONE) &&
      /look at (?:1|one) (?:Set|face-down) card|Set card[^.]*\. Pick it up and look at it/i.test(
        e.cards.get(source?.code)?.desc || ''
      )
    )
      return (e.knownFieldCard?.(p, cand) ? 0 : 10000) + (cand.location === L.MZONE ? 100 : 0);
    // Lava Golem deck review, 2026-11-30: our removal and position changes skip the Lava Golem burning them while another of
    // their monsters can be chosen (Swarm of Scarabs, which targets by ATK, destroyed it at their 1000 LP: deck trace game 03).
    // Taking control of it (Change of Heart...) keeps its own rules.
    if (
      cand.location === L.MZONE &&
      burningGolem(enemy.find(x => same(x, cand)) || cand) &&
      !['Change of Heart', 'Brain Control', 'Snatch Steal'].includes(effectName) &&
      (info?.cands || []).some(x => x.controller !== p && x.location === L.MZONE && !same(x, cand))
    )
      return -500000000;
    // Lava Golem deck review, 2026-11-30: Book of Taiyou flips taiyouTarget; Emergency Provisions sends provisionsFodder only.
    // Last Will takes a Rescue Cat from the Deck when its two Beasts finish them, or nearly on an empty field of theirs
    // (cpu-combos rescueCatFinish). It took Giant Rat 30 of 30 times, so the Rescue Cat OTK never happened (Rescue Cat OTK
    // deck review, 2026-11-30); a Cat taken for a trade into two monsters lost the board, so otherwise the usual pick.
    if (
      effectName === 'Last Will' &&
      cand.controller === p &&
      cand.location === L.DECK &&
      candidateName === 'Rescue Cat' &&
      combos.rescueCatFinish()
    )
      return 1000000;
    // Cats deck review, 2026-12-08 (Xaddgx): Last Will takes Hand of Nephthys while Sacred Phoenix of Nephthys is in the hand or
    // Deck and another monster of ours can be Tributed with it (Rescue Cat's Beasts): Rescue Cat > Last Will > Hand > Phoenix.
    if (
      effectName === 'Last Will' &&
      cand.controller === p &&
      cand.location === L.DECK &&
      candidateName === 'Hand of Nephthys' &&
      effectsEnabled(p) &&
      own.length >= 1 &&
      own.length <= 3 &&
      [...hand, ...q(p, L.DECK)].some(x => name(x) === 'Sacred Phoenix of Nephthys')
    )
      return 900000;
    // Dark Cat with White Tail also returns one monster of ours: one that dies at the End Phase or is borrowed, else the Cat
    // itself (to flip it again), else the cheapest (Cats deck review, 2026-12-08).
    if (effectName === 'Dark Cat with White Tail' && cand.controller === p && cand.location === L.MZONE)
      return (
        (e.returnsAtEnd?.(cand) || borrowedMonster(cand)
          ? 30000
          : candidateName === 'Dark Cat with White Tail'
            ? 20000
            : 0) - targetValue(cand)
      );
    // flag Dec 8 (e1decb42): Vampire Lady (their effect) made us send a Spell from our Deck to the GY. Every candidate scored
    // the same, so an Archfiend deck at 750 LP sent Pandemonium. Keep what our own monsters' archetype needs (a card whose text
    // names "X" that our monsters' names contain, or Terraforming while such a Field Spell is left), send spare copies first.
    if (
      e.effect &&
      e.effect.player !== p &&
      cand.controller === p &&
      cand.location === L.DECK &&
      (info?.cands || []).every(x => x.controller === p && x.location === L.DECK)
    )
      return deckSendScore(cand);
    if (effectName === 'Book of Taiyou') {
      const taiyou = taiyouTarget();
      return taiyou && same(cand, taiyou) ? 1000 : cand.controller === p ? 0 : -1000000;
    }
    // Primal Seed takes back our two best banished cards (primalSeedPick; D.D. Warrior Lady deck review, 2026-12-08).
    if (effectName === 'Primal Seed' && cand.location === L.REMOVED)
      return cand.controller === p ? 10000 + primalSeedPick(cand) : -1000000;
    // Caius the Shadow Monarch (no rule before) banishes their best card, a DARK monster first when its 1000 damage finishes
    // them, never a card of ours, nor the Lava Golem burning them (targetValue). Ours only for the win: a face-up DARK
    // monster of ours (Caius itself) burns their last 1000 LP (D.D. Warrior Lady deck review, 2026-12-08).
    if (effectName === 'Caius the Shadow Monarch' && [L.MZONE, L.SZONE].includes(cand.location)) {
      if (cand.controller === p)
        return cand.location === L.MZONE &&
          face(cand) &&
          hasAttribute(cand, 'DARK') &&
          e.lp[1 - p] <= 1000 &&
          burnDamage(1000) >= e.lp[1 - p]
          ? 99000
          : -1000000;
      const dark = cand.location === L.MZONE && face(cand) && hasAttribute(cand, 'DARK');
      return (
        (dark && e.lp[1 - p] <= 1000 ? 100000 : 0) +
        (cand.location === L.MZONE ? targetValue(cand) : backValue(cand)) +
        (dark ? 1000 : 0)
      );
    }
    if (effectName === 'Emergency Provisions' && cand.controller === p && cand.location === L.SZONE) {
      const src = back.find(x => name(x) === effectName && face(x)) || source;
      return provisionsFodder(src).some(x => same(x, cand)) ? 1000 + backValue(cand) : -1000;
    }
    // Any destroy effect picks a Spell/Trap that cannot be destroyed now (relic or its own protection) last, before deck
    // rules and per-card rules (flag 488d57f8, 2026-11-29: Mystical Space Typhoon on a Toon World that Toon Kingdom keeps).
    if (
      cand.location === L.SZONE &&
      (backRemoval.has(effectName) ||
        ['Raigeki Break', 'Swarm of Locusts', 'Mobius the Frost Monarch'].includes(effectName) ||
        /\bdestroy/i.test(e.cards.get(source?.code)?.desc || '')) &&
      effectShielded(cand)
    )
      return -900000000;
    // flag Dec 7 (41517e2f0b): their face-up card that burns us when it goes to the GY (Black Pendant, 500) is never the pick
    // when that burn finishes us: Dust Tornado took it at 100 LP and lost the Duel.
    if (cand.location === L.SZONE && cand.controller !== p && face(cand) && leaveBurn(cand) >= e.lp[p])
      return -950000000;
    // Daedalus deck review, 2026-11-30: Aqua Spirit's Standby Phase switch (aquaSpiritScore), and the GY WATER monsters
    // Fenrir and Aqua Spirit banish to come out (waterBanishScore, asked by duel.js).
    if (effectName === 'Aqua Spirit' && cand.location === L.MZONE)
      return cand.controller === p ? NEVER_TARGET : aquaSpiritScore(enemy.find(x => same(x, cand)) || cand);
    if ((effectName === 'Fenrir' || effectName === 'Aqua Spirit') && cand.location === L.GRAVE)
      return cand.controller === p ? waterBanishScore(cand) : NEVER_TARGET;
    // Gravekeeper's Assailant switches the monster it is attacking (its activation rule checks that target).
    if (effectName === "Gravekeeper's Assailant") return same(cand, e.attackTarget) ? 100000 : NEVER_TARGET;
    // Shrink (Paul McGregor deck review, 2026-11-28): their monster in this battle (the activation rule checked it), else
    // their strongest; never ours.
    if (effectName === 'Shrink')
      return cand.controller === p
        ? NEVER_TARGET
        : same(cand, e.attackCard) || same(cand, e.attackTarget)
          ? 100000
          : 1000 + atk(cand);
    // Catnipped Kitty (Animal March review, 2026-11-29): their face-up Defense Position monster with the highest DEF.
    if (effectName === 'Catnipped Kitty')
      return cand.controller === p
        ? NEVER_TARGET
        : (face(cand) && !(cand.position & POS_FACEUP_ATTACK) ? 100000 : 0) + def(cand);
    // Only a monster Soul Exchange affects: both copies went on a Silent Magician LV8 (unaffected by Spells), so the
    // Tribute Summon it was for never came (Fairy deck trace, 2026-11-21).
    // Soul Hunter deck review, 2026-12-08: Soul Taker destroys their most valuable face-up monster; Soul Demolition banishes
    // their best GY monster; Soul Reversal tops our best Flip monster; Beast Soul Swap saves the threatened Beast and brings
    // back the strongest Beast of its Level from the hand.
    if (effectName === 'Soul Taker')
      return cand.controller === p || cand.location !== L.MZONE ? HARD_VETO : 30000 + targetValue(cand);
    if (effectName === 'Soul Demolition')
      return cand.controller === p
        ? HARD_VETO
        : 30000 + (cand.location === L.GRAVE ? Math.max(atk(cand), def(cand)) : 0);
    if (effectName === 'Soul Reversal')
      return cand.controller === p && cand.location === L.GRAVE
        ? ({ 'Cyber Jar': 3000, 'Morphing Jar': 2500 }[candidateName] || 1000) + atk(cand)
        : HARD_VETO;
    if (effectName === 'Beast Soul Swap') {
      if (cand.location === L.HAND) return 30000 + power(cand);
      if (cand.controller !== p) return HARD_VETO;
      const aimed =
        (e.activeChain || []).some(
          link => !link.inactive && link.player !== p && (link.targets || []).some(target => same(target, cand))
        ) || same(cand, e.attackTarget);
      return (aimed ? 50000 : 0) + targetValue(cand);
    }
    // Soul Hunter deck review, 2026-12-08: plus what Metamorphosis in hand makes of it (a Level our Extra Deck matches).
    if (effectName === 'Soul Exchange') {
      if (cand.controller === p) return HARD_VETO;
      const live = enemy.find(x => same(x, cand)) || cand;
      return (
        (removalAffects(source, live, effectName, { destroy: false, targeting: true }) ? 30000 : 0) +
        targetValue(cand) +
        combos.soulMetaWorth(live)
      );
    }
    // Ancient Lamp (Lamp deck review, 2026-11-22): their attacker fights the monster we pick instead, and every outcome
    // is theirs to lose. Pick the fight that costs them most: the attacker dies against a stronger Attack Position
    // monster, or it destroys their most valuable one; the battle damage goes to them either way.
    if (effectName === 'Ancient Lamp' && e.cpuReviewRules?.lamp !== false) {
      if (cand.controller === p) return HARD_VETO;
      const attacker = enemy.find(x => same(x, e.attackCard)) || e.attackCard,
        target = enemy.find(x => same(x, cand)) || cand;
      if (!attacker) return targetValue(target);
      const hit = Math.max(0, atk(attacker)),
        guard = power(target),
        attackPosition = !!(target.position & POS_FACEUP_ATTACK);
      const targetDies =
          (hit > guard || (attackPosition && hit === guard && hit > 0)) && !battleProof(target, attacker),
        attackerDies = attackPosition && (guard > hit || (guard === hit && hit > 0)) && !battleProof(attacker, target);
      return (
        20000 +
        (targetDies ? targetValue(target) : 0) +
        (attackerDies ? targetValue(attacker) : 0) +
        (attackPosition ? Math.abs(hit - guard) : Math.max(0, guard - hit))
      );
    }
    // Freed the Brave Wanderer (2026-11-21): banish the cheapest LIGHT monsters from the GY, never our field, and
    // destroy their strongest monster, never ours (the target may be on either field).
    if (effectName === 'Freed the Brave Wanderer')
      return cand.location === L.GRAVE
        ? 5000 - expendable(cand)
        : cand.controller !== p
          ? 20000 + targetValue(cand)
          : HARD_VETO - targetValue(cand);
    // T4 review (2026-11-24): Chaos Sorcerer banishes and Shield Crush destroys any monster on the field: theirs, never ours.
    if (effectName === 'Chaos Sorcerer' || effectName === 'Shield Crush') {
      if (cand.controller === p) return NEVER_TARGET;
      const live = enemy.find(x => same(x, cand)) || cand;
      return reservedForRemoval(live) ? -100000000 : 20000 + targetValue(live);
    }
    if (effectName === 'Cyber Raider')
      return cand.controller !== p ? 1000 : candidateName === 'Amplifier' ? HARD_VETO : -1000;
    // The Creator (Creator of Chaos deck review, 2026-12-08): the card sent from the hand is the cheapest one (handLoss; the
    // generic pick sent the highest ATK card), and the monster revived is our strongest, a Creator Incarnate counting as the
    // Creator in hand it brings out. A Chaos Sorcerer or Black Luster Soldier that our GY's LIGHT and DARK monsters can
    // summon now is a free 2300/3000 body: it was sent instead of a second The Creator (deck trace game 08).
    if (effectName === 'The Creator') {
      if (cand.controller !== p) return -1000000;
      const chaosReady =
        (candidateName === 'Chaos Sorcerer' || candidateName === 'Black Luster Soldier - Envoy of the Beginning') &&
        grave.some(x => data(x).type & TYPE_MONSTER && hasAttribute(x, 'LIGHT')) &&
        grave.some(x => data(x).type & TYPE_MONSTER && hasAttribute(x, 'DARK'));
      if (cand.location === L.HAND) return -handLoss(cand) - (chaosReady ? 1500 : 0);
      return (
        20000 +
        Math.max(0, projectedAttack(cand)) +
        (candidateName === 'The Creator Incarnate' && hand.some(x => name(x) === 'The Creator') ? 700 : 0)
      );
    }
    if (effectName === 'Metamorphosis') {
      if (cand.location === L.EXTRA)
        return (
          30000 +
          (candidateName === 'Thousand-Eyes Restrict'
            ? Math.max(0, ...enemy.filter(face).map(atk))
            : projectedAttack(cand))
        );
      // Their monster under our Soul Exchange is the planned body too: the core lets the cost Tribute any of ours as well, and
      // our Lord of the Lamp went instead of the exchanged Millennium Shield (Soul Hunter deck review, 2026-12-08, game 04).
      return same(cand, combos.metamorphosisPick()?.body) ? 50000 : HARD_VETO;
    }
    if (effectName === 'De-Fusion') {
      if (!(data(cand).type & TYPE_FUSION) || !face(cand)) return HARD_VETO;
      if (cand.controller === p) {
        const threatened = (e.activeChain || []).some(
          link => link.player !== p && !link.inactive && (link.targets || []).some(target => same(target, cand))
        );
        return threatened ? 50000 + targetValue(cand) : HARD_VETO;
      }
      return 30000 + targetValue(cand);
    }
    if (effectName === 'Kunai with Chain') {
      if (cand.controller !== p || cand.location !== L.MZONE) return HARD_VETO;
      // The monster in the battle takes it; with the attack stopped, the strongest attacker we have.
      const fighting =
        e.attackCard?.controller === p
          ? e.attackCard
          : e.inDamageStep || e.phase === PHASE_DAMAGE || e.phase === PHASE_DAMAGE_CAL
            ? e.attackTarget
            : null;
      return (same(cand, fighting) ? 100000 : 0) + (cand.position & POS_FACEUP_ATTACK ? 50000 : 0) + atk(cand);
    }
    if (effectName === 'Vampire Genesis' && cand.location === L.GRAVE)
      return cand.controller === p ? 50000 + projectedAttack(cand) : NEVER_TARGET;
    if (effectName === 'Ultra Evolution Pill') {
      if (cand.controller === p && cand.location === L.MZONE)
        return reptile(own.find(x => same(x, cand)) || cand)
          ? 100000 - pillTributeCost(own.find(x => same(x, cand)) || cand)
          : NEVER_TARGET;
      return cand.controller === p && cand.location === L.HAND && dinosaur(cand)
        ? 50000 + projectedAttack(cand)
        : NEVER_TARGET;
    }
    // Soul Release picks (each non-negative pick is banished): one Giant Rex of ours, our cheap Dinosaurs to grow it,
    // and the opponent's revival targets; never our big Dinosaurs or anything else of ours.
    if (effectName === 'Soul Release') {
      if (cand.location !== L.GRAVE) return -1000000;
      if (cand.controller === p) {
        const rexes = grave.filter(x => name(x) === 'Giant Rex');
        if (candidateName === 'Giant Rex') return same(cand, rexes[0]) ? 100000 : HARD_VETO;
        return rexes.length && data(cand).type & TYPE_MONSTER && dinosaur(cand) && atk(cand) <= 1600
          ? 10000 + atk(cand)
          : HARD_VETO;
      }
      return data(cand).type & TYPE_MONSTER && atk(cand) >= 1500 ? 30000 + atk(cand) : HARD_VETO;
    }
    // Snipe Hunter destroys any card on the field: the opponent's most valuable one, never ours.
    if (effectName === 'Snipe Hunter' && [L.MZONE, L.SZONE].includes(cand.location)) {
      if (cand.controller === p) return NEVER_TARGET;
      const live = [...enemy, ...theirBack].find(x => same(x, cand));
      if (
        !live ||
        (live.location === L.MZONE && !removalAffects(source, live, effectName, { destroy: true, targeting: true })) ||
        reservedForRemoval(live)
      )
        return NEVER_TARGET;
      // Same pool as the decision to shoot: a monster we already beat in battle comes last.
      const hunter = own.find(x => name(x) === 'Snipe Hunter') || source;
      // flag Dec 1 (391bf92680): scored like the decision to shoot (snipeWorth), so the Set wall to lethal comes first.
      return (snipeTargets(hunter).some(x => same(x, live)) ? 20000 : 1000) + snipeWorth(live);
    }
    // Catapult Turtle is only activated for lethal (activationValue): Tribute the monster with the most ATK, not ourselves.
    if (effectName === 'Catapult Turtle' && cand.location === L.MZONE && cand.controller === p)
      return candidateName === 'Catapult Turtle' ? HARD_VETO : atk(own.find(x => same(x, cand)) || cand);
    if (effectName === 'Amazoness Spellcaster' && cand.location === L.MZONE) {
      const pick = spellcasterPick();
      return pick && (same(cand, pick.ours) || same(cand, pick.theirs))
        ? 100000
        : cand.controller === p
          ? HARD_VETO
          : 10000 + atk(cand);
    }
    // Reaper of the Cards' FLIP picks a Set card or a face-up Trap in either Spell & Trap Zone and destroys it only if
    // it is a Trap (PaniK T2 review, 2026-11-19): the opponent's face-up Trap first (a sure hit), then their Set cards
    // by value; ours only when nothing else is there, a Spell (which survives) before a Trap.
    if (effectName === 'Reaper of the Cards' && cand.location === L.SZONE) {
      if (cand.controller === p) {
        const live = back.find(x => same(x, cand)) || cand;
        return data(live).type & TYPE_TRAP ? NEVER_TARGET : HARD_VETO;
      }
      const live = theirBack.find(x => same(x, cand)) || cand;
      return (face(live) ? 30000 : 20000) + backValue(live);
    }
    // Blast with Chain's trigger destroys any card on the field (HINTMSG_DESTROY): never one of ours.
    if (effectName === 'Blast with Chain' && e.selectionHint === 502) {
      if (cand.controller === p) return NEVER_TARGET;
      const live = [...enemy, ...theirBack].find(x => same(x, cand)) || cand;
      return 20000 + (live.location === L.MZONE ? targetValue(live) : backValue(live));
    }
    // Rare Metalmorph: our Machine that the Spell targets, then the one in battle, then the strongest attacker; a Gradius
    // counts once more for each Gradius' Option copying it (Vagabond deck review, 2026-11-29).
    if (effectName === 'Rare Metalmorph') {
      cand = own.find(x => same(x, cand)) || cand;
      if (cand.controller !== p || cand.location !== L.MZONE || name(cand) === "Gradius' Option") return HARD_VETO;
      const link = (e.activeChain || []).filter(link => !link.inactive && link.player === 1 - p).at(-1),
        fighting =
          e.attackCard?.controller === p ? e.attackCard : e.attackTarget?.controller === p ? e.attackTarget : null;
      return (
        ((link?.targets || []).some(target => same(target, cand)) ? 200000 : 0) +
        (same(cand, fighting) ? 100000 : 0) +
        (cand.position & POS_FACEUP_ATTACK ? 50000 : 0) +
        atk(cand) * (1 + optionShare(cand))
      );
    }
    // Covering Fire: our strongest other face-up monster lends its ATK to the attacked one.
    if (effectName === 'Covering Fire') {
      cand = own.find(x => same(x, cand)) || cand;
      return cand.controller === p && cand.location === L.MZONE && !same(cand, e.attackTarget)
        ? 20000 + atk(cand)
        : HARD_VETO;
    }
    // Flint: their strongest monster that can still attack (Vagabond deck review, 2026-11-29). Its re-equip trigger also uses
    // this; when only our monsters are left it takes the weakest.
    if (effectName === 'Flint' && cand.location === L.MZONE) {
      if (cand.controller === p) {
        const mine = own.find(x => same(x, cand)) || cand;
        return -20000 - atk(mine) + (mine.position & POS_FACEUP_ATTACK ? 0 : 2000);
      } // Ours only when forced: one that is not attacking anyway.
      const live = enemy.find(x => same(x, cand)) || cand;
      return (
        20000 +
        atk(live) +
        (live.position & POS_FACEUP_ATTACK ? 500 : 0) -
        (attackBlocked(live, 1 - p) ? 5000 : 0) -
        ([...back, ...theirBack].some(
          backCard => name(backCard) === 'Flint' && same(backCard.equipCard || backCard.equip_card, live)
        )
          ? 8000
          : 0)
      );
    }
    // Metalmorph can equip either side's monster, Blast with Chain only ours: the one in the battle takes it.
    if (effectName === 'Metalmorph' || effectName === 'Blast with Chain') {
      if (cand.controller !== p || cand.location !== L.MZONE) return HARD_VETO;
      const fighting =
        e.attackCard?.controller === p ? e.attackCard : e.attackTarget?.controller === p ? e.attackTarget : null;
      return (same(cand, fighting) ? 100000 : 0) + (cand.position & POS_FACEUP_ATTACK ? 50000 : 0) + atk(cand);
    }
    if (effectName === 'Michizure') {
      const liveTarget =
        cand.location === L.MZONE && cand.controller !== p ? enemy.find(x => same(x, cand)) || cand : null;
      return liveTarget && removalAffects(source, liveTarget, effectName) ? 30000 + targetValue(liveTarget) : HARD_VETO;
    }
    if (effectName === 'Monster Reincarnation') {
      if (
        cand.controller !== p ||
        cand.location !== L.GRAVE ||
        !(data(cand).type & TYPE_MONSTER) ||
        exodiaPieces.has(cand.code) ||
        hand.some(x => name(x) === candidateName)
      )
        return NEVER_TARGET;
      const projected =
        candidateName === 'Slifer the Sky Dragon'
          ? 1000 * hand.length
          : projectedAttack({ ...cand, controller: p, location: L.HAND });
      const god = egyptianGods.has(candidateName) ? 2200 : 0;
      const tributeBody = hand.some(x => egyptianGods.has(name(x))) && own.length < 3 && lvl(cand) <= 4 ? 1000 : 0;
      const reusableEffect = [
        'Cyber Jar',
        'Marshmallon',
        'Spirit Reaper',
        'Nimble Momonga',
        'Bubonic Vermin',
        'Revival Jam'
      ].includes(candidateName)
        ? danger || own.length < 2
          ? 1400
          : 650
        : 0;
      return (
        30000 +
        projected +
        god +
        tributeBody +
        reusableEffect +
        Math.min(900, effectThreat(cand) * 0.35) +
        (summonUtility(cand) ? 500 : 0)
      );
    }
    if (effectName === 'Back to Square One' && cand.location === L.MZONE) {
      const live = enemy.find(x => same(x, cand)) || cand;
      return cand.controller !== p
        ? (removalAffects(source, live, effectName, { destroy: false, targeting: true }) ? 20000 : -500000) +
            (source && !squareOneTargets(source).some(x => same(x, live)) ? -10000 : 0) +
            targetValue(live)
        : -1000000;
    }
    if (effectName === 'Megarock Dragon' && cand.location === L.GRAVE && race(cand) === 'Rock')
      return -Math.max(atk(cand), def(cand));
    if (effectName === 'Magical Scientist' && cand.controller === p && cand.location === L.EXTRA)
      return scientistFusionScore(cand);
    // Thousand-Eyes Restrict takes the printed ATK/DEF of a face-up monster only, 0 from a Set one (Relinquished deck review, 2026-11-30).
    if (effectName === 'Thousand-Eyes Restrict' && cand.controller !== p && cand.location === L.MZONE) {
      const live = enemy.find(x => same(x, cand)) || cand;
      return reservedForRemoval(cand)
        ? -1000000
        : 20000 + targetValue(cand) + (face(live) ? Math.max(0, data(live).attack ?? 0) : 0);
    }
    if (effectName === 'Ryu-Kishin Clown' && cand.location === L.MZONE) {
      const target = q(cand.controller, L.MZONE).find(x => same(x, cand));
      if (!target || !face(target)) return -1000000;
      const attack = atk(target),
        defense = def(target);
      if (cand.controller !== p) {
        if (target.position & POS_FACEUP_ATTACK) return 10000 + attack - defense; // Hide an attacker rather than expose a stronger defender.
        const attackers = own.filter(
          attacker => face(attacker) && attacker.position & POS_FACEUP_ATTACK && attackAllowed(attacker, false)
        );
        const strongest = Math.max(0, ...attackers.map(attacker => combatPower(attacker, target)));
        if (e.player !== p || battleLocked || strongest <= attack) return -1000000;
        return 20000 + Math.max(0, defense - attack) + battleDamage(strongest - attack);
      }
      if (target.position & POS_FACEUP_ATTACK) return 1000 + defense - attack;
      return attack > Math.max(0, ...enemy.filter(face).map(power)) && !attackBlocked(target, p)
        ? 5000 + attack
        : -10000;
    }

    if (
      ['Sonic Bird', 'Manju of the Ten Thousand Hands', 'Senju of the Thousand Hands'].includes(effectName) &&
      cand.controller === p &&
      cand.location === L.DECK
    ) {
      const ritualMonster = x => !!(data(x).type & TYPE_MONSTER) && !!(data(x).type & TYPE_RITUAL),
        ritualSpell = x => !!(data(x).type & TYPE_SPELL) && !!(data(x).type & TYPE_RITUAL);
      // Zorc deck review, 2026-11-30 (Araw): with a Dark Master - Zorc for every Contract with the Dark Master in hand, Senju
      // and Manju fetch The Masked Beast (no Curse of the Masked Beast in hand) as the Ritual's 8 Levels instead of another Zorc.
      if (effectName !== 'Sonic Bird' && candidateName === 'The Masked Beast') {
        const held = cardName => hand.filter(x => name(x) === cardName).length,
          contracts = held('Contract with the Dark Master');
        if (contracts && held('Dark Master - Zorc') >= contracts && !held('Curse of the Masked Beast')) return 60000;
      }
      const matches = matchesRitual;
      const isMonster = ritualMonster(cand),
        partners = hand.filter(x =>
          isMonster ? ritualSpell(x) && matches(x, cand) : ritualMonster(x) && matches(cand, x)
        );
      const duplicate = hand.filter(x => name(x) === candidateName).length;
      const ready = partners.some(partner =>
        ritualMaterialReady(isMonster ? partner : cand, isMonster ? cand : partner)
      )
        ? 1
        : 0;
      const future = [...q(p, L.DECK), ...hand].some(x =>
        isMonster ? ritualSpell(x) && matches(x, cand) : ritualMonster(x) && matches(cand, x)
      );
      return (
        (partners.length ? 30000 : future ? 4000 : 0) +
        ready * 20000 -
        duplicate * 12000 +
        (isMonster ? Math.min(4000, projectedAttack(cand)) : 0)
      );
    }
    if (hostileEquips.has(effectName) && cand.location === L.MZONE && equipBreaker(cand)) return NEVER_TARGET; // flag Dec 8: Gearfried breaks it
    if (effectName === 'Ekibyo Drakmord' && e.cpuReviewRules?.ekibyo !== false)
      return cand.controller !== p && cand.location === L.MZONE && !attackBlocked(cand, 1 - p)
        ? 20000 + atk(cand)
        : NEVER_TARGET;
    if (['Spirit Ryu', 'Gray Wing'].includes(effectName) && cand.controller === p && cand.location === L.HAND)
      return -expendable(cand);
    if (effectName === 'Toon Table of Contents' && cand.controller === p && cand.location === L.DECK) {
      if (candidateName === 'Toon World')
        return !toonWorld &&
          e.lp[p] > 1000 &&
          hand.some(
            x =>
              data(x).type & TYPE_MONSTER &&
              name(x).includes('Toon') &&
              !['Toon Cannon Soldier', 'Toon Gemini Elf', 'Toon Masked Sorcerer', 'Toon Goblin Attack Force'].includes(
                name(x)
              )
          )
          ? 50000
          : -1000;
      const monster = !!(data(cand).type & TYPE_MONSTER),
        requiresWorld = ![
          'Toon Cannon Soldier',
          'Toon Gemini Elf',
          'Toon Masked Sorcerer',
          'Toon Goblin Attack Force'
        ].includes(candidateName);
      if (!monster) return 1000;
      const tributes = effectiveLevel(cand, true) > 6 ? 2 : effectiveLevel(cand, true) > 4 ? 1 : 0;
      const playable =
        (!requiresWorld || toonWorld) &&
        own.filter(x => name(x) !== 'Relinquished').length >= tributes &&
        own.length < 5 + tributes;
      return (
        (playable ? 20000 : 0) +
        projectedAttack(cand) -
        tributes * 800 -
        (hand.some(x => name(x) === candidateName) ? 1500 : 0)
      );
    }
    if (
      ['Cannon Soldier', 'Toon Cannon Soldier'].includes(effectName) &&
      cand.controller === p &&
      cand.location === L.MZONE
    )
      return (candidateName === effectName ? -50000 : 0) - expendable(cand);
    const fxText = e.cards.get(e.effect?.code)?.desc || '';
    const selfRemoval =
      effectName === candidateName &&
      cand.controller === p &&
      [L.MZONE, L.SZONE].includes(cand.location) &&
      /destroy|banish|return.*hand/i.test(fxText);
    const usefulCost =
      e.selectionHint === 500 ||
      /tribute this card|banish this card from your|destroy this card,? and if you do|return this card to (?:the|your) hand.*(?:Special Summon|draw)/i.test(
        fxText
      );
    if (selfRemoval && !usefulCost) return NEVER_TARGET;
    if (effectName === 'Black Luster Soldier - Envoy of the Beginning' && cand.location === L.MZONE)
      return cand.controller !== p ? 30000 + targetValue(cand) : -999000000 - atk(cand);

    if (effectName === 'Block Attack')
      return cand.controller !== p && blockAttackUseful(cand) ? 20000 + atk(cand) : NEVER_TARGET;
    if (effectName === 'Acid Trap Hole')
      return cand.controller !== p && cand.location === L.MZONE ? 20000 + targetValue(cand) : NEVER_TARGET;
    if (effectName === 'Temple of the Kings' && [L.HAND, L.DECK, L.EXTRA].includes(cand.location))
      return cand.controller === p && candidateName !== 'Mystical Beast of Serket'
        ? templeSummonValue(cand)
        : NEVER_TARGET;

    if (['Unity', 'The Reliable Guardian'].includes(effectName))
      return cand.controller !== p
        ? NEVER_TARGET
        : same(cand, e.attackTarget)
          ? 100000
          : 1000 +
            (own.find(x => same(x, cand))?.position & POS_DEFENSE ? 2000 : 0) +
            (own.find(x => same(x, cand))?.defense ?? 0);
    if (effectName === 'Mobius the Frost Monarch')
      return cand.controller !== p ? 20000 + backValue(cand) : NEVER_TARGET;
    if (effectName === 'Castle Walls') {
      const defender = castleWallsDefender();
      return cand.controller !== p
        ? NEVER_TARGET
        : defender && same(cand, defender)
          ? 100000
          : 1000 + (own.find(x => same(x, cand))?.defense ?? 0);
    }
    if (['Reinforcements', 'Rush Recklessly', 'Deal of Phantom'].includes(effectName))
      return cand.controller !== p
        ? NEVER_TARGET
        : same(cand, e.attackCard) || same(cand, e.attackTarget)
          ? 100000
          : 1000 + atk(cand);
    // Order to Charge Tributes our cheapest Normal Monster (the generic pick took our strongest) and destroys the monster
    // its rule judged; Silent Doom revives our best wall (deck trace, 2026-11-17).
    // Order to Smash Tributes our cheapest Level 2 Normal Monster that no link of ours already targets (2026-11-28).
    if (effectName === 'Order to Smash' && cand.location === L.MZONE && cand.controller === p) {
      const live = own.find(x => same(x, cand)) || cand;
      return smashFodder().some(x => same(x, live)) ? 50000 - expendable(live) : NEVER_TARGET;
    }
    if (effectName === 'Order to Charge' && cand.location === L.MZONE) {
      if (cand.controller === p) {
        const live = own.find(x => same(x, cand)) || cand;
        return chargeFodder().some(x => same(x, live)) ? 50000 - chargeCost(live) : NEVER_TARGET;
      }
      const live = enemy.find(x => same(x, cand)) || cand,
        prey = chargePrey(source || { code: cand.code, controller: p });
      return (same(live, prey) ? 100000 : 0) + 20000 + targetValue(live);
    }
    if (effectName === 'Silent Doom')
      return cand.controller === p && cand.location === L.GRAVE && normalMonster(cand) && specialOk(cand)
        ? 30000 + def(cand)
        : NEVER_TARGET;
    // Discord 2026-12-08 (TimeLord): any "take control" effect skips a monster it cannot affect.
    if (
      cand.controller !== p &&
      cand.location === L.MZONE &&
      source &&
      /take control/i.test(e.cards.get(source.code)?.desc || '')
    ) {
      const live = enemy.find(x => same(x, cand)) || cand;
      if (face(live) && !removalAffects(source, live, effectName, { destroy: false, targeting: true }))
        return NEVER_TARGET;
    }
    if (['Change of Heart', 'Brain Control'].includes(effectName))
      return cand.controller !== p
        ? temporaryControlValue(enemy.find(x => same(x, cand)) || cand, effectName)
        : NEVER_TARGET;
    if (effectName === 'Snatch Steal') {
      if (cand.controller === p || !snatchStealWorthy(cand)) return NEVER_TARGET;
      const lethal =
        e.player === p &&
        e.phase === PHASE_MAIN1 &&
        enemy.length === 1 &&
        remainingAttackers().reduce((sum, x) => sum + Math.max(0, atk(x)), 0) +
          (!(cand.attack_count > 0) ? controlledAttack(cand) : 0) >=
          e.lp[1 - p];
      return (
        (lethal ? 30000 : 10000) +
        (engineThreats.has(candidateName) ? 5000 : 0) +
        Math.max(0, controlledAttack(cand) - (lethal ? 0 : 1000))
      );
    }
    if (effectName === 'Change of Heart')
      return cand.controller !== p
        ? 10000 +
            (name(cand) === 'Spirit Reaper' && face(cand) && !cand.is_disabled && effectsEnabled(cand.controller)
              ? 10000
              : controlledAttack(cand))
        : NEVER_TARGET;
    if (effectName === 'Book of Moon' && moonPending(cand)) return NEVER_TARGET;
    if (effectName === 'Book of Moon' && moonRescue()) return same(cand, moonRescue()) ? 1000000 : NEVER_TARGET;
    // flag Dec 7 (9fdd1f6310): turned face-down, their monster loses its counters, Equip Cards and level-up progress (LV
    // monsters): Tsukuyomi took a 2300 Skilled White Magician over the Silent Magician LV4 it would have reset.
    if (effectName === 'Tsukuyomi' && cand.controller !== p && cand.location === L.MZONE) {
      const live = enemy.find(x => same(x, cand)) || cand;
      if (!face(live)) return NEVER_TARGET;
      return (
        10000 +
        atk(live) +
        Object.values(live.counters || {}).reduce((a, b) => a + Number(b || 0), 0) * 500 +
        (/ LV\d/.test(name(live)) ? 1000 : 0) +
        (live.equip_cards?.length || 0) * 450 +
        (same(live, e.attackCard) && !e.inDamageStep ? 3000 : 0)
      );
    }
    if (
      ['Book of Moon', 'Tsukuyomi'].includes(effectName) &&
      e.player === p &&
      cand.location === L.MZONE &&
      cand.controller === p
    ) {
      const value = resetValue(own.find(x => same(x, cand)));
      return value >= 0 ? 20000 + value * 100 : NEVER_TARGET;
    }
    if (effectName === 'Book of Moon' && e.player !== p) return same(cand, e.attackCard) ? 100000 : NEVER_TARGET;

    if (effectName === 'Cestus of Dagla') return deck.targetScore(effectName, cand, info);
    const equipSource = e.effect && { code: e.effect.code };
    if (equipSource && friendlyEquip(equipSource) && cand.location === L.MZONE && e.selectionHint !== 500) {
      cand = own.find(x => same(x, cand)) || cand;
      // Never give their monster our bonus: a wasted Equip on our own monster is still the lesser loss (flag 49546946).
      if (cand.controller !== p) return NEVER_TARGET;
      if (doomed(cand) || equipBreaker(cand) || !equipUseful(equipSource, cand)) return -900000000;
      const fixed = {
        'Axe of Despair': 1000,
        'Malevolent Nuzzler': 700,
        'Black Pendant': 500,
        'Horn of the Unicorn': 700,
        'Sword of Deep-Seated': 500,
        'Shine Palace': 700,
        'Sword of Dark Destruction': 400
      };
      const bonus =
        fixed[effectName] ??
        (effectName === 'United We Stand'
          ? 800 * own.filter(face).length
          : effectName === 'Mage Power'
            ? 500 * back.length
            : 500);
      const gain = bonus + (candidateName === 'Maha Vailo' && enabled(cand) ? 500 : 0);
      const attached = Math.max(
        cand.equip_cards?.length || 0,
        back.filter(x => same(x.equipCard || x.equip_card, cand)).length
      );
      // Armed Samurai - Ben Kei gains an attack for each Equip Card, this one included (user, 2026-11-06).
      const benKei = enabled(cand) && candidateName === 'Armed Samurai - Ben Kei';
      const attacks =
        enabled(cand) && ['Mataza the Zapper', 'Hayabusa Knight'].includes(candidateName)
          ? 2
          : benKei
            ? attached + 2
            : 1;
      // A Defense Position monster (unless we may switch it) or one locked out of attacking cannot swing with the bonus
      // (PaniK T2 review, 2026-11-19: Dark Energy went on a defending Castle over an attacking King of Yamimakai).
      const swings =
        (cand.position & POS_FACEUP_ATTACK || (prompt?.pos_changes || []).some(x => same(x, cand))) &&
        !attackBlocked(cand, p);
      const remaining =
        swings && attackAllowed(cand, !enemy.length) ? Math.max(0, attacks - (cand.attack_count || 0)) : 0;
      // Value additional usable damage, but avoid piling every equip onto one removal target.
      // Only known blockers contribute thresholds; never read a face-down card's printed stats.
      const clears = enemy.some(x => known(x) && atk(cand) <= power(x) && atk(cand) + gain > power(x));
      // Each Gradius' Option copying a Gradius gains the bonus too (Vagabond deck review, 2026-11-29).
      return (
        20000 +
        gain * (remaining || 0.3) * (1 + optionShare(cand)) +
        (benKei && remaining ? Math.min(atk(cand) + gain, 3000) * 0.5 : 0) +
        (clears ? 900 : 0) -
        (benKei ? 0 : attached * 650) +
        Math.min(atk(cand), 3000) * 0.05
      );
    }

    if (!effectName && relic(p, 'returning_tide') && e.selectionHint === 505 && cand.location === L.SZONE)
      return cand.controller === p ? -backValue(cand) : 10000 + backValue(cand);
    if (
      candidateName === 'Relinquished' &&
      cand.controller === p &&
      cand.location === L.MZONE &&
      (/tribute/i.test(e.cards.get(e.effect?.code)?.desc || '') || e.selectionHint === 500)
    )
      return -Infinity;
    const piece = exodiaPieces.has(cand.code),
      toHand = handSearch.has(effectName) || handRecovery.has(effectName) || e.selectionHint === 506;
    if ((piece || !specialOk(cand)) && (revival.has(effectName) || e.selectionHint === 509)) return -Infinity;
    if (cand.location === L.GRAVE && !reviveKeeps(effectName, cand)) return -Infinity;
    // Dandylion deck review (Xaddgx, 2026-12-08): Foolish Burial sends Dandylion first (two Fluff Tokens, with 2 free
    // zones), else the strongest monster (a Gigaplant to bring back).
    if (!necross && effectName === 'Foolish Burial' && cand.controller === p && cand.location === L.DECK)
      return (
        (candidateName === 'Dandylion' && effectsEnabled(p) && own.length <= 3 ? 50000 : 0) + projectedAttack(cand)
      );
    if (necross && cand.controller === p && cand.location === L.DECK && e.effect?.player === p) {
      // Painful Choice and Foolish Burial send the pieces. Painful Choice never offers Exodia Necross or Contract with
      // Exodia: the opponent would send them to the GY (flag 6f9402ec, 2026-11-23, Nori); a spare copy of another card fills up.
      if (effectName === 'Painful Choice' || effectName === 'Foolish Burial') {
        if (piece) return 1000000;
        if (effectName === 'Painful Choice') {
          if (necrossCard(cand)) return -1000000;
          const copies =
            q(p, L.DECK).filter(x => x.code === cand.code).length + hand.filter(x => x.code === cand.code).length;
          const dead = name(cand) === 'Foolish Burial' || name(cand) === 'Painful Choice';
          return 100000 + (dead ? 5000 : 0) + copies * 1000 - Math.min(targetValue(cand), 999);
        }
      }
      // A searcher fetches Exodia Necross first, then a piece to discard.
      if (toHand && cand.code === NECROSS && !hand.some(x => x.code === NECROSS)) return 2000000;
    }
    // Magician of Faith takes back what still moves pieces: Painful Choice (two or more left in the Deck), then Foolish
    // Burial; Contract with Exodia once only the Contract is missing. It took Graceful Charity first.
    if (necross && effectName === 'Magician of Faith' && cand.controller === p && cand.location === L.GRAVE) {
      const left = new Set(
        q(p, L.DECK)
          .filter(x => exodiaPieces.has(x.code))
          .map(x => x.code)
      ).size;
      if (
        cand.code === CONTRACT &&
        piecesInGrave.size === 5 &&
        hand.some(x => x.code === NECROSS) &&
        ![...hand, ...back].some(x => x.code === CONTRACT)
      )
        return 3000000;
      if (name(cand) === 'Painful Choice' && left >= 2) return 2000000;
      if (name(cand) === 'Foolish Burial' && left >= 1) return 1900000;
    }
    // Their Painful Choice: hand them an Exodia piece, which keeps it out of their Graveyard.
    if (
      effectName === 'Painful Choice' &&
      e.effect?.player === 1 - p &&
      cand.controller === 1 - p &&
      necrossDeck(1 - p)
    )
      return piece ? 1000000 : -targetValue(cand);
    if (cand.controller === p && piece && toHand && cand.location !== L.HAND)
      return missingPiece(cand) ? 1000000 : 900000;
    if (exodiaPlan && cand.controller === p) {
      if (piece && [L.DECK, L.GRAVE, L.REMOVED].includes(cand.location)) return -1000000;
      if (
        toHand &&
        [
          'Pot of Greed',
          'Graceful Charity',
          'Upstart Goblin',
          'Jar of Greed',
          'Backup Soldier',
          'Dark Factory of Mass Production'
        ].includes(candidateName)
      )
        return 50000;
    }
    if (effectName === 'Dark Jeroid' && cand.location === L.MZONE) {
      if (cand.controller === p) return NEVER_TARGET;
      const target = enemy.find(x => same(x, cand)) || cand,
        old = atk(target),
        reduced = Math.max(0, old - 800);
      const opens = own.some(
        attacker =>
          face(attacker) &&
          attacker.position & POS_FACEUP_ATTACK &&
          !attackBlocked(attacker, p) &&
          atk(attacker) > reduced &&
          atk(attacker) <= old
      );
      return 20000 + (opens ? 20000 : 0) + Math.min(800, old) * 10 + targetValue(target);
    }
    if (
      ['Sangan', 'Witch of the Black Forest'].includes(effectName) &&
      cand.controller === p &&
      cand.location === L.DECK
    ) {
      const duplicates = hand.filter(x => name(x) === candidateName).length,
        lowLevel = (e.cards.get(cand.code)?.level || 0) <= 4;
      const knownThreats = enemy.filter(face),
        largest = Math.max(0, ...knownThreats.map(atk));
      const canAlreadyBeat = hand.some(
        x => data(x).type & TYPE_MONSTER && (e.cards.get(x.code)?.level || 0) <= 4 && projectedAttack(x) > largest
      );
      let value = projectedAttack(cand) - duplicates * 650;
      if (lowLevel && projectedAttack(cand) > largest && largest > 0) value += 900;
      // Mushroom Man deck review, 2026-11-30: Mushroom Man #2 is the plan while none is in hand or on our field, and a dead
      // card at 800 LP or less (its burn and hand-over finish us); with one there, Stealth Bird's flip burn comes next.
      if (candidateName === 'Mushroom Man #2')
        value += e.lp[p] <= 800 ? -1500 : ![...hand, ...own].some(x => name(x) === candidateName) ? 1500 : 0;
      if (
        candidateName === 'Stealth Bird' &&
        [...hand, ...own].some(x => name(x) === 'Mushroom Man #2') &&
        !hand.some(x => name(x) === candidateName)
      )
        value += 1200;
      if (
        effectsEnabled(p) &&
        !canAlreadyBeat &&
        largest >= projectedAttack(cand) &&
        knownThreats.length &&
        ['Newdoria', 'Man-Eater Bug'].includes(candidateName)
      )
        value += 2200;
      if (
        effectsEnabled(p) &&
        !canAlreadyBeat &&
        largest >= projectedAttack(cand) &&
        knownThreats.length &&
        ['Spirit Reaper', 'Marshmallon'].includes(candidateName)
      )
        value += 1800;
      // Hex-Sealed Fusion when it would fuse into Gatling Dragon with a Blowback Dragon we have (Gatling Hex deck review, 2026-11-30).
      if (candidateName === 'The Dark - Hex-Sealed Fusion' && effectsEnabled(p) && deck.hexWanted?.()) value += 2000;
      // Keep unique combo components worthwhile; never demote missing Exodia pieces above.
      if (
        ['Melchid the Four-Face Beast', 'Grand Tiki Elder'].includes(candidateName) &&
        !hand.some(x => ['Melchid the Four-Face Beast', 'Grand Tiki Elder'].includes(name(x))) &&
        hand.some(x => name(x) === 'Masked Beast Des Gardius')
      )
        value += 3000;
      return value;
    }
    if (
      effectName === 'Mask of Darkness' &&
      cand.controller === p &&
      cand.location === L.GRAVE &&
      data(cand).type & TYPE_TRAP
    ) {
      const reserve = {
        'Mirror Force': 12000,
        'Widespread Ruin': 10800,
        'Sakuretsu Armor': 10500,
        'Torrential Tribute': 9000,
        'Bottomless Trap Hole': 8500,
        'Trap Hole': 8000,
        'Call of the Haunted': 7500,
        'White Hole': 1500,
        'Embodiment of Apophis': 2500
      };
      const base = reserve[candidateName];
      if (base !== undefined)
        return (
          base +
          (candidateName === 'Mirror Force'
            ? enemy.filter(x => face(x) && x.position & POS_FACEUP_ATTACK).length * 400
            : candidateName === 'Torrential Tribute'
              ? Math.min(1200, enemy.length * 300 - own.length * 150)
              : 0)
        );
    }
    const recent = deck.targetScore(effectName, cand, info);
    if (recent !== null) return recent;
    if (effectName === 'Castle Walls') {
      const defender = castleWallsDefender();
      return defender && cand.controller === p && cand.location === L.MZONE && cand.sequence === defender.sequence
        ? 100000
        : NEVER_TARGET;
    }
    // A Spell/Trap that cannot be destroyed now (an unused once-per-turn count) is the last pick (flag ee24a4d9, 2026-11-27).
    if (
      (backRemoval.has(effectName) || effectName === 'Raigeki Break' || effectName === 'Swarm of Locusts') &&
      cand.location === L.SZONE &&
      effectShielded(cand)
    )
      return -900000000;
    if (
      (backRemoval.has(effectName) || effectName === 'Raigeki Break') &&
      cand.location === L.SZONE &&
      cand.controller === p &&
      friendlyRemovalValue(cand) >= 4000
    )
      return 20000 + friendlyRemovalValue(cand);
    if (
      (backRemoval.has(effectName) || effectName === 'Raigeki Break') &&
      cand.controller !== p &&
      cand.location === L.SZONE
    )
      return reservedForRemoval(cand) ? NEVER_TARGET : 20000 + backValue(cand);
    if (
      isRemoval(effectName) &&
      effectName !== 'Ring of Destruction' &&
      cand.controller !== p &&
      cand.location === L.MZONE
    ) {
      const live = enemy.find(x => same(x, cand)) || cand;
      return !removalAffects(source, live, effectName)
        ? NEVER_TARGET
        : reservedForRemoval(live)
          ? NEVER_TARGET
          : 20000 +
            targetValue(live) +
            remainingBattleDamage(live) +
            lethalSave(live) /* flag Dec 9 */ +
            attackStake(live) +
            (emergency(effectName, [live]) ? 100000 : 0) -
            (battleFodder(live) ? 2000 : 0);
    } // flag Dec 7 (30e268f94c): battleFodder
    if (
      ['Mystical Space Typhoon', 'Dust Tornado', 'Breaker the Magical Warrior', 'De-Spell', 'Remove Trap'].includes(
        effectName
      ) &&
      cand.controller !== p &&
      cand.location === L.SZONE &&
      LOCK.includes(candidateName)
    )
      return 25000;
    // flag Dec 1 (7e553dacf0): Shadow Spell never goes on a monster our own chain link is already removing.
    if (effectName === 'Shadow Spell' && cand.location === L.MZONE && cand.controller !== p) {
      const live = enemy.find(x => same(x, cand)) || cand;
      return reservedForRemoval(live) ? NEVER_TARGET : 20000 + atk(live);
    }
    if (effectName === 'Bait Doll') return cand.controller !== p && cand.location === L.SZONE ? 10000 : NEVER_TARGET; // flag Dec 7 (3e06b465a4)
    if (effectName === 'Spellbinding Circle' && cand.location === L.MZONE && cand.controller !== p) {
      const live = enemy.find(x => same(x, cand)) || cand;
      return !removalAffects(source, live, effectName, { destroy: false, targeting: true }) || reservedForRemoval(live)
        ? NEVER_TARGET
        : 20000 + (known(live) ? atk(live) : 1000);
    } /* flag Dec 10 (9eee99c4): no hidden ATK */
    if (effectName === 'Enemy Controller' && cand.location === L.MZONE && cand.controller === p) return null; // Its Tribute: the usual cheapest monster.
    if (effectName === 'Enemy Controller' && cand.location === L.MZONE && e.player === p)
      return 20000 + atk(cand) + (same(e.controllerChoice?.target, cand) ? 100000 : 0);
    if (
      [
        'Mask of Dispel',
        'Enemy Controller',
        'Book of Moon',
        'Nightmare Wheel',
        'Mask of the Accursed',
        'Spellbinding Circle',
        'Stamping Destruction',
        'Thousand Knives',
        'Guardian Sphinx',
        'Swarm of Scarabs',
        'Swarm of Locusts'
      ].includes(effectName) &&
      [L.MZONE, L.SZONE].includes(cand.location)
    ) {
      const live = cand.location === L.MZONE && cand.controller !== p ? enemy.find(x => same(x, cand)) || cand : cand;
      if (
        ['Nightmare Wheel', 'Mask of the Accursed', 'Spellbinding Circle'].includes(effectName) &&
        cand.location === L.MZONE &&
        cand.controller !== p &&
        !removalAffects(source, live, effectName, { destroy: false, targeting: true })
      )
        return NEVER_TARGET;
      // A position change on the opponent's turn is only worth using on the monster attacking us.
      const stopsAttack =
        ['Enemy Controller', 'Book of Moon'].includes(effectName) &&
        e.player !== p &&
        cand.controller !== p &&
        same(cand, e.attackCard);
      // flag Dec 10 (9eee99c4): a Set monster of theirs we have not seen counts as the usual 1000, not its hidden ATK; Swarm of
      // Scarabs destroyed the Set Exarion Universe (1800 ATK) over a Set Familiar Knight and the face-up Gearfried.
      const shown = cand.location === L.MZONE && cand.controller !== p && !known(live) ? 1000 : atk(cand);
      // flag Dec 11 (dc3cfe46, edcb2423): Book of Moon went on the monster our Old Vindictive Magician / Raigeki Break was destroying.
      if (
        effectName === 'Book of Moon' &&
        !stopsAttack &&
        cand.location === L.MZONE &&
        cand.controller !== p &&
        reservedForRemoval(live)
      )
        return -500000 + shown;
      return (cand.controller !== p ? 20000 : -20000) + shown + (stopsAttack ? 100000 : 0);
    }
    if (isRemoval(effectName) && reservedForRemoval(cand)) return NEVER_TARGET;
    // Activation and targeting must agree: generic removal prefers the largest ATK,
    // which can kill us even when a smaller, safe Ring target exists.
    if (effectName === 'Ring of Destruction') {
      const live = q(cand.controller, L.MZONE).find(c => c.sequence === cand.sequence);
      const damage = Math.max(0, atk(live || cand));
      if (!live || !face(live) || damage >= e.lp[p] || !removalAffects(source, live, effectName)) return NEVER_TARGET;
      return (cand.controller !== p ? 20000 : 0) + targetValue(live || cand) + (damage >= e.lp[1 - p] ? 100000 : 0);
    }
    // Relinquished copies the printed ATK of the monster it equips, and 0 from a face-down one (its script): a Set Senju was
    // taken over a face-up 1300 Giant Soldier of Stone and Relinquished stayed 0/0 (Relinquished deck review, 2026-11-30).
    // Taking the monster is removal too (half its targetValue): a face-up Thousand-Eyes Restrict at 1900 ATK, printed 0,
    // still goes before a Set Senju (same review, game 09).
    if (/Relinquished/.test(effectName || '')) {
      const live = enemy.find(x => same(x, cand)) || cand;
      return (
        (cand.controller !== p ? 20000 : 0) +
        (face(live) ? Math.max(0, data(live).attack ?? atk(live)) : 0) +
        targetValue(live) / 2 +
        (e.cards.get(cand.code)?.level || 0) * 10
      );
    }
    if (/Dark Necrofear/.test(effectName || '')) {
      if (info.allGrave)
        return (
          -expendable(cand) -
          (candidateName === 'Darklord Marie' ? 10000 : 0) -
          (chaosPair && (hasAttribute(cand, 'LIGHT') || hasAttribute(cand, 'DARK')) ? 5000 : 0)
        );
      return (cand.controller !== p ? 20000 : 0) + atk(cand);
    }
    if (/Chaos Emperor Dragon/.test(effectName || '') && info.allGrave) {
      const graveCards = info.cands.filter(c => c.location === L.GRAVE);
      const cheap = attribute =>
        graveCards
          .filter(c => e.cards.get(c.code)?.attribute === attribute)
          .sort((x, y) => expendable(x) - expendable(y))[0];
      const pick = [cheap('LIGHT'), cheap('DARK')];
      return pick.includes(cand) ? 5000 - expendable(cand) : -expendable(cand);
    }
    if (/Soul of Purity and Light/.test(effectName || '') && info.allGrave) {
      if (!hasAttribute(cand, 'LIGHT')) return HARD_VETO;
      const lightCards = info.cands
        .filter(c => hasAttribute(c, 'LIGHT'))
        .sort((x, y) => expendable(x) - expendable(y))
        .slice(0, 2);
      return lightCards.includes(cand) ? 5000 - expendable(cand) : -expendable(cand);
    }
    // The monster that can still attack this turn first (flag b394b63c, 2026-11-26: it took the one that had attacked, and the
    // other dealt lethal).
    if (/Newdoria/.test(effectName || ''))
      return cand.controller !== p
        ? 15000 +
            atk(cand) +
            remainingBattleDamage(enemy.find(x => same(x, cand)) || cand) +
            lethalSave(enemy.find(x => same(x, cand)) || cand) /* flag Dec 9 */
        : HARD_VETO;
    if (/Hane-Hane/.test(effectName || '')) {
      if (cand.controller !== p)
        return (
          15000 +
          (e.cards.get(cand.code)?.level || 0) * 500 +
          atk(cand) +
          remainingBattleDamage(enemy.find(x => same(x, cand)) || cand)
        );
      return ownSacrificeScore(cand, true);
    }
    if (/Shining Angel/.test(effectName || '')) {
      if (e.cards.get(cand.code)?.attribute !== 'LIGHT' || atk(cand) > 1500) return HARD_VETO;
      const wall = e.lp[p] < 3000 || enemyPower > ownPower;
      // Gradius when the hand holds what it powers up: each Gradius' Option it brings, Cyclon Laser (Vagabond deck;
      // user, 2026-11-29: "teach it combos with gradius").
      const gradiusPlan =
        candidateName === 'Gradius'
          ? 400 * hand.filter(x => name(x) === "Gradius' Option").length +
            (hand.some(x => name(x) === 'Cyclon Laser') ? 300 : 0)
          : 0;
      return 10000 + (wall ? (cand.defense ?? e.data[cand.code]?.defense ?? 0) : atk(cand)) + gradiusPlan;
    }
    if (effectName === 'Dust Tornado' && cand.location === L.HAND)
      return data(cand).type & TYPE_FIELD
        ? HARD_VETO
        : (data(cand).type & TYPE_TRAP ? 20000 : 10000) + expendable(cand) * -0.01;
    if (effectName === 'Obelisk the Tormentor')
      return cand.controller === p && cand.location === L.MZONE && candidateName !== effectName
        ? 100000 - expendable(cand) - targetValue(cand) * 0.01
        : -1000000;
    if (/Nimble Momonga/.test(effectName || ''))
      return candidateName === 'Nimble Momonga' && optionalMillSafe() ? 100000 : HARD_VETO;
    if (/Bubonic Vermin/.test(effectName || ''))
      return cand.controller === p &&
        cand.location === L.DECK &&
        candidateName === 'Bubonic Vermin' &&
        optionalMillSafe()
        ? 100000
        : HARD_VETO;
    // Dark Spirit of the Silent: the redirected attacker should be their weakest monster (behaviour flag d3e32da5).
    if (effectName === 'Dark Spirit of the Silent' && cand.location === L.MZONE)
      return cand.controller === p ? NEVER_TARGET : 50000 - atk(cand);
    // Dandylion deck review (2026-12-08): an Attack Position Token goes first (switched for this, see swapTokenFirst), our
    // Thousand-Eyes Restrict never (it would hold our own monsters back).
    // flag Dec 10 (c3754bb2, Tag): a Token holding our equip (a 2600 ATK Lamb Token under United We Stand) is no 0 ATK
    // Token to hand over; our Equip Spells would go with it. Inaba White Rabbit (a Spirit, back to the hand) went instead.
    if (/Creature Swap/.test(effectName || '')) {
      if (cand.controller === p)
        return candidateName === 'The Bistro Butcher' || (candidateName === 'Mushroom Man #2' && face(cand))
          ? 100000
          : candidateName === 'Stealth Bird' || candidateName === 'Thousand-Eyes Restrict'
            ? HARD_VETO
            : data(cand).type & TYPE_TOKEN &&
                (own.find(x => same(x, cand)) || cand).position & POS_FACEUP_ATTACK &&
                !relinquishedEquipped(own.find(x => same(x, cand)) || cand)
              ? 60000
              : data(cand).type & TYPE_SPIRIT || e.returnsAtEnd?.(cand)
                ? 50000
                : -expendable(cand);
      return 10000 + atk(cand);
    }
    if (info.maha && cand.controller === p && cand.location === L.MZONE)
      return candidateName === 'Maha Vailo' ? 30000 : 10000 + atk(cand);
    // A summoning procedure's own Tribute (Toon Summoned Skull, Toon Dark Magician Girl, Blue-Eyes Toon Dragon) comes as a plain
    // card selection with the Release hint and no effect. It fell to the highest-ATK default and Tributed a 1900 ATK Toon Gemini Elf
    // over a 1400 ATK Toon Cannon Soldier (deck trace, 2026-11-17): score it as a Tribute Summon's Tribute is scored.
    // No effect is resolving: the name comes through as '#undefined', so test the code.
    if (!e.effect?.code && e.selectionHint === 500 && cand.controller === p && cand.location === L.MZONE) {
      const live = own.find(x => same(x, cand)) || cand;
      return -expendable(live) + (data(live).type & TYPE_TOKEN ? 5000 : 0) + tributeAdj(live);
    }
    return null;
  }
  // The Chef deck review, 2026-11-30b (MAGIKYLE): a monster Special Summoned in our Main Phase 1 (a Ritual Summon) that no face-up
  // monster of theirs beats goes to Attack Position when it can destroy one of their monsters now or attack directly. duel.js
  // compared its ATK with their highest DEF instead: Hungry Burger (2000) went to Defense beside a Set Hourglass of Courage because
  // of Spirit of the Harp's 2000 DEF, and could not attack that turn (5 of 9 Defense Burgers).
  // Share the Pain's own Tribute. Fish Force deck review, 2026-11-30b (Nazz): a Defense Position monster whose DEF holds every
  // face-up monster of theirs is doing its job, not cheap: a just-Set Aqua Madoor (2000 DEF) was Tributed to make them Tribute the
  // Gemini Elf (1900) it already stopped, leaving our field empty (5 of 13 Share the Pains paid such a wall).
  // Price of Tributing `x` for Share the Pain: its usual worth, or its DEF when it is a Defense Position wall that holds off every attacker of theirs.
  function sharePainPrice(x) {
    const holds =
      !(x.position & POS_FACEUP_ATTACK) &&
      enemy.some(face) &&
      enemy.filter(face).every(monster => atk(monster) <= def(x));
    return Math.max(expendable(x), holds ? def(x) : 0);
  }
  // Back to Square One's targets. Fish Force deck review round 2, 2026-11-30b (Nazz): it costs two cards and they draw the
  // monster again, so in our Main Phase 1 not a monster our attackers destroy in battle this turn anyway (a Set Lady Ninja Yae
  // before Gagagigo, Orca and Night Lizard; a Set Corroding Shark before Amphibian Beast), while enough attackers are left.
  function squareOneTargets(c) {
    const hit = enemy.filter(x => removalAffects(c, x, 'Back to Square One', { destroy: false, targeting: true }));
    if (e.player !== p || e.phase !== PHASE_MAIN1 || openingTurn || battleLocked || idleNow()?.to_bp !== true)
      return hit;
    const hitters = own.filter(
      attacker =>
        face(attacker) &&
        attacker.position & POS_FACEUP_ATTACK &&
        !attacker.attack_count &&
        !attacker.attack_disabled &&
        !attackBlocked(attacker, p)
    );
    const dies = target =>
      hitters.some(
        attacker =>
          combatPower(attacker, target) > power(target) &&
          attackScore(attacker, target, {
            dmg: battleDamage(target.position & POS_FACEUP_ATTACK ? combatPower(attacker, target) - power(target) : 0)
          }) > VETO_LINE
      );
    const doomed = hit.filter(dies);
    return doomed.length && doomed.length <= hitters.length ? hit.filter(target => !dies(target)) : hit;
  }
  // True when `c`, once summoned, can attack this turn and no visible monster of theirs beats it (an empty field, or a target it clears).
  function attackNowSummon(c) {
    if (
      !c ||
      e.player !== p ||
      e.phase !== PHASE_MAIN1 ||
      openingTurn ||
      battleLocked ||
      !attackAllowed(c, !enemy.length) ||
      attackBlocked(c, p, true)
    )
      return false;
    const attack = projectedAttack(c);
    if (attack <= 0 || enemy.some(monster => face(monster) && atk(monster) > attack)) return false;
    return (
      !enemy.length ||
      enemy.some(
        defender =>
          clears(attack, defender) && !resilient(defender, c) && !(known(defender) && battleHazards.has(name(defender)))
      )
    ); // hidden info Dec 1: a Set card's name only when remembered
  }
  // Position for a monster of ours: true = Attack, false = Defense, null = no opinion (the caller then decides by stats). `cardName` is the card name, `c` the card (may be null).
  function position(cardName, c) {
    // Cat's Ear Tribe face-up: in Attack Position an attacker made 200 ATK trades with it (it wins with The Seal of
    // Orichalcos); in Defense Position its 100 DEF loses (Cats deck review, 2026-12-08).
    if (cardName === "Cat's Ear Tribe" && effectsEnabled(p)) return true;
    // Dandylion deck review (Xaddgx, 2026-12-08): Thousand-Eyes Restrict went to Defense Position in 22 of 25
    // Metamorphosis summons. While its effect works no other monster can attack it, and it takes the stats of the
    // monster it absorbs: Attack Position, to attack this turn.
    if (
      cardName === 'Thousand-Eyes Restrict' &&
      effectsEnabled(p) &&
      ![...back, ...theirBack].some(x => enabled(x) && name(x) === 'Skill Drain')
    )
      return true;
    // Lava Golem deck review, 2026-11-30: Lava Golem's own summon (no effect resolving) puts it on their field: in
    // Defense Position they must spend a position change before it attacks us. Attack Position in our Main Phase 1 with
    // Owner's Seal in hand, to take it back and attack with it at once (it cannot change position the turn it is
    // Summoned).
    if (cardName === 'Lava Golem' && !e.effect?.code)
      return (
        e.player === p &&
        e.phase === PHASE_MAIN1 &&
        !openingTurn &&
        !spellNegated &&
        e.lp[p] > 2000 &&
        hand.some(x => name(x) === "Owner's Seal")
      );
    if (c && attackLocked({ ...c, position: POS_FACEUP_ATTACK }, true)) return true;
    // Rescue Cat's two Beasts are destroyed in the End Phase whatever their position, and the Cat is only used on our
    // turn: Attack Position lets them hit (Rescue Cat OTK deck review, 2026-11-30: 11 went to Defense, a Milus Radiant
    // of the OTK among them).
    if (
      c &&
      e.player === p &&
      e.phase === PHASE_MAIN1 &&
      e.effect?.player === p &&
      e.name?.(e.effect.code) === 'Rescue Cat' &&
      projectedAttack(c) > 0
    )
      return true;
    if (c && directLethalSummon(c)) return true;
    if (
      cardName === 'Relinquished' &&
      effectsEnabled(p) &&
      !openingTurn &&
      e.phase === PHASE_MAIN1 &&
      back.length < 5 &&
      !attackBlocked(c, p, true)
    ) {
      const target = enemy.filter(face).sort((a, b) => atk(b) - atk(a))[0];
      if (target && atk(target) > 0 && atk(target) > Math.max(0, ...enemy.filter(x => !same(x, target)).map(power)))
        return true;
    }
    const safe = c && saferPosition(c);
    if (safe !== null && safe !== undefined) return safe;
    if (c && data(c).type & TYPE_FLIP && atk(c) < 1000) return false;
    if (cardName === 'Spirit Reaper') return reaperDirectReady(c);
    if (cardName === 'Reaper on the Nightmare' && effectsEnabled(p)) return directAttackNow(c);
    if (c && attackBlocked(c, p, true)) {
      const attackers = enemy.filter(x => face(x) && x.position & POS_FACEUP_ATTACK).map(atk),
        attack = projectedAttack(c),
        defense = projectedDefense(c);
      return attack >= defense && attackers.every(value => value <= attack);
    }
    if (cardName === 'Shining Angel') return true;
    if (cardName === "Queen's Double") return true;
    if (cardName === 'Reflect Bounder') return true;
    return null;
  }
  // Deck-out race numbers (cards left, expected draws, turns until each side decks out, and the mode) exposed to the duel code.
  const deckOutClock = {
    myDeck,
    oppDeck,
    myExpectedDraws,
    oppExpectedDraws,
    myDeckOutTurns,
    oppDeckOutTurns,
    mode: deckOutMode
  };
  // The object smartContext returns: every scoring function the duel code (duel.js, mobile.js) calls. modHints().wrap applies the mods' CPU hints to them (a no-op when there are none).
  return modHints().wrap({
    forcedBattle,
    forcedCost,
    backfireFinishes,
    battleFodder,
    probeAttack,
    auraValue,
    forcedLoser,
    fusionReviveMaterial,
    openingTurn,
    lavaGolemTrade,
    lavaTributeScore,
    targetValue,
    guardedRaider,
    directCapable,
    directLethalSummon,
    wanghuDestroys,
    wallPayment,
    necrossPlan: necross,
    necrossSetFirst,
    necrossPieceSet,
    swings,
    halfDamage,
    attacksAll,
    attackReadyValue,
    ritualMaterialCost,
    attackNowSummon,
    sharePainPrice,
    lethalClear,
    lpCost,
    lethalCost,
    lethalUpkeep,
    releaseUpkeep,
    coinRedo,
    ownLossPick,
    statSources,
    attackLocked,
    betterPosition,
    battleProof,
    holdHandForBattle,
    comboChoice: useful => combos.choose(useful),
    burnPlan: combos.burnPlan,
    battleLine: ready => combos.battleLine(ready),
    readyAttackers: () => activeAttackers(p).filter(c => !c.attack_disabled && !(c.attack_count > 0)),
    virusRace,
    attackOpportunity,
    hiddenDefense,
    planDamage,
    battleBeforeSummon,
    cyberJarFlipUseful,
    handLimitScore,
    discardBenefit,
    handLoss,
    coffinMonsterLoss,
    resourceOption,
    pantherTributeAllowed,
    pantherTributeCost,
    combatPower,
    clearedLane,
    replayRule,
    incomingDamage,
    saferPosition,
    battleDamage,
    healingAllowed,
    effectsEnabled,
    reaperDirectReady,
    reaperBattleReady,
    // A Set Shrink cannot be used this turn: keep it in hand through Main Phase 1 for the attack line (cpu-combos
    // battleLine) and Set it in Main Phase 2 (Paul McGregor deck review, 2026-11-28).
    setAllowed: c =>
      deck.setAllowed(c) &&
      !(name(c) === 'Shrink' && e.player === p && e.phase === PHASE_MAIN1 && prompt?.to_bp === true),
    setScore: deck.setScore,
    summonUtility,
    attackBlocked,
    tributeWorth,
    projectedAttack,
    projectedDefense,
    projectedAttributes: c => [...fieldAttributes(c, p)],
    activation,
    expendable,
    ritualReady,
    fusionReady,
    threat,
    LOCK,
    preferSet,
    summonScore,
    specialOk,
    flipUseful,
    pierce,
    attackBackfires,
    attackAllowed,
    attackScore,
    tributeAdj,
    targetScore,
    position,
    suicideScore,
    deckOutClock,
    optionalDrawSafe,
    optionalMillSafe,
    spiritStays,
    sleepFlips
  });
}
