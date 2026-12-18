"""Build the installable web edition without changing native Android/desktop files.

Usage: python tools/build_pwa.py --output <directory>
Run tools/build_android.py --sync-only first when campaign/assets have changed.
"""

import argparse
import hashlib
import json
import re
import shutil
import sys
import zipfile
from pathlib import Path

import safe_write
from PIL import Image

safe_write.install()


def patch(pattern, replacement, text, what, count=1):
    """text with every match of pattern replaced; fails the build unless there are exactly count matches.

    The client is formatted with Prettier (npm run js:fix), so the patterns below accept either quote and any
    whitespace instead of one exact spelling: a patch that silently matched nothing would ship an unpatched build.
    """
    text, n = re.subn(pattern, lambda m: replacement, text)
    assert n == count, f"{what}: expected {count} match(es), found {n}"
    return text


SAVE_KEY = r"""["']shadow-run-mobile["']"""


def route_saves_through_web_storage(text):
    """mobile.js with every web save and load sent through webStorage (pwa-storage.js)."""
    # Every save and load must go through webStorage (IndexedDB). v0.2.44 shipped a persist() reworded to
    # "else try{localStorage.setItem(...)}catch{...}", which the old single pattern missed, so web saves went to
    # localStorage while loads read IndexedDB (progress lost on reload, Discord 2026-11-25). Fail the build instead.
    # Dec 8: persist() frees room in localStorage before a big save (storeWithRoom); the web build still saves to IndexedDB.
    text = patch(
        r"else\s*try\s*\{\s*(?:storeWithRoom\(\s*localStorage\s*,|localStorage\.setItem\()\s*"
        + SAVE_KEY
        + r"\s*,\s*data\s*\)\s*;?\s*\}\s*catch\s*\{\s*throw\s+Error\(\s*SAVE_FAILED\s*\)\s*;?\s*\}",
        "else await webStorage.saveGame(data);",
        text,
        "persist() web save",
    )
    text = patch(
        r"else\s+localStorage\.setItem\(\s*" + SAVE_KEY + r"\s*,\s*data\s*\)",
        "else await webStorage.saveGame(data)",
        text,
        "recovered progress web save",
    )
    text = patch(
        r"localStorage\.getItem\(\s*" + SAVE_KEY + r"\s*\)\s*\|\|\s*[\"']\{\}[\"']",
        "await webStorage.load()",
        text,
        "web save loads",
        count=2,
    )
    assert not re.search(SAVE_KEY, text), (
        "mobile.js still reads or writes the web save outside webStorage"
    )
    return text


def build(root, out, templates, bundle_artwork=False):
    sys.path.insert(0, str(root / "tools"))
    from mobile_bundle import web_files
    from package_assets import EXTRA_DIR, packaged_files

    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise SystemExit(
            "Output directory must be empty; choose a new build directory."
        )
    web = root / "android/web"
    scripts = None
    # WebP images, only the card scripts/data a duel can reach, no unused textures (tools/package_assets.py).
    for relative, source in packaged_files(web, list(web_files(web))):
        if relative.as_posix() == "scripts.json":
            scripts = json.loads(source)
            continue
        target = out / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(source, bytes):
            target.write_bytes(source)
        else:
            shutil.copy2(source, target)
    chunks = []
    chunk = {}
    size = 0
    for name, script in scripts.items():
        cost = len(json.dumps({name: script}, ensure_ascii=False).encode())
        if chunk and size + cost > 8 * 1024 * 1024:
            chunks.append(chunk)
            chunk = {}
            size = 0
        chunk[name] = script
        size += cost
    if chunk:
        chunks.append(chunk)
    paths = []
    for i, chunk in enumerate(chunks):
        name = f"scripts-{i}.json"
        paths.append(name)
        (out / name).write_text(json.dumps(chunk, ensure_ascii=False), encoding="utf8")
    engine = out / "src/engine/engine.js"
    text = engine.read_text(encoding="utf8")
    text = patch(
        r"""fetch\(\s*["']scripts\.json["']\s*\)\.then\(\s*\(?r\)?\s*=>\s*r\.json\(\)\s*\)""",
        "Promise.all("
        + json.dumps(paths)
        + '.map(url=>fetch(url).then(r=>{if(!r.ok)throw Error("Could not load card scripts");return r.json()}))).then(parts=>Object.assign({},...parts))',
        text,
        "engine.js card scripts fetch",
    )
    engine.write_text(text, encoding="utf8")
    for name in ["pwa-storage.js", "pwa.js", "pwa.css"]:
        shutil.copy2(templates / name, out / name)
    mobile = out / "mobile.js"
    text = mobile.read_text(encoding="utf8")
    text = "import {webStorage} from './pwa-storage.js';\n" + text
    text = route_saves_through_web_storage(text)
    text = text.replace(
        "Updating the app keeps your save.",
        "Web updates keep your saves. Export a backup before clearing browser data.",
    )
    text = patch(
        r"""(?=\$\{btn\(\s*["']How to Play["']\s*,\s*["']tutorial["']\s*\)\})""",
        '<button id="web-app-options">Install, offline play &amp; save backups</button>',
        text,
        "Settings › About buttons",
    )
    marker = '<small style="padding-bottom:8px">Fan Experiment'
    assert marker in text
    text = text.replace(
        marker,
        '<button class="web-install-menu" data-web-install>Download the app</button>'
        + marker,
        1,
    )
    text = text.replace(
        "esc(e.message)",
        "esc(e.message||'Storage or game files could not be loaded. Check browser storage permissions and available space.')",
    )
    text = text.replace(
        '<button id="retry-startup">Retry loading</button>',
        '<button id="retry-startup">Retry loading</button><button data-web-install>Save backups and offline settings</button>',
    )
    mobile.write_text(text, encoding="utf8")
    # Export dedicated icons; the original game artwork is preserved.
    with Image.open(root / "assets/zgo rogue iconArtboard 1.png") as source:
        for size in [180, 192, 512]:
            source.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS).save(
                out / f"icon-{size}.png"
            )
    manifest = dict(
        id="./",
        name="Yu-Gi-Oh: Rogue Duelist",
        short_name="YGO Rogue",
        start_url="./",
        scope="./",
        display="standalone",
        background_color="#081923",
        theme_color="#102936",
        orientation="any",
        icons=[
            dict(src=f"icon-{s}.png", sizes=f"{s}x{s}", type="image/png", purpose="any")
            for s in [192, 512]
        ],
    )
    (out / "manifest.webmanifest").write_text(
        json.dumps(manifest, indent=2), encoding="utf8"
    )
    page = out / "index.html"
    text = (
        page.read_text(encoding="utf8")
        .replace(
            "</head>",
            '<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"><meta name="theme-color" content="#102936"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="YGO Rogue"><link rel="stylesheet" href="pwa.css"></head>',
        )
        .replace("</body>", '<script type="module" src="pwa.js"></script></body>')
    )
    page.write_text(text, encoding="utf8")
    (out / "_headers").write_text(
        "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n/sw.js\n  Cache-Control: no-cache\n/live-version.json\n  Cache-Control: no-store\n/index.html\n  Cache-Control: no-cache\n/manifest.webmanifest\n  Content-Type: application/manifest+json\n/*.wasm\n  Content-Type: application/wasm\n/*.mjs\n  Content-Type: text/javascript\n",
        encoding="utf8",
    )
    entries = {}
    packs = {}
    if bundle_artwork:
        from web_artwork_bundles import pack_artwork

        entries, packs = pack_artwork(out, templates)
        # itch.io counts files and folders (limit 1,000) and every release adds 10 patch-notes sheets plus a folder: pack them
        # into patch-notes/sheets.json, which patch-notes.js reads when index.json says bundled (user, 2026-12-08).
        notes = out / "patch-notes"
        index = json.loads((notes / "index.json").read_text(encoding="utf8"))
        sheets = {}
        for entry in index["versions"]:
            for lang in entry["languages"]:
                sheets[f"{entry['version']}/{lang}"] = (
                    notes / entry["version"] / f"{lang}.html"
                ).read_text(encoding="utf8")
        leftovers = [
            p
            for p in notes.rglob("*")
            if p.is_file()
            and p.name != "index.json"
            and p.relative_to(notes).as_posix().removesuffix(".html") not in sheets
        ]
        assert not leftovers, (
            f"patch-notes files the sheet bundle would drop: {leftovers[:5]}"
        )
        for entry in index["versions"]:
            shutil.rmtree(notes / entry["version"])
        index["bundled"] = True
        (notes / "index.json").write_text(json.dumps(index), encoding="utf8")
        (notes / "sheets.json").write_text(
            json.dumps(sheets, ensure_ascii=False, separators=(",", ":")),
            encoding="utf8",
        )
    else:
        # Hosted builds compare with the live version before booting (web-boot.js). Each itch upload has its own URL.
        text, n = re.subn(
            r'<script type="module" src="mobile\.js(?:\?[^"]*)?"></script>\s*<script type="module" src="pwa\.js"></script>',
            '<script type="module" src="web-boot.js"></script>',
            page.read_text(encoding="utf8"),
        )
        assert n == 1, "Expected one mobile.js + pwa.js entrypoint pair"
        page.write_text(text, encoding="utf8")
        shutil.copy2(templates / "web-boot.js", out / "web-boot.js")
        # Never stored by the offline worker, so it always reflects the deployment.
        (out / "live-version.json").write_text(
            json.dumps(
                dict(version=(root / "VERSION").read_text(encoding="utf8").strip())
            ),
            encoding="utf8",
        )
    # Mods' EDOPro cards (package_assets.EXTRA_DIR) are fetched only by mods that add such cards: the offline copy leaves
    # them out, so it stays the size of the game itself.
    online_only = lambda rel: rel.startswith(EXTRA_DIR + "/")
    (out / "offline-size.json").write_text(
        json.dumps(
            dict(
                bytes=sum(
                    p.stat().st_size
                    for p in out.rglob("*")
                    if p.is_file() and not online_only(p.relative_to(out).as_posix())
                )
            )
        ),
        encoding="utf8",
    )
    worker = templates / ("bundle-sw.js" if bundle_artwork else "pwa-sw.js")
    files = sorted(
        p.relative_to(out).as_posix()
        for p in out.rglob("*")
        if p.is_file()
        and p.name not in ("_headers", "live-version.json")
        and not online_only(p.relative_to(out).as_posix())
    )
    # Per-file content hashes let the offline worker keep one shared copy and download only changed files.
    digest = hashlib.sha256()
    hashes = {}
    for name in files:
        data = (out / name).read_bytes()
        digest.update(name.encode())
        digest.update(data)
        hashes[name] = hashlib.sha256(data).hexdigest()[:16]
    digest.update(worker.read_bytes())
    digest.update(json.dumps(entries, sort_keys=True).encode())
    version = digest.hexdigest()[:16]
    if bundle_artwork:
        boot = out / "bundle-boot.js"
        boot.write_text(
            boot.read_text(encoding="utf8").replace("__BUNDLE_VERSION__", version),
            encoding="utf8",
        )
    sw = (
        worker.read_text(encoding="utf8")
        .replace("__VERSION__", json.dumps(version))
        .replace("__FILES__", json.dumps(files))
        .replace("__HASHES__", json.dumps(hashes, separators=(",", ":")))
        .replace("__ARTWORK__", json.dumps(entries, separators=(",", ":")))
        .replace("__PACKS__", json.dumps(packs))
    )
    (out / "sw.js").write_text(sw, encoding="utf8")
    # itch.io refuses a ZIP with 1,000 or more entries and counts folders too (v0.2.54: 956 files + 52 folders = 1,008).
    every = [p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file()]
    folders = {
        p.as_posix() for f in every for p in Path(f).parents if p.as_posix() != "."
    }
    assert len(every) + len(folders) < (990 if bundle_artwork else 20000), (
        len(every),
        len(folders),
    )
    assert all(
        p.stat().st_size <= 25 * 1024 * 1024 for p in out.rglob("*") if p.is_file()
    )
    report = dict(
        version=version,
        artworkImages=len(entries),
        artworkBundles=len(packs),
        files=len(files),
        bytes=sum(p.stat().st_size for p in out.rglob("*") if p.is_file()),
        scriptChunks=len(chunks),
        scriptCount=len(scripts),
    )
    (out.parent / (out.name + "-build.json")).write_text(json.dumps(report, indent=2))
    with zipfile.ZipFile(
        out.parent / (out.name + ".zip"), "w", zipfile.ZIP_DEFLATED, compresslevel=6
    ) as archive:
        for p in out.rglob("*"):
            if p.is_file():
                archive.write(p, p.relative_to(out).as_posix())
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--root", type=Path, default=Path(__file__).resolve().parents[1]
    )
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--templates", type=Path, default=Path(__file__).parent / "pwa")
    parser.add_argument(
        "--bundle-artwork",
        action="store_true",
        help="Lossless artwork bundles for itch.io (under 1000 files)",
    )
    args = parser.parse_args()
    build(args.root, args.output, args.templates, args.bundle_artwork)
