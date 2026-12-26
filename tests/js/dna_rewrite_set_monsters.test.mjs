// DNA Rewrite ("All your monsters become that Type") also counts for Set monsters (lasthorizon2, Discord Nov 30: with
// Rock chosen, Restless Stone does not let you change their battle position; Captain Chem, Dec 21: "DNA rewrite doesnt
// affect face down monsters"). The real duel engine, with the Lua passives.py writes for the run.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { MobileDuel, M, R, I } from "../../android/web/src/engine/duel.js";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const json = (p) =>
  JSON.parse(
    fs.readFileSync(path.join(ROOT, p), "utf8").replace(/^\uFEFF/, ""),
  );
const meta = json("android/web/public/content.json");
const id = (name) => meta.cards.find((c) => c.name === name).id;
const KURIBOH = id("Kuriboh"); // a Fiend
const STONE_SOLDIER = id("Giant Soldier of Stone"); // a Rock
const RESTLESS_STONE = { artifacts: ["restless_stone"] };
const WITH_DNA_REWRITE = {
  artifacts: ["restless_stone", "dna_rewrite"],
  monster_type: "Rock",
};

const luaOf = (run) =>
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    [
      "-B",
      "-c",
      "import sys,json;sys.path.insert(0,'game');import game_path;game_path.install();import passives\n" +
        "run={'curses':[],'challenge_level':0,'character':0,**json.loads(sys.argv[1])}\n" +
        "sys.stdout.reconfigure(encoding='utf-8');print(passives.script(run,telemetry=False))",
      JSON.stringify(run),
    ],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 },
  );
const duel = await new MobileDuel([
  ...meta.cards,
  ...(meta.tokenCards || []),
]).init([
  json("android/web/public/engine-data.json"),
  json("android/web/public/scripts.json"),
]);

// Plays `monster` from the hand in the first Main Phase; returns whether its battle position can be changed right away.
function canTurn(run, monster, faceUp) {
  const deck = Array(40).fill(monster);
  duel.start(deck, deck, 8000, 8000, 5, 7, [], [], luaOf(run), 0);
  let played = false;
  for (let step = 0; step < 60 && duel.pending; step++) {
    const message = duel.pending;
    if (message.type !== M.SELECT_IDLECMD) {
      duel.respond(duel.auto());
      continue;
    }
    if (played) return message.pos_changes.some((c) => c.code === monster);
    played = true;
    const list = faceUp ? message.summons : message.monster_sets;
    duel.respond({
      type: R.SELECT_IDLECMD,
      action: faceUp ? I.SELECT_SUMMON : I.SELECT_MONSTER_SET,
      index: list.findIndex((c) => c.code === monster),
    });
  }
  throw Error("no Main Phase after playing the monster");
}

it("without DNA Rewrite only a real Rock can turn", () => {
  expect(canTurn(RESTLESS_STONE, STONE_SOLDIER, false)).toBe(true);
  expect(canTurn(RESTLESS_STONE, KURIBOH, false)).toBe(false);
});
it("a Summoned monster made a Rock by DNA Rewrite can turn", () => {
  expect(canTurn(WITH_DNA_REWRITE, KURIBOH, true)).toBe(true);
});
it("a Set monster made a Rock by DNA Rewrite can turn too", () => {
  expect(canTurn(WITH_DNA_REWRITE, KURIBOH, false)).toBe(true);
});
