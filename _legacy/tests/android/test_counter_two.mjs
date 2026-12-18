import fs from "node:fs";
import assert from "node:assert/strict";
import { MobileDuel } from "./web/duel.js";
const read = (n) =>
    JSON.parse(
      fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url)),
    ),
  meta = read("content"),
  e = await new MobileDuel(meta.cards).init([
    read("engine-data"),
    read("scripts"),
  ]);
const script = `local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_ADJUST) e:SetOperation(function(e) e:Reset() local c=Duel.CreateToken(0,70791313) Duel.SpecialSummon(c,0,0,0,false,false,POS_FACEUP_ATTACK) c:AddCounter(1,2) local s=Duel.CreateToken(0,72302403) Duel.MoveToField(s,0,0,LOCATION_SZONE,POS_FACEUP,true) s:SetTurnCounter(2) end) Duel.RegisterEffect(e,0)`;
try {
  let s = e.start(
    Array(30).fill(70791313),
    Array(30).fill(15025844),
    8000,
    8000,
    5,
    32,
    [],
    [],
    script,
  );
  for (
    let i = 0;
    i < 10 && !s.players[0].spells.some(Boolean) && !s.finished;
    i++
  )
    s = e.respond(e.auto());
  assert.equal(s.players[0].monsters.find(Boolean).counters[1], 2);
  assert.equal(s.players[0].spells.find(Boolean).turnCount, 2);
  assert.deepEqual(e.errors, []);
  console.log(
    "PASS real core Spell Counter query and Swords turn-counter message",
  );
} finally {
  e.destroy();
}
