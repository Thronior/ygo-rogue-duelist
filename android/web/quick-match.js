// Quick Match (user, 2026-12-10: "introducing matchmaking for Draft duels, Ultimate collector and tag duels, add it as a
// third option next to host and join"). The button sits next to Host and Join on the Tag character select, the Draft
// character select and the Ultimate Collector home. It opens this window, which waits in the rooms Worker's queue
// (multiplayer/cloudflare/queue.mjs) on one hibernating WebSocket: a connect is one Worker request, and "ping" is
// answered without waking anything, so waiting costs nothing more.
//
// When enough players are found, the one who queued first hosts: the screen makes a private room the normal way with
// the settings the queue sends (host()), and this window sends the code back. The others get the code and join it like
// a typed one (join()). Everything after that is the normal room. User's choices (2026-12-10): stay on the screen while
// searching; after SLOW_NOTE a "nobody found yet" note, and the search stops by itself after QUEUE_MAX. Cancel, Close,
// leaving the screen (cancel() from destroy) or closing the app leave the queue; a lost connection reconnects and
// queues again.
//
// The screen gives a driver: endpoint(), ticket() (what the queue matches on), host(settings,players) -> room code,
// join(code,players), arrived() (everyone is in the hosted room), abandon() (leave a hosted room nobody came to),
// optionally hostHere() (a joiner sees the host live in the room; dead rooms, Dec 10: a joiner whose host never shows up
// within ARRIVE_WAIT leaves the room with abandon() and searches again instead of waiting in a dead lobby),
// nameOf(player), portrait(player), dialog(title,html) and attr (the screen's action attribute: Cancel sends "quick-cancel", Search again
// "quick").
// Imported by tag-ui.js, draft-ui.js and collector-ui.js.
// Milliseconds. QUEUE_MAX: give up searching; SLOW_NOTE: show "nobody found yet"; ARRIVE_WAIT: how long a host (or a
// joiner waiting for the host) waits for the room to fill; FOUND_PAUSE: how long "Match found!" stays before moving on.
export const QUEUE_MAX = 600000,
  SLOW_NOTE = 60000,
  ARRIVE_WAIT = 45000,
  FOUND_PAUSE = 1500;
// Connection health, in milliseconds: send "ping" this often, wait PONG_WAIT for "pong", wait CONNECT_WAIT for the
// socket to open, back off up to MAX_RETRY between reconnects. JOIN_TRIES: joins attempted before giving up.
const PING_EVERY = 20000,
  PONG_WAIT = 8000,
  CONNECT_WAIT = 12000,
  MAX_RETRY = 15000,
  JOIN_TRIES = 3;
// Close codes the queue sends (see the state machine note above QuickMatch).
const CLOSE_BUSY_OR_REPLACED = 4001;
const CLOSE_QUEUE_TIME_UP = 4004;
const CLOSE_HOST_FAILED = 4005;
// Close code this side uses when it drops a dead link.
const CLOSE_DEAD_LINK = 4000;
// WebSocket.OPEN.
const SOCKET_OPEN = 1;
// Milliseconds a finished match waits for the queue to close its socket before dropping it here.
const DONE_SOCKET_GRACE = 5000;
// Milliseconds before searching again after a failed join.
const JOIN_RETRY_WAIT = 2000;
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// One-line reminder of how matches are made, shown in the window for each mode.
const HINT = {
  tag: 'Easy only meets Easy. Otherwise the room plays the lower of both LVLs.',
  draft: 'No relics and Starter relics are on only if every player ticked them.'
};

// The queue address for one ticket: wss:// for https endpoints, ws:// for a local http one (wrangler dev).
// The ticket (what to match on) travels in the "q" query parameter as JSON; the mode in "mode".
export function queueURL(endpoint, mode, ticket) {
  const url = new URL(String(endpoint).replace(/\/$/, '') + '/v3/queue');
  url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:';
  url.searchParams.set('mode', mode);
  url.searchParams.set('q', JSON.stringify(ticket));
  return url.href;
}
// One id per device, so a second tab or a reconnect replaces this device's older ticket instead of meeting itself.
// The id is kept in localStorage under 'ygo-quick-match-id' (the name must stay, it is only a device id).
export function deviceQueueId(storage = globalThis.localStorage) {
  try {
    let id = storage?.getItem('ygo-quick-match-id');
    if (!/^[\w-]{8,64}$/.test(id || '')) {
      id = crypto.randomUUID();
      storage?.setItem('ygo-quick-match-id', id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}
// Milliseconds as "m:ss" (the time spent searching).
export const minutes = ms => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

// State machine in this.state: idle, connecting, searching, reconnecting, busy, found, hosting, joining, arriving,
// done, stopped. Queue messages (field t): busy, queued, requeue, host, match, room (down); room, fail (up).
// Socket close codes from the queue: 4001 busy or replaced by another tab, 4004 queue time up, 4005 host could not
// make the room; 4000 is what this side uses when it drops a dead link.
export class QuickMatch {
  constructor(driver) {
    Object.assign(
      this,
      { nameOf: player => player?.name || '', attr: 'data-tag', foundPause: FOUND_PAUSE, arriveWait: ARRIVE_WAIT },
      driver
    );
    this.state = 'idle';
    this.retries = 0;
    this.joinTries = 0;
  }
  get active() {
    return !['idle', 'done', 'stopped'].includes(this.state);
  }
  start() {
    this.stopTimers();
    this.state = 'connecting';
    this.startedAt = Date.now();
    this.status = 'Searching for players…';
    this.note = '';
    this.players = null;
    this.retries = 0;
    this.joinTries = 0;
    this.open();
    this.tick = setInterval(() => this.onTick(), 1000);
    void this.connect();
  }
  // Cancel, Close, leaving the screen: out of the queue at once. A hosted room nobody reached is left too.
  cancel() {
    if (!this.active && this.state !== 'stopped') return;
    const hosting = this.hostedCode && this.state === 'arriving';
    this.finish('stopped');
    if (hosting) void this.abandon?.().catch(() => {});
    this.closeWindow();
  }
  // A finished match leaves its socket to the queue, which closes it after passing the code on: closing it here first
  // could overtake the code. It is dropped later only if the queue never closes it.
  finish(state) {
    this.state = state;
    this.stopTimers();
    if (state === 'done') {
      const ws = this.ws;
      setTimeout(() => {
        if (this.ws === ws && this.state === 'done') this.dropSocket();
      }, DONE_SOCKET_GRACE);
    } else this.dropSocket();
  }
  stopTimers() {
    clearInterval(this.tick);
    clearTimeout(this.retryTimer);
    clearTimeout(this.pingTimer);
    clearTimeout(this.pongTimer);
    clearTimeout(this.connectTimer);
    this.tick = this.retryTimer = null;
  }
  dropSocket(code = 1000) {
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = ws.onclose = ws.onmessage = ws.onerror = null;
    try {
      ws.close(code, 'Left the queue');
    } catch {}
  }

  // The window. Its parts are updated in place, so the focused button (touch, mouse or controller) never jumps.
  // The dialog's close event comes a moment after close(): by then a window opened again (Search again, a room left
  // and the search resumed) is open, and that close is not the player's.
  open() {
    const modal = document.querySelector('#modal');
    this.modal = modal;
    this.dialog(
      'Quick Match',
      `<div class="quick-match" role="status" aria-live="polite"><div class="quick-match-spinner" aria-hidden="true"><i></i><i></i><i></i></div><p class="quick-match-status"></p><p class="quick-match-time"></p><p class="quick-match-note"></p><ul class="quick-match-players"></ul>${HINT[this.mode] ? `<p class="quick-match-hint">${HINT[this.mode]}</p>` : ''}<div class="quick-match-buttons"><button ${this.attr}="quick-cancel" class="quick-match-cancel">Cancel</button><button ${this.attr}="quick" class="primary quick-match-again" hidden>Search again</button></div></div>`
    );
    if (modal && !this.closeWatch) {
      this.closeWatch = () => {
        if (this.ignoreClose || !this.active || modal.open) return;
        this.cancel();
      };
      modal.addEventListener('close', this.closeWatch);
    }
    this.paint();
  }
  closeWindow() {
    if (this.modal && this.closeWatch) this.modal.removeEventListener('close', this.closeWatch);
    this.closeWatch = null;
    const root = this.root();
    if (root && this.modal?.open) this.modal.close();
  }
  root() {
    return document.querySelector('#modal .quick-match');
  }
  paint() {
    const root = this.root();
    if (!root) return;
    root.dataset.state = this.state;
    // Sets an element's text only when it changed (no needless DOM writes on each update).
    const set = (selector, text) => {
      const element = root.querySelector(selector);
      if (element && element.textContent !== text) element.textContent = text;
    };
    set('.quick-match-status', this.status);
    set('.quick-match-note', this.note);
    set(
      '.quick-match-time',
      ['connecting', 'searching', 'reconnecting'].includes(this.state) ? minutes(Date.now() - this.startedAt) : ''
    );
    const list = root.querySelector('.quick-match-players'),
      html = (this.players || [])
        .map(
          (player, i) =>
            `<li class="${i === this.you ? 'quick-match-you' : ''}">${this.portrait?.(player) || ''}<strong>${esc(this.nameOf(player))}</strong>${player.host ? '<small>Host</small>' : ''}${i === this.you ? '<small>You</small>' : ''}</li>`
        )
        .join('');
    if (list && list.dataset.html !== html) {
      list.innerHTML = html;
      list.dataset.html = html;
    }
    const over = this.state === 'stopped';
    root.querySelector('.quick-match-again').hidden = !over;
    root.querySelector('.quick-match-spinner').hidden = over || this.state === 'found';
    const cancel = root.querySelector('.quick-match-cancel');
    cancel.textContent = over ? 'Close' : 'Cancel';
    cancel.disabled = ['hosting', 'joining'].includes(this.state);
  }
  say(status, note = '') {
    this.status = status;
    this.note = note;
    this.paint();
  }
  stop(status) {
    const hosting = this.hostedCode && this.state === 'arriving';
    this.finish('stopped');
    if (hosting) void this.abandon?.().catch(() => {});
    this.say(status);
  }
  onTick() {
    if (!this.active) return;
    const waited = Date.now() - this.startedAt;
    if (['searching', 'connecting', 'reconnecting'].includes(this.state) && waited >= QUEUE_MAX) {
      this.stop('Nobody found in 10 minutes. Try again, or host a room for others to join.');
      return;
    }
    if (this.state === 'searching' && waited >= SLOW_NOTE && !this.note)
      this.note = 'Nobody found yet. Still searching…';
    this.paint();
  }

  // Opens the WebSocket with the 'shadowrun' sub-protocol; a failed or silent connect counts as lost().
  async connect() {
    if (!this.active) return;
    let url;
    try {
      url = queueURL(await this.endpoint(), this.mode, await this.ticket());
    } catch (error) {
      this.stop(error?.message || 'Quick Match is not available right now.');
      return;
    }
    if (!this.active) return;
    let ws;
    try {
      ws = this.ws = new WebSocket(url, ['shadowrun']);
    } catch {
      this.lost();
      return;
    }
    this.connectTimer = setTimeout(() => this.lost(), CONNECT_WAIT);
    ws.onopen = () => {
      clearTimeout(this.connectTimer);
      this.ping(1000);
    };
    ws.onmessage = e => {
      if (e.data === 'pong') {
        clearTimeout(this.pongTimer);
        this.pongTimer = null;
        this.ping();
        return;
      }
      let message;
      try {
        message = JSON.parse(e.data);
      } catch {
        return;
      }
      void this.message(message);
    };
    ws.onclose = e => this.closed(e.code);
    ws.onerror = () => {};
  }
  ping(wait = PING_EVERY) {
    clearTimeout(this.pingTimer);
    this.pingTimer = setTimeout(() => {
      if (this.ws?.readyState !== SOCKET_OPEN) return;
      try {
        this.ws.send('ping');
      } catch {
        this.lost();
        return;
      }
      this.pongTimer = setTimeout(() => this.lost(), PONG_WAIT);
    }, wait);
  }
  send(data) {
    try {
      this.ws?.send(JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }
  // The link died (no close, a failed connect, a missed pong): queue again after 1, 2, 4, 8 seconds, then every 15
  // (MAX_RETRY).
  lost() {
    clearTimeout(this.connectTimer);
    clearTimeout(this.pingTimer);
    clearTimeout(this.pongTimer);
    this.dropSocket(CLOSE_DEAD_LINK);
    if (!this.active || ['hosting', 'joining', 'arriving'].includes(this.state)) return;
    this.state = 'reconnecting';
    this.players = null;
    this.say('Connection lost. Reconnecting…');
    const wait = Math.min(MAX_RETRY, 1000 * 2 ** Math.min(this.retries++, 4));
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.state === 'reconnecting') void this.connect();
    }, wait);
  }
  closed(code) {
    this.ws = null;
    clearTimeout(this.pingTimer);
    clearTimeout(this.pongTimer);
    clearTimeout(this.connectTimer);
    if (!this.active || ['hosting', 'joining', 'arriving'].includes(this.state)) return;
    if (code === CLOSE_BUSY_OR_REPLACED) {
      this.stop(
        this.state === 'busy'
          ? 'Quick Match is busy right now. Try again in a minute.'
          : 'Quick Match was opened somewhere else.'
      );
      return;
    }
    if (code === CLOSE_QUEUE_TIME_UP) {
      this.stop('Nobody found in 10 minutes. Try again, or host a room for others to join.');
      return;
    }
    if (code === CLOSE_HOST_FAILED) {
      this.stop('The room could not be opened. Try again.');
      return;
    }
    this.lost();
  }
  async message(message) {
    if (!this.active) return;
    if (message.t === 'busy') {
      this.state = 'busy';
      return;
    }
    // In the queue again: a reason shown before ("…Searching again…") stays; a reconnect message goes.
    if (message.t === 'queued') {
      this.retries = 0;
      this.state = 'searching';
      this.players = null;
      this.say(this.status === 'Connection lost. Reconnecting…' ? 'Searching for players…' : this.status, this.note);
      return;
    }
    if (message.t === 'requeue') {
      // The match fell through before the code went out (a player left): back in the queue, same place.
      if (this.state === 'hosting') {
        this.requeued = true;
        return;
      }
      this.state = 'searching';
      this.players = null;
      this.say('The other player left. Searching again…');
      return;
    }
    if (message.t === 'host' || message.t === 'match') {
      this.state = 'found';
      this.players = Array.isArray(message.players) ? message.players : [];
      this.you = message.you;
      this.requeued = false;
      this.say('Match found!');
      this.onFound?.();
      if (message.t !== 'host') {
        await sleep(this.foundPause);
        if (this.state === 'found') this.say('Match found!', 'Waiting for the room…');
        return;
      }
      await sleep(this.foundPause);
      if (this.state !== 'found') return;
      this.state = 'hosting';
      this.say('Match found!', 'Opening the room…');
      let code;
      try {
        this.ignoreClose = true;
        code = await this.host(message.settings || {}, this.players);
      } catch (error) {
        this.ignoreClose = false;
        this.send({ t: 'fail' });
        this.stop(error?.message || 'The room could not be opened. Try again.');
        return;
      }
      this.ignoreClose = false;
      if (this.state === 'stopped') {
        if (code) void this.abandon?.().catch(() => {});
        return;
      }
      this.hostedCode = code;
      // A player left while the room was being made: leave it and keep searching on the same socket.
      if (this.requeued || !this.ws) {
        this.requeued = false;
        await this.leaveRoom();
        if (!this.ws) {
          this.lost();
          return;
        }
        this.state = 'searching';
        this.players = null;
        this.open();
        this.say('The other player left. Searching again…');
        return;
      }
      // The queue closes this socket once it has passed the code on; closing it here could overtake the code.
      this.send({ t: 'room', code });
      this.state = 'arriving';
      this.say('Match found!', 'Waiting for the other players…');
      return this.awaitArrival();
    }
    if (message.t === 'room' && this.state === 'found') {
      this.state = 'joining';
      this.say('Match found!', 'Joining the room…');
      try {
        this.ignoreClose = true;
        await this.join(String(message.code), this.players);
      } catch (error) {
        this.ignoreClose = false;
        if (this.state !== 'joining') return;
        if (++this.joinTries >= JOIN_TRIES) {
          this.stop(error?.message || 'The room could not be joined. Try again.');
          return;
        }
        this.state = 'reconnecting';
        this.players = null;
        this.open();
        this.say('The room could not be joined. Searching again…');
        this.retryTimer = setTimeout(() => {
          if (this.state === 'reconnecting') void this.connect();
        }, JOIN_RETRY_WAIT);
        return;
      }
      this.ignoreClose = false;
      if (this.hostHere) {
        this.hostedCode = String(message.code);
        this.state = 'arriving';
        return this.awaitArrival(this.hostHere, 'The other player left. Searching again…');
      }
      this.finish('done');
      this.closeWindow();
    }
  }
  // The host waits up to ARRIVE_WAIT for everyone to reach the room (local checks, no requests). If someone never comes
  // (their link died with the code on the way), the room is left and the search goes on.
  // A joiner with hostHere() waits the same way for the host.
  async awaitArrival(isEveryoneIn = this.arrived, reason = 'Nobody came to the room. Searching again…') {
    const until = Date.now() + this.arriveWait;
    while (this.state === 'arriving') {
      if (isEveryoneIn?.()) {
        this.finish('done');
        this.closeWindow();
        return;
      }
      if (Date.now() >= until) break;
      await sleep(Math.min(1000, this.arriveWait / 4));
    }
    if (this.state !== 'arriving') return;
    await this.leaveRoom();
    if (this.state !== 'arriving') return;
    this.state = 'connecting';
    this.players = null;
    this.open();
    this.say(reason);
    void this.connect();
  }
  async leaveRoom() {
    this.ignoreClose = true;
    try {
      await this.abandon?.();
    } catch {
    } finally {
      this.ignoreClose = false;
      this.hostedCode = null;
    }
  }
}
