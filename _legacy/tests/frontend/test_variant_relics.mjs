import fs from "node:fs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "../../android/web/duel.js";
const root = fileURLToPath(new URL("../../", import.meta.url)),
  read = (n) =>
    JSON.parse(fs.readFileSync(root + "android/web/" + n + ".json", "utf8")),
  meta = read("content"),
  scripts = read("scripts");
assert.ok(
  scripts["c85562745.lua"].includes("re:GetLabel()~=937202"),
  "Dark Room must ignore Damage Echo-tagged damage",
);
const generated = spawnSync(
  root + "python/python.exe",
  [
    "-B",
    "-c",
    "import sys;sys.path.insert(0,'game');import json,variant_relics,passives;print(json.dumps({r[0]:passives.script({'character':0,'artifacts':[r[0]],'round':0,'curses':[]}) for r in variant_relics.ROWS}))",
  ],
  { cwd: root, encoding: "utf8" },
);
assert.equal(generated.status, 0, generated.stderr);
const effects = JSON.parse(generated.stdout),
  card = (n) => {
    let c = meta.cards.find((c) => c.name === n);
    assert.ok(c, n);
    return c;
  },
  normal = card("Giant Soldier of Stone");
const e = await new MobileDuel(meta.cards).init([
  read("engine-data"),
  read("scripts"),
]);
function start(key, body = "") {
  e.destroy();
  const setup = `local x=Effect.GlobalEffect() x:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) x:SetCode(EVENT_PHASE_START|PHASE_DRAW) x:SetOperation(function(x) x:Reset() ${body} end) Duel.RegisterEffect(x,0)`;
  e.start(
    Array(40).fill(normal.id),
    Array(40).fill(normal.id),
    8000,
    8000,
    5,
    123,
    [],
    [],
    effects[key] + "\n" + setup,
  );
  for (let n = 0; n < 100 && e.pending?.type !== M.SELECT_IDLECMD; n++)
    e.respond(e.auto());
  assert.deepEqual(e.errors, [], key);
}
const put = (n, p = 0, v = "c") =>
  `local ${v}=Duel.CreateToken(${p},${card(n).id}) Duel.MoveToField(${v},${p},${p},LOCATION_MZONE,POS_FACEUP_ATTACK,true) `;
try {
  for (const [key, name, boost] of [
    ["swordsman_oath", "Silent Swordsman LV5", 400],
    ["village_banner", "Gemini Elf", 200],
  ]) {
    start(key, put(name) + put(name, 1, "d"));
    assert.equal(
      e.query(0, L.MZONE).find((c) => c?.code === card(name).id).attack,
      card(name).atk + boost,
    );
    assert.equal(
      e.query(1, L.MZONE).find((c) => c?.code === card(name).id).attack,
      card(name).atk,
    );
    console.log("PASS", key, "allied stats and enemy exclusion");
  }
  start(
    "counterweight",
    put("Dark Magician") +
      put("Luster Dragon", 0, "d") +
      "c:EnableCounterPermit(0x1) c:AddCounter(0x1,3)",
  );
  assert.equal(
    e.query(0, L.MZONE).find((c) => c?.code === card("Dark Magician").id)
      .attack,
    2800,
  );
  assert.equal(
    e.query(0, L.MZONE).find((c) => c?.code === card("Luster Dragon").id)
      .attack,
    2200,
  );
  console.log("PASS counterweight: live Spell Counter total boosts all Types");
  start(
    "armory_crest",
    put("Maha Vailo") +
      `local eq=Duel.CreateToken(0,${card("Axe of Despair").id}) Duel.Equip(0,eq,c)`,
  );
  assert.equal(
    e.query(0, L.MZONE).find((c) => c?.code === card("Maha Vailo").id).attack,
    3350,
  );
  console.log("PASS armory_crest equipped monster bonus");
  start("chitin_carapace", put("Petit Moth") + put("Petit Moth", 1, "d"));
  assert.equal(
    e.query(0, L.MZONE).find((c) => c?.code === card("Petit Moth").id).defense,
    card("Petit Moth").defense + 800,
  );
  assert.equal(
    e.query(1, L.MZONE).find((c) => c?.code === card("Petit Moth").id).defense,
    card("Petit Moth").defense,
  );
  console.log("PASS Chitin Carapace");
  start(
    "village_banner",
    put("Giant Soldier of Stone") +
      put("Mechanicalchaser", 0, "d") +
      put("Spear Dragon", 0, "f"),
  );
  assert.equal(
    e
      .query(0, L.MZONE)
      .find((c) => c?.code === card("Giant Soldier of Stone").id).attack,
    1300,
  );
  assert.equal(
    e.query(0, L.MZONE).find((c) => c?.code === card("Mechanicalchaser").id)
      .attack,
    2050,
  );
  assert.equal(
    e.query(0, L.MZONE).find((c) => c?.code === card("Mechanicalchaser").id)
      .defense,
    1000,
  );
  assert.equal(
    e.query(0, L.MZONE).find((c) => c?.code === card("Spear Dragon").id).attack,
    2100,
  );
  console.log(
    "PASS Veteran’s Might: every Level 4 monster, Normal or not; other Levels unaffected",
  );
  start(
    "static_coil",
    "Duel.Damage(1,500,REASON_EFFECT) Duel.Damage(1,500,REASON_EFFECT) Duel.Damage(0,100,REASON_EFFECT)",
  );
  assert.equal(e.lp[1], 6600);
  assert.equal(e.lp[0], 7900);
  console.log(
    "PASS Damage Echo: repeat damage, no recursion or self-damage trigger",
  );
  const singleEcho = effects.static_coil;
  effects.static_coil += "\n" + singleEcho;
  start("static_coil", "Duel.Damage(1,500,REASON_EFFECT)");
  assert.equal(e.lp[1], 7100);
  effects.static_coil = singleEcho;
  console.log("PASS duplicate Damage Echo: no feedback loop");
  const darkRoom = card("Dark Room of Nightmare");
  start(
    "static_coil",
    `local room=Effect.GlobalEffect() room:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) room:SetCode(EVENT_DAMAGE) room:SetLabel(${darkRoom.id})
 room:SetCondition(function(e,tp,eg,ep,ev,re,r,rp) return ep~=tp and (r&REASON_BATTLE)==0 and re and re:GetLabel()~=${darkRoom.id} and re:GetLabel()~=937202 end)
 room:SetOperation(function() Duel.Damage(1,300,REASON_EFFECT) end) Duel.RegisterEffect(room,0) Duel.Damage(1,500,REASON_EFFECT)`,
  );
  assert.equal(e.lp[1], 6800);
  assert.equal(
    e.pending?.type,
    M.SELECT_IDLECMD,
    "Damage Echo must not start a Dark Room damage loop",
  );
  console.log(
    "PASS Damage Echo + Dark Room: echo damage does not retrigger Dark Room",
  );
  start(
    "machine_foundry",
    `for i=1,2 do local c=Duel.CreateToken(0,${card("Gatling Dragon").id}) Duel.SpecialSummon(c,SUMMON_TYPE_FUSION,0,0,true,false,POS_FACEUP_ATTACK) end local c=Duel.CreateToken(0,${card("Gatling Dragon").id}) Duel.SpecialSummon(c,0,0,0,true,false,POS_FACEUP_ATTACK)`,
  );
  assert.equal(e.events.filter((x) => x.kind === "fusion_dividend").length, 2);
  console.log("PASS Fusion Dividend: genuine Fusion Summons only");
  // Exercise the registered condition and operation in the engine with controlled battle-event groups.
  const originalDragon = effects.dragon_triumph;
  effects.dragon_triumph =
    "local dragonEffect local register=Duel.RegisterEffect Duel.RegisterEffect=function(e,p) if e:GetCode()==EVENT_BATTLE_DESTROYING then dragonEffect=e end return register(e,p) end\n" +
    originalDragon +
    "\nDuel.RegisterEffect=register";
  start(
    "dragon_triumph",
    `local function battle(own,dragon,opponent)
 local card={IsControler=function() return own end,IsRace=function() return dragon end,IsStatus=function() return opponent end}
 local group={IsExists=function(self,f) return f(card) end}
 if dragonEffect:GetCondition()(dragonEffect,0,group,0,0,nil,0,0) then dragonEffect:GetOperation()(dragonEffect,0,group,0,0,nil,0,0) end end
 battle(true,true,true) battle(true,true,true) battle(true,false,true) battle(false,true,true) battle(true,true,false)`,
  );
  assert.equal(e.lp[0], 8000);
  assert.equal(e.lp[1], 7000);
  console.log(
    "PASS dragon_triumph: repeat damage; excludes non-Dragons, enemy Dragons and friendly targets",
  );
  start("jar_of_echoes", put("Morphing Jar"));
  assert.equal(
    e.query(0, L.MZONE).find((c) => c?.code === card("Morphing Jar").id)
      .position,
    8,
  );
  assert.equal(e.query(0, L.HAND).length, 6);
  console.log(
    "PASS Jar of Echoes: Standby Phase sets a face-up monster without drawing",
  );
  start(
    "ritual_incense",
    `for i=1,2 do local c=Duel.CreateToken(0,${card("Black Luster Soldier").id}) Duel.SpecialSummon(c,SUMMON_TYPE_RITUAL,0,0,true,false,POS_FACEUP_ATTACK) end`,
  );
  assert.equal(e.query(0, L.HAND).length, 8);
  console.log("PASS Ritual Incense: repeated Ritual Summons each draw");
} finally {
  e.destroy();
}
