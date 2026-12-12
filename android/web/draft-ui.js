// Draft Duels (online, 2 or 4 players): the screens and the client side of the rooms Worker's DraftRegistry. Imported by mobile.js.
// It extends CollectorUI (collector-ui.js), which supplies the room hub link, duels, the clock and the shared window helpers.
// The screen is chosen by this.mode (characters, join, waiting, picking, decided, editor, result, siding, paused, reconnect, duel);
// the room itself has room.phase (waiting, drafting, picking, decided, siding, duel, complete).
import { clearDuelEmotes } from './duel-emotes.js';
import { roomCodeControl } from './room-code.js';
import { draftCharacterSelect, draftBlocked, draftCharacterOpen } from './draft-character-select.js';
import { pickRandomCharacter } from './random-character.js';
import { CollectorUI } from './collector-ui.js';
import { ownedBefore } from './pack-opening.js';
import {
  validateDraftDeck,
  randomAllowance,
  isRandomId,
  roomSize,
  teamOf,
  teamSeats,
  duelOrder,
  draftClockTurns
} from './collector-rules.js';
import { replayVersion } from './replay-version.js';
import { roomVersion } from './mod-loader.js';
import { relicImage, relicArtwork } from './ui-art.js';
import { relicCard } from './relic-inspect.js';
import { deckKindsMarkup, extraDeckMarkup, deckTraitsLine } from './deck-counts.js'; // 50K survey, Dec 10: deckTraitsLine
import {
  deckOrder,
  deckToolbar,
  deckCardsArea,
  deckCardButton,
  wireDeckToolbar,
  resetDeckFilters,
  updateDeckSplit
} from './deck-editor-view.js';
import { savedDeckSort, savedDeckStatus } from './deck-sort-preference.js';
import { deckReadyFeedback } from './selection-feedback.js';
import { saveDeckScroll, restoreDeckScroll } from './card-search.js';
import { RANDOM_PACK } from './random-cards.js';
import { alternateUnlocked } from './difficulty-preference.js';
import { listingBody, RoomBrowser } from './room-list.js';
import { syncOnlineChat, chatSlot } from './online-chat.js';
import { draftStarter, loadoutStarter, STARTER_RANDOM, STARTER_RANDOM_POOL } from './draft-starters.js';
import { QuickMatch } from './quick-match.js';
// The deck editor works like solo and Tag (Discord 2026-11-13): same sorts, Deck status, split view and ATK/DEF.
// DECK_SEARCH: the key under which the deck editor's card search is remembered (card-search.js).
const DRAFT_DECK_SORTS = ['Newest', 'Default', 'Name', 'Type', 'Attribute', 'ATK', 'DEF', 'Level', 'Oldest'],
  DECK_SEARCH = 'online-draft-deck';
// How long the resize listener waits before checking the split view again.
const RESIZE_DEBOUNCE_MS = 200;
// A seat counts as connected when the Worker saw it this recently.
const SEEN_WITHIN_MS = 15000;
// How long a Worker request may take.
const REQUEST_TIMEOUT_MS = 15000;
// Pointer travel (px) that turns a press on a 2v2 slot into a drag.
const DRAG_START_PX = 8;
// A press held this long inspects an offer tile; moving more than HOLD_SLOP_PX cancels it.
const HOLD_MS = 500,
  HOLD_SLOP_PX = 14;
// Clicks this soon after a drop or a hold are the end of that gesture, not a tap.
const DROP_CLICK_GUARD_MS = 400,
  HOLD_CLICK_GUARD_MS = 700;
// Main Deck minimum of a full deck (outside the draft loop and from the third draft on).
const FULL_DECK_MIN = 40;
// Wins the goal grows by when every player votes to continue the match.
const GOAL_STEP = 3;
// EDOPro TYPE_FUSION (0x40): Fusion Monsters go to the Extra (Fusion) Deck.
const TYPE_FUSION = 64;
// Deck limits of the editor: copies of one card name, Fusion Deck size, Main Deck size.
const MAX_COPIES = 3,
  MAX_FUSION_DECK = 15,
  MAX_MAIN_DECK = 60;
const esc = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// Small helper for the buttons of this screen: data-collector="<action>" is routed to DraftUI.action().
const button = (label, action, attrs = '') => `<button data-collector="${action}" ${attrs}>${label}</button>`;
// Draft loop (rooms Worker DraftRegistry, 2026-11-13): duel → Draft Screen → boosters → deck editor → next duel.
// `draft:2` asks the Worker for loop rules; rooms of older clients keep best of three. `draft:3` (2026-11-15) also
// understands "No relics" rooms (room.noRelics), which the Worker refuses to clients below 3.
// `draft:4` (2026-11-16) builds Random Pack boosters from the room's seeds and plays second loadouts.
// `draft:5` (2026-11-26) plays 2v2 rooms: four players, two teams, one tag duel (room.size 4, collector-rules.js).
// 2v2 is a normal host option (user, 2026-11-26: "it should just be a selectable option in draft duels"); the host's
// last choice is kept in localStorage (TEAM_KEY).
// `draft:6` (2026-12-01) knows "Starter relics" rooms (room.starterRelics): when the draft starts the Worker adds each
// player's starter relic to room.relics (draft-starters.js). An older Worker ignores the option; the room then has none.
// DRAFT_PROTOCOL is sent as `draft` with every request (see the list above). localStorage keys (kept as the player's settings, keep the names):
// NO_RELICS_KEY and STARTER_KEY remember the host options "No relics" and "Starter relics", TEAM_KEY the "2v2" option.
const DRAFT_PROTOCOL = 6,
  NO_RELICS_KEY = 'ygo-draft-no-relics',
  TEAM_KEY = 'ygo-draft-2v2-host',
  STARTER_KEY = 'ygo-draft-starter-relics';
// this.duelist is this player's saved record { id, token, character, variant, name, pool, deck, draftDeck, packs, packIds, ... };
// it is kept in localStorage under this.storageKey so a closed game can reconnect to the room.
export class DraftUI extends CollectorUI {
  constructor(options) {
    super({ ...options, validateDeck: validateDraftDeck });
    this.isDraft = true;
    this.storageKey = 'ygo-draft-session-v1';
    this.python = options.backend;
    this.installHold();
    this.installSlotDrag();
    this.deckFilter = 'All';
    try {
      this.noRelics = localStorage.getItem(NO_RELICS_KEY) === '1';
      this.teamRoom = localStorage.getItem(TEAM_KEY) === '1';
      this.starterRelics = localStorage.getItem(STARTER_KEY) === '1';
    } catch {
      this.noRelics = false;
      this.teamRoom = false;
      this.starterRelics = false;
    }
    this.deckSort = savedDeckSort(DRAFT_DECK_SORTS);
    this.deckStatus = savedDeckStatus();
    if (this.deckStatus === 'Marked') this.deckStatus = 'First';
    this.deckSplit = 0;
    if (typeof window !== 'undefined') {
      let timer = 0;
      this.onResize = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (this.alive && this.mode === 'editor') this.checkDeckSplit();
        }, RESIZE_DEBOUNCE_MS);
      };
      window.addEventListener('resize', this.onResize, { passive: true });
    }
    // The Main Deck minimum grows 20 → 30 → 40 with each draft (draft-pool.mjs minDeckFor).
    this.validateDeck = (deck, pool, cards) => validateDraftDeck(deck, pool, cards, this.minDeck(), this.randomOk());
    this.backend = async (action, payload) => {
      if (action === 'collector-draft') {
        this.duelist.draftDeck = structuredClone(payload.deck);
        this.save();
        return { duelists: [this.duelist] };
      }
      throw Error('Unsupported draft operation.');
    };
  }
  // Smallest Main Deck allowed this round (the room says; 40 outside the draft loop).
  minDeck() {
    return this.room?.loop ? this.room.minDeck || FULL_DECK_MIN : FULL_DECK_MIN;
  }
  // Random Packs draw their pictures first (hat), so the pack screen's closer arrives as a promise.
  // openPacks() may return a function that closes the pack screen, or a promise of one; this keeps this.closePacks usable meanwhile.
  packCloser(result) {
    if (typeof result?.then !== 'function') return result;
    // Stands in as this.closePacks until the real closer arrives (compared by identity below).
    const wait = () => {};
    result
      .then(close => {
        if (this.closePacks === wait && typeof close === 'function') this.closePacks = close;
      })
      .catch(error => console.warn('Pack opening:', error));
    return wait;
  }
  // Random Pack cards follow the Worker's rule: one copy each, from this seat's own boosters.
  // Random Pack copies this seat may use (validateDraftDeck needs it), or null before a seat is known.
  randomOk() {
    const seat = this.seat ?? -1,
      count = this.room?.players?.[seat]?.random?.length || 0;
    return seat >= 0 ? randomAllowance(seat, count) : null;
  }
  // Second loadout (2026-11-16): unlocked like in solo and Tag (Challenge LVL 2 or LVL -1); Randomizer included.
  // Copycat starts on its Randomizer, the only loadout Draft allows for it.
  // Which loadout (0 first, 1 second) the player picked for a character; 0 while the second loadout is locked.
  variantFor(character) {
    const characterInfo = this.content.characters[character];
    return characterInfo?.alternate && alternateUnlocked(this.profile, character)
      ? (this.variants?.[character] ?? (characterInfo.copycat ? 1 : 0))
      : 0;
  }
  // Stores this.duelist in localStorage so the room can be rejoined.
  save() {
    localStorage.setItem(this.storageKey, JSON.stringify(this.duelist));
  }
  // Leaves any room and goes back to the character select, dropping the saved session and every timer.
  resetSelection() {
    this.closeHub();
    this.duelLog = null;
    this.hubInfo = null;
    clearTimeout(this.timer);
    clearInterval(this.countdown);
    this.closePacks?.();
    this.closePacks = null;
    this.game?.destroy();
    this.game = null;
    this.gameKey = null;
    this.room = null;
    this.duelist = null;
    this.draft = null;
    this.status = '';
    this.session.connected = false;
    this.session.code = '';
    localStorage.removeItem(this.storageKey);
    document.getElementById('collector-reconnect-timer')?.remove();
    document.getElementById('collector-turn-timer')?.remove();
    this.drawTurnTimer();
    this.mode = 'characters';
    this.view = { phase: 'characters' };
    this.onView(this.view);
    this.render();
  }
  // True when both (all four) players are connected: all seated and each seen by the Worker within the last 15 seconds.
  paired(room = this.room, now = Date.now() + (this.serverOffset || 0)) {
    return (
      this.session.connected &&
      room?.players.length === roomSize(room) &&
      room.seen?.every(seenAt => now - seenAt < SEEN_WITHIN_MS)
    );
  }
  // 2v2 rooms (room.size 4): your team, your partner and the other team. A 1v1 room's team is the seat.
  myTeam(room = this.room) {
    return teamOf(room, this.seat);
  }
  partnerSeat(room = this.room) {
    return room?.size === 4 ? teamSeats(room, this.myTeam(room)).find(seat => seat !== this.seat) : null;
  }
  // Relics drafted by every member of a team, without duplicates.
  teamRelics(room, team) {
    return [...new Set(teamSeats(room, team).flatMap(seat => room.relics?.[seat] || []))];
  }
  // The host's partner choice in a 2v2 lobby: one button per other seat, the current partner pressed.
  // 2v2 lobby (user, 2026-11-26): four slots, the first two always Team A and the last two Team B. Until the draft starts
  // the host drags a player from one slot to another (or taps one slot, then another); whoever is there, or the open
  // seat, takes the first slot. Everyone else sees the same slots.
  // Only the host (seat 0) of a 2v2 room can rearrange the slots, and only before the draft starts.
  canArrange(room = this.room) {
    return room?.size === 4 && room.phase === 'waiting' && this.seat === 0;
  }
  // The four 2v2 slots: Team A is slots 0-1, Team B slots 2-3. room.slots[slot] is the seat sitting in that slot (null for
  // an open seat).
  teamSlots(room, drafting) {
    const slots = room.slots || [0, 1, 2, 3],
      host = this.canArrange(room),
      pick = host ? this.slotPick : null;
    // One slot's portrait: for the host a button to tap or drag (rearranging seats), for guests a plain box.
    const card = slot => {
      const seat = slots[slot],
        player = seat == null ? null : room.players[seat],
        characterInfo = player ? this.content.characters[player.character] : null;
      const inner = `${characterInfo ? `<img src="assets/${esc(characterInfo.sprite)}" alt="${esc(characterInfo.name)}" draggable="false">` : ''}<strong>${player ? esc(player.name) : 'Open seat'}</strong><small>${player ? (room.ready?.[seat] ? 'Ready' : drafting ? 'Building deck' : 'Not ready') : ''}</small>${seat == null ? '' : this.starterSet(room, seat, host)}`;
      const classes = `tag-player-portrait draft-slot ${player ? '' : 'tag-empty'} ${seat === this.seat ? 'mine' : ''} ${pick === slot ? 'picked' : ''}`;
      return host
        ? `<button class="${classes}" data-collector="slot" data-slot="${slot}" ${player ? 'data-draggable="1"' : ''} aria-pressed="${pick === slot}">${inner}</button>`
        : `<div class="${classes}" data-slot="${slot}">${inner}</div>`;
    };
    const team = (label, slotIndexes) =>
      `<div class="draft-team-column"><h3>${label}</h3><div class="tag-room-players">${slotIndexes.map(card).join('')}</div></div>`;
    return `<div class="draft-team-slots">${team('Team A', [0, 1])}${team('Team B', [2, 3])}</div>${room.phase !== 'waiting' ? '' : `<p class="draft-team-hint">${host ? 'Drag a player to another slot to change teams.' : 'The host arranges the teams.'}</p>`}`;
  }
  // Dragging a slot card: a copy follows the pointer and the slot under it lights up. Dropping on another slot moves
  // the player there; a press without movement is a tap (action 'slot'). One listener set on the root, like installHold.
  // Called once per page root; the listener finds the current DraftUI through root.draftOwner so a new DraftUI reuses it.
  installSlotDrag() {
    const root = this.root;
    if (!root) return;
    root.draftOwner = this;
    if (root.draftSlotDrag) return;
    root.draftSlotDrag = true;
    let drag = null;
    const owner = () => root.draftOwner;
    // The team slot under the pointer.
    const target = (x, y) => document.elementFromPoint(x, y)?.closest?.('.draft-team-slots [data-slot]');
    // Ends a drag: removes the ghost and the highlight classes.
    const clear = () => {
      drag?.ghost?.remove();
      root
        .querySelectorAll('.draft-slot.drop-target,.draft-slot.dragging')
        .forEach(el => el.classList.remove('drop-target', 'dragging'));
      drag = null;
    };
    root.addEventListener('pointerdown', e => {
      const el = e.target.closest?.('[data-draggable][data-slot]');
      if (!el || e.button !== 0 || !owner()?.alive || !owner().canArrange()) return;
      drag = { el, from: +el.dataset.slot, x: e.clientX, y: e.clientY, ghost: null };
    });
    root.addEventListener(
      'pointermove',
      e => {
        if (!drag) return;
        if (!drag.ghost) {
          if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_START_PX) return;
          const box = drag.el.getBoundingClientRect();
          drag.ghost = drag.el.cloneNode(true);
          Object.assign(drag.ghost.style, {
            position: 'fixed',
            left: box.left + 'px',
            top: box.top + 'px',
            width: box.width + 'px',
            height: box.height + 'px',
            pointerEvents: 'none',
            opacity: '.85',
            zIndex: 1000,
            margin: 0
          });
          drag.ghost.classList.add('draft-slot-ghost');
          drag.dx = e.clientX - box.left;
          drag.dy = e.clientY - box.top;
          document.body.append(drag.ghost);
          drag.el.classList.add('dragging');
        }
        drag.ghost.style.left = e.clientX - drag.dx + 'px';
        drag.ghost.style.top = e.clientY - drag.dy + 'px';
        const over = target(e.clientX, e.clientY);
        root
          .querySelectorAll('.draft-slot.drop-target')
          .forEach(el => el !== over && el.classList.remove('drop-target'));
        if (over && over !== drag.el) over.classList.add('drop-target');
      },
      { passive: true }
    );
    root.addEventListener('pointerup', e => {
      if (!drag) return;
      const dragged = !!drag.ghost,
        from = drag.from,
        over = dragged ? target(e.clientX, e.clientY) : null;
      clear();
      if (!dragged) return;
      const ui = owner();
      ui.droppedAt = Date.now();
      ui.slotPick = null;
      const to = over ? +over.dataset.slot : -1;
      if (to >= 0 && to !== from)
        ui.enqueue(() => ui.action('move-slot', { dataset: { from: String(from), to: String(to) } }));
      else ui.render();
    });
    root.addEventListener('pointercancel', clear);
    // The portrait is an <img>: the browser's own image drag would cancel the pointer events after the first move.
    root.addEventListener('dragstart', e => {
      if (e.target.closest?.('.draft-team-slots')) e.preventDefault();
    });
  }
  // How a seat reads from here: you, your partner, or an opponent (by name in 2v2).
  // Who `seat` is.
  who(seat, room = this.room) {
    if (seat === this.seat) return 'You';
    if (room?.size !== 4) return 'Your opponent';
    return (teamOf(room, seat) === this.myTeam(room) ? 'Your partner' : room.players[seat]?.name) || 'An opponent';
  }
  // Starts or resumes: reads the saved duelist, asks the Worker (poll) whether the room still exists and rebuilds the screen.
  // A 400 answer means the room is gone; other errors show the Retry screen (a 426 means the client is too old).
  async initialize() {
    const config = await fetch('./multiplayer-config.json').then(response => response.json());
    this.endpoint = config.signalingUrl.replace(/\/$/, '');
    const raw = localStorage.getItem(this.storageKey);
    if (!raw) {
      this.resetSelection();
      return;
    }
    try {
      this.duelist = JSON.parse(raw);
    } catch {
      this.resetSelection();
      return;
    }
    this.restoring = true;
    try {
      const result = await this.api('poll');
      if (!result.room || result.room.phase === 'complete' || result.room.cancelled) {
        this.resetSelection();
        return;
      }
      await this.accept(result);
      this.schedule();
    } catch (error) {
      if (error.status === 400) {
        this.resetSelection();
        return;
      }
      this.mode = 'reconnect';
      this.status = error.status === 426 ? error.message : 'Unable to check your saved room. Retry when connected.';
      this.render();
    } finally {
      this.restoring = false;
    }
  }
  // POST to <rooms Worker>/v2/draft/<op> with the duelist's id and token, the game version, net 3 and the draft protocol. BigInt values are
  // sent as { __bigint }. Returns the JSON answer; errors carry .status.
  async api(op, body = {}) {
    const response = await fetch(`${this.endpoint}/v2/draft/${op}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(
        {
          id: this.duelist.id,
          token: this.duelist.token,
          version: roomVersion(replayVersion),
          net: 3,
          draft: DRAFT_PROTOCOL,
          ...(this.sleeve ? { sleeve: this.sleeve() } : {}),
          ...body
        },
        (_, v) => (typeof v === 'bigint' ? { __bigint: String(v) } : v)
      ),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    const result = await response.json();
    if (!response.ok) {
      const error = Error(result.error || 'Draft service unavailable.');
      error.status = response.status;
      throw error;
    }
    return result;
  }
  // Merges the Worker's copy of this player's record (pool, packs, ...) into this.duelist and saves it.
  async sync(result) {
    this.duelist = { ...this.duelist, ...result.record };
    await this.addRandomCards(result);
    this.data = { duelists: [this.duelist] };
    this.save();
  }
  // Random Pack boosters (2026-11-16): the Worker sends seeds only. Both players' cards are built here from the room's
  // seeds (random_cards.draft_cards), the same way on both devices, then join this player's pool and packs.
  async addRandomCards(result) {
    const room = result.room,
      seat = result.seat,
      players = room?.players || [];
    if (!room || seat == null || seat < 0 || !players.some(player => player.random?.length)) return;
    const seeds = players.map(player => player.random || []),
      key = JSON.stringify(seeds);
    if (this.randomKey !== key) {
      const built = await this.python('draft-random-cards', { players: seeds });
      this.randomCards?.add?.(built.cards);
      this.randomBuilt = built.boosters;
      this.randomKey = key;
      this.cardIndex = null;
      this.randomCards?.draw?.(built.cards.map(entry => entry.card.id));
    }
    const mine = this.randomBuilt?.[seat] || [];
    if (!mine.length) return;
    // Newest cards stay last in the pool (deck sort "Newest"): random boosters from the latest pick go after the
    // newest real boosters only when that pick was a Random Pack.
    const ids = this.duelist.packIds || [],
      packs = (this.duelist.packs || []).map(pack => [...pack]),
      fresh = ids.filter(id => id === RANDOM_PACK.id).length;
    let randomIndex = mine.length - fresh;
    ids.forEach((id, i) => {
      if (id === RANDOM_PACK.id) packs[i] = mine[randomIndex++] || [];
    });
    const allRandom = mine.flat(),
      pool = result.record.pool || [];
    if (fresh) {
      this.duelist.pool = [...pool, ...allRandom];
    } else {
      const newest = packs.flat().length;
      this.duelist.pool = [...pool.slice(0, pool.length - newest), ...allRandom, ...pool.slice(pool.length - newest)];
    }
    this.duelist.packs = packs;
  }
  // Each draft round has its own boosters, so "already opened" is remembered per round.
  // Key for "boosters of this round already opened".
  packsKey(room = this.room) {
    return room.loop ? `${room.code}:${room.round || 0}` : room.code;
  }
  // Relic scripts for the duel (draft_relics.duel_setup), built the same way on both clients from the room. clock: Ominous
  // Clock's turns from the room's earlier duels (collector-rules.js draftClockTurns, Discord Dec 10).
  // A 2v2 team plays both partners' relics together (once each, as in Tag), with both decks as its cards.
  async duelSetup(room) {
    if (!room.loop || !room.relics?.some(relics => relics.length)) return {};
    if (room.size === 4) {
      const order = duelOrder(room);
      return await this.python('draft-duel-setup', {
        relics: order.map(seats => this.teamRelics(room, teamOf(room, seats[0]))),
        characters: order.map(seats => room.players[seats[0]].character),
        decks: order.map(seats => ({
          main: seats.flatMap(i => room.decks[i].main || []),
          extra: seats.flatMap(i => room.decks[i].extra || [])
        })),
        clock: order.map(seats => draftClockTurns(room, seats)),
        seed: room.seed
      });
    }
    const order = [room.first, 1 - room.first];
    return await this.python('draft-duel-setup', {
      relics: order.map(i => room.relics[i]),
      characters: order.map(i => room.players[i].character),
      decks: order.map(i => room.decks[i]),
      clock: order.map(i => draftClockTurns(room, [i])),
      seed: room.seed
    });
  }
  // This side's relics for the duel screen (a 2v2 team shares both partners').
  duelRelics(room) {
    return room.loop
      ? room.size === 4
        ? this.teamRelics(room, this.myTeam(room))
        : [...(room.relics?.[this.seat] || [])]
      : [];
  }
  // The opponent's drafted relics show in the duel like curses (user, 2026-11-14).
  opponentRelics(room) {
    return room.loop
      ? room.size === 4
        ? this.teamRelics(room, 1 - this.myTeam(room))
        : [...(room.relics?.[1 - this.seat] || [])]
      : [];
  }
  // Handles every Worker answer { room, seat, record, now }: stores the room, links the hub, and shows the screen that fits room.phase.
  // result.now is the Worker clock, used (serverOffset) to judge who is connected.
  async accept(result) {
    if (!this.alive) return;
    if (
      !result.record?.room ||
      !result.room ||
      result.room.cancelled ||
      (result.room.phase === 'complete' && result.room.players.length !== roomSize(result.room))
    ) {
      this.resetSelection();
      return;
    }
    this.hydrate(result);
    this.serverOffset = result.now - Date.now();
    this.session.connected = true;
    this.status = '';
    const phase = result.room.phase;
    if (phase === 'siding' && !this.paired(result.room, result.now)) {
      await this.sync(result);
      this.room = result.room;
      this.seat = result.seat;
      this.connectHub();
      this.closePacks?.();
      this.closePacks = null;
      this.shown = -1;
      this.mode = 'paused';
      this.view = { phase: 'paused' };
      this.onView(this.view);
      this.updateReconnectTimer();
      this.render();
      return;
    }
    if (phase === 'picking' || phase === 'decided') {
      await this.sync(result);
      const round = result.room.round;
      this.room = result.room;
      this.seat = result.seat;
      this.closePacks?.();
      this.closePacks = null;
      this.game?.destroy();
      this.game = null;
      this.connectHub();
      this.session.code = this.room.code;
      this.updateReconnectTimer();
      if (phase === 'picking' && this.pickRound !== round) {
        this.pickRound = round;
        this.choice = {};
      }
      this.mode = phase;
      this.view = { phase };
      this.onView(this.view);
      this.render();
      return;
    }
    if (phase === 'drafting' && this.mode === 'editor') {
      await this.sync(result);
      this.room = result.room;
      this.seat = result.seat;
      this.connectHub();
      return;
    }
    if (phase === 'drafting') {
      await this.sync(result);
      this.room = result.room;
      this.seat = result.seat;
      this.game?.destroy();
      this.game = null;
      this.connectHub();
      this.serverOffset = result.now - Date.now();
      this.session.connected = true;
      this.session.code = this.room.code;
      this.updateReconnectTimer();
      this.mode = 'waiting';
      this.view = { phase: 'drafting' };
      this.onView(this.view);
      this.render();
      if (!this.room.ready?.[this.seat] && !this.closePacks) {
        if (this.duelist.packsFinishedRoom === this.packsKey()) await this.action('edit');
        else await this.action('packs');
      }
      return;
    }
    if (phase === 'complete') {
      await this.sync(result);
      this.room = result.room;
      this.seat = result.seat;
      this.closeHub();
      this.game?.destroy();
      this.game = null;
      this.mode = 'result';
      this.view = { phase: 'complete' };
      this.onView(this.view);
      this.onResult?.(this.room.winner === this.myTeam());
      this.render();
      return;
    }
    await super.accept(result);
  }
  // Wraps a screen body in the page frame with the Back button and chat slot.
  page(body) {
    this.root.innerHTML = `<div class="collector-page draft-pvp"><header><h1>Draft Duels</h1>${chatSlot()}${button('Back', 'back')}</header><div class="collector-content">${this.status ? `<p role="status">${esc(this.status)}</p>` : ''}${body}</div></div>`;
  }
  // Draft Screen tiles show art and a name only, like the shop: hover for a tooltip, hold or right-click for details.
  relicTip(key) {
    const relic = this.content.artifacts[key];
    return relic ? `${relic[0]}: ${relic[2] || ''}` : key;
  }
  // Opens the relic card window.
  inspectRelic(key) {
    if (this.content.artifacts[key]) this.dialog('', relicCard(this.content, key));
  }
  // Opens details of a relic or pack offer.
  inspectOffer(kind, value) {
    if (kind === 'relic') this.inspectRelic(value);
    else if (this.inspectPack) this.inspectPack(value);
    else this.dialog(this.content.packs.find(pack => pack.id === value)?.name || value, '');
  }
  // One listener set on the root: a 500 ms press (or right-click) inspects; the tap that ends a hold does not select.
  installHold() {
    const root = this.root;
    if (!root) return;
    root.draftOwner = this;
    if (root.draftHold) return;
    root.draftHold = true;
    let hold = null;
    // The offer tile under the pointer, only while this room is picking.
    const owner = () => root.draftOwner,
      target = e => (owner()?.alive && owner().mode === 'picking' ? e.target?.closest?.('[data-draft-inspect]') : null);
    // Drops a pending hold (its timer) before it inspects anything.
    const cancel = () => {
      if (hold) {
        clearTimeout(hold.timer);
        hold = null;
      }
    };
    root.addEventListener(
      'pointerdown',
      e => {
        cancel();
        const el = target(e);
        if (!el || e.button !== 0) return;
        const x = e.clientX,
          y = e.clientY;
        hold = {
          x,
          y,
          timer: setTimeout(() => {
            hold = null;
            const ui = owner();
            ui.heldAt = Date.now();
            ui.inspectOffer(el.dataset.kind, el.dataset.draftInspect);
          }, HOLD_MS)
        };
      },
      true
    );
    root.addEventListener(
      'pointermove',
      e => {
        if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_SLOP_PX) cancel();
      },
      { capture: true, passive: true }
    );
    for (const type of ['pointerup', 'pointercancel', 'scroll'])
      root.addEventListener(type, cancel, { capture: true, passive: true });
    root.addEventListener('contextmenu', e => {
      const el = target(e);
      if (!el) return;
      e.preventDefault();
      cancel();
      const ui = owner();
      ui.heldAt = Date.now();
      ui.inspectOffer(el.dataset.kind, el.dataset.draftInspect);
    });
  }
  // Small relic button; tapping inspects it.
  relicIcon(key) {
    const relic = this.content.artifacts[key],
      info = this.content.artifactInfo[key];
    return relic
      ? `<button class="draft-owned-relic" data-collector="inspect-relic" data-relic="${esc(key)}" title="${esc(this.relicTip(key))}" aria-label="${esc(relic[0])}">${relicArtwork(relicImage(info?.art))}</button>`
      : '';
  }
  // The relics a seat drafted so far.
  relicIcons(seat) {
    return (this.room.relics?.[seat] || []).map(key => this.relicIcon(key)).join('');
  }
  // Starter relics rooms (2026-12-01): the relic a loadout brings (draft-starters.js), shown before the draft starts; then
  // the Worker's room.starters (Ryou Bakura's random one is drawn there). A random starter shows as "?".
  // The starter relic key for a character and loadout, or null.
  starterKey(character, variant = 0) {
    const characterInfo = this.content.characters[character];
    return characterInfo
      ? draftStarter(character, variant === 1 ? 1 : 0, loadoutStarter(characterInfo, variant === 1 ? 1 : 0))
      : null;
  }
  // The starter relic of a seat: the Worker's room.starters once set, else the character's own.
  seatStarter(room, seat) {
    const player = room.players[seat];
    return room.starters?.[seat] ?? (player ? this.starterKey(player.character, player.variant) : null);
  }
  // still: inside a host's 2v2 slot button, where a nested button would break the slot, so a plain picture with its tooltip.
  starterIcon(key, still = false) {
    if (!key) return '';
    if (still) {
      const relic = this.content.artifacts[key],
        tip = relic ? this.relicTip(key) : 'Random starter relic';
      return `<span class="draft-owned-relic ${relic ? '' : 'draft-starter-random'}" title="${esc(tip)}">${relic ? relicArtwork(relicImage(this.content.artifactInfo[key]?.art)) : '<b>?</b>'}</span>`;
    }
    return key === STARTER_RANDOM
      ? '<button class="draft-owned-relic draft-starter-random" data-collector="starter-random" title="Random starter relic" aria-label="Random starter relic"><b>?</b></button>'
      : this.relicIcon(key);
  }
  // The seat's starter relic shown in the lobby, when the room has Starter relics.
  starterSet(room, seat, still = false) {
    return room.starterRelics && room.players[seat]
      ? `<span class="draft-relic-set draft-starter-set">${this.starterIcon(this.seatStarter(room, seat), still)}</span>`
      : '';
  }
  // Score, goal and both players' relics in one compact strip.
  // Each player's name and relics sit in one framed block, yours gold and your opponent's red, so a long row of relics
  // never reads as the other player's (Nori, Discord 2026-11-21).
  // A 2v2 room shows each team as one block: both names, then each partner's relics.
  standing() {
    const room = this.room,
      me = this.seat,
      name = seat => esc(room.players[seat]?.name || ''),
      side = (seat, who) =>
        `<div class="draft-side ${who}"><b>${name(seat)}</b><span class="draft-relic-set">${this.relicIcons(seat)}</span></div>`;
    if (room.size === 4) {
      const mine = this.myTeam(room),
        team = (team, who) =>
          `<div class="draft-side ${who}">${teamSeats(room, team)
            .map(seat => `<b>${name(seat)}</b><span class="draft-relic-set">${this.relicIcons(seat)}</span>`)
            .join('')}</div>`;
      return `<div class="draft-standing draft-team-standing">${team(mine, 'mine')}<span class="draft-score">${room.score[mine]} – ${room.score[1 - mine]}</span>${team(1 - mine, 'theirs')}<span class="draft-goal">First to ${room.target} wins</span></div>`;
    }
    return `<div class="draft-standing">${side(me, 'mine')}<span class="draft-score">${room.score[me]} – ${room.score[1 - me]}</span>${side(1 - me, 'theirs')}<span class="draft-goal">First to ${room.target} wins</span></div>`;
  }
  // Your current deck, read-only, while you pick a relic and pack or wait for your opponent (Nori, Discord 2026-11-21).
  hasDeck() {
    const deck = this.duelist?.draftDeck || this.duelist?.deck;
    return !!(deck?.main?.length || deck?.extra?.length);
  }
  // Read-only window of the current deck.
  viewDeck() {
    const deck = this.duelist?.draftDeck || this.duelist?.deck || { main: [], extra: [] },
      grid = ids =>
        `<div class="cardgrid opponent-deck-grid">${ids.map(id => `<button class="cardbtn" data-inspect="${id}" aria-label="${esc(this.cardById(id)?.name || '')}"><img src="${this.image(id)}" alt="" loading="lazy"></button>`).join('')}</div>`;
    this.dialog(
      'Your deck',
      `${grid(deck.main || [])}${deck.extra?.length ? `<h3>Extra Deck</h3>${grid(deck.extra)}` : ''}`
    );
  }
  // The pick screen: relic offers and pack offers (up to one of each, only the pack in a No relics room). The Worker's room.pickOrder says who picks; room.picks[seat] holds each seat's choice.
  pickingMarkup() {
    const room = this.room,
      me = this.seat,
      offer = room.offer,
      picks = room.picks,
      turn = room.pickOrder.find(seat => !picks[seat]),
      mine = turn === me,
      choice = this.choice || {};
    // Who already picked offer i of `kind`, as its tile label ('Your pick', 'Partner’s pick' ...), or ''.
    const owner = (kind, i) => {
      const seat = picks.findIndex(pick => pick?.[kind] === i);
      return seat < 0
        ? ''
        : seat === me
          ? 'Your pick'
          : room.size === 4
            ? teamOf(room, seat) === this.myTeam(room)
              ? 'Partner’s pick'
              : `${room.players[seat]?.name || 'Opponent'}’s pick`
            : 'Opponent’s pick';
    };
    // One offer tile (relic or pack) with its pick label; data-draft-inspect lets a hold inspect it.
    const tile = (kind, i, value, art, name, tip) => {
      const pickedBy = owner(kind, i),
        chosen = choice[kind] === i;
      return `<button data-collector="choose-${kind}" data-index="${i}" data-kind="${kind}" data-draft-inspect="${esc(value)}" class="draft-offer ${chosen ? 'selected' : ''} ${pickedBy ? 'taken' : ''}" title="${esc(tip)}" aria-pressed="${chosen}" ${!mine || pickedBy ? 'disabled' : ''}>${art}<b>${esc(name)}</b>${pickedBy ? `<em class="draft-pick-owner">${pickedBy}</em>` : ''}</button>`;
    };
    const relic = (key, i) => {
      const relic = this.content.artifacts[key],
        info = this.content.artifactInfo[key];
      return tile('relic', i, key, relicArtwork(relicImage(info?.art)), relic?.[0] || key, this.relicTip(key));
    };
    const pack = (id, i) => {
      const packInfo = id === RANDOM_PACK.id ? RANDOM_PACK : this.content.packs.find(candidate => candidate.id === id);
      return tile(
        'pack',
        i,
        id,
        `<img src="assets/packs/${esc(id)}.jpg${id === 'DRAFT-DARTZ' ? '?v=dartz-cover-20261020' : ''}" alt="">`,
        packInfo?.name || id,
        packInfo?.name || id
      );
    };
    const label =
        room.size === 4
          ? mine
            ? 'Confirm'
            : turn === undefined
              ? 'Everyone has picked'
              : `${this.who(turn)} is picking…`
          : picks[me]
            ? 'Waiting for your opponent…'
            : mine
              ? 'Confirm'
              : 'Opponent is picking…',
      noRelics = !!room.noRelics;
    return `<section class="draft-pick-screen"><div class="draft-pick-head"><h2>Draft ${room.round}</h2>${this.standing()}<span class="draft-min"><span>First to ${room.target} wins</span> · <span>Deck ${Math.min(FULL_DECK_MIN, 20 + 10 * room.round)}+</span>${noRelics ? ' · <span>No relics</span>' : ''}</span>${this.hasDeck() ? button('View deck', 'view-deck', 'class="draft-view-deck"') : ''}</div><div class="draft-offers">${noRelics ? '' : `<div class="draft-offer-group"><h3>Relics</h3><div class="draft-offer-row">${offer.relics.map(relic).join('')}</div></div>`}<div class="draft-offer-group"><h3>Character packs</h3><div class="draft-offer-row">${offer.packs.map(pack).join('')}</div></div></div>${button(label, 'confirm-pick', `class="draft-confirm start-run" ${!mine || (!noRelics && choice.relic === undefined) || choice.pack === undefined || !this.paired() ? 'disabled' : ''}`)}</section>`;
  }
  // The match is decided: shows who won and the continue vote (room.continueVotes).
  decidedMarkup() {
    const room = this.room,
      won = room.winner === this.myTeam(room),
      votes = room.continueVotes || [],
      voted = votes[this.seat] === true;
    if (room.size === 4) {
      const waiting = room.players.map((_, i) => i).filter(i => i !== this.seat && votes[i] !== true).length;
      return `<section class="collector-result draft-decided ${won ? 'triumph' : ''}"><h2>${won ? 'Match won!' : 'Match lost'}</h2>${this.standing()}<p>${won ? 'Your team' : 'The other team'} reached ${room.target} wins first.</p><p>Keep playing? If all four agree, the goal becomes ${room.target + GOAL_STEP} wins and the drafts go on.</p><p role="status">${voted ? (waiting ? `You want to continue. Waiting for ${waiting} more…` : '') : votes.some(vote => vote === true) ? 'Someone wants to continue!' : ''}</p>${button(voted ? 'Waiting…' : `Continue to ${room.target + GOAL_STEP} wins`, 'continue-match', `class="start-run" ${voted || !this.paired() ? 'disabled' : ''}`)}${button('End match', 'end-match')}</section>`;
    }
    return `<section class="collector-result draft-decided ${won ? 'triumph' : ''}"><h2>${won ? 'Match won!' : 'Match lost'}</h2>${this.standing()}<p>${won ? 'You' : 'Your opponent'} reached ${room.target} wins first.</p><p>Keep playing? If you both agree, the goal becomes ${room.target + GOAL_STEP} wins and the drafts go on.</p><p role="status">${voted ? 'You want to continue. Waiting for your opponent…' : votes[1 - this.seat] ? 'Your opponent wants to continue!' : ''}</p>${button(voted ? 'Waiting…' : `Continue to ${room.target + GOAL_STEP} wins`, 'continue-match', `class="start-run" ${voted || !this.paired() ? 'disabled' : ''}`)}${button('End match', 'end-match')}</section>`;
  }
  // Draws the screen for this.mode. Modes not handled here (characters aside) fall through to CollectorUI.render().
  render() {
    syncOnlineChat(this);
    if (!this.alive || this.mode === 'duel') return;
    document.querySelectorAll('.duel-portrait-timer').forEach(el => el.remove());
    clearDuelEmotes();
    if (this.mode === 'characters') {
      this.selectedCharacter ??= this.content.playable[0];
      this.root.innerHTML = draftCharacterSelect(this.content, this.selectedCharacter, this.image, this.profile, {
        noRelics: this.noRelics,
        teamRoom: !!this.teamRoom,
        starterRelics: !!this.starterRelics,
        starter: this.starterIcon(this.starterKey(this.selectedCharacter, this.variantFor(this.selectedCharacter))),
        variant: this.variantFor(this.selectedCharacter),
        unlocked: alternateUnlocked(this.profile, this.selectedCharacter)
      });
      return;
    }
    if (this.mode === 'picking') {
      this.page(this.pickingMarkup());
      return;
    }
    if (this.mode === 'editor' && this.duelist) {
      this.renderEditor();
      return;
    }
    // Reaching the goal wins the match and unlocks the Gaia The Fierce Knight sleeve (sleeves.js); marking twice changes nothing.
    if ((this.mode === 'decided' || this.mode === 'result') && this.room.winner === this.myTeam())
      document.dispatchEvent(new CustomEvent('sleeve-mark', { detail: 'draft' }));
    if (this.mode === 'decided') {
      this.page(this.decidedMarkup());
      return;
    }
    if (this.mode === 'waiting') {
      const room = this.room,
        ready = !!room.ready?.[this.seat],
        drafting = room.phase === 'drafting',
        size = roomSize(room);
      // A 2v2 room shows its four slots instead (teamSlots).
      const seats = this.seat === 1 ? [1, 0] : [0, 1];
      this.page(
        `<section class="tag-room collector-room${size === 4 ? ' draft-team-room' : ''}"><div class="tag-room-heading"><div><small>ROOM CODE</small>${roomCodeControl(room.code)}</div><h2>${room.players.length} / ${size} players</h2></div>${room.loop && room.game > 0 ? this.standing() : ''}${
          size === 4
            ? this.teamSlots(room, drafting)
            : `<div class="tag-room-players">${seats
                .map(i => {
                  const player = room.players[i],
                    characterInfo = player ? this.content.characters[player.character] : null;
                  return `<div class="tag-player-portrait ${player ? '' : 'tag-empty'}">${characterInfo ? `<img src="assets/${esc(characterInfo.sprite)}" alt="${esc(characterInfo.name)}">` : ''}<strong>${player ? esc(player.name) : 'Waiting for opponent'}</strong><small>${player ? (room.ready?.[i] ? 'Ready' : drafting ? 'Building deck' : 'Not ready') : ''}</small>${this.starterSet(room, i)}</div>`;
                })
                .join('')}</div>`
        }${room.noRelics ? '<p class="draft-no-relics-note"><strong>No relics</strong> · Every duel in this room is played without relics.</p>' : ''}${room.starterRelics ? '<p class="draft-no-relics-note"><strong>Starter relics</strong> · Each player also plays their duelist’s starter relic.</p>' : this.starterMissing === room.code ? '<p class="draft-no-relics-note">Starter relics are not available yet. This room plays without them.</p>' : ''}<p>${drafting ? `Open your boosters and build your deck (at least ${this.minDeck()} cards).` : size === 4 ? 'All four players must be ready to open boosters.' : 'Both players must be ready to open boosters.'}</p><div class="draft-room-actions">${drafting ? button('Open boosters', 'packs', ready ? 'disabled' : '') + button('Edit deck', 'edit', ready ? 'disabled' : '') : ''}${(ready || !drafting) && this.hasDeck() ? button('View deck', 'view-deck') : ''}${button(ready ? 'Ready — waiting…' : drafting ? 'Ready for Duel' : 'Ready', drafting ? 'ready-draft' : 'open-ready', ready || !this.paired() ? 'disabled' : '')}${button(room.loop && room.game > 0 ? 'Leave match' : 'Cancel room', 'leave')}</div></section>`
      );
      return;
    }
    if (this.mode === 'result') {
      const room = this.room,
        loop = room.loop,
        won = room.winner === this.myTeam(room);
      this.page(
        `<section class="collector-result ${won ? 'triumph' : ''}"><h2>${room.winner == null ? 'Match ended' : won ? 'Match won!' : 'Match lost'}</h2><p>${room.score.join(' – ')}${loop ? ` · First to ${room.target} wins` : ''}</p><p>${esc(loop && room.ended && room.ended !== 'Match ended' ? room.ended : room.reason)}</p>${button('New draft', 'new-draft')}${button('Return to menu', 'exit-now')}</section>`
      );
      return;
    }
    if (this.mode === 'siding') {
      this.page(
        `<section class="tag-join-screen"><h2>Game complete</h2><p>Match score: ${this.room.score.join(' – ')}</p><p>Your deck stays unchanged. ${this.room.chooser === this.seat ? 'You' : 'Your opponent'} will go first.</p>${button(this.room.ready[this.seat] ? 'Waiting for opponent…' : 'Next duel', 'next', this.room.ready[this.seat] ? 'disabled' : '')}</section>`
      );
      return;
    }
    if (this.mode === 'home') {
      this.resetSelection();
      return;
    }
    if (this.mode === 'reconnect') {
      this.page(
        `<p>${esc(this.status)}</p>${button('Retry reconnect', 'retry-reconnect')}${button('Back to characters', 'forget-session')}`
      );
      return;
    }
    if (this.mode === 'paused') {
      this.page(
        `<section class="tag-join-screen"><h2>Waiting for opponent</h2><p>Your draft is saved. Play resumes when both players reconnect.</p></section>`
      );
      return;
    }
    super.render();
    const title = this.root.querySelector('header h1');
    if (title) title.textContent = 'Draft Duels';
    this.root.querySelector('[data-collector="help"]')?.remove();
  }
  // Quick Match driver. The ticket registers a new Draft duelist once, like Host and Join; host and join are their calls,
  // unlisted, with the queue's room settings. A room nobody reached is left and the character select comes back.
  startQuickMatch(character) {
    this.quick?.cancel();
    let ready = null;
    this.quick = new QuickMatch({
      mode: 'draft',
      attr: 'data-collector',
      dialog: (title, html) => this.dialog(title, html),
      endpoint: async () => this.endpoint,
      ticket: () =>
        this.queued(async () => {
          if (this.room && this.room.phase !== 'complete') throw Error('Finish your active match first.');
          if (!ready || ready !== this.duelist) {
            this.duelist = {
              id: crypto.randomUUID(),
              token: crypto.randomUUID() + crypto.randomUUID(),
              character,
              variant: this.variantFor(character),
              name: this.content.characters[character].name,
              pool: [],
              deck: { main: [], side: [], extra: [] }
            };
            this.save();
            await this.sync(await this.api('register', { duelist: this.duelist }));
            ready = this.duelist;
          }
          return {
            id: this.duelist.id,
            name: this.duelist.name,
            character,
            size: this.teamRoom ? 4 : 2,
            noRelics: !!this.noRelics,
            starterRelics: !!this.starterRelics && !this.noRelics,
            version: roomVersion(replayVersion)
          };
        }),
      nameOf: player => this.content.characters[player.character]?.name || player.name || '',
      portrait: player => {
        const characterInfo = this.content.characters[player.character];
        return characterInfo ? `<img src="assets/${characterInfo.sprite}" alt="">` : '';
      },
      host: settings =>
        this.queued(async () => {
          const starters = !!settings.starterRelics && !settings.noRelics;
          ready = null;
          await this.accept(
            await this.api('host', {
              ...(settings.noRelics ? { noRelics: true } : {}),
              ...(starters ? { starterRelics: true } : {}),
              ...(settings.size === 4 ? { size: 4 } : {})
            })
          );
          this.starterMissing = starters && this.room && !this.room.starterRelics ? this.room.code : null;
          if (this.starterMissing) this.render();
          this.schedule();
          return this.room?.code;
        }),
      join: code =>
        this.queued(async () => {
          ready = null;
          await this.accept(await this.api('join', { code }));
          this.schedule();
        }),
      arrived: () => !!this.room && this.room.players?.length >= roomSize(this.room),
      // A joiner sees the host (seat 0) live on the match hub (dead rooms, Dec 10).
      hostHere: () => !!this.room && this.hubInfo?.code === this.room.code && !!this.hubInfo.online?.[0],
      abandon: () =>
        this.queued(async () => {
          if (this.room?.phase === 'waiting') await this.api('leave');
          ready = null;
          this.resetSelection();
        })
    });
    this.quick.start();
  }
  // Closes the pack screen and the resize listener on top of CollectorUI.destroy().
  destroy() {
    super.destroy();
    this.closePacks?.();
    this.closePacks = null;
    if (this.onResize) window.removeEventListener('resize', this.onResize);
  }
  // Deck as pool indices (the pool can hold several copies of one card); the saved deck stays card IDs.
  // this.picked: pool indexes in the deck.
  pickedFromDeck() {
    const deck = this.duelist.draftDeck || this.duelist.deck || { main: [], extra: [] },
      used = new Set(),
      picked = [];
    for (const id of [...(deck.main || []), ...(deck.extra || [])]) {
      const index = this.duelist.pool.findIndex((poolId, poolIndex) => poolId === id && !used.has(poolIndex));
      if (index >= 0) {
        used.add(index);
        picked.push(index);
      }
    }
    return picked;
  }
  // Converts this.picked into a deck object. Fusion Monsters (TYPE_FUSION) go to the Extra Deck.
  deckFromPicked() {
    const pool = this.duelist.pool,
      card = id => this.cardById(id),
      ids = this.picked.map(i => pool[i]);
    return {
      main: ids.filter(id => !(card(id)?.data.type & TYPE_FUSION)),
      side: [],
      extra: ids.filter(id => card(id)?.data.type & TYPE_FUSION)
    };
  }
  // Card lookup by id (index built on first use).
  cardById(id) {
    this.cardIndex ??= new Map(this.content.cards.map(card => [card.id, card]));
    return this.cardIndex.get(id);
  }
  // The "run" object the shared deck editor expects: the pool, the relics in play, and where this round's new cards start (for the NEW marker).
  deckRun() {
    const pool = this.duelist.pool,
      room = this.room,
      fresh = room?.loop && room.round > 0 ? pool.length - (this.duelist.packs || []).flat().length : pool.length;
    return { pool, artifacts: this.duelRelics(room || {}), curses: [], challenge_level: 0, new_cards_from: fresh };
  }
  // Redraws the editor when the window width crosses the split-view threshold.
  checkDeckSplit() {
    if (updateDeckSplit(this, this.root.querySelector('.draft-online-scroll'))) this.renderEditor();
  }
  // The deck editor between duels (shared pieces in deck-editor-view.js).
  renderEditor() {
    const pool = this.duelist.pool,
      picked = (this.picked ||= this.pickedFromDeck()),
      run = this.deckRun(),
      info = this.content.artifactInfo,
      lookup = id => this.cardById(id),
      min = this.minDeck();
    const main = picked.filter(i => !(lookup(pool[i])?.data.type & TYPE_FUSION)).length,
      extra = picked.length - main,
      ok = this.validateDeck(this.deckFromPicked(), pool, this.content.cards).length === 0;
    const order = deckOrder(this, { pool, selected: picked, lookup, run, info, searchKey: DECK_SEARCH }),
      inDeck = new Set(picked);
    // One deck editor tile for pool index i.
    const cardMarkup = i =>
      deckCardButton({
        id: pool[i],
        index: i,
        card: lookup(pool[i]),
        run,
        info,
        image: this.image,
        selected: inDeck.has(i),
        attrs: 'data-collector="toggle"'
      });
    const scroller = this.root.querySelector('.draft-online-scroll'),
      keep = scroller ? saveDeckScroll(scroller) : null;
    this.root.innerHTML = `<div class="page draft-deck-page"><header><h2>Draft Duels</h2>${chatSlot()}<div class="tools">${button('Back', 'back')}</div></header><div class="scroll draft-scroll draft-online-scroll"><div class="draft-summary"><div><p class="draft-count">${main} / ${min}+ minimum main ${deckKindsMarkup(picked.map(i => Number(lookup(pool[i])?.data.type)).filter(type => !(type & TYPE_FUSION)))} · ${extraDeckMarkup(extra)} · Maximum three copies.${/* 50K survey, Dec 10: Attribute/Type counts as in solo */ deckTraitsLine(picked.map(i => lookup(pool[i])).filter(card => card && !(card.data.type & TYPE_FUSION)))}</p><p class="draft-inspect-help">Tap to select · Hold to inspect</p>${this.room?.relics?.[this.seat]?.length ? `<div class="draft-editor-relics draft-relic-set">${this.relicIcons(this.seat)}</div>` : ''}</div><button class="tag-choose-opponent draft-next deck-count-arrow" data-collector="ready-draft" ${ok && this.paired() ? '' : 'disabled'} aria-label="${main}/${min}+ main deck cards — Ready for Duel"><span><span class="tag-next-label"><strong>${main}/${min}+</strong></span></span></button></div>${deckToolbar(this, { searchKey: DECK_SEARCH, sorts: DRAFT_DECK_SORTS, idPrefix: 'draft-online', action: (label, name, attrs) => button(label, name, attrs) })}${deckCardsArea(this, order, picked, cardMarkup, { run: { ...run, card_mods: undefined }, attr: 'data-index', extra: 'data-collector="toggle"' })}</div></div>`;
    if (keep) restoreDeckScroll(this.root.querySelector('.draft-online-scroll'), keep);
    wireDeckToolbar(this.root, this, {
      searchKey: DECK_SEARCH,
      cards: () => pool.map(lookup),
      idPrefix: 'draft-online',
      render: () => this.renderEditor()
    });
    deckReadyFeedback(this.root, main, min, this);
    this.checkDeckSplit();
  }
  // Adds or removes one pool card. Limits: three copies of a name (Random Pack cards exempt), Fusion Deck 0-15, Main Deck up to 60.
  toggleCard(i) {
    const pool = this.duelist.pool,
      lookup = id => this.cardById(id),
      card = lookup(pool[i]);
    if (!card) return;
    const at = this.picked.indexOf(i);
    if (at >= 0) this.picked.splice(at, 1);
    else {
      const ids = this.picked.map(index => lookup(pool[index])),
        fusion = card.data.type & TYPE_FUSION;
      if (
        !isRandomId(card.id) &&
        ids.filter(other => other?.name === card.name && !isRandomId(other.id)).length >= MAX_COPIES
      )
        throw Error(`Maximum three copies of ${card.name}.`);
      if (fusion && ids.filter(other => other?.data.type & TYPE_FUSION).length >= MAX_FUSION_DECK)
        throw Error('Fusion Deck may contain 0–15 cards.');
      if (!fusion && ids.filter(other => !(other?.data.type & TYPE_FUSION)).length >= MAX_MAIN_DECK)
        throw Error('Main Deck may contain up to 60 cards.');
      this.picked.push(i);
    }
    this.saveDeck();
  }
  // Stores the edited deck as the draft deck.
  saveDeck() {
    this.draft = this.deckFromPicked();
    this.duelist.draftDeck = structuredClone(this.draft);
    this.save();
  }
  // Every data-collector button lands here. Guards first (both players must be connected, the draft must be running), then the
  // editor actions, the host options, character select, Quick Match, host/join, packs, picking, match end and leaving.
  // Unknown actions go to CollectorUI.action().
  async action(action, el = { dataset: {} }) {
    if (action === 'view-deck') {
      this.viewDeck();
      return;
    }
    if (['open-ready', 'ready-draft', 'next', 'confirm-pick', 'continue-match'].includes(action) && !this.paired())
      throw Error('Waiting for both players to connect.');
    if (
      [
        'packs',
        'edit',
        'toggle',
        'deselect',
        'add',
        'remove',
        'section',
        'search',
        'sort',
        'filter',
        'deck-filter',
        'deselect-all',
        'deselect-all-confirm'
      ].includes(action) &&
      (this.room?.phase !== 'drafting' || this.room.players.length !== roomSize(this.room))
    )
      throw Error('Wait until both players start the draft.');
    if (['packs', 'edit'].includes(action) && (this.room?.phase !== 'drafting' || this.room.ready?.[this.seat]))
      throw Error('Wait until both players are ready to open boosters.');
    if (action === 'edit') {
      this.picked = this.pickedFromDeck();
      this.draft = this.deckFromPicked();
      this.deckOrderKey = null;
      const round = this.room?.round || 0;
      if (this.editorRound !== round) {
        this.editorRound = round;
        resetDeckFilters(this, DECK_SEARCH, false);
      }
      this.mode = 'editor';
      this.render();
      return;
    }
    if (this.mode === 'editor') {
      if (action === 'toggle') {
        if (el.dataset.stackClear) for (const i of el.dataset.stackClear.split(',').map(Number)) this.toggleCard(i);
        else this.toggleCard(+el.dataset.index);
        this.renderEditor();
        return;
      }
      if (action === 'deck-filter') {
        this.deckFilter = el.dataset.filter;
        this.renderEditor();
        return;
      }
      if (action === 'deselect-all') {
        this.dialog(
          'Deselect all?',
          `<p>Take every card out of your deck?</p>${button('Deselect all', 'deselect-all-confirm', 'class="primary"')}`
        );
        return;
      }
      if (action === 'deselect-all-confirm') {
        document.querySelector('dialog[open]')?.close();
        this.picked = [];
        this.saveDeck();
        this.renderEditor();
        return;
      }
    }
    if (action === 'help') {
      this.dialog(
        'Draft Duels',
        "<p>Choose a character, open their four starting boosters plus one booster each from three other duelists' packs, and build a deck of at least 20 cards. After each duel both players draft: the loser picks one relic and one character pack (three boosters) first, then the winner. The minimum deck grows to 30, then 40 cards. Relics are active in every later duel. First to 3 wins takes the match; if both agree, play on to 6, 9 and more. Maximum three copies by card name, no banned list or siding, 8,000 LP each.</p><p>The host can tick No relics: the Draft Screen then offers character packs only, and every duel is played without relics.</p><p>With Starter relics, each player also plays their duelist’s starter relic in every duel. A starter relic that only works outside duels is replaced by a duel relic that suits the duelist.</p>"
      );
      return;
    }
    if (action === 'no-relics') {
      this.noRelics = !!el.checked;
      try {
        localStorage.setItem(NO_RELICS_KEY, this.noRelics ? '1' : '0');
      } catch {}
      if (this.mode === 'characters') this.render();
      return;
    }
    if (action === 'starter-relics') {
      this.starterRelics = !!el.checked;
      try {
        localStorage.setItem(STARTER_KEY, this.starterRelics ? '1' : '0');
      } catch {}
      if (this.mode === 'characters') this.render();
      return;
    }
    if (action === 'starter-random') {
      this.dialog(
        'Random starter relic',
        `<p>Fortune's Favorite: one of these relics, drawn when the draft starts.</p><div class="draft-relic-set">${STARTER_RANDOM_POOL.map(key => this.relicIcon(key)).join('')}</div>`
      );
      return;
    }
    if (action === 'team-room') {
      this.teamRoom = !!el.checked;
      try {
        localStorage.setItem(TEAM_KEY, this.teamRoom ? '1' : '0');
      } catch {}
      return;
    }
    // Tap one slot, then another (the click after a drag is ignored); a drag goes straight to move-slot.
    if (action === 'slot') {
      if (!this.canArrange() || Date.now() - (this.droppedAt || 0) < DROP_CLICK_GUARD_MS) return;
      const slot = +el.dataset.slot,
        slots = this.room.slots || [0, 1, 2, 3];
      if (this.slotPick == null) {
        if (slots[slot] != null) {
          this.slotPick = slot;
          this.render();
        }
        return;
      }
      const from = this.slotPick;
      this.slotPick = null;
      if (from === slot) {
        this.render();
        return;
      }
      return this.action('move-slot', { dataset: { from: String(from), to: String(slot) } });
    }
    if (action === 'move-slot') {
      this.slotPick = null;
      if (!this.canArrange()) return;
      await this.accept(await this.api('move', { from: +el.dataset.from, to: +el.dataset.to }));
      this.schedule();
      return;
    }
    if (action === 'select-character') {
      this.selectedCharacter = +el.dataset.character;
      this.render();
      return;
    }
    // Random: any character Draft Duels lets you play, like a tap on its portrait (random-character.js).
    if (action === 'random-character') {
      if (this.mode !== 'characters') return;
      const pool = this.content.playable.filter(i =>
        draftCharacterOpen(this.content.characters[i], alternateUnlocked(this.profile, i))
      );
      this.selectedCharacter = pickRandomCharacter(pool, this.selectedCharacter);
      this.render();
      this.root
        .querySelector(`.roster .portrait[data-character="${this.selectedCharacter}"]`)
        ?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (action === 'choose-variant') {
      const character = this.selectedCharacter ?? this.content.playable[0];
      if (
        !alternateUnlocked(this.profile, character) ||
        draftBlocked(this.content.characters[character], +el.dataset.variant ? 1 : 0)
      )
        return;
      this.variants = { ...this.variants, [character]: +el.dataset.variant ? 1 : 0 };
      this.render();
      return;
    }
    // Quick Match (user, 2026-12-10; quick-match.js): 1v1 meets 1v1 and 2v2 meets 2v2; No relics and Starter relics are on
    // only if every matched player ticked them. "Search again" in the window sends 'quick'.
    if (action === 'draft-quick' || action === 'quick') {
      if (this.mode !== 'characters') return;
      const character = this.selectedCharacter ?? this.content.playable[0];
      if (draftBlocked(this.content.characters[character], this.variantFor(character)))
        throw Error('This loadout is not available in Draft Duels.');
      this.startQuickMatch(character);
      return;
    }
    if (action === 'quick-cancel') {
      this.quick?.cancel();
      return;
    }
    if (action === 'draft-host' || action === 'draft-join') {
      const character = this.selectedCharacter ?? this.content.playable[0];
      if (draftBlocked(this.content.characters[character], this.variantFor(character)))
        throw Error('This loadout is not available in Draft Duels.');
      this.duelist = {
        id: crypto.randomUUID(),
        token: crypto.randomUUID() + crypto.randomUUID(),
        character,
        variant: this.variantFor(character),
        name: this.content.characters[character].name,
        pool: [],
        deck: { main: [], side: [], extra: [] }
      };
      this.save();
      await this.sync(await this.api('register', { duelist: this.duelist }));
      if (action === 'draft-join') {
        this.mode = 'join';
        (this.roomBrowser ??= new RoomBrowser()).reset();
        this.render();
        this.loadRooms();
        return;
      }
      const starters = this.starterRelics && !this.noRelics;
      await this.accept(
        await this.api('host', {
          ...(this.noRelics ? { noRelics: true } : {}),
          ...(starters ? { starterRelics: true } : {}),
          ...(this.teamRoom ? { size: 4 } : {}),
          ...listingBody(this.duelist.name)
        })
      );
      // A rooms Worker from before 2026-12-01 ignores the option: the lobby says so instead of playing without it silently.
      this.starterMissing = starters && this.room && !this.room.starterRelics ? this.room.code : null;
      if (this.starterMissing) this.render();
      this.schedule();
      return;
    }
    if (action === 'join-room') {
      const result = await this.api('join', { code: document.getElementById('collector-code').value, watch: true });
      if (this.spectate(result.spectate, true)) return;
      await this.accept(result);
      this.schedule();
      return;
    }
    if (action === 'packs') {
      const key = this.packsKey(),
        packs = (this.duelist.packs || []).map((cards, i) => ({ id: this.duelist.packIds[i], cards }));
      this.closePacks?.();
      this.closePacks = this.packCloser(
        this.openPacks(
          packs,
          () => {
            this.closePacks = null;
            if (!this.alive || this.room?.phase !== 'drafting') return;
            this.duelist.packsFinishedRoom = key;
            this.save();
            this.enqueue(() => this.action('edit'));
          },
          ownedBefore(this.duelist.pool, packs)
        )
      );
      return;
    }
    if (action === 'choose-relic' || action === 'choose-pack') {
      if (this.mode !== 'picking' || Date.now() - (this.heldAt || 0) < HOLD_CLICK_GUARD_MS) return;
      this.choice ??= {};
      this.choice[action === 'choose-relic' ? 'relic' : 'pack'] = +el.dataset.index;
      this.render();
      return;
    }
    if (action === 'inspect-relic') {
      this.inspectRelic(el.dataset.relic);
      return;
    }
    if (action === 'confirm-pick') {
      const choice = this.choice || {};
      if (this.room?.noRelics) {
        if (choice.pack === undefined) throw Error('Choose one character pack.');
        await this.accept(await this.api('pick', { pack: choice.pack }));
        this.schedule();
        return;
      }
      if (choice.relic === undefined || choice.pack === undefined)
        throw Error('Choose one relic and one character pack.');
      await this.accept(await this.api('pick', { relic: choice.relic, pack: choice.pack }));
      this.schedule();
      return;
    }
    if (action === 'continue-match') {
      await this.accept(await this.api('continue', { value: true }));
      this.schedule();
      return;
    }
    if (action === 'end-match') {
      await this.accept(await this.api('continue', { value: false }));
      return;
    }
    if (action === 'open-ready') {
      await this.accept(await this.api('open-ready'));
      this.schedule();
      return;
    }
    if (action === 'ready-draft') {
      await this.sync(await this.api('deck', { deck: this.duelist.draftDeck || this.duelist.deck }));
      const result = await this.api('ready');
      this.mode = 'waiting';
      await this.accept(result);
      this.schedule();
      return;
    }
    if (action === 'retry-reconnect') {
      await this.initialize();
      return;
    }
    if (action === 'forget-session') {
      this.resetSelection();
      return;
    }
    if (action === 'new-draft') {
      if (this.room && this.room.phase !== 'complete') throw Error('Finish your active match first.');
      this.resetSelection();
      return;
    }
    if (action === 'next') {
      await this.accept(await this.api('next'));
      this.schedule();
      return;
    }
    if (action === 'leave') {
      if (this.room?.loop && this.room.game > 0 && this.room.phase !== 'decided') {
        this.dialog(
          'Leave the match?',
          `<p>${this.room.size === 4 ? 'Leaving now gives the other team the match win, for you and your partner.' : 'Leaving now gives your opponent the match win.'}</p>` +
            button('Leave match', 'leave-now')
        );
        return;
      }
      await this.api('leave');
      this.resetSelection();
      return;
    }
    if (action === 'leave-now') {
      document.querySelector('dialog[open]')?.close();
      await this.api('leave');
      this.resetSelection();
      return;
    }
    if (action === 'home' || action === 'roster') {
      if (this.room) {
        this.mode = ['picking', 'decided'].includes(this.room.phase) ? this.room.phase : 'waiting';
        this.render();
      } else this.resetSelection();
      return;
    }
    if (action === 'back' || action === 'exit') {
      if (this.mode === 'editor') {
        this.mode = 'waiting';
        this.render();
        return;
      }
      if (this.mode === 'join' || this.mode === 'reconnect') {
        this.resetSelection();
        return;
      }
      if (
        this.room &&
        this.room.loop &&
        this.room.game > 0 &&
        this.room.phase !== 'complete' &&
        this.room.phase !== 'duel'
      ) {
        this.dialog(
          'Leave Draft Duels?',
          `<p>Your match is saved. Reopen Draft Duels within the five-minute reconnect allowance to continue${this.room.phase === 'decided' ? '' : ', or leave the match now and give your opponent the win'}.</p>${button('Leave and reconnect later', 'exit-now')}${this.room.phase === 'decided' ? '' : button('Leave match', 'leave-now')}`
        );
        return;
      }
      if (this.room && ['waiting', 'drafting'].includes(this.room.phase)) {
        await this.api('leave');
        this.resetSelection();
        return;
      }
      if (this.room && this.room.phase !== 'complete') {
        this.dialog(
          'Leave Draft Duels?',
          `<p>Your room is saved. Reopen Draft Duels within the five-minute reconnect allowance to continue.</p>${button('Leave and reconnect later', 'exit-now')}`
        );
        return;
      }
      if (this.mode === 'result') {
        this.resetSelection();
        return;
      }
      this.destroy();
      await this.onExit();
      return;
    }
    return super.action(action, el);
  }
}
