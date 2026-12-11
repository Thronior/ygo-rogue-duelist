"""Publishes a finished release to GitHub: the Android APK, its delta, the Windows and Linux app files and the web update.

Run by hand at release time, AFTER tools/build_release.py has built everything (never as part of ordinary edits; the
release policy in AGENTS.md says when to publish). Usage:

    python tools/publish_android_release.py --notes NOTES.md [--target-commitish main] [--replace-assets]

--notes is the release text. --target-commitish is the branch or commit the tag is cut from. --replace-assets deletes
and re-uploads an asset whose name exists on the release but whose SHA-256 differs (without it a mismatch stops the
run). The release is created as a draft, every asset is uploaded and its size and digest verified, and only then is
the draft published and marked latest, so players never see a half-uploaded release. The git credential for github.com
is used for the API calls. The script stops with an error at the first failed check.
"""

import json, subprocess, urllib.request, urllib.error, hashlib
from pathlib import Path
import argparse

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(
    description="Publish verified APK, delta, Windows installer, Linux launcher and web update assets to GitHub."
)
parser.add_argument('--notes', required=True, type=Path)
parser.add_argument('--target-commitish', default='main', help='Remote branch or commit to tag (defaults to main).')
parser.add_argument(
    '--replace-assets',
    action='store_true',
    help='Replace release assets whose names already exist but whose digests differ.',
)
args = parser.parse_args()
# VERSION holds the release number (for example 0.2.56); the git tag is 'v' + version.
version = (root / 'VERSION').read_text().strip()
# Patch notes must draw correctly inside the game, and the built web release must carry the checked sheets (user, 2026-11-18).
import sys

subprocess.run([sys.executable, '-B', str(root / 'tools/patch_notes.py'), 'check'], cwd=root, check=True)
# The web release folder must hold byte-identical copies of the checked patch note sheets.
for sheet in (root / 'android/web/patch-notes').rglob('*.html'):
    shipped = root / 'releases' / ('web-' + version) / sheet.relative_to(root / 'android/web')
    assert shipped.exists() and shipped.read_bytes() == sheet.read_bytes(), (
        f'{shipped} differs from the checked patch notes: rebuild the release'
    )
# The official servers only serve signed builds (multiplayer/shared/official-build.mjs, 2026-11-24): an unsigned or stale
# build would be locked out of online play, so it is never published. The web release must carry the same signature.
# Use the bundled Node when present, else the one on PATH.
node = root / 'runtime/ai/node.exe'
subprocess.run(
    [str(node) if node.exists() else 'node', str(root / 'tools/sign_build.mjs'), '--verify'], cwd=root, check=True
)
shipped_build = root / 'releases' / ('web-' + version) / 'official-build.js'
assert shipped_build.exists() and shipped_build.read_bytes() == (root / 'android/web/official-build.js').read_bytes(), (
    f'{shipped_build} is missing or differs from the signed build: rebuild the release'
)
# finalize() reads the built APK, writes its SHA-256 file and release-manifest.json (APK plus delta files).
from finalize_releases import finalize

manifest = finalize()
assert manifest['version'] == version, 'Build version does not match source VERSION'
# The Windows app updates from web-X.Y.Z.zip on the latest release; the installer keeps a fixed name (user, 2026-11-14).
import windows_release

# uploads maps each release asset name to the local file to send: the APK files, manifest and checksum first.
uploads = {
    name: root / 'releases' / name
    for name in [*manifest['files'], 'release-manifest.json', 'YGO-Rogue-Android.apk.sha256']
}
uploads.update(windows_release.assets(version))
# The Linux app (user, 2026-11-22): launcher archive and linux-launcher.json; it updates from the same web ZIP and deltas.
import linux_release

uploads.update(linux_release.assets(version))

# Ask git's credential helper for the stored github.com login instead of keeping a token in this script.
c = subprocess.run(
    ['git', 'credential', 'fill'],
    input='protocol=https\nhost=github.com\n\n',
    text=True,
    capture_output=True,
    check=True,
    cwd=root,
)
# The helper prints key=value lines (username, password); the password is the GitHub token.
a = dict(x.split('=', 1) for x in c.stdout.splitlines() if '=' in x)
headers = {
    'Authorization': 'Bearer ' + a['password'],
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'YGO-release',
}


# One GitHub API call; returns the decoded JSON reply ({} when the reply is empty). Raises on HTTP errors.
def request(url, body=None, content='application/json', method=None):
    req = urllib.request.Request(url, data=body, headers={**headers, 'Content-Type': content}, method=method)
    with urllib.request.urlopen(req, timeout=600) as response:
        payload = response.read()
        return json.loads(payload) if payload else {}


# Releases endpoint of the game's GitHub repository.
base = 'https://api.github.com/repos/Thronior/ygo-rogue-duelist/releases'
existing = request(base)
# Reuse the release for this version if an earlier run already created it (a re-run resumes the uploads).
release = next((x for x in existing if x['tag_name'] == 'v' + version), None)
if not release:
    # New release as a draft: it stays invisible until every asset is verified below.
    release = request(
        base,
        json.dumps(
            {
                'tag_name': 'v' + version,
                'target_commitish': args.target_commitish,
                'name': 'YGO Rogue Duelist ' + version,
                'body': args.notes.read_text(encoding='utf-8-sig'),
                'draft': True,
                'prerelease': False,
            }
        ).encode(),
    )
# Upload each asset, skipping those already present with the same SHA-256 so an interrupted run can be repeated.
for name, p in uploads.items():
    digest = 'sha256:' + hashlib.sha256(p.read_bytes()).hexdigest()
    old = next((x for x in release['assets'] if x['name'] == name), None)
    if old:
        if old.get('digest') == digest:
            continue
        if not args.replace_assets:
            raise AssertionError('Existing asset differs: ' + name + ' (pass --replace-assets to replace it)')
        print('Replacing', name, flush=True)
        request(old['url'], method='DELETE')
    print('Uploading', name, p.stat().st_size, flush=True)
    # upload_url ends with a '{?name,label}' template; cut it off and pass the asset name as a query.
    result = request(release['upload_url'].split('{')[0] + '?name=' + name, p.read_bytes(), 'application/octet-stream')
    assert result['size'] == p.stat().st_size and result.get('digest') == digest
    print('Verified upload', name, flush=True)
# Everything is uploaded and verified: publish the draft and make it the latest release (what updaters check).
release = request(release['url'], json.dumps({'draft': False, 'make_latest': 'true'}).encode(), method='PATCH')
print('Published', release['html_url'], flush=True)
# Players in China update through GitHub mirrors (Discord, 2026-11-21); they relay this release, so only confirm they serve it.
import china_mirrors

china_mirrors.check(version)
