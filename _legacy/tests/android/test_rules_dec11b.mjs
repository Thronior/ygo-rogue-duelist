// flag Dec 11 / Discord Dec 11 (evening review, export flags-20261211b and Discord 20261211T175354): rules items.
// f8b46453  Agents of Heaven "selected the monsters but nothing happened": the replay's answer to the relic's pick (step 18,
//           0-3 Agents from the Deck) is Cancel (indicies null). Answering with picks Special Summons them. Not an engine bug.
// 8ff20a2e  Black Luster Soldier - Envoy of the Beginning not offered: the duel's curse No Specials Allowed. Not a bug.
// 7211fe57  The CPU held Shadow Spell until the Damage Step of a direct attack (-700 only). "Cannot attack" stops an
//           attack only before it is declared, so it now goes at the start of the Battle Phase. Fixed (deck_policy.js,
//           smart_policy.js).
// R.Pfunden Contract with the Abyss for Zera the Mant (Level 8) with Sonic Bird and 3 Ojama Tokens on the field and Buster
//           Blader + Relinquished in hand: both exact combinations are valid and accepted (engine side).
// blindeyejosh LV monsters: Silent Swordsman LV3 -> LV5 -> LV7 and Mystic Swordsman LV2 -> LV4 (battle) level up; a
//           face-down monster that Mystic Swordsman's effect destroys is not "destroyed by battle" (no level up).
//           Yugi Muto's Tier 1 deck (Copycat borrows it) has no Silent Swordsman LV7 and no Silent Magician LV8.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { MobileDuel, M, L } from "./web/duel.js";
import { parse } from "./web/replays.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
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
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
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
const field = (body) => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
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
const names = (p, loc) =>
  duel
    .query(p, loc)
    .filter(Boolean)
    .map((c) => duel.name(c.code));
const choose = (re) => {
  const ch = duel.choices(duel.pending),
    k = ch.findIndex((c) => re.test(c.label));
  assert(k >= 0, `no choice ${re} in ${ch.map((c) => c.label)}`);
  duel.respond(ch[k].response);
};
// Both sides pass; player 0 attacks with whatever it can and picks the first target; LV prompts are taken.
const levelUps = [];
const play = (m) => {
  if (m.player === 0 && m.type === M.SELECT_EFFECTYN) {
    levelUps.push(duel.name(m.code));
    return { type: 2, yes: true };
  }
  if (m.type === M.SELECT_CHAIN) return { type: 8, index: m.forced ? 0 : null };
  if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
    const bp = duel.choices(m).find((c) => /battle phase/.test(c.label));
    if (bp && duel.lastBp !== duel.turn) {
      duel.lastBp = duel.turn;
      return bp.response;
    }
    return { type: 1, action: 7, index: null };
  }
  if (m.player === 0 && m.type === M.SELECT_BATTLECMD) {
    const a = duel.choices(m).find((c) => /^Attack/.test(c.label));
    return a ? a.response : { type: 0, action: 3, index: null };
  }
  if (m.player === 0 && m.type === M.SELECT_CARD)
    return { type: duel.auto(m).type, indicies: [0] };
  if (m.player === 1 && m.type === M.SELECT_IDLECMD)
    return { type: 1, action: 7, index: null };
  if (m.player === 1 && m.type === M.SELECT_BATTLECMD)
    return { type: 0, action: 3, index: null };
  return duel.auto(m);
};
const until = (turn) => runTo(() => duel.turn > turn, play, 600);

// blindeyejosh (Discord Dec 11): Silent Swordsman LV3 -> LV5 in the Standby Phase; LV5's direct attack -> LV7 in the next
// Standby Phase of its controller.
{
  levelUps.length = 0;
  duel.lastBp = 0;
  start(
    add("Silent Swordsman LV3", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Silent Swordsman LV5", 0, "DECK", "FACEDOWN") +
      add("Silent Swordsman LV7", 0, "DECK", "FACEDOWN"),
  );
  until(5);
  ok(
    levelUps.join() === "Silent Swordsman LV3,Silent Swordsman LV5",
    "Silent Swordsman LV3 -> LV5 -> LV7 offered",
  );
  ok(names(0, L.MZONE).join() === "Silent Swordsman LV7", "LV7 on the field");
}
// Mystic Swordsman LV2: a monster destroyed by battle -> LV4 in the End Phase. A face-down monster its own effect destroys
// at the start of the Damage Step is destroyed by a card effect, not by battle: no level up (official ruling and script).
{
  levelUps.length = 0;
  duel.lastBp = 0;
  start(
    add("Mystic Swordsman LV2", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Mystic Swordsman LV4", 0, "DECK", "FACEDOWN") +
      add("Kuriboh", 1, "MZONE", "FACEUP_ATTACK", 0),
  );
  until(3);
  ok(
    levelUps.join() === "Mystic Swordsman LV2" &&
      names(0, L.MZONE).join() === "Mystic Swordsman LV4",
    "Mystic Swordsman LV2 -> LV4 after a battle",
  );
  levelUps.length = 0;
  duel.lastBp = 0;
  start(
    add("Mystic Swordsman LV2", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Mystic Swordsman LV4", 0, "DECK", "FACEDOWN") +
      add("Kuriboh", 1, "MZONE", "FACEDOWN_DEFENSE", 0),
  );
  until(3);
  ok(
    names(1, L.GRAVE).includes("Kuriboh") &&
      !levelUps.length &&
      names(0, L.MZONE).join() === "Mystic Swordsman LV2",
    "face-down monster destroyed by the effect: no level up",
  );
}
// Yugi Muto's Tier 1 deck (what Copycat borrows in round 1) has LV5 but no LV7, and Silent Magician LV4 but no LV8.
{
  const byId = new Map(meta.cards.map((c) => [c.id, c.name])),
    t1 = Object.values(meta.cpuDecks)
      .flat()
      .find((d) => d.deck === "opponent-13-tier-1");
  const deck = (t1?.main || []).map((x) => byId.get(x));
  ok(
    deck.includes("Silent Swordsman LV5") &&
      !deck.includes("Silent Swordsman LV7") &&
      deck.includes("Silent Magician LV4") &&
      !deck.includes("Silent Magician LV8"),
    "Yugi Muto T1: no LV7 / LV8 to level into",
  );
}

// R.Pfunden (Discord Dec 11): Contract with the Abyss ("exactly equal") for Zera the Mant, Level 8. Field: Sonic Bird and 3
// Ojamagic Ojama Tokens (amplified: 3 at the start, 2 since 04d81cdd (user, Dec 12), unreleasable for Tribute Summons only);
// hand: Buster Blader, Relinquished.
// Sonic Bird + 2 Tokens and Buster Blader + Relinquished are both valid, and the core takes them.
for (const pick of [
  ["Sonic Bird", "Ojama Token", "Ojama Token"],
  ["Buster Blader", "Relinquished"],
]) {
  const ojamagic = py(
    "from approved_relic_effects import ojamagic;print(ojamagic(2))",
  );
  start(
    add("Sonic Bird", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Buster Blader", 0, "HAND", "FACEDOWN") +
      add("Relinquished", 0, "HAND", "FACEDOWN") +
      add("Zera the Mant", 0, "HAND", "FACEDOWN") +
      add("Contract with the Abyss", 0, "HAND", "FACEDOWN"),
    ojamagic,
  );
  runTo((m) => m.player === 0 && m.type === M.SELECT_IDLECMD, play);
  ok(
    names(0, L.MZONE).filter((n) => n === "Ojama Token").length === 2,
    "Ojamagic: 2 Ojama Tokens",
  );
  choose(/^Activate · Contract with the Abyss/);
  const m = runTo(
    (m) => m.type === M.SELECT_SUM,
    (m) =>
      m.type === M.SELECT_CARD
        ? {
            type: duel.auto(m).type,
            indicies: [
              m.selects.findIndex((c) => duel.name(c.code) === "Zera the Mant"),
            ],
          }
        : play(m),
  );
  ok(
    m && !m.select_max && m.amount === 8 && m.selects.length === 5,
    "exact-sum pick of Level 8 from 5 materials (2 in hand, 3 on the field)",
  );
  const left = [...pick],
    idx = m.selects
      .map((c, i) => ({ n: duel.name(c.code), i }))
      .filter((x) => {
        const k = left.indexOf(x.n);
        if (k < 0) return false;
        left.splice(k, 1);
        return true;
      })
      .map((x) => x.i);
  ok(duel.sumValid(m, idx), `${pick.join(" + ")} is valid`);
  duel.respond({ type: 14, indicies: idx });
  runTo((m) => m.player === 0 && m.type === M.SELECT_IDLECMD, play);
  ok(
    names(0, L.MZONE).includes("Zera the Mant"),
    `Zera the Mant Ritual Summoned with ${pick.join(" + ")}`,
  );
}

// 7211fe57: the CPU's Set Shadow Spell against a 1900 ATK attacker on an empty CPU field. It goes at the start of the
// Battle Phase, so the monster cannot attack at all.
{
  start(
    add("Luster Dragon", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Shadow Spell", 1, "SZONE", "FACEDOWN", 2),
  );
  runTo(
    () =>
      duel.turn >= 3 &&
      duel.pending?.player === 0 &&
      duel.pending.type === M.SELECT_IDLECMD,
    (m) =>
      m.player === 0 && m.type === M.SELECT_IDLECMD
        ? { type: 1, action: 7, index: null }
        : play(m),
  );
  let early = false;
  const m = runTo(
    (m) => m.player === 0 && m.type === M.SELECT_BATTLECMD,
    (m) => {
      if (m.player === 1 && m.type === M.SELECT_CHAIN) {
        const r = duel.auto(m);
        if (
          r.index != null &&
          duel.name(m.selects[r.index].code) === "Shadow Spell" &&
          !duel.attackCard
        )
          early = true;
        return r;
      }
      return play(m);
    },
  );
  ok(early, "Shadow Spell activated before any attack");
  ok(
    m &&
      !duel.choices(m).some((c) => /^Attack/.test(c.label)) &&
      duel.lp[1] === 8000,
    "Luster Dragon cannot attack",
  );
}
// With a stronger CPU monster in the way the attacker would not get through, so Shadow Spell keeps its old timing.
{
  start(
    add("Luster Dragon", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Shadow Spell", 1, "SZONE", "FACEDOWN", 2) +
      add("Summoned Skull", 1, "MZONE", "FACEUP_ATTACK", 0),
  );
  runTo(
    () =>
      duel.turn >= 3 &&
      duel.pending?.player === 0 &&
      duel.pending.type === M.SELECT_IDLECMD,
    (m) =>
      m.player === 0 && m.type === M.SELECT_IDLECMD
        ? { type: 1, action: 7, index: null }
        : play(m),
  );
  let early = false;
  runTo(
    (m) => m.player === 0 && m.type === M.SELECT_BATTLECMD,
    (m) => {
      if (m.player === 1 && m.type === M.SELECT_CHAIN) {
        const r = duel.auto(m);
        if (r.index != null && !duel.attackCard) early = true;
        return r;
      }
      return play(m);
    },
  );
  ok(!early, "behind Summoned Skull: no pre-attack Shadow Spell");
}

// Rorwig123 (Discord Dec 11): Giant Rat destroyed by La Jinn's attack Special Summons Green Gadget; Green Gadget's "When
// this card is Normal or Special Summoned" search is still offered (SELECT_EFFECTYN, which every Chain setting shows), and
// with Gadget Call the search becomes a Special Summon. Under Ashen Droll (no adding from the Deck) it is not offered.
const relicLua = (run) =>
  py(
    `import json,passives;print(passives.script(json.loads(${JSON.stringify(JSON.stringify({ curses: [], artifacts: [], round: 1, character: 0, lp: 8000, challenge_level: 0, ...run }))}),telemetry=False))`,
  );
for (const [label, run, want] of [
  ["plain", null, "search"],
  ["Gadget Call", { artifacts: ["gadget_call"] }, "summon"],
  ["Ashen Droll", { curses: ["ashen_droll"] }, "none"],
]) {
  start(
    add("Giant Rat", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Green Gadget", 0, "DECK", "FACEDOWN") +
      add("Red Gadget", 0, "DECK", "FACEDOWN") +
      add(
        "La Jinn the Mystical Genie of the Lamp",
        1,
        "MZONE",
        "FACEUP_ATTACK",
        0,
      ),
    run ? relicLua(run) : "",
  );
  const asked = [];
  let attacked = false;
  runTo(
    () => duel.turn >= 3,
    (m) => {
      if (m.player === 1 && m.type === M.SELECT_IDLECMD) {
        const bp = duel.choices(m).find((c) => /battle phase/.test(c.label));
        return bp && !attacked
          ? bp.response
          : { type: 1, action: 7, index: null };
      }
      if (m.player === 1 && m.type === M.SELECT_BATTLECMD) {
        const a = duel.choices(m).find((c) => /^Attack/.test(c.label));
        if (a && !attacked) {
          attacked = true;
          return a.response;
        }
        return { type: 0, action: 3, index: null };
      }
      if (m.player === 1 && m.type === M.SELECT_CARD)
        return {
          type: duel.auto(m).type,
          indicies: [
            Math.max(
              0,
              m.selects.findIndex((c) => duel.name(c.code) === "Giant Rat"),
            ),
          ],
        };
      if (m.player === 0 && m.type === M.SELECT_EFFECTYN) {
        asked.push(duel.name(m.code));
        return { type: 2, yes: true };
      }
      if (m.player === 0 && m.type === M.SELECT_CARD)
        return {
          type: duel.auto(m).type,
          indicies: [
            Math.max(
              0,
              m.selects.findIndex((c) => duel.name(c.code) === "Green Gadget"),
            ),
          ],
        };
      return play(m);
    },
  );
  const result = names(0, L.HAND).includes("Red Gadget")
    ? "search"
    : names(0, L.MZONE).includes("Red Gadget")
      ? "summon"
      : "none";
  ok(
    asked[0] === "Giant Rat" && names(0, L.MZONE).includes("Green Gadget"),
    `${label}: Giant Rat Special Summons Green Gadget`,
  );
  ok(
    result === want && (want === "none") === !asked.includes("Green Gadget"),
    `${label}: Green Gadget's trigger ${want === "none" ? "not offered" : "offered"} (${asked}; ${result})`,
  );
}

const folder = "D:/Codex Exports/Replays/flags-20261211b/replays/";
if (fs.existsSync(folder)) {
  const load = (prefix) =>
    parse(
      gunzipSync(
        fs.readFileSync(
          folder + fs.readdirSync(folder).find((f) => f.startsWith(prefix)),
        ),
      ).toString(),
    );
  const replay = (rec, stop) => {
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
  // f8b46453: step 18 is Agents of Heaven's pick after The Sanctuary in the Sky; the player answered Cancel.
  {
    const rec = load("f8b46453"),
      m = replay(rec, 18);
    ok(
      m.type === M.SELECT_CARD &&
        m.relic === "agents_of_heaven" &&
        m.min === 0 &&
        m.max === 3 &&
        m.selects.length === 5,
      "f8b46453: Agents of Heaven asks for 0-3 of 5 Agents",
    );
    ok(
      rec.responses[18].indicies === null,
      "f8b46453: the recorded answer is Cancel",
    );
    duel.respond({ type: 5, indicies: [0, 2, 3] });
    runTo((m) => m.player === 0 && m.type === M.SELECT_IDLECMD, play);
    ok(
      [
        "The Agent of Force - Mars",
        "The Agent of Judgment - Saturn",
        "The Agent of Creation - Venus",
      ].every((n) => names(0, L.MZONE).includes(n)),
      "f8b46453: picking them Special Summons all 3",
    );
  }
  // 8ff20a2e: No Specials Allowed; Black Luster Soldier - Envoy of the Beginning is in hand and never offered.
  {
    const rec = load("8ff20a2e");
    ok(
      curses(rec).includes("no_specials"),
      "8ff20a2e: No Specials Allowed is on",
    );
    const m = replay(rec, Infinity);
    ok(
      names(0, L.HAND).includes(
        "Black Luster Soldier - Envoy of the Beginning",
      ) && !duel.choices(m).some((c) => /Black Luster Soldier/.test(c.label)),
      "8ff20a2e: BLS not offered under the curse",
    );
  }
  // 7211fe57: at the start of the Battle Phase (step 10) the CPU now activates Shadow Spell; it used to pass until the Damage Step.
  {
    const rec = load("7211fe57");
    ok(curses(rec).includes("ojamagic"), "7211fe57: replay loads");
    const m = replay(rec, 10);
    const r = duel.auto(m);
    ok(
      m.player === 1 &&
        r.index != null &&
        duel.name(m.selects[r.index].code) === "Shadow Spell" &&
        !duel.attackCard,
      "7211fe57: Shadow Spell before the attack",
    );
  }
} else console.log("SKIP replay checks: flags-20261211b folder not present");
try {
  duel.destroy();
} catch {}
console.log(`PASS rules dec11b: ${checks} checks`);
