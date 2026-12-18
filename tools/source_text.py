"""Format-blind checks on source code, for tests that look for a line of the game's code.

The Python is formatted with Ruff (pyproject.toml), so a test compares code with formatting taken out: no
whitespace or statement-separating semicolons, one kind of quote, and no trailing comma before a closing bracket. Mirrors tools/source-text.mjs.
"""

import re


def squash(code):
    """Code without whitespace or semicolons, with every " as ' and no trailing commas: two formattings match."""
    code = re.sub(r"[\s;]+", "", code).replace('"', "'")
    return re.sub(r",([)\]}])", r"\1", code)


def has(source, *snippets):
    """Whether source holds every snippet, however either is formatted."""
    flat = squash(source)
    return all(squash(s) in flat for s in snippets)


def count(source, snippet):
    """How many times source holds snippet, however either is formatted."""
    return squash(source).count(squash(snippet))
