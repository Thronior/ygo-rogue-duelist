// Imported by duel.js, which feeds every engine message to observeSleeveMessage and sends sleeveMetricsEvent at the end.
// Card sleeve feats (2026-11-12): what one duel did for the card-art sleeves in data/card-sleeves.json.
// Only the player's side (seat 0, the whole team in Tag) is observed. The duel reports one 'sleeve_metrics' event;
// sleeve_progress.py turns it into unlocks and lifetime counters. Cheap: plain counters, and the field is read only
// when a monster arrives on it or changes position.
import { M, L } from './engine.js';

// EDOPro flag values (same as the core's constants): card types, races, attributes and move reasons.
const TYPE_MONSTER = 0x1,
  TYPE_SPELL = 0x2,
  TYPE_TRAP = 0x4,
  TYPE_EQUIP = 0x40000,
  TYPE_TOKEN = 0x4000,
  TYPE_TOON = 0x400000;
const RACE_DRAGON = 0x2000,
  RACE_DIVINE = 0x200000,
  ATTRIBUTE_LIGHT = 0x10,
  ATTRIBUTE_DARK = 0x20;
const REASON_DESTROY = 0x1,
  REASON_RELEASE = 0x2,
  REASON_SUMMON = 0x10,
  REASON_BATTLE = 0x20,
  REASON_DISCARD = 0x4000;
// Position bits: face-up (POS_FACEUP_ATTACK 1 | POS_FACEUP_DEFENSE 4), face-down (POS_FACEDOWN_ATTACK 2 |
// POS_FACEDOWN_DEFENSE 8) and face-down Defense alone.
const POS_FACEUP = 5,
  POS_FACEDOWN = 10,
  POS_FACEDOWN_DEFENSE = 8;
// Finishing-blow ATK limits of the finish sleeves: weakFinish (at most), bigFinish (at least), lowFinish (at most).
const WEAK_FINISH_ATK = 500,
  BIG_FINISH_ATK = 3000,
  LOW_FINISH_ATK = 1000;
// Tributes for one Summon that set tribute3.
const TRIBUTE_FEAT_COUNT = 3;
// A ? ATK monster's ATK for maxSummonAtk: it counts as strong.
const UNKNOWN_ATK = 99999;
// A MOVE message's raw bytes: the reason is a little-endian uint32 at MOVE_REASON_OFFSET, so the message needs at
// least MOVE_MIN_BYTES.
const MOVE_REASON_OFFSET = 25,
  MOVE_MIN_BYTES = 29;
// Spell & Trap Zone sequence of the Field Zone.
const FIELD_ZONE_SEQUENCE = 5;
// The core reports some card fields (race on the field) as BigInt; bit tests need plain numbers.
const bits = value => Number(value || 0);
// A monster zone or Spell & Trap zone.
const onField = location => location === L.MZONE || location === L.SZONE;

// The counters for this duel, created on first use and kept on the duel object. sleeveMetricsEvent() sends them, minus the
// per-turn and per-chain scratch values (link, releases, coinStreak, turnMonsters, turnSpells and a few more), as the event.
export function sleeveMetrics(duel) {
  return (duel.sleeveMetrics ??= {
    draws: 0,
    effectDamage: 0,
    bestHit: 0,
    banished: 0,
    lightBanished: 0,
    darkBanished: 0,
    graveSpecials: 0,
    dragonsByBattle: 0,
    timeWizardWins: 0,
    coinsTossed: 0,
    diceRolled: 0,
    coinStreak: 0,
    bestCoinStreak: 0,
    trapActivated: false,
    damageTaken: 0,
    stolenFinish: false,
    tribute3: false,
    bestOneEffect: 0,
    bestMirror: 0,
    turnMonsters: 0,
    bestTurnMonsters: 0,
    turnSpells: 0,
    bestTurnSpells: 0,
    sameName: 0,
    divine: 0,
    toons: 0,
    tokens: 0,
    releases: 0,
    link: null,
    // Cute sleeves (2026-11-15): weak summons, small finishers, LP gained and lifetime counts.
    summons: 0,
    maxSummonAtk: 0,
    weakFinish: false,
    ownBattleDestroyed: 0,
    lpGained: 0,
    spellActivated: false,
    flipSummons: 0,
    directAttacks: 0,
    bounced: 0,
    spellsRecovered: 0,
    faceDownDestroyed: 0,
    // Deds' sleeves (2026-11-20): finishes by ATK or name, and lifetime counts of summons, costs and effects.
    bigFinish: false,
    lowFinish: false,
    dmgFinish: false,
    dmSummons: 0,
    tributeSummons: 0,
    toExtra: 0,
    lpPaid: 0,
    coinKills: 0,
    flippedDown: 0,
    oppDiscards: 0,
    trapsActivated: 0,
    equipActivated: false,
    handLooks: 0,
    // Hidden coin feats (user, 2026-11-20; duel_rewards.SECRET): the card whose attack dealt the winning damage, how far
    // past 0 the final hit went, the lowest LP the player fell to, and a win from full LP within one turn.
    finisher: 0,
    bestOverkill: 0,
    lowestLp: null,
    oneTurnKill: false,
    oppTurnLp: null,
    oppPeakLp: 0
  });
}

// Hidden coin feats: one cheap check per LP message, never per frame.
function observeFeatMessage(duel, stats, message) {
  if (!duel.lp) return;
  if (message.type === M.NEW_TURN) {
    stats.oppTurnLp = duel.lp[1];
    stats.oppPeakLp = Math.max(stats.oppPeakLp, duel.lp[1]);
  }
  if (
    message.player === 0 &&
    (((message.type === M.DAMAGE || message.type === M.PAY_LPCOST) && message.amount > 0) ||
      message.type === M.LPUPDATE)
  ) {
    const lp = Math.max(0, message.type === M.LPUPDATE ? message.lp : duel.lp[0] - message.amount);
    stats.lowestLp = Math.min(stats.lowestLp ?? lp, lp);
  }
  if (message.type === M.DAMAGE && message.player === 1 && message.amount > 0 && message.amount >= duel.lp[1]) {
    stats.bestOverkill = Math.max(stats.bestOverkill, message.amount - duel.lp[1]);
    if (stats.oppTurnLp !== null && stats.oppTurnLp >= stats.oppPeakLp) stats.oneTurnKill = true;
    const attack = duel.inDamageStep && duel.attackCard,
      attacker = attack?.controller === 0 ? duel.query(0, L.MZONE)[attack.sequence] : null;
    if (attacker) stats.finisher = Number(attacker.code) || 0;
  }
}

// Peaks of what the player's field holds right now: face-up same-name copies, Divine-Beasts and Toons, and Tokens in
// any position.
function readField(duel, stats) {
  const mine = duel.query(0, L.MZONE).filter(card => card && card.position & POS_FACEUP);
  const names = new Map();
  for (const card of mine) {
    const name = duel.name(card.code);
    names.set(name, (names.get(name) || 0) + 1);
  }
  stats.sameName = Math.max(stats.sameName, ...names.values(), 0);
  stats.divine = Math.max(
    stats.divine,
    new Set(
      mine.filter(card => bits(duel.data[card.code]?.race || card.race) & RACE_DIVINE).map(card => duel.name(card.code))
    ).size
  );
  stats.toons = Math.max(stats.toons, mine.filter(card => bits(duel.data[card.code]?.type) & TYPE_TOON).length);
  stats.tokens = Math.max(
    stats.tokens,
    duel.query(0, L.MZONE).filter(card => card && bits(duel.data[card.code]?.type) & TYPE_TOKEN).length
  );
}

// Called from MobileDuel.onMessage before the core's LP change is applied (duel.lp is the LP before the damage).
// Updates the counters from one engine `message` (types in M from engine.js).
export function observeSleeveMessage(duel, message) {
  const stats = sleeveMetrics(duel);
  observeFeatMessage(duel, stats, message);
  if (message.type === M.NEW_TURN) {
    stats.turnMonsters = 0;
    stats.turnSpells = 0;
  }
  // releases counts monsters Tributed for the next Summon; a new phase, chain or Special Summon resets it.
  if (message.type === M.NEW_PHASE) stats.releases = 0;
  if (message.type === M.DRAW && message.player === 0) stats.draws += message.drawn?.length || 0;
  if (message.type === M.DAMAGE && message.player === 0) stats.damageTaken += message.amount || 0;
  if (message.type === M.DAMAGE && message.player === 1 && message.amount > 0) {
    const battle = !!(duel.inDamageStep && duel.attackCard);
    if (battle) {
      stats.bestHit = Math.max(stats.bestHit, message.amount);
      const attack = duel.attackCard,
        attacker = attack?.controller === 0 ? duel.query(0, L.MZONE)[attack.sequence] : null;
      if (attacker && attacker.owner === 1 && message.amount >= duel.lp[1]) stats.stolenFinish = true;
    } else stats.effectDamage += message.amount;
    if (battle && message.amount >= duel.lp[1]) {
      const attack = duel.attackCard,
        attacker = attack?.controller === 0 ? duel.query(0, L.MZONE)[attack.sequence] : null;
      if (attacker && attacker.attack <= WEAK_FINISH_ATK) stats.weakFinish = true;
      if (attacker) {
        if (attacker.attack >= BIG_FINISH_ATK) stats.bigFinish = true;
        if (attacker.attack <= LOW_FINISH_ATK) stats.lowFinish = true;
        if (duel.name(attacker.code) === 'Dark Magician Girl') stats.dmgFinish = true;
      }
    }
  }
  // Lifetime toss counts unlock Duke Devlin (Roll 10 dice and toss 10 coins, 2026-11-13).
  if (message.type === M.TOSS_DICE && message.player === 0) stats.diceRolled += message.results?.length || 0;
  if (message.type === M.TOSS_COIN && message.player === 0)
    for (const heads of message.results || []) {
      stats.coinsTossed++;
      stats.coinStreak = heads ? stats.coinStreak + 1 : 0;
      stats.bestCoinStreak = Math.max(stats.bestCoinStreak, stats.coinStreak);
      if (heads && duel.name(duel.effect?.code) === 'Time Wizard') stats.timeWizardWins++;
    }
  // A chain link of yours that tossed a coin: monsters it destroys count as coin-toss kills (Sasuke Samurai #4).
  if (message.type === M.TOSS_COIN && stats.link?.player === 0) stats.link.coin = true;
  if (message.type === M.PAY_LPCOST && message.player === 0) stats.lpPaid += message.amount || 0;
  if (
    message.type === M.CONFIRM_CARDS &&
    message.player === 0 &&
    (message.cards || []).some(card => card.controller === 1 && card.location === L.HAND)
  )
    stats.handLooks++;
  if (message.type === M.POS_CHANGE && stats.link?.player === 0) {
    const before = bits(message.prev_position ?? message.previous_position),
      now = bits(message.position ?? message.current_position);
    if (before & POS_FACEUP && now & POS_FACEDOWN_DEFENSE) stats.flippedDown++;
  }
  if (message.type === M.CHAINING) {
    stats.releases = 0;
    const player = message.triggering_controller ?? message.player ?? message.controller;
    if (player === 0 && bits(duel.data[message.code]?.type) & TYPE_TRAP) {
      stats.trapActivated = true;
      stats.trapsActivated++;
    }
    if (
      player === 0 &&
      bits(duel.data[message.code]?.type) & TYPE_SPELL &&
      bits(duel.data[message.code]?.type) & TYPE_EQUIP
    )
      stats.equipActivated = true;
    if (player === 0 && bits(duel.data[message.code]?.type) & TYPE_SPELL) stats.spellActivated = true;
  }
  // stats.link is the chain link now resolving: { player, trap (it is a Trap), cards and monsters it destroyed, coin (it tossed a coin) }.
  if (message.type === M.CHAIN_SOLVING) {
    const link = duel.activeChain?.find(card => card.link === message.chain_size);
    stats.link = link
      ? { player: link.player, trap: !!(bits(duel.data[link.code]?.type) & TYPE_TRAP), cards: 0, monsters: 0 }
      : null;
  }
  if (message.type === M.CHAIN_SOLVED || message.type === M.CHAIN_END) {
    if (stats.link?.player === 0) {
      stats.bestOneEffect = Math.max(stats.bestOneEffect, stats.link.cards);
      if (stats.link.trap) stats.bestMirror = Math.max(stats.bestMirror, stats.link.monsters);
    }
    stats.link = null;
  }
  if (message.type === M.SUMMONING && message.controller === 0) {
    if (stats.releases >= TRIBUTE_FEAT_COUNT) stats.tribute3 = true;
    if (stats.releases >= 1) stats.tributeSummons++;
    stats.releases = 0;
  }
  if (
    [M.SUMMONING, M.SPSUMMONING, M.FLIPSUMMONING].includes(message.type) &&
    message.controller === 0 &&
    duel.name(message.code) === 'Dark Magician'
  )
    stats.dmSummons++;
  // Original ATK from the card data, so relic or equip boosts never count; ? ATK counts as strong.
  if ([M.SUMMONING, M.SPSUMMONING, M.FLIPSUMMONING].includes(message.type) && message.controller === 0) {
    const atk = Number(duel.data[message.code]?.attack ?? 0);
    stats.summons++;
    stats.maxSummonAtk = Math.max(stats.maxSummonAtk, atk < 0 ? UNKNOWN_ATK : atk);
    if (message.type === M.FLIPSUMMONING) stats.flipSummons++;
  }
  if (message.type === M.RECOVER && message.player === 0) stats.lpGained += message.amount || 0;
  if (message.type === M.ATTACK && message.card?.controller === 0 && !message.target) stats.directAttacks++;
  if (message.type === M.SPSUMMONING) stats.releases = 0;
  if (message.type === M.MOVE && message.from) {
    // Move reason bits (REASON_*). When the message was not decoded with a reason, it is read from the raw bytes.
    const reason = bits(
        message.reason ??
          (message.wire?.length >= MOVE_MIN_BYTES
            ? new DataView(Uint8Array.from(message.wire).buffer).getUint32(MOVE_REASON_OFFSET, true)
            : 0)
      ),
      from = message.from,
      to = message.to || {},
      data = duel.data[Number(message.card)] || {};
    const monster = !!(bits(data.type) & TYPE_MONSTER);
    if (from.controller === 0 && from.location === L.MZONE && reason & REASON_RELEASE && reason & REASON_SUMMON)
      stats.releases++;
    if (to.location === L.REMOVED && from.location !== L.REMOVED) {
      stats.banished++;
      if (monster && bits(data.attribute) & ATTRIBUTE_LIGHT) stats.lightBanished++;
      if (monster && bits(data.attribute) & ATTRIBUTE_DARK) stats.darkBanished++;
    }
    if (from.location === L.GRAVE && to.location === L.MZONE && to.controller === 0) stats.graveSpecials++;
    if (from.controller === 1 && from.location === L.MZONE && to.location === L.HAND) stats.bounced++;
    if (from.controller === 0 && from.location === L.MZONE && to.location === L.EXTRA) stats.toExtra++;
    if (
      from.controller === 1 &&
      from.location === L.HAND &&
      to.location === L.GRAVE &&
      reason & REASON_DISCARD &&
      stats.link?.player === 0
    )
      stats.oppDiscards++;
    if (
      reason & REASON_DESTROY &&
      from.controller === 1 &&
      from.location === L.MZONE &&
      stats.link?.player === 0 &&
      stats.link.coin
    )
      stats.coinKills++;
    if (from.location === L.GRAVE && to.location === L.HAND && to.controller === 0 && bits(data.type) & TYPE_SPELL)
      stats.spellsRecovered++;
    if (reason & REASON_DESTROY && from.location === L.MZONE) {
      if (from.controller === 0 && reason & REASON_BATTLE) stats.ownBattleDestroyed++;
      if (from.controller === 1 && bits(from.position) & POS_FACEDOWN) stats.faceDownDestroyed++;
    }
    if (reason & REASON_DESTROY && onField(from.location)) {
      if (from.controller === 1) {
        if (stats.link) {
          stats.link.cards++;
          if (from.location === L.MZONE) stats.link.monsters++;
        }
        if (from.location === L.MZONE) {
          stats.turnMonsters++;
          stats.bestTurnMonsters = Math.max(stats.bestTurnMonsters, stats.turnMonsters);
        }
        if (from.location === L.MZONE && reason & REASON_BATTLE && bits(data.race) & RACE_DRAGON)
          stats.dragonsByBattle++;
      }
      // Spell/Trap Zone sequence 5 is the Field Zone; Field Spells are not counted here.
      if (from.location === L.SZONE && !(from.sequence === FIELD_ZONE_SEQUENCE)) {
        stats.turnSpells++;
        stats.bestTurnSpells = Math.max(stats.bestTurnSpells, stats.turnSpells);
      }
    }
    if (to.controller === 0 && to.location === L.MZONE) readField(duel, stats);
  }
  if (
    (message.type === M.POS_CHANGE && message.controller === 0) ||
    [M.SUMMONED, M.SPSUMMONED, M.FLIPSUMMONED].includes(message.type)
  )
    readField(duel, stats);
}

// Card count of a location; uses the core's count query when the core has it, otherwise queries the cards.
const count = (duel, location, player = 0) =>
  duel.core?.duelQueryCount
    ? duel.core.duelQueryCount(duel.h, player, location)
    : duel.query(player, location).filter(Boolean).length;
// The end-of-duel event sent to sleeve_progress.py: the counters plus what the player controls, holds and has left
// when the duel is decided.
// fieldRaces is a bitmask of the Types of the monsters the player controls.
export function sleeveMetricsEvent(duel) {
  // "Win while you control X" counts face-down monsters too: a Set monster is still yours (Nori, Discord 2026-11-20:
  // a face-down Blue-Eyes Ultimate Dragon did not count). Only zeroAtk below needs the monster face-up.
  const stats = sleeveMetrics(duel),
    controlled = duel.query(0, L.MZONE).filter(card => card && card.code),
    faceUp = controlled.filter(card => card.position & POS_FACEUP),
    field = controlled.map(card => duel.name(card.code));
  const { link, releases, coinStreak, turnMonsters, turnSpells, oppTurnLp, oppPeakLp, ...rest } = stats;
  // fieldRaces: every Type among the monsters you control at the end (the "win while you control a Warrior" sleeves).
  const fieldRaces = controlled.reduce((races, card) => races | bits(duel.data[card.code]?.race || card.race), 0);
  return {
    kind: 'sleeve_metrics',
    ...rest,
    field: [...new Set(field)],
    fieldRaces,
    hand: count(duel, L.HAND),
    deck: count(duel, L.DECK),
    grave: count(duel, L.GRAVE),
    oppHand: count(duel, L.HAND, 1),
    monsters: count(duel, L.MZONE),
    oppMonsters: count(duel, L.MZONE, 1),
    zeroAtk: faceUp.some(card => Number(card.attack) === 0),
    turn: duel.turn,
    winReason: duel.finished ? Number(duel.finished.reason) : null
  };
}
