// Installing a mod from a GitHub link (android/web/mod-link.js; user, Dec 12: "remove the mod catalogue and just allow for
// importing mods with a github link instead of a zip file"): which links work (Drive refused), and downloads from a
// repository's latest release or a .zip on GitHub, against a fake GitHub (stubbed fetch).
//   runtime/ai/node.exe tools/tests/test_mod_link.mjs
import assert from "node:assert/strict";
import crypto from "node:crypto";
const noop = () => {},
  memory = new Map();
globalThis.localStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
  clear: () => memory.clear(),
};
const el = () => ({
  setAttribute: noop,
  append: noop,
  remove: noop,
  dataset: {},
  style: {},
});
globalThis.document ??= {
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: el,
  head: el(),
  body: el(),
  addEventListener: noop,
};
const { writeZip } = await import("../../android/web/mod-zip.js");
const U = await import("../../android/web/mod-updates.js");
const C = await import("../../android/web/mod-link.js");
const enc = (v) =>
  new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));
const zip = async (version) =>
  new Uint8Array(
    await (
      await writeZip(
        new Map([
          [
            "mod.json",
            enc({ format: 1, id: "cat-test", name: "Link Test", version }),
          ],
          ["cards.json", enc({ cards: [] })],
        ]),
      )
    ).arrayBuffer(),
  );

// ---- Links ----
assert.match(
  C.linkSource("https://drive.google.com/file/d/abc/view").error,
  /only download mods from GitHub/,
);
assert.match(C.linkSource("http://github.com/a/b").error, /https/);
assert.deepEqual(C.linkSource("https://github.com/modder/cat-test"), {
  kind: "release",
  api: "https://api.github.com/repos/modder/cat-test/releases/latest",
  label: "modder/cat-test",
});
assert.equal(
  C.linkSource(
    "https://github.com/modder/cat-test/releases/download/v1/cat-test.zip",
  ).kind,
  "zip",
);
assert.equal(
  C.linkSource(
    "https://raw.githubusercontent.com/modder/cat-test/main/cat-test.zip",
  ).label,
  "cat-test.zip",
);
assert.match(
  C.linkSource(
    "https://raw.githubusercontent.com/modder/cat-test/main/readme.md",
  ).error,
  /repository|\.zip/,
);
assert.match(C.linkSource("https://example.com/mod.zip").error, /GitHub/);

// ---- A fake GitHub ----
const server = new Map();
let hits = [];
U.setFetch(async (url) => {
  hits.push(url);
  const body = server.get(url);
  if (body === undefined)
    return {
      ok: false,
      status: 404,
      text: async () => "",
      arrayBuffer: async () => new ArrayBuffer(0),
    };
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(body),
    arrayBuffer: async () => body.slice().buffer,
  };
});
// A repository's latest release: its .zip, checked against GitHub's sha256.
const v12 = await zip("1.2.0"),
  digest = crypto.createHash("sha256").update(v12).digest("hex");
const ZIP =
  "https://github.com/modder/cat-test/releases/download/v1.2.0/cat-test.zip";
server.set("https://api.github.com/repos/modder/cat-test/releases/latest", {
  tag_name: "v1.2.0",
  body: "Notes",
  assets: [
    {
      name: "cat-test.zip",
      browser_download_url: ZIP,
      digest: "sha256:" + digest,
    },
  ],
});
server.set("https://gh-proxy.org/" + ZIP, v12);
let got = await C.downloadFromLink("https://github.com/modder/cat-test");
assert.equal(got.info.manifest.id, "cat-test");
assert.equal(got.info.manifest.version, "1.2.0");
assert.equal(got.version, "1.2.0");
// A .zip on GitHub.
server.set(
  "https://gh-proxy.org/https://raw.githubusercontent.com/modder/cat-test/main/cat-test.zip",
  await zip("1.0.0"),
);
got = await C.downloadFromLink(
  "https://raw.githubusercontent.com/modder/cat-test/main/cat-test.zip",
);
assert.equal(got.info.manifest.version, "1.0.0");
await assert.rejects(
  C.downloadFromLink("https://drive.google.com/file/d/abc/view"),
  /GitHub/,
);
// A wrong sha256 is refused.
server.set("https://api.github.com/repos/modder/cat-test/releases/latest", {
  tag_name: "v1.2.0",
  assets: [
    {
      name: "cat-test.zip",
      browser_download_url: ZIP,
      digest: "sha256:" + "0".repeat(64),
    },
  ],
});
await assert.rejects(
  C.downloadFromLink("https://github.com/modder/cat-test"),
  /sha256/,
);

// ---- The Mods window's row ----
const html = C.linkRowMarkup((l, a, id = "") => `[${l}|${a}|${id}]`);
assert.match(html, /id="mod-link"/);
assert.match(html, /\[Install from link\|link-go\|\]/);
const manager = (await import("node:fs")).readFileSync(
  new URL("../../android/web/mod-manager.js", import.meta.url),
  "utf8",
);
assert.doesNotMatch(
  manager,
  /catalogue/i,
  "the Mod catalogue is gone from the Mods window",
);
assert.match(manager, /linkRowMarkup\(button\)/);
console.log(
  "PASS mod links: GitHub links only (Drive refused), releases and .zip links with sha256, the Mods window's link row",
);
