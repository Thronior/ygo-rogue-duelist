// Test duels where you play both sides (Mod Maker "Test in a duel", user 2026-12-10: "allow the player to control both
// the cpu and the player when testing their cards"). The real duel is a PvP TagDuel (tag-duel.js) on this device, and the
// duel screen gets a stand-in engine, the way online PvP's second player does (mobile.js showTagDuel): it shows the side
// that has to answer now, so the board turns around when the other side acts and that side's hand shows. No CPU plays.
// Chain windows where the waiting side has nothing to chain pass at once, so the board does not turn for them.
import { MobileDuel, M, R, L } from './duel.js';
import { TagDuel, flipPerspective } from './tag-duel.js';

// Engine location -> the key of that pile in a player's snapshot (view.players[p]).
const ZONES = {
  [L.HAND]: 'hand',
  [L.MZONE]: 'monsters',
  [L.SZONE]: 'spells',
  [L.GRAVE]: 'grave',
  [L.REMOVED]: 'banished'
};
const MAX_AUTO_ANSWERS = 200; // prompts answered for the player in one go, so a loop cannot hang the screen
const FIRST_OPEN_TURN = 3; // turns 1-2 are the test duel's set-up turns (mod-test-duel.js)

// Returns { engine, real }: engine is the stand-in the duel screen draws (it copies MobileDuel's prototype), real
// is the PvP TagDuel that holds the actual duel. onTurn(seat) is called when the shown side changes.
export async function hotseatEngine(cards, onTurn) {
  const real = await new TagDuel(cards).init();
  const facade = Object.create(MobileDuel.prototype);
  Object.assign(facade, {
    tagFacade: true,
    hotseat: real,
    cards: real.cards,
    data: real.data,
    scripts: real.scripts,
    seat: 0,
    turned: false,
    visuals: [],
    view: null
  });
  // The screen's card lookup, answered from the current snapshot (the extra deck is side.extraCards).
  facade.query = (player, location) => {
    const side = facade.view.players[player];
    return location === L.EXTRA ? side.extraCards || [] : side[ZONES[location]] || [];
  };
  // Only the pile-size call the screen makes on its engine.
  facade.core = {
    duelQueryCount: (_, player, location) =>
      location === L.DECK
        ? facade.view.players[player].deck
        : location === L.EXTRA
          ? facade.view.players[player].extra
          : facade.query(player, location).length
  };
  // Closing the screen frees the real duel.
  facade.destroy = () => real.destroy();
  // The screen's automatic answers (zone placement: mobile.js autoPlacement) for the side shown now; no CPU turn uses it,
  // as the shown side always holds the prompt.
  facade.auto = () => {
    const answer = real.auto(real.pending);
    return facade.seat === 1 ? flipPerspective(answer) : answer;
  };
  // The screen's snapshot for the side that answers next (side 0 once the duel is over).
  facade.show = () => {
    // Before turn 3 (the test duel's set-up turns, mod-test-duel.js) the opponent's prompts are answered as the CPU
    // answered them in a normal test duel; yours stay yours (a start-of-duel relic's choice, say).
    for (let step = 0; step < MAX_AUTO_ANSWERS && !real.finished && real.pending; step++) {
      const message = real.pending,
        emptyChain = message.type === M.SELECT_CHAIN && !message.forced && !message.selects?.length,
        setup = (real.turn || 0) < FIRST_OPEN_TURN && message.player === 1;
      if (!emptyChain && !setup) break;
      real.respondFor(
        real.respondingSeat,
        real.responseNumber,
        emptyChain ? { type: R.SELECT_CHAIN, index: null } : flipPerspective(real.auto(message))
      );
    }
    const seat = real.finished ? 0 : (real.respondingSeat ?? facade.seat);
    facade.turned = seat !== facade.seat;
    facade.seat = seat;
    const snapshot = real.pvpSnapshot(seat),
      ui = snapshot.tag.ui,
      cues = real.visuals.splice(0);
    // The screen reads snapshot.tag as an online room's (tagUI), so it is left out here.
    delete snapshot.tag;
    facade.visuals.push(...(seat === 1 ? flipPerspective(cues) : cues));
    Object.assign(facade, ui, {
      pending: snapshot.pending,
      turn: snapshot.turn,
      phase: snapshot.phase,
      player: snapshot.player,
      lp: snapshot.lp,
      finished: snapshot.finished || null
    });
    facade.view = snapshot;
    if (facade.turned) onTurn?.(seat);
    return snapshot;
  };
  // args: as MobileDuel.start, for the PvP Tag engine.
  // Starts a one-player-per-team Tag duel in 'pvp' mode; the duel is never stored as a replay (noStore).
  facade.begin = ({ main, extra, lp, enemyLP, draw, enemyDraw, seed, passives, names }) => {
    real.startTag({
      teams: [[{ main: main[0], extra: extra[0] }], [{ main: main[1], extra: extra[1] }]],
      lp,
      enemyLP,
      draw,
      enemyDraw,
      seed,
      passives,
      names,
      mode: 'pvp'
    });
    if (real.replayRecord) real.replayRecord.noStore = true;
    return facade.show();
  };
  facade.respond = response => {
    real.respondFor(facade.seat, real.responseNumber, response);
    return facade.show();
  };
  return { engine: facade, real };
}
