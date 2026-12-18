// CPU behaviour flags after v0.2.53 (flag Dec 7). Each block names the flag it covers; the fixes carry "flag Dec 7" comments
// in android/web/smart_policy.js, duel.js and cpu-combos.js. Most checks build a board by hand and ask the CPU's policy
// directly (no hidden information is given to it: Set cards of the player are unknown unless the test says it saw them).
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L, I } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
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
// A hand-built board. zones[side][loc] lists cards; the CPU is player 1.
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
try {
  // 99d097d491: with Mirror Force and Sakuretsu Armor both offered against a declared attack, the wipe that also hits this
  // attacker and two more goes first and Sakuretsu Armor is kept.
  {
    const { e, put, ctx } = board({ player: YOU, phase: 8, lp: [8500, 7200] });
    deck(put);
    const a = put("Vorse Raider", YOU, L.MZONE);
    put("Gemini Elf", YOU, L.MZONE);
    put("Battle Ox", YOU, L.MZONE);
    const mf = put("Mirror Force", CPU, L.SZONE),
      sak = put("Sakuretsu Armor", CPU, L.SZONE);
    e.attackCard = a;
    e.attackTarget = null;
    const s = ctx({ selects: [mf, sak] });
    ok(
      s.activation(sak, true) === -1,
      "Sakuretsu Armor waits while Mirror Force takes this attacker and two more",
    );
    ok(s.activation(mf, true) >= 100, "Mirror Force is used");
    ok(
      e.auto({
        type: M.SELECT_CHAIN,
        player: CPU,
        selects: [mf, sak],
        forced: false,
      }).index === 0,
      "the chain answer is Mirror Force",
    );
  }
  // 4a139cc3a1, 083c1b44b0: Berserk Gorilla must attack: against only stronger face-up monsters it is not revived.
  {
    const { e, put, ctx } = board({ lp: [8000, 2100] });
    deck(put);
    const gorilla = put("Berserk Gorilla", CPU, L.GRAVE),
      dog = put("Mad Dog of Darkness", CPU, L.GRAVE);
    put("Amazoness Swords Woman", YOU, L.MZONE, { attack: 3000 });
    put("Amazoness Sage", YOU, L.MZONE, { attack: 2900 });
    const s = ctx();
    ok(
      s.forcedLoser(gorilla) === true,
      "Berserk Gorilla against 3000 and 2900 ATK only loses itself",
    );
    ok(
      s.forcedLoser(dog) === false,
      "a monster that need not attack is no forced loser",
    );
    e.effect = { code: id("Premature Burial"), player: CPU };
    const pick = e.auto({
      type: M.SELECT_CARD,
      player: CPU,
      min: 1,
      max: 1,
      selects: [gorilla, dog],
    });
    ok(
      pick.indicies[0] === 1,
      "Premature Burial picks Mad Dog of Darkness, not Berserk Gorilla",
    );
    const weak = board({ lp: [8000, 2100] });
    deck(weak.put);
    const g2 = weak.put("Berserk Gorilla", CPU, L.GRAVE);
    weak.put("Kuriboh", YOU, L.MZONE);
    ok(
      weak.ctx().forcedLoser(g2) === false,
      "with a weaker monster to attack, Berserk Gorilla is fine",
    );
  }
  // 99a2ba0d81: Monster Reborn counts Command Knight's +400 to every Warrior.
  {
    const { e, put, ctx } = board();
    deck(put);
    const king = put("King's Knight", CPU, L.GRAVE),
      command = put("Command Knight", CPU, L.GRAVE);
    put("Warrior Dai Grepher", CPU, L.HAND);
    put("Frontier Wiseman", CPU, L.HAND);
    put("Don Zaloog", YOU, L.MZONE);
    ok(ctx().auraValue(command) >= 1200, "Command Knight is worth its aura");
    e.effect = { code: id("Monster Reborn"), player: CPU };
    const pick = e.auto({
      type: M.SELECT_CARD,
      player: CPU,
      min: 1,
      max: 1,
      selects: [king, command],
    });
    ok(
      pick.indicies[0] === 1,
      "Monster Reborn picks Command Knight over King's Knight",
    );
  }
  // a81aee84bb: Panther Warrior's Tribute is paid when the attack is declared; the target pick does not ask for another.
  {
    const { e, put, ctx } = board({ phase: 8 });
    deck(put);
    const panther = put("Panther Warrior", CPU, L.MZONE, { attack: 2300 });
    const rex = put("Giant Rex", YOU, L.MZONE, { attack: 2700 }),
      momonga = put("Nimble Momonga", YOU, L.MZONE, {
        attack: 1200,
        sequence: 1,
      });
    ok(
      ctx().attackScore(panther, momonga, { dmg: 0 }) === -100000,
      "before the attack no Tribute is left, so no attack",
    );
    e.selectionHint = 549;
    e.attacker = { ...panther };
    ok(
      ctx().attackScore(panther, momonga, { dmg: 0 }) > -100000,
      "the declared attack (Tribute paid) scores its targets normally",
    );
  }
  // be46f344d4: a Set Raigeki Break that Mystical Space Typhoon is destroying takes their Set card with it.
  {
    const { e, put, ctx } = board({ player: YOU, phase: 4 });
    deck(put);
    const rb = put("Raigeki Break", CPU, L.SZONE, { sequence: 2 });
    put("Gigantes", CPU, L.HAND);
    put("Trap Hole", YOU, L.SZONE, { sequence: 0 });
    const mst = put("Mystical Space Typhoon", YOU, L.SZONE, {
      sequence: 1,
      position: 5,
    });
    e.activeChain = [
      {
        code: mst.code,
        player: YOU,
        targets: [{ controller: CPU, location: L.SZONE, sequence: 2 }],
        link: 1,
      },
    ];
    ok(
      ctx({ selects: [rb] }).activation(rb, true) === 95,
      "Raigeki Break answers the Typhoon by destroying their Set Trap Hole",
    );
    e.activeChain = [];
    ok(
      ctx({ selects: [rb] }).activation(rb, true) < 95,
      "not threatened: no forced use",
    );
  }
  // 8a407e842f: Magic Cylinder under their Reversed Remedy heals them; Book of Moon waits for the bigger attacker.
  {
    const { e, put, ctx } = board({
      player: YOU,
      phase: 8,
      lp: [5400, 7500],
      relics: [["cursed_reversed_remedy"], []],
    });
    deck(put);
    const gamma = put("Gamma the Magnet Warrior", YOU, L.MZONE, {
      attack: 1800,
      sequence: 1,
    });
    put("Beta The Magnet Warrior", YOU, L.MZONE, { attack: 3000, sequence: 0 });
    const cyl = put("Magic Cylinder", CPU, L.SZONE),
      moon = put("Book of Moon", CPU, L.SZONE, { sequence: 1 });
    e.attackCard = gamma;
    e.attackTarget = null;
    const s = ctx({ selects: [cyl, moon] });
    ok(
      s.activation(cyl, true) === -1,
      "Magic Cylinder is not used when its damage heals them",
    );
    ok(
      s.activation(moon, true) === -1,
      "Book of Moon waits for the 3000 ATK attacker",
    );
    const plain = board({ player: YOU, phase: 8, lp: [5400, 7500] });
    deck(plain.put);
    const g = plain.put("Gamma the Magnet Warrior", YOU, L.MZONE, {
      attack: 1800,
    });
    const c2 = plain.put("Magic Cylinder", CPU, L.SZONE);
    plain.e.attackCard = g;
    ok(
      plain.ctx({ selects: [c2] }).activation(c2, true) >= 100,
      "without Reversed Remedy Magic Cylinder burns them",
    );
  }
  // 6c3d6c9a17: Umi and A Legendary Ocean offered together: only the Ocean.
  {
    const { e, put, ctx } = board();
    deck(put);
    const umi = put("Umi", CPU, L.HAND),
      ocean = put("A Legendary Ocean", CPU, L.HAND);
    put("High Tide Gyojin", CPU, L.MZONE);
    put("Giant Red Seasnake", CPU, L.HAND);
    const s = ctx({ activates: [umi, ocean] });
    ok(
      s.activation(umi, false) === -1,
      "Umi is not played beside A Legendary Ocean",
    );
    ok(s.activation(ocean, false) >= 0, "A Legendary Ocean is played");
  }
  // ad7805e64f: Skilled Dark Magician is Normal Summoned before the planned Spells.
  {
    const { e, put } = board({ turn: 2 });
    deck(put);
    put("Dark Magician", CPU, L.DECK);
    const sdm = put("Skilled Dark Magician", CPU, L.HAND),
      pot = put("Pot of Greed", CPU, L.HAND);
    const d = e.auto({
      type: M.SELECT_IDLECMD,
      player: CPU,
      summons: [sdm],
      special_summons: [],
      pos_changes: [],
      monster_sets: [sdm],
      spell_sets: [pot],
      activates: [pot],
      to_bp: false,
      to_ep: true,
    });
    ok(
      d.action === I.SELECT_SUMMON,
      `Skilled Dark Magician goes first (got action ${d.action})`,
    );
  }
  // 71311fd056: A Man with Wdjat looks at the Set card it has not seen.
  {
    const { e, put } = board({ phase: 2 });
    deck(put);
    const spy = put("Gravekeeper's Spy", YOU, L.MZONE, {
        position: 8,
        sequence: 2,
        rememberedCode: id("Gravekeeper's Spy"),
      }),
      faith = put("Magician of Faith", YOU, L.MZONE, {
        position: 8,
        sequence: 3,
      });
    e.effect = { code: id("A Man with Wdjat"), player: CPU };
    const pick = e.auto({
      type: M.SELECT_CARD,
      player: CPU,
      min: 1,
      max: 1,
      selects: [spy, faith],
    });
    ok(
      pick.indicies[0] === 1,
      "A Man with Wdjat looks at the unseen Set monster",
    );
  }
  // 1d337f01f9: their Metalsilver Armor: no friendly Equip Spell.
  {
    const { e, put, ctx } = board();
    deck(put);
    put("Gamma the Magnet Warrior", CPU, L.MZONE);
    const pendant = put("Black Pendant", CPU, L.HAND);
    put("X-Head Cannon", YOU, L.MZONE);
    ok(
      ctx({ activates: [pendant] }).activation(pendant, false) >= 0,
      "without Metalsilver Armor Black Pendant is played",
    );
    put("Metalsilver Armor", YOU, L.SZONE, { position: 5 });
    ok(
      ctx({ activates: [pendant] }).activation(pendant, false) === -1,
      "under their Metalsilver Armor Black Pendant is held",
    );
  }
  // 876358d5e3: no Equip Card on our monster held by their Nightmare Wheel.
  {
    const { e, put, ctx } = board();
    deck(put);
    put("Susa Soldier", CPU, L.MZONE, { sequence: 3 });
    const mirror = put("Axe of Despair", CPU, L.HAND);
    const wheel = put("Nightmare Wheel", YOU, L.SZONE, {
      position: 5,
      sequence: 2,
    });
    ok(
      ctx({ activates: [mirror] }).activation(mirror, false) >= 0,
      "an unlocked monster gets the equip",
    );
    e.attackLocks.set(`${CPU}:3`, {
      code: wheel.code,
      controller: YOU,
      location: L.SZONE,
      sequence: 2,
    });
    ok(
      ctx({ activates: [mirror] }).activation(mirror, false) === -1,
      "a monster held by Nightmare Wheel gets no equip",
    );
  }
  // ca5bf71f41: a face-up Ordeal of a Traveler uses its trigger on their attacks.
  {
    const { e, put, ctx } = board({ player: YOU, phase: 8 });
    deck(put);
    const a = put("Beta The Magnet Warrior", YOU, L.MZONE);
    put("Sangan", CPU, L.HAND);
    const ordeal = put("Ordeal of a Traveler", CPU, L.SZONE, { position: 5 });
    e.attackCard = a;
    ok(
      ctx().activation(ordeal, true) === 82,
      "the face-up Ordeal of a Traveler triggers",
    );
  }
  // 5a1272b041: Kuriboh waits for the stronger attacker.
  {
    const { e, put, ctx } = board({ player: YOU, phase: 8, lp: [4200, 6800] });
    deck(put);
    const beta = put("Beta The Magnet Warrior", YOU, L.MZONE, {
        attack: 1700,
        attack_count: 1,
      }),
      sanga = put("Sanga of the Thunder", YOU, L.MZONE, { sequence: 1 });
    const kuriboh = put("Kuriboh", CPU, L.HAND);
    e.attackCard = beta;
    ok(
      ctx().activation(kuriboh, true) === -1,
      "Kuriboh is kept for Sanga of the Thunder",
    );
    e.attackCard = sanga;
    beta.attack_count = 1;
    ok(
      ctx().activation(kuriboh, true) >= 95,
      "Kuriboh stops Sanga of the Thunder",
    );
  }
  // 8a54752b6a: a face-down Slifer the Sky Dragon is flipped when 1000 per card in hand beats their best.
  {
    const { e, put, ctx } = board();
    deck(put);
    const slifer = put("Slifer the Sky Dragon", CPU, L.MZONE, {
      position: 8,
      attack: 0,
      defense: 0,
    });
    for (const n of ["Nimble Momonga", "Rescue Cat", "Troop Dragon", "Hyena"])
      put(n, CPU, L.HAND);
    put("Kabazauls", YOU, L.MZONE);
    ok(
      ctx().flipUseful("Slifer the Sky Dragon", slifer) === true,
      "Slifer (4000 face-up) is flipped",
    );
  }
  // 2119e767ae: Copycat in hand is worth their best face-up monster's original ATK.
  {
    const { e, put, ctx } = board();
    deck(put);
    const cat = put("Copycat", CPU, L.HAND);
    put("Blue-Eyes White Dragon", YOU, L.MZONE);
    ok(
      ctx().projectedAttack(cat) === 3000,
      "Copycat copies Blue-Eyes White Dragon",
    );
    const hidden = board();
    deck(hidden.put);
    const cat2 = hidden.put("Copycat", CPU, L.HAND);
    hidden.put("Blue-Eyes White Dragon", YOU, L.MZONE, { position: 8 });
    ok(
      hidden.ctx().projectedAttack(cat2) === 0,
      "a Set monster is not read (hidden information)",
    );
  }
  // 6098d30483: burn-only cards are held under their Reversed Remedy (damage would heal them).
  {
    const { e, put, ctx } = board({ relics: [["cursed_reversed_remedy"], []] });
    deck(put);
    const ookazi = put("Ookazi", CPU, L.HAND);
    ok(
      ctx().activation(ookazi, false) === -1,
      "Ookazi is not cast when it heals them",
    );
  }
  // 1cc240c38c, 2519569d67: the player's Gilasaurus offers the CPU a free Special Summon from its GY.
  {
    const { e, put, ctx } = board({ player: YOU });
    deck(put);
    put("Vorse Raider", CPU, L.GRAVE);
    const gila = put("Gilasaurus", YOU, L.MZONE);
    ok(
      ctx().activation({ ...gila, player: YOU }, true) === 80,
      "yes to the player's Gilasaurus",
    );
  }
  // 6b4e89a9e3, 7a3610bc6a: no revival while a face-up Necrovalley stops it.
  {
    const { e, put, ctx } = board();
    deck(put);
    put("Blue-Eyes White Dragon", CPU, L.GRAVE);
    const reborn = put("Monster Reborn", CPU, L.HAND);
    put("Summoned Skull", YOU, L.MZONE);
    put("Necrovalley", YOU, L.SZONE, { position: 5, sequence: 5 });
    ok(
      ctx({ activates: [reborn] }).activation(reborn, false) === -1,
      "Monster Reborn is held under Necrovalley",
    );
  }
  // 95b1aeeaed, cd586d0498: Injection Fairy Lily pays 2000 LP only in Attack Position.
  {
    const { e, put, ctx } = board({ phase: 32 });
    deck(put);
    const lily = put("Injection Fairy Lily", CPU, L.MZONE, { position: 4 });
    ok(
      ctx().activation(lily, true) === -1,
      "Injection Fairy Lily in Defense Position does not pay",
    );
  }
  // 3e06b465a4: Bait Doll needs a Set Spell/Trap of theirs.
  {
    const { e, put, ctx } = board();
    deck(put);
    const doll = put("Bait Doll", CPU, L.HAND);
    ok(
      ctx().activation(doll, false) === -1,
      "Bait Doll with no Set card of theirs is held",
    );
    put("Trap Hole", YOU, L.SZONE, { position: 10 });
    ok(ctx().activation(doll, false) >= 0, "Bait Doll against a Set card");
  }
  // 7196073dad, a658ab2bff: a Set Just Desserts about to be destroyed fires.
  {
    const { e, put, ctx } = board({ player: YOU });
    deck(put);
    const jd = put("Just Desserts", CPU, L.SZONE, { sequence: 1 });
    put("Vorse Raider", YOU, L.MZONE);
    const mst = put("Mystical Space Typhoon", YOU, L.SZONE, { position: 5 });
    e.activeChain = [
      {
        code: mst.code,
        player: YOU,
        targets: [{ controller: CPU, location: L.SZONE, sequence: 1 }],
        link: 1,
      },
    ];
    ok(
      ctx({ selects: [jd] }).activation(jd, true) === 95,
      "Just Desserts fires before the Typhoon destroys it",
    );
  }
  // bb24e74b6b: Card Destruction when their hand outnumbers their Deck.
  {
    const { e, put, ctx } = board();
    deck(put);
    const cd = put("Card Destruction", CPU, L.HAND);
    put("Kuriboh", CPU, L.HAND);
    for (let i = 0; i < 4; i++) put("Kuriboh", YOU, L.HAND);
    for (let i = 0; i < 2; i++) put("Kuriboh", YOU, L.DECK);
    ok(ctx().activation(cd, false) === 140, "Card Destruction decks them out");
  }
  // cde8b7f28b, cb8a84006f: the player's Normal Barrier relic stops control effects on their Normal Monsters.
  {
    const steal = (relics) => {
      const { e, put, ctx } = board({ relics });
      deck(put);
      put("Blue-Eyes White Dragon", YOU, L.MZONE);
      const c = put("Snatch Steal", CPU, L.HAND);
      return ctx({ activates: [c] }).activation(c, false);
    };
    ok(
      steal([["normal_barrier"], []]) === -1,
      "no Snatch Steal on a Normal Monster under Normal Barrier",
    );
    ok(steal([[], []]) >= 0, "without the relic it is taken");
  }
  // 02dc080dda, 13dbdf01f3 (developer, Dec 7: no information on the player's face-down monsters): the probe into an unseen
  // Set monster uses our attacker's ATK and our LP only, never a DEF figure, real or guessed (relics included).
  {
    const probe = ({
      attack = 1800,
      lp = 8000,
      code = "Mystical Elf",
      relics = [[], []],
      seen = false,
      tribute = false,
    } = {}) => {
      const { e, put, ctx } = board({ phase: 8, lp: [8000, lp], relics });
      deck(put);
      e.aiModifiers.statRelics = [
        [
          {
            effect: "fused_gaia_plate",
            amount: 0,
            filter: "",
            key: "gaia_plate",
          },
        ],
        [],
      ];
      const a = put("Vorse Raider", CPU, L.MZONE, { attack });
      const t = put(code, YOU, L.MZONE, {
        position: 8,
        ...(seen ? { rememberedCode: id(code) } : {}),
      });
      if (tribute) {
        e.tributeSets = new Set([e.fieldKnowledge.key(t)]);
      }
      return ctx().probeAttack(a, t);
    };
    ok(
      probe() === true,
      "a 1800 attacker at 8000 LP probes an unseen Set monster despite Gaia Plate",
    );
    ok(
      probe({ code: "Labyrinth Wall" }) === probe({ code: "Kuriboh" }),
      "the hidden card (3000 or 200 DEF) changes nothing",
    );
    ok(
      probe({ relics: [["gaia_plate"], []] }) === true,
      "the DEF relic does not stop the probe",
    );
    ok(probe({ attack: 1400 }) === false, "a weak attacker does not probe");
    ok(probe({ lp: 3000 }) === false, "at low LP no probe");
    ok(
      probe({ seen: true }) === false,
      "a seen card is judged by the normal battle rules, not a probe",
    );
    ok(
      probe({ tribute: true }) === false,
      "a Tribute Set (public) is not probed",
    );
  }
  // 12797e8eae (developer: "if needed yes"): our Set Cyber Jar flips in our Main Phase 1 when their monsters are worth more.
  {
    const jar = (theirs, prompt = { to_bp: true }, player = CPU) => {
      const { e, put, ctx } = board({ phase: 4, player });
      deck(put, CPU, 15);
      deck(put, YOU, 15);
      put("Cyber Jar", CPU, L.MZONE, { position: 8 });
      put("Gemini Elf", CPU, L.MZONE, { attack: 1500, sequence: 1 });
      for (const x of theirs) put(x.n, YOU, L.MZONE, x.o || {});
      for (const n of ["Sangan", "Kuriboh", "Ookazi"]) put(n, CPU, L.HAND);
      return ctx(prompt).cyberJarFlipUseful();
    };
    ok(
      jar([
        { n: "Vorse Raider", o: { attack: 1000 } },
        { n: "Gemini Elf", o: { attack: 1000 } },
      ]) === true,
      "their two 1000s outweigh our 1500: the Jar is flipped in our Main Phase 1",
    );
    ok(
      jar(
        [
          { n: "Vorse Raider", o: { attack: 1000 } },
          { n: "Gemini Elf", o: { attack: 1000 } },
        ],
        { to_bp: true },
        YOU,
      ) !== true,
      "not on their turn",
    );
    ok(
      jar([{ n: "Kuriboh", o: { attack: 300 } }]) !== true,
      "a weaker board of theirs: the Jar stays Set",
    );
    ok(
      jar([{ n: "Labyrinth Wall", o: { position: 8 } }]) ===
        jar([{ n: "Kuriboh", o: { position: 8 } }]),
      "an unseen Set monster is not read",
    );
  }
  // b24f411497 (developer: "yes"): revive a Fusion Material, then Polymerization.
  {
    const { e, put, ctx } = board({ phase: 4, turn: 9 });
    deck(put);
    put("Masaki the Legendary Swordsman", CPU, L.MZONE);
    const poly = put("Polymerization", CPU, L.HAND);
    const raider = put("Vorse Raider", CPU, L.GRAVE),
      manip = put("Flame Manipulator", CPU, L.GRAVE);
    put("Flame Swordsman", CPU, L.EXTRA);
    const coth = put("Call of the Haunted", CPU, L.SZONE, { position: 10 });
    put("Toon Mermaid", YOU, L.MZONE, { attack: 1400 });
    const prompt = {
      type: M.SELECT_IDLECMD,
      player: CPU,
      summons: [],
      special_summons: [],
      pos_changes: [],
      monster_sets: [],
      spell_sets: [poly],
      activates: [coth],
      to_bp: true,
      to_ep: true,
    };
    const line = ctx(prompt).comboChoice?.(() => true);
    ok(
      ctx().fusionReviveMaterial(manip) === true &&
        ctx().fusionReviveMaterial(raider) === false,
      "Flame Manipulator is the material to revive",
    );
    const d = e.auto(prompt);
    ok(
      d.action === I.SELECT_ACTIVATE && d.index === 0,
      `Call of the Haunted is activated for the fusion (got ${JSON.stringify(d)}, line ${line?.id})`,
    );
    e.effect = { code: coth.code, player: CPU };
    ok(
      e.auto({
        type: M.SELECT_CARD,
        player: CPU,
        min: 1,
        max: 1,
        selects: [raider, manip],
      }).indicies[0] === 1,
      "the revive picks Flame Manipulator over the 1900 Vorse Raider",
    );
  }
  // 07131de097, 09ab972a11 (developer: "yes if it is useful"): Book of Taiyou on their Set monster.
  {
    const taiyou = ({ attack = 3000, code = "Kuriboh", seen = false } = {}) => {
      const { e, put, ctx } = board({ phase: 4 });
      deck(put);
      put("Blue-Eyes White Dragon", CPU, L.MZONE, { attack });
      const book = put("Book of Taiyou", CPU, L.HAND);
      const t = put(code, YOU, L.MZONE, {
        position: 8,
        ...(seen ? { rememberedCode: id(code) } : {}),
      });
      const s = ctx({ to_bp: true, activates: [book] });
      return { v: s.activation(book, false), t, e, s };
    };
    ok(
      taiyou().v >= 80,
      "a 3000 attacker: Book of Taiyou flips their unseen Set monster",
    );
    ok(
      taiyou({ code: "Man-Eater Bug" }).v === taiyou({ code: "Kuriboh" }).v,
      "the unseen card is not read",
    );
    ok(
      taiyou({ attack: 1900 }).v === -1,
      "a 1900 attacker does not gamble on an unseen card",
    );
    ok(
      taiyou({ code: "Man-Eater Bug", seen: true }).v === -1,
      "a seen FLIP monster is never flipped for them",
    );
    ok(
      taiyou({ code: "Kuriboh", seen: true, attack: 1900 }).v >= 80,
      "a seen 300 ATK Kuriboh against our 1900: flipped",
    );
  }
  // Opening turn (c41eb42876): no lethal summon plan on the first turn, nothing can attack.
  {
    const { e, put, ctx } = board({ turn: 1, player: CPU });
    deck(put);
    ok(ctx().openingTurn === true, "turn 1 is the opening turn");
    const second = board({ turn: 2, player: CPU });
    second.e.aiModifiers.firstPlayer = 1;
    deck(second.put);
    ok(
      second.ctx().openingTurn === true,
      "turn 2 is the CPU's opening turn when it went first",
    );
  }
  // queriedTargets (3ad8fd6c4f): a real duel where the CPU's Call of the Haunted revives a monster: the core reports its target.
  {
    const duel = await new MobileDuel(allCards).init([data, scripts]);
    try {
      const add = (n, p, loc, pos, seq = 0) =>
        `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
      let s =
        "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
      for (const p of [0, 1])
        for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
      s +=
        add("Call of the Haunted", 1, "SZONE", "FACEDOWN", 1) +
        add("Blue-Eyes White Dragon", 1, "GRAVE", "FACEUP") +
        add("Vorse Raider", 0, "MZONE", "FACEUP_ATTACK", 2) +
        "Debug.ReloadFieldEnd()\n";
      duel.start([], [], 8000, 8000, 0, 7, [], [], s, 0);
      duel.core.startDuel(duel.h);
      duel.advance();
      const passAll = (m) =>
        m.type === M.SELECT_CHAIN
          ? { type: 8, index: m.forced ? 0 : null }
          : duel.auto(m);
      const cpuPlays = (m) =>
        m.player === 1
          ? duel.auto(m)
          : m.type === M.SELECT_IDLECMD
            ? { type: 1, action: 7, index: null }
            : m.type === M.SELECT_BATTLECMD
              ? { type: 0, action: 3, index: null }
              : passAll(m);
      for (let i = 0; i < 300 && duel.pending && !duel.finished; i++) {
        const haunt = duel
          .query(1, L.SZONE)
          .find(
            (c) =>
              c &&
              duel.name(c.code) === "Call of the Haunted" &&
              c.position & 5,
          );
        if (haunt && duel.query(1, L.MZONE).some(Boolean)) break;
        duel.respond(cpuPlays(duel.pending));
      }
      const haunt = duel
        .query(1, L.SZONE)
        .find((c) => c && duel.name(c.code) === "Call of the Haunted");
      ok(haunt && haunt.position & 5, "the CPU activated Call of the Haunted");
      const linked = duel.queriedTargets({
        ...haunt,
        controller: 1,
        location: L.SZONE,
      });
      ok(
        Array.isArray(linked) && linked.length === 1,
        "queriedTargets reports the revived monster",
      );
    } finally {
      try {
        duel.destroy();
      } catch {}
    }
  }
  console.log(`PASS cpu flags dec7: ${checks} checks`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
}
