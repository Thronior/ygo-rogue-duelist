// The 2026-12-08 boss curses in the real core (UberTrainer3000 on Discord, the user's numbers): Time Limit (the opponent's
// Final Countdown), Junk (Stinkers cards shuffled into your Deck for one Duel) and Tribute Payment (+1 Tribute per copy;
// amplified: no Tribute Summons or Sets). Text, icons and the shared amplified wording too.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, L } from "./web/duel.js";
import { curseDescription, curseIconFile } from "./web/experience-ui.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
let checks = 0;
const same = (a, b, why) => {
  assert.deepEqual(a, b, why);
  checks++;
};
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};
const id = (n) => {
  const c = meta.cards.find((c) => c.name === n);
  assert(c, n);
  return c.id;
};
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game')\n${code}`,
    ],
    { cwd: root, maxBuffer: 1 << 26, env: { ...process.env, PYTHONUTF8: "1" } },
  ).toString();
const runOf = (curses = [], level = 0, artifacts = [], extra = {}) => ({
  curses,
  artifacts,
  challenge_level: level,
  started_at: 1765000000,
  round: 2,
  loop: 0,
  ...extra,
});
const script = (...a) =>
  py(
    `import json,passives;print(passives.script(json.loads(${JSON.stringify(JSON.stringify(runOf(...a)))})))`,
  );
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  scripts,
]);
const W = id("Waboku"),
  OX = id("Battle Ox"),
  FC = 95308449;
const start = (mine, enemy, s, seed = 3) =>
  e.start(
    Array(40).fill(mine),
    Array(40).fill(enemy),
    8000,
    8000,
    5,
    seed,
    [],
    [],
    s,
  );
const play = (limit) => {
  for (let i = 0; i < 6000 && e.pending && !e.finished && e.turn <= limit; i++)
    e.respond(e.auto());
};

// Time Limit: Final Countdown's own script counts and wins; the opponent's first turn (turn 2) is the 1st turn.
{
  const run = (level, extra = {}) => {
    start(W, W, script(["time_limit"], level, [], extra));
    play(30);
    return {
      turn: e.turn,
      finished: e.finished,
      chips: [...(e.finalCountdowns || [])],
    };
  };
  const base = run(0);
  ok(base.finished, "base: the duel ends");
  same(
    [base.finished.player, Number(base.finished.reason)],
    [1, 0x11],
    "base: the opponent wins by Final Countdown (win reason 0x11)",
  );
  same(
    base.turn,
    21,
    "base: at the end of turn 21, the 20th turn counting turn 2 as the 1st",
  );
  same(
    base.chips,
    [{ player: 1, turn: 2 }],
    "base: the duel shows the opponent's Final Countdown from turn 2 (20 turns left then)",
  );
  same(
    e.query(1, L.GRAVE).filter((c) => c?.code === FC).length,
    0,
    "no Final Countdown card lands anywhere",
  );
  same(e.lp, [8000, 8000], "its 2000 LP cost is not paid");
  const amp = run(2);
  same(
    [amp.finished?.player, Number(amp.finished?.reason)],
    [1, 0x11],
    "amplified: Final Countdown win too",
  );
  same(
    amp.turn,
    16,
    "amplified: turn 2 counts as the 6th turn, so the end of turn 16 is the 20th",
  );
  same(
    amp.chips,
    [{ player: 1, turn: -3 }],
    "amplified: the chip starts at 15 turns left (20-(2-(-3)))",
  );
  const second = run(0, { first_player: 1 });
  same(
    [second.turn, second.finished?.player],
    [21, 1],
    "going second (turn 1 skipped), the count still starts on the opponent's first turn",
  );
  start(W, W, script([]));
  play(24);
  same(e.finished, null, "without the curse nobody wins by turn 24");
  same(e.finalCountdowns, [], "and no countdown is shown");
  start(W, W, script(["time_limit"]));
  for (
    let i = 0;
    i < 80 && (e.pending?.type !== M.SELECT_IDLECMD || e.pending?.player !== 0);
    i++
  )
    e.respond(e.auto());
  same(
    [e.turn, e.finalCountdowns],
    [1, []],
    "nothing yet during your own first turn",
  );
}

// Junk: Stinkers cards made for this Duel and shuffled into your Deck.
{
  const stinkers = new Set(
    json("data/packs.json")
      .find((p) => p.id === "CUSTOM-STINKERS")
      .common.concat(
        json("data/packs.json").find((p) => p.id === "CUSTOM-STINKERS").rare,
      ),
  );
  const junkIn = (curses, level = 0) => {
    start(OX, OX, script(curses, level));
    for (
      let i = 0;
      i < 80 &&
      (e.pending?.type !== M.SELECT_IDLECMD || e.pending?.player !== 0);
      i++
    )
      e.respond(e.auto());
    const cards = [...e.query(0, L.DECK), ...e.query(0, L.HAND)].filter(
      Boolean,
    );
    return {
      total: cards.length,
      junk: cards.filter((c) => c.code !== OX),
      deck: e.query(0, L.DECK).filter(Boolean),
    };
  };
  const base = junkIn(["junk"]);
  same(
    [base.total, base.junk.length],
    [40 + 5, 5],
    "base: 5 cards join your 40 (Deck and hand together)",
  );
  ok(
    base.junk.every((c) => stinkers.has(c.code)),
    "base: all from the Stinkers pack",
  );
  const at = base.deck
    .map((c, i) => (c.code !== OX ? i : -1))
    .filter((i) => i >= 0);
  ok(
    at.length &&
      !(at.every((i) => i < 5) || at.every((i) => i >= base.deck.length - 5)),
    "base: shuffled in, not left on the top or bottom",
  );
  same(junkIn(["junk"], 2).junk.length, 10, "amplified: 10 cards");
  same(junkIn(["junk", "junk"]).junk.length, 10, "stacked twice: 10 cards");
  same(
    junkIn(["junk", "junk"], 2).junk.length,
    20,
    "stacked twice, amplified: 20 cards",
  );
  same(junkIn([]).junk.length, 0, "without the curse, nothing");
  same(e.errors, [], "runs cleanly");
  // Only for this Duel: the run itself never changes; the same duel gets the same cards, the next one new ones.
  const r = JSON.parse(
    py(`import json,passives,approved_relic_effects as a,copy
run=dict(curses=['junk'],artifacts=[],challenge_level=0,started_at=7,round=2,loop=0,pool=[1,2,3],selected=[0,1,2])
before=copy.deepcopy(run);passives.script(run)
print(json.dumps(dict(same=run==before,a=a.junk_cards(run,5),b=a.junk_cards(run,5),c=a.junk_cards(dict(run,round=5),5))))`),
  );
  ok(r.same, "the run (pool, deck) is untouched");
  same(r.a, r.b, "the same duel gets the same cards");
  ok(
    JSON.stringify(r.a) !== JSON.stringify(r.c),
    "another duel gets other cards",
  );
  same(new Set(r.a).size, 5, "5 different cards");
}

// Tribute Payment: Battle Ox tokens on your field, the monster in your hand, then try to Tribute Summon or Set it.
async function attempt(
  card,
  monsters,
  { curses = [], level = 0, artifacts = [], set = false, extra = "" } = {},
) {
  const G = id(card);
  const setup = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW) e:SetOperation(function(e) e:Reset() for _,code in ipairs({${monsters.map((n) => (typeof n === "string" ? id(n) : OX)).join(",")}}) do Duel.MoveToField(Duel.CreateToken(0,code),0,0,LOCATION_MZONE,POS_FACEUP_ATTACK,true) end Duel.SendtoHand(Duel.CreateToken(0,${G}),0,REASON_RULE) end) Duel.RegisterEffect(e,0) end`;
  const d = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  let s = d.start(
      Array(40).fill(W),
      Array(40).fill(W),
      8000,
      8000,
      5,
      7,
      [],
      [],
      script(curses, level, artifacts) + "\n" + setup + "\n" + extra,
    ),
    offered = null,
    tributes = null,
    options = 0;
  const list = set ? "monster_sets" : "summons",
    action = set ? I.SELECT_MONSTER_SET : I.SELECT_SUMMON;
  for (let i = 0; i < 200 && !s.finished && d.turn <= 1; i++) {
    const m = d.pending;
    if (!m) break;
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      if (offered !== null) break;
      const at = m[list].findIndex((c) => c.code === G);
      offered = at >= 0;
      if (!offered) break;
      s = d.respond({ type: R.SELECT_IDLECMD, action, index: at });
      continue;
    }
    if (m.player === 0 && m.type === M.SELECT_OPTION) {
      options++;
      s = d.respond({ type: R.SELECT_OPTION, index: 0 });
      continue;
    }
    if (m.player === 0 && m.type === M.SELECT_TRIBUTE) {
      tributes = m.min;
      let n = 0;
      const pick = [];
      for (const [k, c] of m.selects.entries()) {
        if (n >= m.min) break;
        pick.push(k);
        n += c.release_param || 1;
      }
      s = d.respond({ type: R.SELECT_TRIBUTE, indicies: pick });
      continue;
    }
    s = d.respond(d.auto());
  }
  const field = d.query(0, L.MZONE).filter(Boolean),
    out = {
      offered,
      tributes,
      options,
      landed: field.some((c) => c.code === G),
      left: field.filter((c) => c.code !== G).length,
      errors: d.errors,
    };
  d.destroy();
  return out;
}
const T = (r, want, why) =>
  same(
    {
      offered: r.offered,
      tributes: r.tributes,
      landed: r.landed,
      left: r.left,
    },
    want,
    why + ": " + JSON.stringify(r),
  );
const no = (r, why) => same(r.offered, false, why + ": " + JSON.stringify(r));
{
  const base = { curses: ["tribute_payment"] };
  T(
    await attempt("Summoned Skull", [1]),
    { offered: true, tributes: 1, landed: true, left: 0 },
    "no curse: a Level 6 needs 1",
  );
  no(
    await attempt("Summoned Skull", [1], base),
    "base: a Level 6 with 1 monster",
  );
  T(
    await attempt("Summoned Skull", [1, 1], base),
    { offered: true, tributes: 2, landed: true, left: 0 },
    "base: a Level 6 needs 2",
  );
  no(
    await attempt("Blue-Eyes White Dragon", [1, 1], base),
    "base: a Level 8 with 2 monsters",
  );
  T(
    await attempt("Blue-Eyes White Dragon", [1, 1, 1, 1], base),
    { offered: true, tributes: 3, landed: true, left: 1 },
    "base: a Level 8 needs 3",
  );
  no(
    await attempt("Obelisk the Tormentor", [1, 1, 1], base),
    "base: a God with 3 monsters",
  );
  T(
    await attempt("Obelisk the Tormentor", [1, 1, 1, 1], base),
    { offered: true, tributes: 4, landed: true, left: 0 },
    "base: a God needs 4",
  );
  T(
    await attempt("Battle Ox", [], base),
    { offered: true, tributes: null, landed: true, left: 0 },
    "base: a Level 4 still needs none",
  );
  no(
    await attempt("Summoned Skull", [1], { ...base, set: true }),
    "base: Tribute Set of a Level 6 with 1 monster",
  );
  T(
    await attempt("Summoned Skull", [1, 1], { ...base, set: true }),
    { offered: true, tributes: 2, landed: true, left: 0 },
    "base: a Tribute Set needs 2",
  );
  const stacked = { curses: ["tribute_payment", "tribute_payment"] };
  no(
    await attempt("Summoned Skull", [1, 1], stacked),
    "stacked x2: a Level 6 with 2 monsters",
  );
  T(
    await attempt("Summoned Skull", [1, 1, 1], stacked),
    { offered: true, tributes: 3, landed: true, left: 0 },
    "stacked x2: a Level 6 needs 3",
  );
  no(
    await attempt("Obelisk the Tormentor", [1, 1, 1, 1], stacked),
    "stacked x2: a God with 4 monsters",
  );
  {
    const r = await attempt("Obelisk the Tormentor", [1, 1, 1, 1, 1], stacked);
    same(
      [r.offered, r.landed, r.left],
      [true, true, 0],
      "stacked x2: a God Tributes all 5 (the core picks them itself when every monster must go): " +
        JSON.stringify(r),
    );
  }
  // A double-Tribute monster still counts as 2: Kaiser Sea Horse for a LIGHT monster.
  T(
    await attempt("Blue-Eyes White Dragon", ["Kaiser Sea Horse", 1], base),
    { offered: true, tributes: 3, landed: true, left: 0 },
    "base: Kaiser Sea Horse (2) + 1 pays a Level 8's 3",
  );
  // Tribute reductions come first, then the curse adds: Tribute Free takes a Level 7+ to 1 and a God to 2, the curse adds 1.
  T(
    await attempt("Blue-Eyes White Dragon", [1, 1], {
      ...base,
      artifacts: ["tribute_free"],
    }),
    { offered: true, tributes: 2, landed: true, left: 0 },
    "Tribute Free + curse: a Level 8 needs 2",
  );
  no(
    await attempt("Blue-Eyes White Dragon", [1], {
      ...base,
      artifacts: ["tribute_free"],
    }),
    "Tribute Free + curse: not with 1",
  );
  T(
    await attempt("Obelisk the Tormentor", [1, 1, 1], {
      ...base,
      artifacts: ["tribute_free"],
    }),
    { offered: true, tributes: 3, landed: true, left: 0 },
    "Tribute Free + curse: a God needs 3",
  );
  const amp = { curses: ["tribute_payment"], level: 2 };
  no(
    await attempt("Summoned Skull", [1, 1, 1], amp),
    "amplified: no Tribute Summon",
  );
  no(
    await attempt("Summoned Skull", [1, 1, 1], { ...amp, set: true }),
    "amplified: no Tribute Set",
  );
  no(
    await attempt("Obelisk the Tormentor", [1, 1, 1, 1, 1], amp),
    "amplified: nor a God",
  );
  T(
    await attempt("Battle Ox", [], amp),
    { offered: true, tributes: null, landed: true, left: 0 },
    "amplified: a Level 4 is still Normal Summoned",
  );
  // Tributes for costs stay: a Ritual Summon (Black Luster Ritual Tributing 2 Battle Ox) under the amplified curse.
  {
    const RIT = id("Black Luster Ritual"),
      BLS = id("Black Luster Soldier");
    const setup = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW) e:SetOperation(function(e) e:Reset() for i=1,2 do Duel.MoveToField(Duel.CreateToken(0,${OX}),0,0,LOCATION_MZONE,POS_FACEUP_ATTACK,true) end Duel.SendtoHand(Duel.CreateToken(0,${BLS}),0,REASON_RULE) Duel.SendtoHand(Duel.CreateToken(0,${RIT}),0,REASON_RULE) end) Duel.RegisterEffect(e,0) end`;
    start(W, W, script(["tribute_payment"], 2) + "\n" + setup);
    for (
      let i = 0;
      i < 80 &&
      (e.pending?.type !== M.SELECT_IDLECMD || e.pending?.player !== 0);
      i++
    )
      e.respond(e.auto());
    const k = e.pending.activates.findIndex((x) => x.code === RIT);
    ok(k >= 0, "amplified: Black Luster Ritual can be activated");
    e.respond({ type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: k });
    for (
      let i = 0;
      i < 40 &&
      e.pending &&
      !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
      i++
    )
      e.respond(e.auto());
    same(
      e
        .query(0, L.MZONE)
        .filter(Boolean)
        .map((c) => c.code),
      [BLS],
      "amplified: the Ritual Summon Tributes both Battle Ox and works",
    );
  }
  // Only you: the opponent still Tribute Summons a Level 6 with 1 Tribute (their idle prompt on turn 2).
  {
    const SKULL = id("Summoned Skull");
    const setup = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW) e:SetCondition(function() return Duel.GetTurnPlayer()==1 end) e:SetOperation(function(e) e:Reset() Duel.MoveToField(Duel.CreateToken(1,${OX}),1,1,LOCATION_MZONE,POS_FACEUP_ATTACK,true) Duel.SendtoHand(Duel.CreateToken(1,${SKULL}),1,REASON_RULE) end) Duel.RegisterEffect(e,0) end`;
    start(W, W, script(["tribute_payment"], 2) + "\n" + setup);
    let theirs = null;
    for (let i = 0; i < 400 && e.pending && !e.finished; i++) {
      const m = e.pending;
      if (m.type === M.SELECT_IDLECMD && m.player === 1) {
        theirs = m.summons.map((x) => x.code);
        break;
      }
      e.respond(e.auto());
    }
    ok(
      theirs?.includes(SKULL),
      "the opponent is unaffected, even by the amplified curse",
    );
  }
  same(e.errors, [], "Tribute Payment runs cleanly");
}
e.destroy();

// Text, icons, drawing.
const keys = ["time_limit", "junk", "tribute_payment"];
const rows = JSON.parse(
  py(`import json,challenge_levels as c,content,feedback_update as f,random
keys=${JSON.stringify(keys)}
print(json.dumps(dict(amplified=[c.curse_description(dict(challenge_level=2),k,content.CURSES[k][1]) for k in keys],unique=[f.dedupe_curses([k,k],6) for k in keys],stack=[r for r in c.active_modifiers(dict(curses=['tribute_payment','tribute_payment'],challenge_level=6)) if r.get('key')=='tribute_payment']))) `),
);
keys.forEach((key, i) => {
  ok(meta.curses[key]?.[1], key + " is in the game data (content.json)");
  same(
    rows.amplified[i],
    curseDescription(meta, key, 2),
    key + ": Python and the client share the amplified text",
  );
  ok(
    rows.amplified[i] !== meta.curses[key][1],
    key + ": the amplified text differs",
  );
  ok(
    !curseIconFile(key).includes("cancel-out-effect"),
    key + ": it has its own icon",
  );
  ok(fs.existsSync(root + curseIconFile(key)), key + ": its icon file exists");
});
same(
  rows.unique,
  [["time_limit"], ["junk", "junk"], ["tribute_payment", "tribute_payment"]],
  "Time Limit never stacks; Junk and Tribute Payment do",
);
same(
  rows.stack.map((r) => [r.name, r.description.endsWith(" Applies 2 times.")]),
  [["Tribute Payment ×2", true]],
  'a stacked curse shows ×2 and "Applies 2 times."',
);
console.log(`PASS 2026-12-08 curses: ${checks} checks`);

// Seat 1 (Tag/Draft scripts are written for player 0 and flipped by passives.multiplayer_script): the same rules apply to
// that seat's player, and their opponent (seat 0) gets the Final Countdown.
{
  const side1 = (curses) =>
    py(
      `import json,passives;print(passives.multiplayer_script(json.loads(${JSON.stringify(JSON.stringify(runOf(curses)))}),1))`,
    );
  const d = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  d.start(
    Array(40).fill(W),
    Array(40).fill(W),
    8000,
    8000,
    5,
    3,
    [],
    [],
    side1(["time_limit"]),
  );
  for (let i = 0; i < 6000 && d.pending && !d.finished && d.turn <= 30; i++)
    d.respond(d.auto());
  same(
    [d.finished?.player, Number(d.finished?.reason), d.turn],
    [0, 0x11, 20],
    "seat 1 cursed: seat 0 wins by Final Countdown at the end of turn 20 (its first turn is turn 1)",
  );
  same(
    d.finalCountdowns,
    [{ player: 0, turn: 1 }],
    "seat 1 cursed: the countdown chip belongs to seat 0",
  );
  const SKULL = id("Summoned Skull");
  const setup = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW) e:SetOperation(function(e) e:Reset() for p=0,1 do Duel.MoveToField(Duel.CreateToken(p,${OX}),p,p,LOCATION_MZONE,POS_FACEUP_ATTACK,true) Duel.SendtoHand(Duel.CreateToken(p,${SKULL}),p,REASON_RULE) end end) Duel.RegisterEffect(e,0) end`;
  d.start(
    Array(40).fill(W),
    Array(40).fill(W),
    8000,
    8000,
    5,
    3,
    [],
    [],
    side1(["tribute_payment"]) + "\n" + setup,
  );
  const seen = {};
  for (
    let i = 0;
    i < 400 && d.pending && !d.finished && Object.keys(seen).length < 2;
    i++
  ) {
    const m = d.pending;
    if (m.type === M.SELECT_IDLECMD && !(m.player in seen)) {
      seen[m.player] = m.summons.some((x) => x.code === SKULL);
      if (m.player === 0) {
        d.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
        continue;
      }
    }
    d.respond(d.auto());
  }
  same(
    seen,
    { 0: true, 1: false },
    "seat 1 cursed: seat 1 needs 2 Tributes for a Level 6, seat 0 still 1",
  );
  same(d.errors, [], "seat 1 scripts run cleanly");
  d.destroy();
  console.log(`PASS seat 1: ${checks} checks`);
}
