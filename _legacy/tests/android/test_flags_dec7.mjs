// flag Dec 7: rules / card / relic behaviour flags of the export flags-20261207 (build 0.2.53).
// 05f83c7b2d  The CPU's Relic Mirror copy of a relic flashed (and spent) the player's own relic: the relic cue now says
//             whose relic acted (duel.js), and a CPU copy pulses the opponent's relic strip (mobile.js, pulseRelic).
// a9b1a82b74  Name Changer's archetype was ignored by the hand/field stat forecasts (Necrovalley Throne on a "Gravekeeper's"
//             Gemini Elf): passives.py sends nameChanges, smart_policy setMatch reads it.
// b368f1b389  DNA Rewrite's Type was ignored by the forecasts of Type relics (Immortal Dark Magic): relicAttack/relicDefense
//             use statRace.
// 40302b26c6  Pandemonium asked "pay LP?" every Standby Phase (EFFECT_LPCOST_REPLACE yes/no); it is mandatory, so the engine
//             answers yes (duel.js advance).
// b050c8f311  Dark Spirit of the Silent ended all of Asura Priest's attacks; Asura Priest can still attack the others.
// 2c93f3aa5d  Under its own Skill Drain the CPU kept activating Tribe-Infecting Virus for nothing but the discard.
// 7b264baf7f  Randomized "the attacking monster's original ATK becomes 200" did nothing (nil handler in the block).
// 17b689cb43  Randomized "Special Summon 1 Spellcaster monster from your Deck" only took Level 2 or lower ones: the text
//             now says the Level / ATK limit the Lua checks (randomizer._type_filter).
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
import { compactLifeBursts } from "./web/lp-cue-burst.js";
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
// Two randomized cards made by randomizer.py (the dealt shells of Armor Exe and Apprentice Magician).
const randomCards = JSON.parse(
  py(
    `import randomizer as R
out=[]
for name,slot,frame,rand in json.loads(sys.argv[1]):
 card={'id':len(out)+191990000,'slot':slot,'kind':'monster' if slot.startswith('m_') else 'trap','frame':frame,'level':3,'race':'Warrior','attribute':'EARTH','atk':950,'defense':700,'name':name,'name_from':0,'art_from':0,'effects':[rand],'data_type':33 if slot.startswith('m_') else 4}
 out.append(card)
print(json.dumps([{'id':c['id'],'script':R._deal_script(c)} for c in out]))`,
    JSON.stringify([
      [
        "Test Attacked Shell",
        "m_main",
        "effect",
        {
          conds: [],
          costs: [],
          acts: [{ k: "opponent_attacker_base_atk_200" }],
          limits: [],
          others: [],
        },
      ],
      [
        "Test Spellcaster Call",
        "t_normal",
        "",
        {
          conds: [],
          costs: [],
          acts: [
            {
              k: "ss_filtered",
              kind: "monster",
              race: "Spellcaster",
              level_max: 2,
              zone: "deck",
              position: "facedown",
            },
          ],
          limits: [],
          others: [],
        },
      ],
    ]),
  ),
);
const RANDOM_ATTACKED = randomCards[0].id,
  RANDOM_CALL = randomCards[1].id;
const extraCards = [
  {
    id: RANDOM_ATTACKED,
    name: "Test Attacked Shell",
    data: {
      code: RANDOM_ATTACKED,
      alias: 0,
      setcodes: [],
      type: 33,
      level: 3,
      attribute: 1,
      race: "1",
      attack: 950,
      defense: 700,
      lscale: 0,
      rscale: 0,
      link_marker: 0,
    },
  },
  {
    id: RANDOM_CALL,
    name: "Test Spellcaster Call",
    data: {
      code: RANDOM_CALL,
      alias: 0,
      setcodes: [],
      type: 4,
      level: 0,
      attribute: 0,
      race: "0",
      attack: 0,
      defense: 0,
      lscale: 0,
      rscale: 0,
      link_marker: 0,
    },
  },
];
for (const [i, c] of extraCards.entries()) {
  data[c.id] = c.data;
  scripts[`c${c.id}.lua`] = randomCards[i].script;
}
scripts["randomizer.lua"] = fs.readFileSync(
  root + "data/randomizer/randomizer.lua",
  "utf8",
);
const allCards = [...meta.cards, ...(meta.tokenCards || []), ...extraCards],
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
const start = (body, lua = "", deck) => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body, deck) + lua, 0);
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
// Player 1 moves by hand: to the Battle Phase, then the attacks this test asks for.
const toBattle = (m) =>
  m.type === M.SELECT_IDLECMD
    ? { type: 1, action: m.to_bp ? 6 : 7, index: null }
    : passAll(m);
try {
  // 40302b26c6 Pandemonium: Shadowknight Archfiend pays nothing and nobody is asked.
  {
    start(
      add("Shadowknight Archfiend", 0, "MZONE", "FACEUP_ATTACK", 2) +
        add("Pandemonium", 1, "FZONE", "FACEUP"),
    );
    const asked = runTo(
      (m) =>
        m.type === M.SELECT_EFFECTYN ||
        m.type === M.SELECT_YESNO ||
        (m.type === M.SELECT_IDLECMD && m.player === 0 && duel.turn >= 3),
      passAll,
    );
    ok(
      asked?.type === M.SELECT_IDLECMD && duel.turn === 3,
      `no "pay LP?" question under Pandemonium (got ${asked?.type})`,
    );
    ok(
      duel.lp[0] === 8000 &&
        names(0, L.MZONE).includes("Shadowknight Archfiend"),
      `Shadowknight Archfiend stays without paying (LP ${duel.lp[0]})`,
    );
    // Without Pandemonium the maintenance is still paid.
    start(add("Shadowknight Archfiend", 0, "MZONE", "FACEUP_ATTACK", 2));
    runTo(
      (m) => m.type === M.SELECT_IDLECMD && m.player === 0 && duel.turn >= 3,
      (m) =>
        m.type === M.SELECT_EFFECTYN || m.type === M.SELECT_YESNO
          ? { type: m.type === M.SELECT_YESNO ? 3 : 2, yes: true }
          : passAll(m),
    );
    ok(
      duel.lp[0] < 8000 && (8000 - duel.lp[0]) % 900 === 0,
      `without Pandemonium the 900 LP is paid each Standby Phase (LP ${duel.lp[0]})`,
    );
  }
  // 05f83c7b2d: the relic cue carries whose relic acted; the burst keeps both players' pulses of one relic.
  {
    start("");
    duel.aiModifiers = {
      ...(duel.aiModifiers || {}),
      relicFeedback: Object.assign([], { 7: "solemn_relic" }),
    };
    duel.visuals = [];
    duel.onMessage({ type: M.HINT, hint_type: 2, player: 1, hint: 1800000007 });
    duel.onMessage({ type: M.HINT, hint_type: 2, player: 0, hint: 1800000007 });
    const cues = duel.visuals.filter((v) => v.kind === "relic");
    ok(
      cues.length === 2 && cues[0].player === 1 && cues[1].player === 0,
      `relic cues say whose relic acted (${JSON.stringify(cues)})`,
    );
    const lp = Array.from({ length: 8 }, (_, i) => ({
      kind: "lp",
      player: 0,
      amount: -100,
      before: 8000 - 100 * i,
    }));
    const burst = compactLifeBursts([...lp, cues[0], cues[1], cues[0]]);
    ok(
      burst.filter((c) => c.kind === "relic").length === 2,
      "a long cue run keeps one pulse per relic and player",
    );
    const mobile = fs.readFileSync(root + "android/web/mobile.js", "utf8"),
      feedback = fs.readFileSync(
        root + "android/web/selection-feedback.js",
        "utf8",
      );
    // Since 1329ad29 (Dec 12) one branch shows every relic's picture; the opponent's still pulses its own strip and never spends the player's.
    ok(
      /cue\.kind==='relic'\)\{const enemy=cue\.player===1,[\s\S]{0,600}?if\(!enemy&&onceRelic\(cue\.relic\)&&!relicUsed\(cue\.relic\)\)markRelicUsed\(cue\.relic\);pulseRelic\(app,cue\.relic,enemy\);return true\}/.test(
        mobile,
      ),
      "an opponent relic cue pulses the opponent strip and never spends the player's relic",
    );
    ok(
      /pulseRelic\(root,id,enemy=false\)/.test(feedback) &&
        feedback.includes("[data-enemy-relic]"),
      "pulseRelic finds the opponent relic strip",
    );
  }
  // a9b1a82b74 / b368f1b389: stat forecasts follow Name Changer and DNA Rewrite.
  {
    const ai = passive({
      artifacts: ["name_changer", "necrovalley_throne"],
      name_changes: [46],
    });
    const line = JSON.parse(ai.match(/-- SHADOW_RUN_AI (.*)/)[1]);
    ok(
      JSON.stringify(line.nameChanges) === "[[46],[]]",
      `passives send Name Changer's archetype (${JSON.stringify(line.nameChanges)})`,
    );
    start(
      add("Gemini Elf", 0, "HAND", "FACEDOWN") +
        add("Gemini Elf", 0, "MZONE", "FACEUP_ATTACK", 2),
      ai,
    );
    let s = smartContext(duel, 0, L);
    const hand = duel.query(0, L.HAND)[0],
      mon = duel.query(0, L.MZONE)[2];
    const has = (x, key) => x.relics.some((r) => r.key === key && r.atk > 0);
    ok(
      has(
        s.statSources({ ...hand, controller: 0, location: L.HAND }, 0),
        "necrovalley_throne",
      ),
      'a hand Gemini Elf named "Gravekeeper\'s" shows Necrovalley Throne',
    );
    ok(
      mon.attack === 2700 &&
        has(
          s.statSources({ ...mon, controller: 0, location: L.MZONE }, 0),
          "necrovalley_throne",
        ),
      `the field one gets +800 in the engine and the chip (${mon.attack})`,
    );
    ok(
      s.projectedAttack({ ...hand, controller: 0, location: L.HAND }) === 2700,
      "the hand forecast says 2700",
    );
    start(
      add("Mechanicalchaser", 0, "HAND", "FACEDOWN") +
        add("Mechanicalchaser", 0, "MZONE", "FACEUP_ATTACK", 2),
      passive({
        artifacts: ["dna_rewrite", "immortal_dark_magic"],
        monster_type: "Spellcaster",
      }),
    );
    s = smartContext(duel, 0, L);
    const h2 = duel.query(0, L.HAND)[0],
      m2 = duel.query(0, L.MZONE)[2];
    ok(
      has(
        s.statSources({ ...h2, controller: 0, location: L.HAND }, 0),
        "immortal_dark_magic",
      ),
      "DNA Rewrite Spellcaster: a hand Machine shows Immortal Dark Magic",
    );
    ok(
      s.projectedAttack({ ...h2, controller: 0, location: L.HAND }) ===
        m2.attack,
      `the hand forecast equals the field ATK (${m2.attack})`,
    );
  }
  // b050c8f311: Dark Spirit of the Silent on Asura Priest's first attack; Asura Priest attacks the other monster.
  {
    start(
      add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 1) +
        add("Celtic Guardian", 0, "MZONE", "FACEUP_ATTACK", 2) +
        add("Dark Spirit of the Silent", 0, "SZONE", "FACEDOWN", 2) +
        add("Asura Priest", 1, "MZONE", "FACEUP_ATTACK", 1) +
        add("Gemini Elf", 1, "MZONE", "FACEUP_ATTACK", 2),
    );
    let spirit = false,
      first = true;
    const b = runTo(
      (m) => m.player === 1 && m.type === M.SELECT_BATTLECMD && !first,
      (m) => {
        if (m.player === 1 && m.type === M.SELECT_BATTLECMD) {
          first = false;
          return {
            type: 0,
            action: 1,
            index: m.attacks.findIndex(
              (c) => duel.name(c.code) === "Asura Priest",
            ),
          };
        }
        if (m.player === 1 && m.type === M.SELECT_CARD && !spirit)
          return {
            type: 5,
            indicies: [
              m.selects.findIndex(
                (c) => duel.name(c.code) === "Blue-Eyes White Dragon",
              ),
            ],
          };
        if (m.player === 0 && m.type === M.SELECT_CHAIN && !spirit) {
          const i = m.selects.findIndex(
            (c) => duel.name(c.code) === "Dark Spirit of the Silent",
          );
          if (i >= 0) {
            spirit = true;
            return { type: 8, index: i };
          }
        }
        if (m.player === 0 && m.type === M.SELECT_CARD)
          return {
            type: 5,
            indicies: [
              m.selects.findIndex((c) => duel.name(c.code) === "Gemini Elf"),
            ],
          };
        return toBattle(m);
      },
    );
    ok(
      spirit && names(1, L.GRAVE).includes("Gemini Elf"),
      "Dark Spirit sent Gemini Elf into Blue-Eyes instead",
    );
    const i = b.attacks.findIndex((c) => duel.name(c.code) === "Asura Priest");
    ok(i >= 0, "Asura Priest can still attack");
    duel.respond({ type: 0, action: 1, index: i });
    const t = runTo((m) => m.player === 1 && m.type === M.SELECT_CARD, passAll);
    ok(
      t && t.selects.map((c) => duel.name(c.code)).join() === "Celtic Guardian",
      `only the monster it did not attack yet is offered (${t?.selects.map((c) => duel.name(c.code))})`,
    );
  }
  // 2c93f3aa5d: under its own Skill Drain the CPU does not activate a face-up Tribe-Infecting Virus.
  {
    start(
      add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 2) +
        add("Tribe-Infecting Virus", 1, "MZONE", "FACEUP_ATTACK", 2) +
        add("Skill Drain", 1, "SZONE", "FACEUP", 2) +
        add("Kuriboh", 1, "HAND", "FACEDOWN") +
        add("Kuriboh", 1, "HAND", "FACEDOWN"),
    );
    const m = runTo(
      (m) => m.player === 1 && m.type === M.SELECT_IDLECMD,
      passAll,
    );
    ok(
      m &&
        m.activates.some((c) => duel.name(c.code) === "Tribe-Infecting Virus"),
      "the negated Virus can still be activated",
    );
    const r = duel.auto(m);
    ok(
      !(
        r.action === 5 &&
        duel.name(m.activates[r.index].code) === "Tribe-Infecting Virus"
      ),
      "the CPU does not discard for a negated Tribe-Infecting Virus",
    );
    // Without Skill Drain it still destroys Blue-Eyes.
    start(
      add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 2) +
        add("Tribe-Infecting Virus", 1, "MZONE", "FACEUP_ATTACK", 2) +
        add("Kuriboh", 1, "HAND", "FACEDOWN") +
        add("Kuriboh", 1, "HAND", "FACEDOWN"),
    );
    const m2 = runTo(
        (m) => m.player === 1 && m.type === M.SELECT_IDLECMD,
        passAll,
      ),
      r2 = duel.auto(m2);
    ok(
      r2.action === 5 &&
        duel.name(m2.activates[r2.index].code) === "Tribe-Infecting Virus",
      "without Skill Drain the CPU uses the Virus",
    );
  }
  // 7b264baf7f: randomized "if this card is attacked, the attacking monster's original ATK becomes 200".
  {
    start(
      add(RANDOM_ATTACKED, 0, "MZONE", "FACEUP_ATTACK", 0) +
        add("Gemini Elf", 1, "MZONE", "FACEUP_ATTACK", 0),
    );
    const battles = [];
    const seen = duel.onMessage.bind(duel);
    duel.onMessage = (m) => {
      if (m.type === M.BATTLE) battles.push(m);
      return seen(m);
    };
    try {
      runTo(
        () => duel.turn >= 3 || battles.length > 0,
        (m) =>
          m.player === 1 && m.type === M.SELECT_BATTLECMD
            ? m.attacks.length
              ? { type: 0, action: 1, index: 0 }
              : { type: 0, action: 3, index: null }
            : toBattle(m),
      );
    } finally {
      duel.onMessage = seen;
    }
    ok(
      battles.length && battles[0].card.attack === 200,
      `the attacker is 200 ATK in the damage calculation (${battles[0]?.card.attack})`,
    );
    runTo(() => duel.turn >= 3, passAll);
    ok(
      names(1, L.GRAVE).includes("Gemini Elf") && duel.lp[1] === 7250,
      `Gemini Elf loses the battle (LP ${duel.lp[1]})`,
    );
  }
  // 17b689cb43: the Spellcaster call says its Level limit, and the engine keeps it.
  {
    const text = py(`import randomizer as R
print(R._fmt('Special Summon 1 {filter} from your {zone}{position}',{'k':'ss_filtered','kind':'monster','race':'Spellcaster','level_max':2,'zone':'deck','position':'facedown'},{'slot':'t_normal'}))`).trim();
    ok(
      text ===
        "Special Summon 1 Level 2 or lower Spellcaster monster from your Deck in face-down Defense Position",
      `the text says the Level (${text})`,
    );
    const atk = py(`import randomizer as R
print(R._type_filter({'race':'Warrior','attr':'EARTH','atk_max':1500}))`).trim();
    ok(
      atk === "EARTH Warrior monster with 1500 or less ATK",
      `an ATK limit is said too (${atk})`,
    );
    for (const [deck, can] of [
      ["Dark Magician", false],
      ["Old Vindictive Magician", true],
    ]) {
      start(add(RANDOM_CALL, 0, "SZONE", "FACEDOWN", 2), "", deck);
      runTo(
        (m) => m.player === 0 && m.type === M.SELECT_IDLECMD && duel.turn >= 3,
        passAll,
      );
      const m = duel.pending,
        i = m.activates.findIndex((c) => c.code === RANDOM_CALL);
      ok(
        i >= 0 === can,
        `${deck} in the Deck: ${can ? "can" : "cannot"} be called (Level 2 or lower only)`,
      );
    }
  }
  console.log(
    `PASS flags dec7: ${checks} checks (Pandemonium, relic cue owner, Name Changer/DNA Rewrite forecasts, Dark Spirit vs Asura Priest, negated Virus, randomized attacked/Spellcaster cards)`,
  );
} finally {
  try {
    duel.destroy();
  } catch {}
}
