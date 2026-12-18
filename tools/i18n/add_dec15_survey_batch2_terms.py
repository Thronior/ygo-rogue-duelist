"""Dec 15 (50K survey batch 2, built Dec 10, committed Dec 15): the new words of the ATK/DEF range search, the Defeat
Taunts toggle and the run relics search/kind/sort bar, in every language. Words that already exist (Search relics,
Shadow relics, Relics, Name, Sort, Show) are reused as they are.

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
CTX = {
    "Defeat Taunts": "Settings > Effects toggle: the voice line when you lose a duel (50K survey, Dec 10)",
    "The voice line when you lose a duel.": "Settings > Effects: description of the Defeat Taunts toggle",
    "ATK min": "Card search: lowest ATK box (ATK/DEF range search, 50K survey Dec 10)",
    "ATK max": "Card search: highest ATK box (ATK/DEF range search, 50K survey Dec 10)",
    "DEF min": "Card search: lowest DEF box (ATK/DEF range search, 50K survey Dec 10)",
    "DEF max": "Card search: highest DEF box (ATK/DEF range search, 50K survey Dec 10)",
    "All kinds": "Run relics window: kind filter, show every kind of relic",
    "Fused relics": "Run relics window: kind filter option",
    "Order taken": "Run relics window: sort option, the order the relics were taken in",
    "Kind": "Run relics window: sort option, by relic kind (relic, fused relic, shadow relic)",
}
TERMS = {
    "Defeat Taunts": (
        "Niederlage-Sprüche",
        "Burlas de derrota",
        "Railleries de défaite",
        "Battute di sconfitta",
        "Provocações de derrota",
        "敗北ボイス",
        "패배 대사",
        "败北嘲讽",
        "敗北嘲諷",
        "عبارات الهزيمة",
    ),
    "The voice line when you lose a duel.": (
        "Der Sprachkommentar, wenn du ein Duell verlierst.",
        "La frase de voz cuando pierdes un duelo.",
        "La réplique vocale quand vous perdez un duel.",
        "La battuta vocale quando perdi un duello.",
        "A fala quando você perde um duelo.",
        "デュエルに負けたときのボイス。",
        "듀얼에서 졌을 때 나오는 음성 대사.",
        "决斗失败时的语音台词。",
        "決鬥失敗時的語音台詞。",
        "العبارة الصوتية عند خسارة مبارزة.",
    ),
    "ATK min": (
        "ATK min.",
        "ATK mín.",
        "ATK min",
        "ATK min",
        "ATK mín.",
        "攻撃力 下限",
        "공격력 최소",
        "攻击力 最低",
        "攻擊力 最低",
        "الهجوم الأدنى",
    ),
    "ATK max": (
        "ATK max.",
        "ATK máx.",
        "ATK max",
        "ATK max",
        "ATK máx.",
        "攻撃力 上限",
        "공격력 최대",
        "攻击力 最高",
        "攻擊力 最高",
        "الهجوم الأقصى",
    ),
    "DEF min": (
        "DEF min.",
        "DEF mín.",
        "DEF min",
        "DEF min",
        "DEF mín.",
        "守備力 下限",
        "수비력 최소",
        "守备力 最低",
        "守備力 最低",
        "الدفاع الأدنى",
    ),
    "DEF max": (
        "DEF max.",
        "DEF máx.",
        "DEF max",
        "DEF max",
        "DEF máx.",
        "守備力 上限",
        "수비력 최대",
        "守备力 最高",
        "守備力 最高",
        "الدفاع الأقصى",
    ),
    "All kinds": (
        "Alle Arten",
        "Todos los tipos",
        "Tous les genres",
        "Tutti i generi",
        "Todos os tipos",
        "すべての種類",
        "모든 종류",
        "全部种类",
        "全部種類",
        "جميع الأصناف",
    ),
    "Fused relics": (
        "Fusionsrelikte",
        "Reliquias fusionadas",
        "Reliques fusionnées",
        "Reliquie fuse",
        "Relíquias fundidas",
        "融合レリック",
        "융합 유물",
        "融合遗物",
        "融合遺物",
        "الآثار المنصهرة",
    ),
    "Order taken": (
        "Reihenfolge des Erhalts",
        "Orden de obtención",
        "Ordre d'obtention",
        "Ordine di ottenimento",
        "Ordem de obtenção",
        "入手順",
        "획득 순서",
        "获得顺序",
        "獲得順序",
        "ترتيب الحصول",
    ),
    "Kind": (
        "Art",
        "Tipo",
        "Genre",
        "Genere",
        "Tipo",
        "種類",
        "종류",
        "种类",
        "種類",
        "الصنف",
    ),
}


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
        rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": CTX[key]})
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT)
