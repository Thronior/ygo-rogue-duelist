// Behaviour flags of 2026-11-29 (second export, builds 0.2.47 and 0.2.48). Engine duels always run; the flagged replays
// are checked too when the export folder is on this machine.
// 09a979b6: Silent Swordsman LV3 negated Snatch Steal, but it still equipped and took control. That is how EDOPro works and
//           the user kept it (2026-11-29). The CPU had also spent Brain Control on it twice, which really is negated.
// 9823a7f7: Swarm of Locusts aimed at a Pyramid of Light that Chimera Sphinx keeps from card-effect destruction, beside a
//           Set Waboku it could have destroyed.
// 9ecaf159: King Dragun left Black Luster Soldier - Envoy of the Beginning only the CPU's own monsters to banish; it
//           activated anyway and banished itself.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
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
const field = (body) => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
const start = (body, lua = "") => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
};
const names = (p, loc) =>
  duel
    .query(p, loc)
    .filter(Boolean)
    .map((c) => duel.name(c.code));
const pass = (m) =>
  m.type === M.SELECT_CHAIN
    ? { type: 8, index: m.forced ? 0 : null }
    : duel.auto(m);
// The player ends turn 1; the CPU plays turn 2 with its own policy. Returns the CPU's chain links (card names).
function cpuTurn(body, lua = "") {
  start(body, lua);
  const played = [];
  for (let i = 0; i < 120 && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (duel.turn >= 3 && m.player === 0 && m.type === M.SELECT_IDLECMD) break;
    if (m.player === 0)
      duel.respond(
        m.type === M.SELECT_IDLECMD
          ? { type: 1, action: 7, index: null }
          : m.type === M.SELECT_BATTLECMD
            ? { type: 0, action: 3, index: null }
            : pass(m),
      );
    else {
      const a = duel.auto(m);
      const list =
        m.type === M.SELECT_IDLECMD && a.action === 5
          ? m.activates
          : m.type === M.SELECT_CHAIN && a.index != null
            ? m.selects
            : null;
      if (list) played.push(duel.name(list[a.index].code));
      duel.respond(a);
    }
  }
  return played;
}
const relics = (list) =>
  `-- SHADOW_RUN_AI ${JSON.stringify({ activeRelics: [list, []] })}\n`;
const replays = "D:/Codex Exports/Replays/flags-20261129b/replays/";
const { gunzipSync } = await import("node:zlib"),
  { parse } = await import("./web/replays.js");
// Plays a flagged replay up to (not including) the given step and returns the CPU's answer there.
function replayAuto(prefix, step) {
  const rec = parse(
    gunzipSync(
      fs.readFileSync(
        replays + fs.readdirSync(replays).find((f) => f.startsWith(prefix)),
      ),
    ).toString(),
  );
  duel.start(...rec.start);
  for (let i = 0; i < step; i++) {
    const m = duel.pending,
      r = rec.responses[i];
    if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN) continue;
    if (m.type === M.SELECT_CHAIN && r.type !== 8) {
      duel.respond({ type: 8, index: null });
      i--;
      continue;
    }
    duel.respond(r);
  }
  return { m: duel.pending, a: duel.auto() };
}
const haveReplays = fs.existsSync(replays);

// 09a979b6 (rules): a negated Equip Spell still equips, as in EDOPro (user, 2026-11-29: the "never equips" fix was reverted),
// so Snatch Steal on Silent Swordsman LV3 takes control. Normal Spells such as Brain Control are negated.
{
  const activate = (spell, owner) => {
    start(
      add("Silent Swordsman LV3", owner, "MZONE", "FACEUP_ATTACK", 2) +
        add(spell, 0, "HAND", "FACEDOWN"),
    );
    const m = duel.pending;
    duel.respond({
      type: 1,
      action: 5,
      index: m.activates.findIndex((c) => duel.name(c.code) === spell),
    });
    for (
      let i = 0;
      i < 12 && duel.pending && duel.pending.type !== M.SELECT_IDLECMD;
      i++
    )
      duel.respond(pass(duel.pending));
  };
  activate("Snatch Steal", 1);
  ok(
    names(0, L.MZONE).includes("Silent Swordsman LV3") &&
      names(0, L.SZONE).includes("Snatch Steal"),
    "EDOPro rules: Snatch Steal still equips through the negation and takes control",
  );
  activate("Axe of Despair", 0);
  ok(
    duel.query(0, L.MZONE).find(Boolean).attack === 2000 &&
      names(0, L.SZONE).includes("Axe of Despair"),
    "its controller's own Equip Spell still equips (only the opponent's Spells are negated)",
  );
  activate("Brain Control", 1);
  ok(
    names(1, L.MZONE).includes("Silent Swordsman LV3"),
    "Brain Control is still negated",
  );
}
// 09a979b6 (CPU): Brain Control is not spent on Silent Swordsman LV3 (it is negated); Snatch Steal may take it (EDOPro).
{
  const played = cpuTurn(
    add("Silent Swordsman LV3", 0, "MZONE", "FACEUP_ATTACK", 2) +
      add("Brain Control", 1, "HAND", "FACEDOWN"),
  );
  ok(
    !played.includes("Brain Control"),
    "the CPU keeps Brain Control against a lone Silent Swordsman LV3 (" +
      played.join(", ") +
      ")",
  );
  ok(
    names(0, L.MZONE).includes("Silent Swordsman LV3"),
    "Silent Swordsman LV3 is still the player's",
  );
  if (haveReplays) {
    const { m, a } = replayAuto("09a979b6", 29);
    ok(
      m.type === M.SELECT_IDLECMD &&
        !(
          a.action === 5 &&
          duel.name(m.activates[a.index].code) === "Brain Control"
        ),
      "09a979b6 step 29: no Brain Control on Silent Swordsman LV3",
    );
  }
}
// 9823a7f7: Swarm of Locusts destroys the Set Waboku, not the Pyramid of Light that Chimera Sphinx protects.
{
  const pyramid = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) e:SetTargetRange(LOCATION_SZONE,0) e:SetTarget(function(e,c) return c:IsFaceup() and c:IsCode(${id("Pyramid of Light")}) end) e:SetValue(1) Duel.RegisterEffect(e,0) end\n`;
  const body =
    add("Pyramid of Light", 0, "SZONE", "FACEUP", 1) +
    add("Waboku", 0, "SZONE", "FACEDOWN", 3) +
    add("Swarm of Locusts", 1, "MZONE", "FACEDOWN_DEFENSE", 2);
  const lua = relics(["chimera_sphinx"]) + pyramid;
  const played = cpuTurn(body, lua);
  // Since the Pacman deck review (2026-11-30) the CPU turns Swarm of Locusts face-down again in Main Phase 2 with its own
  // effect (an activation the turn records), so it may be Set again at the end of the turn.
  const flipped = (list = played) =>
    duel
      .query(1, L.MZONE)
      .some(
        (c) => c && duel.name(c.code) === "Swarm of Locusts" && c.position & 5,
      ) || list.includes("Swarm of Locusts");
  ok(flipped(), "the CPU Flip Summons Swarm of Locusts");
  ok(
    names(0, L.SZONE).includes("Pyramid of Light") &&
      names(0, L.GRAVE).includes("Waboku"),
    "Swarm of Locusts destroyed Waboku, not the protected Pyramid of Light",
  );
  const plain = cpuTurn(
    add("Pyramid of Light", 0, "SZONE", "FACEUP", 1) +
      add("Swarm of Locusts", 1, "MZONE", "FACEDOWN_DEFENSE", 2),
  );
  ok(
    flipped(plain) && names(0, L.GRAVE).includes("Pyramid of Light"),
    "without the relic an unprotected Pyramid of Light is still a target",
  );
  if (haveReplays) {
    const { m, a } = replayAuto("9823a7f7", 154);
    ok(
      duel.name(m.selects[a.indicies[0]].code) === "Waboku",
      "9823a7f7 step 154: Swarm of Locusts targets Waboku",
    );
  }
}
// 9ecaf159: Black Luster Soldier - Envoy of the Beginning does not banish itself when King Dragun guards every enemy.
{
  const body =
    add("King Dragun", 0, "MZONE", "FACEUP_ATTACK", 1) +
    add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 2) +
    add(
      "Black Luster Soldier - Envoy of the Beginning",
      1,
      "MZONE",
      "FACEUP_ATTACK",
      2,
    );
  const played = cpuTurn(body);
  ok(
    !names(1, L.REMOVED).length && !names(0, L.REMOVED).length,
    "King Dragun: Black Luster Soldier does not banish itself (it battles instead)",
  );
  const lord = cpuTurn(
    add("Lord of D.", 1, "MZONE", "FACEUP_ATTACK", 1) +
      add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 2) +
      add(
        "Black Luster Soldier - Envoy of the Beginning",
        1,
        "MZONE",
        "FACEUP_ATTACK",
        2,
      ),
  );
  ok(
    !names(1, L.REMOVED).length && !names(0, L.REMOVED).length,
    "Lord of D. guards Dragons from either side: no wasted banish",
  );
  const open = cpuTurn(
    add("Gate Guardian", 0, "MZONE", "FACEUP_ATTACK", 2) +
      add(
        "Black Luster Soldier - Envoy of the Beginning",
        1,
        "MZONE",
        "FACEUP_ATTACK",
        2,
      ),
  );
  ok(
    open.includes("Black Luster Soldier - Envoy of the Beginning") &&
      names(0, L.REMOVED).includes("Gate Guardian"),
    "with a targetable enemy (Gate Guardian, 3750 ATK) it still banishes (" +
      open.join(", ") +
      ")",
  );
  if (haveReplays) {
    let { m, a } = replayAuto("9ecaf159", 262);
    ok(a.index == null, "9ecaf159 step 262: no Black Luster Soldier banish");
    ({ m, a } = replayAuto("9ecaf159", 263));
    ok(
      duel.name(m.selects[a.indicies[0]].code) === "Sheep Token",
      "9ecaf159 step 263: once activated, a Sheep Token goes instead of itself",
    );
  }
}
console.log(
  `PASS test_flags_nov29b (${checks} checks${haveReplays ? ", replays included" : ""})`,
);
