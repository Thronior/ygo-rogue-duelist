// Dependencies (ChaoticMaelstrom and CrazinAsian on Discord, #51/58; user, Dec 19: "for the mod maker, allow to load
// "dependencies" which allows you to import another mod into your mod so you can work on top of that but its files are
// in a second tab so they don't interfere with your main work tab").
// A dependency is another mod's ZIP, kept as it is on this device next to the project (IndexedDB "ygo-mod-maker",
// key "deps"), never mixed into the mod's own files and never exported with it. Its id goes in mod.json "requires", so
// the game loads it first and turns it on with this mod. Its cards join the Maker's card list like the game's own (card
// pickers, decks, packs, block card boxes, checks), its archetypes the archetype list, and "Test in game" sends it along
// (the game's mod-test.js loads it for the test without installing it). Its relics, packs, curses, duelists and shop
// categories join the Maker's lists too (dep-lists.js), and its menus the menu lists. The Dependencies page shows each one in a tab
// of its own, read-only.
import { readZip } from "./lib/mod-zip.js";
import { inspectMod, readJSON } from "./lib/mod-format.js";
import { project, saveSoon } from "./store.js";
import {
  addedToCard,
  archetypeCode,
  archetypeCodeProblem,
  cardArchetypes,
  isCode,
  parseArchetypeCode,
  setArchetypeRows,
} from "./archetypes.js";
import { depLists, withRows } from "./dep-lists.js";
import { relicText } from "./blocks-editor.js";

const MAX = 10;
// The Maker's other lists a dependency adds rows to (dep-lists.js), and what names a row in each.
const LISTS = {
  relics: "key",
  packs: "id",
  curses: "key",
  characters: "id",
  opponents: "id",
};
let game = null,
  baseLists = null,
  baseCategories = null,
  baseCards = null,
  baseArchetypes = null;
// [{id, name, version, author, zip: Uint8Array, files: Map(path -> bytes), cards: [card]}], in the order they were added.
export const deps = [];
const db = () =>
  new Promise((resolve, reject) => {
    const r = indexedDB.open("ygo-mod-maker", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("projects");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
async function store(value) {
  const d = await db();
  await new Promise((resolve, reject) => {
    const tx = d.transaction("projects", "readwrite");
    tx.objectStore("projects").put(value, "deps");
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  d.close();
}
async function stored() {
  const d = await db();
  const v = await new Promise((resolve, reject) => {
    const q = d.transaction("projects").objectStore("projects").get("deps");
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
  d.close();
  return Array.isArray(v) ? v : [];
}

async function open(zip) {
  const files = await readZip(zip, { blobs: false }),
    info = await inspectMod(files),
    cardsFile = readJSON(files, "cards/cards.json"),
    cards = cardsFile?.add;
  const m = info.manifest;
  return {
    id: m.id,
    name: m.name,
    version: m.version,
    author: m.author,
    requires: m.requires || [],
    zip,
    files,
    code: info.code,
    cards: Array.isArray(cards) ? cards.filter((c) => c && Number(c.id)) : [],
    changes: Object.entries(cardsFile?.change || {}),
  };
}
// The dependencies' relics, packs, curses, duelists, opponents and shop categories in the Maker's game data.
function applyLists() {
  baseLists ??= Object.fromEntries(
    Object.keys(LISTS).map((name) => [name, game[name] || []]),
  );
  baseCategories ??= game.shop?.categories || [];
  const added = deps.map((d) =>
    depLists((path) => readJSON(d.files, path), relicText),
  );
  for (const [name, id] of Object.entries(LISTS))
    game[name] = withRows(
      baseLists[name],
      added.flatMap((lists) => lists[name]),
      id,
    );
  if (game.shop)
    game.shop.categories = withRows(
      baseCategories,
      added.flatMap((lists) => lists.categories),
      "key",
    );
}
// The dependencies' menus as [["<mod ID>:<menu ID>", label]]: the game opens another mod's menu by that name.
export const depMenus = () =>
  deps.flatMap((d) =>
    Object.entries(readJSON(d.files, "menus.json")?.menus || {})
      .filter(([id]) => !id.startsWith("_"))
      .map(([id, menu]) => [
        `${d.id}:${id}`,
        `${menu?.title || id} (${d.name})`,
      ]),
  );
export const isDepMenu = (name) => depMenus().some(([id]) => id === name);
// A dependency's own text file, such as relics/<key>.lua; null when none has it.
export function depText(path) {
  const bytes = deps.map((d) => d.files.get(path)).find(Boolean);
  return bytes ? new TextDecoder().decode(bytes) : null;
}
// The dependencies' cards and archetypes in the Maker's game data, after the game's own (game.cards rows:
// [id, name, type, race, attribute, level, atk, def, desc]).
function apply() {
  if (!game) return;
  baseCards ??= game.cards;
  baseArchetypes ??= game.archetypes || [];
  setArchetypeRows(baseArchetypes); // name-made codes come from EDOPro's rows alone, as in the game
  archetypeCards = null;
  const own = new Set(baseCards.map((c) => c[0])),
    rows = [...baseCards],
    arch = [...baseArchetypes],
    names = new Set(arch.map((r) => String(r[1]).toLowerCase()));
  for (const d of deps) {
    for (const c of d.cards) {
      const id = Number(c.id);
      if (own.has(id)) continue;
      own.add(id);
      rows.push([
        id,
        String(c.name || id),
        c.type || "Effect Monster",
        c.race || "",
        c.attribute || "",
        Number(c.level) || 0,
        Number(c.atk) || 0,
        Number(c.defense ?? c.def) || 0,
        String(c.desc || ""),
      ]);
    }
    const file = readJSON(d.files, "cards/cards.json") || {},
      add = (name, code) => {
        const n = String(name ?? "").trim();
        if (n && !names.has(n.toLowerCase())) {
          names.add(n.toLowerCase());
          const given = code && !archetypeCodeProblem(code);
          arch.push([given ? code : archetypeCode(n), n, 1, d.name, given]);
        }
      };
    for (const e of Array.isArray(file.archetypes) ? file.archetypes : [])
      typeof e === "string"
        ? add(e)
        : e &&
          typeof e === "object" &&
          add(e.name, parseArchetypeCode(e.code) ?? undefined);
    for (const [, change] of d.changes)
      for (const a of Array.isArray(change?.archetypes)
        ? change.archetypes
        : [])
        if (typeof a === "string" && !isCode(a)) add(a);
    for (const c of d.cards) {
      for (const a of Array.isArray(c.archetypes) ? c.archetypes : [])
        if (typeof a === "string" && !isCode(a)) add(a);
      const s = String(c.subtype ?? "").trim();
      if (s && !/^(spirit|union|gemini|tuner|flip|toon)$/i.test(s)) add(s);
    }
  }
  game.cards = rows;
  game.archetypes = arch;
  setArchetypeRows(arch);
  applyLists();
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
}
// At start, after the game data and the project (app.js).
export async function loadDeps(data) {
  game = data;
  deps.length = 0;
  for (const s of await stored().catch(() => []))
    try {
      deps.push(await open(s.zip));
    } catch (error) {
      console.warn("Dependency", s.name, error);
    }
  apply();
}
const keep = () =>
  store(deps.map((d) => ({ id: d.id, name: d.name, zip: d.zip })));
const requires = () => {
  const m = (project.files["mod.json"] ??= {});
  return (m.requires = Array.isArray(m.requires) ? m.requires : []);
};
// A mod ZIP as a dependency: a newer copy of one replaces it. Returns the dependency.
export async function addDependency(blob) {
  const zip = new Uint8Array(await blob.arrayBuffer()),
    d = await open(zip);
  if (d.id === project.files["mod.json"]?.id)
    throw Error(
      `"${d.name}" has this mod's own ID (${d.id}): open it with Open… to work on it, or give your mod another ID on the Mod info page.`,
    );
  const at = deps.findIndex((x) => x.id === d.id);
  if (at < 0 && deps.length >= MAX)
    throw Error(`A mod can have ${MAX} dependencies at most.`);
  if (at >= 0) deps[at] = d;
  else deps.push(d);
  const r = requires();
  if (!r.includes(d.id)) r.push(d.id);
  await keep();
  apply();
  saveSoon();
  return d;
}
// Takes a dependency out, and out of "requires". Returns an undo.
export async function removeDependency(id) {
  const at = deps.findIndex((d) => d.id === id);
  if (at < 0) return () => {};
  const [d] = deps.splice(at, 1),
    r = requires(),
    was = r.indexOf(id);
  if (was >= 0) r.splice(was, 1);
  await keep();
  apply();
  saveSoon();
  return async () => {
    deps.splice(Math.min(at, deps.length), 0, d);
    if (was >= 0 && !requires().includes(id)) requires().splice(was, 0, id);
    await keep();
    apply();
    saveSoon();
  };
}
// For "Test in game": the ZIPs of the dependencies this mod requires (copies: postMessage hands them over).
export const dependencyZips = () =>
  deps
    .filter((d) => requires().includes(d.id))
    .map((d) => d.zip.slice().buffer);
// The dependencies' cards in each archetype, and the game cards they put in one: Map(set code -> Set of card IDs).
let archetypeCards = null;
export function depArchetypeCards() {
  if (archetypeCards) return archetypeCards;
  archetypeCards = new Map();
  const add = (code, id) => {
    if (!archetypeCards.has(code)) archetypeCards.set(code, new Set());
    archetypeCards.get(code).add(Number(id));
  };
  for (const d of deps) {
    for (const card of d.cards)
      for (const { code, dropped } of cardArchetypes(card, []))
        if (!dropped) add(code, card.id);
    for (const [id, change] of d.changes)
      for (const { code } of addedToCard(id, change, []).joined) add(code, id);
  }
  return archetypeCards;
}
const urls = new Map();
// A dependency's own picture (its cards/art/<id>.jpg, a pack's or a duelist's) for the pickers.
export function depAssetURL(path) {
  if (urls.has(path)) return urls.get(path);
  for (const d of deps) {
    const b = d.files.get(path);
    if (b) {
      const url = URL.createObjectURL(
        new Blob([b], {
          type: /\.png$/i.test(path) ? "image/png" : "image/jpeg",
        }),
      );
      urls.set(path, url);
      return url;
    }
  }
  return null;
}
export const isDepCard = (id) =>
  deps.some((d) => d.cards.some((c) => Number(c.id) === Number(id)));
