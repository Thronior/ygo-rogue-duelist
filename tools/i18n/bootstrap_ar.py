"""Create or refresh the Arabic locale scaffolding without replacing translations.

The game's UI catalog grows as the source game changes. Missing Arabic entries
are kept as their English source text until translated, so the locale remains
valid and a later run can safely add newly discovered keys.
"""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
I18N = ROOT / "data/i18n"

# First-pass core terms. Card rules use the Arab-Duelists card records imported
# by tools/import_arab_duelists.py; this map is for the game's own interface.
SEED = {
    "Activate": "تفعيل",
    "Attack": "هجوم",
    "Back": "رجوع",
    "Battle Phase": "مرحلة المعركة",
    "Cancel": "إلغاء",
    "Card": "بطاقة",
    "Cards": "البطاقات",
    "Choose": "اختر",
    "Close": "إغلاق",
    "Collection": "المجموعة",
    "Continue": "متابعة",
    "Deck": "مجموعة",
    "Decks": "المجموعات",
    "Defeat": "هزيمة",
    "Done": "تم",
    "Draw Phase": "مرحلة السحب",
    "Effect": "تأثير",
    "End Phase": "مرحلة النهاية",
    "End turn →": "إنهاء الدور ←",
    "Exit": "خروج",
    "Graveyard": "المقبرة",
    "Hand": "اليد",
    "Language": "اللغة",
    "Life Points": "نقاط الحياة",
    "Loading": "جارٍ التحميل",
    "Main Menu": "القائمة الرئيسية",
    "Main Phase": "المرحلة الرئيسية",
    "Monster Zone": "منطقة الوحوش",
    "New run": "جولة جديدة",
    "No": "لا",
    "Normal Summon": "استدعاء عادي",
    "Opponent": "الخصم",
    "Options": "الخيارات",
    "Play": "العب",
    "Save": "حفظ",
    "Select": "اختيار",
    "Settings": "الإعدادات",
    "Shop": "المتجر",
    "Special summon": "استدعاء خاص",
    "Spell & Trap Zone": "منطقة السحر والفخ",
    "Standby Phase": "مرحلة الاستعداد",
    "Start": "ابدأ",
    "Yes": "نعم",
    "العربية": "العربية",
}


def read(path, default):
    return json.loads(path.read_text(encoding="utf8")) if path.exists() else default


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )


def main():
    catalog = read(I18N / "catalog.json", [])
    keys = list(dict.fromkeys(row["en"] for row in catalog))
    ui_path = I18N / "ui/ar.json"
    ui = read(ui_path, {})
    for key in keys:
        ui.setdefault(key, key)
    for key, value in SEED.items():
        if key not in ui or ui[key] == key:
            ui[key] = value
    for key, value in ui.items():
        if sorted(re.findall(r"\{\d+\}", key)) != sorted(re.findall(r"\{\d+\}", value)):
            raise SystemExit(f"Placeholder mismatch in Arabic UI entry: {key!r}")
    write(ui_path, dict(sorted(ui.items())))

    cards_path = I18N / "cards/ar.json"
    cards = read(cards_path, {})
    write(cards_path, dict(sorted(cards.items(), key=lambda row: int(row[0]))))

    system_path = I18N / "system/ar.json"
    system = read(system_path, {"system": {}, "setnames": {}})
    system.setdefault("system", {})
    system.setdefault("setnames", {})
    write(system_path, system)

    random_path = I18N / "random/ar.json"
    random = read(random_path, {"units": {}})
    random.setdefault("units", {})
    write(random_path, random)

    glossary_path = I18N / "glossary/ar.json"
    if not glossary_path.exists():
        write(
            glossary_path,
            [
                {"term": "Monster", "translation": "وحش"},
                {"term": "Spell", "translation": "سحر"},
                {"term": "Trap", "translation": "فخ"},
                {"term": "Normal Summon", "translation": "استدعاء عادي"},
                {"term": "Special Summon", "translation": "استدعاء خاص"},
                {"term": "Tribute", "translation": "تضحية"},
                {"term": "Graveyard", "translation": "المقبرة"},
                {"term": "banish", "translation": "ينفي"},
                {"term": "once per turn", "translation": "مرة واحدة كل دور"},
            ],
        )

    translated = sum(ui.get(key, key) != key for key in keys)
    print(
        f"Arabic locale ready: {len(keys)} UI keys, {translated} translated, {len(cards)} card entries."
    )


if __name__ == "__main__":
    main()
