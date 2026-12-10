// Used by mobile.js (scheduleAI) to record slow CPU decisions on the duel's replay record.
// Slow CPU decision report (2026-12-08). A player reported desktop "freezes": a long CPU decision blocks the main thread
// and looks like one, and nobody could tell. mobile.js scheduleAI times each engine.auto() call (one performance.now()
// pair per CPU answer, nothing per frame or inside the policy). Decisions over SLOW_MS go into a tiny per-duel record on
// the replay (record.cpuSlow, beside record.admin), so the replays and behaviour flags the player sends carry it.
// Nothing is uploaded on its own (user, 2026-12-08: "No flag, replay only"). Everything here runs only for a slow decision.
// A CPU answer slower than this many milliseconds is recorded; MAX_SLOWEST is how many of the slowest are kept.
export const SLOW_MS = 500,
  MAX_SLOWEST = 5;

// For a main-phase prompt: the action constant's name and the field of the message that lists its choices.
const IDLE_LISTS = [
  'SELECT_SUMMON:summons',
  'SELECT_SPECIAL_SUMMON:special_summons',
  'SELECT_POS_CHANGE:pos_changes',
  'SELECT_MONSTER_SET:monster_sets',
  'SELECT_SPELL_SET:spell_sets',
  'SELECT_ACTIVATE:activates'
];

// The prompt's message name (SELECT_IDLECMD), from the core's numeric enum and its reverse mapping.
export function promptKind(M, type) {
  const name = M?.[type];
  return typeof name === 'string' ? name : String(type ?? 'none');
}

// The card the prompt is about, or the card the CPU picked when the prompt itself names none.
// M, I and B are the engine's enums for messages, idle commands and battle commands; r.index points into the list
// the chosen action came from. Returns a card code, or 0 when unknown.
export function decisionCard(m, r, { M, I, B } = {}) {
  if (!m) return 0;
  const own = Number(m.code || m.card?.code) || 0;
  if (own) return own;
  if (!r || !Number.isInteger(r.index)) return 0;
  if (M && I && m.type === M.SELECT_IDLECMD) {
    for (const pair of IDLE_LISTS) {
      const [action, list] = pair.split(':');
      if (r.action === I[action]) return Number(m[list]?.[r.index]?.code) || 0;
    }
    return 0;
  }
  if (M && B && m.type === M.SELECT_BATTLECMD) {
    const list = r.action === B.SELECT_BATTLE ? m.attacks : r.action === B.SELECT_CHAIN ? m.chains : null;
    return Number(list?.[r.index]?.code) || 0;
  }
  return Number((m.selects || m.cards)?.[r.index]?.code) || 0;
}

// Adds one decision to the duel's record when it is slow. Returns the record, or null for a normal decision.
export function noteSlowDecision(record, ms, info = {}) {
  if (!record || !(ms > SLOW_MS)) return null;
  const slow = (record.cpuSlow ??= { count: 0, maxMs: 0, slowest: [] });
  const entry = {
    ms: Math.round(ms),
    kind: String(info.kind || 'none'),
    card: info.card ? String(info.card).slice(0, 80) : null,
    step: info.step ?? null,
    turn: info.turn ?? null
  };
  slow.count++;
  if (entry.ms > slow.maxMs) slow.maxMs = entry.ms;
  slow.slowest.push(entry);
  slow.slowest.sort((a, b) => b.ms - a.ms);
  if (slow.slowest.length > MAX_SLOWEST) slow.slowest.length = MAX_SLOWEST;
  return slow;
}
