"""Shrink files as they are packed into the APK and web build. Source files are never changed.

- Images are re-encoded as WebP under their original names. Browsers and the Android WebView
  detect an image's format from its data, so no code or data paths change. A file is only
  replaced when that saves at least 10%. Small or palette PNGs (pixel art) use lossless WebP.
- scripts.json and engine-data.json keep only the cards a duel can reach: every card ID in the
  game content, decks, collector and draft catalogs, campaign code, client code, and any card
  those cards' scripts mention (plus alias art), repeated until nothing new is found. The rest go in
  edopro-cards/ (extra_engine_files), which only mods with EDOPro cards load.
- EDOPro textures that no client file references are left out.

Encoded images are cached in temp/build/packaged-assets, keyed by the source bytes.

Used by tools/build_android.py (APK) and tools/build_pwa.py (webapp) through packaged_files().
"""

from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
import base64, hashlib, io, json, os, re

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'temp/build/packaged-assets'
VERSION = 'webp-1'  # bump to re-encode every image
IMAGE_TYPES = {'.jpg', '.jpeg', '.png', '.gif'}
# Replace an image only when WebP is at least 10% smaller; PNGs up to 128 px on their longer side stay lossless.
MIN_SAVING = 0.10
LOSSLESS_MAX = 128
# WebP quality for card pictures and for every other image.
CARD_QUALITY = 85
OTHER_QUALITY = 82
# WebP encoder effort (0 fast .. 6 smallest).
WEBP_METHOD = 4
# Frame length (ms) for a GIF frame that does not give one.
DEFAULT_FRAME_MS = 100
CARD_ID = re.compile(r'(?<![A-Za-z0-9_.])c?(\d{4,9})(?![0-9])')  # also matches c12345.lua
# CARD_*/TOKEN_* names scripts use for card ids, and their definitions in card_counter_constants.lua.
CARD_NAME = re.compile(r'\b(?:CARD|TOKEN)_\w+')
CARD_CONSTANT = re.compile(r'^\s*((?:CARD|TOKEN)_\w+)\s*=\s*(\d+)', re.M)


def _quality(relative):
    """WebP quality: 85 for card pictures, 82 for everything else."""
    return CARD_QUALITY if relative.parts[:2] == ('assets', 'cards') else OTHER_QUALITY


def _encode_image(data, suffix, quality):
    """WebP bytes of an image; an animated GIF stays animated, transparency is kept."""
    from PIL import Image

    with Image.open(io.BytesIO(data)) as image:
        frames = getattr(image, 'n_frames', 1)
        out = io.BytesIO()
        if suffix == '.gif' and frames > 1:
            durations, images = [], []
            for i in range(frames):
                image.seek(i)
                durations.append(image.info.get('duration', DEFAULT_FRAME_MS))
                images.append(image.convert('RGBA'))
            images[0].save(
                out,
                'WEBP',
                save_all=True,
                append_images=images[1:],
                duration=durations,
                loop=image.info.get('loop', 0),
                quality=quality,
                method=WEBP_METHOD,
            )
            return out.getvalue()
        image.load()
        alpha = image.mode in ('RGBA', 'LA') or (image.mode == 'P' and 'transparency' in image.info)
        lossless = suffix == '.png' and (max(image.size) <= LOSSLESS_MAX or image.mode == 'P')
        image.convert('RGBA' if alpha else 'RGB').save(
            out, 'WEBP', quality=100 if lossless else quality, lossless=lossless, method=WEBP_METHOD
        )
        return out.getvalue()


def _encode_svg(data, quality):
    """SVGs that only wrap embedded PNG/JPEG images get those images re-encoded as WebP."""
    text = data.decode('utf8')

    def swap(match):
        raw = base64.b64decode(match.group(2))
        webp = _encode_image(raw, '.' + match.group(1).replace('jpeg', 'jpg'), quality)
        return 'data:image/webp;base64,' + base64.b64encode(webp).decode() if len(webp) < len(raw) else match.group(0)

    return re.sub(r'data:image/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)', swap, text).encode('utf8')


def _cached(job):
    """(relative, WebP bytes or None) for one (source, relative) job, through the cache; None = keep the original
    (encoding failed or saved less than MIN_SAVING). Runs in a worker process."""
    source, relative = job
    data = Path(source).read_bytes()
    suffix = Path(relative).suffix.lower()
    quality = _quality(Path(relative))
    key = hashlib.sha256(data + f'|{VERSION}|{suffix}|{quality}'.encode()).hexdigest()
    cached = CACHE / key
    if cached.exists():
        result = cached.read_bytes()
    else:
        try:
            result = _encode_svg(data, quality) if suffix == '.svg' else _encode_image(data, suffix, quality)
        except Exception:
            result = b''
        CACHE.mkdir(parents=True, exist_ok=True)
        tmp = cached.with_name(f'{key}.{os.getpid()}.tmp')
        tmp.write_bytes(result)
        os.replace(tmp, cached)
    return relative, (result if result and len(result) <= len(data) * (1 - MIN_SAVING) else None)


def shrinkable(relative):
    """Whether a file is an image worth re-encoding: images under assets/ or textures/, and relic SVGs."""
    relative = Path(relative)
    if relative.parts[0] not in ('assets', 'textures'):
        return False
    suffix = relative.suffix.lower()
    return suffix in IMAGE_TYPES or (suffix == '.svg' and relative.parts[:2] == ('assets', 'relics'))


def shrink_images(files, workers=None):
    """files: [(source path, relative path)]. Returns {relative posix path: WebP bytes} for files worth replacing."""
    jobs = [(str(source), relative.as_posix()) for source, relative in files if shrinkable(relative)]
    if not jobs:
        return {}
    with ProcessPoolExecutor(workers or max(1, (os.cpu_count() or 2) - 1)) as pool:
        return {relative: data for relative, data in pool.map(_cached, jobs, chunksize=16) if data}


def _numbers(text):
    """Every number of 4 to 9 digits in a text (possible card ids)."""
    return {int(number) for number in CARD_ID.findall(text)}


def _named_cards(scripts):
    """Card IDs that scripts use by name, such as TOKEN_ENGINE, so no number appears in the script itself."""
    return {name: int(code) for name, code in CARD_CONSTANT.findall(scripts.get('card_counter_constants.lua', ''))}


def duel_card_ids(web, engine_data, scripts):
    """Every card a duel can reach, starting from everything the game and its catalogs mention."""
    web = Path(web)
    seeds = set()
    for path in [
        web / 'content.json',
        web / 'campaign-files.json',
        *web.glob('*.js'),
        *(ROOT / 'data/decks').glob('*.ydk'),
        *(ROOT / 'multiplayer/cloudflare').glob('*.json'),
    ]:
        if path.is_file():
            seeds |= _numbers(path.read_text(encoding='utf8', errors='ignore'))
    known = {int(card_key) for card_key in engine_data}
    named = _named_cards(scripts)
    keep, queue = set(), [card_id for card_id in seeds if card_id in known]
    while queue:
        code = queue.pop()
        if code in keep:
            continue
        keep.add(code)
        row = engine_data.get(str(code)) or {}
        found = {int(row['alias'])} if row.get('alias') else set()
        script = scripts.get(f'c{code}.lua', '')
        found |= _numbers(script) | {named[name] for name in CARD_NAME.findall(script) if name in named}
        queue.extend(card_id for card_id in found if card_id in known and card_id not in keep)
    return keep


def pruned_engine_files(web):
    """Return (scripts, engine_data, kept card IDs) restricted to cards a duel can reach."""
    web = Path(web)
    scripts = json.loads((web / 'scripts.json').read_text(encoding='utf8'))
    engine_data = json.loads((web / 'engine-data.json').read_text(encoding='utf8'))
    keep = duel_card_ids(web, engine_data, scripts)
    card_script = re.compile(r'c(\d+)\.lua')
    pruned_scripts = {
        name: text
        for name, text in scripts.items()
        if not (match := card_script.fullmatch(name)) or int(match.group(1)) in keep
    }
    pruned_data = {code: row for code, row in engine_data.items() if int(code) in keep}
    return pruned_scripts, pruned_data, keep


# The cards pruned_engine_files leaves out, for mods (Discord, Dec 11: a mod's Elemental HERO cards added from EDOPro
# by the Mod Maker had no effects in the released game; the Maker counts on the game shipping EDOPro's official script
# for every card, which only the full android/web/scripts.json does). Their scripts and duel data go in EXTRA_BUCKETS
# files under EXTRA_DIR, by card ID % EXTRA_BUCKETS, plus index.json listing the IDs. Only mod-loader.js reads them,
# and only for the cards active mods add, so a game without mods loads nothing more.
EXTRA_DIR = 'edopro-cards'
EXTRA_BUCKETS = 64


def extra_engine_files(web, keep=None):
    """{relative path: bytes} of the left-out cards' scripts and data (see EXTRA_DIR)."""
    web = Path(web)
    scripts = json.loads((web / 'scripts.json').read_text(encoding='utf8'))
    engine_data = json.loads((web / 'engine-data.json').read_text(encoding='utf8'))
    if keep is None:
        keep = duel_card_ids(web, engine_data, scripts)
    buckets = [dict(s={}, d={}) for _ in range(EXTRA_BUCKETS)]
    ids = set()
    card_script = re.compile(r'c(\d+)\.lua')
    for name, text in scripts.items():
        match = card_script.fullmatch(name)
        if match and int(match.group(1)) not in keep:
            ids.add(int(match.group(1)))
            buckets[int(match.group(1)) % EXTRA_BUCKETS]['s'][name] = text
    for code, row in engine_data.items():
        if int(code) not in keep:
            ids.add(int(code))
            buckets[int(code) % EXTRA_BUCKETS]['d'][code] = row
    files = {
        f'{EXTRA_DIR}/index.json': json.dumps(
            dict(buckets=EXTRA_BUCKETS, ids=sorted(ids)), separators=(',', ':')
        ).encode()
    }
    for i, bucket in enumerate(buckets):
        files[f'{EXTRA_DIR}/{i}.json'] = json.dumps(bucket, ensure_ascii=False, separators=(',', ':')).encode('utf8')
    return files


def unused_textures(web):
    """EDOPro textures no client page, script or stylesheet mentions by file name."""
    web = Path(web)
    sources = ''.join(
        path.read_text(encoding='utf8', errors='ignore')
        for path in [*web.glob('*.js'), *web.glob('*.css'), *web.glob('*.html')]
        if path.name not in ('scripts.json', 'engine-data.json')
    )
    return {
        path.relative_to(web).as_posix()
        for path in (web / 'textures').glob('*')
        if path.is_file() and path.suffix.lower() != '.txt' and path.name not in sources
    }  # keep credit notices


def packaged_files(web, files):
    """Apply every packaging reduction. files: [(source, relative)] from mobile_bundle.web_files.
    Returns [(relative, source path or bytes)] in the original order, minus dropped files."""
    web = Path(web)
    drop = unused_textures(web)
    files = [(source, relative) for source, relative in files if relative.as_posix() not in drop]
    images = shrink_images(files)
    scripts, engine_data, keep = pruned_engine_files(web)
    replaced = {
        'scripts.json': json.dumps(scripts, ensure_ascii=False).encode('utf8'),
        'engine-data.json': json.dumps(engine_data, ensure_ascii=False).encode('utf8'),
        **images,
    }
    extra = [(Path(name), data) for name, data in extra_engine_files(web, keep).items()]
    return [(relative, replaced.get(relative.as_posix(), source)) for source, relative in files] + extra
