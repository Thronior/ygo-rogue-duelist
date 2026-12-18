// SECRET (user, 2026-11-30; never explained to players): when a human's own Time Wizard calls its coin wrong, each of
// that player's destroyed "little" monsters (time-wizard-growth.js GROWTH_PAIRS) whose "big" form is in their Deck or
// Extra Deck grows up: the big form is Special Summoned from there in face-up Attack Position, ignoring its summoning
// conditions, and the shopkeeper's giggle plays on that player's device. Real engine duels with a forced coin.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, I, L, R, P } from "./web/duel.js";
import { TagDuel } from "./web/tag-duel.js";
import {
  TIME_WIZARD,
  GROWTH_HINT,
  GROWTH_MARK,
  GROWTH_PAIRS,
  growthSeats,
  withGrowth,
} from "./web/time-wizard-growth.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const all = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = all.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
let checks = 0;
const ok = (v, why) => {
  assert(v, why);
  checks++;
};

// Every pair resolves to real cards, named as in the game's database.
const names = new Map(all.map((c) => [c.id, c.name]));
for (const [small, big] of GROWTH_PAIRS)
  ok(names.has(small) && names.has(big), `pair ${small} -> ${big} exists`);
ok(names.get(TIME_WIZARD) === "Time Wizard", "Time Wizard id");
ok(
  GROWTH_PAIRS.length === 19,
  "19 pairs (Embryonic Beast and That Which Feeds on Life share Summoned Skull)",
);

const duel = await new MobileDuel(all).init([data, scripts]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body) => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n" +
    body;
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + "Debug.ReloadFieldEnd()\n";
};
// The call is always Heads; the toss lands where the test says.
const coin = (heads) =>
  `\nDuel.AnnounceCoin=function() return COIN_HEADS end Duel.TossCoin=function(p,n) local r={} for i=1,(n or 1) do r[i]=${heads ? "COIN_HEADS" : "COIN_TAILS"} end return table.unpack(r) end\n`;
const monsters = (p) => duel.query(p, L.MZONE).filter(Boolean);
const named = (p) =>
  monsters(p)
    .map((c) => duel.name(c.code))
    .sort();
const pass = (m) =>
  m.type === M.SELECT_CHAIN
    ? { type: R.SELECT_CHAIN, index: m.forced ? 0 : null }
    : duel.auto(m);

// Starts a duel whose human seats are `humans`; seat 0's Deck holds a Time Wizard unless `deck` says otherwise, so the
// secret's Lua is added (MobileDuel.start) and Debug.ReloadField then lays out `body`.
function start(
  body,
  { heads = false, humans = [0], deck = [TIME_WIZARD], enemy = [] } = {},
) {
  duel.humanSeats = humans;
  duel.start(
    deck,
    enemy,
    8000,
    8000,
    0,
    7,
    [],
    [],
    field(body) + coin(heads),
    0,
  );
  duel.core.startDuel(duel.h);
  duel.advance();
  duel.visuals = [];
}
// Player `p` activates Time Wizard on its turn and the effect resolves. Returns the visuals cued meanwhile.
function wizard(p = 0) {
  const cues = [];
  let used = false;
  for (let i = 0; i < 80 && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (m.type === M.SELECT_IDLECMD && m.player === p) {
      if (used) break;
      const k = m.activates.findIndex((c) => c.code === TIME_WIZARD);
      if (k >= 0) {
        used = true;
        duel.respond({
          type: R.SELECT_IDLECMD,
          action: I.SELECT_ACTIVATE,
          index: k,
        });
        cues.push(...duel.visuals.splice(0));
        continue;
      }
      duel.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      cues.push(...duel.visuals.splice(0));
      continue;
    }
    if (m.type === M.SELECT_IDLECMD) {
      duel.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      cues.push(...duel.visuals.splice(0));
      continue;
    }
    duel.respond(pass(m));
    cues.push(...duel.visuals.splice(0));
  }
  ok(used, `player ${p} activated Time Wizard`);
  return cues;
}
const giggles = (cues) => cues.filter((c) => c.kind === "giggle");

// 1. Wrong call: Baby Dragon is destroyed and Thousand Dragon comes out of the Extra Deck, face-up Attack. Time Wizard's
//    own damage is unchanged: half of Baby Dragon's 1200 + Time Wizard's 500 = 850.
{
  start(
    add("Time Wizard", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Baby Dragon", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Thousand Dragon", 0, "EXTRA", "FACEDOWN") +
      add("Vorse Raider", 1, "MZONE", "FACEUP_ATTACK", 2),
  );
  const cues = wizard();
  const td = monsters(0).find((c) => duel.name(c.code) === "Thousand Dragon");
  ok(td, "Thousand Dragon is Special Summoned (" + named(0) + ")");
  ok(td.position === P.FACEUP_ATTACK, "in face-up Attack Position");
  ok(
    named(0).length === 1,
    "Baby Dragon and Time Wizard are gone (" + named(0) + ")",
  );
  ok(
    duel
      .query(0, L.GRAVE)
      .filter(Boolean)
      .some((c) => duel.name(c.code) === "Baby Dragon"),
    "Baby Dragon is in the Graveyard",
  );
  ok(
    duel.lp[0] === 8000 - 850,
    "Time Wizard still deals its own damage (LP " + duel.lp[0] + ")",
  );
  ok(named(1).join() === "Vorse Raider", "the opponent keeps Vorse Raider");
  ok(
    giggles(cues).length === 1 && giggles(cues)[0].player === 0,
    "one giggle cue for player 0 (" + JSON.stringify(giggles(cues)) + ")",
  );
  ok(
    cues.some((c) => c.kind === "summon" || c.kind === "move"),
    "the summon itself is shown as usual",
  );
  ok(
    !duel.logs.some((l) => /grow|secret|giggle/i.test(l)),
    "no log line explains the rule (" + duel.logs.slice(0, 6).join(" | ") + ")",
  );
}
// 2. Dark Magician -> Dark Sage from the Main Deck, although Dark Sage can only be summoned by its own condition.
{
  start(
    add("Time Wizard", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Dark Magician", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Dark Sage", 0, "DECK", "FACEDOWN"),
  );
  const cues = wizard();
  const sage = monsters(0).find((c) => duel.name(c.code) === "Dark Sage");
  ok(
    sage && sage.position === P.FACEUP_ATTACK,
    "Dark Sage is Special Summoned from the Deck, face-up Attack (" +
      named(0) +
      ")",
  );
  ok(
    !duel
      .query(0, L.DECK)
      .filter(Boolean)
      .some((c) => duel.name(c.code) === "Dark Sage"),
    "it left the Deck",
  );
  ok(giggles(cues).length === 1, "giggle");
}
// 3. The big form is not in the Deck: nothing is summoned and nothing giggles.
{
  start(
    add("Time Wizard", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Baby Dragon", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Dark Sage", 0, "DECK", "FACEDOWN"),
  );
  const cues = wizard();
  ok(
    named(0).length === 0,
    "no summon without Thousand Dragon in the Deck (" + named(0) + ")",
  );
  ok(giggles(cues).length === 0, "no giggle");
  ok(duel.lp[0] === 8000 - 850, "normal fail damage");
}
// 4. A right call destroys the opponent's monsters as usual and nothing extra happens, even to their Baby Dragon.
{
  start(
    add("Time Wizard", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Baby Dragon", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Thousand Dragon", 0, "EXTRA", "FACEDOWN") +
      add("Baby Dragon", 1, "MZONE", "FACEUP_ATTACK", 2) +
      add("Thousand Dragon", 1, "EXTRA", "FACEDOWN"),
    { heads: true },
  );
  const cues = wizard();
  ok(
    named(0).join() === "Baby Dragon,Time Wizard",
    "the player keeps Time Wizard and Baby Dragon (" + named(0) + ")",
  );
  ok(
    named(1).length === 0,
    "the opponent's monsters are destroyed (" + named(1) + ")",
  );
  ok(
    duel.query(0, L.EXTRA).filter(Boolean).length === 1 &&
      duel.query(1, L.EXTRA).filter(Boolean).length === 1,
    "both Thousand Dragons stay in the Extra Decks",
  );
  ok(giggles(cues).length === 0 && duel.lp[0] === 8000, "no giggle, no damage");
}
// 5. The CPU's own Time Wizard: the secret's Lua is loaded for the human, but the CPU's wrong call gives it nothing.
{
  start(
    add("Kuriboh", 0, "MZONE", "FACEUP_DEFENSE", 0) +
      add("Time Wizard", 1, "MZONE", "FACEUP_ATTACK", 0) +
      add("Baby Dragon", 1, "MZONE", "FACEUP_ATTACK", 1) +
      add("Thousand Dragon", 1, "EXTRA", "FACEDOWN"),
  );
  const cues = wizard(1);
  ok(
    named(1).length === 0,
    "the CPU's Baby Dragon and Time Wizard are destroyed, no Thousand Dragon (" +
      named(1) +
      ")",
  );
  ok(
    duel.query(1, L.EXTRA).filter(Boolean).length === 1,
    "Thousand Dragon stays in the CPU's Extra Deck",
  );
  ok(giggles(cues).length === 0, "no giggle");
}
// 6. Several at once, while zones are free: two Baby Dragons with two Thousand Dragons, Embryonic Beast and That Which
//    Feeds on Life with one Summoned Skull (one copy only), Skilled Dark Magician -> Dark Magician. One giggle.
{
  start(
    add("Time Wizard", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Baby Dragon", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Baby Dragon", 0, "MZONE", "FACEUP_ATTACK", 2) +
      add("Embryonic Beast", 0, "MZONE", "FACEUP_ATTACK", 3) +
      add("That Which Feeds on Life", 0, "MZONE", "FACEUP_ATTACK", 4) +
      add("Thousand Dragon", 0, "EXTRA", "FACEDOWN") +
      add("Thousand Dragon", 0, "EXTRA", "FACEDOWN") +
      add("Summoned Skull", 0, "DECK", "FACEDOWN"),
  );
  const cues = wizard();
  ok(
    named(0).join() === "Summoned Skull,Thousand Dragon,Thousand Dragon",
    "two Thousand Dragons and one Summoned Skull (" + named(0) + ")",
  );
  ok(
    monsters(0).every((c) => c.position === P.FACEUP_ATTACK),
    "all face-up Attack",
  );
  ok(giggles(cues).length === 1, "one giggle per trigger");
  start(
    add("Time Wizard", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Skilled Dark Magician", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Dark Magician", 0, "DECK", "FACEDOWN"),
  );
  wizard();
  ok(
    named(0).join() === "Dark Magician",
    "Skilled Dark Magician -> Dark Magician (" + named(0) + ")",
  );
}
// 7. Only when a human seat's decks hold Time Wizard (or an alternate print), and never twice (replays carry the Lua).
{
  ok(
    growthSeats([[TIME_WIZARD], [], 0, 0, 0, 0, [], []], [0], data).join() ===
      "0",
    "seat 0 with Time Wizard",
  );
  ok(
    growthSeats([[71625223], [], 0, 0, 0, 0, [], []], [0], data).join() === "0",
    "an alternate print of Time Wizard counts",
  );
  ok(
    growthSeats(
      [[id("Baby Dragon")], [TIME_WIZARD], 0, 0, 0, 0, [], []],
      [0],
      data,
    ).length === 0,
    "only the CPU has Time Wizard: nothing",
  );
  ok(
    growthSeats(
      [[], [TIME_WIZARD], 0, 0, 0, 0, [], []],
      [0, 1],
      data,
    ).join() === "1",
    "PvP seat 1",
  );
  const teams = [
    [{ main: [1] }, { main: [TIME_WIZARD] }],
    [{ main: [TIME_WIZARD] }, { main: [2] }],
  ];
  ok(
    growthSeats(
      [[], [], 0, 0, 0, 0, [], [], "", 0, teams],
      [0],
      data,
    ).join() === "0",
    "Tag: the partner's Time Wizard counts, the CPU team's does not",
  );
  ok(
    withGrowth("x", [[TIME_WIZARD], []], [], data) === "x",
    "no human seats (CPU sims, Shadow Betting): untouched",
  );
  ok(
    withGrowth("x", [[id("Baby Dragon")], []], [0], data) === "x",
    "no Time Wizard: untouched",
  );
  const once = withGrowth("x", [[TIME_WIZARD], []], [0], data);
  ok(
    once.includes(GROWTH_MARK) &&
      once.includes("[0]=true") &&
      !once.includes("[1]=true"),
    "seat 0 only",
  );
  ok(
    withGrowth(once, [[TIME_WIZARD], []], [0], data) === once,
    "a replay's passives are not doubled",
  );
  duel.humanSeats = null;
  duel.start([TIME_WIZARD], [], 8000, 8000, 5, 7, [], [], "", 5);
  ok(
    !duel.replayRecord ||
      !JSON.stringify(duel.replayRecord).includes(GROWTH_MARK),
    "an engine without humanSeats adds nothing",
  );
}
// 8. The giggle signal: PvP seat 1 hears its own (cuesFor flips it to its side), seat 0 does not; Tag shares it.
{
  const tag = Object.create(TagDuel.prototype);
  tag.pvp = true;
  tag.team = false;
  ok(
    tag.cuesFor(1, [{ kind: "giggle", player: 1 }])[0].player === 0,
    "PvP: seat 1 sees its own giggle as player 0",
  );
  ok(
    tag.cuesFor(0, [{ kind: "giggle", player: 1 }])[0].player === 1,
    "PvP: seat 0 sees it as the opponent's (no sound)",
  );
  tag.pvp = false;
  ok(
    tag.cuesFor(1, [{ kind: "giggle", player: 0 }])[0].player === 0,
    "Tag: both partners are team 0",
  );
  const src = fs.readFileSync(root + "android/web/tag-duel.js", "utf8"),
    mobile = fs.readFileSync(root + "android/web/mobile.js", "utf8");
  ok(
    /this\.humanSeats=this\.pvp\?\[0,1\]:\[0\]/.test(src),
    "TagDuel.startTag marks the human seats",
  );
  ok(
    /cue\.kind==='giggle'\)\{if\(cue\.player===0\)playUISound\('shopkeeper-laugh\.mp3',\{spoken:true\}\)/.test(
      mobile,
    ),
    "mobile.js plays the shopkeeper laugh for the own side",
  );
  ok(
    (mobile.match(/engine\.humanSeats=\[0\];/g) || []).length === 2 &&
      /engine\.humanSeats=\[0\];snapshot=engine\.start\(/.test(mobile),
    "solo runs and Free Duels mark seat 0 as human",
  );
  ok(
    fs.existsSync(root + "assets/sfx/shopkeeper-laugh.mp3"),
    "the laugh exists",
  );
  ok(GROWTH_HINT === 1900000071, "hint id");
}
// 9. Secret: nothing player-facing carries it (content, translations).
{
  const files = [
    "android/web/content.json",
    "data/i18n/catalog.json",
    ...fs
      .readdirSync(root + "android/web/i18n")
      .filter((f) => f.endsWith(".json"))
      .map((f) => "android/web/i18n/" + f),
  ];
  for (const f of files)
    ok(
      !fs.readFileSync(root + f, "utf8").includes(GROWTH_MARK),
      f + " has nothing of it",
    );
}
duel.destroy();
console.log(`PASS Time Wizard secret: ${checks} checks`);
