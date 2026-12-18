// Behaviour flags reviewed on 2026-12-15 evening (after v0.2.62, second pass), CPU group (helper "cpu"). Hand-built boards ask the
// CPU's policy directly; every rule is checked for both seats, with a control case. Code carries the tag "flag Dec 15c".
//   runtime/ai/node.exe android/test_flags_dec15c_cpu.mjs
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
  seat,
  {
    turn = 5,
    phase = 4,
    lp = [8000, 8000],
    player = seat,
    relics = [[], []],
  } = {},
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
      attribute: d.attribute,
      race: d.race,
      status: 0,
      ...more,
    };
    list.push(c);
    return c;
  };
  for (let i = 0; i < 12; i++) {
    put("Kuriboh", 0, L.DECK);
    put("Kuriboh", 1, L.DECK);
  }
  return {
    e,
    put,
    me: seat,
    foe: 1 - seat,
    ctx: (prompt) => smartContext(e, seat, L, prompt),
  };
}
const h = (c) => ({
  code: c.code,
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});
const idle = (seat, more = {}) => ({
  type: M.SELECT_IDLECMD,
  player: seat,
  summons: [],
  monster_sets: [],
  activates: [],
  spell_sets: [],
  special_summons: [],
  pos_changes: [],
  to_bp: true,
  ...more,
});
const DOWN = 8,
  DEF_UP = 4,
  UP = 5;

for (const seat of [0, 1]) {
  const tag = ` (seat ${seat})`;
  // 86936644: Peten the Dark Clown beside Dark Renewal in hand is Normal Summoned face-up (a Set monster is no Spellcaster to send).
  {
    const make = ({ renewal = true, foeAttacker = null } = {}) => {
      const b = board(seat, { turn: 1, phase: 4 }),
        { put, me, foe } = b;
      const peten = put("Peten the Dark Clown", me, L.HAND);
      if (renewal) put("Dark Renewal", me, L.HAND);
      put("Scapegoat", me, L.HAND);
      if (foeAttacker) put(foeAttacker, foe, L.MZONE, { sequence: 0 });
      const s = b.ctx(
        idle(me, {
          summons: [h(peten)],
          monster_sets: [h(peten)],
          to_bp: false,
        }),
      );
      return { util: s.summonUtility(peten), set: s.preferSet(peten) };
    };
    const r = make();
    ok(
      r.util === true && r.set === false,
      "Peten with Dark Renewal in hand: summonUtility true, not Set" + tag,
    );
    ok(
      make({ renewal: false }).util === false,
      "control: no Dark Renewal, no summon reason" + tag,
    );
    ok(
      make({ foeAttacker: "Gemini Elf" }).util === false,
      "control: their face-up 1900 attacker would run Peten over" + tag,
    );
  }
  // aad7acb7: Shooting Star Bow - Ceal (-1000 ATK) never goes on a monster of ours with 1000 ATK or less.
  {
    const score = (atk) => {
      const b = board(seat),
        { e, put, me } = b;
      const m = put("Gemini Elf", me, L.MZONE, { sequence: 0, attack: atk });
      const ceal = put("Shooting Star Bow - Ceal", me, L.SZONE, {
        sequence: 0,
        position: UP,
      });
      e.effect = { code: ceal.code, player: me };
      return b
        .ctx({
          type: M.SELECT_CARD,
          player: me,
          min: 1,
          max: 1,
          selects: [h(m)],
        })
        .targetScore("Shooting Star Bow - Ceal", m, {});
    };
    ok(
      score(1000) < -100000000,
      "Ceal on our 1000 ATK monster is refused" + tag,
    );
    ok(
      score(1900) > 0,
      "control: Ceal on our 1900 ATK monster is still fine" + tag,
    );
  }
  // 9ccd106d: Mirror Wall's 2000 LP is not paid when it saves less than that (Set monsters and a halved 650 attacker).
  {
    const release = (foes, lp = 8000) => {
      const b = board(seat, { phase: 2, lp: seat ? [8000, lp] : [lp, 8000] }),
        { put, me, foe } = b;
      const wall = put("Mirror Wall", me, L.SZONE, {
        sequence: 0,
        position: UP,
      });
      put("Kaibaman", me, L.MZONE, { sequence: 0, position: DEF_UP });
      foes.forEach(([n, more], i) =>
        put(n, foe, L.MZONE, { sequence: i, ...more }),
      );
      return b
        .ctx({ type: M.SELECT_YESNO, player: me })
        .releaseUpkeep(wall.code);
    };
    ok(
      release([
        ["Absorbing Kid from the Sky", { attack: 650 }],
        ["Kelbek", { position: DOWN }],
      ]) === true,
      "Mirror Wall let go: it saves under 2000" + tag,
    );
    ok(
      release([["Gemini Elf"], ["Blue-Eyes White Dragon"]]) === false,
      "control: face-up 1900 and 3000 attackers, the wall saves 2450: paid" +
        tag,
    );
    ok(
      release([["Gemini Elf"], ["Blue-Eyes White Dragon"]], 3000) === true,
      "control: at 3000 LP paying leaves us dead to the halved attacks anyway: let go" +
        tag,
    );
  }
  // 99335f98: a Set Scapegoat is chained when their Heavy Storm is about to destroy it.
  {
    const value = (storm) => {
      const b = board(seat, { player: 1 - seat }),
        { e, put, me, foe } = b;
      const goat = put("Scapegoat", me, L.SZONE, {
        sequence: 0,
        position: DOWN,
      });
      if (storm) {
        const hs = put("Heavy Storm", foe, L.SZONE, {
          sequence: 0,
          position: UP,
        });
        e.activeChain = [{ code: hs.code, player: foe, targets: [] }];
      }
      return b
        .ctx({ type: M.SELECT_CHAIN, player: me, selects: [h(goat)] })
        .activation(goat, true);
    };
    ok(value(true) >= 90, "Scapegoat chained to Heavy Storm" + tag);
    ok(
      value(false) < 0,
      "control: nothing threatens it, an empty field of theirs: kept" + tag,
    );
  }
  // 3dbc2cf3: with Negate Attack ready too, Dark Spirit of the Silent is not spent first (Negate Attack ends the Battle Phase).
  {
    const value = (withNegate) => {
      const b = board(seat, {
          player: 1 - seat,
          phase: 8,
          lp: seat ? [1600, 7800] : [7800, 1600],
        }),
        { e, put, me, foe } = b;
      const ds = put("Dark Spirit of the Silent", me, L.SZONE, {
        sequence: 0,
        position: DOWN,
      });
      const na =
        withNegate &&
        put("Negate Attack", me, L.SZONE, { sequence: 1, position: DOWN });
      const a = put("Maha Vailo", foe, L.MZONE, { sequence: 0 });
      put("Gravekeeper's Spear Soldier", foe, L.MZONE, { sequence: 1 });
      e.attackCard = { ...a, attack_count: 0 };
      e.attackTarget = null;
      return b
        .ctx({
          type: M.SELECT_CHAIN,
          player: me,
          selects: [h(ds), ...(na ? [h(na)] : [])],
        })
        .activation(ds, true);
    };
    ok(
      value(true) < 0,
      "Dark Spirit waits while Negate Attack is offered" + tag,
    );
    ok(
      value(false) >= 90,
      "control: alone, Dark Spirit still answers the attack" + tag,
    );
  }
  // db21924d: Gravekeeper's Guard returns the Blue-Eyes White Dragon (two Tributes to bring back), not the Level 4 still to attack.
  {
    const pick = () => {
      const b = board(seat, { player: 1 - seat, phase: 8 }),
        { e, put, me, foe } = b;
      const guard = put("Gravekeeper's Guard", me, L.MZONE, {
        sequence: 0,
        position: DEF_UP,
      });
      const lesser = put("Lesser Dragon", foe, L.MZONE, { sequence: 0 }),
        bewd = put("Blue-Eyes White Dragon", foe, L.MZONE, {
          sequence: 1,
          attack: 3000,
          attack_count: 1,
        });
      e.effect = { code: guard.code, player: me };
      const s = b.ctx({
        type: M.SELECT_CARD,
        player: me,
        min: 1,
        max: 1,
        selects: [h(lesser), h(bewd)],
      });
      return [
        s.targetScore("Gravekeeper's Guard", lesser, {}),
        s.targetScore("Gravekeeper's Guard", bewd, {}),
      ];
    };
    const [lesser, bewd] = pick();
    ok(
      bewd > lesser,
      `Guard bounces Blue-Eyes (${bewd}) over Lesser Dragon (${lesser})` + tag,
    );
    // Control: a destroying effect (Sakuretsu Armor style) gets no bounce bonus.
    {
      const b = board(seat, { player: 1 - seat, phase: 8 }),
        { e, put, me, foe } = b;
      const fx = put("Tribute to the Doomed", me, L.SZONE, {
        sequence: 0,
        position: UP,
      });
      const bewd2 = put("Blue-Eyes White Dragon", foe, L.MZONE, {
        sequence: 1,
        attack: 3000,
        attack_count: 1,
      });
      e.effect = { code: fx.code, player: me };
      const s = b.ctx({
        type: M.SELECT_CARD,
        player: me,
        min: 1,
        max: 1,
        selects: [h(bewd2)],
      });
      const withBonus =
        bewd - s.targetScore("Tribute to the Doomed", bewd2, {});
      ok(
        withBonus >= 900,
        "control: the destroy effect scores the same Blue-Eyes 1000 lower (no bounce bonus)" +
          tag,
      );
    }
  }
  // f08698cd: Dandylion Special Summoned by a card that asks for a position goes to Defense Position.
  {
    const b = board(seat),
      { put, me } = b;
    const d = put("Dandylion", me, L.HAND);
    const s = b.ctx({
      type: M.SELECT_POSITION,
      player: me,
      code: d.code,
      positions: 5,
    });
    ok(
      s.position("Dandylion", {
        code: d.code,
        controller: me,
        location: L.HAND,
      }) === false,
      "Dandylion: Defense Position" + tag,
    );
    ok(
      s.position("Gemini Elf", {
        code: id("Gemini Elf"),
        controller: me,
        location: L.HAND,
      }) === null,
      "control: an ordinary monster gets no forced position" + tag,
    );
  }
  // c7fda7d2: the only monster of theirs that beats it is held by our Gravity Bind: Attack Position.
  {
    const better = (bind) => {
      const b = board(seat),
        { put, me, foe } = b;
      if (bind) put("Gravity Bind", me, L.SZONE, { sequence: 0, position: UP });
      put("Master of Oz", foe, L.MZONE, { sequence: 0 });
      const k = put("Armed Ninja", me, L.HAND);
      return b
        .ctx({
          type: M.SELECT_POSITION,
          player: me,
          code: k.code,
          positions: 5,
        })
        .betterPosition({ code: k.code, controller: me, location: L.HAND });
    };
    ok(
      better(true) === true,
      "behind our Gravity Bind (their Master of Oz cannot attack): Attack Position" +
        tag,
    );
    ok(
      better(false) !== true,
      "control: no lock, Master of Oz runs it over: not Attack Position" + tag,
    );
  }
}
console.log(`test_flags_dec15c_cpu: ${checks} checks passed`);
