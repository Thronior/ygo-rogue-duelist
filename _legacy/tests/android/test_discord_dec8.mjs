// Discord 2026-12-08 rules reports, played in real duels (pattern of test_tribute_free_gods_nov22.mjs).
//  1. Sigma / blank78: Genetic Override and Attribute Mutation give your GY monsters every Attribute, so Gigantes (1 EARTH),
//     Black Luster Soldier - Envoy of the Beginning and Chaos Emperor Dragon - Envoy of the End (1 LIGHT + 1 DARK) can be
//     Special Summoned with any monsters in the GY. A Surgery relic (attribute_<x>) makes them all one Attribute, so BLS
//     then cannot (rules-correct; one of the likely causes of the report).
//  2. Jackseth3: Warrior Blade + Twin Eyes + Metal Coating + Millennium Eye keep the full opening hand (5 + 1, Metalmorph
//     added, Red-Eyes Black Dragon summoned), whoever starts.
//  3. Zuriel: the Toon World Toon Premiere / Toon Kingdom place counts for Toon Summoned Skull (1 Tribute, no LP paid).
//  4. SilverRaptor11: Red-Eyes Wyvern's End Phase effect revives Red-Eyes Black Dragon (not after a Normal Summon that turn,
//     as its text says); Destroyersaurus discards itself to add "Jurassic World" (only with one in the Deck).
//  5. RegalSeraph: a randomized card named "Red-Eyes Wyvern" carries the "Red-Eyes" code (randomizer.name_setcodes) and Twin
//     Eyes summons it.
//  6. Shok.Wav: Goblin Attack Force taken with Enemy Controller after its controller's next End Phase can change position;
//     before that it cannot; a monster taken this turn (not summoned or changed this turn) can change once.
//  7. TimeLord: Titan's Charge gives a second attack "in a row": offered right after the battle, gone once another monster
//     attacks first (the text, as BLS's "second attack in a row").
//   runtime/ai/node.exe android/test_discord_dec8.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, L, B } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json"),
  id = (n) => meta.cards.find((c) => c.name === n).id;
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
    {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 1 << 26,
      env: { ...process.env, PYTHONUTF8: "1" },
    },
  );
const relic = (artifacts, run = {}) =>
  artifacts.length || run.first_player
    ? py(
        "import passives;print(passives.script(json.loads(sys.argv[1]),telemetry=False))",
        JSON.stringify({
          curses: [],
          round: 1,
          character: 2,
          lp: 8000,
          challenge_level: 0,
          artifacts,
          ...run,
        }),
      ).trim()
    : "";
// A randomized monster made by randomizer.py, named after Red-Eyes Wyvern (its engine row comes from as_game_card).
const random = JSON.parse(
  py(`import randomizer as R
cards=R.make_cards(8,[('monster','effect')]*12)
c=next(c for c in cards if c['kind']=='monster' and c['frame']=='effect' and 'Special Summon' not in c['desc'] and 'cannot' not in c['desc'].lower())
c.update(name='Red-Eyes Wyvern',name_from=67300516,atk=3000)
print(json.dumps(R.as_game_card(c)))`),
);
data[random.card.id] = random.card.data;
scripts[`c${random.card.id}.lua`] = random.script;
scripts["randomizer.lua"] = fs.readFileSync(
  root + "data/randomizer/randomizer.lua",
  "utf8",
);
const cards = [...meta.cards, ...meta.tokenCards, random.card];
let checks = 0;
const ok = (c, msg) => {
  assert(c, msg);
  checks++;
};

// Lua run at the start of the given turn's Draw Phase: put cards (by name) in place for player 0 or 1.
const place = (
  turn,
  rows,
) => `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW)
e:SetCondition(function() return Duel.GetTurnCount()==${turn} end) e:SetOperation(function(e) e:Reset() ${rows
  .map(([p, where, name]) => {
    const t = `Duel.CreateToken(${p},${id(name)})`;
    return where === "hand"
      ? `Duel.SendtoHand(${t},${p},REASON_RULE)`
      : where === "grave"
        ? `Duel.SendtoGrave(${t},REASON_RULE)`
        : where === "killed"
          ? `do local t=${t} Duel.MoveToField(t,${p},${p},LOCATION_MZONE,POS_FACEUP_ATTACK,true) Duel.Destroy(t,REASON_EFFECT) end`
          : `Duel.MoveToField(${t},${p},${p},LOCATION_MZONE,POS_FACEUP_ATTACK,true)`;
  })
  .join(" ")} end) Duel.RegisterEffect(e,0) end`;
// Plays a duel: `step(m,e)` answers player 0's prompts (undefined: the engine's auto answer, 'stop': end).
async function duel({
  deck,
  enemy,
  artifacts = [],
  run = {},
  lua = "",
  draw = 5,
  seed = 7,
  step,
}) {
  const e = await new MobileDuel(cards).init([data, scripts]);
  let s = e.start(
    deck,
    enemy || Array(40).fill(id("Blue-Eyes White Dragon")),
    8000,
    8000,
    draw,
    seed,
    [],
    [],
    [relic(artifacts, run), lua].filter(Boolean).join("\n"),
  );
  for (let i = 0; i < 800 && !s.finished; i++) {
    const m = e.pending;
    if (!m) break;
    const r = m.player === 0 ? step(m, e) : undefined;
    if (r === "stop") break;
    s = e.respond(r || e.auto());
  }
  return e;
}
const SKULL = Array(40).fill(id("Summoned Skull")); // a Deck that never plays (Level 6 without a Tribute)

// 1. Attribute costs
async function attributeSummon(card, grave, artifacts) {
  const G = id(card);
  let tried = false;
  const e = await duel({
    deck: SKULL,
    artifacts,
    lua: place(1, [[0, "hand", card], ...grave.map((n) => [0, "killed", n])]),
    step: (m) => {
      if (m.type !== M.SELECT_IDLECMD) return;
      if (tried) return "stop";
      const at = m.special_summons.findIndex((c) => c.code === G);
      if (at < 0) return "stop";
      tried = true;
      return {
        type: R.SELECT_IDLECMD,
        action: I.SELECT_SPECIAL_SUMMON,
        index: at,
      };
    },
  });
  const out = {
    tried,
    summoned: e.query(0, L.MZONE).some((c) => c && c.code === G),
    banished: e.query(0, L.REMOVED).length,
  };
  e.destroy();
  return out;
}
for (const key of ["genetic_override", "attribute_mutation"]) {
  const g = await attributeSummon(
    "Gigantes",
    ["Blue-Eyes White Dragon"],
    [key],
  );
  ok(
    g.summoned && g.banished === 1,
    `${key}: Gigantes banishing a LIGHT monster ${JSON.stringify(g)}`,
  );
  for (const card of [
    "Black Luster Soldier - Envoy of the Beginning",
    "Chaos Emperor Dragon - Envoy of the End",
  ]) {
    const r = await attributeSummon(card, ["Battle Ox", "Battle Ox"], [key]);
    ok(
      r.summoned && r.banished === 2,
      `${key}: ${card} banishing 2 EARTH monsters ${JSON.stringify(r)}`,
    );
  }
}
ok(
  !(await attributeSummon("Gigantes", ["Blue-Eyes White Dragon"], [])).tried,
  "without a relic Gigantes needs an EARTH monster",
);
ok(
  (
    await attributeSummon(
      "Black Luster Soldier - Envoy of the Beginning",
      ["Blue-Eyes White Dragon", "Summoned Skull"],
      [],
    )
  ).summoned,
  "BLS with a LIGHT and a DARK monster",
);
ok(
  !(
    await attributeSummon(
      "Black Luster Soldier - Envoy of the Beginning",
      ["Blue-Eyes White Dragon", "Summoned Skull"],
      ["attribute_light"],
    )
  ).tried,
  "LIGHT Surgery: every monster is LIGHT only, so BLS has no DARK",
);

// 2. Opening hand with Jackseth3's relics
for (const first of [0, 1]) {
  const deck = [
    id("Red-Eyes Black Dragon"),
    id("Metalmorph"),
    ...Array(38).fill(id("Battle Ox")),
  ];
  let at = null;
  const e = await duel({
    deck,
    draw: 6,
    artifacts: ["blade", "twin_eyes", "metal_coating", "eye"],
    run: { first_player: first },
    step: (m, e) => {
      if (m.type === M.SELECT_IDLECMD && e.turn >= (first ? 3 : 1)) {
        at = e.turn;
        return "stop";
      }
      if (m.type === M.SELECT_IDLECMD)
        return { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
    },
  });
  const hand = e.query(0, L.HAND).filter(Boolean),
    out = 40 - e.query(0, L.DECK).length,
    rebd = e
      .query(0, L.MZONE)
      .some((c) => c && c.code === id("Red-Eyes Black Dragon"));
  ok(
    rebd &&
      hand.some((c) => c.code === id("Metalmorph")) &&
      hand.length === out - 1 &&
      out >= 7,
    `first_player ${first}: 6 + 1 draw, Metalmorph in hand, Red-Eyes summoned (hand ${hand.length}, out of the Deck ${out}, turn ${at})`,
  );
  e.destroy();
}

// 3. Toon World placed by a relic
for (const key of ["toon_premiere", "toon_kingdom"]) {
  const G = id("Toon Summoned Skull");
  let tried = false;
  const e = await duel({
    deck: [id("Toon World"), ...SKULL.slice(1)],
    artifacts: [key],
    lua: place(1, [
      [0, "hand", "Toon Summoned Skull"],
      [0, "field", "Battle Ox"],
    ]),
    step: (m) => {
      if (m.type !== M.SELECT_IDLECMD) return;
      if (tried) return "stop";
      const at = m.special_summons.findIndex((c) => c.code === G);
      if (at < 0) return "stop";
      tried = true;
      return {
        type: R.SELECT_IDLECMD,
        action: I.SELECT_SPECIAL_SUMMON,
        index: at,
      };
    },
  });
  ok(
    e.query(0, L.MZONE).some((c) => c && c.code === G) &&
      e
        .query(0, L.SZONE)
        .some((c) => c && c.code === id("Toon World") && c.position & 1) &&
      e.lp[0] === 8000,
    `${key}: Toon Summoned Skull with the relic's Toon World`,
  );
  e.destroy();
}

// 4. Red-Eyes Wyvern and Destroyersaurus
for (const summon of [false, true]) {
  const WY = id("Red-Eyes Wyvern");
  let offered = false,
    summoned = false;
  const e = await duel({
    deck: Array(40).fill(id("Battle Ox")),
    lua: place(1, [
      [0, "grave", "Red-Eyes Wyvern"],
      [0, "grave", "Red-Eyes Black Dragon"],
    ]),
    step: (m, e) => {
      if (m.type === M.SELECT_IDLECMD) {
        if (e.turn > 1) return "stop";
        if (summon && m.summons.length && !summoned) {
          summoned = true;
          return { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: 0 };
        }
        return { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
      }
      if (m.type === M.SELECT_CHAIN) {
        const at = (m.chains || []).findIndex((c) => c.code === WY);
        if (at >= 0) {
          offered = true;
          return { type: R.SELECT_CHAIN, index: at };
        }
      }
      if (m.type === M.SELECT_EFFECTYN && m.code === WY) {
        offered = true;
        return { type: R.SELECT_EFFECTYN, yes: true };
      }
    },
  });
  const back = e
    .query(0, L.MZONE)
    .some((c) => c && c.code === id("Red-Eyes Black Dragon"));
  ok(
    summon ? !offered && !back : offered && back,
    `Red-Eyes Wyvern ${summon ? "after a Normal Summon: not offered" : "revives Red-Eyes Black Dragon"} (offered ${offered}, revived ${back})`,
  );
  e.destroy();
}
for (const withWorld of [true, false]) {
  const DS = id("Destroyersaurus"),
    JW = id("Jurassic World");
  let offered = false;
  const e = await duel({
    deck: withWorld ? [JW, ...SKULL.slice(1)] : SKULL,
    lua: place(1, [[0, "hand", "Destroyersaurus"]]),
    step: (m) => {
      if (m.type !== M.SELECT_IDLECMD) return;
      if (offered) return "stop";
      const at = m.activates.findIndex((c) => c.code === DS);
      if (at < 0) return "stop";
      offered = true;
      return { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: at };
    },
  });
  const got = e.query(0, L.HAND).some((c) => c && c.code === JW);
  ok(
    withWorld ? offered && got : !offered,
    `Destroyersaurus ${withWorld ? "adds Jurassic World" : "needs a Jurassic World in the Deck"} (offered ${offered})`,
  );
  e.destroy();
}

// 5. A randomized "Red-Eyes Wyvern" is a "Red-Eyes" card for Twin Eyes
ok(
  random.card.data.setcodes.includes(0x3b),
  `randomized "Red-Eyes Wyvern" keeps the "Red-Eyes" code: ${JSON.stringify(random.card.data.setcodes)}`,
);
{
  const e = await duel({
    deck: [random.card.id, ...SKULL.slice(1)],
    artifacts: ["twin_eyes"],
    step: (m) => (m.type === M.SELECT_IDLECMD ? "stop" : undefined),
  });
  ok(
    e.query(0, L.MZONE).some((c) => c && c.code === random.card.id),
    'Twin Eyes summons the randomized "Red-Eyes Wyvern"',
  );
  e.destroy();
}
{
  const toon = JSON.parse(
    py(`import randomizer as R
print(json.dumps([R.name_setcodes({'name_from':91842653,'name':'Toon Summoned Skull'}),R.name_setcodes({'name_from':67300516,'name':'Something Else'})]))`),
  );
  ok(
    toon[0].includes(0x62) && !toon[0].includes(0x45) && toon[1].length === 0,
    `only codes the name brings: ${JSON.stringify(toon)}`,
  );
}

// 6. Goblin Attack Force taken with Enemy Controller (it attacks directly on turn 2, then sits in Defense Position)
async function take(monster, turn) {
  const G = id(monster),
    EC = id("Enemy Controller");
  let used = false,
    out = null;
  const e = await duel({
    deck: SKULL,
    enemy: SKULL,
    lua:
      place(1, [[1, "field", monster]]) +
      "\n" +
      place(turn, [
        [0, "field", "Battle Ox"],
        [0, "hand", "Enemy Controller"],
      ]),
    step: (m, e) => {
      if (m.type === M.SELECT_OPTION)
        return { type: R.SELECT_OPTION, index: m.options.length - 1 };
      if (m.type !== M.SELECT_IDLECMD) return;
      if (e.turn < turn)
        return { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
      if (!used) {
        used = true;
        const at = m.activates.findIndex((c) => c.code === EC);
        return at < 0
          ? "stop"
          : { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: at };
      }
      out = {
        mine: e.query(0, L.MZONE).some((c) => c && c.code === G),
        change: m.pos_changes.some((c) => c.code === G),
      };
      return "stop";
    },
  });
  e.destroy();
  return out;
}
{
  const r = await take("Goblin Attack Force", 5);
  ok(
    r?.mine && r.change,
    `after its controller's next End Phase it can change position ${JSON.stringify(r)}`,
  );
}
{
  const r = await take("Goblin Attack Force", 3);
  ok(
    r?.mine && !r.change,
    `before that End Phase it cannot (until the End Phase of "your next turn") ${JSON.stringify(r)}`,
  );
}
{
  const r = await take("Battle Ox", 3);
  ok(
    r?.mine && r.change,
    `a monster taken this turn can change position ${JSON.stringify(r)}`,
  );
}

// 7. Titan's Charge: a second attack in a row
async function charge(otherFirst) {
  const BE = id("Blue-Eyes White Dragon");
  let phase = 0,
    again = null;
  const e = await duel({
    deck: SKULL,
    enemy: SKULL,
    artifacts: ["titans_charge"],
    lua: place(3, [
      [0, "field", "Blue-Eyes White Dragon"],
      [0, "field", "Battle Ox"],
      [1, "field", "Battle Ox"],
      [1, "field", "Battle Ox"],
    ]),
    step: (m, e) => {
      if (m.type === M.SELECT_IDLECMD)
        return e.turn < 3
          ? { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null }
          : phase
            ? "stop"
            : { type: R.SELECT_IDLECMD, action: I.TO_BP, index: null };
      if (m.type !== M.SELECT_BATTLECMD) return;
      const at = (code) => m.attacks.findIndex((c) => c.code === code);
      if (phase === 0) {
        phase = 1;
        return {
          type: R.SELECT_BATTLECMD,
          action: B.SELECT_BATTLE,
          index: at(BE),
        };
      }
      if (phase === 1 && otherFirst) {
        phase = 2;
        return {
          type: R.SELECT_BATTLECMD,
          action: B.SELECT_BATTLE,
          index: at(id("Battle Ox")),
        };
      }
      again = at(BE) >= 0;
      return "stop";
    },
  });
  const left = e.query(1, L.MZONE).filter(Boolean).length;
  e.destroy();
  return { again, left };
}
{
  const r = await charge(false);
  ok(
    r.again && r.left === 1,
    `the Level 7+ monster can attack again right after ${JSON.stringify(r)}`,
  );
}
{
  const r = await charge(true);
  ok(
    r.again === false,
    `after another monster attacks, the second attack in a row is gone ${JSON.stringify(r)}`,
  );
}
console.log(`PASS Discord 2026-12-08 rules reports (${checks} checks)`);
