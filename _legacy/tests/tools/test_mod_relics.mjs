// A relic mod from end to end (docs/modding/DESIGN.md step 4): docs/modding/examples/relic-sample plus a trusted mod with
// a Lua relic are merged into the game's real files (android/web/mod-merge.js); the real campaign checks relic texts,
// prices, removal, weight categories and rules (mod_relic_check.py), and the duel engine runs the relics' script.
//   runtime/ai/node.exe tools/tests/test_mod_relics.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { inspectMod, describeMod } from "../../android/web/mod-format.js";
import { MobileDuel } from "../../android/web/duel.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
function readFolder(dir) {
  const files = new Map();
  const walk = (d, prefix = "") => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name),
        rel = prefix + e.name;
      if (e.isDirectory()) walk(p, rel + "/");
      else files.set(rel, new Uint8Array(fs.readFileSync(p)));
    }
  };
  walk(dir);
  return files;
}
const enc = new TextEncoder();

const files = readFolder(path.join(ROOT, "docs/modding/examples/relic-sample"));
const info = await inspectMod(files);
assert.deepEqual(info.code, []);
assert.deepEqual(describeMod(files), [
  "4 new relics, 1 changed relic, 1 removed relic",
  "1 weight category, 2 weight rules, 2 shop categories",
  "1 picture or sound",
]);
const relics = {
  id: info.manifest.id,
  manifest: info.manifest,
  trusted: false,
  files,
};
const LUA =
  "-- Thunder Toll (mod relic): 100 damage to the opponent at the end of each turn.\nlocal e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE+PHASE_END) e:SetCountLimit(1) e:SetOperation(function() Duel.Damage(1,100,REASON_EFFECT) end) Duel.RegisterEffect(e,0)";
const lua = {
  id: "lua-relic",
  manifest: { id: "lua-relic", name: "Lua Relic", version: "1" },
  trusted: true,
  files: new Map([
    [
      "relics.json",
      enc.encode(
        JSON.stringify({
          add: [
            {
              key: "thunder_toll",
              name: "Thunder Toll",
              price: 80,
              description:
                "At the end of each turn, inflict 100 damage to your opponent.",
              tag: "offense",
            },
          ],
        }),
      ),
    ],
    ["relics/thunder_toll.lua", enc.encode(LUA)],
  ]),
};
const untrusted = { ...lua, trusted: false };
const problems = [];
// An untrusted mod's Lua never reaches the campaign.
assert.deepEqual(
  JSON.parse(
    patchCampaign(readJson(path.join(WEB, "campaign-files.json")), [untrusted])[
      "mods/relics.json"
    ],
  )[0].lua,
  {},
);
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [relics, lua],
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-relic-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const out = JSON.parse(
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    ["-B", path.join(ROOT, "tools/tests/mod_relic_check.py"), dir],
    { encoding: "utf8", maxBuffer: 1 << 26 },
  )
    .trim()
    .split("\n")
    .pop(),
);
fs.rmSync(dir, { recursive: true, force: true });

assert.deepEqual(out.problems, []);
assert.deepEqual(
  out.relics.storm_charm,
  ["Storm Charm", 90, "Winged Beast monsters you control gain 400 ATK."],
  "the text comes from the effect",
);
assert.match(out.relics.gale_ward[2], /300/);
assert.match(out.relics.storm_purse[2], /15/);
assert.equal(out.relics.seal[1], 70, "a change to a game relic");
assert.deepEqual(
  out.order_tail,
  ["storm_charm", "gale_ward", "storm_purse", "storm_tithe", "thunder_toll"],
  "mod relics come after every game relic",
);
assert.ok(out.after_reload, "a tuning reload keeps them");
assert.equal(out.eligible.rulebook, false, "a removed relic is never offered");
assert.ok(out.eligible.storm_charm);
const w = out.weights;
assert.ok(
  Math.abs(w.harpies.storm_charm / w.plain.storm_charm - 3) < 1e-6,
  "2 Harpie Ladies: x(1+1x2)",
);
assert.ok(
  Math.abs(w.joey.gale_ward / w.harpies.gale_ward - 2) < 1e-6,
  "Joey Wheeler: the Storm category x2",
);
assert.ok(
  Math.abs(w.joey.urn / w.plain.urn - 1) < 1e-6,
  "other relics are untouched",
);
assert.ok(
  Math.abs(w.plain.gale_ward / w.plain.storm_purse - 0.5) < 1e-6,
  "Gale Ward has half the weight of another Storm relic",
);
assert.equal(w.wing[1], 1, "deck: false drops the deck boost");
assert.match(out.script, /Thunder Toll \(mod relic\)/);
assert.match(out.script, /EFFECT_UPDATE_ATTACK/);
// Shop categories (weights.json shop_categories, user 2026-12-07).
assert.equal(out.shop.label, "Sky monsters");
assert.equal(out.shop.new_label, "Storm cards");
assert.ok(
  out.shop.harpie_sky && out.shop.harpie_storm && !out.shop.ladybug_storm,
  "added cards match, others do not in an only_cards category",
);
assert.ok(
  out.shop.sky_relics.includes("storm_charm") && out.shop.sky_relics.length > 1,
  "add_relics keeps the relics of the game",
);
assert.deepEqual(out.shop.storm_relics, ["storm_purse"]);
assert.equal(out.shop.boost, 4);
assert.ok(out.shop.offered, "a new category can be offered");
assert.equal(out.ui.artifactInfo.storm_charm.art, "storm-charm.png");
assert.equal(
  typeof out.ui.artifactInfo.gale_ward.art,
  "number",
  "a card name becomes its picture id",
);
assert.equal(out.ui.artifacts.seal[1], 70);

// The relics' script in a real duel.
const meta = readJson(path.join(WEB, "content.json"));
const engine = await new MobileDuel(meta.cards).init([
  readJson(path.join(WEB, "engine-data.json")),
  readJson(path.join(WEB, "scripts.json")),
]);
const deck = Array(40).fill(76812113);
engine.start(deck, deck, 8000, 8000, 5, 77, [], [], out.script, 5);
assert.deepEqual(
  engine.errors.map(String).filter((e) => !/^\d+$/.test(e)),
  [],
  "the relic script runs without Lua errors",
);
// A relic made of blocks (mod_relic_blocks.py): its text, and its Lua working in a duel.
assert.equal(
  out.relics.storm_tithe[2],
  "At the start of the duel: gain 1,000 LP. During your Standby Phase: if your LP are 4,000 or less, gain 500 LP (once per turn). Winged Beast monsters you control gain 100 ATK.",
);
const tithe = await new MobileDuel(meta.cards).init([
  readJson(path.join(WEB, "engine-data.json")),
  readJson(path.join(WEB, "scripts.json")),
]);
tithe.start(deck, deck, 8000, 8000, 5, 77, [], [], out.tithe_script, 5);
assert.deepEqual(
  tithe.errors.map(String).filter((e) => !/^\d+$/.test(e)),
  [],
  "the block relic runs without Lua errors",
);
assert.equal(
  tithe.lp[0],
  9000,
  "Storm Tithe gave 1,000 LP at the start of the duel",
);
console.log(
  "PASS mod relics: new relics with effect text, a block relic (text, Lua, LP at duel start), price change, removal, Lua relic, weight categories and rules, duel",
);
