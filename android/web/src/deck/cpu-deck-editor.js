import { playUISound } from "../audio/ui-sounds.js";
import { isRandomId } from "../collector/collector-rules.js";
import {
  cloneDeck,
  fingerprint,
  deckIssues,
  textDeck,
  compareCards,
} from "../ai/cpu-deck-model.js";
import { isExtraDeckCard } from "../engine/extra-deck.js";
import { saveDeckImage } from "./save-deck-image.js";
import { renderDeckImage } from "./deck-image.js";
import {
  openSearch,
  matchesSearch,
  searches,
  clearSearch,
} from "../cards/card-search.js";
import {
  deckBarBoxes,
  deckBarClear,
  deckBarSearch,
  deckBarHost,
} from "./deck-bar.js";
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const KEY = "cpu-deck-suggestions-v1";
// Saved drafts (local only): custom decks under 'custom:<time>', edited character decks under '<character id>:<label>'.
// Also read by the Watch CPU duel screen's "My decks" tab (Discord, Nori, 2026-11-22). Throws when storage is unreadable.
export function loadSavedCPUDecks() {
  const saved = {},
    raw = JSON.parse(localStorage.getItem(KEY) || "{}");
  for (const [k, v] of Object.entries(raw)) {
    if (
      v &&
      typeof v.title === "string" &&
      v.deck &&
      ["main", "extra"].every(
        (z) =>
          Array.isArray(v.deck[z]) &&
          v.deck[z].length <= 10000 &&
          v.deck[z].every(Number.isSafeInteger),
      )
    )
      saved[k] = v;
  }
  return saved;
}
// Discord Dec 1 (Araw: how to delete decks from My decks in Free Duels): removes one saved draft. Throws when storage fails.
export function deleteSavedCPUDeck(key) {
  const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
  if (!Object.hasOwn(raw, key)) return false;
  delete raw[key];
  localStorage.setItem(KEY, JSON.stringify(raw));
  return true;
}
const NAME_LIMIT = 40;
// A run's final deck saved from the run end screen (user, Dec 14: "add an 'add to saved decks' button to the end screen
// of a run"). It joins My decks as a custom deck. A modded run's deck is marked with its set of mods (scope) and only
// listed while that set is on, so mod cards never reach vanilla play; decks with no scope show everywhere, as before.
let deckScope = "";
export function setSavedDeckScope(scope) {
  deckScope = String(scope || "");
}
export const savedDeckVisible = (v) => !v?.scope || v.scope === deckScope;
// Adds one custom deck and returns its key. run marks the run it came from (savedRunDeck). Throws when storage fails.
export function addSavedCPUDeck(title, deck, run = null) {
  const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
  let key = "custom:" + Date.now();
  while (Object.hasOwn(raw, key)) key += "_";
  raw[key] = {
    title:
      String(title).replace(/\s+/g, " ").trim().slice(0, NAME_LIMIT) ||
      "Custom deck",
    deck: cloneDeck(deck),
    ...(run ? { run } : {}),
    ...(deckScope ? { scope: deckScope } : {}),
  };
  localStorage.setItem(KEY, JSON.stringify(raw));
  return key;
}
// The saved deck holding this exact run deck, if the player already saved it (so the button shows "Saved").
export function savedRunDeck(run, deck) {
  let saved = {};
  try {
    saved = loadSavedCPUDecks();
  } catch {
    return null;
  }
  const print = fingerprint(deck);
  for (const [key, v] of Object.entries(saved))
    if (v.run === run && savedDeckVisible(v) && fingerprint(v.deck) === print)
      return key;
  return null;
}

export class CPUDeckEditor {
  constructor({
    root,
    content,
    inspect,
    onBack,
    onExit,
    onTestDeck,
    testLabel,
  }) {
    // CPU decks use real cards only (Discord, 2026-11-17). Keep this comment on its own line: in v0.2.37 it shared the line
    // with the code after it and commented out this.by and this.rows, so the editor failed to open (Discord, Teq, 2026-11-18).
    Object.assign(this, {
      root,
      content,
      inspect,
      onBack,
      onExit,
      onTestDeck,
      testLabel,
    });
    this.cards = content.cards.filter((c) => !isRandomId(c.id));
    this.by = new Map(this.cards.map((c) => [c.id, c]));
    this.rows = [];
    for (const [id, decks] of Object.entries(content.cpuDecks))
      for (const d of decks)
        this.rows.push({
          character: id,
          key: id + ":" + d.label,
          title: content.characters[id].name,
          label: d.label,
          portrait: content.characters[id].sprite,
          original: cloneDeck(d),
        });
    this.saved = {};
    try {
      this.saved = loadSavedCPUDecks();
    } catch {
      this.notice =
        "Saved drafts could not be read. Export your work before leaving.";
      this.storageFailed = true;
    }
    for (const [key, v] of Object.entries(this.saved))
      if (key.startsWith("custom:") && savedDeckVisible(v))
        this.rows.push({
          key,
          title: v.title,
          label: "Custom deck",
          original: { main: [], extra: [] },
        });
    this.click = (e) => {
      const b = e.target.closest("[data-edit]");
      if (!b) return;
      e.stopImmediatePropagation();
      if (b === this.suppressDeckClick) {
        e.preventDefault();
        this.suppressDeckClick = null;
        return;
      }
      this.action(b.dataset.edit, b).catch((err) => {
        this.notice = err.message;
        this.render();
      });
    };
    root.addEventListener("click", this.click, true);
    this.cancelHold = () => {
      clearTimeout(this.hold?.timer);
      this.hold = null;
    };
    this.deckDown = (e) => {
      this.cancelHold();
      this.suppressDeckClick = null;
      const button = e.target.closest(".cde-deck-copy button");
      if (!button || e.button !== 0 || this.busy) return;
      const hold = (this.hold = {
        button,
        pointer: e.pointerId,
        x: e.clientX,
        y: e.clientY,
      });
      hold.timer = setTimeout(() => {
        if (this.hold !== hold || !button.isConnected || this.dead) return;
        this.suppressDeckClick = button;
        this.inspect(+button.dataset.id);
        this.cancelHold();
      }, 500);
    };
    this.deckMove = (e) => {
      const h = this.hold;
      if (
        h &&
        e.pointerId === h.pointer &&
        Math.hypot(e.clientX - h.x, e.clientY - h.y) > 10
      ) {
        this.suppressDeckClick = h.button;
        this.cancelHold();
      }
    };
    this.deckUp = (e) => {
      if (this.hold?.pointer === e.pointerId) this.cancelHold();
    };
    this.deckContext = (e) => {
      const b = e.target.closest(".cde-deck-copy button");
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      this.cancelHold();
      if (this.suppressDeckClick !== b && !this.busy) {
        this.suppressDeckClick = b;
        this.inspect(+b.dataset.id);
      }
    };
    root.addEventListener("pointerdown", this.deckDown);
    root.addEventListener("contextmenu", this.deckContext);
    window.addEventListener("pointermove", this.deckMove);
    window.addEventListener("pointerup", this.deckUp);
    window.addEventListener("pointercancel", this.deckUp);
    window.addEventListener("blur", this.cancelHold);
    this.unload = (e) => {
      if (this.storageFailed) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", this.unload);
    this.sort = "frame";
    this.direction = 1;
    this.select(this.rows[0].key);
  }
  select(key) {
    this.row = this.rows.find((r) => r.key === key);
    this.deck = cloneDeck(this.saved[key]?.deck || this.row.original);
    this.undo = [];
    this.page = 0;
    if (searches["cpu-editor"]) delete searches["cpu-editor"].q;
    this.pane = "deck";
    deckBarHost("cpu-editor", {
      cards: () => this.cards,
      render: () => {
        if (!this.dead) {
          this.page = 0;
          this.render();
        }
      },
    });
    this.render();
  }
  save() {
    this.saved[this.row.key] = {
      ...this.saved[this.row.key],
      title: this.row.title,
      source:
        this.saved[this.row.key]?.source || fingerprint(this.row.original),
      deck: cloneDeck(this.deck),
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.saved));
      this.storageFailed = false;
    } catch {
      this.storageFailed = true;
      this.notice = "Storage is full or unavailable. Export before leaving.";
    }
  }
  count(id) {
    const name = this.by.get(id)?.name;
    return [...this.deck.main, ...this.deck.extra].filter(
      (i) => this.by.get(i)?.name === name,
    ).length;
  }
  change(id, delta) {
    const c = this.by.get(id);
    if (!c) return;
    const zone = isExtraDeckCard(c) ? "extra" : "main";
    if (delta > 0 && this.count(id) >= 3) {
      this.notice = "Maximum three copies of the same card.";
      this.render();
      return;
    }
    const i = this.deck[zone].indexOf(id);
    if (delta < 0 && i < 0) return;
    this.notice = "";
    this.undo.push(cloneDeck(this.deck));
    if (this.undo.length > 20) this.undo.shift();
    if (delta > 0) this.deck[zone].push(id);
    else this.deck[zone].splice(i, 1);
    playUISound("deck-select");
    this.save();
    this.justSaved = false;
    this.render();
  }
  tile(id, pool = false, copies = 1) {
    const c = this.by.get(id);
    if (!c) return "";
    const n = this.count(id),
      actual = [...this.deck.main, ...this.deck.extra].filter(
        (i) => i === id,
      ).length;
    if (!pool)
      return `<article class="cde-card cde-deck-copy"><button data-edit="minus" data-id="${id}" title="Tap to remove; hold for details: ${esc(c.name)}" aria-label="Remove ${esc(c.name)}"><img draggable="false" loading="lazy" src="assets/cards/${id}.jpg" alt="${esc(c.name)}"></button>${copies > 1 ? `<b class="cde-copies">×${copies}</b>` : ""}</article>`;
    return `<article class="cde-card"><button data-edit="inspect" data-id="${id}" title="Inspect ${esc(c.name)}"><img draggable="false" loading="lazy" src="assets/cards/${id}.jpg" alt="${esc(c.name)}"></button><div><button data-edit="minus" data-id="${id}" aria-label="Remove ${esc(c.name)}" ${!actual ? "disabled" : ""}>−</button><b>${n}/3</b><button data-edit="plus" data-id="${id}" aria-label="Add ${esc(c.name)}" ${n >= 3 ? "disabled" : ""}>+</button></div></article>`;
  }
  sortedDeck(zone) {
    return [...this.deck[zone]].sort((a, b) => {
      const x = this.by.get(a),
        y = this.by.get(b);
      return x && y ? compareCards(x, y, "frame", 1) : x ? -1 : y ? 1 : a - b;
    });
  }
  // Deck editor UI pass (user, 2026-11-25): copies stack into one tile with a ×N badge, and the deck shows its type split.
  deckTiles(zone) {
    const copies = new Map();
    for (const id of this.sortedDeck(zone))
      copies.set(id, (copies.get(id) || 0) + 1);
    return [...copies].map(([id, n]) => this.tile(id, false, n)).join("");
  }
  breakdown() {
    const n = (bit) =>
      this.deck.main.filter((id) => (this.by.get(id)?.data?.type ?? 0) & bit)
        .length;
    return `<span class="cde-breakdown">${[
      ["m", 1, "Monsters"],
      ["s", 2, "Spells"],
      ["t", 4, "Traps"],
    ]
      .map(
        ([k, bit, label]) =>
          `<span class="cde-type cde-${k}"><span>${label}</span><b>${n(bit)}</b></span>`,
      )
      .join("")}</span>`;
  }
  // "+ New Deck" from the My decks tab: name it first; Cancel goes back to where it was opened.
  newDeck(onCancel) {
    this.action("new").then(() => {
      const d = this.prompt;
      if (!d || !onCancel) return;
      const done = d.querySelector("form");
      let created = false;
      done.addEventListener("submit", () => {
        created = true;
      });
      d.addEventListener("close", () => {
        if (!created && !this.dead) onCancel();
      });
    });
  }
  render() {
    if (this.dead) return;
    this.cancelHold();
    const scrollState = {};
    for (const selector of [".cde-library", ".cde-pool", ".cde-deck"]) {
      const el = this.root.querySelector(selector);
      if (el) scrollState[selector] = [el.scrollTop, el.scrollLeft];
    }
    const issues = deckIssues(
        this.deck,
        this.cards,
        this.row.key.startsWith("custom:")
          ? 40
          : Math.min(40, this.row.original.main.length),
      ),
      filtered = this.cards
        .filter((c) => matchesSearch(c, "cpu-editor"))
        .sort((a, b) => compareCards(a, b, this.sort, this.direction)),
      pages = Math.max(1, Math.ceil(filtered.length / 48));
    this.page = Math.min(this.page, pages - 1);
    this.root.innerHTML = `<section class="cde"><header><strong>Deck editor</strong><div class="cde-header-actions"><button data-edit="new">New blank deck</button><button class="navigation-icon-button cde-exit" data-edit="back" aria-label="Back" title="Back"><svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></header><div class="cde-select"><button class="cde-selected-deck" data-edit="choose" aria-label="Choose character and deck tier">${this.row.portrait ? `<img src="assets/${esc(this.row.portrait)}" alt="">` : ""}<span><strong>${esc(this.row.title)}</strong><small>${esc(this.row.label)} · Change deck</small></span></button>${this.row.key.startsWith("custom:") ? '<button data-edit="rename">Rename</button><button class="cde-delete" data-edit="delete">Delete</button>' : ""}<button class="primary cde-save" data-edit="save" ${this.busy ? "disabled" : ""}>${this.justSaved ? "Saved ✓" : "Save deck"}</button><button data-edit="undo" ${!this.undo.length ? "disabled" : ""}>Undo</button><button data-edit="reset">Reset</button></div><small>Local suggestions only · ${this.storageFailed ? "Not saved" : "Drafts saved automatically"}</small>${this.notice ? `<p role="status">${esc(this.notice)}</p>` : ""}${this.saved[this.row.key]?.source && this.saved[this.row.key].source !== fingerprint(this.row.original) ? "<small>The original deck changed since this draft was created. Reset to load the current deck.</small>" : ""}<nav><button data-edit="deck">My deck (${this.deck.main.length} + ${this.deck.extra.length})</button><button data-edit="pool">All cards</button></nav><div class="cde-panes" data-pane="${this.pane}"><section class="cde-deck"><h3 class="cde-deck-head">Main deck · ${this.deck.main.length} cards${this.deck.main.length ? this.breakdown() : ""}</h3><div class="cde-grid cde-deck-grid">${this.deckTiles("main") || '<p class="cde-empty">Add cards from All cards.</p>'}</div>${this.deck.extra.length ? `<h3 class="cde-deck-head">Extra deck · ${this.deck.extra.length} cards</h3><div class="cde-grid cde-deck-grid">${this.deckTiles("extra")}</div>` : ""}</section><section class="cde-pool"><div class="cde-search deck-bar-row">${deckBarBoxes("cpu-editor")}${deckBarClear("cpu-editor")}${deckBarSearch("cpu-editor")}</div><div class="cde-sort"><label>Sort <select aria-label="Sort cards">${[
      ["frame", "Frame / type / level / name"],
      ["name", "Alphabetical"],
      ["type", "Card type"],
      ["level", "Level"],
      ["atk", "ATK"],
      ["defense", "DEF"],
    ]
      .map(
        ([v, label]) =>
          `<option value="${v}" ${this.sort === v ? "selected" : ""}>${label}</option>`,
      )
      .join(
        "",
      )}</select></label><button data-edit="direction" aria-label="Reverse sort order">${this.direction === 1 ? "Ascending ↑" : "Descending ↓"}</button></div><div class="cde-library cde-grid">${filtered
      .slice(this.page * 48, (this.page + 1) * 48)
      .map((c) => this.tile(c.id, true))
      .join(
        "",
      )}</div><div class="cde-pagination"><button data-edit="prev" ${!this.page ? "disabled" : ""}>‹</button><span>${this.page + 1}/${pages} · ${filtered.length} cards</span><button data-edit="next" ${this.page >= pages - 1 ? "disabled" : ""}>›</button></div></section></div><footer><details class="${issues.errors.length ? "cde-checks-bad" : "cde-checks-ok"}"><summary>${issues.errors.length ? issues.errors.length + " deck checks" : "Deck size and copies OK"} · ${issues.warnings.length} UC restrictions</summary>${[...issues.errors, ...issues.warnings].map((s) => `<p>${esc(s)}</p>`).join("")}</details><button data-edit="export" ${this.busy ? "disabled" : ""}>Export</button></footer></section>`;
    for (const [selector, [top, left]] of Object.entries(scrollState)) {
      const el = this.root.querySelector(selector);
      if (el) {
        el.scrollTop = top;
        el.scrollLeft = left;
      }
    }
    if (this.testLabel !== false)
      this.root
        .querySelector(".cde-header-actions")
        ?.insertAdjacentHTML(
          "afterbegin",
          this.testLabel
            ? `<button class="primary cde-test" data-edit="test" title="${esc(this.testLabel)}">${esc(this.testLabel)}</button>`
            : '<button class="primary cde-test" data-edit="test" title="Use this deck against the other selected CPU deck">Test duel</button>',
        );
    this.root.querySelector(".cde-sort select").onchange = (e) => {
      this.sort = e.target.value;
      this.page = 0;
      this.render();
    }; // Deck builder rework (Dec 15): the shared filter bar (deck-bar.js). Its effect box and clear-all button act here.
    this.root.querySelector("[data-effect-search]").onclick = () =>
      this.action("filters");
    this.root.querySelector("[data-effect-search-clear]").onclick = () => {
      clearSearch("cpu-editor");
      this.page = 0;
      this.render();
    };
  }
  chooseDeck() {
    const d = document.createElement("dialog");
    d.className = "cde-picker";
    this.picker = d;
    let selected = this.row.character || "custom";
    const isUC = (r) =>
      !!this.content.characters[r.character]?.ultimate_collector;
    let category =
      this.row.character === undefined
        ? "custom"
        : isUC(this.row)
          ? "uc"
          : "regular";
    // Custom decks get their own tab (user, 2026-11-25), each shown with the first card added to it.
    const customDeck = (r) =>
        r.key === this.row.key ? this.deck : this.saved[r.key]?.deck,
      firstCard = (r) => {
        const deck = customDeck(r);
        return deck?.main?.[0] ?? deck?.extra?.[0];
      };
    const customTiles = () =>
      `<button class="cde-custom-new" data-picker-new><b aria-hidden="true">+</b><span>New Deck</span></button>${this.rows
        .filter((r) => r.character === undefined)
        .map((r) => {
          const id = firstCard(r),
            n = customDeck(r)?.main?.length || 0;
          return `<button class="cde-custom-deck" data-deck-key="${esc(r.key)}" aria-pressed="${r.key === this.row.key}" title="${esc(r.title)}">${id != null ? `<i class="cde-custom-art" aria-hidden="true" style="background-image:url('assets/cards/${esc(id)}.jpg')"></i>` : '<i aria-hidden="true">?</i>'}<span>${esc(r.title)}</span><small>${n} cards</small></button>`;
        })
        .join("")}`;
    const groups = [
      ...new Map(
        this.rows
          .filter((r) => r.character !== undefined)
          .map((r) => [r.character, r]),
      ).values(),
    ];
    const paint = () => {
      const decks = this.rows.filter((r) =>
          selected === "custom"
            ? r.character === undefined
            : r.character === selected,
        ),
        ch = decks[0];
      d.innerHTML = `<header><h2>Choose a character</h2><button data-picker-close aria-label="Close deck selection">Close</button></header><div class="cde-picker-categories"><button data-category="regular" aria-pressed="${category === "regular"}">Characters</button><button data-category="uc" aria-pressed="${category === "uc"}">Ultimate Collector</button><button data-category="custom" aria-pressed="${category === "custom"}">Custom decks</button></div>${
        category === "custom"
          ? `<div class="cde-portrait-grid cde-custom-grid">${customTiles()}</div>`
          : `<div class="cde-portrait-grid">${groups
              .filter((r) => isUC(r) === (category === "uc"))
              .map(
                (r) =>
                  `<button data-cde-character="${esc(r.character)}" aria-pressed="${selected === r.character}" title="${esc(r.title)}"><img loading="lazy" src="assets/${esc(r.portrait)}" alt=""><span>${esc(r.title)}</span></button>`,
              )
              .join(
                "",
              )}</div><section class="cde-tier-picker"><h3>${esc(ch?.title || "Choose a character")}</h3><p>Choose the deck to edit</p><div>${decks.map((r) => `<button data-deck-key="${esc(r.key)}" aria-pressed="${r.key === this.row.key}">${esc(r.label)}${this.saved[r.key] ? " · Saved draft" : ""}</button>`).join("")}</div></section>`
      }`;
    };
    d.onclick = (e) => {
      e.stopPropagation();
      if (e.target.closest("[data-picker-new]")) {
        d.close();
        this.action("new");
        return;
      }
      const close = e.target.closest("[data-picker-close]"),
        character = e.target.closest("[data-cde-character]"),
        deck = e.target.closest("[data-deck-key]"),
        tab = e.target.closest("[data-category]");
      if (close) d.close();
      else if (tab) {
        category = tab.dataset.category;
        if (category !== "custom")
          selected = groups.find(
            (r) => isUC(r) === (category === "uc"),
          )?.character;
        paint();
      } else if (character) {
        const grid = d.querySelector(".cde-portrait-grid"),
          top = grid.scrollTop;
        selected = character.dataset.cdeCharacter;
        paint();
        d.querySelector(".cde-portrait-grid").scrollTop = top;
      } else if (deck) {
        this.select(deck.dataset.deckKey);
        d.close();
      }
    };
    d.onclose = () => {
      d.remove();
      if (this.picker === d) this.picker = null;
    };
    document.body.append(d);
    paint();
    d.showModal();
  }
  nameDeck(initial, verb, fn) {
    const d = document.createElement("dialog");
    d.className = "cde-name";
    d.innerHTML = `<form method="dialog"><h2>Name your deck</h2><input aria-label="Deck name" maxlength="${NAME_LIMIT}" value="${esc(initial)}" autocomplete="off" enterkeyhint="done"><div><button type="button" data-no>Cancel</button><button class="primary" data-yes>${esc(verb)}</button></div></form>`;
    document.body.append(d);
    this.prompt = d;
    const input = d.querySelector("input");
    d.querySelector("[data-no]").onclick = () => d.close();
    d.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const title =
        input.value.replace(/\s+/g, " ").trim().slice(0, NAME_LIMIT) || initial;
      d.close();
      fn(title);
    };
    d.onclose = () => {
      d.remove();
      if (this.prompt === d) this.prompt = null;
    };
    d.showModal();
    input.focus();
    input.select();
  }
  confirm(message, fn) {
    const d = document.createElement("dialog");
    d.innerHTML = `<p>${esc(message)}</p><button data-no>Cancel</button><button data-yes>Continue</button>`;
    document.body.append(d);
    this.prompt = d;
    d.querySelector("[data-no]").onclick = () => d.close();
    d.querySelector("[data-yes]").onclick = () => {
      d.close();
      fn();
    };
    d.onclose = () => {
      d.remove();
      if (this.prompt === d) this.prompt = null;
    };
    d.showModal();
  }
  back() {
    for (const d of [
      this.picker,
      this.exportDialog,
      this.prompt,
      this.searchDialog,
    ])
      if (d?.open) {
        d.close();
        return;
      }
    if (this.storageFailed)
      return this.confirm(
        "This draft could not be saved. Leave without saving?",
        () => this.onBack(),
      );
    this.onBack();
  }
  exitToMenu() {
    for (const d of [
      this.picker,
      this.exportDialog,
      this.prompt,
      this.searchDialog,
    ])
      if (d?.open) {
        d.close();
        return;
      }
    if (this.storageFailed)
      return this.confirm(
        "This draft could not be saved. Leave without saving?",
        () => this.onExit(),
      );
    this.onExit();
  }
  async action(a, b) {
    if (a === "test")
      return this.onTestDeck?.(
        cloneDeck(this.deck),
        this.row.title,
        this.row.label,
      );
    if (this.busy) return;
    if (a === "choose") return this.chooseDeck();
    if (a === "save") {
      this.save();
      this.notice = this.storageFailed
        ? "Storage is full or unavailable. Export before leaving."
        : "Deck saved. Find it in My decks.";
      this.justSaved = !this.storageFailed;
      clearTimeout(this.savedTimer);
      this.savedTimer = setTimeout(() => {
        this.justSaved = false;
        if (!this.dead) this.render();
      }, 2500);
      playUISound("deck-select");
      return this.render();
    }
    if (a === "direction") {
      this.direction *= -1;
      this.page = 0;
      return this.render();
    }
    if (a === "back") return this.back();
    if (a === "exit") return this.exitToMenu();
    if (a === "plus" || a === "minus")
      return this.change(+b.dataset.id, a === "plus" ? 1 : -1);
    if (a === "inspect") return this.inspect(+b.dataset.id);
    if (a === "deck" || a === "pool") {
      this.pane = a;
      return this.render();
    }
    if (a === "new")
      return this.nameDeck(
        "Custom deck " +
          (this.rows.filter((r) => r.key.startsWith("custom:")).length + 1),
        "Create",
        (title) => {
          const key = "custom:" + Date.now();
          this.rows.push({
            key,
            title,
            label: "Custom deck",
            original: { main: [], extra: [] },
          });
          this.select(key);
          this.save();
          this.render();
        },
      ); // Delete a custom deck (user, Discord 2026-11-26); the CPU decks only Reset.
    if (a === "delete" && this.row.key.startsWith("custom:")) {
      const row = this.row;
      return this.confirm(
        `Delete "${row.title}"? This can't be undone.`,
        () => {
          delete this.saved[row.key];
          this.rows = this.rows.filter((r) => r !== row);
          try {
            localStorage.setItem(KEY, JSON.stringify(this.saved));
          } catch {}
          const next =
            this.rows.find((r) => !r.key.startsWith("custom:")) || this.rows[0];
          if (next) this.select(next.key);
          this.notice = `Deleted "${row.title}".`;
          this.render();
        },
      );
    }
    if (a === "rename" && this.row.key.startsWith("custom:"))
      return this.nameDeck(this.row.title, "Save", (title) => {
        this.row.title = title;
        this.save();
        this.render();
      });
    if (a === "undo") {
      this.deck = this.undo.pop();
      this.save();
      return this.render();
    }
    if (a === "reset")
      return this.confirm("Reset this draft to its original deck?", () => {
        this.undo.push(cloneDeck(this.deck));
        this.deck = cloneDeck(this.row.original);
        delete this.saved[this.row.key];
        this.save();
        this.render();
      });
    if (a === "filters") {
      openSearch("cpu-editor", this.cards, () => {
        if (!this.dead) {
          this.page = 0;
          this.render();
        }
      });
      this.searchDialog = document.querySelector("dialog.effect-search");
      return;
    }
    if (a === "prev" || a === "next") {
      this.page += a === "prev" ? -1 : 1;
      return this.render();
    }
    if (a === "export") {
      if (!this.deck.main.length && !this.deck.extra.length) {
        this.notice = "Add some cards first.";
        return this.render();
      }
      this.busy = true;
      this.notice = "Preparing preview…";
      this.render();
      try {
        const args = {
          ...this.row,
          deck: cloneDeck(this.deck),
          cards: this.cards,
          version: this.content.version,
        };
        const issues = deckIssues(
          this.deck,
          this.cards,
          this.row.key.startsWith("custom:")
            ? 40
            : Math.min(40, this.row.original.main.length),
        );
        const blob = await renderDeckImage(args);
        if (this.dead) return;
        const text =
          textDeck(args) +
          "\n\nDECK CHECKS\n" +
          ([...issues.errors, ...issues.warnings].join("\n") || "No issues.");
        this.exportURL = URL.createObjectURL(blob);
        const d = document.createElement("dialog");
        d.className = "cde-export";
        d.innerHTML = `<header><h2>Deck export</h2><button data-close>Close</button></header><div class="cde-export-actions"><button data-save-image>Save image</button><button data-copy>Copy decklist</button></div><div class="cde-export-body"><img src="${this.exportURL}" alt="${esc(this.row.title)} deck image"><section><p>Copy the list to share your suggestion.</p><textarea readonly aria-label="Decklist">${esc(text)}</textarea><span role="status"></span></section></div>`;
        document.body.append(d);
        this.exportDialog = d;
        d.querySelector("[data-close]").onclick = () => d.close();
        d.querySelector("[data-save-image]").onclick = async (e) => {
          const b = e.currentTarget;
          b.disabled = true;
          try {
            const result = await saveDeckImage(
              blob,
              this.row.title + " " + this.row.label,
            );
            if (d.isConnected)
              d.querySelector("[role=status]").textContent = result;
          } catch (error) {
            if (d.isConnected)
              d.querySelector("[role=status]").textContent = error.message;
          } finally {
            b.disabled = false;
          }
        };
        d.querySelector("[data-copy]").onclick = async () => {
          const field = d.querySelector("textarea");
          try {
            await navigator.clipboard.writeText(text);
            d.querySelector("[role=status]").textContent = "Copied";
          } catch {
            field.focus();
            field.select();
            d.querySelector("[role=status]").textContent =
              "Text selected — use Copy.";
          }
        };
        d.onclose = () => {
          URL.revokeObjectURL(this.exportURL);
          this.exportURL = null;
          d.remove();
          this.exportDialog = null;
        };
        d.showModal();
        this.notice = "";
      } finally {
        this.busy = false;
        this.render();
      }
    }
  }
  destroy() {
    this.dead = true;
    clearTimeout(this.savedTimer);
    this.cancelHold();
    this.root.removeEventListener("pointerdown", this.deckDown);
    this.root.removeEventListener("contextmenu", this.deckContext);
    window.removeEventListener("pointermove", this.deckMove);
    window.removeEventListener("pointerup", this.deckUp);
    window.removeEventListener("pointercancel", this.deckUp);
    window.removeEventListener("blur", this.cancelHold);
    this.root.removeEventListener("click", this.click, true);
    window.removeEventListener("beforeunload", this.unload);
    this.picker?.remove();
    this.exportDialog?.remove();
    if (this.exportURL) URL.revokeObjectURL(this.exportURL);
    this.prompt?.remove();
    this.searchDialog?.remove();
  }
}
