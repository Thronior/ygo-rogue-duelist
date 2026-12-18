// Cosmetic mods from end to end (user 2026-12-09, Mod Maker batch 2 group A): sleeves.json, music.json, lines.json and
// looks.json in a small mod, merged by the real loader functions (mod-merge.js, mod-cosmetics.js) into the game's real
// files; the real sleeve_progress.py unlocks the mod's sleeves (a mod counter, an achievement) and lists them as
// achievements; storage.py keeps a mod Look as the chosen Duel Look.
//   runtime/ai/node.exe tools/tests/test_mod_cosmetics.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign, patchContent } from "../../android/web/mod-merge.js";
import {
  inspectMod,
  describeMod,
  looksOnly,
} from "../../android/web/mod-format.js";
import {
  musicConfig,
  opponentLines,
  linesFor,
  duelLooks,
  lookValue,
  rgbOf,
  sleeveRule,
  LOOK_SETTINGS,
} from "../../android/web/mod-cosmetics.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const enc = new TextEncoder(),
  json = (v) => enc.encode(JSON.stringify(v)),
  bytes = (n) => new Uint8Array(n).fill(7);
const files = new Map([
  [
    "mod.json",
    json({
      format: 1,
      id: "storm-looks",
      name: "Storm Looks",
      version: "1.0.0",
      author: "test",
    }),
  ],
  [
    "sleeves.json",
    json({
      add: [
        { id: "storm-default", name: "Storm", rule: { kind: "default" } },
        {
          id: "storm-counter",
          name: "Storm Counter",
          text: "Weather 2 storms.",
          rule: { metric: "mod:storms", target: 2 },
          tier: "silver",
          image: "assets/sleeves/storm.png",
        },
        {
          id: "storm-master",
          name: "Storm Master",
          rule: { kind: "achievement", id: "storm-master" },
        },
        { id: "storm-broken", name: "Broken", rule: { kind: "lifetime" } },
      ],
      change: {
        "dark-magician": { text: "Summon Dark Magician (storm edition)." },
      },
      remove: ["kuriboh"],
    }),
  ],
  ["assets/sleeves/cards/storm-default.jpg", bytes(10)],
  ["assets/sleeves/storm.png", bytes(10)],
  ["assets/sleeves/cards/storm-master.jpg", bytes(10)],
  [
    "achievements.json",
    json({
      add: [
        {
          id: "storm-master",
          name: "Storm Master",
          description: "Weather 2 storms.",
          metric: "mod:storms",
          target: 2,
        },
      ],
    }),
  ],
  [
    "music.json",
    json({
      tracks: [
        { id: "storm-theme", title: "Storm Theme" },
        {
          id: "storm-boss",
          title: "Storm Boss",
          file: "assets/music/boss.ogg",
        },
        { id: "Bad Id" },
      ],
      screens: {
        title: ["storm-theme"],
        shop: ["storm-theme", "ygo-tf3-11"],
        nowhere: ["storm-theme"],
      },
      opponents: { 5: "storm-theme", aria: "storm-theme" },
      bosses: { 1: "storm-boss" },
      characters: { 0: "storm-theme" },
    }),
  ],
  ["assets/music/storm-theme.mp3", bytes(20)],
  ["assets/music/boss.ogg", bytes(20)],
  [
    "lines.json",
    json({
      opponents: {
        1: {
          start: [
            "Prepare yourself!",
            {
              text: "The storm answers me.",
              voice: "assets/voices/kaiba-start.mp3",
            },
          ],
          boss_start: [{ text: "A boss storm." }],
          win: [{ text: "As expected." }],
          lose: "Impossible!",
          win_picture: "assets/opponents/kaiba-win.png",
          lose_picture: "assets/opponents/kaiba-lose.png",
        },
        "Joey Wheeler": { start: ["Let us go!"] },
      },
    }),
  ],
  ["assets/voices/kaiba-start.mp3", bytes(10)],
  ["assets/opponents/kaiba-win.png", bytes(10)],
  ["assets/opponents/kaiba-lose.png", bytes(10)],
  [
    "looks.json",
    json({
      add: [
        {
          id: "storm",
          name: "Storm <b>Look</b>",
          base: "shadow-realm",
          preview: "assets/looks/storm.png",
          settings: {
            accent: "#bcdff6",
            buttonBackground: "linear-gradient(#1b2a3a,#0b1420)",
            zoneRadius: "8px",
            font: "card",
            duelBackground: "#06121acc",
            duelPicture: "assets/looks/storm-field.jpg",
            cardBack: "assets/looks/back.jpg",
            lifeMeter: "url(javascript:alert(1))",
            zoneBorder: "red;}body{display:none",
            nope: "#fff",
          },
        },
        { id: "plain", name: "Plain", base: "", settings: {} },
        { id: "bad", base: "disco" },
      ],
    }),
  ],
  ["assets/looks/storm.png", bytes(10)],
  ["assets/looks/storm-field.jpg", bytes(10)],
  ["assets/looks/back.jpg", bytes(10)],
]);
const info = await inspectMod(files);
assert.deepEqual(info.code, [], "no code");
const described = describeMod(files);
for (const part of [
  "4 new sleeves, 1 changed sleeve, 1 removed sleeve",
  "3 music tracks, 7 music choices",
  "2 opponents with lines",
  "3 Duel Looks",
])
  assert.ok(described.includes(part), `describeMod: ${part} (${described})`);
const mod = {
  id: "storm-looks",
  manifest: info.manifest,
  trusted: false,
  files,
};
// Without achievements.json the mod only changes looks and sound (its results still count with the vanilla stats).
assert.equal(
  looksOnly(
    new Map([...files].filter(([p]) => p !== "achievements.json")),
    info.manifest,
  ),
  true,
  "cosmetic files are looks only",
);

// ---- Sleeves: the campaign's data/card-sleeves.json and Python ---------------------------------------------------------
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(
  problems.filter((p) => !/storm-broken/.test(p)),
  [],
  "only the broken sleeve is reported",
);
assert.equal(
  problems.filter((p) =>
    /storm-broken has an unknown or incomplete unlock rule/.test(p),
  ).length,
  1,
  "a sleeve rule without its key is refused",
);
const sleeveFile = JSON.parse(campaign["data/card-sleeves.json"]).sleeves,
  byId = new Map(sleeveFile.map((s) => [s.id, s]));
assert.deepEqual(
  byId.get("storm-counter").rule,
  { kind: "mod", key: "storms", min: 2 },
  "metric mod:<name> is a mod counter rule",
);
assert.equal(byId.get("storm-counter").image, "assets/sleeves/storm.png");
assert.equal(byId.get("storm-default").text, "Unlocked from the start.");
assert.equal(
  byId.get("dark-magician").text,
  "Summon Dark Magician (storm edition).",
  "change edits a game sleeve",
);
assert.ok(
  !byId.has("kuriboh") && !byId.has("storm-broken"),
  "remove takes a game sleeve out; a broken one is not added",
);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-cosmetics-"));
for (const [n, t] of Object.entries(campaign)) {
  const p = path.join(dir, n);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, t);
}
// The repo's own sleeve_progress.py and storage.py, in case the bundle was synced before them.
for (const name of ["game/sleeve_progress.py", "game/storage.py"])
  fs.copyFileSync(path.join(ROOT, name), path.join(dir, name));
const PY = `import json,os,sys
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import sleeve_progress, mod_hooks, storage
p=storage.profile()
before=sleeve_progress.evaluate(p)
p['mod:storms']=2
after=sleeve_progress.evaluate(p)
rows={r['id']:r for r in sleeve_progress.achievements(p)}
pick=lambda i:{k:rows[i][k] for k in ('value','target','done','cumulative','image','name')} if i in rows else None
storage.write(storage.ROOT/'settings.json',{'duelTheme':'mod:storm-looks:storm'})
bad=dict(storage.settings())
storage.write(storage.ROOT/'settings.json',{'duelTheme':'mod:x:<script>'})
print(json.dumps(dict(problems=mod_hooks.problems,before=before,after=after,counter=pick('sleeve:storm-counter'),master=pick('sleeve:storm-master'),
 default=pick('sleeve:storm-default'),theme=bad['duelTheme'],bad_theme=storage.settings()['duelTheme'])))`;
const out = JSON.parse(
  execFileSync(path.join(ROOT, "python/python.exe"), ["-B", "-c", PY, dir], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
  })
    .trim()
    .split("\n")
    .pop(),
);
fs.rmSync(dir, { recursive: true, force: true });
assert.deepEqual(out.problems, []);
assert.ok(
  out.before.includes("storm-default") &&
    !out.before.includes("storm-counter") &&
    !out.before.includes("storm-master"),
  "only the default sleeve is open at first",
);
assert.deepEqual(
  out.after.sort(),
  ["storm-counter", "storm-master"],
  "the counter and the achievement unlock their sleeves",
);
assert.deepEqual(
  out.counter,
  {
    value: 2,
    target: 2,
    done: true,
    cumulative: true,
    image: "sleeves/storm.png",
    name: "Storm Counter",
  },
  "a mod sleeve is an achievement",
);
assert.deepEqual(out.master, {
  value: 1,
  target: 1,
  done: true,
  cumulative: false,
  image: "sleeves/cards/storm-master.jpg",
  name: "Storm Master",
});
assert.equal(
  out.default,
  null,
  "a sleeve everyone starts with is no achievement",
);
assert.equal(out.theme, "mod:storm-looks:storm", "storage keeps a mod Look");
assert.equal(out.bad_theme, "", "and refuses anything else");

// ---- content.json: the sleeve picker and the music pickers -----------------------------------------------------------
const contentProblems = [];
const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  contentProblems,
);
const sleeve = content.cardSleeves.find((s) => s.id === "storm-counter");
assert.deepEqual(sleeve, {
  id: "storm-counter",
  art: "Storm Counter",
  text: "Weather 2 storms.",
  tier: "silver",
  image: "assets/sleeves/storm.png",
});
assert.ok(
  !content.cardSleeves.some((s) => s.id === "kuriboh"),
  "removed from the picker too",
);
assert.deepEqual(
  content.soundtrack.filter((t) => t.id.startsWith("storm")),
  [
    { id: "storm-theme", title: "Storm Theme", game: "Storm Looks" },
    { id: "storm-boss", title: "Storm Boss", game: "Storm Looks" },
  ],
  "mod tracks join the music pickers",
);
for (const re of [
  /"Bad Id"/,
  /music for "nowhere"/,
  /"red;}body\{display:none" is not a colour/,
  /url\(javascript:alert\(1\)\)" is not a colour or gradient for lifeMeter/,
  /unknown setting "nope"/,
  /"base" must be one of/,
])
  assert.ok(
    contentProblems.some((p) => re.test(p)),
    `reported: ${re} (${contentProblems.join(" | ")})`,
  );
assert.ok(
  !contentProblems.some(
    (p) => /storm-theme|storm-boss/.test(p) && /neither the game/.test(p),
  ),
  "known tracks are not reported",
);

// ---- Music, lines and Looks as the running game reads them (mod-cosmetics-ui.js) -------------------------------------
const music = musicConfig([mod]);
assert.deepEqual(
  music.tracks.map((t) => [t.id, t.file]),
  [
    ["storm-theme", "assets/music/storm-theme.mp3"],
    ["storm-boss", "assets/music/boss.ogg"],
  ],
);
assert.deepEqual(music.screens, {
  title: ["storm-theme"],
  shop: ["storm-theme", "ygo-tf3-11"],
});
assert.deepEqual(
  [music.opponents.aria, music.bosses["1"], music.characters["0"]],
  ["storm-theme", "storm-boss", "storm-theme"],
);
const lines = opponentLines([mod]);
assert.deepEqual(linesFor(lines, ["1", "", "Seto Kaiba"]).start, [
  { text: "Prepare yourself!", voice: "" },
  { text: "The storm answers me.", voice: "assets/voices/kaiba-start.mp3" },
]);
assert.deepEqual(
  linesFor(lines, ["1"]).lose,
  [{ text: "Impossible!", voice: "" }],
  "a plain string is one line",
);
assert.equal(
  linesFor(lines, ["2", null, "Joey Wheeler"]).start[0].text,
  "Let us go!",
  "by name",
);
assert.equal(linesFor(lines, ["9", null, "Nobody"]), null);
const looks = duelLooks([mod]);
assert.deepEqual(
  looks.map((l) => l.id),
  ["mod:storm-looks:storm", "mod:storm-looks:plain"],
);
assert.deepEqual(
  looks[0].settings,
  {
    accent: "#bcdff6",
    buttonBackground: "linear-gradient(#1b2a3a,#0b1420)",
    zoneRadius: "8px",
    font: "card",
    duelBackground: "#06121acc",
    duelPicture: "assets/looks/storm-field.jpg",
    cardBack: "assets/looks/back.jpg",
  },
  "only valid settings are kept",
);
assert.equal(looks[0].base, "shadow-realm");
assert.equal(looks[0].preview, "assets/looks/storm.png");
for (const bad of [
  "url(x)",
  "red;color:blue",
  "expression(alert(1))",
  "linear-gradient(url(x),red)",
  '"Arial"',
  "#12",
])
  assert.equal(
    lookValue(bad.includes("gradient") ? "paint" : "colour", bad),
    null,
    `refused: ${bad}`,
  );
for (const good of [
  "#fff",
  "rgba(10, 20, 30, .5)",
  "hsl(200 50% 40%)",
  "transparent",
])
  assert.equal(lookValue("colour", good), good);
assert.equal(
  lookValue(
    "paint",
    "radial-gradient(circle at 50% 105%,#6c8192cc,#150a24 78%)",
  ),
  "radial-gradient(circle at 50% 105%,#6c8192cc,#150a24 78%)",
);
assert.equal(rgbOf("#bcdff6"), "188,223,246");
assert.equal(rgbOf("#fff"), "255,255,255");
assert.equal(
  new Set(LOOK_SETTINGS.map((s) => s.key)).size,
  LOOK_SETTINGS.length,
  "setting keys are unique",
);
assert.ok(
  LOOK_SETTINGS.every((s) => s.var || s.rule || s.special),
  "every setting says where it goes",
);
assert.equal(
  sleeveRule({ metric: "achievement:boss-hunter" }).kind,
  "achievement",
);
assert.deepEqual(sleeveRule({ metric: "wins", target: 5 }), {
  kind: "profile",
  key: "wins",
  min: 5,
});
// The Mod Maker data export reads LOOK_SETTINGS as JSON between its markers.
const src = fs.readFileSync(path.join(WEB, "mod-cosmetics.js"), "utf8");
assert.deepEqual(
  JSON.parse(src.split("/*json*/")[1].split("/*end*/")[0]),
  LOOK_SETTINGS,
);
console.log(
  "PASS mod cosmetics: sleeves (counter + achievement unlocks, achievements rows, picker), music tracks and choices, opponent lines, Duel Looks (validated settings), storage",
);
