"""Gallery viewer and shop category card lists (the dev's Discord ideas, approved by the user 2026-12-09): the portrait info
panel's headings, the SHOP BOOST row's "View cards" and the category card window. All 8 languages plus Arabic.

The character info itself (gallery-character-info.json) stays English for now. Existing translations are never
overwritten, Arabic included. After this, run tools/i18n/build_bundles.py (take temp/i18n.lock first). Re-running changes
nothing."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "First appearance": (
        "Erster Auftritt",
        "Primera aparición",
        "Première apparition",
        "Prima apparizione",
        "Primeira aparição",
        "初登場",
        "첫 등장",
        "首次登场",
    ),
    "Notable duels": (
        "Bekannte Duelle",
        "Duelos destacados",
        "Duels marquants",
        "Duelli importanti",
        "Duelos marcantes",
        "主なデュエル",
        "주요 듀얼",
        "重要决斗",
    ),
    "Source": ("Quelle", "Fuente", "Source", "Fonte", "Fonte", "出典", "출처", "来源"),
    "View cards": (
        "Karten ansehen",
        "Ver cartas",
        "Voir les cartes",
        "Vedi carte",
        "Ver cartas",
        "カードを見る",
        "카드 보기",
        "查看卡牌",
    ),
    "Every card this shop boost can feature in the shop.": (
        "Alle Karten, die dieser Shop-Boost im Shop anbieten kann.",
        "Todas las cartas que esta mejora de tienda puede ofrecer en la tienda.",
        "Toutes les cartes que ce boost de boutique peut proposer en boutique.",
        "Tutte le carte che questo potenziamento del negozio può offrire nel negozio.",
        "Todas as cartas que este bônus de loja pode oferecer na loja.",
        "このショップブーストでショップに並ぶ可能性のある全カード。",
        "이 상점 부스트로 상점에 나올 수 있는 모든 카드입니다.",
        "此商店加成可能在商店中提供的所有卡牌。",
    ),
    "Loading cards…": (
        "Karten werden geladen…",
        "Cargando cartas…",
        "Chargement des cartes…",
        "Caricamento delle carte…",
        "Carregando cartas…",
        "カードを読み込み中…",
        "카드 불러오는 중…",
        "正在加载卡牌…",
    ),
    "No cards.": (
        "Keine Karten.",
        "No hay cartas.",
        "Aucune carte.",
        "Nessuna carta.",
        "Nenhuma carta.",
        "カードがありません。",
        "카드가 없습니다.",
        "没有卡牌。",
    ),
}
AR = {
    "First appearance": "أول ظهور",
    "Notable duels": "مبارزات بارزة",
    "Source": "المصدر",
    "View cards": "عرض البطاقات",
    "Every card this shop boost can feature in the shop.": "كل البطاقات التي يمكن أن يعرضها تعزيز المتجر هذا في المتجر.",
    "Loading cards…": "جارٍ تحميل البطاقات…",
    "No cards.": "لا توجد بطاقات.",
}
assert set(AR) == set(TERMS) and all(len(v) == len(LANGS) for v in TERMS.values())


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for key, values in TERMS.items():
            if key not in table:
                table[key] = values[index]
                count += 1
        if count:
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    path = ROOT / "data/i18n/ui/ar.json"
    table = json.loads(path.read_text(encoding="utf8"))
    fresh_ar = {key: text for key, text in AR.items() if key not in table}
    if fresh_ar:
        table.update(fresh_ar)
        write_text(
            path,
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    added["ar"] = len(fresh_ar)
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
                "ctx": "Dec 9: Gallery viewer and shop category card lists (mobile.js)",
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
