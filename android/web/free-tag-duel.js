// Tag Duels in Free Duels (user, 2026-12-09; itch commenter dariken asked for an "AI partner"): you and a CPU partner
// against two CPU opponents. It is the online Tag duel's engine (tag-duel.js: EDOPro's extra duelists, one shared LP per
// team, the core's turn order and hand swaps), played on this device only like any Free Duel: mobile.js startSandbox
// starts it, and the CPU answers the partner's prompts the same way it answers the opponents'.
import { TagDuel } from './tag-duel.js';
// Tag duel played on this device only (you + CPU partner vs two CPU opponents).
export class FreeTagDuel extends TagDuel {
  // The duel screen draws it like a solo duel (there is no Tag room, tagUI), so the snapshot leaves out the room's `tag`
  // block and carries only who is acting and the four names.
  snapshot() {
    const { tag, ...state } = super.snapshot();
    state.freeTag = { activeSeats: [...this.activeSeats], names: this.tagNames };
    return state;
  }
  // True while the CPU partner holds your team's prompt: it is the team's active duelist (its turn, or the opponents'
  // turn that follows it).
  get partnerActs() {
    return !this.finished && this.pending?.player === 0 && this.activeSeats?.[0] === 1;
  }
}
// Setup decks in seat order [you, opponent 1, partner, opponent 2] (sandbox-setup.js) become the engine's two teams.
// Builds the two teams of [first duelist, second duelist] decks for the engine from the four setup decks.
// `main` can override each seat's main deck (for example a shuffled copy).
export function freeTagTeams(decks, main = decks.map(d => d.main)) {
  const duelist = seat => ({ main: [...main[seat]], extra: [...(decks[seat].extra || [])] });
  return [
    [duelist(0), duelist(2)],
    [duelist(1), duelist(3)]
  ];
}
// The characters on screen for each team's active duelist. ids: [[you, partner], [opponent 1, opponent 2]].
// Which character id is on screen for each team: the partner's portrait when activeSeats[team] is 1.
export function freeTagActive(ids, activeSeats = [0, 0]) {
  return [0, 1].map(team => ids[team][activeSeats[team] ? 1 : 0]);
}
// Random picks for the Random button and the Tag toggle: any listed character, any of its decks.
// Picks a random character id and one of its deck tiers (tier = index into decks[id]).
export function randomSeat(ids, decks, random = Math.random) {
  const id = ids[Math.floor(random() * ids.length)],
    count = decks[id]?.length || 1;
  return { id, tier: Math.floor(random() * count) };
}
