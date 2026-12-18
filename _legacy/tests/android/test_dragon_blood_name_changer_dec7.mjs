// Dragon Blood Fusion + Name Changer (user, 2026-12-07, flag 544fe98ddb): a monster renamed "Blue-Eyes" or "Red-Eyes"
// counts, so a face-up Y-Dragon Head can be banished for XY-Dragon Cannon, which lists it. Real cards only without it.
import fs from "node:fs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M } from "./web/duel.js";
const read = (name) =>
  JSON.parse(
    fs.readFileSync(
      new URL("./web/" + name + ".json", import.meta.url),
      "utf8",
    ),
  );
const meta = read("content"),
  data = read("engine-data"),
  scripts = read("scripts");
const id = (name) => meta.cards.find((c) => c.name === name).id;
const script = (run) => {
  const r = spawnSync(
    fileURLToPath(new URL("../python/python.exe", import.meta.url)),
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'game');import passives;print(passives.script(${JSON.stringify(run)},telemetry=False))`,
    ],
    { cwd: fileURLToPath(new URL("../", import.meta.url)), encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const YHEAD = id("Y-Dragon Head"),
  XY = id("XY-Dragon Cannon"),
  BEUD = id("Blue-Eyes Ultimate Dragon"),
  FILL = id("Vorse Raider");
const add = (code, player, loc, pos, seq = 0) =>
  `Debug.AddCard(${code},${player},${player},${loc},${seq},${pos})\n`;
const setup =
  "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n" +
  add(YHEAD, 0, "LOCATION_MZONE", "POS_FACEUP_ATTACK") +
  add(XY, 0, "LOCATION_EXTRA", "POS_FACEDOWN") +
  add(BEUD, 0, "LOCATION_EXTRA", "POS_FACEDOWN") +
  [FILL, FILL].map((c) => add(c, 0, "LOCATION_DECK", "POS_FACEDOWN")).join("") +
  add(FILL, 1, "LOCATION_DECK", "POS_FACEDOWN") +
  "Debug.ReloadFieldEnd()";
async function fusionOffered(run, want = XY) {
  const engine = await new MobileDuel(meta.cards).init([data, scripts]);
  try {
    engine.start(
      [],
      [],
      8000,
      8000,
      0,
      271828,
      [],
      [],
      setup + "\n" + script(run),
      0,
    );
    engine.core.startDuel(engine.h);
    let state = engine.advance();
    for (
      let i = 0;
      i < 100 &&
      !(state.pending?.type === M.SELECT_IDLECMD && state.pending.player === 0);
      i++
    )
      state = engine.respond(engine.auto());
    return (state.pending.special_summons || []).some((c) => c.code === want);
  } finally {
    engine.destroy();
  }
}
const base = { character: 0, curses: [] };
assert.equal(
  await fusionOffered({ ...base, artifacts: ["dragon_blood_fusion"] }),
  false,
  'Y-Dragon Head is not a "Blue-Eyes" monster by itself',
);
assert.equal(
  await fusionOffered({
    ...base,
    artifacts: ["dragon_blood_fusion", "name_changer"],
    name_changes: [0xdd],
  }),
  true,
  'renamed "Blue-Eyes", it can be banished for XY-Dragon Cannon',
);
assert.equal(
  await fusionOffered({
    ...base,
    artifacts: ["dragon_blood_fusion", "name_changer"],
    name_changes: [0x3b],
  }),
  true,
  'renamed "Red-Eyes" too',
);
// The material must still be the right one (user, 2026-12-07): a renamed Y-Dragon Head is not Blue-Eyes White Dragon.
assert.equal(
  await fusionOffered(
    {
      ...base,
      artifacts: ["dragon_blood_fusion", "name_changer"],
      name_changes: [0xdd],
    },
    BEUD,
  ),
  false,
  "it never summons a Fusion that does not list Y-Dragon Head",
);
console.log(
  'PASS Dragon Blood Fusion counts Name Changer\'s "Blue-Eyes"/"Red-Eyes" monsters',
);
