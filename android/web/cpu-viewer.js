// Watch CPU duel: two CPU decks play each other on a board the player can watch, pause, step and rewind, plus tournament
// brackets (cpu-tournament.js). Imported by mobile.js, sandbox-setup.js (Free Duels subclasses it) and duel-replay-viewer.js
// (ReplayViewer extends it). Clicks on [data-cpu] elements are handled in action(). Every duel is deterministic from its seed
// and the answers the CPU gave (this.decisions), which is how Step back and Restart work: restart and re-apply the answers.
import { lpText } from './lp-cap.js';
import { statText } from './stat-cap.js';
import { displayCardText } from './card-inspection.js';
import { CPUDeckEditor, loadSavedCPUDecks, deleteSavedCPUDeck } from './cpu-deck-editor.js';
import { cpuMatchDecks, shuffleCPUMainDecks } from './cpu-deck-model.js';
import { genreIcons, typeIcon } from './card-search.js';
import { loadDuelResources } from './engine.js';
import { MobileDuel, L } from './duel.js';
import {
  newTournament,
  nextMatch,
  champion,
  filled,
  nextEmptySlot,
  recordDuel,
  fillRandom,
  tournamentMarkup,
  drawBracketLines,
  settingsOf,
  loadSettings,
  saveSettings,
  readSettingsForm,
  settingsMarkup,
  turnLimitResult,
  shuffleSlots,
  playOutDuel,
  DRAW_LIMIT
} from './cpu-tournament.js';
export { shuffleCPUDeck } from './cpu-deck-model.js';
// Duel script for spectator duels: the second RNG mode and the anti-streak hook, no relics or curses. Also in mod-deck-test-core.js.
const PASSIVES = '-- SHADOW_RUN_RNG 2\nif Duel.EnableRogueAntiStreak then Duel.EnableRogueAntiStreak() end';
// A random 32-bit seed (never equal to the previous one).
const freshSeed = previous => {
  const value = globalThis.crypto?.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] : Date.now() >>> 0;
  return value === previous >>> 0 ? (value + 1) >>> 0 : value;
};
// Escapes text for the HTML strings below.
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// Seeds from the clock stay below 2^31 - 1.
const SEED_MODULUS = 2147483647;
// Lines kept in the duel log, and visual cues queued for the presenter.
const MAX_LOG_LINES = 1500;
const MAX_QUEUED_CUES = 400;
// EDOPro bits: face-up = POS_FACEUP_ATTACK 0x1 | POS_FACEUP_DEFENSE 0x4; defense = POS_FACEUP_DEFENSE 0x4 |
// POS_FACEDOWN_DEFENSE 0x8; TYPE_MONSTER 0x1.
const POS_FACEUP = 5;
const POS_DEFENSE = 12;
const TYPE_MONSTER = 1;
// Tournament timing (ms): the VS intro before a duel, the pause on a finished duel, the bracket before the next duel.
const VS_INTRO_MS = 2300;
const RESULT_PAUSE_MS = 3500;
const NEXT_DUEL_DELAY_MS = 5000;
// Skip duel replays a drawn duel at most this many times.
const MAX_SKIPPED_DUELS = 16;
// `root` is the element to draw into, `content` the game data, `inspect`/`dialog` helpers from mobile.js, `onExit` leaves
// the screen. Options may include `presenter` (draws on the real duel screen with animations instead of this board).
export class CPUViewer {
  constructor({ root, content, inspect, dialog, onExit, ...options }) {
    Object.assign(this, { root, content, inspect, dialog, onExit, options });
    this.content = {
      ...content,
      characters: { ...content.characters, ...content.cpuWatchOpponents },
      cpuDecks: content.cpuWatchDecks || content.cpuDecks
    };
    this.ids = Object.keys(this.content.cpuDecks || {})
      .map(Number)
      .filter(id => this.content.cpuDecks[id]?.length && this.content.characters[id]);
    this.characters = this.ids.slice(0, 2);
    this.tiers = [0, 0];
    this.testDeck = null;
    this.seed = Date.now() % SEED_MODULUS;
    this.speed = 700;
    this.paused = true;
    this.reveal = true;
    this.history = [];
    this.generation = 0;
    this.listener = e => {
      const button = e.target.closest('[data-cpu]');
      if (!button) return;
      e.stopImmediatePropagation();
      this.action(button.dataset.cpu, button).catch(error => {
        this.paused = true;
        this.error = error.message;
        if (this.state) this.render();
        else {
          this.setup();
          this.dialog('CPU duel', `<p>${esc(error.message)}</p>`);
        }
      });
    };
    root.addEventListener('click', this.listener, true);
    this.setup();
  }
  // The setup screen (pick two duelists and decks), and a reset of every running duel and timer.
  setup() {
    this.lineObserver?.disconnect();
    this.lineObserver = null;
    this.tournamentOpen = false;
    this.match = null;
    clearTimeout(this.returnTimer);
    clearTimeout(this.advanceTimer);
    this.editor?.destroy();
    this.editor = null;
    this.testDeck = null;
    clearTimeout(this.timer);
    this.paused = true;
    this.engine?.destroy();
    this.engine = null;
    this.generation++;
    this.state = null;
    this.editSide ??= 0;
    for (const side of this.seats())
      this.tiers[side] = Math.min(this.tiers[side], this.content.cpuDecks[this.characters[side]].length - 1);
    this.ownDecks ??= [null, null];
    const side = this.editSide,
      id = this.characters[side],
      character = this.content.characters[id],
      own = this.ownDecks[side],
      deck = own?.deck || this.content.cpuDecks[id][this.tiers[side]];
    this.category ??= character.ultimate_collector ? 'uc' : 'regular';
    const ownList = this.category === 'mine' ? this.ownDeckList() : null,
      regularCount = this.ids.filter(other => !this.content.characters[other].ultimate_collector).length;
    const visibleIds = this.ids.filter(
      other => !!this.content.characters[other].ultimate_collector === (this.category === 'uc')
    );
    this.root.innerHTML = `<section class="page character-select-page cpu-setup"><header><button data-cpu="editor">Deck editor</button>${this.options?.presenter ? '<button data-cpu="tournament">Tournament</button>' : ''}${this.headerExtra()}<button class="cpu-exit" data-cpu="exit" aria-label="Exit" title="Exit">×</button></header><div class="cpu-picker-title"><h2>${this.text.title}</h2><p>${this.text.subtitle}</p><nav class="cpu-category-tabs" aria-label="Opponent category">${[
      ['regular', 'Characters'],
      ['uc', 'Ultimate Collector'],
      ['mine', 'My decks']
    ]
      .map(
        ([key, label]) =>
          `<button data-cpu="category" data-category="${key}" aria-pressed="${this.category === key}" class="${this.category === key ? 'active' : ''}">${label}</button>`
      )
      .join(
        ''
      )}</nav></div><div class="char-layout"><div class="roster cpu-roster-${this.category}${ownList ? ' cpu-own-roster' : ''}" style="--roster-rows:${ownList ? Math.max(4, Math.ceil(ownList.length / 6)) : Math.max(1, Math.ceil(visibleIds.length / 6))}">${ownList ? this.ownDeckTiles(ownList) : visibleIds.map(other => `<button class="portrait ${other === id ? 'selected' : ''}" data-cpu="character" data-id="${other}" aria-label="Choose ${esc(this.content.characters[other].name)}" title="${esc(this.content.characters[other].name)}" aria-pressed="${other === id}"><img loading="lazy" decoding="async" src="assets/${this.content.characters[other].sprite}" alt=""><span>${esc(this.content.characters[other].name)}</span>${this.seatBadge(other)}</button>`).join('')}</div><div class="duelist-selection"><div class="cpu-side-tabs${this.seats().length > 2 ? ' cpu-side-tabs-four' : ''}">${this.seats()
      .map(
        seat =>
          `<button data-cpu="side" data-side="${seat}" class="${side === seat ? 'active' : ''}" aria-pressed="${side === seat}"><small>${this.seatLabel(seat)}</small><strong>${esc(this.ownDecks[seat]?.title || this.content.characters[this.characters[seat]].name)}</strong></button>`
      )
      .join(
        ''
      )}</div><aside class="char-details"><div class="duelist-hero" style="background-image:url('assets/${character.background || 'character-backgrounds/' + id + '.jpg'}')"><img src="assets/${character.sprite}" alt="${esc(character.name)}"><h2>${esc(character.name)}</h2></div><div class="cpu-deck-select">${own ? `<h3>${this.text.ownDeck || 'Your deck'}</h3><p class="cpu-own-title"><strong>${esc(own.title)}</strong></p><p class="cpu-own-pilot"><small>Played by</small> ${esc(character.name)}</p>` : ''}${own ? '' : `<h3>Choose Deck</h3><div class="cpu-tier-tabs">${this.content.cpuDecks[id].map((record, tier) => `<button data-cpu="tier" data-tier="${tier}" class="${this.tiers[side] === tier ? 'active' : ''}" aria-pressed="${this.tiers[side] === tier}">${esc(record.label || ['Tier 1', 'Tier 2', 'Tier 3', 'Endless'][tier] || 'Deck')}</button>`).join('')}</div>`}<p>${deck.main.length} main deck cards${deck.extra.length ? ' · ' + deck.extra.length + ' Extra Deck' : ''}</p><button data-cpu="deck">Inspect deck</button>${own ? ' <button data-cpu="clear-own">Use campaign deck</button>' : ''}</div>${this.seatExtra(side)}</aside><p class="cpu-fair-match">${this.text.footer}</p><button class="primary cpu-start" data-cpu="start">${this.text.start}</button></div></div></section>`;
  }
  // Hooks for the Sandbox setup (sandbox-setup.js), which reuses this screen for a player-versus-CPU duel; the hooks
  // below return this screen's own values. Wording of the setup screen:
  get text() {
    return {
      title: 'Watch CPU duel',
      subtitle: 'Choose two opponents and their current campaign decks',
      footer: '8,000 LP each · No relics or curses',
      start: 'Watch duel',
      testLabel: false
    };
  }
  // A seat's name on its tab, and extra controls under the seat's details.
  seatLabel(seat) {
    return 'CPU ' + (seat + 1);
  }
  seatExtra() {
    return '';
  }
  // Seats shown, in tab order (Free Duels' Tag Duel adds a partner and a second opponent), extra header buttons, and the
  // seat badge on a roster portrait.
  seats() {
    return [0, 1];
  }
  headerExtra() {
    return '';
  }
  seatBadge(id) {
    const seat = this.seats().find(candidate => this.characters[candidate] === id);
    return seat == null ? '' : `<b class="cpu-seat">${this.seatLabel(seat)}</b>`;
  }
  // The deck editor's Test duel button: here, pick the opposing CPU deck.
  editedDeck(deck, title, label) {
    return this.chooseTestOpponent(deck, title, label);
  }
  // "My decks" tab (Discord, Nori, 2026-11-22): the deck editor's saved drafts, custom decks first, then edited
  // character decks (played by that character). A custom deck is played by the character already in the seat.
  ownDeckList() {
    let saved = {};
    try {
      saved = loadSavedCPUDecks();
    } catch {}
    const custom = [],
      edited = [];
    for (const [key, draft] of Object.entries(saved)) {
      if (key.startsWith('custom:')) {
        custom.push({ key, title: draft.title, label: 'Custom deck', deck: draft.deck, character: null });
        continue;
      }
      const cut = key.indexOf(':'),
        character = Number(key.slice(0, cut)),
        tier = this.content.cpuDecks[character]?.findIndex(record => record.label === key.slice(cut + 1));
      if (this.ids.includes(character) && tier >= 0)
        edited.push({
          key,
          title: this.content.characters[character].name,
          label: key.slice(cut + 1),
          deck: draft.deck,
          character,
          tier
        });
    }
    return [...custom.sort((a, b) => a.key.localeCompare(b.key)), ...edited];
  }
  // The My decks roster: a "+ New Deck" tile, then one tile per saved deck.
  ownDeckTiles(list) {
    const add =
      '<button class="cpu-new-deck" data-cpu="new-deck"><b aria-hidden="true">+</b><span>New Deck</span></button>';
    if (!list.length) return add + '<p class="cpu-own-empty">No saved decks yet. Build one in the Deck editor.</p>';
    return add + this.ownDeckTileList(list);
  }
  ownDeckTileList(list) {
    // The deck's picture when it has no character: its first monster, else its first card.
    const monster = deck =>
      deck.main.find(id => this.content.cards.find(card => card.id === id)?.data?.type & TYPE_MONSTER) ?? deck.main[0];
    return list
      .map(entry => {
        const picture = entry.character
            ? this.content.characters[entry.character].sprite
            : monster(entry.deck) != null
              ? `cards/${monster(entry.deck)}.jpg`
              : '',
          seat = this.seats().find(candidate => this.ownDecks[candidate]?.key === entry.key) ?? -1;
        // Discord Dec 1: a × on every saved deck deletes it (after a confirm). An empty deck is greyed instead of disabled,
        // so its × still takes taps; choosing it still does nothing.
        const remove = `<b class="cpu-own-delete" role="button" tabindex="0" data-cpu="delete-own" data-key="${esc(entry.key)}" aria-label="Delete ${esc(entry.title)}" title="Delete">×</b>`;
        return `<button class="portrait cpu-own-deck ${entry.character ? '' : 'cpu-own-custom'} ${seat === this.editSide ? 'selected' : ''}${entry.deck.main.length ? '' : ' cpu-own-unplayable'}" data-cpu="own" data-key="${esc(entry.key)}" aria-label="Choose ${esc(entry.title)}" ${entry.deck.main.length ? '' : 'aria-disabled="true"'}>${picture ? `<img loading="lazy" decoding="async" src="assets/${esc(picture)}" alt="">` : ''}<span>${esc(entry.title)}</span><small>${esc(entry.label)}</small>${seat >= 0 ? `<b class="cpu-seat">${this.seatLabel(seat)}</b>` : ''}${remove}</button>`;
      })
      .join('');
  }
  // Asks first; deleting also clears any seat that was using that deck.
  deleteOwnDeck(key) {
    const o = this.ownDeckList().find(entry => entry.key === key);
    if (!o) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'cpu-own-delete-confirm';
    dialog.innerHTML = `<p>${esc(`Delete "${o.title}"? This can't be undone.`)}</p><div class="cpu-own-delete-buttons"><button type="button" data-no>Cancel</button><button type="button" class="primary" data-yes>Delete</button></div>`;
    dialog.querySelector('[data-no]').onclick = () => dialog.close();
    dialog.querySelector('[data-yes]').onclick = () => {
      dialog.close();
      try {
        deleteSavedCPUDeck(key);
      } catch {
        this.dialog('My decks', '<p>Storage is full or unavailable.</p>');
        return;
      }
      for (let seat = 0; seat < 2; seat++) if (this.ownDecks?.[seat]?.key === key) this.ownDecks[seat] = null;
      this.remember?.();
      this.setup();
    };
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }
  // Test duel from the deck editor: pick any other character's deck to play the edited deck against.
  chooseTestOpponent(deck, title, label = '') {
    const side = this.editSide,
      opponentSide = 1 - side,
      ownCharacter = this.characters[side];
    const options = this.ids
      .filter(id => id !== ownCharacter)
      .flatMap(id =>
        this.content.cpuDecks[id].map((record, tier) => ({ id, tier, record, character: this.content.characters[id] }))
      );
    if (!options.length) throw Error('No opposing CPU decks are available.');
    const picker = document.createElement('dialog');
    picker.className = 'cpu-test-picker';
    picker.innerHTML = `<header><h2>Choose an opposing deck</h2><button type="button" data-test-close>Cancel</button></header><p>Testing your edited deck: <strong>${esc(title)}</strong>${label ? ` · ${esc(label)}` : ''}</p><div class="cpu-test-deck-list">${options.map(({ id, tier, record, character }) => `<button type="button" class="cpu-test-deck" data-test-character="${id}" data-test-tier="${tier}"><span><strong>${esc(character.name)}</strong><small>${esc(record.label || 'Deck ' + (tier + 1))}</small></span><small>${record.main.length} main${record.extra?.length ? ' · ' + record.extra.length + ' extra' : ''}</small></button>`).join('')}</div>`;
    picker.addEventListener('click', e => {
      if (e.target.closest('[data-test-close]')) {
        picker.close();
        return;
      }
      const button = e.target.closest('[data-test-character]');
      if (!button) return;
      const id = Number(button.dataset.testCharacter),
        tier = Number(button.dataset.testTier);
      if (!this.content.cpuDecks[id]?.[tier] || id === ownCharacter) return;
      this.characters[opponentSide] = id;
      this.tiers[opponentSide] = tier;
      this.testDeck = { deck: structuredClone(deck), title, label, side };
      picker.close();
      this.editor?.destroy();
      this.editor = null;
      this.start().catch(error => {
        this.setup();
        this.dialog('CPU duel', `<p>${esc(error.message)}</p>`);
      });
    });
    picker.onclose = () => {
      picker.remove();
      if (this.testPicker === picker) this.testPicker = null;
    };
    document.body.append(picker);
    this.testPicker = picker;
    picker.showModal();
  }
  // Builds and plays a duel from the chosen decks. `repeat` keeps the same seed (Restart, Step back); `replay` = answers to
  // re-apply instantly (25 at a time, yielding to the browser between batches); `generation` drops a start that a newer one overtook.
  async start(repeat = false, { replay = [], paused = false } = {}) {
    if (!repeat) {
      if (this.characters[0] === this.characters[1] && !this.match) throw Error('Choose two different opponents.');
      this.seed = freshSeed(this.seed);
    }
    clearTimeout(this.timer);
    this.engine?.destroy();
    this.engine = null;
    const generation = ++this.generation;
    this.history = [];
    this.decisions = [];
    this.paused = true;
    this.state = null;
    this.error = '';
    this.preview = null;
    if (!this.options?.presenter?.active(this))
      this.root.innerHTML =
        '<section class="loading"><img class="loading-wizard" src="assets/time-wizard.png" alt="Time Wizard"><h2>Preparing CPU duel…</h2><progress></progress></section>';
    const resources = await loadDuelResources();
    if (generation !== this.generation) return;
    const created = await new MobileDuel([...this.content.cards, ...(this.content.tokenCards || [])]).init(resources);
    if (generation !== this.generation) {
      created.destroy();
      return;
    }
    this.engine = created;
    const decks = this.testDeck
      ? cpuMatchDecks(this.characters, this.tiers, this.content.cpuDecks, this.testDeck)
      : this.characters.map((id, seat) => this.ownDecks?.[seat]?.deck || this.content.cpuDecks[id][this.tiers[seat]]);
    // Spectator matches deliberately receive no campaign passive script or modifiers.
    const main = shuffleCPUMainDecks(decks, this.seed);
    // A tournament duel uses the tournament's starting LP and opening hand (tournament settings, user Dec 12).
    const rules = this.match ? settingsOf(this.tournament) : null,
      lp = rules?.lp ?? 8000,
      hand = rules?.hand ?? 5;
    this.state = this.engine.start(
      main[0],
      main[1],
      lp,
      lp,
      hand,
      this.seed,
      decks[0].extra,
      decks[1].extra,
      PASSIVES,
      hand
    );
    this.capture();
    for (let i = 0; i < replay.length; i++) {
      this.applyDecision(replay[i]);
      if (i % 25 === 24) {
        await new Promise(resolve => setTimeout(resolve, 0));
        if (generation !== this.generation) return;
      }
    }
    if (replay.length) this.dropCues();
    this.paused = paused || !!this.state.finished;
    this.render();
    this.schedule();
  }
  // Moves the engine's new visual events into the text history (kept to MAX_LOG_LINES) and, with a presenter, into the cue list.
  capture() {
    const raw = this.engine.visuals.splice(0);
    if (this.options?.presenter) {
      (this.cues ??= []).push(...raw);
      if (this.cues.length > MAX_QUEUED_CUES) this.cues.splice(0, this.cues.length - MAX_QUEUED_CUES);
    }
    const events = raw.filter(visual => visual.kind !== 'move' && visual.kind !== 'draw');
    for (const event of events) {
      const actor =
        this.content.characters[this.characters[event.player ?? event.card?.controller ?? this.state.player]].name;
      this.history.push(
        event.kind === 'lp'
          ? `${actor}: ${event.amount > 0 ? '+' + event.amount : event.amount < 0 ? '-' + statText(-event.amount) : event.amount} LP`
          : event.kind === 'turn'
            ? `${actor}'s turn`
            : event.text || event.kind
      );
    }
    if (this.history.length > MAX_LOG_LINES) this.history.splice(0, this.history.length - MAX_LOG_LINES);
  }
  // Auto-play continues while not paused and the duel is running.
  canContinue() {
    return !this.paused && !this.state?.finished && !!this.engine;
  }
  // Queues the next CPU step after the speed delay; `scheduled` is a token that cancels stale timers.
  // Watching on the duel screen (presenter, user Dec 10): the next step waits until this one's animations have played, then
  // the speed's pause. Without a presenter the board below is drawn as before.
  schedule() {
    clearTimeout(this.timer);
    const token = (this.scheduled = (this.scheduled || 0) + 1);
    if (!this.canContinue()) return;
    // Runs one step after the delay, unless a newer schedule() or a pause came first.
    const go = () => {
      if (token !== this.scheduled || !this.canContinue()) return;
      this.timer = setTimeout(
        () => {
          try {
            this.step();
          } catch (error) {
            this.paused = true;
            this.error = error.message;
            this.render();
          }
        },
        this.options?.presenter ? this.options?.presenter.delay(this.speed) : this.speed
      );
    };
    if (this.options?.presenter) Promise.resolve(this.presenting).then(go, go);
    else go();
  }
  // Fast-forwarded steps (a restart, Step back) are not animated again.
  dropCues() {
    this.cues = [];
  }
  // Stops playing and goes back to the bracket or the setup screen (playbackExit).
  leavePlayback() {
    this.paused = true;
    clearTimeout(this.timer);
    this.scheduled = (this.scheduled || 0) + 1;
    this.options?.presenter?.leave();
    return this.playbackExit();
  }
  // Where Bracket / Matchup leads: the bracket during a tournament, else the setup screen.
  playbackExit() {
    return this.match || this.tournament?.started ? this.showTournament() : this.setup();
  }
  // Step back: replays the duel from its seed with every recorded answer but the last.
  async stepBack() {
    if (!this.decisions?.length) return;
    this.paused = true;
    clearTimeout(this.timer);
    const replay = this.decisions.slice(0, -1);
    await this.start(true, { replay, paused: true });
  }
  // Plays one CPU decision: the recorded answer `saved` when replaying, else the engine's own auto() choice (which also
  // updates the CPU's bookkeeping); remembers it for Step back.
  applyDecision(saved) {
    const prompt = this.engine.pending;
    const actor = this.content.characters[this.characters[prompt.player]].name;
    // Re-run policy bookkeeping, but replay the exact recorded core response.
    const generated = this.engine.auto(prompt),
      response = structuredClone(saved ?? generated);
    this.decisions.push(structuredClone(response));
    this.history.push(
      `${actor} · prompt ${prompt.type}: ${JSON.stringify(response, (_, value) => (typeof value === 'bigint' ? String(value) : value))}`
    );
    this.state = this.engine.respond(response);
    this.capture();
  }
  // One CPU decision, then redraw and queue the next. A tournament's turn limit ends the watched duel once it would go
  // past that turn (turnLimitResult).
  step() {
    if (!this.engine || this.state.finished) return;
    this.applyDecision();
    const limit = this.match && turnLimitResult(this.state, settingsOf(this.tournament).turnLimit);
    if (limit) this.state = { ...this.state, finished: limit };
    if (this.state.finished) this.paused = true;
    this.render();
    if (this.state.finished && this.match) this.tournamentDuelOver();
    this.schedule();
  }
  // The side panel's card details (the last inspected card), or a hint before any.
  previewMarkup() {
    const card = this.content.cards.find(c => c.id === this.preview);
    return card
      ? `<img src="assets/cards/${card.id}.jpg" alt="${esc(card.name)}"><h3>${esc(card.name)}</h3><div class="badges">${typeIcon(card)}${esc(card.type || '')} · ${esc(card.race || '')}${card.attribute ? ' · ' + esc(card.attribute) : ''}</div>${card.data.type & TYPE_MONSTER ? `<div class="stats"><img class="genre-icon" src="assets/icons/level-star.png" alt="Level"> ${card.level}<br>ATK ${card.atk < 0 ? '?' : statText(card.atk)} / DEF ${card.defense < 0 ? '?' : statText(card.defense)}</div>` : ''}${genreIcons(card)}<div class="card-text">${esc(displayCardText(card.desc))}</div>`
      : '<p>Tap any card to inspect it. Both hands and set cards are revealed to you.</p>';
  }
  // One card slot of the board grid; face-down cards stay hidden unless `reveal` is on.
  zone(card, p, loc, seq, col, row, label = '') {
    const visible = card && (this.reveal || !!(card.position & POS_FACEUP)),
      monster = loc === L.MZONE;
    return `<button class="zone ${p ? 'enemy' : ''} ${!card ? 'empty' : ''} ${monster && card && card.position & POS_DEFENSE ? 'defense' : ''}" style="grid-column:${col};grid-row:${row}" ${card && visible ? `data-cpu="inspect" data-code="${card.code}" aria-label="Inspect ${esc(this.engine.name(card.code))}"` : 'disabled'}>${card ? `<img src="${visible ? 'assets/cards/' + card.code + '.jpg' : 'assets/card-back.jpg'}" alt="${visible ? esc(this.engine.name(card.code)) : 'Set card'}">` : label}${card && visible && !(card.position & POS_FACEUP) ? '<span class="cpu-set-badge">SET</span>' : ''}${visible && monster ? `<span class="power">${statText(card.attack)} / ${statText(card.defense)}</span>` : ''}</button>`;
  }
  // A Deck/Extra/Graveyard/Banished pile button (shows the top card or a count).
  pile(p, kind, col, row) {
    const items = this.state.players[p][kind],
      count = Array.isArray(items) ? items.filter(Boolean).length : items,
      top = Array.isArray(items) ? items.filter(Boolean).at(-1) : null;
    const visible = top && (this.reveal || top.position & POS_FACEUP),
      label = { deck: 'Deck', extra: 'Extra', grave: 'Graveyard', banished: 'Banished' }[kind];
    return `<button class="zone pile" style="grid-column:${col};grid-row:${row}" data-cpu="pile" data-player="${p}" data-kind="${kind}" aria-label="CPU ${p + 1} ${label}">${count ? `<img src="${visible ? 'assets/cards/' + top.code + '.jpg' : 'assets/card-back.jpg'}" alt="">` : ''}<span class="count">${count || 0}</span><span class="zone-name">${label}</span></button>`;
  }
  // Draws the plain board (no presenter) or hands the step's cues to the presenter.
  render() {
    if (!this.state) return;
    if (this.options?.presenter) {
      this.presenting = this.options?.presenter.show(this, this.cues?.splice(0) || []);
      return;
    }
    const state = this.state,
      duelists = this.characters.map(id => this.content.characters[id]),
      rows = [];
    this.preview ??= state.players[0].hand.find(Boolean)?.code;
    rows.push(
      this.pile(1, 'deck', 2, 1),
      this.pile(1, 'extra', 8, 1),
      this.pile(1, 'grave', 2, 2),
      this.pile(1, 'banished', 1, 2),
      this.zone(state.players[1].spells[5], 1, L.SZONE, 5, 8, 2, 'Field')
    );
    for (let i = 0; i < 5; i++) {
      rows.push(
        this.zone(state.players[1].spells[i], 1, L.SZONE, i, 7 - i, 1),
        this.zone(state.players[1].monsters[i], 1, L.MZONE, i, 7 - i, 2),
        this.zone(state.players[0].monsters[i], 0, L.MZONE, i, i + 3, 4),
        this.zone(state.players[0].spells[i], 0, L.SZONE, i, i + 3, 5)
      );
    }
    rows.push(
      this.zone(state.players[0].spells[5], 0, L.SZONE, 5, 2, 4, 'Field'),
      this.pile(0, 'extra', 2, 5),
      this.pile(0, 'grave', 8, 4),
      this.pile(0, 'banished', 9, 4),
      this.pile(0, 'deck', 8, 5)
    );
    // EDOPro phase values; the Battle Phase's steps (0x8 .. 0x80) all light BP.
    rows.push(
      `<div class="phases">${[
        [1, 'DP'],
        [2, 'SP'],
        [4, 'MP1'],
        [8, 'BP'],
        [256, 'MP2'],
        [512, 'EP']
      ]
        .map(
          ([phase, label]) =>
            `<button disabled class="${(phase === 8 ? state.phase >= 8 && state.phase < 256 : state.phase === phase) ? 'active' : ''}">${label}</button>`
        )
        .join('')}</div>`
    );
    // A player's hand: inspectable card faces while hands are revealed, otherwise disabled card backs.
    const hand = p =>
      state.players[p].hand
        .filter(Boolean)
        .map(
          card =>
            `<button ${this.reveal ? `data-cpu="inspect" data-code="${card.code}" aria-label="Inspect ${esc(this.engine.name(card.code))}"` : 'disabled'}><img src="${this.reveal ? 'assets/cards/' + card.code + '.jpg' : 'assets/card-back.jpg'}" alt="${this.reveal ? esc(this.engine.name(card.code)) : 'Hidden card'}"></button>`
        )
        .join('');
    const status = state.finished
      ? `${state.finished.player < 2 ? duelists[state.finished.player].name + ' wins' : 'Tie'}`
      : `${duelists[state.player].name}'s turn${this.paused ? ' · Paused' : ''}`;
    this.root.innerHTML = `<div class="duel cpu-watch"><aside class="inspection"><div class="cpu-inspect-card">${this.previewMarkup()}</div><div class="cpu-playback"><div><button data-cpu="pause" ${state.finished ? 'disabled' : ''}>${this.paused ? 'Play' : 'Pause'}</button><select id="cpu-speed" aria-label="Playback speed">${[
      [1400, '0.5×'],
      [700, '1×'],
      [400, '2×'],
      [250, '3×'],
      [60, '10×']
    ]
      .map(([value, label]) => `<option value="${value}" ${value === this.speed ? 'selected' : ''}>${label}</option>`)
      .join(
        ''
      )}</select></div><div><button data-cpu="back" ${this.decisions?.length ? '' : 'disabled'}>Step back</button><button data-cpu="step" ${state.finished ? 'disabled' : ''}>Step</button></div><button data-cpu="reveal">${this.reveal ? 'Hide' : 'Reveal'} hands / sets</button><small>Inspecting pauses playback</small></div></aside><section class="duel-main"><div class="duel-particles" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 37 + 7) % 100}%;--y:${(i * 19 + 3) % 100}%;--delay:-${(i * 1.7).toFixed(2)}s;--duration:${10 + (i % 6)}s;--mote-steps:${2 * (10 + (i % 6))}"></i>`).join('')}</div><div class="lpbar"><div class="life"><strong>${lpText(state.lp[0])}</strong><span>${esc(duelists[0].name)}</span></div><div class="turn">TURN<b>${state.turn}</b></div><div class="life enemy"><span>${esc(duelists[1].name)}</span><strong>${lpText(state.lp[1])}</strong></div></div><div class="field-wrap cpu-field"><div class="enemy-hand cpu-hand">${hand(1)}</div><img class="field-character" src="assets/${duelists[1].sprite}" alt="CPU 2"><img class="field-character own" src="assets/${duelists[0].sprite}" alt="CPU 1"><div class="mat">${rows.join('')}</div><div class="cpu-status" role="status">${esc(this.error || status)}</div></div><div class="hand cpu-hand">${hand(0)}</div><div class="duel-tools duel-tools-left"><button data-cpu="log">Log</button>${this.options.flag ? '<button data-cpu="flag">Flag behaviour</button>' : ''}<button data-cpu="restart">Replay seed</button></div><div class="duel-tools duel-tools-right"><button data-cpu="setup">Matchup</button><button data-cpu="exit">Exit</button></div></section></div>`;
    const field = [state.players[0].spells[5], state.players[1].spells[5]].find(
      card => card && card.position & POS_FACEUP
    );
    if (field)
      this.root.querySelector('.duel').style.backgroundImage =
        `linear-gradient(#04171988,#031017aa),url('assets/fields/${field.code}.jpg')`;
    const speed = this.root.querySelector('#cpu-speed');
    speed.onpointerdown = () => clearTimeout(this.timer);
    speed.onblur = () => this.schedule();
    speed.onchange = e => {
      this.speed = Number(e.target.value);
      this.schedule();
    };
  }
  // Handles every [data-cpu] button by its name; `button` is the pressed element.
  async action(action, button) {
    // "+ New Deck" in My decks (user, 2026-11-25) opens the editor straight on naming a new custom deck; Cancel comes back here.
    if (action === 'editor' || action === 'new-deck') {
      this.editor = new CPUDeckEditor({
        root: this.root,
        content: this.content,
        inspect: this.inspect,
        onBack: () => this.setup(),
        onExit: () => this.exitToMenu(),
        onTestDeck: (deck, title, label) => this.editedDeck(deck, title, label),
        testLabel: this.text.testLabel
      });
      if (action === 'new-deck') this.editor.newDeck(() => this.setup());
      return;
    }
    if (action === 'exit') return this.exitToMenu();
    if (action === 'category') {
      if (!['regular', 'uc', 'mine'].includes(button.dataset.category)) return;
      this.category = button.dataset.category;
      return this.setup();
    }
    if (action === 'side') {
      this.editSide = Number(button.dataset.side);
      this.category = this.ownDecks?.[this.editSide]
        ? 'mine'
        : this.content.characters[this.characters[this.editSide]].ultimate_collector
          ? 'uc'
          : 'regular';
      return this.setup();
    }
    if (action === 'own') {
      const entry = this.ownDeckList().find(candidate => candidate.key === button.dataset.key);
      if (!entry?.deck.main.length) return;
      const side = this.editSide,
        other = 1 - side;
      this.ownDecks[side] = { ...entry, deck: structuredClone(entry.deck) };
      if (entry.character != null) {
        if (this.characters[other] === entry.character) this.characters[other] = this.characters[side];
        this.characters[side] = entry.character;
        this.tiers[side] = entry.tier;
      }
      // Next, pick the opponent for the other seat.
      this.editSide = other;
      this.category = this.ownDecks[other]
        ? 'mine'
        : this.content.characters[this.characters[other]].ultimate_collector
          ? 'uc'
          : 'regular';
      return this.setup();
    }
    if (action === 'clear-own') {
      this.ownDecks[this.editSide] = null;
      return this.setup();
    }
    if (action === 'delete-own') return this.deleteOwnDeck(button.dataset.key);
    if (action === 'character') {
      const id = Number(button.dataset.id),
        other = 1 - this.editSide;
      this.ownDecks[this.editSide] = null;
      if (this.characters[other] === id) this.characters[other] = this.characters[this.editSide];
      this.characters[this.editSide] = id;
      return this.setup();
    }
    if (action === 'tier') {
      this.ownDecks[this.editSide] = null;
      this.tiers[this.editSide] = Number(button.dataset.tier);
      return this.setup();
    }
    if (action === 'deck') {
      const seat = this.editSide,
        own = this.ownDecks?.[seat],
        deck = own?.deck || this.content.cpuDecks[this.characters[seat]][this.tiers[seat]];
      return this.dialog(
        'CPU ' + (seat + 1) + ' · ' + (own ? own.title : deck.label || 'Deck ' + (this.tiers[seat] + 1)),
        `<div class="cardgrid">${[...deck.main, ...deck.extra].map(id => `<button class="cardbtn" data-inspect="${id}"><img src="assets/cards/${id}.jpg" alt=""><span>${esc(this.content.cards.find(card => card.id === id)?.name || id)}</span></button>`).join('')}</div>`
      );
    }
    if (action === 'pile') {
      this.paused = true;
      clearTimeout(this.timer);
      const player = Number(button.dataset.player),
        kind = button.dataset.kind,
        cards = this.engine
          .query(player, { deck: L.DECK, extra: L.EXTRA, grave: L.GRAVE, banished: L.REMOVED }[kind])
          .filter(Boolean);
      this.render();
      return this.dialog(
        'CPU ' + (player + 1) + ' · ' + kind,
        `<div class="cardgrid">${cards.map(card => `<button class="cardbtn" data-inspect="${card.code}"><img src="assets/cards/${card.code}.jpg" alt="${esc(this.engine.name(card.code))}"></button>`).join('')}</div>`
      );
    }
    // Any playback button on a finished tournament duel keeps it on screen (Bracket goes back).
    if (this.match && this.state?.finished) clearTimeout(this.returnTimer);
    // The settings window leaves a coming duel's countdown running.
    if (action === 't-settings') return this.openTournamentSettings();
    if (action?.startsWith('t-') || action === 'tournament') {
      clearTimeout(this.advanceTimer);
      return this.tournamentAction(action, button);
    }
    if (action === 'start') return this.start();
    if (action === 'setup') return this.options?.presenter?.active(this) ? this.leavePlayback() : this.setup();
    if (action === 'restart') return this.start(true);
    if (action === 'pause') {
      this.paused = !this.paused;
      this.render();
      this.schedule();
    }
    if (action === 'leave') return this.leavePlayback();
    if (action === 'back') return this.stepBack();
    if (action === 'step') {
      clearTimeout(this.timer);
      this.paused = true;
      this.step();
    }
    if (action === 'reveal') {
      this.reveal = !this.reveal;
      this.render();
    }
    if (action === 'inspect') {
      this.preview = Number(button.dataset.code);
      this.paused = true;
      clearTimeout(this.timer);
      this.render();
      this.inspect(Number(button.dataset.code));
    }
    // Flag behaviour in Watch CPU duels (MAGIKYLE, Discord 2026-11-28): pauses and attaches the replay so far.
    if (action === 'flag') {
      this.paused = true;
      clearTimeout(this.timer);
      this.render();
      return this.options.flag?.(this.engine?.replayRecord, {
        mode: 'cpu-watch',
        seat: 0,
        turn: this.state?.turn,
        phase: this.state?.phase,
        seed: this.seed
      });
    }
    if (action === 'log') {
      this.paused = true;
      clearTimeout(this.timer);
      this.render();
      this.dialog('CPU duel log', `<p>Seed ${this.seed}</p><pre class="cpu-log">${esc(this.history.join('\n'))}</pre>`);
    }
  }
  // Tournament mode (cpu-tournament.js, user Dec 10). The bracket is this viewer's own screen; each duel is a normal
  // watched duel (duel screen, animations, same controls) whose Matchup button is Bracket. A finished duel goes back to
  // the bracket by itself and the next duel starts a few seconds later unless a bracket button is used first.
  // tournamentAction: button handling for the tournament bracket and its slot picker.
  async tournamentAction(action, button) {
    const t = this.tournament;
    if (t) t.fresh = null;
    if (action === 'tournament') {
      this.savedPick ??= {
        characters: [...this.characters],
        tiers: [...this.tiers],
        ownDecks: [...(this.ownDecks || [null, null])],
        category: this.category
      };
      return this.showTournament();
    }
    if (action === 't-close') return this.closeTournament();
    if (action === 't-size') {
      this.tournament = newTournament(Number(button.dataset.size), this.tournamentSettings());
      return this.showTournament();
    }
    if (action === 't-new') {
      this.tournament = null;
      return this.showTournament();
    }
    if (!t) return;
    if (action === 't-slot' && !t.started) {
      t.picking = Number(button.dataset.slot);
      return this.showTournament();
    }
    if (action === 't-tab') {
      t.tab = button.dataset.tab;
      return this.showTournament();
    }
    if (action === 't-pick' && t.picking != null) {
      const id = Number(button.dataset.id),
        tier = Number(button.dataset.tier);
      if (this.content.cpuDecks[id]?.[tier]) {
        t.slots[t.picking] = { id, tier };
        t.reveal = nextEmptySlot(t, t.picking);
      }
      t.picking = null;
      return this.showTournament();
    }
    if (action === 't-empty' && t.picking != null) {
      t.slots[t.picking] = null;
      t.picking = null;
      return this.showTournament();
    }
    if (action === 't-cancel') {
      t.picking = null;
      return this.showTournament();
    }
    if (action === 't-random' && !t.started) {
      fillRandom(t, this.content, this.ids);
      return this.showTournament();
    }
    if (action === 't-start' && filled(t) && !t.started) {
      const rules = settingsOf(t);
      if (rules.shuffle) shuffleSlots(t);
      if (rules.speed) this.speed = rules.speed;
      t.started = true;
      return this.playMatch();
    }
    if (action === 't-next') return this.playMatch();
    if (action === 't-skip') return this.skipMatch();
    if (action === 't-stay') return this.showTournament();
    if (action === 't-celebrate' && champion(t)) {
      t.celebrate = 'again';
      return this.showTournament();
    }
    if (action === 't-view') {
      t.celebrate = false;
      return this.showTournament();
    }
  }
  // Draws the bracket screen (busy = status text, intro = the VS animation before a match).
  showTournament(busy = '', { advancing = false, intro = null } = {}) {
    // The redraw keeps the bracket's and the slot picker's scroll positions.
    const oldBracket = this.root.querySelector('.t-bracket'),
      bracketScroll = oldBracket ? [oldBracket.scrollLeft, oldBracket.scrollTop] : null,
      pickerScroll = this.root.querySelector('.t-picker-grid')?.scrollTop;
    clearTimeout(this.timer);
    clearTimeout(this.returnTimer);
    clearTimeout(this.advanceTimer);
    this.engine?.destroy();
    this.engine = null;
    this.generation++;
    this.state = null;
    this.paused = true;
    this.match = null;
    this.tournamentOpen = true;
    this.editor?.destroy();
    this.editor = null;
    this.root.innerHTML = tournamentMarkup(
      this.tournament,
      { ...this.content, watchIds: this.ids },
      { busy, advancing, intro, settings: this.tournamentSettings() }
    );
    const tree = this.root.querySelector('.t-tree'),
      t = this.tournament;
    this.lineObserver?.disconnect();
    this.lineObserver = null;
    if (tree) {
      drawBracketLines(tree, t);
      this.lineObserver = new ResizeObserver(() => {
        if (tree.isConnected) drawBracketLines(tree, t);
      });
      this.lineObserver.observe(tree);
    }
    const bracket = this.root.querySelector('.t-bracket');
    if (bracket && bracketScroll) {
      bracket.scrollLeft = bracketScroll[0];
      bracket.scrollTop = bracketScroll[1];
    }
    const picker = this.root.querySelector('.t-picker-grid');
    if (picker && pickerScroll) picker.scrollTop = pickerScroll;
    // After a duelist is picked, the bracket scrolls to the next empty slot if it is off screen (Araw, Discord Dec 11:
    // on a phone the right half of a 16 or 32 bracket was never seen, so Start stayed greyed out).
    if (t?.reveal != null) {
      const face = this.root.querySelector(`[data-cpu="t-slot"][data-slot="${t.reveal}"]`);
      t.reveal = null;
      face?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }
  // Tournament settings (user, Dec 12): the device's settings (localStorage) for the next tournament. Changes apply at
  // once to a bracket that has not started; a started one shows its own settings greyed out.
  tournamentSettings() {
    return (this.tSettings ??= loadSettings());
  }
  // The gear button: the settings window (read-only for a started bracket); every change is saved at once.
  openTournamentSettings() {
    const t = this.tournament,
      locked = !!t?.started;
    this.dialog('Tournament settings', settingsMarkup(locked ? settingsOf(t) : this.tournamentSettings(), locked));
    const box = document.querySelector('dialog[open] .t-settings');
    if (!box || locked) return;
    box.addEventListener('change', () => {
      const values = Object.fromEntries(
        [...box.querySelectorAll('[data-tset]')].map(field => [
          field.dataset.tset,
          field.type === 'checkbox' ? field.checked : field.value
        ])
      );
      const next = readSettingsForm(values),
        custom = box.querySelector('[data-tset="lpCustom"]');
      if (custom) {
        custom.hidden = values.lp !== 'custom';
        if (values.lp === 'custom') custom.value = next.lp;
      }
      this.tSettings = next;
      saveSettings(next);
      if (this.tournament && !this.tournament.started) this.tournament.settings = next;
      if (this.tournamentOpen && !this.match) this.showTournament();
    });
  }
  // Leaves the bracket and puts back the setup screen's picks from before it opened.
  closeTournament() {
    if (this.tournament) this.tournament.picking = null;
    const saved = this.savedPick;
    this.savedPick = null;
    if (saved) {
      this.characters = saved.characters;
      this.tiers = saved.tiers;
      this.ownDecks = saved.ownDecks;
      this.category = saved.category;
    }
    return this.setup();
  }
  // A result: the winner moves on with an animation, and the last one opens the champion screen.
  // side 2 is a draw; a best-of match goes on until one side has won enough duels (recordDuel). finish: the duel's
  // result (state.finished), for the turn-limit and coin-toss notes on the bracket; match: the bracket match {a, b}.
  tournamentResult(key, side, finish = null, match = null) {
    const t = this.tournament,
      outcome = recordDuel(t, key, side),
      name = slot => this.content.characters[slot?.id]?.name || 'CPU';
    t.note = outcome.coin
      ? `After ${DRAW_LIMIT} draws in one match, a coin toss sent ${name(match?.[outcome.winner ? 'b' : 'a'])} through.`
      : side === 2
        ? finish?.turnLimit
          ? 'Equal LP at the turn limit: a draw, so it is played again.'
          : 'That duel was a draw, so it is played again.'
        : finish?.turnLimit
          ? `${name(match?.[side ? 'b' : 'a'])} wins on LP at the turn limit.`
          : '';
    if (outcome.winner != null) {
      t.fresh = { key, side: outcome.winner };
      if (champion(t)) t.celebrate = true;
    }
    return outcome;
  }
  // Starts the next bracket match on the duel screen.
  async playMatch() {
    const t = this.tournament,
      match = t && nextMatch(t);
    if (!match) return this.showTournament();
    t.note = '';
    t.fresh = null;
    // The VS intro plays on the bracket first.
    this.showTournament('', { intro: match });
    const token = this.generation;
    await new Promise(resolve => setTimeout(resolve, VS_INTRO_MS));
    if (token !== this.generation || !this.tournamentOpen) return;
    this.tournamentOpen = false;
    this.match = { ...match };
    this.characters = [match.a.id, match.b.id];
    this.tiers = [match.a.tier, match.b.tier];
    this.ownDecks = [null, null];
    this.testDeck = null;
    await this.start();
  }
  // A bracket duel ended: records the winner (a draw is replayed with a new seed) and moves on after a pause.
  tournamentDuelOver() {
    const match = this.match,
      t = this.tournament,
      finish = this.state?.finished;
    if (!match || !t || !finish) return;
    if (!match.recorded) {
      match.recorded = true;
      this.tournamentResult(match.key, finish.player === 0 || finish.player === 1 ? finish.player : 2, finish, match);
    }
    const token = this.generation;
    Promise.resolve(this.presenting).then(() => {
      if (token !== this.generation) return;
      this.returnTimer = setTimeout(() => {
        if (token !== this.generation || !this.options?.presenter?.active(this)) return;
        this.leavePlayback();
        if (this.tournamentOpen && nextMatch(t) && !champion(t) && settingsOf(t).autoNext) this.advance();
      }, RESULT_PAUSE_MS);
    });
  }
  // After a watched duel the bracket shows for a moment, then the next duel starts.
  advance() {
    const t = this.tournament;
    this.showTournament('', { advancing: true });
    const token = this.generation;
    this.advanceTimer = setTimeout(() => {
      if (token === this.generation && this.tournamentOpen && t === this.tournament)
        this.playMatch().catch(error => {
          this.showTournament();
          this.dialog('Tournament', `<p>${esc(error.message)}</p>`);
        });
    }, NEXT_DUEL_DELAY_MS);
  }
  // Skip duel: the same CPU duel played out at once with no screen, with the tournament's rules; a draw is played again.
  // In a best-of match, Skip match plays the rest of the match.
  async skipMatch() {
    const t = this.tournament,
      match = t && nextMatch(t);
    if (!match) return;
    this.showTournament('Playing the duel…');
    const token = this.generation;
    const resources = await loadDuelResources();
    if (token !== this.generation) return;
    const rules = settingsOf(t);
    for (let duel = 0; duel < MAX_SKIPPED_DUELS && t.won[match.key] == null; duel++) {
      const engine = await new MobileDuel([...this.content.cards, ...(this.content.tokenCards || [])]).init(resources);
      try {
        if (token !== this.generation) return;
        const decks = [match.a, match.b].map(slot => this.content.cpuDecks[slot.id][slot.tier]),
          seed = freshSeed(),
          main = shuffleCPUMainDecks(decks, seed);
        const finish = await playOutDuel(
          engine,
          main,
          decks.map(deck => deck.extra),
          seed,
          rules,
          { passives: PASSIVES, alive: () => token === this.generation }
        );
        if (token !== this.generation) return;
        this.tournamentResult(
          match.key,
          finish?.player === 0 || finish?.player === 1 ? finish.player : 2,
          finish,
          match
        );
      } finally {
        engine.destroy();
      }
    }
    if (token === this.generation) this.showTournament();
  }
  // Leaves the whole screen (Exit).
  exitToMenu() {
    this.options?.presenter?.leave();
    this.destroy();
    return this.onExit();
  }
  // The Back button / Android back: closes the innermost thing open (editor, slot picker, bracket, duel), else exits.
  back() {
    if (this.editor) return this.editor.back();
    if (this.tournamentOpen) {
      clearTimeout(this.advanceTimer);
      if (this.tournament && this.tournament.picking != null) {
        this.tournament.picking = null;
        return this.showTournament();
      }
      return this.closeTournament();
    }
    if (this.options?.presenter?.active(this)) return this.leavePlayback();
    return this.exitToMenu();
  }
  // Removes the listener and stops every timer, duel and editor.
  destroy() {
    this.lineObserver?.disconnect();
    clearTimeout(this.returnTimer);
    clearTimeout(this.advanceTimer);
    this.testPicker?.close();
    this.testPicker?.remove();
    this.editor?.destroy();
    this.editor = null;
    this.generation++;
    clearTimeout(this.timer);
    this.engine?.destroy();
    this.engine = null;
    this.root.removeEventListener('click', this.listener, true);
  }
}
