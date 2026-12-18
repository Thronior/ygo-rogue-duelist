// CPU behaviour flags of 2026-12-09 (flag Dec 9). Each block names the flag it covers; the fixes carry the same comments in
// android/web/smart_policy.js, deck_policy.js and duel.js. Hand-built boards ask the CPU's policy directly. The flagged replays
// are then stepped to the flagged prompt when the review folder D:/Codex Exports/Replays/flags-20261209b is on this machine
// (skipped otherwise).
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L, B } from "./web/duel.js";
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
  // 22943d4df5: a flipped Man-Eater Bug (already destroyed by that battle) destroys a monster whose attack is still to come
  // when their attacks left would finish us, not the attacker whose battle is over.
  {
    const { e, put, ctx } = board({ player: YOU, phase: 8, lp: [6200, 4400] });
    deck(put);
    const bug = put("Man-Eater Bug", CPU, L.MZONE, {
      position: 4,
      sequence: 3,
      status: 0x4000,
    });
    const rock = put("The Rock Spirit", YOU, L.MZONE, { sequence: 0 }),
      blow = put("Blowback Dragon", YOU, L.MZONE, { sequence: 2 });
    put("Frontier Wiseman", YOU, L.MZONE, { sequence: 3 });
    put("Mystic Tomato", YOU, L.MZONE, { sequence: 4 });
    e.attacksThisTurn.set("0:2", 1);
    e.attackCard = { controller: YOU, location: L.MZONE, sequence: 2 };
    e.attackTarget = {
      controller: CPU,
      location: L.MZONE,
      sequence: bug.sequence,
    };
    e.effect = { code: id("Man-Eater Bug"), player: CPU };
    const s = ctx({ type: M.SELECT_CARD });
    ok(
      s.targetScore("Man-Eater Bug", rock, {}) >
        s.targetScore("Man-Eater Bug", blow, {}),
      "The Rock Spirit (attack still to come) over the Blowback Dragon whose battle is over",
    );
  }
  // User, Dec 9: when no attack is left to stop, Man-Eater Bug still takes their best monster; a monster that can still attack
  // is taken over a stronger one only while the stats are close: 1000 ATK still to attack vs 3000 ATK done, the 3000 goes.
  {
    const bugBoard = (lp, mons) => {
      const { e, put, ctx } = board({ player: YOU, phase: 8, lp });
      deck(put);
      const bug = put("Man-Eater Bug", CPU, L.MZONE, {
        position: 4,
        sequence: 3,
        status: 0x4000,
      });
      const cards = mons.map(([n, done], i) => {
        const c = put(n, YOU, L.MZONE, { sequence: i });
        if (done) e.attacksThisTurn.set(`0:${i}`, 1);
        return c;
      });
      const last = mons.findIndex(([, done]) => done);
      e.attackCard = { controller: YOU, location: L.MZONE, sequence: last };
      e.attackTarget = {
        controller: CPU,
        location: L.MZONE,
        sequence: bug.sequence,
      };
      e.effect = { code: id("Man-Eater Bug"), player: CPU };
      const s = ctx({ type: M.SELECT_CARD });
      return cards.map((c) => s.targetScore("Man-Eater Bug", c, {}));
    };
    {
      const [weak, big] = bugBoard(
        [8000, 8000],
        [
          ["Neo the Magic Swordsman", true],
          ["Blue-Eyes White Dragon", true],
        ],
      );
      ok(big > weak, "every attack done: the biggest monster");
    }
    {
      const [still, big] = bugBoard(
        [8000, 8000],
        [
          ["Giant Soldier of Stone", false],
          ["Blue-Eyes White Dragon", true],
        ],
      );
      ok(big > still, "1300 ATK still to attack vs 3000 ATK done: Blue-Eyes");
    }
    {
      const [still, big] = bugBoard(
        [8000, 8000],
        [
          ["Gemini Elf", false],
          ["Vorse Raider", true],
        ],
      );
      ok(
        still > big,
        "1900 ATK still to attack vs 1900 ATK done: the one still to attack",
      );
    }
    {
      const [still, big] = bugBoard(
        [8000, 1500],
        [
          ["Gemini Elf", false],
          ["Blue-Eyes White Dragon", true],
        ],
      );
      ok(
        still > big,
        "its attack would be lethal: the attacker, even beside Blue-Eyes",
      );
    }
  }
  // 4746656673: Torrential Tribute is not chained to our own Crush Card Virus, which already destroys the summoned Ms. Judge.
  {
    const { e, put, ctx } = board({ player: YOU });
    deck(put);
    const judge = put("Ms. Judge", YOU, L.MZONE, { attack: 1800 });
    put("Crush Card Virus", CPU, L.SZONE, { position: 1, sequence: 1 });
    const torrential = put("Torrential Tribute", CPU, L.SZONE, { sequence: 2 });
    e.lastSummoned = [
      { controller: YOU, location: L.MZONE, sequence: judge.sequence },
    ];
    e.activeChain = [
      {
        code: id("Crush Card Virus"),
        player: CPU,
        location: L.SZONE,
        sequence: 1,
        targets: [],
        link: 1,
      },
    ];
    ok(
      ctx({ selects: [torrential] }).activation(torrential, true) === -1,
      "no Torrential Tribute on top of Crush Card Virus",
    );
  }
  // 5bee6c78ac: with Share the Pain in hand, Des Dendle stays a monster (the Tribute) instead of equipping to Vampiric Orchis.
  {
    const { put, ctx } = board();
    deck(put);
    put("Vampiric Orchis", CPU, L.MZONE, { sequence: 3 });
    const dendle = put("Des Dendle", CPU, L.MZONE, {
      position: 4,
      sequence: 4,
    });
    put("Share the Pain", CPU, L.HAND);
    put("Dark Magician", YOU, L.MZONE);
    ok(
      ctx(idle({ activates: [dendle] })).activation(dendle) === -1,
      "Des Dendle is kept as the Tribute for Share the Pain",
    );
    const plain = board();
    deck(plain.put);
    plain.put("Vampiric Orchis", CPU, L.MZONE, { sequence: 3 });
    const d2 = plain.put("Des Dendle", CPU, L.MZONE, {
      position: 4,
      sequence: 4,
    });
    plain.put("Dark Magician", YOU, L.MZONE);
    ok(
      plain.ctx(idle({ activates: [d2] })).activation(d2) > 0,
      "without Share the Pain it still equips",
    );
  }
  // 6ec9fe4d4c: under Reversed Remedy our burn heals them and our LP gain hurts us: no Fire Princess / Cure Mermaid line.
  {
    const { put, ctx } = board({ relics: [[], ["cursed_reversed_remedy"]] });
    deck(put);
    const princess = put("Fire Princess", CPU, L.HAND);
    ok(
      !ctx(idle({ summons: [princess] })).summonUtility(princess),
      "Fire Princess is no reason to summon under Reversed Remedy",
    );
    const plain = board();
    deck(plain.put);
    const p2 = plain.put("Fire Princess", CPU, L.HAND);
    ok(
      plain.ctx(idle({ summons: [p2] })).summonUtility(p2),
      "without it Fire Princess is still summoned for her burn",
    );
  }
  // 78b20bfd2a (Tag): at 700 LP, Summoned Skull attacks the 2250 Amazoness Swords Woman (250 comes back) so Horus LV8 can
  // attack directly for their last 2825; Horus LV8 itself (750 back) does not.
  {
    const { put, ctx } = board({ phase: 8, lp: [2825, 700] });
    deck(put);
    const skull = put("Summoned Skull", CPU, L.MZONE, { sequence: 0 }),
      lv8 = put("Horus the Black Flame Dragon LV8", CPU, L.MZONE, {
        sequence: 1,
      });
    put("Horus the Black Flame Dragon LV6", CPU, L.MZONE, {
      sequence: 2,
      attack_count: 1,
    });
    const sw = put("Amazoness Swords Woman", YOU, L.MZONE, { attack: 2250 });
    const s = ctx({
      type: M.SELECT_BATTLECMD,
      attacks: [skull, lv8],
      to_m2: true,
      to_ep: true,
    });
    ok(
      s.attackBackfires(skull, sw) && s.backfireFinishes(skull, sw),
      "the backfiring attack opens lethal",
    );
    ok(
      s.attackScore(skull, sw, { dmg: 0 }) > -100000,
      "so Summoned Skull attacks Swords Woman",
    );
    ok(
      s.attackScore(lv8, sw, { dmg: 0 }) === -100000,
      "Horus LV8 would take 750 at 700 LP: not that one",
    );
    const far = board({ phase: 8, lp: [8000, 700] });
    deck(far.put);
    const k2 = far.put("Summoned Skull", CPU, L.MZONE),
      w2 = far.put("Amazoness Swords Woman", YOU, L.MZONE, { attack: 2250 });
    ok(
      far.ctx({ type: M.SELECT_BATTLECMD }).attackScore(k2, w2, { dmg: 0 }) ===
        -100000,
      "no lethal behind it: still no attack into Swords Woman",
    );
  }
  // 6aa32c3f6a / e1688b20fa: Berserk Gorilla must attack (no Main Phase 2 / End Phase offered) and its only target is
  // Amazoness Swords Woman: the CPU attacks instead of answering End Phase, which the core refused (the duel stood still).
  {
    const { e, put } = board({ phase: 8, lp: [6900, 3300] });
    deck(put);
    const gorilla = put("Berserk Gorilla", CPU, L.MZONE, { sequence: 1 }),
      exiled = put("Exiled Force", CPU, L.MZONE, { sequence: 2 });
    put("Amazoness Swords Woman", YOU, L.MZONE);
    const a = e.auto({
      type: M.SELECT_BATTLECMD,
      player: CPU,
      chains: [],
      attacks: [gorilla, exiled],
      to_m2: false,
      to_ep: false,
    });
    ok(
      a.action === B.SELECT_BATTLE && a.index === 0,
      "Berserk Gorilla attacks (it destroys Swords Woman), not a 1000 ATK Exiled Force suicide or End Phase",
    );
  }
  // c03e8aa02e: Cat's Ear Tribe is summoned face-up (in Attack Position an attacker made 200 ATK trades with it), not Set.
  {
    const { put, ctx } = board();
    deck(put);
    const cat = put("Cat's Ear Tribe", CPU, L.HAND);
    put("Ms. Judge", YOU, L.MZONE);
    ok(
      ctx(idle({ summons: [cat], monster_sets: [cat] })).summonUtility(cat),
      "Cat's Ear Tribe is worth summoning",
    );
    const boosted = board();
    deck(boosted.put);
    const c2 = boosted.put("Cat's Ear Tribe", CPU, L.HAND);
    boosted.put("Ms. Judge", YOU, L.MZONE, { attack: 2300 });
    ok(
      !boosted.ctx(idle({ summons: [c2] })).summonUtility(c2),
      "not while their monster has an ATK boost (200 + boost beats it)",
    );
  }
  // f8e38adac7: Dandylion is Set, not summoned in Attack Position.
  {
    const { put, ctx } = board();
    deck(put);
    const dandy = put("Dandylion", CPU, L.HAND);
    ok(
      ctx(idle({ summons: [dandy], monster_sets: [dandy] })).preferSet(dandy),
      "Dandylion prefers a Set",
    );
  }
  // fc57eb9ee3: no Dark Hole on the Seiyaryu our Normal Set (2 Tributes) just put down.
  {
    const { e, put, ctx } = board();
    deck(put);
    const sei = put("Seiyaryu", CPU, L.MZONE, { position: 8, sequence: 2 });
    const hole = put("Dark Hole", CPU, L.HAND);
    put("Des Koala", YOU, L.MZONE);
    put("Man-Eater Bug", YOU, L.MZONE, { position: 4 });
    put("Old Vindictive Magician", YOU, L.MZONE, { position: 8 });
    e.normalSummoned = [null, { turn: 5, code: sei.code, sequence: 2 }];
    ok(
      ctx(idle({ activates: [hole] })).activation(hole) === -1,
      "Dark Hole waits",
    );
  }
  // 0dc1b7ba53: their Kaiser Colosseum (1 monster) leaves us one place: Tiki Soul is not chained to our Embodiment of Apophis
  // (it resolved first, took the place and Apophis was never summoned).
  {
    const { e, put, ctx } = board();
    deck(put);
    put("Legendary Flame Lord", YOU, L.MZONE);
    put("Kaiser Colosseum", YOU, L.SZONE, { position: 1 });
    put("Embodiment of Apophis", CPU, L.SZONE, { position: 1, sequence: 3 });
    const tiki = put("Tiki Soul", CPU, L.SZONE, { sequence: 1 });
    e.activeChain = [
      {
        code: id("Embodiment of Apophis"),
        player: CPU,
        location: L.SZONE,
        sequence: 3,
        targets: [],
        link: 1,
      },
    ];
    ok(
      ctx({ selects: [tiki] }).activation(tiki, true) === -1,
      "no second Trap Monster for the one place left",
    );
  }
  // Replays (when the review folder is present): the CPU's answer at the flagged prompt.
  const folder = "D:/Codex Exports/Replays/flags-20261209b/replays/";
  if (fs.existsSync(folder)) {
    const duel = await new MobileDuel(allCards).init([data, scripts]);
    const load = (prefix) =>
      parse(
        gunzipSync(
          fs.readFileSync(
            folder + fs.readdirSync(folder).find((f) => f.startsWith(prefix)),
          ),
        ).toString(),
      );
    const play = (rec, stop) => {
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
    const label = (m, a) =>
      duel
        .choices(m)
        .find((c) => JSON.stringify(c.response) === JSON.stringify(a))?.label ||
      "";
    const answerAt = (prefix, step) => {
      const m = play(load(prefix), step);
      assert.equal(m.player, 1, "the CPU answers this prompt");
      const a = duel.auto();
      return { m, a, label: label(m, a) };
    };
    // After the last recorded answer, the CPU plays on alone; returns what it did.
    const playOn = (prefix, steps) => {
      play(load(prefix), Infinity);
      const done = [];
      for (let k = 0; k < steps && duel.pending && !duel.finished; k++) {
        const m = duel.pending,
          a = duel.auto();
        done.push(`P${m.player} ${label(m, a)}`);
        duel.respond(a);
      }
      return done;
    };
    try {
      {
        const { m, a } = answerAt("22943d4df5", 168);
        ok(
          duel.name(m.selects[a.indicies[0]].code) === "The Rock Spirit",
          "22943d4df5: Man-Eater Bug destroys The Rock Spirit",
        );
      }
      ok(
        answerAt("0dc1b7ba53", 44).a.index == null,
        "0dc1b7ba53: Tiki Soul is not chained to Embodiment of Apophis under Kaiser Colosseum",
      );
      ok(
        answerAt("4746656673", 217).a.index == null,
        "4746656673: Torrential Tribute is not chained to Crush Card Virus",
      );
      ok(
        answerAt("5bee6c78ac", 34).a.index == null,
        "5bee6c78ac: Des Dendle is not equipped",
      );
      ok(
        /Summon · Cat's Ear Tribe/.test(answerAt("c03e8aa02e", 15).label),
        "c03e8aa02e: Cat's Ear Tribe is summoned",
      );
      ok(
        !/Shield & Sword/.test(answerAt("c6026f9e61", 86).label),
        "c6026f9e61: no second Shield & Sword",
      );
      ok(
        /Set · Dandylion/.test(answerAt("f8e38adac7", 11).label),
        "f8e38adac7: Dandylion is Set",
      );
      ok(
        !/Dark Hole/.test(answerAt("fc57eb9ee3", 100).label),
        "fc57eb9ee3: no Dark Hole on our just-Set Seiyaryu",
      );
      {
        const done = playOn("78b20bfd2a", 30);
        ok(
          done.some((x) => /Attack · Summoned Skull/.test(x)) &&
            duel.finished?.player === 1,
          "78b20bfd2a: the CPU attacks over Swords Woman and wins",
        );
      }
      for (const prefix of ["6aa32c3f6a", "e1688b20fa"]) {
        const done = playOn(prefix, 3);
        ok(
          /Attack · Berserk Gorilla/.test(done[0]),
          `${prefix}: the forced Berserk Gorilla attacks (was a refused End Phase)`,
        );
      }
    } finally {
      try {
        duel.destroy();
      } catch {}
    }
  } else console.log("SKIP replay checks: flags-20261209b folder not present");
  console.log(`PASS cpu flags dec9: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
