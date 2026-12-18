// Set codes a mod gives its own archetypes (user, Dec 14: name-made codes "could become an issue with multiple mods
// loaded"). cards/cards.json "archetypes": [{"name": "Crew Member", "code": "0xa42"}] pins the code; two different names
// on one code (name-made or given) are listed as a problem; the Mod Maker follows the same rules.
//   runtime/ai/node.exe tools/tests/test_mod_archetype_codes_dec14.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  normalizeCard,
  archetypeCode,
  modArchetypes,
  modCards,
  withModArchetypes,
  parseArchetypeCode,
  archetypeCodeProblem,
  ownArchetypeCode,
} from "../../android/web/mod-merge.js";
const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));
const mod = (id, cards) => ({
  id,
  manifest: { id, name: id, version: "1" },
  trusted: false,
  files: new Map([["cards/cards.json", enc(cards)]]),
});
const monster = (id, name, extra = {}) => ({
  id,
  name,
  type: "Normal Monster",
  race: "Warrior",
  attribute: "DARK",
  level: 4,
  atk: 1500,
  defense: 1000,
  ...extra,
});

// Codes as numbers, hex or decimal text; EDOPro's are refused, a new sub-archetype of one is fine.
assert.equal(parseArchetypeCode("0xa42"), 0xa42);
assert.equal(parseArchetypeCode(2626), 2626);
assert.equal(parseArchetypeCode("2626"), 2626);
for (const bad of ["", "crew", "0x10000", 0, -3, 1.5, null])
  assert.equal(parseArchetypeCode(bad), null, String(bad));
assert.match(archetypeCodeProblem(0x3b), /Red-Eyes/);
assert.match(archetypeCodeProblem(0x8), /HERO/);
assert.equal(
  archetypeCodeProblem(0x703b),
  "",
  'a new sub-archetype of "Red-Eyes"',
);
assert.equal(archetypeCodeProblem(0xa42), "");

// 1. A pinned code: the cards that name it and the cards whose name holds it, Fusion materials and the archetype list.
const CREW = 0xa42;
const crew = mod("crew-mod", {
  archetypes: [{ name: "Crew Member", code: "0xa42" }],
  add: [
    monster(201300001, "Crew Member Vin"),
    monster(201300002, "Deck Hand", { archetypes: ["crew member"] }),
    {
      ...monster(201300003, "Crew Captain"),
      type: "Fusion Monster",
      materials: [
        { k: "arch", v: "Crew Member" },
        { k: "arch", v: "Crew Member" },
      ],
    },
  ],
});
{
  const problems = [],
    own = modArchetypes([crew], problems);
  assert.deepEqual(own, [[CREW, "Crew Member"]]);
  assert.deepEqual(problems, []);
  assert.notEqual(
    archetypeCode("Crew Member"),
    CREW,
    "the name-made code would be another one",
  );
  const { added } = modCards([crew], problems);
  assert.deepEqual(
    added.map((a) => a.card.data.setcodes),
    [[CREW], [CREW], []],
  );
  assert.deepEqual(
    added[2].card.materials.map((m) => m.set),
    [CREW, CREW],
  );
  assert.equal(ownArchetypeCode("CREW MEMBER", own), CREW);
  const row = withModArchetypes(readJson("data/archetypes.json").archetypes, [
    crew,
  ]).find((a) => a.name === "Crew Member");
  assert.equal(
    row?.setcode,
    CREW,
    'relic blocks ("set:Crew Member") read this list',
  );
}
// 2. Another mod using the same name without a code shares the pinned code (one archetype, as before).
{
  const other = mod("other-mod", {
    add: [monster(201300010, "Crew Member Spook")],
  });
  const problems = [],
    { added } = modCards([crew, other], problems);
  assert.deepEqual(
    added.find((a) => a.card.id === 201300010).card.data.setcodes,
    [CREW],
  );
  assert.deepEqual(problems, []);
}
// 3. Two different names on one code: listed, naming both mods, with the fix.
{
  const thief = mod("thief-mod", {
    archetypes: [{ name: "Mistborn", code: 2626 }],
  });
  const problems = [];
  modArchetypes([crew, thief], problems);
  assert.equal(problems.length, 1);
  assert.match(
    problems[0],
    /"Crew Member" \(crew-mod\) and "Mistborn" \(thief-mod\) get the same set code 0xa42/,
  );
  assert.match(problems[0], /"code": "0x\.\.\."/);
  // Name-made codes that clash are found too: two names whose made codes are equal.
  const seen = new Map();
  let pair = null;
  for (let i = 0; !pair; i++) {
    const name = `Clash ${i}`,
      code = archetypeCode(name);
    if (seen.has(code)) pair = [seen.get(code), name];
    else seen.set(code, name);
  }
  const made = [],
    a = mod("mod-a", { archetypes: [pair[0]] }),
    b = mod("mod-b", { archetypes: [pair[1]] });
  modArchetypes([a, b], made);
  assert.equal(made.length, 1, `${pair[0]} / ${pair[1]}`);
  assert.match(
    made[0],
    new RegExp(`"${pair[0]}" \\(mod-a\\) and "${pair[1]}" \\(mod-b\\)`),
  );
  // Pinning one of them clears it.
  const fixed = [];
  modArchetypes(
    [a, mod("mod-b", { archetypes: [{ name: pair[1], code: "0xb01" }] })],
    fixed,
  );
  assert.deepEqual(fixed, []);
}
// 4. Refused codes: EDOPro's, a bad value, an EDOPro name, and the same name given two codes (the first mod's wins).
{
  const problems = [],
    own = modArchetypes(
      [
        mod("bad", {
          archetypes: [
            { name: "Red Pirates", code: "0x3b" },
            { name: "Blue Pirates", code: "pirate" },
            { name: "Harpie", code: "0xa77" },
          ],
        }),
        mod("late", { archetypes: [{ name: "Crew Member", code: "0xb02" }] }),
        crew,
      ],
      problems,
    );
  assert.match(
    problems.join("\n"),
    /0x3b of "Red Pirates" is EDOPro's "Red-Eyes"/,
  );
  assert.match(
    problems.join("\n"),
    /"Blue Pirates" needs a set code from 0x1 to 0xffff \(got "pirate"\)/,
  );
  assert.match(problems.join("\n"), /"Harpie" is an EDOPro archetype/);
  assert.match(
    problems.join("\n"),
    /crew-mod: "Crew Member" already has the set code 0xb02 from late; 0xa42 is not used/,
  );
  const byName = Object.fromEntries(own.map(([code, name]) => [name, code]));
  assert.equal(
    byName["Red Pirates"],
    archetypeCode("Red Pirates"),
    "a refused code leaves the name-made one",
  );
  assert.equal(byName["Blue Pirates"], archetypeCode("Blue Pirates"));
  assert.equal(byName["Crew Member"], 0xb02);
  assert.ok(!("Harpie" in byName));
}

// 5. The Mod Maker: the same codes, its Check page and the EDOPro export use them.
const store = await import("../../mod-maker/store.js"),
  maker = await import("../../mod-maker/archetypes.js");
maker.setArchetypeRows(readJson("mod-maker/data/archetypes.json"));
store.project.files = {
  "cards/cards.json": {
    archetypes: [
      { name: "Crew Member", code: "0xa42" },
      { name: "Rust", code: "0x3b" },
    ],
    add: [
      monster(201300001, "Crew Member Vin"),
      monster(201300002, "Deck Hand", { archetypes: ["Crew Member"] }),
    ],
  },
};
assert.deepEqual(maker.ownArchetypes(), [
  [CREW, "Crew Member"],
  [archetypeCode("Rust"), "Rust"],
]);
assert.deepEqual(
  maker.cardSetcodes(store.project.files["cards/cards.json"].add[0]),
  [CREW],
);
assert.deepEqual(
  maker.cardSetcodes(store.project.files["cards/cards.json"].add[1]),
  [CREW],
);
assert.equal(maker.readArchetype("Crew Member"), CREW);
assert.equal(maker.archetypeName(CREW), "Crew Member");
assert.equal(maker.parseArchetypeCode("0xa42"), CREW);
assert.match(maker.archetypeCodeProblem(0x3b), /Red-Eyes/);
// Both sides make the same codes from names.
for (const name of ["Crew Member", "Shadow Knight", "Mistborn"])
  assert.equal(maker.archetypeCode(name), archetypeCode(name), name);
const schemas = fs.readFileSync(
    path.join(ROOT, "mod-maker/schemas.js"),
    "utf8",
  ),
  storeText = fs.readFileSync(path.join(ROOT, "mod-maker/store.js"), "utf8");
assert.match(
  schemas,
  /Set code \(optional\)/,
  '"New archetype…" has a set code box',
);
assert.match(
  storeText,
  /archetypeCodeProblem\(code\)\)err\(/,
  "the Check page names a refused code",
);
console.log(
  "PASS archetype set codes: pinned codes in cards, materials and the archetype list, clashes named, refused codes, Mod Maker",
);
