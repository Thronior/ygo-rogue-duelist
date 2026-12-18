// Dandylion deck rules (Xaddgx's T2/T3 decks, Discord 2026-12-07; CPU deck review 2026-12-08): The World Tree (activate,
// its 3 options), Foolish Burial (Dandylion first), Gigaplant's Gemini Summon and Special Summon, Vampiric Orchis and
// Des Dendle, Dandylion as the cheapest Tribute/discard, Horn of Heaven with free Tributes, Creature Swap (Attack Position
// Token first, never Thousand-Eyes Restrict, before Share the Pain against a lone monster), Thousand-Eyes Restrict in
// Attack Position.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  all = [...meta.cards, ...meta.tokenCards];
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
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10),
    gy = (name, seq) => card(name, L.GRAVE, p, seq, 5);
  const fluff = (seq, pos = 4) => mon("Fluff Token", p, seq, pos),
    bewd = () => mon("Blue-Eyes White Dragon", o, 0);
  // 1. The World Tree from the hand: one copy at once, even with no attack left; a second waits.
  {
    const tree = inHand("The World Tree", 0);
    ok(
      smartContext(
        duel(p, { mzone: [fluff(0), fluff(1)], hand: [tree] }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).activation(tree, false) >= 0,
      "The World Tree activated with Fluff Tokens up",
    );
    const upTree = card("The World Tree", L.SZONE, p, 0, 1);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [fluff(0)], szone: [upTree], hand: [tree] },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(tree, false) < 0,
      "not a second copy in Main Phase 1",
    );
  }
  // 2. The World Tree's options: destroy a real threat, revive a strong Plant, +400 only when it wins a battle.
  {
    const desc = (k) =>
        String((BigInt(id("The World Tree")) << 20n) | BigInt(k)),
      up = (k) =>
        card("The World Tree", L.SZONE, p, 0, 1, {
          description: desc(k),
          counters: [{ type: 0x18, count: 3 }],
        });
    ok(
      smartContext(
        duel(p, { mzone: [], szone: [up(1)] }, { mzone: [bewd()] }),
        p,
        L,
        { to_bp: true },
      ).activation(up(1), false) >= 90,
      "destroy Blue-Eyes",
    );
    ok(
      smartContext(
        duel(p, { mzone: [], szone: [up(1)] }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).activation(up(1), false) < 0,
      "nothing to destroy",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [], szone: [up(2)], grave: [gy("Gigaplant", 0)] },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(up(2), false) >= 90,
      "revive Gigaplant",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [], szone: [up(2)], grave: [gy("Dandylion", 0)] },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(up(2), false) < 0,
      "not for a 300 ATK Dandylion",
    );
    const lion = mon("Botanical Lion", p, 0, 1, { attack: 1900 });
    ok(
      smartContext(
        duel(
          p,
          { mzone: [lion], szone: [up(0)] },
          { mzone: [mon("Gemini Elf", o, 0, 1, { attack: 2000 })] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(up(0), false) >= 0,
      "+400: 1900 beats 2000",
    );
    ok(
      smartContext(
        duel(p, { mzone: [lion], szone: [up(0)] }, { mzone: [bewd()] }),
        p,
        L,
        { to_bp: true },
      ).activation(up(0), false) < 0,
      "+400 does not beat Blue-Eyes",
    );
    // The idle option carries no position: the face-up Tree on the field decides (its +400 went to their Gigaplant).
    const option = { ...up(0), position: undefined },
      theirPlant = mon("Gigaplant", o, 0);
    ok(
      smartContext(
        duel(p, { mzone: [], szone: [up(0)] }, { mzone: [theirPlant] }),
        p,
        L,
        { to_bp: false },
      ).activation(option, false) < 0,
      "no +400 for their Gigaplant in Main Phase 2",
    );
    ok(
      smartContext(
        duel(p, { mzone: [], szone: [up(1)] }, { mzone: [bewd()] }),
        p,
        L,
        { to_bp: true },
      ).activation({ ...up(1), position: undefined }, false) >= 90,
      "its destroy option, read from the field card",
    );
  }
  // 3. Foolish Burial: Dandylion with room for its Tokens, else a Gigaplant to bring back, else held.
  {
    const fb = inHand("Foolish Burial", 0),
      dl = card("Dandylion", L.DECK, p, 0, 10),
      gp = card("Gigaplant", L.DECK, p, 1, 10),
      deck = [dl, gp];
    ok(
      smartContext(
        duel(p, { mzone: [], hand: [fb], deck }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).activation(fb, false) >= 0,
      "Foolish Burial with Dandylion in the Deck",
    );
    const four = [0, 1, 2, 3].map((s) => mon("Battle Ox", p, s));
    ok(
      smartContext(
        duel(p, { mzone: four, hand: [fb], deck }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).activation(fb, false) < 0,
      "held with no room for Tokens and no revive",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: four, hand: [fb, inHand("Monster Reborn", 1)], deck },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(fb, false) >= 0,
      "Gigaplant for Monster Reborn",
    );
    let t = smartContext(
      duel(
        p,
        { mzone: [], hand: [fb], deck },
        { mzone: [] },
        { effect: { code: id("Foolish Burial"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Foolish Burial", dl, {}) >
        t.targetScore("Foolish Burial", gp, {}),
      "sends Dandylion",
    );
    t = smartContext(
      duel(
        p,
        { mzone: four, hand: [fb], deck },
        { mzone: [] },
        { effect: { code: id("Foolish Burial"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Foolish Burial", gp, {}) >
        t.targetScore("Foolish Burial", dl, {}),
      "no room for Tokens: Gigaplant",
    );
  }
  // 4. Gigaplant: Gemini Summon on the field and its Special Summon, only with a worthwhile Plant or Insect.
  {
    const plant = mon("Gigaplant", p, 0);
    let ctx = smartContext(
      duel(
        p,
        { mzone: [plant], hand: [inHand("Botanical Lion", 0)] },
        { mzone: [] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      ctx.summonScore(plant) >= 100 && ctx.summonUtility(plant),
      "Gemini Summon with Botanical Lion in hand",
    );
    ok(ctx.activation(plant, false) >= 0, "Special Summon Botanical Lion");
    ctx = smartContext(
      duel(
        p,
        {
          mzone: [plant],
          hand: [inHand("Battle Ox", 0)],
          grave: [gy("Dandylion", 0)],
        },
        { mzone: [] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      ctx.summonScore(plant) < 0 && !ctx.summonUtility(plant),
      "no Gemini Summon with nothing to call",
    );
    ok(
      ctx.activation(plant, false) < 0,
      "no Special Summon of a 300 ATK Dandylion",
    );
  }
  // 5. Vampiric Orchis calls Des Dendle; Des Dendle equips to it and never unequips (deck_policy's Union rule).
  {
    const orchis = mon("Vampiric Orchis", p, 0),
      dendle = mon("Des Dendle", p, 1, 4);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [orchis], hand: [inHand("Des Dendle", 0)] },
          { mzone: [] },
        ),
        p,
        L,
      ).activation(orchis, true) >= 0,
      "Orchis calls Des Dendle",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [orchis], hand: [inHand("Battle Ox", 0)] },
          { mzone: [] },
        ),
        p,
        L,
      ).activation(orchis, true) < 0,
      "no Des Dendle in hand",
    );
    ok(
      smartContext(duel(p, { mzone: [orchis, dendle] }, { mzone: [] }), p, L, {
        to_bp: true,
      }).activation(dendle, false) >= 0,
      "Des Dendle equips to Orchis",
    );
    const equipped = card("Des Dendle", L.SZONE, p, 0, 1);
    ok(
      smartContext(
        duel(p, { mzone: [orchis], szone: [equipped] }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).activation(equipped, false) < 0,
      "never unequips",
    );
  }
  // 6. Dandylion is the cheapest Tribute and discard while its Tokens have room.
  {
    const dl = mon("Dandylion", p, 0),
      tok = fluff(1);
    const ctx = smartContext(
      duel(p, { mzone: [dl, tok] }, { mzone: [] }),
      p,
      L,
    );
    ok(
      ctx.expendable(dl) < ctx.expendable(tok),
      "Dandylion Tributed before a Token",
    );
    ok(
      ctx.handLoss(inHand("Dandylion", 0)) <
        ctx.handLoss(inHand("Battle Ox", 1)),
      "Dandylion discarded first",
    );
    const full = smartContext(
      duel(
        p,
        { mzone: [dl, tok, fluff(2), fluff(3), fluff(4)] },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(
      full.expendable(dl) > full.expendable(tok),
      "full field: its Tokens could not come, a Token goes first",
    );
  }
  // 7. Horn of Heaven: a free Tribute (Token, Dandylion) negates a 1400+ monster; a real monster still needs a 2000 one.
  {
    const horn = card("Horn of Heaven", L.SZONE, p, 0, 10),
      elf = mon("Gemini Elf", o, 0, 1, { attack: 1900 });
    const state = { summoningPlayer: o, lastSummoned: [elf], chainDepth: 0 };
    ok(
      smartContext(
        duel(
          p,
          { mzone: [fluff(0)], szone: [horn] },
          { mzone: [elf] },
          { ...state, player: o },
        ),
        p,
        L,
      ).activation(horn, true) >= 0,
      "Fluff Token pays for Gemini Elf",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [mon("Battle Ox", p, 0, 1, { attack: 1000 })],
            szone: [horn],
          },
          { mzone: [elf] },
          { ...state, player: o },
        ),
        p,
        L,
      ).activation(horn, true) < 0,
      "a real monster is not spent on a 1900",
    );
  }
  // 8. Creature Swap: switch a Defense Position Token to Attack first, then give it; never Thousand-Eyes Restrict.
  {
    const swap = inHand("Creature Swap", 0),
      attacker = mon("Botanical Lion", p, 0, 1, { attack: 1900 }),
      tok = fluff(1),
      target = bewd();
    const ctx = smartContext(
      duel(p, { mzone: [attacker, tok], hand: [swap] }, { mzone: [target] }),
      p,
      L,
      { to_bp: true, pos_changes: [tok] },
    );
    ok(ctx.activation(swap, false) < 0, "Swap waits for the Token to switch");
    ok(
      ctx.flipUseful("Fluff Token", tok) === true,
      "the Token switches to Attack Position",
    );
    const atkTok = fluff(1, 1),
      ctx2 = smartContext(
        duel(
          p,
          { mzone: [attacker, atkTok], hand: [swap] },
          { mzone: [target] },
          { effect: { code: id("Creature Swap"), player: p } },
        ),
        p,
        L,
        { to_bp: true },
      );
    ok(ctx2.activation(swap, false) >= 0, "then the Swap");
    ok(
      ctx2.targetScore("Creature Swap", atkTok, {}) >
        ctx2.targetScore("Creature Swap", fluff(2), {}),
      "the Attack Position Token is given",
    );
    const noMove = smartContext(
      duel(p, { mzone: [attacker, tok], hand: [swap] }, { mzone: [target] }),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(
      noMove.activation(swap, false) >= 0,
      "a Token that cannot switch is given as it is",
    );
    const ter = mon("Thousand-Eyes Restrict", p, 2, 1, { attack: 0 });
    ok(
      ctx2.targetScore("Creature Swap", ter, {}) <
        ctx2.targetScore("Creature Swap", mon("Lord Poison", p, 3), {}),
      "never Thousand-Eyes Restrict",
    );
    const both = smartContext(
      duel(
        p,
        { mzone: [atkTok], hand: [swap, inHand("Share the Pain", 1)] },
        { mzone: [target] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      both.activation(swap, false) >
        both.activation(inHand("Share the Pain", 1), false),
      "Swap before Share the Pain against a lone Blue-Eyes",
    );
  }
  // 9. Thousand-Eyes Restrict goes to Attack Position, unless Skill Drain stops its effect.
  {
    ok(
      smartContext(duel(p, { mzone: [] }, { mzone: [bewd()] }), p, L).position(
        "Thousand-Eyes Restrict",
        card("Thousand-Eyes Restrict", L.HAND, p, 0, 10),
      ) === true,
      "Attack Position",
    );
    const drain = card("Skill Drain", L.SZONE, o, 0, 1);
    ok(
      smartContext(
        duel(p, { mzone: [] }, { mzone: [bewd()], szone: [drain] }),
        p,
        L,
      ).position(
        "Thousand-Eyes Restrict",
        card("Thousand-Eyes Restrict", L.HAND, p, 0, 10),
      ) !== true,
      "not under Skill Drain",
    );
  }
  // 10. Thousand-Eyes Restrict waits for a face-up monster while only Set ones are there and its lock idles a monster of ours.
  {
    const ter = mon("Thousand-Eyes Restrict", p, 0, 1, { attack: 0 }),
      lion = mon("Botanical Lion", p, 1, 1, { attack: 1900 }),
      set = mon("Gemini Elf", o, 0, 10);
    ok(
      smartContext(
        duel(p, { mzone: [ter, lion] }, { mzone: [set] }),
        p,
        L,
      ).activation(ter, true) < 0,
      "no 0/0 absorb beside a 1900 Lion",
    );
    ok(
      smartContext(
        duel(p, { mzone: [ter, fluff(1)] }, { mzone: [set] }),
        p,
        L,
      ).activation(ter, true) > 0,
      "beside Tokens only it takes the Set monster",
    );
    ok(
      smartContext(
        duel(p, { mzone: [ter, lion] }, { mzone: [set, bewd()] }),
        p,
        L,
      ).activation(ter, true) > 0,
      "a face-up Blue-Eyes is taken",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [ter, lion] },
          { mzone: [set, mon("Fluff Token", o, 1, 4)] },
        ),
        p,
        L,
      ).activation(ter, true) < 0,
      "a face-up 0/0 Token of theirs is no reason",
    );
  }
}
console.log(`PASS ${checks} Dandylion deck rule cases for both sides`);
