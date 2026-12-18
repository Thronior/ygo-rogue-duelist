// cpu-decks forum review 2026-12-14 (dice group: Duke Devlin T1/T2/Endless, Shane Jordan T1, Dark Scorpions).
// Dicephoon, Tour of Doom, Goddess of Whim, Gambler of Legend / Sand Gambler (coinGamble*), Proton Blast, Strike Ninja,
// Pole Position, Mustering of the Dark Scorpions, Chick the Yellow, Meanae's search, Reinforcement of the Army and
// Marauding Captain picks. Each rule for both seats, with a negative and a control case.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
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
  const e = new MobileDuel([...meta.cards, ...(meta.tokenCards || [])]),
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
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq, side = p) => card(name, L.HAND, side, seq, 10),
    gy = (name, seq) => card(name, L.GRAVE, p, seq, 5);
  const setST = (name, side, seq) => card(name, L.SZONE, side, seq, 10),
    upST = (name, side, seq) => card(name, L.SZONE, side, seq, 1);
  const ctx = (mine, theirs, state, prompt = { to_bp: true }) =>
    smartContext(duel(p, mine, theirs, state), p, L, prompt);
  // 1. Dicephoon: played for their Set Spell/Trap in our Main Phase 1 or their End Phase; not without one, not at 2000 LP,
  //    not inside a chain; its destroy takes their card before ours.
  {
    const dice = inHand("Dicephoon", 0),
      theirSet = setST("Mirror Force", o, 1);
    ok(
      ctx(
        { mzone: [mon("Battle Ox", p, 0)], hand: [dice] },
        { szone: [theirSet] },
      ).activation(dice, false) >= 80,
      "Dicephoon for their Set card",
    );
    ok(
      ctx(
        { mzone: [mon("Battle Ox", p, 0)], hand: [dice] },
        { szone: [] },
      ).activation(dice, false) < 0,
      "no Dicephoon without their Spell/Trap",
    );
    ok(
      ctx(
        { mzone: [], hand: [dice] },
        { szone: [theirSet] },
        { lp: p ? [8000, 2000] : [2000, 8000] },
      ).activation(dice, false) < 0,
      "no Dicephoon at 2000 LP",
    );
    ok(
      ctx(
        { mzone: [], hand: [dice] },
        { szone: [theirSet] },
        { activeChain: [{ player: o, code: id("Mystical Space Typhoon") }] },
      ).activation(dice, true) < 0,
      "no Dicephoon inside a chain",
    );
    const set = setST("Dicephoon", p, 0);
    ok(
      ctx(
        { szone: [set] },
        { szone: [theirSet] },
        { player: o, phase: 512 },
      ).activation(set, true) >= 80,
      "Dicephoon in their End Phase",
    );
    ok(
      ctx(
        { szone: [set] },
        { szone: [theirSet] },
        { player: o, phase: 8 },
      ).activation(set, true) < 0,
      "not in their Battle Phase",
    );
    const t = ctx(
      { szone: [set, setST("Waboku", p, 1)] },
      { szone: [theirSet] },
      { effect: { code: id("Dicephoon"), player: p } },
    );
    ok(
      t.targetScore("Dicephoon", theirSet, {}) >
        t.targetScore("Dicephoon", setST("Waboku", p, 1), {}),
      "Dicephoon destroys their card first",
    );
  }
  // 2. Tour of Doom: turned face-up while we hold the board, not while they do.
  {
    const tour = setST("Tour of Doom", p, 0);
    ok(
      ctx(
        { mzone: [mon("Jirai Gumo", p, 0)], szone: [tour] },
        { mzone: [mon("Battle Ox", o, 0)] },
      ).activation(tour, false) >= 0,
      "Tour of Doom while we hold the board",
    );
    ok(
      ctx(
        { mzone: [mon("Battle Ox", p, 0)], szone: [tour] },
        { mzone: [mon("Jirai Gumo", o, 0)] },
      ).activation(tour, false) < 0,
      "not while they hold the board",
    );
    ok(
      ctx(
        {
          mzone: [mon("Battle Ox", p, 0)],
          szone: [tour, upST("Second Coin Toss", p, 1)],
        },
        { mzone: [mon("Jirai Gumo", o, 0)] },
      ).activation(tour, false) >= 0,
      "with a ready Second Coin Toss",
    );
  }
  // 3. Goddess of Whim: tossed before attacking an empty field or a target only the doubled ATK beats.
  {
    const g = mon("Goddess of Whim", p, 0);
    ok(
      ctx({ mzone: [g] }, { mzone: [] }).activation(g, false) >= 0,
      "Goddess of Whim before a direct attack",
    );
    ok(
      ctx({ mzone: [g] }, { mzone: [mon("Battle Ox", o, 0)] }).activation(
        g,
        false,
      ) >= 0,
      "doubled she beats Battle Ox",
    );
    ok(
      ctx(
        { mzone: [g] },
        { mzone: [mon("Blue-Eyes White Dragon", o, 0)] },
      ).activation(g, false) < 0,
      "not against 3000 ATK",
    );
    ok(
      ctx({ mzone: [g] }, { mzone: [] }, {}, { to_bp: false }).activation(
        g,
        false,
      ) < 0,
      "not when she cannot attack",
    );
  }
  // 4. Sand Gambler and Gambler of Legend: used, summoned face-up and flipped when the toss pays; Proton Blast counts.
  {
    const sand = mon("Sand Gambler", p, 0),
      big = [0, 1, 2].map((i) => mon("Blue-Eyes White Dragon", o, i));
    ok(
      ctx({ mzone: [sand] }, { mzone: big }).activation(sand, false) >= 0,
      "Sand Gambler against three Blue-Eyes",
    );
    ok(
      ctx(
        { mzone: [sand, mon("Jirai Gumo", p, 1), mon("Jirai Gumo", p, 2)] },
        { mzone: [mon("Kuriboh", o, 0)] },
      ).activation(sand, false) < 0,
      "not when all tails would cost more",
    );
    const t = ctx({ mzone: [sand] }, { mzone: big });
    ok(
      t.coinRedo(
        {
          player: p,
          results: [false, false, false],
          code: id("Sand Gambler"),
          turn: 6,
        },
        null,
      ) === true,
      "Second Coin Toss redoes all tails",
    );
    ok(
      t.coinRedo(
        {
          player: p,
          results: [true, true, true],
          code: id("Sand Gambler"),
          turn: 6,
        },
        null,
      ) === false,
      "keeps 3 heads",
    );
    const gol = inHand("Gambler of Legend", 0);
    ok(
      ctx(
        { hand: [gol], szone: [upST("Proton Blast", p, 0)] },
        { mzone: [mon("Battle Ox", o, 0), mon("Kuriboh", o, 1)] },
      ).summonUtility(gol) === true,
      "Gambler of Legend summoned face-up with Proton Blast up",
    );
    ok(
      ctx(
        { hand: [gol], szone: [upST("Proton Blast", p, 0)] },
        { mzone: [mon("Battle Ox", o, 0), mon("Kuriboh", o, 1)] },
      ).preferSet(gol) === false,
      "and not Set",
    );
    ok(
      ctx({ hand: [gol] }, { mzone: [] }).summonUtility(gol) !== true,
      "not against an empty field",
    );
    const setSand = mon("Sand Gambler", p, 0, 8);
    ok(
      ctx(
        { mzone: [setSand], szone: [upST("Second Coin Toss", p, 0)] },
        { mzone: big },
      ).flipUseful("Sand Gambler", setSand) === true,
      "a Set Sand Gambler is flipped with Second Coin Toss up",
    );
    ok(
      ctx({ mzone: [setSand] }, { mzone: big }).flipUseful(
        "Sand Gambler",
        setSand,
      ) === false,
      "not as a bare 1-in-8 gamble that leaves 300 ATK before three Blue-Eyes",
    );
    ok(
      ctx(
        { mzone: [setSand], szone: [upST("Second Coin Toss", p, 0)] },
        { mzone: [] },
      ).flipUseful("Sand Gambler", setSand) === false,
      "not with nothing to sweep",
    );
  }
  // 5. Proton Blast: face-up for any coin card we hold; its GY banish answers our own 3-coin toss only.
  {
    const pb = setST("Proton Blast", p, 0);
    ok(
      ctx(
        { szone: [pb], hand: [inHand("Sand Gambler", 0)] },
        { mzone: [] },
      ).activation(pb, false) >= 0,
      "Proton Blast with Sand Gambler in hand",
    );
    ok(
      ctx(
        { szone: [pb], hand: [inHand("Battle Ox", 0)] },
        { mzone: [] },
      ).activation(pb, false) < 0,
      "not without a coin card",
    );
    const spent = gy("Proton Blast", 0),
      sand = mon("Sand Gambler", p, 0),
      foe = [mon("Blue-Eyes White Dragon", o, 0)];
    ok(
      ctx(
        { mzone: [sand], grave: [spent] },
        { mzone: foe },
        {
          effect: { code: id("Sand Gambler"), player: p },
          activeChain: [{ player: p, code: id("Sand Gambler") }],
        },
      ).activation(spent, true) >= 100,
      "banished for our Sand Gambler",
    );
    ok(
      ctx(
        { mzone: [], grave: [spent] },
        { mzone: [mon("Sand Gambler", o, 0)] },
        {
          effect: { code: id("Sand Gambler"), player: o },
          activeChain: [{ player: o, code: id("Sand Gambler") }],
        },
      ).activation(spent, true) < 0,
      "never for their toss",
    );
  }
  // 6. Strike Ninja dodges a lost battle or targeted removal, not otherwise.
  {
    const ninja = mon("Strike Ninja", p, 0);
    ok(
      ctx(
        { mzone: [ninja], grave: [gy("Spikebot", 0), gy("Spikebot", 1)] },
        { mzone: [mon("Blue-Eyes White Dragon", o, 0)] },
        {
          player: o,
          phase: 8,
          attackCard: { controller: o, location: L.MZONE, sequence: 0 },
          attackTarget: { controller: p, location: L.MZONE, sequence: 0 },
        },
      ).activation(ninja, true) >= 0,
      "Strike Ninja dodges a lost battle",
    );
    ok(
      ctx(
        { mzone: [ninja], grave: [gy("Spikebot", 0), gy("Spikebot", 1)] },
        { mzone: [mon("Kuriboh", o, 0)] },
        {
          player: o,
          phase: 8,
          attackCard: { controller: o, location: L.MZONE, sequence: 0 },
          attackTarget: { controller: p, location: L.MZONE, sequence: 0 },
        },
      ).activation(ninja, true) < 0,
      "not against an attack it wins",
    );
    ok(
      ctx(
        { mzone: [ninja], grave: [gy("Spikebot", 0), gy("Spikebot", 1)] },
        { mzone: [] },
        {
          player: o,
          activeChain: [
            { player: o, code: id("Fissure") },
            { player: o, code: id("Dark Hole") },
          ],
        },
      ).activation(ninja, true) >= 0,
      "dodges Dark Hole",
    );
  }
  // 7. Pole Position answers their Spell aimed at our highest-ATK monster.
  {
    const pole = setST("Pole Position", p, 0);
    ok(
      ctx(
        { mzone: [mon("Spikebot", p, 0)], szone: [pole] },
        { mzone: [mon("Battle Ox", o, 0)] },
        { player: o, activeChain: [{ player: o, code: id("Dark Hole") }] },
      ).activation(pole, true) >= 0,
      "Pole Position saves Spikebot from Dark Hole",
    );
    ok(
      ctx(
        { mzone: [mon("Battle Ox", p, 0)], szone: [pole] },
        { mzone: [mon("Spikebot", o, 0)] },
        { player: o, activeChain: [{ player: o, code: id("Dark Hole") }] },
      ).activation(pole, true) < 0,
      "not when their monster is the highest",
    );
    ok(
      ctx(
        { mzone: [mon("Spikebot", p, 0)], szone: [pole] },
        { mzone: [mon("Battle Ox", o, 0)] },
      ).activation(pole, false) < 0,
      "not with no Spell coming",
    );
  }
  // 8. Mustering of the Dark Scorpions after the Normal Summon, with a face-up Don Zaloog.
  {
    const must = inHand("Mustering of the Dark Scorpions", 0),
      meanae = inHand("Dark Scorpion - Meanae the Thorn", 1);
    ok(
      ctx(
        { mzone: [mon("Don Zaloog", p, 0)], hand: [must, meanae] },
        { mzone: [] },
        { phase: 4 },
        { to_bp: true, summons: [] },
      ).activation(must, false) >= 0,
      "Mustering with Don Zaloog",
    );
    ok(
      ctx(
        { mzone: [mon("Command Knight", p, 0)], hand: [must, meanae] },
        { mzone: [] },
        { phase: 4 },
        { to_bp: true, summons: [] },
      ).activation(must, false) < 0,
      "no Mustering without Don Zaloog",
    );
    ok(
      ctx(
        { mzone: [mon("Don Zaloog", p, 0)], hand: [must, meanae] },
        { mzone: [] },
        { phase: 4 },
        { to_bp: true, summons: [meanae] },
      ).activation(must, false) < 0,
      "waits for the Normal Summon",
    );
  }
  // 9. Chick the Yellow bounces only with 2+ monsters or a Spell/Trap of theirs, never a card of ours.
  {
    const chick = mon("Dark Scorpion - Chick the Yellow", p, 0);
    ok(
      ctx(
        { mzone: [chick] },
        { mzone: [mon("Battle Ox", o, 0), mon("Kuriboh", o, 1)] },
        { phase: 8 },
      ).activation(chick, true) >= 0,
      "Chick with two of their monsters",
    );
    ok(
      ctx(
        { mzone: [chick] },
        { mzone: [mon("Battle Ox", o, 0)] },
        { phase: 8 },
      ).activation(chick, true) < 0,
      "not for one monster",
    );
    const t = ctx(
      { mzone: [chick], szone: [setST("Torrential Tribute", p, 0)] },
      { mzone: [mon("Battle Ox", o, 0)], szone: [setST("Mirror Force", o, 0)] },
      { effect: { code: id("Dark Scorpion - Chick the Yellow"), player: p } },
    );
    ok(
      t.targetScore(
        "Dark Scorpion - Chick the Yellow",
        mon("Battle Ox", o, 0),
        {},
      ) >
        t.targetScore(
          "Dark Scorpion - Chick the Yellow",
          setST("Torrential Tribute", p, 0),
          {},
        ),
      "their monster, never our Torrential Tribute",
    );
  }
  // 10. Meanae's search and Reinforcement of the Army follow the creator's order.
  {
    const deck = [
      "Dark Scorpion - Chick the Yellow",
      "Dark Scorpion - Gorg the Strong",
      "Mustering of the Dark Scorpions",
      "Exiled Force",
      "Marauding Captain",
      "Command Knight",
    ].map((n, i) => card(n, L.DECK, p, i, 10));
    const [chick, gorg, must, exiled, captain, knight] = deck,
      meanaeFx = {
        effect: { code: id("Dark Scorpion - Meanae the Thorn"), player: p },
      };
    let t = ctx(
      { hand: [inHand("Crush Card Virus", 0)], deck },
      { mzone: [] },
      meanaeFx,
    );
    ok(
      t.targetScore("Dark Scorpion - Meanae the Thorn", chick, {}) >
        t.targetScore("Dark Scorpion - Meanae the Thorn", gorg, {}),
      "Chick for Crush Card Virus",
    );
    t = ctx({ hand: [], deck }, { mzone: [] }, meanaeFx);
    ok(
      t.targetScore("Dark Scorpion - Meanae the Thorn", gorg, {}) >
        t.targetScore("Dark Scorpion - Meanae the Thorn", chick, {}),
      "otherwise Gorg",
    );
    t = ctx(
      {
        hand: [
          inHand("Don Zaloog", 0),
          inHand("Dark Scorpion - Meanae the Thorn", 1),
          inHand("Dark Scorpion - Cliff the Trap Remover", 2),
        ],
        deck,
      },
      { mzone: [] },
      meanaeFx,
    );
    ok(
      t.targetScore("Dark Scorpion - Meanae the Thorn", must, {}) >
        t.targetScore("Dark Scorpion - Meanae the Thorn", gorg, {}),
      "Mustering with Don Zaloog and two Scorpions",
    );
    const rota = {
      effect: { code: id("Reinforcement of the Army"), player: p },
    };
    t = ctx(
      { hand: [inHand("Last Will", 0), inHand("Command Knight", 1)], deck },
      { mzone: [mon("Battle Ox", o, 0)] },
      rota,
    );
    ok(
      t.targetScore("Reinforcement of the Army", exiled, {}) >
        t.targetScore("Reinforcement of the Army", captain, {}),
      "Exiled Force with Last Will",
    );
    t = ctx(
      { hand: [inHand("Command Knight", 1)], deck },
      { mzone: [mon("Battle Ox", o, 0)] },
      rota,
    );
    ok(
      t.targetScore("Reinforcement of the Army", captain, {}) >
        t.targetScore("Reinforcement of the Army", exiled, {}),
      "Marauding Captain with an extender",
    );
    t = ctx({ hand: [inHand("Juragedo", 1)], deck }, { mzone: [] }, rota);
    ok(
      t.targetScore("Reinforcement of the Army", knight, {}) >
        t.targetScore("Reinforcement of the Army", captain, {}),
      "no Captain for Juragedo alone",
    );
  }
  // 11. Marauding Captain's Special Summon skips Juragedo and Cyber Jar.
  {
    const cap = mon("Marauding Captain", p, 0);
    ok(
      ctx(
        { mzone: [cap], hand: [inHand("Juragedo", 0), inHand("Cyber Jar", 1)] },
        { mzone: [] },
      ).activation(cap, true) < 0,
      "declined with only Juragedo and Cyber Jar",
    );
    ok(
      ctx(
        {
          mzone: [cap],
          hand: [inHand("Juragedo", 0), inHand("Command Knight", 1)],
        },
        { mzone: [] },
      ).activation(cap, true) >= 0,
      "used for Command Knight",
    );
    const t = ctx(
      {
        mzone: [cap],
        hand: [inHand("Juragedo", 0), inHand("Command Knight", 1)],
      },
      { mzone: [] },
      { effect: { code: id("Marauding Captain"), player: p } },
    );
    ok(
      t.targetScore("Marauding Captain", inHand("Command Knight", 1), {}) >
        t.targetScore("Marauding Captain", inHand("Juragedo", 0), {}),
      "Command Knight over Juragedo",
    );
  }
  // 12. The A. Forces with one face-up Warrior; an Equip goes on Don Zaloog (battle-damage trigger) over an equal Warrior.
  {
    const af = inHand("The A. Forces", 0);
    ok(
      ctx(
        { mzone: [mon("Don Zaloog", p, 0)], hand: [af] },
        { mzone: [] },
      ).activation(af, false) >= 0,
      "The A. Forces with one Warrior",
    );
    ok(
      ctx(
        { mzone: [mon("Juragedo", p, 0)], hand: [af] },
        { mzone: [] },
      ).activation(af, false) < 0,
      "not without a Warrior",
    );
    const axe = inHand("Axe of Despair", 0),
      don = mon("Don Zaloog", p, 0),
      ox = mon("Battle Ox", p, 1, 1, { attack: 1400 });
    const t = ctx(
      { mzone: [don, ox], hand: [axe] },
      { mzone: [mon("Kuriboh", o, 0)] },
      { effect: { code: id("Axe of Despair"), player: p } },
    );
    ok(
      t.targetScore("Axe of Despair", don, {}) >
        t.targetScore("Axe of Despair", ox, {}),
      "Axe of Despair on Don Zaloog",
    );
  }
  // 13. Juragedo stays in hand for its Battle Step Special Summon; an ordinary monster does not.
  {
    const e = duel(
      p,
      { hand: [inHand("Juragedo", 0), inHand("Command Knight", 1)] },
      { mzone: [] },
    );
    ok(
      e.keptInHand(inHand("Juragedo", 0), p) === true,
      "Juragedo is kept in hand",
    );
    ok(
      e.keptInHand(inHand("Command Knight", 1), p) === false,
      "Command Knight is not",
    );
  }
}
console.log(`PASS ${checks} dice group CPU rule cases for both sides`);
