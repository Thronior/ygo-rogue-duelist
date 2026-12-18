// Shop weighting from a mod (mod_weights.py; user, 2026-12-07): card categories (new, changed, archetype relic lists),
// relic themes, loadout relics, named cards, rarity, relic groups, card weights, tuning and card rules, merged into the
// game's real files (android/web/mod-merge.js) and read by the real campaign (mod_weights_check.py).
//   runtime/ai/node.exe tools/tests/test_mod_weights.mjs      (run tools/build_android.py --sync-only first)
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
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const KURIBOH = 40640057,
  OOKAZI = 19523799,
  HARPIE = 76812113,
  BEWD = 89631139;
const weights = {
  card_categories: {
    fluffballs: {
      name: "Fluffballs",
      filter: {
        kinds: ["monster"],
        races: ["Fiend"],
        atk_max: 300,
        def_max: 200,
      },
      add: [KURIBOH],
      kind: "narrow",
      ceiling: 5,
    },
    burn: { remove: [OOKAZI] },
    "relic:harpie_feather": { remove: [HARPIE] },
    "race:Dragon": { boost_cards: false },
  },
  relic_themes: {
    static_coil: [
      { categories: ["fluffballs"], kind: "narrow" },
      { categories: ["burn"], kind: "narrow" },
    ],
    eclipse: [{ categories: ["fluffballs"], kind: "set" }],
  },
  loadout_relics: { "0:0": ["static_coil"] },
  named_cards: {
    static_coil: { cards: [KURIBOH], need: 1 },
    herald_of_heaven: null,
  },
  relic_rarity: { dark_lotus: 0.5 },
  relic_groups: {
    shop_relics: { add: ["static_coil"], remove: ["bargain"] },
    heal_in_duel: { add: ["static_coil"] },
  },
  card_weights: { [KURIBOH]: 3 },
  tuning: { DEAD_RELIC: 0.2, THEME_TOP: 0.6, FOCUS_WEIGHT: 7, SKIP_VISITS: 3 },
  rules: [
    { card_category: "fluffballs", character: 2, multiplier: 4 },
    { single: BEWD, character: 2, multiplier: 0.5 },
  ],
};
const enc = new TextEncoder();
const mod = {
  id: "weights",
  manifest: { id: "weights", name: "Weights", version: "1" },
  trusted: false,
  files: new Map([["weights.json", enc.encode(JSON.stringify(weights))]]),
};
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
assert.ok(
  campaign["game/mod_weights.py"],
  "mod_weights.py ships with the campaign files (tools/build_android.py)",
);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-weights-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
let out;
try {
  out = JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      ["-B", path.join(ROOT, "tools/tests/mod_weights_check.py"), dir],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .trim()
      .split("\n")
      .pop(),
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

assert.deepEqual(out.problems, []);
assert.ok(
  !out.tags.ookazi.includes("burn"),
  "a removed card leaves a game category",
);
assert.ok(
  out.tags.kuriboh.includes("fluffballs"),
  "a new category takes its cards",
);
assert.ok(out.fluffy_count > 1, "the filter finds more than the added card");
assert.ok(
  !out.tags.bewd_weight.includes("race:Dragon"),
  "boost_cards false stops singles gaining from it",
);
assert.deepEqual(out.rules.static, [["fluffballs"], 0.07]);
assert.deepEqual(out.rules.coil_extra, [[["burn"], 0.07]]);
assert.equal(
  out.rules.eclipse ?? undefined,
  undefined,
  "a relic given only set themes loses its tag rules",
);
assert.deepEqual(out.details.static_coil, [true, 10]);
assert.deepEqual(
  out.details.eclipse,
  [true, 10],
  "a set theme counts its category cards",
);
assert.equal(
  out.lists.harpie_feather,
  false,
  "a relic list edit removes the card",
);
assert.ok(out.lists.harpie_size > 5);
assert.equal(out.lists.eclipse_kuriboh, true);
assert.equal(out.member.eclipse, true);
assert.equal(
  out.card_mult[KURIBOH] > out.card_mult[BEWD],
  true,
  "a Fluffballs Deck boosts Fluffballs singles",
);
assert.equal(out.ceiling, 5);
assert.deepEqual(out.tuning, { dead: 0.2, theme_top: 0.6, focus: 7, skip: 3 });
assert.deepEqual(out.rarity, { dark_lotus: 0.5, kuriboh_card: 3 });
assert.deepEqual(out.named, {
  coil: [[KURIBOH], 1],
  herald: false,
  owns: true,
});
assert.deepEqual(out.groups, { shop: true, bargain: false, lp: true });
assert.ok(out.loadout.includes("static_coil"));
assert.equal(out.card_rules[KURIBOH], 4);
assert.equal(out.card_rules[BEWD], 0.5);
assert.equal(out.card_rules[OOKAZI], undefined);
assert.deepEqual(out.card_rules_other, {});
console.log("mod weights: ok");
