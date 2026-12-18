// Tag save slots (user, 2026-11-29): a new run carries the host's slot to tag-create; a resumed room loads the slot with
// tag-resume when the first player joins (they become seat 2), and a later reload of that room restores, never re-resumes.
import assert from "node:assert/strict";
globalThis.document ??= { hidden: false, addEventListener() {} };
globalThis.location ??= { href: "http://localhost/" };
globalThis.window ??= { addEventListener() {} };
globalThis.Audio ??= class {
  constructor(src) {
    this.src = src;
    this.preload = "";
    this.paused = true;
    this.ended = false;
  }
  addEventListener() {}
  play() {
    return Promise.resolve();
  }
  pause() {}
  load() {}
};
const { TagSession } = await import("./web/tag-session.js");
const values = new Map();
globalThis.localStorage = {
  getItem: (k) => values.get(k) || null,
  setItem: (k, v) => values.set(k, String(v)),
  removeItem: (k) => values.delete(k),
};
const content = { cards: [], tokenCards: [] };
const calls = [];
let restorable = null;
const backend = async (action, value) => {
  calls.push([action, value]);
  if (action === "tag-restore") return restorable;
  if (["tag-create", "tag-resume", "tag-pause"].includes(action)) return;
  if (action === "tag-view")
    return { phase: value === 0 ? "shop" : "shop", seat: value, revision: 1 };
  throw Error(action);
};
const options = {
  endpoint: "http://localhost:8765",
  character: 0,
  profile: { who: "host" },
  content,
  backend,
};
const hello = async (session) => ({
  kind: "hello",
  version: 5,
  contentHash: await session.contentHash,
  character: 3,
  profile: { who: "joiner" },
  duel: { key: null, applied: 0 },
});
const ready = (s) => {
  s.code = "NEWCD";
  s.seat = 0;
  s.peer.peerSid = "x";
  s.peer.send = () => {};
  s.peer.request = async () => {};
  return s;
};

const fresh = ready(new TagSession({ ...options, slot: 2 }));
fresh.peer.resumed = false;
fresh.peer.started = false;
await fresh.receive(await hello(fresh));
const create = calls.find((c) => c[0] === "tag-create");
assert.equal(create[1].slot, 2, "a new run tells the backend its slot");
assert(!calls.some((c) => c[0] === "tag-resume"));

calls.length = 0;
const resume = ready(new TagSession({ ...options, resumeSlot: 3 }));
resume.peer.resumed = false;
resume.peer.started = false;
await resume.receive(await hello(resume));
const loaded = calls.find((c) => c[0] === "tag-resume");
assert(loaded, "joining a resumed room loads the slot");
assert.equal(loaded[1].slot, 3);
assert.equal(loaded[1].code, "NEWCD");
assert.deepEqual(
  loaded[1].profiles,
  [{ who: "host" }, { who: "joiner" }],
  "the joiner plays seat 2 with their own profile",
);
assert(
  !calls.some((c) => c[0] === "tag-create"),
  "a resumed room never creates a fresh run",
);
assert(resume.active);

calls.length = 0;
restorable = { phase: "shop" };
const reload = ready(new TagSession({ ...options, resumeSlot: 3 }));
reload.peer.resumed = true;
reload.peer.started = true;
await reload.receive(await hello(reload));
assert(calls.some((c) => c[0] === "tag-restore"));
assert(
  !calls.some((c) => c[0] === "tag-resume" || c[0] === "tag-create"),
  "a host reload restores the room it already resumed",
);
console.log(
  "PASS Tag save slots: new run carries its slot, resumed room loads it for the joiner as seat 2, reload restores",
);
