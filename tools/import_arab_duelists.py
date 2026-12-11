"""Import Arabic card names and text from Arab-Duelists.

Only public /cards/<id> pages are requested; the site's /api/ endpoints are never
used. Existing translated entries are preserved unless --overwrite is supplied.
Card faces are optional (--no-images, or just ignore local/): they are never
shipped with the game, which keeps the original card scans.

Examples:
  python tools/import_arab_duelists.py --ids 10000010 --no-images
  python tools/import_arab_duelists.py --all-current --limit 25 --no-images
  python tools/import_arab_duelists.py --all-current --delay 0.75
"""

import argparse
from datetime import datetime, timezone
from html import unescape
from html.parser import HTMLParser
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlparse
from urllib.request import Request, urlopen

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
BASE = 'https://arab-duelists.com'
# Where the text goes: card id -> [name, effect text, hint strings]. LOCAL (card faces, the provenance manifest) is
# never shipped; CACHE keeps every fetched page so a rerun asks the site again only for new cards.
TRANSLATIONS = ROOT / 'data/i18n/cards/ar.json'
LOCAL = ROOT / 'local/arabic-cards'
CARDS_OUT = LOCAL / 'cards'
CACHE = ROOT / 'temp/arab-duelists/pages'
PROVENANCE = LOCAL / 'import-manifest.json'
USER_AGENT = 'YGO-Rogue-Arabic/1.0 (Arabic localization)'


# Collects a card page's og:title (Arabic name), og:description (effect text) and og:image meta tags.
class CardPage(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta = {}

    def handle_starttag(self, tag, attrs):
        if tag.lower() != 'meta':
            return
        values = {k.lower(): v for k, v in attrs if k and v is not None}
        key = values.get('property', '').lower()
        if key in ('og:title', 'og:description', 'og:image'):
            self.meta[key] = values.get('content', '')


# Text with normalized line ends and spaces, at most one blank line in a row.
def clean_text(value):
    value = str(value or '').replace('\r\n', '\n').replace('\r', '\n')
    value = re.sub(r'[ \t]+', ' ', value)
    value = re.sub(r' *\n *', '\n', value)
    return re.sub(r'\n{3,}', '\n\n', value).strip()


# A JSON file, or default when it does not exist.
def read_json(path, default):
    return json.loads(path.read_text(encoding='utf8')) if path.exists() else default


# Writes JSON through a temporary file, so an interrupted run never leaves a half-written file.
def write_json_atomic(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')
    os.replace(temp, path)


# Requests only https://arab-duelists.com pages, at least `delay` seconds apart; a 429 answer waits out its
# Retry-After (up to 60 s) before the error is raised.
class Fetcher:
    def __init__(self, delay, timeout):
        self.delay = delay
        self.timeout = timeout
        self.last_request = 0.0
        self.count = 0

    def get(self, url):
        parsed = urlparse(url)
        if parsed.scheme != 'https' or parsed.hostname != 'arab-duelists.com':
            raise ValueError(f'Refusing non-site URL: {url}')
        wait = self.delay - (time.monotonic() - self.last_request)
        if wait > 0:
            time.sleep(wait)
        request = Request(url, headers={'User-Agent': USER_AGENT, 'Accept': '*/*'})
        try:
            with urlopen(request, timeout=self.timeout) as response:
                body = response.read()
                self.last_request = time.monotonic()
                self.count += 1
                return body
        except HTTPError as error:
            self.last_request = time.monotonic()
            self.count += 1
            if error.code == 429:
                retry = error.headers.get('Retry-After', '')
                try:
                    time.sleep(max(self.delay, min(float(retry), 60)))
                except ValueError:
                    time.sleep(max(self.delay, 5))
            raise
        except URLError:
            self.last_request = time.monotonic()
            self.count += 1
            raise


# Every card id of the game's card pool.
def current_ids():
    import campaign

    return sorted({int(card['id']) for card in campaign.CARDS})


# {'name', 'desc', 'image'} from a card page; refuses a page without text or with an image URL off the site.
def parse_card_page(card_id, body, image_id=None):
    parser = CardPage()
    parser.feed(body.decode('utf-8', errors='replace'))
    name = clean_text(parser.meta.get('og:title'))
    desc = clean_text(parser.meta.get('og:description'))
    image = parser.meta.get('og:image', '')
    if not name or not desc:
        raise ValueError('The public card page has no Arabic title/effect metadata.')
    expected = f'/media/cards/{image_id or card_id}.jpg'
    parsed = urlparse(image)
    if parsed.scheme != 'https' or parsed.hostname != 'arab-duelists.com' or parsed.path != expected:
        raise ValueError(f'Refusing unexpected card image URL: {image}')
    return {'name': name, 'desc': desc, 'image': image}


def site_card_id(fetcher, name):
    """The site's page id for a card, looked up by its English name.

    Some of the site's pages use an id one above the official passcode (Monster Reborn is 83764719
    there), so /cards/<official id> answers 404 for a card it does translate.
    """
    body = fetcher.get(f'{BASE}/search?name={quote(name)}')
    html = body.decode('utf-8', errors='replace')
    wanted = clean_text(name).casefold()
    for block in re.findall(r'<a class="search-result" href="cards/(\d+)">(.*?)</a>', html, re.S):
        site_id, markup = block
        found = re.search(r'<small dir="ltr">(.*?)</small>', markup, re.S)
        if found and clean_text(unescape(found.group(1))).casefold() == wanted:
            return int(site_id)
    return None


# Saves a card face as a JPEG of at most 288x420.
def save_card_image(card_id, data, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.with_suffix('.jpg.tmp')
    with Image.open(__import__('io').BytesIO(data)) as opened:
        image = ImageOps.exif_transpose(opened).convert('RGB')
        image.thumbnail((288, 420), Image.Resampling.LANCZOS)
        image.save(temp, format='JPEG', quality=88, optimize=True)
    os.replace(temp, target)


# Command line (see the module docstring).
def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    scope = parser.add_mutually_exclusive_group(required=True)
    scope.add_argument('--all-current', action='store_true', help='use the current game card pool')
    scope.add_argument('--ids', nargs='+', type=int, help='explicit card IDs (also useful for a not-yet-added set)')
    parser.add_argument('--limit', type=int, help='process only the first N IDs; useful for a small test batch')
    parser.add_argument(
        '--delay', type=float, default=0.75, help='minimum pause between public requests (default: 0.75s)'
    )
    parser.add_argument('--timeout', type=float, default=25, help='request timeout in seconds')
    parser.add_argument('--no-images', action='store_true', help='import text only')
    parser.add_argument('--overwrite', action='store_true', help='replace existing Arabic text and local card images')
    args = parser.parse_args()
    if args.delay < 0.25:
        parser.error('--delay must be at least 0.25 seconds')

    ids = current_ids() if args.all_current else sorted(set(args.ids))
    if args.limit is not None:
        if args.limit < 1:
            parser.error('--limit must be positive')
        ids = ids[: args.limit]

    translations = read_json(TRANSLATIONS, {})
    manifest = read_json(PROVENANCE, {})
    fetcher = Fetcher(args.delay, args.timeout)
    import campaign

    names = {int(card['id']): card.get('name') for card in campaign.CARDS}
    imported_text = imported_images = skipped = missing = 0
    failures = []

    for index, card_id in enumerate(ids, 1):
        key = str(card_id)
        image_path = CARDS_OUT / f'{card_id}.jpg'
        need_text = args.overwrite or key not in translations
        need_image = not args.no_images and (args.overwrite or not image_path.exists())
        if not need_text and not need_image:
            skipped += 1
            continue

        page_file = CACHE / f'{card_id}.html'
        page_ref = card_id
        try:
            if page_file.exists() and not args.overwrite:
                page_bytes = page_file.read_bytes()
            else:
                try:
                    page_bytes = fetcher.get(f'{BASE}/cards/{card_id}')
                except HTTPError as error:
                    if error.code != 404 or not names.get(card_id):
                        raise
                    page_ref = site_card_id(fetcher, names[card_id])
                    if not page_ref:
                        raise
                    page_bytes = fetcher.get(f'{BASE}/cards/{page_ref}')
                page_file.parent.mkdir(parents=True, exist_ok=True)
                page_file.write_bytes(page_bytes)
            card = parse_card_page(card_id, page_bytes, image_id=page_ref)
            if need_text:
                old = translations.get(key)
                strings = old[2] if isinstance(old, list) and len(old) > 2 else []
                translations[key] = [card['name'], card['desc'], strings]
                write_json_atomic(TRANSLATIONS, dict(sorted(translations.items(), key=lambda row: int(row[0]))))
                imported_text += 1
            if need_image:
                image_bytes = fetcher.get(card['image'])
                save_card_image(card_id, image_bytes, image_path)
                imported_images += 1
                image_hash = hashlib.sha256(image_bytes).hexdigest()
            else:
                image_hash = manifest.get(key, {}).get('image_sha256')
            manifest[key] = {
                'page': f'{BASE}/cards/{page_ref}',
                'image': card['image'],
                'image_sha256': image_hash,
                'imported_at': datetime.now(timezone.utc).isoformat(),
            }
            write_json_atomic(PROVENANCE, manifest)
        except (HTTPError, URLError, TimeoutError, ValueError, OSError) as error:
            missing += 1
            failures.append((card_id, str(error)))
        if index % 25 == 0:
            print(f'{index}/{len(ids)} checked; {imported_text} texts, {imported_images} images, {missing} missing')

    print(
        f'Finished: {imported_text} texts, {imported_images} images, {skipped} already present, {missing} missing; {fetcher.count} requests.'
    )
    for card_id, error in failures[:30]:
        print(f'{card_id}: {error}')
    if len(failures) > 30:
        print(f'…and {len(failures) - 30} more failures (see rerun with --overwrite after reviewing).')


if __name__ == '__main__':
    main()
