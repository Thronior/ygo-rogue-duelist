// Behaviour flags reviewed on 2026-12-15 (after v0.2.62), rulesB's list. Run from android/: ../runtime/ai/node.exe test_flags_dec15b_rulesB.mjs
// a2968e6b  A Trap Monster's Spell & Trap Zone: the core counts it as taken but still offers it as a free place, and the duel's own
//           tracker of it read m.code (a MOVE message has m.card), so it never recorded anything. The Living Traps relic Set the
//           second Trap Monster, automatic placement picking the centre first, into Zoma's old zone and the two shared one zone.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { attackBlock, ATTACK_REASONS } from "./web/activation-reasons.js";
import { R, I, B } from "./web/engine.js";
import vm from "node:vm";
import { gunzipSync } from "node:zlib";
import { parse } from "./web/replays.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    if (typeof n === "number") return n;
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code, ...args) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game')\n${code}`,
      ...args,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  );
const passive = (run) =>
  py(
    "import passives;print(passives.script(json.loads(sys.argv[1]),telemetry=False))",
    JSON.stringify({
      curses: [],
      artifacts: [],
      round: 1,
      character: 0,
      lp: 8000,
      challenge_level: 0,
      ...run,
    }),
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
const start = (body, lua = "") => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
};
const runTo = (until, answer, limit = 300) => {
  for (let i = 0; i < limit && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (until(m)) return m;
    duel.respond(answer(m));
  }
  return null;
};
const passAll = (m) =>
  m.type === M.SELECT_CHAIN
    ? { type: 8, index: m.forced ? 0 : null }
    : m.player === 0 && m.type === M.SELECT_IDLECMD
      ? { type: 1, action: 7, index: null }
      : m.player === 0 && m.type === M.SELECT_BATTLECMD
        ? { type: 0, action: 3, index: null }
        : duel.auto(m);
const names = (p, loc) =>
  duel
    .query(p, loc)
    .filter(Boolean)
    .map((c) => duel.name(c.code));
const idle = () =>
  runTo((m) => m.player === 0 && m.type === M.SELECT_IDLECMD, passAll);
const choose = (re) => {
  const ch = duel.choices(duel.pending),
    k = ch.findIndex((c) => re.test(c.label));
  assert(k >= 0, `no choice ${re} in ${ch.map((c) => c.label)}`);
  duel.respond(ch[k].response);
};
const places = () =>
  duel
    .choices(duel.pending)
    .map((c) => c.response.places[0])
    .filter((p) => p.player === 0 && p.location === L.SZONE)
    .map((p) => p.sequence)
    .sort();

// a2968e6b: Embodiment of Apophis (a Trap Monster) is Set in the centre S/T zone and activated; it leaves the zone but holds it.
{
  const body =
    add("Embodiment of Apophis", 0, "SZONE", "FACEDOWN", 2) +
    add("Mystical Space Typhoon", 0, "SZONE", "FACEDOWN", 1) +
    add("Mystical Space Typhoon", 0, "SZONE", "FACEDOWN", 3) +
    add("Dark Hole", 0, "HAND", "FACEDOWN");
  // Destroy every monster at the first End Phase, to see the zone come back.
  const lua =
    "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE+PHASE_END) e:SetCountLimit(1) e:SetOperation(function() Duel.Destroy(Duel.GetFieldGroup(0,LOCATION_MZONE,0),REASON_EFFECT) end) Duel.RegisterEffect(e,0) end\n";
  start(body, lua);
  idle();
  choose(/^Activate · Embodiment of Apophis$/);
  const set = runTo(
    (m) => m.player === 0 && m.type === M.SELECT_IDLECMD,
    (m) =>
      m.type === M.SELECT_CHAIN
        ? { type: 8, index: m.forced ? 0 : null }
        : duel.auto(m),
  );
  ok(
    set &&
      names(0, L.MZONE).join() === "Embodiment of Apophis" &&
      !names(0, L.SZONE).includes("Embodiment of Apophis"),
    "Apophis is a monster now and left the S/T zone",
  );
  ok(
    duel.trapMonsterZones[0].size === 1 &&
      [...duel.trapMonsterZones[0].values()][0] === 2,
    "the duel remembers the centre S/T zone Apophis holds",
  );
  choose(/^Set · Dark Hole$/);
  ok(duel.pending.type === M.SELECT_PLACE, "a place is asked for the Set");
  ok(
    places().join() === "0,4",
    "the centre zone held by Apophis is not offered (the free places are 0 and 4), got " +
      places(),
  );
  const auto = duel.auto();
  ok(
    auto.places[0].sequence !== 2,
    "automatic placement skips the held zone, not the centre",
  );
  duel.respond(auto);
  ok(
    names(0, L.SZONE).filter((n) => n === "Dark Hole").length === 1,
    "Dark Hole is Set",
  );
  // The zone comes back once Apophis is gone.
  runTo(
    (m) => m.player === 0 && m.type === M.SELECT_IDLECMD && duel.turn >= 3,
    passAll,
    600,
  );
  ok(!names(0, L.MZONE).length, "Apophis was destroyed at the End Phase");
  ok(
    duel.trapMonsterZones[0].size === 0,
    "the held zone is forgotten with the monster",
  );
  ok(
    duel.snapshot().players[0].locked === 0,
    "and no zone is crossed out any more",
  );
}
// 09948721 + 2647fbb2: Shield Bash (the shadow relic: Defense Position monsters attack, Attack Position monsters cannot). The greyed
// Attack told a Defense Position monster "Monsters in Defense Position can't attack", which is the opposite, and gave the Attack
// Position monsters no reason. Messenger of Peace (1500+ ATK cannot declare an attack) was what stopped 2647fbb2.
{
  const text = meta.artifacts.cursed_shield_bash[2],
    relicName = (k) => meta.artifacts[k]?.[0] || k,
    relicText = (k) => meta.artifacts[k]?.[2] || "";
  const run = {
    artifacts: ["cursed_shield_bash"],
    cursed_artifacts: ["cursed_shield_bash"],
  };
  const battle = (body) => {
    start(body, passive(run));
    return runTo(
      (m) => m.player === 0 && m.type === M.SELECT_BATTLECMD,
      (m) =>
        m.player === 0 && m.type === M.SELECT_IDLECMD
          ? { type: 1, action: duel.turn >= 3 && m.to_bp ? 6 : 7, index: null }
          : passAll(m),
      600,
    );
  };
  const info = (m, seq, extra = {}) => ({
    loc: L.MZONE,
    seq,
    position: duel.query(0, L.MZONE)[seq]?.position,
    pending: m,
    opponentMonsters: 1,
    modifiers: { activeRelics: [["cursed_shield_bash"]] },
    relicName,
    relicText,
    M,
    L,
    ...extra,
  });
  ok(
    /Attack Position monsters you control cannot attack/.test(text),
    "the relic text read here is Shield Bash",
  );
  // No Messenger: the Defense Position monster attacks, the Attack Position one cannot and says why.
  let m = battle(
    add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Battle Ox", 0, "MZONE", "FACEUP_DEFENSE", 2) +
      add("Kuriboh", 1, "MZONE", "FACEUP_ATTACK", 1),
  );
  ok(
    m && m.attacks?.length === 1 && m.attacks[0].sequence === 2,
    "only the Defense Position Battle Ox can attack under Shield Bash",
  );
  ok(
    attackBlock(info(m, 1)) ===
      ATTACK_REASONS.attackPosition.replace("{0}", "Shield Bash"),
    "the Attack Position monster is told Shield Bash stops it",
  );
  ok(
    attackBlock(info(m, 2)) === "",
    "the Defense Position monster that can attack gets no greyed Attack",
  );
  // Messenger of Peace face-up: nothing can attack; a Defense Position monster is no longer told that Defense Position is why.
  m = battle(
    add("Battle Ox", 0, "MZONE", "FACEUP_DEFENSE", 2) +
      add("Kuriboh", 1, "MZONE", "FACEUP_ATTACK", 1) +
      add("Messenger of Peace", 1, "SZONE", "FACEUP", 1),
  );
  ok(m && !m.attacks?.length, "Messenger of Peace: no attack is offered");
  const why = attackBlock(info(m, 2, { blockers: ["Messenger of Peace"] }));
  ok(
    why !== ATTACK_REASONS.defense &&
      why.startsWith(ATTACK_REASONS.generic) &&
      why.includes("Messenger of Peace"),
    "the Defense Position monster is told a card may stop it, Messenger of Peace named: " +
      why,
  );
  ok(
    attackBlock(info(m, 2)) === ATTACK_REASONS.generic,
    "with no blocker named it is the generic reason, not the Defense Position one",
  );
  ok(
    attackBlock({ ...info(m, 2), modifiers: { activeRelics: [[]] } }) ===
      ATTACK_REASONS.defense,
    "without the relic a Defense Position monster still gets the Defense Position reason",
  );
  const mobile = fs.readFileSync(root + "android/web/mobile.js", "utf8");
  ok(
    /blockers:\[\.\.\.new Set\(\(snapshot\.players\[1\]\?\.spells/.test(mobile),
    "mobile.js lists the opponent's face-up cards that stop attacks",
  );
}

// cd6f0968: Mausoleum of the Emperor on the opponent's field. Either player may use it (the core lists it with the card's controller,
// 1); legalCardActions() answered [] for every card of the opponent's, so the card menu never offered it.
{
  start(
    add("Mausoleum of the Emperor", 1, "SZONE", "FACEUP", 5) +
      add("Blue-Eyes White Dragon", 0, "HAND", "FACEDOWN") +
      add("Kuriboh", 0, "HAND", "FACEDOWN"),
  );
  const m = idle();
  const entry = m.activates?.find(
    (a) => duel.name(a.code) === "Mausoleum of the Emperor",
  );
  ok(
    entry && entry.controller === 1,
    "the core lists Mausoleum of the Emperor on the opponent's field as an activation of mine (controller 1)",
  );
  const source = fs.readFileSync(
      new URL("./web/mobile.js", import.meta.url),
      "utf8",
    ),
    i = source.indexOf("function legalCardActions(");
  const end = /\r?\n\}\r?\n/.exec(source.slice(i)),
    fn = source.slice(i, i + end.index + end[0].length);
  const context = vm.createContext({
    M,
    R,
    I,
    B,
    L,
    engine: duel,
    reactionChoices: () => [],
    riteSummons: () => [],
  });
  vm.runInContext(
    fn + ";globalThis.legalCardActions=legalCardActions;",
    context,
  );
  const there = context.legalCardActions(1, L.SZONE, 5, entry.code);
  ok(
    there.length === 1 && there[0].response.action === I.SELECT_ACTIVATE,
    "the opponent's Mausoleum is offered in its card menu",
  );
  ok(
    context.legalCardActions(0, L.SZONE, 5, entry.code).length === 0,
    "my own field spell zone (same place) does not borrow it",
  );
  ok(
    context.legalCardActions(1, L.MZONE, 1, entry.code).length === 0 &&
      context.legalCardActions(1, L.SZONE, 4, entry.code).length === 0,
    "other opponent cards still offer nothing",
  );
  duel.respond(there[0].response);
  let p = duel.pending;
  ok(
    p && p.player === 0,
    "activating it asks me, the turn player, for the effect: " + p?.type,
  );
}

// 5b1a699a (cpu-watch): the CPU chained Graceful Dice to an 1800 ATK attack on its 1000 DEF Battle Warrior, where even a 6 (+600)
// cannot save it. It still uses the die when 600 can change the battle (1200 ATK against that 1000 DEF).
{
  const chained = (attacker) => {
    start(
      add("Battle Warrior", 1, "MZONE", "FACEUP_DEFENSE", 2) +
        add("Graceful Dice", 1, "SZONE", "FACEDOWN", 1) +
        add(attacker, 0, "MZONE", "FACEUP_ATTACK", 2),
    );
    let dice = 0;
    const seen = duel.onMessage.bind(duel);
    duel.onMessage = (m) => {
      if (
        m.type === M.CHAINING &&
        duel.name(m.code) === "Graceful Dice" &&
        duel.turn === 3
      )
        dice++;
      return seen(m);
    };
    try {
      for (
        let i = 0;
        i < 200 && duel.pending && !duel.finished && duel.turn < 4;
        i++
      ) {
        const m = duel.pending;
        if (m.player === 0) {
          duel.respond(
            m.type === M.SELECT_IDLECMD
              ? {
                  type: 1,
                  action: duel.turn >= 3 && m.to_bp ? 6 : 7,
                  index: null,
                }
              : m.type === M.SELECT_CHAIN
                ? { type: 8, index: null }
                : m.type === M.SELECT_BATTLECMD
                  ? m.attacks?.length
                    ? { type: 0, action: 1, index: 0 }
                    : { type: 0, action: 3, index: null }
                  : duel.auto(m),
          );
          continue;
        }
        duel.respond(duel.auto(m));
      }
    } finally {
      duel.onMessage = seen;
    }
    return dice;
  };
  ok(
    chained("La Jinn the Mystical Genie of the Lamp") === 0,
    "5b1a699a: no Graceful Dice for an 1800 attack on 1000 DEF",
  );
  ok(
    chained("Hitotsu-Me Giant") === 1,
    "5b1a699a: Graceful Dice is still used when 600 can save the Battle Warrior (1200 ATK on 1000 DEF)",
  );
}

// 9ce65e50 (cpu-watch, turn 20, step 297): Yami Yugi chained Call of the Haunted to his own Torrential Tribute; it revived Dark Magician
// Girl for Torrential Tribute to destroy next. Replayed from the flag when its folder is present.
{
  const folder = "D:/Codex Exports/Replays/flags-20261215/replays/",
    file =
      fs.existsSync(folder) &&
      fs.readdirSync(folder).find((f) => f.startsWith("9ce65e50"));
  if (file) {
    const rec = parse(gunzipSync(fs.readFileSync(folder + file)).toString());
    duel.start(...rec.start);
    for (let i = 0; i < 297; i++) {
      const m = duel.pending,
        r = rec.responses[i];
      if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
        continue;
      if (m.type === M.SELECT_CHAIN && r.type !== 8) {
        duel.respond({ type: 8, index: null });
        i--;
        continue;
      }
      duel.respond(r);
    }
    const m = duel.pending,
      ctx = smartContext(duel, m.player, L, m),
      haunted = m.selects.find(
        (c) => duel.name(c.code) === "Call of the Haunted",
      );
    ok(
      m.type === M.SELECT_CHAIN &&
        haunted &&
        duel.activeChain.some(
          (l) =>
            duel.name(l.code) === "Torrential Tribute" && l.player === m.player,
        ),
      "9ce65e50: Call of the Haunted is offered on top of the CPU's own Torrential Tribute",
    );
    ok(
      ctx.activation(haunted, true) === -1,
      "9ce65e50: the CPU does not revive a monster into its own Torrential Tribute",
    );
    // Turn 18: Magic Cylinder negated Zaborg's attack; step 245 is the next window, where the CPU then activated Waboku for nothing.
    duel.start(...rec.start);
    for (let i = 0; i < 245; i++) {
      const m = duel.pending,
        r = rec.responses[i];
      if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
        continue;
      if (m.type === M.SELECT_CHAIN && r.type !== 8) {
        duel.respond({ type: 8, index: null });
        i--;
        continue;
      }
      duel.respond(r);
    }
    const w = duel.pending,
      wctx = smartContext(duel, w.player, L, w),
      waboku = w.selects.find((c) => duel.name(c.code) === "Waboku");
    ok(
      w.type === M.SELECT_CHAIN && waboku && duel.turn === 18,
      "9ce65e50: Waboku is offered after Magic Cylinder resolved",
    );
    ok(
      !duel.attackCard,
      "9ce65e50: the negated attack is no longer in progress",
    );
    ok(
      wctx.activation(waboku, true) === -1,
      "9ce65e50: the CPU does not Waboku an attack that was already negated",
    );
  } else console.log("9ce65e50: flag folder not present, skipped");
}

console.log(`flags Dec 15b rulesB: ${checks} checks passed`);
