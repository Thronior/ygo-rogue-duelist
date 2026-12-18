// flag Dec 8: rules / relic / UI behaviour flags of the export flags-20261208 (builds 0.2.53-0.2.54).
// 1dab8c1200  "No damage at all with Fire Extinguisher": works as written (the first effect damage each turn is 0; that run
//             also had Life Shield, -400 per hit, so Hinotama did 100). Checked here: only the first hit of a turn is stopped.
// 25312ae751  Dice Jar rolls one die per player: the two tosses land together and each die says whose it is (toss-3d.js
//             diceOwners/tossPair, mobile.js dice cue).
// 2f091848f8  Silent Doom "doesn't work": the player's own Spell Canceller stops every Spell; Blue-Eyes Shining Dragon needs
//             a Blue-Eyes Ultimate Dragon to Tribute (Blue-Eyes Radiance needs 3 Blue-Eyes). Correct; checked here.
// 67bb5a5635  Echo Glass was spent on the opponent's Sheep Token, which cannot go to the hand: Tokens are skipped (passives.py).
// e7efea7565  Tag: Twin Eyes fired in the team's first Standby Phase for the partner whose Deck had no Blue-Eyes/Red-Eyes;
//             it now resolves once per team, in the first Standby Phase of a member whose hand or Deck has one
//             (user, 2026-12-08; approved_relic_effects.TEAM_ONCE). Both members with one: test_tag_once_per_team_dec8.mjs.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import {
  diceOwners,
  tossPair,
  tossOwner,
  toss3DMarkup,
} from "./web/toss-3d.js";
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
const passive = (run) =>
  py(
    "import passives;print(passives.script(json.loads(sys.argv[1]),telemetry=False))",
    JSON.stringify({
      curses: [],
      round: 1,
      character: 0,
      lp: 8000,
      challenge_level: 0,
      ...run,
    }),
  );
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    if (typeof n === "number") return n;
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
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body, deck = "Kuriboh") => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add(deck, p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
const start = (body, lua = "") => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
};
const runTo = (until, answer, limit = 300) => {
  for (let i = 0; i < limit && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (until(m)) return m;
    duel.respond(answer(m));
  }
  return null;
};
const passAll = (m) =>
  m.type === M.SELECT_CHAIN
    ? { type: 8, index: m.forced ? 0 : null }
    : m.player === 0 && m.type === M.SELECT_IDLECMD
      ? { type: 1, action: 7, index: null }
      : m.player === 0 && m.type === M.SELECT_BATTLECMD
        ? { type: 0, action: 3, index: null }
        : duel.auto(m);
const names = (p, loc) =>
  duel
    .query(p, loc)
    .filter(Boolean)
    .map((c) => duel.name(c.code));
// Player 1 (moved by hand here) activates or summons the named card at its next Main Phase prompt.
const opponentIdle = () =>
  runTo((m) => m.player === 1 && m.type === M.SELECT_IDLECMD, passAll);
const activate = (m, name) => {
  const i = m.activates.findIndex((c) => duel.name(c.code) === name);
  assert(i >= 0, `${name} can be activated`);
  duel.respond({ type: 1, action: 5, index: i });
};
const finishChain = () =>
  runTo(
    (m) => m.player === 1 && m.type === M.SELECT_IDLECMD,
    (m) =>
      m.type === M.SELECT_PLACE || m.type === M.SELECT_DISFIELD
        ? duel.auto(m)
        : passAll(m),
  );
try {
  // 1dab8c1200 Fire Extinguisher: the first effect damage of the turn is 0, the second one is taken.
  {
    start(
      add("Hinotama", 1, "HAND", "FACEDOWN") +
        add("Hinotama", 1, "HAND", "FACEDOWN"),
      passive({ artifacts: ["fire_extinguisher"] }),
    );
    activate(opponentIdle(), "Hinotama");
    finishChain();
    ok(
      duel.lp[0] === 8000,
      `the first Hinotama of the turn does nothing (LP ${duel.lp[0]})`,
    );
    activate(duel.pending, "Hinotama");
    finishChain();
    ok(
      duel.lp[0] === 7500,
      `the second Hinotama that turn deals 500 (LP ${duel.lp[0]})`,
    );
  }
  // 67bb5a5635 Echo Glass: Scapegoat's Sheep Tokens are skipped; the next Level 4 or lower monster is copied.
  {
    start(
      add("Scapegoat", 1, "HAND", "FACEDOWN") +
        add("Celtic Guardian", 1, "HAND", "FACEDOWN"),
      passive({ artifacts: ["echo_glass"] }),
    );
    const hand0 = names(0, L.HAND).length;
    activate(opponentIdle(), "Scapegoat");
    let m = finishChain();
    ok(
      names(1, L.MZONE).filter((n) => n === "Sheep Token").length === 4,
      "Scapegoat made 4 Sheep Tokens",
    );
    ok(
      names(0, L.HAND).length === hand0,
      `no card (and no lost relic) from a Sheep Token (hand ${names(0, L.HAND)})`,
    );
    // Scapegoat: no other Summons that turn, so Celtic Guardian comes next turn.
    duel.respond({ type: 1, action: 7, index: null });
    m = runTo(
      (m) => m.player === 1 && m.type === M.SELECT_IDLECMD && duel.turn >= 4,
      passAll,
    );
    const i = m.summons.findIndex(
      (c) => duel.name(c.code) === "Celtic Guardian",
    );
    assert(i >= 0, "Celtic Guardian can be summoned");
    duel.respond({ type: 1, action: 0, index: i });
    finishChain();
    ok(
      names(0, L.HAND).includes("Celtic Guardian"),
      `Echo Glass copies the first real Level 4 monster (hand ${names(0, L.HAND)})`,
    );
  }
  // 2f091848f8 (correct): Spell Canceller stops Silent Doom for both players; without it Silent Doom revives the Normal Monster.
  {
    const body =
      add("Silent Doom", 0, "HAND", "FACEDOWN") +
      add("Blue-Eyes Shining Dragon", 0, "HAND", "FACEDOWN") +
      add("Lesser Dragon", 0, "GRAVE", "FACEUP") +
      add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 2);
    const idle = () =>
      runTo((m) => m.player === 0 && m.type === M.SELECT_IDLECMD, passAll);
    start(body + add("Spell Canceller", 0, "MZONE", "FACEUP_ATTACK", 3));
    let m = idle(),
      list = (k) => (m[k] || []).map((c) => duel.name(c.code));
    ok(
      !list("activates").includes("Silent Doom"),
      "under Spell Canceller Silent Doom cannot be activated",
    );
    ok(
      !list("special_summons").includes("Blue-Eyes Shining Dragon"),
      "Blue-Eyes Shining Dragon needs Blue-Eyes Ultimate Dragon",
    );
    start(body);
    m = idle();
    ok(
      list("activates").includes("Silent Doom"),
      "without Spell Canceller Silent Doom targets Lesser Dragon",
    );
  }
  // e7efea7565 Tag: Twin Eyes once per team, in the first Standby Phase of a member who has a Blue-Eyes/Red-Eyes. The first
  // duelist has none, the partner has Red-Eyes Black Dragon: it comes out in the partner's first turn (team turn 2 = duel turn 3).
  {
    const lua = passive({ artifacts: ["twin_eyes"] }),
      deckA = Array(20).fill(id("Kuriboh")),
      deckB = [...Array(19).fill(id("Kuriboh")), id("Red-Eyes Black Dragon")];
    duel.start(deckA, deckA, 8000, 8000, 5, 11, [], [], lua, 5, [
      [
        { main: deckA, extra: [] },
        { main: deckB, extra: [] },
      ],
      [{ main: deckA, extra: [] }],
    ]);
    const end = runTo((m) => duel.turn >= 4, passAll, 600);
    ok(
      end && duel.turn >= 4,
      `the Tag duel reached turn 4 (turn ${duel.turn})`,
    );
    ok(
      names(0, L.MZONE).includes("Red-Eyes Black Dragon"),
      `the partner's first Standby Phase summons Red-Eyes Black Dragon (${names(0, L.MZONE)})`,
    );
    // Both members have one: still only one for the team (user, 2026-12-08: once per team, not once per member).
    duel.start(deckB, deckA, 8000, 8000, 5, 11, [], [], lua, 5, [
      [
        { main: deckB, extra: [] },
        { main: [...deckB], extra: [] },
      ],
      [{ main: deckA, extra: [] }],
    ]);
    runTo((m) => duel.turn >= 4, passAll, 600);
    ok(
      duel.turn >= 4 &&
        names(0, L.MZONE).filter((n) => n === "Red-Eyes Black Dragon")
          .length === 1,
      `Tag, both members with Red-Eyes: one for the team (${names(0, L.MZONE)})`,
    );
    // Outside Tag it is still once per Duel.
    const solo = lua;
    duel.start([...deckB], deckA, 8000, 8000, 5, 11, [], [], solo, 5);
    runTo((m) => duel.turn >= 4, passAll, 600);
    ok(
      names(0, L.MZONE).filter((n) => n === "Red-Eyes Black Dragon").length ===
        1,
      "solo: one Red-Eyes Black Dragon",
    );
  }
  // 25312ae751 Dice Jar: the player's and the opponent's die land together, each captioned with its owner.
  {
    const mine = { kind: "dice", player: 0, results: [4] },
      theirs = { kind: "dice", player: 1, results: [6] };
    ok(
      tossPair(mine, [theirs]) === theirs &&
        tossPair(mine, [{ kind: "dice", player: 0, results: [2] }]) === null &&
        tossPair({ ...mine, relic: "dice_jar" }, [theirs]) === null,
      "only the other player's die right after is paired",
    );
    const both = diceOwners(mine, theirs);
    ok(
      JSON.stringify(both.results) === "[4,6]" &&
        JSON.stringify(both.owners) === '["You","Opponent"]',
      "the pair keeps the dice order with one owner per die",
    );
    ok(
      diceOwners({ kind: "coin", player: 0, results: [1] }).owners ===
        undefined && diceOwners(theirs).owners[0] === tossOwner(1),
      "a lone die is captioned, coins are unchanged",
    );
    globalThis.document = { getElementById: () => true };
    const html = toss3DMarkup("dice", both.results, {
      rolling: true,
      owners: both.owners,
    });
    ok(
      (html.match(/class="toss3d-owner">You</g) || []).length === 1 &&
        html.includes('class="toss3d-owner">Opponent<'),
      "each die shows its owner while rolling",
    );
    delete globalThis.document;
    const mobile = fs.readFileSync(root + "android/web/mobile.js", "utf8"),
      toss = fs.readFileSync(root + "android/web/toss-3d.js", "utf8");
    ok(
      /const pair=tossPair\(cue,next\);if\(pair\)merged\.add\(pair\);cue=diceOwners\(cue,pair\);/.test(
        mobile,
      ) && mobile.includes("owners:cue.owners"),
      "mobile.js plays the pair once with the owner captions",
    );
    ok(
      /\.toss3d-owner\{[^}]*color:#bcdff6/.test(toss),
      "the caption is pastel blue, not yellow",
    );
  }
} finally {
}
console.log(
  `PASS flags dec8: ${checks} checks (Fire Extinguisher, Echo Glass vs Tokens, Spell Canceller/Silent Doom, Tag Twin Eyes once per team, dice owners)`,
);
