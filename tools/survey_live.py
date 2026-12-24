"""Live 10K survey results (user, 2026-11-25: "make a version that live updates, so i can just keep it open and refresh").

Serves the same page as tools/survey_report.py on http://127.0.0.1:4240/. A page load downloads the newest answers from
the stats Worker at most once every 2 minutes (user, 2026-11-25: "make it only refresh every 2 minutes"); refreshes in
between show the last download. Nothing is written to disk. The SURVEY_ADMIN_TOKEN stays in this
process: it is read like survey_report.py does ($env:YGO_SURVEY_ADMIN_TOKEN or multiplayer/global-stats/.admin-token) and
never sent to the browser. Listens on 127.0.0.1 only, because the page holds players' free-text wishes.
The open page also reloads itself every 5 minutes, keeping its scroll position (user, 2026-12-10: "a page for me to see
the results of the survey that updates every 5 minutes"); the header counts down to the next update.

Usage: python tools/survey_live.py [port]          (opens the page in your browser; Ctrl+C stops it)
       python tools/survey_live.py [port] --no-open
       python tools/survey_live.py --50k              the 50K survey (its own answers), on 127.0.0.1:4241
       python tools/survey_live.py --150k             the 150K + Christmas poll and its wish relics, on 127.0.0.1:4242
"""

import runpy
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
report = runpy.run_path(str(ROOT / "tools/survey_report.py"), run_name="survey_live")
# Seconds a download is reused; the open page reloads itself every AUTO_RELOAD_SECONDS. tools/survey_site.py runs the
# lines from AUTO_RELOAD_SECONDS to the end of AUTO_RELOAD to reuse the reload script: keep them self-contained.
REUSE_SECONDS = 120
AUTO_RELOAD_SECONDS = 300
# Added to the served page only (survey_report.py's saved snapshots stay static): reload every 5 minutes, put the scroll
# back where it was, and show the countdown after the answer count.
AUTO_RELOAD = f"""<script>(()=>{{const k='survey-live-scroll',s=+sessionStorage.getItem(k);sessionStorage.removeItem(k);
if(s)addEventListener('load',()=>scrollTo(0,s));const end=Date.now()+{AUTO_RELOAD_SECONDS}e3,m=document.getElementById('meta'),base=m?m.textContent:'';
const tick=()=>{{const left=Math.max(0,Math.round((end-Date.now())/1e3));if(m)m.textContent=`${{base}} · next update in ${{Math.floor(left/60)}}:${{String(left%60).padStart(2,'0')}}`;
if(!left){{sessionStorage.setItem(k,String(scrollY));location.reload();return}}setTimeout(tick,1e3)}};tick()}})()</script>
</body>""".encode(
    "utf8"
)
_lock = threading.Lock()
_cache = {"at": 0.0, "csv": None, "page": b""}


def page():
    """The report for the newest answers; rebuilt only when the downloaded CSV changed."""
    with _lock:
        if time.time() - _cache["at"] >= REUSE_SECONDS or not _cache["page"]:
            text = report["download"]()
            _cache["at"] = time.time()
            if text != _cache["csv"]:
                _cache["csv"], _cache["page"] = (
                    text,
                    report["build"](text)
                    .encode("utf8")
                    .replace(b"</body>", AUTO_RELOAD, 1),
                )
        return _cache["page"]


# Serves only / and /index.html; a failed download shows a short page that retries at the next reload.
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?")[0] not in ("/", "/index.html"):
            self.send_error(404)
            return
        try:
            body, status = page(), 200
        except (
            SystemExit
        ) as error:  # download() reports a missing token or a refused download this way
            body, status = (
                f'<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="{AUTO_RELOAD_SECONDS}"><title>Survey</title><p>{error}</p>'.encode(
                    "utf8"
                ),
                502,
            )
        except Exception as error:
            body, status = (
                f'<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="{AUTO_RELOAD_SECONDS}"><title>Survey</title><p>Could not load the survey: {type(error).__name__}</p>'.encode(
                    "utf8"
                ),
                502,
            )
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def main():
    """Starts the server and opens the page."""
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    # --50k and --150k serve those surveys (survey_report.py reads the flag), each on its own port so all pages can stay
    # open.
    ports = {"--50k": 4241, "--150k": 4242}
    port = int(args[0]) if args else ports.get(report["FLAG"], 4240)
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    url = f"http://127.0.0.1:{port}/"
    print(
        f"{report['SURVEY']['label']} survey results live at {url} (updates every 5 minutes; Ctrl+C stops)",
        flush=True,
    )
    if "--no-open" not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
