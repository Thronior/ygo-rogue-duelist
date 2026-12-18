// The core's "which way to Normal Summon" question always answers (Discord 2026-12-16, Windows app 0.2.63: Yami Yugi's
// run stuck on "Choose effect: Normal Summon / Effect 2"; tapping only marked an option and waited for a ✓ the player
// never found, and Continue came back to the same question).
//  1. An extra Normal Summon without a description (the mod relic block's "extra_normal_summon", a randomized card's
//     extra Tribute Summon): the question is [Normal Summon, Additional Normal Summon], named by prompt-sources.js,
//     known as a summon question (duel.js summonAsk), so mobile.js answers on the first tap with no Confirm button.
//     Choosing the extra Summon summons the monster.
//  2. Continue: replaying the saved answers comes back to the same question, still known as a summon question.
//  3. A Summon procedure without a description (a randomized card's no-Tribute rule): named by its card, answered on the
//     first tap, and it summons without Tributes.
//  4. An effect's own option question (Poison of the Old Man) is still an effect choice with Confirm.
//   runtime/ai/node.exe android/test_summon_way_question_dec16.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, L } from "./web/duel.js";
import { optionChoices } from "./web/effect-chooser.js";
import { systemStrings } from "./web/system-strings.js";
import { isCoinCall } from "./web/time-wizard-wheel.js";
import { SUMMON_WAY_HINT } from "./web/prompt-sources.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  WEB = path.join(ROOT, "android", "web");
const read = (n) => JSON.parse(fs.readFileSync(path.join(WEB, n), "utf8"));
const meta = read("content.json"),
  data = read("engine-data.json"),
  scripts = read("scripts.json");
const all = [...meta.cards, ...meta.tokenCards],
  byId = new Map(all.map((c) => [c.id, c])),
  byName = new Map(all.map((c) => [c.name, c.id]));
const engine = await new MobileDuel(all).init([data, { ...scripts }]);
const DM = byName.get("Giant Soldier of Stone"),
  DMG = byName.get("Dark Magician Girl"),
  ELF = byName.get("Mystical Elf");

// ---- mobile.js's own functions, on the engine above
const src = fs.readFileSync(path.join(WEB, "mobile.js"), "utf8");
function fn(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  let depth = 0;
  for (let i = src.indexOf("{", src.indexOf(")", start)); i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && !--depth) return src.slice(start, i + 1);
  }
}
const line = (start) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, start);
  return src.slice(i, src.indexOf("\n", i));
};
const env = {
  engine,
  M,
  content: meta,
  esc: (s) => String(s ?? ""),
  systemStrings,
  optionChoices,
  isCoinCall,
  tr: (x) => x,
  card: (c) => byId.get(Number(c)),
  localCardText: () => null,
};
const ui = new Function(
  ...Object.keys(env),
  `${line("const yesNoOption=")}\n${line("const summonWayChoice=")}\n${line("let optionMemo=")}\n${fn("chooserContext")}\n${fn("optionInfo")}\n${fn("summonWayLabel")}\nreturn {summonWayChoice,summonWayLabel,optionInfo};`,
)(...Object.values(env));
// The tap: an option question that is not a summon way waits for Confirm (stageChoice's reviewEffect), and the Confirm
// button is drawn for it; a summon way answers at once and gets none.
assert.match(
  src,
  /const summonWay=summonWayChoice\(m\);\s*const reviewEffect=!summonWay&&/,
  "stageChoice answers a summon way on the first tap",
);
assert.match(
  src,
  /m\.type===M\.SELECT_OPTION&&m\.options\.length>1&&!summonWayChoice\(m\)&&!yesNoOption\(m\)\)controls=duelConfirm/,
  "and draws no Confirm for it",
);
assert.match(
  src,
  /summonWayChoice\(m\)\?`Choose how to \$\{/,
  'the prompt asks how to Summon, not "Choose effect"',
);
const labels = (m) => m.options.map((v) => ui.summonWayLabel(v));

// Turn 1: Normal Summon Giant Soldier of Stone (not a Spellcaster, so no question). Turn 3: Normal Summon Dark Magician Girl (1 Tribute), stopping at the question.
const deck = Array.from({ length: 40 }, (_, i) => (i % 2 ? DMG : DM)); // drawn from the end, unshuffled: both in every hand
function play(passive, { answers = [], stopAt = true } = {}) {
  engine.start(
    deck,
    Array(40).fill(ELF),
    8000,
    8000,
    5,
    7,
    [],
    [],
    "-- SHADOW_RUN_RNG 2\n" + passive,
    5,
  );
  const record = [],
    answer = (r) => {
      record.push(r);
      engine.respond(r);
    };
  for (const r of answers) answer(r);
  for (let i = 0; i < 400 && !engine.finished && engine.turn < 5; i++) {
    const m = engine.pending;
    if (!m) break;
    if (m.player === 0 && m.type === M.SELECT_OPTION && stopAt)
      return { m, record };
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      const want = engine.turn === 1 ? DM : engine.turn === 3 ? DMG : 0,
        k =
          want &&
          engine.query(0, L.MZONE).filter(Boolean).length <
            (engine.turn === 1 ? 1 : 3)
            ? m.summons.findIndex(
                (s) => s.code === want && s.location === L.HAND,
              )
            : -1;
      answer(
        k >= 0
          ? { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: k }
          : { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null },
      );
      continue;
    }
    if (m.player === 1 && m.type === M.SELECT_IDLECMD) {
      answer({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      continue;
    }
    answer(engine.auto(m));
  }
  return { m: null, record };
}
const onField = (code) =>
  engine.query(0, L.MZONE).filter((c) => c?.code === code).length;

// ---- 1. An extra Normal Summon with no description, as the mod relic block writes it (Spellcasters).
const extra = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_EXTRA_SUMMON_COUNT) e:SetTargetRange(LOCATION_HAND+LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsRace(RACE_SPELLCASTER) end) Duel.RegisterEffect(e,0) end`;
let { m, record } = play(extra);
assert.ok(m, "the question came: " + engine.errors.slice(0, 2).join(" / "));
assert.equal(engine.turn, 3, "on turn 3, for Dark Magician Girl");
assert.deepEqual(
  m.options.map(Number),
  [1, 91],
  'the core asks: the turn\'s Normal Summon or the extra one, now named (it was 0, "Effect 2")',
);
assert.deepEqual(
  { ...engine.summonAsk },
  { player: 0, code: DMG, set: false },
  "duel.js knows a Summon of Dark Magician Girl asks it",
);
assert.equal(
  ui.summonWayChoice(m),
  true,
  "a summon way: answered on the first tap, no Confirm",
);
assert.equal(ui.optionInfo(m), null, "not drawn as an effect choice");
assert.deepEqual(labels(m), ["Normal Summon", "Additional Normal Summon"]);
// Before the fix: the same question with an unnamed option, outside the summon context, was an effect choice.
{
  const ask = engine.summonAsk;
  engine.summonAsk = null;
  assert.equal(
    ui.summonWayChoice({ type: M.SELECT_OPTION, player: 0, options: [1, 0] }),
    false,
    '(the old check alone: [Normal Summon, ""] was an effect choice)',
  );
  assert.equal(
    ui.summonWayChoice(m),
    true,
    "the extra Normal Summon reads as a summon way by its name too (an effect's own Duel.Summon)",
  );
  engine.summonAsk = ask;
}
// ---- 2. Continue: the saved answers lead back to the same question, still a summon way.
{
  const saved = record.slice(),
    again = play(extra, { answers: saved, stopAt: true });
  assert.ok(
    again.m && again.record.length === saved.length,
    "Continue comes back to the question with no further answers",
  );
  assert.deepEqual(again.m.options.map(Number), [1, 91]);
  assert.equal(
    ui.summonWayChoice(again.m),
    true,
    "and it still answers on the first tap",
  );
  m = again.m;
}
// The extra Normal Summon: Tribute Giant Soldier of Stone, Dark Magician Girl is summoned.
engine.respond({ type: R.SELECT_OPTION, index: 1 });
assert.ok(
  [M.SELECT_TRIBUTE, M.SELECT_CARD].includes(engine.pending?.type),
  "the Tribute is asked next",
);
for (
  let i = 0;
  i < 20 &&
  engine.pending?.player === 0 &&
  engine.pending.type !== M.SELECT_IDLECMD;
  i++
)
  engine.respond(engine.auto(engine.pending));
assert.equal(
  onField(DMG),
  1,
  "Dark Magician Girl was Normal Summoned with the extra Summon",
);
assert.equal(engine.summonAsk, null, "and the summon question is over");
assert.equal(engine.pending?.type, M.SELECT_IDLECMD, "and the duel goes on");

// ---- 3. A Summon procedure with no description (a randomized card's no-Tribute rule) on Dark Magician Girl.
const proc = `do local function give(c) local e=Effect.CreateEffect(c) e:SetType(EFFECT_TYPE_SINGLE) e:SetProperty(EFFECT_FLAG_CANNOT_DISABLE+EFFECT_FLAG_UNCOPYABLE) e:SetCode(EFFECT_SUMMON_PROC)
 e:SetCondition(function(se,sc,minc) if sc==nil then return true end return minc==0 and Duel.GetLocationCount(sc:GetControler(),LOCATION_MZONE)>0 end) c:RegisterEffect(e) end
 local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_STARTUP) s:SetOperation(function() for c in Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_HAND|LOCATION_DECK,0,nil,${DMG}):Iter() do give(c) end end) Duel.RegisterEffect(s,0) end`;
({ m } = play(proc));
assert.ok(
  m && engine.turn === 3,
  "the procedure question came on turn 3: " +
    engine.errors.slice(0, 2).join(" / "),
);
assert.deepEqual(
  m.options.map(Number),
  [1, SUMMON_WAY_HINT + DMG],
  "the usual Tribute Summon or the procedure, named by its card",
);
assert.equal(
  engine.description(m.options[1]),
  "Normal Summon (Dark Magician Girl)",
);
assert.equal(ui.summonWayChoice(m), true, "answered on the first tap");
assert.deepEqual(labels(m), [
  "Normal Summon",
  "Normal Summon (Dark Magician Girl)",
]);
engine.respond({ type: R.SELECT_OPTION, index: 1 });
for (
  let i = 0;
  i < 20 &&
  engine.pending?.player === 0 &&
  engine.pending.type !== M.SELECT_IDLECMD;
  i++
)
  engine.respond(engine.auto(engine.pending));
assert.equal(
  onField(DMG),
  1,
  "Dark Magician Girl was summoned by the procedure",
);
assert.equal(onField(DM), 1, "with no Tribute");

// ---- 4. An effect's own option question stays an effect choice.
{
  const poison = byName.get("Poison of the Old Man");
  engine.start(
    Array(40).fill(poison),
    Array(40).fill(ELF),
    8000,
    8000,
    5,
    7,
    [],
    [],
    "-- SHADOW_RUN_RNG 2",
    5,
  );
  let q = null;
  for (let i = 0; i < 300 && !engine.finished; i++) {
    const p = engine.pending;
    if (!p) break;
    if (p.player === 0 && p.type === M.SELECT_OPTION) {
      q = p;
      break;
    }
    if (p.player === 0 && p.type === M.SELECT_IDLECMD) {
      const a = p.activates.findIndex((x) => x.code === poison);
      engine.respond(
        a >= 0
          ? { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: a }
          : { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null },
      );
      continue;
    }
    engine.respond(engine.auto(p));
  }
  assert.ok(q, "Poison of the Old Man asks");
  assert.equal(engine.summonAsk, null);
  assert.equal(
    ui.summonWayChoice(q),
    false,
    "an effect choice, with its texts and Confirm",
  );
}

console.log(
  "PASS summon way question: an unnamed extra Normal Summon and an unnamed procedure are named, answered on the first tap, still known after Continue, and summon; effect options keep Confirm",
);
