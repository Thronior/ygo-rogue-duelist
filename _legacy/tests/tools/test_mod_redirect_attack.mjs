// Relic block "redirect_attack" (Dennis on Discord, Dec 11: a relic that moves an opponent's attack to another monster
// you control, if you want): mod_relic_blocks.py, in real duels set up like the Mod Maker's "Test in a duel".
// The opponent's Gemini Elf (1900) attacks our Kuriboh (300); with the relic we move the attack to Blue-Eyes (3000).
//   runtime/ai/node.exe tools/tests/test_mod_redirect_attack.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, I, L } from "../../android/web/engine.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const content = readJson(path.join(WEB, "content.json")),
  cards = [...content.cards, ...(content.tokenCards || [])];
const resources = [
  readJson(path.join(WEB, "engine-data.json")),
  readJson(path.join(WEB, "scripts.json")),
];
const BEWD = 89631139,
  KURIBOH = 40640057,
  ELF = 69140098;
const REDIRECT = {
  when: { k: "attack_declared", side: "opponent" },
  do: [{ k: "redirect_attack", monster: "any" }],
};
const py = (effects) =>
  JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      [
        "-B",
        "-c",
        'import json,sys;sys.path.insert(0,".");sys.path.insert(0,"game");import mod_relic_blocks as m;e=json.loads(sys.argv[1]);m.check(e);print(json.dumps(dict(lua=m.lua(e),text=m.text(e))))',
        JSON.stringify(effects),
      ],
      { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    )
      .trim()
      .split("\n")
      .pop(),
  );

const relic = py([REDIRECT]);
assert.equal(
  relic.text,
  "When your opponent's monster declares an attack: you can change the attack target to another monster you control.",
);
assert.throws(
  () => py([{ ...REDIRECT, when: { k: "attack_declared", side: "you" } }]),
  /change the attack target/,
  "only on the opponent's attacks",
);

// We end turn 3; on turn 4 the opponent attacks. `pick` answers our choice of a new target (a card code, or none).
async function duel(effects, pick) {
  const s = testDuelSetup(
    { you: { monsters: [KURIBOH, BEWD] }, opponent: { monsters: [ELF] } },
    cards,
    5,
  );
  const e = await new MobileDuel(cards).init(resources);
  let state = e.start(
    s.you.deck.main,
    s.opponent.deck.main,
    8000,
    8000,
    0,
    5,
    s.you.deck.extra,
    s.opponent.deck.extra,
    s.lua + "\n" + (effects ? py(effects).lua : ""),
    0,
  );
  e.replayRecord = null;
  const out = { asked: false };
  for (let i = 0; i < 600 && !state.finished; i++) {
    const p = e.pending;
    let move = e.auto();
    if (
      e.query(1, L.GRAVE).some((c) => c?.code === ELF) ||
      e.query(0, L.GRAVE).some((c) => c?.code === KURIBOH)
    )
      break;
    if (p?.type === M.SELECT_IDLECMD && p.player === 0) {
      if (out.turn5) break;
      move = { type: R.SELECT_IDLECMD, action: I.TO_EP };
    }
    if (p?.type === M.SELECT_BATTLECMD && p.player === 0) break;
    if (
      p?.type === M.SELECT_CARD &&
      p.player === 0 &&
      p.selects?.some((c) => c.code === BEWD)
    ) {
      out.asked = true;
      const at = p.selects.findIndex((c) => c.code === pick);
      move = { type: R.SELECT_CARD, indicies: at >= 0 ? [at] : [] };
    }
    state = e.respond(move);
  }
  out.elfDead = e.query(1, L.GRAVE).some((c) => c?.code === ELF);
  out.kuribohDead = e.query(0, L.GRAVE).some((c) => c?.code === KURIBOH);
  out.errors = e.errors.map(String).filter((x) => !/^\d+$/.test(x));
  e.destroy();
  return out;
}

const none = await duel(null, BEWD);
assert.equal(none.asked, false, "no relic, no choice");
assert.ok(
  none.kuribohDead && !none.elfDead,
  "without the relic the Elf destroys Kuriboh",
);
const moved = await duel([REDIRECT], BEWD);
assert.deepEqual(moved.errors, []);
assert.ok(moved.asked, "the relic asks for a new target");
assert.ok(
  moved.elfDead && !moved.kuribohDead,
  "the attack goes to Blue-Eyes: the Elf is destroyed, Kuriboh stays",
);
const kept = await duel([REDIRECT], null);
assert.ok(
  kept.asked && kept.kuribohDead && !kept.elfDead,
  "choosing no monster keeps the attack on Kuriboh",
);
// "negate the attack" (user, Dec 12: more basic blocks): at the attack declaration, or when our monster is targeted.
for (const when of [
  { k: "attack_declared", side: "opponent" },
  { k: "attack_targeted", side: "you" },
]) {
  const r = await duel([{ when, do: [{ k: "negate_attack" }] }], null);
  assert.deepEqual(r.errors, []);
  assert.ok(!r.kuribohDead && !r.elfDead, `${when.k}: the attack was negated`);
}
assert.throws(
  () => py([{ when: { k: "standby" }, do: [{ k: "negate_attack" }] }]),
  /negate the attack/,
);
console.log(
  "PASS redirect_attack: the opponent's attack moves to the monster we pick, or stays; negate_attack stops it",
);
