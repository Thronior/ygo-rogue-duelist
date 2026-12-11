"""One file selection policy for both offline mobile apps.

web_files() decides which files of android/web ship; tools/build_android.py (APK), tools/build_android_test.py and
tools/build_pwa.py (webapp) all use it, then tools/package_assets.py shrinks what it selected.
"""

from pathlib import Path
import subprocess, shutil, json


def web_files(root):
    """Yields (path, path relative to root) for every file of the web folder `root` that ships. Left out: music tracks
    not in assets/music/soundtrack.json, 'potential sound effects' folders, package.json, test-*/tmp-* files,
    ai-backup-* folders and __pycache__. Runs android/test_cpu_parity.mjs first and stops on a failure."""
    # One CPU implementation for solo/tag; fail releases if a separate tag policy appears.
    source = Path(root).resolve().parent.parent
    check = source / 'android/test_cpu_parity.mjs'
    if check.exists():
        node = source / 'runtime/ai/node.exe'
        executable = str(node) if node.exists() else shutil.which('node')
        if not executable:
            raise RuntimeError('Node is required to verify shared solo/tag CPU policy.')
        subprocess.run([executable, str(check)], check=True)
    music_manifest = source / 'assets/music/soundtrack.json'
    selected_music = (
        set(json.loads(music_manifest.read_text(encoding='utf8'))['tracks']) if music_manifest.exists() else None
    )
    for p in sorted(Path(root).rglob('*')):
        if not p.is_file():
            continue
        relative = p.relative_to(root)
        if relative.parts[:2] == ('assets', 'music') and selected_music is not None:
            if len(relative.parts) != 3 or p.suffix.lower() != '.m4a' or p.stem not in selected_music:
                continue
        if any(part.casefold() == 'potential sound effects' for part in relative.parts):
            continue
        if p.name == 'package.json' or p.name.startswith(('test-', 'tmp-')):
            continue
        if any(part.startswith('ai-backup-') or part == '__pycache__' for part in relative.parts):
            continue
        yield p, relative
