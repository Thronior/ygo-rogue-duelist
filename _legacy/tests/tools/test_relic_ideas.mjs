// 100 relic ideas made of blocks (user, Dec 12: "think of 100 creative relic ideas ... for those that wouldn't be
// possible add more blocks so that it would be possible"): tools/relic_ideas.py checks every recipe; here all of them run
// in CPU duels for each owner without a Lua error, and the blocks added for them do what their text says in real duels.
//   runtime/ai/node.exe tools/tests/test_relic_ideas.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, I, B, L } from "../../android/web/engine.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
import { shuffleCPUDeck } from "../../android/web/cpu-deck-model.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const PY = path.join(ROOT, "python/python.exe");
const python = (code) =>
  execFileSync(PY, ["-B", "-c", code], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 26,
    stdio: ["ignore", "pipe", "pipe"],
  })
    .trim()
    .split("\n")
    .pop();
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
const refused = (effects) => {
  try {
    py(effects);
    return false;
  } catch {
    return true;
  }
};

// ---- Every idea passes the checks, and their Lua runs through CPU duels for both owners -------------------------------
const ideas = JSON.parse(
  execFileSync(PY, ["-B", "tools/relic_ideas.py", "--json"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 26,
  })
    .trim()
    .split("\n")
    .pop(),
);
assert.equal(ideas.length, 100);
assert.ok(
  ideas.filter((x) => x.new.length).length >= 30,
  "about a third needed new blocks",
);
const all = JSON.parse(
  python(
    'import json,sys;sys.path.insert(0,".");sys.path.insert(0,"game");sys.path.insert(0,"tools");import relic_ideas as r,mod_relic_blocks as m;' +
      "print(json.dumps([m.lua(b,o) for o in (0,1) for _,b in r.IDEAS]))",
  ),
);
const relicStub = "Relic={Show=function() end,Flash=function() end}\n";
{
  const cards = readJson(path.join(ROOT, "data/era-cards.json"));
  const resources = [
    readJson(path.join(WEB, "engine-data.json")),
    readJson(path.join(WEB, "scripts.json")),
  ];
  const ydk = (file) => {
    const d = { main: [], extra: [] };
    let s = null;
    for (const l of fs
      .readFileSync(path.join(ROOT, "data/decks", file), "utf8")
      .split(/\r?\n/)
      .map((x) => x.trim())) {
      if (l === "#main" || l === "#extra") s = l.slice(1);
      else if (l.startsWith("!")) s = null;
      else if (s && /^\d+$/.test(l)) d[s].push(Number(l));
    }
    return d;
  };
  const decks = [ydk("bonz-tier-1.ydk"), ydk("espa-roba-tier-1.ydk")];
  // Each half: the 100 relics for one player (a relic's Lua is the same for each owner, so both at once doubles each).
  let turns = 0;
  for (const [seed, lua] of [
    [3, all.slice(0, 100)],
    [11, all.slice(100)],
    [19, all.slice(0, 100)],
  ]) {
    const duel = await new MobileDuel(cards).init(resources);
    const main = decks.map((d, i) => shuffleCPUDeck(d.main, seed, i));
    let state = duel.start(
      main[0],
      main[1],
      8000,
      8000,
      5,
      seed,
      decks[0].extra,
      decks[1].extra,
      relicStub + lua.join("\n"),
      5,
    );
    for (let i = 0; i < 5000 && !state.finished; i++)
      state = duel.respond(duel.auto());
    assert.deepEqual(
      duel.errors.map(String).filter((e) => !/^\d+$/.test(e)),
      [],
      `seed ${seed}: the 100 relics run without a Lua error`,
    );
    turns += duel.turn || 0;
    duel.destroy?.();
  }
  assert.ok(turns >= 6, `the duels went on for several turns (${turns})`);
}

// ---- The new blocks in set-up duels (as the Mod Maker's "Test in a duel") ---------------------------------------------
const content = readJson(path.join(WEB, "content.json")),
  cards = [...content.cards, ...(content.tokenCards || [])];
const resources = [
  readJson(path.join(WEB, "engine-data.json")),
  readJson(path.join(WEB, "scripts.json")),
];
const BEWD = 89631139,
  KURIBOH = 40640057,
  ELF = 69140098,
  DM = 46986414,
  CELTIC = 91152256;
const DECK = [BEWD, BEWD, BEWD, BEWD, BEWD, BEWD, BEWD, BEWD, BEWD, BEWD];
const turn3 = (list) =>
  list.map((x) =>
    ["main_phase", "turn_start", "standby"].includes(x.when?.k)
      ? { ...x, if: [{ k: "turn_at_least", n: 3 }, ...(x.if || [])] }
      : x,
  );
// plan: 'idle' stops at our first choice on turn 3; 'summon' Normal Summons the first monster we can, then stops;
// 'attacked' ends turn 3 and lets the opponent (CPU) play turn 4, up to our turn 5.
async function duel(
  effects,
  { you = {}, opponent = {}, lp = [8000, 8000], plan = "idle", seed = 5 } = {},
) {
  const s = testDuelSetup(
    { you: { deck_mode: "only", deck: DECK, ...you }, opponent },
    cards,
    seed,
  );
  const e = await new MobileDuel(cards).init(resources);
  const lua = effects ? relicStub + py(turn3(effects)).lua : "";
  let st = e.start(
    s.you.deck.main,
    s.opponent.deck.main,
    lp[0],
    lp[1],
    0,
    seed,
    s.you.deck.extra,
    s.opponent.deck.extra,
    s.lua + "\n" + lua,
    0,
  );
  e.replayRecord = null;
  let summoned = false,
    ended = false;
  for (let i = 0; i < 800 && !st.finished; i++) {
    const m = e.pending;
    if (!m) break;
    let move = e.auto();
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      if (
        plan === "idle" ||
        (plan === "summon" && summoned) ||
        (plan === "attacked" && ended)
      )
        break;
      if (plan === "summon") {
        if (!m.summons?.length) break;
        move = { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: 0 };
        summoned = true;
      } else {
        move = { type: R.SELECT_IDLECMD, action: I.TO_EP };
        ended = true;
      }
    }
    if (m.player === 0 && m.type === M.SELECT_BATTLECMD && plan === "attacked")
      move = { type: R.SELECT_BATTLECMD, action: B.TO_EP, index: null };
    st = e.respond(move);
  }
  const errors = e.errors.map(String).filter((x) => !/^\d+$/.test(x));
  const zone = (p, loc) => e.query(p, loc).filter(Boolean);
  return {
    e,
    errors,
    zone,
    codes: (p, loc) => zone(p, loc).map((c) => c.code),
    lp: [...e.lp],
  };
}
const ok = async (effects, opts) => {
  const r = await duel(effects, opts);
  assert.deepEqual(r.errors, [], JSON.stringify(effects));
  return r;
};
const ATTACKED = {
  you: { monsters: [KURIBOH] },
  opponent: { monsters: [ELF] },
  plan: "attacked",
};
const OPP_ATTACKS = { k: "attack_declared", side: "opponent" };

// Without a relic, the opponent's Gemini Elf (1900) attacks our Kuriboh (300) in Attack Position: Kuriboh is destroyed and
// we take 1600 (and more if the opponent's new monster then attacks directly).
const base = await ok(null, ATTACKED);
assert.ok(
  base.codes(0, L.GRAVE).includes(KURIBOH) &&
    !base.codes(1, L.GRAVE).includes(ELF),
  "baseline: the Elf destroys Kuriboh",
);
const taken = 8000 - base.lp[0];
assert.ok(
  taken >= 1600,
  `baseline damage ${taken} (Kuriboh in Attack Position, maybe a direct attack after)`,
);
// Mirror Shield: the attacker ("it") is destroyed.
let r = await ok(
  [{ when: OPP_ATTACKS, do: [{ k: "it_move", dest: "destroy" }] }],
  ATTACKED,
);
assert.ok(
  r.codes(1, L.GRAVE).includes(ELF) && !r.codes(0, L.GRAVE).includes(KURIBOH),
  "it_move destroy: the attacker",
);
// Lightning Rod: only an attacker with 2500 or more ATK (the Elf has 1900), and with 1500.
r = await ok(
  [
    {
      when: OPP_ATTACKS,
      if: [{ k: "it_atk_at_least", n: 2500 }],
      do: [{ k: "it_move", dest: "destroy" }],
    },
  ],
  ATTACKED,
);
assert.ok(
  !r.codes(1, L.GRAVE).includes(ELF),
  "it_atk_at_least 2500: not the Elf",
);
// A Gemini monster on the field is a Normal Monster (official rules), so the Elf is "Normal", not "Effect".
r = await ok(
  [
    {
      when: OPP_ATTACKS,
      if: [
        { k: "it_atk_at_least", n: 1500 },
        { k: "it_is", monster: "kind:normal" },
      ],
      do: [{ k: "it_move", dest: "banish" }],
    },
  ],
  ATTACKED,
);
assert.ok(
  r.codes(1, L.REMOVED).includes(ELF),
  "it_atk_at_least 1500 and it_is Normal: banished",
);
r = await ok(
  [
    {
      when: OPP_ATTACKS,
      if: [{ k: "it_is", monster: "kind:effect" }],
      do: [{ k: "it_move", dest: "banish" }],
    },
  ],
  ATTACKED,
);
assert.ok(
  !r.codes(1, L.REMOVED).includes(ELF),
  "it_is Effect: not the Elf on the field",
);
// Hunter's Mark at the attack: the Elf drops to 200 ATK and loses to Kuriboh.
r = await ok(
  [{ when: OPP_ATTACKS, do: [{ k: "it_lose_atk", n: 1700 }] }],
  ATTACKED,
);
assert.ok(
  r.codes(1, L.GRAVE).includes(ELF) && !r.codes(0, L.GRAVE).includes(KURIBOH),
  "it_lose_atk",
);
// Kuriboh destroyed by battle: the opposing monster destroyed (Pyre), damage equal to its ATK, it comes back.
r = await ok(
  [
    {
      when: { k: "battle_destroyed", side: "you" },
      do: [
        { k: "foe_move", foe: "destroy" },
        { k: "it_damage", mult: "equal" },
      ],
    },
  ],
  ATTACKED,
);
assert.ok(r.codes(1, L.GRAVE).includes(ELF), "foe_move destroy");
assert.equal(r.lp[1], 7700, "it_damage: Kuriboh's 300 ATK");
r = await ok(
  [
    {
      when: { k: "battle_destroyed", side: "you" },
      do: [{ k: "it_move", dest: "summon" }],
    },
  ],
  ATTACKED,
);
assert.ok(
  r.codes(0, L.MZONE).includes(KURIBOH),
  "it_move summon: Kuriboh back",
);
// Celtic Guardian (1400) rather than Kuriboh, which we would discard from the hand against the next attack.
{
  const celtic = { ...ATTACKED, you: { monsters: [CELTIC] } },
    before = await ok(null, celtic);
  r = await ok(
    [
      {
        when: { k: "battle_destroyed", side: "you" },
        do: [
          { k: "it_move", dest: "add_hand" },
          { k: "it_gain_lp", mult: "double" },
        ],
      },
    ],
    celtic,
  );
  assert.ok(r.codes(0, L.HAND).includes(CELTIC), "it_move add_hand");
  assert.equal(r.lp[0], before.lp[0] + 2800, "it_gain_lp double: 2800");
}
// The Elf destroys a monster by battle: it gains 100 ATK (Level Up from the other side).
r = await ok(
  [
    {
      when: { k: "destroys_by_battle", side: "opponent" },
      do: [{ k: "it_gain_atk", n: 100 }],
    },
  ],
  ATTACKED,
);
assert.equal(
  r.zone(1, L.MZONE).find((c) => c.code === ELF)?.attack,
  2000,
  "destroys_by_battle: it is the Elf",
);
{
  // Battle damage amounts: we get it back, or deal it, or take double.
  r = await ok(
    [
      {
        when: { k: "battle_damage", side: "opponent" },
        do: [{ k: "gain_lp_event", mult: "equal" }],
      },
    ],
    ATTACKED,
  );
  assert.equal(r.lp[0], 8000, "gain_lp_event");
  r = await ok(
    [
      {
        when: { k: "damage_taken" },
        do: [{ k: "damage_event", mult: "half" }],
      },
    ],
    ATTACKED,
  );
  assert.equal(r.lp[1], 8000 - taken / 2, "damage_event half");
  r = await ok(
    [{ when: { k: "always" }, do: [{ k: "double_battle_damage_taken" }] }],
    ATTACKED,
  );
  assert.equal(r.lp[0], 8000 - 2 * taken, "double_battle_damage_taken");
}
// At our Main Phase 1: ATK for each card in hand, LP difference, effect damage doubled, hand refreshed.
r = await ok(
  [
    {
      when: { k: "always" },
      do: [
        { k: "boost_atk_per", n: 100, count: "hand", monster: "kind:normal" },
      ],
    },
  ],
  { you: { monsters: [DM], hand: [KURIBOH, KURIBOH] } },
);
const hand = r.codes(0, L.HAND).length;
assert.equal(
  r.zone(0, L.MZONE).find((c) => c.code === DM)?.attack,
  2500 + 100 * hand,
  "boost_atk_per hand (Dark Magician is a Normal Monster)",
);
r = await ok(
  [
    {
      when: { k: "always" },
      do: [{ k: "weaken_atk_per", n: 100, count: "monster" }],
    },
  ],
  { you: { monsters: [DM, KURIBOH] }, opponent: { monsters: [ELF] } },
);
assert.equal(
  r.zone(1, L.MZONE).find((c) => c.code === ELF)?.attack,
  1700,
  "weaken_atk_per: 2 monsters",
);
r = await ok(
  [
    {
      when: { k: "main_phase", whose: "you" },
      do: [{ k: "gain_lp_difference" }],
    },
  ],
  { lp: [4000, 8000] },
);
assert.equal(r.lp[0], 6000, "gain_lp_difference");
r = await ok([
  { when: { k: "always" }, do: [{ k: "double_effect_damage" }] },
  { when: { k: "main_phase", whose: "you" }, do: [{ k: "damage", n: 500 }] },
]);
assert.equal(r.lp[1], 7000, "double_effect_damage");
{
  const before = await ok(null, { you: { hand: [KURIBOH, DM, CELTIC] } });
  r = await ok(
    [{ when: { k: "main_phase", whose: "you" }, do: [{ k: "hand_refresh" }] }],
    { you: { hand: [KURIBOH, DM, CELTIC] } },
  );
  assert.equal(
    r.codes(0, L.HAND).length,
    before.codes(0, L.HAND).length,
    "hand_refresh: as many cards",
  );
  assert.equal(
    r.codes(0, L.DECK).length,
    before.codes(0, L.DECK).length,
    "hand_refresh: the Deck as big",
  );
}
// Our Normal Summon: a copy from the Deck, and "it" kinds.
r = await ok(
  [
    {
      when: { k: "normal_summon", side: "you" },
      do: [{ k: "it_copy_from_deck" }],
    },
  ],
  { you: { hand: [CELTIC], deck: [CELTIC, ...DECK] }, plan: "summon" },
);
assert.equal(
  r.codes(0, L.MZONE).filter((c) => c === CELTIC).length,
  2,
  "it_copy_from_deck",
);
r = await ok(
  [
    {
      when: { k: "summon", side: "you" },
      if: [{ k: "it_level_at_least", n: 5 }],
      do: [{ k: "draw", n: 1 }],
    },
  ],
  { you: { hand: [CELTIC] }, plan: "summon" },
);
const noDraw = r.codes(0, L.HAND).length;
r = await ok(
  [
    {
      when: { k: "summon", side: "you" },
      if: [{ k: "it_level_at_least", n: 4 }],
      do: [{ k: "draw", n: 1 }],
    },
  ],
  { you: { hand: [CELTIC] }, plan: "summon" },
);
assert.equal(
  r.codes(0, L.HAND).length,
  noDraw + 1,
  "it_level_at_least: Celtic Guardian is Level 4",
);
r = await ok(
  [
    {
      when: { k: "summon", side: "you" },
      do: [{ k: "it_to_defense" }, { k: "it_negate" }],
    },
  ],
  { you: { hand: [CELTIC] }, plan: "summon" },
);
assert.ok(
  r.zone(0, L.MZONE).find((c) => c.code === CELTIC)?.position & 0xc,
  "it_to_defense",
);
// A coin toss and a die roll: over several duels both outcomes happen.
const outcomes = new Set();
for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const x = await ok(
    [
      {
        when: { k: "main_phase", whose: "you" },
        if: [{ k: "coin_heads" }],
        do: [{ k: "draw", n: 1 }],
      },
    ],
    { seed, you: { hand: [KURIBOH] } },
  );
  const y = await ok(null, { seed, you: { hand: [KURIBOH] } });
  outcomes.add(x.codes(0, L.HAND).length - y.codes(0, L.HAND).length);
}
assert.deepEqual([...outcomes].sort(), [0, 1], "heads draws, tails does not");
const dice = new Set();
for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const x = await ok(
    [
      {
        when: { k: "main_phase", whose: "you" },
        if: [{ k: "dice_at_least", n: 4 }],
        do: [{ k: "damage", n: 100 }],
      },
    ],
    { seed },
  );
  dice.add(x.lp[1]);
}
assert.deepEqual(
  [...dice].sort(),
  [7900, 8000],
  "a high roll deals the damage, a low one does not",
);
// The checks: "it" needs a moment with it, field-only blocks not after it left, coins not in lasting effects...
for (const bad of [
  [{ when: { k: "standby" }, do: [{ k: "it_move", dest: "destroy" }] }],
  [{ when: { k: "destroyed" }, do: [{ k: "it_negate" }] }],
  [{ when: { k: "destroyed" }, do: [{ k: "it_move", dest: "destroy" }] }],
  [{ when: OPP_ATTACKS, do: [{ k: "it_move", dest: "summon" }] }],
  [{ when: { k: "standby" }, do: [{ k: "foe_move" }] }],
  [{ when: { k: "lp_gained" }, do: [{ k: "gain_lp_event" }] }],
  [{ when: { k: "opponent_damaged" }, do: [{ k: "damage_event" }] }],
  [
    {
      when: { k: "always" },
      if: [{ k: "coin_heads" }],
      do: [{ k: "boost_atk", n: 100 }],
    },
  ],
  [
    {
      when: { k: "duel_won" },
      if: [{ k: "dice_at_least", n: 3 }],
      do: [{ k: "gain_coins", n: 5 }],
    },
  ],
  [
    {
      when: { k: "always" },
      do: [{ k: "boost_atk", n: 100, monster: "kind:nope" }],
    },
  ],
  [
    {
      when: { k: "always" },
      do: [{ k: "boost_atk_per", n: 100, count: "nope" }],
    },
  ],
])
  assert.ok(refused(bad), "refused: " + JSON.stringify(bad));
console.log(
  `PASS relic ideas: 100 ideas checked (${ideas.filter((x) => !x.new.length).length} possible before), all in CPU duels for both owners, and the new blocks in duels`,
);
