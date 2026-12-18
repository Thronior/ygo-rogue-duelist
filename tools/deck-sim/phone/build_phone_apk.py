"""Builds YGO Deck Sim, the phone version of the deck balance simulator, as its own Android app.

It is a separate app (com.shadowrun.decksim), not part of the game's APK, webapp or releases: game
updates never touch it, and it is never published. It bundles:
  - the PC tool's page (tools/deck-sim/ui.html) and the shared sim code (sim_shared.mjs, image_pages.mjs),
  - the game's duel engine and CPU (android/web/src/engine/duel.js and everything it imports),
  - the active T1-T3 opponent decks at build time (list_active_decks.py, like the PC tool's live mode),
  - character portraits, backgrounds and card thumbnails for the result images.
Rebuild it after deck or CPU changes; installing the new APK over the old one keeps saved runs.

Usage: python/python.exe tools/deck-sim/phone/build_phone_apk.py [--stage-only] [--install]
  --stage-only  only writes temp/deck-sim-phone/site (for the desktop preview, serve_preview.py)
  --install     installs the APK on a phone connected by USB (adb, USB debugging on)
Output: exports/deck-sim-phone/YGO-Deck-Sim.apk
"""

import json
import os
import re
import shutil
import subprocess
import sys
import time
import zipfile
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
SIM = HERE.parent
ROOT = SIM.parents[1]
WEB = ROOT / "android" / "web"
TEMP = ROOT / "temp" / "deck-sim-phone"
SITE = TEMP / "site"
OUT = SITE / "web"
DEP = ROOT / "dependencies" / "android"
APK = ROOT / "exports" / "deck-sim-phone" / "YGO-Deck-Sim.apk"
sys.path.insert(0, str(ROOT / "tools"))
try:
    import safe_write

    safe_write.install()  # Errno 22 on memory-mapped targets (tools/safe_write.py)
except Exception:
    pass


def log(text):
    print(text, flush=True)


def copy(source, rel):
    dest = OUT / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, dest)


def module_closure(entries):
    """Every module the entry modules import (static and dynamic, relative paths only)."""
    seen, todo = set(), list(entries)
    while todo:
        rel = todo.pop()
        if rel in seen:
            continue
        seen.add(rel)
        text = (WEB / rel).read_text(encoding="utf8")
        for m in re.finditer(
            r"""(?:import|export)\s*(?:[^'"]*?from\s*)?['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)""",
            text,
        ):
            target = os.path.normpath(
                os.path.join(os.path.dirname(rel), m.group(1) or m.group(2))
            ).replace("\\", "/")
            todo.append(target)
    return sorted(seen)


def shrink(source, rel, size, mode=None):
    dest = OUT / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as im:
        im = im.convert(mode or ("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB"))
        im.thumbnail(size, Image.Resampling.LANCZOS)
        if dest.suffix.lower() == ".jpg":
            im.convert("RGB").save(dest, quality=82, optimize=True)
        else:
            im.save(dest, optimize=True)


def stage():
    if SITE.exists():
        shutil.rmtree(SITE)
    OUT.mkdir(parents=True)
    # The page: the PC tool's ui.html, with the phone backend loaded before its script.
    ui = (SIM / "ui.html").read_text(encoding="utf8")
    marker = '<script type="module">'
    assert ui.count(marker) == 1, "ui.html changed: expected one inline module script"
    ui = ui.replace(
        marker, '<script type="module" src="phone-backend.js"></script>\n' + marker
    )
    ui = ui.replace("<title>Deck Balance Sim</title>", "<title>YGO Deck Sim</title>")
    (SITE / "index.html").write_text(ui, encoding="utf8")

    # The game's engine and CPU, the shared sim code and the phone files.
    modules = module_closure(["src/engine/duel.js", "src/ai/cpu-deck-model.js"])
    for rel in modules:
        copy(WEB / rel, rel)
    for name in ("sim_shared.mjs", "image_pages.mjs"):
        copy(SIM / name, name)
    for p in (HERE / "web").iterdir():
        copy(p, p.name)
    for name in ("content.json", "engine-data.json", "scripts.json"):
        copy(WEB / "public" / name, name)
    copy(WEB / "mobile.css", "mobile.css")
    copy(ROOT / "data" / "card-aliases.json", "card-aliases.json")
    log(f"Engine: {len(modules)} modules")

    # Everything the stylesheet and the page draw.
    css = (WEB / "mobile.css").read_text(encoding="utf8")
    page_assets = {
        m.strip("'\"")
        for m in re.findall(r"url\(([^)]+)\)", css)
        if not m.strip("'\"").startswith("data:")
    }
    page_assets |= {
        "textures/AppIcon.png",
        "assets/rogue-duelist-logo.png",
        "assets/menu/28566710.jpg",
        "assets/menu/71625222.jpg",
        "assets/time-wizard.png",
    }
    for rel in sorted(page_assets):
        if (WEB / "public" / rel).is_file():
            copy(WEB / "public" / rel, rel)
        else:
            log(f"  (not in android/web: {rel})")

    # Opponent decks: the campaign's active T1-T3 list right now (same as the PC tool's live mode).
    out = subprocess.run(
        [str(ROOT / "python" / "python.exe"), str(SIM / "list_active_decks.py")],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf8",
        check=True,
    ).stdout
    decks = json.loads(out)["decks"]
    meta = json.loads((WEB / "public" / "content.json").read_text(encoding="utf8"))
    known = {int(c["id"]) for c in meta["cards"] + meta.get("tokenCards", [])}
    for d in decks:
        unknown = [i for i in d["main"] + d.get("extra", []) if int(i) not in known]
        if unknown:
            raise SystemExit(
                f"{d['character']} T{d['tier']} ({d['deckId']}) has card {unknown[0]}, which android/web/public/content.json does not know. Rebuild the game's web files first (tools/build_android.py --sync-only)."
            )
    built = datetime.now()
    source = f"active campaign decks as of {built.strftime('%b %d, %H:%M').replace(' 0', ' ')} (content.py + data/decks/*.ydk)"
    (OUT / "deck-sim-decks.json").write_text(
        json.dumps({"source": source, "decks": decks}), encoding="utf8"
    )
    counts = [sum(1 for d in decks if d["tier"] == t) for t in (1, 2, 3)]
    log(f"Decks: {len(decks)} (T1 {counts[0]}, T2 {counts[1]}, T3 {counts[2]})")

    # Image art at the size the result images draw it (portraits 186 px, faces 40 px, key cards 74 px).
    files = set()
    for i, c in enumerate(meta["characters"]):
        if c.get("sprite") and (WEB / "public" / "assets" / c["sprite"]).is_file():
            shrink(
                WEB / "public" / "assets" / c["sprite"],
                f"assets/{c['sprite']}",
                (320, 320),
            )
            files.add(f"assets/{c['sprite']}")
        bg = c.get("background") or f"character-backgrounds/{i}.jpg"
        if (WEB / "public" / "assets" / bg).is_file():
            shrink(WEB / "public" / "assets" / bg, f"assets/{bg}", (360, 360))
            files.add(f"assets/{bg}")
    for c in meta["cards"]:
        rel = f"assets/cards-thumb/{c['id']}.jpg"
        thumb, full = WEB / rel, WEB / "public" / "assets" / "cards" / f"{c['id']}.jpg"
        if thumb.is_file():
            copy(thumb, rel)
            files.add(rel)
        elif full.is_file():
            shrink(full, rel, (96, 140), "RGB")
            files.add(rel)
    files.add("assets/character-select-background.png")

    with open(SIM / "settings.json", encoding="utf8") as f:
        pc = json.load(f)
    settings = {
        k: pc.get(k, v)
        for k, v in {
            "gamesPerMatchup": 10,
            "customGamesPerMatchup": 10,
            "maxTurns": 80,
            "maxDecisionsPerDuel": 10000,
        }.items()
    }
    settings["workers"] = 0
    (OUT / "deck-sim-build.json").write_text(
        json.dumps(
            {
                "builtAt": built.isoformat(timespec="seconds"),
                "settings": settings,
                "files": sorted(files),
            }
        ),
        encoding="utf8",
    )
    size = sum(p.stat().st_size for p in SITE.rglob("*") if p.is_file())
    log(f"Staged {SITE} ({size / 1e6:.0f} MB)")


def icon(dest):
    """The game's icon with a SIM band, so the two apps are easy to tell apart."""
    with Image.open(ROOT / "android" / "res" / "drawable" / "icon.png") as im:
        im = im.convert("RGBA")
    w, h = im.size
    band = ImageDraw.Draw(im)
    band.rectangle([0, int(h * 0.7), w, h], fill=(122, 31, 31, 235))
    try:
        font = ImageFont.truetype(
            str(WEB / "public" / "assets" / "fonts" / "BebasNeue-Regular.ttf"),
            int(h * 0.26),
        )
    except OSError:
        font = ImageFont.load_default()
    box = band.textbbox((0, 0), "SIM", font=font)
    band.text(
        (
            (w - (box[2] - box[0])) / 2 - box[0],
            h * 0.85 - (box[3] - box[1]) / 2 - box[1],
        ),
        "SIM",
        fill=(255, 236, 190, 255),
        font=font,
    )
    dest.parent.mkdir(parents=True, exist_ok=True)
    im.save(dest)


def build():
    jdk = next((DEP / "jdk").glob("jdk-*"))
    sdk = DEP / "sdk"
    bt = sdk / "android-15"
    platform = sdk / "android-35" / "android.jar"
    build_dir = TEMP / "build"
    if build_dir.exists():
        shutil.rmtree(build_dir)
    classes = build_dir / "classes"
    classes.mkdir(parents=True)

    def run(args):
        subprocess.run([str(x) for x in args], check=True, cwd=build_dir)

    run(
        [
            jdk / "bin/javac.exe",
            "-encoding",
            "UTF-8",
            "-source",
            "8",
            "-target",
            "8",
            "-classpath",
            platform,
            "-d",
            classes,
            *(HERE / "android" / "src").rglob("*.java"),
        ]
    )
    run([jdk / "bin/jar.exe", "cf", build_dir / "classes.jar", "-C", classes, "."])
    run(
        [
            jdk / "bin/java.exe",
            "-cp",
            bt / "lib/d8.jar",
            "com.android.tools.r8.D8",
            "--min-api",
            "29",
            "--lib",
            platform,
            "--output",
            build_dir,
            build_dir / "classes.jar",
        ]
    )
    res = build_dir / "res"
    shutil.copytree(HERE / "android" / "res", res)
    icon(res / "drawable" / "icon.png")
    compiled = build_dir / "compiled"
    compiled.mkdir()
    run([bt / "aapt2.exe", "compile", "--dir", res, "-o", compiled])
    linked = build_dir / "linked"
    linked.mkdir()
    # With --output-to-dir, AAPT2 only writes into resource folders that already exist.
    for folder in res.rglob("*"):
        if folder.is_dir():
            (linked / "res" / folder.relative_to(res)).mkdir(
                parents=True, exist_ok=True
            )
    code = int(time.time() // 60)
    version = datetime.now().strftime("%Y.%m.%d.%H%M")
    run(
        [
            bt / "aapt2.exe",
            "link",
            *sorted(compiled.glob("*.flat")),
            "-o",
            linked,
            "--output-to-dir",
            "--manifest",
            HERE / "android" / "AndroidManifest.xml",
            "-I",
            platform,
            "--replace-version",
            "--version-code",
            str(code),
            "--version-name",
            version,
        ]
    )
    unsigned = build_dir / "unsigned.apk"
    with zipfile.ZipFile(
        unsigned, "w", zipfile.ZIP_DEFLATED, compresslevel=6
    ) as archive:
        for p in sorted(linked.rglob("*")):
            if p.is_file():
                name = p.relative_to(linked).as_posix()
                # Android 11+ rejects APKs whose resource table is compressed.
                archive.write(
                    p,
                    name,
                    compress_type=(
                        zipfile.ZIP_STORED
                        if name == "resources.arsc"
                        else zipfile.ZIP_DEFLATED
                    ),
                )
        archive.write(build_dir / "classes.dex", "classes.dex")
        for p in sorted(SITE.rglob("*")):
            if p.is_file():
                stored = p.suffix.lower() in (".png", ".jpg", ".webp")
                archive.write(
                    p,
                    "assets/site/" + p.relative_to(SITE).as_posix(),
                    compress_type=(
                        zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED
                    ),
                )
    aligned = build_dir / "aligned.apk"
    run([bt / "zipalign.exe", "-f", "4", unsigned, aligned])
    # Signed with the project's private key (same as the game's APK); the package name keeps them apart.
    key = ROOT / "android" / "signing" / "private-experiment.jks"
    APK.parent.mkdir(parents=True, exist_ok=True)
    sign = [jdk / "bin/java.exe", "-jar", bt / "lib/apksigner.jar"]
    run(
        sign
        + [
            "sign",
            "--ks",
            key,
            "--ks-key-alias",
            "shadowrun",
            "--ks-pass",
            "pass:shadowrun-private",
            "--out",
            APK,
            aligned,
        ]
    )
    run(sign + ["verify", APK])
    log(f"APK: {APK} ({APK.stat().st_size / 1024 / 1024:.1f} MiB), version {version}")


def install():
    adb = DEP / "sdk" / "platform-tools" / "adb.exe"
    devices = [
        l.split()[0]
        for l in subprocess.run(
            [str(adb), "devices"], capture_output=True, text=True
        ).stdout.splitlines()[1:]
        if l.strip().endswith("device")
    ]
    if not devices:
        log(
            "No phone found for --install. Plug it in by USB with USB debugging on, or copy the APK to the phone and open it."
        )
        return
    for serial in devices:
        subprocess.run([str(adb), "-s", serial, "install", "-r", str(APK)], check=True)
        log(f"Installed on {serial}.")


if __name__ == "__main__":
    stage()
    if "--stage-only" not in sys.argv:
        build()
        if "--install" in sys.argv:
            install()
