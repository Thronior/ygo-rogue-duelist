// A relic's "up to N" pick (one that can be left empty) asks before Cancel picks nothing: flag Dec 11, f8b46453, a player
// lost a run after pressing Cancel on Agents of Heaven's 0-3 Agents (user: "Yes, add a check"). mobile.js shows the question.
export function relicSkipAsks(m, M) {
  return (
    m?.player === 0 &&
    m.type === M.SELECT_CARD &&
    !!m.relic &&
    !!m.can_cancel &&
    (m.min ?? 0) === 0 &&
    m.max >= 1 &&
    m.selects?.length > 0
  );
}
