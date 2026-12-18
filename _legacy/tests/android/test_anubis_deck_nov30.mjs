// Anubis deck rules (Araw's Pyramid of Light / Skill Drain deck, Discord 2026-11-30): Pyramid of Light is activated from the
// Spell & Trap Zone, A Cat of Ill Omen stacks Pyramid or Skill Drain, Skill Drain frees summoned Sphinxes and Goblin Attack
// Force before battle, Theinen skips its negated ATK boost, Sphinxes are summoned and kept as discards, Pyramid's value
// carries its Sphinxes, and Solemn Judgment keeps the deck's LP. Each rule: both seats, a negative and a control case.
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
const SPSUMMON_TURN = 0x40000000;
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10);
  const setCard = (name, seq, side = p) => card(name, L.SZONE, side, seq, 10),
    upCard = (name, seq, side = p) => card(name, L.SZONE, side, seq, 1);
  // 1. Pyramid of Light: Set, it is flipped in our Main Phase while a Sphinx in hand can come out (it was never activated).
  {
    const pyramid = setCard("Pyramid of Light", 0);
    ok(
      smartContext(
        duel(
          p,
          { szone: [pyramid], hand: [inHand("Andro Sphinx", 0)] },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(pyramid, false) >= 80,
      "Set Pyramid of Light flips with Andro Sphinx in hand",
    );
    ok(
      smartContext(
        duel(
          p,
          { szone: [pyramid], hand: [inHand("Sphinx Teleia", 0)] },
          { mzone: [] },
        ),
        p,
        L,
      ).activation(pyramid, true) >= 80,
      "chained in our Main Phase with Sphinx Teleia in hand",
    );
    ok(
      smartContext(
        duel(
          p,
          { szone: [pyramid], hand: [inHand("Battle Ox", 0)] },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(pyramid, false) < 0,
      "not without a Sphinx in hand",
    );
    ok(
      smartContext(
        duel(
          p,
          { szone: [pyramid], hand: [inHand("Andro Sphinx", 0)] },
          { mzone: [] },
          { player: o },
        ),
        p,
        L,
      ).activation(pyramid, true) < 0,
      "not on their turn",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            szone: [pyramid, upCard("Pyramid of Light", 1)],
            hand: [inHand("Andro Sphinx", 0)],
          },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(pyramid, false) < 0,
      "not a second copy beside a face-up one",
    );
  }
  // 2. A Cat of Ill Omen stacks Pyramid of Light, or Skill Drain once Pyramid is held; other decks keep the old order.
  {
    const deck = [
        "Pyramid of Light",
        "Skill Drain",
        "Mirror Force",
        "Andro Sphinx",
      ].map((n, i) => card(n, L.DECK, p, i, 10)),
      [pyr, drain, mirror] = deck,
      state = { effect: { code: id("A Cat of Ill Omen"), player: p } };
    let t = smartContext(duel(p, { deck }, { mzone: [] }, state), p, L);
    ok(
      t.targetScore("A Cat of Ill Omen", pyr, {}) >
        t.targetScore("A Cat of Ill Omen", drain, {}) &&
        t.targetScore("A Cat of Ill Omen", pyr, {}) >
          t.targetScore("A Cat of Ill Omen", mirror, {}),
      "Cat stacks Pyramid of Light",
    );
    t = smartContext(
      duel(
        p,
        { deck, hand: [inHand("Pyramid of Light", 0)] },
        { mzone: [] },
        state,
      ),
      p,
      L,
    );
    ok(
      t.targetScore("A Cat of Ill Omen", drain, {}) >
        t.targetScore("A Cat of Ill Omen", pyr, {}) &&
        t.targetScore("A Cat of Ill Omen", drain, {}) >
          t.targetScore("A Cat of Ill Omen", mirror, {}),
      "Pyramid in hand: Skill Drain",
    );
    const plain = ["Pyramid of Light", "Mirror Force"].map((n, i) =>
      card(n, L.DECK, p, i, 10),
    );
    t = smartContext(duel(p, { deck: plain }, { mzone: [] }, state), p, L);
    ok(
      t.targetScore("A Cat of Ill Omen", plain[0], {}) ===
        t.targetScore("A Cat of Ill Omen", plain[1], {}),
      "no Sphinx anywhere: Pyramid gets no priority",
    );
  }
  // 3. Skill Drain before battle: a Sphinx summoned this turn can attack, an attacking Goblin Attack Force stays in Attack.
  {
    const drain = setCard("Skill Drain", 0),
      andro = mon("Andro Sphinx", p, 0, 1, { status: SPSUMMON_TURN }),
      weak = mon("Battle Ox", o, 0);
    ok(
      smartContext(
        duel(p, { mzone: [andro], szone: [drain] }, { mzone: [weak] }),
        p,
        L,
        { to_bp: true },
      ).activation(drain, false) >= 80,
      "Skill Drain lets a just-summoned Andro Sphinx attack",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Andro Sphinx", p, 0)], szone: [drain] },
          { mzone: [weak] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(drain, false) < 0,
      "not for an Andro Sphinx that can already attack",
    );
    ok(
      smartContext(
        duel(p, { mzone: [andro], szone: [drain] }, { mzone: [weak] }),
        p,
        L,
        { to_bp: false },
      ).activation(drain, false) < 0,
      "not without a Battle Phase",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [andro], szone: [drain] },
          { mzone: [mon("Blue-Eyes White Dragon", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(drain, false) < 0,
      "not into a stronger monster",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Goblin Attack Force", p, 0)], szone: [drain] },
          { mzone: [weak] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(drain, false) >= 80,
      "keeps Goblin Attack Force attacking",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Goblin Attack Force", p, 0, 4)], szone: [drain] },
          { mzone: [weak] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(drain, false) < 0,
      "not for a Goblin already in Defense",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Goblin Attack Force", p, 0)], szone: [drain] },
          { mzone: [weak] },
          { lp: [8000, 8000].map((v, i) => (i === p ? 2000 : v)) },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(drain, false) < 0,
      "not at 2000 LP",
    );
  }
  // 4. Theinen the Great Sphinx: its summon is taken, its +3000 ATK is not paid under a face-up Skill Drain.
  {
    const fromDeck = card("Theinen the Great Sphinx", L.DECK, p, 0, 10),
      onField = mon("Theinen the Great Sphinx", p, 0);
    ok(
      smartContext(
        duel(p, { mzone: [], deck: [fromDeck] }, { mzone: [] }, { player: o }),
        p,
        L,
      ).activation(fromDeck, true) >= 80,
      "Theinen comes from the Deck",
    );
    ok(
      smartContext(
        duel(p, { mzone: [onField] }, { mzone: [] }),
        p,
        L,
      ).activation(onField, true) >= 80,
      "+3000 ATK paid without Skill Drain",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [onField], szone: [upCard("Skill Drain", 0)] },
          { mzone: [] },
        ),
        p,
        L,
      ).activation(onField, true) < 0,
      "not under our Skill Drain",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [onField] },
          { mzone: [], szone: [upCard("Skill Drain", 0, o)] },
        ),
        p,
        L,
      ).activation(onField, true) < 0,
      "not under their Skill Drain",
    );
  }
  // 5. A face-up Pyramid of Light carries its Sphinxes: Heavy Storm and removal judge it as the monsters it would take.
  {
    const theirs = upCard("Pyramid of Light", 0, o),
      other = upCard("Skill Drain", 1, o),
      state = {
        effect: { code: id("Mystical Space Typhoon"), player: p },
        selectionHint: 502,
      };
    let t = smartContext(
      duel(
        p,
        { mzone: [] },
        { mzone: [mon("Sphinx Teleia", o, 0)], szone: [theirs, other] },
        state,
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Mystical Space Typhoon", theirs, {}) >
        t.targetScore("Mystical Space Typhoon", other, {}) + 2000,
      "Mystical Space Typhoon takes their Pyramid with its Sphinx Teleia",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [] },
        { mzone: [mon("Battle Ox", o, 0)], szone: [theirs, other] },
        state,
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Mystical Space Typhoon", theirs, {}) <
        t.targetScore("Mystical Space Typhoon", other, {}) + 2000,
      "a Pyramid without Sphinxes is no such prize",
    );
  }
  // 6. Andro Sphinx and Sphinx Teleia come out with a face-up Pyramid, and are kept over Theinen as discards.
  {
    const andro = inHand("Andro Sphinx", 0),
      theinen = inHand("Theinen the Great Sphinx", 1),
      pyramid = upCard("Pyramid of Light", 0);
    ok(
      smartContext(
        duel(p, { hand: [andro], szone: [pyramid] }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).summonUtility(andro) === true,
      "Andro Sphinx summoned beside a face-up Pyramid",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [andro], szone: [pyramid] },
          { mzone: [] },
          { lp: [1000, 1000] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(andro) !== true,
      "not at 1000 LP",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [andro], szone: [setCard("Pyramid of Light", 0)] },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(andro) !== true,
      "not beside a Set Pyramid",
    );
    let t = smartContext(
      duel(
        p,
        { hand: [andro, theinen], szone: [setCard("Pyramid of Light", 0)] },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(
      t.handLoss(andro) > t.handLoss(theinen),
      "Theinen is discarded before Andro Sphinx",
    );
    ok(
      t.handLoss(andro) > t.handLoss(inHand("Mirror Force", 2)),
      "Andro Sphinx kept over a Trap while Pyramid can come",
    );
    t = smartContext(
      duel(
        p,
        { hand: [andro, theinen], deck: [card("Battle Ox", L.DECK, p, 0, 10)] },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(t.handLoss(andro) < 1000, "no Pyramid left: a stranded Level 10");
  }
  // 7. Solemn Judgment keeps this deck's LP for its engine: only a real threat is negated.
  {
    const solemn = setCard("Solemn Judgment", 0),
      engine = setCard("Skill Drain", 1),
      ctx = (back, state) =>
        smartContext(
          duel(
            p,
            { szone: back, hand: [] },
            { mzone: state.mzone || [] },
            { player: o, ...state },
          ),
          p,
          L,
        );
    ok(
      ctx([solemn, engine], {
        chainDepth: 1,
        effect: { code: id("Graceful Charity"), player: o },
      }).activation(solemn, true) < 0,
      "Graceful Charity is let through",
    );
    ok(
      ctx([solemn, engine], {
        chainDepth: 1,
        effect: { code: id("Mystical Space Typhoon"), player: o },
      }).activation(solemn, true) >= 100,
      "Mystical Space Typhoon is negated",
    );
    const small = mon("Mystic Tomato", o, 0),
      big = mon("Vorse Raider", o, 0);
    ok(
      ctx([solemn, engine], {
        mzone: [small],
        summoningPlayer: o,
        lastSummoned: [small],
      }).activation(solemn, true) < 0,
      "a 1400 ATK summon is let through",
    );
    ok(
      ctx([solemn, engine], {
        mzone: [big],
        summoningPlayer: o,
        lastSummoned: [big],
      }).activation(solemn, true) >= 100,
      "a 1900 ATK summon is negated",
    );
    ok(
      ctx([solemn], {
        chainDepth: 1,
        effect: { code: id("Graceful Charity"), player: o },
      }).activation(solemn, true) >= 100,
      "other decks keep the old rule",
    );
  }
}
console.log(`PASS ${checks} Anubis deck rule cases for both sides`);
