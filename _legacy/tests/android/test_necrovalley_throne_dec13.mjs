// Necrovalley Throne (user, 2026-12-13): "Necrovalley" starts in the hand, as Machine King's Coating's Metalmorph, run in the
// real core. The Deck copy (added when the Deck has none) and the text: tests/game/test_necrovalley_throne_dec13.py.
//   runtime/ai/node.exe android/test_necrovalley_throne_dec13.mjs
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
print(json.dumps({k:passives.script(dict(base,artifacts=[k] if k else []),telemetry=False) for k in ['','necrovalley_throne']}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const VALLEY = id("Necrovalley"),
  SPY = id("Gravekeeper's Spy");
// Necrovalley is the first card of the list, the bottom of the unshuffled Deck: only the relic puts it in the opening hand.
const deck = [VALLEY, ...Array(39).fill(SPY)];
function hand(key) {
  e.start(deck, Array(40).fill(SPY), 8000, 8000, 5, 5, [], [], scripts[key]);
  for (
    let i = 0;
    i < 500 &&
    e.pending &&
    !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
    i++
  )
    e.respond(e.auto());
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    key + ": no script errors",
  );
  return e.query(0, L.HAND).map((c) => c.code);
}
const withRelic = hand("necrovalley_throne"),
  plain = hand("");
assert.ok(
  withRelic.includes(VALLEY),
  "Necrovalley Throne: Necrovalley starts in the hand",
);
assert.ok(
  !plain.includes(VALLEY),
  "no relic: Necrovalley stays at the bottom of the Deck",
);
assert.equal(
  withRelic.length,
  plain.length + 1,
  "it is added on top of the normal opening hand",
);
console.log(
  "PASS Necrovalley Throne in the real core: Necrovalley starts in the hand",
);
