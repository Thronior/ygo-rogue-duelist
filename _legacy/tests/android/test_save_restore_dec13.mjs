// A damaged save never stops the game from starting (itch.io, 2026-12-13: a power cut on a duel's reward screen, then
// "Game v0.2.60 · Web / Failed at: restoring the campaign / Error: Cannot convert undefined or null to object" on every
// start). The web save read back as null and python-core.js restoreSaves listed it with Object.entries(null).
// Checked here: save-files.js keeps every readable file of a null, cut-short or half-written save; restoreSaves skips what
// is not text; the boot uses both and tells the player; the web storage falls back to its last good copy; and the
// restored files go through the campaign's real 'init' (CPython) with the profile intact (tests/game/test_save_restore_dec13.py
// covers the Python side in depth).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { ownTempDir } from "../tools/temp_folders.mjs";
import { readSaveFiles } from "./web/save-files.js";

const here = path.dirname(fileURLToPath(import.meta.url)),
  root = path.resolve(here, "..");
const envelope = (payload) =>
  JSON.stringify({ payload, schema: 1, sha256: "x" });
const profile = envelope({ unlocked: [0, 1, 5, 9], wins: 7, runs: 12 });

// 1. save-files.js: what a damaged device save restores.
{
  const whole = JSON.stringify({
    "profile.json": profile,
    "run.json": envelope({ round: 3 }),
  });
  assert.deepEqual(
    readSaveFiles(whole),
    { files: JSON.parse(whole), damaged: false },
    "a whole save restores every file",
  );
  assert.deepEqual(
    readSaveFiles("{}"),
    { files: {}, damaged: false },
    "no save yet is not damage",
  );
  for (const empty of ["null", null, undefined, "[]", "5", '"text"'])
    assert.deepEqual(
      readSaveFiles(empty),
      { files: {}, damaged: true },
      `${JSON.stringify(empty)} starts empty, marked damaged`,
    );
  const half = readSaveFiles(
    JSON.stringify({
      "profile.json": profile,
      "run.json": null,
      "run.bak": { round: 2 },
      "settings.json": "{}",
    }),
  );
  assert.deepEqual(
    half,
    {
      files: { "profile.json": profile, "settings.json": "{}" },
      damaged: true,
    },
    "files that are not text are skipped, the rest kept",
  );
  assert.deepEqual(
    readSaveFiles(
      JSON.stringify({
        "profile.json": profile,
        "notes.txt": "x",
        "a.b.json": "{}",
      }),
    ),
    { files: { "profile.json": profile }, damaged: false },
    "names that were never restored are skipped quietly",
  );
  const whole2 = JSON.stringify({ "profile.json": profile });
  assert.throws(
    () => readSaveFiles(whole2.slice(0, whole2.length - 9)),
    SyntaxError,
    "text cut short is no save at all: the boot stops and leaves it untouched",
  );
}

// 2. python-core.js restoreSaves: null restores nothing (it threw "Cannot convert undefined or null to object").
{
  const core = fs.readFileSync(
    path.join(here, "web", "python-core.js"),
    "utf8",
  );
  const line = core
    .split(/\r?\n/)
    .find((l) => l.trim().startsWith("restoreSaves(saved){"));
  assert.ok(line, "restoreSaves in python-core.js");
  const written = {},
    py = {
      FS: {
        writeFile: (file, text) => {
          if (typeof text !== "string") throw Error("Unsupported data type");
          written[file] = text;
        },
      },
    };
  const restore = new Function(
    "py",
    "SAVES",
    `return {${line.trim().replace(/,$/, "")}}`,
  )(py, "/game/saves");
  assert.doesNotThrow(() => restore.restoreSaves(null));
  assert.doesNotThrow(() => restore.restoreSaves(undefined));
  restore.restoreSaves({
    "profile.json": profile,
    "run.json": null,
    "run.bak": { round: 1 },
  });
  assert.deepEqual(
    written,
    { "/game/saves/profile.json": profile },
    "only text files are written",
  );
}

// 3. mobile.js boot: the save goes through readSaveFiles, the files (not the raw value) are restored, and the player is
// told once the title screen is up.
{
  const source = fs.readFileSync(path.join(here, "web", "mobile.js"), "utf8");
  assert.match(source, /import \{readSaveFiles\} from '\.\/save-files\.js';/);
  assert.match(
    source,
    /let saved=\{\},saveDamaged=false;try\{\(\{files:saved,damaged:saveDamaged\}=readSaveFiles\(stored\)\)\}catch\{throw Error\('Saved progress could not be read\. It has not been overwritten\.'\)\}/,
  );
  assert.match(source, /\r?\n await py\.restoreSaves\(saved\);/);
  assert.match(source, /const bootRestore=await command\('init'\);/);
  assert.match(
    source,
    /screen='title';render\(\);for\(const notice of \[globalThis\.ygoSaveFromCopy&&SAVE_FROM_COPY,saveDamaged&&SAVE_DAMAGED,bootRestore\?\.runSetAside&&RUN_SET_ASIDE\]\)if\(notice\)toast\(notice\);/,
  );
  // Each notice is translated (data/i18n/ui, every language the client loads).
  const texts = ["SAVE_DAMAGED", "RUN_SET_ASIDE", "SAVE_FROM_COPY"].map(
    (name) => source.match(new RegExp(`const ${name}='([^']+)'`))[1],
  );
  for (const lang of [
    "de",
    "es",
    "fr",
    "it",
    "pt",
    "ja",
    "ko",
    "zh",
    "zh-tw",
    "ar",
  ]) {
    const ui = JSON.parse(
      fs.readFileSync(
        path.join(root, "data", "i18n", "ui", lang + ".json"),
        "utf8",
      ),
    );
    const bundle = JSON.parse(
      fs.readFileSync(path.join(here, "web", "i18n", lang + ".json"), "utf8"),
    ).ui;
    for (const text of texts) {
      assert.ok(ui[text] && ui[text] !== text, `${lang} translates: ${text}`);
      assert.equal(bundle[text], ui[text], `${lang} bundle has: ${text}`);
    }
  }
  const catalog = JSON.parse(
    fs.readFileSync(path.join(root, "data", "i18n", "catalog.json"), "utf8"),
  );
  const rows = Array.isArray(catalog)
    ? catalog
    : catalog.strings || catalog.entries;
  for (const text of texts)
    assert.ok(
      rows.some((r) => r.en === text),
      "catalog row: " + text,
    );
}

// 4. The web build's storage (tools/pwa/pwa-storage.js): a save that reads back as null or cut short loads the last good
// copy, which the first save of each visit refreshes; the unreadable text is kept under its own key.
{
  const copy = path.join(ownTempDir("save-restore-"), "pwa-storage.mjs");
  fs.copyFileSync(path.join(root, "tools", "pwa", "pwa-storage.js"), copy);
  const { webStorage } = await import(pathToFileURL(copy).href);
  let db = {};
  globalThis.localStorage = {
    getItem: () => null,
    setItem() {},
    removeItem() {},
  };
  globalThis.indexedDB = {
    open() {
      const req = {};
      setTimeout(() => {
        req.result = {
          transaction() {
            const tx = {
              objectStore: () => ({
                get(key) {
                  const r = {};
                  setTimeout(() => {
                    r.result = db[key];
                    tx.oncomplete();
                  });
                  return r;
                },
                put(value, key) {
                  const r = {};
                  setTimeout(() => {
                    db[key] = value;
                    r.result = key;
                    tx.oncomplete();
                  });
                  return r;
                },
                delete(key) {
                  const r = {};
                  setTimeout(() => {
                    delete db[key];
                    tx.oncomplete();
                  });
                  return r;
                },
              }),
            };
            return tx;
          },
          close() {},
        };
        req.onsuccess();
      });
      return req;
    },
  };
  const settle = () => new Promise((r) => setTimeout(r, 20));
  const save = JSON.stringify({
    "profile.json": profile,
    "run.json": envelope({ round: 4 }),
  });
  assert.equal(await webStorage.store(save), true);
  await settle();
  assert.equal(
    db["shadow-run-mobile-good"],
    save,
    "the first save of a visit keeps a good copy",
  );
  const later = JSON.stringify({
    "profile.json": profile,
    "run.json": envelope({ round: 5 }),
  });
  await webStorage.store(later);
  await settle();
  assert.equal(db["shadow-run-mobile"], later);
  assert.equal(
    db["shadow-run-mobile-good"],
    save,
    "not refreshed on every save (5 minutes apart)",
  );
  assert.equal(
    await webStorage.load(),
    later,
    "a readable save loads as before",
  );
  assert.equal(globalThis.ygoSaveFromCopy, undefined);
  // The reported case: the save reads back as null.
  db["shadow-run-mobile"] = null;
  assert.equal(await webStorage.load(), save, "null: the good copy loads");
  assert.equal(globalThis.ygoSaveFromCopy, true);
  delete globalThis.ygoSaveFromCopy;
  // Cut short: the good copy loads and the unreadable text is kept.
  db["shadow-run-mobile"] = later.slice(0, 40);
  assert.equal(await webStorage.load(), save);
  assert.equal(
    db["shadow-run-mobile-unreadable"],
    later.slice(0, 40),
    "the unreadable text is kept",
  );
  delete globalThis.ygoSaveFromCopy;
  // No good copy yet (a save from before this fix): the value goes to mobile.js as it is (null starts empty, readable
  // files restore, text that is no save stops the start untouched).
  delete db["shadow-run-mobile-good"];
  db["shadow-run-mobile"] = null;
  assert.equal(await webStorage.load(), null);
  assert.equal(globalThis.ygoSaveFromCopy, undefined);
  assert.deepEqual(
    readSaveFiles(null),
    { files: {}, damaged: true },
    "and mobile.js starts with an empty save instead of failing",
  );
}

// 5. End to end through the campaign: a device save with a null run file and a broken run in its .bak-less slot goes
// through readSaveFiles, is written as restoreSaves writes it, and the real 'init' (CPython) starts with the profile.
{
  const saves = ownTempDir("save-restore-files-"),
    python = path.join(root, "python", "python.exe");
  const prep = `
import json,sys
sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game');sys.path.insert(0,sys.argv[1]+'/android')
import storage,campaign as g
run=g.new_run(0);run['guaranteed']=None
print(json.dumps({'profile':storage._envelope(storage.encoded({'unlocked':[0,1,5,9],'wins':7,'runs':12})).decode(),'run':storage._envelope(storage.encoded(run)).decode()}))`;
  const made = JSON.parse(
    execFileSync(python, ["-B", "-c", prep, root], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
      .trim()
      .split("\n")
      .pop(),
  );
  const device = JSON.stringify({
    "profile.json": made.profile,
    "run.json": made.run,
    "run-2.json": null,
  });
  const { files, damaged } = readSaveFiles(device);
  assert.equal(damaged, true);
  for (const [name, text] of Object.entries(files))
    fs.writeFileSync(path.join(saves, name), text);
  const boot = `
import json,sys,contextlib,io
sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game');sys.path.insert(0,sys.argv[1]+'/android')
import storage,campaign as g
from pathlib import Path
storage.ROOT=Path(sys.argv[2]);g.SAVE=storage.ROOT/'run.json'
import mobile_backend as mb
with contextlib.redirect_stderr(io.StringIO()):state=json.loads(mb.dispatch(json.dumps({'action':'init'})))
print(json.dumps({'result':state['result'],'run':state['run'],'wins':state['profile']['wins'],'unlocked':state['profile']['unlocked']}))`;
  const state = JSON.parse(
    execFileSync(python, ["-B", "-c", boot, root, saves], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
      .trim()
      .split("\n")
      .pop(),
  );
  assert.deepEqual(
    state.result,
    { runSetAside: true },
    "the broken run is set aside and the player told",
  );
  assert.equal(state.run, null);
  assert.equal(state.wins, 7);
  assert.ok(
    [5, 9].every((id) => state.unlocked.includes(id)),
    "unlocks survive",
  );
  assert.ok(
    fs.existsSync(path.join(saves, "run-unreadable.json")),
    "the broken run text is kept",
  );
}
console.log(
  "PASS damaged saves start the game: null and half-written saves restore what they can, the web loads its last good copy, a broken run is set aside with a notice, profile and unlocks survive",
);
