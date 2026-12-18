// Randomized-card flags of Dec 9 (review-dec9, area "randomizer"). The flagged replays keep only the randomized card ids,
// so tools/randomizer_flag_cards_dec9.py rebuilds each flagged kind of card and this test plays it in the duel engine
// with the current data/randomizer/randomizer.lua (not the copy in android/web/scripts.json).
//  b96f754e1d (0.2.54) "Double the original attack of the tributed monster": Great Maju Garzett's block on a randomized
//    monster. Its material check only ran in the Monster Zone, so the ATK stayed 0. Now: Tribute Battle Ox -> 3400.
//  f0f6b8cfec (0.2.54) randomized Equip Spell "doesn't lower attack or stop attacks": a whole real equip rule (Flint,
//    Ekibyo Drakmord) got a 2nd, plain equip activation that equipped with no effect. Now: one activation that works.
//  47859d3323 (0.2.55) "Begone, Knave" options do not match the text: every effect of a dealt card had description 0,
//    so the effect chooser showed the 1st effect's text on the others. Now each effect has its own string and text.
//  6168b92732 (0.2.55) randomized "Dark Coffin" never activates: "When this Set card is destroyed and sent to the GY"
//    was a Trap activation (a card in the GY cannot be activated). Now it is the card's trigger, as on the real card.
//   runtime/ai/node.exe android/test_randomizer_flags_dec9.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "./web/duel.js";
import { M, L } from "./web/engine.js";
import { effectChoices } from "./web/effect-chooser.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "android", "web");
const readJson = (file) =>
  JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
const fails = [];
const check = (ok, what) => {
  if (!ok) fails.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};

const eff = (kind, o) => ({
  kind,
  conds: [],
  costs: [],
  acts: [],
  limits: [],
  others: [],
  ...o,
});
const spec = {
  cards: [
    {
      slot: "m_main",
      name: "Garzett Test",
      level: 6,
      atk: -2,
      defense: 900,
      effects: [eff("continuous", { acts: [{ k: "great_maju_garzett" }] })],
    },
    {
      slot: "s_equip",
      name: "Flint Test",
      effects: [eff("rule", { acts: [{ k: "flint" }] })],
    },
    {
      slot: "s_equip",
      name: "Ekibyo Test",
      effects: [eff("rule", { acts: [{ k: "ekibyo_drakmord" }] })],
    },
    {
      slot: "m_main",
      name: "Chooser Test",
      level: 4,
      atk: 1500,
      defense: 1000,
      effects: [
        eff("activated", {
          conds: [{ k: "summon_trigger", methods: ["normal"] }],
          acts: [{ k: "recover", n: 500 }],
        }),
        eff("activated", {
          costs: [{ k: "lp", n: 500 }],
          acts: [{ k: "draw", n: 1 }],
          limits: [{ k: "opt" }],
        }),
        eff("activated", {
          costs: [{ k: "discard", n: 1 }],
          acts: [{ k: "damage", n: 300 }],
          limits: [{ k: "opt" }],
        }),
      ],
    },
    {
      slot: "t_normal",
      name: "Dark Coffin",
      effects: [
        eff("activated", {
          conds: [{ k: "destroyed_face_down_trap" }],
          acts: [{ k: "dark_coffin" }],
        }),
      ],
    },
    {
      slot: "t_normal",
      name: "Coffin Burn Test",
      effects: [
        eff("activated", {
          conds: [{ k: "destroyed_face_down_trap" }],
          acts: [{ k: "damage", n: 1000 }],
        }),
      ],
    },
  ],
};
const tmp = path.join(os.tmpdir(), `randomizer-dec9-${process.pid}`);
fs.writeFileSync(tmp + "-spec.json", JSON.stringify(spec));
execFileSync(
  path.join(ROOT, "python", "python.exe"),
  [
    "-B",
    path.join(ROOT, "tools", "randomizer_flag_cards_dec9.py"),
    tmp + "-spec.json",
    tmp + "-out.json",
  ],
  { cwd: ROOT, stdio: "inherit" },
);
const built = readJson(tmp + "-out.json").cards;
fs.rmSync(tmp + "-spec.json", { force: true });
fs.rmSync(tmp + "-out.json", { force: true });
const [garzett, flint, ekibyo, chooser, coffin, coffinBurn] = built;

const meta = readJson(path.join(WEB, "content.json"));
const data = readJson(path.join(WEB, "engine-data.json"));
const scripts = readJson(path.join(WEB, "scripts.json"));
scripts["randomizer.lua"] = fs.readFileSync(
  path.join(ROOT, "data", "randomizer", "randomizer.lua"),
  "utf8",
);
for (const g of built) {
  data[g.card.id] = g.card.data;
  scripts[`c${g.card.id}.lua`] = g.script;
}
const all = [
  ...meta.cards,
  ...(meta.tokenCards || []),
  ...built.map((g) => g.card),
];
const duel = await new MobileDuel(all).init([data, scripts]);
const id = (n) =>
  typeof n === "number" ? n : all.find((c) => c.name === n).id;
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const start = (body) => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  duel.errors = [];
  duel.start(
    [],
    [],
    8000,
    8000,
    0,
    7,
    [],
    [],
    s + body + "Debug.ReloadFieldEnd()\n",
    0,
  );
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
const chain = (m) =>
  m.type === M.SELECT_CHAIN
    ? { type: 8, index: m.forced ? 0 : null }
    : duel.auto(m);
const passAll = (m) =>
  m.player === 0 && m.type === M.SELECT_IDLECMD
    ? { type: 1, action: 7, index: null }
    : m.player === 0 && m.type === M.SELECT_BATTLECMD
      ? { type: 0, action: 3, index: null }
      : chain(m);
const p1Idle = (m) => m.player === 1 && m.type === M.SELECT_IDLECMD;
const monster = (p, name) =>
  duel
    .query(p, L.MZONE)
    .filter(Boolean)
    .find((c) => duel.name(c.code) === name);

// b96f754e1d: "this card's ATK becomes twice the original ATK of its first Tributed monster"
{
  start(
    add(garzett.card.id, 1, "HAND", "FACEDOWN") +
      add("Battle Ox", 1, "MZONE", "FACEUP_ATTACK"),
  );
  let m = runTo(p1Idle, passAll);
  duel.respond({
    type: 1,
    action: 0,
    index: m.summons.findIndex((c) => c.code === garzett.card.id),
  });
  runTo(p1Idle, chain);
  const atk = duel
    .query(1, L.MZONE)
    .filter(Boolean)
    .find((c) => c.code === garzett.card.id)?.attack;
  check(
    atk === 3400,
    `b96f754e1d Garzett block Tribute Summoned with Battle Ox has 3400 ATK (got ${atk})`,
  );
}

// f0f6b8cfec: whole real equip rules have one activation, and it lowers ATK / stops attacks
for (const [g, atk] of [
  [flint, 1400],
  [ekibyo, 1700],
]) {
  start(
    add(g.card.id, 1, "HAND", "FACEDOWN") +
      add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK") +
      add("Mystical Elf", 1, "MZONE", "FACEUP_ATTACK"),
  );
  let m = runTo(p1Idle, passAll);
  const acts = m.activates
    .map((c, i) => (c.code === g.card.id ? i : -1))
    .filter((i) => i >= 0);
  check(
    acts.length === 1,
    `f0f6b8cfec ${g.card.name} has 1 activation (got ${acts.length})`,
  );
  duel.respond({ type: 1, action: 5, index: acts[0] });
  const pickOx = (m) => {
    if (m.type === M.SELECT_CARD && m.player === 1) {
      const j = m.selects.findIndex((c) => duel.name(c.code) === "Battle Ox");
      if (j >= 0) return { ...duel.auto(m), indicies: [j] };
    }
    return chain(m);
  };
  runTo(p1Idle, pickOx);
  const ox = monster(0, "Battle Ox");
  duel.respond({ type: 1, action: 6, index: null });
  m = runTo(
    (m) => m.player === 0 && m.type === M.SELECT_BATTLECMD,
    (m) =>
      m.player === 0 && m.type === M.SELECT_IDLECMD
        ? { type: 1, action: 6, index: null }
        : chain(m),
  );
  check(
    ox?.attack === atk,
    `f0f6b8cfec ${g.card.name}: equipped Battle Ox has ${atk} ATK (got ${ox?.attack})`,
  );
  check(
    m && !m.attacks.some((c) => duel.name(c.code) === "Battle Ox"),
    `f0f6b8cfec ${g.card.name}: equipped Battle Ox cannot attack`,
  );
}

// 47859d3323: each effect has its own description, and the chooser shows that effect's text
{
  const texts = chooser.card.randomized.effect_texts;
  check(
    Array.isArray(texts) && texts.length === 3,
    "47859d3323 the dealt card lists its 3 effect texts",
  );
  start(
    add(chooser.card.id, 1, "MZONE", "FACEUP_ATTACK") +
      add("Kuriboh", 1, "HAND", "FACEDOWN"),
  );
  const m = runTo(p1Idle, passAll);
  const acts = m.activates.filter((c) => c.code === chooser.card.id);
  const descs = acts.map((a) => BigInt(a.description));
  check(
    acts.length === 2 && new Set(descs.map(String)).size === 2,
    `47859d3323 the 2 usable effects have their own descriptions (${descs.join(", ")})`,
  );
  const ctx = {
    code: chooser.card.id,
    name: (c) => (c === chooser.card.id ? chooser.card.name : ""),
    text: () => chooser.card.desc,
    spellTrap: () => false,
    describe: () => "",
    isSystem: () => false,
    hasCard: (c) => c === chooser.card.id,
    script: () => chooser.script,
    randomized: (c) => c === chooser.card.id,
    effectTexts: () => texts,
  };
  const shown = effectChoices(
    acts.map((a) => ({ description: a.description })),
    ctx,
  ).map((o) => o.text);
  check(
    /pay 500 LP; draw 1 card/.test(shown[0] || ""),
    `47859d3323 option 1 shows the draw effect (${shown[0]})`,
  );
  check(
    /discard 1 card; inflict 300 damage/.test(shown[1] || ""),
    `47859d3323 option 2 shows the damage effect (${shown[1]})`,
  );
  check(
    !shown.some((t) => /Gain 500 LP/.test(t || "")),
    "47859d3323 no option shows the Summon trigger's text",
  );
}

// 6168b92732: "When this Set card is destroyed and sent to the GY" triggers from the GY
for (const [g, what] of [
  [coffin, "opponent discards or destroys"],
  [coffinBurn, "1000 damage"],
]) {
  start(
    add(g.card.id, 1, "SZONE", "FACEDOWN", 2) +
      add("Heavy Storm", 0, "HAND", "FACEDOWN") +
      add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK") +
      add("Kuriboh", 0, "HAND", "FACEDOWN") +
      add("Kuriboh", 1, "HAND", "FACEDOWN"),
  );
  let m = runTo(
    (m) => m.player === 0 && m.type === M.SELECT_IDLECMD,
    (m) => duel.auto(m),
  );
  duel.respond({
    type: 1,
    action: 5,
    index: m.activates.findIndex((c) => duel.name(c.code) === "Heavy Storm"),
  });
  runTo((m) => m.player === 0 && m.type === M.SELECT_IDLECMD, chain);
  const lost =
    2 -
    duel.query(0, L.HAND).filter(Boolean).length -
    duel.query(0, L.MZONE).filter(Boolean).length;
  const lp = duel.lp[0];
  const ok = g === coffin ? lost === 1 : lp === 7000;
  check(
    ok,
    `6168b92732 ${g.card.name} destroyed while Set: ${what} (cards lost ${lost}, LP ${lp})`,
  );
  check(
    duel.query(1, L.GRAVE).some((c) => c?.code === g.card.id),
    `6168b92732 ${g.card.name} is in the GY`,
  );
}

if (duel.errors?.length)
  fails.push("engine errors: " + duel.errors.join(" | "));
console.log(fails.length ? `${fails.length} FAILED` : "all passed");
process.exit(fails.length ? 1 : 0);
