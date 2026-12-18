// The user's decisions of 2026-12-10, text and labels (the Ojamagic engine checks are in android/test_curses_dec9.mjs):
// 1. amplified Ojamagic reads "At the start of the Duel: Special Summon 2 ..." (3 until the user's Dec 12 nerf, 04d81cdd; Python and client the same; base unchanged);
// 2. Court Audience: "Once per turn, "Jack's Knight" can be Normal Summoned without Tributing." (no "this way");
// 3. Type/Attribute shop categories are "X cards" (each holds that Type's or Attribute's support Spells/Traps); keys are
//    unchanged and saved runs with the old "X monsters" labels load with the new ones.
// Every new text is translated in all 9 languages (data/i18n/ui and the android/web/i18n bundles), and differs from the
// old wording's translation where the wording changed.
//   node android/test_dec10_decisions_text.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { curseDescription } from "./web/experience-ui.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code) =>
  JSON.parse(
    execFileSync(
      python,
      [
        "-B",
        "-c",
        `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game')\n${code}`,
      ],
      {
        cwd: root,
        maxBuffer: 1 << 26,
        env: { ...process.env, PYTHONUTF8: "1" },
      },
    ).toString(),
  );
let checks = 0;
const same = (a, b, why) => {
  assert.deepEqual(a, b, why);
  checks++;
};
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};
const LANGS = ["de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar"];
const tables = Object.fromEntries(
  LANGS.map((l) => [l, json(`data/i18n/ui/${l}.json`)]),
);
const bundles = Object.fromEntries(
  LANGS.map((l) => [l, json(`android/web/i18n/${l}.json`).ui]),
);
const translated = (en, old, why) => {
  for (const l of LANGS) {
    ok(
      typeof tables[l][en] === "string" &&
        tables[l][en] &&
        tables[l][en] !== en,
      `${l}: ${why} is translated`,
    );
    same(bundles[l][en], tables[l][en], `${l}: ${why} is in the built bundle`);
    if (old && tables[l][old])
      ok(
        tables[l][en] !== tables[l][old],
        `${l}: ${why} is not the old wording's translation`,
      );
  }
};

const out =
  py(`import content,challenge_levels as c,shop_rewards as s,campaign as g
types=list(s.MONSTER_TYPES+s.ATTRIBUTES)
old_run=dict(bias='Dragon',shop_reward=dict(key='DARK',label='DARK monsters',pack='EN-LOB'),
 route_rewards={'1':dict(key='Sea Serpent',label='Sea Serpent monsters',pack='EN-LOB'),'2':dict(key='dragon',label='Dragon monsters',pack='EN-MRD'),'3':dict(key='toon',label='Toon monsters',pack='EN-LOB')},
 tag_shop_rewards=[dict(key='Divine-Beast',label='Divine-Beast monsters',pack='EN-LOB'),dict(key='harpie',label='Harpie cards',pack='EN-LOB')])
s.normalize_run(old_run)
print(json.dumps(dict(
 ojama=content.CURSES['ojamagic'][1],ojama_amp=c.curse_description(dict(challenge_level=2),'ojamagic',content.CURSES['ojamagic'][1]),
 court=[x for x in content.ARTIFACTS['court_audience'] if isinstance(x,str) and "Jack's Knight" in x],
 labels={k:s.LABELS[k] for k in types+['Divine-Beast']},offered=s.reward_keys(),
 spelltraps={k:sum(1 for x in g.CARDS if not x['data']['type']&1 and s.matches(x,k)) for k in types},
 reward=s.reward_for(3,__import__('random').Random(5)),old_run=old_run)))`);

// 1. Ojamagic.
const OJAMA_AMP =
  'At the start of the Duel: Special Summon 2 "Ojama Tokens" (Beast/LIGHT/Level 2/ATK 0/DEF 1000) to your field in Defense Position. They cannot be Tributed for a Tribute Summon. Each time one of these Tokens leaves the field, its controller takes 1000 damage.';
same(
  out.ojama_amp,
  OJAMA_AMP,
  "amplified Ojamagic: 2 Tokens at the start of the Duel",
);
same(
  curseDescription(
    { curses: { ojamagic: ["Ojamagic", out.ojama] } },
    "ojamagic",
    2,
  ),
  OJAMA_AMP,
  "the client shows the same amplified text",
);
ok(
  out.ojama.startsWith(
    'During each of your Standby Phases: Special Summon 1 "Ojama Token"',
  ) && out.ojama.endsWith("takes 500 damage."),
  "base Ojamagic is unchanged",
);
translated(
  OJAMA_AMP,
  'During each of your Standby Phases: Special Summon 3 "Ojama Tokens" (Beast/LIGHT/Level 2/ATK 0/DEF 1000) to your field in Defense Position. They cannot be Tributed for a Tribute Summon. Each time one of these Tokens leaves the field, its controller takes 1000 damage.',
  "amplified Ojamagic",
);

// 2. Court Audience.
const COURT_OLD =
  'During your Main Phase, you can Normal Summon 1 "Queen\'s Knight", "King\'s Knight" or "Jack\'s Knight" in addition to your Normal Summon or Set. (You can only gain this effect once per turn.) "Jack\'s Knight" can be Normal Summoned this way without Tributing.';
const COURT =
  'During your Main Phase, you can Normal Summon 1 "Queen\'s Knight", "King\'s Knight" or "Jack\'s Knight" in addition to your Normal Summon or Set. (You can only gain this effect once per turn.) Once per turn, "Jack\'s Knight" can be Normal Summoned without Tributing.';
same(
  out.court,
  [COURT],
  'Court Audience: Jack\'s Knight without Tributing once per turn, no "this way"',
);
const meta = json("android/web/content.json");
ok(
  JSON.stringify(meta.artifacts.court_audience).includes(
    'Once per turn, \\"Jack\'s Knight\\" can be Normal Summoned without Tributing.',
  ),
  "the built game data (content.json) has the new text",
);
translated(COURT, COURT_OLD, "Court Audience text");

// 3. Shop category labels.
for (const [key, label] of Object.entries(out.labels)) {
  same(label, `${key} cards`, `${key}: "${key} cards"`);
  translated(label, `${key} monsters`, `"${label}"`);
}
for (const [key, n] of Object.entries(out.spelltraps))
  ok(n > 0, `${key} holds support Spells/Traps (${n}), so "cards" is right`);
ok(
  Object.keys(out.labels).every(
    (k) => k === "Divine-Beast" || out.offered.includes(k),
  ),
  "the keys are unchanged: every Type/Attribute is still offered under its old key",
);
same(
  out.reward.label,
  out.labels[out.reward.key] ?? out.reward.label,
  "a new opponent reward carries the category's current label",
);
same(out.old_run.bias, "Dragon", "an old run's bias key is kept");
same(
  out.old_run.shop_reward,
  { key: "DARK", label: "DARK cards", pack: "EN-LOB" },
  "an old run's shop reward loads with the new label",
);
same(
  out.old_run.route_rewards,
  {
    1: { key: "Sea Serpent", label: "Sea Serpent cards", pack: "EN-LOB" },
    2: { key: "Dragon", label: "Dragon cards", pack: "EN-MRD" },
    3: { key: "toon", label: "Toon cards", pack: "EN-LOB" },
  },
  "old route rewards (a Type, a retired lowercase key, Toon) load with the new labels and their packs",
);
same(
  out.old_run.tag_shop_rewards,
  [
    { key: "DIVINE", label: "DIVINE cards", pack: "EN-LOB" },
    { key: "harpie", label: "Harpie cards", pack: "EN-LOB" },
  ],
  "Tag shop rewards too (Divine-Beast becomes DIVINE)",
);
console.log(`PASS Dec 10 decisions, text and labels: ${checks} checks`);
