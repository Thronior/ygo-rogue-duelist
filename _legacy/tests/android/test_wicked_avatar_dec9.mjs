// The Wicked Avatar (21208154) joins the card pool and every pack that holds The Wicked Eraser or The Wicked Dreadroot
// (user, 2026-12-09; tools/add_dec9_wicked_avatar.py). Checks the pool, packs and rarities, translations, art and the
// Draft catalog, the CPU's forecast of its ATK, then plays it in the engine: Tribute 3, ATK = highest ATK +100, and the
// opponent cannot activate Spell/Trap Cards until the end of their 2nd turn.
import fs from "node:fs";
import assert from "node:assert/strict";
import { MobileDuel, M, L } from "./web/duel.js";
import { DuelEngine } from "./web/engine.js";
import { smartContext } from "./web/smart_policy.js";
const read = (name) =>
  JSON.parse(
    fs.readFileSync(
      new URL("./web/" + name + ".json", import.meta.url),
      "utf8",
    ),
  );
const repo = (name) =>
  JSON.parse(fs.readFileSync(new URL("../" + name, import.meta.url), "utf8"));
const meta = read("content"),
  data = read("engine-data"),
  scripts = read("scripts"),
  tokens = repo("data/custom-tokens.json");
for (const t of tokens) data[t.id] = t.data;
const AVATAR = 21208154,
  ERASER = 57793869,
  DREADROOT = 62180201;
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};

// Card pool: era-cards (what the campaign loads), opponent exceptions (kept by tools/build_content.py) and content.json.
const avatar = meta.cards.find((c) => c.id === AVATAR);
ok(
  avatar && avatar.name === "The Wicked Avatar",
  "The Wicked Avatar is in content.json",
);
ok(
  avatar.type === "Effect Monster" &&
    avatar.race === "Fiend" &&
    avatar.attribute === "DARK" &&
    avatar.level === 10,
  "Level 10 DARK Fiend Effect Monster",
);
ok(
  repo("data/era-cards.json").some((c) => c.id === AVATAR),
  "in data/era-cards.json",
);
ok(
  repo("data/opponent-card-exceptions.json").some((c) => c.id === AVATAR),
  "in data/opponent-card-exceptions.json",
);
ok(
  scripts["c21208154.lua"] && data[AVATAR],
  "the engine has its script and data",
);
ok(
  fs.existsSync(new URL("./web/assets/cards/21208154.jpg", import.meta.url)),
  "its art ships in android/web/assets/cards",
);

// Every pack with Eraser or Dreadroot has Avatar, in the same pool and at the same rarity, display and weight.
const holders = [];
for (const [label, packs] of [
  ["data/packs.json", repo("data/packs.json")],
  ["content.json", meta.packs],
]) {
  for (const p of packs) {
    const siblings = [ERASER, DREADROOT].filter(
      (cid) => p.common.includes(cid) || p.rare.includes(cid),
    );
    if (!siblings.length) {
      ok(
        !p.common.includes(AVATAR) && !p.rare.includes(AVATAR),
        `${label}: ${p.id} has no Wicked God, so no Avatar`,
      );
      continue;
    }
    if (label === "data/packs.json") holders.push(p.id);
    const model = siblings[0],
      pool = p.rare.includes(model) ? "rare" : "common";
    ok(
      p[pool].includes(AVATAR) &&
        !p[pool === "rare" ? "common" : "rare"].includes(AVATAR),
      `${label}: Avatar is in ${p.id}'s ${pool} pool`,
    );
    assert.deepEqual(
      p.rarities?.[AVATAR],
      p.rarities?.[model],
      `${label}: ${p.id} rarity`,
    );
    checks++;
    assert.equal(
      (p.rare_display || []).includes(AVATAR),
      (p.rare_display || []).includes(model),
      `${label}: ${p.id} rare display`,
    );
    checks++;
    assert.equal(
      p.rarity_weights?.[AVATAR],
      p.rarity_weights?.[model],
      `${label}: ${p.id} weight`,
    );
    checks++;
  }
}
for (const id of [
  "DRAFT-YAMI-BAKURA",
  "DRAFT-YAMI-MARIK",
  "CUSTOM-NIGHTMARE-LEGION",
])
  ok(holders.includes(id), id + " holds a Wicked God");
// Character packs feed the Draft rooms through the generated catalog (rooms Worker).
ok(
  fs
    .readFileSync(
      new URL("../multiplayer/cloudflare/draft-catalog.json", import.meta.url),
      "utf8",
    )
    .includes("The Wicked Avatar") ||
    fs
      .readFileSync(
        new URL(
          "../multiplayer/cloudflare/draft-catalog.json",
          import.meta.url,
        ),
        "utf8",
      )
      .includes(String(AVATAR)),
  "the Draft catalog knows the Avatar",
);

// Translations: the 8 official languages and Arabic, and the shipped language bundles.
const expected = {
  de: "Der Avatar des Bösen",
  es: "El Avatar Malvado",
  fr: "Avatar le Démon de l'Enfer",
  it: "Il Malvagio Avatar",
  pt: "O Perverso Avatar",
  ja: "邪神アバター",
  ko: "사신 아바타",
  zh: "邪神 神之化身",
  ar: "الأفاتار الشرير",
};
for (const [lang, name] of Object.entries(expected)) {
  const row = repo(`data/i18n/cards/${lang}.json`)[AVATAR];
  ok(row && row[0] === name && row[1].length > 40, `${lang} card text`);
  ok(
    fs
      .readFileSync(new URL(`./web/i18n/${lang}.json`, import.meta.url), "utf8")
      .includes(name),
    `${lang} bundle has the name`,
  );
}

// CPU forecast from the hand: the highest face-up ATK left on the field +100 (its 3 Tributes are our weakest monsters).
{
  const e = new MobileDuel(meta.cards);
  let z = {};
  e.query = (s, l) => z[s + ":" + l] || [];
  const id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
  const c = (n, loc, side = 0) => ({
    code: id(n),
    controller: side,
    location: loc,
    sequence: 0,
    position: 1,
    attack: data[id(n)].attack,
    defense: data[id(n)].defense,
  });
  const put = (side, loc, ...cards) =>
    (z[side + ":" + loc] = cards.map((t, i) => ({
      ...t,
      controller: side,
      location: loc,
      sequence: i,
    })));
  const reset = () => {
    z = {};
    Object.assign(e, {
      data,
      lp: [8000, 8000],
      player: 0,
      phase: 4,
      turn: 3,
      effect: null,
      activeChain: [],
      battleProtected: [false, false],
      aiModifiers: {
        statRelics: [[], []],
        activeCurses: [],
        challengeLevel: 0,
      },
    });
  };
  const forecast = () => {
    const s = smartContext(e, 0, L),
      card = e.query(0, L.HAND)[0];
    return [
      s.projectedAttack(card, { equips: false }),
      s.projectedDefense(card, { equips: false }),
    ];
  };
  reset();
  put(0, L.HAND, c("The Wicked Avatar", L.HAND));
  put(
    0,
    L.MZONE,
    c("Battle Ox", L.MZONE),
    c("Battle Ox", L.MZONE),
    c("Battle Ox", L.MZONE),
  );
  put(1, L.MZONE, c("Summoned Skull", L.MZONE, 1));
  assert.deepEqual(forecast(), [2600, 2600], "Summoned Skull 2500 +100");
  checks++;
  reset();
  put(0, L.HAND, c("The Wicked Avatar", L.HAND));
  put(
    0,
    L.MZONE,
    c("Battle Ox", L.MZONE),
    c("Battle Ox", L.MZONE),
    c("Battle Ox", L.MZONE),
    c("Blue-Eyes White Dragon", L.MZONE),
  );
  assert.deepEqual(
    forecast(),
    [3100, 3100],
    "our Blue-Eyes stays beside it: 3000 +100",
  );
  checks++;
  reset();
  put(0, L.HAND, c("The Wicked Avatar", L.HAND));
  assert.deepEqual(forecast(), [100, 100], "an empty field: 100");
  checks++;
}

// Engine: Tribute Summon with 3, ATK/DEF, and the Spell/Trap lock through the opponent's 2nd turn.
const cards = [
  ...meta.cards,
  ...meta.tokenCards.filter((c) => !tokens.some((t) => t.id === c.id)),
  ...tokens.map((t) => ({ ...t, type: "Token", race: "Token" })),
];
const id = (n) => {
  const c = meta.cards.find((c) => c.name === n);
  assert.ok(c, n + " is in the card pool");
  return c.id;
};
const OX = id("Battle Ox"),
  SKULL = id("Summoned Skull"),
  FILLER = id("Blue-Eyes White Dragon"),
  HOLE = id("Dark Hole");
const engine = await new MobileDuel(cards).init([data, scripts]);
const field = (code, player = 0) =>
  `Duel.MoveToField(Duel.CreateToken(${player},${code}),${player},${player},LOCATION_MZONE,POS_FACEUP_ATTACK,true)`;
const hand = (code, player = 0) =>
  `Duel.SendtoHand(Duel.CreateToken(${player},${code}),nil,REASON_RULE)`;
const setup = (parts) =>
  `local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW) e:SetOperation(function(e) e:Reset() ${parts.join(" ")} end) Duel.RegisterEffect(e,0)`;
try {
  engine.start(
    Array(40).fill(FILLER),
    Array(40).fill(FILLER),
    8000,
    8000,
    2,
    777,
    [],
    [],
    setup([
      field(OX),
      field(OX),
      field(OX),
      hand(AVATAR),
      field(SKULL, 1),
      hand(HOLE, 1),
    ]),
    2,
  );
  let summoned = false,
    tributes = 0;
  const holeOffered = {};
  for (
    let n = 0;
    n < 1500 && !engine.finished && engine.pending && engine.turn <= 6;
    n++
  ) {
    const m = engine.pending,
      choices = engine.choices(m);
    let response;
    if (m.type === M.SELECT_IDLECMD && m.player === 0 && !summoned) {
      const c = choices.find((c) =>
        /^Summon · The Wicked Avatar/.test(c.label),
      );
      if (c) {
        summoned = true;
        response = c.response;
      }
    }
    if (m.type === M.SELECT_IDLECMD && m.player === 1)
      holeOffered[engine.turn] = choices.some((c) =>
        /^Activate · Dark Hole/.test(c.label),
      );
    if (m.type === M.SELECT_TRIBUTE && m.player === 0) tributes = m.min;
    // The opponent never actually activates Dark Hole: the Avatar must stay for the whole lock.
    if (response === undefined) {
      if (m.type === M.SELECT_IDLECMD || m.type === M.SELECT_BATTLECMD)
        response = choices.find((c) => /End turn/.test(c.label)).response;
      else if (m.type === M.SELECT_PLACE && choices.length)
        response = choices[0].response;
      else response = DuelEngine.prototype.auto.call(engine, m);
    }
    engine.respond(response);
  }
  assert.deepEqual(
    engine.errors.filter((x) => x.trim()),
    [],
    "no script errors",
  );
  checks++;
  ok(summoned && tributes === 3, "Normal Summoned by Tributing 3 monsters");
  assert.deepEqual(
    engine
      .query(0, L.MZONE)
      .filter(Boolean)
      .map((c) => c.code),
    [AVATAR],
    "the Avatar is the only monster left",
  );
  checks++;
  assert.equal(
    engine.query(0, L.MZONE).filter(Boolean)[0].attack,
    2600,
    "ATK = Summoned Skull 2500 +100",
  );
  checks++;
  ok(
    holeOffered[2] === false && holeOffered[4] === false,
    `no Spell activations on the opponent's 1st and 2nd turns: ${JSON.stringify(holeOffered)}`,
  );
  ok(
    holeOffered[6] === true,
    `Dark Hole can be activated again on their 3rd turn: ${JSON.stringify(holeOffered)}`,
  );
} finally {
  try {
    engine.destroy();
  } catch {}
}
console.log(
  `PASS The Wicked Avatar: pool, ${holders.length} packs (${holders.join(", ")}), 9 languages, CPU forecast, Tribute 3, ATK +100 and the Spell/Trap lock (${checks} checks)`,
);
