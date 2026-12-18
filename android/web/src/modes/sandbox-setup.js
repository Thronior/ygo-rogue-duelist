// Sandbox setup (survey answers, 2026-11-25): any deck (a saved deck from the Deck editor, or any character's deck from
// any tier) against any CPU deck, with relics chosen for each side. It is the Watch CPU duel screen (cpu-viewer.js)
// with "You" and "Opponent" seats and a relic picker; mobile.js plays the duel (startSandbox) and saves nothing.
import { CPUViewer } from "../replays/cpu-viewer.js";
import { relicImage, relicArtwork } from "../cosmetics/ui-art.js";
import { relicCard } from "../relics/relic-inspect.js";
import { randomSeat } from "./free-tag-duel.js";
import {
  loadTournament,
  saveTournament,
  nextMatch,
  matchList,
  recordDuel,
  resultNote,
  champion,
  playerSide,
  playerOut,
  isYou,
  isTag,
  settingsOf,
  deckLabel,
  filled,
  fillRandomTiers,
  entryName,
  FREE_SETTINGS_KEY,
} from "../replays/cpu-tournament.js";
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
// Relics per side (sandbox.py LIMIT).
export const SANDBOX_LIMIT = 30;
const STORE = "ygo-sandbox-setup-v1";
// Seats: 0 you, 1 opponent (opponent 1 in a Tag Duel), 2 your CPU partner, 3 opponent 2. Tabs show in this order.
const DUEL_SEATS = [0, 1],
  TAG_SEATS = [0, 2, 1, 3];
// The last setup (seats, tiers, saved deck keys and relics) is remembered on this device; the decks themselves stay in
// the Deck editor's saved drafts (cpu-deck-editor.js).
export function loadSandboxSetup() {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "null");
  } catch {
    return null;
  }
}
// Free Duels tournaments (user, Dec 13): the Watch CPU duel bracket (cpu-tournament.js) with the player in the first slot
// and their Free Duel deck. The player plays their own matches here (mobile.js startSandbox with setup.tournament); the
// CPU matches are watched on the duel screen or played out at once. No relics on any side, nothing is won, and the
// bracket is saved on the device after every result. A duel left halfway is played again.
// The result of the player's duel, recorded from mobile.js when it ends: tr is setup.tournament ({key, side}), winner the
// duel's winner (0 the player, 1 the opponent, 2 a draw), f the engine's result. Returns the result window's lines.
let freshResult = null;
export function recordFreeTournamentDuel(tr, winner, f, name = () => "CPU") {
  const t = loadTournament(() => true),
    n = t && matchList(t).find((x) => x.key === tr?.key);
  if (
    !n ||
    t.won[n.key] != null ||
    nextMatch(t)?.key !== n.key ||
    playerSide(n) !== tr.side
  )
    return [];
  const side = winner === 0 ? tr.side : winner === 1 ? 1 - tr.side : 2,
    r = recordDuel(t, n.key, side);
  t.note = resultNote(r, side, f, n, name);
  saveTournament(t);
  freshResult =
    r.winner != null
      ? { key: n.key, side: r.winner, celebrate: !!champion(t) }
      : null;
  const lines = [];
  if (t.note) lines.push(t.note);
  if (r.winner == null) {
    if (side !== 2) {
      const score = t.score?.[n.key] || [0, 0];
      lines.push(`Match score: ${score[tr.side]}–${score[1 - tr.side]}`);
    }
  } else if (r.winner === tr.side)
    lines.push(
      isYou(champion(t))
        ? "You win the tournament!"
        : "You win the match and move on.",
    );
  else
    lines.push(
      playerOut(t)
        ? "You are out of the tournament."
        : "You drop to the losers' bracket.",
    );
  return lines;
}
export class SandboxSetup extends CPUViewer {
  get playerMode() {
    return true;
  }
  get tournamentKey() {
    return FREE_SETTINGS_KEY;
  }
  get text() {
    return this.tag
      ? {
          title: "Free Duel",
          subtitle:
            "You and a CPU partner against two CPU opponents. Free Duels don't unlock achievements, except in Tournament mode.",
          footer: "8,000 LP per team · Nothing is saved",
          start: "Duel",
          testLabel: false,
          ownDeck: "Saved deck",
        }
      : {
          title: "Free Duel",
          subtitle:
            "Build any deck and duel any opponent. Free Duels don't unlock achievements, except in Tournament mode.",
          footer: "8,000 LP each · Nothing is saved",
          start: "Duel",
          testLabel: false,
          ownDeck: "Saved deck",
        };
  }
  seatLabel(p) {
    return this.tag
      ? ["You", "Opponent 1", "Partner", "Opponent 2"][p]
      : p === 1
        ? "Opponent"
        : "You";
  }
  // Tag Duel (user, 2026-12-09): a switch beside Exit and Deck editor makes the Free Duel a Tag Duel (you and a CPU
  // partner against two CPU opponents, free-tag-duel.js). Random picks the opponent, and in a Tag Duel the partner and
  // the second opponent too, and leaves your own seat alone.
  seats() {
    return this.tag ? TAG_SEATS : DUEL_SEATS;
  }
  headerExtra() {
    return `<button class="sandbox-tag-toggle" data-cpu="tag" role="switch" aria-checked="${!!this.tag}"><span class="sandbox-switch" aria-hidden="true"></span><span>Tag Duel</span></button><button class="sandbox-random" data-cpu="random" title="Random opponents"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/></svg><span>Random</span></button>`;
  }
  randomize(seat) {
    const { id, tier } = randomSeat(this.ids, this.content.cpuDecks);
    this.characters[seat] = id;
    this.tiers[seat] = tier;
    this.ownDecks[seat] = null;
  }
  categoryFor(seat) {
    return this.ownDecks[seat]
      ? "mine"
      : this.content.characters[this.characters[seat]].ultimate_collector
        ? "uc"
        : "regular";
  }
  allowed() {
    return (this.content.sandboxRelics || []).filter(
      (k) => this.content.artifacts?.[k],
    );
  }
  setup() {
    // The parent constructor calls setup() before this class's fields exist.
    if (!this.relics) {
      this.relics = [[], []];
      this.ownDecks = [null, null, null, null];
      this.characters = [...this.characters.slice(0, 2), null, null];
      this.tiers = [0, 0, 0, 0];
      this.restore(this.options?.initial);
      this.tournament = loadTournament((e) => this.validEntry(e));
    }
    // A Tag Duel's partner and second opponent start random.
    if (this.tag)
      for (const p of [2, 3])
        if (!this.ids.includes(this.characters[p])) this.randomize(p);
    if (!this.seats().includes(this.editSide)) {
      this.editSide = 0;
      this.category = this.categoryFor(0);
    }
    super.setup();
    this.remember();
  }
  restore(v) {
    if (!v || typeof v !== "object") return;
    const allowed = new Set(this.allowed());
    this.tag = v.tag === true;
    for (const p of [0, 1, 2, 3]) {
      const id = Number(v.characters?.[p]),
        tier = Number(v.tiers?.[p]);
      if (this.ids.includes(id)) {
        this.characters[p] = id;
        if (
          Number.isInteger(tier) &&
          tier >= 0 &&
          tier < this.content.cpuDecks[id].length
        )
          this.tiers[p] = tier;
      }
      const key = v.own?.[p],
        own =
          typeof key === "string"
            ? this.ownDeckList().find((x) => x.key === key)
            : null;
      if (own?.deck.main.length) {
        this.ownDecks[p] = { ...own, deck: structuredClone(own.deck) };
        if (own.character != null) {
          this.characters[p] = own.character;
          this.tiers[p] = own.tier;
        }
      }
      if (p < 2)
        this.relics[p] = [
          ...new Set(
            (Array.isArray(v.relics?.[p]) ? v.relics[p] : []).filter((k) =>
              allowed.has(k),
            ),
          ),
        ].slice(0, SANDBOX_LIMIT);
    }
    // Set both ways: setup() only defaults the seat after this runs, so a remembered seat 0 left it undefined and Free
    // Duels could not open a second time (2026-11-25).
    this.editSide = [1, 2, 3].includes(Number(v.side)) ? Number(v.side) : 0;
    if (!this.ids.includes(this.characters[this.editSide])) this.editSide = 0;
    const own = this.ownDecks[this.editSide];
    this.category = own
      ? "mine"
      : this.content.characters[this.characters[this.editSide]]
            .ultimate_collector
        ? "uc"
        : "regular";
  }
  remember() {
    try {
      localStorage.setItem(
        STORE,
        JSON.stringify({
          characters: this.characters,
          tiers: this.tiers,
          own: this.ownDecks.map((o) => o?.key || null),
          relics: this.relics,
          side: this.editSide,
          tag: !!this.tag,
        }),
      );
    } catch {}
  }
  relicIcon(key) {
    const a = this.content.artifacts[key],
      info = this.content.artifactInfo?.[key];
    return `<span class="sandbox-relic-icon" title="${esc(a?.[0] || key)}">${relicArtwork(relicImage(info?.art), 'loading="lazy" decoding="async"')}</span>`;
  }
  seatExtra(side) {
    // In a Tag Duel the relics are the team's: yours count for your partner too.
    const team = side & 1,
      list = this.relics[team],
      shown = list.slice(0, 8);
    return `<div class="sandbox-relics"><h3>${team ? "Opponent relics" : this.tag ? "Team relics" : "Your relics"}</h3><button class="sandbox-relic-button" data-cpu="relics" aria-label="Choose relics"><span class="sandbox-relic-icons">${shown.length ? shown.map((k) => this.relicIcon(k)).join("") + (list.length > shown.length ? `<b>+${list.length - shown.length}</b>` : "") : "<em>No relics</em>"}</span><small>Choose relics · ${list.length}/${SANDBOX_LIMIT}</small></button></div>`;
  }
  // "Duel with this deck" in the Deck editor puts the edited deck in your seat.
  editedDeck(deck, title, label) {
    const row = this.editor?.row;
    if (!deck.main.length) {
      if (this.editor) {
        this.editor.notice = "Add some cards first.";
        this.editor.render();
      }
      return;
    }
    const character = row?.character != null ? Number(row.character) : null,
      tier =
        character != null
          ? (this.content.cpuDecks[character] || []).findIndex(
              (r) => r.label === row.label,
            )
          : -1;
    this.ownDecks[0] = {
      key: row?.key || "edited",
      title,
      label,
      deck: structuredClone(deck),
      character: tier >= 0 ? character : null,
      tier,
    };
    if (tier >= 0) {
      this.characters[0] = character;
      this.tiers[0] = tier;
    }
    this.editSide = 1;
    this.category = this.content.characters[this.characters[1]]
      .ultimate_collector
      ? "uc"
      : "regular";
    this.setup();
  }
  async action(action, button) {
    if (action === "relics") return this.chooseRelics(this.editSide & 1);
    if (action === "tag") {
      this.tag = !this.tag;
      if (!this.tag && !this.seats().includes(this.editSide)) {
        this.editSide = this.editSide & 1;
        this.category = this.categoryFor(this.editSide);
      }
      return this.setup();
    }
    if (action === "random") {
      for (const p of this.seats()) if (p) this.randomize(p);
      if (!this.editSide) this.editSide = 1;
      this.category = this.categoryFor(this.editSide);
      return this.setup();
    }
    if (action === "start") return this.begin();
    // Mirror matches are allowed here, so picking a character never swaps the other seat.
    if (action === "character") {
      const id = Number(button.dataset.id);
      if (!this.ids.includes(id)) return;
      this.ownDecks[this.editSide] = null;
      this.characters[this.editSide] = id;
      return this.setup();
    }
    if (action === "own") {
      const o = this.ownDeckList().find((x) => x.key === button.dataset.key);
      if (!o?.deck.main.length) return;
      const side = this.editSide;
      this.ownDecks[side] = { ...o, deck: structuredClone(o.deck) };
      if (o.character != null) {
        this.characters[side] = o.character;
        this.tiers[side] = o.tier;
      }
      if (side === 0) {
        this.editSide = 1;
        this.category = this.ownDecks[1]
          ? "mine"
          : this.content.characters[this.characters[1]].ultimate_collector
            ? "uc"
            : "regular";
      }
      return this.setup();
    }
    return super.action(action, button);
  }
  // Tournament (player mode). A saved entry is kept only while its deck still exists.
  validEntry(e) {
    if (e.you)
      return (
        !!this.content.characters[e.id] &&
        !!(
          e.deck?.main?.length ||
          this.content.cpuDecks[e.id]?.[e.tier]?.main?.length
        )
      );
    return (
      !!this.content.characters[e.id] &&
      !!this.content.cpuDecks[e.id]?.[e.tier]?.main?.length
    );
  }
  // The player's slot: the Free Duel "You" seat (before the bracket is opened it is the seat as set; playMatch borrows the
  // seats for watched CPU matches, so the copy taken when the bracket opened counts then).
  // A Tag tournament adds the player's CPU partner: the Free Duel "Partner" seat (2), random until one is chosen.
  yourEntry() {
    const pick = this.savedPick || {
        characters: this.characters,
        tiers: this.tiers,
        ownDecks: this.ownDecks,
      },
      id = pick.characters[0],
      tier = pick.tiers[0],
      own = pick.ownDecks[0];
    const ch = this.content.characters[id],
      record = this.content.cpuDecks[id]?.[tier];
    const you = own
      ? {
          id,
          tier,
          you: true,
          key: own.key,
          title: own.title,
          deck: {
            main: [...own.deck.main],
            extra: [...(own.deck.extra || [])],
          },
        }
      : {
          id,
          tier,
          you: true,
          title: `${ch?.name || "CPU"} · ${deckLabel(record, tier)}`,
        };
    if (!isTag(this.tournament)) return you;
    if (!this.ids.includes(pick.characters[2]) && !pick.ownDecks[2]) {
      const r = randomSeat(this.ids, this.content.cpuDecks);
      pick.characters[2] = r.id;
      pick.tiers[2] = r.tier;
    }
    const mate = pick.ownDecks[2],
      mid = pick.characters[2],
      mtier = pick.tiers[2] ?? 0;
    you.mate = mate
      ? {
          id: mid,
          tier: mtier,
          key: mate.key,
          title: mate.title,
          deck: {
            main: [...mate.deck.main],
            extra: [...(mate.deck.extra || [])],
          },
        }
      : {
          id: mid,
          tier: Math.max(
            0,
            Math.min(mtier, (this.content.cpuDecks[mid]?.length || 1) - 1),
          ),
        };
    return you;
  }
  showTournament(busy = "", options = {}) {
    const t = this.tournament;
    if (t && !t.started) {
      const at = t.slots.findIndex(isYou);
      t.slots[at < 0 ? 0 : at] = this.yourEntry();
      if (!filled(t)) fillRandomTiers(t, this.content, this.ids);
    }
    saveTournament(t);
    return super.showTournament(busy, options);
  }
  // Before the start: opponents are drawn at random (fillRandomTiers, 25% per tier) and are not picked by hand; New
  // opponents draws them again. The player's own slot opens a deck picker (user, Dec 13: "allow players to also use custom
  // decks for this tournament mode"): any character deck, or a saved deck from My decks. The choice is the Free Duel "You"
  // seat, so it stays when the bracket is closed.
  async tournamentAction(action, button) {
    const t = this.tournament;
    if (t && !t.started) {
      if (action === "t-random") {
        t.slots = t.slots.map((s) => (isYou(s) ? s : null));
        t.picking = null;
        return this.showTournament();
      }
      if (action === "t-slot" && !isYou(t.slots[Number(button.dataset.slot)]))
        return;
      // The seat the picker fills: yours (0), or in a Tag tournament your partner's (the Free Duel seat 2).
      const mine = t.picking != null && isYou(t.slots[t.picking]),
        pick = this.savedPick,
        seat = isTag(t) && t.pickSeat ? 2 : 0;
      if (mine && pick && action === "t-pick") {
        const id = Number(button.dataset.id),
          tier = Number(button.dataset.tier);
        if (!this.content.cpuDecks[id]?.[tier]?.main?.length) return;
        pick.characters[seat] = id;
        pick.tiers[seat] = tier;
        pick.ownDecks[seat] = null;
        t.picking = null;
        return this.showTournament();
      }
      if (mine && pick && action === "t-own") {
        const o = this.ownDeckList().find((x) => x.key === button.dataset.key);
        if (!o?.deck.main.length) return;
        pick.ownDecks[seat] = { ...o, deck: structuredClone(o.deck) };
        if (o.character != null) {
          pick.characters[seat] = o.character;
          pick.tiers[seat] = o.tier;
        } else if (seat && !this.ids.includes(pick.characters[seat])) {
          pick.characters[seat] = pick.characters[0];
          pick.tiers[seat] = pick.tiers[0];
        }
        t.picking = null;
        return this.showTournament();
      }
    }
    return super.tournamentAction(action, button);
  }
  // My decks for the player's deck picker, each with the picture My decks shows.
  tournamentOwnDecks() {
    const monster = (deck) =>
      deck.main.find(
        (i) => this.content.cards.find((c) => c.id === i)?.data?.type & 1,
      ) ?? deck.main[0];
    return this.ownDeckList().map((o) => ({
      ...o,
      picture:
        o.character != null
          ? this.content.characters[o.character]?.sprite
          : monster(o.deck) != null
            ? `cards/${monster(o.deck)}.jpg`
            : "",
    }));
  }
  tournamentResult(...args) {
    const r = super.tournamentResult(...args);
    saveTournament(this.tournament);
    return r;
  }
  // Back from the player's duel (mobile.js): straight to the bracket, with the result's animation once.
  openBracket() {
    const fresh = freshResult;
    freshResult = null;
    if (
      this.tournament &&
      fresh &&
      this.tournament.won[fresh.key] === fresh.side
    ) {
      this.tournament.fresh = { key: fresh.key, side: fresh.side };
      if (fresh.celebrate) this.tournament.celebrate = true;
    }
    this.savedPick ??= {
      characters: [...this.characters],
      tiers: [...this.tiers],
      ownDecks: [...this.ownDecks],
      category: this.category,
    };
    return this.showTournament();
  }
  // The player's match: the VS intro, then a Free Duel with the tournament's LP, opening hand and turn limit and no
  // relics. A CPU match is watched like in Watch CPU duel.
  async playMatch() {
    const t = this.tournament,
      n = t && nextMatch(t),
      side = playerSide(n);
    if (side < 0) return super.playMatch();
    t.note = "";
    t.fresh = null;
    this.showTournament("", { intro: n });
    const token = this.generation;
    await new Promise((r) => setTimeout(r, 2300));
    if (token !== this.generation || !this.tournamentOpen) return;
    const you = side ? n.b : n.a,
      them = side ? n.a : n.b,
      rules = settingsOf(t),
      deck = (e) => {
        const d = e.deck || this.content.cpuDecks[e.id][e.tier];
        return { main: [...d.main], extra: [...(d.extra || [])] };
      };
    // A Tag tournament: a Free Tag Duel, seats [you, opponent 1, your partner, opponent 2] (free-tag-duel.js).
    const tag = isTag(t) && you.mate && them.mate,
      seats = tag ? [you, them, you.mate, them.mate] : [you, them];
    return this.options.onDuel({
      ...(tag ? { tag: true } : {}),
      characters: seats.map((e) => e.id),
      decks: seats.map(deck),
      relics: [[], []],
      allowed: [],
      lp: [rules.lp, rules.lp],
      draw: [rules.hand, rules.hand],
      tournament: { key: n.key, side, turnLimit: rules.turnLimit },
    });
  }
  begin() {
    // A Tag Duel sends four seats in seat order: you, opponent 1, partner, opponent 2.
    const seats = this.tag ? [0, 1, 2, 3] : [0, 1],
      decks = seats.map(
        (p) =>
          this.ownDecks[p]?.deck ||
          this.content.cpuDecks[this.characters[p]][this.tiers[p]],
      );
    if (decks.some((d) => !d?.main?.length))
      return this.dialog(
        "Free Duel",
        this.tag
          ? "<p>Every deck needs at least one Main Deck card.</p>"
          : "<p>Both decks need at least one Main Deck card.</p>",
      );
    this.remember();
    return this.options.onDuel({
      ...(this.tag ? { tag: true } : {}),
      characters: seats.map((p) => this.characters[p]),
      decks: decks.map((d) => ({
        main: [...d.main],
        extra: [...(d.extra || [])],
      })),
      relics: this.relics.map((r) => [...r]),
    });
  }
  // Tap a relic to add or remove it; the search matches the shown (translated) name and effect.
  chooseRelics(side) {
    this.relicPicker?.remove();
    const content = this.content,
      picked = new Set(this.relics[side]),
      keys = this.allowed().sort((a, b) =>
        content.artifacts[a][0].localeCompare(content.artifacts[b][0]),
      );
    const d = document.createElement("dialog");
    d.className = "cpu-test-picker sandbox-relic-picker";
    this.relicPicker = d;
    let only = false;
    d.innerHTML = `<header><h2>${side ? "Opponent relics" : this.tag ? "Team relics" : "Your relics"}</h2><button type="button" data-relic-done>Done</button></header><div class="sandbox-relic-tools"><input type="search" aria-label="Search relics" placeholder="Relic name or effect" autocomplete="off"><button type="button" data-relic-only aria-pressed="false">Chosen only</button><button type="button" data-relic-clear>Clear</button></div><p class="sandbox-relic-count" role="status"></p><p class="sandbox-relic-hint">Hold or right-click a relic to read its full effect.</p><div class="sandbox-relic-list">${keys.map((k) => `<button type="button" class="sandbox-relic" data-relic="${esc(k)}" aria-pressed="${picked.has(k)}" title="${esc(this.relicTip(k))}">${relicArtwork(relicImage(content.artifactInfo?.[k]?.art), 'loading="lazy" decoding="async"')}<span><strong>${esc(content.artifacts[k][0])}</strong><small>${esc(content.artifacts[k][2] || "")}</small></span></button>`).join("")}</div>`;
    const input = d.querySelector("input"),
      count = d.querySelector(".sandbox-relic-count"),
      tiles = [...d.querySelectorAll(".sandbox-relic")];
    const status = (note = "") => {
      count.textContent = note || `${picked.size}/${SANDBOX_LIMIT} chosen`;
    };
    // Only the hidden flags change while searching: no re-render of the list.
    const filter = () => {
      const q = input.value.trim().toLowerCase();
      for (const t of tiles)
        t.hidden =
          (only && !picked.has(t.dataset.relic)) ||
          (!!q && !t.textContent.toLowerCase().includes(q));
    };
    input.oninput = filter;
    // Long effects are cut to three lines (Sigma, Discord 2026-11-29), so the whole relic opens like the Draft screen's
    // tiles do: hover shows a tooltip, a 500 ms press (touch, or a controller's X) or a right-click opens the relic card.
    // The tap that ends a hold does not choose the relic.
    let hold = null,
      heldAt = 0;
    const cancelHold = () => {
      if (hold) {
        clearTimeout(hold.timer);
        hold = null;
      }
    };
    const inspect = (key) => {
      cancelHold();
      heldAt = Date.now();
      this.inspectRelic(key);
    };
    d.addEventListener("pointerdown", (e) => {
      cancelHold();
      const tile = e.target.closest("[data-relic]");
      if (!tile || e.button !== 0) return;
      hold = {
        x: e.clientX,
        y: e.clientY,
        timer: setTimeout(() => {
          hold = null;
          inspect(tile.dataset.relic);
        }, 500),
      };
    });
    d.addEventListener(
      "pointermove",
      (e) => {
        if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 14)
          cancelHold();
      },
      { passive: true },
    );
    for (const type of ["pointerup", "pointercancel"])
      d.addEventListener(type, cancelHold, { passive: true });
    d.querySelector(".sandbox-relic-list").addEventListener(
      "scroll",
      cancelHold,
      { passive: true },
    );
    d.addEventListener("contextmenu", (e) => {
      const tile = e.target.closest("[data-relic]");
      if (!tile) return;
      e.preventDefault();
      inspect(tile.dataset.relic);
    });
    d.addEventListener("click", (e) => {
      e.stopPropagation();
      if (Date.now() - heldAt < 800 && e.target.closest("[data-relic]")) return;
      if (e.target.closest("[data-relic-done]")) {
        d.close();
        return;
      }
      if (e.target.closest("[data-relic-clear]")) {
        picked.clear();
        for (const t of tiles) t.setAttribute("aria-pressed", "false");
        status();
        filter();
        return;
      }
      const toggle = e.target.closest("[data-relic-only]");
      if (toggle) {
        only = !only;
        toggle.setAttribute("aria-pressed", String(only));
        filter();
        return;
      }
      const tile = e.target.closest("[data-relic]");
      if (!tile) return;
      const key = tile.dataset.relic;
      if (picked.has(key)) picked.delete(key);
      else if (picked.size >= SANDBOX_LIMIT) {
        status(`Up to ${SANDBOX_LIMIT} relics per side.`);
        return;
      } else picked.add(key);
      tile.setAttribute("aria-pressed", String(picked.has(key)));
      status();
    });
    d.onclose = () => {
      d.remove();
      if (this.relicPicker === d) this.relicPicker = null;
      this.relics[side] = [...picked];
      this.setup();
    };
    document.body.append(d);
    status();
    d.showModal();
  }
  relicTip(key) {
    const a = this.content.artifacts[key];
    return a ? `${a[0]}: ${a[2] || ""}` : key;
  }
  inspectRelic(key) {
    if (this.content.artifacts[key])
      this.dialog("", relicCard(this.content, key));
  }
  back() {
    if (this.relicPicker?.open) {
      this.relicPicker.close();
      return;
    }
    return super.back();
  }
  destroy() {
    this.relicPicker?.remove();
    this.relicPicker = null;
    super.destroy();
  }
}
