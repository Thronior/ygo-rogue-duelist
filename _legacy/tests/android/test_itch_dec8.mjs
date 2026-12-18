// itch 2026-12-07 (Squirrel_cassadea): with Mai's WIND relic a Set Royal Magical Library showed LIGHT in the inspector
// while its Face-up stats already counted the WIND bonus. The inspector now takes the Attribute from the same projection
// (smart_policy projectedAttributes) for your own Set monsters.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, L } = await import("./web/duel.js");
const { smartContext } = await import("./web/smart_policy.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json"),
  id = (n) => meta.cards.find((c) => c.name === n).id;
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const relic = (a) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      "import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives;print(passives.multiplayer_script(json.loads(sys.argv[1]),0))",
      JSON.stringify({ curses: [], artifacts: a, challenge_level: 0 }),
    ],
    { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } },
  ).trim();
const W = id("Waboku"),
  LIB = id("Royal Magical Library");
let checks = 0;
async function setLibrary(artifacts) {
  const setup = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW) e:SetOperation(function(e) e:Reset() Duel.MoveToField(Duel.CreateToken(0,${LIB}),0,0,LOCATION_MZONE,POS_FACEDOWN_DEFENSE,true) end) Duel.RegisterEffect(e,0) end`;
  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  let s = e.start(
    Array(40).fill(W),
    Array(40).fill(W),
    8000,
    8000,
    5,
    7,
    [],
    [],
    (artifacts.length ? relic(artifacts) + "\n" : "") + setup,
  );
  for (let i = 0; i < 50 && !s.finished; i++) {
    const m = e.pending;
    if (!m || (m.player === 0 && m.type === M.SELECT_IDLECMD)) break;
    s = e.respond(e.auto());
  }
  e.aiModifiers = { activeRelics: [artifacts, []] };
  const card = e.query(0, L.MZONE).find((c) => c && c.code === LIB);
  assert(card && !(card.position & 5), "Library is Set");
  const out = smartContext(e, 0, L).projectedAttributes(card);
  e.destroy();
  return out;
}
const wind = await setLibrary(["attribute_wind"]);
assert.deepEqual(wind, ["WIND"], `WIND relic: ${wind}`);
checks++;
const plain = await setLibrary([]);
assert.deepEqual(plain, ["LIGHT"], `no relic: ${plain}`);
checks++;
console.log(
  `PASS Set monsters project the Attribute a relic gives them face-up (${checks} checks)`,
);
