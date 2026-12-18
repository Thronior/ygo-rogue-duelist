// Block bugs found while the Lua guide's 20 staples were made from Mod Maker blocks (Dec 12). Each case plays a real card
// with a block script in place of its official one (as Randomizer.BuildReal builds mod and dealt cards):
//   1. self_banish_if_leaves ("If this face-up card would leave the field, banish it instead"): Dark Magician of Chaos
//      destroyed by Dark Hole is banished. The single-effect range randomizer.lua aura() adds stopped every redirect.
//   2. An Equip Spell (s_equip) whose action equips it is the card's activation from the hand: Premature Burial made of
//      blocks (equip_revive_destroy or equip_revive_gy) pays 800 LP, revives in Attack Position (3: no Defense choice) and
//      equips; destroyed, the monster goes too. ss_target + equip_self_to_target (Fulfillment of the Contract, dealt as
//      "Unity") equips the monster it just revived; destroyed, the monster is banished.
//   4. The Mod Maker's data: Man-Eater Bug uses flip_mandatory, Heavy Storm does not destroy itself, Black Luster
//      Soldier has no empty 4th effect, and the Maker's timings are forced only as the Lua plays them (Sinister Serpent).
//   runtime/ai/node.exe tools/tests/test_guide_blocks_dec12.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, I, L } from "../../android/web/engine.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const content = readJson(path.join(WEB, "content.json"));
const cards = [...content.cards, ...(content.tokenCards || [])];
const data = readJson(path.join(WEB, "engine-data.json"));
const scripts = readJson(path.join(WEB, "scripts.json"));
scripts["randomizer.lua"] = fs.readFileSync(
  path.join(ROOT, "data/randomizer/randomizer.lua"),
  "utf8",
); // scripts.json can be older
const official = { ...scripts };
const DMOC = 40737112,
  BURIAL = 70828912,
  STORM = 19613556,
  MST = 5318639,
  DARK_HOLE = 53129443,
  MIRROR = 44095762;
const CELTIC = 91152256,
  KURIBOH = 40640057,
  ELF = 15025844,
  DM = 46986414,
  FILL = Array(10).fill(CELTIC);
const block = (slot, effects) =>
  `if not Randomizer then Duel.LoadScript("randomizer.lua") end\nlocal s,id=GetID()\ns.rand={slot="${slot}",frame="",effects={${effects}}}\nfunction s.initial_effect(c) Randomizer.BuildReal(c,s,id) end\n`;
const effect = (acts, costs = "") =>
  `{conds={},costs={${costs}},acts={${acts}},limits={},others={}}`;

async function duel(own, you, opponent, play) {
  for (const id of [DMOC, BURIAL, STORM])
    scripts[`c${id}.lua`] = own[id] ?? official[`c${id}.lua`];
  const s = testDuelSetup(
    {
      you: { deck: FILL, deck_mode: "only", ...you },
      opponent: { deck: FILL, deck_mode: "only", ...opponent },
    },
    cards,
    7,
  );
  const e = await new MobileDuel(cards).init([data, scripts]);
  const moves = [];
  {
    const prev = e.onMessage;
    e.onMessage = (m) => {
      if (m.type === M.MOVE) moves.push(m);
      return prev?.call(e, m);
    };
  }
  let state = e.start(
    s.you.deck.main,
    s.opponent.deck.main,
    8000,
    8000,
    0,
    7,
    s.you.deck.extra,
    s.opponent.deck.extra,
    s.lua,
    0,
  );
  e.replayRecord = null;
  const asked = [];
  const idle = () =>
    e.pending?.type === M.SELECT_IDLECMD && e.pending.player === 0;
  // Asked for a position, the player picks Defense: an Attack Position-only Summon never asks.
  const pick = () => {
    const m = e.pending;
    if (m?.type === M.SELECT_POSITION && m.player === 0 && m.positions & 4) {
      asked.push(m.positions);
      return { type: R.SELECT_POSITION, position: 4 };
    }
    if (m?.type === M.SELECT_CHAIN && !m.forced)
      return { type: R.SELECT_CHAIN, index: null }; // no optional chains: each case plays out alone
    return e.auto();
  };
  const run = () => {
    for (let i = 0; i < 400 && !state.finished && !idle(); i++)
      state = e.respond(pick());
  };
  run();
  const t = {
    e,
    asked,
    moves,
    lp: () => state.lp.slice(),
    count: (p, loc, id) =>
      e.query(p, loc).filter((c) => c && c.code === id).length,
    act: (id) => {
      const at = (e.pending?.activates || []).findIndex((c) => c.code === id);
      assert.ok(at >= 0, `${id} can be activated`);
      state = e.respond({
        type: R.SELECT_IDLECMD,
        action: I.SELECT_ACTIVATE,
        index: at,
      });
      run();
    },
    summon: (id) => {
      const at = (e.pending?.summons || []).findIndex((c) => c.code === id);
      assert.ok(at >= 0, `${id} can be Summoned`);
      state = e.respond({
        type: R.SELECT_IDLECMD,
        action: I.SELECT_SUMMON,
        index: at,
      });
      run();
    },
  };
  const out = await play(t);
  e.destroy();
  assert.deepEqual(
    e.errors.map(String).filter((x) => !/^\d+$/.test(x)),
    [],
    "no Lua error",
  );
  return out;
}

// 1. Dark Magician of Chaos leaves the field face-up: banished instead.
const dmoc = {
  [DMOC]: block(
    "m_main",
    effect(
      '{k="banish_battle_destroyed_monsters"},{k="self_banish_if_leaves"}',
    ),
  ),
};
assert.deepEqual(
  await duel(
    dmoc,
    { monsters: [KURIBOH, ELF], hand: [DMOC, DARK_HOLE] },
    {},
    (t) => {
      t.summon(DMOC);
      t.act(DARK_HOLE);
      return {
        banished: t.count(0, L.REMOVED, DMOC),
        gy: t.count(0, L.GRAVE, DMOC),
      };
    },
  ),
  { banished: 1, gy: 0 },
  "self_banish_if_leaves banishes it",
);

// 2 and 3. Premature Burial from blocks, both revive blocks: activated from the hand, Attack Position, destroyed with it.
for (const act of [
  '{k="equip_revive_destroy",side="you",zone="gy",kind="monster",filter="monster"}',
  '{k="equip_revive_gy",side="you",kind="monster",position="attack",filter="monster in your GY"}',
]) {
  const burial = {
    [BURIAL]: block("s_equip", effect(act, '{k="equip_lp",n=800}')),
  };
  assert.deepEqual(
    await duel(burial, { hand: [BURIAL, MST], gy: [DM] }, {}, (t) => {
      t.act(BURIAL);
      const a = {
        lp: t.lp()[0],
        dm: t.count(0, L.MZONE, DM),
        attack:
          t.e.query(0, L.MZONE).find((c) => c?.code === DM)?.position === 1,
        equipped: t.count(0, L.SZONE, BURIAL),
        asked: t.asked.length,
      };
      t.act(MST);
      return { ...a, dmAfter: t.count(0, L.MZONE, DM) };
    }),
    { lp: 7200, dm: 1, attack: true, equipped: 1, asked: 0, dmAfter: 0 },
    act,
  );
}
// ss_target + equip_self_to_target: the monster it revived is equipped; the Equip Spell destroyed, it is banished.
const contract = {
  [BURIAL]: block(
    "s_equip",
    effect(
      '{k="ss_target",side="you",zone="gy",kind="monster",n=1,filter="1 monster in your GY"},{k="equip_self_to_target"},{k="banish_target_if_this_destroyed",link="if_done"}',
      '{k="equip_lp",n=800}',
    ),
  ),
};
assert.deepEqual(
  await duel(contract, { hand: [BURIAL, MST], gy: [DM] }, {}, (t) => {
    t.act(BURIAL);
    const a = {
      lp: t.lp()[0],
      dm: t.count(0, L.MZONE, DM),
      equipped: t.count(0, L.SZONE, BURIAL),
    };
    t.act(MST);
    return { ...a, dmBanished: t.count(0, L.REMOVED, DM) };
  }),
  { lp: 7200, dm: 1, equipped: 1, dmBanished: 1 },
  "ss_target + equip_self_to_target",
);

// 4. The Mod Maker's recreations and timings.
const maker = readJson(path.join(ROOT, "mod-maker/data/game-data.json"));
const rec = maker.recreations;
assert.deepEqual(
  rec["54652250"].effects[0].conds,
  [{ k: "flip_mandatory" }],
  "Man-Eater Bug: a FLIP effect, also when flipped by an attack",
);
assert.equal(
  rec["19613556"].effects[0].acts[0].exclude_handler,
  true,
  "Heavy Storm does not destroy itself",
);
assert.equal(
  rec["72989439"].effects.length,
  3,
  "Black Luster Soldier: no empty 4th effect",
);
assert.equal(
  rec["70828912"].slot,
  "s_equip",
  "Premature Burial is an Equip Spell",
);
const timing = Object.fromEntries(maker.blocks.conds.map((r) => [r.key, r]));
assert.ok(
  !timing.sinister_serpent_standby.forced,
  'Sinister Serpent: "You can add it to your hand"',
);
assert.ok(
  timing.flip_mandatory.forced && timing.bounder_attacked_faceup.forced,
  "forced timings stay forced",
);
// Heavy Storm made from the Maker's blocks: sent to the GY after it resolves, not destroyed by itself.
const storm = {
  [STORM]: block(
    "s_normal",
    effect(
      '{k="move_all",side="both",zone="st",kind="st",to="destroy",exclude_handler=true,filter="Spell and Trap Cards on the field"}',
    ),
  ),
};
assert.deepEqual(
  await duel(
    storm,
    { spells: [MST], hand: [STORM] },
    { spells: [MIRROR] },
    (t) => {
      t.act(STORM);
      const reason = (m) =>
        Number(
          m.reason ??
            (m.wire?.length >= 29
              ? new DataView(Uint8Array.from(m.wire).buffer).getUint32(25, true)
              : 0),
        ) >>> 0;
      const own = t.moves.filter(
        (m) => m.card === STORM && m.to?.location === L.GRAVE,
      );
      return {
        mst: t.count(0, L.GRAVE, MST),
        mirror: t.count(1, L.GRAVE, MIRROR),
        storm: t.count(0, L.GRAVE, STORM),
        destroyedItself: own.some((m) => reason(m) & 1),
      };
    },
  ),
  { mst: 1, mirror: 1, storm: 1, destroyedItself: false },
  "Heavy Storm",
);
console.log(
  "PASS guide blocks Dec 12: banish instead of leaving, Equip Spell activations that revive and equip (Attack Position), Maker recreations and timings",
);
