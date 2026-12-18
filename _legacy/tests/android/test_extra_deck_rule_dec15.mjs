// One Extra Deck rule everywhere (user, Dec 15: "make them all match for the mod maker and modders' ease"): Fusion,
// Synchro, Xyz and Link Monsters count as Extra Deck cards in the game, the deck editors, deck checks, the Draft Worker,
// mods, the Mod Maker and Python; Ritual and Pendulum Monsters stay Main Deck cards. Thousand-Hand Rite's Ritual
// Monsters keep going to its own Extra Deck vault in the Duel (user: "make sure the ritual relic that puts them in the
// extra deck still works").
import { has, squash } from "../tools/source-text.mjs";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  EXTRA_DECK_TYPES,
  isExtraType,
  isExtraDeckCard,
  isExtraTypeName,
} from "./web/extra-deck.js";
import * as search from "./web/card-search.js";
import * as makerLib from "../mod-maker/lib/extra-deck.js";
import { deckIssues, placeCard } from "../mod-maker/deck-rules.js";
import { validateDeck } from "./web/collector-rules.js";

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) failed++;
};
const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

// The rule itself.
const T = {
  normal: 0x11,
  effect: 0x21,
  fusion: 0x41,
  ritual: 0x81,
  ritualEffect: 0xa1,
  synchro: 0x2021,
  xyz: 0x800021,
  link: 0x4000021,
  pendulum: 0x1000021,
  spell: 2,
  trap: 4,
};
for (const k of ["fusion", "synchro", "xyz", "link"])
  check(
    isExtraType(T[k]) && isExtraDeckCard({ data: { type: T[k] } }),
    `${k} is an Extra Deck card`,
  );
for (const k of [
  "normal",
  "effect",
  "ritual",
  "ritualEffect",
  "pendulum",
  "spell",
  "trap",
])
  check(!isExtraType(T[k]), `${k} is a Main Deck card`);
check(
  !isExtraDeckCard(null) && !isExtraDeckCard({}),
  "a missing card is no Extra Deck card",
);
for (const n of [
  "Fusion Monster",
  "Synchro Monster",
  "Xyz Monster",
  "Link Monster",
  "Synchro Tuner Effect Monster",
])
  check(isExtraTypeName(n), `"${n}" names an Extra Deck card`);
for (const n of [
  "Ritual Monster",
  "Ritual Effect Monster",
  "Effect Monster",
  "Pendulum Effect Monster",
  "Spell Card",
  "",
  undefined,
])
  check(!isExtraTypeName(n), `"${n}" names a Main Deck card`);
check(
  search.EXTRA_DECK_TYPES === EXTRA_DECK_TYPES &&
    search.isExtraDeckCard === isExtraDeckCard,
  "card-search.js re-exports the same rule (deck editor split)",
);
check(
  read("mod-maker/lib/extra-deck.js") === read("android/web/extra-deck.js") &&
    makerLib.EXTRA_DECK_TYPES === EXTRA_DECK_TYPES,
  "the Mod Maker uses an exact copy (tools/sync_mod_maker_lib.py)",
);
check(
  has(read("tools/sync_mod_maker_lib.py"), "'extra-deck.js'"),
  "the Maker lib sync keeps that copy current",
);

// No count or check is left on Fusion only.
const files = [
  "android/web/mobile.js",
  "android/web/draft-ui.js",
  "android/web/tag-ui.js",
  "android/web/collector-rules.js",
  "android/web/collector-ui.js",
  "android/web/cpu-deck-editor.js",
  "android/web/cpu-deck-model.js",
  "android/web/deck-slots.js",
  "multiplayer/cloudflare/draft-pool.mjs",
];
for (const f of files) {
  const t = read(f);
  check(
    !/data\??\.type&64|\.type&64\b|t&64\)\)\)/.test(
      t.replace(/cardBadges[^\n]*/, ""),
    ),
    `${f}: no Fusion-only Extra Deck count`,
  );
}
check(
  /!isExtraType\(card\.data\?\.type\)/.test(read("android/web/mod-merge.js")),
  "mod-merge.js: a mod may put any Extra Deck monster in an Extra Deck",
);
check(
  /isExtraTypeName\(c\.type\)/.test(read("mod-maker/store.js")) &&
    /isExtra:id=>isExtraTypeName/.test(read("mod-maker/deck-builder.js")),
  "Mod Maker checks and deck builder use the rule",
);

// The Mod Maker's deck checks with that rule.
const types = new Map([
  [1, "Synchro Monster"],
  [2, "Effect Monster"],
  [3, "Fusion Monster"],
  [4, "Ritual Monster"],
  [5, "Link Monster"],
]);
const opts = {
  isExtra: (id) => isExtraTypeName(types.get(id)),
  name: (id) => `#${id}`,
};
const main = [...Array(39)].map((_, i) => 100 + Math.floor(i / 3)).concat([4]);
check(
  deckIssues({ main, extra: [1, 3, 5] }, opts).length === 0,
  "Maker: Synchro, Fusion and Link in the Extra Deck pass",
);
check(
  deckIssues({ main: [...main, 1], extra: [] }, opts).some((s) =>
    /#1 is an Extra Deck monster/.test(s),
  ),
  "Maker: a Synchro in the Main Deck is flagged",
);
check(
  deckIssues({ main, extra: [4] }, opts).some((s) =>
    /#4 is not a Fusion, Synchro, Xyz or Link Monster/.test(s),
  ),
  "Maker: a Ritual Monster in the Extra Deck is flagged",
);
check(
  placeCard({ main: [], extra: [] }, 5, "main", opts).section === "extra" ||
    placeCard({ main: [], extra: [] }, 5, "main", opts).to === "extra" ||
    JSON.stringify(
      placeCard({ main: [], extra: [] }, 5, "main", opts),
    ).includes("extra"),
  "Maker: adding a Link Monster puts it in the Extra Deck",
);

// Online deck checks (collector-rules.js, shared with the rooms Worker).
const cards = [
  { id: 10, name: "Main", data: { type: 0x21 } },
  { id: 11, name: "Syn", data: { type: 0x2021 } },
  { id: 12, name: "Rit", data: { type: 0x81 } },
];
const pool = [...Array(40).fill(10), 11, 12];
const ok = validateDeck(
  { main: Array(40).fill(10), side: [], extra: [11] },
  pool,
  cards,
  null,
  true,
);
check(
  !ok.some((e) => /Fusion Deck/.test(e)),
  "online: a Synchro in the Extra Deck passes",
);
check(
  validateDeck(
    { main: [...Array(39).fill(10), 11], side: [], extra: [] },
    pool,
    cards,
    null,
    true,
  ).some((e) => /belong in the Fusion Deck/.test(e)),
  "online: a Synchro in the Main Deck is refused",
);
check(
  validateDeck(
    { main: Array(40).fill(10), side: [], extra: [12] },
    pool,
    cards,
    null,
    true,
  ).some((e) => /Only Fusion Monsters/.test(e)),
  "online: a Ritual Monster in the Extra Deck is refused",
);

// Python: campaign.is_extra.
import { fileURLToPath } from "node:url";
const rootPath = fileURLToPath(root);
const py = spawnSync(
  rootPath + "python/python.exe",
  [
    "-c",
    'import sys;sys.path.insert(0,"game");import campaign as g;print(hex(g.EXTRA_DECK_TYPES))',
  ],
  { cwd: rootPath, encoding: "utf8" },
);
check(
  String(py.stdout).trim() === `0x${EXTRA_DECK_TYPES.toString(16)}`,
  `campaign.EXTRA_DECK_TYPES matches (${String(
    py.stdout || py.stderr || py.error,
  )
    .trim()
    .split("\n")
    .pop()})`,
);

// Thousand-Hand Rite still sets Ritual Monsters aside in its own Extra Deck vault (relics_dec10_c.py, duel.js riteVault):
// the rule never makes a Ritual Monster an Extra Deck card, so the saved deck keeps them in the Main Deck and the relic
// moves them in the Duel only.
const rite = read("game/relics_dec10_c.py");
check(
  /def thousand_hand_rite\(\)/.test(rite) &&
    /IsType\(TYPE_RITUAL\)/.test(rite) &&
    /RITE_HINT/.test(rite),
  "Thousand-Hand Rite still vaults Ritual Monsters",
);
check(
  /riteVault/.test(read("android/web/mobile.js")) &&
    /riteVault/.test(read("android/web/duel.js")),
  "the Extra Deck pile still lists the vault",
);
check(
  !isExtraType(0x81) && !isExtraType(0xa1),
  "Ritual Monsters stay Main Deck cards in deck counts, so the relic finds them in the Deck",
);

console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
