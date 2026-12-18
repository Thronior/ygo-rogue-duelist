// Watch CPU duel and Run History replays on the real duel screen (user, 2026-12-10: "improve the animations and look of
// watching replays or cpu duels, make it look like a normal singleplayer game when it comes to the animations and
// movements of things"). The viewers (cpu-viewer.js, duel-replay-viewer.js) still own the engine and step it; each step
// goes to mobile.js's spectated-duel presenter (showTagDuel), the path room spectators use, so cards move, attack, flip
// and burst exactly as in a solo duel. This file turns the viewer's own engine into that presenter's snapshot from side 0
// (the player in a replay, the first CPU in a CPU duel) and draws the playback bar over the board.
//
// The engine itself is never put into PvP mode: its CPU logic reads that flag, and a CPU duel or replay must play out
// exactly as it did. With Reveal off, side 1's hand and face-down cards stay hidden, as in a solo duel; Reveal shows them.
import { L } from "../engine/duel.js";

// tag: a watched Tag tournament duel's {names: [[a, a's partner], [b, b's partner]], activeSeats} (cpu-viewer.js).
export function watchSnapshot(
  engine,
  state,
  {
    reveal = false,
    key = "watch",
    responseNumber = 0,
    names = ["", ""],
    tag = null,
  } = {},
) {
  const s = structuredClone(state);
  // A watcher is neutral: both duelists' Deck and Extra Deck can be opened (Xaddgx, Discord Dec 15: the second one was blocked).
  for (const p of [0, 1]) {
    s.players[p].extraCards = engine.query(p, L.EXTRA);
    s.players[p].deckCards = engine
      .query(p, L.DECK)
      .filter(Boolean)
      .map((c) => c.code)
      .sort((x, y) => x - y);
  }
  const reveals = {},
    enemy = s.players[1];
  if (reveal) {
    enemy.hand = engine.query(1, L.HAND).map((c) => c && { ...c });
    for (const c of enemy.hand)
      if (c?.code) reveals["1:" + c.sequence] = c.code;
    // "Reveal hands / sets" shows the Set cards too (Nori, Discord Dec 12: in a tournament the opponent's face-down cards
    // stayed hidden). The duel screen draws a watchRevealed Set card face up with a SET badge, on both sides.
    for (const side of s.players)
      for (const zone of ["monsters", "spells"])
        side[zone] = (side[zone] || []).map((c) =>
          c && c.code && !(c.position & 5)
            ? { ...c, rememberedCode: c.code, watchRevealed: true }
            : c,
        );
  } else {
    enemy.hand = (enemy.hand || []).map((c, sequence) =>
      c &&
      engine.handRevealed(0, {
        ...c,
        controller: 1,
        location: L.HAND,
        sequence,
      })
        ? c
        : c
          ? { code: 0 }
          : c,
    );
    for (const zone of ["monsters", "spells"]) {
      const location = zone === "monsters" ? L.MZONE : L.SZONE;
      enemy[zone] = (enemy[zone] || []).map((c) => {
        if (!c || c.position & 5) return c;
        const known = engine.knownFieldCard(0, {
          ...c,
          controller: 1,
          location,
        });
        return {
          controller: 1,
          location,
          sequence: c.sequence,
          position: c.position,
          code: known,
          rememberedCode: known,
        };
      });
    }
    enemy.banished = (enemy.banished || []).map((c) =>
      c && !(c.position & 5) ? { code: 0, position: c.position } : c,
    );
  }
  for (const [k, code] of Object.entries(engine.revealedHands?.[0] || {}))
    reveals[k] ??= code;
  s.pending = null;
  s.tag = {
    presentationDuel: key,
    activeSeats: tag ? [...tag.activeSeats] : [0, 0],
    names: tag
      ? tag.names
      : [
          [names[0], ""],
          [names[1], ""],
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
      activeChain: (engine.activeChain || []).map((c) => ({
        code: c.code,
        link: c.link,
      })),
      inDamageStep: !!engine.inDamageStep,
      selectionHint: null,
      materialSubject: null,
      attacker: null,
      logs: engine.logs,
      effect: engine.effect?.code ? { code: engine.effect.code } : null,
      resolvingChain: engine.resolvingChain || 0,
      forcedSource: engine.forcedSource || 0,
      revealedHands: [reveals, {}],
      aiModifiers: null,
    },
  };
  return s;
}

// What side 0 may see move: a card of side 1 that is not shown face up keeps its back while it travels, unless revealed.
export function watchCues(cues, reveal = false) {
  if (reveal) return cues;
  const foe = (c) => c?.controller === 1;
  return cues
    .filter((c) => c.kind !== "reveal" || c.public === true || c.audience === 0)
    .map((c) =>
      c.kind === "move" && (foe(c.from) || foe(c.to)) && !(c.to?.position & 5)
        ? { ...c, code: 0 }
        : c,
    );
}

// The pause after a step's animations, per speed (the viewers' step gaps: 1400, 700, 400 (2x, user Dec 10), 250 and 60 ms). 10x skips the
// animations themselves (watchFast), so a long duel can still be skimmed.
export const watchDelay = (speed) =>
  speed >= 1400
    ? 900
    : speed >= 700
      ? 350
      : speed >= 400
        ? 180
        : speed >= 250
          ? 80
          : 0;
export const watchFast = (speed) => speed < 250;

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
// The playback bar over the duel screen: the viewers' own controls, as before (user, Dec 10: "keep the controls the same as
// they were literally just change the animations"). Its buttons carry the viewers' data-cpu actions; extra is the
// replay's relic and curse buttons (duel-replay-viewer.js modifiersMarkup). replay: no Matchup, Restart for Replay seed.
// bracket: a tournament duel (cpu-tournament.js), whose Bracket button goes back to the bracket. A plain watched duel has no
// Matchup button: its Exit goes back to the duelist selection (Xaddgx, Discord Dec 15). skip: that duel's skip
// label; the button plays the match out at once and goes back to the bracket (user, Dec 13).
export function watchBarMarkup({
  paused,
  finished,
  status,
  speed,
  reveal,
  canBack,
  canFlag,
  replay,
  extra = "",
  bracket = false,
  skip = "",
}) {
  const speeds = [
    [1400, "0.5×"],
    [700, "1×"],
    [400, "2×"],
    [250, "3×"],
    [60, "10×"],
  ];
  return (
    `<span class="watch-status" role="status">${esc(status)}</span><div class="watch-buttons">` +
    `<button type="button" data-cpu="pause" ${finished ? "disabled" : ""}>${paused ? "Play" : "Pause"}</button>` +
    `<select data-watch-speed aria-label="Playback speed">${speeds.map(([v, l]) => `<option value="${v}" ${v === speed ? "selected" : ""}>${l}</option>`).join("")}</select>` +
    `<button type="button" data-cpu="back" ${canBack ? "" : "disabled"}>Step back</button>` +
    `<button type="button" data-cpu="step" ${finished ? "disabled" : ""}>Step</button>` +
    `<button type="button" data-cpu="reveal">${reveal ? "Hide hands / sets" : "Reveal hands / sets"}</button>` +
    `<button type="button" data-cpu="log">Log</button>` +
    (canFlag
      ? `<button type="button" data-cpu="flag">Flag behaviour</button>`
      : "") +
    `<button type="button" data-cpu="restart">${replay ? "Restart" : "Replay seed"}</button>` +
    (bracket && skip && !finished
      ? `<button type="button" data-cpu="t-skip-live">${esc(skip)}</button>`
      : "") +
    (bracket && !replay
      ? `<button type="button" data-cpu="setup">Bracket</button>`
      : "") +
    `<button type="button" data-cpu="${replay || bracket ? "exit" : "setup"}">Exit</button></div>${extra}`
  );
}
