// Gateway Lava Return deck by Yarashi Kaminato, Discord 2026-11-30 (CPU deck review): Lava Golem's trade, Tributes and
// position, a Lava Golem burning them is no target, Swarm of Scarabs not flipped for it, Owner's Seal, Book of Taiyou,
// Emergency Provisions, Stumbling on an empty field and the Lava Golem / Owner's Seal discard values. Both seats, each
// rule with a negative case and a control.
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
  const c = [...meta.cards, ...meta.tokenCards].find((c) => c.name === n);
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
    setCard = (name, seq) => card(name, L.SZONE, p, seq, 10),
    upCard = (name, seq, extra) => card(name, L.SZONE, p, seq, 1, extra);
  const golem = () => inHand("Lava Golem", 0);
  // A Lava Golem we gave them (we own it, they control it).
  const given = (seq, pos = 1) => mon("Lava Golem", o, seq, pos, { owner: p });
  // 1. Lava Golem's trade (lavaGolemTrade, specialOk from the hand, and the cpu-combos line).
  {
    const reaper = mon("Spirit Reaper", p, 0, 4),
      xz = mon("XZ-Tank Cannon", o, 0),
      angel = mon("Shining Angel", o, 1);
    let t = smartContext(
      duel(p, { mzone: [reaper], hand: [golem()] }, { mzone: [xz, angel] }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.lavaGolemTrade() && t.specialOk(golem()) === true,
      "Lava Golem takes XZ-Tank Cannon and Shining Angel (deck trace game 05)",
    );
    const elves = [mon("Mystical Elf", o, 0), mon("Mystical Elf", o, 1)];
    t = smartContext(
      duel(p, { mzone: [reaper], hand: [golem()] }, { mzone: elves }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      !t.lavaGolemTrade() && t.specialOk(golem()) === false,
      "not 2 Mystical Elves for a free 3000 ATK attacker",
    );
    t = smartContext(
      duel(
        p,
        {
          mzone: [reaper],
          hand: [golem()],
          szone: [upCard("Gravity Bind", 0)],
        },
        { mzone: elves },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.specialOk(golem()) === true,
      "control: under our Gravity Bind the same trade is worth it",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [reaper], hand: [golem(), inHand("Owner's Seal", 1)] },
        { mzone: elves },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.specialOk(golem()) === true,
      "control: with Owner's Seal in hand to take it back",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [golem()] },
        { mzone: [xz, angel] },
        { lp: p === 0 ? [3000, 8000] : [8000, 3000] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.specialOk(golem()) === false,
      "never hands them a lethal 3000 ATK attacker at 3000 LP",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [golem()] },
        { mzone: [xz, angel] },
        { lp: p === 0 ? [3000, 1000] : [1000, 3000] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.specialOk(golem()) === true,
      "control: their 1000 LP die to its burn in their Standby Phase, before any attack",
    );
    const lp1800 = p === 0 ? [1800, 8000] : [8000, 1800],
      dmg = mon("Dark Magician Girl", o, 0),
      sdm = mon("Skilled Dark Magician", o, 1);
    t = smartContext(
      duel(
        p,
        { mzone: [mon("Swarm of Locusts", p, 0, 10)], hand: [golem()] },
        { mzone: [dmg, sdm] },
        { lp: lp1800 },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.specialOk(golem()) === true,
      "at 1800 LP with a Set blocker, it is the only out against 2 attackers (game 08)",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [golem()] },
        { mzone: [dmg, sdm] },
        { lp: lp1800 },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.specialOk(golem()) === false,
      "control: with no blocker its 3000 ATK is lethal",
    );
    t = smartContext(
      duel(p, { mzone: [reaper], hand: [golem()] }, { mzone: [given(0), xz] }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.specialOk(golem()) === false,
      "never Tributes the Lava Golem already burning them",
    );
    ok(
      t.lavaTributeScore(xz) > t.lavaTributeScore(given(0)),
      "their XZ-Tank Cannon is Tributed before our Lava Golem",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [reaper], hand: [golem()] },
        { mzone: [xz, angel, mon("Mystical Elf", o, 2)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.lavaTributeScore(xz) > t.lavaTributeScore(mon("Mystical Elf", o, 2)),
      "the best monsters go: XZ-Tank Cannon before Mystical Elf",
    );
  }
  // 2. Lava Golem's own summon: Defense Position on their field, Attack Position to take back with Owner's Seal at once.
  {
    const xz = mon("XZ-Tank Cannon", o, 0);
    let t = smartContext(
      duel(p, { mzone: [], hand: [] }, { mzone: [xz] }),
      p,
      L,
      { type: M.SELECT_POSITION },
    );
    ok(
      t.position("Lava Golem", {
        code: id("Lava Golem"),
        controller: p,
        location: L.HAND,
      }) === false,
      "Defense Position on their field",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [inHand("Owner's Seal", 0)] },
        { mzone: [xz] },
      ),
      p,
      L,
      { type: M.SELECT_POSITION },
    );
    ok(
      t.position("Lava Golem", {
        code: id("Lava Golem"),
        controller: p,
        location: L.HAND,
      }) === true,
      "control: Attack Position with Owner's Seal in hand in Main Phase 1",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [inHand("Owner's Seal", 0)] },
        { mzone: [xz] },
        { phase: 0x100 },
      ),
      p,
      L,
      { type: M.SELECT_POSITION },
    );
    ok(
      t.position("Lava Golem", {
        code: id("Lava Golem"),
        controller: p,
        location: L.HAND,
      }) === false,
      "Main Phase 2: Defense Position even with Owner's Seal",
    );
  }
  // 3. Duel.js picks Lava Golem's Tributes: their best, never ours.
  {
    const e = duel(
      p,
      { mzone: [mon("Spirit Reaper", p, 0, 4)], hand: [golem()] },
      {
        mzone: [
          given(0),
          mon("Mystical Elf", o, 1),
          mon("XZ-Tank Cannon", o, 2),
        ],
      },
    );
    e.fieldKnowledge ??= { observe() {} };
    const prompt = {
      type: M.SELECT_UNSELECT_CARD,
      player: p,
      select_cards: [0, 1, 2].map((s) => ({
        code: e.query(o, L.MZONE)[s].code,
        controller: o,
        location: L.MZONE,
        sequence: s,
      })),
      unselect_cards: [],
      can_finish: false,
      can_cancel: false,
      select_min: 2,
      select_max: 2,
    };
    const r = e.chooseDecision(prompt);
    ok(
      r.type !== undefined && r.index === 2,
      "the first Tribute is XZ-Tank Cannon, not the Lava Golem in zone 1",
    );
    prompt.select_cards = [0, 1].map((s) => ({
      code: e.query(o, L.MZONE)[s].code,
      controller: o,
      location: L.MZONE,
      sequence: s,
    }));
    ok(
      e.chooseDecision(prompt).index === 1,
      "the second is Mystical Elf, still not our Lava Golem",
    );
    const finish = e.chooseDecision({ ...prompt, can_finish: true });
    ok(finish.index === null, "it finishes once the 2 are chosen");
  }
  // 4. A Lava Golem burning them is no target; a Lava Golem of ours keeps its value.
  {
    const elf = mon("Mystical Elf", o, 1);
    let t = smartContext(
      duel(
        p,
        { mzone: [], szone: [upCard("Gravity Bind", 0)] },
        { mzone: [given(0), elf] },
      ),
      p,
      L,
    );
    ok(
      t.targetValue(given(0)) < t.targetValue(elf),
      "locked, our Lava Golem on their field is worth less than their Mystical Elf",
    );
    t = smartContext(
      duel(p, { mzone: [], szone: [] }, { mzone: [given(0), elf] }),
      p,
      L,
    );
    ok(t.targetValue(given(0)) < 3000, "unlocked, its ATK less the burn");
    const mine = mon("Lava Golem", p, 0);
    t = smartContext(duel(p, { mzone: [mine] }, { mzone: [elf] }), p, L);
    ok(
      t.targetValue(mine) >= 3000,
      "control: a Lava Golem on our own field keeps its full value",
    );
    // Swarm of Scarabs is not flipped to destroy only the Lava Golem burning them.
    const scarabs = mon("Swarm of Scarabs", p, 0, 10);
    t = smartContext(
      duel(p, { mzone: [scarabs] }, { mzone: [given(0)] }),
      p,
      L,
      { to_bp: true, pos_changes: [scarabs] },
    );
    ok(
      t.flipUseful("Swarm of Scarabs", scarabs) !== true,
      "Swarm of Scarabs waits while our Lava Golem is their only monster",
    );
    t = smartContext(
      duel(p, { mzone: [scarabs] }, { mzone: [given(0), elf] }),
      p,
      L,
      { to_bp: true, pos_changes: [scarabs] },
    );
    ok(
      t.flipUseful("Swarm of Scarabs", scarabs) === true,
      "control: with Mystical Elf beside it, the flip is useful",
    );
  }
  // 5. Owner's Seal.
  {
    const seal = inHand("Owner's Seal", 0),
      elf = mon("Mystical Elf", o, 1);
    let t = smartContext(
      duel(p, { mzone: [], hand: [seal] }, { mzone: [given(0), elf] }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(seal, false) >= 0,
      "take back our Lava Golem in Main Phase 1 to attack with it",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [seal] },
        { mzone: [given(0), elf] },
        { phase: 0x100 },
      ),
      p,
      L,
      { to_bp: false },
    );
    ok(
      t.activation(seal, false) >= 0,
      "Main Phase 2: still taken back while nothing stops it attacking us",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [seal], szone: [upCard("Gravity Bind", 0)] },
        { mzone: [given(0), elf] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(seal, false) < 0,
      "left with them while our Gravity Bind holds it: it only burns them",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [seal] },
        { mzone: [given(0), elf] },
        { lp: p === 0 ? [8000, 1000] : [1000, 8000] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(seal, false) < 0,
      "left with them at 1000 LP: the burn finishes them",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [seal] },
        { mzone: [given(0)] },
        { lp: p === 0 ? [8000, 1000] : [1000, 8000] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(seal, false) >= 0,
      "control: taken back when its attack wins at once",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [mon("Mystical Elf", p, 0, 1, { owner: o })], hand: [seal] },
        { mzone: [elf] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(seal, false) < 0,
      "never to hand back a monster of theirs we control",
    );
  }
  // 6. Book of Taiyou flips our Set true Flip monster (FLIP:) that cannot be Flip Summoned this turn. Not the Swarms or
  // Guardian Sphinx: they trigger "when Flip Summoned", which a flip by Taiyou is not.
  {
    const taiyou = inHand("Book of Taiyou", 0),
      jar = mon("Morphing Jar", p, 0, 10),
      scarabs = mon("Swarm of Scarabs", p, 1, 10),
      elf = mon("Mystical Elf", o, 1);
    let t = smartContext(
      duel(p, { mzone: [jar], hand: [taiyou] }, { mzone: [elf] }),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(
      t.activation(taiyou, false) >= 0,
      "Morphing Jar Set this turn with an empty hand: Taiyou flips it to draw 5",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [jar], hand: [taiyou] },
        { mzone: [elf] },
        { effect: { code: id("Book of Taiyou"), player: p } },
      ),
      p,
      L,
      {},
    );
    ok(
      t.targetScore("Book of Taiyou", jar, {}) >
        t.targetScore("Book of Taiyou", mon("Mystical Elf", o, 1, 10), {}),
      "it targets our Morphing Jar, not their Set monster",
    );
    t = smartContext(
      duel(p, { mzone: [jar], hand: [taiyou] }, { mzone: [elf] }),
      p,
      L,
      { to_bp: true, pos_changes: [jar] },
    );
    ok(
      t.activation(taiyou, false) < 0,
      "not when the Jar can be Flip Summoned for free",
    );
    t = smartContext(
      duel(
        p,
        {
          mzone: [jar],
          hand: [
            taiyou,
            inHand("Sangan", 1),
            inHand("Trap Hole", 2),
            inHand("Mirror Force", 3),
          ],
        },
        { mzone: [elf] },
      ),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(t.activation(taiyou, false) < 0, "not into a hand of 3 good cards");
    t = smartContext(
      duel(p, { mzone: [scarabs], hand: [taiyou] }, { mzone: [elf] }),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(
      t.activation(taiyou, false) < 0,
      "never on a Set Swarm of Scarabs (its effect needs a Flip Summon)",
    );
  }
  // 7. Emergency Provisions in answer to their removal, or a lethal burn.
  {
    const prov = setCard("Emergency Provisions", 0),
      mirror = setCard("Mirror Force", 1),
      bind = upCard("Gravity Bind", 2);
    const link = (name, targets = []) => ({
      link: 1,
      code: id(name),
      player: o,
      targets,
      inactive: false,
    });
    let e = duel(
      p,
      { mzone: [], szone: [prov, mirror, bind] },
      { mzone: [] },
      { player: o, activeChain: [link("Heavy Storm")] },
    );
    let t = smartContext(e, p, L);
    ok(
      t.activation(prov, true) >= 0,
      "Heavy Storm: send what it destroys anyway",
    );
    e.effect = { code: id("Emergency Provisions"), player: p };
    t = smartContext(e, p, L);
    ok(
      t.targetScore("Emergency Provisions", mirror, {}) > 0 &&
        t.targetScore("Emergency Provisions", bind, {}) > 0,
      "both doomed cards go",
    );
    e = duel(
      p,
      { mzone: [], szone: [prov, mirror, bind] },
      { mzone: [] },
      {
        player: o,
        activeChain: [
          link("Mystical Space Typhoon", [
            { controller: p, location: L.SZONE, sequence: 1 },
          ]),
        ],
      },
    );
    t = smartContext(e, p, L);
    ok(t.activation(prov, true) >= 0, "MST on our Mirror Force: send it");
    e.effect = { code: id("Emergency Provisions"), player: p };
    t = smartContext(e, p, L);
    ok(
      t.targetScore("Emergency Provisions", mirror, {}) > 0 &&
        t.targetScore("Emergency Provisions", bind, {}) < 0,
      "only the targeted Mirror Force, not Gravity Bind",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], szone: [prov, mirror, bind] },
        { mzone: [] },
        { player: o, activeChain: [] },
      ),
      p,
      L,
    );
    ok(t.activation(prov, true) < 0, "no chain to answer: kept");
    t = smartContext(
      duel(
        p,
        { mzone: [], szone: [prov, mirror, bind] },
        { mzone: [] },
        {
          player: o,
          activeChain: [link("Ookazi")],
          lp: p === 0 ? [700, 8000] : [8000, 700],
        },
      ),
      p,
      L,
    );
    ok(
      t.activation(prov, true) >= 0,
      "control: Ookazi would finish us at 700 LP",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], szone: [prov, mirror, bind] },
        { mzone: [] },
        { player: o, activeChain: [link("Ookazi")] },
      ),
      p,
      L,
    );
    ok(t.activation(prov, true) < 0, "not for an 800 burn at 8000 LP");
  }
  // 8. Stumbling on an empty field, by a deck whose monsters do not need to attack the turn they arrive.
  {
    const stumbling = inHand("Stumbling", 0),
      flips = Array.from({ length: 20 }, (_, i) =>
        card(i % 2 ? "Swarm of Scarabs" : "Mystic Tomato", L.DECK, p, i, 10),
      );
    let t = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [stumbling, inHand("Swarm of Scarabs", 1)],
          deck: flips,
        },
        { mzone: [] },
        { turn: 1 },
      ),
      p,
      L,
      { summons: [inHand("Swarm of Scarabs", 1)] },
    );
    ok(
      t.activation(stumbling, false) >= 0,
      "opening Stumbling with Flip monsters (Yarashi Kaminato)",
    );
    t = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [stumbling, inHand("Swarm of Scarabs", 1)],
          deck: flips,
        },
        { mzone: [mon("Mystical Elf", o, 0, 10)] },
      ),
      p,
      L,
      { summons: [] },
    );
    ok(
      t.activation(stumbling, false) >= 0,
      "their field only face-down: still placed",
    );
    const breaker = inHand("Breaker the Magical Warrior", 1);
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [stumbling, breaker], deck: flips },
        { mzone: [] },
      ),
      p,
      L,
      { summons: [breaker] },
    );
    ok(
      t.activation(stumbling, false) < 0,
      "Breaker in hand is Normal Summoned first",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [stumbling, inHand("Swarm of Scarabs", 1)] },
        { mzone: [] },
      ),
      p,
      L,
      { summons: [] },
    );
    ok(
      t.activation(stumbling, false) < 0,
      "control: a Deck of 1700 ATK Battle Oxen needs its own attacks",
    );
  }
  // 10. Later fixes from the traces: the burn that finishes them, Caius, revived and own Lava Golems, self burn.
  {
    const elf = mon("Mystical Elf", o, 1),
      hat = mon("White Magical Hat", o, 2);
    let t = smartContext(
      duel(
        p,
        { mzone: [] },
        { mzone: [given(0), hat] },
        { lp: p === 0 ? [8000, 2000] : [2000, 8000] },
      ),
      p,
      L,
    );
    ok(
      t.targetValue(given(0)) < t.targetValue(hat),
      "at their 2000 LP the Lava Golem burning them is the last target (game 03)",
    );
    t = smartContext(duel(p, { mzone: [] }, { mzone: [given(0), hat] }), p, L);
    ok(
      t.targetValue(given(0)) > t.targetValue(hat),
      "control: unlocked at 8000 LP, its 3000 ATK still counts",
    );
    const caius = {
        effect: { code: id("Caius the Shadow Monarch"), player: p },
      },
      jeroid = mon("Dark Jeroid", o, 3);
    t = smartContext(
      duel(
        p,
        { mzone: [mon("Caius the Shadow Monarch", p, 0)] },
        { mzone: [given(0), elf, jeroid] },
        { ...caius, lp: p === 0 ? [8000, 1000] : [1000, 8000] },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Caius the Shadow Monarch", jeroid, {}) >
        t.targetScore("Caius the Shadow Monarch", elf, {}),
      "Caius banishes a DARK monster when the 1000 damage wins",
    );
    ok(
      t.targetScore("Caius the Shadow Monarch", given(0), {}) <
        t.targetScore("Caius the Shadow Monarch", elf, {}),
      "never the Lava Golem burning them",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [mon("Caius the Shadow Monarch", p, 0)] },
        { mzone: [elf] },
        caius,
      ),
      p,
      L,
    );
    ok(
      t.targetScore(
        "Caius the Shadow Monarch",
        mon("Caius the Shadow Monarch", p, 0),
        {},
      ) < 0,
      "never our own card",
    );
    const grave = card("Lava Golem", L.GRAVE, p, 0, 5);
    t = smartContext(
      duel(
        p,
        { mzone: [], grave: [grave] },
        { mzone: [elf, hat] },
        { lp: p === 0 ? [4000, 1000] : [1000, 4000] },
      ),
      p,
      L,
    );
    ok(
      t.specialOk(grave) === false,
      "not revived onto our field at 4000 LP (game 03)",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], grave: [grave] },
        { mzone: [elf, hat] },
        { lp: p === 0 ? [8000, 1000] : [1000, 8000] },
      ),
      p,
      L,
    );
    ok(t.specialOk(grave) === true, "control: the old rule from 5000 LP up");
    const ownGolem = mon("Lava Golem", p, 0);
    t = smartContext(
      duel(
        p,
        { mzone: [ownGolem, mon("Mystic Tomato", p, 1)] },
        { mzone: [] },
        { lp: p === 0 ? [2500, 8000] : [8000, 2500] },
      ),
      p,
      L,
    );
    ok(
      t.expendable(ownGolem) < t.expendable(mon("Mystic Tomato", p, 1)),
      "at 2500 LP our own burning Lava Golem is Tributed first",
    );
    t = smartContext(
      duel(p, { mzone: [ownGolem, mon("Mystic Tomato", p, 1)] }, { mzone: [] }),
      p,
      L,
    );
    ok(
      t.expendable(ownGolem) > t.expendable(mon("Mystic Tomato", p, 1)),
      "control: at 8000 LP it is a 3000 ATK attacker worth keeping",
    );
    const prov = setCard("Emergency Provisions", 0),
      bind = upCard("Gravity Bind", 2),
      burn = {
        link: 1,
        code: id("Lava Golem"),
        player: p,
        targets: [],
        inactive: false,
      };
    t = smartContext(
      duel(
        p,
        { mzone: [ownGolem], szone: [prov, bind] },
        { mzone: [] },
        {
          phase: 2,
          activeChain: [burn],
          lp: p === 0 ? [400, 8000] : [8000, 400],
        },
      ),
      p,
      L,
    );
    ok(
      t.activation(prov, true) >= 0,
      "Emergency Provisions answers our Lava Golem burning us out at 400 LP (game 47)",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [ownGolem], szone: [prov, bind] },
        { mzone: [] },
        { phase: 2, activeChain: [burn] },
      ),
      p,
      L,
    );
    ok(t.activation(prov, true) < 0, "control: not at 8000 LP");
    t = smartContext(
      duel(
        p,
        { mzone: [ownGolem], szone: [prov, bind] },
        { mzone: [] },
        {
          player: o,
          phase: 512,
          activeChain: [],
          lp: p === 0 ? [400, 8000] : [8000, 400],
        },
      ),
      p,
      L,
    );
    ok(
      t.activation(prov, true) >= 0,
      "in their End Phase, before our Lava Golem burns us out at 400 LP (game 47)",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [ownGolem], szone: [prov, bind] },
        { mzone: [] },
        {
          player: o,
          phase: 512,
          activeChain: [],
          lp: p === 0 ? [3000, 8000] : [8000, 3000],
        },
      ),
      p,
      L,
    );
    ok(t.activation(prov, true) < 0, "control: at 3000 LP it waits");
    const reaper = mon("Spirit Reaper", p, 0, 4);
    t = smartContext(
      duel(
        p,
        { mzone: [reaper], hand: [golem()] },
        { mzone: [mon("XZ-Tank Cannon", o, 0), mon("Shining Angel", o, 1)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.summonUtility(golem()) === true,
      "Lava Golem is a useful Special Summon when the trade holds (game 11)",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [reaper], hand: [golem()] },
        { mzone: [mon("Mystical Elf", o, 0), mon("Mystical Elf", o, 1)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(t.summonUtility(golem()) === false, "control: not when it does not");
    t = smartContext(
      duel(
        p,
        { mzone: [reaper], hand: [golem(), inHand("Owner's Seal", 1)] },
        { mzone: [mon("Sheep Token", o, 0, 4), mon("Sheep Token", o, 1, 4)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(!t.lavaGolemTrade(), "never for 2 Sheep Tokens (game 07)");
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [inHand("Owner's Seal", 0)] },
        { mzone: [given(0), elf] },
        { lp: p === 0 ? [1800, 8000] : [8000, 1800] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(inHand("Owner's Seal", 0), false) < 0,
      "not taken back at 1800 LP: it would burn us out (game 05)",
    );
  }
  // 11. Swarm of Scarabs' target, a revived Lava Golem under our own lock, Mystic Tomato's call in their Battle Phase.
  {
    const hat = mon("White Magical Hat", o, 2),
      scarab = { effect: { code: id("Swarm of Scarabs"), player: p } },
      cands = [given(0), hat];
    let t = smartContext(
      duel(
        p,
        { mzone: [mon("Swarm of Scarabs", p, 0)] },
        { mzone: [given(0), hat] },
        scarab,
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Swarm of Scarabs", hat, { cands }) >
        t.targetScore("Swarm of Scarabs", given(0), { cands }),
      "Swarm of Scarabs destroys White Magical Hat, not the Lava Golem burning them",
    );
    const coh = { effect: { code: id("Change of Heart"), player: p } };
    t = smartContext(
      duel(p, { mzone: [] }, { mzone: [given(0), hat] }, coh),
      p,
      L,
    );
    ok(
      t.targetScore("Change of Heart", given(0), { cands }) > -500000000,
      "control: Change of Heart keeps its own rule for it",
    );
    const grave = card("Lava Golem", L.GRAVE, p, 0, 5);
    t = smartContext(
      duel(
        p,
        { mzone: [], grave: [grave], szone: [upCard("Gravity Bind", 0)] },
        { mzone: [mon("Mystical Elf", o, 0), hat] },
        { lp: p === 0 ? [8000, 1000] : [1000, 8000] },
      ),
      p,
      L,
    );
    ok(
      t.specialOk(grave) === false,
      "never revived under our own Gravity Bind (game 03)",
    );
    const deck = [
        card("Snipe Hunter", L.DECK, p, 0, 10),
        card("Mystic Tomato", L.DECK, p, 1, 10),
      ],
      tomato = { effect: { code: id("Mystic Tomato"), player: p } };
    const raider = mon("Vorse Raider", o, 0),
      ox = mon("Battle Ox", o, 1);
    t = smartContext(
      duel(
        p,
        { mzone: [], deck },
        { mzone: [raider, ox] },
        {
          ...tomato,
          player: o,
          phase: 8,
          attackCard: raider,
          attacksThisTurn: new Map([[`${o}:0`, 1]]),
        },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Mystic Tomato", deck[1], {}) >
        t.targetScore("Mystic Tomato", deck[0], {}),
      "Battle Ox still to attack: another Mystic Tomato, not Snipe Hunter",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], deck },
        { mzone: [raider] },
        {
          ...tomato,
          player: o,
          phase: 8,
          attackCard: raider,
          attacksThisTurn: new Map([[`${o}:0`, 1]]),
        },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Mystic Tomato", deck[0], {}) >
        t.targetScore("Mystic Tomato", deck[1], {}),
      "control: no attacker left, Snipe Hunter (highest ATK)",
    );
  }
  // 9. Discards: the last Lava Golem is kept like a Spell; Owner's Seal with nothing to take back goes first.
  {
    let t = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [golem(), inHand("Sangan", 1), inHand("Book of Moon", 2)],
        },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(
      t.handLoss(golem()) > t.handLoss(inHand("Sangan", 1)),
      "Sangan goes before the last Lava Golem",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [golem(), inHand("Lava Golem", 1)] },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(t.handLoss(golem()) < 1000, "control: a second copy is not protected");
    t = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [inHand("Owner's Seal", 0), inHand("Book of Moon", 1)],
        },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(
      t.handLoss(inHand("Owner's Seal", 0)) <
        t.handLoss(inHand("Book of Moon", 1)),
      "Owner's Seal with nothing to take back goes first",
    );
    t = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [inHand("Owner's Seal", 0), inHand("Book of Moon", 1), golem()],
        },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(
      t.handLoss(inHand("Owner's Seal", 0)) >= 1000,
      "control: kept beside a Lava Golem",
    );
  }
}
// Behaviour flag 89f2ba639f (build 0.2.49, cpu-watch, Yarashi Kaminato's deck in seat 0): "NPC is not seeing the lava golem
// play ... many chances to make a workable play and keep choosing not to". With 2 Lava Golems and Owner's Seal in hand it
// passed on turns 5 to 15. The CPU now Special Summons Lava Golem at each of them; on turn 17 (1500 LP, empty field, four
// attackers) a 3000 ATK Golem would be lethal for us, so it Sets Cyber Jar instead.
const replays = "D:/Codex Exports/Replays/flags-20261130/replays/";
let replayChecks = 0;
if (fs.existsSync(replays)) {
  const { gunzipSync } = await import("node:zlib"),
    { parse } = await import("./web/replays.js");
  const real = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    json("android/web/scripts.json"),
  ]);
  const rec = parse(
    gunzipSync(
      fs.readFileSync(
        replays +
          fs.readdirSync(replays).find((f) => f.startsWith("89f2ba639f")),
      ),
    ).toString(),
  );
  const at = (step) => {
    real.start(...rec.start);
    for (let i = 0; i < step; i++) {
      const m = real.pending,
        r = rec.responses[i];
      if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
        continue;
      if (m.type === M.SELECT_CHAIN && r.type !== 8) {
        real.respond({ type: 8, index: null });
        i--;
        continue;
      }
      real.respond(r);
    }
    const m = real.pending,
      a = real.auto();
    return {
      m,
      a,
      golem:
        m.type === M.SELECT_IDLECMD &&
        a.action === 1 &&
        real.name(m.special_summons[a.index]?.code) === "Lava Golem",
    };
  };
  for (const [step, turn] of [
    [34, 5],
    [52, 7],
    [92, 9],
    [135, 11],
    [160, 13],
    [172, 15],
  ]) {
    ok(
      at(step).golem,
      `flag 89f2ba639f turn ${turn} (step ${step}): Lava Golem is Special Summoned`,
    );
    replayChecks++;
  }
  const t17 = at(186);
  ok(
    !t17.golem && t17.a.action === 3,
    "flag 89f2ba639f turn 17: at 1500 LP facing four attackers, Cyber Jar is Set, no Lava Golem",
  );
  replayChecks++;
}
console.log(
  `PASS ${checks} Lava Golem deck rule cases for both sides${replayChecks ? ` (${replayChecks} from flag 89f2ba639f)` : " (flag 89f2ba639f export not found: replay checks skipped)"}`,
);
