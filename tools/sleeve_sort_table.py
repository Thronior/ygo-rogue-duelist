"""Card sleeve sort data (user, 2026-12-09: "add sorting options for sleeves by monster, design, color and some more,
keep the default as is"). android/web/sleeve-sort.js sorts the Cosmetics picker with it; build_android.py puts it in
content.json as `sleeveSort`, one entry per sleeve key (a duelist index as a string, or a card sleeve id).

Everything is worked out here, once, so a phone never analyses a picture:
- h, l   dominant hue (0-359, or -1 for a grey/black/white sleeve) and lightness (0-100) of the shipped picture;
- k      kind of card on the art: m monster, s spell, t trap (absent: a design with no card);
- r      the monster's Type (Dragon, Spellcaster ...);
- g, n   group for the Monster sort (the card's archetype from data/archetypes.json; absent: the card name n) and the
         card name;
- d      design group: 0 Rogue Duelist designs, 1 duelist portraits, 2 foil frames, 3 card backs, 4 other art (Attribute
         symbols, anime-only cards), 5 card art;
- u, um  unlock group (see UNLOCK below) and a number ordering sleeves inside it (usually the rule's threshold; absent: 0);
- p      the duelist the sleeve belongs to (a duelist sleeve's own duelist, or the opponent its rule names);
- a      the date the sleeve came into the game (YYYY-MM-DD).

Hues and dates are kept in tools/sleeve-art/sleeve-sort.json with each picture's MD5, so a build analyses only new or
changed pictures and a new sleeve is dated the day it is first built. `--dates-from-git` re-dates every sleeve from the
commit that added it (used once to fill the cache, 2026-12-09).

  python tools/sleeve_sort_table.py [--dates-from-git] [--json]   refreshes the cache, prints a summary (or the table)
"""

from pathlib import Path
import colorsys, datetime, hashlib, json, sqlite3, subprocess, sys

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'tools/sleeve-art/sleeve-sort.json'
SLEEVES = ROOT / 'data/card-sleeves.json'
# Monster Types in EDOPro RACE_* bit order (bit 0 Warrior, bit 1 Spellcaster ...).
RACES = [
    'Warrior',
    'Spellcaster',
    'Fairy',
    'Fiend',
    'Zombie',
    'Machine',
    'Aqua',
    'Pyro',
    'Rock',
    'Winged Beast',
    'Plant',
    'Insect',
    'Thunder',
    'Dragon',
    'Beast',
    'Beast-Warrior',
    'Dinosaur',
    'Fish',
    'Sea Serpent',
    'Reptile',
    'Psychic',
    'Divine-Beast',
    'Creator God',
    'Wyrm',
    'Cyberse',
    'Illusion',
]
# Unlock groups, in picker order.
UNLOCK = [
    'start',
    'duelists',
    'win while you control',
    'duel feats',
    'winning feats',
    'runs',
    'secrets',
    'opponents',
    'bosses',
    'lifetime',
    'shadow betting',
]
HUE_BINS = 36  # hue histogram bins of 10 degrees each
BIN_DEGREES = 10  # 360 / HUE_BINS
MIN_CHROMA = 0.06  # a pixel greyer than this adds nothing to the hue histogram
GREY_CHROMA = 0.05  # a sleeve whose average chroma is under this has no hue
# EDOPro TYPE_* bits of a card's type.
TYPE_MONSTER = 1
TYPE_SPELL = 2
TYPE_TRAP = 4
SET_CODE_MASK = 0xFFFF  # one 16-bit set code; a card's setcode packs up to four
ARCHETYPE_BITS = 0xFFF  # the low 12 bits of a set code are the base archetype


def slug(name):
    """A duelist's sleeve picture name: lower case, every run of other characters turned into '-'."""
    import unicodedata, re

    text = unicodedata.normalize('NFKD', str(name or '').lower())
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', text))


def picture(key, sleeve=None):
    """The sleeve's picture, as android/web/sleeves.js sleeveImage names it (source first, then the web copy)."""
    relative = f'sleeves/cards/{key}.jpg' if sleeve is not None else f'sleeves/{key}.jpg'
    for base in (ROOT / 'assets', ROOT / 'android/web/assets'):
        if (base / relative).exists():
            return base / relative
    return None


def colour(path):
    """Dominant hue and lightness. The outer frame is cropped off; each pixel's hue counts by its chroma, so a dark or
    grey background does not outvote the coloured art. A sleeve whose average chroma stays under .05 (grey, or almost
    black like the Obelisk and Ra card backs) has no hue (-1)."""
    from PIL import Image

    with Image.open(path) as image:
        image = image.convert('RGB')
        width, height = image.size
        image = image.crop((int(width * 0.1), int(height * 0.08), int(width * 0.9), int(height * 0.92))).resize(
            (24, 32), Image.BOX
        )
        data = image.tobytes()
    pixels = [(data[i], data[i + 1], data[i + 2]) for i in range(0, len(data), 3)]
    bins = [0.0] * HUE_BINS
    chroma_sum = light_sum = 0.0
    for red, green, blue in pixels:
        high, low = max(red, green, blue) / 255, min(red, green, blue) / 255
        chroma = high - low
        light_sum += (high + low) / 2
        chroma_sum += chroma
        if chroma > MIN_CHROMA:
            hue = colorsys.rgb_to_hsv(red / 255, green / 255, blue / 255)[0]
            bins[int(hue * HUE_BINS) % HUE_BINS] += chroma * chroma
    count = len(pixels)
    light = round(light_sum / count * 100)
    if chroma_sum / count < GREY_CHROMA or not any(bins):
        return -1, light
    smooth = [bins[i - 1] + bins[i] * 2 + bins[(i + 1) % HUE_BINS] for i in range(HUE_BINS)]
    peak = max(range(HUE_BINS), key=smooth.__getitem__)
    # Circular mean of the peak bin and its neighbours.
    import math

    vector_x = vector_y = 0.0
    for i in (peak - 1, peak, peak + 1):
        angle = ((i % HUE_BINS) + 0.5) * BIN_DEGREES * math.pi / 180
        vector_x += math.cos(angle) * bins[i % HUE_BINS]
        vector_y += math.sin(angle) * bins[i % HUE_BINS]
    return round(math.degrees(math.atan2(vector_y, vector_x))) % 360, light


def md5(path):
    """The first 12 hex digits of a file's MD5."""
    return hashlib.md5(path.read_bytes()).hexdigest()[:12]


def git(*args):
    """A git command's output, run in the repository."""
    return subprocess.run(['git', *args], cwd=ROOT, capture_output=True, text=True, encoding='utf8').stdout


def git_dates(card_ids, duelist_slugs):
    """The date of the commit that added each sleeve: card sleeves from data/card-sleeves.json's history, duelist sleeves
    from their picture's."""
    dates = {}
    for line in reversed(git('log', '--format=%H %ad', '--date=short', '--', 'data/card-sleeves.json').splitlines()):
        commit, date = line.split()
        try:
            rows = json.loads(git('show', f'{commit}:data/card-sleeves.json'))['sleeves']
        except (ValueError, KeyError):
            continue
        for row in rows:
            dates.setdefault(row['id'], date)
    for key, name in duelist_slugs.items():
        found = git(
            'log', '--diff-filter=A', '--format=%ad', '--date=short', '--', f'assets/sleeves/{name}.jpg'
        ).split()
        if found:
            dates[key] = found[-1]
    return {key: added for key, added in dates.items() if key in card_ids or key in duelist_slugs}


def refresh(keys, dates_from_git=False, duelist_slugs=None):
    """Brings the hue/date cache up to date for these keys ({key: picture path}) and returns it."""
    cache = json.loads(CACHE.read_text(encoding='utf8'))['sleeves'] if CACHE.exists() else {}
    today = datetime.date.today().isoformat()
    git_found = git_dates(set(keys), duelist_slugs or {}) if dates_from_git else {}
    changed = False
    for key, path in keys.items():
        row = cache.get(key, {})
        if path is not None:
            digest = md5(path)
            if row.get('md5') != digest:
                row['h'], row['l'] = colour(path)
                row['md5'] = digest
                changed = True
        date = git_found.get(key) or row.get('a') or today
        if row.get('a') != date:
            row['a'] = date
            changed = True
        if cache.get(key) is not row:
            cache[key] = row
            changed = True
    if changed:
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        text = (
            json.dumps(
                {
                    'note': 'Card sleeve hues and dates for tools/sleeve_sort_table.py (generated; md5 of the picture).',
                    'sleeves': dict(sorted(cache.items())),
                },
                ensure_ascii=False,
                indent=0,
            )
            + '\n'
        )
        try:
            sys.path.insert(0, str(ROOT / 'tools'))
            from safe_write import write_text

            write_text(CACHE, text, encoding='utf8', newline='\n')
        except ImportError:
            CACHE.write_text(text, encoding='utf8', newline='\n')
    return cache


def card_lookup():
    """card(cid, name): the sort fields k, n, g and r of a card from cards.cdb, found by id or else by name ({} if none)."""
    db = sqlite3.connect(ROOT / 'runtime/expansions/cards.cdb')
    archetypes = json.loads((ROOT / 'data/archetypes.json').read_text(encoding='utf8'))['archetypes']

    def archetype(setcode):
        parts = [(setcode >> (16 * i)) & SET_CODE_MASK for i in range(4)]
        for part in parts:
            if not part:
                continue
            # EDOPro's set check: same base archetype and every bit of the (sub-)archetype present.
            hits = [
                entry
                for entry in archetypes
                if (part & ARCHETYPE_BITS) == (entry['setcode'] & ARCHETYPE_BITS)
                and (part & entry['setcode']) == entry['setcode']
            ]
            if hits:
                return max(hits, key=lambda a: a['setcode'])['name']
        return ''

    def card(cid=None, name=None):
        row = None
        if cid:
            row = db.execute(
                'SELECT id,name,type,race,setcode FROM texts JOIN datas USING(id) WHERE id=?', (cid,)
            ).fetchone()
        if row is None and name:
            row = db.execute(
                'SELECT id,name,type,race,setcode FROM texts JOIN datas USING(id) WHERE lower(name)=lower(?) ORDER BY alias,id LIMIT 1',
                (name,),
            ).fetchone()
        if row is None:
            return {}
        _, card_name, card_type, race, setcode = row
        kind = (
            'm' if card_type & TYPE_MONSTER else 's' if card_type & TYPE_SPELL else 't' if card_type & TYPE_TRAP else ''
        )
        fields = {'k': kind, 'n': card_name, 'g': archetype(setcode) or card_name} if kind else {}
        if kind == 'm':
            races = [RACES[i] for i in range(len(RACES)) if race >> i & 1]
            if races:
                fields['r'] = races[0]
        return fields

    return card


def unlock(rule):
    """(index into UNLOCK, order inside that group) for a sleeve's unlock rule."""
    kind, key, minimum = rule.get('kind'), str(rule.get('key', '')), rule.get('min', 0) or 0
    if kind == 'default':
        return 0, 0
    if kind in ('duelists', 'duelists_level', 'level6_all'):
        return 1, minimum + 100 * (rule.get('level') or 0) + (1000 if kind == 'level6_all' else 0)
    if kind == 'win_control':
        return 2, 0
    if kind == 'duel':
        return 3, minimum
    if kind == 'win':
        return 4, minimum
    if kind in ('run', 'streak') or key == 'lostEarly':
        return 5, minimum
    if kind == 'mark':
        return 6, 0
    if key.split(':')[0] in ('oppWin', 'oppLoss', 'beat'):
        return 7, minimum
    if key in ('boss1', 'boss2', 'boss3'):
        return 8, int(key[-1]) * 1000 + minimum
    if kind == 'shadow_betting':
        return 10, 0
    return 9, minimum


def design(sleeve, card):
    """The design group d of a card sleeve (see the module docstring)."""
    if sleeve['rule'].get('kind') == 'default':
        return 0
    if sleeve.get('tier'):
        return 2
    if sleeve.get('prebuilt'):
        return 3
    return 5 if card else 4


def table(characters=None, playable=None, dates_from_git=False):
    """{key: sort data} for every duelist sleeve and card sleeve (see the module text)."""
    if characters is None:
        sys.path.insert(0, str(ROOT))
        import content

        characters, playable = content.CHARACTERS, content.PLAYABLE_IDS
    sleeves = json.loads(SLEEVES.read_text(encoding='utf8'))['sleeves']
    pack_art = {
        pack['name']: pack['card']
        for pack in json.loads((ROOT / 'data/character-pack-art.json').read_text(encoding='utf8'))['packs']
    }
    duelists = {str(i): slug(characters[i]['name']) for i in playable}
    pictures = {key: picture(name) for key, name in duelists.items()}
    pictures.update({sleeve['id']: picture(sleeve['id'], sleeve) for sleeve in sleeves})
    cache = refresh(pictures, dates_from_git, duelists)
    card = card_lookup()
    rows = {}
    for i in playable:
        character = characters[i]
        signature = card(pack_art.get(character['name']), (character.get('cards') or [None])[0])
        rows[str(i)] = {**signature, 'd': 1, 'u': 1, 'um': i, 'p': character['name']}
    for sleeve in sleeves:
        info = card(sleeve.get('card'), sleeve.get('art'))
        group, order = unlock(sleeve['rule'])
        row = {**info, 'd': design(sleeve, info), 'u': group, 'um': order}
        key = str(sleeve['rule'].get('key', ''))
        if key.split(':')[0] in ('oppWin', 'oppLoss', 'beat'):
            row['p'] = key.split(':', 1)[1]
        rows[sleeve['id']] = row
    for key, row in rows.items():
        cached = cache.get(key, {})
        if 'h' in cached:
            row['h'], row['l'] = cached['h'], cached['l']
        if cached.get('a'):
            row['a'] = cached['a']
        # Smaller content.json: g only when it differs from n, um only when not 0.
        if row.get('g') == row.get('n'):
            row.pop('g', None)
        if not row.get('um'):
            row.pop('um', None)
    return rows


if __name__ == '__main__':
    result = table(dates_from_git='--dates-from-git' in sys.argv)
    if '--json' in sys.argv:  # android/test_sleeve_sort_dec9.mjs reads the table this way
        sys.stdout.reconfigure(encoding='utf8')
        print(json.dumps(result, ensure_ascii=False))
        sys.exit(0)
    from collections import Counter

    print(len(result), 'sleeves')
    print('kinds', Counter(row.get('k', '-') for row in result.values()))
    print('design', Counter(row['d'] for row in result.values()))
    print('unlock', Counter(UNLOCK[row['u']] for row in result.values()))
    print(
        'neutral',
        sum(row.get('h') == -1 for row in result.values()),
        'no picture',
        sum('h' not in row for row in result.values()),
    )
    print('dates', Counter(row.get('a') for row in result.values()))
