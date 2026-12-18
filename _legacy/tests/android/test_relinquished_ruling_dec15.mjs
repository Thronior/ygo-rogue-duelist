// Relinquished ruling (Discord review Dec 15; user "Yes, fix it"). Official OCG Q&A: when Relinquished (or Thousand-Eyes
// Restrict) equips a monster, its ATK/DEF *become* that monster's at that moment, replacing changes applied before it
// (Slifer the Sky Dragon's -2000 on the summon); changes applied after it still count (an equip played later).
// Upstream EDOPro sets them with a continuous SET_ATTACK that keeps every earlier change, so Relinquished summoned into
// Slifer and equipped with Masked Dragon (1400/1100) showed 0 ATK. card-scripts/official/c64631466.lua, c63519819.lua and
// the GOAT copies register the "become" when the monster is equipped (SET_ATTACK_FINAL, newest timestamp) instead.
// Real duels: Monster Reborn revives the monster into Slifer, it loses 2000, equips Masked Dragon, then Axe of Despair.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";

const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
for (const f of ["c64631466.lua", "c63519819.lua"])
  assert.match(
    scripts[f] || "",
    /function s\.setstats/,
    `run tools/card_scripts.py: the ${f} override is not in scripts.json`,
  );
for (const f of [
  "official/c64631466.lua",
  "official/c63519819.lua",
  "goat/c504700106.lua",
  "goat/c504700102.lua",
]) {
  const s = fs.readFileSync(root + "card-scripts/" + f, "utf8");
  assert.match(s, /s\.setstats\(c\)/, `${f}: the equip registers the "become"`);
  assert.doesNotMatch(
    s,
    /SetCode\(EFFECT_SET_ATTACK\)/,
    `${f}: the continuous SET_ATTACK is gone`,
  );
}
const cards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = cards.find((c) => c.name === n);
    assert.ok(c, n);
    return c.id;
  };
let checks = 0;
const eq = (a, b, msg) => {
  assert.equal(a, b, msg);
  checks++;
};

const upstream = (f) =>
  fs.readFileSync(root + "third_party/CardScripts/official/" + f, "utf8");
const FILE = {
  Relinquished: "c64631466.lua",
  "Thousand-Eyes Restrict": "c63519819.lua",
};
async function play(monster, { slifer = true, axe = true, old = false } = {}) {
  // old: upstream's script, to show Slifer's -2000 really applies (it stayed on top of the equipped stats before the fix).
  const duel = await new MobileDuel(cards).init([
    data,
    old ? { ...scripts, [FILE[monster]]: upstream(FILE[monster]) } : scripts,
  ]);
  const add = (n, p, loc, pos, seq = 0, proc = false) =>
    `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos},${proc})\n`;
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  s +=
    add(monster, 0, "GRAVE", "FACEUP", 0, true) +
    add("Monster Reborn", 0, "HAND", "FACEDOWN") +
    add("Axe of Despair", 0, "HAND", "FACEDOWN", 1);
  if (slifer)
    s += add("Slifer the Sky Dragon", 1, "MZONE", "FACEUP_ATTACK", 0, true);
  s += add("Masked Dragon", 1, "MZONE", "FACEUP_ATTACK", 2);
  s += "Debug.ReloadFieldEnd()\n";
  duel.start([], [], 8000, 8000, 0, 7, [], [], s, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
  const mine = () =>
    duel.query(0, L.MZONE).find((c) => c && c.code === id(monster));
  const plan = [
    /Monster Reborn/,
    new RegExp(monster),
    ...(axe ? [/Axe of Despair/] : []),
  ];
  const seen = {};
  let step = 0;
  const want = {
    [M.SELECT_CARD]: [monster, "Masked Dragon"],
    [M.SELECT_POSITION]: ["Face-up attack"],
  };
  for (
    let i = 0;
    i < 300 && duel.pending && !duel.finished && duel.turn === 1;
    i++
  ) {
    const m = duel.pending;
    let r = null;
    // The open window right after the summon: no response, so the equip happens on the next idle step.
    if (m.player === 0 && m.type === M.SELECT_CHAIN) {
      duel.respond(
        duel.choices(m).find((a) => /Do not/.test(a.label))?.response ||
          duel.auto(m),
      );
      continue;
    }
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      const c = mine();
      if (step === 1) seen.summoned = c && { atk: c.attack, def: c.defense };
      if (step === 2) seen.equipped = c && { atk: c.attack, def: c.defense };
      if (step === 3) seen.boosted = c && { atk: c.attack, def: c.defense };
      const pick =
        plan[step] &&
        duel
          .choices(m)
          .find((a) => /^Activate/.test(a.label) && plan[step].test(a.label));
      r = pick
        ? pick.response
        : duel.choices(m).find((a) => /End (Turn|Phase)/i.test(a.label))
            ?.response;
      step += pick ? 1 : 0;
      if (!pick) step = 99;
    } else if (m.player === 0 && want[m.type]) {
      const list = duel.choices(m);
      const pick = want[m.type]
        .map((n) => list.find((a) => a.label.includes(n)))
        .find(Boolean);
      r = pick?.response;
    }
    duel.respond(r || duel.auto(m));
    if (step === 99) break;
  }
  assert.deepEqual(duel.errors || [], [], "no script errors");
  duel.destroy();
  return seen;
}

for (const monster of ["Relinquished", "Thousand-Eyes Restrict"]) {
  const run = await play(monster);
  eq(run.summoned?.atk, 0, `${monster}: revived into Slifer, 0 ATK (0 - 2000)`);
  eq(
    run.equipped?.atk,
    1400,
    `${monster}: equipping Masked Dragon makes its ATK 1400; Slifer's earlier -2000 is replaced (before the fix: 0)`,
  );
  eq(run.equipped?.def, 1100, `${monster}: and its DEF 1100`);
  eq(
    run.boosted?.atk,
    2400,
    `${monster}: Axe of Despair played after the equip still adds 1000`,
  );
  const before = await play(monster, { old: true, axe: false });
  eq(
    before.equipped?.atk,
    0,
    `${monster}: upstream's script kept Slifer's -2000 on top of the equipped 1400 (the reported 0)`,
  );
  const plain = await play(monster, { slifer: false, axe: false });
  eq(
    plain.equipped?.atk,
    1400,
    `${monster}: without Slifer it is 1400 as before`,
  );
}
console.log(`relinquished ruling dec15: ok (${checks} checks)`);
