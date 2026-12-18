// Gatling Hex deck review (Araw's "Hex Sealed Gatling Dragon", Discord 2026-11-30): The Dark - Hex-Sealed Fusion fuses
// into Gatling Dragon / Reaper on the Nightmare, never Dark Paladin; Gatling Dragon's coins take our cheapest monsters last;
// Monster Gate; Mystic Tomato and Sangan fetch Hex for a Blowback Dragon; Hex is not Tribute fodder beside Blowback.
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
const HEX = "The Dark - Hex-Sealed Fusion";
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq, side = p) => card(name, L.HAND, side, seq, 10);
  const extra = [
    "Gatling Dragon",
    "Reaper on the Nightmare",
    "Thousand-Eyes Restrict",
    "Dark Paladin",
  ].map((n, i) => card(n, L.EXTRA, p, i, 10));
  const oppHand = [0, 1, 2].map((i) => inHand("Battle Ox", i, o));
  const ctx = (mine, theirs, prompt = { to_bp: true }, state) =>
    smartContext(
      duel(p, { extra, ...mine }, { hand: oppHand, ...theirs }, state),
      p,
      L,
      prompt,
    );
  // 1. Hex fuses into Gatling Dragon with a face-up Blowback Dragon when Gatling's coins have their monsters to hit.
  {
    const hex = mon(HEX, p, 0),
      blow = mon("Blowback Dragon", p, 1),
      foes = { mzone: [mon("Gemini Elf", o, 0), mon("Vorse Raider", o, 1)] };
    ok(
      ctx({ mzone: [hex, blow] }, foes).activation(hex, false) >= 80,
      "Hex + Blowback into Gatling Dragon",
    );
    ok(
      ctx({ mzone: [hex, blow] }, { mzone: [] }).activation(hex, false) < 0,
      "not against an empty field (Blowback and Hex attack directly)",
    );
    ok(
      ctx({ mzone: [hex, blow] }, foes).activation(hex, true) < 0,
      "never in a chain window (it Tributed a Blowback whose coins were resolving)",
    );
    // Blowback Dragon fires its own coins first while its effect is still offered.
    const offered = {
      to_bp: true,
      activates: [
        { code: blow.code, controller: p, location: L.MZONE, sequence: 1 },
      ],
    };
    ok(
      ctx({ mzone: [hex, blow] }, foes, offered).activation(hex, false) < 0,
      "waits for Blowback Dragon's own effect",
    );
    ok(
      ctx({ mzone: [hex, blow] }, foes, {
        to_bp: true,
        activates: [],
      }).activation(hex, false) >= 80,
      "control: Blowback already used",
    );
    // A Set Hex cannot fuse (its effect needs it face-up).
    ok(
      ctx({ mzone: [mon(HEX, p, 0, 10), blow] }, foes).activation(
        mon(HEX, p, 0, 10),
        false,
      ) < 0,
      "not a face-down Hex",
    );
    // Our attacks after the Fusion beat their only monster anyway: Gatling would not fire, so keep both attackers.
    const easy = { mzone: [mon("Mystic Tomato", o, 0)] };
    ok(
      ctx(
        { mzone: [hex, blow, mon("Jinzo", p, 2), mon("Dark Magician", p, 3)] },
        easy,
      ).activation(hex, false) < 0,
      "not when our attacks clear their board anyway",
    );
    // The Extra Deck pick: Gatling Dragon.
    const t = ctx(
      { mzone: [hex, blow] },
      foes,
      {},
      { effect: { code: id(HEX), player: p } },
    );
    ok(
      t.targetScore(HEX, extra[0], {}) > t.targetScore(HEX, extra[1], {}),
      "Hex picks Gatling Dragon",
    );
  }
  // 2. Dark Paladin "Must be Fusion Summoned": Hex never plans it (Dark Magician + Hex does nothing).
  {
    const hex = mon(HEX, p, 0),
      dm = mon("Dark Magician", p, 1);
    ok(
      ctx(
        { mzone: [hex, dm] },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).activation(hex, false) < 0,
      "no Dark Paladin from Hex",
    );
  }
  // 3. Reaper on the Nightmare from Spirit Reaper + Hex when both are walled; not when Hex beats one of their monsters.
  {
    const hex = mon(HEX, p, 0),
      reaper = mon("Spirit Reaper", p, 1, 4);
    ok(
      ctx(
        { mzone: [hex, reaper] },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).activation(hex, false) >= 80,
      "walled: Reaper on the Nightmare",
    );
    ok(
      ctx(
        { mzone: [hex, reaper] },
        { mzone: [mon("Bite Shoes", o, 0)] },
      ).activation(hex, false) < 0,
      "not when Hex beats their monster",
    );
    ok(
      ctx(
        { mzone: [hex, reaper] },
        { mzone: [mon("Gemini Elf", o, 0)], hand: [] },
      ).activation(hex, false) < 0,
      "not when they hold no cards to discard",
    );
    ok(
      ctx(
        { mzone: [hex, reaper] },
        { mzone: [mon("Gemini Elf", o, 0)] },
        { to_bp: false },
      ).activation(hex, false) < 0,
      "not without a Battle Phase",
    );
  }
  // 4. Gatling Dragon's heads past their monsters: our cheapest first, Gatling Dragon itself last; theirs before ours.
  {
    const gat = mon("Gatling Dragon", p, 0),
      token = mon("Sheep Token", p, 1, 4),
      blow = mon("Blowback Dragon", p, 2),
      foe = mon("Gemini Elf", o, 0);
    const t = ctx(
      { mzone: [gat, token, blow] },
      { mzone: [foe] },
      {},
      { effect: { code: id("Gatling Dragon"), player: p } },
    );
    ok(
      t.targetScore("Gatling Dragon", foe, {}) >
        t.targetScore("Gatling Dragon", token, {}),
      "their monster before ours",
    );
    ok(
      t.targetScore("Gatling Dragon", token, {}) >
        t.targetScore("Gatling Dragon", blow, {}),
      "a Sheep Token before Blowback Dragon",
    );
    ok(
      t.targetScore("Gatling Dragon", blow, {}) >
        t.targetScore("Gatling Dragon", gat, {}),
      "Gatling Dragon itself last",
    );
  }
  // 5. Monster Gate: a Sheep Token buys a monster from the Deck; not by Tributing our best monster, nor with a thin Deck.
  {
    const deck = [
      "Jinzo",
      "Blowback Dragon",
      "Dark Magician",
      "Skilled Dark Magician",
      "Breaker the Magical Warrior",
      "Mystic Tomato",
      "Spirit Reaper",
      "Sangan",
      "Pot of Greed",
      "Scapegoat",
      "Heavy Storm",
      "Mirror Force",
    ].map((n, i) => card(n, L.DECK, p, i, 10));
    const gate = inHand("Monster Gate", 0);
    ok(
      ctx(
        { mzone: [mon("Sheep Token", p, 0, 4)], hand: [gate], deck },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).activation(gate, false) >= 0,
      "Monster Gate Tributes a Sheep Token",
    );
    ok(
      ctx(
        { mzone: [mon("Jinzo", p, 0)], hand: [gate], deck },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).activation(gate, false) < 0,
      "not by Tributing Jinzo",
    );
    ok(
      ctx(
        {
          mzone: [mon("Sheep Token", p, 0, 4)],
          hand: [gate],
          deck: deck.slice(0, 6),
        },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).activation(gate, false) < 0,
      "not with 6 cards left in the Deck",
    );
    ok(
      ctx(
        { mzone: [mon("Sheep Token", p, 0, 4)], hand: [gate], deck },
        { mzone: [mon("Gemini Elf", o, 0)] },
        {},
        { player: o },
      ).activation(gate, false) < 0,
      "not in their turn",
    );
  }
  // 6. Mystic Tomato and Sangan fetch Hex beside a face-up Blowback Dragon; otherwise their usual picks.
  {
    const hexD = card(HEX, L.DECK, p, 0, 10),
      sangan = card("Sangan", L.DECK, p, 1, 10),
      tomato = card("Mystic Tomato", L.DECK, p, 2, 10),
      deck = [hexD, sangan, tomato];
    let t = ctx(
      { mzone: [mon("Blowback Dragon", p, 0)], deck },
      { mzone: [mon("Gemini Elf", o, 0)] },
      {},
      { effect: { code: id("Mystic Tomato"), player: p } },
    );
    ok(
      t.targetScore("Mystic Tomato", hexD, {}) >
        t.targetScore("Mystic Tomato", sangan, {}),
      "Tomato: Hex beside Blowback",
    );
    t = ctx(
      { mzone: [mon("Jinzo", p, 0)], deck },
      { mzone: [mon("Gemini Elf", o, 0)] },
      {},
      { effect: { code: id("Mystic Tomato"), player: p } },
    );
    ok(
      t.targetScore("Mystic Tomato", hexD, {}) ===
        t.targetScore("Mystic Tomato", sangan, {}),
      "control: no Blowback, ATK decides as before",
    );
    t = ctx(
      { mzone: [mon("Blowback Dragon", p, 0)], deck },
      { mzone: [] },
      {},
      { effect: { code: id("Sangan"), player: p } },
    );
    ok(
      t.targetScore("Sangan", hexD, {}) > t.targetScore("Sangan", tomato, {}),
      "Sangan: Hex beside Blowback",
    );
    t = ctx(
      { mzone: [mon("Jinzo", p, 0)], deck },
      { mzone: [] },
      {},
      { effect: { code: id("Sangan"), player: p } },
    );
    ok(
      t.targetScore("Sangan", tomato, {}) > t.targetScore("Sangan", hexD, {}),
      "control: no Blowback, Mystic Tomato",
    );
    t = ctx(
      { mzone: [mon("Blowback Dragon", p, 0), mon(HEX, p, 1)], deck },
      { mzone: [] },
      {},
      { effect: { code: id("Sangan"), player: p } },
    );
    ok(
      t.targetScore("Sangan", tomato, {}) > t.targetScore("Sangan", hexD, {}),
      "not a second Hex when one is face-up",
    );
    // Gatling Hex recheck, 2026-11-30 (Araw: Tomato calls "Spirit Reaper for a Tribute next turn, or a Hex if your opponent
    // has no attacks left"). In their Battle Phase with a Gemini Elf still to attack, no Hex (a free hit); once their
    // attacks are spent, Hex beside Blowback; with Blowback in hand instead, Spirit Reaper for its Tribute.
    const reaperD = card("Spirit Reaper", L.DECK, p, 3, 10),
      deck2 = [hexD, sangan, tomato, reaperD];
    const elf = mon("Gemini Elf", o, 0),
      theirBP = {
        player: o,
        phase: 8,
        attackCard: mon("Vorse Raider", o, 1),
        attacksThisTurn: new Map([[`${o}:1`, 1]]),
        effect: { code: id("Mystic Tomato"), player: p },
      };
    t = ctx(
      { mzone: [mon("Blowback Dragon", p, 0)], deck: deck2 },
      { mzone: [elf, mon("Vorse Raider", o, 1)] },
      {},
      theirBP,
    );
    ok(
      t.targetScore("Mystic Tomato", tomato, {}) >
        t.targetScore("Mystic Tomato", hexD, {}),
      "an attacker of theirs to come: no Hex, another Tomato",
    );
    t = ctx(
      { mzone: [mon("Blowback Dragon", p, 0)], deck: deck2 },
      { mzone: [mon("Vorse Raider", o, 1)] },
      {},
      theirBP,
    );
    ok(
      t.targetScore("Mystic Tomato", hexD, {}) >
        t.targetScore("Mystic Tomato", tomato, {}),
      "their attacks spent: Hex beside Blowback",
    );
    t = ctx(
      { hand: [inHand("Blowback Dragon", 0)], deck: deck2 },
      { mzone: [mon("Vorse Raider", o, 1)] },
      {},
      theirBP,
    );
    ok(
      t.targetScore("Mystic Tomato", reaperD, {}) >
        t.targetScore("Mystic Tomato", tomato, {}),
      "Blowback in hand, attacks spent: Spirit Reaper for the Tribute",
    );
    t = ctx(
      { hand: [inHand("Blowback Dragon", 0)], deck: deck2 },
      { mzone: [elf, mon("Vorse Raider", o, 1)] },
      {},
      theirBP,
    );
    ok(
      t.targetScore("Mystic Tomato", tomato, {}) >
        t.targetScore("Mystic Tomato", reaperD, {}),
      "control: an attacker to come, another Tomato",
    );
    t = ctx(
      { hand: [inHand("Jinzo", 0)], deck: [sangan, tomato, reaperD] },
      { mzone: [mon("Vorse Raider", o, 1)] },
      {},
      theirBP,
    );
    ok(
      t.targetScore("Mystic Tomato", tomato, {}) >
        t.targetScore("Mystic Tomato", reaperD, {}),
      "control: no Hex in the deck, ATK decides",
    );
  }
  // 7. A face-up Hex beside Blowback Dragon (or with one in hand) is not cheap Tribute fodder.
  {
    const hex = mon(HEX, p, 0),
      tom = mon("Mystic Tomato", p, 1);
    let t = ctx(
      { mzone: [hex, tom], hand: [inHand("Blowback Dragon", 0)] },
      { mzone: [] },
    );
    ok(
      t.expendable(hex) > t.expendable(tom),
      "Blowback in hand: Tribute Mystic Tomato, keep Hex",
    );
    t = ctx({ mzone: [hex, tom], hand: [inHand("Jinzo", 0)] }, { mzone: [] });
    ok(
      t.expendable(hex) < t.expendable(tom),
      "control: no Blowback, Hex is the cheaper Tribute",
    );
  }
  // 8. The combo line summons Hex face-up beside a face-up Blowback Dragon (it was Set 33 times in 50 duels).
  {
    const hexH = inHand(HEX, 0),
      blow = mon("Blowback Dragon", p, 0),
      foes = { mzone: [mon("Gemini Elf", o, 0), mon("Vorse Raider", o, 1)] };
    const prompt = {
      to_bp: true,
      activates: [],
      summons: [hexH],
      monster_sets: [hexH],
      special_summons: [],
      pos_changes: [],
      spell_sets: [],
    };
    let line = ctx({ mzone: [blow], hand: [hexH] }, foes, prompt).comboChoice(
      () => true,
    );
    ok(
      line && line.id === "hex" && line.start.kind === "summon",
      "summon Hex to fuse with Blowback",
    );
    line = ctx(
      { mzone: [blow], hand: [hexH] },
      { mzone: [] },
      prompt,
    ).comboChoice(() => true);
    ok(!line || line.id !== "hex", "not against an empty field");
    line = ctx(
      { mzone: [mon("Jinzo", p, 0)], hand: [hexH] },
      foes,
      prompt,
    ).comboChoice(() => true);
    ok(!line || line.id !== "hex", "control: no partner on the field");
  }
}
console.log(`PASS ${checks} Gatling Hex deck rule cases for both sides`);
