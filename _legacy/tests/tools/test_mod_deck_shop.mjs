// Deck rules, packs, relic shop fields and unlocks tied to achievements from a mod (user, 2026-12-09), end to end: a mod
// made of deck-rules.json, packs.json, relics.json, achievements.json and characters.json is merged into the game's real
// files (android/web/mod-merge.js), the real campaign runs it (mod_deck_shop_check.py), and the deck editor's own
// helpers (deck-minimum.js) read the rules Python hands them and must agree with Python's checks.
//   runtime/ai/node.exe tools/tests/test_mod_deck_shop.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { describeMod } from "../../android/web/mod-format.js";
import {
  deckMinimum,
  deckMaximum,
  extraMaximum,
  copyLimit,
  cardLimit,
  overCopyLimit,
  copyLimitText,
  banMark,
  tapLimit,
  stackLimit,
} from "../../android/web/deck-minimum.js";
import { applyTaps, groupStacks } from "../../android/web/deck-stacks.js";
import {
  loadoutUnlocked,
  loadoutLockText,
} from "../../android/web/loadouts.js";
import { modLocked, modLockText } from "../../android/web/mod-unlocks.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const POT = 55144522;
const lob = readJson(path.join(ROOT, "data/packs.json")).find(
  (p) => p.id === "EN-LOB",
);
const commons = lob.common.slice(0, 14),
  rares = lob.rare.slice(0, 4);
const SEMI = commons[5];

const files = {
  "deck-rules.json": {
    min: 20,
    max: 45,
    extra: 10,
    banlist: "opening",
    changes: [
      { every: "duel", add: { min: 1 } },
      { if: { duel: { min: 4 } }, set: { banlist: "late" } },
    ],
    banlists: {
      opening: { limited: ["Pot of Greed"] },
      late: { forbidden: [POT], semi_limited: [SEMI] },
    },
  },
  "packs.json": {
    add: [
      {
        id: "MOD-SLOTS",
        name: "Slot Pack",
        common: commons,
        rare: rares,
        price: 50,
        characters: [0],
        rarities: Object.fromEntries([
          ...commons.map((c) => [c, ["Common"]]),
          [rares[0], ["Ultra Rare"]],
          [rares[1], ["Ultra Rare"]],
          [rares[2], ["Super Rare"]],
          [rares[3], ["Rare"]],
        ]),
        slots: [
          { from: "rare", count: 1, rarity: { "Ultra Rare": 1 } },
          { from: "common", count: 4 },
        ],
      },
      {
        id: "MOD-SMALL",
        name: "Small Pack",
        common: commons,
        rare: rares,
        cards_per_pack: 5,
        unlock: {
          metric: "mod:t_wins",
          target: 2,
          description: "Win 2 test runs",
        },
      },
      {
        id: "MOD-ACH",
        name: "Hunter Pack",
        common: commons,
        rare: rares,
        unlock: { achievement: "boss-hunter" },
      },
    ],
  },
  "relics.json": {
    add: [
      {
        key: "lvl_charm",
        name: "Level Charm",
        price: 60,
        effect: "atk",
        amount: 100,
        levels: 3,
        level_up: { when: "duel_won", every: 2 },
        rarity: "rare",
        never_for: [1],
      },
      {
        key: "locked_charm",
        name: "Locked Charm",
        price: 60,
        effect: "atk",
        amount: 100,
        unlock: {
          metric: "mod:t_wins",
          target: 2,
          description: "Win 2 test runs",
        },
      },
    ],
  },
  "achievements.json": {
    add: [
      {
        id: "boss-hunter",
        name: "Boss Hunter",
        description: "Beat a boss.",
        metric: "mod:bosses",
        target: 1,
        reward: "Bragging rights",
      },
    ],
  },
  "characters.json": {
    add: [
      {
        key: "tester",
        name: "Tester",
        sprite: "characters/tester.png",
        pack: "EN-LOB",
        unlock: { achievement: "boss-hunter" },
      },
    ],
    loadouts: {
      0: [
        {
          name: "Hunter Kit",
          supporting_packs: ["EN-MRD", "EN-MRL"],
          unlock: { achievement: "boss-hunter" },
        },
      ],
    },
  },
};
const enc = new TextEncoder();
const mod = {
  id: "deckshop",
  manifest: { id: "deckshop", name: "Deck Shop", version: "1" },
  trusted: false,
  files: new Map(
    Object.entries(files).map(([k, v]) => [k, enc.encode(JSON.stringify(v))]),
  ),
};
assert.ok(describeMod(mod.files).includes("deck rules, 2 banlists"));
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
for (const f of [
  "game/mod_deck_rules.py",
  "game/mod_unlocks.py",
  "game/mod_shop.py",
])
  assert.ok(campaign[f], `${f} ships with the campaign files`);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-deckshop-"));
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
      ["-B", path.join(ROOT, "tools/tests/mod_deck_shop_check.py"), dir],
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

// ---- Deck rules: minimum 20 +1 per duel played, Pot of Greed Limited, Forbidden from duel 4 on ----------------------------
assert.deepEqual(
  [0, 1, 3, 8].map((r) => out.deck[r].minimum),
  [20, 21, 23, 28],
);
assert.equal(out.deck[0].maximum, 45);
assert.equal(out.deck[0].extra, 10);
assert.equal(out.deck[0].copies, 3);
assert.equal(out.deck[0].pot, 1, "Limited in the opening list");
assert.equal(out.deck[3].pot, 0, "Forbidden from duel 4 on");
assert.equal(out.deck[3].view.banlist, "late");
assert.equal(
  out.burden,
  31,
  "Collector's Burden adds 10 on top of the mod's minimum",
);
assert.deepEqual(
  out.limiter,
  [null, 1],
  "Broken Limiter lifts the general limit; the list stays",
);
assert.equal(out.auto_ok, null, "auto-build makes a legal deck");
assert.ok(out.auto_pots <= 1, "auto-build keeps to the list");
assert.match(out.validate_duel1, /Pot of Greed.*at most 1/);
assert.match(out.validate_duel4, /Pot of Greed is Forbidden/);
assert.equal(out.trimmed[1], 0, "a new list takes the Forbidden copies out");
assert.equal(out.trimmed[2], null, "and the deck is legal again");

// The deck editor (deck-minimum.js) agrees with Python for every duel.
const cards = new Map([
  [POT, { id: POT, name: "Pot of Greed", data: { type: 2 } }],
  [SEMI, { id: SEMI, name: "Semi", data: { type: 17 } }],
  [1, { id: 1, name: "Plain", data: { type: 17 } }],
]);
for (const r of [0, 1, 3, 8]) {
  const view = out.deck[r].view,
    run = {
      round: r,
      artifacts: [],
      deck_rules: view,
      pool: [POT, POT, POT, SEMI, SEMI, SEMI, 1],
      selected: [0, 1, 2, 3, 4, 5, 6],
    };
  assert.equal(deckMinimum(run), out.deck[r].minimum, `minimum, duel ${r + 1}`);
  assert.equal(deckMaximum(run), out.deck[r].maximum);
  assert.equal(extraMaximum(run), out.deck[r].extra);
  assert.equal(copyLimit(run), out.deck[r].copies);
  assert.equal(
    cardLimit(run, cards.get(POT)),
    out.deck[r].pot,
    `Pot of Greed's limit, duel ${r + 1}`,
  );
  run.artifacts = ["cursed_collectors_burden"];
  assert.equal(deckMinimum(run), out.deck[r].minimum + 10);
  run.artifacts = [];
}
{
  const run = {
    round: 3,
    artifacts: [],
    deck_rules: out.attached,
    pool: [POT, SEMI, SEMI, SEMI, 1],
    selected: [0, 1, 2, 3, 4],
  };
  assert.ok(
    out.attached.cards[String(SEMI)] === 2 ||
      out.attached.cards[String(SEMI)] === undefined,
  );
  run.deck_rules = { ...out.deck[3].view, cards: { [POT]: 0, [SEMI]: 2 } };
  const over = overCopyLimit(run, (id) => cards.get(id));
  assert.deepEqual(over.map((x) => [x.name, x.limit]).sort(), [
    ["Pot of Greed", 0],
    ["Semi", 2],
  ]);
  assert.match(banMark(run, cards.get(POT)), /Forbidden/);
  assert.match(banMark(run, cards.get(SEMI)), /Semi-Limited/);
  assert.equal(banMark(run, cards.get(1)), "");
  assert.match(copyLimitText(run), /Banlist “late”/);
  // Taps stop at each card's own limit; stacks count as full there.
  const taps = applyTaps(
    { ...run, selected: [] },
    [],
    [
      { op: "toggle", index: 0 },
      { op: "toggle", index: 1 },
      { op: "toggle", index: 2 },
      { op: "toggle", index: 3 },
    ],
    tapLimit(run, (id) => cards.get(id)),
  );
  assert.deepEqual([taps.selected, taps.blocked], [[1, 2], 2]);
  const stacks = groupStacks(
    [1, 2, 3],
    run,
    [1, 2],
    stackLimit(run, (id) => cards.get(id)),
  );
  assert.equal(stacks.stack(1).atLimit, true);
}

// ---- Packs ------------------------------------------------------------------------------------------------------------------
assert.deepEqual(out.slots, {
  sizes: [5],
  rare_first: true,
  ultra: true,
  unique: true,
});
assert.deepEqual(out.small, [5], "cards_per_pack 5");
assert.ok(
  Math.abs(out.odds_total - 5) < 0.05,
  `the odds window adds up to the pack's 5 cards (${out.odds_total})`,
);
assert.deepEqual(
  out.pack_for,
  [true, false, false],
  "a character-only pack: Yami Yugi only",
);
assert.deepEqual(
  out.price,
  [50, [35]],
  "the mod pack costs 50, the game packs 35",
);

// ---- Unlocks tied to achievements -------------------------------------------------------------------------------------------
assert.deepEqual(out.locked_before, {
  small: false,
  ach: false,
  relic: false,
  loadout: false,
  relic_shop: false,
});
assert.deepEqual(out.locked_after, {
  small: true,
  ach: true,
  relic: true,
  loadout: true,
});
assert.equal(out.mod_locks["pack:MOD-SMALL"].text, "Win 2 test runs");
assert.equal(out.mod_locks["pack:MOD-ACH"].id, "mod:Deck Shop:boss-hunter");
assert.equal(out.mod_locks["pack:MOD-ACH"].text, "Beat a boss.");
const hunter = out.rows["mod:Deck Shop:boss-hunter"];
assert.ok(hunter.done);
for (const thing of [
  "the pack Hunter Pack",
  "the loadout Hunter Kit",
  "the duelist Tester",
])
  assert.ok(
    hunter.reward.includes(thing),
    `Boss Hunter's reward lists ${thing}: ${hunter.reward}`,
  );
assert.ok(hunter.reward.startsWith("Bragging rights; Unlocks"));
assert.deepEqual(out.rows["unlock:pack:MOD-SMALL"], {
  reward: "Unlocks the pack Small Pack",
  done: true,
  description: "Win 2 test runs",
});
assert.deepEqual(out.rows["unlock:relic:locked_charm"], {
  reward: "Unlocks the relic Locked Charm",
  done: true,
  description: "Win 2 test runs",
});
assert.equal(
  out.tester.rule.metric,
  "mod:bosses",
  "the duelist unlocks with the achievement's own counter",
);
assert.equal(out.tester.row, false, "no second row for the duelist");
// The character screen's loadout lock reads the same profile data.
const base = {
  extra_loadouts: [
    { name: "Hunter Kit", unlock: { achievement: "boss-hunter" } },
  ],
};
const locked = {
  mod_locks: {
    "loadout:0:Hunter Kit": { id: "x", text: "Beat a boss.", done: false },
  },
};
assert.equal(loadoutUnlocked(locked, 0, 2, base), false);
assert.equal(loadoutLockText(base, 2, locked, 0), "Beat a boss.");
assert.equal(
  loadoutUnlocked(
    { mod_locks: { "loadout:0:Hunter Kit": { done: true } } },
    0,
    2,
    base,
  ),
  true,
);
assert.equal(
  modLockText({ mod_locks: out.mod_locks }, "pack", "MOD-SMALL"),
  "Locked: Win 2 test runs",
);
assert.equal(modLocked({ mod_locks: out.mod_locks }, "pack", "EN-LOB"), null);

// ---- Relics -----------------------------------------------------------------------------------------------------------------
assert.equal(out.rarity, 0.25, '"rare" weighs a quarter');
assert.deepEqual(out.never_for, [true, false], "never offered to Seto Kaiba");
assert.equal(
  out.pool_owned,
  true,
  "a relic with levels stays in the shop while it can level up",
);
assert.equal(out.level_after_2_wins, 2, "two won duels level it up");
assert.equal(out.pool_max, false, "not offered at its top level");
assert.match(out.text, /up to Level 3/);
assert.equal(out.info_levels, 3);
console.log("test_mod_deck_shop: ok");
