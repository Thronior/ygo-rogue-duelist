// CPU behaviour flags and Discord reports of 2026-12-08 (flag Dec 8 / Discord 2026-12-08). Each block names what it covers;
// the fixes carry the same comments in android/web/smart_policy.js. Hand-built boards ask the CPU's policy directly (the
// player's Set cards stay unknown to it). The flagged replays are then stepped to the flagged prompt when the review folder
// D:/Codex Exports/Replays/flags-20261208 is on this machine (skipped otherwise).
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
import { parse } from "./web/replays.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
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
  summons: [],
  special_summons: [],
  pos_changes: [],
  monster_sets: [],
  spell_sets: [],
  activates: [],
  to_bp: true,
  to_ep: true,
  ...more,
});
try {
  // 0b0bdea3: a monster that beats a face-up D.D. Warrior does not attack it: both are banished after damage calculation.
  {
    const { put, ctx } = board();
    deck(put);
    const knight = put("Queen's Knight", CPU, L.MZONE, { attack: 1800 }),
      dd = put("D.D. Warrior", YOU, L.MZONE);
    ok(
      ctx().attackScore(knight, dd, { dmg: 300 }) === -100000,
      "no attack into a face-up D.D. Warrior",
    );
    const lethal = board({ lp: [300, 8000] });
    deck(lethal.put);
    const k2 = lethal.put("Queen's Knight", CPU, L.MZONE, { attack: 1800 }),
      d2 = lethal.put("D.D. Warrior", YOU, L.MZONE);
    ok(
      lethal.ctx().attackScore(k2, d2, { dmg: 300 }) > -100000,
      "unless the damage wins the Duel",
    );
  }
  // 1c0da555 (Tag): Creature Swap waits while our Set Magician of Faith can still be Flip Summoned for its Spell.
  {
    const { put, ctx } = board();
    deck(put);
    const faith = put("Magician of Faith", CPU, L.MZONE, { position: 8 });
    put("Fissure", CPU, L.GRAVE);
    const swap = put("Creature Swap", CPU, L.HAND);
    put("Blue-Eyes White Dragon", YOU, L.MZONE);
    ok(
      ctx(idle({ pos_changes: [faith], activates: [swap] })).activation(
        swap,
      ) === -1,
      "Creature Swap waits for the Flip Summon",
    );
    ok(
      ctx(idle({ pos_changes: [], activates: [swap] })).activation(swap) > 0,
      "Set this turn (no Flip Summon possible): the swap goes ahead",
    );
  }
  // 326aad38: Ekibyo Drakmord is not put on a face-up Gearfried the Iron Knight, which destroys Equip Cards put on it.
  {
    const { e, put, ctx } = board();
    deck(put);
    const ekibyo = put("Ekibyo Drakmord", CPU, L.HAND),
      gear = put("Gearfried the Iron Knight", YOU, L.MZONE);
    ok(
      ctx(idle({ activates: [ekibyo] })).activation(ekibyo) === -1,
      "not played when Gearfried is the only target",
    );
    const vorse = put("Vorse Raider", YOU, L.MZONE);
    ok(
      ctx(idle({ activates: [ekibyo] })).activation(ekibyo) > 0,
      "played on another monster",
    );
    e.effect = { code: id("Ekibyo Drakmord"), player: CPU };
    const pick = e.auto({
      type: M.SELECT_CARD,
      player: CPU,
      min: 1,
      max: 1,
      selects: [gear, vorse],
    });
    ok(pick.indicies[0] === 1, "and it goes on Vorse Raider, not Gearfried");
  }
  // 4ac52769: our Trap Hole already destroys the summoned monster: Adhesion Trap Hole is not chained onto the same one.
  {
    const { e, put, ctx } = board({ player: YOU });
    deck(put);
    const robo = put("Helping Robo for Combat", YOU, L.MZONE);
    put("Trap Hole", CPU, L.SZONE, { position: 5 });
    const adhesion = put("Adhesion Trap Hole", CPU, L.SZONE);
    e.lastSummoned = [
      { controller: YOU, location: L.MZONE, sequence: robo.sequence },
    ];
    ok(
      ctx({ selects: [adhesion] }).activation(adhesion, true) > 0,
      "alone, Adhesion Trap Hole answers the summon",
    );
    e.activeChain = [
      {
        code: id("Trap Hole"),
        player: CPU,
        location: L.SZONE,
        sequence: 0,
        targets: [
          { controller: YOU, location: L.MZONE, sequence: robo.sequence },
        ],
      },
    ];
    ok(
      ctx({ selects: [adhesion] }).activation(adhesion, true) === -1,
      "Adhesion Trap Hole is kept",
    );
  }
  // 7f4695f7: Nightmare's Steelcage is not activated beside our face-up Swords of Revealing Light (Exodia in hand too).
  {
    const { put, ctx } = board();
    deck(put);
    put("Swords of Revealing Light", CPU, L.SZONE, { position: 1 });
    put("Left Arm of the Forbidden One", CPU, L.HAND);
    const cage = put("Nightmare's Steelcage", CPU, L.HAND);
    put("Sangan", YOU, L.MZONE);
    ok(
      ctx(idle({ activates: [cage] })).activation(cage) === -1,
      "no Steelcage under Swords",
    );
    const fresh = board();
    deck(fresh.put);
    fresh.put("Left Arm of the Forbidden One", CPU, L.HAND);
    const c2 = fresh.put("Nightmare's Steelcage", CPU, L.HAND);
    fresh.put("Vorse Raider", YOU, L.MZONE);
    ok(
      fresh.ctx(idle({ activates: [c2] })).activation(c2) > 0,
      "without Swords it is still played",
    );
  }
  // e1decb42: Vampire Lady makes us send a Spell from our Deck: an Archfiend deck keeps Pandemonium.
  {
    const { e, put } = board({ player: YOU, phase: 8 });
    const cards = [
      "Pandemonium",
      "Terraforming",
      "Book of Moon",
      "Pandemonium",
      "Mystical Space Typhoon",
      "Pandemonium",
    ].map((n) => put(n, CPU, L.DECK));
    put("Terrorking Archfiend", CPU, L.HAND);
    put("Skull Archfiend of Lightning", CPU, L.HAND);
    e.effect = { code: id("Vampire Lady"), player: YOU };
    const pick = e.auto({
      type: M.SELECT_CARD,
      player: CPU,
      min: 1,
      max: 1,
      selects: cards,
    });
    ok(
      ["Book of Moon", "Mystical Space Typhoon"].includes(
        e.name(cards[pick.indicies[0]].code),
      ),
      "a spare Spell goes, not Pandemonium or Terraforming",
    );
  }
  // Discord 2026-12-08 (wilkiryu): Zombyra the Dark never attacks a Metal Fiend Token: the damage would be ours.
  {
    const { put, ctx } = board({ lp: [1950, 5200] });
    deck(put);
    const zombyra = put("Zombyra the Dark", CPU, L.MZONE, { attack: 5900 }),
      token = put("Metal Fiend Token", YOU, L.MZONE, { attack: 0, defense: 0 });
    ok(
      ctx().attackBackfires(zombyra, token) === true,
      "the Metal Fiend Token sends the battle damage back",
    );
    ok(
      ctx().attackScore(zombyra, token, { dmg: 5900 }) === -100000,
      "so the attack is not made",
    );
    const def = board();
    deck(def.put);
    const z2 = def.put("Zombyra the Dark", CPU, L.MZONE, { attack: 2100 }),
      t2 = def.put("Metal Fiend Token", YOU, L.MZONE, {
        attack: 0,
        defense: 0,
        position: 4,
      });
    ok(
      def.ctx().attackBackfires(z2, t2) === false,
      "in Defense Position (no piercing) it deals nothing: a normal attack",
    );
  }
  // Discord 2026-12-08 (TimeLord): no steal aimed at a monster it cannot affect.
  {
    const { put, ctx } = board();
    deck(put);
    const heart = put("Change of Heart", CPU, L.HAND);
    put("The Agent of Force - Mars", YOU, L.MZONE, { attack: 2500 });
    ok(
      ctx(idle({ activates: [heart] })).activation(heart) === -1,
      "Mars is unaffected by any Spell Cards",
    );
    const throne = board({ relics: [["tyrants_throne"], []] });
    deck(throne.put);
    const h2 = throne.put("Change of Heart", CPU, L.HAND);
    throne.put("Vorse Raider", YOU, L.MZONE, { attack: 3100 });
    ok(
      throne.ctx(idle({ activates: [h2] })).activation(h2) === -1,
      "Tyrant's Throne: their lone monster is unaffected by our Spells",
    );
    const two = board({ relics: [["tyrants_throne"], []] });
    deck(two.put);
    const h3 = two.put("Change of Heart", CPU, L.HAND);
    two.put("Vorse Raider", YOU, L.MZONE);
    two.put("Kuriboh", YOU, L.MZONE, { position: 1 });
    ok(
      two.ctx(idle({ activates: [h3] })).activation(h3) > 0,
      "with two monsters Tyrant's Throne protects neither",
    );
  }
  // 88d7cc24 / eb995559 (0.2.44): Genetic Override makes the player's monsters every Type; Tribe-Infecting Virus declares one.
  {
    const { put, ctx } = board();
    deck(put);
    put("Dark Magician", YOU, L.MZONE, { race: 0x1ffffff });
    put("Jinzo", YOU, L.MZONE, { race: 0x1ffffff });
    const race = ctx().virusRace(0x1ffffff);
    ok(
      race !== null && (race & (race - 1n)) === 0n,
      "one Type is declared, not all of them at once",
    );
  }
  // Replays (when the review folder is present): the CPU's answer at the flagged prompt.
  const folder = "D:/Codex Exports/Replays/flags-20261208/replays/";
  if (fs.existsSync(folder)) {
    const duel = await new MobileDuel(allCards).init([data, scripts]);
    const answerAt = (prefix, step) => {
      const rec = parse(
        gunzipSync(
          fs.readFileSync(
            folder + fs.readdirSync(folder).find((f) => f.startsWith(prefix)),
          ),
        ).toString(),
      );
      duel.start(...rec.start);
      for (let i = 0; i < rec.responses.length; i++) {
        const m = duel.pending,
          r = rec.responses[i];
        assert(m, `no prompt at ${i}`);
        if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
          continue;
        if (m.type === M.SELECT_CHAIN && r.type !== 8) {
          duel.respond({ type: 8, index: null });
          i--;
          continue;
        }
        if (i === step) {
          assert.equal(m.player, 1, "the CPU answers this prompt");
          const a = duel.auto();
          return {
            m,
            a,
            label:
              duel
                .choices(m)
                .find((c) => JSON.stringify(c.response) === JSON.stringify(a))
                ?.label || "",
          };
        }
        duel.respond(r);
      }
      throw Error(`${prefix}: step ${step} not reached`);
    };
    try {
      ok(
        !/Attack/.test(answerAt("0b0bdea3", 16).label),
        "0b0bdea3: no attack into D.D. Warrior",
      );
      ok(
        /Change position · Magician of Faith/.test(
          answerAt("1c0da555", 137).label,
        ),
        "1c0da555: Magician of Faith is flipped before Creature Swap",
      );
      ok(
        !/Ekibyo/.test(answerAt("326aad38", 27).label),
        "326aad38: Ekibyo Drakmord is not put on Gearfried",
      );
      ok(
        answerAt("4ac52769", 10).a.index == null,
        "4ac52769: no second Trap on the summoned monster",
      );
      ok(
        !/Steelcage/.test(answerAt("7f4695f7", 11).label),
        "7f4695f7: no Nightmare's Steelcage under Swords",
      );
      {
        const { m, a } = answerAt("e1decb42", 99);
        ok(
          !["Pandemonium", "Terraforming"].includes(
            duel.name(m.selects[a.indicies[0]].code),
          ),
          "e1decb42: Pandemonium stays in the Deck",
        );
      }
      {
        const { m, a } = answerAt("71311fd0", 201);
        ok(
          duel.name(m.selects[a.indicies[0]].code) === "Magician of Faith",
          "71311fd0: A Man with Wdjat looks at the unseen Set monster (fixed Dec 7)",
        );
      }
      ok(
        !/Rescue Cat/.test(answerAt("e4591931", 1).label),
        "e4591931: no Rescue Cat on its opening turn (fixed Dec 7)",
      );
    } finally {
      try {
        duel.destroy();
      } catch {}
    }
  } else console.log("SKIP replay checks: flags-20261208 folder not present");
  console.log(`PASS cpu flags dec8: ${checks} checks`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
}
