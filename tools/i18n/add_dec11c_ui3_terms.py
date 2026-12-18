"""Dec 11 evening (dec11c, ui3): the Watch CPU duel tournament counts the empty slots (Araw, Discord Dec 11: on a phone
the right half of a 16 or 32 bracket starts off screen; android/web/src/replays/cpu-tournament.js), and the Firefox notice's
"Don't show this again" box (cynoid, Discord Dec 11; android/web/mobile.js firefoxNotice), in every language.

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)
TERMS = {
    "{0} of {1} slots still empty. Tap one to choose a duelist.": (
        "{0} von {1} Plätzen noch leer. Tippe auf einen, um einen Duellanten zu wählen.",
        "{0} de {1} huecos aún vacíos. Toca uno para elegir un duelista.",
        "{0} places sur {1} encore vides. Touche-en une pour choisir un duelliste.",
        "{0} posti su {1} ancora vuoti. Toccane uno per scegliere un duellante.",
        "{0} de {1} vagas ainda vazias. Toque numa para escolher um duelista.",
        "{1}枠中{0}枠が空いています。枠をタップしてデュエリストを選択。",
        "{1}자리 중 {0}자리가 아직 비어 있습니다. 자리를 눌러 듀얼리스트를 고르세요.",
        "{1} 个空位中还有 {0} 个未填。点击空位选择决斗者。",
        "{1} 個空位中還有 {0} 個未填。點選空位以選擇決鬥者。",
        "لا تزال {0} من {1} خانات فارغة. انقر على خانة لاختيار مبارز.",
    ),
    "Don't show this again": (
        "Nicht mehr anzeigen",
        "No volver a mostrar",
        "Ne plus afficher",
        "Non mostrare più",
        "Não mostrar novamente",
        "今後は表示しない",
        "다시 보지 않기",
        "不再显示",
        "不再顯示",
        "عدم الإظهار مرة أخرى",
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
assert all(
    ("{0}" in key) == all("{0}" in v and "{1}" in v for v in values)
    for key, values in TERMS.items()
)
CTX = 'Dec 11 evening (dec11c): Watch CPU duel tournament empty-slot count; Firefox notice "Don\'t show this again"'


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        fresh = {
            key: values[index] for key, values in TERMS.items() if key not in table
        }
        if fresh:
            table.update(fresh)
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = len(fresh)
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": CTX,
            }
        )
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
