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


def slug(name):
    """A duelist's sleeve picture name: lower case, every run of other characters turned into '-'."""
    import unicodedata, re

    s = unicodedata.normalize('NFKD', str(name or '').lower())
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', s))


def picture(key, sleeve=None):
    """The sleeve's picture, as android/web/sleeves.js sleeveImage names it (source first, then the web copy)."""
    rel = f'sleeves/cards/{key}.jpg' if sleeve is not None else f'sleeves/{key}.jpg'
    for base in (ROOT / 'assets', ROOT / 'android/web/assets'):
        if (base / rel).exists():
            return base / rel
    return None


def colour(path):
    """Dominant hue and lightness. The outer frame is cropped off; each pixel's hue counts by its chroma, so a dark or
    grey background does not outvote the coloured art. A sleeve whose average chroma stays under .05 (grey, or almost
    black like the Obelisk and Ra card backs) has no hue (-1)."""
    from PIL import Image

    with Image.open(path) as im:
        im = im.convert('RGB')
        w, h = im.size
        im = im.crop((int(w * 0.1), int(h * 0.08), int(w * 0.9), int(h * 0.92))).resize((24, 32), Image.BOX)
        data = im.tobytes()
    pixels = [(data[i], data[i + 1], data[i + 2]) for i in range(0, len(data), 3)]
    bins = [0.0] * 36
    chroma_sum = light_sum = 0.0
    for r, g, b in pixels:
        hi, lo = max(r, g, b) / 255, min(r, g, b) / 255
        chroma = hi - lo
        light_sum += (hi + lo) / 2
        chroma_sum += chroma
        if chroma > 0.06:
            hue = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)[0]
            bins[int(hue * 36) % 36] += chroma * chroma
    n = len(pixels)
    light = round(light_sum / n * 100)
    if chroma_sum / n < 0.05 or not any(bins):
        return -1, light
    smooth = [bins[i - 1] + bins[i] * 2 + bins[(i + 1) % 36] for i in range(36)]
    peak = max(range(36), key=smooth.__getitem__)
    # Circular mean of the peak bin and its neighbours.
    import math

    x = y = 0.0
    for i in (peak - 1, peak, peak + 1):
        angle = ((i % 36) + 0.5) * 10 * math.pi / 180
        x += math.cos(angle) * bins[i % 36]
        y += math.sin(angle) * bins[i % 36]
    return round(math.degrees(math.atan2(y, x))) % 360, light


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
        out = git('log', '--diff-filter=A', '--format=%ad', '--date=short', '--', f'assets/sleeves/{name}.jpg').split()
        if out:
            dates[key] = out[-1]
    return {k: v for k, v in dates.items() if k in card_ids or k in duelist_slugs}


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
        parts = [(setcode >> (16 * i)) & 0xFFFF for i in range(4)]
        for part in parts:
            if not part:
                continue
            # EDOPro's set check: same base archetype and every bit of the (sub-)archetype present.
            hits = [
                a
                for a in archetypes
                if (part & 0xFFF) == (a['setcode'] & 0xFFF) and (part & a['setcode']) == a['setcode']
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
        _, cname, ctype, race, setcode = row
        kind = 'm' if ctype & 1 else 's' if ctype & 2 else 't' if ctype & 4 else ''
        out = {'k': kind, 'n': cname, 'g': archetype(setcode) or cname} if kind else {}
        if kind == 'm':
            races = [RACES[i] for i in range(len(RACES)) if race >> i & 1]
            if races:
                out['r'] = races[0]
        return out

    return card


def unlock(rule):
    """(index into UNLOCK, order inside that group) for a sleeve's unlock rule."""
    kind, key, low = rule.get('kind'), str(rule.get('key', '')), rule.get('min', 0) or 0
    if kind == 'default':
        return 0, 0
    if kind in ('duelists', 'duelists_level', 'level6_all'):
        return 1, low + 100 * (rule.get('level') or 0) + (1000 if kind == 'level6_all' else 0)
    if kind == 'win_control':
        return 2, 0
    if kind == 'duel':
        return 3, low
    if kind == 'win':
        return 4, low
    if kind in ('run', 'streak') or key == 'lostEarly':
        return 5, low
    if kind == 'mark':
        return 6, 0
    if key.split(':')[0] in ('oppWin', 'oppLoss', 'beat'):
        return 7, low
    if key in ('boss1', 'boss2', 'boss3'):
        return 8, int(key[-1]) * 1000 + low
    if kind == 'shadow_betting':
        return 10, 0
    return 9, low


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
        p['name']: p['card']
        for p in json.loads((ROOT / 'data/character-pack-art.json').read_text(encoding='utf8'))['packs']
    }
    duelists = {str(i): slug(characters[i]['name']) for i in playable}
    pictures = {k: picture(s) for k, s in duelists.items()}
    pictures.update({s['id']: picture(s['id'], s) for s in sleeves})
    cache = refresh(pictures, dates_from_git, duelists)
    card = card_lookup()
    out = {}
    for i in playable:
        c = characters[i]
        signature = card(pack_art.get(c['name']), (c.get('cards') or [None])[0])
        out[str(i)] = {**signature, 'd': 1, 'u': 1, 'um': i, 'p': c['name']}
    for s in sleeves:
        info = card(s.get('card'), s.get('art'))
        u, um = unlock(s['rule'])
        row = {**info, 'd': design(s, info), 'u': u, 'um': um}
        key = str(s['rule'].get('key', ''))
        if key.split(':')[0] in ('oppWin', 'oppLoss', 'beat'):
            row['p'] = key.split(':', 1)[1]
        out[s['id']] = row
    for key, row in out.items():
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
    return out


if __name__ == '__main__':
    result = table(dates_from_git='--dates-from-git' in sys.argv)
    if '--json' in sys.argv:  # android/test_sleeve_sort_dec9.mjs reads the table this way
        sys.stdout.reconfigure(encoding='utf8')
        print(json.dumps(result, ensure_ascii=False))
        sys.exit(0)
    from collections import Counter

    print(len(result), 'sleeves')
    print('kinds', Counter(r.get('k', '-') for r in result.values()))
    print('design', Counter(r['d'] for r in result.values()))
    print('unlock', Counter(UNLOCK[r['u']] for r in result.values()))
    print(
        'neutral',
        sum(r.get('h') == -1 for r in result.values()),
        'no picture',
        sum('h' not in r for r in result.values()),
    )
    print('dates', Counter(r.get('a') for r in result.values()))
