// Discord, 2026-12-10: "Acquiring banner of the vanguard no longer lets me summon jack's knight w/o tributing. Previously I
// could with court audience relic." User: "Make it so that even with the fused relic you can still summon jack's knight
// without tribute". In 0.2.56 Court Audience's no-Tribute Jack's Knight needed the turn's Normal Summon spent first, so
// with a monster on the field and the Normal Summon unused it only offered the Tribute Summon; Vanguard Call players spent
// the Normal Summon first, the Banner changes that habit. Since e4958e0c it works before or after the Normal Summon, once per
// turn. This holds it with Banner of the Vanguard (fused from Blade + Vanguard Call), in solo runs and in Free Duels/Draft.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  MobileDuel,
  M,
  L,
} from "file:///D:/big%20boy%20games/Shadow%20Run%20Desktop/android/web/duel.js";
import { parse } from "file:///D:/big%20boy%20games/Shadow%20Run%20Desktop/android/web/replays.js";
import { draftClockTurns } from "file:///D:/big%20boy%20games/Shadow%20Run%20Desktop/android/web/collector-rules.js";
const root = fileURLToPath(
    new URL("file:///D:/big%20boy%20games/Shadow%20Run%20Desktop/"),
  ),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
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
      artifacts: [],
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
const idle = () =>
  runTo((m) => m.player === 0 && m.type === M.SELECT_IDLECMD, passAll);
const choose = (re) => {
  const ch = duel.choices(duel.pending),
    k = ch.findIndex((c) => re.test(c.label));
  assert(k >= 0, `no choice ${re} in ${ch.map((c) => c.label)}`);
  duel.respond(ch[k].response);
};

const sand = (rel) =>
  py(
    `import sandbox;v=json.loads(sys.argv[1]);print(sandbox.duel_setup(v)['passives'])`,
    JSON.stringify({
      relics: [rel, []],
      characters: [0, 1],
      decks: [
        { main: [], extra: [] },
        { main: [], extra: [] },
      ],
      seed: 5,
      first: 0,
    }),
  );
const decline = (m) =>
  m.type === M.SELECT_CARD && m.player === 0
    ? { type: duel.auto(m).type, indicies: null }
    : m.type === M.SELECT_CHAIN
      ? { type: 8, index: null }
      : duel.auto(m);
const noTribute = (m) => {
  if (m.type === M.SELECT_OPTION) {
    const k = m.options.findIndex((o) =>
      /without Tribute/i.test(duel.description(o)),
    );
    if (k >= 0) return { type: duel.auto(m).type, index: k };
  }
  return decline(m);
};
for (const [how, lua] of [
  [
    "solo",
    passive({ artifacts: ["court_audience", "banner_of_the_vanguard"] }),
  ],
  [
    "solo, Banner first",
    passive({ artifacts: ["banner_of_the_vanguard", "court_audience"] }),
  ],
  ["Free Duel", sand(["court_audience", "banner_of_the_vanguard"])],
]) {
  // A monster on the field, the Normal Summon unused: Jack's Knight without Tributing, the monster stays.
  start(
    add("Jack's Knight", 0, "HAND", "FACEDOWN") +
      add("Celtic Guardian", 0, "MZONE", "FACEUP_ATTACK"),
    lua,
  );
  idle();
  choose(/^Summon · Jack's Knight$/);
  let asked = false;
  runTo(
    (m) => m.player === 0 && m.type === M.SELECT_IDLECMD,
    (m) => {
      if (
        m.type === M.SELECT_OPTION &&
        m.options.some((o) => /without Tribute/i.test(duel.description(o)))
      )
        asked = true;
      return noTribute(m);
    },
  );
  ok(
    asked,
    `${how}: the no-Tribute way is offered with a monster on the field`,
  );
  ok(
    names(0, L.MZONE).sort().join() === "Celtic Guardian,Jack's Knight" &&
      !names(0, L.GRAVE).length,
    `${how}: Jack's Knight without Tributing, Celtic Guardian stays`,
  );
  // A Warrior Normal Summoned first (the Banner's trigger declined), then Jack's Knight on an empty-handed board.
  start(
    add("Jack's Knight", 0, "HAND", "FACEDOWN") +
      add("Queen's Knight", 0, "HAND", "FACEDOWN"),
    lua,
  );
  idle();
  choose(/^Summon · Queen's Knight$/);
  runTo((m) => m.player === 0 && m.type === M.SELECT_IDLECMD, decline);
  choose(/^Summon · Jack's Knight$/);
  runTo((m) => m.player === 0 && m.type === M.SELECT_IDLECMD, noTribute);
  ok(
    names(0, L.MZONE).sort().join() === "Jack's Knight,Queen's Knight",
    `${how}: after the Normal Summon, Jack's Knight without Tributing`,
  );
}
console.log(`court audience + banner: ${checks} checks passed`);
