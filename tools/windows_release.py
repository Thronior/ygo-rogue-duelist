"""Windows installer release assets (user, 2026-11-14).

The Windows app (WebView2 launcher, source in D:/Codex Exports/Yu-Gi-Oh! Rogue Duelist Windows) updates its game
files from the latest stable GitHub release: it downloads the asset named exactly web-X.Y.Z.zip (the hosted
tools/build_pwa.py output) and checks it against GitHub's SHA-256 digest. The installer itself is uploaded with each
release under a fixed name, so releases/latest/download/YGO-Rogue-Windows-Setup.exe always works.
web_deltas() adds web-<old>-to-<new>.delta.gz files for the last three versions; launchers from the rebuilt
installer download one of those (a few MB) and rebuild the exact web ZIP, falling back to the full ZIP.
The installer is built by build.ps1 in the launcher folder, which bundles releases/web-<VERSION>.zip.

check_web_zip() repeats the launcher's archive rules (GameFiles.Extract / IsPlayable / AdaptReplay), so a release
never ships a ZIP that every Windows player would reject.

  python/python.exe tools/windows_release.py            # checks releases/web-<VERSION>.zip
"""

import json, re, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INSTALLER_NAME = 'YGO-Rogue-Windows-Setup.exe'
INSTALLER = ROOT / 'releases/windows' / INSTALLER_NAME
# The launcher's build number, written by build.ps1 -CopyToRelease. Installed launchers since build 2 read it from the
# latest release and update themselves when it is higher (LauncherUpdate.cs, user 2026-11-19).
LAUNCHER_MANIFEST_NAME = 'windows-launcher.json'
LAUNCHER_MANIFEST = ROOT / 'releases/windows' / LAUNCHER_MANIFEST_NAME
# The launcher's limits (GameFiles.Extract): ZIP size, unpacked size, one file's size (bytes) and number of entries.
MAX_ZIP, MAX_EXPANDED, MAX_ENTRY, MAX_ENTRIES = 600_000_000, 1_500_000_000, 30_000_000, 25000
# File types the launcher unpacks; any other file in the ZIP makes it refuse the update.
EXTENSIONS = {
    '.js',
    '.mjs',
    '.json',
    '.html',
    '.css',
    '.wasm',
    '.zip',
    '.gz',
    '.png',
    '.jpg',
    '.jpeg',
    '.webp',
    '.gif',
    '.svg',
    '.ico',
    '.woff',
    '.woff2',
    '.ttf',
    '.otf',
    '.mp3',
    '.wav',
    '.ogg',
    '.flac',
    '.webmanifest',
    '.txt',
    '.md',
    '.map',
    '.avif',
    '.dat',
    '.bin',
    '.webm',
    '.mp4',
    '.m4a',
}
# Longest entry path the launcher accepts (characters).
MAX_PATH_CHARS = 240
# The Unix mode sits in the high 16 bits of a ZIP entry's external attributes: its file type bits (0xF000) must say
# none, directory (0x4000) or regular file (0x8000). The Windows reparse point attribute (0x400) marks a link.
UNIX_FILE_TYPE = 0xF000
UNIX_DIRECTORY = 0x4000
UNIX_REGULAR_FILE = 0x8000
WINDOWS_REPARSE_POINT = 0x400
# windows-launcher.json may be this many seconds older than the installer (both come from one build.ps1 run).
MANIFEST_CLOCK_SLACK = 120
# Files the launcher checks for (IsPlayable). SEGMENT and DEVICE refuse path parts Windows can't store: reserved
# characters and device names such as CON or COM1.
REQUIRED = ('index.html', 'mobile.js', 'campaign-files.json', 'engine-data.json', 'live-version.json')
SEGMENT = re.compile(r'^[^<>:"/\\|?*\x00-\x1f]+$')
DEVICE = re.compile(r'^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[0-9¹²³]|LPT[0-9¹²³])$', re.I)
# The launcher writes replay files by appending to this exact line of replays.js.
REPLAY_ANCHOR = (
    'uploaded:old?.steps===copy.responses.length&&old?.ended===copy.ended?old.uploaded:false,ended:copy.ended});'
)


def web_zip(version):
    """releases/web-<version>.zip, the hosted web build of that version."""
    return ROOT / 'releases' / f'web-{version}.zip'


def check_web_zip(path, version):
    """Raises AssertionError when a Windows launcher would refuse or half-work with this ZIP."""
    path = Path(path)
    assert path.is_file(), f'Missing {path}'
    assert path.stat().st_size <= MAX_ZIP, 'web ZIP is over the launcher limit'
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
        assert 1 <= len(infos) <= MAX_ENTRIES, f'{len(infos)} entries'
        seen, total, names = set(), 0, set()
        for entry in infos:
            entry_path = entry.filename[:-1] if entry.is_dir() else entry.filename
            parts = entry_path.split('/')
            assert len(entry_path) <= MAX_PATH_CHARS and entry_path.lower() not in seen, 'Bad entry ' + entry_path
            seen.add(entry_path.lower())
            for part in parts:
                assert (
                    part not in ('.', '..')
                    and SEGMENT.match(part)
                    and not part.endswith(('.', ' '))
                    and not DEVICE.match(part.split('.')[0].rstrip())
                ), 'Unsafe entry ' + entry_path
            # Unix file type only none, directory or regular file, and no Windows reparse point: links are refused.
            assert ((entry.external_attr >> 16) & UNIX_FILE_TYPE) in (
                0,
                UNIX_DIRECTORY,
                UNIX_REGULAR_FILE,
            ) and not entry.external_attr & WINDOWS_REPARSE_POINT, 'Linked entry ' + entry_path
            if entry.is_dir():
                continue
            ext = Path(entry_path).suffix.lower()
            assert ext in EXTENSIONS or parts[-1] in ('_headers', 'LICENSE'), (
                'Launcher rejects file type: ' + entry_path
            )
            assert entry.file_size <= MAX_ENTRY, 'Entry too large: ' + entry_path
            total += entry.file_size
            names.add(entry_path)
        assert total <= MAX_EXPANDED, 'Expanded bundle too large'
        missing = [required for required in REQUIRED if required not in names]
        assert not missing, f'Missing {missing}'
        assert json.loads(archive.read('live-version.json'))['version'] == version, (
            'live-version.json does not match VERSION'
        )
        assert 'web-boot.js' in archive.read('index.html').decode('utf8'), (
            'index.html must boot through web-boot.js (hosted build, not --bundle-artwork)'
        )
        assert 'startup-assets.json' in names, 'startup-assets.json missing (launcher artwork preload)'
        if 'replays.js' in names:
            assert REPLAY_ANCHOR in archive.read('replays.js').decode('utf8'), (
                'replays.js changed: the launcher can no longer save replay files (update REPLAY_ANCHOR and the launcher)'
            )
    return len(names)


def assets(version):
    """{release asset name: local file} the Windows app needs on every release."""
    assert INSTALLER.is_file(), f'Missing Windows installer {INSTALLER}'
    assert LAUNCHER_MANIFEST.is_file(), f'Missing {LAUNCHER_MANIFEST}: rebuild Setup with build.ps1 -CopyToRelease'
    assert LAUNCHER_MANIFEST.stat().st_mtime >= INSTALLER.stat().st_mtime - MANIFEST_CLOCK_SLACK, (
        'windows-launcher.json is older than the installer: rebuild with build.ps1 -CopyToRelease'
    )
    json.loads(LAUNCHER_MANIFEST.read_text())['build']
    check_web_zip(web_zip(version), version)
    return {
        f'web-{version}.zip': web_zip(version),
        INSTALLER_NAME: INSTALLER,
        LAUNCHER_MANIFEST_NAME: LAUNCHER_MANIFEST,
        **web_deltas(version),
    }


def web_deltas(version, count=3):
    """{web-<old>-to-<version>.delta.gz: file} from the last `count` earlier web ZIPs in releases/.
    Launchers since the 0.2.33 installer rebuild the exact web-<version>.zip from the ZIP they run
    (tools/android_delta.py format, checked against the full ZIP's GitHub digest), so an update downloads
    a few MB instead of ~230 MB. Older launchers and any failure use the full ZIP."""
    from android_delta import create

    key = lambda v: tuple(map(int, v.split('.')))
    older = sorted(
        (
            match[1]
            for zip_path in (ROOT / 'releases').glob('web-*.zip')
            if (match := re.fullmatch(r'web-(\d+\.\d+\.\d+)\.zip', zip_path.name)) and key(match[1]) < key(version)
        ),
        key=key,
    )[-count:]
    target = web_zip(version)
    out = {}
    for old in older:
        delta = ROOT / 'releases' / f'web-{old}-to-{version}.delta.gz'
        if not delta.exists() or delta.stat().st_mtime < target.stat().st_mtime:
            create(web_zip(old), target, delta)
        if delta.stat().st_size < target.stat().st_size // 2:
            out[delta.name] = delta
        else:
            delta.unlink()
    return out


if __name__ == '__main__':
    v = (ROOT / 'VERSION').read_text().strip()
    p = Path(sys.argv[1]) if len(sys.argv) > 1 else web_zip(v)
    print(p.name, 'OK for the Windows launcher,', check_web_zip(p, v if len(sys.argv) < 3 else sys.argv[2]), 'files')
