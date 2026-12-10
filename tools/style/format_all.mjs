// Formats every source file the style guide covers, then proves each one is the same program
// (docs/STYLE_GUIDE.md section 8). Re-run it after merging main into the branch.
//
// Usage: node tools/style/format_all.mjs [--check-only] [--base <git ref>] [--only <regex>]
//
// Not formatted: EDOPro's engine and card scripts (runtime/, edopro-source/), vendored libraries (vendor/, pyodide/),
// files that tools generate or parse by position (GENERATED below), patch-notes sheets (tools/patch_notes.py compares
// them with images) and folders that are never committed from this checkout (tools/deck-sim, docs/modding...).
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STYLE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(STYLE_DIR, '..', '..');

const INCLUDED = [
  /^android\/web\/[^/]+\.(js|mjs|css)$/,
  /^android\/web\/index\.html$/,
  /^android\/[^/]+\.(mjs|js)$/,
  /^tools\/.+\.(mjs|js|py)$/,
  /^multiplayer\/.+\.(mjs|js|py)$/,
  /^mod-maker\/.+\.(mjs|js|css|html|py)$/,
  /^[^/]+\.py$/
];

// Written by a tool (format the generator instead) or read by a tool at fixed text positions.
const GENERATED = new Set([
  'android/web/card-genres.js',
  'android/web/champion-cards.js',
  'android/web/collector-rules.js',
  'android/web/official-build.js',
  'android/web/replay-version.js',
  'android/web/system-strings.js'
]);

const EXCLUDED = [
  /(^|\/)node_modules\//,
  /^tools\/deck-sim\//,
  /^tools\/room-admin\//,
  /^tools\/style\/\.venv\//,
  /^docs\//,
  /(^|\/)vendor\//,
  /(^|\/)pyodide\//,
  /\.min\.(js|css)$/
];

function parseArguments(argv) {
  const options = { checkOnly: false, base: 'HEAD', only: null };
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === '--check-only') options.checkOnly = true;
    else if (argv[index] === '--base') options.base = argv[++index];
    else if (argv[index] === '--only') options.only = new RegExp(argv[++index]);
  }
  return options;
}

export function filesInScope() {
  const tracked = execFileSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n')
    .filter(Boolean);
  return tracked.filter(
    file =>
      INCLUDED.some(pattern => pattern.test(file)) &&
      !EXCLUDED.some(pattern => pattern.test(file)) &&
      !GENERATED.has(file) &&
      fs.existsSync(path.join(REPO_ROOT, file))
  );
}

function runInBatches(command, args, files) {
  const BATCH_SIZE = 40;
  for (let start = 0; start < files.length; start += BATCH_SIZE) {
    const result = spawnSync(command, [...args, ...files.slice(start, start + BATCH_SIZE)], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'ignore', 'inherit'],
      shell: false
    });
    if (result.status !== 0) throw new Error(`${path.basename(command)} failed on a batch starting at ${files[start]}`);
  }
}

function writeList(files) {
  const listFile = path.join(os.tmpdir(), `format-all-${process.pid}.txt`);
  fs.writeFileSync(listFile, files.join('\n'));
  return listFile;
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  const files = filesInScope().filter(file => !options.only || options.only.test(file));
  const pythonFiles = files.filter(file => file.endsWith('.py'));
  const webFiles = files.filter(file => !file.endsWith('.py'));
  console.log(`${webFiles.length} JS/CSS/HTML files and ${pythonFiles.length} Python files in scope`);
  if (!options.checkOnly) {
    const prettier = path.join(STYLE_DIR, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
    runInBatches(process.execPath, [prettier, '--config', path.join(STYLE_DIR, '.prettierrc.json'), '--write'], webFiles);
    const ruff = path.join(STYLE_DIR, '.venv', 'Scripts', 'ruff.exe');
    runInBatches(ruff, ['format', '--quiet', '--config', path.join(STYLE_DIR, 'ruff.toml')], pythonFiles);
  }
  const checked = webFiles.filter(file => !file.endsWith('.html'));
  const result = spawnSync(
    process.execPath,
    [path.join(STYLE_DIR, 'same_program.mjs'), '--base', options.base, '--files-from', writeList([...checked, ...pythonFiles])],
    { cwd: REPO_ROOT, stdio: 'inherit' }
  );
  process.exit(result.status ?? 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
