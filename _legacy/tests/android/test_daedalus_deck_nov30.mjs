// Araw's "Deadalus Bomb" deck (Discord, 2026-11-30): Levia-Dragon - Daedalus, A Legendary Ocean, Fenrir, Aqua Spirit,
// Abyss Soldier, Dimension Fusion, Dark Magician of Chaos. Daedalus deck review rules, checked for both seats, each with
// a negative and a control case.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L, M, R } from "./web/duel.js";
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
      [L.REMOVED]: zones[side].removed || [],
    };
  }
  e.query = (side, loc) => z[side]?.[loc] || [];
  e.core = {
    duelQueryCount: (_, side, loc) =>
      (z[side]?.[loc] || []).filter(Boolean).length,
  };
  return e;
}
const D = "Levia-Dragon - Daedalus";
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq, extra) => card(name, L.HAND, p, seq, 10, extra),
    gy = (name, seq) => card(name, L.GRAVE, p, seq, 5);
  const ocean = card("A Legendary Ocean", L.SZONE, p, 5, 5),
    setOcean = card("A Legendary Ocean", L.SZONE, p, 5, 10);
  // Daedalus under our A Legendary Ocean: Level 6 in hand (one Tribute), 2800 ATK on the field.
  const fieldD = (seq = 0) =>
      mon(D, p, seq, 1, { attack: 2800, defense: 1700, level: 6 }),
    handD = (seq = 0) => inHand(D, seq, { level: 6 });
  // 1. Araw: never a face-up Daedalus as the Tribute for another Daedalus.
  {
    const d2 = handD(0),
      ctx = smartContext(
        duel(
          p,
          { mzone: [fieldD()], szone: [ocean], hand: [d2] },
          { mzone: [mon("Gemini Elf", o, 0, 8)] },
        ),
        p,
        L,
        { to_bp: true, summons: [d2] },
      );
    ok(
      ctx.tributeWorth(d2, false) === false,
      "no Daedalus Tributed for Daedalus",
    );
    const aqua = mon("Aqua Spirit", p, 0, 1, { attack: 1800 });
    ok(
      smartContext(
        duel(
          p,
          { mzone: [aqua], szone: [ocean], hand: [d2] },
          { mzone: [mon("Gemini Elf", o, 0, 8)] },
        ),
        p,
        L,
        { to_bp: true, summons: [d2] },
      ).tributeWorth(d2, false) !== false,
      "control: Aqua Spirit pays for Daedalus",
    );
    const e = duel(
      p,
      {
        mzone: [fieldD(0), mon("Aqua Spirit", p, 1, 1, { attack: 1800 })],
        szone: [ocean],
        hand: [d2],
      },
      { mzone: [] },
      { materialSubject: id(D) },
    );
    const t = smartContext(e, p, L, { to_bp: true, summons: [d2] });
    ok(
      t.tributeAdj(fieldD(0)) < -1e7,
      "the Tribute pick never takes the face-up Daedalus",
    );
    ok(
      t.tributeAdj(mon("Aqua Spirit", p, 1, 1, { attack: 1800 })) > -1e7,
      "control: Aqua Spirit is a normal Tribute",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [fieldD(0)], szone: [ocean], hand: [d2] },
          { mzone: [] },
          { materialSubject: id("Dark Magician of Chaos") },
        ),
        p,
        L,
        {},
      ).tributeAdj(fieldD(0)) > -1e7,
      "control: scoped to a Daedalus summon",
    );
  }
  // 2. The combo planner's "Soul Exchange already paid" step read the printed Level 7 (two Tributes) of a Daedalus that A
  // Legendary Ocean lowered to 6, and Tributed our only monster (sim games 19, 20, 42).
  {
    const d2 = handD(0),
      e = duel(
        p,
        { mzone: [fieldD()], szone: [ocean], hand: [d2] },
        { mzone: [card("Amphibious Bugroth MK-3", L.MZONE, o, 0, 8)] },
      );
    const entry = {
      code: d2.code,
      controller: p,
      location: L.HAND,
      sequence: 0,
    };
    ok(
      smartContext(e, p, L, {
        to_bp: true,
        summons: [entry],
        special_summons: [],
        activates: [],
        monster_sets: [],
        spell_sets: [],
        pos_changes: [],
      }).comboChoice(() => true)?.id !== "soul-exchange",
      "no Soul Exchange line for an Ocean-lowered Daedalus",
    );
    const dmoc = mon("Dark Magician of Chaos", p, 0);
    ok(
      smartContext(
        duel(p, { mzone: [dmoc], szone: [ocean], hand: [d2] }, { mzone: [] }),
        p,
        L,
        {
          to_bp: true,
          summons: [entry],
          special_summons: [],
          activates: [],
          monster_sets: [],
          spell_sets: [],
          pos_changes: [],
        },
      ).comboChoice(() => true)?.id !== "soul-exchange",
      "nor with Dark Magician of Chaos as the Tribute",
    );
    // Control: a printed Level 7 with one monster out is still the Soul Exchange step (its other Tribute is theirs).
    const bewd = inHand("Blue-Eyes White Dragon", 0),
      bentry = {
        code: bewd.code,
        controller: p,
        location: L.HAND,
        sequence: 0,
      };
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Battle Ox", p, 0)], hand: [bewd] },
          { mzone: [mon("Gemini Elf", o, 0)] },
        ),
        p,
        L,
        {
          to_bp: true,
          summons: [bentry],
          special_summons: [],
          activates: [],
          monster_sets: [],
          spell_sets: [],
          pos_changes: [],
        },
      ).comboChoice(() => true)?.id === "soul-exchange",
      "control: Blue-Eyes after Soul Exchange",
    );
  }
  // 3. Daedalus fires with a face-up Umi of ours when their side is worth more; the Ocean it sends is no loss.
  {
    const d = fieldD(),
      theirs = {
        mzone: [mon("Gemini Elf", o, 0), mon("Vorse Raider", o, 1)],
        szone: [card("Mirror Force", L.SZONE, o, 0, 10)],
      };
    ok(
      smartContext(duel(p, { mzone: [d], szone: [ocean] }, theirs), p, L, {
        to_bp: true,
      }).activation(d, false) >= 100,
      "wipe their board",
    );
    ok(
      smartContext(duel(p, { mzone: [d], szone: [setOcean] }, theirs), p, L, {
        to_bp: true,
      }).activation(d, false) < 0,
      "a Set Ocean cannot be sent",
    );
    ok(
      smartContext(duel(p, { mzone: [d] }, theirs), p, L, {
        to_bp: true,
      }).activation(d, false) < 0,
      "no Umi, no wipe",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [d] },
          {
            ...theirs,
            szone: [...theirs.szone, card("Umi", L.SZONE, o, 5, 5)],
          },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(d, false) < 0,
      "their Umi is not ours to send",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [
              d,
              mon("Dark Magician of Chaos", p, 1),
              mon("Abyss Soldier", p, 2),
            ],
            szone: [ocean],
          },
          { mzone: [mon("Battle Ox", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(d, false) < 0,
      "control: never into our bigger board",
    );
    // A single enemy card that costs us nothing: the Ocean alone (800 before) no longer tips it.
    ok(
      smartContext(
        duel(
          p,
          { mzone: [d], szone: [ocean] },
          { mzone: [mon("Gemini Elf", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(d, false) >= 100,
      "the Ocean cost is not counted as our loss",
    );
  }
  // 4. Aqua Spirit's Standby Phase switch: their strongest Attack Position monster goes to Defense.
  {
    const aqua = mon("Aqua Spirit", p, 0),
      big = mon("Vorse Raider", o, 0),
      small = mon("Battle Ox", o, 1),
      state = {
        player: o,
        phase: 2,
        effect: { code: id("Aqua Spirit"), player: p },
      };
    const e = duel(p, { mzone: [aqua] }, { mzone: [big, small] }, state),
      t = smartContext(e, p, L, {});
    ok(t.activation(aqua, true) > 0, "switch on their Standby Phase");
    ok(
      t.targetScore("Aqua Spirit", big, {}) >
        t.targetScore("Aqua Spirit", small, {}),
      "their strongest attacker first",
    );
    ok(t.targetScore("Aqua Spirit", aqua, {}) < 0, "never ours");
    ok(
      smartContext(
        duel(
          p,
          { mzone: [aqua] },
          { mzone: [mon("Gemini Elf", o, 0, 10)] },
          state,
        ),
        p,
        L,
        {},
      ).activation(aqua, true) < 0,
      "nothing face-up: no",
    );
    // A Defense Position wall our best cannot get through, weaker in ATK: to Attack, for our next turn.
    const wall = mon("Spirit of the Harp", o, 0, 4),
      d = fieldD(1);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Aqua Spirit", p, 0, 4), d] },
          { mzone: [wall] },
          state,
        ),
        p,
        L,
        {},
      ).targetScore("Aqua Spirit", wall, {}) < 0,
      "control: Daedalus breaks a 2000 DEF wall anyway",
    );
    const fortress = mon("Millennium Shield", o, 0, 4);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Aqua Spirit", p, 0, 4), fieldD(1)] },
          { mzone: [fortress] },
          state,
        ),
        p,
        L,
        {},
      ).targetScore("Aqua Spirit", fortress, {}) > 0,
      "a 3000 DEF, 0 ATK wall goes to Attack",
    );
  }
  // 5. Fenrir / Aqua Spirit banish Daedalus first while Dimension Fusion is left (Araw's plan).
  {
    const dGy = gy(D, 0),
      soldier = gy("Abyss Soldier", 1),
      spirit = gy("Aqua Spirit", 2),
      fusion = card("Dimension Fusion", L.DECK, p, 0, 10);
    let t = smartContext(
      duel(
        p,
        {
          grave: [dGy, soldier, spirit],
          deck: [
            fusion,
            ...Array.from({ length: 10 }, (_, i) =>
              card("Battle Ox", L.DECK, p, i + 1, 10),
            ),
          ],
        },
        {},
      ),
      p,
      L,
      {},
    );
    ok(
      t.targetScore("Fenrir", dGy, {}) > t.targetScore("Fenrir", spirit, {}) &&
        t.targetScore("Fenrir", spirit, {}) >
          t.targetScore("Fenrir", soldier, {}),
      "Daedalus, then Aqua Spirit, then Abyss Soldier",
    );
    // The last Daedalus with Premature Burial in hand stays for the revive.
    t = smartContext(
      duel(
        p,
        {
          grave: [dGy, soldier],
          hand: [inHand("Premature Burial", 0)],
          deck: [fusion],
        },
        {},
      ),
      p,
      L,
      {},
    );
    ok(
      t.targetScore("Aqua Spirit", soldier, {}) >
        t.targetScore("Aqua Spirit", dGy, {}),
      "keep the last Daedalus for Premature Burial",
    );
    t = smartContext(
      duel(
        p,
        {
          grave: [dGy, gy(D, 2), soldier],
          hand: [inHand("Premature Burial", 0)],
          deck: [fusion],
        },
        {},
      ),
      p,
      L,
      {},
    );
    ok(
      t.targetScore("Aqua Spirit", dGy, {}) >
        t.targetScore("Aqua Spirit", soldier, {}),
      "control: two Daedalus, one still banished",
    );
    // No Dimension Fusion left: the weakest goes, Daedalus last.
    t = smartContext(duel(p, { grave: [dGy, soldier] }, {}), p, L, {});
    ok(
      t.targetScore("Aqua Spirit", soldier, {}) >
        t.targetScore("Aqua Spirit", dGy, {}),
      "no Dimension Fusion: Abyss Soldier before Daedalus",
    );
    // Daedalus recheck, 2026-11-30: a face-up Call of the Haunted already holds a monster, it is no revive for the last Daedalus.
    const callUp = card("Call of the Haunted", L.SZONE, p, 0, 1),
      callSet = card("Call of the Haunted", L.SZONE, p, 0, 10);
    t = smartContext(
      duel(p, { grave: [dGy, soldier], szone: [callUp], deck: [fusion] }, {}),
      p,
      L,
      {},
    );
    ok(
      t.targetScore("Aqua Spirit", dGy, {}) >
        t.targetScore("Aqua Spirit", soldier, {}),
      "a face-up Call of the Haunted: Daedalus is still banished first",
    );
    t = smartContext(
      duel(p, { grave: [dGy, soldier], szone: [callSet], deck: [fusion] }, {}),
      p,
      L,
      {},
    );
    ok(
      t.targetScore("Aqua Spirit", soldier, {}) >
        t.targetScore("Aqua Spirit", dGy, {}),
      "control: a Set Call of the Haunted keeps the last Daedalus",
    );
  }
  // 6. Fenrir / Aqua Spirit come out as the Tribute an Ocean-lowered Daedalus needs; Aqua Spirit also to lock an attacker.
  {
    const fen = inHand("Fenrir", 1),
      aqua = inHand("Aqua Spirit", 2),
      d = handD(0);
    ok(
      smartContext(
        duel(
          p,
          {
            szone: [ocean],
            hand: [d, fen],
            grave: [gy(D, 0), gy("Abyss Soldier", 1)],
          },
          { mzone: [mon("Gemini Elf", o, 0, 8)] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(fen),
      "Fenrir to Tribute for Daedalus",
    );
    ok(
      !smartContext(
        duel(
          p,
          {
            hand: [inHand(D, 0), fen],
            grave: [gy(D, 0), gy("Abyss Soldier", 1)],
          },
          { mzone: [mon("Gemini Elf", o, 0, 8)] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(fen),
      "without Ocean Daedalus needs two: no",
    );
    ok(
      !smartContext(
        duel(
          p,
          {
            mzone: [mon("Abyss Soldier", p, 0)],
            szone: [ocean],
            hand: [d, fen],
          },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(fen),
      "control: a Tribute is already out",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [aqua], grave: [gy("Abyss Soldier", 0)] },
          { mzone: [mon("Vorse Raider", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(aqua),
      "Aqua Spirit locks their 1900 attacker",
    );
    ok(
      !smartContext(
        duel(
          p,
          { hand: [aqua], grave: [gy("Abyss Soldier", 0)] },
          { mzone: [mon("Gemini Elf", o, 0, 8)] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(aqua),
      "control: nothing face-up to lock",
    );
  }
  // 7. Dimension Fusion: our banished monsters clearly outweigh theirs, with LP to spare.
  {
    const df = inHand("Dimension Fusion", 0),
      removed = [card(D, L.REMOVED, p, 0, 5), card(D, L.REMOVED, p, 1, 5)];
    ok(
      smartContext(duel(p, { hand: [df], removed }, {}), p, L, {
        to_bp: true,
      }).activation(df, false) >= 80,
      "two Daedalus come back",
    );
    ok(
      smartContext(duel(p, { hand: [df], removed }, {}), p, L, {
        to_bp: true,
      }).activation(df, false) >= 80 &&
        smartContext(
          duel(
            p,
            { hand: [df], removed },
            {},
            { lp: p === 0 ? [2500, 8000] : [8000, 2500] },
          ),
          p,
          L,
          { to_bp: true },
        ).activation(df, false) < 0,
      "not at 2500 LP",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [df], removed },
          {
            removed: [
              card("Blue-Eyes White Dragon", L.REMOVED, o, 0, 5),
              card("Blue-Eyes White Dragon", L.REMOVED, o, 1, 5),
            ],
          },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(df, false) < 0,
      "not when theirs are as big",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            hand: [df],
            removed: [
              card("Fenrir", L.REMOVED, p, 0, 5),
              card("Aqua Spirit", L.REMOVED, p, 1, 5),
            ],
          },
          {},
        ),
        p,
        L,
        { to_bp: true },
      ).activation(df, false) < 0,
      "Fenrir and Aqua Spirit count nothing",
    );
  }
  // 8. Abyss Soldier discards Daedalus for a ready Premature Burial / Set Call of the Haunted.
  {
    const soldier = mon("Abyss Soldier", p, 0),
      d = inHand(D, 0),
      burial = inHand("Premature Burial", 1),
      fen = inHand("Fenrir", 2);
    let t = smartContext(
      duel(
        p,
        { mzone: [soldier], hand: [d, burial, fen] },
        { mzone: [mon("Battle Ox", o, 0, 10)] },
      ),
      p,
      L,
      { to_bp: true, summons: [] },
    );
    ok(t.handLoss(d) < t.handLoss(fen), "Daedalus is the discard");
    ok(
      t.activation(soldier, false) >= 80,
      "bounce anything to set up the revive",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [soldier], hand: [d, fen] },
        { mzone: [mon("Battle Ox", o, 0, 10)] },
      ),
      p,
      L,
      { to_bp: true, summons: [] },
    );
    ok(t.handLoss(d) > 0, "control: no revive, not the free discard");
    ok(
      t.activation(soldier, false) < 0,
      "control: no revive, no bounce of a Set Battle Ox",
    );
    const call = card("Call of the Haunted", L.SZONE, p, 0, 10);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [soldier], szone: [call], hand: [d, fen] },
          { mzone: [mon("Battle Ox", o, 0, 10)] },
        ),
        p,
        L,
        { to_bp: true, summons: [] },
      ).handLoss(d) === 0,
      "a Set Call of the Haunted counts",
    );
  }
  // 9. Dark Magician of Chaos returns A Legendary Ocean to reload a face-up Daedalus.
  {
    const dmoc = mon("Dark Magician of Chaos", p, 1),
      oc = gy("A Legendary Ocean", 0),
      pot = gy("Pot of Greed", 1),
      state = { effect: { code: id("Dark Magician of Chaos"), player: p } };
    let t = smartContext(
      duel(
        p,
        { mzone: [fieldD(0), dmoc], grave: [oc, pot] },
        {
          mzone: [mon("Battle Ox", o, 0)],
          szone: [card("Mirror Force", L.SZONE, o, 0, 10)],
        },
        state,
      ),
      p,
      L,
      {},
    );
    ok(
      t.targetScore("Dark Magician of Chaos", oc, {}) >
        t.targetScore("Dark Magician of Chaos", pot, {}),
      "the Ocean over Pot of Greed",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [dmoc], grave: [oc, pot] },
        {
          mzone: [mon("Battle Ox", o, 0)],
          szone: [card("Mirror Force", L.SZONE, o, 0, 10)],
        },
        state,
      ),
      p,
      L,
      {},
    );
    ok(
      t.targetScore("Dark Magician of Chaos", pot, {}) >
        t.targetScore("Dark Magician of Chaos", oc, {}),
      "control: no Daedalus, Pot of Greed",
    );
  }
  // 10. A Legendary Ocean is "Umi" for Amphibious Bugroth MK-3's direct attack.
  {
    const bug = mon("Amphibious Bugroth MK-3", p, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [bug], szone: [ocean] },
          { mzone: [mon("Battle Ox", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).directCapable(bug),
      "Bugroth attacks directly under A Legendary Ocean",
    );
    ok(
      !smartContext(
        duel(p, { mzone: [bug] }, { mzone: [mon("Battle Ox", o, 0)] }),
        p,
        L,
        { to_bp: true },
      ).directCapable(bug),
      "control: no Umi",
    );
  }
}
// 11. duel.js asks waterBanishScore for the Fenrir cost (it took the first card offered).
{
  const p = 0,
    dGy = card(D, L.GRAVE, p, 0, 5),
    soldier = card("Abyss Soldier", L.GRAVE, p, 1, 5);
  const e = duel(
    p,
    {
      grave: [soldier, dGy],
      deck: [
        card("Dimension Fusion", L.DECK, p, 0, 10),
        ...Array.from({ length: 10 }, (_, i) =>
          card("Battle Ox", L.DECK, p, i + 1, 10),
        ),
      ],
    },
    {},
    { materialSubject: id("Fenrir"), effect: null, selectionHint: 503 },
  );
  const m = {
    type: M.SELECT_UNSELECT_CARD,
    player: p,
    select_cards: [soldier, dGy],
    unselect_cards: [],
    can_finish: false,
    can_cancel: false,
    min: 2,
    max: 2,
  };
  const r = e.chooseDecision(m);
  ok(
    r?.type === R.SELECT_UNSELECT_CARD && r.index === 1,
    "Fenrir banishes Daedalus first",
  );
}
// 12. Daedalus recheck, 2026-11-30: a Tribute Summon with a full Monster Zone asks for its Tributes one at a time
// (SELECT_UNSELECT_CARD, no effect): Dark Magician of Chaos paid Fenrir and a 2600 Daedalus beside a second Fenrir and
// Marshmallon (the first cards listed). Now the SELECT_TRIBUTE order; never in the Battle Phase (Insect Queen's attack cost).
for (const p of [0, 1]) {
  const o = 1 - p,
    m5 = (name, seq, extra) => card(name, L.MZONE, p, seq, 1, extra),
    dmoc = card("Dark Magician of Chaos", L.HAND, p, 0, 10);
  const field = [
    m5("Fenrir", 0),
    m5(D, 1),
    m5(D, 2),
    m5("Marshmallon", 3, { position: 8 }),
    m5("Fenrir", 4),
  ];
  const ask = (sel) => ({
    type: M.SELECT_UNSELECT_CARD,
    player: p,
    select_cards: sel,
    unselect_cards: [],
    can_finish: false,
    can_cancel: false,
    min: 2,
    max: 2,
  });
  const pick = (state, sel = field) =>
    duel(
      p,
      { mzone: field, hand: [dmoc] },
      { mzone: [card("Battle Ox", L.MZONE, o, 0)] },
      { materialSubject: id("Dark Magician of Chaos"), effect: null, ...state },
    ).chooseDecision(ask(sel));
  let r = pick({});
  ok(
    r?.type === R.SELECT_UNSELECT_CARD &&
      !["Levia-Dragon - Daedalus"].includes(
        meta.cards.find((c) => c.id === field[r.index].code)?.name,
      ),
    "full field: the Tribute is not a Daedalus",
  );
  r = pick({}, [field[1], field[2], field[3]]);
  ok(r?.index === 2, "Marshmallon before a Daedalus");
  r = pick({}, [field[0], field[1]]);
  ok(r?.index === 0, "control: Fenrir before Daedalus");
}
console.log(`PASS ${checks} Daedalus deck rule cases`);
