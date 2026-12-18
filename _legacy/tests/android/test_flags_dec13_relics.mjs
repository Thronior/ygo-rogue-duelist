// Relic flags of 2026-12-13 (build 0.2.60). Each block names the flag or report it covers; the fixes carry the same
// comments. Relic Lua is written by passives.py from the current sources (so it holds before the sync rebuilds
// campaign-files.json), card scripts are read from card-scripts/ (laid over scripts.json, as tools/card_scripts.py does),
// and the flagged replays are stepped when D:/Codex Exports/Replays/flags-20261213b is on this machine (skipped otherwise).
//   runtime/ai/node.exe android/test_flags_dec13_relics.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, L } from "./web/duel.js";
import { parse } from "./web/replays.js";
import { chainWindowAllowed } from "./web/duel-presentation.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
// card-scripts/ over the bundled scripts: Diffusion Wave-Motion's fix (bd58c14a5436) before the sync bundles it.
const scripts = { ...json("android/web/scripts.json") };
for (const dir of ["official"]) {
  for (const f of fs.readdirSync(root + "card-scripts/" + dir))
    if (f.endsWith(".lua"))
      scripts[f] = fs.readFileSync(
        root + "card-scripts/" + dir + "/" + f,
        "utf8",
      );
}
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  },
  cardOf = (code) => allCards.find((c) => c.id === code);
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code, arg) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      "import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game')\n" +
        code,
      JSON.stringify(arg),
    ],
    {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 1 << 26,
      env: { ...process.env, PYTHONUTF8: "1" },
    },
  );
const run = (artifacts) => ({
  curses: [],
  artifacts,
  round: 1,
  character: 0,
  lp: 8000,
  challenge_level: 0,
});
// The player's relics, and the same relics as the opponent's (Relic Mirror, a CPU or Draft opponent): passives.mirrored_script.
const mine = (a) =>
  py(
    "import passives;print(passives.script(json.loads(sys.argv[1]),telemetry=False))",
    run(a),
  );
const theirs = (a) =>
  py(
    "import passives;print('\\n'.join(passives.duel_rules(passives.multiplayer_script(json.loads(sys.argv[1]),1))))",
    run(a),
  );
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
const pick = (m, re) => duel.choices(m).find((c) => re.test(c.label))?.response;
const pass = (m) =>
  m.type === M.SELECT_IDLECMD
    ? pick(m, /^End turn/) || pick(m, /^Enter battle/)
    : m.type === M.SELECT_BATTLECMD
      ? pick(m, /^End turn/) || pick(m, /^Main phase 2/)
      : m.type === M.SELECT_CHAIN
        ? { type: 8, index: m.forced ? 0 : null }
        : duel.auto(m);
// Answers prompts with `act` (or passes) until `until` holds; returns that prompt.
const step = (until, act = () => null, limit = 400) => {
  for (let i = 0; i < limit && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (until(m)) return m;
    duel.respond(act(m) || pass(m));
  }
  assert.deepEqual(
    duel.errors.filter((x) => String(x).trim()),
    [],
    "no script errors",
  );
  return null;
};
const relicCues = (key) =>
  (duel.visuals || []).filter((v) => v.kind === "relic" && v.relic === key)
    .length;
try {
  // ddb6ff67e70e: Retribution Ward on both sides. The ward the player's damage reached sent its 400 to the CPU, whose ward
  // cut it and sent it back, forever (0 LP each time, the picture popping up endlessly). A ward's damage is never cut again.
  {
    const burn = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_END) e:SetOperation(function() if Duel.GetTurnPlayer()==0 then Duel.Damage(0,700,REASON_EFFECT) end end) Duel.RegisterEffect(e,0) end\n`;
    start(
      "",
      burn + mine(["retribution_ward"]) + "\n" + theirs(["retribution_ward"]),
    );
    duel.visuals = [];
    step((m) => m.player === 1 && m.type === M.SELECT_IDLECMD);
    ok(
      duel.lp[0] === 7700 && duel.lp[1] === 7600,
      `ddb6ff67e70e: 700 to me: 300 taken, the 400 sent back lands in full (${duel.lp})`,
    );
    ok(
      relicCues("retribution_ward") === 1,
      `ddb6ff67e70e: one ward acts once (${relicCues("retribution_ward")} cues)`,
    );
    duel.visuals = [];
    step(
      (m) => m.player === 0 && m.type === M.SELECT_IDLECMD && duel.turn >= 3,
    );
    ok(
      relicCues("retribution_ward") === 0 &&
        duel.lp[0] === 7700 &&
        duel.lp[1] === 7600,
      `ddb6ff67e70e: nothing bounces on the next turn (${relicCues("retribution_ward")} cues, ${duel.lp})`,
    );
  }
  // Omni Banishment (Discord, 2026-12-13): "you can banish 1 card from your Deck" asks Yes/No first; No banishes nothing.
  {
    const lua = mine(["omni_banishment"]),
      ask = (m) =>
        m.player === 0 && [M.SELECT_YESNO, M.SELECT_CARD].includes(m.type);
    for (const yes of [false, true]) {
      start("", lua);
      const m = step(ask);
      ok(
        m?.type === M.SELECT_YESNO && m.relic === "omni_banishment",
        "Omni Banishment: a Yes/No in the Standby Phase, named for the relic",
      );
      duel.respond(
        duel.choices(m).find((c) => c.response.yes === yes).response,
      );
      if (yes) {
        const s = duel.pending;
        ok(
          s?.type === M.SELECT_CARD && s.min === 1 && s.max === 1,
          "Omni Banishment: after Yes, 1 card from the Deck",
        );
        duel.respond({ type: R.SELECT_CARD, indicies: [0] });
      }
      step((m) => m.player === 0 && m.type === M.SELECT_IDLECMD);
      ok(
        duel.query(0, L.REMOVED).length === (yes ? 1 : 0) &&
          duel.query(0, L.DECK).length === (yes ? 9 : 10),
        `Omni Banishment: ${yes ? "Yes banishes 1" : "No banishes nothing"}`,
      );
    }
  }
  // Spell Sanctuary (Discord, 2026-12-13: "Normal Spells don't work on the opponent's turn"): on Chain sometimes a Set Normal
  // Spell came up only after a summon, an attack or a chain. It now also asks at the opponent's End Phase.
  {
    const REBORN = id("Monster Reborn"),
      ctx = (phase) => ({
        turnPlayer: 1,
        phase,
        card: cardOf,
        script: () => "",
      });
    const window = (code, phase, position = 10) => ({
      player: 0,
      selects: [{ code, location: L.SZONE, position }],
      hint_timing: 0,
      hint_timing_other: 0,
    });
    ok(
      chainWindowAllowed(window(REBORN, 512), "sometimes", [], ctx(512)),
      "Spell Sanctuary: a Set Monster Reborn asks at the opponent's End Phase",
    );
    ok(
      !chainWindowAllowed(window(REBORN, 1), "sometimes", [], ctx(1)),
      "Spell Sanctuary: but not at the start of their turn",
    );
    ok(
      !chainWindowAllowed(
        window(id("Book of Moon"), 512),
        "sometimes",
        [],
        ctx(512),
      ),
      "a Set Quick-Play Spell keeps its own rules",
    );
    // In the core: Set on turn 1, offered (Chain sometimes) and resolved in the opponent's End Phase.
    start(
      add("Monster Reborn", 0, "HAND", "FACEDOWN") +
        add("Battle Ox", 0, "GRAVE", "FACEUP"),
      mine(["cursed_spell_sanctuary"]),
    );
    let used = null;
    step(
      () => false,
      (m) => {
        if (m.player === 0 && m.type === M.SELECT_IDLECMD && duel.turn === 1)
          return pick(m, /^Set · Monster Reborn/) || null;
        if (m.player === 0 && m.type === M.SELECT_CHAIN && duel.turn === 2) {
          const i = (m.selects || []).findIndex((c) => c.code === REBORN);
          if (
            i >= 0 &&
            !used &&
            chainWindowAllowed(m, "sometimes", duel.activeChain, {
              turnPlayer: duel.player,
              phase: duel.phase,
              attackers: 0,
              card: cardOf,
              script: (code) => scripts[`c${code}.lua`],
            })
          ) {
            used = duel.phase;
            return { type: R.SELECT_CHAIN, index: i };
          }
        }
        if (m.player === 0 && m.type === M.SELECT_CARD && used)
          return {
            type: R.SELECT_CARD,
            indicies: [m.selects.findIndex((c) => c.code === id("Battle Ox"))],
          };
        return null;
      },
      120,
    );
    ok(
      used === 512 &&
        duel.query(0, L.MZONE).some((c) => c && c.code === id("Battle Ox")),
      `Spell Sanctuary: Monster Reborn used in the opponent's End Phase (phase ${used})`,
    );
  }
  // bd58c14a5436: Diffusion Wave-Motion ("If your opponent controls a monster: Pay 1000 LP...") was activated against an
  // empty field and its 1000 LP paid (upstream's script had no such condition). card-scripts/official/c87880531.lua.
  {
    const board = (theirs) =>
      add("Diffusion Wave-Motion", 0, "HAND", "FACEDOWN") +
      add("Dark Magician", 0, "MZONE", "FACEUP_ATTACK") +
      (theirs ? add("Kuriboh", 1, "MZONE", "FACEUP_ATTACK") : "");
    for (const theirMonster of [false, true]) {
      start(
        board(theirMonster),
        "Duel.SkipPhase(0,PHASE_DRAW,RESET_PHASE+PHASE_END,1)\n",
      );
      // Turn 1 has no Battle Phase (IsAbleToEnterBP): play the check on turn 3.
      const m = step(
        (m) => m.player === 0 && m.type === M.SELECT_IDLECMD && duel.turn === 3,
      );
      ok(
        !!pick(m, /^Activate · Diffusion Wave-Motion/) === theirMonster,
        `bd58c14a5436: Diffusion Wave-Motion ${theirMonster ? "can" : "cannot"} be activated ${theirMonster ? "with" : "without"} an opponent's monster`,
      );
    }
  }
  const folder = "D:/Codex Exports/Replays/flags-20261213b/replays/";
  if (fs.existsSync(folder)) {
    const files = fs.readdirSync(folder);
    const load = (prefix) =>
      parse(
        gunzipSync(
          fs.readFileSync(folder + files.find((f) => f.startsWith(prefix))),
        ).toString(),
      );
    // Replays the record up to (not including) response `stop` (to the end without one), and returns the prompt there.
    const play = (rec, stop = Infinity, each = () => {}) => {
      duel.start(...rec.start);
      for (let i = 0; i < rec.responses.length; i++) {
        const m = duel.pending,
          r = rec.responses[i];
        assert(m, `no prompt at ${i}`);
        if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
          continue;
        if (m.type === M.SELECT_CHAIN && r.type !== 8) {
          duel.respond({ type: 8, index: null });
          i--;
          continue;
        }
        if (i === stop) return m;
        duel.visuals = [];
        duel.respond(r);
        each(i);
      }
      return duel.pending;
    };
    // fc040c92d1af: "Berserker's Pact doesn't consider Burst Stream of Destruction ... soft locking the duel in Battle Phase".
    // Blue-Eyes White Dragon is not forced: the core lists only Warrior Dai Grepher, whose second attack (the relic's +1) is
    // left; once it is made, Main Phase 2 and the End Phase come back. The notice (mobile.js forcedBattleNotice) now names it.
    {
      const m = play(load("fc040c92"));
      ok(
        m?.type === M.SELECT_BATTLECMD && !m.to_m2 && !m.to_ep,
        "fc040c92d1af: the replay ends with Main Phase 2 / End Phase locked",
      );
      const able = (m.attacks || []).map((c) => duel.name(c.code));
      ok(
        able.length === 1 && able[0] === "Warrior Dai Grepher",
        "fc040c92d1af: only Warrior Dai Grepher must attack, not Blue-Eyes White Dragon: " +
          able,
      );
      duel.respond(pick(m, /^Attack · Warrior Dai Grepher/));
      const next = step(
        (m) => m.player === 0 && m.type === M.SELECT_BATTLECMD,
        () => null,
        20,
      );
      ok(
        next && next.to_m2 && next.to_ep && !next.attacks.length,
        "fc040c92d1af: after that attack the Battle Phase can end",
      );
      const src = fs.readFileSync(root + "android/web/mobile.js", "utf8");
      ok(
        src.includes(
          "can still attack: monsters you control must attack, if able.`",
        ),
        "fc040c92d1af: the notice names the monsters",
      );
      for (const lang of [
        "de",
        "es",
        "fr",
        "it",
        "pt",
        "ja",
        "ko",
        "zh",
        "zh-tw",
        "ar",
      ])
        ok(
          json(`data/i18n/ui/${lang}.json`)[
            "{0} can still attack: monsters you control must attack, if able."
          ]?.includes("{0}"),
          `fc040c92d1af: ${lang} translation`,
        );
    }
    // ddb6ff67e70e in the replay, its ward Lua swapped for today's: the ward cues stop (before: one on almost every prompt).
    {
      const rec = load("ddb6ff67"),
        block =
          /do local pending,a=0,nil[\s\S]*?Duel\.RegisterEffect\(a,0\) end/g;
      const fresh = mine(["retribution_ward"]).match(block)?.[0];
      ok(fresh, "the ward block is found in the generated script");
      const before = rec.start[8].match(block)?.length;
      rec.start[8] = rec.start[8].replace(block, () => fresh);
      let cues = 0;
      play(rec, Infinity, (i) => {
        if (i >= 150) cues += relicCues("retribution_ward");
      });
      ok(
        before === 2 && cues <= 2,
        `ddb6ff67e70e: no endless ward cues in the replay (${cues} from response 150 on)`,
      );
    }
    // bd58c14a5436 in the replay: at turn 9 the opponent's field is empty once Thousand Knives resolves.
    {
      const m = play(load("bd58c14a"), 123);
      ok(
        duel.query(1, L.MZONE).every((c) => !c) &&
          !pick(m, /^Activate · Diffusion Wave-Motion/),
        "bd58c14a5436: no Diffusion Wave-Motion (and no 1000 LP) against an empty field",
      );
    }
  } else console.log("SKIP replay checks: flags-20261213b folder not present");
  console.log(`PASS flags dec13 relics: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  try {
    duel.destroy();
  } catch {}
}
