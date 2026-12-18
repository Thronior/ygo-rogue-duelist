import fs from "node:fs";
import assert from "node:assert/strict";
import { MobileDuel, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const read = (n) =>
    JSON.parse(
      fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url), "utf8"),
    ),
  meta = read("content"),
  data = read("engine-data"),
  id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
for (const p of [0, 1]) {
  const e = new MobileDuel(meta.cards);
  Object.assign(e, {
    data,
    lp: [8000, 8000],
    player: p,
    turn: 4,
    phase: 4,
    activeChain: [],
    battleProtected: [false, false],
    aiModifiers: {
      activeRelics: [[], []],
      statRelics: [[], []],
      spellTrapZones: 5,
    },
  });
  let zones = {};
  e.query = (side, loc) => zones[side + ":" + loc] || [];
  const card = (
    n,
    side = p,
    loc = L.MZONE,
    pos = 1,
    sequence = 0,
    attack = null,
    defense = null,
  ) => ({
    code: id(n),
    controller: side,
    location: loc,
    sequence,
    position: pos,
    attack: attack ?? data[id(n)].attack,
    defense: defense ?? data[id(n)].defense,
    type: data[id(n)].type,
  });
  const put = (side, loc, ...cards) => (zones[side + ":" + loc] = cards);
  const prompt = { to_bp: true, activates: [], summons: [], pos_changes: [] },
    policy = () => smartContext(e, p, L, prompt),
    hand = (...cards) => put(p, L.HAND, ...cards);
  const mask = card("Mask of Brutality", p, L.HAND);
  put(p, L.MZONE, card("Melchid the Four-Face Beast"));
  put(
    1 - p,
    L.MZONE,
    card(
      "La Jinn the Mystical Genie of the Lamp",
      1 - p,
      L.MZONE,
      1,
      0,
      2200,
      1100,
    ),
  );
  put(1 - p, L.SZONE, card("Dust Barrier", 1 - p, L.SZONE, 5));
  hand(mask);
  assert(
    policy().activation(mask) < 0,
    "Do not equip a Normal Monster that is immune to the opponent’s Spells under Dust Barrier",
  );
  put(1 - p, L.SZONE);
  assert(
    policy().activation(mask) >= 0,
    "Use Mask of Brutality when the target is affected and the boost improves combat",
  );
  const ritual = card("Curse of the Masked Beast", p, L.HAND),
    beast = card("The Masked Beast", p, L.HAND);
  hand(ritual, beast);
  put(
    p,
    L.MZONE,
    card("Shinato, King of a Higher Plane", p, L.MZONE, 1, 0, 3500, 3000),
  );
  assert(
    policy().activation(ritual) < 0,
    "Do not replace a stronger Shinato with the weaker vanilla ritual",
  );
  put(
    p,
    L.MZONE,
    card("Summoned Skull", p, L.MZONE, 1, 0, 2500, 1200),
    card("Battle Ox", p, L.MZONE, 1, 1, 1700, 1000),
  );
  assert(
    policy().activation(ritual) >= 0,
    "Allow the ritual when it upgrades a weaker board",
  );
  put(p, L.MZONE);
  put(p, L.HAND, beast);
  put(
    1 - p,
    L.MZONE,
    card("Skilled Dark Magician", 1 - p, L.MZONE, 1, 0, 2450, 2950),
    card("Alpha The Magnet Warrior", 1 - p, L.MZONE, 1, 1, 1950, 2950),
  );
  put(1 - p, L.SZONE, card("Swords of Revealing Light", 1 - p, L.SZONE, 5));
  const pos = policy().position("The Masked Beast", beast);
  assert.equal(
    pos,
    true,
    "Keep the stronger attack stat when an attack lock prevents attacking and no enemy can beat it",
  );
  const rb = card("Raigeki Break", p, L.SZONE, 8);
  put(p, L.SZONE, rb);
  hand(card("Pot of Greed", p, L.HAND), card("Monster Reborn", p, L.HAND));
  put(1 - p, L.MZONE, card("Des Koala", 1 - p, L.MZONE, 8));
  e.phase = 4;
  assert(
    policy().activation(rb, true) < 0,
    "Do not pay Raigeki Break’s discard cost to hit an unknown face-down monster",
  );
  put(1 - p, L.MZONE, card("Blue-Eyes White Dragon", 1 - p, L.MZONE, 1));
  assert(
    policy().activation(rb, true) >= 0,
    "Use Raigeki Break on a high-value visible monster",
  );
  const ordeal = card("Ordeal of a Traveler", p, L.SZONE, 8);
  put(p, L.SZONE, ordeal);
  e.player = p;
  e.phase = 4;
  assert(
    policy().activation(ordeal, true) < 0,
    "Do not chain Ordeal outside the opponent attack window",
  );
  e.player = 1 - p;
  e.phase = 8;
  e.attackCard = card("Vorse Raider", 1 - p, L.MZONE, 1);
  assert(
    policy().activation(ordeal, true) >= 0,
    "Allow Ordeal at the opponent attack declaration when a hand card can be revealed",
  );
  e.attackCard = null;
  e.player = p;
  const slime = card("Metal Reflect Slime", p, L.SZONE, 8);
  put(p, L.SZONE, slime);
  e.phase = 4;
  assert(
    policy().activation(slime, true) < 0,
    "Hold a Trap Monster through unrelated Main Phase chains",
  );
  e.phase = 8;
  assert(
    policy().activation(slime, true) >= 0,
    "Allow a Trap Monster during the Battle Phase",
  );
}
console.log(
  "PASS CPU report regressions: equip immunity, ritual value, attack-lock position, attack-only Ordeal, discard-aware Raigeki Break, and phase-aware Trap Monsters",
);
