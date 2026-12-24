// The user's second set of relic picks of 2026-12-24 (game/relics/relics_dec24b.py) in the real core, with the Lua
// passives.py writes. Shop, deck and reward rules: tests/python/test_relics_dec24b.py.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  MobileDuel,
  M,
  R,
  I,
  B,
  L,
} from "../../android/web/src/engine/duel.js";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const json = (p) =>
  JSON.parse(
    fs.readFileSync(path.join(ROOT, p), "utf8").replace(/^\uFEFF/, ""),
  );
const meta = json("android/web/public/content.json");
const id = (name) => meta.cards.find((c) => c.name === name).id;
// "a+b": a run that owns both relics.
const KEYS = [
  "",
  "revenge_of_the_mokey_mokey",
  "blissfully_unaware",
  "the_weak_united",
  "rapid_morph",
  "rapid_morph+instant_morph",
  "super_metamorphosis",
  "regenerating_limbs",
  "gun",
  "territory",
  "banner_of_the_vanguard",
  "apex_predator",
];
const START_LP = 8000;
const MOKEY = id("Mokey Mokey");
const BEWD = id("Blue-Eyes White Dragon");
const KURIBOH = id("Kuriboh");
const MASAKI = id("Masaki the Legendary Swordsman");
const FLAME_SWORDSMAN = id("Flame Swordsman");
const BATTLE_OX = id("Battle Ox"); // a Beast-Warrior
const LEFT_ARM = id("Left Arm of the Forbidden One");

// Each relic's duel script, as passives.script writes it for a run that owns only that relic.
const scripts = JSON.parse(
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    [
      "-B",
      "-c",
      "import sys,json;sys.path.insert(0,'game');import game_path;game_path.install();import passives\n" +
        "base={'curses':[],'challenge_level':0,'character':0}\n" +
        `print(json.dumps({k:passives.script(dict(base,artifacts=k.split('+') if k else []),telemetry=False) for k in ${JSON.stringify(KEYS)}}))`,
    ],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
const duel = await new MobileDuel([
  ...meta.cards,
  ...(meta.tokenCards || []),
]).init([
  json("android/web/public/engine-data.json"),
  json("android/web/public/scripts.json"),
]);
const fill = (code) => Array.from({ length: 40 }, () => code);
const onField = (code, p = 0) =>
  `Duel.MoveToField(Duel.CreateToken(${p},${code}),${p},${p},LOCATION_MZONE,POS_FACEUP_ATTACK,true)`;
// `setup` runs at the start of the first Draw Phase; `look(turn)` reads the field at each of player 0's Main Phase 1.
function play(
  key,
  {
    deck,
    enemy = fill(KURIBOH),
    setup = "",
    turns = 3,
    extra = [],
    plan = () => null,
    look = () => {},
  },
) {
  const hook = `local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetOperation(function(e) e:Reset() ${setup} end) Duel.RegisterEffect(s,0)`;
  duel.start(
    deck,
    enemy,
    START_LP,
    START_LP,
    5,
    5,
    extra,
    [],
    hook + "\n" + scripts[key],
  );
  const looked = new Set();
  for (
    let i = 0;
    i < 4000 && duel.pending && !duel.finished && duel.turn <= turns;
    i++
  ) {
    const m = duel.pending;
    if (
      m.type === M.SELECT_IDLECMD &&
      m.player === 0 &&
      !looked.has(duel.turn)
    ) {
      looked.add(duel.turn);
      look(duel.turn);
    }
    const own = plan(m);
    if (own) duel.respond(own);
    else if (m.type === M.SELECT_YESNO && m.player === 0)
      duel.respond({ type: R.SELECT_YESNO, yes: true }); // every optional relic effect is used
    else if (m.type === M.SELECT_IDLECMD)
      // The opponent goes to its Battle Phase and attacks with everything; player 0 never attacks.
      duel.respond({
        type: R.SELECT_IDLECMD,
        action:
          m.player === 1 && m.to_bp ? I.TO_BP : m.to_ep ? I.TO_EP : I.TO_BP,
        index: null,
      });
    else if (m.type === M.SELECT_BATTLECMD)
      duel.respond(
        m.attacks.length && m.player === 1
          ? { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 }
          : {
              type: R.SELECT_BATTLECMD,
              action: m.to_m2 ? B.TO_M2 : B.TO_EP,
              index: null,
            },
      );
    else duel.respond(duel.auto());
  }
  expect(duel.errors.filter((x) => String(x).trim())).toEqual([]);
}
const mine = (code, p = 0, loc = L.MZONE) =>
  duel
    .query(p, loc)
    .filter(Boolean)
    .filter((c) => c.code === code);

// Tribute Fusion (Rapid Morph): at player 0's first Main Phase, Special Summon Flame Swordsman by its relic procedure.
const tributeFusion = (m) => {
  if (m.type !== M.SELECT_IDLECMD || m.player !== 0) return null;
  const k = m.special_summons.findIndex((c) => c.code === FLAME_SWORDSMAN);
  return k < 0
    ? null
    : { type: R.SELECT_IDLECMD, action: I.SELECT_SPECIAL_SUMMON, index: k };
};
const swordsman = (key) => {
  play(key, {
    deck: fill(KURIBOH),
    extra: [FLAME_SWORDSMAN],
    setup: onField(MASAKI),
    turns: 1,
    plan: tributeFusion,
  });
  return [
    mine(FLAME_SWORDSMAN).map((c) => c.attack),
    mine(MASAKI, 0, L.GRAVE).length,
  ];
};

describe("Second set of Dec 24 relics in the core", () => {
  it("Revenge of the Mokey Mokey: a destroyed weak monster comes back with 3000 original ATK", () => {
    const after = (key) => {
      play(key, {
        deck: fill(KURIBOH),
        setup: [onField(MOKEY), onField(BEWD, 1)].join(" "),
        turns: 2,
      });
      return mine(MOKEY).map((c) => c.attack);
    };
    expect(after("")).toEqual([]);
    expect(after("revenge_of_the_mokey_mokey")).toEqual([3000]);
  });

  it("Blissfully Unaware: no battle damage from battles with weak monsters", () => {
    const lp = (key) => {
      play(key, {
        deck: fill(KURIBOH),
        setup: [onField(MOKEY), onField(BEWD, 1)].join(" "),
        turns: 2,
      });
      return duel.lp[0];
    };
    expect(lp("")).toBe(START_LP - (3000 - 300));
    expect(lp("blissfully_unaware")).toBe(START_LP);
  });

  it("The Weak United: a weak monster leaving the field brings one from the Deck with 3000 original ATK", () => {
    play("the_weak_united", {
      deck: fill(MOKEY),
      setup: [onField(MOKEY), onField(BEWD, 1)].join(" "),
      turns: 2,
    });
    expect(mine(MOKEY).map((c) => c.attack)).toContain(3000);
  });

  it("Rapid Morph: Tribute 1 material to Fusion Summon a Level 6 or lower Fusion Monster", () => {
    expect(swordsman("")).toEqual([[], 0]);
    expect(swordsman("rapid_morph")).toEqual([[1800], 1]);
  });

  it("Instant Morph: the material from the GY is equipped, half its original ATK", () => {
    expect(swordsman("rapid_morph+instant_morph")).toEqual([
      [1800 + 1100 / 2],
      0,
    ]);
  });

  it("Super Metamorphosis: +500, and GY monsters equipped with their full original ATK", () => {
    expect(swordsman("super_metamorphosis")).toEqual([[1800 + 500 + 1100], 0]);
  });

  it("Regenerating Limbs: a discarded Forbidden One piece brings another from the Deck", () => {
    let seen;
    const hand = (key) => {
      play(key, {
        deck: fill(LEFT_ARM),
        setup:
          "Duel.SendtoGrave(Duel.GetFieldGroup(0,LOCATION_HAND,0):GetFirst(),REASON_EFFECT|REASON_DISCARD)",
        turns: 1,
        look: () => (seen = duel.query(0, L.HAND).filter(Boolean).length),
      });
      return seen;
    };
    expect(hand("regenerating_limbs") - hand("")).toBe(1);
  });

  // The user, 2026-12-24 (Sonnybc's Discord ideas): both relics of Dec 9 count Beast-Warriors too.
  it("Territory: 2 Beast-Warriors weaken the opponent's Summoned monster", () => {
    const summoned = (oxen) => {
      play("territory", {
        deck: fill(KURIBOH),
        setup: [
          ...Array(oxen).fill(onField(BATTLE_OX)),
          `Duel.SpecialSummon(Duel.CreateToken(1,${BEWD}),0,1,1,false,false,POS_FACEUP_ATTACK)`,
        ].join(" "),
        turns: 1,
      });
      return mine(BEWD, 1).map((c) => c.attack);
    };
    expect(summoned(1)).toEqual([3000]);
    expect(summoned(2)).toEqual([2500]);
  });

  it("Apex Predator: 1 Beast-Warrior weakens the Summoned monster and gains its ATK by destroying it", () => {
    let weakened;
    play("apex_predator", {
      deck: fill(KURIBOH),
      setup: `${onField(BATTLE_OX)} Duel.SpecialSummon(Duel.CreateToken(1,${BEWD}),0,1,1,false,false,POS_FACEUP_ATTACK)`,
      turns: 2, // Blue-Eyes (3000 - 800) attacks Battle Ox (1700 + 500): both are destroyed, without damage.
      look: () => (weakened = mine(BEWD, 1).map((c) => c.attack)),
    });
    expect(weakened).toEqual([2200]);
    expect(mine(BEWD, 1)).toEqual([]);
    expect(duel.lp[0]).toBe(START_LP + 3000);
  });

  it("Banner of the Vanguard: a Normal Summoned Beast-Warrior brings another from the hand", () => {
    const oxen = (key) => {
      play(key, {
        deck: fill(BATTLE_OX),
        turns: 1,
        plan: (m) =>
          m.type === M.SELECT_IDLECMD && m.player === 0 && m.summons.length
            ? { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: 0 }
            : null,
      });
      return mine(BATTLE_OX).map((c) => c.attack);
    };
    expect(oxen("")).toEqual([1700]);
    expect(oxen("banner_of_the_vanguard")).toEqual([2200, 2200]);
  });

  it("Gun: the 1 in 10 win in your first Standby Phase names its own reason and animation", () => {
    const always = scripts.gun.replace("Duel.GetRandomNumber(1,10)==1", "true");
    expect(always).not.toBe(scripts.gun);
    scripts.always_gun = always;
    play("always_gun", { deck: fill(KURIBOH), turns: 1 });
    expect(duel.finished).toMatchObject({ player: 0, reason: 0x70 });
  });
});
