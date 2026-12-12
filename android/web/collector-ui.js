// Online Ultimate Collector screens and Draft Duels (the same class, `isDraft` tells them apart): room list, host / join, deck editor, siding, prizes and
// the duel itself over the rooms Worker. Imported by draft-ui.js and mobile.js. The duel is replayed locally from a log of
// everyone's answers (this.duelLog) that the room hub confirms; the hub also keeps the turn clock, pauses and chat.
// Every clickable thing carries data-collector="<action>" (handled in action()). Online messages: the hub socket sends JSON with a "t" field
// (hello, r / rs = answers, clock, result, pause, emote, chat); the Worker sends sync, ev, presence, room, desync, reject, emote, admin and chat.
import { pageRect, pageWidth, pageHeight } from './ui-zoom.js';
import { explainOnlineError, campaignMessage } from './online-status.js';
import { isRandomCard } from './random-cards.js';
import { playUISound } from './ui-sounds.js';
import { play3DToss } from './toss-3d.js';
import { roomCodeControl } from './room-code.js';
import { deckReadyFeedback } from './selection-feedback.js';
import { validEmote, showDuelEmote, clearDuelEmotes } from './duel-emotes.js';
import { lastPlayed } from './experience-ui.js';
import { collectorIntroductionMarkup, collectorLanding } from './collector-introduction.js';
import { collectorRosterMarkup } from './collector-roster.js';
import { validateDeck, deckCards, rankFor, LIMITS, roomSize, teamOf, teamSeats, duelMap } from './collector-rules.js';
import { decode } from './tag-session.js';
import { showAdminText } from './room-admin.js';
import { TagDuel } from './tag-duel.js';
import { replayVersion } from './replay-version.js';
import { roomVersion } from './mod-loader.js';
import { HubSocket } from './hub-socket.js';
import { partnerSleeve } from './sleeves.js';
import { syncOnlineChat, setChatPlace, chatSlot, receiveChatFrame } from './online-chat.js';
import { CHAT_FRAME_MAX, CHAT_HISTORY, hubChatSender } from './chat-core.js';
import { parseRemote } from './safe-json.js';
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
import { saveDeckScroll, restoreDeckScroll } from './card-search.js';
import { tapIntent, applyTaps, steadyTap } from './deck-stacks.js';
import { zonesFor, deckFromZones, sectionView, toggleZone, nameCounts } from './collector-deck.js';
import {
  clockText,
  isLow,
  pauseInfo,
  awayCharged,
  pauseBar,
  pauseBarMarkup,
  ownDeckMarkup
} from './collector-clock.js';
import { cardMark, nextMark, markTile, paintMarks } from './card-marks.js';
import { searchMarks } from './card-search.js';
import { listingFields, listingBody, RoomBrowser, LIST_REFRESH } from './room-list.js';
import { noteRoomResults } from './online-record.js';
import { QuickMatch } from './quick-match.js';
// With the room hub open, polls only guard against a missed nudge.
// Same sorts as Draft Duels; the saved Sort and Deck status are shared with solo and Tag (deck-sort-preference.js).
const COLLECTOR_DECK_SORTS = ['Newest', 'Default', 'Name', 'Type', 'Attribute', 'ATK', 'DEF', 'Level', 'Oldest'],
  COLLECTOR_SEARCH = 'collector-deck';
// Timers in ms: SAFETY_POLL = poll interval while the hub socket is open (it only guards against a missed nudge); OFFLINE_POLL = without the hub;
// PARTNER_CHECK = at most how often a {t:'check'} is sent to the hub while the opponent is the actor; PROBE_AFTER = ping the hub if an answer is not confirmed in this time;
// MOVE_BUNDLE_MS = how long quick answers wait to be sent together
const SAFETY_POLL = 120000,
  OFFLINE_POLL = 30000,
  PARTNER_CHECK = 20000,
  PROBE_AFTER = 4000,
  MOVE_BUNDLE_MS = 200;
// A bundle goes out at once when it holds this many answers; one longer than MAX_BUNDLE_CHARS is sent answer by answer.
const MAX_BUNDLE_MOVES = 24,
  MAX_BUNDLE_CHARS = 60000;
// How long a Worker request may take.
const REQUEST_TIMEOUT_MS = 15000;
// A card pressed this long is inspected; moving more than HOLD_SLOP_PX first cancels it.
const HOLD_MS = 450,
  HOLD_SLOP_PX = 10;
// Emotes older than this when the room arrives are not shown again; a player may send one every EMOTE_COOLDOWN_MS.
const EMOTE_FRESH_MS = 5000,
  EMOTE_COOLDOWN_MS = 1500;
// How long the coin toss result stays on screen.
const COIN_RESULT_MS = 650;
// Life points each side starts a duel with.
const STARTING_LP = 8000;
// Clocks (ms): an opponent away this long gets the reconnect countdown; the hub's own values replace the defaults
// (5 minutes to reconnect, 3 minutes of turn time); a pause request waits PAUSE_ASK_MS for an answer.
const AWAY_NOTICE_MS = 20000,
  DEFAULT_RECONNECT_MS = 300000,
  DEFAULT_TURN_MS = 180000,
  PAUSE_ASK_MS = 30000;
// A seat counts as connected when the hub saw it this recently (the turn clock stops otherwise).
const SEEN_WITHIN_MS = 15000;
// How long the resize listener waits before checking the split view again.
const RESIZE_DEBOUNCE_MS = 200;
// Copies of one card name allowed when LIMITS has no lower limit for it.
const MAX_COPIES = 3;
// Prize cards a match winner claims.
const PRIZE_CARDS = 5;
// Main Deck minimum of an Ultimate Collector deck.
const MIN_MAIN_DECK = 40;
// EDOPro TYPE_FUSION (0x40): Fusion Monsters go to the Fusion (Extra) Deck.
const TYPE_FUSION = 64;
// Copy of a value that can go through JSON; BigInt values become {__bigint: "123"} (the engine's ids and flags are BigInt)
const wire = value =>
  JSON.parse(JSON.stringify(value, (_, field) => (typeof field === 'bigint' ? { __bigint: String(field) } : field)));
const esc = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// Markup for a [data-collector] button
const button = (text, action, extra = '') => `<button data-collector="${action}" ${extra}>${text}</button>`;
// Same sentence as collector.py BETWEEN_DUELS (Discord, 2026-11-25: importing a run mid-duel showed a traceback).
// Discord Dec 9: an answer held while the hub still names the other player as the actor (request, duel-response).
const HUB_HANDOVER_WAIT = 'Waiting for your opponent’s game to catch up. Try again in a moment.';
const BETWEEN_DUELS =
  'You can only import a run between duels, not during a duel. Finish the duel first, then import the run.';
// Monster / Spell / Trap counts of the Main Deck, as in the Free Duels deck editor (CITYDRIVER, 2026-11-26).
// Monster / Spell / Trap counts as a small HTML strip (type bits 1, 2, 4)
const typeBreakdown = (ids, lookup) => {
  const countOf = bit => ids.filter(id => (lookup(id)?.data?.type ?? 0) & bit).length;
  return `<p class="cde-breakdown collector-breakdown">${[
    ['m', 1, 'Monsters'],
    ['s', 2, 'Spells'],
    ['t', 4, 'Traps']
  ]
    .map(
      ([kind, bit, label]) => `<span class="cde-type cde-${kind}"><span>${label}</span><b>${countOf(bit)}</b></span>`
    )
    .join('')}</p>`;
};
// Icon for a card limited to 1 or 2 copies across all decks (nothing for 3)
const collectorLimitIcon = limit =>
  limit < MAX_COPIES
    ? `<i class="collector-limit-icon limit-${limit}" title="${limit === 1 ? 'Limited' : 'Semi-limited'}: maximum ${limit} across all decks" aria-label="${limit === 1 ? 'Limited' : 'Semi-limited'}, maximum ${limit} copies">${limit}</i>`
    : '';
// options: {backend, content, dialog, image, root, onView, onDuel, onResult, ...} from mobile.js / draft-ui.js (see the callers).
// mode = the screen shown: roster, home, join, waiting, editor, siding, duel, victory, prizes, shadow (lost duelist).
export class CollectorUI {
  constructor(options) {
    Object.assign(this, { validateDeck }, options);
    this.mode = 'roster';
    this.isCollector = true;
    this.alive = true;
    this.queue = Promise.resolve();
    const ui = this;
    this.session = {
      connected: false,
      code: '',
      request: (action, value) => this.enqueue(() => this.request(action, value)),
      get duelReady() {
        return !!ui.game;
      }
    };
    this.click = e => {
      const el = e.target.closest('[data-collector],[data-collector-slot]');
      if (!el || e.target.closest('[data-card-mark]')) return;
      e.stopImmediatePropagation();
      if (this.held) {
        this.held = false;
        return;
      }
      this.enqueue(() =>
        this.action(el.dataset.collector || (el.dataset.do === 'collector-select' ? 'select' : 'import'), el)
      );
    };
    document.addEventListener('click', this.click, true);
    this.down = e => {
      const card = e.target.closest('[data-collector=toggle][data-id],[data-collector=prize]');
      if (!card || e.button !== 0) return;
      this.origin = [e.clientX, e.clientY];
      this.held = false;
      this.hold = setTimeout(() => {
        this.held = true;
        this.inspect(+card.dataset.id);
      }, HOLD_MS);
    };
    this.cancelHold = () => clearTimeout(this.hold);
    this.move = e => {
      if (this.origin && Math.hypot(e.clientX - this.origin[0], e.clientY - this.origin[1]) > HOLD_SLOP_PX)
        this.cancelHold();
    };
    document.addEventListener('pointerdown', this.down);
    document.addEventListener('pointermove', this.move);
    document.addEventListener('pointerup', this.cancelHold);
    document.addEventListener('pointercancel', this.cancelHold);
  }
  // Runs `task` in this screen's action queue and hands back its result or error (Quick Match drivers, quick-match.js).
  queued(task) {
    return new Promise((resolve, reject) => {
      this.enqueue(async () => {
        try {
          resolve(await task());
        } catch (error) {
          reject(error);
        }
      }).then(() => reject(Error('Left the screen.')));
    });
  }
  // Runs `task` after all earlier actions (one at a time, so server answers never interleave). Failures become a dialog.
  enqueue(task) {
    const next = this.queue.then(() => (this.alive ? task() : undefined));
    this.queue = next.catch(async error => {
      if (!this.alive) return;
      const text = campaignMessage(error) ?? (await explainOnlineError(error));
      if (!this.alive) return;
      this.status = text;
      this.dialog(this.isDraft ? 'Draft Duels' : 'Ultimate Collector', `<p>${esc(text)}</p>`);
    });
    return this.queue;
  }
  // Called once by the owner; resolves when the duelist list has loaded.
  init() {
    const pending = this.queue.then(() => this.initialize());
    this.queue = pending.catch(() => {});
    return pending;
  }
  // Loads the duelists from the save and registers each living one with the service in the background; a duelist that is mid-room is restored into its room.
  async initialize() {
    const configPromise = fetch('./multiplayer-config.json').then(response => response.json());
    this.data = await this.backend('collector-list');
    if (!this.alive) return;
    this.duelist = null;
    this.render();
    this.connectionReady = configPromise.then(config => {
      this.endpoint = (config.signalingUrl || '').replace(/\/$/, '');
      if (!this.endpoint) throw Error('Online service is not configured.');
    });
    this.registrations = new Map();
    for (const duelist of this.data.duelists.filter(duelist => duelist.status === 'alive')) {
      const pending = this.connectionReady.then(() =>
        this.alive ? this.api('register', { duelist: duelist }, duelist) : null
      );
      this.registrations.set(duelist.id, pending);
      pending.then(
        result =>
          this.enqueue(async () => {
            this.registrations.delete(duelist.id);
            if (!result || this.mode !== 'roster') return;
            this.data = await this.backend('collector-sync', { id: duelist.id, record: result.record });
            if (!this.alive) return;
            if ((result.room && result.room.phase !== 'complete') || result.record.status !== 'alive') {
              this.duelist = this.data.duelists.find(row => row.id === duelist.id);
              this.restoring = true;
              try {
                await this.accept(result);
              } finally {
                this.restoring = false;
                this.schedule();
              }
            } else this.render();
          }),
        () => {}
      );
    }
    this.connectionReady.catch(() => {});
  }

  // text/plain keeps this a CORS simple request (no OPTIONS preflight); the service parses the raw body.
  async api(op, body = {}, duelist = this.duelist) {
    const response = await fetch(`${this.endpoint}/v2/collector/${op}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(
        {
          id: duelist.id,
          token: duelist.token,
          version: roomVersion(replayVersion),
          net: 3,
          ...(this.sleeve ? { sleeve: this.sleeve() } : {}),
          ...body
        },
        (_, field) => (typeof field === 'bigint' ? { __bigint: String(field) } : field)
      ),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    const result = await response.json();
    if (!response.ok) {
      const error = Error(result.error || 'Collector service unavailable.');
      error.status = response.status;
      throw error;
    }
    return result;
  }
  // The opponent's card sleeve from the room (rooms Worker, collector.mjs sleeveOf), checked like a Tag partner's.
  opponentSleeve() {
    if (this.room?.size === 4) return null;
    const other = this.room?.players?.[1 - this.seat]?.sleeve;
    return other ? partnerSleeve(this.content, { sleeve: other.key, profile: other.proof }) : null;
  }
  // Open listed rooms for the Join screen (room-list.js); only the list is redrawn, so a half-typed code stays.
  redrawRooms() {
    const list = this.root.querySelector('.room-list');
    if (list && this.roomBrowser) list.outerHTML = this.roomBrowser.markup(this.content, 'data-collector');
  }
  // Spectating (user, 2026-12-07): a full or running room answers a join with a watch ticket, and the room list's Watch asks
  // for one; mobile.js then replaces this screen with a read-only SpectateUI (spectate-ui.js).
  spectate(ticket, joined) {
    if (!ticket?.code || !this.onSpectate) return false;
    const spec = {
      kind: this.isDraft ? 'draft' : 'collector',
      code: ticket.code,
      endpoint: this.endpoint,
      ticket: ticket.key ? ticket : null,
      notice: joined ? 'This room is full. Watching it instead.' : ''
    };
    setTimeout(() => this.onSpectate(spec), 0);
    return true;
  }
  // Fetches the open rooms for the Join screen and keeps refreshing while that screen is open.
  async loadRooms() {
    if (this.roomsLoading) return;
    this.roomsLoading = true;
    clearTimeout(this.roomsTimer);
    try {
      const data = await this.api('rooms', { watch: true });
      (this.roomBrowser ??= new RoomBrowser()).update(Array.isArray(data.rooms) ? data.rooms : []);
    } catch (error) {
      (this.roomBrowser ??= new RoomBrowser()).update(error instanceof Error ? error : Error(String(error)));
    } finally {
      this.roomsLoading = false;
    }
    if (!this.alive || this.mode !== 'join') return;
    this.redrawRooms();
    this.roomsTimer = setTimeout(() => {
      if (this.alive && this.mode === 'join') this.loadRooms();
    }, LIST_REFRESH);
  }
  // Stores the service's record of this duelist in the save and refreshes this.duelist.
  async sync(result) {
    this.data = await this.backend('collector-sync', { id: this.duelist.id, record: result.record });
    this.duelist = this.data.duelists.find(row => row.id === this.duelist.id);
  }
  // Polls the room again after pollDelay(); a 426 answer sets updateRequired and stops polling.
  schedule() {
    clearTimeout(this.timer);
    if (!this.alive || !this.room || this.room.phase === 'complete') return;
    this.timer = setTimeout(
      () =>
        this.enqueue(async () => {
          if (!this.alive || !this.room || this.room.phase === 'complete') return;
          try {
            await this.accept(await this.api('poll'));
            this.session.connected = true;
          } catch (error) {
            this.session.connected = false;
            if (error.status === 426) {
              this.updateRequired = true;
              throw error;
            }
            this.status = 'Connection interrupted. Reconnecting automatically…';
            if (this.mode !== 'duel') this.render();
          } finally {
            if (!this.updateRequired) this.schedule();
          }
        }),
      this.pollDelay()
    );
  }
  // Everything live arrives on the hub. A 426 (this version may no longer play online) stops polling and is shown by enqueue().
  pollDelay() {
    return this.hub?.isOpen ? SAFETY_POLL : OFFLINE_POLL;
  }
  // Hub state outranks a poll reply, which can be older and never carries the duel log.
  hydrate(result) {
    // Online stats (Discord Dec 9): every accept() of a player's room reply, Draft and Ultimate Collector alike. Spectators
    // get a spectate ticket instead and never come here.
    noteRoomResults(!!this.isDraft, result);
    const room = result.room;
    if (!room?.hub) return;
    if (room.phase === 'duel') {
      const log = this.duelLog;
      if (log?.code !== room.code || log.game !== room.game) {
        this.duelLog = { code: room.code, game: room.game, events: [], confirmed: 0, outbox: new Map() };
        this.helloDue = true;
      }
      room.events = this.duelLog.events;
    }
    this.overlay(room);
  }
  // Copies the hub's live info (who is online, turn clock, actor) onto the `room` object; room.seen[seat] = time a player
  // went offline (Infinity = online).
  overlay(room) {
    const hubInfo = this.hubInfo;
    if (!room) return;
    if (!hubInfo?.online || hubInfo.code !== room.code) {
      room.seen = [Infinity, Infinity];
      return;
    }
    room.seen = hubInfo.online.map((isOnline, seat) => (isOnline ? Infinity : (hubInfo.offlineAt[seat] ?? Infinity)));
    room.charged = hubInfo.online.map((_, seat) =>
      hubInfo.chargedAt[seat] && hubInfo.offlineAt[seat]
        ? hubInfo.chargedAt[seat] - hubInfo.offlineAt[seat]
        : hubInfo.grace
    );
    room.disconnectLeft = hubInfo.disconnectLeft;
    if (room.phase === 'duel' && hubInfo.game === room.game) {
      room.actor = hubInfo.actor;
      room.turn = hubInfo.turn;
      room.turnLeft = hubInfo.turnLeft;
      room.clockAt = hubInfo.clockAt;
    }
  }
  // Opens the hub WebSocket for the current room (sub-protocols carry the id and token); does nothing when it is already open for this room.
  connectHub() {
    const room = this.room;
    if (!room?.hub || room.phase === 'complete') {
      this.closeHub();
      return;
    }
    if (this.hub && this.hubCode === room.code) {
      if (this.helloDue) this.hubHello();
      return;
    }
    this.closeHub();
    this.hubCode = room.code;
    this.hub = new HubSocket(
      `${this.endpoint.replace(/^http/, 'ws')}/v3/${this.isDraft ? 'draft' : 'collector'}/hub`,
      ['shadowrun', 'id.' + this.duelist.id, 'auth.' + this.duelist.token],
      {
        onOpen: () => {
          this.session.connected = true;
          this.hubHello();
          this.schedule();
        },
        onClose: () => {
          this.session.connected = false;
          this.schedule();
        },
        onMessage: text => this.hubMessage(text)
      }
    );
    this.hub.start();
  }
  // Closes the hub socket
  closeHub() {
    this.hub?.stop();
    this.hub = null;
    this.hubCode = null;
  }
  // Sends a JSON message to the hub; false when the socket is not open
  hubSend(data) {
    return !!this.hub?.send(JSON.stringify(data));
  }
  // Tells the hub which game this is and how many log entries were confirmed, so it sends what is missing.
  hubHello() {
    if (this.hubSend({ t: 'hello', game: this.room?.game, after: this.duelLog?.confirmed || 0 })) this.helloDue = false;
  }
  // Stores the clock / presence fields from a hub message in this.hubInfo and offsets the local clock to the server's.
  hubClock(message) {
    this.hubInfo = {
      ...this.hubInfo,
      code: this.room?.code,
      game: message.game ?? this.hubInfo?.game ?? this.room?.game
    };
    for (const key of [
      'online',
      'offlineAt',
      'chargedAt',
      'disconnectLeft',
      'grace',
      'actor',
      'turn',
      'turnLeft',
      'clockAt',
      'pause'
    ])
      if (message[key] !== undefined) this.hubInfo[key] = message[key];
    if (message.now) this.serverOffset = message.now - Date.now();
    this.overlay(this.room);
  }
  // Fetches the room state once (a hub "room" or "presence" message says it changed).
  nudge() {
    if (this.nudging) return;
    this.nudging = true;
    this.enqueue(async () => {
      this.nudging = false;
      if (this.alive && this.room) {
        await this.accept(await this.api('poll'));
        this.schedule();
      }
    });
  }
  // Handles one hub message (text frame). "sync" and "ev" carry duel log entries ({n, seat, response, h = checksum}); "reject" and "desync" rebuild the duel.
  hubMessage(text) {
    // Online chat (online-chat.js): an oversized chat frame is dropped before it is parsed.
    if (typeof text !== 'string' || (text.length > CHAT_FRAME_MAX && text.startsWith('{"t":"chat"'))) return;
    // Hub events carry an opponent's answers as they were sent, so prototype keys are dropped when parsing (safe-json.js).
    let message;
    try {
      message = parseRemote(text);
    } catch {
      return;
    }
    if (!this.alive || !message || typeof message !== 'object') return;
    // The sender's seat is the hub's record of that socket. Hubs from before chat never send chat:1 with their sync,
    // so the chat window says chat is not available there instead of sending into the void.
    // A spectator's line carries the hub's spectator number instead of a seat; team: a 2v2 team line (user, 2026-12-08).
    if (message.t === 'chat') {
      receiveChatFrame({
        via: 'hub',
        room: this.room?.code,
        seat: hubChatSender(message),
        frame: message,
        at: message.at,
        team: message.team === true
      });
      return;
    }
    if (message.t === 'sync') {
      this.hubChat = message.chat === 1;
      this.hubTeamChat = message.teamChat === 1;
      syncOnlineChat(this);
      if (this.hubChat && Array.isArray(message.chatLog))
        for (const chatLine of message.chatLog.slice(-CHAT_HISTORY))
          receiveChatFrame({
            via: 'hub',
            room: this.room?.code,
            seat: hubChatSender(chatLine),
            frame: chatLine,
            at: chatLine?.at,
            history: true,
            team: chatLine?.team === true
          });
    }
    this.session.connected = true;
    if (message.t === 'presence') {
      const before = this.paired?.();
      this.hubClock(message);
      if (this.isDraft && (before !== this.paired() || this.mode === 'paused')) this.nudge();
      return;
    }
    if (message.t === 'room') {
      this.nudge();
      return;
    }
    if (message.t === 'emote') {
      if (this.room?.phase === 'duel')
        showDuelEmote(message.emoji, teamOf(this.room, message.seat) === teamOf(this.room, this.seat));
      return;
    }
    // Room tool text and emotes (room-admin.js); duel changes arrive as hub events below. `side` is a room seat.
    if (message.t === 'admin') {
      const adminAction = message.action || {};
      if (adminAction.kind === 'text') showAdminText(adminAction.text, adminAction.seconds);
      if (adminAction.kind === 'emote' && this.room?.phase === 'duel')
        showDuelEmote(adminAction.emoji, (adminAction.side ?? 1 - this.seat) === this.seat);
      return;
    }
    if (message.t === 'desync') {
      this.resultSent = [];
      this.rebuild();
      return;
    }
    const log = this.duelLog;
    if (message.t === 'sync') {
      this.hubClock(message);
      if (message.game !== this.room?.game || message.phase !== this.room?.phase) {
        this.nudge();
        return;
      }
      if (!log || log.game !== message.game) return;
      let split = false;
      message.events.forEach((event, i) => {
        const index = message.from + i,
          mine = log.events[index];
        if (!mine) log.events[index] = event;
        else if (mine.seat !== event.seat || JSON.stringify(mine.response) !== JSON.stringify(event.response))
          split = true;
      });
      log.confirmed = Math.max(log.confirmed, message.count);
      for (const number of log.outbox.keys()) if (number < log.confirmed) log.outbox.delete(number);
      if (split) {
        this.rebuild();
        return;
      }
      for (const packet of log.outbox.values()) this.hubSend(packet);
      this.enqueue(() => this.updateDuel(this.room));
      return;
    }
    if (message.t === 'ev') {
      this.hubClock(message);
      if (!log || log.game !== message.game) {
        this.nudge();
        return;
      }
      if (message.n > log.events.length) {
        this.hubHello();
        return;
      }
      if (message.n === log.events.length)
        log.events.push({
          seat: message.seat,
          response: message.response,
          ...(message.h === undefined ? {} : { h: message.h }),
          ...(message.admin ? { admin: message.admin } : {})
        });
      log.confirmed = Math.max(log.confirmed, message.n + 1);
      log.outbox.delete(message.n);
      this.enqueue(() => this.updateDuel(this.room));
      return;
    }
    // A refused answer also votes the actor again after the rebuild (Discord Dec 9: the first vote was already spent).
    if (message.t === 'reject') {
      this.clockSent = null;
      if (log && message.game === log.game) this.rebuild();
      else this.nudge();
    }
  }
  // Quick answers in a row (Chain Sometimes passes, forced picks) reach the hub as one bundle, which it stores in one
  // write instead of one per answer (Cloudflare's daily row limit, user 2026-11-14). An answer that hands the next
  // prompt to the opponent goes at once, with anything waiting. Unconfirmed answers stay in the outbox as before.
  queueMove(packet) {
    (this.moveQueue ??= []).push(packet);
    clearTimeout(this.moveTimer);
    if (packet.nextActor !== this.seat || this.moveQueue.length >= MAX_BUNDLE_MOVES) return this.flushMoves();
    this.moveTimer = setTimeout(() => this.flushMoves(), MOVE_BUNDLE_MS);
  }
  // Sends the queued answers: one message, or one "rs" bundle (the bundle stays under MAX_BUNDLE_CHARS characters, otherwise they go one by one).
  flushMoves() {
    clearTimeout(this.moveTimer);
    const moves = this.moveQueue || [];
    this.moveQueue = [];
    if (!moves.length) return;
    if (moves.length === 1) {
      this.hubSend(moves[0]);
      return;
    }
    const bundle = {
      t: 'rs',
      game: moves[0].game,
      n: moves[0].n,
      items: moves.map(({ response, nextActor, turn, h }) => ({ response, nextActor, turn, h }))
    };
    if (JSON.stringify(bundle).length > MAX_BUNDLE_CHARS) {
      for (const packet of moves) this.hubSend(packet);
      return;
    }
    this.hubSend(bundle);
  }
  // Replays the confirmed log into a fresh engine. Anything the hub refused is dropped and its prompt returns.
  rebuild() {
    clearTimeout(this.moveTimer);
    this.moveQueue = [];
    const log = this.duelLog;
    this.game?.destroy();
    this.game = null;
    if (log) {
      log.events.length = log.confirmed;
      log.outbox.clear();
    }
    this.hubHello();
    this.enqueue(() => this.updateDuel(this.room));
  }
  // Connection info shown in the duel's network indicator.
  netStatus() {
    const online = this.hubInfo?.online;
    return {
      online: !!this.hub?.isOpen,
      partnerOnline: online ? online.every((isOnline, seat) => seat === this.seat || isOnline) : true,
      rtt: this.hub?.rtt == null ? null : this.hub.rtt,
      route: 'relay',
      partner: 'Opponent'
    };
  }
  // Takes a service reply ({room, record, seat, now}): updates state, then picks the screen from the room phase (duel, siding, waiting, victory, ...).
  // Entering game 1 plays the coin toss for the first player once per room.
  async accept(result) {
    if (!this.alive) return;
    this.hydrate(result);
    const ended =
      result.room &&
      result.room.phase !== 'duel' &&
      result.room.game > 0 &&
      result.room.phase !== 'waiting' &&
      result.room.phase !== 'drafting';
    const checkpoint = ended ? result.room.code + ':' + result.room.game : null;
    await this.sync(result);
    if (checkpoint && checkpoint !== this.cloudCheckpoint) {
      this.cloudCheckpoint = checkpoint;
      try {
        await this.onCheckpoint?.();
      } catch (error) {
        console.warn('Post-duel backup:', error.message);
      }
    }
    if (!this.alive) return;
    this.room = result.record.room ? result.room : null;
    this.seat = result.seat;
    this.serverOffset = result.now - Date.now();
    this.connectHub();
    this.updateReconnectTimer();
    this.session.code = this.room?.code || '';
    this.session.connected = true;
    if (this.duelist.status !== 'alive') {
      this.game?.destroy();
      this.game = null;
      this.mode = 'shadow';
      this.view = { phase: 'gameover' };
      this.onView(this.view);
      this.onResult?.(false);
      this.render();
      return;
    }
    const room = this.room;
    if (room?.phase !== 'duel') clearDuelEmotes();
    if (room?.phase === 'duel') {
      this.seenEmotes ??= {};
      for (const [seat, event] of Object.entries(room.emotes || {})) {
        const key = room.code + ':' + seat;
        if (this.seenEmotes[key] === event.id) continue;
        this.seenEmotes[key] = event.id;
        if (!this.restoring && event.game === room.game && result.now - event.at < EMOTE_FRESH_MS)
          showDuelEmote(event.emoji, teamOf(room, +seat) === teamOf(room, this.seat));
      }
    }
    if (!room) {
      this.closeHub();
      this.mode = 'home';
      this.render();
      return;
    }
    if (room.phase === 'duel') {
      if (this.restoring) this.coinRoom = room.code;
      if (!this.restoring && room.game === 1 && !room.events.length && this.coinRoom !== room.code) {
        this.coinRoom = room.code;
        const coin = document.createElement('div');
        coin.className = 'collector-coin-toss';
        document.body.append(coin);
        try {
          const ours = room.first === teamOf(room, this.seat);
          await play3DToss(coin, 'coin', [ours ? 1 : 0], { active: () => this.alive, sound: this.sound || (() => {}) });
          if (this.alive) {
            coin.textContent =
              room.size === 4
                ? ours
                  ? 'Your team goes first'
                  : 'The other team goes first'
                : ours
                  ? 'You go first'
                  : 'Opponent goes first';
            await new Promise(resolve => setTimeout(resolve, COIN_RESULT_MS));
          }
        } finally {
          coin.remove();
        }
      }
      if (!this.alive) return;
      this.mode = 'duel';
      const enemyRelics = (this.opponentRelics?.(room) || []).filter(key => this.content.artifacts[key]);
      this.view = {
        phase: 'duel',
        characters: room.players.map(player => player.character),
        modifiers: enemyRelics.map(id => ({
          kind: 'opponent-relic',
          id,
          name: this.content.artifacts[id][0],
          description: this.content.artifacts[id][2]
        })),
        run: {
          character: this.duelist.character,
          opponent:
            room.players[room.size === 4 ? teamSeats(room, 1 - teamOf(room, this.seat))[0] : 1 - this.seat].character,
          pool: this.duelist.pool,
          selected: [],
          artifacts: this.duelRelics?.(room) || [],
          opponent_relics: enemyRelics,
          curses: [],
          challenge_level: 0,
          lp: STARTING_LP,
          gold: 0,
          round: 1,
          stats: {},
          duel: { id: room.code + '-' + room.game }
        }
      };
      this.onView(this.view);
      await this.updateDuel(room);
      return;
    }
    this.game?.destroy();
    this.game = null;
    this.view = { phase: room.phase };
    this.onView(this.view);
    this.mode =
      room.phase === 'siding'
        ? 'siding'
        : room.phase === 'waiting'
          ? 'waiting'
          : room.claimed
            ? 'home'
            : this.prizeRoom === room.code
              ? 'prizes'
              : 'victory';
    if (this.mode === 'victory') this.onResult?.(true);
    if (this.mode === 'siding' && this.sidingGame !== room.game) {
      this.sidingGame = room.game;
      const last = room.games?.at(-1);
      this.notice =
        last?.game === room.game && last.reason === 'Turn timer expired'
          ? last.winner === this.seat
            ? "Your opponent's turn timer ran out, so you won this duel."
            : 'Your turn timer ran out, so you lost this duel.'
          : '';
      this.draft = structuredClone(room.decks[this.seat]);
      this.zones = null;
      this.section = 'deck';
      this.deckOrderKey = null;
      resetDeckFilters(this, COLLECTOR_SEARCH, false);
    }
    this.render();
  }
  // Draws the "opponent disconnected" countdown for the player who has been away longest.
  updateReconnectTimer() {
    clearInterval(this.countdown);
    if (!this.alive) return;
    // Writes the countdown for the player away longest (times in server time through serverOffset).
    const draw = () => {
      const room = this.room,
        now = Date.now() + (this.serverOffset || 0);
      // The player away longest (a 2v2 room has three others).
      const others = room
          ? Array.from({ length: roomSize(room) }, (_, seat) => seat).filter(seat => seat !== this.seat)
          : [],
        away =
          others.reduce(
            (longest, seat) =>
              Number.isFinite(room.seen?.[seat]) && (longest === null || room.seen[seat] < room.seen[longest])
                ? seat
                : longest,
            null
          ) ?? others[0],
        last = room?.seen?.[away];
      if (
        room?.phase === 'duel' &&
        room.actor != null &&
        room.actor !== this.seat &&
        Date.now() - (this.checkedAt || 0) >= PARTNER_CHECK
      ) {
        this.checkedAt = Date.now();
        this.hubSend({ t: 'check' });
      }
      const pause = room && this.hubInfo && this.hubInfo.code === room.code ? this.hubInfo.pause : null,
        paused = pauseInfo(pause, now, this.seat)?.paused;
      const visible =
        this.alive &&
        this.session.connected &&
        room?.players.length === roomSize(room) &&
        room.phase !== 'complete' &&
        Number.isFinite(last) &&
        now - last > AWAY_NOTICE_MS &&
        !paused;
      let el = document.getElementById('collector-reconnect-timer');
      if (!visible) {
        el?.remove();
        return;
      }
      if (!el) {
        el = document.createElement('div');
        el.id = 'collector-reconnect-timer';
        el.setAttribute('role', 'status');
        document.body.append(el);
      }
      const seconds = Math.max(
        0,
        Math.ceil(
          ((room.disconnectLeft?.[away] ?? DEFAULT_RECONNECT_MS) -
            awayCharged(now, last + (room.charged?.[away] || 0), pause)) /
            1000
        )
      );
      const who =
        room.size === 4
          ? teamOf(room, away) === teamOf(room, this.seat)
            ? 'Your partner'
            : room.players[away]?.name || 'An opponent'
          : 'Opponent';
      el.textContent = `${who} disconnected · Reconnect time remaining ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    };
    // Every second: the reconnect countdown, the turn timer and the pause.
    const update = () => {
      draw();
      this.drawTurnTimer();
      this.drawPause();
    };
    update();
    this.countdown = setInterval(update, 1000);
  }
  // Draws the turn clock next to the acting duelist's portrait; it stops counting while connection is lost or a pause is on.
  drawTurnTimer() {
    document.getElementById('collector-turn-timer')?.remove();
    const room = this.room,
      portraits = [
        document.querySelector('.field-character.own'),
        document.querySelector('.field-character:not(.own)')
      ];
    if (!this.alive || room?.phase !== 'duel' || portraits.some(portrait => !portrait)) {
      document.querySelectorAll('.duel-portrait-timer').forEach(el => el.remove());
      return;
    }
    const now = Date.now() + (this.serverOffset || 0),
      paused =
        !this.session.connected ||
        room.seen.some(seenAt => now - seenAt >= SEEN_WITHIN_MS) ||
        !!this.pauseNow(now)?.paused,
      actor = room.actor;
    for (const [index, portrait] of portraits.entries()) {
      const seat = this.portraitSeat(room, index),
        id = 'collector-portrait-timer-' + index;
      let el = document.getElementById(id);
      if (!el) {
        el = document.createElement('div');
        el.id = id;
        el.setAttribute('role', 'timer');
        document.body.append(el);
      }
      const msLeft =
          (room.turnLeft?.[seat] ?? DEFAULT_TURN_MS) -
          (actor === seat && !paused ? Math.max(0, now - room.clockAt) : 0),
        text = clockText(msLeft);
      // Red from a minute left (CITYDRIVER, user 2026-11-24); only the class changes, the CSS does the rest.
      el.className =
        'duel-portrait-timer' +
        (actor === seat ? ' active' : '') +
        (paused ? ' paused' : '') +
        (isLow(msLeft) ? ' low' : '');
      el.textContent = text;
      el.setAttribute('aria-label', `${index === 0 ? 'Your' : 'Opponent'} timer: ${text}${paused ? ' (paused)' : ''}`);
      const box = pageRect(portrait),
        width = Math.max(38, box.width);
      el.style.width = width + 'px';
      el.style.left = Math.max(2, Math.min(pageWidth() - width - 2, box.left + (box.width - width) / 2)) + 'px';
      el.style.top = Math.min(pageHeight() - 22, box.bottom + 3) + 'px';
    }
  }
  // Whose clock a duel portrait shows: you and your opponent, or in a 2v2 room each side's active duelist.
  portraitSeat(room, index) {
    if (room?.size !== 4) return index === 0 ? this.seat : 1 - this.seat;
    const map = duelMap(room),
      mine = map.slot(this.seat) >> 1,
      team = index === 0 ? mine : 1 - mine,
      active = this.game?.activeSeats?.[team] ?? 0;
    return map.seat(team * 2 + active);
  }
  // Pause requests (hub.mjs pauseMessage, user 2026-11-24): null when the server or the mode has none (Draft).
  pauseNow(now = Date.now() + (this.serverOffset || 0)) {
    const hubInfo = this.hubInfo,
      room = this.room;
    if (this.isDraft || !hubInfo || !room || hubInfo.code !== room.code || room.phase !== 'duel') return null;
    return pauseInfo(hubInfo.pause, now, this.seat);
  }
  // The bar redraws only when its buttons change; the countdown text is updated in place.
  drawPause() {
    const bar = this.alive ? pauseBar(this.pauseNow()) : null;
    let el = document.getElementById('collector-pause');
    if (!bar) {
      el?.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'collector-pause';
      el.setAttribute('role', 'status');
      document.body.append(el);
    }
    if (el.dataset.key !== bar.key) {
      el.dataset.key = bar.key;
      el.className = 'collector-pause ' + bar.key;
      el.innerHTML = pauseBarMarkup(bar);
    }
    const clock = el.querySelector('.collector-pause-clock');
    if (clock && clock.textContent !== bar.clock) clock.textContent = bar.clock;
  }
  // The Request pause button in the duel's Options window (mobile.js), or '' when pauses are not offered.
  pauseButton() {
    const info = this.pauseNow();
    if (!info) return '';
    return `<button type="button" data-collector="request-pause" ${info.canAsk ? '' : 'disabled'}>Request pause (${info.left} left)</button>`;
  }
  // Sends a pause request or answer to the hub and updates the local pause state straight away.
  pauseSend(data) {
    const room = this.room;
    if (room?.phase === 'duel' && this.hubSend({ t: 'pause', game: room.game, ...data })) {
      const pause = this.hubInfo?.pause;
      if (pause && data.ask)
        pause.ask = { seat: this.seat, until: Date.now() + (this.serverOffset || 0) + PAUSE_ASK_MS };
      if (pause && 'answer' in data) pause.ask = null;
      this.drawPause();
    }
  }
  // Brings the local engine up to date with the confirmed duel log: creates the TagDuel when a new game starts, applies each logged answer, then draws.
  // A step the engine refuses or a state checksum (event.h) that differs means the players split, so the duel is rebuilt. Also sends the clock vote and the result.
  async updateDuel(room) {
    if (!this.alive || room?.phase !== 'duel' || room !== this.room) return;
    if (!room.hub) {
      if (!this.oldMatchNotice) {
        this.oldMatchNotice = true;
        this.dialog(
          this.isDraft ? 'Draft Duels' : 'Ultimate Collector',
          '<p>This match started on an older version of the game, so it cannot continue here. Reopen it on the version it started on, or surrender it from there.</p>'
        );
      }
      return;
    }
    const key = room.code + ':' + room.game,
      map = duelMap(room),
      engineSeat = map.slot(this.seat);
    let fresh = false;
    if (this.gameKey !== key || !this.game) {
      this.game?.destroy();
      this.game = new TagDuel([...this.content.cards, ...this.content.tokenCards]);
      const created = this.game;
      await created.init();
      if (!this.alive) {
        created.destroy();
        return;
      }
      this.randomCards?.prepare?.(created);
      const setup = this.duelSetup ? await this.duelSetup(room) : {};
      if (!this.alive) {
        created.destroy();
        return;
      }
      if (this.game !== created) return;
      this.gameKey = key;
      this.applied = 0;
      this.shown = -1;
      const order = map.team ? map.order : [[room.first], [1 - room.first]];
      this.game.startTag({
        teams: order.map(seats => seats.map(seat => ({ main: room.decks[seat].main, extra: room.decks[seat].extra }))),
        lp: STARTING_LP,
        enemyLP: STARTING_LP,
        seed: room.seed,
        mode: map.team ? 'team' : 'pvp',
        rules: 2,
        names: order.map(seats => seats.map(seat => this.content.characters[room.players[seat].character].name)),
        ...setup
      });
      fresh = true;
    }
    while (this.applied < room.events.length) {
      const event = room.events[this.applied];
      // A room tool change (hub.mjs MatchHub.admin) takes a step of its own, so the engine's answer count moves with it.
      if (event.admin) {
        try {
          this.game.adminApply({ ...event.admin, side: teamOf(room, event.admin.side) ^ room.first });
        } catch (error) {
          console.warn('Room tool change refused:', error.message);
        }
        this.game.responseNumber++;
        this.applied++;
        continue;
      }
      try {
        this.game.respondFor(map.slot(event.seat), this.applied, decode(structuredClone(event.response)));
      } catch (error) {
        console.warn('Duel step refused:', error.message);
        if (this.applied < this.duelLog.confirmed) {
          this.status = error.message;
          return;
        }
        this.rebuild();
        return;
      }
      this.applied++;
      if (event.h !== undefined && event.h !== this.game.checksum() && !this.splitSeen?.has(key + ':' + this.applied)) {
        (this.splitSeen ??= new Set()).add(key + ':' + this.applied);
        console.warn('Duel state split at step', this.applied);
        this.rebuild();
        return;
      }
    }
    if (fresh || this.shown !== this.applied) {
      const visuals = this.game.visuals.splice(0),
        cues = this.restoring || (fresh && this.applied) ? [] : this.game.cuesFor(engineSeat, visuals);
      const snap = this.game.snapshotFor(engineSeat);
      await this.onDuel(snap, cues);
      if (!this.alive) return;
      this.shown = this.applied;
    }
    if (!this.alive || this.gameKey !== key || !this.game) return;
    // Responses already carry the next actor, so the timer needs a vote only when the two disagree.
    const confirmed = this.duelLog.confirmed === this.applied,
      actor = this.game.respondingSeat === null ? null : map.seat(this.game.respondingSeat),
      turn = this.game.turn || 1,
      clockKey = key + ':' + this.applied;
    if (
      confirmed &&
      this.hubInfo?.game === room.game &&
      (this.hubInfo.actor !== actor || this.hubInfo.turn !== turn) &&
      this.clockSent !== clockKey &&
      this.hubSend({ t: 'clock', game: room.game, number: this.applied, turn, actor })
    )
      this.clockSent = clockKey;
    if (this.game.finished && confirmed && !this.resultSent?.includes(key)) {
      const winner = this.game.finished.player;
      if (
        this.hubSend({
          t: 'result',
          game: room.game,
          n: this.applied,
          winner: winner === 0 || winner === 1 ? winner ^ room.first : 2
        })
      )
        this.resultSent = [...(this.resultSent || []), key];
    }
  }
  // Requests from the duel screen: "emote", "duel-response" (the player's answer, applied at once and sent to the hub) and "surrender".
  async request(action, value) {
    if (action === 'emote') {
      if (this.room?.phase !== 'duel' || !validEmote(value)) return;
      if (Date.now() - (this.lastEmote || 0) < EMOTE_COOLDOWN_MS) return;
      this.lastEmote = Date.now();
      this.hubSend({ t: 'emote', emoji: value, game: this.room.game });
    } else if (action === 'duel-response') {
      // A repeated tap lands here after the prompt was answered, so it is ignored rather than reported.
      const room = this.room,
        log = this.duelLog,
        number = this.applied,
        map = duelMap(room),
        slot = map.slot(this.seat);
      if (!this.game || this.game.respondingSeat !== slot || value.number !== number) return;
      // Discord Dec 9 (Dare Destroyer, Draft): a start-of-Duel relic prompt (Pyramid of Lightning's zone) can belong to the
      // player going second while the hub still holds the first player as the actor. Sending it then was refused, the duel
      // was rebuilt and the same prompt came back, again and again. While the hub has every answer and names someone else,
      // the answer waits here (the prompt stays) and the timer vote that hands the turn over is sent again.
      const hub = this.hubInfo;
      if (
        hub &&
        hub.game === room.game &&
        log.confirmed === number &&
        Number.isInteger(hub.actor) &&
        hub.actor !== this.seat
      ) {
        this.clockSent = null;
        this.shown = -1;
        await this.updateDuel(room);
        throw Error(HUB_HANDOVER_WAIT);
      }
      const response = wire(value.response);
      // The prompt was cleared on the tap, so a refused answer has to put it back.
      try {
        this.game.respondFor(slot, number, decode(structuredClone(response)));
      } catch (error) {
        this.shown = -1;
        await this.updateDuel(room);
        throw error;
      }
      this.applied++;
      const nextActor = this.game.respondingSeat === null ? null : map.seat(this.game.respondingSeat),
        turn = this.game.turn || 1,
        checksum = this.game.checksum(),
        packet = { t: 'r', game: room.game, n: number, response, nextActor, turn, h: checksum };
      log.events[number] = { seat: this.seat, response };
      log.outbox.set(number, packet);
      this.queueMove(packet);
      // No echo soon means a dead socket; finding out now beats the next routine ping.
      clearTimeout(this.probe);
      this.probe = setTimeout(() => {
        if (log.outbox.size) this.hub?.ping();
      }, PROBE_AFTER);
      // The answer is already on screen; it reaches the hub when the link allows. The clock display follows at once.
      if (this.hubInfo) {
        this.hubInfo.actor = nextActor;
        this.hubInfo.turn = Math.max(this.hubInfo.turn || 1, turn);
        this.overlay(room);
      }
      await this.updateDuel(room);
      return;
    } else if (action === 'surrender') {
      await this.accept(await this.api('surrender', { game: this.room.game, turn: this.game?.turn }));
    }
    this.schedule();
  }
  // Draws the screen for this.mode.
  render() {
    syncOnlineChat(this);
    if (!this.alive || this.mode === 'duel') return;
    document.querySelectorAll('.duel-portrait-timer').forEach(el => el.remove());
    clearDuelEmotes();
    if ((this.mode === 'editor' || this.mode === 'siding') && this.draft) {
      this.renderDeckEditor();
      return;
    }
    const oldScroll = this.root.querySelector('.collector-content')?.scrollTop || 0,
      oldCards = this.root.querySelector('.cardgrid')?.scrollTop || 0,
      keepScroll = this.lastRenderedMode === this.mode;
    this.lastRenderedMode = this.mode;
    const duelist = this.duelist,
      room = this.room;
    let body = '';
    if (this.mode === 'roster') {
      body =
        (collectorLanding(this.data.duelists) === 'introduction' ? collectorIntroductionMarkup() : '') +
        collectorRosterMarkup(this.data.duelists, this.content.characters);
    } else if (this.mode === 'import') {
      body =
        '<h2>Choose a saved run</h2><p>This permanently moves the selected save out of single player.</p><div class="save-slot-grid">' +
        this.getSlots()
          .map(slot => {
            const run = slot.run,
              characterInfo = run ? this.content.characters[run.character] : null,
              inDuel = run?.stage === 'duel',
              eligible = run && characterInfo && !characterInfo.copycat && !inDuel && !run.cheated;
            return `<button class="save-slot" data-collector="select-import" data-source="${slot.slot}" ${eligible ? '' : 'disabled'}><span class="slot-number">Slot ${slot.slot}${characterInfo ? ' · ' + esc(characterInfo.name) : ''}</span><span class="slot-portrait">${characterInfo ? `<img src="assets/${esc(characterInfo.sprite)}" alt="${esc(characterInfo.name)}">` : ''}</span><span class="slot-detail">${run ? `Loop ${(run.loop || 0) + 1} · Duel ${Math.min(9, (run.round || 0) + 1)}/9<br>${Number(run.lp || 0).toLocaleString()} LP<br><small>Last played: ${esc(lastPlayed(run.last_played_at))}</small>` : 'Empty'}</span><b class="slot-action">${inDuel ? 'In a duel: import it between duels' : eligible ? 'Select this run' : run?.cheated ? 'Changed with cheats: cannot be imported' : run ? 'Copycat cannot be imported' : 'Empty'}</b></button>`;
          })
          .join('') +
        '</div>';
    } else if (this.mode === 'import-name') {
      const saved = this.getSlots().find(slot => slot.slot === this.importSource),
        characterInfo = this.content.characters[saved.run.character];
      body = `<section class="tag-join-screen"><h2>Name your duelist</h2><p>Slot ${saved.slot} · ${esc(characterInfo.name)}</p><label for="collector-name">Duelist name</label><input id="collector-name" maxlength="32" autocomplete="off"><p>This permanently moves this save out of single player.</p>${(saved.run.pool || []).some(isRandomCard) ? '<p class="collector-random-note">Randomized cards are banned in Ultimate Collector: they stay behind.</p>' : ''}<div>${button('Back', 'import-back')}${button('Import', 'move', `data-source="${saved.slot}"`)}</div></section>`;
    } else if (this.mode === 'shadow') {
      body = this.resultMarkup(false);
    } else if (this.mode === 'home') {
      const legal = this.validateDeck(duelist.draftDeck || duelist.deck, duelist.pool, this.content.cards).length === 0;
      body =
        `<h2>${esc(duelist.name)} · ${rankFor(duelist.wins)}</h2><div class="collector-home">${button('Edit deck', 'edit')}${button('Duelist history', 'history', legal ? '' : 'disabled')}${button('Host', 'host', legal ? '' : 'disabled')}${button('Join', 'join', legal ? '' : 'disabled')}${button('Quick Match', 'quick', `class="quick-match-button" ${legal ? '' : 'disabled'}`)}</div>${legal ? `<p class="collector-listing">${listingFields()}</p>` : ''}` +
        (legal ? '' : '<p>Build a legal Main Deck to unlock the other options.</p>');
    } else if (this.mode === 'join') {
      body =
        '<section class="tag-join-screen"><h2>Join a room</h2>' +
        (this.roomBrowser ??= new RoomBrowser()).markup(this.content, 'data-collector') +
        '<label for="collector-code">Enter room code</label><input id="collector-code" maxlength="5" autocapitalize="characters" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="ABCDE" aria-label="Room code"><div>' +
        button('Back', 'home') +
        button('Join', 'join-room') +
        '</div></section>';
    } else if (this.mode === 'waiting') {
      body = `<section class="tag-room collector-room"><div class="tag-room-heading"><div><small>ROOM CODE</small><div class="room-code-chat-row">${roomCodeControl(room.code)}${chatSlot('portrait')}</div></div><h2>${room.players.length} / 2 players</h2></div><div class="tag-room-players">${[
        0, 1
      ]
        .map(seat => {
          const player = room.players[seat],
            characterInfo = player ? this.content.characters[player.character] : null;
          return `<div class="tag-player-portrait ${player ? '' : 'tag-empty'}">${characterInfo ? `<img src="assets/${esc(characterInfo.sprite)}" alt="${esc(characterInfo.name)}">` : ''}<strong>${player ? esc(player.name) : 'Waiting for opponent'}</strong></div>`;
        })
        .join(
          ''
        )}</div><p>${room.players.length === 2 ? 'Opponent joined. Preparing the duel…' : 'Waiting for an opponent…'}</p>${button('Cancel room', 'leave')}</section>`;
    } else if (this.mode === 'history') {
      body =
        `<h2>${rankFor(duelist.wins)} · ${duelist.wins} match wins</h2>` +
        duelist.history
          .map(
            entry =>
              `<section class="panel"><h3>${entry.won ? 'Won' : 'Lost'} against ${esc(entry.opponent || 'opponent')}</h3><p>${esc(entry.reason)}</p><p>${(entry.games || []).map(game => `Game ${game.game}: ${esc(game.result)} · ${game.turns} turns`).join('<br>')}</p><div class="collector-cards">${(entry.cards || []).map(id => this.cardTile(id, 'inspect')).join('')}</div></section>`
          )
          .join('');
    } else if (this.mode === 'victory') {
      body = this.resultMarkup(true);
    } else if (this.mode === 'prizes') {
      const limitsByName = new Map();
      for (const card of this.content.cards)
        limitsByName.set(card.name, Math.min(limitsByName.get(card.name) ?? MAX_COPIES, LIMITS[card.id] ?? MAX_COPIES));
      body = `<h2>Match won · ${rankFor(duelist.wins)}</h2>`;
      if (room.claimed)
        body += '<p>Your prize cards are in your collection.</p>' + button('Return to roster', 'roster');
      else {
        const ownDeck = duelist.draftDeck || duelist.deck;
        body += `<div class="collector-prizes"><p class="draft-count">${this.prizeSet?.size || 0} / 5 prize cards selected</p><p class="draft-inspect-help">Tap to select · Hold a card to inspect · Drag to scroll</p>${ownDeck?.main ? button(this.showOwnDeck ? 'Hide your deck' : 'View your deck', 'own-deck', `class="collector-own-toggle" aria-expanded="${!!this.showOwnDeck}"`) : ''}${
          this.showOwnDeck && ownDeck?.main
            ? ownDeckMarkup(
                ownDeck,
                id => this.cardById(id),
                this.image,
                card => collectorLimitIcon(limitsByName.get(card?.name) ?? MAX_COPIES)
              )
            : ''
        }<div class="cardgrid">${room.prizes
          .map((id, index) => {
            const card = this.content.cards.find(candidate => candidate.id === id),
              selected = this.prizeSet?.has(index);
            return `<button class="cardbtn ${selected ? 'selected' : ''}" data-collector="prize" data-index="${index}" data-id="${id}" aria-pressed="${!!selected}">${collectorLimitIcon(limitsByName.get(card?.name) ?? MAX_COPIES)}<img src="${this.image(id)}" alt="${esc(card?.name)}"><span>${esc(card?.name)}</span></button>`;
          })
          .join(
            ''
          )}</div><button class="duel-confirm collector-prize-confirm" data-collector="claim" aria-label="Claim five selected cards" title="Claim five selected cards" ${this.prizeSet?.size === PRIZE_CARDS ? '' : 'disabled'}><span class="duel-decision-icon" aria-hidden="true">✓</span></button></div>`;
      }
    }
    if (this.mode === 'siding' && room.ready.every(Boolean) && room.nextFirst == null) {
      body += `<div class="collector-first-overlay"><section role="dialog" aria-modal="true" aria-label="Choose who starts"><h2>${room.chooser === this.seat ? 'Choose who starts' : 'Waiting for opponent'}</h2><p>${room.chooser === this.seat ? 'Siding is complete. You lost the previous duel, so you choose who starts.' : 'Siding is complete. Your opponent is choosing who starts.'}</p>${room.chooser === this.seat ? button('I go first', 'first', 'data-first="' + this.seat + '"') + button('Opponent goes first', 'first', 'data-first="' + (1 - this.seat) + '"') : ''}</section></div>`;
    }
    if (this.mode === 'home')
      body += `<div class="collector-delete-corner">${button('Delete Collector', 'delete-collector')}</div>`;
    this.root.innerHTML = `<div class="collector-page"><header><h1>Ultimate Collector</h1><small>${room && room.phase !== 'complete' && this.mode !== 'waiting' ? 'Room ' + esc(room.code) : ''}</small>${chatSlot()}${button('Help', 'help')}${button('Back', 'back')}</header><div class="collector-content">${this.status ? `<p role="status">${esc(this.status)}</p>` : ''}${body}</div></div>`;
    if (keepScroll) {
      this.root.querySelector('.collector-content').scrollTop = oldScroll;
      const grid = this.root.querySelector('.cardgrid');
      if (grid) grid.scrollTop = oldCards;
    }
  }
  // Victory or defeat panel
  resultMarkup(won) {
    const duelist = this.duelist,
      characterInfo = this.content.characters[duelist.character];
    return `<section class="collector-result ${won ? 'triumph' : 'shadow-realm'}">${won ? '<div class="collector-result-aura" aria-hidden="true"></div>' : `<div class="collector-defeat-particles" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="--x:${(i * 37 + 11) % 100}%;--y:${(i * 53 + 7) % 100}%;--size:${2 + (i % 4)}px;--drift:${(i % 2 ? 1 : -1) * (12 + (i % 23))}px;--duration:${8 + (i % 7)}s;--delay:-${i * 0.73}s"></i>`).join('')}</div>`}<img class="collector-result-portrait" src="assets/${esc(characterInfo.sprite)}" alt="${esc(characterInfo.name)}"><p class="collector-result-kicker">${won ? 'The Gods favored you' : 'THE SHADOWS HAVE CLAIMED YOU'}</p><h2>${won ? 'VICTORY' : 'YOUR DUELIST WAS SENT TO THE SHADOW REALM'}</h2><p class="collector-result-name">${esc(duelist.name)}</p><p>${won ? `${rankFor(duelist.wins)} · Your collection lives on.` : 'This duelist and their collection are lost forever.'}</p>${button(won ? 'Claim your five prize cards' : 'Return to Ultimate Collector', won ? 'open-prizes' : 'roster')}</section>`;
  }
  // One card button (data-collector=<action>, data-index, data-id)
  cardTile(id, action, index = id, selected = false) {
    const card = this.content.cards.find(candidate => candidate.id === id);
    return `<div class="collector-card ${selected ? 'selected' : ''}">${button(`<img src="${this.image(id)}" alt="${esc(card?.name)}"><span>${esc(card?.name)}</span>`, action, `data-index="${index}" data-id="${id}"`)}${action === 'inspect' ? '' : button('Inspect', 'inspect', `data-id="${id}"`)}</div>`;
  }
  // Card from the content, via a cached Map
  cardById(id) {
    this.cardIndex ??= new Map(this.content.cards.map(card => [card.id, card]));
    return this.cardIndex.get(id);
  }
  // Copies of a card name allowed across decks (the lowest limit of any printing)
  nameLimit(name) {
    if (!this.nameLimits) {
      this.nameLimits = new Map();
      for (const card of this.content.cards)
        this.nameLimits.set(
          card.name,
          Math.min(this.nameLimits.get(card.name) ?? MAX_COPIES, LIMITS[card.id] ?? MAX_COPIES)
        );
    }
    return this.nameLimits.get(name) ?? MAX_COPIES;
  }
  // The deck editor works like solo, Tag and Draft Duels (user, 2026-11-21): search window, type tabs, Deck status, Sort,
  // Deselect, stacks, paging and the wide-screen split (deck-editor-view.js). Sections are Deck (Main + Fusion, the Extra
  // Deck tab shows the Fusion Monsters) and Side Deck; siding shows every match card, selected = in the Deck.
  editorPage() {
    const siding = this.mode === 'siding',
      room = this.room,
      pool = siding ? deckCards(room.startDecks[this.seat]) : this.duelist.pool,
      lookup = id => this.cardById(id),
      info = this.content.artifactInfo;
    if (!this.zones || this.zones.length !== pool.length) this.zones = zonesFor(pool, this.draft);
    this.section = !siding && this.section === 'side' ? 'side' : 'deck';
    this.deckFilter ??= 'All';
    this.deckSort ??= savedDeckSort(COLLECTOR_DECK_SORTS);
    this.deckStatus ??= savedDeckStatus();
    if (this.isDraft && this.deckStatus === 'Marked') this.deckStatus = 'First';
    this.draft = deckFromZones(pool, this.zones);
    // Card marks (★/✕) come from the run the duelist was imported from (collector.py, user 2026-11-24).
    const marks = this.isDraft ? null : this.duelist.card_marks || {};
    const view = sectionView(this.zones, this.section, siding),
      ids = view.visible.map(i => pool[i]),
      run = {
        pool: ids,
        artifacts: [],
        curses: [],
        challenge_level: 0,
        new_cards_from: ids.length,
        ...(marks ? { card_marks: marks } : {})
      };
    this.editorView = { ...view, run, pool };
    const used = nameCounts(pool, this.zones, id => lookup(id)?.name),
      limit = id => this.nameLimit(lookup(id)?.name);
    const order = deckOrder(this, {
        pool: ids,
        selected: view.selected,
        lookup,
        run,
        info,
        searchKey: COLLECTOR_SEARCH
      }),
      inDeck = new Set(view.selected);
    // One deck editor tile for the card at `index` of the visible cards.
    const tile = index =>
        deckCardButton({
          id: ids[index],
          index: index,
          card: lookup(ids[index]),
          run,
          info,
          image: this.image,
          selected: inDeck.has(index),
          attrs: 'data-collector="toggle"',
          extra: collectorLimitIcon(limit(ids[index]))
        }),
      cardMarkup = marks ? index => markTile(tile(index), run, ids[index]) : tile;
    // A name at its limit counts as full, so a stack's next tap takes its copies out; siding keeps every card.
    const stack = {
      run,
      attr: 'data-index',
      extra: 'data-collector="toggle"',
      limit: siding ? null : id => (used.get(lookup(id)?.name) || 0) >= limit(id)
    };
    const deck = this.draft,
      errors = this.validateDeck(deck, pool, this.content.cards, siding ? room.startDecks[this.seat] : null),
      target = siding ? room.startDecks[this.seat].main.length : MIN_MAIN_DECK;
    // The two sections lead the filter row, so short landscape phones keep the card area.
    const sections = siding
      ? ''
      : [
          ['deck', 'Deck'],
          ['side', 'Side Deck']
        ]
          .map(([section, label]) =>
            button(
              label,
              'section',
              `data-section="${section}" class="${this.section === section ? 'active' : ''}" aria-pressed="${this.section === section}"`
            )
          )
          .join('') + '<span class="collector-section-gap" aria-hidden="true"></span>';
    // Ready locks the deck; Unready opens it again (CITYDRIVER, 2026-11-26).
    const readied = siding && room.ready[this.seat];
    const arrow = readied
      ? button('Unready', 'unready', 'class="collector-unready" title="Change your deck again"')
      : `<button class="tag-choose-opponent draft-next deck-count-arrow" data-collector="${siding ? 'ready' : 'home'}" ${siding && errors.length ? 'disabled' : ''} aria-label="${siding ? 'Ready for next duel' : 'Back'}" title="${siding ? 'Ready for next duel' : 'Back'}"><span><span class="tag-next-label"><strong>${deck.main.length}/${target}${siding ? '' : '+'}</strong></span></span></button>`;
    const footer = `<footer class="collector-deck-footer"><p>${errors.map(esc).join('<br>') || (siding ? 'Deck sizes restored. Ready for the next duel.' : 'Deck is legal.')}</p>${siding ? button('Reset changes', 'reset-siding') + `<p>${room.ready[1 - this.seat] ? 'Opponent ready' : 'Waiting for opponent to finish siding'}</p>` : '<span>Changes saved automatically</span>'}</footer>`;
    // The deck editor's buttons; between duels (siding) there is no Deselect all.
    const action = (label, name, attrs) => (siding && name === 'deselect-all' ? '' : button(label, name, attrs));
    return `<div class="page draft-deck-page collector-deck-editor${siding ? ' collector-siding' : ''}"><header><h2>Ultimate Collector</h2>${chatSlot()}<div class="tools">${button('Help', 'help')}${button('Back', 'back')}</div></header><div class="scroll draft-scroll collector-deck-scroll">${this.status ? `<p role="status">${esc(this.status)}</p>` : ''}${siding && this.notice ? `<p role="status" class="collector-timeout-notice">${esc(this.notice)}</p>` : ''}<div class="draft-summary"><div><p class="draft-count">${deck.main.length} / ${siding ? target : '40–60'} main · ${deck.side.length} / 15 side · ${deck.extra.length} / 15 Fusion</p>${typeBreakdown(deck.main, lookup)}<p class="draft-inspect-help">${siding ? 'Tap a card to move it between Main and Side (Fusion cards use Fusion).' : 'Tap to select'} · Hold a card to inspect · Drag to scroll</p></div>${arrow}</div>${deckToolbar(this, { searchKey: COLLECTOR_SEARCH, sorts: COLLECTOR_DECK_SORTS, idPrefix: 'collector', action }).replace('<div class="draft-tabs deck-filter-row">', '<div class="draft-tabs deck-filter-row">' + sections)}${deckCardsArea(this, order, view.selected, cardMarkup, stack)}</div>${footer}</div>`;
  }
  // Draws the deck editor / siding screen.
  renderDeckEditor() {
    const room = this.room,
      keep = saveDeckScroll(this.root.querySelector('.collector-deck-scroll'));
    this.lastRenderedMode = this.mode;
    const overlay =
      this.mode === 'siding' && room.ready.every(Boolean) && room.nextFirst == null
        ? `<div class="collector-first-overlay"><section role="dialog" aria-modal="true" aria-label="Choose who starts"><h2>${room.chooser === this.seat ? 'Choose who starts' : 'Waiting for opponent'}</h2><p>${room.chooser === this.seat ? 'Siding is complete. You lost the previous duel, so you choose who starts.' : 'Siding is complete. Your opponent is choosing who starts.'}</p>${room.chooser === this.seat ? button('I go first', 'first', 'data-first="' + this.seat + '"') + button('Opponent goes first', 'first', 'data-first="' + (1 - this.seat) + '"') : ''}</section></div>`
        : '';
    this.root.innerHTML = this.editorPage() + overlay;
    restoreDeckScroll(this.root.querySelector('.collector-deck-scroll'), keep);
    if (!this.isDraft)
      searchMarks(COLLECTOR_SEARCH, () => (this.editorView?.run?.card_marks ? this.editorView.run : null));
    const view = this.editorView;
    wireDeckToolbar(this.root, this, {
      searchKey: COLLECTOR_SEARCH,
      cards: () => view.visible.map(i => this.cardById(view.pool[i])).filter(Boolean),
      idPrefix: 'collector',
      render: () => this.render()
    });
    if (this.mode === 'editor') deckReadyFeedback(this.root, this.draft.main.length, MIN_MAIN_DECK, this);
    if (!this.onEditorResize && typeof window !== 'undefined') {
      let timer = 0;
      this.onEditorResize = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (this.alive && ['editor', 'siding'].includes(this.mode) && this.editorView) this.checkCollectorSplit();
        }, RESIZE_DEBOUNCE_MS);
      };
      window.addEventListener('resize', this.onEditorResize, { passive: true });
    }
    this.checkCollectorSplit();
  }
  // A tile's ★/✕ (card-marks.js; mobile.js routes the tap here). Shown at once, then kept in collector.json.
  // Cycles a card's mark (card-marks.js) and saves it; not available in Draft rooms.
  cycleMark(el) {
    const view = this.editorView;
    if (this.isDraft || !this.duelist || !view?.run?.card_marks || !['editor', 'siding'].includes(this.mode)) return;
    const id = Number(el.dataset.cardMark),
      next = nextMark(cardMark(view.run, id)),
      marks = { ...view.run.card_marks };
    if (next) marks[id] = next;
    else delete marks[id];
    view.run.card_marks = marks;
    this.duelist.card_marks = marks;
    paintMarks(this.root, view.run, id);
    playUISound('deck-select');
    const duelist = this.duelist;
    return this.enqueue(async () => {
      this.data = await this.backend('collector-mark', { id: duelist.id, card: id, mark: next });
      const fresh = this.data.duelists.find(row => row.id === duelist.id);
      if (fresh && this.duelist?.id === duelist.id) {
        fresh.card_marks = this.duelist.card_marks || fresh.card_marks;
        this.duelist = fresh;
      }
    });
  }
  // Re-draws the editor when the window width crosses the wide-screen split
  checkCollectorSplit() {
    if (updateDeckSplit(this, this.root.querySelector('.collector-deck-scroll'))) this.renderDeckEditor();
  }
  // A tap keeps what it meant when it was drawn (deck-stacks.js tapIntent), like solo and Tag.
  tapCard(el) {
    const view = this.editorView,
      siding = this.mode === 'siding',
      { toggles } = applyTaps(view.run, view.selected, [steadyTap(view.run, tapIntent(el, 'index'))]);
    for (const visibleIndex of toggles) {
      const poolIndex = view.visible[visibleIndex];
      if (poolIndex !== undefined)
        toggleZone(
          this.zones,
          poolIndex,
          this.section,
          siding,
          !!(this.cardById(view.pool[poolIndex])?.data.type & TYPE_FUSION)
        );
    }
    this.draft = deckFromZones(view.pool, this.zones);
  }
  // Handles every data-collector action of every screen (a long switch).
  async action(action, el = { dataset: {} }) {
    const dataset = el.dataset;
    if (action === 'delete-collector') {
      if (this.mode !== 'home') return;
      this.dialog(
        'Delete Collector?',
        `<p>Permanently delete <b>${esc(this.duelist.name)}</b> and their collection? This frees their slot and cannot be undone in the game.</p>${button('Cancel', 'cancel-delete')}${button('Delete Collector', 'confirm-delete')}`
      );
      return;
    }
    if (action === 'cancel-delete') {
      document.querySelector('dialog[open]')?.close();
      return;
    }
    if (action === 'confirm-delete') {
      if (this.mode !== 'home') return;
      await this.sync(await this.api('delete'));
      this.data = await this.backend('collector-delete', { id: this.duelist.id });
      document.querySelector('dialog[open]')?.close();
      clearTimeout(this.timer);
      this.duelist = null;
      this.room = null;
      this.mode = 'roster';
      this.render();
      return;
    }
    if (action === 'open-prizes') {
      this.prizeRoom = this.room.code;
      this.mode = 'prizes';
      this.render();
      return;
    }
    if (action === 'own-deck') {
      this.showOwnDeck = !this.showOwnDeck;
      this.render();
      return;
    }
    if (action === 'request-pause') {
      document.querySelector('dialog[open]')?.close();
      if (this.pauseNow()?.canAsk) this.pauseSend({ ask: true });
      return;
    }
    if (action === 'pause-accept' || action === 'pause-decline') {
      if (this.pauseNow()?.asked) this.pauseSend({ answer: action === 'pause-accept' });
      return;
    }
    if (action === 'pause-resume') {
      if (this.pauseNow()?.mine) this.pauseSend({ resume: true });
      return;
    }
    if (action === 'help') {
      this.dialog('Ultimate Collector', collectorIntroductionMarkup());
      return;
    }
    if (action === 'inspect') {
      this.inspect(+dataset.id);
      return;
    }
    if (action === 'exit' || action === 'back') {
      if (this.room && this.room.phase !== 'complete') {
        this.dialog(
          'Leave Ultimate Collector?',
          `<p>Your match remains active. Reopen Ultimate Collector within five minutes to reconnect or your duelist will be lost.</p>${button('Leave and reconnect later', 'exit-now')}`
        );
        return;
      }
      if (this.mode === 'roster') {
        this.destroy();
        await this.onExit();
        return;
      }
      this.mode = ['editor', 'history', 'join'].includes(this.mode)
        ? 'home'
        : this.mode === 'import-name'
          ? 'import'
          : 'roster';
      this.render();
      return;
    }
    if (action === 'exit-now') {
      document.querySelector('dialog[open]')?.close();
      this.destroy();
      await this.onExit();
      return;
    }
    if (action === 'roster') {
      this.room = null;
      this.mode = 'roster';
      this.duelist = null;
      this.render();
      return;
    }
    if (action === 'select') {
      this.duelist = this.data.duelists.find(row => row.status === 'alive' && row.slot === +dataset.collectorSlot);
      if (!this.duelist) return;
      await this.connectionReady;
      const pending = this.registrations?.get(this.duelist.id);
      let result;
      try {
        result = pending ? await pending : await this.api('register', { duelist: this.duelist });
      } catch {
        result = await this.api('register', { duelist: this.duelist });
      }
      this.registrations?.delete(this.duelist.id);
      if (!this.alive) return;
      await this.accept(result);
      this.schedule();
      return;
    }
    if (action === 'home') {
      this.mode = 'home';
    }
    if (action === 'import-back') {
      this.mode = 'import';
    }
    if (action === 'select-import') {
      const saved = this.getSlots().find(slot => slot.slot === +dataset.source);
      if (saved?.run?.stage === 'duel') {
        this.dialog('Ultimate Collector', `<p>${BETWEEN_DUELS}</p>`);
        return;
      }
      if (!saved?.run || saved.run.cheated || this.content.characters[saved.run.character]?.copycat) return;
      this.importSource = +dataset.source;
      this.mode = 'import-name';
    }
    if (action === 'import') {
      this.importSlot = +dataset.collectorSlot;
      this.mode = 'import';
    }
    // A second tap queued behind a finished import would ask to move the now-empty slot again.
    if (action === 'move') {
      if (this.mode !== 'import-name') return;
      await this.connectionReady;
      const name = document.getElementById('collector-name').value;
      this.data = await this.backend('collector-import', { source: +dataset.source, slot: this.importSlot, name });
      this.duelist = this.data.duelists.find(row => row.status === 'alive' && row.slot === this.importSlot);
      await this.accept(await this.api('register', { duelist: this.duelist }));
      return;
    }
    if (action === 'edit') {
      this.draft = structuredClone(this.duelist.draftDeck || this.duelist.deck);
      this.zones = null;
      this.section = 'deck';
      this.deckOrderKey = null;
      resetDeckFilters(this, COLLECTOR_SEARCH, false);
      this.mode = 'editor';
    }
    if (action === 'section') {
      this.section = dataset.section;
      this.deckOrderKey = null;
      if (this.mode !== 'siding') this.mode = 'editor';
    }
    if (action === 'deck-filter') this.deckFilter = dataset.filter;
    if (action === 'deselect-all' && this.mode === 'editor') {
      this.dialog(
        'Deselect all?',
        `<p>Take every card out of your deck?</p>${button('Deselect all', 'deselect-all-confirm', 'class="primary"')}`
      );
      return;
    }
    if (action === 'reset-siding' && this.mode === 'siding') {
      this.draft = structuredClone(this.room.decks[this.seat]);
      this.zones = null;
    }
    if (action === 'deselect-all-confirm' && this.mode === 'editor' && this.zones) {
      document.querySelector('dialog[open]')?.close();
      const side = this.section === 'side';
      this.zones = this.zones.map(zone =>
        (side ? zone === 'side' : zone === 'main' || zone === 'extra') ? null : zone
      );
      this.draft = deckFromZones(this.duelist.pool, this.zones);
    }
    if (['toggle', 'reset-siding'].includes(action) && this.mode === 'siding' && this.room?.ready?.[this.seat]) {
      this.status = 'You are ready. Press Unready to change your deck.';
      this.render();
      return;
    }
    if (action === 'toggle' && (this.mode === 'editor' || this.mode === 'siding') && this.editorView) {
      this.tapCard(el);
      playUISound('deck-select');
    }
    if (this.mode === 'editor' && ['toggle', 'deselect-all-confirm'].includes(action)) {
      this.data = await this.backend('collector-draft', { id: this.duelist.id, deck: this.draft });
      this.duelist = this.data.duelists.find(row => row.id === this.duelist.id);
    }
    if (action === 'history') this.mode = 'history';
    if (action === 'host' || action === 'join-room') {
      await this.sync(await this.api('deck', { deck: this.duelist.draftDeck || this.duelist.deck }));
      const result = await this.api(
        action === 'host' ? 'host' : 'join',
        action === 'host'
          ? listingBody(this.duelist.name)
          : { code: document.getElementById('collector-code')?.value, watch: true }
      );
      if (this.spectate(result.spectate, true)) return;
      await this.accept(result);
      this.schedule();
      return;
    }
    if (action === 'join') {
      this.mode = 'join';
      (this.roomBrowser ??= new RoomBrowser()).reset();
      queueMicrotask(() => this.loadRooms());
    }
    // Room list (room-list.js): a listed room joins like a typed code; Draft Duels shares this.
    if (action === 'room-refresh') {
      this.loadRooms();
      return;
    }
    if (action === 'room-page') {
      this.roomBrowser?.setPage(dataset.page);
      this.redrawRooms();
      return;
    }
    if (action === 'watch-listed') {
      const code = el.dataset.code || '';
      if (/^[A-Z2-9]{5}$/.test(code)) this.spectate({ code }, false);
      return;
    }
    if (action === 'join-listed') {
      const input = document.getElementById('collector-code'),
        code = el.dataset.code || '';
      if (!input || !/^[A-Z2-9]{5}$/.test(code)) return;
      input.value = code;
      return this.action('join-room', el);
    }
    if (action === 'leave') {
      await this.accept(await this.api('leave'));
      return;
    }
    // Quick Match (user, 2026-12-10; quick-match.js): anyone on the same build meets; the first queued hosts a private room.
    if (action === 'quick') {
      if (this.mode !== 'home' || (this.room && this.room.phase !== 'complete')) return;
      this.startQuickMatch();
      return;
    }
    if (action === 'quick-cancel') {
      this.quick?.cancel();
      return;
    }
    if (action === 'ready') {
      this.status = '';
      await this.accept(await this.api('side', { deck: this.draft }));
      this.schedule();
      return;
    }
    if (action === 'unready') {
      this.status = '';
      await this.accept(await this.api('unready'));
      this.schedule();
      return;
    }
    if (action === 'first') {
      await this.accept(await this.api('first', { first: +dataset.first }));
      this.schedule();
      return;
    }
    if (action === 'prize') {
      this.prizeSet ??= new Set();
      const index = +dataset.index;
      if (this.prizeSet.has(index)) this.prizeSet.delete(index);
      else if (this.prizeSet.size < PRIZE_CARDS) this.prizeSet.add(index);
    }
    if (action === 'claim') {
      await this.accept(await this.api('prizes', { indices: [...this.prizeSet] }));
      this.prizeSet.clear();
      return;
    }
    this.render();
  }
  // Quick Match driver for an Ultimate Collector duelist: host and join are the Host and Join buttons' calls, unlisted.
  // Starts matchmaking (quick-match.js): it hosts or joins a room through the same calls the buttons use.
  startQuickMatch() {
    this.quick?.cancel();
    const duelist = this.duelist;
    this.quick = new QuickMatch({
      mode: 'collector',
      attr: 'data-collector',
      dialog: (title, html) => this.dialog(title, html),
      endpoint: async () => this.endpoint,
      ticket: () => ({
        id: duelist.id,
        name: duelist.name,
        character: duelist.character,
        version: roomVersion(replayVersion)
      }),
      nameOf: player => player.name || this.content.characters[player.character]?.name || '',
      portrait: player => {
        const characterInfo = this.content.characters[player.character];
        return characterInfo ? `<img src="assets/${esc(characterInfo.sprite)}" alt="">` : '';
      },
      host: () =>
        this.queued(async () => {
          await this.sync(await this.api('deck', { deck: this.duelist.draftDeck || this.duelist.deck }));
          await this.accept(await this.api('host'));
          this.schedule();
          return this.room?.code;
        }),
      join: code =>
        this.queued(async () => {
          await this.sync(await this.api('deck', { deck: this.duelist.draftDeck || this.duelist.deck }));
          await this.accept(await this.api('join', { code }));
          this.schedule();
        }),
      arrived: () => !!this.room && this.room.players?.length >= roomSize(this.room),
      abandon: () =>
        this.queued(async () => {
          if (this.room?.phase === 'waiting') await this.accept(await this.api('leave'));
        })
    });
    this.quick.start();
  }
  // Stops everything this screen started (timers, socket, listeners, the running duel).
  destroy() {
    this.quick?.cancel();
    this.alive = false;
    setChatPlace(null);
    if (this.onEditorResize) window.removeEventListener('resize', this.onEditorResize);
    this.closeHub();
    clearInterval(this.countdown);
    document.getElementById('collector-reconnect-timer')?.remove();
    document.getElementById('collector-pause')?.remove();
    document.getElementById('collector-turn-timer')?.remove();
    document.querySelectorAll('.duel-portrait-timer').forEach(el => el.remove());
    clearDuelEmotes();
    clearTimeout(this.timer);
    this.game?.destroy();
    document.removeEventListener('click', this.click, true);
    clearTimeout(this.hold);
    document.removeEventListener('pointerdown', this.down);
    document.removeEventListener('pointermove', this.move);
    document.removeEventListener('pointerup', this.cancelHold);
    document.removeEventListener('pointercancel', this.cancelHold);
  }
}
