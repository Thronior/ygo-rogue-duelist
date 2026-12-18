// The relics' Clone Token (user, 2026-12-12: "Clone Token's picture prints Warrior, though the game treats it as a
// Machine" -> "Use an engine token as the card image and print the clone token as machine"). Machine Duplication and
// Machine King's Coating summon the custom token 190000059 (data/custom-tokens.json) in a real engine duel: a Machine
// with the halved / copied stats, the Engine Token's art and Machine in its card window. The official Clone Token
// (86871615) stays Cloning's.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, L } = await import("./web/duel.js");
const { liveCardFacts } = await import("./web/duel-presentation.js"),
  { cardFacts } = await import("./web/card-inspection.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert.ok(c, n);
    return c.id;
  };
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const CLONE = 190000059,
  OFFICIAL = 86871615,
  ENGINE_TOKEN = 82556059,
  RACE_MACHINE = 0x20,
  ATTRIBUTE_FIRE = 4;
const KEYS = ["machine_duplication", "machine_kings_coating"];
const scripts = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
print(json.dumps({k:passives.script({'curses':[],'artifacts':[k],'challenge_level':0,'character':0},telemetry=False) for k in ${JSON.stringify(KEYS)}}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);

// The token's data: a Machine, Level 1, DARK, 0/0 (the relics set the real values); the picture and the card window.
const custom = json("data/custom-tokens.json").find((t) => t.id === CLONE);
assert.ok(custom, "Clone Token in data/custom-tokens.json");
assert.deepEqual(
  [
    custom.name,
    custom.race,
    custom.data.race,
    custom.data.level,
    custom.data.attribute,
    custom.data.attack,
    custom.data.defense,
    custom.data.type,
  ],
  ["Clone Token", "Machine", "32", 1, 32, 0, 0, 0x4011],
  "Machine / Level 1 / DARK / 0 / 0 token",
);
assert.deepEqual(data[CLONE], custom.data, "engine-data.json has its entry");
const card = meta.tokenCards.find((c) => c.id === CLONE);
assert.ok(card, "content.json tokenCards has it (tools/build_android.py)");
assert.equal(card.race, "Machine", "the card window shows Machine as its Type");
assert.equal(
  card.desc,
  'Special Summoned with the effect of the "Machine Duplication" or "Machine King\'s Coating" relic.',
);
assert.match(
  fs.readFileSync(root + "tools/build_android.py", "utf8"),
  /race=t\.get\('race'\) or 'Token'/,
  "custom tokens keep their own Type in tokenCards",
);
for (const lang of [
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "ja",
  "ko",
  "zh",
  "zh-tw",
  "ar",
]) {
  const cards = json(`data/i18n/cards/${lang}.json`),
    bundle = json(`android/web/i18n/${lang}.json`).cards;
  assert.ok(cards[CLONE]?.[0] && cards[CLONE][1], `${lang}: name and text`);
  if (cards[OFFICIAL])
    assert.equal(
      cards[CLONE][0],
      cards[OFFICIAL][0],
      `${lang}: the official Clone Token's name`,
    );
  assert.deepEqual(
    bundle[CLONE],
    cards[CLONE],
    `${lang}: in the language bundle`,
  );
}
// Picture: the Engine Token's illustration (not the official Clone Token's) in the art box of assets/cards/190000059.jpg.
const pixels = execFileSync(
  python,
  [
    "-B",
    "-c",
    `import sys;sys.path.insert(0,'game');from PIL import Image
def art(i):
 im=Image.open(f'assets/cards/{i}.jpg').convert('L');W,H=im.size
 return list(im.crop((round(.13*W),round(.2*H),round(.86*W),round(.69*H))).resize((24,24)).get_flattened_data())
c,e,o=art(${CLONE}),art(${ENGINE_TOKEN}),art(${OFFICIAL})
d=lambda a,b:sum(abs(x-y) for x,y in zip(a,b))/len(a)
print(d(c,e),d(c,o))`,
  ],
  { cwd: root, encoding: "utf8" },
)
  .trim()
  .split(" ")
  .map(Number);
assert.ok(
  pixels[0] < 12 && pixels[1] > 30,
  `the picture is the Engine Token's art (difference ${pixels})`,
);
assert.ok(
  fs.existsSync(root + `android/web/assets/cards/${CLONE}.jpg`),
  "shipped picture (build_android ships custom tokens)",
);

// Real duels: Battle Footballer (Machine/FIRE/Level 4, 1000/2100) on your field; at your End Phase the relic asks for it.
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const mine = (p = 0, loc = L.MZONE) => e.query(p, loc).filter(Boolean);
const fill = (n) => Array.from({ length: 40 }, () => id(n));
const at = (code, p = 0) =>
  `Duel.MoveToField(Duel.CreateToken(${p},${code}),${p},${p},LOCATION_MZONE,POS_FACEUP_ATTACK,true)`;
function play(key) {
  const setup = `local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetOperation(function(e) e:Reset() ${at(id("Battle Footballer"))} end) Duel.RegisterEffect(s,0)`;
  e.start(
    fill("Blue-Eyes White Dragon"),
    fill("Kuriboh"),
    8000,
    8000,
    5,
    5,
    [],
    [],
    setup + "\n" + scripts[key],
  );
  let seen = null;
  for (let i = 0; i < 4000 && e.pending && !e.finished && e.turn <= 3; i++) {
    const m = e.pending;
    if (m.type === M.SELECT_IDLECMD && m.player === 0 && e.turn === 3 && !seen)
      seen = mine().filter((c) => c.code === CLONE);
    if (m.type === M.SELECT_CARD && m.player === 0 && e.turn === 1) {
      e.respond({ type: R.SELECT_CARD, indicies: [0] });
      continue;
    }
    if (m.type === M.SELECT_IDLECMD) {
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
  assert.equal(
    mine().filter((c) => c.code === OFFICIAL).length,
    0,
    key + ": not the official Clone Token",
  );
  return seen;
}
try {
  for (const [key, stats] of [
    ["machine_duplication", [500, 1050]],
    ["machine_kings_coating", [1600, 2100]],
  ]) {
    const tokens = play(key);
    assert.equal(
      tokens?.length,
      1,
      key + ": one Clone Token (190000059) at your End Phase",
    );
    const t = tokens[0];
    assert.deepEqual([t.attack, t.defense], stats, key + ": its ATK/DEF");
    assert.equal(Number(t.race), RACE_MACHINE, key + ": a Machine");
    assert.equal(
      Number(t.attribute),
      ATTRIBUTE_FIRE,
      key + ": the monster's Attribute (FIRE)",
    );
    assert.equal(t.level, 4, key + ": the monster's Level");
    // The card window of the token on the field (duel-presentation.js liveCardFacts + card-inspection.js cardFacts).
    const facts = liveCardFacts(card, t, [...meta.cards, ...meta.tokenCards]);
    assert.equal(
      facts.race,
      "Machine",
      key + ": the card window's Monster Type",
    );
    assert.match(
      cardFacts(facts),
      /Monster Type<\/small><b>Machine<\/b>/,
      key + ": Monster Type Machine in the card window",
    );
    assert.doesNotMatch(
      cardFacts(facts),
      /Warrior|<b>Token<\/b>/,
      key + ": no Warrior / Token Type",
    );
    console.log(
      key,
      [t.attack, t.defense],
      "race",
      Number(t.race),
      "attribute",
      Number(t.attribute),
      "level",
      t.level,
      "window",
      facts.race,
      facts.attribute,
    );
  }
  // Outside a duel (no live data) the card window still shows Machine.
  assert.match(
    cardFacts(card),
    /Monster Type<\/small><b>Machine<\/b>/,
    "Monster Type Machine without live data",
  );
  console.log(
    "PASS Dec 12 Clone Token: the relics' Machine Clone Token with the Engine Token's art",
  );
} finally {
  try {
    e.destroy();
  } catch {}
}
