import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

os.chdir(Path(__file__).resolve().parents[1] / "android/web")

# android/web/public (Vite's publicDir) ships at the app's root: serve a file from there when android/web has none.
_translate = SimpleHTTPRequestHandler.translate_path


def _translate_with_public(self, path):
    found = _translate(self, path)
    if not os.path.exists(found):
        public = _translate(self, "/public" + path)
        if os.path.isfile(public):
            return public
    return found


SimpleHTTPRequestHandler.translate_path = _translate_with_public
SimpleHTTPRequestHandler.extensions_map.update(
    {
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
        ".json": "application/json",
    }
)


def serve(handler, default):
    """Serve on $PORT, else the default port, moving to the next free one so parallel sessions don't collide."""
    import os
    import socket

    wanted = os.environ.get("PORT")
    for port in [int(wanted)] if wanted else range(default, default + 20):
        try:
            server = ThreadingHTTPServer(("127.0.0.1", port), handler)
        except OSError:
            continue
        print(f"Serving on http://127.0.0.1:{port}", flush=True)
        server.serve_forever()
        return
    raise SystemExit(f"No free port from {wanted or default}")


serve(SimpleHTTPRequestHandler, 4181)
