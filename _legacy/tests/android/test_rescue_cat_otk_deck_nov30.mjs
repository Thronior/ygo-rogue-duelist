// Rescue Cat OTK deck rules (Araw's "Rescue Rabbits OTK" Discord suggestion, CPU deck review 2026-11-30): the cpu-combos
// rescueCatLine (Rescue Cat -> Milus Radiant + Gyaku-Gire Panda, Last Will -> a second Rescue Cat -> two more Milus Radiant,
// 7700 on an empty field; only lethal or near-lethal, Giant Trunade / Heavy Storm first, a Set Ceasefire's burn counted),
// Last Will taking the second Rescue Cat only when it finishes, Rescue Cat + the last Last Will kept together until then,
// Rescue Cat's Beasts in Attack Position, and Gyaku-Gire Panda picked by its 500 per monster of theirs. Both seats, each rule
// with a negative or control case.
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
const lp = (p, n) => (p === 0 ? [8000, n] : [n, 8000]);
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10);
  const setCard = (name, seq, extra) => card(name, L.SZONE, p, seq, 10, extra);
  const deckOf = (names) => names.map((n, i) => card(n, L.DECK, p, i, 10));
  const otkDeck = () =>
    deckOf([
      "Milus Radiant",
      "Milus Radiant",
      "Milus Radiant",
      "Gyaku-Gire Panda",
      "Gyaku-Gire Panda",
      "Rescue Cat",
      "Giant Rat",
      "Giant Rat",
      "Sangan",
      "Exiled Force",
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
  const choice = (mine, theirs, state, pr, useful = () => false) =>
    smartContext(duel(p, mine, theirs, state), p, L, pr).comboChoice(useful);
  // 1. Rescue Cat + Last Will in hand, empty field of theirs at 7700: Normal Summon the Cat (lethal). At 8000 the line is
  //    near-lethal (300 left): played only as an ordinary line; against a monster that it does not get past, no line; with no
  //    Last Will one Cat is 2600, no line.
  {
    const cat = inHand("Rescue Cat", 0),
      will = inHand("Last Will", 1),
      pr = prompt({
        summons: [cat],
        monster_sets: [cat],
        activates: [will],
        spell_sets: [will],
      });
    let line = choice(
      { hand: [cat, will], deck: otkDeck() },
      {},
      { lp: lp(p, 7700) },
      pr,
    );
    ok(
      line?.id === "rescue-cat" && line.start.kind === "summon" && line.lethal,
      "Rescue Cat + Last Will: Normal Summon the Cat for 7700",
    );
    ok(
      line.strikers.reduce((a, b) => a + b, 0) === 7700,
      "the board is 3 Milus Radiant (1800) and Gyaku-Gire Panda (2300)",
    );
    ok(
      choice(
        { hand: [cat, will], deck: otkDeck() },
        {},
        { lp: lp(p, 8000) },
        pr,
      )?.id !== "rescue-cat",
      "8000 LP: not a lethal line",
    );
    ok(
      choice(
        { hand: [cat, will], deck: otkDeck() },
        {},
        { lp: lp(p, 8000) },
        pr,
        () => true,
      )?.id === "rescue-cat",
      "8000 LP: played as an ordinary line, 300 left",
    );
    ok(
      choice(
        { hand: [cat, will], deck: otkDeck() },
        { mzone: [mon("Gate Deeg", o, 0, 1, { attack: 2500 })] },
        { lp: lp(p, 8000) },
        pr,
        () => true,
      )?.id !== "rescue-cat",
      "not into Gate Deeg at 8000 LP",
    );
    const lone = prompt({ summons: [cat], monster_sets: [cat] });
    ok(
      choice({ hand: [cat], deck: otkDeck() }, {}, { lp: lp(p, 7700) }, lone)
        ?.id !== "rescue-cat",
      "no Last Will: one Cat is not lethal",
    );
    ok(
      choice({ hand: [cat], deck: otkDeck() }, {}, { lp: lp(p, 2600) }, lone)
        ?.id === "rescue-cat",
      "one Cat at 2600 LP: lethal",
    );
    ok(
      choice(
        { hand: [cat, will], deck: otkDeck() },
        {},
        { lp: lp(p, 7700), phase: 256 },
        pr,
      )?.id !== "rescue-cat",
      "not in Main Phase 2",
    );
    // United We Stand in hand goes on one monster: each Beast's forecast counted it (a 6200 board read as lethal, sim 2026-11-30).
    const uws = inHand("United We Stand", 2);
    ok(
      choice(
        { hand: [cat, will, uws], deck: otkDeck() },
        {},
        { lp: lp(p, 9000) },
        prompt({ summons: [cat], activates: [will, uws] }),
      )?.lethal !== true,
      "United We Stand is not counted on every Beast",
    );
  }
  // 2. Mid-line: the first Cat's Milus Radiant and Panda are out and a monster of ours went to the GY: Last Will next; then
  //    the second Cat. Their lift by the coming Milus Radiant is counted.
  {
    const will = inHand("Last Will", 0),
      milus = mon("Milus Radiant", p, 0, 1, { attack: 800 }),
      panda = mon("Gyaku-Gire Panda", p, 1, 1, { attack: 1300 });
    const deck = deckOf([
      "Milus Radiant",
      "Milus Radiant",
      "Gyaku-Gire Panda",
      "Rescue Cat",
      "Giant Rat",
    ]);
    let line = choice(
      { mzone: [milus, panda], hand: [will], deck },
      {},
      { lp: lp(p, 7700), turn: 6, fieldToGraveTurn: [6, 6] },
      prompt({ activates: [will], spell_sets: [will] }),
    );
    ok(
      line?.id === "rescue-cat" &&
        line.start.kind === "activate" &&
        line.start.code === "Last Will" &&
        line.lethal,
      "Last Will for the second Cat",
    );
    ok(
      choice(
        { mzone: [milus, panda], hand: [will], deck },
        {},
        { lp: lp(p, 7700), turn: 6, fieldToGraveTurn: [0, 0] },
        prompt({ activates: [will], spell_sets: [will] }),
      )?.id !== "rescue-cat",
      "no monster went to the GY: Last Will cannot",
    );
    const cat2 = mon("Rescue Cat", p, 2, 1, { attack: 1300 });
    line = choice(
      {
        mzone: [milus, panda, cat2],
        deck: deckOf([
          "Milus Radiant",
          "Milus Radiant",
          "Gyaku-Gire Panda",
          "Giant Rat",
        ]),
      },
      {},
      { lp: lp(p, 7700) },
      prompt({ activates: [cat2] }),
    );
    ok(
      line?.id === "rescue-cat" &&
        line.start.kind === "activate" &&
        line.start.code === "Rescue Cat" &&
        line.lethal,
      "the second Cat is used",
    );
    const full = [
      milus,
      panda,
      cat2,
      mon("Giant Rat", p, 3, 4),
      mon("Sangan", p, 4, 4),
    ];
    ok(
      choice(
        {
          mzone: full,
          deck: deckOf(["Milus Radiant", "Milus Radiant", "Gyaku-Gire Panda"]),
        },
        {},
        { lp: lp(p, 7700) },
        prompt({ activates: [cat2] }),
      )?.id !== "rescue-cat",
      "no zone besides its own",
    );
  }
  // 3. Their Set cards: Giant Trunade first when it stays lethal; no Trunade: the summon.
  {
    const cat = inHand("Rescue Cat", 0),
      will = inHand("Last Will", 1),
      trunade = inHand("Giant Trunade", 2),
      their = { szone: [card("Mirror Force", L.SZONE, o, 0, 10)] };
    let line = choice(
      { hand: [cat, will, trunade], deck: otkDeck() },
      their,
      { lp: lp(p, 7700) },
      prompt({ summons: [cat], activates: [will, trunade] }),
    );
    ok(
      line?.id === "rescue-cat" && line.start.code === "Giant Trunade",
      "Giant Trunade before the line",
    );
    line = choice(
      { hand: [cat, will], deck: otkDeck() },
      their,
      { lp: lp(p, 7700) },
      prompt({ summons: [cat], activates: [will] }),
    );
    ok(
      line?.id === "rescue-cat" && line.start.kind === "summon",
      "no Trunade: the summon",
    );
  }
  // 4. A Set Ceasefire (Set on an earlier turn) adds 500 per Effect Monster: 7700 + 2000 kills at 9000. Set this turn: not.
  {
    const cat = inHand("Rescue Cat", 0),
      will = inHand("Last Will", 1),
      pr = prompt({ summons: [cat], activates: [will] });
    ok(
      choice(
        {
          hand: [cat, will],
          szone: [setCard("Ceasefire", 0)],
          deck: otkDeck(),
        },
        {},
        { lp: lp(p, 9000) },
        pr,
      )?.lethal === true,
      "Ceasefire makes 9000 lethal",
    );
    ok(
      choice(
        {
          hand: [cat, will],
          szone: [setCard("Ceasefire", 0, { status: 0x10 })],
          deck: otkDeck(),
        },
        {},
        { lp: lp(p, 9000) },
        pr,
      )?.lethal !== true,
      "Ceasefire Set this turn: not lethal",
    );
  }
  // 5. Last Will takes Rescue Cat when its two Beasts finish them (7700 with the first Cat's Milus Radiant and Panda lifted), or
  //    leave their empty field at 1000 LP or less; not into two Gate Deeg, not in Main Phase 2, not without room.
  {
    const deck = deckOf([
        "Rescue Cat",
        "Giant Rat",
        "Milus Radiant",
        "Milus Radiant",
        "Gyaku-Gire Panda",
      ]),
      cands = deck;
    const field = [
      mon("Milus Radiant", p, 0, 1, { attack: 800 }),
      mon("Gyaku-Gire Panda", p, 1, 1, { attack: 1300 }),
    ];
    const score = (mine, theirs, state, n) =>
      smartContext(
        duel(
          p,
          { mzone: mine, deck },
          { mzone: theirs },
          {
            effect: { code: id("Last Will"), player: p },
            lp: lp(p, 7700),
            ...state,
          },
        ),
        p,
        L,
        { to_bp: true },
      ).targetScore(
        "Last Will",
        cands.find((x) => x.code === id(n)),
        { cands },
      );
    ok(
      score(field, [], {}, "Rescue Cat") > score(field, [], {}, "Giant Rat"),
      "Last Will: Rescue Cat for lethal",
    );
    ok(
      score(field, [], { lp: lp(p, 8000) }, "Rescue Cat") >
        score(field, [], { lp: lp(p, 8000) }, "Giant Rat"),
      "Last Will: Rescue Cat, 300 left on an empty field",
    );
    const decks = [0, 1].map((s) =>
      mon("Gate Deeg", o, s, 1, { attack: 2500 }),
    );
    ok(
      (score(field, decks, { lp: lp(p, 8000) }, "Rescue Cat") ?? 0) < 1000000,
      "two Gate Deeg: no pick for the Cat",
    );
    ok(
      (score(field, [], { phase: 256 }, "Rescue Cat") ?? 0) < 1000000,
      "Main Phase 2: no pick for the Cat",
    );
    const crowded = [
      ...field,
      mon("Sangan", p, 2, 4),
      mon("Giant Rat", p, 3, 4),
    ];
    ok(
      (score(crowded, [], {}, "Rescue Cat") ?? 0) < 1000000,
      "no room for its two: no pick for the Cat",
    );
  }
  // 6. Rescue Cat's Beasts go to Attack Position on our turn; a Special Summon by another card keeps the old choice.
  {
    const e = duel(
      p,
      { deck: otkDeck() },
      { mzone: [mon("Gate Deeg", o, 0, 1, { attack: 2500 })] },
      { effect: { code: id("Rescue Cat"), player: p } },
    );
    const forecast = {
      code: id("Milus Radiant"),
      controller: p,
      location: L.HAND,
    };
    ok(
      smartContext(e, p, L).position("Milus Radiant", forecast) === true,
      "Milus Radiant from Rescue Cat in Attack Position",
    );
    const other = duel(
      p,
      { deck: otkDeck() },
      { mzone: [mon("Gate Deeg", o, 0, 1, { attack: 2500 })] },
      { effect: { code: id("Last Will"), player: p } },
    );
    ok(
      smartContext(other, p, L).position("Milus Radiant", forecast) !== true,
      "control: not for another card",
    );
  }
  // 7. Rescue Cat's picks: Gyaku-Gire Panda counts 500 per monster of theirs, so against three it is picked over Milus Radiant.
  {
    const deck = deckOf([
        "Milus Radiant",
        "Gyaku-Gire Panda",
        "Gyaku-Gire Panda",
      ]),
      cands = deck,
      up = mon("Rescue Cat", p, 0);
    const score = (theirs, n) =>
      smartContext(
        duel(
          p,
          { mzone: [up], deck },
          { mzone: theirs },
          { effect: { code: id("Rescue Cat"), player: p } },
        ),
        p,
        L,
      ).targetScore(
        "Rescue Cat",
        cands.find((x) => x.code === id(n)),
        { cands },
      );
    const three = [0, 1, 2].map((s) =>
      mon("Senju of the Thousand Hands", o, s, 4),
    );
    ok(
      score(three, "Gyaku-Gire Panda") > 0 && score(three, "Milus Radiant") < 0,
      "three monsters of theirs: two Pandas",
    );
    ok(score([], "Milus Radiant") > 0, "empty field: Milus Radiant is picked");
  }
  // 8. Rescue Cat and Last Will in hand, not lethal yet (Kuriboh blocks, 7900 of 8000): the Cat is kept, not used alone
  //    on Kuriboh. Without Last Will it is (the Animal March rule); with the Milus Radiant gone from the Deck too.
  {
    const cat = inHand("Rescue Cat", 0),
      will = inHand("Last Will", 1),
      imp = mon("Kuriboh", o, 0);
    const pr = prompt({
      summons: [cat],
      monster_sets: [cat],
      activates: [will],
      spell_sets: [will],
    });
    ok(
      smartContext(
        duel(p, { hand: [cat, will], deck: otkDeck() }, { mzone: [imp] }),
        p,
        L,
        pr,
      ).summonUtility(cat) === false,
      "Cat + Last Will: kept for the OTK",
    );
    ok(
      smartContext(
        duel(p, { hand: [cat], deck: otkDeck() }, { mzone: [imp] }),
        p,
        L,
        prompt({ summons: [cat], monster_sets: [cat] }),
      ).summonUtility(cat) === true,
      "control: no Last Will, the Cat beats Kuriboh",
    );
    const thin = deckOf([
      "Gyaku-Gire Panda",
      "Gyaku-Gire Panda",
      "Rescue Cat",
      "Giant Rat",
    ]);
    ok(
      smartContext(
        duel(p, { hand: [cat, will], deck: thin }, { mzone: [imp] }),
        p,
        L,
        pr,
      ).summonUtility(cat) === true,
      "control: no Milus Radiant left, nothing to keep",
    );
  }
  // 9. Two Cats without Last Will: flip the Set one, then Normal Summon the other (game 41 of the sim: 5950 LP, Giant Soldier of
  //    Stone in Defense Position keeps its DEF under Milus Radiant). Control: in Attack Position its ATK rises with each Milus.
  {
    const down = mon("Rescue Cat", p, 1, 10),
      cat = inHand("Rescue Cat", 0),
      panda = mon("Gyaku-Gire Panda", p, 0, 1, { attack: 1300 });
    const deck = deckOf([
      "Milus Radiant",
      "Milus Radiant",
      "Milus Radiant",
      "Gyaku-Gire Panda",
      "Gyaku-Gire Panda",
      "Giant Rat",
    ]);
    const pr = prompt({
      summons: [cat],
      monster_sets: [cat],
      pos_changes: [{ controller: p, location: L.MZONE, sequence: 1 }],
    });
    const soldier = (pos) => mon("Giant Soldier of Stone", o, 0, pos);
    const line = choice(
      { mzone: [panda, down], hand: [cat], deck },
      { mzone: [soldier(4)] },
      { lp: lp(p, 5950) },
      pr,
    );
    ok(
      line?.id === "rescue-cat" && line.start.kind === "flip" && line.lethal,
      "flip the Set Cat for lethal past a Defense Position Giant Soldier of Stone",
    );
    ok(
      choice(
        { mzone: [panda, down], hand: [cat], deck },
        { mzone: [soldier(1)] },
        { lp: lp(p, 5950) },
        pr,
      )?.lethal !== true,
      "control: in Attack Position it gains 1500 too",
    );
  }
  // 10. Near lethal on an empty field also counts 6000 damage: 2 Milus Radiant and 2 Pandas (6200) at 8000; control: 1 Milus
  //     Radiant and 3 Pandas (4700) is not.
  {
    const cat = inHand("Rescue Cat", 0),
      will = inHand("Last Will", 1),
      pr = prompt({ summons: [cat], monster_sets: [cat], activates: [will] });
    const two = deckOf([
      "Milus Radiant",
      "Milus Radiant",
      "Gyaku-Gire Panda",
      "Gyaku-Gire Panda",
      "Rescue Cat",
      "Giant Rat",
    ]);
    const one = deckOf([
      "Milus Radiant",
      "Gyaku-Gire Panda",
      "Gyaku-Gire Panda",
      "Gyaku-Gire Panda",
      "Rescue Cat",
      "Giant Rat",
    ]);
    ok(
      choice(
        { hand: [cat, will], deck: two },
        {},
        { lp: lp(p, 8000) },
        pr,
        () => true,
      )?.id === "rescue-cat",
      "6200 on an empty field at 8000",
    );
    ok(
      choice(
        { hand: [cat, will], deck: one },
        {},
        { lp: lp(p, 8000) },
        pr,
        () => true,
      )?.id !== "rescue-cat",
      "control: 4700 waits",
    );
  }
  // 11. The last Last Will waits with the held Cat (a monster went to the GY, Kuriboh blocks the OTK); with two, one is used.
  {
    const cat = inHand("Rescue Cat", 0),
      will = inHand("Last Will", 1),
      will2 = inHand("Last Will", 2),
      foe = { mzone: [mon("Kuriboh", o, 0)] },
      state = { fieldToGraveTurn: [6, 6] };
    ok(
      smartContext(
        duel(p, { hand: [cat, will], deck: otkDeck() }, foe, state),
        p,
        L,
        prompt({ summons: [cat], activates: [will] }),
      ).activation(will, false) < 0,
      "Last Will kept for the Cat",
    );
    ok(
      smartContext(
        duel(p, { hand: [cat, will, will2], deck: otkDeck() }, foe, state),
        p,
        L,
        prompt({ summons: [cat], activates: [will, will2] }),
      ).activation(will, false) > 0,
      "control: with two, one is used",
    );
  }
  // 12. Sim game 06: the second Cat beside the first Cat's Milus Radiant (800) and Panda (1800) against Magician of Black Chaos
  //     at 300 LP. Two Milus Radiant lift those two by 1000 each, so they are picked over two Pandas and the Cat is used. A Set
  //     Ceasefire waits for the Cat; control: no Cat, it fires.
  {
    const cat = mon("Rescue Cat", p, 0, 4),
      milus = mon("Milus Radiant", p, 1, 1, { attack: 800 }),
      panda = mon("Gyaku-Gire Panda", p, 2, 1, { attack: 1800 });
    const deck = deckOf([
        "Milus Radiant",
        "Milus Radiant",
        "Gyaku-Gire Panda",
        "Gyaku-Gire Panda",
        "Giant Rat",
      ]),
      mbc = { mzone: [mon("Magician of Black Chaos", o, 0)] };
    const line = choice(
      { mzone: [cat, milus, panda], deck },
      mbc,
      { lp: lp(p, 300), turn: 7, fieldToGraveTurn: [7, 7] },
      prompt({ activates: [cat] }),
    );
    ok(
      line?.id === "rescue-cat" &&
        line.start.code === "Rescue Cat" &&
        line.lethal,
      "the second Cat is used for lethal",
    );
    const cease = setCard("Ceasefire", 0),
      opp = { mzone: [mon("Magician of Black Chaos", o, 0)] };
    ok(
      smartContext(
        duel(p, { mzone: [cat, milus, panda], szone: [cease], deck }, opp, {
          lp: lp(p, 5000),
        }),
        p,
        L,
        prompt({ activates: [cat, cease] }),
      ).activation(cease, false) < 0,
      "Ceasefire waits for the Cat",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [milus, panda, mon("Sangan", p, 3)], szone: [cease], deck },
          opp,
          { lp: lp(p, 5000) },
        ),
        p,
        L,
        prompt({ activates: [cease] }),
      ).activation(cease, false) > 0,
      "control: no Cat, Ceasefire fires",
    );
  }
}
// Rescue Cat OTK recheck, 2026-11-30: Rescue Cat is kept from discards while two of its Beasts are in the Deck (Graceful
// Charity threw it away in 7 of 13 uses, keeping a second Last Will); with no Beasts left it is a 300 ATK body again.
for (const p of [0, 1]) {
  const hand = ["Rescue Cat", "Last Will", "Last Will", "Giant Rat"].map(
    (n, i) => card(n, L.HAND, p, i, 10),
  );
  const beasts = [
    "Milus Radiant",
    "Milus Radiant",
    "Gyaku-Gire Panda",
    "Giant Rat",
  ].map((n, i) => card(n, L.DECK, p, i, 10));
  let t = smartContext(duel(p, { hand, deck: beasts }, {}), p, L, {});
  ok(
    t.handLoss(hand[0]) > t.handLoss(hand[1]) &&
      t.handLoss(hand[0]) > t.handLoss(hand[3]),
    "Rescue Cat is kept over a second Last Will and Giant Rat",
  );
  t = smartContext(duel(p, { hand }, {}), p, L, {});
  ok(
    t.handLoss(hand[0]) < t.handLoss(hand[1]),
    "control: no Beasts left in the Deck, Rescue Cat is the cheap discard",
  );
  // A second Last Will is cheaper than Heavy Storm while a Rescue Cat is in hand or Deck; with one copy, a Spell like any other.
  const storm = card("Heavy Storm", L.HAND, p, 4, 10);
  t = smartContext(
    duel(p, { hand: [...hand, storm], deck: beasts }, {}),
    p,
    L,
    {},
  );
  ok(
    t.handLoss(hand[1]) < t.handLoss(storm),
    "a second Last Will goes before Heavy Storm",
  );
  t = smartContext(
    duel(p, { hand: [hand[0], hand[1], storm], deck: beasts }, {}),
    p,
    L,
    {},
  );
  ok(
    t.handLoss(hand[1]) === t.handLoss(storm),
    "control: one Last Will, no discount",
  );
}
console.log(`rescue cat otk deck rules: ${checks} checks passed`);
