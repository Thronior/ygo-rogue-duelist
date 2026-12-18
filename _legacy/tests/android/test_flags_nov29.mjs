// Behaviour flags of 2026-11-29 (review 1, build 0.2.47). Engine duels always run; the flagged replay is checked too when
// the review folder is on this machine.
// 5401ea29: a Faulty Printer misprint (Blue-Eyes Ultimate Dragon) registered its Type/Attribute after Genetic Override, so the
//           core's later CHANGE_RACE/CHANGE_ATTRIBUTE wiped "every Type and Attribute": the card had one of each.
// f6f25f13: Unstable DNA's opening Type prompt. A new duel kept the previous duel's phase (Battle Phase) until the first phase
//           message, and tapping the remembered (preselected) Type turned it off, so Confirm only said "Choose 1 options.".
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
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body) => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
const begin = (body, lua) => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
  return duel.query(0, L.MZONE)[0];
};

// 5401ea29: Blue-Eyes White Dragon misprinted to a Machine (its LIGHT kept), as campaign_expansion lists it.
{
  const BEWD = add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 0);
  const misprint = [
    {
      location: "MZONE",
      sequence: 0,
      atk: 3100,
      defense: 2500,
      race: 0x20,
      attribute: 0x10,
    },
  ];
  const plain = begin(
    BEWD,
    runLua({ artifacts: [], duel_modifications: misprint }),
  );
  ok(
    Number(plain.race) === 0x20 &&
      plain.attribute === 0x10 &&
      plain.attack === 3100,
    "a misprint alone keeps its own Type, Attribute and ATK",
  );
  const genetic = begin(
    BEWD,
    runLua({ artifacts: ["genetic_override"], duel_modifications: misprint }),
  );
  ok(
    Number(genetic.race) === 0x3ffffff,
    "5401ea29: Genetic Override gives the misprinted monster every Type (" +
      Number(genetic.race).toString(16) +
      ")",
  );
  ok(
    genetic.attribute === 0x7f,
    "5401ea29: Genetic Override gives the misprinted monster every Attribute (" +
      genetic.attribute.toString(16) +
      ")",
  );
  ok(
    genetic.attack >= 3100,
    "the misprinted ATK still applies under Genetic Override",
  );
  const mutation = begin(
    BEWD,
    runLua({ artifacts: ["attribute_mutation"], duel_modifications: misprint }),
  );
  ok(
    mutation.attribute === 0x7f,
    "Attribute Mutation adds every Attribute to a misprinted monster",
  );
  const surgery = begin(
    BEWD,
    runLua({ artifacts: ["attribute_dark"], duel_modifications: misprint }),
  );
  ok(
    surgery.attribute === 0x20,
    "a Surgery relic still replaces a misprinted Attribute (it comes after the misprint, as before)",
  );
  const mirror = runLua({
    artifacts: ["genetic_override"],
    duel_modifications: misprint,
    mirror_only: true,
  });
  ok(
    !/misprinted|EFFECT_SET_BASE_ATTACK|EFFECT_CHANGE_RACE\) r:SetValue\(32\)/.test(
      mirror,
    ),
    "Relic Mirror's copy leaves the player's misprints out",
  );
}

// f6f25f13: a new duel starts at phase 0 even after a duel that ended in the Battle Phase; Unstable DNA's opening prompt
// (opponent starts) comes before any phase message.
{
  begin(add("Blue-Eyes White Dragon", 0, "MZONE", "FACEUP_ATTACK", 0), "");
  duel.phase = 8;
  duel.player = 1;
  begin("", runLua({ artifacts: ["unstable_dna"], first_player: 1 }));
  ok(
    duel.pending?.type === M.ANNOUNCE_RACE && duel.pending.player === 0,
    "Unstable DNA asks for a Type at the start",
  );
  ok(
    duel.turn === 1 && duel.phase === 0 && duel.player === 0,
    "f6f25f13: the new duel does not keep the previous duel's phase (" +
      duel.phase +
      ")",
  );
  // A single-choice announce keeps its pick when the chosen icon is tapped again (it was a toggle, so the remembered
  // Unstable DNA pick could be turned off and Confirm refused).
  const ui = fs.readFileSync(root + "android/web/mobile.js", "utf8");
  ok(
    /a==='announce-pick'\)\{[^\n]*if\(announcePicks\.has\(bit\)\)\{if\(!one\)announcePicks\.delete\(bit\)\}/.test(
      ui,
    ),
    "a one-pick announce cannot be emptied by tapping the chosen icon",
  );
  const folder = "D:/Codex Exports/Replay exports/2026-11-29-review-1/replays/";
  if (fs.existsSync(folder)) {
    const { gunzipSync } = await import("node:zlib"),
      { parse } = await import("./web/replays.js");
    const rec = parse(
      gunzipSync(
        fs.readFileSync(
          folder + fs.readdirSync(folder).find((f) => f.startsWith("f6f25f13")),
        ),
      ).toString(),
    );
    duel.phase = 8;
    duel.start(...rec.start);
    ok(
      duel.pending?.type === M.ANNOUNCE_RACE && duel.phase === 0,
      "f6f25f13 replay: the Type prompt opens at phase 0",
    );
    duel.respond({ type: 16, races: [1n << 13n] });
    duel.respond({ type: 17, attributes: [0x20] });
    ok(
      duel.turn >= 2 && !duel.errors.length,
      "f6f25f13 replay: after the Type and Attribute the duel goes on to the opponent's turn",
    );
  }
}
console.log(`PASS flags nov29: ${checks} checks`);
