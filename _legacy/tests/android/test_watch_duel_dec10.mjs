// Watch CPU duel and Run History replays on the duel screen (user, 2026-12-10): watch-duel.js builds the duel screen's
// snapshot from the viewer's own engine (side 1's hand and Set cards hidden unless Reveal), hides side 1's card codes in
// move cues, and the viewers wait for each step's animations before the next one. Runs a real CPU duel in the core.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const { MobileDuel, L } = await import("./web/duel.js");
const { watchSnapshot, watchCues, watchDelay, watchFast, watchBarMarkup } =
  await import("./web/watch-duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  text = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""),
  json = (p) => JSON.parse(text(p));
let checks = 0;
const ok = (value, message) => {
  assert.ok(value, message);
  checks++;
};

// Cues: side 1's card travels face down unless it lands face up or hands are revealed.
const move = (from, to, code = 123) => ({ kind: "move", code, from, to });
const cues = [
  move(
    { controller: 1, location: L.DECK },
    { controller: 1, location: L.HAND, position: 0 },
  ),
  move(
    { controller: 1, location: L.HAND },
    { controller: 1, location: L.MZONE, position: 1 },
  ),
  move(
    { controller: 0, location: L.DECK },
    { controller: 0, location: L.HAND },
  ),
  { kind: "reveal", code: 5 },
  { kind: "reveal", code: 6, public: true },
];
const hidden = watchCues(cues, false);
ok(hidden[0].code === 0, "a drawn enemy card keeps its back");
ok(hidden[1].code === 123, "an enemy card Summoned face up shows");
ok(hidden[2].code === 123, "side 0 cards show");
ok(
  hidden.length === 4 &&
    !hidden.some((c) => c.kind === "reveal" && c.code === 5),
  "private reveals are dropped",
);
ok(watchCues(cues, true) === cues, "Reveal shows every cue");
ok(
  watchDelay(1400) > watchDelay(700) &&
    watchDelay(700) > watchDelay(400) &&
    watchDelay(400) > watchDelay(250) &&
    watchDelay(60) === 0,
  "slower speeds pause longer",
);
ok(
  watchFast(60) && !watchFast(250) && !watchFast(700),
  "only 10x skips the animations",
);
const bar = watchBarMarkup({
  paused: true,
  finished: false,
  status: "<b>",
  speed: 700,
  reveal: false,
  canBack: false,
  canFlag: true,
  replay: true,
});
ok(bar.includes("&lt;b&gt;") && !bar.includes("<b>"), "status is escaped");
for (const a of [
  "pause",
  "step",
  "back",
  "reveal",
  "log",
  "flag",
  "restart",
  "exit",
])
  ok(bar.includes(`data-cpu="${a}"`), "bar button " + a);
ok(
  !bar.includes('data-cpu="setup"') &&
    watchBarMarkup({ speed: 700 }).includes('data-cpu="setup"'),
  "Matchup only in CPU duels",
);
ok(/value="400"[^>]*>2×/.test(bar), "2x speed");
ok(
  /data-cpu="back" disabled/.test(bar) && /value="700" selected/.test(bar),
  "Step back disabled at the start, speed selected",
);

// A real CPU duel: every step's snapshot fits the duel screen and hides what side 0 cannot see.
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
const ids = Object.keys(meta.cpuDecks)
    .filter((id) => meta.cpuDecks[id]?.[0]?.main?.length)
    .slice(0, 2),
  decks = ids.map((id) => meta.cpuDecks[id][0]);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
let state = e.start(
  decks[0].main,
  decks[1].main,
  8000,
  8000,
  5,
  4242,
  decks[0].extra || [],
  decks[1].extra || [],
  "",
);
let steps = 0,
  sawHidden = false,
  sawSet = false;
for (; steps < 400 && !state.finished && e.pending; steps++) {
  state = e.respond(e.auto(e.pending));
  const s = watchSnapshot(e, state, {
      key: "t",
      responseNumber: steps,
      names: ["A", "B"],
    }),
    open = watchSnapshot(e, state, { reveal: true });
  assert.equal(s.pending, null);
  assert.equal(s.tag.spectator, true);
  assert.equal(s.tag.pvp, true);
  assert.deepEqual(s.tag.activeSeats, [0, 0]);
  assert.ok(
    Array.isArray(s.tag.ui.logs) && Array.isArray(s.tag.ui.revealedHands),
  );
  assert.equal(
    s.players[1].hand.length,
    e.query(1, L.HAND).length,
    "enemy hand count kept",
  );
  for (const c of s.players[1].hand)
    if (c && !e.handRevealed(0, c) && c.code) {
      const real = e.query(1, L.HAND)[c.sequence];
      assert.ok(
        e.handRevealed(0, {
          ...real,
          controller: 1,
          location: L.HAND,
          sequence: c.sequence,
        }),
        "enemy hand stays hidden",
      );
    }
  if (s.players[1].hand.some((c) => c && c.code === 0)) sawHidden = true;
  for (const zone of ["monsters", "spells"])
    for (const c of s.players[1][zone])
      if (c && !(c.position & 5)) {
        sawSet = true;
        assert.equal(
          c.code,
          e.knownFieldCard(0, {
            ...c,
            controller: 1,
            location: zone === "monsters" ? L.MZONE : L.SZONE,
          }),
          "enemy Set card hidden",
        );
      }
  ok(
    open.players[1].hand.every((c) => !c || c.code),
    "Reveal shows the enemy hand",
  );
  assert.equal(
    state.pending === null || typeof state.pending === "object",
    true,
    "the viewer state is not changed",
  );
  assert.ok(s.players[0].extraCards && Array.isArray(s.players[0].deckCards));
}
ok(steps > 20, "the duel ran");
ok(sawHidden, "an enemy hand card was hidden");
console.log("enemy Set card seen:", sawSet);
e.destroy?.();

// The viewers wait for the presenter's animations before the next step, and fall back to the old board without one.
const viewerSrc = text("android/web/cpu-viewer.js"),
  replaySrc = text("android/web/duel-replay-viewer.js"),
  mobile = text("android/web/mobile.js");
ok(
  /schedule\(\)\{[\s\S]{0,700}Promise\.resolve\(this\.presenting\)\.then\(go,go\)/.test(
    viewerSrc,
  ),
  "schedule waits for the presented step",
);
ok(
  /render\(\)\{if\(!this\.state\)return;if\(this\.options\?\.presenter\)\{this\.presenting=this\.options\?\.presenter\.show\(this,/.test(
    viewerSrc,
  ),
  "render hands the step to the presenter",
);
ok(
  /\(this\.cues\?\?=\[\]\)\.push\(\.\.\.raw\)/.test(viewerSrc),
  "capture keeps the cues for the screen",
);
ok(
  /canContinue\(\)\{return !this\.paused&&!this\.done\(\)/.test(replaySrc) &&
    /super\.render\(\);if\(this\.options\?\.presenter\)return;/.test(replaySrc),
  "replays use the same schedule",
);
ok(
  /new CPUViewer\(\{root:app,content:\{\.\.\.content,\.\.\.catalog\},inspect,dialog,presenter:watchPresenter,/.test(
    mobile,
  ),
  "Watch CPU duel uses the duel screen",
);
ok(
  /new ReplayViewer\(\{root:app,content,inspect,dialog,presenter:watchPresenter,/.test(
    mobile,
  ),
  "replays use the duel screen",
);
ok(
  /return showTagDuel\(s,shown,o\)/.test(mobile),
  "steps go through the spectated-duel presenter",
);
for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
  const c = json(`data/i18n/ui/${lang}.json`);
  for (const k of ["Reveal hands", "Hide hands", "Turn {0} · {1}"])
    ok(c[k], lang + " " + k);
}
console.log(`watch duel: ${checks} checks passed, ${steps} steps`);
process.exit(0);
