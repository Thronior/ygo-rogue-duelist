// CPU behaviour flags after v0.2.51 (export flags-20261201) and a Discord report. CPU = player 1 in every case.
// 29270e1e4d  Mystical Space Typhoon went twice into a Field Spell a relic kept (Ocean Dominion): the CPU reads that relic,
//             and any face-up card a destroy effect aimed at already survived is no target while it stays (smart_policy
//             effectShielded).
// 391bf92680  Snipe Hunter shot Royal Decree while a Set monster (DEF guessed at 900) was all that stood between five
//             attackers and lethal: removing it makes the lethal certain (smart_policy snipeWorth).
// 44e1a542fb  Solemn Judgment, the CPU's only back-row card, negated Harpie's Feather Duster for half its LP: a back-row
//             sweep that can only hit the negator itself is let through (smart_policy removesOnlyNegator).
// 7e553dacf0  Shadow Spell was chained onto the only monster the CPU's own Fissure was destroying (reservedForRemoval).
// fa389fe6f7  Multiplication of Ants made two 500 ATK tokens beside the player's King Tiger Wanghu (smart_policy wanghuTokens).
// fbdc514f6a  Call of the Haunted revived Revival Jam in the Draw Phase although the Jam's own paid effect was bringing it back
//             that Standby Phase (duel.js selfReturns, smart_policy selfReturning).
// Discord     Mask of Brutality on a monster the player had taken: the CPU kept paying 1000 LP each Standby Phase for the
//             player's +1000 ATK. Upkeep that only helps the opponent is not paid (smart_policy releaseUpkeep).
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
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
  };
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const duel = await new MobileDuel(allCards).init([data, scripts]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body, lp) => {
  let s = `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,${lp[0]},0,0)\nDebug.SetPlayerInfo(1,${lp[1]},0,0)\n`;
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
const start = (body, lua = "", lp = [8000, 8000]) => {
  duel.start([], [], lp[0], lp[1], 0, 7, [], [], field(body, lp) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
};
const runTo = (until, answer, limit = 400) => {
  for (let i = 0; i < limit && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (until(m)) return m;
    duel.respond(answer(m));
  }
  return duel.pending;
};
const passAll = (m) =>
  m.type === M.SELECT_CHAIN
    ? { type: 8, index: m.forced ? 0 : null }
    : duel.auto(m);
// The CPU plays its own prompts; the player passes and ends each of its turns.
const cpuPlays = (m) =>
  m.player === 1
    ? duel.auto(m)
    : m.type === M.SELECT_IDLECMD
      ? { type: 1, action: 7, index: null }
      : m.type === M.SELECT_BATTLECMD
        ? { type: 0, action: 3, index: null }
        : passAll(m);
const names = (p, loc) =>
  duel
    .query(p, loc)
    .filter(Boolean)
    .map((c) => duel.name(c.code));
const idleAct = (m, n) => m.activates.findIndex((c) => duel.name(c.code) === n);
const endTurn = () => {
  const m = runTo(
    (m) => m.type === M.SELECT_IDLECMD && m.player === 0,
    passAll,
  );
  duel.respond({ type: 1, action: 7, index: null });
};
const relics = (mine, theirs = []) =>
  `-- SHADOW_RUN_AI ${JSON.stringify({ activeRelics: [mine, theirs] })}\n`;
const fieldShield =
  "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) e:SetTargetRange(LOCATION_SZONE,0) e:SetTarget(function(e,c) return c:IsFaceup() and c:IsType(TYPE_FIELD) end) e:SetValue(1) Duel.RegisterEffect(e,0) end\n";
const countLogs = (text) => duel.logs.filter((l) => l === text).length;
try {
  // 29270e1e4d: Mystical Space Typhoon and a Field Spell that card effects cannot destroy.
  {
    const typhoons = (lua) => {
      start(
        add("Mountain", 0, "SZONE", "FACEUP", 5) +
          add("Mystical Space Typhoon", 1, "HAND", "FACEDOWN") +
          add("Mystical Space Typhoon", 1, "HAND", "FACEDOWN"),
        fieldShield + lua,
      );
      endTurn();
      runTo((m) => duel.turn >= 3, cpuPlays);
      return countLogs("Mystical Space Typhoon activates.");
    };
    ok(
      typhoons(relics(["ocean_dominion"])) === 0,
      "Ocean Dominion: no Mystical Space Typhoon on the protected Mountain",
    );
    ok(names(0, L.SZONE).includes("Mountain"), "Mountain stays");
    // A protection the CPU cannot read: the first Typhoon finds out, the second is kept.
    ok(
      typhoons("") === 1,
      "an unreadable protection: one Mystical Space Typhoon, not two",
    );
    ok(
      names(0, L.SZONE).includes("Mountain") &&
        names(1, L.GRAVE).filter((n) => n === "Mystical Space Typhoon")
          .length === 1,
      "the second Typhoon is kept",
    );
  }
  // 391bf92680: Snipe Hunter clears the Set monster that stands between the CPU and lethal, not Royal Decree.
  {
    start(
      add("Gravekeeper's Spy", 0, "MZONE", "FACEDOWN_DEFENSE", 2) +
        add("Royal Decree", 0, "SZONE", "FACEUP", 2) +
        add("Snipe Hunter", 1, "MZONE", "FACEUP_ATTACK", 0) +
        add("Witch of the Black Forest", 1, "MZONE", "FACEUP_ATTACK", 1) +
        add("Mystic Tomato", 1, "MZONE", "FACEUP_ATTACK", 2) +
        add("Breaker the Magical Warrior", 1, "MZONE", "FACEUP_ATTACK", 3) +
        add("Mystic Tomato", 1, "MZONE", "FACEUP_ATTACK", 4) +
        add("Owner's Seal", 1, "HAND", "FACEDOWN") +
        add("Monster Reborn", 1, "HAND", "FACEDOWN") +
        add("Book of Taiyou", 1, "HAND", "FACEDOWN"),
      "",
      [5300, 8000],
    );
    endTurn();
    const m = runTo(
      (m) =>
        m.player === 1 &&
        m.type === M.SELECT_CARD &&
        m.selects.some((c) => duel.name(c.code) === "Royal Decree") &&
        m.selects.some((c) => c.controller === 0 && c.location === L.MZONE),
      cpuPlays,
    );
    ok(m?.type === M.SELECT_CARD, "Snipe Hunter is activated");
    const pick = m.selects[duel.auto(m).indicies[0]];
    ok(
      pick.controller === 0 && pick.location === L.MZONE,
      `Snipe Hunter aims at the Set monster (picked ${duel.name(pick.code)})`,
    );
  }
  // 44e1a542fb: Solemn Judgment alone in the back row does not negate Harpie's Feather Duster.
  {
    const solemn = (extra) => {
      start(
        add("Harpie's Feather Duster", 0, "HAND", "FACEDOWN") +
          add("Solemn Judgment", 1, "SZONE", "FACEDOWN", 2) +
          extra,
      );
      const idle = runTo(
        (m) => m.type === M.SELECT_IDLECMD && m.player === 0,
        passAll,
      );
      duel.respond({
        type: 1,
        action: 5,
        index: idleAct(idle, "Harpie's Feather Duster"),
      });
      const m = runTo(
        (m) =>
          m.player === 1 &&
          m.type === M.SELECT_CHAIN &&
          m.selects.some((c) => duel.name(c.code) === "Solemn Judgment"),
        passAll,
        30,
      );
      ok(m?.type === M.SELECT_CHAIN, "Solemn Judgment is offered");
      return duel.auto(m).index;
    };
    ok(
      solemn("") == null,
      "Solemn Judgment alone lets Harpie's Feather Duster resolve",
    );
    ok(
      solemn(add("Mirror Force", 1, "SZONE", "FACEDOWN", 3)) != null,
      "with Mirror Force beside it, Solemn Judgment still negates",
    );
  }
  // 7e553dacf0: Shadow Spell is not chained onto the monster the CPU's own Fissure destroys.
  {
    start(
      add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 2) +
        add("Fissure", 1, "HAND", "FACEDOWN") +
        add("Shadow Spell", 1, "SZONE", "FACEDOWN", 2),
    );
    endTurn();
    const idle = runTo(
        (m) => m.player === 1 && m.type === M.SELECT_IDLECMD,
        passAll,
      ),
      i = idleAct(idle, "Fissure");
    ok(i >= 0, "Fissure can be activated");
    duel.respond({ type: 1, action: 5, index: i });
    const m = runTo(
      (m) =>
        m.player === 1 &&
        m.type === M.SELECT_CHAIN &&
        m.selects.some((c) => duel.name(c.code) === "Shadow Spell"),
      (m) =>
        m.player === 1 && m.type !== M.SELECT_CHAIN ? duel.auto(m) : passAll(m),
      20,
    );
    ok(m?.type === M.SELECT_CHAIN, "Shadow Spell is offered in the chain");
    ok(
      duel.auto(m).index == null,
      "Shadow Spell is not chained onto the monster Fissure destroys",
    );
  }
  // fa389fe6f7: no Multiplication of Ants beside a face-up King Tiger Wanghu.
  {
    const ants = (wanghu) => {
      start(
        (wanghu
          ? add("King Tiger Wanghu", 0, "MZONE", "FACEUP_ATTACK", 2)
          : "") +
          add("Petit Moth", 1, "MZONE", "FACEUP_ATTACK", 2) +
          add("Multiplication of Ants", 1, "HAND", "FACEDOWN"),
      );
      endTurn();
      const m = runTo(
          (m) => m.player === 1 && m.type === M.SELECT_IDLECMD,
          passAll,
        ),
        i = idleAct(m, "Multiplication of Ants");
      ok(i >= 0, "Multiplication of Ants can be activated");
      const r = duel.auto(m);
      return r.action === 5 && r.index === i;
    };
    ok(
      !ants(true),
      "King Tiger Wanghu: Multiplication of Ants is not activated",
    );
    ok(
      ants(false),
      "without Wanghu the CPU still activates Multiplication of Ants",
    );
  }
  // fbdc514f6a: Call of the Haunted waits while Revival Jam brings itself back.
  {
    // Their two attackers make an empty CPU field look worth a revived wall (as in the flag).
    start(
      add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 2) +
        add("Vorse Raider", 0, "MZONE", "FACEUP_ATTACK", 3) +
        add("Revival Jam", 1, "MZONE", "FACEUP_ATTACK", 2) +
        add("Call of the Haunted", 1, "SZONE", "FACEDOWN", 2),
    );
    endTurn();
    runTo(
      (m) => m.player === 0 && m.type === M.SELECT_IDLECMD && duel.turn === 3,
      passAll,
    );
    const bc = runTo(
      (m) => m.player === 0 && m.type === M.SELECT_BATTLECMD,
      (m) =>
        m.type === M.SELECT_IDLECMD && m.player === 0
          ? { type: 1, action: 6, index: null }
          : passAll(m),
    );
    duel.respond({
      type: 0,
      action: 1,
      index: bc.attacks.findIndex(
        (c) => duel.name(c.code) === "Blue-Eyes White Dragon",
      ),
    });
    runTo(
      (m) => m.player === 0 && m.type === M.SELECT_BATTLECMD,
      (m) =>
        m.type === M.SELECT_CARD && m.player === 0
          ? { type: 5, indicies: [0] }
          : m.player === 1 && m.type !== M.SELECT_CHAIN
            ? duel.auto(m)
            : passAll(m),
    );
    ok(
      names(1, L.GRAVE).includes("Revival Jam") && duel.lp[1] <= 7000,
      "Revival Jam was destroyed and its 1000 LP paid",
    );
    duel.respond({ type: 0, action: 3, index: null });
    let haunted = null;
    runTo(
      (m) => duel.turn === 4 && duel.phase >= 4,
      (m) => {
        if (m.player === 1 && m.type === M.SELECT_CHAIN) {
          const r = duel.auto(m);
          if (
            r.index != null &&
            duel.name(m.selects[r.index].code) === "Call of the Haunted"
          )
            haunted = duel.phase;
        }
        return m.player === 1 ? duel.auto(m) : passAll(m);
      },
    );
    ok(
      haunted === null,
      `Call of the Haunted is not activated before Revival Jam returns (activated in phase ${haunted})`,
    );
    ok(
      names(1, L.MZONE).includes("Revival Jam"),
      "Revival Jam is back by its own effect",
    );
  }
  // Discord: Mask of Brutality on a monster the opponent controls is not paid for; on our own monster it is.
  {
    const mask = (holder, opponentAtk = null) => {
      const equip = `local t=Debug.AddCard(${id("Blue-Eyes White Dragon")},${holder},${holder},LOCATION_MZONE,2,POS_FACEUP_ATTACK) local s=Debug.AddCard(${id("Mask of Brutality")},1,1,LOCATION_SZONE,2,POS_FACEUP) Debug.PreEquip(s,t)\n`;
      start(
        equip +
          (opponentAtk ? add(opponentAtk, 0, "MZONE", "FACEUP_ATTACK", 3) : ""),
      );
      endTurn();
      const m = runTo(
        (m) => m.player === 1 && m.type === M.SELECT_YESNO,
        passAll,
        40,
      );
      ok(m?.type === M.SELECT_YESNO, "the Mask asks for its upkeep");
      return duel.auto(m).yes;
    };
    ok(
      mask(0) === false,
      "Mask of Brutality on the player's monster: the 1000 LP is not paid",
    );
    ok(
      mask(1) === true,
      "Mask of Brutality on our own monster: the 1000 LP is paid",
    );
    const messenger = (foe) => {
      start(
        add("Blue-Eyes White Dragon", 1, "MZONE", "FACEUP_ATTACK", 2) +
          add("Messenger of Peace", 1, "SZONE", "FACEUP", 2) +
          add(foe, 0, "MZONE", "FACEUP_ATTACK", 2),
      );
      endTurn();
      const m = runTo(
        (m) => m.player === 1 && m.type === M.SELECT_YESNO,
        passAll,
        40,
      );
      ok(m?.type === M.SELECT_YESNO, "Messenger of Peace asks for its upkeep");
      return duel.auto(m).yes;
    };
    // user, 2026-12-01: decks that run Messenger of Peace are built around stalling, so it is paid even when it only stops ours.
    ok(
      messenger("Kuriboh") === true,
      "Messenger of Peace that only stops our Blue-Eyes is still paid",
    );
    ok(
      messenger("Summoned Skull") === true,
      "Messenger of Peace that stops their Summoned Skull is kept",
    );
  }
  console.log(
    `PASS cpu flags dec1: ${checks} checks (relic-kept Field Spell, Snipe Hunter lethal, Solemn alone, Fissure + Shadow Spell, Wanghu tokens, Revival Jam + Call of the Haunted, upkeep for the opponent)`,
  );
} finally {
  try {
    duel.destroy();
  } catch {}
}
