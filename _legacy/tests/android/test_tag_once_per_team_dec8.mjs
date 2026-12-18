// Tag (user, 2026-12-08): the "Once per Duel, your first Standby Phase" relics Twin Eyes, Dark Lotus and Mulligan's Offer
// resolve once per team, never once per member. They go to the first team member's first Standby Phase where that
// duelist can use them (approved_relic_effects.TEAM_ONCE); a member with nothing for them passes them on. Solo duels:
// unchanged, only the first Standby Phase counts.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, L } from "./web/duel.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code, ...args) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game')\n${code}`,
      ...args,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  );
const passive = (artifacts, side = null) =>
  py(
    side === null
      ? "import passives;print(passives.script(json.loads(sys.argv[1]),telemetry=False))"
      : `import passives;print(passives.multiplayer_script(json.loads(sys.argv[1]),${side}))`,
    JSON.stringify({
      curses: [],
      cursed_artifacts: artifacts.filter((a) => a.startsWith("cursed_")),
      round: 1,
      character: 0,
      lp: 8000,
      challenge_level: 0,
      artifacts,
    }),
  );
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const duel = await new MobileDuel(allCards).init([data, scripts]);
const KURIBOH = id("Kuriboh"),
  WABOKU = id("Waboku"),
  REBD = id("Red-Eyes Black Dragon");
const deck = (card = KURIBOH, extra = []) => [
  ...extra,
  ...Array(20 - extra.length).fill(card),
];
const onField = (p, code) =>
  duel.query(p, L.MZONE).filter((c) => c && c.code === code).length;
// Plays to the given turn. Player 0 ends each turn at once; a relic's prompt is answered by `answer` and its turn noted.
function play({
  relic,
  decks,
  solo = false,
  answer,
  turns = 4,
  lua: more = "",
}) {
  const lua = passive([relic]) + "\n" + more,
    enemy = deck();
  if (solo) duel.start(decks[0], enemy, 8000, 8000, 5, 11, [], [], lua, 5);
  else
    duel.start(decks[0], enemy, 8000, 8000, 5, 11, [], [], lua, 5, [
      decks.map((main) => ({ main, extra: [] })),
      [
        { main: enemy, extra: [] },
        { main: enemy, extra: [] },
      ],
    ]);
  const asked = [];
  for (
    let i = 0;
    i < 800 && duel.pending && !duel.finished && duel.turn <= turns;
    i++
  ) {
    const m = duel.pending;
    if (m.player === 0 && m.relic === relic) {
      asked.push({ turn: duel.turn, type: m.type });
      const a = answer?.(m);
      if (a) {
        duel.respond(a);
        continue;
      }
    }
    duel.respond(
      m.type === M.SELECT_CHAIN
        ? { type: 8, index: m.forced ? 0 : null }
        : m.player === 0 && m.type === M.SELECT_IDLECMD
          ? { type: 1, action: 7, index: null }
          : m.player === 0 && m.type === M.SELECT_BATTLECMD
            ? { type: 0, action: 3, index: null }
            : duel.auto(m),
    );
  }
  ok(
    duel.turn > turns || duel.finished,
    `${relic}: the duel reached turn ${turns + 1} (turn ${duel.turn})`,
  );
  assert.deepEqual(duel.errors || [], [], "no script errors");
  return asked;
}
const turnsOf = (asked, type) => [
  ...new Set(
    asked
      .filter((a) => type === undefined || a.type === type)
      .map((a) => a.turn),
  ),
];
const yesNo = (yes) => (m) =>
  m.type === M.SELECT_YESNO ? { type: R.SELECT_YESNO, yes } : null;
const keepHand = (m) =>
  m.type === M.SELECT_CARD && m.min === 0
    ? { type: R.SELECT_CARD, indicies: [] }
    : null;
// The first player draws on turn 1 here, so an empty hand at the first Standby Phase is made at the end of that Draw Phase.
const emptyFirstHand = `do local fired=false local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE|PHASE_DRAW)
e:SetCondition(function() return not fired and Duel.GetTurnCount()==1 and Duel.GetTurnPlayer()==0 end)
e:SetOperation(function() fired=true Duel.SendtoDeck(Duel.GetFieldGroup(0,LOCATION_HAND,0),nil,SEQ_DECKBOTTOM,REASON_RULE) end) Duel.RegisterEffect(e,0) end`;
try {
  // The generated Lua: one shared flag and the team size; seat 1 (Draft/Tag final, passives.multiplayer_script) counts its own team.
  {
    for (const relic of ["twin_eyes", "dark_lotus", "cursed_mulligans_offer"]) {
      const lua = passive([relic]);
      ok(
        lua.includes("local seen,done=0,false") &&
          lua.includes("not done and seen<Duel.GetPlayersCount(0)"),
        `${relic}: once per team, counted over the members' first Standby Phases`,
      );
      ok(
        passive([relic], 1).includes("seen<Duel.GetPlayersCount(1)"),
        `${relic}: on seat 1 it counts seat 1's team`,
      );
    }
  }
  // Twin Eyes. Both members hold Red-Eyes Black Dragon: only the first member's Standby Phase summons one (it did both before).
  {
    const both = [deck(KURIBOH, [REBD]), deck(KURIBOH, [REBD])];
    const asked = play({ relic: "twin_eyes", decks: both });
    ok(
      JSON.stringify(turnsOf(asked)) === "[1]",
      `Tag Twin Eyes resolves in the team's first Standby Phase only (turns ${turnsOf(asked)})`,
    );
    ok(
      onField(0, REBD) === 1,
      `one Red-Eyes Black Dragon for the team, not one per member (${onField(0, REBD)})`,
    );
    // The first member has none: it passes to the partner's first Standby Phase (team turn 2 = duel turn 3).
    const later = play({
      relic: "twin_eyes",
      decks: [deck(), deck(KURIBOH, [REBD])],
    });
    ok(
      JSON.stringify(turnsOf(later)) === "[3]" && onField(0, REBD) === 1,
      `with no Red-Eyes for the first member, the partner gets it (turns ${turnsOf(later)}, ${onField(0, REBD)} on the field)`,
    );
    // Neither has one: nothing, and no prompt.
    ok(
      !play({ relic: "twin_eyes", decks: [deck(), deck()] }).length &&
        onField(0, REBD) === 0,
      "no Blue-Eyes/Red-Eyes on the team: nothing happens",
    );
    // Solo: once, at the first Standby Phase, with two Red-Eyes in the Deck.
    const solo = play({
      relic: "twin_eyes",
      decks: [deck(KURIBOH, [REBD, REBD])],
      solo: true,
    });
    ok(
      JSON.stringify(turnsOf(solo)) === "[1]" && onField(0, REBD) === 1,
      `solo Twin Eyes: once, turn 1 (turns ${turnsOf(solo)}, ${onField(0, REBD)} on the field)`,
    );
  }
  // Dark Lotus: one yes/no for the whole team.
  {
    const yes = play({
      relic: "dark_lotus",
      decks: [deck(), deck()],
      answer: yesNo(true),
    });
    ok(
      JSON.stringify(turnsOf(yes, M.SELECT_YESNO)) === "[1]",
      `Tag Dark Lotus asks once, in the team's first Standby Phase (turns ${turnsOf(yes, M.SELECT_YESNO)})`,
    );
    // The first member says no: spent, the partner is not asked again.
    const no = play({
      relic: "dark_lotus",
      decks: [deck(), deck()],
      answer: yesNo(false),
    });
    ok(
      JSON.stringify(turnsOf(no, M.SELECT_YESNO)) === "[1]",
      `a no from the first member spends it for the team (turns ${turnsOf(no, M.SELECT_YESNO)})`,
    );
    // The first member's Deck has no monster: the partner is asked in their first Standby Phase.
    const later = play({
      relic: "dark_lotus",
      decks: [deck(WABOKU), deck()],
      answer: yesNo(true),
    });
    ok(
      JSON.stringify(turnsOf(later, M.SELECT_YESNO)) === "[3]" &&
        onField(0, KURIBOH) === 1,
      `with no monster for the first member, the partner gets it (turns ${turnsOf(later, M.SELECT_YESNO)})`,
    );
    // Solo: asked once at the first Standby Phase; a no is final.
    const solo = play({
      relic: "dark_lotus",
      decks: [deck()],
      solo: true,
      answer: yesNo(false),
    });
    ok(
      JSON.stringify(turnsOf(solo, M.SELECT_YESNO)) === "[1]",
      `solo Dark Lotus: asked once, turn 1 (turns ${turnsOf(solo, M.SELECT_YESNO)})`,
    );
    const none = play({
      relic: "dark_lotus",
      decks: [deck(WABOKU)],
      solo: true,
      answer: yesNo(true),
    });
    ok(
      !none.length,
      "solo Dark Lotus with no monster in the Deck: never asked",
    );
  }
  // Mulligan's Offer: one choice for the whole team.
  {
    const once = play({
      relic: "cursed_mulligans_offer",
      decks: [deck(), deck()],
      answer: keepHand,
    });
    ok(
      JSON.stringify(turnsOf(once)) === "[1]",
      `Tag Mulligan's Offer is offered once, in the team's first Standby Phase (turns ${turnsOf(once)})`,
    );
    // The first member's hand is empty at their Standby Phase: nothing to return, so the partner is offered it.
    const later = play({
      relic: "cursed_mulligans_offer",
      decks: [deck(), deck()],
      lua: emptyFirstHand,
      answer: keepHand,
    });
    ok(
      JSON.stringify(turnsOf(later)) === "[3]",
      `with an empty hand for the first member, the partner gets it (turns ${turnsOf(later)})`,
    );
    // Solo: unchanged. Offered at the first Standby Phase; with an empty hand then, it is spent (never offered on turn 3).
    ok(
      JSON.stringify(
        turnsOf(
          play({
            relic: "cursed_mulligans_offer",
            decks: [deck()],
            solo: true,
            answer: keepHand,
          }),
        ),
      ) === "[1]",
      "solo Mulligan's Offer: once, turn 1",
    );
    ok(
      !play({
        relic: "cursed_mulligans_offer",
        decks: [deck()],
        solo: true,
        lua: emptyFirstHand,
        answer: keepHand,
      }).length,
      "solo Mulligan's Offer with an empty hand at the first Standby Phase: spent, never offered later",
    );
  }
} finally {
}
console.log(
  `PASS Tag once per team dec8: ${checks} checks (Twin Eyes, Dark Lotus, Mulligan's Offer in Tag and solo)`,
);
process.exit(0);
