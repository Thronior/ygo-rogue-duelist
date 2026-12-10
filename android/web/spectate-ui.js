// Spectating online rooms (user, 2026-12-07: "add the ability to spectate online rooms for any gamemode. Joining full
// rooms automatically makes you a spectator"). One read-only screen for Tag, Draft Duels and Ultimate Collector. A full
// room answers a join with a watch ticket (rooms Worker: registry.mjs / collector.mjs watchTicket), and the room list's
// Watch button asks for one directly. The spectator then joins the room hub with the ticket's key, never a seat:
// - Draft and Ultimate Collector: the match hub sends every player answer to spectators too, so this client replays the
//   duel from the room's decks and seed exactly as the players' clients do (collector-ui.js updateDuel).
// - Tag: only the host's engine is the reference, so the host sends spectators its view, the duel's start and log, then
//   each step (tag-session.js watchFull / watchStep), and this client replays them.
// Spectators see what is public to everyone and nothing else: no face-down card, no Deck list (tag-duel.js
// spectatorSnapshot), and in Draft and Ultimate Collector neither hand (card backs only). Tag spectators also see the
// players' hand cards (user, 2026-12-08), from their own replay: the partners' hand, and both hands in Tag's final 1v1;
// the CPU's hand stays hidden. They cannot answer prompts, emote, surrender or pause, earn
// nothing, and leave with Leave (or Exit in the duel's Options). They can chat (user, 2026-12-08: "also allow
// spectators to join the chat of a room they are spectating"): the room hub numbers each spectator (hub.mjs), sends it
// the room's chat (never a 2v2 team line) and takes its lines, which players see as [Spectator] #n (online-chat.js). Between duels a small screen says what the players
// are doing. Cheap by design: one hub socket (its pings are answered without waking the room), a room refresh only when
// the phase or the game changes, and the hub caps each room at WATCH_MAX spectators.
import { HubSocket } from './hub-socket.js';
import { TagDuel } from './tag-duel.js';
import { decode, TAG_PROTOCOL, tagContentHash } from './tag-session.js';
import { replayVersion } from './replay-version.js';
import { roomVersion, modsInfo } from './mod-loader.js';
import { parseRemote } from './safe-json.js';
import { duelMap, duelOrder, roomSize, teamOf, teamSeats } from './collector-rules.js';
import { showDuelEmote, clearDuelEmotes } from './duel-emotes.js';
import { showAdminText } from './room-admin.js';
import { explainOnlineError } from './online-status.js';
import { setChatPlace, syncOnlineChat, chatSlot, receiveChatFrame } from './online-chat.js';
import { CHAT_HISTORY, hubChatSender } from './chat-core.js';
// A duel's seed may be an array or hold BigInts: compared by value.
// (Used to tell whether a duel start is the same duel as the one already being replayed.)
const keyOf = v => (v == null ? null : JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x)));
// Escapes text for the HTML below.
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
// The spectator understands every Draft room (draft-ui.js DRAFT_PROTOCOL).
// NEED_EVERY: at most one "need" (ask the host for a fresh view) every 5 s. FINISH_WAIT: ms to let the last blows of a
// finished duel play before showing the between-duels screen.
const DRAFT_PROTOCOL = 6,
  NEED_EVERY = 5000,
  FINISH_WAIT = 15000;
// Messages shown to a spectator who cannot watch (WATCH_FULL also when the hub closes with code 4001).
export const WATCH_FULL = 'This room already has the most spectators it can take. Try again later.';
export const WATCH_MISMATCH =
  'This room runs a different version of the game or different mods, so it cannot be watched here. Update or refresh the game, then try again.';
export const WATCH_ENDED = 'This match has ended.';
const TITLES = { tag: 'Tag Duels', draft: 'Draft Duels', collector: 'Ultimate Collector' };
// What the players are doing between duels, by room phase.
// Status text by room phase (shown between duels).
const TAG_PHASES = {
  lobby: 'The players are in the lobby.',
  shop: 'The players are in the shop.',
  draft: 'The players are choosing their next opponent.',
  complete: 'The run is over.',
  gameover: 'The run is over.'
};
const MATCH_PHASES = {
  waiting: 'The players are getting ready.',
  drafting: 'The players are building their decks.',
  picking: 'The players are choosing relics and packs.',
  siding: 'The players are getting ready for the next duel.',
  decided: 'The match is decided. The players are choosing whether to go on.',
  complete: WATCH_ENDED
};

// Created by mobile.js when the player joins a full room or presses Watch. Tag spectators replay the host's steps;
// Draft/Collector spectators replay the players' answers from the match hub.
export class SpectateUI {
  // kind: 'tag', 'draft' or 'collector'. ticket: the join's answer when there was one (Tag {watch}, Draft/Collector
  // {key,room}); without it, the room list's Watch asks for one.
  constructor({
    root,
    content,
    backend,
    randomCards = null,
    kind,
    code,
    endpoint = '',
    ticket = null,
    notice = '',
    duelFactory = null,
    onView = () => {},
    onDuel = () => {},
    onExit = async () => {}
  }) {
    Object.assign(this, {
      root,
      content,
      backend,
      randomCards,
      kind,
      code: String(code || '').toUpperCase(),
      endpoint: String(endpoint || '').replace(/\/$/, ''),
      ticket,
      notice,
      duelFactory,
      onView,
      onDuel,
      onExit
    });
    this.spectating = true;
    this.isCollector = kind !== 'tag';
    this.isDraft = kind === 'draft';
    this.alive = true;
    this.mode = 'watching';
    this.view = { phase: 'watching' };
    this.status = 'Connecting to the room…';
    this.queue = Promise.resolve();
    this.presented = Promise.resolve();
    this.log = [];
    this.events = [];
    this.applied = 0;
    this.session = {
      connected: false,
      code: this.code,
      seat: -1,
      request: async () => {
        throw Error('You are watching this match.');
      },
      get duelReady() {
        return false;
      }
    };
    this.click = e => {
      const el = e.target.closest?.('[data-watch]');
      if (!el) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.action(el.dataset.watch);
    };
    document.addEventListener('click', this.click, true);
    setChatPlace(null);
  }
  // duelFactory: tests hand in their engine data; the game loads it like TagSession does.
  // A fresh Tag duel engine for the replay.
  newDuel() {
    return this.duelFactory
      ? this.duelFactory()
      : new TagDuel([...this.content.cards, ...this.content.tokenCards]).init();
  }
  // Runs jobs one after another (messages arrive faster than the engine can replay them); a failure shows its text as status.
  enqueue(job) {
    const next = this.queue.then(() => (this.alive ? job() : undefined));
    this.queue = next.catch(async error => {
      if (!this.alive) return;
      console.warn('Spectating:', error);
      this.status = (await explainOnlineError(error).catch(() => null)) || error.message;
      this.render();
    });
    return next;
  }
  // Starts watching. Returns a promise that settles when the room connection is set up.
  init() {
    return this.enqueue(() => this.start());
  }
  // Finds the service address, gets a watch ticket if needed, and joins the hub.
  async start() {
    if (!this.endpoint) {
      const config = await fetch('./multiplayer-config.json').then(r => r.json());
      this.endpoint = String(config.signalingUrl || '').replace(/\/$/, '');
    }
    if (!this.endpoint) throw Error('Online service is not configured.');
    if (!this.ticket) this.ticket = await this.fetchTicket();
    this.key = this.kind === 'tag' ? this.ticket.watch : this.ticket.key;
    if (!/^[0-9a-f]{64}$/.test(this.key || '')) throw Error('Room unavailable.');
    this.render();
    if (this.kind !== 'tag') await this.setRoom(this.ticket.room);
    this.connect();
  }
  // text/plain keeps these CORS simple requests (no preflight); the Worker reads the raw body.
  async post(path, body) {
    const response = await fetch(this.endpoint + path, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = Error(result.error || 'Room service unavailable.');
      error.status = response.status;
      throw error;
    }
    return result;
  }
  async fetchTicket() {
    if (this.kind === 'tag') return this.post('/v2/watch', { code: this.code });
    const result = await this.post(`/v2/${this.kind}/watch`, {
      code: this.code,
      version: roomVersion(replayVersion),
      net: 3,
      draft: DRAFT_PROTOCOL
    });
    if (!result.spectate) throw Error('Room unavailable.');
    return result.spectate;
  }
  // Opens the hub socket with the ticket key as a WebSocket subprotocol ("watch.<key>"; never a seat).
  connect() {
    const path = this.kind === 'tag' ? '/v3/hub' : `/v3/${this.kind}/hub`;
    this.hub = new HubSocket(
      this.endpoint.replace(/^http/, 'ws') + path,
      ['shadowrun', 'room.' + this.code, 'watch.' + this.key],
      {
        onOpen: () => {
          this.session.connected = true;
          if (this.kind !== 'tag') this.hello();
        },
        onClose: code => {
          this.session.connected = false;
          if (code === 4001 && !this.full) {
            this.full = true;
            this.status = WATCH_FULL;
            this.render();
          }
        },
        onMessage: text => this.message(text)
      }
    );
    this.hub.start();
  }
  // Closes the hub socket (the screen itself stays until destroy).
  stop() {
    this.hub?.stop();
    this.hub = null;
  }
  // One hub message: the "watch-full" notice is common, the rest is handled by the room kind.
  message(text) {
    let m;
    try {
      m = parseRemote(text);
    } catch {
      return;
    }
    if (!this.alive || !m || typeof m !== 'object' || Array.isArray(m)) return;
    if (m.hub === 'watch-full' || m.t === 'watch-full') {
      this.full = true;
      this.status = WATCH_FULL;
      this.stop();
      this.render();
      return;
    }
    if (this.kind === 'tag') this.tagMessage(m);
    else this.matchMessage(m);
  }

  // ---- Tag ----
  // Tag hub messages: chat, the host's online state, and watch frames ("view" = the whole state, "step" = one answer).
  tagMessage(m) {
    if (m.hub === 'chat') {
      this.chatLine(m);
      return;
    }
    if (m.hub === 'welcome') this.chatSync(m);
    if (m.hub === 'welcome' || m.hub === 'host') {
      this.hostOnline = m.hub === 'welcome' ? !!m.host : !!m.online;
      if (!this.view.duel && this.view.phase === 'watching') {
        this.status = this.hostOnline ? 'Connecting to the room…' : 'Waiting for the host to connect…';
        this.render();
      }
      return;
    }
    if (m.watch && typeof m.watch === 'object') {
      const frame = decode(m.watch);
      this.enqueue(() => this.tagFrame(frame));
    }
  }
  // Asks the host to send the view again (rate-limited).
  need() {
    if (Date.now() - (this.neededAt || 0) < NEED_EVERY) return;
    this.neededAt = Date.now();
    this.hub?.send('need');
  }
  // A "view" frame starts or resyncs the replay (it is checked against our game build, mods and content first: a mismatch
  // cannot be watched); a "step" frame i must be exactly the next one, else we ask for a fresh view.
  async tagFrame(f) {
    if (f.kind === 'view') {
      if (
        f.protocol !== TAG_PROTOCOL ||
        f.build !== replayVersion ||
        String(f.modHash || '') !== modsInfo().hash ||
        f.contentHash !== (await tagContentHash(this.content))
      ) {
        this.mismatch = true;
        this.status = WATCH_MISMATCH;
        this.stop();
        this.leaveDuel();
        this.render();
        return;
      }
      const view = f.view;
      if (!view || typeof view !== 'object') return;
      await this.ensureRandom(view.randomBoosters);
      if (view.phase !== 'duel' || !f.duel) {
        await this.leaveDuel(view);
        return;
      }
      if (!this.engine || this.duelKey !== keyOf(f.duel.seed) || (f.duel.responses || []).length < this.log.length)
        await this.startTagEngine(f.duel);
      else for (let i = this.log.length; i < (f.duel.responses || []).length; i++) this.applyEntry(f.duel.responses[i]);
      this.enterDuel(view);
      return;
    }
    if (f.kind === 'step') {
      if (!this.engine || keyOf(f.key) !== this.duelKey || !Number.isInteger(f.i)) {
        this.need();
        return;
      }
      if (f.i < this.log.length) return;
      if (f.i > this.log.length) {
        this.need();
        return;
      }
      try {
        this.applyEntry(f.entry);
      } catch (error) {
        console.warn('Spectated step refused:', error.message);
        this.engine.destroy();
        this.engine = null;
        this.need();
        return;
      }
      this.schedulePresent();
    }
  }
  // Builds a new engine for the duel `config` ({seed, responses, ...}) and replays all steps so far.
  async startTagEngine(config) {
    this.engine?.destroy();
    this.engine = null;
    const engine = await this.newDuel();
    if (!this.alive) {
      engine.destroy();
      return;
    }
    this.randomCards?.prepare?.(engine);
    engine.startTag(config);
    this.engine = engine;
    this.duelKey = keyOf(config.seed);
    this.log = [];
    this.fresh = true;
    for (const entry of config.responses || []) this.applyEntry(entry);
    engine.visuals = [];
  }
  // Applies one logged step: an admin action, or a player's response (seat null = the one acting by the rules).
  applyEntry(entry) {
    const e = this.engine;
    if (!entry || typeof entry !== 'object') throw Error('Invalid step.');
    if (entry.admin) e.adminApply(entry.admin);
    else {
      const response = decode(structuredClone(entry.response));
      if (entry.seat === null || entry.seat === undefined) e.respond(response);
      else e.respondFor(entry.seat, entry.number, response);
    }
    this.log.push(entry);
  }
  // Random Pack cards (Tag views carry each player's seeds; Draft rooms carry them per player), built like the players do.
  async ensureRandom(seeds) {
    if (!Array.isArray(seeds) || !seeds.some(s => s?.length)) return;
    const key = JSON.stringify(seeds);
    if (this.randomKey === key) return;
    const built = await this.backend('draft-random-cards', { players: seeds });
    this.randomCards?.add?.(built.cards);
    this.randomCards?.draw?.(built.cards.map(x => x.card.id));
    this.randomKey = key;
  }

  // ---- Draft and Ultimate Collector ----
  // Draft/Collector hub messages: t = presence, room, emote, admin, chat, sync (the players' answers).
  matchMessage(m) {
    if (m.t === 'presence') {
      this.online = Array.isArray(m.online) ? m.online : this.online;
      if (!this.inDuel()) this.render();
      return;
    }
    if (m.t === 'room') {
      if (m.phase !== this.room?.phase || m.game !== this.room?.game) this.refresh();
      return;
    }
    if (m.t === 'emote') {
      if (this.inDuel() && this.room) showDuelEmote(m.emoji, teamOf(this.room, m.seat) === this.room.first);
      return;
    }
    if (m.t === 'admin') {
      if (m.action?.kind === 'text') showAdminText(m.action.text, m.action.seconds);
      return;
    }
    if (m.t === 'chat') {
      this.chatLine(m);
      return;
    }
    if (m.t === 'sync') {
      this.chatSync(m);
      if (Array.isArray(m.online)) this.online = m.online;
      if (m.phase !== this.room?.phase || m.game !== this.room?.game) {
        this.refresh();
        return;
      }
      if (m.phase !== 'duel') return;
      (m.events || []).forEach((event, i) => {
        const n = m.from + i;
        if (n === this.events.length) this.events.push(event);
      });
      this.enqueue(() => this.updateMatchDuel());
      return;
    }
    if (m.t === 'ev') {
      if (m.game !== this.room?.game || this.room?.phase !== 'duel') {
        this.refresh();
        return;
      }
      if (m.n > this.events.length) {
        this.hello();
        return;
      }
      if (m.n === this.events.length) {
        this.events.push({ seat: m.seat, response: m.response, ...(m.admin ? { admin: m.admin } : {}) });
        this.enqueue(() => this.updateMatchDuel());
      }
    }
  }
  // Tells a Draft/Collector hub which game we follow and how many events we already hold, so it sends only the rest.
  hello() {
    this.hub?.send(JSON.stringify({ t: 'hello', game: this.room?.game, after: this.events.length }));
  }
  // A new phase or game: the room's public state again (one request; never polled).
  refresh() {
    if (this.refreshing) return;
    this.refreshing = true;
    this.enqueue(async () => {
      try {
        const ticket = await this.fetchTicket();
        this.key = ticket.key;
        await this.setRoom(ticket.room);
        this.hello();
      } catch (error) {
        if (/ended/i.test(error.message)) {
          this.ended = true;
          this.status = WATCH_ENDED;
          this.stop();
          await this.leaveDuel();
          this.render();
          return;
        }
        throw error;
      } finally {
        this.refreshing = false;
      }
    });
  }
  async setRoom(room) {
    if (!room || typeof room !== 'object') throw Error('Room unavailable.');
    const fresh = this.room?.code !== room.code || this.room?.game !== room.game;
    this.room = room;
    if (fresh) {
      this.events = [];
      this.applied = 0;
      this.gameKey = null;
    }
    if (room.phase === 'duel' && Array.isArray(room.decks)) return this.updateMatchDuel();
    await this.leaveDuel({ phase: room.phase });
  }
  async updateMatchDuel() {
    const r = this.room;
    if (!this.alive || r?.phase !== 'duel' || !Array.isArray(r.decks)) return;
    const key = r.code + ':' + r.game,
      map = duelMap(r);
    if (this.gameKey !== key || !this.engine) {
      this.engine?.destroy();
      this.engine = null;
      await this.ensureRandom((r.players || []).map(p => p.random || []));
      const engine = await this.newDuel();
      if (!this.alive) {
        engine.destroy();
        return;
      }
      this.randomCards?.prepare?.(engine);
      const setup = this.isDraft ? await this.draftSetup(r) : {};
      if (!this.alive) {
        engine.destroy();
        return;
      }
      const order = map.team ? map.order : [[r.first], [1 - r.first]];
      engine.startTag({
        teams: order.map(seats => seats.map(i => ({ main: r.decks[i].main, extra: r.decks[i].extra }))),
        lp: 8000,
        enemyLP: 8000,
        seed: r.seed,
        mode: map.team ? 'team' : 'pvp',
        rules: 2,
        names: order.map(seats =>
          seats.map(i => this.content.characters[r.players[i].character]?.name || r.players[i].name)
        ),
        ...setup
      });
      this.engine = engine;
      this.gameKey = key;
      this.applied = 0;
      this.fresh = true;
    }
    while (this.applied < this.events.length) {
      const event = this.events[this.applied];
      // A room tool change takes a step of its own (collector-ui.js updateDuel).
      if (event.admin) {
        try {
          this.engine.adminApply({ ...event.admin, side: teamOf(r, event.admin.side) ^ r.first });
        } catch (error) {
          console.warn('Room tool change refused:', error.message);
        }
        this.engine.responseNumber++;
        this.applied++;
        continue;
      }
      try {
        this.engine.respondFor(map.slot(event.seat), this.applied, decode(structuredClone(event.response)));
      } catch (error) {
        console.warn('Spectated step refused:', error.message);
        if (!this.replayed) {
          this.replayed = true;
          this.engine.destroy();
          this.engine = null;
          this.gameKey = null;
          this.events = [];
          this.applied = 0;
          this.hello();
        } else {
          this.status = 'This duel cannot be shown here.';
          this.render();
        }
        return;
      }
      this.applied++;
    }
    this.enterDuel(this.duelView(r));
  }
  // Relic scripts for a Draft duel, built the same way as on the players' clients (draft-ui.js duelSetup).
  async draftSetup(r) {
    if (!r.loop || !r.relics?.some(x => x?.length)) return {};
    const team = t => [...new Set(teamSeats(r, t).flatMap(s => r.relics?.[s] || []))];
    if (r.size === 4) {
      const order = duelOrder(r);
      return await this.backend('draft-duel-setup', {
        relics: order.map(seats => team(teamOf(r, seats[0]))),
        characters: order.map(seats => r.players[seats[0]].character),
        decks: order.map(seats => ({
          main: seats.flatMap(i => r.decks[i].main || []),
          extra: seats.flatMap(i => r.decks[i].extra || [])
        })),
        seed: r.seed
      });
    }
    const order = [r.first, 1 - r.first];
    return await this.backend('draft-duel-setup', {
      relics: order.map(i => r.relics[i]),
      characters: order.map(i => r.players[i].character),
      decks: order.map(i => r.decks[i]),
      seed: r.seed
    });
  }
  // The duel screen's run, from engine side 0 (the side that went first): its duelist and relics, and the other side's.
  duelView(r) {
    const sides = [r.first, 1 - r.first].map(t => teamSeats(r, t)),
      relics = t =>
        r.loop && !r.noRelics
          ? [...new Set(sides[t].flatMap(s => r.relics?.[s] || []))].filter(k => this.content.artifacts?.[k])
          : [];
    const own = relics(0),
      enemy = relics(1),
      character = t => r.players[sides[t][0]]?.character;
    return {
      phase: 'duel',
      spectating: true,
      characters: r.players.map(p => p.character),
      modifiers: enemy.map(id => ({
        kind: 'opponent-relic',
        id,
        name: this.content.artifacts[id][0],
        description: this.content.artifacts[id][2]
      })),
      run: {
        character: character(0),
        opponent: character(1),
        pool: [],
        selected: [],
        artifacts: own,
        opponent_relics: enemy,
        curses: [],
        challenge_level: 0,
        lp: 8000,
        gold: 0,
        round: 1,
        stats: {},
        duel: { id: r.code + '-' + r.game }
      }
    };
  }

  // ---- Shared ----
  // Chat. The hub's welcome (Tag) or sync (Draft, Collector) says whether it carries spectator chat (chat:1), this
  // spectator's number (me) and the recent lines; a hub from before spectator chat says none of it.
  chatSync(m) {
    this.chatReady = m.chat === 1;
    this.chatMe = Number.isInteger(m.me) ? m.me : null;
    syncOnlineChat(this);
    if (this.chatReady && Array.isArray(m.chatLog))
      for (const x of m.chatLog.slice(-CHAT_HISTORY)) this.chatLine(x, true);
  }
  chatLine(m, history = false) {
    receiveChatFrame({
      via: this.kind === 'tag' ? 'tag' : 'hub',
      room: this.code,
      seat: hubChatSender(m),
      frame: m,
      at: m?.at,
      history
    });
  }
  chatSend(frame) {
    return !!this.hub?.send(JSON.stringify({ t: 'chat', id: frame.id, seq: frame.seq, text: frame.text }));
  }
  // Players' names by seat, for the chat window.
  chatNames() {
    if (this.kind === 'tag') return (this.view?.characters || []).map(id => this.content.characters?.[id]?.name || '');
    return (this.room?.players || []).map(p => p?.name || this.content.characters?.[p?.character]?.name || '');
  }
  // True while the duel screen is shown.
  inDuel() {
    return this.view?.phase === 'duel';
  }
  enterDuel(view) {
    if (!this.engine) return;
    if (!this.inDuel() || this.view !== view) {
      this.view = view;
      this.mode = 'duel';
      this.onView(view);
    }
    this.badge(true);
    this.schedulePresent();
  }
  // Queues one present() after new steps arrive, however many arrive together.
  schedulePresent() {
    if (this.presentDue) return;
    this.presentDue = true;
    this.enqueue(() => {
      this.presentDue = false;
      this.present();
    });
  }
  present() {
    const e = this.engine;
    if (!e || !this.inDuel()) return;
    const visuals = e.visuals.splice(0),
      cues = this.fresh ? [] : e.spectatorCues(visuals);
    this.fresh = false;
    this.presented = Promise.resolve(this.onDuel(e.spectatorSnapshot({ hands: this.kind === 'tag' }), cues)).catch(
      error => console.warn('Spectated duel:', error.message)
    );
  }
  // Back to the between-duels screen, after the last blows of a finished duel have played.
  async leaveDuel(view = null) {
    if (this.engine || this.inDuel()) {
      await Promise.race([this.presented, new Promise(resolve => setTimeout(resolve, FINISH_WAIT))]);
      this.engine?.destroy();
      this.engine = null;
      this.log = [];
      this.duelKey = null;
      this.gameKey = null;
      clearDuelEmotes();
    }
    this.badge(false);
    this.mode = 'watching';
    this.view = view || { phase: 'watching' };
    this.status = this.statusText();
    if (!this.alive) return;
    this.onView(this.view);
    this.render();
  }
  statusText() {
    if (this.full) return WATCH_FULL;
    if (this.mismatch) return WATCH_MISMATCH;
    if (this.ended) return WATCH_ENDED;
    const phase = this.kind === 'tag' ? this.view?.phase : this.room?.phase;
    if (this.kind === 'tag')
      return (
        TAG_PHASES[phase] ||
        (this.view?.phase === 'watching'
          ? this.hostOnline === false
            ? 'Waiting for the host to connect…'
            : 'Connecting to the room…'
          : 'The players are between duels. The next duel will appear here.')
      );
    return MATCH_PHASES[phase] || 'Connecting to the room…';
  }
  // The duel screen belongs to mobile.js; this small tag says the match is being watched and offers Leave.
  badge(on) {
    let el = document.getElementById('spectate-badge');
    if (!on || !this.alive) {
      el?.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'spectate-badge';
      el.setAttribute('role', 'status');
      el.innerHTML = '<span>Watching</span><button type="button" data-watch="exit">Leave</button>';
      document.body.append(el);
    }
  }
  players() {
    if (this.kind === 'tag') {
      const ids = (this.view?.characters || []).filter(id => id != null);
      return ids.map(id => ({ character: id, name: this.content.characters?.[id]?.name || '' }));
    }
    return (this.room?.players || []).map((p, seat) => ({
      ...p,
      seat,
      offline: Array.isArray(this.online) && this.online[seat] === false
    }));
  }
  // Draws the between-duels screen (players, their state, Leave); during a duel mobile.js draws the board instead.
  render() {
    syncOnlineChat(this);
    if (!this.alive || this.inDuel()) return;
    const r = this.room,
      players = this.players(),
      team = r?.size === 4;
    const portrait = p => {
      const c = this.content.characters?.[p.character];
      return `<div class="tag-player-portrait${p.offline ? ' spectate-away' : ''}">${c ? `<img src="assets/${esc(c.sprite)}" alt="${esc(c.name)}">` : ''}<strong>${esc(p.name || c?.name || '')}</strong></div>`;
    };
    const lineup = team
      ? [0, 1]
          .map(
            t =>
              `<div class="spectate-team">${teamSeats(r, t)
                .map(s => players[s])
                .filter(Boolean)
                .map(portrait)
                .join('')}</div>`
          )
          .join('<span class="spectate-versus">VS</span>')
      : players.map(portrait).join(this.kind === 'tag' ? '' : '<span class="spectate-versus">VS</span>');
    const score =
      r && Array.isArray(r.score) && (r.game || 0) > 0
        ? `<p class="spectate-score"><span>Score</span> <b>${Number(r.score[0]) || 0} – ${Number(r.score[1]) || 0}</b></p>`
        : '';
    this.root.innerHTML = `<div class="collector-page spectate-page"><header><h1>${TITLES[this.kind] || 'Online'}</h1><small>Room ${esc(this.code)}</small>${chatSlot()}<button type="button" data-watch="exit">Leave</button></header><div class="collector-content"><section class="tag-join-screen spectate-screen"><h2>Watching</h2>${this.notice ? `<p class="spectate-notice">${esc(this.notice)}</p>` : ''}${players.length ? `<div class="tag-room-players spectate-players">${lineup}</div>` : ''}${score}<p role="status">${esc(this.status || this.statusText())}</p><p class="spectate-note">${this.kind === 'tag' ? "Spectators see the field and the players' hands." : "Spectators see the field, not the players' hands."}</p></section></div></div>`;
  }
  action(name) {
    if (name === 'exit' || name === 'back') return this.leave();
  }
  // Leave button: stop watching and return to the menu.
  async leave() {
    if (!this.alive) return;
    this.destroy();
    await this.onExit();
  }
  // Removes listeners and the hub socket.
  destroy() {
    this.alive = false;
    setChatPlace(null);
    this.stop();
    this.badge(false);
    document.removeEventListener('click', this.click, true);
    this.engine?.destroy();
    this.engine = null;
    clearDuelEmotes();
  }
}
// roomSize is re-exported for tests that build a spectator's room by hand.
export { roomSize };
