// Duel Bets (incremental minigame): plays one whole CPU vs CPU duel in the real core ahead of time and
// returns a compact timeline that a board replays slowly. Nothing here touches the DOM, so the same code
// runs in the browser worker (idle-bets-worker.js) and in Node tests.
//
// Timeline: {v, seed, seats:[{id,tier}], winner (0|1, 2 = draw), reason, turns, frames}
// Each frame is [events, board?]. board (only when it changed) is two player rows:
//   [lp, hand, deck, grave, m0..m4, s0..s5, graveTop, extra, banished]
//   monster = 0 | [code, atk, def, pos]  spell = 0 | [code (0 while set), faceUp]  (s5 = field zone)
// Events: ['t',p] turn · ['s',p,code,seq,method] summon (0 normal, 1 special, 2 flip) · ['f',p,code,seq] fusion summon · ['a',p,seq,targetSeq]
//   attack (targetSeq -1 = direct) · ['l',p,amount] LP change · ['x',owner,code,battle,zone] destroyed on the field (zone 4 monster, 8 Spell/Trap)
//   · ['n',p,monster] card set · ['b',owner] card banished · ['c',p,code,kind]
//   activation (kind 1 monster, 2 spell, 4 trap) · ['p',phase] new phase (1 DP, 2 SP, 4 MP1, 8-128 BP, 256 MP2, 512 EP)
//   · ['d',p,[values]] dice roll · ['o',p,[1 heads / 0 tails, …]] coin toss
import { shuffleCPUDeck as shuffle } from './cpu-deck-model.js';
// Shape version of the timeline; bump it when frames change so old recorded timelines are not replayed wrongly.
export const TIMELINE_VERSION = 4;
// Lua run at every start. The "SHADOW_RUN_RNG 2" line is a marker engine.js looks for to use the full expanded seed;
// the second line switches on the anti-streak helper when the core has it.
const NEUTRAL_PASSIVES = '-- SHADOW_RUN_RNG 2\nif Duel.EnableRogueAntiStreak then Duel.EnableRogueAntiStreak() end';
// EDOPro LOCATION_MZONE, LOCATION_SZONE, LOCATION_GRAVE, LOCATION_REMOVED.
const MZONE = 4,
  SZONE = 8,
  GRAVE = 0x10,
  REMOVED = 0x20;
// Position bits that mean face-up: POS_FACEUP_ATTACK (1) | POS_FACEUP_DEFENSE (4).
const FACE_UP = 5;
// EDOPro TYPE_SPELL and TYPE_TRAP bits.
const TYPE_SPELL = 2;
const TYPE_TRAP = 4;
// EDOPro REASON_DESTROY and REASON_BATTLE bits.
const REASON_DESTROY = 1;
const REASON_BATTLE = 0x20;
// Cards each player draws to start a duel.
const STARTING_HAND = 5;

// Compact cells of a board row: monster [code, atk, def, position]; Spell/Trap [code, faceUp] with the code hidden (0)
// while it is face-down; 0 for an empty zone. Position bits: 1 face-up ATK, 4 face-up DEF (so `& 5` is face-up).
const monster = card => (card ? [card.code, card.attack | 0, card.defense | 0, card.position | 0] : 0);
const spell = card => (card ? [card.position & FACE_UP ? card.code : 0, card.position & FACE_UP ? 1 : 0] : 0);
// A card list or a plain count, as a count.
const count = cards => (Array.isArray(cards) ? cards.filter(Boolean).length : cards | 0);
// One player's row of a frame's board: [lp, hand, deck, grave, 5 monsters, 6 spell/trap zones, top grave card,
// extra, banished] as described in the file header.
export function boardRow(player, state) {
  const side = state.players[player],
    grave = Array.isArray(side.grave) ? side.grave.filter(Boolean) : [];
  return [
    state.lp[player],
    count(side.hand),
    count(side.deck),
    grave.length,
    ...[0, 1, 2, 3, 4].map(i => monster(side.monsters[i])),
    ...[0, 1, 2, 3, 4, 5].map(i => spell(side.spells[i])),
    grave.at(-1)?.code || 0,
    count(side.extra),
    count(side.banished)
  ];
}

// 4 trap, 2 spell, 1 monster, from the card's TYPE bits.
function cardKind(engine, code) {
  const type = Number(engine.data?.[Number(code)]?.type) || 0;
  return type & TYPE_TRAP ? 4 : type & TYPE_SPELL ? 2 : 1;
}
// The compact events of `visuals`, for the frames the minigame records as a duel plays (idle-bets.js).
export function frameEvents(engine, visuals) {
  return events(engine, visuals);
}
// Turns the engine's visual events since the last step into the compact events of the header. For destruction events
// reason bit 1 is REASON_DESTROY and 0x20 is REASON_BATTLE.
function events(engine, visuals) {
  const out = [];
  for (const visual of visuals) {
    if (visual.kind === 'turn') out.push(['t', visual.player]);
    else if (visual.kind === 'phase') out.push(['p', visual.phase]);
    else if (visual.kind === 'summon' && visual.card)
      out.push([
        's',
        visual.card.controller,
        Number(visual.code),
        visual.card.sequence,
        visual.method === 'special' ? 1 : visual.method === 'flip' ? 2 : 0
      ]);
    else if (
      visual.kind === 'set' &&
      visual.card &&
      /set/i.test(visual.text || '') &&
      !/position/i.test(visual.text || '')
    )
      out.push(['n', visual.card.controller, visual.card.location === MZONE ? 1 : 0]);
    else if (visual.kind === 'fusion-summon' && visual.card)
      out.push(['f', visual.card.controller, Number(visual.code), visual.card.sequence]);
    else if (visual.kind === 'attack' && visual.card)
      out.push(['a', visual.card.controller, visual.card.sequence, visual.target ? visual.target.sequence : -1]);
    else if (visual.kind === 'lp' && visual.amount) out.push(['l', visual.player, visual.amount]);
    else if (visual.kind === 'dice') out.push(['d', visual.player, [...(visual.results || [])].map(Number)]);
    else if (visual.kind === 'coin')
      out.push(['o', visual.player, [...(visual.results || [])].map(result => (result ? 1 : 0))]);
    else if (visual.kind === 'chain' && visual.stage === 'activate' && visual.card)
      out.push(['c', visual.card.controller, Number(visual.code), cardKind(engine, visual.code)]);
    else if (
      visual.kind === 'move' &&
      visual.reason & REASON_DESTROY &&
      (visual.from?.location === MZONE || visual.from?.location === SZONE)
    )
      out.push([
        'x',
        visual.from.controller,
        Number(visual.code) || 0,
        visual.reason & REASON_BATTLE ? 1 : 0,
        visual.from.location
      ]);
    else if (visual.kind === 'move' && visual.to?.location === REMOVED && visual.from?.location !== REMOVED)
      out.push(['b', visual.from?.controller ?? visual.to.controller]);
  }
  return out;
}
// Deep equality for two board rows (JSON compare is enough: they hold only numbers and arrays).
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// decks: [{main,extra}, {main,extra}] · seats: [{id,tier},{id,tier}] (kept for the board's labels).
// No turn limit: duels run until someone wins (deck-out ends the longest ones). maxDecisions only stops a
// duel the core would loop forever (none seen), which then counts as a draw.
// lp and passives: the players' character upgrades (starting LP, signature card, relics, curses; idle-bets-model duelMods).
// The same start for a recorded duel and a Destiny Duel the player plays (idle-bets-play.js): same shuffle, seed and upgrades.
export function startDuel(engine, decks, seed, { lp = [8000, 8000], passives = '' } = {}) {
  seed >>>= 0;
  const state = engine.start(
    shuffle(decks[0].main, seed, 0),
    shuffle(decks[1].main, seed, 1),
    lp[0],
    lp[1],
    STARTING_HAND,
    seed,
    decks[0].extra || [],
    decks[1].extra || [],
    NEUTRAL_PASSIVES + (passives ? String.fromCharCode(10) + passives : '')
  );
  // Never a game replay: the engine records every duel for the replay journal (replays.js) unless this is cleared.
  engine.replayRecord = null;
  clearTimeout(engine.replaySaveTimer);
  return state;
}
// Plays the whole duel with the CPU choosing every answer (engine.auto) and returns the timeline. The engine is
// destroyed at the end; a duel that hits maxDecisions counts as a draw (winner 2, reason 3).
export function recordDuel(
  engine,
  decks,
  seats,
  seed,
  { maxDecisions = 100000, lp = [8000, 8000], passives = '' } = {}
) {
  seed >>>= 0;
  let state = startDuel(engine, decks, seed, { lp, passives });
  const frames = [];
  let last = null,
    decisions = 0;
  // Records one frame: the events since the last step, plus both board rows when they changed.
  const capture = () => {
    const newEvents = events(engine, engine.visuals.splice(0));
    const board = [boardRow(0, state), boardRow(1, state)];
    const changed = !last || !same(board, last);
    if (newEvents.length || changed) {
      frames.push(changed ? [newEvents, board] : [newEvents]);
      last = board;
    }
  };
  try {
    capture();
    while (!state.finished && decisions < maxDecisions) {
      state = engine.respond(engine.auto());
      decisions++;
      capture();
    }
    const finished = state.finished,
      winner = finished && (finished.player === 0 || finished.player === 1) ? finished.player : 2;
    return {
      v: TIMELINE_VERSION,
      seed,
      seats,
      winner,
      reason: finished ? Number(finished.reason) || 0 : 3,
      turns: state.turn,
      frames
    };
  } finally {
    try {
      engine.destroy();
    } catch {}
  }
}

// Win reasons worth a jackpot. 16/20/31/33 are the Exodia family, 21 Destiny Board.
// The "kind" of a win for payouts: exodia, destiny, deckout (reason 2), special (any other card-effect win), lp.
export const EXODIA_REASONS = [16, 20, 31, 33],
  DESTINY_REASONS = [21];
// Win reason 2 is a deck-out; card-effect wins use reasons from 16 up.
const DECK_OUT_REASON = 2;
const FIRST_EFFECT_WIN_REASON = 16;
export const winKind = timeline =>
  EXODIA_REASONS.includes(timeline.reason)
    ? 'exodia'
    : DESTINY_REASONS.includes(timeline.reason)
      ? 'destiny'
      : timeline.reason === DECK_OUT_REASON
        ? 'deckout'
        : timeline.reason >= FIRST_EFFECT_WIN_REASON
          ? 'special'
          : 'lp';
