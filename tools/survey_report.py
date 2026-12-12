"""10K player survey results as one self-contained HTML page (user, 2026-11-25: "a way for me to see the results of
the survey so far in an interesting way").

Usage:
  python tools/survey_report.py                 download every answer from the stats Worker, then build the page
  python tools/survey_report.py --50k           the same for the 50K survey (its own answers and folder)
  python tools/survey_report.py answers.csv     build it from a CSV (tools/export_survey.mjs or the QA demo)

Downloading needs the stats Worker secret SURVEY_ADMIN_TOKEN, read from $env:YGO_SURVEY_ADMIN_TOKEN or from
multiplayer/global-stats/.admin-token (git-ignored). It is never printed. Output (never overwritten):
D:/Codex Exports/Survey/<time>/survey-report.html plus the CSV it was built from. The page embeds small portraits
and relic art, so it opens offline and can be sent as one file. It holds players' free-text wishes: keep it private.
"""

import base64, csv, io, json, re, sys, urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
# --50k: the 50K player survey (user, 2026-12-09), whose answers the stats Worker keeps apart from the 10K ones
# (/v1/survey-50k.csv). Its reports and CSVs go to their own folder, D:/Codex Exports/Survey 50K/<time>/.
FIFTY = '--50k' in sys.argv
SURVEY = (
    {
        'label': '50K',
        'route': '/v1/survey-50k.csv',
        'folder': 'D:/Codex Exports/Survey 50K',
        'csv': 'survey-50k-answers.csv',
    }
    if FIFTY
    else {'label': '10K', 'route': '/v1/survey.csv', 'folder': 'D:/Codex Exports/Survey', 'csv': 'survey-answers.csv'}
)
WEB = ROOT / 'android/web'
# The word list shows at most this many words; pictures are embedded for this many top answers per question.
TOP_WORDS = 40
PICTURED_ANSWERS = 40
# (CSV column, title on the page) per question, in page order.
QUESTIONS = [
    ('fav_character', 'Favourite character to play'),
    ('least_character', 'Least favourite character to play'),
    ('fav_relic', 'Favourite normal relic'),
    ('fav_shadow_relic', 'Favourite shadow relic'),
    ('fav_fused_relic', 'Favourite fused relic'),
    ('fav_opponent', 'Favourite opponent'),
    ('least_opponent', 'Least favourite opponent'),
    ('fav_online_mode', 'Favourite online mode'),
]
# Words left out of the wishes' word list: common words (English, Spanish, French, Portuguese) and words too general
# to tell wishes apart (game, card, add, please...).
STOP = set(
    '''a an the and or but of to in on for with at by from is are was were be been it its this that these those i
me my we our you your he she they them their as so if not no do does did have has had can could would should will just
more some any all also than then there here what which who when where why how into out up down over about like add
adding added game games please make want would maybe really very much many get got one two new card cards mode
lot lots thing things even still way im i'm it's dont don't de la le et les des que en un une el los las y es para
por con se lo see love like think feel good great fun cool nice yugioh yu-gi-oh play playing etc era cartas carta del una mais mas como esse essa ser ter seria sería really something someone other others thank thanks dev developer keep'''.split()
)


def token():
    """The SURVEY_ADMIN_TOKEN (environment first, then the git-ignored file), or ''."""
    value = __import__('os').environ.get('YGO_SURVEY_ADMIN_TOKEN', '').strip()
    path = ROOT / 'multiplayer/global-stats/.admin-token'
    if not value and path.exists():
        value = path.read_text(encoding='utf8').strip()
    return value


def download():
    """Every answer of this survey as CSV text from the stats Worker; exits with a message when it can't."""
    secret = token()
    if not secret:
        raise SystemExit(
            'No survey token: set $env:YGO_SURVEY_ADMIN_TOKEN or write it to multiplayer/global-stats/.admin-token.'
        )
    url = json.loads((WEB / 'multiplayer-config.json').read_text(encoding='utf8'))['statsUrl'] + SURVEY['route']
    request = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + secret, 'User-Agent': 'survey-report'})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read().decode('utf-8-sig')
    except urllib.error.HTTPError as error:
        raise SystemExit(
            f'The stats Worker refused the download ({error.code}).'
            + (' Wrong or unset SURVEY_ADMIN_TOKEN.' if error.code == 401 else '')
        )


def thumb(path, size=96):
    """A small WebP data URL, so the page stays light."""
    try:
        image = Image.open(path).convert('RGBA')
    except Exception:
        return ''
    image.thumbnail((size, size * 2))
    out = io.BytesIO()
    image.save(out, 'WEBP', quality=80)
    return 'data:image/webp;base64,' + base64.b64encode(out.getvalue()).decode()


def art_index():
    """English answer name -> image file, the same pictures the survey tiles show."""
    content = json.loads((WEB / 'content.json').read_text(encoding='utf8'))
    files = {}
    for person in content.get('characters', []):
        if person.get('sprite'):
            files.setdefault(person['name'], WEB / 'assets' / person['sprite'])
    for key, row in content.get('artifacts', {}).items():
        art = (content.get('artifactInfo', {}).get(key) or {}).get('art')
        if art:
            files.setdefault(
                row[0], WEB / 'assets/relics' / (art if re.search(r'\.(png|svg)$', str(art), re.I) else f'{art}.jpg')
            )
    for name, code in (('Tag Duels', 81332143), ('Draft Duels', 3549275), ('Ultimate Collector', 17375316)):
        files[name] = WEB / f'assets/menu/{code}.jpg'
    return files


def words(wishes):
    """The 40 most common words (each counted once per wish) used in more than one wish: [[word, count]]."""
    counts = Counter()
    for text in wishes:
        seen = set()
        for word in re.findall(r"[^\W\d_][\w'-]{2,}", text.lower()):
            word = word.strip("'-")
            if word not in STOP and word not in seen and len(word) > 2:
                seen.add(word)
                counts[word] += 1
    return [[top_word, wish_count] for top_word, wish_count in counts.most_common(TOP_WORDS) if wish_count > 1]


def page_template():
    """The page with this survey's name and the world map (tools/survey-map.json) filled in; tools/survey_site.py uses it too."""
    template = (ROOT / 'tools/survey_report_template.html').read_text(encoding='utf8')
    template = template.replace('10K Survey Results', SURVEY['label'] + ' Survey Results').replace(
        '10K Player Survey', SURVEY['label'] + ' Player Survey'
    )
    world = (ROOT / 'tools/survey-map.json').read_text(encoding='utf8').strip()
    assert template.count('/*MAP*/null') == 1
    return template.replace('/*MAP*/null', world)


def build(text):
    """The finished HTML page for an answers CSV: the template with all tallies, wishes and pictures filled in."""
    rows = [row for row in csv.DictReader(io.StringIO(text.lstrip('\ufeff')))]
    files = art_index()
    tally = {key: Counter(row[key] for row in rows if row.get(key)) for key, _ in QUESTIONS}
    used = {name for counter in tally.values() for name, _ in counter.most_common(PICTURED_ANSWERS)}
    images = {name: thumb(files[name]) for name in used if name in files and files[name].exists()}
    days = Counter((row.get('received_utc') or '')[:10] for row in rows if row.get('received_utc'))
    countries = Counter(row['country'] for row in rows if row.get('country'))
    # The map colours countries by ISO code (country_code); the name (English) is for its tooltip.
    codes = Counter(row['country_code'] for row in rows if row.get('country_code'))
    names = {row['country_code']: row.get('country') or row['country_code'] for row in rows if row.get('country_code')}
    wishes = [
        {'at': row.get('received_utc', ''), 'from': row.get('country', ''), 'text': row['wish'].lstrip("'")}
        for row in rows
        if (row.get('wish') or '').strip()
    ]
    wishes.sort(key=lambda w: w['at'], reverse=True)
    data = {
        'generated': datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC'),
        'total': len(rows),
        'answered': {key: sum(tally[key].values()) for key, _ in QUESTIONS},
        'questions': {key: {'title': title, 'counts': tally[key].most_common()} for key, title in QUESTIONS},
        'countries': countries.most_common(),
        'countryCodes': [[code, names[code], count] for code, count in codes.most_common()],
        'skippedCountry': sum(1 for row in rows if not row.get('country')),
        'days': sorted(days.items()),
        'wishes': wishes,
        'words': words(wish['text'] for wish in wishes),
        'images': images,
        'last': max((row.get('received_utc') or '' for row in rows), default=''),
    }
    return page_template().replace('/*DATA*/null', json.dumps(data, ensure_ascii=False).replace('</', '<\\/'))


def main():
    """Command line (see the module docstring)."""
    stamp = datetime.now().strftime('%Y-%m-%dT%H-%M')
    args = [arg for arg in sys.argv[1:] if arg != '--50k']
    default = Path(f"{SURVEY['folder']}/{stamp}/survey-report.html")
    if args:
        text = Path(args[0]).read_text(encoding='utf-8-sig')
        out = Path(args[1]) if len(args) > 1 else default
    else:
        text = download()
        out = default
    if out.exists():
        raise SystemExit(f'Refusing to overwrite {out}')
    out.parent.mkdir(parents=True, exist_ok=True)
    if not args:
        (out.parent / SURVEY['csv']).write_text(text, encoding='utf-8-sig')
    out.write_text(build(text), encoding='utf8')
    print(f'Wrote {out} ({len(list(csv.DictReader(io.StringIO(text.lstrip(chr(0xFEFF))))))} answers)')


if __name__ == '__main__':
    main()
