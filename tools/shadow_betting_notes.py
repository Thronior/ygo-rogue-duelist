"""Shadow Betting's part of the game's patch notes (user, 2026-11-29: in the full game the Shadow Betting updates "should
just be part of the normal patchnotes").

The notes have one source, android/web/idle-bets-notes.json, the list the bell shows in Shadow Betting. Each game release adds a
Shadow Betting section to its patch notes page with the entries since the last release. This prints that section for
one language as an HTML block, ready to paste into the release page (temp/patchnotes-<version>[-<lang>].html) before
`tools/patch_notes.py import`. It uses the page's own `big` and `lead` section classes, so the import scopes it like the rest.
It never touches data/patch-notes, so `tools/patch_notes.py check` is unaffected.

  python tools/shadow_betting_notes.py --lang de                # every entry
  python tools/shadow_betting_notes.py --lang de --after 2026.1129   # entries newer than 2026.1129
  python tools/shadow_betting_notes.py --list                    # versions and dates
"""

import argparse
import html
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NOTES = ROOT / 'android/web/idle-bets-notes.json'
# The languages idle-bets-notes.json has (no Arabic); HEADING is the section title in each.
LANGS = ('en', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'zh')
HEADING = {
    'en': "What's new",
    'de': 'Neuigkeiten',
    'es': 'Novedades',
    'fr': 'Nouveautés',
    'it': 'Novità',
    'ja': '新着情報',
    'ko': '새 소식',
    'pt': 'Novidades',
    'zh': '新内容',
}


# The entries of idle-bets-notes.json (newest first), only those newer than `after` when given.
def entries(after=None):
    items = json.loads(NOTES.read_text(encoding='utf8'))['entries']
    if after:
        versions = [entry['version'] for entry in items]
        if after not in versions:
            raise SystemExit(f'No Shadow Betting entry {after}; known: {", ".join(versions)}')
        items = items[: versions.index(after)]
    return items


def check():
    """Every entry has a version, a date and the same number of lines in all 9 languages."""
    problems, seen = [], set()
    for entry in json.loads(NOTES.read_text(encoding='utf8'))['entries']:
        version = entry.get('version')
        if not version or version in seen:
            problems.append(f'missing or repeated version: {version!r}')
        seen.add(version)
        if not entry.get('date'):
            problems.append(f'{version}: no date')
        counts = {lang: len(entry.get('notes', {}).get(lang) or []) for lang in LANGS}
        if not counts['en'] or len(set(counts.values())) != 1:
            problems.append(f'{version}: lines per language differ: {counts}')
    return problems


# The HTML section for one language (English lines where a language has none); '' when there is nothing new.
def section(lang, after=None):
    lines = [line for entry in entries(after) for line in (entry['notes'].get(lang) or entry['notes']['en'])]
    if not lines:
        return ''
    items = ''.join(f'<li>{html.escape(line)}</li>' for line in lines)
    return (
        f'<section class="big"><em>Shadow Betting</em><h3>{html.escape(HEADING[lang])}</h3>'
        f'<ul class="lead">{items}</ul></section>'
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--lang', choices=LANGS, default='en')
    parser.add_argument('--after', help='only entries newer than this Shadow Betting version')
    parser.add_argument('--list', action='store_true')
    parser.add_argument('--check', action='store_true', help='every entry complete in all 9 languages')
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding='utf-8')
    if args.check:
        problems = check()
        if problems:
            raise SystemExit('Shadow Betting notes check FAILED:\n  ' + '\n  '.join(problems))
        print('Shadow Betting notes check passed.')
    elif args.list:
        for entry in entries():
            print(entry['version'], entry['date'], len(entry['notes']['en']), 'lines')
    else:
        print(section(args.lang, args.after))


if __name__ == '__main__':
    main()
