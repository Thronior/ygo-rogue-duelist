// Mushroom Man deck review (Araw's "Mushroom Man Controll", Discord 2026-11-29; review 2026-11-30): Mushroom Man #2's End
// Phase hand-over and summon timing, Kaiser Colosseum and the summon hold under it, Crush Card Virus, Mask of Restrict
// beside an unused Crush Card Virus, Ojama Trio beside Kaiser Colosseum, Creature Swap, Sangan's search and Stealth Bird.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
import { M, I } from "./web/engine.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
const id = (n) => {
  const c = meta.cards.find((c) => c.name === n);
  assert(c, n);
  return c.id;
};
let checks = 0;
const ok = (v, m) => {
  assert(v, m);
  checks++;
};
const card = (
  name,
  location,
  controller,
  sequence,
  position = 1,
  extra = {},
) => ({
  code: id(name),
  attack: data[id(name)]?.attack ?? 0,
  defense: data[id(name)]?.defense ?? 0,
  race: data[id(name)]?.race,
  level: data[id(name)]?.level,
  owner: controller,
  position,
  controller,
  location,
  sequence,
  type: data[id(name)]?.type,
  ...extra,
});
function duel(p, mine, theirs, state = {}) {
  const e = new MobileDuel(meta.cards),
    zones = { [p]: mine, [1 - p]: theirs };
  Object.assign(
    e,
    {
      data,
      lp: [8000, 8000],
      turn: 6,
      player: p,
      phase: 4,
      events: [],
      visuals: [],
      peak: {},
      pendingSummons: [],
      activeChain: [],
      battleProtected: [false, false],
      aiModifiers: {},
    },
    state,
  );
  const fill = (loc, list) => {
    const out = Array(loc === L.SZONE ? 6 : 5).fill(null);
    for (const c of list || []) out[c.sequence] = c;
    return out;
  };
  const z = {};
  for (const side of [0, 1]) {
    const deck =
      zones[side].deck ||
      Array.from({ length: 20 }, (_, i) =>
        card("Battle Ox", L.DECK, side, i, 10),
      );
    z[side] = {
      [L.MZONE]: fill(L.MZONE, zones[side].mzone),
      [L.SZONE]: fill(L.SZONE, zones[side].szone),
      [L.HAND]: zones[side].hand || [],
      [L.DECK]: deck,
      [L.GRAVE]: zones[side].grave || [],
      [L.EXTRA]: zones[side].extra || [],
    };
  }
  e.query = (side, loc) => z[side]?.[loc] || [];
  e.core = {
    duelQueryCount: (_, side, loc) =>
      (z[side]?.[loc] || []).filter(Boolean).length,
  };
  return e;
}
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq, side = p) => card(name, L.HAND, side, seq, 10),
    back = (name, seq, pos = 1, side = p) =>
      card(name, L.SZONE, side, seq, pos),
    inDeck = (name, seq) => card(name, L.DECK, p, seq, 10);
  const theirHand = (n) =>
    Array.from({ length: n }, (_, i) => card("Battle Ox", L.HAND, o, i, 10));
  const lowLp = (lp) => (p ? [8000, lp] : [lp, 8000]),
    theirLp = (lp) => (p ? [lp, 8000] : [8000, lp]);
  const ctx = (mine, theirs, state = {}, prompt = { to_bp: true }) =>
    smartContext(duel(p, mine, theirs, state), p, L, prompt);
  const kaiserUp = back("Kaiser Colosseum", 0);
  // 1. Mushroom Man #2's End Phase hand-over: beside another monster of ours, not alone, not at 500 LP.
  {
    const mm = mon("Mushroom Man #2", p, 0),
      end = { phase: 512 };
    ok(
      ctx(
        { mzone: [mm, mon("Sangan", p, 1, 8)] },
        { mzone: [] },
        end,
      ).activation(mm, true) >= 0,
      "hands Mushroom Man over beside a Set Sangan",
    );
    ok(
      ctx({ mzone: [mm] }, { mzone: [mon("Battle Ox", o, 0)] }, end).activation(
        mm,
        true,
      ) < 0,
      "keeps it when it would attack our empty field",
    );
    ok(
      ctx(
        { mzone: [mm], szone: [back("Swords of Revealing Light", 0)] },
        { mzone: [mon("Battle Ox", o, 0)] },
        end,
      ).activation(mm, true) >= 0,
      "alone but behind our Swords of Revealing Light: hand it over",
    );
    ok(
      ctx(
        { mzone: [mm, mon("Sangan", p, 1, 8)] },
        { mzone: [] },
        { phase: 512, lp: lowLp(500) },
      ).activation(mm, true) < 0,
      "not at 500 LP",
    );
    ok(
      ctx(
        { mzone: [mm] },
        { mzone: [], szone: [back("Kaiser Colosseum", 0, 1, o)] },
        end,
      ).activation(mm, true) >= 0,
      "their Kaiser Colosseum: give it back even alone",
    );
  }
  // 2. Mushroom Man #2 summon timing (duel.js mushroomKept through keptInHand), and no face-down Set beside a monster.
  {
    const mmHand = inHand("Mushroom Man #2", 0),
      sangan = inHand("Sangan", 1);
    ok(
      duel(p, { mzone: [], hand: [mmHand, sangan] }, { mzone: [] }).keptInHand(
        mmHand,
        p,
      ) === true,
      "empty field and Sangan in hand: Set Sangan first",
    );
    ok(
      duel(
        p,
        { mzone: [], hand: [mmHand, inHand("Pot of Greed", 1)] },
        { mzone: [] },
      ).keptInHand(mmHand, p) === false,
      "no other monster in hand: it may come out alone",
    );
    ok(
      duel(
        p,
        { mzone: [mon("Stealth Bird", p, 0, 8)], hand: [mmHand, sangan] },
        { mzone: [] },
      ).keptInHand(mmHand, p) === false,
      "beside a Set Stealth Bird: summon it",
    );
    ok(
      duel(
        p,
        { mzone: [mon("Stealth Bird", p, 0, 8)], hand: [mmHand] },
        { mzone: [] },
        { lp: lowLp(800) },
      ).keptInHand(mmHand, p) === true,
      "never at 800 LP",
    );
    const idleMsg = {
      type: M.SELECT_IDLECMD,
      player: p,
      summons: [mmHand],
      monster_sets: [mmHand],
      special_summons: [],
      activates: [],
      spell_sets: [],
      pos_changes: [],
    };
    const e = duel(
      p,
      { mzone: [mon("Sangan", p, 1, 8)], hand: [mmHand] },
      { mzone: [] },
    );
    e.chooseDecision = () => ({
      type: 0,
      action: I.SELECT_MONSTER_SET,
      index: 0,
    });
    ok(
      e.auto(idleMsg).action === I.SELECT_SUMMON,
      "Mushroom Man is Normal Summoned, not Set, beside Sangan",
    );
    const e2 = duel(p, { mzone: [], hand: [mmHand] }, { mzone: [] });
    e2.chooseDecision = () => ({
      type: 0,
      action: I.SELECT_MONSTER_SET,
      index: 0,
    });
    ok(
      e2.auto(idleMsg).action === I.SELECT_MONSTER_SET,
      "alone it may still be Set",
    );
  }
  // 3. Kaiser Colosseum: up in our Main Phase beside a monster; the open-slot reserve does not hold it back.
  {
    const kaiser = inHand("Kaiser Colosseum", 0),
      bird = mon("Stealth Bird", p, 0, 8);
    ok(
      ctx(
        { mzone: [bird], hand: [kaiser] },
        { mzone: [], hand: theirHand(3) },
      ).activation(kaiser, false) >= 0,
      "Kaiser Colosseum beside our Set Stealth Bird",
    );
    ok(
      ctx(
        { mzone: [], hand: [kaiser, inHand("Pot of Greed", 1)] },
        { mzone: [mon("Battle Ox", o, 0)] },
      ).activation(kaiser, false) < 0,
      "not with no monster to summon or on the field",
    );
    ok(
      ctx(
        { mzone: [bird], hand: [kaiser], szone: [kaiserUp] },
        { mzone: [] },
      ).activation(kaiser, false) < 0,
      "not a second copy",
    );
    ok(
      ctx(
        { mzone: [bird], hand: [kaiser] },
        { mzone: [] },
        { player: o },
      ).activation(kaiser, false) < 0,
      "not on their turn",
    );
    const four = [
      back("Solemn Wishes", 0),
      back("Solemn Wishes", 1),
      back("Level Limit - Area B", 2),
      back("Gravity Bind", 3),
    ];
    ok(
      ctx(
        { mzone: [bird], hand: [kaiser], szone: four },
        { mzone: [] },
      ).activation(kaiser, false) >= 0,
      "takes the last Spell/Trap Zone beside a monster",
    );
    const gb = inHand("Gravity Bind", 1);
    ok(
      ctx(
        { mzone: [bird], hand: [kaiser, gb], szone: four },
        { mzone: [] },
      ).activation(gb, false) < 0,
      "control: another Continuous card still keeps the last zone free",
    );
  }
  // 4. The summon hold under our Kaiser Colosseum while they hold, or are about to get, our Mushroom Man.
  {
    const sangan = inHand("Sangan", 0),
      bird = inHand("Stealth Bird", 1),
      mmUp = mon("Mushroom Man #2", p, 0),
      setBird = mon("Stealth Bird", p, 1, 8);
    ok(
      duel(
        p,
        { mzone: [mmUp, setBird], szone: [kaiserUp], hand: [sangan] },
        { mzone: [], hand: theirHand(4) },
      ).keptInHand(sangan, p) === true,
      "Sangan held: after the hand-over they would get a second slot",
    );
    ok(
      duel(
        p,
        { mzone: [mmUp, setBird], hand: [sangan] },
        { mzone: [], hand: theirHand(4) },
      ).keptInHand(sangan, p) === false,
      "control: no Kaiser Colosseum, no hold",
    );
    ok(
      duel(
        p,
        { mzone: [setBird], szone: [kaiserUp], hand: [sangan] },
        { mzone: [mon("Mushroom Man #2", o, 0)], hand: theirHand(4) },
      ).keptInHand(sangan, p) === true,
      "held while they control our Mushroom Man",
    );
    ok(
      duel(
        p,
        { mzone: [setBird], szone: [kaiserUp], hand: [sangan] },
        { mzone: [mon("Battle Ox", o, 0)], hand: theirHand(4) },
      ).keptInHand(sangan, p) === false,
      "no Mushroom Man on their side or going there: no hold",
    );
    ok(
      duel(
        p,
        {
          mzone: [mmUp, mon("Sangan", p, 1, 8)],
          szone: [kaiserUp],
          hand: [bird],
        },
        { mzone: [], hand: theirHand(4) },
      ).keptInHand(bird, p) === false,
      "our first Stealth Bird still comes out",
    );
    ok(
      duel(
        p,
        { mzone: [mmUp, setBird], szone: [kaiserUp], hand: [bird] },
        { mzone: [], hand: theirHand(4) },
      ).keptInHand(bird, p) === true,
      "a second Stealth Bird is held",
    );
    ok(
      duel(
        p,
        { mzone: [mmUp, setBird], szone: [kaiserUp], hand: [sangan] },
        {
          mzone: [mon("Battle Ox", o, 0), mon("Battle Ox", o, 1)],
          hand: theirHand(4),
        },
      ).keptInHand(sangan, p) === false,
      "their count stays above ours: no hold",
    );
    ok(
      duel(
        p,
        { mzone: [mmUp, setBird], szone: [kaiserUp], hand: [sangan] },
        { mzone: [], hand: [] },
      ).keptInHand(sangan, p) === false,
      "their hand is empty: no hold",
    );
    ok(
      duel(
        p,
        {
          mzone: [mon("Battle Ox", p, 0)],
          szone: [kaiserUp],
          hand: [inHand("Battle Ox", 0)],
        },
        { mzone: [mon("Mushroom Man #2", o, 0)], hand: theirHand(4) },
      ).keptInHand(inHand("Battle Ox", 0), p) === true,
      "any monster of ours is held under the live lock",
    );
  }
  // 5. Crush Card Virus: a DARK 1000-or-less Tribute and their face-up 1500+ monsters; on a guess only for Sangan.
  {
    const ccv = back("Crush Card Virus", 0, 10),
      sangan = mon("Sangan", p, 0, 8),
      ox = mon("Battle Ox", o, 0);
    ok(
      ctx(
        { mzone: [sangan], szone: [ccv] },
        { mzone: [ox] },
        {},
        {},
      ).activation(ccv, true) >= 0,
      "Sangan into Battle Ox (1700)",
    );
    ok(
      ctx(
        { mzone: [mon("Mushroom Man #2", p, 0)], szone: [ccv] },
        { mzone: [ox] },
        {},
        {},
      ).activation(ccv, true) < 0,
      "no DARK Tribute (Mushroom Man is EARTH)",
    );
    ok(
      ctx(
        { mzone: [sangan], szone: [ccv, back("Mask of Restrict", 1)] },
        { mzone: [ox] },
        {},
        {},
      ).activation(ccv, true) < 0,
      "not under Mask of Restrict",
    );
    ok(
      ctx(
        { mzone: [sangan], szone: [ccv] },
        { mzone: [mon("Mystical Elf", o, 0, 4)] },
        {},
        {},
      ).activation(ccv, true) < 0,
      "nothing with 1500+ ATK to hit",
    );
    const drawPhase = { player: o, phase: 1 };
    ok(
      ctx(
        { mzone: [sangan], szone: [ccv] },
        { mzone: [], hand: theirHand(5) },
        drawPhase,
        {},
      ).activation(ccv, true) >= 0,
      "their Draw Phase with 5 cards: Sangan pays it back",
    );
    ok(
      ctx(
        { mzone: [mon("Stealth Bird", p, 0, 8)], szone: [ccv] },
        { mzone: [], hand: theirHand(5) },
        drawPhase,
        {},
      ).activation(ccv, true) < 0,
      "not Stealth Bird on a guess",
    );
    ok(
      ctx(
        { mzone: [sangan], szone: [ccv] },
        { mzone: [], hand: theirHand(2) },
        drawPhase,
        {},
      ).activation(ccv, true) < 0,
      "not into a 2-card hand",
    );
  }
  // 6. Mask of Restrict waits while Crush Card Virus is unused (it stops our Tribute), unless they hold our Mushroom Man.
  {
    const mask = back("Mask of Restrict", 1, 10),
      their = { player: o, phase: 1 };
    ok(
      ctx(
        { mzone: [], szone: [back("Crush Card Virus", 0, 10), mask] },
        { mzone: [] },
        their,
        {},
      ).activation(mask, true) < 0,
      "held beside a Set Crush Card Virus",
    );
    ok(
      ctx({ mzone: [], szone: [mask] }, { mzone: [] }, their, {}).activation(
        mask,
        true,
      ) >= 0,
      "control: no Crush Card Virus, the usual rule",
    );
    ok(
      ctx(
        { mzone: [], szone: [back("Crush Card Virus", 0, 10), mask] },
        { mzone: [mon("Mushroom Man #2", o, 0)] },
        their,
        {},
      ).activation(mask, true) >= 0,
      "they hold our Mushroom Man: keep it from being Tributed",
    );
    // No second Mask of Restrict or Kaiser Colosseum Set beside one on our field (game 39: it took Swords' last zone).
    for (const n of ["Mask of Restrict", "Kaiser Colosseum"]) {
      ok(
        ctx(
          { mzone: [], szone: [back(n, 0)], hand: [inHand(n, 0)] },
          { mzone: [] },
        ).setAllowed(inHand(n, 0)) === false,
        `${n}: no second copy Set beside a face-up one`,
      );
      ok(
        ctx(
          {
            mzone: [],
            szone: [back("Solemn Wishes", 0)],
            hand: [inHand(n, 0)],
          },
          { mzone: [] },
        ).setAllowed(inHand(n, 0)) === true,
        `${n}: control: Set when no copy is out`,
      );
    }
  }
  // 7. Ojama Trio beside our Kaiser Colosseum and a monster of ours: before their Main Phase.
  {
    const trio = back("Ojama Trio", 1, 10),
      bird = mon("Stealth Bird", p, 0, 8);
    ok(
      ctx(
        { mzone: [bird], szone: [kaiserUp, trio] },
        { mzone: [mon("Battle Ox", o, 0)], hand: theirHand(3) },
        { player: o, phase: 2 },
        {},
      ).activation(trio, true) >= 0,
      "their Standby Phase: lock their zones",
    );
    ok(
      ctx(
        { mzone: [bird], szone: [trio] },
        { mzone: [mon("Battle Ox", o, 0)], hand: theirHand(3) },
        { player: o, phase: 2 },
        {},
      ).activation(trio, true) < 0,
      "control: no Kaiser Colosseum, the usual End Phase rule",
    );
    ok(
      ctx(
        { mzone: [], szone: [kaiserUp, trio] },
        { mzone: [mon("Battle Ox", o, 0)], hand: theirHand(3) },
        { player: o, phase: 2 },
        {},
      ).activation(trio, true) < 0,
      "no monster of ours: Kaiser locks nothing yet",
    );
  }
  // 8. Creature Swap gives our face-up Mushroom Man, never a Stealth Bird.
  {
    const swap = inHand("Creature Swap", 0),
      state = { effect: { code: id("Creature Swap"), player: p } };
    const t = ctx(
      {
        mzone: [
          mon("Mushroom Man #2", p, 0),
          mon("Sangan", p, 1, 8),
          mon("Stealth Bird", p, 2, 8),
        ],
        hand: [swap],
      },
      { mzone: [mon("Battle Ox", o, 0)] },
      state,
    );
    ok(
      t.targetScore("Creature Swap", mon("Mushroom Man #2", p, 0), {}) >
        t.targetScore("Creature Swap", mon("Sangan", p, 1, 8), {}),
      "gives Mushroom Man over Sangan",
    );
    ok(
      t.targetScore("Creature Swap", mon("Sangan", p, 1, 8), {}) >
        t.targetScore("Creature Swap", mon("Stealth Bird", p, 2, 8), {}),
      "gives Sangan over Stealth Bird",
    );
    ok(
      ctx(
        { mzone: [mon("Stealth Bird", p, 0, 8)], hand: [swap] },
        { mzone: [mon("Battle Ox", o, 0)] },
      ).activation(swap, false) < 0,
      "no swap when only Stealth Bird could go",
    );
    ok(
      ctx(
        { mzone: [mon("Mushroom Man #2", p, 0)], hand: [swap] },
        { mzone: [mon("Battle Ox", o, 0)] },
      ).activation(swap, false) >= 0,
      "swap Mushroom Man for Battle Ox",
    );
  }
  // 9. Sangan searches Mushroom Man while none is out, then Stealth Bird.
  {
    const state = { effect: { code: id("Sangan"), player: p } },
      mmD = inDeck("Mushroom Man #2", 0),
      sanD = inDeck("Sangan", 1),
      birdD = inDeck("Stealth Bird", 2);
    let t = ctx(
      {
        mzone: [],
        hand: [inHand("Gravity Bind", 0)],
        deck: [mmD, sanD, birdD],
      },
      { mzone: [] },
      state,
    );
    ok(
      t.targetScore("Sangan", mmD, {}) > t.targetScore("Sangan", sanD, {}),
      "Mushroom Man first",
    );
    t = ctx(
      {
        mzone: [],
        hand: [inHand("Mushroom Man #2", 0)],
        deck: [mmD, sanD, birdD],
      },
      { mzone: [] },
      state,
    );
    ok(
      t.targetScore("Sangan", birdD, {}) > t.targetScore("Sangan", sanD, {}) &&
        t.targetScore("Sangan", birdD, {}) > t.targetScore("Sangan", mmD, {}),
      "with Mushroom Man in hand: Stealth Bird",
    );
    t = ctx(
      {
        mzone: [],
        hand: [inHand("Gravity Bind", 0)],
        deck: [mmD, sanD, birdD],
      },
      { mzone: [] },
      { ...state, lp: lowLp(700) },
    );
    ok(
      t.targetScore("Sangan", sanD, {}) > t.targetScore("Sangan", mmD, {}),
      "at 700 LP Mushroom Man is no plan",
    );
  }
  // 10. Stealth Bird turned face-down by its own effect this turn is not Flip Summoned again into their attackers.
  {
    const bird = mon("Stealth Bird", p, 1, 8),
      set = new Map([[p + ":1", 6]]);
    ok(
      ctx(
        { mzone: [bird] },
        { mzone: [mon("Battle Ox", o, 0)] },
        { stealthSetTurn: set },
      ).flipUseful("Stealth Bird", bird) === false,
      "stays Set: Battle Ox would attack a 700 ATK Bird",
    );
    ok(
      ctx({ mzone: [bird] }, { mzone: [mon("Battle Ox", o, 0)] }).flipUseful(
        "Stealth Bird",
        bird,
      ) === true,
      "control: Set since last turn, flip for 1000",
    );
    ok(
      ctx(
        { mzone: [bird] },
        { mzone: [mon("Battle Ox", o, 0)] },
        { stealthSetTurn: set, lp: theirLp(1000) },
      ).flipUseful("Stealth Bird", bird) === true,
      "the 1000 is lethal: flip",
    );
    ok(
      ctx(
        { mzone: [bird] },
        { mzone: [mon("Kuriboh", o, 0)] },
        { stealthSetTurn: set },
      ).flipUseful("Stealth Bird", bird) === true,
      "nothing of theirs beats 700: flip",
    );
  }
}
console.log(`Mushroom Man deck (2026-11-30): ${checks} checks passed`);
