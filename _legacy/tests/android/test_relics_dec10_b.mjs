// Copycat Mirror and Destiny Draw (relics_dec10_b.py), run in the real core with the Lua passives.py writes.
// Copycat Mirror: once per turn, when the opponent Normal or Special Summons a face-up monster, you can Special Summon a
// copy of it; its copied relic runs beside it. Destiny Draw: once per Duel, the normal draw can be replaced by adding any
// card from the Deck. The choice of copy and the 2 opening cards: tests/game/test_relics_dec10_b.py.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, B, L } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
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
out={k:passives.script(dict(base,artifacts=[k] if k else []),telemetry=False) for k in ['','copycat_mirror','destiny_draw']}
out['copycat_sword']=passives.script(dict(base,artifacts=['copycat_mirror'],mirror_copy='sword'),telemetry=False)
print(json.dumps(out))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const mine = (p = 0, loc = L.MZONE) => e.query(p, loc).filter(Boolean);
const fill = (...names) =>
  Array.from({ length: 40 }, (_, i) => id(names[i % names.length]));
// Lua run at the start of each Main Phase 1: `me` on your turns, `foe` on the opponent's (t: the turn number).
const hooks = (me, foe) =>
  `local m=Effect.GlobalEffect() m:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) m:SetCode(EVENT_PHASE_START|PHASE_MAIN1) m:SetOperation(function(e) local t=Duel.GetTurnCount() if Duel.GetTurnPlayer()==0 then ${me} else ${foe} end end) Duel.RegisterEffect(m,0)`;
function play(
  key,
  {
    deck = fill("Blue-Eyes White Dragon"),
    enemy = fill("Kuriboh"),
    me = "",
    foe = "",
    turns = 4,
    plan = () => null,
    look = () => {},
  },
) {
  e.start(
    deck,
    enemy,
    8000,
    8000,
    5,
    5,
    [],
    [],
    hooks(me, foe) + "\n" + scripts[key],
  );
  const looked = new Set();
  for (
    let i = 0;
    i < 4000 && e.pending && !e.finished && e.turn <= turns;
    i++
  ) {
    const m = e.pending;
    if (m.type === M.SELECT_IDLECMD && !looked.has(e.turn)) {
      looked.add(e.turn);
      look(e.turn, m);
    }
    const own = plan(m);
    if (own) {
      e.respond(own);
      continue;
    }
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
    e.respond(e.auto());
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    (key || "no relic") + ": no script errors",
  );
}
const DM = id("Dark Magician"),
  KURIBOH = id("Kuriboh"),
  OX = id("Battle Ox");
const spsummon = (code) =>
  `Duel.SpecialSummon(Duel.CreateToken(1,${code}),0,1,1,true,false,POS_FACEUP_ATTACK)`;
const normal = `local tc=Duel.GetFieldGroup(1,LOCATION_HAND,0):GetFirst() if tc then Duel.Summon(1,tc,true,nil) end`;

// 1. Copycat Mirror: their Special Summon (Dark Magician) and, next turn, their Normal Summon (Kuriboh) are copied.
let asked = 0,
  codes = {};
play("copycat_mirror", {
  foe: `if t==2 then ${spsummon(DM)} ${spsummon(OX)} end if t==4 then ${normal} end`,
  plan: (m) =>
    m.type === M.SELECT_CARD && m.relic === "copycat_mirror"
      ? (asked++, { type: R.SELECT_CARD, indicies: [0] })
      : null,
  look: (t) => {
    codes[t] = mine()
      .map((c) => c.code)
      .sort();
  },
});
assert.equal(
  asked,
  2,
  "Copycat Mirror: once per turn (2 summons on turn 2 ask once), and again on turn 4",
);
assert.deepEqual(
  codes[3],
  [DM],
  "Copycat Mirror: a copy of their Dark Magician on your field",
);
assert.ok(
  mine(0).some((c) => c.code === KURIBOH),
  "Copycat Mirror: their Normal Summoned Kuriboh is copied too",
);
// 2. Declining keeps the turn's use for a later summon that turn; your own summons never ask.
asked = 0;
let declined = false;
play("copycat_mirror", {
  foe: `if t==2 then ${spsummon(DM)} ${spsummon(OX)} end`,
  me: `if t==3 then Duel.SpecialSummon(Duel.CreateToken(0,${OX}),0,0,0,true,false,POS_FACEUP_ATTACK) end`,
  turns: 3,
  plan: (m) => {
    if (m.type !== M.SELECT_CARD || m.relic !== "copycat_mirror") return null;
    asked++;
    if (!declined) {
      declined = true;
      return { type: R.SELECT_CARD, indicies: [] };
    }
    return { type: R.SELECT_CARD, indicies: [0] };
  },
});
assert.equal(
  asked,
  2,
  "Copycat Mirror: a declined copy asks again at the next summon of the turn; your own summons never ask",
);
assert.deepEqual(
  mine()
    .map((c) => c.code)
    .sort(),
  [OX, OX],
  "Copycat Mirror: the copy of Battle Ox beside your own",
);
// 3. No relic: nothing is asked or copied.
asked = 0;
play("", {
  foe: `if t==2 then ${spsummon(DM)} end`,
  turns: 3,
  plan: (m) =>
    m.type === M.SELECT_CARD && m.player === 0 && m.can_cancel
      ? (asked++, null)
      : null,
});
assert.equal(asked, 0);
assert.deepEqual(mine(), []);
// 4. The copied relic runs beside it: Copycat Mirror copying Sword gives your monsters its ATK.
assert.ok(
  scripts.copycat_sword.length > scripts.copycat_mirror.length &&
    scripts.copycat_sword.includes("EFFECT_UPDATE_ATTACK"),
  "the copy is in the script",
);

// 5. Destiny Draw: Dark Magician is the bottom card. On a yes at the first normal draw (turn 1 here), it is added instead
// of the draw; once per Duel, so later turns draw as usual. 6. A no keeps the normal draw, and every Draw Phase asks again.
const deck = [DM, ...fill("Blue-Eyes White Dragon").slice(0, 39)];
function destiny(answer) {
  const seen = { asks: 0, hands: {}, decks: {} };
  play("destiny_draw", {
    deck,
    turns: 5,
    plan: (m) => {
      if (m.relic !== "destiny_draw") return null;
      if (m.type === M.SELECT_YESNO || m.type === M.SELECT_EFFECTYN) {
        seen.asks++;
        return {
          type: m.type === M.SELECT_YESNO ? R.SELECT_YESNO : R.SELECT_EFFECTYN,
          yes: answer,
        };
      }
      if (m.type === M.SELECT_CARD) {
        const at = (m.selects || []).findIndex((c) => c?.code === DM);
        assert.ok(at >= 0, "Dark Magician is offered");
        return { type: R.SELECT_CARD, indicies: [at] };
      }
      return null;
    },
    look: (t, m) => {
      if (m.player === 0) {
        seen.hands[t] = e
          .query(0, L.HAND)
          .filter(Boolean)
          .map((c) => c.code);
        seen.decks[t] = e.query(0, L.DECK).filter(Boolean).length;
      }
    },
  });
  return seen;
}
const took = destiny(true),
  drew = destiny(false),
  size = (s, t) => [s.hands[t].length, s.decks[t]];
assert.equal(
  took.asks,
  1,
  "Destiny Draw: asked at the first normal draw and never again once used",
);
assert.ok(
  took.hands[1].includes(DM) && !drew.hands[1].includes(DM),
  "Destiny Draw: the bottom card, Dark Magician, instead of the top one",
);
assert.deepEqual(
  size(took, 1),
  size(drew, 1),
  "Destiny Draw: 1 card added, no draw on top of it",
);
assert.deepEqual(
  [size(took, 3), size(took, 5)],
  [size(drew, 3), size(drew, 5)],
  "Destiny Draw: later turns draw as usual",
);
assert.equal(
  drew.asks,
  3,
  "Destiny Draw: declined, it asks again each Draw Phase",
);
assert.deepEqual(
  [drew.decks[1], drew.decks[3], drew.decks[5]],
  [34, 33, 32],
  "Destiny Draw: declining draws as usual (the hand limit discards, so count the Deck)",
);
console.log(
  "PASS Copycat Mirror copies their summons once per turn; Destiny Draw replaces one normal draw with any card",
);
