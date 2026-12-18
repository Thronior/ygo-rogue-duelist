// Card blocks and named-card blocks in mod relics (user, Dec 12: "add a lot more blocks to the relic maker, reuse a lot
// of the card blocks"; "a block that allows modders to decide which card is searched specifically. One for from the
// field, one for from the grave, ... the deck ... the fusion deck ... the hand"; "relics that trigger also pop up their
// relic image on screen always"). Real duels set up like the Mod Maker's "Test in a duel" (turn 3, our Main Phase 1),
// with relics that act at the start of turn 3's Main Phase 1.
//   runtime/ai/node.exe tools/tests/test_mod_relic_card_blocks.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, L } from "../../android/web/engine.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const content = readJson(path.join(WEB, "content.json")),
  cards = [...content.cards, ...(content.tokenCards || [])];
const resources = [
  readJson(path.join(WEB, "engine-data.json")),
  readJson(path.join(WEB, "scripts.json")),
];
const DM = 46986414,
  BEWD = 89631139,
  THOUSAND_DRAGON = 41462083,
  HOLE = 53129443,
  KURIBOH = 40640057,
  CELTIC = 91152256;
const py = (effects, code = "") =>
  JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      [
        "-B",
        "-c",
        'import json,sys;sys.path.insert(0,".");sys.path.insert(0,"game");import mod_relic_blocks as m;e=json.loads(sys.argv[1]);' +
          (code ||
            "m.check(e);print(json.dumps(dict(lua=m.lua(e),text=m.text(e))))"),
        JSON.stringify(effects),
      ],
      { cwd: ROOT, encoding: "utf8" },
    )
      .trim()
      .split("\n")
      .pop(),
  );
const refused = (effects) => {
  try {
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      [
        "-B",
        "-c",
        'import json,sys;sys.path.insert(0,".");sys.path.insert(0,"game");import mod_relic_blocks as m;m.check(json.loads(sys.argv[1]))',
        JSON.stringify(effects),
      ],
      { cwd: ROOT, stdio: "pipe" },
    );
    return false;
  } catch {
    return true;
  }
};
const MAIN = { k: "main_phase", whose: "you" };
// The test duel plays turn 3 normally, so the relic acts at the start of its Main Phase 1, before our first choice.
// Show/Flash are what passives.py gives a mod relic (mod_hooks.relic_block); here they leave a message to count.
// answer(m): our answer to a prompt, or undefined for the default one. effects null: no relic. Turn 1 (ours) is skipped by
// the test set-up but still has a Main Phase 1, so each effect also waits for turn 3.
async function duel(effects, you, opponent = {}, answer = () => undefined) {
  effects =
    effects &&
    effects.map((x) =>
      x.when?.k === "always"
        ? x
        : { ...x, if: [{ k: "turn_at_least", n: 3 }, ...(x.if || [])] },
    );
  const s = testDuelSetup(
    { you: { deck_mode: "only", ...you }, opponent },
    cards,
    5,
  );
  const e = await new MobileDuel(cards).init(resources);
  const relic = effects
    ? 'Relic={Show=function() Debug.Message("SHOW") end,Flash=function() Debug.Message("FLASH") end}\n' +
      py(effects).lua
    : "";
  let st = e.start(
    s.you.deck.main,
    s.opponent.deck.main,
    8000,
    8000,
    0,
    5,
    s.you.deck.extra,
    s.opponent.deck.extra,
    s.lua + "\n" + relic,
    0,
  );
  e.replayRecord = null;
  for (let i = 0; i < 600 && !st.finished; i++) {
    const m = e.pending;
    if (!m || (m.type === M.SELECT_IDLECMD && m.player === 0)) break;
    st = e.respond((m.player === 0 ? answer(m, e) : undefined) ?? e.auto());
  }
  const msgs = e.errors.map(String);
  return {
    e,
    errors: msgs.filter(
      (x) => !/^\d+$/.test(x) && !["SHOW", "FLASH"].includes(x),
    ),
    shown: msgs.filter((x) => x === "SHOW").length,
    flashed: msgs.filter((x) => x === "FLASH").length,
    zone: (p, loc) =>
      e
        .query(p, loc)
        .filter(Boolean)
        .map((c) => c.code),
    idle: e.pending?.type === M.SELECT_IDLECMD,
  };
}
const DECK = [BEWD, BEWD, BEWD, BEWD, BEWD, BEWD, BEWD, BEWD, BEWD, BEWD];
const baseline = await duel(null, { hand: [KURIBOH], deck: DECK });

// Texts: card blocks speak as on a card; the named blocks say where from and to; "you choose to" offers it.
const t = py([
  {
    when: MAIN,
    if: [{ k: "you_choose" }, { k: "c:main1" }],
    do: [
      { k: "c:draw", n: 1 },
      { k: "named_from_gy", to: "hand", card: "Dark Magician" },
    ],
  },
]).text;
assert.equal(
  t,
  'At the start of your Main Phase 1: if it is your Main Phase 1, you can draw 1 card, then add 1 "Dark Magician" from your GY to your hand.',
);
assert.equal(
  py([
    {
      when: MAIN,
      do: [{ k: "named_from_extra", to: "summon", card: "Thousand Dragon" }],
    },
  ]).text,
  'At the start of your Main Phase 1: Special Summon 1 "Thousand Dragon" from your Extra Deck, ignoring its Summoning conditions.',
);
assert.match(
  py([{ when: MAIN, do: [{ k: "c:destroy_mon" }] }]).text,
  /^At the start of your Main Phase 1: target 1 monster.*; destroy (it|that target)\.$/,
);
// Checks: a card block the list does not have, a card block as a moment, a "to" that place cannot use.
assert.ok(
  refused([{ when: MAIN, do: [{ k: "c:not_a_block" }] }]),
  "unknown card block refused",
);
assert.ok(
  refused([{ when: { k: "c:draw" }, do: [{ k: "draw", n: 1 }] }]),
  "a card block is not a moment",
);
assert.ok(
  refused([
    {
      when: MAIN,
      do: [{ k: "named_from_field", to: "summon", card: "Dark Magician" }],
    },
  ]),
  "field -> summon is not offered",
);
assert.ok(
  refused([{ do: [{ k: "c:draw", n: 1 }] }]),
  "a card action cannot be always active",
);
assert.ok(
  !refused([
    {
      when: MAIN,
      do: [{ k: "named_from_banished", to: "deck", card: "Dark Magician" }],
    },
  ]),
);

// Card action: draw 2, with the relic's picture shown once.
{
  const r = await duel(
    [{ when: MAIN, if: [{ k: "c:main1" }], do: [{ k: "c:draw", n: 2 }] }],
    { hand: [KURIBOH], deck: DECK },
  );
  assert.deepEqual(r.errors, []);
  assert.ok(r.idle);
  assert.equal(
    r.zone(0, L.HAND).length,
    baseline.zone(0, L.HAND).length + 2,
    "drew 2 more by the relic",
  );
  assert.ok(r.shown >= 1 && r.flashed >= 1, "the relic showed its picture");
}
// A card condition that is false stops it.
{
  const r = await duel(
    [
      {
        when: MAIN,
        if: [{ k: "c:opp_lp_above", n: 9000 }],
        do: [{ k: "c:draw", n: 2 }],
      },
    ],
    { hand: [KURIBOH], deck: DECK },
  );
  assert.deepEqual(r.errors, []);
  assert.equal(
    r.zone(0, L.HAND).length,
    baseline.zone(0, L.HAND).length,
    "only the turn draw",
  );
  assert.equal(r.shown, 0, "no picture when it does not act");
}
// A targeting card action: destroy the opponent's monster.
{
  const r = await duel(
    [{ when: MAIN, do: [{ k: "c:destroy_mon" }] }],
    { deck: DECK },
    { monsters: [BEWD] },
  );
  assert.deepEqual(r.errors, []);
  assert.ok(
    !r.zone(1, L.MZONE).includes(BEWD),
    "the opponent's Blue-Eyes was destroyed",
  );
}
// A card action that makes a lasting effect (owned by the off-field stand-in): monsters you control lose/gain ATK.
{
  const r = await duel(
    [{ when: MAIN, do: [{ k: "c:atk_down", n: 500 }] }],
    { deck: DECK },
    { monsters: [BEWD] },
  );
  assert.deepEqual(r.errors, []);
  const bewd = r.e.query(1, L.MZONE).find((c) => c?.code === BEWD);
  assert.ok(
    !bewd || bewd.attack < 3000,
    `atk_down changed an ATK (${bewd?.attack})`,
  );
}
// Named cards from every place.
const NAMED = [
  [
    "named_from_deck",
    "hand",
    { deck: [DM, ...DECK] },
    (r) => r.zone(0, L.HAND).includes(DM),
  ],
  [
    "named_from_deck",
    "summon",
    { deck: [DM, ...DECK] },
    (r) => r.zone(0, L.MZONE).includes(DM),
  ],
  [
    "named_from_hand",
    "summon",
    { hand: [DM], deck: DECK },
    (r) => r.zone(0, L.MZONE).includes(DM),
  ],
  [
    "named_from_gy",
    "summon",
    { gy: [DM], deck: DECK },
    (r) => r.zone(0, L.MZONE).includes(DM),
  ],
  [
    "named_from_gy",
    "hand",
    { gy: [DM], deck: DECK },
    (r) => r.zone(0, L.HAND).includes(DM),
  ],
  [
    "named_from_banished",
    "hand",
    { banished: [DM], deck: DECK },
    (r) => r.zone(0, L.HAND).includes(DM),
  ],
  [
    "named_from_field",
    "gy",
    { monsters: [DM], deck: DECK },
    (r) => r.zone(0, L.GRAVE).includes(DM),
  ],
  [
    "named_from_hand",
    "banish",
    { hand: [DM], deck: DECK },
    (r) => r.zone(0, L.REMOVED).includes(DM),
  ],
  [
    "named_from_extra",
    "summon",
    { hand: [THOUSAND_DRAGON], deck: DECK },
    (r) => r.zone(0, L.MZONE).includes(THOUSAND_DRAGON),
  ],
];
for (const [k, to, you, ok] of NAMED) {
  const card = k === "named_from_extra" ? "Thousand Dragon" : "Dark Magician";
  const r = await duel(
    [{ when: MAIN, if: [{ k: "once_per_duel" }], do: [{ k, to, card }] }],
    you,
  );
  assert.deepEqual(r.errors, [], `${k} ${to}`);
  assert.ok(ok(r), `${k} -> ${to}`);
}
// "You choose to": a "no" does nothing, a "yes" acts; the picture shows before the question.
{
  const no = await duel(
    [
      {
        when: MAIN,
        if: [{ k: "you_choose" }],
        do: [{ k: "named_from_deck", to: "hand", card: "Dark Magician" }],
      },
    ],
    { deck: [DM, ...DECK] },
    {},
    (m) =>
      m.type === M.SELECT_YESNO
        ? { type: R.SELECT_YESNO, yes: false }
        : undefined,
  );
  assert.deepEqual(no.errors, []);
  assert.ok(!no.zone(0, L.HAND).includes(DM), "no: nothing happened");
  assert.ok(no.shown >= 1, "the picture shows when it asks");
  const yes = await duel(
    [
      {
        when: MAIN,
        if: [{ k: "you_choose" }],
        do: [{ k: "named_from_deck", to: "hand", card: "Dark Magician" }],
      },
    ],
    { deck: [DM, ...DECK] },
    {},
    (m) =>
      m.type === M.SELECT_YESNO
        ? { type: R.SELECT_YESNO, yes: true }
        : undefined,
  );
  assert.deepEqual(yes.errors, []);
  assert.ok(yes.zone(0, L.HAND).includes(DM), "yes: Dark Magician added");
}
// More basic blocks (user, Dec 12: "add more blocks that you think make sense, are basic enough").
const SPELLCASTER = 46986414;
const basic = async (effects, you, opponent = {}) => {
  const r = await duel(effects, you, opponent);
  assert.deepEqual(r.errors, [], JSON.stringify(effects));
  return r;
};
{
  let r = await basic(
    [{ when: MAIN, do: [{ k: "destroy_choose" }] }],
    { deck: DECK },
    { monsters: [BEWD] },
  );
  assert.ok(!r.zone(1, L.MZONE).includes(BEWD), "destroy_choose");
  r = await basic(
    [{ when: MAIN, do: [{ k: "destroy_highest_atk" }] }],
    { deck: DECK },
    { monsters: [BEWD, KURIBOH] },
  );
  assert.ok(
    !r.zone(1, L.MZONE).includes(BEWD) && r.zone(1, L.MZONE).includes(KURIBOH),
    "destroy_highest_atk takes the strongest",
  );
  r = await basic([{ when: MAIN, do: [{ k: "token", n: 2 }] }], { deck: DECK });
  assert.equal(
    r.zone(0, L.MZONE).filter((c) => c === 73915052).length,
    2,
    "2 Tokens",
  );
  r = await basic([{ when: MAIN, do: [{ k: "draw_until", n: 6 }] }], {
    hand: [KURIBOH],
    deck: DECK,
  });
  assert.equal(r.zone(0, L.HAND).length, 6, "draw until 6");
  r = await basic(
    [{ when: MAIN, do: [{ k: "search_choose", monster: "Spellcaster" }] }],
    { deck: [DM, ...DECK] },
  );
  assert.ok(
    r.zone(0, L.HAND).includes(SPELLCASTER),
    "search_choose: a Spellcaster",
  );
  r = await basic([{ when: MAIN, do: [{ k: "revive_choose" }] }], {
    gy: [DM],
    deck: DECK,
  });
  assert.ok(r.zone(0, L.MZONE).includes(DM), "revive_choose");
  r = await basic([{ when: MAIN, do: [{ k: "boost_atk_turn", n: 300 }] }], {
    monsters: [DM],
    deck: DECK,
  });
  assert.equal(
    r.e.query(0, L.MZONE).find((c) => c?.code === DM)?.attack,
    2800,
    "gain 300 ATK this turn",
  );
  r = await basic(
    [{ when: MAIN, do: [{ k: "gain_lp_per_monster", n: 100 }] }],
    { monsters: [DM, KURIBOH], deck: DECK },
  );
  assert.equal(r.e.lp[0], 8200, "100 LP for each of 2 monsters");
  const yes = await basic(
    [
      {
        when: MAIN,
        if: [{ k: "control_card", card: "Dark Magician" }],
        do: [{ k: "draw", n: 1 }],
      },
    ],
    { monsters: [DM], hand: [KURIBOH], deck: DECK },
  );
  const no = await basic(
    [
      {
        when: MAIN,
        if: [{ k: "control_card", card: "Dark Magician" }],
        do: [{ k: "draw", n: 1 }],
      },
    ],
    { hand: [KURIBOH], deck: DECK },
  );
  assert.equal(
    yes.zone(0, L.HAND).length,
    no.zone(0, L.HAND).length + 1,
    "control_card",
  );
  r = await basic(
    [
      {
        when: MAIN,
        if: [
          { k: "card_in_gy", card: "Dark Magician" },
          { k: "gy_monsters_at_least", n: 1, monster: "Spellcaster" },
        ],
        do: [{ k: "draw", n: 1 }],
      },
    ],
    { gy: [DM], hand: [KURIBOH], deck: DECK },
  );
  assert.equal(
    r.zone(0, L.HAND).length,
    baseline.zone(0, L.HAND).length + 1,
    "card_in_gy + gy_monsters_at_least",
  );
  // A lasting extra draw: 1 more card in turn 3's Draw Phase.
  r = await basic(
    [{ when: { k: "always" }, do: [{ k: "extra_draw", n: 1 }] }],
    { hand: [KURIBOH], deck: DECK },
  );
  assert.equal(
    r.zone(0, L.HAND).length,
    baseline.zone(0, L.HAND).length + 1,
    "extra draw",
  );
}
// Tokens made to measure (user, Dec 12: "allow for modifying the individual stats and effects and attributes etc. of tokens
// ... connect it to a token card ... different ways to select how they get their stats").
{
  const TRICKY = 75622825,
    RACE_DRAGON = 0x2000,
    RACE_BEAST = 0x4000,
    ATTRIBUTE_DARK = 0x20,
    ATTRIBUTE_EARTH = 0x1;
  const tk = (r, code) => r.e.query(0, L.MZONE).filter((c) => c?.code === code);
  // A game Token card, made a DARK Dragon Level 4 in Attack Position, ATK half the opponent's best (Blue-Eyes: 1500), DEF its ATK.
  let r = await basic(
    [
      {
        when: MAIN,
        do: [
          {
            k: "token",
            n: 1,
            token: TRICKY,
            race: "Dragon",
            attr: "DARK",
            level: 4,
            position: "attack",
            atk_from: "opp_highest",
            atk_mult: "half",
            def_from: "atk",
          },
        ],
      },
    ],
    { deck: DECK },
    { monsters: [BEWD] },
  );
  let [c] = tk(r, TRICKY);
  assert.ok(c, "the chosen Token card");
  assert.deepEqual(
    [c.attack, c.defense, c.level, Number(c.race), Number(c.attribute)],
    [1500, 1500, 4, RACE_DRAGON, ATTRIBUTE_DARK],
    "stats, Type, Attribute, Level",
  );
  assert.equal(c.position & 0x1, 0x1, "Attack Position");
  // A plain Token: ATK double a monster we choose (Dark Magician: 5000), DEF a number.
  r = await basic(
    [
      {
        when: MAIN,
        do: [
          {
            k: "token",
            n: 1,
            atk_from: "choose",
            atk_mult: "double",
            def_from: "number",
            def: 1234,
          },
        ],
      },
    ],
    { monsters: [DM], deck: DECK },
  );
  [c] = tk(r, 73915052);
  assert.deepEqual(
    [c.attack, c.defense, c.level, Number(c.race), Number(c.attribute)],
    [5000, 1234, 1, RACE_BEAST, ATTRIBUTE_EARTH],
    "plain Token, chosen and fixed stats",
  );
  // Triple the highest ATK in our GY (Dark Magician 2500 -> 7500), 2 of them.
  r = await basic(
    [
      {
        when: MAIN,
        do: [{ k: "token", n: 2, atk_from: "gy_highest", atk_mult: "triple" }],
      },
    ],
    { gy: [DM], deck: DECK },
  );
  assert.deepEqual(
    tk(r, 73915052).map((x) => x.attack),
    [7500, 7500],
    "GY source, 2 Tokens",
  );
  // Texts, and "that monster" only with a moment that has one.
  assert.equal(
    py([
      {
        when: MAIN,
        do: [
          {
            k: "token",
            n: 1,
            token: TRICKY,
            race: "Dragon",
            attr: "DARK",
            level: 4,
            position: "attack",
            atk_from: "opp_highest",
            atk_mult: "half",
            def_from: "atk",
          },
        ],
      },
    ]).text,
    'At the start of your Main Phase 1: Special Summon 1 "Tricky Token" (Dragon/DARK/Level 4) in Attack Position with ATK equal to half the highest ATK among monsters your opponent controls and DEF equal to its ATK.',
  );
  assert.equal(
    py([{ when: MAIN, do: [{ k: "token", n: 2 }] }]).text,
    "At the start of your Main Phase 1: Special Summon 2 Tokens (Beast/EARTH/Level 1/ATK 0/DEF 0) in Defense Position.",
  );
  assert.ok(
    refused([{ when: MAIN, do: [{ k: "token", atk_from: "event" }] }]),
    '"that monster" needs a moment with one',
  );
  assert.ok(
    !refused([
      {
        when: { k: "summon", side: "opponent" },
        do: [{ k: "token", atk_from: "event" }],
      },
    ]),
  );
  assert.ok(
    refused([{ when: MAIN, do: [{ k: "token", race: "Cat" }] }]),
    "unknown Type",
  );
}
console.log(
  'PASS mod relic card blocks: texts, checks, card actions and conditions, targeting, lasting effects, named cards from every place, "you choose to", the picture, Tokens made to measure',
);
