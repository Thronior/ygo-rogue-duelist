"""The Mod Maker's data for sleeves, music, opponent lines and Duel Looks (tools/export_mod_maker_data.py "cosmetics").

The formats are in android/web/mod-cosmetics.js; its LOOK_SETTINGS list is read here as JSON (between /*json*/ and
/*end*/), and each base Look's own values for those settings come from the CSS variables in android/web/mobile.css, so
the Maker can show what a setting is before a mod changes it.
"""

import json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'android/web'


def look_settings():
    """mod-cosmetics.js's LOOK_SETTINGS list."""
    text = (WEB / 'mod-cosmetics.js').read_text(encoding='utf8')
    # The list sits between /*json*/ and /*end*/; the formatter may put the closing ';' before /*end*/.
    return json.loads(text.split('/*json*/', 1)[1].split('/*end*/', 1)[0].strip().rstrip(';'))


def _bases():
    """mod-cosmetics.js's BASE_LOOKS list (written with single quotes, read as JSON)."""
    text = (WEB / 'mod-cosmetics.js').read_text(encoding='utf8')
    pairs = re.search(r'export const BASE_LOOKS\s*=\s*(\[.*?\]);', text, re.S).group(1)
    return json.loads(pairs.replace("'", '"'))


def look_defaults(settings):
    """{base look id ('' = Default): {setting key: the game's value}} for settings that are CSS variables."""
    css = (WEB / 'mobile.css').read_text(encoding='utf8')
    wanted = {setting['var']: setting['key'] for setting in settings if setting.get('var')}
    out = {}
    for match in re.finditer(r':root(?:\[data-duel-theme="([a-z-]+)"\])?\s*\{([^{}]*)\}', css):
        base = match.group(1) or ''
        for decl in match.group(2).split(';'):
            name, _, value = decl.partition(':')
            name = name.strip()
            if name in wanted and value.strip():
                out.setdefault(base, {})[wanted[name]] = value.strip()
    # Default's own colours apply under every Look unless that Look sets its own.
    for base, values in out.items():
        if base:
            for key, value in out.get('', {}).items():
                values.setdefault(key, value)
    return out


def sleeves():
    """The card sleeves for the Maker (id, name, text, tier, unlock kind) and, per unlock kind, the keys a mod's unlock
    rule can use."""
    rows = json.loads((ROOT / 'data/card-sleeves.json').read_text(encoding='utf8'))['sleeves']
    keys = {}
    for sleeve in rows:
        rule = sleeve['rule']
        if 'key' in rule and rule['kind'] in ('lifetime', 'win', 'duel', 'run', 'mark'):
            keys.setdefault(rule['kind'], set()).add(rule['key'])
        for key in rule.get('keys', {}):
            keys.setdefault('lifetime', set()).add(key)
    import sleeve_progress

    keys.setdefault('lifetime', set()).update(
        sleeve_progress.DUEL_TOTALS
        + ('coins', 'rerolls', 'relicFusions', 'tagWins', 'levelMinusOneWins', 'fusion', 'ritual')
    )
    keys.setdefault('mark', set()).update(sleeve_progress.MARKS)
    return dict(
        list=[
            dict(
                id=sleeve['id'],
                name=sleeve['art'],
                text=sleeve['text'],
                tier=sleeve.get('tier', ''),
                kind=sleeve['rule']['kind'],
            )
            for sleeve in rows
        ],
        keys={kind: sorted(kind_keys) for kind, kind_keys in keys.items()},
    )


def soundtrack():
    """The soundtrack's tracks (id, title, game) that have their .m4a file."""
    tracks = json.loads((ROOT / 'assets/music/soundtrack.json').read_text(encoding='utf8'))['tracks']
    return [
        dict(id=track_id, title=track.get('title', track_id), game=track.get('game', ''))
        for track_id, track in tracks.items()
        if (ROOT / 'assets/music' / f'{track_id}.m4a').exists()
    ]


def cosmetics():
    """All of it: {sleeves, soundtrack, looks: {bases, settings, fonts, defaults}}."""
    settings = look_settings()
    fonts = re.findall(
        r'(\w+):',
        re.search(
            r'export const LOOK_FONTS\s*=\s*\{(.*?)\};', (WEB / 'mod-cosmetics.js').read_text(encoding='utf8'), re.S
        ).group(1),
    )
    return dict(
        sleeves=sleeves(),
        soundtrack=soundtrack(),
        looks=dict(
            bases=_bases(),
            settings=settings,
            fonts=[font for font in fonts if font in ('default', 'serif', 'sans', 'mono', 'card', 'display', 'pixel')],
            defaults=look_defaults(settings),
        ),
    )


if __name__ == '__main__':
    import sys

    sys.path.insert(0, str(ROOT))
    print(json.dumps(cosmetics(), indent=1)[:3000])
