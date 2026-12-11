"""Adds The Wicked Avatar (21208154), the third Wicked God, to the card pool and to every pack that already holds The
Wicked Eraser (57793869) or The Wicked Dreadroot (62180201) (user, 2026-12-09: "yes and add it to all the packs that have
the other wicked gods"). The engine already had its script and data; it was outside the era cutoff, so like the Toon,
Plant and survey cards (tools/add_nov23_toon_cards.py, tools/add_nov25_survey_cards.py) it goes into data/era-cards.json
and data/opponent-card-exceptions.json, with card data from runtime/expansions/cards.cdb, the official text in the 8
languages from mycard's locale databases and the art from a folder of <id>.jpg files. Arabic has no official text: its
entry is written here in the wording of the Eraser and Dreadroot entries, and an existing Arabic entry is never replaced.

Packs: Avatar joins the same pool as the Wicked Gods already there and copies their rarity label, rare-slot display and
pull weight, so it is exactly as rare as its siblings in each pack (Yami Bakura, Yami Marik, Nightmare Legion today).

Usage: python tools/add_dec9_wicked_avatar.py <mycard locales dir> <art dir>
Never overwrites an existing card, translation or picture; re-running changes nothing. Afterwards run
tools/build_android.py --sync-only (content.json, campaign files, Draft/collector catalogs, language bundles), which
means a rooms Worker deploy at release.
"""

import json, runpy, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Reuses add_nov23_toon_cards.py's main() (card data, translations and art); run_name keeps its own __main__ from running.
toon = runpy.run_path(str(ROOT / 'tools/add_nov23_toon_cards.py'), run_name='wicked_avatar')
AVATAR, ERASER, DREADROOT = 21208154, 57793869, 62180201
IDS = (AVATAR,)
# The card's data/i18n/cards/ar.json entry: [name, effect text, the 16 effect hint strings (str1-str16)].
ARABIC = [
    'الأفاتار الشرير',
    'لا يمكن استدعاء هذه البطاقة بشكل خاص. لا يمكن استدعاء هذه البطاقة بشكل عادي أو محجوب إلا بالتضحية بـ3 وحوش. '
    'إذا تم استدعاء هذه البطاقة بشكل عادي: لا يمكن لخصمك تفعيل بطاقات السحر والفخ حتى نهاية دوره الثاني بعد تفعيل '
    'هذا التأثير. تصبح نقاط هجوم ودفاع هذه البطاقة مساوية لأعلى نقاط هجوم في الملعب +100، باستثناء "الأفاتار الشرير".',
    ['متأثر بـ"الأفاتار الشرير"', 'متأثر بـ"الأفاتار الشرير": لا يمكن تفعيل بطاقات السحر والفخ'] + [''] * 14,
]


def add_to_packs():
    """Puts the card in every pack that holds another Wicked God, in the same slot and with the same rarity and weight."""
    path = ROOT / 'data/packs.json'
    packs = json.loads(path.read_text(encoding='utf8'))
    changed = False
    for pack in packs:
        siblings = [cid for cid in (ERASER, DREADROOT) if cid in pack['common'] or cid in pack['rare']]
        if not siblings or AVATAR in pack['common'] or AVATAR in pack['rare']:
            continue
        model = siblings[0]
        pool = 'rare' if model in pack['rare'] else 'common'
        pack[pool].append(AVATAR)
        if str(model) in pack.get('rarities', {}):
            pack['rarities'][str(AVATAR)] = list(pack['rarities'][str(model)])
        if model in pack.get('rare_display', []):
            pack['rare_display'].append(AVATAR)
        if str(model) in pack.get('rarity_weights', {}):
            pack['rarity_weights'][str(AVATAR)] = pack['rarity_weights'][str(model)]
        changed = True
        print('pack', pack['id'], pool, pack.get('rarities', {}).get(str(AVATAR), '(pack default)'))
    if changed:
        path.write_text(json.dumps(packs, ensure_ascii=False, indent=2) + '\n', encoding='utf8')


def add_arabic():
    """Writes the Arabic entry unless the card already has one."""
    path = ROOT / 'data/i18n/cards/ar.json'
    table = json.loads(path.read_text(encoding='utf8'))
    if str(AVATAR) in table:
        return
    table[str(AVATAR)] = ARABIC
    path.write_text(json.dumps(table, ensure_ascii=False, indent=1) + '\n', encoding='utf8')
    print('ar', AVATAR, ARABIC[0])


if __name__ == '__main__':
    # The Toon script's functions read its own IDS global: point it at this card.
    toon['main'].__globals__['IDS'] = IDS
    toon['main'](*sys.argv[1:3])
    add_arabic()
    add_to_packs()
