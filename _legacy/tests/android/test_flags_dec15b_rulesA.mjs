// flag review Dec 15 (rulesA): rules flags of the Dec 15 export (flags-20261215). Each block names its flag id.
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

// 42ea83ed: the CPU's "revive a body to Tribute" line opened with Premature Burial while a face-up Necrovalley stood: the
// Special Summon is negated, so it only paid 800 LP and lost the card. With Necrovalley up it plays something else.
for (const necrovalley of [true, false]) {
  start(
    add("Premature Burial", 1, "HAND", "FACEDOWN", 0) +
      add("Blue-Eyes White Dragon", 1, "HAND", "FACEDOWN", 1) +
      add("Sangan", 1, "GRAVE", "FACEUP", 0) +
      add("Kuriboh", 1, "MZONE", "FACEUP_ATTACK", 0) +
      add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK", 0) +
      (necrovalley ? add("Necrovalley", 0, "FZONE", "FACEUP", 0) : ""),
  );
  idle();
  duel.respond({ type: 1, action: 7, index: null });
  const m = runTo(
    (m) => m.player === 1 && m.type === M.SELECT_IDLECMD,
    passAll,
  );
  ok(m, "the CPU gets a Main Phase");
  const a = duel.auto(m),
    chosen = a.action === 5 ? duel.name(m.activates[a.index].code) : "";
  ok(
    necrovalley ? chosen !== "Premature Burial" : chosen === "Premature Burial",
    "flag 42ea83ed: Premature Burial " +
      (necrovalley
        ? "is not opened under Necrovalley"
        : "still opens the Tribute line without it") +
      " (chose " +
      (chosen || JSON.stringify(a)) +
      ")",
  );
}
// a599e11b (build 0.2.54, replay without its randomized cards, so not reproducible): a randomized Normal Spell with the Creature Swap
// block swaps one monster of each side on the current engine. Kept as a guard.
{
  const built = JSON.parse(
    py(`import randomizer as R
base=None
for seed in range(400):
    for c in R.make_cards(seed,[('spell','Normal')]*6):
        if c.get('slot')=='s_normal':base=c;break
    if base:break
card=json.loads(json.dumps(base));card['id']=R.FIRST_ID+990002
card['effects']=[{'kind':'activated','conds':[],'costs':[],'acts':[{'k':'creature_swap'}],'limits':[],'others':[]}]
card['desc']=R._deal_text(card);card['strings']=R._strings(card)
print(json.dumps(R.as_game_card(card),ensure_ascii=False))`),
  );
  scripts["randomizer.lua"] = fs.readFileSync(
    root + "data/randomizer/randomizer.lua",
    "utf8",
  );
  data[built.card.id] = built.card.data;
  scripts[`c${built.card.id}.lua`] = built.script;
  const swapDuel = await new MobileDuel([...allCards, built.card]).init([
    data,
    scripts,
  ]);
  const cid = built.card.id;
  swapDuel.start(
    [],
    [],
    8000,
    8000,
    0,
    7,
    [],
    [],
    field(
      `Debug.AddCard(${cid},0,0,LOCATION_HAND,0,POS_FACEDOWN)\n` +
        add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK", 0) +
        add("Kuriboh", 1, "MZONE", "FACEUP_ATTACK", 0),
    ),
    0,
  );
  swapDuel.core.startDuel(swapDuel.h);
  swapDuel.advance();
  const main = () => {
    for (let i = 0; i < 40 && swapDuel.pending; i++) {
      const m = swapDuel.pending;
      if (m.player === 0 && m.type === M.SELECT_IDLECMD) return m;
      swapDuel.respond(
        m.type === M.SELECT_CHAIN && m.player === 0
          ? { type: 8, index: null }
          : swapDuel.auto(m),
      );
    }
    return null;
  };
  const m = main();
  ok(
    m && m.activates.some((c) => c.code === cid),
    "a599e11b: the randomized Creature Swap is offered",
  );
  swapDuel.respond({
    type: 1,
    action: 5,
    index: m.activates.findIndex((c) => c.code === cid),
  });
  main();
  const mine = swapDuel
      .query(0, L.MZONE)
      .filter(Boolean)
      .map((c) => swapDuel.name(c.code)),
    theirs = swapDuel
      .query(1, L.MZONE)
      .filter(Boolean)
      .map((c) => swapDuel.name(c.code));
  ok(
    mine.join() === "Kuriboh" && theirs.join() === "Battle Ox",
    "a599e11b: control switched (" + mine + " / " + theirs + ")",
  );
}
console.log("PASS test_flags_dec15b_rulesA: " + checks + " checks");
