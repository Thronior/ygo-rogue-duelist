// Watch CPU duel and Run History replays on the real duel screen (user, 2026-12-10: "improve the animations and look of
// watching replays or cpu duels, make it look like a normal singleplayer game when it comes to the animations and
// movements of things"). The viewers (cpu-viewer.js, duel-replay-viewer.js) still own the engine and step it; each step
// goes to mobile.js's spectated-duel presenter (showTagDuel), the path room spectators use, so cards move, attack, flip
// and burst exactly as in a solo duel. This file turns the viewer's own engine into that presenter's snapshot from side 0
// (the player in a replay, the first CPU in a CPU duel) and draws the playback bar over the board.
//
// The engine itself is never put into PvP mode: its CPU logic reads that flag, and a CPU duel or replay must play out
// exactly as it did. With Reveal off, side 1's hand and face-down cards stay hidden, as in a solo duel; Reveal shows them.
import { L } from './duel.js';

// Builds the duel state the spectator presenter draws, from side 0's point of view. `engine` is the viewer's engine,
// `state` its public state, `key` names this duel for the presenter, `names` the two duelists' names.
// Position bit 5 below is POS_FACEUP (face-up Attack | Defense): a card without it is face-down.
export function watchSnapshot(
  engine,
  state,
  { reveal = false, key = 'watch', responseNumber = 0, names = ['', ''] } = {}
) {
  const s = structuredClone(state);
  s.players[0].extraCards = engine.query(0, L.EXTRA);
  s.players[0].deckCards = engine
    .query(0, L.DECK)
    .filter(Boolean)
    .map(c => c.code)
    .sort((x, y) => x - y);
  const reveals = {},
    enemy = s.players[1];
  if (reveal) {
    enemy.hand = engine.query(1, L.HAND).map(c => c && { ...c });
    for (const c of enemy.hand) if (c?.code) reveals['1:' + c.sequence] = c.code;
  } else {
    enemy.hand = (enemy.hand || []).map((c, sequence) =>
      c && engine.handRevealed(0, { ...c, controller: 1, location: L.HAND, sequence }) ? c : c ? { code: 0 } : c
    );
    for (const zone of ['monsters', 'spells']) {
      const location = zone === 'monsters' ? L.MZONE : L.SZONE;
      enemy[zone] = (enemy[zone] || []).map(c => {
        if (!c || c.position & 5) return c;
        const known = engine.knownFieldCard(0, { ...c, controller: 1, location });
        return {
          controller: 1,
          location,
          sequence: c.sequence,
          position: c.position,
          code: known,
          rememberedCode: known
        };
      });
    }
    enemy.banished = (enemy.banished || []).map(c => (c && !(c.position & 5) ? { code: 0, position: c.position } : c));
  }
  for (const [k, code] of Object.entries(engine.revealedHands?.[0] || {})) reveals[k] ??= code;
  s.pending = null;
  s.tag = {
    presentationDuel: key,
    activeSeats: [0, 0],
    names: [
      [names[0], ''],
      [names[1], '']
    ],
    responseNumber,
    pvp: true,
    localSeat: 0,
    spectator: true,
    canRespond: false,
    waitingForPartner: false,
    waitingForOpponent: false,
    ui: {
      chainDepth: engine.chainDepth,
      activeChain: (engine.activeChain || []).map(c => ({ code: c.code, link: c.link })),
      inDamageStep: !!engine.inDamageStep,
      selectionHint: null,
      materialSubject: null,
      attacker: null,
      logs: engine.logs,
      effect: engine.effect?.code ? { code: engine.effect.code } : null,
      resolvingChain: engine.resolvingChain || 0,
      forcedSource: engine.forcedSource || 0,
      revealedHands: [reveals, {}],
      aiModifiers: null
    }
  };
  return s;
}

// What side 0 may see move: a card of side 1 that is not shown face up keeps its back while it travels, unless revealed.
// Filters the animation cues like watchSnapshot hides cards: unless Reveal is on, a side-1 card moving to a place where it is
// not face up is drawn as a card back (code 0), and private reveal cues are dropped.
export function watchCues(cues, reveal = false) {
  if (reveal) return cues;
  const foe = c => c?.controller === 1;
  return cues
    .filter(c => c.kind !== 'reveal' || c.public === true || c.audience === 0)
    .map(c => (c.kind === 'move' && (foe(c.from) || foe(c.to)) && !(c.to?.position & 5) ? { ...c, code: 0 } : c));
}

// The pause after a step's animations, per speed (the viewers' step gaps: 1400, 700, 400 (2x, user Dec 10), 250 and 60 ms). 10x skips the
// animations themselves (watchFast), so a long duel can still be skimmed.
export const watchDelay = speed =>
  speed >= 1400 ? 900 : speed >= 700 ? 350 : speed >= 400 ? 180 : speed >= 250 ? 80 : 0;
// At 10x (step gap 60 ms) the animations are skipped.
export const watchFast = speed => speed < 250;

// Escapes text for HTML.
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
// The playback bar over the duel screen: the viewers' own controls, as before (user, Dec 10: "keep the controls the same as
// they were literally just change the animations"). Its buttons carry the viewers' data-cpu actions; extra is the
// replay's relic and curse buttons (duel-replay-viewer.js modifiersMarkup). replay: no Matchup, Restart for Replay seed.
// bracket: a tournament duel (cpu-tournament.js), whose Matchup button goes back to the bracket.
// HTML of the playback bar from the viewer's current state.
export function watchBarMarkup({
  paused,
  finished,
  status,
  speed,
  reveal,
  canBack,
  canFlag,
  replay,
  extra = '',
  bracket = false
}) {
  // [step gap in ms, label]: a smaller gap is faster.
  const speeds = [
    [1400, '0.5×'],
    [700, '1×'],
    [400, '2×'],
    [250, '3×'],
    [60, '10×']
  ];
  return (
    `<span class="watch-status" role="status">${esc(status)}</span><div class="watch-buttons">` +
    `<button type="button" data-cpu="pause" ${finished ? 'disabled' : ''}>${paused ? 'Play' : 'Pause'}</button>` +
    `<select data-watch-speed aria-label="Playback speed">${speeds.map(([v, l]) => `<option value="${v}" ${v === speed ? 'selected' : ''}>${l}</option>`).join('')}</select>` +
    `<button type="button" data-cpu="back" ${canBack ? '' : 'disabled'}>Step back</button>` +
    `<button type="button" data-cpu="step" ${finished ? 'disabled' : ''}>Step</button>` +
    `<button type="button" data-cpu="reveal">${reveal ? 'Hide hands / sets' : 'Reveal hands / sets'}</button>` +
    `<button type="button" data-cpu="log">Log</button>` +
    (canFlag ? `<button type="button" data-cpu="flag">Flag behaviour</button>` : '') +
    `<button type="button" data-cpu="restart">${replay ? 'Restart' : 'Replay seed'}</button>` +
    (replay ? '' : `<button type="button" data-cpu="setup">${bracket ? 'Bracket' : 'Matchup'}</button>`) +
    `<button type="button" data-cpu="exit">Exit</button></div>${extra}`
  );
}
