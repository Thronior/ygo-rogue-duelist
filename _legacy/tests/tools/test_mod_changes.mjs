// Changes to game content from a mod (user, 2026-12-07): a game duelist's loadouts (name, signature cards, starting relic,
// supporting packs) and code added to game relics (relic blocks, or Lua beside or instead of the relic's own effect).
//   runtime/ai/node.exe tools/tests/test_mod_changes.mjs      (run tools/build_android.py --sync-only first)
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
const enc = new TextEncoder();
// More starting relics (Dennis on Discord, Dec 11): a list in starting_relic, the first is the starting relic.
const characters = {
  change: {
    0: {
      loadouts: {
        0: {
          name: "Magic Show",
          cards: ["Dark Magician", "Kuriboh"],
          starting_relic: ["dragon", "ankh", "random"],
        },
        1: {
          cards: ["Dark Magician", "Polymerization"],
          starting_relic: "dragon",
          supporting_packs: ["EN-LOB", "EN-MRD"],
        },
      },
    },
    1: { loadouts: { 0: { cards: ["A card that does not exist"] } } },
  },
};
const relics = {
  change: {
    seal: {
      blocks: [{ when: { k: "duel_start" }, do: [{ k: "gain_lp", n: 500 }] }],
    },
    mage: {},
    urn: { replace: true },
  },
};
const files = new Map([
  ["characters.json", enc.encode(JSON.stringify(characters))],
  ["relics.json", enc.encode(JSON.stringify(relics))],
  // A changed game deck (user 2026-12-07): decks/<game deck file>.ydk replaces that opponent's deck.
  [
    "decks/yami-yugi-tier-1.ydk",
    fs.readFileSync(path.join(ROOT, "data/decks/joey-wheeler-tier-1.ydk")),
  ],
  ["relics/mage.lua", enc.encode("-- extra mage code\n")],
  ["relics/urn.lua", enc.encode("-- urn replaced\n")],
]);
const mod = {
  id: "changes",
  manifest: { id: "changes", name: "Changes", version: "1" },
  trusted: true,
  files,
};
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-changes-"));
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
      ["-B", path.join(ROOT, "tools/tests/mod_changes_check.py"), dir],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .trim()
      .split("\n")
      .pop(),
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

assert.equal(
  out.problems.length,
  1,
  "only the unknown signature card is a problem: " + out.problems.join(" | "),
);
assert.match(out.problems[0], /A card that does not exist/);
assert.deepEqual(out.main, {
  name: "Magic Show",
  cards: ["Dark Magician", "Kuriboh"],
});
assert.deepEqual(out.alternate.cards, ["Dark Magician", "Polymerization"]);
assert.deepEqual(
  out.more,
  ["ankh", "random"],
  "the rest of the list are more starting relics",
);
assert.deepEqual(
  out.alternate.more_starting_relics,
  [],
  "a loadout with its own starting relic keeps only its own extras",
);
assert.equal(
  out.run.artifacts.length,
  3,
  "the run starts with 3 relics: " + out.run.artifacts.join(", "),
);
assert.deepEqual(out.run.artifacts.slice(0, 2), ["dragon", "ankh"]);
assert.ok(
  !["dragon", "ankh"].includes(out.run.artifacts[2]),
  "the random one is a different relic",
);
assert.equal(out.run.starting_relic, "dragon");
assert.equal(out.run.lp, out.plainLp + 2000, "Ankh's 2000 LP");
assert.equal(out.alternate.starting_relic, "dragon");
assert.deepEqual(out.alternate.starting_packs.slice(2), ["EN-LOB", "EN-MRD"]);
assert.equal(
  out.effects.urn,
  "mod_lua",
  "replace switches the game effect off",
);
assert.notEqual(
  out.effects.mage,
  "mod_lua",
  "extra code keeps the relic effect",
);
assert.match(out.script, /extra mage code/);
assert.match(out.script, /urn replaced/);
assert.match(out.script, /Recover\(0,500/, "relic blocks on a game relic");
const joey = fs
  .readFileSync(path.join(ROOT, "data/decks/joey-wheeler-tier-1.ydk"), "utf8")
  .split(/\r?\n/)
  .map((l) => l.trim());
const joeyMain = joey
  .slice(joey.indexOf("#main") + 1, joey.indexOf("#extra"))
  .filter((l) => /^\d+$/.test(l))
  .map(Number);
assert.deepEqual(
  out.deck,
  joeyMain,
  "the changed game deck is played, with the mod's cards",
);
assert.ok(out.other.length >= 20, "other decks still load");
assert.notDeepEqual(out.other, joeyMain, "other decks stay the game's");
console.log("mod changes: ok");
