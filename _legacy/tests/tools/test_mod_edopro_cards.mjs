// Cards added from EDOPro (user, 2026-12-09: "adding cards that aren't in the game yet but are in the edopro database";
// "just paste a list of card IDs or a .ydk file ... it autofetches the images and card effect LUAs"). The Mod Maker's
// Add cards window (mod-maker/edopro.js edoproCard) writes such a card with its official ID and EDOPro's numbers in
// `data`. Checks that:
//   1. the Maker's EDOPro list (mod-maker/data/edopro-cards.json) has only cards the game lacks, none in the mod ranges,
//      and says truly which ones the game ships a script for;
//   2. a card written the Maker's way loads with no problems: content.json, the duel engine's numbers (Ash Blossom is a
//      Tuner: EDOPro's type bits are kept), its picture path, and the game's own copy of its official script;
//   3. the game ships the script of every EDOPro card with an effect, except the ones the list marks.
//   runtime/ai/node.exe tools/tests/test_mod_edopro_cards.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  patchContent,
  patchEngineData,
  patchScripts,
} from "../../android/web/mod-merge.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const rows = readJson(path.join(ROOT, "mod-maker/data/edopro-cards.json")),
  scripts = readJson(path.join(WEB, "scripts.json"));
const gameIds = new Set(
  readJson(path.join(ROOT, "mod-maker/data/game-data.json")).cards.map(
    (c) => c[0],
  ),
);

// ---- 1. The list ---------------------------------------------------------------------------------------------------------
assert.ok(rows.length > 9000, "EDOPro cards the game lacks: " + rows.length);
assert.ok(
  rows.every((r) => !gameIds.has(r[0])),
  "no card the game already has",
);
assert.ok(
  rows.every((r) => r[0] < 191000000),
  "no card in the randomized or mod ranges",
);
for (const r of rows)
  assert.equal(
    r[14],
    +(`c${r[0]}.lua` in scripts || (!!r[10] && `c${r[10]}.lua` in scripts)),
    `script flag of ${r[0]} ${r[1]}`,
  );
const effect = (r) => !!(r[3] & 0x6) || !!(r[3] & 0x20);
const fetched = rows
  .filter((r) => !r[14] && effect(r) && !r[10])
  .map((r) => r[1]);
assert.ok(
  fetched.length <= 5,
  "cards whose script the Maker has to fetch: " + fetched.join(", "),
);

// ---- 2. A card as the Maker writes it -----------------------------------------------------------------------------------
const ash = rows.find((r) => r[0] === 14558127);
assert.ok(ash, "Ash Blossom is in the list");
const card = {
  id: ash[0],
  name: ash[1],
  type: "Effect Monster",
  race: "Zombie",
  attribute: "FIRE",
  level: ash[6] & 0xff,
  atk: ash[7],
  defense: ash[8],
  desc: ash[2],
  packs: [{ pack: "EN-LOB", rarity: "Common" }],
  data: {
    type: ash[3],
    race: String(ash[4]),
    attribute: ash[5],
    setcodes: ash[9],
  },
};
const json = (v) => new TextEncoder().encode(JSON.stringify(v));
const mod = {
  id: "edo-test",
  manifest: { id: "edo-test", name: "EDO Test" },
  trusted: false,
  files: new Map([
    ["mod.json", json({ id: "edo-test", name: "EDO Test", version: "1.0.0" })],
    ["cards/cards.json", json({ add: [card] })],
    ["cards/art/14558127.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xd9])],
  ]),
};
const problems = [];
const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  problems,
  new Set(["cards/art/14558127.jpg"]),
);
assert.deepEqual(problems, [], "no problems");
const shown =
  (content.cards || content.CARDS || []).find?.((c) => c.id === 14558127) ||
  Object.values(content)
    .flat()
    .find?.((c) => c && c.id === 14558127);
assert.ok(shown, "the card is in content.json");
const engine = patchEngineData(readJson(path.join(WEB, "engine-data.json")), [
  mod,
])["14558127"];
assert.equal(engine.type, 0x1021, "EDOPro's type bits (Tuner) are kept");
assert.equal(engine.race, "16", "Zombie");
assert.equal(engine.attribute, 0x4, "FIRE");
assert.equal(engine.level, 3);
assert.equal(engine.defense, 1800);
const merged = patchScripts({ ...scripts }, [mod]);
assert.ok(
  merged["c14558127.lua"]?.includes("s.initial_effect"),
  "the game's copy of EDOPro's official script runs the card",
);
console.log(
  `PASS EDOPro cards: ${rows.length} in the Maker's list, script flags true, Ash Blossom loads with its official script (${fetched.length === 1 ? "1 card needs" : fetched.length + " cards need"} a fetched script: ${fetched.join(", ")})`,
);
