// Cats Chasing a Bird deck rules (Xaddgx's Discord deck suggestion, CPU deck review 2026-12-08): The Seal of Orichalcos
// (never activated before), Jar of Greed / Legacy of Yata-Garasu kept Set as bait, our Sacred Phoenix of Nephthys counted as
// a gain in our own Dark Hole / Torrential Tribute, the cpu-combos phoenixCatLine (Rescue Cat > Last Will > Hand of Nephthys
// > Sacred Phoenix), Last Will taking Hand of Nephthys, Hand of Nephthys kept in hand until it has a Tribute, Cat's Ear Tribe
// face-up in Attack Position, Dark Cat with White Tail's flip and own pick, and the draw Traps as cheap discards. Both seats,
// each rule with a negative or control case.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
const all = [...meta.cards, ...meta.tokenCards];
const id = (n) => {
  const c = all.find((c) => c.name === n);
  assert(c, n);
  return Number(c.id);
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
  attribute: data[id(name)]?.attribute,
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
  const e = new MobileDuel(all),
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
      fieldToGraveTurn: [0, 0],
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
const PHX = "Sacred Phoenix of Nephthys";
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10);
  const setCard = (name, seq, side = p, extra) =>
    card(name, L.SZONE, side, seq, 10, extra);
  const deckOf = (names) => names.map((n, i) => card(n, L.DECK, p, i, 10));
  const catsDeck = () =>
    deckOf([
      "A Cat of Ill Omen",
      "A Cat of Ill Omen",
      "Dark Cat with White Tail",
      "Hand of Nephthys",
      PHX,
      "Jar of Greed",
      "Torrential Tribute",
      "Reasoning",
      "Copycat",
      "Cyber Jar",
      "Pot of Greed",
      "Dark Hole",
    ]);
  const prompt = (extra = {}) => ({
    to_bp: true,
    summons: [],
    monster_sets: [],
    special_summons: [],
    activates: [],
    pos_changes: [],
    spell_sets: [],
    ...extra,
  });
  const ctx = (mine, theirs, state, pr = prompt()) =>
    smartContext(duel(p, mine, theirs, state), p, L, pr);
  const specialAt = (...seqs) => ({
    specialSummoned: (x) =>
      x.controller === p && x.location === L.MZONE && seqs.includes(x.sequence),
  });
  // 1. The Seal of Orichalcos: free with nothing of ours Special Summoned; not when it destroys a valuable Special Summoned
  //    monster; free on Rescue Cat's Beasts in Main Phase 2; a Phoenix that can still attack attacks first with their back
  //    row out (Seal in Main Phase 2); with their back row out and a Phoenix coming this turn, the Phoenix comes first.
  {
    const seal = inHand("The Seal of Orichalcos", 0),
      pr = prompt({ activates: [seal] });
    ok(
      ctx({ hand: [seal], deck: catsDeck() }, {}, {}, pr).activation(
        seal,
        false,
      ) >= 80,
      "Seal: nothing of ours to destroy, played",
    );
    const skull = mon("Summoned Skull", p, 0);
    ok(
      ctx(
        { hand: [seal], mzone: [skull], deck: catsDeck() },
        {},
        specialAt(0),
        pr,
      ).activation(seal, false) < 0,
      "Seal: would destroy a Special Summoned Summoned Skull",
    );
    ok(
      ctx(
        { hand: [seal], mzone: [skull], deck: catsDeck() },
        {},
        {},
        pr,
      ).activation(seal, false) >= 80,
      "control: a Normal Summoned Summoned Skull stays",
    );
    const beast = mon("A Cat of Ill Omen", p, 0),
      endState = {
        ...specialAt(0),
        returnsAtEnd: (x) => x.sequence === 0 && x.controller === p,
        phase: 256,
      };
    ok(
      ctx(
        { hand: [seal], mzone: [beast], deck: catsDeck() },
        {},
        endState,
        pr,
      ).activation(seal, false) >= 80,
      "Seal: Rescue Cat Beast dies at the End Phase anyway (Main Phase 2)",
    );
    const bird = mon(PHX, p, 0),
      back = { szone: [setCard("Mirror Force", 0, o)] };
    ok(
      ctx(
        { hand: [seal], mzone: [bird], deck: catsDeck() },
        back,
        specialAt(0),
        pr,
      ).activation(seal, false) < 0,
      "Seal: the Phoenix attacks first (Main Phase 1)",
    );
    ok(
      ctx(
        { hand: [seal], mzone: [bird], deck: catsDeck() },
        back,
        { ...specialAt(0), phase: 256 },
        pr,
      ).activation(seal, false) >= 80,
      "Seal in Main Phase 2 destroys the Phoenix: it returns and destroys their Mirror Force",
    );
    ok(
      ctx(
        { hand: [seal], mzone: [bird], deck: catsDeck() },
        {},
        { ...specialAt(0), phase: 256 },
        pr,
      ).activation(seal, false) < 0,
      "control: no Spell/Trap of theirs, the Phoenix is not given up",
    );
    const cat = inHand("Rescue Cat", 1),
      will = inHand("Last Will", 2),
      combo = prompt({
        activates: [seal, will],
        summons: [cat],
        monster_sets: [cat],
      });
    ok(
      ctx(
        { hand: [seal, cat, will], deck: catsDeck() },
        back,
        {},
        combo,
      ).activation(seal, false) < 0,
      "Seal waits: the Phoenix comes this turn and the Seal will destroy it",
    );
    ok(
      ctx(
        { hand: [seal, cat, will], deck: catsDeck() },
        {},
        {},
        combo,
      ).activation(seal, false) >= 80,
      "control: no back row of theirs, the Seal first (+500 for the Phoenix)",
    );
  }
  // 2. Jar of Greed and Legacy of Yata-Garasu Set: bait in their turn, drawn in their End Phase, when targeted, when our Phoenix
  //    destroys every Spell/Trap, and in our own turn.
  for (const n of ["Jar of Greed", "Legacy of Yata-Garasu"]) {
    const jar = setCard(n, 0),
      mine = { szone: [jar], deck: catsDeck() },
      their = { mzone: [mon("Battle Ox", o, 0)] };
    ok(
      ctx(mine, their, { player: o, phase: 4 }).activation(jar, true) < 0,
      `${n}: kept as bait in their Main Phase`,
    );
    ok(
      ctx(mine, their, { player: o, phase: 512 }).activation(jar, true) >= 90,
      `${n}: drawn in their End Phase`,
    );
    const mst = {
      code: id("Mystical Space Typhoon"),
      player: o,
      targets: [{ controller: p, location: L.SZONE, sequence: 0 }],
    };
    ok(
      ctx(mine, their, { player: o, phase: 4, activeChain: [mst] }).activation(
        jar,
        true,
      ) >= 90,
      `${n}: chained to Mystical Space Typhoon on it`,
    );
    const elsewhere = {
      ...mst,
      targets: [{ controller: p, location: L.SZONE, sequence: 3 }],
    };
    ok(
      ctx(mine, their, {
        player: o,
        phase: 4,
        activeChain: [elsewhere],
      }).activation(jar, true) < 0,
      `control ${n}: Typhoon on another card`,
    );
    ok(
      ctx(mine, their, {
        player: p,
        phase: 2,
        activeChain: [{ code: id(PHX), player: p }],
      }).activation(jar, true) >= 90,
      `${n}: chained before our Phoenix destroys every Spell/Trap`,
    );
    ok(
      ctx(mine, their, { player: p, phase: 1 }).activation(jar, true) >= 90,
      `${n}: drawn in our own turn`,
    );
  }
  // 3. Our face-up Phoenix in our own Dark Hole: a gain against their back row (it returns and destroys it); control: a
  //    Summoned Skull of ours is a loss.
  {
    const hole = inHand("Dark Hole", 0),
      pr = prompt({ activates: [hole] }),
      theirs = {
        mzone: [mon("Gemini Elf", o, 0), mon("Vorse Raider", o, 1)],
        szone: [setCard("Mirror Force", 0, o), setCard("Trap Hole", 1, o)],
      };
    const withBird = ctx(
      { hand: [hole], mzone: [mon(PHX, p, 0)], deck: catsDeck() },
      theirs,
      {},
      pr,
    ).activation(hole, false);
    const withSkull = ctx(
      { hand: [hole], mzone: [mon("Summoned Skull", p, 0)], deck: catsDeck() },
      theirs,
      {},
      pr,
    ).activation(hole, false);
    ok(
      withBird >= 0 && withBird > withSkull,
      "Dark Hole: our Phoenix is no loss with 2 Set cards of theirs",
    );
  }
  // 4. Last Will takes Hand of Nephthys beside Rescue Cat's Beasts with a Phoenix in the Deck; control: no Phoenix left.
  {
    const beasts = [
      mon("A Cat of Ill Omen", p, 0),
      mon("Dark Cat with White Tail", p, 1),
    ];
    const score = (deck, n) =>
      ctx(
        { mzone: beasts, deck },
        {},
        {
          effect: { code: id("Last Will"), player: p },
          fieldToGraveTurn: [6, 6],
        },
      ).targetScore(
        "Last Will",
        deck.find((x) => x.code === id(n)),
        { cands: deck },
      );
    const deck = deckOf(["Hand of Nephthys", "Cyber Jar", "Copycat", PHX]);
    ok(
      score(deck, "Hand of Nephthys") >= 900000,
      "Last Will: Hand of Nephthys for the Phoenix",
    );
    const bare = deckOf(["Hand of Nephthys", "Cyber Jar", "Copycat"]);
    ok(
      (score(bare, "Hand of Nephthys") ?? 0) < 900000,
      "control: no Phoenix in the hand or Deck",
    );
  }
  // 5. phoenixCatLine: Rescue Cat + Last Will in hand: Normal Summon the Cat; a Set Cat is flipped; no Hand of Nephthys left, a
  //    full field, or Main Phase of their turn: no line.
  {
    const cat = inHand("Rescue Cat", 0),
      will = inHand("Last Will", 1),
      pr = prompt({
        summons: [cat],
        monster_sets: [cat],
        activates: [will],
        spell_sets: [will],
      });
    const pick = (mine, theirs = {}, state = {}, pp = pr) =>
      ctx(mine, theirs, { lp: [8000, 8000], ...state }, pp).comboChoice(
        () => false,
      );
    let line = pick({ hand: [cat, will], deck: catsDeck() });
    ok(
      line?.id === "phoenix-cat" &&
        line.start.kind === "summon" &&
        line.start.code === "Rescue Cat",
      "Rescue Cat summoned for the Phoenix line",
    );
    ok(
      pick({ hand: [cat, will], deck: catsDeck() }, {}, { phase: 256 })?.id ===
        "phoenix-cat",
      "Main Phase 2 too",
    );
    ok(
      pick({
        hand: [cat, will],
        deck: catsDeck().filter((x) => x.code !== id("Hand of Nephthys")),
      })?.id !== "phoenix-cat",
      "no Hand of Nephthys in the Deck: no line",
    );
    ok(
      pick(
        { hand: [cat], deck: catsDeck() },
        {},
        {},
        prompt({ summons: [cat], monster_sets: [cat] }),
      )?.id !== "phoenix-cat",
      "no Last Will: no line",
    );
    const crowd = [
      mon("Cyber Jar", p, 0, 10),
      mon("Copycat", p, 1),
      mon("Cat's Ear Tribe", p, 2),
    ];
    ok(
      pick({ hand: [cat, will], mzone: crowd, deck: catsDeck() })?.id !==
        "phoenix-cat",
      "three monsters out: no room for 2 Beasts and Hand",
    );
    const down = mon("Rescue Cat", p, 1, 10);
    line = pick(
      { hand: [will], mzone: [down], deck: catsDeck() },
      {},
      {},
      prompt({
        activates: [will],
        pos_changes: [{ controller: p, location: L.MZONE, sequence: 1 }],
      }),
    );
    ok(
      line?.id === "phoenix-cat" && line.start.kind === "flip",
      "a Set Rescue Cat is flipped for the line",
    );
    ok(
      pick(
        { hand: [cat, will], deck: catsDeck() },
        {},
        { cpuReviewRules: { phoenixCat: { [p]: false } } },
      )?.id !== "phoenix-cat",
      "switch off: no line",
    );
  }
  // 6. Hand of Nephthys: kept in hand on an empty field (Phoenix in the Deck, LP above 3000); summoned beside a monster.
  {
    const hand = inHand("Hand of Nephthys", 0),
      deck = catsDeck();
    ok(
      duel(p, { hand: [hand], deck }, {}).keptInHand(hand, p) === true,
      "Hand of Nephthys kept on an empty field",
    );
    ok(
      duel(
        p,
        { hand: [hand], deck },
        {},
        { lp: p === 0 ? [2500, 8000] : [8000, 2500] },
      ).keptInHand(hand, p) === false,
      "control: at 2500 LP it may be played",
    );
    ok(
      duel(
        p,
        { hand: [hand], mzone: [mon("A Cat of Ill Omen", p, 0, 10)], deck },
        {},
      ).keptInHand(hand, p) === false,
      "control: a Tribute is out",
    );
    ok(
      duel(p, { hand: [hand], mzone: [mon(PHX, p, 0)], deck }, {}).keptInHand(
        hand,
        p,
      ) === true,
      "a Phoenix alone is no Tribute for it",
    );
    ok(
      duel(
        p,
        { hand: [hand], deck: deckOf(["Cyber Jar", "Copycat"]) },
        {},
      ).keptInHand(hand, p) === false,
      "control: no Phoenix left",
    );
    const pr = prompt({ summons: [hand], monster_sets: [hand] });
    ok(
      ctx(
        { hand: [hand], mzone: [mon("A Cat of Ill Omen", p, 0, 10)], deck },
        {},
        {},
        pr,
      ).summonScore(hand) >= 150,
      "summoned beside a Set A Cat of Ill Omen",
    );
    ok(
      ctx(
        { hand: [hand], mzone: [mon(PHX, p, 0)], deck },
        {},
        {},
        pr,
      ).summonScore(hand) < 0,
      "control: the Phoenix is never its Tribute",
    );
    ok(
      ctx(
        { hand: [hand], mzone: [mon("A Cat of Ill Omen", p, 0, 10)], deck },
        {},
        {},
        pr,
      ).preferSet(hand) === false,
      "never Set",
    );
  }
  // 7. Cat's Ear Tribe face-up in Attack Position, by summon or by effect.
  {
    const ear = inHand("Cat's Ear Tribe", 0),
      c = ctx({ hand: [ear], deck: catsDeck() }, {}, {});
    ok(
      c.preferSet(ear) === false && c.position("Cat's Ear Tribe", ear) === true,
      "Cat's Ear Tribe: summoned in Attack Position",
    );
    ok(
      ctx(
        { hand: [ear], deck: catsDeck() },
        {},
        { effect: { code: id("Reasoning"), player: p } },
      ).position("Cat's Ear Tribe", ear) === true,
      "Cat's Ear Tribe by Reasoning: Attack Position",
    );
  }
  // 8. Dark Cat with White Tail: flipped with 2 monsters of theirs out (it returns 2); returns a doomed Beast of ours, else itself.
  {
    const dark = mon("Dark Cat with White Tail", p, 0, 10),
      two = { mzone: [mon("Battle Ox", o, 0), mon("Vorse Raider", o, 1)] };
    ok(
      ctx({ mzone: [dark], deck: catsDeck() }, two, {}).flipUseful(
        "Dark Cat with White Tail",
        dark,
      ) === true,
      "Dark Cat: flipped against 2",
    );
    ok(
      ctx(
        { mzone: [dark], deck: catsDeck() },
        { mzone: [mon("Battle Ox", o, 0)] },
        {},
      ).flipUseful("Dark Cat with White Tail", dark) === false,
      "control: one monster of theirs",
    );
    const up = mon("Dark Cat with White Tail", p, 0),
      bird = mon(PHX, p, 1),
      beast = mon("A Cat of Ill Omen", p, 2),
      cands = [up, bird, beast];
    const t = ctx({ mzone: cands, deck: catsDeck() }, two, {
      effect: { code: id("Dark Cat with White Tail"), player: p },
      returnsAtEnd: (x) => x.controller === p && x.sequence === 2,
    });
    const s = (x) => t.targetScore("Dark Cat with White Tail", x, { cands });
    ok(
      s(beast) > s(up) && s(up) > s(bird),
      "Dark Cat returns the doomed Beast, then itself, never the Phoenix first",
    );
  }
  // 9. Discards: Jar of Greed goes before A Cat of Ill Omen.
  {
    const jar = inHand("Jar of Greed", 0),
      omen = inHand("A Cat of Ill Omen", 1),
      t = ctx({ hand: [jar, omen], deck: catsDeck() }, {}, {});
    ok(
      t.handLoss(jar) < t.handLoss(omen),
      "Jar of Greed is the cheaper discard",
    );
  }
}
console.log(`cats chasing a bird deck rules: ${checks} checks passed`);
