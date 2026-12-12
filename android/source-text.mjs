// Helpers for tests that read the game's source text (docs/STYLE_GUIDE.md section 8). The code is formatted with
// Prettier, so tests must not depend on spaces, line breaks, quote style or a semicolon before `}`.
// Not shipped: android/web/ is the game; this file sits beside the tests.

const IDENTIFIER_CHARACTER = /[A-Za-z0-9_$]/;

// One snippet character as a regex piece: a quote matches either quote, regex metacharacters are escaped.
function escapeCharacter(character) {
  if (character === "'" || character === '"') return `['"]`;
  return character.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

// A RegExp that matches `snippet` however Prettier laid it out: any whitespace between tokens, either quote
// character, and an optional `;` or `,` before a closing bracket. Parentheses Prettier may add are not covered
// (write those into the snippet).
export function looseCode(snippet, flags = '') {
  const characters = [...snippet.trim()];
  let pattern = '';
  for (let index = 0; index < characters.length; index++) {
    const character = characters[index];
    if (/\s/.test(character)) {
      while (index + 1 < characters.length && /\s/.test(characters[index + 1])) index++;
      const previous = characters[index - 1] ?? '';
      const next = characters[index + 1] ?? '';
      const betweenWords = IDENTIFIER_CHARACTER.test(previous) && IDENTIFIER_CHARACTER.test(next);
      pattern += betweenWords ? '\\s+' : '\\s*';
      continue;
    }
    if ('}])'.includes(character) && pattern) pattern += '[;,]?\\s*';
    pattern += escapeCharacter(character);
    const next = characters[index + 1];
    if (next === undefined || /\s/.test(next)) continue;
    const joinsWords = IDENTIFIER_CHARACTER.test(character) && IDENTIFIER_CHARACTER.test(next);
    if (!joinsWords) pattern += '\\s*';
  }
  return new RegExp(pattern, flags);
}

// True when `source` contains `snippet`, ignoring layout (see looseCode).
export function hasCode(source, snippet) {
  return looseCode(snippet).test(source);
}

// Skips a string, template or comment starting at `index`; returns the index after it, or -1 if none starts there.
function skipLiteral(source, index) {
  const character = source[index];
  if (character === '/' && source[index + 1] === '/') {
    const end = source.indexOf('\n', index);
    return end < 0 ? source.length : end;
  }
  if (character === '/' && source[index + 1] === '*') return source.indexOf('*/', index + 2) + 2;
  if (character !== "'" && character !== '"' && character !== '`') return -1;
  let position = index + 1;
  while (position < source.length && source[position] !== character) {
    if (source[position] === '\\') position++;
    else if (character === '`' && source[position] === '$' && source[position + 1] === '{') {
      position = matchingBrace(source, position + 1);
    }
    position++;
  }
  return position + 1;
}

// Index just after the `}` that closes the `{` at `openIndex`.
export function matchingBrace(source, openIndex) {
  let depth = 0;
  for (let index = openIndex; index < source.length; index++) {
    const skipped = skipLiteral(source, index);
    if (skipped >= 0) {
      index = skipped - 1;
      continue;
    }
    if (source[index] === '{') depth++;
    else if (source[index] === '}' && --depth === 0) return index;
  }
  throw new Error(`no closing brace for the one at ${openIndex}`);
}

// The full text of `function name(...) {...}` (also `async function`), from `function` to its closing brace.
export function functionSource(source, name) {
  const start = source.search(new RegExp(`(?:async\\s+)?function\\*?\\s+${name}\\s*\\(`));
  if (start < 0) throw new Error(`function ${name} not found`);
  const parameters = source.indexOf('(', start);
  let depth = 0;
  let index = parameters;
  for (; index < source.length; index++) {
    if (source[index] === '(') depth++;
    else if (source[index] === ')' && --depth === 0) break;
  }
  const body = source.indexOf('{', index);
  return source.slice(start, matchingBrace(source, body) + 1);
}

// The full statement `const|let name = ...;` for an arrow function or value, up to its top-level semicolon.
export function declarationSource(source, name) {
  const start = source.search(new RegExp(`(?:const|let|var)\\s+${name}\\s*=`));
  if (start < 0) throw new Error(`declaration ${name} not found`);
  let depth = 0;
  for (let index = start; index < source.length; index++) {
    const skipped = skipLiteral(source, index);
    if (skipped >= 0) {
      index = skipped - 1;
      continue;
    }
    const character = source[index];
    if ('{[('.includes(character)) depth++;
    else if ('}])'.includes(character)) depth--;
    else if (character === ';' && depth === 0) return source.slice(start, index + 1);
  }
  return source.slice(start);
}

// looseCode where NAME, NAME2 ... in the snippet stand for whatever the code calls a local (the same name at each
// repeat of one token), so a check still passes after a clean-up renames that local.
export function anyNameCode(snippet) {
  const names = [];
  return new RegExp(
    looseCode(snippet).source.replace(/NAME\d?/g, token => {
      if (names.includes(token)) return `\\${names.indexOf(token) + 1}`;
      names.push(token);
      return '(?<![\\w$])([A-Za-z_$][\\w$]*)';
    })
  );
}

// Whether the source contains the snippet, laid out in any way, with NAME tokens matching any local name (anyNameCode).
export function hasCodeAnyName(source, snippet) {
  return anyNameCode(snippet).test(source);
}
