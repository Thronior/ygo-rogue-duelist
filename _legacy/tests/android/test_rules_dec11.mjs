// flag Dec 11 / Discord Dec 11: rules items of the Dec 11 review (export flags-20261211 and the Discord export 20261211T130115).
// 3f18c26d  Kaibaman offered no Blue-Eyes: the duel's curse No Specials Allowed ("Neither player can Special Summon monsters").
// 3fc7d2f1  "Reinvest chain blew up my monster": the CPU's Shadow Spell (-700 ATK) left Zolga at 1000 ATK, it attacked Revival
//           Jam (1500 ATK) and was destroyed by battle (500 damage). Not a bug.
// 5e2ca312  Appropriate never asked on Chain sometimes: a Continuous Trap only legal right after the opponent draws outside the
//           Draw Phase fell through every Sometimes rule. Fixed (duel-presentation.js sometimesExceptions).
// 86f36c55  Skull Dice: The Agent of Creation - Venus kept its ATK because of the relic Blessing of Mars (Agents unaffected by
//           Spells/Traps other than The Sanctuary in the Sky while it is face-up). Not a bug.
// 8cef6e40  Dragon Blood Fusion: offered as "Special summon · Blue-Eyes Ultimate Dragon" in Main Phase 1; the player entered
//           the Battle Phase. It works when taken.
// b93ca851  Feral Instinct and Little-Winguard: Little-Winguard is a Warrior, the relic covers Beast, Beast-Warrior and Winged
//           Beast. Not a bug.
// d458481c  Waning Star lowers 1 *random* Level 2+ monster in hand (it picked Little-Winguard, not Catapult Turtle). Not a bug.
// dac118c6  Sand Moth: attacked while face-down it is flipped face-up before damage calculation, so it was destroyed face-up
//           (official script: IsPreviousPosition(POS_FACEDOWN_DEFENSE)). The Reversed Might curse made its DEF 1200.
// 978f15f7  Boss at 1000 LP for 50 turns: Challenge LVL 2 Fireproof Vest (opponent takes no effect damage) + the shadow relic
//           Scorching Strikes (battle damage becomes effect damage). Needs the user's call; nothing loops.
// dfa2b3a2  (0.2.48) Ritual Summon of Relinquished impossible: No Specials Allowed again. Not a bug.
// firehills Theinen the Great Sphinx is offered when Raigeki destroys Andro Sphinx and Sphinx Teleia (hand or Deck, with the
//           Sphinx relics, on Chain sometimes).
// TheLarvi  Castle of Dark Illusions: its 4 Standby boosts work; Zombies that arrive after the flip get nothing (official ruling).
// cynoid    Court Audience + Banner of the Vanguard: after the Banner's Special Summon, Jack's Knight still goes without Tributing.
// Esciv     Machine King's Coating: the End Phase Clone Token is summoned with the chosen Machine's original ATK/DEF.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { MobileDuel, M, L } from "./web/duel.js";
import { parse } from "./web/replays.js";
import { chainWindowAllowed } from "./web/duel-presentation.js";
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
  byId = new Map(allCards.map((c) => [c.id, c])),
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
const runTo = (until, answer, limit = 400) => {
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
const idle = (answer = passAll) =>
  runTo((m) => m.player === 0 && m.type === M.SELECT_IDLECMD, answer);
const labels = () => duel.choices(duel.pending).map((c) => c.label);
const choose = (re) => {
  const ch = duel.choices(duel.pending),
    k = ch.findIndex((c) => re.test(c.label));
  assert(k >= 0, `no choice ${re} in ${ch.map((c) => c.label)}`);
  duel.respond(ch[k].response);
};
const context = (m) => ({
  turnPlayer: duel.player,
  phase: duel.phase,
  attackers: duel
    .query(1 - m.player, L.MZONE)
    .filter((c) => c && c.position & 1).length,
  card: (code) => byId.get(Number(code)),
  script: (code) => scripts[`c${code}.lua`],
});
const offers = (m, name) =>
  m?.type === M.SELECT_CHAIN &&
  m.selects.some((c) => duel.name(c.code) === name);

// 5e2ca312: Appropriate asks on Chain sometimes right after the opponent draws outside the Draw Phase, then draws 2 for every
// later draw of theirs. Card Destruction makes the CPU draw in your Main Phase.
{
  start(
    add("Appropriate", 0, "SZONE", "FACEDOWN", 1) +
      add("Card Destruction", 0, "HAND", "FACEDOWN") +
      add("Kuriboh", 1, "HAND", "FACEDOWN") +
      add("Kuriboh", 1, "HAND", "FACEDOWN"),
  );
  idle();
  choose(/^Activate · Card Destruction/);
  const m = runTo(
    (m) =>
      m.player === 0 &&
      (offers(m, "Appropriate") || m.type === M.SELECT_IDLECMD),
    passAll,
  );
  ok(
    offers(m, "Appropriate"),
    "the core offers Appropriate after the CPU draws in your Main Phase",
  );
  ok(
    chainWindowAllowed(m, "sometimes", duel.activeChain || [], context(m)),
    "Chain sometimes asks for Appropriate (it used to pass it silently)",
  );
  ok(
    chainWindowAllowed(m, "always") && !chainWindowAllowed(m, "never"),
    "Chain always asks, No chain does not",
  );
  const hand = duel.query(0, L.HAND).filter(Boolean).length;
  duel.respond({
    type: 8,
    index: m.selects.findIndex((c) => duel.name(c.code) === "Appropriate"),
  });
  idle();
  ok(names(0, L.SZONE).includes("Appropriate"), "Appropriate is face-up");
  ok(
    duel.query(0, L.HAND).filter(Boolean).length === hand,
    "activating it draws nothing by itself",
  );
  // Only its own window: with nothing drawn it is not listed, so Sometimes never asks in empty windows.
  const set = duel
    .choices(duel.pending)
    .filter((c) => /Appropriate/.test(c.label));
  ok(!set.length, "not offered again in your Main Phase without a draw");
}
// The rule keys on the card: any other Continuous Trap keeps the old Sometimes policy.
{
  const sel = (name) => ({
    type: M.SELECT_CHAIN,
    player: 0,
    forced: false,
    spe_count: 1,
    hint_timing: 0,
    hint_timing_other: 0,
    selects: [{ code: id(name), location: L.SZONE }],
  });
  ok(
    chainWindowAllowed(sel("Appropriate"), "sometimes", [], {
      turnPlayer: 0,
      phase: 4,
      card: (code) => byId.get(code),
    }),
    "Appropriate: asked",
  );
  ok(
    !chainWindowAllowed(sel("Mirror Wall"), "sometimes", [], {
      turnPlayer: 0,
      phase: 4,
      card: (code) => byId.get(code),
    }),
    "Mirror Wall in an empty window: still passed",
  );
}

// firehills (Discord): Raigeki destroys Andro Sphinx and Sphinx Teleia together; Theinen asks from the hand or the Deck, on
// Chain sometimes too, with and without the Sphinx relics.
for (const [where, relics] of [
  ["HAND", []],
  ["DECK", []],
  ["DECK", ["chimera_sphinx", "shadow_of_anubis", "bond_of_egypt"]],
]) {
  start(
    add("Andro Sphinx", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Sphinx Teleia", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Theinen the Great Sphinx", 0, where, "FACEDOWN") +
      add("Raigeki", 1, "HAND", "FACEDOWN"),
    relics.length ? passive({ artifacts: relics }) : "",
  );
  idle();
  duel.respond({ type: 1, action: 7, index: null });
  const m = runTo(
    (m) =>
      m.player === 0 &&
      (offers(m, "Theinen the Great Sphinx") || m.type === M.SELECT_IDLECMD),
    (m) =>
      m.player === 0 && m.type === M.SELECT_PLACE
        ? duel.auto(m)
        : m.type === M.SELECT_CHAIN && !m.forced
          ? { type: 8, index: null }
          : duel.auto(m),
  );
  ok(
    offers(m, "Theinen the Great Sphinx") &&
      chainWindowAllowed(m, "sometimes", duel.activeChain || [], context(m)),
    `Theinen (${where}${relics.length ? ", Sphinx relics" : ""}) asks on Chain sometimes`,
  );
  duel.respond({
    type: 8,
    index: m.selects.findIndex(
      (c) => duel.name(c.code) === "Theinen the Great Sphinx",
    ),
  });
  runTo(
    (m) => m.player === 0 && m.type === M.SELECT_IDLECMD,
    (m) =>
      m.player === 0 && m.type === M.SELECT_EFFECTYN
        ? { type: 2, yes: true }
        : m.type === M.SELECT_CHAIN && !m.forced
          ? { type: 8, index: null }
          : duel.auto(m),
  );
  ok(
    names(0, L.MZONE).join() === "Theinen the Great Sphinx",
    `Theinen (${where}) Special Summoned`,
  );
}

// TheLarvi (Discord): Castle of Dark Illusions. The Zombies face-up when it flips gain 200, then 200 more in each of your next
// 4 Standby Phases (both sides); a Zombie Summoned after the flip gains nothing ("those Zombie monsters", official ruling).
{
  start(
    add("Castle of Dark Illusions", 0, "MZONE", "FACEDOWN_DEFENSE", 0) +
      add("Armored Zombie", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Dragon Zombie", 0, "HAND", "FACEDOWN") +
      add("Clown Zombie", 1, "MZONE", "FACEUP_ATTACK", 2),
  );
  idle();
  choose(/^Change position · Castle of Dark Illusions/);
  idle();
  const atk = (p, n) =>
    duel.query(p, L.MZONE).find((c) => c && duel.name(c.code) === n)?.attack;
  ok(
    atk(0, "Armored Zombie") === 1700 && atk(1, "Clown Zombie") === 1550,
    "flip: +200 to every Zombie on the field",
  );
  choose(/^Summon · Dragon Zombie/);
  idle();
  const seen = [];
  for (let turn = 0; turn < 5; turn++) {
    duel.respond({ type: 1, action: 7, index: null });
    runTo(
      (m) =>
        m.player === 0 && m.type === M.SELECT_IDLECMD && duel.turn % 2 === 1,
      (m) =>
        m.player === 1 && m.type === M.SELECT_IDLECMD
          ? { type: 1, action: 7, index: null }
          : m.player === 1 && m.type === M.SELECT_BATTLECMD
            ? { type: 0, action: 3, index: null }
            : passAll(m),
    );
    seen.push(atk(0, "Armored Zombie"));
  }
  ok(
    seen.join() === "1900,2100,2300,2500,2500",
    `4 Standby Phases, 200 each (${seen})`,
  );
  ok(
    atk(0, "Dragon Zombie") === 1600,
    "the Zombie Summoned after the flip keeps its ATK",
  );
}

// cynoid (Discord): Court Audience + Banner of the Vanguard, the Banner's Special Summon taken this turn. Jack's Knight still goes
// without Tributing (the Dec 10 fix e4958e0c; 0.2.56 needed the Normal Summon spent first).
{
  start(
    add("Jack's Knight", 0, "HAND", "FACEDOWN") +
      add("Queen's Knight", 0, "HAND", "FACEDOWN") +
      add("Celtic Guardian", 0, "HAND", "FACEDOWN"),
    passive({ artifacts: ["court_audience", "banner_of_the_vanguard"] }),
  );
  idle();
  choose(/^Summon · Queen's Knight$/);
  let banner = false;
  idle((m) => {
    if (m.player === 0 && m.type === M.SELECT_OPTION)
      return { type: duel.auto(m).type, index: 0 };
    if (
      m.player === 0 &&
      m.type === M.SELECT_CARD &&
      m.selects.some((c) => duel.name(c.code) === "Celtic Guardian")
    )
      banner = true;
    if (
      m.player === 0 &&
      m.type === M.SELECT_CARD &&
      m.selects.some((c) => duel.name(c.code) === "Celtic Guardian")
    )
      return {
        type: duel.auto(m).type,
        indicies: [
          m.selects.findIndex((c) => duel.name(c.code) === "Celtic Guardian"),
        ],
      };
    return passAll(m);
  });
  ok(
    banner &&
      names(0, L.MZONE).sort().join() === "Celtic Guardian,Queen's Knight",
    "Banner of the Vanguard Special Summoned Celtic Guardian",
  );
  choose(/^Summon · Jack's Knight$/);
  let asked = false;
  idle((m) => {
    if (m.type === M.SELECT_OPTION) {
      const k = m.options.findIndex((o) =>
        /without Tribute/i.test(duel.description(o)),
      );
      if (k >= 0) {
        asked = true;
        return { type: duel.auto(m).type, index: k };
      }
    }
    return passAll(m);
  });
  ok(
    asked && names(0, L.MZONE).length === 3 && !names(0, L.GRAVE).length,
    "after the Banner: Jack's Knight without Tributing, nothing Tributed",
  );
}

// Esciv (Discord): Machine King's Coating's End Phase copy. The chosen Machine's Clone Token comes out with its original ATK/DEF
// (both then get the relic's +600).
{
  start(
    add("Mechanicalchaser", 0, "MZONE", "FACEUP_ATTACK", 0),
    passive({ artifacts: ["machine_kings_coating"] }),
  );
  idle();
  duel.respond({ type: 1, action: 7, index: null });
  const m = runTo(
    (m) =>
      (m.player === 0 && m.type === M.SELECT_CARD) ||
      (m.player === 0 && m.type === M.SELECT_IDLECMD),
    passAll,
  );
  ok(
    m?.type === M.SELECT_CARD &&
      m.selects.map((c) => duel.name(c.code)).join() === "Mechanicalchaser",
    "End Phase: asks which Machine to copy",
  );
  duel.respond({ type: duel.auto(m).type, indicies: [0] });
  runTo(
    (m) => m.player === 0 && m.type === M.SELECT_IDLECMD,
    (m) =>
      m.type === M.SELECT_BATTLECMD && m.player === 1
        ? { type: 0, action: 3, index: null }
        : m.type === M.SELECT_IDLECMD && m.player === 1
          ? { type: 1, action: 7, index: null }
          : passAll(m),
  );
  const mine = duel
    .query(0, L.MZONE)
    .filter(Boolean)
    .map((c) => `${duel.name(c.code)} ${c.attack}/${c.defense}`);
  ok(
    mine.join() === "Mechanicalchaser 2450/800,Clone Token 2450/800",
    `Clone Token copies it: ${mine}`,
  );
}

// Replays (when the review folder is present).
const folder = "D:/Codex Exports/Replays/flags-20261211/replays/";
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
  const curses = (rec) =>
    JSON.parse(
      rec.start
        .find((x) => typeof x === "string" && x.includes("SHADOW_RUN_AI"))
        .match(/-- SHADOW_RUN_AI (.+)/)[1],
    ).activeCurses;
  const mon = (p, n) =>
    duel.query(p, L.MZONE).find((c) => c && duel.name(c.code) === n);
  // 3f18c26d / dfa2b3a2: No Specials Allowed. Kaibaman's Special Summon is never offered; Relinquished cannot be Ritual Summoned.
  {
    const rec = load("3f18c26d");
    ok(
      curses(rec).includes("no_specials"),
      "3f18c26d: No Specials Allowed is on",
    );
    const m = play(rec, Infinity);
    ok(
      mon(0, "Kaibaman") &&
        !duel
          .choices(m)
          .some((c) => /Kaibaman/.test(c.label) && !/position/i.test(c.label)),
      "3f18c26d: no Kaibaman effect under the curse",
    );
    start(
      add("Kaibaman", 0, "MZONE", "FACEUP_ATTACK", 0) +
        add("Blue-Eyes White Dragon", 0, "HAND", "FACEDOWN"),
    );
    idle();
    ok(
      labels().some((l) => /^Activate · Kaibaman/.test(l)),
      "without the curse Kaibaman is offered",
    );
  }
  {
    const rec = load("dfa2b3a2");
    ok(
      curses(rec).includes("no_specials"),
      "dfa2b3a2: No Specials Allowed (Relinquished cannot be Ritual Summoned)",
    );
  }
  // 3fc7d2f1: Shadow Spell on Zolga (1700-700) into Revival Jam (1500): destroyed by battle, 500 damage.
  {
    const rec = load("3fc7d2f1");
    play(rec, 133);
    ok(
      mon(0, "Zolga")?.attack === 1700,
      "3fc7d2f1: Zolga 1700 before Shadow Spell",
    );
    play(rec, Infinity);
    ok(
      names(0, L.GRAVE).includes("Zolga") &&
        names(1, L.GRAVE).includes("Shadow Spell") &&
        duel.lp[0] === 7750,
      "3fc7d2f1: Zolga (1000) lost to Revival Jam (1500): 500 damage, Shadow Spell followed it",
    );
  }
  // 5e2ca312: the Card of Safe Return draw on turn 30 (step 426) offered Appropriate; Chain sometimes passed it.
  {
    const m = play(load("5e2ca312"), 426);
    ok(
      offers(m, "Appropriate") &&
        chainWindowAllowed(m, "sometimes", duel.activeChain || [], context(m)),
      "5e2ca312: step 426 now asks on Chain sometimes",
    );
  }
  // 86f36c55: Skull Dice took 200 from The Forgiving Maiden; Venus (an Agent, Blessing of Mars) kept 2100.
  {
    play(load("86f36c55"), Infinity);
    ok(
      mon(0, "The Forgiving Maiden")?.attack === 1150 &&
        mon(0, "The Agent of Creation - Venus")?.attack === 2100,
      "86f36c55: Skull Dice -200, Venus unaffected",
    );
  }
  // 8cef6e40: Dragon Blood Fusion offered at step 98 (Main Phase 1), Blue-Eyes White Dragon on the field.
  {
    const m = play(load("8cef6e40"), 98);
    ok(
      duel
        .choices(m)
        .some((c) => c.label === "Special summon · Blue-Eyes Ultimate Dragon"),
      "8cef6e40: Dragon Blood Fusion offered",
    );
  }
  // b93ca851: Little-Winguard is a Warrior (Feral Instinct: Beast, Beast-Warrior, Winged Beast).
  ok(
    byId.get(id("Little-Winguard")).race === "Warrior",
    "b93ca851: Little-Winguard is a Warrior",
  );
  // d458481c: Waning Star took Little-Winguard to Level 3; Catapult Turtle stayed Level 5.
  {
    play(load("d458481c"), Infinity);
    const lv = (n) =>
      duel.query(0, L.HAND).find((c) => c && duel.name(c.code) === n)?.level;
    ok(
      lv("Little-Winguard") === 3 && lv("Catapult Turtle") === 5,
      "d458481c: the random pick was Little-Winguard",
    );
  }
  // dac118c6: Sand Moth flipped face-up by the attack (Reversed Might: 2200/1200), then destroyed face-up: no trigger.
  {
    const rec = load("dac118c6");
    ok(curses(rec).includes("mirror_stats"), "dac118c6: Reversed Might");
    play(rec, 49);
    const c = mon(0, "Sand Moth");
    ok(
      c && c.position === 4 && c.defense === 1200,
      "dac118c6: Sand Moth face-up (DEF 1200) when Wdjat destroys it",
    );
  }
  // 978f15f7: Challenge LVL 2 Fireproof Vest + Scorching Strikes: Gearfried's direct attack (step 1012) leaves the boss at 1000.
  {
    const rec = load("978f15f7");
    ok(
      curses(rec).includes("fireproof_vest") &&
        rec.start.find(
          (x) =>
            typeof x === "string" && x.includes("cursed_scorching_strikes"),
        ),
      "978f15f7: Fireproof Vest + Scorching Strikes",
    );
    play(rec, 1013);
    ok(
      duel.lp[1] === 1000 && !duel.query(1, L.MZONE).some(Boolean),
      "978f15f7: a direct attack deals 0 (effect damage blocked)",
    );
  }
} else console.log("SKIP replay checks: flags-20261211 folder not present");
try {
  duel.destroy();
} catch {}
console.log(`PASS rules dec11: ${checks} checks`);
