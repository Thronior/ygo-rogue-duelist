// In-process Cloudflare stand-in for online tests: real hub and registry classes behind a controllable network.
// A client's link can have latency, jitter, a silent cut (half-open sockets) or a hard close. Counts every "Worker
// request" and every inbound hub message so tests can hold the request budget.
// The Workers runtime allows `new Response(null, {status: 101, webSocket})` for a WebSocket upgrade; Node does not
// (status must be 200-599), so 101 answers become a plain object the fake client reads.
const RealResponse = globalThis.Response;
globalThis.Response = new Proxy(RealResponse, {
  construct(target, args) {
    return args[1]?.status === 101 ? { status: 101, webSocket: args[1].webSocket, ok: false } : new target(...args);
  }
});
globalThis.WebSocketRequestResponsePair ??= class {
  constructor(request, response) {
    this.request = request;
    this.response = response;
  }
};
// Workers' WebSocketPair: {0: client end, 1: server end}. Frames the server sends before a FakeNet client socket is
// attached (`fake`) wait in `held` and are delivered on attach.
globalThis.WebSocketPair = function () {
  const server = new ServerSocket(),
    held = [];
  let target = null;
  const client = {
    server,
    held,
    get fake() {
      return target;
    },
    set fake(value) {
      target = value;
      for (const text of held.splice(0)) value.fromServer(text);
    }
  };
  server.client = client;
  return { 0: client, 1: server };
};
// Waits ms of real time (the harness uses real timers); also exported for the tests.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// The hub's end of a socket: the attachment/tags API of a hibernatable Durable Object WebSocket. readyState 1 = open, 3 = closed.
class ServerSocket {
  readyState = 1;
  attachment = null;
  tags = [];
  serializeAttachment(value) {
    this.attachment = value;
  }
  deserializeAttachment() {
    return this.attachment;
  }
  send(text) {
    if (this.client.fake) this.client.fake.fromServer(text);
    else this.client.held.push(text);
  }
  close(code, reason) {
    if (this.readyState !== 1) return;
    this.readyState = 3;
    this.client.fake?.closedByServer(code, reason);
  }
}
// In-memory Durable Object storage. Values are structured-cloned like the real one; `writes` counts rows written
// (put per key, setAlarm) so tests can hold the storage write budget.
export class FakeStorage {
  data = new Map();
  writes = 0;
  alarm = null;
  async get(key) {
    return structuredClone(this.data.get(key));
  }
  async put(key, value) {
    if (typeof key === 'object') {
      for (const [rowKey, rowValue] of Object.entries(key)) {
        this.data.set(rowKey, structuredClone(rowValue));
        this.writes++;
      }
    } else {
      this.data.set(key, structuredClone(value));
      this.writes++;
    }
  }
  async delete(keys) {
    for (const key of [].concat(keys)) this.data.delete(key);
  }
  async deleteAll() {
    this.data.clear();
  }
  async deleteAlarm() {
    this.alarm = null;
  }
  async getAlarm() {
    return this.alarm;
  }
  async setAlarm(at) {
    this.alarm = at;
    this.writes++;
  }
  async list({ prefix = '', limit = Infinity, start = '' } = {}) {
    return new Map(
      [...this.data]
        .filter(([key]) => key.startsWith(prefix) && key >= start)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .slice(0, limit)
    );
  }
  async transaction(job) {
    await job({ put: (key, value) => this.put(key, value), delete: keys => this.delete(keys) });
  }
}
// The Durable Object `ctx`: storage, accepted hibernatable sockets with their tags, and the auto ping/pong timestamp
// (set when a FakeNet client pings).
export class FakeContext {
  sockets = [];
  storage = new FakeStorage();
  blockConcurrencyWhile(job) {
    return job();
  }
  setWebSocketAutoResponse() {}
  acceptWebSocket(ws, tags) {
    ws.tags = tags;
    ws.acceptedAt = Date.now();
    this.sockets.push(ws);
  }
  getWebSockets(tag) {
    return this.sockets.filter(ws => ws.readyState === 1 && (!tag || ws.tags.includes(tag)));
  }
  getWebSocketAutoResponseTimestamp(ws) {
    return ws.pongAt ? new Date(ws.pongAt) : null;
  }
  waitUntil() {}
}
// The network between test clients and hubs. Installs a global WebSocket whose connects call `upgrade`; each named
// client has its own link {latency (round trip, ms), jitter (ms), up (false = packets silently vanish), sockets}.
export class FakeNet {
  clients = new Map();
  requests = 0;
  hubMessages = 0;
  // upgrade(url, protocols, clientName) answers a connect: {status: 101, webSocket, hub} accepts it (hub = the object whose
  // webSocketMessage/webSocketClose get the server end), anything else fails the connect.
  constructor(upgrade) {
    this.upgrade = upgrade;
    const net = this;
    globalThis.WebSocket = class extends ClientSocket {
      constructor(url, protocols) {
        super(net, url, protocols);
      }
    };
  }
  client(name) {
    let link = this.clients.get(name);
    if (!link) this.clients.set(name, (link = { latency: 0, jitter: 0, up: true, sockets: new Set() }));
    return link;
  }
  // One-way delay of a packet: half the round trip plus random jitter.
  delay(link) {
    return link.latency / 2 + Math.random() * link.jitter;
  }
  // Packets vanish with no close event: the half-open case phones hit when they change network.
  cut(name) {
    this.client(name).up = false;
  }
  restore(name) {
    this.client(name).up = true;
  }
  // One socket dies with no close event while the network stays up, so the next connect works.
  silence(name) {
    for (const socket of this.client(name).sockets) socket.dead = true;
  }
  // The transport reports its failure, as when airplane mode is toggled.
  kill(name) {
    const link = this.client(name);
    link.up = false;
    for (const socket of [...link.sockets]) socket.fail();
  }
}
// Name of the client being built by asClient: sockets opened inside `job` belong to that client's link (otherwise the
// name comes from a 'name.<x>' or 'id.<x>' WebSocket protocol, else 'client').
let naming = null;
export const asClient = (name, job) => {
  const previous = naming;
  naming = name;
  try {
    return job();
  } finally {
    naming = previous;
  }
};
// A browser-like WebSocket on the client side of a FakeNet link (`c`, from FakeNet.client). readyState 0 connecting,
// 1 open, 2/3 closed. Every connect counts as one Worker request; `tail` keeps the time of the last scheduled packet so
// packets stay in order.
class ClientSocket {
  readyState = 0;
  onopen = null;
  onclose = null;
  onmessage = null;
  onerror = null;
  tail = 0;
  constructor(net, url, protocols) {
    this.net = net;
    this.name =
      naming ??
      []
        .concat(protocols)
        .find(protocol => /^(name|id)\./.test(protocol))
        ?.split('.')[1] ??
      'client';
    this.c = net.client(this.name);
    this.c.sockets.add(this);
    net.requests++;
    const wait = this.c.latency;
    setTimeout(async () => {
      if (!this.c.up) {
        this.fail();
        return;
      }
      const result = await net.upgrade(url, [].concat(protocols), this.name);
      if (result?.status !== 101) {
        this.fail();
        return;
      }
      this.server = result.webSocket.server;
      this.hub = result.hub;
      result.webSocket.fake = this;
      this.readyState = 1;
      this.onopen?.({});
      for (const text of this.early || []) this.onmessage?.({ data: text });
      this.early = null;
    }, wait);
  }
  // One-way packets keep their order on a socket, like TCP, however much jitter a packet gets.
  later(job) {
    const at = Math.max(this.tail, Date.now() + this.net.delay(this.c));
    this.tail = at;
    setTimeout(() => {
      if (this.c.up && !this.dead) job();
    }, at - Date.now());
  }
  // A frame from the hub; frames that arrive before onopen fired are kept in `early` and delivered right after it.
  fromServer(text) {
    this.later(() => {
      if (this.readyState !== 1) {
        (this.early ??= []).push(text);
        return;
      }
      this.onmessage?.({ data: text });
    });
  }
  closedByServer(code, reason) {
    this.later(() => this.finish(code, reason));
  }
  // "ping" is answered by the fake runtime (sets the server socket's pong time, like setWebSocketAutoResponse) without
  // reaching the hub; anything else counts as an inbound hub message.
  send(text) {
    if (this.readyState !== 1) throw Error('Socket is not open.');
    if (text === 'ping') {
      this.net.pings = (this.net.pings || 0) + 1;
      this.later(() => {
        this.server.pongAt = Date.now();
        this.later(() => this.onmessage?.({ data: 'pong' }));
      });
      return;
    }
    this.net.hubMessages++;
    this.later(() => {
      if (this.server.readyState === 1) this.hub.webSocketMessage(this.server, text);
    });
  }
  close() {
    if (this.readyState >= 2) return;
    this.readyState = 3;
    this.c.sockets.delete(this);
    if (this.server?.readyState === 1) {
      this.server.readyState = 3;
      if (this.c.up && !this.dead) this.hub.webSocketClose(this.server, 1000, '');
    }
  }
  // The transport broke: the hub sees close 1006 at once and so does the client (no delay, like a local network error).
  fail() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.c.sockets.delete(this);
    if (this.server?.readyState === 1) {
      this.server.readyState = 3;
      this.hub.webSocketClose(this.server, 1006, '');
    }
    this.onclose?.({ code: 1006 });
  }
  // The server closed the socket; only the client side still needs to hear it.
  finish(code, reason) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.c.sockets.delete(this);
    this.onclose?.({ code, reason });
  }
}
export { sleep };
