// Prompts credited to the wrong source (user, 2026-12-14: "effects are sometimes credited to the wrong source").
// 1. A relic's name stayed on the prompts after its own: a "No" to the relic, then a card's choice with only selection
//    hints between, read "Relic effect <relic>" (duel.js trackPromptRelic).
// 2. A plain "the relic acted" hint named the next Yes/No or option question too, which a card asks.
// 3. A card named as the source (prompt-sources.js forced-source hint) did not end the relic's name.
// 4. Effects a relic gives a card (Living Monolith's face-down change, Perfect Adaptation's copy) showed as the card's own
//    effect with the card's text; and a relic that only mentions the card ("Kazejin" in Gate Calling) was named as the
//    giver of another relic's effect. passives.py now marks each description a relic registers (--[[grant:key]]).
// 5. Without the card scripts (a Tag partner's screen) another card's string was "From <that card>": nothing is claimed.
// 6. An activation cancelled before it chained (or a Yes that starts no chain) stayed engine.effect until the phase ended,
//    so a later option question outside a chain showed that card's text (duel.js clears it in an open game state).
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { effectChoices, relicGrants } from "./web/effect-chooser.js";
import { FORCED_SOURCE_HINT } from "./web/prompt-sources.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  scripts = json("android/web/scripts.json");
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const byName = (n) => {
  const c = meta.cards.find((c) => c.name === n);
  assert.ok(c, n);
  return c;
};
const passives = (artifacts) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives;print(passives.script(${JSON.stringify({ curses: [], artifacts, challenge_level: 0 })}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  );
let checks = 0;
const ok = (v, msg) => {
  assert.ok(v, msg);
  checks++;
};
const eq = (a, b, msg) => {
  assert.deepEqual(a, b, msg);
  checks++;
};

// 1-3: the relic label, message by message.
const e = new MobileDuel([...meta.cards, ...meta.tokenCards]);
const keys = Object.keys(meta.artifactInfo);
e.aiModifiers = { relicFeedback: keys };
const k = keys.indexOf("dark_lotus");
ok(k >= 0, "Dark Lotus is a relic");
const hint = (v) => ({ type: M.HINT, hint_type: 2, player: 0, hint: v }),
  select = (v) => ({ type: M.HINT, hint_type: 3, player: 0, hint: v });
const tags = (...msgs) => {
  e.promptRelic = null;
  for (const m of msgs) e.trackPromptRelic(m);
  return msgs.filter((m) => m.type !== M.HINT).map((m) => m.relic || null);
};
const ask = 1850000000 + k,
  name = 1860000000 + k,
  plain = 1800000000 + k;
eq(
  tags(hint(ask), { type: M.SELECT_YESNO, player: 0 }, select(501), {
    type: M.SELECT_CARD,
    player: 0,
  }),
  ["dark_lotus", null],
  "a card choice after the relic Yes/No is not the relic's",
);
eq(
  tags(
    hint(name),
    { type: M.SELECT_YESNO, player: 0 },
    { type: M.SELECT_OPTION, player: 0 },
  ),
  ["dark_lotus", null],
  "nor a card's option question",
);
eq(
  tags(
    hint(name),
    { type: M.SELECT_CARD, player: 0 },
    { type: M.SELECT_PLACE, player: 0 },
    { type: M.SELECT_POSITION, player: 0 },
  ),
  ["dark_lotus", "dark_lotus", "dark_lotus"],
  "the summon the relic picked keeps its name for its zone and position",
);
eq(
  tags(
    hint(name),
    { type: M.SELECT_UNSELECT_CARD, player: 0 },
    { type: M.SELECT_UNSELECT_CARD, player: 0 },
    { type: M.SELECT_YESNO, player: 0 },
  ),
  ["dark_lotus", "dark_lotus", null],
  "a pick-and-unpick choice keeps it round after round, nothing after",
);
eq(
  tags(hint(ask), { type: M.SELECT_YESNO, player: 0 }, hint(name), {
    type: M.SELECT_CARD,
    player: 0,
  }),
  ["dark_lotus", "dark_lotus"],
  "each relic prompt has its own hint and keeps its name",
);
eq(
  tags(hint(plain), { type: M.SELECT_YESNO, player: 0 }),
  [null],
  'a plain "the relic acted" hint does not name a Yes/No',
);
eq(
  tags(hint(plain), { type: M.SELECT_OPTION, player: 0 }),
  [null],
  "nor an option question",
);
eq(
  tags(
    hint(plain),
    { type: M.SELECT_PLACE, player: 0 },
    { type: M.SELECT_POSITION, player: 0 },
  ),
  ["dark_lotus", "dark_lotus"],
  "it still names the zone and position of what it summons",
);
eq(
  tags(
    hint(name),
    hint(FORCED_SOURCE_HINT + byName("The Unfriendly Amazon").id),
    { type: M.SELECT_CARD, player: 0 },
  ),
  [null],
  "a card named as the source ends the relic's name",
);
eq(
  tags(hint(name), { type: M.SELECT_CARD, player: 1 }),
  [null],
  "the other player's prompt is never yours",
);

// 4: relic grants. The Lua passives.py writes for the relics, and the chooser context mobile.js builds.
const lua = passives([
    "living_monolith",
    "perfect_adaptation",
    "gate_calling",
    "mimicry",
  ]),
  grants = relicGrants(lua);
eq(
  grants["1153"],
  ["living_monolith"],
  "Living Monolith marks its face-down change (1153)",
);
eq(
  grants["1110"],
  ["perfect_adaptation", "mimicry"],
  "Perfect Adaptation and Mimicry both mark 1110, in the order owned",
);
ok(
  !Object.values(grants).flat().includes("gate_calling"),
  "Gate Calling gives no card an effect",
);
const relic = (key) => ({
  key,
  name: meta.artifacts[key][0],
  text: meta.artifacts[key][2],
});
const ctx = (code, { owned, granted = true, script = true } = {}) => ({
  code,
  relics: owned.map(relic),
  granted: granted
    ? (d) =>
        (grants[String(d)] || []).filter((k) => owned.includes(k)).map(relic)
    : undefined,
  name: (c) => meta.cards.find((x) => x.id === c)?.name || "",
  text: (c) => meta.cards.find((x) => x.id === c)?.desc || "",
  spellTrap: () => false,
  describe: (d) => ({ 1153: "Set", 1110: "Copy a monster" })[String(d)] || "",
  isSystem: (k) => Number(k) < 2000,
  hasCard: (c) => meta.cards.some((x) => x.id === c),
  script: script ? (c) => scripts[`c${c}.lua`] || "" : () => null,
});
// A monster with an effect of its own plus Living Monolith's: two activations, the second is the relic's.
const own = byName("Kazejin"),
  monolith = effectChoices(
    [
      { description: String((BigInt(own.id) << 20n) | 0n) },
      { description: "1153" },
    ],
    ctx(own.id, { owned: ["living_monolith"] }),
  );
eq(
  monolith[1].source,
  "Living Monolith",
  "Living Monolith's effect names Living Monolith, not the monster",
);
ok(
  /^Twice per turn, during your Main Phase: You can change this card to face-down Defense Position/.test(
    monolith[1].text,
  ),
  "with Living Monolith's own sentence, not its whole text: " +
    monolith[1].text,
);
eq(monolith[0].source, "", "the monster's own effect names no relic");
// Kazejin made a Reptile by Perfect Adaptation: Gate Calling quotes "Kazejin" but did not give the copy effect.
const copy = effectChoices(
  [{ description: "1110" }],
  ctx(own.id, { owned: ["gate_calling", "perfect_adaptation"] }),
);
eq(
  copy[0].source,
  "Perfect Adaptation",
  "the copy effect is Perfect Adaptation's, not Gate Calling's (which only names the card)",
);
// Two relics giving the same description: one each, in the order owned.
eq(
  effectChoices(
    [{ description: "1110" }, { description: "1110" }],
    ctx(own.id, { owned: ["perfect_adaptation", "mimicry"] }),
  ).map((x) => x.source),
  ["Perfect Adaptation", "Mimicry"],
  "two relics with one string: each named once",
);
// Unknown grants (an older engine): no guess from a relic that mentions the card.
const unknown = effectChoices(
  [{ description: "1110" }],
  ctx(own.id, { owned: ["gate_calling"], granted: false }),
);
eq(
  [unknown[0].source, unknown[0].text],
  ["", ""],
  "without a grant list a system-string effect names no source and no text",
);

// 5: no scripts loaded: another card's string is not claimed as that card's.
const other = byName("Suijin"),
  foreign = String((BigInt(other.id) << 20n) | 1n);
eq(
  effectChoices(
    [{ description: foreign }],
    ctx(own.id, { owned: [], script: true }),
  )[0].source,
  "Suijin",
  "with scripts: another card's string, never named in this script, is that card's",
);
eq(
  effectChoices(
    [{ description: foreign }],
    ctx(own.id, { owned: [], script: false }),
  )[0].source,
  "",
  "without scripts: no source claimed",
);

// 6: the stale effect, in a real duel: back at an open prompt with nothing chaining it is cleared; a chain keeps it.
await e.init([json("android/web/engine-data.json"), scripts]);
const ox = Array(40).fill(byName("Battle Ox").id);
e.start(ox, ox, 8000, 8000, 5, 3, [], [], "");
for (
  let i = 0;
  i < 50 &&
  e.pending &&
  !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
  i++
)
  e.respond(e.auto());
const idle = e.pending;
ok(idle?.type === M.SELECT_IDLECMD, "the duel reaches your Main Phase");
e.effect = { code: own.id, player: 0 };
e.onMessage(idle);
eq(
  e.effect,
  null,
  "back in the Main Phase with no chain, the last activation is not the effect any more",
);
e.activeChain = [{ code: other.id, link: 1, player: 1 }];
e.effect = { code: other.id, player: 1 };
e.onMessage(idle);
eq(e.effect?.code, other.id, "while a chain is open it stays");
e.activeChain = [];
console.log(
  `PASS prompt sources Dec 14: ${checks} checks (relic label ends after its prompt, plain hints, forced source, relic grants, no scripts, stale effect)`,
);
