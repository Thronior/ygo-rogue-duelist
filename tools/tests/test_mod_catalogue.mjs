// The mod catalogue (android/web/mod-catalogue.js; Discord, Dec 10: "a catalog to share/download", "accepts drive and
// github links"): which links work, the game's catalogue file (daily, empty when not published), the player's links,
// and downloads from a repository's latest release or a .zip on GitHub, against a fake GitHub (stubbed fetch).
//   runtime/ai/node.exe tools/tests/test_mod_catalogue.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const noop = () => {},
  memory = new Map();
globalThis.localStorage = {
  getItem: k => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k),
  clear: () => memory.clear()
};
const el = () => ({ setAttribute: noop, append: noop, remove: noop, dataset: {}, style: {} });
globalThis.document ??= {
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: el,
  head: el(),
  body: el(),
  addEventListener: noop
};
const { writeZip } = await import('../../android/web/mod-zip.js');
const U = await import('../../android/web/mod-updates.js');
const C = await import('../../android/web/mod-catalogue.js');
const enc = v => new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v));
const zip = async version =>
  new Uint8Array(
    await (
      await writeZip(
        new Map([
          ['mod.json', enc({ format: 1, id: 'cat-test', name: 'Catalogue Test', version })],
          ['cards.json', enc({ cards: [] })]
        ])
      )
    ).arrayBuffer()
  );

// ---- Links ----
assert.match(C.linkSource('https://drive.google.com/file/d/abc/view').error, /only download mods from GitHub/);
assert.match(C.linkSource('http://github.com/a/b').error, /https/);
assert.deepEqual(C.linkSource('https://github.com/modder/cat-test'), {
  kind: 'release',
  api: 'https://api.github.com/repos/modder/cat-test/releases/latest',
  label: 'modder/cat-test'
});
assert.equal(C.linkSource('https://github.com/modder/cat-test/releases/download/v1/cat-test.zip').kind, 'zip');
assert.equal(C.linkSource('https://raw.githubusercontent.com/modder/cat-test/main/cat-test.zip').label, 'cat-test.zip');
assert.match(
  C.linkSource('https://raw.githubusercontent.com/modder/cat-test/main/readme.md').error,
  /repository|\.zip/
);
assert.match(C.linkSource('https://example.com/mod.zip').error, /GitHub/);

// ---- A fake GitHub ----
const server = new Map();
let hits = [];
U.setFetch(async url => {
  hits.push(url);
  const body = server.get(url);
  if (body === undefined)
    return { ok: false, status: 404, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) };
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(body),
    arrayBuffer: async () => body.slice().buffer
  };
});
const CAT = 'https://gh-proxy.org/' + C.CATALOGUE_URL;

// Not published yet: an empty catalogue, no error.
let cat = await C.loadCatalogue({ now: 1000 });
assert.deepEqual(cat.mods, []);
assert.equal(cat.error, undefined);
server.set(CAT, {
  format: 1,
  mods: [
    {
      id: 'cat-test',
      name: 'Catalogue Test',
      author: 'Modder',
      description: 'A test',
      url: 'https://github.com/modder/cat-test',
      tags: ['cards']
    },
    { name: 'From Drive', url: 'https://drive.google.com/x' },
    { url: 'https://github.com/a/b' }
  ]
});
cat = await C.loadCatalogue({ now: 2000, force: true });
assert.equal(cat.mods.length, 1, 'rows with a name and a GitHub link only');
assert.equal(cat.mods[0].author, 'Modder');
hits = [];
cat = await C.loadCatalogue({ now: 3000 });
assert.equal(hits.length, 0, 'read at most once a day');
hits = [];
await C.loadCatalogue({ now: 3000 + 86400000 });
assert.equal(hits.length, 1, 'read again the next day');

// A repository's latest release: its .zip, checked against GitHub's sha256.
const v12 = await zip('1.2.0'),
  digest = crypto.createHash('sha256').update(v12).digest('hex');
const ZIP = 'https://github.com/modder/cat-test/releases/download/v1.2.0/cat-test.zip';
server.set('https://api.github.com/repos/modder/cat-test/releases/latest', {
  tag_name: 'v1.2.0',
  body: 'Notes',
  assets: [{ name: 'cat-test.zip', browser_download_url: ZIP, digest: 'sha256:' + digest }]
});
server.set('https://gh-proxy.org/' + ZIP, v12);
let got = await C.downloadFromLink('https://github.com/modder/cat-test');
assert.equal(got.info.manifest.id, 'cat-test');
assert.equal(got.info.manifest.version, '1.2.0');
assert.equal(got.version, '1.2.0');
// A .zip on GitHub.
server.set(
  'https://gh-proxy.org/https://raw.githubusercontent.com/modder/cat-test/main/cat-test.zip',
  await zip('1.0.0')
);
got = await C.downloadFromLink('https://raw.githubusercontent.com/modder/cat-test/main/cat-test.zip');
assert.equal(got.info.manifest.version, '1.0.0');
await assert.rejects(C.downloadFromLink('https://drive.google.com/file/d/abc/view'), /GitHub/);
// A wrong sha256 is refused.
server.set('https://api.github.com/repos/modder/cat-test/releases/latest', {
  tag_name: 'v1.2.0',
  assets: [{ name: 'cat-test.zip', browser_download_url: ZIP, digest: 'sha256:' + '0'.repeat(64) }]
});
await assert.rejects(C.downloadFromLink('https://github.com/modder/cat-test'), /sha256/);

// ---- My links ----
C.addLink('https://github.com/modder/cat-test');
C.addLink('https://github.com/modder/cat-test');
assert.equal(C.myLinks().length, 1, 'a link is kept once');
assert.throws(() => C.addLink('https://drive.google.com/x'), /GitHub/);
C.rememberLink('https://github.com/modder/cat-test', { id: 'cat-test', name: 'Catalogue Test', version: '1.2.0' });
assert.equal(C.myLinks()[0].name, 'Catalogue Test');
const html = C.catalogueMarkup({
  catalogue: cat,
  links: C.myLinks(),
  installed: new Map([['cat-test', { manifest: { version: '1.2.0' } }]]),
  esc: s => String(s),
  button: (l, a, id = '') => `[${l}|${a}|${id}]`
});
assert.match(html, /Installed v1\.2\.0/);
assert.match(html, /\[Reinstall \/ update\|link-install\|https:\/\/github\.com\/modder\/cat-test\]/);
assert.match(html, /\[Remove\|link-remove\|/);
C.removeLink('https://github.com/modder/cat-test');
assert.equal(C.myLinks().length, 0);
console.log(
  "PASS mod catalogue: GitHub links only (Drive refused), the game's catalogue daily, releases and .zip links with sha256, My links"
);
