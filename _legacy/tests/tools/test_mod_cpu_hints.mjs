// CPU hints from mods (cpu.json, user 2026-12-09): a mod tells the CPU how to play a card, without code. The hints go
// through the real merge (mod-merge.js patchEngineData -> data[id].cpu, mod-cpu.js) into headless CPU duels
// (duel.js MobileDuel), set up like the Mod Maker's "Test in a duel" (mod-test-duel.js): turn 3, our Main Phase 1, chosen
// hands and fields. Each case plays the same duel without and with the hint and checks the CPU played as told.
//   runtime/ai/node.exe tools/tests/test_mod_cpu_hints.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { patchEngineData, patchContent } from "../../android/web/mod-merge.js";
import { inspectMod } from "../../android/web/mod-format.js";
import { cpuHintProblems, modCpuHints } from "../../android/web/mod-cpu.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
import { MobileDuel, L } from "../../android/web/duel.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(WEB, f), "utf8"));
const content = readJson("content.json"),
  baseData = readJson("engine-data.json"),
  scripts = readJson("scripts.json");
const cards = [...content.cards, ...(content.tokenCards || [])];
const POT = 55144522,
  ELF = 69140098,
  GIANT = 76184692,
  HEART = 4031928,
  BLUE = 89631139,
  KURIBOH = 40640057,
  CELTIC = 91152256,
  SKULL = 70781052;
const enc = new TextEncoder();
async function modWith(cpu) {
  const files = new Map([
    [
      "mod.json",
      enc.encode(
        JSON.stringify({
          format: 1,
          id: "cpu-hints",
          name: "CPU hints",
          version: "1.0.0",
          author: "t",
        }),
      ),
    ],
    ["cpu.json", enc.encode(JSON.stringify(cpu))],
  ]);
  const info = await inspectMod(files);
  return { id: "cpu-hints", manifest: info.manifest, trusted: false, files };
}

// ---- The file: checked, merged, put on the duel data ----------------------------------------------------------------
{
  const bad = await modWith({
    cards: {
      [POT]: {
        activate: "sometimes",
        priority: 12,
        when: [{ k: "moon_phase" }],
        wings: true,
      },
      abc: {},
    },
    combos: [{ play: [] }],
    extra: 1,
  });
  const problems = cpuHintProblems([bad]);
  for (const re of [
    /activate "sometimes" is not one of/,
    /priority must be 1 to 10/,
    /"moon_phase" is not a condition/,
    /"wings" is not a CPU hint field/,
    /"abc" is not a card ID/,
    /combo 1: "play" must list/,
    /"extra" is not a cpu.json field/,
  ])
    assert.ok(
      problems.some((p) => re.test(p)),
      `problem ${re} reported:\n${problems.join("\n")}`,
    );
  // patchContent reports them with the mod's other problems (the Mod Manager and the Maker's test show them).
  const reported = [];
  patchContent(structuredClone({ cards: [], tokenCards: [] }), [bad], reported);
  assert.ok(
    reported.some((p) => /sometimes/.test(p)),
    "patchContent reports cpu.json problems",
  );
  // Two mods: the later one's fields win, the rest stay.
  const a = await modWith({
      cards: { [POT]: { activate: "never", targets: "weakest" } },
    }),
    b = await modWith({
      cards: { [POT]: { activate: "always", priority: 9 } },
    });
  const merged = modCpuHints([a, b]).cards.get(POT);
  assert.equal(merged.activate, "always");
  assert.equal(merged.targets, "weakest");
  assert.equal(merged.score, 116);
  const data = patchEngineData({ ...baseData }, [
    await modWith({
      cards: { [ELF]: { summon: "set" } },
      combos: [{ with: [CELTIC], play: [KURIBOH, POT] }],
    }),
  ]);
  assert.equal(data[ELF].cpu.summon, "set");
  assert.equal(data[KURIBOH].cpu.combos[0].play[1], POT);
  assert.equal(data[POT].cpu.combos.length, 1);
  assert.equal(
    baseData[ELF].cpu,
    undefined,
    "the game data object is not changed",
  );
}

// ---- Duels ------------------------------------------------------------------------------------------------------------
// scenario: mod-test-duel.js shape. Decks: the placed cards plus Blue-Eyes White Dragons (never summoned on an empty field).
async function duel(cpu, scenario, { until = 4 } = {}) {
  const data = cpu
    ? patchEngineData({ ...baseData }, [await modWith(cpu)])
    : baseData;
  const s = testDuelSetup(scenario, cards, 7);
  const deck = (side) => {
    const placed = [...side.hand, ...side.monsters, ...side.spells];
    return {
      main: [...placed, ...Array(40 - placed.length).fill(BLUE)],
      extra: side.deck.extra,
    };
  };
  const e = await new MobileDuel(cards).init([data, scripts]);
  const a = deck(s.you),
    b = deck(s.opponent);
  let state = e.start(
    a.main,
    b.main,
    8000,
    8000,
    0,
    7,
    a.extra,
    b.extra,
    s.lua,
    0,
  );
  e.replayRecord = null;
  // Every card that was on our field at some point, and the order of our plays (field codes, "a<code>" activations).
  const seen = new Set(),
    order = [],
    acted = new Set();
  for (let i = 0; i < 3000 && !state.finished && e.turn < until; i++) {
    state = e.respond(e.auto());
    for (const c of e.query(0, L.MZONE))
      if (c && !seen.has(c.code)) {
        seen.add(c.code);
        order.push(c.code);
      }
    for (const k of (e.activationCounts || new Map()).keys()) {
      const [, who, code] = k.split(":");
      if (who === "0" && !acted.has(code)) {
        acted.add(code);
        order.push("a" + code);
      }
    }
  }
  const field = e.query(0, L.MZONE).filter(Boolean),
    theirs = e.query(1, L.MZONE).filter(Boolean);
  const activated = (code) =>
    [...(e.activationCounts || new Map()).entries()]
      .filter(([k]) => k.endsWith(`:0:${code}`))
      .reduce((n, [, v]) => n + v, 0);
  const errors = e.errors.map(String).filter((x) => !/^\d+$/.test(x));
  const out = { field, theirs, seen, order, activated, errors, turn: e.turn };
  e.destroy();
  return out;
}
const side = (o = {}) => ({
  hand: [],
  monsters: [],
  spells: [],
  relics: [],
  lp: 8000,
  ...o,
});
const has = (list, code, pos) =>
  list.some((c) => c.code === code && (pos === undefined || c.position & pos));

// activate "never" on a game card the CPU always plays.
{
  const scenario = { you: side({ hand: [POT] }), opponent: side() };
  const plain = await duel(null, scenario),
    never = await duel({ cards: { [POT]: { activate: "never" } } }, scenario);
  assert.deepEqual(plain.errors, []);
  assert.deepEqual(never.errors, []);
  assert.ok(
    plain.activated(POT) > 0,
    "without a hint the CPU activates Pot of Greed",
  );
  assert.equal(
    never.activated(POT),
    0,
    'activate "never": Pot of Greed stays in hand',
  );
}
// activate "when": only while the opponent controls a monster.
{
  const hint = {
    cards: {
      [POT]: { activate: "when", when: [{ k: "opp_monsters", min: 1 }] },
    },
  };
  const empty = await duel(hint, {
    you: side({ hand: [POT] }),
    opponent: side(),
  });
  const guarded = await duel(hint, {
    you: side({ hand: [POT] }),
    opponent: side({ monsters: [KURIBOH] }),
  });
  assert.equal(empty.activated(POT), 0, '"when" not met: held');
  assert.ok(guarded.activated(POT) > 0, '"when" met: activated');
  const not = await duel(
    {
      cards: {
        [POT]: {
          activate: "when",
          when: [{ k: "opp_monsters", min: 1, not: true }],
        },
      },
    },
    { you: side({ hand: [POT] }), opponent: side({ monsters: [KURIBOH] }) },
  );
  assert.equal(not.activated(POT), 0, '"not" turns the condition around');
}
// summon "set" and keep.
{
  const scenario = { you: side({ hand: [ELF] }), opponent: side() };
  const plain = await duel(null, scenario),
    set = await duel({ cards: { [ELF]: { summon: "set" } } }, scenario),
    kept = await duel({ cards: { [ELF]: { keep: true } } }, scenario);
  assert.ok(
    has(plain.field, ELF, 1),
    "without a hint Gemini Elf is summoned in Attack Position",
  );
  assert.ok(
    has(set.field, ELF, 8) && !has(set.field, ELF, 1),
    'summon "set": Gemini Elf is Set',
  );
  assert.ok(!has(kept.field, ELF), "keep: Gemini Elf stays in hand");
}
// targets: Change of Heart takes the weakest or the strongest monster as told.
{
  const scenario = {
    you: side({ hand: [HEART] }),
    opponent: side({ monsters: [BLUE, KURIBOH] }),
  };
  const weak = await duel(
    { cards: { [HEART]: { activate: "always", targets: "weakest" } } },
    scenario,
    { until: 4 },
  );
  const strong = await duel(
    { cards: { [HEART]: { activate: "always", targets: "strongest" } } },
    scenario,
    { until: 4 },
  );
  assert.deepEqual(weak.errors, []);
  assert.ok(
    weak.activated(HEART) > 0 && strong.activated(HEART) > 0,
    'activate "always": Change of Heart is played',
  );
  // Taken for our turn (it goes back at the End Phase): Kuriboh (weakest) or Blue-Eyes (strongest) was on our field.
  assert.ok(
    weak.seen.has(KURIBOH) && !weak.seen.has(BLUE),
    `"weakest": Kuriboh taken (${[...weak.seen]})`,
  );
  assert.ok(
    strong.seen.has(BLUE) && !strong.seen.has(KURIBOH),
    `"strongest": Blue-Eyes taken (${[...strong.seen]})`,
  );
}
// A combo line: with Celtic Guardian on our field, play Hitotsu-Me Giant, then Pot of Greed. Without it the CPU draws with
// Pot of Greed first and summons the stronger Gemini Elf.
{
  const scenario = {
    you: side({ hand: [ELF, GIANT, POT], monsters: [CELTIC] }),
    opponent: side(),
  };
  const plain = await duel(null, scenario),
    combo = await duel(
      { combos: [{ name: "Giant first", with: [CELTIC], play: [GIANT, POT] }] },
      scenario,
    );
  assert.deepEqual(combo.errors, []);
  assert.ok(
    !plain.order.includes(GIANT) ||
      plain.order.indexOf("a" + POT) < plain.order.indexOf(GIANT),
    `without the combo: not Giant then Pot (${plain.order})`,
  );
  const g = combo.order.indexOf(CELTIC) >= 0 ? combo.order.indexOf(GIANT) : -1,
    a = combo.order.indexOf("a" + POT);
  assert.ok(
    g >= 0 && a > g,
    `with the combo: Giant summoned, then Pot of Greed (${combo.order})`,
  );
  assert.ok(!has(combo.field, ELF), "the Normal Summon went to the Giant");
}
// fodder: Summoned Skull's Tribute. Celtic Guardian is the cheaper one; "never" keeps it, so Gemini Elf goes.
{
  const scenario = {
    you: side({ hand: [SKULL], monsters: [CELTIC, ELF] }),
    opponent: side(),
  };
  const plain = await duel(null, scenario),
    kept = await duel({ cards: { [CELTIC]: { fodder: "never" } } }, scenario);
  assert.ok(
    has(plain.field, SKULL) &&
      has(plain.field, ELF) &&
      !has(plain.field, CELTIC),
    `without a hint the weaker Celtic Guardian is Tributed (${plain.field.map((c) => c.code)})`,
  );
  assert.ok(
    has(kept.field, SKULL) && has(kept.field, CELTIC) && !has(kept.field, ELF),
    `fodder "never": Celtic Guardian kept (${kept.field.map((c) => c.code)})`,
  );
  const first = await duel({ cards: { [ELF]: { fodder: "first" } } }, scenario);
  assert.ok(
    has(first.field, SKULL) &&
      has(first.field, CELTIC) &&
      !has(first.field, ELF),
    `fodder "first": Gemini Elf Tributed first (${first.field.map((c) => c.code)})`,
  );
}
// attack_it / remove_it: how the CPU treats a card the other side controls face-up (Sairox, Discord: the CPU attacked Yubel
// as a 0/0). Gemini Elf attacks their Kuriboh unless Kuriboh says "never"; Change of Heart takes Kuriboh, not Blue-Eyes,
// when Blue-Eyes says remove_it "never".
{
  const scenario = {
    you: side({ monsters: [ELF] }),
    opponent: side({ monsters: [KURIBOH] }),
  };
  const plain = await duel(null, scenario),
    spared = await duel(
      { cards: { [KURIBOH]: { attack_it: "never" } } },
      scenario,
    );
  assert.deepEqual(spared.errors, []);
  assert.ok(
    !has(plain.theirs, KURIBOH),
    "without a hint Gemini Elf destroys Kuriboh",
  );
  assert.ok(
    has(spared.theirs, KURIBOH),
    'attack_it "never": Kuriboh is not attacked',
  );
  const kept = await duel(
    {
      cards: {
        [HEART]: { activate: "always" },
        [BLUE]: { remove_it: "never" },
      },
    },
    {
      you: side({ hand: [HEART] }),
      opponent: side({ monsters: [BLUE, KURIBOH] }),
    },
  );
  assert.ok(
    kept.activated(HEART) > 0 && kept.seen.has(KURIBOH) && !kept.seen.has(BLUE),
    `remove_it "never": Kuriboh taken (${[...kept.seen]})`,
  );
  const bad = cpuHintProblems([
    await modWith({ cards: { [KURIBOH]: { attack_it: "sometimes" } } }),
  ]);
  assert.ok(
    bad.some((p) => /attack_it "sometimes" is not one of/.test(p)),
    bad.join("\n"),
  );
}
// No hint anywhere: the CPU's decisions are the game's own (cpu-hints.js returns the policy unchanged).
{
  const { cpuHints } = await import("../../android/web/cpu-hints.js");
  const api = { setAllowed: () => 1 };
  assert.equal(cpuHints({ e: { data: baseData } }).wrap(api), api);
}
console.log("mod CPU hints OK");
