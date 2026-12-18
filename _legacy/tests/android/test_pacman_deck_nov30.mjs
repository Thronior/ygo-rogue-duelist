// Pacman flip-loop deck by Araw, Discord 2026-11-30 (CPU deck review): Des Lacooda, Golem Sentry, Medusa Worm, Swarm of
// Scarabs and Swarm of Locusts are Flip Summoned to attack an empty board and turn face-down in Main Phase 2; no second
// copy of a lock card or Threatening Roar is Set; Threatening Roar is judged on the attacks still to come. Both seats,
// each rule with a negative case and a control.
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
const at = (c, seq) => ({
  controller: c.controller,
  location: c.location,
  sequence: seq ?? c.sequence,
});
const LOOPERS = [
  "Des Lacooda",
  "Golem Sentry",
  "Medusa Worm",
  "Swarm of Scarabs",
  "Swarm of Locusts",
];
// The turn-face-down Ignition effect is aux.Stringid(id,0); the Flip Summon trigger is aux.Stringid(id,1).
const turnSet = (n) => id(n) * 1048576,
  flipTrigger = (n) => id(n) * 1048576 + 1;
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10),
    setCard = (name, seq) => card(name, L.SZONE, p, seq, 10),
    upCard = (name, seq) => card(name, L.SZONE, p, seq, 1);
  // 1. A face-up flip-loop monster attacks first and turns face-down in Main Phase 2.
  for (const n of LOOPERS) {
    const m = mon(n, p, 0, 1, { description: turnSet(n) }),
      ctx = (state, prompt, theirs = []) =>
        smartContext(
          duel(p, { mzone: [m] }, { mzone: theirs }, state),
          p,
          L,
          prompt,
        );
    ok(
      ctx({ phase: 4 }, { to_bp: true }).activation(m, false) < 0,
      `${n}: waits in Main Phase 1 while a Battle Phase is to come`,
    );
    ok(
      ctx({ phase: 4 }, { to_bp: true }, [
        mon("Battle Ox", o, 0, 1, { attack: 2500 }),
      ]).activation(m, false) < 0,
      `${n}: waits in Main Phase 1 beside a stronger monster too (a later flip may clear it)`,
    );
    ok(
      ctx({ phase: 256 }, { to_bp: false }).activation(m, false) >= 80,
      `${n}: turns face-down in Main Phase 2 on an empty board`,
    );
    ok(
      ctx({ phase: 256 }, { to_bp: false }, [
        mon("Battle Ox", o, 0, 1, { attack: 2500 }),
      ]).activation(m, false) >= 80,
      `${n}: turns face-down in Main Phase 2 beside their monster`,
    );
    ok(
      ctx({ phase: 4 }, { to_bp: false }).activation(m, false) >= 80,
      `${n}: with no Battle Phase (opening turn), face-down at once`,
    );
    ok(
      ctx({ phase: 4, player: o }, null).activation(m, true) < 0,
      `${n}: never on their turn`,
    );
    ok(
      ctx({ phase: 4 }, null).activation(m, true) < 0,
      `${n}: not in the summon's chain window`,
    );
    const down = mon(n, p, 0, 10, { description: turnSet(n) });
    ok(
      smartContext(
        duel(p, { mzone: [down] }, { mzone: [] }, { phase: 256 }),
        p,
        L,
        { to_bp: false },
      ).activation(down, false) < 0,
      `${n}: not while already face-down`,
    );
  }
  // The Flip Summon triggers keep their own rules (Medusa Worm's destroy is beneficial, 85).
  {
    const m = mon("Medusa Worm", p, 0, 1, {
      description: flipTrigger("Medusa Worm"),
    });
    ok(
      smartContext(
        duel(p, { mzone: [m] }, { mzone: [mon("Battle Ox", o, 0)] }),
        p,
        L,
      ).activation(m, true) >= 80,
      "control: Medusa Worm's destroy trigger still chains",
    );
  }
  // The 3-activations-per-turn cap (user, 2026-11-23) does not stop a third copy's re-Set: each copy may only do it once.
  {
    const m = mon("Golem Sentry", p, 0, 1, {
      description: turnSet("Golem Sentry"),
    });
    const capped = (card, chain, phase = 256) => {
      const e = duel(
        p,
        { mzone: [card] },
        { mzone: [mon("Battle Ox", o, 0)] },
        { phase },
      );
      e.activationCounts = new Map([[`6:${p}:${card.code}`, 4]]);
      return smartContext(e, p, L, { to_bp: false }).activation(card, chain);
    };
    ok(
      capped(m, false) >= 80,
      "Golem Sentry re-Sets in Main Phase 2 after 4 Golem Sentry activations this turn",
    );
    const t = mon("Medusa Worm", p, 0, 1, {
      description: flipTrigger("Medusa Worm"),
    });
    ok(
      capped(t, true, 4) < 0,
      "control: the cap still stops a 5th Medusa Worm trigger",
    );
  }
  // Control: Guardian Sphinx (not in this deck) keeps its old rule: no face-down in Main Phase 2 on an empty board.
  {
    const s = mon("Guardian Sphinx", p, 0, 1, {
      description: turnSet("Guardian Sphinx"),
    });
    ok(
      smartContext(
        duel(p, { mzone: [s] }, { mzone: [] }, { phase: 256 }),
        p,
        L,
        { to_bp: false },
      ).activation(s, false) < 0,
      "control: Guardian Sphinx is unchanged",
    );
  }
  // 2. A Set flip-loop monster facing an empty monster zone is Flip Summoned to attack, even with no target.
  {
    const f = (
      n,
      mine = {},
      theirs = {},
      state = {},
      prompt = { to_bp: true },
    ) => {
      const s = mon(n, p, 0, 10);
      return smartContext(
        duel(p, { mzone: [s], ...mine }, { mzone: [], ...theirs }, state),
        p,
        L,
        prompt,
      ).flipUseful(n, s);
    };
    for (const n of LOOPERS)
      ok(f(n) === true, `${n}: flipped to attack an empty board`);
    ok(
      f("Swarm of Locusts", {}, { szone: [] }) === true,
      "Swarm of Locusts with no Spell/Trap to destroy still flips to attack",
    );
    ok(
      f("Golem Sentry", {}, {}, {}, { to_bp: false }) !== true,
      "not when no Battle Phase is to come",
    );
    ok(
      f("Golem Sentry", {}, {}, { turn: 1 }) !== true,
      "not on the opening turn",
    );
    ok(
      f("Golem Sentry", { szone: [upCard("Gravity Bind", 0)] }) !== true,
      "Level 4 Golem Sentry stays Set under our own Gravity Bind (it could not attack)",
    );
    ok(
      f("Swarm of Scarabs", { szone: [upCard("Gravity Bind", 0)] }) === true,
      "control: Level 3 Swarm of Scarabs still flips under it",
    );
    ok(
      f(
        "Golem Sentry",
        {},
        { szone: [{ ...card("Nightmare's Steelcage", L.SZONE, o, 0, 1) }] },
      ) !== true,
      "not under their Nightmare's Steelcage",
    );
    ok(
      f("Des Lacooda", {
        deck: Array.from({ length: 4 }, (_, i) =>
          card("Battle Ox", L.DECK, p, i, 10),
        ),
      }) !== true,
      "not Des Lacooda with 4 cards left in the Deck (forced draw)",
    );
    ok(
      f("Golem Sentry", {}, {}, { player: o }) !== true,
      "never on their turn",
    );
    // Control: Guardian Sphinx (not in this deck) is still only flipped with a target.
    ok(
      f("Guardian Sphinx") !== true,
      "control: Guardian Sphinx is unchanged on an empty board",
    );
    // Control: a target still makes the flip useful, as before.
    const g = mon("Golem Sentry", p, 0, 10);
    ok(
      smartContext(
        duel(p, { mzone: [g] }, { mzone: [mon("Battle Ox", o, 0)] }),
        p,
        L,
        { to_bp: true },
      ).flipUseful("Golem Sentry", g) === true,
      "control: Golem Sentry still flips to bounce their monster",
    );
    // Under King Dragun their Dragons cannot be targeted: no flip for a trigger with nothing to target.
    const dragons = [mon("King Dragun", o, 0), mon("Masked Dragon", o, 1)];
    for (const n of ["Golem Sentry", "Medusa Worm", "Swarm of Scarabs"]) {
      const s = mon(n, p, 0, 10);
      ok(
        smartContext(duel(p, { mzone: [s] }, { mzone: dragons }), p, L, {
          to_bp: true,
        }).flipUseful(n, s) !== true,
        `${n}: not flipped when King Dragun shields every monster of theirs`,
      );
      ok(
        smartContext(
          duel(
            p,
            { mzone: [s] },
            { mzone: [...dragons, mon("Battle Ox", o, 2)] },
          ),
          p,
          L,
          { to_bp: true },
        ).flipUseful(n, s) === true,
        `${n}: control: flipped for their Battle Ox beside them`,
      );
    }
  }
  // 3. No second copy of a lock card or Threatening Roar is Set; other Traps' copies are Set after the other cards.
  {
    const t = (szone) => smartContext(duel(p, { szone }, { mzone: [] }), p, L);
    for (const n of [
      "Level Limit - Area B",
      "Gravity Bind",
      "Wall of Revealing Light",
      "Threatening Roar",
    ]) {
      ok(
        t([setCard(n, 0)]).setAllowed(inHand(n, 0)) === false,
        `${n}: no second Set copy beside a Set one`,
      );
      if (n !== "Threatening Roar")
        ok(
          t([upCard(n, 0)]).setAllowed(inHand(n, 0)) === false,
          `${n}: no Set copy beside an active one`,
        );
      ok(
        t([setCard("Solemn Judgment", 0)]).setAllowed(inHand(n, 0)) === true,
        `${n}: control: Set when no copy is on the field`,
      );
    }
    for (const n of [
      "Solemn Judgment",
      "Compulsory Evacuation Device",
      "Book of Moon",
    ]) {
      ok(
        t([setCard(n, 0)]).setAllowed(inHand(n, 0)) === true,
        `${n}: a second copy may still be Set (it answers a different card)`,
      );
      ok(
        t([setCard(n, 0)]).setScore(inHand(n, 0)) <
          t([setCard(n, 0)]).setScore(inHand("Gravity Bind", 1)),
        `${n}: Set after a card not on the field yet`,
      );
      ok(
        t([setCard("Gravity Bind", 0)]).setScore(inHand(n, 0)) === 0,
        `${n}: control: no penalty with no copy Set`,
      );
    }
    ok(
      t([setCard("Magic Cylinder", 0)]).setAllowed(
        inHand("Magic Cylinder", 0),
      ) === true,
      "control: other Traps are unchanged",
    );
  }
  // 4. Threatening Roar stops attack declarations only.
  {
    const roar = setCard("Threatening Roar", 0),
      waboku = setCard("Waboku", 1),
      wall = mon("Swarm of Scarabs", p, 0, 10);
    const a1 = mon("Battle Ox", o, 0, 1, { attack: 1700 }),
      a2 = mon("Vorse Raider", o, 1, 1, { attack: 1900 });
    const ctx = (theirs, state) =>
      smartContext(
        duel(
          p,
          { mzone: [wall], szone: [roar, waboku] },
          { mzone: theirs },
          { player: o, phase: 8, ...state },
        ),
        p,
        L,
      );
    ok(
      ctx([a1], {}).activation(roar, true) >= 90,
      "start of their Battle Phase: Roar stops the attack to come",
    );
    ok(
      ctx([a1], { attackCard: at(a1), attackTarget: at(wall) }).activation(
        roar,
        true,
      ) < 0,
      "not chained to their only, already declared attack (it still goes through)",
    );
    ok(
      ctx([a1, a2], { attackCard: at(a1), attackTarget: at(wall) }).activation(
        roar,
        true,
      ) >= 90,
      "chained to the first attack when another attacker is still to come",
    );
    ok(
      ctx([a1, { ...a2, attack_count: 1 }], {
        attackCard: at(a1),
        attackTarget: at(wall),
      }).activation(roar, true) < 0,
      "not when the other one already attacked",
    );
    ok(
      ctx([a1], { attackCard: at(a1), attackTarget: at(wall) }).activation(
        waboku,
        true,
      ) >= 90,
      "control: Waboku still stops the declared attack",
    );
    ok(
      ctx([a1], { phase: 256 }).activation(roar, true) < 0,
      "not in their Main Phase 2",
    );
    ok(
      ctx([mon("Battle Ox", o, 0, 4)], {}).activation(roar, true) < 0,
      "not with no attacker of theirs",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [wall], szone: [roar] },
          { mzone: [a1] },
          { player: p, phase: 8 },
        ),
        p,
        L,
      ).activation(roar, true) < 0,
      "never on our turn",
    );
  }
  // 5. Solemn Judgment does not pay half the LP to negate a card that only targets the Solemn itself.
  {
    const solemn = setCard("Solemn Judgment", 0),
      ced = setCard("Compulsory Evacuation Device", 1);
    const mst = (targets) => ({
      player: o,
      phase: 1,
      chainDepth: 1,
      effect: { code: id("Mystical Space Typhoon"), player: o },
      activeChain: [
        { player: o, code: id("Mystical Space Typhoon"), link: 1, targets },
      ],
    });
    const t = (state) =>
      smartContext(
        duel(p, { szone: [solemn, ced] }, { mzone: [] }, state),
        p,
        L,
      );
    ok(
      t(mst([at(solemn)])).activation(solemn, true) < 0,
      "not against Mystical Space Typhoon on this Solemn Judgment",
    );
    ok(
      t(mst([at(ced)])).activation(solemn, true) >= 100,
      "control: it still saves our Compulsory Evacuation Device",
    );
    ok(
      t(mst([])).activation(solemn, true) >= 100,
      "control: and still negates an untargeted Spell",
    );
  }
}
console.log(`PASS ${checks} Pacman deck rule cases for both sides`);
