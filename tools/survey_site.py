"""The 50K survey results on their own password-protected subdomain (user, 2026-12-10: "host the survey results thing on
an actual subdomain rather than just running it locally"; password-protected, 50K survey only).

Builds temp/survey-site/ (git-ignored): _worker.js from tools/survey_site_worker.js with the survey page template, the
questions and the stop words of tools/survey_report.py, plus small WebP thumbnails of every duelist, relic and online
mode under art/. Deploys it as branch "survey" of the ygo-rogue Pages project: https://survey.ygo-rogue.pages.dev

Usage: python tools/survey_site.py             build only
       python tools/survey_site.py --deploy    build and deploy
       python tools/survey_site.py --token     store the stats Worker's survey token as the Pages secret
                                               SURVEY_ADMIN_TOKEN (read like survey_report.py; never printed)
The page password is the Pages secret SURVEY_PAGE_PASSWORD (Preview environment). Change it with
  cd multiplayer/cloudflare; ..\\..\\runtime\\ai\\node.exe node_modules/wrangler/bin/wrangler.js pages secret put SURVEY_PAGE_PASSWORD --project-name ygo-rogue --env preview
"""

import hashlib, json, re, runpy, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.argv = [sys.argv[0], '--50k'] + sys.argv[1:]  # survey_report.py picks the 50K survey from its arguments
report = runpy.run_path(str(ROOT / 'tools/survey_report.py'), run_name='survey_site')
# survey_live.py is read as text: reload_script() takes its reload snippet from it.
live = (ROOT / 'tools/survey_live.py').read_text(encoding='utf8')
OUT = ROOT / 'temp/survey-site'
CLOUDFLARE = ROOT / 'multiplayer/cloudflare'
WRANGLER = [str(ROOT / 'runtime/ai/node.exe'), 'node_modules/wrangler/bin/wrangler.js']
PROJECT, BRANCH = 'ygo-rogue', 'survey'


def reload_script():
    """The live page's 5-minute reload with scroll keeping (survey_live.py AUTO_RELOAD), as plain text."""
    scope = {}
    exec(
        live[live.index('AUTO_RELOAD_SECONDS = ') : live.index("'''.encode('utf8')") + len("'''.encode('utf8')")], scope
    )
    return scope['AUTO_RELOAD'].decode('utf8')


def build():
    """Writes temp/survey-site/: the art thumbnails, _worker.js (the Worker source with the page config filled in at its
    CONFIG marker) and a _headers file that keeps search engines out."""
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / 'art').mkdir(parents=True)
    art = {}
    for name, path in report['art_index']().items():
        if not path.exists():
            continue
        data_url = report['thumb'](path)
        if not data_url:
            continue
        import base64

        blob = base64.b64decode(data_url.split(',', 1)[1])
        file = 'art/' + hashlib.sha1(blob).hexdigest()[:16] + '.webp'
        (OUT / file).write_bytes(blob)
        art[name] = file
    template = report['page_template']()
    config = {
        'stats': json.loads((ROOT / 'android/web/multiplayer-config.json').read_text(encoding='utf8'))['statsUrl'],
        'route': report['SURVEY']['route'],
        'questions': report['QUESTIONS'],
        'stop': sorted(report['STOP']),
        'template': template,
        'art': art,
        'reload': reload_script(),
    }
    source = (ROOT / 'tools/survey_site_worker.js').read_text(encoding='utf8')
    # The worker is Prettier-formatted on the readable-code branch ("/*CONFIG*/ null"), so the spacing may vary.
    marker = re.compile(r'/\*CONFIG\*/\s*null')
    assert len(marker.findall(source)) == 1
    (OUT / '_worker.js').write_text(
        marker.sub(lambda _: json.dumps(config, ensure_ascii=False), source), encoding='utf8'
    )
    (OUT / '_headers').write_text('/*\n  X-Robots-Tag: noindex\n', encoding='utf8')
    print(f'Built {OUT} ({len(art)} pictures)')


def wrangler(*args, stdin=None):
    """Runs a wrangler command from multiplayer/cloudflare (where it is installed); raises when it fails."""
    return subprocess.run(WRANGLER + list(args), cwd=CLOUDFLARE, input=stdin, text=True, check=True)


def main():
    """Command line (see the module docstring)."""
    if '--token' in sys.argv:
        secret = report['token']()
        if not secret:
            raise SystemExit('No survey token found.')
        wrangler(
            'pages',
            'secret',
            'put',
            'SURVEY_ADMIN_TOKEN',
            '--project-name',
            PROJECT,
            '--env',
            'preview',
            stdin=secret + '\n',
        )
        return
    build()
    if '--deploy' in sys.argv:
        wrangler('pages', 'deploy', str(OUT), '--project-name', PROJECT, '--branch', BRANCH, '--commit-dirty=true')
        print(f'https://{BRANCH}.{PROJECT}.pages.dev')


if __name__ == '__main__':
    main()
