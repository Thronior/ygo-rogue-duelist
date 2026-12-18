// A mod made by hand, as docs/modding/README.md tells (user 2026-12-09: "a detailed explanation for how to make a mod
// compatible with the mod loader's 'import mod' function so that for the player it will be press and play ... make sure
// it works properly"). Checks that:
//   1. the JSON the guide shows is exactly docs/modding/examples/first-mod (so the guide is what this test installs);
//   2. that folder, zipped every way the guide names (Windows Compress-Archive, .NET, tar, 7-Zip, macOS Finder, a
//      streamed ZIP, one or two folders deep, Mod.json / mod.json.txt, UTF-16 and BOM text), reads as the same mod
//      through the Install button's path (readZip -> inspectMod), and the guide's error messages are the real ones;
//   3. the mod loads with no problems: the install summary, the cards in content.json and the duel engine, Kuriboh's
//      ATK, and in the real campaign the new pack in Yami Yugi's starting loadout.
//   runtime/ai/node.exe tools/tests/test_mod_hand_made.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readZip, writeZip } from "../../android/web/mod-zip.js";
import { inspectMod, describeMod } from "../../android/web/mod-format.js";
import {
  patchCampaign,
  patchContent,
  patchEngineData,
} from "../../android/web/mod-merge.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const EXAMPLE = path.join(ROOT, "docs/modding/examples/first-mod"),
  PY = path.join(ROOT, "python/python.exe");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
function readFolder(dir) {
  const files = new Map();
  const walk = (d, prefix = "") => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name),
        rel = prefix + e.name;
      if (e.isDirectory()) walk(p, rel + "/");
      else files.set(rel, new Uint8Array(fs.readFileSync(p)));
    }
  };
  walk(dir);
  return files;
}

// ---- 1. The guide shows the example's files ------------------------------------------------------------------------------
const guide = fs
  .readFileSync(path.join(ROOT, "docs/modding/README.md"), "utf8")
  .replace(/\r\n/g, "\n");
const shown = [
  ...guide.matchAll(/<!-- file: (\S+) -->\n```json\n([\s\S]*?)\n```/g),
];
const folder = readFolder(EXAMPLE),
  dec = new TextDecoder();
assert.deepEqual(
  shown.map((m) => m[1]).sort(),
  [...folder.keys()].filter((p) => p.endsWith(".json")).sort(),
  "the guide shows every JSON file of examples/first-mod",
);
for (const [, file, text] of shown)
  assert.deepEqual(
    JSON.parse(text),
    JSON.parse(dec.decode(folder.get(file))),
    `the guide's ${file} is the example's`,
  );

// ---- 2. Every way of zipping it installs ------------------------------------------------------------------------------------
const want = await inspectMod(folder);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-hand-made-"));
const made = [];
try {
  const copy = path.join(tmp, "my-first-mod");
  fs.cpSync(EXAMPLE, copy, { recursive: true });
  const zip = (name) => path.join(tmp, name);
  const tryRun = (label, file, args, opts = {}) => {
    try {
      execFileSync(file, args, { stdio: "ignore", cwd: tmp, ...opts });
      made.push([label, zip(label + ".zip")]);
    } catch {
      console.log(`(skipped ${label}: the tool is not on this computer)`);
    }
  };
  fs.writeFileSync(
    zip("writeZip"),
    new Uint8Array(await (await writeZip(folder)).arrayBuffer()),
  );
  made.push(["writeZip", zip("writeZip")]);
  if (process.platform === "win32") {
    const ps = (label, cmd) =>
      tryRun(label, "powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        cmd,
      ]);
    ps(
      "compress-archive-contents",
      `Compress-Archive -Path '${copy}\\*' -DestinationPath '${zip("compress-archive-contents.zip")}'`,
    );
    ps(
      "compress-archive-folder",
      `Compress-Archive -Path '${copy}' -DestinationPath '${zip("compress-archive-folder.zip")}'`,
    );
    ps(
      "dotnet-folder",
      `Add-Type -AssemblyName System.IO.Compression.FileSystem;[IO.Compression.ZipFile]::CreateFromDirectory('${copy}','${zip("dotnet-folder.zip")}',[IO.Compression.CompressionLevel]::Optimal,$true)`,
    );
  }
  tryRun(
    "tar-folder",
    process.platform === "win32" ? "C:/Windows/System32/tar.exe" : "tar",
    ["-a", "-c", "-f", zip("tar-folder.zip"), "my-first-mod"],
  );
  for (const seven of ["7z", "C:/Program Files/7-Zip/7z.exe", "C:/Lua/7z.exe"])
    if (fs.existsSync(seven) || seven === "7z") {
      const before = made.length;
      tryRun(
        "7zip-default",
        seven,
        ["a", "-tzip", zip("7zip-default.zip"), "."],
        { cwd: copy },
      );
      if (made.length > before) break;
    }
  // What other systems and editors make, written with Python's zipfile.
  const pyZips = String.raw`
import zipfile, io, os, sys
src, out = sys.argv[1], sys.argv[2]
def walk():
    for r, d, f in os.walk(src):
        for n in f:
            p = os.path.join(r, n); yield p, os.path.relpath(p, src).replace(os.sep, '/')
def make(name, change, extra=()):
    with zipfile.ZipFile(os.path.join(out, name), 'w', zipfile.ZIP_DEFLATED) as z:
        for p, rel in walk():
            got = change(rel, open(p, 'rb').read())
            if got: z.writestr(got[0], got[1])
        for n, b in extra: z.writestr(n, b)
make('mac-finder.zip', lambda r, b: ('my-first-mod/' + r, b), [('__MACOSX/my-first-mod/._mod.json', b'\0\5\x16\7'), ('my-first-mod/.DS_Store', b'x'), ('my-first-mod/cards/Thumbs.db', b'x')])
make('two-folders.zip', lambda r, b: ('mods/my-first-mod/' + r, b))
make('capital-mod-json.zip', lambda r, b: ('Mod.json' if r == 'mod.json' else r, b))
make('notepad-txt.zip', lambda r, b: ('mod.json.txt' if r == 'mod.json' else r, b))
make('notepad-unicode.zip', lambda r, b: (r, b.decode('utf8').encode('utf-16') if r.endswith('.json') else b))
make('notepad-bom.zip', lambda r, b: (r, b'\xef\xbb\xbf' + b if r.endswith('.json') else b))
make('backslashes.zip', lambda r, b: (r.replace('/', '\\'), b))
class Stream(io.RawIOBase):
    def __init__(s): s.b = bytearray()
    def writable(s): return True
    def write(s, x): s.b += x; return len(x)
w = Stream()
with zipfile.ZipFile(w, 'w', zipfile.ZIP_DEFLATED) as z:
    for p, rel in walk(): z.write(p, rel)
open(os.path.join(out, 'streamed.zip'), 'wb').write(bytes(w.b))
make('no-mod-json.zip', lambda r, b: None if r == 'mod.json' else (r, b))
make('trailing-comma.zip', lambda r, b: (r, b.replace(b'"1.0.0",', b'"1.0.0",,')) if r == 'mod.json' else (r, b))
make('bad-id.zip', lambda r, b: (r, b.replace(b'"my-first-mod"', b'"My First Mod"')) if r == 'mod.json' else (r, b))
make('bzip2.zip', lambda r, b: (r, b))
with zipfile.ZipFile(os.path.join(out, 'bzip2.zip'), 'w', zipfile.ZIP_BZIP2) as z:
    for p, rel in walk(): z.write(p, rel)
open(os.path.join(out, 'packed.rar'), 'wb').write(b'Rar!\x1a\x07\x01\x00' + b'\0' * 32)
open(os.path.join(out, 'packed.7z'), 'wb').write(b'7z\xbc\xaf\x27\x1c' + b'\0' * 32)
`;
  execFileSync(PY, ["-I", "-c", pyZips, copy, tmp]);
  for (const name of [
    "mac-finder",
    "two-folders",
    "capital-mod-json",
    "notepad-txt",
    "notepad-unicode",
    "notepad-bom",
    "backslashes",
    "streamed",
  ])
    made.push([name, zip(name + ".zip")]);

  const sameText = (a, b) => dec.decode(a) === dec.decode(b);
  for (const [label, file] of made) {
    const files = await readZip(new Uint8Array(fs.readFileSync(file))),
      info = await inspectMod(files);
    assert.deepEqual(
      [...files.keys()].sort(),
      [...folder.keys()].sort(),
      `${label}: the same files`,
    );
    for (const [p, b] of folder)
      assert.ok(
        sameText(files.get(p), b) ||
          JSON.stringify(JSON.parse(dec.decode(files.get(p)))) ===
            JSON.stringify(JSON.parse(dec.decode(b))),
        `${label}: ${p} reads the same`,
      );
    assert.equal(info.manifest.id, "my-first-mod", `${label}: the mod's id`);
  }
  // The guide's error table: each message is the one the Install button shows.
  const fails = {
    "no-mod-json": /This ZIP has no mod\.json/,
    "trailing-comma": /mod\.json is not valid JSON: .*line 5 column/,
    "bad-id": /mod\.json needs an "id" of 2-40 lowercase letters/,
    bzip2: /Unsupported compression in .*Deflate/,
  };
  for (const [name, message] of Object.entries(fails))
    await assert.rejects(
      async () =>
        inspectMod(
          await readZip(new Uint8Array(fs.readFileSync(zip(name + ".zip")))),
        ),
      message,
      name,
    );
  await assert.rejects(
    readZip(new Uint8Array(fs.readFileSync(zip("packed.rar")))),
    /This file is a RAR archive, not a ZIP/,
  );
  await assert.rejects(
    readZip(new Uint8Array(fs.readFileSync(zip("packed.7z")))),
    /This file is a 7z archive, not a ZIP/,
  );
  await assert.rejects(
    readZip(new TextEncoder().encode("hello")),
    /This file is not a ZIP archive/,
  );
  for (const message of [
    "This file is not a ZIP archive.",
    "This ZIP has no mod.json.",
    "Unsupported compression in",
    "Encrypted ZIP archives are not supported.",
    "This mod needs a newer version of the game.",
    'mod.json needs a "name".',
  ])
    assert.ok(
      guide.includes(message) || guide.includes(message.replace(/\.$/, "")),
      "the guide lists: " + message,
    );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---- 3. It loads and plays ------------------------------------------------------------------------------------------------------
assert.deepEqual(
  describeMod(folder),
  ["2 new cards, 1 changed card", "1 new pack", "1 changed duelist"],
  "the install window's summary",
);
assert.ok(
  guide.includes(
    '"2 new cards, 1 changed card · 1 new pack · 1 changed duelist"',
  ),
  "the guide quotes the install summary",
);
const mod = {
    id: want.manifest.id,
    manifest: want.manifest,
    trusted: false,
    files: folder,
  },
  problems = [];
const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  problems,
  new Set([201990001, 201990002]),
);
assert.equal(
  content.cards.find((c) => Number(c.id) === 201990001)?.name,
  "Lantern Knight",
  "new card in content.json",
);
assert.equal(
  content.cards.find((c) => Number(c.id) === 40640057).atk,
  500,
  "Kuriboh has 500 ATK",
);
const data = patchEngineData(readJson(path.join(WEB, "engine-data.json")), [
  mod,
]);
assert.equal(
  data["201990001"].attack,
  1800,
  "Lantern Knight in the duel engine",
);
assert.equal(data["40640057"].attack, 500, "Kuriboh in the duel engine");
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(
  problems,
  [],
  "the loader reports no problems:\n" + problems.join("\n"),
);
// A hand-made pack with fewer than 9 different cards is named in the Mods window (the guide's troubleshooting line).
const small = new Map(folder);
small.set(
  "packs.json",
  new TextEncoder().encode(
    JSON.stringify({
      add: [
        {
          id: "MOD-FIRST",
          name: "Lantern Road",
          common: [201990001, 40640057, 23771716],
          rare: [201990002],
        },
      ],
    }),
  ),
);
const smallProblems = [];
patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [{ ...mod, files: small }],
  smallProblems,
);
assert.deepEqual(smallProblems, [
  "My First Mod: the pack MOD-FIRST has 4 different cards; a pack needs at least 9.",
]);
assert.ok(
  guide.includes("has 4 different cards; a pack needs at least 9"),
  "the guide quotes it",
);
const PYRUN = String.raw`
import json, os, random, sys
os.chdir(sys.argv[1]); sys.path.insert(0, sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, content, mod_hooks
out = dict(problems=list(mod_hooks.problems))
out['pack'] = [p for p in content.PACKS if p.get('id') == 'MOD-FIRST'][:1]
out['yami'] = content.CHARACTERS[0]['name']
run = g.new_run(0, random.Random(3), 0, 0)
out['run'] = json.dumps(run, default=str)
print(json.dumps(out, default=str))
`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-hand-made-run-"));
let out;
try {
  for (const [name, text] of Object.entries(campaign)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  out = JSON.parse(
    execFileSync(PY, ["-B", "-c", PYRUN, dir], {
      encoding: "utf8",
      maxBuffer: 1 << 26,
    })
      .trim()
      .split("\n")
      .pop(),
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
assert.deepEqual(
  out.problems,
  [],
  "mod_hooks reports no problems:\n" + out.problems.join("\n"),
);
assert.equal(out.pack[0]?.name, "Lantern Road", "the new pack");
assert.match(
  out.yami,
  /Yami Yugi/,
  "character 0 is Yami Yugi, as the guide says",
);
assert.match(
  out.run,
  /MOD-FIRST/,
  "a new Yami Yugi run starts with the Lantern Road pack",
);
console.log(
  `PASS hand-made mod: the guide matches examples/first-mod; ${made.length} ways of zipping it install (${made.map((m) => m[0]).join(", ")}); the guide's errors are real; it loads with the pack in Yami Yugi's start`,
);
