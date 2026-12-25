// Deck builder rework (user, 2026-12-15): the top row every deck editor shares. Seven boxes that each open a grid of
// choices (card frame, subtype, Attribute, Type, Level, initial letter, and the effect search window), a clear-search and
// a clear-all button, and a search box that filters as you type. The filters live in card-search.js's searches[key], so
// the old search window, the card links and the editors' caches all see the same state.
// A host (deckBarHost) tells the bar which cards its editor holds and how to redraw it.
// Cost: markup only; one click and one input listener for the whole page; a grid window is built when a box is tapped.
import {
  searches,
  LEVEL_FILTERS,
  MONSTER_RACES,
  LIVE_SEARCH_MS,
} from "../cards/card-search.js";
import {
  frameChoices,
  subtypeChoices,
  LETTERS,
  isCardFrame,
  isCardSubtype,
  hasInitial,
  filterValues,
} from "./deck-filters.js";
import { TYPES } from "../cards/card-genres.js";
import { t } from "../core/i18n.js";

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const ATTRIBUTES = [
  "EARTH",
  "WATER",
  "FIRE",
  "WIND",
  "LIGHT",
  "DARK",
  "DIVINE",
];
const orb = (a) => `assets/icons/attribute-orbs/${String(a).toLowerCase()}.png`;
const typeIcon = (race) => {
  const file = TYPES[String(race).replace(/[^a-z]/gi, "")];
  return file ? `assets/icons/yugipedia/${file}` : "";
};
const STAR = "assets/icons/level-star.png",
  EFFECT_ICON = "assets/icons/yugipedia/genres-search-deck.png";
// What each box says when its filter is off.
const ALL = "All",
  LETTER_ALL = "A–Z";

// ---- hosts ----
// {cards(): the editor's cards, render(): redraw it, tab()/setTab(key)/tabs(): a mod's own deck tabs (optional)}
const hosts = new Map();
export function deckBarHost(key, host) {
  hosts.set(key, host);
}
const stateOf = (key) => searches[key] || {};
// The values picked in one row (an older single string reads as a list of one).
const picked = (key, kind) => filterValues(stateOf(key)[kind]);
const edit = (key, change) => {
  const next = { effects: [], ...stateOf(key) };
  change(next);
  searches[key] = next;
};

// The editors' older type tabs (All, Monster, Spell, Trap, Extra Deck) still exist as state: the controller's shoulder
// buttons step them, card links reset them. The frame box shows them as the frame they stand for.
const TAB_FRAMES = {
  Monster: "monster",
  Spell: "spell",
  Trap: "trap",
  Extra: "fusion",
};
// ---- faces ----
// A small card in the frame's colour (CSS .frame-face.f-<id>).
const frameFace = (id) =>
  `<i class="frame-face f-${esc(id)}" aria-hidden="true"></i>`;
const SYMBOLS = {
  "quick-play":
    '<path d="M13.500 2 5 13.500h5.500L9.500 22 19 9.500h-5.500z"/>',
  "continuous-spell":
    '<path fill="none" stroke="currentColor" stroke-width="2.6" d="M12 12c-1.800-2.700-3.400-4-5.300-4a4 4 0 0 0 0 8c1.900 0 3.500-1.300 5.300-4zm0 0c1.800 2.700 3.400 4 5.300 4a4 4 0 0 0 0-8c-1.900 0-3.500 1.300-5.300 4z"/>',
  equip: '<path d="M9.500 3h5v6.500H21v5h-6.500V21h-5v-6.500H3v-5h6.500z"/>',
  field:
    '<path d="m12 2 2.900 7.100L22 12l-7.100 2.900L12 22l-2.900-7.100L2 12l7.100-2.900z"/>',
  "ritual-spell":
    '<path d="M12.500 2c.6 4.200 5.500 6 5.500 11.200A6 6 0 0 1 6 13.200c0-2.100.9-3.600 2.100-4.700.1 2 .9 3 2 3.200C9.900 8.300 9.700 5 12.500 2z"/>',
  counter:
    '<path d="M10 4 3.500 10.500 10 17v-4h4.200a2.300 2.300 0 0 1 0 4.600H11V21h3.200a5.700 5.700 0 0 0 0-11.400H10z"/>',
};
SYMBOLS["continuous-trap"] = SYMBOLS["continuous-spell"];
const GENRE_ICONS = {
  flip: "genres-flip-effect.png",
  toon: "genres-toon.png",
  spirit: "genres-spirit.png",
  union: "genres-union.png",
};
// A subtype: the game's icon for the monster ones, the Spell or Trap frame with the property's symbol for the rest.
function subtypeFace(id, group, label) {
  if (GENRE_ICONS[id])
    return `<img class="deck-bar-icon" src="assets/icons/yugipedia/${GENRE_ICONS[id]}" alt="" draggable="false">`;
  if (group === "monster")
    return `<b class="deck-bar-text small">${esc(label)}</b>`;
  return `<i class="frame-face f-${group} with-symbol" aria-hidden="true">${SYMBOLS[id] ? `<svg viewBox="0 0 24 24" fill="currentColor">${SYMBOLS[id]}</svg>` : ""}</i>`;
}
const text = (label, cls = "") =>
  `<b class="deck-bar-text${cls ? " " + cls : ""}">${esc(label)}</b>`;
// "All" in the player's language, sized to stay inside its box (TUTTE, すべて and الجميع are wider than ALL).
const allText = (cls = "") => {
  const word = t(ALL),
    width = [...word].reduce(
      (n, ch) => n + (ch.codePointAt(0) > 0x2e7f ? 1.7 : 1),
      0,
    );
  return `<b class="deck-bar-text${cls ? " " + cls : ""}${width > 4.5 ? " tiny" : width > 3.4 ? " small" : ""}" data-no-i18n>${esc(word)}</b>`;
};
// The effect search window's own filters (effects, card type, ATK/DEF, ★ and ?), shown as a number on its box.
const effectCount = (s) =>
  (s.effects?.length || 0) +
  !!filterValues(s.kind).length +
  !!s.marked +
  !!s.random +
  ["atkMin", "atkMax", "defMin", "defMax"].some(
    (k) => s[k] !== undefined && s[k] !== "",
  );
// Is anything filtered at all? The clear-all button dims when not.
export const deckBarFiltered = (key) => {
  const s = stateOf(key);
  return !!(
    s.q ||
    BOXES.some((kind) => picked(key, kind).length) ||
    effectCount(s)
  );
};

// ---- markup ----
const BOXES = ["frame", "subtype", "attribute", "race", "level", "letter"];
const TITLES = {
  frame: "Card frame",
  subtype: "Card subtype",
  attribute: "Attribute",
  race: "Monster Type",
  level: "Level",
  letter: "First letter",
};
// A box shows the first value picked and, when there are more, how many (the effect box's number badge).
function face(kind, key) {
  const count = picked(key, kind).length;
  return count > 1
    ? `${firstFace(kind, key)}<small data-no-i18n>${count}</small>`
    : firstFace(kind, key);
}
function firstFace(kind, key) {
  const host = hosts.get(key),
    s = Object.fromEntries(BOXES.map((row) => [row, picked(key, row)[0]]));
  if (kind === "frame") {
    if (s.frame) return frameFace(s.frame);
    const tab = host?.tab?.();
    if (TAB_FRAMES[tab]) return frameFace(TAB_FRAMES[tab]);
    const mod =
      tab && tab !== "All" ? host.tabs?.().find((t) => t.key === tab) : null;
    return mod ? text(mod.label, "small") : allText();
  }
  if (kind === "subtype") {
    const row =
      s.subtype &&
      subtypeChoices([])
        .concat(subtypeChoices(host?.cards?.() || []))
        .find((r) => r[0] === s.subtype);
    return row ? subtypeFace(row[0], row[3], row[1]) : allText();
  }
  // Attribute and Type keep a picture when off, greyed out (the mockup's DIVINE orb and Divine-Beast icon).
  if (kind === "attribute")
    return `<img class="deck-bar-icon${s.attribute ? "" : " off"}" src="${orb(s.attribute || "DIVINE")}" alt="" draggable="false">`;
  if (kind === "race")
    return `<img class="deck-bar-icon${s.race ? "" : " off"}" src="${typeIcon(s.race || "Divine-Beast") || typeIcon("Divine-Beast")}" alt="" draggable="false">`;
  if (kind === "level")
    return `<img class="deck-bar-star" src="${STAR}" alt="" draggable="false">${s.level ? `<b class="deck-bar-text level" data-no-i18n>${esc(s.level)}</b>` : allText("level")}`;
  return s.letter
    ? `<b class="deck-bar-text letter" data-no-i18n>${esc(s.letter)}</b>`
    : `<b class="deck-bar-text small" data-no-i18n>${LETTER_ALL}</b>`;
}
const isOn = (kind, key) => {
  if (picked(key, kind).length) return true;
  const tab = kind === "frame" && hosts.get(key)?.tab?.();
  return !!tab && tab !== "All";
};
// The seven boxes. The last one opens the effect search window through the editors' own [data-effect-search] handlers.
export function deckBarBoxes(key) {
  const s = stateOf(key),
    n = effectCount(s);
  return `<div class="deck-bar" role="group" aria-label="Card filters">${BOXES.map((kind) => `<button type="button" class="deck-bar-box${isOn(kind, key) ? " on" : ""}" data-deck-bar="${kind}" data-deck-bar-key="${esc(key)}" title="${TITLES[kind]}" aria-label="${TITLES[kind]}" aria-haspopup="dialog">${face(kind, key)}</button>`).join("")}<button type="button" class="deck-bar-box deck-bar-effects${n ? " on" : ""}" data-effect-search="${esc(key)}" title="Search card text and effects" aria-label="Search card text and effects"><img class="deck-bar-icon" src="${EFFECT_ICON}" alt="" draggable="false">${n ? `<small>${n}</small>` : ""}</button></div>`;
}
// The frames shown: those picked, else the one the editor's older type tab stands for.
function shownFrames(key) {
  const frames = picked(key, "frame"),
    frame = TAB_FRAMES[hosts.get(key)?.tab?.() || "All"];
  return frames.length || !frame ? frames : [frame];
}
// Direct access to the three broad frames. The frame window and quick buttons share the same selection: each toggles
// its frame, All clears them.
export function deckQuickTypes(key) {
  const tab = hosts.get(key)?.tab?.() || "All",
    frames = shownFrames(key),
    isActive = (value) =>
      value ? frames.includes(value) : !frames.length && tab === "All";
  return `<div class="deck-quick-types" role="group" aria-label="Card type">${[
    ["", "All"],
    ["monster", "Monster"],
    ["spell", "Spell"],
    ["trap", "Trap"],
  ]
    .map(
      ([value, label]) =>
        `<button type="button" class="${isActive(value) ? "active" : ""}" data-deck-bar="quick-frame" data-deck-bar-key="${esc(key)}" data-frame="${value}" aria-pressed="${isActive(value)}">${label}</button>`,
    )
    .join("")}</div>`;
}
// X clears the search box; CA resets every filter through the editors' own [data-effect-search-clear] handlers.
export const deckBarClearSearch = (key) =>
  `<button type="button" class="deck-bar-mini${stateOf(key).q ? " on" : ""}" data-deck-bar="clear-q" data-deck-bar-key="${esc(key)}" title="Clear search" aria-label="Clear search"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 5l14 14M19 5L5 19" fill="none" stroke="currentColor" stroke-width="4.200"/></svg></button>`;
// labelled (Discord UI notes, Dec 20: "CA" read as one more small reset among the boxes): a reset arrow and "Reset filters".
const RESET_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 12a7.5 7.5 0 1 0 2.200-5.300M4.500 4v4h4" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const deckBarClearAll = (
  key,
  filtered = deckBarFiltered(key),
  labelled = false,
) =>
  `<button type="button" class="deck-bar-mini deck-bar-clear-all${labelled ? " labelled" : ""}${filtered ? " on" : ""}" data-effect-search-clear="${esc(key)}" title="Clear all filters" aria-label="Clear all filters">${labelled ? `${RESET_ICON}<span>Reset filters</span>` : "<b data-no-i18n>CA</b>"}</button>`;
export function deckBarClear(key, filtered = deckBarFiltered(key)) {
  return `<div class="deck-bar-clear">${deckBarClearSearch(key)}${deckBarClearAll(key, filtered)}</div>`;
}
// Solo deck editor on desktop (Discord UI notes, Dec 20): the seven boxes and Clear all sit in the Collection's own row
// beside All/Monster/Spell/Trap, where a new player already looks for filters; the top bar keeps the search box.
export const deckBarInRow = (key, filtered) =>
  `<div class="deck-bar-group">${deckBarBoxes(key)}${deckBarClearAll(key, filtered, true)}</div>`;
export const deckBarSearch = (key) =>
  `<input type="search" class="deck-bar-search" data-deck-bar-search="${esc(key)}" placeholder="Search" aria-label="Search names and effect text" value="${esc(stateOf(key).q)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">`;
// Boxes, clear buttons and search box in one row, for editors that keep their own header (Tag, Draft Duels, Collector).
export const deckBarRow = (key, filtered) =>
  `<div class="deck-bar-row">${deckBarBoxes(key)}${deckBarClear(key, filtered)}${deckBarSearch(key)}</div>`;
// The Clear deck button in the Deck pane's heading (card-search.js splitDeckMarkup page.deckTools). It presses the
// editor's own Deselect all button, so each editor keeps its own confirm and rules.
export const deckPaneClear =
  '<button type="button" class="deck-pane-clear" data-deck-bar="clear-deck" title="Deselect all" aria-label="Deselect all"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18"/><rect x="7.500" y="3" width="9" height="18"/><path d="M7.500 3l9 18V3l-9 18"/></svg></button>';

// ---- grids ----
// Every option of a box's grid: { value, label, face, active, none (no card here has it), plain (a bare letter) }.
// The first option, All (value ""), is active while nothing in the row is picked.
function choices(kind, key) {
  const host = hosts.get(key),
    cards = host?.cards?.() || [],
    values = picked(key, kind),
    on = (value) => values.includes(value);
  const some = (test) => cards.some(test);
  if (kind === "frame") {
    const tab = host?.tab?.() || "All",
      shown = shownFrames(key),
      rows = frameChoices(cards).map(([id, label]) => ({
        value: id,
        label,
        face: frameFace(id),
        active: shown.includes(id),
        none: !some((c) => isCardFrame(c, id)),
      }));
    const mods = (host?.tabs?.() || []).map((t) => ({
      value: "tab:" + t.key,
      label: t.label,
      title: t.title,
      face: text(t.label, "small"),
      active: tab === t.key && !values.length,
    }));
    return [
      {
        value: "",
        label: ALL,
        face: allText(),
        active: !values.length && tab === "All",
      },
      ...rows,
      ...mods,
    ];
  }
  if (kind === "subtype")
    return [
      { value: "", label: ALL, face: allText(), active: !values.length },
      ...subtypeChoices(cards).map(([id, label, , group]) => ({
        value: id,
        label,
        face: subtypeFace(id, group, label),
        active: on(id),
        none: !some((c) => isCardSubtype(c, id)),
      })),
    ];
  if (kind === "attribute")
    return [
      { value: "", label: ALL, face: allText(), active: !values.length },
      ...ATTRIBUTES.map((a) => ({
        value: a,
        label: a,
        face: `<img class="deck-bar-icon" src="${orb(a)}" alt="" draggable="false">`,
        active: on(a),
        none: !some((c) => c.attribute === a),
      })),
    ];
  if (kind === "race") {
    const races = [
      ...new Set([
        ...MONSTER_RACES,
        ...cards.filter((c) => c.data?.type & 1).map((c) => c.race),
      ]),
    ]
      .filter(Boolean)
      .sort();
    return [
      { value: "", label: ALL, face: allText(), active: !values.length },
      ...races.map((r) => ({
        value: r,
        label: r,
        face: typeIcon(r)
          ? `<img class="deck-bar-icon" src="${typeIcon(r)}" alt="" draggable="false">`
          : text(r, "small"),
        active: on(r),
        none: !some((c) => c.data?.type & 1 && c.race === r),
      })),
    ];
  }
  if (kind === "level")
    return [
      {
        value: "",
        label: ALL,
        face: `<img class="deck-bar-star" src="${STAR}" alt="" draggable="false">${allText("level")}`,
        active: !values.length,
      },
      ...LEVEL_FILTERS.map(([v, label]) => ({
        value: v,
        label,
        face: `<img class="deck-bar-star" src="${STAR}" alt="" draggable="false"><b class="deck-bar-text level" data-no-i18n>${v}</b>`,
        active: on(v),
      })),
    ];
  return [
    { value: "", label: ALL, face: allText(), active: !values.length },
    ...LETTERS.map((l) => ({
      value: l,
      label: l,
      plain: true,
      face: `<b class="deck-bar-text letter" data-no-i18n>${l}</b>`,
      active: on(l),
      none: !some((c) => hasInitial(c, l)),
    })),
  ];
}
// Tap to select, tap again to deselect (user, 2026-12-25); value "" (All) clears the row. A mod's own deck tab stays one
// choice: picking it clears the frames, and picking a frame leaves it for All. Returns the row's new values.
function toggle(kind, key, value) {
  const host = hosts.get(key);
  if (kind === "frame" && value.startsWith("tab:")) {
    edit(key, (s) => {
      delete s.frame;
    });
    host?.setTab?.(value.slice(4));
    return [];
  }
  // The older type tab (shoulder buttons, card links) counts as its frame being picked.
  const before = kind === "frame" ? shownFrames(key) : picked(key, kind),
    next = !value
      ? []
      : before.includes(value)
        ? before.filter((other) => other !== value)
        : [...before, value];
  edit(key, (s) => {
    if (next.length) s[kind] = next;
    else delete s[kind];
  });
  if (kind === "frame") host?.setTab?.("All");
  return next;
}
// One tap outside a grid (a quick frame button, or a right-click that resets a box): change and redraw at once.
function pick(kind, key, value) {
  toggle(kind, key, value);
  hosts.get(key)?.render?.();
}
// A grid stays open while values are tapped; the editor behind follows LIVE_SEARCH_MS after the last tap, like the search
// window, and at once when it closes. All and a mod's tab close it, since they are one choice; Done (the old × place)
// and the backdrop close it too.
function openGrid(kind, key) {
  const list = choices(kind, key),
    d = document.createElement("dialog");
  d.className = `effect-search deck-bar-grid deck-bar-grid-${kind}`;
  d.innerHTML = `<form method="dialog"><header><strong>${TITLES[kind]}</strong><button value="done" class="deck-bar-done">Done</button></header><div class="deck-bar-options">${list.map((o) => `<button type="button" class="deck-bar-option${o.none ? " none" : ""}${o.plain ? " plain" : ""}" data-value="${esc(o.value)}" aria-pressed="${!!o.active}" title="${esc(o.title || o.label)}"${o.plain ? " data-no-i18n" : ""}><span class="deck-bar-box">${o.face}</span>${o.plain ? "" : `<span class="deck-bar-option-name">${esc(o.label)}</span>`}</button>`).join("")}</div></form>`;
  let redraw = 0,
    changed = false;
  const render = () => {
    clearTimeout(redraw);
    redraw = 0;
    if (!changed) return;
    changed = false;
    hosts.get(key)?.render?.();
  };
  d.addEventListener("click", (e) => {
    if (e.target === d) {
      d.close();
      return;
    } // a tap on the backdrop
    const b = e.target.closest("[data-value]");
    if (!b) return;
    const value = b.dataset.value,
      next = toggle(kind, key, value);
    changed = true;
    if (!value || value.startsWith("tab:")) {
      d.close();
      return;
    }
    for (const option of d.querySelectorAll("[data-value]")) {
      const at = option.dataset.value;
      option.setAttribute(
        "aria-pressed",
        String(at ? next.includes(at) : !next.length),
      );
    }
    clearTimeout(redraw);
    redraw = setTimeout(render, LIVE_SEARCH_MS);
  });
  d.addEventListener("close", () => {
    render();
    d.remove();
  });
  document.body.append(d);
  d.showModal();
  d.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
}

// ---- search box ----
export const DECK_BAR_SEARCH_MS = 300;
let timer = 0;
// Filters after the last letter; the redraw makes a new box, so the caret goes back where it was.
function applySearch(key, value) {
  clearTimeout(timer);
  timer = 0;
  if ((stateOf(key).q || "") === value) return;
  edit(key, (s) => {
    if (value) s.q = value;
    else delete s.q;
  });
  const before = document.activeElement,
    focused =
      before?.matches?.("[data-deck-bar-search]") &&
      before.dataset.deckBarSearch === key,
    at = focused ? [before.selectionStart, before.selectionEnd] : null;
  hosts.get(key)?.render?.();
  if (!focused) return;
  const next = [...document.querySelectorAll("[data-deck-bar-search]")].find(
    (el) => el.dataset.deckBarSearch === key,
  );
  if (next && next !== document.activeElement) {
    next.focus({ preventScroll: true });
    try {
      next.setSelectionRange(at[0], at[1]);
    } catch {}
  }
}
// ---- the Next duel arrow ----
// Pinned (user, Dec 19: "pin the arrow for next duel to the top of the screen so it stays constantly and doesn't
// disappear when you scroll down"; this replaces the Dec 15 "never pin" call). The arrow sits in the editor's header,
// which stays put while only the cards scroll, so it needs nothing on scroll. This clears what the old scroll-away code
// left on an arrow; nothing listens to scrolling any more.
export function scrollDeckArrow(list) {
  const arrow = list?.closest?.(".page")?.querySelector(".deck-count-arrow");
  if (!arrow || !arrow.dataset.scrolled) return;
  delete arrow.dataset.scrolled;
  arrow.style.transform = arrow.style.clipPath = arrow.style.visibility = "";
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("click", (e) => {
    const b = e.target?.closest?.("[data-deck-bar]");
    if (!b) return;
    const kind = b.dataset.deckBar,
      key = b.dataset.deckBarKey;
    if (kind === "clear-deck") {
      b.closest(".page,.cde,#app")
        ?.querySelector(".deck-deselect:not(:disabled)")
        ?.click();
      return;
    }
    if (kind === "clear-q") {
      const box = [...document.querySelectorAll("[data-deck-bar-search]")].find(
        (el) => el.dataset.deckBarSearch === key,
      );
      if (box) box.value = "";
      applySearch(key, "");
      return;
    }
    if (kind === "quick-frame") {
      const value = b.dataset.frame;
      pick("frame", key, value);
      if (e.detail === 0)
        document
          .querySelector(
            `[data-deck-bar="quick-frame"][data-deck-bar-key="${CSS.escape(key)}"][data-frame="${CSS.escape(value)}"]`,
          )
          ?.focus({ preventScroll: true });
      return;
    }
    if (BOXES.includes(kind)) openGrid(kind, key);
  });
  const typed = (e) => {
    const el = e.target;
    if (!el?.matches?.("[data-deck-bar-search]") || e.isComposing) return;
    const key = el.dataset.deckBarSearch;
    clearTimeout(timer);
    timer = setTimeout(() => applySearch(key, el.value), DECK_BAR_SEARCH_MS);
  };
  // Right-click (or a long press) on a filter box resets that filter only (Discord Dec 17; user, Dec 19: "yes").
  document.addEventListener("contextmenu", (e) => {
    const b = e.target?.closest?.("[data-deck-bar]");
    if (!b) return;
    const kind = b.dataset.deckBar,
      key = b.dataset.deckBarKey;
    if (BOXES.includes(kind)) {
      e.preventDefault();
      if (isOn(kind, key)) pick(kind, key, "");
      return;
    }
    if (kind === "quick-frame") {
      e.preventDefault();
      pick("frame", key, "");
      return;
    }
    if (kind === "clear-q") {
      e.preventDefault();
      b.click();
    }
  });
  document.addEventListener("input", typed);
  // Japanese, Chinese and Korean keyboards: filter once the word is chosen, never mid-composition.
  document.addEventListener("compositionend", typed);
  document.addEventListener("keydown", (e) => {
    const el = e.target;
    if (
      e.key !== "Enter" ||
      e.isComposing ||
      !el?.matches?.("[data-deck-bar-search]")
    )
      return;
    e.preventDefault();
    applySearch(el.dataset.deckBarSearch, el.value);
  });
}
