// The shop in mods (shop.json, user 2026-12-10), end to end: a mod with shop items, price changes, looks and a hooks.py is
// merged into the game's real files (android/web/mod-merge.js) and the real campaign stocks and sells (mod_shop_check.py).
//   runtime/ai/node.exe tools/tests/test_mod_shop.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign, patchContent } from "../../android/web/mod-merge.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const enc = new TextEncoder();
const shop = {
  items: [
    {
      id: "tent",
      name: "Healer's tent",
      text: "Gain 1000 LP.",
      price: 30,
      gives: { lp: 1000 },
    },
    {
      id: "crate",
      name: "Card crate",
      text: "Get Dark Magician and 2 random cards.",
      price: 50,
      limit: 1,
      gives: {
        cards: [46986414],
        random_cards: { from: [89631139, 40640057], n: 2 },
      },
    },
    {
      id: "kaiba_only",
      name: "Kaiba deal",
      price: 10,
      characters: [1],
      gives: { coins: 5 },
    },
    { id: "never", name: "Never here", price: 10, chance: 0 },
  ],
  prices: { pack: 2, reroll: 0.5 },
  ui: {
    lines: { welcome: ["Pegasus runs this shop today."] },
    hide: ["buy_all", "nonsense"],
    labels: { relics: "Trinkets" },
    accent: "#7fd3ff",
  },
};
const hooks =
  'def on_shop_stocked(run, items, rng):\n    items.append(dict(kind="mod", id="code:free", name="Code gift", text="", icon="", price=0, sold=False, code=True))\n\n' +
  'def on_shop_item_bought(run, item, rng, obtained):\n    if item.get("id") == "code:free":\n        run["gold"] = run.get("gold", 0) + 99\n';
const mod = {
  id: "shopmod",
  manifest: { id: "shopmod", name: "Shop Mod", version: "1" },
  trusted: true,
  files: new Map([
    ["shop.json", enc.encode(JSON.stringify(shop))],
    ["code/python/hooks.py", enc.encode(hooks)],
  ]),
};
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
assert.ok(
  campaign["game/mod_shop_items.py"],
  "mod_shop_items.py ships with the campaign files",
);
assert.equal(JSON.parse(campaign["mods/shop.json"])[0].data.items.length, 4);
// The shop screen's looks.
const content = { cards: [], artifacts: {}, artifactInfo: {} };
patchContent(content, [mod], []);
assert.deepEqual(content.modShop, {
  labels: { relics: "Trinkets" },
  hide: ["buy_all"],
  lines: { welcome: ["Pegasus runs this shop today."] },
  accent: "#7fd3ff",
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-shopmod-"));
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
      ["-B", path.join(ROOT, "tools/tests/mod_shop_check.py"), dir],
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
assert.deepEqual(
  out.yugi_items.sort(),
  ["code:free", "shopmod:crate", "shopmod:tent"],
  "items for anyone, not the Kaiba-only or chance-0 one, plus the hook's",
);
assert.ok(out.kaiba_items.includes("shopmod:kaiba_only"));
assert.equal(out.pack_price, out.plain_pack_price * 2, "packs cost double");
assert.equal(out.reroll_price, 5, "the first reroll costs half of 10");
assert.equal(out.reroll_factor, 0.5, "the shop screen gets the reroll factor");
assert.equal(out.tent.lp, 1000, "the tent heals 1000 LP");
assert.equal(out.tent.gold, -30, "and costs 30 coins");
assert.ok(
  out.crate.cards.includes(46986414) && out.crate.cards.length === 3,
  "the crate gives Dark Magician and 2 random cards",
);
assert.ok(
  out.crate.cards.slice(1).every((c) => [89631139, 40640057].includes(c)),
);
assert.equal(
  out.crate_again,
  false,
  '"limit": 1 keeps it out of the next stock',
);
assert.equal(out.code_gift_gold, 99, "on_shop_item_bought ran");
console.log("PASS test_mod_shop");
