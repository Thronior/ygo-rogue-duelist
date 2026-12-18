// A roster mod from end to end (docs/modding/DESIGN.md step 3): the example docs/modding/examples/roster-sample plus
// six extra duelists (more than 36 squares) are merged into the game's real files (android/web/mod-merge.js), and the
// real campaign starts runs with the new duelist and the new loadouts (mod_roster_check.py).
//   runtime/ai/node.exe tools/tests/test_mod_roster.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { inspectMod } from "../../android/web/mod-format.js";
import {
  loadoutList,
  loadoutCharacter,
  loadoutUnlocked,
  loadoutSelector,
} from "../../android/web/loadouts.js";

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

const files = readFolder(
  path.join(ROOT, "docs/modding/examples/roster-sample"),
);
const characters = JSON.parse(
  new TextDecoder().decode(files.get("characters.json")),
);
characters.add.find((c) => c.key === "aria").starter_core = [
  "Fissure",
  "Missing Starter Core Card",
  "Mystical Space Typhoon",
];
files.set("characters.json", enc.encode(JSON.stringify(characters)));
const info = await inspectMod(files);
assert.deepEqual(info.code, []);
const roster = {
  id: info.manifest.id,
  manifest: info.manifest,
  trusted: false,
  files,
};
const crowd = {
  id: "crowd",
  manifest: { id: "crowd", name: "Crowd", version: "1" },
  trusted: false,
  files: new Map([
    [
      "characters.json",
      enc.encode(
        JSON.stringify({
          add: Array.from({ length: 6 }, (_, i) => ({
            key: "extra" + i,
            name: "Extra " + i,
            sprite: "dm40.png",
            pack: "EN-LOB",
            ...(i === 0
              ? {
                  opponent: {
                    decks: [
                      "opponent-2-tier-1",
                      "opponent-2-tier-2",
                      "opponent-2-tier-3",
                    ],
                  },
                }
              : {}),
          })),
        }),
      ),
    ],
  ]),
};
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [roster, crowd],
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-roster-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const out = JSON.parse(
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    ["-B", path.join(ROOT, "tools/tests/mod_roster_check.py"), dir],
    { encoding: "utf8", maxBuffer: 1 << 26 },
  )
    .trim()
    .split("\n")
    .pop(),
);
if (!process.env.KEEP) fs.rmSync(dir, { recursive: true, force: true });
else console.log(dir);

assert.deepEqual(out.problems, [
  "Aria the Skybound: unknown starter_core cards Missing Starter Core Card",
]);
const aria = out.keys.aria;
assert.ok(
  aria >= 147 && out.aria.name === "Aria the Skybound",
  "the new duelist comes after every game character",
);
assert.equal(out.aria.mod_key, "aria");
assert.ok(
  out.playable_has_aria && out.unlocked_has_aria,
  "playable and unlocked from the start",
);
assert.equal(out.display_order_first, aria, "the roster order puts her first");
assert.equal(out.playable_count, 36 + 1 + 6, "43 squares");
assert.equal(out.kaiba_relic, "buckler");
assert.equal(out.joey_loadouts.length, 4, "Joey has four loadouts");
assert.deepEqual(
  [out.joey_loadouts[0], ...out.joey_loadouts.slice(2)],
  ["Brooklyn Bladers", "Lucky Gambler", "Flame Swordsman"],
);
assert.ok(
  out.runs.aria.ok &&
    out.runs.aria.relics.includes("flame") &&
    out.runs.aria.packs.includes("DRAFT-ARIA"),
  JSON.stringify(out.runs.aria),
);
assert.deepEqual(out.runs.aria.guaranteed, [
  ...out.aria.cards,
  "Fissure",
  "Mystical Space Typhoon",
]);
assert.ok(
  !out.runs["aria-2"].ok && /LVL 1/.test(out.runs["aria-2"].error),
  "her second loadout unlocks at Challenge LVL 1",
);
assert.ok(
  out.runs["joey-2"].ok &&
    out.runs["joey-2"].name === "Lucky Gambler" &&
    out.runs["joey-2"].relics.includes("small"),
  JSON.stringify(out.runs["joey-2"]),
);
assert.ok(!out.runs["joey-3"].ok && /LVL 3/.test(out.runs["joey-3"].error));
assert.ok(
  !out.runs["joey-4"].ok &&
    /Unknown character variant/.test(out.runs["joey-4"].error),
);
assert.ok(out.runs.kaiba.ok && out.runs.kaiba.relics.includes("buckler"));
assert.deepEqual(
  out.opponent,
  { in_decks: true, eligible: true, tier2: true },
  "a mod duelist with decks is an opponent with its Tier 2 deck",
);

// The loadout buttons: loadouts 3 and 4 show, locked ones are disabled with their unlock.
const joey = {
  loadout_name: "Brooklyn Bladers",
  alternate: { name: "Alt" },
  extra_loadouts: [
    { name: "Lucky Gambler", unlock_level: 0 },
    { name: "Flame Swordsman", unlock_level: 3 },
  ],
  starting_relic: "blade",
};
const profile = { character_levels: {} };
assert.deepEqual(
  loadoutList(joey).map((l) => l.variant),
  [0, 1, 2, 3],
);
assert.equal(loadoutCharacter(joey, 2).name, undefined);
assert.equal(loadoutCharacter({ ...joey, name: "Joey" }, 3).name, "Joey");
assert.deepEqual(
  [0, 1, 2, 3].map((v) => loadoutUnlocked(profile, 2, v, joey)),
  [true, false, true, false],
);
const html = loadoutSelector({
  profile,
  character: 2,
  base: joey,
  variant: 2,
  esc: (s) => s,
  attr: (v) => `data-variant="${v}"`,
});
assert.equal((html.match(/<button/g) || []).length, 4);
assert.match(html, /variant-selector-many/);
assert.match(html, /data-variant="2" class="active"/);
assert.equal(
  loadoutSelector({
    profile,
    character: 0,
    base: { loadout_name: "Only" },
    variant: 0,
    esc: (s) => s,
    attr: () => "",
  }),
  "",
  "one loadout: no buttons",
);
console.log(
  "PASS mod roster: new duelist, roster order, 43 squares, loadouts 3 and 4 with unlocks, starting relics",
);
