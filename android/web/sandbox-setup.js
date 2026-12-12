// Sandbox setup (survey answers, 2026-11-25): any deck (a saved deck from the Deck editor, or any character's deck from
// any tier) against any CPU deck, with relics chosen for each side. It is the Watch CPU duel screen (cpu-viewer.js)
// with "You" and "Opponent" seats and a relic picker; mobile.js plays the duel (startSandbox) and saves nothing.
import { CPUViewer } from './cpu-viewer.js';
import { relicImage, relicArtwork } from './ui-art.js';
import { relicCard } from './relic-inspect.js';
import { randomSeat } from './free-tag-duel.js';
// Escapes text for HTML.
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
// Relics per side (sandbox.py LIMIT).
export const SANDBOX_LIMIT = 30;
// localStorage key for the last setup (name must stay).
const STORE = 'ygo-sandbox-setup-v1';
// Seats: 0 you, 1 opponent (opponent 1 in a Tag Duel), 2 your CPU partner, 3 opponent 2. Tabs show in this order.
const DUEL_SEATS = [0, 1],
  TAG_SEATS = [0, 2, 1, 3];
// Relic icons shown on a seat's relic button before "+N".
const RELIC_ICONS_SHOWN = 8;
// A press this long (ms) on a relic tile opens its card.
const HOLD_MS = 500;
// A pointer that moves further than this (px) during a press is scrolling, not holding.
const HOLD_MOVE_TOLERANCE = 14;
// For this long (ms) after a hold opened a relic card, the tap that ended the hold does not choose the relic.
const AFTER_HOLD_IGNORE_MS = 800;
// The last setup (seats, tiers, saved deck keys and relics) is remembered on this device; the decks themselves stay in
// the Deck editor's saved drafts (cpu-deck-editor.js).
// The remembered setup object (see remember()) or null; mobile.js passes it back as options.initial.
export function loadSandboxSetup() {
  try {
    return JSON.parse(localStorage.getItem(STORE) || 'null');
  } catch {
    return null;
  }
}
// The Free Duel setup screen: CPUViewer with seat labels, a relic picker per side and a Tag Duel switch.
// options.onDuel(setup) starts the duel: {tag?, characters[], decks[{main, extra}], relics[][]} in seat order.
export class SandboxSetup extends CPUViewer {
  // Screen texts that the base viewer shows.
  get text() {
    return this.tag
      ? {
          title: 'Free Duel',
          subtitle: 'You and a CPU partner against two CPU opponents. Nothing here changes your progress.',
          footer: '8,000 LP per team · Nothing is saved',
          start: 'Duel',
          testLabel: false,
          ownDeck: 'Saved deck'
        }
      : {
          title: 'Free Duel',
          subtitle: 'Build any deck and duel any opponent. Nothing here changes your progress.',
          footer: '8,000 LP each · Nothing is saved',
          start: 'Duel',
          testLabel: false,
          ownDeck: 'Saved deck'
        };
  }
  // Name shown on a seat's tab.
  seatLabel(seat) {
    return this.tag ? ['You', 'Opponent 1', 'Partner', 'Opponent 2'][seat] : seat === 1 ? 'Opponent' : 'You';
  }
  // Tag Duel (user, 2026-12-09): a switch beside Exit and Deck editor makes the Free Duel a Tag Duel (you and a CPU
  // partner against two CPU opponents, free-tag-duel.js). Random picks the opponent, and in a Tag Duel the partner and
  // the second opponent too, and leaves your own seat alone.
  seats() {
    return this.tag ? TAG_SEATS : DUEL_SEATS;
  }
  // The Tag Duel switch and the Random button beside Exit and Deck editor.
  headerExtra() {
    return `<button class="sandbox-tag-toggle" data-cpu="tag" role="switch" aria-checked="${!!this.tag}"><span class="sandbox-switch" aria-hidden="true"></span><span>Tag Duel</span></button><button class="sandbox-random" data-cpu="random" title="Random opponents"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/></svg><span>Random</span></button>`;
  }
  // Gives a seat a random character and tier (randomSeat in free-tag-duel.js); drops its saved deck.
  randomize(seat) {
    const { id, tier } = randomSeat(this.ids, this.content.cpuDecks);
    this.characters[seat] = id;
    this.tiers[seat] = tier;
    this.ownDecks[seat] = null;
  }
  // Which deck list tab the seat's deck belongs on: 'mine' (a saved deck), 'uc' (Ultimate Collector) or 'regular'.
  categoryFor(seat) {
    return this.ownDecks[seat]
      ? 'mine'
      : this.content.characters[this.characters[seat]].ultimate_collector
        ? 'uc'
        : 'regular';
  }
  // Relic keys the player may give a side (content.sandboxRelics, as set by sandbox.py), skipping unknown ones.
  allowed() {
    return (this.content.sandboxRelics || []).filter(key => this.content.artifacts?.[key]);
  }
  setup() {
    // The parent constructor calls setup() before this class's fields exist.
    if (!this.relics) {
      this.relics = [[], []];
      this.ownDecks = [null, null, null, null];
      this.characters = [...this.characters.slice(0, 2), null, null];
      this.tiers = [0, 0, 0, 0];
      this.restore(this.options?.initial);
    }
    // A Tag Duel's partner and second opponent start random.
    if (this.tag) for (const seat of [2, 3]) if (!this.ids.includes(this.characters[seat])) this.randomize(seat);
    if (!this.seats().includes(this.editSide)) {
      this.editSide = 0;
      this.category = this.categoryFor(0);
    }
    super.setup();
    this.remember();
  }
  // Reads a remembered setup, ignoring anything that no longer exists (characters, tiers, saved decks, relics).
  restore(saved) {
    if (!saved || typeof saved !== 'object') return;
    const allowed = new Set(this.allowed());
    this.tag = saved.tag === true;
    for (const seat of [0, 1, 2, 3]) {
      const id = Number(saved.characters?.[seat]),
        tier = Number(saved.tiers?.[seat]);
      if (this.ids.includes(id)) {
        this.characters[seat] = id;
        if (Number.isInteger(tier) && tier >= 0 && tier < this.content.cpuDecks[id].length) this.tiers[seat] = tier;
      }
      const key = saved.own?.[seat],
        own = typeof key === 'string' ? this.ownDeckList().find(entry => entry.key === key) : null;
      if (own?.deck.main.length) {
        this.ownDecks[seat] = { ...own, deck: structuredClone(own.deck) };
        if (own.character != null) {
          this.characters[seat] = own.character;
          this.tiers[seat] = own.tier;
        }
      }
      if (seat < 2)
        this.relics[seat] = [
          ...new Set((Array.isArray(saved.relics?.[seat]) ? saved.relics[seat] : []).filter(key => allowed.has(key)))
        ].slice(0, SANDBOX_LIMIT);
    }
    // Set both ways: setup() only defaults the seat after this runs, so a remembered seat 0 left it undefined and Free
    // Duels could not open a second time (2026-11-25).
    this.editSide = [1, 2, 3].includes(Number(saved.side)) ? Number(saved.side) : 0;
    if (!this.ids.includes(this.characters[this.editSide])) this.editSide = 0;
    const own = this.ownDecks[this.editSide];
    this.category = own
      ? 'mine'
      : this.content.characters[this.characters[this.editSide]].ultimate_collector
        ? 'uc'
        : 'regular';
  }
  // Saves the setup to localStorage: characters, tiers, saved-deck keys, relics per side, the seat being edited, tag.
  remember() {
    try {
      localStorage.setItem(
        STORE,
        JSON.stringify({
          characters: this.characters,
          tiers: this.tiers,
          own: this.ownDecks.map(ownDeck => ownDeck?.key || null),
          relics: this.relics,
          side: this.editSide,
          tag: !!this.tag
        })
      );
    } catch {}
  }
  // Small relic picture for the relic button.
  relicIcon(key) {
    const artifact = this.content.artifacts[key],
      info = this.content.artifactInfo?.[key];
    return `<span class="sandbox-relic-icon" title="${esc(artifact?.[0] || key)}">${relicArtwork(relicImage(info?.art), 'loading="lazy" decoding="async"')}</span>`;
  }
  // The relic button under a seat; relics belong to a team (side & 1), so partners share them.
  seatExtra(side) {
    // In a Tag Duel the relics are the team's: yours count for your partner too.
    const team = side & 1,
      list = this.relics[team],
      shown = list.slice(0, RELIC_ICONS_SHOWN);
    return `<div class="sandbox-relics"><h3>${team ? 'Opponent relics' : this.tag ? 'Team relics' : 'Your relics'}</h3><button class="sandbox-relic-button" data-cpu="relics" aria-label="Choose relics"><span class="sandbox-relic-icons">${shown.length ? shown.map(key => this.relicIcon(key)).join('') + (list.length > shown.length ? `<b>+${list.length - shown.length}</b>` : '') : '<em>No relics</em>'}</span><small>Choose relics · ${list.length}/${SANDBOX_LIMIT}</small></button></div>`;
  }
  // "Duel with this deck" in the Deck editor puts the edited deck in your seat.
  editedDeck(deck, title, label) {
    const row = this.editor?.row;
    if (!deck.main.length) {
      if (this.editor) {
        this.editor.notice = 'Add some cards first.';
        this.editor.render();
      }
      return;
    }
    const character = row?.character != null ? Number(row.character) : null,
      tier =
        character != null ? (this.content.cpuDecks[character] || []).findIndex(deck => deck.label === row.label) : -1;
    this.ownDecks[0] = {
      key: row?.key || 'edited',
      title,
      label,
      deck: structuredClone(deck),
      character: tier >= 0 ? character : null,
      tier
    };
    if (tier >= 0) {
      this.characters[0] = character;
      this.tiers[0] = tier;
    }
    this.editSide = 1;
    this.category = this.content.characters[this.characters[1]].ultimate_collector ? 'uc' : 'regular';
    this.setup();
  }
  // Handles the data-cpu buttons of this screen (relics, tag, random, start, character, own); others go to CPUViewer.
  async action(action, button) {
    if (action === 'relics') return this.chooseRelics(this.editSide & 1);
    if (action === 'tag') {
      this.tag = !this.tag;
      if (!this.tag && !this.seats().includes(this.editSide)) {
        this.editSide = this.editSide & 1;
        this.category = this.categoryFor(this.editSide);
      }
      return this.setup();
    }
    if (action === 'random') {
      for (const seat of this.seats()) if (seat) this.randomize(seat);
      if (!this.editSide) this.editSide = 1;
      this.category = this.categoryFor(this.editSide);
      return this.setup();
    }
    if (action === 'start') return this.begin();
    // Mirror matches are allowed here, so picking a character never swaps the other seat.
    if (action === 'character') {
      const id = Number(button.dataset.id);
      if (!this.ids.includes(id)) return;
      this.ownDecks[this.editSide] = null;
      this.characters[this.editSide] = id;
      return this.setup();
    }
    if (action === 'own') {
      const ownDeck = this.ownDeckList().find(entry => entry.key === button.dataset.key);
      if (!ownDeck?.deck.main.length) return;
      const side = this.editSide;
      this.ownDecks[side] = { ...ownDeck, deck: structuredClone(ownDeck.deck) };
      if (ownDeck.character != null) {
        this.characters[side] = ownDeck.character;
        this.tiers[side] = ownDeck.tier;
      }
      if (side === 0) {
        this.editSide = 1;
        this.category = this.ownDecks[1]
          ? 'mine'
          : this.content.characters[this.characters[1]].ultimate_collector
            ? 'uc'
            : 'regular';
      }
      return this.setup();
    }
    return super.action(action, button);
  }
  // Checks every deck has Main Deck cards, remembers the setup and starts the duel through options.onDuel.
  begin() {
    // A Tag Duel sends four seats in seat order: you, opponent 1, partner, opponent 2.
    const seats = this.tag ? [0, 1, 2, 3] : [0, 1],
      decks = seats.map(
        seat => this.ownDecks[seat]?.deck || this.content.cpuDecks[this.characters[seat]][this.tiers[seat]]
      );
    if (decks.some(deck => !deck?.main?.length))
      return this.dialog(
        'Free Duel',
        this.tag
          ? '<p>Every deck needs at least one Main Deck card.</p>'
          : '<p>Both decks need at least one Main Deck card.</p>'
      );
    this.remember();
    return this.options.onDuel({
      ...(this.tag ? { tag: true } : {}),
      characters: seats.map(seat => this.characters[seat]),
      decks: decks.map(deck => ({ main: [...deck.main], extra: [...(deck.extra || [])] })),
      relics: this.relics.map(sideRelics => [...sideRelics])
    });
  }
  // Tap a relic to add or remove it; the search matches the shown (translated) name and effect.
  chooseRelics(side) {
    this.relicPicker?.remove();
    const content = this.content,
      picked = new Set(this.relics[side]),
      keys = this.allowed().sort((a, b) => content.artifacts[a][0].localeCompare(content.artifacts[b][0]));
    const dialog = document.createElement('dialog');
    dialog.className = 'cpu-test-picker sandbox-relic-picker';
    this.relicPicker = dialog;
    let only = false;
    dialog.innerHTML = `<header><h2>${side ? 'Opponent relics' : this.tag ? 'Team relics' : 'Your relics'}</h2><button type="button" data-relic-done>Done</button></header><div class="sandbox-relic-tools"><input type="search" aria-label="Search relics" placeholder="Relic name or effect" autocomplete="off"><button type="button" data-relic-only aria-pressed="false">Chosen only</button><button type="button" data-relic-clear>Clear</button></div><p class="sandbox-relic-count" role="status"></p><p class="sandbox-relic-hint">Hold or right-click a relic to read its full effect.</p><div class="sandbox-relic-list">${keys.map(key => `<button type="button" class="sandbox-relic" data-relic="${esc(key)}" aria-pressed="${picked.has(key)}" title="${esc(this.relicTip(key))}">${relicArtwork(relicImage(content.artifactInfo?.[key]?.art), 'loading="lazy" decoding="async"')}<span><strong>${esc(content.artifacts[key][0])}</strong><small>${esc(content.artifacts[key][2] || '')}</small></span></button>`).join('')}</div>`;
    const input = dialog.querySelector('input'),
      count = dialog.querySelector('.sandbox-relic-count'),
      tiles = [...dialog.querySelectorAll('.sandbox-relic')];
    const status = (note = '') => {
      count.textContent = note || `${picked.size}/${SANDBOX_LIMIT} chosen`;
    };
    // Only the hidden flags change while searching: no re-render of the list.
    const filter = () => {
      const query = input.value.trim().toLowerCase();
      for (const tile of tiles)
        tile.hidden =
          (only && !picked.has(tile.dataset.relic)) || (!!query && !tile.textContent.toLowerCase().includes(query));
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
    const inspect = key => {
      cancelHold();
      heldAt = Date.now();
      this.inspectRelic(key);
    };
    dialog.addEventListener('pointerdown', e => {
      cancelHold();
      const tile = e.target.closest('[data-relic]');
      if (!tile || e.button !== 0) return;
      hold = {
        x: e.clientX,
        y: e.clientY,
        timer: setTimeout(() => {
          hold = null;
          inspect(tile.dataset.relic);
        }, HOLD_MS)
      };
    });
    dialog.addEventListener(
      'pointermove',
      e => {
        if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_MOVE_TOLERANCE) cancelHold();
      },
      { passive: true }
    );
    for (const type of ['pointerup', 'pointercancel']) dialog.addEventListener(type, cancelHold, { passive: true });
    dialog.querySelector('.sandbox-relic-list').addEventListener('scroll', cancelHold, { passive: true });
    dialog.addEventListener('contextmenu', e => {
      const tile = e.target.closest('[data-relic]');
      if (!tile) return;
      e.preventDefault();
      inspect(tile.dataset.relic);
    });
    dialog.addEventListener('click', e => {
      e.stopPropagation();
      if (Date.now() - heldAt < AFTER_HOLD_IGNORE_MS && e.target.closest('[data-relic]')) return;
      if (e.target.closest('[data-relic-done]')) {
        dialog.close();
        return;
      }
      if (e.target.closest('[data-relic-clear]')) {
        picked.clear();
        for (const tile of tiles) tile.setAttribute('aria-pressed', 'false');
        status();
        filter();
        return;
      }
      const toggle = e.target.closest('[data-relic-only]');
      if (toggle) {
        only = !only;
        toggle.setAttribute('aria-pressed', String(only));
        filter();
        return;
      }
      const tile = e.target.closest('[data-relic]');
      if (!tile) return;
      const key = tile.dataset.relic;
      if (picked.has(key)) picked.delete(key);
      else if (picked.size >= SANDBOX_LIMIT) {
        status(`Up to ${SANDBOX_LIMIT} relics per side.`);
        return;
      } else picked.add(key);
      tile.setAttribute('aria-pressed', String(picked.has(key)));
      status();
    });
    dialog.onclose = () => {
      dialog.remove();
      if (this.relicPicker === dialog) this.relicPicker = null;
      this.relics[side] = [...picked];
      this.setup();
    };
    document.body.append(dialog);
    status();
    dialog.showModal();
  }
  // Hover text: relic name and effect.
  relicTip(key) {
    const artifact = this.content.artifacts[key];
    return artifact ? `${artifact[0]}: ${artifact[2] || ''}` : key;
  }
  // Opens the relic's full card in a dialog.
  inspectRelic(key) {
    if (this.content.artifacts[key]) this.dialog('', relicCard(this.content, key));
  }
  // Back closes the relic picker first if it is open.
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
