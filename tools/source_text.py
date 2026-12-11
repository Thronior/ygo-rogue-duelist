"""Helpers for tests that read the game's source text (docs/STYLE_GUIDE.md section 8).

The code is formatted (Prettier for JS/CSS, Ruff for Python), so tests must not depend on spaces, line breaks, quote
style or a semicolon before a closing bracket. Mirrors android/source-text.mjs. Not shipped with the game.
"""

import re

_IDENTIFIER = re.compile(r'[A-Za-z0-9_$]')


def _escape(character: str) -> str:
    """Regex for one character; a quote matches either quote."""
    if character in '\'"':
        return '[\'"]'
    return re.escape(character)


def loose_code(snippet: str) -> re.Pattern:
    """A pattern that matches `snippet` however the formatter laid it out.

    Any whitespace between tokens, either quote character, and an optional `;` or `,` before a closing bracket.
    Parentheses a formatter may add are not covered: write those into the snippet.
    """
    characters = snippet.strip()
    pattern = ''
    index = 0
    while index < len(characters):
        character = characters[index]
        if character.isspace():
            while index + 1 < len(characters) and characters[index + 1].isspace():
                index += 1
            previous = characters[index - 1] if index else ''
            following = characters[index + 1] if index + 1 < len(characters) else ''
            between_words = bool(_IDENTIFIER.match(previous or ' ')) and bool(_IDENTIFIER.match(following or ' '))
            pattern += r'\s+' if between_words else r'\s*'
            index += 1
            continue
        if character in '}])' and pattern:
            pattern += r'[;,]?\s*'
        pattern += _escape(character)
        following = characters[index + 1] if index + 1 < len(characters) else None
        if following is not None and not following.isspace():
            joins_words = _IDENTIFIER.match(character) and _IDENTIFIER.match(following)
            if not joins_words:
                pattern += r'\s*'
        index += 1
    return re.compile(pattern)


def has_code(source: str, snippet: str) -> bool:
    """True when `source` contains `snippet`, ignoring layout (see loose_code)."""
    return loose_code(snippet).search(source) is not None
