// A trusted mod's own Python commands (mod_hooks.command, user 2026-12-11, for game modes like nguyendu's TCG Expansion):
// command('mod:<id>:<name>', value) runs dispatch(name, value, save) in the mod's code/python/commands.py, with a save
// file of its own (saves/mod-<id>.json) that is persisted like the game's own save files. Untrusted mods, mods without
// commands.py and failing commands answer {"error"}; nothing of the game's save is handed over or changed.
//   runtime/ai/node.exe tools/tests/test_mod_commands.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const { patchCampaign } = await import("../../android/web/mod-merge.js");
const enc = new TextEncoder();

const COMMANDS = `
# A tiny "Locals Gauntlet": tables climbed, kept in the mod's own save; the tables come from the mod's own data.
import json
from pathlib import Path
TABLES = json.loads((Path(__file__).parent / 'data' / 'tables.json').read_text(encoding='utf8'))

def dispatch(name, value, save):
    if name == 'tables':
        return TABLES
    state = save.read({'table': 1, 'wins': 0})
    if name == 'state':
        return state
    if name == 'win':
        state['wins'] += 1
        state['table'] += int(value.get('tables', 1))
        save.write(state)
        return state
    if name == 'boom':
        raise RuntimeError('kaboom')
    if name == 'huge':
        save.write({'x': 'y' * 3_000_000})
    return {'error': 'unknown command ' + name}
`;
const mod = (id, trusted, extra = {}) => ({
  id,
  trusted,
  manifest: { format: 1, id, name: id.toUpperCase(), version: "1.0.0" },
  files: new Map(
    Object.entries({
      "mod.json": "{}",
      "code/python/commands.py": COMMANDS,
      "code/python/data/tables.json": JSON.stringify([
        { table: 1, name: "Starter Deck Kaiba" },
      ]),
      ...extra,
    }).map(([k, v]) => [k, enc.encode(v)]),
  ),
});
const mods = [
  mod("tcg-test", true),
  mod("sneaky", false),
  { ...mod("nocmd", true), files: new Map([["mod.json", enc.encode("{}")]]) },
];
const base = JSON.parse(
  fs.readFileSync(path.join(WEB, "campaign-files.json"), "utf8"),
);
for (const name of [
  "game/mod_hooks.py",
  "game/storage.py",
  "mobile_backend.py",
])
  base[name] = fs.readFileSync(
    path.join(
      ROOT,
      name === "mobile_backend.py" ? "android/mobile_backend.py" : name,
    ),
    "utf8",
  );
const campaign = patchCampaign({ ...base }, mods, []);
assert.ok(
  campaign["mods/m_tcg_test/commands.py"],
  "a trusted mod's commands.py reaches Python",
);
assert.ok(
  campaign["mods/m_tcg_test/data/tables.json"],
  "and the data it reads",
);
assert.ok(
  !campaign["mods/m_sneaky/commands.py"],
  "an untrusted mod's Python never does",
);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-cmd-"));
const write = (files) => {
  for (const [name, text] of Object.entries(files)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
};
const py = (script) =>
  JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      [
        "-B",
        "-c",
        `
import json,sys,os
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import storage
storage.ROOT.mkdir(parents=True,exist_ok=True)
${script}`,
        dir,
      ],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .trim()
      .split("\n")
      .pop(),
  );
let out;
try {
  write(campaign);
  out = py(`
import mobile_backend as b
call=lambda a,v=None:json.loads(b.dispatch(json.dumps({'action':a,'value':v})))
before={n:open(storage.ROOT/n,'rb').read().hex() for n in os.listdir(storage.ROOT)}
out={'tables':call('mod:tcg-test:tables'),'first':call('mod:tcg-test:state'),'win':call('mod:tcg-test:win',{'tables':2}),'again':call('mod:tcg-test:win',{}),
 'sneaky':call('mod:sneaky:state'),'nocmd':call('mod:nocmd:state'),'missing':call('mod:nobody:state'),
 'boom':call('mod:tcg-test:boom'),'huge':call('mod:tcg-test:huge')}
out['files']=sorted(n for n in os.listdir(storage.ROOT) if n.endswith('.json'))
out['saved']=storage.read(storage.ROOT/'mod-tcg-test.json')
out['others_unchanged']=all(open(storage.ROOT/n,'rb').read().hex()==h for n,h in before.items())
import mod_hooks;out['problems']=len(mod_hooks.problems)
print(json.dumps(out))`);
  // A start with the mod off: the game has no such command, and the mod's save file is left alone.
  write(patchCampaign({ ...base }, [], []));
  const off = py(`
import mobile_backend as b
r=json.loads(b.dispatch(json.dumps({'action':'mod:tcg-test:state'})))
print(json.dumps({'r':r,'kept':storage.read(storage.ROOT/'mod-tcg-test.json')}))`);
  out.off = off;
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

assert.deepEqual(
  out.tables.result,
  [{ table: 1, name: "Starter Deck Kaiba" }],
  "commands.py reads its own data files",
);
assert.deepEqual(out.first.result, { table: 1, wins: 0 });
assert.equal(out.first.persist, false, "reading does not save");
assert.deepEqual(out.win.result, { table: 3, wins: 1 });
assert.equal(out.win.persist, true, "a write saves");
assert.deepEqual(out.again.result, { table: 4, wins: 2 });
assert.deepEqual(
  out.saved,
  { table: 4, wins: 2 },
  "the mod save is saves/mod-<id>.json",
);
assert.ok(
  out.files.includes("mod-tcg-test.json"),
  "the page persists it with the other save files",
);
assert.match(out.sneaky.result.error, /no trusted mod/);
assert.match(out.nocmd.result.error, /no code\/python\/commands\.py/);
assert.match(out.missing.result.error, /no trusted mod/);
assert.match(out.boom.result.error, /boom failed \(kaboom\)/);
assert.match(out.huge.result.error, /at most 2 MB/);
assert.equal(
  out.problems,
  2,
  "the two failures are reported in the Mod Manager",
);
assert.equal(out.others_unchanged, true, "no other save file is touched");
assert.match(out.off.r.result.error, /no trusted mod/);
assert.deepEqual(
  out.off.kept,
  { table: 4, wins: 2 },
  "with the mod off its save stays as it was",
);
console.log(
  "PASS mod commands: mod:<id>:<name> runs a trusted mod's commands.py with its own save (saves/mod-<id>.json), refuses untrusted mods, reports failures, touches nothing else",
);
