// Pharaoh Aknamkanon deck rules (Badaaron's Discord suggestion, 2026-11-28): The First Sarcophagus flipped as soon as it
// can be, Great Dezard into Fushioh Richie, Gold Sarcophagus picks, one copy of each Continuous Trap Set and zones kept
// for the Sarcophagus pieces, discards that keep the boss lines, and Thousand Energy.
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
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10),
    gy = (name, seq) => card(name, L.GRAVE, p, seq, 5);
  const inDeck = (names) => names.map((n, i) => card(n, L.DECK, p, i, 10)),
    set = (name, seq) => card(name, L.SZONE, p, seq, 10),
    up = (name, seq) => card(name, L.SZONE, p, seq, 1);
  const pieces = [
    "The Second Sarcophagus",
    "The Third Sarcophagus",
    "Spirit of the Pharaoh",
    "Clown Zombie",
    "Battle Ox",
  ];
  // 1. The First Sarcophagus is flipped as soon as it can be, on either turn, while its line is still alive.
  {
    const first = set("The First Sarcophagus", 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [], szone: [first], deck: inDeck(pieces) },
          { mzone: [] },
        ),
        p,
        L,
        {},
      ).activation(first, false) >= 80,
      "flips The First Sarcophagus in our Main Phase",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [], szone: [first], deck: inDeck(pieces) },
          { mzone: [] },
          { player: o },
        ),
        p,
        L,
        {},
      ).activation(first, true) >= 0,
      "and in a chain on their turn",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [],
            szone: [first],
            deck: inDeck(pieces.filter((n) => n !== "Spirit of the Pharaoh")),
            grave: [gy("Spirit of the Pharaoh", 0)],
          },
          { mzone: [] },
        ),
        p,
        L,
        {},
      ).activation(first, false) < 0,
      "not once Spirit of the Pharaoh is in the GY",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [],
            szone: [up("The First Sarcophagus", 1), first],
            deck: inDeck(pieces),
          },
          { mzone: [] },
        ),
        p,
        L,
        {},
      ).activation(first, false) < 0,
      "not a second face-up copy",
    );
  }
  // 2. Great Dezard after two battle kills: Tribute it for Fushioh Richie; Richie's flip trigger revives a Zombie.
  {
    const dezard = mon("Great Dezard", p, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [dezard], deck: inDeck(["Fushioh Richie", "Battle Ox"]) },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(dezard, false) >= 80,
      "Great Dezard becomes Fushioh Richie",
    );
    ok(
      smartContext(
        duel(p, { mzone: [dezard] }, { mzone: [] }),
        p,
        L,
        {},
      ).activation(inHand("Great Dezard", 0), false) < 0,
      "no rule fires from the hand",
    );
    // Effect description index 0 = turn face-down, 1 = the flip trigger; the core offers both through the chain prompt.
    const fx = (k) => String((BigInt(id("Fushioh Richie")) << 20n) | BigInt(k));
    const richie = mon("Fushioh Richie", p, 0, 1, { description: fx(0) }),
      revive = mon("Fushioh Richie", p, 0, 1, { description: fx(1) }),
      zombie = [gy("Clown Zombie", 0)];
    ok(
      smartContext(
        duel(p, { mzone: [richie], grave: zombie }, { mzone: [] }),
        p,
        L,
        {},
      ).activation(revive, true) >= 0,
      "Fushioh Richie flipped: revive a Zombie",
    );
    ok(
      smartContext(
        duel(p, { mzone: [richie], grave: zombie }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).activation(richie, true) < 0,
      "never turns face-down in Main Phase 1, even offered in a chain prompt",
    );
    ok(
      smartContext(
        duel(p, { mzone: [richie], grave: zombie }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).activation(richie, false) < 0,
      "never turns face-down in Main Phase 1",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [richie], grave: zombie },
          { mzone: [] },
          { phase: 256 },
        ),
        p,
        L,
        {},
      ).activation(richie, false) >= 0,
      "Main Phase 2 with a Zombie to revive: turn face-down",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [richie], grave: zombie },
          { mzone: [mon("Blue-Eyes White Dragon", o, 0)] },
          { phase: 256 },
        ),
        p,
        L,
        {},
      ).activation(richie, false) < 0,
      "not facing a 3000 ATK monster",
    );
    const spirit = mon("Spirit of the Pharaoh", p, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [spirit], grave: zombie },
          { mzone: [] },
          { player: o, phase: 512 },
        ),
        p,
        L,
        {},
      ).activation(spirit, true) >= 0,
      "Spirit of the Pharaoh revives its servants",
    );
  }
  // 3. Gold Sarcophagus: The First Sarcophagus, else Great Dezard; never a piece its line takes from the Deck.
  {
    const deck = inDeck([
        "The First Sarcophagus",
        "Great Dezard",
        "Fushioh Richie",
        "The Second Sarcophagus",
        "Clown Zombie",
      ]),
      state = { effect: { code: id("Gold Sarcophagus"), player: p } };
    let t = smartContext(
      duel(p, { mzone: [], deck }, { mzone: [] }, state),
      p,
      L,
    );
    const s = (c) => t.targetScore("Gold Sarcophagus", c, {}) ?? 0;
    ok(
      s(deck[0]) > s(deck[1]) && s(deck[1]) > s(deck[4]),
      "The First Sarcophagus, then Great Dezard",
    );
    ok(
      s(deck[2]) < s(deck[4]) && s(deck[3]) < s(deck[4]),
      "never Fushioh Richie or The Second Sarcophagus",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [inHand("The First Sarcophagus", 0)], deck },
        { mzone: [] },
        state,
      ),
      p,
      L,
    );
    ok(
      s(deck[1]) > s(deck[0]),
      "Great Dezard when a First Sarcophagus is already held",
    );
  }
  // 4. Sets: one copy of The First Sarcophagus / Human-Wave Tactics, and zones kept for the Second and Third.
  {
    const ctx = (szone, deck = inDeck(pieces)) =>
      smartContext(
        duel(p, { mzone: [], szone, deck }, { mzone: [] }),
        p,
        L,
        {},
      );
    ok(
      ctx([set("Human-Wave Tactics", 0)]).setAllowed(
        inHand("Human-Wave Tactics", 0),
      ) === false,
      "no second Human-Wave Tactics",
    );
    ok(
      ctx([up("The First Sarcophagus", 0)]).setAllowed(
        inHand("The First Sarcophagus", 0),
      ) === false,
      "no second First Sarcophagus",
    );
    ok(
      ctx([set("Order to Smash", 0)]).setAllowed(
        inHand("Human-Wave Tactics", 0),
      ) === true,
      "a first copy is Set",
    );
    ok(
      ctx([
        up("The First Sarcophagus", 0),
        set("Order to Smash", 1),
        set("Order to Charge", 2),
      ]).setAllowed(inHand("Order to Charge", 0)) === false,
      "keeps two zones for the Second and Third",
    );
    ok(
      ctx([
        up("The First Sarcophagus", 0),
        up("The Second Sarcophagus", 1),
        set("Order to Smash", 2),
      ]).setAllowed(inHand("Order to Charge", 0)) === true,
      "one zone left to keep once the Second is placed",
    );
    ok(
      ctx(
        [
          up("The First Sarcophagus", 0),
          set("Order to Smash", 1),
          set("Order to Charge", 2),
        ],
        inDeck(["Battle Ox"]),
      ).setAllowed(inHand("Order to Charge", 0)) === true,
      "no zones kept once the line is dead",
    );
  }
  // 5. Discards keep the boss pieces and pay with Level 2 Zombie Normal Monsters.
  {
    let t = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [
            inHand("Fushioh Richie", 0),
            inHand("Thousand Energy", 1),
            inHand("Clown Zombie", 2),
            inHand("The Third Sarcophagus", 3),
          ],
          deck: inDeck([
            "Great Dezard",
            "The First Sarcophagus",
            "Spirit of the Pharaoh",
          ]),
        },
        { mzone: [] },
      ),
      p,
      L,
    );
    const loss = (n) => t.handLoss(inHand(n, 0));
    ok(
      loss("Fushioh Richie") > loss("Thousand Energy") &&
        loss("The Third Sarcophagus") > loss("Thousand Energy"),
      "Fushioh Richie and the Third Sarcophagus are kept",
    );
    ok(
      loss("Clown Zombie") < loss("Thousand Energy"),
      "Clown Zombie is discarded first",
    );
    t = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [inHand("Fushioh Richie", 0), inHand("Thousand Energy", 1)],
          deck: inDeck(["Battle Ox"]),
        },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(
      t.handLoss(inHand("Fushioh Richie", 0)) <
        t.handLoss(inHand("Thousand Energy", 1)),
      "with no Great Dezard left Richie is a dead card",
    );
  }
  // 6. Thousand Energy: for lethal or a clearly winning clear, never into a face-down monster.
  {
    const te = inHand("Thousand Energy", 0),
      three = [
        mon("Pharaoh's Servant", p, 0),
        mon("Pharaonic Protector", p, 1),
        mon("Clown Zombie", p, 2),
      ];
    ok(
      smartContext(
        duel(
          p,
          { mzone: three, hand: [te] },
          { mzone: [] },
          { lp: p ? [5000, 8000] : [8000, 5000] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(te, false) >= 80,
      "lethal through an empty field",
    );
    ok(
      smartContext(duel(p, { mzone: three, hand: [te] }, { mzone: [] }), p, L, {
        to_bp: true,
      }).activation(te, false) < 0,
      "not for 6150 damage that loses three monsters",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: three, hand: [te] },
          { mzone: [mon("Battle Ox", o, 0, 8)] },
          { lp: p ? [5000, 1000] : [1000, 5000] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(te, false) < 0,
      "not into a face-down monster",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: three, hand: [te] },
          { mzone: [] },
          { lp: p ? [5000, 8000] : [8000, 5000], phase: 256 },
        ),
        p,
        L,
        {},
      ).activation(te, false) < 0,
      "never in Main Phase 2",
    );
  }
  // 7. Order to Charge and Order to Smash never Tribute a monster our own chain already targets (trace, 2026-11-28).
  {
    const protector = mon("Pharaonic Protector", p, 0),
      servant = mon("Pharaoh's Servant", p, 1),
      smash = set("Order to Smash", 0),
      smash2 = set("Order to Smash", 1),
      charge = set("Order to Charge", 2);
    const theirs = {
      mzone: [mon("Battle Ox", o, 0)],
      szone: [
        card("Reinforcements", L.SZONE, o, 0, 10),
        card("Two-Pronged Attack", L.SZONE, o, 1, 10),
      ],
    };
    const link = (name, targets) => ({
      code: id(name),
      player: p,
      link: 1,
      targets,
    });
    let e = duel(
      p,
      { mzone: [protector, servant], szone: [smash, smash2, charge] },
      theirs,
      { activeChain: [link("Order to Charge", [protector])] },
    );
    let t = smartContext(e, p, L, {});
    ok(
      t.activation(smash, true) >= 0,
      "Order to Smash still answers with the other Normal Monster",
    );
    ok(
      t.targetScore("Order to Smash", servant, {}) >
        t.targetScore("Order to Smash", protector, {}),
      "and Tributes the one Order to Charge does not",
    );
    e = duel(
      p,
      { mzone: [protector, servant], szone: [smash, smash2, charge] },
      theirs,
      { activeChain: [link("Order to Smash", [servant])] },
    );
    ok(
      smartContext(e, p, L, {}).activation(smash2, true) < 0,
      "no second Order to Smash for the 2 Spells/Traps the first destroys",
    );
    e = duel(p, { mzone: [protector], szone: [smash, charge] }, theirs, {
      activeChain: [link("Order to Smash", [protector])],
    });
    ok(
      smartContext(e, p, L, {}).activation(charge, true) < 0,
      "no Order to Charge on a Tribute Order to Smash already takes",
    );
    e = duel(p, { mzone: [protector], szone: [smash, charge] }, theirs);
    ok(
      smartContext(e, p, L, {}).activation(smash, false) >= 0,
      "control: Order to Smash with a free Normal Monster",
    );
  }
}
console.log(`PASS ${checks} Pharaoh deck rule cases for both sides`);
