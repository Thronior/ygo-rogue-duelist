// One online Tag room as seen by this device. TagSession joins a room through TagPeer (tag-peer.js: WebRTC with a hub
// fallback), exchanges a hello, then keeps both devices on the same run: the host (seat 0) runs the campaign in Python
// (backend) and sends the guest (seat 1) its view; during a duel both devices run their own TagDuel (tag-duel.js) from
// one shared log of answers. Created by tag-ui.js, collector-ui.js and spectate-ui.js (spectators use the exports below
// to check the host).

import { partnerSleeve } from './sleeves.js';
import { phaseCheckpoint } from './state-update.js';
import { validEmote, showDuelEmote, clearDuelEmotes } from './duel-emotes.js';
import { storeReplay, saveRecording, captureBehaviour, uploadBehaviour, sendUnsentFlags } from './replays.js';
import { TagPeer } from './tag-peer.js';
import { TagDuel } from './tag-duel.js';
import { M } from './duel.js';
import { replayVersion } from './replay-version.js';
import { modsInfo } from './mod-loader.js';
import { isDuelAdmin, isRunAdmin, showAdminText } from './room-admin.js';
import {
  CHAT_HISTORY,
  CHAT_FRAME_MAX,
  frameTooLarge,
  readChatFrame,
  hubChatSender,
  isSpectatorSeat
} from './chat-core.js';
import { receiveChatFrame, chatHistoryFrames } from './online-chat.js';
import { UNSAFE_KEYS } from './safe-json.js';
import { noteTagResult } from './online-record.js';
// Chat frames travel on the same link but go to online-chat.js before anything else.
const isChatKind = frame =>
  !!frame && typeof frame === 'object' && (frame.kind === 'chat' || frame.kind === 'chat-history');
// A JSON-safe copy: BigInts (the engine uses them) become { __bigint: "..." }; decode() reverses it.
const encode = value =>
  JSON.parse(JSON.stringify(value, (_, item) => (typeof item === 'bigint' ? { __bigint: String(item) } : item)));
// Prototype keys are dropped, never written back (a partner's "__proto__" key would otherwise set the frame's prototype).
export const decode = value => {
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 1 && Object.prototype.hasOwnProperty.call(value, '__bigint')) return BigInt(value.__bigint);
    for (const key of keys) {
      if (UNSAFE_KEYS.has(key)) {
        delete value[key];
        continue;
      }
      value[key] = decode(value[key]);
    }
  }
  return value;
};
// PROTOCOL 5: shared opponent screen and shop lock-ins (2026-11-08). AI_PACE_LIMIT: the longest the CPU waits for the
// host's animations (ms). PAUSE_AFTER: how long a dropped link may last before the host pauses the run (ms). MAX_RESYNCS:
// duel rebuilds allowed per duel.
const PROTOCOL = 5,
  AI_PACE_LIMIT = 2500,
  PAUSE_AFTER = 5000,
  MAX_RESYNCS = 3;
// Randomized card ids (random-cards.js) run from FIRST_RANDOM_ID up to, not including, END_RANDOM_ID.
const FIRST_RANDOM_ID = 191000000,
  END_RANDOM_ID = 201000000;
// A partner's mod list is shown with at most this many names.
const MAX_PARTNER_MODS = 20;
// The shortest gap between two emotes: the partner's are shown at most every 1.2 s, own ones sent at most every 1.5 s.
const PARTNER_EMOTE_GAP_MS = 1200,
  OWN_EMOTE_GAP_MS = 1500;
// The guest waits at most this long for a finished duel's last animations before the next screen.
const LAST_ANIMATIONS_MS = 15000;
// The CPU's answer waits this long (ms) in the Damage Step and otherwise, before the CPU Action Delay setting.
const CPU_DAMAGE_STEP_MS = 40,
  CPU_STEP_MS = 120;
// Leaving waits at most this long for the partner's acknowledgement.
const EXIT_WAIT_MS = 1500;
// The game's content (2.2 MB as JSON) never changes after loading, so each Tag session reuses its hash (2026-11-09).
const contentHashes = new WeakMap();
// A solo run's randomized cards (ids 191000000+, random-cards.js) join content.cards while it is loaded; they are not
// part of the game's card collection, so they stay out of the hash (Discord, 2026-11-16: two v0.2.35 players were told
// their versions were incompatible).
const sharedContent = (key, value) =>
  key === 'cards' && Array.isArray(value)
    ? value.filter(card => !(Number(card?.id) >= FIRST_RANDOM_ID && Number(card?.id) < END_RANDOM_ID))
    : value;
// SHA-256 of content.json without randomized cards, compared in the hello: partners need identical card data.
const contentHash = content => {
  if (!content || typeof content !== 'object')
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(content))).then(hex);
  if (!contentHashes.has(content))
    contentHashes.set(
      content,
      crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(content, sharedContent))).then(hex)
    );
  return contentHashes.get(content);
};
// Lowercase hex text of a digest.
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
// Spectators (spectate-ui.js) check the host's protocol, card data and mods the way a partner's hello is checked.
export const TAG_PROTOCOL = PROTOCOL,
  tagContentHash = content => contentHash(content);
// The hub closes any socket that sends more than 1 MB, so a spectator frame stays well below it.
const WATCH_FRAME_MAX = 900000;
// What spectators get of the host's view: no profile, trade or shop, and no collection or deck list (only the duel's public state).
const watchView = view => {
  const { profile, trade, shopping, ...rest } = view;
  return { ...rest, run: rest.run ? { ...rest.run, pool: [], selected: [] } : rest.run };
};
// The hello carries the game version (replay-version.js) since 2026-11-16, so a refused partner learns which side is out
// of date. A hello without one comes from v0.2.35 or older.
const versionParts = version =>
  String(version || '')
    .split('.')
    .map(part => parseInt(part, 10) || 0);
// Negative when a is older than b, positive when newer, 0 when equal (dotted numbers, part by part).
const compareVersions = (a, b) => {
  const partsA = versionParts(a),
    partsB = versionParts(b);
  for (let i = 0; i < Math.max(partsA.length, partsB.length); i++)
    if ((partsA[i] || 0) !== (partsB[i] || 0)) return (partsA[i] || 0) - (partsB[i] || 0);
  return 0;
};
// Explains a refused hello: the partner's build is missing, older or newer, or the builds match but the card data
// does not.
export function mismatchMessage(partnerBuild, ownBuild = replayVersion) {
  if (!partnerBuild)
    return `Your partner's game is out of date. They need to update to v${ownBuild}: reload the page, or install the latest app.`;
  const order = compareVersions(partnerBuild, ownBuild);
  if (order < 0)
    return `Your partner's game is out of date (v${partnerBuild}). They need to update to v${ownBuild}: reload the page, or install the latest app.`;
  if (order > 0)
    return `Your game is out of date (v${ownBuild}). Your partner has v${partnerBuild}: reload the page, or install the latest app.`;
  return `You both have v${ownBuild}, but your card data does not match. Both players: reload the game, then try again.`;
}

// Rooms pair only players with the same mods (developer, 2026-12-01): the hello names each side's mods, so a refused
// player learns which ones to turn on or off.
export function modMismatchMessage(
  partnerMods = [],
  ownMods = modsInfo().mods.map(mod => `${mod.name} v${mod.version}`)
) {
  const list = names => (names.length ? names.join(', ') : 'no mods');
  return `You and your partner need the same mods. You have ${list(ownMods)}; your partner has ${list(partnerMods)}. Change them in Mods on the main menu, restart, then try again.`;
}

// Both clients run the duel from one shared response log. Only the seat the engine is waiting for can extend it, so
// a player's own answer applies at once and travels behind them. The host keeps the journal and answers for the CPU.
export class TagSession {
  // slot: the host's save slot for a new run (1-3). resumeSlot: the slot whose saved run this room continues; whoever
  // joins plays seat 2 of it (user, 2026-11-29). Both stay null on the guest.
  constructor({
    endpoint,
    sleeve = null,
    character,
    variant = 0,
    profile,
    level = 0,
    easy = false,
    mode = '',
    slot = null,
    resumeSlot = null,
    content,
    backend,
    onView = () => {},
    onDuel = () => {},
    onStatus = () => {},
    onPacks = () => {},
    onAbandoned = () => {},
    duelFactory = null,
    randomCards = null
  }) {
    this.sleeve = sleeve;
    this.partnerSleeve = null;
    Object.assign(this, {
      character,
      variant,
      profile,
      level,
      easy,
      mode,
      slot,
      resumeSlot,
      content,
      backend,
      onView,
      onDuel,
      onStatus,
      onPacks,
      onAbandoned,
      duelFactory,
      randomCards
    });
    this.packEvents = new Set();
    this.pending = new Map();
    this.queue = Promise.resolve();
    this.connected = false;
    this.active = false;
    this.aiTimer = null;
    this.log = [];
    this.presented = Promise.resolve();
    this.greeted = false;
    this.resyncs = 0;
    this.contentHash = contentHash(content);
    // Chat frames (online-chat.js) leave here, before the game queue and decode(), so they can never act as game or
    // campaign messages.
    this.onChat = receiveChatFrame;
    this.peer = new TagPeer(endpoint, {
      onState: (state, detail) => this.status(state, detail),
      onMessage: frame => {
        if (isChatKind(frame)) {
          this.chat(frame);
          return;
        }
        this.enqueue(() => this.receive(decode(frame)));
      }
    });
    this.peer.onAdmin = action => this.enqueue(() => this.admin(action));
    this.watchers = 0;
    this.peer.onWatchers = update => this.onWatchers(update);
    this.peer.onHubChat = (lines, history) => this.spectatorChat(lines, history);
    // The CPU never stops to think, so a quiet link during its turn means something is wrong. A partner's turn can be
    // silent for minutes, and pinging through those would spend requests.
    this.peer.expecting = () => {
      const engine = this.engine;
      return !!engine && !engine.pvp && !engine.finished && engine.player === 1 && engine.respondingSeat !== this.seat;
    };
  }
  // Runs jobs one after another; a failed job is reported through onStatus and does not stop the queue.
  enqueue(job) {
    const next = this.queue.then(job);
    this.queue = next.catch(error => this.onStatus('error', error.message));
    return next;
  }
  // localStorage key of the guest's unanswered requests for this room (kept across reloads).
  get outboxKey() {
    return this.peer.endpoint + ':tag-outbox:' + this.code;
  }
  // A player can keep answering their own prompts through a dropped connection.
  get duelReady() {
    return !!this.engine && this.greeted;
  }
  // The running duel's seed, or null between duels (sent in the hello and with spectator frames).
  get duelKey() {
    return this.engine ? this.duelSeed : null;
  }
  stats() {
    return { ...this.peer.stats(), connected: this.connected, reconnecting: !this.connected && !this.partnerLeft };
  }
  // Guest only: stores the requests the host has not answered yet, so a reload resends them.
  saveOutbox() {
    if (this.seat !== 1 || !this.code) return;
    const packets = [...this.pending.values()].map(waiting => waiting.packet);
    if (packets.length) localStorage.setItem(this.outboxKey, JSON.stringify(encode(packets)));
    else localStorage.removeItem(this.outboxKey);
  }
  // Takes the seat and code of a hosted or joined room; a guest reloads its saved outbox.
  open(room) {
    this.seat = room.seat;
    this.code = room.code;
    if (this.seat === 1) {
      const packets = decode(JSON.parse(localStorage.getItem(this.outboxKey) || '[]'));
      for (const packet of packets)
        if (packet.kind === 'request' && typeof packet.request?.id === 'string')
          this.pending.set(packet.request.id, { packet, resolve: () => {}, reject: () => {} });
    }
    return room;
  }
  async host(listing = {}) {
    return this.open(await this.peer.host(listing));
  }
  async join(code) {
    return this.open(await this.peer.join(code));
  }
  send(payload) {
    this.peer.send(encode(payload));
  }
  // Partner traffic waits in the link while they are away; before a first link there is nobody to tell.
  tell(payload) {
    try {
      this.send(payload);
    } catch {}
  }
  // Link state changes. Connected: say hello. A drop: the host pauses the saved run only after PAUSE_AFTER ms, so short
  // mobile drops do not.
  status(state, detail) {
    if (state === 'connected') {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
      // Do not resume merely because a route opened. Both clients must complete the
      // version handshake before queued actions can change the saved run.
      this.enqueue(async () => {
        this.seat = this.peer.seat;
        this.code = this.peer.code;
        this.send(await this.greeting());
      });
    } else {
      if (['disconnected', 'failed', 'closed', 'reconnecting', 'protocol-error'].includes(state)) {
        this.connected = false;
        // Short drops are common on mobile links; the saved run is only paused for real absences.
        if (this.seat === 0 && this.active && !this.pauseTimer)
          this.pauseTimer = setTimeout(() => {
            this.pauseTimer = null;
            if (!this.connected) this.enqueue(() => this.backend('tag-pause', true));
          }, PAUSE_AFTER);
      }
      this.onStatus(state, detail);
    }
  }
  // The hello: protocol, build, card-data hash, mods, the player's character, profile and sleeve, and how many duel
  // steps this side has applied. answer: true when it replies to the partner's hello.
  async greeting(answer = false) {
    return {
      kind: 'hello',
      answer,
      sleeve: this.sleeve,
      character: this.character,
      variant: this.variant,
      profile: this.profile,
      version: PROTOCOL,
      build: replayVersion,
      contentHash: await this.contentHash,
      modHash: modsInfo().hash,
      mods: modsInfo().mods.map(mod => `${mod.name} v${mod.version}`),
      duel: { key: this.duelKey, applied: this.log.length }
    };
  }
  // Online chat from the partner (user, 2026-11-30). The sender is always the partner's seat; a frame's own fields never
  // name a sender. Oversized frames and lists are dropped; online-chat.js checks every field again.
  chat(message) {
    const seat = 1 - (this.seat ?? this.peer.seat ?? 0),
      room = this.code;
    try {
      if (message.kind === 'chat') {
        const frame = frameTooLarge(message) ? null : readChatFrame(message);
        if (frame) this.onChat({ via: 'tag', room, seat, frame });
        return;
      }
      const items = message.items;
      if (!Array.isArray(items) || items.length > CHAT_HISTORY) return;
      let size = 0;
      try {
        size = JSON.stringify(items).length;
      } catch {
        return;
      }
      if (size > CHAT_FRAME_MAX * CHAT_HISTORY) return;
      for (const item of items) {
        const frame = readChatFrame(item);
        if (frame) this.onChat({ via: 'tag', room, seat, frame, at: Number(item.at), history: true });
      }
    } catch (error) {
      console.warn('Chat frame dropped:', error?.message);
    }
  }
  // Spectators (user, 2026-12-07). Only the host's engine is the reference, so the host tells spectators what to replay:
  // its view with the duel's start and log ('view'), then every step ('step'), through the room hub. Nothing is sent
  // while nobody watches; a spectator that misses a frame asks again (hub "need"), and gets the whole picture.
  onWatchers({ count, need }) {
    this.watchers = Math.max(0, Number(count) || 0);
    if (need && this.watchers && this.seat === 0 && this.active) this.enqueue(() => this.watchFull());
  }
  // Host: sends spectators the whole public state (a reduced view when the frame would be too large for the hub).
  async watchFull() {
    if (this.seat !== 0 || !this.watchers || !this.view) return;
    const duel =
        this.view.phase === 'duel' && this.engine && this.view.duel ? { ...this.view.duel, responses: this.log } : null,
      base = {
        kind: 'view',
        protocol: PROTOCOL,
        build: replayVersion,
        contentHash: await this.contentHash,
        modHash: modsInfo().hash,
        key: this.duelKey
      };
    let frame = encode({ ...base, view: watchView(this.view), duel });
    if (JSON.stringify(frame).length > WATCH_FRAME_MAX) {
      const view = this.view;
      frame = encode({
        ...base,
        view: {
          phase: view.phase,
          characters: view.characters,
          opponents: view.opponents,
          revision: view.revision,
          run: {
            character: view.run?.character,
            opponent: view.run?.opponent,
            round: view.run?.round,
            loop: view.run?.loop,
            lp: view.run?.lp
          }
        },
        duel
      });
    }
    if (JSON.stringify(frame).length <= WATCH_FRAME_MAX) this.peer.watchSend(frame);
  }
  // Host: forwards one duel step to the spectators.
  watchStep(i, entry) {
    if (this.seat === 0 && this.watchers) this.peer.watchSend({ kind: 'step', i, entry, key: this.duelKey });
  }
  sendChatHistory() {
    const items = chatHistoryFrames('tag', this.code);
    if (items.length) this.tell({ kind: 'chat-history', items });
  }
  // Spectator chat (user, 2026-12-08). Spectators' lines come from the room hub, which names the spectator; a player
  // takes only spectator lines from the hub (the partner's come over the partner link). Own lines go to the hub too.
  spectatorChat(lines, history = false) {
    if (!Array.isArray(lines) || lines.length > CHAT_HISTORY) return;
    for (const line of lines) {
      try {
        const seat = hubChatSender(line);
        if (!isSpectatorSeat(seat) || frameTooLarge(line)) continue;
        const frame = readChatFrame(line);
        if (frame) this.onChat({ via: 'tag', room: this.code, seat, frame, at: Number(line.at), history });
      } catch (error) {
        console.warn('Chat frame dropped:', error?.message);
      }
    }
  }
  chatToSpectators(frame) {
    return this.peer?.chatSend?.(frame);
  }
  // Handles one message from the partner by kind: partner-left, hello (version and mod checks), view, request, step,
  // emote and the rest.
  async receive(message) {
    if (isChatKind(message)) return;
    if (message.kind === 'partner-left-ack') {
      if (message.id === this.exitNotice?.id) this.exitNotice.resolve();
      return;
    }
    if (message.kind === 'partner-left') {
      this.tell({ kind: 'partner-left-ack', id: message.id });
      this.partnerLeft = true;
      clearTimeout(this.aiTimer);
      this.connected = false;
      if (this.seat === 0 && this.active) await this.backend('tag-pause', true);
      this.onAbandoned();
      return;
    }
    if (message.kind === 'hello') {
      // The partner's card sleeve (sleeves.js), checked against the profile they sent; a cosmetic, never stored.
      this.partnerSleeve = partnerSleeve(this.content, message);
      if (message.version === PROTOCOL && String(message.modHash || '') !== modsInfo().hash)
        throw Error(
          modMismatchMessage(Array.isArray(message.mods) ? message.mods.map(String).slice(0, MAX_PARTNER_MODS) : [])
        );
      if (message.version !== PROTOCOL || message.contentHash !== (await this.contentHash))
        throw Error(mismatchMessage(message.build));
      // A socket can die without the hub or the partner noticing, so only the returning side says hello. The answer goes
      // first: this client's view must not overtake the handshake it is waiting for.
      if (message.answer && this.connected) return;
      if (!message.answer) {
        this.tell(await this.greeting(true));
        this.sendChatHistory();
      }
      this.partnerLeft = false;
      this.connected = true;
      try {
        if (this.seat === 0) {
          // Lobby seats are replaceable. Never reuse the departed guest's loadout.
          const create = () =>
            this.backend('tag-create', {
              code: this.code,
              characters: [this.character, message.character],
              variants: [this.variant, message.variant || 0],
              profiles: [this.profile, message.profile],
              level: this.level,
              easy: !!this.easy,
              ...(this.mode ? { mode: this.mode } : {}),
              lobby: true,
              ...(this.slot ? { slot: this.slot } : {})
            });
          if (this.active && this.view?.phase === 'lobby' && !this.resumeSlot) await create();
          if (!this.active) {
            const restored = this.peer.resumed
              ? await this.backend('tag-restore', { code: this.code, optional: !this.peer.started })
              : null;
            if (!restored && this.resumeSlot)
              await this.backend('tag-resume', {
                code: this.code,
                slot: this.resumeSlot,
                profiles: [this.profile, message.profile]
              });
            else if (!restored) await create();
            if (!this.peer.started) {
              await this.peer.request('started');
              this.peer.started = true;
            }
            this.active = true;
          }
          await this.backend('tag-pause', false);
          await this.broadcast();
          // After a host reload the journal can be behind the guest's copy of the log. The longer log wins.
          if (this.engine && message.duel?.key === this.duelKey && message.duel.applied > this.log.length)
            this.tell({ kind: 'duel-need', key: this.duelKey, from: this.log.length });
          else {
            this.greeted = true;
            this.schedule();
          }
        }
        this.onStatus('connected', this.code);
        for (const waiting of this.pending.values()) this.send(waiting.packet);
        return;
      } catch (error) {
        this.connected = false;
        clearTimeout(this.aiTimer);
        throw error;
      }
    }
    if (message.kind === 'step') {
      await this.remoteStep(message);
      return;
    }
    if (message.kind === 'duel-need') {
      if (message.key === this.duelKey)
        this.tell({ kind: 'duel-log', key: this.duelKey, from: message.from, entries: this.log.slice(message.from) });
      return;
    }
    if (message.kind === 'duel-log') {
      if (message.key === this.duelKey)
        for (const [offset, entry] of message.entries.entries())
          await this.remoteStep({ i: message.from + offset, entry });
      this.greeted = true;
      this.schedule();
      return;
    }
    if (message.kind === 'duel-resync') {
      if (this.seat === 0 && this.view?.phase === 'duel') await this.broadcast(true);
      return;
    }
    if (!this.connected) throw Error('Waiting for the reconnection handshake.');
    if (message.kind === 'emote') {
      if (
        this.view?.phase === 'duel' &&
        validEmote(message.emoji) &&
        Date.now() - (this.lastRemoteEmote || 0) >= PARTNER_EMOTE_GAP_MS
      ) {
        this.lastRemoteEmote = Date.now();
        showDuelEmote(message.emoji, false, { ally: this.view?.duel?.mode !== 'pvp' });
      }
      return;
    }
    if (message.kind === 'shop-packs' && this.seat === 1) {
      this.showPackEvent(message);
      return;
    }
    if (message.kind === 'replay' && this.seat === 1) {
      if (message.record?.format === 'ygo-replay' && message.record.ended) await storeReplay(message.record);
      return;
    }
    if (message.kind === 'view' && this.seat === 1) {
      await this.guestView(message);
      return;
    }
    if (message.kind === 'request' && this.seat === 0) {
      try {
        const result = await this.perform(1, message.request);
        this.tell({ kind: 'receipt', id: message.request.id, result });
      } catch (error) {
        if (this.connected) {
          this.tell({ kind: 'receipt', id: message.request.id, error: error.message });
          await this.broadcast();
        }
      }
      return;
    }
    if (message.kind === 'receipt' && this.seat === 1) {
      const waiting = this.pending.get(message.id);
      if (waiting) {
        this.pending.delete(message.id);
        this.saveOutbox();
        message.error ? waiting.reject(Error(message.error)) : waiting.resolve(message.result);
      }
      return;
    }
    throw Error('Unexpected tag message.');
  }
  // Guest: shows the host's new view; leaving a duel lets its last animations finish (at most LAST_ANIMATIONS_MS) and counts its
  // result; inside a duel it catches the engine up with the host's log.
  async guestView(message) {
    this.active = true;
    const leaving = message.view.phase !== 'duel';
    // Let the last blows of a finished duel play before the screen changes.
    if (leaving && this.engine)
      await Promise.race([this.presented, new Promise(resolve => setTimeout(resolve, LAST_ANIMATIONS_MS))]);
    this.view = message.view;
    await this.ensureRandom(this.view.randomBoosters);
    if (leaving) clearDuelEmotes();
    this.peer.setPhase(this.view.phase);
    // Online stats (Discord Dec 9): the guest counts the duel when the host's view leaves it. A surrender (or a link that
    // missed the last steps) leaves the guest's engine unfinished: the final duel's view names its winner, and against the
    // CPU a lost duel ends the run (phase gameover).
    if (leaving && this.engine) {
      const engine = this.engine,
        winner = engine.finished?.player;
      this.noteResult(
        winner === 0 || winner === 1
          ? winner
          : engine.pvp
            ? this.view.finale?.winner
            : this.view.phase === 'gameover'
              ? 1
              : 0
      );
    }
    if (leaving) {
      this.engine?.destroy();
      this.engine = null;
      this.log = [];
    }
    this.onView(this.view);
    if (!leaving && message.duel) {
      if (this.engine && (message.rebuild || this.duelSeed !== message.duel.seed)) {
        this.engine.destroy();
        this.engine = null;
      }
      if (!this.engine) await this.startEngine(message.duel);
      else
        for (let i = this.log.length; i < (message.duel.responses || []).length; i++)
          await this.remoteStep({ i, entry: message.duel.responses[i] });
      this.greeted = true;
      // Answers the host has not seen yet were lost with the old link, or are still in it. Sending again is harmless.
      for (let i = (message.duel.responses || []).length; i < this.log.length; i++)
        this.tell({ kind: 'step', i, entry: this.log[i] });
    }
  }
  // Host: reads the views from Python, shows its own, and sends the guest and spectators theirs.
  async broadcast(rebuild = false) {
    this.view = await this.backend('tag-view', 0);
    await this.ensureRandom(this.view.randomBoosters);
    if (this.view.phase !== 'duel') clearDuelEmotes();
    this.peer.setPhase(this.view.phase);
    this.onView(this.view);
    // The guest replays this journal too, so a damaged one must be repaired before it is sent.
    if (this.view.phase === 'duel' && !this.engine && (await this.startEngine(this.view.duel)))
      this.view = await this.backend('tag-view', 0);
    if (this.connected) {
      const packet = { kind: 'view', view: await this.backend('tag-view', 1) };
      if (this.view.phase === 'duel') {
        packet.duel = this.view.duel;
        if (rebuild) packet.rebuild = true;
      }
      this.tell(packet);
    }
    if (this.watchers) await this.watchFull();
  }
  // The screen's actions: emotes go straight to the partner (at most one per OWN_EMOTE_GAP_MS), duel answers apply at once,
  // everything else is a request the host performs.
  request(action, value) {
    if (action === 'emote') {
      if (!this.connected || this.view?.phase !== 'duel' || !validEmote(value))
        return Promise.reject(Error('Emotes are available during a connected duel.'));
      if (Date.now() - (this.lastEmote || 0) < OWN_EMOTE_GAP_MS) return Promise.resolve();
      this.lastEmote = Date.now();
      this.tell({ kind: 'emote', emoji: value });
      showDuelEmote(value, true, { ally: this.view?.duel?.mode !== 'pvp' });
      return Promise.resolve();
    }
    if (action === 'duel-response') return this.enqueue(() => this.localStep(value));
    return this.sendRequest(action, value);
  }
  // Host: performs it now. Guest: sends it with a unique id and keeps it in the outbox until the host answers.
  sendRequest(action, value) {
    if (!this.connected || !this.view) return Promise.reject(Error('Run paused. Reconnect using the same room code.'));
    const request = { id: crypto.randomUUID(), revision: this.view.revision, action, value };
    if (this.seat === 0) return this.enqueue(() => this.perform(0, request));
    return new Promise((resolve, reject) => {
      const packet = { kind: 'request', request };
      this.pending.set(request.id, { packet, resolve, reject });
      try {
        this.saveOutbox();
      } catch (error) {
        this.pending.delete(request.id);
        reject(error);
        return;
      }
      Promise.resolve(globalThis.flushDesktopStorage?.())
        .then(() => {
          try {
            this.send(packet);
          } catch {
            this.connected = false;
            this.onStatus('disconnected', this.code);
          }
        })
        .catch(error => {
          this.pending.delete(request.id);
          reject(error);
        });
    });
  }
  // The engine refuses an illegal answer on the spot, and a repeated tap finds the prompt already answered.
  async localStep({ number, response }) {
    const engine = this.engine;
    if (!engine || !this.greeted || engine.finished) return { ok: true, stale: true };
    if (number !== engine.responseNumber || engine.respondingSeat !== this.seat) return { ok: true, stale: true };
    const entry = { seat: this.seat, number, response: encode(response) },
      before = { turn: engine.turn, phase: engine.phase };
    engine.respondFor(this.seat, number, decode(structuredClone(entry.response)));
    await this.commit(entry, before);
    return { ok: true };
  }
  // Applies a partner's step in order. A step from the future, one the engine refuses, or a different checksum (h)
  // rebuilds the duel from the host's log.
  async remoteStep({ i, entry, h }) {
    const engine = this.engine;
    if (!engine || i < this.log.length) return;
    if (i > this.log.length) {
      this.requestRebuild();
      return;
    }
    const before = { turn: engine.turn, phase: engine.phase },
      response = entry.admin ? null : decode(structuredClone(entry.response));
    try {
      if (entry.admin) engine.adminApply(entry.admin);
      else if (entry.seat === null) engine.respond(response);
      else engine.respondFor(entry.seat, entry.number, response);
    } catch (error) {
      console.warn('Duel step refused:', error.message);
      await this.requestRebuild();
      return;
    }
    await this.commit(entry, before, true);
    if (h !== undefined && h !== engine.checksum() && !engine.finished) {
      console.warn('Duel state split at step', i);
      await this.requestRebuild();
    }
  }
  // Whoever drifted rebuilds from the host's log. The host's engine stays the reference for the result.
  async requestRebuild() {
    if (this.resyncs >= MAX_RESYNCS) return;
    this.resyncs++;
    if (this.seat === 1) this.tell({ kind: 'duel-resync' });
    else await this.broadcast(true);
  }
  // The engine has already moved, so nothing here may stop the duel. Decoded messages hold BigInts, which only the
  // engine accepts: the log and the JSON journal keep the encoded form.
  async commit(step, before, remote = false) {
    const engine = this.engine,
      entry = encode(step);
    this.log.push(entry);
    this.watchStep(this.log.length - 1, entry);
    if (this.seat === 0)
      try {
        await this.backend('tag-journal', { ...entry, checkpoint: phaseCheckpoint(before, engine) });
      } catch (error) {
        console.warn('Duel journal:', error.message);
        this.onStatus('error', error.message);
      }
    if (!remote) this.tell({ kind: 'step', i: this.log.length - 1, entry, h: engine.checksum() });
    this.present();
    if (this.seat === 0) {
      if (engine.finished) this.finishWhenShown();
      else this.schedule();
    }
  }
  // Hands the engine's view and animation cues to the screen; this.presented resolves once they are shown.
  present() {
    const engine = this.engine,
      cues = engine.visuals.splice(0);
    this.presented = Promise.resolve(
      this.onDuel(engine.snapshotFor(this.seat), engine.cuesFor?.(this.seat, cues) ?? cues)
    ).catch(error => this.onStatus('error', error.message));
    return this.presented;
  }
  // Online stats (Discord Dec 9, online-record.js): one result per Tag duel, keyed by room code and duel seed.
  noteResult(winner) {
    const engine = this.engine;
    if (engine) noteTagResult({ code: this.code, seed: this.duelSeed, pvp: !!engine.pvp, seat: this.seat, winner });
  }
  // Host: once the last animations are shown, saves the replay and sends the duel's result to Python, then broadcasts.
  finishWhenShown() {
    if (this.finishing) return;
    this.finishing = true;
    this.presented.then(() =>
      this.enqueue(async () => {
        try {
          const engine = this.engine;
          if (!engine?.finished) return;
          const result = engine.finished;
          await saveRecording(engine);
          if (engine.replayRecord) this.tell({ kind: 'replay', record: engine.replayRecord });
          this.noteResult(result.player);
          await this.backend('tag-finish', {
            winner: result.player,
            reason: result.reason,
            lp: engine.lp[0],
            events: engine.summary()
          });
          engine.destroy();
          this.engine = null;
          this.log = [];
          await this.broadcast();
        } finally {
          this.finishing = false;
        }
      })
    );
  }
  // Host: runs one player's request. A request id already answered returns the stored receipt (a resend is harmless).
  async perform(seat, request) {
    if (!this.active) throw Error('No tag run is active.');
    const receipt = await this.backend('tag-receipt', { seat, id: request.id });
    if (receipt !== null && receipt !== undefined) return receipt.result;
    if (!this.connected) throw Error('Waiting for your teammate to reconnect.');
    if (request.action === 'flag-retry') return sendUnsentFlags();
    if (request.action === 'flag-capture') {
      if (!this.engine || this.view.phase !== 'duel') throw Error('No active duel.');
      this.behaviourCaptures ??= new Map();
      const token = crypto.randomUUID(),
        capture = captureBehaviour(this.engine.replayRecord, {
          mode: this.engine.pvp ? 'pvp' : 'tag',
          seat,
          turn: this.engine.turn,
          phase: this.engine.phase
        });
      // Keep the latest two captures per seat, never send hidden replay data to guests.
      const previous = [...this.behaviourCaptures].filter(([, stored]) => stored.context.seat === seat);
      for (const [id] of previous.slice(0, -1)) this.behaviourCaptures.delete(id);
      this.behaviourCaptures.set(token, capture);
      return { token };
    }
    if (request.action === 'flag-submit') {
      const capture = this.behaviourCaptures?.get(request.value?.token);
      if (!capture || capture.context.seat !== seat) throw Error('That report expired. Open Flag behaviour again.');
      if (capture.result) return capture.result;
      capture.result = await uploadBehaviour(capture, request.value.description);
      return capture.result;
    }
    if (request.action === 'surrender') {
      if (!this.engine || this.view.phase !== 'duel') throw Error('No active duel.');
      if (this.engine.replayRecord) {
        this.engine.replayRecord.ended = true;
        await saveRecording(this.engine);
        this.tell({ kind: 'replay', record: this.engine.replayRecord });
      }
      this.noteResult(this.engine.pvp ? 1 - seat : 1);
      await this.backend('tag-finish', {
        winner: this.engine.pvp ? 1 - seat : 1,
        lp: this.engine.lp[0],
        events: this.engine.summary(),
        reason: 0
      });
      this.engine.destroy();
      this.engine = null;
      this.log = [];
      await this.broadcast();
      return { ok: true };
    }
    // A guest outbox saved by an older page. Duel answers now travel in the log.
    if (request.action === 'duel-response') return { ok: true, stale: true };
    const result = await this.backend('tag-command', { seat, request });
    await this.broadcast();
    // A shared purchase runs when the second player presses Buy, so it opens both players' packs.
    const event = result.result;
    if (event?.kind === 'buy')
      for (const buyer of [0, 1]) {
        const packs = (event.results?.[buyer] || []).filter(item => item.kind === 'pack');
        if (packs.length) {
          const shown = {
            kind: 'shop-packs',
            id: event.id + ':' + buyer,
            buyer,
            packs,
            random: this.view?.randomBoosters
          };
          this.tell(shown);
          this.showPackEvent(shown);
        }
      }
    return result.result;
  }
  // Random Packs in Tag (2026-11-16): the host's views carry each player's pack seeds (view.randomBoosters); both
  // devices build the same cards from them before a view, a pack opening or a duel needs them.
  ensureRandom(seeds) {
    if (!this.randomCards || !Array.isArray(seeds) || !seeds.some(seed => seed?.length))
      return this.randomLoad || Promise.resolve();
    const key = JSON.stringify(seeds);
    if (this.randomKey === key) return this.randomLoad;
    this.randomKey = key;
    return (this.randomLoad = this.backend('draft-random-cards', { players: seeds })
      .then(built => {
        this.randomCards.add(built.cards);
        this.randomCards.draw?.(built.cards.map(entry => entry.card.id));
      })
      .catch(error => {
        this.randomKey = null;
        console.warn('Random Pack cards:', error);
      }));
  }
  // Shows a pack opening once per event id, after its randomized cards are built.
  showPackEvent(event) {
    if (!event.id || this.packEvents.has(event.id) || !Array.isArray(event.packs) || !event.packs.length) return;
    this.packEvents.add(event.id);
    Promise.resolve(this.ensureRandom(event.random)).then(() => this.onPacks(event));
  }
  async startEngine(config) {
    await this.randomLoad;
    this.engine = this.duelFactory
      ? await this.duelFactory()
      : await new TagDuel([...this.content.cards, ...this.content.tokenCards]).init();
    this.randomCards?.prepare?.(this.engine);
    this.engine.startTag(config);
    this.duelSeed = config.seed;
    this.log = [];
    this.resyncs = 0;
    let trimmed = false;
    for (const [index, entry] of (config.responses || []).entries()) {
      try {
        if (entry.admin) {
          this.engine.adminApply(entry.admin);
          this.log.push(entry);
          continue;
        }
        const response = decode(structuredClone(entry.response));
        if (entry.seat === null) {
          if (this.engine.pending?.player !== 1) throw Error('CPU answer without a CPU prompt.');
          this.engine.respond(response);
        } else this.engine.respondFor(entry.seat, entry.number, response);
      } catch (error) {
        // A journal with a missing step cannot be replayed past it. The host resumes from that point, and a guest
        // still holding the full log restores the rest through the handshake.
        if (this.seat !== 0) throw error;
        console.warn('Duel journal stops at step', index, error.message);
        await this.backend('tag-journal-trim', { count: index });
        trimmed = true;
        break;
      }
      this.log.push(entry);
    }
    this.engine.visuals = [];
    this.present();
    if (this.seat === 0) {
      if (this.engine.finished) this.finishWhenShown();
      else this.schedule();
    }
    return trimmed;
  }
  // The CPU keeps pace with the host's animations, but never waits long on them: an open card or a hidden page on
  // one device must not freeze the other player.
  schedule() {
    clearTimeout(this.aiTimer);
    if (this.seat !== 0 || !this.greeted || !this.engine || this.engine.pvp || this.engine.pending?.player !== 1)
      return;
    const owner = this.engine,
      paced = Promise.race([this.presented, new Promise(resolve => setTimeout(resolve, AI_PACE_LIMIT))]);
    const ticket = (this.aiTicket = (this.aiTicket || 0) + 1);
    this.aiTimer = setTimeout(
      () =>
        paced.then(() => {
          if (ticket === this.aiTicket)
            return this.enqueue(async () => {
              if (ticket !== this.aiTicket || this.engine !== owner || owner.pending?.player !== 1) return;
              const before = { turn: owner.turn, phase: owner.phase },
                response = owner.auto();
              owner.respond(response);
              await this.commit({ seat: null, response: encode(response) }, before);
              // The host's CPU Action Delay setting (mobile.js) slows the CPU's actions, not its chain-window passes.
            });
        }),
      (this.engine.inDamageStep ? CPU_DAMAGE_STEP_MS : CPU_STEP_MS) +
        (this.engine.pending?.type === M.SELECT_CHAIN ? 0 : globalThis.shadowCpuDelay?.() || 0)
    );
  }
  // Room tool actions (room-admin.js, tools/room-admin) arrive from the hub on both devices. Each shows text and emotes
  // itself; the host alone changes the duel (one shared log entry, so the guest applies it at the same step) or the run
  // (then a fresh view), and reports back to the hub for the tool.
  async admin(action) {
    if (!action || typeof action !== 'object') return;
    if (action.kind === 'text') {
      showAdminText(action.text, action.seconds);
    }
    if (action.kind === 'emote' && this.engine && this.view?.phase === 'duel') {
      const engine = this.engine,
        side = action.side ?? 1;
      if (engine.pvp) showDuelEmote(action.emoji, side === this.seat);
      else showDuelEmote(action.emoji, false, { ally: side === 0 });
    }
    if (this.seat !== 0) return;
    let result = { id: action.id, kind: action.kind, ok: true };
    try {
      if (isDuelAdmin(action)) {
        const engine = this.engine;
        if (!engine || !this.greeted || engine.finished || this.view?.phase !== 'duel')
          throw Error('No duel is running.');
        const before = { turn: engine.turn, phase: engine.phase },
          operation = { kind: action.kind, side: action.side, amount: action.amount, code: action.code };
        engine.adminApply(operation);
        await this.commit({ seat: -1, admin: operation }, before);
      } else if (isRunAdmin(action)) {
        if (!this.active) throw Error('No tag run is active.');
        result.value = await this.backend('tag-admin', action);
        await this.broadcast();
      }
    } catch (error) {
      result = { ...result, ok: false, error: error.message };
    }
    this.peer.adminReport?.({ result, state: this.adminState() });
    return result; // the host's cheat mode panel (cheat-mode.js) shows errors from this
  }
  // What the room tool shows: phase, players, coins, LP, relics, curses and the running duel.
  adminState() {
    const view = this.view,
      run = view?.run || {},
      name = id => this.content?.characters?.[id]?.name ?? id,
      engine = this.engine;
    return {
      phase: view?.phase ?? null,
      connected: this.connected,
      paused: !!view?.paused,
      players: (view?.characters || []).map(name),
      opponents: (view?.opponents || []).map(id => (id === null || id === undefined ? null : name(id))),
      characterIds: [...(view?.characters || [])],
      opponentIds: [...(view?.opponents || [])],
      coins: run.gold ?? null,
      lp: run.lp ?? null,
      round: run.round ?? null,
      loop: view?.loop ?? 0,
      relics: run.artifacts || [],
      curses: run.curses || [],
      duel: engine
        ? {
            mode: engine.pvp ? 'pvp' : 'tag',
            lp: [...engine.lp],
            turn: engine.turn,
            steps: this.log.length,
            finished: !!engine.finished
          }
        : null
    };
  }
  async reconnect() {
    this.partnerLeft = false;
    await this.peer.reconnect();
  }
  // Tells the partner we are leaving (waits at most EXIT_WAIT_MS for the answer), pauses the run, and releases the room only
  // before a campaign has started.
  async exit() {
    if (this.connected && !this.partnerLeft) {
      const id = crypto.randomUUID();
      let timer;
      try {
        await new Promise(resolve => {
          this.exitNotice = { id, resolve };
          timer = setTimeout(resolve, EXIT_WAIT_MS);
          try {
            this.send({ kind: 'partner-left', id });
          } catch {
            resolve();
          }
        });
      } finally {
        clearTimeout(timer);
        this.exitNotice = null;
      }
    }
    await this.pause();
    // Once a campaign starts, Exit is a resumable pause. Before that, release the seat.
    if (this.view?.phase === 'lobby' || (!this.view && !this.peer.started)) {
      await this.peer.close();
      if (this.code) localStorage.removeItem(this.outboxKey);
      for (const waiting of this.pending.values()) waiting.reject(Error('Left the room.'));
      this.pending.clear();
      await globalThis.flushDesktopStorage?.();
    }
    this.engine?.destroy();
  }
  // Stops the timers and the link; the host also pauses the saved run, so the same room code resumes it.
  async pause() {
    clearTimeout(this.pauseTimer);
    this.pauseTimer = null;
    this.connected = false;
    clearTimeout(this.aiTimer);
    this.peer.suspend();
    if (this.seat === 0 && this.active) await this.enqueue(() => this.backend('tag-pause', true));
  }
}
