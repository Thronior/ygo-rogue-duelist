// Draft boosters honour a pack's rarity_weights (user, 2026-12-09: Sanctuary in the Sky less rare in every pack).
import test from "node:test";
import assert from "node:assert/strict";
import { openBooster } from "./draft-pool.mjs";
import catalog from "./draft-catalog.json" with { type: "json" };

const SANCTUARY = 56433456;
// A small seeded generator so the counts are repeatable.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const rate = (id, card, n, random) => {
  let hit = 0;
  for (let i = 0; i < n; i++) if (openBooster(id, random).includes(card)) hit++;
  return hit / n;
};

test("every Draft pack with Sanctuary in the Sky weights it x3", () => {
  const packs = catalog.packs.filter(
    (p) =>
      p.id.startsWith("DRAFT-") &&
      [...p.common, ...(p.rare || [])].includes(SANCTUARY),
  );
  assert.ok(
    packs.length >= 4,
    "Ishizu, Serenity, Tea and Yami Bakura carry it",
  );
  for (const p of packs) assert.equal(p.rarity_weights?.[SANCTUARY], 3, p.id);
});

test("the Worker booster pulls it about as often as the clients compute", () => {
  // Offline odds (pack_odds.py) after the change: Tea 23.3%, Serenity 24.1%; before x3 they were 8.6% and 8.9%.
  for (const [id, expected] of [
    ["DRAFT-TEA-GARDNER", 0.233],
    ["DRAFT-SERENITY-WHEELER", 0.241],
  ]) {
    const got = rate(id, SANCTUARY, 6000, seeded(7));
    assert.ok(Math.abs(got - expected) < 0.03, `${id}: ${got} vs ${expected}`);
  }
});

test("a pack without the weight still draws Sanctuary at the plain rate", () => {
  const pack = catalog.packs.find((p) => p.id === "DRAFT-TEA-GARDNER");
  const saved = pack.rarity_weights;
  try {
    pack.rarity_weights = {};
    const got = rate(pack.id, SANCTUARY, 6000, seeded(11));
    assert.ok(got < 0.12, `unweighted ${got}`);
  } finally {
    pack.rarity_weights = saved;
  }
});
