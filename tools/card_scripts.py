"""Card scripts: EDOPro's official scripts (a git submodule) plus this game's own changes, combined at build time.

Where the scripts come from:
- third_party/CardScripts: ProjectIgnis/CardScripts, untouched, pinned to one upstream commit (a git submodule;
  `git submodule status` shows which). After cloning the game, run
  `git submodule update --init --depth 1` once (this tool does it when the scripts are missing).
- card-scripts/: every script this game adds or changes, at the same relative path as upstream (card-scripts/
  official/c123.lua replaces upstream's official/c123.lua). card-scripts/README.md says why each file is there.

What is generated from them (never edit these by hand; they are not in git):
- runtime/script: upstream with card-scripts/ laid over it. The Python tools and tests read card scripts here.
- android/web/public/scripts.json: the scripts the game's engine runs: upstream's root and official/ scripts with
  card-scripts/ applied, plus the pre-errata cards, custom cards and the randomizer's shared library.

To move to a newer EDOPro version: `git -C third_party/CardScripts fetch` and check out the new commit, run this tool,
then compare each changed upstream file with its card-scripts/ copy (`git -C third_party/CardScripts diff OLD NEW --
<path>`) and carry the upstream fix into our copy where it applies.

Usage: py -3 tools/card_scripts.py   (writes runtime/script and android/web/public/scripts.json)
"""

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = ROOT / "third_party/CardScripts"
OURS = ROOT / "card-scripts"
RUNTIME = ROOT / "runtime/script"
WEB = ROOT / "android/web"
# Upstream repository files that are not scripts; card-scripts/README.md is ours.
NOT_SCRIPTS = {"README.md", "CONTRIBUTING.md", "MODERNIZING.md"}


def ensure_upstream():
    """Checks out the CardScripts submodule if this clone has not done so yet."""
    if not (UPSTREAM / "constant.lua").is_file():
        subprocess.run(
            [
                "git",
                "submodule",
                "update",
                "--init",
                "--depth",
                "1",
                "third_party/CardScripts",
            ],
            cwd=ROOT,
            check=True,
        )


def _files(folder, skip=()):
    """{relative posix path: file} for every file under `folder`, leaving out dot folders and `skip` names."""
    found = {}
    for path in folder.rglob("*"):
        relative = path.relative_to(folder).as_posix()
        if (
            path.is_file()
            and not any(part.startswith(".") for part in relative.split("/"))
            and relative not in skip
        ):
            found[relative] = path
    return found


def sources():
    """{relative path: file} of the combined scripts: upstream, with card-scripts/ replacing or adding files."""
    ensure_upstream()
    combined = _files(UPSTREAM, NOT_SCRIPTS)
    combined.update(_files(OURS, {"README.md"}))
    return dict(sorted(combined.items()))


def _text(path):
    """A script's text with LF line endings (a Windows checkout of the submodule may have CRLF)."""
    return path.read_bytes().replace(b"\r\n", b"\n").decode("utf8")


def sync_runtime():
    """Writes runtime/script from sources(): changed files only, and removes files that are no longer there."""
    wanted = sources()
    written = 0
    for relative, source in wanted.items():
        target = RUNTIME / relative
        data = source.read_bytes().replace(b"\r\n", b"\n")
        if not target.is_file() or target.read_bytes() != data:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            written += 1
    removed = 0
    if RUNTIME.is_dir():
        for relative, path in _files(RUNTIME).items():
            if relative not in wanted:
                path.unlink()
                removed += 1
        for folder in sorted(
            (p for p in RUNTIME.rglob("*") if p.is_dir()), key=lambda p: -len(p.parts)
        ):
            if not any(folder.iterdir()):
                folder.rmdir()
    return written, removed


def bundle():
    """{script name: text} the engine runs, in a fixed order (android/web/public/scripts.json)."""
    sys.path.insert(0, str(ROOT))
    sys.path.insert(0, str(ROOT / "game"))
    import game_path

    game_path.install()
    import custom_cards

    combined = sources()
    scripts = {}
    # Upstream's root scripts (constant.lua, utility.lua, proc_*.lua ...) and every official card, by path order.
    for relative, source in combined.items():
        if relative.endswith(".lua") and (
            relative.count("/") == 0 or relative.startswith("official/")
        ):
            scripts[relative.rsplit("/", 1)[-1]] = _text(source)
    # Randomized cards (random_cards.py): every one runs on this shared block library.
    scripts["randomizer.lua"] = (ROOT / "data/randomizer/randomizer.lua").read_text(
        encoding="utf8"
    )
    # utility.lua (card-scripts/) loads rogue-rng.lua, the game's seeded random numbers.
    assert 'Duel.LoadScript("rogue-rng.lua")' in scripts["utility.lua"]
    # Pre-errata versions run under the original passcode, so they must not name their own EDOPro variant ID.
    pre_errata = json.loads((ROOT / "data/pre-errata.json").read_text(encoding="utf8"))[
        "cards"
    ]
    for card, row in pre_errata.items():
        assert row["script"] in combined, row["script"]
        text = _text(combined[row["script"]])
        assert Path(row["script"]).stem[1:] not in text, row["script"]
        scripts[f"c{card}.lua"] = text
    # The game's own cards (custom_cards.py) keep their scripts in card-scripts/custom/.
    for card in custom_cards.CARDS:
        scripts[f"c{card['id']}.lua"] = _text(OURS / f"custom/c{card['id']}.lua")
    return scripts


def write_bundle():
    """Writes android/web/public/scripts.json (only when it changed) and returns how many scripts it holds."""
    scripts = bundle()
    data = json.dumps(scripts, ensure_ascii=False).encode("utf8")
    target = WEB / "public" / "scripts.json"
    if not target.is_file() or target.read_bytes() != data:
        target.write_bytes(data)
    return len(scripts)


if __name__ == "__main__":
    written, removed = sync_runtime()
    print(f"runtime/script: {written} files written, {removed} removed")
    print(f"android/web/public/scripts.json: {write_bundle()} scripts")
