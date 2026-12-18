// Card sleeve feats read a monster's Type as it is on the field (Princess, #bugs-and-glitches, Dec 14: with Genetic
// Override, "Control 3 Divine-Beast monsters with different names at the same time" stayed at 0/1). sleeve-metrics.js read
// the printed Type first, so Genetic Override (every Type), Faulty Printer misprints and Type-changing cards never counted
// for the Ra sleeve or the "win while you control a <Type>" sleeves (fieldRaces).
//   runtime/ai/node.exe android/test_sleeve_live_type_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, L } from "./web/duel.js";
import {
  sleeveMetricsEvent,
  observeSleeveMessage,
} from "./web/sleeve-metrics.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const RACE_DIVINE = 0x200000,
  RACE_WARRIOR = 0x1;
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};

// ---- 1. The rule, on a duel as sleeve-metrics.js sees it ------------------------------------------------------------------
{
  // Three Warriors (printed) that the core reports with every Type, as Genetic Override makes them.
  const printed = {
    1: { race: BigInt(RACE_WARRIOR), type: 0x11 },
    2: { race: BigInt(RACE_WARRIOR), type: 0x11 },
    3: { race: BigInt(RACE_WARRIOR), type: 0x11 },
  };
  const field = [1, 2, 3].map((code) => ({
    code,
    position: 1,
    race: BigInt(0x3ffffff),
  }));
  const duel = {
    data: printed,
    name: (code) => "Monster " + code,
    query: (p, loc) => (p === 0 && loc === L.MZONE ? field : []),
    lp: [8000, 8000],
  };
  observeSleeveMessage(duel, { type: M.SPSUMMONED });
  ok(
    duel.sleeveMetrics.divine === 3,
    "3 monsters treated as Divine-Beast count for the Ra sleeve",
  );
  ok(
    sleeveMetricsEvent(duel).fieldRaces & RACE_DIVINE,
    "and as a Divine-Beast you control at the end",
  );
  // Without a live Type from the core, the printed one still counts.
  const plain = {
    data: printed,
    name: (code) => "Monster " + code,
    query: (p, loc) =>
      p === 0 && loc === L.MZONE ? [{ code: 1, position: 1 }] : [],
    lp: [8000, 8000],
  };
  ok(
    sleeveMetricsEvent(plain).fieldRaces === RACE_WARRIOR,
    "printed Type when the core gives none",
  );
  // A Type changed away from Divine-Beast no longer counts as one.
  const gods = { 10000010: { race: BigInt(RACE_DIVINE), type: 0x21 } },
    changed = {
      data: gods,
      name: () => "The Winged Dragon of Ra",
      query: (p, loc) =>
        p === 0 && loc === L.MZONE
          ? [{ code: 10000010, position: 1, race: BigInt(RACE_WARRIOR) }]
          : [],
      lp: [8000, 8000],
    };
  ok(
    !(sleeveMetricsEvent(changed).fieldRaces & RACE_DIVINE),
    "a god whose Type was changed counts as its new Type",
  );
}

// ---- 2. In a real duel with Genetic Override ------------------------------------------------------------------------------
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game')\n${code}`,
    ],
    { cwd: root, maxBuffer: 1 << 26, env: { ...process.env, PYTHONUTF8: "1" } },
  ).toString();
const run = {
  curses: [],
  artifacts: ["genetic_override"],
  challenge_level: 0,
  started_at: 1765000000,
  round: 2,
  loop: 0,
};
const script = py(
  `import json,passives;print(passives.script(json.loads(${JSON.stringify(JSON.stringify(run))})))`,
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  scripts,
]);
const id = (name) => meta.cards.find((c) => c.name === name).id,
  W = id("Waboku");
const names = [
    "Celtic Guardian",
    "Mystical Elf",
    "Beaver Warrior",
    "Giant Soldier of Stone",
    "Feral Imp",
  ],
  deck = Array.from({ length: 40 }, (_, i) => id(names[i % names.length]));
e.start(deck, Array(40).fill(W), 8000, 8000, 5, 3, [], [], script);
// Each of your turns: Normal Summon a monster whose name is not on your field yet, then end the turn.
for (let i = 0; i < 3000 && e.pending && !e.finished; i++) {
  const m = e.pending;
  if (m.type === M.SELECT_IDLECMD && m.player === 0) {
    const onField = new Set(
      e
        .query(0, L.MZONE)
        .filter(Boolean)
        .map((c) => c.code),
    );
    if (onField.size >= 3) break;
    const k = (m.summons || []).findIndex((c) => !onField.has(c.code));
    e.respond(
      k >= 0
        ? { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: k }
        : { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null },
    );
    continue;
  }
  e.respond(e.auto());
}
const mine = e.query(0, L.MZONE).filter((c) => c && c.position & 5);
ok(
  new Set(mine.map((c) => c.code)).size >= 3,
  "3 different monsters on the field",
);
ok(
  mine.every((c) => !(Number(e.data[c.code].race) & RACE_DIVINE)),
  "none of them is printed Divine-Beast",
);
ok(
  mine.every((c) => Number(c.race) & RACE_DIVINE),
  "Genetic Override makes the core report them as Divine-Beast",
);
ok(sleeveMetricsEvent(e).divine >= 3, "the Ra sleeve counts them");
assert.deepEqual(e.errors || [], []);
console.log(
  `PASS ${checks} checks: card sleeve feats count the Type a monster has on the field (Genetic Override)`,
);
