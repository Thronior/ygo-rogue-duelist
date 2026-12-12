"""Proves that a formatting change did not change a Python file (docs/STYLE_GUIDE.md section 8).

Compares the syntax tree of each file at a git ref (HEAD by default) with the working copy. Docstrings are compared
after inspect.cleandoc, because the formatter may re-indent them.

--ignore-docstrings leaves docstrings out of the comparison, for a pass that only adds or rewrites explanations. Files
that read __doc__ are still compared with their docstrings (the module docstring is shown as argparse help).

--renames is for the hand clean-up: function locals get neutral names and new module constants set to a plain literal
are inlined before comparing (canonical_py.py), so renaming a local or naming a magic number compares equal.

Usage: python tools/style/same_program.py [--base <git ref>] [--ignore-docstrings] [--renames] <file.py> [<file.py> ...]
"""

import argparse
import ast
import inspect
import pathlib
import subprocess
import sys

from canonical_py import canonical_tree, module_names

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
DOCSTRING_OWNERS = (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)


def read_at_ref(ref: str, file: pathlib.Path) -> str:
    relative = file.resolve().relative_to(REPO_ROOT).as_posix()
    return subprocess.run(
        ["git", "show", f"{ref}:{relative}"], cwd=REPO_ROOT, capture_output=True, check=True
    ).stdout.decode("utf-8-sig")


def normalized_tree(source: str, ignore_docstrings: bool = False, old_names: set[str] | None = None) -> str:
    """The tree dump that is compared; with old_names (the module names before the clean-up), canonical names too."""
    tree = ast.parse(source)
    if old_names is not None:
        canonical_tree(tree, old_names)
    for node in ast.walk(tree):
        if not isinstance(node, DOCSTRING_OWNERS) or not node.body:
            continue
        first = node.body[0]
        if isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant) and isinstance(first.value.value, str):
            if ignore_docstrings:
                # A body can't be empty: a function that was only a docstring keeps a placeholder.
                node.body = node.body[1:] or [ast.Pass()]
            else:
                first.value.value = inspect.cleandoc(first.value.value)
    return ast.dump(tree, include_attributes=False)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="HEAD")
    parser.add_argument("--files-from", type=pathlib.Path)
    parser.add_argument("--ignore-docstrings", action="store_true")
    parser.add_argument("--renames", action="store_true")
    parser.add_argument("files", nargs="*", type=pathlib.Path)
    arguments = parser.parse_args()
    if arguments.files_from:
        listed = arguments.files_from.read_text(encoding="utf-8").splitlines()
        arguments.files += [pathlib.Path(line) for line in listed if line]
    failures = 0
    for file in arguments.files:
        try:
            before, after = read_at_ref(arguments.base, file), file.read_text(encoding="utf-8-sig")
            ignore = arguments.ignore_docstrings and "__doc__" not in before + after
            old_names = module_names(ast.parse(before)) if arguments.renames else None
            same = normalized_tree(before, ignore, old_names) == normalized_tree(after, ignore, old_names)
        except (SyntaxError, ValueError, subprocess.CalledProcessError) as error:
            print(f"could not check {file}: {error}")
            same = False
        if not same:
            failures += 1
            print(f"DIFFERENT {file}")
    print(f"{len(arguments.files) - failures}/{len(arguments.files)} Python files are the same program")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
