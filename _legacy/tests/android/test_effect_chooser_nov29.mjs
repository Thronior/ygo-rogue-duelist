// Effect chooser (Thronior, Discord 2026-11-29): a card with 2+ effects that can be activated shows one Activate, which
// opens a window listing each effect with its own text. Real duels in the engine:
//  1. a Union equipped to its monster (Second Goblin on Giant Orc): unequip and its own position change;
//  2. a randomized card dealt with two once-per-turn effects (randomizer.py);
//  3. a relic-granted effect: Ultimate Gate Combination's Gate Guardian summon on Kazejin ("From <relic>");
//  4. an opponent-turn chain window with two effects of one card opens the same chooser;
//  6. Dragon Lord's Decree on a Dragon with its own condition: one Special Summon, each procedure explained;
//  7. localized card text part by part when it lines up, English otherwise.
// mobile.js's own functions (showCardActions, openEffectChooser, legalCardActions ...) run on a small stand-in DOM.
//   runtime/ai/node.exe android/test_effect_chooser_nov29.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, B, L } from "./web/duel.js";
import {
  effectChoices,
  procedureChoices,
  splitEffects,
} from "./web/effect-chooser.js";
import { systemStrings } from "./web/system-strings.js";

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
const py = (code) =>
  execFileSync(path.join(ROOT, "python", "python.exe"), ["-B", "-c", code], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 << 20,
  });
// A randomized monster dealt with two once-per-turn effects, the way the deal builds one (randomizer._deal_text/_strings).
const dealt = JSON.parse(
  py(`
import json,sys;sys.path.insert(0,'.');sys.path.insert(0,'game');import randomizer as R
E=lambda acts:{'kind':'activated','conds':[],'costs':[],'acts':acts,'limits':[{'k':'opt'}],'others':[]}
effects=[E([{'k':'self_atk_permanent','n':700}]),E([{'k':'move_select','side':'both','zone':'mzone','kind':'monster','faceup':True,'n':1,'to':'toggle','filter':'1 face-up monster on the field'}])]
m=R.MONSTERS
c={'id':R.FIRST_ID+996100,'kind':'monster','slot':'m_main','name':'Nov29 Chooser','name_from':m[0]['id'],'art_from':m[1]['id'],'level':4,'effects':effects,'log':[],
 'frame':'effect','race':'Warrior','attribute':'EARTH','atk':1000,'defense':1000,'atk_from':m[0]['id'],'def_from':m[0]['id'],'data_type':R.TYPE_MONSTER|R.TYPE_EFFECT,
 'type':'Effect Monster','type_line':'[Warrior/Effect]'}
c['parts']={k:effects[0].get(k,[]) for k in R.CATEGORIES};c['desc']=R._deal_text(c);c['strings']=R._strings(c)
print(json.dumps(R.as_game_card(c)))`),
);
data[dealt.card.id] = dealt.card.data;
scripts[`c${dealt.card.id}.lua`] = dealt.script;
// A randomized Level 7 Dragon whose own condition is "You can Special Summon this card from your hand" (Gilasaurus's
// block), for Dragon Lord's Decree: two summoning procedures on one card.
const wyrm = JSON.parse(
  py(`
import json,sys;sys.path.insert(0,'.');sys.path.insert(0,'game');import randomizer as R
effects=[{'kind':'rule','conds':[],'costs':[],'acts':[{'k':'gilasaurus_ss_proc'}],'limits':[],'others':[]}]
m=R.MONSTERS
c={'id':R.FIRST_ID+996200,'kind':'monster','slot':'m_main','name':'Nov29 Wyrm','name_from':m[0]['id'],'art_from':m[1]['id'],'level':7,'effects':effects,'log':[],
 'frame':'effect','race':'Dragon','attribute':'DARK','atk':2400,'defense':2000,'atk_from':m[0]['id'],'def_from':m[0]['id'],'data_type':R.TYPE_MONSTER|R.TYPE_EFFECT,
 'type':'Effect Monster','type_line':'[Dragon/Effect]'}
c['parts']={k:[] for k in R.CATEGORIES};c['parts']['acts']=effects[0]['acts'];c['desc']=R._deal_text(c);c['strings']=R._strings(c)
print(json.dumps(R.as_game_card(c)))`),
);
data[wyrm.card.id] = wyrm.card.data;
scripts[`c${wyrm.card.id}.lua`] = wyrm.script;
const decree = py(
  `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives;print(passives.script({'character':0,'artifacts':['dragon_lords_decree'],'curses':[],'challenge_level':0},telemetry=False))`,
);
const ugc = py(
  `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives;print(passives.script({'character':0,'artifacts':['ultimate_gate_combination'],'curses':[],'challenge_level':0},telemetry=False))`,
);
const allCards = [
    ...meta.cards,
    ...(meta.tokenCards || []),
    dealt.card,
    wyrm.card,
  ],
  byId = new Map(allCards.map((c) => [c.id, c])),
  id = (name) => allCards.find((c) => c.name === name).id;
const engine = await new MobileDuel(allCards).init([data, scripts]);

// ---- mobile.js's functions on a stand-in DOM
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
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.attrs = {};
    this.textContent = "";
    this.className = "";
    this.parent = null;
  }
  append(...xs) {
    for (const x of xs) {
      x.remove?.();
      x.parent = this;
      this.children.push(x);
    }
  }
  prepend(x) {
    x.parent = this;
    this.children.unshift(x);
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
  }
  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((c) => c !== this);
      this.parent = null;
    }
  }
  get offsetWidth() {
    return 300;
  }
  get offsetHeight() {
    return 120;
  }
  get text() {
    return this.textContent || this.children.map((c) => c.text).join(" ");
  }
}
const body = new El("body"),
  document = { createElement: (t) => new El(t), body },
  staged = [];
const pops = () =>
  body.children.filter((c) => c.className.split(" ").includes("action-pop"));
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const env = {
  document,
  engine,
  M,
  R,
  I,
  B,
  L,
  effectChoices,
  procedureChoices,
  systemStrings,
  content: meta,
  busy: false,
  lesson: null,
  state: { settings: {} },
  esc,
  localCardText: () => null,
  tr: (x) => x,
  card: (c) => byId.get(Number(c)),
  setPreview() {},
  inspect() {},
  activationReason: () => "",
  attackReason: () => "",
  greyedActivate() {},
  pageRect: () => ({ left: 300, top: 300, width: 60, height: 80 }),
  pageWidth: () => 900,
  pageHeight: () => 420,
  removeActions: () => pops().forEach((p) => p.remove()),
  promptKey: () => engine.pending,
  stageChoice: (response, label, code, source) =>
    staged.push({ response, label, code, source }),
  offerChain: () => true,
  respond: (r) => engine.respond(r),
  renderDuel() {},
  summonWayChoice: () => false,
};
const line = (start) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, start);
  return src.slice(i, src.indexOf("\n", i));
};
const names = [
  "legalCardActions",
  "reactionChoices",
  "isActivationChoice",
  "activationDescription",
  "chooserContext",
  "effectChooserEntries",
  "procedureOptions",
  "openEffectChooser",
  "showCardActions",
];
// realStage: mobile.js's own stageChoice (it remembers a Special Summon's card for the procedure question).
const makeUI = (realStage = false) => {
  const e = { ...env };
  if (realStage) delete e.stageChoice;
  const all = realStage ? [...names, "stageChoice"] : names;
  return new Function(
    ...Object.keys(e),
    `let summonProcedure=null,stagedChoice=null,reactionGroup=null;${line("const procedureLabel=")}\n${line("const yesNoOption=")}\n${all.map(fn).join("\n")}\nreturn {${all.join(",")},procedureLabel};`,
  )(...Object.values(e));
};
const ui = makeUI();
const click = (b) => b.onclick({ stopPropagation() {} });
const buttons = (pop) => pop.children.filter((c) => c.tagName === "BUTTON");

// Opens the card's action pop: one Activate; its tap opens the chooser. Returns the chooser's entries.
function chooser(player, loc, seq, code, expect) {
  const choices = ui.legalCardActions(player, loc, seq, code),
    acts = choices.filter(ui.isActivationChoice);
  assert.equal(
    acts.length,
    expect,
    `${byId.get(code).name}: ${acts.length} activations (${choices.map((a) => a.label).join(" | ")})`,
  );
  ui.showCardActions(new El("div"), player, loc, seq, code);
  const pop = pops()[0],
    activate = buttons(pop).filter((b) => /^(Activate|Chain)$/.test(b.text));
  assert.equal(
    activate.length,
    1,
    "one Activate: " +
      buttons(pop)
        .map((b) => b.text)
        .join(" | "),
  );
  assert.equal(
    buttons(pop).length,
    choices.length - acts.length + 1,
    "the other actions stay (no Inspect button, user Dec 15)",
  );
  click(activate[0]);
  const box = pops()[0];
  assert.ok(
    box?.className.includes("effect-chooser"),
    "Activate opens the effect chooser",
  );
  const entries = buttons(box).filter((b) => b.className === "effect-choice");
  assert.equal(entries.length, acts.length, "one entry per effect");
  assert.equal(buttons(box).at(-1).text, "Cancel");
  const info = entries.map((b, k) => ({
    response: acts[k].response,
    head: b.children.find((c) => c.tagName === "B")?.text || "",
    source: b.children.find((c) => c.tagName === "SMALL")?.text || "",
    text: b.children.find((c) => c.tagName === "SPAN")?.text || "",
  }));
  for (const x of info) {
    assert.ok(x.head, "every entry has a name");
    assert.ok(
      x.text.length > 20,
      `every entry explains its effect: ${JSON.stringify(x)}`,
    );
  }
  assert.equal(
    new Set(info.map((x) => x.text)).size,
    info.length,
    "each entry explains a different effect: " + JSON.stringify(info),
  );
  // Picking stages that effect's own response, like its old Activate button did.
  staged.length = 0;
  click(entries.at(-1));
  assert.deepEqual(staged[0].response, acts.at(-1).response);
  assert.equal(pops().length, 0, "the window closes");
  return info;
}
// Plays until `ready(m)` holds on one of the player's idle prompts; the opponent only passes.
const idle = (action, index = null) => ({
  type: R.SELECT_IDLECMD,
  action,
  index,
});
function playUntil(ready, step) {
  for (let i = 0; i < 400 && !engine.finished; i++) {
    const m = engine.pending;
    if (!m) break;
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      if (ready(m)) return m;
      engine.respond(step(m) || idle(I.TO_EP));
      continue;
    }
    if (m.player === 1 && m.type === M.SELECT_IDLECMD) {
      engine.respond(idle(I.TO_EP));
      continue;
    }
    if (m.player === 1 && m.type === M.SELECT_BATTLECMD) {
      engine.respond({
        type: R.SELECT_BATTLECMD,
        action: B.TO_EP,
        index: null,
      });
      continue;
    }
    engine.respond(engine.auto(m));
  }
  throw Error(
    "the duel never reached the wanted state: " +
      engine.errors.slice(0, 2).join(" / "),
  );
}
const filler = Array(40).fill(id("Mystical Elf"));
const zoneActs = (m, code, loc) =>
  m.activates.filter((a) => a.code === code && a.location === loc);
let report = [];

// 1. Union: Second Goblin equipped to Giant Orc. Unequip (the Union rule) and "change the equipped monster's battle position".
{
  const orc = id("Giant Orc"),
    goblin = id("Second Goblin");
  engine.start(
    Array.from({ length: 40 }, (_, i) => (i % 2 ? orc : goblin)),
    filler,
    8000,
    8000,
    5,
    11,
    [],
    [],
    "-- SHADOW_RUN_RNG 2",
    5,
  );
  const m = playUntil(
    (m) => zoneActs(m, goblin, L.SZONE).length >= 2,
    (m) => {
      const own = engine.query(0, L.MZONE),
        hasOrc = own.some((c) => c?.code === orc),
        equip = m.activates.findIndex(
          (a) => a.code === goblin && a.location === L.MZONE,
        );
      if (equip >= 0 && hasOrc) return idle(I.SELECT_ACTIVATE, equip);
      const s = m.summons.findIndex((c) => c.code === (hasOrc ? goblin : orc));
      if (s >= 0) return idle(I.SELECT_SUMMON, s);
    },
  );
  const seq = zoneActs(m, goblin, L.SZONE)[0].sequence,
    info = chooser(0, L.SZONE, seq, goblin, 2);
  assert.ok(
    info.some((x) => /unequip/i.test(x.text) && /Special Summon/.test(x.text)),
    "the Union clause: " + JSON.stringify(info),
  );
  assert.ok(
    info.some((x) =>
      /change the equipped monster's battle position/.test(x.text),
    ),
    "its own effect: " + JSON.stringify(info),
  );
  engine.respond(info.find((x) => /unequip/i.test(x.text)).response);
  playUntil(() => true);
  assert.ok(
    engine.query(0, L.MZONE).some((c) => c?.code === goblin),
    "the unequip entry unequips Second Goblin",
  );
  report.push(["Second Goblin", info]);
}

// 2. Randomized card with two once-per-turn effects: each entry is one effect of its generated text.
{
  const code = dealt.card.id;
  engine.start(
    Array(40).fill(code),
    filler,
    8000,
    8000,
    5,
    12,
    [],
    [],
    "-- SHADOW_RUN_RNG 2",
    5,
  );
  const m = playUntil(
    (m) => zoneActs(m, code, L.MZONE).length >= 2,
    (m) => {
      const s = m.summons.findIndex((c) => c.code === code);
      if (s >= 0 && !engine.query(0, L.MZONE).some(Boolean))
        return idle(I.SELECT_SUMMON, s);
    },
  );
  const info = chooser(
    0,
    L.MZONE,
    zoneActs(m, code, L.MZONE)[0].sequence,
    code,
    2,
  );
  const parts = splitEffects(dealt.card.desc)
    .filter((u) => u.activatable)
    .map((u) => u.text);
  assert.deepEqual(
    info.map((x) => x.text).sort(),
    parts.sort(),
    "the generated text, one effect each: " + dealt.card.desc,
  );
  assert.ok(
    info.some((x) => /700 ATK/.test(x.text)) &&
      info.some((x) => /battle position/.test(x.text)),
  );
  // Each effect has its own string (flag Dec 9, 47859d3323: they all shared string 0 and went by their place among the
  // usable effects): the 1st is named by its label, the 2nd ("Activate", generic) shows "Effect 2". The entry that says
  // 700 ATK must be the effect that gives 700 ATK.
  assert.deepEqual(info.map((x) => x.head).sort(), ["Effect 2", "Gain ATK"]);
  const seq = zoneActs(m, code, L.MZONE)[0].sequence,
    before = engine.query(0, L.MZONE)[seq].attack;
  engine.respond(info.find((x) => /700 ATK/.test(x.text)).response);
  playUntil(() => true);
  assert.equal(
    engine.query(0, L.MZONE)[seq].attack,
    before + 700,
    "the 700 ATK entry activates the 700 ATK effect",
  );
  report.push([dealt.card.name, info]);
}

// 3. A relic-granted effect: Ultimate Gate Combination gives Kazejin "Special Summon Gate Guardian from your Deck".
{
  const kazejin = id("Kazejin"),
    gate = id("Gate Guardian");
  engine.start(
    [
      kazejin,
      id("Sanga of the Thunder"),
      id("Suijin"),
      gate,
      gate,
      ...filler.slice(5),
    ],
    filler,
    8000,
    8000,
    3,
    13,
    [],
    [],
    ugc,
    5,
  );
  const m = playUntil(
    (m) => zoneActs(m, kazejin, L.MZONE).length >= 1,
    (m) => {
      // Kazejin is Level 7: two Mystical Elves first (a 3-card hand stays under the hand limit), then its Tribute Summon.
      const field = engine.query(0, L.MZONE).filter(Boolean).length >= 2,
        s = m.summons.findIndex(
          (c) => c.code === (field ? kazejin : id("Mystical Elf")),
        );
      if (s >= 0) return idle(I.SELECT_SUMMON, s);
    },
  );
  const where = zoneActs(m, kazejin, L.MZONE)[0],
    choices = ui.legalCardActions(0, L.MZONE, where.sequence, kazejin),
    acts = choices.filter(ui.isActivationChoice);
  assert.equal(acts.length, 1);
  ui.showCardActions(new El("div"), 0, L.MZONE, where.sequence, kazejin);
  const activate = buttons(pops()[0]).find((b) => b.text === "Activate");
  assert.ok(
    activate && activate.dataset.effectChooser === undefined,
    "one effect keeps its direct Activate",
  );
  staged.length = 0;
  click(activate);
  assert.deepEqual(staged[0].response, acts[0].response);
  const box = ui.openEffectChooser(acts, kazejin, where),
    entry = buttons(box)[0],
    text = entry.children.map((c) => c.text);
  assert.equal(
    text[1],
    "From Ultimate Gate Combination",
    "names the relic: " + text.join(" | "),
  );
  assert.match(
    text[2],
    /Special Summon "Gate Guardian" from your Deck/,
    "the relic sentence that gives it",
  );
  report.push([
    "Kazejin (relic)",
    [{ head: text[0], source: text[1], text: text[2] }],
  ]);
  env.removeActions();
}

// 4. Chain window, opponent's turn: two activations of one card collapse into the same chooser (tap → Activate → window).
{
  const fake = {
    type: M.SELECT_CHAIN,
    player: 0,
    forced: false,
    selects: [
      {
        code: id("Second Goblin"),
        controller: 0,
        location: L.SZONE,
        sequence: 0,
        description: 2n,
      },
      {
        code: id("Second Goblin"),
        controller: 0,
        location: L.SZONE,
        sequence: 0,
        description: (19086954n << 20n) | 2n,
      },
    ],
  };
  const saved = { pending: engine.pending, player: engine.player };
  engine.pending = fake;
  engine.player = 1;
  try {
    const info = chooser(0, L.SZONE, 0, id("Second Goblin"), 2);
    assert.ok(
      info.some(
        (x) => x.head === "Change the equipped monster's battle position",
      ),
      JSON.stringify(info),
    );
    report.push(["chain window", info]);
  } finally {
    engine.pending = saved.pending;
    engine.player = saved.player;
  }
}

// 5. Text splitting on real cards: Union "either ... OR" clauses, bracketed notes kept whole, card-wide limits on each effect.
{
  const y = splitEffects(byId.get(id("Y-Dragon Head")).desc)
    .filter((u) => u.activatable)
    .map((u) => u.text);
  assert.equal(y.length, 2);
  assert.match(y[0], /equip this card to that target/);
  assert.match(y[1], /unequip this card and Special Summon it/);
  const goblin = splitEffects(byId.get(id("Second Goblin")).desc);
  assert.ok(
    goblin.some((u) =>
      /\(1 monster can only be equipped .* destroy this card instead\.\)$/.test(
        u.text,
      ),
    ),
    "a bracketed note stays whole",
  );
  const two = splitEffects(
    'Once per turn: You can draw 1 card. Once per turn: You can gain 500 LP. You can only use each effect of "X" once per turn.',
  );
  assert.equal(two.length, 2);
  assert.ok(
    two.every((u) =>
      u.text.endsWith('You can only use each effect of "X" once per turn.'),
    ),
  );
  // A string from another card, on a card whose script never names it: "From" that card.
  const ctx = {
    code: 1,
    name: (c) => ({ 1: "Host", 2: "Giver" })[c],
    text: (c) =>
      ({
        1: "Once per turn: You can draw 1 card.",
        2: 'Your monsters gain: "Once per turn: You can destroy 1 monster."',
      })[c],
    describe: (d) => (Number(d) === 34 ? "Destroy 1 monster" : ""),
    isSystem: (k) => k in systemStrings,
    hasCard: (c) => c === 1 || c === 2,
    script: () => "",
    relics: [],
  };
  const granted = effectChoices(
    [{ description: 18 }, { description: 34 }],
    ctx,
  );
  assert.equal(granted[1].source, "Giver");
  assert.match(granted[1].text, /destroy 1 monster/);
  assert.equal(granted[0].source, "");
  assert.match(granted[0].text, /draw 1 card/);
}

// 6. Dragon Lord's Decree (the Discord case): the core lists the Dragon once per summoning procedure. The pop shows one
//    Special Summon; it asks the core, whose procedure question then names each condition and its source.
{
  const code = wyrm.card.id,
    ui2 = makeUI(true),
    special = (a) =>
      a.response.type === R.SELECT_IDLECMD &&
      a.response.action === I.SELECT_SPECIAL_SUMMON;
  engine.start(
    Array(40).fill(code),
    filler,
    8000,
    8000,
    5,
    3,
    [],
    [],
    decree,
    5,
  );
  const seq = engine.pending.special_summons.find(
    (c) => c.code === code,
  ).sequence;
  assert.equal(
    ui2.legalCardActions(0, L.HAND, seq, code).filter(special).length,
    2,
    "two procedures listed",
  );
  ui2.showCardActions(new El("div"), 0, L.HAND, seq, code);
  const sp = buttons(pops()[0]).filter((b) => /^Special Summon$/i.test(b.text));
  assert.equal(
    sp.length,
    1,
    "one Special Summon: " +
      buttons(pops()[0])
        .map((b) => b.text)
        .join(" | "),
  );
  click(sp[0]);
  const opt = engine.pending;
  assert.equal(opt?.type, M.SELECT_OPTION, "the core asks which procedure");
  const info = ui2.procedureOptions(opt);
  assert.equal(info?.length, 2, JSON.stringify(info));
  const own = info.find((x) => x.own),
    relic = info.find((x) => !x.own);
  assert.match(
    own.text,
    /You can Special Summon this card from your hand/,
    "its own condition",
  );
  assert.equal(relic.source, "Dragon Lord's Decree");
  assert.match(relic.text, /discard 2 Dragon monsters/);
  assert.match(ui2.procedureLabel(relic), /From Dragon Lord&#39;s Decree/);
  assert.match(ui2.procedureLabel(own), /Its own condition/);
  // The Decree entry is the Decree: it discards 2 Dragons.
  engine.respond({ type: R.SELECT_OPTION, index: info.indexOf(relic) });
  playUntil(() => true);
  assert.equal(
    engine.query(0, L.GRAVE).filter(Boolean).length,
    2,
    "Decree discarded 2 Dragons",
  );
  assert.ok(engine.query(0, L.MZONE).some((c) => c?.code === code));
  // Its own condition costs nothing.
  engine.start(
    Array(40).fill(code),
    filler,
    8000,
    8000,
    5,
    3,
    [],
    [],
    decree,
    5,
  );
  ui2.showCardActions(new El("div"), 0, L.HAND, seq, code);
  click(buttons(pops()[0]).find((b) => /^Special Summon$/i.test(b.text)));
  const again = ui2.procedureOptions(engine.pending);
  engine.respond({
    type: R.SELECT_OPTION,
    index: again.findIndex((x) => x.own),
  });
  playUntil(() => true);
  assert.equal(
    engine.query(0, L.GRAVE).filter(Boolean).length,
    0,
    "its own condition discards nothing",
  );
  // An unrelated option prompt later is left alone.
  assert.equal(
    ui2.procedureOptions({
      type: M.SELECT_OPTION,
      player: 0,
      options: [1n, 2n],
    }),
    null,
  );
  report.push([
    "Nov29 Wyrm (Decree)",
    info.map((x) => ({
      head: "Special Summon",
      source: x.own ? "Its own condition" : "From " + x.source,
      text: x.text,
    })),
  ]);
}

// 7. Other languages: the localized card text, part by part, when it splits into as many parts; English otherwise.
{
  const base = {
    code: 1,
    name: () => "X",
    text: () =>
      "Once per turn: You can draw 1 card. Once per turn: You can gain 500 LP.",
    describe: () => "",
    isSystem: (k) => k in systemStrings,
    hasCard: () => true,
    script: () => "",
    relics: [],
  };
  const de = effectChoices([{ description: 16 }, { description: 17 }], {
    ...base,
    localText: () =>
      "Einmal pro Spielzug: Du kannst 1 Karte ziehen. Einmal pro Spielzug: Du kannst 500 LP erhalten.",
  });
  assert.deepEqual(
    de.map((x) => x.text),
    [
      "Einmal pro Spielzug: Du kannst 1 Karte ziehen.",
      "Einmal pro Spielzug: Du kannst 500 LP erhalten.",
    ],
  );
  const ja = effectChoices([{ description: 16 }, { description: 17 }], {
    ...base,
    localText: () =>
      "①１ターンに１度、１枚ドローできる。②１ターンに１度、５００ＬＰ回復できる。",
  });
  assert.equal(ja.length, 2);
  assert.ok(
    ja[0].text.startsWith("①") && ja[1].text.startsWith("②"),
    JSON.stringify(ja),
  );
  const odd = effectChoices([{ description: 16 }, { description: 17 }], {
    ...base,
    localText: () => "Ein einziger Satz.",
  });
  assert.deepEqual(
    odd.map((x) => x.text),
    [
      "Once per turn: You can draw 1 card.",
      "Once per turn: You can gain 500 LP.",
    ],
    "falls back to English",
  );
  // How often real localized texts line up (information only).
  const bundle =
    JSON.parse(fs.readFileSync(path.join(WEB, "i18n", "de.json"), "utf8"))
      .cards || {};
  let multi = 0,
    same = 0;
  for (const c of meta.cards) {
    const en = splitEffects(c.desc, { spellTrap: !(c.data.type & 1) });
    if (en.filter((u) => u.activatable).length < 2 || !bundle[c.id]?.[1])
      continue;
    multi++;
    if (
      splitEffects(bundle[c.id][1], { spellTrap: !(c.data.type & 1) })
        .length === en.length
    )
      same++;
  }
  console.log(
    `  German card texts that line up with the English parts: ${same} of ${multi} cards with 2+ effects`,
  );
}

engine.destroy?.();
for (const [name, info] of report)
  console.log(
    `  ${name}: ${info.map((x) => `[${x.head}${x.source ? " · " + x.source : ""}] ${x.text.slice(0, 90)}`).join("  ||  ")}`,
  );
console.log(
  "PASS effect chooser: one Activate opens the chooser for a Union (Unequip), a randomized card and a chain window; a relic-granted effect names its relic; Dragon Lord's Decree: one Special Summon, each procedure named; localized parts or English",
);
