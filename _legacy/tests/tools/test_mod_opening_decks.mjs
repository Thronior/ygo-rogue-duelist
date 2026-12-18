// A mod card put in every Opening Duel deck (MAGIKYLE on Discord, 2026-12-07: a card put in "all the tutorial decks" never
// showed up: the Opening Duel picks 1 of 14 decks and the Mod Maker offered 7). Every variant now holds it.
//   runtime/ai/node.exe tools/tests/test_mod_opening_decks.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { inspectMod } from "../../android/web/mod-format.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const ID = 201000030;
const decks = Array.from({ length: 14 }, (_, i) => ({
  deck: `tutorial-${i + 1}`,
  copies: 3,
}));
const cards = {
  add: [
    {
      id: ID,
      name: "Kyle Beast",
      type: "Normal Monster",
      race: "Beast",
      attribute: "EARTH",
      level: 4,
      atk: 1800,
      defense: 1000,
      decks,
    },
  ],
};
const enc = new TextEncoder();
const files = new Map([
  [
    "mod.json",
    enc.encode(
      JSON.stringify({
        format: 1,
        id: "dbg",
        name: "dbg",
        version: "1.0.0",
        author: "t",
      }),
    ),
  ],
  ["cards/cards.json", enc.encode(JSON.stringify(cards))],
]);
const info = await inspectMod(files);
const mod = { id: "dbg", manifest: info.manifest, trusted: false, files };
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-mod-"));
for (const [n, t] of Object.entries(campaign)) {
  const p = path.join(dir, n);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, t);
}
const PY = `import json,os,sys,random
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, mod_hooks, encounters
print('TUTORIALS',len(encounters.TUTORIALS),'problems',mod_hooks.problems)
from campaign_expansion import *
import campaign_expansion as ce
f=getattr(ce,'opponent_deck',None) or getattr(g,'opponent_deck')
for v in range(len(encounters.TUTORIALS)):
  d=f(0,random.Random(1),None,v)
  print('V',v,d.count(${ID}),len(d))`;
const out = execFileSync(
  path.join(ROOT, "python/python.exe"),
  ["-B", "-c", PY, dir],
  { encoding: "utf8", maxBuffer: 1 << 26 },
);
const rows = out
  .split(/\r?\n/)
  .filter((l) => l.startsWith("V "))
  .map((l) => l.split(" ").slice(1).map(Number));
assert.equal(rows.length, 14, "14 Opening Duel decks");
for (const [v, n] of rows)
  assert.equal(n, 3, "Opening Duel deck " + (v + 1) + " holds the 3 copies");
fs.rmSync(dir, { recursive: true, force: true });
console.log(
  "PASS mod opening decks: a card put in all 14 Opening Duel decks is in every variant",
);
