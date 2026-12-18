// itch.io comments of 2026-12-07 (second batch): Name Changer's archetype list (Voidmaster94) and Cursed Restock's
// wording (crimsonvarkid). Real engine for Twin Eyes with Name Changer's new "Red-Eyes".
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

// Twin Eyes: with Name Changer on "Red-Eyes", a Kuriboh in the Deck is a "Red-Eyes" monster at the first Standby Phase.
{
  const duel = await new MobileDuel(allCards).init([data, scripts]);
  const play = (run, deck = ["Kuriboh"]) => {
    let s =
      "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
    for (const p of [0, 1])
      for (let i = 0; i < 10; i++)
        s += `Debug.AddCard(${id(p ? "Kuriboh" : deck[i % deck.length])},${p},${p},LOCATION_DECK,0,POS_FACEDOWN)\n`;
    duel.start(
      [],
      [],
      8000,
      8000,
      0,
      7,
      [],
      [],
      s + "Debug.ReloadFieldEnd()\n" + runLua(run),
      0,
    );
    duel.core.startDuel(duel.h);
    duel.advance();
    for (
      let i = 0;
      i < 60 &&
      duel.pending &&
      !(duel.pending.player === 0 && duel.pending.type === M.SELECT_IDLECMD);
      i++
    )
      duel.respond(duel.auto(duel.pending));
  };
  const summoned = (run) => {
    play(run);
    return duel
      .query(0, L.MZONE)
      .filter(Boolean)
      .map((c) => duel.name(c.code));
  };
  const hand = (run, deck) => {
    play(run, deck);
    return duel
      .query(0, L.HAND)
      .filter(Boolean)
      .map((c) => duel.name(c.code));
  };
  // An archetype relic ("LV monster") takes the Name Changer pick; a one-card relic ("Harpie Lady") never does.
  const plain = hand({ artifacts: [] }).length;
  ok(
    hand({ artifacts: ["level_one", "name_changer"], name_changes: [0x41] })
      .length ===
      plain + 1,
    'Level One adds a Kuriboh Name Changer made "LV"',
  );
  ok(
    hand({ artifacts: ["level_one"] }).length === plain,
    "without it, no LV monster to add",
  );
  ok(
    hand({ artifacts: ["harpies_call"] }, ["Harpie Lady", "Kuriboh"]).filter(
      (n) => n === "Harpie Lady",
    ).length > 0,
    'Harpie\'s Call adds a real "Harpie Lady"',
  );
  ok(
    hand({ artifacts: ["harpies_call", "name_changer"], name_changes: [0x64] })
      .length === plain,
    'but not a Kuriboh Name Changer made "Harpie"',
  );
  ok(
    summoned({
      artifacts: ["twin_eyes", "name_changer"],
      name_changes: [0x3b],
    }).includes("Kuriboh"),
    'Twin Eyes summons a monster Name Changer made "Red-Eyes"',
  );
  ok(
    summoned({
      artifacts: ["twin_eyes", "name_changer"],
      name_changes: [0xdd],
    }).includes("Kuriboh"),
    'and still one made "Blue-Eyes"',
  );
  ok(
    !summoned({ artifacts: ["twin_eyes"] }).length,
    "a plain Kuriboh is no Red-Eyes",
  );
  duel.destroy();
}

// Name Changer lists only archetypes with support.
{
  globalThis.document ??= { addEventListener() {} }; // relic-inspect.js listens on the document when it loads
  const { namePickResults, namePick } =
    await import("./web/choice-relics-ui.js");
  namePick.q = "";
  const html = namePickResults(meta);
  const shown = new Set(
    [...html.matchAll(/data-setcode="(\d+)"/g)].map((m) => +m[1]),
  );
  const want = new Set(
    meta.archetypes.filter((a) => a.name_changer).map((a) => a.setcode),
  );
  ok(
    shown.size === want.size && [...want].every((s) => shown.has(s)),
    "the picker shows exactly the flagged archetypes",
  );
  ok(
    shown.has(0x3b) && !shown.has(0x1a6) && !shown.has(0xe4),
    "Red-Eyes yes, Millennium and Celtic Guard no",
  );
}

// Cursed Restock: the shadow relic screen splits upside and drawback where the relic data says, and the text alone splits the same.
{
  const { cursedParts } = await import("./web/experience-ui.js");
  const text = meta.artifacts.cursed_cursed_restock[2],
    parts = meta.artifactInfo.cursed_cursed_restock.parts;
  const want = [
    "You get 2 free rerolls per shop.",
    "You can only buy 1 item from each shop stock: the first stock, and each new stock after a reroll.",
  ];
  ok(
    JSON.stringify(cursedParts("cursed_cursed_restock", text, parts)) ===
      JSON.stringify(want),
    "split from the relic data",
  );
  ok(
    JSON.stringify(cursedParts("cursed_cursed_restock", text)) ===
      JSON.stringify(want),
    "split from the text alone",
  );
}
console.log(`PASS itch dec7b: ${checks} checks`);
