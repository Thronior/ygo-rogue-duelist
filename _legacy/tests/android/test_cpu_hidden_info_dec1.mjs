// Hidden information (Discord, Miles Parker, 2026-12-01: "does the CPU know your monsters have higher DEF than their
// listed ATK?", Rock deck with Set monsters). Two duels that look the same to the CPU must get the same CPU moves: only
// the real card behind a Set monster, a Set Spell/Trap, the player's hand or the player's Deck differs. Each scenario is
// played with every variant over many seeds; the CPU's answers are compared up to the moment the hidden card is shown
// (flipped, moved, or the turn ends). CPU = player 1; the player Sets nothing new and passes every prompt.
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
// deck: the player's Deck (10 cards) as one name, a hand variant, a field variant.
function field(body, { lp = [8000, 8000], deck = "Kuriboh" } = {}) {
  let s = `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,${lp[0]},0,0)\nDebug.SetPlayerInfo(1,${lp[1]},0,0)\n`;
  for (let i = 0; i < 10; i++)
    s +=
      add(deck, 0, "DECK", "FACEDOWN") + add("Kuriboh", 1, "DECK", "FACEDOWN");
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
// The CPU's answers in its turn until a watched card is no longer the same hidden card.
function trace(body, opts, seed, watch) {
  // Kept across duels by MobileDuel (keyed by turn and board, so only identical test boards meet it again): cleared so
  // each run starts the same.
  duel.lastEffectYes = undefined;
  duel.lastTurnedSet = undefined;
  duel.materialSet = undefined;
  // Hundreds of duels in one engine: free each one, or the core runs out of memory.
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
    field(body, opts) + (opts.lua || ""),
    0,
  );
  duel.core.startDuel(duel.h);
  duel.advance();
  // The player's first turn (the player passes; the CPU may chain) and the CPU's turn.
  const hidden = () =>
    watch
      .map(([p, loc, seq]) => {
        const c = duel.query(p, loc)[seq];
        return c && !(c.position & 5) ? "fd" : "shown";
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
  return { moves: out, logs: duel.logs.slice(0, 12).reverse() };
}
const SETS = [
  "Kuriboh",
  "Giant Soldier of Stone",
  "Big Shield Gardna",
  "Millennium Shield",
  "Mystic Tomato",
  "Labyrinth Wall",
  "Golem Sentry",
  "Marshmallon",
  "Spirit Reaper",
  "Kelbek",
  "Prickle Fairy",
  "Dark Balter the Terrible",
  "Lava Golem",
  "Cat's Ear Tribe",
  "Zoma the Spirit",
  "Reflect Bounder",
  "Yomi Ship",
  "D.D. Warrior Lady",
  "Sword Hunter",
  "Patrician of Darkness",
  "Dreamsprite",
  "Giant Rat",
  "Cyber Jar",
];
const BACK = [
  "Mirror Force",
  "Sakuretsu Armor",
  "Book of Moon",
  "Trap Hole",
  "Magic Cylinder",
  "Waboku",
  "Fissure",
];
const HANDS = [
  [],
  ["Kuriboh", "Mirror Force", "Sakuretsu Armor"],
  ["Blue-Eyes White Dragon", "Big Shield Gardna"],
  ["Raigeki", "Dark Hole", "Swords of Revealing Light"],
];
const DECKS = ["Kuriboh", "Blue-Eyes White Dragon", "Mirror Force"];
const setAt = (n, seq = 2) => add(n, 0, "MZONE", "FACEDOWN_DEFENSE", seq);
const up = (n, p, seq, pos = "FACEUP_ATTACK") => add(n, p, "MZONE", pos, seq);
const hand = (names, p = 1) =>
  names.map((n) => add(n, p, "HAND", "FACEDOWN")).join("");
// Each scenario: the CPU's side and the visible part of the player's side; `x` is the hidden card.
const scenarios = [
  {
    name: "two 1900 attackers, one Set monster",
    body: (x) => up("Gemini Elf", 1, 1) + up("Vorse Raider", 1, 2) + setAt(x),
  },
  {
    name: "piercing Spear Dragon, two Set monsters",
    body: (x) =>
      up("Spear Dragon", 1, 1) +
      up("Battle Ox", 1, 3) +
      setAt(x) +
      setAt("Kuriboh", 4),
  },
  {
    name: "Set monster beside a face-up Celtic Guardian",
    body: (x) =>
      up("Luster Dragon", 1, 1) +
      up("Celtic Guardian", 1, 3) +
      setAt(x) +
      up("Celtic Guardian", 0, 0),
  },
  {
    name: "lethal reach",
    lp: [2500, 8000],
    body: (x) =>
      up("Gemini Elf", 1, 1) +
      up("Vorse Raider", 1, 2) +
      up("Battle Ox", 1, 3) +
      setAt(x),
  },
  {
    name: "removal from hand",
    body: (x) =>
      up("Battle Ox", 1, 2) +
      hand([
        "Tribute to the Doomed",
        "Kuriboh",
        "Fissure",
        "Hammer Shot",
        "Nobleman of Crossout",
      ]) +
      setAt(x) +
      up("Celtic Guardian", 0, 0),
  },
  {
    name: "Snipe Hunter and Exiled Force",
    body: (x) =>
      up("Gemini Elf", 1, 1) +
      hand(["Snipe Hunter", "Kuriboh", "Exiled Force"]) +
      setAt(x) +
      setAt("Kuriboh", 4),
  },
  {
    name: "Mystic Swordsman LV2 and Sword Hunter in hand",
    body: (x) =>
      hand(["Mystic Swordsman LV2", "Sword Hunter", "Kuriboh"]) + setAt(x),
  },
  {
    name: "take control and Book of Moon",
    body: (x) =>
      up("Vorse Raider", 1, 2) +
      hand(["Change of Heart", "Brain Control", "Book of Moon"]) +
      setAt(x) +
      up("Luster Dragon", 0, 0),
  },
  {
    name: "Tribute Summon choice",
    body: (x) =>
      up("Kuriboh", 1, 1, "FACEUP_DEFENSE") +
      hand(["Summoned Skull", "Zombyra the Dark", "Battle Ox"]) +
      setAt(x),
  },
  {
    name: "Kycoo and Dark Balter",
    body: (x) =>
      up("Kycoo the Ghost Destroyer", 1, 1) +
      up("Dark Balter the Terrible", 1, 2) +
      setAt(x) +
      setAt("Kuriboh", 0),
  },
  {
    name: "summon into a Set monster",
    body: (x) => hand(["Gemini Elf", "Celtic Guardian", "Kuriboh"]) + setAt(x),
  },
  {
    name: "Gravity Bind",
    body: (x) =>
      up("Kuriboh", 1, 1, "FACEUP_DEFENSE") +
      add("Gravity Bind", 1, "SZONE", "FACEDOWN", 1) +
      hand(["Kuriboh"]) +
      setAt(x),
  },
  {
    name: "Lava Golem Tributes two of theirs",
    body: (x) =>
      hand(["Lava Golem"]) +
      setAt(x) +
      setAt("Kuriboh", 4) +
      up("Celtic Guardian", 0, 0),
  },
  {
    name: "Spear Dragon from hand",
    body: (x) =>
      hand(["Spear Dragon", "Battle Ox"]) + setAt(x) + setAt("Kuriboh", 4),
  },
];
let checks = 0;
const diffs = [];
const seeds = Array.from(
  { length: Number(process.env.SEEDS || 6) },
  (_, i) => 1 + i * 7919,
);
function compare(label, variants, make, opts, watch, optsFor = () => opts) {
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
      // Only the moves both duels made before the hidden card showed: a shorter trace stopped at the reveal.
      if (k < n) {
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
      }
      checks++;
    }
  }
}
// SEEDS=n (default 6) and SCENARIO=<part of a name> narrow a run.
for (const s of scenarios.filter(
  (s) => !process.env.SCENARIO || s.name.includes(process.env.SCENARIO),
)) {
  const opts = { lp: s.lp };
  compare(`${s.name} / Set monster`, SETS, (x) => s.body(x), opts, [
    [0, L.MZONE, 2],
  ]);
  compare(
    `${s.name} / Set Spell or Trap`,
    BACK,
    (x) => s.body("Kuriboh") + add(x, 0, "SZONE", "FACEDOWN", 1),
    opts,
    [
      [0, L.MZONE, 2],
      [0, L.SZONE, 1],
    ],
  );
  compare(
    `${s.name} / player's hand`,
    HANDS,
    (h) => s.body("Kuriboh") + hand(h, 0),
    opts,
    [[0, L.MZONE, 2]],
  );
  compare(
    `${s.name} / player's Deck`,
    DECKS,
    () => s.body("Kuriboh"),
    opts,
    [[0, L.MZONE, 2]],
    (d) => ({ ...opts, deck: d }),
  );
}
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
