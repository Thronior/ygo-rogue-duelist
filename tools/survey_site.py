"""The survey results on their own password-protected subdomain (user, 2026-12-10: "host the survey results thing on
an actual subdomain rather than just running it locally"; password-protected). Since 2026-12-24 it holds two pages: the
150K + Christmas poll (with its Christmas wish shadow relics) at / and the closed 50K survey at /50k.

Builds temp/survey-site/ (git-ignored): _worker.js from tools/survey_site_worker.js with, per page, the survey page
template, the questions and the stats Worker route of tools/survey_report.py, plus the stop words and the wish themes
(WISH_THEMES, the 50K page's "Most asked-for things" chart), and small WebP thumbnails under art/ of every duelist,
relic, online mode, loadout, curse, sleeve and pack, and of every card (the wish relics' pictures). Deploys it as branch
"survey" of the ygo-rogue Pages project: https://survey.ygo-rogue.pages.dev

Usage: python tools/survey_site.py             build only
       python tools/survey_site.py --deploy    build and deploy
       python tools/survey_site.py --token     store the stats Worker's survey token as the Pages secret
                                               SURVEY_ADMIN_TOKEN (read like survey_report.py; never printed)
The page password is the Pages secret SURVEY_PAGE_PASSWORD (Preview environment). Change it with
  cd multiplayer/cloudflare; ..\\..\\runtime\\ai\\node.exe node_modules/wrangler/bin/wrangler.js pages secret put SURVEY_PAGE_PASSWORD --project-name ygo-rogue --env preview
"""

import base64
import hashlib
import json
import re
import runpy
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "temp/survey-site"
CLOUDFLARE = ROOT / "multiplayer/cloudflare"
WRANGLER = [str(ROOT / "runtime/ai/node.exe"), "node_modules/wrangler/bin/wrangler.js"]
PROJECT, BRANCH = "ygo-rogue", "survey"
# The site's pages: path -> the survey_report.py flag that picks the survey. The newest survey is the front page.
PAGES = {"/": "--150k", "/50k": "--50k"}
# A link at the top of each page to the other one.
NAV = {
    "/": '<p class="sub"><a href="/50k">See the 50K survey results</a></p>',
    "/50k": '<p class="sub"><a href="/">See the 150K Christmas poll</a></p>',
}


def load(module, flag):
    """A tools/ script run as a module with `flag` on its command line (survey_report.py picks its survey from it)."""
    saved = sys.argv
    sys.argv = [saved[0], flag]
    try:
        return runpy.run_path(str(ROOT / "tools" / module), run_name="survey_site")
    finally:
        sys.argv = saved


def reload_script():
    """The live page's 5-minute reload with scroll keeping and the closing </body> (survey_live.py AUTO_RELOAD)."""
    return load("survey_live.py", "--50k")["AUTO_RELOAD"].decode("utf8")


def thumbnail(report, path, art_files, size=96):
    """Writes the picture's WebP thumbnail under art/ once and returns its path there, or "" without a picture."""
    if not path.exists():
        return ""
    data_url = report["thumb"](path, size)
    if not data_url:
        return ""
    blob = base64.b64decode(data_url.split(",", 1)[1])
    file = "art/" + hashlib.sha1(blob).hexdigest()[:16] + ".webp"
    if file not in art_files:
        (OUT / file).write_bytes(blob)
        art_files.add(file)
    return file


def page_config(path, flag, art_files):
    """One page's part of the worker's CONFIG: its route, questions, template and pictures."""
    report = load("survey_report.py", flag)
    art = {}
    for name, file in report["art_index"]().items():
        thumb = thumbnail(report, file, art_files)
        if thumb:
            art[name] = thumb
    page = {
        "route": report["SURVEY"]["route"],
        "questions": report["QUESTIONS"],
        "template": report["page_template"]().replace(
            '<p class="sub" id="meta"></p>',
            '<p class="sub" id="meta"></p>' + NAV[path],
            1,
        ),
        "art": art,
        "poll": report["POLL"],
    }
    # The poll's wish relics show the card picture each player picked: every card gets a small thumbnail.
    if report["POLL"]:
        content = json.loads(
            (ROOT / "android/web/public/content.json").read_text(encoding="utf8")
        )
        page["cards"] = {
            str(card["id"]): thumb
            for card in content.get("cards", [])
            if (
                thumb := thumbnail(
                    report,
                    report["card_file"](card["id"]),
                    art_files,
                    report["CARD_THUMB_WIDTH"],
                )
            )
        }
    return report, page


def build():
    """Writes temp/survey-site/: the art thumbnails, _worker.js (the Worker source with the page config filled in at its
    CONFIG marker) and a _headers file that keeps search engines out."""
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "art").mkdir(parents=True)
    art_files = set()
    pages = {}
    for path, flag in PAGES.items():
        report, pages[path] = page_config(path, flag, art_files)
    config = {
        "stats": json.loads(
            (ROOT / "android/web/public/multiplayer-config.json").read_text(
                encoding="utf8"
            )
        )["statsUrl"],
        "pages": pages,
        "stop": sorted(report["STOP"]),
        "themes": report["WISH_THEMES"],
        "reload": reload_script(),
    }
    source = (ROOT / "tools/survey_site_worker.js").read_text(encoding="utf8")
    # The formatter puts a space between the marker and null.
    marker = re.compile(r"/\*CONFIG\*/\s*null")
    assert len(marker.findall(source)) == 1
    (OUT / "_worker.js").write_text(
        marker.sub(lambda _: json.dumps(config, ensure_ascii=False), source),
        encoding="utf8",
    )
    (OUT / "_headers").write_text("/*\n  X-Robots-Tag: noindex\n", encoding="utf8")
    print(f"Built {OUT} ({len(art_files)} pictures)")


def wrangler(*args, stdin=None):
    """Runs a wrangler command from multiplayer/cloudflare (where it is installed); raises when it fails."""
    return subprocess.run(
        WRANGLER + list(args), cwd=CLOUDFLARE, input=stdin, text=True, check=True
    )


def main():
    """Command line (see the module docstring)."""
    if "--token" in sys.argv:
        secret = load("survey_report.py", "--150k")["token"]()
        if not secret:
            raise SystemExit("No survey token found.")
        wrangler(
            "pages",
            "secret",
            "put",
            "SURVEY_ADMIN_TOKEN",
            "--project-name",
            PROJECT,
            "--env",
            "preview",
            stdin=secret + "\n",
        )
        return
    build()
    if "--deploy" in sys.argv:
        wrangler(
            "pages",
            "deploy",
            str(OUT),
            "--project-name",
            PROJECT,
            "--branch",
            BRANCH,
            "--commit-dirty=true",
        )
        print(f"https://{BRANCH}.{PROJECT}.pages.dev")


if __name__ == "__main__":
    main()
