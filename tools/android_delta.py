"""Exact APK deltas: reuse unchanged compressed ZIP entries, send changed bytes.
The reconstructed signed APK must be byte-for-byte identical to the release.

The Android app's updater (android/src/.../UpdateActivity.java) downloads a ygo-update-<base sha256>.delta.gz that
matches the APK it has installed and rebuilds the new APK from it; tools/windows_release.py uses the same format for
the Windows launcher's web ZIP deltas. build_android.py keeps the last APKs as bases (archive_base) and
finalize_releases.py writes the deltas (generate). By hand: python tools/android_delta.py <base> <target> <output>.

Delta format (gzip): MAGIC, base size (u64), base SHA-256, target size (u64), target SHA-256, then records:
0x00 + offset (u64) + length (u32) = copy those bytes of the base; 0x01 + length (u32) + bytes = literal bytes of the
target; 0x02 = end. Numbers are big-endian.
"""

from pathlib import Path
import gzip, hashlib, json, struct, zipfile

ROOT = Path(__file__).resolve().parents[1]
MAGIC = b'YGODLT01'


def digest(path):
    """SHA-256 of a file (raw bytes), read in 1 MB chunks."""
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1024 * 1024), b''):
            h.update(b)
    return h.digest()


def segments(path):
    """ZIP entry name -> (offset of its compressed data in the file, compressed length, SHA-256 of those bytes)."""
    result = {}
    with zipfile.ZipFile(path) as z, open(path, 'rb') as f:
        for entry in z.infolist():
            f.seek(entry.header_offset)
            header = f.read(30)
            if header[:4] != b'PK\x03\x04':
                raise ValueError('Bad ZIP header')
            names, extra = struct.unpack_from('<HH', header, 26)
            offset = entry.header_offset + 30 + names + extra
            f.seek(offset)
            data = f.read(entry.compress_size)
            if len(data) != entry.compress_size:
                raise ValueError('Truncated ZIP entry')
            result[entry.filename] = (offset, len(data), hashlib.sha256(data).digest())
    return result


def create(base, target, output, base_hash=None, target_hash=None, new=None):
    """Writes the delta from base to target and returns its size. Entries of 256 bytes or more whose compressed bytes
    are unchanged are copied from the base; everything else is sent as literals."""
    old = segments(base)
    new = new or segments(target)
    size = target.stat().st_size
    with (
        open(target, 'rb') as src,
        open(output, 'wb') as raw,
        gzip.GzipFile(filename='', mode='wb', fileobj=raw, mtime=0, compresslevel=6) as out,
    ):
        out.write(
            MAGIC
            + struct.pack('>Q', base.stat().st_size)
            + (base_hash or digest(base))
            + struct.pack('>Q', size)
            + (target_hash or digest(target))
        )
        position = 0

        def literal(start, length):
            src.seek(start)
            while length:
                chunk = src.read(min(length, 1024 * 1024))
                if not chunk:
                    raise ValueError('Truncated target')
                out.write(b'\x01' + struct.pack('>I', len(chunk)) + chunk)
                length -= len(chunk)

        for name, (offset, length, hash_) in sorted(new.items(), key=lambda item: item[1][0]):
            prior = old.get(name)
            if length < 256 or not prior or prior[1:] != (length, hash_):
                continue
            literal(position, offset - position)
            out.write(b'\x00' + struct.pack('>QI', prior[0], length))
            position = offset + length
        literal(position, size - position)
        out.write(b'\x02')
    return output.stat().st_size


def archive_base(apk):
    """Keeps a copy of the APK about to be replaced in delta-bases/<sha256>.apk (the 3 newest are kept)."""
    if not apk.exists():
        return
    folder = apk.parent / 'delta-bases'
    folder.mkdir(exist_ok=True)
    dest = folder / (digest(apk).hex() + '.apk')
    if not dest.exists():
        import shutil

        shutil.copy2(apk, dest)
    # Only our content-addressed historical APKs; never touch live releases or saves.
    bases = sorted(folder.glob('*.apk'), key=lambda p: p.stat().st_mtime, reverse=True)
    for old in bases[3:]:
        if (
            len(old.stem) == 64
            and all(c in '0123456789abcdef' for c in old.stem)
            and old.resolve().parent == folder.resolve()
        ):
            old.unlink()


def generate(target, target_hash=None):
    """Writes a delta from each of the 3 newest bases to target; returns the release-manifest rows. A delta of 80% of
    the full APK or more is dropped."""
    # Hash and scan the ~330 MB target once, not again for every base.
    rows = {}
    folder = target.parent / 'delta-bases'
    target_hash = target_hash or digest(target)
    new = None
    for base in sorted(folder.glob('*.apk'), key=lambda p: p.stat().st_mtime, reverse=True)[:3]:
        base_hash = digest(base)
        if base_hash == target_hash:
            continue
        patch = target.parent / ('ygo-update-' + base_hash.hex() + '.delta.gz')
        new = new or segments(target)
        size = create(base, target, patch, base_hash, target_hash, new)
        if size >= target.stat().st_size * 0.8:
            patch.unlink()
            continue
        rows[patch.name] = {
            'bytes': size,
            'sha256': digest(patch).hex(),
            'baseSha256': base_hash.hex(),
            'targetSha256': target_hash.hex(),
        }
    return rows


if __name__ == '__main__':
    import argparse

    p = argparse.ArgumentParser()
    p.add_argument('base', type=Path)
    p.add_argument('target', type=Path)
    p.add_argument('output', type=Path)
    a = p.parse_args()
    print(create(a.base, a.target, a.output))
