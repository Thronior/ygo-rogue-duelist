"""Dec 11 (user): a Credits window in Settings > About and Tutorial (android/web/src/core/credits.js, opened by the Credits
button in mobile.js). Adds the button label and the window's eight section titles. The credit lines themselves are names
and stay English. Words follow each language's existing "Relics", "Curses" and "Deck".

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
TERMS = {
    "Credits": (
        "Credits",
        "Créditos",
        "Crédits",
        "Riconoscimenti",
        "Créditos",
        "クレジット",
        "크레딧",
        "制作人员",
        "製作人員",
        "الشكر والتقدير",
    ),
    "Art": (
        "Grafik",
        "Arte",
        "Graphismes",
        "Grafica",
        "Arte",
        "アート",
        "아트",
        "美术",
        "美術",
        "الرسوم",
    ),
    "Voices": (
        "Stimmen",
        "Voces",
        "Voix",
        "Voci",
        "Vozes",
        "ボイス",
        "음성",
        "配音",
        "配音",
        "الأصوات",
    ),
    "Code contributions": (
        "Code-Beiträge",
        "Contribuciones de código",
        "Contributions au code",
        "Contributi al codice",
        "Contribuições de código",
        "コードへの貢献",
        "코드 기여",
        "代码贡献",
        "程式碼貢獻",
        "مساهمات برمجية",
    ),
    "Translations": (
        "Übersetzungen",
        "Traducciones",
        "Traductions",
        "Traduzioni",
        "Traduções",
        "翻訳",
        "번역",
        "翻译",
        "翻譯",
        "الترجمات",
    ),
    "Engine, data and fonts": (
        "Engine, Daten und Schriften",
        "Motor, datos y fuentes",
        "Moteur, données et polices",
        "Motore, dati e font",
        "Motor, dados e fontes",
        "エンジン・データ・フォント",
        "엔진, 데이터, 글꼴",
        "引擎、数据与字体",
        "引擎、資料與字型",
        "المحرك والبيانات والخطوط",
    ),
    "Discord contributors": (
        "Discord-Mitwirkende",
        "Colaboradores de Discord",
        "Contributeurs Discord",
        "Collaboratori di Discord",
        "Colaboradores do Discord",
        "Discordの協力者",
        "Discord 기여자",
        "Discord 贡献者",
        "Discord 貢獻者",
        "المساهمون على Discord",
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())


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
                "kind": "exact",
                "ctx": "mobile.js / credits.js: Credits window in Settings > About and Tutorial (Dec 11)",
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
