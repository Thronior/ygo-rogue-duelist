// Mod variables (电狗 on Discord, Dec 11: "Any chance for us to get \"variables\" for the modmaker?"): mod.json
// "variables" are cleaned (mod-options.js cleanVariables), sent to Python (mod-events-merge.js, mods/variables.json),
// changed by actions ({"var": {"name", "add" | "set"}}, kept within min/max), kept per run or on the device ("keep"),
// and read by conditions ({"var": {"name", "min", "max", "is"}}) on both sides.
//   runtime/ai/node.exe tools/tests/test_mod_variables.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { checkManifest } from "../../android/web/mod-format.js";
import {
  cleanVariables,
  variableValue,
} from "../../android/web/mod-options.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const enc = new TextEncoder();

// Cleaning: bad ids, duplicates and non-numbers are left out.
assert.deepEqual(
  cleanVariables([
    { id: "stars", label: "Stars", start: 1, min: 0, max: 3 },
    { id: "Bad Id" },
    { id: "stars" },
    { id: "gems", keep: true, max: "x" },
    "x",
  ]),
  [
    { id: "stars", label: "Stars", keep: false, start: 1, min: 0, max: 3 },
    { id: "gems", label: "gems", keep: true, start: 0 },
  ],
);
const manifest = checkManifest({
  id: "tv",
  name: "TV",
  version: "1",
  variables: [
    { id: "stars", start: 1, max: 3 },
    { id: "gems", keep: true },
  ],
});
assert.equal(manifest.variables.length, 2, "mod.json keeps its variables");
const vars = manifest.variables;
assert.equal(
  variableValue(vars, {}, {}, "tv", "stars"),
  1,
  "a variable starts at its start",
);
assert.equal(
  variableValue(vars, { mod_vars: { "tv:stars": 3 } }, {}, "tv", "stars"),
  3,
  "a run variable reads the run",
);
assert.equal(
  variableValue(
    vars,
    { mod_vars: { "tv:gems": 9 } },
    { mod_vars: { "tv:gems": 4 } },
    "tv",
    "gems",
  ),
  4,
  "a kept variable reads the profile",
);
assert.equal(
  variableValue(vars, {}, {}, "tv", "unknown"),
  0,
  "an undeclared name starts at 0",
);

const files = {
  "menus.json": {
    menus: {
      bank: {
        title: "Bank: {var:stars}",
        items: [
          { button: "Add 2 stars", do: [{ var: { name: "stars", add: 2 } }] },
          {
            button: "Gem",
            do: [
              {
                var: [
                  { name: "gems", add: 1 },
                  { name: "stars", set: 0 },
                ],
              },
            ],
          },
          {
            button: "Only with 3 stars",
            if: { var: { name: "stars", min: 3 } },
            do: [{ coins: 5 }],
          },
        ],
      },
    },
  },
};
const mod = {
  id: "tv",
  manifest,
  trusted: false,
  files: new Map(
    Object.entries(files).map(([k, v]) => [k, enc.encode(JSON.stringify(v))]),
  ),
};
const problems = [];
const campaign = patchCampaign(
  JSON.parse(fs.readFileSync(path.join(WEB, "campaign-files.json"), "utf8")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
assert.deepEqual(
  JSON.parse(campaign["mods/variables.json"]),
  { tv: vars },
  "Python gets the declared variables",
);
for (const name of [
  "game/mod_shop_items.py",
  "game/mod_events.py",
  "game/mod_hooks.py",
])
  campaign[name] = fs.readFileSync(path.join(ROOT, name), "utf8");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-vars-"));
let out;
try {
  for (const [name, text] of Object.entries(campaign)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  fs.writeFileSync(
    path.join(dir, "_check.py"),
    `
import json,random,sys,os
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, mod_events, storage
g.RUNTIME.mkdir(parents=True, exist_ok=True)
out={}
run=g.new_run(0,random.Random(1),0,0)
def press(item):
  try:return mod_events.reward(run,{'ref':'menu:tv:bank:'+str(item),'action':0},random.Random(4))
  except ValueError as e:return {'error':str(e)}
out['locked']=press(2)
out['add1']=press(0);out['add2']=press(0)
out['stars']=run['mod_vars']['tv:stars']
out['holds']=mod_events.holds({'var':{'name':'stars','min':3}},run,'tv')
out['open']=press(2)
out['gem']=press(1)
out['gems_profile']=storage.profile().get('mod_vars',{}).get('tv:gems')
out['gems_in_run']='tv:gems' in run['mod_vars']
run2=g.new_run(0,random.Random(2),0,0)
out['new_run_stars']=mod_events.var_value(run2,'tv','stars')
out['new_run_gems']=mod_events.var_value(run2,'tv','gems')
out['is']=mod_events.holds({'var':[{'name':'gems','is':1},{'name':'stars','max':0}]},run,'tv')
print(json.dumps(out))
`,
  );
  out = JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      ["-B", path.join(dir, "_check.py"), dir],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .trim()
      .split("\n")
      .pop(),
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

assert.match(
  out.locked.error || "",
  /not available/,
  "a button behind a variable condition is refused",
);
assert.deepEqual(out.add1.vars, { stars: 3 }, "1 + 2 = 3");
assert.deepEqual(out.add2.vars, { stars: 3 }, "kept at its max of 3");
assert.equal(out.stars, 3);
assert.equal(out.holds, true);
assert.ok(!out.open.error, "the condition holds at 3 stars");
assert.deepEqual(
  out.gem.vars,
  { gems: 1, stars: 0 },
  "a list of changes: add and set",
);
assert.equal(out.gems_profile, 1, "a kept variable is saved on the device");
assert.equal(out.gems_in_run, false);
assert.equal(out.new_run_stars, 1, "a new run starts the run variable again");
assert.equal(
  out.new_run_gems,
  1,
  "a kept variable carries over to the next run",
);
assert.equal(out.is, true, "is / max conditions");
console.log(
  "PASS mod variables: declared in mod.json, changed with add/set within min/max, per run or kept, conditions on both sides",
);
