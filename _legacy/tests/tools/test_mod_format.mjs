// Mod loader building blocks (docs/modding/DESIGN.md): the merge rule, the manifest, load order and ZIP round trips.
// Run: runtime/ai/node.exe tools/tests/test_mod_format.mjs
import assert from "node:assert/strict";
import {
  applyPatch,
  mergeValue,
  checkManifest,
  inspectMod,
  loadOrder,
  describeMod,
} from "../../android/web/mod-format.js";
import { readZip, writeZip, cleanPath } from "../../android/web/mod-zip.js";

// Lists of objects match on "id": add, change (deep merge, "+"/"-" list edits) and remove.
const packs = [
  { id: "A", name: "Alpha", common: [1, 2, 3], rarities: { 1: ["Common"] } },
  { id: "B", name: "Beta", common: [] },
];
const out = applyPatch(packs, {
  add: [{ id: "C", name: "Gamma", common: [] }],
  change: { A: { common: { "+": [9], "-": [2] }, rarities: { 9: ["Rare"] } } },
  remove: ["B"],
});
assert.deepEqual(
  out.map((p) => p.id),
  ["A", "C"],
);
assert.deepEqual(out[0].common, [1, 3, 9]);
assert.deepEqual(out[0].rarities, { 1: ["Common"], 9: ["Rare"] });
assert.equal(packs[0].common.length, 3, "the original list is not changed");
// Adding an id that exists replaces that entry instead of duplicating it.
assert.equal(
  applyPatch(packs, { add: [{ id: "A", name: "New" }] }).filter(
    (p) => p.id === "A",
  ).length,
  1,
);
// Objects keyed by id, a whole-value replace, null deletes a field, and a non-patch value replaces.
assert.deepEqual(
  applyPatch(
    { x: { a: 1 }, y: { b: 2 } },
    { change: { x: { a: null, c: 3 } }, remove: ["y"], add: { z: { d: 4 } } },
  ),
  { x: { c: 3 }, z: { d: 4 } },
);
assert.deepEqual(applyPatch([1, 2], { replace: [3] }), [3]);
assert.deepEqual(mergeValue([1, 2], [5]), [5]);
// A custom key ("key") for lists matched on something else than "id".
assert.deepEqual(
  applyPatch([{ key: "k1", v: 1 }], { key: "key", change: { k1: { v: 2 } } }),
  [{ key: "k1", v: 2 }],
);

// Manifest
assert.throws(() => checkManifest({ name: "x" }), /id/);
assert.throws(() => checkManifest({ id: "Bad Id", name: "x" }), /id/);
assert.throws(
  () => checkManifest({ id: "ok", name: "x", format: 99 }),
  /newer/,
);
const m = checkManifest({
  id: "anime-cards",
  name: " Anime Cards ",
  separateSave: true,
  requires: ["base", "../evil"],
});
assert.equal(m.name, "Anime Cards");
assert.equal(m.separateSave, true);
assert.deepEqual(m.requires, ["base"]);

// Load order: loadAfter wins over the list order; a missing required mod is reported.
const mod = (id, extra = {}) => ({
  manifest: { id, name: id, loadAfter: [], requires: [], ...extra },
});
const { order, problems } = loadOrder([
  mod("a", { loadAfter: ["b"] }),
  mod("b"),
  mod("c", { requires: ["zzz"] }),
]);
assert.deepEqual(
  order.map((x) => x.manifest.id),
  ["b", "a", "c"],
);
assert.match(problems[0], /zzz/);

// Paths: no "..", no drive letters, backslashes become slashes.
assert.equal(cleanPath("a\\b/./c.json"), "a/b/c.json");
assert.equal(cleanPath("../x"), null);
assert.equal(cleanPath("C:/x"), null);

// ZIP round trip, a mod zipped inside its own folder, code detection and the summary.
const enc = new TextEncoder();
const files = new Map([
  ["mod.json", enc.encode(JSON.stringify({ id: "test-mod", name: "Test" }))],
  [
    "cards/cards.json",
    enc.encode(JSON.stringify({ add: [{ id: 201000001 }], change: {} })),
  ],
  ["code/main.js", enc.encode("export default()=>{}".repeat(20))],
  ["assets/sfx/a.wav", new Uint8Array(500).fill(7)],
]);
const back = await readZip(
  new Uint8Array(await (await writeZip(files)).arrayBuffer()),
);
assert.deepEqual([...back.keys()].sort(), [...files.keys()].sort());
for (const [k, v] of files) assert.deepEqual(back.get(k), v);
const nested = await readZip(
  new Uint8Array(
    await (
      await writeZip(new Map([...files].map(([k, v]) => ["my-mod/" + k, v])))
    ).arrayBuffer(),
  ),
);
assert.ok(
  nested.has("mod.json"),
  "a mod zipped inside its folder reads from the top",
);
const info = await inspectMod(back);
assert.deepEqual(info.code, ["code/main.js"]);
assert.equal(info.manifest.id, "test-mod");
assert.equal(info.hash.length, 64);
assert.deepEqual(describeMod(back), [
  "1 new card",
  "1 picture or sound",
  "1 code file",
]);
await assert.rejects(readZip(new Uint8Array([1, 2, 3])), /not a ZIP/);
console.log(
  "PASS mod format: merge rule, manifest, load order, paths, ZIP round trip",
);
