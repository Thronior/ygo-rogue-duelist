// YGO Rogue Duelist Mod Maker: makes mod ZIPs the game's Mod Manager installs (docs/modding/MODDING.md in the game).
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
import { setArchetypeRows } from "./archetypes.js";

const main = document.querySelector("#main"),
  nav = document.querySelector("#nav");
watch(main);
let page = "home";
const PAGES = CATEGORIES.flatMap((c) =>
  c.pages.map((p) => ({ ...p, category: c.title })),
);
const pageOf = (id) => PAGES.find((p) => p.id === id);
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
  const m = project.files["mod.json"] || {},
    chip = document.querySelector("#mod-chip"),
    url = m.icon ? assetURL(m.icon) : null;
  chip.replaceChildren(
    url
      ? el("img", { src: url, alt: "" })
      : el("span", { class: "mod-chip-icon" }, icon("plus")),
    el(
      "span",
      {},
      el("strong", { text: m.name || "Unnamed mod" }),
      el("small", { text: ` v${m.version || "?"}` }),
    ),
  );
}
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
const countOf = (id) => {
  if (id === "assets") return Object.keys(project.assets).length;
  if (id === "code")
    return Object.keys(project.text).filter(
      (p) => project.text[p]?.trim() && !p.endsWith(".ydk"),
    ).length;
  if (id === "texts")
    return allLanguages().filter((l) => prune(project.files[`i18n/${l}.json`]))
      .length;
  const ch = project.files["characters.json"] || {};
  if (id === "duelists")
    return (
      (ch.add || []).filter((c) => c.playable !== false).length +
      Object.keys(ch.change || {}).length
    );
  if (id === "opponents")
    return (
      (ch.add || []).filter((c) => c.playable === false).length +
      Object.keys(project.text).filter((p) => p.endsWith(".ydk")).length
    );
  const e = EDITORS.find((x) => x.id === id);
  if (!e || id === "mod") return 0;
  const f = prune(project.files[e.file]);
  if (!f) return 0;
  if (Array.isArray(f)) return f.length;
  return Object.entries(f).reduce(
    (n, [k, v]) =>
      n +
      (k.startsWith("_")
        ? 0
        : Array.isArray(v)
          ? v.length
          : v && typeof v === "object"
            ? Object.keys(v).length
            : 1),
    0,
  );
};
let searchText = "";
function renderNav() {
  const results = check(game),
    errors = results.filter((r) => r.level === "error").length;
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
function navBody(errors) {
  const t = searchText.trim().toLowerCase();
  if (t) {
    const hits = find(t);
    return hits.length
      ? hits.slice(0, 40).map((h) =>
          el(
            "button",
            {
              type: "button",
              class: "nav-hit",
              onclick: () => {
                searchText = "";
                h.open();
              },
            },
            icon(h.icon),
            el(
              "span",
              {},
              el("strong", { text: h.title }),
              el("small", { text: h.where }),
            ),
          ),
        )
      : [el("p", { class: "muted pad", text: "Nothing found." })];
  }
  return CATEGORIES.map((c) =>
    el(
      "div",
      { class: "nav-group" },
      el("div", { class: "nav-title", text: c.title }),
      ...c.pages.map((p) => {
        const n = countOf(p.id),
          bad = p.id === "check" && errors;
        return el(
          "button",
          {
            type: "button",
            class: "nav-page" + (p.id === page ? " active" : ""),
            "aria-current": p.id === page ? "page" : null,
            onclick: () => go(p.id),
          },
          icon(p.icon),
          el("span", { class: "grow", text: p.title }),
          bad
            ? el("span", {
                class: "badge error",
                title: `${errors} error(s)`,
                text: String(errors),
              })
            : n
              ? el("span", { class: "count", text: String(n) })
              : null,
        );
      }),
    ),
  );
}
// Everything the maker can look for: pages, and the named things of the mod.
function find(t) {
  const out = [],
    add = (title, where, iconName, open) => {
      if (
        String(title).toLowerCase().includes(t) ||
        where.toLowerCase().includes(t)
      )
        out.push({ title, where, icon: iconName, open });
    };
  for (const p of PAGES) {
    const before = out.length;
    add(p.title, p.category, p.icon, () => go(p.id));
    if (
      out.length === before &&
      t.length >= 4 &&
      (INTROS[p.id] || "").toLowerCase().includes(t)
    )
      out.push({
        title: p.title,
        where: p.category,
        icon: p.icon,
        open: () => go(p.id),
      });
  }
  const files = project.files;
  (files["cards/cards.json"]?.add || []).forEach((c, i) =>
    add(c.name || "New card", `Card ${c.id || ""}`, "card", () => {
      selectCard({ kind: "add", index: i });
      go("cards");
    }),
  );
  for (const id of Object.keys(files["cards/cards.json"]?.change || {}))
    add(
      game.cards.find((c) => c[0] === Number(id))?.[1] || id,
      `Changed card ${id}`,
      "card",
      () => {
        selectCard({ kind: "change", id });
        go("cards");
      },
    );
  const item = (path, key, pageId, iconName, label, name) =>
    (files[path]?.[key] || []).forEach((x) =>
      add(name(x), label, iconName, () => {
        reveal(x);
        go(pageId);
      }),
    );
  item(
    "packs.json",
    "add",
    "packs",
    "pack",
    "Pack",
    (p) => p.name || p.id || "Pack",
  );
  item(
    "characters.json",
    "add",
    "duelists",
    "duelist",
    "Duelist",
    (c) => c.name || c.key || "Duelist",
  );
  item(
    "relics.json",
    "add",
    "relics",
    "relic",
    "Relic",
    (r) => r.name || r.key || "Relic",
  );
  item(
    "curses.json",
    "add",
    "curses",
    "curse",
    "Curse",
    (c) => c.name || c.key || "Curse",
  );
  item(
    "achievements.json",
    "add",
    "achievements",
    "trophy",
    "Achievement",
    (a) => a.name || "Achievement",
  );
  item(
    "events.json",
    "events",
    "events",
    "event",
    "Event",
    (e) => e.on || "Event",
  );
  for (const p of Object.keys(project.text))
    add(p, "Code file", "code", () => {
      codePath = p;
      go("code");
    });
  for (const p of Object.keys(project.assets))
    add(p.split("/").pop(), p, isAudio(p) ? "sound" : "image", () =>
      go("assets"),
    );
  // Settings found by what they do ("heal", "banner", "cpu"...), after the pages and the mod's own things.
  const seen = new Set(out.map((h) => h.title + "|" + h.where));
  let n = 0;
  for (const f of fieldIndex()) {
    if (n >= 15) break;
    if (!(
      f.label.toLowerCase().includes(t) ||
      (t.length >= 3 && f.words.includes(t))
    ))
      continue;
    const pg = pageOf(f.page);
    if (!pg) continue;
    const title = f.label === pg.title ? pg.title : f.label,
      where = f.label === pg.title ? pg.category : `${pg.title} · setting`,
      key = title + "|" + where;
    if (seen.has(key)) continue;
    seen.add(key);
    n++;
    out.push({
      title,
      where,
      icon: pg.icon,
      open: () => {
        go(f.page);
        focusField(f.label);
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
    for (const f of list || []) {
      if (!f || typeof f !== "object") continue;
      if (f.label && f.type !== "section")
        fields.push({
          label: String(f.label),
          page,
          words: (
            String(f.label) +
            " " +
            helpFor(f.label, page) +
            " " +
            (typeof f.hint === "string" ? f.hint : "")
          ).toLowerCase(),
        });
      if (f.fields) walk(f.fields, page);
    }
  };
  for (const e of EDITORS) {
    walk(e.fields, e.id);
    if (e.rootMap) walk(e.rootMap.fields, e.id);
    if (e.rootList) walk(e.rootList.fields, e.id);
  }
  for (const [words, page, label] of SEARCH_EXTRA)
    fields.push({ label, page, words: words + " " + label.toLowerCase() });
  return fields;
}
// After a jump from the search: the field, opened and in view.
function focusField(label) {
  requestAnimationFrame(() => {
    const l = [...main.querySelectorAll("label,.list-head > strong")].find(
      (x) => (x.dataset.text ?? x.textContent.trim()) === label,
    );
    if (!l) return;
    for (
      let d = l.closest("details");
      d;
      d = d.parentElement?.closest("details")
    )
      d.open = true;
    const f = l.closest(".field") || l.closest("fieldset") || l;
    f.scrollIntoView({ block: "center" });
    f.classList.add("found");
    setTimeout(() => f.classList.remove("found"), 1600);
    f.querySelector("input,select,textarea")?.focus({ preventScroll: true });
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
const hashPage = () => {
  const id = decodeURIComponent(location.hash.slice(1));
  return id === "home" || pageOf(id) ? id : "home";
};
addEventListener("popstate", (e) =>
  go(e.state?.page || hashPage(), { push: false }),
);

// ---- Pages -------------------------------------------------------------------------------------------------------------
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

function render() {
  renderNav();
  datalists();
  header();
  const rerender = () => {
    const y = scrollY;
    render();
    scrollTo(0, y);
  };
  const p = pageOf(page) || pageOf("home");
  main.replaceChildren();
  main.className = page === "cards" ? "wide" : "";
  if (page !== "home")
    main.append(
      el(
        "div",
        { class: "page-head" },
        el("div", { class: "crumbs" }, el("span", { text: p.category })),
        el(
          "h2",
          {},
          icon(p.icon),
          el("span", { text: p.title }),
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
          ...withTerms(INTROS[page] || p.intro || "", p.title),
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
  const editor = EDITORS.find((e) => e.id === page);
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
        set root(v) {
          if (v === undefined) delete project.files[editor.file];
          else project.files[editor.file] = v;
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
    decks: (r) => renderDeckBuilder(main, r),
  })[page](rerender);
}

function datalists() {
  const box = document.querySelector("#lists"),
    mine = (project.files["cards/cards.json"]?.add || []).filter(
      (c) => c.id && c.name,
    );
  const list = (id, values) =>
    el("datalist", { id }, ...values.map((v) => el("option", { value: v })));
  box.replaceChildren(
    list("dl-cards", [
      ...game.cards.map((c) => `${c[1]} (${c[0]})`),
      ...mine.map((c) => `${c.name} (${c.id})`),
    ]),
    list(
      "dl-card-ids",
      game.cards.map((c) => String(c[0])),
    ),
    list("dl-card-names", [
      ...game.cards.map((c) => c[1]),
      ...mine.map((c) => c.name),
    ]),
    list("dl-packs", [
      ...game.packs.map((p) => p.id),
      ...(project.files["packs.json"]?.add || [])
        .map((p) => p.id)
        .filter(Boolean),
    ]),
    list("dl-relics", [
      ...game.relics.map((r) => r.key),
      ...(project.files["relics.json"]?.add || [])
        .map((r) => r.key)
        .filter(Boolean),
    ]),
    list(
      "dl-shop",
      (game.shop?.categories || []).map((c) => c.key),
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
function quickAdd(pageId, listKey) {
  if (pageId === "cards") {
    go("cards");
    addCard(() => render());
    return;
  }
  const e = EDITORS.find((x) => x.id === pageId),
    spec = e.fields.find((f) => f.key === listKey),
    data = file(e.file),
    item = typeof spec.make === "function" ? spec.make() : {};
  (data[listKey] ??= []).push(item);
  reveal(item);
  changed();
  go(pageId);
}
function renderHome() {
  const m = project.files["mod.json"] || {},
    results = check(game),
    errors = results.filter((r) => r.level === "error"),
    warnings = results.filter((r) => r.level === "warning");
  const cards = project.files["cards/cards.json"]?.add || [];
  main.append(
    el(
      "section",
      { class: "hero" },
      m.icon && assetURL(m.icon)
        ? el("img", { class: "hero-icon", src: assetURL(m.icon), alt: "" })
        : el("span", { class: "hero-icon none" }, icon("plus")),
      el(
        "div",
        { class: "grow" },
        el("h2", { text: m.name || "Unnamed mod" }),
        el("p", {
          class: "muted",
          text: `${m.id || "no ID"} · v${m.version || "?"}${m.author ? " · by " + m.author : ""}`,
        }),
        m.description
          ? el("p", { text: m.description })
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
          ...cards.slice(0, 8).map((c, i) =>
            peekable(
              el(
                "button",
                {
                  type: "button",
                  class: "shelf-card",
                  title: c.name || "",
                  onclick: () => {
                    selectCard({ kind: "add", index: i });
                    go("cards");
                  },
                },
                project.assets[`cards/art/${c.id}.jpg`]
                  ? el("img", {
                      class: "card-canvas",
                      src: assetURL(`cards/art/${c.id}.jpg`),
                      alt: c.name || "",
                    })
                  : cardCanvas(c, { text: c.desc || cardText(c) }),
              ),
              c.id,
            ),
          ),
        ),
      ),
    );
  // Parts the mod has get a tile; empty ones become one "Add more" row of buttons below (UX pass, Dec 10: most tiles
  // said "Nothing yet" and pushed the real ones apart).
  const empty = [];
  const tile = (pageId, lines, actions) => {
    const p = pageOf(pageId);
    if (!lines.some(Boolean)) {
      empty.push([p, actions]);
      return null;
    }
    return el(
      "section",
      { class: "tile" },
      el(
        "button",
        { type: "button", class: "tile-head", onclick: () => go(pageId) },
        icon(p.icon, "tile-icon"),
        el(
          "span",
          {},
          el("strong", { text: p.title }),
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
  const n = (path, key) => {
      const v = project.files[path]?.[key];
      return Array.isArray(v) ? v.length : v ? Object.keys(v).length : 0;
    },
    say = (k, one, many) => (k ? `${k} ${k === 1 ? one : many}` : "");
  main.append(
    el("h3", { text: "What the mod has" }),
    el(
      "div",
      { class: "tiles" },
      tile(
        "cards",
        [
          say(n("cards/cards.json", "add"), "new card", "new cards"),
          say(n("cards/cards.json", "change"), "changed card", "changed cards"),
        ],
        [["New card", () => quickAdd("cards")]],
      ),
      tile(
        "packs",
        [
          say(n("packs.json", "add"), "new pack", "new packs"),
          say(n("packs.json", "change"), "changed pack", "changed packs"),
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
              (c) => c.playable === false,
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
          say(n("relics.json", "add"), "new relic", "new relics"),
          say(n("relics.json", "change"), "changed relic", "changed relics"),
        ],
        [["New relic", () => quickAdd("relics", "add")]],
      ),
      tile(
        "curses",
        [
          say(n("curses.json", "add"), "new curse", "new curses"),
          say(n("curses.json", "change"), "changed curse", "changed curses"),
        ],
        [["New curse", () => quickAdd("curses", "add")]],
      ),
      tile(
        "run",
        [say(n("run.json", "rules"), "rule", "rules")],
        [["New rule", () => quickAdd("run", "rules")]],
      ),
      tile(
        "achievements",
        [say(n("achievements.json", "add"), "achievement", "achievements")],
        [["New achievement", () => quickAdd("achievements", "add")]],
      ),
      tile(
        "events",
        [
          say(n("events.json", "events"), "event", "events"),
          say(n("events.json", "emotes"), "emote", "emotes"),
        ],
        [["New event", () => quickAdd("events", "events")]],
      ),
      tile("menus", [
        say(n("menus.json", "menus"), "menu", "menus"),
        say(n("menus.json", "main"), "main menu card", "main menu cards"),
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
          Object.keys(project.text).filter((p) => project.text[p]?.trim())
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
          ...empty.map(([p, actions]) => {
            const [label, run] = actions?.[0] || [p.title, () => go(p.id)];
            return el(
              "button",
              { type: "button", class: "add", onclick: run },
              icon(p.icon),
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
let folder = "assets/sfx/";
// What uses a file of the mod: the names shown on the Pictures & sounds page.
function usedByList(path) {
  const f = project.files,
    out = [],
    under = path.replace(/^assets\//, ""),
    cardsJ = f["cards/cards.json"] || {};
  const art = /^cards\/art\/(\d+)\./.exec(path);
  if (art) {
    const c = (cardsJ.add || []).find((c) => String(c.id) === art[1]);
    out.push(
      c
        ? `Card picture: ${c.name || art[1]}`
        : cardsJ.change?.[art[1]]
          ? `Picture of game card ${art[1]}`
          : `Picture of card ${art[1]}`,
    );
  }
  if (f["mod.json"]?.icon === path) out.push("Mod icon");
  for (const p of f["packs.json"]?.add || [])
    if (path === `assets/packs/${p.id}.jpg`)
      out.push(`Pack picture: ${p.name || p.id}`);
  for (const r of f["relics.json"]?.add || [])
    if (r.art && path === `assets/relics/${r.art}`)
      out.push(`Relic picture: ${r.name || r.key}`);
  for (const c of f["characters.json"]?.add || []) {
    if (c.sprite === under) out.push(`Portrait: ${c.name || c.key}`);
    if (c.background === under) out.push(`Background: ${c.name || c.key}`);
  }
  for (const a of f["achievements.json"]?.add || [])
    if (a.image === under) out.push(`Achievement: ${a.name || a.id}`);
  for (const e of f["events.json"]?.emotes || [])
    if (e.image === path || e.sound === path)
      out.push(`Emote${e.text ? ": " + e.text : ""}`);
  for (const e of f["events.json"]?.events || [])
    for (const a of e.do || [])
      if (a.image === path || a.sound === path)
        out.push(`Event: ${e.on || "?"}`);
  for (const c of f["menus.json"]?.main || [])
    if (path === `assets/menu/${c.art}.jpg`)
      out.push(`Main menu card: ${c.label || c.art}`);
  for (const m of Object.values(f["menus.json"]?.menus || {}))
    for (const i of m.items || [])
      if (i.image === path) out.push(`Menu: ${m.title || "?"}`);
  if (!out.length) {
    const all = JSON.stringify(f) + Object.values(project.text).join("\n");
    if (all.includes(path) || all.includes(under))
      out.push("Named in the mod's files or code");
  }
  return out;
}
// Where a file of the mod can be used, as [group, label, apply()]. Pictures that belong to one thing are copied to its
// path (a relic picture is cropped to a square); the rest point at the file.
function linkTargets(path) {
  const f = project.files,
    out = [],
    a = project.assets[path],
    img = isImage(path),
    under = path.replace(/^assets\//, "");
  const asFile = () =>
    new File([a.bytes], path.split("/").pop(), { type: a.type });
  const copy = async (to, square) => {
    let x = asFile();
    if (square) x = (await squareImage(x, square)).file;
    if (to !== path) await addAsset(to, x);
    return to;
  };
  const ext = /png$/i.test(path) ? "png" : "jpg";
  if (img) {
    out.push([
      "Mod",
      "Mod icon (cropped to a square)",
      async () => {
        const m = file("mod.json");
        if (m.icon && m.icon !== "icon.png") removeAsset(m.icon);
        m.icon = await copy("icon.png", 256);
      },
    ]);
    for (const c of f["cards/cards.json"]?.add || [])
      if (c.id)
        out.push([
          "Card pictures",
          c.name || String(c.id),
          async () => {
            for (const x of ["jpg", "png"])
              if (`cards/art/${c.id}.${x}` !== path)
                removeAsset(`cards/art/${c.id}.${x}`);
            await copy(`cards/art/${c.id}.${ext}`);
          },
        ]);
    for (const id of Object.keys(f["cards/cards.json"]?.change || {}))
      out.push([
        "Card pictures",
        `Game card ${game.cards.find((c) => c[0] === Number(id))?.[1] || id}`,
        async () => {
          await copy(`cards/art/${id}.${ext}`);
        },
      ]);
    for (const r of f["relics.json"]?.add || [])
      if (r.key)
        out.push([
          "Relic pictures (cropped to a square)",
          r.name || r.key,
          async () => {
            await copy(`assets/relics/${r.key}.png`, 512);
            r.art = `${r.key}.png`;
          },
        ]);
    for (const c of f["characters.json"]?.add || []) {
      out.push([
        "Duelist portraits",
        c.name || c.key || "?",
        async () => {
          if (path.startsWith("assets/")) c.sprite = under;
          else
            c.sprite = (
              await copy(`assets/characters/${c.key || "duelist"}.${ext}`)
            ).replace(/^assets\//, "");
        },
      ]);
      out.push([
        "Duelist backgrounds",
        c.name || c.key || "?",
        async () => {
          if (path.startsWith("assets/")) c.background = under;
          else
            c.background = (
              await copy(
                `assets/characters/${c.key || "duelist"}-background.${ext}`,
              )
            ).replace(/^assets\//, "");
        },
      ]);
    }
    for (const p of f["packs.json"]?.add || [])
      if (p.id)
        out.push([
          "Pack pictures",
          p.name || p.id,
          async () => {
            await copy(`assets/packs/${p.id}.jpg`);
          },
        ]);
    for (const ach of f["achievements.json"]?.add || [])
      out.push([
        "Achievement pictures",
        ach.name || ach.id || "?",
        async () => {
          if (path.startsWith("assets/")) ach.image = under;
          else
            ach.image = (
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
async function useFor(path, rerender) {
  const targets = linkTargets(path),
    select = el("select", { "aria-label": "Use it for" });
  const groups = new Map();
  targets.forEach(([g, label], i) => {
    if (!groups.has(g)) groups.set(g, el("optgroup", { label: g }));
    groups.get(g).append(el("option", { value: String(i), text: label }));
  });
  select.append(...groups.values());
  const v = await ask({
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
  if (v !== "ok") return;
  const t = targets[Number(select.value)];
  if (!t) return;
  await t[2]();
  changed();
  rerender();
  toast(`Used for ${t[0].toLowerCase()}: ${t[1]}.`, { level: "ok" });
}
function renderAssets(rerender) {
  const select = el(
    "select",
    { "aria-label": "Folder" },
    ...FOLDERS.map(([v, l]) => el("option", { value: v, text: `${l} (${v})` })),
  );
  select.value = folder;
  select.onchange = () => {
    folder = select.value;
  };
  const pick = el("input", { type: "file", multiple: true, hidden: true });
  const addFiles = async (list) => {
    let n = 0;
    for (const f of list) {
      const p = (folder + f.name).replace(/^\/+/, "");
      if (TEXT_FILE.test(p)) {
        toast(`${f.name}: code and text files go under "All code files".`, {
          level: "error",
        });
        continue;
      }
      await addAsset(p, f);
      n++;
    }
    if (n) {
      changed();
      rerender();
      toast(`Added ${n} file${n > 1 ? "s" : ""}.`, { level: "ok" });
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
  for (const p of Object.keys(project.assets).sort()) {
    const g = p.slice(0, p.lastIndexOf("/") + 1) || "/";
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(p);
  }
  if (!groups.size)
    main.append(
      el("p", { class: "muted", text: "No pictures or sounds yet." }),
    );
  for (const [g, paths] of groups)
    main.append(
      el(
        "h3",
        { class: "folder-title" },
        icon("folder"),
        el("span", { text: g }),
        el("small", { class: "muted", text: ` ${paths.length}` }),
      ),
      el(
        "div",
        { class: "assets" },
        ...paths.map((p) => {
          const a = project.assets[p],
            url = assetURL(p),
            uses = usedByList(p),
            used = uses.length;
          return el(
            "div",
            { class: "asset" + (used ? "" : " unused") },
            isImage(p)
              ? el("img", { src: url, alt: "" })
              : isAudio(p)
                ? el(
                    "div",
                    { class: "asset-audio" },
                    icon("sound", "big"),
                    el("audio", { src: url, controls: true, preload: "none" }),
                  )
                : el("div", { class: "asset-audio" }, icon("file", "big")),
            el("span", {
              class: "asset-name",
              text: p.split("/").pop(),
              title: p,
            }),
            el("small", {
              class: "muted",
              text: `${Math.max(1, Math.round(byteSize(a.bytes) / 1024))} KB`,
            }),
            used
              ? el(
                  "small",
                  { class: "uses" },
                  ...uses.slice(0, 3).map((u) => el("span", { text: u })),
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
                  onclick: () => useFor(p, rerender),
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
                      await navigator.clipboard.writeText(p);
                      toast("Path copied.", { level: "ok" });
                    } catch {
                      toast(p);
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
                    const old = removeAsset(p);
                    changed();
                    rerender();
                    toast(`Removed ${p}.`, {
                      action: {
                        label: "Undo",
                        icon: "undo",
                        run: () => {
                          project.assets[p] = old;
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
const LANG_NAMES = {
  de: "Deutsch",
  es: "Español",
  fr: "Français",
  it: "Italiano",
  ja: "日本語",
  ko: "한국어",
  pt: "Português",
  zh: "中文",
};
function renderTexts(rerender) {
  if (!allLanguages().includes(lang)) lang = "fr";
  const name = (l) =>
    LANG_NAMES[l] || project.files[`i18n/${l}.json`]?.language?.name || l;
  const tabs = el(
    "div",
    { class: "segmented langs", role: "tablist" },
    ...allLanguages().map((l) =>
      el(
        "button",
        {
          type: "button",
          role: "tab",
          "aria-selected": String(l === lang),
          class: l === lang ? "on" : "",
          onclick: () => {
            lang = l;
            rerender();
          },
        },
        el("strong", { text: l.toUpperCase() }),
        el("small", { text: name(l) }),
      ),
    ),
    el(
      "button",
      {
        type: "button",
        title: "Add a language the game does not have",
        onclick: () => {
          adding.hidden = !adding.hidden;
          if (!adding.hidden) code.focus();
        },
      },
      icon("plus"),
      el("small", { text: "Add a language" }),
    ),
  );
  // A new language (user 2026-12-07): the game lists it in its language picker while the mod is on. It has no official
  // card texts, so cards stay English unless translated below.
  const code = el("input", {
      type: "text",
      placeholder: "nl",
      "aria-label": "Language code",
      maxlength: 12,
    }),
    lname = el("input", {
      type: "text",
      placeholder: "Nederlands",
      "aria-label": "Language name",
    }),
    locale = el("input", {
      type: "text",
      placeholder: "nl-NL",
      "aria-label": "Locale (dates and numbers)",
    });
  const adding = el(
    "div",
    { class: "add-language", hidden: true },
    el("label", {}, el("span", { text: "Code" }), code),
    el("label", {}, el("span", { text: "Name, in that language" }), lname),
    el("label", {}, el("span", { text: "Locale" }), locale),
    el(
      "button",
      {
        type: "button",
        class: "primary",
        onclick: () => {
          const c = code.value.trim().toLowerCase();
          if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(c)) {
            toast(
              "A language code is 2 or 3 letters, like nl or tr (a region may follow: pt-pt).",
              { level: "error" },
            );
            return;
          }
          if (["en", ...LANGUAGES].includes(c)) {
            toast(
              `The game already has ${c.toUpperCase()}: translate it in its tab.`,
              { level: "error" },
            );
            return;
          }
          if (project.files[`i18n/${c}.json`]?.language) {
            toast(`This mod already adds ${c.toUpperCase()}.`, {
              level: "error",
            });
            return;
          }
          project.files[`i18n/${c}.json`] = {
            ...(project.files[`i18n/${c}.json`] || {}),
            language: {
              name: lname.value.trim() || c.toUpperCase(),
              locale: locale.value.trim() || c,
            },
          };
          lang = c;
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
              lang = "fr";
              changed();
              rerender();
              toast(`Removed ${info.name || path}.`, {
                action: {
                  label: "Undo",
                  icon: "undo",
                  run: () => {
                    project.files[path] = old;
                    lang = path.slice(5, -5);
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
  // The mod's own cards, as a table: name and text per card.
  const cards = [
    ...(project.files["cards/cards.json"]?.add || [])
      .filter((c) => c.id)
      .map((c) => [String(c.id), c.name, c.desc || cardText(c)]),
    ...Object.entries(project.files["cards/cards.json"]?.change || {}).map(
      ([id, c]) => [
        id,
        c.name || game.cards.find((x) => x[0] === Number(id))?.[1],
        c.desc || "",
      ],
    ),
  ];
  const box = el(
    "fieldset",
    { class: "list" },
    el(
      "div",
      { class: "list-head" },
      icon("card"),
      el("strong", { text: "Cards" }),
      el("span", { class: "count", text: String(cards.length || "") }),
    ),
  );
  if (!cards.length)
    box.append(el("p", { class: "muted", text: "The mod has no cards yet." }));
  for (const [id, name, text] of cards) {
    const cur = data.cards?.[id] || [],
      set = (i, v) => {
        const c = (data.cards ??= {}),
          row = [...(c[id] || ["", ""])];
        row[i] = v;
        if (row.every((x) => !x)) delete c[id];
        else c[id] = row;
        changed();
      };
    const n = el("input", {
        type: "text",
        value: cur[0] || "",
        placeholder: name || "",
        "aria-label": `${name} name in ${lang}`,
      }),
      t = el("textarea", {
        rows: 2,
        placeholder: text || "",
        "aria-label": `${name} text in ${lang}`,
      });
    t.value = cur[1] || "";
    n.oninput = () => set(0, n.value);
    t.oninput = () => set(1, t.value);
    box.append(
      el(
        "div",
        { class: "tr-card" },
        peekable(
          el("img", { class: "thumb", src: cardArtURL(id) || "", alt: "" }),
          id,
        ),
        el(
          "div",
          { class: "grow" },
          el("small", { class: "muted", text: `${name || "Card"} · ${id}` }),
          n,
          t,
        ),
      ),
    );
  }
  main.append(box);
}

// ---- All code files ----------------------------------------------------------------------------------------------------
let codePath = null;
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
const KINDS = [
  ["code/main.js", "JavaScript: runs when the game starts"],
  ["code/deck-builder.js", "JavaScript: the deck builder screen"],
  ["code/opponent-select.js", "JavaScript: the next-opponent screen"],
  ["code/python/hooks.py", "Python hooks"],
  ["code/lua/global.lua", "Lua: every duel"],
  ["ui/style.css", "Styles (CSS)"],
  ["rules/my-rule.lua", "Lua: a duel rule"],
  ["relics/my_relic.lua", "Lua: a relic"],
  ["cards/scripts/c201000001.lua", "Lua: a card script"],
];
function usedOf(p) {
  let m = /^cards\/scripts\/c(\d+)\.lua$/.exec(p);
  if (m) {
    const c = (project.files["cards/cards.json"]?.add || []).find(
      (c) => String(c.id) === m[1],
    );
    return c
      ? `Card ${c.name || m[1]}`
      : project.files["cards/cards.json"]?.change?.[m[1]]
        ? `Changed card ${m[1]}`
        : "No card with this ID";
  }
  m = /^relics\/(.+)\.(lua|py)$/.exec(p);
  if (m)
    return (project.files["relics.json"]?.add || []).some((r) => r.key === m[1])
      ? `Relic ${m[1]}`
      : project.files["relics.json"]?.change?.[m[1]]
        ? `Changed relic ${m[1]}`
        : "No relic with this key";
  m = /^curses\/(.+)\.lua$/.exec(p);
  if (m)
    return (project.files["curses.json"]?.add || []).some((c) => c.key === m[1])
      ? `Curse ${m[1]}`
      : project.files["curses.json"]?.change?.[m[1]]
        ? `Changed curse ${m[1]}`
        : "No curse with this key";
  if (/^rules\//.test(p))
    return JSON.stringify(project.files).includes(p)
      ? "A duel_start rule"
      : "No rule names this file";
  return "";
}
function renderCode(rerender) {
  const paths = Object.keys(project.text)
    .filter((p) => !p.endsWith(".ydk"))
    .sort();
  codePath = paths.includes(codePath) ? codePath : paths[0] || null;
  const list = el("aside", { class: "code-list" });
  for (const [re, title, iconName] of CODE_GROUPS) {
    const mine = paths.filter(
      (p) => re.test(p) && CODE_GROUPS.find((g) => g[0].test(p))[1] === title,
    );
    if (!mine.length) continue;
    list.append(
      el("div", { class: "nav-title", text: title }),
      ...mine.map((p) =>
        el(
          "button",
          {
            type: "button",
            class: "nav-page" + (p === codePath ? " active" : ""),
            onclick: () => {
              codePath = p;
              rerender();
            },
          },
          icon(iconName),
          el("span", { class: "grow", text: p.split("/").pop() }),
          project.text[p]?.trim()
            ? null
            : el("small", { class: "muted", text: "empty" }),
        ),
      ),
    );
  }
  const kind = el(
      "select",
      { "aria-label": "Kind of file" },
      ...KINDS.map(([v, l]) => el("option", { value: v, text: l })),
    ),
    name = el("input", {
      type: "text",
      value: KINDS[0][0],
      "aria-label": "File path",
    });
  kind.onchange = () => {
    name.value = kind.value;
  };
  const add = () => {
    const p = name.value.trim().replace(/^\/+/, "");
    if (!p || !TEXT_FILE.test(p)) {
      toast("A .js, .py, .lua or .css path, e.g. code/main.js", {
        level: "error",
      });
      return;
    }
    project.text[p] ??=
      TEMPLATES[p] || (p.endsWith(".lua") ? "-- " + p + "\n" : "");
    codePath = p;
    changed();
    rerender();
  };
  list.append(
    el(
      "div",
      { class: "new-file" },
      el("div", { class: "nav-title", text: "New file" }),
      kind,
      name,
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
function renderCheck(rerender) {
  const results = check(game),
    level = (l) => results.filter((r) => r.level === l);
  const LV = {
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
  for (const l of ["error", "warning", "note", "ok"]) {
    const list = level(l);
    if (!list.length) continue;
    main.append(
      el(
        "h3",
        { class: "check-title " + l },
        icon(LV[l][0]),
        el("span", { text: `${LV[l][1]} (${list.length})` }),
      ),
      el(
        "ul",
        { class: "checks" },
        ...list.map((r) => {
          const target = GUESS.find(([re]) => re.test(r.text))?.[1];
          // A check that knows its fix gets a button for it, with Undo (Dec 14).
          const fix = r.fix
            ? el(
                "button",
                {
                  type: "button",
                  class: "chip-link",
                  onclick: async () => {
                    const undo = await r.fix.run();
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
                el("span", { text: r.fix.label }),
              )
            : null;
          return el(
            "li",
            { class: r.level },
            icon(LV[l][0]),
            el("span", { class: "grow", text: r.text }),
            fix,
            target && l !== "ok"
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
          ...testState.log.map((r) =>
            el(
              "li",
              { class: r.level },
              el("span", { text: `${r.at} · ${r.text}` }),
            ),
          ),
        )
      : "",
  );
}
async function errorsOK(what) {
  const problems = check(game).filter((r) => r.level === "error");
  if (!problems.length) return true;
  const v = await ask({
    title: `${problems.length} error${problems.length > 1 ? "s" : ""} found`,
    icon: "error",
    text: [
      problems
        .slice(0, 5)
        .map((p) => "• " + p.text)
        .join("\n"),
      `${what} anyway?`,
    ],
    buttons: [
      { label: "See the errors", value: "see", kind: "primary" },
      { label: `${what} anyway`, value: "go" },
      { label: "Cancel", value: null },
    ],
  });
  if (v === "see") go("check");
  return v === "go";
}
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
const testStatus = document.querySelector("#test-status");
onTestChange(() => {
  testStatus.hidden = !testState.text;
  testStatus.textContent = testState.text;
  testStatus.className = "test-status " + testState.level;
  if (page === "check") render();
});
async function download() {
  if (!(await errorsOK("Export"))) return;
  await fetchRealPictures();
  await storeAllCardImages();
  await drawMissingBoxes();
  await save();
  const blob = await exportZip(),
    m = project.files["mod.json"] || {},
    name = `${m.id || "mod"}-${m.version || "1.0.0"}.zip`;
  const a = el("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  toast(`Exported ${name}.`, { level: "ok" });
}
// A new mod starts blank or from the sample mod (user 2026-12-09: "ask the player to start from blank or from the
// sample mod"); the sample is the full example, one thing on every page.
async function newMod() {
  const v = await ask({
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
  if (v === "export") {
    await download();
    return;
  }
  if (v === "sample") {
    await loadExample(SAMPLE);
    return;
  }
  if (v !== "new") return;
  blank();
  forgetURLs();
  selectCard(null);
  changed();
  go("mod");
}
const SAMPLE = "everything-sample";
const openMod = () => document.querySelector("#import-file").click();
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
async function openExample(only) {
  let list = [];
  try {
    list = await fetch("examples/index.json").then((r) => r.json());
  } catch {}
  if (!list.length) {
    toast("The example mods could not be loaded.", { level: "error" });
    return;
  }
  const id = only
    ? list.some((e) => e.id === only) &&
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
      : list.some((e) => e.id === only)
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
            ...list.map((x) =>
              el("li", {}, el("b", { text: x.name }), " — " + x.what),
            ),
          ),
        ],
        buttons: [
          ...list.map((x) => ({ label: x.name, value: x.id })),
          { label: "Cancel", value: null },
        ],
      });
  const x = list.find((e) => e.id === id);
  if (!x) return;
  await loadExample(x.id, x.name);
}
// Replaces the mod with examples/<id>.zip.
async function loadExample(id, name) {
  if (!name)
    try {
      name = (await fetch("examples/index.json").then((r) => r.json())).find(
        (e) => e.id === id,
      )?.name;
    } catch {}
  const x = { id, name: name || id };
  try {
    const blob = await fetch(`examples/${x.id}.zip`).then((r) => {
      if (!r.ok) throw Error("The example could not be loaded.");
      return r.blob();
    });
    // Its cards come with their art only (cards/art-source): the pictures are drawn here, as for a card made in the Maker
    // (user, 2026-12-09: "the images should be generated on the spot to show players how it usually works").
    await importZip(new File([blob], x.id + ".zip"));
    migrateStartingPacks();
    await storeAllCardImages();
    forgetURLs();
    selectCard(null);
    changed();
    go("home");
    fetchRealPicturesSoon(render);
    toast(`Opened the example ${x.name}.`, { level: "ok" });
  } catch (error) {
    toast(error.message, { level: "error" });
  }
}
document.querySelector("#import-file").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  const v = await ask({
    title: `Open ${f.name}?`,
    icon: "open",
    text: "It replaces the mod you are making. Export that one first to keep a copy.",
    buttons: [
      { label: "Open it", value: true, kind: "primary" },
      { label: "Cancel", value: null },
    ],
  });
  if (!v) return;
  try {
    await importZip(f);
    const moved = migrateStartingPacks();
    await storeAllCardImages();
    fetchRealPicturesSoon(render);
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
        ? `Opened ${f.name}. Card IDs moved to 201,000,000 and up: ${renumbered.map(([a, b]) => a + " → " + b).join(", ")}. Export it again for the game.`
        : `Opened ${f.name}.`,
      { level: "ok", seconds: renumbered.length ? 12 : 3.5 },
    );
  } catch (error) {
    toast(error.message, { level: "error" });
  }
};
// Right-click any card to read it (card-peek.js).
installCardPeek();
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
const data = await (await fetch("data/game-data.json")).json();
// EDOPro's archetype names and set codes for a card's "Archetypes" (tools/export_mod_maker_data.py archetype_names).
data.archetypes = await fetch("data/archetypes.json")
  .then((r) => (r.ok ? r.json() : []))
  .catch(() => []);
setArchetypeRows(data.archetypes);
setGame(data);
setupBlocks(data);
setBlockEditor(openBlockEditor, relicText);
await load();
if (migrateStartingPacks()) saveSoon();
header();
fetchRealPicturesSoon(() => render());
page = hashPage();
history.replaceState(
  { page },
  "",
  page === "home" ? location.pathname + location.search : "#" + page,
);
render();
if (renumbered.length)
  toast(
    `Card IDs moved to 201,000,000 and up (the old ones belong to the game's randomized cards): ${renumbered.map(([a, b]) => a + " → " + b).join(", ")}.`,
    { seconds: 12 },
  );
saveState.replaceChildren(
  icon("check"),
  el("span", { text: "Saved on this device" }),
);
saveState.className = "save-state saved";
globalThis.modMaker = { project, game: () => game, render, cardId, go };
