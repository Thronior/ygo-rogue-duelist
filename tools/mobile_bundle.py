"""One file selection policy for both offline mobile apps."""

import json
import shutil
import subprocess
from pathlib import Path


# android/web/public holds the static and generated files (Vite's publicDir): they ship at the root of the app, next to
# the client's own files, exactly where they were before they moved there.
PUBLIC = "public"


def _sources(root):
    """(file, path in the app) for the client in root and its public/ folder, which ships at the app's root."""
    public = root / PUBLIC
    seen = {}
    for base, files in (
        (root, (p for p in root.rglob("*") if PUBLIC != p.relative_to(root).parts[0])),
        (public, public.rglob("*")),
    ):
        for p in files:
            if not p.is_file():
                continue
            relative = p.relative_to(base)
            if relative in seen:
                raise RuntimeError(
                    f"{relative.as_posix()} is both in {root} and in {public}: keep one."
                )
            seen[relative] = p
    # In app-path order, as before public/ existed: the APK's entry order (and so its delta patches) stays the same.
    return sorted(((p, r) for r, p in seen.items()), key=lambda item: item[1])


def web_files(root):
    # One CPU implementation for solo/tag; fail releases if a separate tag policy appears.
    source = Path(root).resolve().parent.parent
    # A missing check fails the build rather than skipping it (tests/js, Vitest; `npm install` provides Vitest).
    check = source / "tests/js/cpu-parity.test.mjs"
    vitest = source / "node_modules/vitest/vitest.mjs"
    if not check.exists():
        raise RuntimeError(f"The CPU parity test is missing: {check}")
    if not vitest.exists():
        raise RuntimeError(
            "Vitest is required to verify shared solo/tag CPU policy: run `npm install`."
        )
    node = source / "runtime/ai/node.exe"
    executable = str(node) if node.exists() else shutil.which("node")
    if not executable:
        raise RuntimeError("Node is required to verify shared solo/tag CPU policy.")
    subprocess.run(
        [executable, str(vitest), "run", check.relative_to(source).as_posix()],
        cwd=source,
        check=True,
    )
    music_manifest = source / "assets/music/soundtrack.json"
    selected_music = (
        set(json.loads(music_manifest.read_text(encoding="utf8"))["tracks"])
        if music_manifest.exists()
        else None
    )
    for p, relative in _sources(Path(root)):
        if relative.parts[:2] == ("assets", "music") and selected_music is not None:
            if (
                len(relative.parts) != 3
                or p.suffix.lower() != ".m4a"
                or p.stem not in selected_music
            ):
                continue
        if any(part.casefold() == "potential sound effects" for part in relative.parts):
            continue
        if p.name == "package.json" or p.name.startswith(("test-", "tmp-")):
            continue
        if any(
            part.startswith("ai-backup-") or part == "__pycache__"
            for part in relative.parts
        ):
            continue
        yield p, relative
