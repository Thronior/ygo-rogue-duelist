// Pack rarities from mods (user, Dec 10: "add more rarity options to packs"): a card's rarity beyond Common/Rare is
// marked on the pack ("mod_rarity", android/web/mod-merge.js), the rare cards a mod adds shine as Rare (rare_display),
// and the pack opening shows the rarity's name with the look of its kind (android/web/ultra-rarity.js shineOf).
// The rarity also sets how often the card is pulled (pack rarity_weights, card_rarity.choose; user, Dec 10).
//   runtime/ai/node.exe tools/tests/test_mod_pack_rarities.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import {
  patchCampaign,
  RARITY_ODDS,
  rarityOdds,
} from "../../android/web/mod-merge.js";
import { shineOf } from "../../android/web/ultra-rarity.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const files = JSON.parse(
  fs.readFileSync(path.join(WEB, "campaign-files.json"), "utf8"),
);
const json = (value) => new TextEncoder().encode(JSON.stringify(value));
const card = (id, name) => ({
  id,
  name,
  type: "Normal Monster",
  race: "Dragon",
  attribute: "DARK",
  level: 4,
  atk: 1000,
  def: 1000,
});
const mod = {
  id: "rar",
  manifest: { id: "rar", name: "Rarities", version: "1" },
  trusted: false,
  files: new Map([
    [
      "cards/cards.json",
      json({
        add: [
          {
            ...card(201000101, "Star Dragon"),
            packs: [{ pack: "EN-LOB", rarity: "Starlight Rare" }],
          },
          {
            ...card(201000102, "Plain Dragon"),
            packs: [{ pack: "EN-LOB", rarity: "Rare" }],
          },
          { ...card(201000103, "Common Dragon"), packs: ["EN-LOB"] },
        ],
      }),
    ],
    [
      "packs.json",
      json({
        add: [
          {
            id: "MOD-RAR",
            name: "Rarity Pack",
            common: [89631139, 15025844, 40640057, 93221206, 41392891, 32864],
            rare: [46986414, 74677422, 33396948],
            rarities: { 46986414: ["Ghost Rare"], 74677422: ["Ultimate Rare"] },
            rarity_weights: { 74677422: 2 },
          },
        ],
        change: {
          "EN-MRD": {
            rare: { "+": [6368038] },
            rarities: { 6368038: ["Super Rare"] },
          },
        },
      }),
    ],
  ]),
};
const before = JSON.parse(files["data/packs.json"]).find(
  (p) => p.id === "EN-MRD",
);
const problems = [],
  out = JSON.parse(patchCampaign(files, [mod], problems)["data/packs.json"]);
const pack = (id) => out.find((p) => p.id === id);

// A card placed from its own screen.
const lob = pack("EN-LOB");
assert.equal(lob.mod_rarity["201000101"], "Starlight Rare");
assert.ok(
  lob.rare_display.includes(201000101) && lob.rare_display.includes(201000102),
  "rare-slot mod cards shine as Rare",
);
assert.ok(
  !lob.rare_display.includes(201000103) && !("201000103" in lob.mod_rarity),
  "a Common card stays plain",
);
assert.ok(!("201000102" in lob.mod_rarity), "plain Rare needs no mark");
// A new pack: its rare cards shine, its named rarities are marked.
const own = pack("MOD-RAR");
assert.deepEqual(own.rare_display, [46986414, 74677422, 33396948]);
assert.deepEqual(own.mod_rarity, {
  46986414: "Ghost Rare",
  74677422: "Ultimate Rare",
});
// Pull weights: from the rarity, unless the mod set the card's own weight.
assert.deepEqual(
  own.rarity_weights,
  { 46986414: RARITY_ODDS["Ghost Rare"], 74677422: 2 },
  "the mod's own weight stays",
);
assert.equal(lob.rarity_weights["201000101"], RARITY_ODDS["Starlight Rare"]);
assert.ok(
  !("201000102" in (lob.rarity_weights || {})) &&
    !("201000103" in (lob.rarity_weights || {})),
  "Rare and Common keep weight 1",
);
assert.equal(rarityOdds("ghost rare"), 0.04, "names match without case");
assert.equal(
  rarityOdds("Ultra Secret Rare"),
  0.1,
  "unlisted names go by their kind",
);
assert.equal(rarityOdds("Shiny Rare"), 1);
assert.ok(
  RARITY_ODDS["Super Rare"] > RARITY_ODDS["Ultra Rare"] &&
    RARITY_ODDS["Ultra Rare"] > RARITY_ODDS["Secret Rare"] &&
    RARITY_ODDS["Secret Rare"] > RARITY_ODDS["Starlight Rare"],
);
// A changed game pack: only what the mod added or named.
const mrd = pack("EN-MRD");
assert.equal(mrd.mod_rarity["6368038"], "Super Rare");
if (!before.rare.includes(6368038))
  assert.ok(
    mrd.rare_display.includes(6368038),
    "a rare card added to a game pack shines",
  );
assert.equal(
  Object.keys(mrd.mod_rarity).length,
  1,
  "the game's own rarities are not marked",
);
assert.equal(
  mrd.rarity_weights["6368038"],
  0.5,
  "a Super Rare comes half as often as a Rare",
);
const gameWeights = Object.entries(before.rarity_weights || {});
for (const [cid, w] of gameWeights)
  assert.equal(mrd.rarity_weights[cid], w, "the game's own weights stay");
assert.ok(!pack("EN-SRL")?.mod_rarity, "untouched packs get no marks");

// The pack opening: the name is the label, its kind the look.
const kind = (p, id) => {
  const s = shineOf(p, id);
  return [s.label, s.rare, s.superRare, s.ultra, s.secret];
};
assert.deepEqual(kind(lob, 201000101), [
  "STARLIGHT RARE",
  true,
  false,
  true,
  true,
]);
assert.deepEqual(kind(own, 74677422), [
  "ULTIMATE RARE",
  true,
  false,
  true,
  false,
]);
assert.deepEqual(kind(mrd, 6368038), ["SUPER RARE", true, true, false, false]);
assert.deepEqual(kind({ mod_rarity: { 1: "Super Parallel Rare" } }, 1), [
  "SUPER PARALLEL RARE",
  true,
  true,
  false,
  false,
]);
assert.deepEqual(
  kind({ mod_rarity: { 1: "Quarter Century Secret Rare" } }, 1).slice(3),
  [true, true],
);
assert.deepEqual(kind(lob, 201000102), ["RARE", true, false, false, false]);
assert.deepEqual(kind(lob, 201000103), ["", false, false, false, false]);
// The game's own packs keep their look: Super Rare display list, Ultra for champion/limited cards.
assert.deepEqual(kind({ rare_display: [5], super_rare_display: [5] }, 5), [
  "SUPER RARE",
  true,
  true,
  false,
  false,
]);
assert.deepEqual(kind({ rare_display: [5] }, 5), [
  "RARE",
  true,
  false,
  false,
  false,
]);
// The game's own premium-slot draw (card_rarity.choose with the pack's rarity_weights): a Ghost Rare among Rares.
const pool = [46986414, 89631139, 15025844, 40640057],
  draws = 40000;
const counts = JSON.parse(
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    [
      "-B",
      "-c",
      `
import json,random,sys;sys.path.insert(0,'.');sys.path.insert(0,'game')
import card_rarity
rng=random.Random(7);pool=${JSON.stringify(pool)};w=${JSON.stringify({ 46986414: RARITY_ODDS["Ghost Rare"] })}
c={}
for _ in range(${draws}):
 x=card_rarity.choose(pool,rng,w);c[x]=c.get(x,0)+1
print(json.dumps(c))`,
    ],
    { cwd: ROOT, encoding: "utf8" },
  ),
);
const ghost = counts["46986414"] / draws,
  expected = RARITY_ODDS["Ghost Rare"] / (3 + RARITY_ODDS["Ghost Rare"]);
assert.ok(
  Math.abs(ghost - expected) < 0.004,
  `Ghost Rare pulled ${(ghost * 100).toFixed(2)}%, expected about ${(expected * 100).toFixed(2)}%`,
);
console.log(
  `mod pack rarities ok (Ghost Rare among 3 Rares: ${(ghost * 100).toFixed(2)}% of premium pulls)`,
);
