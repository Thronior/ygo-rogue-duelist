// Review Dec 24 (relics): relic bugs from the flags and Discord after v0.2.67.
//  1. Revenge of the Mokey Mokey (flags 663e9650, cc97e850, f80fa839; Discord Narlin, KidCas): the revived monster's ATK
//     flipped between 3000 and its own ATK at every phase change or card played. Its "original ATK becomes 3000" and
//     "effects are negated" effects were owned by the monster itself, and the core switches off a card's own effects while
//     that card is negated (effect.cpp is_available), so each check turned the negation, and with it the 3000, off and on.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  MobileDuel,
  M,
  R,
  I,
  B,
  L,
} from "../../android/web/src/engine/duel.js";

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
const MOKEY = id("Mokey Mokey");
const BEWD = id("Blue-Eyes White Dragon");
const KURIBOH = id("Kuriboh");

const script = (keys) =>
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    [
      "-B",
      "-c",
      "import sys;sys.path.insert(0,'game');import game_path;game_path.install();import passives\n" +
        `sys.stdout.write(passives.script({'curses':[],'challenge_level':0,'character':0,'artifacts':${JSON.stringify(keys)}},telemetry=False))`,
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
const fill = (code) => Array.from({ length: 40 }, () => code);
const onField = (code, p = 0) =>
  `Duel.MoveToField(Duel.CreateToken(${p},${code}),${p},${p},LOCATION_MZONE,POS_FACEUP_ATTACK,true)`;

describe("Revenge of the Mokey Mokey keeps the revived monster at 3000 ATK", () => {
  it("the ATK stays 3000 at every prompt after the revival, through the next turns", () => {
    const setup = [onField(MOKEY), onField(BEWD, 1)].join(" ");
    const hook = `local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetOperation(function(e) e:Reset() ${setup} end) Duel.RegisterEffect(s,0)`;
    duel.start(
      fill(KURIBOH),
      fill(KURIBOH),
      8000,
      8000,
      5,
      5,
      [],
      [],
      hook + "\n" + script(["revenge_of_the_mokey_mokey"]),
    );
    const seen = [];
    let died = false,
      set = false;
    for (
      let i = 0;
      i < 4000 && duel.pending && !duel.finished && duel.turn <= 4;
      i++
    ) {
      const m = duel.pending;
      const mokey = duel.query(0, L.MZONE).filter((c) => c && c.code === MOKEY);
      died ||= duel.query(0, L.GRAVE).some((c) => c && c.code === MOKEY);
      if (died) seen.push(...mokey.map((c) => c.attack));
      if (
        m.type === M.SELECT_IDLECMD &&
        m.player === 0 &&
        died &&
        !set &&
        m.monster_sets?.length
      ) {
        // A card played after the revival (flag 663e9650: Setting a card dropped the 3000).
        set = true;
        duel.respond({
          type: R.SELECT_IDLECMD,
          action: I.SELECT_MONSTER_SET,
          index: 0,
        });
      } else if (m.type === M.SELECT_IDLECMD)
        // Turn 2: the opponent's Blue-Eyes destroys Mokey Mokey in battle; afterwards nobody attacks.
        duel.respond({
          type: R.SELECT_IDLECMD,
          action:
            m.player === 1 && duel.turn === 2 && m.to_bp
              ? I.TO_BP
              : m.to_ep
                ? I.TO_EP
                : I.TO_BP,
          index: null,
        });
      else if (m.type === M.SELECT_BATTLECMD)
        duel.respond(
          m.attacks.length && m.player === 1 && duel.turn === 2
            ? { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 }
            : {
                type: R.SELECT_BATTLECMD,
                action: m.to_m2 ? B.TO_M2 : B.TO_EP,
                index: null,
              },
        );
      else duel.respond(duel.auto());
    }
    expect(duel.errors.filter((x) => String(x).trim())).toEqual([]);
    expect(set).toBe(true);
    expect(seen.length).toBeGreaterThan(5);
    expect(new Set(seen)).toEqual(new Set([3000]));
  });
});
