// Mod Maker fixes from Discord, Dec 11:
//  - "Must be Special Summoned by" names its card (Leeeeecher: the box held text, so the card read "" and could never be
//    Summoned): a card name in "board" becomes its code (mod_hooks.resolve_boards), and the text names the card.
//  - A changed game relic keeps the game's picture unless the mod sets one (Dennis: a changed relic lost its picture).
//  - An unknown signature card is left out, the duelist still plays (Spyroking: "unknown signature cards ...").
//  - A custom card's "archetypes" join its set codes (OCTO: assign a card to the "Red-Eyes" archetype).
// Runs the real campaign on merged files.
//   runtime/ai/node.exe tools/tests/test_mod_discord_dec11.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign, normalizeCard } from "../../android/web/mod-merge.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const enc = new TextEncoder();

// Archetypes: Red-Eyes is 0x3b; a card's own set codes stay, at most 4 in all.
assert.deepEqual(
  normalizeCard({
    id: 201000001,
    name: "A",
    type: "Fusion Monster",
    race: "Dragon",
    attribute: "DARK",
    level: 7,
    atk: 2400,
    def: 2000,
    archetypes: [59],
  }).card.data.setcodes,
  [59],
);
assert.deepEqual(
  normalizeCard({
    id: 201000002,
    name: "B",
    type: "Spell Card",
    archetypes: ["59", 0x46, 0, 70000, 5, 6, 7],
  }).card.data.setcodes,
  [59, 0x46, 5, 6],
  "bad codes are dropped, at most 4",
);
assert.deepEqual(
  normalizeCard({ id: 201000003, name: "C", type: "Spell Card" }).card.data
    .setcodes || [],
  [],
  "no archetypes, no set codes",
);

const files = {
  "cards/cards.json": {
    add: [
      {
        id: 201000010,
        name: "Egotist Lady",
        type: "Effect Monster",
        race: "Spellcaster",
        attribute: "LIGHT",
        level: 4,
        atk: 1500,
        def: 1300,
        effects: [
          {
            kind: "activated",
            limits: [{ k: "summon_by", board: "elegant egotist" }],
          },
        ],
      },
    ],
  },
  "relics.json": {
    change: {
      // A changed text only: the game's picture stays.
      ankh: { description: "A new text." },
      // A mod picture.
      feather: { art: "my-feather.png" },
    },
  },
  "characters.json": {
    change: { 0: { cards: ["Speed Magician Girl", "Dark Magician"] } },
  },
};
const mod = {
  id: "t",
  manifest: { id: "t", name: "T", version: "1" },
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
for (const name of ["game/mod_hooks.py"])
  campaign[name] = fs.readFileSync(path.join(ROOT, name), "utf8");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-dec11-"));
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
import json,sys,os
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, content, mod_hooks
ui=mod_hooks.relic_ui()
info=ui[1]
print(json.dumps(dict(problems=mod_hooks.problems,desc=g.BY_ID[201000010]['desc'],script=mod_hooks.block_results.get('201000010',{}).get('script',''),
  random=info.get('ankh'),midas=info.get('feather'),yugi=content.CHARACTERS[0]['cards'])))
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
  out.desc,
  /Must be Special Summoned by "Elegant Egotist"/,
  "the text names the card: " + out.desc,
);
assert.match(
  out.script,
  /90219263/,
  "the script checks Elegant Egotist's code",
);
assert.ok(
  out.random && !("art" in out.random),
  "a changed relic without a picture sends none, so the game keeps its own: " +
    JSON.stringify(out.random),
);
assert.equal(
  out.random.description ?? out.random.desc ?? "A new text.",
  "A new text.",
);
assert.equal(out.midas?.art, "my-feather.png", "a mod picture is kept");
assert.deepEqual(
  out.yugi,
  ["Dark Magician"],
  "the unknown signature card is left out",
);
assert.equal(out.problems.length, 1);
assert.match(out.problems[0], /Speed Magician Girl/);
console.log(
  "PASS mod Discord Dec 11: summon-by card names, changed relic pictures, unknown signature cards, archetypes",
);
