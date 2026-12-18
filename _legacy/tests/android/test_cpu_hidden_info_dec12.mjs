// Hidden information, Dec 12 (user: "The CPU should not be able to see any stats of facedown monsters unless they were
// turned face up before being face down again"). duel.js hides from the side deciding in auto() every card of the
// other side it has not seen: face-down field cards (FieldKnowledge), unrevealed hand cards, the Deck and Extra Deck,
// in its board reads and in the prompt's cards. Part 1: two duels that look the same to the CPU get the same CPU moves
// (as test_cpu_hidden_info_dec1, with the rules that leaked: Stop Defense; targeting a Set card).
// Part 2: a face-down card is known once it was face-up and turned face-down again, and unknown again after it left
// the field or the Deck was shuffled. CPU = player 1.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
const duel = await new MobileDuel(allCards).init([data, scripts]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
// deck: the player's Deck (10 cards of one name); cpuDeck: the CPU's Deck as a list (default 10 Kuriboh).
function field(
  body,
  {
    lp = [8000, 8000],
    deck = "Kuriboh",
    cpuDeck = Array(10).fill("Kuriboh"),
  } = {},
) {
  let s = `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,${lp[0]},0,0)\nDebug.SetPlayerInfo(1,${lp[1]},0,0)\n`;
  for (let i = 0; i < 10; i++) s += add(deck, 0, "DECK", "FACEDOWN");
  for (const n of cpuDeck) s += add(n, 1, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
}
const pass = (m) =>
  m.type === M.SELECT_CHAIN
    ? { type: 8, index: m.forced ? 0 : null }
    : m.type === M.SELECT_IDLECMD
      ? { type: 1, action: 7, index: null }
      : m.type === M.SELECT_BATTLECMD
        ? { type: 0, action: 3, index: null }
        : duel.auto(m);
const big64 = (k, v) => (typeof v === "bigint" ? String(v) : v);
function begin(body, opts, seed) {
  duel.lastEffectYes = undefined;
  duel.lastTurnedSet = undefined;
  duel.materialSet = undefined;
  if (duel.h) {
    duel.core.destroyDuel(duel.h);
    duel.h = null;
  }
  duel.start(
    [],
    [],
    opts.lp?.[0] ?? 8000,
    opts.lp?.[1] ?? 8000,
    0,
    seed,
    [],
    [],
    field(body, opts),
    0,
  );
  duel.core.startDuel(duel.h);
  duel.advance();
}
// The CPU's answers until a watched card is no longer the same hidden card (or a watched hand card left the hand).
function trace(body, opts, seed, watch) {
  begin(body, opts, seed);
  const hidden = () =>
    watch
      .map(([p, loc, seq]) => {
        const c = duel.query(p, loc)[seq];
        return c
          ? c.position & 5 && loc !== L.HAND
            ? "shown"
            : "fd" + (loc === L.HAND ? c.code : "")
          : "gone";
      })
      .join();
  const start = hidden(),
    out = [];
  for (
    let i = 0;
    i < 360 && duel.pending && !duel.finished && duel.turn <= 2;
    i++
  ) {
    const m = duel.pending;
    if (m.player === 1) {
      const r = duel.auto(m);
      out.push(`${m.type}:${JSON.stringify(r, big64)}`);
      duel.respond(r);
    } else duel.respond(pass(m));
    if (hidden() !== start) break;
  }
  return { moves: out, logs: duel.logs.slice(0, 14).reverse() };
}
const up = (n, p, seq, pos = "FACEUP_ATTACK") => add(n, p, "MZONE", pos, seq);
const setAt = (n, seq = 2) => add(n, 0, "MZONE", "FACEDOWN_DEFENSE", seq);
const back = (n, seq = 1) => add(n, 0, "SZONE", "FACEDOWN", seq);
const hand = (names, p = 1) =>
  names.map((n) => add(n, p, "HAND", "FACEDOWN")).join("");
const SETS = [
  "Kuriboh",
  "Blue-Eyes White Dragon",
  "Summoned Skull",
  "Giant Soldier of Stone",
  "Big Shield Gardna",
  "Man-Eater Bug",
  "Spirit Reaper",
  "Marshmallon",
  "Cyber Jar",
  "Dark Magician",
  "Mystic Tomato",
];
const BACK = [
  "Mirror Force",
  "Waboku",
  "Book of Moon",
  "Trap Hole",
  "Magic Cylinder",
  "Raigeki",
  "Swords of Revealing Light",
];
const scenarios = [
  // cpu2 report Dec 11: Stop Defense read the real ATK of a Set monster (a 3000 Set made the CPU keep it).
  {
    name: "Stop Defense into a Set monster",
    body: (x) =>
      up("Vorse Raider", 1, 1) + hand(["Stop Defense", "Kuriboh"]) + setAt(x),
  },
  {
    name: "Stop Defense with a weak attacker",
    body: (x) =>
      up("Celtic Guardian", 1, 1) +
      hand(["Stop Defense"]) +
      setAt(x) +
      up("Battle Ox", 0, 0, "FACEUP_DEFENSE"),
  },
  {
    name: "Nobleman of Crossout picks between two Set monsters",
    body: (x) =>
      hand(["Nobleman of Crossout"]) +
      setAt(x) +
      setAt("Giant Soldier of Stone", 4),
  },
  {
    name: "Change of Heart and a Set monster",
    body: (x) =>
      up("Battle Ox", 1, 2) +
      hand(["Change of Heart", "Creature Swap"]) +
      setAt(x) +
      up("Celtic Guardian", 0, 0),
  },
  {
    name: "Tribute to the Doomed and Spellbinding Circle",
    body: (x) =>
      hand(["Tribute to the Doomed", "Spellbinding Circle", "Kuriboh"]) +
      setAt(x) +
      up("Vorse Raider", 0, 4),
  },
  {
    name: "Book of Taiyou and Shield Crush",
    body: (x) =>
      up("Gemini Elf", 1, 1) +
      hand(["Shield Crush", "Book of Taiyou"]) +
      setAt(x),
  },
  {
    name: "Acid Trap Hole and Gravity Bind",
    body: (x) =>
      up("Vorse Raider", 1, 1) +
      hand(["Acid Trap Hole", "Gravity Bind"]) +
      setAt(x),
  },
];
let checks = 0;
const diffs = [];
const seeds = Array.from(
  { length: Number(process.env.SEEDS || 4) },
  (_, i) => 1 + i * 7919,
);
function compare(label, variants, make, watch, optsFor = () => ({})) {
  for (const seed of seeds) {
    const runs = variants.map((v) => ({
      v,
      ...trace(make(v), optsFor(v), seed, watch),
    }));
    const base = runs[0];
    for (const r of runs.slice(1)) {
      const n = Math.min(base.moves.length, r.moves.length);
      let k = 0;
      while (k < n && base.moves[k] === r.moves[k]) k++;
      if (k < n)
        diffs.push({
          label,
          seed,
          a: base.v,
          b: r.v,
          at: k,
          ma: base.moves[k],
          mb: r.moves[k],
          la: base.logs,
          lb: r.logs,
        });
      checks++;
    }
  }
}
for (const s of scenarios.filter(
  (s) => !process.env.SCENARIO || s.name.includes(process.env.SCENARIO),
)) {
  compare(`${s.name} / Set monster`, SETS, (x) => s.body(x), [[0, L.MZONE, 2]]);
  compare(
    `${s.name} / Set Spell or Trap`,
    BACK,
    (x) => s.body("Kuriboh") + back(x),
    [
      [0, L.MZONE, 2],
      [0, L.SZONE, 1],
    ],
  );
}
// Set Spells/Traps: Mystical Space Typhoon and Dust Tornado pick between two Set cards by what is public.
if (
  !process.env.SCENARIO ||
  "Set Spell or Trap targets".includes(process.env.SCENARIO)
)
  compare(
    "MST picks between two Set Spells/Traps",
    BACK,
    (x) =>
      up("Vorse Raider", 1, 1) +
      hand(["Mystical Space Typhoon", "Dust Tornado"]) +
      back(x, 1) +
      back("Waboku", 3),
    [
      [0, L.SZONE, 1],
      [0, L.SZONE, 3],
    ],
  );
if (diffs.length) {
  const seen = new Set();
  for (const d of diffs) {
    const key = d.label + d.a + d.b;
    if (seen.has(key)) continue;
    seen.add(key);
    console.log(
      `DIFF ${d.label} seed ${d.seed}: ${d.a} vs ${d.b} at move ${d.at}\n  ${d.ma}\n  ${d.mb}\n  A: ${d.la.join(" | ")}\n  B: ${d.lb.join(" | ")}`,
    );
  }
}
assert.equal(
  diffs.length,
  0,
  `${diffs.length} CPU decisions depended on hidden information`,
);
console.log(
  `ok: ${checks} hidden-information comparisons, the CPU played the same`,
);

// Part 2: what the CPU knows of a face-down card (FieldKnowledge, read through duel.js while auto() decides).
{
  begin(
    up("Vorse Raider", 1, 1) +
      setAt("Blue-Eyes White Dragon") +
      setAt("Summoned Skull", 3) +
      up("Celtic Guardian", 0, 0) +
      back("Mirror Force") +
      hand(["Raigeki"], 0),
    {},
    1,
  );
  const view = () => {
    const prev = [duel.decisionQueries, duel.decisionViewer];
    duel.decisionQueries = new Map();
    duel.decisionViewer = 1;
    try {
      return {
        mz: duel.query(0, L.MZONE),
        sz: duel.query(0, L.SZONE),
        hand: duel.query(0, L.HAND),
        deck: duel.query(0, L.DECK),
      };
    } finally {
      [duel.decisionQueries, duel.decisionViewer] = prev;
    }
  };
  let v = view();
  assert.equal(v.mz[2].code, 0, "a Set monster never seen is an unknown card");
  assert.notEqual(v.mz[2].attack, 3000, "its real ATK is not readable");
  assert.equal(
    v.sz[1].code,
    0,
    "a Set Spell/Trap never seen is an unknown card",
  );
  assert.equal(
    v.mz[0].code,
    id("Celtic Guardian"),
    "a face-up monster is public",
  );
  assert.equal(v.mz[3].code, 0);
  assert.ok(
    v.hand.every((c) => !c || c.code === 0),
    "their unrevealed hand is hidden",
  );
  assert.ok(
    v.deck.every((c) => !c || c.code === 0) &&
      v.deck.filter(Boolean).length === 10,
    "their Deck: count only",
  );
  assert.equal(
    duel.query(0, L.MZONE)[2].code,
    id("Blue-Eyes White Dragon"),
    "outside a CPU decision the engine view is unchanged",
  );
  // Book of Moon on a face-up Summoned Skull (the message only; the core still has it Set): it was face-up, so the CPU
  // remembers it face-down.
  const at = (seq, loc = L.MZONE) => ({
    controller: 0,
    location: loc,
    sequence: seq,
  });
  duel.fieldKnowledge.message(
    {
      type: M.POS_CHANGE,
      code: id("Summoned Skull"),
      ...at(3),
      prev_position: 1,
      position: 8,
    },
    M,
    L,
  );
  v = view();
  assert.equal(
    v.mz[3].code,
    id("Summoned Skull"),
    "face-up then Set again: known",
  );
  // A face-down card the CPU's own card looked at (CONFIRM_CARDS to the CPU) is known.
  duel.fieldKnowledge.message(
    {
      type: M.CONFIRM_CARDS,
      player: 1,
      cards: [{ code: id("Blue-Eyes White Dragon"), ...at(2) }],
    },
    M,
    L,
  );
  v = view();
  assert.equal(
    v.mz[2].code,
    id("Blue-Eyes White Dragon"),
    "looked at by a CPU effect: known",
  );
  assert.equal(v.mz[2].attack, 3000);
  // ... but only to the side that looked.
  const prev = [duel.decisionQueries, duel.decisionViewer];
  duel.decisionQueries = new Map();
  duel.decisionViewer = 0;
  try {
    assert.equal(
      duel.knownFieldCard(0, { ...at(2), code: 0, position: 8, unseen: true }),
      0,
    );
  } finally {
    [duel.decisionQueries, duel.decisionViewer] = prev;
  }
  // Back to the Deck (shuffled) and Set again from it: unknown again.
  duel.fieldKnowledge.message(
    {
      type: M.MOVE,
      card: id("Summoned Skull"),
      from: { ...at(3), position: 8 },
      to: { controller: 0, location: L.DECK, sequence: 0, position: 8 },
    },
    M,
    L,
  );
  duel.fieldKnowledge.message(
    {
      type: M.MOVE,
      card: id("Summoned Skull"),
      from: { controller: 0, location: L.DECK, sequence: 0, position: 8 },
      to: { ...at(3), position: 8 },
    },
    M,
    L,
  );
  v = view();
  assert.equal(
    v.mz[3].code,
    0,
    "shuffled into the Deck and Set again: unknown",
  );
  // Back to the hand and Set again: unknown again.
  duel.fieldKnowledge.message(
    {
      type: M.MOVE,
      card: id("Blue-Eyes White Dragon"),
      from: { ...at(2), position: 8 },
      to: { controller: 0, location: L.HAND, sequence: 0, position: 8 },
    },
    M,
    L,
  );
  duel.fieldKnowledge.message(
    {
      type: M.MOVE,
      card: id("Blue-Eyes White Dragon"),
      from: { controller: 0, location: L.HAND, sequence: 0, position: 8 },
      to: { ...at(2), position: 8 },
    },
    M,
    L,
  );
  v = view();
  assert.equal(v.mz[2].code, 0, "returned to the hand and Set again: unknown");
  // Set cards shuffled among themselves (Shuffle Set cards): unknown.
  duel.fieldKnowledge.message(
    {
      type: M.CONFIRM_CARDS,
      player: 1,
      cards: [{ code: id("Blue-Eyes White Dragon"), ...at(2) }],
    },
    M,
    L,
  );
  duel.fieldKnowledge.message(
    { type: M.SHUFFLE_SET_CARD, cards: [{ from: at(2), to: at(2) }] },
    M,
    L,
  );
  v = view();
  assert.equal(v.mz[2].code, 0, "Set cards shuffled: unknown");
  // A revealed hand card stays readable (Mind Crush, Ordeal); the rest of the hand does not.
  duel.revealedHands[1]["0:0"] = id("Raigeki");
  v = view();
  assert.equal(v.hand[0].code, id("Raigeki"), "a revealed hand card is known");
  console.log("ok: face-down knowledge (flip, look, shuffle, hand reveal)");
}
// Part 3: the prompt's cards. Nobleman of Crossout's target prompt lists their Set monsters with the real codes; auto()
// hides the ones never seen.
{
  begin(
    hand(["Nobleman of Crossout"]) +
      setAt("Blue-Eyes White Dragon") +
      setAt("Kuriboh", 4),
    {},
    1,
  );
  const view = duel.promptView({
    type: M.SELECT_CARD,
    player: 1,
    selects: [
      {
        controller: 0,
        location: L.MZONE,
        sequence: 2,
        position: 8,
        code: id("Blue-Eyes White Dragon"),
      },
      {
        controller: 1,
        location: L.HAND,
        sequence: 0,
        position: 8,
        code: id("Nobleman of Crossout"),
      },
    ],
  });
  assert.equal(
    view.selects[0].code,
    0,
    "their Set monster in a prompt is unknown",
  );
  assert.equal(
    view.selects[1].code,
    id("Nobleman of Crossout"),
    "own cards stay",
  );
  console.log("ok: prompt cards");
}
