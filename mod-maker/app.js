// YGO Rogue Duelist Mod Maker: makes mod ZIPs the game's Mod Manager installs (docs/modding/MODDING.md in the game).
// This is the page's entry module (loaded from index.html): it wires the store (project data and saving), the page
// definitions (schemas.js) and the special pages (cards, decks, assets, texts, code, test and export) together.
import {
  project,
  file,
  load,
  save,
  saveSoon,
  onSaved,
  exportZip,
  importZip,
  blank,
  check,
  prune,
  LANGUAGES,
  allLanguages,
  TEXT_FILE,
  renumbered,
  byteSize,
} from "./store.js";
import {
  form,
  onChange,
  el,
  codeEditor,
  reveal,
  isCode,
  LANG,
} from "./form.js";
import {
  EDITORS,
  CATEGORIES,
  TEMPLATES,
  setGame,
  game,
  onSchemaChange,
  setForm,
  setBlockEditor,
  cardId,
  setDeckToast,
  setDuelTester,
  modDecks,
  changedGameDecks,
  migrateStartingPacks,
} from "./schemas.js";
import { drawMissingBoxes } from "./pages/starter-decks.js";
import { testDuelSetup } from "./test-duel.js";
import { setupBlocks, openBlockEditor, relicText } from "./blocks-editor.js";
import {
  testInGame,
  testState,
  onTestChange,
  gameURL,
  setGameURL,
} from "./test-in-game.js";
import {
  renderCards,
  addCard,
  setCardChanged,
  selectCard,
  cardArtURL,
  effectText,
  cardText,
  cardCanvas,
  storeAllCardImages,
  fetchRealPictures,
  fetchRealPicturesSoon,
} from "./card-studio.js";
import { icon } from "./icons.js";
import { installCardPeek, peekable } from "./card-peek.js";
import { ask, toast } from "./ui.js";
import {
  assetURL,
  addAsset,
  removeAsset,
  forgetURLs,
  isImage,
  isAudio,
  FOLDERS,
  squareImage,
} from "./assets.js";
import { renderDeckBuilder } from "./deck-builder.js";
// What each feature does (user, Dec 11): page intros, field help, the guide, search by what a field does.
import { INTROS, SEARCH_EXTRA, helpFor } from "./help.js";
import { watch, withTerms, openGuide } from "./explain.js";
import { setArchetypeRows, setGameSetcodes } from "./archetypes.js";
import { textInputs } from "./translations.js";
import { fillArchetypesSoon } from "./edopro.js";
import { loadDeps } from "./deps.js";
import { renderDependencies } from "./pages/dependencies.js";

// Fixed elements of index.html: #main is where the current page is drawn, #nav the sidebar.
// Most search hits the sidebar lists, and most settings (found by what they do) among them.
const MAX_SEARCH_HITS = 40;
const MAX_SETTING_HITS = 15;
// Shortest search text matched against page intros, and against the help of settings.
const MIN_INTRO_SEARCH_LENGTH = 4;
const MIN_HELP_SEARCH_LENGTH = 3;
// How long a field found by the search stays highlighted.
const FOUND_HIGHLIGHT_MS = 1600;
const main = document.querySelector("#main"),
  nav = document.querySelector("#nav");
watch(main);
// The open page id (from schemas.js CATEGORIES, or home / assets / texts / code / check); it is also kept in the URL hash.
let page = "home";
const PAGES = CATEGORIES.flatMap((category) =>
  category.pages.map((pageDef) => ({ ...pageDef, category: category.title })),
);
// The page definition (schemas.js CATEGORIES) with this id, or undefined.
const pageOf = (id) => PAGES.find((pageDef) => pageDef.id === id);
// Called after every edit: schedules the save to the browser's storage and refreshes the header.
function changed() {
  saveSoon();
  header();
}
onChange(changed);
onSchemaChange(changed);
setForm(form);
setCardChanged(changed);
setDeckToast(toast);

// ---- Header: the mod, "Saved", and the main buttons ------------------------------------------------------------------
function header() {
  const mod = project.files["mod.json"] || {},
    chip = document.querySelector("#mod-chip"),
    url = mod.icon ? assetURL(mod.icon) : null;
  chip.replaceChildren(
    url
      ? el("img", { src: url, alt: "" })
      : el("span", { class: "mod-chip-icon" }, icon("plus")),
    el(
      "span",
      {},
      el("strong", { text: mod.name || "Unnamed mod" }),
      el("small", { text: ` v${mod.version || "?"}` }),
    ),
  );
}
// The project is saved in the browser (IndexedDB, store.js) after each edit; this shows "Saving…", "Saved on this device" or the error.
const saveState = document.querySelector("#save-state");
onSaved((state, error) => {
  saveState.className = "save-state " + state;
  saveState.replaceChildren(
    icon(state === "error" ? "error" : state === "saving" ? "save" : "check"),
    el("span", {
      text:
        state === "saving"
          ? "Saving…"
          : state === "saved"
            ? "Saved on this device"
            : "Not saved: " + (error?.message || "storage is full or blocked"),
    }),
  );
});
document.querySelector("#mod-chip").onclick = () => go("mod");

// ---- Sidebar: search, then the groups of pages -------------------------------------------------------------------------
// The number shown beside a sidebar page: how many things the mod has there (file entries, assets, code files, languages).
const countOf = (id) => {
  if (id === "assets") return Object.keys(project.assets).length;
  if (id === "code")
    return Object.keys(project.text).filter(
      (path) => project.text[path]?.trim() && !path.endsWith(".ydk"),
    ).length;
  if (id === "texts")
    return allLanguages().filter((languageCode) =>
      prune(project.files[`i18n/${languageCode}.json`]),
    ).length;
  const characters = project.files["characters.json"] || {};
  if (id === "duelists")
    return (
      (characters.add || []).filter((character) => character.playable !== false)
        .length + Object.keys(characters.change || {}).length
    );
  if (id === "opponents")
    return (
      (characters.add || []).filter((character) => character.playable === false)
        .length +
      Object.keys(project.text).filter((path) => path.endsWith(".ydk")).length
    );
  const editor = EDITORS.find((candidate) => candidate.id === id);
  if (!editor || id === "mod") return 0;
  const fileData = prune(project.files[editor.file]);
  if (!fileData) return 0;
  if (Array.isArray(fileData)) return fileData.length;
  return Object.entries(fileData).reduce(
    (total, [key, value]) =>
      total +
      (key.startsWith("_")
        ? 0
        : Array.isArray(value)
          ? value.length
          : value && typeof value === "object"
            ? Object.keys(value).length
            : 1),
    0,
  );
};
// The sidebar search text, kept across redraws.
let searchText = "";
// Draws the sidebar: search box, the check (errors/warnings) badge, and the page groups.
function renderNav() {
  const results = check(game),
    errors = results.filter((result) => result.level === "error").length;
  const search = el("input", {
    type: "search",
    id: "nav-search",
    placeholder: "Find anything… (Ctrl+K)",
    "aria-label": "Find a card, relic, duelist or page",
  });
  search.value = searchText;
  search.oninput = () => {
    searchText = search.value;
    const box = nav.querySelector(".nav-groups");
    box.replaceChildren(...navBody(errors));
  };
  nav.replaceChildren(
    el("div", { class: "nav-search" }, icon("search"), search),
    el("div", { class: "nav-groups" }, ...navBody(errors)),
  );
}
// The sidebar below the search box: up to 40 search hits while the box has text, else every page group with its count
// and, on Test & export, the number of errors.
function navBody(errors) {
  const needle = searchText.trim().toLowerCase();
  if (needle) {
    const hits = find(needle);
    return hits.length
      ? hits.slice(0, MAX_SEARCH_HITS).map((hit) =>
          el(
            "button",
            {
              type: "button",
              class: "nav-hit",
              onclick: () => {
                searchText = "";
                hit.open();
              },
            },
            icon(hit.icon),
            el(
              "span",
              {},
              el("strong", { text: hit.title }),
              el("small", { text: hit.where }),
            ),
          ),
        )
      : [el("p", { class: "muted pad", text: "Nothing found." })];
  }
  return CATEGORIES.map((category) =>
    el(
      "div",
      { class: "nav-group" },
      el("div", { class: "nav-title", text: category.title }),
      ...category.pages.map((pageDef) => {
        const count = countOf(pageDef.id),
          bad = pageDef.id === "check" && errors;
        return el(
          "button",
          {
            type: "button",
            class: "nav-page" + (pageDef.id === page ? " active" : ""),
            "aria-current": pageDef.id === page ? "page" : null,
            onclick: () => go(pageDef.id),
          },
          icon(pageDef.icon),
          el("span", { class: "grow", text: pageDef.title }),
          bad
            ? el("span", {
                class: "badge error",
                title: `${errors} error(s)`,
                text: String(errors),
              })
            : count
              ? el("span", { class: "count", text: String(count) })
              : null,
        );
      }),
    ),
  );
}
// Search results for the box: pages and the named things in the mod (cards, relics, duelists...), each with the function that opens it.
function find(needle) {
  const out = [],
    add = (title, where, iconName, open) => {
      if (
        String(title).toLowerCase().includes(needle) ||
        where.toLowerCase().includes(needle)
      )
        out.push({ title, where, icon: iconName, open });
    };
  for (const pageDef of PAGES) {
    const before = out.length;
    add(pageDef.title, pageDef.category, pageDef.icon, () => go(pageDef.id));
    if (
      out.length === before &&
      needle.length >= MIN_INTRO_SEARCH_LENGTH &&
      (INTROS[pageDef.id] || "").toLowerCase().includes(needle)
    )
      out.push({
        title: pageDef.title,
        where: pageDef.category,
        icon: pageDef.icon,
        open: () => go(pageDef.id),
      });
  }
  const files = project.files;
  (files["cards/cards.json"]?.add || []).forEach((card, i) =>
    add(card.name || "New card", `Card ${card.id || ""}`, "card", () => {
      selectCard({ kind: "add", index: i });
      go("cards");
    }),
  );
  for (const id of Object.keys(files["cards/cards.json"]?.change || {}))
    add(
      game.cards.find((row) => row[0] === Number(id))?.[1] || id,
      `Changed card ${id}`,
      "card",
      () => {
        selectCard({ kind: "change", id });
        go("cards");
      },
    );
  // A hit for every row of files[path][key]; opening one reveals that row on its page.
  const item = (path, key, pageId, iconName, label, name) =>
    (files[path]?.[key] || []).forEach((row) =>
      add(name(row), label, iconName, () => {
        reveal(row);
        go(pageId);
      }),
    );
  item(
    "packs.json",
    "add",
    "packs",
    "pack",
    "Pack",
    (pack) => pack.name || pack.id || "Pack",
  );
  item(
    "characters.json",
    "add",
    "duelists",
    "duelist",
    "Duelist",
    (duelist) => duelist.name || duelist.key || "Duelist",
  );
  item(
    "relics.json",
    "add",
    "relics",
    "relic",
    "Relic",
    (relic) => relic.name || relic.key || "Relic",
  );
  item(
    "curses.json",
    "add",
    "curses",
    "curse",
    "Curse",
    (curse) => curse.name || curse.key || "Curse",
  );
  item(
    "achievements.json",
    "add",
    "achievements",
    "trophy",
    "Achievement",
    (achievement) => achievement.name || "Achievement",
  );
  item(
    "events.json",
    "events",
    "events",
    "event",
    "Event",
    (event) => event.on || "Event",
  );
  for (const path of Object.keys(project.text))
    add(path, "Code file", "code", () => {
      codePath = path;
      go("code");
    });
  for (const path of Object.keys(project.assets))
    add(path.split("/").pop(), path, isAudio(path) ? "sound" : "image", () =>
      go("assets"),
    );
  // Settings found by what they do ("heal", "banner", "cpu"...), after the pages and the mod's own things.
  const seen = new Set(out.map((hit) => hit.title + "|" + hit.where));
  let settingHits = 0;
  for (const field of fieldIndex()) {
    if (settingHits >= MAX_SETTING_HITS) break;
    if (!(
      field.label.toLowerCase().includes(needle) ||
      (needle.length >= MIN_HELP_SEARCH_LENGTH && field.words.includes(needle))
    ))
      continue;
    const pageDef = pageOf(field.page);
    if (!pageDef) continue;
    const title = field.label === pageDef.title ? pageDef.title : field.label,
      where =
        field.label === pageDef.title
          ? pageDef.category
          : `${pageDef.title} · setting`,
      key = title + "|" + where;
    if (seen.has(key)) continue;
    seen.add(key);
    settingHits++;
    out.push({
      title,
      where,
      icon: pageDef.icon,
      open: () => {
        go(field.page);
        focusField(field.label);
      },
    });
  }
  return out;
}
// Every labelled field of the page forms, with its hint and help, for the search. Built once.
let fields = null;
function fieldIndex() {
  if (fields) return fields;
  fields = [];
  const walk = (list, page) => {
    if (typeof list === "function")
      try {
        list = list("");
      } catch {
        return;
      }
    for (const field of list || []) {
      if (!field || typeof field !== "object") continue;
      if (field.label && field.type !== "section")
        fields.push({
          label: String(field.label),
          page,
          words: (
            String(field.label) +
            " " +
            helpFor(field.label, page) +
            " " +
            (typeof field.hint === "string" ? field.hint : "")
          ).toLowerCase(),
        });
      if (field.fields) walk(field.fields, page);
    }
  };
  for (const editor of EDITORS) {
    walk(editor.fields, editor.id);
    if (editor.rootMap) walk(editor.rootMap.fields, editor.id);
    if (editor.rootList) walk(editor.rootList.fields, editor.id);
  }
  for (const [words, page, label] of SEARCH_EXTRA)
    fields.push({ label, page, words: words + " " + label.toLowerCase() });
  return fields;
}
// After a jump from the search: the field, opened and in view.
function focusField(label) {
  requestAnimationFrame(() => {
    const labelElement = [
      ...main.querySelectorAll("label,.list-head > strong"),
    ].find(
      (candidate) =>
        (candidate.dataset.text ?? candidate.textContent.trim()) === label,
    );
    if (!labelElement) return;
    for (
      let details = labelElement.closest("details");
      details;
      details = details.parentElement?.closest("details")
    )
      details.open = true;
    const field =
      labelElement.closest(".field") ||
      labelElement.closest("fieldset") ||
      labelElement;
    field.scrollIntoView({ block: "center" });
    field.classList.add("found");
    setTimeout(() => field.classList.remove("found"), FOUND_HIGHLIGHT_MS);
    field
      .querySelector("input,select,textarea")
      ?.focus({ preventScroll: true });
  });
}
// Each page is a browser history entry (#cards, #relics...), so Back and Forward move between pages (Discord feedback,
// 2026-12-08: "you can't go back and forth in pages").
function go(id, { push = true } = {}) {
  if (push && id !== page) history.pushState({ page: id }, "", "#" + id);
  page = id;
  render();
  main.focus({ preventScroll: true });
  scrollTo(0, 0);
}
// The page named in the URL hash (#cards...), or 'home' when the hash names no page.
const hashPage = () => {
  const id = decodeURIComponent(location.hash.slice(1));
  return id === "home" || pageOf(id) ? id : "home";
};
addEventListener("popstate", (e) =>
  go(e.state?.page || hashPage(), { push: false }),
);

// ---- Pages -------------------------------------------------------------------------------------------------------------
// Links between pages that edit related things, by page id.
const SEE_ALSO = {
  cards: ["packs", "texts"],
  packs: ["cards"],
  duelists: ["opponents", "packs"],
  opponents: ["duelists", "run"],
  relics: ["curses", "weights", "code"],
  curses: ["relics", "code"],
  weights: ["relics"],
  run: ["bosses", "levels"],
  bosses: ["run"],
  levels: ["run"],
  achievements: ["run"],
  events: ["menus", "assets"],
  menus: ["events", "assets"],
  layout: ["assets"],
  assets: ["code"],
  texts: ["cards"],
  code: ["assets"],
};

// Redraws the whole current page into #main (every edit that changes structure calls this).
function render() {
  renderNav();
  datalists();
  header();
  // Redraws the page and keeps the scroll position.
  const rerender = () => {
    const y = scrollY;
    render();
    scrollTo(0, y);
  };
  const pageDef = pageOf(page) || pageOf("home");
  main.replaceChildren();
  main.className = page === "cards" ? "wide" : "";
  if (page !== "home")
    main.append(
      el(
        "div",
        { class: "page-head" },
        el("div", { class: "crumbs" }, el("span", { text: pageDef.category })),
        el(
          "h2",
          {},
          icon(pageDef.icon),
          el("span", { text: pageDef.title }),
          el(
            "button",
            {
              type: "button",
              class: "guide-btn",
              title: "Open the guide at this page",
              onclick: () => openGuide(page),
            },
            icon("file"),
            el("span", { text: "Guide" }),
          ),
        ),
        el(
          "p",
          { class: "intro" },
          ...withTerms(INTROS[page] || pageDef.intro || "", pageDef.title),
        ),
        SEE_ALSO[page]
          ? el(
              "div",
              { class: "see-also" },
              el("small", { class: "muted", text: "See also" }),
              ...SEE_ALSO[page].map((id) =>
                el(
                  "button",
                  { type: "button", class: "chip-link", onclick: () => go(id) },
                  icon(pageOf(id).icon),
                  el("span", { text: pageOf(id).title }),
                ),
              ),
            )
          : null,
      ),
    );
  onChange(changed);
  const editor = EDITORS.find((candidate) => candidate.id === page);
  if (editor?.studio) {
    renderCards(main, rerender);
    return;
  }
  if (editor) {
    if (editor.rootMap || editor.rootList) {
      // A file that is one map (bosses.json) or one list (ui/layout.json): edited through a holder object.
      // The holder writes every change back (an added boss rule was lost before: the new entry lived only in the holder).
      const holder = {
        get root() {
          return project.files[editor.file] ?? (editor.rootList ? [] : {});
        },
        set root(value) {
          if (value === undefined) delete project.files[editor.file];
          else project.files[editor.file] = value;
        },
      };
      project.files[editor.file] ??= editor.rootList ? [] : {};
      const spec = editor.rootMap
        ? {
            key: "root",
            label: editor.title,
            icon: editor.icon,
            type: "map",
            ...editor.rootMap,
          }
        : {
            key: "root",
            label: editor.title,
            icon: editor.icon,
            type: "list",
            ...editor.rootList,
          };
      main.append(form([spec], holder, rerender));
    } else main.append(form(editor.fields, file(editor.file), rerender));
    if (editor.extra) main.append(form(editor.extra, {}, rerender));
    return;
  }
  ({
    home: renderHome,
    assets: renderAssets,
    texts: renderTexts,
    code: renderCode,
    check: renderCheck,
    decks: (redraw) => renderDeckBuilder(main, redraw),
    deps: (r) => renderDependencies(main, r),
  })[page](rerender);
}

// Fills the <datalist>s (#lists) that text boxes point to with list="dl-cards", "dl-packs", "dl-relics"...: names and ids of the game's and the mod's cards, packs, relics and so on.
function datalists() {
  const box = document.querySelector("#lists"),
    modCards = (project.files["cards/cards.json"]?.add || []).filter(
      (card) => card.id && card.name,
    );
  const list = (id, values) =>
    el(
      "datalist",
      { id },
      ...values.map((value) => el("option", { value: value })),
    );
  box.replaceChildren(
    list("dl-cards", [
      ...game.cards.map((row) => `${row[1]} (${row[0]})`),
      ...modCards.map((card) => `${card.name} (${card.id})`),
    ]),
    list(
      "dl-card-ids",
      game.cards.map((row) => String(row[0])),
    ),
    list("dl-card-names", [
      ...game.cards.map((row) => row[1]),
      ...modCards.map((card) => card.name),
    ]),
    list("dl-packs", [
      ...game.packs.map((pack) => pack.id),
      ...(project.files["packs.json"]?.add || [])
        .map((pack) => pack.id)
        .filter(Boolean),
    ]),
    list("dl-relics", [
      ...game.relics.map((relic) => relic.key),
      ...(project.files["relics.json"]?.add || [])
        .map((relic) => relic.key)
        .filter(Boolean),
    ]),
    list(
      "dl-shop",
      (game.shop?.categories || []).map((category) => category.key),
    ),
    list("dl-metrics", [...game.metrics, "won_as:0", "mod:"]),
    list("dl-filters", [
      "Warrior",
      "Spellcaster",
      "Fairy",
      "Fiend",
      "Zombie",
      "Machine",
      "Aqua",
      "Pyro",
      "Rock",
      "Winged Beast",
      "Plant",
      "Insect",
      "Thunder",
      "Dragon",
      "Beast",
      "Dinosaur",
      "Fish",
      "Sea Serpent",
      "Reptile",
      "DARK",
      "LIGHT",
      "EARTH",
      "WATER",
      "FIRE",
      "WIND",
    ]),
  );
}

// ---- Overview ------------------------------------------------------------------------------------------------------------
// The Overview's "add one" shortcuts: adds an entry to a page's list and opens it.
function quickAdd(pageId, listKey) {
  if (pageId === "cards") {
    go("cards");
    addCard(() => render());
    return;
  }
  const editor = EDITORS.find((candidate) => candidate.id === pageId),
    spec = editor.fields.find((field) => field.key === listKey),
    data = file(editor.file),
    item = typeof spec.make === "function" ? spec.make() : {};
  (data[listKey] ??= []).push(item);
  reveal(item);
  changed();
  go(pageId);
}
// The Overview page.
// How many of the mod's cards the Overview shows.
const OVERVIEW_SHELF_CARDS = 8;
function renderHome() {
  const mod = project.files["mod.json"] || {},
    results = check(game),
    errors = results.filter((result) => result.level === "error"),
    warnings = results.filter((result) => result.level === "warning");
  const cards = project.files["cards/cards.json"]?.add || [];
  main.append(
    el(
      "section",
      { class: "hero" },
      mod.icon && assetURL(mod.icon)
        ? el("img", { class: "hero-icon", src: assetURL(mod.icon), alt: "" })
        : el("span", { class: "hero-icon none" }, icon("plus")),
      el(
        "div",
        { class: "grow" },
        el("h2", { text: mod.name || "Unnamed mod" }),
        el("p", {
          class: "muted",
          text: `${mod.id || "no ID"} · v${mod.version || "?"}${mod.author ? " · by " + mod.author : ""}`,
        }),
        mod.description
          ? el("p", { text: mod.description })
          : el("p", { class: "muted", text: "No description yet." }),
      ),
      el(
        "div",
        { class: "hero-tools" },
        el(
          "button",
          { type: "button", onclick: () => go("mod") },
          icon("info"),
          el("span", { text: "Edit the mod info" }),
        ),
      ),
    ),
    el(
      "section",
      {
        class:
          "status " +
          (errors.length ? "error" : warnings.length ? "warning" : "ok"),
      },
      icon(errors.length ? "error" : warnings.length ? "warn" : "check"),
      el("span", {
        class: "grow",
        text: errors.length
          ? `${errors.length} error${errors.length > 1 ? "s" : ""} to fix before exporting`
          : warnings.length
            ? `Ready to export, with ${warnings.length} warning${warnings.length > 1 ? "s" : ""}`
            : "Ready to export",
      }),
      el(
        "button",
        { type: "button", onclick: () => go("check") },
        icon("check"),
        el("span", { text: "See the checks" }),
      ),
      el(
        "button",
        { type: "button", onclick: () => test() },
        icon("play"),
        el("span", { text: "Test in game" }),
      ),
      el(
        "button",
        { type: "button", class: "primary", onclick: download },
        icon("export"),
        el("span", { text: "Export ZIP" }),
      ),
    ),
  );
  if (cards.length)
    main.append(
      el(
        "section",
        { class: "shelf" },
        el(
          "div",
          { class: "shelf-head" },
          icon("card"),
          el("strong", { text: "Your cards" }),
        ),
        el(
          "div",
          { class: "shelf-cards" },
          ...cards.slice(0, OVERVIEW_SHELF_CARDS).map((card, i) =>
            peekable(
              el(
                "button",
                {
                  type: "button",
                  class: "shelf-card",
                  title: card.name || "",
                  onclick: () => {
                    selectCard({ kind: "add", index: i });
                    go("cards");
                  },
                },
                project.assets[`cards/art/${card.id}.jpg`]
                  ? el("img", {
                      class: "card-canvas",
                      src: assetURL(`cards/art/${card.id}.jpg`),
                      alt: card.name || "",
                    })
                  : cardCanvas(card, { text: card.desc || cardText(card) }),
              ),
              card.id,
            ),
          ),
        ),
      ),
    );
  // Parts the mod has get a tile; empty ones become one "Add more" row of buttons below (UX pass, Dec 10: most tiles
  // said "Nothing yet" and pushed the real ones apart).
  const empty = [];
  const tile = (pageId, lines, actions) => {
    const pageDef = pageOf(pageId);
    if (!lines.some(Boolean)) {
      empty.push([pageDef, actions]);
      return null;
    }
    return el(
      "section",
      { class: "tile" },
      el(
        "button",
        { type: "button", class: "tile-head", onclick: () => go(pageId) },
        icon(pageDef.icon, "tile-icon"),
        el(
          "span",
          {},
          el("strong", { text: pageDef.title }),
          el("small", {
            text: lines.filter(Boolean).join(" · ") || "Nothing yet",
          }),
        ),
      ),
      actions?.length
        ? el(
            "div",
            { class: "tile-actions" },
            ...actions.map(([label, run]) =>
              el(
                "button",
                { type: "button", class: "add", onclick: run },
                icon("plus"),
                el("span", { text: label }),
              ),
            ),
          )
        : null,
    );
  };
  // How many entries files[path][key] has (array or object); say() turns it into "3 new cards", '' for none.
  const countIn = (path, key) => {
      const entries = project.files[path]?.[key];
      return Array.isArray(entries)
        ? entries.length
        : entries
          ? Object.keys(entries).length
          : 0;
    },
    say = (count, one, many) =>
      count ? `${count} ${count === 1 ? one : many}` : "";
  main.append(
    el("h3", { text: "What the mod has" }),
    el(
      "div",
      { class: "tiles" },
      tile(
        "cards",
        [
          say(countIn("cards/cards.json", "add"), "new card", "new cards"),
          say(
            countIn("cards/cards.json", "change"),
            "changed card",
            "changed cards",
          ),
        ],
        [["New card", () => quickAdd("cards")]],
      ),
      tile(
        "packs",
        [
          say(countIn("packs.json", "add"), "new pack", "new packs"),
          say(countIn("packs.json", "change"), "changed pack", "changed packs"),
        ],
        [["New pack", () => quickAdd("packs", "add")]],
      ),
      tile(
        "duelists",
        [say(countOf("duelists"), "duelist", "duelists")],
        [["New duelist", () => quickAdd("duelists", "add")]],
      ),
      tile(
        "opponents",
        [
          say(
            (project.files["characters.json"]?.add || []).filter(
              (character) => character.playable === false,
            ).length,
            "opponent",
            "opponents",
          ),
          say(modDecks().length, "deck", "decks"),
          say(
            changedGameDecks().length,
            "changed game deck",
            "changed game decks",
          ),
        ],
        [["New opponent", () => quickAdd("opponents", "add")]],
      ),
      tile(
        "relics",
        [
          say(countIn("relics.json", "add"), "new relic", "new relics"),
          say(
            countIn("relics.json", "change"),
            "changed relic",
            "changed relics",
          ),
        ],
        [["New relic", () => quickAdd("relics", "add")]],
      ),
      tile(
        "curses",
        [
          say(countIn("curses.json", "add"), "new curse", "new curses"),
          say(
            countIn("curses.json", "change"),
            "changed curse",
            "changed curses",
          ),
        ],
        [["New curse", () => quickAdd("curses", "add")]],
      ),
      tile(
        "run",
        [say(countIn("run.json", "rules"), "rule", "rules")],
        [["New rule", () => quickAdd("run", "rules")]],
      ),
      tile(
        "achievements",
        [
          say(
            countIn("achievements.json", "add"),
            "achievement",
            "achievements",
          ),
        ],
        [["New achievement", () => quickAdd("achievements", "add")]],
      ),
      tile(
        "events",
        [
          say(countIn("events.json", "events"), "event", "events"),
          say(countIn("events.json", "emotes"), "emote", "emotes"),
        ],
        [["New event", () => quickAdd("events", "events")]],
      ),
      tile("menus", [
        say(countIn("menus.json", "menus"), "menu", "menus"),
        say(countIn("menus.json", "main"), "main menu card", "main menu cards"),
      ]),
      tile("assets", [
        say(
          Object.keys(project.assets).filter(isImage).length,
          "picture",
          "pictures",
        ),
        say(
          Object.keys(project.assets).filter(isAudio).length,
          "sound",
          "sounds",
        ),
      ]),
      tile("code", [
        say(
          Object.keys(project.text).filter((path) => project.text[path]?.trim())
            .length,
          "file",
          "files",
        ),
      ]),
    ),
    empty.length
      ? el(
          "div",
          { class: "tile-more" },
          el("small", { class: "muted", text: "Add more:" }),
          ...empty.map(([pageDef, actions]) => {
            const [label, run] = actions?.[0] || [
              pageDef.title,
              () => go(pageDef.id),
            ];
            return el(
              "button",
              { type: "button", class: "add", onclick: run },
              icon(pageDef.icon),
              el("span", { text: label }),
            );
          }),
        )
      : null,
    el(
      "section",
      { class: "example-base" },
      icon("open", "tile-icon"),
      el(
        "div",
        { class: "grow" },
        el("strong", { text: "Start from the full example" }),
        el("small", {
          text: "A mod with one thing on every page of the Mod Maker (a card, a pack, a duelist, a relic, a rule, a sleeve, a Look, a mode…), to see how each tool works and build on it.",
        }),
      ),
      el(
        "button",
        {
          type: "button",
          class: "primary",
          onclick: () => openExample("everything-sample"),
        },
        icon("open"),
        el("span", { text: "Use it as the base" }),
      ),
    ),
    el(
      "div",
      { class: "row wrap home-foot" },
      el(
        "button",
        { type: "button", class: "primary", onclick: () => openExample() },
        icon("open"),
        el("span", { text: "Open an example mod…" }),
      ),
      el(
        "button",
        { type: "button", onclick: () => openGuide("home") },
        icon("file"),
        el("span", { text: "Read the guide" }),
      ),
      el(
        "button",
        { type: "button", onclick: openMod },
        icon("open"),
        el("span", { text: "Open a mod ZIP…" }),
      ),
      el(
        "button",
        { type: "button", class: "danger", onclick: newMod },
        icon("new"),
        el("span", { text: "Start a new mod" }),
      ),
    ),
  );
}

// ---- Pictures & sounds ---------------------------------------------------------------------------------------------------
// The folder chosen for uploads on the Pictures & sounds page (a path inside the mod ZIP, see FOLDERS in assets.js).
let folder = "assets/sfx/";
// What uses a file of the mod: the names shown on the Pictures & sounds page.
function usedByList(path) {
  const files = project.files,
    out = [],
    under = path.replace(/^assets\//, ""),
    cardsFile = files["cards/cards.json"] || {};
  const art = /^cards\/art\/(\d+)\./.exec(path);
  if (art) {
    const card = (cardsFile.add || []).find(
      (candidate) => String(candidate.id) === art[1],
    );
    out.push(
      card
        ? `Card picture: ${card.name || art[1]}`
        : cardsFile.change?.[art[1]]
          ? `Picture of game card ${art[1]}`
          : `Picture of card ${art[1]}`,
    );
  }
  if (files["mod.json"]?.icon === path) out.push("Mod icon");
  for (const pack of files["packs.json"]?.add || [])
    if (path === `assets/packs/${pack.id}.jpg`)
      out.push(`Pack picture: ${pack.name || pack.id}`);
  for (const relic of files["relics.json"]?.add || [])
    if (relic.art && path === `assets/relics/${relic.art}`)
      out.push(`Relic picture: ${relic.name || relic.key}`);
  for (const character of files["characters.json"]?.add || []) {
    if (character.sprite === under)
      out.push(`Portrait: ${character.name || character.key}`);
    if (character.background === under)
      out.push(`Background: ${character.name || character.key}`);
  }
  for (const achievement of files["achievements.json"]?.add || [])
    if (achievement.image === under)
      out.push(`Achievement: ${achievement.name || achievement.id}`);
  for (const emote of files["events.json"]?.emotes || [])
    if (emote.image === path || emote.sound === path)
      out.push(`Emote${emote.text ? ": " + emote.text : ""}`);
  for (const event of files["events.json"]?.events || [])
    for (const action of event.do || [])
      if (action.image === path || action.sound === path)
        out.push(`Event: ${event.on || "?"}`);
  for (const menuCard of files["menus.json"]?.main || [])
    if (path === `assets/menu/${menuCard.art}.jpg`)
      out.push(`Main menu card: ${menuCard.label || menuCard.art}`);
  for (const menu of Object.values(files["menus.json"]?.menus || {}))
    for (const item of menu.items || [])
      if (item.image === path) out.push(`Menu: ${menu.title || "?"}`);
  if (!out.length) {
    const allText =
      JSON.stringify(files) + Object.values(project.text).join("\n");
    if (allText.includes(path) || allText.includes(under))
      out.push("Named in the mod's files or code");
  }
  return out;
}
// What an uploaded file can be used for: [group, label, action]. A picture that belongs to one thing is copied to the
// path the game looks for it at (the mod icon and a relic picture cropped to a square) and the field that names it is
// written: cards/art/<id>.jpg|png (card pictures), assets/relics/<key>.png and relics.json add[].art, characters.json
// add[].sprite / background, assets/packs/<id>.jpg, achievements.json add[].image, mod.json icon (icon.png). Emotes and
// events (sounds) point at the file.
// Sizes in px of the square the mod icon and a relic picture are cropped to.
const MOD_ICON_SIZE = 256;
const RELIC_PICTURE_SIZE = 512;
function linkTargets(path) {
  const files = project.files,
    out = [],
    asset = project.assets[path],
    isPicture = isImage(path),
    under = path.replace(/^assets\//, "");
  // The uploaded file as a File; copy() writes it to `to` (cropped to a square of at most `square` px when given) and
  // returns the path.
  const asFile = () =>
    new File([asset.bytes], path.split("/").pop(), { type: asset.type });
  const copy = async (to, square) => {
    let upload = asFile();
    if (square) upload = (await squareImage(upload, square)).file;
    if (to !== path) await addAsset(to, upload);
    return to;
  };
  const ext = /png$/i.test(path) ? "png" : "jpg";
  if (isPicture) {
    out.push([
      "Mod",
      "Mod icon (cropped to a square)",
      async () => {
        const mod = file("mod.json");
        if (mod.icon && mod.icon !== "icon.png") removeAsset(mod.icon);
        mod.icon = await copy("icon.png", MOD_ICON_SIZE);
      },
    ]);
    for (const card of files["cards/cards.json"]?.add || [])
      if (card.id)
        out.push([
          "Card pictures",
          card.name || String(card.id),
          async () => {
            for (const extension of ["jpg", "png"])
              if (`cards/art/${card.id}.${extension}` !== path)
                removeAsset(`cards/art/${card.id}.${extension}`);
            await copy(`cards/art/${card.id}.${ext}`);
          },
        ]);
    for (const id of Object.keys(files["cards/cards.json"]?.change || {}))
      out.push([
        "Card pictures",
        `Game card ${game.cards.find((row) => row[0] === Number(id))?.[1] || id}`,
        async () => {
          await copy(`cards/art/${id}.${ext}`);
        },
      ]);
    for (const relic of files["relics.json"]?.add || [])
      if (relic.key)
        out.push([
          "Relic pictures (cropped to a square)",
          relic.name || relic.key,
          async () => {
            await copy(`assets/relics/${relic.key}.png`, RELIC_PICTURE_SIZE);
            relic.art = `${relic.key}.png`;
          },
        ]);
    for (const character of files["characters.json"]?.add || []) {
      out.push([
        "Duelist portraits",
        character.name || character.key || "?",
        async () => {
          if (path.startsWith("assets/")) character.sprite = under;
          else
            character.sprite = (
              await copy(
                `assets/characters/${character.key || "duelist"}.${ext}`,
              )
            ).replace(/^assets\//, "");
        },
      ]);
      out.push([
        "Duelist backgrounds",
        character.name || character.key || "?",
        async () => {
          if (path.startsWith("assets/")) character.background = under;
          else
            character.background = (
              await copy(
                `assets/characters/${character.key || "duelist"}-background.${ext}`,
              )
            ).replace(/^assets\//, "");
        },
      ]);
    }
    for (const pack of files["packs.json"]?.add || [])
      if (pack.id)
        out.push([
          "Pack pictures",
          pack.name || pack.id,
          async () => {
            await copy(`assets/packs/${pack.id}.jpg`);
          },
        ]);
    for (const achievement of files["achievements.json"]?.add || [])
      out.push([
        "Achievement pictures",
        achievement.name || achievement.id || "?",
        async () => {
          if (path.startsWith("assets/")) achievement.image = under;
          else
            achievement.image = (
              await copy(`assets/achievements/${path.split("/").pop()}`)
            ).replace(/^assets\//, "");
        },
      ]);
    out.push([
      "Emotes",
      "A new picture emote",
      async () => {
        (file("events.json").emotes ??= []).push({ image: path });
      },
    ]);
  } else {
    out.push([
      "Emotes",
      "A new emote with this sound",
      async () => {
        (file("events.json").emotes ??= []).push({ text: "!", sound: path });
      },
    ]);
    out.push([
      "Events",
      "A new event: play it when a duel is won",
      async () => {
        (file("events.json").events ??= []).push({
          on: "duel_won",
          do: [{ sound: path }],
        });
      },
    ]);
    out.push([
      "Events",
      "A new event: play it when a run starts",
      async () => {
        (file("events.json").events ??= []).push({
          on: "run_start",
          do: [{ sound: path }],
        });
      },
    ]);
  }
  return out;
}
// Window with the choices of linkTargets for one file; runs the chosen one.
async function useFor(path, rerender) {
  const targets = linkTargets(path),
    select = el("select", { "aria-label": "Use it for" });
  const groups = new Map();
  targets.forEach(([group, label], i) => {
    if (!groups.has(group)) groups.set(group, el("optgroup", { label: group }));
    groups.get(group).append(el("option", { value: String(i), text: label }));
  });
  select.append(...groups.values());
  const choice = await ask({
    title: `Use ${path.split("/").pop()} for…`,
    icon: isImage(path) ? "image" : "sound",
    text: [
      select,
      isImage(path)
        ? el("p", {
            text: "A picture that belongs to one thing (a card, relic or pack picture) is copied to that thing's own file.",
          })
        : null,
    ],
    buttons: [
      { label: "Use it", value: "ok", kind: "primary" },
      { label: "Cancel", value: null },
    ],
  });
  if (choice !== "ok") return;
  const target = targets[Number(select.value)];
  if (!target) return;
  await target[2]();
  changed();
  rerender();
  toast(`Used for ${target[0].toLowerCase()}: ${target[1]}.`, { level: "ok" });
}
// The Pictures & sounds page: upload, folders, previews, where each file is used, and "use it for".
// How many of a file's uses its tile names.
const USES_SHOWN = 3;
function renderAssets(rerender) {
  const select = el(
    "select",
    { "aria-label": "Folder" },
    ...FOLDERS.map(([folderPath, label]) =>
      el("option", { value: folderPath, text: `${label} (${folderPath})` }),
    ),
  );
  select.value = folder;
  select.onchange = () => {
    folder = select.value;
  };
  const pick = el("input", { type: "file", multiple: true, hidden: true });
  const addFiles = async (list) => {
    let added = 0;
    for (const upload of list) {
      const path = (folder + upload.name).replace(/^\/+/, "");
      if (TEXT_FILE.test(path)) {
        toast(
          `${upload.name}: code and text files go under "All code files".`,
          {
            level: "error",
          },
        );
        continue;
      }
      await addAsset(path, upload);
      added++;
    }
    if (added) {
      changed();
      rerender();
      toast(`Added ${added} file${added > 1 ? "s" : ""}.`, { level: "ok" });
    }
  };
  pick.onchange = () => {
    addFiles([...pick.files]);
    pick.value = "";
  };
  const drop = el(
    "div",
    {
      class: "dropzone",
      tabindex: "0",
      role: "button",
      "aria-label": "Add pictures or sounds",
      onclick: () => pick.click(),
      onkeydown: (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          pick.click();
        }
      },
    },
    icon("upload", "big"),
    el("strong", { text: "Drop pictures and sounds here" }),
    el("small", { class: "muted", text: "or click to choose files" }),
    pick,
  );
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("drop");
  };
  drop.ondragleave = () => drop.classList.remove("drop");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("drop");
    addFiles([...e.dataTransfer.files]);
  };
  main.append(
    el(
      "div",
      { class: "field" },
      el("label", { text: "Put new files in" }),
      select,
    ),
    drop,
  );
  const groups = new Map();
  for (const path of Object.keys(project.assets).sort()) {
    const folderName = path.slice(0, path.lastIndexOf("/") + 1) || "/";
    if (!groups.has(folderName)) groups.set(folderName, []);
    groups.get(folderName).push(path);
  }
  if (!groups.size)
    main.append(
      el("p", { class: "muted", text: "No pictures or sounds yet." }),
    );
  for (const [folderName, paths] of groups)
    main.append(
      el(
        "h3",
        { class: "folder-title" },
        icon("folder"),
        el("span", { text: folderName }),
        el("small", { class: "muted", text: ` ${paths.length}` }),
      ),
      el(
        "div",
        { class: "assets" },
        ...paths.map((path) => {
          const asset = project.assets[path],
            url = assetURL(path),
            uses = usedByList(path),
            used = uses.length;
          return el(
            "div",
            { class: "asset" + (used ? "" : " unused") },
            isImage(path)
              ? el("img", { src: url, alt: "" })
              : isAudio(path)
                ? el(
                    "div",
                    { class: "asset-audio" },
                    icon("sound", "big"),
                    el("audio", { src: url, controls: true, preload: "none" }),
                  )
                : el("div", { class: "asset-audio" }, icon("file", "big")),
            el("span", {
              class: "asset-name",
              text: path.split("/").pop(),
              title: path,
            }),
            el("small", {
              class: "muted",
              text: `${Math.max(1, Math.round(byteSize(asset.bytes) / 1024))} KB`,
            }),
            used
              ? el(
                  "small",
                  { class: "uses" },
                  ...uses
                    .slice(0, USES_SHOWN)
                    .map((use) => el("span", { text: use })),
                )
              : el("small", { class: "warn-text", text: "Not used yet" }),
            el(
              "div",
              { class: "row" },
              el(
                "button",
                {
                  type: "button",
                  class: "primary",
                  title: "Use this file for a card, relic, duelist, emote…",
                  onclick: () => useFor(path, rerender),
                },
                icon("plus"),
                el("span", { text: "Use for…" }),
              ),
              el(
                "button",
                {
                  type: "button",
                  title: "Copy the path",
                  onclick: async () => {
                    try {
                      await navigator.clipboard.writeText(path);
                      toast("Path copied.", { level: "ok" });
                    } catch {
                      toast(path);
                    }
                  },
                },
                icon("copy"),
              ),
              el(
                "button",
                {
                  type: "button",
                  class: "danger",
                  title: "Remove",
                  onclick: () => {
                    const old = removeAsset(path);
                    changed();
                    rerender();
                    toast(`Removed ${path}.`, {
                      action: {
                        label: "Undo",
                        icon: "undo",
                        run: () => {
                          project.assets[path] = old;
                          changed();
                          rerender();
                        },
                      },
                    });
                  },
                },
                icon("trash"),
              ),
            ),
          );
        }),
      ),
    );
}

// ---- Translations -----------------------------------------------------------------------------------------------------
let lang = "fr";
// Names of the game's languages; a mod's own language takes its name from i18n/<code>.json language.name.
// ---- Translations -----------------------------------------------------------------------------------------------------
// The language tab the Translations page opens at.
const DEFAULT_TEXTS_LANGUAGE = "fr";
const LANG_NAMES = {
  de: "Deutsch",
  es: "Español",
  fr: "Français",
  it: "Italiano",
  ja: "日本語",
  ko: "한국어",
  pt: "Português",
  zh: "中文",
  tr: "Türkçe",
  id: "Bahasa Indonesia",
  "zh-tw": "繁體中文",
  ar: "العربية",
};
// The Translations page: texts of the mod per language, written to i18n/<lang>.json.
function renderTexts(rerender) {
  if (!allLanguages().includes(lang)) lang = DEFAULT_TEXTS_LANGUAGE;
  const languageName = (languageCode) =>
    LANG_NAMES[languageCode] ||
    project.files[`i18n/${languageCode}.json`]?.language?.name ||
    languageCode;
  const tabs = el(
    "div",
    { class: "segmented langs", role: "tablist" },
    ...allLanguages().map((languageCode) =>
      el(
        "button",
        {
          type: "button",
          role: "tab",
          "aria-selected": String(languageCode === lang),
          class: languageCode === lang ? "on" : "",
          onclick: () => {
            lang = languageCode;
            rerender();
          },
        },
        el("strong", { text: languageCode.toUpperCase() }),
        el("small", { text: languageName(languageCode) }),
      ),
    ),
    el(
      "button",
      {
        type: "button",
        title: "Add a language the game does not have",
        onclick: () => {
          adding.hidden = !adding.hidden;
          if (!adding.hidden) codeInput.focus();
        },
      },
      icon("plus"),
      el("small", { text: "Add a language" }),
    ),
  );
  // A new language (user 2026-12-07): the game lists it in its language picker while the mod is on. It has no official
  // card texts, so cards stay English unless translated below.
  const codeInput = el("input", {
      type: "text",
      placeholder: "nl",
      "aria-label": "Language code",
      maxlength: 12,
    }),
    nameInput = el("input", {
      type: "text",
      placeholder: "Nederlands",
      "aria-label": "Language name",
    }),
    localeInput = el("input", {
      type: "text",
      placeholder: "nl-NL",
      "aria-label": "Locale (dates and numbers)",
    });
  const adding = el(
    "div",
    { class: "add-language", hidden: true },
    el("label", {}, el("span", { text: "Code" }), codeInput),
    el("label", {}, el("span", { text: "Name, in that language" }), nameInput),
    el("label", {}, el("span", { text: "Locale" }), localeInput),
    el(
      "button",
      {
        type: "button",
        class: "primary",
        onclick: () => {
          const newCode = codeInput.value.trim().toLowerCase();
          if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(newCode)) {
            toast(
              "A language code is 2 or 3 letters, like nl or tr (a region may follow: pt-pt).",
              { level: "error" },
            );
            return;
          }
          if (["en", ...LANGUAGES].includes(newCode)) {
            toast(
              `The game already has ${newCode.toUpperCase()}: translate it in its tab.`,
              { level: "error" },
            );
            return;
          }
          if (project.files[`i18n/${newCode}.json`]?.language) {
            toast(`This mod already adds ${newCode.toUpperCase()}.`, {
              level: "error",
            });
            return;
          }
          project.files[`i18n/${newCode}.json`] = {
            ...(project.files[`i18n/${newCode}.json`] || {}),
            language: {
              name: nameInput.value.trim() || newCode.toUpperCase(),
              locale: localeInput.value.trim() || newCode,
            },
          };
          lang = newCode;
          changed();
          rerender();
        },
      },
      icon("plus"),
      el("span", { text: "Add" }),
    ),
  );
  const path = `i18n/${lang}.json`,
    data = (project.files[path] ??= {});
  main.append(tabs, adding);
  if (data.language) {
    const info = data.language;
    main.append(
      form(
        [
          {
            key: "name",
            label: "Language name (shown in the language picker of the game)",
            type: "text",
          },
          {
            key: "locale",
            label: "Locale (dates and numbers, e.g. nl-NL)",
            type: "text",
          },
          {
            key: "flag",
            label:
              "Flag picture (optional; without one the game shows the code)",
            type: "asset",
            kind: "image",
            own: true,
            placeholder: "assets/flags/" + lang + ".svg",
          },
        ],
        info,
        rerender,
      ),
      el(
        "div",
        { class: "row" },
        el(
          "button",
          {
            type: "button",
            class: "danger",
            onclick: () => {
              const old = project.files[path];
              delete project.files[path];
              lang = DEFAULT_TEXTS_LANGUAGE;
              changed();
              rerender();
              toast(`Removed ${info.name || path}.`, {
                action: {
                  label: "Undo",
                  icon: "undo",
                  run: () => {
                    project.files[path] = old;
                    lang = path.slice(5, -5); // i18n/<lang>.json -> <lang>
                    changed();
                    rerender();
                  },
                },
              });
            },
          },
          icon("trash"),
          el("span", { text: "Remove this language" }),
        ),
      ),
      el("p", {
        class: "muted",
        text: "Every text you do not translate stays in English, and so do cards unless you translate them below. Screen texts are matched exactly as the English game shows them.",
      }),
    );
  }
  main.append(
    form(
      [
        {
          key: "ui",
          label: "Screen texts (English → translation)",
          icon: "text",
          type: "map",
          keyLabel: "English",
          newKey: "Text",
          addLabel: "Translate a text",
          value: { type: "text", label: "Translation" },
        },
      ],
      data,
      rerender,
    ),
  );
  // The mod's cards and relics, as tables: name and text of each.
  const cards = project.files["cards/cards.json"] || {},
    relics = project.files["relics.json"] || {};
  main.append(
    textTable("cards", "Cards", "card", [
      ...(cards.add || [])
        .filter((card) => card.id)
        .map((card) => [
          String(card.id),
          card.name,
          card.desc || cardText(card),
        ]),
      ...Object.entries(cards.change || {}).map(([id, change]) => [
        id,
        change.name || game.cards.find((row) => row[0] === Number(id))?.[1],
        change.desc || "",
      ]),
    ]),
    textTable("relics", "Relics", "relic", [
      ...(relics.add || [])
        .filter((relic) => relic.key)
        .map((relic) => [
          relic.key,
          relic.name,
          relic.description || relicText(relic.blocks || []),
        ]),
      ...Object.entries(relics.change || {}).map(([key, change]) => {
        const official = game.relics.find((relic) => relic.key === key);
        return [
          key,
          change.name || official?.name,
          change.description || official?.description,
        ];
      }),
    ]),
  );
}
// One of those tables. kind: "cards" or "relics" (translations.js); rows: [ID or key, English name, English text].
function textTable(kind, title, iconName, rows) {
  const picture = (id) =>
    kind === "cards"
      ? peekable(
          el("img", { class: "thumb", src: cardArtURL(id) || "", alt: "" }),
          id,
        )
      : icon("relic");
  return el(
    "fieldset",
    { class: "list" },
    el(
      "div",
      { class: "list-head" },
      icon(iconName),
      el("strong", { text: title }),
      el("span", { class: "count", text: String(rows.length || "") }),
    ),
    rows.length
      ? null
      : el("p", { class: "muted", text: `The mod has no ${kind} yet.` }),
    ...rows.map(([id, name, text]) =>
      el(
        "div",
        { class: "tr-card" },
        picture(id),
        el(
          "div",
          { class: "grow" },
          el("small", { class: "muted", text: `${name || id} · ${id}` }),
          ...textInputs(kind, id, lang, [name, text]),
        ),
      ),
    ),
  );
}

// ---- All code files ----------------------------------------------------------------------------------------------------
// The code file open on the Code page.
let codePath = null;
// How code files are grouped on the Code page by their folder in the mod: [path pattern, group name, icon]. First match wins.
const CODE_GROUPS = [
  [/^cards\/scripts\//, "Card scripts", "card"],
  [/^relics\//, "Relic scripts", "relic"],
  [/^curses\//, "Curse scripts", "curse"],
  [/^rules\//, "Rule scripts", "rule"],
  [/^code\/lua\//, "Lua for every duel", "code"],
  [/^code\/python\//, "Python", "code"],
  [/^code\//, "JavaScript", "code"],
  [/\.css$/, "Styles", "screen"],
  [/./, "Other", "file"],
];
// Starting paths offered by "new code file"; the folder decides when the game runs it.
const KINDS = [
  ["code/main.js", "JavaScript: runs when the game starts"],
  ["code/deck-builder.js", "JavaScript: the deck builder screen"],
  ["code/opponent-select.js", "JavaScript: the next-opponent screen"],
  ["code/cpu.js", "JavaScript: how the CPU plays (experimental)"],
  ["code/python/hooks.py", "Python hooks"],
  ["code/lua/global.lua", "Lua: every duel"],
  ["ui/style.css", "Styles (CSS)"],
  ["rules/my-rule.lua", "Lua: a duel rule"],
  ["relics/my_relic.lua", "Lua: a relic"],
  ["cards/scripts/c201000001.lua", "Lua: a card script"],
];
// What a code file belongs to (a card, relic, curse or rule), for its label.
function usedOf(path) {
  let match = /^cards\/scripts\/c(\d+)\.lua$/.exec(path);
  if (match) {
    const card = (project.files["cards/cards.json"]?.add || []).find(
      (candidate) => String(candidate.id) === match[1],
    );
    return card
      ? `Card ${card.name || match[1]}`
      : project.files["cards/cards.json"]?.change?.[match[1]]
        ? `Changed card ${match[1]}`
        : "No card with this ID";
  }
  match = /^relics\/(.+)\.(lua|py)$/.exec(path);
  if (match)
    return (project.files["relics.json"]?.add || []).some(
      (relic) => relic.key === match[1],
    )
      ? `Relic ${match[1]}`
      : project.files["relics.json"]?.change?.[match[1]]
        ? `Changed relic ${match[1]}`
        : "No relic with this key";
  match = /^curses\/(.+)\.lua$/.exec(path);
  if (match)
    return (project.files["curses.json"]?.add || []).some(
      (curse) => curse.key === match[1],
    )
      ? `Curse ${match[1]}`
      : project.files["curses.json"]?.change?.[match[1]]
        ? `Changed curse ${match[1]}`
        : "No curse with this key";
  if (/^rules\//.test(path))
    return JSON.stringify(project.files).includes(path)
      ? "A duel_start rule"
      : "No rule names this file";
  return "";
}
// The Code page: all code files of the mod (players are asked to trust a mod that has code).
function renderCode(rerender) {
  const paths = Object.keys(project.text)
    .filter((path) => !path.endsWith(".ydk"))
    .sort();
  codePath = paths.includes(codePath) ? codePath : paths[0] || null;
  const list = el("aside", { class: "code-list" });
  for (const [pattern, title, iconName] of CODE_GROUPS) {
    const mine = paths.filter(
      (path) =>
        pattern.test(path) &&
        CODE_GROUPS.find((group) => group[0].test(path))[1] === title,
    );
    if (!mine.length) continue;
    list.append(
      el("div", { class: "nav-title", text: title }),
      ...mine.map((path) =>
        el(
          "button",
          {
            type: "button",
            class: "nav-page" + (path === codePath ? " active" : ""),
            onclick: () => {
              codePath = path;
              rerender();
            },
          },
          icon(iconName),
          el("span", { class: "grow", text: path.split("/").pop() }),
          project.text[path]?.trim()
            ? null
            : el("small", { class: "muted", text: "empty" }),
        ),
      ),
    );
  }
  const kindSelect = el(
      "select",
      { "aria-label": "Kind of file" },
      ...KINDS.map(([path, label]) =>
        el("option", { value: path, text: label }),
      ),
    ),
    pathInput = el("input", {
      type: "text",
      value: KINDS[0][0],
      "aria-label": "File path",
    });
  kindSelect.onchange = () => {
    pathInput.value = kindSelect.value;
  };
  const add = () => {
    const path = pathInput.value.trim().replace(/^\/+/, "");
    if (!path || !TEXT_FILE.test(path)) {
      toast("A .js, .py, .lua or .css path, e.g. code/main.js", {
        level: "error",
      });
      return;
    }
    project.text[path] ??=
      TEMPLATES[path] || (path.endsWith(".lua") ? "-- " + path + "\n" : "");
    codePath = path;
    changed();
    rerender();
  };
  list.append(
    el(
      "div",
      { class: "new-file" },
      el("div", { class: "nav-title", text: "New file" }),
      kindSelect,
      pathInput,
      el(
        "button",
        { type: "button", class: "add", onclick: add },
        icon("plus"),
        el("span", { text: "Add the file" }),
      ),
    ),
  );
  const body = el("div", { class: "code-main" });
  if (codePath) {
    const used = usedOf(codePath);
    body.append(
      used
        ? el(
            "p",
            { class: "hint" },
            icon("info"),
            el("span", { text: " Used by: " + used }),
          )
        : "",
      codeEditor(codePath, {
        template: TEMPLATES[codePath] || "",
        rows: 28,
        onDelete: (restored) => {
          if (!restored) rerender();
        },
      }),
    );
  } else
    body.append(
      el(
        "div",
        { class: "studio-empty" },
        icon("code", "big"),
        el("h3", { text: "No code yet" }),
        el("p", {
          class: "muted",
          text: "A mod works without any code. Card scripts, relic scripts and rule scripts can also be written on the card, relic or rule.",
        }),
      ),
    );
  main.append(
    el(
      "div",
      { class: "banner" },
      icon("warn"),
      el("span", {
        text: " JavaScript, Python and Lua are code: players are asked to trust the mod before it installs. CSS is not code.",
      }),
    ),
    el("div", { class: "code-page" }, list, body),
  );
}

// ---- Test & export -------------------------------------------------------------------------------------------------------
// "Go there": the page a check's message is about, first match wins (UX pass, Dec 10: deck, music, starter deck,
// mode, curse and CPU hint messages had no button or the wrong page).
const GUESS = [
  [/Opponents & decks|its deck "/, "opponents"],
  [/character pack|starting pack|duelist/i, "duelists"],
  [/^CPU hint/, "decks"],
  [/update address|patch notes/i, "mod"],
  [/icon|manifest|mod id|version|"id"|name of the mod/i, "mod"],
  [/^(Card|Token) |card ID|new card/i, "cards"],
  [/^Sleeve/, "sleeves"],
  [/music file|^Track/, "music"],
  [/^Duel Look/, "looks"],
  [/starter deck/i, "starters"],
  [/^Modes:/, "modes"],
  [/^Curse/, "curses"],
  [/pack/i, "packs"],
  [/relic/i, "relics"],
  [/code/i, "code"],
];
// The Test & export page: errors and warnings from the export checks (store.js check, CHECKS from the pages), each with a "Go there" button.
function renderCheck(rerender) {
  const results = check(game),
    byLevel = (wantedLevel) =>
      results.filter((result) => result.level === wantedLevel);
  const LEVEL_DISPLAY = {
    error: ["error", "Errors"],
    warning: ["warn", "Warnings"],
    note: ["info", "Notes"],
    ok: ["check", "Ready"],
  };
  main.append(
    el(
      "div",
      { class: "row wrap" },
      el(
        "button",
        { type: "button", onclick: () => test() },
        icon("play"),
        el("span", { text: "Test in game" }),
      ),
      el(
        "button",
        { type: "button", class: "primary", onclick: download },
        icon("export"),
        el("span", { text: "Export ZIP" }),
      ),
    ),
  );
  for (const checkLevel of ["error", "warning", "note", "ok"]) {
    const list = byLevel(checkLevel);
    if (!list.length) continue;
    main.append(
      el(
        "h3",
        { class: "check-title " + checkLevel },
        icon(LEVEL_DISPLAY[checkLevel][0]),
        el("span", {
          text: `${LEVEL_DISPLAY[checkLevel][1]} (${list.length})`,
        }),
      ),
      el(
        "ul",
        { class: "checks" },
        ...list.map((result) => {
          const target = GUESS.find(([pattern]) =>
            pattern.test(result.text),
          )?.[1];
          // A check that knows its fix gets a button for it, with Undo (Dec 14).
          const fix = result.fix
            ? el(
                "button",
                {
                  type: "button",
                  class: "chip-link",
                  onclick: async () => {
                    const undo = await result.fix.run();
                    changed();
                    rerender();
                    toast("Done.", {
                      action:
                        typeof undo === "function"
                          ? {
                              label: "Undo",
                              icon: "undo",
                              run: () => {
                                undo();
                                changed();
                                rerender();
                              },
                            }
                          : undefined,
                    });
                  },
                },
                el("span", { text: result.fix.label }),
              )
            : null;
          return el(
            "li",
            { class: result.level },
            icon(LEVEL_DISPLAY[checkLevel][0]),
            el("span", { class: "grow", text: result.text }),
            fix,
            target && checkLevel !== "ok"
              ? el(
                  "button",
                  {
                    type: "button",
                    class: "chip-link",
                    onclick: () => go(target),
                  },
                  el("span", { text: "Go there" }),
                )
              : null,
          );
        }),
      ),
    );
  }
  main.append(
    el("h3", {}, icon("play"), el("span", { text: " Test in game" })),
    el("p", {
      class: "hint",
      text: "Opens the game in a new tab with only this mod, on a test save of its own. Nothing is uploaded and the normal save is not changed. Click again after a change: the game restarts with the new version.",
    }),
    el(
      "div",
      { class: "field" },
      el("label", { text: "Game to test in" }),
      el("input", {
        type: "url",
        value: gameURL(),
        placeholder: "https://ygo-rogue.pages.dev/",
        onchange: (e) => {
          try {
            e.target.value = setGameURL(e.target.value);
            toast("Saved.", { level: "ok" });
          } catch (error) {
            toast(error.message, { level: "error" });
            e.target.value = gameURL();
          }
        },
      }),
    ),
    testState.text
      ? el("p", { class: "test-line " + testState.level, text: testState.text })
      : "",
    testState.log.length
      ? el(
          "ul",
          { class: "checks" },
          ...testState.log.map((entry) =>
            el(
              "li",
              { class: entry.level },
              el("span", { text: `${entry.at} · ${entry.text}` }),
            ),
          ),
        )
      : "",
  );
}
// Asks before testing or exporting a mod that has errors. True to go on.
// How many errors the "errors found" window lists.
const ERRORS_LISTED = 5;
async function errorsOK(what) {
  const problems = check(game).filter((result) => result.level === "error");
  if (!problems.length) return true;
  const choice = await ask({
    title: `${problems.length} error${problems.length > 1 ? "s" : ""} found`,
    icon: "error",
    text: [
      problems
        .slice(0, ERRORS_LISTED)
        .map((problem) => "• " + problem.text)
        .join("\n"),
      `${what} anyway?`,
    ],
    buttons: [
      { label: "See the errors", value: "see", kind: "primary" },
      { label: `${what} anyway`, value: "go" },
      { label: "Cancel", value: null },
    ],
  });
  if (choice === "see") go("check");
  return choice === "go";
}
// Stores the card pictures and drawn deck boxes, then exports a ZIP and opens the game with it (test-in-game.js). `scenario` is a prepared test duel.
async function test(scenario = null) {
  if (!(await errorsOK("Test"))) return;
  try {
    await storeAllCardImages();
    await drawMissingBoxes();
    await testInGame(exportZip, scenario);
  } catch (error) {
    toast(error.message, { level: "error" });
  }
}
setDuelTester(async (subject) => {
  const scenario = await testDuelSetup(subject);
  if (scenario) await test(scenario);
});
// Shows the state of the last test in the game.
const testStatus = document.querySelector("#test-status");
onTestChange(() => {
  testStatus.hidden = !testState.text;
  testStatus.textContent = testState.text;
  testStatus.className = "test-status " + testState.level;
  if (page === "check") render();
});
// Exports the mod ZIP and downloads it.
async function download() {
  if (!(await errorsOK("Export"))) return;
  await fetchRealPictures();
  await storeAllCardImages();
  await drawMissingBoxes();
  await save();
  const blob = await exportZip(),
    mod = project.files["mod.json"] || {},
    name = `${mod.id || "mod"}-${mod.version || "1.0.0"}.zip`;
  const link = el("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(link);
  link.click();
  link.remove();
  toast(`Exported ${name}.`, { level: "ok" });
}
// A new mod starts blank or from the sample mod (user 2026-12-09: "ask the player to start from blank or from the
// sample mod"); the sample is the full example (examples/everything-sample.zip), one thing on every page. Either one
// replaces the current mod.
async function newMod() {
  const choice = await ask({
    title: "Start a new mod",
    icon: "new",
    text: "Start from a blank mod, or from the sample mod: one thing on every page of the Mod Maker (a card, a pack, a duelist, a relic, a rule, a sleeve…) to see how each tool works and change it into yours. The current mod is replaced; export it first to keep a copy.",
    buttons: [
      { label: "Blank mod", value: "new", kind: "primary" },
      { label: "From the sample mod", value: "sample", kind: "primary" },
      { label: "Export the current one first", value: "export" },
      { label: "Cancel", value: null },
    ],
  });
  if (choice === "export") {
    await download();
    return;
  }
  if (choice === "sample") {
    await loadExample(SAMPLE);
    return;
  }
  if (choice !== "new") return;
  blank();
  forgetURLs();
  selectCard(null);
  changed();
  go("mod");
}
// Id of the sample mod: examples/<id>.zip, listed in examples/index.json.
const SAMPLE = "everything-sample";
// Opens the file picker of index.html's hidden #import-file input (a mod ZIP).
const openMod = () => document.querySelector("#import-file").click();
// The toolbar buttons of index.html (#new, #import, #test, #export): their icons and actions.
for (const [id, name] of [
  ["new", "new"],
  ["import", "open"],
  ["test", "play"],
  ["export", "export"],
])
  document.querySelector("#" + id).prepend(icon(name));
document.querySelector("#test").onclick = () => test();
document.querySelector("#export").onclick = download;
document.querySelector("#import").onclick = openMod;
document.querySelector("#new").onclick = newMod;
// Example mods (docs/modding/examples, zipped into examples/ by tools/export_mod_maker_data.py): a finished mod of each
// kind to look at and change (Discord feedback, 2026-12-08: "giving folks an example mod would make it easier").
// Opens the examples window, or loads one example directly (`only` = its id).
async function openExample(only) {
  let list = [];
  try {
    list = await fetch("examples/index.json").then((response) =>
      response.json(),
    );
  } catch {}
  if (!list.length) {
    toast("The example mods could not be loaded.", { level: "error" });
    return;
  }
  const id = only
    ? list.some((example) => example.id === only) &&
      (await ask({
        title: "Use the full example as the base?",
        icon: "open",
        text: "It replaces the mod you are making. Export that one first to keep a copy.",
        buttons: [
          { label: "Use it", value: true, kind: "primary" },
          { label: "Cancel", value: null },
        ],
      }))
      ? only
      : list.some((example) => example.id === only)
        ? null
        : (toast("The full example could not be loaded.", { level: "error" }),
          null)
    : await ask({
        title: "Open an example mod",
        icon: "open",
        text: [
          "Each example is a small finished mod: open one, look through its pages, change it and try it in the game. It replaces the mod you are making, so export that one first to keep a copy.",
          el(
            "ul",
            {},
            ...list.map((example) =>
              el(
                "li",
                {},
                el("b", { text: example.name }),
                " — " + example.what,
              ),
            ),
          ),
        ],
        buttons: [
          ...list.map((example) => ({
            label: example.name,
            value: example.id,
          })),
          { label: "Cancel", value: null },
        ],
      });
  const chosen = list.find((example) => example.id === id);
  if (!chosen) return;
  await loadExample(chosen.id, chosen.name);
}
// Replaces the mod with examples/<id>.zip.
async function loadExample(id, name) {
  if (!name)
    try {
      name = (
        await fetch("examples/index.json").then((response) => response.json())
      ).find((example) => example.id === id)?.name;
    } catch {}
  const example = { id, name: name || id };
  try {
    const blob = await fetch(`examples/${example.id}.zip`).then((response) => {
      if (!response.ok) throw Error("The example could not be loaded.");
      return response.blob();
    });
    // Its cards come with their art only (cards/art-source): the pictures are drawn here, as for a card made in the Maker
    // (user, 2026-12-09: "the images should be generated on the spot to show players how it usually works").
    await importZip(new File([blob], example.id + ".zip"));
    migrateStartingPacks();
    await storeAllCardImages();
    forgetURLs();
    selectCard(null);
    changed();
    go("home");
    fetchRealPicturesSoon(render);
    fillArchetypesSoon(render);
    toast(`Opened the example ${example.name}.`, { level: "ok" });
  } catch (error) {
    toast(error.message, { level: "error" });
  }
}
document.querySelector("#import-file").onchange = async (e) => {
  const zipFile = e.target.files[0];
  e.target.value = "";
  if (!zipFile) return;
  const confirmed = await ask({
    title: `Open ${zipFile.name}?`,
    icon: "open",
    text: "It replaces the mod you are making. Export that one first to keep a copy.",
    buttons: [
      { label: "Open it", value: true, kind: "primary" },
      { label: "Cancel", value: null },
    ],
  });
  if (!confirmed) return;
  try {
    await importZip(zipFile);
    const moved = migrateStartingPacks();
    await storeAllCardImages();
    fetchRealPicturesSoon(render);
    fillArchetypesSoon(render);
    if (moved)
      toast(
        `${moved} duelist starting pack${moved === 1 ? "" : "s"} moved from the Packs page to Playable duelists, where starting packs are now edited.`,
        { seconds: 8 },
      );
    forgetURLs();
    selectCard(null);
    changed();
    go("home");
    toast(
      renumbered.length
        ? `Opened ${zipFile.name}. Card IDs moved to 201,000,000 and up: ${renumbered.map(([oldId, newId]) => oldId + " → " + newId).join(", ")}. Export it again for the game.`
        : `Opened ${zipFile.name}.`,
      { level: "ok", seconds: renumbered.length ? 12 : 3.5 },
    );
  } catch (error) {
    toast(error.message, { level: "error" });
  }
};
// Right-click any card to read it (card-peek.js).
installCardPeek();
// Ctrl/Cmd+S saves now (edits also save on their own); Ctrl/Cmd+K jumps to the sidebar search.
addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    save();
    toast("Saved on this device.", { level: "ok" });
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    document.querySelector("#nav-search")?.focus();
  }
});

// ---- Start -------------------------------------------------------------------------------------------------------------
// Start: the game's data (cards, relics, packs, duelists, block lists...; written by the game's tools/export_mod_maker_data.py) is loaded and handed to the schemas and the block editor before anything is drawn.
const gameData = await (await fetch("data/game-data.json")).json();
// EDOPro's archetype names and set codes for a card's "Archetypes" (tools/export_mod_maker_data.py archetype_names).
gameData.archetypes = await fetch("data/archetypes.json")
  .then((response) => (response.ok ? response.json() : []))
  .catch(() => []);
setArchetypeRows(gameData.archetypes);
setGameSetcodes(gameData.cardSetcodes);
setGame(gameData);
setupBlocks(gameData, await (await fetch("data/block-families.json")).json());
setBlockEditor(openBlockEditor, relicText);
await load();
await loadDeps(gameData);
if (migrateStartingPacks()) saveSoon();
header();
fetchRealPicturesSoon(() => render());
fillArchetypesSoon(() => render());
page = hashPage();
history.replaceState(
  { page },
  "",
  page === "home" ? location.pathname + location.search : "#" + page,
);
render();
if (renumbered.length)
  toast(
    `Card IDs moved to 201,000,000 and up (the old ones belong to the game's randomized cards): ${renumbered.map(([oldId, newId]) => oldId + " → " + newId).join(", ")}.`,
    { seconds: 12 },
  );
saveState.replaceChildren(
  icon("check"),
  el("span", { text: "Saved on this device" }),
);
saveState.className = "save-state saved";
// Handy for the browser console.
globalThis.modMaker = { project, game: () => game, render, cardId, go };
