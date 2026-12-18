// Randomized summon Spells cannot be activated when they could not Summon (ManDeDeDe, Discord #feedback Dec 14: "able
// to activate this card from hand while having a full field", a randomized "Gravity Axe - Grarl" Normal Spell: "You can
// Special Summon 1 DARK Spellcaster monster from your Deck or GY."). Official rule, as Monster Reborn or Ancient Rules: a
// card whose effect Special Summons needs a usable Main Monster Zone and a monster it can Summon to be activated; a
// Tribute cost empties a zone first, so that card still can (real cards: Duel.GetMZoneCount / "ft>-1").
// Real duels in the engine (ocgcore + the generated Lua + data/randomizer/randomizer.lua); the cards come from
// tests/game/test_randomizer_full_field_dec15.py --engine-cards. A Standby Phase script puts the Spell in the hand and fills
// the Monster Zones; at the first Main Phase the Spell must (or must not) be offered, and when used it must Summon.
//   runtime/ai/node.exe tests/frontend/test_randomizer_full_field_dec15.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, L, I } from "../../android/web/engine.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "android", "web");
const readJson = (file) =>
  JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
const file = path.join(
  os.tmpdir(),
  `randomizer-full-field-${process.pid}.json`,
);
execFileSync(
  path.join(ROOT, "python", "python.exe"),
  [
    "-B",
    path.join(ROOT, "tests", "game", "test_randomizer_full_field_dec15.py"),
    "--engine-cards",
    file,
  ],
  { stdio: "inherit" },
);
const cards = readJson(file);
fs.rmSync(file, { force: true });
const byCase = Object.fromEntries(cards.map((g) => [g.case, g.card]));

const meta = readJson(path.join(WEB, "content.json"));
const data = readJson(path.join(WEB, "engine-data.json"));
const scripts = readJson(path.join(WEB, "scripts.json"));
scripts["randomizer.lua"] = fs.readFileSync(
  path.join(ROOT, "data", "randomizer", "randomizer.lua"),
  "utf8",
);
for (const { card, script } of cards) {
  data[card.id] = card.data;
  scripts[`c${card.id}.lua`] = script;
}
const engine = await new MobileDuel([
  ...meta.cards,
  ...(meta.tokenCards || []),
  ...cards.map((g) => g.card),
]).init([data, scripts]);

const DARK_MAGICIAN = 46986414;
const FILLER = meta.cards.find(
  (c) =>
    c.data &&
    c.data.type === 0x11 &&
    c.level <= 4 &&
    c.id !== DARK_MAGICIAN &&
    c.data.race !== 2,
).id; // a Normal Monster that is not a DARK Spellcaster
const opponent = Array(40).fill(FILLER);
// Standby Phase of turn 1: the Spell to the hand, `field` fillers from the Deck to the Monster Zones.
const setup = (spell, field) => `-- SHADOW_RUN_RNG 2
do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCountLimit(1)
e:SetOperation(function()
 local sp=Duel.GetFirstMatchingCard(function(c) return c:IsCode(${spell}) end,0,LOCATION_DECK,0,nil)
 if sp then Duel.SendtoHand(sp,nil,REASON_RULE) end
 local n=${field}
 for tc in Duel.GetMatchingGroup(function(c) return c:IsCode(${FILLER}) end,0,LOCATION_DECK,0,nil):Iter() do
  if n<=0 then break end
  Duel.MoveToField(tc,0,0,LOCATION_MZONE,POS_FACEUP_ATTACK,true) n=n-1
 end
end) Duel.RegisterEffect(e,0) end`;

const fails = [];
function play(name, spell, { field, casters, offered: want, summons }) {
  engine.errors.length = 0;
  const deck = [spell.id, ...Array(casters).fill(DARK_MAGICIAN)];
  while (deck.length < 40) deck.push(FILLER);
  let state = engine.start(
    deck,
    opponent,
    8000,
    8000,
    0,
    7,
    [],
    [],
    setup(spell.id, field),
    0,
  );
  let offered = null,
    asked = false,
    steps = 0;
  while (!state.finished && steps++ < 400 && offered === null) {
    const m = engine.pending;
    let response = null;
    if (m.type === M.SELECT_IDLECMD && m.player === 0 && state.turn <= 2) {
      const zones = engine.query(0, L.MZONE).filter(Boolean).length;
      if (!engine.query(0, L.HAND).some((c) => c?.code === spell.id)) {
        fails.push(`${name}: the Spell never reached the hand`);
        return;
      }
      if (zones !== field) {
        fails.push(
          `${name}: ${zones} monsters on the field, expected ${field}`,
        );
        return;
      }
      const i = m.activates.findIndex((c) => c.code === spell.id);
      offered = i >= 0;
      if (offered)
        response = {
          type: R.SELECT_IDLECMD,
          action: I.SELECT_ACTIVATE,
          index: i,
        };
    }
    state = engine.respond(response || engine.auto());
  }
  for (
    let i = 0;
    i < 80 &&
    engine.pending &&
    !(engine.pending.type === M.SELECT_IDLECMD && engine.pending.player === 0);
    i++
  ) {
    const m = engine.pending;
    if (
      (m.type === M.SELECT_YESNO || m.type === M.SELECT_EFFECTYN) &&
      m.player === 0
    )
      asked = true;
    state = engine.respond(engine.auto());
  }
  const casterOut = engine
    .query(0, L.MZONE)
    .some((c) => c?.code === DARK_MAGICIAN);
  console.log(
    `${name}: offered ${offered}${offered ? `, Dark Magician on the field ${casterOut}, asked yes/no ${asked}` : ""}`,
  );
  if (offered !== want)
    fails.push(`${name}: offered ${offered}, expected ${want}`);
  if (want && summons && !casterOut)
    fails.push(`${name}: activated, but nothing was Special Summoned`);
  if (want && summons && asked)
    fails.push(
      `${name}: the Summon is the whole effect, yet it asked again as it resolved`,
    );
  if (engine.errors.length)
    fails.push(`${name}: Lua errors ${engine.errors.slice(0, 2).join(" | ")}`);
}

const reported = byCase.optional;
console.log(`reported card: ${reported.desc}`);
play("full field (the report)", reported, {
  field: 5,
  casters: 3,
  offered: false,
});
play("one free zone", reported, {
  field: 4,
  casters: 3,
  offered: true,
  summons: true,
});
play("no DARK Spellcaster in the Deck or GY", reported, {
  field: 0,
  casters: 0,
  offered: false,
});
console.log(`any number: ${byCase.any.desc}`);
play('"any number of", full field', byCase.any, {
  field: 5,
  casters: 3,
  offered: false,
});
play('"any number of", free zones', byCase.any, {
  field: 2,
  casters: 3,
  offered: true,
  summons: true,
});
console.log(`Tribute cost: ${byCase.tribute.desc}`);
play("Tribute cost, full field", byCase.tribute, {
  field: 5,
  casters: 3,
  offered: true,
  summons: true,
});
engine.destroy?.();
for (const f of fails) console.log("FAIL", f);
if (fails.length) process.exit(1);
console.log(
  "PASS: randomized summon Spells need a free zone (or a Tribute that empties one) and a monster to be activated",
);
