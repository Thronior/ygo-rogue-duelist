// cpu-decks forum review 2026-12-14, plants group (Eriko's Gigaplant T2/T3, Xaddgx's Dandylion T2, Infernal Flame Emperor
// and Ultimate Baseball Kid). Hand-built boards ask the CPU's policy directly, for both seats, each rule with a negative
// and a control case.
//   runtime/ai/node.exe android/test_cpudecks_plants_dec14.mjs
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
function board(
  CPU,
  { turn = 4, player = CPU, phase = 4, lp = [8000, 8000] } = {},
) {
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
      race: d.race,
      status: 0,
      ...more,
    };
    list.push(c);
    return c;
  };
  return { e, put, ctx: (prompt) => smartContext(e, CPU, L, prompt) };
}
const filler = (put, side, n = 10) => {
  for (let i = 0; i < n; i++) put("Kuriboh", side, L.DECK);
};
const ref = (c) => ({
  code: c.code,
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});
const idle = (c) => ({
  type: M.SELECT_IDLECMD,
  activates: [ref(c)],
  summons: [],
  to_bp: true,
});

for (const CPU of [0, 1]) {
  const YOU = 1 - CPU,
    seat = `seat ${CPU}`;
  // Lonefire Blossom: Tribute a cheap face-up Plant for the best Plant of the Deck, another Lonefire first.
  {
    const make = ({
      deckPlants = ["Lonefire Blossom", "Dandylion", "Rigorous Reaver"],
      chain = false,
      phase = 4,
      extra = null,
    } = {}) => {
      const { e, put, ctx } = board(CPU, { phase });
      filler(put, CPU);
      filler(put, YOU);
      for (const n of deckPlants) put(n, CPU, L.DECK);
      const lone = put("Lonefire Blossom", CPU, L.MZONE, { sequence: 0 });
      if (extra) put(extra, CPU, L.MZONE, { sequence: 1 });
      return {
        e,
        put,
        ctx,
        lone,
        value: ctx(
          chain ? { type: M.SELECT_CHAIN, selects: [ref(lone)] } : idle(lone),
        ).activation(lone, chain),
      };
    };
    ok(
      make().value >= 0,
      `${seat}: Lonefire Blossom uses its effect with Plants in the Deck`,
    );
    ok(
      make({ deckPlants: [] }).value < 0,
      `${seat}: no Lonefire activation with no Plant in the Deck`,
    );
    ok(
      make({ chain: true }).value < 0,
      `${seat}: Lonefire is an Ignition effect, never in a chain`,
    );
    ok(make({ phase: 256 }).value >= 0, `${seat}: Main Phase 2 too`);
    // Deck pick: Lonefire > 1800+ ATK Plant > Dandylion > the rest.
    const { e, put, ctx } = make({ deckPlants: [] });
    const lf = put("Lonefire Blossom", CPU, L.DECK),
      dan = put("Dandylion", CPU, L.DECK),
      rr = put("Rigorous Reaver", CPU, L.DECK),
      ty = put("Tytannial, Princess of Camellias", CPU, L.DECK);
    e.effect = { code: id("Lonefire Blossom"), player: CPU };
    const t = ctx(idle(lf));
    const s = (x) =>
      t.targetScore("Lonefire Blossom", x, { cands: [lf, dan, rr, ty] });
    ok(
      s(lf) > s(ty) && s(ty) > s(dan) && s(dan) > s(rr),
      `${seat}: Lonefire picks Lonefire, then Tytannial, then Dandylion, then Rigorous Reaver`,
    );
    // Tribute: a Token before Dandylion, Dandylion before the Lonefire, the Lonefire before a real Plant.
    {
      const { e, put, ctx } = board(CPU);
      filler(put, CPU);
      filler(put, YOU);
      put("Dandylion", CPU, L.DECK);
      const lone = put("Lonefire Blossom", CPU, L.MZONE, { sequence: 0 }),
        gig = put("Gigaplant", CPU, L.MZONE, { sequence: 1 }),
        dan = put("Dandylion", CPU, L.MZONE, { sequence: 2 });
      e.effect = { code: lone.code, player: CPU };
      const t = ctx(idle(lone)),
        s = (x) =>
          t.targetScore("Lonefire Blossom", x, { cands: [lone, gig, dan] });
      ok(
        s(dan) > s(lone) && s(lone) > s(gig),
        `${seat}: Lonefire Tributes Dandylion, then itself, never Gigaplant first`,
      );
    }
    // Summoned face-up from the hand (not Set) while the Deck holds a Plant; Set as before without one.
    {
      const make2 = (plants) => {
        const { e, put, ctx } = board(CPU);
        filler(put, CPU);
        filler(put, YOU);
        if (plants) put("Dandylion", CPU, L.DECK);
        const lone = put("Lonefire Blossom", CPU, L.HAND);
        put("Sangan", YOU, L.MZONE, { sequence: 0 });
        const t = ctx({
          type: M.SELECT_IDLECMD,
          summons: [ref(lone)],
          monster_sets: [ref(lone)],
          to_bp: true,
        });
        return { set: t.preferSet(lone), use: t.summonUtility(lone) };
      };
      ok(
        make2(true).set === false && make2(true).use === true,
        `${seat}: Lonefire Blossom is Normal Summoned face-up for its effect`,
      );
      ok(
        make2(false).use === false,
        `${seat}: with no Plant in the Deck it is no reason to summon Lonefire`,
      );
    }
  }
  // Plant Food Chain: in a battle our Plant then wins; never when it still loses; chained to removal aimed at it.
  {
    const make = (attacker, { threat = false } = {}) => {
      const { e, put, ctx } = board(CPU, { player: YOU, phase: 8 });
      filler(put, CPU);
      filler(put, YOU);
      const lp = put("Lord Poison", CPU, L.MZONE, { sequence: 0 }),
        pfc = put("Plant Food Chain", CPU, L.SZONE, { sequence: 0 });
      const a = put(attacker, YOU, L.MZONE, { sequence: 0 });
      if (threat)
        e.activeChain = [
          {
            code: id("Mystical Space Typhoon"),
            player: YOU,
            controller: YOU,
            location: L.SZONE,
            sequence: 1,
            link: 1,
            targets: [ref(pfc)],
          },
        ];
      else {
        e.attackCard = { ...a };
        e.attackTarget = { ...lp };
      }
      return ctx({ type: M.SELECT_CHAIN, selects: [ref(pfc)] }).activation(
        pfc,
        true,
      );
    };
    ok(
      make("Gemini Elf") >= 0,
      `${seat}: Plant Food Chain makes Lord Poison (1500) beat the 1900 attacker`,
    );
    ok(
      make("Summoned Skull") < 0,
      `${seat}: no Plant Food Chain when 2000 still loses to 2500`,
    );
    ok(
      make("Summoned Skull", { threat: true }) >= 0,
      `${seat}: Plant Food Chain is chained to their removal aimed at it`,
    );
  }
  // Tytannial: negate their card that targets ours; not our own link; their self-targeting card only for a cheap Tribute.
  {
    const make = ({ mine = false, aim = "ours", cheap = true } = {}) => {
      const { e, put, ctx } = board(CPU, { player: YOU });
      filler(put, CPU);
      filler(put, YOU);
      const ty = put("Tytannial, Princess of Camellias", CPU, L.MZONE, {
        sequence: 0,
      });
      if (cheap) put("Dandylion", CPU, L.MZONE, { sequence: 1 });
      else put("Gigaplant", CPU, L.MZONE, { sequence: 1 });
      const theirs = put("Gemini Elf", YOU, L.MZONE, { sequence: 0 });
      const target = aim === "ours" ? ty : theirs,
        who = mine ? CPU : YOU;
      e.activeChain = [
        {
          code: id("Axe of Despair"),
          player: who,
          controller: who,
          location: L.SZONE,
          sequence: 2,
          link: 1,
          targets: [ref(target)],
        },
      ];
      return ctx({ type: M.SELECT_CHAIN, selects: [ref(ty)] }).activation(
        ty,
        true,
      );
    };
    ok(
      make() >= 0,
      `${seat}: Tytannial negates their card aimed at our monster`,
    );
    ok(
      make({ mine: true }) < 0,
      `${seat}: Tytannial never negates our own card`,
    );
    ok(
      make({ aim: "theirs" }) >= 0,
      `${seat}: their card on their own monster is negated for Dandylion`,
    );
    ok(
      make({ aim: "theirs", cheap: false }) < 0,
      `${seat}: not for Gigaplant as the Tribute`,
    );
    const { e, put, ctx } = board(CPU, { player: YOU });
    const ty = put("Tytannial, Princess of Camellias", CPU, L.MZONE, {
        sequence: 0,
      }),
      tok = put("Fluff Token", CPU, L.MZONE, { sequence: 1 }),
      lp = put("Lord Poison", CPU, L.MZONE, { sequence: 2 });
    e.effect = { code: ty.code, player: CPU };
    const t = ctx({ type: M.SELECT_CHAIN, selects: [] });
    ok(
      t.targetScore("Tytannial, Princess of Camellias", tok, {}) >
        t.targetScore("Tytannial, Princess of Camellias", lp, {}) &&
        t.targetScore("Tytannial, Princess of Camellias", lp, {}) >
          t.targetScore("Tytannial, Princess of Camellias", ty, {}),
      `${seat}: Tytannial pays a Token, then Lord Poison, before itself`,
    );
  }
  // Discards: Gigaplant goes before Dark Hole while Premature Burial is in hand; kept without a revive.
  {
    const make = (revive) => {
      const { e, put, ctx } = board(CPU);
      filler(put, CPU);
      filler(put, YOU);
      put("Sangan", CPU, L.MZONE, { sequence: 0 });
      const g = put("Gigaplant", CPU, L.HAND),
        dh = put("Dark Hole", CPU, L.HAND);
      if (revive) put("Premature Burial", CPU, L.HAND);
      const t = ctx({ type: M.SELECT_CARD });
      return t.handLoss(g) < t.handLoss(dh);
    };
    ok(
      make(true),
      `${seat}: Gigaplant is discarded before Dark Hole beside Premature Burial`,
    );
    ok(!make(false), `${seat}: Dark Hole goes before Gigaplant with no revive`);
  }
  // Horn of Heaven with a Token to pay negates a 1200 Flying Penguin; paying a real monster it waits.
  {
    const make = (token, who = "Flying Penguin") => {
      const { e, put, ctx } = board(CPU, { player: YOU });
      filler(put, CPU);
      filler(put, YOU);
      put(token ? "Sheep Token" : "Gemini Elf", CPU, L.MZONE, {
        sequence: 0,
        position: token ? 4 : 1,
      });
      const fp = put(who, YOU, L.MZONE, { sequence: 0 });
      const horn = put("Horn of Heaven", CPU, L.SZONE, { sequence: 0 });
      Object.assign(e, {
        summoningPlayer: YOU,
        lastSummoned: [ref(fp)],
        chainDepth: 0,
      });
      return ctx({ type: M.SELECT_CHAIN, selects: [ref(horn)] }).activation(
        horn,
        true,
      );
    };
    ok(
      make(true) >= 0,
      `${seat}: Horn of Heaven pays a Token for a 1200 monster`,
    );
    ok(
      make(false) < 0,
      `${seat}: no Horn of Heaven paying Gemini Elf for a 1200 monster`,
    );
    ok(
      make(true, "Witch of the Black Forest") < 0,
      `${seat}: no Horn of Heaven on Witch of the Black Forest (it still searches)`,
    );
  }
  // Botanical Girl's search answers yes when a Plant with 1000 or less DEF is in the Deck.
  {
    const make = (plant) => {
      const { put, ctx } = board(CPU);
      filler(put, CPU);
      filler(put, YOU);
      if (plant) put(plant, CPU, L.DECK);
      const g = put("Botanical Girl", CPU, L.GRAVE);
      return ctx({ type: M.SELECT_CHAIN, selects: [ref(g)] }).activation(
        g,
        true,
      );
    };
    ok(
      make("Lord Poison") >= 0,
      `${seat}: Botanical Girl searches Lord Poison`,
    );
    ok(
      make("Gigaplant") < 0,
      `${seat}: no Botanical Girl search with only a 1200 DEF Plant`,
    );
  }
  // DNA Transplant: FIRE for the Kid; flipped when they attack it and it then wins.
  {
    const make = (attacker, { others = 1, phase = 8, end = false } = {}) => {
      const { e, put, ctx } = board(CPU, {
        player: YOU,
        phase: end ? 512 : phase,
      });
      filler(put, CPU);
      filler(put, YOU);
      const kid = put("Ultimate Baseball Kid", CPU, L.MZONE, { sequence: 0 }),
        dna = put("DNA Transplant", CPU, L.SZONE, { sequence: 0 });
      const a = put(attacker, YOU, L.MZONE, { sequence: 0 });
      for (let i = 0; i < others; i++)
        put("Gemini Elf", YOU, L.MZONE, { sequence: 1 + i });
      if (!end) {
        e.attackCard = { ...a };
        e.attackTarget = { ...kid };
      }
      const t = ctx({ type: M.SELECT_CHAIN, selects: [ref(dna)] });
      return {
        value: t.activation(dna, true),
        attr: t.dnaTransplantAttribute(),
      };
    };
    const r = make("Vorse Raider");
    ok(
      r.attr === "FIRE",
      `${seat}: DNA Transplant declares FIRE for Ultimate Baseball Kid`,
    );
    ok(
      r.value >= 0,
      `${seat}: DNA Transplant turns the Kid (500 + 2000) past the 1900 attacker`,
    );
    ok(
      make("Blue-Eyes White Dragon").value < 0,
      `${seat}: not when the Kid still loses (2500 vs 3000)`,
    );
    ok(
      make("Vorse Raider", { end: true }).value >= 0,
      `${seat}: at their End Phase with the Kid on the field`,
    );
  }
  // Ultimate Baseball Kid's burn: not for the FIRE monsters that give it 1000 ATK each; yes for lethal or Dandylion.
  {
    const make = ({
      lp = 8000,
      mates = ["Command Knight", "UFO Turtle"],
    } = {}) => {
      const { e, put, ctx } = board(CPU, { lp: CPU ? [lp, 8000] : [8000, lp] });
      filler(put, CPU);
      filler(put, YOU);
      const kid = put("Ultimate Baseball Kid", CPU, L.MZONE, { sequence: 0 });
      const m = mates.map((n, i) =>
        put(n, CPU, L.MZONE, { sequence: 1 + i, attribute: 4 }),
      );
      e.effect = { code: kid.code, player: CPU };
      const t = ctx(idle(kid));
      return {
        value: t.activation(kid),
        scores: m.map((x) =>
          t.targetScore("Ultimate Baseball Kid", x, { cands: m }),
        ),
      };
    };
    ok(
      make().value < 0,
      `${seat}: the Kid keeps Command Knight and UFO Turtle (1000 ATK each)`,
    );
    ok(
      make({ lp: 1000 }).value >= 0,
      `${seat}: the Kid burns them for the last 1000 LP`,
    );
    const d = make({ mates: ["Command Knight", "Dandylion"] });
    ok(
      d.value >= 0 && d.scores[1] > d.scores[0],
      `${seat}: the Kid sends Dandylion (two Tokens) for 500`,
    );
    // Reinforcement of the Army takes the Kid beside a Gravity Bind, Command Knight otherwise.
    const ra = (stall) => {
      const { e, put, ctx } = board(CPU);
      filler(put, YOU);
      const kid = put("Ultimate Baseball Kid", CPU, L.DECK),
        ck = put("Command Knight", CPU, L.DECK);
      if (stall) put("Gravity Bind", CPU, L.HAND);
      const r = put("Reinforcement of the Army", CPU, L.HAND);
      e.effect = { code: r.code, player: CPU };
      const t = ctx(idle(r));
      return (
        t.targetScore("Reinforcement of the Army", kid, { cands: [kid, ck] }) >
        t.targetScore("Reinforcement of the Army", ck, { cands: [kid, ck] })
      );
    };
    ok(
      ra(true),
      `${seat}: Reinforcement of the Army takes the Kid beside Gravity Bind`,
    );
    ok(
      !ra(false),
      `${seat}: Reinforcement of the Army keeps its usual pick without a stall card`,
    );
    // UFO Turtle's summon from the Deck takes the Kid beside our Gravity Bind; another UFO Turtle without one.
    const ufo = (stall) => {
      const { e, put, ctx } = board(CPU, { player: YOU, phase: 8 });
      filler(put, YOU);
      const kid = put("Ultimate Baseball Kid", CPU, L.DECK),
        t2 = put("UFO Turtle", CPU, L.DECK);
      if (stall) put("Gravity Bind", CPU, L.SZONE, { sequence: 0 });
      const u = put("UFO Turtle", CPU, L.GRAVE);
      e.effect = { code: u.code, player: CPU };
      const t = ctx({ type: M.SELECT_CARD });
      const s = (x) => t.targetScore("UFO Turtle", x, { cands: [kid, t2] });
      return s(kid) != null && s(kid) > (s(t2) ?? 1400);
    };
    ok(ufo(true), `${seat}: UFO Turtle brings the Kid beside Gravity Bind`);
    ok(
      !ufo(false),
      `${seat}: UFO Turtle keeps its usual pick with no stall card`,
    );
    // The Kid is summoned face-up behind our Level Limit - Area B; with no lock against a 1800 it is no summon reason.
    const kidSummon = (lock) => {
      const { put, ctx } = board(CPU);
      filler(put, CPU);
      filler(put, YOU);
      if (lock)
        put("Level Limit - Area B", CPU, L.SZONE, { sequence: 0, position: 1 });
      put("Abyss Soldier", YOU, L.MZONE, { sequence: 0 });
      const kid = put("Ultimate Baseball Kid", CPU, L.HAND);
      const t = ctx({
        type: M.SELECT_IDLECMD,
        summons: [ref(kid)],
        monster_sets: [ref(kid)],
        to_bp: true,
      });
      return { set: t.preferSet(kid), use: t.summonUtility(kid) };
    };
    ok(
      kidSummon(true).set === false && kidSummon(true).use === true,
      `${seat}: the Kid is summoned face-up behind Level Limit - Area B`,
    );
    ok(
      kidSummon(false).use === false,
      `${seat}: no lock and 500 ATK against 1800: not summoned for its own sake`,
    );
  }
  // Dimension Fusion on our empty field with Infernal Flame Emperor in hand returns 2 banished Tributes; not with only 1.
  {
    const make = (two) => {
      const { put, ctx } = board(CPU);
      filler(put, CPU);
      filler(put, YOU);
      put("Kuriboh", YOU, L.MZONE, { sequence: 0 });
      put("Lonefire Blossom", CPU, L.REMOVED, { position: 1 });
      if (two) put("UFO Turtle", CPU, L.REMOVED, { position: 1 });
      put("Infernal Flame Emperor", CPU, L.HAND);
      const df = put("Dimension Fusion", CPU, L.HAND);
      return ctx(idle(df)).activation(df, false);
    };
    ok(
      make(true) >= 0,
      `${seat}: Dimension Fusion brings back 2 Tributes for Infernal Flame Emperor`,
    );
    ok(make(false) < 0, `${seat}: no Dimension Fusion for 1 banished 1000`);
  }
  // A Level 7+ Tribute Summon beside our face-up Precious Cards from Beyond (2 draws).
  {
    const make = (pc) => {
      const { put, ctx } = board(CPU);
      filler(put, CPU);
      filler(put, YOU);
      put("UFO Turtle", CPU, L.MZONE, { sequence: 0 });
      put("Spirit of Flames", CPU, L.MZONE, { sequence: 1 });
      if (pc)
        put("Precious Cards from Beyond", CPU, L.SZONE, {
          sequence: 0,
          position: 1,
        });
      const ife = put("Infernal Flame Emperor", CPU, L.HAND);
      return ctx({
        type: M.SELECT_IDLECMD,
        summons: [ref(ife)],
        to_bp: false,
      }).summonUtility(ife);
    };
    ok(
      make(true) === true,
      `${seat}: Infernal Flame Emperor is Tribute Summoned beside face-up Precious Cards`,
    );
    ok(
      make(false) !== true,
      `${seat}: without Precious Cards that is not a summon reason by itself`,
    );
  }
  // Infernal Flame Emperor: its trigger only while they control a Spell/Trap; banishes only as many as they control.
  {
    const make = (theirST) => {
      const { e, put, ctx } = board(CPU);
      filler(put, CPU);
      filler(put, YOU);
      const ife = put("Infernal Flame Emperor", CPU, L.MZONE, { sequence: 0 });
      put("Bottomless Trap Hole", CPU, L.SZONE, { sequence: 0 });
      const g = [
        put("Spirit of Flames", CPU, L.GRAVE),
        put("Thestalos the Firestorm Monarch", CPU, L.GRAVE),
        put("Infernal Flame Emperor", CPU, L.GRAVE),
      ];
      for (let i = 0; i < theirST; i++)
        put("Spellbinding Circle", YOU, L.SZONE, { sequence: i, position: 1 });
      e.effect = { code: ife.code, player: CPU };
      const t = ctx({ type: M.SELECT_EFFECTYN });
      return {
        value: t.activation(ife, false),
        scores: g.map((x) =>
          t.targetScore("Infernal Flame Emperor", x, { cands: g }),
        ),
      };
    };
    ok(
      make(0).value < 0,
      `${seat}: no Infernal Flame Emperor trigger when they control no Spell/Trap (it would destroy ours)`,
    );
    const one = make(1);
    ok(
      one.value >= 0,
      `${seat}: Infernal Flame Emperor destroys their Spell/Trap`,
    );
    ok(
      one.scores.filter((s) => s >= 0).length === 1 && one.scores[1] >= 0,
      `${seat}: one banished for their one card, Thestalos (2400) first`,
    );
    const two = make(2);
    ok(
      two.scores.filter((s) => s >= 0).length === 2 && two.scores[2] < 0,
      `${seat}: two for two, Infernal Flame Emperor kept last`,
    );
  }
  // Precious Cards from Beyond: only with a Tribute Summon of 2 ready this turn.
  {
    const make = ({ mons = 2, summoned = false } = {}) => {
      const { e, put, ctx } = board(CPU);
      filler(put, CPU);
      filler(put, YOU);
      for (let i = 0; i < mons; i++)
        put("UFO Turtle", CPU, L.MZONE, { sequence: i });
      put("Infernal Flame Emperor", CPU, L.HAND);
      const pc = put("Precious Cards from Beyond", CPU, L.HAND);
      if (summoned) e.normalSummonTurn = CPU ? [0, 4] : [4, 0];
      return ctx(idle(pc)).activation(pc);
    };
    ok(
      make() >= 0,
      `${seat}: Precious Cards before the Tribute Summon of Infernal Flame Emperor`,
    );
    ok(make({ mons: 1 }) < 0, `${seat}: not with one monster to Tribute`);
    ok(
      make({ summoned: true }) < 0,
      `${seat}: not after this turn's Normal Summon`,
    );
  }
  // Gold Sarcophagus: Giant Rex (back by itself when banished), then Pot of Greed, then the usual pick.
  {
    const { e, put, ctx } = board(CPU);
    filler(put, YOU);
    const rex = put("Giant Rex", CPU, L.DECK),
      pot = put("Pot of Greed", CPU, L.DECK),
      ife = put("Infernal Flame Emperor", CPU, L.DECK);
    const gs = put("Gold Sarcophagus", CPU, L.HAND);
    e.effect = { code: gs.code, player: CPU };
    const t = ctx(idle(gs)),
      s = (x) =>
        t.targetScore("Gold Sarcophagus", x, { cands: [rex, pot, ife] });
    ok(
      s(rex) > s(pot) && s(pot) > s(ife),
      `${seat}: Gold Sarcophagus takes Giant Rex, then Pot of Greed, then Infernal Flame Emperor`,
    );
  }
}
console.log(`PASS cpu-decks plants Dec 14: ${checks} checks`);
