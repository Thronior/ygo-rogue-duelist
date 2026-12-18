// Animal March / "Petting Zoo" deck rules (MAGIKYLE's Discord suggestion, CPU deck review 2026-11-29): Stray Lambs,
// Spirit Barrier, The Big March of Animals (Tokens count by their live Beast race), Catnipped Kitty, Scapegoat at their
// End Phase for the Sheep attack plan, Milus Radiant Summoned face-up when its 500 wins a battle, and Rescue Cat (for a
// face-up Maji-Gire Panda or a monster its Beasts beat, its own zone counted, Milus Radiant picked by its aura).
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L, M } from "./web/duel.js";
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
const at = (c) => ({
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});
const BP = { to_bp: true };
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, side, seq) => card(name, L.HAND, side, seq, 10);
  const spell = (name, seq, extra) => card(name, L.SZONE, p, seq, 1, extra),
    setCard = (name, seq, extra) => card(name, L.SZONE, p, seq, 10, extra);
  const deckOf = (names) => names.map((n, i) => card(n, L.DECK, p, i, 10));
  // 1. Stray Lambs: Main Phase 1 with nothing to Normal Summon face-up; Main Phase 2; not with a Tribute Summon in hand
  //    and a weak monster to pay, not on their turn.
  {
    const lambs = inHand("Stray Lambs", p, 0),
      raider = mon("Vorse Raider", o, 0);
    ok(
      smartContext(
        duel(p, { hand: [lambs] }, { mzone: [raider] }),
        p,
        L,
        BP,
      ).activation(lambs, false) > 0,
      "Stray Lambs with an empty hand",
    );
    ok(
      smartContext(
        duel(p, { hand: [lambs] }, { mzone: [raider] }, { phase: 256 }),
        p,
        L,
        { to_bp: false },
      ).activation(lambs, false) > 0,
      "Stray Lambs in Main Phase 2",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [mon("Nimble Momonga", p, 0, 10)],
            hand: [lambs, inHand("Big-Tusked Mammoth", p, 1)],
          },
          { mzone: [raider] },
        ),
        p,
        L,
        BP,
      ).activation(lambs, false) < 0,
      "Stray Lambs: not before a Tribute Summon",
    );
    ok(
      smartContext(
        duel(p, { hand: [lambs] }, { mzone: [raider] }, { player: o }),
        p,
        L,
      ).activation(lambs, false) < 0,
      "Stray Lambs: not on their turn",
    );
  }
  // 2. Spirit Barrier: flipped on their attack while we control a monster; not with no monster, not on our turn.
  {
    const barrier = setCard("Spirit Barrier", 0),
      raider = mon("Vorse Raider", o, 0),
      rat = mon("Giant Rat", p, 0, 10);
    const attack = (mine) =>
      duel(
        p,
        { mzone: mine, szone: [barrier] },
        { mzone: [raider] },
        {
          player: o,
          phase: 8,
          attackCard: at(raider),
          attackTarget: mine.length ? at(mine[0]) : null,
        },
      );
    ok(
      smartContext(attack([rat]), p, L).activation(barrier, true) > 0,
      "Spirit Barrier on their attack",
    );
    ok(
      smartContext(attack([]), p, L).activation(barrier, true) < 0,
      "Spirit Barrier: not with no monster of ours",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [rat], szone: [barrier] },
          { mzone: [raider] },
          { phase: 8 },
        ),
        p,
        L,
      ).activation(barrier, true) < 0,
      "Spirit Barrier: not on our turn",
    );
  }
  // 3. The Big March of Animals: three face-up Beasts give 600, so Giant Rat (1400) beats Vorse Raider (1900); one does
  //    not. Sheep Tokens count by their live race (catalogue race "Token"). In battle like Reinforcements.
  {
    const march = inHand("The Big March of Animals", p, 0),
      raider = mon("Vorse Raider", o, 0),
      rat = mon("Giant Rat", p, 0);
    const sheep = (s) => mon("Sheep Token", p, s, 1, { race: 16384 });
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [
              rat,
              mon("Nimble Momonga", p, 1),
              mon("Bubonic Vermin", p, 2),
            ],
            hand: [march],
          },
          { mzone: [raider] },
        ),
        p,
        L,
        BP,
      ).activation(march, false) > 0,
      "Big March: three Beasts, Giant Rat then beats Vorse Raider",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [rat, sheep(1), sheep(2)], hand: [march] },
          { mzone: [raider] },
        ),
        p,
        L,
        BP,
      ).activation(march, false) > 0,
      "Big March: Sheep Tokens count as Beasts",
    );
    ok(
      smartContext(
        duel(p, { mzone: [rat], hand: [march] }, { mzone: [raider] }),
        p,
        L,
        BP,
      ).activation(march, false) < 0,
      "Big March: one Beast is not enough",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [
              rat,
              mon("Nimble Momonga", p, 1),
              mon("Bubonic Vermin", p, 2),
            ],
            hand: [march],
          },
          { mzone: [mon("Kuriboh", o, 0)] },
        ),
        p,
        L,
        BP,
      ).activation(march, false) < 0,
      "Big March: not when every attacker already wins",
    );
    // Animal March recheck, 2026-11-30: a second Poison Fangs stacks (each copy burns 500 per Beast hit); it was refused as a
    // duplicate Continuous Spell 173 times in 30 duels. Control: no Beast of ours or in hand, no Poison Fangs.
    {
      const fangs = inHand("Poison Fangs", p, 0),
        up = spell("Poison Fangs", 0);
      ok(
        smartContext(
          duel(
            p,
            { mzone: [rat], szone: [up], hand: [fangs] },
            { mzone: [raider] },
          ),
          p,
          L,
          BP,
        ).activation(fangs, false) > 0,
        "a second Poison Fangs beside a face-up one",
      );
      ok(
        smartContext(
          duel(
            p,
            { mzone: [mon("Vorse Raider", p, 0)], szone: [up], hand: [fangs] },
            { mzone: [raider] },
          ),
          p,
          L,
          BP,
        ).activation(fangs, false) < 0,
        "control: no Beast, no Poison Fangs",
      );
    }
    const three = [
      rat,
      mon("Nimble Momonga", p, 1),
      mon("Bubonic Vermin", p, 2),
    ];
    ok(
      smartContext(
        duel(
          p,
          { mzone: three, hand: [march] },
          { mzone: [raider] },
          { phase: 8, attackCard: at(rat), attackTarget: at(raider) },
        ),
        p,
        L,
      ).activation(march, true) === 95,
      "Big March in battle: Giant Rat then wins",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [rat], hand: [march] },
          { mzone: [raider] },
          { phase: 8, attackCard: at(rat), attackTarget: at(raider) },
        ),
        p,
        L,
      ).activation(march, true) < 0,
      "Big March in battle: not when it still loses",
    );
    // Boosted, a face-up Defense Position Sheep may still switch and attack: it counts.
    const def = mon("Sheep Token", p, 1, 4, { race: 16384, attack: 1500 });
    const swing = (s) =>
      smartContext(
        duel(
          p,
          { mzone: [def, sheep(2), sheep(3)], hand: [march] },
          { mzone: [mon("Rogue Doll", o, 0)] },
        ),
        p,
        L,
        s,
      ).activation(march, false);
    ok(
      swing({ to_bp: true, pos_changes: [at(def)] }) > 0,
      "Big March: a Defense Position Sheep that can switch counts",
    );
    ok(
      swing({ to_bp: true, pos_changes: [] }) < 0,
      "Big March: not when it cannot switch",
    );
  }
  // 4. Catnipped Kitty: their face-up Defense Position wall our attacker cannot beat; not their Attack Position monster.
  {
    const kitty = mon("Catnipped Kitty", p, 1),
      rat = mon("Giant Rat", p, 0),
      wall = mon("Spirit of the Harp", o, 0, 4);
    const c = smartContext(
      duel(
        p,
        { mzone: [rat, kitty] },
        { mzone: [wall, mon("Feral Imp", o, 1)] },
        { effect: { code: id("Catnipped Kitty"), player: p } },
      ),
      p,
      L,
      BP,
    );
    ok(
      c.activation(kitty, false) > 0,
      "Catnipped Kitty on Spirit of the Harp in Defense Position",
    );
    ok(
      c.targetScore("Catnipped Kitty", wall, {}) >
        c.targetScore("Catnipped Kitty", mon("Feral Imp", o, 1), {}),
      "Catnipped Kitty targets the wall",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [rat, kitty] },
          { mzone: [mon("Spirit of the Harp", o, 0)] },
        ),
        p,
        L,
        BP,
      ).activation(kitty, false) < 0,
      "Catnipped Kitty: not on an Attack Position monster",
    );
  }
  // 5. Scapegoat at their End Phase with Gaia Power up; not without a payoff or danger.
  {
    const goat = setCard("Scapegoat", 0),
      field = spell("Gaia Power", 5);
    ok(
      smartContext(
        duel(
          p,
          { szone: [goat, field] },
          { mzone: [mon("Feral Imp", o, 0)] },
          { player: o, phase: 512 },
        ),
        p,
        L,
      ).activation(goat, true) > 0,
      "Scapegoat at their End Phase for the Sheep attack",
    );
    ok(
      smartContext(
        duel(
          p,
          { szone: [goat] },
          { mzone: [mon("Kuriboh", o, 0)] },
          { player: o, phase: 512 },
        ),
        p,
        L,
      ).activation(goat, true) < 0,
      "Scapegoat: not without a payoff",
    );
  }
  // 6. Milus Radiant: Summoned when the 500 lets Giant Rat (1400) beat Rogue Doll (1600, LIGHT); Set against Battle Ox
  //    (EARTH, it gains 500 too).
  {
    const milus = inHand("Milus Radiant", p, 0),
      rat = mon("Giant Rat", p, 0);
    const c = smartContext(
      duel(
        p,
        { mzone: [rat], hand: [milus] },
        { mzone: [mon("Rogue Doll", o, 0)] },
      ),
      p,
      L,
      BP,
    );
    ok(
      c.preferSet(milus) === false && c.summonScore(milus) > 0,
      "Milus Radiant Summoned: Giant Rat then beats Rogue Doll",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [rat], hand: [milus] },
          { mzone: [mon("Battle Ox", o, 0)] },
        ),
        p,
        L,
        BP,
      ).summonScore(milus) <= 0,
      "Milus Radiant: not when their EARTH monster gains it too",
    );
  }
  // 7. Rescue Cat: a face-up Maji-Gire Panda grows as its two Beasts die; with 3 Sheep Tokens its own zone makes room;
  //    Milus Radiant is picked over Nimble Momonga by its aura.
  {
    const deck = deckOf([
      "Nimble Momonga",
      "D.D. Crazy Beast",
      "Milus Radiant",
      "Bubonic Vermin",
    ]);
    const cat = inHand("Rescue Cat", p, 0),
      panda = mon("Maji-Gire Panda", p, 0),
      raider = mon("Vorse Raider", o, 0);
    ok(
      smartContext(
        duel(p, { mzone: [panda], hand: [cat], deck }, { mzone: [raider] }),
        p,
        L,
        BP,
      ).summonScore(cat) > 0,
      "Rescue Cat Summoned beside a face-up Panda",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Maji-Gire Panda", p, 0, 10)], hand: [cat], deck },
          { mzone: [raider] },
        ),
        p,
        L,
        BP,
      ).summonScore(cat) < 0,
      "Rescue Cat: not for a face-down Panda against Vorse Raider",
    );
    ok(
      smartContext(
        duel(p, { hand: [cat], deck }, { mzone: [mon("Feral Imp", o, 0)] }),
        p,
        L,
        BP,
      ).summonScore(cat) > 0,
      "Rescue Cat: D.D. Crazy Beast beats Feral Imp",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [cat, inHand("Skull Dog Marron", p, 1)], deck },
          { mzone: [mon("Feral Imp", o, 0)] },
        ),
        p,
        L,
        BP,
      ).summonScore(cat) < 0,
      "Rescue Cat: not when Skull Dog Marron beats it and stays",
    );
    const up = mon("Rescue Cat", p, 3),
      sheep = (s) => mon("Sheep Token", p, s, 4, { race: 16384 });
    ok(
      smartContext(
        duel(
          p,
          { mzone: [sheep(0), sheep(1), sheep(2), up], deck },
          { mzone: [mon("Feral Imp", o, 0)] },
        ),
        p,
        L,
        BP,
      ).activation(up, false) > 0,
      "Rescue Cat: its own zone counts with 3 Sheep Tokens",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [sheep(0), sheep(1), sheep(2), up, sheep(4)], deck },
          { mzone: [mon("Feral Imp", o, 0)] },
        ),
        p,
        L,
        BP,
      ).activation(up, false) < 0,
      "Rescue Cat: no room with 4 Tokens",
    );
    const cands = deck,
      c = smartContext(
        duel(
          p,
          { mzone: [mon("Giant Rat", p, 0), up], deck },
          { mzone: [mon("Feral Imp", o, 0)] },
          { effect: { code: id("Rescue Cat"), player: p } },
        ),
        p,
        L,
        BP,
      );
    const score = (n) =>
      c.targetScore(
        "Rescue Cat",
        cands.find((x) => x.code === id(n)),
        { cands },
      );
    ok(
      score("Milus Radiant") > 0 &&
        score("D.D. Crazy Beast") > 0 &&
        score("Nimble Momonga") < 0,
      "Rescue Cat picks D.D. Crazy Beast and Milus Radiant",
    );
  }
  // 8. Rescue Cat's Beasts are destroyed at the End Phase: no Beast Fangs on one (it went with it); a lasting Beast gets it.
  {
    const fangs = inHand("Beast Fangs", p, 0),
      beast = mon("D.D. Crazy Beast", p, 0),
      foe = { mzone: [mon("Feral Imp", o, 0)] };
    const e = duel(p, { mzone: [beast], hand: [fangs] }, foe);
    e.rescueCatMonsters = new Map([[e.fieldKnowledge.key(beast), beast.code]]);
    ok(
      e.returnsAtEnd(beast) &&
        smartContext(e, p, L, BP).activation(fangs, false) < 0,
      "Beast Fangs: not on a Rescue Cat Beast",
    );
    ok(
      smartContext(
        duel(p, { mzone: [beast], hand: [fangs] }, foe),
        p,
        L,
        BP,
      ).activation(fangs, false) > 0,
      "Beast Fangs on a lasting Beast",
    );
    // The tracking itself: a Special Summon while Rescue Cat's effect resolves is remembered.
    const t = duel(p, {}, {});
    t.rebornMonsters = new Map();
    t.activeChain = [{ link: 1, code: id("Rescue Cat"), player: p }];
    t.trackReborn({ type: M.CHAIN_SOLVING, chain_size: 1 });
    t.trackReborn({
      type: M.SPSUMMONING,
      code: beast.code,
      controller: p,
      location: L.MZONE,
      sequence: 0,
    });
    ok(t.returnsAtEnd(beast), "Rescue Cat Beasts are tracked");
  }
}
console.log(`animal march deck rules: ${checks} checks passed`);
