// Fusion Gate (user, 2026-12-13): Fusion Monsters you control gain 500 ATK, and any monster can be used as any Fusion Material
// for your Fusion Summons (relic_fusions.ANY_FUSION_MATERIAL wraps proc_fusion's material tests), run in the real core.
// Polymerization fuses Flame Swordsman (2 named materials, a Mix procedure) and Blue-Eyes Ultimate Dragon (3 of one name, a
// MixRep procedure) out of Kuribohs; without the relic Polymerization cannot even be activated. Its Standby Phase summon:
// android/test_relic_fusions.mjs. Fusion Weapon's removal and the recipe: tests/game/test_fusion_gate_dec13.py.
//   runtime/ai/node.exe android/test_fusion_gate_dec13.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, B, L } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert.ok(c, n);
    return c.id;
  };
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const scripts = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
base={'curses':[],'challenge_level':0,'character':0}
print(json.dumps({k:passives.script(dict(base,artifacts=[k] if k else []),telemetry=False) for k in ['','fusion_gate']}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
assert.notEqual(
  scripts.fusion_gate,
  scripts[""],
  "Fusion Gate has a duel script",
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const POLY = id("Polymerization"),
  KURIBOH = id("Kuriboh"),
  POT = id("Pot of Greed");
// The list's end is the top of the unshuffled Deck: the opening hand is Polymerization and Kuribohs only.
const deck = [
  ...Array(34).fill(POT),
  POLY,
  KURIBOH,
  KURIBOH,
  KURIBOH,
  KURIBOH,
  KURIBOH,
];
// Two copies in the Extra Deck: with the relic, its Standby Phase summon (empty field) takes one, Polymerization the other.
// Turn 1: activate Polymerization if it can be (answering every prompt with the core's default), then report the field.
function fuse(key, fusion) {
  e.start(
    deck,
    Array(40).fill(KURIBOH),
    8000,
    8000,
    5,
    5,
    [id(fusion), id(fusion)],
    [],
    scripts[key],
  );
  let offered = false;
  for (let i = 0; i < 2000 && e.pending && !e.finished && e.turn <= 1; i++) {
    const m = e.pending;
    if (m.type === M.SELECT_IDLECMD && m.player === 0) {
      const poly = m.activates.findIndex((c) => c.code === POLY);
      if (poly >= 0 && !offered) {
        offered = true;
        e.respond({
          type: R.SELECT_IDLECMD,
          action: I.SELECT_ACTIVATE,
          index: poly,
        });
        continue;
      }
      break;
    }
    e.respond(e.auto());
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    key + ": no script errors",
  );
  return {
    offered,
    field: e
      .query(0, L.MZONE)
      .filter(Boolean)
      .map((c) => ({ code: c.code, attack: c.attack })),
    grave: e.query(0, L.GRAVE).map((c) => c.code),
  };
}
for (const [fusion, atk, materials] of [
  ["Flame Swordsman", 1800, 2],
  ["Blue-Eyes Ultimate Dragon", 4500, 3],
]) {
  const r = fuse("fusion_gate", fusion);
  assert.ok(
    r.offered,
    `${fusion}: Polymerization can be activated with only Kuribohs`,
  );
  assert.deepEqual(
    r.field.map((c) => [c.code, c.attack]),
    [
      [id(fusion), atk + 500],
      [id(fusion), atk + 500],
    ],
    `${fusion}: the Standby Phase copy and one Fusion Summoned out of Kuribohs, each with 500 more ATK`,
  );
  assert.equal(
    r.grave.filter((c) => c === KURIBOH).length,
    materials,
    `${fusion}: it still takes ${materials} materials`,
  );
  const plain = fuse("", fusion);
  assert.ok(
    !plain.offered && plain.field.length === 0,
    `${fusion}: without the relic Kuribohs are no Fusion Materials`,
  );
}
console.log(
  "PASS Fusion Gate in the real core: any monster as any Fusion Material (Mix and MixRep), Fusion Monsters +500 ATK",
);
