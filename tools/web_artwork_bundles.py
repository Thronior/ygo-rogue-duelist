"""Lossless, bounded-size JPEG bundles for the web and itch.io build only."""

import hashlib
import re


def pack_artwork(out, templates):
    entries = {}
    packs = {}
    data = bytearray()
    pending = []
    # Keep the title carousel art as ordinary static files. These images are
    # requested immediately on the first screen; making them independent of the
    # large artwork bundles lets the menu render even if a bundle is unavailable
    # or its Service Worker cache is stale in a particular browser.
    # Relic PNGs (user-made art) are bundled too: itch.io allows under 1,000 files (v0.2.27 reached 1,008).
    images = sorted(
        [
            path
            for path in out.rglob("*.jpg")
            if path.relative_to(out).as_posix().split("/", 2)[:2] != ["assets", "menu"]
        ]
        + list((out / "assets/relics").glob("*.png"))
        # Icon PNGs too (v0.2.46 reached 1,010 files): the worker serves .png entries as image/png, like relics.
        + list((out / "assets/icons").rglob("*.png"))
        # Opponent sprite PNGs too (v0.2.54 reached 1,008 entries: itch counts folders as well as files).
        + list((out / "assets/opponents").glob("*.png"))
    )

    def flush():
        if not data:
            return
        digest = hashlib.sha256(data).hexdigest()
        name = f"artwork-{len(packs):02}-{digest[:12]}.bin"
        (out / name).write_bytes(data)
        packs[name] = len(data)
        for source, offset, length in pending:
            path = source.relative_to(out).as_posix()
            entries[path] = [name, offset, length]
            assert data[offset : offset + length] == source.read_bytes(), path
            source.unlink()
        data.clear()
        pending.clear()

    for source in images:
        raw = source.read_bytes()
        if data and len(data) + len(raw) > 8 * 1024 * 1024:
            flush()
        pending.append((source, len(data), len(raw)))
        data.extend(raw)
    flush()
    page = out / "index.html"
    text = page.read_text(encoding="utf8")
    text, n = re.subn(
        r'<script type="module" src="mobile\.js(?:\?[^"]*)?"></script>\s*<script type="module" src="pwa\.js"></script>',
        '<script type="module" src="bundle-boot.js"></script>',
        text,
    )
    assert n == 1, "Expected one mobile.js + pwa.js entrypoint pair"
    page.write_text(text, encoding="utf8")
    (out / "bundle-boot.js").write_bytes((templates / "bundle-boot.js").read_bytes())
    page = out / "src/core/card-assets.js"
    text = page.read_text(encoding="utf8")
    # card-assets.js is formatted with Prettier: find its statements by pattern, not by one exact spelling.
    start = re.search(r"\bconst cache\s*=", text).start()
    end = text.index(";", start)
    text = text[:start] + "const cache = null" + text[end:]
    text, n = re.subn(
        r"(const ids\s*=\s*\[\.\.\.new Set\(cards\.map\(\(?c\)?\s*=>\s*Number\(c\.id\)\)\)\])\s*;",
        r"\1.sort((a, b) => String(a).localeCompare(String(b)));",
        text,
    )
    assert n == 1, "card-assets.js card ids not found"
    page.write_text(text, encoding="utf8")
    return entries, packs
