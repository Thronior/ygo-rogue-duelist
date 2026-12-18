// Behaviour flags of 2026-11-29 (third export, build 0.2.48) and one Discord report. Engine duels always run; the flagged
// replays are checked too when the export folder is on this machine.
// 06883b78: Contract with the Abyss did not offer Chakra: rules-correct. Its Tributes must add up to exactly Level 7 and
//           every monster in hand and on the field was Level 2 or 4. With a Level 3 + Level 4 it is offered.
// 488d57f8: the CPU spent Mystical Space Typhoon on a Toon World that Toon Kingdom keeps from card-effect destruction
//           (fixed earlier today in the activation rule); now every destroy effect also picks such a card last.
// 60110d24: Ms. Judge negated Snatch Steal, yet it still equipped and control switched: EDOPro rules, kept by the user
//           (2026-11-29; a "negated Equip Spells never equip" rule was tried and reverted).
// b8d62d67: two Kuriboh for one attack: legal (two chained activations, one discard each), but the second was wasted and
//           the first only saved 500 LP at 6000. The CPU keeps Kuriboh for damage that matters.
// bcdb8b38: "freezing" at the opponent's Draw Phase: the engine is not stuck. The pending prompt is the player's own optional
//           chain window for a Set Jar of Greed; passing it lets the CPU play its turn normally.
// e21a2f1d: the CPU revived the player's Blue-Eyes White Dragon with Monster Reborn, then Tributed it for a Set Jinzo: an
//           opponent-owned monster counted as "borrowed" (free) even though it was Summoned and stays.
// Discord (Prunk44): Plant Food Chain on Chain sometimes asked in every window except the attack declaration.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { chainWindowAllowed } from "./web/duel-presentation.js";
import { OcgHintTiming as T } from "./web/vendor/package/dist/index.js";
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
const add = (n, p, loc, pos, seq = 0, owner = p) =>
  `Debug.AddCard(${id(n)},${owner},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body, filler = "Kuriboh") => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add(filler, p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
const start = (body, lua = "", filler) => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body, filler) + lua, 0);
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
const relics = (mine, theirs = []) =>
  `-- SHADOW_RUN_AI ${JSON.stringify({ activeRelics: [mine, theirs] })}\n`;
// The player ends turn 1; the CPU plays turn 2 with its own policy. Returns the CPU's activations (card names).
function cpuTurn(body, lua = "", filler) {
  start(body, lua, filler);
  const played = [];
  for (let i = 0; i < 150 && duel.pending && !duel.finished; i++) {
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
const replays = "D:/Codex Exports/Replays/flags-20261129c/replays/";
const { gunzipSync } = await import("node:zlib"),
  { parse } = await import("./web/replays.js");
const haveReplays = fs.existsSync(replays);
// Plays a flagged replay up to (not including) the given step and returns the prompt there and the CPU's answer.
function replayAt(prefix, step) {
  const rec = parse(
    gunzipSync(
      fs.readFileSync(
        replays + fs.readdirSync(replays).find((f) => f.startsWith(prefix)),
      ),
    ).toString(),
  );
  duel.start(...rec.start);
  for (let i = 0; i < Math.min(step, rec.responses.length); i++) {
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
  return { m: duel.pending, a: duel.pending ? duel.auto() : null, rec };
}

// 06883b78 (rules): Contract with the Abyss Ritual Summons Chakra (DARK, Level 7) only with Tributes of exactly Level 7.
{
  const contract = () =>
    duel.pending.activates.some(
      (c) => duel.name(c.code) === "Contract with the Abyss",
    );
  start(
    add("Contract with the Abyss", 0, "HAND", "FACEDOWN") +
      add("Chakra", 0, "HAND", "FACEDOWN") +
      add("Giant Germ", 0, "HAND", "FACEDOWN") +
      add("Wall of Illusion", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Senju of the Thousand Hands", 0, "MZONE", "FACEUP_ATTACK", 2),
  );
  ok(
    !contract(),
    "Levels 2 + 4 + 4 cannot make exactly 7: Contract with the Abyss is not offered for Chakra (as in the flag)",
  );
  start(
    add("Contract with the Abyss", 0, "HAND", "FACEDOWN") +
      add("Chakra", 0, "HAND", "FACEDOWN") +
      add("Sangan", 0, "HAND", "FACEDOWN") +
      add("Wall of Illusion", 0, "MZONE", "FACEUP_ATTACK", 1),
  );
  ok(
    contract(),
    "Level 4 + Level 3 make 7: Contract with the Abyss is offered and can Ritual Summon Chakra",
  );
  if (haveReplays) {
    const { m } = replayAt("06883b78", 78);
    ok(
      m.type === M.SELECT_IDLECMD &&
        !m.activates.some(
          (c) => duel.name(c.code) === "Contract with the Abyss",
        ),
      "06883b78 step 78: the same board offers no Contract activation",
    );
  }
}
// 60110d24: EDOPro rules are kept. A negated Equip Spell still equips (Snatch Steal takes control through Ms. Judge);
// Equip Spells that are not negated and Premature Burial work as always; other negated Spells do nothing.
{
  const heads = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EFFECT_TOSS_COIN_CHOOSE) e:SetOperation(function(e,tp,eg,ep,ev) local r={} for i=1,(ev&0xffff) do r[i]=COIN_HEADS end Duel.SetCoinResult(table.unpack(r)) end) Duel.RegisterEffect(e,0) end\n`;
  const negator = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_CHAIN_SOLVING) e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp) if rp==0 then Duel.NegateEffect(ev) end end) Duel.RegisterEffect(e,1) end\n`;
  const activate = (body, spell, lua) => {
    start(
      body +
        add(spell, 0, "HAND", "FACEDOWN") +
        add("Blue-Eyes White Dragon", 0, "GRAVE", "FACEUP"),
      lua,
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
      duel.respond(
        duel.pending.type === M.SELECT_YESNO
          ? { type: 3, yes: false }
          : pass(duel.pending),
      );
  };
  activate(
    add("Ms. Judge", 1, "MZONE", "FACEUP_ATTACK", 2),
    "Snatch Steal",
    heads,
  );
  ok(
    names(0, L.MZONE).includes("Ms. Judge") &&
      names(0, L.SZONE).includes("Snatch Steal"),
    "EDOPro rules: Snatch Steal negated by Ms. Judge still equips and takes control",
  );
  activate(
    add("Vorse Raider", 1, "MZONE", "FACEUP_ATTACK", 2),
    "Snatch Steal",
    "",
  );
  ok(
    names(0, L.MZONE).includes("Vorse Raider") &&
      names(0, L.SZONE).includes("Snatch Steal"),
    "an Equip Spell that is not negated still equips (Snatch Steal takes control)",
  );
  activate(
    add("Vorse Raider", 0, "MZONE", "FACEUP_ATTACK", 2),
    "Premature Burial",
    "",
  );
  ok(
    names(0, L.MZONE).includes("Blue-Eyes White Dragon") &&
      names(0, L.SZONE).includes("Premature Burial"),
    "Premature Burial still equips to the monster it Special Summons",
  );
  activate(
    add("Vorse Raider", 1, "MZONE", "FACEUP_ATTACK", 2),
    "Change of Heart",
    negator,
  );
  ok(
    names(1, L.MZONE).includes("Vorse Raider"),
    "other negated Spells are unchanged (Change of Heart takes nothing)",
  );
}
// 488d57f8: Toon Kingdom keeps Toon World from destruction; no destroy effect of the CPU picks it while something else can go.
{
  const tk = relics(["toon_kingdom"]);
  const lone = cpuTurn(
    add("Toon World", 0, "SZONE", "FACEUP", 1) +
      add("Mystical Space Typhoon", 1, "HAND", "FACEDOWN"),
    tk,
  );
  ok(
    !lone.includes("Mystical Space Typhoon") &&
      names(0, L.SZONE).includes("Toon World"),
    "no Mystical Space Typhoon on a lone protected Toon World (" +
      lone.join(", ") +
      ")",
  );
  const both = cpuTurn(
    add("Toon World", 0, "SZONE", "FACEUP", 1) +
      add("Waboku", 0, "SZONE", "FACEDOWN", 3) +
      add("Mystical Space Typhoon", 1, "HAND", "FACEDOWN"),
    tk,
  );
  ok(
    names(0, L.SZONE).includes("Toon World") &&
      !names(0, L.SZONE).includes("Waboku"),
    "beside a Set card, Mystical Space Typhoon takes the Set card (" +
      both.join(", ") +
      ")",
  );
  const plain = cpuTurn(
    add("Toon World", 0, "SZONE", "FACEUP", 1) +
      add("Mystical Space Typhoon", 1, "HAND", "FACEDOWN"),
  );
  ok(
    plain.includes("Mystical Space Typhoon") &&
      names(0, L.GRAVE).includes("Toon World"),
    "without the relic Toon World is still a target (" + plain.join(", ") + ")",
  );
  if (haveReplays) {
    let { m, a } = replayAt("488d57f8", 59);
    ok(
      m.type === M.SELECT_CHAIN &&
        (a.index == null ||
          duel.name(m.selects[a.index].code) !== "Mystical Space Typhoon"),
      "488d57f8 step 59: no Mystical Space Typhoon in the Draw Phase",
    );
    ({ m, a } = replayAt("488d57f8", 61));
    ok(
      duel.name(m.selects[a.indicies[0]].code) !== "Toon World",
      "488d57f8 step 61: an activated Mystical Space Typhoon does not target the protected Toon World",
    );
  }
}
// b8d62d67: one Kuriboh stops lethal damage; a second copy is never chained to it, and small damage keeps it in hand.
{
  // Turn 3: the player attacks with what is on the field; returns the CPU's chain links in that battle.
  const battle = (body, lp) => {
    duel.start(
      [],
      [],
      8000,
      lp,
      0,
      7,
      [],
      [],
      field(body, "Mystical Elf").replace(
        "Debug.SetPlayerInfo(1,8000,0,0)",
        `Debug.SetPlayerInfo(1,${lp},0,0)`,
      ),
      0,
    );
    duel.core.startDuel(duel.h);
    duel.advance();
    const played = [];
    for (let i = 0; i < 120 && duel.pending && !duel.finished; i++) {
      const m = duel.pending;
      if (duel.turn >= 4) break;
      if (m.player === 0) {
        if (m.type === M.SELECT_IDLECMD)
          duel.respond({
            type: 1,
            action: duel.turn === 3 && m.to_bp ? 6 : 7,
            index: null,
          });
        else if (m.type === M.SELECT_BATTLECMD)
          duel.respond(
            m.attacks.length
              ? { type: 0, action: 1, index: 0 }
              : { type: 0, action: 3, index: null },
          );
        else duel.respond(pass(m));
      } else {
        const a = duel.auto(m);
        if (m.type === M.SELECT_CHAIN && a.index != null)
          played.push(duel.name(m.selects[a.index].code));
        duel.respond(a);
      }
    }
    return played;
  };
  let played = battle(
    add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 2) +
      add("Kuriboh", 1, "HAND", "FACEDOWN") +
      add("Kuriboh", 1, "HAND", "FACEDOWN"),
    2500,
  );
  ok(
    played.filter((n) => n === "Kuriboh").length === 1 && duel.lp[1] === 2500,
    "lethal 3000 damage: exactly one Kuriboh is discarded (" +
      played.join(", ") +
      " LP " +
      duel.lp[1] +
      ")",
  );
  played = battle(
    add("Mystical Elf", 0, "MZONE", "FACEUP_ATTACK", 2) +
      add("Kuriboh", 1, "HAND", "FACEDOWN") +
      add("Kuriboh", 1, "HAND", "FACEDOWN"),
    6000,
  );
  ok(
    !played.includes("Kuriboh"),
    "800 damage at 6000 LP: Kuriboh stays in hand (" + played.join(", ") + ")",
  );
  if (haveReplays) {
    let { m, a } = replayAt("b8d62d67", 47);
    ok(
      m.type === M.SELECT_CHAIN && a.index == null,
      "b8d62d67 step 47: no Kuriboh for 500 damage at 6000 LP",
    );
    ({ m, a } = replayAt("b8d62d67", 48));
    ok(
      m.type === M.SELECT_CHAIN && a.index == null,
      "b8d62d67 step 48: no second Kuriboh chained to the first",
    );
  }
}
// e21a2f1d: a monster of the player's that the CPU revived is not a free Tribute.
{
  const played = cpuTurn(
    add("Blue-Eyes White Dragon", 0, "GRAVE", "FACEUP") +
      add("Gemini Elf", 0, "MZONE", "FACEUP_ATTACK", 2) +
      add("Monster Reborn", 1, "HAND", "FACEDOWN") +
      add("Jinzo", 1, "HAND", "FACEDOWN"),
  );
  const bewd = duel
    .query(1, L.MZONE)
    .find((c) => c && duel.name(c.code) === "Blue-Eyes White Dragon");
  ok(
    played.includes("Monster Reborn") && bewd && duel.summonedHere(bewd),
    "the CPU revives the player's Blue-Eyes White Dragon and keeps it (" +
      played.join(", ") +
      ")",
  );
  ok(
    !names(1, L.MZONE).includes("Jinzo"),
    "Blue-Eyes is not Tributed for a Jinzo",
  );
  if (haveReplays) {
    const { m, a } = replayAt("e21a2f1d", 74);
    ok(
      m.type === M.SELECT_IDLECMD &&
        a.action !== 3 &&
        !(a.action === 0 && duel.name(m.summons[a.index].code) === "Jinzo"),
      "e21a2f1d step 74: no Jinzo over the revived Blue-Eyes (" +
        JSON.stringify(a) +
        ")",
    );
  }
}
// bcdb8b38: the reported prompt is the player's own Jar of Greed chain window; passing it continues the duel.
if (haveReplays) {
  const { m, rec } = replayAt("bcdb8b38", 999);
  ok(
    m?.type === M.SELECT_CHAIN &&
      m.player === 0 &&
      !m.forced &&
      m.selects.every((c) => duel.name(c.code) === "Jar of Greed"),
    "bcdb8b38: the pending prompt at the report is the player's optional Jar of Greed window",
  );
  duel.respond({ type: 8, index: null });
  let cpu = 0;
  for (
    let i = 0;
    i < 40 && duel.pending && !duel.finished && duel.turn === 4;
    i++
  ) {
    const p = duel.pending;
    if (p.player === 1) cpu++;
    duel.respond(p.player === 1 ? duel.auto() : pass(p));
  }
  ok(
    cpu > 0 && (duel.turn > 4 || duel.finished),
    "bcdb8b38: after the pass the CPU plays and ends turn 4 (" +
      cpu +
      " CPU answers)",
  );
}
// Discord (Prunk44): Plant Food Chain on Chain sometimes asks around a battle and in answer to a chain, not in every window.
{
  const byId = new Map(meta.cards.map((c) => [c.id, c]));
  const ctx = (phase) => ({
    turnPlayer: 1,
    phase,
    card: (code) => byId.get(code),
    script: (code) => scripts[`c${code}.lua`],
  });
  const ask = (timing, phase, chain = []) =>
    chainWindowAllowed(
      {
        player: 0,
        selects: [{ code: id("Plant Food Chain"), location: 8, position: 10 }],
        hint_timing: 0,
        hint_timing_other: timing,
      },
      "sometimes",
      chain,
      ctx(phase),
    );
  ok(ask(T.ATTACK, 8), "Plant Food Chain asks at the attack declaration");
  ok(ask(T.DAMAGE_STEP, 16), "Plant Food Chain asks in the Damage Step");
  ok(ask(0, 4, [{ code: 1 }]), "Plant Food Chain asks in answer to a chain");
  ok(
    !ask(T.DRAW_PHASE, 1) &&
      !ask(T.STANDBY_PHASE, 2) &&
      !ask(T.END_PHASE, 512) &&
      !ask(T.SUMMON, 4),
    "Plant Food Chain no longer asks in the Draw, Standby, End Phase or summon windows",
  );
  ok(
    chainWindowAllowed(
      {
        player: 0,
        selects: [{ code: id("Plant Food Chain"), location: 8, position: 10 }],
        hint_timing: 0,
        hint_timing_other: T.END_PHASE,
      },
      "always",
      [],
      ctx(512),
    ),
    "on Chain it still asks everywhere",
  );
}
console.log(
  `PASS test_flags_nov29c (${checks} checks${haveReplays ? ", replays included" : ""})`,
);
