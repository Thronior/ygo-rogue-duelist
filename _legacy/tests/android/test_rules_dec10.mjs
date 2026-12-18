// flag Dec 10 / Discord Dec 10: rules items of the Dec 10 review (export flags-20261210 and the Discord export 20261210T123519).
// 05051e8a  Stars Aligned "didn't let me Special Summon from my GY": it Special Summons from the hand, in the End Phase. The hand
//           held no Level 4 monster at the End Phase of turn 5 and Anthrosaurus (Level 3) was on the field by turn 7. Not a bug.
// 70f00605  Field of Attraction stopped searching after Restless Stone: the shadow relic Mulligan's Offer ("You cannot add cards
//           from your Deck to your hand except by drawing them") blocks it. Not a bug; Restless Stone has no part in it.
// 783c080d  Enemy at 0 LP got 1000 LP back: Phoenix Feather given to the CPU by Relic Mirror. The core goes on to Main Phase 2.
// 798d3075  The Unfriendly Amazon: you choose whether to Tribute (official ruling, the card's own string). Fixed (c65475294.lua).
// 817045ed  Chaos Emperor Dragon in Free Duels: the CPU's face-up Kycoo the Ghost Destroyer stopped the banish; offered after.
// 87b3b61b  Raise Body Heat's +300 ATK/DEF ends with it; the +300 ATK left is the CPU's Scales and Claws relic. Not a bug.
// 994b8cbc  Saturn healed the CPU: the Effect Reverser curse. The two Heavenly Courts (Relic Mirror) then fed each other forever;
//           fixed in relics_dec9.py (label 937203).
// da2ac602  Pack of Tyrants after Fairy Box: the relic asked and Oxygeddon was chosen over Mad Sword Beast. Not a bug.
// R.Pfunden Reward reroll with Blood Toll: the button showed and checked 15 coins; now 150 LP (reward-slots.js).
// Heartless Ominous Clock in Draft: counts the room's earlier duels (collector-rules.js draftClockTurns, draft_relics.py).
// Rel       Court Audience: Jack's Knight without Tributing before the turn's own Normal Summon too, once per turn.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { MobileDuel, M, L } from "./web/duel.js";
import { parse } from "./web/replays.js";
import { draftClockTurns } from "./web/collector-rules.js";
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
const choose = (re) => {
  const ch = duel.choices(duel.pending),
    k = ch.findIndex((c) => re.test(c.label));
  assert(k >= 0, `no choice ${re} in ${ch.map((c) => c.label)}`);
  duel.respond(ch[k].response);
};
const yesno = (m) => m.type === M.SELECT_YESNO;

// 70f00605: Field of Attraction searches with Restless Stone too; Mulligan's Offer stops every search.
for (const [relics, searched] of [
  [["field_of_attraction", "restless_stone"], true],
  [["field_of_attraction", "restless_stone", "cursed_mulligans_offer"], false],
]) {
  start(
    add("Beta The Magnet Warrior", 0, "HAND", "FACEDOWN") +
      add("Gamma the Magnet Warrior", 0, "DECK", "FACEDOWN"),
    passive({ artifacts: relics }),
  );
  // Mulligan's Offer asks at the first Standby Phase: keep the hand.
  runTo(
    (m) => m.player === 0 && m.type === M.SELECT_IDLECMD,
    (m) =>
      m.type === M.SELECT_CHAIN
        ? { type: 8, index: null }
        : m.player === 0 && m.type === M.SELECT_CARD && m.min === 0
          ? { type: 5, indicies: [] }
          : duel.auto(m),
  );
  choose(/^Summon · Beta The Magnet Warrior$/);
  idle();
  ok(
    names(0, L.HAND).includes("Gamma the Magnet Warrior") === searched,
    `${relics.join("+")}: Gamma ${searched ? "added" : "stays in the Deck"}`,
  );
}

// 798d3075: The Unfriendly Amazon asks; Yes Tributes the other monster, No destroys the Amazon; alone it is destroyed.
for (const tribute of [true, false]) {
  start(
    add("The Unfriendly Amazon", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK", 1),
  );
  const m = runTo(
    (m) => m.player === 0 && (yesno(m) || m.type === M.SELECT_IDLECMD),
    passAll,
  );
  ok(m && yesno(m), "Standby Phase: the Amazon asks whether to Tribute");
  duel.respond({ type: duel.choices(m)[0].response.type, yes: tribute });
  idle();
  const mine = names(0, L.MZONE);
  ok(
    tribute
      ? mine.join() === "The Unfriendly Amazon"
      : mine.join() === "Battle Ox",
    `answered ${tribute ? "Yes" : "No"}: field ${mine}`,
  );
}
start(add("The Unfriendly Amazon", 0, "MZONE", "FACEUP_ATTACK", 0));
ok(
  runTo(
    (m) => m.player === 0 && (yesno(m) || m.type === M.SELECT_IDLECMD),
    passAll,
  )?.type === M.SELECT_IDLECMD && !names(0, L.MZONE).length,
  "nothing to Tribute: the Amazon is destroyed without a question",
);
// The CPU keeps its Amazon when it can (it Tributes, as before).
start(
  add("The Unfriendly Amazon", 1, "MZONE", "FACEUP_ATTACK", 0) +
    add("Battle Ox", 1, "MZONE", "FACEUP_ATTACK", 1),
);
idle();
duel.respond({ type: 1, action: 7, index: null });
runTo(
  (m) =>
    (m.player === 0 && m.type === M.SELECT_IDLECMD) ||
    (m.player === 1 && m.type === M.SELECT_IDLECMD),
  passAll,
);
ok(
  names(1, L.MZONE).join() === "The Unfriendly Amazon",
  "CPU: Tributes Battle Ox and keeps the Amazon",
);

// Rel (Discord): Court Audience. Jack's Knight without Tributing before the Normal Summon, using the extra Summon; the
// Normal Summon is still there for Battle Ox. Once per turn: the second Jack's Knight needs a Tribute.
{
  const lua = passive({ artifacts: ["court_audience"] });
  start(
    add("Jack's Knight", 0, "HAND", "FACEDOWN") +
      add("Jack's Knight", 0, "HAND", "FACEDOWN") +
      add("Battle Ox", 0, "HAND", "FACEDOWN"),
    lua,
  );
  idle();
  ok(
    duel
      .choices(duel.pending)
      .some((c) => c.label === "Summon · Jack's Knight"),
    "Jack's Knight is offered before the Normal Summon",
  );
  choose(/^Summon · Jack's Knight$/);
  const pick = runTo(
    (m) => m.type === M.SELECT_OPTION || m.type === M.SELECT_IDLECMD,
    duel.auto.bind(duel),
  );
  ok(
    pick?.type === M.SELECT_OPTION &&
      /additional Normal Summon/.test(duel.choices(pick)[1].label),
    'the core asks which Summon to use; the relic\'s reads "Use your additional Normal Summon?"',
  );
  duel.respond(duel.choices(pick)[1].response);
  idle();
  ok(
    names(0, L.MZONE).join() === "Jack's Knight",
    "Summoned without Tributing",
  );
  ok(
    duel.choices(duel.pending).some((c) => c.label === "Summon · Battle Ox"),
    "the turn's own Normal Summon is left",
  );
  choose(/^Summon · Battle Ox$/);
  idle();
  ok(
    !duel
      .choices(duel.pending)
      .some((c) => /^Summon · Jack's Knight/.test(c.label)),
    "no second Jack's Knight this turn (both Summons spent)",
  );
  // After the Normal Summon (the old way) it still works.
  start(
    add("Jack's Knight", 0, "HAND", "FACEDOWN") +
      add("Battle Ox", 0, "HAND", "FACEDOWN"),
    lua,
  );
  idle();
  choose(/^Summon · Battle Ox$/);
  idle();
  choose(/^Summon · Jack's Knight$/);
  const second = runTo(
    (m) => m.type === M.SELECT_OPTION || m.type === M.SELECT_IDLECMD,
    duel.auto.bind(duel),
  );
  duel.respond(
    duel.choices(second).find((c) => /without Tribute/.test(c.label)).response,
  );
  idle();
  ok(
    names(0, L.MZONE).sort().join() === "Battle Ox,Jack's Knight",
    "after the Normal Summon: Jack's Knight without Tributing",
  );
}

// 994b8cbc: Effect Reverser with a Heavenly Court on each side (Relic Mirror). One bounce each, no endless loop.
{
  const lua = passive({
    artifacts: ["heavenly_court"],
    curses: ["effect_reverser", "relic_mirror"],
    mirrored_relics: ["heavenly_court"],
  });
  ok(
    (lua.match(/e:SetLabel\(937203\)/g) || []).length === 2,
    "both Courts carry the guard label",
  );
  // Ookazi's 800 damage stands in for Saturn's.
  start(add("Ookazi", 0, "HAND", "FACEDOWN"), lua);
  idle();
  const log = [];
  const old = console.log,
    err = console.error;
  console.log = console.error = (...a) => log.push(a.join(" "));
  try {
    choose(/^Activate · Ookazi/);
    idle();
  } finally {
    console.log = old;
    console.error = err;
  }
  ok(
    !log.some((l) => /recursive|should be/.test(l)),
    `no core recursion or Lua error: ${log.filter((l) => /OCG/.test(l)).slice(0, 2)}`,
  );
  ok(
    duel.lp[1] === 8800 && duel.lp[0] === 8800,
    `the reversed 800 heals the CPU, its Court heals you once: LP ${duel.lp}`,
  );
}

// R.Pfunden (Discord): rerolls with Blood Toll. The backend charges 150 LP and never coins; the button says so.
{
  const out = JSON.parse(
    py(`import reward_slots
def run(lp,gold,toll=True,tag=False):
 return {'artifacts':['cursed_blood_toll'] if toll else [],'lp':lp,'gold':gold,'stage':'shop','duel':{'id':3},'history_mode':'tag' if tag else None,
  'reward_slots':{'pending':True,'duel':3,'indices':[0],'source':[46986414]},'pool':[89631139],'last_reward_cards':[89631139]}
r=run(1000,5);reward_slots.reroll(r,0)
short=run(150,999)
try:reward_slots.reroll(short,0);error=''
except ValueError as e:error=str(e)
t=run(1000,20,tag=True);reward_slots.reroll(t,0)
print(json.dumps({'lp':r['lp'],'gold':r['gold'],'error':error,'shortGold':short['gold'],'tag':[t['lp'],t['gold']]}))`),
  );
  ok(
    out.lp === 850 && out.gold === 5,
    `Blood Toll reroll: 150 LP, no coins (${out.lp} LP, ${out.gold} coins)`,
  );
  ok(
    /150 LP/.test(out.error) && out.shortGold === 999,
    "150 LP or less: refused, coins untouched",
  );
  ok(out.tag[0] === 1000 && out.tag[1] === 5, "Tag runs pay coins");
  const noop = () => {};
  globalThis.document ??= {
    addEventListener: noop,
    removeEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => [],
    documentElement: {
      style: { setProperty: noop },
      classList: { add: noop, remove: noop, toggle: noop },
    },
    createElement: () => ({ style: {}, classList: { add: noop } }),
    body: { append: noop },
  };
  globalThis.window ??= globalThis;
  globalThis.addEventListener ??= noop;
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener: noop });
  const { canReroll, rerollPrice } = await import("./web/reward-slots.js");
  const toll = (lp, gold, extra = {}) => ({
    artifacts: ["cursed_blood_toll"],
    lp,
    gold,
    ...extra,
  });
  ok(
    /150 LP/.test(rerollPrice(toll(900, 0))) &&
      !/coins/.test(rerollPrice(toll(900, 0))),
    "the button shows 150 LP",
  );
  ok(
    /<b>15<\/b>/.test(rerollPrice({ artifacts: [], lp: 900, gold: 0 })),
    "without Blood Toll: 15 coins",
  );
  ok(
    canReroll(toll(151, 0)) && !canReroll(toll(150, 999)),
    "enabled by LP, not by coins",
  );
  ok(
    !canReroll({ artifacts: [], lp: 8000, gold: 14 }) &&
      canReroll({ artifacts: [], lp: 1, gold: 15 }),
    "coins without Blood Toll",
  );
  ok(!canReroll(toll(8000, 14, { history_mode: "tag" })), "Tag runs: coins");
}

// Heartless (Discord): Ominous Clock across a Draft's duels.
{
  const games = [{ turns: 7 }, { turns: 12 }, { turns: 9 }];
  ok(
    draftClockTurns(
      { relics: [["cursed_ominous_clock"], []], starters: [null, null], games },
      [0],
    ) === 21,
    "drafted after duel 1: duels 2 and 3 count (21 turns)",
  );
  ok(
    draftClockTurns(
      {
        relics: [["cursed_ominous_clock", "x"], []],
        starters: ["cursed_ominous_clock", null],
        games,
      },
      [0],
    ) === 28,
    "a starter relic: every duel counts",
  );
  ok(
    draftClockTurns(
      {
        relics: [["a", "b", "cursed_ominous_clock"], []],
        starters: [null, null],
        games,
      },
      [0],
    ) === 0,
    "drafted after duel 3: nothing yet",
  );
  ok(
    draftClockTurns(
      { relics: [["a"], []], starters: [null, null], games },
      [0],
    ) === 0,
    "no clock: 0",
  );
  ok(
    draftClockTurns(
      {
        size: 4,
        relics: [["a"], ["a"], ["cursed_ominous_clock"], ["b"]],
        starters: [],
        games,
      },
      [0, 2],
    ) === 21,
    "2v2: the partner who drafted it counts",
  );
  const lua = JSON.parse(
    py(`import draft_relics
deck={'main':[46986414]*40,'extra':[]}
v=dict(relics=[['cursed_ominous_clock'],[]],characters=[0,0],decks=[deck,deck],seed=5,clock=[21,0])
w=dict(v,clock=None)
print(json.dumps([draft_relics.duel_setup(v)['passives'],draft_relics.duel_setup(w)['passives']]))`),
  );
  ok(
    lua[0].includes("(21+Duel.GetTurnCount())"),
    "the Draft duel starts the clock at 21 turns",
  );
  ok(
    lua[1].includes("(0+Duel.GetTurnCount())"),
    "an older client without the count starts at 0",
  );
}

// Replays (when the review folder is present).
const folder = "D:/Codex Exports/Replays/flags-20261210/replays/";
if (fs.existsSync(folder)) {
  const load = (prefix) =>
    parse(
      gunzipSync(
        fs.readFileSync(
          folder + fs.readdirSync(folder).find((f) => f.startsWith(prefix)),
        ),
      ).toString(),
    );
  const play = (rec, stop) => {
    duel.start(...rec.start);
    for (let i = 0; i < rec.responses.length; i++) {
      const m = duel.pending,
        r = rec.responses[i];
      assert(m, `no prompt at ${i}`);
      if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
        continue;
      if (m.type === M.SELECT_CHAIN && r.type !== 8) {
        duel.respond({ type: 8, index: null });
        i--;
        continue;
      }
      if (i === stop) return m;
      duel.respond(r);
    }
    return duel.pending;
  };
  const level = (c) =>
    duel.query(0, L.HAND).filter((x) => x?.level === c).length;
  // 05051e8a: the End Phase of turn 5 (step 54) had no Level 4 monster in hand; by turn 7 Anthrosaurus (Level 3) is out.
  play(load("05051e8a"), 54);
  ok(
    level(4) === 0,
    "05051e8a: no Level 4 monster in hand at the End Phase of turn 5",
  );
  play(load("05051e8a"), 70);
  ok(
    duel
      .query(0, L.MZONE)
      .some((c) => c && duel.name(c.code) === "Anthrosaurus" && c.level === 3),
    '05051e8a: Anthrosaurus (Level 3) breaks "same Level" on turn 7',
  );
  // 783c080d: Phoenix Feather (Relic Mirror) saves the CPU; the duel goes on to the player's Main Phase 2.
  {
    const m = play(load("783c080d"), Infinity);
    ok(
      duel.lp[1] === 1000 &&
        !duel.finished &&
        m?.player === 0 &&
        m.type === M.SELECT_IDLECMD,
      "783c080d: CPU at 1000 LP, your Main Phase 2 is open",
    );
  }
  // 817045ed: not offered while the CPU's Kycoo was face-up (step 87), offered once it left (steps 98, 110).
  {
    const ced = (m) =>
      (m.special_summons || []).some(
        (c) => duel.name(c.code) === "Chaos Emperor Dragon - Envoy of the End",
      );
    const rec = load("817045ed");
    let m = play(rec, 87);
    ok(
      !ced(m) && names(1, L.MZONE).includes("Kycoo the Ghost Destroyer"),
      "817045ed: the CPU's Kycoo stops the banish",
    );
    m = play(rec, 110);
    ok(ced(m), "817045ed: offered at the flagged prompt");
  }
  // 87b3b61b: Raise Body Heat gone; King Rex 1900/1200 and Uraby 1800 are Scales and Claws's +300 ATK on every Dinosaur.
  {
    play(load("87b3b61b"), Infinity);
    const z = duel.query(1, L.MZONE).filter(Boolean),
      rex = z.find((c) => duel.name(c.code) === "Two-Headed King Rex"),
      uraby = z.find((c) => duel.name(c.code) === "Uraby");
    ok(
      rex.attack === 1900 && rex.defense === 1200 && uraby.attack === 1800,
      "87b3b61b: only the relic's +300 ATK is left (no DEF bonus)",
    );
  }
  // da2ac602: after Giant Rex destroyed Gemini Elf the relic asked (Mad Sword Beast offered); Oxygeddon was picked.
  {
    const rec = load("da2ac602");
    let m = play(rec, 33);
    ok(
      m.player === 0 && m.type === M.SELECT_YESNO,
      "da2ac602: Pack of Tyrants asks",
    );
    m = play(rec, 34);
    ok(
      m.selects.map((c) => duel.name(c.code)).join() ===
        "Mad Sword Beast,Oxygeddon" && rec.responses[34].indicies[0] === 1,
      "da2ac602: Mad Sword Beast offered, Oxygeddon chosen",
    );
  }
} else console.log("SKIP replay checks: flags-20261210 folder not present");
try {
  duel.destroy();
} catch {}
console.log(`PASS rules dec10: ${checks} checks`);
