import { lpText } from "../engine/lp-cap.js";
import { statText } from "../engine/stat-cap.js";
import { displayCardText } from "../cards/card-inspection.js";
import {
  CPUDeckEditor,
  loadSavedCPUDecks,
  deleteSavedCPUDeck,
  savedDeckVisible,
} from "../deck/cpu-deck-editor.js";
import { cpuMatchDecks, shuffleCPUMainDecks } from "../ai/cpu-deck-model.js";
import { genreIcons, typeIcon } from "../cards/card-search.js";
import { loadDuelResources } from "../engine/engine.js";
import { MobileDuel, L } from "../engine/duel.js";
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
  resultNote,
  playerSide,
  isTag,
  entryName,
  cleanSettings,
} from "./cpu-tournament.js";
import { TagDuel } from "../engine/tag-duel.js";
import { freeTagTeams } from "../modes/free-tag-duel.js";
export { shuffleCPUDeck } from "../ai/cpu-deck-model.js";
const PASSIVES =
  "-- SHADOW_RUN_RNG 2\nif Duel.EnableRogueAntiStreak then Duel.EnableRogueAntiStreak() end";
const freshSeed = (previous) => {
  const value = globalThis.crypto?.getRandomValues
    ? crypto.getRandomValues(new Uint32Array(1))[0]
    : Date.now() >>> 0;
  return value === previous >>> 0 ? (value + 1) >>> 0 : value;
};
// A watched Tag tournament duel: the Tag engine with no human seat (tag-duel.js makes team 0 human, which only matters
// for the hidden Time Wizard growth of a human's own duels).
export class WatchTagDuel extends TagDuel {
  start(...args) {
    this.humanSeats = [];
    return super.start(...args);
  }
}
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export class CPUViewer {
  constructor({ root, content, inspect, dialog, onExit, ...options }) {
    Object.assign(this, { root, content, inspect, dialog, onExit, options });
    this.content = {
      ...content,
      characters: { ...content.characters, ...content.cpuWatchOpponents },
      cpuDecks: content.cpuWatchDecks || content.cpuDecks,
    };
    this.ids = Object.keys(this.content.cpuDecks || {})
      .map(Number)
      .filter(
        (id) =>
          this.content.cpuDecks[id]?.length && this.content.characters[id],
      );
    this.characters = this.ids.slice(0, 2);
    this.tiers = [0, 0];
    this.testDeck = null;
    this.seed = Date.now() % 2147483647;
    this.speed = 700;
    this.paused = true;
    this.reveal = true;
    this.history = [];
    this.generation = 0;
    this.listener = (e) => {
      const b = e.target.closest("[data-cpu]");
      if (!b) return;
      e.stopImmediatePropagation();
      this.action(b.dataset.cpu, b).catch((error) => {
        this.paused = true;
        this.error = error.message;
        if (this.state) this.render();
        else {
          this.setup();
          this.dialog("CPU duel", `<p>${esc(error.message)}</p>`);
        }
      });
    };
    root.addEventListener("click", this.listener, true);
    this.setup();
  }
  setup() {
    this.lineObserver?.disconnect();
    this.lineObserver = null;
    this.tournamentOpen = false;
    this.match = null;
    this.tagIds = null;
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
      this.tiers[side] = Math.min(
        this.tiers[side],
        this.content.cpuDecks[this.characters[side]].length - 1,
      );
    this.ownDecks ??= [null, null];
    const side = this.editSide,
      id = this.characters[side],
      ch = this.content.characters[id],
      own = this.ownDecks[side],
      deck = own?.deck || this.content.cpuDecks[id][this.tiers[side]];
    this.category ??= ch.ultimate_collector ? "uc" : "regular";
    const ownList = this.category === "mine" ? this.ownDeckList() : null,
      regularCount = this.ids.filter(
        (i) => !this.content.characters[i].ultimate_collector,
      ).length;
    const visibleIds = this.ids.filter(
      (i) =>
        !!this.content.characters[i].ultimate_collector ===
        (this.category === "uc"),
    );
    this.root.innerHTML = `<section class="page character-select-page cpu-setup"><header><button data-cpu="editor">Deck editor</button>${this.options?.presenter ? '<button data-cpu="tournament">Tournament</button>' : ""}${this.headerExtra()}<button class="cpu-exit" data-cpu="exit" aria-label="Exit" title="Exit">×</button></header><div class="cpu-picker-title"><h2>${this.text.title}</h2><p>${this.text.subtitle}</p><nav class="cpu-category-tabs" aria-label="Opponent category">${[
      ["regular", "Characters"],
      ["uc", "Ultimate Collector"],
      ["mine", "My decks"],
    ]
      .map(
        ([key, label]) =>
          `<button data-cpu="category" data-category="${key}" aria-pressed="${this.category === key}" class="${this.category === key ? "active" : ""}">${label}</button>`,
      )
      .join(
        "",
      )}</nav></div><div class="char-layout"><div class="roster cpu-roster-${this.category}${ownList ? " cpu-own-roster" : ""}" style="--roster-rows:${ownList ? Math.max(4, Math.ceil(ownList.length / 6)) : Math.max(1, Math.ceil(visibleIds.length / 6))}">${ownList ? this.ownDeckTiles(ownList) : visibleIds.map((i) => `<button class="portrait ${i === id ? "selected" : ""}" data-cpu="character" data-id="${i}" aria-label="Choose ${esc(this.content.characters[i].name)}" title="${esc(this.content.characters[i].name)}" aria-pressed="${i === id}"><img loading="lazy" decoding="async" src="assets/${this.content.characters[i].sprite}" alt=""><span>${esc(this.content.characters[i].name)}</span>${this.seatBadge(i)}</button>`).join("")}</div><div class="duelist-selection"><div class="cpu-side-tabs${this.seats().length > 2 ? " cpu-side-tabs-four" : ""}">${this.seats()
      .map(
        (p) =>
          `<button data-cpu="side" data-side="${p}" class="${side === p ? "active" : ""}" aria-pressed="${side === p}"><small>${this.seatLabel(p)}</small><strong>${esc(this.ownDecks[p]?.title || this.content.characters[this.characters[p]].name)}</strong></button>`,
      )
      .join(
        "",
      )}</div><aside class="char-details"><div class="duelist-hero" style="background-image:url('assets/${ch.background || "character-backgrounds/" + id + ".jpg"}')"><img src="assets/${ch.sprite}" alt="${esc(ch.name)}"><h2>${esc(ch.name)}</h2></div><div class="cpu-deck-select">${own ? `<h3>${this.text.ownDeck || "Your deck"}</h3><p class="cpu-own-title"><strong>${esc(own.title)}</strong></p><p class="cpu-own-pilot"><small>Played by</small> ${esc(ch.name)}</p>` : ""}${own ? "" : `<h3>Choose Deck</h3><div class="cpu-tier-tabs">${this.content.cpuDecks[id].map((record, t) => `<button data-cpu="tier" data-tier="${t}" class="${this.tiers[side] === t ? "active" : ""}" aria-pressed="${this.tiers[side] === t}">${esc(record.label || ["Tier 1", "Tier 2", "Tier 3", "Endless"][t] || "Deck")}</button>`).join("")}</div>`}<p>${deck.main.length} main deck cards${deck.extra.length ? " · " + deck.extra.length + " Extra Deck" : ""}</p><button data-cpu="deck">Inspect deck</button>${own ? ' <button data-cpu="clear-own">Use campaign deck</button>' : ""}</div>${this.seatExtra(side)}</aside><p class="cpu-fair-match">${this.text.footer}</p><button class="primary cpu-start" data-cpu="start">${this.text.start}</button></div></div></section>`;
  }
  // Hooks for the Sandbox setup (sandbox-setup.js), which reuses this screen for a player-versus-CPU duel.
  get text() {
    return {
      title: "Watch CPU duel",
      subtitle: "Choose two opponents and their current campaign decks",
      footer: "8,000 LP each · No relics or curses",
      start: "Watch duel",
      testLabel: false,
    };
  }
  seatLabel(p) {
    return "CPU " + (p + 1);
  }
  seatExtra() {
    return "";
  }
  // Seats shown, in tab order (Free Duels' Tag Duel adds a partner and a second opponent), extra header buttons, and the
  // seat badge on a roster portrait.
  seats() {
    return [0, 1];
  }
  headerExtra() {
    return "";
  }
  seatBadge(id) {
    const p = this.seats().find((p) => this.characters[p] === id);
    return p == null ? "" : `<b class="cpu-seat">${this.seatLabel(p)}</b>`;
  }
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
    for (const [key, v] of Object.entries(saved)) {
      // A modded run's saved deck is listed only with its mods on (cpu-deck-editor.js savedDeckVisible).
      if (!savedDeckVisible(v)) continue;
      if (key.startsWith("custom:")) {
        custom.push({
          key,
          title: v.title,
          label: "Custom deck",
          deck: v.deck,
          character: null,
        });
        continue;
      }
      const cut = key.indexOf(":"),
        character = Number(key.slice(0, cut)),
        tier = this.content.cpuDecks[character]?.findIndex(
          (r) => r.label === key.slice(cut + 1),
        );
      if (this.ids.includes(character) && tier >= 0)
        edited.push({
          key,
          title: this.content.characters[character].name,
          label: key.slice(cut + 1),
          deck: v.deck,
          character,
          tier,
        });
    }
    return [...custom.sort((a, b) => a.key.localeCompare(b.key)), ...edited];
  }
  ownDeckTiles(list) {
    const add =
      '<button class="cpu-new-deck" data-cpu="new-deck"><b aria-hidden="true">+</b><span>New Deck</span></button>';
    if (!list.length)
      return (
        add +
        '<p class="cpu-own-empty">No saved decks yet. Build one in the Deck editor.</p>'
      );
    return add + this.ownDeckTileList(list);
  }
  ownDeckTileList(list) {
    const monster = (deck) =>
      deck.main.find(
        (i) => this.content.cards.find((c) => c.id === i)?.data?.type & 1,
      ) ?? deck.main[0];
    return list
      .map((o) => {
        const picture = o.character
            ? this.content.characters[o.character].sprite
            : monster(o.deck) != null
              ? `cards/${monster(o.deck)}.jpg`
              : "",
          seat =
            this.seats().find((p) => this.ownDecks[p]?.key === o.key) ?? -1;
        // Discord Dec 1: a × on every saved deck deletes it (after a confirm). An empty deck is greyed instead of disabled,
        // so its × still takes taps; choosing it still does nothing.
        const remove = `<b class="cpu-own-delete" role="button" tabindex="0" data-cpu="delete-own" data-key="${esc(o.key)}" aria-label="Delete ${esc(o.title)}" title="Delete">×</b>`;
        return `<button class="portrait cpu-own-deck ${o.character ? "" : "cpu-own-custom"} ${seat === this.editSide ? "selected" : ""}${o.deck.main.length ? "" : " cpu-own-unplayable"}" data-cpu="own" data-key="${esc(o.key)}" aria-label="Choose ${esc(o.title)}" ${o.deck.main.length ? "" : 'aria-disabled="true"'}>${picture ? `<img loading="lazy" decoding="async" src="assets/${esc(picture)}" alt="">` : ""}<span>${esc(o.title)}</span><small>${esc(o.label)}</small>${seat >= 0 ? `<b class="cpu-seat">${this.seatLabel(seat)}</b>` : ""}${remove}</button>`;
      })
      .join("");
  }
  // Asks first; deleting also clears any seat that was using that deck.
  deleteOwnDeck(key) {
    const o = this.ownDeckList().find((x) => x.key === key);
    if (!o) return;
    const d = document.createElement("dialog");
    d.className = "cpu-own-delete-confirm";
    d.innerHTML = `<p>${esc(`Delete "${o.title}"? This can't be undone.`)}</p><div class="cpu-own-delete-buttons"><button type="button" data-no>Cancel</button><button type="button" class="primary" data-yes>Delete</button></div>`;
    d.querySelector("[data-no]").onclick = () => d.close();
    d.querySelector("[data-yes]").onclick = () => {
      d.close();
      try {
        deleteSavedCPUDeck(key);
      } catch {
        this.dialog("My decks", "<p>Storage is full or unavailable.</p>");
        return;
      }
      for (let p = 0; p < 2; p++)
        if (this.ownDecks?.[p]?.key === key) this.ownDecks[p] = null;
      this.remember?.();
      this.setup();
    };
    d.onclose = () => d.remove();
    document.body.append(d);
    d.showModal();
  }
  chooseTestOpponent(deck, title, label = "") {
    const side = this.editSide,
      opponentSide = 1 - side,
      ownCharacter = this.characters[side];
    const options = this.ids
      .filter((id) => id !== ownCharacter)
      .flatMap((id) =>
        this.content.cpuDecks[id].map((record, tier) => ({
          id,
          tier,
          record,
          character: this.content.characters[id],
        })),
      );
    if (!options.length) throw Error("No opposing CPU decks are available.");
    const d = document.createElement("dialog");
    d.className = "cpu-test-picker";
    d.innerHTML = `<header><h2>Choose an opposing deck</h2><button type="button" data-test-close>Cancel</button></header><p>Testing your edited deck: <strong>${esc(title)}</strong>${label ? ` · ${esc(label)}` : ""}</p><div class="cpu-test-deck-list">${options.map(({ id, tier, record, character }) => `<button type="button" class="cpu-test-deck" data-test-character="${id}" data-test-tier="${tier}"><span><strong>${esc(character.name)}</strong><small>${esc(record.label || "Deck " + (tier + 1))}</small></span><small>${record.main.length} main${record.extra?.length ? " · " + record.extra.length + " extra" : ""}</small></button>`).join("")}</div>`;
    d.addEventListener("click", (e) => {
      if (e.target.closest("[data-test-close]")) {
        d.close();
        return;
      }
      const button = e.target.closest("[data-test-character]");
      if (!button) return;
      const id = Number(button.dataset.testCharacter),
        tier = Number(button.dataset.testTier);
      if (!this.content.cpuDecks[id]?.[tier] || id === ownCharacter) return;
      this.characters[opponentSide] = id;
      this.tiers[opponentSide] = tier;
      this.testDeck = { deck: structuredClone(deck), title, label, side };
      d.close();
      this.editor?.destroy();
      this.editor = null;
      this.start().catch((error) => {
        this.setup();
        this.dialog("CPU duel", `<p>${esc(error.message)}</p>`);
      });
    });
    d.onclose = () => {
      d.remove();
      if (this.testPicker === d) this.testPicker = null;
    };
    document.body.append(d);
    this.testPicker = d;
    d.showModal();
  }
  async start(repeat = false, { replay = [], paused = false } = {}) {
    if (!repeat) {
      if (this.characters[0] === this.characters[1] && !this.match)
        throw Error("Choose two different opponents.");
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
    this.error = "";
    this.preview = null;
    if (!this.options?.presenter?.active(this))
      this.root.innerHTML =
        '<section class="loading"><img class="loading-wizard" src="assets/time-wizard.png" alt="Time Wizard"><h2>Preparing CPU duel…</h2><progress></progress></section>';
    const resources = await loadDuelResources();
    if (generation !== this.generation) return;
    const created = await new MobileDuel([
      ...this.content.cards,
      ...(this.content.tokenCards || []),
    ]).init(resources);
    if (generation !== this.generation) {
      created.destroy();
      return;
    }
    this.engine = created;
    const decks = this.testDeck
      ? cpuMatchDecks(
          this.characters,
          this.tiers,
          this.content.cpuDecks,
          this.testDeck,
        )
      : this.characters.map(
          (id, p) =>
            this.ownDecks?.[p]?.deck ||
            this.content.cpuDecks[id][this.tiers[p]],
        );
    // Spectator matches deliberately receive no campaign passive script or modifiers.
    // A tournament duel uses the tournament's starting LP and opening hand (tournament settings, user Dec 12).
    const rules = this.match ? settingsOf(this.tournament) : null,
      lp = rules?.lp ?? 8000,
      hand = rules?.hand ?? 5;
    // A Tag tournament's match (Dec 14): both teams' four decks on the Tag engine, seats [a, b, a's partner, b's partner].
    if (this.match && this.tagIds) {
      const four = this.matchDecks(this.match),
        main = shuffleCPUMainDecks(four, this.seed);
      this.engine.destroy();
      this.engine = await new WatchTagDuel([
        ...this.content.cards,
        ...(this.content.tokenCards || []),
      ]).init(resources);
      if (generation !== this.generation) {
        this.engine.destroy();
        this.engine = null;
        return;
      }
      this.state = this.engine.startTag({
        teams: freeTagTeams(four, main),
        lp,
        enemyLP: lp,
        draw: hand,
        enemyDraw: hand,
        seed: this.seed,
        passives: PASSIVES,
        names: this.tagNames(),
        mode: "tag",
      });
    } else {
      const main = shuffleCPUMainDecks(decks, this.seed);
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
        hand,
      );
    }
    this.capture();
    for (let i = 0; i < replay.length; i++) {
      this.applyDecision(replay[i]);
      if (i % 25 === 24) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (generation !== this.generation) return;
      }
    }
    if (replay.length) this.dropCues();
    this.paused = paused || !!this.state.finished;
    this.render();
    this.schedule();
  }
  // The duelist acting for side p: in a Tag duel, that team's active duelist.
  actorId(p) {
    const act = this.engine?.activeSeats;
    return this.tagIds && act
      ? this.tagIds[p]?.[act[p] ? 1 : 0]
      : this.characters[p];
  }
  tagNames() {
    return this.tagIds?.map((team) =>
      team.map((id) => this.content.characters[id]?.name || "CPU"),
    );
  }
  // A match's decks: [a, b], and in a Tag tournament [a, b, a's partner, b's partner] (free-tag-duel.js seat order).
  matchDecks(n) {
    const deck = (x) => x.deck || this.content.cpuDecks[x.id][x.tier],
      list = [n.a, n.b];
    if (isTag(this.tournament) && n.a.mate && n.b.mate)
      list.push(n.a.mate, n.b.mate);
    return list.map(deck);
  }
  capture() {
    const raw = this.engine.visuals.splice(0);
    if (this.options?.presenter) {
      (this.cues ??= []).push(...raw);
      if (this.cues.length > 400) this.cues.splice(0, this.cues.length - 400);
    }
    const events = raw.filter((x) => x.kind !== "move" && x.kind !== "draw");
    for (const e of events) {
      const actor =
        this.content.characters[
          this.actorId(e.player ?? e.card?.controller ?? this.state.player)
        ]?.name || "CPU";
      this.history.push(
        e.kind === "lp"
          ? `${actor}: ${e.amount > 0 ? "+" + e.amount : e.amount < 0 ? "-" + statText(-e.amount) : e.amount} LP`
          : e.kind === "turn"
            ? `${actor}'s turn`
            : e.text || e.kind,
      );
    }
    if (this.history.length > 1500)
      this.history.splice(0, this.history.length - 1500);
  }
  // Watching on the duel screen (presenter, user Dec 10): the next step waits until this one's animations have played, then
  // the speed's pause. Without a presenter the board below is drawn as before.
  canContinue() {
    return !this.paused && !this.state?.finished && !!this.engine;
  }
  schedule() {
    clearTimeout(this.timer);
    const token = (this.scheduled = (this.scheduled || 0) + 1);
    if (!this.canContinue()) return;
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
        this.options?.presenter
          ? this.options?.presenter.delay(this.speed)
          : this.speed,
      );
    };
    if (this.options?.presenter) Promise.resolve(this.presenting).then(go, go);
    else go();
  }
  // Fast-forwarded steps (a restart, Step back) are not animated again.
  dropCues() {
    this.cues = [];
  }
  leavePlayback() {
    this.paused = true;
    clearTimeout(this.timer);
    this.scheduled = (this.scheduled || 0) + 1;
    this.options?.presenter?.leave();
    return this.playbackExit();
  }
  // The watch bar's skip button label for a tournament duel.
  skipLabel() {
    return settingsOf(this.tournament).bestOf > 1 ? "Skip match" : "Skip duel";
  }
  playbackExit() {
    return this.match || this.tournament?.started
      ? this.showTournament()
      : this.setup();
  }
  async stepBack() {
    if (!this.decisions?.length) return;
    this.paused = true;
    clearTimeout(this.timer);
    const replay = this.decisions.slice(0, -1);
    await this.start(true, { replay, paused: true });
  }
  applyDecision(saved) {
    const prompt = this.engine.pending;
    const actor =
      this.content.characters[this.actorId(prompt.player)]?.name || "CPU";
    // Re-run policy bookkeeping, but replay the exact recorded core response.
    const generated = this.engine.auto(prompt),
      response = structuredClone(saved ?? generated);
    this.decisions.push(structuredClone(response));
    this.history.push(
      `${actor} · prompt ${prompt.type}: ${JSON.stringify(response, (_, v) => (typeof v === "bigint" ? String(v) : v))}`,
    );
    this.state = this.engine.respond(response);
    this.capture();
  }
  // A tournament's turn limit ends the watched duel once it would go past that turn (turnLimitResult).
  step() {
    if (!this.engine || this.state.finished) return;
    this.applyDecision();
    const limit =
      this.match &&
      turnLimitResult(this.state, settingsOf(this.tournament).turnLimit);
    if (limit) this.state = { ...this.state, finished: limit };
    if (this.state.finished) this.paused = true;
    this.render();
    if (this.state.finished && this.match) this.tournamentDuelOver();
    this.schedule();
  }
  previewMarkup() {
    const c = this.content.cards.find((c) => c.id === this.preview);
    return c
      ? `<img src="assets/cards/${c.id}.jpg" alt="${esc(c.name)}"><h3>${esc(c.name)}</h3><div class="badges">${typeIcon(c)}${esc(c.type || "")} · ${esc(c.race || "")}${c.attribute ? " · " + esc(c.attribute) : ""}</div>${c.data.type & 1 ? `<div class="stats"><img class="genre-icon" src="assets/icons/level-star.png" alt="Level"> ${c.level}<br>ATK ${c.atk < 0 ? "?" : statText(c.atk)} / DEF ${c.defense < 0 ? "?" : statText(c.defense)}</div>` : ""}${genreIcons(c)}<div class="card-text">${esc(displayCardText(c.desc))}</div>`
      : "<p>Tap any card to inspect it. Both hands and set cards are revealed to you.</p>";
  }
  zone(c, p, loc, seq, col, row, label = "") {
    const visible = c && (this.reveal || !!(c.position & 5)),
      monster = loc === L.MZONE;
    return `<button class="zone ${p ? "enemy" : ""} ${!c ? "empty" : ""} ${monster && c && c.position & 12 ? "defense" : ""}" style="grid-column:${col};grid-row:${row}" ${c && visible ? `data-cpu="inspect" data-code="${c.code}" aria-label="Inspect ${esc(this.engine.name(c.code))}"` : "disabled"}>${c ? `<img src="${visible ? "assets/cards/" + c.code + ".jpg" : "assets/card-back.jpg"}" alt="${visible ? esc(this.engine.name(c.code)) : "Set card"}">` : label}${c && visible && !(c.position & 5) ? '<span class="cpu-set-badge">SET</span>' : ""}${visible && monster ? `<span class="power">${statText(c.attack)} / ${statText(c.defense)}</span>` : ""}</button>`;
  }
  pile(p, kind, col, row) {
    const items = this.state.players[p][kind],
      count = Array.isArray(items) ? items.filter(Boolean).length : items,
      top = Array.isArray(items) ? items.filter(Boolean).at(-1) : null;
    const visible = top && (this.reveal || top.position & 5),
      label = {
        deck: "Deck",
        extra: "Extra",
        grave: "Graveyard",
        banished: "Banished",
      }[kind];
    return `<button class="zone pile" style="grid-column:${col};grid-row:${row}" data-cpu="pile" data-player="${p}" data-kind="${kind}" aria-label="CPU ${p + 1} ${label}">${count ? `<img src="${visible ? "assets/cards/" + top.code + ".jpg" : "assets/card-back.jpg"}" alt="">` : ""}<span class="count">${count || 0}</span><span class="zone-name">${label}</span></button>`;
  }
  render() {
    if (!this.state) return;
    if (this.options?.presenter) {
      this.presenting = this.options?.presenter.show(
        this,
        this.cues?.splice(0) || [],
      );
      return;
    }
    const s = this.state,
      chars = this.characters.map((i) => this.content.characters[i]),
      rows = [];
    this.preview ??= s.players[0].hand.find(Boolean)?.code;
    rows.push(
      this.pile(1, "deck", 2, 1),
      this.pile(1, "extra", 8, 1),
      this.pile(1, "grave", 2, 2),
      this.pile(1, "banished", 1, 2),
      this.zone(s.players[1].spells[5], 1, L.SZONE, 5, 8, 2, "Field"),
    );
    for (let i = 0; i < 5; i++) {
      rows.push(
        this.zone(s.players[1].spells[i], 1, L.SZONE, i, 7 - i, 1),
        this.zone(s.players[1].monsters[i], 1, L.MZONE, i, 7 - i, 2),
        this.zone(s.players[0].monsters[i], 0, L.MZONE, i, i + 3, 4),
        this.zone(s.players[0].spells[i], 0, L.SZONE, i, i + 3, 5),
      );
    }
    rows.push(
      this.zone(s.players[0].spells[5], 0, L.SZONE, 5, 2, 4, "Field"),
      this.pile(0, "extra", 2, 5),
      this.pile(0, "grave", 8, 4),
      this.pile(0, "banished", 9, 4),
      this.pile(0, "deck", 8, 5),
    );
    rows.push(
      `<div class="phases">${[
        [1, "DP"],
        [2, "SP"],
        [4, "MP1"],
        [8, "BP"],
        [256, "MP2"],
        [512, "EP"],
      ]
        .map(
          ([n, t]) =>
            `<button disabled class="${(n === 8 ? s.phase >= 8 && s.phase < 256 : s.phase === n) ? "active" : ""}">${t}</button>`,
        )
        .join("")}</div>`,
    );
    const hand = (p) =>
      s.players[p].hand
        .filter(Boolean)
        .map(
          (c) =>
            `<button ${this.reveal ? `data-cpu="inspect" data-code="${c.code}" aria-label="Inspect ${esc(this.engine.name(c.code))}"` : "disabled"}><img src="${this.reveal ? "assets/cards/" + c.code + ".jpg" : "assets/card-back.jpg"}" alt="${this.reveal ? esc(this.engine.name(c.code)) : "Hidden card"}"></button>`,
        )
        .join("");
    const status = s.finished
      ? `${s.finished.player < 2 ? chars[s.finished.player].name + " wins" : "Tie"}`
      : `${chars[s.player].name}'s turn${this.paused ? " · Paused" : ""}`;
    this.root.innerHTML = `<div class="duel cpu-watch"><aside class="inspection"><div class="cpu-inspect-card">${this.previewMarkup()}</div><div class="cpu-playback"><div><button data-cpu="pause" ${s.finished ? "disabled" : ""}>${this.paused ? "Play" : "Pause"}</button><select id="cpu-speed" aria-label="Playback speed">${[
      [1400, "0.5×"],
      [700, "1×"],
      [400, "2×"],
      [250, "3×"],
      [60, "10×"],
    ]
      .map(
        ([v, l]) =>
          `<option value="${v}" ${v === this.speed ? "selected" : ""}>${l}</option>`,
      )
      .join(
        "",
      )}</select></div><div><button data-cpu="back" ${this.decisions?.length ? "" : "disabled"}>Step back</button><button data-cpu="step" ${s.finished ? "disabled" : ""}>Step</button></div><button data-cpu="reveal">${this.reveal ? "Hide" : "Reveal"} hands / sets</button><small>Inspecting pauses playback</small></div></aside><section class="duel-main"><div class="duel-particles" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 37 + 7) % 100}%;--y:${(i * 19 + 3) % 100}%;--delay:-${(i * 1.7).toFixed(2)}s;--duration:${10 + (i % 6)}s;--mote-steps:${2 * (10 + (i % 6))}"></i>`).join("")}</div><div class="lpbar"><div class="life"><strong>${lpText(s.lp[0])}</strong><span>${esc(chars[0].name)}</span></div><div class="turn">TURN<b>${s.turn}</b></div><div class="life enemy"><span>${esc(chars[1].name)}</span><strong>${lpText(s.lp[1])}</strong></div></div><div class="field-wrap cpu-field"><div class="enemy-hand cpu-hand">${hand(1)}</div><img class="field-character" src="assets/${chars[1].sprite}" alt="CPU 2"><img class="field-character own" src="assets/${chars[0].sprite}" alt="CPU 1"><div class="mat">${rows.join("")}</div><div class="cpu-status" role="status">${esc(this.error || status)}</div></div><div class="hand cpu-hand">${hand(0)}</div><div class="duel-tools duel-tools-left"><button data-cpu="log">Log</button>${this.options.flag ? '<button data-cpu="flag">Flag behaviour</button>' : ""}<button data-cpu="restart">Replay seed</button></div><div class="duel-tools duel-tools-right"><button data-cpu="setup">Matchup</button><button data-cpu="exit">Exit</button></div></section></div>`;
    const field = [s.players[0].spells[5], s.players[1].spells[5]].find(
      (c) => c && c.position & 5,
    );
    if (field)
      this.root.querySelector(".duel").style.backgroundImage =
        `linear-gradient(#04171988,#031017aa),url('assets/fields/${field.code}.jpg')`;
    const speed = this.root.querySelector("#cpu-speed");
    speed.onpointerdown = () => clearTimeout(this.timer);
    speed.onblur = () => this.schedule();
    speed.onchange = (e) => {
      this.speed = Number(e.target.value);
      this.schedule();
    };
  }
  async action(action, button) {
    // "+ New Deck" in My decks (user, 2026-11-25) opens the editor straight on naming a new custom deck; Cancel comes back here.
    if (action === "editor" || action === "new-deck") {
      this.editor = new CPUDeckEditor({
        root: this.root,
        content: this.content,
        inspect: this.inspect,
        onBack: () => this.setup(),
        onExit: () => this.exitToMenu(),
        onTestDeck: (deck, title, label) => this.editedDeck(deck, title, label),
        testLabel: this.text.testLabel,
      });
      if (action === "new-deck") this.editor.newDeck(() => this.setup());
      return;
    }
    if (action === "exit") return this.exitToMenu();
    if (action === "category") {
      if (!["regular", "uc", "mine"].includes(button.dataset.category)) return;
      this.category = button.dataset.category;
      return this.setup();
    }
    if (action === "side") {
      this.editSide = Number(button.dataset.side);
      this.category = this.ownDecks?.[this.editSide]
        ? "mine"
        : this.content.characters[this.characters[this.editSide]]
              .ultimate_collector
          ? "uc"
          : "regular";
      return this.setup();
    }
    if (action === "own") {
      const o = this.ownDeckList().find((x) => x.key === button.dataset.key);
      if (!o?.deck.main.length) return;
      const side = this.editSide,
        other = 1 - side;
      this.ownDecks[side] = { ...o, deck: structuredClone(o.deck) };
      if (o.character != null) {
        if (this.characters[other] === o.character)
          this.characters[other] = this.characters[side];
        this.characters[side] = o.character;
        this.tiers[side] = o.tier;
      }
      // Next, pick the opponent for the other seat.
      this.editSide = other;
      this.category = this.ownDecks[other]
        ? "mine"
        : this.content.characters[this.characters[other]].ultimate_collector
          ? "uc"
          : "regular";
      return this.setup();
    }
    if (action === "clear-own") {
      this.ownDecks[this.editSide] = null;
      return this.setup();
    }
    if (action === "delete-own") return this.deleteOwnDeck(button.dataset.key);
    if (action === "character") {
      const id = Number(button.dataset.id),
        other = 1 - this.editSide;
      this.ownDecks[this.editSide] = null;
      if (this.characters[other] === id)
        this.characters[other] = this.characters[this.editSide];
      this.characters[this.editSide] = id;
      return this.setup();
    }
    if (action === "tier") {
      this.ownDecks[this.editSide] = null;
      this.tiers[this.editSide] = Number(button.dataset.tier);
      return this.setup();
    }
    if (action === "deck") {
      const p = this.editSide,
        own = this.ownDecks?.[p],
        deck =
          own?.deck || this.content.cpuDecks[this.characters[p]][this.tiers[p]];
      return this.dialog(
        "CPU " +
          (p + 1) +
          " · " +
          (own ? own.title : deck.label || "Deck " + (this.tiers[p] + 1)),
        `<div class="cardgrid">${[...deck.main, ...deck.extra].map((id) => `<button class="cardbtn" data-inspect="${id}"><img src="assets/cards/${id}.jpg" alt=""><span>${esc(this.content.cards.find((c) => c.id === id)?.name || id)}</span></button>`).join("")}</div>`,
      );
    }
    if (action === "pile") {
      this.paused = true;
      clearTimeout(this.timer);
      const p = Number(button.dataset.player),
        kind = button.dataset.kind,
        cards = this.engine
          .query(
            p,
            {
              deck: L.DECK,
              extra: L.EXTRA,
              grave: L.GRAVE,
              banished: L.REMOVED,
            }[kind],
          )
          .filter(Boolean);
      this.render();
      return this.dialog(
        "CPU " + (p + 1) + " · " + kind,
        `<div class="cardgrid">${cards.map((c) => `<button class="cardbtn" data-inspect="${c.code}"><img src="assets/cards/${c.code}.jpg" alt="${esc(this.engine.name(c.code))}"></button>`).join("")}</div>`,
      );
    }
    // Any playback button on a finished tournament duel keeps it on screen (Bracket goes back).
    if (this.match && this.state?.finished) clearTimeout(this.returnTimer);
    // The settings window leaves a coming duel's countdown running.
    if (action === "t-settings") return this.openTournamentSettings();
    if (action?.startsWith("t-") || action === "tournament") {
      clearTimeout(this.advanceTimer);
      return this.tournamentAction(action, button);
    }
    if (action === "start") return this.start();
    if (action === "setup")
      return this.options?.presenter?.active(this)
        ? this.leavePlayback()
        : this.setup();
    if (action === "restart") return this.start(true);
    if (action === "pause") {
      this.paused = !this.paused;
      this.render();
      this.schedule();
    }
    if (action === "leave") return this.leavePlayback();
    if (action === "back") return this.stepBack();
    if (action === "step") {
      clearTimeout(this.timer);
      this.paused = true;
      this.step();
    }
    if (action === "reveal") {
      this.reveal = !this.reveal;
      this.render();
    }
    if (action === "inspect") {
      this.preview = Number(button.dataset.code);
      this.paused = true;
      clearTimeout(this.timer);
      this.render();
      this.inspect(Number(button.dataset.code));
    }
    // Flag behaviour in Watch CPU duels (MAGIKYLE, Discord 2026-11-28): pauses and attaches the replay so far.
    if (action === "flag") {
      this.paused = true;
      clearTimeout(this.timer);
      this.render();
      return this.options.flag?.(this.engine?.replayRecord, {
        mode: "cpu-watch",
        seat: 0,
        turn: this.state?.turn,
        phase: this.state?.phase,
        seed: this.seed,
      });
    }
    if (action === "log") {
      this.paused = true;
      clearTimeout(this.timer);
      this.render();
      this.dialog(
        "CPU duel log",
        `<p>Seed ${this.seed}</p><pre class="cpu-log">${esc(this.history.join("\n"))}</pre>`,
      );
    }
  }
  // Tournament mode (cpu-tournament.js, user Dec 10). The bracket is this viewer's own screen; each duel is a normal
  // watched duel (duel screen, animations, same controls) whose Matchup button is Bracket. A finished duel goes back to
  // the bracket by itself and the next duel starts a few seconds later unless a bracket button is used first.
  async tournamentAction(action, button) {
    const t = this.tournament;
    if (t) t.fresh = null;
    if (action === "tournament") {
      this.savedPick ??= {
        characters: [...this.characters],
        tiers: [...this.tiers],
        ownDecks: [...(this.ownDecks || [null, null])],
        category: this.category,
      };
      return this.showTournament();
    }
    if (action === "t-close") return this.closeTournament();
    if (action === "t-size") {
      this.tournament = newTournament(
        Number(button.dataset.size),
        this.tournamentSettings(),
      );
      return this.showTournament();
    }
    // The size screen's Tag Duel switch (Dec 14): kept with the device's tournament settings.
    if (action === "t-tag" && !t) {
      const next = cleanSettings({
        ...this.tournamentSettings(),
        tag: !this.tournamentSettings().tag,
      });
      this.tSettings = next;
      saveSettings(next, undefined, this.tournamentKey);
      return this.showTournament();
    }
    if (action === "t-new") {
      this.tournament = null;
      return this.showTournament();
    }
    if (!t) return;
    if (action === "t-slot" && !t.started) {
      t.picking = Number(button.dataset.slot);
      t.pickSeat = 0;
      return this.showTournament();
    }
    if (action === "t-seat" && t.picking != null) {
      t.pickSeat = Number(button.dataset.seat) ? 1 : 0;
      return this.showTournament();
    }
    if (action === "t-tab") {
      t.tab = button.dataset.tab;
      return this.showTournament();
    }
    // A Tag team is picked one duelist at a time: the first, then (if it has none yet) the partner.
    if (action === "t-pick" && t.picking != null) {
      const id = Number(button.dataset.id),
        tier = Number(button.dataset.tier);
      if (!this.content.cpuDecks[id]?.[tier]) {
        t.picking = null;
        return this.showTournament();
      }
      const slot = t.slots[t.picking];
      if (isTag(t) && t.pickSeat && slot) {
        slot.mate = { id, tier };
      } else {
        t.slots[t.picking] =
          isTag(t) && slot?.mate ? { id, tier, mate: slot.mate } : { id, tier };
        if (isTag(t) && !slot?.mate) {
          t.pickSeat = 1;
          return this.showTournament();
        }
      }
      t.reveal = nextEmptySlot(t, t.picking);
      t.picking = null;
      return this.showTournament();
    }
    if (action === "t-empty" && t.picking != null) {
      t.slots[t.picking] = null;
      t.picking = null;
      return this.showTournament();
    }
    if (action === "t-cancel") {
      t.picking = null;
      return this.showTournament();
    }
    if (action === "t-random" && !t.started) {
      fillRandom(t, this.content, this.ids);
      return this.showTournament();
    }
    if (action === "t-start" && filled(t) && !t.started) {
      const rules = settingsOf(t);
      if (rules.shuffle) shuffleSlots(t);
      if (rules.speed) this.speed = rules.speed;
      t.started = true;
      return this.playMatch();
    }
    if (action === "t-next") return this.playMatch();
    if (action === "t-skip") return this.skipMatch();
    // Skip from the watch bar (user, Dec 13: "allow players to skip watching a cpu duel, in that case just run a quick
    // simulation in the background and advance the winner"): the watched duel stops and the match is played out instantly.
    if (action === "t-skip-live" && this.match) {
      this.paused = true;
      clearTimeout(this.timer);
      this.scheduled = (this.scheduled || 0) + 1;
      this.options?.presenter?.leave();
      return this.skipMatch();
    }
    // Player mode (Free Duels, sandbox-setup.js): the player's own match, every CPU match up to it, quitting.
    if (action === "t-play") return this.playMatch();
    if (action === "t-ahead") return this.skipAhead();
    if (action === "t-quit") return this.quitTournament();
    if (action === "t-stay") return this.showTournament();
    if (action === "t-celebrate" && champion(t)) {
      t.celebrate = "again";
      return this.showTournament();
    }
    if (action === "t-view") {
      t.celebrate = false;
      return this.showTournament();
    }
  }
  showTournament(busy = "", { advancing = false, intro = null } = {}) {
    const keep = this.root.querySelector(".t-bracket"),
      scroll = keep ? [keep.scrollLeft, keep.scrollTop] : null,
      grid = this.root.querySelector(".t-picker-grid")?.scrollTop;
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
      {
        ...this.content,
        watchIds: this.ids,
        ownDecks:
          this.tournament?.picking != null
            ? this.tournamentOwnDecks?.()
            : undefined,
      },
      {
        busy,
        advancing,
        intro,
        settings: this.tournamentSettings(),
        player: this.playerMode,
      },
    );
    const tree = this.root.querySelector(".t-tree"),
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
    const bracket = this.root.querySelector(".t-bracket");
    if (bracket && scroll) {
      bracket.scrollLeft = scroll[0];
      bracket.scrollTop = scroll[1];
    }
    const pick = this.root.querySelector(".t-picker-grid");
    if (pick && grid) pick.scrollTop = grid;
    // After a duelist is picked, the bracket scrolls to the next empty slot if it is off screen (Araw, Discord Dec 11:
    // on a phone the right half of a 16 or 32 bracket was never seen, so Start stayed greyed out).
    if (t?.reveal != null) {
      const face = this.root.querySelector(
        `[data-cpu="t-slot"][data-slot="${t.reveal}"]`,
      );
      t.reveal = null;
      face?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }
  // Tournament settings (user, Dec 12): the device's settings (localStorage) for the next tournament. Changes apply at
  // once to a bracket that has not started; a started one shows its own settings greyed out.
  // Player mode (Free Duels) keeps its own settings (tournamentKey) and has the player in a slot (playerMode).
  get playerMode() {
    return false;
  }
  get tournamentKey() {
    return undefined;
  }
  tournamentSettings() {
    return (this.tSettings ??= loadSettings(undefined, this.tournamentKey));
  }
  openTournamentSettings() {
    const t = this.tournament,
      locked = !!t?.started;
    this.dialog(
      "Tournament settings",
      settingsMarkup(
        locked ? settingsOf(t) : this.tournamentSettings(),
        locked,
        this.playerMode,
      ),
    );
    const box = document.querySelector("dialog[open] .t-settings");
    if (!box || locked) return;
    box.addEventListener("change", () => {
      const values = Object.fromEntries(
        [...box.querySelectorAll("[data-tset]")].map((el) => [
          el.dataset.tset,
          el.type === "checkbox" ? el.checked : el.value,
        ]),
      );
      const next = readSettingsForm(values, this.tournamentSettings().tag),
        custom = box.querySelector('[data-tset="lpCustom"]');
      if (custom) {
        custom.hidden = values.lp !== "custom";
        if (values.lp === "custom") custom.value = next.lp;
      }
      this.tSettings = next;
      saveSettings(next, undefined, this.tournamentKey);
      if (this.tournament && !this.tournament.started)
        this.tournament.settings = next;
      if (this.tournamentOpen && !this.match) this.showTournament();
    });
  }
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
  // side 2 is a draw; a best-of match goes on until one side has won enough duels (recordDuel). f: the duel's result,
  // for the turn-limit and coin-toss notes on the bracket.
  tournamentResult(key, side, f = null, n = null) {
    const t = this.tournament,
      r = recordDuel(t, key, side),
      name = (e) => entryName(this.content, e);
    t.note = resultNote(r, side, f, n, name);
    if (r.winner != null) {
      t.fresh = { key, side: r.winner };
      if (champion(t)) t.celebrate = true;
    }
    return r;
  }
  async playMatch() {
    const t = this.tournament,
      n = t && nextMatch(t);
    if (!n) return this.showTournament();
    t.note = "";
    t.fresh = null;
    // The VS intro plays on the bracket first.
    this.showTournament("", { intro: n });
    const token = this.generation;
    await new Promise((r) => setTimeout(r, 2300));
    if (token !== this.generation || !this.tournamentOpen) return;
    this.tournamentOpen = false;
    this.match = { ...n };
    this.characters = [n.a.id, n.b.id];
    this.tiers = [n.a.tier, n.b.tier];
    this.ownDecks = [null, null];
    this.testDeck = null;
    this.tagIds =
      isTag(t) && n.a.mate && n.b.mate
        ? [
            [n.a.id, n.a.mate.id],
            [n.b.id, n.b.mate.id],
          ]
        : null;
    await this.start();
  }
  tournamentDuelOver() {
    const m = this.match,
      t = this.tournament,
      f = this.state?.finished;
    if (!m || !t || !f) return;
    if (!m.recorded) {
      m.recorded = true;
      this.tournamentResult(
        m.key,
        f.player === 0 || f.player === 1 ? f.player : 2,
        f,
        m,
      );
    }
    const token = this.generation;
    Promise.resolve(this.presenting).then(() => {
      if (token !== this.generation) return;
      this.returnTimer = setTimeout(() => {
        if (token !== this.generation || !this.options?.presenter?.active(this))
          return;
        this.leavePlayback();
        if (
          !this.playerMode &&
          this.tournamentOpen &&
          nextMatch(t) &&
          !champion(t) &&
          settingsOf(t).autoNext
        )
          this.advance();
      }, 3500);
    });
  }
  // After a watched duel the bracket shows for a moment, then the next duel starts.
  advance() {
    const t = this.tournament;
    this.showTournament("", { advancing: true });
    const token = this.generation;
    this.advanceTimer = setTimeout(() => {
      if (
        token === this.generation &&
        this.tournamentOpen &&
        t === this.tournament
      )
        this.playMatch().catch((error) => {
          this.showTournament();
          this.dialog("Tournament", `<p>${esc(error.message)}</p>`);
        });
    }, 5000);
  }
  // Skip duel: the same CPU duel played out at once with no screen, with the tournament's rules; a draw is played again.
  // In a best-of match, Skip match plays the rest of the match.
  async skipMatch(busy = "Playing the duel…", after = "") {
    const t = this.tournament,
      n = t && nextMatch(t);
    if (!n) return;
    this.showTournament(busy);
    const token = this.generation;
    const resources = await loadDuelResources();
    if (token !== this.generation) return;
    const rules = settingsOf(t);
    for (let duel = 0; duel < 16 && t.won[n.key] == null; duel++) {
      const decks = this.matchDecks(n),
        tag = decks.length === 4,
        e = await new (tag ? WatchTagDuel : MobileDuel)([
          ...this.content.cards,
          ...(this.content.tokenCards || []),
        ]).init(resources);
      try {
        if (token !== this.generation) return;
        const seed = freshSeed(),
          main = shuffleCPUMainDecks(decks, seed),
          names = tag
            ? [
                [n.a, n.a.mate],
                [n.b, n.b.mate],
              ].map((team) =>
                team.map((x) => entryName(this.content, { ...x, mate: null })),
              )
            : undefined;
        const f = await playOutDuel(
          e,
          main,
          decks.map((d) => d.extra),
          seed,
          rules,
          {
            passives: PASSIVES,
            alive: () => token === this.generation,
            teams: tag ? freeTagTeams(decks, main) : null,
            names,
          },
        );
        if (token !== this.generation) return;
        this.tournamentResult(
          n.key,
          f?.player === 0 || f?.player === 1 ? f.player : 2,
          f,
          n,
        );
      } finally {
        e.destroy();
      }
    }
    if (token === this.generation) this.showTournament(after);
  }
  // Player mode: plays every CPU match out at once until the player's next match (or, once the player is out, to the
  // end). Stops when the screen changes (Back, Quit). Each result stays on the bracket a moment with its win and advance
  // animation before the next match is played (user, Dec 13: "in that case still show the animations of who wins and
  // advances though").
  async skipAhead() {
    const t = this.tournament;
    let left = 0;
    for (
      let n;
      (n = nextMatch(t)) && !champion(t) && playerSide(n) < 0;
      left++
    ) {
      const total = this.cpuMatchesAhead(),
        more = total > 1 ? `Playing the CPU matches… ${total - 1} left` : "";
      await this.skipMatch(`Playing the CPU matches… ${total} left`, more);
      if (t !== this.tournament || t.won[n.key] == null || !this.tournamentOpen)
        return;
      if (more) {
        const token = this.generation;
        await new Promise((r) => setTimeout(r, 1300));
        if (token !== this.generation || !this.tournamentOpen) return;
        t.fresh = null;
      }
    }
    // The status line names the player's next match rather than one note from the matches played out.
    if (left) {
      t.note = "";
      this.showTournament();
    }
  }
  // How many CPU matches are left before the player's next one (all of them once the player is out).
  cpuMatchesAhead() {
    const t = this.tournament,
      copy = structuredClone({ ...t, fresh: null, celebrate: false });
    let count = 0;
    for (
      let n;
      (n = nextMatch(copy)) && playerSide(n) < 0 && count < 64;
      count++
    )
      copy.won[n.key] = 0;
    return count;
  }
  // Quit tournament (player mode): asks first, then forgets the bracket.
  quitTournament() {
    const d = document.createElement("dialog");
    d.className = "cpu-own-delete-confirm";
    d.innerHTML = `<p>Quit this tournament? Its bracket will be lost.</p><div class="cpu-own-delete-buttons"><button type="button" data-no>Cancel</button><button type="button" class="primary" data-yes>Quit tournament</button></div>`;
    d.querySelector("[data-no]").onclick = () => d.close();
    d.querySelector("[data-yes]").onclick = () => {
      d.close();
      this.tournament = null;
      this.showTournament();
    };
    d.onclose = () => d.remove();
    document.body.append(d);
    d.showModal();
  }
  exitToMenu() {
    this.options?.presenter?.leave();
    this.destroy();
    return this.onExit();
  }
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
    this.root.removeEventListener("click", this.listener, true);
  }
}
