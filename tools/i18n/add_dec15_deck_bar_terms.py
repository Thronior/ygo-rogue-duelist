"""Dec 15 (deck builder rework): the filter bar every deck editor shares (android/web/src/deck/deck-bar.js, deck-filters.js) and the
new Duel Look "Paper & Ink" (android/web/src/ui/display-options.js; plain "Paper" is already the rock-paper-scissors word).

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
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar). Card terms follow the official card game wording of each language.
TERMS = {
    "Card subtype": (
        "Karten-Untertyp",
        "Subtipo de carta",
        "Sous-type de carte",
        "Sottotipo di carta",
        "Subtipo de card",
        "カードの種類",
        "카드 세부 종류",
        "卡片子类型",
        "卡片子類型",
        "النوع الفرعي للبطاقة",
    ),
    "First letter": (
        "Anfangsbuchstabe",
        "Primera letra",
        "Première lettre",
        "Prima lettera",
        "Primeira letra",
        "頭文字",
        "첫 글자",
        "首字母",
        "首字母",
        "الحرف الأول",
    ),
    "Card filters": (
        "Kartenfilter",
        "Filtros de cartas",
        "Filtres de cartes",
        "Filtri delle carte",
        "Filtros de cards",
        "カードフィルター",
        "카드 필터",
        "卡片筛选",
        "卡片篩選",
        "فلاتر البطاقات",
    ),
    "Clear search": (
        "Suche löschen",
        "Borrar búsqueda",
        "Effacer la recherche",
        "Cancella ricerca",
        "Limpar busca",
        "検索をクリア",
        "검색 지우기",
        "清除搜索",
        "清除搜尋",
        "مسح البحث",
    ),
    "Clear all filters": (
        "Alle Filter löschen",
        "Borrar todos los filtros",
        "Effacer tous les filtres",
        "Cancella tutti i filtri",
        "Limpar todos os filtros",
        "すべてのフィルターをクリア",
        "모든 필터 지우기",
        "清除所有筛选",
        "清除所有篩選",
        "مسح كل الفلاتر",
    ),
    "Synchro Monster": (
        "Synchromonster",
        "Monstruo de Sincronía",
        "Monstre Synchro",
        "Mostro Synchro",
        "Monstro Sincro",
        "シンクロモンスター",
        "싱크로 몬스터",
        "同调怪兽",
        "同步怪獸",
        "وحش سينكرو",
    ),
    "Xyz Monster": (
        "Xyz-Monster",
        "Monstruo Xyz",
        "Monstre Xyz",
        "Mostro Xyz",
        "Monstro Xyz",
        "エクシーズモンスター",
        "엑시즈 몬스터",
        "超量怪兽",
        "超量怪獸",
        "وحش إكسيز",
    ),
    "Link Monster": (
        "Linkmonster",
        "Monstruo de Enlace",
        "Monstre Lien",
        "Mostro Link",
        "Monstro Link",
        "リンクモンスター",
        "링크 몬스터",
        "连接怪兽",
        "連結怪獸",
        "وحش لينك",
    ),
    "Gemini Monster": (
        "Zwillingsmonster",
        "Monstruo Géminis",
        "Monstre Gémeau",
        "Mostro Gemello",
        "Monstro Gêmeos",
        "デュアルモンスター",
        "듀얼 몬스터",
        "二重怪兽",
        "二重怪獸",
        "وحش جيميني",
    ),
    "Paper & Ink": (
        "Papier & Tinte",
        "Papel y tinta",
        "Papier et encre",
        "Carta e inchiostro",
        "Papel e tinta",
        "紙とインク",
        "종이와 잉크",
        "纸与墨",
        "紙與墨",
        "ورق وحبر",
    ),
}
CTX = 'Dec 15 (deck builder rework): filter bar titles and choices (deck-bar.js, deck-filters.js); "Paper & Ink" is a Duel Look name (display-options.js)'


def main(base=ROOT):
    added = {}
    for index, lang in enumerate(LANGS):
        path = base / f"data/i18n/ui/{lang}.json"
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
    catalog_path = base / "data/i18n/catalog.json"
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
    # An optional folder holding a data/i18n copy (tests, or a clean checkout); the game's own by default.
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT)
