// Free Duels Tag Duel and Random button (user, 2026-12-09). Checks the setup screen (Tag Duel switch and Random beside
// Exit / Deck editor, four seats with a random partner and second opponent, what Duel sends), then plays Tag Duels on
// the real core with FreeTagDuel the way mobile.js does: the CPU answers the opponents and, while it is the team's
// active duelist, your partner; the duel screen gets no Tag room block. Run with Node 24 from the android folder.
import fs from "node:fs";
import assert from "node:assert/strict";
const el = () => ({
  style: {},
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  setAttribute() {},
  addEventListener() {},
  removeEventListener() {},
  appendChild() {},
  append() {},
  querySelector: () => null,
  querySelectorAll: () => [],
  dataset: {},
});
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.document ??= {
  createElement: el,
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  body: el(),
  documentElement: el(),
};
globalThis.Audio ??= class {
  play() {
    return Promise.resolve();
  }
  pause() {}
};
globalThis.Image ??= class {};
globalThis.navigator ??= {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const store = {};
globalThis.localStorage ??= {
  getItem: (k) => store[k] ?? null,
  setItem: (k, v) => {
    store[k] = String(v);
  },
  removeItem: (k) => {
    delete store[k];
  },
};
const { SandboxSetup, loadSandboxSetup } =
  await import("./web/sandbox-setup.js");
const { FreeTagDuel, freeTagTeams, freeTagActive, randomSeat } =
  await import("./web/free-tag-duel.js");
const { M, R, I, L } = await import("./web/duel.js");
const read = (n) =>
    JSON.parse(
      fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url)),
    ),
  meta = read("content");

// ---- Setup screen ----
const deck = (label, card) => ({
  label,
  main: Array(20).fill(card),
  extra: [],
});
const content = {
  characters: {
    3: { name: "A", sprite: "a.png" },
    5: { name: "B", sprite: "b.png" },
    7: { name: "C", sprite: "c.png", ultimate_collector: true },
    9: { name: "D", sprite: "d.png" },
  },
  cpuDecks: {
    3: [deck("Tier 1", 1)],
    5: [deck("Tier 1", 2), deck("Tier 2", 3)],
    7: [deck("Tier 1", 4)],
    9: [deck("Tier 1", 5)],
  },
  sandboxRelics: ["r1"],
  artifacts: { r1: ["Relic", "x", "Effect"] },
  artifactInfo: {},
};
const root = { innerHTML: "", addEventListener() {}, removeEventListener() {} };
let sent = null;
const make = (initial) =>
  new SandboxSetup({
    root,
    content,
    inspect() {},
    dialog(title, body) {
      throw Error(title + ": " + body);
    },
    onExit() {},
    initial,
    onDuel: (setup) => {
      sent = setup;
    },
  });
let s = make(null);
assert.match(
  root.innerHTML,
  /<header><button data-cpu="editor">Deck editor<\/button><button class="sandbox-tag-toggle" data-cpu="tag" role="switch" aria-checked="false">/,
  "Tag Duel switch sits right after Deck editor, off by default",
);
assert.match(
  root.innerHTML,
  /<button class="cpu-exit" data-cpu="exit" aria-label="Exit" title="Exit">×<\/button><\/header>/,
  "Exit is a cross at the far right of the header (user, 2026-12-11)",
);
assert.match(
  root.innerHTML,
  /data-cpu="random"[^>]*>.*<span>Random<\/span><\/button><button class="cpu-exit"[^>]*>×<\/button><\/header>/s,
  "Random button in the header",
);
assert.equal(
  (root.innerHTML.match(/data-cpu="side"/g) || []).length,
  2,
  "two seats in a plain Free Duel",
);
await s.action("start");
assert.equal(sent.tag, undefined);
assert.equal(sent.decks.length, 2);
assert.equal(sent.characters.length, 2);
s.characters[0] = 3;
// Tag Duel on: four seats (You, Partner, Opponent 1, Opponent 2), partner and second opponent random and valid.
await s.action("tag");
assert.equal(s.tag, true);
assert.match(root.innerHTML, /aria-checked="true"/);
const tabs = [
  ...root.innerHTML.matchAll(
    /data-cpu="side" data-side="(\d)"[^>]*><small>([^<]+)<\/small>/g,
  ),
].map((m) => [+m[1], m[2]]);
assert.deepEqual(tabs, [
  [0, "You"],
  [2, "Partner"],
  [1, "Opponent 1"],
  [3, "Opponent 2"],
]);
assert.match(root.innerHTML, /cpu-side-tabs cpu-side-tabs-four/);
for (const p of [2, 3])
  assert(
    s.ids.includes(s.characters[p]) &&
      s.tiers[p] < content.cpuDecks[s.characters[p]].length,
    "seat " + p + " gets a deck",
  );
assert.match(root.innerHTML, /8,000 LP per team · Nothing is saved/);
assert.match(root.innerHTML, /<h3>Team relics<\/h3>/);
assert.equal(loadSandboxSetup().tag, true, "the switch is remembered");
// Partner pick works like the opponent pick: choose the seat's tab, then a character and tier.
await s.action("side", { dataset: { side: "2" } });
await s.action("character", { dataset: { id: "9" } });
assert.equal(s.characters[2], 9);
assert.equal(s.characters[0], 3);
await s.action("start");
assert.equal(sent.tag, true);
assert.deepEqual(
  sent.characters,
  [3, s.characters[1], 9, s.characters[3]],
  "seat order: you, opponent 1, partner, opponent 2",
);
assert.equal(sent.decks.length, 4);
assert.deepEqual(sent.decks[2].main, content.cpuDecks[9][0].main);
assert.equal(sent.relics.length, 2);
// Random: every seat but yours, any character and deck.
const realRandom = Math.random;
let n = 0;
const rolls = [0.9, 0.6, 0.1, 0.5, 0.4, 0.99];
Math.random = () => rolls[n++ % rolls.length];
try {
  await s.action("random");
} finally {
  Math.random = realRandom;
}
assert.equal(s.characters[0], 3, "Random leaves your seat alone");
// Seats roll in tab order: partner, opponent 1, opponent 2.
assert.deepEqual(
  [1, 2, 3].map((p) => s.characters[p]),
  [3, 9, 5],
);
assert.deepEqual(
  [1, 2, 3].map((p) => s.tiers[p]),
  [0, 0, 1],
);
assert.notEqual(s.editSide, 0, "Random shows an opponent seat");
// Off again: back to a two-seat duel; a partner seat being edited falls back to yours.
await s.action("side", { dataset: { side: "2" } });
await s.action("tag");
assert.equal(s.tag, false);
assert.equal(s.editSide, 0);
await s.action("start");
assert.equal(sent.tag, undefined);
assert.equal(sent.decks.length, 2);
// Random in a plain Free Duel changes only the opponent.
const before = s.characters[0];
Math.random = () => 0.3;
try {
  await s.action("random");
} finally {
  Math.random = realRandom;
}
assert.equal(s.characters[0], before);
assert.equal(s.editSide, 1);
// Reopening keeps the Tag Duel and its four seats.
await s.action("tag");
s.destroy();
s = make(loadSandboxSetup());
assert.equal(s.tag, true);
assert.equal(s.characters[2], 9);
await s.action("start");
assert.equal(sent.decks.length, 4);
s.destroy();
// randomSeat stays inside the lists.
for (let i = 0; i < 50; i++) {
  const r = randomSeat([3, 5], content.cpuDecks);
  assert([3, 5].includes(r.id) && r.tier < content.cpuDecks[r.id].length);
}
console.log(
  "PASS Free Duels setup: Tag Duel switch and Random beside Exit / Deck editor, four seats, random partner, remembered",
);

// ---- Duel ----
assert.deepEqual(
  freeTagTeams([
    { main: [1], extra: [9] },
    { main: [2] },
    { main: [3] },
    { main: [4] },
  ]),
  [
    [
      { main: [1], extra: [9] },
      { main: [3], extra: [] },
    ],
    [
      { main: [2], extra: [] },
      { main: [4], extra: [] },
    ],
  ],
);
assert.deepEqual(
  freeTagActive(
    [
      [10, 12],
      [11, 13],
    ],
    [1, 0],
  ),
  [12, 11],
);
const decks = meta.cpuWatchDecks || meta.cpuDecks,
  ids = Object.keys(decks)
    .map(Number)
    .filter((id) => decks[id]?.[0]?.main?.length >= 20);
const data = [read("engine-data"), read("scripts")];
let partnerMoves = 0,
  partnerTurns = 0,
  finished = 0;
for (const seed of [11, 29, 4242]) {
  const pick = (k) => decks[ids[(seed * 7 + k * 13) % ids.length]][0],
    setup = [0, 1, 2, 3].map((k) => ({
      main: [...pick(k).main],
      extra: [...(pick(k).extra || [])],
    }));
  const e = await new FreeTagDuel([
    ...meta.cards,
    ...(meta.tokenCards || []),
  ]).init(data);
  try {
    let state = e.startTag({
      teams: freeTagTeams(setup),
      lp: 8000,
      enemyLP: 8000,
      draw: 5,
      enemyDraw: 5,
      seed,
      passives: "-- SHADOW_RUN_RNG 2",
      names: [
        ["You", "Partner"],
        ["Opponent 1", "Opponent 2"],
      ],
      mode: "tag",
    });
    assert.deepEqual(e.humanSeats, [0]);
    for (let i = 0; i < 4000 && !e.finished; i++) {
      assert.equal(
        state.tag,
        undefined,
        "the duel screen gets no Tag room block",
      );
      assert(state.freeTag?.names && state.freeTag.activeSeats.length === 2);
      const m = e.pending;
      assert(m, "a prompt while the duel runs");
      if (e.partnerActs) {
        partnerMoves++;
        if (m.type === M.SELECT_IDLECMD && e.player === 0) partnerTurns++;
      }
      // Your own turns end at once here (the screen asks you); every other prompt is the CPU's, partner included.
      const mine = m.player === 0 && !e.partnerActs;
      state = e.respond(
        mine && m.type === M.SELECT_IDLECMD && m.can_ep
          ? { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null }
          : e.auto(m),
      );
    }
    assert(e.finished, "seed " + seed + ": the duel ends");
    finished++;
    assert.deepEqual(e.errors, [], "no core script errors");
  } finally {
    e.destroy();
  }
}
assert(partnerTurns > 2, "the CPU partner plays its own turns");
assert(partnerMoves > partnerTurns);
console.log(
  `PASS Free Duels Tag Duel on the real core: ${finished} duels finished, partner answered ${partnerMoves} prompts over ${partnerTurns} main-phase choices, no Tag room block`,
);

// ---- mobile.js wiring ----
const mobile = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
assert.match(
  mobile,
  /async function respond\(response\)\{if\(inspectionPaused\(\)\)return;if\(sandbox\?\.tag&&engine\?\.partnerActs&&!partnerAnswer\)return;/,
  "you cannot answer for your partner",
);
assert.match(
  mobile,
  /if\(sandbox\?\.tag&&engine\?\.partnerActs\)return schedulePartner\(\);/,
  "the CPU answers for your partner",
);
assert.match(
  mobile,
  /if\(engine instanceof FreeTagDuel\)engine=null;/,
  "a Tag engine never carries into the next duel",
);
assert.match(
  mobile,
  /!lesson&&!sandbox&&statsRequest\.value/,
  "Free Duels stay out of stats",
);
console.log(
  "PASS mobile.js: partner prompts go to the CPU, never to you; the Tag engine is dropped after the duel",
);
