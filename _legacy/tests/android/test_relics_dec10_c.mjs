// Dec 11 fused relic picks, part C (relics_dec10_c.py), run in the real core with the Lua passives.py writes.
// Thousand-Hand Rite: the Ritual Monsters in your Deck are set aside before the opening hands (the relic's own Extra Deck:
// the core sends a Ritual Monster added to the Extra Deck to the Deck), 1 random one is Special Summoned at the start of the
// Duel; Ritual Spells in the hand can Ritual Summon the set-aside ones, banishing hand/GY monsters (GY material is only for
// those summons); each Ritual Monster Special Summoned to your field draws 2. Sudden Death only shows itself in the Duel (its LP and coins are campaign
// rules: tests/game/test_relics_dec10_c.py).
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, B, L } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert.ok(c, n);
    return c.id;
  };
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const scripts = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
base={'curses':[],'challenge_level':0,'character':0}
out={k:passives.script(dict(base,artifacts=[k] if k else []),telemetry=False) for k in ['','thousand_hand_rite','sudden_death']}
out['mirror']=passives.script(dict(base,artifacts=[],curses=['relic_mirror'],mirrored_relics=['thousand_hand_rite']),telemetry=False)
out['unbound']=passives.script(dict(base,artifacts=['thousand_hand_rite','unbound_rite']),telemetry=False)
print(json.dumps(out))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
assert.notEqual(
  scripts.thousand_hand_rite,
  scripts[""],
  "Thousand-Hand Rite has a duel script",
);
assert.notEqual(
  scripts.sudden_death,
  scripts[""],
  "Sudden Death shows itself in the Duel",
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const SOLDIER = id("Black Luster Soldier"),
  RITUAL = id("Black Luster Ritual"),
  EYES = id("Blue-Eyes White Dragon"),
  OX = id("Battle Ox");
const deck = (rituals = 0) =>
  Array.from({ length: 40 }, (_, i) =>
    i < rituals ? SOLDIER : [RITUAL, EYES, OX, OX][i % 4],
  );
// The first time player 0 reaches Main Phase 1: the listed cards go from the Deck to the hand or the GY.
const setup = (
  hand,
  grave,
  late,
) => `do local done=false local m=Effect.GlobalEffect() m:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) m:SetCode(EVENT_PHASE_START|PHASE_MAIN1)
m:SetOperation(function(e) if done or Duel.GetTurnPlayer()~=0 then return end done=true
 local function move(code,toHand) local c=Duel.GetMatchingGroup(function(x) return x:IsCode(code) end,0,LOCATION_DECK,0,nil):GetFirst() if not c then return end
  if toHand then Duel.SendtoHand(c,0,REASON_RULE) else Duel.SendtoGrave(c,REASON_RULE) end end
 ${hand.map((c) => `move(${c},true)`).join(" ")} ${grave.map((c) => `move(${c},false)`).join(" ")} ${late ? `Duel.SendtoHand(Duel.CreateToken(0,${late}),0,REASON_RULE)` : ""} end) Duel.RegisterEffect(m,0) end`;
const count = (loc, code) =>
  e.query(0, loc).filter((c) => c && (code == null || c.code === code)).length;

// Plays player 0's first turn: activates the Ritual Spell once, picks the Ritual Monster from `from` and the material by
// `pick` (location), records what was offered, then ends the turn.
function duel(
  key,
  {
    rituals = 0,
    hand = [],
    grave = [],
    from = 0,
    pick = L.GRAVE,
    late = 0,
  } = {},
) {
  e.start(
    deck(rituals),
    Array(40).fill(OX),
    8000,
    8000,
    5,
    5,
    [],
    [],
    setup(hand, grave, late) + "\n" + scripts[key],
  );
  const out = {
    offered: false,
    activated: false,
    graveOffered: false,
    first: null,
  };
  for (let i = 0; i < 4000 && e.pending && !e.finished && e.turn <= 3; i++) {
    const m = e.pending;
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      if (!out.first)
        out.first = {
          turn: e.turn,
          hand: count(L.HAND),
          field: e
            .query(0, L.MZONE)
            .filter(Boolean)
            .map((c) => c.code),
          deck: count(L.DECK),
          soldiersLeft: count(L.DECK, SOLDIER) + count(L.HAND, SOLDIER),
          extra: e.snapshot().players[0].extra,
          vault: [...(e.riteVault?.[0] || [])],
        };
      const at = (m.activates || []).findIndex((c) => c.code === RITUAL);
      if (at >= 0 && count(L.GRAVE, EYES) + count(L.HAND, EYES) > 0)
        out.offered = true;
      if (
        at >= 0 &&
        !out.activated &&
        out.first.turn === e.turn &&
        count(L.HAND, RITUAL) > 0 &&
        (count(L.GRAVE, EYES) || pick !== L.GRAVE)
      ) {
        out.activated = true;
        out.handBefore = count(L.HAND);
        e.respond({
          type: R.SELECT_IDLECMD,
          action: I.SELECT_ACTIVATE,
          index: at,
        });
        continue;
      }
      if (out.activated && out.after == null) {
        out.after = {
          hand: count(L.HAND),
          soldiers: count(L.MZONE, SOLDIER),
          removed: count(L.REMOVED, EYES),
          grave: count(L.GRAVE, EYES),
          vault: [...(e.riteVault?.[0] || [])],
        };
      }
      e.respond({
        type: R.SELECT_IDLECMD,
        action: m.to_ep ? I.TO_EP : I.TO_BP,
        index: null,
      });
      continue;
    }
    if (m.player === 0 && m.type === M.SELECT_BATTLECMD) {
      e.respond({
        type: R.SELECT_BATTLECMD,
        action: m.to_m2 ? B.TO_M2 : B.TO_EP,
        index: null,
      });
      continue;
    }
    if (
      m.player === 0 &&
      m.type === M.SELECT_CARD &&
      m.selects.some((c) => c.code === SOLDIER)
    ) {
      const at = m.selects.findIndex(
        (c) => c.code === SOLDIER && c.location === from,
      );
      if (at >= 0) {
        e.respond({ type: R.SELECT_CARD, indicies: [at] });
        continue;
      }
    }
    if (
      m.player === 0 &&
      (m.type === M.SELECT_SUM || m.type === M.SELECT_UNSELECT_CARD)
    ) {
      const g =
        m.type === M.SELECT_SUM
          ? m.selects
          : [...(m.selects || m.select_cards || [])];
      if (g.some((c) => c.location === L.GRAVE)) out.graveOffered = true;
      const at = g.findIndex((c) => c.code === EYES && c.location === pick);
      if (at >= 0) {
        e.respond(
          m.type === M.SELECT_SUM
            ? { type: R.SELECT_SUM, indicies: [at] }
            : { type: R.SELECT_UNSELECT_CARD, index: at },
        );
        continue;
      }
    }
    e.respond(e.auto());
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    key + ": no script errors",
  );
  return out;
}

// 1. The start of the Duel: the Ritual Monsters leave the Deck before the opening hands, 1 random one is summoned, it draws 2.
const plain = duel("", { rituals: 2 }),
  rite = duel("thousand_hand_rite", { rituals: 2 });
assert.equal(plain.first.turn, rite.first.turn);
assert.deepEqual(plain.first.field, [], "no relic: nothing on the field");
assert.deepEqual(
  rite.first.field,
  [SOLDIER],
  "Thousand-Hand Rite: 1 Ritual Monster at the start",
);
assert.equal(
  rite.first.soldiersLeft,
  0,
  "no Ritual Monster is left in the Deck or drawn",
);
assert.equal(
  rite.first.hand,
  plain.first.hand + 2,
  "its Special Summon draws 2",
);
assert.equal(
  rite.first.deck,
  plain.first.deck - 2 - 2,
  "2 cards fewer in the Deck, 2 more drawn",
);
// The duel screen sees the waiting copy in the Extra Deck pile (user, Dec 11: "at least make it look like they are in it").
assert.deepEqual(
  rite.first.vault,
  [SOLDIER],
  "the waiting Ritual Monster is reported to the screen",
);
assert.equal(
  rite.first.extra,
  plain.first.extra + 1,
  "the Extra Deck pile counts it",
);
// 2. Black Luster Ritual in the hand Ritual Summons the set-aside copy by banishing Blue-Eyes from the GY.
const extra = duel("thousand_hand_rite", {
  rituals: 2,
  hand: [RITUAL],
  grave: [EYES],
});
assert.ok(
  extra.activated && extra.graveOffered,
  "the GY Blue-Eyes is offered as material",
);
assert.deepEqual(
  [extra.after.soldiers, extra.after.removed, extra.after.grave],
  [2, 1, 0],
  "summoned; Blue-Eyes banished, not left in the GY",
);
assert.deepEqual(
  extra.after.vault,
  [],
  "the summoned copy leaves the Extra Deck pile",
);
assert.equal(
  extra.after.hand,
  extra.handBefore - 1 + 2,
  "the Ritual Spell leaves the hand, the summon draws 2",
);
// 2b. Hand material is banished too.
const fromHand = duel("thousand_hand_rite", {
  rituals: 2,
  hand: [RITUAL, EYES],
  pick: L.HAND,
});
assert.ok(fromHand.activated);
assert.deepEqual(
  [fromHand.after.soldiers, fromHand.after.removed, fromHand.after.grave],
  [2, 1, 0],
  "the hand Blue-Eyes is banished",
);
// 3. Without the relic Black Luster Ritual has nothing to summon and the GY is no material.
const none = duel("", { hand: [RITUAL], grave: [EYES] });
assert.ok(
  !none.activated && !none.graveOffered,
  "no relic: Black Luster Ritual has nothing to summon",
);
// 4. A Ritual Monster that reaches the hand later is Ritual Summoned as usual: GY monsters are no material for it, the
// Tribute goes to the GY (the one set-aside copy was summoned at the start, so only the hand one is offered).
const usual = duel("thousand_hand_rite", {
  rituals: 1,
  hand: [RITUAL, EYES],
  grave: [EYES],
  from: L.HAND,
  pick: L.HAND,
  late: SOLDIER,
});
assert.ok(
  usual.activated && !usual.graveOffered,
  "a hand Ritual Summon never offers the GY",
);
assert.deepEqual(
  [usual.after.soldiers, usual.after.removed, usual.after.grave],
  [2, 0, 2],
  "the Tribute goes to the GY",
);
assert.equal(
  usual.after.hand,
  usual.handBefore - 3 + 2,
  "spell, monster and Tribute leave the hand; the summon still draws 2",
);
// 5. Relic Mirror's copy works for the opponent only: their Ritual Monster is summoned at the start, the player's stay.
e.start(
  deck(2),
  Array.from({ length: 40 }, (_, i) => (i < 2 ? SOLDIER : OX)),
  8000,
  8000,
  5,
  5,
  [],
  [],
  scripts.mirror,
);
for (
  let i = 0;
  i < 400 &&
  e.pending &&
  !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
  i++
)
  e.respond(e.auto());
assert.deepEqual(
  e.errors.filter((x) => String(x).trim()),
  [],
  "mirror: no script errors",
);
assert.deepEqual(
  e
    .query(1, L.MZONE)
    .filter(Boolean)
    .map((c) => c.code),
  [SOLDIER],
  "the opponent's copy summons their Ritual Monster",
);
assert.equal(
  e.query(0, L.MZONE).filter(Boolean).length,
  0,
  "nothing for the player",
);
assert.equal(
  count(L.DECK, SOLDIER) + count(L.HAND, SOLDIER),
  2,
  "the player's Ritual Monsters stay in the Deck",
);
// The client's card lookups for a card outside the Duel (location 0) get an empty list, never a core error.
assert.deepEqual(e.query(0, 0), []);
// 6. With Unbound Rite (user, 2026-12-15: "make it work like contact fusions where you can click special summon in the extra
// deck"): each set-aside card has its own Ritual Summon, an activation the core lists with its code at location 0 (mobile.js
// shows it on the card in the Extra Deck pile). Without Unbound Rite there is none.
function firstIdle(key, rituals) {
  e.start(
    deck(rituals),
    Array(40).fill(OX),
    8000,
    8000,
    5,
    5,
    [],
    [],
    scripts[key],
  );
  for (
    let i = 0;
    i < 400 &&
    e.pending &&
    !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
    i++
  )
    e.respond(e.auto());
  return e.pending;
}
const riteEntries = (m) =>
  (m.activates || [])
    .map((c, index) => ({ c, index }))
    .filter((x) => x.c.location === 0 && Number(x.c.description) === 1171);
assert.equal(
  riteEntries(firstIdle("thousand_hand_rite", 3)).length,
  0,
  "Thousand-Hand Rite alone: no Ritual Summon of its own",
);
let m = firstIdle("unbound", 3);
const vaultBefore = [...e.riteVault[0]],
  fieldBefore = count(L.MZONE, SOLDIER);
assert.deepEqual(
  riteEntries(m).map((x) => x.c.code),
  vaultBefore,
  "Unbound Rite: one Ritual Summon per set-aside card",
);
e.respond({
  type: R.SELECT_IDLECMD,
  action: I.SELECT_ACTIVATE,
  index: riteEntries(m)[0].index,
});
for (
  let i = 0;
  i < 400 &&
  e.pending &&
  !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
  i++
)
  e.respond(e.auto());
assert.deepEqual(
  e.errors.filter((x) => String(x).trim()),
  [],
  "Unbound Rite + Thousand-Hand Rite: no script errors",
);
assert.equal(
  e.riteVault[0].length,
  vaultBefore.length - 1,
  "the summoned card leaves the Extra Deck pile",
);
assert.equal(
  count(L.MZONE, SOLDIER) + count(L.GRAVE, SOLDIER) + count(L.REMOVED, SOLDIER),
  fieldBefore + 1,
  "one more Black Luster Soldier is out of the Extra Deck pile",
);
assert.ok(
  e.query(0, L.MZONE).some((c) => c?.code === SOLDIER),
  "it is on the field",
);
// Its Ritual Spells summon a set-aside card with no material at all.
const free = duel("unbound", { rituals: 2, hand: [RITUAL], pick: L.HAND });
assert.ok(
  free.activated,
  "Unbound Rite: Black Luster Ritual is activated with no material needed",
);
assert.deepEqual(
  [free.after.soldiers, free.after.removed, free.after.grave],
  [2, 0, 0],
  "summoned from the Extra Deck pile, nothing Tributed or banished",
);
// 7. Sudden Death runs without errors.
duel("sudden_death");
console.log(
  "PASS Thousand-Hand Rite in the real core: Ritual Monsters set aside before the opening hands, start-of-Duel summon + draw 2, Ritual Spells summon the set-aside ones banishing hand/GY material, hand Ritual Summons unchanged, Relic Mirror copy, Unbound Rite Extra Deck Ritual Summon and free Ritual Spells; Sudden Death script runs",
);
