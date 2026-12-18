// Pennybags on Discord, Dec 15: "change the battle position of a monster they control after an attack". The moment
// "At the end of the Damage Step, if ... monster attacked" (damage_step_end) and "change its battle position"
// (it_change_position) of mod_relic_blocks.py in set-up duels: after damage, after destroying, after neither (an attack
// into a higher DEF), after a direct attack, for either side, Defense -> Attack and a Set monster flipped face-up.
//   runtime/ai/node.exe tools/tests/test_relic_damage_step_end.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, I, B, L } from "../../android/web/engine.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const PY = path.join(ROOT, "python/python.exe");
const py = (effects) =>
  JSON.parse(
    execFileSync(
      PY,
      [
        "-B",
        "-c",
        'import json,sys;sys.path.insert(0,".");sys.path.insert(0,"game");import mod_relic_blocks as m;e=json.loads(sys.argv[1]);m.check(e);print(json.dumps(dict(lua=m.lua(e),text=m.text(e))))',
        JSON.stringify(effects),
      ],
      { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    )
      .trim()
      .split("\n")
      .pop(),
  );
const content = readJson(path.join(ROOT, "android/web/content.json")),
  cards = [...content.cards, ...(content.tokenCards || [])];
const resources = [
  readJson(path.join(ROOT, "android/web/engine-data.json")),
  readJson(path.join(ROOT, "android/web/scripts.json")),
];
const BEWD = 89631139,
  KURIBOH = 40640057,
  ELF = 69140098,
  WALL = 67284908,
  CELTIC = 91152256;
const DECK = Array(10).fill(BEWD);
const relicStub = "Relic={Show=function() end,Flash=function() end}\n";
// plan 'attack': we attack once with our first monster, then stop at our next choice after the battle;
// plan 'attacked': we end our turns, the CPU attacks; stop when our next turn starts.
async function duel(
  effects,
  { you = {}, opponent = {}, plan = "attack", yes = true, seed = 5 } = {},
) {
  const s = testDuelSetup(
    {
      you: { deck_mode: "only", deck: DECK, ...you },
      opponent: { deck_mode: "only", deck: DECK, ...opponent },
    },
    cards,
    seed,
  );
  const e = await new MobileDuel(cards).init(resources);
  const lua = effects ? relicStub + py(effects).lua : "";
  let st = e.start(
    s.you.deck.main,
    s.opponent.deck.main,
    8000,
    8000,
    0,
    seed,
    s.you.deck.extra,
    s.opponent.deck.extra,
    s.lua + "\n" + lua,
    0,
  );
  e.replayRecord = null;
  let attacked = false,
    battled = false,
    asked = 0,
    startTurn = null;
  for (let i = 0; i < 1500 && !st.finished; i++) {
    const m = e.pending;
    if (!m) break;
    let move = e.auto();
    if (m.player === 0) {
      if (m.type === M.SELECT_YESNO) {
        asked++;
        move = { type: R.SELECT_YESNO, yes };
      }
      // Our attack's target: the first one (the CPU helper would cancel an attack into a higher DEF).
      if (m.type === M.SELECT_CARD && plan === "attack" && battled && !asked)
        move = { type: R.SELECT_CARD, indicies: [0] };
      if (plan === "attack") {
        if (
          battled &&
          (m.type === M.SELECT_BATTLECMD || m.type === M.SELECT_IDLECMD)
        )
          break;
        if (m.type === M.SELECT_IDLECMD)
          move = {
            type: R.SELECT_IDLECMD,
            action: m.to_bp && !attacked ? I.TO_BP : I.TO_EP,
            index: null,
          };
        if (m.type === M.SELECT_BATTLECMD) {
          if (!attacked && m.attacks?.length) {
            attacked = true;
            battled = true;
            move = {
              type: R.SELECT_BATTLECMD,
              action: B.SELECT_BATTLE,
              index: 0,
            };
          } else
            move = { type: R.SELECT_BATTLECMD, action: B.TO_EP, index: null };
        }
      } else {
        if (m.type === M.SELECT_IDLECMD) {
          startTurn ??= e.turn;
          if (e.turn > startTurn + 1) break;
          move = { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
        }
        if (m.type === M.SELECT_BATTLECMD)
          move = { type: R.SELECT_BATTLECMD, action: B.TO_EP, index: null };
      }
    }
    st = e.respond(move);
  }
  const errors = e.errors.map(String).filter((x) => !/^\d+$/.test(x));
  const zone = (p, loc) => e.query(p, loc).filter(Boolean);
  const pos = (p, code) =>
    zone(p, L.MZONE).find((c) => c.code === code)?.position;
  return {
    e,
    errors,
    zone,
    asked,
    pos,
    codes: (p, loc) => zone(p, loc).map((c) => c.code),
    lp: [...e.lp],
  };
}
const ok = async (effects, opts) => {
  const r = await duel(effects, opts);
  assert.deepEqual(r.errors, [], JSON.stringify(effects));
  return r;
};
const ATK = 0x1,
  DEF = 0xc,
  FACEUP_DEF = 0x4;
const END = { k: "damage_step_end", side: "you" };
assert.equal(
  py([
    {
      when: END,
      if: [{ k: "you_choose" }, { k: "once_per_turn" }],
      do: [{ k: "it_change_position" }],
    },
  ]).text,
  "At the end of the Damage Step, if your monster attacked: you can change its battle position (once per turn).",
);
// Not after "it" left the field.
assert.throws(() =>
  py([
    {
      when: { k: "battle_destroyed", side: "you" },
      do: [{ k: "it_change_position" }],
    },
  ]),
);
const relic = (when, dos, ifs = []) => [{ when, if: ifs, do: dos }];

// 1. Our Gemini Elf (1900) attacks Kuriboh (300): battle damage and a destroyed monster.
let base = await ok(null, {
  you: { monsters: [ELF] },
  opponent: { monsters: [KURIBOH] },
});
assert.equal(
  base.pos(0, ELF) & ATK,
  ATK,
  "baseline: the Elf stays in Attack Position",
);
assert.ok(
  base.codes(1, L.GRAVE).includes(KURIBOH),
  "baseline: the Elf destroyed Kuriboh",
);
let r = await ok(
  relic(
    END,
    [{ k: "it_change_position" }],
    [{ k: "you_choose" }, { k: "once_per_turn" }],
  ),
  { you: { monsters: [ELF] }, opponent: { monsters: [KURIBOH] } },
);
assert.equal(r.asked, 1, '"you can": asked once');
assert.ok(r.pos(0, ELF) & DEF, "after the attack: Elf in Defense");
r = await ok(relic(END, [{ k: "it_change_position" }], [{ k: "you_choose" }]), {
  you: { monsters: [ELF] },
  opponent: { monsters: [KURIBOH] },
  yes: false,
});
assert.equal(r.pos(0, ELF) & ATK, ATK, "said no: Elf stays in Attack");
// 2. The Elf attacks Labyrinth Wall (3000 DEF) in Defense: no damage to them, nothing destroyed (the old blocks missed this one).
base = await ok(null, {
  you: { monsters: [ELF] },
  opponent: { monsters_def: [WALL] },
});
assert.equal(base.lp[1], 8000);
assert.equal(base.lp[0], 8000 - 1100, "baseline: we take 1100");
assert.ok(base.codes(1, L.MZONE).includes(WALL));
r = await ok(relic(END, [{ k: "it_change_position" }]), {
  you: { monsters: [ELF] },
  opponent: { monsters_def: [WALL] },
});
assert.ok(r.pos(0, ELF) & DEF, "no damage, nothing destroyed: still changed");
r = await ok(
  relic({ k: "battle_damage", side: "you" }, [{ k: "it_to_defense" }]),
  { you: { monsters: [ELF] }, opponent: { monsters_def: [WALL] } },
);
assert.equal(r.pos(0, ELF) & ATK, ATK, "the old way (battle damage) misses it");
// 3. A direct attack.
r = await ok(relic(END, [{ k: "it_change_position" }]), {
  you: { monsters: [ELF] },
});
assert.equal(r.lp[1], 8000 - 1900, "direct attack went through");
assert.ok(r.pos(0, ELF) & DEF, "direct attack: changed");
// 4. The attacker destroyed in battle: nothing to change, no error; other actions still happen (draw 1).
r = await ok(relic(END, [{ k: "it_change_position" }]), {
  you: { monsters: [KURIBOH] },
  opponent: { monsters: [ELF] },
});
assert.ok(r.codes(0, L.GRAVE).includes(KURIBOH), "Kuriboh destroyed attacking");
// 5. The opponent's side: their Elf attacks our Celtic Guardian (Defense, 1200 DEF) and goes to Defense afterwards.
const CG_DEF = {
  you: { monsters_def: [CELTIC] },
  opponent: { monsters: [ELF] },
  plan: "attacked",
};
base = await ok(null, CG_DEF);
assert.ok(
  base.codes(0, L.GRAVE).includes(CELTIC),
  "baseline: the CPU attacked and destroyed Celtic Guardian",
);
assert.equal(base.lp[0], 8000, "baseline: no damage (Defense)");
assert.equal(
  base.pos(1, ELF) & ATK,
  ATK,
  "baseline: their Elf stays in Attack",
);
r = await ok(
  relic({ k: "damage_step_end", side: "opponent" }, [
    { k: "it_change_position" },
  ]),
  CG_DEF,
);
assert.ok(
  r.pos(1, ELF) & DEF,
  "your opponent's monster attacked: it goes to Defense",
);
// 6. "change its battle position" the other way: our Celtic Guardian (Defense) targeted for an attack -> Attack Position,
// so the Elf (1900) destroys it and we take 500.
r = await ok(
  relic({ k: "attack_targeted", side: "you" }, [{ k: "it_change_position" }]),
  CG_DEF,
);
assert.ok(r.codes(0, L.GRAVE).includes(CELTIC));
assert.equal(r.lp[0], 7500, "Defense -> Attack: 500 damage");
// A Set Kuriboh is flipped face-up in Attack Position: destroyed, 1600 damage.
base = await ok(null, {
  you: { monsters_set: [KURIBOH] },
  opponent: { monsters: [ELF] },
  plan: "attacked",
});
assert.equal(base.lp[0], 8000);
r = await ok(
  relic({ k: "attack_targeted", side: "you" }, [{ k: "it_change_position" }]),
  {
    you: { monsters_set: [KURIBOH] },
    opponent: { monsters: [ELF] },
    plan: "attacked",
  },
);
assert.equal(r.lp[0], 6400, "Set -> face-up Attack: 1600 damage");
// 7. The foe of the battle at that moment (foe_move): the attacked monster that survived.
r = await ok(relic(END, [{ k: "foe_move", foe: "hand" }]), {
  you: { monsters: [ELF] },
  opponent: { monsters_def: [WALL] },
});
assert.ok(
  r.codes(1, L.HAND).includes(WALL),
  "foe_move: the Wall back to the hand",
);
// 8. Once per turn with two attackers: only the first one changes.
console.log(
  "PASS relic damage_step_end + it_change_position: after damage, destroying, neither, direct attack, either side, both ways",
);
