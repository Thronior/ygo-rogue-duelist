// Earth Dragon Alaba, Discord Dec 15: a relic "If" block "its Level is N or lower" next to "its Level is N or higher".
//   runtime/ai/node.exe tools/tests/test_relic_level_at_most_dec15c.mjs
// The block also runs in real duels in test_mod_relic_blocks.mjs.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const out = execFileSync(
  path.join(ROOT, "python/python.exe"),
  [
    "-c",
    String.raw`
import json, sys
sys.path.insert(0, '.');sys.path.insert(0,'game')
import mod_relic_blocks as m
e = [dict(when={'k': 'normal_summon', 'side': 'you'}, **{'if': [{'k': 'it_level_at_most', 'n': 4}]}, do=[{'k': 'draw', 'n': 1}])]
m.check(e)
bad = None
try: m.check([dict(when={'k': 'turn_start', 'whose': 'each'}, **{'if': [{'k': 'it_level_at_most', 'n': 4}]}, do=[{'k': 'draw', 'n': 1}])])
except ValueError as x: bad = str(x)
print(json.dumps(dict(lua=m.lua(e), bad=bad, text=m.CATALOGUE['if']['it_level_at_most']['text'], it='it_level_at_most' in m.IT_CONDITIONS)))
`,
  ],
  { cwd: ROOT, encoding: "utf8" },
);
const r = JSON.parse(out.trim().split("\n").pop());
assert.equal(r.text, "its Level is {n} or lower");
assert.ok(r.it, 'an "it" condition');
assert.ok(r.lua.includes("c:IsLevelBelow(4)"), "Lua checks Level 4 or lower");
assert.ok(r.bad, "needs a moment with a monster");
const game = JSON.parse(
  fs.readFileSync(path.join(ROOT, "mod-maker/data/game-data.json"), "utf8"),
);
assert.ok(
  game.relicBlocks.if.some(
    (b) => b.key === "it_level_at_most" && b.params.n.max === 12,
  ),
  "in the Mod Maker",
);
console.log('PASS relic If block "its Level is N or lower"');
