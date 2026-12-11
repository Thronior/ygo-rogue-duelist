"""Proves that a comment-only change did not change a Lua file (docs/STYLE_GUIDE.md section 8).

Lua has no formatter in tools/style, so Lua files are only ever given comments by hand. This compares the token
stream of each file at a git ref (HEAD by default) with the working copy after removing comments (-- line comments
and --[[ ]] / --[==[ ]==] block comments). Strings ('...', "...", [[...]], [==[...]==]) are kept exactly, and the
whitespace between tokens is ignored.

Usage: python tools/style/same_lua.py [--base <git ref>] <file.lua> [<file.lua> ...]
"""

import argparse
import pathlib
import re
import subprocess
import sys

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
LONG_BRACKET = re.compile(r"\[(=*)\[")


def read_at_ref(ref: str, file: pathlib.Path) -> str:
    relative = file.resolve().relative_to(REPO_ROOT).as_posix()
    return subprocess.run(
        ["git", "show", f"{ref}:{relative}"], cwd=REPO_ROOT, capture_output=True, check=True
    ).stdout.decode("utf-8-sig")


def long_bracket_end(source: str, start: int) -> int:
    """Index just past the long bracket ([[...]] or [==[...]==]) that opens at `start`."""
    level = LONG_BRACKET.match(source, start).group(1)
    close = source.find("]" + level + "]", start)
    if close < 0:
        raise SyntaxError(f"unclosed long bracket at offset {start}")
    return close + len(level) + 2


def tokens(source: str) -> list[str]:
    """The file's tokens without comments: strings whole, every other run of non-space characters split at spaces."""
    out, word, index = [], [], 0

    def flush():
        if word:
            out.append("".join(word))
            word.clear()

    while index < len(source):
        char = source[index]
        if source.startswith("--", index):
            flush()
            if LONG_BRACKET.match(source, index + 2):
                index = long_bracket_end(source, index + 2)
            else:
                end = source.find("\n", index)
                index = len(source) if end < 0 else end
            # A comment separates tokens like a space does.
            continue
        if char in "'\"":
            flush()
            end = index + 1
            while source[end] != char:
                end += 2 if source[end] == "\\" else 1
            out.append(source[index : end + 1])
            index = end + 1
            continue
        if char == "[" and LONG_BRACKET.match(source, index):
            flush()
            end = long_bracket_end(source, index)
            out.append(source[index:end])
            index = end
            continue
        if char.isspace():
            flush()
        else:
            word.append(char)
        index += 1
    flush()
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="HEAD")
    parser.add_argument("files", nargs="+", type=pathlib.Path)
    arguments = parser.parse_args()
    failures = 0
    for file in arguments.files:
        try:
            same = tokens(read_at_ref(arguments.base, file)) == tokens(file.read_text(encoding="utf-8-sig"))
        except (SyntaxError, IndexError, subprocess.CalledProcessError) as error:
            print(f"could not check {file}: {error}")
            same = False
        if not same:
            failures += 1
            print(f"DIFFERENT {file}")
    print(f"{len(arguments.files) - failures}/{len(arguments.files)} Lua files are the same program")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
