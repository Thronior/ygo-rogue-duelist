// The 2026-12-09 boss curses in the real core (Discord, the user's changes): Ashen Droll (UberTrainer3000; amplified is
// the user's version: only your normal draw adds cards to your hand) and Ojamagic (Xaddgx; Ojama Trio's Tokens in your
// Standby Phase, damage whenever one leaves the field: 1 Token each Standby Phase / 500 base; amplified (user, Dec 10)
// 3 Tokens once, at the start of the Duel, and none after that / 1000). Text, icons, stacking and the curses they never
// roll with too.
//   node android/test_curses_dec9.mjs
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
const side1 = (...a) =>
  py(
    `import json,passives;print(passives.multiplayer_script(json.loads(${JSON.stringify(JSON.stringify(runOf(...a)))}),1))`,
  );
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  scripts,
]);
const W = id("Waboku"),
  OX = id("Battle Ox"),
  POT = id("Pot of Greed"),
  SKULL = id("Summoned Skull"),
  OJAMA = 29843092;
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
// Play on to player `p`'s idle prompt in turn `turn` (the CPU auto-answers everything before it).
const until = (turn, p = 0) => {
  for (let i = 0; i < 800 && e.pending && !e.finished; i++) {
    const m = e.pending;
    if (m.type === M.SELECT_IDLECMD && m.player === p && e.turn === turn)
      return m;
    if (m.type === M.SELECT_IDLECMD && m.player === 0) {
      e.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      continue;
    }
    e.respond(e.auto());
  }
  return null;
};
const on = (code, body, cond = "true") =>
  `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(${code}) e:SetCondition(function() return ${cond} end) e:SetOperation(function(e) e:Reset() ${body} end) Duel.RegisterEffect(e,0) end`;

// Ashen Droll. A probe at the start of your Main Phase 1 on turn 1 tries every way into the hand and writes what worked
// into the opponent's LP: 1000 + draws + 10 x from the Deck + 100 x from the GY + 1000 x a monster returned from the field.
const PROBE = on(
  "EVENT_PHASE_START|PHASE_MAIN1",
  `local top=function() return Duel.GetDecktopGroup(0,1):GetFirst() end
 Duel.SendtoGrave(top(),REASON_RULE) local gy=Duel.GetFieldGroup(0,LOCATION_GRAVE,0):GetFirst()
 local ox=Duel.CreateToken(0,${OX}) Duel.MoveToField(ox,0,0,LOCATION_MZONE,POS_FACEUP_ATTACK,true)
 local d=Duel.Draw(0,1,REASON_EFFECT) local a=Duel.SendtoHand(top(),nil,REASON_EFFECT) local g=Duel.SendtoHand(gy,nil,REASON_EFFECT) local b=Duel.SendtoHand(ox,nil,REASON_EFFECT)
 Duel.SetLP(1,1000+d+10*a+100*g+1000*b)`,
  "Duel.GetTurnPlayer()==0 and Duel.GetTurnCount()==1",
);
// At the start of the Duel a relic-style rule add (REASON_RULE, like the starting Field Spell relic) must still work.
const STARTUP =
  on(
    "EVENT_STARTUP",
    "local tc=Duel.GetDecktopGroup(0,1):GetFirst() if tc then Duel.SendtoHand(tc,0,REASON_RULE) end",
  ) +
  "\n" +
  on(
    "EVENT_PHASE_START|PHASE_DRAW",
    "Duel.SetLP(0,100*Duel.GetFieldGroupCount(0,LOCATION_HAND,0))",
    "Duel.GetTurnCount()==1",
  );
// Turn 3: hand size before and after the Draw Phase, and an extra draw tried in that Draw Phase after the normal one.
const TURN3 =
  on(
    "EVENT_PHASE_START|PHASE_DRAW",
    "SR_BEFORE=Duel.GetFieldGroupCount(0,LOCATION_HAND,0)",
    "Duel.GetTurnCount()==3",
  ) +
  "\n" +
  on(
    "EVENT_DRAW",
    "SR_EXTRA=Duel.Draw(0,1,REASON_EFFECT)",
    "Duel.GetTurnCount()==3 and Duel.GetCurrentPhase()==PHASE_DRAW",
  ) +
  "\n" +
  on(
    "EVENT_PHASE_START|PHASE_STANDBY",
    "Duel.SetLP(1,2000+100*(Duel.GetFieldGroupCount(0,LOCATION_HAND,0)-SR_BEFORE)+SR_EXTRA)",
    "Duel.GetTurnCount()==3",
  );
{
  const probe = (curses, level = 0, pre = "") => {
    start(
      OX,
      W,
      pre +
        "\n" +
        script(curses, level) +
        "\n" +
        STARTUP +
        "\n" +
        PROBE +
        "\n" +
        TURN3,
    );
    const m = until(1);
    const out = { hand: e.lp[0] / 100, probe: e.lp[1] - 1000, pot: null };
    const t3 = until(3);
    out.turn3 = e.lp[1] - 2000;
    out.errors = e.errors;
    return out;
  };
  const none = probe([]);
  same(
    none.probe,
    1 + 10 + 100 + 1000,
    "no curse: draw, Deck, GY and bounce all work",
  );
  same(
    none.turn3,
    200 + 1,
    "no curse: turn 3 draws 1 in the Draw Phase, and the extra draw there works too",
  );
  const base = probe(["ashen_droll"]);
  same(
    base.hand,
    6,
    "base: the opening hand (5) and the start-of-Duel add (rule) are untouched",
  );
  same(
    base.probe,
    1 + 100 + 1000,
    "base: drawing, the GY and bounces still work; nothing comes from the Deck",
  );
  same(base.turn3, 200 + 1, "base: draws are not limited");
  const amp = probe(["ashen_droll"], 2);
  same(
    amp.hand,
    6,
    "amplified: the opening hand and the start-of-Duel add are untouched too",
  );
  same(
    amp.probe,
    1000,
    "amplified: no draw outside the Draw Phase, nothing from the Deck or GY; a bounce is a return, not an add",
  );
  same(
    amp.turn3,
    100,
    "amplified: the normal draw (1 card) is all, the extra draw in the Draw Phase is stopped",
  );
  const raised = `do local n=Effect.GlobalEffect() n:SetType(EFFECT_TYPE_FIELD) n:SetCode(EFFECT_DRAW_COUNT) n:SetProperty(EFFECT_FLAG_PLAYER_TARGET) n:SetTargetRange(1,0) n:SetValue(2) Duel.RegisterEffect(n,0) end`;
  same(
    probe([], 0, raised).turn3,
    300 + 1,
    "a relic raising the normal draw to 2 draws 2 without the curse",
  );
  same(
    probe(["ashen_droll"], 2, raised).turn3,
    100,
    "amplified: still only 1 card with it",
  );
  same(
    probe(["ashen_droll", "ashen_droll"], 2).probe,
    1000,
    "two copies change nothing (it never stacks anyway)",
  );
  // A card the player activates: Pot of Greed is offered under the base curse and not under the amplified one.
  const pot = (curses, level = 0) => {
    start(
      OX,
      W,
      script(curses, level) +
        "\n" +
        on(
          "EVENT_PHASE_START|PHASE_MAIN1",
          `Duel.SendtoHand(Duel.CreateToken(0,${POT}),0,REASON_RULE)`,
          "Duel.GetTurnCount()==1",
        ),
    );
    return until(1)?.activates.some((x) => x.code === POT);
  };
  same(
    [pot([]), pot(["ashen_droll"]), pot(["ashen_droll"], 2)],
    [true, true, false],
    "Pot of Greed: offered / offered (base) / not offered (amplified)",
  );
  // Only you: the opponent draws and searches as usual (their turn 2 Draw Phase gives them 6 cards).
  start(
    W,
    OX,
    script(["ashen_droll"], 2) +
      "\n" +
      on(
        "EVENT_PHASE_START|PHASE_MAIN1",
        "Duel.SetLP(0,1000+Duel.Draw(1,2,REASON_EFFECT))",
        "Duel.GetTurnPlayer()==1",
      ),
  );
  until(2, 1);
  same(e.lp[0], 1002, "amplified: the opponent still draws");
  // Seat 1 (Tag/Draft): the same rule binds that seat, not seat 0.
  start(
    W,
    W,
    side1(["ashen_droll"], 2) +
      "\n" +
      on(
        "EVENT_PHASE_START|PHASE_MAIN1",
        "Duel.SetLP(1,1000+Duel.Draw(0,1,REASON_EFFECT)+10*Duel.Draw(1,1,REASON_EFFECT))",
        "Duel.GetTurnCount()==1",
      ),
  );
  until(1);
  same(
    e.lp[1],
    1001,
    "seat 1 cursed: seat 1 cannot draw outside its Draw Phase, seat 0 can",
  );
  same(
    base.errors.concat(amp.errors, e.errors),
    [],
    "Ashen Droll runs cleanly",
  );
}

// Ojamagic.
{
  const tokens = (p) => e.query(p, L.MZONE).filter((c) => c?.code === OJAMA);
  const field = (curses, level = 0, pre = "") => {
    start(W, W, script(curses, level) + "\n" + pre);
    until(1);
    return tokens(0);
  };
  const one = field(["ojamagic"]);
  same(one.length, 1, "base: 1 Ojama Token in your first Standby Phase");
  ok(
    one.every((c) => c.position === 0x4),
    "in face-up Defense Position: " +
      JSON.stringify(one.map((c) => c.position)),
  );
  same(
    field(["ojamagic"], 2).length,
    2,
    "amplified: 2 Tokens (3 before the user's nerf, Dec 12)",
  );
  // Amplified (Dec 10): the 2 Tokens come at the start of the Duel (on the field when turn 1's Draw Phase starts) and no
  // more come in later Standby Phases.
  start(
    W,
    W,
    script(["ojamagic"], 2) +
      "\n" +
      on(
        "EVENT_PHASE_START|PHASE_DRAW",
        `Duel.SetLP(1,1000+Duel.GetMatchingGroupCount(Card.IsCode,0,LOCATION_MZONE,0,nil,${OJAMA}))`,
        "Duel.GetTurnCount()==1",
      ),
  );
  until(1);
  same(
    e.lp[1],
    1002,
    "amplified: 2 Tokens already on the field before turn 1's Standby Phase",
  );
  until(3);
  same(
    [tokens(0).length, tokens(1).length],
    [2, 0],
    "amplified: still 2 on turn 3, none in later Standby Phases; the opponent never gets one",
  );
  start(
    W,
    W,
    script(["ojamagic"], 2) +
      "\n" +
      on(
        "EVENT_PHASE_START|PHASE_MAIN1",
        `Duel.Destroy(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${OJAMA}),REASON_EFFECT)`,
        "Duel.GetTurnCount()==1",
      ),
  );
  until(3);
  same(
    tokens(0).length,
    0,
    "amplified: destroyed Tokens are not replaced in the next Standby Phase",
  );
  same(
    field(["ojamagic", "ojamagic"], 2).length,
    4,
    "amplified, stacked twice: 4 Tokens",
  );
  same(field(["ojamagic", "ojamagic"]).length, 2, "stacked twice: 2 Tokens");
  const full = on(
    "EVENT_STARTUP",
    `for i=1,4 do Duel.MoveToField(Duel.CreateToken(0,${OX}),0,0,LOCATION_MZONE,POS_FACEUP_ATTACK,true) end`,
  );
  start(W, W, full + "\n" + script(["ojamagic"], 2));
  until(1);
  same(tokens(0).length, 1, "amplified with 1 free zone: as many as fit (1)");
  same(
    field(["ojamagic", "no_specials"]).length,
    0,
    "under No Specials Allowed: none",
  );
  same(field([]).length, 0, "without the curse: none");
  // Every Standby Phase of yours, none in the opponent's.
  start(W, W, script(["ojamagic"]));
  until(3);
  same(
    [tokens(0).length, tokens(1).length],
    [2, 0],
    "turn 3: your second Token; the opponent never gets one",
  );
  // Leaving the field in any way costs its controller the damage: destroyed, banished, returned to the hand.
  const leave = (level, how) => {
    start(
      W,
      W,
      script(["ojamagic"], level) +
        "\n" +
        on(
          "EVENT_PHASE_START|PHASE_MAIN1",
          `local g=Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${OJAMA}) ${how}`,
          "Duel.GetTurnCount()==1",
        ),
    );
    until(1);
    return e.lp[0];
  };
  same(
    leave(0, "Duel.Destroy(g,REASON_EFFECT)"),
    7500,
    "base: destroyed, 500 damage",
  );
  same(
    leave(0, "Duel.Remove(g,POS_FACEUP,REASON_EFFECT)"),
    7500,
    "base: banished, 500 damage too",
  );
  same(
    leave(0, "Duel.SendtoHand(g,nil,REASON_EFFECT)"),
    7500,
    "base: returned to the hand, 500 damage too",
  );
  same(
    leave(2, "Duel.Destroy(g,REASON_EFFECT)"),
    6000,
    "amplified: 2 destroyed, 1000 each",
  );
  same(leave(0, ""), 8000, "staying on the field costs nothing");
  // It cannot be Tributed for a Tribute Summon (Summoned Skull with only the Token to Tribute).
  const skull = (curses, pre) => {
    start(
      W,
      W,
      script(curses) +
        "\n" +
        on(
          "EVENT_STARTUP",
          `Duel.SendtoHand(Duel.CreateToken(0,${SKULL}),0,REASON_RULE) ${pre}`,
        ),
    );
    return until(1)?.summons.some((x) => x.code === SKULL);
  };
  same(
    skull(["ojamagic"], ""),
    false,
    "the Token alone cannot be Tributed for Summoned Skull",
  );
  same(
    skull(
      [],
      `Duel.MoveToField(Duel.CreateToken(0,${OX}),0,0,LOCATION_MZONE,POS_FACEUP_ATTACK,true)`,
    ),
    true,
    "(a Battle Ox can, so the check is fair)",
  );
  // Seat 1 (Tag/Draft): the Token goes to seat 1's field in seat 1's Standby Phase.
  start(W, W, side1(["ojamagic"]));
  until(2, 1);
  same(
    [tokens(0).length, tokens(1).length],
    [0, 1],
    "seat 1 cursed: the Token is seat 1's",
  );
  start(W, W, side1(["ojamagic"], 2));
  until(2, 1);
  same(
    [tokens(0).length, tokens(1).length],
    [0, 2],
    "seat 1 cursed, amplified: seat 1 gets the 2 at the start of the Duel",
  );
  same(e.errors, [], "Ojamagic runs cleanly");
}
e.destroy();

// Text, icons, stacking, clashes.
const keys = ["ashen_droll", "ojamagic"];
const rows = JSON.parse(
  py(`import json,random,challenge_levels as c,content,feedback_update as f
keys=${JSON.stringify(keys)}
seen=[];both=[]
for s in range(3000):
 got=f.draw_curses(random.Random(s),4,2);seen+=got
 both+=[k for k in ('no_specials','shield_breaker') if 'ojamagic' in got and k in got]
print(json.dumps(dict(amplified=[c.curse_description(dict(challenge_level=2),k,content.CURSES[k][1]) for k in keys],
 unique=[f.dedupe_curses([k,k],6) for k in keys],rolled=[k for k in keys if k in seen],both=both,
 after=sorted({k for s in range(400) for k in f.draw_curses(random.Random(s),3,6,existing=['ojamagic'])}&{'no_specials','shield_breaker'}),
 rain=sorted({k for s in range(400) for k in f.draw_curses(random.Random(s),3,6,existing=['rain_of_mercy'])}&{'effect_reverser'}))))`),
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
  ok(
    fs.existsSync(root + "android/web/" + curseIconFile(key)) ||
      fs.existsSync(root + curseIconFile(key)),
    key + ": its icon file exists",
  );
});
same(
  rows.unique,
  [["ashen_droll"], ["ojamagic", "ojamagic"]],
  "Ashen Droll never stacks; Ojamagic does",
);
same(rows.rolled, keys, "both are rolled for bosses");
same(
  rows.both,
  [],
  "Ojamagic never rolls with No Specials Allowed or Shield Breaker",
);
same(rows.after, [], "nor joins them later (Challenge Level 6)");
same(
  rows.rain,
  [],
  "Rain of Mercy and Effect Reverser still never roll together",
);
same(
  meta.curses.ojamagic[1].includes("500 damage") &&
    curseDescription(meta, "ojamagic", 2).startsWith(
      "At the start of the Duel: Special Summon 2",
    ) &&
    !curseDescription(meta, "ojamagic", 2).includes("Standby") &&
    curseDescription(meta, "ojamagic", 2).includes("1000 damage"),
  true,
  "Ojamagic numbers: 1 / 500 each Standby Phase, amplified 3 at the start of the Duel / 1000",
);
console.log(`PASS 2026-12-09 curses: ${checks} checks`);
