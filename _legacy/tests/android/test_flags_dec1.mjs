// Behaviour flags of 2026-12-01 (builds 0.2.50 and 0.2.51). Engine duels always run; the flagged replays are checked too
// when the review folder is on this machine. Other agents add their own blocks to this file: keep each block self-contained.
// f4a2dcf018: Genetic Override's Attribute prompt: the player never found the ✓ (the short Attribute grid leaves it over the
//             board) and was stuck. Tapping the chosen icon of a one-pick Type/Attribute prompt again now confirms it.
// a0d7af0fd6: Balloon Lizard's counters (and every other non-Spell counter) were never drawn on the card.
// ad3082d1c7: Scorching Strikes turns battle damage into effect damage; the Effect Reverser curse (and Reversed Remedy)
//             turned that into LP gain, so direct attacks healed the CPU to 92,374 LP. The user's 2026-11-27 call: exempt it.
// 15c9053b5d: "Gadgets don't search": the player's deck had no Yellow Gadget for Red Gadget, and Red Gadget (Green Gadget's
//             target) was in the GY. A Gadget with its target in the Deck still offers the search.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
const ui = fs
  .readFileSync(root + "android/web/mobile.js", "utf8")
  .replace(/\r\n/g, "\n");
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
// Answers every prompt until fn(pending) says stop: the player passes, the CPU plays with today's policy.
const until = (stop, limit = 300) => {
  for (let i = 0; i < limit && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (stop(m)) return m;
    if (m.player === 0)
      duel.respond(
        m.type === M.SELECT_IDLECMD
          ? { type: 1, action: 7, index: null }
          : m.type === M.SELECT_CHAIN && !m.forced
            ? { type: 8, index: null }
            : m.type === M.SELECT_BATTLECMD
              ? { type: 0, action: 3, index: null }
              : duel.auto(),
      );
    else duel.respond(duel.auto(m));
  }
  return null;
};

// f4a2dcf018: the one-pick Type/Attribute prompt confirms on a second tap of the chosen icon, through the same code as the ✓.
{
  ok(
    /function confirmAnnounce\(\)\{const m=engine\.pending;if\(!\[M\.ANNOUNCE_RACE,M\.ANNOUNCE_ATTRIB\]\.includes\(m\?\.type\)\)return;/.test(
      ui,
    ),
    "confirmAnnounce answers only Type/Attribute prompts",
  );
  ok(
    /a==='announce-pick'\)\{const bit=\+el\.dataset\.announce,one=engine\.pending\?\.count===1;if\(one&&announcePicks\.size===1&&announcePicks\.has\(bit\)&&el\.getAttribute\('aria-pressed'\)==='true'\)return confirmAnnounce\(\);/.test(
      ui,
    ),
    "f4a2dcf018: tapping the chosen icon of a one-pick prompt again confirms it",
  );
  ok(
    /if\(a==='announce'\)return confirmAnnounce\(\);/.test(ui),
    "the ✓ uses the same confirm",
  );
  ok(
    /if\(announcePicks\.has\(bit\)\)\{if\(!one\)announcePicks\.delete\(bit\)\}/.test(
      ui,
    ),
    "a several-pick prompt still toggles its icons (nov29 f6f25f13 rule kept)",
  );
  // The prompt chain itself works: Genetic Override asks a Type, then an Attribute, then the duel goes on.
  begin(
    add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 2),
    runLua({ artifacts: ["genetic_override"] }),
  );
  ok(
    duel.pending?.type === M.ANNOUNCE_RACE &&
      duel.pending.relic === "genetic_override",
    "Genetic Override asks for a Type at the start",
  );
  duel.respond({ type: 16, races: [1n << 13n] });
  ok(
    duel.pending?.type === M.ANNOUNCE_ATTRIB &&
      duel.pending.relic === "genetic_override" &&
      duel.pending.count === 1,
    "then for one Attribute",
  );
  duel.respond({ type: 17, attributes: [0x20] });
  ok(
    duel.pending &&
      ![M.ANNOUNCE_RACE, M.ANNOUNCE_ATTRIB].includes(duel.pending.type) &&
      !duel.errors.length,
    "after the Attribute the duel goes on",
  );
  const folder = "D:/Codex Exports/Replays/flags-20261201/replays/";
  if (fs.existsSync(folder)) {
    const { gunzipSync } = await import("node:zlib"),
      { parse } = await import("./web/replays.js");
    const file = fs.readdirSync(folder).find((f) => f.startsWith("f4a2dcf018"));
    if (file) {
      const rec = parse(gunzipSync(fs.readFileSync(folder + file)).toString());
      duel.start(...rec.start);
      for (const r of rec.responses) duel.respond(r);
      ok(
        duel.pending?.type === M.ANNOUNCE_ATTRIB,
        "f4a2dcf018 replay: stuck on the Attribute prompt",
      );
      duel.respond({ type: 17, attributes: [0x20] });
      ok(
        duel.turn >= 2 && duel.pending?.type !== M.ANNOUNCE_ATTRIB,
        "f4a2dcf018 replay: the answer is accepted and the opponent's turn begins (coin toss: opponent starts)",
      );
    }
  }
}

// a0d7af0fd6: the card's counter badges, from mobile.js itself, and Balloon Lizard's counter from the engine.
{
  const source = ui.match(
    /function cardCountersMarkup\(c\)\{[\s\S]*?\n\}\n/,
  )?.[0];
  ok(source, "cardCountersMarkup found");
  const markup = new Function(source + "return cardCountersMarkup")();
  ok(
    /spell-counter[^>]*data-count="2"/.test(markup({ counters: { 1: 2 } })) &&
      !/other-counter/.test(markup({ counters: { 1: 2 } })),
    "Spell Counters keep their own badge",
  );
  const lizard = markup({ counters: { 41: 3 } });
  ok(
    /other-counter[^>]*data-count="3"/.test(lizard) &&
      /title="3 Counters"/.test(lizard) &&
      !/spell-counter/.test(lizard),
    "a0d7af0fd6: Balloon Lizard's 3 counters show (" + lizard + ")",
  );
  ok(
    markup({ counters: {} }) === "" &&
      /turn-counter/.test(markup({ turnCount: 2, counters: {} })),
    "no counters, no badge; turn counters unchanged",
  );
  const css = fs.readFileSync(root + "android/web/mobile.css", "utf8");
  ok(
    /\.other-counter\{left:auto;right:3px;[^}]*\}\.zone \.spell-counter~\.other-counter\{top:/.test(
      css,
    ),
    "the badge sits top-right, under the Spell Counter badge, off the ATK/DEF bar",
  );
  const ja = json("data/i18n/ui/ja.json"),
    de = json("data/i18n/ui/de.json");
  ok(ja["{0} Counters"] && de["{0} Counters"], "the hover text is translated");
  begin(add("Balloon Lizard", 0, "MZONE", "FACEUP_ATTACK", 2));
  // The player's own Standby Phase of turn 3 puts the first counter on it.
  until((m) => duel.turn >= 3 && m.player === 0 && m.type === M.SELECT_IDLECMD);
  const c = duel.query(0, L.MZONE)[2];
  ok(
    c && Number(c.counters?.[41]) >= 1,
    "Balloon Lizard holds its counter (type 0x29) in the engine query: " +
      JSON.stringify(c?.counters),
  );
  ok(/other-counter/.test(markup(c)), "and the duel draws it");
}

// ad3082d1c7: Scorching Strikes' damage is not turned into LP gain by the Effect Reverser curse or Reversed Remedy.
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
    ok(
      duel.turn === 3 && !duel.query(1, L.MZONE).some(Boolean),
      "the CPU has no monster on turn 3",
    );
    duel.respond({ type: 1, action: 6, index: null });
    const bp = until((m) => m.player === 0 && m.type === M.SELECT_BATTLECMD);
    ok(bp?.attacks?.length, "Summoned Skull can attack");
    const before = duel.lp[1];
    duel.respond({ type: 0, action: 1, index: 0 });
    until(
      (m) => (m.player === 0 && m.type === M.SELECT_BATTLECMD) || duel.turn > 3,
    );
    return before - duel.lp[1];
  };
  const plain = directAttack({ artifacts: ["cursed_scorching_strikes"] });
  ok(
    plain === 1250,
    "Scorching Strikes alone: 2500 becomes 1250 effect damage (" + plain + ")",
  );
  const reverser = directAttack({
    artifacts: ["cursed_scorching_strikes"],
    curses: ["effect_reverser"],
  });
  ok(
    reverser === 1250,
    "ad3082d1c7: with the Effect Reverser curse the CPU still takes 1250 instead of gaining it (" +
      reverser +
      ")",
  );
  const remedy = directAttack({
    artifacts: ["cursed_scorching_strikes", "cursed_reversed_remedy"],
  });
  ok(
    remedy === 1250,
    "with Reversed Remedy the CPU still takes 1250 (" + remedy + ")",
  );
  // Other effect damage is still reversed by the curse.
  const lua = runLua({
    artifacts: ["cursed_scorching_strikes"],
    curses: ["effect_reverser"],
  });
  ok(
    /Duel\.Damage\(1,d,REASON_EFFECT\|REASON_RRECOVER\)/.test(lua) &&
      /EFFECT_REVERSE_DAMAGE/.test(lua),
    "only the converted damage carries REASON_RRECOVER; the reversal stays",
  );
  const text = fs.readFileSync(root + "game/approved_relics.py", "utf8");
  ok(
    text.includes(
      "Halve that damage (rounded down). Effects that change damage into LP gain do not apply to that damage.",
    ),
    "Scorching Strikes' text says so",
  );
  for (const lang of ["de", "es", "fr", "it", "pt", "ja", "ko", "zh"])
    ok(
      json(`data/i18n/ui/${lang}.json`)[
        "Battle damage your opponent would take is inflicted as effect damage instead. Halve that damage (rounded down). Effects that change damage into LP gain do not apply to that damage."
      ],
      "Scorching Strikes text translated: " + lang,
    );
}

// 15c9053b5d: Red Gadget still searches Yellow Gadget when one is in the Deck.
{
  begin(
    add("Red Gadget", 0, "HAND", "FACEDOWN") +
      add("Yellow Gadget", 0, "DECK", "FACEDOWN"),
  );
  const idle = until((m) => m.player === 0 && m.type === M.SELECT_IDLECMD);
  const index = idle.summons.findIndex(
    (c) => duel.name(c.code) === "Red Gadget",
  );
  ok(index >= 0, "Red Gadget can be Normal Summoned");
  duel.respond({ type: 1, action: 0, index });
  if (duel.pending?.type === M.SELECT_PLACE) duel.respond(duel.auto());
  const offer = until(
    (m) =>
      m.player === 0 &&
      (m.type === M.SELECT_CHAIN || m.type === M.SELECT_EFFECTYN) &&
      (m.type === M.SELECT_EFFECTYN
        ? duel.name(m.code) === "Red Gadget"
        : m.selects.some((c) => duel.name(c.code) === "Red Gadget")),
    20,
  );
  ok(
    offer,
    "15c9053b5d: Red Gadget's search is offered when Yellow Gadget is in the Deck",
  );
}

console.log(`PASS flags dec1 (rules/UI): ${checks} checks`);
