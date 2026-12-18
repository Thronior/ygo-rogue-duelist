// Behaviour flags of 2026-12-13 (builds 0.2.59 / 0.2.60). Each block names the flag it covers; the fixes carry the same
// comments in android/web/duel.js and smart_policy.js. Hand-built boards ask the CPU's policy directly, and the flagged
// replays are stepped when the review folder D:/Codex Exports/Replays/flags-20261213 is on this machine (skipped otherwise).
//   runtime/ai/node.exe android/test_flags_dec13.mjs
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
function board({ turn = 4, player = CPU, phase = 4, lp = [8000, 8000] } = {}) {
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
    aiModifiers: { activeRelics: [[], []], firstPlayer: 0 },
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
      attribute: d.attribute,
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
const hand = (e, c) => ({
  code: c.code,
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});
try {
  // 84dbc93e: Fairy Box was chained to our own Mirror Force at their attack declaration: Mirror Force destroys the attacker,
  // so the coin toss does nothing and the 500 LP upkeep starts early.
  {
    const make = (withMirror) => {
      const { e, put, ctx } = board({ player: YOU, phase: 8 });
      deck(put);
      deck(put, YOU);
      const box = put("Fairy Box", CPU, L.SZONE, { sequence: 1 });
      const mirror = put("Mirror Force", CPU, L.SZONE, { sequence: 2 });
      put("Kuriboh", CPU, L.MZONE, { sequence: 2, position: 4 });
      const attacker = put("Gemini Elf", YOU, L.MZONE, { sequence: 2 });
      e.attackCard = { ...attacker };
      e.attackTarget = null;
      if (withMirror)
        e.activeChain = [
          {
            code: mirror.code,
            player: CPU,
            controller: CPU,
            location: L.SZONE,
            sequence: 2,
            link: 1,
            targets: [],
          },
        ];
      return ctx({
        type: M.SELECT_CHAIN,
        player: CPU,
        selects: [hand(e, box)],
      }).activation(box, true);
    };
    ok(make(true) < 0, "84dbc93e: no Fairy Box on top of our own Mirror Force");
    ok(
      make(false) >= 0,
      "84dbc93e: Fairy Box still answers a 1900 direct attack on its own",
    );
  }
  // 7418add9: Morphing Jar (both players draw 5) was Flip Summoned with an empty Deck and lost the Duel on the spot.
  {
    const make = (mine, theirs) => {
      const { e, put, ctx } = board();
      deck(put, CPU, mine);
      deck(put, YOU, theirs);
      put("Kuriboh", CPU, L.HAND);
      const jar = put("Morphing Jar", CPU, L.MZONE, {
        sequence: 1,
        position: 8,
      });
      put("Gemini Elf", YOU, L.MZONE, { sequence: 2 });
      return ctx({
        type: M.SELECT_IDLECMD,
        player: CPU,
        pos_changes: [hand(e, jar)],
        summons: [],
        to_bp: true,
      }).flipUseful("Morphing Jar", jar);
    };
    ok(
      make(0, 12) === false && make(4, 12) === false,
      "7418add9: no Morphing Jar flip with fewer than 5 cards in our Deck",
    );
    ok(
      make(12, 3) === true,
      "7418add9: Morphing Jar wins when their Deck has fewer than 5 cards and ours has 5",
    );
  }
  // 8b33ef8d: their Book of Moon turned our Thousand-Eyes Restrict face-down (its equip went to the GY); it stayed a Set 0/0.
  {
    const make = (foe) => {
      const { e, put, ctx } = board();
      deck(put);
      deck(put, YOU);
      const ter = put("Thousand-Eyes Restrict", CPU, L.MZONE, {
        sequence: 2,
        position: 8,
        attack: 0,
        defense: 0,
      });
      if (foe) put(foe, YOU, L.MZONE, { sequence: 2 });
      return ctx({
        type: M.SELECT_IDLECMD,
        player: CPU,
        pos_changes: [hand(e, ter)],
        summons: [],
        to_bp: true,
      }).flipUseful("Thousand-Eyes Restrict", ter);
    };
    ok(
      make("Dark Blade") === true,
      "8b33ef8d: a Set Thousand-Eyes Restrict is flipped to take their face-up Dark Blade",
    );
    ok(
      make(null) !== true,
      "8b33ef8d: with nothing of theirs to take it is not forced up",
    );
  }
  // 551ea98e: each Soul Absorption gains 500 LP per banished card on its own; the second copy stayed in hand.
  {
    const { e, put, ctx } = board();
    deck(put);
    deck(put, YOU);
    put("Soul Absorption", CPU, L.SZONE, { sequence: 0, position: 5 });
    const second = put("Soul Absorption", CPU, L.HAND);
    ok(
      ctx({
        type: M.SELECT_IDLECMD,
        player: CPU,
        activates: [hand(e, second)],
        summons: [],
        to_bp: true,
      }).activation(second) >= 0,
      "551ea98e: a second Soul Absorption goes up beside the first",
    );
  }
  // 90eb76b0: Chaos Sorcerer about to be the Tribute for a Level 5-6 monster banishes first (its attack is lost anyway). A
  // Monarch's mandatory trigger needs a second card of theirs, or it would banish one of ours.
  {
    const make = (tribute, extra) => {
      const { e, put, ctx } = board();
      deck(put);
      deck(put, YOU);
      const cs = put("Chaos Sorcerer", CPU, L.MZONE, { sequence: 2 });
      const big = put(tribute, CPU, L.HAND);
      put("Exiled Force", YOU, L.MZONE, { sequence: 2 });
      if (extra) put(extra, YOU, L.MZONE, { sequence: 3 });
      return ctx({
        type: M.SELECT_IDLECMD,
        player: CPU,
        summons: [hand(e, big)],
        activates: [hand(e, cs)],
        to_bp: true,
      }).activation(cs);
    };
    ok(
      make("Summoned Skull") >= 0,
      "90eb76b0: Chaos Sorcerer banishes before it is Tributed for Summoned Skull",
    );
    ok(
      make("Caius the Shadow Monarch") < 0,
      "90eb76b0: with one card of theirs Caius takes it (Chaos Sorcerer would leave it only ours)",
    );
    ok(
      make("Caius the Shadow Monarch", "Kuriboh") >= 0,
      "90eb76b0: with two of theirs Chaos Sorcerer takes one and Caius the other",
    );
  }
  const folder = "D:/Codex Exports/Replays/flags-20261213/replays/";
  if (fs.existsSync(folder)) {
    const duel = await new MobileDuel(allCards).init([data, scripts]);
    const files = fs.readdirSync(folder);
    // A run's randomized cards (ids 191000000+) are not in the replay; a stand-in with the same card type keeps it legal.
    const load = (prefix, map = {}) => {
      const rec = parse(
        gunzipSync(
          fs.readFileSync(folder + files.find((f) => f.startsWith(prefix))),
        ).toString(),
      );
      for (const k of [0, 1, 6, 7])
        if (Array.isArray(rec.start[k]))
          rec.start[k] = rec.start[k].map((c) => map[c] || c);
      return rec;
    };
    // Replays the record up to (not including) response `stop` (to the end without one), and returns the prompt there.
    const play = (rec, stop = Infinity) => {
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
        if (i === stop) return m;
        duel.respond(r);
      }
      return duel.pending;
    };
    const label = (m, a = duel.auto()) =>
      duel
        .choices(m)
        .find((c) => JSON.stringify(c.response) === JSON.stringify(a))?.label ||
      "";
    const labels = (m) => duel.choices(m).map((c) => c.label);
    const names = (side, loc) =>
      duel
        .query(side, loc)
        .filter(Boolean)
        .map((c) => duel.name(c.code));
    // Answers `n` prompts with duel.auto() and returns their labels.
    const follow = (n) => {
      const out = [];
      for (let k = 0; k < n && duel.pending; k++) {
        const m = duel.pending,
          a = duel.auto();
        out.push(label(m, a));
        duel.respond(a);
      }
      return out;
    };
    try {
      // The 0.2.59 freezes: each replay ends in the CPU's Battle Phase, which it never left (Protect the Weak, Ring of
      // Magnetism, A Feint Plan, Jinzo...). fc439b9b (in 0.2.60) fixed that loop; the CPU's turn now ends.
      for (const flag of [
        "0867f175",
        "1fd5c63f",
        "25a3a1a5",
        "2e3b92ab",
        "2f2b266b",
        "32dd2f54",
        "40467b80",
        "533c958a",
        "5896976c",
        "76cc0bc5",
        "7ab18cd7",
        "7fb73fce",
        "82e178e5",
        "86d6635f",
        "870db5e1",
        "8da6b8dd",
        "8f898137",
        "a4a47eb3",
        "a5a9ab5c",
        "a7b85643",
      ]) {
        play(load(flag));
        const turn = duel.turn;
        ok(
          duel.phase === 8 && duel.player === CPU,
          `${flag}: the replay ends in the CPU's Battle Phase`,
        );
        for (let k = 0; k < 40 && duel.pending && duel.turn === turn; k++)
          duel.respond(duel.auto());
        ok(duel.turn !== turn, `${flag}: the CPU leaves its Battle Phase`);
      }
      // 784a3f35 (not a bug): Kycoo the Ghost Destroyer on the CPU's field stops the player banishing from either GY, so
      // Bazoo the Soul-Eater cannot banish Penguin Soldier.
      {
        const m = play(
          load("784a3f35", { 191000010: 21175632, 191000015: 93920745 }),
        );
        ok(
          names(CPU, L.MZONE).includes("Kycoo the Ghost Destroyer") &&
            names(YOU, L.MZONE).includes("Bazoo the Soul-Eater") &&
            names(YOU, L.GRAVE).includes("Penguin Soldier"),
          "784a3f35: Bazoo, Penguin Soldier in the GY and their Kycoo",
        );
        ok(
          !labels(m).some((l) => /Bazoo/.test(l) && /^Activate/.test(l)),
          "784a3f35: Bazoo cannot banish while Kycoo is face-up",
        );
      }
      // 2e53e3e2 / 9a94e3bc (not a bug): Contract with the Abyss needs Tributes whose Levels equal the Ritual Monster's
      // exactly; Relinquished is Level 1 and the players had no Level 1 monster.
      for (const flag of ["2e53e3e2", "9a94e3bc"]) {
        const m = play(load(flag));
        const levels = [
          ...duel.query(YOU, L.HAND),
          ...duel.query(YOU, L.MZONE).filter(Boolean),
        ]
          .filter(
            (c) =>
              duel.name(c.code) !== "Relinquished" && data[c.code]?.type & 1,
          )
          .map((c) => data[c.code].level);
        ok(
          names(YOU, L.HAND).includes("Relinquished") && !levels.includes(1),
          `${flag}: Relinquished in hand, no Level 1 monster to Tribute`,
        );
        ok(
          !labels(m).some((l) => /^Activate.*Contract with the Abyss/.test(l)),
          `${flag}: Contract with the Abyss cannot be activated`,
        );
      }
      // 8b33ef8d: their face-down Thousand-Eyes Restrict (Book of Moon) is a 0/0 worth far more than a Sheep Token, and the
      // CPU whose Thousand-Eyes Restrict it is flips it up to take a monster again.
      {
        const rec = load("8b33ef8d");
        let m = play(rec, 57);
        ok(
          duel.name(m.selects[duel.auto().indicies[0]].code) ===
            "Thousand-Eyes Restrict",
          "8b33ef8d: Dark Blade attacks the Set Thousand-Eyes Restrict, not a Sheep Token",
        );
        play(rec, 74);
        ok(
          follow(3).includes("Change position · Thousand-Eyes Restrict"),
          "8b33ef8d: the owner Flip Summons its Thousand-Eyes Restrict",
        );
      }
      // 0b1d5725: Little D (1100) takes the 0 DEF White Magician Pikeru and Gemini Elf (1900) attacks directly: 1900, not 1100.
      {
        play(load("0b1d5725"), 25);
        ok(
          label(duel.pending) === "Attack · Little D",
          "0b1d5725: the weaker attacker clears the Defense Position monster",
        );
        const turn = duel.turn;
        for (let k = 0; k < 12 && duel.pending && duel.turn === turn; k++)
          duel.respond(duel.auto());
        const hits = duel.logs
          .slice(0, duel.logs.indexOf("Turn 4 · Opponent’s turn"))
          .filter((l) => /^You take/.test(l));
        ok(
          hits.length === 1 && hits[0] === "You take 1900 LP.",
          `0b1d5725: one 1900 direct hit (${hits})`,
        );
      }
      // 84dbc93e: the Strings CPU no longer chains Fairy Box to its own Mirror Force.
      {
        const m = play(load("84dbc93e"), 223);
        ok(
          label(m) === "Do not chain",
          "84dbc93e: no Fairy Box on top of Mirror Force",
        );
      }
      // 7418add9: with 0 cards in its Deck the CPU does not Flip Summon Morphing Jar.
      {
        const m = play(load("7418add9"), 964);
        ok(
          duel.query(CPU, L.DECK).length === 0 &&
            label(m) !== "Change position · Morphing Jar",
          "7418add9: no Morphing Jar flip into a deck-out",
        );
      }
      // 551ea98e: both Soul Absorptions go up.
      {
        play(load("551ea98e"), 138);
        ok(
          follow(4).filter((l) => l === "Activate · Soul Absorption").length ===
            2,
          "551ea98e: the second Soul Absorption is activated too",
        );
      }
      // 90eb76b0: the player had one card (Exiled Force): Caius takes it, so Chaos Sorcerer does not banish it first.
      {
        play(load("90eb76b0"), 70);
        const line = follow(8);
        ok(
          line.includes("Summon · Caius the Shadow Monarch") &&
            !line.some((l) => /Chaos Sorcerer/.test(l)),
          `90eb76b0: Caius, no Chaos Sorcerer banish (${line})`,
        );
      }
      // 91aaef5e: Goblin Attack Force (2300/0) goes to Attack Position against the 1900 Toon Gemini Elf under Swords.
      {
        const m = play(load("91aaef5e"), 52);
        ok(
          label(m) === "Change position · Goblin Attack Force",
          "91aaef5e: Goblin Attack Force back to Attack Position",
        );
      }
      // 47cde0cd (not a bug, user rule 2026-11-06): with Destiny Board still in the Deck the only copies of "N" and "A" stay
      // in hand; Lightning Vortex discards Smashing Ground.
      {
        const m = play(load("47cde0cd"), 150);
        ok(
          duel
            .query(0, L.DECK)
            .some((c) => duel.name(c.code) === "Destiny Board") &&
            duel.name(m.selects[duel.auto().indicies[0]].code) ===
              "Smashing Ground",
          "47cde0cd: Spirit Messages kept while Destiny Board can still win",
        );
      }
    } finally {
      try {
        duel.destroy();
      } catch {}
    }
  } else console.log("SKIP replay checks: flags-20261213 folder not present");
  console.log(`PASS flags dec13: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
