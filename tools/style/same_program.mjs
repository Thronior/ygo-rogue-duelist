// Proves that a formatting change did not change the program (docs/STYLE_GUIDE.md section 8).
//
// For each file, the version at a git ref (HEAD by default) and the working copy are both minified with esbuild,
// which drops comments and whitespace and prints quotes and parentheses its own way. A pure formatting change gives
// byte-identical output. Python files go to same_program.py, which compares their syntax trees.
//
// Usage: node tools/style/same_program.mjs [--base <git ref>] <file> [<file> ...]
// Exit code 1 if any file differs or fails to parse.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const STYLE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(STYLE_DIR, '..', '..');

function parseArguments(argv) {
  const options = { base: 'HEAD', files: [], ignoreDocstrings: false };
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === '--base') options.base = argv[++index];
    else if (argv[index] === '--ignore-docstrings') options.ignoreDocstrings = true;
    else if (argv[index] === '--files-from') options.files.push(...readList(argv[++index]));
    else options.files.push(argv[index]);
  }
  return options;
}

function readList(listFile) {
  return fs.readFileSync(listFile, 'utf8').split(/\r?\n/).filter(Boolean);
}

function repoPath(file) {
  return path.relative(REPO_ROOT, path.resolve(file)).split(path.sep).join('/');
}

function readAtRef(ref, file) {
  return execFileSync('git', ['show', `${ref}:${repoPath(file)}`], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024
  });
}

function minify(source, file) {
  const loader = file.endsWith('.css') ? 'css' : 'js';
  // Identifiers are not renamed: esbuild picks short names from character frequencies, which quote changes shift.
  const code = transformSync(source, {
    loader,
    minifyWhitespace: true,
    minifySyntax: true,
    legalComments: 'none',
    charset: 'utf8'
  }).code;
  return loader === 'css' ? normalizeDeclarationSpacing(code) : code;
}

// esbuild keeps the spaces around `/`, `*` and `,` in ordinary CSS values (`1fr / 2fr`, `var(--n) * 15%`), where
// they mean nothing. They are dropped on both sides, outside strings and outside custom properties (`--name:`),
// whose value is compared exactly.
function normalizeDeclarationSpacing(css) {
  // `@supports (overlay: auto)` and `@media (min-width: 1px)` mean the same without the space.
  const preludes = css.replace(/@(?:supports|media|container)[^{]*/g, prelude => prelude.replace(/:\s+/g, ':'));
  return preludes.replace(/\{([^{}]*)\}/g, (_, block) => {
    const declarations = block.split(';').map(declaration => {
      if (/^\s*--/.test(declaration)) return declaration;
      return declaration
        .split(/("[^"]*"|'[^']*')/)
        .map((part, index) => (index % 2 ? part : part.replace(/\s*([/*,])\s*/g, '$1')))
        .join('');
    });
    return `{${declarations.join(';')}}`;
  });
}

function firstDifference(before, after) {
  let index = 0;
  while (index < before.length && before[index] === after[index]) index++;
  const start = Math.max(0, index - 80);
  return `\n    before: ${before.slice(start, index + 80)}\n    after:  ${after.slice(start, index + 80)}`;
}

function checkScriptOrStyle(base, file) {
  const before = minify(readAtRef(base, file), file);
  const after = minify(fs.readFileSync(file, 'utf8'), file);
  return before === after ? null : `program changed${firstDifference(before, after)}`;
}

function checkPython(base, files, ignoreDocstrings) {
  if (!files.length) return 0;
  const python = path.join(STYLE_DIR, '.venv', 'Scripts', 'python.exe');
  const listFile = path.join(os.tmpdir(), `same-program-${process.pid}.txt`);
  fs.writeFileSync(listFile, files.join('\n'));
  const result = spawnSync(
    python,
    [
      path.join(STYLE_DIR, 'same_program.py'),
      '--base',
      base,
      '--files-from',
      listFile,
      ...(ignoreDocstrings ? ['--ignore-docstrings'] : [])
    ],
    {
      cwd: REPO_ROOT,
      stdio: 'inherit'
    }
  );
  return result.status ?? 1;
}

const { base, files, ignoreDocstrings } = parseArguments(process.argv.slice(2));
const pythonFiles = files.filter(file => file.endsWith('.py'));
let failures = 0;
for (const file of files.filter(name => !name.endsWith('.py'))) {
  let problem;
  try {
    problem = checkScriptOrStyle(base, file);
  } catch (error) {
    problem = `could not check: ${error.message.split('\n')[0]}`;
  }
  if (problem) {
    failures++;
    console.log(`DIFFERENT ${repoPath(file)}: ${problem}`);
  }
}
const pythonStatus = checkPython(base, pythonFiles, ignoreDocstrings);
const checked = files.length - pythonFiles.length;
console.log(`${checked - failures}/${checked} JS/CSS files are the same program`);
process.exit(failures || pythonStatus ? 1 : 0);
