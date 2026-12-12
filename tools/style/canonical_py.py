"""Rewrites a Python syntax tree so that a hand clean-up that only renames local names or names a literal compares equal
to the code before it (docs/STYLE_GUIDE.md section 8, step 3). Used by same_program.py --renames; developer tool only.

Local names of functions, lambdas and comprehensions are renamed to neutral names from the position of their scope and
the order they first appear in. These keep their names, so renaming one still shows up as a change:
- parameters (callers may pass them by keyword),
- module-level and class-level names (a mod may import or read them),
- names declared global, attributes, and every name the file does not bind.
A function that calls locals(), vars(), eval() or exec() keeps all its names, because they can be looked up by text.

A module-level UPPER_CASE name set once to a plain number, string, boolean or None, or to arithmetic on plain numbers
only (CHUNK_BYTES = 8 * 1024 * 1024), is written into each place that reads it and its assignment dropped, so naming a magic number compares equal. Only for names the version before the
clean-up did not have (an existing module name may be imported by a mod and must stay), and only when the
assignment comes before every read in the source.
"""

import ast
import copy
import re

CONSTANT_NAME = re.compile(r"^[A-Z][A-Z0-9_]*$")
TEXT_LOOKUPS = {"locals", "vars", "eval", "exec"}
FUNCTION_NODES = (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)
COMPREHENSIONS = (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)


def module_names(tree: ast.Module) -> set[str]:
    """Every name bound at module level (assignments, defs, classes, imports, loop and with targets)."""
    names = set()
    for statement in tree.body:
        for node in ast.walk(statement):
            if isinstance(node, (*FUNCTION_NODES, ast.ClassDef)) and node is not statement:
                continue
            if isinstance(node, ast.Name) and isinstance(node.ctx, (ast.Store, ast.Del)):
                names.add(node.id)
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                names.add(node.name)
            elif isinstance(node, ast.alias):
                names.add(node.asname or node.name.split(".")[0])
    return names


# Operators a constant made of number arithmetic may use.
NUMBER_OPERATORS = (
    ast.Add,
    ast.Sub,
    ast.Mult,
    ast.Div,
    ast.FloorDiv,
    ast.Mod,
    ast.Pow,
    ast.LShift,
    ast.RShift,
    ast.BitOr,
    ast.BitAnd,
    ast.BitXor,
)


def number_arithmetic(node) -> bool:
    """Whether a node is a number (not a bool), or minus or arithmetic applied only to numbers."""
    if isinstance(node, ast.Constant):
        return isinstance(node.value, (int, float)) and not isinstance(node.value, bool)
    if isinstance(node, ast.UnaryOp):
        return isinstance(node.op, ast.USub) and number_arithmetic(node.operand)
    if isinstance(node, ast.BinOp):
        return isinstance(node.op, NUMBER_OPERATORS) and number_arithmetic(node.left) and number_arithmetic(node.right)
    return False


class Scope:
    def __init__(self, kind, node, parent, serial):
        self.kind = kind  # 'module', 'class', 'function', 'comprehension'
        self.node, self.parent, self.serial = node, parent, serial
        self.bound: dict[str, tuple] = {}  # name -> position it is first bound at
        self.parameters: set[str] = set()
        self.globals: set[str] = set()
        self.nonlocals: set[str] = set()
        self.fixed: set[str] = set()  # bound names that keep their name (dotted imports)
        self.text_lookup = False
        self.renames: dict[str, str] = {}

    def bind(self, name, node):
        position = (getattr(node, "lineno", 0), getattr(node, "col_offset", 0))
        if name not in self.bound or position < self.bound[name]:
            self.bound[name] = position


class Canonicalizer:
    def __init__(self, tree: ast.Module):
        self.tree = tree
        self.scopes: dict[int, Scope] = {}  # id(node) -> scope it opens
        self.serial = 0

    def new_scope(self, kind, node, parent):
        scope = Scope(kind, node, parent, self.serial)
        self.serial += 1
        self.scopes[id(node)] = scope
        return scope

    # Pass 1: find every scope and what it binds.
    def collect(self, node, scope):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            scope.bind(node.name, node)
            for decorator in node.decorator_list:
                self.collect(decorator, scope)
            if isinstance(node, ast.ClassDef):
                for part in (*node.bases, *node.keywords):
                    self.collect(part, scope)
                inner = self.new_scope("class", node, scope)
                for statement in node.body:
                    self.collect(statement, inner)
                return
            self.collect_function(node, scope)
            return
        if isinstance(node, ast.Lambda):
            self.collect_function(node, scope)
            return
        if isinstance(node, COMPREHENSIONS):
            self.collect(node.generators[0].iter, scope)
            inner = self.new_scope("comprehension", node, scope)
            for index, generator in enumerate(node.generators):
                self.collect(generator.target, inner)
                if index:
                    self.collect(generator.iter, inner)
                for condition in generator.ifs:
                    self.collect(condition, inner)
            for part in ("elt", "key", "value"):
                if hasattr(node, part):
                    self.collect(getattr(node, part), inner)
            return
        if isinstance(node, ast.Name) and isinstance(node.ctx, (ast.Store, ast.Del)):
            scope.bind(node.id, node)
        elif isinstance(node, ast.NamedExpr):
            target = scope
            while target.kind == "comprehension":
                target = target.parent
            target.bind(node.target.id, node.target)
            self.collect(node.value, scope)
            return
        elif isinstance(node, ast.alias):
            name = node.asname or node.name.split(".")[0]
            scope.bind(name, node)
            if not node.asname and "." in node.name:
                scope.fixed.add(name)
        elif isinstance(node, ast.ExceptHandler) and node.name:
            scope.bind(node.name, node)
        elif isinstance(node, ast.Global):
            scope.globals.update(node.names)
        elif isinstance(node, ast.Nonlocal):
            scope.nonlocals.update(node.names)
        elif isinstance(node, (ast.MatchAs, ast.MatchStar)) and node.name:
            scope.bind(node.name, node)
        elif isinstance(node, ast.MatchMapping) and node.rest:
            scope.bind(node.rest, node)
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in TEXT_LOOKUPS:
            scope.text_lookup = True
        elif type(node).__name__ in ("TypeAlias", "TypeVar", "ParamSpec", "TypeVarTuple"):
            raise ValueError("uses type parameters")
        for child in ast.iter_child_nodes(node):
            self.collect(child, scope)

    def collect_function(self, node, scope):
        arguments = node.args
        for default in (*arguments.defaults, *[d for d in arguments.kw_defaults if d]):
            self.collect(default, scope)
        if not isinstance(node, ast.Lambda) and node.returns:
            self.collect(node.returns, scope)
        inner = self.new_scope("function", node, scope)
        for argument in (
            *arguments.posonlyargs,
            *arguments.args,
            arguments.vararg,
            *arguments.kwonlyargs,
            arguments.kwarg,
        ):
            if argument:
                inner.parameters.add(argument.arg)
                inner.bind(argument.arg, argument)
                if argument.annotation:
                    self.collect(argument.annotation, scope)
        for statement in node.body if isinstance(node.body, list) else [node.body]:
            self.collect(statement, inner)

    def plan_renames(self):
        for scope in self.scopes.values():
            if scope.kind not in ("function", "comprehension") or scope.text_lookup:
                continue
            renamable = [
                (position, name)
                for name, position in scope.bound.items()
                if name not in scope.parameters | scope.globals | scope.nonlocals | scope.fixed
            ]
            for order, (_, name) in enumerate(sorted(renamable)):
                scope.renames[name] = f"_c{scope.serial}_{order}"

    def resolve(self, scope, name):
        """The new name `name` gets when read or written in `scope`, or None when it keeps its name."""
        start = scope
        while scope:
            if name in scope.globals:
                return None
            if scope.kind == "module":
                return None
            if scope.kind == "class" and scope is not start:
                scope = scope.parent  # a class body's names are not visible inside its methods
                continue
            if name in scope.nonlocals:
                scope = scope.parent
                continue
            if name in scope.bound:
                return scope.renames.get(name)
            scope = scope.parent
        return None

    # Pass 2: rename.
    def rename(self, node, scope):
        inner = self.scopes.get(id(node), scope)
        if isinstance(node, ast.Name):
            node.id = self.resolve(scope, node.id) or node.id
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            node.name = self.resolve(scope, node.name) or node.name
        elif isinstance(node, ast.alias):
            local = node.asname or node.name.split(".")[0]
            new = self.resolve(scope, local)
            if new:
                node.asname = new
        elif isinstance(node, ast.ExceptHandler) and node.name:
            node.name = self.resolve(scope, node.name) or node.name
        elif isinstance(node, ast.Nonlocal):
            node.names = [self.resolve(scope, name) or name for name in node.names]
        elif isinstance(node, (ast.MatchAs, ast.MatchStar)) and node.name:
            node.name = self.resolve(scope, node.name) or node.name
        elif isinstance(node, ast.MatchMapping) and node.rest:
            node.rest = self.resolve(scope, node.rest) or node.rest
        self.rename_children(node, scope, inner)

    def rename_children(self, node, scope, inner):
        if inner is scope:
            for child in ast.iter_child_nodes(node):
                self.rename(child, scope)
            return
        # The parts of a scope-opening node that run in the enclosing scope.
        outside = set()
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)):
            arguments = node.args
            outside.update(id(d) for d in (*arguments.defaults, *arguments.kw_defaults) if d)
            outside.update(id(d) for d in getattr(node, "decorator_list", []))
            if getattr(node, "returns", None):
                outside.add(id(node.returns))
            for argument in (
                *arguments.posonlyargs,
                *arguments.args,
                arguments.vararg,
                *arguments.kwonlyargs,
                arguments.kwarg,
            ):
                if argument and argument.annotation:
                    outside.add(id(argument.annotation))
        elif isinstance(node, ast.ClassDef):
            outside.update(id(d) for d in (*node.decorator_list, *node.bases, *node.keywords))
        elif isinstance(node, COMPREHENSIONS):
            outside.add(id(node.generators[0].iter))
        for child in ast.iter_child_nodes(node):
            self.rename_part(child, outside, scope, inner)

    def rename_part(self, node, outside, scope, inner):
        if id(node) in outside:
            self.rename(node, scope)
            return
        if isinstance(node, (ast.arguments, ast.comprehension, ast.arg)):
            for child in ast.iter_child_nodes(node):
                self.rename_part(child, outside, scope, inner)
            return
        self.rename(node, inner)

    def inline_new_constants(self, old_names: set[str]):
        """Writes each new module constant into its reads and drops its assignment (see the module docstring)."""
        reads: dict[str, list] = {}
        stores: dict[str, int] = {}
        for node in ast.walk(self.tree):
            if isinstance(node, ast.Name):
                if isinstance(node.ctx, ast.Load):
                    reads.setdefault(node.id, []).append(node)
                else:
                    stores[node.id] = stores.get(node.id, 0) + 1
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                stores[node.name] = stores.get(node.name, 0) + 1
            elif isinstance(node, ast.arg):
                stores[node.arg] = stores.get(node.arg, 0) + 1
            elif isinstance(node, ast.alias):
                local = node.asname or node.name.split(".")[0]
                stores[local] = stores.get(local, 0) + 1
            elif isinstance(node, (ast.Global, ast.Nonlocal)):
                for name in node.names:
                    stores[name] = stores.get(name, 0) + 2
        kept = []
        for statement in self.tree.body:
            value = statement.value if isinstance(statement, ast.Assign) else None
            name = (
                statement.targets[0].id
                if value and len(statement.targets) == 1 and isinstance(statement.targets[0], ast.Name)
                else None
            )
            literal = value if isinstance(value, ast.Constant) and not isinstance(value.value, bytes) else None
            if isinstance(value, (ast.UnaryOp, ast.BinOp)) and number_arithmetic(value):
                literal = value
            usable = (
                name
                and literal is not None
                and CONSTANT_NAME.match(name)
                and name not in old_names
                and stores.get(name) == 1
                and all(
                    (read.lineno, read.col_offset) > (statement.end_lineno, statement.end_col_offset)
                    for read in reads.get(name, [])
                )
            )
            if not usable:
                kept.append(statement)
                continue
            for read in reads.get(name, []):
                replacement = copy.deepcopy(literal)
                read.__class__ = replacement.__class__
                read.__dict__ = replacement.__dict__
        self.tree.body = kept or [ast.Pass()]


def canonical_tree(tree: ast.Module, old_names: set[str]) -> ast.Module:
    """Renames locals to neutral names and inlines new module constants, in place; returns the tree."""
    canonicalizer = Canonicalizer(tree)
    canonicalizer.inline_new_constants(old_names)
    module = canonicalizer.new_scope("module", tree, None)
    for statement in tree.body:
        canonicalizer.collect(statement, module)
    canonicalizer.plan_renames()
    for statement in tree.body:
        canonicalizer.rename(statement, module)
    return tree
