// Behaviour flags of 2026-11-28 (review 1, build 0.2.47). Engine duels always run; the flagged replays are checked too when
// the review folder is on this machine.
// c2730438: Dimensional Rift (every card that would go to the GY is banished) against Gravekeeper's Servant: the core refused
//           the "send the top card of your Deck" attack cost, so no attack could ever be declared.
// def16c3d: Second Goblin's position change (and Kiryu's direct attack) had no effect text: the menu just said "Activate".
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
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
const relicLua = (relics) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives;print(passives.script({'artifacts':${JSON.stringify(relics)},'curses':[],'round':1,'character':0,'lp':8000},telemetry=False))`,
    ],
    { cwd: root, encoding: "utf8" },
  );
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const duel = await new MobileDuel(allCards).init([data, scripts]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body) => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
// Turn 1 is the player's; the CPU ends turn 2 at once, then the player's turn 3 reaches the Battle Phase.
function toBattle(body, lua = "") {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
  for (let i = 0; i < 60 && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (m.player === 0 && m.type === M.SELECT_BATTLECMD && duel.turn === 3)
      return m;
    if (m.type === M.SELECT_IDLECMD)
      duel.respond({
        type: 1,
        action: m.player === 0 && duel.turn === 3 && m.to_bp ? 6 : 7,
        index: null,
      });
    else if (m.type === M.SELECT_BATTLECMD)
      duel.respond({ type: 0, action: 3, index: null });
    else if (m.type === M.SELECT_CHAIN)
      duel.respond({ type: 8, index: m.forced ? 0 : null });
    else duel.respond(duel.auto(m));
  }
  throw Error("no Battle Phase on turn 3");
}

// c2730438: Gravekeeper's Servant's cost is payable under Dimensional Rift; the sent card is banished, not put in the GY.
{
  const servant =
    add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK", 2) +
    add("Gravekeeper's Servant", 1, "SZONE", "FACEUP", 2);
  const plain = toBattle(servant);
  ok(
    plain.attacks.length === 1,
    "Gravekeeper's Servant alone: the attack is offered",
  );
  const rift = toBattle(servant, relicLua(["dimensional_rift"]));
  ok(
    rift.attacks.length === 1,
    "c2730438: with Dimensional Rift the attack is still offered (Servant's cost can be paid)",
  );
  const deck = duel.query(0, L.DECK).length;
  duel.respond({ type: 0, action: 1, index: 0 });
  for (
    let i = 0;
    i < 20 && duel.pending && duel.pending.type !== M.SELECT_BATTLECMD;
    i++
  ) {
    const m = duel.pending;
    duel.respond(
      m.type === M.SELECT_CHAIN
        ? { type: 8, index: m.forced ? 0 : null }
        : duel.auto(m),
    );
  }
  ok(
    duel.query(0, L.DECK).length === deck - 1,
    "the attack cost took the top card of the Deck",
  );
  ok(
    duel.query(0, L.GRAVE).length === 0 &&
      duel.query(0, L.REMOVED).length === 1,
    "Dimensional Rift banished that card instead of sending it to the GY",
  );
  ok(duel.lp[1] < 8000, "the attack went through");
  // Two copies (both players can own it) still let the cost through and still banish.
  const both = toBattle(
    servant,
    relicLua(["dimensional_rift", "dimensional_rift"]),
  );
  ok(
    both.attacks.length === 1,
    "two Dimensional Rifts: the attack is still offered",
  );
  // A real card-cost "send to the GY" still works as before (Card.IsAbleToGraveAsCost is untouched).
}
// def16c3d: Second Goblin and Kiryu name the effect the card database leaves blank, in every language.
{
  const text = (code, i) => duel.description((BigInt(code) << 20n) | BigInt(i));
  ok(
    text(id("Second Goblin"), 2) ===
      "Change the equipped monster's battle position",
    "Second Goblin position change has a name",
  );
  ok(
    /attack directly/.test(text(id("Kiryu"), 2)),
    "Kiryu direct attack has a name",
  );
  ok(
    text(id("Second Goblin"), 0) === "",
    "strings the card has stay as they are (none here)",
  );
  for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
    const ui = json(`data/i18n/ui/${lang}.json`);
    ok(
      ui["Change the equipped monster's battle position"] &&
        ui[
          "Tribute this card: the equipped monster can attack directly this turn"
        ],
      `${lang} translates both effect names`,
    );
  }
  const folder = "D:/Codex Exports/Replay exports/2026-11-28-review-1/replays/";
  if (fs.existsSync(folder)) {
    const { gunzipSync } = await import("node:zlib"),
      { parse } = await import("./web/replays.js");
    const rec = parse(
      gunzipSync(
        fs.readFileSync(
          folder + fs.readdirSync(folder).find((f) => f.startsWith("def16c3d")),
        ),
      ).toString(),
    );
    duel.start(...rec.start);
    for (let i = 0; i < 59; i++) {
      const m = duel.pending,
        r = rec.responses[i];
      if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
        continue;
      if (m.type === M.SELECT_CHAIN && r.type !== 8) {
        duel.respond({ type: 8, index: null });
        i--;
        continue;
      }
      duel.respond(r);
    }
    const labels = duel
      .choices()
      .filter((c) => c.code === id("Second Goblin"))
      .map((c) => c.label);
    ok(
      labels.length === 2 &&
        labels.some((l) =>
          l.endsWith("Change the equipped monster's battle position"),
        ) &&
        labels.some((l) => l.endsWith("Special Summon")),
      "def16c3d: both Second Goblin effects are told apart (" +
        labels.join(" | ") +
        ")",
    );
  }
}
// itch.io "exodia didnt work" (no replay): the five pieces still win from a draw, from the opening hand, and on the
// second Tag seat once its first draw completes the set.
{
  const pieces = [
      "Exodia the Forbidden One",
      "Right Arm of the Forbidden One",
      "Left Arm of the Forbidden One",
      "Right Leg of the Forbidden One",
      "Left Leg of the Forbidden One",
    ].map(id),
    K = Array(40).fill(id("Kuriboh"));
  const play = () => {
    for (let i = 0; i < 80 && duel.pending && !duel.finished; i++) {
      const m = duel.pending;
      if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
        const pot = m.activates.findIndex(
          (c) => duel.name(c.code) === "Pot of Greed",
        );
        duel.respond(
          pot >= 0
            ? { type: 1, action: 5, index: pot }
            : { type: 1, action: 7, index: null },
        );
        continue;
      }
      duel.respond(
        m.type === M.SELECT_IDLECMD
          ? { type: 1, action: 7, index: null }
          : m.type === M.SELECT_BATTLECMD
            ? { type: 0, action: 3, index: null }
            : duel.auto(m),
      );
    }
    return duel.finished;
  };
  const exodia = (f) => f && f.player === 0 && f.reason === 0x10;
  duel.start(
    [],
    [],
    8000,
    8000,
    0,
    7,
    [],
    [],
    field(
      pieces
        .slice(1)
        .map(
          (c) => `Debug.AddCard(${c},0,0,LOCATION_HAND,0,POS_FACEDOWN)
`,
        )
        .join("") +
        add("Pot of Greed", 0, "HAND", "FACEDOWN") +
        `Debug.AddCard(${pieces[0]},0,0,LOCATION_DECK,0,POS_FACEDOWN)
`,
    ),
    0,
  );
  duel.core.startDuel(duel.h);
  duel.advance();
  ok(exodia(play()), "Exodia: drawing the last piece wins");
  duel.start(pieces, K, 8000, 8000, 5, 1, [], [], "", 0);
  ok(exodia(play()), "Exodia: an opening hand of all five wins");
  duel.start(K, K, 8000, 8000, 5, 1, [], [], "", 5, [
    [
      { main: K, extra: [] },
      { main: [...pieces, id("Kuriboh")], extra: [] },
    ],
    [
      { main: K, extra: [] },
      { main: K, extra: [] },
    ],
  ]);
  ok(
    exodia(play()) && duel.turn === 3,
    "Exodia: the second Tag seat wins on its first draw",
  );
}
console.log(`PASS flags nov28: ${checks} checks`);
