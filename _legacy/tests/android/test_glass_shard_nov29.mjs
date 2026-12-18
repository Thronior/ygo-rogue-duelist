// Glass Shard is a shadow relic with an old id (no cursed_ prefix). Collection, Stats, duel prompts, run cards and the
// cheat panel used to file it with the normal relics (Chinese Discord report, 2026-11-29). They now test for a cursed_ id
// or an upside/drawback split (artifactInfo parts), like the relic inspect window already did.
import assert from "node:assert/strict";
import fs from "node:fs";
import { sortRelicCollection, isShadowRelic } from "./web/relic-collection.js";
const content = JSON.parse(
  fs.readFileSync(new URL("./web/content.json", import.meta.url), "utf8"),
);
const shadowPool = JSON.parse(
  fs.readFileSync(
    new URL("../data/cursed-relics.json", import.meta.url),
    "utf8",
  ),
).approved;
for (const id of shadowPool.filter((id) => content.artifacts[id]))
  assert.ok(isShadowRelic(id, content.artifactInfo), id + " is a shadow relic");
const normal = Object.keys(content.artifacts).filter(
  (id) => !shadowPool.includes(id) && !id.startsWith("cursed_"),
);
assert.deepEqual(
  normal.filter((id) => isShadowRelic(id, content.artifactInfo)),
  [],
  "no normal relic is filed as shadow",
);
const rows = ["glass_shard", "ankh"].map((id) => ({
  id,
  name: content.artifacts[id][0],
}));
const sorted = sortRelicCollection(
  rows,
  content.artifacts,
  content.fusedRelics,
  content.artifactInfo,
);
assert.equal(
  sorted.find((r) => r.id === "glass_shard").relicKind,
  "Shadow Relics",
);
assert.equal(sorted.find((r) => r.id === "ankh").relicKind, "Normal Relics");
const mobile = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
assert.ok(
  !/startsWith\('cursed_'\)\?'Shadow relic effect'/.test(mobile) &&
    !/table\('Shadow relics',rows\.filter\(t=>t\.id\.startsWith/.test(mobile),
  "mobile.js no longer splits by the prefix alone",
);
console.log(
  `PASS Glass Shard and every shadow relic (${shadowPool.length}) are filed as shadow relics`,
);
