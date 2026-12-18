// Behaviour flags of 2026-11-30 (export flags-20261130, builds 0.2.48-0.2.50): rules and engine reports.
// 68d2aa (#6)  "flipped my card raising its attack power": the CPU's Shadow of Eyes flipped the player's Royal Keeper (just
//              turned face-down by its own effect) face-up, so Royal Keeper's FLIP gave it +300 ATK and it attacked. Rules are
//              right; the CPU no longer flips a known FLIP monster its owner just turned face-down. A plain Set still gets it.
// 031f51 (#9)  Element Dragon gave no second attack beside Twin-Headed Behemoth: the run had Light Transplant, which makes
//              every monster of the player LIGHT, so no WIND monster was on the field. Working as intended.
// c71a8d (#10) "healed after being reduced to 0": at the opponent's Standby, Ominous Clock (200) + Static Coil (200) took
//              them from 400 to 0, then the Rain of Mercy curse healed 400 before the core's win check. Rain of Mercy now
//              heals only a player above 0 LP, so the Duel ends.
// aaca39 (#11) Premature Burial offered only Normal Monsters: the only Effect Monster in the GY was Fushi No Tori, a Spirit
//              that cannot be Special Summoned. Rules-correct.
// 070298 (#14) Change of Heart "picked the rightmost card": the two King Dragun make Dragons untargetable by the opponent's
//              effects, so Kaibaman was the only legal target and the single-choice prompt resolved at once. Rules-correct.
// aa2cf5 (#15) "card did wrong action": The Immortal of Thunder's FLIP gain became 3000 damage under the Reversed Remedy
//              shadow relic (gains become damage), and leaving the field cost 5000 LP. Working as intended.
// 507914 (#16) Toon Gemini Elf without Toon World (Tag): it can be Normal Summoned without Toon World (EDOPro and the
//              current card text); it cannot attack directly without Toon World. Not a bug.
// 054602 (#17) Parasite Infestation's Paracide was in the opponent's opening hand and played as a normal monster: the relic
//              shuffled it in at EVENT_STARTUP, which runs BEFORE the opening hands. It now goes in at the start of turn 1's
//              Draw Phase, after both opening hands, face-up, and fires when drawn.
// a4fbb2 (#20) Order to Charge vs Slifer: it was still in the hand (a Trap must be Set first) and the player controlled no
//              Normal Monster to Tribute. Not chainable there, rules-correct.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const passive = (artifacts, curses = []) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
print(passives.script({'curses':${JSON.stringify(curses)},'artifacts':${JSON.stringify(artifacts)},'challenge_level':0,'character':0},telemetry=False))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  );
const duel = await new MobileDuel(allCards).init([data, scripts]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body, lp = [8000, 8000]) => {
  let s = `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,${lp[0]},0,0)\nDebug.SetPlayerInfo(1,${lp[1]},0,0)\n`;
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
const start = (body, lua = "") => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
};
// Plays prompts with `answer` until `until(m)` holds for a pending prompt; returns it.
const runTo = (until, answer, limit = 200) => {
  for (let i = 0; i < limit && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (until(m)) return m;
    duel.respond(answer(m));
  }
  return duel.pending;
};
const passAll = (m) =>
  m.type === M.SELECT_CHAIN
    ? { type: 8, index: m.forced ? 0 : null }
    : duel.auto(m);
try {
  // #6 Shadow of Eyes (CPU, player 1) vs the player's Royal Keeper turned face-down by its own effect.
  {
    const shadow = (m) =>
      m.player === 1 &&
      m.type === M.SELECT_CHAIN &&
      m.selects.some((c) => duel.name(c.code) === "Shadow of Eyes");
    start(
      add("Royal Keeper", 0, "MZONE", "FACEUP_ATTACK", 2) +
        add("Shadow of Eyes", 1, "SZONE", "FACEDOWN", 2),
    );
    const idle = duel.pending,
      keeper = idle.activates.findIndex(
        (c) => duel.name(c.code) === "Royal Keeper",
      );
    ok(
      idle.type === M.SELECT_IDLECMD && keeper >= 0,
      "Royal Keeper can turn itself face-down",
    );
    duel.respond({ type: 1, action: 5, index: keeper });
    const m = runTo(shadow, passAll);
    ok(
      m && shadow(m),
      "Shadow of Eyes is offered when Royal Keeper turns face-down",
    );
    ok(
      duel.lastTurnedSet?.code === id("Royal Keeper"),
      "the engine remembers the monster that was just turned face-down",
    );
    ok(
      duel.auto(m).index == null,
      "the CPU does not flip a known FLIP monster face-up (it would gain 300 ATK and attack)",
    );

    start(
      add("Battle Ox", 0, "HAND", "FACEDOWN") +
        add("Shadow of Eyes", 1, "SZONE", "FACEDOWN", 2),
    );
    const set = duel.pending.monster_sets.findIndex(
      (c) => duel.name(c.code) === "Battle Ox",
    );
    ok(set >= 0, "Battle Ox can be Set");
    duel.respond({ type: 1, action: 3, index: set });
    const m2 = runTo(shadow, passAll);
    ok(m2 && shadow(m2), "Shadow of Eyes is offered for a Set monster");
    ok(
      duel.auto(m2).index != null,
      "an unknown Set monster is still flipped face-up into Attack Position",
    );
  }
  // #10 Rain of Mercy never heals a player already at 0 LP.
  {
    const rain = passive([], ["rain_of_mercy"]);
    ok(
      /if Duel.GetLP\(1\)>0 then Duel.Recover\(1,/.test(rain),
      "Rain of Mercy checks the opponent is above 0 LP when it resolves",
    );
    // Damage registered first, so it resolves before Rain of Mercy in the same Standby, as Ominous Clock did in the flag.
    const burn = (
      n,
    ) => `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCountLimit(1) e:SetCondition(function() return Duel.GetTurnPlayer()==1 end) e:SetOperation(function() Duel.Damage(1,${n},REASON_EFFECT) end) Duel.RegisterEffect(e,0) end
`;
    start("", burn("Duel.GetLP(1)") + rain);
    runTo(
      () => false,
      (m) =>
        m.player === 0 && m.type === M.SELECT_IDLECMD
          ? { type: 1, action: 7, index: null }
          : passAll(m),
      80,
    );
    ok(duel.lp[1] <= 0, `the opponent stays at 0 LP (LP ${duel.lp[1]})`);
    ok(duel.finished, "and the Duel ends");
    start("", burn(400) + rain);
    runTo(
      (m) => duel.turn >= 2 && m.player === 1 && m.type === M.SELECT_IDLECMD,
      (m) =>
        m.player === 0 && m.type === M.SELECT_IDLECMD
          ? { type: 1, action: 7, index: null }
          : passAll(m),
      80,
    );
    ok(
      duel.lp[1] === 8000,
      `above 0 it still heals: 8000 - 400 + 400 = ${duel.lp[1]}`,
    );
  }
  // #17 Parasite Infestation: the face-up Paracide is never in the opponent's opening hand.
  {
    const script = passive(["parasite_infestation"]);
    ok(
      /EVENT_PHASE_START\|PHASE_DRAW\)\s*\ne:SetOperation\(function\(e\) e:Reset\(\) local tc=Duel.CreateToken\(0,27911549\)/.test(
        script,
      ),
      "Paracide is shuffled in at the start of turn 1's Draw Phase",
    );
    const OX = id("Battle Ox"),
      PARACIDE = 27911549;
    for (let seed = 1; seed <= 6; seed++) {
      duel.start(
        Array(40).fill(OX),
        Array(5).fill(OX),
        8000,
        8000,
        5,
        5,
        [],
        [],
        script,
        seed,
      );
      const hand = duel
          .query(1, L.HAND)
          .filter(Boolean)
          .map((c) => c.code),
        deck = duel.query(1, L.DECK).filter(Boolean);
      ok(
        !hand.includes(PARACIDE),
        `seed ${seed}: not in the opening hand (5-card Deck, so the old order drew it 5 times in 6)`,
      );
      ok(
        deck.some((c) => c.code === PARACIDE && c.position & 5),
        `seed ${seed}: face-up in their Deck`,
      );
    }
  }
  console.log(
    `PASS flags nov30: ${checks} checks (Shadow of Eyes vs FLIP, Rain of Mercy at 0 LP, Parasite Paracide after the opening hands)`,
  );
} finally {
  try {
    duel.destroy();
  } catch {}
}
