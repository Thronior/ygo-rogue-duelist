// The CPU deck editor ("Deck editor" in Watch CPU duel / Free Duels): edit a CPU opponent's deck or build a custom one,
// export it as picture and text, and use it for a test duel. Created by cpu-viewer.js; tests: test_cpu_deck_editor_open.mjs,
// test_deck_editor_scroll.mjs, test_discord_dec1.mjs. Drafts are local to this device and never change the game's decks.
import { playUISound } from './ui-sounds.js';
import { isRandomId } from './collector-rules.js';
import { cloneDeck, fingerprint, deckIssues, textDeck, compareCards } from './cpu-deck-model.js';
import { saveDeckImage } from './save-deck-image.js';
import { renderDeckImage } from './deck-image.js';
import { openSearch, matchesSearch } from './card-search.js';
// Escapes text for the HTML strings below.
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// localStorage key (saved data, the name must stay) holding {<row key>: {title, source, deck: {main, extra}}}.
const KEY = 'cpu-deck-suggestions-v1';
// Saved drafts (local only): custom decks under 'custom:<time>', edited character decks under '<character id>:<label>'.
// Also read by the Watch CPU duel screen's "My decks" tab (Discord, Nori, 2026-11-22). Throws when storage is unreadable.
// (Returns only entries whose shape is valid: a title and main/extra card-id lists.)
export function loadSavedCPUDecks() {
  const saved = {},
    raw = JSON.parse(localStorage.getItem(KEY) || '{}');
  for (const [key, draft] of Object.entries(raw)) {
    // 10000: a sanity cap on a draft's card list (no real deck comes close).
    if (
      draft &&
      typeof draft.title === 'string' &&
      draft.deck &&
      ['main', 'extra'].every(
        zone =>
          Array.isArray(draft.deck[zone]) &&
          draft.deck[zone].length <= 10000 &&
          draft.deck[zone].every(Number.isSafeInteger)
      )
    )
      saved[key] = draft;
  }
  return saved;
}
// Discord Dec 1 (Araw: how to delete decks from My decks in Free Duels): removes one saved draft. Throws when storage fails.
export function deleteSavedCPUDeck(key) {
  const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
  if (!Object.hasOwn(raw, key)) return false;
  delete raw[key];
  localStorage.setItem(KEY, JSON.stringify(raw));
  return true;
}
// Longest deck name in characters.
const NAME_LIMIT = 40;
// Cards in a full Main Deck; a character deck that is smaller is checked against its own size.
const MAIN_DECK_SIZE = 40;
// Copies of one card name a deck may hold.
const MAX_COPIES = 3;
// Undo steps kept per deck.
const MAX_UNDO_STEPS = 20;
// Cards per page of the All cards list.
const PAGE_SIZE = 48;
// EDOPro TYPE_MONSTER (0x1) and TYPE_FUSION (0x40): Fusion cards go to the Extra Deck.
const TYPE_MONSTER = 1;
const TYPE_FUSION = 64;
// Press and hold on a deck card: how long counts as a hold (ms), and how far the pointer may move (px).
const HOLD_MS = 500;
const HOLD_MOVE_PX = 10;
// How long the save button reads "Saved ✓" (ms).
const SAVED_LABEL_MS = 2500;
// root: the element to render into. content: the game content (cards, cpuDecks, characters). inspect(id): opens a card
// window. onBack/onExit: leave the editor (back one step / to the menu). onTestDeck(deck, title, label): starts a test
// duel with this deck; testLabel overrides the button text, false hides it. Call destroy() when leaving.
export class CPUDeckEditor {
  constructor({ root, content, inspect, onBack, onExit, onTestDeck, testLabel }) {
    // CPU decks use real cards only (Discord, 2026-11-17). Keep this comment on its own line: in v0.2.37 it shared the line
    // with the code after it and commented out this.by and this.rows, so the editor failed to open (Discord, Teq, 2026-11-18).
    Object.assign(this, { root, content, inspect, onBack, onExit, onTestDeck, testLabel });
    this.cards = content.cards.filter(card => !isRandomId(card.id));
    this.by = new Map(this.cards.map(card => [card.id, card]));
    // rows: one per editable deck {key, title, label, original}: CPU decks have key "<character id>:<label>", custom decks "custom:<time>".
    this.rows = [];
    for (const [id, decks] of Object.entries(content.cpuDecks))
      for (const deck of decks)
        this.rows.push({
          character: id,
          key: id + ':' + deck.label,
          title: content.characters[id].name,
          label: deck.label,
          portrait: content.characters[id].sprite,
          original: cloneDeck(deck)
        });
    this.saved = {};
    try {
      this.saved = loadSavedCPUDecks();
    } catch {
      this.notice = 'Saved drafts could not be read. Export your work before leaving.';
      this.storageFailed = true;
    }
    for (const [key, draft] of Object.entries(this.saved))
      if (key.startsWith('custom:'))
        this.rows.push({ key, title: draft.title, label: 'Custom deck', original: { main: [], extra: [] } });
    this.click = e => {
      const button = e.target.closest('[data-edit]');
      if (!button) return;
      e.stopImmediatePropagation();
      if (button === this.suppressDeckClick) {
        e.preventDefault();
        this.suppressDeckClick = null;
        return;
      }
      this.action(button.dataset.edit, button).catch(error => {
        this.notice = error.message;
        this.render();
      });
    };
    root.addEventListener('click', this.click, true);
    this.cancelHold = () => {
      clearTimeout(this.hold?.timer);
      this.hold = null;
    };
    // Press and hold (HOLD_MS) on a deck card, or right-click, opens its details instead of removing it; moving more than
    // HOLD_MOVE_PX cancels the hold. suppressDeckClick swallows the click that follows.
    this.deckDown = e => {
      this.cancelHold();
      this.suppressDeckClick = null;
      const button = e.target.closest('.cde-deck-copy button');
      if (!button || e.button !== 0 || this.busy) return;
      const hold = (this.hold = { button, pointer: e.pointerId, x: e.clientX, y: e.clientY });
      hold.timer = setTimeout(() => {
        if (this.hold !== hold || !button.isConnected || this.dead) return;
        this.suppressDeckClick = button;
        this.inspect(+button.dataset.id);
        this.cancelHold();
      }, HOLD_MS);
    };
    this.deckMove = e => {
      const hold = this.hold;
      if (hold && e.pointerId === hold.pointer && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_MOVE_PX) {
        this.suppressDeckClick = hold.button;
        this.cancelHold();
      }
    };
    this.deckUp = e => {
      if (this.hold?.pointer === e.pointerId) this.cancelHold();
    };
    this.deckContext = e => {
      const button = e.target.closest('.cde-deck-copy button');
      if (!button) return;
      e.preventDefault();
      e.stopPropagation();
      this.cancelHold();
      if (this.suppressDeckClick !== button && !this.busy) {
        this.suppressDeckClick = button;
        this.inspect(+button.dataset.id);
      }
    };
    root.addEventListener('pointerdown', this.deckDown);
    root.addEventListener('contextmenu', this.deckContext);
    window.addEventListener('pointermove', this.deckMove);
    window.addEventListener('pointerup', this.deckUp);
    window.addEventListener('pointercancel', this.deckUp);
    window.addEventListener('blur', this.cancelHold);
    this.unload = e => {
      if (this.storageFailed) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', this.unload);
    this.sort = 'frame';
    this.direction = 1;
    this.select(this.rows[0].key);
  }
  // Opens the deck of row `key`: the saved draft if any, else the original.
  select(key) {
    this.row = this.rows.find(row => row.key === key);
    this.deck = cloneDeck(this.saved[key]?.deck || this.row.original);
    this.undo = [];
    this.page = 0;
    this.q = '';
    this.kind = 0;
    this.pane = 'deck';
    this.render();
  }
  // Stores the current deck as a draft. `source` remembers the fingerprint of the original deck it was made from.
  save() {
    this.saved[this.row.key] = {
      title: this.row.title,
      source: this.saved[this.row.key]?.source || fingerprint(this.row.original),
      deck: cloneDeck(this.deck)
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.saved));
      this.storageFailed = false;
    } catch {
      this.storageFailed = true;
      this.notice = 'Storage is full or unavailable. Export before leaving.';
    }
  }
  // Copies of this card name in the deck (any print counts, MAX_COPIES is the limit).
  count(id) {
    const name = this.by.get(id)?.name;
    return [...this.deck.main, ...this.deck.extra].filter(cardId => this.by.get(cardId)?.name === name).length;
  }
  // Adds (+1) or removes (-1) one copy; Fusion cards (TYPE_FUSION) go to the Extra Deck. Keeps MAX_UNDO_STEPS undo steps.
  change(id, delta) {
    const card = this.by.get(id);
    if (!card) return;
    const zone = card.data.type & TYPE_FUSION ? 'extra' : 'main';
    if (delta > 0 && this.count(id) >= MAX_COPIES) {
      this.notice = 'Maximum three copies of the same card.';
      this.render();
      return;
    }
    const index = this.deck[zone].indexOf(id);
    if (delta < 0 && index < 0) return;
    this.notice = '';
    this.undo.push(cloneDeck(this.deck));
    if (this.undo.length > MAX_UNDO_STEPS) this.undo.shift();
    if (delta > 0) this.deck[zone].push(id);
    else this.deck[zone].splice(index, 1);
    playUISound('deck-select');
    this.save();
    this.justSaved = false;
    this.render();
  }
  // One card tile: a deck copy (tap removes it, ×copies badge) or, in the All cards pool, a tile with − / + buttons.
  tile(id, pool = false, copies = 1) {
    const card = this.by.get(id);
    if (!card) return '';
    const nameCount = this.count(id),
      printCount = [...this.deck.main, ...this.deck.extra].filter(cardId => cardId === id).length;
    if (!pool)
      return `<article class="cde-card cde-deck-copy"><button data-edit="minus" data-id="${id}" title="Tap to remove; hold for details: ${esc(card.name)}" aria-label="Remove ${esc(card.name)}"><img draggable="false" loading="lazy" src="assets/cards/${id}.jpg" alt="${esc(card.name)}"></button>${copies > 1 ? `<b class="cde-copies">×${copies}</b>` : ''}</article>`;
    return `<article class="cde-card"><button data-edit="inspect" data-id="${id}" title="Inspect ${esc(card.name)}"><img draggable="false" loading="lazy" src="assets/cards/${id}.jpg" alt="${esc(card.name)}"></button><div><button data-edit="minus" data-id="${id}" aria-label="Remove ${esc(card.name)}" ${!printCount ? 'disabled' : ''}>−</button><b>${nameCount}/3</b><button data-edit="plus" data-id="${id}" aria-label="Add ${esc(card.name)}" ${nameCount >= MAX_COPIES ? 'disabled' : ''}>+</button></div></article>`;
  }
  // The zone's card ids in frame order, unknown cards last.
  sortedDeck(zone) {
    return [...this.deck[zone]].sort((a, b) => {
      const cardA = this.by.get(a),
        cardB = this.by.get(b);
      return cardA && cardB ? compareCards(cardA, cardB, 'frame', 1) : cardA ? -1 : cardB ? 1 : a - b;
    });
  }
  // Deck editor UI pass (user, 2026-11-25): copies stack into one tile with a ×N badge, and the deck shows its type split.
  deckTiles(zone) {
    const copies = new Map();
    for (const id of this.sortedDeck(zone)) copies.set(id, (copies.get(id) || 0) + 1);
    return [...copies].map(([id, count]) => this.tile(id, false, count)).join('');
  }
  // The Main Deck's monster / spell / trap counts (EDOPro type bits 1, 2, 4).
  breakdown() {
    const countOfType = bit => this.deck.main.filter(id => (this.by.get(id)?.data?.type ?? 0) & bit).length;
    return `<span class="cde-breakdown">${[
      ['m', 1, 'Monsters'],
      ['s', 2, 'Spells'],
      ['t', 4, 'Traps']
    ]
      .map(
        ([letter, bit, label]) =>
          `<span class="cde-type cde-${letter}"><span>${label}</span><b>${countOfType(bit)}</b></span>`
      )
      .join('')}</span>`;
  }
  // "+ New Deck" from the My decks tab: name it first; Cancel goes back to where it was opened.
  newDeck(onCancel) {
    this.action('new').then(() => {
      const dialog = this.prompt;
      if (!dialog || !onCancel) return;
      const form = dialog.querySelector('form');
      let created = false;
      form.addEventListener('submit', () => {
        created = true;
      });
      dialog.addEventListener('close', () => {
        if (!created && !this.dead) onCancel();
      });
    });
  }
  // Redraws the whole editor, keeping the scroll position of its three scrolling panes.
  render() {
    if (this.dead) return;
    this.cancelHold();
    const scrollState = {};
    for (const selector of ['.cde-library', '.cde-pool', '.cde-deck']) {
      const el = this.root.querySelector(selector);
      if (el) scrollState[selector] = [el.scrollTop, el.scrollLeft];
    }
    const issues = deckIssues(
        this.deck,
        this.cards,
        this.row.key.startsWith('custom:') ? MAIN_DECK_SIZE : Math.min(MAIN_DECK_SIZE, this.row.original.main.length)
      ),
      filtered = this.cards
        .filter(
          card =>
            (!this.kind || card.data.type & this.kind) &&
            `${card.name} ${card.desc}`.toLowerCase().includes(this.q.toLowerCase()) &&
            matchesSearch(card, 'cpu-editor')
        )
        .sort((a, b) => compareCards(a, b, this.sort, this.direction)),
      pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    this.page = Math.min(this.page, pages - 1);
    this.root.innerHTML = `<section class="cde"><header><strong>Deck editor</strong><div class="cde-header-actions"><button data-edit="new">New blank deck</button><button class="navigation-icon-button cde-exit" data-edit="back" aria-label="Back" title="Back"><svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></header><div class="cde-select"><button class="cde-selected-deck" data-edit="choose" aria-label="Choose character and deck tier">${this.row.portrait ? `<img src="assets/${esc(this.row.portrait)}" alt="">` : ''}<span><strong>${esc(this.row.title)}</strong><small>${esc(this.row.label)} · Change deck</small></span></button>${this.row.key.startsWith('custom:') ? '<button data-edit="rename">Rename</button><button class="cde-delete" data-edit="delete">Delete</button>' : ''}<button class="primary cde-save" data-edit="save" ${this.busy ? 'disabled' : ''}>${this.justSaved ? 'Saved ✓' : 'Save deck'}</button><button data-edit="undo" ${!this.undo.length ? 'disabled' : ''}>Undo</button><button data-edit="reset">Reset</button></div><small>Local suggestions only · ${this.storageFailed ? 'Not saved' : 'Drafts saved automatically'}</small>${this.notice ? `<p role="status">${esc(this.notice)}</p>` : ''}${this.saved[this.row.key]?.source && this.saved[this.row.key].source !== fingerprint(this.row.original) ? '<small>The original deck changed since this draft was created. Reset to load the current deck.</small>' : ''}<nav><button data-edit="deck">My deck (${this.deck.main.length} + ${this.deck.extra.length})</button><button data-edit="pool">All cards</button></nav><div class="cde-panes" data-pane="${this.pane}"><section class="cde-deck"><h3 class="cde-deck-head">Main deck · ${this.deck.main.length} cards${this.deck.main.length ? this.breakdown() : ''}</h3><div class="cde-grid cde-deck-grid">${this.deckTiles('main') || '<p class="cde-empty">Add cards from All cards.</p>'}</div>${this.deck.extra.length ? `<h3 class="cde-deck-head">Extra deck · ${this.deck.extra.length} cards</h3><div class="cde-grid cde-deck-grid">${this.deckTiles('extra')}</div>` : ''}</section><section class="cde-pool"><div class="cde-search"><input aria-label="Search cards" placeholder="Name or card text" value="${esc(this.q)}"><select aria-label="Card type">${[
      [0, 'All types'],
      [1, 'Monsters'],
      [2, 'Spells'],
      [4, 'Traps']
    ]
      .map(([value, label]) => `<option value="${value}" ${value === this.kind ? 'selected' : ''}>${label}</option>`)
      .join(
        ''
      )}</select><button data-edit="filters">Filters</button></div><div class="cde-sort"><label>Sort <select aria-label="Sort cards">${[
      ['frame', 'Frame / type / level / name'],
      ['name', 'Alphabetical'],
      ['type', 'Card type'],
      ['level', 'Level'],
      ['atk', 'ATK'],
      ['defense', 'DEF']
    ]
      .map(([value, label]) => `<option value="${value}" ${this.sort === value ? 'selected' : ''}>${label}</option>`)
      .join(
        ''
      )}</select></label><button data-edit="direction" aria-label="Reverse sort order">${this.direction === 1 ? 'Ascending ↑' : 'Descending ↓'}</button></div><div class="cde-library cde-grid">${filtered
      .slice(this.page * PAGE_SIZE, (this.page + 1) * PAGE_SIZE)
      .map(card => this.tile(card.id, true))
      .join(
        ''
      )}</div><div class="cde-pagination"><button data-edit="prev" ${!this.page ? 'disabled' : ''}>‹</button><span>${this.page + 1}/${pages} · ${filtered.length} cards</span><button data-edit="next" ${this.page >= pages - 1 ? 'disabled' : ''}>›</button></div></section></div><footer><details class="${issues.errors.length ? 'cde-checks-bad' : 'cde-checks-ok'}"><summary>${issues.errors.length ? issues.errors.length + ' deck checks' : 'Deck size and copies OK'} · ${issues.warnings.length} UC restrictions</summary>${[...issues.errors, ...issues.warnings].map(message => `<p>${esc(message)}</p>`).join('')}</details><button data-edit="export" ${this.busy ? 'disabled' : ''}>Export</button></footer></section>`;
    for (const [selector, [top, left]] of Object.entries(scrollState)) {
      const el = this.root.querySelector(selector);
      if (el) {
        el.scrollTop = top;
        el.scrollLeft = left;
      }
    }
    if (this.testLabel !== false)
      this.root
        .querySelector('.cde-header-actions')
        ?.insertAdjacentHTML(
          'afterbegin',
          this.testLabel
            ? `<button class="primary cde-test" data-edit="test" title="${esc(this.testLabel)}">${esc(this.testLabel)}</button>`
            : '<button class="primary cde-test" data-edit="test" title="Use this deck against the other selected CPU deck">Test duel</button>'
        );
    this.root.querySelector('.cde-sort select').onchange = e => {
      this.sort = e.target.value;
      this.page = 0;
      this.render();
    };
    // Typing redraws the editor, so the new search box gets the focus and caret back.
    const searchInput = this.root.querySelector('.cde-search input');
    searchInput.oninput = () => {
      this.q = searchInput.value;
      this.page = 0;
      const caret = searchInput.selectionStart;
      this.render();
      const next = this.root.querySelector('.cde-search input');
      next.focus();
      next.setSelectionRange(caret, caret);
    };
    this.root.querySelector('.cde-search select').onchange = e => {
      this.kind = +e.target.value;
      this.page = 0;
      this.render();
    };
  }
  // The "Choose a character" window: tabs for regular, Ultimate Collector and custom decks.
  chooseDeck() {
    const dialog = document.createElement('dialog');
    dialog.className = 'cde-picker';
    this.picker = dialog;
    let selected = this.row.character || 'custom';
    const isUC = row => !!this.content.characters[row.character]?.ultimate_collector;
    let category = this.row.character === undefined ? 'custom' : isUC(this.row) ? 'uc' : 'regular';
    // Custom decks get their own tab (user, 2026-11-25), each shown with the first card added to it.
    const customDeck = row => (row.key === this.row.key ? this.deck : this.saved[row.key]?.deck),
      firstCard = row => {
        const deck = customDeck(row);
        return deck?.main?.[0] ?? deck?.extra?.[0];
      };
    const customTiles = () =>
      `<button class="cde-custom-new" data-picker-new><b aria-hidden="true">+</b><span>New Deck</span></button>${this.rows
        .filter(row => row.character === undefined)
        .map(row => {
          const id = firstCard(row),
            cardCount = customDeck(row)?.main?.length || 0;
          return `<button class="cde-custom-deck" data-deck-key="${esc(row.key)}" aria-pressed="${row.key === this.row.key}" title="${esc(row.title)}">${id != null ? `<i class="cde-custom-art" aria-hidden="true" style="background-image:url('assets/cards/${esc(id)}.jpg')"></i>` : '<i aria-hidden="true">?</i>'}<span>${esc(row.title)}</span><small>${cardCount} cards</small></button>`;
        })
        .join('')}`;
    // One row per character (its first deck), for the portrait grid.
    const groups = [
      ...new Map(this.rows.filter(row => row.character !== undefined).map(row => [row.character, row])).values()
    ];
    const paint = () => {
      const decks = this.rows.filter(row =>
          selected === 'custom' ? row.character === undefined : row.character === selected
        ),
        firstDeck = decks[0];
      dialog.innerHTML = `<header><h2>Choose a character</h2><button data-picker-close aria-label="Close deck selection">Close</button></header><div class="cde-picker-categories"><button data-category="regular" aria-pressed="${category === 'regular'}">Characters</button><button data-category="uc" aria-pressed="${category === 'uc'}">Ultimate Collector</button><button data-category="custom" aria-pressed="${category === 'custom'}">Custom decks</button></div>${
        category === 'custom'
          ? `<div class="cde-portrait-grid cde-custom-grid">${customTiles()}</div>`
          : `<div class="cde-portrait-grid">${groups
              .filter(row => isUC(row) === (category === 'uc'))
              .map(
                row =>
                  `<button data-cde-character="${esc(row.character)}" aria-pressed="${selected === row.character}" title="${esc(row.title)}"><img loading="lazy" src="assets/${esc(row.portrait)}" alt=""><span>${esc(row.title)}</span></button>`
              )
              .join(
                ''
              )}</div><section class="cde-tier-picker"><h3>${esc(firstDeck?.title || 'Choose a character')}</h3><p>Choose the deck to edit</p><div>${decks.map(row => `<button data-deck-key="${esc(row.key)}" aria-pressed="${row.key === this.row.key}">${esc(row.label)}${this.saved[row.key] ? ' · Saved draft' : ''}</button>`).join('')}</div></section>`
      }`;
    };
    dialog.onclick = e => {
      e.stopPropagation();
      if (e.target.closest('[data-picker-new]')) {
        dialog.close();
        this.action('new');
        return;
      }
      const close = e.target.closest('[data-picker-close]'),
        character = e.target.closest('[data-cde-character]'),
        deck = e.target.closest('[data-deck-key]'),
        tab = e.target.closest('[data-category]');
      if (close) dialog.close();
      else if (tab) {
        category = tab.dataset.category;
        if (category !== 'custom') selected = groups.find(row => isUC(row) === (category === 'uc'))?.character;
        paint();
      } else if (character) {
        const grid = dialog.querySelector('.cde-portrait-grid'),
          top = grid.scrollTop;
        selected = character.dataset.cdeCharacter;
        paint();
        dialog.querySelector('.cde-portrait-grid').scrollTop = top;
      } else if (deck) {
        this.select(deck.dataset.deckKey);
        dialog.close();
      }
    };
    dialog.onclose = () => {
      dialog.remove();
      if (this.picker === dialog) this.picker = null;
    };
    document.body.append(dialog);
    paint();
    dialog.showModal();
  }
  // Asks for a deck name (up to NAME_LIMIT characters) and calls onName(title).
  nameDeck(initial, verb, onName) {
    const dialog = document.createElement('dialog');
    dialog.className = 'cde-name';
    dialog.innerHTML = `<form method="dialog"><h2>Name your deck</h2><input aria-label="Deck name" maxlength="${NAME_LIMIT}" value="${esc(initial)}" autocomplete="off" enterkeyhint="done"><div><button type="button" data-no>Cancel</button><button class="primary" data-yes>${esc(verb)}</button></div></form>`;
    document.body.append(dialog);
    this.prompt = dialog;
    const input = dialog.querySelector('input');
    dialog.querySelector('[data-no]').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const title = input.value.replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT) || initial;
      dialog.close();
      onName(title);
    };
    dialog.onclose = () => {
      dialog.remove();
      if (this.prompt === dialog) this.prompt = null;
    };
    dialog.showModal();
    input.focus();
    input.select();
  }
  // A small Cancel / Continue dialog.
  confirm(message, onContinue) {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = `<p>${esc(message)}</p><button data-no>Cancel</button><button data-yes>Continue</button>`;
    document.body.append(dialog);
    this.prompt = dialog;
    dialog.querySelector('[data-no]').onclick = () => dialog.close();
    dialog.querySelector('[data-yes]').onclick = () => {
      dialog.close();
      onContinue();
    };
    dialog.onclose = () => {
      dialog.remove();
      if (this.prompt === dialog) this.prompt = null;
    };
    dialog.showModal();
  }
  // Back button: closes an open dialog first, then leaves (asking first when the draft could not be saved).
  back() {
    for (const dialog of [this.picker, this.exportDialog, this.prompt, this.searchDialog])
      if (dialog?.open) {
        dialog.close();
        return;
      }
    if (this.storageFailed)
      return this.confirm('This draft could not be saved. Leave without saving?', () => this.onBack());
    this.onBack();
  }
  // Exit button: like back(), but leaves to the menu.
  exitToMenu() {
    for (const dialog of [this.picker, this.exportDialog, this.prompt, this.searchDialog])
      if (dialog?.open) {
        dialog.close();
        return;
      }
    if (this.storageFailed)
      return this.confirm('This draft could not be saved. Leave without saving?', () => this.onExit());
    this.onExit();
  }
  // Handles every [data-edit] button by its name; `button` is the pressed button.
  async action(action, button) {
    if (action === 'test') return this.onTestDeck?.(cloneDeck(this.deck), this.row.title, this.row.label);
    if (this.busy) return;
    if (action === 'choose') return this.chooseDeck();
    if (action === 'save') {
      this.save();
      this.notice = this.storageFailed
        ? 'Storage is full or unavailable. Export before leaving.'
        : 'Deck saved. Find it in My decks.';
      this.justSaved = !this.storageFailed;
      clearTimeout(this.savedTimer);
      this.savedTimer = setTimeout(() => {
        this.justSaved = false;
        if (!this.dead) this.render();
      }, SAVED_LABEL_MS);
      playUISound('deck-select');
      return this.render();
    }
    if (action === 'direction') {
      this.direction *= -1;
      this.page = 0;
      return this.render();
    }
    if (action === 'back') return this.back();
    if (action === 'exit') return this.exitToMenu();
    if (action === 'plus' || action === 'minus') return this.change(+button.dataset.id, action === 'plus' ? 1 : -1);
    if (action === 'inspect') return this.inspect(+button.dataset.id);
    if (action === 'deck' || action === 'pool') {
      this.pane = action;
      return this.render();
    }
    if (action === 'new')
      return this.nameDeck(
        'Custom deck ' + (this.rows.filter(row => row.key.startsWith('custom:')).length + 1),
        'Create',
        title => {
          const key = 'custom:' + Date.now();
          this.rows.push({ key, title, label: 'Custom deck', original: { main: [], extra: [] } });
          this.select(key);
          this.save();
          this.render();
        }
      );
    // Delete a custom deck (user, Discord 2026-11-26); the CPU decks only Reset.
    if (action === 'delete' && this.row.key.startsWith('custom:')) {
      const row = this.row;
      return this.confirm(`Delete "${row.title}"? This can't be undone.`, () => {
        delete this.saved[row.key];
        this.rows = this.rows.filter(other => other !== row);
        try {
          localStorage.setItem(KEY, JSON.stringify(this.saved));
        } catch {}
        const next = this.rows.find(other => !other.key.startsWith('custom:')) || this.rows[0];
        if (next) this.select(next.key);
        this.notice = `Deleted "${row.title}".`;
        this.render();
      });
    }
    if (action === 'rename' && this.row.key.startsWith('custom:'))
      return this.nameDeck(this.row.title, 'Save', title => {
        this.row.title = title;
        this.save();
        this.render();
      });
    if (action === 'undo') {
      this.deck = this.undo.pop();
      this.save();
      return this.render();
    }
    if (action === 'reset')
      return this.confirm('Reset this draft to its original deck?', () => {
        this.undo.push(cloneDeck(this.deck));
        this.deck = cloneDeck(this.row.original);
        delete this.saved[this.row.key];
        this.save();
        this.render();
      });
    if (action === 'filters') {
      openSearch('cpu-editor', this.cards, () => {
        if (!this.dead) {
          this.page = 0;
          this.render();
        }
      });
      this.searchDialog = document.querySelector('dialog.effect-search');
      return;
    }
    if (action === 'prev' || action === 'next') {
      this.page += action === 'prev' ? -1 : 1;
      return this.render();
    }
    if (action === 'export') {
      if (!this.deck.main.length && !this.deck.extra.length) {
        this.notice = 'Add some cards first.';
        return this.render();
      }
      this.busy = true;
      this.notice = 'Preparing preview…';
      this.render();
      try {
        const args = { ...this.row, deck: cloneDeck(this.deck), cards: this.cards, version: this.content.version };
        const issues = deckIssues(
          this.deck,
          this.cards,
          this.row.key.startsWith('custom:') ? MAIN_DECK_SIZE : Math.min(MAIN_DECK_SIZE, this.row.original.main.length)
        );
        const blob = await renderDeckImage(args);
        if (this.dead) return;
        const text =
          textDeck(args) + '\n\nDECK CHECKS\n' + ([...issues.errors, ...issues.warnings].join('\n') || 'No issues.');
        this.exportURL = URL.createObjectURL(blob);
        const dialog = document.createElement('dialog');
        dialog.className = 'cde-export';
        dialog.innerHTML = `<header><h2>Deck export</h2><button data-close>Close</button></header><div class="cde-export-actions"><button data-save-image>Save image</button><button data-copy>Copy decklist</button></div><div class="cde-export-body"><img src="${this.exportURL}" alt="${esc(this.row.title)} deck image"><section><p>Copy the list to share your suggestion.</p><textarea readonly aria-label="Decklist">${esc(text)}</textarea><span role="status"></span></section></div>`;
        document.body.append(dialog);
        this.exportDialog = dialog;
        dialog.querySelector('[data-close]').onclick = () => dialog.close();
        dialog.querySelector('[data-save-image]').onclick = async e => {
          const saveButton = e.currentTarget;
          saveButton.disabled = true;
          try {
            const result = await saveDeckImage(blob, this.row.title + ' ' + this.row.label);
            if (dialog.isConnected) dialog.querySelector('[role=status]').textContent = result;
          } catch (error) {
            if (dialog.isConnected) dialog.querySelector('[role=status]').textContent = error.message;
          } finally {
            saveButton.disabled = false;
          }
        };
        dialog.querySelector('[data-copy]').onclick = async () => {
          const field = dialog.querySelector('textarea');
          try {
            await navigator.clipboard.writeText(text);
            dialog.querySelector('[role=status]').textContent = 'Copied';
          } catch {
            field.focus();
            field.select();
            dialog.querySelector('[role=status]').textContent = 'Text selected — use Copy.';
          }
        };
        dialog.onclose = () => {
          URL.revokeObjectURL(this.exportURL);
          this.exportURL = null;
          dialog.remove();
          this.exportDialog = null;
        };
        dialog.showModal();
        this.notice = '';
      } finally {
        this.busy = false;
        this.render();
      }
    }
  }
  // Removes every listener and dialog this editor added.
  destroy() {
    this.dead = true;
    clearTimeout(this.savedTimer);
    this.cancelHold();
    this.root.removeEventListener('pointerdown', this.deckDown);
    this.root.removeEventListener('contextmenu', this.deckContext);
    window.removeEventListener('pointermove', this.deckMove);
    window.removeEventListener('pointerup', this.deckUp);
    window.removeEventListener('pointercancel', this.deckUp);
    window.removeEventListener('blur', this.cancelHold);
    this.root.removeEventListener('click', this.click, true);
    window.removeEventListener('beforeunload', this.unload);
    this.picker?.remove();
    this.exportDialog?.remove();
    if (this.exportURL) URL.revokeObjectURL(this.exportURL);
    this.prompt?.remove();
    this.searchDialog?.remove();
  }
}
