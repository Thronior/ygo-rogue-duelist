// A "Normal Summon / Normal Summon (...)" question (Legion the Fiend Jester's Tribute help) answers on the first tap,
// with no Confirm button (flag 29fe9645, 2026-11-26). Since that fix shipped in v0.2.47 the check held a raw
// backspace character where `\b` was meant, so it never matched and the question still waited for Confirm (found by
// the mod-fixes session's typo scan, Dec 12).
import fs from "node:fs";
import assert from "node:assert/strict";
const source = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
assert(!source.includes("\x08"), "mobile.js holds no raw backspace characters");
const line = source.match(/^const summonWayChoice=(m=>[^\n]*?);\r?$/m);
assert(line, "summonWayChoice is defined on one line");
// Option texts as the card database has them (runtime/expansions/cards.cdb).
const M = { SELECT_OPTION: 14 },
  texts = {
    1: "Normal Summon",
    2: 'Normal Summon ("Legion the Fiend Jester")',
    3: "Tribute Summon",
    4: "Normal Summoned",
    5: "Gain 500 LP",
    6: "Special Summon 1 monster",
    7: "Normal Summon without Tribute",
    8: "Normal Summon/Set with 1 Tribute",
    9: "Tribute Summon by Tributing 3 monsters",
    10: "Normal Summon/Set a monster that requires 1 Tribute",
    11: "Normal Summon/Set a monster that requires 2 Tributes",
  };
const engine = { description: (v) => texts[v] };
const summonWayChoice = new Function("M", "engine", "return " + line[1])(
  M,
  engine,
);
let checks = 0;
const same = (a, b, m) => {
  assert.equal(a, b, m);
  checks++;
};
same(
  summonWayChoice({ type: M.SELECT_OPTION, options: [1, 2] }),
  true,
  "Normal Summon or Normal Summon (...)",
);
same(
  summonWayChoice({ type: M.SELECT_OPTION, options: [1, 3] }),
  true,
  "Normal or Tribute Summon",
);
same(
  summonWayChoice({ type: M.SELECT_OPTION, options: [1] }),
  false,
  "one option is no choice",
);
same(
  summonWayChoice({ type: M.SELECT_OPTION, options: [1, 5] }),
  false,
  "an effect option makes it an effect choice",
);
same(
  summonWayChoice({ type: M.SELECT_OPTION, options: [1, 4] }),
  false,
  '"Summoned" is not a summoning way',
);
same(
  summonWayChoice({ type: M.SELECT_OPTION, options: [1, 6] }),
  false,
  "Special Summon is an effect",
);
same(
  summonWayChoice({ type: 99, options: [1, 2] }),
  false,
  "only option questions",
);
same(
  summonWayChoice({ type: M.SELECT_OPTION, options: [7, 3] }),
  true,
  "Swift Gaia / Mist Archfiend: without Tribute or Tribute Summon",
);
same(
  summonWayChoice({ type: M.SELECT_OPTION, options: [8, 1] }),
  true,
  "Behemoth: with 1 Tribute",
);
same(
  summonWayChoice({ type: M.SELECT_OPTION, options: [9, 3] }),
  true,
  "Gilford / Moisture Creature: by Tributing 3",
);
same(
  summonWayChoice({ type: M.SELECT_OPTION, options: [10, 11] }),
  false,
  "Mausoleum of the Emperor: its own effects, shown with their texts (Dec 10)",
);
console.log(`summon way choice: ${checks} checks passed`);
