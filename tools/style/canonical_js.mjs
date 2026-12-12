// Rewrites a JavaScript file so that a hand clean-up that only renames local names or names a literal compares equal
// to the code before it (docs/STYLE_GUIDE.md section 8, step 3). Used by same_program.mjs --renames; developer tool only.
//
// Every name the file declares and that nothing outside the file can see (locals, parameters, and in an ES module its
// private top-level names) is renamed to a neutral name from the position of its scope and its declaration order, so
// two versions that differ only in what those names are called give the same text. Names others can see keep their
// names, so renaming one still shows up as a change: exported names, a classic script's top-level names (globals that
// other scripts and mods use), property names, labels and every name the file does not declare.
//
// A `const` set to a plain number, string, boolean or null (`const BOSS_EVERY_N_DUELS = 5`), or to arithmetic on plain
// numbers only (`const CHUNK_BYTES = 8 * 1024 * 1024`, inlined in brackets, which esbuild drops again where they change
// nothing), is written into each place that reads it and its declaration dropped, so naming a magic number compares
// equal too. Only when the declaration
// comes before every read in the source, so the inlined copy cannot hide a read before the constant exists.
//
// A file that uses `with` or calls `eval` directly is refused: names there can be looked up by text at runtime.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
// Operators a constant made of number arithmetic may use (no `+` on strings: only number literals are allowed).
const NUMBER_OPERATORS = new Set(['+', '-', '*', '/', '%', '**', '<<', '>>', '>>>', '|', '&', '^']);
const acornPlugin = await import(pathToFileURL(require.resolve('prettier/plugins/acorn')).href);
const parser = (acornPlugin.parsers || acornPlugin.default.parsers).acorn;

// Keys of an ESTree node that are not child nodes (a Literal's value is skipped because it is not a node).
const NOT_CHILDREN = new Set(['type', 'start', 'end', 'range', 'loc', 'comments', 'extra']);

function children(node) {
  const out = [];
  for (const key of Object.keys(node)) {
    if (NOT_CHILDREN.has(key)) continue;
    const value = node[key];
    if (Array.isArray(value)) for (const item of value) item && typeof item.type === 'string' && out.push(item);
    else if (value && typeof value.type === 'string') out.push(value);
  }
  return out;
}

class Scope {
  constructor(kind, parent, serial) {
    this.kind = kind; // 'module', 'script', 'function', 'block', 'name' (a function or class expression's own name)
    this.parent = parent;
    this.serial = serial;
    this.variables = new Map();
  }
  // The scope `var` declarations go to.
  get varScope() {
    let scope = this;
    while (scope.kind === 'block' || scope.kind === 'name') scope = scope.parent;
    return scope;
  }
}

// Names bound by a declaration pattern (`a`, `{ a, b: [c] }`, `...rest`, `x = 1`).
function patternNames(pattern, out = []) {
  if (!pattern) return out;
  if (pattern.type === 'Identifier') out.push(pattern);
  else if (pattern.type === 'ObjectPattern')
    for (const property of pattern.properties)
      patternNames(property.type === 'RestElement' ? property.argument : property.value, out);
  else if (pattern.type === 'ArrayPattern') for (const element of pattern.elements) patternNames(element, out);
  else if (pattern.type === 'RestElement') patternNames(pattern.argument, out);
  else if (pattern.type === 'AssignmentPattern') patternNames(pattern.left, out);
  return out;
}

const isFunction = node =>
  node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression';

// Returns the canonical text of `source`, or throws when the file cannot be checked this way.
export function canonicalJs(source) {
  const program = parser.parse(source, {});
  const isModule = program.body.some(node => /^(Import|Export)/.test(node.type));
  const scopes = new Map(); // node -> scope it opens
  const definitions = new Set(); // Identifier nodes that declare a name
  let serial = 0;
  const root = new Scope(isModule ? 'module' : 'script', null, serial++);
  const variables = [];

  function declare(scope, identifier, info = {}) {
    definitions.add(identifier);
    let variable = scope.variables.get(identifier.name);
    if (!variable) {
      variable = {
        name: identifier.name,
        scope,
        order: scope.variables.size,
        definitions: [],
        references: [],
        ...info
      };
      scope.variables.set(identifier.name, variable);
      variables.push(variable);
    } else Object.assign(variable, { constant: null });
    variable.definitions.push(identifier);
    return variable;
  }

  // Pass 1: open scopes and declare every name, so hoisted names are known before they are read.
  function collect(node, scope, parent) {
    if (node.type === 'WithStatement') throw new Error('uses `with`');
    let inner = scope;
    if (isFunction(node)) {
      if (node.type === 'FunctionDeclaration' && node.id) declare(scope, node.id);
      if (node.type === 'FunctionExpression' && node.id) {
        inner = new Scope('name', inner, serial++);
        declare(inner, node.id);
      }
      inner = new Scope('function', inner, serial++);
      scopes.set(node, inner);
      for (const parameter of node.params) for (const id of patternNames(parameter)) declare(inner, id);
    } else if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      if (node.type === 'ClassDeclaration' && node.id) declare(scope, node.id);
      if (node.type === 'ClassExpression' && node.id) {
        inner = new Scope('name', inner, serial++);
        scopes.set(node, inner);
        declare(inner, node.id);
      }
    } else if (node.type === 'StaticBlock') {
      inner = new Scope('function', scope, serial++);
      scopes.set(node, inner);
    } else if (node.type === 'BlockStatement' && !(parent && isFunction(parent))) {
      inner = new Scope('block', scope, serial++);
      scopes.set(node, inner);
    } else if (/^For(In|Of)?Statement$/.test(node.type) || node.type === 'SwitchStatement') {
      inner = new Scope('block', scope, serial++);
      scopes.set(node, inner);
    } else if (node.type === 'CatchClause') {
      inner = new Scope('block', scope, serial++);
      scopes.set(node, inner);
      for (const id of patternNames(node.param)) declare(inner, id);
    } else if (node.type === 'VariableDeclaration') {
      const target = node.kind === 'var' ? scope.varScope : scope;
      for (const declarator of node.declarations) {
        const ids = patternNames(declarator.id);
        for (const id of ids) {
          const variable = declare(target, id);
          const literal = declarator.init && plainLiteral(declarator.init);
          if (node.kind === 'const' && declarator.id.type === 'Identifier' && literal !== undefined)
            Object.assign(variable, { constant: literal, declaration: node, declarator });
        }
      }
    } else if (node.type === 'ImportDeclaration') {
      for (const specifier of node.specifiers) declare(root, specifier.local, { imported: specifier });
    }
    for (const child of children(node)) collect(child, inner, node);
  }

  // The source text a literal is inlined as, or undefined for anything else.
  function plainLiteral(node) {
    if (node.type === 'Literal' && !node.regex && node.bigint === undefined) return source.slice(node.start, node.end);
    return numberArithmetic(node) ? `(${source.slice(node.start, node.end)})` : undefined;
  }

  // Whether a node is a number literal, or minus, arithmetic or bit operators applied only to number literals.
  function numberArithmetic(node) {
    if (node.type === 'Literal') return typeof node.value === 'number';
    if (node.type === 'UnaryExpression') return node.operator === '-' && numberArithmetic(node.argument);
    if (node.type === 'BinaryExpression')
      return NUMBER_OPERATORS.has(node.operator) && numberArithmetic(node.left) && numberArithmetic(node.right);
    return false;
  }

  function resolve(scope, name) {
    for (let current = scope; current; current = current.parent) {
      const variable = current.variables.get(name);
      if (variable) return variable;
    }
    return null;
  }

  // Pass 2: tie each read or write of a name to the variable it means.
  function link(node, scope, parent, key) {
    const inner = scopes.get(node) || scope;
    if (node.type === 'Identifier' && !definitions.has(node) && isReference(node, parent, key)) {
      if (node.name === 'eval' && parent?.type === 'CallExpression' && parent.callee === node)
        throw new Error('calls eval');
      const variable = resolve(scope, node.name);
      if (variable) variable.references.push({ node, parent, key });
    }
    if (node.type === 'ExportNamedDeclaration' && node.declaration) {
      const declared = node.declaration.declarations
        ? node.declaration.declarations.flatMap(declarator => patternNames(declarator.id))
        : [node.declaration.id];
      for (const id of declared) resolve(root, id.name).exported = true;
    }
    for (const childKey of Object.keys(node)) {
      if (NOT_CHILDREN.has(childKey)) continue;
      const value = node[childKey];
      const list = Array.isArray(value) ? value : [value];
      for (const child of list) if (child && typeof child.type === 'string') link(child, inner, node, childKey);
    }
  }

  function isReference(node, parent, key) {
    if (!parent) return true;
    switch (parent.type) {
      case 'MemberExpression':
        return key !== 'property' || parent.computed;
      case 'Property':
      case 'MethodDefinition':
      case 'PropertyDefinition':
        return key !== 'key' || parent.computed;
      case 'LabeledStatement':
      case 'BreakStatement':
      case 'ContinueStatement':
        return key !== 'label';
      case 'MetaProperty':
        return false;
      case 'ImportSpecifier':
        return false;
      case 'ExportSpecifier':
        return key === 'local' && !parent.source;
      case 'ExportAllDeclaration':
        return false;
      default:
        return true;
    }
  }

  collect(program, root, null);
  link(program, root, null, null);

  const edits = [];
  const inlined = new Map(); // const statement -> its declarators that were written into their reads
  const replace = (start, end, text) => edits.push({ start, end, text });
  // Neutral names are numbered per scope over the names that get one, in declaration order: an inlined constant or a
  // name that keeps its own does not take a number, so adding a constant does not renumber the names after it.
  const numbered = new Map(); // scope -> how many of its names have a neutral name so far
  for (const variable of variables) {
    // Names other files see keep their names.
    if (variable.scope === root && (!isModule || variable.exported)) continue;
    const firstRead = Math.min(...variable.references.map(reference => reference.node.start));
    const inline =
      variable.constant !== undefined &&
      variable.constant !== null &&
      variable.definitions.length === 1 &&
      !variable.exported &&
      firstRead > variable.declaration.end &&
      variable.references.every(reference => reference.parent.type !== 'ExportSpecifier');
    let canonical = null;
    if (!inline) {
      const number = numbered.get(variable.scope) || 0;
      numbered.set(variable.scope, number + 1);
      canonical = `$$${variable.scope.serial}_${number}`;
    }
    const text = inline ? variable.constant : canonical;
    for (const { node, parent } of variable.references) {
      if (parent.type === 'Property' && parent.shorthand) replace(node.start, node.end, `${node.name}: ${text}`);
      else if (parent.type === 'ExportSpecifier' && parent.local.start === parent.exported.start)
        replace(node.start, node.end, `${text} as ${node.name}`);
      else replace(node.start, node.end, text);
    }
    if (inline) {
      if (!inlined.has(variable.declaration)) inlined.set(variable.declaration, new Set());
      inlined.get(variable.declaration).add(variable.declarator);
      continue;
    }
    for (const id of variable.definitions) {
      const owner = findShorthandOwner(program, id);
      if (owner?.type === 'Property') replace(id.start, id.end, `${id.name}: ${canonical}`);
      else if (owner?.type === 'ImportSpecifier') replace(id.start, id.end, `${id.name} as ${canonical}`);
      else replace(id.start, id.end, canonical);
    }
  }
  for (const [declaration, removed] of inlined) removeDeclarators(declaration, removed, replace);
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let text = source;
  let lastStart = Infinity;
  for (const edit of edits) {
    if (edit.end > lastStart) throw new Error(`overlapping edits at ${edit.start}`);
    text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
    lastStart = edit.start;
  }
  return text;
}

// Drops the inlined declarators of one `const` statement (the whole statement when none is left), with the commas.
function removeDeclarators(declaration, removed, replace) {
  const list = declaration.declarations;
  const kept = list.filter(declarator => !removed.has(declarator));
  if (!kept.length) return replace(declaration.start, declaration.end, ';');
  const lastKept = list.indexOf(kept.at(-1));
  list.forEach((declarator, index) => {
    if (removed.has(declarator) && index < lastKept) replace(declarator.start, list[index + 1].start, '');
  });
  if (lastKept < list.length - 1) replace(list[lastKept].end, list.at(-1).end, '');
}

// The Property (`{ a }`) or ImportSpecifier (`import { a }`) whose key and value are this one identifier, if any.
let shorthandIndex = null;
function findShorthandOwner(program, id) {
  if (!shorthandIndex || shorthandIndex.program !== program) {
    shorthandIndex = { program, owners: new Map() };
    const visit = node => {
      if (node.type === 'Property' && node.shorthand) shorthandIndex.owners.set(node.value.start, node);
      if (node.type === 'ImportSpecifier' && node.imported.start === node.local.start)
        shorthandIndex.owners.set(node.local.start, node);
      for (const child of children(node)) visit(child);
    };
    visit(program);
  }
  const owner = shorthandIndex.owners.get(id.start);
  // A shorthand default (`{ a = 1 }`) has an AssignmentPattern value; its key still starts where the name does.
  return owner;
}
