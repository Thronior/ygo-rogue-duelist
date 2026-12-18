// The user's Dec 13 fused relic (relics_dec13.py), run in the real core with the Lua passives.py writes.
// Grandmaster's Scroll: Ninjitsu Art of Transformation starts in the hand, "Ninja" monsters you control gain 500 ATK/DEF, and
// when a "Ninja" monster you control is destroyed by a card effect, 1 "Ninja" monster with a different name comes from the hand
// or GY in face-down Defense Position. Recipe, price, art and translations: tests/game/test_relics_dec13.py.
//   runtime/ai/node.exe android/test_relics_dec13.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, B, L } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert.ok(c, n);
    return c.id;
  };
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const scripts = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
base={'curses':[],'challenge_level':0,'character':0}
print(json.dumps({k:passives.script(dict(base,artifacts=[k] if k else []),telemetry=False) for k in ['','grandmasters_scroll']}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
assert.notEqual(
  scripts.grandmasters_scroll,
  scripts[""],
  "Grandmaster's Scroll has a duel script",
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const ARMED = id("Armed Ninja"),
  STRIKE = id("Strike Ninja"),
  YAE = id("Lady Ninja Yae"),
  KURIBOH = id("Kuriboh"),
  ART = id("Ninjitsu Art of Transformation");
// The Transformation is the first card of the list (the bottom of the unshuffled Deck), so only the relic puts it in the opening hand.
const deck = [
  ART,
  ...Array.from({ length: 39 }, (_, i) => [KURIBOH, YAE, STRIKE][i % 3]),
];
const hooks = (main) =>
  `local m=Effect.GlobalEffect() m:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) m:SetCode(EVENT_PHASE_START|PHASE_MAIN1) m:SetOperation(function(e) if Duel.GetTurnPlayer()~=0 then return end local t=Duel.GetTurnCount() ${main} end) Duel.RegisterEffect(m,0)`;
const place = (code, pos = "POS_FACEUP_ATTACK") =>
  `local c=Duel.CreateToken(0,${code}) Duel.MoveToField(c,0,0,LOCATION_MZONE,${pos},true)`;
const kill = (code) =>
  `local g=Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${code}) Duel.Destroy(g,REASON_EFFECT)`;
// Each of your turns, at your first chance to act: your hand and monsters.
function play(key, { main = "", turns = 3, cards = deck }) {
  e.start(
    cards,
    Array(40).fill(KURIBOH),
    8000,
    8000,
    5,
    5,
    [],
    [],
    hooks(main) + "\n" + scripts[key],
  );
  const seen = {};
  let picks = 0;
  for (
    let i = 0;
    i < 4000 && e.pending && !e.finished && e.turn <= turns;
    i++
  ) {
    const m = e.pending;
    if (m.type === M.SELECT_IDLECMD && m.player === 0 && !(e.turn in seen))
      seen[e.turn] = {
        hand: e.query(0, L.HAND).map((c) => c.code),
        field: e
          .query(0, L.MZONE)
          .filter(Boolean)
          .map((c) => ({
            code: c.code,
            position: c.position,
            attack: c.attack,
            defense: c.defense,
          })),
      };
    if (m.type === M.SELECT_IDLECMD) {
      e.respond({
        type: R.SELECT_IDLECMD,
        action: m.to_ep ? I.TO_EP : I.TO_BP,
        index: null,
      });
      continue;
    }
    if (m.type === M.SELECT_BATTLECMD) {
      e.respond({
        type: R.SELECT_BATTLECMD,
        action: m.to_m2 ? B.TO_M2 : B.TO_EP,
        index: null,
      });
      continue;
    }
    if (m.type === M.SELECT_CARD && m.player === 0) picks++;
    e.respond(e.auto());
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    key + ": no script errors",
  );
  return { seen, picks };
}
const KEY = "grandmasters_scroll";
// 1. The opening hand holds the Transformation; without the relic it stays in the Deck.
let r = play(KEY, { turns: 1 });
assert.ok(
  r.seen[1].hand.includes(ART),
  "Grandmaster's Scroll: Ninjitsu Art of Transformation starts in the hand",
);
const plain = play("", { turns: 1 }).seen[1].hand;
assert.ok(
  !plain.includes(ART),
  "no relic: the Transformation stays at the bottom of the Deck",
);
assert.equal(
  r.seen[1].hand.length,
  plain.length + 1,
  "the Transformation is added on top of the normal opening hand",
);
// 2. Ninja monsters you control gain 500 ATK/DEF; other monsters do not.
r = play(KEY, {
  turns: 3,
  main: `if t==1 then ${place(ARMED)} ${place(KURIBOH)} end`,
});
const at = (turn, code) => r.seen[turn].field.find((c) => c.code === code);
assert.deepEqual(
  [at(3, ARMED).attack, at(3, ARMED).defense],
  [800, 800],
  "Armed Ninja 300/300 becomes 800/800",
);
assert.deepEqual(
  [at(3, KURIBOH).attack, at(3, KURIBOH).defense],
  [300, 200],
  "Kuriboh gains nothing",
);
assert.deepEqual(
  [
    at(3, KURIBOH).attack,
    play("", { turns: 3, main: `if t==1 then ${place(ARMED)} end` }).seen[3]
      .field[0].attack,
  ],
  [300, 300],
  "no relic: Armed Ninja stays 300",
);
// 3. A Ninja destroyed by a card effect brings 1 Ninja from the hand or GY in face-down Defense Position.
r = play(KEY, {
  turns: 3,
  main: `if t==1 then ${place(ARMED)} ${kill(ARMED)} end`,
});
let field = r.seen[3].field;
assert.equal(field.length, 1, "one Ninja comes back");
assert.ok(
  [STRIKE, YAE].includes(field[0].code) && field[0].position === 8,
  "it is a Ninja with another name in face-down Defense Position: " +
    JSON.stringify(field),
);
assert.ok(r.picks >= 1, "the player picks which Ninja");
// 3b. Only Armed Ninjas to choose from (the destroyed one in the GY, no Ninja in hand): nothing comes back; the second Armed
// Ninja on the field stays alone.
r = play(KEY, {
  turns: 3,
  cards: [ART, ...Array(39).fill(KURIBOH)],
  main: `if t==1 then ${place(ARMED)} ${place(ARMED)} local g=Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${ARMED}) Duel.Destroy(g:GetFirst(),REASON_EFFECT) end`,
});
assert.deepEqual(
  r.seen[3].field.map((c) => c.code),
  [ARMED],
  "no Ninja with a different name: nothing is summoned",
);
// 4. A destroyed non-Ninja, a Ninja sent to the GY without being destroyed, and no relic: nothing comes back.
for (const [key, main, why] of [
  [
    KEY,
    `if t==1 then ${place(KURIBOH)} ${kill(KURIBOH)} end`,
    "a destroyed Kuriboh",
  ],
  [
    KEY,
    `if t==1 then ${place(ARMED)} local g=Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${ARMED}) Duel.SendtoGrave(g,REASON_EFFECT) end`,
    "a Ninja sent to the GY, not destroyed",
  ],
  ["", `if t==1 then ${place(ARMED)} ${kill(ARMED)} end`, "no relic"],
])
  assert.equal(
    play(key, { turns: 3, main }).seen[3].field.length,
    0,
    why + ": nothing is summoned",
  );
console.log(
  "PASS Grandmaster's Scroll in the real core: starting Transformation, Ninja +500 ATK/DEF, face-down Ninja with a different name after an effect destruction",
);
