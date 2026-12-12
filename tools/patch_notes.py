"""In-game patch notes (user, 2026-11-16): the sheet the release image is made from, shown inside the game.

Each release's notes are written as one HTML page per language (the page the Discord PNG is rendered from, with a
<style> block and a <div id="card"> sheet). `import` turns a page into a small fragment, data/patch-notes/<version>/<lang>.html:
its CSS scoped to .patch-notes-sheet, file:/// asset links made relative (assets/...), so the game draws the sheet
with its own art and an update only downloads a few KB of text. Images that aren't game assets are refused, because
shipping them would add megabytes to every update; swap them for game art or pass --drop-images to leave them out.

`build` copies every fragment into android/web/patch-notes/ with index.json (newest version first);
tools/build_android.py runs it. The first version with notes is 0.2.36; every release adds all 9 languages.

  python tools/patch_notes.py import temp/patchnotes-0236.html --version 0.2.36 --lang en
  python tools/patch_notes.py import temp/patchnotes-0236-de.html --version 0.2.36 --lang de
  python tools/patch_notes.py build
"""

import argparse
import html as htmllib
import json
import re
import os
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.parse import quote, unquote

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'data/patch-notes'
OUT = ROOT / 'android/web/patch-notes'
# Sheet languages (file names); a version must have 'en', and every one is required for the current VERSION (check).
LANGS = ('en', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'zh', 'ar')
# The class of the element that holds one sheet in the game's patch notes window (patch-notes.js).
SCOPE = '.patch-notes-sheet'
TOLERANCE_PX = 3  # a box may sit this many px elsewhere in the game's window than alone
MOVED_LISTED = 6  # moved elements listed one by one; the rest are counted


def _blocks(css):
    """Top-level (prelude, body) pairs of a stylesheet."""
    blocks, i = [], 0
    while True:
        start = css.find('{', i)
        if start < 0:
            return blocks
        depth, j = 1, start + 1
        while depth and j < len(css):
            depth += {'{': 1, '}': -1}.get(css[j], 0)
            j += 1
        blocks.append((css[i:start].strip(), css[start + 1 : j - 1]))
        i = j


# The page's CSS with every selector put under .patch-notes-sheet (#card becomes the sheet itself; html, body and
# :root rules are dropped), so the sheet's rules never reach the rest of the game.
def scope_css(css):
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    rules = []
    for prelude, body in _blocks(css):
        if prelude.startswith('@font-face') or prelude.startswith('@keyframes'):
            rules.append(f'{prelude}{{{body}}}')
            continue
        if prelude.startswith('@media') or prelude.startswith('@supports'):
            rules.append(f'{prelude}{{{scope_css(body)}}}')
            continue
        selectors = []
        for selector in (part.strip() for part in prelude.split(',')):
            if selector in ('html', 'body', ':root') or not selector:
                continue
            if selector.startswith('#card'):
                selectors.append(SCOPE + selector[len('#card') :])
            elif selector == '*':
                selectors += [SCOPE, SCOPE + ' *']
            else:
                selectors.append(f'{SCOPE} {selector}')
        if selectors:
            rules.append(f'{",".join(selectors)}{{{body}}}')
    return '\n'.join(rules)


def _asset_path(url):
    """'assets/...' for a link to the game's art or fonts, else None."""
    path = unquote(url).replace('\\', '/')
    match = re.search(r'(?:^|/)(?:android/web/)?(assets/[^?#]+)$', path)
    return (
        match.group(1)
        if match and (ROOT / 'android/web' / match.group(1)).exists() or match and (ROOT / match.group(1)).exists()
        else None
    )


# Turns url(...) and src="..." links into relative assets/... paths; links that are not game files are appended to
# `problems` (and their <img> removed when drop_images).
def rewrite_urls(text, drop_images, problems):

    def url(m):
        link = _link(m)
        if link.startswith(('data:', '#')):
            return m.group(0)
        asset = _asset_path(link)
        if asset is None:
            problems.append(link)
            return 'url(data:,)'
        return f"url('{quote(asset, safe='/')}')"

    # A quoted link may hold the other quote mark ("assets/relics/Berserker's Pact.png" was missed in v0.2.38).
    text = re.sub(r'''url\(\s*(?:"([^"]+)"|'([^']+)'|([^'")\s]+))\s*\)''', url, text)

    def src(m):
        link = htmllib.unescape(_link(m))
        if link.startswith('data:'):
            return m.group(0)
        asset = _asset_path(link)
        if asset is None:
            problems.append(link)
            return m.group(0)
        return f'src="{quote(asset, safe="/")}"'

    text = re.sub(r'''src=(?:"([^"]+)"|'([^']+)')''', src, text)
    if drop_images:
        bad = '|'.join(re.escape(problem) for problem in problems)
        if bad:
            text = re.sub(r'''<img\b[^>]*src=(?:"(?:%s)"|'(?:%s)')[^>]*>''' % (bad, bad), '', text)
    return text


# The link of a url()/src= match, whichever quote form matched.
def _link(m):
    return next(group for group in m.groups() if group is not None)


# Every class becomes pn<version>-<name>, e.g. pn0_2_38-ways, and the sheet's own rules are scoped to
# .patch-notes-sheet.pn0_2_38 (user, 2026-11-18). v0.2.38's sheet used .relics and .packs, the shop's global grid
# classes in mobile.css, so the game's 3-column relic grid took over those sections; and the window stacks every
# version, whose <style> blocks all apply to the whole page, so 0.2.36's .ways rule laid out 0.2.38's relics.
KEEP = ('patch-notes-sheet',)
CLASS_ATTR = re.compile(r'''class=(["'])([^"']*)\1''')


# The class every name of a version's sheet gets as prefix: '0.2.38' -> 'pn0_2_38'.
def tag(version):
    return 'pn' + version.replace('.', '_')


# A class name scoped to tag t; already scoped names and KEEP stay as they are.
def _name(name, t):
    if name in KEEP or name == t or name.startswith(t + '-'):
        return name
    return f'{t}-' + re.sub(r'^pn(?:\d+_\d+_\d+)?-', '', name)


# A sheet's CSS with every class in a selector given the version tag, and .patch-notes-sheet made
# .patch-notes-sheet.<tag>.
def prefix_css(css, version):
    version_tag, rules = tag(version), []
    for prelude, body in _blocks(css):
        if prelude.startswith(('@font-face', '@keyframes')):
            rules.append(f'{prelude}{{{body}}}')
        elif prelude.startswith(('@media', '@supports')):
            rules.append(f'{prelude}{{{prefix_css(body, version)}}}')
        else:
            selector = re.sub(r'\.(-?[A-Za-z_][\w-]*)', lambda m: '.' + _name(m.group(1), version_tag), prelude)
            selector = re.sub(r'\.patch-notes-sheet(?![\w.-])', f'.patch-notes-sheet.{version_tag}', selector)
            rules.append(f'{selector}{{{body}}}')
    return '\n'.join(rules)


def prefix_fragment(text, version):
    """Scope a fragment to its version: no class the game or another version's sheet uses can reach it. Idempotent."""
    version_tag = tag(version)
    text = re.sub(
        r'<style>(.*?)</style>', lambda m: f'<style>{prefix_css(m.group(1), version)}</style>', text, flags=re.S
    )

    def attr(m):
        names = [_name(name, version_tag) for name in m.group(2).split()]
        if 'patch-notes-sheet' in names and version_tag not in names:
            names.append(version_tag)
        return f'class={m.group(1)}{" ".join(names)}{m.group(1)}'

    return CLASS_ATTR.sub(attr, text)


def stray_classes(text, version):
    """Classes in a fragment that are not scoped to its version."""
    version_tag = tag(version)
    return [
        name
        for match in CLASS_ATTR.finditer(text)
        for name in match.group(2).split()
        if name not in KEEP and name != version_tag and not name.startswith(version_tag + '-')
    ]


# The inner HTML of the page's <div id="card"> (the sheet), found by counting nested divs.
def card_inner(page):
    start = re.search(r'<div[^>]*\bid=["\']card["\'][^>]*>', page)
    if not start:
        raise SystemExit('No <div id="card"> sheet in the page.')
    depth, body_start = 1, start.end()
    for match in re.finditer(r'<(/?)div\b[^>]*>', page[body_start:]):
        depth += -1 if match.group(1) else 1
        if not depth:
            return page[body_start : body_start + match.start()]
    raise SystemExit('The <div id="card"> sheet is not closed.')


# The `import` command: writes data/patch-notes/<version>/<lang>.html from a notes page; stops on a link that is
# not a game asset or would stay absolute.
def import_page(path, version, lang, drop_images=False):
    if lang not in LANGS:
        raise SystemExit(f'Language must be one of {", ".join(LANGS)}.')
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise SystemExit('Version looks like 0.2.36.')
    page = Path(path).read_text(encoding='utf8')
    css = '\n'.join(re.findall(r'<style[^>]*>(.*?)</style>', page, flags=re.S))
    problems = []
    styles = rewrite_urls(scope_css(css), drop_images, problems)
    body = rewrite_urls(card_inner(page), drop_images, problems)
    body = re.sub(r'<script\b.*?</script>', '', body, flags=re.S)
    if problems and not drop_images:
        raise SystemExit(
            'Not game assets (would ship as extra downloads):\n  '
            + '\n  '.join(sorted(set(problems)))
            + '\nUse game art instead, or pass --drop-images to leave them out.'
        )
    fragment_path = SOURCE / version / f'{lang}.html'
    fragment_path.parent.mkdir(parents=True, exist_ok=True)
    left = sorted(set(re.findall(r'''(?:file:|https?://)[^"')\s]*''', styles + body)))
    if left:
        raise SystemExit('Links left absolute (file:/// or http):\n  ' + '\n  '.join(left))
    fragment = prefix_fragment(f'<style>{styles}</style><div class="patch-notes-sheet">{body.strip()}</div>\n', version)
    fragment_path.write_text(fragment, encoding='utf8', newline='\n')
    print(
        f'{fragment_path.relative_to(ROOT)}: {fragment_path.stat().st_size:,} bytes'
        + (f', left out {len(set(problems))} image(s)' if problems else '')
    )


# The `build` command: writes android/web/patch-notes/<version>/<lang>.html and index.json; returns the index.
def build():
    versions = []
    for folder in SOURCE.glob('*') if SOURCE.exists() else []:
        if folder.is_dir() and re.fullmatch(r'\d+\.\d+\.\d+', folder.name):
            langs = [lang for lang in LANGS if (folder / f'{lang}.html').exists()]
            if 'en' in langs:
                versions.append((tuple(map(int, folder.name.split('.'))), folder.name, langs))
                missing = [lang for lang in LANGS if lang not in langs]
                if missing:
                    print(f'patch notes {folder.name}: no {", ".join(missing)} (English is shown instead)')
    versions.sort(reverse=True)
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    for _, version, langs in versions:
        (OUT / version).mkdir()
        for lang in langs:
            text = prefix_fragment((SOURCE / version / f'{lang}.html').read_text(encoding='utf8'), version)
            (OUT / version / f'{lang}.html').write_text(text, encoding='utf8', newline='\n')
    index = {'versions': [{'version': version, 'languages': langs} for _, version, langs in versions]}
    (OUT / 'index.json').write_text(json.dumps(index, ensure_ascii=False) + '\n', encoding='utf8', newline='\n')
    return index


# Put at the end of a page drawn in headless Edge: once fonts and images are loaded it writes, into <pre id="measure">,
# each sheet's size, its broken images and the box of every element relative to the sheet.
MEASURE = '''<script>
addEventListener('load', async () => {
 await document.fonts.ready;
 await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r })));
 const sheets = [...document.querySelectorAll('.patch-notes-sheet')].map(sheet => {
  const o = sheet.getBoundingClientRect(), els = [...sheet.querySelectorAll('*')].filter(e => e.tagName !== 'STYLE');
  return {size: [o.width, o.height], broken: [...sheet.querySelectorAll('img')].filter(i => !i.naturalWidth).map(i => i.getAttribute('src')),
   boxes: els.map(e => { const r = e.getBoundingClientRect(); return [e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ').join('.') : ''),
    (e.textContent || '').trim().slice(0, 40), Math.round(r.left - o.left), Math.round(r.top - o.top), Math.round(r.width), Math.round(r.height)] })};
 });
 const pre = document.createElement('pre'); pre.id = 'measure'; pre.textContent = JSON.stringify(sheets); document.body.append(pre);
});
</script>'''


# The Microsoft Edge executable, or None.
def _edge():
    for base in (os.environ.get('ProgramFiles(x86)'), os.environ.get('ProgramFiles'), os.environ.get('LOCALAPPDATA')):
        exe = Path(base or '') / 'Microsoft/Edge/Application/msedge.exe'
        if base and exe.exists():
            return exe
    return None


def _remove_temp(folder):
    """Delete this check's own temp folder (Edge's profile is 300+ MB). Edge's last processes keep files locked for a
    moment after it exits, so retry for up to 10 seconds."""
    for _ in range(40):
        shutil.rmtree(folder, ignore_errors=True)
        if not folder.exists():
            return
        time.sleep(0.25)


# Draws a page in headless Edge (1600x3000 window) and returns what MEASURE wrote.
def _measure(edge, page, folder):
    path = folder / 'page.html'
    path.write_text(page, encoding='utf8')
    dom = subprocess.run(
        [
            str(edge),
            '--headless=new',
            '--disable-gpu',
            f'--user-data-dir={folder / "profile"}',
            '--window-size=1600,3000',
            '--allow-file-access-from-files',
            '--virtual-time-budget=8000',
            '--dump-dom',
            path.as_uri(),
        ],
        capture_output=True,
        text=True,
        encoding='utf8',
        timeout=120,
    ).stdout
    found = re.search(r'<pre id="measure">(.*?)</pre>', dom, flags=re.S)
    if not found:
        raise RuntimeError('the sheet was not measured (Edge did not finish the page)')
    return json.loads(htmllib.unescape(found.group(1)))


# Differences between a sheet drawn alone (a) and inside the game's window (b), allowing 3 px.
def _compare(a, b):
    problems = [f'broken image {src}' for src in sorted(set(a['broken'] + b['broken']))]
    if len(a['boxes']) != len(b['boxes']):
        return problems + [f'{len(a["boxes"])} elements alone, {len(b["boxes"])} in the game']
    # The game's window may zoom the whole sheet (it fits 1400 px into the window): compare at the same scale.
    scale = b['size'][0] / a['size'][0] if a['size'][0] else 1
    if abs(a['size'][1] * scale - b['size'][1]) > TOLERANCE_PX:
        problems.append(
            f'sheet is {a["size"][0]:.0f}x{a["size"][1]:.0f} alone, {b["size"][0]:.0f}x{b["size"][1]:.0f} in the game'
        )
    moved = [
        (alone_box, game_box)
        for alone_box, game_box in zip(a['boxes'], b['boxes'])
        if any(
            abs(alone_value * scale - game_value) > TOLERANCE_PX
            for alone_value, game_value in zip(alone_box[2:], game_box[2:])
        )
    ]
    for alone_box, game_box in moved[:MOVED_LISTED]:
        problems.append(f'{alone_box[0]} "{alone_box[1]}" at {alone_box[2:]} alone, {game_box[2:]} in the game')
    if len(moved) > MOVED_LISTED:
        problems.append(f'...and {len(moved) - MOVED_LISTED} more elements moved')
    return problems


def render_check(stack, edge, alone_cache):
    """Draw the window's stack of sheets [(name, fragment)] inside the game's CSS, and each sheet alone; list the differences."""
    base = (ROOT / 'android/web').as_uri() + '/'
    head = f'<!doctype html><html><head><meta charset="utf-8"><base href="{base}">'
    game = (
        f'{head}<link rel="stylesheet" href="mobile.css"><link rel="stylesheet" href="vector-backgrounds.css"></head><body>'
        f'<dialog id="modal" class="patch-notes-modal" open><div class="modal-head"><h2>Patch notes</h2><button>Close</button></div>'
        f'<div class="patch-notes" data-no-i18n>{"".join(fragment for _, fragment in stack)}</div></dialog>{MEASURE}</body></html>'
    )
    problems = []
    # Own folder (removed on success, failure and Ctrl+C): TemporaryDirectory raises when Edge still holds a file.
    temp_folder = Path(tempfile.mkdtemp(prefix='patch-notes-check-'))
    try:
        drawn = _measure(edge, game, temp_folder)
        if len(drawn) != len(stack):
            return [f'{len(stack)} sheets in the window, {len(drawn)} drawn']
        for (name, fragment), drawn_sheet in zip(stack, drawn):
            if name not in alone_cache:
                alone_cache[name] = _measure(
                    edge, f'{head}</head><body style="margin:0">{fragment}{MEASURE}</body></html>', temp_folder
                )[0]
            problems += [f'{name}: {problem}' for problem in _compare(alone_cache[name], drawn_sheet)]
    finally:
        _remove_temp(temp_folder)
    return problems


def check(render=True, version=None):
    """Problems in the shipped fragments; empty when the patch notes are safe to release."""
    problems = []
    versions = sorted(
        (folder for folder in SOURCE.glob('*') if folder.is_dir() and re.fullmatch(r'\d+\.\d+\.\d+', folder.name)),
        key=lambda f: tuple(map(int, f.name.split('.'))),
        reverse=True,
    )
    if not versions:
        return problems
    version = version or (ROOT / 'VERSION').read_text(encoding='utf8').strip()
    if versions[0].name != version:
        problems.append(f'no patch notes for {version} (data/patch-notes/{version}/), or an older version is newest')
    else:
        missing = [lang for lang in LANGS if not (versions[0] / f'{lang}.html').exists()]
        if missing:
            problems.append(f'{version}: no sheet for {", ".join(missing)}')
    shipped = {}
    for folder in versions:
        for page in sorted(folder.glob('*.html')):
            name = f'{folder.name}/{page.name}'
            text = shipped[name] = prefix_fragment(page.read_text(encoding='utf8'), folder.name)
            for link in re.findall(r'''(?:file:|https?://)[^"')\s]*''', text):
                problems.append(f'{name}: absolute link {link}')
            for link in re.findall(r'''(?:src="|url\(')([^"']+)''', text):
                if not link.startswith('data:') and not (ROOT / 'android/web' / unquote(link)).is_file():
                    problems.append(f'{name}: missing asset {link}')
            problems += [
                f'{name}: class {stray} is not scoped to {tag(folder.name)}'
                for stray in stray_classes(text, folder.name)
            ]
    if not render:
        return problems
    edge = _edge()
    if not edge:
        return problems + ['Microsoft Edge was not found, so the sheets could not be drawn (pass --no-render to skip)']
    # The window stacks every version newest first, each in the player's language or English: draw that stack per language.
    alone = {}
    for lang in LANGS:
        stack = []
        for folder in versions:
            name = f'{folder.name}/{lang}.html' if f'{folder.name}/{lang}.html' in shipped else f'{folder.name}/en.html'
            if name in shipped:
                stack.append((name, shipped[name]))
        try:
            problems += [problem for problem in render_check(stack, edge, alone) if problem not in problems]
        except Exception as error:
            problems.append(f'{lang}: could not draw the sheets ({error})')
    return problems


# Command line: import, build or check (see the module docstring).
def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    import_parser = commands.add_parser('import', help='turn a notes page into data/patch-notes/<version>/<lang>.html')
    import_parser.add_argument('page')
    import_parser.add_argument('--version', required=True)
    import_parser.add_argument('--lang', default='en')
    import_parser.add_argument('--drop-images', action='store_true', help='leave out images that are not game assets')
    commands.add_parser('build', help='copy every version into android/web/patch-notes/')
    check_parser = commands.add_parser('check', help='refuse broken sheets before a release push')
    check_parser.add_argument(
        '--no-render', action='store_true', help='skip drawing the newest sheets in headless Edge'
    )
    check_parser.add_argument('--version', help='the version whose sheets are drawn (default: VERSION)')
    args = parser.parse_args()
    if args.command == 'check':
        problems = check(not args.no_render, args.version)
        if problems:
            raise SystemExit('Patch notes check FAILED:\n  ' + '\n  '.join(problems))
        print('Patch notes check passed.')
    elif args.command == 'import':
        import_page(args.page, args.version, args.lang, args.drop_images)
    else:
        index = build()
        print(f'{len(index["versions"])} version(s) in {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
