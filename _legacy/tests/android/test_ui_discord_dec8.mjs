// Discord 2026-12-08 UI fixes. Usage: runtime/ai/node.exe android/test_ui_discord_dec8.mjs
// - The D: the LV group in pack summaries is "LV Monsters", not "Horus LV", in every language.
// - Thronior: the New run dialog stays inside the window on a phone.
// - Chinopa: route rows on a phone grow to their curse icons instead of overlapping the next row.
// - Eriko: Ultimate Offering's picture prints the pre-errata text the game plays.
// - thewildlink: the run card's Run time is active playtime, not the wall clock between start and end.
// - Stylish Alastor: every changed save goes to the cloud (30-second gap), and closing the game uploads first.
import { has, squash } from "../tools/source-text.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)),
  web = path.join(here, "web"),
  root = path.join(here, "..");
const url = (f) => pathToFileURL(path.join(web, f)).href,
  read = (f) => fs.readFileSync(path.join(web, f), "utf8");
const rows = new Map();
globalThis.localStorage = {
  getItem: (k) => rows.get(k) ?? null,
  setItem: (k, v) => rows.set(k, String(v)),
  removeItem: (k) => rows.delete(k),
};
globalThis.location = { hostname: "127.0.0.1" };
globalThis.window = { addEventListener() {} };
globalThis.document = { hidden: false, addEventListener() {} };

// 1. "LV Monsters" (The D).
const content = JSON.parse(read("content.json"));
const { PACK_SERIES, packSummaryParts, packTermMatcher } = await import(
  url("pack-summary.js")
);
assert.ok(
  !PACK_SERIES.some(([name]) => name === "Horus LV"),
  'no "Horus LV" archetype name',
);
const rds = content.packs.find((p) => p.name === "Rise of Destiny");
assert.ok(
  packSummaryParts(content, rds.id).series.includes("LV Monsters"),
  "Rise of Destiny lists LV Monsters",
);
const byId = new Map(content.cards.map((c) => [c.id, c])),
  lv = packTermMatcher(content, "series", "LV Monsters");
const shown = [...new Set([...rds.common, ...rds.rare])]
  .map((id) => byId.get(id))
  .filter(lv)
  .map((c) => c.name);
for (const name of ["Mystic Swordsman LV6", "Silent Swordsman LV3"])
  assert.ok(shown.includes(name), `the LV Monsters filter shows ${name}`);
for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
  const ui = JSON.parse(read(`i18n/${lang}.json`)).ui;
  assert.ok(
    ui["LV Monsters"] && ui["LV Monsters"] !== "LV Monsters",
    "LV Monsters translated: " + lang,
  );
  assert.ok(
    !Object.keys(ui).some(
      (k) => k.includes("Archetypes:") && k.includes("Horus LV"),
    ),
    "no pack summary still says Horus LV: " + lang,
  );
  assert.ok(
    Object.keys(ui).some(
      (k) => k.includes("Archetypes:") && k.includes("LV Monsters"),
    ),
    "pack summaries say LV Monsters: " + lang,
  );
}

// 2 and 3. Layout rules (checked in the preview at 375x812, 412x915 and 1280x800).
const css = read("mobile.css");
assert.match(
  css,
  /\.difficulty-choice\{display:grid;gap:14px;width:min\(520px,86vw\);max-width:100%;min-width:0\}/,
  "the New run choice never outgrows its dialog",
);
const portrait = css.slice(
  css.indexOf("@media(orientation:portrait) and (max-width:639px){"),
);
assert.match(
  portrait.slice(0, 2000),
  /\.page:not\(\.boss\) \.routes:not\(\.tag-routes\)\{grid-template-rows:none;overflow-y:auto;overscroll-behavior:contain\}/,
  "phone route rows grow to their content and scroll",
);

// 4. Ultimate Offering keeps its pre-errata text (data/pre-errata.json) and its picture was redrawn from it.
const preErrata = JSON.parse(
  fs.readFileSync(path.join(root, "data/pre-errata.json"), "utf8"),
).cards;
assert.match(preErrata["80604091"].desc, /^You can pay 500 LP/);
// Since the Dec 8 repaint the tool redraws every card in data/pre-errata.json (Ultimate Offering among them).
assert.ok(
  fs
    .readFileSync(path.join(root, "tools/make_pre_errata_card_art.py"), "utf8")
    .includes("data/pre-errata.json"),
  "the card art tool redraws Ultimate Offering",
);

// 5. Run time (thewildlink).
const { runTime, LEGACY_RUN_TIME_MAX } = await import(url("run-card.js"));
const start = 1_760_000_000;
assert.equal(
  runTime({
    started_at: start,
    finished_at: start + 119 * 3600,
    active_seconds: 52 * 60,
  }),
  "52 min",
  "active playtime, not 119 hours",
);
assert.equal(
  runTime({
    started_at: start,
    finished_at: start + 119 * 3600,
    active_seconds: 2 * 3600 + 300,
  }),
  "2 h 5 min",
);
assert.equal(
  runTime({ started_at: start, finished_at: start + 119 * 3600 }),
  "",
  "an old multi-session run shows no run time",
);
assert.equal(
  runTime({ started_at: start, finished_at: start + LEGACY_RUN_TIME_MAX + 1 }),
  "",
);
assert.equal(
  runTime({ started_at: start, finished_at: start + 40 * 60 }),
  "40 min",
  "an old one-sitting run keeps its time",
);
const play = await import(url("run-playtime.js"));
assert.equal(
  play.tickSeconds({
    now: 100000,
    previous: 85000,
    input: 90000,
    hidden: false,
  }),
  15,
  "a used, visible tick counts",
);
assert.equal(
  play.tickSeconds({
    now: 100000,
    previous: 85000,
    input: 100000 - 120000,
    hidden: false,
  }),
  0,
  "2 minutes without input: idle",
);
assert.equal(
  play.tickSeconds({
    now: 100000,
    previous: 85000,
    input: 99000,
    hidden: true,
  }),
  0,
  "a hidden page does not count",
);
assert.equal(
  play.tickSeconds({
    now: 10_000_000,
    previous: 0,
    input: 10_000_000,
    hidden: false,
  }),
  30,
  "a long gap (sleeping phone) adds at most two ticks",
);
const id = play.runPlayId({ started_at: start, _save_slot: 2 });
play.addRunSeconds(id, 15);
play.addRunSeconds(id, 15);
assert.equal(play.pendingRunSeconds(id), 30);
play.clearRunSeconds(id, 30);
play.addRunSeconds(id, 15);
assert.equal(
  play.pendingRunSeconds(id),
  15,
  "only what was counted since the duel stays",
);
play.addRunSeconds(
  play.runPlayId({ started_at: start + 5, _save_slot: 2 }),
  15,
);
assert.equal(play.pendingRunSeconds(id), 0, "a new run starts from 0");
const backend = fs.readFileSync(path.join(here, "mobile_backend.py"), "utf8"),
  storage = fs.readFileSync(path.join(root, "game/storage.py"), "utf8"),
  mobile = read("mobile.js");
assert.ok(
  has(
    backend,
    "if 'active_seconds' in run or not run.get('timeline'):run['active_seconds']=",
  ),
  "finish adds the active seconds",
);
assert.ok(
  has(storage, "'started_at','finished_at','active_seconds','stats'"),
  "run history keeps the active seconds",
);
assert.ok(
  mobile.includes(
    "if(playSeconds>0){statsRequest.value.active_seconds=playSeconds;",
  ),
  "a finished duel sends them",
);

// 6. Cloud save (Stylish Alastor).
const { createBackupClient } = await import(url("device-backup.js"));
let time = 100000,
  next = 0,
  lastSave = -1e9,
  visible = true;
const timers = new Map(),
  saves = [];
async function worker(u) {
  if (u === "multiplayer-config.json")
    return Response.json({ signalingUrl: "https://approved.example" });
  const op = u.split("/").at(-1);
  if (op === "forget") return Response.json({ forgotten: true });
  if (op === "save") {
    if (time - lastSave < 20000)
      return Response.json({ error: "Retry later" }, { status: 429 });
    lastSave = time;
    saves.push(time);
    return Response.json({ updatedAt: time });
  }
  return Response.json({}, { status: 404 });
}
const client = createBackupClient({
  storage: localStorage,
  enabled: true,
  online: () => true,
  visible: () => visible,
  platform: () => "test",
  version: "test",
  now: () => time,
  setTimer: (f, ms) => {
    const n = ++next;
    timers.set(n, { f, ms });
    if (ms === 21000 - 8000 || ms === 13000)
      queueMicrotask(() => {
        time += ms;
        timers.delete(n);
        f();
      });
    return n;
  },
  clearTimer: (n) => timers.delete(n),
  request: worker,
});
client.setEnabled(true);
const save = (n) =>
  JSON.stringify({
    "profile.json": '{"unlocked":[0,1,2]}',
    "run.json": `{"round":${n}}`,
  });
const settle = async (n) => {
  for (let i = 0; i < 200 && saves.length < n; i++)
    await new Promise((r) => setTimeout(r, 5));
};
client.queue(save(1));
let sent = await client.uploadNow();
assert.equal(saves.length, 1);
assert.deepEqual(
  sent,
  { enabled: true, ok: true, error: "" },
  "closing uploads at once",
);
// A shop purchase 8 seconds later, then Close: the server's 20-second gap is waited out, then it goes up.
time += 8000;
client.queue(save(2));
sent = await client.uploadNow();
assert.equal(
  saves.length,
  2,
  'the purchase reaches the cloud before "you can close"',
);
assert.equal(sent.ok, true);
assert.ok(
  saves[1] - saves[0] >= 20000,
  "never two saves within the server's 20 seconds",
);
// Nothing changed: Close sends nothing.
time += 60000;
sent = await client.uploadNow();
assert.equal(saves.length, 2, "an unchanged save is not sent again");
assert.equal(sent.ok, true);
// The page is hidden (iOS closing the tab) with a change waiting: it goes up although the page is no longer visible.
time += 60000;
timers.clear();
client.queue(save(3));
visible = false;
client.pageHidden();
await settle(3);
assert.equal(saves.length, 3, "hiding the page uploads a waiting change");
time += 60000;
client.pageHidden();
await new Promise((r) => setTimeout(r, 20));
assert.equal(saves.length, 3, "hiding with nothing waiting sends nothing");
visible = true;
// Every changed local save queues an upload (the 30-second timer), not only finished duels.
assert.ok(
  mobile.includes(
    "lastPersistedData=data;noteLocalSave();if(uploadAllowed('backup'))deviceBackup.queue(data)}",
  ),
  "every changed save queues a cloud upload",
);
assert.ok(
  mobile.includes(".then(()=>deviceBackup.uploadNow())"),
  "Close uploads before saying the progress is saved",
);
console.log(
  "PASS Discord 2026-12-08 UI fixes: LV Monsters, New run and route layouts, Ultimate Offering art, active run time, cloud save on close",
);
