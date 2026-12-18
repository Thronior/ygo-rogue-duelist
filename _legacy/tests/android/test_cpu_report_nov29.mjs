// CPU mistakes from the outside network benchmark of 2026-11-28 (2,450 Tier 3 duels through tools/edopro_ai_bridge.mjs,
// checked against our engine on 2026-11-29), and the bridge fix behind most of its other flags.
// - Elegant Egotist stayed in hand beside a face-up Harpie Lady 2, or with only the opponent's Harpie Lady 1 face-up.
// - Silent Swordsman LV5 (unaffected by the opponent's Spells) did not attack under their Messenger of Peace, and a face-up
//   Silent Swordsman LV7 (negates every Spell on the field) did not free the other monsters either.
// - The bridge read card details from the stale data/cards.json, which lacks Monster Reborn 83764718 and 141 more cards.
// - The hidden-attack guess count is per seat and starts at 0 each duel.
// - A Tribute Set gave up the Labyrinth Wall already on the field for another one (0 ATK read as the weakest Tribute).
// Each rule runs for both seats; each has a control case.
import fs from "node:fs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  cards = [...meta.cards, ...(meta.tokenCards || [])];
const duel = await new MobileDuel(cards).init([
  json("android/web/engine-data.json"),
  json("android/web/scripts.json"),
]);
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};

const id = (n) => {
  const c = cards.find((c) => c.name === n);
  assert(c, n);
  return c.id;
};
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body, lp) => {
  let s =
    `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,${lp[0]},0,0)\nDebug.SetPlayerInfo(1,${lp[1]},0,0)\n` +
    body;
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + "Debug.ReloadFieldEnd()\n";
};
const pass = (m) =>
  m.type === M.SELECT_IDLECMD
    ? { type: 1, action: 7, index: null }
    : m.type === M.SELECT_CHAIN
      ? { type: 8, index: null }
      : m.type === M.SELECT_BATTLECMD
        ? { type: 0, action: 3, index: null }
        : duel.auto();
// The seat `cpu` plays with the CPU policy; the other seat passes. Returns what the CPU activated and attacked with.
function play(body, { cpu = 1, lp = [8000, 8000], turns = 4 } = {}) {
  duel.start([], [], lp[0], lp[1], 0, 7, [], [], field(body, lp), 0);
  duel.core.startDuel(duel.h);
  duel.advance();
  const did = [];
  const seen = duel.onMessage.bind(duel);
  duel.onMessage = (m) => {
    if (m.type === M.CHAINING) did.push(["chain", duel.name(m.code)]);
    if (m.type === M.ATTACK) {
      const c = m.card,
        f = c && duel.query(c.controller, c.location)[c.sequence];
      did.push(["attack", duel.name(f?.code), c?.controller]);
    }
    return seen(m);
  };
  try {
    for (
      let n = 0;
      n < 400 && duel.pending && !duel.finished && duel.turn < turns;
      n++
    ) {
      const m = duel.pending;
      const r = m.player === cpu ? duel.auto(m) : pass(m);
      if (m.player === cpu && m.type === M.SELECT_TRIBUTE)
        did.push([
          "tribute",
          ...r.indicies.map((i) => duel.name(m.selects[i].code)),
        ]);
      duel.respond(r);
    }
  } finally {
    duel.onMessage = seen;
  }
  return {
    chained: (n) => did.some((x) => x[0] === "chain" && x[1] === n),
    attacked: (n) =>
      did.some((x) => x[0] === "attack" && x[1] === n && x[2] === cpu),
    tributed: (n) => did.some((x) => x[0] === "tribute" && x.includes(n)),
    own: () =>
      duel
        .query(cpu, L.MZONE)
        .filter(Boolean)
        .map((c) => duel.name(c.code)),
    did,
  };
}

for (const cpu of [0, 1]) {
  const o = 1 - cpu,
    seat = `(CPU seat ${cpu})`;
  // Elegant Egotist: answers 211/236 (own Harpie Lady 2) and 190 (only the opponent's Harpie Lady 1 face-up).
  {
    const deck = add("Harpie Lady Sisters", cpu, "DECK", "FACEDOWN");
    const own2 = play(
      add("Harpie Lady 2", cpu, "MZONE", "FACEUP_ATTACK", 1) +
        add("Elegant Egotist", cpu, "HAND", "FACEDOWN") +
        deck,
      { cpu },
    );
    ok(
      own2.chained("Elegant Egotist"),
      `${seat} Elegant Egotist with its own face-up Harpie Lady 2`,
    );
    const theirs = play(
      add("Harpie Lady 1", o, "MZONE", "FACEUP_ATTACK", 1) +
        add("Harpie Lady 1", cpu, "MZONE", "FACEDOWN_DEFENSE", 1) +
        add("Elegant Egotist", cpu, "HAND", "FACEDOWN") +
        deck,
      { cpu },
    );
    ok(
      theirs.chained("Elegant Egotist"),
      `${seat} Elegant Egotist with only the opponent's Harpie Lady 1 face-up`,
    );
    // The rule itself: 95 beside a face-up Harpie Lady 2; refused (-1) when its Harpie Lady is still face-down (the CPU may
    // flip it first, which then opens the card) or when only Harpie Lady Sisters, not a "Harpie Lady", is face-up.
    const score = (body) => {
      duel.start(
        [],
        [],
        8000,
        8000,
        0,
        7,
        [],
        [],
        field(
          body + add("Elegant Egotist", cpu, "HAND", "FACEDOWN") + deck,
          [8000, 8000],
        ),
        0,
      );
      duel.core.startDuel(duel.h);
      duel.advance();
      const card = duel
        .query(cpu, L.HAND)
        .find((c) => c && duel.name(c.code) === "Elegant Egotist");
      return smartContext(duel, cpu, L).activation(card, false);
    };
    ok(
      score(add("Harpie Lady 2", cpu, "MZONE", "FACEUP_ATTACK", 1)) === 95,
      `${seat} Egotist scores 95 beside a face-up Harpie Lady 2`,
    );
    ok(
      score(add("Harpie Lady 1", cpu, "MZONE", "FACEDOWN_DEFENSE", 1)) === -1,
      `${seat} Egotist refused while the Harpie Lady is face-down`,
    );
    ok(
      score(add("Harpie Lady Sisters", cpu, "MZONE", "FACEUP_ATTACK", 1)) ===
        -1,
      `${seat} Harpie Lady Sisters is not a "Harpie Lady"`,
    );
  }
  // Silent Swordsman LV5 under the opponent's Messenger of Peace: answers 407/442.
  {
    const lock = add("Messenger of Peace", o, "SZONE", "FACEUP", 1);
    const lv5 = play(
      add("Silent Swordsman LV5", cpu, "MZONE", "FACEUP_ATTACK", 1) + lock,
      { cpu },
    );
    ok(
      lv5.attacked("Silent Swordsman LV5"),
      `${seat} Silent Swordsman LV5 attacks through Messenger of Peace`,
    );
    // Control: a 1900 ATK Gemini Elf is locked (the engine offers no attack, and the CPU does not try one).
    const elf = play(
      add("Gemini Elf", cpu, "MZONE", "FACEUP_ATTACK", 1) + lock,
      { cpu },
    );
    ok(
      !elf.attacked("Gemini Elf"),
      `${seat} Gemini Elf stays locked by Messenger of Peace`,
    );
    // Silent Swordsman LV7 face-up negates the Messenger (answer 378): Gemini Elf attacks beside it.
    const lv7 = play(
      add("Silent Swordsman LV7", cpu, "MZONE", "FACEUP_ATTACK", 1) +
        add("Gemini Elf", cpu, "MZONE", "FACEUP_ATTACK", 2) +
        lock,
      { cpu },
    );
    ok(
      lv7.attacked("Gemini Elf") && lv7.attacked("Silent Swordsman LV7"),
      `${seat} with Silent Swordsman LV7 face-up both monsters attack`,
    );
  }
}

// Labyrinth Wall Tribute-Set for another Labyrinth Wall (user, Shadow Betting CPU duel, 2026-11-29): the Tribute pick read the
// 0 ATK Wall as the weakest monster. A Set now weighs the Tributes against its DEF, as the decision to Set it already did.
for (const cpu of [0, 1]) {
  const o = 1 - cpu,
    seat = `(CPU seat ${cpu})`,
    foe = add("Gemini Elf", o, "MZONE", "FACEUP_ATTACK", 2),
    hand = add("Labyrinth Wall", cpu, "HAND", "FACEDOWN");
  for (const [other, pos] of [
    ["Kuriboh", "FACEUP_ATTACK"],
    ["Mystic Tomato", "FACEDOWN_DEFENSE"],
    ["Celtic Guardian", "FACEUP_ATTACK"],
  ]) {
    const r = play(
      add("Labyrinth Wall", cpu, "MZONE", "FACEDOWN_DEFENSE", 1) +
        add(other, cpu, "MZONE", pos, 2) +
        hand +
        foe,
      { cpu },
    );
    ok(
      r.tributed(other) && !r.tributed("Labyrinth Wall"),
      `${seat} the Set Labyrinth Wall costs ${other}, never the other Wall`,
    );
    ok(
      r.own().filter((n) => n === "Labyrinth Wall").length === 2,
      `${seat} two Labyrinth Walls end the turn on the field (${other})`,
    );
  }
  // Control: with only a Labyrinth Wall to give, the second one stays in hand.
  const alone = play(
    add("Labyrinth Wall", cpu, "MZONE", "FACEDOWN_DEFENSE", 1) + hand + foe,
    { cpu },
  );
  ok(
    !alone.tributed("Labyrinth Wall") && alone.own().length === 1,
    `${seat} no Wall-for-Wall Tribute Set`,
  );
  // Control: a Tribute Summon in Attack Position still keeps the stronger attacker (Summoned Skull pays Kuriboh, not Gemini Elf).
  const skull = play(
    add("Kuriboh", cpu, "MZONE", "FACEUP_ATTACK", 1) +
      add("Gemini Elf", cpu, "MZONE", "FACEUP_ATTACK", 2) +
      add("Summoned Skull", cpu, "HAND", "FACEDOWN") +
      add("Mystic Tomato", o, "MZONE", "FACEUP_ATTACK", 2),
    { cpu },
  );
  ok(
    !skull.tributed("Gemini Elf"),
    `${seat} a Tribute Summon does not give up the stronger attacker`,
  );
}

// The guess count that picks among identical face-down attack targets: one per seat, reset by start().
duel.start([], [], 8000, 8000, 0, 7, [], [], field("", [8000, 8000]), 0);
ok(
  Array.isArray(duel.hiddenAttackGuesses) &&
    duel.hiddenAttackGuesses.every((n) => n === 0),
  "start() resets the hidden-attack guesses per seat",
);
duel.hiddenAttackGuesses[1] = 5;
duel.start([], [], 8000, 8000, 0, 7, [], [], field("", [8000, 8000]), 0);
ok(duel.hiddenAttackGuesses[1] === 0, "a new duel starts the guesses again");

// The bridge's default card file knows every card of the active decks' staples; it names unknown deck cards in its reply.
{
  const era = new Set(json("data/era-cards.json").map((c) => c.id));
  for (const n of [
    "Monster Reborn",
    "Brain Control",
    "Harpie's Feather Duster",
    "Mystic Tomato",
    "Dark Magician",
  ])
    ok(era.has(id(n)), `data/era-cards.json has ${n}`);
  const bridge = spawn(
    process.execPath,
    [root + "tools/edopro_ai_bridge.mjs"],
    { stdio: ["pipe", "pipe", "pipe"] },
  );
  const lines = readline
    .createInterface({ input: bridge.stdout })
    [Symbol.asyncIterator]();
  const call = async (request) => {
    bridge.stdin.write(JSON.stringify(request) + "\n");
    return JSON.parse((await lines.next()).value);
  };
  const known = await call({
    start: {
      seat: 1,
      deck: { main: [id("Monster Reborn"), id("Brain Control")], extra: [] },
      lp: [8000, 8000],
      seed: 1,
    },
  });
  ok(
    known.ok && !known.unknown,
    "bridge start: Monster Reborn and Brain Control are known",
  );
  const unknown = await call({
    start: {
      seat: 1,
      deck: { main: [id("Monster Reborn"), 99999999], extra: [] },
      lp: [8000, 8000],
      seed: 1,
    },
  });
  ok(
    unknown.ok &&
      unknown.unknown?.length === 1 &&
      unknown.unknown[0] === 99999999,
    "bridge start names a deck card it has no details for",
  );
  bridge.stdin.end();
}
console.log(`PASS CPU report fixes nov29 (${checks} checks)`);
