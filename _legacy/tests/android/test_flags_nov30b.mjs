// flag/Discord Nov 30b: behaviour flags after 2026-11-30T14:04Z (export flags-20261130b, build 0.2.50), Discord and itch.
// 7a51f7ed, da33b5b8  Rivalry of Warlords: the CPU declared the first Type the engine listed (Spellcaster before Dragon,
//                     Fiend before Beast-Warrior) and kept Lord of D. over Blue-Eyes, a 1500 Fiend over Vorse Raider. It keeps
//                     the Type (Gozen Match: Attribute) whose face-up monsters are worth the most (warlords-policy.js).
// 06172016            Ojama Yellow (0/1000) attacked directly for 0, which used up its position change, and stayed in Attack
//                     Position: Gravekeeper's Assailant took the last 1,500. A 0-ATK direct attack is skipped and a 0-ATK
//                     monster with DEF goes to Defense (duel.js SELECT_BATTLECMD / defend).
// b1f59116            Dark Spirit of the Silent chained on the CPU's own Sakuretsu Armor cancelled the attack first, so the Armor
//                     no longer destroyed Blue-Eyes Ultimate Dragon (smart_policy activation).
// 280b9b2d            Against an empty field Stim-Pack and Axe of Despair went on Zombyra the Dark (cannot attack directly)
//                     before Armed Samurai - Ben Kei was flipped up: the equip now waits for the Flip Summon.
// 05bb40d0            Bad Reaction to Simochi had no CPU rule and was never activated (The Chef deck, CPU watch).
// itch (Kevintronmini) Union substitution: checked in the engine, works as printed. The game's Unions are the old Unions
//                     (Y-Dragon Head, Z-Metal Tank...: "If the equipped monster would be destroyed by battle, destroy this card
//                     instead"): battle only, also when Union Buster equipped them. Not a bug.
// Not bugs: 259236f9 Terrorking rolled 4 and Old Vindictive Magician's FLIP was still negated: Terrorking negates the effects
//           of monsters it destroys by battle (its last sentence), the roll is a separate effect. 2700316b Slate Warrior
//           "damage to defense monsters": the LP loss was the player's Vampiric Contact shadow relic. 8dc49bdb Call of the
//           Haunted stayed: Swarm of Scarabs turned itself face-down, which ends the link. a526ee36 Breaker came out by
//           Magical Dimension (Special Summon), so no Spell Counter. ac226efc Valin could not flip his Warriors under the
//           player's Rivalry of Warlords (Summoned Skull is a Fiend).
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const passive = (artifacts, curses = []) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
print(passives.script({'curses':${JSON.stringify(curses)},'artifacts':${JSON.stringify(artifacts)},'challenge_level':0,'character':0},telemetry=False))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  );
const duel = await new MobileDuel(allCards).init([data, scripts]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body, lp = [8000, 8000]) => {
  let s = `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,${lp[0]},0,0)\nDebug.SetPlayerInfo(1,${lp[1]},0,0)\n`;
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
const start = (body, lua = "", lp) => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body, lp) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
};
const runTo = (until, answer, limit = 300) => {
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
try {
  // Union: equip Y-Dragon Head to X-Head Cannon with its own effect, then lose a battle with the host.
  {
    const union = (host, unionName, lua, { effect = false } = {}) => {
      start(
        add(host, 0, "MZONE", "FACEUP_ATTACK", 2) +
          add(unionName, 0, "MZONE", "FACEUP_ATTACK", 3) +
          (effect
            ? add("Dark Hole", 0, "HAND", "FACEDOWN")
            : add("Blue-Eyes White Dragon", 1, "MZONE", "FACEUP_ATTACK", 2)),
        lua,
      );
      const m = duel.pending,
        i = idleAct(m, unionName);
      ok(i >= 0, `${unionName} can equip itself`);
      duel.respond({ type: 1, action: 5, index: i });
      runTo((m) => m.type === M.SELECT_IDLECMD, passAll);
      ok(
        names(0, L.SZONE).includes(unionName),
        `${unionName} is equipped to ${host}`,
      );
      if (effect) {
        const h = idleAct(duel.pending, "Dark Hole");
        duel.respond({ type: 1, action: 5, index: h });
        runTo((m) => m.type === M.SELECT_IDLECMD, passAll);
      } else {
        duel.respond({ type: 1, action: 7, index: null });
        runTo(
          (m) =>
            m.type === M.SELECT_IDLECMD && m.player === 0 && duel.turn === 3,
          passAll,
        );
      }
      return {
        host: names(0, L.MZONE).includes(host),
        grave: names(0, L.GRAVE),
      };
    };
    for (const [host, u] of [
      ["X-Head Cannon", "Y-Dragon Head"],
      ["X-Head Cannon", "Z-Metal Tank"],
    ]) {
      const r = union(host, u, "");
      ok(
        r.host && r.grave.includes(u),
        `${u} is destroyed by battle instead of ${host} (${JSON.stringify(r)})`,
      );
      const fx = union(host, u, "", { effect: true });
      ok(
        !fx.host && fx.grave.includes(host),
        `old Union text: Dark Hole destroys ${host} (battle only) (${JSON.stringify(fx)})`,
      );
    }
    // With Union Buster (fused Union relic) on the field the substitution is unchanged.
    const buster = passive(["union_buster"]),
      r = union("X-Head Cannon", "Y-Dragon Head", buster);
    ok(
      r.host && r.grave.includes("Y-Dragon Head"),
      `Union Buster: Y-Dragon Head still takes the battle (${JSON.stringify(r)})`,
    );
    // A Union that Union Buster equipped from the Deck on a Normal Summon substitutes too.
    start(
      add("X-Head Cannon", 0, "HAND", "FACEDOWN") +
        add("Y-Dragon Head", 0, "DECK", "FACEDOWN") +
        add("Blue-Eyes White Dragon", 1, "MZONE", "FACEUP_ATTACK", 2),
      buster,
    );
    const s = duel.pending.summons.findIndex(
      (c) => duel.name(c.code) === "X-Head Cannon",
    );
    duel.respond({ type: 1, action: 0, index: s });
    runTo((m) => m.type === M.SELECT_IDLECMD, passAll);
    ok(
      names(0, L.SZONE).includes("Y-Dragon Head"),
      "Union Buster equips Y-Dragon Head from the Deck",
    );
    duel.respond({ type: 1, action: 7, index: null });
    runTo(
      (m) => m.type === M.SELECT_IDLECMD && m.player === 0 && duel.turn === 3,
      passAll,
    );
    ok(
      names(0, L.MZONE).includes("X-Head Cannon") &&
        names(0, L.GRAVE).includes("Y-Dragon Head"),
      "Union Buster equip: Y-Dragon Head is destroyed by battle instead",
    );
  }
  // CPU = player 1. Rivalry of Warlords / Gozen Match: keep the Type / Attribute worth the most.
  {
    const keep = (card, kind) => {
      start(
        add(card, 0, "SZONE", "FACEDOWN", 2) +
          add("Lord of D.", 1, "MZONE", "FACEUP_ATTACK", 1) +
          add("Blue-Eyes White Dragon", 1, "MZONE", "FACEUP_ATTACK", 2),
      );
      const idle = runTo(
          (m) => m.type === M.SELECT_IDLECMD && m.player === 0,
          passAll,
        ),
        i = idleAct(idle, card);
      ok(i >= 0, `${card} can be activated`);
      duel.respond({ type: 1, action: 5, index: i });
      const m = runTo(
        (m) =>
          m.player === 1 &&
          m.type === (kind === "race" ? M.ANNOUNCE_RACE : M.ANNOUNCE_ATTRIB),
        passAll,
      );
      ok(m && m.player === 1, `${card} asks the CPU`);
      return duel.auto(m);
    };
    ok(
      String(keep("Rivalry of Warlords", "race").races[0]) === "8192",
      "Rivalry of Warlords: the CPU keeps its Dragon (Blue-Eyes), not Lord of D.",
    );
    if (allCards.some((c) => c.name === "Gozen Match"))
      ok(
        String(keep("Gozen Match", "attribute").attributes[0]) === "16",
        "Gozen Match: the CPU keeps its LIGHT Blue-Eyes, not the DARK Lord of D.",
      );
    ok(
      names(1, L.MZONE).includes("Blue-Eyes White Dragon"),
      "Blue-Eyes stays on the field",
    );
  }
  // 0-ATK monster: no direct attack for 0, and it goes to Defense Position (Ojama Yellow, flag 06172016).
  {
    start(
      add("Ojama Yellow", 1, "MZONE", "FACEUP_ATTACK", 3) +
        add("Great Angus", 1, "MZONE", "FACEUP_ATTACK", 2),
    );
    endTurn();
    const m = runTo(
      (m) => m.player === 1 && m.type === M.SELECT_IDLECMD,
      passAll,
    );
    ok(
      m.pos_changes.some((c) => duel.name(c.code) === "Ojama Yellow"),
      "Ojama Yellow can change position",
    );
    const r = duel.auto(m);
    ok(
      r.action === 2 &&
        duel.name(m.pos_changes[r.index].code) === "Ojama Yellow",
      "the CPU turns Ojama Yellow to Defense Position",
    );
    duel.respond(r);
    const b = runTo(
      (m) => m.player === 1 && m.type === M.SELECT_BATTLECMD,
      passAll,
    );
    ok(
      b && !b.attacks.some((c) => duel.name(c.code) === "Ojama Yellow"),
      "Ojama Yellow does not attack",
    );
    ok(
      b.attacks.some((c) => duel.name(c.code) === "Great Angus"),
      "Great Angus still attacks",
    );
  }
  // Dark Spirit of the Silent is not chained on our own Sakuretsu Armor (flag b1f59116).
  {
    start(
      add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 1) +
        add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK", 2) +
        add("Ryu-Kishin Powered", 1, "MZONE", "FACEUP_ATTACK", 2) +
        add("Sakuretsu Armor", 1, "SZONE", "FACEDOWN", 1) +
        add("Dark Spirit of the Silent", 1, "SZONE", "FACEDOWN", 2),
    );
    endTurn();
    runTo(
      (m) => m.player === 0 && m.type === M.SELECT_IDLECMD && duel.turn === 3,
      passAll,
    );
    const trap = (n) => (m) =>
      m.player === 1 &&
      m.type === M.SELECT_CHAIN &&
      m.selects.some((c) => duel.name(c.code) === n);
    const bc = runTo(
      (m) => m.player === 0 && m.type === M.SELECT_BATTLECMD,
      (m) =>
        m.type === M.SELECT_IDLECMD && m.player === 0
          ? { type: 1, action: 6, index: null }
          : passAll(m),
    );
    const a = bc.attacks.findIndex(
      (c) => duel.name(c.code) === "Blue-Eyes White Dragon",
    );
    duel.respond({ type: 0, action: 1, index: a });
    let m = runTo(trap("Sakuretsu Armor"), (m) =>
      m.type === M.SELECT_CARD && m.player === 0
        ? { type: 5, indicies: [0] }
        : passAll(m),
    );
    ok(
      m && trap("Sakuretsu Armor")(m),
      "Sakuretsu Armor is offered against the attack",
    );
    duel.respond({
      type: 8,
      index: m.selects.findIndex(
        (c) => duel.name(c.code) === "Sakuretsu Armor",
      ),
    });
    m = runTo(
      trap("Dark Spirit of the Silent"),
      (m) =>
        m.player === 1 && m.type !== M.SELECT_CHAIN ? duel.auto(m) : passAll(m),
      30,
    );
    ok(
      m && trap("Dark Spirit of the Silent")(m),
      "Dark Spirit of the Silent is offered in the chain",
    );
    ok(
      duel.auto(m).index == null,
      "Dark Spirit of the Silent is not chained on our own Sakuretsu Armor",
    );
    duel.respond({ type: 8, index: null });
    runTo(
      (m) => m.type === M.SELECT_BATTLECMD || m.type === M.SELECT_IDLECMD,
      passAll,
    );
    ok(
      names(0, L.GRAVE).includes("Blue-Eyes White Dragon"),
      "Sakuretsu Armor destroyed the attacker",
    );
  }
  // Equip waits for the Flip Summon of a monster that can use it (flag 280b9b2d: Zombyra the Dark, empty field).
  {
    start(
      add("Zombyra the Dark", 1, "MZONE", "FACEUP_ATTACK", 2) +
        add("Armed Samurai - Ben Kei", 1, "MZONE", "FACEDOWN_DEFENSE", 3) +
        add("Axe of Despair", 1, "HAND", "FACEDOWN"),
    );
    endTurn();
    const m = runTo(
        (m) => m.player === 1 && m.type === M.SELECT_IDLECMD,
        passAll,
      ),
      r = duel.auto(m);
    ok(
      r.action === 2 &&
        duel.name(m.pos_changes[r.index].code) === "Armed Samurai - Ben Kei",
      "Ben Kei is flipped up before the equip",
    );
    duel.respond(r);
    const m2 = runTo(
        (m) => m.player === 1 && m.type === M.SELECT_IDLECMD,
        passAll,
      ),
      r2 = duel.auto(m2);
    ok(
      r2.action === 5 &&
        duel.name(m2.activates[r2.index].code) === "Axe of Despair",
      "then Axe of Despair is equipped",
    );
    duel.respond(r2);
    const t = runTo((m) => m.player === 1 && m.type === M.SELECT_CARD, passAll);
    if (t?.type === M.SELECT_CARD) {
      const pick = duel.auto(t);
      ok(
        duel.name(t.selects[pick.indicies[0]].code) ===
          "Armed Samurai - Ben Kei",
        "Axe of Despair goes on Ben Kei, which attacks directly",
      );
    }
  }
  // Bad Reaction to Simochi: flipped up at the first open window (flag 05bb40d0).
  {
    start(
      add("Bad Reaction to Simochi", 1, "SZONE", "FACEDOWN", 2) +
        add("Dian Keto the Cure Master", 0, "HAND", "FACEDOWN"),
    );
    const m = runTo(
      (m) =>
        m.player === 1 &&
        m.type === M.SELECT_CHAIN &&
        m.selects.some((c) => duel.name(c.code) === "Bad Reaction to Simochi"),
      passAll,
    );
    ok(m, "Bad Reaction to Simochi is offered");
    ok(duel.auto(m).index != null, "the CPU activates Bad Reaction to Simochi");
  }
  console.log(
    `PASS flags nov30b: ${checks} checks (Union substitution, Rivalry/Gozen keep, 0-ATK monsters, Dark Spirit on Sakuretsu, equip after Flip, Bad Reaction)`,
  );
} finally {
  try {
    duel.destroy();
  } catch {}
}
