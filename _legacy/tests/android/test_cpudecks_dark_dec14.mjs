// cpu-decks forum review 2026-12-14 (dark group: Xaddgx's Van'Dalgyon, Sorcerer of Dark Magic, Jinzo - Psycho Voltage and
// Wattkid decks). A Deal with Dark Ruler, Van'Dalgyon, Lighten the Load, Trap Jammer, Metal Reflect Slime, Monster Gate's
// Level 8+ Tribute, Dark Renewal, Divine Wrath, Spell Economics, Sorcerer of Dark Magic's negation, Spellcaster openers,
// Sangan/Witch search plans, the Set-Tribute guard, Magical Scientist's Tribute plans, Legion, Magical Dimension,
// Ectoplasmer, Card of Safe Return, Gold Sarcophagus / Magician of Faith picks, DNA Surgery + Electric Virus, King of the
// Swamp, Marshmallon and Beckoning Light. Each rule for both seats, with a negative and a control case.
//   runtime/ai/node.exe android/test_cpudecks_dark_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
import { dnaSurgeryRace } from "./web/dna-surgery-policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  all = [...meta.cards, ...(meta.tokenCards || [])];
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
  attribute: data[id(name)]?.attribute,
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
    seat = ` (seat ${p})`,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10);
  const set = (name, seq) => card(name, L.SZONE, p, seq, 10),
    up = (name, seq, side = p) => card(name, L.SZONE, side, seq, 1),
    inDeck = (name, seq) => card(name, L.DECK, p, seq, 10),
    inGrave = (name, seq) => card(name, L.GRAVE, p, seq, 1);
  const deckOf = (...names) => [
    ...names.map((n, i) => inDeck(n, i)),
    ...Array.from({ length: 15 }, (_, i) =>
      inDeck("Battle Ox", names.length + i),
    ),
  ];
  const ctx = (mine, theirs, prompt = { to_bp: true }, state = {}) =>
    smartContext(duel(p, mine, theirs, state), p, L, prompt);
  const link = (name, side) => ({
    code: id(name),
    player: side,
    controller: side,
    inactive: false,
    targets: [],
  });
  // 1. A Deal with Dark Ruler resolves whenever a zone is free (it passed all 41 chances); not in the Damage Step.
  {
    const deal = inHand("A Deal with Dark Ruler", 0),
      deck = deckOf("Berserk Dragon");
    ok(
      ctx({ hand: [deal], deck }, { mzone: [] }).activation(deal, false) >= 95,
      "Deal resolves with a free zone" + seat,
    );
    ok(
      ctx({ hand: [deal], deck }, { mzone: [] }, {}, { phase: 32 }).activation(
        deal,
        false,
      ) < 0,
      "not in the Damage Step" + seat,
    );
    const full = [0, 1, 2, 3, 4].map((i) => mon("Battle Ox", p, i));
    ok(
      ctx({ hand: [deal], deck, mzone: full }, { mzone: [] }).activation(
        deal,
        false,
      ) < 0,
      "control: no free zone" + seat,
    );
    // Not Set in Main Phase 1 before a Battle Phase; Main Phase 2 can.
    ok(
      ctx({ hand: [deal], deck }, { mzone: [] }, { to_bp: true }).setAllowed(
        deal,
      ) === false,
      "Deal stays in hand in Main Phase 1" + seat,
    );
    ok(
      ctx(
        { hand: [deal], deck },
        { mzone: [] },
        { to_bp: false },
        { phase: 256 },
      ).setAllowed(deal) !== false,
      "control: Main Phase 2 may Set it" + seat,
    );
  }
  // 2. Van'Dalgyon's own Special Summon from the hand.
  {
    const van = inHand("Van'Dalgyon the Dark Dragon Lord", 0);
    ok(
      ctx({ hand: [van] }, { mzone: [] }).activation(van, true) >= 100,
      "Van'Dalgyon comes out after our Counter Trap" + seat,
    );
    ok(
      ctx(
        {
          hand: [van],
          mzone: [0, 1, 2, 3, 4].map((i) => mon("Battle Ox", p, i)),
        },
        { mzone: [] },
      ).activation(van, true) < 0,
      "control: no free zone" + seat,
    );
    // Kept from discards while a Counter Trap is held or Set.
    const jammer = inHand("Magic Jammer", 1),
      box = inHand("Kuriboh", 2);
    const keep = ctx({ hand: [van, jammer, box] }, { mzone: [] }).handLoss(van),
      plain = ctx({ hand: [van, box] }, { mzone: [] }).handLoss(van);
    ok(keep > plain, "Van'Dalgyon is kept beside a Counter Trap" + seat);
    ok(
      keep > ctx({ hand: [van, jammer, box] }, { mzone: [] }).handLoss(box),
      "Kuriboh goes before Van'Dalgyon" + seat,
    );
  }
  // 3. Lighten the Load never shuffles Van'Dalgyon back; Berserk Dragon (A Deal takes it from the Deck) goes first.
  {
    const ltl = up("Lighten the Load", 0),
      van = inHand("Van'Dalgyon the Dark Dragon Lord", 0),
      berserk = inHand("Berserk Dragon", 1),
      deal = inHand("A Deal with Dark Ruler", 2);
    ok(
      ctx({ szone: [ltl], hand: [van] }, { mzone: [] }).activation(ltl, false) <
        0,
      "Lighten the Load keeps Van'Dalgyon" + seat,
    );
    const t = ctx({ szone: [ltl], hand: [van, berserk, deal] }, { mzone: [] });
    ok(
      t.activation(ltl, false) >= 70,
      "Lighten the Load shuffles Berserk Dragon" + seat,
    );
    ok(
      t.targetScore("Lighten the Load", berserk, {}) >
        t.targetScore("Lighten the Load", van, {}),
      "its pick is Berserk Dragon, not Van'Dalgyon" + seat,
    );
    const cosmo = inHand("Cosmo Queen", 3);
    ok(
      ctx(
        {
          szone: [ltl],
          hand: [cosmo],
          mzone: [mon("Battle Ox", p, 0), mon("Battle Ox", p, 1)],
        },
        { mzone: [] },
      ).activation(ltl, false) < 0,
      "control: a Cosmo Queen we can Tribute Summon now stays" + seat,
    );
  }
  // 4. Trap Jammer answers their Trap only.
  {
    const tj = set("Trap Jammer", 0);
    ok(
      ctx(
        { szone: [tj] },
        { mzone: [] },
        {},
        { player: o, phase: 8, activeChain: [link("Mirror Force", o)] },
      ).activation(tj, true) >= 100,
      "Trap Jammer negates their Trap" + seat,
    );
    ok(
      ctx(
        { szone: [tj] },
        { mzone: [] },
        {},
        { player: o, phase: 8, activeChain: [link("Mirror Force", p)] },
      ).activation(tj, true) < 0,
      "never our own" + seat,
    );
  }
  // 5. Metal Reflect Slime: a wall in their Battle Phase on an empty field, or the last Tribute in our Main Phase 1.
  {
    const slime = set("Metal Reflect Slime", 0);
    ok(
      ctx(
        { szone: [slime] },
        { mzone: [mon("Gemini Elf", o, 0)] },
        {},
        { player: o, phase: 8 },
      ).activation(slime, true) >= 80,
      "Slime walls their attack" + seat,
    );
    ok(
      ctx(
        { szone: [slime], mzone: [mon("Battle Ox", p, 0)] },
        { mzone: [mon("Gemini Elf", o, 0)] },
        {},
        { player: o, phase: 8 },
      ).activation(slime, true) < 0,
      "not beside a monster of ours" + seat,
    );
    const skull = inHand("Summoned Skull", 0);
    ok(
      ctx({ szone: [slime], hand: [skull] }, { mzone: [] }).activation(
        slime,
        false,
      ) >= 75,
      "Slime is the Tribute for Summoned Skull" + seat,
    );
    ok(
      ctx(
        { szone: [slime], hand: [skull] },
        { mzone: [] },
        {},
        { normalSummonTurn: { [p]: 6 } },
      ).activation(slime, false) < 0,
      "not once the Normal Summon is used" + seat,
    );
    ok(
      ctx(
        { szone: [slime], hand: [inHand("Battle Ox", 0)] },
        { mzone: [] },
      ).activation(slime, false) < 0,
      "control: nothing to Tribute it for" + seat,
    );
  }
  // 6. A Level 8+ monster of ours is Tributed first while A Deal with Dark Ruler and Berserk Dragon wait.
  {
    const cosmo = mon("Cosmo Queen", p, 0),
      deal = inHand("A Deal with Dark Ruler", 0);
    ok(
      ctx(
        { mzone: [cosmo], hand: [deal], deck: deckOf("Berserk Dragon") },
        { mzone: [] },
      ).tributeAdj(cosmo) === 8000,
      "Cosmo Queen is paid first for A Deal" + seat,
    );
    ok(
      ctx({ mzone: [cosmo], hand: [deal] }, { mzone: [] }).tributeAdj(cosmo) !==
        8000,
      "not with no Berserk Dragon left" + seat,
    );
    ok(
      ctx(
        { mzone: [cosmo], deck: deckOf("Berserk Dragon") },
        { mzone: [] },
      ).tributeAdj(cosmo) !== 8000,
      "control: no Deal" + seat,
    );
    const gate = inHand("Monster Gate", 1);
    ok(
      ctx(
        { mzone: [cosmo], hand: [deal, gate], deck: deckOf("Berserk Dragon") },
        { mzone: [] },
      ).activation(gate, false) >= 88,
      "Monster Gate Tributes Cosmo Queen for A Deal" + seat,
    );
  }
  // 7. Dark Renewal: their just-Summoned monster for our Spellcaster, a DARK Spellcaster from the Deck to come back.
  {
    const renewal = set("Dark Renewal", 0),
      faith = mon("Magician of Faith", p, 0),
      dm = mon("Dark Magician", p, 1);
    const elf = mon("Gemini Elf", o, 0),
      bewd = mon("Blue-Eyes White Dragon", o, 1),
      deck = deckOf("Dark Magician");
    ok(
      ctx(
        { szone: [renewal], mzone: [faith], deck },
        { mzone: [elf] },
        {},
        { player: o, lastSummoned: [elf] },
      ).activation(renewal, true) >= 90,
      "Magician of Faith for Gemini Elf" + seat,
    );
    ok(
      ctx(
        { szone: [renewal], mzone: [dm], deck },
        { mzone: [elf] },
        {},
        { player: o, lastSummoned: [elf] },
      ).activation(renewal, true) < 0,
      "not Dark Magician for a weaker Gemini Elf" + seat,
    );
    ok(
      ctx(
        { szone: [renewal], mzone: [dm], deck },
        { mzone: [bewd] },
        {},
        { player: o, lastSummoned: [bewd] },
      ).activation(renewal, true) >= 90,
      "control: Dark Magician for Blue-Eyes" + seat,
    );
    const t = ctx(
      { szone: [renewal], mzone: [faith, dm], deck },
      { mzone: [elf, bewd] },
      {},
      { player: o, lastSummoned: [bewd] },
    );
    ok(
      t.targetScore("Dark Renewal", faith, {}) >
        t.targetScore("Dark Renewal", dm, {}),
      "it sends our cheapest Spellcaster" + seat,
    );
    ok(
      t.targetScore("Dark Renewal", bewd, {}) >
        t.targetScore("Dark Renewal", elf, {}),
      "and their best monster" + seat,
    );
  }
  // 8. Divine Wrath with Van'Dalgyon in hand negates any monster effect of theirs.
  {
    const wrath = set("Divine Wrath", 0),
      van = inHand("Van'Dalgyon the Dark Dragon Lord", 0),
      box = inHand("Kuriboh", 1),
      fx = {
        player: o,
        phase: 4,
        effect: { player: o, code: id("Lady Ninja Yae") },
      };
    ok(
      ctx(
        { szone: [wrath], hand: [van, box] },
        { mzone: [] },
        {},
        fx,
      ).activation(wrath, true) >= 96,
      "Divine Wrath for Van'Dalgyon" + seat,
    );
    ok(
      ctx({ szone: [wrath], hand: [van] }, { mzone: [] }, {}, fx).activation(
        wrath,
        true,
      ) < 0,
      "never discarding Van'Dalgyon itself" + seat,
    );
    ok(
      ctx({ szone: [wrath], hand: [box] }, { mzone: [] }, {}, fx).activation(
        wrath,
        true,
      ) < 0,
      "control: no Van'Dalgyon, a weak effect" + seat,
    );
  }
  // 9. Spell Economics first, once; 10. Sorcerer of Dark Magic negates only their Traps.
  {
    const eco = inHand("Spell Economics", 0);
    ok(
      ctx({ hand: [eco] }, { mzone: [] }).activation(eco, false) >= 110,
      "Spell Economics first" + seat,
    );
    ok(
      ctx(
        { hand: [eco], szone: [up("Spell Economics", 0)] },
        { mzone: [] },
      ).activation(eco, false) < 0,
      "not a second one" + seat,
    );
    ok(
      ctx({ hand: [eco] }, { mzone: [] }, {}, { player: o }).activation(
        eco,
        false,
      ) < 0,
      "control: not on their turn" + seat,
    );
    const sorc = mon("Sorcerer of Dark Magic", p, 0);
    ok(
      ctx(
        { mzone: [sorc] },
        { mzone: [] },
        {},
        { player: o, activeChain: [link("Mirror Force", o)] },
      ).activation(sorc, true) >= 100,
      "Sorcerer negates their Mirror Force" + seat,
    );
    ok(
      ctx(
        { mzone: [sorc] },
        { mzone: [] },
        {},
        { player: o, activeChain: [link("Mirror Force", p)] },
      ).activation(sorc, true) < 0,
      "never our own Trap" + seat,
    );
    ok(
      ctx(
        { mzone: [sorc] },
        { mzone: [] },
        {},
        { player: o, activeChain: [link("Raigeki", o)] },
      ).activation(sorc, true) < 0,
      "control: not a Spell" + seat,
    );
  }
  // 11. A Spellcaster goes face-up for Dark Renewal; a Set Marshmallon (Wattkid).
  {
    const peten = inHand("Witch of the Black Forest", 0);
    ok(
      ctx(
        { hand: [peten, inHand("Dark Renewal", 1)] },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).preferSet(peten) === false,
      "Witch face-up beside Dark Renewal" + seat,
    );
    ok(
      ctx({ hand: [peten] }, { mzone: [mon("Gemini Elf", o, 0)] }).preferSet(
        peten,
      ) !== false,
      "control: Set with no Dark Renewal" + seat,
    );
    ok(
      ctx(
        { hand: [peten], szone: [up("Dark Renewal", 0)] },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).preferSet(peten) !== false,
      "not for a Dark Renewal already resolving" + seat,
    );
    const marsh = inHand("Marshmallon", 0);
    ok(
      ctx({ hand: [marsh] }, { mzone: [mon("Gemini Elf", o, 0)] }).preferSet(
        marsh,
      ) === true,
      "Marshmallon is Set" + seat,
    );
  }
  // 12. Sangan / Witch search plans.
  {
    const mof = inDeck("Magician of Faith", 0),
      germ = inDeck("Giant Germ", 1);
    const deck = [
      mof,
      germ,
      inDeck("Giant Germ", 2),
      inDeck("Giant Germ", 3),
      ...Array.from({ length: 10 }, (_, i) => inDeck("Battle Ox", 4 + i)),
    ];
    const withSpell = ctx(
        { deck, grave: [inGrave("Pot of Greed", 0)] },
        { mzone: [] },
      ).targetScore("Witch of the Black Forest", mof, {}),
      noSpell = ctx({ deck }, { mzone: [] }).targetScore(
        "Witch of the Black Forest",
        mof,
        {},
      );
    ok(
      withSpell - noSpell === 1500,
      "Magician of Faith is worth more with a Spell in our GY" + seat,
    );
    const three = ctx({ deck }, { mzone: [] }).targetScore("Sangan", germ, {}),
      one = ctx(
        {
          deck: [
            germ,
            ...Array.from({ length: 10 }, (_, i) => inDeck("Battle Ox", 4 + i)),
          ],
        },
        { mzone: [] },
      ).targetScore("Sangan", germ, {});
    ok(
      three - one === 1000,
      "Giant Germ with 3 copies left counts its copies" + seat,
    );
    const sci = inDeck("Magical Scientist", 0),
      sdeck = [
        sci,
        ...Array.from({ length: 10 }, (_, i) => inDeck("Battle Ox", 1 + i)),
      ];
    ok(
      ctx(
        { deck: sdeck, extra: [card("Flame Swordsman", L.EXTRA, p, 0, 10)] },
        { mzone: [] },
      ).targetScore("Witch of the Black Forest", sci, {}) >
        ctx({ deck: sdeck }, { mzone: [] }).targetScore(
          "Witch of the Black Forest",
          sci,
          {},
        ),
      "Magical Scientist with a Fusion to call" + seat,
    );
  }
  // 13. A face-up Attack Position Tribute that beats their field is not paid to Set a wall.
  {
    const dm = mon("Dark Magician", p, 0),
      madoor = inHand("Neo Aqua Madoor", 0);
    ok(
      ctx(
        { mzone: [dm], hand: [madoor] },
        { mzone: [mon("Gemini Elf", o, 0)] },
        { to_bp: false },
        { phase: 256 },
      ).tributeWorth(madoor, true) === false,
      "no Dark Magician for a Set Neo Aqua Madoor" + seat,
    );
  }
  // 14. Magical Scientist's Fusion pays a Tribute Summon; Legion; Magical Dimension.
  {
    const fusion = card("Flame Swordsman", L.EXTRA, p, 0, 10),
      skull = inHand("Summoned Skull", 0),
      bewd = mon("Blue-Eyes White Dragon", o, 0);
    ok(
      ctx({ hand: [skull], extra: [fusion] }, { mzone: [bewd] }).targetScore(
        "Magical Scientist",
        fusion,
        {},
      ) >= 4000,
      "a Fusion is the Tribute for Summoned Skull" + seat,
    );
    ok(
      ctx(
        { hand: [skull], extra: [fusion] },
        { mzone: [bewd] },
        {},
        { normalSummonTurn: { [p]: 6 } },
      ).targetScore("Magical Scientist", fusion, {}) < 4000,
      "not once the Normal Summon is used" + seat,
    );
    ok(
      ctx(
        { hand: [inHand("Battle Ox", 0)], extra: [fusion] },
        { mzone: [bewd] },
      ).targetScore("Magical Scientist", fusion, {}) < 4000,
      "control: nothing to Tribute it for" + seat,
    );
    const dmDeck = inDeck("Dark Magician", 0),
      madoor = inDeck("Neo Aqua Madoor", 1),
      deck = [
        dmDeck,
        madoor,
        ...Array.from({ length: 10 }, (_, i) => inDeck("Battle Ox", 2 + i)),
      ];
    let t = ctx({ deck, mzone: [mon("Dark Magician", p, 0)] }, { mzone: [] });
    ok(
      t.targetScore("Legion the Fiend Jester", madoor, {}) >
        t.targetScore("Legion the Fiend Jester", dmDeck, {}),
      "Legion takes Madoor beside a face-up Dark Magician" + seat,
    );
    t = ctx({ deck }, { mzone: [] });
    ok(
      t.targetScore("Legion the Fiend Jester", dmDeck, {}) >
        t.targetScore("Legion the Fiend Jester", madoor, {}),
      "control: Dark Magician otherwise" + seat,
    );
    const sci = mon("Magical Scientist", p, 0),
      ox = mon("Battle Ox", p, 1);
    t = ctx({ mzone: [sci, ox], extra: [fusion] }, { mzone: [] });
    ok(
      t.targetScore("Magical Dimension", ox, { cands: [sci, ox] }) >
        t.targetScore("Magical Dimension", sci, { cands: [sci, ox] }),
      "Magical Dimension keeps the Scientist with a Fusion to call" + seat,
    );
    t = ctx({ mzone: [sci, ox] }, { mzone: [] });
    ok(
      t.targetScore("Magical Dimension", sci, { cands: [sci, ox] }) -
        ctx({ mzone: [sci, ox], extra: [fusion] }, { mzone: [] }).targetScore(
          "Magical Dimension",
          sci,
          { cands: [sci, ox] },
        ) ===
        2500,
      "control: with no Fusion the Scientist costs only its value" + seat,
    );
  }
  // 15. Ectoplasmer, Card of Safe Return, Gold Sarcophagus / Magician of Faith picks (Jinzo deck).
  {
    let t;
    const ecto = inHand("Ectoplasmer", 0),
      doll = inHand("Malice Doll of Demise", 1);
    ok(
      ctx({ hand: [ecto, doll] }, { mzone: [] }).activation(ecto, false) >= 75,
      "Ectoplasmer beside a Malice Doll in hand" + seat,
    );
    ok(
      ctx(
        { hand: [ecto, doll], szone: [up("Ectoplasmer", 0, o)] },
        { mzone: [], szone: [up("Ectoplasmer", 0, o)] },
      ).activation(ecto, false) < 0,
      "never a second Ectoplasmer" + seat,
    );
    ok(
      ctx(
        { hand: [ecto], deck: deckOf("Malice Doll of Demise") },
        { mzone: [] },
      ).activation(ecto, false) < 0,
      "control: not for a Malice Doll still in the Deck" + seat,
    );
    ok(
      ctx(
        { hand: [ecto, doll] },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).preferSet(doll) === false,
      "Malice Doll is Summoned face-up beside Ectoplasmer" + seat,
    );
    ok(
      ctx(
        { hand: [doll], szone: [up("Ectoplasmer", 0)] },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).preferSet(doll) === false,
      "and beside a face-up Ectoplasmer" + seat,
    );
    ok(
      ctx(
        { hand: [doll] },
        { mzone: [mon("Blue-Eyes White Dragon", o, 0)] },
      ).preferSet(doll) !== false,
      "control: Set against Blue-Eyes with no Ectoplasmer" + seat,
    );
    const cosr = inHand("Card of Safe Return", 0),
      reborn = inHand("Monster Reborn", 1),
      gy = [inGrave("Jinzo", 0)];
    ok(
      ctx(
        {
          hand: [cosr, reborn],
          grave: gy,
          szone: [up("Card of Safe Return", 0), up("Card of Safe Return", 1)],
        },
        { mzone: [] },
      ).activation(cosr, false) < 0,
      "no third Card of Safe Return" + seat,
    );
    ok(
      ctx(
        {
          hand: [cosr, reborn],
          grave: gy,
          szone: [up("Card of Safe Return", 0)],
        },
        { mzone: [] },
      ).activation(cosr, false) >= 99,
      "control: a second one goes up" + seat,
    );
    const dDoll = inDeck("Malice Doll of Demise", 0),
      dPot = inDeck("Pot of Greed", 1),
      dCosr = inDeck("Card of Safe Return", 2),
      dFus = inDeck("Fusilier Dragon, the Dual-Mode Beast", 3),
      dJinzo = inDeck("Jinzo", 4);
    const deck = [
        dDoll,
        dPot,
        dCosr,
        dFus,
        dJinzo,
        ...Array.from({ length: 10 }, (_, i) => inDeck("Battle Ox", 5 + i)),
      ],
      gs = "Gold Sarcophagus";
    t = ctx({ deck, hand: [inHand("Ectoplasmer", 0)] }, { mzone: [] });
    ok(
      t.targetScore(gs, dDoll, {}) > t.targetScore(gs, dPot, {}),
      "Gold Sarcophagus takes the missing Malice Doll" + seat,
    );
    t = ctx(
      {
        deck,
        hand: [inHand("Ectoplasmer", 0), inHand("Malice Doll of Demise", 1)],
      },
      { mzone: [] },
    );
    ok(
      t.targetScore(gs, dCosr, {}) > t.targetScore(gs, dPot, {}),
      "then Card of Safe Return beside both" + seat,
    );
    t = ctx({ deck }, { mzone: [] });
    ok(
      t.targetScore(gs, dPot, {}) > t.targetScore(gs, dJinzo, {}) &&
        t.targetScore(gs, dJinzo, {}) > t.targetScore(gs, dFus, {}),
      "control: Pot, then Jinzo, never Fusilier first" + seat,
    );
    const gEcto = inGrave("Ectoplasmer", 0),
      gPot = inGrave("Pot of Greed", 1);
    t = ctx(
      { grave: [gEcto, gPot], hand: [inHand("Malice Doll of Demise", 0)] },
      { mzone: [] },
    );
    ok(
      t.targetScore("Magician of Faith", gEcto, {}) >
        t.targetScore("Magician of Faith", gPot, {}),
      "Magician of Faith takes Ectoplasmer back beside a Malice Doll" + seat,
    );
  }
  // 16. Wattkid: DNA Surgery declaring Machine for Electric Virus.
  {
    const dna = set("DNA Surgery", 0),
      virus = inHand("Electric Virus", 0),
      elf = mon("Gemini Elf", o, 0);
    ok(
      ctx({ szone: [dna], hand: [virus] }, { mzone: [elf] }).activation(
        dna,
        false,
      ) >= 85,
      "DNA Surgery opens Gemini Elf to Electric Virus" + seat,
    );
    ok(
      ctx(
        { szone: [dna], hand: [inHand("Kuriboh", 0)] },
        { mzone: [elf] },
      ).activation(dna, false) < 0,
      "not with no Electric Virus" + seat,
    );
    ok(
      ctx(
        { szone: [dna], hand: [virus] },
        { mzone: [mon("Blue-Eyes White Dragon", o, 0)] },
      ).activation(dna, false) < 0,
      "control: a Dragon is already a target" + seat,
    );
    const b = duel(p, { hand: [virus] }, { mzone: [elf] });
    ok(
      dnaSurgeryRace(b, p, L, 0x1ffffff) === 0x20n,
      "DNA Surgery declares Machine with Electric Virus in hand" + seat,
    );
    const c = duel(p, { hand: [inHand("Kuriboh", 0)] }, { mzone: [elf] });
    ok(
      dnaSurgeryRace(c, p, L, 0x1ffffff) !== 0x20n,
      "control: no Machine without it" + seat,
    );
    ok(
      ctx(
        { hand: [virus] },
        { mzone: [mon("Gemini Elf", o, 0, 1, { race: 0x20 })] },
      ).activation(virus, false) >= 95,
      "Electric Virus takes a monster DNA Surgery made a Machine" + seat,
    );
    ok(
      ctx({ hand: [virus] }, { mzone: [elf] }).activation(virus, false) < 0,
      "not a Spellcaster" + seat,
    );
    const kept = duel(
      p,
      {
        hand: [virus, inHand("DNA Surgery", 1)],
        mzone: [mon("Battle Ox", p, 0)],
      },
      { mzone: [] },
    );
    ok(
      kept.keptInHand(virus, p) === true,
      "Electric Virus stays in hand beside DNA Surgery" + seat,
    );
    ok(
      duel(
        p,
        { hand: [virus], mzone: [mon("Battle Ox", p, 0)] },
        { mzone: [] },
      ).keptInHand(virus, p) !== true,
      "control: no DNA Surgery" + seat,
    );
    ok(
      duel(
        p,
        { hand: [virus, inHand("DNA Surgery", 1)] },
        { mzone: [] },
      ).keptInHand(virus, p) !== true,
      "not on an empty field" + seat,
    );
  }
  // 17. King of the Swamp searches Polymerization; Beckoning Light.
  {
    const king = inHand("King of the Swamp", 0),
      deck = deckOf("Polymerization");
    ok(
      ctx({ hand: [king], deck }, { mzone: [] }).activation(king, false) >= 70,
      "King of the Swamp searches Polymerization" + seat,
    );
    ok(
      ctx(
        { hand: [king, inHand("Polymerization", 1)], deck },
        { mzone: [] },
      ).activation(king, false) < 0,
      "not with Polymerization in hand" + seat,
    );
    ok(
      ctx(
        { hand: [king], deck, szone: [set("Polymerization", 0)] },
        { mzone: [] },
      ).activation(king, false) < 0,
      "control: not with one Set" + seat,
    );
    const light = set("Beckoning Light", 0),
      gy = [
        inGrave("Zaborg the Thunder Monarch", 0),
        inGrave("Twin-Headed Thunder Dragon", 1),
      ];
    ok(
      ctx(
        { szone: [light], hand: [inHand("Kuriboh", 0)], grave: gy },
        { mzone: [] },
      ).activation(light, false) >= 80,
      "Beckoning Light trades Kuriboh for Zaborg" + seat,
    );
    ok(
      ctx(
        { szone: [light], hand: [inHand("Kuriboh", 0)], grave: [] },
        { mzone: [] },
      ).activation(light, false) < 0,
      "not with no LIGHT monster in our GY" + seat,
    );
    ok(
      ctx(
        { szone: [light], hand: [inHand("Kuriboh", 0)], grave: gy },
        { mzone: [] },
        {},
        { phase: 256 },
      ).activation(light, true) < 0,
      "control: not in our Main Phase 2" + seat,
    );
  }
}
console.log(`cpu-decks dark group 2026-12-14: ${checks} checks passed`);
