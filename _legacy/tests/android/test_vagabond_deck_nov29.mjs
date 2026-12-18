// The Vagabond (Tag Force / Konami Guy) deck by Nazz, Discord 2026-11-29 (CPU deck review): Flint on their monster,
// Rare Metalmorph, Covering Fire, Gradius' Option, Heavy Mech Support Platform on Gradius, equips never on an Option, the
// Gradius + Option combo line and Rare Metalmorph's Spell shield (duel.js metalmorphShields). Both seats, each rule with a
// negative case and a control.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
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
  const e = new MobileDuel([...meta.cards, ...meta.tokenCards]),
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
const at = (c, seq) => ({
  controller: c.controller,
  location: c.location,
  sequence: seq ?? c.sequence,
});
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10),
    setCard = (name, seq) => card(name, L.SZONE, p, seq, 10),
    upCard = (name, seq, extra) => card(name, L.SZONE, p, seq, 1, extra);
  // 1. Flint locks their threat; it is a hostile equip, never a buff for our monster.
  {
    const flint = inHand("Flint", 0),
      gradius = mon("Gradius", p, 0),
      ogre = mon("Battle Ox", o, 0, 1, { attack: 1800 });
    let t = smartContext(
      duel(p, { mzone: [gradius], hand: [flint] }, { mzone: [ogre] }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(flint, false) >= 0,
      "Flint on their 1800 ATK monster over our 1200 Gradius",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [mon("Space Mambo", p, 0)], hand: [flint] },
        { mzone: [mon("Battle Ox", o, 0, 1, { attack: 1000 })] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(flint, false) < 0,
      "not on a 1000 ATK monster our Space Mambo destroys this turn",
    );
    t = smartContext(
      duel(p, { mzone: [gradius], hand: [flint] }, { mzone: [] }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(flint, false) < 0,
      "never with no monster of theirs (it would go on ours)",
    );
    // Their Goblin Attack Force (0 DEF) dies to our Set Moai switched to Attack: no Flint (Vagabond review).
    const moai = mon("Moai Interceptor Cannons", p, 0, 10);
    t = smartContext(
      duel(
        p,
        { mzone: [moai], hand: [flint] },
        { mzone: [mon("Goblin Attack Force", o, 0, 4)] },
      ),
      p,
      L,
      { to_bp: true, pos_changes: [moai] },
    );
    ok(
      t.activation(flint, false) < 0,
      "not on a monster our switchable Moai destroys",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [moai], hand: [flint] },
        { mzone: [mon("Goblin Attack Force", o, 0, 4)] },
      ),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(
      t.activation(flint, false) >= 0,
      "control: with no attacker able to beat it, Flint locks the 2300 ATK Goblin Attack Force",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [gradius], hand: [flint] },
        { mzone: [ogre] },
        { effect: { code: id("Flint"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Flint", ogre, {}) > t.targetScore("Flint", gradius, {}),
      "Flint targets their monster, not our Gradius",
    );
    // The equipped monster cannot declare an attack (attackBlocked reads Flint's text).
    const locked = mon("Battle Ox", o, 0, 1, { attack: 1500 }),
      freeOx = mon("Battle Ox", o, 1, 1, { attack: 1500 });
    t = smartContext(
      duel(
        p,
        {
          mzone: [gradius],
          szone: [upCard("Flint", 0, { equipCard: at(locked) })],
        },
        { mzone: [locked, freeOx] },
      ),
      p,
      L,
    );
    ok(t.attackBlocked(locked, o) === true, "a Flinted monster cannot attack");
    ok(
      t.attackBlocked(freeOx, o) === false,
      "control: the other monster still can",
    );
  }
  // 2. Rare Metalmorph.
  {
    const rm = setCard("Rare Metalmorph", 1),
      gradius = mon("Gradius", p, 0),
      option = mon("Gradius' Option", p, 1, 1, { attack: 1200, defense: 800 });
    const dmg = (mine, theirs, a, d) =>
      duel(
        p,
        { mzone: mine, szone: [rm] },
        { mzone: theirs },
        {
          phase: 8,
          inDamageStep: true,
          attackCard: at(a),
          attackTarget: at(d),
          player: a.controller,
        },
      );
    let foe = mon("Battle Ox", o, 0, 1, { attack: 1500 });
    ok(
      smartContext(dmg([gradius], [foe], gradius, foe), p, L).activation(
        rm,
        true,
      ) >= 100,
      "Damage Step: 1200 + 500 beats 1500",
    );
    foe = mon("Battle Ox", o, 0, 1, { attack: 2000 });
    ok(
      smartContext(dmg([gradius], [foe], gradius, foe), p, L).activation(
        rm,
        true,
      ) < 0,
      "not when 1700 still loses to 2000",
    );
    foe = mon("Battle Ox", o, 0, 1, { attack: 1500 });
    ok(
      smartContext(dmg([gradius], [foe], foe, gradius), p, L).activation(
        rm,
        true,
      ) >= 100,
      "their 1500 attacks our 1200 Gradius: save it",
    );
    ok(
      smartContext(
        dmg([mon("Space Mambo", p, 0)], [foe], foe, mon("Space Mambo", p, 0)),
        p,
        L,
      ).activation(rm, true) < 0,
      "not for a Fish",
    );
    // In a chain to their Spell that targets our Machine.
    const steal = {
      player: o,
      code: id("Snatch Steal"),
      link: 1,
      targets: [at(gradius)],
    };
    ok(
      smartContext(
        duel(
          p,
          { mzone: [gradius], szone: [rm] },
          { mzone: [] },
          { player: o, activeChain: [steal] },
        ),
        p,
        L,
      ).activation(rm, true) >= 100,
      "chained to Snatch Steal on Gradius",
    );
    const mambo = mon("Space Mambo", p, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mambo], szone: [rm] },
          { mzone: [] },
          { player: o, activeChain: [{ ...steal, targets: [at(mambo)] }] },
        ),
        p,
        L,
      ).activation(rm, true) < 0,
      "not for Snatch Steal on a Fish",
    );
    // Main Phase 1: after the Equip Spells in hand, when the 500 beats a monster nothing of ours beats now.
    foe = mon("Battle Ox", o, 0, 1, { attack: 1500 });
    ok(
      smartContext(
        duel(p, { mzone: [gradius], szone: [rm] }, { mzone: [foe] }),
        p,
        L,
        { to_bp: true },
      ).activation(rm, false) >= 0,
      "Main Phase: 1700 beats their 1500",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [gradius], szone: [rm], hand: [inHand("Cyclon Laser", 0)] },
          { mzone: [foe] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(rm, false) < 0,
      "Cyclon Laser first",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [gradius], szone: [rm] },
          { mzone: [mon("Battle Ox", o, 0, 1, { attack: 1000 })] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(rm, false) < 0,
      "not when Gradius already wins",
    );
    // Target: Gradius, never the Option (its ATK is set to Gradius's).
    const t = smartContext(
      duel(
        p,
        { mzone: [gradius, option], szone: [rm] },
        { mzone: [] },
        { effect: { code: id("Rare Metalmorph"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Rare Metalmorph", gradius, {}) >
        t.targetScore("Rare Metalmorph", option, {}),
      "Rare Metalmorph on Gradius, not its Option",
    );
  }
  // 3. Covering Fire, and no second boost once one already wins the battle.
  {
    const cf = setCard("Covering Fire", 2),
      gradius = mon("Gradius", p, 0),
      mambo = mon("Space Mambo", p, 1),
      foe = mon("Battle Ox", o, 0, 1, { attack: 1600 });
    const fight = (mine, state = {}) =>
      duel(
        p,
        { mzone: mine, szone: [cf] },
        { mzone: [foe] },
        {
          phase: 8,
          inDamageStep: true,
          player: o,
          attackCard: at(foe),
          attackTarget: at(gradius),
          ...state,
        },
      );
    ok(
      smartContext(fight([gradius, mambo]), p, L).activation(cf, true) >= 100,
      "1200 + 1700 beats their 1600",
    );
    ok(
      smartContext(fight([mon("Gradius", p, 0, 4), mambo]), p, L).activation(
        cf,
        true,
      ) < 0,
      "not for a Defense Position monster",
    );
    ok(
      smartContext(fight([gradius]), p, L).activation(cf, true) < 0,
      "not with no other monster to lend ATK",
    );
    ok(
      smartContext(
        fight([gradius, mambo], {
          activeChain: [
            {
              player: p,
              code: id("Rare Metalmorph"),
              link: 1,
              targets: [at(gradius)],
            },
          ],
        }),
        p,
        L,
      ).activation(cf, true) < 0,
      "not when our Rare Metalmorph on the chain already wins it",
    );
    const t = smartContext(
      fight([gradius, mambo], {
        effect: { code: id("Covering Fire"), player: p },
      }),
      p,
      L,
    );
    ok(
      t.targetScore("Covering Fire", mambo, {}) >
        t.targetScore("Covering Fire", foe, {}),
      "Covering Fire takes our Space Mambo",
    );
  }
  // 4. Gradius' Option: Special Summoned beside a face-up Gradius, worth that Gradius's ATK; no Equip goes on it.
  {
    const option = inHand("Gradius' Option", 0),
      gradius = mon("Gradius", p, 0, 1, { attack: 1700 });
    let t = smartContext(
      duel(p, { mzone: [gradius], hand: [option] }, { mzone: [] }),
      p,
      L,
      { to_bp: true, special_summons: [option] },
    );
    ok(
      t.summonUtility(option) === true,
      "Option comes out beside a face-up Gradius",
    );
    ok(t.projectedAttack(option) === 1700, "and copies its 1700 ATK");
    t = smartContext(
      duel(
        p,
        { mzone: [mon("Gradius", p, 0, 10)], hand: [option] },
        { mzone: [] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(t.summonUtility(option) === false, "not beside a Set Gradius");
    const fieldOption = mon("Gradius' Option", p, 1, 1, {
      attack: 1700,
      defense: 800,
    });
    t = smartContext(
      duel(
        p,
        { mzone: [gradius, fieldOption] },
        { mzone: [] },
        { effect: { code: id("7 Completed"), player: p } },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.targetScore("7 Completed", gradius, {}) >
        t.targetScore("7 Completed", fieldOption, {}),
      "7 Completed on Gradius, never the Option",
    );
    const bounder = mon("Reflect Bounder", p, 1, 1, { attack: 1700 });
    const withOption = smartContext(
      duel(
        p,
        {
          mzone: [
            gradius,
            bounder,
            mon("Gradius' Option", p, 2, 1, { attack: 1700 }),
          ],
        },
        { mzone: [] },
        { effect: { code: id("7 Completed"), player: p } },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      withOption.targetScore("7 Completed", gradius, {}) >
        withOption.targetScore("7 Completed", bounder, {}),
      "a Gradius with an Option beats an equal Reflect Bounder",
    );
  }
  // 5. Heavy Mech Support Platform: summoned to equip, onto Gradius (1200), never an Option.
  {
    const hmsp = mon("Heavy Mech Support Platform", p, 2),
      gradius = mon("Gradius", p, 0),
      option = mon("Gradius' Option", p, 1, 1, { attack: 1200, defense: 800 });
    let t = smartContext(
      duel(p, { mzone: [gradius, hmsp] }, { mzone: [] }),
      p,
      L,
      { to_bp: true },
    );
    ok(t.activation(hmsp, false) >= 0, "equips to a 1200 ATK Gradius");
    t = smartContext(
      duel(
        p,
        { mzone: [option, hmsp, mon("Satellite Cannon", p, 0)] },
        { mzone: [] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(hmsp, false) < 0,
      "not with only an Option and a 0 ATK Satellite Cannon",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [gradius, option, hmsp] },
        { mzone: [] },
        { effect: { code: id("Heavy Mech Support Platform"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Heavy Mech Support Platform", gradius, {}) >
        t.targetScore("Heavy Mech Support Platform", option, {}),
      "Platform on Gradius, not the Option",
    );
    const inHandHmsp = inHand("Heavy Mech Support Platform", 0);
    ok(
      smartContext(
        duel(p, { mzone: [gradius], hand: [inHandHmsp] }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).summonUtility(inHandHmsp) === true,
      "summoned when a Gradius can take it",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Space Mambo", p, 0)], hand: [inHandHmsp] },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(inHandHmsp) === false,
      "control: no Machine, no summon for it",
    );
  }
  // 6. Combo line: Normal Summon Gradius, then the Options; straight to the Options with Gradius face-up.
  {
    const g = inHand("Gradius", 0),
      o1 = inHand("Gradius' Option", 1),
      o2 = inHand("Gradius' Option", 2);
    let t = smartContext(
      duel(
        p,
        { mzone: [], hand: [g, o1, o2] },
        { mzone: [mon("Battle Ox", o, 0, 4, { attack: 1000, defense: 1000 })] },
      ),
      p,
      L,
      {
        to_bp: true,
        summons: [g],
        monster_sets: [g],
        special_summons: [],
        activates: [],
        pos_changes: [],
        spell_sets: [],
      },
    );
    let line = t.comboChoice(() => false);
    ok(
      line?.id === "gradius-option" && line.start.kind === "summon",
      "summon Gradius for its Options",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [g, o1, o2] },
        { mzone: [mon("Battle Ox", o, 0, 1, { attack: 1800 })] },
      ),
      p,
      L,
      {
        to_bp: true,
        summons: [g],
        monster_sets: [g],
        special_summons: [],
        activates: [],
        pos_changes: [],
        spell_sets: [],
      },
    );
    ok(
      t.comboChoice(() => false)?.id !== "gradius-option",
      "not into a visible 1800 ATK attacker",
    );
    const up = mon("Gradius", p, 0);
    t = smartContext(
      duel(p, { mzone: [up], hand: [o1, o2] }, { mzone: [] }),
      p,
      L,
      {
        to_bp: true,
        summons: [],
        monster_sets: [],
        special_summons: [o1, o2],
        activates: [],
        pos_changes: [],
        spell_sets: [],
      },
    );
    line = t.comboChoice(() => false);
    ok(
      line?.id === "gradius-option" && line.start.kind === "special",
      "Gradius face-up: Special Summon the Options",
    );
  }
  // 6b. Gradius alone (user, 2026-11-29: "teach it combos with gradius so it summons it sometimes"): face-up when the hand or
  //     back row makes it win or hold, Set otherwise.
  {
    const g = inHand("Gradius", 0),
      pr = {
        to_bp: true,
        summons: [g],
        monster_sets: [g],
        special_summons: [],
        activates: [],
        pos_changes: [],
        spell_sets: [],
      };
    const choice = (mine, theirs, state) =>
      smartContext(
        duel(
          p,
          { mzone: [], ...mine, hand: [g, ...(mine.hand || [])] },
          theirs,
          state,
        ),
        p,
        L,
        pr,
      ).comboChoice(() => false);
    const sky = mon("Battle Ox", o, 0, 1, { attack: 1800 });
    let line = choice({ hand: [inHand("7 Completed", 1)] }, { mzone: [sky] });
    ok(
      line?.id === "gradius" && line.start.kind === "summon",
      "7 Completed: 1900 beats their 1800",
    );
    ok(
      choice({}, { mzone: [sky] })?.id !== "gradius",
      "no support: Gradius is not summoned into 1800",
    );
    const moai = mon("Moai Interceptor Cannons", p, 1, 4);
    ok(
      choice(
        { mzone: [moai], szone: [setCard("Covering Fire", 0)] },
        { mzone: [sky] },
      )?.id === "gradius",
      "Set Covering Fire + Moai: 1200 + 1100 holds against 1800",
    );
    ok(
      choice({ szone: [setCard("Covering Fire", 0)] }, { mzone: [sky] })?.id !==
        "gradius",
      "Covering Fire with nothing to lend: no",
    );
    ok(
      choice(
        { szone: [setCard("Rare Metalmorph", 0)] },
        { mzone: [mon("Battle Ox", o, 0, 1, { attack: 1600 })] },
      )?.id === "gradius",
      "Set Rare Metalmorph: 1700 beats 1600",
    );
    ok(
      choice(
        { szone: [setCard("Rare Metalmorph", 0)] },
        { mzone: [mon("Battle Ox", o, 0, 1, { attack: 2000 })] },
      )?.id !== "gradius",
      "but not 2000",
    );
    ok(
      choice({ szone: [setCard("Riryoku Field", 0)] }, { mzone: [sky] })?.id !==
        "gradius",
      "Riryoku Field does not stop a battle",
    );
    const big = mon("Battle Ox", o, 0, 1, { attack: 2000 }),
      low = { lp: p === 0 ? [8000, 300] : [300, 8000] };
    line = choice(
      { hand: [inHand("Limiter Removal", 1)] },
      { mzone: [big] },
      low,
    );
    ok(
      line?.id === "gradius" && line.lethal,
      "Limiter Removal: 2400 into 2000 deals the last 300",
    );
    ok(
      choice({}, { mzone: [big] }, low)?.id !== "gradius",
      "control: no Limiter Removal, no lethal",
    );
  }
  // 6c. Shining Angel brings Gradius when the hand holds its Options or Cyclon Laser; otherwise another Shining Angel (1400).
  {
    const dg = card("Gradius", L.DECK, p, 0, 10),
      da = card("Shining Angel", L.DECK, p, 1, 10),
      state = { effect: { code: id("Shining Angel"), player: p } };
    let t = smartContext(
      duel(
        p,
        { mzone: [], hand: [inHand("Gradius' Option", 0)], deck: [dg, da] },
        { mzone: [] },
        state,
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Shining Angel", dg, {}) >
        t.targetScore("Shining Angel", da, {}),
      "Option in hand: Shining Angel brings Gradius",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [inHand("Space Mambo", 0)], deck: [dg, da] },
        { mzone: [] },
        state,
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Shining Angel", da, {}) >
        t.targetScore("Shining Angel", dg, {}),
      "control: nothing for Gradius, the 1400 Shining Angel",
    );
  }
  // 7. Rare Metalmorph's Spell shield: our own targeting Spell is not wasted on its monster.
  {
    const gradius = mon("Gradius", p, 0),
      rmUp = upCard("Rare Metalmorph", 1),
      rush = setCard("Rush Recklessly", 2),
      foe = mon("Battle Ox", o, 0, 1, { attack: 1500 });
    const fight = (shield) => {
      const e = duel(
        p,
        { mzone: [gradius], szone: [rmUp, rush] },
        { mzone: [foe] },
        {
          phase: 8,
          inDamageStep: true,
          attackCard: at(gradius),
          attackTarget: at(foe),
        },
      );
      if (shield)
        e.metalmorphShields = new Map([
          [`${p}:0`, { controller: p, sequence: 1 }],
        ]);
      return smartContext(e, p, L);
    };
    ok(
      fight(false).activation(rush, true) >= 0,
      "control: Rush Recklessly wins the battle",
    );
    ok(
      fight(true).activation(rush, true) < 0,
      "not into our own Rare Metalmorph shield",
    );
    // Vagabond recheck, 2026-11-30: Gradius' Option's ATK is set to its Gradius's, so Rush Recklessly on an attacking Option
    // does nothing (spent twice in 30 duels). Control: the same Option with no face-up Gradius is boosted.
    const option = mon("Gradius' Option", p, 1, 1, { attack: 1200 }),
      optFight = (mine) =>
        smartContext(
          duel(
            p,
            { mzone: mine, szone: [rush] },
            { mzone: [foe] },
            {
              phase: 8,
              inDamageStep: true,
              attackCard: at(option),
              attackTarget: at(foe),
            },
          ),
          p,
          L,
        );
    ok(
      optFight([gradius, option]).activation(rush, true) < 0,
      "no Rush Recklessly on an Option copying Gradius",
    );
    ok(
      optFight([option]).activation(rush, true) >= 0,
      "control: no face-up Gradius, Rush Recklessly wins",
    );
    // duel.js keeps the shield from Rare Metalmorph's resolution until a Spell targeting that monster resolves.
    const e = duel(p, { mzone: [gradius], szone: [rmUp] }, { mzone: [] });
    e.activeChain = [
      {
        code: id("Rare Metalmorph"),
        player: p,
        link: 1,
        location: L.SZONE,
        sequence: 1,
        targets: [at(gradius)],
      },
    ];
    e.onMessage({ type: M.CHAIN_SOLVED, chain_size: 1 });
    ok(e.metalmorphShields?.has(`${p}:0`), "the shield is recorded");
    e.activeChain = [
      {
        code: id("Cyclon Laser"),
        player: p,
        link: 1,
        location: L.SZONE,
        sequence: 2,
        targets: [at(gradius)],
      },
    ];
    e.onMessage({ type: M.CHAIN_SOLVED, chain_size: 1 });
    ok(
      !e.metalmorphShields.has(`${p}:0`),
      "a Spell targeting the monster uses it up",
    );
    e.activeChain = [
      {
        code: id("Rare Metalmorph"),
        player: p,
        link: 1,
        location: L.SZONE,
        sequence: 1,
        targets: [at(gradius)],
      },
    ];
    e.onMessage({ type: M.CHAIN_SOLVED, chain_size: 1 });
    e.activeChain = [
      {
        code: id("Mask of Weakness"),
        player: o,
        link: 1,
        location: L.SZONE,
        sequence: 0,
        targets: [at(gradius)],
      },
    ];
    e.onMessage({ type: M.CHAIN_SOLVED, chain_size: 1 });
    ok(e.metalmorphShields.has(`${p}:0`), "control: a Trap does not");
  }
}
console.log(`PASS ${checks} Vagabond deck rule cases for both sides`);
