// Used by mobile.js (it supplies the backend call), collector-ui.js and tag-session.js (they report finished duels).
// Online wins and losses for Stats → Device stats → Online (Discord Dec 9, mango: online, Draft and Tag wins were not
// tracked anywhere). One win or loss per finished duel for the local player's side; a 2v2 team result counts for both
// partners. Spectating, Free Duels, solo runs and replays never come through here.
// Each result carries a key (mode, room code, duel number and end time or seed). The backend's online-result command
// (storage.add_online_results) remembers the keys in the profile, so a reconnect, a reload or a repeated poll of the
// same room never counts a duel twice; the set below only spares the backend repeated calls in one session.
import { teamOf, roomSize } from './collector-rules.js';

// Mode key -> label for the Device stats page. The keys are saved in profile.online_record, so they must not change.
export const ONLINE_MODES = Object.freeze([
  ['tag', 'Tag Duels'],
  ['tag-finale', 'Tag Duels: final duel'],
  ['draft', 'Draft Duels (1v1)'],
  ['draft-2v2', 'Draft Duels (2v2)'],
  ['collector', 'Ultimate Collector']
]);
// Keys already handed to the backend in this session.
const sent = new Set();
let sink = null;
// mobile.js hands in the backend call (command('online-result', entries)).
export function setOnlineResultSink(fn) {
  sink = typeof fn === 'function' ? fn : null;
}
// Sends results whose key is new. Returns how many were sent; a failed call forgets the keys so a retry can send them.
export function noteOnlineResults(entries) {
  const fresh = (entries || []).filter(e => e && typeof e.key === 'string' && !sent.has(e.key));
  if (!fresh.length || !sink) return 0;
  for (const e of fresh) sent.add(e.key);
  try {
    Promise.resolve(sink(fresh)).catch(error => {
      for (const e of fresh) sent.delete(e.key);
      console.warn('Online stats:', error?.message || error);
    });
  } catch (error) {
    for (const e of fresh) sent.delete(e.key);
  }
  return fresh.length;
}
// A Draft or Ultimate Collector reply ({room, seat}) from collector-ui.js / draft-ui.js accept(). room.games lists every
// finished duel (winner = team, 2 = draw; draws are not counted). A match that ends while a duel is still running
// (a player leaves, surrenders the match, runs out of disconnect time or, in Draft, out of turn time) counts that duel
// for the side the server names the winner. A room cancelled before its first duel, or ended with no winner, counts
// nothing.
// Turns a finished Draft / Ultimate Collector room into result entries for the local seat.
export function roomResults(draft, result) {
  const r = result?.room,
    seat = result?.seat;
  if (
    !r ||
    typeof r.code !== 'string' ||
    r.cancelled ||
    !Number.isInteger(seat) ||
    seat < 0 ||
    !Array.isArray(r.players) ||
    seat >= r.players.length ||
    r.players.length !== roomSize(r)
  )
    return [];
  const mode = draft ? (r.size === 4 ? 'draft-2v2' : 'draft') : 'collector',
    team = teamOf(r, seat),
    games = Array.isArray(r.games) ? r.games : [],
    out = [];
  for (const g of games)
    if (g && (g.winner === 0 || g.winner === 1))
      out.push({ mode, key: `${mode}:${r.code}:${g.game}:${g.at || 0}`, won: g.winner === team });
  if (
    r.phase === 'complete' &&
    (r.winner === 0 || r.winner === 1) &&
    r.game > 0 &&
    !games.some(g => g?.game === r.game)
  )
    out.push({ mode, key: `${mode}:${r.code}:${r.game}:end:${r.seed || 0}`, won: r.winner === team });
  return out;
}
// Counts a Draft or Ultimate Collector room's finished games (draft: true for Draft).
export const noteRoomResults = (draft, result) => noteOnlineResults(roomResults(draft, result));
// A Tag duel (tag-session.js): winner is the engine player. Against the CPU player 0 is the team; in the final duel
// between the partners the engine player is the seat.
// One Tag duel result; the key (room code + seed) keeps a repeated report from counting twice.
export function noteTagResult({ code, seed, pvp, seat, winner }) {
  if (!code || seed == null || (winner !== 0 && winner !== 1)) return 0;
  return noteOnlineResults([
    { mode: pvp ? 'tag-finale' : 'tag', key: `tag:${code}:${seed}`, won: pvp ? winner === seat : winner === 0 }
  ]);
}
// Device stats tab. record: profile.online_record {mode: {w, l}}.
// The Stats page block; the percent is wins over finished duels.
export function onlineRecordMarkup(record, esc = s => String(s)) {
  const rows = ONLINE_MODES.map(([mode, label]) => {
    const t = record?.[mode] || {},
      w = Math.max(0, t.w | 0),
      l = Math.max(0, t.l | 0);
    return { label, w, l };
  }).filter(t => t.w + t.l > 0);
  const intro =
    '<h2>Online duels</h2><p>Wins and losses in online duels on this device. Every finished duel counts once; watching a room never counts.</p>';
  if (!rows.length) return intro + '<p>No online duels yet.</p>';
  return (
    intro +
    `<div class="opponent-record-grid online-record-grid">${rows.map(t => `<article class="opponent-record online-record"><b>${esc(t.label)}</b><span><em class="cs-w">${t.w}</em> W · <em class="cs-l">${t.l}</em> L</span><small>${Math.round((100 * t.w) / (t.w + t.l))}% win rate</small></article>`).join('')}</div>`
  );
}
