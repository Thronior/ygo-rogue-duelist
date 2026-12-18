"""Dec 11 evening, relic picks that can be left empty ask before Cancel picks nothing (flag f8b46453; user: "Yes, add a
check"): the question window's texts (android/web/mobile.js cancel-target), in every language.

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
    "Pick nothing?": (
        "Nichts auswählen?",
        "¿No elegir nada?",
        "Ne rien choisir ?",
        "Non scegliere nulla?",
        "Não escolher nada?",
        "何も選ばない？",
        "아무것도 고르지 않을까요?",
        "什么都不选？",
        "什麼都不選？",
        "عدم اختيار أي شيء؟",
    ),
    "Pick nothing": (
        "Nichts auswählen",
        "No elegir nada",
        "Ne rien choisir",
        "Non scegliere nulla",
        "Não escolher nada",
        "何も選ばない",
        "아무것도 고르지 않기",
        "什么都不选",
        "什麼都不選",
        "عدم اختيار أي شيء",
    ),
    "If you pick no cards, this relic's effect does nothing.": (
        "Wenn du keine Karten auswählst, hat der Effekt dieses Relikts keine Wirkung.",
        "Si no eliges ninguna carta, el efecto de esta reliquia no hace nada.",
        "Si vous ne choisissez aucune carte, l'effet de cette relique ne fait rien.",
        "Se non scegli nessuna carta, l'effetto di questa reliquia non fa nulla.",
        "Se você não escolher nenhum card, o efeito desta relíquia não faz nada.",
        "カードを選ばない場合、このレリックの効果は何も起こりません。",
        "카드를 고르지 않으면 이 유물의 효과는 아무 일도 일어나지 않습니다.",
        "如果不选择任何卡片，这个遗物的效果不会发生任何事。",
        "如果不選擇任何卡片，這個遺物的效果不會發生任何事。",
        "إذا لم تختر أي بطاقة، فلن يفعل تأثير هذا الأثر شيئًا.",
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
CTX = "Dec 11 evening, duel: question before Cancel on a relic pick that can be left empty"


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
        rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": CTX})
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
