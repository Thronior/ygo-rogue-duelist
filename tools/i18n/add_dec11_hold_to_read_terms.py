"""Dec 11, Hold to Read Cards (user: "i got permission add it", 冷到零度 C's mod built in): the Gameplay setting's name and
description (android/web/mobile.js gameplaySettings), in every language.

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
    "Hold to Read Cards": (
        "Karten durch Halten lesen",
        "Mantener para leer cartas",
        "Maintenir pour lire les cartes",
        "Tieni premuto per leggere le carte",
        "Segurar para ler cards",
        "長押しでカードを確認",
        "길게 눌러 카드 보기",
        "长按查看卡片",
        "長按查看卡片",
        "الضغط المطوّل لقراءة البطاقات",
    ),
    "Touch screens: hold a card in a duel to read it, let go to close it.": (
        "Touchscreens: Halte im Duell eine Karte gedrückt, um sie zu lesen, und lass los, um sie zu schließen.",
        "Pantallas táctiles: mantén pulsada una carta en un duelo para leerla y suéltala para cerrarla.",
        "Écrans tactiles : maintenez une carte en duel pour la lire, relâchez pour la fermer.",
        "Schermi touch: tieni premuta una carta in un duello per leggerla, rilascia per chiuderla.",
        "Telas de toque: segure um card no duelo para lê-lo e solte para fechá-lo.",
        "タッチ画面：デュエル中にカードを長押しすると内容を表示し、指を離すと閉じます。",
        "터치스크린: 듀얼 중 카드를 길게 누르면 내용을 보고, 손을 떼면 닫힙니다.",
        "触屏：决斗中长按卡片即可查看，松开即关闭。",
        "觸控螢幕：決鬥時長按卡片即可查看，放開即關閉。",
        "الشاشات اللمسية: اضغط مطوّلًا على بطاقة أثناء المبارزة لقراءتها، وارفع إصبعك لإغلاقها.",
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
CTX = "Dec 11, Settings > Gameplay: Hold to Read Cards (touch screens)"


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
