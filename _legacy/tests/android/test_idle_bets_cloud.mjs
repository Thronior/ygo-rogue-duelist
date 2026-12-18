// Shadow Betting cloud save and sound settings (user, 2026-11-29): an upload once a minute of play, nothing sent when
// nothing changed, the standalone opt-in question asked once, restore by code, and volume/mute reaching every sound.
// Inside the main game the minigame's save rides along in the game's cloud save (device-backup.js EXTRAS).
import assert from "node:assert/strict";
const rows = new Map();
globalThis.localStorage = {
  getItem: (k) => rows.get(k) ?? null,
  setItem: (k, v) => rows.set(k, String(v)),
  removeItem: (k) => rows.delete(k),
};
globalThis.location = { hostname: "127.0.0.1", href: "http://127.0.0.1/" };
globalThis.window = { addEventListener() {} };
globalThis.addEventListener = () => {};
globalThis.document = {
  hidden: false,
  addEventListener() {},
  documentElement: { classList: { contains: () => false } },
  createElement: () => ({}),
};
if (!globalThis.navigator) globalThis.navigator = {};
const M = await import("./web/idle-bets-model.js");
const { createSbCloud, cloudPromptDue, hasProgress, CLOUD_KEYS } =
  await import("./web/idle-bets-cloud.js");
const { DuelBets } = await import("./web/idle-bets.js");
const DB = await import("./web/device-backup.js");

// ---- the /backup Worker, keeping only what the real one keeps: id, a hash of the write password, the blob ----
const server = new Map(),
  seen = [];
const hash = async (t) =>
  Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)),
  ).toString("hex");
async function worker(url, options) {
  if (url === "multiplayer-config.json")
    return Response.json({ signalingUrl: "https://approved.example/" });
  assert.ok(
    url.startsWith("https://approved.example/backup/"),
    "uploads go to the game's own /backup Worker",
  );
  const op = url.split("/").at(-1),
    body = JSON.parse(options.body);
  seen.push(op);
  const row = server.get(body.id),
    owned = row && row.authHash === (await hash(body.auth));
  if (op === "save") {
    if (row && !owned) return Response.json({}, { status: 409 });
    server.set(body.id, { authHash: await hash(body.auth), blob: body.blob });
    return Response.json({ updatedAt: 1 });
  }
  if (op === "load") {
    if (!owned) return Response.json({}, { status: 404 });
    return Response.json({ blob: row.blob, savedAt: 1 });
  }
  return Response.json({}, { status: 400 });
}
const store = () => {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    m,
  };
};

// ---- standalone cloud save: off until turned on; then one upload per call, none when unchanged ----
const a = store(),
  cloudA = createSbCloud({ storage: a, request: worker, online: () => true });
const state = M.newState();
a.setItem(M.SAVE_KEY, JSON.stringify(state));
assert.equal(
  await cloudA.upload(),
  "skip",
  "nothing is uploaded before the player turns it on",
);
assert.equal(seen.length, 0);
const code = cloudA.setEnabled(true);
assert.match(code, /^[0-9A-Z]{5}-[0-9A-Z]{5}$/, "turning it on makes a code");
assert.equal(await cloudA.upload(), "sent");
assert.equal(seen.filter((x) => x === "save").length, 1);
assert.equal(
  await cloudA.upload(),
  "unchanged",
  "no upload when the save has not changed",
);
assert.equal(seen.filter((x) => x === "save").length, 1);
state.coins = 1234;
state.earned = 5000;
a.setItem(M.SAVE_KEY, JSON.stringify(state));
assert.equal(await cloudA.upload(), "sent", "a changed save is uploaded");
assert.equal(seen.filter((x) => x === "save").length, 2);
assert.ok(
  !JSON.stringify([...server.values()]).includes("1234"),
  "the server holds ciphertext only",
);
assert.equal(cloudA.status().code, code);
assert.ok(cloudA.status().updatedAt > 0);
cloudA.setEnabled(false);
assert.equal(await cloudA.upload(), "skip", "turned off: nothing is sent");
assert.equal(
  cloudA.setEnabled(true),
  code,
  "turning it on again keeps the code",
);

// ---- once a minute of play: DuelBets.step saves, calls onMinute and uploads, once per 60 s of runtime ----
{
  let saves = 0,
    minutes = 0,
    uploads = 0;
  const g = {
    cheerStep() {},
    state: { pendingRun: true, tips: { cheer: true } },
    boards: [],
    save() {
      saves++;
    },
    onMinute() {
      minutes++;
    },
    cloud: {
      upload: async () => {
        uploads++;
      },
      promptDue: () => false,
    },
    root: { querySelector: () => null },
  };
  for (let i = 0; i < 239; i++) DuelBets.prototype.step.call(g, 250);
  assert.equal(minutes, 0, "not before a minute");
  assert.equal(uploads, 0);
  DuelBets.prototype.step.call(g, 250);
  assert.equal(minutes, 1, "after 60 s: the main game's cloud save");
  assert.equal(uploads, 1, "after 60 s: the standalone cloud save");
  assert.equal(saves, 1, "saved first");
  for (let i = 0; i < 239; i++) DuelBets.prototype.step.call(g, 250);
  assert.equal(uploads, 1, "not again before the next minute");
  DuelBets.prototype.step.call(g, 250);
  assert.equal(uploads, 2);
  DuelBets.prototype.step.call(g, 0);
  assert.equal(uploads, 2, "paused (no time passing): no uploads");
}

// ---- the opt-in question: once, after some progress, never once answered ----
{
  const s = store(),
    c = createSbCloud({ storage: s, request: worker, online: () => true }),
    fresh = M.newState();
  assert.equal(hasProgress(fresh), false);
  assert.equal(c.promptDue(fresh), false, "not asked before any progress");
  fresh.stats.bets = 20;
  assert.equal(c.promptDue(fresh), true, "asked after some progress");
  let shown = 0;
  const g = {
    cloud: c,
    state: fresh,
    modal() {
      shown++;
      return {};
    },
  };
  DuelBets.prototype.cloudPrompt.call(g);
  assert.equal(shown, 1);
  assert.equal(
    c.promptDue(fresh),
    false,
    "shown once: closing it counts as an answer",
  );
  assert.equal(c.isEnabled(), false, '"Not now" leaves it off');
  const s2 = store(),
    c2 = createSbCloud({ storage: s2, request: worker });
  c2.setEnabled(true);
  assert.equal(cloudPromptDue(fresh, c2), false, "never asked once it is on");
  // The prompt waits in the step loop for the guide, Destiny Duels and other tips.
  let asked = 0;
  const g2 = {
    cheerStep() {},
    state: {
      ...fresh,
      pendingRun: true,
      tips: { cheer: true },
      guide: M.GUIDE_DONE,
    },
    boards: [],
    save() {},
    cloud: c2,
    root: { querySelector: () => null },
    cloudPrompt() {
      asked++;
    },
  };
  c2.setEnabled(false);
  s2.removeItem(CLOUD_KEYS.asked);
  for (let i = 0; i < 20; i++) DuelBets.prototype.step.call(g2, 250);
  assert.equal(asked, 1, "asked from the step loop after 5 s");
  g2.destiny = {};
  g2.cloudTick = 0;
  for (let i = 0; i < 20; i++) DuelBets.prototype.step.call(g2, 250);
  assert.equal(asked, 1, "not during a Destiny Duel");
}

// ---- restore on another device: fetch first (nothing changes), then replace and keep saving to that code ----
{
  const b = store(),
    cloudB = createSbCloud({ storage: b, request: worker, online: () => true });
  b.setItem(M.SAVE_KEY, JSON.stringify(M.newState()));
  await assert.rejects(cloudB.fetchSave("nope"), /10-character/);
  await assert.rejects(
    cloudB.fetchSave("AAAAA-AAAAA"),
    /No cloud save matches/,
  );
  const found = await cloudB.fetchSave(code.toLowerCase().replace("-", " "));
  assert.equal(found.code, code);
  assert.equal(found.earned, 5000);
  assert.equal(
    JSON.parse(b.getItem(M.SAVE_KEY)).coins,
    5,
    "fetching changes nothing on this device",
  );
  cloudB.restore(found);
  assert.equal(JSON.parse(b.getItem(M.SAVE_KEY)).coins, 1234, "restored");
  assert.equal(cloudB.code(), code);
  assert.equal(cloudB.isEnabled(), true);
  assert.equal(cloudB.promptDue(JSON.parse(found.save)), false);
  // A main-game cloud save code is refused (different format), and so is a garbled blob.
  const other = DB.newCloudCode(),
    { id, auth } = await DB.cloudKeys(other);
  await worker("https://approved.example/backup/save", {
    body: JSON.stringify({
      id,
      auth,
      blob: await DB.sealSave(other, { schema: 1, files: {} }),
    }),
  });
  await assert.rejects(cloudB.fetchSave(other), /another game/);
  // The restore click: the second tap on the same code stops saving, writes the save and reloads.
  let reloaded = 0;
  globalThis.location.reload = () => {
    reloaded++;
  };
  const msg = { textContent: "" },
    input = { value: code },
    btn = { disabled: false };
  const g = { cloud: cloudB, saveTimer: 0, save: DuelBets.prototype.save };
  const d = { querySelector: (q) => (q === ".db-cloud-msg" ? msg : input) };
  const click = () =>
    DuelBets.prototype.cloudClick.call(
      g,
      { target: { closest: (q) => (q === "[data-cloud-load]" ? btn : null) } },
      d,
    );
  b.setItem(M.SAVE_KEY, '{"coins":1}');
  click();
  await new Promise((r) => setTimeout(r, 50));
  assert.match(msg.textContent, /Tap Restore again/);
  assert.equal(reloaded, 0);
  click();
  assert.equal(reloaded, 1);
  assert.equal(g.noSave, true);
  assert.equal(JSON.parse(b.getItem(M.SAVE_KEY)).coins, 1234);
  g.state = {};
  DuelBets.prototype.save.call(g);
  assert.equal(
    JSON.parse(b.getItem(M.SAVE_KEY)).coins,
    1234,
    "the old state is never written back over the restored save",
  );
}

// ---- sound: volumes and mute reach every sound effect and the applause loop ----
{
  const vol = { sound: 70, music: 40, mute: false },
    audio = {
      get: (k) => vol[k],
      set(k, v) {
        vol[k] = v;
      },
    };
  assert.equal(
    M.effectLevel(audio, () => 0.7),
    0.7,
  );
  vol.mute = true;
  assert.equal(
    M.effectLevel(audio, () => 0.7),
    0,
    "muted: no sound effects",
  );
  vol.mute = false;
  assert.equal(
    M.effectLevel(null, () => 0.5),
    0.5,
  );
  assert.equal(
    M.effectLevel(null, () => 0),
    0,
  );
  assert.equal(
    M.effectLevel(audio, () => 2),
    1,
  );
  let paused = 0,
    played = 0;
  const el = {
    src: "x",
    paused: false,
    volume: 1,
    pause() {
      paused++;
      this.paused = true;
    },
  };
  const g = {
    applauseEl: el,
    state: { cheerLeft: 5 },
    volume: () => M.effectLevel(audio, () => vol.sound / 100),
    applause() {
      played++;
    },
  };
  vol.mute = true;
  DuelBets.prototype.soundChanged.call(g);
  assert.equal(paused, 1, "muting stops the applause at once");
  vol.mute = false;
  DuelBets.prototype.soundChanged.call(g);
  assert.equal(played, 1, "unmuting during a cheer brings it back");
  vol.sound = 0;
  DuelBets.prototype.soundChanged.call(g);
  assert.equal(paused, 2, "sound effects at 0 stop it too");
}

// ---- main game: the minigame save rides along in the game's cloud save (device-backup.js in the main checkout) ----
{
  const src = await import("node:fs").then((fs) =>
    fs.readFileSync(new URL("./web/device-backup.js", import.meta.url), "utf8"),
  );
  if (src.includes("DUEL_BETS_SAVE='ygo-duel-bets-v1'")) {
    const value = (x) => ({
      format: "ygo-device-recovery-v1",
      backup: { schema: 1, files: { "profile.json": "{}" }, extras: x },
    });
    assert.ok(
      DB.validateRecovery(value({ [M.SAVE_KEY]: '{"coins":9}' })),
      "a backup may carry the minigame save",
    );
    const s = store();
    s.setItem(M.SAVE_KEY, '{"coins":42}');
    let saved = null;
    await DB.restoreRecovery(value({}), {
      loadSave: () => null,
      storeSave: (t) => {
        saved = t;
      },
      storage: s,
    });
    assert.equal(
      s.getItem(M.SAVE_KEY),
      '{"coins":42}',
      "an older backup without it leaves the minigame progress alone",
    );
    await DB.restoreRecovery(value({ [M.SAVE_KEY]: '{"coins":9}' }), {
      loadSave: () => null,
      storeSave: (t) => {
        saved = t;
      },
      storage: s,
    });
    assert.equal(
      s.getItem(M.SAVE_KEY),
      '{"coins":9}',
      "a backup with it restores it",
    );
    console.log("main-game cloud save checks ran");
  } else
    console.log(
      "device-backup.js without the minigame save (branch copy): skipped the main-game checks",
    );
}
console.log("Shadow Betting cloud save tests passed");
