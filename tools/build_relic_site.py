"""The relic list site (user, Dec 23: "host a site on cloudflare (similar to the press kit) that just has every relic and
relic fusion with all their details. It should also allow for searching and sorting").

Builds exports/relic-site/ (git-ignored) from a game build's content.json, by default the live webapp's, so the site
shows what players play: every relic, shadow relic and fused relic with its picture, price, kind, effect text and the
duelists who start with it, and each fused relic's recipe (the user, Dec 23: "Show the recipes"; --no-recipes leaves
them out). Retired relics are left out. Rebuild and redeploy after each release.

Changes banner (user, Dec 23): every build keeps a snapshot of each relic's name, price, kind, text and recipe for its
game version in tools/relic-site/history/<version>.json (commit it). When the version changed any relic since the
snapshot before it, the site shows "<version> Changes" with what was added, removed or changed.

Cards page (user, Dec 23): cards.html explains every source of card weights (shop singles, categories, packs, rewards)
from tools/relic-site/cards_data.py run on the live build's own Python files, and its calculator runs shop_odds.card_odds
in the same worker. Both pages link to each other.

Relic windows and the weight calculator (user, Dec 23): a click on a relic shows every weight source it is in (Deck
themes, shop categories, loadout lists, base factors), from tools/relic_weights_doc.py run on the live build's own
Python files. The calculator runs the live build's shop code (tools/relic-site/shop_odds.py) in the browser under
Pyodide, in a worker, with the game's files (game-files.json, copied from the live campaign-files.json).

  python tools/build_relic_site.py [--content <content.json path or URL>] [--no-recipes]
  python tools/build_relic_site.py --snapshot <content.json> <version>   (only write a history snapshot)
Kept in step with the live game by tools/update_relic_site.py (after each release and hourly): it rebuilds and deploys
when the live version differs from the site's site-version.json. By hand (from multiplayer/cloudflare):
  ../../runtime/ai/node.exe node_modules/wrangler/bin/wrangler.js pages deploy ../../exports/relic-site \
      --project-name ygo-rogue --branch relics --commit-dirty=true
  -> https://relics.ygo-rogue.pages.dev
"""

from __future__ import annotations

import html
import json
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
LIVE = "https://ygo-rogue.pages.dev/"
OUT = ROOT / "exports/relic-site"
RELIC_ART = ROOT / "android/web/public/assets/relics"
SITE = ROOT / "tools/relic-site"
HISTORY = SITE / "history"
PYODIDE = ROOT / "android/web/pyodide"
KINDS = {
    "offense": "Offense",
    "defense": "Defense",
    "economy": "Economy",
    "draw": "Draw",
    "healing": "Healing",
    "summoning": "Summoning",
    "summon": "Summoning",
    "other": "Other",
}


def fetch(src: str) -> bytes:
    if src.startswith("http"):
        req = urllib.request.Request(src, headers={"User-Agent": "relic-site-build"})
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read()
    return Path(src).read_bytes()


def art_file(art) -> Path | None:
    for p in (RELIC_ART / str(art), RELIC_ART / f"{art}.jpg"):
        if p.is_file():
            return p
    return None


def _vkey(v: str):
    return tuple(int(x) for x in v.split(".") if x.isdigit())


def snapshot(c) -> dict:
    """{key: {name, price, type, text[, recipe, needed]}} of a content.json, retired relics left out."""
    fused = set(c.get("fusedRelics") or [])
    retired = set(c.get("retiredArtifacts") or [])
    names = {k: v[0] for k, v in c["artifacts"].items()}
    recipes = c.get("fusionMaterials") or {}
    out = {}
    for key, row in c["artifacts"].items():
        if key in retired:
            continue
        e = dict(
            name=row[0],
            price=row[1],
            type=(
                "fused"
                if key in fused
                else "shadow" if key.startswith("cursed_") else "relic"
            ),
            text=row[2],
        )
        if key in recipes:
            e["recipe"] = sorted(names[p] for p in recipes[key]["pieces"] if p in names)
            e["needed"] = recipes[key].get("needed", len(e["recipe"]))
        out[key] = e
    return out


def write_snapshot(c, version: str) -> dict:
    snap = snapshot(c)
    HISTORY.mkdir(parents=True, exist_ok=True)
    (HISTORY / f"{version}.json").write_text(
        json.dumps(snap, ensure_ascii=False, indent=0, sort_keys=True) + "\n",
        encoding="utf8",
        newline="\n",
    )
    return snap


def changes(version: str, new: dict) -> list:
    """What changed for relics since the snapshot before this version: [{key, name, what, old, new}]."""
    older = sorted(
        (p for p in HISTORY.glob("*.json") if _vkey(p.stem) < _vkey(version)),
        key=lambda p: _vkey(p.stem),
    )
    if not older:
        return []
    old = json.loads(older[-1].read_text(encoding="utf8"))
    out = []
    for key in sorted(
        set(old) | set(new), key=lambda k: (new.get(k) or old[k])["name"].casefold()
    ):
        a, b = old.get(key), new.get(key)
        if a is None:
            out.append(dict(key=key, name=b["name"], what="added", new=b["text"]))
        elif b is None:
            out.append(dict(key=key, name=a["name"], what="removed", old=a["text"]))
        else:
            for field in ("name", "price", "type", "text", "recipe", "needed"):
                if a.get(field) != b.get(field):
                    out.append(
                        dict(
                            key=key,
                            name=b["name"],
                            what=field,
                            old=a.get(field),
                            new=b.get(field),
                        )
                    )
    return out


def game_data(version_dir: Path):
    """The live build's game files: unpacked for weights_data.py and cards_data.py (the relic weights and the Cards page),
    copied whole for the calculators' worker."""
    raw = fetch(LIVE + "campaign-files.json")
    (OUT / "game-files.json").write_bytes(raw)
    for name, text in json.loads(raw).items():
        p = version_dir / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf8")

    def run(script):
        return json.loads(
            subprocess.run(
                [sys.executable, "-I", "-B", str(SITE / script), str(version_dir)],
                capture_output=True,
                text=True,
                encoding="utf8",
                check=True,
            ).stdout
        )

    return run("weights_data.py"), run("cards_data.py")


def main(source: str, recipes: bool) -> None:
    c = json.loads(fetch(source))
    version = (
        json.loads(fetch(LIVE + "live-version.json"))["version"]
        if source.startswith(LIVE)
        else (ROOT / "VERSION").read_text(encoding="utf8").strip()
    )
    OUT.mkdir(parents=True, exist_ok=True)
    changed = changes(version, write_snapshot(c, version))
    if not recipes:
        changed = [x for x in changed if x["what"] not in ("recipe", "needed")]
    with tempfile.TemporaryDirectory() as tmp:
        weights, cards = game_data(Path(tmp))
    for name in ("shop_odds.py", "worker.js", "game-run.js"):
        shutil.copy2(SITE / name, OUT / name)
    # The feature names the Cards page's calculator explains weights with (tag_label), loaded by worker.js.
    shutil.copy2(ROOT / "tools/relic_weights_doc.py", OUT / "relic_weights_doc.py")
    if (OUT / "pyodide").exists():
        shutil.rmtree(OUT / "pyodide")
    (OUT / "pyodide").mkdir()
    for name in (
        "pyodide.asm.js",
        "pyodide.asm.wasm",
        "python_stdlib.zip",
        "pyodide-lock.json",
    ):
        shutil.copy2(PYODIDE / name, OUT / "pyodide" / name)
    # Served as .js: some servers send .mjs as text/plain, which a module worker refuses to import.
    shutil.copy2(PYODIDE / "pyodide.mjs", OUT / "pyodide" / "pyodide.esm.js")
    names = {k: v[0] for k, v in c["artifacts"].items()}
    starting: dict[str, list[str]] = {}
    for ch in c["characters"]:
        if ch.get("starting_relic") and ch.get("name"):
            starting.setdefault(ch["starting_relic"], []).append(ch["name"])
    fused = set(c.get("fusedRelics") or [])
    retired = set(c.get("retiredArtifacts") or [])
    recipes_of = c.get("fusionMaterials") or {}
    # Pictures are kept between builds (a picture is redrawn when its source is newer); the rest is written again.
    (OUT / "img").mkdir(parents=True, exist_ok=True)
    keep = set()
    rows = []
    for key, row in c["artifacts"].items():
        if key in retired:
            continue
        name, price, text = row[0], row[1], row[2]
        info = c["artifactInfo"].get(key, {})
        kind = (
            "fused"
            if key in fused
            else "shadow" if key.startswith("cursed_") else "relic"
        )
        entry = dict(
            key=key,
            name=name,
            price=price,
            text=text,
            tag=KINDS.get(info.get("tag"), "Other"),
            type=kind,
            starts=sorted(set(starting.get(key, []))),
        )
        if info.get("parts"):
            entry["parts"] = [names[p] for p in info["parts"] if p in names]
        if recipes and key in recipes_of:
            entry["recipe"] = [
                names[p] for p in recipes_of[key]["pieces"] if p in names
            ]
            entry["needed"] = recipes_of[key].get("needed", len(entry["recipe"]))
            # Fixed pieces first, then "any N of" the rest, as the game's recipe window shows it (Unstable DNA).
            req = [names[p] for p in recipes_of[key].get("required", []) if p in names]
            if req:
                entry["required"] = req
        src = art_file(info.get("art"))
        if src and src.suffix.lower() == ".svg":
            shutil.copy2(src, OUT / "img" / f"{key}.svg")
            entry["img"] = f"img/{key}.svg"
        elif src:
            dest = OUT / "img" / f"{key}.webp"
            if not dest.exists() or dest.stat().st_mtime < src.stat().st_mtime:
                with Image.open(src) as im:
                    im = im.convert("RGBA")
                    im.thumbnail((240, 240), Image.Resampling.LANCZOS)
                    im.save(dest, "WEBP", quality=82, method=4)
            entry["img"] = f"img/{key}.webp"
        if "img" in entry:
            keep.add(entry["img"].split("/")[1])
        rows.append(entry)
    for old in (OUT / "img").iterdir():
        if old.name not in keep:
            old.unlink()
    rows.sort(key=lambda r: r["name"].casefold())
    (OUT / "relics.js").write_text(
        "window.RELICS="
        + json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
        + ";\nwindow.CHANGES="
        + json.dumps(
            dict(version=version, items=changed),
            ensure_ascii=False,
            separators=(",", ":"),
        )
        + ";\nwindow.WEIGHTS="
        + json.dumps(weights, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf8",
    )
    # The Cards page (user, Dec 23): every card-weight source, from tools/relic-site/cards_data.py on the live build.
    cards["characters"] = weights.get("characters", [])
    # Every relic, fused ones too: the fused bonus-stock relics (Harpie Lady Sisters' Nest...) change card weights.
    cards["relics"] = {r["key"]: r["name"] for r in rows}
    cards["relic_img"] = {r["key"]: r["img"] for r in rows if r.get("img")}
    (OUT / "cards.js").write_text(
        "window.CARDW="
        + json.dumps(cards, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf8",
    )
    for name in ("index.html", "cards.html"):
        page = (SITE / name).read_text(encoding="utf8")
        page = page.replace("{{VERSION}}", html.escape(version)).replace(
            "{{COUNT}}", str(len(rows))
        )
        (OUT / name).write_text(page, encoding="utf8")
    # The game version this build is from: tools/update_relic_site.py compares it with the live game's to know when to rebuild.
    (OUT / "site-version.json").write_text(
        json.dumps(
            dict(
                version=version,
                built=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            )
        )
        + "\n",
        encoding="utf8",
    )
    shutil.copy2(ROOT / "assets/img/zgo rogue iconArtboard 1.png", OUT / "icon.png")
    with Image.open(OUT / "icon.png") as im:
        im.convert("RGBA").resize((96, 96), Image.Resampling.LANCZOS).save(
            OUT / "icon.png"
        )
    size = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    counts = {
        t: sum(r["type"] == t for r in rows) for t in ("relic", "shadow", "fused")
    }
    print(
        f"{len(rows)} relics {counts}, {len(changed)} changes in {version}, {len(cards['sections'])} card-weight sections, "
        f"{size / 1e6:.1f} MB in {OUT}"
    )


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--snapshot" in args:
        at = args.index("--snapshot")
        print(
            len(write_snapshot(json.loads(fetch(args[at + 1])), args[at + 2])), "relics"
        )
        sys.exit(0)
    src = (
        args[args.index("--content") + 1]
        if "--content" in args
        else LIVE + "content.json"
    )
    main(src, "--no-recipes" not in args)
