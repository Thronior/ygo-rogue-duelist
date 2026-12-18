"""Stats > Device stats > Online (Discord Dec 9, mango; android/web/src/multiplayer/online-record.js onlineRecordMarkup): the tab's
heading, its line, the empty state and the online mode names, in the 8 languages plus Arabic. The mode names build on
each language's existing "Tag Duels" / "Draft Duels" and final-duel terms, so they match the menus. "Online",
"Ultimate Collector" and "{0} win rate" already exist everywhere. After this, run tools/i18n/build_bundles.py.
Existing translations (Arabic included) are never overwritten; running it again changes nothing.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")
HEADING = "Online duels"
LINE = "Wins and losses in online duels on this device. Every finished duel counts once; watching a room never counts."
EMPTY = "No online duels yet."
FINAL = "Tag Duels: final duel"
DRAFT_1V1 = "Draft Duels (1v1)"
DRAFT_2V2 = "Draft Duels (2v2)"
HEADINGS = {
    "de": "Online-Duelle",
    "es": "Duelos en línea",
    "fr": "Duels en ligne",
    "it": "Duelli online",
    "pt": "Duelos online",
    "ja": "オンラインデュエル",
    "ko": "온라인 듀얼",
    "zh": "在线决斗",
    "ar": "المبارزات عبر الإنترنت",
}
LINES = {
    "de": "Siege und Niederlagen in Online-Duellen auf diesem Gerät. Jedes beendete Duell zählt einmal; Zuschauen zählt nie.",
    "es": "Victorias y derrotas en duelos en línea en este dispositivo. Cada duelo terminado cuenta una vez; mirar una sala nunca cuenta.",
    "fr": "Victoires et défaites en duels en ligne sur cet appareil. Chaque duel terminé compte une fois ; regarder une salle ne compte jamais.",
    "it": "Vittorie e sconfitte nei duelli online su questo dispositivo. Ogni duello concluso conta una volta; guardare una stanza non conta mai.",
    "pt": "Vitórias e derrotas em duelos online neste dispositivo. Cada duelo terminado conta uma vez; assistir a uma sala nunca conta.",
    "ja": "この端末でのオンラインデュエルの勝敗です。終了したデュエルはそれぞれ1回だけ数えられ、観戦は数えられません。",
    "ko": "이 기기에서 치른 온라인 듀얼의 승패입니다. 끝난 듀얼은 한 번씩만 집계되며, 관전은 집계되지 않습니다.",
    "zh": "此设备上在线决斗的胜负记录。每场结束的决斗只计一次；观战从不计入。",
    "ar": "الانتصارات والهزائم في المبارزات عبر الإنترنت على هذا الجهاز. تُحتسب كل مبارزة منتهية مرة واحدة؛ ولا تُحتسب مشاهدة غرفة أبدًا.",
}
EMPTIES = {
    "de": "Noch keine Online-Duelle.",
    "es": "Aún no hay duelos en línea.",
    "fr": "Aucun duel en ligne pour l'instant.",
    "it": "Ancora nessun duello online.",
    "pt": "Ainda não há duelos online.",
    "ja": "オンラインデュエルはまだありません。",
    "ko": "아직 온라인 듀얼이 없습니다.",
    "zh": "尚无在线决斗。",
    "ar": "لا توجد مبارزات عبر الإنترنت حتى الآن.",
}
# "Final duel" as each language's existing "Final duel: Draw" says it (the part before the colon).
FINAL_SEPARATOR = {"ja": "：", "zh": "：", "fr": " : "}


def main():
    added = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        for need in ("Tag Duels", "Draft Duels", "Final duel: Draw"):
            assert table.get(need), (lang, need, "has no translation to build on")
        sep = FINAL_SEPARATOR.get(lang, ": ")
        final_word = table["Final duel: Draw"].split(sep)[0].strip()
        if lang in ("es", "fr", "it", "pt"):
            final_word = final_word[0].lower() + final_word[1:]
        if lang == "de":
            final_word = "finales Duell"
        terms = {
            HEADING: HEADINGS[lang],
            LINE: LINES[lang],
            EMPTY: EMPTIES[lang],
            FINAL: table["Tag Duels"] + sep + final_word,
            DRAFT_1V1: table["Draft Duels"] + " (1v1)",
            DRAFT_2V2: table["Draft Duels"] + " (2v2)",
        }
        count = 0
        for key, value in terms.items():
            if key not in table:
                table[key] = value
                count += 1
        if count:
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    ctx = "online-record.js Device stats Online tab (Discord Dec 9, 2026-12-09)"
    fresh = [
        key
        for key in (HEADING, LINE, EMPTY, FINAL, DRAFT_1V1, DRAFT_2V2)
        if key not in known
    ]
    for key in fresh:
        rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": ctx})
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
