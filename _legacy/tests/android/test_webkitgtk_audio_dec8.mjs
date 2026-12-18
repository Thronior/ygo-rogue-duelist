// GitHub #2 and #5 (Linux app, WebKitGTK). Sound elements wait for canplaythrough before play() there (a reused element
// started with a harsh beep at readyState 0), music from the app's ygo:// scheme is fetched and played from a typed
// blob: URL (WebKitGTK cannot load <audio> from a custom scheme), only the most recent fetched songs stay in memory,
// and sound elements no longer go through createMediaElementSource (crash in WebKitGTK's Web Audio thread).
// Elsewhere play() is unchanged.
import assert from "node:assert/strict";

const tick = () => new Promise((r) => setTimeout(r, 0));
function media() {
  return class FakeMedia {
    constructor() {
      this._src = "";
      this.readyState = 0;
      this.paused = true;
      this.plays = 0;
      this.loads = 0;
      this.error = null;
      this.volume = 1;
      this.listeners = {};
    }
    get src() {
      return this._src;
    }
    set src(v) {
      this._src = new URL(v, location.href).href;
      this.readyState = 0;
    }
    load() {
      this.loads++;
      this.readyState = 0;
    }
    play() {
      this.plays++;
      this.paused = false;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
    addEventListener(n, f) {
      (this.listeners[n] ??= new Set()).add(f);
    }
    removeEventListener(n, f) {
      this.listeners[n]?.delete(f);
    }
    fire(n) {
      if (n === "canplaythrough") this.readyState = 4;
      for (const f of [...(this.listeners[n] || [])]) f();
    }
  };
}

// ---- Linux app ----
globalThis.location = { href: "ygo://game/index.html", protocol: "ygo:" };
globalThis.document = { hidden: false, addEventListener() {} };
const setUA = (userAgent) =>
  Object.defineProperty(globalThis, "navigator", {
    value: { userAgent },
    configurable: true,
    writable: true,
  });
setUA(
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
);
const Media = media();
globalThis.HTMLMediaElement = Media;
globalThis.HTMLVideoElement = class extends Media {};
const log = [];
globalThis.AudioContext = class {
  constructor() {
    this.state = "running";
    this.destination = {};
  }
  node(n) {
    return {
      connect() {
        log.push("connect " + n);
      },
      disconnect() {},
      gain: { value: 1 },
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 1 },
      attack: { value: 0 },
      release: { value: 0 },
    };
  }
  createDynamicsCompressor() {
    return this.node("master");
  }
  createGain() {
    return this.node("gain");
  }
  createMediaElementSource() {
    log.push("media element source");
    return this.node("source");
  }
  resume() {
    return Promise.resolve();
  }
  suspend() {
    return Promise.resolve();
  }
};
let fetches = [];
const types = [];
globalThis.fetch = async (url) => {
  fetches.push(String(url));
  return { ok: true, blob: async () => new Blob([new Uint8Array(64)]) };
};
const createURL = URL.createObjectURL;
URL.createObjectURL = (b) => {
  types.push(b.type);
  return createURL(b);
};

const { balancedVolume } = await import("./web/audio-balance.js");
const { originalAssetPath, fetchedMediaURL, mediaType } =
  await import("./web/startup-assets.js");

// A reused blob sound effect: play() right after load() waits for canplaythrough.
const sfx = new Media();
sfx.src = "blob:ygo://game/1";
sfx.load();
let started = sfx.play();
assert.equal(sfx.plays, 0, "not started at readyState 0");
sfx.fire("canplaythrough");
await started;
assert.equal(sfx.plays, 1, "started once it can play through");
// Already loaded: starts at once, no added latency.
sfx.play();
assert.equal(sfx.plays, 2, "a loaded element starts at once");

// pause() before it loads cancels the start; a second play() while waiting shares the first.
sfx.src = "blob:ygo://game/2";
sfx.load();
sfx.play();
sfx.pause();
sfx.fire("canplaythrough");
await tick();
assert.equal(sfx.plays, 2, "paused before loading: never starts");
sfx.src = "blob:ygo://game/3";
sfx.load();
const a = sfx.play(),
  b = sfx.play();
assert.equal(a, b, "one wait per element and source");
sfx.fire("canplaythrough");
await a;
assert.equal(sfx.plays, 3, "started once");

// Videos are untouched.
const video = new HTMLVideoElement();
video.src = "blob:ygo://game/v";
video.play();
assert.equal(video.plays, 1);

// Music from ygo:// is fetched once and played from a typed blob: URL.
const music = new Media();
music.src = "assets/music/ygo-tf3-03.m4a";
music.load();
balancedVolume(music, 0.5);
assert.ok(
  !log.includes("media element source"),
  "no createMediaElementSource on WebKitGTK",
);
assert.equal(music.volume, 0.5, "element volume carries the slider");
started = music.play();
await tick();
await tick();
assert.deepEqual(fetches, ["ygo://game/assets/music/ygo-tf3-03.m4a"]);
assert.match(music.src, /^blob:/, "plays from a blob: URL");
assert.equal(types.at(-1), "audio/mp4", "typed from the extension");
assert.equal(
  originalAssetPath(music.src),
  "assets/music/ygo-tf3-03.m4a",
  "gains and checks still see the file",
);
assert.equal(music.plays, 0);
music.fire("canplaythrough");
await started;
assert.equal(music.plays, 1);
const again = new Media();
again.src = "assets/music/ygo-tf3-03.m4a";
const p = again.play();
await tick();
await tick();
assert.equal(fetches.length, 1, "a fetched song is reused");
again.fire("canplaythrough");
await p;
assert.equal(again.plays, 1);

// Without canplaythrough (e.g. preload metadata) it still starts, a moment later.
const slow = new Media();
slow.src = "blob:ygo://game/slow";
slow.load();
const late = slow.play();
await new Promise((r) => setTimeout(r, 1600));
await late;
assert.equal(slow.plays, 1, "starts after the wait limit");

assert.equal(mediaType("assets/sfx/a.wav"), "audio/wav");
assert.equal(mediaType("x.png"), "");

// Only ~48 MB of fetched songs stay; a song an element still plays is kept.
const big = (size) => async () => ({
  ok: true,
  blob: async () => ({ size, type: "audio/mp4" }),
});
let n = 0;
const make = () => "blob:test/" + ++n;
const revoked = [];
const revoke = URL.revokeObjectURL;
URL.revokeObjectURL = (u) => revoked.push(u);
globalThis.fetch = big(30e6);
const u1 = await fetchedMediaURL(
  "ygo://game/assets/music/a.m4a",
  "assets/music/a.m4a",
  () => false,
  make,
);
const u2 = await fetchedMediaURL(
  "ygo://game/assets/music/b.m4a",
  "assets/music/b.m4a",
  (u) => u === u1,
  make,
);
assert.ok(!revoked.includes(u1), "a song in use is not revoked");
await fetchedMediaURL(
  "ygo://game/assets/music/c.m4a",
  "assets/music/c.m4a",
  () => false,
  make,
);
assert.deepEqual(
  revoked.slice(-2),
  [u1, u2],
  "older songs are released, oldest first, down to the limit",
);
assert.equal(
  originalAssetPath(revoked[0]),
  revoked[0],
  "released URLs are forgotten",
);
URL.revokeObjectURL = revoke;

// ---- Any other platform: play() is direct and elements use Web Audio ----
globalThis.location = {
  href: "https://appassets.androidplatform.net/index.html",
  protocol: "https:",
};
setUA(
  "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
);
const Other = media();
globalThis.HTMLMediaElement = Other;
globalThis.HTMLVideoElement = class extends Other {};
const other = await import("./web/audio-balance.js?android");
const el = new Other();
el.src = "assets/sfx/flip.wav";
el.load();
el.play();
assert.equal(el.plays, 1, "Android: play() at once, as before");
log.length = 0;
other.balancedVolume(el, 1);
assert.ok(
  log.includes("media element source"),
  "Android: elements still use Web Audio",
);
console.log(
  "PASS WebKitGTK audio: sound waits for canplaythrough, ygo:// music plays from typed blobs, no element bridge; other platforms unchanged",
);
