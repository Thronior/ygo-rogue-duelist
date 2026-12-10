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

// Returns { engine, real }: engine is the stand-in the duel screen draws (it copies MobileDuel's prototype), real
// is the PvP TagDuel that holds the actual duel. onTurn(seat) is called when the shown side changes.
export async function hotseatEngine(cards, onTurn) {
  const real = await new TagDuel(cards).init();
  const f = Object.create(MobileDuel.prototype);
  Object.assign(f, {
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
  f.query = (p, loc) => {
    const side = f.view.players[p];
    return loc === L.EXTRA ? side.extraCards || [] : side[ZONES[loc]] || [];
  };
  // Only the pile-size call the screen makes on its engine.
  f.core = {
    duelQueryCount: (_, p, loc) =>
      loc === L.DECK ? f.view.players[p].deck : loc === L.EXTRA ? f.view.players[p].extra : f.query(p, loc).length
  };
  // Closing the screen frees the real duel.
  f.destroy = () => real.destroy();
  // The screen's automatic answers (zone placement: mobile.js autoPlacement) for the side shown now; no CPU turn uses it,
  // as the shown side always holds the prompt.
  f.auto = () => {
    const r = real.auto(real.pending);
    return f.seat === 1 ? flipPerspective(r) : r;
  };
  // The screen's snapshot for the side that answers next (side 0 once the duel is over).
  f.show = () => {
    // Before turn 3 (the test duel's set-up turns, mod-test-duel.js) the opponent's prompts are answered as the CPU
    // answered them in a normal test duel; yours stay yours (a start-of-duel relic's choice, say).
    for (let n = 0; n < 200 && !real.finished && real.pending; n++) {
      const m = real.pending,
        emptyChain = m.type === M.SELECT_CHAIN && !m.forced && !m.selects?.length,
        setup = (real.turn || 0) < 3 && m.player === 1;
      if (!emptyChain && !setup) break;
      real.respondFor(
        real.respondingSeat,
        real.responseNumber,
        emptyChain ? { type: R.SELECT_CHAIN, index: null } : flipPerspective(real.auto(m))
      );
    }
    const seat = real.finished ? 0 : (real.respondingSeat ?? f.seat);
    f.turned = seat !== f.seat;
    f.seat = seat;
    const s = real.pvpSnapshot(seat),
      ui = s.tag.ui,
      cues = real.visuals.splice(0);
    // The screen reads snapshot.tag as an online room's (tagUI), so it is left out here.
    delete s.tag;
    f.visuals.push(...(seat === 1 ? flipPerspective(cues) : cues));
    Object.assign(f, ui, {
      pending: s.pending,
      turn: s.turn,
      phase: s.phase,
      player: s.player,
      lp: s.lp,
      finished: s.finished || null
    });
    f.view = s;
    if (f.turned) onTurn?.(seat);
    return s;
  };
  // args: as MobileDuel.start, for the PvP Tag engine.
  // Starts a one-player-per-team Tag duel in 'pvp' mode; the duel is never stored as a replay (noStore).
  f.begin = ({ main, extra, lp, enemyLP, draw, enemyDraw, seed, passives, names }) => {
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
    return f.show();
  };
  f.respond = response => {
    real.respondFor(f.seat, real.responseNumber, response);
    return f.show();
  };
  return { engine: f, real };
}
