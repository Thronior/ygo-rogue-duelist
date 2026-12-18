// A mod's pack "shop_chance" is the share of shops that stock it (Byxis on Discord, Dec 10: "the 0-1 counter at the
// booster pack shop rarity doesnt work even if i put 1 ... it doesnt appear"). It used to only let the pack into the
// pool of ~90 packs a shop draws its random slots from, so 1 was a normal pack (1-2% of shops). Now a mod pack whose
// roll passes takes a random slot (mod-merge.js shop_chance_slot, campaign_expansion.py); the game's own packs with a
// shop chance (Stinkers) keep their rarer pool roll. A solo shop has one random slot (after the opponent's pack and
// before the character pack), so one such pack per shop. Runs the real campaign's shop on merged files.
//   runtime/ai/node.exe tools/tests/test_mod_shop_chance.mjs      (run tools/build_android.py --sync-only first)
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
const enc = new TextEncoder(),
  json = (v) => enc.encode(JSON.stringify(v));
const base = JSON.parse(
  fs.readFileSync(path.join(WEB, "campaign-files.json"), "utf8"),
);
const lob = JSON.parse(base["data/packs.json"]).find((p) => p.id === "EN-LOB");
const pack = (id, extra) => ({
  id,
  name: id,
  common: lob.common.slice(0, 12),
  rare: lob.rare.slice(0, 3),
  ...extra,
});
function shops(patch) {
  const mod = {
    id: "packs",
    manifest: { id: "packs", name: "Packs", version: "1" },
    trusted: false,
    files: new Map([["packs.json", json(patch)]]),
  };
  const problems = [];
  const campaign = patchCampaign({ ...base }, [mod], problems);
  assert.deepEqual(problems, []);
  const packs = JSON.parse(campaign["data/packs.json"]);
  for (const name of ["game/campaign_expansion.py"])
    campaign[name] = fs.readFileSync(path.join(ROOT, name), "utf8");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-shop-chance-"));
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
import campaign as g, mod_hooks
counts={};shops=200
for seed in range(shops):
  run=g.new_run(0,random.Random(seed),0,0);run.update(stage='shop',gold=500)
  g.restock(run,random.Random(seed))
  for x in run['shop']:
    if x['kind']=='pack':counts[x['id']]=counts.get(x['id'],0)+1
print(json.dumps(dict(problems=mod_hooks.problems,shops=shops,counts=counts)))
`,
    );
    const out = JSON.parse(
      execFileSync(
        path.join(ROOT, "python/python.exe"),
        ["-B", path.join(dir, "_check.py"), dir],
        { encoding: "utf8", maxBuffer: 1 << 26 },
      )
        .trim()
        .split("\n")
        .pop(),
    );
    assert.deepEqual(out.problems, []);
    return { packs, share: (id) => (out.counts[id] || 0) / out.shops };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const a = shops({
  add: [
    pack("ALWAYS-PACK", { shop_chance: 1 }),
    pack("NEVER-PACK", { shop_chance: 0 }),
    pack("PLAIN-PACK", {}),
  ],
});
const byId = new Map(a.packs.map((p) => [p.id, p]));
assert.ok(
  byId.get("ALWAYS-PACK").shop_chance_slot &&
    !byId.get("PLAIN-PACK").shop_chance_slot,
  "packs whose shop chance a mod set are marked",
);
assert.ok(
  a.packs.some((p) => p.shop_chance && !p.shop_chance_slot),
  "the game's own shop-chance packs are not",
);
assert.equal(
  a.share("ALWAYS-PACK"),
  1,
  `shop chance 1: every shop (${a.share("ALWAYS-PACK")})`,
);
assert.equal(a.share("NEVER-PACK"), 0, "shop chance 0: never");
assert.ok(
  a.share("PLAIN-PACK") < 0.2,
  `no shop chance: one of the random packs (${a.share("PLAIN-PACK")})`,
);
const h = shops({ add: [pack("HALF-PACK", { shop_chance: 0.5 })] });
assert.ok(
  h.share("HALF-PACK") > 0.38 && h.share("HALF-PACK") < 0.62,
  `shop chance 0.5: about half (${h.share("HALF-PACK")})`,
);
const c = shops({ change: { "EN-MRD": { shop_chance: 1 } } });
assert.ok(c.packs.find((p) => p.id === "EN-MRD").shop_chance_slot);
assert.equal(
  c.share("EN-MRD"),
  1,
  `a game pack a mod gives shop chance 1: every shop (${c.share("EN-MRD")})`,
);
console.log(
  `PASS mod shop chance over 200 shops: 1 -> ${a.share("ALWAYS-PACK")}, 0.5 -> ${h.share("HALF-PACK")}, 0 -> ${a.share("NEVER-PACK")}, none -> ${a.share("PLAIN-PACK")}, changed EN-MRD 1 -> ${c.share("EN-MRD")}`,
);
