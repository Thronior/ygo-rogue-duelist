// Bugs found by the readable-code pass and fixed on main (Dec 12).
// 1. effect-chooser relicFit: `\b` inside a template literal is a backspace, so a relic's Type, Attribute and
//    Fusion/Ritual words never matched when the chooser named which relic offers a Special Summon option.
// 2. activation-reasons: Main Phase 2 is 0x100 (0x200 is the End Phase), so a Normal Spell in Main Phase 2 was told
//    "only in your Main Phase" and one in the End Phase was not.
import assert from "node:assert/strict";
import { relicFit } from "./web/effect-chooser.js";
import {
  activationBlock,
  ACTIVATION_REASONS as R,
} from "./web/activation-reasons.js";
let checks = 0;
const same = (a, b, m) => {
  assert.equal(a, b, m);
  checks++;
};

const text =
  "Once per turn: You can Special Summon 1 Dragon monster from your hand.";
same(relicFit(text, "Other", { race: "Dragon" }), 2, "a Type word matches");
same(relicFit(text, "Other", { race: "Warrior" }), 0, "another Type does not");
same(
  relicFit(text, "Other", { race: "Winged Beast / Dragon" }),
  2,
  "any of several Types",
);
same(
  relicFit("You can Special Summon 1 LIGHT monster.", "Other", {
    attribute: "LIGHT",
  }),
  1,
  "an Attribute matches",
);
same(
  relicFit("You can Special Summon 1 DARKNESS token.", "Other", {
    attribute: "DARK",
  }),
  0,
  "only the whole word",
);
same(
  relicFit(
    "You can Special Summon 1 Fusion Monster from your Extra Deck.",
    "Other",
    { type: "Fusion Monster" },
  ),
  2,
  "the frame matches",
);
same(
  relicFit("You can Special Summon 1 Dragon monster.", "Other", {
    race: "Dragon",
    level: 4,
  }),
  2,
  "no Level clause: unchanged",
);
same(
  relicFit("Gain 500 LP.", "Other", { race: "Dragon" }),
  0,
  "no Special Summon, no fit",
);
same(
  relicFit(
    'You can Special Summon "Blue-Eyes White Dragon".',
    "Blue-Eyes White Dragon",
    { race: "Dragon" },
  ),
  7,
  'the name (5) plus "Dragon" as a whole word (2)',
);

const M = { SELECT_IDLECMD: 11, SELECT_BATTLECMD: 10, SELECT_CHAIN: 16 },
  L = { HAND: 2, SZONE: 8 };
const normalSpell = (phase) =>
  activationBlock({
    type: 0x2,
    desc: "",
    loc: L.HAND,
    seq: 0,
    pending: { player: 0, type: M.SELECT_IDLECMD, activates: [] },
    turnPlayer: 0,
    phase,
    lp: 8000,
    spells: [],
    M,
    L,
  });
same(normalSpell(0x4), R.generic, "Main Phase 1: no phase complaint");
same(normalSpell(0x100), R.generic, "Main Phase 2 is a Main Phase");
same(normalSpell(0x200), R.spellMainOnly, "the End Phase is not");
same(normalSpell(0x8), R.spellMainOnly, "nor the Battle Phase");
console.log(`main bugs Dec 12: ${checks} checks passed`);
