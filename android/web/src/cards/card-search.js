// The card search window ("effect search") and the deck editors' shared layout helpers: effect/Type/Level/card-kind
// filters, the split Deck / Extra Deck / Collection panes and their scroll memory. Used by mobile.js, tag-ui.js,
// draft-ui.js, collector-ui.js, deck-editor-view.js, cpu-deck-editor.js, cpu-viewer.js and card-inspection.js.
import { GENRES, TYPES, CARD_GENRES } from "./card-genres.js";
import { pagedGrid } from "../deck/deck-paging.js";
import { isRandomId } from "../collector/collector-rules.js";
import { cardMark } from "./card-marks.js";
import { cardMatchesQuery } from "../core/i18n.js";
import {
  matchesDeckFilters,
  filterValues,
  passesAny,
} from "../deck/deck-filters.js";
// Every monster Type in the game's card pool (50K survey, Dec 10: Plant and Reptile looked missing because the list only
// held Types the player already owned). Types a mod adds still join from the cards given.
export const MONSTER_RACES = [
  "Aqua",
  "Beast",
  "Beast-Warrior",
  "Dinosaur",
  "Divine-Beast",
  "Dragon",
  "Fairy",
  "Fiend",
  "Fish",
  "Insect",
  "Machine",
  "Plant",
  "Pyro",
  "Reptile",
  "Rock",
  "Sea Serpent",
  "Spellcaster",
  "Thunder",
  "Warrior",
  "Winged Beast",
  "Zombie",
];
export { GENRES, TYPES };
// HTML-escapes a value for markup and attributes.
const TYPE_MONSTER = 1; // engine TYPE_MONSTER bit
const NORMAL_MONSTER = 17; // type bits Monster 1 + Normal 0x10
const MAX_LEVEL = 12;
const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
// [genre, its text pattern or null] for every effect category.
const genreTests = GENRES.map((genre) => [
  genre,
  genre.pattern ? new RegExp(genre.pattern, "i") : null,
]);
// Every Fusion Monster is tagged Fusion support and every Equip Spell Equip cards from its type bits (user, 2026-11-24),
// whatever the hand list or the (maybe translated) text says, so custom and randomized cards can't miss them.
// Type bits: 0x40 Fusion, 0x40000 Equip (plus Spell 2); 17 is Monster 1 + Normal 0x10.
const FUSION = 1 | 0x40,
  EQUIP = 2 | 0x40000,
  byType = (type) =>
    (type & FUSION) === FUSION
      ? "fusion-material"
      : (type & EQUIP) === EQUIP
        ? "equip"
        : "";
// The effect categories ("genres", from card-genres.js) a card has: from the hand-made CARD_GENRES list when the card
// is in it, else from its type flag or by matching its text. Normal Monsters (type bits 1 + 16) have none.
export function genres(card) {
  if (!card || (card.data?.type & NORMAL_MONSTER) === NORMAL_MONSTER) return [];
  const type = card.data?.type | 0,
    own = byType(type),
    ids = CARD_GENRES[card.id];
  if (ids)
    return GENRES.filter((genre) => genre.id === own || ids.includes(genre.id));
  return genreTests
    .filter(
      ([genre, pattern]) =>
        genre.id === own ||
        (genre.flag ? !!(type & genre.flag) : pattern.test(card.desc || "")),
    )
    .map(([genre]) => genre);
}
// The monster's Type icon (assets/icons/yugipedia), or '' for Spells, Traps and unknown Types.
export function typeIcon(card) {
  const file = TYPES[String(card.race || "").replace(/[^a-z]/gi, "")];
  return card.data?.type & TYPE_MONSTER && file
    ? `<img class="genre-icon" src="assets/icons/yugipedia/${file}" alt="" title="${escape(card.race)}">`
    : "";
}
// The row of effect-category icons for every category genres() finds in the card.
export function genreIcons(card) {
  return `<div class="effect-icons" aria-label="Effect categories">${genres(
    card,
  )
    .map(
      (genre) =>
        `<img class="genre-icon" src="assets/icons/yugipedia/${genre.icon}" alt="${escape(genre.name)}" title="${escape(genre.name)}">`,
    )
    .join("")}</div>`;
}
// Level filter: single Levels plus ranges by Tribute count ("1-4" none, "5-6" one, "7-8" and "9-12" two or more).
// Values are "N" or "lo-hi"; monsters only, like the single Levels.
export const LEVEL_RANGES = [
  [1, 4],
  [5, 6],
  [7, 8],
  [9, 12],
];
export const LEVEL_FILTERS = [
  ...LEVEL_RANGES.map(([low, high]) => [
    `${low}-${high}`,
    `Levels ${low}-${high}`,
  ]),
  ...Array.from({ length: MAX_LEVEL }, (_, i) => [
    String(i + 1),
    `Level ${i + 1}`,
  ]),
];
// Cache of "lo-hi" strings already split into numbers.
const levelBounds = new Map();
// True when a monster's Level fits the filter value: one Level ("4") or a range ("5-6").
export function inLevel(card, value) {
  if (!(card.data.type & TYPE_MONSTER)) return false;
  let bounds = levelBounds.get(value);
  if (!bounds) {
    const [low, high = low] = String(value).split("-").map(Number);
    levelBounds.set(value, (bounds = [low, high]));
  }
  return card.level >= bounds[0] && card.level <= bounds[1];
}
// Card type filter (Discord Dec 10, Sigma: Field Spells, Quick-Play, Continuous, only Effect or only Normal Monsters):
// one value per printed card type, read from the type bits. Effect Monster means a Main Deck one (no Fusion or Ritual
// Monsters); Normal Spell and Normal Trap have no other Spell or Trap type. Labels are existing translated terms.
// Engine TYPE_* bits: MON 1, SPELL 2, TRAP 4, NORMAL 0x10, EFFECT 0x20, RITUAL 0x80, TOKEN 0x4000, QUICK 0x10000,
// CONT 0x20000, EQUIP 0x40000, FIELD 0x80000, COUNTER 0x100000.
const MON = 1,
  SPELL = 2,
  TRAP = 4,
  NORMAL = 0x10,
  EFFECT = 0x20,
  FUSION_T = 0x40,
  RITUAL = 0x80,
  TOKEN = 0x4000,
  QUICK = 0x10000,
  CONT = 0x20000,
  EQUIP_T = 0x40000,
  FIELD = 0x80000,
  COUNTER = 0x100000,
  EXTRA_T = 0x40 | 0x2000 | 0x800000 | 0x4000000;
// True when every bit of `whole` is set, (if `bits` is given) one of them is, and none of `none`.
const kindOf = (type, whole, bits, none = 0) =>
  (type & whole) === whole && (!bits || !!(type & bits)) && !(type & none);
export const CARD_KINDS = [
  ["monster", "Monster", (type) => kindOf(type, MON, 0, TOKEN)],
  [
    "normal-monster",
    "Normal Monster",
    (type) => kindOf(type, MON | NORMAL, 0, TOKEN),
  ],
  [
    "effect-monster",
    "Effect Monster",
    (type) => kindOf(type, MON | EFFECT, 0, EXTRA_T | RITUAL | TOKEN),
  ],
  ["fusion-monster", "Fusion Monster", (type) => kindOf(type, MON | FUSION_T)],
  ["ritual-monster", "Ritual Monster", (type) => kindOf(type, MON | RITUAL)],
  ["spell", "Spell Card", (type) => kindOf(type, SPELL)],
  [
    "normal-spell",
    "Normal Spell",
    (type) => kindOf(type, SPELL, 0, QUICK | CONT | EQUIP_T | FIELD | RITUAL),
  ],
  [
    "quick-play-spell",
    "Quick-Play Spell",
    (type) => kindOf(type, SPELL | QUICK),
  ],
  [
    "continuous-spell",
    "Continuous Spell",
    (type) => kindOf(type, SPELL | CONT),
  ],
  ["equip-spell", "Equip Spell", (type) => kindOf(type, SPELL | EQUIP_T)],
  ["field-spell", "Field Spell", (type) => kindOf(type, SPELL | FIELD)],
  ["ritual-spell", "Ritual Spell", (type) => kindOf(type, SPELL | RITUAL)],
  ["trap", "Trap Card", (type) => kindOf(type, TRAP)],
  [
    "normal-trap",
    "Normal Trap",
    (type) => kindOf(type, TRAP, 0, CONT | COUNTER),
  ],
  ["continuous-trap", "Continuous Trap", (type) => kindOf(type, TRAP | CONT)],
  ["counter-trap", "Counter Trap", (type) => kindOf(type, TRAP | COUNTER)],
];
const KIND_TESTS = new Map(CARD_KINDS.map(([value, , test]) => [value, test]));
// True when the card's type bits match a CARD_KINDS filter value ('normal-trap', 'field-spell' ...).
export const isCardKind = (card, value) =>
  !!KIND_TESTS.get(value)?.(card?.data?.type | 0);
// Active filters per search key (one per deck editor): { q, race[], attribute[], level[], kind[], effects[], all, marked,
// random }. A row's list matches any of its values (deck-filters.js filterValues; an older single string still works).
export const searches = {};
// ★ and ? in the search window (user, 2026-11-20, for CITYDRIVER's Favourites and Nori's randomized-cards asks): cards
// marked ★ Yes, and randomized (rainbow) cards. Marks live in a run, so a deck editor names its run with searchMarks.
const markRuns = {};
// Tells search `key` how to find its run (`run` is a function returning it), whose ★ marks the ★ filter reads.
export function searchMarks(key, run) {
  markRuns[key] = run;
}
// [flag, symbol, label] of the ★ and ? toggle buttons in the search window.
const FLAGS = [
  ["marked", "★", "Marked Yes"],
  ["random", "?", "Randomized only"],
];
// ATK and DEF ranges (50K survey, Dec 10): empty boxes ignore that bound; a set bound keeps only monsters whose printed
// value (not "?") is inside it.
const STAT_FIELDS = [
  ["atkMin", "ATK min"],
  ["atkMax", "ATK max"],
  ["defMin", "DEF min"],
  ["defMax", "DEF max"],
];
const statFiltered = (s) =>
  STAT_FIELDS.some(([name]) => s[name] !== undefined && s[name] !== "");
const bound = (v) => (v === undefined || v === "" ? null : Number(v));
function inStats(c, s) {
  if (!(c.data.type & 1)) return false;
  for (const [stat, lo, hi] of [
    [c.atk, s.atkMin, s.atkMax],
    [c.defense, s.defMin, s.defMax],
  ]) {
    const a = bound(lo),
      b = bound(hi);
    if (a === null && b === null) continue;
    if (typeof stat !== "number" || stat < 0) return false;
    if ((a !== null && stat < a) || (b !== null && stat > b)) return false;
  }
  return true;
}
// The search window's dropdowns whose filter holds a list (the deck bar's grids pick several values of each).
const MULTI_FIELDS = ["kind", "race", "attribute", "level"];
// A dropdown shows one value; when its row holds several, this option ("Selected · 3", translated part by part) stands
// for them and keeps them on Apply.
const SEVERAL = "*several*";
// True when `card` passes every active filter of search `key` (effects: all of them when `all`, otherwise any).
export function matchesSearch(card, key) {
  const filters = searches[key] || {};
  if (!card) return false;
  if (filters.random && !isRandomId(card.id)) return false;
  if (filters.marked && cardMark(markRuns[key]?.(), card.id) !== 1)
    return false;
  if (filters.q && !cardMatchesQuery(card, filters.q)) return false;
  if (!passesAny(filters.race, (race) => card.race === race)) return false;
  if (
    !passesAny(filters.attribute, (attribute) => card.attribute === attribute)
  )
    return false;
  if (!passesAny(filters.level, (level) => inLevel(card, level))) return false;
  if (!passesAny(filters.kind, (kind) => isCardKind(card, kind))) return false;
  if (!matchesDeckFilters(card, filters)) return false;
  if (statFiltered(filters) && !inStats(card, filters)) return false;
  if (!filters.effects?.length) return true;
  const tags = genres(card).map((genre) => genre.id);
  return filters.all
    ? filters.effects.every((id) => tags.includes(id))
    : filters.effects.some((id) => tags.includes(id));
}
// While filters are on, a clear button sits next to the search button so one tap resets them.
// activeCount counts the active filters for the button's label.
export function searchButton(key) {
  const filters = searches[key],
    activeCount = filters
      ? (filters.effects?.length || 0) +
        !!filters.q +
        MULTI_FIELDS.filter((name) => filterValues(filters[name]).length)
          .length +
        !!filters.marked +
        !!filters.random +
        statFiltered(filters)
      : 0;
  return `<button type="button" data-effect-search="${key}" title="Search card text and effects" aria-label="Search card text and effects${activeCount ? ", " + activeCount + " filters active" : ""}"><img class="genre-icon" src="assets/icons/yugipedia/genres-search-deck.png" alt="">${activeCount ? `<small>${activeCount}</small>` : ""}</button>${activeCount ? `<button type="button" class="effect-search-clear" data-effect-search-clear="${key}" title="Clear filters" aria-label="Clear filters">×</button>` : ""}`;
}
// Drops every filter of search `key`.
export function clearSearch(key) {
  delete searches[key];
}
// Deck editors (solo and Tag) share the deck-status dropdown, the Deselect icon and the reset button.
export const DECK_STATUS_OPTIONS = [
  ["Any", "Any card"],
  ["In", "In deck"],
  ["Out", "Not in deck"],
  ["First", "Deck first"],
  ["Marked", "Marked first"],
];
// Marked first (user, 2026-11-17): ★ cards, then unmarked ones, then ✕, each group in the chosen sort. Draft Duels have
// no marks, so their editor leaves it out.
export const deselectIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="6" y="3" width="12" height="17" rx="1.6"/><path d="M9 8.5l6 6M15 8.5l-6 6"/></svg>';
// Wide deck editors (2026-11-06): when Auto Deck Card Size would fit 18+ cards per row, solo and Tag split into a Deck pane
// (8 per row) and a Collection pane. Shared by mobile.js and tag-ui.js.
export const DECK_SPLIT_COLUMNS = 18;
// Cards per row Auto fits across `area`, measured with an empty probe grid in `host`; auto-fill keeps empty tracks.
export function autoColumnsAcross(host, area) {
  if (!host || !area) return 0;
  const probe = document.createElement("div");
  probe.className = "cardgrid";
  probe.style.cssText = `position:absolute;visibility:hidden;height:0;width:${area.clientWidth}px`;
  host.append(probe);
  const columns = getComputedStyle(probe)
    .gridTemplateColumns.split(" ")
    .filter(Boolean).length;
  probe.remove();
  return columns;
}
// The Split Deck Editor setting (2026-11-06) also splits smaller editors, from 10 cards per row.
export const DECK_SPLIT_MIN = 10,
  DECK_SPLIT_TABLET = 6;
// Cards per row the editor would show if it split, or 0 to keep one grid. Auto splits from 18 by itself; the setting
// splits any editor showing 10 or more, whether that count is the fixed Deck Card Size or what Auto fits.
const TABLET_SHORT_SIDE_PX = 600;
export function deckSplitColumns(host, area, auto) {
  const html = document.documentElement,
    fixed = html.hasAttribute("data-deck-columns"),
    total = fixed
      ? Number(html.style?.getPropertyValue("--deck-columns")) || 0
      : (auto ?? autoColumnsAcross(host, area)),
    chosen = html.hasAttribute("data-deck-split");
  // Tablets (short side 600px+) fit fewer, bigger cards: with the setting on they split from DECK_SPLIT_TABLET per row
  // (Jilly, Discord 2026-11-27: the split never turned on on an iPad). Phones keep DECK_SPLIT_MIN.
  const tablet =
      typeof innerWidth === "number" &&
      Math.min(innerWidth, innerHeight) >= TABLET_SHORT_SIDE_PX,
    min = tablet ? DECK_SPLIT_TABLET : DECK_SPLIT_MIN;
  return (chosen && total >= min) || (!fixed && total >= DECK_SPLIT_COLUMNS)
    ? total
    : 0;
}
// The Deck side shows 5 per row (8 from 18) and the Collection side the rest, so cards are the same size in both panes.
// Tablet splits under DECK_SPLIT_MIN share the row evenly, so the Collection side never shrinks to one card.
// The Deck side shows 5 per row (8 from 18) and the Collection side the rest, so cards are the same size in both panes.
// Tablet splits under DECK_SPLIT_MIN share the row evenly, so the Collection side never shrinks to one card.
const WIDE_SPLIT_DECK_COLUMNS = 8; // Deck side from DECK_SPLIT_COLUMNS
const SPLIT_DECK_COLUMNS = 5; // Deck side from DECK_SPLIT_MIN
const MIN_PANE_COLUMNS = 2; // a tablet split's Deck side at least
export function splitStyle(total) {
  const deck =
      total >= DECK_SPLIT_COLUMNS
        ? WIDE_SPLIT_DECK_COLUMNS
        : total >= DECK_SPLIT_MIN
          ? SPLIT_DECK_COLUMNS
          : Math.max(MIN_PANE_COLUMNS, Math.floor(total / 2)),
    rest = Math.max(1, total - deck);
  return `style="grid-template-columns:minmax(0,${deck}fr) minmax(0,${rest}fr);--split-deck:${deck};--split-rest:${rest}" data-split-deck="${deck}"`;
}
// `page` ({id, key, after}) draws each pane in pages (deck-paging.js).
// counts: the real card counts when stacks fold copies into one tile (Discord, 2026-11-17: "Deck 10" for 12 cards).
// Discord Dec 1 (firehills; user: "only toggle on if your screen can show 3 or more columns"): the Extra Deck pane folds
// to its heading so a phone sees another row of the Deck. Remembered per device. The Hide/Show button shows only while
// the Deck side has 3 or more columns (data-split-deck from splitStyle; CSS hides it, and the fold, below that).
// localStorage key (save data, keep the name): '1' when the Extra Deck pane is folded.
const EXTRA_HIDDEN_KEY = "ygo-deck-extra-hidden";
// True when this device folded the Extra Deck pane.
export function extraPaneHidden() {
  try {
    return localStorage.getItem(EXTRA_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}
// Remembers the Extra Deck pane fold on this device.
export function setExtraPaneHidden(on) {
  try {
    localStorage.setItem(EXTRA_HIDDEN_KEY, on ? "1" : "0");
  } catch {}
}
// The Hide/Show Extra Deck button in the pane heading; the capture listener below handles its clicks.
export const extraToggle = (hidden) =>
  `<button type="button" class="deck-extra-toggle" data-extra-toggle aria-expanded="${!hidden}" aria-label="${hidden ? "Show Extra Deck" : "Hide Extra Deck"}">${hidden ? "Show" : "Hide"}</button>`;
// One capture listener for every editor: folding needs no redraw, and the editors' own card taps never see the click.
if (typeof document !== "undefined" && document.addEventListener)
  document.addEventListener(
    "click",
    (e) => {
      const button = e.target?.closest?.("[data-extra-toggle]");
      if (!button) return;
      e.preventDefault();
      e.stopPropagation();
      const side = button.closest(".deck-split-side");
      if (!side) return;
      const hide = !side.classList.contains("extra-hidden");
      side.classList.toggle("extra-hidden", hide);
      setExtraPaneHidden(hide);
      button.outerHTML = extraToggle(hide);
    },
    true,
  );
// deck / rest are the card lists of the two sides; extraTab is true while the Extra Deck tab is open; page, counts and
// isExtra are optional (paging, real counts for folded stacks, a test for Extra Deck cards).
export function splitDeckMarkup(
  deck,
  rest,
  cardMarkup,
  extraTab,
  page = null,
  counts = null,
  isExtra = null,
) {
  // A pane's tiles, in pages when `page` is given.
  const tiles = (kind, list) =>
    page
      ? pagedGrid(`${page.id}-${kind}`, page.key, list, cardMarkup, page.after)
      : list.map(cardMarkup).join("");
  const hidden = extraPaneHidden();
  const pane = (kind, title, list, empty) =>
    `<section class="deck-split-pane ${kind}"><h3>${title} <span>${counts?.[kind] ?? list.length}</span>${kind === "deck-extra-pane" ? extraToggle(hidden) : ""}${(kind === "deck-pane" && page?.deckTools) || ""}</h3><div class="deck-split-scroll"><div class="cardgrid">${tiles(kind, list) || (empty ? `<p class="muted">${empty}</p>` : "")}</div></div></section>`;
  const collection = pane(
    "collection-pane",
    "Collection",
    rest,
    extraTab ? "No Extra Deck cards to add." : "Every card is in your deck.",
  );
  // The Extra Deck in its own pane under the Deck (Nori, user 2026-11-24), while any Extra Deck card is shown. An empty one
  // says nothing (user, Dec 15: no explainer text there).
  const extra = isExtra ? deck.filter(isExtra) : [];
  if (!isExtra || (!extra.length && !rest.some(isExtra)))
    return (
      pane(
        "deck-pane",
        "Deck",
        deck,
        "Tap a card in your collection to add it.",
      ) + collection
    );
  return (
    `<div class="deck-split-side${hidden ? " extra-hidden" : ""}">${pane(
      "deck-pane",
      "Deck",
      deck.filter((card) => !isExtra(card)),
      "Tap a card in your collection to add it.",
    )}${pane("deck-extra-pane", "Extra Deck", extra, "")}</div>` + collection
  );
}
// Fusion, Synchro, Xyz and Link: the cards the split's Extra Deck pane holds (extra-deck.js, the game's one rule).
export { EXTRA_DECK_TYPES, isExtraDeckCard } from "../engine/extra-deck.js";
// Real counts per pane when stacks fold copies into one tile; `deck` and `rest` are the unfolded lists.
export function splitCounts(deck, rest, isExtra) {
  let extraCount = 0;
  for (const card of deck) if (isExtra(card)) extraCount++;
  return {
    "deck-pane": deck.length - extraCount,
    "deck-extra-pane": extraCount,
    "collection-pane": rest.length,
  };
}
// Scroll positions of every deck scroller in `root` (one grid, or both split panes), so a redraw can put them back.
const deckScrollers = (root) =>
  [...(root?.querySelectorAll(".deck-split-scroll") || [])].concat(
    root?.querySelector(".draft-card-scroll:not(.deck-split)") || [],
  );
// Keyed by pane, so the Extra Deck pane coming or going doesn't hand one pane's position to another.
const scrollKeys = (list) => {
  const seen = {};
  return list.map((scroller) => {
    const pane =
      scroller.closest?.(".deck-split-pane")?.classList?.[1] || "grid";
    seen[pane] = (seen[pane] || 0) + 1;
    return pane + "#" + seen[pane];
  });
};
// [pane key, scrollTop] pairs that restoreDeckScroll puts back after a redraw.
export const saveDeckScroll = (root) => {
  const list = deckScrollers(root),
    keys = scrollKeys(list);
  return list.map((scroller, index) => [keys[index], scroller.scrollTop]);
};
// Puts back the positions saveDeckScroll took, matching each scroller by its pane key.
export function restoreDeckScroll(root, saved) {
  if (!saved?.length) return;
  const at = new Map(saved),
    list = deckScrollers(root),
    keys = scrollKeys(list);
  list.forEach((scroller, index) => {
    const top = at.get(keys[index]);
    if (top !== undefined) scroller.scrollTop = top;
  });
}
// The × also shows when tab, sort or deck status differ from the default; its handler resets those too.
export function deckSearchButtons(key, filtered) {
  const search = searchButton(key);
  return search.includes("effect-search-clear") || !filtered
    ? search
    : search +
        `<button type="button" class="effect-search-clear" data-effect-search-clear="${key}" title="Reset filters" aria-label="Reset filters">×</button>`;
}
// Delay before the cards behind the open window follow what is typed.
export const LIVE_SEARCH_MS = 300;
// Opens the search window for `key` over `cards`; onApply() redraws the editor when the filters change.
export function openSearch(key, cards, onApply) {
  const filters = structuredClone(searches[key] || { effects: [] }),
    dialog = document.createElement("dialog");
  dialog.className = "effect-search";
  // [value, label] pairs; a row holding one value selects it, one holding several selects the "N selected" option.
  const options = (name, pairs) => {
    const picked = filterValues(filters[name]);
    return (
      '<option value="">—</option>' +
      (picked.length > 1
        ? `<option value="${SEVERAL}" selected>Selected · ${picked.length}</option>`
        : "") +
      pairs
        .map(
          ([value, label]) =>
            `<option value="${escape(value)}" ${picked.length === 1 && picked[0] === value ? "selected" : ""}>${escape(label)}</option>`,
        )
        .join("")
    );
  };
  const same = (values) => values.map((value) => [value, value]);
  dialog.innerHTML = `<form method="dialog"><header><input name="q" aria-label="Search names and effect text" placeholder="Search names / effect text" value="${escape(filters.q)}"><button value="cancel" aria-label="Close">×</button></header><div class="search-fields"><select name="kind" title="Card type" aria-label="Card type">${options("kind", CARD_KINDS)}</select><select name="race" title="Monster Type" aria-label="Monster Type">${options("race", same([...new Set([...MONSTER_RACES, ...cards.filter((card) => card.data.type & TYPE_MONSTER).map((card) => card.race)])].filter(Boolean).sort()))}</select><select name="attribute" title="Attribute" aria-label="Attribute">${options("attribute", same(["EARTH", "WATER", "FIRE", "WIND", "LIGHT", "DARK", "DIVINE"]))}</select><select name="level" title="Level" aria-label="Level">${options("level", LEVEL_FILTERS)}</select>${STAT_FIELDS.map(([name, label]) => `<input name="${name}" class="stat-filter" type="number" inputmode="numeric" min="0" step="100" placeholder="${label}" aria-label="${label}" value="${escape(filters[name])}">`).join("")}<select name="match" aria-label="Match effect categories"><option value="any">Any selected</option><option value="all" ${filters.all ? "selected" : ""}>All selected</option></select></div><div class="effect-icon-grid">${FLAGS.filter(
    ([flag]) =>
      filters[flag] ||
      (flag === "marked"
        ? !!markRuns[key]?.()
        : cards.some((card) => isRandomId(card.id))),
  )
    .map(
      ([flag, symbol, label]) =>
        `<button type="button" class="search-flag" data-search-flag="${flag}" title="${label}" aria-label="${label}" aria-pressed="${!!filters[flag]}"><span aria-hidden="true">${symbol}</span></button>`,
    )
    .join(
      "",
    )}${GENRES.map((genre) => `<button type="button" data-genre="${genre.id}" title="${escape(genre.name)}" aria-label="${escape(genre.name)}" aria-pressed="${filters.effects.includes(genre.id)}"><img src="assets/icons/yugipedia/${genre.icon}" alt=""></button>`).join("")}</div><footer><output></output><button type="button" data-reset>Reset</button><button value="apply">Apply</button></footer></form>`;
  const form = dialog.querySelector("form");
  // The form's current filters, in the shape stored in `searches`.
  const read = () => ({
    ...Object.fromEntries(new FormData(form)),
    ...Object.fromEntries(
      MULTI_FIELDS.map((name) => {
        const value = form.elements[name].value;
        return [
          name,
          value === SEVERAL ? filterValues(filters[name]) : filterValues(value),
        ];
      }),
    ),
    all: form.elements.match.value === "all",
    effects: [...filters.effects],
    marked: !!filters.marked,
    random: !!filters.random,
  });
  // Live search (CITYDRIVER, user 2026-11-24): the cards behind the window follow it as you type or tap, LIVE_SEARCH_MS
  // after the last change so a big collection is not filtered and drawn on every letter. Closing it any way keeps what
  // is shown; an unchanged search draws nothing.
  let live = 0,
    shown = "";
  const apply = () => {
    clearTimeout(live);
    live = 0;
    const next = read(),
      text = JSON.stringify(next);
    if (text === shown) return;
    shown = text;
    searches[key] = next;
    onApply();
  };
  // Shows how many cards the form would match without applying it; once a search was applied, the live apply follows.
  const count = () => {
    const old = searches[key];
    searches[key] = read();
    dialog.querySelector("output").textContent =
      cards.filter((card) => matchesSearch(card, key)).length + " cards";
    searches[key] = old;
    if (shown) {
      clearTimeout(live);
      live = setTimeout(apply, LIVE_SEARCH_MS);
    }
  };
  dialog.addEventListener("click", (e) => {
    const flag = e.target.closest("[data-search-flag]");
    if (flag) {
      const flagName = flag.dataset.searchFlag;
      filters[flagName] = !filters[flagName];
      flag.setAttribute("aria-pressed", String(filters[flagName]));
      count();
    }
    const genreButton = e.target.closest("[data-genre]");
    if (genreButton) {
      const id = genreButton.dataset.genre;
      filters.effects = filters.effects.includes(id)
        ? filters.effects.filter((other) => other !== id)
        : [...filters.effects, id];
      genreButton.setAttribute(
        "aria-pressed",
        String(filters.effects.includes(id)),
      );
      count();
    }
    if (e.target.closest("[data-reset]")) {
      form.reset();
      for (const name of [
        "q",
        "kind",
        "race",
        "attribute",
        "level",
        ...STAT_FIELDS.map(([name]) => name),
      ])
        form.elements[name].value = "";
      form.elements.match.value = "any";
      filters.effects = [];
      filters.marked = filters.random = false;
      dialog
        .querySelectorAll("[data-genre],[data-search-flag]")
        .forEach((button) => button.setAttribute("aria-pressed", "false"));
      count();
    }
  });
  // Enter in the text box applies the search (user, 2026-11-18). Without this the form's first button, the × close,
  // took the Enter and closed the window without applying. Not while an IME is still composing (Japanese, Chinese, Korean).
  form.elements.q.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      dialog.close("apply");
    }
  });
  form.addEventListener("input", (e) => {
    if (!e.isComposing) count();
  });
  dialog.addEventListener("close", () => {
    apply();
    dialog.remove();
  });
  document.body.append(dialog);
  dialog.showModal();
  count();
  shown = JSON.stringify(read());
}
