// The duel relic bar glows on a relic the player can activate right now (user, 2026-12-08, after a Portuguese player on
// Discord). Checks:
// 1. relic-usable.js on hand-made prompts: only the player's own prompt, only relic effects, never a passive relic, the
//    relic's own yes/no ask, Magic Mirror's copy, a hand summon the card's own procedure may explain;
// 2. its tables against the Python that registers the relic effects (descriptions, keys, card codes);
// 3. the real core with the Lua passives.py writes: Living Monolith (twice per turn), Black Chaos Rite and Dragon Lord's
//    Decree (summon procedures) glow exactly while the core offers them; a passive relic never glows;
// 4. mobile.js / mobile.css / the 8 UI languages: label, badge, pastel blue, one-time pulse, none in Performance Mode.
// node android/test_relic_usable_glow_dec8.mjs
import { has, squash } from "../tools/source-text.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, L } = await import("./web/duel.js");
const {
  usableRelics,
  usableRelicsCached,
  RELIC_EFFECT_DESCRIPTIONS,
  RELIC_SUMMONS,
} = await import("./web/relic-usable.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  text = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""),
  json = (p) => JSON.parse(text(p));
const meta = json("android/web/content.json"),
  byId = new Map([...meta.cards, ...meta.tokenCards].map((c) => [c.id, c]));
const id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert.ok(c, n);
    return c.id;
  },
  card = (code) => byId.get(Number(code));
const ctx = (owned, extra = {}) => ({ owned, card, M, L, ...extra });
const keys = (s) => [...s].sort();

// 1. Hand-made prompts.
const idle = (o = {}) => ({
  type: M.SELECT_IDLECMD,
  player: 0,
  summons: [],
  special_summons: [],
  monster_sets: [],
  spell_sets: [],
  activates: [],
  pos_changes: [],
  to_bp: true,
  to_ep: true,
  ...o,
});
const act = (code, description, controller = 0) => ({
  code,
  controller,
  location: L.MZONE,
  sequence: 0,
  description,
});
assert.deepEqual(
  keys(
    usableRelics(
      idle({ activates: [act(id("Giant Soldier of Stone"), 1153)] }),
      ctx(["living_monolith", "dragon_triumph"]),
    ),
  ),
  ["living_monolith"],
  "a relic effect in the idle list glows its relic",
);
assert.equal(
  usableRelics(
    idle({ activates: [act(id("Giant Soldier of Stone"), 1153)] }),
    ctx(["dragon_triumph"]),
  ).size,
  0,
  "a relic the player does not own never glows",
);
assert.equal(
  usableRelics(
    { ...idle({ activates: [act(1, 1153)] }), player: 1 },
    ctx(["living_monolith"]),
  ).size,
  0,
  "the opponent's prompt never glows the player's relics",
);
assert.equal(
  usableRelics(idle({ activates: [act(1, 1153, 1)] }), ctx(["living_monolith"]))
    .size,
  0,
  "an effect on the opponent's card is not the player's",
);
assert.equal(
  usableRelics(
    idle({ activates: [act(1, 1104)] }),
    ctx(["living_monolith", "dragon_lords_decree"]),
  ).size,
  0,
  "other descriptions are card effects",
);
assert.equal(
  usableRelics(null, ctx(["living_monolith"])).size,
  0,
  "no prompt, no glow",
);
assert.deepEqual(
  keys(
    usableRelics(
      { type: M.SELECT_CHAIN, player: 0, selects: [act(id("Kazejin"), 1117)] },
      ctx(["jin_trio"]),
    ),
  ),
  ["jin_trio"],
  "Jin Trio's Quick Effect in a chain prompt",
);
assert.deepEqual(
  keys(
    usableRelics(
      {
        type: M.SELECT_BATTLECMD,
        player: 0,
        chains: [act(id("Kazejin"), 1117)],
        attacks: [],
      },
      ctx(["ultimate_gate_combination"]),
    ),
  ),
  ["ultimate_gate_combination"],
  "and in the Battle Phase",
);
assert.deepEqual(
  keys(
    usableRelics(
      { type: M.SELECT_YESNO, player: 0, relic: "typhoon" },
      ctx(["typhoon"]),
    ),
  ),
  ["typhoon"],
  "a relic's own yes/no ask",
);
assert.equal(
  usableRelics(
    { type: M.SELECT_YESNO, player: 0, relic: "typhoon" },
    ctx(["mimicry"]),
  ).size,
  0,
);
assert.equal(
  usableRelics(
    { type: M.SELECT_CARD, player: 0, relic: "typhoon", selects: [] },
    ctx(["typhoon"]),
  ).size,
  0,
  "a relic's card pick while it resolves is not an activation",
);
assert.deepEqual(
  keys(
    usableRelics(
      idle({ activates: [act(1, 1110)] }),
      ctx(["magic_mirror"], { mirrorCopy: "mimicry" }),
    ),
  ),
  ["magic_mirror"],
  "Magic Mirror glows for the relic it copies",
);
const DMOC = id("Dark Magician of Chaos"),
  sum = (code, location) => ({ code, controller: 0, location, sequence: 0 });
assert.deepEqual(
  keys(
    usableRelics(
      idle({ special_summons: [sum(DMOC, L.DECK)] }),
      ctx(["black_chaos_rite"]),
    ),
  ),
  ["black_chaos_rite"],
);
const ownProc = meta.cards.find(
  (c) =>
    c.race === "Dragon" &&
    c.level >= 7 &&
    /must (first )?be special summoned|can be special summoned/i.test(c.desc) &&
    /hand/i.test(c.desc),
);
assert.ok(ownProc, "a Level 7+ Dragon with its own hand procedure exists");
assert.equal(
  usableRelics(
    idle({ special_summons: [sum(ownProc.id, L.HAND)] }),
    ctx(["dragon_lords_decree"]),
  ).size,
  0,
  `${ownProc.name}'s own procedure may explain its summon: no glow`,
);
const fusion = meta.cards.find(
  (c) =>
    /Fusion/.test(c.type) &&
    !/"(Blue|Red)-Eyes/.test(c.desc) &&
    !/special summon|can be special summoned/i.test(c.desc),
);
assert.deepEqual(
  keys(
    usableRelics(
      idle({ special_summons: [sum(fusion.id, L.EXTRA)] }),
      ctx(["fusion_time", "dragon_blood_fusion"]),
    ),
  ),
  ["fusion_time"],
  "Dragon Blood Fusion only for Fusions that list a Blue-Eyes or Red-Eyes",
);
const m = idle({ activates: [act(1, 1153)] }),
  first = usableRelicsCached(m, ctx(["living_monolith"]));
assert.equal(
  usableRelicsCached(m, ctx(["living_monolith"])),
  first,
  "the same prompt is answered from the cache",
);
assert.notEqual(
  usableRelicsCached(idle(), ctx(["living_monolith"])),
  first,
  "a new prompt is read again",
);

// 2. The tables match the Python that registers the effects.
const py = [
  "game/approved_relic_effects.py",
  "game/relic_fusions.py",
  "game/variant_relics.py",
  "game/artifact_effects.py",
  "game/relics_dec9.py",
]
  .map(text)
  .join("\n");
for (const [desc, list] of Object.entries(RELIC_EFFECT_DESCRIPTIONS)) {
  assert.ok(
    py.includes(`SetDescription(${desc})`),
    `relic code registers an effect with description ${desc}`,
  );
  for (const key of list) assert.ok(meta.artifacts[key], `${key} is a relic`);
}
for (const key of Object.keys(RELIC_SUMMONS))
  assert.ok(meta.artifacts[key], `${key} is a relic`);
const scripts = text("android/web/scripts.json");
for (const desc of Object.keys(RELIC_EFFECT_DESCRIPTIONS))
  assert.ok(
    !scripts.includes(`SetDescription(${desc})`),
    `no card script uses ${desc}`,
  );
assert.match(
  squash(py),
  /GUARDIAN_EQUIPS=\{73544866:\d+,10755153:\d+,74367458:\d+,47150851:\d+,9633505:\d+,46037213:\d+\}/,
  "Guardian's Call's Guardians",
);
assert.match(
  squash(py),
  /DARK_MAGICIAN,DARK_MAGICIAN_OF_CHAOS,BEWD,SHINING=\(?46986414,40737112,89631139,53347303\)?/,
  "Dark Magician of Chaos and Blue-Eyes Shining Dragon",
);

// 3. The real core.
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const KEYS = [
  "living_monolith",
  "black_chaos_rite",
  "dragon_lords_decree",
  "dragon_triumph",
];
const lua = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
print(json.dumps({k:passives.script({'curses':[],'artifacts':[k] if k else [],'challenge_level':0,'character':0},telemetry=False) for k in ${JSON.stringify(["", ...KEYS])}}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  json("android/web/engine-data.json"),
  json("android/web/scripts.json"),
]);
const fill = (...names) =>
  Array.from({ length: 40 }, (_, i) => id(names[i % names.length]));
const at = (code, p = 0) =>
  `Duel.MoveToField(Duel.CreateToken(${p},${code}),${p},${p},LOCATION_MZONE,POS_FACEUP_ATTACK,true)`;
const setupHook = (setup) =>
  `local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetOperation(function(e) e:Reset() ${setup} end) Duel.RegisterEffect(s,0)`;
// Plays turn 1; at each of the player's idle prompts `look` sees the relics that glow and may answer.
function play(key, { deck, setup = "", look }) {
  e.start(
    deck,
    fill("Kuriboh"),
    8000,
    8000,
    5,
    5,
    [],
    [],
    setupHook(setup) + "\n" + lua[key],
  );
  let idles = 0;
  for (let i = 0; i < 3000 && e.pending && !e.finished && e.turn <= 1; i++) {
    const m = e.pending;
    if (m.type === M.SELECT_IDLECMD && m.player === 0) {
      idles++;
      const own = look(usableRelics(m, ctx([key])), m, idles);
      if (own) {
        e.respond(own);
        continue;
      }
      e.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      continue;
    }
    e.respond(e.auto());
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    key + ": no script errors",
  );
  assert.ok(idles > 0, key + ": the player had an idle prompt");
}
// Living Monolith: twice per turn; the glow goes after the second use.
{
  const seen = [];
  const GSS = id("Giant Soldier of Stone");
  play("living_monolith", {
    deck: fill("Giant Soldier of Stone"),
    setup: [at(GSS), at(GSS)].join(" "),
    look: (glow, m) => {
      seen.push(glow.has("living_monolith"));
      const k = m.activates.findIndex((c) => Number(c.description) === 1153);
      assert.equal(
        glow.has("living_monolith"),
        k >= 0,
        "Living Monolith glows exactly while the core lists its effect",
      );
      return k >= 0
        ? { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: k }
        : null;
    },
  });
  assert.deepEqual(
    seen,
    [true, true, false],
    "Living Monolith: glows, glows, then spent for the turn",
  );
}
// Black Chaos Rite: needs a Dark Magician to Tribute; once per Duel.
{
  const seen = [];
  const DM = id("Dark Magician");
  play("black_chaos_rite", {
    deck: fill("Dark Magician of Chaos", "Kuriboh"),
    setup: at(DM),
    look: (glow, m) => {
      seen.push(glow.has("black_chaos_rite"));
      const k = m.special_summons.findIndex((c) => c.code === DMOC);
      assert.equal(
        glow.has("black_chaos_rite"),
        k >= 0,
        "Black Chaos Rite glows exactly while the core offers its summon",
      );
      return k >= 0
        ? { type: R.SELECT_IDLECMD, action: I.SELECT_SPECIAL_SUMMON, index: k }
        : null;
    },
  });
  assert.deepEqual(seen, [true, false], "Black Chaos Rite: glows, then spent");
}
{
  const seen = [];
  play("black_chaos_rite", {
    deck: fill("Dark Magician of Chaos", "Kuriboh"),
    look: (glow) => {
      seen.push(glow.has("black_chaos_rite"));
      return null;
    },
  });
  assert.deepEqual(
    seen,
    [false],
    "Black Chaos Rite without a Dark Magician does not glow",
  );
}
// Dragon Lord's Decree: 2 Dragons to discard and a Level 7+ Dragon in the hand.
{
  const seen = [];
  play("dragon_lords_decree", {
    deck: fill("Blue-Eyes White Dragon"),
    look: (glow, m) => {
      seen.push(glow.has("dragon_lords_decree"));
      const k = m.special_summons.findIndex((c) => c.location === L.HAND);
      assert.equal(glow.has("dragon_lords_decree"), k >= 0);
      return k >= 0
        ? { type: R.SELECT_IDLECMD, action: I.SELECT_SPECIAL_SUMMON, index: k }
        : null;
    },
  });
  assert.equal(
    seen[0],
    true,
    "Dragon Lord's Decree glows with Blue-Eyes in hand",
  );
  assert.equal(seen.at(-1), false, "then spent");
}
{
  const seen = [];
  play("dragon_lords_decree", {
    deck: fill("Kuriboh"),
    look: (glow) => {
      seen.push(glow.has("dragon_lords_decree"));
      return null;
    },
  });
  assert.deepEqual(
    seen,
    [false],
    "Dragon Lord's Decree with no Dragons does not glow",
  );
}
// A passive relic never glows.
{
  const seen = [];
  play("dragon_triumph", {
    deck: fill("Blue-Eyes White Dragon"),
    look: (glow) => {
      seen.push(glow.size);
      return null;
    },
  });
  assert.deepEqual(seen, [0], "a passive relic never glows");
}

// 4. The relic bar, its CSS and the 8 languages.
const mobile = text("android/web/mobile.js"),
  css = text("android/web/mobile.css");
const markup =
  mobile.match(/function relicIndicatorMarkup\(\)\{.*\}/)?.[0] || "";
assert.match(markup, /relicsUsableNow\(\)/);
assert.match(markup, / usable'/);
assert.match(markup, /title="Can be activated now"/);
assert.match(
  markup,
  /tr\('Can be activated now'\)/,
  "the screen-reader label says it, in the player language",
);
assert.match(
  markup,
  /relic-usable-badge/,
  "a badge, so colour is not the only sign",
);
assert.match(
  mobile,
  /function relicsUsableNow\(\)\{if\(screen!=='duel'\|\|!engine\|\|cpuViewer\|\|lesson\|\|tagUI\?\.spectating\)/,
  "spectators and the CPU viewer see no glow",
);
const rules = css
  .split("\n")
  .filter((l) => /usable/.test(l))
  .join("\n");
assert.match(rules, /var\(--ui-accent\)/, "theme-tinted pastel blue");
assert.doesNotMatch(
  rules,
  /gold|yellow|#ff[cd]|#f[0-9a-f]c[0-9a-f]00/i,
  "no yellow",
);
assert.match(
  rules,
  /animation:relic-usable-on [.\d]+s ease-out 1\b/,
  "one short pulse, not infinite",
);
assert.doesNotMatch(rules, /infinite/);
assert.match(
  rules,
  /html\.performance-mode \.active-relic-strip button\.usable::after[^{]*\{animation:none\}/,
  "no pulse in Performance Mode",
);
assert.match(
  rules,
  /prefers-reduced-motion:reduce\)\{\.active-relic-strip button\.usable::after\{animation:none\}/,
  "none with Reduce Motion",
);
for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
  const ui = json(`data/i18n/ui/${lang}.json`),
    bundle = json(`android/web/i18n/${lang}.json`);
  assert.ok(ui["Can be activated now"], lang + ": UI table");
  assert.ok(
    JSON.stringify(bundle).includes('"Can be activated now":'),
    lang + ": bundle",
  );
}
assert.ok(
  json("data/i18n/catalog.json").some((r) => r.en === "Can be activated now"),
  "catalog row",
);
console.log("relic usable glow ok");
