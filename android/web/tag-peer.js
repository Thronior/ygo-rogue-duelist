// TagPeer: the link between the two players of a Tag room (wire format and timings below). Imported by tag-session.js.

import { HubSocket } from './hub-socket.js';
import { parseRemote } from './safe-json.js';
// Reliable partner link. Frames start on the room hub, so play begins as soon as both players are there, and move to a
// direct WebRTC channel when one opens. Numbered, acknowledged frames survive any change of route or a dropped socket.
// Timing in ms. DIRECT_*: the direct channel pings every 2 s and counts as down after 5 s of silence; frames above
// DIRECT_LIMIT characters go over the hub instead. ATTEMPT_WAIT: how long one direct connection try may take.
// TOUCH_EVERY: refresh of the room's expiry (rooms expire a day after the last contact).
const DIRECT_PING = 2000,
  DIRECT_SILENCE = 5000,
  DIRECT_LIMIT = 200000,
  ATTEMPT_WAIT = 15000,
  TOUCH_EVERY = 7200000;
// ACK_*: how long a lone acknowledgement waits (direct / via hub). RESEND_*: unacknowledged frames are checked every
// 2 s and resent after 4 s. PROBE_AFTER / QUIET_PROBE: when to ping the hub if frames or the partner go quiet.
// PARTNER_CHECK: when to ask the hub whether the partner is still there.
const ACK_DIRECT = 150,
  ACK_HUB = 1200,
  RESEND_CHECK = 2000,
  RESEND_AFTER = 4000,
  PROBE_AFTER = 4000,
  PARTNER_CHECK = 15000,
  QUIET_PROBE = 5000;
const REQUEST_TIMEOUT_MS = 10000;
const FAILING_CHECK_EVERY = 4; // failed hub connects between two asks to the room service
const SEAT_TAKEN = 4001; // hub close code: the same seat connected from somewhere else
const FAST_DIRECT_TRIES = 3; // direct tries with a short back-off before the slow retry
const DIRECT_FIRST_RETRY = 15000; // ms, doubled after each failure (15 s, 30 s, 60 s)
const DIRECT_SLOW_RETRY = 600000; // 10 minutes
const RESEND_RTT_FACTOR = 3; // frames are resent after RESEND_AFTER or 3 round trips, whichever is longer
const MAX_FRAME = 1048000; // characters of one encoded frame
// Wire format between the two players (JSON text, over the hub or the data channel):
//   {s: sender sid, t: target sid, q: sequence number, a: highest sequence received, d: payload}  a data frame
//   {l: sid, to: partner sid}  link announcement (resets numbering when the partner's sid changed)
//   {ping: ms} / {pong: ms}  direct channel round trip
//   {sig: {type: offer|answer|candidate, attempt, ...}}  WebRTC signalling, passed through the hub
// Frames from the hub itself carry a "hub" key (welcome, peer, watchers, chat, admin). The names must match
// multiplayer/cloudflare hub.mjs.
export class TagPeer {
  // endpoint: the rooms Worker (HTTPS, or localhost). onState(state, detail): link changes. onMessage(payload): the
  // partner's messages, in order. iceServers: WebRTC servers to use instead of the Worker's. relayOnly: never try the
  // direct route.
  constructor(endpoint, { onState = () => {}, onMessage = () => {}, iceServers = null, relayOnly = false } = {}) {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname))
      throw Error('Use HTTPS for the room service.');
    this.endpoint = url.href.replace(/\/$/, '');
    this.onState = onState;
    this.onMessage = onMessage;
    this.customIce = iceServers;
    this.relayOnly = relayOnly;
    this.closed = true;
    this.sid = crypto.randomUUID().slice(0, 8);
    this.peerSid = null;
    this.linked = false;
    this.outSeq = 0;
    this.inSeq = 0;
    this.outbox = [];
    this.early = new Map();
    this.attempt = 0;
    this.directFailures = 0;
    this.retryDirect = () => {
      this.directFailures = 0;
      if (this.linked && !this.directUp) this.planDirect(0);
    };
  }
  // POSTs to the rooms Worker (/v2/<action>) with the seat token; throws an Error with .status on a refused request.
  async request(action, body = {}) {
    const response = await fetch(`${this.endpoint}/v2/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
      body: JSON.stringify({ code: this.code, ...body }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    const result = await response.json();
    if (!response.ok) {
      const error = Error(result.error || 'Room service unavailable.');
      error.status = response.status;
      throw error;
    }
    return result;
  }
  // A listed room (room-list.js) sends its name, version, duelist and level; a private one sends nothing extra.
  async host(listing = {}) {
    return this.open(await this.request('create', listing));
  }
  // A saved seat token the room no longer knows (its lobby seat went to someone else) is dropped, and the join is tried
  // once more as a new player.
  async join(code) {
    if (!/^[A-Z2-9]{5}$/.test(code.toUpperCase())) throw Error('Enter the five-character room code.');
    const room = code.toUpperCase(),
      key = this.endpoint + ':tag:' + room,
      saved = localStorage.getItem(key);
    if (saved)
      try {
        return await this.open(await this.request('join', { code: room, resumeToken: saved }));
      } catch (error) {
        if (error.status !== 400 || !/cannot resume/i.test(error.message)) throw error;
        localStorage.removeItem(key);
      }
    // The join id stays until a join is answered, so a retry after a lost answer gets the same seat back.
    const idKey = this.endpoint + ':tag-join:' + room,
      joinId = localStorage.getItem(idKey) || crypto.randomUUID();
    localStorage.setItem(idKey, joinId);
    // watch:true (user, 2026-12-07): a full room answers with a spectator ticket instead of an error (spectate-ui.js).
    let session;
    try {
      session = await this.request('join', { code: room, joinId, watch: true });
    } catch (error) {
      if (error.status && error.status < 500) localStorage.removeItem(idKey);
      throw error;
    }
    localStorage.removeItem(idKey);
    if (session.spectate) {
      const error = Error('This room is full. Watching it instead.');
      error.spectate = { kind: 'tag', code: session.code, key: session.watch, endpoint: this.endpoint };
      throw error;
    }
    return this.open(session);
  }
  // Stores the seat token (localStorage "<endpoint>:tag:<code>"; key must stay, it is how a player reconnects) and connects.
  async open(session) {
    this.closed = false;
    Object.assign(this, session);
    localStorage.setItem(this.endpoint + ':tag:' + this.code, this.token);
    await globalThis.flushDesktopStorage?.();
    this.onState(session.resumed ? 'reconnecting' : 'waiting', this.code);
    this.connectHub();
    return { code: this.code, seat: this.seat };
  }
  // Opens the room hub WebSocket (subprotocols carry the room code and token) and starts the resend ticker.
  connectHub() {
    this.hub?.stop();
    this.hub = new HubSocket(
      this.endpoint.replace(/^http/, 'ws') + '/v3/hub',
      ['shadowrun', 'room.' + this.code, 'auth.' + this.token],
      {
        onOpen: () => {},
        onClose: code => this.hubClosed(code),
        onMessage: text => this.hubMessage(text),
        onFailing: count => this.hubFailing(count)
      }
    );
    this.hub.start();
    clearInterval(this.ticker);
    this.ticker = setInterval(() => this.tick(), RESEND_CHECK);
    this.touchedAt = Date.now();
    globalThis.addEventListener?.('online', this.retryDirect);
  }
  // A connect that keeps failing may mean the room is gone; only the room service can say so.
  async hubFailing(count) {
    if (this.closed || count < FAILING_CHECK_EVERY || count % FAILING_CHECK_EVERY) return;
    this.onState('signaling-error', 'Reconnecting to the room');
    try {
      await this.request('join', { code: this.code, resumeToken: this.token });
    } catch (error) {
      if ([400, 426].includes(error.status)) {
        this.suspend();
        this.onState('error', error.message);
      }
    }
  }
  // Close code 4001 means the same seat connected from somewhere else.
  hubClosed(code) {
    if (code === SEAT_TAKEN) {
      this.suspend();
      this.onState('error', 'This room was opened somewhere else.');
      return;
    }
    if (!this.directUp) this.linkDown();
  }
  // One message from the hub: its own control packets, signalling, or the partner's frame.
  hubMessage(text) {
    // A partner's frames pass through the hub as they were sent: parsed without prototype keys, and only objects.
    let packet;
    try {
      packet = parseRemote(text);
    } catch {
      return;
    }
    if (!packet || typeof packet !== 'object' || Array.isArray(packet)) return;
    // chat:1: the hub carries spectator chat (user, 2026-12-08); chatLog: what spectators said before this connect.
    if (packet.hub === 'welcome') {
      this.hubChat = packet.chat === 1;
      if (this.hubChat && Array.isArray(packet.chatLog)) this.onHubChat?.(packet.chatLog, true);
      if (packet.watchers) this.onWatchers?.({ count: packet.watchers, need: true });
      if (packet.peer) this.announce();
      else if (!this.directUp) this.linkDown();
      return;
    }
    // A spectator's chat line (hub.mjs TagHub.chat). The hub drops partner frames that carry a "hub" key, so this is the hub's.
    if (packet.hub === 'chat') {
      this.onHubChat?.([packet], false);
      return;
    }
    // Spectators on the room hub (hub.mjs TagHub): how many, and whether they need everything again (tag-session.js).
    if (packet.hub === 'watchers') {
      this.onWatchers?.(packet);
      return;
    }
    if (packet.hub === 'peer') {
      if (packet.online) this.announce();
      else if (!this.directUp) this.linkDown();
      return;
    }
    if (packet.sig) {
      this.signal(packet.sig);
      return;
    }
    if (packet.hub === 'admin') {
      this.onAdmin?.(packet.action);
      return;
    }
    this.frame(packet);
  }
  // What spectators see, from the host only: the hub passes {"watch":...} frames to spectator sockets and nobody else.
  // Best effort: a spectator that misses one asks for everything again.
  watchSend(data) {
    try {
      return !!this.hub?.send(JSON.stringify({ watch: data }));
    } catch {
      return false;
    }
  }
  // This player's own chat line, copied to the room hub for spectators (only a hub that said chat:1 takes it).
  chatSend(frame) {
    try {
      return !!(
        this.hubChat && this.hub?.send(JSON.stringify({ t: 'chat', id: frame.id, seq: frame.seq, text: frame.text }))
      );
    } catch {
      return false;
    }
  }
  // The host's answer to the room tool; the hub keeps it and never forwards it.
  adminReport(report) {
    try {
      this.hub?.send(JSON.stringify({ adminReport: report }));
    } catch {}
  }
  // Tells the partner this side's sid (the {l, to} packet).
  announce() {
    this.hub?.send(JSON.stringify({ l: this.sid, to: this.peerSid }));
  }
  // Marks the partner link as down (once) and tells the session.
  linkDown() {
    if (!this.linked) return;
    this.linked = false;
    this.onState('disconnected');
  }
  // Handles a packet from the partner (either route): ping/pong, link announcements, then numbered data frames, which
  // are delivered in order (later ones wait in `early`) and acknowledged.
  frame(packet) {
    this.heardAt = Date.now();
    if (packet.ping) {
      this.rawDirect({ pong: packet.ping });
      return;
    }
    if (packet.pong) {
      this.directRtt = Date.now() - packet.pong;
      return;
    }
    if (packet.l) {
      const fresh = packet.l !== this.peerSid,
        wasLinked = this.linked;
      if (fresh) {
        this.peerSid = packet.l;
        this.outSeq = 0;
        this.inSeq = 0;
        this.outbox = [];
        this.early.clear();
        this.closeDirect();
      }
      if (packet.to !== this.sid || !wasLinked) this.announce();
      this.linked = true;
      this.resend();
      if (fresh || !wasLinked) this.onState('connected');
      this.planDirect(0);
      return;
    }
    if (packet.s !== this.peerSid || packet.t !== this.sid) return;
    if (!this.linked) {
      this.linked = true;
      this.onState('connected');
    }
    if (packet.a) this.acknowledged(packet.a);
    if (!packet.q) return;
    if (packet.q > this.inSeq + 1) this.early.set(packet.q, packet.d);
    else if (packet.q === this.inSeq + 1) {
      this.deliver(packet.q, packet.d);
      for (let next = this.inSeq + 1; this.early.has(next); next = this.inSeq + 1) {
        const held = this.early.get(next);
        this.early.delete(next);
        this.deliver(next, held);
      }
    }
    this.scheduleAck();
  }
  // Hands the next in-order payload to the session.
  deliver(seq, payload) {
    this.inSeq = seq;
    this.onMessage(payload);
  }
  // Drops frames the partner confirmed.
  acknowledged(ack) {
    this.ackedOut = Math.max(this.ackedOut || 0, ack);
    while (this.outbox.length && this.outbox[0].q <= ack) this.outbox.shift();
  }
  // Every data frame carries an ack, so a separate one goes out only when the line stays quiet.
  scheduleAck() {
    if (this.ackTimer) return;
    this.ackTimer = setTimeout(
      () => {
        this.ackTimer = null;
        this.transmit(JSON.stringify({ s: this.sid, t: this.peerSid, a: this.inSeq }));
      },
      this.directUp ? ACK_DIRECT : ACK_HUB
    );
  }
  // Sends over the direct channel when it is up and the text is small enough, otherwise via the hub.
  transmit(text) {
    if (this.directUp && text.length < DIRECT_LIMIT) {
      try {
        this.channel.send(text);
        return true;
      } catch {
        this.directLost();
      }
    }
    return !!this.hub?.send(text);
  }
  // Sends every unacknowledged frame again.
  resend() {
    const now = Date.now();
    for (const item of this.outbox) {
      item.at = now;
      this.transmit(this.encode(item));
    }
  }
  // One data frame (see the wire format above); `a` acknowledges everything received so far.
  encode(item) {
    return JSON.stringify({ s: this.sid, t: this.peerSid, q: item.q, a: this.inSeq, d: item.d });
  }
  // Every RESEND_CHECK ms: pings, probes a possibly dead hub socket, resends old frames, keeps the room alive.
  tick() {
    const now = Date.now(),
      oldest = this.outbox[0];
    if (this.channel?.readyState === 'open' && now - (this.directPingAt || 0) >= DIRECT_PING) {
      this.directPingAt = now;
      this.rawDirect({ ping: now });
    }
    if (this.wasDirect && !this.directUp) {
      this.wasDirect = false;
      this.directLost();
    }
    // An unanswered frame is the fastest sign of a dead socket, well ahead of the next routine ping.
    if (oldest && now - oldest.first >= PROBE_AFTER) this.hub?.ping();
    // A player who is only waiting has no frame to go unanswered, so silence when a move is due has to do the same job.
    if (!this.directUp && this.expecting?.() && now - Math.max(this.heardAt || 0, this.probedAt || 0) >= QUIET_PROBE) {
      this.probedAt = now;
      this.hub?.ping();
    }
    if (oldest && now - oldest.at >= Math.max(RESEND_AFTER, (this.rtt() || 0) * RESEND_RTT_FACTOR)) this.resend();
    if (oldest && now - (oldest.first || now) >= PARTNER_CHECK && now - (this.checkAt || 0) >= PARTNER_CHECK) {
      this.checkAt = now;
      this.hub?.send('check');
    }
    // Rooms expire a day after the last contact, and a direct game may not touch the service for hours.
    if (now - this.touchedAt >= TOUCH_EVERY) {
      this.touchedAt = now;
      this.request('poll', { after: 0, generation: this.generation }).catch(() => {});
    }
  }
  // Sends an unnumbered packet (ping, pong) on the direct channel when it is open.
  rawDirect(data) {
    try {
      if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify(data));
    } catch {}
  }
  // True while the direct channel is open and has been heard from recently.
  get directUp() {
    return this.channel?.readyState === 'open' && Date.now() - (this.directSeen || 0) < DIRECT_SILENCE;
  }
  // Wires a WebRTC data channel; callbacks from an older attempt are ignored.
  attach(channel) {
    this.channel = channel;
    const attempt = this.attempt;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      if (attempt !== this.attempt) return;
      clearTimeout(this.attemptTimer);
      this.directSeen = Date.now();
      this.directFailures = 0;
      this.wasDirect = true;
      this.directPingAt = 0;
      this.resend();
      this.onState('route', 'direct');
    };
    channel.onmessage = e => {
      if (attempt !== this.attempt || typeof e.data !== 'string') return;
      this.directSeen = Date.now();
      try {
        const packet = parseRemote(e.data);
        if (packet && typeof packet === 'object' && !Array.isArray(packet)) this.frame(packet);
      } catch (error) {
        console.warn('Peer frame:', error.message);
      }
    };
    channel.onclose = () => {
      if (attempt === this.attempt) this.directLost();
    };
  }
  // The hub is already carrying the room, so losing the direct route costs one resend, not a reconnect.
  directLost() {
    if (this.channel || this.pc) {
      this.closeDirect();
      this.resend();
      this.onState('route', 'relay');
      if (!this.hub?.isOpen) this.linkDown();
      this.directFailures++;
      this.planDirect();
    }
  }
  // Tears down the direct connection; raising `attempt` makes late callbacks of the old one do nothing.
  closeDirect() {
    this.attempt++;
    clearTimeout(this.attemptTimer);
    this.wasDirect = false;
    this.directRtt = null;
    if (this.channel) {
      this.channel.onopen = this.channel.onclose = this.channel.onmessage = null;
      try {
        this.channel.close();
      } catch {}
      this.channel = null;
    }
    if (this.pc) {
      this.pc.onicecandidate = this.pc.onconnectionstatechange = this.pc.ondatachannel = null;
      try {
        this.pc.close();
      } catch {}
      this.pc = null;
    }
  }
  // Only the host offers. After three failures it tries once every 10 minutes: a route that fails early in a session
  // can open later, and only a rejoin used to bring it back (tag stalls, 2026-11-02). Each try is a few hub frames.
  planDirect(wait) {
    if (this.relayOnly || this.seat !== 0 || this.closed || !this.linked || this.pc || this.directTimer) return;
    this.directTimer = setTimeout(
      () => {
        this.directTimer = null;
        this.offer().catch(() => this.directFailed());
      },
      wait ??
        (this.directFailures >= FAST_DIRECT_TRIES ? DIRECT_SLOW_RETRY : DIRECT_FIRST_RETRY * 2 ** this.directFailures)
    );
  }
  // A direct try failed: closes it and plans the next one (planDirect backs off: 15 s, 30 s, 60 s, then every 10 min).
  directFailed() {
    this.closeDirect();
    this.directFailures++;
    this.planDirect();
  }
  // New RTCPeerConnection; ICE candidates go to the partner through the hub.
  makePC() {
    this.closeDirect();
    const pc = (this.pc = new RTCPeerConnection({ iceServers: this.customIce || this.iceServers || [] })),
      attempt = this.attempt;
    pc.onicecandidate = e => {
      if (e.candidate && attempt === this.attempt)
        this.hub?.send(
          JSON.stringify({
            sig: { type: 'candidate', attempt: this.remoteAttempt ?? attempt, candidate: e.candidate.toJSON() }
          })
        );
    };
    pc.onconnectionstatechange = () => {
      if (attempt === this.attempt && pc.connectionState === 'failed')
        this.seat === 0 ? this.directLost() : this.closeDirect();
    };
    pc.ondatachannel = e => this.attach(e.channel);
    return pc;
  }
  // Host side of the direct connection: creates the data channel and sends an offer.
  async offer() {
    if (this.closed || !this.linked) return;
    const pc = this.makePC();
    this.remoteAttempt = undefined;
    this.attach(pc.createDataChannel('shadow-run-tag', { ordered: true }));
    this.candidates = [];
    await pc.setLocalDescription(await pc.createOffer());
    this.hub?.send(JSON.stringify({ sig: { type: 'offer', attempt: this.attempt, sdp: pc.localDescription.sdp } }));
    this.attemptTimer = setTimeout(() => {
      if (this.pc === pc && !this.directUp) this.directFailed();
    }, ATTEMPT_WAIT);
  }
  // Guest answers offers; both sides exchange ICE candidates (held until the remote description is set).
  async signal(message) {
    try {
      if (message.type === 'offer') {
        if (this.seat === 0) return;
        const pc = this.makePC();
        this.remoteAttempt = message.attempt;
        this.candidates = [];
        await pc.setRemoteDescription({ type: 'offer', sdp: message.sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        this.hub?.send(
          JSON.stringify({ sig: { type: 'answer', attempt: message.attempt, sdp: pc.localDescription.sdp } })
        );
        await this.flushCandidates();
      } else if (message.type === 'answer') {
        if (this.seat !== 0 || message.attempt !== this.attempt || !this.pc) return;
        await this.pc.setRemoteDescription({ type: 'answer', sdp: message.sdp });
        await this.flushCandidates();
      } else if (message.type === 'candidate') {
        if (message.attempt !== (this.remoteAttempt ?? this.attempt) && this.seat === 0) return;
        if (this.pc?.remoteDescription) await this.pc.addIceCandidate(message.candidate);
        else (this.candidates ??= []).push(message.candidate);
      }
    } catch (error) {
      console.warn('Direct route:', error.message);
    }
  }
  // Adds the ICE candidates that arrived before the remote description was set.
  async flushCandidates() {
    const waiting = this.candidates || [];
    this.candidates = [];
    for (const candidate of waiting) await this.pc?.addIceCandidate(candidate);
  }
  // Kept so TagPeer and the other room clients share one interface; this link has no phases.
  setPhase() {}
  // Queues while the partner is away: acknowledged delivery resumes when either route returns.
  send(payload) {
    if (!this.peerSid) throw Error('Peer disconnected. The run is paused.');
    const now = Date.now(),
      item = { q: this.outSeq + 1, d: payload, at: now, first: now },
      text = this.encode(item);
    if (text.length > MAX_FRAME) throw Error('Peer packet too large.');
    this.outSeq++;
    this.outbox.push(item);
    clearTimeout(this.ackTimer);
    this.ackTimer = null;
    this.transmit(text);
  }
  // 'direct', 'relay' (via the hub) or 'connecting'.
  get route() {
    return this.directUp ? 'direct' : this.hub?.isOpen ? 'relay' : 'connecting';
  }
  // Round trip in ms on the current route, or null when unknown.
  rtt() {
    return this.directUp ? (this.directRtt ?? null) : this.hub?.rtt == null ? null : this.hub.rtt * 2;
  }
  // Link figures for the screen: route, round trip (ms), linked, and frames still unacknowledged.
  stats() {
    return { route: this.route, rtt: this.rtt(), linked: this.linked, backlog: this.outbox.length };
  }
  // Reopens the hub after a suspend, or wakes an idle socket.
  async reconnect() {
    if (this.closed) {
      this.closed = false;
      this.connectHub();
      return;
    }
    this.hub?.wake();
  }
  // A temporary disconnect keeps the seat token. Only Leave releases the room.
  suspend() {
    this.closed = true;
    this.linked = false;
    clearInterval(this.ticker);
    clearTimeout(this.ackTimer);
    this.ackTimer = null;
    clearTimeout(this.directTimer);
    this.directTimer = null;
    globalThis.removeEventListener?.('online', this.retryDirect);
    this.hub?.stop();
    this.hub = null;
    this.closeDirect();
  }
  // A room the host already closed answers 'leave' with an error; the seat is released either way (Discord, Nov 15:
  // the guest's Exit used to throw here and leave them stuck in the room). A 'leave' that never reached the room keeps
  // the token, so joining again resumes the seat instead of finding it taken (bug report, 2026-11-23).
  async close() {
    this.suspend();
    if (this.token) {
      let reached = true;
      try {
        await this.request('leave');
      } catch (error) {
        reached = !!error.status;
      }
      if (reached) localStorage.removeItem(this.endpoint + ':tag:' + this.code);
      this.token = null;
      await globalThis.flushDesktopStorage?.();
    }
  }
}
