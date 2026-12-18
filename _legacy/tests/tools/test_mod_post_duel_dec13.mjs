// A won first duel reaches the shop with a big mod's duelists as opponents (Discord, Dec 13: with "Rogue Duelist Expanded"
// a run hung after winning the first duel). The Mod Maker's full example, the roster example and six more duelists with
// missing or wrong fields (no pack, a pack that does not exist, no decks, no sprite, a mod pack) are merged into the
// game's real files (mod-merge.js); mod_post_duel_check.py wins the first duel against each of them and against Yugi.
//   runtime/ai/node.exe tools/tests/test_mod_post_duel_dec13.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { inspectMod } from "../../android/web/mod-format.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8")),
  enc = new TextEncoder();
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
const mods = [];
for (const example of ["everything-sample", "roster-sample"]) {
  const files = readFolder(path.join(ROOT, "docs/modding/examples", example));
  const info = await inspectMod(files);
  mods.push({
    id: info.manifest.id,
    manifest: info.manifest,
    trusted: false,
    files,
  });
}
const decks = {
  decks: ["opponent-2-tier-1", "opponent-2-tier-2", "opponent-2-tier-3"],
};
const add = [
  {
    key: "full",
    name: "Full",
    sprite: "dm40.png",
    pack: "EN-LOB",
    opponent: decks,
  },
  { key: "nopack", name: "No pack", sprite: "dm40.png", opponent: decks },
  {
    key: "badpack",
    name: "Bad pack",
    sprite: "dm40.png",
    pack: "NOPE-PACK",
    opponent: decks,
  },
  {
    key: "nodecks",
    name: "No decks",
    sprite: "dm40.png",
    pack: "EN-LOB",
    opponent: {},
  },
  { key: "bare", name: "Bare", opponent: decks },
  {
    key: "modpack",
    name: "Mod pack",
    sprite: "dm40.png",
    pack: "DRAFT-ARIA",
    opponent: decks,
  },
];
mods.push({
  id: "crowd",
  manifest: { id: "crowd", name: "Crowd", version: "1", requires: [] },
  trusted: false,
  files: new Map([["characters.json", enc.encode(JSON.stringify({ add }))]]),
});
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  mods,
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-postduel-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const out = JSON.parse(
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    ["-B", path.join(ROOT, "tools/tests/mod_post_duel_check.py"), dir],
    { encoding: "utf8", maxBuffer: 1 << 26 },
  )
    .trim()
    .split("\n")
    .pop(),
);
if (!process.env.KEEP) fs.rmSync(dir, { recursive: true, force: true });
else console.log(dir);
assert.ok(
  out.problems.some((p) => /Bad pack names packs that do not exist/.test(p)),
  "the wrong pack is reported",
);
const results = Object.entries(out.results);
assert.ok(results.length >= 7, "every mod duelist and Yugi");
for (const [opponent, result] of results)
  assert.ok(
    !result.error &&
      result.stage === "shop" &&
      result.routes?.length &&
      result.shop > 0,
    `opponent ${opponent}: ${JSON.stringify(result)}`,
  );
console.log(
  `PASS mod post-duel: the first duel won against ${results.length} opponents (mod duelists with missing fields too) reaches the shop with routes and items`,
);
