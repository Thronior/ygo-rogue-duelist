// MobileDuel: one duel as the screens see it. It extends DuelEngine (engine.js) with the board memory the CPU uses
// (summoned monsters, targets, revealed hands, turn counters) and chooseDecision, the CPU's answer to each prompt.
import { rankedDecision } from "../ai/cpu-ranking.js";
import { tributeSelection } from "../ai/cpu-card-plans.js";
import { trackEffectTargets } from "../duel/selection-feedback.js";
import { forcedSourceCode, battleLockState } from "./prompt-sources.js";
import { relicGrants } from "../duel/effect-chooser.js";
import { dnaSurgeryRace } from "../ai/dna-surgery-policy.js";
import { warlordsKeep } from "../ai/warlords-policy.js";
import { effectMessageCue, effectChoiceCue } from "../duel/effect-feedback.js";
import { planBattle } from "../ai/battle-planner.js";
import { FieldKnowledge } from "../ai/field-knowledge.js";
import { MaskedMonsters, maskedChance } from "../duel/masked-monsters.js";
import {
  smartContext,
  exodiaPieces,
  egyptianGods,
  preferredSelectionCount,
  swapParity,
  diceJarOdds,
} from "../ai/smart_policy.js";
import { DuelEngine, M, R, I, B, L, P } from "./engine.js";
import {
  observeSleeveMessage,
  sleeveMetricsEvent,
} from "../cosmetics/sleeve-metrics.js";
import { withGrowth, GROWTH_HINT } from "../duel/time-wizard-growth.js";
import { statText } from "./stat-cap.js";
// The engine constants (message types M, response types R, action ids I, battle ids B, locations L, positions P)
// are re-exported so screens and tests import them from here. Imported by mobile.js, tag-duel.js, tag-session.js,
// watch-duel.js, hotseat-duel.js, cpu-viewer.js, duel-replay-viewer.js, edopro-adapter.js, mod-deck-test(.js/-worker.js)
// and idle-bets(.js/-worker.js).
export { M, R, I, B, L, P };
// Prompts a relic's own code can open (MobileDuel.trackPromptRelic). Turn flow and chain prompts are never a relic's.
// Player relics that negate the CPU's first negatable activation once per Duel (negateShieldUp).
const NEGATE_SHIELDS = new Set(["solemn_relic", "royal_guard"]);
// EDOPro card type bits (TYPE_* in constant.lua).
const TYPE_TOKEN = 0x4000;
const TYPE_FIELD = 0x80000; // a Field Spell
const TYPE_FLIP = 0x200000;
const TYPE_RITUAL_MONSTER = 0x81; // TYPE_MONSTER | TYPE_RITUAL
const TYPE_RITUAL_SPELL = 0x82; // TYPE_SPELL | TYPE_RITUAL
// Relic cue hints from passives.py: RELIC_HINT + relic index (the relic acted), RELIC_ASK_HINT + index (it is about to
// ask something); one band of RELIC_HINT_BAND per kind of cue, up to RELIC_HINT_END.
const RELIC_HINT = 1800000000;
const RELIC_ASK_HINT = 1850000000;
const RELIC_HINT_END = 1870000000;
const RELIC_HINT_BAND = 10000000;
// smart.attackScore at or below this: never make that attack.
const ATTACK_VETO = -99999;
// Added to an attack or target score that wins the duel, so it outranks every other score.
const LETHAL_BONUS = 100000000;
// Kuriboh is summoned as a Crush Card Virus Tribute only above this LP (cpu-decks forum review Dec 24, g2).
const KURIBOH_VIRUS_MIN_LP = 2000;
// Multipliers of the CPU's seeded guesses (reproducible from public state, never random).
const HASH_GOLDEN = 2654435761; // 2^32 divided by the golden ratio (Knuth's multiplicative hash)
const HASH_PRIME_2 = 2246822519; // xxHash32 PRIME32_2
const HASH_PRIME_3 = 3266489917; // xxHash32 PRIME32_3
const MIX_MULTIPLIER_1 = 0x7feb352d; // lowbias32 finalizer, first multiply
const MIX_MULTIPLIER_2 = 0x846ca68b; // lowbias32 finalizer, second multiply
const LCG_MULTIPLIER = 1103515245; // the C library rand() multiplier
const RELIC_PROMPTS = new Set([
  M.SELECT_CARD,
  M.SELECT_YESNO,
  M.SELECT_OPTION,
  M.SELECT_POSITION,
  M.SELECT_PLACE,
  M.SELECT_DISFIELD,
  M.SELECT_TRIBUTE,
  M.SELECT_SUM,
  M.SELECT_UNSELECT_CARD,
  M.SELECT_COUNTER,
  M.SORT_CARD,
  M.ANNOUNCE_RACE,
  M.ANNOUNCE_ATTRIB,
  M.ANNOUNCE_CARD,
  M.ANNOUNCE_NUMBER,
]);
// The core's own prompts that finish a relic's action: where and how what it summons or moves goes.
const FOLLOW_UPS = new Set([
  M.SELECT_PLACE,
  M.SELECT_DISFIELD,
  M.SELECT_POSITION,
]);
// One duel: the engine bridge (engine.js) plus everything the client and the CPU need to know about it. onMessage reads
// every engine message to update the memory the CPU and the screens use (what is on the field, which cards were seen,
// effect cues), snapshot() builds the state a screen draws, respond() sends an answer, and chooseDecision() is the
// CPU's choice for the current prompt. Fields are created in start() because the engine calls start for every duel.
export class MobileDuel extends DuelEngine {
  // Room tool and cheat mode changes (room-admin.js, cheat-mode.js), applied between two answers at the same log step on both devices. Only direct
  // state edits are safe while a prompt waits: Duel.SetLP from a Lua chunk, and a new card in the hand. Neither starts
  // engine processing, so the waiting prompt stays valid; a new hand card can be used from the next prompt on.
  // `side` is the engine player. The core keeps its last messages until the next process call, so only the tail is new.
  adminApply(op) {
    const side = op.side,
      seen = this.core.duelGetMessage(this.h).length;
    if (side !== 0 && side !== 1) throw Error("Invalid side.");
    if (op.kind === "hand") {
      if (!this.data[op.code]) throw Error("Unknown card.");
      this.core.duelNewCard(this.h, {
        code: op.code,
        team: side,
        duelist: 0,
        controller: side,
        location: L.HAND,
        sequence: 0,
        position: P.FACEDOWN_DEFENSE,
      });
    } else {
      const amount = Math.max(0, Math.floor(Number(op.amount) || 0));
      const lifeExpression =
        op.kind === "damage"
          ? `math.max(0,Duel.GetLP(${side})-${amount})`
          : op.kind === "heal"
            ? `Duel.GetLP(${side})+${amount}`
            : op.kind === "set-lp"
              ? String(amount)
              : null;
      if (lifeExpression === null) throw Error("Unknown duel change.");
      this.core.loadScript(
        this.h,
        "shadow-room-admin.lua",
        `Duel.SetLP(${side},${lifeExpression})`,
      );
    }
    for (const m of this.core.duelGetMessage(this.h).slice(seen)) {
      this.onMessage?.(m);
      if (m.type === M.LPUPDATE) this.lp[m.player] = m.lp;
    }
    if (this.replayRecord)
      (this.replayRecord.admin ??= []).push({
        at: this.replayRecord.responses.length,
        op: { ...op },
      });
  }
  // Fields that must exist before the first message; the rest are reset in start().
  constructor(cards) {
    super(cards);
    this.fieldKnowledge = new FieldKnowledge();
    this.rebornMonsters = new Map();
    this.resolvingChain = 0;
  }
  // Remembers a monster that was picked or moved as a Fusion material (fusionMaterialCandidates), to show what went in.
  trackFusionMaterial(card, { selected = false, moved = false } = {}) {
    if (!card?.code || !(Number(this.data[Number(card.code)]?.type) & 1))
      return;
    const key = [card.controller, card.location, card.sequence, card.code].join(
      ":",
    );
    let item = this.fusionMaterialCandidates.find((x) => x.key === key);
    if (!item) {
      item = { code: Number(card.code), key, selected: false, moved: false };
      this.fusionMaterialCandidates.push(item);
      this.fusionMaterialCandidateKeys.add(key);
    }
    item.selected ||= selected;
    item.moved ||= moved;
  }
  // DEF guessed for a face-down monster: 2000 for one that was Set by Tributing (a Tribute Set monster is stronger),
  // otherwise 1000.
  unknownDefense(card) {
    return this.tributeSets?.has(this.fieldKnowledge.key(card)) ? 2000 : 1000;
  }
  // The code of a face-down field card `viewer` is allowed to know (seen earlier), or 0.
  knownFieldCard(viewer, card) {
    return card?.unseen
      ? 0
      : this.fieldKnowledge?.known(viewer, card) || card?.rememberedCode || 0;
  }
  // Hidden information (user, Dec 12: "The CPU should not be able to see any stats of facedown monsters unless they were
  // turned face up before being face down again"). While auto() decides for `viewer`, a card of the other side it has not
  // seen reads as an unknown card: a face-down field card FieldKnowledge does not remember (face-up earlier, flipped,
  // activated, or looked at by its own effect), an unrevealed hand card, a face-down Deck, Extra Deck or banished card.
  hiddenFrom(viewer, card) {
    if (!card || card.controller === undefined || card.controller === viewer)
      return false;
    if (card.location === L.MZONE || card.location === L.SZONE)
      return !(card.position & 5) && !this.fieldKnowledge.known(viewer, card);
    if (card.location === L.HAND) return !this.handRevealed(viewer, card);
    return (
      [L.DECK, L.EXTRA, L.REMOVED].includes(card.location) &&
      !(card.position & 5)
    );
  }
  // What is public of an unseen card: where it is, its position, counters, attacks and negation. A Set monster's ATK and
  // DEF read as the usual estimate (unknownDefense: 1000, 2000 after a Tribute Set), never its own.
  unseenCard(card) {
    const guess =
      card.location === L.MZONE ? this.unknownDefense(card) : undefined;
    return {
      controller: card.controller,
      location: card.location,
      sequence: card.sequence,
      position: card.position,
      owner: card.owner,
      counters: card.counters,
      attack_count: card.attack_count,
      is_disabled: card.is_disabled,
      code: 0,
      type: card.location === L.MZONE ? 1 : 0,
      attack: guess,
      defense: guess,
      level: 0,
      unseen: true,
    };
  }
  // The prompt's cards as the deciding side sees them (a target list shows the real codes of face-down cards).
  promptView(m) {
    if (!m || m.player == null) return m;
    const player = m.player,
      hide = (list) =>
        Array.isArray(list) && list.some((c) => this.hiddenFrom(player, c))
          ? list.map((c) =>
              this.hiddenFrom(player, c) ? { ...c, code: 0, unseen: true } : c,
            )
          : list;
    const selects = hide(m.selects),
      unselects = hide(m.unselects),
      cards = hide(m.cards);
    return selects === m.selects &&
      unselects === m.unselects &&
      cards === m.cards
      ? m
      : { ...m, selects, unselects, cards };
  }
  // True for a monster Special Summoned by Monster Reborn (83764718) that has not left or changed control since.
  wasReborn(card) {
    return this.rebornMonsters.get(this.fieldKnowledge.key(card)) === card.code;
  }
  // A monster Summoned onto its zone that has not changed control since (trackReborn summonedMonsters).
  summonedHere(card) {
    return (
      !!card &&
      this.summonedMonsters?.get(this.fieldKnowledge.key(card)) === card.code
    );
  }
  // Special Summoned onto its zone and not flipped since (The Seal of Orichalcos destroys these; Cats deck review, 2026-12-08).
  specialSummoned(card) {
    return (
      !!card &&
      this.specialMonsters?.get(this.fieldKnowledge.key(card)) === card.code
    );
  }
  // True for a monster that leaves at the End Phase: Magical Scientist's Fusions (34206604, back to the Extra Deck) or
  // Rescue Cat's Beasts (14878871, destroyed).
  returnsAtEnd(card) {
    if (!card) return false;
    const zoneKey = this.fieldKnowledge.key(card);
    return (
      this.scientistMonsters?.get(zoneKey) === card.code ||
      this.rescueCatMonsters?.get(zoneKey) === card.code
    );
  }
  // flag Dec 20b (13f6e103): a Spirit monster Normal Summoned or flipped face-up this turn returns to the hand at this End Phase
  // (spiritUpTurn, set in onMessage). Flint went on their Susa Soldier in Main Phase 2, which then went back to the hand.
  // Kept apart from returnsAtEnd, whose callers treat such a monster as borrowed (Mirror of Yata must still go on our Spirit).
  spiritReturns(c) {
    if (!c) return false;
    const s = this.spiritUpTurn?.get(`${c.controller}:${c.sequence}`);
    return (
      !!s &&
      s.turn === this.turn &&
      s.code === c.code &&
      c.location === L.MZONE &&
      !!(c.position & 5) &&
      !c.is_disabled &&
      !!((this.data?.[c.code]?.type || 0) & 0x200) &&
      ![0, 1].some((p) =>
        this.query(p, L.SZONE).some(
          (x) =>
            x &&
            x.position & 5 &&
            !x.is_disabled &&
            this.name(x.code) === "Spiritual Energy Settle Machine",
        ),
      )
    );
  }
  // Per engine message: updates the memories of summoned monsters by zone (rebornMonsters, scientistMonsters,
  // rescueCatMonsters, summonedMonsters, specialMonsters); each maps a zone key to the monster's code and follows the
  // monster when it moves or swaps. Also tracks which chain link is resolving (resolvingChain, effect).
  trackReborn(m) {
    const key = (c) => this.fieldKnowledge.key(c);
    if (m.type === M.CHAIN_SOLVING) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size);
      this.resolvingChain = link && !link.inactive ? link.code : 0;
      if (link && !link.inactive)
        this.effect = { code: link.code, player: link.player };
    }
    if ([M.CHAIN_SOLVED, M.CHAIN_END].includes(m.type)) this.resolvingChain = 0;
    // The forced-source card (prompt-sources.js) is the option prompt's card only until a chain or an open game state follows.
    if (
      [
        M.CHAINING,
        M.CHAIN_SOLVING,
        M.CHAIN_END,
        M.NEW_PHASE,
        M.NEW_TURN,
        M.SELECT_IDLECMD,
        M.SELECT_BATTLECMD,
      ].includes(m.type)
    )
      this.forcedSource = 0;
    // Magical Scientist's Fusions go back to the Extra Deck at the End Phase, so they are free to give away with
    // Creature Swap or to Tribute: tracked the same way as Monster Reborn's monsters (World Championship deck, 2026-11-22).
    // Rescue Cat's two Beasts are destroyed at the End Phase: the same (Animal March review, 2026-11-29: Beast Fangs went
    // on one, and was lost with it).
    // summonedMonsters (source -1): every monster Summoned onto its zone that has not changed control since. One the
    // opponent owns is ours for good then (Monster Reborn from their GY), unlike a Brain Control or Snatch Steal one
    // (flag e21a2f1d, 2026-11-29: a revived Blue-Eyes White Dragon was Tributed as "borrowed" for a Set Jinzo).
    // [memory, source]: source is the card code whose effect Special Summoned the monster; -1 = any Summon, -2 = any Special Summon.
    for (const [memory, source] of [
      [this.rebornMonsters, 83764718],
      [(this.scientistMonsters ??= new Map()), 34206604],
      [(this.rescueCatMonsters ??= new Map()), 14878871],
      [(this.summonedMonsters ??= new Map()), -1],
      [(this.specialMonsters ??= new Map()), -2],
    ]) {
      if (
        [M.SUMMONING, M.SPSUMMONING, M.FLIPSUMMONING].includes(m.type) &&
        !(source === -1 && m.type === M.FLIPSUMMONING)
      ) {
        memory.delete(key(m));
        if (
          (m.type === M.SPSUMMONING &&
            (this.resolvingChain === source || source === -2)) ||
          source === -1
        )
          memory.set(key(m), m.code);
      }
      if (m.type === M.MOVE) {
        const code = memory.get(key(m.from));
        memory.delete(key(m.from));
        memory.delete(key(m.to));
        if (
          code &&
          m.from.location === L.MZONE &&
          m.to.location === L.MZONE &&
          (source !== -1 || m.from.controller === m.to.controller)
        )
          memory.set(key(m.to), code);
      }
      if (m.type === M.SWAP) {
        const firstKey = key(m.card1),
          secondKey = key(m.card2),
          firstCode = memory.get(firstKey),
          secondCode = memory.get(secondKey);
        memory.delete(firstKey);
        memory.delete(secondKey);
        if (firstCode) memory.set(secondKey, firstCode);
        if (secondCode) memory.set(firstKey, secondCode);
      }
      if (m.type === M.SHUFFLE_SET_CARD)
        for (const shuffled of m.cards || []) {
          memory.delete(key(shuffled.from));
          memory.delete(key(shuffled.to));
        }
    }
  }
  // Starts the duel (args as in DuelEngine.start). Resets all per-duel memory first. args[8] is the Lua text with the
  // CPU's tuning in a "-- SHADOW_RUN_AI {json}" line; args[5] seeds the CPU's reasoning (reasoningSeed).
  start(...args) {
    this.selfReturns = null;
    this.zeroAtkUsed = null;
    this.zeroBlows = null;
    this.metalmorphShields = null;
    this.effectShieldUsed = new Map();
    this.solvingMoves = null;
    this.ritualScarSummons = 0;
    this.finalCountdowns = [];
    this.halfOrNothingTurn = null; // review Dec 23 (744c9bfe)
    this.normalSummonTurn = null;
    this.ordealKnown = [[], []];
    this.handSeen = null;
    this.handNameGuesses = 0;
    this.misprintedHandStats = [new Map(), new Map()];
    this.misprintedHands = [new Set(), new Set()];
    this.cancelledAttacks = new Map();
    this.tributeSets = new Set();
    this.releasedForSet = [0, 0];
    this.piercingTurn = {};
    this.piercingCards = new Map();
    this.feedbackStats = new Map();
    this.orDealGuesses = 0;
    this.hiddenAttackGuesses = [0, 0];
    this.reasoningSeed = Number(args[5]) >>> 0;
    this.questionGuesses = 0;
    this.summoningPlayer = null;
    this.summonAsk = null;
    this.expertTarget = null;
    this.attackLocks = new Map();
    this.cardTargets = new Map();
    this.limiterDoom = new Set();
    this.cardTurnCounts = new Map();
    this.activationCounts = new Map();
    this.disabledField = 0;
    this.trapMonsterZones = [new Map(), new Map()];
    this.declaredRaces = new Map();
    this.rebornMonsters = new Map();
    this.summonedMonsters = new Map();
    this.specialMonsters = new Map();
    this.resolvingChain = 0;
    this.forcedSource = 0;
    this.fieldKnowledge = new FieldKnowledge();
    this.exodiaPlan = [false, false];
    this.fieldToGraveTurn = [0, 0];
    this.aiModifiers = JSON.parse(
      String(args[8] || "").match(/^-- SHADOW_RUN_AI (.+)$/m)?.[1] || "{}",
    );
    this.relicGrants = relicGrants(args[8]);
    this.fusionSupport = {};
    this.fusionMaterialCandidates = [];
    this.fusionMaterialCandidateKeys = new Set();
    this.pendingSummons = [];
    this.events = [];
    this.visuals = [];
    this.selectionHint = null;
    this.peak = { peak_attack: 0, peak_defense: 0, peak_field: 0, turns: 0 };
    this.sleeveMetrics = null;
    this.effect = null;
    this.materialSubject = null;
    this.attacker = null;
    this.chainDepth = 0;
    this.battleOpen = false;
    this.chainedSinceAttack = false;
    this.activeChain = [];
    this.effectTargets = [];
    this.battleProtected = [false, false];
    this.attackCard = null;
    this.attackTarget = null;
    this.inDamageStep = false;
    this.lastSummoned = [];
    this.revealedHands = [{}, {}];
    this.resolutionSource = 0;
    // Secret (time-wizard-growth.js): only for human seats (humanSeats) holding a Time Wizard; recorded with the duel.
    if (this.humanSeats?.length)
      args[8] = withGrowth(args[8], args, this.humanSeats, this.data);
    // Blindfold, the boss curse (masked-monsters.js): which of the opponent's monsters you see as face-down cards.
    this.maskedMonsters = new MaskedMonsters(maskedChance(args[8]), args[5]);
    return super.start(...args);
  }
  // flag Dec 7 (40302b26c6): Pandemonium's waiver is not optional ("Neither player pays LP for the Standby Phase of "Archfiend"
  // monsters."). EDOPro asks the paying player whether to use it instead of paying (EFFECT_LPCOST_REPLACE, system string 218);
  // that prompt read "Card 0" and could only be confirmed by tapping the opponent's Field Spell. It is answered yes here for
  // every seat, so the cost is always waived and the waiver event (Terrorking Magnus) still fires.
  advance() {
    let result = super.advance();
    for (
      let i = 0;
      i < 20 &&
      !this.finished &&
      this.pending?.type === M.SELECT_EFFECTYN &&
      Number(this.pending.description) === 218 &&
      Number(this.pending.code) === 94585852;
      i++
    ) {
      this.core.duelSetResponse(this.h, { type: R.SELECT_EFFECTYN, yes: true });
      result = super.advance();
    }
    // Dec 23c (flag 9e1e6f8e): a player at 0 LP has lost at once (official rule: the Duel ends immediately, even while an
    // effect resolves), but the core only checks once the effect is done, so Proton Blast's "destroy 1 card" after its lethal
    // 500 damage still asked the winner to pick a card and the duel looked frozen at 0 LP. The other player's prompts are
    // answered automatically until the core ends the duel; a prompt for the player at 0 LP (an effect that saves them) stays.
    for (
      let i = 0;
      i < 50 &&
      !this.finished &&
      this.pending &&
      this.lp?.[1 - this.pending.player] <= 0 &&
      this.lp?.[this.pending.player] > 0;
      i++
    ) {
      this.core.duelSetResponse(this.h, this.auto(this.pending));
      result = super.advance();
    }
    return result;
  }
  // Ordeal of a Traveler shows its controller's random hand card to the attacker, and the hand is shuffled after.
  // ordealKnown[side] holds codes of distinct cards in that side's hand the other side has seen this way. Cards that
  // join the hand only add unknowns; a card leaving face-up drops its code; one leaving unseen (Set, to the deck,
  // to the other hand) or a Tag hand swap clears it. A repeat of a known code may be the same card, so it isn't added.
  ordealMemory(m) {
    const known = (this.ordealKnown ??= [[], []]);
    if (
      m.type === M.CONFIRM_CARDS &&
      this.name(this.effect?.code) === "Ordeal of a Traveler"
    ) {
      for (const c of m.cards || [])
        if (
          c.location === L.HAND &&
          c.code &&
          c.controller !== m.player &&
          !known[c.controller].includes(c.code)
        )
          known[c.controller].push(c.code);
    }
    if (m.type === M.TAG_SWAP && known[m.player]) known[m.player] = [];
    if (
      m.type === M.MOVE &&
      m.from?.location === L.HAND &&
      known[m.from.controller]?.length
    ) {
      const side = m.from.controller,
        destination = m.to || {};
      const seen =
        ([L.GRAVE, L.REMOVED, L.MZONE, L.SZONE].includes(
          destination.location,
        ) &&
          !!(destination.position & 5)) ||
        destination.location === L.GRAVE;
      // flag Dec 20b (342e60a4): a card Set face-down in the Spell & Trap Zone is no Monster, and one Set in the Monster Zone is
      // a Monster: the known codes of the other kind stay. Robbin' Goblin Set in the S/T Zone wiped the known Shinato.
      const setKind =
        destination.location === L.SZONE
          ? 1
          : destination.location === L.MZONE
            ? 6
            : 0;
      if (!seen && setKind)
        known[side] = known[side].filter(
          (code) => (this.data?.[code]?.type || 0) & setKind,
        );
      else if (!seen) known[side] = [];
      else {
        const i = known[side].indexOf(m.card);
        if (i >= 0) known[side].splice(i, 1);
      }
    }
  }
  // Ordeal of a Traveler: when the CPU attacks directly with several monsters, may swing the weaker one first so the
  // revealed hand card is learned before the strong attack. Returns the (possibly changed) battle choice `choice`.
  ordealProbeFirst(m, choice) {
    const player = m.player,
      foe = 1 - player,
      hand = this.query(foe, L.HAND).filter(Boolean).length;
    if (hand < 1 || hand > 2 || this.ordealHand(foe)) return choice;
    if (
      !this.query(foe, L.SZONE).some(
        (c) =>
          c &&
          c.position & 5 &&
          !c.is_disabled &&
          this.name(c.code) === "Ordeal of a Traveler",
      )
    )
      return choice;
    // Only direct attacks: with blockers the order decides the battles, and that plan stays as it is.
    if (this.query(foe, L.MZONE).some(Boolean) || this.battleProtected?.[foe])
      return choice;
    // The attacker's current ATK on the field.
    const power = (attacker) => {
      const live = this.query(player, L.MZONE)[attacker.sequence];
      return live?.attack ?? attacker.attack ?? 0;
    };
    const chosen = m.attacks[choice.index],
      keep = m.attacks.map((_, i) => i).filter((i) => i !== choice.index);
    if (!chosen || !keep.length) return choice;
    const target = this.expertTarget,
      next = this.chooseDecision({
        ...m,
        attacks: keep.map((i) => m.attacks[i]),
      });
    if (next?.action !== B.SELECT_BATTLE)
      return ((this.expertTarget = target), choice);
    const probe = m.attacks[keep[next.index]];
    if (!(power(probe) < power(chosen)))
      return ((this.expertTarget = target), choice);
    return { ...next, index: keep[next.index] };
  }
  // The player's Straw Doll (Discord Dec 12, Liliana: the CPU does not play around it; user: "if the relic is in effect it
  // should attack with it's weaker monster first and then the strong one"). It nullifies the first battle damage the player
  // would take in our turn, once per turn: with only direct attacks left, the weakest planned attack goes first and uses it up.
  strawDollProbeFirst(m, r) {
    const p = m.player,
      foe = 1 - p;
    if (
      foe !== 0 ||
      m.attacks.length < 2 ||
      this.strawDollTurn === this.presentationDuel + ":" + this.turn ||
      !(this.aiModifiers?.activeRelics?.[foe] || []).includes("straw_doll")
    )
      return r;
    if (this.query(foe, L.MZONE).some(Boolean) || this.battleProtected?.[foe])
      return r;
    const power = (c) => {
      const live = this.query(p, L.MZONE)[c.sequence];
      return live?.attack ?? c.attack ?? 0;
    };
    const target = this.expertTarget;
    let pick = r.index,
      left = m.attacks.map((_, i) => i).filter((i) => i !== r.index);
    // Only attacks the plan makes anyway: ask it again without each attacker it has picked.
    while (left.length) {
      const next = this.chooseDecision({
        ...m,
        attacks: left.map((i) => m.attacks[i]),
      });
      if (next?.action !== B.SELECT_BATTLE) break;
      const i = left[next.index];
      left = left.filter((x) => x !== i);
      if (
        power(m.attacks[i]) > 0 &&
        power(m.attacks[i]) < power(m.attacks[pick])
      )
        pick = i;
    }
    this.expertTarget = target;
    return pick === r.index ? r : { ...r, index: pick };
  }
  // The opponent's hand codes the CPU has seen through Ordeal, when they account for every card in it.
  ordealHand(side) {
    const known = this.ordealKnown?.[side] || [];
    const handSize = this.query(side, L.HAND).filter(Boolean).length;
    return handSize && known.length === handSize ? known : null;
  }
  // Hand cards the other player has been shown (Paul McGregor deck review, 2026-11-28; a Discord player asked whether the
  // CPU sees their hand: it only remembers what was revealed). handSeen[side].codes: codes seen in that hand, replaced by a
  // look at the whole hand (Great Phantom Thief, Mind Crush), added to by a single reveal (a searched card). gone: cards
  // that left that hand unseen since (Set, back to the Deck, to the other hand), any of which may have been a seen one. A
  // card leaving face-up drops its code. Only CONFIRM_CARDS and public moves feed it, never the engine's hidden codes.
  handMemory(m) {
    const seen = (this.handSeen ??= [
      { codes: [], gone: 0 },
      { codes: [], gone: 0 },
    ]);
    if (m.type === M.CONFIRM_CARDS)
      for (const side of [0, 1]) {
        if (side === m.player) continue;
        const shown = (m.cards || [])
          .filter(
            (c) => c.location === L.HAND && c.controller === side && c.code,
          )
          .map((c) => c.code);
        if (!shown.length) continue;
        if (shown.length >= this.query(side, L.HAND).filter(Boolean).length)
          seen[side] = { codes: shown, gone: 0 };
        else
          for (const code of new Set(shown)) {
            const need = shown.filter((x) => x === code).length;
            for (
              let have = seen[side].codes.filter((x) => x === code).length;
              have < need;
              have++
            )
              seen[side].codes.push(code);
          }
      }
    if (m.type === M.TAG_SWAP && seen[m.player])
      seen[m.player] = { codes: [], gone: 0 };
    if (
      m.type === M.MOVE &&
      m.from?.location === L.HAND &&
      seen[m.from.controller]?.codes.length
    ) {
      const memo = seen[m.from.controller],
        destination = m.to || {};
      if (
        destination.location === L.GRAVE ||
        ([L.REMOVED, L.MZONE, L.SZONE].includes(destination.location) &&
          !!(destination.position & 5))
      ) {
        const i = memo.codes.indexOf(m.card);
        if (i >= 0) memo.codes.splice(i, 1);
      } else memo.gone++;
      if (memo.gone >= memo.codes.length)
        seen[m.from.controller] = { codes: [], gone: 0 };
    }
  }
  // What `viewer` knows of side's hand: sure = code -> copies certainly there now (a revealed or public card, or a seen copy
  // beyond the unseen departures); maybe = codes seen there that may since have left unseen; kept/seen = how many of the seen
  // cards are surely still there out of how many were seen (4 seen and 1 Set since: at least 3 of the 4 remain).
  knownHand(viewer, side) {
    const sure = new Map(),
      maybe = new Set(),
      count = (list, code) => list.filter((x) => x === code).length;
    const memo = side === viewer ? null : this.handSeen?.[side];
    const shown = this.query(side, L.HAND)
      .map(
        (c, sequence) =>
          c && { ...c, controller: side, location: L.HAND, sequence },
      )
      .filter((c) => c && this.handRevealed(viewer, c))
      .map((c) => c.code);
    for (const code of new Set([...shown, ...(memo?.codes || [])])) {
      const copies = Math.max(
        count(shown, code),
        memo ? count(memo.codes, code) - memo.gone : 0,
      );
      if (copies > 0) sure.set(code, copies);
      else maybe.add(code);
    }
    return {
      sure,
      maybe,
      kept: memo ? Math.max(0, memo.codes.length - memo.gone) : 0,
      seen: memo?.codes.length || 0,
    };
  }
  // A name from our own Deck (we know its list, not its order): `preferred` while a copy is left (Kurijada's note: Chaos
  // Necromancer first), else the name with the most copies. null: none of them can be declared.
  ownDeckNamePick(m, player, preferred) {
    const allowed = new Map(
      this.choices(m)
        .filter((c) => c.code)
        .map((c) => [Number(c.code), c.response]),
    );
    const counts = new Map();
    for (const c of this.query(player, L.DECK))
      if (c?.code && allowed.has(Number(c.code)))
        counts.set(c.code, (counts.get(c.code) || 0) + 1);
    if (!counts.size) return null;
    const wanted = [...counts.keys()].find(
      (code) => this.name(code) === preferred,
    );
    const code =
      wanted ?? [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    return allowed.get(Number(code));
  }
  // Great Phantom Thief and Mind Crush name a card: one known to be in their hand (most copies, then the most dangerous),
  // then one seen there earlier, then a guess from the cards they have shown (field, Graveyard, banished) that they may hold
  // another copy of. Never a hidden card. null: no name to suggest.
  handNamePick(m, player) {
    const allowed = new Map(
      this.choices(m)
        .filter((c) => c.code)
        .map((c) => [Number(c.code), c.response]),
    );
    if (!allowed.size) return null;
    const { sure, maybe } = this.knownHand(player, 1 - player);
    // How much a named card would hurt: a monster's higher stat, 1800 for a Spell or Trap.
    const danger = (code) => {
      const cardData = this.data[code] || {};
      return cardData.type & 1
        ? Math.max(cardData.attack || 0, cardData.defense || 0)
        : 1800;
    };
    const best = (codes) =>
      codes
        .filter((code) => allowed.has(Number(code)))
        .sort(
          (a, b) =>
            (sure.get(b) || 1) * danger(b) - (sure.get(a) || 1) * danger(a) ||
            a - b,
        )[0];
    const known = best([...sure.keys()]) ?? best([...maybe]);
    if (known !== undefined) return allowed.get(Number(known));
    const shown = [L.GRAVE, L.MZONE, L.SZONE, L.REMOVED]
      .flatMap((l) => this.query(1 - player, l))
      .filter(
        (c) =>
          c?.code &&
          (c.location === L.GRAVE || c.position & 5) &&
          !(this.data[c.code]?.type & TYPE_TOKEN) &&
          (c.owner ?? 1 - player) === 1 - player,
      )
      .map((c) => c.code);
    const counts = new Map();
    for (const code of shown) counts.set(code, (counts.get(code) || 0) + 1);
    const pool = [...counts]
      .filter(([code, n]) => n < 3 && allowed.has(Number(code)))
      .sort((a, b) => a[0] - b[0]);
    if (!pool.length) return null;
    let hash =
      (this.reasoningSeed ^
        Math.imul(this.turn, HASH_GOLDEN) ^
        Math.imul(
          (this.handNameGuesses = (this.handNameGuesses || 0) + 1),
          HASH_PRIME_2,
        )) >>>
      0;
    hash = Math.imul(hash ^ (hash >>> 16), MIX_MULTIPLIER_1);
    hash = (hash ^ (hash >>> 15)) >>> 0;
    return allowed.get(Number(pool[hash % pool.length][0]));
  }
  // Discord Dec 19 #7 (TricMagic, Dec 17): the duel log names cards that reach a hand in the open: a draw or an add while that
  // hand is kept revealed (Ceremonial Bell, Eye of Truth) or the drawn card was face-up on the Deck, and a hand card revealed
  // to the other player (a searched card). Only public cards: both human seats read this log (tag-duel.js seatLogs).
  logOpenHand(m) {
    const who = (p) => (p === 0 ? "You · " : "Opponent · "),
      open = (c) => !!(c && (c.isPublic || c.is_public));
    const list = (codes) => codes.map((code) => this.name(code)).join(", ");
    if (m.type === M.DRAW) {
      const hand = this.query(m.player, L.HAND).filter(Boolean);
      const shown = (m.drawn || [])
        .filter(
          (d) =>
            Number(d.code) &&
            (d.position & 5 ||
              hand.some((c) => c.code === Number(d.code) && open(c))),
        )
        .map((d) => Number(d.code));
      if (shown.length)
        this.logs.unshift(
          who(m.player) + "Drew " + list(shown) + " (revealed)",
        );
    }
    if (
      m.type === M.MOVE &&
      m.to?.location === L.HAND &&
      m.from?.location !== L.HAND &&
      Number(m.card)
    ) {
      const hand = this.query(m.to.controller, L.HAND),
        at = hand[m.to.sequence],
        code = Number(m.card);
      if (
        at?.code === code
          ? open(at)
          : hand.some((c) => c?.code === code && open(c))
      )
        this.logs.unshift(
          who(m.to.controller) +
            "Added " +
            this.name(code) +
            " to the hand (revealed)",
        );
    }
    if (
      m.type === M.CONFIRM_CARDS &&
      this.name(this.effect?.code) !== "Ordeal of a Traveler"
    ) {
      // A card already kept revealed was logged when it arrived.
      for (const side of [0, 1]) {
        if (side === m.player) continue;
        const hand = this.query(side, L.HAND),
          shown = (m.cards || [])
            .filter(
              (c) =>
                c.location === L.HAND &&
                c.controller === side &&
                c.code &&
                !open(hand[c.sequence]),
            )
            .map((c) => c.code);
        if (shown.length)
          this.logs.unshift(who(side) + "Revealed " + list(shown));
      }
    }
  }
  // True when `viewer` may see this hand card's code: it is public, or was revealed to them (revealedHands).
  handRevealed(viewer, card) {
    return (
      !!card?.code &&
      (!!card.isPublic ||
        !!card.is_public ||
        this.revealedHands?.[viewer]?.[
          card.controller + ":" + card.sequence
        ] === card.code)
    );
  }
  // A relic's prompt names its relic, whatever the motion settings (Discord, Deds, 2026-11-21: several relics asked at
  // the start of a duel and the art cue alone was skipped). passives.py sends a relic hint just before each relic prompt:
  // 1850000000+i (art cue too), 1860000000+i (name only) or 1800000000+i (the relic acting, e.g. before a summon's zone
  // pick). It labels the prompts that follow with only hints in between; anything else ends it.
  trackPromptRelic(m) {
    if (m.type === M.HINT) {
      if (m.hint_type !== 2) return;
      const hint = Number(m.hint),
        relicIndex =
          hint >= RELIC_HINT && hint < RELIC_HINT_END
            ? (hint - RELIC_HINT) % RELIC_HINT_BAND
            : -1,
        band = Math.floor((hint - RELIC_HINT) / RELIC_HINT_BAND);
      const relic = [0, 5, 6].includes(band)
        ? this.aiModifiers?.relicFeedback?.[relicIndex]
        : null;
      if (relic) {
        this.promptRelic = {
          relic,
          player: m.player,
          plain: band === 0,
          asked: null,
        };
        return;
      }
      // A card named as the source of what follows (prompt-sources.js) is not the relic (user, 2026-12-14).
      if (forcedSourceCode(m.hint)) this.promptRelic = null;
      return;
    }
    const ask = this.promptRelic;
    if (!ask) return;
    // Wrong sources in prompts (user, 2026-12-14: "effects credited to the wrong source"). Every prompt in a relic's Lua has
    // its own ask or name hint right before it (test_relic_ask.mjs audits all of them), so the label covers only the prompt
    // after that hint and the core's own follow-ups to it: the zone and position picks of what it summons or moves, and
    // the next round of a pick-and-unpick choice. A card's prompt after the relic's (a "No" to the relic, then the card's
    // own Yes/No or option with only selection hints between) read "Relic effect <relic>".
    // A plain "the relic acted" hint (band 0) names only those follow-ups: its card choices, Yes/No and options are someone
    // else's, such as the End Phase hand-size discard that read "Relic effect Healing Echo" (Discord, Kamon, 2026-11-29).
    const followUp =
      FOLLOW_UPS.has(m.type) ||
      (m.type === M.SELECT_UNSELECT_CARD && ask.asked === m.type);
    if (
      m.player === ask.player &&
      RELIC_PROMPTS.has(m.type) &&
      ((ask.asked === null && !ask.plain) || followUp)
    ) {
      m.relic = ask.relic;
      ask.asked ??= m.type;
      return;
    }
    this.promptRelic = null;
  }
  // Called for every engine message `m`. Updates the duel memories and queues cues
  // (this.visuals, this.events) for the screen. HINT messages with hint_type 2 carry game data as large numbers in
  // m.hint: each range below belongs to one sender (passives.py, mod_events.py, prompt-sources.js).
  onMessage(m) {
    this.fusionMaterialCandidates ??= [];
    this.fusionMaterialCandidateKeys ??= new Set();
    // Changed stats on a hand card (passives.py "misprints"): hint 1950000000 + 2 * hand position (+1 while changed) says
    // whether a hand card's stats were changed; the next hint (2100000000000 + position * 1e10 + ATK * 1e5 + DEF) holds them.
    if (m.type === M.HINT && m.hint_type === 2) {
      const marker = Number(m.hint) - 1950000000;
      if (marker >= 0 && marker < 2000) {
        const hand = this.misprintedHands?.[m.player];
        if (hand) {
          const sequence = Math.floor(marker / 2);
          if (marker % 2) hand.add(sequence);
          else {
            hand.delete(sequence);
            this.misprintedHandStats?.[m.player]?.delete(sequence);
          }
        }
        return;
      }
    }
    if (m.type === M.HINT && m.hint_type === 2) {
      const packed = Number(m.hint) - 2100000000000;
      if (packed >= 0 && packed < 1000000000000) {
        const sequence = Math.floor(packed / 10000000000),
          stats = packed % 10000000000;
        this.misprintedHandStats?.[m.player]?.set(sequence, {
          attack: Math.floor(stats / 100000),
          defense: stats % 100000,
        });
        return;
      }
    }
    trackEffectTargets(this, m, M);
    if (
      m.type === M.HINT &&
      m.hint_type === 2 &&
      Number(m.hint) === 1900000050 &&
      m.player === 0
    )
      this.events.push({ kind: "ancient_treasure", card: 190000050 });
    // Secret (time-wizard-growth.js): the giggle plays on the device whose side it is (cuesFor flips PvP seat 1).
    if (
      m.type === M.HINT &&
      m.hint_type === 2 &&
      Number(m.hint) === GROWTH_HINT
    )
      this.visuals.push({ kind: "giggle", player: m.player });
    // Thousand-Hand Rite (relics_dec10_c.RITE_HINT): the Ritual Monsters waiting outside the Duel as its Extra Deck. -1
    // starts a new list, then one hint per card; the Extra Deck pile counts and lists them (engine.snapshot, showPile).
    if (m.type === M.HINT && m.hint_type === 2) {
      const riteEntry = Number(m.hint) - 4200000000000;
      if (riteEntry >= -1 && riteEntry < 100000000000) {
        this.riteVault ??= [[], []];
        const list = this.riteVault[m.player ? 1 : 0];
        if (riteEntry < 0) list.length = 0;
        else list.push(riteEntry);
        return;
      }
    }
    // A mod's in-duel event happened (mod_events.py HINT + mod index * 1000 + event index): mod-events.js shows it.
    if (m.type === M.HINT && m.hint_type === 2) {
      const eventIndex = Number(m.hint) - 3800000000000;
      if (eventIndex >= 0 && eventIndex < 100000000) {
        this.visuals.push({
          kind: "mod-event",
          index: eventIndex,
          player: m.player,
        });
        return;
      }
    }
    if (
      m.type === M.HINT &&
      m.hint_type === 2 &&
      Number(m.hint) === 1900000051 &&
      m.player === 0
    ) {
      this.events.push({ kind: "ritual_scar" });
      this.ritualScarSummons = (this.ritualScarSummons || 0) + 1;
    }
    // A mandatory effect names its card before the choice it asks for; the Battle Phase lock is named on a tap (prompt-sources.js).
    if (m.type === M.HINT && m.hint_type === 2) {
      const code = forcedSourceCode(m.hint);
      if (code) {
        this.visuals.push({ kind: "forced-source", code, player: m.player });
        this.forcedSource = code;
      }
      const lock = m.player === 0 && battleLockState(m.hint);
      if (lock) this.battleLock = lock.kind ? lock : null;
    }
    this.trackReborn(m);
    // Straw Doll's hint: the player's once-per-turn battle damage shield is used up this turn (strawDollProbeFirst).
    if (
      m.type === M.HINT &&
      m.hint_type === 2 &&
      this.aiModifiers?.relicFeedback?.[Number(m.hint) - 1800000000] ===
        "straw_doll"
    )
      this.strawDollTurn = this.presentationDuel + ":" + this.turn;
    // Relic cues: hint 1800000000 + relic index = the relic acted; 1850000000 + index = it is about to ask the player something.
    // flag Dec 7 (05f83c7b2d): the cue says whose relic acted. Relic Mirror gives the CPU copies of the player's relics and their
    // hints go to player 1; the player's own Solemn relic used to flash (and count as spent) when the CPU's copy negated a card.
    if (m.type === M.HINT && m.hint_type === 2) {
      const relicIndex = Number(m.hint) - RELIC_HINT,
        relic = this.aiModifiers?.relicFeedback?.[relicIndex];
      if (relic) this.visuals.push({ kind: "relic", relic, player: m.player });
      // Solemn Relic / Royal Guard: the player's once-per-Duel negate is spent (negateShieldUp, user 2026-12-14).
      if (m.player === 0 && NEGATE_SHIELDS.has(relic))
        this.negateShieldsSpent = {
          duel: this.presentationDuel,
          n: this.negateShieldsUsed() + 1,
        };
      const asking =
        this.aiModifiers?.relicFeedback?.[Number(m.hint) - RELIC_ASK_HINT];
      if (asking)
        this.visuals.push({
          kind: "relic-ask",
          relic: asking,
          player: m.player,
        });
    }
    this.trackPromptRelic(m);
    if ([M.NEW_TURN, M.NEW_PHASE].includes(m.type))
      this.cancelledAttacks?.clear();
    // releasedForSet counts Tributes paid for a Set this turn, so the Set monster can be remembered as a Tribute Set (tributeSets).
    if (m.type === M.NEW_TURN) this.releasedForSet = [0, 0];
    // Locked zones (Dragunfire, Discord 2026-11-21; user 2026-11-22: cross out every locked zone, whatever locks it). The
    // core reports zones disabled by effects (FIELD_DISABLED, bits for engine player 0 then 1 at +16); a Trap Monster keeps
    // the Spell & Trap Zone it came from, which no message reports, so its move is remembered until it leaves that zone.
    if (m.type === M.FIELD_DISABLED)
      this.disabledField = Number(m.field_mask) >>> 0;
    if (m.type === M.MOVE && m.from && m.to) {
      const zones = (this.trapMonsterZones ??= [new Map(), new Map()]),
        from = m.from,
        to = m.to;
      // flag Dec 15 (a2968e6b): the card is m.card, not m.code, so this never recorded a zone before; and a Trap Monster that moves
      // between Monster Zones keeps the Spell & Trap Zone it holds.
      if (from.location === L.MZONE) {
        const held = zones[from.controller]?.get(from.sequence);
        zones[from.controller]?.delete(from.sequence);
        if (
          held !== undefined &&
          to.location === L.MZONE &&
          to.controller === from.controller
        )
          zones[to.controller].set(to.sequence, held);
      }
      if (
        from.location === L.SZONE &&
        to.location === L.MZONE &&
        from.controller === to.controller &&
        from.sequence < 5 &&
        this.cards.get(Number(m.card))?.data?.type & 4
      )
        zones[to.controller]?.set(to.sequence, from.sequence);
    }
    if (m.type === M.MOVE) {
      const reason =
        m.reason ??
        (m.wire?.length >= 29
          ? new DataView(Uint8Array.from(m.wire).buffer).getUint32(25, true)
          : 0);
      const old = this.fieldKnowledge.key(m.from),
        next = this.fieldKnowledge.key(m.to),
        was = this.tributeSets.has(old);
      this.tributeSets.delete(old);
      this.tributeSets.delete(next);
      if (was && m.from.location === L.MZONE && m.to.location === L.MZONE)
        this.tributeSets.add(next);
      // reason bits: 2 = REASON_RELEASE, 16 = REASON_SUMMON (Tributed for a Summon).
      if (m.from.location === L.MZONE && reason & 2 && reason & 16)
        this.releasedForSet[m.from.controller]++;
      // cpu-decks forum review 2026-12-14 (Black Luster Soldier deck, Super Rejuvenation): Dragons each player Tributed from
      // the hand or field, or discarded, this turn; Super Rejuvenation draws that many in the End Phase. smart_policy reads it
      // (rejuvenationDraws); with no count it was never activated (0 of 4,907 offers). The core's MOVE carries no reason
      // here, so it is read from the moment: a Dragon from the hand to the GY (a discard, a cost, a Ritual Tribute; not a
      // Fusion Material), or from the field to the GY outside the Battle Phase while no chain link resolves (a Tribute
      // Summon or a Tribute cost) or while a Ritual Spell resolves (its Tributes).
      if (
        m.to?.location === L.GRAVE &&
        m.from.controller === m.to.controller &&
        this.cards.get(Number(m.card ?? m.code))?.race === "Dragon"
      ) {
        const solving = this.resolvingChain
            ? this.cards.get(Number(this.resolvingChain))
            : null,
          ritual = ((solving?.data?.type ?? 0) & 0x82) === 0x82;
        const spent =
          m.from.location === L.HAND
            ? !/Fusion Summon/i.test(solving?.desc || "")
            : m.from.location === L.MZONE &&
              (ritual || (!solving && this.phase !== 8));
        if (spent) {
          if (this.dragonsSpent?.turn !== this.turn)
            this.dragonsSpent = { turn: this.turn, n: [0, 0] };
          this.dragonsSpent.n[m.from.controller]++;
        }
      }
    }
    if (m.type === M.SWAP) {
      const firstKey = this.fieldKnowledge.key(m.card1),
        secondKey = this.fieldKnowledge.key(m.card2),
        wasA = this.tributeSets.has(firstKey),
        wasB = this.tributeSets.has(secondKey);
      this.tributeSets.delete(firstKey);
      this.tributeSets.delete(secondKey);
      if (wasA) this.tributeSets.add(secondKey);
      if (wasB) this.tributeSets.add(firstKey);
    }
    if (m.type === M.SHUFFLE_SET_CARD) {
      for (const shuffled of m.cards || []) {
        this.tributeSets.delete(this.fieldKnowledge.key(shuffled.from));
        this.tributeSets.delete(this.fieldKnowledge.key(shuffled.to));
      }
    }
    if (m.type === M.SET && m.location === L.MZONE) {
      if (this.releasedForSet[m.controller])
        this.tributeSets.add(this.fieldKnowledge.key(m));
      this.releasedForSet[m.controller] = 0;
    }
    if ([M.SUMMONING, M.SPSUMMONING, M.CHAIN_END].includes(m.type))
      this.releasedForSet = [0, 0];
    const feedback = effectMessageCue(this, m, M, L);
    if (feedback) {
      this.visuals.push(feedback);
      this.logs.unshift(
        (feedback.player === 0
          ? "You · "
          : feedback.player === 1
            ? "Opponent · "
            : "") + feedback.text,
      );
    }
    // Per-turn memories start fresh each turn.
    if (m.type === M.NEW_TURN) {
      this.limiterDoom = new Set();
      this.piercingTurn = {};
      this.piercingCards = new Map();
      this.attacksThisTurn = new Map();
      this.extraAttacks = new Map();
      this.directAttackers = new Set();
      this.dragonsSpent =
        null; /* cpu-decks forum review 2026-12-14: Super Rejuvenation's count is per turn; a duel restarted on the same engine kept the last duel's (sim after2 game 42) */
    }
    // Last Will: a monster went from its controller's field to their GY this turn. A monster whose
    // Summon was negated (Horn of Heaven, Solemn Judgment) never was on the field, and the card ignores it.
    const negatedSummon =
      m.type === M.MOVE &&
      this.summoningPlayer === m.from?.controller &&
      this.lastSummoned?.some(
        (x) =>
          x.controller === m.from.controller &&
          x.location === m.from.location &&
          x.sequence === m.from.sequence,
      );
    if (
      m.type === M.MOVE &&
      m.from?.location === L.MZONE &&
      m.to?.location === L.GRAVE &&
      m.to.controller === m.from.controller &&
      !negatedSummon
    )
      (this.fieldToGraveTurn ??= [0, 0])[m.from.controller] = this.turn;
    // A monster leaving its zone loses its per-monster turn memories (keys are "controller:sequence").
    if (m.type === M.MOVE && m.from?.location === L.MZONE) {
      this.piercingCards?.delete(`${m.from.controller}:${m.from.sequence}`);
      this.attacksThisTurn?.delete(`${m.from.controller}:${m.from.sequence}`);
      this.extraAttacks?.delete(`${m.from.controller}:${m.from.sequence}`);
      this.attackLocks?.delete(`${m.from.controller}:${m.from.sequence}`);
      this.limiterDoom?.delete(`${m.from.controller}:${m.from.sequence}`);
      this.directAttackers?.delete(`${m.from.controller}:${m.from.sequence}`);
    }
    // Rare Metalmorph negates the first Spell that targets its monster, ours included: remember the shield until a Spell
    // targeting that monster resolves or either card leaves (Vagabond deck review, 2026-11-29: our own Rush Recklessly was
    // negated by it and Gradius lost the battle). smart_policy metalmorphShielded reads it.
    if (m.type === M.CHAIN_SOLVED) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size),
        monsterTargets = (link?.targets || []).filter(
          (t) => t.location === L.MZONE,
        ),
        key = (t) => `${t.controller}:${t.sequence}`;
      if (link && this.name(link.code) === "Rare Metalmorph" && !link.inactive)
        for (const t of monsterTargets)
          (this.metalmorphShields ??= new Map()).set(key(t), {
            controller: link.player,
            sequence: link.sequence,
          });
      else if (
        link &&
        this.metalmorphShields?.size &&
        this.data?.[link.code]?.type & 2
      )
        for (const t of monsterTargets) this.metalmorphShields.delete(key(t));
    }
    if (
      m.type === M.MOVE &&
      this.metalmorphShields?.size &&
      (m.from?.location === L.MZONE || m.from?.location === L.SZONE)
    )
      for (const [zoneKey, shield] of this.metalmorphShields)
        if (
          m.from.location === L.MZONE
            ? zoneKey === `${m.from.controller}:${m.from.sequence}`
            : shield.controller === m.from.controller &&
              shield.sequence === m.from.sequence
        )
          this.metalmorphShields.delete(zoneKey);
    // When a chain link resolves, remember effects the CPU needs later this turn (extra attacks, attack locks, piercing damage...).
    if (m.type === M.CHAIN_SOLVED) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size);
      if (link && !link.inactive) {
        const cardName = this.name(link.code);
        if (cardName === "Meteorain")
          (this.piercingTurn ??= {})[link.player] = this.turn;
        if (cardName === "Exarion Universe")
          (this.piercingCards ??= new Map()).set(
            `${link.player}:${link.sequence}`,
            link.code,
          );
        if (
          link.location === L.MZONE &&
          /can attack twice/i.test(this.cards.get(link.code)?.desc || "")
        )
          (this.extraAttacks ??= new Map()).set(
            `${link.player}:${link.sequence}`,
            link.code,
          );
        if (
          [
            "Spellbinding Circle",
            "Nightmare Wheel",
            "Shadow Spell",
            "Fiendish Chain",
          ].includes(cardName)
        )
          for (const target of link.targets || [])
            if (target.location === L.MZONE)
              this.attackLocks.set(`${target.controller}:${target.sequence}`, {
                code: link.code,
                controller: link.player,
                location: link.location,
                sequence: link.sequence,
              });
        if (cardName === "Limiter Removal")
          for (const c of this.query(link.player, L.MZONE).filter(Boolean))
            if (this.cards.get(c.code)?.race === "Machine")
              this.limiterDoom.add(`${link.player}:${c.sequence}`);
        // Overpowering Eye's target can attack directly this turn; the manual switch below keeps it in Attack Position
        // (Ethan Shark T1 deck review, 2026-11-29: Dark Assailant went to Defense right after the Eye, which was wasted).
        if (cardName === "Overpowering Eye")
          for (const t of link.targets || [])
            if (t.location === L.MZONE)
              (this.directAttackers ??= new Set()).add(
                `${t.controller}:${t.sequence}`,
              );
      }
    }

    // Card links such as Viser Des's target: the effect only works while both cards stay where they are (flag, 2026-11-05).
    if (m.type === M.CARD_TARGET && m.card?.location === L.MZONE && m.target)
      (this.cardTargets ??= new Map()).set(
        `${m.card.controller}:${m.card.sequence}`,
        {
          controller: m.target.controller,
          location: m.target.location,
          sequence: m.target.sequence,
        },
      );
    if (this.cardTargets?.size) {
      // Forgets remembered targets involving a card that left its zone (as the targeting card or as the target).
      const gone = (card) =>
        card &&
        [...this.cardTargets].forEach(([key, target]) => {
          if (
            (key === `${card.controller}:${card.sequence}` &&
              card.location === L.MZONE) ||
            (target.controller === card.controller &&
              target.location === card.location &&
              target.sequence === card.sequence)
          )
            this.cardTargets.delete(key);
        });
      if (m.type === M.CANCEL_TARGET && m.card)
        this.cardTargets.delete(`${m.card.controller}:${m.card.sequence}`);
      if (m.type === M.MOVE) gone(m.from);
      if (m.type === M.SWAP) {
        gone(m.card1);
        gone(m.card2);
      }
      if (m.type === M.POS_CHANGE && (m.position ?? m.current_position) & 10)
        gone({
          controller: m.controller,
          location: m.location,
          sequence: m.sequence,
        });
    }
    if (m.type === M.MOVE && m.from?.location === L.SZONE)
      for (const [target, source] of this.attackLocks || [])
        if (
          source.controller === m.from.controller &&
          source.sequence === m.from.sequence
        )
          this.attackLocks.delete(target);
    // CARD_HINT card_hint 1 = turn counter shown on a card (CHINT_TURN), 3 = a declared Type (CHINT_RACE, a bit mask).
    // Position masks: & 5 = face-up (POS_FACEUP), & 10 = face-down (POS_FACEDOWN).
    // Read the core's public turn-counter hints rather than guessing elapsed turns.
    this.cardTurnCounts ??= new Map();
    const counterKey = (c) => `${c.controller}:${c.location}:${c.sequence}`;
    this.declaredRaces ??= new Map();
    if (m.type === M.CARD_HINT && m.card_hint === 3)
      this.declaredRaces.set(counterKey(m), BigInt(m.description));
    if (m.type === M.MOVE) {
      const race = this.declaredRaces.get(counterKey(m.from));
      this.declaredRaces.delete(counterKey(m.from));
      this.declaredRaces.delete(counterKey(m.to));
      if (
        race !== undefined &&
        m.from.location === L.MZONE &&
        m.to.location === L.MZONE &&
        !(m.to.position & 10)
      )
        this.declaredRaces.set(counterKey(m.to), race);
    }
    if (m.type === M.POS_CHANGE && (m.position ?? m.current_position) & 10)
      this.declaredRaces.delete(counterKey(m));
    // flag Nov 30: remember a face-up monster just turned face-down (Royal Keeper), so Shadow of Eyes can tell it is a FLIP monster.
    if (m.type === M.POS_CHANGE)
      this.lastTurnedSet =
        (m.prev_position ?? m.previous_position ?? 0) & 5 &&
        (m.position ?? m.current_position ?? 0) & 10
          ? { code: m.code, controller: m.controller, turn: this.turn }
          : null;
    if (m.type === M.SET || m.type === M.SPSUMMONED) this.lastTurnedSet = null;
    // flag Dec 20b (13f6e103): Normal Summoned, Flip Summoned or flipped face-up (by battle too) this turn: a Spirit returns at the End Phase.
    if (
      m.type === M.SUMMONING ||
      m.type === M.FLIPSUMMONING ||
      (m.type === M.POS_CHANGE &&
        (m.prev_position ?? m.previous_position ?? 0) & 10 &&
        (m.position ?? m.current_position ?? 0) & 5)
    )
      (this.spiritUpTurn ??= new Map()).set(`${m.controller}:${m.sequence}`, {
        code: m.code,
        turn: this.turn,
      });
    if (m.type === M.SWAP) {
      const firstKey = counterKey(m.card1),
        secondKey = counterKey(m.card2),
        firstRace = this.declaredRaces.get(firstKey),
        secondRace = this.declaredRaces.get(secondKey);
      this.declaredRaces.delete(firstKey);
      this.declaredRaces.delete(secondKey);
      if (firstRace !== undefined) this.declaredRaces.set(secondKey, firstRace);
      if (secondRace !== undefined)
        this.declaredRaces.set(firstKey, secondRace);
    }
    if (m.type === M.CARD_HINT && m.card_hint === 1)
      this.cardTurnCounts.set(counterKey(m), Number(m.description));
    if (m.type === M.MOVE) {
      const count = this.cardTurnCounts.get(counterKey(m.from));
      this.cardTurnCounts.delete(counterKey(m.from));
      this.cardTurnCounts.delete(counterKey(m.to));
      if (
        count !== undefined &&
        m.from.location === L.SZONE &&
        m.to.location === L.SZONE
      )
        this.cardTurnCounts.set(counterKey(m.to), count);
    }
    if (m.type === M.POS_CHANGE && (m.position ?? m.current_position) & 10)
      this.cardTurnCounts.delete(counterKey(m));
    // Time Machine restores control to the side that lost the monster, not its owner.
    if (
      [M.NEW_TURN, M.NEW_PHASE, M.ATTACK, M.DAMAGE_STEP_START].includes(m.type)
    )
      this.battleLosses = [];
    if (
      m.type === M.MOVE &&
      this.inDamageStep &&
      m.from?.location === L.MZONE &&
      m.to?.location === L.GRAVE
    )
      (this.battleLosses ??= []).push({
        code: m.card,
        controller: m.from.controller,
        graveController: m.to.controller,
      });
    // field-knowledge.js keeps which face-down cards each side has seen.
    this.fieldKnowledge.message(m, M, L);
    this.maskedMonsters?.message(m, M, L);
    // revealedHands[viewer] = {"controller:sequence": code} for hand cards that viewer was shown.
    this.revealedHands ??= [{}, {}];
    if ([M.CONFIRM_DECKTOP, M.CONFIRM_EXTRATOP].includes(m.type)) {
      const cards = (m.cards || [])
        .filter((c) => c.code)
        .map((c) => ({ ...c }));
      if (cards.length) {
        const source = this.name(this.resolvingChain || this.effect?.code);
        const text =
          (source ? source + " — " : "") + "Excavated cards (top first)";
        this.logs.unshift(
          text + ": " + cards.map((c) => this.name(c.code)).join(", "),
        );
        this.visuals.push({
          kind: "reveal",
          public: true,
          excavation: true,
          cards,
          text,
        });
      }
    }
    if (m.type === M.CONFIRM_CARDS) {
      for (const c of m.cards || [])
        if (c.location === L.HAND && c.code)
          this.revealedHands[m.player][c.controller + ":" + c.sequence] =
            c.code;
      const ordeal = this.name(this.effect?.code) === "Ordeal of a Traveler";
      const cards = (m.cards || []).filter(
        (c) =>
          c.location === L.HAND && (ordeal || c.controller !== 0) && c.code,
      );
      if (ordeal && cards.length) {
        const text =
          "Ordeal revealed " + cards.map((c) => this.name(c.code)).join(", ");
        this.logs.unshift(text);
        this.visuals.push({
          kind: "reveal",
          cards: cards.map((c) => ({ ...c })),
          text,
        });
      }
      // PvP (Draft, Ultimate Collector): engine player 1 is the guest, not a CPU, so a card shown to it gets its cue too
      // (TagDuel.cuesFor keeps a cue for its audience only). Discord, review Dec 21 (CITYDRIVER, Nori): the host's Sangan and
      // Witch of the Black Forest searches never showed on the guest's screen; the guest's showed on the host's.
      if (!ordeal && (m.player === 0 || (this.pvp && m.player === 1))) {
        const shown = (m.cards || []).filter((c) => c.code);
        if (shown.length)
          this.visuals.push({
            kind: "reveal",
            audience: m.player,
            cards: shown.map((c) => ({ ...c })),
            text:
              (this.effect?.code
                ? this.name(this.effect.code)
                : "Card effect") + " — revealed cards",
          });
      }
    }
    this.ordealMemory(m);
    this.handMemory(m);
    this.logOpenHand(m);
    if (
      m.type === M.SHUFFLE_HAND ||
      m.type === M.TAG_SWAP ||
      (m.type === M.MOVE && [m.from?.location, m.to?.location].includes(L.HAND))
    ) {
      const sides = [M.SHUFFLE_HAND, M.TAG_SWAP].includes(m.type)
        ? [m.player]
        : [m.from?.controller, m.to?.controller];
      for (const known of this.revealedHands)
        for (const key of Object.keys(known))
          if (sides.includes(Number(key.split(":")[0]))) delete known[key];
    }

    // Which monster is being Summoned right now, and by whom (used to ignore a negated Summon).
    if ([M.NEW_TURN, M.NEW_PHASE, M.CHAIN_END].includes(m.type))
      this.lastSummoned = [];
    if ([M.SUMMONING, M.SPSUMMONING, M.FLIPSUMMONING].includes(m.type))
      this.summoningPlayer = m.controller;
    if (
      [
        M.SUMMONED,
        M.SPSUMMONED,
        M.FLIPSUMMONED,
        M.NEW_TURN,
        M.CHAIN_END,
      ].includes(m.type)
    )
      this.summoningPlayer = null;
    if (
      [M.SUMMONING, M.SET, M.NEW_TURN, M.NEW_PHASE, M.CHAIN_END].includes(
        m.type,
      )
    )
      this.summonAsk = null;
    if ([M.SUMMONING, M.SPSUMMONING, M.FLIPSUMMONING].includes(m.type))
      this.lastSummoned = [
        {
          controller: m.controller,
          location: m.location,
          sequence: m.sequence,
        },
      ];
    if (m.type === M.DAMAGE_STEP_START) this.inDamageStep = true;
    if (
      [M.DAMAGE_STEP_END, M.NEW_TURN, M.NEW_PHASE, M.ATTACK_DISABLED].includes(
        m.type,
      )
    )
      this.inDamageStep = false;

    // Card codes (groups 10, 11, 13) come as 4400000000000 + group*10^10 + code (passives.py). As group*10^8 + code, a
    // 9-digit code (Mod Maker 201000001+, randomized 19xxxxxxx) spilled into the next groups: each mod card resolving
    // read as 100 opponent cards destroyed outside battle and paid every destroy coin tier (Discord, review Dec 21, Eriko).
    if (m.type === M.HINT && m.hint_type === 2) {
      const raw = Number(m.hint),
        coded = raw - 4400000000000,
        wide = coded >= 0 && coded < 200000000000,
        hint = wide ? coded : raw,
        span = wide ? 10000000000 : 100000000,
        group = Math.floor(hint / span),
        value = hint % span;
      if (group === 10 || group === 11)
        this.events.push({
          kind: "loss_source",
          card: value,
          battle: group === 11,
        });
      if (group >= 14 && group <= 17)
        for (let i = 0; i < Math.min(value, 100); i++)
          this.events.push({
            kind: {
              14: "battle_destroy",
              15: "destroy",
              16: "banish",
              17: "tribute_summons",
            }[group],
          });
      if (group === 12)
        this.events.push({ kind: "loss_damage", amount: value });
      // Ring of Defense: LP the player's own card effects and costs took (approved_relic_effects ring_of_defense).
      if (group === 20 && m.player === 0)
        this.events.push({ kind: "self_lp_loss", amount: value });
      if (group === 13) {
        this.resolutionSource = value;
        this.events.push({ kind: "resolution", card: value });
      }
    }
    if (m.type === M.DAMAGE && m.player === 0) {
      this.events.push({ kind: "loss_damage", amount: m.amount });
      if (this.resolutionSource)
        this.events.push({
          kind: "loss_source",
          card: this.resolutionSource,
          battle: false,
        });
    }
    if (m.type === M.NEW_PHASE)
      this.events.push({ kind: "loss_source", card: 0, battle: false });
    // Attack state: attackCard/attackTarget are the attack in progress, battleOpen is true after the local player's
    // attack declaration until the phase changes, battleProtected[side] marks an attack-stopping effect (Waboku...).
    if (m.type === M.NEW_TURN) {
      this.battleProtected = [false, false];
      this.attackCard = null;
      this.attackTarget = null;
      this.battleOpen = false;
      this.chainedSinceAttack = false;
    }
    if (m.type === M.ATTACK) {
      this.attackCard = m.card;
      this.attackTarget = m.target;
      if (m.card) {
        const key = `${m.card.controller}:${m.card.sequence}`;
        (this.attacksThisTurn ??= new Map()).set(
          key,
          (this.attacksThisTurn.get(key) || 0) + 1,
        );
      }
    }
    // review Dec 22 (f32c200f): The Unhappy Girl: "A monster that battled with this card cannot ... attack while this card is in
    // face-up Attack Position on the field." Remembered when damage calculation starts, for the CPU (smart_policy attackBlocked).
    if (
      m.type === M.DAMAGE_STEP_START &&
      this.attackCard &&
      this.attackTarget
    ) {
      const at = (x) => this.query(x.controller, L.MZONE)[x.sequence];
      const a = at(this.attackCard),
        t = at(this.attackTarget);
      for (const [g, o] of [
        [a, t],
        [t, a],
      ])
        if (
          g &&
          o &&
          g.position & 1 &&
          this.name(g.code) === "The Unhappy Girl"
        )
          (this.unhappyLocks ??= new Map()).set(
            `${o.controller}:${o.sequence}`,
            { controller: g.controller, sequence: g.sequence, code: o.code },
          );
    }
    // A battle command prompt means no attack is in progress: an attacker destroyed on declaration (Widespread Ruin, flag
    // 2a0afff5, 2026-11-27) ends the attack without a damage step or ATTACK_DISABLED, which left the attack arrow up.
    if (
      [
        M.NEW_PHASE,
        M.DAMAGE_STEP_END,
        M.ATTACK_DISABLED,
        M.SELECT_BATTLECMD,
      ].includes(m.type)
    ) {
      this.attackCard = null;
      this.attackTarget = null;
    }
    if (m.type === M.ATTACK && this.player === 0) {
      this.battleOpen = true;
      this.chainedSinceAttack = false;
    }
    if (m.type === M.CHAINING) this.chainedSinceAttack = true;
    if (m.type === M.CHAIN_END) this.chainedSinceAttack = false;
    if (m.type === M.NEW_PHASE) {
      this.battleOpen = false;
      this.chainedSinceAttack = false;
    }
    if (m.type === M.CHAIN_SOLVED) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size);
      if (
        link &&
        !link.inactive &&
        this.name(link.code) === "Cybernetic Fusion Support"
      )
        (this.fusionSupport ??= {})[link.player] = this.turn;
      if (
        link &&
        !link.inactive &&
        ["Waboku", "Threatening Roar", "Negate Attack"].includes(
          this.name(link.code),
        )
      )
        (this.battleProtected ??= [false, false])[link.player] = true;
      // review Dec 23 (744c9bfe, 8b739951): a resolved Half or Nothing already ended their Battle Phase or halved their ATK;
      // smart_policy reads the turn so a second copy is not chained after it.
      if (link && !link.inactive && this.name(link.code) === "Half or Nothing")
        (this.halfOrNothingTurn ??= [0, 0])[link.player] = this.turn;
    }
    // flag Dec 12 (6ae9e3e3): Aegis of the Ocean Dragon Lord leaves its activator's face-up Level 3 or lower WATER monsters
    // indestructible until the End Phase. Stamped with the turn and duel, so smart_policy's removalAffects and battleProof see it.
    if (m.type === M.CHAIN_SOLVED) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size);
      if (
        link &&
        !link.inactive &&
        this.name(link.code) === "Aegis of the Ocean Dragon Lord"
      )
        (this.oceanAegis ??= [null, null])[link.player] =
          `${this.turn}/${this.presentationDuel}`;
    }
    if (m.type === M.HINT && m.player === 0 && Number(m.hint) === 900000003)
      this.events.push({ kind: "fusion_dividend" });
    if (m.type === M.HINT && Number(m.hint) === 900000002)
      this.events.push({ kind: "tribute_dividend" });
    if (m.type === M.HINT && Number(m.hint) === 900000001)
      this.events.push({ kind: "relic_used", relic: "phoenix_rebirth" });
    // activeChain is the live chain: one entry per link, with the effect's card, who activated it and its targets.
    if (m.type === M.CHAINING) {
      this.fusionMaterialCandidates = [];
      this.fusionMaterialCandidateKeys.clear();
      this.chainDepth = m.chain_size || 1;
      (this.activeChain ??= []).push({
        code: m.code,
        player: m.triggering_controller ?? m.player ?? m.controller,
        targets: [],
        location: m.location,
        sequence: m.sequence,
        controller: m.controller,
        link: m.chain_size || 1,
      });
    }
    if (m.type === M.BECOME_TARGET && this.activeChain?.length)
      this.activeChain[this.activeChain.length - 1].targets.push(...m.cards);
    // Chain badge cue for the screen.
    if ([M.CHAIN_SOLVING, M.CHAIN_NEGATED, M.CHAIN_DISABLED].includes(m.type)) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size);
      if (link)
        this.visuals.push({
          kind: "chain",
          stage: m.type === M.CHAIN_SOLVING ? "resolve" : "negated",
          code: link.code,
          link: link.link,
          text: this.name(link.code),
          card: {
            controller: link.controller ?? link.player,
            location: link.location,
            sequence: link.sequence,
          },
        });
    }
    // Final Countdown (CITYDRIVER, Discord 2026-11-18): the card counts turn ends from the Graveyard, where nobody sees it.
    // Each resolved copy is remembered with its turn, so the duel can show the turns left (the activation turn is turn 1).
    // Checked before the link is marked inactive just below.
    if (m.type === M.CHAIN_SOLVED) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size);
      if (link && !link.inactive && link.code === 95308449)
        (this.finalCountdowns ??= []).push({
          player: link.player,
          turn: this.turn,
        });
    }
    // Time Limit (curse, 2026-12-08): the opponent's Final Countdown applies without a chain, so its script sends the cursed
    // player hint 900000200 + the turns already passed (approved_relic_effects.time_limit; 5 when amplified).
    if (m.type === M.HINT && m.hint_type === 2) {
      const passed = Number(m.hint) - 900000200;
      if (passed >= 0 && passed < 20)
        (this.finalCountdowns ??= []).push({
          player: 1 - m.player,
          turn: this.turn - passed,
        });
    }
    // Soul Exchange (Soul deck review, 2026-12-08): the monster it resolved on is the one every Tribute of that player
    // must be this turn; the CPU reads it (smart_policy soulExchanged) to plan Metamorphosis or the summon on it.
    if (m.type === M.CHAIN_SOLVED) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size);
      if (link && !link.inactive && link.code === 68005187 && link.targets?.[0])
        this.soulExchange = {
          player: link.player,
          turn: this.turn,
          target: { ...link.targets[0] },
        };
    }
    if (m.type === M.NEW_TURN) this.soulExchange = null;
    // Once-per-turn protection from destruction by effects (The Seal of Orichalcos, flag ee24a4d9, 2026-11-27): a destroy
    // effect that targeted a card and resolved without moving it spent that card's count this turn. The CPU reads it
    // (smart_policy effectShieldSpent) so it aims at the card again only once the count is gone. Keyed by zone; a card
    // leaving or entering the zone clears it.
    if (m.type === M.CHAIN_SOLVING) this.solvingMoves = [];
    // flag Dec 20 (699a123a): Kazejin, Suijin and Sanga of the Thunder use their ATK-0 effect once while face-up. Keyed by
    // zone, cleared when a card leaves or enters it; smart_policy (zeroAtkGuard) attacks them only once it is spent.
    if (
      m.type === M.CHAINING &&
      m.location === L.MZONE &&
      ["Kazejin", "Suijin", "Sanga of the Thunder"].includes(this.name(m.code))
    )
      (this.zeroAtkUsed ??= new Set()).add(`${m.controller}:${m.sequence}`);
    if (m.type === M.MOVE && this.zeroAtkUsed?.size)
      for (const z of [m.from, m.to])
        if (z?.location === L.MZONE)
          this.zeroAtkUsed.delete(`${z.controller}:${z.sequence}`);
    if (m.type === M.MOVE) {
      if (this.solvingMoves) this.solvingMoves.push(m.from);
      for (const z of [m.from, m.to])
        if (z)
          this.effectShieldUsed?.delete(
            `${z.controller}:${z.location}:${z.sequence}`,
          );
    }
    if (m.type === M.CHAIN_SOLVED) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size);
      // flag Dec 1 (29270e1e4d): smart_policy now also reads a record as "this card survives destroy effects", so only a
      // face-up target of a destroy that does not hang on a die roll or coin toss (Snipe Hunter rolling a 1) is recorded.
      if (
        link &&
        !link.inactive &&
        /destroy/i.test(this.cards.get(link.code)?.desc || "") &&
        !/\b(?:roll|rolls|toss|tosses|coin|dice)\b/i.test(
          this.cards.get(link.code)?.desc || "",
        )
      )
        for (const target of link.targets || [])
          if (
            target &&
            !(this.solvingMoves || []).some(
              (z) =>
                z &&
                z.controller === target.controller &&
                z.location === target.location &&
                z.sequence === target.sequence,
            ) &&
            this.query(target.controller, target.location)?.[target.sequence]
              ?.position & 5
          )
            (this.effectShieldUsed ??= new Map()).set(
              `${target.controller}:${target.location}:${target.sequence}`,
              this.turn,
            );
      // flag Dec 1 (fbdc514f6a): a monster whose own effect from the GY Special Summons it "during your next Standby Phase"
      // (Revival Jam) is coming back: smart_policy selfReturning keeps revival cards off it until that Standby Phase is over.
      if (
        link &&
        !link.inactive &&
        link.location === L.GRAVE &&
        /Special Summon (?:this card|it)\b[^.]*?during (?:your|its owner.s|the) next (?:turn.s )?Standby Phase/i.test(
          this.cards.get(link.code)?.desc || "",
        )
      )
        (this.selfReturns ??= new Map()).set(
          `${link.player}:${link.code}`,
          this.turn + (this.player === link.player ? 2 : 1),
        );
      this.solvingMoves = null;
    }
    // Boss Monster (player relic, once per Duel) spent: the CPU's link on their Level 7+ monster was negated (flag Nov 30).
    if (
      [M.CHAIN_NEGATED, M.CHAIN_DISABLED].includes(m.type) &&
      !this.bossMonsterSpent &&
      (this.aiModifiers?.activeRelics?.[0] || []).includes("boss_monster")
    ) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size);
      if (
        link &&
        link.player === 1 &&
        (link.targets || []).some(
          (t) =>
            t &&
            t.controller === 0 &&
            t.location === L.MZONE &&
            (this.query(0, L.MZONE)[t.sequence]?.level ?? 0) >= 7,
        )
      )
        this.bossMonsterSpent = true;
    }
    // Overwhelming Power (fused relic, once per turn) spent the same way: smart_policy's relicWarded reads overwhelmingTurn (CPU sees the new relics, Dec 12).
    if ([M.CHAIN_NEGATED, M.CHAIN_DISABLED].includes(m.type)) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size),
        side = link ? 1 - link.player : -1;
      if (
        side >= 0 &&
        (this.aiModifiers?.activeRelics?.[side] || []).includes(
          "overwhelming_power",
        ) &&
        (link.targets || []).some(
          (t) =>
            t &&
            t.controller === side &&
            t.location === L.MZONE &&
            (this.query(side, L.MZONE)[t.sequence]?.level ?? 0) >= 7,
        )
      )
        (this.overwhelmingTurn ||= {})[side] = this.turn;
    }
    if ([M.CHAIN_NEGATED, M.CHAIN_DISABLED, M.CHAIN_SOLVED].includes(m.type)) {
      const link = this.activeChain?.find((c) => c.link === m.chain_size);
      if (link) {
        link.inactive = true;
        if (m.type !== M.CHAIN_SOLVED) link.negated = true;
      }
    }
    // flag Dec 15 (9ce65e50, cpu-watch): the core sends no ATTACK_DISABLED when Magic Cylinder or Negate Attack negates the attack,
    // so the attack stayed "in progress" until the next battle command and the CPU chained Waboku to an attack already negated.
    if (
      m.type === M.CHAIN_END &&
      this.attackCard &&
      this.activeChain?.some(
        (l) =>
          !l.negated &&
          /negate the attack/i.test(this.cards.get(l.code)?.desc || ""),
      )
    ) {
      this.attackCard = null;
      this.attackTarget = null;
    }
    if (m.type === M.CHAIN_END) {
      this.activeChain = [];
      this.chainDepth = 0;
      this.effect = null;
      this.materialSubject = null;
      this.materialSet = false;
    }
    // An effect that resolves outside any chain (Maharaghi's Draw Phase look) must not borrow an older card's name: the
    // reveal window was titled "Swords of Revealing Light" turns later (Discord, Eriko, 2026-11-18).
    if ([M.NEW_PHASE, M.NEW_TURN].includes(m.type) && !this.activeChain?.length)
      this.effect = null;
    // The same back in an open game state: an activation that was cancelled before it chained, or a Yes to a lasting
    // effect that starts no chain, left its card as the "effect" until the phase ended, and the next option question
    // outside a chain showed that card's text (user, 2026-12-14: effects credited to the wrong source).
    if (
      [M.SELECT_IDLECMD, M.SELECT_BATTLECMD].includes(m.type) &&
      !this.activeChain?.length
    )
      this.effect = null;
    if (m.type === M.HINT && m.hint_type === 3)
      this.selectionHint = Number(m.hint);
    // Card sleeve feats (sleeve-metrics.js), read before this damage lowers the LP.
    observeSleeveMessage(this, m);
    // flag Dec 10 (783c080d): a blow that takes a player to 0 LP. Phoenix Feather (the CPU's copy through Relic Mirror, too)
    // gives 1000 LP back right after it, so that blow ended nothing: when the LP comes back (end of this handler), its
    // exact_lethal / overkill records and its lethal-hit cue are taken back and its LP cue is marked survived (no KO, no banner).
    const blowToZero =
        m.type === M.DAMAGE &&
        m.amount > 0 &&
        this.lp[m.player] > 0 &&
        m.amount >= this.lp[m.player],
      blowEvents = this.events.length,
      blowVisuals = this.visuals.length;
    // How far the final blow went past the opponent's remaining LP (Overkill Bounty, approved_relics.rewards).
    if (
      m.type === M.DAMAGE &&
      m.player === 1 &&
      this.lp[1] > 0 &&
      m.amount > this.lp[1]
    )
      this.events.push({ kind: "overkill", amount: m.amount - this.lp[1] });
    if (
      m.type === M.DAMAGE &&
      m.player === 1 &&
      m.amount > 0 &&
      m.amount === this.lp[1]
    ) {
      this.events.push({ kind: "exact_lethal" });
      this.visuals.push({ kind: "lethal-hit", player: m.player });
    }
    // The card that dealt the opponent's final blow, for mods' "final_blow" condition (mod_hooks.py, user Dec 12: "if a player
    // used blue eyes to deal the final blow, the next opponent is kisara"): in battle, the player's monster in it; else the
    // effect resolving. Taken back with exact_lethal when the LP comes back (below).
    if (blowToZero && m.player === 1) this.events.push(this.finalBlow());
    if (m.type === M.TOSS_DICE)
      this.visuals.push({ kind: "dice", results: m.results, player: m.player });
    // Time Wizard's toss is shown as its roulette wheel (time-wizard-wheel.js); the result is the same coin.
    // The last coin toss and coin call, for Second Coin Toss's redo choice (smart.coinRedo).
    if (m.type === M.TOSS_COIN)
      this.lastCoin = {
        player: m.player,
        results: [...(m.results || [])].map(Boolean),
        code: this.resolvingChain || this.effect?.code || 0,
        turn: this.turn,
      };
    // Discord Dec 21 (TheLarvi, dev "Will fix"): every coin toss and dice roll goes in the duel log, with the card that
    // called it. Results are parts joined by " · " so each is translated (i18n.js fallback), and both seats of a PvP or
    // Tag duel read it from their side (tag-duel.js seatLogs flips "You · ").
    if (m.type === M.TOSS_COIN || m.type === M.TOSS_DICE) {
      const by = this.resolvingChain || this.effect?.code,
        source = by ? this.name(by) : "";
      const coin = m.type === M.TOSS_COIN;
      const results = (m.results || []).map((r) =>
        coin ? (r ? "Heads" : "Tails") : String(r),
      );
      if (results.length)
        this.logs.unshift(
          (m.player === 1 ? "Opponent · " : "You · ") +
            (source ? source + " · " : "") +
            (coin ? "Coin toss: " : "Dice roll: ") +
            results.join(" · "),
        );
    }
    if (m.type === M.TOSS_COIN)
      this.visuals.push({
        kind: "coin",
        results: m.results,
        player: m.player,
        wheel: this.name(this.effect?.code) === "Time Wizard",
      });
    // Jester's Coin: your Standby Phase toss sets the stat forecast, heads +300, tails -300.
    if (
      m.type === M.TOSS_COIN &&
      m.player === 0 &&
      this.phase === 2 &&
      (this.aiModifiers?.activeRelics?.[0] || []).includes(
        "cursed_jesters_coin",
      )
    ) {
      this.jesterCall = m.results?.[0] ? 1 : -1;
      const cue = this.visuals.at(-1);
      if (cue?.kind === "coin") cue.relic = true;
    }
    if (m.type === M.POS_CHANGE) {
      const previous = m.prev_position ?? m.previous_position ?? 0,
        current = m.position ?? m.current_position ?? 0,
        flippedFaceUp = !!(previous & 10) && !!(current & 5);
      if (flippedFaceUp)
        this.visuals.push(
          this.maskCue({
            kind: "flip-reveal",
            card: {
              controller: m.controller,
              location: m.location,
              sequence: m.sequence,
            },
            code:
              Number(m.code) ||
              this.fieldKnowledge.seats[0]?.get(this.fieldKnowledge.key(m)) ||
              0,
          }),
        );
      // Acid Trap Hole and similar effects flip a card up and back down in one resolution.
      if (!!(previous & 5) && !!(current & 10))
        this.visuals.push({
          kind: "flip-hide",
          card: {
            controller: m.controller,
            location: m.location,
            sequence: m.sequence,
          },
        });
      this.visuals.push({
        kind: "set",
        card: {
          controller: m.controller,
          location: m.location,
          sequence: m.sequence,
        },
        text:
          (m.controller === 0 ? "Your monster" : "Opponent’s monster") +
          " changes position",
      });
    }
    if (
      (m.type === M.SUMMONING ||
        (m.type === M.SET && m.location === L.MZONE)) &&
      m.controller !== undefined
    )
      (this.normalSummonTurn ??= [0, 0])[m.controller] = this.turn;
    // flag Dec 9 (fc57eb9ee3): which monster the Normal Summon or Set put down this turn (smart_policy: no Dark Hole on it).
    if (
      (m.type === M.SUMMONING ||
        (m.type === M.SET && m.location === L.MZONE)) &&
      m.controller !== undefined
    )
      (this.normalSummoned ??= [null, null])[m.controller] = {
        turn: this.turn,
        code: m.code,
        sequence: m.sequence,
      };
    if (m.type === M.SET)
      this.visuals.push({
        kind: "set",
        card: {
          controller: m.controller,
          location: m.location,
          sequence: m.sequence,
        },
        text: m.controller === 0 ? "You set a card" : "Opponent sets a card",
      });
    // visuals = cues the screen animates (and the duel log); events = facts the campaign counts for coins and feats.
    // A card made out of nothing straight into a hand (a relic's added cards: Guardian Ceal and its Bow) gets its cue too, so
    // it shows as it lands rather than at the redraw after the step (Dec 12 hand audit).
    if (m.type === M.MOVE && (m.from.location || m.to.location === L.HAND)) {
      const reason =
        m.reason ??
        (m.wire?.length >= 29
          ? new DataView(Uint8Array.from(m.wire).buffer).getUint32(25, true)
          : 0);
      // reason bits 1 + 2 = REASON_DESTROY or REASON_RELEASE; 0x8 = REASON_MATERIAL (used as a Fusion/other material).
      // A token leaving the field has no destination; only its destruction or Tribute is shown.
      // Location 12 = MZONE | SZONE, position & 5 = face-up: the card's code is shown only when its owner or both can see it.
      if (m.to.location || (m.from.location === L.MZONE && reason & 3)) {
        if (
          m.card &&
          reason & 0x8 &&
          [L.HAND, L.MZONE, L.GRAVE, L.REMOVED].includes(m.from.location) &&
          [L.GRAVE, L.REMOVED, L.EXTRA, L.DECK].includes(m.to.location)
        )
          this.trackFusionMaterial(
            {
              code: Number(m.card),
              controller: m.from.controller,
              location: m.from.location,
              sequence: m.from.sequence,
            },
            { moved: true },
          );
        this.visuals.push(
          this.maskCue({
            kind: "move",
            reason,
            from: m.from,
            to: m.to,
            code:
              (m.from.location && m.from.controller === 0) ||
              m.to.controller === 0 ||
              (m.from.location & 12 && m.from.position & 5) ||
              (m.to.location & 12 && m.to.position & 5) ||
              m.to.location === L.GRAVE
                ? m.card
                : 0,
          }),
        );
        if (
          m.from.location === L.EXTRA &&
          m.to.location === L.MZONE &&
          m.to.controller === 0 &&
          Number(this.data[Number(m.card)]?.type) & 0x40
        ) {
          const moved = this.fusionMaterialCandidates.filter((c) => c.moved),
            selected = moved.filter((c) => c.selected),
            materialCards = (selected.length >= 2 ? selected : moved)
              .slice(0, 5)
              .map(({ code, controller, location, sequence }) => ({
                code,
                controller,
                location,
                sequence,
              }));
          this.visuals.push({
            kind: "fusion-summon",
            code: Number(m.card),
            materials: materialCards.map((c) => Number(c.code)),
            materialCards,
            card: {
              controller: m.to.controller,
              location: m.to.location,
              sequence: m.to.sequence,
            },
          });
          this.fusionMaterialCandidates = [];
          this.fusionMaterialCandidateKeys.clear();
        }
      }
    }
    // One cue per draw message, which can draw several cards (Pot of Greed 2, Card Destruction 5): count says how many, so
    // the hand row (mobile.js patchHand) gains each of them (Dec 12 hand audit). Your own cards' codes ride along
    // non-enumerable, so they never reach another seat (Tag cues are copied or sent as JSON).
    if (m.type === M.DRAW) {
      const cue = {
        kind: "draw",
        from: { controller: m.player, location: L.DECK },
        to: { controller: m.player, location: L.HAND },
        code: 0,
        count: m.drawn?.length || 1,
      };
      if (m.player === 0)
        Object.defineProperty(cue, "codes", {
          value: (m.drawn || []).map((d) => Number(d.code) || 0),
        });
      this.visuals.push(cue);
    }
    if (m.type === M.NEW_TURN)
      this.visuals.push({ kind: "turn", player: m.player });
    if (m.type === M.NEW_PHASE)
      this.visuals.push({
        kind: "phase",
        phase: m.phase,
        cpuBattleEntry: this.player === 1 && this.phase === 4 && m.phase === 8,
      });
    if (m.type === M.ATTACK)
      this.visuals.push({
        kind: "attack",
        card: m.card,
        target: m.target,
        text: m.target ? "ATTACK!" : "DIRECT ATTACK!",
      });
    if ([M.SUMMONING, M.SPSUMMONING, M.FLIPSUMMONING].includes(m.type))
      this.visuals.push(
        this.maskCue({
          kind: "summon",
          code: m.code,
          method:
            m.type === M.SUMMONING
              ? "normal"
              : m.type === M.SPSUMMONING
                ? "special"
                : "flip",
          card: {
            controller: m.controller,
            location: m.location,
            sequence: m.sequence,
          },
          text:
            (m.controller === 0 ? "You summon " : "Opponent summons ") +
            this.name(m.code),
        }),
      );
    // Activations per card this turn, for the CPU's cap of 3 (behaviour flag 792f816d, 2026-11-23: Magical Scientist paid
    // 1000 LP 16 times in one turn under Reversed Remedy, gaining LP each time while Skill Drain negated it). Created here
    // when missing: tests and tools build a MobileDuel without start().
    if (m.type === M.CHAINING) {
      const countKey = `${this.turn}:${m.controller}:${m.code}`;
      (this.activationCounts ??= new Map()).set(
        countKey,
        (this.activationCounts.get(countKey) || 0) + 1,
      );
    }
    if (m.type === M.CHAINING)
      this.visuals.push({
        kind: "chain",
        stage: "activate",
        code: m.code,
        link: m.chain_size || 1,
        text: this.name(m.code),
        card: {
          controller: m.controller,
          location: m.location,
          sequence: m.sequence,
        },
      });
    if ([M.DAMAGE, M.RECOVER, M.PAY_LPCOST].includes(m.type)) {
      const directDamage =
        m.type === M.DAMAGE &&
        m.amount > 0 &&
        this.inDamageStep &&
        !!this.attackCard &&
        Number.isInteger(this.attackCard.controller) &&
        !this.attackTarget &&
        !this.chainedSinceAttack &&
        !this.effect &&
        m.player !== this.attackCard.controller;
      this.visuals.push({
        kind: "lp",
        player: m.player,
        amount: m.amount * (m.type === M.RECOVER ? 1 : -1),
        directDamage,
        cost: m.type === M.PAY_LPCOST,
        before: this.lp[m.player],
      });
    }
    if (m.type === M.LPUPDATE && m.lp !== this.lp[m.player])
      this.visuals.push({
        kind: "lp",
        player: m.player,
        amount: m.lp - this.lp[m.player],
        before: this.lp[m.player],
      });
    // From here: events for the campaign (summons, activations, damage, draws), read by the Python side after the duel.
    const add = (kind, extra = {}) => this.events.push({ kind, ...extra });
    if (m.type === M.NEW_TURN) this.peak.turns++;
    if (
      [M.SUMMONING, M.SPSUMMONING, M.FLIPSUMMONING].includes(m.type) &&
      m.controller === 0
    )
      this.pendingSummons.push({
        kind: "summon",
        card: m.code,
        method:
          m.type === M.SUMMONING
            ? "normal"
            : m.type === M.SPSUMMONING
              ? "special"
              : "flip",
      });
    if ([M.SUMMONED, M.SPSUMMONED, M.FLIPSUMMONED].includes(m.type)) {
      const code = Number(m.code) || 0,
        controller = m.controller ?? m.player;
      this.fusionMaterialCandidates = [];
      this.fusionMaterialCandidateKeys.clear();
      if (code && this.signatureCards?.has(code))
        this.visuals.push({
          kind: "signature-summon",
          code,
          card: { controller, location: m.location, sequence: m.sequence },
        });
      this.events.push(...this.pendingSummons);
      this.pendingSummons = [];
    }
    if (m.type === M.MOVE && m.to?.location !== L.MZONE)
      this.pendingSummons = this.pendingSummons.filter(
        (c) => c.card !== m.card,
      );
    if (m.type === M.CHAINING) {
      this.effect = { code: m.code, player: m.controller ?? m.player };
      if (this.effect.player === 0) add("activate", { card: m.code });
    }
    if (m.type === M.DAMAGE)
      add(m.player === 1 ? "damage" : "damage_taken", { amount: m.amount });
    if (
      m.player === 0 &&
      (([M.DAMAGE, M.PAY_LPCOST].includes(m.type) && m.amount > 0) ||
        (m.type === M.LPUPDATE && m.lp < this.lp[0]))
    )
      add("lp_lost");
    if (
      m.type === M.DAMAGE &&
      m.player === 1 &&
      !(this.battleOpen && !this.chainedSinceAttack)
    )
      this.events.push({ kind: "effect_damage", amount: m.amount });
    if (m.type === M.RECOVER && m.player === 0)
      add("recover", { amount: m.amount });
    if (m.type === M.DRAW && m.player === 0)
      add("draw", {
        amount: m.drawn?.length ?? m.cards?.length ?? m.count ?? 1,
      });
    if (m.type === M.SET && m.controller === 0) add("set", { card: m.code });
    if (blowToZero)
      (this.zeroBlows ??= [null, null])[m.player] = {
        events: this.events
          .slice(blowEvents)
          .filter(
            (x) =>
              x.kind === "exact_lethal" ||
              x.kind === "overkill" ||
              x.kind === "final_blow",
          ),
        visuals: this.visuals
          .slice(blowVisuals)
          .filter((v) => v.kind === "lethal-hit" || v.kind === "lp"),
      };
    // That player is back above 0 LP (Phoenix Feather's Duel.SetLP, or any gain at 0): the blow did not end the duel.
    // this.lp is still the LP before this message here (engine.advance applies it after onMessage).
    const blow = this.zeroBlows?.[m.player];
    if (
      blow &&
      this.lp[m.player] <= 0 &&
      ((m.type === M.LPUPDATE && m.lp > 0) ||
        (m.type === M.RECOVER && m.amount > 0))
    ) {
      this.zeroBlows[m.player] = null;
      for (const event of blow.events) {
        const i = this.events.indexOf(event);
        if (i >= 0) this.events.splice(i, 1);
      }
      for (const visual of blow.visuals) {
        if (visual.kind === "lp") visual.survived = true;
        else {
          const i = this.visuals.indexOf(visual);
          if (i >= 0) this.visuals.splice(i, 1);
        }
      }
    }
  }
  // Blindfold (masked-monsters.js): a cue about a monster you see face-down carries no card, so no name, picture or cut-in.
  maskCue(cue) {
    const at = cue.kind === "move" ? cue.to : cue.card;
    if (!this.maskedMonsters?.isMasked(at, L)) return cue;
    return {
      ...cue,
      code: 0,
      ...(cue.kind === "summon" ? { text: "Opponent summons a monster" } : {}),
    };
  }
  // The state a screen draws: the engine's snapshot plus effect targets, locked zones, stat-change notices (shown as
  // "ATK 1800 → 2300" lines in the log) and each card's turn counter.
  snapshot() {
    const state = super.snapshot();
    state.effectTargets = (this.effectTargets || []).map((t) => ({ ...t }));
    if (this.maskedMonsters?.active)
      for (const c of state.players[1]?.monsters || [])
        if (c && this.maskedMonsters.isMasked({ ...c, location: L.MZONE }, L))
          c.masked = true;
    // players[p].locked: that player's locked zones as bits, Monster Zones 0-4 and Spell & Trap Zones 8-13 (mobile.js zone()).
    state.players.forEach((side, player) => {
      let bits = ((this.disabledField || 0) >>> (16 * player)) & 0xffff;
      for (const z of this.trapMonsterZones?.[player]?.values() || [])
        bits |= 1 << (8 + z);
      side.locked = bits;
    });
    const currentStats = new Map(),
      changes = [],
      changedCards = [];
    for (const side of state.players)
      for (const monster of side.monsters)
        if (monster && monster.position & 5 && !monster.masked) {
          const key = `${monster.controller}:${monster.location}:${monster.sequence}:${monster.code}`,
            old = this.feedbackStats?.get(key);
          currentStats.set(key, {
            attack: monster.attack,
            defense: monster.defense,
            level: monster.level,
          });
          if (old) {
            const diff = [
              ["attack", "ATK"],
              ["defense", "DEF"],
              ["level", "Level"],
            ]
              .filter(
                ([k]) =>
                  old[k] !== undefined &&
                  monster[k] !== undefined &&
                  old[k] !== monster[k],
              )
              .map(([k, label]) =>
                k === "level"
                  ? `${label} ${old[k]} → ${monster[k]}`
                  : `${label} ${statText(old[k])} → ${statText(monster[k])}`,
              );
            if (diff.length) {
              changes.push(this.name(monster.code) + ": " + diff.join(", "));
              changedCards.push({ ...monster });
            }
          }
        }
    this.feedbackStats = currentStats;
    if (changes.length) {
      this.visuals.push({
        kind: "effect-action",
        text: changes.join(" · "),
        cards: changedCards,
        statChange: true,
      });
      this.logs.unshift(changes.join(" · "));
    }
    for (const side of state.players)
      for (const card of [...side.monsters, ...side.spells])
        if (card)
          card.turnCount =
            this.cardTurnCounts?.get(
              `${card.controller}:${card.location}:${card.sequence}`,
            ) ??
            (card.location === L.SZONE &&
            card.position & 5 &&
            [
              "Swords of Revealing Light",
              "Wave-Motion Cannon",
              "Nightmare's Steelcage",
            ].includes(this.name(card.code))
              ? 0
              : undefined);
    const own = state.players[0].monsters.filter(
      (monster) => monster && monster.position & 5,
    );
    this.peak.peak_field = Math.max(this.peak.peak_field, own.length);
    for (const monster of own) {
      this.peak.peak_attack = Math.max(
        this.peak.peak_attack,
        monster.attack || 0,
      );
      this.peak.peak_defense = Math.max(
        this.peak.peak_defense,
        monster.defense || 0,
      );
    }
    return state;
  }
  // A cancelled legal-target prompt must not restart the same attack on an unchanged board.
  // A trigger that resolves without changing anything (e.g. a negated Sinister Serpent) is offered
  // again at once; saying yes again would loop forever, so a repeat with an unchanged board is declined.
  // effectYesKey/effectYesBoard/effectYesRepeats: identify "the same Yes/No effect prompt on the same board" so the
  // CPU never says yes to it twice in a row.
  effectYesKey(m) {
    return [m.code, m.player, this.turn, this.phase].join(":");
  }
  effectYesBoard() {
    return (
      this.attackBoardKey() +
      JSON.stringify(
        [0, 1].map((player) =>
          [L.HAND, L.GRAVE, L.REMOVED].map((loc) =>
            this.query(player, loc)
              .filter(Boolean)
              .map((c) => c.code),
          ),
        ),
      )
    );
  }
  effectYesRepeats(m) {
    return (
      this.lastEffectYes?.key === this.effectYesKey(m) &&
      this.lastEffectYes.board === this.effectYesBoard()
    );
  }
  // A text fingerprint of both fields and the LP, used to tell whether anything changed since an attack was cancelled.
  attackBoardKey() {
    return JSON.stringify([
      this.turn,
      this.phase,
      this.lp,
      [0, 1].map((player) =>
        [L.MZONE, L.SZONE].map((loc) =>
          this.query(player, loc).map((c) =>
            c
              ? [
                  c.code,
                  c.position,
                  c.attack,
                  c.defense,
                  c.status,
                  c.equipTarget,
                  c.counters,
                ]
              : null,
          ),
        ),
      ),
    ]);
  }
  // True when the player's `monster` had its attack cancelled on this very board (cancelledAttacks[player:sequence]).
  attackWasCancelled(player, monster) {
    const previous = this.cancelledAttacks?.get(
      player + ":" + monster.sequence,
    );
    return previous !== undefined && previous === this.attackBoardKey();
  }
  // flags Dec 12 (1eca0464 and ~20 more, v0.2.58+): auto() reads the board as the deciding side sees it (the other side's
  // Set cards are unknown), so keys stored here in respond() must be read the same way, or a cancelled attack or a repeated
  // "yes" never matches and the CPU repeats it forever (it attacked into a monster it could not target, again and again).
  viewedBy(p, read) {
    const viewer = this.decisionViewer,
      queries = this.decisionQueries;
    this.decisionViewer = p;
    this.decisionQueries = null;
    try {
      return read();
    } finally {
      this.decisionViewer = viewer;
      this.decisionQueries = queries;
    }
  }
  // Sends the player's or CPU's answer `response` for the pending prompt to the engine.
  respond(response) {
    const m = this.pending;
    if (m?.type === M.SELECT_IDLECMD) {
      const lists = {
        [I.SELECT_SPELL_SET]: m.spell_sets,
        [I.SELECT_ACTIVATE]: m.activates,
        [I.SELECT_SUMMON]: m.summons,
        [I.SELECT_SPECIAL_SUMMON]: m.special_summons,
        [I.SELECT_MONSTER_SET]: m.monster_sets,
      };
      // placementCode: the card whose Summon/Set/activation is being placed (read by the next zone prompt).
      this.placementCode = lists[response.action]?.[response.index]?.code || 0;
      // The Normal Summons still open when a card was activated, for target prompts that need them (Brain Control, flag c9299a1c2a).
      // Its position changes and Battle Phase too, for Equip Spell targets (flag 49546946).
      this.lastIdle =
        response.action === I.SELECT_SUMMON ||
        response.action === I.SELECT_MONSTER_SET
          ? null
          : {
              player: m.player,
              turn: this.turn,
              summons: m.summons,
              pos_changes: m.pos_changes,
              to_bp: m.to_bp,
            };
    } else if (m?.type === M.SELECT_CHAIN)
      this.placementCode = m.selects?.[response.index]?.code || 0;

    if (
      m &&
      !(
        m.type === M.SELECT_OPTION &&
        this.name(this.effect?.code) === "Ordeal of a Traveler"
      )
    ) {
      const feedback = effectChoiceCue(this, m, response, M);
      if (feedback) {
        this.visuals.push(feedback);
        this.logs.unshift(
          (m.player === 0 ? "You · " : "Opponent · ") + feedback.text,
        );
      }
    }
    if (
      m?.type === M.SELECT_CHAIN &&
      response.index !== null &&
      response.index !== undefined
    ) {
      this.effect = { code: m.selects[response.index]?.code, player: m.player };
      this.lastEffectYes = {
        key: this.effectYesKey(this.effect),
        board: this.viewedBy(m.player, () => this.effectYesBoard()),
      };
    }
    if (m?.type === M.SELECT_EFFECTYN && response.yes) {
      this.effect = { code: m.code, player: m.player };
      this.lastEffectYes = {
        key: this.effectYesKey(m),
        board: this.viewedBy(m.player, () => this.effectYesBoard()),
      };
    }
    if (
      m?.type === M.SELECT_OPTION &&
      this.name(this.effect?.code) === "Ordeal of a Traveler"
    ) {
      const text =
        (m.player === 0 ? "You" : "Opponent") +
        " guessed " +
        (["Monster", "Spell", "Trap"][response.index] ||
          this.description(m.options[response.index]));
      this.logs.unshift(text);
      this.visuals.push({ kind: "announcement", text });
    }
    // The core's question of how to Normal Summon or Set (its procedures, an extra Normal Summon: prompt-sources.js rule 3)
    // comes only between a Summon or Set from the menu and the Summon itself; mobile.js answers it on the first tap
    // (Discord 2026-12-16: "Normal Summon" / "Effect 2" waited for a confirm the player never found).
    if (
      m?.type === M.SELECT_IDLECMD &&
      [I.SELECT_SUMMON, I.SELECT_MONSTER_SET].includes(response.action)
    ) {
      const list =
        response.action === I.SELECT_SUMMON ? m.summons : m.monster_sets;
      this.summonAsk = {
        player: m.player,
        code: list?.[response.index]?.code || 0,
        set: response.action === I.SELECT_MONSTER_SET,
      };
    } else if (m?.type !== M.SELECT_OPTION) this.summonAsk = null;
    if (
      m?.type === M.SELECT_IDLECMD &&
      [I.SELECT_SUMMON, I.SELECT_SPECIAL_SUMMON, I.SELECT_MONSTER_SET].includes(
        response.action,
      )
    ) {
      const list =
        response.action === I.SELECT_SUMMON
          ? m.summons
          : response.action === I.SELECT_SPECIAL_SUMMON
            ? m.special_summons
            : m.monster_sets;
      this.materialSubject = list[response.index]?.code;
      this.materialSet = response.action === I.SELECT_MONSTER_SET;
    }
    if (m?.type === M.SELECT_CARD && response.indicies?.length === 1) {
      const selected = m.selects[response.indicies[0]];
      if ((this.data[selected?.code]?.type || 0) & 0xc0) {
        this.materialSubject = selected.code;
        this.materialSet = false;
      }
    }
    const trackMaterial = (card) => {
      if (
        !card?.code ||
        ![L.HAND, L.MZONE, L.GRAVE, L.REMOVED].includes(card.location)
      )
        return;
      this.trackFusionMaterial(card, { selected: true });
    };
    if (
      m?.player === 0 &&
      [M.SELECT_CARD, M.SELECT_SUM].includes(m.type) &&
      Array.isArray(response.indicies)
    )
      for (const index of response.indicies) trackMaterial(m.selects?.[index]);
    if (
      m?.player === 0 &&
      m.type === M.SELECT_UNSELECT_CARD &&
      Number.isInteger(response.index)
    ) {
      if (response.index < m.select_cards.length)
        trackMaterial(m.select_cards[response.index]);
      else {
        const card = m.unselect_cards[response.index - m.select_cards.length],
          key =
            card &&
            [card.controller, card.location, card.sequence, card.code].join(
              ":",
            );
        if (key) {
          const item = this.fusionMaterialCandidates.find((x) => x.key === key);
          if (item) item.selected = false;
        }
      }
    }

    if (m?.type === M.SELECT_IDLECMD && response.action === I.SELECT_ACTIVATE)
      this.effect = {
        code: m.activates[response.index]?.code,
        player: m.player,
      };
    // Mushroom Man deck review, 2026-11-30: Stealth Bird's turn-set is once per turn; the turn is remembered so it is not
    // Flip Summoned again right after it and left in face-up Attack Position (smart_policy flipUseful).
    if (
      m?.type === M.SELECT_IDLECMD &&
      response.action === I.SELECT_ACTIVATE &&
      m.activates[response.index]?.location === L.MZONE &&
      this.name(m.activates[response.index]?.code) === "Stealth Bird"
    )
      (this.stealthSetTurn ??= new Map()).set(
        m.player + ":" + m.activates[response.index].sequence,
        this.turn,
      );
    if (m?.type === M.SELECT_BATTLECMD && response.action === B.SELECT_BATTLE) {
      const attacker = m.attacks[response.index];
      this.attacker = {
        ...attacker,
        player: m.player,
        canStop: !!(m.to_m2 || m.to_ep),
        attack: this.query(m.player, L.MZONE)[attacker.sequence]?.attack || 0,
      };
      if (m.player === 0)
        this.events.push({ kind: "attack", card: attacker.code });
    }
    if (m?.type === M.SELECT_BATTLECMD && response.action === B.SELECT_CHAIN)
      this.effect = { code: m.chains[response.index]?.code, player: m.player };
    if (
      m?.type === M.SELECT_CARD &&
      response.indicies === null &&
      this.selectionHint === 549 &&
      this.attacker?.player === m.player &&
      m.selects.every(
        (c) => c.controller !== m.player && c.location === L.MZONE,
      )
    )
      this.cancelledAttacks.set(
        m.player + ":" + this.attacker.sequence,
        this.viewedBy(m.player, () => this.attackBoardKey()),
      );
    if (m?.type === M.SELECT_OPTION && Number.isInteger(response.index)) {
      const options = [...(m.options || [])].map(Number);
      if (options.includes(60) && options.includes(61))
        this.coinCall = {
          heads: options[response.index] === 60,
          code: this.resolvingChain || 0,
          turn: this.turn,
          player: m.player,
        };
    }
    this.selectionHint = null;
    return super.respond(response);
  }
  // Everything the campaign needs after the duel: the events list, the sleeve feats and duel metrics (peak ATK/DEF,
  // field size, turns, Graveyard monsters, banished cards).
  summary() {
    return [
      ...this.events,
      sleeveMetricsEvent(this),
      {
        kind: "duel_metrics",
        grave_monsters: this.query(0, L.GRAVE).filter(
          (c) => c && this.data[c.code]?.type & 1,
        ).length,
        ...this.peak,
        banished_count:
          this.core.duelQueryCount(this.h, 0, L.REMOVED) +
          this.core.duelQueryCount(this.h, 1, L.REMOVED),
      },
    ];
  }
  // Engine queries cross the WASM boundary and allocate card records. A decision
  // sees an immutable board; share each zone read only until auto() returns.
  finalBlow() {
    const a = this.attackCard,
      t = this.attackTarget;
    if (this.inDamageStep && a && !this.chainedSinceAttack && !this.effect) {
      const mine = a.controller === 0 ? a : t?.controller === 0 ? t : null,
        code = mine ? this.query(0, L.MZONE)[mine.sequence]?.code : 0;
      if (code) return { kind: "final_blow", card: code, battle: true };
    }
    return {
      kind: "final_blow",
      card:
        this.resolvingChain || this.effect?.code || this.resolutionSource || 0,
      battle: false,
    };
  }
  query(player, location) {
    const key = player + ":" + location;
    if (this.decisionQueries?.has(key)) return this.decisionQueries.get(key);
    const rows = super.query(player, location);
    // Off the field the core reports a ? stat (-2) as an unsigned 32-bit number; make it negative again.
    for (const card of rows)
      if (card)
        for (const key of ["attack", "defense"])
          if (card[key] >= 0x80000000) card[key] -= 0x100000000;
    if (location === L.HAND)
      for (const card of rows) {
        const stats =
          card && this.misprintedHandStats?.[player]?.get(card.sequence);
        if (stats) Object.assign(card, stats);
      }
    // The core does not report attack counts; attacks declared this turn are tracked from M.ATTACK.
    if (location === L.MZONE)
      for (const c of rows)
        if (c)
          c.attack_count =
            this.attacksThisTurn?.get(`${player}:${c.sequence}`) || 0;
    // The core reports negation as STATUS_DISABLED (status bit 1): a face-up monster under Skill Drain, a Trap under Jinzo.
    // The CPU rules read is_disabled, which nothing filled, so ~80 "is this effect live" checks were always true in real
    // duels (found in the Sergei T3 deck review, 2026-11-30).
    if (location === L.MZONE || location === L.SZONE)
      for (const c of rows) if (c) c.is_disabled = !!((c.status || 0) & 1);
    // Hidden information Dec 12: the deciding side reads the other side's unseen cards as unknown (hiddenFrom).
    const viewer = this.decisionViewer;
    if (viewer != null && player !== viewer)
      for (let i = 0; i < rows.length; i++)
        if (rows[i] && this.hiddenFrom(viewer, rows[i]))
          rows[i] = this.unseenCard(rows[i]);
    this.decisionQueries?.set(key, rows);
    return rows;
  }
  // flag Dec 7 (3ad8fd6c4f): the cards a face-up card targets (Call of the Haunted's revived monster), public on the field.
  // One core query for one card, asked only for the few cards whose worth depends on it; null when the core can't tell.
  // (flags 0x8000 asks the core for the target list: QUERY_TARGET_CARD.)
  queriedTargets(card) {
    try {
      return this.core?.duelQuery
        ? this.core.duelQuery(this.h, {
            controller: card.controller,
            location: card.location,
            sequence: card.sequence,
            flags: 0x8000,
          })?.targetCards || null
        : null;
    } catch {
      return null;
    }
  }
  // Deck size without building ~40 card records; a replaced query() or core (tests, tag facade) answers itself.
  deckCount(player) {
    return this.query === MobileDuel.prototype.query &&
      this.core?.duelQueryCount
      ? this.core.duelQueryCount(this.h, player, L.DECK)
      : this.query(player, L.DECK).filter(Boolean).length;
  }

  // flag Dec 15 (a2968e6b, Qetali): the core counts the Spell & Trap Zone a Trap Monster came from as taken but still offers it as a
  // free place, so a Set card (the Living Traps relic's Trap Monster, an automatic placement picks the centre first) landed on it
  // and the two shared one zone. A zone held by a Trap Monster is no longer a choice for a placing prompt while others remain.
  choices(m = this.pending) {
    const out = super.choices(m);
    if (
      m?.type !== M.SELECT_PLACE ||
      !this.trapMonsterZones?.some((z) => z.size)
    )
      return out;
    const held = out.filter((c) => {
      const p = c.response.places?.[0];
      return (
        p &&
        p.location === L.SZONE &&
        [...(this.trapMonsterZones[p.player]?.values() || [])].includes(
          p.sequence,
        )
      );
    });
    return held.length && out.length - held.length >= (m.count || 1)
      ? out.filter((c) => !held.includes(c))
      : out;
  }

  // The CPU's answer to prompt `m`: chooseDecision's pick, with a few rules that must hold whatever the policy chose
  // (cards that must not be Normal Summoned, hold-back cards, Mushroom Man #2). Zone reads are shared until it returns.
  auto(m = this.pending) {
    const previous = this.decisionQueries,
      previousViewer = this.decisionViewer;
    this.decisionQueries = new Map();
    // Hidden information Dec 12: decide from what m.player can see (query and promptView hide the other side's unseen cards).
    this.decisionViewer = m?.player;
    m = this.promptView(m);
    try {
      let decision = this.chooseDecision(m);
      // Nuvia the Wicked and Boar Soldier destroy themselves when Normal Summoned; they can still be Set (behaviour flag 2026-11-06).
      // Except Boar Soldier summoned on purpose to turn on Last Will (cpu-combos boarWillLine, 2026-11-28).
      if (
        m?.type === M.SELECT_IDLECMD &&
        decision?.action === I.SELECT_SUMMON &&
        this.destroyedOnNormalSummon(m.summons[decision.index]) &&
        smartContext(this, m.player, L, m).comboChoice(() => true)?.id !==
          "boar-will"
      ) {
        const keep = m.summons
          .map((_, i) => i)
          .filter((i) => !this.destroyedOnNormalSummon(m.summons[i]));
        decision = this.chooseDecision({
          ...m,
          summons: keep.map((i) => m.summons[i]),
        });
        if (decision?.action === I.SELECT_SUMMON)
          decision = { ...decision, index: keep[decision.index] };
      }
      // A face-up King Tiger Wanghu destroys a summoned monster with 1400 or less ATK: Set it, or play something else
      // (Discord 2026-11-24: Sinister Serpent was Normal Summoned into it). Every summon path ends here, combos included.
      if (
        m?.type === M.SELECT_IDLECMD &&
        (decision?.action === I.SELECT_SUMMON ||
          decision?.action === I.SELECT_SPECIAL_SUMMON) &&
        [0, 1].some((s) =>
          this.query(s, L.MZONE).some(
            (c) =>
              c && c.position & 5 && this.name(c.code) === "King Tiger Wanghu",
          ),
        )
      ) {
        const smart = smartContext(this, m.player, L, m),
          doomed = (c) => smart.wanghuDestroys(c);
        if (
          doomed(
            (decision.action === I.SELECT_SUMMON
              ? m.summons
              : m.special_summons)[decision.index],
          )
        ) {
          const summons = m.summons.filter((c) => !doomed(c)),
            special_summons = m.special_summons.filter((c) => !doomed(c));
          const next = this.chooseDecision({ ...m, summons, special_summons });
          decision =
            next?.action === I.SELECT_SUMMON
              ? { ...next, index: m.summons.indexOf(summons[next.index]) }
              : next?.action === I.SELECT_SPECIAL_SUMMON
                ? {
                    ...next,
                    index: m.special_summons.indexOf(
                      special_summons[next.index],
                    ),
                  }
                : next;
        }
      }
      // Their face-up Ordeal of a Traveler with one or two unseen cards in hand: send the weakest planned direct attack
      // first, so its reveal tells the stronger attacks what to call (user, 2026-11-10).
      if (
        m?.type === M.SELECT_BATTLECMD &&
        decision?.action === B.SELECT_BATTLE
      )
        decision = this.ordealProbeFirst(m, decision);
      if (
        m?.type === M.SELECT_BATTLECMD &&
        decision?.action === B.SELECT_BATTLE
      )
        decision = this.strawDollProbeFirst(m, decision);
      // flag Dec 20 (0a3733cb): Asura Priest attacked a Set Spear Cretin 36 times in one Battle Phase: each Cretin destroyed came
      // back face-down by its own effect, a new monster it could attack again. No attacker battles more than 5 monsters a turn by
      // right, so one that has attacked 6 times stops when the turn can move on; the others still attack.
      if (
        m?.type === M.SELECT_BATTLECMD &&
        decision?.action === B.SELECT_BATTLE &&
        (m.to_m2 || m.to_ep) &&
        this.attackLooping(m.player, m.attacks[decision.index])
      ) {
        const keep = m.attacks
          .map((_, i) => i)
          .filter((i) => !this.attackLooping(m.player, m.attacks[i]));
        const next = keep.length
          ? this.chooseDecision({
              ...m,
              attacks: keep.map((i) => m.attacks[i]),
            })
          : null;
        decision =
          next?.action === B.SELECT_BATTLE
            ? { ...next, index: keep[next.index] }
            : next || {
                type: R.SELECT_BATTLECMD,
                action: m.to_m2 ? B.TO_M2 : B.TO_EP,
                index: null,
              };
      }
      // Kuriboh is worth more in the hand, where its discard stops lethal battle damage (Discord 2026-11-08: summoned at
      // 1100 LP beside Destiny Board, then pierced). It still comes out with Multiply ready.
      if (
        m?.type === M.SELECT_IDLECMD &&
        [I.SELECT_SUMMON, I.SELECT_MONSTER_SET].includes(decision?.action) &&
        this.keptInHand(
          decision.action === I.SELECT_SUMMON
            ? m.summons[decision.index]
            : m.monster_sets[decision.index],
          m.player,
        )
      ) {
        const summons = m.summons.filter((c) => !this.keptInHand(c, m.player)),
          sets = m.monster_sets.filter((c) => !this.keptInHand(c, m.player));
        const next = this.chooseDecision({ ...m, summons, monster_sets: sets });
        decision =
          next?.action === I.SELECT_SUMMON
            ? { ...next, index: m.summons.indexOf(summons[next.index]) }
            : next?.action === I.SELECT_MONSTER_SET
              ? { ...next, index: m.monster_sets.indexOf(sets[next.index]) }
              : next;
      }
      // Mushroom Man deck review, 2026-11-30: a Set Mushroom Man #2 neither burns nor moves. Beside another monster of ours
      // (and above 800 LP, see mushroomKept) it is handed over at this End Phase, so it is Normal Summoned face-up instead.
      if (
        m?.type === M.SELECT_IDLECMD &&
        decision?.action === I.SELECT_MONSTER_SET &&
        this.name(m.monster_sets[decision.index]?.code) === "Mushroom Man #2" &&
        this.cpuReviewRules?.mushroom !== false &&
        this.query(m.player, L.MZONE).some(
          (x) => x && this.name(x.code) !== "Mushroom Man #2",
        )
      ) {
        const index = m.summons.findIndex(
          (c) => this.name(c.code) === "Mushroom Man #2",
        );
        if (index >= 0)
          decision = { ...decision, action: I.SELECT_SUMMON, index };
      }
      // flag Dec 20b (1ce1895d): a card played from the hand that drops our face-up Slifer the Sky Dragon (or Muka Muka) to or
      // below their strongest face-up monster is held: choose again without the hand cards (smart_policy handFloor).
      if (m?.type === M.SELECT_IDLECMD && decision?.index != null) {
        const keys = {
            [I.SELECT_SUMMON]: "summons",
            [I.SELECT_SPECIAL_SUMMON]: "special_summons",
            [I.SELECT_MONSTER_SET]: "monster_sets",
            [I.SELECT_SPELL_SET]: "spell_sets",
            [I.SELECT_ACTIVATE]: "activates",
          },
          key = keys[decision.action];
        const smart = key ? smartContext(this, m.player, L, m) : null;
        if (
          key &&
          smart.handFloor?.(m[key][decision.index], key === "activates")
        ) {
          const sub = { ...m };
          for (const k of Object.values(keys))
            sub[k] = (m[k] || []).filter(
              (c) => !smart.handFloor(c, k === "activates"),
            );
          const next = this.chooseDecision(sub),
            nk = keys[next?.action];
          decision =
            nk && next.index != null
              ? { ...next, index: m[nk].indexOf(sub[nk][next.index]) }
              : next;
        }
      }
      if (m?.type === M.SELECT_IDLECMD)
        decision = this.potOfGreedFirst(m, decision);
      if (
        m?.type === M.SELECT_IDLECMD &&
        decision?.action === I.SELECT_ACTIVATE
      )
        decision = this.negateBaitFirst(m, decision);
      // flag Dec 12 (8f64fc8e): the CPU never takes back a card it picked. Kaiser Sea Horse alone pays both Tributes for
      // Blue-Eyes White Dragon, so its pick left only "Unselect" and "Finish"; no rule matched an empty pick list, the first
      // choice (Unselect) went, and Select / Unselect repeated forever. Finish when it can, else pick a card.
      if (
        m?.type === M.SELECT_UNSELECT_CARD &&
        decision?.index != null &&
        decision.index >= (m.select_cards?.length || 0)
      ) {
        if (m.can_finish)
          decision = { type: R.SELECT_UNSELECT_CARD, index: null };
        else if (m.select_cards?.length)
          decision = { type: R.SELECT_UNSELECT_CARD, index: 0 };
      }
      return decision;
    } finally {
      this.decisionQueries = previous;
      this.decisionViewer = previousViewer;
    }
  }
  // Discord 2026-12-14 (Phazon): with only Pot of Greed and Dark Core in hand, the CPU discarded Pot of Greed to Dark Core.
  // Pot of Greed is two free cards: it goes before any other main-phase play, unless the policy rejects it (drawing 2 would
  // leave too few cards to draw, or Spells are being negated).
  potOfGreedFirst(m, r) {
    const index = m.activates.findIndex(
      (c) =>
        this.name(c.code) === "Pot of Greed" &&
        (c.location === L.HAND || c.location === L.SZONE),
    );
    if (
      index < 0 ||
      (r?.action === I.SELECT_ACTIVATE &&
        this.name(m.activates[r.index]?.code) === "Pot of Greed")
    )
      return r;
    // A monster that gains a Spell Counter for each Spell is summoned first on purpose (flag Dec 7, ad7805e64f).
    if (
      r?.action === I.SELECT_SUMMON &&
      /place 1 Spell Counter on this card/i.test(
        this.cards.get(m.summons[r.index]?.code)?.desc || "",
      )
    )
      return r;
    const score = smartContext(this, m.player, L, m).activation(
      m.activates[index],
      false,
    );
    return score !== null && score >= 0
      ? { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index }
      : r;
  }
  // Solemn Relic and Royal Guard (player relics): once per Duel, the CPU's first negatable activation is negated. While one
  // is unspent, lead with the cheapest activation the policy already wants, so the stronger card resolves after it
  // (user, 2026-12-14: "make the existing AI more relic aware"; the case the duelist-ai fork showed: Red Medicine before
  // Raigeki). Nothing is held back when no cheaper activation is offered.
  negateShieldUp(p) {
    if (p !== 1) return false;
    const shields = (this.aiModifiers?.activeRelics?.[0] || []).filter((k) =>
      NEGATE_SHIELDS.has(k),
    ).length;
    return shields > this.negateShieldsUsed();
  }
  // How many of them this Duel has spent (kept with the Duel it belongs to).
  negateShieldsUsed() {
    const s = this.negateShieldsSpent;
    return s && s.duel === this.presentationDuel ? s.n : 0;
  }
  negateBaitFirst(m, r) {
    if (!this.negateShieldUp(m.player)) return r;
    const main = m.activates[r.index];
    if (!main) return r;
    const smart = smartContext(this, m.player, L, m);
    // What negating it costs us: a Spell/Trap or a card activated from the hand is lost; a monster on the field or in the GY
    // only loses that effect.
    const lost = (c) => {
      const type = this.data[c.code]?.type || 0;
      return type & 6 || c.location === L.HAND ? smart.handLoss(c) : 300;
    };
    const mainCost = lost(main),
      mainName = this.name(main.code);
    let best = null;
    m.activates.forEach((c, index) => {
      if (index === r.index || this.name(c.code) === mainName) return;
      const score = smart.activation(c, false);
      if (score === null || score < 0) return;
      const cost = lost(c);
      if (cost + 200 >= mainCost) return;
      if (!best || cost < best.cost) best = { index, cost };
    });
    return best
      ? { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: best.index }
      : r;
  }
  // Dice Jar flips when attacked: not Set or summoned while its roll is likelier to finish us than them. Set at 2800 LP
  // against 7200 beside a monster, it was attacked and dealt us 6000 (Lamp deck review, 2026-11-22). An empty field takes
  // the attacks directly instead, so there it still comes out when only a 6 can finish us, or their attackers would.
  keptInHand(card, player) {
    if (!card) return false;
    const cardName = this.name(card.code);
    if (this.mushroomKept(card, player, cardName)) return true;
    /* cpu-decks forum review 2026-12-14 (dark group, Xaddgx's Wattkid deck): Electric Virus stays in hand for its effect (discard it: take a Machine or Dragon of theirs, which DNA Surgery declaring Machine makes of any monster) while a DNA Surgery is in our hand or Spell & Trap Zone and we have another monster out; it was Set or summoned 46 times beside a Set DNA Surgery. */ if (
      cardName === "Electric Virus" &&
      [...this.query(player, L.HAND), ...this.query(player, L.SZONE)].some(
        (x) => x && this.name(x.code) === "DNA Surgery",
      ) &&
      this.query(player, L.MZONE).some(Boolean)
    )
      return true;
    /* Hand of Nephthys stays in hand until a monster of ours can be Tributed with it for Sacred Phoenix of Nephthys (Xaddgx: "not
   wasted by setting it"); it was Set 29 times in 50 duels (Cats deck review, 2026-12-08). */ /* Not below 3000 LP: held on an empty field it let them hit us down to 1000 (sim game 22). */ if (
      cardName === "Hand of Nephthys" &&
      this.cpuReviewRules?.nephthysHold?.[player] !== false &&
      this.lp[player] > 3000 &&
      !this.query(player, L.MZONE).some((x) => x && x.code !== 61441708) &&
      [...this.query(player, L.HAND), ...this.query(player, L.DECK)].some(
        (x) => x?.code === 61441708,
      )
    )
      return true;
    if (cardName === "Dice Jar" && this.cpuReviewRules?.diceJar !== false) {
      const odds = diceJarOdds(this.lp[player], this.lp[1 - player]);
      if (odds.death <= odds.kill) return false;
      if (this.query(player, L.MZONE).some(Boolean)) return true;
      const attack = this.query(1 - player, L.MZONE).reduce(
        (total, x) =>
          total + (x && x.position & 1 ? Math.max(0, x.attack ?? 0) : 0),
        0,
      );
      return odds.death > 1 / 6 && attack < this.lp[player];
    }
    /* cpu-decks forum review 2026-12-14 (dice group, Xaddgx's Dark Scorpions note "never Normal Summon or Set Juragedo"): a monster that Special Summons itself from the hand during the Battle Step (Quick Effect) is worth more there: it was Normal Summoned 4 times in 50 duels. */ if (
      /During the Battle Step \(Quick Effect\): You can Special Summon this card from your hand/i.test(
        this.cards.get(card.code)?.desc || "",
      )
    )
      return true;
    if (cardName !== "Kuriboh") return false;
    const handAndBack = [
      ...this.query(player, L.HAND),
      ...this.query(player, L.SZONE),
    ];
    if (handAndBack.some((x) => x && this.name(x.code) === "Multiply"))
      return false;
    // cpu-decks forum review Dec 24 (g2, Labyrinth Mage note: "he will Normal Summon Kuriboh so he can tribute it for his
    // Crush Card Virus"): with a Virus in hand or Set and no DARK Tribute for it on the field, it comes out above
    // KURIBOH_VIRUS_MIN_LP (lower, its hand discard is kept for lethal battle damage).
    return !(
      this.lp[player] > KURIBOH_VIRUS_MIN_LP &&
      handAndBack.some((x) => x && this.name(x.code) === "Crush Card Virus") &&
      !this.query(player, L.MZONE).some(
        (x) =>
          x &&
          this.cards.get(x.code)?.attribute === "DARK" &&
          (x.attack ?? 0) <= 1000,
      )
    );
  }
  // Mushroom Man deck review, 2026-11-30. Mushroom Man #2 comes out beside another monster of ours (a Set Sangan or Stealth
  // Bird first): handed over alone at the End Phase it attacked our empty field (34 of 55 baseline summons were onto an
  // empty field). Never at 800 LP or less, where its Standby burn and the 500 hand-over finish us (game 01: summoned at
  // 1350, dead to its own burn at 100). Our face-up Kaiser Colosseum caps their monsters at our count: a new monster of
  // ours that would lift the cap above what they control after our End Phase hand-over is held while they have cards in
  // hand, but only while they will hold a Mushroom Man #2 through their turn (its burn is the progress; without it the hold
  // stalled game 32 into a deck-out at 11500 LP), and never for our first Stealth Bird (the other burn). Only a player with
  // a face-up Kaiser Colosseum, or Mushroom Man #2 itself, is affected.
  mushroomKept(card, player, cardName) {
    if (this.cpuReviewRules?.mushroom === false) return false;
    const mine = this.query(player, L.MZONE).filter(Boolean),
      mush = (x) => this.name(x.code) === "Mushroom Man #2";
    if (cardName === "Mushroom Man #2") {
      if (this.lp[player] <= 800) return true;
      // A Level 4 or lower monster that is not a Fusion, Ritual or Token (0x40c0 = 0x40 | 0x80 | 0x4000).
      const body = (x) => {
        const cardType = this.data[x.code]?.type || 0;
        return (
          cardType & 1 &&
          !(cardType & 0x40c0) &&
          (this.cards.get(x.code)?.level || 0) <= 4
        );
      };
      return (
        !mine.some((x) => !mush(x)) &&
        this.query(player, L.HAND).some((x) => x && !mush(x) && body(x))
      );
    }
    if (
      !this.query(player, L.SZONE).some(
        (x) =>
          x &&
          x.position & 5 &&
          this.name(x.code) === "Kaiser Colosseum" &&
          !x.is_disabled,
      )
    )
      return false;
    const their = this.query(1 - player, L.MZONE).filter(Boolean),
      theirs = their.length,
      handed =
        this.lp[player] > 500
          ? Math.min(
              5 - theirs,
              mine.filter((x) => mush(x) && x.position & 5).length,
            )
          : 0;
    if (!handed && !their.some((x) => mush(x) && x.position & 5)) return false;
    if (
      cardName === "Stealth Bird" &&
      !mine.some((x) => this.name(x.code) === "Stealth Bird")
    )
      return false;
    const ours = mine.length - handed;
    return (
      ours >= 1 &&
      ours + 1 > theirs + handed &&
      this.query(1 - player, L.HAND).some(Boolean)
    );
  }
  attackLooping(p, c) {
    return !!c && (this.attacksThisTurn?.get(`${p}:${c.sequence}`) || 0) >= 6;
  }
  // Cards whose text says they destroy themselves when Normal Summoned (Nuvia the Wicked, Boar Soldier).
  destroyedOnNormalSummon(card) {
    return (
      !!card &&
      /If this (?:card|monster) is Normal Summoned, destroy this card/i.test(
        this.cards.get(card.code)?.desc || "",
      )
    );
  }
  // The CPU policy for one prompt `m` (m.type is the engine's SELECT_* message): returns the response to send. One
  // branch per prompt type (zone, option, race, card pick, Main Phase, Battle Phase, sum, card/tribute, chain, number,
  // card name, Yes/No, position); card-specific rules are keyed by the card's English name. Anything not decided here
  // falls through to DuelEngine.auto (the last line). cpuReviewRules switches individual deck-review rules off (tests and
  // tools). Hot code: runs for every CPU decision.
  chooseDecision(m) {
    if (m.type === M.SELECT_PLACE) {
      // Zone choice. Own side before the opponent's, Monster Zones before Spell & Trap Zones, and the middle zones first
      // (sequence order 2, 3, 1, 4, 0). With a Destiny Board among the player's cards, Spell & Trap Zones are filled from
      // one edge instead of the middle.
      // Prefer the center of each row without changing controller/row priority or legal zones.
      const places = this.choices(m).map((c) => c.response.places[0]);
      const destiny = [L.DECK, L.HAND, L.SZONE, L.GRAVE, L.REMOVED].some(
        (loc) =>
          this.query(m.player, loc).some(
            (c) => c && this.name(c.code) === "Destiny Board",
          ),
      );
      const boardCard =
        this.name(this.placementCode) === "Destiny Board" ||
        this.name(this.resolvingChain) === "Destiny Board";
      // Lower ranks are filled first: own side, then Monster Zones, then the zone order described above.
      const rank = (place) => {
        const edge = boardCard
          ? place.player === 1
            ? 4 - place.sequence
            : place.sequence
          : place.player === 1
            ? place.sequence
            : 4 - place.sequence;
        return (
          (place.player === m.player ? 0 : 16) +
          (place.location === L.MZONE ? 0 : 8) +
          (destiny && place.location === L.SZONE && place.sequence < 5
            ? edge
            : ([4, 2, 0, 1, 3][place.sequence] ?? place.sequence))
        );
      };
      places.sort((a, b) => rank(a) - rank(b));
      if (places.length)
        return { type: R.SELECT_PLACE, places: places.slice(0, m.count || 1) };
    }
    // From here on: shorthand for the decision's side p, the monsters on each side, and current/printed ATK and DEF
    // (atk/def read the live card on the field, and swap the printed stats when a swap effect is on).
    this.fieldKnowledge.observe(m.player, (p, l) => this.query(p, l), L);
    const p = m.player,
      own = this.query(p, L.MZONE).filter(Boolean),
      enemy = this.query(1 - p, L.MZONE).filter(Boolean);
    const stat = (c) => this.data[c.code] || {},
      live = (c) =>
        c.location === L.MZONE
          ? this.query(c.controller ?? p, L.MZONE)[c.sequence]
          : null,
      swapOriginalStats = (side) => swapParity(this.aiModifiers, side),
      atk = (card) => {
        const current = live(card);
        if (current?.attack !== undefined) return current.attack;
        const value = card.attack ?? stat(card).attack ?? 0;
        return stat(card).type & 1 &&
          card.location !== L.MZONE &&
          swapOriginalStats(card.controller ?? p)
          ? (card.defense ?? stat(card).defense ?? value)
          : value;
      },
      def = (card) => {
        const current = live(card);
        if (current?.defense !== undefined) return current.defense;
        const value = card.defense ?? stat(card).defense ?? 0;
        return stat(card).type & 1 &&
          card.location !== L.MZONE &&
          swapOriginalStats(card.controller ?? p)
          ? (card.attack ?? stat(card).attack ?? value)
          : value;
      };
    // smart = the CPU's rules helper for this prompt (smart_policy.js).
    const smart = smartContext(this, p, L, m);
    // Gambler of Legend's 1 head: destroy our cheapest card (smart.ownLossPick), before the generic selection below.
    if (
      m.type === M.SELECT_CARD &&
      this.name(this.resolvingChain) === "Gambler of Legend" &&
      m.selects.length &&
      m.selects.every(
        (c) =>
          c.controller === p &&
          (c.location === L.MZONE || c.location === L.SZONE),
      )
    ) {
      const source = this.activeChain?.find(
        (l) =>
          l.code === this.resolvingChain && (l.controller ?? l.player) === p,
      );
      return {
        type: R.SELECT_CARD,
        indicies: [
          smart.ownLossPick(
            m.selects.map((c) => ({
              ...c,
              ...(this.query(p, c.location)[c.sequence] || {}),
            })),
            source,
          ),
        ],
      };
    }
    // visible: face-up (position & 5). strength: ATK for Attack Position, else DEF (a guess for face-down). threat: the
    // strongest opposing monster. fodder: our monsters' ATK, weakest first (-1500 for tokens), the Tribute cost.
    const visible = (c) => !!(c.position & 5),
      strength = (c) =>
        visible(c)
          ? c.position & 1
            ? atk(c)
            : def(c)
          : smart.hiddenDefense(c);
    // flag Dec 15 (035397ef): a monster revived behind a stronger attacker of theirs is a wall, so it counts by its DEF when that is
    // the larger stat: Monster Reborn took Wandering Mummy (1500/1500) over the 1300/2000 Giant Soldier of Stone and the 1600 attacker killed it.
    // flag Dec 20 (11fa4dc1): only Monster Reborn may choose Defense Position; Call of the Haunted, Premature Burial and
    // Re-Fusion revive in Attack Position, so their pick is by ATK (Hex-Sealed Fusion's 1600 DEF beat a 1500 ATK Ragnarok).
    const reviveBody = (c) => {
      const a = atk(c),
        d = stat(c).defense ?? 0,
        top = Math.max(0, ...enemy.filter(visible).map((x) => atk(x)));
      return this.name(this.effect?.code) === "Monster Reborn" &&
        a < top &&
        d > a
        ? d
        : a;
    };
    const threat = Math.max(0, ...enemy.map(strength));
    const fodder = own
      .map((c) =>
        smart.unhappyLocked?.(c)
          ? 0 /* review Dec 22 (f32c200f): a monster The Unhappy Girl keeps from attacking */
          : Math.max(0, atk(c)) + (stat(c).type & TYPE_TOKEN ? -1500 : 0),
      )
      .sort((a, b) => a - b);
    // Once the Tributes can no longer attack this turn (Main Phase 2), their combined ATK is no reason to keep
    // them; tributeWorth has already required a real upgrade (deck-sim, 2026-11-04).
    // Against an empty field the monsters already out attack directly: Tributing them is only worth a clearly stronger monster
    // (flag dd0bd09e, 2026-11-26, user: Flying Penguin was Tributed in Main Phase 2 to Set Rude Kaiser).
    const worthwhile = (card, setting = false) => {
      const level = this.cards.get(card.code)?.level || 0,
        tributes = level > 6 ? 2 : level > 4 ? 1 : 0;
      if (
        tributes &&
        own.length >= tributes &&
        !enemy.length &&
        !/^(Obelisk the Tormentor|Slifer the Sky Dragon|The Winged Dragon of Ra)$/.test(
          this.name(card.code),
        ) &&
        !smart.tributeForEffect?.(card) /* flag Dec 20b (52c3267c) */ &&
        own.some((x) => x.position & 1 && atk(x) > 0) &&
        smart.projectedAttack(card) <
          fodder.slice(0, tributes).reduce((a, b) => a + b, 0) + 1000
      )
        return false;
      const limit = smart.tributeWorth(card, setting);
      if (limit !== null) return limit;
      return (
        !tributes ||
        own.length < tributes ||
        !(this.phase === 4 && m.to_bp) ||
        smart.projectedAttack(card) >
          fodder.slice(0, tributes).reduce((a, b) => a + b, 0) ||
        (smart.projectedAttack(card) > threat &&
          own.every((x) => atk(x) <= threat))
      );
    };
    // False when paying the card's LP cost (read from its text, "pay N LP") would leave too little: 500, or the biggest
    // threat's ATK while they have monsters and we have none.
    const safeCost = (card) => {
      const cost = /pay ([\d,]+) (?:LP|Life Points)/i.exec(
        this.cards.get(card.code)?.desc || "",
      );
      return (
        !cost ||
        this.lp[p] - Number(cost[1].replaceAll(",", "")) >
          Math.max(500, enemy.length && !own.length ? threat : 0) ||
        !!smart.costSaves?.(card)
      ); /* flag Dec 20b (2012e108) */
    };
    const desc = (c) => this.cards.get(c.code)?.desc?.toLowerCase() || "";
    const text = this.cards.get(this.effect?.code)?.desc?.toLowerCase() || "";
    const hostileEquip = ["Snatch Steal", "Mask of the Accursed"].includes(
      this.name(this.effect?.code),
    );
    const benefit =
      !hostileEquip &&
      /equip|gains? \d+ atk|increase.*atk|recover|increase.*def/.test(text) &&
      !/destroy.*equip/.test(text) &&
      this.selectionHint !== 502; // flag Dec 7 (b862820989): a "destroy" pick (hint 502) is never a boon: Harpies' Hunting Ground's "gain 200 ATK" text made it destroy our own Call of the Haunted
    // Patrician of Darkness: its controller chooses the target of every attack against them.
    const theyPickTargets =
      enemy.length > 0 &&
      smart.effectsEnabled(1 - p) &&
      enemy.some(
        (c) =>
          visible(c) &&
          !c.is_disabled &&
          this.name(c.code) === "Patrician of Darkness",
      );
    // rank: the sort comparer for scored options (cpu-ranking.js).
    const rank = rankedDecision(this, m);
    if (m.type === M.SELECT_OPTION) {
      const index = smart.resourceOption(m.options);
      if (index !== null) return { type: R.SELECT_OPTION, index };
    }
    if (
      m.type === M.ANNOUNCE_RACE &&
      this.name(this.effect?.code) === "DNA Surgery" &&
      m.count === 1
    ) {
      const race = dnaSurgeryRace(this, p, L, m.available);
      if (race !== null) return { type: R.ANNOUNCE_RACE, races: [race] };
    }
    // cpu-decks forum review 2026-12-14 (plants group, Ultimate Baseball Kid): DNA Transplant declares the Attribute our own
    // cards name (FIRE for the Kid: "AI should always declare Fire type"); the generic pick below kept the first one offered.
    if (
      m.type === M.ANNOUNCE_ATTRIB &&
      this.name(this.effect?.code) === "DNA Transplant" &&
      m.count === 1
    ) {
      const a = smart.dnaTransplantAttribute(),
        bit = { EARTH: 1, WATER: 2, FIRE: 4, WIND: 8, LIGHT: 16, DARK: 32 }[a];
      if (bit && BigInt(m.available) & BigInt(bit))
        return { type: R.ANNOUNCE_ATTRIB, attributes: [bit] };
    }
    if (
      m.type === M.ANNOUNCE_RACE &&
      this.name(this.effect?.code) === "Tribe-Infecting Virus" &&
      m.count === 1
    ) {
      const race = smart.virusRace(m.available);
      if (race !== null) return { type: R.ANNOUNCE_RACE, races: [race] };
    }
    // flag/Discord Nov 30b: Rivalry of Warlords / Gozen Match keep the Type/Attribute worth the most (warlords-policy.js).
    if (
      (m.type === M.ANNOUNCE_RACE || m.type === M.ANNOUNCE_ATTRIB) &&
      m.count === 1 &&
      !["DNA Surgery", "Tribe-Infecting Virus"].includes(
        this.name(this.effect?.code),
      )
    ) {
      const kind = m.type === M.ANNOUNCE_RACE ? "race" : "attribute",
        kept = warlordsKeep(this, p, L, m.available, kind);
      if (kept !== null)
        return kind === "race"
          ? { type: R.ANNOUNCE_RACE, races: [kept] }
          : { type: R.ANNOUNCE_ATTRIB, attributes: [kept] };
    }
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      this.name(this.effect?.code) === "Axe of Despair"
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      const choices = (m.select_cards || [])
        .map((c, i) => ({ c: live(c) || c, i }))
        .filter((x) => x.c.controller === p && x.c.location === L.MZONE)
        .sort((a, b) => smart.expendable(a.c) - smart.expendable(b.c));
      if (choices.length)
        return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
      if (m.can_cancel) return { type: R.SELECT_UNSELECT_CARD, index: null };
    }
    // Lava Golem deck review, 2026-11-30: Lava Golem's own summon Tributes monsters the opponent controls, with no effect
    // resolving. The engine's fallback took the first zones: the second Lava Golem Tributed the first one, already burning
    // them (deck trace game 03). Take their best monster each time, never one we own (smart.lavaTributeScore).
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      !this.effect?.code &&
      m.select_cards?.length &&
      m.select_cards.every(
        (c) => c.controller === 1 - p && c.location === L.MZONE,
      ) &&
      this.query(p, L.HAND).some((c) => c && this.name(c.code) === "Lava Golem")
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      const choices = m.select_cards
        .map((c, i) => ({ c: live(c) || c, i }))
        .sort(
          (a, b) => smart.lavaTributeScore(b.c) - smart.lavaTributeScore(a.c),
        );
      return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // A lethal Cannon Soldier or Catapult Turtle feeds itself last.
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      ["Cannon Soldier", "Catapult Turtle"].includes(
        this.name(this.effect?.code),
      ) &&
      smart.burnPlan()
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      const body = smart.burnPlan().body,
        choices = (m.select_cards || [])
          .map((c, i) => ({ c, i }))
          .sort(
            (a, b) =>
              (a.c.sequence === body.sequence) -
              (b.c.sequence === body.sequence),
          );
      if (choices.length)
        return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      this.name(this.effect?.code) === "Multiplication of Ants"
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      const choices = (m.select_cards || [])
        .map((c, i) => ({ c: live(c) || c, i }))
        .sort((a, b) => smart.expendable(a.c) - smart.expendable(b.c));
      if (choices.length)
        return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // Panther Warrior's cost: the cheapest by smart.pantherTributeCost, Sinister Serpent or a spent Giant Orc first (2026-11-28).
    // The attacker is the one just declared (this.attacker): with two Panther Warriors the first one was judged, refused the
    // other as too strong and cancelled the attack forever (sim game 10, 2026-11-28). A cancelled attack is not retried.
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      (this.name(this.effect?.code) === "Panther Warrior" ||
        (!this.effect &&
          this.selectionHint === 500 &&
          this.phase >= 8 &&
          this.phase < 256 &&
          this.attacker?.player === p &&
          this.name(this.attacker?.code) === "Panther Warrior" &&
          m.select_cards?.every(
            (c) => c.controller === p && c.location === L.MZONE,
          )))
    ) {
      const seq =
          this.attacker?.player === p
            ? this.attacker.sequence
            : this.attackCard?.sequence,
        attacker =
          own.find(
            (c) =>
              c.sequence === seq && this.name(c.code) === "Panther Warrior",
          ) || own.find((c) => this.name(c.code) === "Panther Warrior");
      const choices = (m.select_cards || [])
        .map((c, i) => ({ c: live(c) || c, i }))
        .filter(
          (x) =>
            attacker &&
            smart.pantherTributeAllowed(attacker, x.c, !enemy.length),
        )
        .sort(
          (a, b) =>
            smart.pantherTributeCost(a.c) - smart.pantherTributeCost(b.c),
        );
      if (choices.length)
        return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
      // flag Dec 10 (3ac80e45): under a must-attack effect (Barbarian's Rage, Berserker's Pact) the core offers no Main Phase 2 /
      // End Phase, so a cancelled declaration came straight back and the duel stood still. A forced attack pays the cheapest cost.
      if (this.attacker?.player === p && this.attacker.canStop === false) {
        const any = (m.select_cards || [])
          .map((c, i) => ({ c: live(c) || c, i }))
          .filter((x) => !attacker || x.c.sequence !== attacker.sequence)
          .sort(
            (a, b) =>
              smart.pantherTributeCost(a.c) - smart.pantherTributeCost(b.c),
          );
        if (any.length)
          return { type: R.SELECT_UNSELECT_CARD, index: any[0].i };
      }
      if (m.can_cancel || m.can_finish) {
        if (this.attacker?.player === p)
          this.cancelledAttacks?.set(
            p + ":" + this.attacker.sequence,
            this.attackBoardKey(),
          );
        return { type: R.SELECT_UNSELECT_CARD, index: null };
      }
    }
    // Obelisk's cost: Tribute 2 other monsters, never Obelisk itself (flag 38896d7b, 2026-11-26: it Tributed itself and lost a
    // won game). The cheapest first, as for Enemy Controller.
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      this.name(this.effect?.code) === "Obelisk the Tormentor"
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      const choices = (m.select_cards || [])
        .map((c, i) => ({ c: live(c) || c, i }))
        .filter((x) => this.name(x.c.code) !== "Obelisk the Tormentor")
        .sort(
          (a, b) =>
            smart.expendable(a.c) -
            smart.tributeAdj(a.c) -
            smart.expendable(b.c) +
            smart.tributeAdj(b.c),
        );
      if (choices.length)
        return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // Fenrir and Aqua Spirit banish GY WATER monsters to come out (Daedalus deck review, 2026-11-30): in the order of
    // smart_policy waterBanishScore (Levia-Dragon - Daedalus first, for Dimension Fusion), not the first card offered.
    // cpu-decks forum review 2026-12-14 (plants group): Lonefire Blossom's and Tytannial's Tribute is asked one card at a time:
    // the cheapest Plant by smart_policy plantTributeCost (it took the first offered: Gigantic Cephalotus before the Lonefire
    // itself, Tytannial itself before two Fluff Tokens; gigaplant-t3 after trace). cpu-decks forum review Dec 24 (g5, Aileen
    // Rao): Checkmate's Archfiend Tribute the same way (it took Shadowknight Archfiend over a Set Infernalqueen).
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      [
        "Lonefire Blossom",
        "Tytannial, Princess of Camellias",
        "Checkmate",
      ].includes(this.name(this.effect?.code)) &&
      m.select_cards?.length &&
      m.select_cards.every((c) => c.controller === p && c.location === L.MZONE)
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      const by = this.name(this.effect.code),
        choices = m.select_cards
          .map((c, i) => ({ c, i }))
          .sort(
            (a, b) =>
              smart.targetScore(by, b.c, {}) - smart.targetScore(by, a.c, {}),
          );
      return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // cpu-decks forum review 2026-12-14 (plants group, Infernal Flame Emperor): Spirit of Flames and Inferno banish a GY FIRE
    // monster the same way (the highest ATK first, Infernal Flame Emperor last: Xaddgx's note).
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      !this.effect?.code &&
      ["Fenrir", "Aqua Spirit", "Spirit of Flames", "Inferno"].includes(
        this.name(this.materialSubject),
      ) &&
      m.select_cards?.length &&
      m.select_cards.every((c) => c.controller === p && c.location === L.GRAVE)
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      const subjectName = this.name(this.materialSubject),
        choices = m.select_cards
          .map((c, i) => ({ c, i }))
          .sort(
            (a, b) =>
              smart.targetScore(subjectName, b.c, {}) -
              smart.targetScore(subjectName, a.c, {}),
          );
      return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // Enemy Controller's Tribute: the cheapest monster, as its plan assumed.
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      this.name(this.effect?.code) === "Enemy Controller"
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      const choices = (m.select_cards || [])
        .map((c, i) => ({ c: live(c) || c, i }))
        .sort(
          (a, b) =>
            smart.expendable(a.c) -
            smart.tributeAdj(a.c) -
            smart.expendable(b.c) +
            smart.tributeAdj(b.c),
        );
      if (choices.length)
        return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // Share the Pain's Tribute: the monster its rule priced (smart.sharePainPrice, Fish Force deck review, 2026-11-30b), not a Set wall.
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      m.player === p &&
      this.name(this.effect?.code) === "Share the Pain" &&
      (m.select_cards || []).every((c) => c.controller === p)
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      const choices = (m.select_cards || [])
        .map((c, i) => ({ c: live(c) || c, i }))
        .sort((a, b) => smart.sharePainPrice(a.c) - smart.sharePainPrice(b.c));
      if (choices.length)
        return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // Monster Gate's Tribute (Gatling Hex deck review, 2026-11-30): a Token first, then the cheapest, as its rule assumed. The
    // first card listed was paid: a 1600 Breaker beside a Set Spirit Reaper.
    // flag Dec 11 (503b1087): Horn of Heaven's Tribute the same way; it paid a Set Botanical Lion beside two Lamb Tokens.
    // flag Dec 14 (22c2d24d): Hand of Nephthys's other Tribute too; it paid Sacred Phoenix of Nephthys (Tributed, so it
    // never revives) beside a Dark Cat with White Tail.
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      m.player === p &&
      ["Monster Gate", "Horn of Heaven", "Hand of Nephthys"].includes(
        this.name(this.effect?.code),
      )
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      // Type bit 0x4000 is TYPE_TOKEN: a Token is paid first.
      const cost = (c) =>
          (stat(c).type & TYPE_TOKEN ? -1 : smart.expendable(c)) -
          smart.tributeAdj(c),
        choices = (m.select_cards || [])
          .map((c, i) => ({ c: live(c) || c, i }))
          .sort((a, b) => cost(a.c) - cost(b.c));
      if (choices.length)
        return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // A Ritual Spell's Tributes come one card at a time when our Monster Zones are full (the core then asks with
    // SELECT_UNSELECT_CARD, not SELECT_SUM). No rule took it, so the first card listed was paid: a 2300 Chaos Sorcerer
    // and a Thousand-Eyes Restrict holding Vorse Raider went for Relinquished beside Sheep Tokens. Pay the cheapest
    // card by the SELECT_SUM order, never our Relinquished, and stop once the Levels are met (Relinquished deck review, 2026-11-30).
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      m.player === p &&
      (stat({ code: this.effect?.code }).type & TYPE_RITUAL_SPELL) ===
        TYPE_RITUAL_SPELL
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      // As in SELECT_SUM (Zorc deck review): never a copy we own of the Ritual Monster being summoned.
      const subject =
        (this.data[this.materialSubject]?.type & TYPE_RITUAL_MONSTER) ===
        TYPE_RITUAL_MONSTER
          ? this.name(this.materialSubject)
          : null;
      const cost = (c) => smart.ritualMaterialCost(c, subject),
        choices = (m.select_cards || [])
          .map((c, i) => ({ c: live(c) || c, i }))
          .filter(
            (x) =>
              !(
                x.c.controller === p &&
                x.c.location === L.MZONE &&
                (this.name(x.c.code) === "Relinquished" ||
                  (subject &&
                    this.name(x.c.code) === subject &&
                    (x.c.owner ?? p) === p))
              ),
          )
          .sort((a, b) => cost(a.c) - cost(b.c));
      if (choices.length)
        return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // Metamorphosis asks for its Tribute the same way, so its planned body (cpu-combos metamorphosisPick, scored in
    // targetScore) was never used: Relinquished holding Vorse Raider went beside three Sheep Tokens (same review).
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      m.player === p &&
      this.name(this.effect?.code) === "Metamorphosis"
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      const cost = (c) => smart.expendable(c) + smart.attackReadyValue(c),
        choices = (m.select_cards || [])
          .map((c, i) => ({
            c: live(c) || c,
            i,
            s: smart.targetScore("Metamorphosis", live(c) || c),
          }))
          .sort((a, b) => b.s - a.s || cost(a.c) - cost(b.c));
      if (choices.length)
        return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // Chaos Sorcerer and Black Luster Soldier banish 1 LIGHT and 1 DARK from our GY to summon themselves (no effect is
    // resolving; the core asks one card at a time). The first card listed went: the newest in the GY, a Relinquished or a
    // Chaos Sorcerer as readily as a Tsukuyomi. Banish the card we would least revive (printed ATK; Relinquished and Thousand-Eyes Restrict absorb again
    // when revived) (Relinquished deck review, 2026-11-30).
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      m.player === p &&
      !this.effect &&
      [
        "Chaos Sorcerer",
        "Black Luster Soldier - Envoy of the Beginning",
      ].includes(this.name(this.materialSubject)) &&
      (m.select_cards || []).length
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      // Lower is banished first: Graveyard monsters by ATK (Relinquished and Thousand-Eyes Restrict count 1500 more);
      // cards outside the Graveyard last.
      const keepValue = (card) =>
        card.location !== L.GRAVE
          ? 100000
          : Math.max(0, stat(card).attack ?? 0) +
            (["Relinquished", "Thousand-Eyes Restrict"].includes(
              this.name(card.code),
            )
              ? 1500
              : 0);
      const choices = m.select_cards
        .map((c, i) => ({ c, i }))
        .sort((a, b) => keepValue(a.c) - keepValue(b.c));
      return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // Daedalus recheck, 2026-11-30: a Tribute Summon or Set with a full Monster Zone asks for its Tributes one card at a time
    // (SELECT_UNSELECT_CARD, no effect resolving), and no rule took it, so the first monsters listed went: Dark Magician of
    // Chaos Tributed a 2600 Levia-Dragon - Daedalus beside a second Fenrir and Marshmallon, a Tribute took Goblin Attack Force
    // beside A Cat of Ill Omen and Nimble Momonga, another a Thousand-Eyes Restrict beside Sinister Serpent. Same order as
    // SELECT_TRIBUTE below (for every deck). Main Phase only, with the monster being summoned still in hand: an attack cost
    // (Insect Queen) asks the same way, and finishing that prompt looped the Battle Phase.
    if (
      m.type === M.SELECT_UNSELECT_CARD &&
      m.player === p &&
      !this.effect &&
      this.materialSubject &&
      (this.phase === 4 || this.phase === 256) &&
      this.query(p, L.HAND).some((c) => c?.code === this.materialSubject) &&
      (m.select_cards || []).length &&
      m.select_cards.every((c) => c.controller === p && c.location === L.MZONE)
    ) {
      if (m.can_finish) return { type: R.SELECT_UNSELECT_CARD, index: null };
      // Higher is Tributed first: expendable monsters, Tokens (0x4000) above all.
      const worth = (card) => {
        const current = live(card) || card;
        return (
          -smart.expendable(current) +
          (stat(card).type & TYPE_TOKEN ? 5000 : 0) +
          smart.tributeAdj(current)
        );
      };
      const choices = m.select_cards
        .map((c, i) => ({ i, s: worth(c) }))
        .sort((a, b) => b.s - a.s);
      return { type: R.SELECT_UNSELECT_CARD, index: choices[0].i };
    }
    // Equal positive ATK destroys both Attack Position monsters; equal DEF does not.
    const tradeTarget = (power, target, attacker = null) =>
      power > 0 &&
      visible(target) &&
      target.position & 1 &&
      !(stat(target).type & TYPE_TOKEN) &&
      power ===
        (attacker ? smart.combatPower(target, attacker) : atk(target)) &&
      !this.battleProtected?.[1 - p] &&
      !smart.battleProof(target, attacker) &&
      !smart.attackLocked(target);
    // A SELECT_IDLECMD answer: the action (I.*) and the card's index in that action's list.
    const idle = (action, index = null) => ({
      type: R.SELECT_IDLECMD,
      action,
      index,
    });
    // Main Phase / Standby Phase menu: summons, Sets, activations, position changes and going to the Battle Phase.
    if (m.type === M.SELECT_IDLECMD) {
      // True when the monster can attack with a gain: no lock on it, ATK above 0, and a target it beats (every target
      // when the opponent picks the target) or an open lane.
      const usefulAttacker = (monster) =>
        !smart.attackBlocked(monster, p, true) &&
        smart.projectedAttack(monster) > 0 &&
        (!enemy.length ||
          enemy[theyPickTargets ? "every" : "some"]((target) => {
            const power = smart.projectedAttack(monster),
              damage = smart.battleDamage(
                visible(target) && target.position & 1
                  ? Math.max(0, power - strength(target))
                  : smart.pierce(monster)
                    ? Math.max(0, power - strength(target))
                    : 0,
              );
            return (
              power > strength(target) &&
              smart.attackScore(monster, target, { dmg: damage }) > ATTACK_VETO
            );
          }) ||
          smart.clearedLane(monster));
      // Clearing their Set back-row comes before a lethal attack (replay review 2026-11-10).
      const clearFirst = m.to_bp
        ? m.activates.findIndex(
            (c) => smart.lethalClear(c) && smart.activation(c, false) >= 125,
          )
        : -1;
      if (clearFirst >= 0) return idle(I.SELECT_ACTIVATE, clearFirst);
      // flag Dec 15 (1e8beb44): a Set Dark Magician is flipped first when Dark Magic Attack waits in hand and they hold Set back-row
      // cards: the lethal attack below went into their Set Waboku three turns in a row with the flip and the Spell unused.
      if (
        m.to_bp &&
        this.query(1 - p, L.SZONE).some((c) => c && !visible(c)) &&
        this.query(p, L.HAND).some(
          (c) => c && this.name(c.code) === "Dark Magic Attack",
        )
      ) {
        const dm = m.pos_changes.findIndex((c) => {
          const f = this.query(p, L.MZONE)[c.sequence];
          return (
            f &&
            !visible(f) &&
            this.name(c.code) === "Dark Magician" &&
            smart.flipUseful("Dark Magician", f) === true
          );
        });
        if (dm >= 0) return idle(I.SELECT_POS_CHANGE, dm);
      }
      // Lethal already on board: attack now, unless set back-row could stop one attacker and a
      // free extra attacker is available to keep the total lethal.
      const extraAttacker = m.summons.some(
        (c) =>
          (this.cards.get(c.code)?.level || 0) <= 4 &&
          smart.attackAllowed(c, true) &&
          !smart.attackBlocked(c, p, true),
      );
      if (
        m.to_bp &&
        !smart.openingTurn /* review Dec 23 (8b739951): the core offers the Battle Phase on the first turn, then skips to the End Phase: the CPU went there at 900 LP and never Set its 4 Spells/Traps */ &&
        !enemy.length &&
        own
          .filter(
            (c) =>
              c.position & 1 &&
              smart.attackAllowed(c, true) &&
              !smart.attackBlocked(c, p),
          )
          .reduce((n, c) => n + smart.battleDamage(atk(c)), 0) >=
          this.lp[1 - p] &&
        !(
          extraAttacker &&
          this.query(1 - p, L.SZONE).some((c) => c && !visible(c))
        )
      )
        return idle(I.TO_BP);
      // Multi-card lines are judged by the board they end on, not by the first monster they play.
      const combo = smart.comboChoice(usefulAttacker),
        comboStep = (step) =>
          idle(
            {
              summon: I.SELECT_SUMMON,
              special: I.SELECT_SPECIAL_SUMMON,
              activate: I.SELECT_ACTIVATE,
              flip: I.SELECT_POS_CHANGE,
              set: I.SELECT_MONSTER_SET,
            }[step.kind],
            step.index,
          );
      if (combo?.lethal) return comboStep(combo.start);
      // With no defenders, a Normal Summon that makes the direct attacks lethal comes before
      // anything else (some spells forbid summoning afterwards). Flip monsters included: winning
      // beats keeping a Flip effect. Only cards that really stop the attack hold it back.
      // flag Dec 7 (c41eb42876): the duel's opening turn has no Battle Phase although the core still offers to enter it: a Spirit
      // monster was Normal Summoned there as "lethal" and went back to the hand at the End Phase.
      if (
        m.to_bp &&
        !smart.openingTurn &&
        !enemy.length &&
        !this.battleProtected?.[1 - p] &&
        m.summons.length
      ) {
        const ready = own
          .filter(
            (c) =>
              c.position & 1 &&
              smart.attackAllowed(c, true) &&
              !smart.attackBlocked(c, p),
          )
          .reduce((n, c) => n + smart.battleDamage(atk(c)), 0);
        const lethal = m.summons
          .map((card, i) => {
            const level = this.cards.get(card.code)?.level || 0,
              tributes = level > 6 ? 2 : level > 4 ? 1 : 0;
            const damage =
              smart.attackAllowed(card, true) &&
              !smart.attackBlocked(card, p, true)
                ? smart.battleDamage(smart.projectedAttack(card)) *
                  smart.swings(card)
                : 0;
            return { i, damage, total: damage + (tributes ? 0 : ready) };
          })
          .filter((x) => x.damage > 0 && x.total >= this.lp[1 - p])
          .sort((a, b) => b.damage - a.damage);
        if (lethal.length) return idle(I.SELECT_SUMMON, lethal[0].i);
      }
      // Lethal through defenders (2026-10-28 replay review): Normal Summon, or switch to Attack, the monster
      // that makes the battle plan lethal, instead of setting it or leaving it in Defense.
      if (
        m.to_bp &&
        !smart.openingTurn &&
        !this.battleProtected?.[1 - p] &&
        !theyPickTargets &&
        smart.planDamage() < this.lp[1 - p]
      ) {
        const summon = m.summons
          .map((c, i) => ({
            i,
            level: this.cards.get(c.code)?.level || 0,
            a: smart.projectedAttack(c),
          }))
          .filter(
            (x) =>
              x.level <= 4 &&
              smart.attackAllowed(m.summons[x.i], !enemy.length) &&
              !smart.attackBlocked(m.summons[x.i], p, true) &&
              smart.planDamage(Array(smart.swings(m.summons[x.i])).fill(x.a)) >=
                this.lp[1 - p],
          )
          .sort((a, b) => b.a - a.a)[0];
        if (summon) return idle(I.SELECT_SUMMON, summon.i);
        const toAttack = m.pos_changes
          .map((c, i) => ({ i, f: this.query(p, L.MZONE)[c.sequence] }))
          .filter(
            (x) =>
              x.f &&
              !(x.f.position & 1) &&
              !exodiaPieces.has(x.f.code) &&
              !(
                this.name(x.f.code) === "Mystical Beast of Serket" &&
                smart.flipUseful("Mystical Beast of Serket", x.f) === false
              ) &&
              !(stat(x.f).type & TYPE_FLIP && !visible(x.f)) &&
              atk(x.f) > 0 &&
              smart.attackAllowed(x.f, !enemy.length) &&
              !smart.attackBlocked(x.f, p) &&
              smart.planDamage([atk(x.f)]) >= this.lp[1 - p],
          )
          .sort((a, b) => atk(b.f) - atk(a.f))[0];
        if (toAttack) return idle(I.SELECT_POS_CHANGE, toAttack.i);
      }
      // Use a legal God special summon first (saving the Normal Summon), then
      // prioritize a legal three-Tribute Normal Summon over ordinary plays.
      const godSpecial = m.special_summons.findIndex(
        (c) =>
          egyptianGods.has(this.name(c.code)) && smart.specialOk(c) !== false,
      );
      if (godSpecial >= 0) return idle(I.SELECT_SPECIAL_SUMMON, godSpecial);
      // Never pay for a God by tributing another God: with a God out, three other monsters must be available.
      const godForGod =
        own.some((c) => egyptianGods.has(this.name(c.code))) &&
        own.filter((c) => !egyptianGods.has(this.name(c.code))).length < 3;
      const godSummon = godForGod
        ? -1
        : m.summons.findIndex((c) => egyptianGods.has(this.name(c.code)));
      if (godSummon >= 0) return idle(I.SELECT_SUMMON, godSummon);
      const activate = m.activates
        .map((c, index) => ({
          c,
          index,
          name: this.name(c.code),
          text: desc(c),
        }))
        .filter((x) => safeCost(x.c));
      // Exodia Necross: Set Contract with Exodia before Card Destruction discards the hand (user, 2026-11-23).
      const contractSet = smart.necrossSetFirst(m.spell_sets);
      if (contractSet >= 0) return idle(I.SELECT_SPELL_SET, contractSet);
      const planned = activate
        .map((x) => ({ ...x, score: smart.activation(x.c, false) }))
        .filter((x) => x.score !== null && x.score >= 80)
        .sort(rank);
      // Draw first, and lay a Field Spell before the summons it boosts or triggers on.
      const fieldFirst = activate.find(
        (x) =>
          stat(x.c).type & TYPE_FIELD &&
          x.c.location === L.HAND &&
          !this.query(p, L.SZONE)[5] &&
          (smart.activation(x.c, false) ?? -1) >= 0,
      );
      // flag Dec 7 (0b621d0e68, 43178b01b3): a planned wipe or back-row sweep goes before a combo's revival or summon. The
      // revive-and-Tribute line brought a monster back, then the planned Dark Hole destroyed it.
      const sweepFirst =
        combo &&
        !combo.lethal &&
        planned.find((x) =>
          [
            "Dark Hole",
            "Raigeki",
            "Harpie's Feather Duster",
            "Heavy Storm",
            "Giant Trunade",
          ].includes(x.name),
        );
      if (sweepFirst) return idle(I.SELECT_ACTIVATE, sweepFirst.index);
      if (
        combo &&
        fieldFirst &&
        !["Pot of Greed", "Graceful Charity", "Upstart Goblin"].includes(
          planned[0]?.name,
        )
      )
        return idle(I.SELECT_ACTIVATE, fieldFirst.index);
      if (
        combo &&
        !["Pot of Greed", "Graceful Charity", "Upstart Goblin"].includes(
          planned[0]?.name,
        )
      )
        return comboStep(combo.start);
      // flag Dec 7 (ad7805e64f): Pot of Greed and two Toon Table of Contents resolved before Skilled Dark Magician was Normal
      // Summoned, so it got no Spell Counters (3 would have brought Dark Magician out that turn). A monster that gains a Spell
      // Counter for each Spell activated goes first when Spells from the hand are planned and it needs no Tribute.
      if (planned.some((x) => x.c.location === L.HAND && stat(x.c).type & 2)) {
        const counterFirst = m.summons.findIndex(
          (c) =>
            (this.cards.get(c.code)?.level || 0) <= 4 &&
            /each time (?:a|you activate a|you or your opponent activates? a) Spell(?: Card)? (?:is activated|resolves)?[^.]*place 1 Spell Counter on this card/i.test(
              desc(c),
            ) &&
            smart.activation(c, false) !== -1,
        );
        if (counterFirst >= 0) return idle(I.SELECT_SUMMON, counterFirst);
      }
      if (planned.length) return idle(I.SELECT_ACTIVATE, planned[0].index);
      const clear = activate.find(
        (x) =>
          smart.activation(x.c, false) !== -1 &&
          [
            "Raigeki",
            "Harpie's Feather Duster",
            "Dark Hole",
            "Heavy Storm",
          ].includes(x.name) &&
          (x.name.includes("Duster")
            ? this.query(1 - p, L.SZONE).some(Boolean)
            : x.name === "Heavy Storm"
              ? this.query(1 - p, L.SZONE).filter(Boolean).length >
                this.query(p, L.SZONE).filter(Boolean).length
              : enemy.length &&
                (x.name !== "Dark Hole" ||
                  enemy.reduce((s, c) => s + strength(c), 0) >
                    own.reduce((s, c) => s + atk(c), 0))),
      );
      if (clear) return idle(I.SELECT_ACTIVATE, clear.index);
      const helpful = activate.find((x) => {
        const value = smart.activation(x.c, false);
        if (value !== null) return value >= 0;
        if (x.name === "Breaker the Magical Warrior")
          return this.query(1 - p, L.SZONE).some(Boolean);
        if (x.name === "Magical Scientist")
          return own.length < 4 && enemy.length > 0 && this.lp[p] > 2500;
        if (x.name === "Nobleman of Crossout")
          return enemy.some((c) => !visible(c));
        if (x.name === "Snatch Steal" || x.name === "Change of Heart")
          return enemy.some(visible);
        if (x.name === "Heavy Storm")
          return (
            this.query(1 - p, L.SZONE).filter(Boolean).length >
            this.query(p, L.SZONE).filter(Boolean).length
          );
        if (x.name === "Mystical Space Typhoon")
          return this.query(1 - p, L.SZONE).some(Boolean);
        if (
          ["Fissure", "Smashing Ground", "Swords of Revealing Light"].includes(
            x.name,
          )
        )
          return enemy.length > 0;
        if (/destroy|tribute.*monster.*you control/.test(x.text)) return false;
        if (/draw \d+ card/.test(x.text) && !/discard|banish|pay/.test(x.text))
          return this.core.duelQueryCount(this.h, p, L.DECK) > 3;
        if (/gain \d+ life|recover|increase your life/.test(x.text))
          return this.lp[p] < 8000;
        if (/equip|gains? \d+ atk/.test(x.text)) return own.some(visible);
        if (
          [
            "Monster Reborn",
            "Premature Burial",
            "Call of the Haunted",
          ].includes(x.name)
        )
          return (
            this.query(p, L.GRAVE).some((c) => c && atk(c) > threat) ||
            this.query(1 - p, L.GRAVE).some((c) => c && atk(c) > threat)
          );
        return false;
      });
      // Blast Magician check 2026-12-14 (user: "giant trunade should always be used at the end of using all the other
      // spells"): helpful takes the first card that is worth playing, so Giant Trunade (20 beside our Spell Counter
      // collector) went before Molten Destruction or Monster Reborn when it came first in the hand (26 of 94 Trunades in
      // 60 duels vs T2). Any other Spell worth playing goes first; Trunade reaches this list only through that rule.
      if (helpful?.name === "Giant Trunade") {
        const other = activate.find(
          (x) =>
            x.name !== "Giant Trunade" &&
            (smart.activation(x.c, false) ?? -1) >= 0,
        );
        if (other) return idle(I.SELECT_ACTIVATE, other.index);
      }
      if (helpful) return idle(I.SELECT_ACTIVATE, helpful.index);
      // Cards with their index, highest ATK first.
      const ranked = (list) =>
        list.map((c, i) => ({ c, i })).sort((a, b) => atk(b.c) - atk(a.c));
      const firstMove =
        own.length === 0 &&
        enemy.length === 0 &&
        this.query(p, L.GRAVE).filter(Boolean).length === 0;
      if (smart.battleBeforeSummon()) return idle(I.TO_BP);
      // Cyber Jar's reset changes the value of every subsequent summon. Resolve
      // its useful flip first, without imposing a generic flip-before-summon rule.
      const cyberJarFlip = m.pos_changes.findIndex((c) => {
        if (this.name(c.code) !== "Cyber Jar") return false;
        const field = this.query(p, L.MZONE)[c.sequence];
        if (!field || visible(field)) return false;
        if (smart.flipUseful("Cyber Jar", field) === true) return true;
        // This turn's other plays shrink the hand until the flip becomes worthwhile, and the flip
        // would then destroy any monster Normal Summoned or Set first. Flip it before that monster.
        if (!m.summons.length && !m.monster_sets.length) return false;
        const backrow = this.query(p, L.SZONE).filter(
          (x, i) => x && (x.sequence ?? i) < 5,
        ).length;
        const spellSets = Math.min(
          Math.max(0, (this.aiModifiers?.spellTrapZones ?? 5) - 1 - backrow),
          m.spell_sets.filter((x) => smart.setAllowed(x)).length,
        );
        return (
          smart.cyberJarFlipUseful(
            this.query(p, L.HAND).filter(Boolean).length - 1 - spellSets,
          ) === true
        );
      });
      if (cyberJarFlip >= 0) return idle(I.SELECT_POS_CHANGE, cyberJarFlip);
      const specialCandidates = ranked(m.special_summons).filter(
        (x) => smart.specialOk(x.c) !== false,
      );
      // Megarock Dragon's printed database ATK is a placeholder; compare its
      // graveyard-scaled value before allowing a lower-power special summon to
      // take priority just because the raw card data sorts it last.
      const megarock = specialCandidates.find(
        (x) => this.name(x.c.code) === "Megarock Dragon",
      );
      if (megarock) {
        const projected = smart.projectedAttack(megarock.c);
        if (projected >= 1400) {
          specialCandidates.splice(specialCandidates.indexOf(megarock), 1);
          const position = specialCandidates.findIndex(
            (x) => projected >= smart.projectedAttack(x.c),
          );
          specialCandidates.splice(
            position < 0 ? specialCandidates.length : position,
            0,
            megarock,
          );
        }
      }
      const special = specialCandidates.find(
        (x) => usefulAttacker(x.c) || smart.summonUtility(x.c),
      );
      if (special) return idle(I.SELECT_SPECIAL_SUMMON, special.i);
      // cpu-decks forum review Dec 24 (g2, Desert Mage after game 43): facing lethal, a Special Summon from the hand that
      // keeps their attacks below our LP comes out even when it is no attacker (Garuda the Wind Spirit and The Tricky sat
      // in hand on our empty field at 2680 LP against 4120 ATK, and the Duel was lost).
      if (
        this.cpuReviewRules?.survivalGuard !== false &&
        enemy
          .filter((c) => visible(c) && c.position & 1)
          .reduce((n, c) => n + atk(c), 0) >= this.lp[p]
      ) {
        const blocker = specialCandidates.find(
          (x) =>
            x.c.location === L.HAND &&
            smart.incomingDamage(x.c, false) < this.lp[p],
        );
        if (blocker) return idle(I.SELECT_SPECIAL_SUMMON, blocker.i);
      }
      const flip = m.pos_changes.findIndex((c) => {
        if (exodiaPieces.has(c.code)) return false;
        const field = this.query(p, L.MZONE)[c.sequence];
        const name = this.name(c.code);
        /* flag Dec 13 (91aaef5e): a face-up Defense Position monster whose DEF loses to a monster of theirs and whose ATK beats them all goes to Attack Position even when it cannot attack: Goblin Attack Force (2300/0) sat in Defense under their Swords of Revealing Light and a 1900 Toon Gemini Elf destroyed it. */ if (
          field &&
          visible(field) &&
          !(field.position & 1) &&
          !(stat(c).type & 0x200000) &&
          !smart.battleProof(field)
        ) {
          const foes = enemy.filter(
            (x) => visible(x) && !smart.attackBlocked(x, 1 - p, true),
          );
          if (
            foes.some((x) => atk(x) > def(field)) &&
            foes.every((x) => atk(x) < atk(field))
          )
            return true;
        }
        if (field && visible(field) && smart.attackBlocked(field, p))
          return false;
        // A face-up Flip monster switched to Attack triggers nothing: judge it as a plain attacker (flag, 2026-11-05).
        if (field && visible(field) && stat(c).type & TYPE_FLIP)
          return !!(
            !(field.position & 1) &&
            m.to_bp &&
            !smart.attackBlocked(field, p) &&
            (atk(field) > threat ||
              smart.clearedLane(field) ||
              smart.attackOpportunity(field))
          );
        const useful =
          name === "Magician of Faith"
            ? this.query(p, L.GRAVE).some((c) => stat(c).type & 2)
            : name === "Mask of Darkness"
              ? this.query(p, L.GRAVE).some((c) => stat(c).type & 4)
              : ["Man-Eater Bug", "Penguin Soldier"].includes(name)
                ? enemy.length > 0
                : name === "Morphing Jar"
                  ? this.query(p, L.HAND).length < 3 &&
                    this.query(p, L.DECK).length > 5
                  : false;
        const extra = smart.flipUseful(name, field);
        /* flag Dec 7 (8a54752b6a): a Set monster of ours is judged by the ATK it has face-up: a Slifer the Sky Dragon turned face-down by Book of Moon read 0 ATK and was never Flip Summoned with 4 cards in hand. */ const upAtk =
          field && !visible(field)
            ? Math.max(
                atk(field),
                smart.projectedAttack(
                  { ...field, location: L.GRAVE },
                  { equips: false },
                ),
              )
            : atk(field);
        return (
          field &&
          !(field.position & 1) &&
          (extra === true || smart.saferPosition(field) !== false) &&
          extra !== false &&
          (useful ||
            extra === true ||
            (m.to_bp &&
              !smart.attackBlocked(field, p) &&
              (upAtk > threat ||
                smart.clearedLane(field) ||
                smart.attackOpportunity(field))))
        );
      });
      if (flip >= 0) return idle(I.SELECT_POS_CHANGE, flip);
      // A monster whose direct attack wins the Duel this turn (Jinzo #7 with the opponent at 400 LP) is Normal Summoned first
      // (云洛, Discord 2026-11-26: it was Set).
      {
        const win = (m.summons || []).findIndex((c) =>
          smart.directLethalSummon(c),
        );
        if (win >= 0) return idle(I.SELECT_SUMMON, win);
      }
      // Compare all legal defenders before choosing an individually safer ATK summon.
      // A different monster in DEF may be the only line that survives piercing.
      if (
        this.cpuReviewRules?.survivalGuard !== false &&
        enemy
          .filter((c) => visible(c) && c.position & 1)
          .reduce((n, c) => n + atk(c), 0) >= this.lp[p]
      ) {
        const attacks = m.summons.filter(
          (c) =>
            !smart.preferSet(c) && smart.summonScore(c) >= 0 && worthwhile(c),
        );
        const safe = m.monster_sets
          .map((c, index) => ({
            c,
            index,
            damage: smart.incomingDamage(c, false),
          }))
          .filter(
            (x) =>
              !exodiaPieces.has(x.c.code) &&
              worthwhile(x.c, true) &&
              x.damage < this.lp[p],
          )
          .sort((a, b) => a.damage - b.damage);
        if (
          safe.length &&
          attacks.length &&
          attacks.every(
            (c) =>
              smart.incomingDamage(c, true) >= this.lp[p] &&
              !(
                m.to_bp &&
                !enemy.length &&
                !smart.attackBlocked(c, p, true) &&
                smart.battleDamage(smart.projectedAttack(c)) >= this.lp[1 - p]
              ),
          )
        )
          return idle(I.SELECT_MONSTER_SET, safe[0].index);
      }
      // A Flip monster is summoned face-up only when that is safer, or when a card rule says to (preferSet false, e.g. Slate Warrior).
      // A summon chosen only because Attack Position loses less LP to piercing waits for a Set Flip removal that answers the
      // attacker: White Magical Hat (1000) went up against a piercing 1800 Tiger Axe beside a Man-Eater Bug (behaviour flag 2026-11-20).
      const flipAnswer =
        enemy.some((c) => visible(c)) &&
        m.monster_sets.some(
          (c) =>
            !exodiaPieces.has(c.code) &&
            stat(c).type & TYPE_FLIP &&
            [
              "Man-Eater Bug",
              "Hane-Hane",
              "Penguin Soldier",
              "Old Vindictive Magician",
              "Gravekeeper's Guard",
            ].includes(this.name(c.code)) &&
            smart.effectsEnabled(p) &&
            smart.incomingDamage(c, false) < this.lp[p],
        );
      const summon = ranked(m.summons)
        .filter(
          (x) =>
            (!(stat(x.c).type & TYPE_FLIP) ||
              smart.saferPosition(x.c) === true ||
              !smart.preferSet(x.c)) &&
            !smart.preferSet(x.c) &&
            smart.summonScore(x.c) >= 0,
        )
        .sort(
          (a, b) =>
            smart.summonScore(b.c) - smart.summonScore(a.c) ||
            atk(b.c) - atk(a.c),
        )
        .find(
          (x) =>
            (usefulAttacker(x.c) ||
              smart.summonUtility(x.c) ||
              smart.lockedWall?.(x.c) /* flag Dec 20b (780a1f8c) */ ||
              (smart.saferPosition(x.c) === true && !flipAnswer)) &&
            worthwhile(x.c),
        );
      // True when the summoned monster alone attacks for lethal this turn (no monsters or battle protection on their
      // side).
      const summonIsLethal = (x) =>
        !!x &&
        m.to_bp &&
        !smart.openingTurn &&
        !enemy.length &&
        !this.battleProtected?.[1 - p] &&
        !smart.attackBlocked(x.c, p, true) &&
        smart.attackAllowed(x.c, true) &&
        smart.battleDamage(smart.projectedAttack(x.c)) >= this.lp[1 - p];
      if (
        summon &&
        (!firstMove ||
          smart.projectedAttack(summon.c) > 1500 ||
          smart.summonUtility(summon.c) ||
          summonIsLethal(summon))
      )
        return idle(I.SELECT_SUMMON, summon.i);

      const holdHand = smart.holdHandForBattle();
      // Disturbed Sleep flips Set monsters face-up Attack Position at the End Phase: Set the one with the better ATK.
      const setStat = (c) =>
        smart.sleepFlips ? smart.projectedAttack(c) : smart.projectedDefense(c);
      if (
        !holdHand &&
        m.monster_sets.some(
          (c) =>
            !exodiaPieces.has(c.code) &&
            smart.saferPosition(c) !== true &&
            worthwhile(c, true),
        )
      ) {
        const index = m.monster_sets
          .map((c, i) => ({ c, i }))
          .filter(
            (x) =>
              !exodiaPieces.has(x.c.code) &&
              smart.saferPosition(x.c) !== true &&
              worthwhile(x.c, true),
          )
          .sort(
            (a, b) =>
              (smart.preferSet(b.c) ? 1 : 0) - (smart.preferSet(a.c) ? 1 : 0) ||
              setStat(b.c) +
                (stat(b.c).type & TYPE_FLIP ? 600 : 0) -
                (setStat(a.c) + (stat(a.c).type & TYPE_FLIP ? 600 : 0)),
          )[0].i;
        const candidate = m.monster_sets[index];
        if (
          this.cpuReviewRules?.reflectBounder !== false &&
          this.name(candidate.code) === "Reflect Bounder" &&
          smart.effectsEnabled(p) &&
          !smart.attackBlocked(candidate, p, true) &&
          smart.incomingDamage(candidate, true) < this.lp[p]
        ) {
          const summonIndex = m.summons.findIndex(
            (c) =>
              c.code === candidate.code && c.sequence === candidate.sequence,
          );
          if (summonIndex >= 0) return idle(I.SELECT_SUMMON, summonIndex);
        }
        return idle(I.SELECT_MONSTER_SET, index);
      }
      // Exodia Necross: nothing else to Set, so a piece is Set as a blocker; destroyed, it lands in the Graveyard (2026-11-23).
      const pieceSet = holdHand ? -1 : smart.necrossPieceSet(m.monster_sets);
      if (pieceSet >= 0) return idle(I.SELECT_MONSTER_SET, pieceSet);
      // Light of Intervention (or Shield Breaker) leaves no Set: a weak Attack Position blocker still beats an empty field
      // when it cuts the damage coming next turn (flag e7aef02f91, 2026-11-08: nothing summoned for 7 turns).
      if (!m.monster_sets.length && m.summons.length && enemy.length) {
        const base = smart.incomingDamage(null, true);
        const blocker = m.summons
          .map((c, i) => ({ c, i, damage: smart.incomingDamage(c, true) }))
          .filter(
            (x) =>
              (this.cards.get(x.c.code)?.level || 0) <= 4 &&
              !exodiaPieces.has(x.c.code) &&
              !this.keptInHand(x.c, p) &&
              !this.destroyedOnNormalSummon(x.c) &&
              smart.summonScore(x.c) >= 0 &&
              x.damage < base,
          )
          .sort(
            (a, b) =>
              a.damage - b.damage ||
              smart.projectedAttack(b.c) - smart.projectedAttack(a.c),
          )[0];
        if (blocker) return idle(I.SELECT_SUMMON, blocker.i);
      }
      // Keep one main back-row slot free for spells from hand; the Field Zone is separate.
      const backrowCount = this.query(p, L.SZONE).filter(
        (c, i) => c && (c.sequence ?? i) < 5,
      ).length;
      // Spell Sanctuary (shadow relic, 2026-11-19): no Spell can be activated from the hand, so every Spell is Set to be used
      // from the next turn on, and no slot is kept free for one. A Field Spell goes to the Field Zone, whatever the back row.
      // The slot is only kept while the hand holds a Spell that needs it (flag d94caeeb, 2026-11-26: a returned Negate Attack
      // was never Set again with only Traps in hand). Field Spells use the Field Zone, so they don't count. In Tag the back
      // row is shared and the partner's hand is unseen, so the slot stays kept there.
      const handSpell =
        (this.activeSeats && !this.pvp) ||
        this.query(p, L.HAND).some(
          (x) => x && stat(x).type & 2 && !(stat(x).type & TYPE_FIELD),
        );
      // Soul deck review, 2026-12-08 (Xaddgx): our Set Morphing Jar discards our whole hand when it flips, so every
      // Spell still in hand is Set too (the Spells it threw away were the ones never Set), with no slot kept free.
      const jarSet =
        !this.pvp &&
        this.query(p, L.MZONE).some(
          (x) => x && !visible(x) && this.name(x.code) === "Morphing Jar",
        );
      // flag Dec 13 (d8139945, watched duel): a face-up Anti-Spell Fragrance (either side) works the same way: Spells must be
      // Set first and can be activated from the next turn on. The CPU kept its Spells in hand for 20 turns and discarded them.
      const fragrance = [p, 1 - p].some((s) =>
        this.query(s, L.SZONE).some(
          (x) =>
            x &&
            visible(x) &&
            !x.is_disabled &&
            this.name(x.code) === "Anti-Spell Fragrance",
        ),
      );
      const sanctuary =
          fragrance ||
          (this.aiModifiers?.activeRelics?.[p] || []).includes(
            "cursed_spell_sanctuary",
          ),
        backrowFree =
          backrowCount <
          (this.aiModifiers?.spellTrapZones ?? 5) -
            (sanctuary ||
            jarSet ||
            !handSpell ||
            ((this.phase === 0x100 || !m.to_bp) &&
              this.query(p, L.HAND).filter(Boolean).length >
                6) /* review Dec 22 (fea8ae7a, 5349fc57): no slot is kept for a Spell when the End Phase would discard a card anyway */
              ? 0
              : 1);
      const setCandidates = m.spell_sets
        .map((c, index) => ({ c, index }))
        .filter(
          (x) =>
            smart.setAllowed(x.c) &&
            (stat(x.c).type & 4 ||
              stat(x.c).type & 0x10000 ||
              ((sanctuary || (jarSet && !(stat(x.c).type & TYPE_FIELD))) &&
                stat(x.c).type & 2)) &&
            (backrowFree ||
              (sanctuary &&
                stat(x.c).type & TYPE_FIELD &&
                !this.query(p, L.SZONE)[5])),
        )
        .sort((a, b) => smart.setScore(b.c) - smart.setScore(a.c));
      const set = !holdHand ? (setCandidates[0]?.index ?? -1) : -1;
      if (set >= 0) return idle(I.SELECT_SPELL_SET, set);
      // Never switch an attacker to Defense when the board already has lethal through the blockers.
      const boardLethal =
        m.to_bp &&
        !this.battleProtected?.[1 - p] &&
        !theyPickTargets &&
        smart.planDamage() >= this.lp[1 - p];
      const attackPlan =
        m.to_bp && !theyPickTargets
          ? smart.battleLine(smart.readyAttackers())
          : null;
      // Stronger enemy monsters that our other ready attackers destroy first (one each) are no reason to defend: the
      // monster attacks after them (flag 6baa89ce, 2026-11-23: Mechanicalchaser went to Defense although Fusilier Dragon
      // cleared the only stronger monster, losing 1850 direct damage).
      const clearedFirst = (monster) => {
        if (!m.to_bp || smart.attackBlocked(monster, p)) return false;
        const threats = enemy.filter(
          (x) => x.position & 1 && atk(x) > atk(monster),
        );
        const helpers = this.query(p, L.MZONE)
          .filter(
            (h) =>
              h &&
              h !== monster &&
              visible(h) &&
              h.position & 1 &&
              !(h.attack_count > 0) &&
              !smart.attackBlocked(h, p),
          )
          .map(atk)
          .sort((a, b) => b - a);
        return (
          threats.length > 0 &&
          threats.length <= helpers.length &&
          threats
            .map(strength)
            .sort((a, b) => b - a)
            .every((s, i) => helpers[i] > s)
        );
      };
      // Defense saves nothing when every visible attacker that beats its ATK also beats its DEF and pierces: it only adds
      // the piercing damage (flag e287cd5e: Nin-Ken Dog 1800/1000 went to Defense before a piercing 2300 Luster Dragon).
      const piercedAnyway = (monster) => {
        const beats = enemy.filter(
          (x) => visible(x) && x.position & 1 && atk(x) > atk(monster),
        );
        return (
          beats.length > 0 &&
          beats.every(
            (x) => atk(x) > def(monster) && smart.pierce(x, 1 - p, true),
          )
        );
      };
      const defend =
        boardLethal || attackPlan
          ? -1
          : m.pos_changes.findIndex((c) => {
              const monster = this.query(p, L.MZONE)[c.sequence];
              return (
                monster &&
                monster.position & 1 &&
                smart.saferPosition(monster) !== true &&
                !clearedFirst(monster) &&
                /* Discord Dec 24b (Bullfluent): it cannot be attacked (The Legendary Fisherman under A Legendary Ocean), so Defense guards nothing. */ !smart.attackLocked(
                  {
                    controller: p,
                    location: L.MZONE,
                    ...monster,
                    sequence: c.sequence,
                  },
                  true,
                ) &&
                !piercedAnyway(monster) &&
                /* Guarded by our back row (Paul McGregor deck review, 2026-11-28). */ !smart.guardedRaider(
                  {
                    controller: p,
                    location: L.MZONE,
                    ...monster,
                    sequence: c.sequence,
                  },
                ) &&
                /* Overpowering Eye let it attack directly (Ethan Shark T1 deck review, 2026-11-29). */ !(
                  m.to_bp &&
                  !(monster.attack_count > 0) &&
                  !smart.attackBlocked(monster, p) &&
                  this.directAttackers?.has(`${p}:${c.sequence}`)
                ) &&
                /* flag/Discord Nov 30b (flag 06172016): a 0-ATK monster with DEF never wins a battle in Attack Position (Ojama Yellow took 1,500 for lethal), even before the opponent has a monster out. */ ((atk(
                  monster,
                ) <= 0 &&
                  /* review Dec 21 (77c38372): a 0/0 one too (Sheep Token): Defense loses nothing, Attack takes the full damage */ (def(
                    monster,
                  ) > 0 ||
                    enemy.length > 0 ||
                    smart.attackBlocked(monster, p)) &&
                  !/(declares an attack|this card attacks|attacks directly)/i.test(
                    desc(monster),
                  )) ||
                  (this.name(monster.code) === "Spirit Reaper" &&
                    !smart.reaperDirectReady(monster)) ||
                  (smart.attackBlocked(monster, p) &&
                    def(monster) > atk(monster)) ||
                  /* cpu-decks forum review 2026-12-14 (Aknadin deck, Prunk44): an Attack Position monster that cannot attack this turn goes to Defense when our LP are so low that a 3000-ATK attacker would end the duel through it; Asura Priest (1700) stayed in Attack under their Swords of Revealing Light at 100 LP and a summoned Obelisk the Tormentor took the last 2300. Not when every visible monster of theirs is weaker than its ATK but beats its DEF (the flag Dec 13 Goblin Attack Force rule puts that one in Attack). */ (smart.attackBlocked(
                    monster,
                    p,
                  ) &&
                    this.lp[p] + atk(monster) <= 3000 &&
                    !(() => {
                      const foes = enemy.filter(
                        (x) =>
                          visible(x) && !smart.attackBlocked(x, 1 - p, true),
                      );
                      return (
                        foes.some((x) => atk(x) > def(monster)) &&
                        foes.every((x) => atk(x) < atk(monster))
                      );
                    })()) ||
                  /* flag Dec 13 (6a11e486): a stronger monster of theirs that cannot attack (our Messenger of Peace stops 1500+ ATK) is no reason to defend; Shining Angel and Fire Princess went Defense and back to Attack every turn for 25 turns. */ enemy.some(
                    (x) =>
                      x.position & 1 &&
                      atk(x) > atk(monster) &&
                      !smart.attackBlocked(x, 1 - p, true),
                  )) &&
                (this.name(monster.code) === "Spirit Reaper"
                  ? !smart.reaperBattleReady(monster)
                  : !(
                      m.to_bp &&
                      !smart.attackBlocked(monster, p) &&
                      enemy.some((x) => atk(monster) > strength(x))
                    ))
              );
            });
      // Gaia's Bulwark / Barbarian's Rage on the player's side (user, 2026-12-10): our Attack Position monsters must attack. One
      // whose forced attack loses goes to Defense first; then we skip the Battle Phase when the forced attacks (and the Bulwark's
      // switch of one of our Defense Position monsters) cost more than our attacks win (smart.forcedBattle).
      const forced = m.to_bp && !boardLethal ? smart.forcedBattle?.() : null;
      if (forced) {
        const loser = m.pos_changes.findIndex((c) => {
          const monster = this.query(p, L.MZONE)[c.sequence];
          return (
            monster &&
            monster.position & 1 &&
            forced.losers.some((x) => x.sequence === c.sequence)
          );
        });
        if (loser >= 0) return idle(I.SELECT_POS_CHANGE, loser);
        if (
          m.to_ep &&
          forced.loss + forced.flipRisk > 0 &&
          forced.loss + forced.flipRisk >= forced.gain
        )
          return idle(I.TO_EP);
      }
      if (defend >= 0) return idle(I.SELECT_POS_CHANGE, defend);
      return idle(m.to_bp ? I.TO_BP : I.TO_EP);
    }
    // Royal Decree before the attacks when it clears the set cards in front of a lethal battle.
    // Battle Phase menu: which monster attacks (and, via expertTarget, what it should attack). The first branch lets
    // player 1 (the opponent) chain Royal Decree; the next one handles the CPU on either side, using the bounded
    // battle search (battle-planner.js) when it finds lethal.
    if (m.type === M.SELECT_BATTLECMD && p === 1) {
      const decree = (m.chains || []).findIndex(
        (c) =>
          this.name(c.code) === "Royal Decree" &&
          smart.activation(c, true) >= 100,
      );
      if (decree >= 0)
        return {
          type: R.SELECT_BATTLECMD,
          action: B.SELECT_CHAIN,
          index: decree,
        };
    }
    // Every CPU follows the bounded battle search when it finds lethal; expert opponents always follow it.
    // An attacker whose best target cannot be attacked (The Legendary Fisherman under Umi) still attacks directly when the
    // engine offers it (云洛, Discord 2026-11-26: it went to Main Phase 2 instead).
    if (m.type === M.SELECT_BATTLECMD) {
      const expert = !!this.aiModifiers?.expertOpponent,
        lethalReach =
          m.attacks.length > 1 &&
          smart.battleDamage(
            own.reduce(
              (n, c) =>
                n +
                Math.max(0, atk(c)) *
                  (smart.attacksAll(c)
                    ? Math.max(1, enemy.length)
                    : smart.swings(c)),
              0,
            ),
          ) >= this.lp[1 - p];
      if (p === 1 && (expert || lethalReach) && !theyPickTargets) {
        const plan = planBattle(this, p, L, m, smart);
        if (
          plan &&
          (expert || plan.lethal) &&
          !this.attackWasCancelled(p, m.attacks[plan.index])
        ) {
          this.expertTarget = { ...plan, turn: this.turn };
          return {
            type: R.SELECT_BATTLECMD,
            action: B.SELECT_BATTLE,
            index: plan.index,
          };
        }
      }
      if (
        (m.to_m2 || m.to_ep) &&
        this.battleProtected?.[1 - p] &&
        !enemy.some((t) => !visible(t))
      )
        return {
          type: R.SELECT_BATTLECMD,
          action: m.to_m2 ? B.TO_M2 : B.TO_EP,
          index: null,
        };
      const boosts = (m.chains || [])
        .map((c, index) => ({ index, score: smart.activation(c, true) }))
        .filter((x) => x.score !== null && x.score >= 0)
        .sort((a, b) => b.score - a.score);
      if (boosts.length)
        return {
          type: R.SELECT_BATTLECMD,
          action: B.SELECT_CHAIN,
          index: boosts[0].index,
        };
      if (!theyPickTargets) {
        const ready = m.attacks
            .map((c) => own.find((x) => x.sequence === c.sequence))
            .filter(Boolean),
          line = smart.battleLine(ready),
          index = line
            ? m.attacks.findIndex((c) => c.sequence === line.card.sequence)
            : -1;
        if (index >= 0 && !this.attackWasCancelled(p, m.attacks[index])) {
          this.expertTarget = {
            attacker: line.card.sequence,
            target: line.target.sequence,
            turn: this.turn,
          };
          return { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index };
        }
      }
      /* flag Dec 13 (0b1d5725): their lone face-up Defense Position monster is cleared by our weakest attacker that destroys it, so the strongest attacks directly: Gemini Elf (1900) took the 0 DEF White Magician Pikeru and Little D (1100) hit directly, 800 short. */ if (
        !theyPickTargets &&
        !this.battleProtected?.[1 - p] &&
        enemy.length === 1 &&
        m.attacks.length > 1 &&
        visible(enemy[0]) &&
        !(enemy[0].position & 1)
      ) {
        const t = enemy[0],
          ready = m.attacks
            .map((c, i) => ({
              c,
              i,
              a: own.find((x) => x.sequence === c.sequence),
            }))
            .filter(
              (x) =>
                x.a &&
                !((m.to_m2 || m.to_ep) && this.attackWasCancelled(p, x.c)),
            );
        const clear = ready.some((x) => smart.pierce(x.a))
          ? null
          : ready
              .filter(
                (x) =>
                  smart.attackAllowed(x.a, false) &&
                  smart.combatPower(x.a, t) > strength(t) &&
                  !smart.battleProof(t, x.a) &&
                  smart.attackScore(x.a, t, { dmg: 0 }) > -99999,
              )
              .sort(
                (a, b) => smart.combatPower(a.a, t) - smart.combatPower(b.a, t),
              )[0];
        if (
          clear &&
          ready.some(
            (x) =>
              x !== clear &&
              smart.attackAllowed(x.a, true) &&
              smart.combatPower(x.a) > smart.combatPower(clear.a, t),
          )
        )
          return {
            type: R.SELECT_BATTLECMD,
            action: B.SELECT_BATTLE,
            index: clear.i,
          };
      }
      let best = null;
      const oppDeck = this.query(1 - p, L.DECK).length;
      for (let i = 0; i < m.attacks.length; i++) {
        const option = m.attacks[i];
        if ((m.to_m2 || m.to_ep) && this.attackWasCancelled(p, option))
          continue;
        const attacker =
            own.find((x) => x.sequence === option.sequence) ||
            this.query(p, L.MZONE)[option.sequence],
          power = smart.combatPower(attacker || option),
          attackingCard = attacker || option,
          attackerName = this.name(attackingCard.code);
        const direct =
          !this.battleProtected?.[1 - p] &&
          (option.can_direct || !enemy.length);
        if (!smart.attackAllowed(attackingCard, direct)) continue;
        /* flag/Discord Nov 30b (flag 06172016): a 0-ATK monster's direct attack deals nothing and only uses up its position change (Ojama Yellow stayed in Attack Position and took 1,500 for lethal); skip it unless the card does something when it attacks. */ if (
          direct &&
          power <= 0 &&
          !/(declares an attack|this card attacks|attacks directly|when this card is attacking)/i.test(
            desc(attackingCard),
          )
        )
          continue;
        const noPoke =
          attackerName === "Goblin Attack Force" ||
          attackerName === "Panther Warrior";
        const _hd = (x) =>
          smart.halfDamage?.(attackingCard) ? Math.floor(x / 2) : x;
        /* flag Dec 15 (8a4d3e21): halved battle damage counts halved */ let score =
          direct
            ? _hd(smart.battleDamage(power)) +
              (_hd(smart.battleDamage(power)) >= this.lp[1 - p]
                ? LETHAL_BONUS
                : 0)
            : -Infinity;
        let bestTarget = null,
          bestDamage = 0,
          cands = [];
        if (direct) bestDamage = _hd(smart.battleDamage(power));
        for (const target of enemy) {
          if (this.battleProtected?.[1 - p] && visible(target)) continue;
          const targetStrength = strength(target);
          if (!(power > targetStrength)) continue;
          const atkPos = visible(target) && target.position & 1;
          const over = atkPos ? power - targetStrength : 0;
          const targetDefense = visible(target)
            ? (target.defense ?? this.data[target.code]?.defense ?? 0)
            : targetStrength;
          const dmg = smart.battleDamage(
            atkPos
              ? over
              : !atkPos && smart.pierce(attackingCard)
                ? Math.max(0, power - targetDefense)
                : 0,
          );
          if (dmg <= 0 && noPoke) continue;
          const cand =
            2000 +
            targetStrength +
            over +
            (visible(target) && dmg > 0 && dmg >= this.lp[1 - p]
              ? LETHAL_BONUS
              : 0);
          cands.push({ cand, t: target, dmg });
          if (cand > score) {
            score = cand;
            bestTarget = target;
            bestDamage = dmg;
          }
        }
        if (theyPickTargets && !direct) {
          const open = enemy.filter(
            (t) => !(this.battleProtected?.[1 - p] && visible(t)),
          );
          if (
            cands.length < open.length ||
            cands.some(
              (x) =>
                smart.attackScore(attackingCard, x.t, {
                  dmg: x.dmg,
                  deckOut: oppDeck <= 2,
                }) <= ATTACK_VETO,
            )
          )
            continue;
          const worst = cands.reduce((w, x) => (x.cand < w.cand ? x : w));
          score = worst.cand;
          bestTarget = worst.t;
          bestDamage = worst.dmg;
        }
        let fallback = false;
        if (
          score === -Infinity &&
          (attackerName === "Goblin Attack Force" ||
            attackerName === "Panther Warrior")
        ) {
          for (const target of enemy) {
            if (this.battleProtected?.[1 - p] && visible(target)) continue;
            const targetStrength = strength(target);
            if (power > targetStrength) {
              const cand = 2000 + targetStrength;
              if (cand > score) {
                score = cand;
                bestTarget = target;
                bestDamage = 0;
                fallback = true;
              }
            }
          }
        }
        if (score > -Infinity) {
          let adjustment = smart.attackScore(attackingCard, bestTarget, {
            dmg: bestDamage,
            deckOut: oppDeck <= 2,
          });
          if (adjustment <= ATTACK_VETO) {
            cands.sort((a, b) => b.cand - a.cand);
            let fixed = false;
            for (const candidate of cands) {
              if (candidate.t === bestTarget) continue;
              const candidateAdjustment = smart.attackScore(
                attackingCard,
                candidate.t,
                {
                  dmg: candidate.dmg,
                  deckOut: oppDeck <= 2,
                },
              );
              if (candidateAdjustment <= ATTACK_VETO) continue;
              bestTarget = candidate.t;
              bestDamage = candidate.dmg;
              score = candidate.cand;
              adjustment = candidateAdjustment;
              fixed = true;
              break;
            }
            if (!fixed) {
              if (!direct) continue;
              bestTarget = null;
              bestDamage = _hd(smart.battleDamage(power));
              score =
                bestDamage + (bestDamage >= this.lp[1 - p] ? LETHAL_BONUS : 0);
              adjustment = smart.attackScore(attackingCard, null, {
                dmg: bestDamage,
                deckOut: oppDeck <= 2,
              });
              if (adjustment <= ATTACK_VETO) continue;
            }
          }
          score += adjustment;
          const attackPower = power,
            bestPower = best ? best.power : 0;
          /* flag Dec 15 (8a4d3e21): at equal scores an attacker whose battle damage is halved (Shadowknight Archfiend, Susa Soldier) clears the way and the full-damage ones go direct afterwards. */ const _half =
            !direct && !!smart.halfDamage?.(attackingCard);
          if (
            !best ||
            score > best.score ||
            (score === best.score &&
              (_half !== !!best.half
                ? _half
                : attackPower >= 1400
                  ? bestPower < 1400 || attackPower < bestPower
                  : bestPower < 1400 && attackPower > bestPower))
          )
            best = { score, i, power: attackPower, half: _half };
        }
      }
      // Only trade after exhausting every existing winning/direct attack option.
      // Discord Dec 20 (Matticus Finch 3rd, #cpu-improvement: "if the attacking monster is the only monster left on their side
      // of the field, they cannot sacrifice their last monster for an equal trade"): not while they keep another monster,
      // which would then attack an empty field. A Battle Ox traded itself for a Battle Ox beside Summoned Skull.
      if (!best && !theyPickTargets) {
        for (let i = 0; i < m.attacks.length; i++) {
          const option = m.attacks[i];
          if ((m.to_m2 || m.to_ep) && this.attackWasCancelled(p, option))
            continue;
          const attacker =
              own.find((x) => x.sequence === option.sequence) || option,
            power = atk(attacker);
          if (!smart.attackAllowed(attacker, false)) continue;
          if (
            enemy.length > 1 &&
            own.every((x) => x.sequence === attacker.sequence)
          )
            continue;
          if (
            enemy.some((t) => tradeTarget(power, t, attacker)) &&
            (!best || power > best.power)
          )
            best = { i, power };
        }
      }
      // flag Dec 7 (02dc080dda, 13dbdf01f3): a probe into an unseen Set monster (smart.probeAttack decides from public facts
      // only: our attacker's ATK and our LP, never a DEF figure for the hidden card), with the strongest such attacker.
      if (!best && !theyPickTargets) {
        for (let i = 0; i < m.attacks.length; i++) {
          const option = m.attacks[i];
          if ((m.to_m2 || m.to_ep) && this.attackWasCancelled(p, option))
            continue;
          const attacker =
              own.find((x) => x.sequence === option.sequence) || option,
            power = atk(attacker);
          if (
            enemy.some((t) => smart.probeAttack(attacker, t)) &&
            (!best || power > best.power)
          )
            best = { i, power };
        }
      }
      if (!best && !theyPickTargets && !this.battleProtected?.[1 - p]) {
        for (let i = 0; i < m.attacks.length; i++) {
          const option = m.attacks[i];
          if ((m.to_m2 || m.to_ep) && this.attackWasCancelled(p, option))
            continue;
          const attacker =
            own.find((x) => x.sequence === option.sequence) || option;
          if (!smart.attackAllowed(attacker, false)) continue;
          const suicideValue = smart.suicideScore(attacker);
          if (suicideValue > 0 && (!best || suicideValue > best.score))
            best = { score: suicideValue, i, power: 0 };
        }
      }
      // The core may withhold both phase-advance actions when an effect mandates
      // an attack. Preserve that rule, but never force an attack when the player
      // can legally move to Main Phase 2 or the End Phase.
      // flag Dec 9 (6aa32c3f6a): Berserk Gorilla must attack and its only target was Amazoness Swords Woman. Every attack backfired,
      // so none was picked and the CPU answered "End Phase", which the core refuses: the duel sat still ("no move for 10
      // seconds"); before that Exiled Force (1000) was sent into the 1500 Swords Woman as the "safe" attack. An attack is the
      // only legal answer: one that wins its battle cleanly first (strongest), then one that destroys a monster whose battle
      // damage comes back to us but leaves us alive, then the rest (weakest first: the least damage).
      if (!best && !m.to_m2 && !m.to_ep && m.attacks.length) {
        // 3: wins its battle without backfiring; 2: destroys a monster and the damage back leaves us alive; 1: the
        // rest.
        const rank = (entry) => {
          const beaten = enemy.filter((t) => entry.power > strength(t));
          if (beaten.some((t) => !smart.attackBackfires(entry.a, t))) return 3;
          if (
            beaten.some(
              (t) => smart.battleDamage(entry.power - strength(t)) < this.lp[p],
            )
          )
            return 2;
          return 1;
        };
        const forced = m.attacks
          .map((option, i) => {
            const attacker =
              own.find((x) => x.sequence === option.sequence) || option;
            return { i, a: attacker, power: atk(attacker) };
          })
          .map((x) => ({ ...x, rank: rank(x) }))
          .sort(
            (a, b) =>
              b.rank - a.rank ||
              (a.rank === 3 ? b.power - a.power : a.power - b.power),
          );
        best = forced[0] || null;
      }
      return best
        ? { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: best.i }
        : {
            type: R.SELECT_BATTLECMD,
            action: m.to_m2 ? B.TO_M2 : B.TO_EP,
            index: null,
          };
    }
    // Choose cards whose values add up to a target (for example Ritual material): the cheapest valid set.
    if (m.type === M.SELECT_SUM) {
      // Keep engine legality checks, but try expendable materials before valuable bodies.
      // Zorc deck review, 2026-11-30 (Araw): a Ritual Spell never pays a copy of the Ritual Monster it summons that we own on the
      // field (a Zorc paid for a Zorc, sim 3 of 50; smart ritualMaterialReady does not cast it then). For Dark Master - Zorc,
      // The Masked Beast in hand with no Curse of the Masked Beast in hand is dead weight and the material of choice.
      const ritualSubject =
        (this.data[this.materialSubject]?.type & TYPE_RITUAL_MONSTER) ===
          TYPE_RITUAL_MONSTER &&
        (this.data[this.effect?.code]?.type & TYPE_RITUAL_SPELL) ===
          TYPE_RITUAL_SPELL
          ? this.name(this.materialSubject)
          : null;
      const maskedFodder = (c) =>
        ritualSubject === "Dark Master - Zorc" &&
        c.location === L.HAND &&
        this.name(c.code) === "The Masked Beast" &&
        !this.query(p, L.HAND).some(
          (x) => x && this.name(x.code) === "Curse of the Masked Beast",
        );
      // The Chef deck review, 2026-11-30b: Ritual material is priced by smart.ritualMaterialCost (spare Ritual Monster copies, Marshmallon).
      const cost = (c) =>
          maskedFodder(c)
            ? -1
            : ritualSubject
              ? smart.ritualMaterialCost(c, ritualSubject)
              : smart.expendable(c) + smart.attackReadyValue(c),
        order = m.selects
          .map((c, i) => ({ c, i }))
          .sort((a, b) => cost(live(a.c) || a.c) - cost(live(b.c) || b.c));
      const sorted = { ...m, selects: order.map((x) => x.c) },
        keep = (c) =>
          c.controller === p &&
          c.location === L.MZONE &&
          (this.name(c.code) === "Relinquished" ||
            (ritualSubject &&
              this.name(c.code) === ritualSubject &&
              (live(c)?.owner ?? p) === p));
      // The first legal set in that order is not the cheapest one: Revival of Dokurorider paid Pyramid Turtle and Dark
      // Assailant (2400) from the hand while a spare Dokurorider (1900) covered the 6 Levels alone, and no monster was left
      // to summon (Ethan Shark T1 deck review, 2026-11-29). With few candidates, take the legal set of lowest total cost
      // (fewer cards on a tie); larger prompts keep the ordered search.
      let best = null;
      if (order.length <= 12) {
        const price = order.map((x) => cost(live(x.c) || x.c));
        for (let mask = 1; mask < 1 << order.length; mask++) {
          const picked = [];
          let total = 0;
          for (let i = 0; i < order.length; i++)
            if (mask & (1 << i)) {
              picked.push(i);
              total += price[i];
            }
          if (
            picked.some((i) => keep(order[i].c)) ||
            !this.sumValid(sorted, picked)
          )
            continue;
          if (
            !best ||
            total < best.total ||
            (total === best.total && picked.length < best.idx.length)
          )
            best = { idx: picked, total };
        }
      }
      const indices = best?.idx || this.sumSelection(sorted, keep);
      return { type: R.SELECT_SUM, indicies: indices.map((i) => order[i].i) };
    }
    // Patrician of Darkness lets us choose which of our monsters the opponent's attack hits:
    // one that destroys the attacker, else a defender that survives, else the cheapest loss.
    if (
      m.type === M.SELECT_CARD &&
      this.selectionHint === 549 &&
      this.attacker &&
      this.attacker.player !== p &&
      m.selects.length &&
      m.selects.every((c) => c.controller === p && c.location === L.MZONE)
    ) {
      const attacker =
          enemy.find((x) => x.sequence === this.attacker.sequence) ||
          this.attacker,
        power = smart.combatPower(attacker),
        pierce = smart.pierce(attacker, 1 - p);
      const outcome = (card) => {
        const defender = own.find((x) => x.sequence === card.sequence) || card;
        if (defender.position & 1)
          return atk(defender) > power
            ? 300000 + atk(defender) - power
            : atk(defender) === power
              ? 100000 - smart.expendable(defender)
              : -smart.expendable(defender) - 2 * (power - atk(defender));
        const defense = defender.defense ?? def(defender);
        return defense > power
          ? 200000 + defense - power
          : defense === power
            ? 150000
            : -smart.expendable(defender) -
              (pierce ? 2 * (power - defense) : 0);
      };
      const best = m.selects
        .map((c, i) => ({ i, score: outcome(c) }))
        .sort((x, y) => y.score - x.score)[0];
      return { type: R.SELECT_CARD, indicies: [best.i] };
    }
    // Choose cards or Tributes: scores each candidate by what the effect is doing (cost, target, benefit) and picks the best.
    if (m.type === M.SELECT_CARD || m.type === M.SELECT_TRIBUTE) {
      const targetAttack =
        this.selectionHint === 549 &&
        this.attacker?.player === p &&
        m.selects.every((c) => c.controller !== p && c.location === L.MZONE);
      const candidates = m.selects.map((c, i) => ({ c, i, score: 0 }));
      // hidden info Dec 1: their Set monster the CPU has never seen face-up (its real card is not public).
      const unseenFoe = (card) =>
        !!card &&
        card.controller !== p &&
        card.location === L.MZONE &&
        !visible(card) &&
        !this.knownFieldCard(p, card);
      const effectName = this.name(this.effect?.code);
      const selectLocations = m.selects.map((card) => card.location);
      const targetInfo = {
        text: text,
        min: m.min,
        cands: m.selects,
        allGrave:
          selectLocations.length > 0 &&
          selectLocations.every((location) => location === L.GRAVE),
        maha:
          benefit &&
          m.selects.some(
            (card) => card.controller === p && card.location === L.MZONE,
          ),
      };
      for (const candidate of candidates) {
        const card = candidate.c,
          field =
            card.location === L.MZONE
              ? this.query(card.controller, L.MZONE)[card.sequence]
              : null;
        // This outranks card-specific target heuristics and works without effect text
        // (e.g. hand-size discard), for discard and send-to-GY selections alike.
        // An Exodia Necross deck discards its pieces first instead (smart_policy handLoss; Gozaburo deck, 2026-11-23).
        if (
          card.controller === p &&
          card.location === L.HAND &&
          exodiaPieces.has(card.code) &&
          !smart.necrossPlan &&
          // Dec 24 (4d1c9246): a second copy of a piece can go.
          !smart.sparePiece?.(card)
        ) {
          candidate.score = -Infinity;
          continue;
        }
        if (
          effectName === "Good Goblin Housekeeping" &&
          card.controller === p &&
          card.location === L.HAND
        ) {
          candidate.score = -smart.handLoss(card);
          continue;
        }

        // A safe, visible lethal attack outranks removal and a previously planned target.
        if (
          targetAttack &&
          field &&
          visible(field) &&
          !this.battleProtected?.[1 - p]
        ) {
          const attacker =
              this.query(p, L.MZONE)[this.attacker.sequence] || this.attacker,
            power = smart.combatPower(attacker, field);
          const opposing =
            field.position & 1
              ? smart.combatPower(field, attacker)
              : strength(field);
          const damage = smart.battleDamage(
            field.position & 1 || smart.pierce(attacker)
              ? Math.max(0, power - opposing)
              : 0,
          );
          if (
            damage > 0 &&
            damage >= this.lp[1 - p] &&
            smart.attackAllowed(attacker, false) &&
            smart.attackScore(attacker, field, { dmg: damage }) > ATTACK_VETO
          ) {
            candidate.score = LETHAL_BONUS + damage;
            continue;
          }
        }
        if (
          targetAttack &&
          field &&
          smart.attackBackfires(
            this.query(p, L.MZONE)[this.attacker.sequence] || this.attacker,
            field,
          ) &&
          !smart.backfireFinishes(
            this.query(p, L.MZONE)[this.attacker.sequence] || this.attacker,
            field,
          )
        ) {
          candidate.score = -Infinity;
          continue;
        } // flag Dec 9 (78b20bfd2a): unless it opens lethal
        if (
          targetAttack &&
          field &&
          this.expertTarget?.turn === this.turn &&
          this.expertTarget.attacker === this.attacker?.sequence &&
          this.expertTarget.target === card.sequence
        ) {
          candidate.score = 10000000;
          continue;
        }
        if (
          targetAttack &&
          field &&
          visible(field) &&
          this.battleProtected?.[1 - p]
        ) {
          candidate.score = -Infinity;
          continue;
        }
        if (
          targetAttack &&
          field &&
          tradeTarget(
            this.attacker.attack,
            field,
            this.query(p, L.MZONE)[this.attacker.sequence] || this.attacker,
          )
        ) {
          candidate.score = 5000 + Math.min(4000, this.attacker.attack);
          continue;
        }
        if (
          targetAttack &&
          field &&
          smart.probeAttack(
            this.query(p, L.MZONE)[this.attacker.sequence] || this.attacker,
            field,
          )
        ) {
          candidate.score = 500;
          continue;
        } // flag Dec 7 (02dc080dda): probe attack
        if (targetAttack && field) {
          const attacker =
              this.query(p, L.MZONE)[this.attacker.sequence] || this.attacker,
            power = smart.combatPower(attacker, field),
            opposing = strength(field),
            damage = smart.battleDamage(
              field.position & 1
                ? Math.max(0, power - opposing)
                : smart.pierce(attacker)
                  ? Math.max(0, power - opposing)
                  : 0,
            );
          const adjustment = smart.attackScore(attacker, field, {
            dmg: damage,
          });
          if (
            adjustment <= ATTACK_VETO ||
            (power < opposing && smart.suicideScore(attacker, field) <= 0)
          ) {
            candidate.score = -Infinity;
            continue;
          }
          // review Dec 23b (40beb59f): a Set monster it has seen counts by its printed stats, like a face-up one (Susa Soldier
          // hit Kycoo, 1800, over the known Set Summoned Skull, 2500/1200).
          const seen = !visible(field) && this.knownFieldCard(p, field),
            fAtk = seen
              ? (this.data[seen]?.attack ?? 0)
              : (field.attack ?? this.data[field.code]?.attack ?? 0),
            fDef = seen
              ? (this.data[seen]?.defense ?? 0)
              : (field.defense ?? this.data[field.code]?.defense ?? 0),
            base =
              (visible(field) || seen) &&
              !(field.position & 1) &&
              fAtk > attacker.attack &&
              fDef < attacker.attack
                ? 20000 + fAtk
                : opposing < attacker.attack
                  ? 10000 + opposing
                  : -opposing;
          candidate.score =
            base +
            adjustment +
            Math.min(9999, Math.max(0, smart.targetValue(field))) / 10000;
          /* flag Dec 13 (8b33ef8d): an equal kill takes the more valuable monster: Dark Blade hit a Sheep Token beside a Thousand-Eyes Restrict that Book of Moon had turned into a 0/0 Set card */ continue;
        }
        if (
          effectName === "Dark Coffin" &&
          card.controller === p &&
          card.location === L.MZONE
        ) {
          candidate.score = -smart.coffinMonsterLoss(field || card);
          continue;
        }
        if (
          this.selectionHint === 501 &&
          this.phase === 512 &&
          !/discard/.test(text) &&
          m.selects.every((x) => x.controller === p && x.location === L.HAND)
        ) {
          const value = smart.handLimitScore(card);
          if (value !== null) {
            candidate.score = value;
            continue;
          }
        }
        if (
          m.selects.every((x) => x.controller === p && x.location === L.HAND) &&
          (this.selectionHint === 501 || /discard/.test(text))
        ) {
          candidate.score = -smart.handLoss(card);
          continue;
        }
        const ruleScore = targetAttack
          ? null
          : smart.targetScore(effectName, card, targetInfo);
        if (ruleScore !== null && ruleScore !== undefined) {
          candidate.score = ruleScore;
          continue;
        }
        if (m.type === M.SELECT_TRIBUTE)
          candidate.score =
            card.controller !== p
              ? unseenFoe(field)
                ? 1000
                : smart.expendable(field || card)
              : -smart.expendable(field || card) +
                (stat(card).type & TYPE_TOKEN ? 5000 : 0) +
                smart.tributeAdj(field || card);
        // flag Dec 7 (99a2ba0d81, 4a139cc3a1): an ATK aura (Command Knight) counts beside the ATK, and a monster that must attack
        // into stronger monsters only (Berserk Gorilla) comes last.
        else if (
          [
            "Monster Reborn",
            "Premature Burial",
            "Call of the Haunted",
            "Re-Fusion",
          ].includes(this.name(this.effect?.code))
        )
          candidate.score =
            reviveBody(card) +
            (smart.auraValue?.(card) || 0) -
            (smart.forcedLoser?.(card) ? 5000 : 0) +
            (smart.fusionReviveMaterial?.(card) ? 10000 : 0) +
            (smart.revivePickBonus?.(card) ||
              0); /* flag Dec 7 (b24f411497): the Fusion Material the revive-fusion line is for */ /* flag Dec 20b (3d4ffe0a): revivePickBonus */
        else if (
          m.selects.every((x) => x.controller === p && x.location === L.HAND) &&
          /discard/.test(text)
        )
          candidate.score = -(
            smart.expendable(card) +
            (stat(card).type & 6 ? 1600 : 0) +
            (this.name(card.code) === "Raigeki" ? 5000 : 0) +
            (this.name(card.code).includes("Forbidden One") ? 100000 : 0)
          );
        else if (targetAttack) {
          const power = field ? strength(field) : 900;
          const fAtk = field
              ? (field.attack ?? this.data[field.code]?.attack ?? 0)
              : 0,
            fDef = field
              ? (field.defense ?? this.data[field.code]?.defense ?? 0)
              : 0;
          if (field && visible(field) && this.battleProtected?.[1 - p])
            candidate.score = -Infinity;
          else if (
            field &&
            visible(field) &&
            !(field.position & 1) &&
            fAtk > this.attacker.attack &&
            fDef < this.attacker.attack
          )
            candidate.score = 20000 + fAtk;
          else
            candidate.score =
              power < this.attacker.attack ? 10000 + power : -power;
        }
        // hidden info Dec 1: a Set monster of theirs that the CPU has not seen counts as 1000, not its real ATK.
        else if (benefit)
          candidate.score =
            (card.controller === p ? 10000 : -10000) +
            (unseenFoe(field) ? 1000 : atk(field || card));
        else if (
          (hostileEquip ||
            /destroy|banish|return.*hand|take control/.test(text)) &&
          [L.MZONE, L.SZONE].includes(card.location)
        )
          candidate.score =
            (card.controller !== p ? 10000 : -10000) +
            (field && visible(field) ? atk(field) : 800) +
            (card.controller !== p &&
            field &&
            visible(field) &&
            !hostileEquip &&
            !/take control/.test(text)
              ? smart.targetValue(field) / 1000 -
                (smart.battleFodder(field) ? 2000 : 0)
              : 0); // flag Dec 7 (89f178004a, 30e268f94c): ties go to the bigger threat; battle fodder last
        else
          candidate.score =
            (unseenFoe(field) ? 1000 : atk(card)) +
            (card.controller === p ? 200 : 0);
      }
      // Discord Dec 19 #45 (real birb): a monster of theirs our effect cannot touch (Normal Barrier...) goes below every one of
      // theirs it can, but stays above our own cards.
      if (m.type === M.SELECT_CARD && !targetAttack && smart.unaffectedTarget) {
        const foes = candidates.filter((x) => x.c.controller !== p),
          wasted = foes.filter((x) => smart.unaffectedTarget(effectName, x.c)),
          hit = foes.filter(
            (x) => !wasted.includes(x) && Number.isFinite(x.score),
          );
        if (wasted.length && hit.length) {
          const floor = Math.min(...hit.map((x) => x.score));
          for (const x of wasted) x.score = Math.min(x.score, floor - 1);
        }
      }
      candidates.sort(rank);
      if (
        targetAttack &&
        m.can_cancel &&
        this.attacker.canStop !== false &&
        candidates.every((x) => x.score === -Infinity)
      )
        return { type: R.SELECT_CARD, indicies: null };
      // flag Dec 11 (556a5b17): a forced attack (Barbarian's Rage, Gaia's Bulwark) where every target wins went into the 2150 ATK
      // Crass Clown, not the 1600 ATK Mystic Tomato: the cheapest loss then, a Defense Position target first (our monster lives).
      if (targetAttack && candidates.every((x) => x.score === -Infinity)) {
        const attacker =
            this.query(p, L.MZONE)[this.attacker.sequence] || this.attacker,
          power = smart.combatPower(attacker);
        for (const candidate of candidates) {
          const monster = this.query(candidate.c.controller, L.MZONE)[
            candidate.c.sequence
          ];
          if (!monster) continue;
          const opposing = strength(monster),
            attackPos = visible(monster) && monster.position & 1;
          candidate.loss =
            (attackPos && opposing > power ? 100000 : 0) +
            Math.max(0, opposing - power);
        }
        candidates.sort((a, b) => (a.loss ?? Infinity) - (b.loss ?? Infinity));
      }
      // Face-down monsters it cannot tell apart (Magical Hats; user, 2026-11-23, after idkjustputagoodname on Discord): when the
      // chosen attack target is a face-down card the CPU has not seen, it attacks a random one of the face-down cards that
      // look the same to it (same public DEF guess), so the decoys' real stats never steer it. Seeded like its other guesses.
      // The count is per seat and starts at 0 each duel (2026-11-29): shared and never reset, the guess depended on the other
      // seat's guesses and earlier duels, so the EDOPro adapter (one seat, fresh each duel) attacked the other face-down twin.
      if (
        targetAttack &&
        candidates.length > 1 &&
        candidates[0].score !== -Infinity
      ) {
        // The field card behind `candidate` when it is a face-down monster this seat has not seen, else null.
        const unseen = (candidate) => {
          const monster = this.query(candidate.c.controller, L.MZONE)[
            candidate.c.sequence
          ];
          return monster &&
            !visible(monster) &&
            !this.knownFieldCard(p, monster)
            ? monster
            : null;
        };
        const top = unseen(candidates[0]);
        if (top) {
          const look = smart.hiddenDefense(top),
            twins = candidates.filter((candidate) => {
              const monster = unseen(candidate);
              return monster && smart.hiddenDefense(monster) === look;
            });
          if (twins.length > 1) {
            const hash =
                (this.reasoningSeed ^
                  Math.imul(this.turn, HASH_GOLDEN) ^
                  Math.imul(
                    ((this.hiddenAttackGuesses ||= [0, 0])[p] =
                      (this.hiddenAttackGuesses[p] || 0) + 1),
                    HASH_PRIME_2,
                  )) >>>
                0,
              pick = twins[hash % twins.length];
            pick.score = candidates[0].score;
            candidates.splice(candidates.indexOf(pick), 1);
            candidates.unshift(pick);
          }
        }
      }
      let pickedCount = 0,
        indicies = [];
      const held = new Set(
        this.query(p, L.HAND)
          .filter(Boolean)
          .map((c) => c.code),
      );
      const recoverPieces =
        effectName === "Backup Soldier"
          ? new Set(
              m.selects
                .filter(
                  (c) =>
                    c.controller === p &&
                    c.location === L.GRAVE &&
                    exodiaPieces.has(c.code) &&
                    !held.has(c.code),
                )
                .map((c) => c.code),
            ).size
          : 0;
      const need =
        effectName === "The Cheerful Coffin"
          ? Math.max(
              m.min,
              Math.min(m.max, candidates.filter((x) => x.score > 600).length),
            )
          : effectName === "Penguin Soldier"
            ? Math.max(
                m.min,
                Math.min(
                  m.max,
                  candidates.filter(
                    (x) =>
                      x.c.controller !== p &&
                      x.c.location === L.MZONE &&
                      x.score > 0,
                  ).length,
                ),
              )
            : recoverPieces
              ? Math.max(m.min, Math.min(m.max, recoverPieces))
              : effectName === "Soul Charge" &&
                  m.selects.every(
                    (c) => c.controller === p && c.location === L.GRAVE,
                  )
                ? Math.max(
                    m.min,
                    Math.min(
                      m.max,
                      5 - own.length,
                      Math.max(0, Math.floor((this.lp[p] - 2000) / 1000)),
                      candidates.filter((x) => x.score >= 1000)
                        .length /* 1000 LP each: not for a 500 ATK King of the Swamp (Soul deck review, 2026-12-08) */,
                    ),
                  )
                : effectName === "Megarock Dragon"
                  ? preferredSelectionCount(
                      m.min,
                      m.max,
                      candidates.map((x) => x.score),
                      true,
                    )
                  : m.type === M.SELECT_CARD && m.max > m.min
                    ? preferredSelectionCount(
                        m.min,
                        m.max,
                        candidates.map((x) => x.score),
                      )
                    : m.min;
      if (m.type === M.SELECT_TRIBUTE) {
        const selected = tributeSelection(candidates, need);
        if (selected) return { type: R.SELECT_TRIBUTE, indicies: selected };
      }
      for (const candidate of candidates) {
        if (pickedCount >= need) break;
        if (candidate.score === -Infinity && pickedCount >= m.min) continue;
        indicies.push(candidate.i);
        pickedCount +=
          m.type === M.SELECT_TRIBUTE ? candidate.c.release_param || 1 : 1;
      }
      return {
        type: m.type === M.SELECT_TRIBUTE ? R.SELECT_TRIBUTE : R.SELECT_CARD,
        indicies,
      };
    }
    // Chain window: which of our effects to activate (or none); effects that would loop forever are skipped.
    if (m.type === M.SELECT_CHAIN) {
      // Relic triggers (no card: code 0, location 0) always activate first (user, 2026-11-17), as for the player.
      {
        const relic = (m.selects || []).findIndex(
          (c) => !Number(c?.code) && !Number(c?.location),
        );
        if (relic >= 0) {
          this.effect = { code: 0, player: p };
          return { type: R.SELECT_CHAIN, index: relic };
        }
      }
      // Rank every legal response rather than accepting the first adequate one.
      const choices = m.selects
        .map((option, index) => {
          const name = this.name(option.code);
          let score = smart.activation(option, true);
          if (score === null) {
            score = -1;
            if (
              [
                "Mirror Force",
                "Sakuretsu Armor",
                "Trap Hole",
                "Bottomless Trap Hole",
                "Magic Jammer",
                "Seven Tools of the Bandit",
              ].includes(name)
            )
              score = 80;
            else if (name === "Torrential Tribute" && enemy.length > own.length)
              score = 80;
            else if (
              ["Waboku", "Negate Attack"].includes(name) &&
              this.player !== p &&
              enemy.some(
                (x) => visible(x) && atk(x) > Math.max(0, ...own.map(atk)),
              )
            )
              score = 80;
            else if (
              name === "Call of the Haunted" &&
              own.length < 5 &&
              this.query(p, L.GRAVE).some((c) => c && atk(c) > threat)
            )
              score = 80;
          }
          return { c: option, index, score };
          // A repeat with nothing changed is a negated trigger the core keeps re-offering (Sinister Serpent under Dark Ruler Ha Des
          // looped forever in a Nov 13 flag): skip it, as SELECT_EFFECTYN already does.
        })
        .filter(
          (x) =>
            Number.isFinite(x.score) &&
            x.score >= 0 &&
            !this.effectYesRepeats({ code: x.c.code, player: p }),
        )
        .sort(rank);
      const index = choices[0]?.index ?? -1;
      if (index >= 0) {
        this.effect = { code: m.selects[index].code, player: p };
        return { type: R.SELECT_CHAIN, index };
      }
      return { type: R.SELECT_CHAIN, index: m.forced ? 0 : null };
    }
    // Wall of Revealing Light (T4 review, 2026-11-24): pay what stops their strongest monster, not the first amount.
    if (
      m.type === M.ANNOUNCE_NUMBER &&
      this.name(this.effect?.code) === "Wall of Revealing Light" &&
      m.options?.length
    )
      return { type: R.ANNOUNCE_NUMBER, value: smart.wallPayment(m.options) };
    if (
      m.type === M.ANNOUNCE_NUMBER &&
      this.name(this.effect?.code) === "Reasoning" &&
      this.cpuReviewRules?.reasoning !== false
    ) {
      // Reproducible guess from public state, never the opponent's hidden deck.
      let hash =
        (this.reasoningSeed ^
          Math.imul(this.turn, HASH_GOLDEN) ^
          Math.imul(this.query(p, L.DECK).length, HASH_PRIME_2) ^
          Math.imul(this.query(1 - p, L.GRAVE).length, HASH_PRIME_3)) >>>
        0;
      hash = Math.imul(hash ^ (hash >>> 16), MIX_MULTIPLIER_1);
      hash = Math.imul(hash ^ (hash >>> 15), MIX_MULTIPLIER_2);
      hash = (hash ^ (hash >>> 16)) >>> 0;
      const other = m.options
          .map((v, i) => ({ level: Number(v), i }))
          .filter((x) => x.level >= 1 && x.level <= 8 && x.level !== 4),
        four = m.options.findIndex((v) => Number(v) === 4);
      const index =
        four >= 0 && hash % 10 < 3
          ? four
          : (other[Math.floor(hash / 10) % other.length]?.i ??
            Math.max(0, four));
      return { type: R.ANNOUNCE_NUMBER, value: index };
    }
    // cpu-decks forum review Dec 24 (g4, Kurijada): Sixth Sense declares the two highest numbers (6, then 5): a hit draws
    // that many. It declared 1 before (the first option).
    if (
      m.type === M.ANNOUNCE_NUMBER &&
      this.name(this.effect?.code) === "Sixth Sense" &&
      m.options?.length
    ) {
      const values = m.options.map(Number);
      return {
        type: R.ANNOUNCE_NUMBER,
        value: values.indexOf(Math.max(...values)),
      };
    }
    // cpu-decks forum review Dec 24 (g4, Kurijada): Archfiend's Oath names the card it most likely excavates.
    if (
      m.type === M.ANNOUNCE_CARD &&
      this.name(this.effect?.code) === "Archfiend's Oath"
    ) {
      const pick = this.ownDeckNamePick(m, p, "Chaos Necromancer");
      if (pick) return pick;
    }
    // Before this the name was the first card of the whole catalogue every time (Paul McGregor deck review, 2026-11-28).
    // cpu-decks forum review Dec 24 (g8, Sealmaster Meisei): Prohibition names the same way, a card they hold or have shown.
    if (
      m.type === M.ANNOUNCE_CARD &&
      ["Great Phantom Thief", "Mind Crush", "Prohibition"].includes(
        this.name(this.effect?.code),
      )
    ) {
      const pick = this.handNamePick(m, p);
      if (pick) return pick;
    }
    if (
      m.type === M.ANNOUNCE_CARD &&
      this.name(this.effect?.code) === "Question"
    ) {
      const allowed = this.choices(m),
        monsters = new Set(
          this.query(1 - p, L.GRAVE)
            .filter((c) => c && this.data[c.code]?.type & 1)
            .map((c) => c.code),
        );
      const guesses = allowed.filter((c) => monsters.has(c.code));
      if (guesses.length) {
        const seed =
          (this.turn * LCG_MULTIPLIER +
            ++this.questionGuesses * HASH_GOLDEN +
            this.query(p, L.DECK).length * 12345) >>>
          0;
        return guesses[seed % guesses.length].response;
      }
    }
    if (
      m.type === M.SELECT_OPTION &&
      this.name(this.effect?.code) === "Ordeal of a Traveler"
    ) {
      // Guess from public hand information only; otherwise use a reproducible mixed guess.
      const publicCards = this.query(1 - p, L.HAND).filter((c) =>
        this.handRevealed(p, c),
      );
      // With one or two cards left and each seen by an earlier Ordeal, call only a type in that hand: its one type, or
      // either of two, equally, since the random card is picked before the call (user, 2026-11-10).
      const remembered = this.ordealHand(1 - p),
        seenTypes =
          remembered && remembered.length <= 2
            ? [1, 2, 4].map((t) =>
                remembered.some((code) => this.data[code]?.type & t),
              )
            : null;
      let index;
      if (seenTypes && seenTypes.some(Boolean)) {
        const options = seenTypes
          .map((ok, i) => (ok ? i : -1))
          .filter((i) => i >= 0);
        let hash =
          (this.reasoningSeed ^
            Math.imul(this.turn, HASH_GOLDEN) ^
            Math.imul(
              (this.orDealGuesses = (this.orDealGuesses || 0) + 1),
              HASH_PRIME_2,
            )) >>>
          0;
        hash = Math.imul(hash ^ (hash >>> 16), MIX_MULTIPLIER_1);
        hash = (hash ^ (hash >>> 15)) >>> 0;
        index = options[hash % options.length];
      } else if (publicCards.length) {
        const counts = [1, 2, 4].map(
          (t) => publicCards.filter((c) => this.data[c.code]?.type & t).length,
        );
        index = counts.indexOf(Math.max(...counts));
      } else {
        // The old seed's terms were all 0 mod 3 but the counter, so it called the same type nearly every time (Iceman,
        // Discord 2026-11-09: always Trap). Mix it properly and weight each type by the opponent's public cards
        // (Graveyard, field, banished), one extra each so no type is ruled out.
        let hash =
          (this.reasoningSeed ^
            Math.imul(this.turn, HASH_GOLDEN) ^
            Math.imul(
              (this.orDealGuesses = (this.orDealGuesses || 0) + 1),
              HASH_PRIME_2,
            ) ^
            Math.imul(this.query(1 - p, L.HAND).length, HASH_PRIME_3)) >>>
          0;
        hash = Math.imul(hash ^ (hash >>> 16), MIX_MULTIPLIER_1);
        hash = Math.imul(hash ^ (hash >>> 15), MIX_MULTIPLIER_2);
        hash = (hash ^ (hash >>> 16)) >>> 0;
        const seen = [L.GRAVE, L.MZONE, L.SZONE, L.REMOVED]
          .flatMap((l) => this.query(1 - p, l))
          .filter((c) => c?.code && (c.location === L.GRAVE || c.position & 5));
        const weights = [1, 2, 4].map(
            (t) => 1 + seen.filter((c) => this.data[c.code]?.type & t).length,
          ),
          total = weights.reduce((a, b) => a + b, 0);
        let roll = hash % total;
        index = weights.findIndex((w) => (roll -= w) < 0);
      }
      return { type: R.SELECT_OPTION, index };
    }
    if (
      m.type === M.SELECT_OPTION &&
      this.name(this.effect?.code) === "Poison of the Old Man"
    ) {
      const heal =
        smart.healingAllowed(p) &&
        this.lp[1 - p] > 800 &&
        (this.lp[p] < 4000 ||
          own.some((c) => visible(c) && this.name(c.code) === "Fire Princess"));
      const desired = BigInt(heal ? 0 : 1),
        code = 8842266n;
      const index = m.options.findIndex(
        (v) =>
          BigInt(v) === (code << 20n) + desired ||
          BigInt(v) === (code << 4n) + desired,
      );
      if (index >= 0) return { type: R.SELECT_OPTION, index };
    }
    if (
      m.type === M.SELECT_OPTION &&
      this.name(this.effect?.code) === "Ominous Fortunetelling"
    ) {
      // Guess only from the opponent's publicly revealed hand; hidden cards stay
      // out of the calculation. With no public majority, use a reproducible mix.
      const publicCards = this.query(1 - p, L.HAND).filter((c) =>
        this.handRevealed(p, c),
      );
      const typeBit = { 70: 1, 71: 2, 72: 4 },
        counts = new Map([...m.options].map((v) => [Number(v), 0]));
      for (const c of publicCards)
        for (const [option, bit] of Object.entries(typeBit))
          if (counts.has(Number(option)) && this.data[c.code]?.type & bit)
            counts.set(Number(option), counts.get(Number(option)) + 1);
      const max = Math.max(0, ...counts.values()),
        best = [...counts]
          .filter(([, n]) => n === max)
          .map(([option]) => option);
      const pool = publicCards.length && max > 0 ? best : [...counts.keys()];
      if (pool.length) {
        const seed =
          (this.turn * LCG_MULTIPLIER +
            this.query(p, L.DECK).length * 12345 +
            (this.ominousGuesses = (this.ominousGuesses || 0) + 1) *
              HASH_GOLDEN) >>>
          0;
        const wanted = pool[seed % pool.length],
          index = m.options.findIndex((v) => Number(v) === wanted);
        if (index >= 0) return { type: R.SELECT_OPTION, index };
      }
    }
    // Mirror of Yata lets a Spirit stay on the field: decline its End Phase return.
    if (
      m.type === M.SELECT_EFFECTYN &&
      this.phase === 512 &&
      this.data[m.code]?.type & 0x200 &&
      this.query(p, L.SZONE).some((card) => {
        const equipTarget =
          card &&
          card.position & 5 &&
          this.name(card.code) === "Mirror of Yata" &&
          (card.equipCard || card.equip_card);
        return (
          equipTarget &&
          equipTarget.controller === p &&
          this.query(p, L.MZONE)[equipTarget.sequence]?.code === m.code
        );
      })
    )
      return { type: R.SELECT_EFFECTYN, yes: false };
    // Good Spirits (relic) makes the End Phase return optional: smart.spiritStays picks which Spirits stay (2026-11-13).
    if (
      m.type === M.SELECT_EFFECTYN &&
      this.phase === 512 &&
      this.data[m.code]?.type & 0x200 &&
      (this.aiModifiers?.activeRelics?.[p] || []).some(
        (id) => id === "good_spirits" || id === "spirit_sanctuary",
      )
    ) {
      const spirit = this.query(p, L.MZONE)
        .map(
          (c, sequence) =>
            c && { controller: p, location: L.MZONE, sequence, ...c },
        )
        .find((c) => c && c.code === m.code && c.position & 5);
      if (spirit)
        return { type: R.SELECT_EFFECTYN, yes: !smart.spiritStays(spirit) };
    }
    // Dust Tornado's optional Set: never Set a Field Spell over your own active one.
    if (
      m.type === M.SELECT_YESNO &&
      this.name(this.effect?.code) === "Dust Tornado" &&
      this.query(p, L.SZONE)[5]?.position & 5 &&
      this.query(p, L.HAND)
        .filter((c) => c && this.data[c.code]?.type & 6)
        .every((c) => this.data[c.code].type & TYPE_FIELD)
    )
      return { type: R.SELECT_YESNO, yes: false };
    // Magical Dimension's optional destroy hits any monster: with no opposing monster it could only take ours (flag, 2026-11-05).
    if (
      m.type === M.SELECT_YESNO &&
      this.name(this.effect?.code) === "Magical Dimension" &&
      !this.query(1 - p, L.MZONE).some(Boolean)
    )
      return { type: R.SELECT_YESNO, yes: false };
    // Standby Phase upkeep: never pay the last of our LP to keep a card (the core allows paying down to 0).
    if (
      m.type === M.SELECT_YESNO &&
      this.phase === 2 &&
      m.description !== undefined &&
      smart.lethalUpkeep(Number(BigInt(m.description) >> 20n))
    )
      return { type: R.SELECT_YESNO, yes: false };
    if (
      m.type === M.SELECT_YESNO &&
      this.phase === 2 &&
      m.description !== undefined &&
      smart.releaseUpkeep(Number(BigInt(m.description) >> 20n))
    )
      return { type: R.SELECT_YESNO, yes: false };
    if (
      m.type === M.SELECT_EFFECTYN &&
      this.name(m.code) === "Second Coin Toss"
    ) {
      const yes = smart.coinRedo(
        this.lastCoin,
        this.coinCall?.player === p ? this.coinCall : null,
      );
      if (yes) this.coinRedoTurn = { ...this.coinRedoTurn, [p]: this.turn };
      return { type: R.SELECT_EFFECTYN, yes };
    }
    if (m.type === M.SELECT_EFFECTYN) {
      if (this.effectYesRepeats(m))
        return { type: R.SELECT_EFFECTYN, yes: false };
      const value = smart.activation(m, true);
      return { type: R.SELECT_EFFECTYN, yes: value === null || value >= 0 };
    }
    // flag Dec 20 (46a8131c): a position prompt comes from a Special Summon (a Normal Summon has none), so the forecast says so
    // (special): Monster Reborn put Fusilier Dragon in Defense as if Normal Summoned without Tributes (halved to 1400).
    if (m.type === M.SELECT_POSITION) {
      const forecastCard = {
          code: m.code,
          controller: p,
          location: L.HAND,
          special: true,
        },
        ruledPosition =
          smart.position(this.name(m.code), forecastCard) ??
          smart.betterPosition(forecastCard) ??
          (smart.attackNowSummon(forecastCard) || null);
      const attack =
        ruledPosition !== null
          ? ruledPosition
          : (this.cpuReviewRules?.positionForecast === false
              ? this.data[m.code]?.attack || 0
              : smart.projectedAttack({
                  code: m.code,
                  controller: p,
                  location: L.HAND,
                  special: true,
                })) > threat;
      const flip =
        ruledPosition !== true &&
        !!(this.data[m.code]?.type & TYPE_FLIP) &&
        (this.data[m.code]?.attack || 0) < 1000;
      const order = flip ? [8, 4, 1, 2] : attack ? [1, 4, 8, 2] : [4, 8, 1, 2];
      return {
        type: R.SELECT_POSITION,
        position: order.find((x) => m.positions & x),
      };
    }
    // Anything not decided above is answered by the engine's default.
    return super.auto(m);
  }
}
