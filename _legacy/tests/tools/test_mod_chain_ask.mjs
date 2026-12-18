// A mod card's own Chain sometimes moments ("chain_ask", user 2026-12-10; android/web/duel-presentation.js), and the
// default for mod cards without them (user, Dec 11: ask when a monster is Summoned, an attack is declared or an effect is
// activated; content.json "mod_card" from mod-merge.js patchContent).
//   runtime/ai/node.exe tools/tests/test_mod_chain_ask.mjs
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const { chainWindowAllowed } = await import(
  pathToFileURL(resolve("android/web/duel-presentation.js")).href
);
const { patchContent } = await import(
  pathToFileURL(resolve("android/web/mod-merge.js")).href
);
const { OcgHintTiming: T } = await import(
  pathToFileURL(resolve("android/web/vendor/package/dist/index.js")).href
);
const cards = {
  1: { name: "Mine", desc: "", chain_ask: ["summon", "end_phase"] },
  2: { name: "Other", desc: "Draw 1 card." },
  3: { name: "Theirs", desc: "", chain_ask: ["any"], chain_ask_turn: "theirs" },
  4: {
    name: "Mod Trap",
    desc: "During the End Phase: gain 500 LP.",
    mod_card: true,
  },
  5: {
    name: "Mod Stopper",
    desc: "When a monster would be Summoned: Negate the Summon.",
    mod_card: true,
  },
  8: {
    name: "Mod Signal",
    desc: "When a monster you control is destroyed by battle and sent to the GY: Special Summon 1 monster from your hand.",
    mod_card: true,
    data: { type: 4 },
  },
  9: {
    name: "Mod Scripted",
    desc: "Special Summon 1 monster.",
    mod_card: true,
    data: { type: 4 },
  },
  6: { name: "Mod Own", desc: "", mod_card: true, chain_ask: ["end_phase"] },
  7: {
    name: "Mod Stat",
    desc: "Target 1 face-up monster; it gains 1000 ATK.",
    mod_card: true,
    data: { type: 4 },
  },
};
// The Mod Stat Trap's script reads like the game's Damage Step stat Traps, which the game's rules hold back at the attack declaration.
const scripts = {
  7: "EFFECT_FLAG_DAMAGE_STEP EVENT_FREE_CHAIN CATEGORY_ATKCHANGE",
  9: "e1:SetCode(EVENT_BATTLE_DESTROYED)",
};
const ctx = {
  turnPlayer: 0,
  phase: 4,
  card: (c) => cards[c],
  script: (c) => scripts[c],
};
const w = (codes, t, more = {}, mode = "sometimes", chain = []) =>
  chainWindowAllowed(
    { player: 0, selects: codes.map((code) => ({ code })), hint_timing: t },
    mode,
    chain,
    { ...ctx, ...more },
  );
// patchContent marks the cards a mod adds, not the game cards it changes.
const enc = new TextEncoder(),
  content = {
    cards: [{ id: 89631139, name: "Blue-Eyes White Dragon", desc: "" }],
    tokenCards: [],
  };
const mod = {
  id: "m",
  manifest: { id: "m", name: "M", version: "1" },
  trusted: false,
  files: new Map([
    [
      "cards/cards.json",
      enc.encode(
        JSON.stringify({
          add: [
            {
              id: 201000004,
              name: "New Trap",
              type: "Trap Card",
              race: "Normal",
              desc: "x",
            },
          ],
          change: { 89631139: { name: "Blue-Eyes" } },
        }),
      ),
    ],
  ]),
};
patchContent(content, [mod], []);
const marked = Object.fromEntries(
  content.cards.map((c) => [c.id, !!c.mod_card]),
);
const checks = [
  ["asks when a monster is Summoned", w([1], 64), true],
  ["quiet in a plain Main Phase window", w([1], 0), false],
  ["asks in the End Phase", w([1], 0, { phase: 512 }), true],
  ["Chain always unchanged", w([1], 0, {}, "always"), true],
  ["No chain unchanged", w([1], 64, {}, "never"), false],
  ["with a game card, the game rules decide for it", w([1, 2], 64), true],
  ["opponent-only card quiet on my turn", w([3], 0), false],
  ["opponent-only card asks on their turn", w([3], 0, { turnPlayer: 1 }), true],
  [
    "cards without chain_ask unchanged",
    w([2], 0),
    w([2], 0, { card: (c) => ({ ...cards[c], chain_ask: undefined }) }),
  ],
  ["a mod card is marked", marked[201000004], true],
  ["a changed game card is not", marked[89631139], false],
  [
    "mod card without moments: asks when a monster is Summoned",
    w([4], T.SUMMON),
    true,
  ],
  ["... Special Summoned", w([4], T.SPSUMMON), true],
  ["... when an attack is declared", w([4], T.ATTACK), true],
  [
    "... when an effect is activated",
    w([4], 0, {}, "sometimes", [{ code: 2 }]),
    true,
  ],
  ["... quiet in a plain Main Phase window", w([4], 0), false],
  [
    "... quiet in the End Phase, whatever its text says",
    w([4], 0, { phase: 512 }),
    false,
  ],
  ["... on the opponent's turn too", w([4], T.ATTACK, { turnPlayer: 1 }), true],
  [
    "a mod Summon negator asks in the Summon window (no timing bits)",
    w([5], 0),
    true,
  ],
  [
    "a mod stat Trap asks at the attack declaration (the game holds its own back)",
    w([7], T.ATTACK),
    true,
  ],
  ["a mod card's own moments win over the default", w([6], T.SUMMON), false],
  ["... and still ask at its own moment", w([6], 0, { phase: 512 }), true],
  [
    'a mod "When ... destroyed" Trap asks when the core lists it (Hero Signal)',
    w([8], 0, { phase: 8 }),
    true,
  ],
  [
    "a mod Trap activated on an event by its script asks",
    w([9], 0, { phase: 8 }),
    true,
  ],
  [
    "a mod Trap with no event in text or script stays quiet in a plain window",
    w([4], 0, { phase: 8 }),
    false,
  ],
  ["Chain always unchanged for mod cards", w([4], 0, {}, "always"), true],
  ["No chain unchanged for mod cards", w([4], T.SUMMON, {}, "never"), false],
];
let fails = 0;
for (const [name, got, want] of checks)
  if (got !== want) {
    fails++;
    console.log(`FAIL ${name}: ${got}`);
  }
console.log(fails ? `${fails} failed` : `PASS (${checks.length} checks)`);
process.exit(fails ? 1 : 0);
