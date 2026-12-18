// LEVEL UP (user, 2026-11-29): "Level Up!" is in the starting hand even when the Deck has none. The relic's opening takes the
// Deck's copy if there is one, otherwise a new one from outside the Duel (Free Duels and Draft add no copy to the Deck).
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
const read = (n) =>
    JSON.parse(
      fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url)),
    ),
  meta = read("content"),
  data = read("engine-data"),
  scripts = read("scripts");
const py = fileURLToPath(new URL("../python/python.exe", import.meta.url)),
  root = fileURLToPath(new URL("../", import.meta.url));
const lua = execFileSync(
  py,
  [
    "-B",
    "-c",
    'import sys;sys.path.insert(0,"game");import artifact_effects as a;print(a.effect("starting_level_up",0))',
  ],
  { cwd: root, encoding: "utf8" },
);
const id = (n) => meta.cards.find((c) => c.name === n).id,
  LEVEL_UP = 25290459;
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  scripts,
]);
const hand = () =>
  e
    .query(0, L.HAND)
    .filter(Boolean)
    .map((c) => c.code);
try {
  const plain = Array(40).fill(id("Battle Ox"));
  e.start(plain, plain, 8000, 8000, 5, 11, [], [], lua, 5);
  assert.ok(
    hand().includes(LEVEL_UP),
    "no Level Up! in the Deck: one from outside the Duel is in the starting hand",
  );
  assert.equal(
    e.query(0, L.DECK).filter(Boolean).length +
      hand().filter((c) => c !== LEVEL_UP).length,
    40,
    "the Deck keeps all 40 of its own cards (the copy is extra)",
  );
  const withOne = [...Array(39).fill(id("Battle Ox")), LEVEL_UP];
  e.start(withOne, plain, 8000, 8000, 5, 12, [], [], lua, 5);
  assert.equal(
    hand().filter((c) => c === LEVEL_UP).length,
    1,
    "with one in the Deck, that copy is used (only one in hand)",
  );
  assert.ok(
    !e
      .query(0, L.DECK)
      .filter(Boolean)
      .some((c) => c.code === LEVEL_UP),
    "and it left the Deck",
  );
} finally {
  e.destroy?.();
}
console.log(
  "PASS LEVEL UP: Level Up! in the starting hand with or without one in the Deck",
);
