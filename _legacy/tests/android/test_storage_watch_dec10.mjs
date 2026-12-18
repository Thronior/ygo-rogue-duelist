// storage-watch.js (Discord Dec 10, Jackseth3 on iPad): when the browser wipes the site's storage under the running game,
// the settings, the cloud save switch and code and the save come back from memory, once, without overwriting anything
// written since the wipe. Plus the wiring in mobile.js.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createStorageWatch, STORAGE_MARKER } from "./web/storage-watch.js";

function fakeStorage() {
  const m = new Map();
  return {
    map: m,
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      m.set(k, String(v));
    },
    removeItem(k) {
      m.delete(k);
    },
    clear() {
      m.clear();
    },
  };
}
const OPT = "ygo-cloud-saves-enabled",
  CODE = "ygo-cloud-save-code-v1",
  SAVE = "shadow-run-mobile";

// Normal case: nothing wiped, check() does nothing.
let store = fakeStorage(),
  notices = [],
  memory = '{"profile.json":"{}","run.json":"{}"}';
store.setItem(OPT, "true");
store.setItem(CODE, "K7QXM-4TB9R");
store.setItem(SAVE, "old save");
store.setItem("big", "x".repeat(300 * 1024));
const watch = createStorageWatch({
  storage: () => store,
  save: () => memory,
  now: () => 1,
  onRestored: (x) => notices.push(x),
});
assert.equal(watch.arm(), true, "armed");
assert.equal(store.getItem(STORAGE_MARKER), "1", "marker written");
assert.equal(watch.check(), false, "intact storage: nothing to do");
assert.equal(notices.length, 0);

// The browser wipes everything: the cloud switch, its code and the save come back; the big value was never copied.
store.clear();
assert.equal(watch.check(), true, "wipe found");
assert.equal(store.getItem(OPT), "true", "cloud save stays on");
assert.equal(store.getItem(CODE), "K7QXM-4TB9R", "same cloud code, no new one");
assert.equal(
  store.getItem(SAVE),
  memory,
  "the save from memory, not the stale copy",
);
assert.equal(
  store.getItem("big"),
  null,
  "values over 256 KB are not kept in memory",
);
assert.ok(store.getItem(STORAGE_MARKER), "marker back");
assert.deepEqual(notices, [{ keys: 3, restored: 1 }], "told once");
assert.equal(watch.check(), false, "repaired storage is intact again");

// Second wipe after a key changed since: what the game wrote after the wipe stays.
store.clear();
store.setItem(CODE, "ABCDE-FGHJK");
assert.equal(watch.check(), true);
assert.equal(
  store.getItem(CODE),
  "ABCDE-FGHJK",
  "a key written after the wipe is not overwritten",
);
assert.equal(notices.at(-1).restored, 2);

// refresh() copies only an intact storage; a wiped one would otherwise replace the copy with nothing.
store.setItem("ygo-new-setting", "1");
watch.refresh();
store.clear();
watch.check();
assert.equal(
  store.getItem("ygo-new-setting"),
  "1",
  "refresh picked up a new setting",
);
store.removeItem(STORAGE_MARKER);
store.removeItem(OPT);
watch.refresh();
watch.check();
assert.equal(
  store.getItem(OPT),
  "true",
  "refresh on a wiped storage did not drop the copy",
);

// No save in memory (mod save or Android app): the save key is left alone.
const other = fakeStorage();
other.setItem(OPT, "true");
const w2 = createStorageWatch({ storage: () => other, save: () => null });
w2.arm();
other.clear();
w2.check();
assert.equal(
  other.getItem(SAVE),
  null,
  "no save written without one in memory",
);
assert.equal(other.getItem(OPT), "true");

// A storage that refuses writes (private mode, storage off) is not watched.
const refuse = {
  ...fakeStorage(),
  setItem() {
    throw Error("no");
  },
};
const w3 = createStorageWatch({ storage: () => refuse });
assert.equal(w3.arm(), false);
assert.equal(w3.check(), false);

// mobile.js wiring.
const mobile = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
assert.match(
  mobile,
  /import \{createStorageWatch\} from '\.\/storage-watch\.js';/,
);
assert.match(
  mobile,
  /async function persist\(cloudCheckpoint=false\)\{storageWatch\.check\(\);/,
  "checked before every save",
);
assert.match(
  mobile,
  /await py\.restoreSaves\(saved\);\r?\n if\(!modSave\.active\(\)&&!window\.ShadowNative&&!saveDamaged&&Object\.keys\(saved\)\.length\)bootSave=stored;storageWatch\.arm\(\);/,
  "armed after the save loads (a damaged save is never put back: save-files.js)",
);
assert.match(
  mobile,
  /save:\(\)=>modSave\.active\(\)\|\|window\.ShadowNative\?null:lastPersistedData\?\?bootSave/,
  "mod and native saves are never written to the web key",
);
assert.match(
  mobile,
  /visibilitychange',\(\)=>\{storageWatch\.check\(\);if\(document\.hidden\)storageWatch\.refresh\(\)\}/,
);
for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
  const cat = JSON.parse(
    fs.readFileSync(
      new URL(`../data/i18n/ui/${lang}.json`, import.meta.url),
      "utf8",
    ),
  );
  assert.ok(
    cat[
      "This browser cleared the game's saved data while it was open. Your progress and cloud save settings were put back. Add the game to your Home Screen to keep its data safe."
    ],
    lang + " notice",
  );
}
console.log(
  "PASS storage watch: wiped storage gets settings, cloud code and save back from memory",
);
