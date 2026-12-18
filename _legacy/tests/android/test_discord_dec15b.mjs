// Discord review Dec 15 (after v0.2.62, export 20261215T110616-14992).
// real birb: two Steel Scorpions asked "Activate · Steel Scorpion" twice at every End Phase, from the Graveyard, long after the
// monsters that attacked them were gone.
//  1. card-scripts/official/c13599884.lua drops attackers that left the field before its End Phase check (upstream only
//     prunes its group on a custom event nobody raises, so the stale group kept the trigger alive for the whole duel).
//  2. duel-presentation.js: several forced triggers of one card with the same effect text, all off the board, have no order
//     to pick; the first goes (the player is never asked).
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import {
  automaticChainResponse,
  mandatoryChainResponse,
} from "./web/duel-presentation.js";

const R = { SELECT_CHAIN: 8 };
const prompt = (selects, forced = true) => ({
  type: M.SELECT_CHAIN,
  player: 0,
  forced,
  spe_count: 0,
  selects,
});
const scorpion = (location, extra = {}) => ({
  code: 13599884,
  controller: 0,
  location,
  sequence: 0,
  position: 5,
  description: "0",
  client_mode: 1,
  ...extra,
});

// 2. The presentation rule.
{
  const grave = prompt([
    scorpion(16, { sequence: 1 }),
    scorpion(16, { sequence: 0 }),
  ]);
  assert.deepEqual(
    automaticChainResponse(grave, false, M, R),
    { type: 8, index: 0 },
    "two identical Graveyard triggers are answered",
  );
  assert.deepEqual(
    mandatoryChainResponse(grave),
    { type: 8, index: 0 },
    "Cancel on that window picks the first too",
  );
  assert.equal(
    automaticChainResponse(
      prompt([scorpion(4), scorpion(4, { sequence: 1 })]),
      false,
      M,
      R,
    ),
    null,
    "cards on the field keep their choice",
  );
  assert.equal(
    automaticChainResponse(
      prompt([scorpion(16), scorpion(16, { code: 13599885 })]),
      false,
      M,
      R,
    ),
    null,
    "different cards keep their choice",
  );
  assert.equal(
    automaticChainResponse(
      prompt([scorpion(16), scorpion(16, { description: "1" })]),
      false,
      M,
      R,
    ),
    null,
    "different effects keep their choice",
  );
  assert.equal(
    automaticChainResponse(
      prompt([scorpion(16), scorpion(16)], false),
      false,
      M,
      R,
    ),
    null,
    "an optional window is not touched",
  );
}

// 1. The script, in a real duel: P1's two Skull Servants attack P0's two Steel Scorpions and are destroyed on the third count
// (turn 6); from then on the Scorpions have nothing to do and must not trigger at any End Phase.
{
  const root = fileURLToPath(new URL("../", import.meta.url)),
    json = (p) =>
      JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
  const meta = json("android/web/content.json"),
    data = json("android/web/engine-data.json"),
    scripts = json("android/web/scripts.json");
  assert.match(
    scripts["c13599884.lua"],
    /function s\.endcon/,
    "run tools/card_scripts.py: the Steel Scorpion override is not in scripts.json",
  );
  const cards = [...meta.cards, ...(meta.tokenCards || [])],
    id = (n) => cards.find((c) => c.name === n).id;
  const duel = await new MobileDuel(cards).init([data, scripts]);
  const add = (n, p, loc, pos, seq = 0) =>
    `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  s +=
    add("Steel Scorpion", 0, "MZONE", "FACEUP_ATTACK", 0) +
    add("Steel Scorpion", 0, "MZONE", "FACEUP_ATTACK", 1) +
    add("Skull Servant", 1, "MZONE", "FACEUP_ATTACK", 0) +
    add("Skull Servant", 1, "MZONE", "FACEUP_ATTACK", 1);
  s += "Debug.ReloadFieldEnd()\n";
  duel.start([], [], 8000, 8000, 0, 7, [], [], s, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
  let scorpionPrompts = 0,
    earlyPrompts = 0,
    attacks = 0;
  for (
    let i = 0;
    i < 600 && duel.pending && !duel.finished && duel.turn < 10;
    i++
  ) {
    const m = duel.pending;
    let r;
    if (m.type === M.SELECT_CHAIN) {
      if (m.selects?.some((c) => c.code === 13599884)) {
        if (duel.turn >= 7) scorpionPrompts++;
        else earlyPrompts++;
      }
      r = { type: 8, index: m.forced ? 0 : null };
    } else if (m.type === M.SELECT_IDLECMD)
      r = {
        type: 1,
        action: m.player === 1 && duel.turn === 2 ? 6 : 7,
        index: null,
      };
    else if (m.type === M.SELECT_BATTLECMD) {
      const a = duel.choices(m).find((c) => /^Attack/.test(c.label));
      if (a) attacks++;
      r = a ? a.response : { type: 0, action: 3, index: null };
    } else r = duel.auto(m);
    duel.respond(r);
  }
  assert.ok(attacks >= 1, "the attackers attacked the Scorpions");
  assert.ok(duel.turn >= 9, "the duel went on past several End Phases");
  assert.ok(
    earlyPrompts > 0,
    "while the counter runs the Scorpions still trigger (the card works)",
  );
  assert.equal(
    duel.query(1, L.MZONE).filter(Boolean).length,
    0,
    "the attackers were destroyed on the third count",
  );
  assert.equal(
    scorpionPrompts,
    0,
    "no Steel Scorpion prompt after the attackers are gone (before the fix: one at every End Phase, forever)",
  );
}
console.log("discord dec15b: ok");
