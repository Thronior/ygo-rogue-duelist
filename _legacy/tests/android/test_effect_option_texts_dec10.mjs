// The core's option question shows what each option does (user, 2026-12-10: "make sure that effects that activate and
// let you choose between two or more effects actually also show what the effects are you are choosing between").
//  1. Every card in the game whose script asks Duel.SelectOption / Duel.SelectEffect: each of its option lists, read
//     from the script, shows every option with card text (its own bullet, or the effect or card text above the options),
//     through mobile.js's own optionInfo / optionLabel / chooserContext. A list the script builds at run time must be
//     known here (Pyro Clock of Destiny: the turn-count effects of another card).
//  2. Cards whose options line up with their ● bullets show each option's own bullet, word for word.
//  3. The randomizer's copied blocks ask with strings that exist.
//  4. Translations: the card's localized bullets when they line up (German), English otherwise.
//  5. Real duels: Poison of the Old Man (2 options) and Reversal Quiz (3 calls) reach the prompt with the resolving card
//     known, and the prompt draws the texts.
//  6. Randomized cards with two effects (user, Dec 10: "generate some randomized cards with multiple effects and see if
//     it works"): the option shows the effect it belongs to, not the whole card and not the real card whose strings the
//     block borrows. A choice outside a chain ("during your next Draw Phase") names its card with the forced-source hint.
//   runtime/ai/node.exe android/test_effect_option_texts_dec10.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, L } from "./web/duel.js";
import { execFileSync } from "node:child_process";
import { optionChoices, bulletParts } from "./web/effect-chooser.js";
import { systemStrings } from "./web/system-strings.js";
import { isCoinCall } from "./web/time-wizard-wheel.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  WEB = path.join(ROOT, "android", "web");
const read = (n) => JSON.parse(fs.readFileSync(path.join(WEB, n), "utf8"));
const meta = read("content.json"),
  data = read("engine-data.json"),
  scripts = read("scripts.json");
scripts["randomizer.lua"] = fs.readFileSync(
  path.join(ROOT, "data", "randomizer", "randomizer.lua"),
  "utf8",
);
// Two randomized monsters dealt the way randomizer.py builds them: a +ATK effect beside Pyramid Energy's ATK-or-DEF
// choice, and a +ATK effect beside Maharaghi's "during your next Draw Phase" top-or-bottom choice.
const dealt = JSON.parse(
  execFileSync(
    path.join(ROOT, "python", "python.exe"),
    [
      "-B",
      "-c",
      `
import json,sys;sys.path.insert(0,'.');sys.path.insert(0,'game');import randomizer as R
E=lambda acts:{'kind':'activated','conds':[],'costs':[],'acts':acts,'limits':[{'k':'opt'}],'others':[]}
m=R.MONSTERS;out=[]
for n,(name,second) in enumerate([('Dec10 Pyramid Pair','pyramid_energy_choice'),('Dec10 Draw Peek Pair','maharaghi_next_draw')]):
 effects=[E([{'k':'self_atk_permanent','n':700}]),E([{'k':second}])]
 c={'id':R.FIRST_ID+996300+n,'kind':'monster','slot':'m_main','name':name,'name_from':m[0]['id'],'art_from':m[1]['id'],'level':4,'effects':effects,'log':[],
  'frame':'effect','race':'Warrior','attribute':'EARTH','atk':1000,'defense':1000,'atk_from':m[0]['id'],'def_from':m[0]['id'],'data_type':R.TYPE_MONSTER|R.TYPE_EFFECT,
  'type':'Effect Monster','type_line':'[Warrior/Effect]'}
 c['parts']={k:effects[0].get(k,[]) for k in R.CATEGORIES};c['desc']=R._deal_text(c);c['strings']=R._strings(c)
 out.append(R.as_game_card(c))
print(json.dumps(out))`,
    ],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20 },
  ),
);
for (const d of dealt) {
  data[d.card.id] = d.card.data;
  scripts[`c${d.card.id}.lua`] = d.script;
}
const all = [...meta.cards, ...meta.tokenCards, ...dealt.map((d) => d.card)],
  byId = new Map(all.map((c) => [c.id, c])),
  byName = new Map(all.map((c) => [c.name, c.id]));
const engine = await new MobileDuel(all).init([data, { ...scripts }]);

// ---- mobile.js's own prompt functions, on the engine above
const src = fs.readFileSync(path.join(WEB, "mobile.js"), "utf8");
function fn(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  let depth = 0;
  for (let i = src.indexOf("{", src.indexOf(")", start)); i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && !--depth) return src.slice(start, i + 1);
  }
}
const line = (start) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, start);
  return src.slice(i, src.indexOf("\n", i));
};
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let localCards = null;
const env = {
  engine,
  M,
  content: meta,
  esc,
  systemStrings,
  optionChoices,
  isCoinCall,
  tr: (x) => x,
  card: (c) => byId.get(Number(c)),
  localCardText: (c) => {
    const l = localCards?.[c.id];
    return l ? { name: l[0], desc: l[1] } : null;
  },
};
const ui = new Function(
  ...Object.keys(env),
  `${line("const yesNoOption=")}\n${line("const summonWayChoice=")}\n${line("let optionMemo=")}\n${line("const optionLabel=")}\n${fn("chooserContext")}\n${fn("optionInfo")}\nreturn {optionInfo,optionLabel,memo:()=>optionMemo};`,
)(...Object.values(env));
// The prompt's markup for these options while `code` resolves: [{head, source, text}], context.
function prompt(code, options) {
  engine.resolvingChain = code;
  engine.effect = { code, player: 0 };
  const m = { type: M.SELECT_OPTION, player: 0, options };
  const info = ui.optionInfo(m);
  if (!info) return null;
  assert.equal(ui.memo().code, code, "the prompt knows the resolving card");
  const items = info.items.map((x, i) => {
    const html = ui.optionLabel(x, i),
      part = (t) =>
        html.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1] || "";
    return { head: part("b"), source: part("small"), text: part("span") };
  });
  return { items, context: info.context };
}
const words = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
// The checks every option question must pass: a name for each option, and card text for each (its own or above them).
function explained(label, p) {
  assert.ok(p, `${label}: the options are explained`);
  for (const [i, x] of p.items.entries()) {
    assert.ok(
      x.head && !/^Effect \d+$/.test(x.head),
      `${label}: option ${i + 1} has a name of its own (${JSON.stringify(x)})`,
    );
    assert.ok(
      x.text.length > 4 || p.context.length > 10,
      `${label}: option ${i + 1} "${x.head}" shows no effect text`,
    );
  }
  const own = p.items.filter((x) => x.text);
  if (own.length)
    assert.equal(
      own.length,
      p.items.length,
      `${label}: every option has its own text, or none does`,
    );
}

// ---- 1. Every option list in a card script of the game
const CONSTS = { DECLTYPE_MONSTER: 70, DECLTYPE_SPELL: 71, DECLTYPE_TRAP: 72 };
function callArgs(text, open) {
  let depth = 0,
    i = open;
  for (; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && !--depth) break;
  }
  const out = [];
  let cur = "",
    d = 0;
  for (const ch of text.slice(open + 1, i)) {
    if ("({".includes(ch)) d++;
    if (")}".includes(ch)) d--;
    if (ch === "," && !d) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// An option argument as description ids (null when the script builds it in a way this cannot read).
function options(arg, id, text) {
  let m = arg.match(/^aux\.Stringid\((\w+),\s*(\d+)\)$/);
  if (m) return [(m[1] === "id" ? id : Number(m[1])) * 16 + Number(m[2])];
  if (/^\d+$/.test(arg)) return [Number(arg)];
  if (arg in CONSTS) return [CONSTS[arg]];
  // Duel.SelectEffect's {condition, string} pairs.
  m = arg.match(/^\{[\s\S]*,\s*(aux\.Stringid\(\w+,\s*\d+\)|\d+)\s*\}$/);
  if (m) return options(m[1], id, text);
  // table.unpack(ops) of a table the script fills with aux.Stringid (Fuh-Rin-Ka-Zan).
  m = arg.match(/^table\.unpack\((\w+)\)$/);
  if (m) {
    const re = new RegExp(
      `(?:\\b${m[1]}\\[[^\\]]+\\]\\s*=|table\\.insert\\(${m[1]},)\\s*aux\\.Stringid\\((\\w+),\\s*(\\d+)\\)`,
      "g",
    );
    const ids = [...text.matchAll(re)].map(
      (x) => (x[1] === "id" ? id : Number(x[1])) * 16 + Number(x[2]),
    );
    return ids.length ? ids : null;
  }
  return null;
}
// Lists built at run time, each with why it is still explained.
const RUNTIME = {
  "Pyro Clock of Destiny":
    'its options are the turn-count effects of the card it picked ("From <that card>", part 1b)',
};
const report = [];
let calls = 0;
for (const c of meta.cards) {
  const text = scripts[`c${c.id}.lua`];
  if (!text) continue;
  for (const call of text.matchAll(/Duel\.(SelectOption|SelectEffect)\(/g)) {
    const args = callArgs(text, call.index + call[0].length - 1)
        .slice(1)
        .filter((a) => a !== "false"),
      ids = args.map((a) => options(a, c.id, text));
    if (ids.some((x) => !x)) {
      assert.ok(
        RUNTIME[c.name],
        `${c.name}: an option list this test cannot read (${args.join(", ")}); explain it in RUNTIME`,
      );
      continue;
    }
    const opts = ids.flat();
    calls++;
    const p = prompt(c.id, opts);
    // Yes/No options keep their own Yes/No prompt with the card's question (flag Dec 7, Magic Drain).
    if (!p) {
      assert.ok(
        opts.every((v) => [1213, 1214].includes(v)),
        `${c.name}: only a Yes/No question may keep its plain buttons`,
      );
      continue;
    }
    explained(c.name, p);
    report.push([c.name, p]);
  }
}
assert.ok(calls >= 40, `the scripts' option lists were found (${calls})`);
// 1b. Pyro Clock of Destiny lists the turn-count effects of the card it picked: each "From <that card>" with its text, or
// named after that card when the effect has no string (Lightforce Sword).
{
  const pyro = byName.get("Pyro Clock of Destiny"),
    avatar = byName.get("The Wicked Avatar"),
    sword = byName.get("Lightforce Sword");
  const p = prompt(pyro, [avatar * 16, avatar * 16 + 1]);
  explained("Pyro Clock of Destiny", p);
  for (const x of p.items) {
    assert.equal(x.source, "From The Wicked Avatar");
    assert.ok(
      byId.get(avatar).desc.includes(words(x.text)),
      "the other card's own words: " + x.text,
    );
  }
  const q = prompt(pyro, [sword * 16, sword * 16 + 1]);
  explained("Pyro Clock of Destiny (no strings)", q);
  for (const x of q.items) {
    assert.equal(x.head, "Lightforce Sword");
    assert.equal(x.source, "");
    assert.ok(byId.get(sword).desc.includes(words(x.text)));
  }
}

// ---- 2. Bullets, word for word
const shown = (name) => report.filter(([n]) => n === name).map(([, p]) => p);
const bulletsOf = (name) =>
  bulletParts(byId.get(byName.get(name)).desc).bullets;
for (const [name, p] of report) {
  const b = bulletParts(byId.get(byName.get(name)).desc);
  if (!b) continue;
  for (const x of p.items)
    if (x.text)
      for (const piece of words(x.text).split("\n"))
        assert.ok(
          b.bullets.some((t) => piece.startsWith(t)),
          `${name}: "${piece}" is one of its bullets`,
        );
}
{
  const [meanae] = shown("Dark Scorpion - Meanae the Thorn"),
    b = bulletsOf("Dark Scorpion - Meanae the Thorn");
  assert.equal(words(meanae.items[0].text), b[0], "Search = from the Deck");
  assert.equal(
    words(meanae.items[1].text),
    b[1],
    "from the GY = the Graveyard bullet",
  );
}
{
  const half = shown("Half or Nothing"),
    b = bulletsOf("Half or Nothing");
  const alone = half.find((p) => p.items.length === 1);
  assert.equal(
    words(alone.items[0].text),
    b[1],
    '"End the Battle Phase" alone is its own bullet',
  );
  const both = half.find((p) => p.items.length === 2);
  assert.deepEqual(
    both.items.map((x) => words(x.text)),
    b,
  );
}
{
  const [kunai] = shown("Kunai with Chain"),
    b = bulletsOf("Kunai with Chain");
  assert.equal(
    words(kunai.items[2].text),
    b.join("\n"),
    '"both" shows both bullets',
  );
  assert.match(kunai.context, /1 or both/);
}
{
  const [necklace] = shown("Necklace of Command");
  assert.ok(
    necklace.items.every((x) => !/\bOR$/.test(x.text)),
    "no stray OR",
  );
}
{
  const [mausoleum] = shown("Mausoleum of the Emperor");
  assert.ok(
    mausoleum.items.every((x) =>
      x.text.endsWith("(This is their one Normal Summon/Set for that turn.)"),
    ),
    "the note goes with each bullet",
  );
}
// Choices inside one effect: that effect, once, above the options.
{
  const chick = shown("Dark Scorpion - Chick the Yellow").find((p) =>
    p.items[0].head.includes("top of the Deck"),
  );
  assert.equal(
    words(chick.context),
    bulletsOf("Dark Scorpion - Chick the Yellow")[1],
  );
  assert.ok(chick.items.every((x) => !x.text));
}
// No bullets: the whole text above the options (7 Completed's ATK or DEF).
{
  const [seven] = shown("7 Completed");
  assert.equal(
    words(seven.context),
    byId.get(byName.get("7 Completed")).desc.trim(),
  );
  assert.deepEqual(
    seven.items.map((x) => x.head),
    ["Gain 700 ATK", "Gain 700 DEF"],
  );
}

// ---- 3. The randomizer's copied blocks ask with strings that exist (their card text is the randomized card's own).
{
  const lua = fs.readFileSync(
    path.join(ROOT, "data", "randomizer", "randomizer.lua"),
    "utf8",
  );
  let n = 0;
  const rtext = Object.fromEntries(
    [
      ...(lua.match(/R\.Text=\{([^}]*)\}/)?.[1] || "").matchAll(/(\w+)=(\d+)/g),
    ].map((m) => [m[1], Number(m[2])]),
  );
  for (const call of lua.matchAll(/Duel\.SelectOption\(/g)) {
    for (const arg of callArgs(lua, call.index + call[0].length - 1).slice(1)) {
      let v = null,
        m = arg.match(/^R\.Text\.(\w+)$/);
      if (m) v = rtext[m[1]];
      else {
        const x = options(arg, 0, "");
        if (x) v = x[0];
        else continue;
      }
      assert.ok(v, `randomizer.lua: ${arg} has a string id`);
      n++;
      assert.ok(
        String(engine.description(v) || "").trim(),
        `randomizer.lua: option ${arg} (${v}) has a string`,
      );
    }
  }
  assert.ok(n >= 30, `randomizer option strings checked (${n})`);
}

// ---- 4. Translations: German bullets when they line up; the English ones otherwise.
localCards = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data", "i18n", "cards", "de.json"), "utf8"),
);
{
  const cliff = byName.get("Dark Scorpion - Cliff the Trap Remover"),
    p = prompt(cliff, [cliff * 16 + 1, cliff * 16 + 2]);
  assert.ok(
    p.items[0].text.startsWith("Wähle 1 Zauber/Falle"),
    "German bullet 1: " + p.items[0].text,
  );
  assert.ok(
    p.items[1].text.startsWith("Lege die obersten 2"),
    "German bullet 2",
  );
  assert.ok(p.context.startsWith("Wenn diese Karte"), "German intro");
}
{
  const kunai = byName.get("Kunai with Chain"),
    p = prompt(kunai, [kunai * 16 + 1, kunai * 16 + 2, kunai * 16 + 3]);
  assert.ok(
    p.items[1].text.endsWith("Es erhält 500 ATK."),
    "a translation's own line after the last bullet stays with it: " +
      p.items[1].text,
  );
}
{
  const seven = byName.get("7 Completed"),
    p = prompt(seven, [seven * 16, seven * 16 + 1]);
  assert.equal(p.context, localCards[seven][1].trim(), "the whole German text");
}
localCards = null;

// ---- 5. Real duels: the prompt appears with its resolving card known.
function playTo(deck, want) {
  engine.start(
    deck,
    Array(40).fill(byName.get("Mystical Elf")),
    8000,
    8000,
    5,
    7,
    [],
    [],
    "-- SHADOW_RUN_RNG 2",
    5,
  );
  for (let i = 0; i < 300 && !engine.finished; i++) {
    const m = engine.pending;
    if (!m) break;
    if (m.player === 0 && m.type === M.SELECT_OPTION) return m;
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      const a = m.activates.findIndex(
        (x) => x.code === want && x.location === L.HAND,
      );
      engine.respond(
        a >= 0
          ? { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: a }
          : { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null },
      );
      continue;
    }
    engine.respond(engine.auto(m));
  }
  throw Error("no option question: " + engine.errors.slice(0, 2).join(" / "));
}
for (const [name, count] of [
  ["Poison of the Old Man", 2],
  ["Reversal Quiz", 3],
]) {
  const code = byName.get(name),
    m = playTo(Array(40).fill(code), code);
  assert.equal(m.options.length, count, name);
  const resolving = Number(engine.resolvingChain || engine.effect?.code);
  assert.equal(
    resolving,
    code,
    `${name}: the resolving card is known at its question`,
  );
  const p = prompt(resolving, m.options);
  explained(name, p);
  report.push([name + " (duel)", p]);
}

// ---- 6. Randomized cards with two effects.
for (const d of dealt) {
  const c = d.card,
    code = c.id,
    texts = c.randomized.effect_texts.map((t) => t[0]);
  assert.equal(texts.length, 2, c.name + " has two effects");
  engine.start(
    Array(40).fill(byName.get("Giant Soldier of Stone")),
    Array(40).fill(byName.get("Blue-Eyes White Dragon")),
    8000,
    8000,
    5,
    7,
    [],
    [],
    "-- SHADOW_RUN_RNG 2",
    5,
  );
  engine.core.duelNewCard(engine.h, {
    code,
    team: 0,
    duelist: 0,
    controller: 0,
    location: L.MZONE,
    sequence: 0,
    position: 1,
  });
  let m = null;
  for (let i = 0; i < 400 && !engine.finished && engine.turn < 6; i++) {
    const p = engine.pending;
    if (!p) break;
    if (p.player === 0 && p.type === M.SELECT_OPTION) {
      m = p;
      break;
    }
    if (p.player === 0 && p.type === M.SELECT_IDLECMD) {
      // Its second effect (the choice) is the activation that uses the card's own string 2.
      const k = p.activates.findIndex(
        (a) =>
          a.code === code && engine.description(a.description) === c.strings[2],
      );
      engine.respond(
        k >= 0
          ? { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: k }
          : { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null },
      );
      continue;
    }
    if (p.player === 1 && p.type === M.SELECT_IDLECMD) {
      engine.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      continue;
    }
    engine.respond(engine.auto(p));
  }
  assert.ok(
    m,
    `${c.name}: its option question came (${engine.errors.slice(0, 2).join(" / ")})`,
  );
  assert.equal(
    Number(engine.resolvingChain || engine.forcedSource || engine.effect?.code),
    code,
    `${c.name}: the prompt knows the card`,
  );
  const info = ui.optionInfo(m),
    items = info.items.map((x, i) => ui.optionLabel(x, i));
  explained(c.name, {
    items: info.items.map((x) => ({ ...x, text: x.text || "" })),
    context: info.context,
  });
  assert.equal(
    info.context,
    texts[1],
    `${c.name}: the choice's own effect above the options, not the whole card or the other effect`,
  );
  assert.ok(
    !info.context.includes("700 ATK"),
    c.name + ": not its +ATK effect",
  );
  report.push([
    c.name + " (randomized)",
    { items: info.items, context: info.context },
  ]);
}
{
  const peek = dealt[1].card,
    maharaghi = byId.get(byName.get("Maharaghi"));
  const [, p] = report.find(([n]) => n === peek.name + " (randomized)");
  assert.ok(
    !p.context.includes(maharaghi.desc.slice(0, 40)),
    "not the real Maharaghi text it borrows its option words from",
  );
  assert.deepEqual(
    p.items.map((x) => x.head),
    ["Return to top of deck", "Return to bottom of deck"],
  );
}

for (const [name, p] of report.filter(([n]) =>
  [
    "Dark Scorpion - Meanae the Thorn",
    "Kunai with Chain",
    "Reversal Quiz (duel)",
    "Poison of the Old Man (duel)",
    "Dec10 Pyramid Pair (randomized)",
    "Dec10 Draw Peek Pair (randomized)",
  ].includes(n),
))
  console.log(
    " ",
    name + ":",
    p.items
      .map(
        (x) =>
          `[${x.head}] ${words(x.text).replace(/\n/g, " / ") || "(context)"}`,
      )
      .join("  ||  "),
  );
console.log(
  `PASS effect option texts: ${calls} option lists in ${new Set(report.map(([n]) => n)).size} cards' scripts each show what every option does (own bullet or the effect above), Pyro Clock names the other card, randomizer strings exist, German bullets line up, real duels know the resolving card, randomized two-effect cards show their choice's own effect`,
);
