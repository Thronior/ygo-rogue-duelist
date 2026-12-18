// The CPU sees the relics added since v0.2.51 (user, Dec 12: "make sure the CPU sees the new relics as well"). Each block
// builds a board in the real duel engine's policy (MobileDuel + smartContext, as test_cpu_flags_dec11c.mjs) and checks that
// the CPU's choice differs with and without the relic. The relics sit on the player's side (0) or the CPU's own (1, Relic
// Mirror and challenge-level relics) through aiModifiers.activeRelics, as passives.ai_modifiers sends them.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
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
const CPU = 1,
  YOU = 0;
function board({
  turn = 5,
  player = CPU,
  phase = 4,
  lp = [8000, 8000],
  relics = [[], []],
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
  e.query = (s, l) => {
    const z = zones[s][l] || [];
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
      status: 0,
      ...more,
    };
    list.push(c);
    return c;
  };
  return { e, put, ctx: (prompt) => smartContext(e, CPU, L, prompt) };
}
const deck = (put, side = CPU, n = 12) => {
  for (let i = 0; i < n; i++) put("Kuriboh", side, L.DECK);
};
const idle = (more = {}) => ({
  type: M.SELECT_IDLECMD,
  player: CPU,
  to_bp: true,
  summons: [],
  sets: [],
  activates: [],
  ...more,
});
const mine = (k) => [[], [k]],
  theirs = (k) => [[k], []];
try {
  // Retribution Ward: the battle damage its owner takes is halved, and effect damage is 400 lower.
  {
    const b = (r) => {
      const { ctx } = board({ relics: r });
      return ctx().battleDamage(2000);
    };
    ok(
      b([[], []]) === 2000 && b(theirs("retribution_ward")) === 1000,
      "Retribution Ward: our 2000 battle damage to them is 1000",
    );
  }
  // Funeral Pyre (600) and Inferno Crown (1000): destroying their FIRE monster burns us. At 500 LP the attack that destroys
  // it loses the Duel; with our own Retribution Ward the 600 is 200 and the attack is made.
  {
    const score = (r, lp = 500) => {
      const { put, ctx } = board({ relics: r, lp: [8000, lp] });
      deck(put);
      deck(put, YOU);
      const a = put("Summoned Skull", CPU, L.MZONE),
        t = put("Fire Princess", YOU, L.MZONE, { sequence: 2 });
      return ctx().attackScore(a, t, { dmg: 2500 - 1300 });
    };
    ok(
      score([[], []]) > -99999,
      "without the relic the attack on Fire Princess is fine",
    );
    ok(
      score(theirs("funeral_pyre")) === -100000,
      "Funeral Pyre: 600 burn at 500 LP, no attack",
    );
    ok(
      score(theirs("inferno_crown"), 900) === -100000,
      "Inferno Crown: 1000 burn at 900 LP, no attack",
    );
    ok(
      score(theirs("inferno_crown"), 1100) > -99999,
      "Inferno Crown at 1100 LP: the attack is made",
    );
    ok(
      score([["funeral_pyre"], ["retribution_ward"]]) > -99999,
      "our Retribution Ward lowers the Funeral Pyre burn to 200",
    );
  }
  // Riptide and Maelstrom: their WATER monster destroyed by battle returns our attacker to the hand.
  {
    const score = (r) => {
      const { put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      const a = put("Summoned Skull", CPU, L.MZONE),
        t = put("Penguin Soldier", YOU, L.MZONE, { sequence: 2 });
      return ctx().attackScore(a, t, { dmg: 2500 - 750 });
    };
    ok(
      score(theirs("riptide")) < score([[], []]) &&
        score(theirs("maelstrom")) < score([[], []]),
      "Riptide / Maelstrom: attacking their WATER monster scores lower",
    );
  }
  // Bedrock (and Gaia's Bulwark): a forced attack into their Defense Position EARTH monster costs double the battle damage.
  {
    const cost = (r) => {
      const { put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      const x = put("Kuriboh", CPU, L.MZONE);
      put("Giant Soldier of Stone", YOU, L.MZONE, { sequence: 2, position: 4 });
      return ctx().forcedCost(x);
    };
    ok(
      cost([["cursed_barbarians_rage"], []]) === 1700 &&
        cost([["cursed_barbarians_rage", "bedrock"], []]) === 3400,
      "Bedrock doubles the 1700 a forced attack into 2000 DEF costs",
    );
  }
  // Feral Instinct: their Beasts pierce; our Beasts gain 300 ATK in our Battle Phase, so Main Phase 1 plans count it.
  {
    const pierce = (r) => {
      const { put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      const x = put("Gazelle the King of Mythical Beasts", YOU, L.MZONE);
      return ctx().pierce(x, YOU);
    };
    ok(
      !pierce([[], []]) && pierce(theirs("feral_instinct")),
      "Feral Instinct: their Beast pierces",
    );
    const plan = (r) => {
      const { put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      const x = put("Gazelle the King of Mythical Beasts", CPU, L.MZONE);
      return ctx(idle({ attacks: [x] })).planDamage();
    };
    ok(
      plan([[], []]) === 1500 && plan(mine("feral_instinct")) === 1800,
      "Feral Instinct: our Gazelle hits for 1800 in Main Phase 1 plans",
    );
  }
  // Legacy of the Sword: a monster with 2 Equip Spells attacks twice (and cannot be destroyed by card effects, below).
  {
    const plan = (r) => {
      const { put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      const x = put("Celtic Guardian", CPU, L.MZONE, { attack: 1400 });
      for (const n of ["Legendary Sword", "Sword of Deep-Seated"])
        put(n, CPU, L.SZONE, {
          position: 5,
          equipCard: { controller: CPU, location: L.MZONE, sequence: 0 },
        });
      return ctx(idle({ attacks: [x] })).planDamage();
    };
    ok(
      plan([[], []]) === 1400 && plan(mine("legacy_of_the_sword")) === 2800,
      "Legacy of the Sword: two attacks in the plan",
    );
  }
  // Stampede / Pack of Tyrants: a Dinosaur that destroys a monster attacks again in a row.
  {
    const plan = (r) => {
      const { put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      const x = put("Two-Headed King Rex", CPU, L.MZONE);
      put("Kuriboh", YOU, L.MZONE, { sequence: 2 });
      return ctx(idle({ attacks: [x] })).planDamage();
    };
    ok(
      plan([[], []]) === 1300 &&
        plan(mine("stampede")) === 1300 + 1600 &&
        plan(mine("pack_of_tyrants")) === 1300 + 1600,
      "Stampede: the Rex clears Kuriboh and attacks directly",
    );
    // Titan's Charge (older relic, missing too): a Level 7+ monster that destroys one attacks again.
    const titan = (r) => {
      const { put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      const x = put("Blue-Eyes White Dragon", CPU, L.MZONE);
      put("Kuriboh", YOU, L.MZONE, { sequence: 2 });
      return ctx(idle({ attacks: [x] })).planDamage();
    };
    ok(
      titan([[], []]) === 2700 && titan(mine("titans_charge")) === 2700 + 3000,
      "Titan's Charge: a second attack after the kill",
    );
  }
  // Territory (2 face-up Beasts) and Apex Predator (1): a monster we summon loses 500 / 800 ATK.
  {
    const atk = (r, beasts) => {
      const { put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      for (let i = 0; i < beasts; i++)
        put("Gazelle the King of Mythical Beasts", YOU, L.MZONE, {
          sequence: i,
        });
      return ctx().projectedAttack(put("Vorse Raider", CPU, L.HAND));
    };
    ok(
      atk([[], []], 2) === 1900 &&
        atk(theirs("territory"), 2) === 1400 &&
        atk(theirs("territory"), 1) === 1900,
      "Territory: -500 with 2 Beasts, nothing with 1",
    );
    ok(
      atk(theirs("apex_predator"), 1) === 1100,
      "Apex Predator: -800 with 1 Beast",
    );
  }
  // Royal Guard: their monsters cannot change control.
  {
    const act = (r, card) => {
      const { put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      const h = put(card, CPU, L.HAND);
      put("Vorse Raider", YOU, L.MZONE, { sequence: 2 });
      return ctx(idle({ activates: [h] })).activation(h);
    };
    ok(
      act([[], []], "Change of Heart") > 0 &&
        act(theirs("royal_guard"), "Change of Heart") === -1,
      "Royal Guard: no Change of Heart",
    );
    ok(
      act([[], []], "Brain Control") > 0 &&
        act(theirs("royal_guard"), "Brain Control") === -1,
      "Royal Guard: no Brain Control",
    );
    // Loyalty (an older relic with the same text) was missing too.
    ok(
      act(theirs("loyalty"), "Change of Heart") === -1,
      "Loyalty: no Change of Heart",
    );
  }
  // Relic wards on their face-up monsters (removalAffects): our steal or removal is not aimed at them.
  {
    const steal = (r, target, more = {}, extra = null) => {
      const { e, put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      const h = put("Change of Heart", CPU, L.HAND);
      put(target, YOU, L.MZONE, { sequence: 2, ...more });
      extra?.(put, e);
      return ctx(idle({ activates: [h] })).activation(h);
    };
    // Overwhelming Power: the first effect each turn that targets their Level 7+ monster is negated (duel.js overwhelmingTurn).
    ok(
      steal([[], []], "Blue-Eyes White Dragon") > 0 &&
        steal(theirs("overwhelming_power"), "Blue-Eyes White Dragon") === -1,
      "Overwhelming Power: no steal on their Level 8",
    );
    ok(
      steal(
        theirs("overwhelming_power"),
        "Blue-Eyes White Dragon",
        {},
        (put, e) => {
          e.overwhelmingTurn = { 0: 5 };
        },
      ) > 0,
      "Overwhelming Power already spent this turn: the steal is fine",
    );
    // Substitution Jutsu: a targeted "Ninja" is swapped out.
    ok(
      steal([[], []], "Strike Ninja") > 0 &&
        steal(theirs("substitution_jutsu"), "Strike Ninja") === -1,
      "Substitution Jutsu: no steal on their Ninja",
    );
    // Blessing of Mars / Agents of Heaven: Agents unaffected by our Spells while The Sanctuary in the Sky is face-up.
    const sanctuary = (put) =>
      put("The Sanctuary in the Sky", YOU, L.SZONE, {
        sequence: 5,
        position: 5,
      });
    for (const k of ["blessing_of_mars", "agents_of_heaven"]) {
      ok(
        steal(
          [[], []],
          "The Agent of Judgment - Saturn",
          { position: 1 },
          sanctuary,
        ) > 0 &&
          steal(
            theirs(k),
            "The Agent of Judgment - Saturn",
            { position: 1 },
            sanctuary,
          ) === -1,
        `${k}: no steal on their Agent`,
      );
      ok(
        steal(theirs(k), "The Agent of Judgment - Saturn", { position: 1 }) > 0,
        `${k}: without the Sanctuary the Agent can be taken`,
      );
    }
  }
  // Legacy of the Sword: their monster with 2 Equip Spells cannot be destroyed by card effects.
  {
    const score = (r) => {
      const { put, ctx } = board({ relics: r });
      deck(put);
      deck(put, YOU);
      put("Tribute to the Doomed", CPU, L.HAND);
      put("Kuriboh", CPU, L.HAND);
      const t = put("Celtic Guardian", YOU, L.MZONE, { sequence: 2 });
      const other = put("Vorse Raider", YOU, L.MZONE, { sequence: 3 });
      for (const n of ["Legendary Sword", "Sword of Deep-Seated"])
        put(n, YOU, L.SZONE, {
          position: 5,
          equipCard: { controller: YOU, location: L.MZONE, sequence: 2 },
        });
      return ctx({ type: M.SELECT_CARD, player: CPU }).targetScore(
        "Tribute to the Doomed",
        t,
        { cands: [t, other] },
      );
    };
    ok(
      score([[], []]) > score(theirs("legacy_of_the_sword")),
      "Legacy of the Sword: their double-equipped monster is a worse Tribute to the Doomed target",
    );
  }
  // Ritual Archive / Unbound Rite: our Ritual Spell can summon its Ritual Monster from the Deck.
  {
    const act = (r) => {
      const { put, ctx } = board({ relics: r });
      put("Kuriboh", CPU, L.DECK);
      put("Dokurorider", CPU, L.DECK);
      const s = put("Revival of Dokurorider", CPU, L.HAND);
      put("Dark Elf", CPU, L.HAND);
      put("Ryu-Kishin Powered", CPU, L.HAND);
      deck(put, YOU);
      return ctx(idle({ activates: [s] })).activation(s);
    };
    ok(
      act([[], []]) === -1 &&
        act(mine("ritual_archive")) > 0 &&
        act(mine("unbound_rite")) > 0,
      "Ritual Archive / Unbound Rite: Revival of Dokurorider with Dokurorider in the Deck",
    );
    const generic = (r) => {
      const { put, ctx } = board({ relics: r });
      put("Kuriboh", CPU, L.DECK);
      put("Hungry Burger", CPU, L.DECK);
      const s = put("Hamburger Recipe", CPU, L.HAND);
      put("Dark Elf", CPU, L.HAND);
      put("Ryu-Kishin Powered", CPU, L.HAND);
      deck(put, YOU);
      return ctx(idle({ activates: [s] })).activation(s);
    };
    ok(
      generic([[], []]) === -1 && generic(mine("ritual_archive")) > 0,
      "Ritual Archive: Hamburger Recipe with Hungry Burger in the Deck",
    );
  }
  console.log(`PASS cpu new relics dec12: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
