// The deck builder screen ("Build your deck") made editable by code mods (user, Dec 12: "make it possible to edit various
// things in the deckbuilder screen with the modmaker, for example adding new buttons, sorting options, sections, etc.
// Allow for code injection only there ... as in only make it editable with code"). A trusted mod's code/deck-builder.js
// gets only `db`, nothing else of the game:
//   export default function deckBuilder(db) {
//     db.addButton({id, label, title, onClick(ctx)})                 a button in the filter row
//     db.addSort({id, label, compare(a, b, ctx)})                     a Sort option; a, b are cards; < 0 puts a first
//     db.addTab({id, label, filter(card, ctx)})                       a tab beside All ... Extra Deck; true keeps a card
//     db.addSection({id, title, where: 'top' | 'bottom', render(root, ctx)})
//                                                                    a panel above the filters or below the cards;
//                                                                    drawn again after every change to the deck
//   }
// A card: {index, id, name, desc, kind ('Monster' | 'Spell' | 'Trap'), extra, level, atk, def, race, attribute,
//          archetypes (set codes), type (EDOPro type bits), inDeck}
// ctx: {mod: {id, name}, cards() every card of the collection, deck() the cards in the deck, run: {lp, coins, round,
//       duelist}, readOnly (a fixed deck), add(index), remove(index) (as the player's own taps: the deck rules still
//       apply), toast(text), redraw()}
// A mistake in a mod's code shows a toast once and the screen goes on without that part.
const items = { button: [], sort: [], tab: [], section: [] };
const ID = /^[a-z0-9][\w-]{0,39}$/i;
let host = null;
const failed = new Set();

// mobile.js: {view(index) -> card, pool() -> indices, deck() -> indices, info() -> run, readOnly(), toggle(list),
// toast(text), redraw()}.
export function setDeckBuilderHost(h) {
  host = h;
}
export const hasDeckAddons = () =>
  items.button.length +
    items.sort.length +
    items.tab.length +
    items.section.length >
  0;
export const isModDeckKey = (key) =>
  typeof key === "string" && key.startsWith("mod:");

function oops(item, what, error) {
  console.error("Mod deck builder", item.key, error);
  if (failed.has(item.key + what)) return;
  failed.add(item.key + what);
  host?.toast(
    `${item.mod.name}: its deck builder ${what} failed (${error?.message || error}).`,
  );
}
function ctxFor(item) {
  const h = host;
  return {
    mod: { ...item.mod },
    cards: () => h.pool().map((i) => h.view(i)),
    deck: () => h.deck().map((i) => h.view(i)),
    get run() {
      return h.info();
    },
    get readOnly() {
      return h.readOnly();
    },
    add: (index) => {
      const i = Number(index);
      if (!h.deck().includes(i)) return h.toggle([i]);
    },
    remove: (index) => {
      const i = Number(index);
      if (h.deck().includes(i)) return h.toggle([i]);
    },
    toast: (text) => h.toast(String(text).slice(0, 300)),
    redraw: () => h.redraw(),
  };
}

// What code/deck-builder.js gets.
function api(mod) {
  const add = (kind, def, needs) => {
    if (!def || typeof def !== "object" || !ID.test(String(def.id || "")))
      throw Error(
        `db.add${kind[0].toUpperCase() + kind.slice(1)} needs an id (letters, digits, - or _)`,
      );
    if (typeof def[needs] !== "function")
      throw Error(`${kind} "${def.id}" needs ${needs}()`);
    const key = `mod:${mod.id}:${def.id}`,
      list = items[kind],
      old = list.findIndex((x) => x.key === key);
    const item = {
      ...def,
      key,
      mod,
      label: String(def.label || def.title || def.id).slice(0, 40),
      title: String(def.title || "").slice(0, 80),
      where: def.where === "bottom" ? "bottom" : "top",
    };
    if (old >= 0) list[old] = item;
    else list.push(item);
  };
  return Object.freeze({
    addButton: (def) => add("button", def, "onClick"),
    addSort: (def) => add("sort", def, "compare"),
    addTab: (def) => add("tab", def, "filter"),
    addSection: (def) => add("section", def, "render"),
  });
}
// The trusted mods' code/deck-builder.js files (mod-loader.js deckBuilderCode), in load order. Returns the problems.
export async function startDeckBuilderMods(list) {
  const problems = [];
  for (const { mod, url } of list) {
    const info = { id: mod.id, name: mod.manifest?.name || mod.id };
    try {
      const module = await import(url);
      if (typeof module.default !== "function")
        throw Error("code/deck-builder.js must export a default function");
      await module.default(api(info));
    } catch (error) {
      console.error(error);
      problems.push(
        `${info.name}: its deck builder code failed (${error.message}).`,
      );
    }
  }
  return problems;
}

// ---- The screen (mobile.js renderDraft) -------------------------------------------------------------------------------
// The tabs as data, for the frame box's grid (deck-bar.js).
export const modDeckTabList = () =>
  items.tab.map((t) => ({ key: t.key, label: t.label, title: t.title }));
export const modDeckTabs = (active, esc) =>
  items.tab
    .map(
      (t) =>
        `<button data-draft-tab="${esc(t.key)}" class="mod-deck-tab ${active === t.key ? "active" : ""}"${t.title ? ` title="${esc(t.title)}"` : ""}>${esc(t.label)}</button>`,
    )
    .join("");
export const modDeckSorts = (current, esc) =>
  items.sort
    .map(
      (s) =>
        `<option value="${esc(s.key)}" ${current === s.key ? "selected" : ""}>${esc(s.label)}</option>`,
    )
    .join("");
export const modDeckButtons = (esc) =>
  items.button
    .map(
      (b) =>
        `<button class="mod-deck-button" data-mod-deck-button="${esc(b.key)}"${b.title ? ` title="${esc(b.title)}"` : ""}>${esc(b.label)}</button>`,
    )
    .join("");
export const modDeckSections = (where, esc) =>
  items.section
    .filter((s) => s.where === where)
    .map(
      (s) =>
        `<section class="mod-deck-section" data-mod-deck-section="${esc(s.key)}">${s.title ? `<h3>${esc(s.title)}</h3>` : ""}<div class="mod-deck-section-body"></div></section>`,
    )
    .join("");

// Draws every section's body (after renderDraft, and again when the deck changes: updateDraft).
export function drawModDeckSections(root) {
  if (!items.section.length || !host || !root) return;
  for (const el of root.querySelectorAll("[data-mod-deck-section]")) {
    const item = items.section.find((s) => s.key === el.dataset.modDeckSection),
      body = el.querySelector(".mod-deck-section-body");
    if (!item || !body) continue;
    try {
      body.textContent = "";
      item.render(body, ctxFor(item));
    } catch (error) {
      body.textContent = "";
      oops(item, "section", error);
    }
  }
}
// Pool indices kept by a mod tab (null when key is no mod tab or it failed).
export function modDeckFilter(key, indices) {
  const item = items.tab.find((t) => t.key === key);
  if (!item || !host) return null;
  const ctx = ctxFor(item);
  try {
    return indices.filter((i) => !!item.filter(host.view(i), ctx));
  } catch (error) {
    oops(item, "tab", error);
    return null;
  }
}
// Pool indices in a mod sort's order (null when key is no mod sort or it failed). Ties keep the incoming order.
export function modDeckSort(key, indices) {
  const item = items.sort.find((s) => s.key === key);
  if (!item || !host) return null;
  const ctx = ctxFor(item),
    views = new Map(indices.map((i) => [i, host.view(i)])),
    pos = new Map(indices.map((i, n) => [i, n]));
  try {
    return [...indices].sort(
      (a, b) =>
        Number(item.compare(views.get(a), views.get(b), ctx)) ||
        pos.get(a) - pos.get(b),
    );
  } catch (error) {
    oops(item, "sort", error);
    return null;
  }
}
export async function runModDeckButton(key) {
  const item = items.button.find((b) => b.key === key);
  if (!item || !host) return;
  try {
    await item.onClick(ctxFor(item));
  } catch (error) {
    oops(item, "button", error);
  }
}
