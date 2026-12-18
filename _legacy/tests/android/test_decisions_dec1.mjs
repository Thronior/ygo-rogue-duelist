// The developer's decisions of 2026-12-01, in real-core duels: Harpie's Call (up to 3 random "Harpie Lady" from the Deck to
// the starting hand, cards always treated as "Harpie Lady" included, Harpie Lady Sisters not) and Harpie Lady Sisters' Nest,
// which now also does that and Special Summons a Harpie's Pet Dragon from the Deck in Attack Position at the start of the
// Duel, and still saves its Harpies once per turn. Prices, weights, the pack and the recipe are in tests/game/test_decisions_dec1.py.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, B, L } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json"),
  id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code, ...args) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      "import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');" +
        code,
      ...args,
    ],
    { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } },
  ).trim();
const runScript = (artifacts) =>
  py(
    "import passives;print(passives.multiplayer_script(json.loads(sys.argv[1]),0))",
    JSON.stringify({
      curses: [],
      artifacts,
      cursed_artifacts: [],
      challenge_level: 0,
    }),
  );
let checks = 0;
const ok = (value, why) => {
    assert(value, why);
    checks++;
  },
  same = (a, b, why) => {
    assert.deepEqual(a, b, why);
    checks++;
  };
ok(
  Object.values(meta.artifacts).some((a) => a[0] === "Harpie's Call"),
  "Harpie's Call is in content.json",
);

const WABOKU = id("Waboku"),
  LADY = id("Harpie Lady"),
  LADY1 = id("Harpie Lady 1"),
  LADY2 = id("Harpie Lady 2"),
  CYBER = id("Cyber Harpie Lady");
const SISTERS = id("Harpie Lady Sisters"),
  PET = id("Harpie's Pet Dragon"),
  DARK_HOLE = id("Dark Hole");
const LADIES = [LADY, LADY1, LADY2, CYBER];
const toEnd = { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
const fill = (...codes) =>
  Array.from({ length: 40 }, (_, n) => codes[n % codes.length]);
const cards = (e, p, loc) => e.query(p, loc).filter(Boolean);

async function duel({
  artifacts,
  deck,
  turns = 1,
  drive = () => null,
  seed = 7,
}) {
  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  let s = e.start(
    deck,
    fill(WABOKU),
    8000,
    8000,
    5,
    seed,
    [],
    [],
    runScript(artifacts),
  );
  for (let i = 0; i < 6000 && !s.finished && e.turn <= turns; i++) {
    const m = e.pending;
    if (!m) break;
    const answer = m.player === 0 ? drive(e, m) : null;
    s = e.respond(answer || e.auto());
  }
  assert.deepEqual(e.errors || [], [], "no script errors");
  checks++;
  return e;
}
// The opening hand and field as the player first gets to act.
async function opening(artifacts, deck, seed = 7) {
  let seen = null;
  const e = await duel({
    artifacts,
    deck,
    seed,
    drive(e, m) {
      if (m.type !== M.SELECT_IDLECMD) return null;
      if (!seen)
        seen = {
          hand: cards(e, 0, L.HAND).map((c) => c.code),
          field: cards(e, 0, L.MZONE).map((c) => ({
            code: c.code,
            position: c.position,
          })),
        };
      return toEnd;
    },
  });
  e.destroy();
  return seen;
}
// Four cards treated as "Harpie Lady" and Harpie Lady Sisters, all deep in the Deck so none is drawn on its own.
const harpieDeck = (...more) => {
  const deck = fill(WABOKU);
  [LADY, LADY1, CYBER, LADY2, SISTERS, ...more].forEach(
    (code, n) => (deck[20 + n] = code),
  );
  return deck;
};
const ladies = (hand) => hand.filter((c) => LADIES.includes(c)).length;

const plain = await opening([], harpieDeck());
same(
  ladies(plain.hand),
  0,
  "without a relic no Harpie Lady starts in the hand",
);
const called = await opening(["harpies_call"], harpieDeck());
same(
  ladies(called.hand),
  3,
  'Harpie\'s Call: 3 cards named or treated as "Harpie Lady" start in the hand',
);
same(
  called.hand.length,
  plain.hand.length + 3,
  "Harpie's Call: they are added on top of the normal opening hand",
);
ok(
  !called.hand.includes(SISTERS),
  'Harpie\'s Call: Harpie Lady Sisters is not a "Harpie Lady"',
);
// Only one in the Deck: "up to 3" adds that one.
{
  const deck = fill(WABOKU);
  deck[25] = CYBER;
  const one = await opening(["harpies_call"], deck);
  same(
    one.hand.filter((c) => c === CYBER).length,
    1,
    'Harpie\'s Call: with 1 in the Deck, that 1 (Cyber Harpie Lady, treated as "Harpie Lady") is added',
  );
}
// Randomness: over a few duel seeds the 3 are not always the same 3 of the 4.
{
  const picks = new Set();
  for (let i = 0; i < 6; i++) {
    const h = await opening(["harpies_call"], harpieDeck(), 11 + i * 977);
    picks.add(
      h.hand
        .filter((c) => LADIES.includes(c))
        .sort()
        .join(),
    );
  }
  ok(
    picks.size > 1,
    "Harpie's Call: the 3 are picked at random (" +
      [...picks].join(" | ") +
      ")",
  );
}
ok(
  !(await opening(["harpies_call"], harpieDeck(PET))).field.some(
    (c) => c.code === PET,
  ),
  "Harpie's Call alone summons no Harpie's Pet Dragon",
);

// Harpie Lady Sisters' Nest: the 3 Harpie Ladies, and Harpie's Pet Dragon from the Deck in face-up Attack Position.
const nest = await opening(["harpie_nest"], harpieDeck(PET));
same(
  ladies(nest.hand),
  3,
  'Harpie Lady Sisters\' Nest: 3 "Harpie Lady" start in the hand',
);
same(
  nest.field,
  [{ code: PET, position: 1 }],
  "Harpie Lady Sisters' Nest: Harpie's Pet Dragon is on the field in face-up Attack Position on turn 1",
);
same(
  nest.hand.length,
  plain.hand.length + 3,
  "Harpie Lady Sisters' Nest: the Pet Dragon came from the Deck, not the hand",
);
ok(
  !(await opening(["harpie_nest"], harpieDeck())).field.length,
  "Harpie Lady Sisters' Nest: no Pet Dragon in the Deck, nothing is summoned",
);
// The Special Summon is a proper one (the card has no Summoning condition): the Pet Dragon is face-up with its own effect live.
{
  const e = await duel({
    artifacts: ["harpie_nest"],
    deck: harpieDeck(PET),
    drive: (e, m) => (m.type === M.SELECT_IDLECMD ? toEnd : null),
  });
  const pet = cards(e, 0, L.MZONE).find((c) => c.code === PET);
  ok(
    pet && pet.attack === 2000 + 800,
    'the Pet Dragon is face-up with its effects live: 2000 ATK, no Harpie Lady on the field yet, and the Nest\'s 800 (it is a "Harpie" monster)',
  );
  e.destroy();
}

// The protection still works: our own Dark Hole on turn 3 leaves the Normal Summoned Harpie Lady standing.
{
  let holed = false,
    summoned = false;
  const deck = fill(LADY, DARK_HOLE);
  deck[30] = PET;
  const e = await duel({
    artifacts: ["harpie_nest"],
    deck,
    turns: 3,
    drive(e, m) {
      if (m.type !== M.SELECT_IDLECMD) return null;
      const s =
        !summoned && m.summons.findIndex((c) => LADIES.includes(c.code));
      if (s >= 0 && s !== false) {
        summoned = true;
        return { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: s };
      }
      const lady = cards(e, 0, L.MZONE).some((c) => LADIES.includes(c.code));
      const k = m.activates.findIndex((c) => c.code === DARK_HOLE);
      if (e.turn === 3 && lady && !holed && k >= 0) {
        holed = true;
        return { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: k };
      }
      return m.type === M.SELECT_IDLECMD ? toEnd : null;
    },
  });
  ok(holed, "Dark Hole was played");
  ok(
    cards(e, 0, L.MZONE).some((c) => LADIES.includes(c.code)),
    "Harpie Lady Sisters' Nest: the Harpie survives Dark Hole",
  );
  // Harpie's Pet Dragon is a "Harpie" monster too: both were about to be destroyed together and both stay.
  ok(
    cards(e, 0, L.MZONE).some((c) => c.code === PET),
    "Harpie Lady Sisters' Nest: Harpie's Pet Dragon survives the same Dark Hole",
  );
  ok(
    !cards(e, 0, L.GRAVE).some((c) => c.code === PET),
    "no Pet Dragon in the Graveyard",
  );
  e.destroy();
}

console.log(
  `PASS decisions dec1: ${checks} checks (Harpie's Call, Harpie Lady Sisters' Nest start + protection)`,
);
