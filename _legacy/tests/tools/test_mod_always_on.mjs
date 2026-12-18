// An always-on block among an activated effect's actions (Deds on Discord, 2026-12-07: "When this card is Summoned: draw
// until you have 20 cards in your hand, then This card's effects cannot be negated." did nothing). The game builds
// it as its own always-on effect (mod_hooks.split_always_on): the text reads as two sentences and the Summon draws.
//   runtime/ai/node.exe tools/tests/test_mod_always_on.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  patchCampaign,
  patchContent,
  patchEngineData,
  patchScripts,
} from "../../android/web/mod-merge.js";
import { inspectMod } from "../../android/web/mod-format.js";
import { MobileDuel, M, R, I } from "../../android/web/duel.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const ID = 201000020;
const eff = JSON.parse(
  '[{"kind":"activated","conds":[{"k":"summon_trigger"}],"acts":[{"k":"draw_until","n":20},{"k":"self_effects_unnegatable"}]}]',
);
const cards = {
  add: [
    {
      id: ID,
      name: "Drawer",
      type: "Effect Monster",
      race: "Spellcaster",
      attribute: "DARK",
      level: 4,
      atk: 1000,
      defense: 1000,
      effects: eff,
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
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-mod-"));
for (const [n, t] of Object.entries(campaign)) {
  const p = path.join(dir, n);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, t);
}
const PY = `import json,os,sys
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, mod_hooks
print(json.dumps(dict(problems=mod_hooks.problems,desc=g.BY_ID[${ID}]['desc'],scripts={k:v['script'] for k,v in mod_hooks.block_results.items()})))`;
const out = JSON.parse(
  execFileSync(path.join(ROOT, "python/python.exe"), ["-B", "-c", PY, dir], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
  })
    .trim()
    .split("\n")
    .pop(),
);
fs.rmSync(dir, { recursive: true, force: true });
assert.deepEqual(problems, []);
assert.deepEqual(out.problems, []);
// "You can": this summon trigger is optional in its Lua (randomizer.lua summon_trigger forced=p.mandatory), and since
// 03d201ce the text says "You can" exactly when the timing is optional, as the real card text does.
assert.equal(
  out.desc,
  "This card's effects cannot be negated. When this card is Summoned: You can draw until you have 20 cards in your hand.",
);
const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  problems,
  new Set([ID]),
);
const data = patchEngineData(readJson(path.join(WEB, "engine-data.json")), [
  mod,
]);
const scripts = patchScripts(
  readJson(path.join(WEB, "scripts.json")),
  [mod],
  Object.fromEntries(
    Object.entries(out.scripts).map(([i, s]) => [`c${i}.lua`, s]),
  ),
);
scripts["randomizer.lua"] ??= fs.readFileSync(
  path.join(ROOT, "data/randomizer/randomizer.lua"),
  "utf8",
);
const duel = await new MobileDuel([
  ...content.cards,
  ...content.tokenCards,
]).init([data, scripts]);
const deck = Array(40).fill(ID);
let state = duel.start(deck, deck, 8000, 8000, 5, 7, [], [], "", 5),
  summoned = 0,
  hand = 0;
for (let i = 0; i < 300 && !state.finished && duel.turn < 2; i++) {
  const m = state.pending;
  let r = duel.auto();
  // Normal Summon one (the CPU may Set it instead), then say yes to its trigger.
  if (m?.type === M.SELECT_IDLECMD && m.summons?.length && !summoned) {
    summoned = 1;
    r = { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: 0 };
  }
  state = duel.respond(r);
  hand = Math.max(hand, state.players?.[0]?.hand?.length || 0);
}
assert.deepEqual(
  duel.errors.map(String).filter((e) => !/^\d+$/.test(e)),
  [],
  "no Lua error",
);
assert.equal(hand, 20, "the Summon trigger draws until 20 cards");
console.log(
  "PASS mod always-on block split: two sentences, the Summon draws until 20 cards",
);
