// Modded cloud saves (user, 2026-12-12: "make cloud saves work when modded too (but only if modded with the ingame
// modloader) mark them somehow though and make sure they don't break the non modded save file").
// device-backup.js: with mods from the Mods window, the save goes to its own cloud copy of the same code (a "slot" in the
// key stretching: its own id, password and key), marked with the mods. The normal cloud save is never written, read or
// restored by modded play, and vice versa. A Mod Maker test still uploads nothing.
//   runtime/ai/node.exe android/test_modded_cloud_save_dec12.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
function store() {
  const map = new Map();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    removeItem: (k) => map.delete(k),
    setItem: (k, v) => map.set(k, String(v)),
  };
}
globalThis.localStorage = store();
globalThis.location = { hostname: "127.0.0.1" };
globalThis.window = { addEventListener() {} };
globalThis.document = { hidden: false, addEventListener() {} };
const B = await import("./web/device-backup.js");
let checks = 0;
const ok = (v, m) => {
    assert.ok(v, m);
    checks++;
  },
  eq = (a, b, m) => {
    assert.deepEqual(a, b, m);
    checks++;
  };

// Keys: the normal save keeps the keys it always had; each slot has others.
const code = "ABCDE-FGHJK",
  normalKeys = await B.cloudKeys(code),
  again = await B.cloudKeys(code, "");
eq(normalKeys.id, again.id, "no slot = the normal keys");
const modKeys = await B.cloudKeys(code, "mods:normal"),
  ownKeys = await B.cloudKeys(code, "mods:a+b");
ok(
  modKeys.id !== normalKeys.id && modKeys.auth !== normalKeys.auth,
  "a modded slot has its own id and password",
);
ok(
  ownKeys.id !== modKeys.id,
  "each set of mods on their own save has its own slot",
);
const sealed = await B.sealSave(code, { x: 1 }, "mods:normal");
await assert.rejects(
  B.openSave(code, sealed),
  "the normal key cannot open a modded save",
);
checks++;
eq(await B.openSave(code, sealed, "mods:normal"), { x: 1 });

// A fake backup Worker, as backup.mjs: one row per id, guarded by the password.
const server = new Map();
let clock = 1_800_000_000_000;
const hash = async (t) =>
  Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)),
  ).toString("hex");
async function worker(url, options) {
  if (url === "multiplayer-config.json")
    return Response.json({ signalingUrl: "https://approved.example" });
  const op = url.split("/").at(-1),
    body = JSON.parse(options.body),
    row = server.get(body.id),
    owned = row && row.authHash === (await hash(body.auth));
  if (row && !owned) return Response.json({ error: "auth" }, { status: 403 });
  if (op === "save") {
    server.set(body.id, {
      authHash: await hash(body.auth),
      blob: body.blob,
      at: clock,
    });
    return Response.json({ updatedAt: clock });
  }
  if (!row) return Response.json({ error: "none" }, { status: 404 });
  if (op === "load") return Response.json({ savedAt: row.at, blob: row.blob });
  if (op === "delete") {
    server.delete(body.id);
    return Response.json({ ok: true });
  }
}
const profile = (wins) =>
  JSON.stringify({
    schema: 1,
    sha256: "x",
    payload: { unlocked: [0, 1, 2], wins, runs: wins },
  });
const save = (wins) => JSON.stringify({ "profile.json": profile(wins) });
const make = (storage, slot) => {
  const c = B.createBackupClient({
    storage,
    enabled: true,
    online: () => true,
    visible: () => true,
    platform: () => "Web",
    version: "test",
    now: () => clock,
    setTimer: () => 0,
    clearTimer() {},
    request: worker,
  });
  if (slot !== undefined) c.setSlot(() => slot);
  return c;
};
const MODS = {
  key: "mods:normal",
  own: false,
  mods: [
    { name: "Duelist Pack", version: "1.2" },
    { name: "New Relics", version: "0.3" },
  ],
};
const OWN = {
  key: "mods:pack1",
  own: true,
  mods: [{ name: "Big Campaign", version: "2.0" }],
};
const s = store();
s.setItem("ygo-global-stats-v1", JSON.stringify({ counts: { duels: 5 } }));

// 1. Vanilla play backs up the normal save, with the device's extras.
let c = make(s);
const mine = c.setEnabled(true);
c.queue(save(10));
await c.uploadNow();
const vanillaId = (await B.cloudKeys(mine)).id;
ok(server.has(vanillaId), "vanilla upload went to the normal cloud save");
const vanillaBlob = server.get(vanillaId).blob;
const vanilla = await B.openSave(mine, vanillaBlob);
ok(!vanilla.modded, "the normal save is not marked");
ok("ygo-global-stats-v1" in vanilla.extras, "normal save keeps the extras");

// 2. Modded play (mods on the normal save) uploads to the modded copy, marked, and never touches the normal one.
clock += 60_000;
c = make(s, MODS);
eq(
  c.status().modded,
  ["Duelist Pack", "New Relics"],
  "settings know mods are on",
);
eq(
  c.status().updatedAt,
  undefined,
  "the modded copy has its own last-backup time",
);
c.queue(save(25));
await c.uploadNow();
const modId = (await B.cloudKeys(mine, "mods:normal")).id;
ok(server.has(modId), "modded upload went to the modded copy");
eq(
  server.get(vanillaId).blob,
  vanillaBlob,
  "the normal cloud save is byte for byte the same",
);
const modded = await B.openSave(mine, server.get(modId).blob, "mods:normal");
eq(
  modded.modded,
  {
    save: "normal",
    mods: [
      { name: "Duelist Pack", version: "1.2" },
      { name: "New Relics", version: "0.3" },
    ],
  },
  "the modded copy is marked with its mods",
);
eq(modded.extras, {}, "a modded copy carries no device-wide extras");
eq(B.saveSummary(modded).modded, ["Duelist Pack", "New Relics"]);
eq(B.saveSummary(vanilla).modded, null);
eq(
  B.syncSummary(modded).modded,
  ["Duelist Pack", "New Relics"],
  '"saves are different" window shows the mark',
);

// 3. Restore from code while modded finds the modded copy; without mods, the normal one. Neither sees the other.
let found = await c.fetchSave(mine);
eq(found.summary.wins, 25);
eq(found.summary.modded, ["Duelist Pack", "New Relics"]);
ok(
  found.recovery.keepExtras,
  "restoring a modded copy keeps this device's extras",
);
const plain = make(store());
found = await plain.fetchSave(mine);
eq(found.summary.wins, 10, "vanilla restore gets the normal save");
eq(found.summary.modded, null);
ok(!found.recovery.keepExtras);
const otherMods = make(store(), OWN);
await assert.rejects(
  otherMods.fetchSave(mine),
  /No modded cloud save matches this code with these mods/,
);
checks++;

// 4. Back to vanilla on the same device: the normal save's sync records were not moved by modded play.
clock += 60_000;
c = make(s);
let sync = await c.syncCheck(async () => save(10));
eq(sync.action, "same", "vanilla still matches the normal cloud save");
// And the modded copy's sync is its own: same save = nothing to do.
c = make(s, MODS);
sync = await c.syncCheck(async () => save(25));
eq(sync.action, "same", "modded copy matches the modded save");
// A modded copy changed elsewhere asks with the mark, and choosing it restores into the played save (mobile.js storePlayedSave).
clock += 60_000;
server.get(modId).blob = await B.sealSave(
  mine,
  { ...modded, files: { "profile.json": profile(40) } },
  "mods:normal",
);
server.get(modId).at = clock;
c = make(s, MODS);
c.queue(save(30));
sync = await c.syncCheck(async () => save(30));
eq(sync.action, "ask");
eq(sync.cloud.modded, ["Duelist Pack", "New Relics"]);
eq(sync.slot, "mods:normal");
let restored = null;
await c.resolveSync("cloud", async (f) => {
  restored = f;
});
ok(
  restored && restored.recovery.backup.modded,
  "resolve hands the modded recovery to the played save",
);
ok(
  JSON.parse(s.getItem("ygo-cloud-save-replaced-v1")).slot === "mods:normal",
  "the replaced copy remembers its slot",
);
eq(
  make(s).replaced(),
  null,
  "vanilla play does not offer a modded replaced copy",
);
ok(make(s, MODS).replaced(), "modded play does");
eq(
  server.get(vanillaId).blob,
  vanillaBlob,
  "the normal cloud save is still untouched",
);

// 5. Deleting the cloud save while modded removes both copies.
c = make(s, MODS);
await c.deleteCloud();
ok(
  !server.has(vanillaId) && !server.has(modId),
  "delete removes the normal and the modded copy",
);

// mod-loader.js: backups allowed for the in-game loader, not for a Mod Maker test; the slot is null without mods.
const loader = readFileSync(
  new URL("./web/mod-loader.js", import.meta.url),
  "utf8",
);
ok(
  loader.includes(
    "export const uploadAllowed=kind=>!state.test&&(!state.active||kind==='stats'||kind==='backup');",
  ),
);
ok(
  /export const cloudSlot=\(\)=>state\.test\|\|!state\.active\?null:/.test(
    loader,
  ),
  "no slot without mods or in a Mod Maker test",
);
// mobile.js: the slot is set, and cloud restores and sync use the save that is being played.
const mobile = readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
ok(mobile.includes("deviceBackup.setSlot(cloudSlot)"));
ok(
  mobile.includes(
    "restoreRecovery(found.recovery,{loadSave:loadPlayedSave,storeSave:storePlayedSave})",
  ),
);
ok(mobile.includes("deviceBackup.syncCheck(loadPlayedSave)"));
// Only the save-file importer (Settings, a file the player picks) still writes the device save directly.
{
  const at = mobile.indexOf("loadSave:loadDeviceSave"),
    file = mobile.indexOf("async function importSaveFile");
  ok(
    mobile.split("loadSave:loadDeviceSave").length === 2 &&
      file > 0 &&
      at > file &&
      at < file + 2000,
    "no cloud restore writes the device save directly",
  );
}
console.log(
  `PASS modded cloud saves: ${checks} checks (own slot per mod set, marked, normal cloud save untouched, restore into the played save)`,
);
