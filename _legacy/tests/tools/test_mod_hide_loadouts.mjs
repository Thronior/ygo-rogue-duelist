// Mods take loadouts away (X0dia on Discord, Dec 10: "make it so that characters (both new and old) have only one
// loadout"): characters.json change.<id>.hide_loadouts [1 = the alternate, 2 and 3 = extra loadouts], or
// roster.one_loadout for every duelist (mod_hooks._hide_loadouts). Also a new duelist with no Character pack takes the
// first pack its starting packs name (Discord, Dec 11: an alternate Grandpa). Runs the real campaign on merged files.
//   runtime/ai/node.exe tools/tests/test_mod_hide_loadouts.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const enc = new TextEncoder();
function run(characters) {
  const mod = {
    id: "t",
    manifest: { id: "t", name: "T", version: "1" },
    trusted: false,
    files: new Map([
      ["characters.json", enc.encode(JSON.stringify(characters))],
    ]),
  };
  const problems = [];
  const campaign = patchCampaign(
    JSON.parse(fs.readFileSync(path.join(WEB, "campaign-files.json"), "utf8")),
    [mod],
    problems,
  );
  assert.deepEqual(problems, []);
  // The Python files as they are now, not as last synced.
  for (const name of ["game/mod_hooks.py"])
    campaign[name] = fs.readFileSync(path.join(ROOT, name), "utf8");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-loadouts-"));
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
import campaign as g, content, mod_hooks, storage, character_variants as cv
p=storage.profile();p['variants_unlocked']=True;p['unlocked']=list(range(len(content.CHARACTERS)));storage.write(storage.ROOT/'profile.json',p)
def start(cid,v):
  try:
    r=g.new_run(cid,random.Random(5),0,v);return dict(ok=True,name=r.get('variant_name'),packs=r.get('pack_ids'))
  except Exception as e:return dict(ok=False,error=str(e))
alt=mod_hooks.CHARACTER_KEYS.get('altgramps')
print(json.dumps(dict(problems=mod_hooks.problems,counts={i:cv.loadout_count(content.CHARACTERS[i]) for i in (2,23,0)},
  joey1=start(2,1),joey0=start(2,0),solomon1=start(23,1),alt=start(alt,0) if alt is not None else None)))
`,
    );
    return JSON.parse(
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
}

const before = run({});
assert.ok(
  before.counts[2] >= 2 && before.joey1.ok,
  "Joey has a second loadout in the game",
);

const one = run({
  change: { 2: { hide_loadouts: [1] } },
  add: [
    {
      key: "altgramps",
      name: "Alt Grandpa",
      sprite: "dm40.png",
      starting_packs: ["DRAFT-SOLOMON-MUTO", "EN-LOB", "character", "EN-MRL"],
    },
  ],
});
assert.deepEqual(one.problems, []);
assert.equal(one.counts[2], before.counts[2] - 1, "Joey lost one loadout");
assert.ok(
  !one.joey1.ok && one.joey0.ok,
  "his second loadout cannot be started; his main one can",
);
assert.ok(one.solomon1.ok, "other duelists keep theirs");
assert.deepEqual(
  one.alt.packs,
  ["DRAFT-SOLOMON-MUTO", "EN-LOB", "DRAFT-SOLOMON-MUTO", "EN-MRL"],
  "a blank Character pack is the first starting pack: " +
    JSON.stringify(one.alt),
);

const all = run({ roster: { one_loadout: true } });
assert.deepEqual(all.problems, []);
assert.deepEqual(
  all.counts,
  { 2: 1, 23: 1, 0: 1 },
  "every duelist has only its main loadout",
);
assert.ok(!all.solomon1.ok, "no second loadout to start");

const main = run({ change: { 2: { hide_loadouts: [0] } } });
assert.ok(
  main.problems.some((p) => /main loadout cannot be hidden/.test(p)),
  "the main loadout stays",
);
console.log(
  "PASS mod loadouts: hide one, every duelist with one, main stays; blank Character pack takes the first starting pack",
);
