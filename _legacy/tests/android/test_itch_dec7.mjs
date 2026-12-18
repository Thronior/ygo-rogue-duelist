// itch.io reports of 2026-12-07 (comments since 2026-12-01). Real-engine duels; other agents may add their own blocks: keep
// each block self-contained.
// 1. Voidmaster94: Scorching Strikes + Defense Proficiency left the opponent 1/4 of the battle damage (the developer blamed
//    purchase order). Rule: Scorching Strikes replaces the battle damage your opponent would take, so they take effect
//    damage, never battle damage. Effects on "battle damage your opponent takes" (Defense Proficiency, Battle Proficiency,
//    Duelist's Wager, Mercy) do not apply to it; effect damage changes (Burn Proficiency, ...) do. Any purchase order.
// 2. BreakingBlazing: Trap of Board Eraser did not answer Just Desserts. Chain sometimes asks in every window that answers an
//    activation; the card itself (official script, last official ruling: UDE) cannot be activated while the opponent's
//    hand is empty, in any chain mode.
// 3. MarcelloMathsGuy: Terrorking Magnus did not refund. Every LP payment for an Archfiend card is refunded double. Under
//    Pandemonium no LP was paid, so nothing came back; the user's call (2026-12-07): Magnus also recovers twice the LP
//    Pandemonium saves you (as Demonic Pact recovered half), once per payment. Healing-blocking shadow relics/curses stop both.
// 4. TheFIrstFallen: Union Buster on X-Head Cannon equips Y-Dragon Head/Z-Metal Tank; Burning Beast destroys itself when it
//    is the only face-up Spell/Trap on the field (the real card's mandatory effect); the Union's destroy-substitute works.
// 5. venomman01: Gearfried the Iron Knight can be targeted by Penguin Soldier; in battle it goes back to the hand (the CPU
//    then Normal Summons it again in Main Phase 2, which looks like immunity).
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { OcgResponseType as R } from "./web/vendor/package/dist/index.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  },
  card = (code) => allCards.find((c) => c.id === code);
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const runLua = (run) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      'import sys,json;sys.path.insert(0,".");sys.path.insert(0,"game");import passives;print(passives.script(json.loads(sys.argv[1]),telemetry=False))',
      JSON.stringify({ curses: [], round: 1, character: 0, lp: 8000, ...run }),
    ],
    { cwd: root, encoding: "utf8" },
  );
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const duel = await new MobileDuel(allCards).init([data, scripts]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body, deck = "Kuriboh") => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add(deck, p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
const begin = (body, lua = "", deck) => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body, deck) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
};
const pass = (m) =>
  m.type === M.SELECT_IDLECMD
    ? { type: 1, action: 7, index: null }
    : m.type === M.SELECT_CHAIN && !m.forced
      ? { type: R.SELECT_CHAIN, index: null }
      : m.type === M.SELECT_BATTLECMD
        ? { type: 0, action: 3, index: null }
        : duel.auto(m);
// Answers every prompt until stop(pending): the player passes, the CPU plays with today's policy.
const until = (stop, limit = 300) => {
  for (let i = 0; i < limit && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (stop(m)) return m;
    duel.respond(m.player === 0 ? pass(m) : duel.auto(m));
  }
  return null;
};
const names = (p, loc) =>
  duel
    .query(p, loc)
    .filter(Boolean)
    .map((c) => duel.name(c.code));
const watch = (fn) => {
  const o = duel.onMessage;
  duel.onMessage = function (m) {
    fn(m);
    return o?.call(this, m);
  };
  return () => {
    duel.onMessage = o;
  };
};
const summon = (n) => {
  const idle = until((m) => m.player === 0 && m.type === M.SELECT_IDLECMD);
  const i = idle.summons.findIndex((c) => duel.name(c.code) === n);
  assert(i >= 0, "can summon " + n);
  duel.respond({ type: 1, action: 0, index: i });
  for (
    let k = 0;
    k < 3 && [M.SELECT_PLACE, M.SELECT_POSITION].includes(duel.pending?.type);
    k++
  )
    duel.respond(duel.auto(duel.pending));
  return duel.pending;
};

// 1. Scorching Strikes and Defense Proficiency, both purchase orders.
{
  const directAttack = (run) => {
    begin(
      add("Summoned Skull", 0, "MZONE", "FACEUP_ATTACK", 2),
      runLua(run),
      "Monster Reborn",
    );
    until(
      (m) => duel.turn >= 3 && m.player === 0 && m.type === M.SELECT_IDLECMD,
    );
    duel.respond({ type: 1, action: 6, index: null });
    const bp = until((m) => m.player === 0 && m.type === M.SELECT_BATTLECMD);
    assert(bp?.attacks?.length, "Summoned Skull can attack");
    const before = duel.lp[1];
    duel.respond({ type: 0, action: 1, index: 0 });
    until(
      (m) => (m.player === 0 && m.type === M.SELECT_BATTLECMD) || duel.turn > 3,
    );
    return before - duel.lp[1];
  };
  const strikes = "cursed_scorching_strikes",
    shield = "cursed_defense_proficiency";
  ok(
    directAttack({ artifacts: [shield] }) === 1250,
    "Defense Proficiency alone still halves battle damage to the opponent",
  );
  ok(
    directAttack({ artifacts: [strikes] }) === 1250,
    "Scorching Strikes alone: 2500 becomes 1250 effect damage",
  );
  const first = directAttack({ artifacts: [shield, strikes] }),
    second = directAttack({ artifacts: [strikes, shield] });
  ok(
    first === 1250,
    "Defense Proficiency bought first: only Scorching Strikes halves it (" +
      first +
      ", was 625)",
  );
  ok(
    second === 1250,
    "Scorching Strikes bought first: the same (" + second + ")",
  );
  const proficiency = directAttack({
      artifacts: ["battle_proficiency", strikes],
    }),
    wager = directAttack({ artifacts: ["cursed_duelists_wager", strikes] });
  ok(
    proficiency === 1250 && wager === 1250,
    `battle damage changes never reach the converted damage (Battle Proficiency ${proficiency}, Duelist's Wager ${wager})`,
  );
  const burn = directAttack({
    artifacts: [shield, strikes, "burn_proficiency"],
  });
  ok(
    burn === 1875,
    "effect damage changes still apply: Burn Proficiency makes it 1875 (" +
      burn +
      ")",
  );
  // The CPU's estimate agrees with the engine.
  duel.aiModifiers = { activeRelics: [[shield, strikes], []] };
  ok(
    smartContext(duel, 0, L).battleDamage(2500, 0) === 1250,
    "the CPU expects 1250 from the player's attack",
  );
  ok(
    smartContext(duel, 1, L).battleDamage(2500, 1) === 1250,
    "and Defense Proficiency still halves the CPU's attacks on the player",
  );
  duel.aiModifiers = { activeRelics: [[shield], []] };
  ok(
    smartContext(duel, 0, L).battleDamage(2500, 0) === 1250,
    "Defense Proficiency without Scorching Strikes is unchanged",
  );
  duel.aiModifiers = null;
}

// 2. Trap of Board Eraser against the CPU's Just Desserts, on Chain sometimes.
{
  const { chainWindowAllowed } = await import("./web/duel-presentation.js");
  const answer = (cpuHand, response) => {
    begin(
      add(response, 0, "SZONE", "FACEDOWN", 1) +
        add("Mystical Elf", 0, "MZONE", "FACEUP_ATTACK", 2) +
        add("Celtic Guardian", 0, "MZONE", "FACEUP_ATTACK", 3) +
        add("Just Desserts", 1, "SZONE", "FACEDOWN", 1) +
        cpuHand.map((n) => add(n, 1, "HAND", "FACEDOWN")).join(""),
      "",
      "Monster Reborn",
    );
    let offer = null,
      desserts = false;
    const stop = watch((m) => {
      if (m.type === M.CHAINING && duel.name(m.code) === "Just Desserts")
        desserts = true;
    });
    for (let i = 0; i < 300 && duel.pending && duel.turn < 4 && !offer; i++) {
      const m = duel.pending;
      if (
        m.player === 0 &&
        m.type === M.SELECT_CHAIN &&
        (duel.activeChain || []).some(
          (c) => duel.name(c.code) === "Just Desserts",
        ) &&
        m.selects.some((c) => duel.name(c.code) === response)
      ) {
        offer = m;
        break;
      }
      duel.respond(m.player === 0 ? pass(m) : duel.auto(m));
    }
    stop();
    return { offer, desserts };
  };
  const context = () => ({
    turnPlayer: duel.player,
    phase: duel.phase,
    attackers: 0,
    card,
    script: (code) => duel.scripts?.[`c${code}.lua`],
  });
  for (const response of ["Trap of Board Eraser", "Barrel Behind the Door"]) {
    const { offer } = answer(["Kuriboh", "Kuriboh"], response);
    ok(
      offer,
      response + " can answer Just Desserts (Set since an earlier turn)",
    );
    ok(
      chainWindowAllowed(offer, "sometimes", duel.activeChain, context()),
      "Chain sometimes asks for " + response,
    );
    if (response === "Trap of Board Eraser") {
      const before = duel.lp[0];
      duel.respond({
        type: R.SELECT_CHAIN,
        index: offer.selects.findIndex((c) => duel.name(c.code) === response),
      });
      until((m) => m.player === 0 && m.type === M.SELECT_IDLECMD);
      ok(duel.lp[0] === before, "Board Eraser negates the 1000 damage");
    }
  }
  const empty = answer([], "Trap of Board Eraser");
  ok(
    empty.desserts && !empty.offer,
    "with no card in the CPU's hand Board Eraser cannot be activated at all (UDE ruling, official script)",
  );
}

// 3. Terrorking Magnus: LP paid for Archfiend cards comes back double.
{
  const lp = [];
  const lua = (extra, curses = []) =>
    runLua({
      artifacts: ["terrorking_magnus", ...extra],
      curses,
      challenge_level: curses.length ? 2 : 0,
    });
  const upkeep = (body, extra = [], curses = []) => {
    lp.length = 0;
    const stop = watch((m) => {
      if (m.player === 0 && [M.PAY_LPCOST, M.RECOVER].includes(m.type))
        lp.push((m.type === M.PAY_LPCOST ? "-" : "+") + m.amount);
    });
    begin(
      add("Archfiend Soldier", 0, "MZONE", "FACEUP_ATTACK", 1) + body,
      lua(extra, curses),
    );
    until(
      (m) => duel.turn >= 3 && m.player === 0 && m.type === M.SELECT_IDLECMD,
    );
    stop();
    return lp.join(" ");
  };
  ok(
    upkeep(add("Terrorking Archfiend", 0, "MZONE", "FACEUP_ATTACK", 2)) ===
      "-800 +1600 -800 +1600",
    "Terrorking Archfiend's 800 LP upkeep is refunded 1600 each Standby Phase",
  );
  ok(
    upkeep(add("Infernalqueen Archfiend", 0, "MZONE", "FACEUP_ATTACK", 2)) ===
      "-500 +1000 -500 +1000",
    "Infernalqueen Archfiend: 500 -> 1000",
  );
  const pandemonium = add("Pandemonium", 0, "FZONE", "FACEUP");
  ok(
    upkeep(
      add("Terrorking Archfiend", 0, "MZONE", "FACEUP_ATTACK", 2) + pandemonium,
    ) === "+1600 +1600",
    "under Pandemonium the 800 LP Terrorking Archfiend does not pay comes back twice, once per Standby Phase (" +
      lp.join(" ") +
      ", was nothing)",
  );
  ok(
    upkeep(
      add("Terrorking Archfiend", 0, "MZONE", "FACEUP_ATTACK", 2) +
        add("Infernalqueen Archfiend", 0, "MZONE", "FACEUP_ATTACK", 3) +
        pandemonium,
    ) === "+1600 +1000 +1600 +1000",
    "each waived cost counts once: Terrorking 800 -> 1600, Infernalqueen 500 -> 1000 (" +
      lp.join(" ") +
      ")",
  );
  ok(
    upkeep(
      add("Terrorking Archfiend", 0, "MZONE", "FACEUP_ATTACK", 2) + pandemonium,
      ["cursed_zombies_bargain"],
    ) === "",
    "Zombie's Bargain blocks the Pandemonium refund too",
  );
  ok(
    upkeep(
      add("Terrorking Archfiend", 0, "MZONE", "FACEUP_ATTACK", 2) + pandemonium,
      [],
      ["no_recovery"],
    ) === "",
    "and so does the no-recovery curse at its full strength (" +
      lp.join(" ") +
      ")",
  );
  ok(
    upkeep(add("Terrorking Archfiend", 0, "MZONE", "FACEUP_ATTACK", 2), [
      "cursed_zombies_bargain",
    ]) === "-800 -800",
    "Zombie's Bargain (healing blocked) stops the refund",
  );
  begin(add("Archfiend's Oath", 0, "SZONE", "FACEUP", 1), lua([]));
  const idle = until((m) => m.player === 0 && m.type === M.SELECT_IDLECMD),
    i = idle.activates.findIndex(
      (c) => duel.name(c.code) === "Archfiend's Oath",
    );
  ok(i >= 0, "Archfiend's Oath can be activated");
  const before = duel.lp[0];
  duel.respond({ type: 1, action: 5, index: i });
  until((m) => m.player === 0 && m.type === M.SELECT_IDLECMD);
  ok(
    duel.lp[0] === before + 500,
    "Archfiend's Oath's 500 LP cost is refunded 1000 (" +
      before +
      " -> " +
      duel.lp[0] +
      ")",
  );
}

// 4. Union Buster with X-Head Cannon, Burning Beast and Freezing Beast.
{
  const lua = runLua({ artifacts: ["union_buster"] });
  begin(
    add("X-Head Cannon", 0, "HAND", "FACEDOWN") +
      add("Y-Dragon Head", 0, "DECK", "FACEDOWN") +
      add("Z-Metal Tank", 0, "DECK", "FACEDOWN") +
      add("Blue-Eyes White Dragon", 1, "MZONE", "FACEUP_ATTACK", 2),
    lua,
  );
  const pick = summon("X-Head Cannon");
  ok(
    pick?.type === M.SELECT_CARD &&
      pick.relic === "union_buster" &&
      ["Y-Dragon Head", "Z-Metal Tank"].every((n) =>
        pick.selects.some((c) => duel.name(c.code) === n),
      ),
    "Normal Summoning X-Head Cannon offers Y-Dragon Head and Z-Metal Tank",
  );
  duel.respond({
    type: R.SELECT_CARD,
    indicies: [
      pick.selects.findIndex((c) => duel.name(c.code) === "Y-Dragon Head"),
    ],
  });
  until((m) => m.player === 0 && m.type === M.SELECT_IDLECMD);
  ok(names(0, L.SZONE).includes("Y-Dragon Head"), "Y-Dragon Head is equipped");
  until((m) => duel.turn >= 3 && m.player === 0 && m.type === M.SELECT_IDLECMD);
  ok(
    names(0, L.MZONE).includes("X-Head Cannon") &&
      names(0, L.GRAVE).includes("Y-Dragon Head"),
    "Blue-Eyes' attack destroys Y-Dragon Head instead of X-Head Cannon",
  );
  const beast = (opponent) => {
    begin(
      add("Freezing Beast", 0, "HAND", "FACEDOWN") +
        add("Burning Beast", 0, "DECK", "FACEDOWN") +
        opponent,
      lua,
    );
    const q = summon("Freezing Beast");
    ok(
      q?.type === M.SELECT_CARD &&
        duel.name(q.selects[0].code) === "Burning Beast",
      "Freezing Beast takes Burning Beast",
    );
    duel.respond(duel.auto(q));
    until(
      (m) => duel.turn >= 3 && m.player === 0 && m.type === M.SELECT_IDLECMD,
    );
    duel.respond({ type: 1, action: 6, index: null });
    const bp = until((m) => m.player === 0 && m.type === M.SELECT_BATTLECMD);
    duel.respond({ type: 0, action: 1, index: 0 });
    const target = until((m) => m.player === 0 && m.type === M.SELECT_CARD, 40);
    const listed = target.selects.map((c) => duel.name(c.code));
    duel.respond({ type: R.SELECT_CARD, indicies: [listed.length - 1] });
    until((m) => m.player === 0 && m.type === M.SELECT_BATTLECMD, 40);
    return listed;
  };
  const alone = beast("");
  ok(
    alone.join() === "Burning Beast" &&
      names(0, L.GRAVE).includes("Burning Beast"),
    "Burning Beast, the only face-up Spell/Trap, has to destroy itself (the real card's mandatory effect)",
  );
  const other = beast(add("Banner of Courage", 1, "SZONE", "FACEUP", 3));
  ok(
    other.join() === "Burning Beast,Banner of Courage" &&
      names(0, L.SZONE).includes("Burning Beast") &&
      !names(1, L.SZONE).includes("Banner of Courage"),
    "with another face-up Spell the player chooses it, and Burning Beast stays",
  );
}

// 5. Penguin Soldier and Gearfried the Iron Knight.
{
  begin(
    add("Penguin Soldier", 0, "MZONE", "FACEDOWN_DEFENSE", 2) +
      add("Gearfried the Iron Knight", 1, "MZONE", "FACEUP_ATTACK", 2),
  );
  // A card going to a hand is hidden in MOVE (code 0), so the zone it left tells which one it was.
  const moved = [];
  const stop = watch((m) => {
    if (
      m.type === M.MOVE &&
      m.from?.location === L.MZONE &&
      m.to?.location === L.HAND
    )
      moved.push(m.from.controller + ":" + m.from.sequence);
  });
  let targets = null;
  for (let i = 0; i < 200 && duel.pending && duel.turn < 3; i++) {
    const m = duel.pending;
    if (
      m.player === 0 &&
      m.type === M.SELECT_EFFECTYN &&
      duel.name(m.code) === "Penguin Soldier"
    ) {
      duel.respond({ type: R.SELECT_EFFECTYN, yes: true });
      continue;
    }
    if (m.player === 0 && m.type === M.SELECT_CARD && !targets) {
      targets = m.selects.map((c) => duel.name(c.code));
      duel.respond({
        type: R.SELECT_CARD,
        indicies: [targets.indexOf("Gearfried the Iron Knight")],
      });
      continue;
    }
    duel.respond(m.player === 0 ? pass(m) : duel.auto(m));
  }
  stop();
  ok(
    targets?.includes("Gearfried the Iron Knight"),
    "Gearfried attacking the Set Penguin Soldier can be targeted by its FLIP effect",
  );
  ok(
    moved.includes("1:2"),
    "and goes back to the hand (the CPU may Normal Summon it again in Main Phase 2)",
  );
  begin(
    add("Penguin Soldier", 1, "MZONE", "FACEDOWN_DEFENSE", 2) +
      add("Gearfried the Iron Knight", 0, "MZONE", "FACEUP_ATTACK", 2),
  );
  const back = [];
  const stop2 = watch((m) => {
    if (
      m.type === M.MOVE &&
      m.from?.location === L.MZONE &&
      m.to?.location === L.HAND
    )
      back.push(m.from.controller + ":" + m.from.sequence);
  });
  until((m) => duel.turn >= 3 && m.player === 0 && m.type === M.SELECT_IDLECMD);
  stop2();
  ok(
    back.includes("0:2"),
    "the CPU's Penguin Soldier returns the player's Gearfried too",
  );
}

console.log(`PASS itch dec7: ${checks} checks`);
