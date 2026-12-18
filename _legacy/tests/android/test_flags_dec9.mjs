// flag Dec 9 / Discord Dec 9: rules items of the Dec 9 review (export flags-20261209b and the Discord export of 12-09).
// a34c94ee44  Book of Moon could not flip Blue-Eyed Silver Zombie: the player's relic Normal Barrier ("Normal Monsters you
//             control are unaffected by your opponent's Spell Cards"). Not a bug; checked here with and without it.
// 877dda709f  Shinato's Ark refused a stolen monster: the "No Specials Allowed" curse was active and a Ritual Summon is a
//             Special Summon. Not a bug; the curse's lock is checked here.
// c26c782639  "Can't attack and can find no effect for why": the player's Anime Rule #2 ("cannot attack directly") with an
//             empty enemy field. A greyed Attack now explains it (activation-reasons.js attackBlock, mobile.js).
// 6ec9fe4d4c  shadow-forced-source.lua "attempt to index a nil value (local 'e')": the core can run an operation with no
//             effect; prompt-sources.js now names nothing then.
// TimeLord    Magician Staff / Immortal Dark Magic: "Dark Magician" monsters of any Type (Dark Magician Knight, a Warrior)
//             get the first bonus too.
// Voidmaster94 (itch) Final Hour: the "Final Countdown" comes from your Deck; nothing when the Deck has none.
// Septarium   Fortune's Favorite (Ryou Bakura loadout 2): the starting relic fits the pack's main archetype (Mako: no
//             Toon World for 2 Toon cards).
// Dare Destroyer  Pyramid of Lightning in Draft: the second player's start-of-Duel prompt was refused by the hub and came
//             back forever; the answer now waits for the hub's turn hand-over and the vote is sent again after a refusal.
// CrimsonLupin67  Transplant relics in Draft: each works for both seats (all three Attributes); the fused relic is not
//             offered in Draft (user, 2026-11-15). Not a bug.
// FWCrash     Magic Jammer negates only the Spell it is chained to (the next Spell resolves). Can't reproduce.
// Sigma       Name Changer "Toon" keeps working after loops and with many relics (Relic Seal turns relics off for a Duel).
import { has, squash } from "../tools/source-text.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { attackBlock, ATTACK_REASONS } from "./web/activation-reasons.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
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
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    if (typeof n === "number") return n;
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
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
// A Lua value read back through player 1's LP. It ends the prompt, so it is always a test's last step.
const probe = (expr) => {
  duel.core.loadScript(duel.h, "probe.lua", `Duel.SetLP(1,${expr})`);
  try {
    duel.advance();
  } catch {}
  return duel.lp[1];
};
const atk = (p, seq) => duel.query(p, L.MZONE)[seq]?.attack;

// TimeLord: Magician Staff (mage) and Immortal Dark Magic on Dark Magician Knight (Warrior), Dark Magician, Battle Ox.
for (const [relic, first, second] of [
  ["mage", 300, 300],
  ["immortal_dark_magic", 600, 0],
]) {
  start(
    add("Dark Magician Knight", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Dark Magician", 0, "MZONE", "FACEUP_ATTACK", 1) +
      add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK", 2),
    passive({ artifacts: [relic] }),
  );
  idle();
  ok(
    atk(0, 0) === 2500 + first + second,
    `${relic}: Dark Magician Knight (a Warrior) gets ${first + second} ATK, got ${atk(0, 0)}`,
  );
  ok(
    atk(0, 1) === 2500 + first + second,
    `${relic}: Dark Magician gets ${first + second} ATK`,
  );
  ok(atk(0, 2) === 1700, `${relic}: Battle Ox gains nothing`);
}
const texts = JSON.parse(
  py(
    "import content;print(json.dumps({k:content.ARTIFACTS[k][2] for k in ('mage','final_hour','immortal_dark_magic')}))",
  ),
);
ok(
  texts.mage.startsWith(
    'Spellcaster and "Dark Magician" monsters you control gain 300 ATK.',
  ),
  'Magician Staff text names "Dark Magician" monsters',
);
ok(
  texts.immortal_dark_magic.startsWith(
    'Spellcaster and "Dark Magician" monsters you control gain 600 ATK.',
  ),
  "Immortal Dark Magic text too",
);

// Voidmaster94: Final Hour adds the Deck's "Final Countdown", not a new one; nothing when the Deck has none.
ok(
  /from your Deck to your hand\.$/.test(texts.final_hour),
  "Final Hour text: from your Deck",
);
start(
  add("Final Countdown", 0, "DECK", "FACEDOWN"),
  passive({ artifacts: ["final_hour"] }),
);
idle();
ok(
  names(0, L.HAND).filter((n) => n === "Final Countdown").length === 1,
  "the Deck copy is added to the hand",
);
ok(
  !names(0, L.DECK).includes("Final Countdown"),
  "and leaves the Deck (it is not a new card)",
);
start("", passive({ artifacts: ["final_hour"] }));
idle();
ok(
  !names(0, L.HAND).includes("Final Countdown"),
  "no Final Countdown in the Deck: nothing is added",
);

// a34c94ee44: Normal Barrier keeps Book of Moon from flipping a Normal Monster; without it Book of Moon works.
for (const relics of [[], ["normal_barrier"]]) {
  start(
    add("Book of Moon", 1, "HAND", "FACEDOWN") +
      add("Blue-Eyed Silver Zombie", 0, "MZONE", "FACEUP_ATTACK", 1),
    relics.length ? passive({ artifacts: relics }) : "",
  );
  let m = runTo((m) => m.player === 1 && m.type === M.SELECT_IDLECMD, passAll);
  duel.respond({
    type: 1,
    action: 5,
    index: m.activates.findIndex((c) => duel.name(c.code) === "Book of Moon"),
  });
  runTo(
    (m) => m.player === 1 && m.type === M.SELECT_IDLECMD,
    (m) =>
      m.type === M.SELECT_CHAIN ? { type: 8, index: null } : duel.auto(m),
  );
  const faceUp = !!(duel.query(0, L.MZONE)[1]?.position & 0x5);
  ok(
    faceUp === !!relics.length,
    relics.length
      ? "Normal Barrier: the Zombie stays face-up"
      : "no relic: Book of Moon flips it face-down",
  );
}

// 877dda709f: "No Specials Allowed" stops every Special Summon, Ritual Summons included (Shinato's Ark).
start("", passive({ curses: ["no_specials"] }));
idle();
ok(
  probe("Duel.IsPlayerCanSpecialSummon(0) and 1111 or 2222") === 2222,
  "no_specials: you cannot Special Summon (a Ritual Summon is one)",
);

// 6ec9fe4d4c: an operation run with no effect (e=nil) no longer errors in prompt-sources.js.
start("");
idle();
ok(
  probe(
    "pcall((function() local e=Effect.GlobalEffect() e:SetOperation(function() return 7 end) return e:GetOperation() end)(),nil,0) and 1111 or 2222",
  ) === 1111,
  "the wrapped operation accepts e=nil",
);

// c26c782639: Anime Rule #2 with an empty enemy field. The engine lists no attack; the greyed Attack names the relic.
const animeText = py(
  "import content;print(content.ARTIFACTS['cursed_anime_rule_2'][2])",
).trim();
const battle = (body, run) => {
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
const info = (m, seq, opponentMonsters) => ({
  loc: L.MZONE,
  seq,
  position: duel.query(0, L.MZONE)[seq]?.position,
  pending: m,
  opponentMonsters,
  modifiers: { activeRelics: [["cursed_anime_rule_2"]] },
  relicName: (k) => (k === "cursed_anime_rule_2" ? "Anime Rule #2" : k),
  relicText: (k) => (k === "cursed_anime_rule_2" ? animeText : ""),
  M,
  L,
});
const anime = {
  artifacts: ["cursed_anime_rule_2"],
  cursed_artifacts: ["cursed_anime_rule_2"],
};
let m = battle(
  add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK", 1) +
    add("Kuriboh", 0, "MZONE", "FACEUP_DEFENSE", 2),
  anime,
);
ok(m && !m.attacks?.length, "Anime Rule #2: no direct attack is offered");
ok(
  attackBlock(info(m, 1, 0)) ===
    ATTACK_REASONS.noDirect.replace("{0}", "Anime Rule #2"),
  "the greyed Attack names Anime Rule #2",
);
ok(
  attackBlock(info(m, 2, 0)) === ATTACK_REASONS.defense,
  "a Defense Position monster gets the Defense Position reason",
);
m = battle(
  add("Battle Ox", 0, "MZONE", "FACEUP_ATTACK", 1) +
    add("Kuriboh", 1, "MZONE", "FACEUP_ATTACK", 1),
  anime,
);
ok(
  m?.attacks?.length && attackBlock(info(m, 1, 1)) === "",
  "with an enemy monster Battle Ox can attack, so no greyed Attack",
);
ok(
  attackBlock({
    ...info(m, 1, 1),
    pending: { player: 0, type: M.SELECT_IDLECMD },
  }) === "",
  "outside your Battle Phase nothing is shown",
);
const mobile = fs.readFileSync(root + "android/web/mobile.js", "utf8");
ok(
  mobile.includes("pop.prepend(greyedActivate(pop,attackWhy,el,'Attack'))"),
  "mobile.js shows the greyed Attack in the card menu",
);

// FWCrash: Magic Jammer negates the Spell it is chained to; the next Spell that turn resolves.
start(
  add("Dian Keto the Cure Master", 0, "HAND", "FACEUP") +
    add("Dian Keto the Cure Master", 0, "HAND", "FACEUP") +
    add("Magic Jammer", 1, "SZONE", "FACEDOWN", 0) +
    add("Kuriboh", 1, "HAND", "FACEUP") +
    add("Kuriboh", 1, "HAND", "FACEUP"),
);
let jammed = 0;
for (let acts = 0; acts < 2;) {
  const p = duel.pending;
  if (p.player === 0 && p.type === M.SELECT_IDLECMD) {
    acts++;
    duel.respond({
      type: 1,
      action: 5,
      index: p.activates.findIndex(
        (a) => duel.name(a.code) === "Dian Keto the Cure Master",
      ),
    });
    continue;
  }
  if (
    p.player === 1 &&
    p.type === M.SELECT_CHAIN &&
    !jammed &&
    p.selects?.length
  ) {
    jammed = 1;
    duel.respond({ type: 8, index: 0 });
    continue;
  }
  duel.respond(passAll(p));
}
idle();
ok(
  jammed && duel.lp[0] === 9000,
  `Magic Jammer negated only the first Dian Keto (LP ${duel.lp[0]})`,
);

// Sigma: Name Changer "Toon" (0x62) on every Deck monster, after loops too.
start(
  "",
  passive({ artifacts: ["name_changer"], name_changes: [0x62], loop: 3 }),
);
idle();
ok(
  probe(
    "1+Duel.GetMatchingGroupCount(function(c) return c:IsSetCard(0x62) end,0,LOCATION_DECK,0,nil)",
  ) ===
    1 + names(0, L.DECK).length,
  'every Deck monster is a "Toon" card at loop 3',
);

// CrimsonLupin67: three Transplant relics in Draft give your monsters all three Attributes, for either seat.
for (const side of [0, 1]) {
  const relics = [[], []];
  relics[side] = ["attribute_fire", "attribute_dark", "attribute_water"];
  const lua = py(
    "import draft_relics as d;print(d.duel_setup(dict(relics=json.loads(sys.argv[1]),characters=[0,0],decks=[dict(main=[]),dict(main=[])],seed=1))['passives'])",
    JSON.stringify(relics),
  );
  start(
    add("Battle Ox", side, "MZONE", "FACEUP_ATTACK", 1) +
      add("Battle Ox", 1 - side, "MZONE", "FACEUP_ATTACK", 1),
    lua,
  );
  idle();
  ok(
    duel.query(side, L.MZONE)[1]?.attribute === (0x20 | 0x4 | 0x2),
    `Draft seat ${side}: DARK, FIRE and WATER`,
  );
  ok(
    duel.query(1 - side, L.MZONE)[1]?.attribute === 0x1,
    `Draft seat ${side}: the other seat's Battle Ox stays EARTH`,
  );
}

// Septarium: Fortune's Favorite starts with a relic of the pack's main archetype.
const main = JSON.parse(
  py(
    "import campaign as g,campaign_expansion as ce,content\nprint(json.dumps({p['id']:[ce.pack_main_relics(p['id']),ce.pack_archetype_relics(p['id'])] for p in content.PACKS if p['id'].startswith('DRAFT-')}))",
  ),
);
ok(
  JSON.stringify(main["DRAFT-MAKO-TSUNAMI"][0]) === '["ocean_relic"]',
  "Mako Tsunami: the Ocean relic, never Toon World for 2 Toon cards",
);
ok(
  !main["DRAFT-RAFAEL"][0].includes("toon_world") &&
    main["DRAFT-RAFAEL"][0].includes("guardian_arsenal"),
  "Rafael: Guardians",
);
ok(
  Object.values(main).every(
    ([best, all]) =>
      best.every((k) => all.includes(k)) && best.length > 0 === all.length > 0,
  ),
  "always a subset, never empty when the pack has one",
);
const ce = fs.readFileSync(root + "game/campaign_expansion.py", "utf8");
ok(
  has(ce, "pack_ids=[one]*4;pack_relics=pack_main_relics(one)"),
  "new_run draws from pack_main_relics",
);

// Dare Destroyer: Draft start-of-Duel prompts for the second player (Pyramid of Lightning).
const collector = fs.readFileSync(root + "android/web/collector-ui.js", "utf8");
ok(
  collector.includes("if(m.t==='reject'){this.clockSent=null;"),
  "a refused answer votes the actor again",
);
ok(
  /hub\.actor!==this\.seat\)\{this\.clockSent=null;this\.shown=-1;await this\.updateDuel\(r\);throw Error\(HUB_HANDOVER_WAIT\);\}/.test(
    collector,
  ),
  "an answer waits while the hub names the other player and every answer is confirmed",
);

console.log(`PASS flags Dec 9 (rules): ${checks} checks`);
