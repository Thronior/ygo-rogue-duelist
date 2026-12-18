// CPU relic awareness and Pot of Greed (2026-12-14). User: "make the existing AI more relic aware", and a Discord report
// (Phazon): with only Pot of Greed and Dark Core in hand, the CPU discarded Pot of Greed to activate Dark Core.
//   runtime/ai/node.exe android/test_relic_awareness_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
import { R, I } from "./web/engine.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const CPU = 1;
function board({
  turn = 4,
  player = CPU,
  phase = 4,
  lp = [8000, 8000],
  relics = [[], []],
  deck = 30,
} = {}) {
  const e = new MobileDuel(allCards);
  Object.assign(e, {
    data,
    lp: [...lp],
    turn,
    player,
    phase,
    events: [],
    visuals: [],
    peak: { turns: 0 },
    pendingSummons: [],
    activeChain: [],
    battleProtected: [false, false],
    tributeSets: new Set(),
    releasedForSet: [0, 0],
    cancelledAttacks: new Map(),
    piercingTurn: {},
    piercingCards: new Map(),
    feedbackStats: new Map(),
    misprintedHands: [new Set(), new Set()],
    misprintedHandStats: [new Map(), new Map()],
    attackLocks: new Map(),
    attacksThisTurn: new Map(),
    aiModifiers: { activeRelics: relics, firstPlayer: 0 },
  });
  const zones = [{}, {}];
  e.core = {
    duelQueryCount: (h, s, l) =>
      l === L.DECK ? deck : (zones[s][l] || []).length,
  };
  e.query = (s, l) => {
    const z = zones[s][l] || [];
    if (l === L.DECK)
      return Array.from({ length: deck }, (_, i) => ({
        code: id("Giant Soldier of Stone"),
        controller: s,
        location: L.DECK,
        sequence: i,
        position: 10,
      }));
    return l === L.MZONE || l === L.SZONE
      ? Array.from(
          { length: l === L.MZONE ? 5 : 6 },
          (_, i) => z.find((c) => c.sequence === i) || null,
        )
      : z;
  };
  const put = (
    name,
    side,
    loc,
    {
      position = loc === L.MZONE ? 1 : loc === L.SZONE ? 10 : 0,
      sequence,
      ...more
    } = {},
  ) => {
    const list = zones[side][loc] || (zones[side][loc] = []);
    const code = id(name),
      d = data[code] || {};
    const c = {
      code,
      controller: side,
      owner: side,
      location: loc,
      sequence: sequence ?? list.length,
      position,
      attack: d.attack,
      defense: d.defense,
      level: d.level,
      attribute: d.attribute,
      race: d.race,
      status: 0,
      ...more,
    };
    list.push(c);
    return c;
  };
  const idle = (activates, more = {}) => ({
    type: M.SELECT_IDLECMD,
    player: CPU,
    summons: [],
    special_summons: [],
    monster_sets: [],
    spell_sets: [],
    pos_changes: [],
    activates,
    to_bp: true,
    to_ep: true,
    ...more,
  });
  return { e, put, idle, ctx: (prompt) => smartContext(e, CPU, L, prompt) };
}
const pick = (m, r) =>
  r?.action === I.SELECT_ACTIVATE ? m.activates[r.index] : null;
try {
  // Discord 2026-12-14 (Phazon): Pot of Greed and Dark Core alone in hand, a face-up monster of theirs to banish.
  {
    const { e, put, idle } = board();
    const pot = put("Pot of Greed", CPU, L.HAND),
      core = put("Dark Core", CPU, L.HAND);
    put("Summoned Skull", 0, L.MZONE, { position: 1 });
    put("Dark Magician", 0, L.MZONE, { position: 1, sequence: 1 });
    const m = idle([{ ...core }, { ...pot }]);
    const a = e.auto(m);
    ok(
      e.name(pick(m, a)?.code) === "Pot of Greed",
      "Pot of Greed is activated before Dark Core, so it is never the discard",
    );
    e.destroy?.();
  }
  // Not when drawing 2 would leave nothing to draw next turn.
  {
    const { e, put, idle } = board({ deck: 2 });
    const pot = put("Pot of Greed", CPU, L.HAND),
      core = put("Dark Core", CPU, L.HAND);
    put("Summoned Skull", 0, L.MZONE, { position: 1 });
    put("Dark Magician", 0, L.MZONE, { position: 1, sequence: 1 });
    const m = idle([{ ...core }, { ...pot }]);
    const a = e.potOfGreedFirst(m, {
      type: R.SELECT_IDLECMD,
      action: I.SELECT_ACTIVATE,
      index: 0,
    });
    ok(
      e.name(pick(m, a)?.code) === "Dark Core",
      "with 2 cards left in the Deck, Pot of Greed is not forced first",
    );
    e.destroy?.();
  }
  // Invincible: their monsters cannot be targeted or destroyed by our Spell/Trap effects, so Raigeki does nothing to them.
  {
    const { e, put, idle, ctx } = board({ relics: [["invincible"], []] });
    const raigeki = put("Raigeki", CPU, L.HAND);
    put("Summoned Skull", 0, L.MZONE, { position: 1 });
    put("Dark Magician", 0, L.MZONE, { position: 1, sequence: 1 });
    ok(
      ctx(idle([raigeki])).activation(raigeki, false) === -1,
      "Invincible: Raigeki is not activated into monsters it cannot destroy",
    );
    e.destroy?.();
  }
  {
    const { e, put, idle, ctx } = board();
    const raigeki = put("Raigeki", CPU, L.HAND);
    put("Summoned Skull", 0, L.MZONE, { position: 1 });
    put("Dark Magician", 0, L.MZONE, { position: 1, sequence: 1 });
    ok(
      ctx(idle([raigeki])).activation(raigeki, false) > 0,
      "without the relic, Raigeki is still wanted",
    );
    e.destroy?.();
  }
  // Commoner's Crown: their Normal Monsters cannot be destroyed by our card effects; their Effect Monster still can.
  {
    const { e, put, idle, ctx } = board({ relics: [["commoners_crown"], []] });
    const raigeki = put("Raigeki", CPU, L.HAND);
    put("Summoned Skull", 0, L.MZONE, { position: 1 });
    put("Dark Magician", 0, L.MZONE, { position: 1, sequence: 1 });
    ok(
      ctx(idle([raigeki])).activation(raigeki, false) === -1,
      "Commoner's Crown: Raigeki is not spent on Normal Monsters only",
    );
    put("Jinzo", 0, L.MZONE, { position: 1, sequence: 2 });
    put("Buster Blader", 0, L.MZONE, { position: 1, sequence: 3 });
    ok(
      ctx(idle([raigeki])).activation(raigeki, false) > 0,
      "Commoner's Crown: Effect Monsters beside them are still worth Raigeki",
    );
    e.destroy?.();
  }
  // Solemn Relic: while it is unspent, a cheaper activation the CPU wants goes before Raigeki; once spent, Raigeki goes.
  {
    const { e, put, idle, ctx } = board({
      relics: [["solemn_relic"], []],
      lp: [8000, 5000],
    });
    const raigeki = put("Raigeki", CPU, L.HAND),
      medicine = put("Red Medicine", CPU, L.HAND);
    put("Summoned Skull", 0, L.MZONE, { position: 1 });
    put("Dark Magician", 0, L.MZONE, { position: 1, sequence: 1 });
    const m = idle([{ ...raigeki }, { ...medicine }]);
    ok(
      ctx(m).activation(medicine, false) >= 0,
      "the policy wants Red Medicine at 5000 LP (the bait must be a card it would play)",
    );
    const main = {
      type: R.SELECT_IDLECMD,
      action: I.SELECT_ACTIVATE,
      index: 0,
    };
    ok(
      e.name(pick(m, e.negateBaitFirst(m, main))?.code) === "Red Medicine",
      "Solemn Relic unspent: Red Medicine is activated before Raigeki",
    );
    e.negateShieldsSpent = { duel: e.presentationDuel, n: 1 };
    ok(
      e.name(pick(m, e.negateBaitFirst(m, main))?.code) === "Raigeki",
      "Solemn Relic spent: Raigeki goes first",
    );
    e.negateShieldsSpent = null;
    e.aiModifiers.activeRelics = [[], []];
    ok(
      e.name(pick(m, e.negateBaitFirst(m, main))?.code) === "Raigeki",
      "no negate relic: Raigeki goes first",
    );
    e.destroy?.();
  }
  // The player's relic hint marks the negate spent.
  {
    const e = new MobileDuel(allCards);
    e.aiModifiers = {
      activeRelics: [["solemn_relic"], []],
      relicFeedback: ["straw_doll", "solemn_relic"],
    };
    Object.assign(e, { visuals: [], events: [], turn: 2, lp: [8000, 8000] });
    ok(e.negateShieldUp(CPU), "Solemn Relic starts unspent");
    e.onMessage?.({ type: M.HINT, hint_type: 2, hint: 1800000001, player: 0 });
    ok(!e.negateShieldUp(CPU), "its hint spends it");
    e.presentationDuel = (e.presentationDuel || 0) + 1;
    ok(e.negateShieldUp(CPU), "the next Duel starts with it unspent again");
    ok(
      !e.negateShieldUp(0),
      "it never applies to the player's own activations",
    );
  }
  console.log(`PASS relic awareness + Pot of Greed (Dec 14): ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exit(1);
}
