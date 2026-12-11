"""Lossless, bounded-size JPEG bundles for the web and itch.io build only.

Called by tools/build_pwa.py --bundle-artwork. itch.io accepts under 1,000 files, so the card art and other pictures
are concatenated unchanged into artwork-NN-<hash>.bin files of up to 8 MB; tools/pwa/bundle-sw.js serves each picture
back at its original URL from its slice. Also boots index.html through bundle-boot.js and patches card-assets.js
(the two snippets below must stay findable in that file).
"""

import hashlib, re


def pack_artwork(out, templates):
    """Bundles the pictures of the build folder `out` (deleting the originals); returns (entries, packs):
    picture path -> [bundle name, byte offset, byte length], and bundle name -> size in bytes."""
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
            for path in out.rglob('*.jpg')
            if path.relative_to(out).as_posix().split('/', 2)[:2] != ['assets', 'menu']
        ]
        + list((out / 'assets/relics').glob('*.png'))
        # Icon PNGs too (v0.2.46 reached 1,010 files): the worker serves .png entries as image/png, like relics.
        + list((out / 'assets/icons').rglob('*.png'))
        # Opponent sprite PNGs too (v0.2.54 reached 1,008 entries: itch counts folders as well as files).
        + list((out / 'assets/opponents').glob('*.png'))
    )

    def flush():
        """Writes the pictures gathered so far as one bundle, checking every slice against its source file."""
        if not data:
            return
        digest = hashlib.sha256(data).hexdigest()
        name = f'artwork-{len(packs):02}-{digest[:12]}.bin'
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
    page = out / 'index.html'
    text = page.read_text(encoding='utf8')
    text, n = re.subn(
        r'<script type="module" src="mobile\.js(?:\?[^"]*)?"></script><script type="module" src="pwa\.js"></script>',
        '<script type="module" src="bundle-boot.js"></script>',
        text,
    )
    assert n == 1, 'Expected one mobile.js + pwa.js entrypoint pair'
    page.write_text(text, encoding='utf8')
    (out / 'bundle-boot.js').write_bytes((templates / 'bundle-boot.js').read_bytes())
    page = out / 'card-assets.js'
    text = page.read_text(encoding='utf8')
    # Bundled builds read artwork from the bundles, never from the Cache API, and load it in a fixed id order.
    # Matched with layout-free patterns because card-assets.js is formatted (docs/STYLE_GUIDE.md).
    text, n = re.subn(r'const cache\s*=[^;]*;', 'const cache = null;', text, count=1)
    assert n == 1, 'card-assets.js: const cache declaration not found'
    text, n = re.subn(
        r'(const ids\s*=\s*\[\s*\.\.\.new Set\(cards\.map\(\s*\(?c\)?\s*=>\s*Number\(c\.id\)\s*\)\)\s*\])\s*;',
        r'\1.sort((a, b) => String(a).localeCompare(String(b)));',
        text,
        count=1,
    )
    assert n == 1, 'card-assets.js: const ids declaration not found'
    page.write_text(text, encoding='utf8')
    return entries, packs
