// cpu-decks forum review 2026-12-14, elements group (Heishin T3, Para and Dox TF Gate 4, Judge Man T1, Zombie Apocalypse).
// Each rule is asked directly on a hand-built board, for both seats, with a negative and a control case. The rules carry
// the tag "cpu-decks forum review 2026-12-14 (elements group" in android/web/smart_policy.js, cpu-combos.js and
// dna-surgery-policy.js.
//   runtime/ai/node.exe android/test_cpudecks_elements_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
import { dnaSurgeryRace } from "./web/dna-surgery-policy.js";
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
function board(cpu, { mine = true, phase = 4, lp = [8000, 8000] } = {}) {
  const foe = 1 - cpu,
    e = new MobileDuel(allCards);
  Object.assign(e, {
    data,
    lp: [...lp],
    turn: 4,
    player: mine ? cpu : foe,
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
      race: d.race,
      status: 0,
      ...more,
    };
    list.push(c);
    return c;
  };
  for (let i = 0; i < 12; i++) {
    put("Kuriboh", cpu, L.DECK);
    put("Kuriboh", foe, L.DECK);
  }
  const ctx = (prompt) => smartContext(e, cpu, L, prompt);
  const idle = (extra = {}) =>
    ctx({
      type: M.SELECT_IDLECMD,
      player: cpu,
      activates: [],
      summons: [],
      monster_sets: [],
      pos_changes: [],
      to_bp: true,
      ...extra,
    });
  const chainCtx = (cards) =>
    ctx({ type: M.SELECT_CHAIN, player: cpu, selects: cards });
  const link = (name, side, targets = []) => ({
    code: id(name),
    player: side,
    controller: side,
    location: L.HAND,
    sequence: 0,
    link: e.activeChain.length + 1,
    targets,
  });
  return { e, put, ctx, idle, chainCtx, link, cpu, foe };
}
const sid = (c) => ({
  code: c.code,
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});
try {
  for (const cpu of [0, 1]) {
    const seat = ` (seat ${cpu})`;
    // Mausoleum of the Emperor: laid from the hand and used for a Level 7 in hand; not for a Level 4 hand, nor at 3000 LP.
    {
      const make = (monster, lp = 8000, onField = false) => {
        const b = board(cpu, { lp: cpu ? [8000, lp] : [lp, 8000] });
        b.put(monster, b.cpu, L.HAND);
        b.put("Dunames Dark Witch", b.foe, L.MZONE);
        const m = onField
          ? b.put("Mausoleum of the Emperor", b.cpu, L.SZONE, {
              sequence: 5,
              position: 5,
            })
          : b.put("Mausoleum of the Emperor", b.cpu, L.HAND);
        return b.idle({ activates: [sid(m)] }).activation(m);
      };
      ok(
        make("Sanga of the Thunder") >= 80,
        "Mausoleum is laid with Sanga of the Thunder in hand" + seat,
      );
      ok(
        make("Sanga of the Thunder", 8000, true) >= 80,
        "a face-up Mausoleum Normal Summons Sanga of the Thunder" + seat,
      );
      ok(
        make("Kuriboh") < 0,
        "no Mausoleum for a hand of Level 4 or lower monsters" + seat,
      );
      ok(
        make("Sanga of the Thunder", 3000, true) < 0,
        "no 2000 LP Mausoleum at 3000 LP" + seat,
      );
      const b = board(cpu);
      b.put("Sanga of the Thunder", b.cpu, L.HAND);
      const s = b.put("Summoned Skull", b.cpu, L.HAND);
      b.put("Mausoleum of the Emperor", b.cpu, L.SZONE, {
        sequence: 5,
        position: 5,
      });
      b.e.effect = { code: id("Mausoleum of the Emperor") };
      const base = BigInt(id("Mausoleum of the Emperor")) << 20n;
      ok(
        b
          .ctx({ type: M.SELECT_OPTION, player: b.cpu })
          .resourceOption([base | 1n, base | 2n]) === 1,
        "Mausoleum pays 2000 LP for the stronger Level 7" + seat,
      );
      ok(
        b
          .ctx({ type: M.SELECT_CARD, player: b.cpu })
          .targetScore(
            "Mausoleum of the Emperor",
            b.e.query(b.cpu, L.HAND)[0],
            {},
          ) >
          b
            .ctx({ type: M.SELECT_CARD, player: b.cpu })
            .targetScore("Mausoleum of the Emperor", s, {}),
        "Mausoleum picks Sanga over Summoned Skull" + seat,
      );
    }
    // Sanga of the Thunder: attacked by a stronger monster, its ATK-0 effect is used; a weaker attacker is left alone.
    {
      const make = (attacker) => {
        const b = board(cpu, { mine: false, phase: 8 });
        const s = b.put("Sanga of the Thunder", b.cpu, L.MZONE, {
          sequence: 2,
        });
        const a = b.put(attacker, b.foe, L.MZONE, { sequence: 1 });
        b.e.attackCard = { ...a };
        b.e.attackTarget = { ...s };
        return b.chainCtx([sid(s)]).activation(s, true);
      };
      ok(
        make("Blue-Eyes White Dragon") >= 0,
        "Sanga of the Thunder zeroes an attacking Blue-Eyes" + seat,
      );
      ok(
        make("Kuriboh") < 0,
        "Sanga keeps its effect against a Kuriboh it beats anyway" + seat,
      );
    }
    // Maryokutai: negates their removal Spell, not a harmless one.
    {
      const make = (spell) => {
        const b = board(cpu, { mine: false });
        const m = b.put("Maryokutai", b.cpu, L.MZONE, { sequence: 1 });
        b.e.activeChain = [b.link(spell, b.foe)];
        b.e.effect = { code: id(spell), player: b.foe };
        return b.chainCtx([sid(m)]).activation(m, true);
      };
      ok(make("Raigeki") >= 0, "Maryokutai negates their Raigeki" + seat);
      ok(
        make("Banner of Courage") < 0,
        "Maryokutai lets Banner of Courage resolve" + seat,
      );
    }
    // Tytannial (the plants group's rule): Tributes Rose Witch to stop Brain Control on itself.
    {
      const b = board(cpu, { mine: false });
      const t = b.put("Tytannial, Princess of Camellias", b.cpu, L.MZONE, {
        sequence: 1,
      });
      b.put("Rose Witch", b.cpu, L.MZONE, { sequence: 2 });
      b.e.activeChain = [b.link("Brain Control", b.foe, [sid(t)])];
      ok(
        b.chainCtx([sid(t)]).activation(t, true) >= 0,
        "Tytannial pays Rose Witch to stop Brain Control on itself" + seat,
      );
    }
    // Tribute Doll: a Set Spear Cretin becomes Suijin; nothing to bring without a Level 7.
    {
      const make = (big) => {
        const b = board(cpu);
        b.put("Spear Cretin", b.cpu, L.MZONE, { sequence: 1, position: 8 });
        if (big) b.put(big, b.cpu, L.HAND);
        const d = b.put("Tribute Doll", b.cpu, L.HAND);
        return b.idle({ activates: [sid(d)] }).activation(d);
      };
      ok(
        make("Suijin") >= 80,
        "Tribute Doll turns Spear Cretin into Suijin" + seat,
      );
      ok(
        make("Summoned Skull") < 0,
        "Tribute Doll needs a Level 7 (Summoned Skull is 6)" + seat,
      );
    }
    // Ante: played with Gate Guardian in hand, and Gate Guardian is revealed; not with only Level 4s.
    {
      const make = (card) => {
        const b = board(cpu);
        b.put("Kuriboh", b.foe, L.HAND);
        const g = b.put(card, b.cpu, L.HAND);
        const k = b.put("Cannon Soldier", b.cpu, L.HAND);
        const a = b.put("Ante", b.cpu, L.HAND);
        const x = b.idle({ activates: [sid(a)] });
        return {
          value: x.activation(a),
          pick: x.targetScore("Ante", g, {}) > x.targetScore("Ante", k, {}),
        };
      };
      const gate = make("Gate Guardian");
      ok(
        gate.value >= 0 && gate.pick,
        "Ante is played with Gate Guardian, which is revealed" + seat,
      );
      ok(
        make("Mystic Tomato").value < 0,
        "no Ante with only Level 4 monsters" + seat,
      );
    }
    // Foolish Burial: Kazejin to the GY for the Premature Burial in hand, never Gate Guardian; no revive, no Burial.
    {
      const make = (revive) => {
        const b = board(cpu);
        const k = b.put("Kazejin", b.cpu, L.DECK);
        const g = b.put("Gate Guardian", b.cpu, L.DECK);
        if (revive) b.put(revive, b.cpu, L.HAND);
        const f = b.put("Foolish Burial", b.cpu, L.HAND);
        const x = b.idle({ activates: [sid(f)] });
        return {
          value: x.activation(f),
          pick:
            x.targetScore("Foolish Burial", k, {}) >
            x.targetScore("Foolish Burial", g, {}),
        };
      };
      const yes = make("Premature Burial");
      ok(
        yes.value >= 0 && yes.pick,
        "Foolish Burial sends Kazejin for Premature Burial" + seat,
      );
      ok(make(null).value < 0, "no Foolish Burial without a revive" + seat);
    }
    // Half or Nothing: against an attack that destroys ours; not against one ours wins.
    {
      const make = (attacker) => {
        const b = board(cpu, { mine: false, phase: 8 });
        const j = b.put("Judge Man", b.cpu, L.MZONE, { sequence: 2 });
        const a = b.put(attacker, b.foe, L.MZONE, { sequence: 1 });
        const h = b.put("Half or Nothing", b.cpu, L.SZONE, { sequence: 0 });
        b.e.attackCard = { ...a };
        b.e.attackTarget = { ...j };
        return b.chainCtx([sid(h)]).activation(h, true);
      };
      ok(
        make("Blue-Eyes White Dragon") >= 0,
        "Half or Nothing answers Blue-Eyes attacking Judge Man" + seat,
      );
      ok(
        make("Kuriboh") < 0,
        "Half or Nothing waits while Judge Man wins the battle" + seat,
      );
    }
    // Light of Judgment: field mode against their stronger monster in our Main Phase; hand mode at their End Phase.
    {
      const make = (foe, mine, phase) => {
        const b = board(cpu, { mine, phase });
        b.put("The Sanctuary in the Sky", b.cpu, L.SZONE, {
          sequence: 5,
          position: 5,
        });
        b.put("Lady of Faith", b.cpu, L.HAND);
        b.put("Kuriboh", b.foe, L.HAND);
        b.put("Pot of Greed", b.foe, L.HAND);
        b.put("Judge Man", b.cpu, L.MZONE, { sequence: 2 });
        b.put(foe, b.foe, L.MZONE, { sequence: 2 });
        const l = b.put("Light of Judgment", b.cpu, L.SZONE, { sequence: 0 });
        const x = mine ? b.idle({ activates: [sid(l)] }) : b.chainCtx([sid(l)]);
        b.e.effect = { code: id("Light of Judgment") };
        const base = BigInt(id("Light of Judgment")) << 20n;
        return {
          value: x.activation(l, !mine),
          option: x.resourceOption([base, base | 1n]),
        };
      };
      const blue = make("Blue-Eyes White Dragon", true, 4);
      ok(
        blue.value >= 80 && blue.option === 0,
        "Light of Judgment sends their Blue-Eyes to the GY in our Main Phase" +
          seat,
      );
      ok(
        make("Kuriboh", true, 4).value < 0,
        "no Light of Judgment in our Main Phase when Judge Man is the strongest" +
          seat,
      );
      const end = make("Kuriboh", false, 0x200);
      ok(
        end.value >= 0 && end.option === 1,
        "Light of Judgment discards from their hand at their End Phase" + seat,
      );
    }
    // Judgment of Anubis: kept when their Heavy Storm only hits the Anubis; used when it protects another card.
    {
      const make = (other) => {
        const b = board(cpu, { mine: false });
        const a = b.put("Judgment of Anubis", b.cpu, L.SZONE, { sequence: 0 });
        if (other) b.put(other, b.cpu, L.SZONE, { sequence: 1, position: 5 });
        b.e.activeChain = [b.link("Heavy Storm", b.foe)];
        b.e.effect = { code: id("Heavy Storm"), player: b.foe };
        return b.chainCtx([sid(a)]).activation(a, true);
      };
      ok(
        make(null) < 0,
        "Judgment of Anubis is not spent on a Heavy Storm that only destroys itself" +
          seat,
      );
      ok(
        make("Life Absorbing Machine") >= 0,
        "Judgment of Anubis protects Life Absorbing Machine from Heavy Storm" +
          seat,
      );
    }
    // Solemn Judgment: with a face-up Life Absorbing Machine, not in their turn; without it, as before.
    {
      const make = (machine) => {
        const b = board(cpu, { mine: false });
        const s = b.put("Solemn Judgment", b.cpu, L.SZONE, { sequence: 0 });
        if (machine)
          b.put("Life Absorbing Machine", b.cpu, L.SZONE, {
            sequence: 1,
            position: 5,
          });
        b.e.summoningPlayer = b.foe;
        b.e.chainDepth = 0;
        return b.chainCtx([sid(s)]).activation(s, true);
      };
      ok(
        make(true) < 0,
        "Solemn Judgment waits for our turn beside Life Absorbing Machine" +
          seat,
      );
      ok(
        make(false) >= 0,
        "Solemn Judgment negates their summon without Life Absorbing Machine" +
          seat,
      );
    }
    // The Agent of Judgment - Saturn: not summoned without The Sanctuary in the Sky or with fewer LP.
    {
      const make = (sanctuary, lp) => {
        const b = board(cpu, { lp: cpu ? [8000, lp] : [lp, 8000] });
        if (sanctuary)
          b.put("The Sanctuary in the Sky", b.cpu, L.SZONE, {
            sequence: 5,
            position: 5,
          });
        const s = b.put("The Agent of Judgment - Saturn", b.cpu, L.HAND);
        return b.idle({ summons: [sid(s)] }).summonScore(s);
      };
      ok(
        make(false, 9000) < 0,
        "no Saturn without The Sanctuary in the Sky" + seat,
      );
      ok(make(true, 7000) < 0, "no Saturn with fewer LP than theirs" + seat);
      ok(make(true, 9000) >= 0, "Saturn with Sanctuary and more LP" + seat);
      const b = board(cpu, { lp: cpu ? [8000, 4700] : [4700, 8000] });
      b.put("Dunames Dark Witch", b.foe, L.MZONE);
      b.put("Lady of Faith", b.cpu, L.MZONE, { position: 4 });
      const s = b.put("The Agent of Judgment - Saturn", b.cpu, L.HAND);
      ok(
        b.idle({ summons: [sid(s)] }).summonScore(s) >= 0,
        "Saturn still comes out as the only monster that beats their 1800 attacker" +
          seat,
      );
    }
    // Soul-Absorbing Bone Tower: Summoned (not Set) beside a face-up Zombie; revives and Pyramid Turtle bring a second Tower.
    {
      const make = (zombie) => {
        const b = board(cpu);
        if (zombie) b.put(zombie, b.cpu, L.MZONE, { position: 4 });
        const t = b.put("Soul-Absorbing Bone Tower", b.cpu, L.HAND);
        b.put("Gemini Elf", b.foe, L.MZONE);
        return b
          .idle({ summons: [sid(t)], monster_sets: [sid(t)] })
          .preferSet(t);
      };
      ok(
        make("Soul-Absorbing Bone Tower") === false,
        "a second Bone Tower is Summoned face-up" + seat,
      );
      const r = (tower) => {
        const b = board(cpu);
        if (tower)
          b.put("Soul-Absorbing Bone Tower", b.cpu, L.MZONE, { position: 4 });
        const t = b.put("Soul-Absorbing Bone Tower", b.cpu, L.GRAVE);
        const g = b.put("Gilasaurus", b.cpu, L.GRAVE);
        const x = b.ctx({ type: M.SELECT_CARD, player: b.cpu });
        return (
          x.targetScore("Monster Reborn", t, {}) >
          x.targetScore("Monster Reborn", g, {})
        );
      };
      ok(
        r(true),
        "Monster Reborn takes the second Bone Tower over Gilasaurus" + seat,
      );
      ok(
        !r(false),
        "with no Tower up, Monster Reborn keeps its usual pick (Gilasaurus)" +
          seat,
      );
    }
    // Terraforming, then Reasoning, then Enchanting Fitting Room.
    {
      const b = board(cpu);
      b.put("The Sanctuary in the Sky", b.cpu, L.DECK);
      b.put("Judge Man", b.cpu, L.DECK);
      const t = b.put("Terraforming", b.cpu, L.HAND),
        r = b.put("Reasoning", b.cpu, L.HAND),
        f = b.put("Enchanting Fitting Room", b.cpu, L.HAND);
      const x = b.idle({ activates: [sid(t), sid(r), sid(f)] }),
        vt = x.activation(t),
        vr = x.activation(r),
        vf = x.activation(f);
      ok(
        vt > vr && vr > vf,
        `Terraforming ${vt} > Reasoning ${vr} > Enchanting Fitting Room ${vf}` +
          seat,
      );
      const c = board(cpu);
      c.put("Judge Man", c.cpu, L.DECK);
      const r2 = c.put("Reasoning", c.cpu, L.HAND);
      ok(
        c.idle({ activates: [sid(r2)] }).activation(r2) <= 85,
        "Reasoning alone keeps its usual value" + seat,
      );
    }
    // Ms. Judge is Summoned face-up.
    {
      const b = board(cpu);
      const m = b.put("Ms. Judge", b.cpu, L.HAND);
      b.put("Blue-Eyes White Dragon", b.foe, L.MZONE);
      ok(
        b.idle({ summons: [sid(m)], monster_sets: [sid(m)] }).preferSet(m) ===
          false,
        "Ms. Judge is never Set" + seat,
      );
    }
    // DNA Surgery beside our Bone Tower declares Zombie; with no Tower it waits.
    {
      const make = (tower) => {
        const b = board(cpu, { mine: false, phase: 0x200 });
        if (tower)
          b.put("Soul-Absorbing Bone Tower", b.cpu, L.MZONE, { sequence: 1 });
        b.put("Pyramid Turtle", b.cpu, L.MZONE, { sequence: 2 });
        const d = b.put("DNA Surgery", b.cpu, L.SZONE, { sequence: 0 });
        return { value: b.chainCtx([sid(d)]).activation(d, true), b };
      };
      const yes = make(true);
      ok(
        yes.value >= 0,
        "DNA Surgery goes up beside Soul-Absorbing Bone Tower" + seat,
      );
      ok(make(false).value < 0, "DNA Surgery waits with no Bone Tower" + seat);
      yes.b.e.effect = { code: id("DNA Surgery") };
      ok(
        dnaSurgeryRace(yes.b.e, cpu, L, 0x1ffffff) === 16n,
        "DNA Surgery declares Zombie beside the Bone Tower" + seat,
      );
    }
    // Dragged Down into the Grave: when their hand is the bigger one; their monster is discarded first.
    {
      const make = (theirs) => {
        const b = board(cpu);
        for (let i = 0; i < theirs; i++)
          b.put(i ? "Pot of Greed" : "Blue-Eyes White Dragon", b.foe, L.HAND);
        b.put("Pyramid Turtle", b.cpu, L.HAND);
        const d = b.put("Dragged Down into the Grave", b.cpu, L.HAND);
        const x = b.idle({ activates: [sid(d)] });
        const h = b.e.query(b.foe, L.HAND);
        return {
          value: x.activation(d),
          pick:
            h.length > 1 &&
            x.targetScore("Dragged Down into the Grave", h[0], {}) >
              x.targetScore("Dragged Down into the Grave", h[1], {}),
        };
      };
      const big = make(4);
      ok(
        big.value >= 0 && big.pick,
        "Dragged Down into the Grave against a 4-card hand takes their monster" +
          seat,
      );
      ok(
        make(1).value < 0,
        "no Dragged Down into the Grave against a 1-card hand" + seat,
      );
    }
    // Monster Gate with an empty field: Hand of Nephthys is Normal Summoned as its Tribute; not with a monster on the field.
    {
      const make = (mine) => {
        const b = board(cpu);
        for (let i = 0; i < 30; i++) b.put("Summoned Skull", b.cpu, L.DECK);
        const h = b.put("Hand of Nephthys", b.cpu, L.HAND);
        b.put("Monster Gate", b.cpu, L.HAND);
        if (mine) b.put(mine, b.cpu, L.MZONE);
        b.put("Dunames Dark Witch", b.foe, L.MZONE);
        return b
          .idle({ summons: [sid(h)], monster_sets: [sid(h)] })
          .comboChoice(() => true);
      };
      ok(
        make(null)?.id === "monster-gate",
        "Hand of Nephthys is summoned as the Monster Gate Tribute on an empty field" +
          seat,
      );
      ok(
        make("Kuriboh")?.id !== "monster-gate",
        "no Monster Gate line when a monster of ours can be the Tribute" + seat,
      );
    }
    // Decayed Commander with Zombie Tiger in hand is a two-body Normal Summon line.
    {
      const make = (tiger) => {
        const b = board(cpu);
        const d = b.put("Decayed Commander", b.cpu, L.HAND);
        if (tiger) b.put("Zombie Tiger", b.cpu, L.HAND);
        b.put("Kuriboh", b.foe, L.MZONE);
        return b
          .idle({ summons: [sid(d)], monster_sets: [sid(d)] })
          .comboChoice(() => true);
      };
      ok(
        make(true)?.id === "decayed-commander",
        "Decayed Commander is Normal Summoned for Zombie Tiger" + seat,
      );
      ok(
        make(false)?.id !== "decayed-commander",
        "no Decayed Commander line without Zombie Tiger" + seat,
      );
    }
  }
  console.log(`test_cpudecks_elements_dec14: ${checks} checks passed`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
