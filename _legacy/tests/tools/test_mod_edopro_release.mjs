// EDOPro cards in a mod on the released game (Discord, Dec 11: a mod's Elemental HERO cards added from EDOPro had no
// working effect, "it ALWAYS reads 'this card's effect activation requirement has not been met'", and "Any 'Elemental
// HERO'" effects found none of them). The APK and web builds keep only the scripts and duel data of cards the game's
// own duels reach (tools/package_assets.py); the rest now go in edopro-cards/, which mod-loader.js reads for the cards
// active mods add (mod-merge.js officialCardExtras). Checks, on files packed the way the builds pack them:
//   1. the packed scripts lack E - Emergency Call's (the bug) and edopro-cards/ has it;
//   2. officialCardExtras finds it, and the cards its script names;
//   3. a card from a YGOPRODeck-style list (words, no engine numbers) gets the official archetypes (mod-merge.js
//      patchEngineData), so "Elemental HERO" searches find it;
//   4. in a duel, E - Emergency Call can be activated with only those HERO cards in the Deck, and adds one to the hand.
//   runtime/ai/node.exe tools/tests/test_mod_edopro_release.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  patchContent,
  patchEngineData,
  patchScripts,
  officialCardExtras,
} from "../../android/web/mod-merge.js";
import { MobileDuel } from "../../android/web/duel.js";
import { M, L } from "../../android/web/engine.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const rows = new Map(
  readJson(path.join(ROOT, "mod-maker/data/edopro-cards.json")).map((r) => [
    r[0],
    r,
  ]),
);
const CALL = 213326,
  STRATOS = 40044918,
  SPARKMAN = 20721928,
  CLAYMAN = 84327329;
for (const id of [CALL, STRATOS, SPARKMAN, CLAYMAN])
  assert.ok(rows.has(id), `${id} is an EDOPro card the game lacks`);

// ---- Pack the duel files as the APK and web builds do ----------------------------------------------------------------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-edopro-release-"));
execFileSync(
  path.join(ROOT, "python/python.exe"),
  [
    "-B",
    "-c",
    `
import json,sys
from pathlib import Path
sys.path.insert(0,${JSON.stringify(path.join(ROOT, "tools"))})
import package_assets as pa
web=Path(${JSON.stringify(WEB)});out=Path(sys.argv[1])
scripts,data,keep=pa.pruned_engine_files(web)
(out/'scripts.json').write_text(json.dumps(scripts,ensure_ascii=False),encoding='utf8')
(out/'engine-data.json').write_text(json.dumps(data),encoding='utf8')
for name,raw in pa.extra_engine_files(web,keep).items():
 p=out/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(raw)
`,
    dir,
  ],
  { stdio: "inherit", maxBuffer: 1 << 26 },
);
try {
  const packedScripts = readJson(path.join(dir, "scripts.json")),
    packedData = readJson(path.join(dir, "engine-data.json"));
  const index = readJson(path.join(dir, "edopro-cards/index.json"));
  assert.ok(
    !(`c${CALL}.lua` in packedScripts),
    "the packed game has no script for E - Emergency Call (the reported bug)",
  );
  assert.ok(
    index.ids.includes(CALL) && index.buckets > 0,
    "edopro-cards/index.json lists it",
  );
  const fullScripts = readJson(path.join(WEB, "scripts.json"));
  const inBuckets = new Set();
  for (let b = 0; b < index.buckets; b++)
    for (const k of Object.keys(
      readJson(path.join(dir, `edopro-cards/${b}.json`)).s,
    ))
      inBuckets.add(k);
  assert.equal(
    Object.keys(packedScripts).length + inBuckets.size,
    Object.keys(fullScripts).length,
    "every script is packed or in edopro-cards/",
  );
  assert.ok(
    fs.readdirSync(path.join(dir, "edopro-cards")).length === index.buckets + 1,
    "index.json and one file per bucket",
  );

  // ---- The mod: Maker-style EDOPro cards, and one HERO from a YGOPRODeck list ------------------------------------------
  const RACE = { 0x1: "Warrior" },
    ATT = { 0x1: "EARTH", 0x8: "WIND", 0x10: "LIGHT", 0x4: "FIRE" };
  const maker = (id) => {
    const r = rows.get(id),
      t = r[3],
      mon = !(t & 6);
    return {
      id,
      name: r[1],
      type:
        t & 2
          ? "Spell Card"
          : t & 4
            ? "Trap Card"
            : t & 0x20
              ? "Effect Monster"
              : "Normal Monster",
      race: mon ? RACE[r[4]] || "Warrior" : "Normal",
      attribute: mon ? ATT[r[5]] || "LIGHT" : "",
      level: r[6] & 0xff,
      atk: r[7],
      defense: r[8],
      desc: r[2],
      data: { type: t, race: String(r[4]), attribute: r[5], setcodes: r[9] },
    };
  };
  const spark = rows.get(SPARKMAN);
  const ygoprodeck = {
    id: SPARKMAN,
    name: spark[1],
    type: "Normal Monster",
    race: "Warrior",
    attribute: "LIGHT",
    level: 4,
    atk: 1600,
    defense: 1400,
    desc: spark[2],
  };
  const enc = new TextEncoder();
  const mod = {
    id: "heroes",
    manifest: { id: "heroes", name: "Heroes" },
    trusted: false,
    files: new Map([
      [
        "mod.json",
        enc.encode(
          JSON.stringify({
            format: 1,
            id: "heroes",
            name: "Heroes",
            version: "1.0.0",
          }),
        ),
      ],
      [
        "cards/cards.json",
        enc.encode(
          JSON.stringify({
            add: [maker(CALL), maker(STRATOS), maker(CLAYMAN), ygoprodeck],
          }),
        ),
      ],
    ]),
  };

  // ---- What mod-loader.js does: the official extras, then the mod's own patches -----------------------------------------
  let fetched = 0;
  const extras = await officialCardExtras(
    [CALL, STRATOS, CLAYMAN, SPARKMAN],
    async () => index,
    async (b) => {
      fetched++;
      return readJson(path.join(dir, `edopro-cards/${b}.json`));
    },
  );
  for (const id of [CALL, STRATOS])
    assert.ok(
      extras.scripts[`c${id}.lua`]?.includes("s.initial_effect"),
      `official script of ${id}`,
    );
  assert.ok(
    (extras.data[SPARKMAN] || packedData[SPARKMAN])?.setcodes?.length,
    "official duel data of the YGOPRODeck card (packed or extra)",
  );
  assert.ok(fetched <= 8, `only the buckets needed are read (${fetched})`);
  const fill = (target, from) => {
    for (const [k, v] of Object.entries(from))
      if (!(k in target)) target[k] = v;
    return target;
  };
  const data = patchEngineData(fill(packedData, extras.data), [mod]),
    scripts = patchScripts(fill(packedScripts, extras.scripts), [mod]);
  assert.deepEqual(
    data[SPARKMAN].setcodes,
    spark[9],
    'the YGOPRODeck card has the official "Elemental HERO" setcode',
  );
  assert.equal(data[SPARKMAN].attack, 1600, "its own numbers stay");
  assert.deepEqual(
    data[STRATOS].setcodes,
    rows.get(STRATOS)[9],
    "a Maker card keeps its data",
  );
  const none = await officialCardExtras(
    [CALL],
    async () => null,
    async () => {
      throw Error("no bucket without an index");
    },
  );
  assert.deepEqual(
    none,
    { scripts: {}, data: {} },
    "a full local copy of the game has no index and needs nothing",
  );

  // ---- A duel: E - Emergency Call with only the YGOPRODeck HERO in the Deck ---------------------------------------------
  const problems = [];
  const content = patchContent(
    readJson(path.join(WEB, "content.json")),
    [mod],
    problems,
    new Set(),
  );
  assert.deepEqual(problems, []);
  const engine = await new MobileDuel([
    ...content.cards,
    ...(content.tokenCards || []),
  ]).init([data, scripts]);
  const main = Array.from({ length: 40 }, (_, i) => (i % 2 ? CALL : SPARKMAN));
  engine.start(main, main, 8000, 8000, 5, 11, [], [], "");
  const handCodes = () => engine.query(0, L.HAND).map((c) => c.code);
  let activated = false,
    before = 0;
  for (let i = 0; i < 200 && engine.pending && !activated; i++) {
    const m = engine.pending;
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      const at = m.activates?.findIndex((c) => c.code === CALL);
      assert.ok(
        at >= 0,
        `E - Emergency Call can be activated (activates: ${JSON.stringify(m.activates?.map((c) => c.code))}; errors: ${engine.errors.join(" | ")})`,
      );
      before = handCodes().filter((c) => c === SPARKMAN).length;
      const choice =
        engine
          .choices(m)
          .find((c) => c.code === CALL && /activ/i.test(c.label)) ||
        engine.choices(m).find((c) => c.code === CALL);
      engine.respond(choice.response);
      activated = true;
      break;
    }
    engine.respond(engine.auto(m));
  }
  assert.ok(activated, "reached a Main Phase with E - Emergency Call in hand");
  for (
    let i = 0;
    i < 40 &&
    engine.pending &&
    !(engine.pending.player === 0 && engine.pending.type === M.SELECT_IDLECMD);
    i++
  )
    engine.respond(engine.auto(engine.pending));
  assert.deepEqual(engine.errors, [], "no script errors");
  assert.equal(
    handCodes().filter((c) => c === SPARKMAN).length,
    before + 1,
    'it added an "Elemental HERO" monster from the Deck to the hand',
  );
  console.log(
    `PASS EDOPro cards on the released game: ${Object.keys(packedScripts).length} packed scripts + ${inBuckets.size} in ${index.buckets} edopro-cards/ files; a mod reads ${fetched}; E - Emergency Call finds the YGOPRODeck HERO`,
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
