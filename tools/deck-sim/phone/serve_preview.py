"""Desktop preview of the phone deck sim: serves temp/deck-sim-phone/site (made by
build_phone_apk.py --stage-only) on http://127.0.0.1:4186/ (or $PORT), like the app serves it on the phone.
"""

import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SITE = Path(__file__).resolve().parents[3] / "temp" / "deck-sim-phone" / "site"


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".json": "application/json",
        ".ttf": "font/ttf",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT") or 4186)
    print(f"Phone deck sim preview: http://127.0.0.1:{port}/ ({SITE})", flush=True)
    ThreadingHTTPServer(
        ("127.0.0.1", port), partial(Handler, directory=str(SITE))
    ).serve_forever()
