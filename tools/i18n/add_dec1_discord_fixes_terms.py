"""Discord Dec 1 fixes: the Extra Deck pane's Hide/Show button labels in the split deck editor (card-search.js) and the
My decks delete button and its storage error (cpu-viewer.js), in the 8 game languages. "Hide", "Show", "Delete" and
'Delete "{0}"? This can't be undone.' already exist. Extra Deck follows the existing table entries. Existing translations
are never overwritten. Run once; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Hide Extra Deck": (
        "Extra Deck ausblenden",
        "Ocultar Deck Extra",
        "Masquer l'Extra Deck",
        "Nascondi Extra Deck",
        "Ocultar Deck Adicional",
        "エクストラデッキを隠す",
        "엑스트라 덱 숨기기",
        "隐藏额外卡组",
    ),
    "Show Extra Deck": (
        "Extra Deck anzeigen",
        "Mostrar Deck Extra",
        "Afficher l'Extra Deck",
        "Mostra Extra Deck",
        "Mostrar Deck Adicional",
        "エクストラデッキを表示",
        "엑스트라 덱 표시",
        "显示额外卡组",
    ),
    "Delete {0}": (
        "{0} löschen",
        "Eliminar {0}",
        "Supprimer {0}",
        "Elimina {0}",
        "Excluir {0}",
        "{0}を削除",
        "{0} 삭제",
        "删除{0}",
    ),
    "Storage is full or unavailable.": (
        "Der Speicher ist voll oder nicht verfügbar.",
        "El almacenamiento está lleno o no disponible.",
        "Le stockage est plein ou indisponible.",
        "La memoria è piena o non disponibile.",
        "O armazenamento está cheio ou indisponível.",
        "ストレージがいっぱいか、利用できません。",
        "저장 공간이 가득 찼거나 사용할 수 없습니다.",
        "存储空间已满或不可用。",
    ),
}
KIND = {"Delete {0}": "pattern"}


def main():
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf8"))
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    known = {r["en"] for r in rows}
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
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": KIND.get(key, "exact"),
                "ctx": "Split deck editor Extra Deck fold, My decks delete (card-search.js, cpu-viewer.js), Discord 2026-12-01",
            }
        )
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
