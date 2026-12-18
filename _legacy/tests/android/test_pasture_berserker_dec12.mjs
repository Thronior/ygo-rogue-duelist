// Scapegoat Pasture with Berserker's Pact (user, 2026-12-12): the Sheep Token comes in Attack Position when the player also
// owns Berserker's Pact; without the Pact it stays in Defense Position, as the relic says.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, L } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  id = (n) => meta.cards.find((c) => c.name === n).id;
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const RUNS = {
  plain: { artifacts: ["scapegoat_pasture"] },
  pact: { artifacts: ["scapegoat_pasture", "cursed_berserkers_pact"] },
};
const scripts = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
runs=json.loads(sys.argv[1])
print(json.dumps({k:passives.script({'curses':[],'challenge_level':0,'character':0,**r}) for k,r in runs.items()}))`,
      JSON.stringify(RUNS),
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 64 << 20 },
  ),
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const WALL = Array(40).fill(id("Mountain")),
  SHEEP = 73915052;
function sheepPositions(key) {
  e.start(WALL, WALL, 8000, 8000, 5, 5, [], [], scripts[key]);
  let seen = [];
  for (let i = 0; i < 2000 && e.pending && !e.finished && e.turn <= 2; i++) {
    const m = e.pending;
    const sheep = e.query(0, L.MZONE).filter((c) => c?.code === SHEEP);
    if (sheep.length) seen = sheep.map((c) => Number(c.position));
    if (m.type === M.SELECT_IDLECMD && m.player === 0) {
      e.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      continue;
    }
    e.respond(e.auto());
  }
  assert.deepEqual(e.errors, [], key + ": no script errors");
  return seen;
}
assert.deepEqual(
  sheepPositions("plain"),
  [4],
  "Scapegoat Pasture alone: the Sheep Token is in face-up Defense Position",
);
assert.deepEqual(
  sheepPositions("pact"),
  [1],
  "Scapegoat Pasture + Berserker's Pact: the Sheep Token is in face-up Attack Position",
);
console.log(
  "PASS Scapegoat Pasture Sheep Token in Attack Position with Berserker's Pact",
);
