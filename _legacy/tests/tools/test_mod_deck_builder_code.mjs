// Mods' deck builder code (android/web/mod-deck-builder.js, user Dec 12): the Mod Maker's code/deck-builder.js template
// registers a sort, a tab, a button and a section; broken code only costs its own part.
// runtime/ai/node.exe tools/tests/test_mod_deck_builder_code.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const db = await import(
  pathToFileURL(path.join(root, "android/web/mod-deck-builder.js")).href
);
// The template as the Maker writes it (schemas.js TEMPLATES; that module needs a browser, so it is read as text).
const schemas = readFileSync(path.join(root, "mod-maker/schemas.js"), "utf8");
const template = JSON.parse(
  /'code\/deck-builder\.js':("(?:[^"\\]|\\.)*")\}/.exec(schemas)[1],
);
const url = (src) => "data:text/javascript," + encodeURIComponent(src);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const pool = [
  {
    id: 1,
    name: "Blue-Eyes",
    kind: "Monster",
    race: "Dragon",
    level: 8,
    atk: 3000,
    extra: false,
  },
  {
    id: 2,
    name: "Kuriboh",
    kind: "Monster",
    race: "Fiend",
    level: 1,
    atk: 300,
    extra: false,
  },
  {
    id: 3,
    name: "Pot of Greed",
    kind: "Spell",
    race: "Normal",
    level: 0,
    atk: 0,
    extra: false,
  },
  {
    id: 4,
    name: "Koumori Dragon",
    kind: "Monster",
    race: "Dragon",
    level: 4,
    atk: 1500,
    extra: false,
  },
  {
    id: 5,
    name: "Twin-Headed",
    kind: "Monster",
    race: "Dragon",
    level: 6,
    atk: 2800,
    extra: true,
  },
];
let selected = [0],
  toasts = [],
  readOnly = false;
db.setDeckBuilderHost({
  view: (i) => ({ ...pool[i], index: i, inDeck: selected.includes(i) }),
  pool: () => pool.map((_, i) => i),
  deck: () => [...selected],
  info: () => ({ lp: 8000, coins: 5, round: 1, duelist: "test" }),
  readOnly: () => readOnly,
  toggle: async (list) => {
    for (const i of list)
      selected = selected.includes(i)
        ? selected.filter((x) => x !== i)
        : [...selected, i];
    return true;
  },
  toast: (t) => toasts.push(t),
  redraw: () => {},
});

assert.equal(db.hasDeckAddons(), false);
assert.equal(
  db.modDeckFilter("All", [0, 1]),
  null,
  "no mod tab: the game filters",
);
const problems = await db.startDeckBuilderMods([
  { mod: { id: "demo", manifest: { name: "Demo" } }, url: url(template) },
  {
    mod: { id: "broken", manifest: { name: "Broken" } },
    url: url('export default function(db){db.addSort({id:"x",label:"X"})}'),
  },
  {
    mod: { id: "nodefault", manifest: { name: "No default" } },
    url: url("export const x=1"),
  },
  {
    mod: { id: "oops", manifest: { name: "Oops" } },
    url: url(`export default function(db){
  db.addSort({id:'throws',compare:()=>{throw Error('bad sort')}});
  db.addTab({id:'throws',filter:()=>{throw Error('bad tab')}});
  db.addSection({id:'throws',where:'bottom',render:()=>{throw Error('bad section')}});
  db.addButton({id:'throws',label:'Boom',onClick:()=>{throw Error('bad button')}});
  db.addButton({id:'evil',label:'<img src=x onerror=alert(1)>',onClick(){}});}`),
  },
]);
assert.equal(problems.length, 2, problems.join("\n"));
assert.match(problems[0], /Broken: .*needs compare\(\)/);
assert.match(problems[1], /No default: .*default function/);
assert.ok(db.hasDeckAddons());

// The markup: keys are namespaced per mod; labels are escaped.
const tabs = db.modDeckTabs("mod:demo:level-4", esc),
  sorts = db.modDeckSorts("mod:demo:atk-low", esc),
  buttons = db.modDeckButtons(esc);
assert.match(
  tabs,
  /data-draft-tab="mod:demo:level-4" class="mod-deck-tab active"[^>]*>Level 4 or lower</,
);
assert.match(
  sorts,
  /<option value="mod:demo:atk-low" selected>ATK \(lowest\)<\/option>/,
);
assert.match(
  buttons,
  /data-mod-deck-button="mod:demo:add-dragons" title="Put every Dragon in the deck">\+ Dragons</,
);
assert.ok(!buttons.includes("<img"), "labels are text, not HTML");
assert.equal(
  db.modDeckSections("top", esc).match(/data-mod-deck-section=/g).length,
  1,
);
assert.equal(
  db.modDeckSections("bottom", esc).match(/data-mod-deck-section=/g).length,
  1,
);
assert.ok(db.isModDeckKey("mod:demo:atk-low") && !db.isModDeckKey("ATK"));

// Tab, sort.
assert.deepEqual(db.modDeckFilter("mod:demo:level-4", [0, 1, 2, 3, 4]), [1, 3]);
assert.deepEqual(
  db.modDeckSort("mod:demo:atk-low", [0, 1, 2, 3, 4]),
  [2, 1, 3, 4, 0],
);
assert.deepEqual(db.modDeckSort("mod:demo:atk-low", [3, 0]), [3, 0]);
// A broken sort or tab gives null (the game's order and tab stay) and one toast each, not one per redraw.
assert.equal(db.modDeckSort("mod:oops:throws", [0, 1]), null);
assert.equal(db.modDeckSort("mod:oops:throws", [0, 1]), null);
assert.equal(db.modDeckFilter("mod:oops:throws", [0, 1]), null);
assert.equal(toasts.length, 2, toasts.join("\n"));
assert.match(toasts[0], /Oops: its deck builder sort failed \(bad sort\)/);

// The button: adds the Dragons not in the deck, through the host's toggle (so the game's deck rules apply).
await db.runModDeckButton("mod:demo:add-dragons");
assert.deepEqual([...selected].sort(), [0, 3, 4]);
readOnly = true;
await db.runModDeckButton("mod:demo:add-dragons");
assert.equal(toasts.at(-1), "This deck is read-only.");
readOnly = false;
await db.runModDeckButton("mod:oops:throws");
assert.match(toasts.at(-1), /button failed \(bad button\)/);

// Sections: a tiny DOM stand-in.
const body = () => ({ textContent: "", append() {} });
const sections = [
  { dataset: { modDeckSection: "mod:demo:curve" }, b: body() },
  { dataset: { modDeckSection: "mod:oops:throws" }, b: body() },
].map((s) => ({ ...s, querySelector: () => s.b }));
db.drawModDeckSections({ querySelectorAll: () => sections });
assert.equal(
  sections[0].b.textContent,
  "Level 4: 1 · Level 8: 1",
  "Twin-Headed is Extra Deck, so not in the curve",
);
assert.match(toasts.at(-1), /section failed \(bad section\)/);

// Re-adding with the same id replaces (a mod's code run again), it doesn't double.
await db.startDeckBuilderMods([
  { mod: { id: "demo", manifest: { name: "Demo" } }, url: url(template) },
]);
assert.equal(db.modDeckSorts("", esc).split("mod:demo:atk-low").length - 1, 1);
console.log("PASS test_mod_deck_builder_code");
