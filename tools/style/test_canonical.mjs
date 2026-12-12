// Self-test for canonical_js.mjs: renames and named constants compare equal; public renames, captures and real
// changes do not. Run: node tools/style/test_canonical.mjs (exit 1 on a wrong result).
import { canonicalJs } from './canonical_js.mjs';
import { createRequire } from 'node:module';
const { transformSync } = createRequire(import.meta.url)('esbuild');
const m = s =>
  transformSync(canonicalJs(s), {
    loader: 'js',
    minifyWhitespace: true,
    minifySyntax: true,
    legalComments: 'none',
    charset: 'utf8'
  }).code;
const cases = [
  // [name, expected, before, after]
  [
    'local rename',
    'SAME',
    'export function f(t){const r=t*2;return r}',
    'export function f(cardType){const doubled=cardType*2;return doubled}'
  ],
  [
    'private top rename (module)',
    'SAME',
    'function helper(a){return a+1}\nexport const g=b=>helper(b);',
    'function addOne(a){return a+1}\nexport const g=b=>addOne(b);'
  ],
  [
    'named number',
    'SAME',
    'export function f(x){return x&64}',
    'const EXTRA_DECK = 64;\nexport function f(x){return x&EXTRA_DECK}'
  ],
  ['named negative', 'SAME', 'export const f=x=>x>-1', 'const NONE = -1;\nexport const f=x=>x>NONE'],
  [
    'named string twice',
    'SAME',
    "export function f(){return [g('ygo-key'),h('ygo-key')]}",
    "const KEY = 'ygo-key';\nexport function f(){return [g(KEY),h(KEY)]}"
  ],
  [
    'two constants one statement',
    'SAME',
    'export const f=x=>x*5+3',
    'const A = 5, B = 3, keep = {};\nexport const f=x=>x*A+B; export {keep}'
      .replace(', keep = {}', '')
      .replace(' export {keep}', '')
  ],
  ['shorthand use', 'SAME', 'export const f=v=>({v})', 'export const f=value=>({v: value})'],
  ['shorthand use 2', 'SAME', 'export const f=value=>({v: value})', 'export const f=v=>({v})'],
  [
    'destructure rename',
    'SAME',
    'export const f=o=>{const {a}=o;return a}',
    'export const f=o=>{const {a: alpha}=o;return alpha}'
  ],
  [
    'import local rename',
    'SAME',
    "import {a} from './x.js';export const f=()=>a()",
    "import {a as load} from './x.js';export const f=()=>load()"
  ],
  [
    'constant before privates',
    'SAME',
    'const helper = x => x + 1;\nexport const f = y => helper(y) & 64;',
    'const EXTRA_DECK = 64;\nconst addOne = x => x + 1;\nexport const f = y => addOne(y) & EXTRA_DECK;'
  ],
  [
    'constant value changed',
    'DIFF',
    'const helper = x => x + 1;\nexport const f = y => helper(y) & 64;',
    'const EXTRA_DECK = 32;\nconst addOne = x => x + 1;\nexport const f = y => addOne(y) & EXTRA_DECK;'
  ],
  [
    'arithmetic constant',
    'SAME',
    'export const f = size => size > 8 * 1024 * 1024;',
    'const MAX_BYTES = 8 * 1024 * 1024;\nexport const f = size => size > MAX_BYTES;'
  ],
  [
    'arithmetic constant changes grouping',
    'DIFF',
    'export const f = count => count * 60 * 1000;',
    'const MINUTE = 60 * 1000;\nexport const f = count => count * 2 * MINUTE;'
  ],
  [
    'constant reading another name',
    'DIFF',
    'export const f = (n, k) => n * k;',
    'const scale = 2;\nexport const f = (n, k) => n * (k * scale);'
  ],
  ['export rename', 'DIFF', 'export function helper(a){return a+1}', 'export function addOne(a){return a+1}'],
  ['export specifier rename', 'DIFF', 'function a(){}export {a}', 'function b(){}export {b}'],
  ['export specifier keep name', 'SAME', 'function a(){}export {a}', 'function b(){}export {b as a}'],
  ['script global rename', 'DIFF', 'function helper(a){return a+1}', 'function addOne(a){return a+1}'],
  [
    'capture',
    'DIFF',
    'let items=[1];export function f(list){const n=list.length;return ()=>items.length+n}',
    'let items=[1];export function f(list){const items=list.length;return ()=>items.length+items}'
  ],
  ['shadow param', 'DIFF', 'export const f=(a,b)=>a+b', 'export const f=(a,b)=>a+a'],
  ['real change', 'DIFF', 'export function f(x){return x&64}', 'export function f(x){return x&32}'],
  ['constant used before', 'DIFF', 'export const v = 5*2;', 'export const v = N*2; const N = 5;'],
  ['property not renamed', 'DIFF', 'export const f=o=>o.cardType', 'export const f=o=>o.type'],
  [
    'label',
    'SAME',
    'export function f(x){outer: for(const i of x){for(const j of i){if(j)break outer}}}',
    'export function f(rows){outer: for(const row of rows){for(const cell of row){if(cell)break outer}}}'
  ],
  [
    'class',
    'SAME',
    'export class A{m(x){const y=x;return y}}',
    'export class A{m(value){const copy=value;return copy}}'
  ],
  [
    'var hoist',
    'SAME',
    'export function f(){g();function g(){var t=1;return t}}',
    'export function f(){run();function run(){var total=1;return total}}'
  ],
  [
    'catch',
    'SAME',
    'export function f(){try{x()}catch(e){return e.message}}',
    'export function f(){try{x()}catch(error){return error.message}}'
  ]
];
let bad = 0;
for (const [name, expected, a, b] of cases) {
  let got;
  try {
    got = m(a) === m(b) ? 'SAME' : 'DIFF';
  } catch (e) {
    got = 'ERROR ' + e.message;
  }
  if (got !== expected) bad++;
  console.log(got === expected ? 'ok  ' : 'FAIL', name.padEnd(28), got);
}
console.log(bad ? `${bad} wrong` : 'all as expected');
process.exit(bad ? 1 : 0);
